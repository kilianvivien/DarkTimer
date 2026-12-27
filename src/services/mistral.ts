import { AIRecipeError, mapResponseStatusToAIError, toAIRecipeError } from './aiErrors';
import type { ProcessMode } from './recipe';
import {
  type DevResponse,
  type WebSource,
  buildRecipeLookupSystemPrompt,
  buildRecipeLookupUserPrompt,
  parseJsonResponse,
  sanitizeWebSources,
} from './aiShared';

const MISTRAL_CONVERSATIONS_URL = 'https://api.mistral.ai/v1/conversations';

// Lookup chain, tried in order when a model is unavailable or fails. Ordered
// by accuracy first, then speed, from live tests in December 2026 (four
// lookups including a push, an off-chart film and a 22°C request):
// 1. Mistral Large with web search on reasoning_effort "low": correct every
//    time, cited the datasheet or chart it used, 9-20 s.
// 2. Mistral Medium with web search on "high" (it only accepts "none" or
//    "high"): as accurate but 17-59 s. On "none" it was faster but skipped
//    searches, missed a published push time and ignored a requested
//    temperature, so it is not used that way.
// 3. Mistral 5 Flash, then Mistral 5 Nano, from what they already know. Both
//    are reasoning models: the API rejects any temperature other than 1.0
//    (HTTP 400, code 3051), so temperature is never sent by this file.
type MistralReasoningEffort = 'none' | 'low' | 'medium' | 'high';

interface MistralModelConfig {
  model: string;
  reasoningEffort: MistralReasoningEffort;
}

const MISTRAL_MODELS: readonly MistralModelConfig[] = [
  { model: 'mistral-large-latest', reasoningEffort: 'low' },
  { model: 'mistral-medium-latest', reasoningEffort: 'high' },
  { model: 'mistral-5-flash', reasoningEffort: 'low' },
  { model: 'mistral-5-nano', reasoningEffort: 'low' },
];

// Built-in web_search only runs on models that support Mistral's connectors.
// Every model is asked with it. As of December 2026 Mistral 5 Flash and Nano
// reject it ("currently does not
// support builtin connectors", code 3004). Each model still gets one try per
// session, so search switches on by itself once Mistral enables it; after a
// rejection the model is remembered here and asked without the tool.
const modelsWithoutWebSearch = new Set<string>();

function isConnectorUnsupportedError(error: AIRecipeError): boolean {
  return error.code === 'bad_request' && /builtin connectors|"code"\s*:\s*3004|\b3004\b/i.test(error.message);
}

/** Test hook: forget which models rejected web search. */
export function resetMistralWebSearchSupport(): void {
  modelsWithoutWebSearch.clear();
}

interface MistralContentChunk {
  type?: string;
  text?: string;
  url?: string;
  title?: string;
}

interface MistralOutputEntry {
  type?: string;
  function?: string;
  arguments?: string;
  info?: { result?: unknown };
  content?: string | MistralContentChunk[];
}

interface MistralConversationResponse {
  outputs?: MistralOutputEntry[];
}

const MAX_SEARCH_RESULTS_PER_QUERY = 2;

function canTryNextModel(error: AIRecipeError): boolean {
  return (
    error.code === 'bad_request' ||
    error.code === 'rate_limit' ||
    error.code === 'unavailable' ||
    error.code === 'invalid_response' ||
    error.code === 'unknown'
  );
}

