import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { extrairTextoBrutoDoPdf, renderizarPaginaPdfParaImagem } from '../services/pdfImport/PdfTextExtractor';
import { buildAuthHeaders } from './requestAuth';
import { getSession } from './session';
import { detectarUnidadeDeTexto } from './unidadesOficiais';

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

export const financeiroObterRegrasImportacaoLocal = (): FinanceiroRegraImportacao[] => {
  try {
    const local = readLocalRegras();
    if (Array.isArray(local) && local.length > 0) return local;
  } catch {}
  return [];
};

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

/**
 * Retorna os tipos de conta cadastrados no catálogo local do Financeiro (/app/financeiro/configuracoes)
 */
export const financeiroObterTiposCatalogoLocal = (): string[] => {
  const local = readLocalCatalogos();
  if (Array.isArray(local?.tipo) && local.tipo.length > 0) {
    return sortUniqueStrings(local.tipo);
  }
  return [];
};

/**
 * Lista os tipos de conta de forma assíncrona consultando a nuvem ou cache local
 */
export const financeiroListarTiposCatalogo = async (): Promise<string[]> => {
  try {
    const remote = await financeiroListarCatalogos();
    if (Array.isArray(remote?.tipo) && remote.tipo.length > 0) {
      return sortUniqueStrings(remote.tipo);
    }
  } catch (error) {
    console.warn('Falha ao listar catálogo de tipos do financeiro:', error);
  }
  return financeiroObterTiposCatalogoLocal();
};

/**
 * Adiciona um novo tipo de conta no catálogo de Configurações (/app/financeiro/configuracoes)
 */
export const financeiroAdicionarTipoCatalogo = async (novoTipo: string): Promise<string[]> => {
  const nomeLimpo = novoTipo.trim();
  if (!nomeLimpo) return financeiroObterTiposCatalogoLocal();

  let atual: FinanceiroCatalogos;
  try {
    atual = await financeiroListarCatalogos();
  } catch {
    atual = readLocalCatalogos();
  }

  const tiposAtuais = Array.isArray(atual?.tipo) ? atual.tipo : [];
  const proximo = sortUniqueStrings([...tiposAtuais, nomeLimpo]);
  const payload: FinanceiroCatalogos = {
    ...atual,
    tipo: proximo,
  };

  const salvo = await financeiroSalvarCatalogos(payload);
  return salvo?.tipo || proximo;
};

/**
 * Remove um tipo de conta do catálogo de Configurações (/app/financeiro/configuracoes)
 */
export const financeiroExcluirTipoCatalogo = async (tipoParaExcluir: string): Promise<string[]> => {
  const nomeLimpo = tipoParaExcluir.trim().toLowerCase();
  let atual: FinanceiroCatalogos;
  try {
    atual = await financeiroListarCatalogos();
  } catch {
    atual = readLocalCatalogos();
  }

  const tiposAtuais = Array.isArray(atual?.tipo) ? atual.tipo : [];
  const proximo = tiposAtuais.filter((t) => t.trim().toLowerCase() !== nomeLimpo);
  const payload: FinanceiroCatalogos = {
    ...atual,
    tipo: proximo,
  };

  const salvo = await financeiroSalvarCatalogos(payload);
  return salvo?.tipo || proximo;
};

export interface FinanceiroRenomearOpcaoResultado {
  ok: boolean;
  despesasAtualizadas: number;
  regrasAtualizadas: number;
  catalogos: FinanceiroCatalogos;
}

