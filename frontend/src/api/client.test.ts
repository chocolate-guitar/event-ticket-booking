import { http, HttpResponse } from 'msw';
import { server } from '../test/server';
import { ApiError, apiRequest, setAuthToken, setUnauthorizedHandler } from './client';

const BASE = 'http://localhost:3000';

describe('apiRequest', () => {
  it('sends the token as a Bearer header', async () => {
    let header: string | null = null;
    server.use(
      http.get(`${BASE}/api/ping`, ({ request }) => {
        header = request.headers.get('authorization');
        return HttpResponse.json({ ok: true });
      }),
    );
    setAuthToken('abc');

    await apiRequest('/api/ping');

    expect(header).toBe('Bearer abc');
  });

  it('sends no Authorization header when there is no token', async () => {
    let header: string | null = 'unset';
    server.use(
      http.get(`${BASE}/api/ping`, ({ request }) => {
        header = request.headers.get('authorization');
        return HttpResponse.json({});
      }),
    );

    await apiRequest('/api/ping');

    expect(header).toBeNull();
  });

  it('sends a JSON body and returns the parsed JSON', async () => {
    let received: unknown;
    server.use(
      http.post(`${BASE}/api/things`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json({ id: 1 }, { status: 201 });
      }),
    );

    const result = await apiRequest('/api/things', { method: 'POST', body: { tickets: 2 } });

    expect(received).toEqual({ tickets: 2 });
    expect(result).toEqual({ id: 1 });
  });

  it('builds the query string and skips empty values', async () => {
    let url = '';
    server.use(
      http.get(`${BASE}/api/search`, ({ request }) => {
        url = request.url;
        return HttpResponse.json({});
      }),
    );

    await apiRequest('/api/search', {
      query: { name: 'rock', venue: '', page: 2, minPrice: undefined },
    });

    expect(new URL(url).search).toBe('?name=rock&page=2');
  });

  it('returns undefined for 204 No Content', async () => {
    server.use(http.delete(`${BASE}/api/things/1`, () => new HttpResponse(null, { status: 204 })));

    await expect(apiRequest('/api/things/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('turns the API error body into an ApiError with status, code and message', async () => {
    server.use(
      http.post(`${BASE}/api/book`, () =>
        HttpResponse.json(
          { error: { code: 'NOT_ENOUGH_SEATS', message: 'Only 2 seats left' } },
          { status: 422 },
        ),
      ),
    );

    const error = await apiRequest('/api/book', { method: 'POST' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: 'NOT_ENOUGH_SEATS',
      message: 'Only 2 seats left',
    });
  });

  it('reports an unreachable server as a status 0 ApiError with a readable message', async () => {
    server.use(http.get(`${BASE}/api/ping`, () => HttpResponse.error()));

    const error = await apiRequest('/api/ping').catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect((error as Error).message).toMatch(/could not reach the server/i);
  });

  it('calls the unauthorized handler on a 401 when a token was sent', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    setAuthToken('expired');
    server.use(
      http.get(`${BASE}/api/ping`, () =>
        HttpResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'No' } }, { status: 401 }),
      ),
    );

    await apiRequest('/api/ping').catch(() => {});

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does not call the unauthorized handler when the user logged out while the request was in flight', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    setAuthToken('expired');
    server.use(
      http.get(`${BASE}/api/ping`, async () => {
        // The user clicks "Log out" while this request is still waiting for its answer.
        setAuthToken(null);
        return HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'No' } },
          { status: 401 },
        );
      }),
    );

    await apiRequest('/api/ping').catch(() => {});

    expect(handler).not.toHaveBeenCalled();
  });

  it('does not call the unauthorized handler on a 401 without a token (wrong login)', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    server.use(
      http.post(`${BASE}/api/auth/login`, () =>
        HttpResponse.json(
          { error: { code: 'INVALID_CREDENTIALS', message: 'Bad' } },
          { status: 401 },
        ),
      ),
    );

    await apiRequest('/api/auth/login', { method: 'POST' }).catch(() => {});

    expect(handler).not.toHaveBeenCalled();
  });
});
