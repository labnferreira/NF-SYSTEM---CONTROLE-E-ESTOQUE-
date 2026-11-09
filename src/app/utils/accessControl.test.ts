import { describe, expect, it } from 'vitest';
import { canAccessAppHome, getModulePermission, hasModuleAccess } from './accessControl';
import type { Session } from './session';

const makeSession = (overrides: Partial<Session>): Session => ({
  role: 'tecnico',
  nome: 'Teste',
  email: 'teste@circlelabs.local',
  permissions: {},
  ...overrides,
});

describe('accessControl', () => {
  it('libera a tela inicial para qualquer usuário operacional autenticado', () => {
    expect(canAccessAppHome(makeSession({ role: 'auditoria' }))).toBe(true);
    expect(canAccessAppHome(makeSession({ role: 'recepcao' }))).toBe(true);
    expect(canAccessAppHome(makeSession({ role: 'unidade' }))).toBe(true);
  });

  it('respeita permissões granulares do módulo mesmo quando a role base não libera a rota', () => {
    const session = makeSession({
      role: 'recepcao',
      permissions: {
        rights: {
          cotacao: { read: true },
        },
      },
    });

    expect(hasModuleAccess(session, 'cotacao', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'cotacao', 'write')).toBe(false);
  });

  it('entende chaves legadas do backend ao avaliar os módulos atuais', () => {
    const session = makeSession({
      role: 'tecnico',
      permissions: {
        rights: {
          clinica: { read: true, write: true },
          rastreabilidade: { read: true },
        },
      },
    });

    expect(getModulePermission(session, 'exames')).toEqual({ read: true, write: true, delete: false });
    expect(getModulePermission(session, 'laudos')).toEqual({ read: true, write: true, delete: false });
    expect(getModulePermission(session, 'amostras')).toEqual({ read: true, write: false, delete: false });
  });

  it('mantém fallback por role para usuários antigos sem rights persistidos', () => {
    const session = makeSession({
      role: 'recepcao',
      permissions: {},
    });

    expect(hasModuleAccess(session, 'pacientes', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'agenda', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'financeiro', 'read')).toBe(false);
  });

  it('permite acesso a módulos para perfil unidade quando configurado com permissões explícitas', () => {
    const session = makeSession({
      role: 'unidade',
      unidadeSlug: 'patos-de-minas',
      permissions: {
        rights: {
          cotacao: { read: true, write: true, delete: true },
          financeiro: { read: true, write: true, delete: true },
          pacientes: { read: true, write: false, delete: false },
          amostras: { read: true, write: false, delete: false },
        },
      },
    });

    expect(hasModuleAccess(session, 'cotacao', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'financeiro', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'pacientes', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'amostras', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'relatorios', 'read')).toBe(false);
  });

  it('quando usuário possui apenas 1 permissão (ex: coleta), libera apenas início e coleta e bloqueia todos os demais módulos', () => {
    const session = makeSession({
      role: 'unidade',
      permissions: {
        rights: {
          coleta: { read: true, write: true, delete: false },
          pacientes: { read: false, write: false, delete: false },
          agenda: { read: false, write: false, delete: false },
          solicitacoes: { read: false, write: false, delete: false },
          estoque: { read: false, write: false, delete: false },
          configuracoes: { read: false, write: false, delete: false },
        },
      },
    });

    expect(hasModuleAccess(session, 'inicio', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'coleta', 'read')).toBe(true);
    expect(hasModuleAccess(session, 'solicitacoes', 'read')).toBe(false);
    expect(hasModuleAccess(session, 'estoque', 'read')).toBe(false);
    expect(hasModuleAccess(session, 'pacientes', 'read')).toBe(false);
    expect(hasModuleAccess(session, 'agenda', 'read')).toBe(false);
    expect(hasModuleAccess(session, 'configuracoes', 'read')).toBe(false);
    expect(hasModuleAccess(session, 'amostras', 'read')).toBe(false);
  });
});
