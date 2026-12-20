import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getGeminiDevTimes, resetGeminiWebSearchSupport } from './gemini';

const generateContent = vi.hoisted(() => vi.fn());
const recipeResponse = {
  text: JSON.stringify({
    options: [{
      film: 'Tri-X 400',
      developer: 'Rodinal',
      phases: [{ name: 'Developer', duration: 420 }],
    }],
  }),
};

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
  ThinkingLevel: { MINIMAL: 'MINIMAL', LOW: 'LOW' },
  Type: { OBJECT: 'OBJECT', ARRAY: 'ARRAY', STRING: 'STRING', NUMBER: 'NUMBER' },
}));

describe('Gemini recipe lookup', () => {
  beforeEach(() => {
    generateContent.mockReset();
    resetGeminiWebSearchSupport();
  });

  const quotaError = () => new Error('{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}');
  const lookup = () => getGeminiDevTimes('key', 'Tri-X 400', 'Rodinal', '400', 20, '1+25', 'bw');
  // Helium retries "unavailable" twice before handing over to Flash-Lite.
  const failHelium = () => {
    for (let i = 0; i < 3; i += 1) {
      generateContent.mockRejectedValueOnce(new Error('503 unavailable'));
    }
  };

  it('uses Gemini Helium without search, with low thinking and no sampling overrides', async () => {
    generateContent.mockResolvedValue(recipeResponse);

    await lookup();

    expect(generateContent).toHaveBeenCalledOnce();
    expect(generateContent).toHaveBeenCalledWith(expect.objectContaining({
      model: 'gemini-helium',
      config: expect.objectContaining({
        thinkingConfig: { thinkingLevel: 'LOW' },
        responseMimeType: 'application/json',
      }),
    }));
    const { config, contents } = generateContent.mock.calls[0][0];
    expect(config).not.toHaveProperty('tools');
    expect(config).not.toHaveProperty('temperature');
    expect(config).not.toHaveProperty('topP');
    expect(config.thinkingConfig).not.toHaveProperty('thinkingBudget');
    expect(contents).toContain('KODAK Processing Black-and-White Films bulletin');
  });

  it('falls back to Gemini 3.5 Flash-Lite with Google Search when Helium is unavailable', async () => {
    failHelium();
    generateContent.mockResolvedValueOnce(recipeResponse);

    await lookup();

    expect(generateContent).toHaveBeenCalledTimes(4);
    expect(generateContent.mock.calls[3][0]).toMatchObject({
      model: 'gemini-3.5-flash-lite',
      config: { thinkingConfig: { thinkingLevel: 'LOW' }, tools: [{ googleSearch: {} }] },
    });
  });

  it('hands over to Flash-Lite when Helium is rate limited', async () => {
    generateContent
      .mockRejectedValueOnce(quotaError())
      .mockResolvedValueOnce(recipeResponse);

    await lookup();

    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(generateContent.mock.calls[1][0].model).toBe('gemini-3.5-flash-lite');
  });

  it('retries Flash-Lite without Google Search when the request is rejected', async () => {
    failHelium();
    generateContent
      .mockRejectedValueOnce(new Error('400 INVALID_ARGUMENT: tools not supported with response schema'))
      .mockResolvedValueOnce(recipeResponse);

    await lookup();

    expect(generateContent).toHaveBeenCalledTimes(5);
    expect(generateContent.mock.calls[4][0].model).toBe('gemini-3.5-flash-lite');
    expect(generateContent.mock.calls[4][0].config).not.toHaveProperty('tools');
  });

  it('returns the pages Google Search grounding used', async () => {
    failHelium();
    generateContent.mockResolvedValueOnce({
      ...recipeResponse,
      candidates: [{
        groundingMetadata: {
          groundingChunks: [
            { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'kodak.com' } },
            { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'kodak.com' } },
            { retrievedContext: {} },
          ],
        },
      }],
    });

    const result = await lookup();

    expect(result.webSources).toEqual([
      { title: 'kodak.com', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc' },
    ]);
  });

  it('drops Flash-Lite search for the session when it is out of quota but plain requests work', async () => {
    failHelium();
    generateContent
      .mockRejectedValueOnce(quotaError())
      .mockResolvedValueOnce(recipeResponse);
    await lookup();

    failHelium();
    generateContent.mockResolvedValueOnce(recipeResponse);
    await lookup();

    expect(generateContent).toHaveBeenCalledTimes(9);
    expect(generateContent.mock.calls[3][0].config).toHaveProperty('tools');
    expect(generateContent.mock.calls[4][0].config).not.toHaveProperty('tools');
    expect(generateContent.mock.calls[8][0].model).toBe('gemini-3.5-flash-lite');
    expect(generateContent.mock.calls[8][0].config).not.toHaveProperty('tools');
  });

  it('reports a real rate limit when every model and the plain retry are limited', async () => {
    generateContent.mockRejectedValue(quotaError());

    await expect(lookup()).rejects.toMatchObject({ code: 'rate_limit' });
    // Helium, Flash-Lite with search, Flash-Lite without.
    expect(generateContent).toHaveBeenCalledTimes(3);

    generateContent.mockReset();
    failHelium();
    generateContent.mockResolvedValueOnce(recipeResponse);
    await lookup();
    expect(generateContent.mock.calls[3][0].config).toHaveProperty('tools');
  });
});
