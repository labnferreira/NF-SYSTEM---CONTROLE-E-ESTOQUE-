import { describe, expect, it } from 'vitest';
import { avaliarBonusMeta, calcularComissaoUnidade } from './comissoesService';

describe('comissoesService - Base de Cálculo do Bônus de Meta Padrão (Faturamento vs Meta)', () => {
  it('calcula o Bônus de Meta Padrão sobre a META quando bonusMetaBaseCalculo for "meta" ou indefinido (padrão)', () => {
    const faturamento = 12000;
    const meta = 10000;
    const bateuMeta = true;

    const res = avaliarBonusMeta(faturamento, bateuMeta, {
      bonusMetaPercentual: 2.0, // 2%
      bonusMetaBaseCalculo: 'meta',
    }, meta);

    // 2% de 10.000 = 200
    expect(res.padraoBase).toBe(10000);
    expect(res.padraoValor).toBe(200);
    expect(res.valor).toBe(200);
    expect(res.formulaDesc).toContain('2% s/ Meta');
  });

  it('calcula o Bônus de Meta Padrão sobre o FATURAMENTO quando bonusMetaBaseCalculo for "faturamento"', () => {
    const faturamento = 12000;
    const meta = 10000;
    const bateuMeta = true;

    const res = avaliarBonusMeta(faturamento, bateuMeta, {
      bonusMetaPercentual: 2.0, // 2%
      bonusMetaBaseCalculo: 'faturamento',
    }, meta);

    // 2% de 12.000 = 240
    expect(res.padraoBase).toBe(12000);
    expect(res.padraoValor).toBe(240);
    expect(res.valor).toBe(240);
    expect(res.formulaDesc).toContain('2% s/ Fat');
  });

  it('integração com calcularComissaoUnidade aplicando bonusMetaBaseCalculo por faturamento', () => {
    const calc = calcularComissaoUnidade(
      'Unidade Teste',
      undefined,
      undefined,
      10000, // meta
      15000, // faturamento
      true,  // bateuMeta
      {
        bonusMetaPercentual: 1.5, // 1.5%
        bonusMetaBaseCalculo: 'faturamento',
      }
    );

    // 1.5% sobre 15.000 = 225
    expect(calc.bonusMetaPadraoBase).toBe(15000);
    expect(calc.bonusMetaPadraoValor).toBe(225);
    expect(calc.regraAplicada?.bonusMetaBaseCalculo).toBe('faturamento');
  });

  it('calcula o Bônus de Meta Padrão quando NÃO BATEU a meta sobre a META (padrão)', () => {
    const faturamento = 8000;
    const meta = 10000;
    const bateuMeta = false;

    const res = avaliarBonusMeta(faturamento, bateuMeta, {
      bonusMetaPercentual: 2.0,
      bonusMetaPercentualNaoBateuMeta: 0.5, // 0.5%
      bonusMetaBaseCalculoNaoBateu: 'meta',
    }, meta);

    // 0.5% de 10.000 = 50
    expect(res.padraoBase).toBe(10000);
    expect(res.padraoValor).toBe(50);
    expect(res.formulaDesc).toContain('0,5% s/ Meta (Não Bateu)');
  });

  it('calcula o Bônus de Meta Padrão quando NÃO BATEU a meta sobre o FATURAMENTO', () => {
    const faturamento = 8000;
    const meta = 10000;
    const bateuMeta = false;

    const res = avaliarBonusMeta(faturamento, bateuMeta, {
      bonusMetaPercentual: 2.0,
      bonusMetaPercentualNaoBateuMeta: 0.5, // 0.5%
      bonusMetaBaseCalculoNaoBateu: 'faturamento',
    }, meta);

    // 0.5% de 8.000 = 40
    expect(res.padraoBase).toBe(8000);
    expect(res.padraoValor).toBe(40);
    expect(res.formulaDesc).toContain('0,5% s/ Fat (Não Bateu)');
  });
});