function parseJsonSafely(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function messageText(entry: MistralOutputEntry): string {
  if (typeof entry.content === 'string') {
    return entry.content;
  }

  if (!Array.isArray(entry.content)) {
    return '';
  }

  // Answers may be split around citation chunks; thinking chunks are skipped.
  return entry.content
    .map((chunk) => (chunk.type === 'text' && typeof chunk.text === 'string' ? chunk.text : ''))
    .join('');
}

/**
 * Pages the web_search tool used. In JSON mode the answer carries no
 * citation chunks, so they are read from the tool.execution entries: pages
 * the model opened first, then the top results of each search query.
 */
function collectWebSources(outputs: MistralOutputEntry[]): WebSource[] {
  const opened: Array<Partial<WebSource>> = [];
  const searched: Array<Partial<WebSource>> = [];
  const cited: Array<Partial<WebSource>> = [];

  for (const entry of outputs) {
    if (entry.type === 'tool.execution' && entry.function === 'open_url') {
      const args = parseJsonSafely(entry.arguments) as { url?: string } | null;
      opened.push({ url: args?.url });
    } else if (entry.type === 'tool.execution' && entry.function === 'web_search') {
      const results = parseJsonSafely(entry.info?.result);
      if (results && typeof results === 'object' && !Array.isArray(results)) {
        Object.values(results as Record<string, { url?: string; title?: string; rank?: number }>)
          .filter((result) => result && typeof result === 'object')
          .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER))
          .slice(0, MAX_SEARCH_RESULTS_PER_QUERY)
          .forEach((result) => searched.push({ url: result.url, title: result.title }));
      }
    } else if (entry.type === 'message.output' && Array.isArray(entry.content)) {
      entry.content
        .filter((chunk) => chunk.type === 'tool_reference')
        .forEach((chunk) => cited.push({ url: chunk.url, title: chunk.title }));
    }
  }

  return sanitizeWebSources([...cited, ...opened, ...searched]);
}

/**
 * Reads a conversation's answer: the last assistant message with text.
 * Reasoning models may emit thinking-only messages between tool calls.
 */
function extractAnswer(payload: MistralConversationResponse): { text: string | null; webSources: WebSource[] } {
  const outputs = payload.outputs ?? [];
  const text = outputs
    .filter((entry) => entry.type === 'message.output')
    .map(messageText)
    .filter((value) => value.trim())
    .at(-1) ?? null;

  return { text, webSources: collectWebSources(outputs) };
}

export async function getMistralDevTimes(
  apiKey: string,
  film: string,
  developer: string,
  iso: string,
  tempC: number,
  dilution: string,
  processMode: ProcessMode,
  singleAttempt = false,
): Promise<DevResponse> {
  const instructions = buildRecipeLookupSystemPrompt();
  const userPrompt = buildRecipeLookupUserPrompt({ film, developer, iso, tempC, dilution, processMode });

  for (const [index, { model, reasoningEffort }] of MISTRAL_MODELS.entries()) {
    // Try with the built-in web_search tool first; if the request is rejected
    // as malformed, retry the same model once without it.
    let useWebSearch = !modelsWithoutWebSearch.has(model);

    while (true) {
      try {
        const response = await fetch(MISTRAL_CONVERSATIONS_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            instructions,
            inputs: [{ role: 'user', content: userPrompt }],
            ...(useWebSearch ? { tools: [{ type: 'web_search' }] } : {}),
            completion_args: {
              reasoning_effort: reasoningEffort,
              response_format: { type: 'json_object' },
            },
            // One-shot lookup: don't keep the conversation on Mistral's side.
            store: false,
          }),
        });

        if (!response.ok) {
          throw mapResponseStatusToAIError(response.status, 'mistral', await response.text());
        }

        const { text, webSources } = extractAnswer((await response.json()) as MistralConversationResponse);
        const parsed = parseJsonResponse(text, { processMode, tempC });

        if (!parsed) {
          throw new AIRecipeError('invalid_response', 'mistral');
        }

        return webSources.length > 0 ? { ...parsed, webSources } : parsed;
      } catch (error) {
        const normalizedError = toAIRecipeError(error, 'mistral', 'invalid_response');

        if (singleAttempt) throw normalizedError;
        if (useWebSearch && normalizedError.code === 'bad_request') {
          if (isConnectorUnsupportedError(normalizedError)) {
            modelsWithoutWebSearch.add(model);
          }
          useWebSearch = false;
          continue;
        }

        if (index < MISTRAL_MODELS.length - 1 && canTryNextModel(normalizedError)) {
          break;
        }

        console.error('Error fetching Mistral dev times:', error);
        throw normalizedError;
      }
    }
  }

  throw new AIRecipeError('unavailable', 'mistral');
}
