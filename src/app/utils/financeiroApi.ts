import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { extrairTextoBrutoDoPdf } from '../services/pdfImport/PdfTextExtractor';
import { buildAuthHeaders } from './requestAuth';
import { getSession } from './session';

export type FinanceiroCatalogos = {
  custo: string[];
  fonte_financeira: string[];
  unidade: string[];
  tipo: string[];
  forma_pagamento: string[];
};

export type FinanceiroCatalogoKey = keyof FinanceiroCatalogos;

export type FinanceiroRegraImportacao = {
  id: string;
  palavra_chave: string;
  custo?: string | null;
  fonte_financeira?: string | null;
  unidade?: string | null;
  tipo?: string | null;
  forma_pagamento?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type FinanceiroRegraImportacaoPayload = {
  palavra_chave: string;
  custo?: string | null;
  fonte_financeira?: string | null;
  unidade?: string | null;
  tipo?: string | null;
  forma_pagamento?: string | null;
};

export type FinanceiroDespesa = {
  id: number;
  data_transacao?: string | null;
  custo?: string | null;
  fonte_financeira?: string | null;
  unidade?: string | null;
  tipo?: string | null;
  descricao?: string | null;
  valor?: number | null;
  competencia?: string | null;
  vencimento?: string | null;
  data_pagamento?: string | null;
  forma_pagamento?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type FinanceiroDespesaPayload = {
  data_transacao?: string | null;
  custo?: string | null;
  fonte_financeira?: string | null;
  unidade?: string | null;
  tipo?: string | null;
  descricao?: string | null;
  valor?: number | null;
  competencia?: string | null;
  vencimento?: string | null;
  data_pagamento?: string | null;
  forma_pagamento?: string | null;
};

type IngestResponse = Record<string, { valor?: unknown; confianca?: number } | string | number | null | undefined>;

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server/financeiro`;
const FINANCEIRO_LOCAL_CATALOGOS_KEY = 'financeiro-config-catalogos-local';
const FINANCEIRO_LOCAL_REGRAS_KEY = 'financeiro-config-regras-local';
const FINANCEIRO_LOCAL_CATALOGOS_OVERRIDE_KEY = 'financeiro-config-catalogos-override-local';
const FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY = 'financeiro-config-regras-override-local';

const sortUniqueStrings = (values: Array<string | null | undefined>) =>
  Array.from(new Set(values.map((item) => String(item || '').trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );

const mergeCatalogos = (base: FinanceiroCatalogos, patch?: Partial<FinanceiroCatalogos>): FinanceiroCatalogos => ({
  custo: sortUniqueStrings([...(base?.custo || []), ...((patch?.custo || []) as string[])]),
  fonte_financeira: sortUniqueStrings([...(base?.fonte_financeira || []), ...((patch?.fonte_financeira || []) as string[])]),
  unidade: sortUniqueStrings([...(base?.unidade || []), ...((patch?.unidade || []) as string[])]),
  tipo: sortUniqueStrings([...(base?.tipo || []), ...((patch?.tipo || []) as string[])]),
  forma_pagamento: sortUniqueStrings([...(base?.forma_pagamento || []), ...((patch?.forma_pagamento || []) as string[])]),
});

const canUseStorage = () => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const getFinanceiroStorageScope = () => {
  const session = getSession();
  const headers = buildAuthHeaders();
  const scopedValue =
    headers['x-matriz-slug'] ||
    headers['x-matriz-codigo'] ||
    session?.matrizSlug ||
    session?.matrizCodigo ||
    session?.email ||
    'default';
  return String(scopedValue).trim() || 'default';
};

const getScopedStorageKey = (baseKey: string) => `${baseKey}:${getFinanceiroStorageScope()}`;

const readScopedStorageRaw = (key: string) => {
  if (!canUseStorage()) return null;
  try {
    return window.localStorage.getItem(getScopedStorageKey(key));
  } catch {
    return null;
  }
};

const readLocalJson = <T>(key: string, fallback: T): T => {
  const raw = readScopedStorageRaw(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

const readLocalJsonState = <T>(key: string, fallback: T) => {
  const raw = readScopedStorageRaw(key);
  if (!raw) return { exists: false, value: fallback };
  try {
    return { exists: true, value: JSON.parse(raw) as T };
  } catch {
    return { exists: false, value: fallback };
  }
};

const writeLocalJson = (key: string, value: unknown) => {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(getScopedStorageKey(key), JSON.stringify(value));
  } catch {
    return;
  }
};

const readLocalFlag = (key: string) => readScopedStorageRaw(key) === '1';

const writeLocalFlag = (key: string, enabled: boolean) => {
  if (!canUseStorage()) return;
  try {
    const scopedKey = getScopedStorageKey(key);
    if (enabled) {
      window.localStorage.setItem(scopedKey, '1');
      return;
    }
    window.localStorage.removeItem(scopedKey);
  } catch {
    return;
  }
};

const isNotFoundError = (error: unknown) => error instanceof Error && /\b404\b|not found/i.test(error.message);

const parseValorFromFileName = (fileName: string) => {
  const baseName = String(fileName || '').replace(/\.[^.]+$/, '').trim();
  const matches = Array.from(
    baseName.matchAll(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})(?![./-]\d)/gi),
  );
  const lastMatch = matches.at(-1)?.[1];
  if (!lastMatch) return null;
  const normalized = lastMatch.includes(',') && lastMatch.includes('.')
    ? lastMatch.replace(/\./g, '').replace(',', '.')
    : lastMatch.replace(',', '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const buildImageSuggestionFromFileName = (file: File): IngestResponse => {
  const originalName = String(file?.name || '').trim();
  const baseName = originalName.replace(/\.[^.]+$/, '');
  const valor = parseValorFromFileName(baseName);
  const descricao = baseName
    .replace(/(?:r\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}(?![./-]\d)/gi, ' ')
    .replace(/(?:r\$\s*)?\d+[.,]\d{2}(?![./-]\d)/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*$/g, '')
    .trim();

  return {
    descricao: descricao || baseName.replace(/[_]+/g, ' ').trim(),
    valor,
    data_transacao: null,
    custo: null,
    fonte_financeira: null,
    unidade: null,
    tipo: null,
    competencia: null,
    vencimento: null,
    data_pagamento: null,
    forma_pagamento: null,
  };
};

const readLocalCatalogos = () =>
  readLocalJson<FinanceiroCatalogos>(FINANCEIRO_LOCAL_CATALOGOS_KEY, {
    custo: [],
    fonte_financeira: [],
    unidade: [],
    tipo: [],
    forma_pagamento: [],
  });

const readLocalCatalogosState = () =>
  readLocalJsonState<FinanceiroCatalogos>(FINANCEIRO_LOCAL_CATALOGOS_KEY, {
    custo: [],
    fonte_financeira: [],
    unidade: [],
    tipo: [],
    forma_pagamento: [],
  });

const writeLocalCatalogos = (value: FinanceiroCatalogos) => writeLocalJson(FINANCEIRO_LOCAL_CATALOGOS_KEY, value);

const readLocalRegras = () => readLocalJson<FinanceiroRegraImportacao[]>(FINANCEIRO_LOCAL_REGRAS_KEY, []);

const readLocalRegrasState = () => readLocalJsonState<FinanceiroRegraImportacao[]>(FINANCEIRO_LOCAL_REGRAS_KEY, []);

const writeLocalRegras = (value: FinanceiroRegraImportacao[]) => writeLocalJson(FINANCEIRO_LOCAL_REGRAS_KEY, value);

const buildUrl = (path: string, query?: Record<string, string | number | undefined>) => {
  const url = new URL(`${API_BASE}${path.startsWith('/') ? path : `/${path}`}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || String(value).trim() === '') continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
};

