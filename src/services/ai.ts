import { AIRecipeError } from './aiErrors';
import type { ProcessMode } from './recipe';
import type { AIProvider } from './settings';
import type { DevResponse } from './aiShared';

export type { DevResponse } from './aiShared';

export async function getDevTimes(
  provider: AIProvider,
  apiKey: string,
  film: string,
  developer: string,
  iso: string,
  tempC: number,
  dilution: string,
  processMode: ProcessMode,
): Promise<DevResponse> {
  const lookup = provider === 'mistral'
    ? (await import('./mistral')).getMistralDevTimes
    : (await import('./gemini')).getGeminiDevTimes;
  // Each Ask or Retry action authorizes a single provider request.
  const response = await lookup(apiKey, film, developer, iso, tempC, dilution, processMode, true);

  if (response.options.length === 0) {
    throw new AIRecipeError('no_results', provider);
  }

  return response;
}
