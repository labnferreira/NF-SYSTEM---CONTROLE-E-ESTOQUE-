import { describe, it, expect } from 'vitest';
import {
  calcularComissaoUnidade,
  obterRegrasComissaoUnidadesMes,
  salvarRegraComissaoUnidade,
  removerRegraComissaoUnidade,
} from './comissaoUnidadesService';

describe('comissaoUnidadesService', () => {
  it('aplica regra padrão de porto seguro R$ 2.500 quando meta não é batida', () => {
    const res = calcularComissaoUnidade(
      'Serra Negra',
      'div-1',
      'Matriz',
      10000,
      8000,
      false
    );

    expect(res.metaBatida).toBe(false);
    expect(res.portoSeguroAtivo).toBe(true);
    expect(res.portoSeguroValor).toBe(2500);
    expect(res.bonusMetaValor).toBe(0);
    expect(res.valorFinal).toBe(2500);
  });

  it('aplica regra de 1% de bônus sobre faturamento quando meta é batida', () => {
    const res = calcularComissaoUnidade(
      'Serra Negra',
      'div-1',
      'Matriz',
      10000,
      12000,
      true
    );

    expect(res.metaBatida).toBe(true);
    expect(res.portoSeguroAtivo).toBe(false);
    expect(res.bonusMetaValor).toBe(120); // 1% de 12000
    expect(res.valorFinal).toBe(120);
  });

  it('permite customizar regra específica com ajuda de custo e bônus fixo', () => {
    const res = calcularComissaoUnidade(
      'Serra Negra',
      'div-2',
      'Atendente Leticia',
      7432.58,
      8000,
      true,
      {
        unidadeNome: 'Serra Negra',
        divisaoId: 'div-2',
        bonusMetaPercentual: 1.5,
        ajudaCustoValor: 300,
        bonusFaturamentoValor: 150,
      }
    );

    expect(res.metaBatida).toBe(true);
    expect(res.bonusMetaValor).toBe(120); // 1.5% de 8000 = 120
    expect(res.ajudaCustoValor).toBe(300);
    expect(res.bonusFaturamentoValor).toBe(150);
    expect(res.valorFinal).toBe(120 + 300 + 150); // 570
  });

  it('persiste e recupera regras customizadas no localStorage com mock', async () => {
    const ano = 2026;
    const mes = 9;

    await salvarRegraComissaoUnidade(ano, mes, {
      unidadeNome: 'Serra Negra',
      divisaoId: 'div-2',
      portoSeguroValor: 2000,
      bonusMetaPercentual: 2.0,
      ajudaCustoValor: 500,
    });

    const regras = await obterRegrasComissaoUnidadesMes(ano, mes);
    const regraEncontrada = regras.find(
      (r) => r.unidadeNome === 'Serra Negra' && r.divisaoId === 'div-2'
    );

    expect(regraEncontrada).toBeDefined();
    expect(regraEncontrada?.portoSeguroValor).toBe(2000);
    expect(regraEncontrada?.bonusMetaPercentual).toBe(2.0);
    expect(regraEncontrada?.ajudaCustoValor).toBe(500);

    // Remove regra
    await removerRegraComissaoUnidade(ano, mes, 'Serra Negra', 'div-2');
    const regrasAposRemover = await obterRegrasComissaoUnidadesMes(ano, mes);
    expect(
      regrasAposRemover.find(
        (r) => r.unidadeNome === 'Serra Negra' && r.divisaoId === 'div-2'
      )
    ).toBeUndefined();
  });
});