const requestJson = async <T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  query?: Record<string, string | number | undefined>
) => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${publicAnonKey}`,
    ...buildAuthHeaders(),
  };
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';

  const res = await fetch(buildUrl(path, query), {
    method,
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json().catch(() => ({}))) as T;
};

export const financeiroListarCatalogos = async () => {
  const localState = readLocalCatalogosState();
  try {
    const remote = await requestJson<FinanceiroCatalogos>('GET', '/catalogs');
    if (readLocalFlag(FINANCEIRO_LOCAL_CATALOGOS_OVERRIDE_KEY) && localState.exists) {
      return {
        ...localState.value,
        unidade: sortUniqueStrings([...(localState.value.unidade || []), ...(remote?.unidade || [])]),
      };
    }
    writeLocalCatalogos(remote);
    return remote;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    return localState.value;
  }
};

export const financeiroSalvarCatalogos = async (payload: FinanceiroCatalogos) => {
  try {
    const saved = await requestJson<FinanceiroCatalogos>('PUT', '/catalogs', payload);
    writeLocalCatalogos(saved);
    writeLocalFlag(FINANCEIRO_LOCAL_CATALOGOS_OVERRIDE_KEY, false);
    return saved;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    writeLocalCatalogos(payload);
    writeLocalFlag(FINANCEIRO_LOCAL_CATALOGOS_OVERRIDE_KEY, true);
    return payload;
  }
};

export const financeiroCriarDespesa = (payload: FinanceiroDespesaPayload) =>
  requestJson<{ id: number }>('POST', '/expenses', payload);

export const financeiroListarDespesas = (query?: Record<string, string | number | undefined>) =>
  requestJson<FinanceiroDespesa[]>('GET', '/expenses', undefined, query);

export const financeiroExcluirDespesa = (id: number) => requestJson<{ deleted: number }>('DELETE', `/expenses/${id}`);

export const financeiroAtualizarDespesa = (id: number, payload: FinanceiroDespesaPayload) =>
  requestJson<{ updated: number }>('PUT', `/expenses/${id}`, payload);

export const financeiroListarRegrasImportacao = async () => {
  const localState = readLocalRegrasState();
  try {
    const remote = await requestJson<FinanceiroRegraImportacao[]>('GET', '/import-rules');
    if (readLocalFlag(FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY) && localState.exists) {
      return localState.value;
    }
    writeLocalRegras(remote);
    return remote;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    return localState.value;
  }
};

export const financeiroCriarRegraImportacao = async (payload: FinanceiroRegraImportacaoPayload) => {
  try {
    const created = await requestJson<FinanceiroRegraImportacao>('POST', '/import-rules', payload);
    const next = [...readLocalRegras(), created].sort((a, b) => a.palavra_chave.localeCompare(b.palavra_chave, 'pt-BR'));
    writeLocalRegras(next);
    writeLocalFlag(FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY, false);
    return created;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    const now = new Date().toISOString();
    const regra: FinanceiroRegraImportacao = {
      id: crypto.randomUUID(),
      palavra_chave: String(payload.palavra_chave || '').trim(),
      custo: payload.custo || null,
      fonte_financeira: payload.fonte_financeira || null,
      unidade: payload.unidade || null,
      tipo: payload.tipo || null,
      forma_pagamento: payload.forma_pagamento || null,
      created_at: now,
      updated_at: now,
    };
    const next = [...readLocalRegras(), regra].sort((a, b) => a.palavra_chave.localeCompare(b.palavra_chave, 'pt-BR'));
    writeLocalRegras(next);
    writeLocalFlag(FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY, true);
    return regra;
  }
};

export const financeiroAtualizarRegraImportacao = async (id: string, payload: FinanceiroRegraImportacaoPayload) => {
  try {
    const updated = await requestJson<FinanceiroRegraImportacao>('PUT', `/import-rules/${id}`, payload);
    const next = readLocalRegras().map((item) => (item.id === id ? updated : item));
    writeLocalRegras(next);
    writeLocalFlag(FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY, false);
    return updated;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    const now = new Date().toISOString();
    const next = readLocalRegras().map((item) =>
      item.id === id
        ? {
            ...item,
            palavra_chave: String(payload.palavra_chave || '').trim(),
            custo: payload.custo || null,
            fonte_financeira: payload.fonte_financeira || null,
            unidade: payload.unidade || null,
            tipo: payload.tipo || null,
            forma_pagamento: payload.forma_pagamento || null,
            updated_at: now,
          }
        : item,
    );
    writeLocalRegras(next);
    writeLocalFlag(FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY, true);
    return next.find((item) => item.id === id) as FinanceiroRegraImportacao;
  }
};

export const financeiroExcluirRegraImportacao = async (id: string) => {
  try {
    const result = await requestJson<{ deleted: number }>('DELETE', `/import-rules/${id}`);
    writeLocalRegras(readLocalRegras().filter((item) => item.id !== id));
    writeLocalFlag(FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY, false);
    return result;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    writeLocalRegras(readLocalRegras().filter((item) => item.id !== id));
    writeLocalFlag(FINANCEIRO_LOCAL_REGRAS_OVERRIDE_KEY, true);
    return { deleted: 1 };
  }
};

export const financeiroIngestTexto = (texto: string) => requestJson<IngestResponse>('POST', '/ingest/text', { texto });

const extrairDataHeuristica = (texto: string): string | null => {
  const match = texto.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
  if (!match) {
    const isoMatch = texto.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    return isoMatch ? isoMatch[0] : null;
  }
  const dia = match[1].padStart(2, '0');
  const mes = match[2].padStart(2, '0');
  const ano = match[3];
  return `${ano}-${mes}-${dia}`;
};

const extrairValorHeuristico = (texto: string): number | null => {
  const match =
    texto.match(/(?:R\$\s*|VALOR\s*[:=]?\s*|TOTAL\s*[:=]?\s*)([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})/i) ||
    texto.match(/\b([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})\b/) ||
    texto.match(/(?:R\$\s*)([0-9]+(?:\.[0-9]{2}))/i);
  if (!match) return null;
  const limpo = match[1].replace(/\./g, '').replace(',', '.');
  const num = parseFloat(limpo);
  return Number.isFinite(num) ? num : null;
};

const extrairFormaPagamentoHeuristica = (texto: string): string | null => {
  const t = texto.toLowerCase();
  if (t.includes('pix')) return 'PIX';
  if (t.includes('boleto')) return 'Boleto';
  if (t.includes('cartao de credito') || t.includes('cartão de crédito') || t.includes('credito') || t.includes('crédito')) return 'Cartão de Crédito';
  if (t.includes('cartao de debito') || t.includes('cartão de débito') || t.includes('debito') || t.includes('débito')) return 'Cartão de Débito';
  if (t.includes('transferencia') || t.includes('transferência') || t.includes('ted') || t.includes('doc')) return 'Transferência';
  if (t.includes('dinheiro') || t.includes('especie') || t.includes('espécie')) return 'Dinheiro';
  return null;
};

const extrairVencimentoHeuristico = (texto: string): string | null => {
  const match = texto.match(/(?:vencimento|vence\s*em|data\s*de\s*vencimento)\s*[:=]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i);
  if (match) {
    return extrairDataHeuristica(match[1]);
  }
  return null;
};

const extrairDescricaoHeuristica = (texto: string, fileName?: string): string => {
  const linhas = texto.split('\n').map((l) => l.trim()).filter(Boolean);
  const linhaUtil = linhas.find(
    (l) =>
      l.length > 4 &&
      !/^(comprovante|extrato|banco|autentic|chave|sac|ouvidoria|data|valor|pagamento|recebimento|total)/i.test(l) &&
      !/^\d{2}\/\d{2}\/\d{4}/.test(l),
  );
  if (linhaUtil) return linhaUtil.slice(0, 100);
  if (fileName) return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return 'Despesa importada';
};

export const inferirDadosFinanceirosDeTexto = (texto: string, fileName?: string): IngestResponse => {
  const data = extrairDataHeuristica(texto);
  const valor = extrairValorHeuristico(texto);
  const vencimento = extrairVencimentoHeuristico(texto);
  const formaPagamento = extrairFormaPagamentoHeuristica(texto);
  const descricao = extrairDescricaoHeuristica(texto, fileName);
  const competencia = data ? data.slice(0, 7) : vencimento ? vencimento.slice(0, 7) : null;

  return {
    data_transacao: data,
    valor,
    competencia,
    vencimento,
    forma_pagamento: formaPagamento,
    descricao,
  };
};

const extrairTextoDeArquivo = async (file: File): Promise<string> => {
  if (typeof file.text === 'function') {
    try {
      const t = await file.text();
      if (typeof t === 'string') return t;
    } catch {
      /* fallback */
    }
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsText(file);
    });
  }
  return '';
};

export const financeiroIngestArquivo = async (file: File): Promise<IngestResponse> => {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isText = file.type === 'text/plain' || file.type === 'text/csv' || /\.(txt|csv|ofx|ret)$/i.test(file.name);
  const isImage = String(file.type || '').startsWith('image/');

  if (isPdf) {
    try {
      const extracao = await extrairTextoBrutoDoPdf(file);
      if (extracao.sucesso && extracao.textoBruto.trim()) {
        try {
          const resultadoRemoto = await financeiroIngestTexto(extracao.textoBruto);
          if (resultadoRemoto && Object.values(resultadoRemoto).some((v) => v != null)) {
            return resultadoRemoto;
          }
        } catch {
          // Fallback para heurística local com o texto extraído do PDF
        }
        return inferirDadosFinanceirosDeTexto(extracao.textoBruto, file.name);
      }
    } catch (err) {
      console.warn('[Financeiro] Falha na extração de texto do PDF, usando heurística de nome:', err);
    }
    return inferirDadosFinanceirosDeTexto('', file.name);
  }

  if (isText) {
    try {
      const texto = await extrairTextoDeArquivo(file);
      if (texto.trim()) {
        try {
          const resultadoRemoto = await financeiroIngestTexto(texto);
          if (resultadoRemoto && Object.values(resultadoRemoto).some((v) => v != null)) {
            return resultadoRemoto;
          }
        } catch {
          // Fallback para heurística local
        }
        return inferirDadosFinanceirosDeTexto(texto, file.name);
      }
    } catch {
      // ignore
    }
    return inferirDadosFinanceirosDeTexto('', file.name);
  }

  if (isImage) {
    try {
      const form = new FormData();
      form.append('file', file);
      return await requestJson<IngestResponse>('POST', '/ingest/image', form);
    } catch {
      return inferirDadosFinanceirosDeTexto('', file.name);
    }
  }

  return inferirDadosFinanceirosDeTexto('', file.name);
};

// ==================== CAIXAS DIÁRIOS & EXCLUSÕES PERMANENTES ====================

export interface CaixaDiarioItem {
  id: string;
  unidadeNome: string;
  unidadeSlug?: string;
  dataCaixa: string; // Data referente do caixa
  dataRecebimento: string; // Data em que o caixa foi recebido/lançado
  valorDinheiro: number;
  valorPix: number;
  valorDebito: number;
  valorCredito: number;
  valorEnvioCaixa?: number;
  valorSaida?: number;
  valorOutros: number;
  valorTotal: number;
  status: 'conferido' | 'pendente' | 'divergente';
  responsavel: string;
  observacoes?: string;
  origemPendenteId?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CaixaExcluidoItem {
  id: string;
  unidadeNome: string;
  dataCaixa: string;
  deletedAt?: string;
}

export const FINANCEIRO_LOCAL_CAIXAS_KEY = 'caixas_diarios_financeiro';
export const FINANCEIRO_LOCAL_EXCLUIDOS_KEY = 'caixas_excluidos_financeiro';

const deduplicarCaixas = (items: CaixaDiarioItem[]): CaixaDiarioItem[] => {
  const vistos = new Map<string, CaixaDiarioItem>();
  for (const item of items) {
    if (!item) continue;
    const chave = String(item.id || '').trim();
    if (chave) {
      vistos.set(chave, item);
    }
  }
  return Array.from(vistos.values()).sort((a, b) =>
    String(b.dataCaixa || b.created_at || '').localeCompare(String(a.dataCaixa || a.created_at || ''))
  );
};

const fetchCaixasDoSupabaseRest = async (): Promise<{ items: CaixaDiarioItem[]; excluidos: CaixaExcluidoItem[] }> => {
  const headers = buildAuthHeaders();
  const matrizSlug = headers['x-matriz-slug'] || getSession()?.matrizSlug || 'laboratorio-teste';
  const prefix = `tenant:${matrizSlug}:financeiro:caixa_diario:`;
  const prefixExcluido = `tenant:${matrizSlug}:financeiro:caixa_excluido:`;
  const allItems: CaixaDiarioItem[] = [];
  const allExcluidos: CaixaExcluidoItem[] = [];
  const pageSize = 1000;
  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    const url = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b?key=ilike.${encodeURIComponent(prefix)}%25&select=value&limit=${pageSize}&offset=${offset}&order=key.asc`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });
    if (!res.ok) throw new Error(`Supabase REST error ${res.status}`);
    const data = (await res.json()) as Array<{ value: CaixaDiarioItem }>;
    if (Array.isArray(data) && data.length > 0) {
      for (const d of data) {
        if (d?.value) allItems.push(d.value);
      }
      if (data.length < pageSize) {
        hasMore = false;
      } else {
        offset += pageSize;
      }
    } else {
      hasMore = false;
    }
  }

  try {
    const urlExcl = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b?key=ilike.${encodeURIComponent(prefixExcluido)}%25&select=value&limit=1000`;
    const resExcl = await fetch(urlExcl, {
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });
    if (resExcl.ok) {
      const dataExcl = (await resExcl.json()) as Array<{ value: CaixaExcluidoItem }>;
      if (Array.isArray(dataExcl)) {
        for (const d of dataExcl) {
          if (d?.value) allExcluidos.push(d.value);
        }
      }
    }
  } catch {}

  return { items: allItems, excluidos: allExcluidos };
};

export const financeiroListarCaixasDiarios = async (startDate?: string, endDate?: string) => {
  let serverResult: { items: CaixaDiarioItem[]; excluidos: CaixaExcluidoItem[] } | null = null;

  const query: Record<string, string | undefined> = {};
  if (startDate) query.start_date = startDate;
  if (endDate) query.end_date = endDate;

  try {
    const res = await requestJson<{ items: CaixaDiarioItem[]; excluidos: CaixaExcluidoItem[] }>(
      'GET',
      '/caixas-diarios',
      undefined,
      Object.keys(query).length > 0 ? query : undefined,
    ).catch(() => fetchCaixasDoSupabaseRest());
    if (res && Array.isArray(res.items)) {
      serverResult = res;
    }
  } catch (err) {
    if (!isNotFoundError(err)) {
      console.warn('[Financeiro] Falha ao carregar caixas diários do servidor, usando cache local:', err);
    }
  }

  const filtrarPorData = (itens: CaixaDiarioItem[]) => {
    let filtrados = itens;
    if (startDate) {
      filtrados = filtrados.filter((c) => !c.dataCaixa || c.dataCaixa >= startDate);
    }
    if (endDate) {
      filtrados = filtrados.filter((c) => !c.dataCaixa || c.dataCaixa <= endDate);
    }
    return filtrados;
  };

  if (serverResult !== null) {
    let deduplicados: CaixaDiarioItem[];
    if (startDate || endDate) {
      // Quando a busca for filtrada por período, mesclamos com os caixas prévios do cache local
      // para não apagar do armazenamento global os caixas de outras datas
      const itensAnteriores = readLocalJson<CaixaDiarioItem[]>(FINANCEIRO_LOCAL_CAIXAS_KEY, []);
      deduplicados = deduplicarCaixas([...itensAnteriores, ...serverResult.items]);
    } else {
      deduplicados = deduplicarCaixas(serverResult.items);
    }
    writeLocalJson(FINANCEIRO_LOCAL_CAIXAS_KEY, deduplicados);
    writeLocalJson(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, serverResult.excluidos || []);
    try {
      localStorage.setItem(FINANCEIRO_LOCAL_CAIXAS_KEY, JSON.stringify(deduplicados));
      localStorage.setItem('caixas_diarios_financeiro_cache', JSON.stringify(deduplicados));
      localStorage.setItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, JSON.stringify(serverResult.excluidos || []));
    } catch {}
    return { items: filtrarPorData(deduplicados), excluidos: serverResult.excluidos || [] };
  }

  let localItems = readLocalJson<CaixaDiarioItem[]>(FINANCEIRO_LOCAL_CAIXAS_KEY, []);
  if (!localItems.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_CAIXAS_KEY) || localStorage.getItem('caixas_diarios_financeiro_cache');
      if (raw) localItems = JSON.parse(raw);
    } catch {}
  }
  localItems = deduplicarCaixas(localItems);

  let localExcluidos = readLocalJson<CaixaExcluidoItem[]>(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, []);
  if (!localExcluidos.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY);
      if (raw) localExcluidos = JSON.parse(raw);
    } catch {}
  }
  return { items: filtrarPorData(localItems), excluidos: localExcluidos };
};

export const financeiroSalvarCaixaDiario = async (payload: CaixaDiarioItem) => {
  const headers = buildAuthHeaders();
  const matrizSlug = headers['x-matriz-slug'] || getSession()?.matrizSlug || 'laboratorio-teste';
  const key = `tenant:${matrizSlug}:financeiro:caixa_diario:${payload.id}`;

  // 1. Salva diretamente no Supabase REST
  try {
    const url = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
    await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({ key, value: payload }),
    });

    // Se houver exclusão registrada para esta unidade e data, remove da kv_store
    const exclKey = `tenant:${matrizSlug}:financeiro:caixa_excluido:${payload.id}`;
    await fetch(`https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b?key=eq.${encodeURIComponent(exclKey)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    }).catch(() => {});
  } catch (err) {
    console.warn('[Financeiro] Falha ao salvar direto no Supabase REST:', err);
  }

  // 2. Tenta também via Edge Function
  try {
    await requestJson<CaixaDiarioItem>('POST', '/caixas-diarios', payload);
  } catch {
    // ignore
  }

  // 3. Atualiza cache local
  let current = readLocalJson<CaixaDiarioItem[]>(FINANCEIRO_LOCAL_CAIXAS_KEY, []);
  if (!current.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_CAIXAS_KEY) || localStorage.getItem('caixas_diarios_financeiro_cache');
      if (raw) current = JSON.parse(raw);
    } catch {}
  }
  const filtered = current.filter((c) => c.id !== payload.id);
  const updated = deduplicarCaixas([payload, ...filtered]);
  writeLocalJson(FINANCEIRO_LOCAL_CAIXAS_KEY, updated);

  // Remove de excluídos local
  let excluidos = readLocalJson<CaixaExcluidoItem[]>(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, []);
  excluidos = excluidos.filter(
    (e) =>
      !(
        e.id === payload.id ||
        (e.unidadeNome.toLowerCase() === payload.unidadeNome.toLowerCase() && e.dataCaixa === payload.dataCaixa)
      )
  );
  writeLocalJson(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, excluidos);

  try {
    localStorage.setItem(FINANCEIRO_LOCAL_CAIXAS_KEY, JSON.stringify(updated));
    localStorage.setItem('caixas_diarios_financeiro_cache', JSON.stringify(updated));
    localStorage.setItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, JSON.stringify(excluidos));
  } catch {}
  return payload;
};

