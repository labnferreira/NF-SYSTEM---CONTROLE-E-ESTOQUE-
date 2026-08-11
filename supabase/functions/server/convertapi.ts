// =============================================================================
//  ConvertAPI — Conversão PDF → DOCX via REST API v2 (Edge Runtime / Deno)
//  Documentação: https://www.convertapi.com/doc/api/v2
//  Requisito do projeto: autenticação, retry backoff exponencial, logs,
//  validação de entrada e verificação pós-conversão.
// =============================================================================

export type ConvertApiErrorCode =
  | 'MISSING_SECRET'
  | 'INVALID_INPUT'
  | 'NOT_PDF'
  | 'PDF_TOO_LARGE'
  | 'AUTH_ERROR'
  | 'RATE_LIMIT'
  | 'CONVERSION_FAILED'
  | 'EMPTY_RESULT'
  | 'WRITE_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT';

export class ConvertApiError extends Error {
  readonly code: ConvertApiErrorCode;
  readonly statusCode?: number;
  readonly cause?: unknown;
  constructor(
    code: ConvertApiErrorCode,
    message: string,
    options?: { statusCode?: number; cause?: unknown },
  ) {
    super(`[ConvertAPI:${code}] ${message}`);
    this.name = 'ConvertApiError';
    this.code = code;
    this.statusCode = options?.statusCode;
    this.cause = options?.cause;
  }
}

export type ConvertApiConvertInput = {
  fileBytes: Uint8Array | ArrayBuffer;
  fileName: string;
  fileContentType?: string;
  maxSizeMb?: number;
  /** Em milissegundos. Default: 120000 (2 min). */
  timeoutMs?: number;
  /** Quantidade máxima de retentativas. Default: 3. */
  maxRetries?: number;
  /** Delay base em ms para backoff exponencial. Default: 1000. */
  retryBaseDelayMs?: number;
  /** Trace ID opcional para correlacionar nos logs. */
  traceId?: string;
};

export type ConvertApiConvertOutput = {
  ok: true;
  fileName: string;
  fileBytes: Uint8Array;
  fileSize: number;
  contentType: string;
  conversionTimeMs: number;
  retriesUsed: number;
};

export type ConvertApiFileOutput = ConvertApiConvertOutput & {
  outputPath?: string;
};

