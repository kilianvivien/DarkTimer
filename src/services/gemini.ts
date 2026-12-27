import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { AIRecipeError, toAIRecipeError } from './aiErrors';
import type { ProcessMode } from './recipe';
import { DevResponse, buildRecipeLookupPrompt, parseJsonResponse, sanitizeWebSources } from './aiShared';

// Gemini Helium defaults to HIGH thinking and Gemini 3.5 Flash-Lite to MINIMAL.
// Recipe lookups are short structured requests, so pin both to LOW: cheaper and
// faster than Helium's default, a bit more careful than Flash-Lite's.
// Neither model takes custom sampling parameters (temperature/top_p/top_k) or
// thinking_budget, so those are deliberately left out of the request.
//
// Helium answers from what it knows, without Google Search: it was accurate
// in live tests and search costs a quota free-tier keys don't have. If Helium
// is unavailable or rate limited, Flash-Lite takes over and tries search first.
const GEMINI_MODELS = [
  { model: 'gemini-helium', thinkingLevel: ThinkingLevel.LOW, webSearch: false },
  { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.LOW, webSearch: true },
] as const;
const MAX_UNAVAILABLE_RETRIES = 2;

// Google Search grounding lets the model check datasheets it does not know.
// Gemini 3+ models accept it together with a JSON response schema. A model
// that searches is retried without search when:
// - the request is rejected (HTTP 400), or
// - search is out of quota (HTTP 429). Free-tier keys get this on every
//   grounded request while plain requests still work (seen December 2026).
// When the plain retry succeeds, that model skips search for the rest of the
// session, so free-tier users don't pay an extra failed request per lookup.
const GOOGLE_SEARCH_TOOL = { googleSearch: {} };
const modelsWithoutWebSearch = new Set<string>();

/** Test hook: forget which models could not search. */
export function resetGeminiWebSearchSupport(): void {
  modelsWithoutWebSearch.clear();
}

interface GroundingChunkLike {
  web?: { uri?: string; title?: string };
}

interface GeminiResponseLike {
  text?: string;
  candidates?: Array<{ groundingMetadata?: { groundingChunks?: GroundingChunkLike[] } }>;
}

function extractWebSources(response: GeminiResponseLike) {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  return sanitizeWebSources(chunks.map((chunk) => ({ url: chunk.web?.uri, title: chunk.web?.title })));
}

function getClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({ apiKey });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

export async function getGeminiDevTimes(
  apiKey: string,
  film: string,
  developer: string,
  iso: string,
  tempC: number,
  dilution: string,
  processMode: ProcessMode,
  singleAttempt = false,
): Promise<DevResponse> {
  for (let modelIndex = 0; modelIndex < GEMINI_MODELS.length; modelIndex += 1) {
    const { model, thinkingLevel, webSearch } = GEMINI_MODELS[modelIndex];
    let attempt = 0;
    let useWebSearch = webSearch && !modelsWithoutWebSearch.has(model);
    let searchHitQuota = false;

    while (attempt <= MAX_UNAVAILABLE_RETRIES) {
      try {
        const response = await getClient(apiKey).models.generateContent({
          model,
          contents: buildRecipeLookupPrompt({
            film,
            developer,
            iso,
            tempC,
            dilution,
            processMode,
          }),
          config: {
            thinkingConfig: { thinkingLevel },
            ...(useWebSearch ? { tools: [GOOGLE_SEARCH_TOOL] } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                options: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      film: { type: Type.STRING },
                      developer: { type: Type.STRING },
                      dilution: { type: Type.STRING },
                      iso: { type: Type.NUMBER },
                      tempC: { type: Type.NUMBER },
                      processMode: { type: Type.STRING, enum: ['bw', 'color'] },
                      source: { type: Type.STRING },
                      phases: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            name: { type: Type.STRING },
                            duration: { type: Type.NUMBER },
                            agitation: { type: Type.STRING },
                            agitationMode: { type: Type.STRING, enum: ['every-60s', 'every-30s', 'stand'] }
                          },
                          required: ["name", "duration"]
                        }
                      },
                      notes: { type: Type.STRING }
                    },
                    required: ["film", "developer", "phases"]
                  }
                },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] }
              },
              required: ["options", "confidence"]
            }
          }
        });

        const parsed = parseJsonResponse(response.text, {
          processMode,
          tempC,
        });

        if (!parsed) {
          throw new AIRecipeError('invalid_response', 'gemini');
        }

        if (searchHitQuota) {
          modelsWithoutWebSearch.add(model);
        }

        const webSources = extractWebSources(response);
        return webSources.length > 0 ? { ...parsed, webSources } : parsed;
      } catch (error) {
        const normalizedError = toAIRecipeError(error, 'gemini', 'invalid_response');

        if (singleAttempt) throw normalizedError;
        if (useWebSearch && (normalizedError.code === 'bad_request' || normalizedError.code === 'rate_limit')) {
          searchHitQuota = normalizedError.code === 'rate_limit';
          useWebSearch = false;
          continue;
        }

        if (normalizedError.code === 'unavailable' && attempt < MAX_UNAVAILABLE_RETRIES) {
          await sleep(350 * (attempt + 1));
          attempt += 1;
          continue;
        }

        // Each model has its own quota, so a rate-limited model hands over too.
        if (
          (normalizedError.code === 'unavailable' || normalizedError.code === 'rate_limit') &&
          modelIndex < GEMINI_MODELS.length - 1
        ) {
          break;
        }

        console.error("Error fetching dev times:", error);
        throw normalizedError;
      }
    }
  }

  throw new AIRecipeError('unavailable', 'gemini');
}