export const financeiroExcluirCaixaDiario = async (id: string, unidadeNome?: string, dataCaixa?: string) => {
  const headers = buildAuthHeaders();
  const matrizSlug = headers['x-matriz-slug'] || getSession()?.matrizSlug || 'laboratorio-teste';
  const key = `tenant:${matrizSlug}:financeiro:caixa_diario:${id}`;

  // 1. Exclui permanentemente do Supabase REST
  try {
    const url = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b?key=eq.${encodeURIComponent(key)}`;
    await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });
  } catch (err) {
    console.warn('[Financeiro] Falha ao excluir direto no Supabase:', err);
  }

  // 2. Remove do cache local e prepara exclusão
  let current = readLocalJson<CaixaDiarioItem[]>(FINANCEIRO_LOCAL_CAIXAS_KEY, []);
  if (!current.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_CAIXAS_KEY) || localStorage.getItem('caixas_diarios_financeiro_cache');
      if (raw) current = JSON.parse(raw);
    } catch {}
  }
  const target = current.find((c) => c.id === id);
  const updated = current.filter((c) => c.id !== id);
  writeLocalJson(FINANCEIRO_LOCAL_CAIXAS_KEY, updated);

  const uNome = unidadeNome || target?.unidadeNome || '';
  const dCaixa = dataCaixa || target?.dataCaixa || '';
  let excluidos = readLocalJson<CaixaExcluidoItem[]>(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, []);
  if (!excluidos.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY);
      if (raw) excluidos = JSON.parse(raw);
    } catch {}
  }
  if (uNome && dCaixa) {
    const itemExclusao: CaixaExcluidoItem = { id, unidadeNome: uNome, dataCaixa: dCaixa, deletedAt: new Date().toISOString() };
    if (!excluidos.some((e) => e.id === id || (e.unidadeNome.toLowerCase() === uNome.toLowerCase() && e.dataCaixa === dCaixa))) {
      excluidos.push(itemExclusao);
      writeLocalJson(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, excluidos);
    }
    try {
      const exclKey = `tenant:${matrizSlug}:financeiro:caixa_excluido:${id}`;
      await fetch(`https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({ key: exclKey, value: itemExclusao }),
      });
    } catch {}
  }

  // 3. Tenta via Edge Function caso esteja disponível
  const query: Record<string, string | undefined> = {};
  if (uNome) query.unidadeNome = uNome;
  if (dCaixa) query.dataCaixa = dCaixa;
  try {
    await requestJson<{ deleted: boolean; id: string }>('DELETE', `/caixas-diarios/${id}`, undefined, query);
  } catch {
    // ignore
  }

  if (uNome && dCaixa) {
    try {
      await requestJson('POST', '/caixas-excluidos', { id, unidadeNome: uNome, dataCaixa: dCaixa });
    } catch {
      // ignore
    }
  }

  try {
    localStorage.setItem(FINANCEIRO_LOCAL_CAIXAS_KEY, JSON.stringify(updated));
    localStorage.setItem('caixas_diarios_financeiro_cache', JSON.stringify(updated));
    localStorage.setItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, JSON.stringify(excluidos));
  } catch {}
  return true;
};

