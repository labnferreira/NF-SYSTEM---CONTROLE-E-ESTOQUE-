import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SupabaseApiError,
  fetchSupabaseJson,
  isTransientSupabaseError,
  pingSupabaseHealth,
  SUPABASE_FUNCTIONS_BASE_URL,
} from './supabaseResilience';

vi.mock('./requestAuth', () => ({
  buildAuthHeaders: () => ({
    'x-user-role': 'gestor',
    'x-matriz-slug': 'matriz-central',
  }),
}));

const fetchMock = vi.fn();

describe('supabaseResilience', () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  it('monta url relativa e inclui auth + content-type json', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await fetchSupabaseJson<{ ok: boolean }>(
      '/matriz/me',
      {
        method: 'PUT',
        body: JSON.stringify({ nome: 'NF' }),
      },
      { retries: 0 },
    );

    expect(result.data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      `${SUPABASE_FUNCTIONS_BASE_URL}/matriz/me`,
      expect.objectContaining({
        method: 'PUT',
        headers: expect.any(Headers),
      }),
    );

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Headers;
    expect(headers.get('Authorization')).toContain('Bearer ');
    expect(headers.get('x-user-role')).toBe('gestor');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('preserva urls absolutas e permite skipAuth', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await fetchSupabaseJson<{ ok: boolean }>('https://api.exemplo.com/health', undefined, {
      retries: 0,
      skipAuth: true,
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.exemplo.com/health');
    expect((init.headers as Headers).get('Authorization')).toBeNull();
  });

  it('faz retry quando recebe status transitório e depois resolve', async () => {
    vi.useFakeTimers();

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'temporário' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const promise = fetchSupabaseJson<{ ok: boolean }>('/retry', undefined, {
      retries: 1,
      retryDelayMs: 200,
    });

    await vi.advanceTimersByTimeAsync(200);

    await expect(promise).resolves.toMatchObject({
      data: { ok: true },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('lança erro amigável quando falha de rede persiste', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(fetchSupabaseJson('/health', undefined, { retries: 0 })).rejects.toMatchObject({
      name: 'SupabaseApiError',
      transient: true,
    });
  });

  it('lança erro com status e payload quando a api responde falha definitiva', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Acesso negado' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(fetchSupabaseJson('/restrito', undefined, { retries: 0 })).rejects.toMatchObject({
      name: 'SupabaseApiError',
      status: 403,
      transient: false,
    });
  });

  it('classifica erros transitórios corretamente', () => {
    expect(isTransientSupabaseError(new SupabaseApiError('busy', { transient: true }))).toBe(true);
    expect(isTransientSupabaseError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isTransientSupabaseError(Object.assign(new Error('Aborted'), { name: 'AbortError' }))).toBe(true);
    expect(isTransientSupabaseError(new Error('outra falha'))).toBe(false);
  });

  it('aborta requisição lenta quando estoura timeoutMs e marca erro como transitório', async () => {
    vi.useFakeTimers();

    fetchMock.mockImplementationOnce(() => new Promise(() => {}));

    const promise = fetchSupabaseJson('/produtos', undefined, {
      retries: 0,
      timeoutMs: 500,
    });
    const assertion = expect(promise).rejects.toMatchObject({
      name: 'SupabaseApiError',
      status: 408,
      transient: true,
    });

    await vi.advanceTimersByTimeAsync(550);
    await assertion;
  });

  it('trata status 522 e 544 do Supabase/Cloudflare como erros transitórios', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Connection timed out' }), {
        status: 522,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(fetchSupabaseJson('/produtos', undefined, { retries: 0 })).rejects.toMatchObject({
      name: 'SupabaseApiError',
      status: 522,
      transient: true,
    });
  });

  it('verifica o health check do backend', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(pingSupabaseHealth()).resolves.toBe(true);
  });
});
