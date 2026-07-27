export type UserRole = 'admin' | 'gestor' | 'auditoria' | 'unidade' | 'tecnico' | 'recepcao';

export type CrudPermission = {
  read?: boolean;
  write?: boolean;
  delete?: boolean;
};

export type UserPermissions = {
  manageStock?: boolean;
  rights?: Record<string, CrudPermission>;
};

export type Session = {
  role: UserRole;
  nome?: string;
  email?: string;
  unidadeSlug?: string;
  matrizId?: string;
  matrizSlug?: string;
  matrizNome?: string;
  matrizGestorNome?: string;
  matrizCodigo?: string;
  organizationalLevel?: string;
  permissions?: UserPermissions;
};

const SESSION_KEY = 'labstock.session';
let memorySession: Session | null = null;

const canUseWindow = () => typeof window !== 'undefined';

const getStorage = (kind: 'localStorage' | 'sessionStorage'): Storage | null => {
  if (!canUseWindow()) return null;

  try {
    const storage = window[kind];
    const probeKey = `${SESSION_KEY}.probe`;
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
};

const readSessionFromStorage = (storage: Storage | null): Session | null => {
  if (!storage) return null;

  try {
    const raw = storage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    return session?.role ? session : null;
  } catch {
    return null;
  }
};

export const getSession = (): Session | null => {
  const localSession = readSessionFromStorage(getStorage('localStorage'));
  if (localSession) {
    memorySession = localSession;
    return localSession;
  }

  const sessionStorageSession = readSessionFromStorage(getStorage('sessionStorage'));
  if (sessionStorageSession) {
    memorySession = sessionStorageSession;
    return sessionStorageSession;
  }

  return memorySession;
};

export const setSession = (session: Session | null) => {
  memorySession = session;

  const storages = [getStorage('localStorage'), getStorage('sessionStorage')].filter(Boolean) as Storage[];

  for (const storage of storages) {
    try {
      if (!session) {
        storage.removeItem(SESSION_KEY);
      } else {
        storage.setItem(SESSION_KEY, JSON.stringify(session));
      }
    } catch {
      continue;
    }
  }
};
