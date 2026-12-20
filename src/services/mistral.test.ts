import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMistralDevTimes, resetMistralWebSearchSupport } from './mistral';

const fetchMock = vi.fn();
const recipeJson = JSON.stringify({
  options: [{
    film: 'Tri-X 400',
    developer: 'Rodinal',
    phases: [{ name: 'Developer', duration: 420 }],
  }],
  confidence: 'high',
});

function conversation(content: unknown) {
  return {
    object: 'conversation.response',
    outputs: [
      { type: 'tool.execution', name: 'web_search' },
      { type: 'message.output', role: 'assistant', content },
    ],
  };
}

function response(status: number, payload: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  };
}

async function lookup() {
  return getMistralDevTimes('key', 'Tri-X 400', 'Rodinal', '400', 20, '1+25', 'bw');
}

function request(index: number): { url: string; body: Record<string, unknown> } {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
  return { url, body: JSON.parse(init.body as string) as Record<string, unknown> };
}

describe('Mistral recipe lookup', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    resetMistralWebSearchSupport();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts an unstored conversation with Mistral Large, web search and low reasoning', async () => {
    fetchMock.mockResolvedValue(response(200, conversation(recipeJson)));

    await expect(lookup()).resolves.toMatchObject({ options: [{ film: 'Tri-X 400' }] });

    expect(fetchMock).toHaveBeenCalledOnce();
    const { url, body } = request(0);
    expect(url).toBe('https://api.mistral.ai/v1/conversations');
    expect(body).toMatchObject({
      model: 'mistral-large-latest',
      tools: [{ type: 'web_search' }],
      store: false,
      completion_args: {
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
      },
    });
    expect(body.instructions).toEqual(expect.stringContaining('darkroom recipe assistant'));
    expect(body.inputs).toEqual([{ role: 'user', content: expect.stringContaining('Tri-X 400') }]);
    expect(body.completion_args).not.toHaveProperty('temperature');
    expect(body.completion_args).not.toHaveProperty('top_p');
  });

  it('retries the same model without web search when the request is rejected', async () => {
    fetchMock
      .mockResolvedValueOnce(response(400, { message: 'tool not supported' }))
      .mockResolvedValueOnce(response(200, conversation(recipeJson)));

    await expect(lookup()).resolves.toMatchObject({ options: [{ film: 'Tri-X 400' }] });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(request(1).body).toMatchObject({ model: 'mistral-large-latest' });
    expect(request(1).body).not.toHaveProperty('tools');
  });

  it('remembers models that do not support built-in connectors for the session', async () => {
    const unavailable = () => response(503, { message: 'Unavailable' });
    const connectorError = response(400, {
      object: 'Error',
      message: 'Model mistral-5-flash currently does not support builtin connectors.',
      type: 'invalid_request_error',
      code: 3004,
    });
    fetchMock
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(connectorError)
      .mockResolvedValueOnce(response(200, conversation(recipeJson)))
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(response(200, conversation(recipeJson)));

    await lookup();
    await lookup();

    expect(fetchMock).toHaveBeenCalledTimes(7);
    expect(request(2).body).toMatchObject({ model: 'mistral-5-flash', tools: [{ type: 'web_search' }] });
    expect(request(3).body).toMatchObject({ model: 'mistral-5-flash' });
    expect(request(3).body).not.toHaveProperty('tools');
    // Second lookup: Large and Medium still search; Flash goes straight to no tools.
    expect(request(4).body).toHaveProperty('tools');
    expect(request(5).body).toHaveProperty('tools');
    expect(request(6).body).toMatchObject({ model: 'mistral-5-flash' });
    expect(request(6).body).not.toHaveProperty('tools');
  });

  it('falls back through Medium, Flash and Nano with their own reasoning settings', async () => {
    fetchMock
      .mockResolvedValueOnce(response(503, { message: 'Unavailable' }))
      .mockResolvedValueOnce(response(429, { message: 'Rate limited' }))
      .mockResolvedValueOnce(response(503, { message: 'Unavailable' }))
      .mockResolvedValueOnce(response(200, conversation(recipeJson)));

    await expect(lookup()).resolves.toMatchObject({ options: [{ film: 'Tri-X 400' }] });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect([0, 1, 2, 3].map((index) => [
      request(index).body.model,
      (request(index).body.completion_args as Record<string, unknown>).reasoning_effort,
    ])).toEqual([
      ['mistral-large-latest', 'low'],
      ['mistral-medium-latest', 'high'],
      ['mistral-5-flash', 'low'],
      ['mistral-5-nano', 'low'],
    ]);
  });

  it('reads the final answer after thinking-only messages and collects searched pages', async () => {
    fetchMock.mockResolvedValue(response(200, {
      outputs: [
        { type: 'message.output', content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'search first' }] }] },
        {
          type: 'tool.execution',
          function: 'web_search',
          arguments: '{"query": "Tri-X Rodinal 1+25"}',
          info: {
            result: JSON.stringify({
              b: { url: 'https://example.com/second', title: 'Second', rank: 1 },
              a: { url: 'https://www.digitaltruth.com/devchart.php?Film=Tri-X', title: 'Massive Dev Chart', rank: 0 },
              c: { url: 'https://example.com/third', title: 'Third', rank: 2 },
            }),
          },
        },
        {
          type: 'tool.execution',
          function: 'open_url',
          arguments: '{"url": "https://www.adox.de/rodinal.pdf"}',
          info: { result: [{ type: 'text', text: '{}' }] },
        },
        { type: 'message.output', content: [{ type: 'thinking', thinking: [] }, { type: 'text', text: recipeJson }] },
      ],
    }));

    const result = await lookup();

    expect(result.options[0]).toMatchObject({ film: 'Tri-X 400' });
    expect(result.webSources).toEqual([
      { title: 'www.adox.de', url: 'https://www.adox.de/rodinal.pdf' },
      { title: 'Massive Dev Chart', url: 'https://www.digitaltruth.com/devchart.php?Film=Tri-X' },
      { title: 'Second', url: 'https://example.com/second' },
    ]);
  });

  it('joins text chunks, skips thinking, and keeps web search references', async () => {
    const half = Math.floor(recipeJson.length / 2);
    fetchMock.mockResolvedValue(response(200, conversation([
      { type: 'thinking', thinking: [{ type: 'text', text: 'Rodinal 1+25 at 20C...' }] },
      { type: 'text', text: recipeJson.slice(0, half) },
      { type: 'tool_reference', tool: 'web_search', title: 'Kodak Tri-X datasheet', url: 'https://imaging.kodakalaris.com/trix.pdf' },
      { type: 'tool_reference', tool: 'web_search', title: 'Dup', url: 'https://imaging.kodakalaris.com/trix.pdf' },
      { type: 'tool_reference', tool: 'web_search', title: 'Bad', url: 'javascript:alert(1)' },
      { type: 'text', text: recipeJson.slice(half) },
    ])));

    const result = await lookup();

    expect(result.options[0]).toMatchObject({ film: 'Tri-X 400' });
    expect(result.confidence).toBe('high');
    expect(result.webSources).toEqual([
      { title: 'Kodak Tri-X datasheet', url: 'https://imaging.kodakalaris.com/trix.pdf' },
    ]);
  });

  it('does not retry another model for an invalid API key', async () => {
    fetchMock.mockResolvedValue(response(401, { message: 'Unauthorized' }));

    await expect(lookup()).rejects.toMatchObject({ code: 'auth', provider: 'mistral' });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
