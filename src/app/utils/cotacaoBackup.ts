import {
  COTACAO_FINAL_PDFS_STORAGE_KEY,
  COTACAO_GRUPOS_STORAGE_KEY,
  COTACAO_PDF_BIBLIOTECA_STORAGE_KEY,
  COTACAO_SUBGRUPOS_STORAGE_KEY,
} from '../types/cotacao';
import { getSession } from './session';

export type CotacaoBackupPayload = {
  version: 1;
  createdAt: string;
  scope: string;
  localStorage: Record<string, string>;
  sessionStorage: Record<string, string>;
};

const COTACAO_NUMERACAO_FALLBACK_STORAGE_KEY = 'cotacao.pdf.numeracao.fallback';
const PEDIDOS_RECEBIMENTO_PENDENTES_KEY = 'estoque-pedidos-recebimento-pendentes';

const getScope = () => {
  const session = getSession();
  return String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
};

const coletarLocalStorageKeys = (scope: string) => {
  if (typeof window === 'undefined') return [];
  const keys: string[] = [];
  const prefixes = ['cotacao-', 'cotacao.', `${PEDIDOS_RECEBIMENTO_PENDENTES_KEY}:`];

  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (!key) continue;
    if (!prefixes.some((prefix) => key.startsWith(prefix))) continue;
    if (key.includes(':') && !key.endsWith(`:${scope}`)) continue;
    keys.push(key);
  }

  return Array.from(new Set(keys));
};

const coletarSessionStorageKeys = () => [COTACAO_GRUPOS_STORAGE_KEY, COTACAO_SUBGRUPOS_STORAGE_KEY];

const safeGet = (storage: Storage, key: string) => {
  try {
    const value = storage.getItem(key);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
};

const safeSet = (storage: Storage, key: string, value: string) => {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

const mergeJsonArrayByKey = (currentRaw: string | null, incomingRaw: string) => {
  try {
    const currentParsed = currentRaw ? JSON.parse(currentRaw) : [];
    const incomingParsed = JSON.parse(incomingRaw);
    if (!Array.isArray(incomingParsed)) return currentRaw ?? incomingRaw;

    const base = Array.isArray(currentParsed) ? currentParsed : [];
    const keyOf = (item: any) => {
      const cotacaoPdfId = String(item?.cotacaoPdfId || '').trim();
      const origemPdfSlotId = String(item?.origemPdfSlotId ?? '').trim();
      if (cotacaoPdfId && origemPdfSlotId) return `${cotacaoPdfId}::${origemPdfSlotId}`;
      const id = String(item?.id || '').trim();
      return id || crypto.randomUUID();
    };

    const merged = new Map<string, any>();
    for (const item of base) merged.set(keyOf(item), item);
    for (const item of incomingParsed) merged.set(keyOf(item), item);
    return JSON.stringify(Array.from(merged.values()));
  } catch {
    return incomingRaw;
  }
};

const mergeNumeracaoFallback = (currentRaw: string | null, incomingRaw: string) => {
  try {
    const currentParsed = currentRaw ? JSON.parse(currentRaw) : null;
    const incomingParsed = JSON.parse(incomingRaw);
    const currentNext = Number(currentParsed?.nextNumero);
    const incomingNext = Number(incomingParsed?.nextNumero);
    const nextNumero = Math.max(
      Number.isFinite(currentNext) ? currentNext : 1,
      Number.isFinite(incomingNext) ? incomingNext : 1,
    );
    return JSON.stringify({ nextNumero });
  } catch {
    return incomingRaw;
  }
};

export const gerarBackupCotacao = (): CotacaoBackupPayload => {
  const scope = getScope();
  const localKeys = Array.from(
    new Set([
      `${COTACAO_PDF_BIBLIOTECA_STORAGE_KEY}:${scope}`,
      `${COTACAO_FINAL_PDFS_STORAGE_KEY}:${scope}`,
      `${COTACAO_NUMERACAO_FALLBACK_STORAGE_KEY}:${scope}`,
      `${PEDIDOS_RECEBIMENTO_PENDENTES_KEY}:${scope}`,
      ...coletarLocalStorageKeys(scope),
    ]),
  );
  const sessionKeys = coletarSessionStorageKeys();

  const localStoragePayload: Record<string, string> = {};
  const sessionStoragePayload: Record<string, string> = {};

  if (typeof window !== 'undefined') {
    for (const key of localKeys) {
      const value = safeGet(window.localStorage, key);
      if (value !== null) localStoragePayload[key] = value;
    }
    for (const key of sessionKeys) {
      const value = safeGet(window.sessionStorage, key);
      if (value !== null) sessionStoragePayload[key] = value;
    }
  }

  return {
    version: 1,
    createdAt: new Date().toISOString(),
    scope,
    localStorage: localStoragePayload,
    sessionStorage: sessionStoragePayload,
  };
};

export const importarBackupCotacao = (
  payload: CotacaoBackupPayload,
  options?: {
    merge?: boolean;
    restoreSession?: boolean;
  },
) => {
  if (typeof window === 'undefined') {
    return { ok: false as const, error: 'Ambiente sem acesso ao storage.' };
  }

  const merge = options?.merge ?? true;
  const restoreSession = options?.restoreSession ?? false;
  const localKeys = Object.keys(payload?.localStorage || {});
  const sessionKeys = Object.keys(payload?.sessionStorage || {});

  for (const key of localKeys) {
    const incoming = String(payload.localStorage[key] ?? '');
    if (!incoming) continue;
    const current = safeGet(window.localStorage, key);

    const mergedValue = (() => {
      if (!merge) return incoming;
      if (key.startsWith(`${COTACAO_PDF_BIBLIOTECA_STORAGE_KEY}:`)) return mergeJsonArrayByKey(current, incoming);
      if (key.startsWith(`${COTACAO_FINAL_PDFS_STORAGE_KEY}:`)) return mergeJsonArrayByKey(current, incoming);
      if (key.startsWith(`${PEDIDOS_RECEBIMENTO_PENDENTES_KEY}:`)) return mergeJsonArrayByKey(current, incoming);
      if (key.startsWith(`${COTACAO_NUMERACAO_FALLBACK_STORAGE_KEY}:`)) return mergeNumeracaoFallback(current, incoming);
      return incoming;
    })();

    safeSet(window.localStorage, key, mergedValue);
  }

  if (restoreSession) {
    for (const key of sessionKeys) {
      const incoming = String(payload.sessionStorage[key] ?? '');
      if (!incoming) continue;
      safeSet(window.sessionStorage, key, incoming);
    }
  }

  return { ok: true as const };
};

export const resumirBackupCotacao = (payload: CotacaoBackupPayload) => {
  const localEntries = Object.entries(payload.localStorage || {});
  const sessionEntries = Object.entries(payload.sessionStorage || {});
  const localBytes = localEntries.reduce((acc, [, value]) => acc + value.length, 0);
  const sessionBytes = sessionEntries.reduce((acc, [, value]) => acc + value.length, 0);

  return {
    scope: payload.scope,
    createdAt: payload.createdAt,
    localKeys: localEntries.length,
    sessionKeys: sessionEntries.length,
    bytes: localBytes + sessionBytes,
  };
};

