import { describe, it, expect, beforeEach } from 'vitest';
import {
  obterFaturamentoDiarioUnidadesMes,
  salvarFaturamentoDiarioUnidadesMes,
  removerFaturamentoDiarioDia,
  limparFaturamentoDiarioMes,
  type FaturamentoDiarioUnidadeItem,
} from './faturamentoUnidadesService';

describe('faturamentoUnidadesService - Faturamento Diário', () => {
  beforeEach(async () => {
    localStorage.clear();
    await limparFaturamentoDiarioMes(2026, 8);
  });

  it('salva e recupera lançamentos diários para um determinado mês', async () => {
    const itensDia1: FaturamentoDiarioUnidadeItem[] = [
      {
        id: 'fatdia_2026-08-01_matriz',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Matriz',
        valorTotal: 1500,
        valorPix: 800,
        valorDinheiro: 700,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
      {
        id: 'fatdia_2026-08-01_patos',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Patos',
        valorTotal: 900,
        valorPix: 500,
        valorDinheiro: 400,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
    ];

    await salvarFaturamentoDiarioUnidadesMes(2026, 8, itensDia1, 'dia01.xlsx');

    const res = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(res).not.toBeNull();
    expect(res?.itens.length).toBe(2);
    expect(res?.itens[0].valorTotal).toBe(1500);

    // Salva dia 2 e garante que o dia 1 não seja perdido (mesclagem cumulativa)
    const itensDia2: FaturamentoDiarioUnidadeItem[] = [
      {
        id: 'fatdia_2026-08-02_matriz',
        ano: 2026,
        mes: 8,
        dia: 2,
        data: '2026-08-02',
        unidadeNome: 'Matriz',
        valorTotal: 2000,
        valorPix: 1500,
        valorDinheiro: 500,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
    ];

    await salvarFaturamentoDiarioUnidadesMes(2026, 8, itensDia2, 'dia02.xlsx');

    const resMesclado = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(resMesclado?.itens.length).toBe(3); // 2 do dia 1 + 1 do dia 2

    // Remove apenas o dia 2 da Matriz
    await removerFaturamentoDiarioDia(2026, 8, 2, 'Matriz');

    const resAposRemover = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(resAposRemover?.itens.length).toBe(2);
    expect(resAposRemover?.itens.some((it) => it.dia === 2)).toBe(false);

    // Limpa todos os lançamentos diários do mês
    await limparFaturamentoDiarioMes(2026, 8);
    const resVazio = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(resVazio).toBeNull();
  });

  it('suporta faturamento diário com divisões distintas para a mesma unidade', async () => {
    const itensComDivisao: FaturamentoDiarioUnidadeItem[] = [
      {
        id: 'fatdia_2026-08-01_serra_negra_div1',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-1',
        divisaoNome: 'Geral',
        divisaoIndex: 1,
        valorTotal: 1800,
        valorPix: 1000,
        valorDinheiro: 800,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
      {
        id: 'fatdia_2026-08-01_serra_negra_div2',
        ano: 2026,
        mes: 8,
        dia: 1,
        data: '2026-08-01',
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-2',
        divisaoNome: 'Atendente Leticia',
        divisaoIndex: 2,
        valorTotal: 450,
        valorPix: 450,
        valorDinheiro: 0,
        valorDebito: 0,
        valorCredito: 0,
        valorOutros: 0,
      },
    ];

    await salvarFaturamentoDiarioUnidadesMes(2026, 8, itensComDivisao, 'dia01_serra_negra.xlsx');

    const res = await obterFaturamentoDiarioUnidadesMes(2026, 8);
    expect(res).not.toBeNull();
    expect(res?.itens.length).toBe(2);

    const div1 = res?.itens.find((it) => it.divisaoId === 'div-1');
    const div2 = res?.itens.find((it) => it.divisaoId === 'div-2');

    expect(div1).toBeDefined();
    expect(div1?.valorTotal).toBe(1800);
    expect(div1?.divisaoNome).toBe('Geral');

    expect(div2).toBeDefined();
    expect(div2?.valorTotal).toBe(450);
    expect(div2?.divisaoNome).toBe('Atendente Leticia');
  });
});

