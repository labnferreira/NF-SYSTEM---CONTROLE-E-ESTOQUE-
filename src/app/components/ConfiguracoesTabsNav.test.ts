import { describe, expect, it } from 'vitest';
import { getConfiguracoesTabs } from './ConfiguracoesTabsNav';

describe('getConfiguracoesTabs', () => {
  it('mostra todas as abas para o gestor', () => {
    expect(getConfiguracoesTabs('gestor').map((tab) => tab.value)).toEqual(['matriz', 'equipe', 'unidades']);
  });

  it('mostra apenas a aba base para perfis não gestores', () => {
    expect(getConfiguracoesTabs('tecnico').map((tab) => tab.value)).toEqual(['matriz']);
    expect(getConfiguracoesTabs('recepcao').map((tab) => tab.value)).toEqual(['matriz']);
    expect(getConfiguracoesTabs('auditoria').map((tab) => tab.value)).toEqual(['matriz']);
    expect(getConfiguracoesTabs('unidade').map((tab) => tab.value)).toEqual(['matriz']);
  });
});
