import { describe, expect, it } from 'vitest';
import { canTransitionStatus, parsePrincipal, requireRole, requireUnidadeSlug } from './authz';

describe('authz', () => {
  it('parsePrincipal retorna null quando não há headers', () => {
    const h = new Headers();
    expect(parsePrincipal(h)).toBe(null);
  });

  it('parsePrincipal lê role/email/slug', () => {
    const h = new Headers();
    h.set('x-user-role', 'unidade');
    h.set('x-user-email', 'u@lab.com');
    h.set('x-unidade-slug', 'jatoba');
    expect(parsePrincipal(h)).toEqual({ role: 'unidade', email: 'u@lab.com', unidadeSlug: 'jatoba' });
  });

  it('requireRole bloqueia role não permitido', () => {
    const p = { role: 'unidade' as const, email: 'u@lab.com', unidadeSlug: 'jatoba' };
    const r = requireRole(p, ['gestor']);
    expect(r.ok).toBe(false);
  });

  it('requireUnidadeSlug bloqueia quando slug não bate', () => {
    const p = { role: 'unidade' as const, email: 'u@lab.com', unidadeSlug: 'jatoba' };
    const r = requireUnidadeSlug(p, 'detran');
    expect(r.ok).toBe(false);
  });

  it('canTransitionStatus permite Pendente -> Aprovada', () => {
    expect(canTransitionStatus('Pendente', 'Aprovada')).toBe(true);
  });

  it('canTransitionStatus bloqueia Pendente -> Enviada', () => {
    expect(canTransitionStatus('Pendente', 'Enviada')).toBe(false);
  });
});

