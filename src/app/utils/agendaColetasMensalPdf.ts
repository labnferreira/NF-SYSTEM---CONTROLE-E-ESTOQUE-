import { jsPDF } from 'jspdf';
import { LAB_INFO } from '../data/labInfo';
import { getSession } from './session';
import { isMesmoColetador } from '../services/agendaColetaService';
import type {
  AgendamentoColetaDomiciliar,
  CategoriaAgendamento,
  ColetadorResponsavel,
  StatusAgendamentoColeta,
} from '../types/agendaColeta';

export interface ResumoMensalColetasOptions {
  ano: number;
  mes: number; // 1-12
  agendamentos: AgendamentoColetaDomiciliar[];
  coletadores?: ColetadorResponsavel[];
  coletadorFiltroId?: string;
  categoriaFiltro?: 'todos' | CategoriaAgendamento;
  nomeLaboratorio?: string;
  emitidoPor?: string;
}

export interface ResumoColetadorMensal {
  nome: string;
  totalAtivas: number;
  realizadas: number;
  pendentes: number;
  canceladas: number;
  valorTotalAtivas: number;
}

export interface DadosResumoMensalColetas {
  ano: number;
  mes: number;
  mesAnoRotulo: string;
  prefixoAnoMes: string;
  agendamentosMes: AgendamentoColetaDomiciliar[];
  totalRegistros: number;
  totalAtivas: number;
  totalRealizadas: number;
  totalPendentes: number;
  totalCanceladas: number;
  diasComColeta: number;
  valorTotalAtivas: number;
  valorTotalRealizadas: number;
  porColetador: ResumoColetadorMensal[];
}

export const NOMES_MESES_PDF = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

const ROTULO_STATUS: Record<StatusAgendamentoColeta, string> = {
  agendado: 'Agendado',
  confirmado: 'Confirmado',
  em_deslocamento: 'Em Rota',
  realizado: 'Realizado',
  cancelado: 'Cancelado',
};

const COR_STATUS: Record<StatusAgendamentoColeta, { bg: [number, number, number]; text: [number, number, number] }> = {
  agendado: { bg: [239, 246, 255], text: [29, 78, 216] },
  confirmado: { bg: [236, 253, 245], text: [6, 95, 70] },
  em_deslocamento: { bg: [255, 251, 235], text: [146, 64, 14] },
  realizado: { bg: [243, 232, 255], text: [107, 33, 168] },
  cancelado: { bg: [241, 245, 249], text: [71, 85, 105] },
};

export const formatarMoedaAgendaPdf = (valor: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);

export const formatarDataBrPdf = (iso: string): string => {
  if (!iso) return '—';
  const partes = String(iso).slice(0, 10).split('-');
  if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
  return iso;
};

export const obterRotuloCategoriaAgenda = (categoria?: CategoriaAgendamento | 'todos'): string => {
  if (categoria === 'citologia') return 'Citologia';
  if (categoria === 'eletrocardiograma') return 'ECG';
  if (categoria === 'coleta_domiciliar') return 'Coleta Domiciliar';
  return 'Todas as Modalidades';
};

export const obterRotuloCategoriaCurto = (categoria?: CategoriaAgendamento): string => {
  if (categoria === 'citologia') return 'Citologia';
  if (categoria === 'eletrocardiograma') return 'ECG';
  return 'Coleta Domiciliar';
};

