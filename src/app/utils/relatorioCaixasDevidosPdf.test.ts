import { describe, expect, it, vi } from 'vitest';
import {
  gerarRelatorioCaixasDevidosPdf,
  imprimirRelatorioCaixasDevidosPdf,
  formatarCompetenciaRotulo,
  formatarMoedaPdf,
  formatarDataIsoPdf,
  obterDiaSemanaAbrevPdf,
} from './relatorioCaixasDevidosPdf';
import { ResumoCaixasUnidade } from '../services/conciliacaoCaixaFaturamentoService';

describe('relatorioCaixasDevidosPdf', () => {
  const mockUnidades: ResumoCaixasUnidade[] = [
    {
      unidadeNome: 'Petrolina',
      unidadeCanonico: 'PETROLINA',
      totalDiasFaturados: 5,
      totalCaixasEnviados: 2,
      totalCaixasDevendo: 3,
      totalCaixasNoPrazo: 0,
      valorTotalFaturadoSemCaixa: 4500,
      valorTotalDinheiroSemCaixa: 1200,
      maiorAtrasoDias: 4,
      statusGeral: 'critico',
      diasDevidos: [
        {
          dataFaturamento: '2026-10-14',
          unidadeNome: 'Petrolina',
          unidadeCanonico: 'PETROLINA',
          valorFaturadoTotal: 1500,
          valorDinheiro: 400,
          valorPix: 600,
          valorDebito: 300,
          valorCredito: 200,
          valorOutros: 0,
          dataLimiteEnvio: '2026-10-15',
          diasEmAtraso: 4,
          status: 'em_atraso',
        },
        {
          dataFaturamento: '2026-10-15',
          unidadeNome: 'Petrolina',
          unidadeCanonico: 'PETROLINA',
          valorFaturadoTotal: 2000,
          valorDinheiro: 500,
          valorPix: 1000,
          valorDebito: 300,
          valorCredito: 200,
          valorOutros: 0,
          dataLimiteEnvio: '2026-10-16',
          diasEmAtraso: 3,
          status: 'em_atraso',
        },
      ],
      todosOsDias: [],
    },
    {
      unidadeNome: 'Juazeiro',
      unidadeCanonico: 'JUAZEIRO',
      totalDiasFaturados: 8,
      totalCaixasEnviados: 8,
      totalCaixasDevendo: 0,
      totalCaixasNoPrazo: 0,
      valorTotalFaturadoSemCaixa: 0,
      valorTotalDinheiroSemCaixa: 0,
      maiorAtrasoDias: 0,
      statusGeral: 'em_dia',
      diasDevidos: [],
      todosOsDias: [],
    },
  ];

  it('formata rótulos e valores auxiliares corretamente', () => {
    expect(formatarCompetenciaRotulo('2026-10')).toBe('Outubro de 2026');
    expect(formatarDataIsoPdf('2026-10-14')).toBe('14/10/2026');
    expect(formatarMoedaPdf(1500)).toContain('1.500,00');
    expect(obterDiaSemanaAbrevPdf('2026-10-14')).toBe('Qua');
  });

  it('gera documento jsPDF com 1 unidade selecionada', () => {
    const doc = gerarRelatorioCaixasDevidosPdf({
      competencia: '2026-10',
      unidadeSelecionada: 'Petrolina',
      unidades: mockUnidades,
      apenasCaixasDevidos: true,
      incluirAssinatura: true,
    });

    expect(doc).toBeDefined();
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it('gera documento jsPDF para todas as unidades com pendência', () => {
    const doc = gerarRelatorioCaixasDevidosPdf({
      competencia: '2026-10',
      unidadeSelecionada: 'todas_pendentes',
      unidades: mockUnidades,
      apenasCaixasDevidos: true,
      incluirAssinatura: false,
    });

    expect(doc).toBeDefined();
    // Apenas Petrolina deve ser gerada, pois Juazeiro tem 0 caixas devendo
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('executa a impressão direta via imprimirRelatorioCaixasDevidosPdf acionando window.print', () => {
    const printSpy = vi.fn();
    window.print = printSpy;

    const ok = imprimirRelatorioCaixasDevidosPdf({
      competencia: '2026-10',
      unidadeSelecionada: 'Petrolina',
      unidades: mockUnidades,
      apenasCaixasDevidos: true,
      incluirAssinatura: true,
    });

    expect(ok).toBe(true);
    expect(printSpy).toHaveBeenCalled();
  });
});
