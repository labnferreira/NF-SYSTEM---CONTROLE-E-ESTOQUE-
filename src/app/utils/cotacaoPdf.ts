import { jsPDF } from 'jspdf';
import {
  defaultCotacaoPdfConfig,
  type CotacaoPdfConfig,
  type CotacaoSubgrupo,
} from '../types/cotacao';
import { formatarRotuloNumeroCotacao } from './cotacaoNumero';

export const COTACAO_PDF_ITENS_POR_PAGINA = 6;

const normalizarNomeArquivoPdf = (value: string) =>
  String(value || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

export const gerarPdfCotacaoSubgrupo = (subgrupo: CotacaoSubgrupo, config: CotacaoPdfConfig) => {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const tituloBase = String(config.titulo || '').trim() || defaultCotacaoPdfConfig.titulo;
  const numeroCotacaoLabel = formatarRotuloNumeroCotacao(config.numeroCotacao || defaultCotacaoPdfConfig.numeroCotacao);
  const itens = subgrupo.grupos;
  const itensPorPagina = COTACAO_PDF_ITENS_POR_PAGINA;
  const totalPaginas = Math.max(1, Math.ceil(Math.max(itens.length, 1) / itensPorPagina));

  const azul = [68, 88, 160] as const;
  const fundoCard = [233, 238, 252] as const;
  const branco = [255, 255, 255] as const;
  const textoAzul = [72, 86, 140] as const;
  const headerHeight = 54;
  const cardX = 15;
  const cardY = 64;
  const cardW = pageWidth - 30;
  const cardH = 42;
  const rowX = 20;
  const rowW = pageWidth - 40;
  const headerRowY = 120;
  const firstRowY = 137;
  const rowH = 11;
  const rowGap = 4.5;
  const descriptionX = 39;

  const drawPage = (pageIndex: number) => {
    if (pageIndex > 0) pdf.addPage();

    pdf.setFillColor(...branco);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');

    pdf.setFillColor(...azul);
    pdf.rect(0, 0, pageWidth, headerHeight, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...branco);
    pdf.setFontSize(16);
    pdf.text(tituloBase, 15, 20);
    pdf.setFontSize(11);
    pdf.setFont('helvetica', 'normal');
    pdf.text(numeroCotacaoLabel, 15, 29);

    pdf.setFillColor(...fundoCard);
    pdf.roundedRect(cardX, cardY, cardW, cardH, 5, 5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(...textoAzul);
    pdf.text('Pré-visualização', cardX + 6, cardY + 11);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.text('Esta cotação foi emitida para solicitação de proposta comercial junto aos fornecedores.', cardX + 6, cardY + 22);
    pdf.text('Solicitamos o envio dos valores e demais condições comerciais referentes aos itens abaixo.', cardX + 6, cardY + 31);

    pdf.setFillColor(...branco);
    pdf.roundedRect(rowX, headerRowY, rowW, rowH, 4, 4, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...textoAzul);
    pdf.text('Nº', 24, headerRowY + 7);
    pdf.text('Descrição', descriptionX, headerRowY + 7);

    const pageItems = itens.slice(pageIndex * itensPorPagina, pageIndex * itensPorPagina + itensPorPagina);
    const rowCount = Math.max(pageItems.length, 6);

    for (let i = 0; i < rowCount; i += 1) {
      const y = firstRowY + i * (rowH + rowGap);
      pdf.setFillColor(...branco);
      pdf.roundedRect(rowX, y, rowW, rowH, 4, 4, 'F');

      const item = pageItems[i];
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...textoAzul);

      const numero = String(pageIndex * itensPorPagina + i + 1).padStart(2, '0');

      if (item) {
        pdf.text(numero, 24, y + 7);
        const descricao = String(item.nome || 'Descrição do serviço ou item.').trim() || 'Descrição do serviço ou item.';
        const descricaoCortada = descricao.length > 72 ? `${descricao.slice(0, 72)}...` : descricao;
        pdf.text(descricaoCortada, descriptionX, y + 7);
      }
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(...textoAzul);
    pdf.text(`${pageIndex + 1}/${totalPaginas}`, pageWidth - 15, pageHeight - 12, { align: 'right' });
  };

  for (let page = 0; page < totalPaginas; page += 1) {
    drawPage(page);
  }

  const nomeArquivoBase =
    String(subgrupo.nome || '').trim() ||
    tituloBase ||
    String(config.nomeArquivoPrefixo || '').trim() ||
    defaultCotacaoPdfConfig.nomeArquivoPrefixo;
  const nomeArquivo = normalizarNomeArquivoPdf(nomeArquivoBase) || 'cotacao';
  pdf.save(`${nomeArquivo}.pdf`);
};
