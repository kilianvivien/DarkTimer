import type { ProcessMode } from './recipe';
import type { AIProvider, UserSettings } from './userSettings';
import { findDevChartRecipes } from './devChart';
import { getCachedAiRecipe } from './storage';
import type { DevResponse } from './aiShared';

export interface SearchQuery {
  film: string;
  developer: string;
  dilution: string;
  iso: number;
  tempC: number;
  processMode: ProcessMode;
}

export function normalizeQuery(query: SearchQuery): SearchQuery {
  return {
    ...query,
    film: query.film.trim(),
    developer: query.developer.trim(),
    dilution: query.dilution.trim(),
  };
}

export function buildAiCacheKey(provider: AIProvider, query: SearchQuery): string {
  const normalized = normalizeQuery(query);
  return JSON.stringify({
    provider,
    film: normalized.film.toLowerCase(),
    developer: normalized.developer.toLowerCase(),
    dilution: normalized.dilution.toLowerCase(),
    iso: normalized.iso,
    tempC: normalized.tempC,
    processMode: normalized.processMode,
  });
}

export function sourced(response: DevResponse, label: string): DevResponse {
  return { ...response, options: response.options.map(recipe => ({
    ...recipe, source: [label, recipe.source, ...(response.webSources?.map(page => page.url) ?? [])].filter(Boolean).join(' · '),
  })) };
}

export async function findLocal(query: SearchQuery, settings: UserSettings) {
  const { film, developer, dilution, iso, processMode, tempC } = query;
  const chart = findDevChartRecipes(film, developer, dilution, iso, processMode, settings, tempC);
  const cached = await Promise.all((['gemini', 'mistral'] as const).map(async provider => {
    const hit = await getCachedAiRecipe(buildAiCacheKey(provider, query)).catch(() => null);
    if (!hit) return [];
    const ageDays = hit.cachedAt ? Math.max(0, Math.floor((Date.now() - hit.cachedAt) / 86_400_000)) : null;
    const date = ageDays === null ? 'age unknown' : ageDays === 0 ? 'under a day old' : ageDays + (ageDays === 1 ? ' day old' : ' days old');
    return sourced(hit, 'Cached ' + (provider === 'gemini' ? 'Gemini' : 'Mistral') + ' · ' + date).options;
  }));
  const exact = chart.filter(recipe => !recipe.notes.includes('Rough estimate'));
  const estimates = chart.filter(recipe => recipe.notes.includes('Rough estimate'));
  return { options: [...exact, ...estimates, ...cached.flat()], chartCount: chart.length, confidence: '' };
}