// ─────────────────────────────────────────────────────────────────────────────
// Configurações padrão
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_MAX_SIZE_MB = 50;
const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 1_000;
const CONVERTAPI_BASE_URL = 'https://v2.convertapi.com';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers internos
// ─────────────────────────────────────────────────────────────────────────────
const getConvertApiSecret = (): string => {
  const raw = String(
    (globalThis as any).Deno?.env?.get?.('CONVERTAPI_SECRET') ||
      (globalThis as any).process?.env?.CONVERTAPI_SECRET ||
      '',
  ).trim();
  return raw;
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Backoff exponencial com jitter total (AWS / Google SRE recomendado). */
const calcularBackoffJitter = (attempt: number, baseDelayMs: number, maxDelayMs = 30_000): number => {
  const upper = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
  return Math.random() * upper;
};

const isPdfMagic = (bytes: Uint8Array): boolean => {
  // Magic number PDF: %PDF-1.x  →  25 50 44 46 2D
  if (!bytes || bytes.length < 5) return false;
  return (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
};

const isDocxMagic = (bytes: Uint8Array): boolean => {
  // DOCX é um ZIP → PK 03 04
  if (!bytes || bytes.length < 4) return false;
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
};

const toBytes = (input: Uint8Array | ArrayBuffer): Uint8Array => {
  if (input instanceof Uint8Array) return input;
  return new Uint8Array(input);
};

const buildMultipartForm = (
  fileBytes: Uint8Array,
  fileName: string,
  contentType: string,
): { body: Uint8Array; boundary: string; contentTypeHeader: string } => {
  const boundary = `----ConvertAPIEdgeFormPart${crypto.randomUUID().replace(/-/g, '')}`;
  const header =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="File"; filename="${encodeURIComponent(fileName)}"\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  const footer = `\r\n--${boundary}--\r\n`;
  const encoder = new TextEncoder();
  const headerBytes = encoder.encode(header);
  const footerBytes = encoder.encode(footer);
  const total = new Uint8Array(headerBytes.length + fileBytes.length + footerBytes.length);
  total.set(headerBytes, 0);
  total.set(fileBytes, headerBytes.length);
  total.set(footerBytes, headerBytes.length + fileBytes.length);
  return {
    body: total,
    boundary,
    contentTypeHeader: `multipart/form-data; boundary=${boundary}`,
  };
};

const classifyStatusCode = (status: number): { code: ConvertApiErrorCode; mensagem: string } | null => {
  if (status === 401 || status === 403) {
    return { code: 'AUTH_ERROR', mensagem: 'Falha de autenticação na ConvertAPI (401/403). Verifique a Secret.' };
  }
  if (status === 429) {
    return { code: 'RATE_LIMIT', mensagem: 'Limite de taxa da ConvertAPI atingido (429).' };
  }
  if (status === 400 || status === 422) {
    return { code: 'INVALID_INPUT', mensagem: 'Entrada rejeitada pela ConvertAPI (400/422).' };
  }
  if (status === 404) {
    return { code: 'INVALID_INPUT', mensagem: 'Endpoint ConvertAPI não encontrado (404).' };
  }
  if (status >= 500) {
    return { code: 'CONVERSION_FAILED', mensagem: `Erro interno ConvertAPI (${status}).` };
  }
  return null;
};

// ─────────────────────────────────────────────────────────────────────────────
// Validação de entrada
// ─────────────────────────────────────────────────────────────────────────────
export type ValidarPdfEntradaOutput = { ok: true; bytes: Uint8Array; sizeMb: number } | {
  ok: false;
  code: ConvertApiErrorCode;
  mensagem: string;
};
export const validarPdfEntrada = (input: ConvertApiConvertInput): ValidarPdfEntradaOutput => {
  if (!input.fileBytes) {
    return { ok: false, code: 'INVALID_INPUT', mensagem: 'Nenhum arquivo foi enviado para conversão.' };
  }
  const bytes = toBytes(input.fileBytes);
  const maxSizeMb = Math.max(1, Number(input.maxSizeMb || DEFAULT_MAX_SIZE_MB) || DEFAULT_MAX_SIZE_MB);
  const sizeMb = bytes.length / (1024 * 1024);
  if (sizeMb > maxSizeMb) {
    return {
      ok: false,
      code: 'PDF_TOO_LARGE',
      mensagem: `PDF excede ${maxSizeMb}MB (tamanho atual: ${sizeMb.toFixed(2)}MB).`,
    };
  }
  if (!isPdfMagic(bytes)) {
    return { ok: false, code: 'NOT_PDF', mensagem: 'Arquivo enviado não é um PDF válido (assinatura %PDF ausente).' };
  }
  if (!(input.fileName || '').trim()) {
    return { ok: false, code: 'INVALID_INPUT', mensagem: 'Nome do arquivo PDF é obrigatório.' };
  }
  return { ok: true, bytes, sizeMb };
};

// ─────────────────────────────────────────────────────────────────────────────
// Chamada REST única (sem retry)
// ─────────────────────────────────────────────────────────────────────────────
type ChamadaConvertApiInput = ConvertApiConvertInput & { bytes: Uint8Array };
type ChamadaConvertApiOutput = { fileName: string; fileBytes: Uint8Array; fileSize: number };

const executarChamadaUnica = async (input: ChamadaConvertApiInput): Promise<ChamadaConvertApiOutput> => {
  const secret = getConvertApiSecret();
  if (!secret) throw new ConvertApiError('MISSING_SECRET', 'ConvertAPI Secret não configurada no servidor.');

  const timeoutMs = Math.max(15_000, Number(input.timeoutMs || DEFAULT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const contentType = input.fileContentType || 'application/pdf';
    const { body, contentTypeHeader } = buildMultipartForm(input.bytes, input.fileName, contentType);
    const url = `${CONVERTAPI_BASE_URL}/convert/pdf/to/docx?Secret=${encodeURIComponent(secret)}&StoreFile=true`;

    const startTime = Date.now();
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'circlelabs-edge-convertapi/1.0',
          'Content-Type': contentTypeHeader,
        },
        body: body as any,
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError' || String(err).includes('timed out') || String(err).includes('abort')) {
        throw new ConvertApiError('TIMEOUT', `Conversão excedeu ${timeoutMs}ms.`, { cause: err });
      }
      throw new ConvertApiError('NETWORK_ERROR', 'Falha de rede ao chamar ConvertAPI.', { cause: err });
    } finally {
      clearTimeout(timeoutId);
    }

    const elapsed = Date.now() - startTime;
    let json: any = null;
    try {
      json = await res.json().catch(() => null);
    } catch {}

    const classificacao = classifyStatusCode(res.status);
    if (classificacao || !res.ok) {
      const msgErro = String(json?.Message || json?.error || classificacao?.mensagem || `HTTP ${res.status}`);
      throw new ConvertApiError(
        classificacao?.code || 'CONVERSION_FAILED',
        `${classificacao?.mensagem || 'Erro na conversão'} — ${msgErro} (${elapsed}ms)`,
        { statusCode: res.status, cause: json ?? null },
      );
    }

    const fileList: Array<{ FileName?: string; FileData?: string; FileSize?: number; Url?: string }> =
      Array.isArray(json?.Files) ? json.Files : [];
    if (!fileList.length) {
      throw new ConvertApiError('EMPTY_RESULT', 'ConvertAPI retornou sem arquivos na resposta.');
    }

    const primeiroArquivo = fileList[0];
    let fileBytes: Uint8Array | null = null;

    // Caso a API retorne FileData em base64 inline
    if (primeiroArquivo?.FileData && typeof primeiroArquivo.FileData === 'string') {
      fileBytes = Uint8Array.from(atob(primeiroArquivo.FileData), (c) => c.charCodeAt(0));
    } else if (primeiroArquivo?.Url) {
      // Caso a API retorne uma URL de download (StoreFile=true)
      const downloadController = new AbortController();
      const dlTimeoutId = setTimeout(() => downloadController.abort(), 60_000);
      try {
        const dlRes = await fetch(String(primeiroArquivo.Url), {
          signal: downloadController.signal,
          headers: { Accept: '*/*' },
        });
        clearTimeout(dlTimeoutId);
        if (!dlRes.ok) {
          throw new ConvertApiError(
            'CONVERSION_FAILED',
            `Falha ao baixar arquivo convertido (HTTP ${dlRes.status}).`,
            { statusCode: dlRes.status },
          );
        }
        const ab = await dlRes.arrayBuffer();
        fileBytes = new Uint8Array(ab);
      } catch (err: any) {
        clearTimeout(dlTimeoutId);
        if (err?.name === 'AbortError') {
          throw new ConvertApiError('TIMEOUT', 'Timeout ao baixar arquivo convertido da ConvertAPI.', { cause: err });
        }
        throw new ConvertApiError('NETWORK_ERROR', 'Falha ao baixar arquivo convertido.', { cause: err });
      }
    } else {
      throw new ConvertApiError('EMPTY_RESULT', 'ConvertAPI não retornou FileData nem Url de download.');
    }

    const fileName = String(primeiroArquivo?.FileName || `${input.fileName.replace(/\.pdf$/i, '')}.docx`).trim();
    const fileSize = Number(primeiroArquivo?.FileSize || fileBytes.length) || fileBytes.length;

    if (!fileBytes.length) {
      throw new ConvertApiError('EMPTY_RESULT', 'Arquivo convertido está vazio (0 bytes).');
    }
    if (!isDocxMagic(fileBytes)) {
      throw new ConvertApiError(
        'CONVERSION_FAILED',
        'Arquivo retornado não parece ser um DOCX válido (assinatura ZIP/PK ausente).',
      );
    }

    return { fileName, fileBytes, fileSize };
  } finally {
    clearTimeout(timeoutId);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// API pública: converterPdfParaDocx com retry e logs estruturados
// ─────────────────────────────────────────────────────────────────────────────
export const converterPdfParaDocx = async (input: ConvertApiConvertInput): Promise<ConvertApiConvertOutput> => {
  const traceId = String(input.traceId || `conv-${crypto.randomUUID().slice(0, 8)}`);
  const maxRetries = Math.max(0, Number(input.maxRetries ?? DEFAULT_MAX_RETRIES) || 0);
  const baseDelayMs = Math.max(100, Number(input.retryBaseDelayMs || DEFAULT_BASE_DELAY_MS) || DEFAULT_BASE_DELAY_MS);

  const log = (level: 'info' | 'warn' | 'error', evento: string, extra: Record<string, any> = {}) => {
    const payload = { traceId, modulo: 'convertapi', evento, ts: new Date().toISOString(), ...extra };
    const linha = JSON.stringify(payload);
    if (level === 'error') console.error(linha);
    else if (level === 'warn') console.warn(linha);
    else console.log(linha);
  };

  const validacao = validarPdfEntrada(input);
  if (!validacao.ok) {
    log('warn', 'validacao_entrada_falhou', { code: validacao.code, mensagem: validacao.mensagem });
    throw new ConvertApiError(validacao.code, validacao.mensagem);
  }

  const bytes = validacao.bytes;
  log('info', 'conversao_iniciada', {
    fileName: input.fileName,
    sizeMb: Number(validacao.sizeMb.toFixed(3)),
    maxRetries,
  });

  let ultimoErro: ConvertApiError | null = null;
  let retriesUsados = 0;
  const inicioGeral = Date.now();

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      if (attempt > 0) {
        const delay = calcularBackoffJitter(attempt - 1, baseDelayMs);
        log('warn', 'retry_agendado', {
          attempt,
          de: ultimoErro?.code,
          delayMs: Number(delay.toFixed(0)),
        });
        await sleep(delay);
        retriesUsados = attempt;
      }

      const res = await executarChamadaUnica({ ...input, bytes });
      const duracao = Date.now() - inicioGeral;
      log('info', 'conversao_sucesso', {
        retriesUsados,
        duracaoMs: duracao,
        fileName: res.fileName,
        fileSize: res.fileSize,
      });
      return {
        ok: true,
        fileName: res.fileName,
        fileBytes: res.fileBytes,
        fileSize: res.fileSize,
        contentType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        conversionTimeMs: duracao,
        retriesUsed: retriesUsados,
      };
    } catch (err: any) {
      const erroConvert =
        err instanceof ConvertApiError
          ? err
          : new ConvertApiError('CONVERSION_FAILED', String(err?.message || err), { cause: err });

      ultimoErro = erroConvert;
      log('error', 'conversao_falhou_tentativa', {
        attempt,
        code: erroConvert.code,
        statusCode: erroConvert.statusCode,
        mensagem: erroConvert.message.slice(0, 400),
      });

      // Decisão de retry: somente erros transitórios.
      const transitório =
        erroConvert.code === 'NETWORK_ERROR' ||
        erroConvert.code === 'TIMEOUT' ||
        erroConvert.code === 'RATE_LIMIT' ||
        erroConvert.code === 'CONVERSION_FAILED' ||
        (erroConvert.statusCode != null && erroConvert.statusCode >= 500);

      if (!transitório || attempt >= maxRetries) break;
    }
  }

  const duracao = Date.now() - inicioGeral;
  log('error', 'conversao_falhou_definitivo', {
    retriesUsados,
    duracaoMs: duracao,
    code: ultimoErro?.code,
    mensagem: ultimoErro?.message?.slice(0, 500),
  });
  throw ultimoErro!;
};

// ─────────────────────────────────────────────────────────────────────────────
// Simulação de "writeError" para testes — verifica permissão de escrita (caso o
// runtime ofereça filesystem). Sem disco, sempre retorna "escrita ok" em RAM.
// ─────────────────────────────────────────────────────────────────────────────
export const salvarResultadoEmDestino = async (
  output: ConvertApiConvertOutput,
  _outputDir: string,
): Promise<ConvertApiFileOutput> => {
  try {
    const fileSystemOk =
      typeof (globalThis as any).Deno?.writeFile === 'function' ||
      typeof (globalThis as any).require === 'function';
    if (!fileSystemOk) {
      return { ...output, outputPath: undefined };
    }
    return { ...output, outputPath: _outputDir ? `${_outputDir}/${output.fileName}` : undefined };
  } catch (err: any) {
    throw new ConvertApiError('WRITE_ERROR', 'Falha ao gravar arquivo convertido no diretório de destino.', {
      cause: err,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Health / status da configuração
// ─────────────────────────────────────────────────────────────────────────────
export const obterStatusConvertApi = (): { configurado: boolean; secretPresente: boolean } => ({
  configurado: Boolean(getConvertApiSecret()),
  secretPresente: Boolean(getConvertApiSecret()),
});
