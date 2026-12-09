import { describe, it, expect } from 'vitest';
import {
  calcularResumoMensalColetas,
  gerarResumoMensalColetasPdf,
  montarNomeArquivoResumoMensalPdf,
} from './agendaColetasMensalPdf';
import type { AgendamentoColetaDomiciliar } from '../types/agendaColeta';

const criarAgendamentoMock = (
  overrides: Partial<AgendamentoColetaDomiciliar> = {}
): AgendamentoColetaDomiciliar => ({
  id: 'ag_1',
  protocolo: 'CD-20261209-407',
  data: '2026-12-09',
  horario: '07:00',
  horarioFim: '07:30',
  tipoColeta: 'domiciliar',
  categoria: 'coleta_domiciliar',
  paciente: {
    nome: 'Helena da Costa Rodrigues',
    celular: '83 9804-9010',
  },
  endereco: {
    logradouro: 'Rua Edileuza Lopes de Lima',
    numero: '423',
    bairro: 'Jardim Europa',
    cidade: 'Patos',
    pontoReferencia: 'Colégio Milenium',
  },
  exames: [{ nome: 'Hemograma Completo', preco: 201 }],
  jejumObrigatorio: true,
  valorTaxaDeslocamento: 0,
  valorTotalExames: 201,
  valorTotal: 201,
  coletadorResponsavel: {
    id: 'col_angelica',
    nome: 'Angelica',
    celular: '83 99999-0001',
    cargo: 'Técnico de Lab / Aux. Laboratório',
  },
  status: 'realizado',
  criadoPor: 'Mariana Recepção',
  criadoEm: '2026-12-08T10:00:00Z',
  atualizadoEm: '2026-12-09T08:00:00Z',
  ...overrides,
});

describe('agendaColetasMensalPdf', () => {
  it('consolida corretamente totais, valores e coletadores apenas do mês selecionado', () => {
    const lista: AgendamentoColetaDomiciliar[] = [
      criarAgendamentoMock({
        id: 'ag_1',
        data: '2026-12-09',
        horario: '09:00',
        status: 'realizado',
        valorTotal: 200,
      }),
      criarAgendamentoMock({
        id: 'ag_2',
        data: '2026-12-07',
        horario: '07:30',
        status: 'agendado',
        valorTotal: 150,
        coletadorResponsavel: {
          id: 'col_wellyson',
          nome: 'Wellyson',
          celular: '83 99999-0002',
        },
      }),
      criarAgendamentoMock({
        id: 'ag_3',
        data: '2026-12-09',
        horario: '08:00',
        status: 'cancelado',
        valorTotal: 300,
      }),
      // Outro mês — não pode entrar no resumo de Dezembro/2026
      criarAgendamentoMock({
        id: 'ag_outro_mes',
        data: '2026-11-28',
        horario: '07:00',
        status: 'realizado',
        valorTotal: 500,
      }),
    ];

    const resumo = calcularResumoMensalColetas({
      ano: 2026,
      mes: 12,
      agendamentos: lista,
    });

    expect(resumo.mesAnoRotulo).toBe('Dezembro de 2026');
    expect(resumo.totalRegistros).toBe(3);
    expect(resumo.totalAtivas).toBe(2);
    expect(resumo.totalRealizadas).toBe(1);
    expect(resumo.totalPendentes).toBe(1);
    expect(resumo.totalCanceladas).toBe(1);
    expect(resumo.diasComColeta).toBe(2);
    expect(resumo.valorTotalAtivas).toBe(350);
    expect(resumo.valorTotalRealizadas).toBe(200);
    // Ordenação cronológica: 07/12 antes de 09/12 08:00 antes de 09/12 09:00
    expect(resumo.agendamentosMes.map((a) => a.id)).toEqual(['ag_2', 'ag_3', 'ag_1']);
    expect(resumo.porColetador).toHaveLength(2);
  });

  it('respeita filtro de coletador e categoria no cálculo do resumo mensal', () => {
    const lista: AgendamentoColetaDomiciliar[] = [
      criarAgendamentoMock({
        id: 'ag_1',
        categoria: 'coleta_domiciliar',
        coletadorResponsavel: { id: 'col_angelica', nome: 'Angelica', celular: '' },
      }),
      criarAgendamentoMock({
        id: 'ag_2',
        categoria: 'citologia',
        coletadorResponsavel: { id: 'col_wellyson', nome: 'Wellyson', celular: '' },
      }),
    ];

    const resumoColetador = calcularResumoMensalColetas({
      ano: 2026,
      mes: 12,
      agendamentos: lista,
      coletadorFiltroId: 'col_wellyson',
    });
    expect(resumoColetador.totalAtivas).toBe(1);
    expect(resumoColetador.agendamentosMes[0].id).toBe('ag_2');

    const resumoCategoria = calcularResumoMensalColetas({
      ano: 2026,
      mes: 12,
      agendamentos: lista,
      categoriaFiltro: 'coleta_domiciliar',
    });
    expect(resumoCategoria.totalAtivas).toBe(1);
    expect(resumoCategoria.agendamentosMes[0].id).toBe('ag_1');
  });

  it('gera PDF válido em A4 paisagem e realiza quebra automática de página para muitas coletas', () => {
    const muitasColetas = Array.from({ length: 28 }, (_, i) =>
      criarAgendamentoMock({
        id: `ag_${i + 1}`,
        protocolo: `CD-202612${String((i % 28) + 1).padStart(2, '0')}-${100 + i}`,
        data: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
        horario: i % 2 === 0 ? '07:00' : '08:30',
        horarioFim: i % 2 === 0 ? '07:30' : '09:00',
        paciente: { nome: `Paciente Teste ${i + 1}`, celular: '83 99999-0000' },
        status: i % 5 === 0 ? 'cancelado' : i % 2 === 0 ? 'realizado' : 'agendado',
        valorTotal: 120 + i,
      })
    );

    const doc = gerarResumoMensalColetasPdf({
      ano: 2026,
      mes: 12,
      agendamentos: muitasColetas,
      nomeLaboratorio: 'Laboratório NFerreira',
      emitidoPor: 'Mariana Souza',
    });

    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    const pdfData = doc.output('arraybuffer');
    expect(pdfData.byteLength).toBeGreaterThan(2000);
  });

  it('monta o nome do arquivo PDF corretamente com e sem coletador', () => {
    expect(montarNomeArquivoResumoMensalPdf(2026, 12)).toBe('resumo-coletas-2026-12.pdf');
    expect(montarNomeArquivoResumoMensalPdf(2026, 5, 'Angélica Silva')).toBe(
      'resumo-coletas-2026-05-angelica-silva.pdf'
    );
  });
});
