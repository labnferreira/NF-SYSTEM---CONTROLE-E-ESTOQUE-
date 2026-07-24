import { describe, expect, it } from 'vitest';
import {
  filtrarRegrasImportacaoPadraoPendentes,
  FINANCEIRO_CATALOGOS_PADRAO_LEGADO,
  normalizeFinanceiroRuleKeyword,
} from './financeiroImportRulesDefaults';

describe('financeiroImportRulesDefaults', () => {
  it('normaliza palavras-chave ignorando acentos e caixa', () => {
    expect(normalizeFinanceiroRuleKeyword('  Cartao de Credito  ')).toBe('cartao de credito');
    expect(normalizeFinanceiroRuleKeyword('Água')).toBe('agua');
  });

  it('retorna apenas regras padrao ainda nao cadastradas', () => {
    const pendentes = filtrarRegrasImportacaoPadraoPendentes([
      {
        id: '1',
        palavra_chave: 'Uber',
        custo: 'Transporte',
      },
      {
        id: '2',
        palavra_chave: 'Água',
        custo: 'Utilidades',
      },
    ]);

    expect(pendentes.some((item) => item.palavra_chave === 'uber')).toBe(false);
    expect(pendentes.some((item) => item.palavra_chave === 'agua')).toBe(false);
    expect(pendentes.some((item) => item.palavra_chave === 'pix')).toBe(true);
  });

  it('expõe catalogos padrao para regras legadas', () => {
    expect(FINANCEIRO_CATALOGOS_PADRAO_LEGADO.custo).toContain('Transporte');
    expect(FINANCEIRO_CATALOGOS_PADRAO_LEGADO.forma_pagamento).toContain('PIX');
    expect(FINANCEIRO_CATALOGOS_PADRAO_LEGADO.tipo).toContain('Despesa Operacional');
  });
});
