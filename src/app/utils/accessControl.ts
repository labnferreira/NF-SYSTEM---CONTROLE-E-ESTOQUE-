import type { CrudPermission, Session, UserRole } from './session';
import { getOrganizationalLevelPermissions, getUserPermissionsOverride } from './organizationalLevels';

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
  coleta: ['coleta', 'amostras', 'rastreabilidade', 'triagem', 'triagem-coletas'],
  'triagem-coletas': ['coleta', 'amostras', 'rastreabilidade', 'triagem', 'triagem-coletas'],
  triagem: ['coleta', 'amostras', 'rastreabilidade', 'triagem', 'triagem-coletas'],
  equipamentos: ['equipamentos', 'integracoes'],
  relatorios: ['relatorios'],
  financeiro: ['financeiro'],
  cotacao: ['cotacao'],
  estoque: ['estoque', 'estoque-config'],
  'estoque-unidade': ['estoque', 'estoque-config'],
  solicitacoes: ['solicitacoes', 'compras'],
  compras: ['solicitacoes', 'compras'],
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

export const getEffectiveSessionRights = (session: Session | null): Record<string, CrudPermission> => {
  if (!session) return {};

  const userOverride = session.email ? getUserPermissionsOverride(session.email) : null;
  if (userOverride && Object.keys(userOverride).length > 0) {
    return userOverride;
  }

  const levelPerms = session.organizationalLevel
    ? getOrganizationalLevelPermissions(session.organizationalLevel)
    : null;
  if (levelPerms && Object.keys(levelPerms).length > 0) {
    return levelPerms;
  }

  return session.permissions?.rights || {};
};

export const getModulePermission = (session: Session | null, moduleKey: string): CrudPermission => {
  if (!session) return {};
  if (session.role === 'gestor') return { read: true, write: true, delete: true };

  const normalizedKey = normalizeModuleKey(moduleKey);
  if (normalizedKey === 'inicio') return { read: true, write: false, delete: false };

  const rights = getEffectiveSessionRights(session);
  const hasExplicitRights = Object.keys(rights).length > 0;

  if (hasExplicitRights) {
    const candidates = getCandidatesForModule(moduleKey);
    const hasAnyCandidateConfigured = candidates.some((candidate) => rights[candidate] !== undefined);
    if (hasAnyCandidateConfigured) {
      return mergePermissions(candidates.map((candidate) => rights[candidate]));
    }
  }

  const fallbackAllowed = ROLE_FALLBACK_READ_ACCESS[session.role]?.includes(normalizedKey);
  return fallbackAllowed ? { read: true, write: false, delete: false } : {};
};

export const hasModuleAccess = (session: Session | null, moduleKey: string, action: CrudAction = 'read') => {
  if (!session) return false;
  if (session.role === 'admin' || session.role === 'gestor') return true;
  return Boolean(getModulePermission(session, moduleKey)[action]);
};

export const canAccessAppHome = (session: Session | null) =>
  Boolean(session && OPERATIONAL_ROLES.includes(session.role));

export const getFirstAllowedRoute = (session: Session | null): string => {
  if (!session) return '/';
  if (session.role === 'admin') return '/dashboard-admin';
  if (session.role === 'gestor') return '/app';
  if (hasModuleAccess(session, 'inicio', 'read')) return '/app';

  const moduleRoutes: Array<{ key: string; path: string }> = [
    { key: 'pacientes', path: '/app/pacientes' },
    { key: 'agenda', path: '/app/agenda' },
    { key: 'coleta', path: '/app/coleta' },
    { key: 'exames', path: '/app/exames' },
    { key: 'laudos', path: '/app/laudos' },
    { key: 'amostras', path: '/app/amostras' },
    { key: 'equipamentos', path: '/app/equipamentos' },
    {
      key: 'solicitacoes',
      path:
        session.role === 'unidade' && session.unidadeSlug
          ? `/nova-solicitacao/${session.unidadeSlug}`
          : '/solicitacoes',
    },
    {
      key: 'estoque',
      path:
        session.role === 'unidade' && session.unidadeSlug
          ? `/estoque-unidade/${session.unidadeSlug}`
          : '/app/estoque',
    },
    { key: 'cotacao', path: '/cotacao' },
    { key: 'relatorios', path: '/app/relatorios' },
    { key: 'financeiro', path: '/app/financeiro' },
    { key: 'configuracoes', path: '/app/configuracoes' },
  ];

  for (const item of moduleRoutes) {
    if (session.role === 'unidade' && item.key === 'coleta') continue;
    if (hasModuleAccess(session, item.key, 'read')) {
      return item.path;
    }
  }

  return '/app';
};
