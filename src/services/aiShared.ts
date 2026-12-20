import { DevRecipe, ProcessMode, formatTemperature, getProcessLabel, normalizeRecipe } from './recipe';
import { findDevChartReferences, formatDevChartReference } from './devChart';

export interface WebSource {
  title: string;
  url: string;
}

export interface DevResponse {
  options: DevRecipe[];
  confidence: string;
  /** Pages the model's own web search used, when the provider reports them. */
  webSources?: WebSource[];
}

const MAX_WEB_SOURCES = 6;

/** Keep http(s) links only, de-duplicated, capped to a short list. */
export function sanitizeWebSources(sources: Array<Partial<WebSource> | null | undefined>): WebSource[] {
  const seen = new Set<string>();
  const result: WebSource[] = [];

  for (const source of sources) {
    const url = typeof source?.url === 'string' ? source.url.trim() : '';
    let hostname: string;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        continue;
      }
      hostname = parsed.hostname;
    } catch {
      continue;
    }

    if (seen.has(url)) {
      continue;
    }

    seen.add(url);
    const title = typeof source?.title === 'string' && source.title.trim() ? source.title.trim() : hostname;
    result.push({ title, url });

    if (result.length >= MAX_WEB_SOURCES) {
      break;
    }
  }

  return result;
}

export interface LookupContext {
  film: string;
  developer: string;
  iso: string;
  tempC: number;
  dilution: string;
  processMode: ProcessMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidPhaseShape(phase: unknown): boolean {
  return isRecord(phase) && typeof phase.name === 'string' && 'duration' in phase;
}

function isValidOptionShape(option: unknown): boolean {
  return (
    isRecord(option) &&
    typeof option.film === 'string' &&
    typeof option.developer === 'string' &&
    Array.isArray(option.phases) &&
    option.phases.length > 0 &&
    option.phases.every(isValidPhaseShape)
  );
}

export function buildRecipeLookupSystemPrompt(): string {
  return [
    'You are a darkroom recipe assistant for analog film development.',
    'Return valid JSON only.',
    'Ground every time in a published reference: manufacturer datasheets first, then well-established development charts.',
    'You may have a web search tool. Use it when the reference data below does not cover the request, or to check for a newer manufacturer datasheet. Prefer official manufacturer pages (Ilford/Harman, Kodak, Foma, Adox, Rollei, Fujifilm, CineStill) over forums.',
    'Published times you already know from manufacturer datasheets or well-established charts (for example the Massive Dev Chart) count as references: use them and name them in source.',
    'Never invent a time or a source. Only when no published time exists, return an empty options array and explain why in notes.',
    'Keep notes concise and practical.',
    'Few-shot JSON example:',
    JSON.stringify({
      options: [
        {
          film: 'Tri-X 400',
          developer: 'Rodinal',
          dilution: '1+25',
          iso: 400,
          tempC: 20,
          processMode: 'bw',
          phases: [
            {
              name: 'Developer',
              duration: 420,
              agitation: 'Agitate every 1 minute.',
              agitationMode: 'every-60s',
            },
            { name: 'Stop Bath', duration: 30, agitation: 'Stand.', agitationMode: 'stand' },
            { name: 'Fixer', duration: 300, agitation: 'Agitate every 1 minute.', agitationMode: 'every-60s' },
            { name: 'Wash', duration: 600, agitation: 'Stand.', agitationMode: 'stand' },
          ],
          notes: 'Classic high-acutance Rodinal recipe.',
          source: 'Massive Dev Chart',
        },
      ],
      confidence: 'medium',
    }),
  ].join('\n');
}

function buildReferenceSection({ film, developer, iso, processMode }: LookupContext): string {
  const isoNumber = Number.parseInt(iso, 10);
  const rows = findDevChartReferences(film, developer, processMode, Number.isFinite(isoNumber) ? isoNumber : undefined);

  if (rows.length === 0) {
    return "Reference data: DarkTimer's built-in chart has no rows for this film. Use the published times you know, and search the web if you can.";
  }

  return [
    'Reference data from DarkTimer\'s built-in chart (manufacturer datasheet starting points; developer time in seconds at the listed EI and temperature):',
    ...rows.map((row) => `- ${formatDevChartReference(row)}`),
    'If a row matches the requested film, developer and dilution, return it as an option with that developer time and its source, unless you have found a newer manufacturer value; then use the newer value and say so in notes.',
    'Rows for other developers or dilutions are context only. Do not copy their times to a different developer; for those, use the published times you know or find.',
  ].join('\n');
}

export function buildRecipeLookupUserPrompt(context: LookupContext): string {
  const { film, developer, iso, tempC, dilution, processMode } = context;

  return `Find the standard development times for ${film} at ISO ${iso} using ${developer} at ${formatTemperature(tempC)} for ${getProcessLabel(processMode)} processing${dilution ? ` with dilution ${dilution}` : ''}.

${buildReferenceSection(context)}

Return only a JSON object with an array property named "options" and a "confidence" of "high", "medium" or "low".
If there are multiple common times (for example different dilutions, agitation methods, or sources), include up to 3 options, best match first.
For each option include:
- film: string
- developer: string
- dilution: string
- iso: number
- tempC: number
- processMode: "bw" | "color"
- phases: array of { name: string, duration: number (seconds), agitation: string }
- phases[].agitationMode: "every-60s" | "every-30s" | "stand", following the source (Kodak small-tank times assume agitation every 30 seconds; Ilford/Harman every minute)
- notes: string (brief)
- source: string naming the actual document or chart (e.g. "ILFORD HP5 Plus technical datasheet", "KODAK Processing Black-and-White Films bulletin")

Give the developer time for the requested ISO and temperature. If the source only lists another ISO or temperature and you compensate (push/pull or time/temperature chart), say so in notes and use "medium" or "low" confidence.
Include standard phases: Developer, Stop Bath (30s), Fixer (300s), Wash (600s).
Return valid JSON only.`;
}

export function buildRecipeLookupPrompt(context: LookupContext): string {
  return `${buildRecipeLookupSystemPrompt()}\n\n${buildRecipeLookupUserPrompt(context)}`;
}

export function normalizeDevResponse(
  parsed: Partial<DevResponse>,
  fallback: Pick<LookupContext, 'processMode' | 'tempC'>,
): DevResponse {
  return {
    options: Array.isArray(parsed.options)
      ? parsed.options.map((option) =>
          normalizeRecipe(option, {
            processMode: fallback.processMode,
            tempC: fallback.tempC,
          }),
        )
      : [],
    confidence: typeof parsed.confidence === 'string' ? parsed.confidence : '',
    ...(Array.isArray(parsed.webSources) && parsed.webSources.length > 0
      ? { webSources: sanitizeWebSources(parsed.webSources) }
      : {}),
  };
}

function isValidDevResponseShape(parsed: unknown): parsed is Partial<DevResponse> & { options: unknown[] } {
  return isRecord(parsed) && Array.isArray(parsed.options) && parsed.options.every(isValidOptionShape);
}

export function parseJsonResponse(
  text: string | null | undefined,
  fallback: Pick<LookupContext, 'processMode' | 'tempC'>,
): DevResponse | null {
  if (!text) {
    return null;
  }

  try {
    const parsed = JSON.parse(text) as unknown;

    if (!isValidDevResponseShape(parsed)) {
      return null;
    }

    return normalizeDevResponse(parsed, fallback);
  } catch (error) {
    console.error('Failed to parse AI recipe response:', error, text);
    return null;
  }
}
