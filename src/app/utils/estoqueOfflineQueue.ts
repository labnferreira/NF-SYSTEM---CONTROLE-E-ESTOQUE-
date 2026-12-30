const QUEUE_KEY = 'labstock.estoque.pending-sync.v1';

export type PendingEstoqueSyncKind = 'lote' | 'movimentar' | 'delete_produto';

export type PendingEstoqueSync = {
  id: string;
  kind: PendingEstoqueSyncKind;
  scope: 'matriz' | 'unidade';
  unidadeSlug?: string;
  storageKey: string;
  requestPath: string;
  method: 'POST' | 'DELETE';
  body?: unknown;
  createdAt: string;
  updatedAt: string;
};

const readQueue = (): PendingEstoqueSync[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeQueue = (items: PendingEstoqueSync[]) => {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(QUEUE_KEY);
      return;
    }
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch (err) {
    console.warn('[estoqueOfflineQueue] Não foi possível salvar fila de sincronização no localStorage:', err);
  }
};

const sameScope = (
  item: PendingEstoqueSync,
  scope: PendingEstoqueSync['scope'],
  unidadeSlug?: string,
) => item.scope === scope && String(item.unidadeSlug || '') === String(unidadeSlug || '');

const sameLoteTarget = (
  item: PendingEstoqueSync,
  payload: Omit<PendingEstoqueSync, 'id' | 'createdAt' | 'updatedAt'>,
) =>
  item.kind === 'lote' &&
  payload.kind === 'lote' &&
  sameScope(item, payload.scope, payload.unidadeSlug);

export const listPendingEstoqueSyncs = () => readQueue();

export const getPendingEstoqueSyncCount = (scope: PendingEstoqueSync['scope'], unidadeSlug?: string) =>
  readQueue().filter((item) => sameScope(item, scope, unidadeSlug)).length;

export const enqueuePendingEstoqueSync = (payload: Omit<PendingEstoqueSync, 'id' | 'createdAt' | 'updatedAt'>) => {
  const now = new Date().toISOString();
  const items = readQueue();
  const index = items.findIndex((item) => sameLoteTarget(item, payload));
  const nextItem: PendingEstoqueSync = {
    id: index >= 0 ? items[index].id : crypto.randomUUID(),
    createdAt: index >= 0 ? items[index].createdAt : now,
    updatedAt: now,
    ...payload,
  };

  if (index >= 0) items[index] = nextItem;
  else items.push(nextItem);

  writeQueue(items);
  return nextItem;
};

export const removePendingEstoqueSync = (id: string) => {
  writeQueue(readQueue().filter((item) => item.id !== id));
};

export const clearPendingEstoqueSyncKind = (
  scope: PendingEstoqueSync['scope'],
  kind: PendingEstoqueSyncKind,
  unidadeSlug?: string,
) => {
  writeQueue(readQueue().filter((item) => !(item.kind === kind && sameScope(item, scope, unidadeSlug))));
};

export const clearPendingEstoqueSync = (scope: PendingEstoqueSync['scope'], unidadeSlug?: string) => {
  writeQueue(readQueue().filter((item) => !sameScope(item, scope, unidadeSlug)));
};
