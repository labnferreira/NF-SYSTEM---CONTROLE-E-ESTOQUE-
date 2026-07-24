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
  matrizCodigo?: string;
  organizationalLevel?: string;
  permissions?: UserPermissions;
};

const SESSION_KEY = 'labstock.session';

export const getSession = (): Session | null => {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s?.role) return null;
    return s;
  } catch {
    return null;
  }
};

export const setSession = (session: Session | null) => {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    return;
  }
};
