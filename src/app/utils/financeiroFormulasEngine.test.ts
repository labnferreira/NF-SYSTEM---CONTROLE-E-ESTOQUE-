import { describe, expect, it } from 'vitest';
import {
  avaliarFormulaPersonalizada,
  extrairReferenciasFormula,
  formulaUsaVariavelPatrimonial,
  formatarValorFormula,
} from './financeiroFormulasEngine';

describe('financeiroFormulasEngine', () => {
  const ctx = {
    variaveis: {
      faturamento: 100000,
      custos_variaveis: 40000,
      custos_fixos: 25000,
      lucro_liquido: 30000,
      ebitda: 35000,
      patrimonio_liquido: 150000,
    },
    despesasPorTipo: {
      'Folha de pagamento': 18000,
      Aluguel: 5000,
    },
    fontesEntrada: {
      Sicredi: 60000,
    },
    fontesSaida: {
      Sicredi: 20000,
    },
  };

  it('avalia expressões aritméticas com precedência, parênteses e vírgula decimal', () => {
    const res = avaliarFormulaPersonalizada('(lucro_liquido / faturamento) * 100', ctx);
    expect(res.ok).toBe(true);
    expect(res.valor).toBeCloseTo(30, 2);

    const resPct = avaliarFormulaPersonalizada('faturamento * 10,5%', ctx);
    expect(resPct.ok).toBe(true);
    expect(resPct.valor).toBeCloseTo(10500, 2);
  });

  it('suporta lookup dinâmico por tipo de despesa e fonte financeira', () => {
    const res = avaliarFormulaPersonalizada(
      '(Despesa["Folha de pagamento"] + Despesa["Aluguel"]) / faturamento * 100',
      ctx,
    );
    expect(res.ok).toBe(true);
    expect(res.valor).toBeCloseTo(23, 2);

    const resFonte = avaliarFormulaPersonalizada('FonteEntrada["sicredi"] - FonteSaida["Sicredi"]', ctx);
    expect(resFonte.ok).toBe(true);
    expect(resFonte.valor).toBe(40000);
  });

  it('suporta funções matemáticas e condicionais (SE, MAX, MIN, ROUND, ABS)', () => {
    const res = avaliarFormulaPersonalizada(
      'SE(faturamento > 0; ROUND(lucro_liquido / faturamento * 100; 1); 0)',
      ctx,
    );
    expect(res.ok).toBe(true);
    expect(res.valor).toBe(30);

    expect(avaliarFormulaPersonalizada('MAX(10; 25; 15) - MIN(2; 8)', ctx).valor).toBe(23);
    expect(avaliarFormulaPersonalizada('ABS(-150,5)', ctx).valor).toBe(150.5);
  });

  it('trata divisão por zero, variável desconhecida e sintaxe inválida com segurança', () => {
    const divZero = avaliarFormulaPersonalizada('faturamento / 0', ctx);
    expect(divZero.ok).toBe(false);
    expect(divZero.divisaoPorZero).toBe(true);

    const varDesconhecida = avaliarFormulaPersonalizada('variavel_inexistente + 10', ctx);
    expect(varDesconhecida.ok).toBe(false);
    expect(varDesconhecida.erro).toContain('Métrica desconhecida');

    const parenteses = avaliarFormulaPersonalizada('(faturamento + 10', ctx);
    expect(parenteses.ok).toBe(false);
  });

  it('identifica referências, uso de variável patrimonial e formata valores', () => {
    const refs = extrairReferenciasFormula('Despesa["Aluguel"] + patrimonio_liquido');
    expect(refs.despesas).toEqual(['Aluguel']);
    expect(refs.variaveis).toContain('patrimonio_liquido');
    expect(formulaUsaVariavelPatrimonial('Despesa["Aluguel"] + patrimonio_liquido')).toBe(true);
    expect(formulaUsaVariavelPatrimonial('faturamento - custos_fixos')).toBe(false);
    expect(formatarValorFormula(1234.5, 'moeda')).toContain('1.234,50');
    expect(formatarValorFormula(25.43, 'percentual')).toBe('25,4%');
  });
});
