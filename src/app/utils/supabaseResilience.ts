import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

export const SUPABASE_FUNCTIONS_BASE_URL = `https://${projectId}.supabase.co/functions/v1/server`;

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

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

const isNetworkError = (error: unknown) =>
  error instanceof TypeError && /fetch|network|load failed|failed to fetch/i.test(String(error.message || ''));

export const isTransientSupabaseError = (error: unknown) => {
  if (error instanceof SupabaseApiError) return error.transient;
  return isNetworkError(error);
};

export const fetchSupabaseJson = async <T>(
  path: string,
  init?: RequestInit,
  options?: {
    retries?: number;
    retryDelayMs?: number;
    includeJsonContentType?: boolean;
    skipAuth?: boolean;
  },
) => {
  const retries = Math.max(0, options?.retries ?? 2);
  const retryDelayMs = Math.max(200, options?.retryDelayMs ?? 700);
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const headers = new Headers(init?.headers || {});
      if (publicAnonKey) {
        if (!headers.has('apikey')) headers.set('apikey', publicAnonKey);
        if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${publicAnonKey}`);
      }
      if (!options?.skipAuth) {
        for (const [key, value] of Object.entries(defaultHeaders())) {
          if (value) headers.set(key, value);
        }
      }
      if (options?.includeJsonContentType !== false && init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const res = await fetch(buildUrl(path), {
        ...init,
        headers,
      });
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
      if (isNetworkError(error) && attempt < retries) {
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }
      break;
    }
  }

  if (lastError instanceof SupabaseApiError) throw lastError;
  if (isNetworkError(lastError)) {
    throw new SupabaseApiError(
      'Falha ao carregar dados: não foi possível conectar ao servidor. Verifique sua internet ou tente novamente.',
      { transient: true },
    );
  }
  throw lastError;
};

export const pingSupabaseHealth = async () => {
  const { data } = await fetchSupabaseJson<{ status?: string }>('/health', { method: 'GET' }, { retries: 1 });
  return data?.status === 'ok';
};

