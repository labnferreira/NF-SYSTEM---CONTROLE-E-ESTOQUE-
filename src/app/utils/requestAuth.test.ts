import { describe, expect, it } from 'vitest';
import { buildAuthHeaders } from './requestAuth';
import { setSession } from './session';

describe('requestAuth', () => {
  it('retorna headers vazios quando não há sessão', () => {
    expect(buildAuthHeaders()).toEqual({});
  });

  it('monta os headers completos a partir da sessão autenticada', () => {
    setSession({
      role: 'gestor',
      nome: 'Rafael',
      email: 'rafael@lab.com',
      unidadeSlug: 'vista-serrana',
      matrizSlug: 'matriz-central',
      matrizCodigo: '0001',
    });

    expect(buildAuthHeaders()).toEqual({
      'x-user-role': 'gestor',
      'x-user-name': 'Rafael',
      'x-user-email': 'rafael@lab.com',
      'x-unidade-slug': 'vista-serrana',
      'x-matriz-slug': 'matriz-central',
      'x-matriz-codigo': '0001',
    });
  });

  it('injeta fallback demo para perfis locais sem contexto de matriz', () => {
    setSession({
      role: 'tecnico',
      nome: 'Equipe Demo',
      email: 'tecnico@lab.com',
    });

    expect(buildAuthHeaders()).toEqual({
      'x-user-role': 'tecnico',
      'x-user-name': 'Equipe Demo',
      'x-user-email': 'tecnico@lab.com',
      'x-matriz-slug': 'demo-matriz',
      'x-matriz-codigo': '0001',
    });
  });

  it('não aplica fallback demo para usuários reais sem contexto de matriz', () => {
    setSession({
      role: 'recepcao',
      nome: 'Usuária Real',
      email: 'recepcao.real@lab.com',
    });

    expect(buildAuthHeaders()).toEqual({
      'x-user-role': 'recepcao',
      'x-user-name': 'Usuária Real',
      'x-user-email': 'recepcao.real@lab.com',
    });
  });
});