export const financeiroRenomearOpcaoCatalogo = async (params: {
  key: FinanceiroCatalogoKey;
  oldValue: string;
  newValue: string;
}): Promise<FinanceiroRenomearOpcaoResultado> => {
  try {
    const res = await requestJson<FinanceiroRenomearOpcaoResultado>('POST', '/catalogs/rename', params);
    if (res?.catalogos) {
      writeLocalCatalogos(res.catalogos);
      writeLocalFlag(FINANCEIRO_LOCAL_CATALOGOS_OVERRIDE_KEY, false);
    }
    return res;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;

    const norm = (s?: string | null) =>
      String(s || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

    const oldNorm = norm(params.oldValue);

    // 1. Atualizar catálogo
    const currentCatalogos = await financeiroListarCatalogos();
    const currentList = currentCatalogos[params.key] || [];
    const updatedList = currentList.map((item) => (norm(item) === oldNorm ? params.newValue : item));
    const nextCatalogos: FinanceiroCatalogos = {
      ...currentCatalogos,
      [params.key]: sortUniqueStrings(updatedList),
    };
    await financeiroSalvarCatalogos(nextCatalogos);

    // 2. Atualizar regras de importação
    let regrasAtualizadas = 0;
    try {
      const regras = await financeiroListarRegrasImportacao();
      for (const r of regras) {
        if (norm((r as any)?.[params.key]) === oldNorm) {
          await financeiroAtualizarRegraImportacao(r.id, {
            ...r,
            [params.key]: params.newValue,
          });
          regrasAtualizadas++;
        }
      }
    } catch {}

    // 3. Atualizar despesas
    let despesasAtualizadas = 0;
    try {
      const despesas = await financeiroListarDespesas();
      const despesasParaAtualizar = despesas.filter((d) => norm((d as any)?.[params.key]) === oldNorm);
      for (const d of despesasParaAtualizar) {
        await financeiroAtualizarDespesa(d.id, {
          ...d,
          [params.key]: params.newValue,
        });
        despesasAtualizadas++;
      }
    } catch {}

    return {
      ok: true,
      despesasAtualizadas,
      regrasAtualizadas,
      catalogos: nextCatalogos,
    };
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

export const financeiroIngestTexto = (texto: string, nomeArquivo?: string) =>
  requestJson<IngestResponse>('POST', '/ingest/text', {
    texto,
    ...(nomeArquivo ? { nome_arquivo: nomeArquivo } : {}),
  });

const MESES_MAP: Record<string, string> = {
  jan: '01', janeiro: '01',
  fev: '02', fevereiro: '02',
  mar: '03', marco: '03', março: '03',
  abr: '04', abril: '04',
  mai: '05', maio: '05',
  jun: '06', junho: '06',
  jul: '07', julho: '07',
  ago: '08', agosto: '08',
  set: '09', setembro: '09',
  out: '10', outubro: '10',
  nov: '11', novembro: '11',
  dez: '12', dezembro: '12',
};

const formatarAnoCompleto = (anoStr: string): string => {
  if (anoStr.length === 4) return anoStr;
  const num = parseInt(anoStr, 10);
  return num > 60 ? `19${anoStr.padStart(2, '0')}` : `20${anoStr.padStart(2, '0')}`;
};

const validarEFormatarData = (diaStr: string, mesStr: string, anoStr: string): string | null => {
  const dia = parseInt(diaStr, 10);
  let mes = parseInt(mesStr, 10);
  if (isNaN(mes)) {
    const mesNorm = mesStr.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const mesMapeado = MESES_MAP[mesNorm] || MESES_MAP[mesNorm.slice(0, 3)];
    if (mesMapeado) {
      mes = parseInt(mesMapeado, 10);
    }
  }
  const ano = parseInt(formatarAnoCompleto(anoStr), 10);

  if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12 && ano >= 2000 && ano <= 2099) {
    return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }
  return null;
};

export const extrairDadosDeNomeArquivoEspecial = (
  fileName: string,
): { data: string | null; valor: number | null; descricao?: string | null } => {
  if (!fileName) return { data: null, valor: null, descricao: null };

  const nomeSemExt = fileName.replace(/\.[^.]+$/, '').trim();

  // Padrão especificado: xx.xx - x,x...png (data depois o valor da despesa)
  // Aceita formatos como:
  // - "21.09 - 150,00.png"
  // - "21.09 - 1.500,00.png"
  // - "15.08 - 45,50.jpg"
  // - "21.09 - 150.png"
  // - "21.09 - 15,5.png"
  // - "21.09 - 7,50.png"
  // - "21.09-150,00.png"
  // - "21.09 - 150,00 - Padaria Real.png"
  // - "21.09 - 150,00 Padaria Real.png"
  // - "21.09 - 150,00 (1).png"
  // - "21.09.2026 - 350,00.png"
  // - "Foto 21.09 - 150,00.png"
  const matchPadrao =
    nomeSemExt.match(
      /^(?:.*?[_\s-])?(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\s*[-–—]\s*(?:R\$\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]+,[0-9]{1,2}|[0-9]+(?:\.[0-9]{2})?|\d+)(?:(?:\s*[-–—]\s*|\s+)([a-zA-ZÀ-ÿ].*?))?(?:\s*\([0-9a-zA-Z\s]+\))?$/i,
    ) ||
    nomeSemExt.match(
      /^(?:.*?[_\s-])?(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))\s*[-–—]\s*(?:R\$\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]+,[0-9]{1,2}|[0-9]+(?:\.[0-9]{2})?|\d+)(?:(?:\s*[-–—]\s*|\s+)([a-zA-ZÀ-ÿ].*?))?(?:\s*\([0-9a-zA-Z\s]+\))?$/i,
    ) ||
    nomeSemExt.match(
      /^(?:.*?[_\s-])?(\d{1,2})\/(\d{1,2})()\s*[-–—]\s*(?:R\$\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]+,[0-9]{1,2}|[0-9]+(?:\.[0-9]{2})?|\d+)(?:(?:\s*[-–—]\s*|\s+)([a-zA-ZÀ-ÿ].*?))?(?:\s*\([0-9a-zA-Z\s]+\))?$/i,
    );

  if (matchPadrao) {
    const diaStr = matchPadrao[1];
    const mesStr = matchPadrao[2];
    const anoStr = matchPadrao[3] || String(new Date().getFullYear());
    const valorStr = matchPadrao[4];
    const descricaoExtra = matchPadrao[5]?.trim();

    const dataFormatada = validarEFormatarData(diaStr, mesStr, anoStr);
    const valorFormatado = limparValorNumerico(valorStr);

    return {
      data: dataFormatada,
      valor: valorFormatado,
      descricao: nomeSemExt,
    };
  }

  return { data: null, valor: null, descricao: nomeSemExt };
};

