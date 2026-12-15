import { describe, it, expect } from 'vitest';
import { dataPagamentoPertenceAoMesUnidade } from './competenciaPagamento';
import { calcularPagamentosPrefeiturasPorUnidadeMes } from './prefeiturasFaturamentoApi';
import { calcularPagamentosOngsPorUnidadeMes } from './ongsFaturamentoApi';
import { calcularPagamentosPlanosSaudePorUnidadeMes } from './planosSaudeFaturamentoApi';

describe('competenciaPagamento - Regra exclusiva da Matriz (até dia 15 do mês seguinte)', () => {
  it('para a Matriz, pagamento em 14/12 pertence a novembro e não a dezembro', () => {
    expect(dataPagamentoPertenceAoMesUnidade('2026-12-14', 2026, 11, 'Matriz')).toBe(true);
    expect(dataPagamentoPertenceAoMesUnidade('2026-12-14', 2026, 12, 'Matriz')).toBe(false);
  });

  it('para a Matriz, pagamento em 15/12 pertence a novembro e pagamento em 16/12 pertence a dezembro', () => {
    expect(dataPagamentoPertenceAoMesUnidade('2026-12-15', 2026, 11, 'Matriz')).toBe(true);
    expect(dataPagamentoPertenceAoMesUnidade('2026-12-16', 2026, 11, 'Matriz')).toBe(false);
    expect(dataPagamentoPertenceAoMesUnidade('2026-12-16', 2026, 12, 'Matriz')).toBe(true);
  });

  it('para a Matriz, virada de ano (14/01/2027) pertence a dezembro/2026', () => {
    expect(dataPagamentoPertenceAoMesUnidade('2027-01-14', 2026, 12, 'Matriz')).toBe(true);
    expect(dataPagamentoPertenceAoMesUnidade('2027-01-15', 2026, 12, 'Matriz')).toBe(true);
    expect(dataPagamentoPertenceAoMesUnidade('2027-01-16', 2026, 12, 'Matriz')).toBe(false);
  });

  it('para filiais (não-Matriz), pagamento em 14/12 pertence exclusivamente a dezembro', () => {
    expect(dataPagamentoPertenceAoMesUnidade('2026-12-14', 2026, 11, 'Filial Centro')).toBe(false);
    expect(dataPagamentoPertenceAoMesUnidade('2026-12-14', 2026, 12, 'Filial Centro')).toBe(true);
  });

  it('aplica a regra da Matriz em calcularPagamentosPlanosSaudePorUnidadeMes', () => {
    const faturamentos = [
      {
        id: '1',
        planoSaude: 'Unimed',
        periodoInicial: '2026-11-01',
        periodoFinal: '2026-11-30',
        numeroNotaFiscal: '100',
        dataEmissao: '2026-12-01',
        valorFaturamento: 2000,
        acrescimosOuParcelas: 0,
        valorTotal: 2000,
        valorPago: 2000,
        valorPendente: 0,
        vencimento: '2026-12-15',
        dataPagamento: '2026-12-14',
        status: 'PAGO' as const,
        formaPagamento: 'PIX',
        fonteFinanceira: 'SICREDI',
      },
    ];
    const vinculos = { Unimed: 'Matriz' };

    const nov = calcularPagamentosPlanosSaudePorUnidadeMes('Matriz', 2026, 11, faturamentos, vinculos);
    const dez = calcularPagamentosPlanosSaudePorUnidadeMes('Matriz', 2026, 12, faturamentos, vinculos);

    expect(nov.totalPago).toBe(2000);
    expect(dez.totalPago).toBe(0);
  });

  it('respeita item.unidadeNome quando preenchido no lançamento, não misturando filiais com a Matriz', () => {
    const faturamentos = [
      {
        id: '1',
        planoSaude: 'PASC',
        unidadeNome: 'Matriz',
        periodoInicial: '2026-09-01',
        periodoFinal: '2026-09-30',
        numeroNotaFiscal: '101',
        dataEmissao: '2026-10-01',
        valorFaturamento: 5384.6,
        acrescimosOuParcelas: 0,
        valorTotal: 5384.6,
        valorPago: 5384.6,
        valorPendente: 0,
        vencimento: '2026-10-30',
        dataPagamento: '2026-11-25',
        status: 'PAGO' as const,
        formaPagamento: 'TRANSFERÊNCIA',
        fonteFinanceira: 'INTER',
      },
      {
        id: '2',
        planoSaude: 'PASC',
        unidadeNome: 'Filial Sul',
        periodoInicial: '2026-09-01',
        periodoFinal: '2026-09-30',
        numeroNotaFiscal: '102',
        dataEmissao: '2026-10-01',
        valorFaturamento: 32042.45,
        acrescimosOuParcelas: 0,
        valorTotal: 32042.45,
        valorPago: 32042.45,
        valorPendente: 0,
        vencimento: '2026-10-30',
        dataPagamento: '2026-11-25',
        status: 'PAGO' as const,
        formaPagamento: 'TRANSFERÊNCIA',
        fonteFinanceira: 'INTER',
      },
    ];
    const vinculos = { PASC: 'Matriz' };

    const novMatriz = calcularPagamentosPlanosSaudePorUnidadeMes('Matriz', 2026, 11, faturamentos, vinculos);
    expect(novMatriz.totalPago).toBe(5384.6);
    expect(novMatriz.planosDetalhados).toHaveLength(1);
  });

  it('aplica a regra da Matriz em calcularPagamentosPrefeiturasPorUnidadeMes e calcularPagamentosOngsPorUnidadeMes', () => {
    const prefFats = [
      {
        id: 'p1',
        prefeitura: 'Prefeitura A',
        periodoInicial: '2026-11-01',
        periodoFinal: '2026-11-30',
        numeroNotaFiscal: '200',
        dataEmissao: '2026-12-01',
        valorFaturamento: 1500,
        acrescimosOuParcelas: 0,
        valorTotal: 1500,
        valorPago: 1500,
        valorPendente: 0,
        vencimento: '2026-12-15',
        dataPagamento: '2026-12-14',
        status: 'PAGO' as const,
        formaPagamento: 'PIX',
        fonteFinanceira: 'SICREDI',
      },
    ];
    const ongFats = [
      {
        id: 'o1',
        ong: 'Hospital Parceiro X',
        periodoInicial: '2026-11-01',
        periodoFinal: '2026-11-30',
        numeroNotaFiscal: '300',
        dataEmissao: '2026-12-01',
        valorFaturamento: 3000,
        acrescimosOuParcelas: 0,
        valorTotal: 3000,
        valorPago: 3000,
        valorPendente: 0,
        vencimento: '2026-12-15',
        dataPagamento: '2026-12-15',
        status: 'PAGO' as const,
        formaPagamento: 'PIX',
        fonteFinanceira: 'SICREDI',
      },
    ];

    const resPrefNov = calcularPagamentosPrefeiturasPorUnidadeMes('Matriz', 2026, 11, prefFats, { 'Prefeitura A': 'Matriz' });
    const resOngNov = calcularPagamentosOngsPorUnidadeMes('Matriz', 2026, 11, ongFats, { 'Hospital Parceiro X': 'Matriz' });

    expect(resPrefNov.totalPago).toBe(1500);
    expect(resOngNov.totalPago).toBe(3000);
  });
});