const formatarLocalAgendamento = (ag: AgendamentoColetaDomiciliar): string => {
  if (ag.categoria === 'citologia' || ag.categoria === 'eletrocardiograma') {
    return 'Atendimento Presencial — Laboratório Matriz';
  }
  const end = ag.endereco || ({} as AgendamentoColetaDomiciliar['endereco']);
  const logradouro = String(end.logradouro || '').trim();
  const numero = String(end.numero || '').trim();
  const bairro = String(end.bairro || '').trim();
  const cidade = String(end.cidade || '').trim();
  const ref = String(end.pontoReferencia || '').trim();

  const principal = [
    logradouro,
    numero && numero.toUpperCase() !== 'S/N' ? `nº ${numero}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const localidade = [bairro, cidade].filter(Boolean).join(' - ');
  const base = [principal, localidade].filter(Boolean).join(' • ') || 'Endereço não informado';
  return ref ? `${base} (Ref: ${ref})` : base;
};

/**
 * Consolida todos os agendamentos de um mês específico, respeitando os filtros opcionais de coletador e categoria.
 */
export const calcularResumoMensalColetas = (
  options: Pick<
    ResumoMensalColetasOptions,
    'ano' | 'mes' | 'agendamentos' | 'coletadorFiltroId' | 'categoriaFiltro'
  >
): DadosResumoMensalColetas => {
  const { ano, mes, agendamentos, coletadorFiltroId = '', categoriaFiltro = 'todos' } = options;
  const prefixoAnoMes = `${ano}-${String(mes).padStart(2, '0')}`;
  const nomeMes = NOMES_MESES_PDF[mes - 1] || `Mês ${mes}`;
  const mesAnoRotulo = `${nomeMes} de ${ano}`;

  const listaSegura = Array.isArray(agendamentos) ? agendamentos : [];

  const agendamentosMes = listaSegura
    .filter((ag) => {
      if (!ag || !ag.data || !ag.data.startsWith(prefixoAnoMes)) return false;
      if (categoriaFiltro && categoriaFiltro !== 'todos') {
        if ((ag.categoria || 'coleta_domiciliar') !== categoriaFiltro) return false;
      }
      if (coletadorFiltroId && !isMesmoColetador(ag.coletadorResponsavel, coletadorFiltroId)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const cmpData = String(a.data || '').localeCompare(String(b.data || ''));
      if (cmpData !== 0) return cmpData;
      const cmpHora = String(a.horario || '').localeCompare(String(b.horario || ''));
      if (cmpHora !== 0) return cmpHora;
      return String(a.paciente?.nome || '').localeCompare(String(b.paciente?.nome || ''), 'pt-BR');
    });

  let totalAtivas = 0;
  let totalRealizadas = 0;
  let totalPendentes = 0;
  let totalCanceladas = 0;
  let valorTotalAtivas = 0;
  let valorTotalRealizadas = 0;
  const diasAtivos = new Set<string>();
  const mapaColetadores = new Map<string, ResumoColetadorMensal>();

  agendamentosMes.forEach((ag) => {
    const valor = Number(ag.valorTotal) || 0;
    const nomeCol = String(ag.coletadorResponsavel?.nome || 'Não atribuído').trim() || 'Não atribuído';
    const chaveCol = nomeCol.toLowerCase();

    if (!mapaColetadores.has(chaveCol)) {
      mapaColetadores.set(chaveCol, {
        nome: nomeCol,
        totalAtivas: 0,
        realizadas: 0,
        pendentes: 0,
        canceladas: 0,
        valorTotalAtivas: 0,
      });
    }
    const itemCol = mapaColetadores.get(chaveCol)!;

    if (ag.status === 'cancelado') {
      totalCanceladas += 1;
      itemCol.canceladas += 1;
      return;
    }

    totalAtivas += 1;
    valorTotalAtivas += valor;
    diasAtivos.add(ag.data);
    itemCol.totalAtivas += 1;
    itemCol.valorTotalAtivas += valor;

    if (ag.status === 'realizado') {
      totalRealizadas += 1;
      valorTotalRealizadas += valor;
      itemCol.realizadas += 1;
    } else {
      totalPendentes += 1;
      itemCol.pendentes += 1;
    }
  });

  const porColetador = Array.from(mapaColetadores.values()).sort((a, b) => {
    if (b.totalAtivas !== a.totalAtivas) return b.totalAtivas - a.totalAtivas;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  return {
    ano,
    mes,
    mesAnoRotulo,
    prefixoAnoMes,
    agendamentosMes,
    totalRegistros: agendamentosMes.length,
    totalAtivas,
    totalRealizadas,
    totalPendentes,
    totalCanceladas,
    diasComColeta: diasAtivos.size,
    valorTotalAtivas,
    valorTotalRealizadas,
    porColetador,
  };
};

/**
 * Gera o documento PDF (A4 Paisagem) com o resumo consolidado e a listagem completa de todas as coletas do mês.
 */
export const gerarResumoMensalColetasPdf = (options: ResumoMensalColetasOptions): jsPDF => {
  const {
    ano,
    mes,
    coletadores = [],
    coletadorFiltroId = '',
    categoriaFiltro = 'todos',
  } = options;

  const session = getSession();
  const nomeLaboratorio =
    String(options.nomeLaboratorio || session?.matrizNome || LAB_INFO.nome).trim() || LAB_INFO.nome;
  const emitidoPor =
    String(options.emitidoPor || session?.nome || session?.email || '').trim();

  const resumo = calcularResumoMensalColetas(options);

  const coletadorFiltradoObj = coletadorFiltroId
    ? coletadores.find((c) => isMesmoColetador(c, coletadorFiltroId))
    : undefined;
  const rotuloColetadorFiltro = coletadorFiltroId
    ? coletadorFiltradoObj?.nome ||
      resumo.agendamentosMes[0]?.coletadorResponsavel?.nome ||
      'Coletador Filtrado'
    : 'Todos os Coletadores';
  const rotuloModalidade = obterRotuloCategoriaAgenda(categoriaFiltro);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 273mm
  const limiteInferiorY = pageHeight - 15;

  const agora = new Date();
  const dataHoraEmissao = `${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  const desenharCabecalho = () => {
    doc.setFillColor(15, 23, 42); // slate-900
    doc.roundedRect(marginX, 10, contentWidth, 22, 2, 2, 'F');

    doc.setFillColor(41, 82, 243); // #2952F3
    doc.rect(marginX, 30, contentWidth, 2, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('RESUMO MENSAL DE COLETAS E AGENDAMENTOS', marginX + 6, 17);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `Período: ${resumo.mesAnoRotulo}  •  Modalidade: ${rotuloModalidade}  •  Coletador: ${rotuloColetadorFiltro}`,
      marginX + 6,
      23
    );

    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    doc.text(`${nomeLaboratorio} • Agenda Operacional (/app/agenda)`, marginX + 6, 28);

    doc.setTextColor(226, 232, 240);
    doc.setFontSize(7.5);
    doc.text(`Emissão: ${dataHoraEmissao}`, marginX + contentWidth - 6, 17, { align: 'right' });
    if (emitidoPor) {
      doc.text(`Emitido por: ${emitidoPor}`, marginX + contentWidth - 6, 23, { align: 'right' });
    }
    doc.text(
      `${resumo.totalAtivas} ativa${resumo.totalAtivas === 1 ? '' : 's'} • ${resumo.totalCanceladas} cancelada${resumo.totalCanceladas === 1 ? '' : 's'}`,
      marginX + contentWidth - 6,
      28,
      { align: 'right' }
    );
  };

  const desenharRodape = (numPagina: number, totalPaginas: number) => {
    const yRodape = pageHeight - 8;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, yRodape - 2.5, marginX + contentWidth, yRodape - 2.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${nomeLaboratorio} • Relatório mensal da agenda de coletas (${resumo.mesAnoRotulo})`,
      marginX,
      yRodape + 1
    );
    doc.text(`Página ${numPagina} de ${totalPaginas}`, marginX + contentWidth, yRodape + 1, {
      align: 'right',
    });
  };

  // Página 1
  desenharCabecalho();
  let y = 37;

  // 1. Cards de KPIs Consolidados (5 cards em linha)
  const kpis = [
    {
      rotulo: 'COLETAS ATIVAS',
      valor: String(resumo.totalAtivas),
      detalhe: `${resumo.diasComColeta} ${resumo.diasComColeta === 1 ? 'dia' : 'dias'} com agenda`,
      bg: [239, 246, 255] as [number, number, number],
      border: [191, 219, 254] as [number, number, number],
      accent: [29, 78, 216] as [number, number, number],
    },
    {
      rotulo: 'REALIZADAS',
      valor: String(resumo.totalRealizadas),
      detalhe:
        resumo.totalAtivas > 0
          ? `${Math.round((resumo.totalRealizadas / resumo.totalAtivas) * 100)}% das ativas`
          : '0% das ativas',
      bg: [243, 232, 255] as [number, number, number],
      border: [233, 213, 255] as [number, number, number],
      accent: [107, 33, 168] as [number, number, number],
    },
    {
      rotulo: 'PENDENTES / EM ROTA',
      valor: String(resumo.totalPendentes),
      detalhe: 'Agendadas / Confirmadas',
      bg: [255, 251, 235] as [number, number, number],
      border: [253, 230, 138] as [number, number, number],
      accent: [146, 64, 14] as [number, number, number],
    },
    {
      rotulo: 'CANCELADAS',
      valor: String(resumo.totalCanceladas),
      detalhe: `Total registros: ${resumo.totalRegistros}`,
      bg: [248, 250, 252] as [number, number, number],
      border: [203, 213, 225] as [number, number, number],
      accent: [71, 85, 105] as [number, number, number],
    },
    {
      rotulo: 'VALOR TOTAL (ATIVAS)',
      valor: formatarMoedaAgendaPdf(resumo.valorTotalAtivas),
      detalhe: `Realizadas: ${formatarMoedaAgendaPdf(resumo.valorTotalRealizadas)}`,
      bg: [236, 253, 245] as [number, number, number],
      border: [167, 243, 208] as [number, number, number],
      accent: [6, 95, 70] as [number, number, number],
    },
  ];

  const kpiGap = 3.5;
  const kpiWidth = (contentWidth - kpiGap * (kpis.length - 1)) / kpis.length;
  const kpiHeight = 18;

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiWidth + kpiGap);
    doc.setFillColor(...kpi.bg);
    doc.setDrawColor(...kpi.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, kpiWidth, kpiHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...kpi.accent);
    doc.text(kpi.rotulo, x + 3, y + 4.8);

    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.valor, x + 3, y + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.detalhe, x + 3, y + 15.8);
  });

  y += kpiHeight + 6;

  // 2. Resumo por Coletador / Responsável (quando houver agendamentos)
  if (resumo.porColetador.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('RESUMO POR COLETADOR(A) / RESPONSÁVEL', marginX, y);
    y += 2.5;

    const colResumoHeaders = [
      { label: 'Profissional', width: 98, align: 'left' as const },
      { label: 'Ativas', width: 30, align: 'center' as const },
      { label: 'Realizadas', width: 32, align: 'center' as const },
      { label: 'Pendentes', width: 32, align: 'center' as const },
      { label: 'Canceladas', width: 31, align: 'center' as const },
      { label: 'Valor (Ativas)', width: 50, align: 'right' as const },
    ];

    // Cabeçalho tabela coletadores
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentWidth, 6.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);

    let cx = marginX;
    colResumoHeaders.forEach((h) => {
      const tx = h.align === 'right' ? cx + h.width - 2.5 : h.align === 'center' ? cx + h.width / 2 : cx + 2.5;
      doc.text(h.label, tx, y + 4.3, { align: h.align });
      cx += h.width;
    });
    y += 6.5;

    resumo.porColetador.forEach((col, idx) => {
      if (y + 6 > limiteInferiorY) {
        doc.addPage();
        desenharCabecalho();
        y = 37;
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentWidth, 6, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, y + 6, marginX + contentWidth, y + 6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      const nomeTrunc = doc.splitTextToSize(col.nome, 93)[0] || col.nome;
      doc.text(nomeTrunc, marginX + 2.5, y + 4.1);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      let rx = marginX + 98;
      doc.text(String(col.totalAtivas), rx + 15, y + 4.1, { align: 'center' });
      rx += 30;
      doc.text(String(col.realizadas), rx + 16, y + 4.1, { align: 'center' });
      rx += 32;
      doc.text(String(col.pendentes), rx + 16, y + 4.1, { align: 'center' });
      rx += 32;
      doc.text(String(col.canceladas), rx + 15.5, y + 4.1, { align: 'center' });
      rx += 31;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(6, 95, 70);
      doc.text(formatarMoedaAgendaPdf(col.valorTotalAtivas), rx + 47.5, y + 4.1, { align: 'right' });

      y += 6;
    });

    y += 6;
  }

  // 3. Listagem Detalhada de Todas as Coletas do Mês
  if (y + 18 > limiteInferiorY) {
    doc.addPage();
    desenharCabecalho();
    y = 37;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`DETALHAMENTO DAS COLETAS DE ${resumo.mesAnoRotulo.toUpperCase()}`, marginX, y);
  y += 2.5;

  const colunas = [
    { label: 'Data / Hora', width: 24, align: 'left' as const },
    { label: 'Protocolo / Tipo', width: 28, align: 'left' as const },
    { label: 'Paciente / Contato', width: 46, align: 'left' as const },
    { label: 'Endereço / Local', width: 58, align: 'left' as const },
    { label: 'Coletador(a)', width: 30, align: 'left' as const },
    { label: 'Marcado por', width: 28, align: 'left' as const },
    { label: 'Exames', width: 16, align: 'center' as const },
    { label: 'Status', width: 22, align: 'center' as const },
    { label: 'Valor', width: 21, align: 'right' as const },
  ];

  const desenharCabecalhoTabela = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(255, 255, 255);

    let cx = marginX;
    colunas.forEach((col) => {
      const tx =
        col.align === 'right'
          ? cx + col.width - 2
          : col.align === 'center'
            ? cx + col.width / 2
            : cx + 2;
      doc.text(col.label, tx, y + 4.6, { align: col.align });
      cx += col.width;
    });
    y += 7;
  };

  desenharCabecalhoTabela();

  if (resumo.agendamentosMes.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentWidth, 12, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Nenhuma coleta encontrada para ${resumo.mesAnoRotulo} com os filtros selecionados.`,
      marginX + contentWidth / 2,
      y + 7.2,
      { align: 'center' }
    );
    y += 12;
  } else {
    resumo.agendamentosMes.forEach((ag, idx) => {
      const isCancelado = ag.status === 'cancelado';
      const dataStr = formatarDataBrPdf(ag.data);
      const horaStr = ag.horarioFim ? `${ag.horario}-${ag.horarioFim}` : ag.horario || '';
      const protocoloStr = String(ag.protocolo || '—');
      const tipoStr = obterRotuloCategoriaCurto(ag.categoria);
      const pacienteNome = String(ag.paciente?.nome || 'Paciente não informado');
      const pacienteCel = String(ag.paciente?.celular || '').trim();
      const localTexto = formatarLocalAgendamento(ag);
      const coletadorNome = String(ag.coletadorResponsavel?.nome || '—');
      const marcadoPor = String(ag.criadoPor || '—');
      const qtdExames = Array.isArray(ag.exames) ? ag.exames.length : 0;
      const examesStr = `${qtdExames} ${qtdExames === 1 ? 'ex.' : 'exs.'}`;
      const statusTexto = ROTULO_STATUS[ag.status] || String(ag.status || '');
      const valorTexto =
        Number(ag.valorTotal) > 0 ? formatarMoedaAgendaPdf(ag.valorTotal) : '—';

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);

      const linhasPaciente = doc.splitTextToSize(pacienteNome, colunas[2].width - 3).slice(0, 2);
      if (pacienteCel) linhasPaciente.push(pacienteCel);

      const linhasLocal = doc.splitTextToSize(localTexto, colunas[3].width - 3).slice(0, 3);
      const linhasColetador = doc.splitTextToSize(coletadorNome, colunas[4].width - 3).slice(0, 2);
      const linhasMarcadoPor = doc.splitTextToSize(marcadoPor, colunas[5].width - 3).slice(0, 2);

      const maxLinhas = Math.max(
        2,
        linhasPaciente.length,
        linhasLocal.length,
        linhasColetador.length,
        linhasMarcadoPor.length
      );
      const rowHeight = Math.max(9.5, maxLinhas * 3.3 + 3.2);

      if (y + rowHeight > limiteInferiorY) {
        doc.addPage();
        desenharCabecalho();
        y = 37;
        desenharCabecalhoTabela();
      }

      // Fundo zebra / cancelado
      if (isCancelado) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentWidth, rowHeight, 'F');
      } else if (idx % 2 === 1) {
        doc.setFillColor(249, 250, 251);
        doc.rect(marginX, y, contentWidth, rowHeight, 'F');
      }

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(marginX, y + rowHeight, marginX + contentWidth, y + rowHeight);

      const corTextoPrincipal: [number, number, number] = isCancelado ? [100, 116, 139] : [15, 23, 42];
      const corTextoSecundario: [number, number, number] = [100, 116, 139];

      let cx = marginX;

      // Col 0: Data / Hora
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...corTextoPrincipal);
      doc.text(dataStr, cx + 2, y + 4.1);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(...corTextoSecundario);
      doc.text(horaStr, cx + 2, y + 7.4);
      cx += colunas[0].width;

      // Col 1: Protocolo / Tipo
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...corTextoPrincipal);
      doc.text(doc.splitTextToSize(protocoloStr, colunas[1].width - 3)[0] || protocoloStr, cx + 2, y + 4.1);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(41, 82, 243);
      doc.text(tipoStr, cx + 2, y + 7.4);
      cx += colunas[1].width;

      // Col 2: Paciente / Contato
      linhasPaciente.forEach((linha: string, lIdx: number) => {
        const isFone = Boolean(pacienteCel) && lIdx === linhasPaciente.length - 1;
        doc.setFont('helvetica', isFone ? 'normal' : 'bold');
        doc.setFontSize(isFone ? 6.7 : 7.2);
        doc.setTextColor(...(isFone ? corTextoSecundario : corTextoPrincipal));
        doc.text(linha, cx + 2, y + 4.1 + lIdx * 3.2);
      });
      cx += colunas[2].width;

      // Col 3: Endereço / Local
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...(isCancelado ? corTextoSecundario : ([51, 65, 85] as [number, number, number])));
      linhasLocal.forEach((linha: string, lIdx: number) => {
        doc.text(linha, cx + 2, y + 4.1 + lIdx * 3.1);
      });
      cx += colunas[3].width;

      // Col 4: Coletador(a)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...corTextoPrincipal);
      linhasColetador.forEach((linha: string, lIdx: number) => {
        doc.text(linha, cx + 2, y + 4.1 + lIdx * 3.2);
      });
      cx += colunas[4].width;

      // Col 5: Marcado por
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...(isCancelado ? corTextoSecundario : ([51, 65, 85] as [number, number, number])));
      linhasMarcadoPor.forEach((linha: string, lIdx: number) => {
        doc.text(linha, cx + 2, y + 4.1 + lIdx * 3.2);
      });
      cx += colunas[5].width;

      // Col 6: Exames
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...corTextoPrincipal);
      doc.text(examesStr, cx + colunas[6].width / 2, y + 4.1, { align: 'center' });
      if (ag.jejumObrigatorio) {
        doc.setFontSize(6.2);
        doc.setTextColor(190, 18, 60);
        doc.text('JEJUM', cx + colunas[6].width / 2, y + 7.4, { align: 'center' });
      }
      cx += colunas[6].width;

      // Col 7: Status badge
      const coresStatus = COR_STATUS[ag.status] || COR_STATUS.agendado;
      doc.setFillColor(...coresStatus.bg);
      doc.roundedRect(cx + 1.5, y + 2, colunas[7].width - 3, 5.2, 1.2, 1.2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(...coresStatus.text);
      doc.text(statusTexto.toUpperCase(), cx + colunas[7].width / 2, y + 5.4, { align: 'center' });
      cx += colunas[7].width;

      // Col 8: Valor
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(
        ...(isCancelado ? corTextoSecundario : ([6, 95, 70] as [number, number, number]))
      );
      doc.text(isCancelado ? `(${valorTexto})` : valorTexto, cx + colunas[8].width - 2, y + 4.6, {
        align: 'right',
      });

      y += rowHeight;
    });

    // Linha de Total Geral ao fim da tabela
    if (y + 9 > limiteInferiorY) {
      doc.addPage();
      desenharCabecalho();
      y = 37;
    }

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, contentWidth, 8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(6, 95, 70);
    doc.text(
      `TOTAL CONSOLIDADO DO MÊS (${resumo.totalAtivas} ativa${resumo.totalAtivas === 1 ? '' : 's'} • ${resumo.totalRealizadas} realizada${resumo.totalRealizadas === 1 ? '' : 's'} • ${resumo.totalCanceladas} cancelada${resumo.totalCanceladas === 1 ? '' : 's'})`,
      marginX + 3,
      y + 5.2
    );
    doc.setFontSize(8.8);
    doc.text(formatarMoedaAgendaPdf(resumo.valorTotalAtivas), marginX + contentWidth - 2.5, y + 5.3, {
      align: 'right',
    });
  }

  // Numeração de páginas e rodapé em todas as páginas
  const totalPaginas = doc.getNumberOfPages();
  for (let p = 1; p <= totalPaginas; p++) {
    doc.setPage(p);
    desenharRodape(p, totalPaginas);
  }

  return doc;
};

export const montarNomeArquivoResumoMensalPdf = (
  ano: number,
  mes: number,
  coletadorNome?: string
): string => {
  const ym = `${ano}-${String(mes).padStart(2, '0')}`;
  if (!coletadorNome) return `resumo-coletas-${ym}.pdf`;
  const slug = coletadorNome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `resumo-coletas-${ym}-${slug}.pdf` : `resumo-coletas-${ym}.pdf`;
};

/**
 * Gera e dispara o download imediato do PDF de resumo mensal de coletas.
 */
export const baixarResumoMensalColetasPdf = (options: ResumoMensalColetasOptions): string => {
  const doc = gerarResumoMensalColetasPdf(options);
  const coletadorFiltrado = options.coletadorFiltroId
    ? (options.coletadores || []).find((c) => isMesmoColetador(c, options.coletadorFiltroId))
    : undefined;
  const nomeArquivo = montarNomeArquivoResumoMensalPdf(
    options.ano,
    options.mes,
    coletadorFiltrado?.nome
  );
  doc.save(nomeArquivo);
  return nomeArquivo;
};
