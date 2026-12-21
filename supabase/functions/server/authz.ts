export type Role = 'admin' | 'gestor' | 'auditoria' | 'unidade' | 'tecnico' | 'recepcao';

export type Principal = {
  role: Role;
  name?: string;
  email?: string;
  unidadeSlug?: string;
  matrizSlug?: string;
  matrizCodigo?: string;
};

export const parsePrincipal = (headers: Headers): Principal | null => {
  const roleRaw = String(headers.get('x-user-role') || '').trim().toLowerCase();
  const role = (
    roleRaw === 'admin' ||
    roleRaw === 'gestor' ||
    roleRaw === 'auditoria' ||
    roleRaw === 'unidade' ||
    roleRaw === 'tecnico' ||
    roleRaw === 'recepcao'
      ? roleRaw
      : ''
  ) as Role | '';
  if (!role) return null;
  const name = String(headers.get('x-user-name') || '').trim() || undefined;
  const email = String(headers.get('x-user-email') || '').trim() || undefined;
  const unidadeSlug = String(headers.get('x-unidade-slug') || '').trim() || undefined;
  const matrizSlug = String(headers.get('x-matriz-slug') || '').trim() || undefined;
  const matrizCodigo = String(headers.get('x-matriz-codigo') || '').trim() || undefined;
  return { role, name, email, unidadeSlug, matrizSlug, matrizCodigo };
};

export const canTransitionStatus = (from: string, to: string) => {
  const f = String(from || '').trim();
  const t = String(to || '').trim();
  if (!t) return false;
  const allowed: Record<string, string[]> = {
    Pendente: ['Aprovada', 'Rejeitada'],
    Aprovada: ['Enviada', 'Rejeitada'],
    Rejeitada: [],
    Enviada: [],
  };
  const list = allowed[f] ?? [];
  return list.includes(t);
};

export const requireRole = (p: Principal | null, allow: Role[]) => {
  if (!p) return { ok: false as const, reason: 'missing_principal' };
  if (p.role === 'admin' || allow.includes(p.role)) return { ok: true as const };
  return { ok: false as const, reason: 'role_not_allowed' };
};

export const requireUnidadeSlug = (p: Principal | null, slugParam: string) => {
  if (!p) return { ok: false as const, reason: 'missing_principal' };
  if (p.role !== 'unidade') return { ok: false as const, reason: 'not_unidade' };
  if (!p.unidadeSlug) return { ok: false as const, reason: 'missing_unidade_slug' };
  if (p.unidadeSlug !== slugParam) return { ok: false as const, reason: 'slug_mismatch' };
  return { ok: true as const };
};
