// =============================================================================
//  Google Gemini Client — Backend Edge Runtime / Deno
//  Comunicação direta via REST API v1beta oficial com suporte a:
//  - Modelos modernos: gemini-2.5-flash / gemini-2.0-flash
//  - Embeddings: text-embedding-004 / gemini-embedding-001
//  - Retry com backoff exponencial e timeout
//  - Strict JSON output
// =============================================================================

export type GeminiErrorType =
  | 'MISSING_API_KEY'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'RATE_LIMIT'
  | 'MODEL_ERROR'
  | 'INVALID_JSON_RESPONSE';

export class GeminiApiError extends Error {
  readonly type: GeminiErrorType;
  readonly status?: number;
  readonly details?: unknown;

  constructor(
    type: GeminiErrorType,
    message: string,
    options?: { status?: number; details?: unknown }
  ) {
    super(`[Gemini:${type}] ${message}`);
    this.name = 'GeminiApiError';
    this.type = type;
    this.status = options?.status;
    this.details = options?.details;
  }
}

export const getGeminiApiKey = (): string => {
  // Verifica variáveis de ambiente padrão no Supabase Edge Runtime
  const key =
    Deno.env.get('GEMINI_API_KEY') ||
    Deno.env.get('GOOGLE_API_KEY') ||
    Deno.env.get('VITE_GEMINI_API_KEY') ||
    '';
  return key.trim();
};

export type GeminiMediaPart = {
  mimeType: string;
  dataBase64: string;
};

export type GenerateContentOptions = {
  model?: string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
  responseSchema?: Record<string, unknown>;
  timeoutMs?: number;
  maxRetries?: number;
  media?: GeminiMediaPart | GeminiMediaPart[];
};

const CANDIDATE_MODELS = [
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
];
const DEFAULT_GENERATE_MODEL = 'gemini-2.5-flash';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function geminiGenerateContent(
  prompt: string,
  options: GenerateContentOptions = {}
): Promise<{ text: string; parsedJson?: unknown }> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new GeminiApiError(
      'MISSING_API_KEY',
      'A chave da API Gemini não está configurada no backend (GEMINI_API_KEY).'
    );
  }

  const model = options.model || DEFAULT_GENERATE_MODEL;
  const timeoutMs = options.timeoutMs ?? (options.media ? 45000 : 25000);
  const maxRetries = options.maxRetries ?? 1;
  const url = `${API_BASE}/models/${model}:generateContent?key=${apiKey}`;

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];

  if (options.media) {
    const mediaList = Array.isArray(options.media) ? options.media : [options.media];
    for (const m of mediaList) {
      if (m?.dataBase64 && m?.mimeType) {
        parts.push({
          inlineData: {
            mimeType: m.mimeType,
            data: m.dataBase64,
          },
        });
      }
    }
  }

  const payload: Record<string, unknown> = {
    contents: [
      {
        parts,
      },
    ],
    generationConfig: {
      temperature: options.temperature ?? 0.1,
      ...(options.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
      ...(options.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
      ...(options.responseSchema ? { responseSchema: options.responseSchema } : {}),
      ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  };

  if (options.systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: options.systemInstruction }],
    };
  }

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.status === 429) {
        const errBody429 = await response.text().catch(() => '');
        lastError = new GeminiApiError(
          'RATE_LIMIT',
          `Limite de requisições da IA atingido no modelo ${model} (429). ${errBody429.slice(0, 200)}`,
          { status: 429, details: errBody429 }
        );
        if (attempt < maxRetries) {
          const delay = (attempt + 1) * 1500;
          await sleep(delay);
          continue;
        }
        const currentIdx429 = CANDIDATE_MODELS.indexOf(model);
        const nextModel429 =
          currentIdx429 >= 0 && currentIdx429 < CANDIDATE_MODELS.length - 1
            ? CANDIDATE_MODELS[currentIdx429 + 1]
            : currentIdx429 === -1
            ? CANDIDATE_MODELS[0]
            : null;
        if (nextModel429 && nextModel429 !== model) {
          console.warn(`[Gemini] Modelo ${model} atingiu 429. Tentando fallback para ${nextModel429}...`);
          return geminiGenerateContent(prompt, {
            ...options,
            model: nextModel429,
          });
        }
        throw lastError;
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        // Se o modelo não for encontrado (404) ou estiver sobrecarregado (503), tenta o próximo modelo da lista
        if (response.status === 404 || response.status === 503) {
          const currentIdx = CANDIDATE_MODELS.indexOf(model);
          const nextModel =
            currentIdx >= 0 && currentIdx < CANDIDATE_MODELS.length - 1
              ? CANDIDATE_MODELS[currentIdx + 1]
              : currentIdx === -1
              ? CANDIDATE_MODELS[0]
              : null;

          if (nextModel && nextModel !== model) {
            console.warn(`[Gemini] Modelo ${model} respondeu status ${response.status}. Tentando fallback para ${nextModel}...`);
            return geminiGenerateContent(prompt, {
              ...options,
              model: nextModel,
            });
          }
        }

        throw new GeminiApiError(
          'MODEL_ERROR',
          `Erro na API Gemini (${response.status}): ${errBody.slice(0, 300)}`,
          { status: response.status, details: errBody }
        );
      }

      const resJson = await response.json();
      const rawText =
        resJson?.candidates?.[0]?.content?.parts?.[0]?.text || '';

      let text = String(rawText).trim();
      // Limpeza de cercas de markdown
      if (text.startsWith('```json')) {
        text = text.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
      } else if (text.startsWith('```')) {
        text = text.replace(/^```\s*/, '').replace(/\s*```$/, '').trim();
      }

      let parsedJson: unknown = undefined;
      if (options.responseMimeType === 'application/json' || text.startsWith('[') || text.startsWith('{')) {
        try {
          parsedJson = JSON.parse(text);
        } catch (parseErr) {
          if (options.responseMimeType === 'application/json') {
            throw new GeminiApiError(
              'INVALID_JSON_RESPONSE',
              `A resposta da IA não pôde ser parseada como JSON válido: ${String(parseErr)}`,
              { details: text }
            );
          }
        }
      }

      return { text, parsedJson };
    } catch (err: any) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        lastError = new GeminiApiError('TIMEOUT', `Requisição à IA excedeu o tempo limite de ${timeoutMs}ms.`);
      } else {
        lastError = err;
      }

      if (attempt < maxRetries) {
        await sleep((attempt + 1) * 1000);
      }
    }
  }

  throw lastError instanceof GeminiApiError
    ? lastError
    : new GeminiApiError('NETWORK_ERROR', `Falha ao comunicar com a IA: ${String(lastError)}`);
}

export type EmbedContentOptions = {
  model?: string;
  timeoutMs?: number;
};

export async function geminiGetEmbedding(
  text: string,
  options: EmbedContentOptions = {}
): Promise<number[]> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new GeminiApiError('MISSING_API_KEY', 'A chave da API Gemini não está configurada no backend.');
  }

  const model = options.model || 'text-embedding-004';
  const url = `${API_BASE}/models/${model}:embedContent?key=${apiKey}`;

  const payload = {
    model: `models/${model}`,
    content: {
      parts: [{ text: text.slice(0, 4000) }],
    },
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new GeminiApiError(
      'MODEL_ERROR',
      `Erro ao gerar embedding (${response.status}): ${errText.slice(0, 300)}`
    );
  }

  const json = await response.json();
  const values = json?.embedding?.values;
  if (!Array.isArray(values)) {
    throw new GeminiApiError('INVALID_JSON_RESPONSE', 'Resposta de embedding não contém array de valores.');
  }

  return values;
}