const extrairDataHeuristica = (texto: string, fileName?: string): string | null => {
  const t = texto.replace(/\u00A0|\u202F|\u200B/g, ' ');

  // 1. Procurar data vinculada a rótulos de alta prioridade (transferência, débito, pagamento, operação)
  const labelsPrioritarias = [
    '(?:data\\s*(?:da|de|do)?\\s*transfer[eê]ncia)',
    '(?:data\\s*(?:da|de|do)?\\s*transa[cç][aã]o)',
    '(?:data\\s*(?:da|de|do)?\\s*d[eé]bito)',
    '(?:data\\s*(?:da|de|do)?\\s*pagamento|pago\\s*em)',
    '(?:data\\s*(?:da|de|do)?\\s*opera[cç][aã]o)',
    '(?:data\\s*(?:da|de|do)?\\s*envio)',
    '(?:data\\s*(?:da|de|do)?\\s*pix)',
    '(?:data\\s*e\\s*hora|data\\s*\\/\\s*hora)',
    '(?:liquidado\\s*em|realizado\\s*em|efetuado\\s*em|processado\\s*em)',
    '(?:emiss[aã]o|data\\s*de\\s*emiss[aã]o)',
    '(?:data)',
  ];

  for (const label of labelsPrioritarias) {
    // Padrão numérico após o label: DD/MM/AAAA, DD-MM-AAAA ou DD.MM.AAAA
    const regexNum = new RegExp(
      `${label}[^\\d\\r\\n]{0,35}(?:\\r?\\n\\s*)?(\\d{1,2})[\\/\\-\\.](\\d{1,2})[\\/\\-\\.](\\d{2,4})`,
      'i',
    );
    const matchNum = t.match(regexNum);
    if (matchNum) {
      const dataValida = validarEFormatarData(matchNum[1], matchNum[2], matchNum[3]);
      if (dataValida) return dataValida;
    }

    // Padrão textual após o label: "21 de setembro de 2026" ou "21 set 2026"
    const regexTxt = new RegExp(
      `${label}[^\\d\\r\\n]{0,35}(?:\\r?\\n\\s*)?(\\d{1,2})\\s*(?:de|\\/|\\-)?\\s*([a-zA-ZçÇ]{3,10})\\s*(?:de|\\/|\\-)?\\s*(\\d{2,4})`,
      'i',
    );
    const matchTxt = t.match(regexTxt);
    if (matchTxt) {
      const dataValida = validarEFormatarData(matchTxt[1], matchTxt[2], matchTxt[3]);
      if (dataValida) return dataValida;
    }

    // Padrão ISO após o label: YYYY-MM-DD
    const regexIso = new RegExp(
      `${label}[^\\d\\r\\n]{0,35}(?:\\r?\\n\\s*)?(\\d{4})[\\/\\-\\.](\\d{1,2})[\\/\\-\\.](\\d{1,2})`,
      'i',
    );
    const matchIso = t.match(regexIso);
    if (matchIso) {
      const dataValida = validarEFormatarData(matchIso[3], matchIso[2], matchIso[1]);
      if (dataValida) return dataValida;
    }
  }

  // 2. Se o nome do arquivo seguir o padrão especial (ex: 21.09 - 150,00.png), extrair a data prioritariamente
  if (fileName) {
    const doNome = extrairDadosDeNomeArquivoEspecial(fileName);
    if (doNome.data) return doNome.data;
  }

  // 3. Procurar padrão por extenso em qualquer lugar do documento (ex: "21 de setembro de 2026", "21 set 2026", "21-SET-2026")
  const matchExtenso = t.match(/\b(\d{1,2})\s*(?:de|\/|\-)\s*([a-zA-ZçÇ]{3,10})\s*(?:de|\/|\-)\s*(\d{2,4})\b/i)
    || t.match(/\b(\d{1,2})\s+([a-zA-ZçÇ]{3,10})\s+(\d{4})\b/i);
  if (matchExtenso) {
    const dataValida = validarEFormatarData(matchExtenso[1], matchExtenso[2], matchExtenso[3]);
    if (dataValida) return dataValida;
  }

  // 4. Procurar padrão numérico em qualquer lugar do documento: DD/MM/AAAA, DD-MM-AAAA ou DD.MM.AAAA
  const matchesDatasNumericas = t.matchAll(/\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})\b/g);
  for (const match of matchesDatasNumericas) {
    const dataValida = validarEFormatarData(match[1], match[2], match[3]);
    if (dataValida) return dataValida;
  }

  // 5. Procurar formato ISO em qualquer lugar: AAAA-MM-DD
  const matchIsoGeral = t.match(/\b(\d{4})[\/\-\.](\d{2})[\/\-\.](\d{2})\b/);
  if (matchIsoGeral) {
    const dataValida = validarEFormatarData(matchIsoGeral[3], matchIsoGeral[2], matchIsoGeral[1]);
    if (dataValida) return dataValida;
  }

  // 6. Fallback: procurar outros padrões de data no nome do arquivo (ex: "comprovante_21-09-2026.pdf")
  if (fileName) {
    const matchArquivo = fileName.match(/(?:^|[^\d])(\d{1,2})[\/\-\._](\d{1,2})[\/\-\._](\d{2,4})(?:[^\d]|$)/);
    if (matchArquivo) {
      const dataValida = validarEFormatarData(matchArquivo[1], matchArquivo[2], matchArquivo[3]);
      if (dataValida) return dataValida;
    }
    const matchArquivoIso = fileName.match(/(?:^|[^\d])(\d{4})[\/\-\._](\d{1,2})[\/\-\._](\d{1,2})(?:[^\d]|$)/);
    if (matchArquivoIso) {
      const dataValida = validarEFormatarData(matchArquivoIso[3], matchArquivoIso[2], matchArquivoIso[1]);
      if (dataValida) return dataValida;
    }
  }

  return null;
};