export const financeiroRegistrarCaixaExcluido = async (unidadeNome: string, dataCaixa: string, id?: string) => {
  const excluidoId = id || `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await requestJson('POST', '/caixas-excluidos', { id: excluidoId, unidadeNome, dataCaixa });
  } catch {
    // ignore
  }
  let excluidos = readLocalJson<CaixaExcluidoItem[]>(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, []);
  if (!excluidos.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY);
      if (raw) excluidos = JSON.parse(raw);
    } catch {}
  }
  const itemExclusao: CaixaExcluidoItem = { id: excluidoId, unidadeNome, dataCaixa, deletedAt: new Date().toISOString() };
  if (!excluidos.some((e) => e.id === excluidoId || (e.unidadeNome.toLowerCase() === unidadeNome.toLowerCase() && e.dataCaixa === dataCaixa))) {
    excluidos.push(itemExclusao);
    writeLocalJson(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, excluidos);
    try {
      localStorage.setItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, JSON.stringify(excluidos));
    } catch {}
  }
  return true;
};

export const financeiroRegistrarCaixasExcluidosLote = async (itens: CaixaExcluidoItem[]) => {
  if (!itens.length) return true;
  
  const headers = buildAuthHeaders();
  const matrizSlug = headers['x-matriz-slug'] || getSession()?.matrizSlug || 'laboratorio-teste';

  for (const it of itens) {
    try {
      const key = `tenant:${matrizSlug}:financeiro:caixa_diario:${it.id}`;
      const url = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b?key=eq.${encodeURIComponent(key)}`;
      await fetch(url, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
        },
      });
      const exclKey = `tenant:${matrizSlug}:financeiro:caixa_excluido:${it.id}`;
      await fetch(`https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({ key: exclKey, value: it }),
      });
    } catch {}
  }

  try {
    await requestJson('POST', '/caixas-excluidos', { items: itens });
  } catch {
    // ignore
  }

  let excluidos = readLocalJson<CaixaExcluidoItem[]>(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, []);
  if (!excluidos.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY);
      if (raw) excluidos = JSON.parse(raw);
    } catch {}
  }
  for (const item of itens) {
    if (!excluidos.some((e) => e.id === item.id || (e.unidadeNome.toLowerCase() === item.unidadeNome.toLowerCase() && e.dataCaixa === item.dataCaixa))) {
      excluidos.push(item);
    }
  }
  writeLocalJson(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, excluidos);
  try {
    localStorage.setItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, JSON.stringify(excluidos));
  } catch {}
  return true;
};

export const financeiroImportarDespesasEmLote = async (
  despesas: FinanceiroDespesaPayload[],
  onProgress?: (atual: number, total: number) => void
): Promise<{ sucesso: number; erros: string[] }> => {
  let sucesso = 0;
  const erros: string[] = [];
  const chunkSize = 10;
  const total = despesas.length;

  for (let i = 0; i < total; i += chunkSize) {
    const chunk = despesas.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (despesa) => {
        try {
          await financeiroCriarDespesa(despesa);
          sucesso++;
        } catch (err: any) {
          erros.push(err?.message || 'Falha ao registrar despesa.');
        }
      })
    );
    if (onProgress) {
      onProgress(Math.min(i + chunkSize, total), total);
    }
  }

  return { sucesso, erros };
};

