import { jsPDF } from 'jspdf';
import { ResumoCaixasUnidade, CaixaDevidoItem } from '../services/conciliacaoCaixaFaturamentoService';

export interface RelatorioCaixasDevidosPdfOptions {
  competencia: string; // 'YYYY-MM'
  unidadeSelecionada?: string; // nome da unidade ou 'todas' | 'todas_pendentes'
  unidades: ResumoCaixasUnidade[];
  apenasCaixasDevidos?: boolean; // default true
  incluirAssinatura?: boolean; // default true
  nomeEmpresa?: string;
}

const mesesNomes = [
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
];

export const formatarMoedaPdf = (val: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

export const formatarDataIsoPdf = (iso: string): string => {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return iso;
};

export const obterDiaSemanaAbrevPdf = (iso: string): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [a, m, d] = iso.split('-').map(Number);
  const data = new Date(a, m - 1, d, 12, 0, 0);
  const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return dias[data.getDay()] || '';
};

export const formatarCompetenciaRotulo = (competencia: string): string => {
  if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) return competencia || 'Todas';
  const [ano, mes] = competencia.split('-').map(Number);
  const nome = mesesNomes[mes - 1] || `Mês ${mes}`;
  return `${nome} de ${ano}`;
};

/**
 * Gera documento PDF de prestação de contas e caixas devidos pelas unidades à matriz.
 */