const limparValorNumerico = (valorBruto: string): number | null => {
  if (!valorBruto) return null;
  const textoLimpo = valorBruto.trim().replace(/^R\$\s*/i, '');
  let normalizado: string;

  if (textoLimpo.includes(',') && textoLimpo.includes('.')) {
    normalizado = textoLimpo.replace(/\./g, '').replace(',', '.');
  } else if (textoLimpo.includes(',')) {
    normalizado = textoLimpo.replace(',', '.');
  } else {
    normalizado = textoLimpo;
  }

  const num = parseFloat(normalizado.replace(/[^\d.-]/g, ''));
  return Number.isFinite(num) ? num : null;
};

const extrairValorHeuristico = (texto: string, fileName?: string): number | null => {
  const t = texto.replace(/\u00A0|\u202F|\u200B/g, ' ');

  // 1. Procurar valor associado a rótulos de transferência e pagamento prioritários
  const labelsPrioritarias = [
    '(?:valor\\s*(?:da|de|do)?\\s*transfer[eê]ncia)',
    '(?:valor\\s*transferido)',
    '(?:valor\\s*(?:da|de|do)?\\s*pix)',
    '(?:valor\\s*(?:total)?\\s*debitado)',
    '(?:valor\\s*(?:da|de|do)?\\s*pagamento|valor\\s*pago)',
    '(?:valor\\s*total\\s*(?:a\\s*pagar)?)',
    '(?:total\\s*(?:da|de|do)?\\s*transfer[eê]ncia)',
    '(?:total\\s*(?:da|de|do)?\\s*pix)',
    '(?:total\\s*(?:a\\s*pagar|debitado|pago))',
    '(?:valor\\s*l[ií]quido)',
    '(?:valor\\s*(?:da|de|do)?\\s*documento)',
    '(?:valor\\s*(?:da|de|do)?\\s*ted)',
    '(?:valor\\s*(?:da|de|do)?\\s*doc)',
    '(?:valor\\s*(?:da|de|do)?\\s*opera[cç][aã]o)',
    '(?:valor\\s*(?:da|de|do)?\\s*transa[cç][aã]o)',
    '(?:valor\\s*recebido|valor\\s*creditado)',
    '(?:valor\\s*principal|valor\\s*cobrado)',
    '(?:valor\\s*(?:\\(r\\$\\)|r\\$|[:=]))',
    '(?:valor)',
    '(?:total)',
  ];

  for (const label of labelsPrioritarias) {
    // Permite que o valor esteja na mesma linha ou na linha seguinte (\r?\n)
    const regex = new RegExp(
      `${label}[^\\d\\r\\n]{0,35}(?:\\r?\\n\\s*)?(?:R\\$\\s*)?([0-9]{1,3}(?:\\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2}|[0-9]+\\.[0-9]{2})`,
      'i',
    );
    const match = t.match(regex);
    if (match?.[1]) {
      const valor = limparValorNumerico(match[1]);
      if (valor !== null && valor > 0) return valor;
    }
  }

  // 2. Se o nome do arquivo seguir o padrão especial (xx.xx - x,x...png), extrair o valor com prioridade
  if (fileName) {
    const doNome = extrairDadosDeNomeArquivoEspecial(fileName);
    if (doNome.valor !== null && doNome.valor > 0) return doNome.valor;
  }

  // 3. Procurar todos os valores explicitamente antecedidos por R$ no documento
  const matchesComRS = [...t.matchAll(/(?:R\$\s*)([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2}|[0-9]+\.[0-9]{2})/gi)]
    .map((m) => limparValorNumerico(m[1]))
    .filter((v): v is number => v !== null && v > 0);

  if (matchesComRS.length > 0) {
    const sorted = matchesComRS.sort((a, b) => b - a);
    return sorted[0];
  }

  // 4. Procurar padrão numérico decimal geral [0-9]*,[0-9]{2} que não seja tarifa zero
  const matchesDecimais = [...t.matchAll(/\b([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})\b/g)]
    .map((m) => limparValorNumerico(m[1]))
    .filter((v): v is number => v !== null && v > 0);

  if (matchesDecimais.length > 0) {
    const sorted = matchesDecimais.sort((a, b) => b - a);
    return sorted[0];
  }

  // 5. Fallback: procurar outros números no nome do arquivo (ex: comprovante_1500,00.pdf ou TED_R$350,50.pdf)
  if (fileName) {
    const matchArquivo = fileName.match(/(?:R\$\s*|valor[_\-\s]*)([0-9]+(?:[\.,][0-9]{2}))/i)
      || fileName.match(/\b([0-9]+(?:,[0-9]{2}))\b/);
    if (matchArquivo?.[1]) {
      const valor = limparValorNumerico(matchArquivo[1]);
      if (valor !== null && valor > 0) return valor;
    }
  }

  return null;
};

