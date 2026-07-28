import { describe, expect, it, vi } from 'vitest';
import { getSession, setSession, type Session } from './session';

const buildSession = (overrides: Partial<Session> = {}): Session => ({
  role: 'gestor',
  nome: 'Rafael',
  email: 'rafael@lab.com',
  matrizSlug: 'matriz-central',
  matrizCodigo: '0001',
  ...overrides,
});

describe('session', () => {
  it('retorna null quando não existe sessão persistida', () => {
    expect(getSession()).toBeNull();
  });

  it('persiste a sessão em localStorage e recupera depois', () => {
    const session = buildSession();

    setSession(session);

    const persisted = window.localStorage.getItem('labstock.session') || window.sessionStorage.getItem('labstock.session');
    expect(JSON.parse(persisted || '{}')).toEqual(session);
    expect(getSession()).toEqual(session);
  });

  it('remove a sessão de localStorage e sessionStorage ao limpar', () => {
    const session = buildSession();
    setSession(session);

    setSession(null);

    expect(window.localStorage.getItem('labstock.session')).toBeNull();
    expect(window.sessionStorage.getItem('labstock.session')).toBeNull();
    expect(getSession()).toBeNull();
  });

  it('ignora json inválido salvo em storage', () => {
    window.localStorage.setItem('labstock.session', '{invalido');

    expect(getSession()).toBeNull();
  });

  it('usa sessionStorage como fallback quando localStorage está vazio', () => {
    const session = buildSession({ role: 'auditoria' });
    window.sessionStorage.setItem('labstock.session', JSON.stringify(session));

    expect(getSession()).toEqual(session);
  });

  it('mantém a sessão em memória quando o navegador bloqueia storage', () => {
    const session = buildSession({ role: 'tecnico' });
    setSession(session);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage bloqueado');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage bloqueado');
    });

    expect(getSession()).toEqual(session);
  });
});
