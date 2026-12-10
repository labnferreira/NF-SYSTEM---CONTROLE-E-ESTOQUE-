import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

export const SUPABASE_FUNCTIONS_BASE_URL = `https://${projectId}.supabase.co/functions/v1/server`;

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 522, 544]);
const DEFAULT_TIMEOUT_MS = 12_000;

export class SupabaseApiError extends Error {
  status?: number;
  transient: boolean;
  data?: unknown;

  constructor(message: string, options?: { status?: number; transient?: boolean; data?: unknown }) {
    super(message);
    this.name = 'SupabaseApiError';
    this.status = options?.status;
    this.transient = Boolean(options?.transient);
    this.data = options?.data;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const parseJson = async (res: Response) => res.json().catch(() => ({}));

const defaultHeaders = () => ({
  Authorization: `Bearer ${publicAnonKey}`,
  ...buildAuthHeaders(),
});

const buildUrl = (path: string) => {
  if (/^https?:\/\//i.test(path)) return path;
  return `${SUPABASE_FUNCTIONS_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
};

const isTimeoutError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false;
  const name = String((error as { name?: unknown }).name || '');
  const message = String((error as { message?: unknown }).message || '');
  return name === 'AbortError' || name === 'TimeoutError' || /timeout|timed out|aborted|tempo limite/i.test(message);
};

const isNetworkError = (error: unknown) =>
  error instanceof TypeError && /fetch|network|load failed|failed to fetch/i.test(String(error.message || ''));

export const isTransientSupabaseError = (error: unknown) => {
  if (error instanceof SupabaseApiError) return error.transient;
  return isNetworkError(error) || isTimeoutError(error);
};

const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
  if (!timeoutMs || timeoutMs <= 0) {
    return fetch(url, init);
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const externalSignal = init.signal;
  const onExternalAbort = () => controller?.abort();

  if (externalSignal && controller) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller?.abort();
      reject(
        new SupabaseApiError(
          'Tempo limite esgotado ao conectar com o servidor. O Supabase está lento ou indisponível no momento.',
          { status: 408, transient: true },
        ),
      );
    }, timeoutMs);
  });

  const executeFetch = async (): Promise<Response> => {
    if (!controller) {
      return fetch(url, init);
    }
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      // Compatibilidade com ambientes jsdom + undici onde AbortSignal do jsdom é rejeitado
      if (err instanceof TypeError && /signal/i.test(String(err.message || ''))) {
        const { signal: _ignored, ...restInit } = init;
        return fetch(url, restInit);
      }
      throw err;
    }
  };

  try {
    return await Promise.race([executeFetch(), timeoutPromise]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    if (externalSignal && controller) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
};

export const fetchSupabaseJson = async <T>(
  path: string,
  init?: RequestInit,
  options?: {
    retries?: number;
    retryDelayMs?: number;
    timeoutMs?: number;
    includeJsonContentType?: boolean;
    skipAuth?: boolean;
  },
) => {
  const retries = Math.max(0, options?.retries ?? 2);
  const retryDelayMs = Math.max(200, options?.retryDelayMs ?? 700);
  const timeoutMs = options?.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : Math.max(0, options.timeoutMs);
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const headers = new Headers(init?.headers || {});
      if (!options?.skipAuth) {
        if (publicAnonKey && !headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${publicAnonKey}`);
        }
        for (const [key, value] of Object.entries(defaultHeaders())) {
          if (value) headers.set(key, value);
        }
      }
      if (options?.includeJsonContentType !== false && init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const res = await fetchWithTimeout(
        buildUrl(path),
        {
          ...init,
          headers,
        },
        timeoutMs,
      );
      const data = await parseJson(res);

      if (!res.ok) {
        const transient = RETRYABLE_STATUS.has(res.status);
        if (transient && attempt < retries) {
          await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        throw new SupabaseApiError(
          String((data as any)?.error || (data as any)?.message || `Erro na comunicação com o servidor (${res.status}).`),
          { status: res.status, transient, data },
        );
      }

      return { data: data as T, response: res };
    } catch (error) {
      lastError = error;
      if ((isNetworkError(error) || isTimeoutError(error)) && attempt < retries) {
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }
      break;
    }
  }

  if (lastError instanceof SupabaseApiError) throw lastError;
  if (isTimeoutError(lastError)) {
    throw new SupabaseApiError(
      'Tempo limite esgotado ao conectar com o servidor. O Supabase está lento ou indisponível no momento.',
      { status: 408, transient: true },
    );
  }
  if (isNetworkError(lastError)) {
    throw new SupabaseApiError(
      'Falha ao carregar dados: não foi possível conectar ao servidor. Verifique sua internet ou tente novamente.',
      { transient: true },
    );
  }
  throw lastError;
};

export const pingSupabaseHealth = async () => {
  const { data } = await fetchSupabaseJson<{ status?: string }>(
    '/health',
    { method: 'GET' },
    { retries: 1, timeoutMs: 6_000 },
  );
  return data?.status === 'ok';
};