const extrairFormaPagamentoHeuristica = (texto: string): string | null => {
  const t = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (t.includes('pix')) return 'PIX';
  if (t.includes('boleto') || t.includes('codigo de barras') || t.includes('linha digitavel')) return 'Boleto';
  if (
    t.includes('transferencia') ||
    t.includes('ted') ||
    t.includes('doc') ||
    t.includes('transferido') ||
    t.includes('debito em conta') ||
    t.includes('conta de debito')
  ) {
    return 'Transferência';
  }
  if (
    t.includes('cartao de credito') ||
    (t.includes('credito') && !t.includes('conta de credito') && !t.includes('credito em conta') && !t.includes('favorecido'))
  ) {
    return 'Cartão de Crédito';
  }
  if (
    t.includes('cartao de debito') ||
    (t.includes('debito') && !t.includes('conta de debito') && !t.includes('data do debito'))
  ) {
    return 'Cartão de Débito';
  }
  if (t.includes('dinheiro') || t.includes('especie')) return 'Dinheiro';
  return null;
};

const extrairVencimentoHeuristico = (texto: string): string | null => {
  const match = texto.match(
    /(?:vencimento|vence\s*em|data\s*de\s*vencimento|venc\.?)\s*[:=]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}\s*(?:de|\/|-)?\s*[a-zA-ZçÇ]{3,10}\s*(?:de|\/|-)?\s*\d{2,4})/i,
  );
  if (match) {
    return extrairDataHeuristica(match[1]);
  }
  return null;
};

const ehLinhaGenericaOuCabecalhoComprovante = (linha: string): boolean => {
  const l = linha.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!l || l.length < 2) return true;
  return /^(comprovante(\s+de\s+(pagamento|transferencia|pix|deposito))?|sicredi|banco\s+cooperativo\s+sicredi(\s+s\.?a\.?)?|boletos?|contas?\s+de\s+consumo|extrato|recibo|via\s+(cliente|banco)|autenticacao(\s+eletronica)?|sac|ouvidoria|dados\s+do\s+pagamento|dados\s+da\s+transacao)$/i.test(
    l,
  );
};

