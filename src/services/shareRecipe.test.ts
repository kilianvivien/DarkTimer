import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeRecipe, encodeRecipe, shareRecipe, takeSharedRecipe, type SharedRecipe } from './shareRecipe';

const recipe: SharedRecipe = {
  film: 'Fomapan 100 – été',
  developer: 'Rodinal',
  dilution: '1+50',
  iso: 100,
  tempC: 20.5,
  processMode: 'bw',
  phases: [
    { name: 'Developer', duration: 510, agitationMode: 'every-30s' },
    { name: 'Wash', duration: 600, agitationMode: 'stand' },
  ],
};
const pack = (value: unknown) => btoa(JSON.stringify(value));

afterEach(() => {
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'share');
});

describe('shared recipes', () => {
  it('survives the round trip, accents included', () => {
    expect(decodeRecipe(encodeRecipe(recipe))).toEqual(recipe);
  });

  it('refuses links that are damaged or out of range', () => {
    const valid = { f: 'A', d: 'B', x: '', i: 100, t: 20, m: 'bw', p: [['Developer', 60, 0]] };
    expect(decodeRecipe(pack(valid))).not.toBeNull();
    expect(decodeRecipe('not base64!')).toBeNull();
    expect(decodeRecipe(pack(null))).toBeNull();
    expect(decodeRecipe(pack({ ...valid, p: [] }))).toBeNull();
    expect(decodeRecipe(pack({ ...valid, p: [['Developer', -5, 0]] }))).toBeNull();
    expect(decodeRecipe(pack({ ...valid, p: [['Developer', 60, 9]] }))).toBeNull();
    expect(decodeRecipe(pack({ ...valid, t: '20' }))).toBeNull();
    expect(decodeRecipe(pack({ ...valid, f: 'x'.repeat(500) }))).toBeNull();
  });

  it('reads the address once', () => {
    window.history.replaceState(null, '', `/#recipe=${encodeRecipe(recipe)}`);
    expect(takeSharedRecipe()).toEqual(recipe);
    expect(window.location.hash).toBe('');
    expect(takeSharedRecipe()).toBeNull();
  });

  it('treats a dismissed share sheet as a choice, not an error', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error(), { name: 'AbortError' }));
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    await expect(shareRecipe(recipe)).resolves.toBe('cancelled');
    expect(share.mock.calls[0][0].text).toContain('Developer 8:30');
  });
});
