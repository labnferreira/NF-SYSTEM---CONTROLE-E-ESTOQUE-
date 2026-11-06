import type { CrudPermission, Session, UserRole } from './session';

export const OPERATIONAL_ROLES: UserRole[] = ['gestor', 'auditoria', 'tecnico', 'recepcao', 'unidade'];

type CrudAction = keyof CrudPermission;

const ROLE_FALLBACK_READ_ACCESS: Record<UserRole, string[]> = {
  admin: [],
  gestor: [
    'inicio',
    'pacientes',
    'agenda',
    'exames',
    'laudos',
    'equipamentos',
    'relatorios',
    'amostras',
    'coleta',
    'financeiro',
    'cotacao',
    'estoque',
    'solicitacoes',
    'configuracoes',
  ],
  auditoria: ['inicio', 'estoque', 'solicitacoes', 'configuracoes', 'coleta'],
  tecnico: ['inicio', 'exames', 'laudos', 'equipamentos', 'configuracoes', 'coleta'],
  recepcao: ['inicio', 'pacientes', 'agenda', 'configuracoes', 'coleta'],
  unidade: ['inicio', 'configuracoes', 'coleta'],
};

const LEGACY_MODULE_CANDIDATES: Record<string, string[]> = {
  pacientes: ['pacientes', 'clinica'],
  agenda: ['agenda', 'clinica'],
  exames: ['exames', 'clinica'],
  laudos: ['laudos', 'clinica'],
  amostras: ['amostras', 'rastreabilidade'],
  coleta: ['coleta', 'amostras', 'rastreabilidade'],
  equipamentos: ['equipamentos', 'integracoes'],
  relatorios: ['relatorios'],
  financeiro: ['financeiro'],
  cotacao: ['cotacao'],
  estoque: ['estoque', 'estoque-config'],
  solicitacoes: ['solicitacoes'],
  configuracoes: ['configuracoes', 'config-equipe', 'equipe', 'usuarios'],
  equipe: ['configuracoes', 'config-equipe', 'equipe', 'usuarios'],
  usuarios: ['configuracoes', 'config-equipe', 'equipe', 'usuarios'],
  inicio: ['inicio'],
};

const normalizeModuleKey = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');

const getCandidatesForModule = (moduleKey: string) => {
  const normalized = normalizeModuleKey(moduleKey);
  return LEGACY_MODULE_CANDIDATES[normalized] || [normalized];
};

const mergePermissions = (permissions: Array<CrudPermission | undefined>): CrudPermission => ({
  read: permissions.some((permission) => Boolean(permission?.read)),
  write: permissions.some((permission) => Boolean(permission?.write)),
  delete: permissions.some((permission) => Boolean(permission?.delete)),
});

export const getModulePermission = (session: Session | null, moduleKey: string): CrudPermission => {
  if (!session) return {};
  if (session.role === 'gestor') return { read: true, write: true, delete: true };
  if (moduleKey === 'inicio') return { read: true, write: false, delete: false };

  const rights = session.permissions?.rights || {};
  const normalizedKey = normalizeModuleKey(moduleKey);
  if (normalizedKey === 'coleta' && rights.coleta && typeof rights.coleta === 'object') {
    return {
      read: Boolean(rights.coleta.read),
      write: Boolean(rights.coleta.write),
      delete: Boolean(rights.coleta.delete),
    };
  }
  const candidates = getCandidatesForModule(moduleKey);
  const merged = mergePermissions(candidates.map((candidate) => rights[candidate]));
  if (merged.read || merged.write || merged.delete) return merged;

  const fallbackAllowed = ROLE_FALLBACK_READ_ACCESS[session.role]?.includes(normalizeModuleKey(moduleKey));
  return fallbackAllowed ? { read: true, write: false, delete: false } : {};
};

export const hasModuleAccess = (session: Session | null, moduleKey: string, action: CrudAction = 'read') => {
  if (!session) return false;
  if (session.role === 'admin' || session.role === 'gestor') return true;
  return Boolean(getModulePermission(session, moduleKey)[action]);
};

export const canAccessAppHome = (session: Session | null) =>
  Boolean(session && OPERATIONAL_ROLES.includes(session.role));