export const extrairDescricaoHeuristica = (texto: string, fileName?: string): string => {
  const fileNameClean = fileName ? fileName.replace(/\.[^.]+$/, '').trim() : '';
  const textoLimpo = (texto || '').trim();

  if (textoLimpo) {
    // Normaliza espaços em branco especiais como non-breaking space \u00A0
    const textoNormalizado = textoLimpo.replace(/[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, ' ');

    // 1. Padrão Global "Descrição do Pagamento" em qualquer posição do texto (Fotos 2 e 3 e boleto Brisanet)
    // Ex: "Descrição do Pagamento: Internet BrisaNet Matriz" ou "Descrição do Pagamento: CDH Reagentes"
    const regexDescricaoGlobal = /(?:descri[cç][aã]o(?:\s+do\s+pagamento|\s+da\s+transfer[eê]ncia|\s+do\s+pix)?|identifica[cç][aã]o(?:\s+do\s+pagamento|\s+no\s+extrato)?)\s*[:=\-]?\s*([^\r\n]+)/i;
    const matchGlobal = textoNormalizado.match(regexDescricaoGlobal);
    if (matchGlobal) {
      let val = matchGlobal[1].trim();
      val = val.replace(/\s*(?:autentica[cç][aã]o|c[oó]digo|data\s+do|valor\s+pago|linha\s+digit[aá]vel).*$/i, '').trim();
      if (val && val.length >= 2 && !ehLinhaGenericaOuCabecalhoComprovante(val)) {
        return val.slice(0, 100);
      }
    }

    const linhas = textoNormalizado
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    // 1b. Varredura por linhas caso o valor da descrição esteja na linha de baixo ou em coluna
    for (let i = 0; i < linhas.length; i++) {
      const linha = linhas[i];
      if (/descri[cç][aã]o(?:\s+do\s+pagamento|\s+da\s+transfer[eê]ncia|\s+do\s+pix)?|identifica[cç][aã]o(?:\s+do\s+pagamento|\s+no\s+extrato)?/i.test(linha)) {
        const posDiv = linha.search(/[:=\-]/);
        let val = posDiv !== -1 ? linha.slice(posDiv + 1).trim() : '';
        if (!val && i + 1 < linhas.length) {
          val = linhas[i + 1].trim();
        }
        val = val.replace(/\s*(?:autentica[cç][aã]o|c[oó]digo|data\s+do|valor\s+pago|linha\s+digit[aá]vel).*$/i, '').trim();
        if (val && val.length >= 2 && !ehLinhaGenericaOuCabecalhoComprovante(val)) {
          return val.slice(0, 100);
        }
      }
    }

    // 2. Padrão Pix Sicredi (Foto 1): o nome/identificador que está logo acima da linha do valor
    // No comprovante Pix Sicredi:
    // "Comprovante de Pagamento Pix"
    // "Sicredi"
    // "Salário Set 26"
    // "Valor: R$ 1.502,55"
    const idxValor = linhas.findIndex((l) =>
      /^(?:valor(?:\s*total|\s*pago|\s*do\s*t[ií]tulo|\s*da\s*transa[cç][aã]o)?|\bvalor)\s*[:=\-]?\s*r?\$?\s*[\d\.,]+/i.test(l) ||
      /\bvalor(?:\s*total|\s*pago)?\s*[:=\-]?\s*r\$\s*[\d\.,]+/i.test(l),
    );

    if (idxValor > 0) {
      // Procura a linha imediatamente acima do valor que não seja cabeçalho genérico nem metadados
      for (let j = idxValor - 1; j >= 0; j--) {
        const linhaAcima = linhas[j].trim();
        if (!linhaAcima) continue;
        if (ehLinhaGenericaOuCabecalhoComprovante(linhaAcima)) continue;

        // Se for uma linha válida de descrição/identificador (ex: "Salário Set 26")
        if (
          linhaAcima.length >= 2 &&
          !/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}/.test(linhaAcima) &&
          !/^(?:cooperativa|conta|cpf|cnpj|autentica|controle|hora|institui|banco|favorecido|destinat|pagador|solicitante|chave|associado)/i.test(
            linhaAcima,
          )
        ) {
          return linhaAcima.slice(0, 100);
        }
        break;
      }
    }

    // 3. Padrão complementar: Razão Social / Nome Fantasia Beneficiário / Nome da Empresa
    for (const linha of linhas) {
      if (/(?:nome\s+fantasia\s+benefici[aá]rio|raz[aã]o\s+social\s+benefici[aá]rio|nome\s+da\s+empresa|nome\s+do\s+destinat[aá]rio|nome\s+do\s+benefici[aá]rio|nome\s+do\s+favorecido)/i.test(linha)) {
        const posDiv = linha.search(/[:=\-]/);
        let val = posDiv !== -1 ? linha.slice(posDiv + 1).trim() : '';
        val = val.replace(/\s*(?:cpf|cnpj|institui|autentica|linha).*$/i, '').trim();
        if (val && val.length >= 2 && !ehLinhaGenericaOuCabecalhoComprovante(val)) {
          return val.slice(0, 100);
        }
      }
    }
  }

  // 4. Fallback: nome do arquivo limpo sem extensão
  if (fileNameClean) {
    return fileNameClean;
  }

  return 'Despesa importada';
};

