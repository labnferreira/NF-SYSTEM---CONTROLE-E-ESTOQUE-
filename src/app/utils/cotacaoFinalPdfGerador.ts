import { jsPDF } from 'jspdf';
import type { CotacaoFinalItemPreco } from '../types/cotacao';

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

const colunas = [
  { key: 'grupo', title: 'Grupo', width: 34 },
  { key: 'nomeProduto', title: 'Nome do Produto', width: 64 },
  { key: 'fabricante', title: 'Fabricante', width: 42 },
  { key: 'quantidade', title: 'Qtd', width: 16 },
  { key: 'unidade', title: 'UN', width: 14 },
  { key: 'valorUnitario', title: 'Vl. Unit', width: 24 },
  { key: 'valorTotal', title: 'Vl. Tot', width: 24 },
] as const;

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
  if (textoPdfEhValido(tituloLimpo) && !/-\s*-\s*/.test(tituloLimpo)) {
    return tituloLimpo;
  }

  return 'Cotação final';
};

const cortarTexto = (pdf: jsPDF, value: string, maxWidth: number) => {
  const texto = limparTexto(value) || '-';
  if (pdf.getTextWidth(texto) <= maxWidth) return texto;

  let resultado = texto;
  while (resultado.length > 1 && pdf.getTextWidth(`${resultado}...`) > maxWidth) {
    resultado = resultado.slice(0, -1);
  }

  return `${resultado}...`;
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

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 12;
  const tituloSeguro = montarTituloSeguro(titulo);
  const fornecedorSeguro = limparTexto(fornecedorNome) || 'Não informado';
  const cotacaoSegura = textoPdfEhValido(preVisualizacaoNome) ? limparTexto(preVisualizacaoNome) : '';
  const tituloMaxWidth = pageWidth - marginX * 2;
  const tituloLines = pdf.splitTextToSize(tituloSeguro, tituloMaxWidth);
  const headerHeight = Math.max(22, 8 + tituloLines.length * 6);
  const metaStartY = headerHeight + 7;
  const metaHeight = cotacaoSegura ? 10 : 5;
  const startY = metaStartY + metaHeight + 6;
  const rowHeight = 8;
  const maxRowsPerPage = 18;
  const totalPages = Math.max(1, Math.ceil(itens.length / maxRowsPerPage));

  const drawHeader = (pageIndex: number) => {
    if (pageIndex > 0) pdf.addPage();

    pdf.setFillColor(65, 105, 225);
    pdf.rect(0, 0, pageWidth, headerHeight, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.setTextColor(255, 255, 255);
    pdf.text(tituloLines, marginX, 12);

    pdf.setTextColor(55, 65, 81);
    pdf.setFontSize(9);
    pdf.setFont('helvetica', 'normal');
    pdf.text(pdf.splitTextToSize(`Fornecedor: ${fornecedorSeguro}`, pageWidth - marginX * 2), marginX, metaStartY);
    if (cotacaoSegura) {
      pdf.text(pdf.splitTextToSize(`Cotação vinculada: ${cotacaoSegura}`, pageWidth - marginX * 2), marginX, metaStartY + 5);
    }

    let currentX = marginX;
    pdf.setFillColor(65, 105, 225);
    pdf.setDrawColor(191, 219, 254);
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);

    for (const coluna of colunas) {
      pdf.rect(currentX, startY, coluna.width, rowHeight, 'FD');
      pdf.text(coluna.title, currentX + 2, startY + 5.2);
      currentX += coluna.width;
    }
  };

  const renderValue = (item: CotacaoFinalItemPreco, key: (typeof colunas)[number]['key']) => {
    return limparTexto(String(item[key] || '')) || '-';
  };

  let pageIndex = 0;
  drawHeader(pageIndex);

  itens.forEach((item, index) => {
    const rowIndex = index % maxRowsPerPage;
    if (index > 0 && rowIndex === 0) {
      pageIndex += 1;
      drawHeader(pageIndex);
    }

    const y = startY + rowHeight + rowIndex * rowHeight;
    let currentX = marginX;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(55, 65, 81);

    for (const coluna of colunas) {
      pdf.setDrawColor(229, 232, 240);
      pdf.rect(currentX, y, coluna.width, rowHeight);
      const texto = cortarTexto(pdf, renderValue(item, coluna.key), coluna.width - 4);
      const isNumero = ['quantidade', 'valorUnitario', 'valorTotal'].includes(coluna.key);
      const isCentro = coluna.key === 'unidade';
      if (isNumero) {
        pdf.text(texto, currentX + coluna.width - 2, y + 5.2, { align: 'right' });
      } else if (isCentro) {
        pdf.text(texto, currentX + coluna.width / 2, y + 5.2, { align: 'center' });
      } else {
        pdf.text(texto, currentX + 2, y + 5.2);
      }
      currentX += coluna.width;
    }
  });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(55, 65, 81);
  pdf.text(`Itens selecionados: ${itens.length}`, marginX, pageHeight - 10);
  pdf.text(`${pageIndex + 1}/${totalPages}`, pageWidth - marginX, pageHeight - 10, { align: 'right' });

  const fileName = String(tituloSeguro || 'cotacao-final')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]/g, '');
  return {
    pdf,
    fileName: `${fileName || 'cotacao-final'}.pdf`,
  };
};

export const gerarPdfCotacaoFinalSelecionada = async ({
  titulo,
  fornecedorNome,
  preVisualizacaoNome,
  itens,
  download = true,
}: GerarCotacaoFinalSelecionadaInput): Promise<CotacaoFinalPdfGerado> => {
  const { pdf, fileName } = montarDocumentoCotacaoFinalSelecionada({
    titulo,
    fornecedorNome,
    preVisualizacaoNome,
    itens,
  });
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
