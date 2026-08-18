import { getSession } from './session';

type TrackableNavigationItem = {
  key: string;
  label: string;
  path: string;
};

type StoredNavigationVisit = {
  key: string;
  label: string;
  path: string;
  visits: number;
  lastVisitedAt: string;
};

type RankedNavigationItem<T extends TrackableNavigationItem> = T & {
  visits: number;
  lastVisitedAt?: string;
};

const STORAGE_KEY = 'app-navigation-stats';

const canUseStorage = () => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const getNavigationStatsScope = () => {
  const session = getSession();
  const scopeParts = [
    session?.email,
    session?.matrizSlug,
    session?.matrizCodigo,
    session?.unidadeSlug,
    session?.role,
  ]
    .map((value) => String(value || '').trim())
    .filter(Boolean);

  return scopeParts.join('|') || 'default';
};

const getScopedStorageKey = () => `${STORAGE_KEY}:${getNavigationStatsScope()}`;

const readVisits = (): Record<string, StoredNavigationVisit> => {
  if (!canUseStorage()) return {};

  try {
    const raw = window.localStorage.getItem(getScopedStorageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredNavigationVisit>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeVisits = (value: Record<string, StoredNavigationVisit>) => {
  if (!canUseStorage()) return;

  try {
    window.localStorage.setItem(getScopedStorageKey(), JSON.stringify(value));
  } catch {
    return;
  }
};

export const registerNavigationVisit = (item: TrackableNavigationItem | null | undefined) => {
  if (!item?.key || !item?.path) return;

  const current = readVisits();
  const previous = current[item.key];
  current[item.key] = {
    key: item.key,
    label: item.label,
    path: item.path,
    visits: (previous?.visits || 0) + 1,
    lastVisitedAt: new Date().toISOString(),
  };
  writeVisits(current);
};

export const rankNavigationItemsByUsage = <T extends TrackableNavigationItem>(
  items: T[],
  opts: { limit?: number; excludeKeys?: string[] } = {},
): RankedNavigationItem<T>[] => {
  const excludeKeys = new Set((opts.excludeKeys || []).map((value) => String(value || '').trim()));
  const visits = readVisits();

  const ranked = items
    .filter((item) => item?.key && !excludeKeys.has(item.key))
    .map((item, index) => {
      const stats = visits[item.key];
      return {
        ...item,
        visits: stats?.visits || 0,
        lastVisitedAt: stats?.lastVisitedAt,
        sortIndex: index,
      };
    })
    .sort((a, b) => {
      if (b.visits !== a.visits) return b.visits - a.visits;
      const aTime = a.lastVisitedAt ? new Date(a.lastVisitedAt).getTime() : 0;
      const bTime = b.lastVisitedAt ? new Date(b.lastVisitedAt).getTime() : 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.sortIndex - b.sortIndex;
    });

  const limited = typeof opts.limit === 'number' ? ranked.slice(0, opts.limit) : ranked;
  return limited.map(({ sortIndex: _sortIndex, ...item }) => item as unknown as RankedNavigationItem<T>);
};