export const inferirDadosFinanceirosDeTexto = (texto: string, fileName?: string): IngestResponse => {
  const data = extrairDataHeuristica(texto, fileName);
  const valor = extrairValorHeuristico(texto, fileName);
  const vencimento = extrairVencimentoHeuristico(texto);
  const formaPagamento = extrairFormaPagamentoHeuristica(texto);
  const descricao = extrairDescricaoHeuristica(texto, fileName);
  const competencia = data ? data.slice(0, 7) : vencimento ? vencimento.slice(0, 7) : null;
  const unidade = detectarUnidadeDeTexto(descricao || texto || fileName || '');

  return {
    data_transacao: data,
    data_pagamento: data,
    valor,
    competencia,
    vencimento,
    forma_pagamento: formaPagamento,
    descricao,
    unidade,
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
  const fileNameClean = file.name.replace(/\.[^.]+$/, '').trim();
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isText = file.type === 'text/plain' || file.type === 'text/csv' || /\.(txt|csv|ofx|ret)$/i.test(file.name);
  const isImage = String(file.type || '').startsWith('image/');

  if (isPdf) {
    try {
      const extracao = await extrairTextoBrutoDoPdf(file);
      if (extracao.sucesso && extracao.textoBruto.trim()) {
        const local = inferirDadosFinanceirosDeTexto(extracao.textoBruto, file.name);
        const descricaoExtraida =
          local.descricao && local.descricao.trim() !== '' && local.descricao !== 'Despesa importada'
            ? local.descricao
            : fileNameClean;

        try {
          const resultadoRemoto = await financeiroIngestTexto(extracao.textoBruto, file.name);
          if (resultadoRemoto && Object.values(resultadoRemoto).some((v) => v != null)) {
            // Se a extração local encontrou a descrição real do comprovante (diferente do nome do arquivo),
            // ela DEVE ter prioridade absoluta sobre o backend que apenas copiou o nome do arquivo recebido!
            const localEhEspecifica =
              descricaoExtraida &&
              descricaoExtraida !== fileNameClean &&
              descricaoExtraida !== 'Despesa importada';

            const remotoEhApenasNomeArquivo =
              !resultadoRemoto.descricao ||
              resultadoRemoto.descricao.trim() === '' ||
              resultadoRemoto.descricao === fileNameClean ||
              resultadoRemoto.descricao === 'Despesa importada';

            const descFinal = localEhEspecifica
              ? descricaoExtraida
              : !remotoEhApenasNomeArquivo
              ? resultadoRemoto.descricao!
              : descricaoExtraida;

            return {
              ...resultadoRemoto,
              data_transacao: resultadoRemoto.data_transacao || local.data_transacao,
              data_pagamento: resultadoRemoto.data_pagamento || local.data_pagamento,
              valor: resultadoRemoto.valor ?? local.valor,
              forma_pagamento: resultadoRemoto.forma_pagamento || local.forma_pagamento,
              competencia: resultadoRemoto.competencia || local.competencia,
              vencimento: resultadoRemoto.vencimento || local.vencimento,
              descricao: descFinal,
            };
          }
        } catch {
          // Fallback para heurística local com o texto extraído do PDF
        }
        return {
          ...local,
          descricao: descricaoExtraida,
        };
      } else {
        // PDF escaneado / imagem: tenta renderizar página 1 para imagem e processar
        try {
          const imagemPdf = await renderizarPaginaPdfParaImagem(file, 1);
          if (imagemPdf) {
            const form = new FormData();
            form.append('file', imagemPdf);
            const resultadoImagem = await requestJson<IngestResponse>('POST', '/ingest/image', form);
            if (resultadoImagem && Object.values(resultadoImagem).some((v) => v != null)) {
              return {
                ...resultadoImagem,
                descricao:
                  resultadoImagem.descricao &&
                  resultadoImagem.descricao.trim() !== '' &&
                  resultadoImagem.descricao !== 'Despesa importada'
                    ? resultadoImagem.descricao
                    : fileNameClean,
              };
            }
          }
        } catch (errImg) {
          console.warn('[Financeiro] Falha ao ler PDF escaneado via imagem:', errImg);
        }
      }
    } catch (err) {
      console.warn('[Financeiro] Falha na extração de texto do PDF, usando heurística de nome:', err);
    }
    const local = inferirDadosFinanceirosDeTexto('', file.name);
    return {
      ...local,
      descricao:
        local.descricao && local.descricao.trim() !== '' && local.descricao !== 'Despesa importada'
          ? local.descricao
          : fileNameClean,
    };
  }

  if (isText) {
    try {
      const texto = await extrairTextoDeArquivo(file);
      if (texto.trim()) {
        const local = inferirDadosFinanceirosDeTexto(texto, file.name);
        try {
          const resultadoRemoto = await financeiroIngestTexto(texto, file.name);
          if (resultadoRemoto && Object.values(resultadoRemoto).some((v) => v != null)) {
            return {
              ...resultadoRemoto,
              data_transacao: resultadoRemoto.data_transacao || local.data_transacao,
              data_pagamento: resultadoRemoto.data_pagamento || local.data_pagamento,
              valor: resultadoRemoto.valor ?? local.valor,
              forma_pagamento: resultadoRemoto.forma_pagamento || local.forma_pagamento,
              competencia: resultadoRemoto.competencia || local.competencia,
              vencimento: resultadoRemoto.vencimento || local.vencimento,
              descricao: fileNameClean,
            };
          }
        } catch {
          // Fallback para heurística local
        }
        return {
          ...local,
          descricao: fileNameClean,
        };
      }
    } catch {
      // ignore
    }
    const local = inferirDadosFinanceirosDeTexto('', file.name);
    return {
      ...local,
      descricao: fileNameClean,
    };
  }

  if (isImage) {
    const local = inferirDadosFinanceirosDeTexto('', file.name);
    try {
      const form = new FormData();
      form.append('file', file);
      const resultadoRemoto = await requestJson<IngestResponse>('POST', '/ingest/image', form);
      if (resultadoRemoto && Object.values(resultadoRemoto).some((v) => v != null)) {
        return {
          ...resultadoRemoto,
          data_transacao: resultadoRemoto.data_transacao || local.data_transacao,
          data_pagamento: resultadoRemoto.data_pagamento || local.data_pagamento,
          valor: resultadoRemoto.valor ?? local.valor,
          forma_pagamento: resultadoRemoto.forma_pagamento || local.forma_pagamento,
          competencia: resultadoRemoto.competencia || local.competencia,
          vencimento: resultadoRemoto.vencimento || local.vencimento,
          descricao: fileNameClean,
        };
      }
    } catch {
      // fallback
    }
    return {
      ...local,
      descricao: fileNameClean,
    };
  }

  const local = inferirDadosFinanceirosDeTexto('', file.name);
  return {
    ...local,
    descricao: fileNameClean,
  };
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

export const deduplicarCaixas = (items: CaixaDiarioItem[]): CaixaDiarioItem[] => {
  const vistos = new Map<string, CaixaDiarioItem>();
  for (const item of items) {
    if (!item) continue;
    const chave = String(item.id || '').trim();
    if (chave) {
      vistos.set(chave, item);
    }
  }

  // Deduplica também por regra de negócio (mesma origemPendenteId ou mesma unidade + data + responsável)
  const porNegocio = new Map<string, CaixaDiarioItem>();
  for (const item of vistos.values()) {
    const chaveNegocio = item.origemPendenteId
      ? `origem:${item.origemPendenteId}`
      : `cx:${String(item.unidadeNome || '').trim().toLowerCase()}:${String(item.dataCaixa || '').trim()}:${String(item.responsavel || '').trim().toLowerCase()}`;
    const anterior = porNegocio.get(chaveNegocio);
    if (!anterior) {
      porNegocio.set(chaveNegocio, item);
    } else {
      const dAnt = String(anterior.updated_at || anterior.created_at || '');
      const dItem = String(item.updated_at || item.created_at || '');
      if (dItem >= dAnt) {
        porNegocio.set(chaveNegocio, item);
      }
    }
  }

  return Array.from(porNegocio.values()).sort((a, b) =>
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

  const purgarWorklab = (itens: CaixaDiarioItem[]): CaixaDiarioItem[] =>
    itens.filter((c) => {
      const resp = (c?.responsavel || '').trim();
      return resp !== 'Central Worklab (8188)' && resp !== 'Lançamento Oficial Worklab';
    });

  if (serverResult !== null) {
    let deduplicados: CaixaDiarioItem[];
    if (startDate || endDate) {
      // Quando a busca for filtrada por período, preservamos apenas os caixas prévios de FORA do período
      // e mesclamos com os que vieram do servidor, garantindo que itens excluídos no servidor não sejam ressuscitados pelo cache
      const itensAnteriores = purgarWorklab(readLocalJson<CaixaDiarioItem[]>(FINANCEIRO_LOCAL_CAIXAS_KEY, []));
      const itensForaDoPeriodo = itensAnteriores.filter((c) => {
        if (startDate && (!c.dataCaixa || c.dataCaixa < startDate)) return true;
        if (endDate && (!c.dataCaixa || c.dataCaixa > endDate)) return true;
        return false;
      });
      deduplicados = deduplicarCaixas([...itensForaDoPeriodo, ...purgarWorklab(serverResult.items)]);
    } else {
      deduplicados = deduplicarCaixas(purgarWorklab(serverResult.items));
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

  let localItems = purgarWorklab(readLocalJson<CaixaDiarioItem[]>(FINANCEIRO_LOCAL_CAIXAS_KEY, []));
  if (!localItems.length) {
    try {
      const raw = localStorage.getItem(FINANCEIRO_LOCAL_CAIXAS_KEY) || localStorage.getItem('caixas_diarios_financeiro_cache');
      if (raw) localItems = purgarWorklab(JSON.parse(raw));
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