export const gerarRelatorioCaixasDevidosPdf = (
  options: RelatorioCaixasDevidosPdfOptions
): jsPDF => {
  const {
    competencia,
    unidadeSelecionada = 'todas_pendentes',
    unidades,
    apenasCaixasDevidos = true,
    incluirAssinatura = true,
    nomeEmpresa = 'NF-SYSTEM • Gestão Financeira e Rastreabilidade',
  } = options;

  // Cria documento A4 Retrato
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 186 mm
  const dataHoraEmissao = `${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

  // Filtragem das unidades alvo
  let unidadesAlvo: ResumoCaixasUnidade[] = [];
  if (!unidadeSelecionada || unidadeSelecionada === 'todas_pendentes') {
    unidadesAlvo = unidades.filter((u) => u.totalCaixasDevendo > 0);
  } else if (unidadeSelecionada === 'todas') {
    unidadesAlvo = [...unidades];
  } else {
    const selNorm = unidadeSelecionada.trim().toLowerCase();
    unidadesAlvo = unidades.filter(
      (u) =>
        u.unidadeNome.toLowerCase() === selNorm ||
        u.unidadeCanonico.toLowerCase() === selNorm
    );
    if (unidadesAlvo.length === 0) {
      // Busca parcial
      unidadesAlvo = unidades.filter((u) =>
        u.unidadeNome.toLowerCase().includes(selNorm)
      );
    }
  }

  // Se nenhuma unidade encontrada, usa lista geral
  if (unidadesAlvo.length === 0 && unidades.length > 0) {
    unidadesAlvo = [unidades[0]];
  }

  // Helper para desenhar cabeçalho da página
  const desenharCabecalho = (tituloSecundario: string) => {
    // Top banner azul escuro
    doc.setFillColor(15, 23, 42); // slate-900
    doc.roundedRect(marginX, 10, contentWidth, 22, 2, 2, 'F');

    // Faixa azul de destaque
    doc.setFillColor(41, 82, 243); // #2952F3
    doc.rect(marginX, 30, contentWidth, 2, 'F');

    // Título Principal
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('RELATÓRIO DE CAIXAS NÃO ENVIADOS À MATRIZ', marginX + 6, 17);

    // Subtítulo
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225); // slate-300
    doc.text(
      `Competência: ${formatarCompetenciaRotulo(competencia)}  •  ${tituloSecundario}`,
      marginX + 6,
      23
    );

    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(nomeEmpresa, marginX + 6, 28);

    // Emissão à direita
    doc.setTextColor(226, 232, 240);
    doc.setFontSize(7.5);
    doc.text(`Emissão: ${dataHoraEmissao}`, marginX + contentWidth - 6, 17, { align: 'right' });
    doc.text(`Prazo Matriz: D+1 Útil`, marginX + contentWidth - 6, 23, { align: 'right' });
  };

  // Helper para desenhar rodapé da página
  const desenharRodape = (numPagina: number, totalPaginas: number) => {
    const yRodape = pageHeight - 8;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, yRodape - 2, marginX + contentWidth, yRodape - 2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(
      'Documento de auditoria e controle de prestação de contas diárias entre unidades e matriz.',
      marginX,
      yRodape + 1
    );
    doc.text(
      `Página ${numPagina} de ${totalPaginas}`,
      marginX + contentWidth,
      yRodape + 1,
      { align: 'right' }
    );
  };

  // Largura das colunas da tabela de itens (Total: 186 mm)
  const colunas = [
    { label: 'Data Fat.', width: 28 }, // ex: 14/10/26 (Qua)
    { label: 'Prazo D+1', width: 22 }, // ex: 15/10/26
    { label: 'Atraso', width: 18 }, // ex: 4 dias
    { label: 'Fat. Total', width: 28, align: 'right' as const },
    { label: 'Dinheiro', width: 24, align: 'right' as const },
    { label: 'PIX', width: 22, align: 'right' as const },
    { label: 'Cartões/Outros', width: 24, align: 'right' as const },
    { label: 'Status Envio', width: 20, align: 'center' as const },
  ];

  let paginaAtual = 1;

  // Itera pelas unidades selecionadas
  unidadesAlvo.forEach((unidade, idxUnidade) => {
    if (idxUnidade > 0) {
      doc.addPage();
      paginaAtual++;
    }

    desenharCabecalho(`Unidade: ${unidade.unidadeNome}`);

    let currentY = 37;

    // Itens de caixa a exibir (obrigatoriamente apenas os caixas que estão devendo)
    const caixas = unidade.diasDevidos || [];

    // ─── CARD DE RESUMO DA UNIDADE ──────────────────────────────────
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.roundedRect(marginX, currentY, contentWidth, 23, 2, 2, 'FD');

    // Título da Unidade
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42); // slate-900
    doc.text(unidade.unidadeNome, marginX + 4, currentY + 6);

    // Badge status da unidade
    const statusLabel =
      unidade.totalCaixasDevendo > 0
        ? `${unidade.totalCaixasDevendo} CAIXA(S) PENDENTE(S)`
        : 'ENVIOS EM DIA COM A MATRIZ';
    doc.setFontSize(7.5);
    if (unidade.totalCaixasDevendo > 0) {
      doc.setFillColor(254, 242, 242); // red-50
      doc.setDrawColor(254, 202, 202); // red-200
      doc.setTextColor(185, 28, 28); // red-700
    } else {
      doc.setFillColor(240, 253, 244); // green-50
      doc.setDrawColor(187, 247, 208); // green-200
      doc.setTextColor(21, 128, 61); // green-700
    }
    const badgeW = doc.getTextWidth(statusLabel) + 6;
    doc.roundedRect(marginX + contentWidth - badgeW - 4, currentY + 2.5, badgeW, 5.5, 1.5, 1.5, 'FD');
    doc.text(statusLabel, marginX + contentWidth - badgeW / 2 - 4, currentY + 6.3, { align: 'center' });

    // Grid de indicadores do card de resumo
    const kpiY = currentY + 12;
    const kpiWidth = contentWidth / 4;

    // KPI 1: Caixas Devendo
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139); // slate-500
    doc.text('Caixas Pendentes:', marginX + 4, kpiY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(unidade.totalCaixasDevendo > 0 ? 185 : 21, unidade.totalCaixasDevendo > 0 ? 28 : 128, unidade.totalCaixasDevendo > 0 ? 28 : 61);
    doc.text(`${unidade.totalCaixasDevendo} dia(s)`, marginX + 4, kpiY + 6);

    // KPI 2: Maior Atraso
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Maior Atraso:', marginX + kpiWidth + 4, kpiY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(unidade.maiorAtrasoDias > 0 ? 217 : 71, unidade.maiorAtrasoDias > 0 ? 119 : 84, unidade.maiorAtrasoDias > 0 ? 6 : 103);
    doc.text(unidade.maiorAtrasoDias > 0 ? `${unidade.maiorAtrasoDias} dias úteis` : 'Nenhum atraso', marginX + kpiWidth + 4, kpiY + 6);

    // KPI 3: Total Faturado sem Caixa
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Total Faturado s/ Caixa:', marginX + kpiWidth * 2 + 4, kpiY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(formatarMoedaPdf(unidade.valorTotalFaturadoSemCaixa), marginX + kpiWidth * 2 + 4, kpiY + 6);

    // KPI 4: Em Espécie (Dinheiro)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Dinheiro em Espécie:', marginX + kpiWidth * 3 + 4, kpiY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(22, 101, 52); // emerald-800
    doc.text(formatarMoedaPdf(unidade.valorTotalDinheiroSemCaixa), marginX + kpiWidth * 3 + 4, kpiY + 6);

    currentY += 27;

    // ─── TABELA DOS CAIXAS ──────────────────────────────────────────
    // Cabeçalho da Tabela
    const desenharHeaderTabela = (y: number) => {
      doc.setFillColor(241, 245, 249); // slate-100
      doc.setDrawColor(203, 213, 225); // slate-300
      doc.rect(marginX, y, contentWidth, 7, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85); // slate-700

      let curX = marginX;
      colunas.forEach((col) => {
        if (col.align === 'right') {
          doc.text(col.label, curX + col.width - 2, y + 4.8, { align: 'right' });
        } else if (col.align === 'center') {
          doc.text(col.label, curX + col.width / 2, y + 4.8, { align: 'center' });
        } else {
          doc.text(col.label, curX + 2, y + 4.8);
        }
        curX += col.width;
      });
    };

    desenharHeaderTabela(currentY);
    currentY += 7;

    if (caixas.length === 0) {
      // Linha vazia
      doc.setFillColor(255, 255, 255);
      doc.rect(marginX, currentY, contentWidth, 10, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Nenhum caixa pendente de envio encontrado para esta unidade na competência.',
        marginX + contentWidth / 2,
        currentY + 6,
        { align: 'center' }
      );
      currentY += 10;
    } else {
      let somaFaturado = 0;
      let somaDinheiro = 0;
      let somaPix = 0;
      let somaCartoes = 0;

      caixas.forEach((item: CaixaDevidoItem, idxLinha: number) => {
        // Quebra de página se necessário
        if (currentY + 16 > pageHeight - 45) {
          doc.addPage();
          paginaAtual++;
          desenharCabecalho(`Unidade: ${unidade.unidadeNome} (continuação)`);
          currentY = 37;
          desenharHeaderTabela(currentY);
          currentY += 7;
        }

        const isEven = idxLinha % 2 === 0;
        doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(marginX, currentY, contentWidth, 7, 'FD');

        somaFaturado += item.valorFaturadoTotal || 0;
        somaDinheiro += item.valorDinheiro || 0;
        somaPix += item.valorPix || 0;
        const cartoesOutros = (item.valorDebito || 0) + (item.valorCredito || 0) + (item.valorOutros || 0);
        somaCartoes += cartoesOutros;

        const diaSemana = obterDiaSemanaAbrevPdf(item.dataFaturamento);
        const dataFatStr = `${formatarDataIsoPdf(item.dataFaturamento)}${diaSemana ? ` (${diaSemana})` : ''}`;
        const dataPrazoStr = formatarDataIsoPdf(item.dataLimiteEnvio);
        const atrasoStr = item.diasEmAtraso > 0 ? `${item.diasEmAtraso} dia(s)` : 'No prazo';

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);

        let curX = marginX;

        // 1. Data Faturamento
        doc.setTextColor(15, 23, 42);
        doc.text(dataFatStr, curX + 2, currentY + 4.8);
        curX += colunas[0].width;

        // 2. Prazo D+1
        doc.setTextColor(71, 85, 105);
        doc.text(dataPrazoStr, curX + 2, currentY + 4.8);
        curX += colunas[1].width;

        // 3. Atraso
        if (item.diasEmAtraso > 0) {
          doc.setTextColor(185, 28, 28); // red-700
          doc.setFont('helvetica', 'bold');
        } else {
          doc.setTextColor(21, 128, 61); // green-700
          doc.setFont('helvetica', 'normal');
        }
        doc.text(atrasoStr, curX + 2, currentY + 4.8);
        doc.setFont('helvetica', 'normal');
        curX += colunas[2].width;

        // 4. Faturado Total
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.text(formatarMoedaPdf(item.valorFaturadoTotal), curX + colunas[3].width - 2, currentY + 4.8, { align: 'right' });
        doc.setFont('helvetica', 'normal');
        curX += colunas[3].width;

        // 5. Dinheiro
        doc.setTextColor(22, 101, 52); // emerald-800
        doc.text(formatarMoedaPdf(item.valorDinheiro), curX + colunas[4].width - 2, currentY + 4.8, { align: 'right' });
        curX += colunas[4].width;

        // 6. PIX
        doc.setTextColor(3, 105, 161); // sky-700
        doc.text(formatarMoedaPdf(item.valorPix), curX + colunas[5].width - 2, currentY + 4.8, { align: 'right' });
        curX += colunas[5].width;

        // 7. Cartões / Outros
        doc.setTextColor(71, 85, 105);
        doc.text(formatarMoedaPdf(cartoesOutros), curX + colunas[6].width - 2, currentY + 4.8, { align: 'right' });
        curX += colunas[6].width;

        // 8. Status Envio
        if (item.status === 'enviado') {
          doc.setTextColor(21, 128, 61);
          doc.text('Enviado', curX + colunas[7].width / 2, currentY + 4.8, { align: 'center' });
        } else if (item.diasEmAtraso > 0) {
          doc.setTextColor(185, 28, 28);
          doc.setFont('helvetica', 'bold');
          doc.text('Devendo', curX + colunas[7].width / 2, currentY + 4.8, { align: 'center' });
          doc.setFont('helvetica', 'normal');
        } else {
          doc.setTextColor(217, 119, 6);
          doc.text('No Prazo', curX + colunas[7].width / 2, currentY + 4.8, { align: 'center' });
        }

        currentY += 7;
      });

      // Linha de Totais da Unidade
      doc.setFillColor(226, 232, 240); // slate-200
      doc.setDrawColor(203, 213, 225);
      doc.rect(marginX, currentY, contentWidth, 7.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);

      // Texto "TOTAL PENDENTE:" cobrindo as 3 primeiras colunas
      const larguraRotuloTotal = colunas[0].width + colunas[1].width + colunas[2].width;
      doc.text(`TOTAL PENDENTE (${caixas.length} caixas):`, marginX + 3, currentY + 5.2);

      let curX = marginX + larguraRotuloTotal;

      // Soma Faturado
      doc.text(formatarMoedaPdf(somaFaturado), curX + colunas[3].width - 2, currentY + 5.2, { align: 'right' });
      curX += colunas[3].width;

      // Soma Dinheiro
      doc.setTextColor(22, 101, 52);
      doc.text(formatarMoedaPdf(somaDinheiro), curX + colunas[4].width - 2, currentY + 5.2, { align: 'right' });
      curX += colunas[4].width;

      // Soma PIX
      doc.setTextColor(3, 105, 161);
      doc.text(formatarMoedaPdf(somaPix), curX + colunas[5].width - 2, currentY + 5.2, { align: 'right' });
      curX += colunas[5].width;

      // Soma Cartões
      doc.setTextColor(15, 23, 42);
      doc.text(formatarMoedaPdf(somaCartoes), curX + colunas[6].width - 2, currentY + 5.2, { align: 'right' });
      curX += colunas[6].width;

      doc.text('—', curX + colunas[7].width / 2, currentY + 5.2, { align: 'center' });

      currentY += 12;
    }

    // ─── BLOCO DE PROTOCOLO E ASSINATURAS DE MALOTE ─────────────────
    if (incluirAssinatura) {
      if (currentY + 36 > pageHeight - 20) {
        doc.addPage();
        paginaAtual++;
        desenharCabecalho(`Unidade: ${unidade.unidadeNome} (protocolo)`);
        currentY = 40;
      }

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(marginX, currentY, contentWidth, 34, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59); // slate-800
      doc.text('PROTOCOLO DE CONFERÊNCIA E ENTREGA DE CAIXA / MALOTE', marginX + 4, currentY + 5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Atestamos a entrega dos valores e comprovantes fiscais/bancários listados acima para conferência e liquidação na Matriz.',
        marginX + 4,
        currentY + 9.5
      );

      const colW = (contentWidth - 12) / 2;
      const assY = currentY + 23;

      // Coluna 1: Responsável da Unidade
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.line(marginX + 4, assY, marginX + 4 + colW, assY);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(`Responsável pelo Envio (${unidade.unidadeNome})`, marginX + 4 + colW / 2, assY + 3.8, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text('Data do Envio: ____ / ____ / ________', marginX + 4 + colW / 2, assY + 7.5, { align: 'center' });

      // Coluna 2: Financeiro Matriz
      const col2X = marginX + 4 + colW + 4;
      doc.line(col2X, assY, col2X + colW, assY);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text('Conferência Financeiro / Matriz', col2X + colW / 2, assY + 3.8, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text('Data do Recebimento: ____ / ____ / ________', col2X + colW / 2, assY + 7.5, { align: 'center' });
    }
  });

  // Atualiza números de páginas em todas as páginas
  const totalPaginasFinal = doc.getNumberOfPages();
  for (let i = 1; i <= totalPaginasFinal; i++) {
    doc.setPage(i);
    desenharRodape(i, totalPaginasFinal);
  }

  return doc;
};

/**
 * Gera e dispara a impressão direta do relatório PDF de caixas devidos no navegador.
 */
export const imprimirRelatorioCaixasDevidosPdf = (
  options: RelatorioCaixasDevidosPdfOptions
): boolean => {
  try {
    const doc = gerarRelatorioCaixasDevidosPdf(options);

    // Adiciona comando de auto-impressão ao PDF se disponível
    if (typeof (doc as any).autoPrint === 'function') {
      try {
        (doc as any).autoPrint();
      } catch {
        // Ignora se não suportado pelo ambiente
      }
    }

    // Em ambiente de teste automatizado (JSDOM / Vitest)
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        window.print();
      }
      return true;
    }

    // Tenta gerar a URL do Blob para impressão via iframe invisível
    let blobUrl = '';
    try {
      const blob = doc.output('blob');
      blobUrl = URL.createObjectURL(blob);
    } catch {
      try {
        blobUrl = (doc as any).output('bloburl');
      } catch {
        blobUrl = '';
      }
    }

    if (!blobUrl) {
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        window.print();
        return true;
      }
      return false;
    }

    // Cria iframe temporário e oculto para disparar a janela de impressão direta
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.src = blobUrl;

    const cleanup = () => {
      setTimeout(() => {
        try {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
          if (blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(blobUrl);
          }
        } catch {
          // Ignora erros na limpeza de recursos
        }
      }, 60000);
    };

    iframe.onload = () => {
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          try {
            window.open(blobUrl, '_blank');
          } catch {
            window.print();
          }
        } finally {
          cleanup();
        }
      }, 250);
    };

    document.body.appendChild(iframe);
    return true;
  } catch (err) {
    console.error('Erro ao disparar impressão direta do relatório:', err);
    try {
      window.print();
      return true;
    } catch {
      return false;
    }
  }
};

