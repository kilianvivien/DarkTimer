import type { AgitationMode, DevPhase, DevRecipe } from './recipe';
import { formatTemperature } from './recipe';
import { formatTime } from '../lib/utils';

export type SharedRecipe = Pick<DevRecipe, 'film' | 'developer' | 'dilution' | 'iso' | 'tempC' | 'processMode' | 'phases'>;

// The recipe travels after the #, which browsers never send to the server.
const PREFIX = '#recipe=';
const AGITATION: AgitationMode[] = ['every-60s', 'every-30s', 'stand'];
const MAX_PHASES = 20;
const MAX_SECONDS = 24 * 60 * 60;

export function encodeRecipe(recipe: SharedRecipe): string {
  const payload = {
    f: recipe.film,
    d: recipe.developer,
    x: recipe.dilution,
    i: recipe.iso,
    t: recipe.tempC,
    m: recipe.processMode,
    p: recipe.phases.map((phase) => [phase.name, phase.duration, AGITATION.indexOf(phase.agitationMode ?? 'stand')]),
  };
  const binary = String.fromCharCode(...new TextEncoder().encode(JSON.stringify(payload)));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const text = (value: unknown) => (typeof value === 'string' && value.length <= 80 ? value : null);
const between = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && value >= min && value <= max ? value : null;

/** Links can come from anyone, so a recipe that is wrong anywhere is refused whole. */
export function decodeRecipe(encoded: string): SharedRecipe | null {
  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
    const film = text(raw.f);
    const developer = text(raw.d);
    const dilution = text(raw.x);
    const iso = between(raw.i, 1, 25600);
    const tempC = between(raw.t, 0, 60);
    if (film === null || developer === null || dilution === null || iso === null || tempC === null) return null;
    if (raw.m !== 'bw' && raw.m !== 'color') return null;
    if (!Array.isArray(raw.p) || raw.p.length < 1 || raw.p.length > MAX_PHASES) return null;

    const phases: DevPhase[] = [];
    for (const [rawName, rawDuration, rawAgitation] of raw.p) {
      const name = text(rawName);
      const duration = between(rawDuration, 0, MAX_SECONDS);
      const agitationMode = AGITATION[rawAgitation];
      if (name === null || duration === null || !Number.isInteger(duration) || !agitationMode) return null;
      phases.push({ name, duration, agitationMode });
    }
    return { film, developer, dilution, iso, tempC, processMode: raw.m, phases };
  } catch {
    return null;
  }
}

/** Reads a shared recipe from the address bar and clears it, so a reload does not repeat it. */
export function takeSharedRecipe(): SharedRecipe | 'invalid' | null {
  if (typeof window === 'undefined' || !window.location.hash.startsWith(PREFIX)) return null;
  const recipe = decodeRecipe(window.location.hash.slice(PREFIX.length));
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return recipe ?? 'invalid';
}

/** Opens the phone's share sheet, or copies the recipe where there is none. */
export async function shareRecipe(recipe: SharedRecipe): Promise<'shared' | 'copied' | 'cancelled'> {
  const url = `${window.location.origin}/${PREFIX}${encodeRecipe(recipe)}`;
  const dilution = recipe.dilution && recipe.dilution !== 'N/A' ? ` ${recipe.dilution}` : '';
  const summary = [
    `${recipe.film} in ${recipe.developer}${dilution}`,
    `ISO ${recipe.iso}, ${formatTemperature(recipe.tempC)}`,
    ...recipe.phases.map((phase) => `${phase.name} ${formatTime(phase.duration)}`),
  ].join('\n');

  if (navigator.share) {
    try {
      await navigator.share({ title: `${recipe.film} in ${recipe.developer}`, text: summary, url });
      return 'shared';
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled';
    }
  }

  await navigator.clipboard.writeText(`${summary}\n${url}`);
  return 'copied';
}
