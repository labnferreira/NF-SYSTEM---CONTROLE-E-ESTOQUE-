import { jsPDF } from 'jspdf';
import type { CotacaoFinalItemPreco } from '../types/cotacao';

// #region debug-point D:pdf-debug-helper
const DEBUG_COTACAO_URL = 'http://127.0.0.1:7777/event';
const DEBUG_COTACAO_SESSION = 'cotacao-itens-duplicados';
const DEBUG_COTACAO_RUN = 'post-fix';
const resumirItemPdfDebug = (item: Partial<CotacaoFinalItemPreco>) => ({
  id: String(item.id || ''),
  codigo: String(item.codigo || ''),
  nomeProduto: String(item.nomeProduto || ''),
  grupo: String(item.grupo || ''),
  fabricante: String(item.fabricante || ''),
  quantidade: String(item.quantidade || ''),
  validade: String(item.validade || ''),
  lote: String(item.lote || ''),
});
const reportarDebugPdf = (
  hypothesisId: string,
  location: string,
  msg: string,
  data: Record<string, unknown>,
) => {
  fetch(DEBUG_COTACAO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: DEBUG_COTACAO_SESSION,
      runId: DEBUG_COTACAO_RUN,
      hypothesisId,
      location,
      msg: `[DEBUG] ${msg}`,
      data,
      ts: Date.now(),
    }),
  }).catch(() => {});
};
// #endregion

type GerarCotacaoFinalSelecionadaInput = {
  titulo: string;
  fornecedorNome: string;
  preVisualizacaoNome: string;
  itens: CotacaoFinalItemPreco[];
  download?: boolean;
};

export type CotacaoFinalPdfGerado = {
  fileName: string;
  pdfDataUrl: string;
  pdfTamanhoBytes: number;
};

type ColunaDef = {
  key: keyof Pick<CotacaoFinalItemPreco, 'nomeProduto' | 'grupo' | 'fabricante' | 'quantidade' | 'unidade' | 'valorUnitario' | 'desconto' | 'valorTotal'>;
  title: string;
  baseWidth: number;
  minWidth?: number;
  align?: 'left' | 'center' | 'right';
  tipo?: 'texto' | 'numero' | 'moeda' | 'percentual' | 'data';
};

const COLUNAS_PADRAO: ColunaDef[] = [
  { key: 'nomeProduto', title: 'Nome', baseWidth: 80, minWidth: 55, align: 'left', tipo: 'texto' },
  { key: 'grupo', title: 'Descrição', baseWidth: 46, minWidth: 30, align: 'left', tipo: 'texto' },
  { key: 'fabricante', title: 'Fabricante', baseWidth: 34, minWidth: 24, align: 'left', tipo: 'texto' },
  { key: 'quantidade', title: 'Qtd', baseWidth: 16, minWidth: 12, align: 'right', tipo: 'numero' },
  { key: 'unidade', title: 'Un', baseWidth: 14, minWidth: 10, align: 'center', tipo: 'texto' },
  { key: 'valorUnitario', title: 'Vl.Unit', baseWidth: 22, minWidth: 18, align: 'right', tipo: 'moeda' },
  { key: 'desconto', title: 'Desc %', baseWidth: 18, minWidth: 14, align: 'right', tipo: 'percentual' },
  { key: 'valorTotal', title: 'Vl. Total', baseWidth: 24, minWidth: 18, align: 'right', tipo: 'moeda' },
];

const limparTexto = (value: string) => String(value || '').replace(/\s+/g, ' ').trim();

const textoPdfEhValido = (value: string) => {
  const texto = limparTexto(value).toLowerCase();
  if (!texto) return false;
  if (['-', '--', 'null', 'undefined', 'n/a', 'na'].includes(texto)) return false;
  if (texto.length === 1) return false;
  return true;
};

const montarTituloSeguro = (titulo: string) => {
  const tituloLimpo = limparTexto(titulo);
  if (textoPdfEhValido(tituloLimpo)) {
    return tituloLimpo;
  }
  return 'Pedido final';
};

