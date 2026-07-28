import { describe, expect, it } from 'vitest';
import { formatarPermissaoAmostras, resolverCapacidadesAmostras } from './amostrasPermissoes';
import type { Session } from './session';

const criarSessao = (overrides: Partial<Session>): Session => ({
  role: 'tecnico',
  nome: 'Teste',
  email: 'teste@lab.com',
  permissions: {},
  ...overrides,
});

describe('resolverCapacidadesAmostras', () => {
  it('trata gestor como perfil matriz com acesso total', () => {
    const resultado = resolverCapacidadesAmostras(
      criarSessao({ role: 'gestor' }),
      { role: 'gestor', unit_id: null },
    );

    expect(resultado.perfil).toBe('matriz');
    expect(resultado.podeGerenciarUsuarios).toBe(true);
    expect(resultado.podeExportarDiscrepancias).toBe(true);
    expect(resultado.telasDisponiveis).toEqual(['dashboard', 'historico']);
    expect(resultado.resumoPermissoes).toBe('Administração total do módulo');
  });

  it('mantem unidade presa ao proprio escopo operacional', () => {
    const resultado = resolverCapacidadesAmostras(
      criarSessao({
        role: 'unidade',
        permissions: {
          rights: {
            amostras: { read: true, write: true },
          },
        },
      }),
      { role: 'unidade', unit_id: 'u-1' },
    );

    expect(resultado.perfil).toBe('unidade');
    expect(resultado.podeSelecionarOutraUnidade).toBe(false);
    expect(resultado.podeExportarDiscrepancias).toBe(false);
    expect(resultado.telasDisponiveis).toEqual(['dashboard', 'historico']);
    expect(resultado.resumoPermissoes).toBe('Registro operacional da própria unidade');
  });
});

describe('formatarPermissaoAmostras', () => {
  it('prioriza o papel matriz/admin e unidade ao rotular permissões', () => {
    expect(formatarPermissaoAmostras({ read: true, write: true, delete: true }, 'gestor')).toBe('Administração total');
    expect(formatarPermissaoAmostras({ read: true }, 'unidade')).toBe('Operação da unidade');
    expect(formatarPermissaoAmostras({ read: true, write: true }, 'tecnico')).toBe('Leitura e edição');
  });
});
