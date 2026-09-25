import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  calcularComissaoUnidade,
  obterChaveComissao,
  obterRegrasComissaoMes,
  salvarRegrasComissaoMes,
  REGRA_COMISSAO_PADRAO,
} from './comissoesService';

describe('comissoesService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('calcula comissão quando a meta é batida e o bônus supera o porto seguro', () => {
    // Faturamento = 50.000, Meta = 40.000 (batida), Bônus Meta = 2% (1.000), Bônus Faturamento = 500
    // Porto Seguro = 800, Ajuda de Custo = 300
    // Base Variável = 1.000 + 500 = 1.500 > Porto Seguro (800) -> Base = 1.500
    // Total = 1.500 + 300 = 1.800
    const res = calcularComissaoUnidade(50000, 40000, true, {
      portoSeguro: 800,
      ajudaCusto: 300,
      bonusMetaPercentual: 2,
      bonusFaturamentoValor: 500,
    });

    expect(res.bonusMeta).toBe(1000);
    expect(res.bonusFaturamento).toBe(500);
    expect(res.foiPortoSeguro).toBe(false);
    expect(res.ajudaCusto).toBe(300);
    expect(res.totalCalculado).toBe(1800);
    expect(res.totalRecebido).toBe(1800);
  });

  it('aciona o Porto Seguro quando a meta é batida mas o bônus variável é inferior ao piso', () => {
    // Faturamento = 10.000, Meta = 8.000 (batida), Bônus Meta = 1% (100), Bônus Faturamento = 0
    // Porto Seguro = 1.200, Ajuda Custo = 200
    // Base Variável = 100 < Porto Seguro (1.200) -> Base = 1.200
    // Total = 1.200 + 200 = 1.400
    const res = calcularComissaoUnidade(10000, 8000, true, {
      portoSeguro: 1200,
      ajudaCusto: 200,
      bonusMetaPercentual: 1,
      bonusFaturamentoValor: 0,
    });

    expect(res.bonusMeta).toBe(100);
    expect(res.foiPortoSeguro).toBe(true);
    expect(res.totalCalculado).toBe(1400);
    expect(res.totalRecebido).toBe(1400);
  });

  it('quando a meta não é batida, garante o Porto Seguro + Ajuda de Custo sem bônus', () => {
    // Faturamento = 30.000, Meta = 40.000 (não batida)
    // Porto Seguro = 1.000, Ajuda Custo = 250
    // Total = 1.000 + 250 = 1.250
    const res = calcularComissaoUnidade(30000, 40000, false, {
      portoSeguro: 1000,
      ajudaCusto: 250,
      bonusMetaPercentual: 2,
      bonusFaturamentoValor: 500,
    });

    expect(res.bonusMeta).toBe(0);
    expect(res.bonusFaturamento).toBe(0);
    expect(res.totalCalculado).toBe(1250);
    expect(res.totalRecebido).toBe(1250);
  });

  it('respeita valor de ajuste manual informado pelo gestor', () => {
    const res = calcularComissaoUnidade(50000, 40000, true, {
      portoSeguro: 1000,
      ajudaCusto: 0,
      bonusMetaPercentual: 1,
      valorAjusteManual: 2500,
    });

    expect(res.totalCalculado).toBe(1000); // 500 bônus < 1000 porto seguro
    expect(res.totalRecebido).toBe(2500); // ajuste manual prevalece
  });

  it('salva e recupera regras de comissões por mês no localStorage com fallback', async () => {
    const regrasExemplo = {
      [obterChaveComissao('Serra Negra', 'div-1')]: {
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-1',
        divisaoNome: 'Geral',
        portoSeguro: 1500,
        ajudaCusto: 400,
        bonusMetaPercentual: 2.5,
        bonusFaturamentoValor: 300,
      },
      [obterChaveComissao('Serra Negra', 'div-2')]: {
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-2',
        divisaoNome: 'Atendente Letícia',
        portoSeguro: 1200,
        ajudaCusto: 0,
        bonusMetaPercentual: 3.0,
        bonusFaturamentoValor: 200,
      },
    };

    await salvarRegrasComissaoMes(2026, 8, regrasExemplo);
    const carregado = await obterRegrasComissaoMes(2026, 8);

    expect(carregado[obterChaveComissao('Serra Negra', 'div-1')].portoSeguro).toBe(1500);
    expect(carregado[obterChaveComissao('Serra Negra', 'div-2')].bonusMetaPercentual).toBe(3.0);
  });
});