const formatarValorColuna = (item: CotacaoFinalItemPreco, coluna: ColunaDef): string => {
  const raw = String((coluna.key === 'grupo' ? (item.grupo || (item as any).descricao) : item[coluna.key]) ?? '');
  const limpo = limparTexto(raw);
  if (limpo === '') return '-';
  if (coluna.tipo === 'data') {
    const m = limpo.match(/(\d{2})[\/\-\.](\d{2})[\/\-\.](\d{4})/);
    if (m) return `${m[1]}/${m[2]}/${m[3]}`;
    const mIso = limpo.match(/(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
    if (mIso) return `${String(mIso[3]).padStart(2, '0')}/${String(mIso[2]).padStart(2, '0')}/${mIso[1]}`;
    const mma = limpo.match(/^(\d{1,2})[\/\-\.](\d{4})$/);
    if (mma) return `${String(mma[1]).padStart(2, '0')}/${mma[2]}`;
  }
  return limpo;
};

const calcularLarguraColunas = (pdf: jsPDF, pageWidth: number, marginX: number, itens: CotacaoFinalItemPreco[]): ColunaDef[] => {
  const usableWidth = Math.max(150, pageWidth - marginX * 2);
  const colunasAtivas: ColunaDef[] = COLUNAS_PADRAO.map((col) => ({
    ...col,
    baseWidth: col.baseWidth,
    minWidth: col.minWidth ?? col.baseWidth * 0.6,
  }));
  const baseTotal = colunasAtivas.reduce((s, c) => s + c.baseWidth, 0);
  if (baseTotal <= usableWidth + 0.1) {
    const sobra = usableWidth - baseTotal;
    const extras = sobra > 0 ? Math.max(0, sobra / colunasAtivas.length) : 0;
    return colunasAtivas.map((c) => ({ ...c, baseWidth: c.baseWidth + extras }));
  }
  const minTotal = colunasAtivas.reduce((s, c) => s + (c.minWidth ?? c.baseWidth), 0);
  const escala = Math.max(0.85, minTotal > 0 ? Math.min(1, usableWidth / minTotal) : 1);
  return colunasAtivas.map((c) => ({
    ...c,
    baseWidth: Math.max(c.minWidth ?? c.baseWidth, (c.minWidth ?? c.baseWidth) * escala),
  }));
};

const quebrarTextoEmLinhas = (pdf: jsPDF, texto: string, maxWidth: number, maxLinhas: number): string[] => {
  const entrada = limparTexto(texto) || '-';
  if (pdf.getTextWidth(entrada) <= maxWidth) return [entrada];
  const palavrasCompostas = entrada.split(' ').filter(Boolean);
  const linhas: string[] = [];
  let linhaAtual = '';
  for (const palavra of palavrasCompostas) {
    const teste = linhaAtual ? `${linhaAtual} ${palavra}` : palavra;
    if (pdf.getTextWidth(teste) <= maxWidth) {
      linhaAtual = teste;
      continue;
    }
    if (!linhaAtual) {
      let frag = palavra;
      while (frag && pdf.getTextWidth(`${frag}…`) > maxWidth && frag.length > 1) {
        frag = frag.slice(0, -1);
      }
      linhas.push(frag ? `${frag}…` : palavra);
      continue;
    }
    linhas.push(linhaAtual);
    linhaAtual = palavra;
  }
  if (linhaAtual) linhas.push(linhaAtual);
  if (linhas.length <= maxLinhas) return linhas;
  const mantidas = linhas.slice(0, maxLinhas);
  const ultimo = mantidas[mantidas.length - 1] ?? '';
  let compacto = ultimo;
  while (compacto && pdf.getTextWidth(`${compacto}…`) > maxWidth && compacto.length > 1) {
    compacto = compacto.slice(0, -1);
  }
  mantidas[mantidas.length - 1] = compacto ? `${compacto}…` : ultimo;
  return mantidas;
};

const cortarTexto = (pdf: jsPDF, value: string, maxWidth: number) => {
  const texto = limparTexto(value) || '-';
  if (pdf.getTextWidth(texto) <= maxWidth) return texto;
  let resultado = texto;
  while (resultado.length > 1 && pdf.getTextWidth(`${resultado}…`) > maxWidth) {
    resultado = resultado.slice(0, -1);
  }
  return resultado ? `${resultado}…` : texto;
};

const montarDocumentoCotacaoFinalSelecionada = ({
  titulo,
  fornecedorNome,
  preVisualizacaoNome,
  itens,
}: GerarCotacaoFinalSelecionadaInput) => {
  if (itens.length === 0) {
    throw new Error('Selecione ao menos um item para gerar o PDF final.');
  }
  // #region debug-point D:pdf-input
  reportarDebugPdf('D', 'cotacaoFinalPdfGerador.ts:montarDocumentoCotacaoFinalSelecionada', 'Itens recebidos para geração do PDF', {
    titulo,
    fornecedorNome,
    preVisualizacaoNome,
    quantidadeItens: itens.length,
    itens: itens.slice(0, 12).map((item) => resumirItemPdfDebug(item)),
  });
  // #endregion
  const itensNormalizados: CotacaoFinalItemPreco[] = itens.filter(Boolean).map((it, idx) => ({
    ...it,
    id: String(it.id ?? `item-${idx}-${Date.now()}`),
    selecionado: Boolean(it.selecionado ?? true),
  }));
  const totalItens = itensNormalizados.length;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 10;
  const colunas = calcularLarguraColunas(pdf, pageWidth, marginX, itensNormalizados);
  // #region debug-point D:pdf-columns
  reportarDebugPdf('D', 'cotacaoFinalPdfGerador.ts:calcularLarguraColunas', 'Colunas ativas e dimensões para o PDF', {
    quantidadeItens: totalItens,
    colunas: colunas.map((col) => ({
      key: col.key,
      title: col.title,
      width: col.baseWidth,
      minWidth: col.minWidth ?? null,
      align: col.align ?? 'left',
    })),
  });
  // #endregion
  const tituloSeguro = montarTituloSeguro(titulo);
  const fornecedorSeguro = limparTexto(fornecedorNome) || 'Não informado';
  const cotacaoSegura = textoPdfEhValido(preVisualizacaoNome) ? limparTexto(preVisualizacaoNome) : '';
  const valorTotalPedido = itensNormalizados.reduce((acc, item) => {
    const valorTotal = parseFloat(String(item.valorTotal || '').replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(valorTotal) && valorTotal > 0) return acc + valorTotal;
    const quantidade = parseFloat(String(item.quantidade || '').replace(/\./g, '').replace(',', '.'));
    const valorUnitario = parseFloat(String(item.valorUnitario || '').replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(quantidade) && Number.isFinite(valorUnitario)) return acc + quantidade * valorUnitario;
    return acc;
  }, 0);
  const valorTotalPedidoFormatado = valorTotalPedido.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const tituloMaxWidth = pageWidth - marginX * 2;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  const tituloLines = pdf.splitTextToSize(tituloSeguro, tituloMaxWidth);
  const subtitulo = 'Resumo do pedido e itens selecionados';

  const azulHeader = [58, 80, 155] as const;
  const textoAzul  = [58, 80, 155] as const;
  const azulFooter = [220, 228, 247] as const;

  const headerHeight = 28;
  const cardsY = headerHeight + 5;
  const cardGap = 5;
  const cardWidth = (pageWidth - marginX * 2 - cardGap * 2) / 3;
  const cardHeight = 16;
  const tableHeaderY = cardsY + cardHeight + 6;
  const rowHeight = 8.5;
  const footerReservado = 24;
  const maxLinhasCelula = 2;
  const alturaPorCelula = rowHeight * maxLinhasCelula;
  const areaUtilTabela = pageHeight - tableHeaderY - footerReservado;
  const linhasPorPaginaMinimas = Math.max(5, Math.floor(areaUtilTabela / rowHeight));
  const totalPaginasBase = Math.max(1, Math.ceil(totalItens / linhasPorPaginaMinimas));

  const drawHeader = (pageIndex: number, totalPages: number) => {
    if (pageIndex > 0) pdf.addPage();

    // Fundo branco da página
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');

    // Cabeçalho azul
    pdf.setFillColor(...azulHeader);
    pdf.rect(0, 0, pageWidth, headerHeight, 'F');

    // Título
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(18);
    pdf.setTextColor(255, 255, 255);
    pdf.text(tituloLines, marginX, 12);

    // Subtítulo
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(215, 225, 250);
    pdf.text(subtitulo, marginX, 21);

    // 3 Cards superiores (Fornecedor, Cotação vinculada, Itens)
    const cards = [
      { label: 'Fornecedor', value: fornecedorSeguro },
      { label: 'Cotação vinculada', value: cotacaoSegura || '-' },
      { label: 'Itens selecionados', value: String(totalItens) },
    ];

    cards.forEach((card, index) => {
      const x = marginX + index * (cardWidth + cardGap);
      pdf.setFillColor(255, 255, 255);
      pdf.setDrawColor(215, 222, 238);
      pdf.setLineWidth(0.3);
      pdf.roundedRect(x, cardsY, cardWidth, cardHeight, 3, 3, 'FD');

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 110, 130);
      pdf.text(card.label, x + 4, cardsY + 5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(40, 50, 80);
      const valorLinhas = pdf.splitTextToSize(card.value, cardWidth - 8).slice(0, 1);
      pdf.text(valorLinhas, x + 4, cardsY + 11.5);
    });

    // Cabeçalho da Tabela
    let currentX = marginX;

    for (const coluna of colunas) {
      pdf.setFillColor(...azulHeader);
      pdf.setDrawColor(...azulHeader);
      pdf.rect(currentX, tableHeaderY, coluna.baseWidth, rowHeight, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(255, 255, 255);

      const cab = cortarTexto(pdf, coluna.title, coluna.baseWidth - 3);
      const align = coluna.align === 'right' ? { align: 'right' as const } : coluna.align === 'center' ? { align: 'center' as const } : undefined;
      const x = coluna.align === 'right'
        ? currentX + coluna.baseWidth - 2
        : coluna.align === 'center'
          ? currentX + coluna.baseWidth / 2
          : currentX + 3;
      pdf.text(cab, x, tableHeaderY + 5.8, align);
      currentX += coluna.baseWidth;
    }

    // Card de Valor Total do Pedido (fixado na parte inferior da página)
    const cardTotalY = pageHeight - 19;
    const cardTotalH = 11;
    pdf.setFillColor(...azulFooter);
    pdf.setDrawColor(190, 205, 240);
    pdf.setLineWidth(0.4);
    pdf.roundedRect(marginX, cardTotalY, pageWidth - marginX * 2, cardTotalH, 3, 3, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(...textoAzul);
    pdf.text('Valor total do pedido', marginX + 6, cardTotalY + 7.2);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text(`R$ ${valorTotalPedidoFormatado}`, pageWidth - marginX - 6, cardTotalY + 7.2, { align: 'right' });

    // Numeração de página
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(120, 130, 160);
    pdf.text(`Página ${pageIndex + 1}/${totalPages}`, pageWidth - marginX, pageHeight - 3, { align: 'right' });
  };

  const renderRow = (item: CotacaoFinalItemPreco, rowTopY: number): number => {
    const lineHeight = 3.8;
    const alturasCelulas = colunas.map((col) => {
      if (col.key === 'nomeProduto' || col.key === 'grupo' || col.key === 'fabricante') {
        const valor = formatarValorColuna(item, col);
        const qtd = quebrarTextoEmLinhas(pdf, valor, col.baseWidth - 4, maxLinhasCelula).length;
        return Math.max(rowHeight, 4 + qtd * lineHeight);
      }
      return rowHeight;
    });
    const alturaLinha = Math.min(alturaPorCelula, Math.max(rowHeight, ...alturasCelulas));
    let currentX = marginX;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(55, 65, 81);
    for (const coluna of colunas) {
      pdf.setDrawColor(229, 232, 240);
      pdf.rect(currentX, rowTopY, coluna.baseWidth, alturaLinha);
      const align = coluna.align ?? 'left';
      const isMultilinha = coluna.key === 'nomeProduto' || coluna.key === 'grupo' || coluna.key === 'fabricante';
      const valor = formatarValorColuna(item, coluna);
      if (isMultilinha) {
        const subLinhas = quebrarTextoEmLinhas(pdf, valor, coluna.baseWidth - 4, maxLinhasCelula);
        for (let s = 0; s < subLinhas.length; s++) {
          let xTexto = currentX + 2;
          let alignOpcoes: any = undefined;
          if (align === 'right') { xTexto = currentX + coluna.baseWidth - 2; alignOpcoes = { align: 'right' }; }
          else if (align === 'center') { xTexto = currentX + coluna.baseWidth / 2; alignOpcoes = { align: 'center' }; }
          const yTexto = rowTopY + 4.8 + s * lineHeight;
          pdf.text(subLinhas[s], xTexto, yTexto, alignOpcoes);
        }
      } else {
        const texto = cortarTexto(pdf, valor, coluna.baseWidth - 4);
        let xTexto = currentX + 2;
        let alignOpcoes: any = undefined;
        if (align === 'right') { xTexto = currentX + coluna.baseWidth - 2; alignOpcoes = { align: 'right' }; }
        else if (align === 'center') { xTexto = currentX + coluna.baseWidth / 2; alignOpcoes = { align: 'center' }; }
        pdf.text(texto, xTexto, rowTopY + 5.2, alignOpcoes);
      }
      currentX += coluna.baseWidth;
    }
    return alturaLinha;
  };

  let paginaAtual = 0;
  drawHeader(paginaAtual, totalPaginasBase);
  let cursorY = tableHeaderY + rowHeight;

  const recalculaTotalPaginas = (): number => {
    let p = 0;
    let y = tableHeaderY + rowHeight;
    for (let i = 0; i < totalItens; i++) {
      const alturasCelulas = colunas.map((col) => {
        if (col.key === 'nomeProduto' || col.key === 'grupo' || col.key === 'fabricante') {
          const valor = formatarValorColuna(itensNormalizados[i], col);
          const qtd = quebrarTextoEmLinhas(pdf, valor, col.baseWidth - 4, maxLinhasCelula).length;
          return Math.max(rowHeight, 4 + qtd * 3.8);
        }
        return rowHeight;
      });
      const alturaLinha = Math.min(alturaPorCelula, Math.max(rowHeight, ...alturasCelulas));
      if (y + alturaLinha + footerReservado > pageHeight) {
        p += 1;
        y = tableHeaderY + rowHeight;
      }
      y += alturaLinha;
    }
    return p + 1;
  };

  const totalPaginasReal = recalculaTotalPaginas();
  if (totalPaginasReal !== totalPaginasBase) {
    paginaAtual = 0;
    drawHeader(paginaAtual, totalPaginasReal);
    cursorY = tableHeaderY + rowHeight;
  }

  for (let itemIdx = 0; itemIdx < totalItens; itemIdx++) {
    const item = itensNormalizados[itemIdx];
    const alturasCelulas = colunas.map((col) => {
      if (col.key === 'nomeProduto' || col.key === 'grupo' || col.key === 'fabricante') {
        const valor = formatarValorColuna(item, col);
        const qtd = quebrarTextoEmLinhas(pdf, valor, col.baseWidth - 4, maxLinhasCelula).length;
        return Math.max(rowHeight, 4 + qtd * 3.8);
      }
      return rowHeight;
    });
    const alturaLinha = Math.min(alturaPorCelula, Math.max(rowHeight, ...alturasCelulas));
    if (cursorY + alturaLinha + footerReservado > pageHeight) {
      paginaAtual += 1;
      drawHeader(paginaAtual, totalPaginasReal);
      cursorY = tableHeaderY + rowHeight;
    }
    renderRow(item, cursorY);
    cursorY += alturaLinha;
  }

  const fileName = String(tituloSeguro || 'cotacao-final')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]/g, '');

  return {
    pdf,
    fileName: `${fileName || 'pedido-final'}.pdf`,
    totalItensRenderizados: totalItens,
    paginasGeradas: paginaAtual + 1,
  };
};

export const gerarPdfCotacaoFinalSelecionada = async ({
  titulo,
  fornecedorNome,
  preVisualizacaoNome,
  itens,
  download = true,
}: GerarCotacaoFinalSelecionadaInput): Promise<CotacaoFinalPdfGerado> => {
  const { pdf, fileName, totalItensRenderizados } = montarDocumentoCotacaoFinalSelecionada({
    titulo,
    fornecedorNome,
    preVisualizacaoNome,
    itens,
  });
  if (totalItensRenderizados !== itens.length) {
    console.warn(`[gerarPdfCotacaoFinalSelecionada] inconsistência de itens: entrada ${itens.length}, renderizados ${totalItensRenderizados}`);
  }
  const pdfDataUrl = pdf.output('datauristring');
  const pdfBlob = pdf.output('blob');
  if (download) {
    pdf.save(fileName);
  }
  return {
    fileName,
    pdfDataUrl,
    pdfTamanhoBytes: pdfBlob.size,
  };
};
