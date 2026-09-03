import { jsPDF } from 'jspdf';
import {
  defaultCotacaoPdfConfig,
  type CotacaoPdfConfig,
  type CotacaoSubgrupo,
} from '../types/cotacao';
import { formatarRotuloNumeroCotacao } from './cotacaoNumero';

// ─── Configurações de capacidade por página ───────────────────────────────────
// Aumentado de 6 para 12 itens por página
export const COTACAO_PDF_ITENS_POR_PAGINA = 12;

export type MatrizPdfInfo = {
  nome?: string;
  cidade?: string;
  cnpj?: string;
  logoUrl?: string;
};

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

export const gerarPdfCotacaoSubgrupo = (
  subgrupo: CotacaoSubgrupo,
  config: CotacaoPdfConfig,
  matrizInfo?: MatrizPdfInfo,
) => {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth  = pdf.internal.pageSize.getWidth();   // 210 mm
  const pageHeight = pdf.internal.pageSize.getHeight();  // 297 mm

  const tituloBase          = String(config.titulo || '').trim() || defaultCotacaoPdfConfig.titulo;
  const numeroCotacaoLabel  = formatarRotuloNumeroCotacao(config.numeroCotacao || defaultCotacaoPdfConfig.numeroCotacao);
  const itens               = subgrupo.grupos;
  const itensPorPagina      = COTACAO_PDF_ITENS_POR_PAGINA;
  const totalPaginas        = Math.max(1, Math.ceil(Math.max(itens.length, 1) / itensPorPagina));

  // ─── Paleta de cores (fiel à imagem de referência) ────────────────────────
  const azulHeader  = [58, 80, 155]   as const;  // azul escuro do cabeçalho
  const azulCard    = [72, 95, 175]   as const;  // azul do card de logo
  const cinzaFundo  = [225, 229, 240] as const;  // fundo cinza da área de itens
  const branco      = [255, 255, 255] as const;
  const textoAzul   = [58, 80, 155]   as const;  // texto nas linhas
  const textoClaro  = [120, 140, 200] as const;  // texto secundário / placeholder
  const azulTotal   = [58, 80, 155]   as const;  // barra Total
  const rodapeCor   = [58, 80, 155]   as const;  // cor do texto do rodapé

  // ─── Dimensões da página (margens reduzidas para 10 mm) ───────────────────
  const margemH     = 10;  // margem horizontal (esq/dir)
  const margemTop   = 8;   // margem superior
  const headerH     = 34;  // altura do cabeçalho azul limpo

  // ─── Área do card de conteúdo ─────────────────────────────────────────────
  const cardX   = margemH;
  const cardY   = headerH + 6;
  const cardW   = pageWidth - margemH * 2;
  const cardR   = 6; // raio dos cantos

  // ─── Linhas da tabela ─────────────────────────────────────────────────────
  const innerPad    = 5;    // padding interno do card
  const headerRowH  = 10;   // linha de cabeçalho Nº/Descrição
  const rowH        = 8.5;  // altura de cada linha de item (compacta)
  const rowGap      = 1.5;  // espaço entre linhas
  const numColW     = 16;   // largura da coluna Nº
  const totalBarH   = 11;   // barra Total
  const rodapeH     = 32;   // área do rodapé abaixo do card
  const footerAreaH = 10;   // linha de paginação no final da página

  // Calcula quantas linhas realmente cabem na área útil
  // Área disponível = pageHeight - headerH - 8(gap) - padding - totalBar - rodapeH - footer
  // Essa é a área usada pelas linhas da tabela
  const areaLinhas =
    pageHeight
    - cardY           // topo do card
    - innerPad * 2    // padding top + bottom do card
    - headerRowH      // header de colunas
    - totalBarH       // barra Total
    - rodapeH         // rodapé com texto
    - footerAreaH;    // numeração de página

  // Posição Y dentro do card onde as linhas de item começam
  const tabelaInicioY = cardY + innerPad + headerRowH + 2;

  // ─── Funções auxiliares ───────────────────────────────────────────────────

  const drawRoundedFill = (x: number, y: number, w: number, h: number, r: number, color: readonly [number, number, number]) => {
    pdf.setFillColor(...color);
    pdf.roundedRect(x, y, w, h, r, r, 'F');
  };

  const drawPage = (pageIndex: number) => {
    if (pageIndex > 0) pdf.addPage();

    // ── Fundo branco ──────────────────────────────────────────────────────────
    pdf.setFillColor(...branco);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');

    // ── Cabeçalho azul ────────────────────────────────────────────────────────
    pdf.setFillColor(...azulHeader);
    pdf.rect(0, 0, pageWidth, headerH, 'F');

    // Título da cotação (grande, à esquerda)
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...branco);
    pdf.setFontSize(22);
    pdf.text(tituloBase, margemH, 18);

    // Número da cotação (menor, abaixo do título)
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(200, 210, 240);
    pdf.text(numeroCotacaoLabel, margemH, 25);

    // ── Card cinza de fundo (área de conteúdo) ────────────────────────────────
    const pageItems = itens.slice(pageIndex * itensPorPagina, pageIndex * itensPorPagina + itensPorPagina);
    const rowCount = pageItems.length; // render only existing items

    // Rodapé fixado na parte inferior da página A4
    const temMatriz = matrizInfo && (matrizInfo.nome || matrizInfo.cidade || matrizInfo.cnpj || matrizInfo.logoUrl);
    const rodapeBoxH = temMatriz ? 48 : 24;
    const rodapeY   = pageHeight - footerAreaH - rodapeBoxH - 2;
    const contentH  = rodapeY - cardY - 4;

    drawRoundedFill(cardX, cardY, cardW, contentH, cardR, cinzaFundo);

    // ── Linha de cabeçalho da tabela (Nº / Descrição) ─────────────────────────
    const headerRowY = cardY + innerPad;
    drawRoundedFill(cardX + innerPad, headerRowY, cardW - innerPad * 2, headerRowH, 4, branco);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(...textoAzul);
    const numColX = cardX + innerPad + 5;
    const descColX = numColX + numColW;
    pdf.text('Nº', numColX, headerRowY + headerRowH * 0.65);
    pdf.text('Descrição', descColX, headerRowY + headerRowH * 0.65);

    // ── Linhas de itens ───────────────────────────────────────────────────────
    let linhaY = tabelaInicioY;

    for (let i = 0; i < rowCount; i += 1) {
      drawRoundedFill(cardX + innerPad, linhaY, cardW - innerPad * 2, rowH, 3, branco);

      const item   = pageItems[i];
      const numero = String(pageIndex * itensPorPagina + i + 1).padStart(2, '0');

      pdf.setFontSize(8);
      if (item) {
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...textoAzul);
        pdf.text(numero, numColX, linhaY + rowH * 0.65);
        const qtdPrefixo      = item.quantidadeSolicitada ? `${item.quantidadeSolicitada} ${item.unidade || 'UN'} - ` : '';
        const descricao       = `${qtdPrefixo}${String(item.nome || '').trim() || 'Descrição do serviço ou item.'}`;
        const maxDescChars    = Math.floor((cardW - innerPad * 2 - numColW - 8) / 2.1);
        const descricaoCortada = descricao.length > maxDescChars ? `${descricao.slice(0, maxDescChars)}...` : descricao;
        pdf.text(descricaoCortada, descColX, linhaY + rowH * 0.65);
      }

      linhaY += rowH + rowGap;
    }

    // ── Barra "Total" ─────────────────────────────────────────────────────────
    const totalBarY = linhaY + 2;
    drawRoundedFill(cardX + innerPad, totalBarY, cardW - innerPad * 2, totalBarH, 4, azulTotal);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(...branco);
    pdf.text('Total:', cardX + innerPad + 6, totalBarY + totalBarH * 0.68);

    const totalTexto = `${pageItems.length} iten${pageItems.length !== 1 ? 's' : ''}`;
    pdf.setFont('helvetica', 'normal');
    pdf.text(
      totalTexto,
      cardX + cardW - innerPad - 6,
      totalBarY + totalBarH * 0.68,
      { align: 'right' },
    );

    // ── Rodapé com texto de solicitação e Informações da Matriz ───────────────
    pdf.setFillColor(220, 228, 247);
    pdf.roundedRect(cardX, rodapeY, cardW, rodapeBoxH, cardR, cardR, 'F');

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(...rodapeCor);
    const rodapeTexto =
      'Solicitamos o encaminhamento do orçamento comercial para os itens acima, contemplando os respectivos\n' +
      'valores, quantidades para aquisição, prazos de entrega e condições de pagamento.';
    pdf.text(rodapeTexto, cardX + 6, rodapeY + 7, {
      maxWidth: cardW - 12,
      lineHeightFactor: 1.35,
    });

    if (temMatriz) {
      // Linha separadora sutil
      pdf.setDrawColor(200, 210, 240);
      pdf.setLineWidth(0.3);
      pdf.line(cardX + 6, rodapeY + 17, cardX + cardW - 6, rodapeY + 17);

      let infoX = cardX + 6;
      const maxW = 65;
      const maxH = 26;
      const logoY = rodapeY + 19;

      if (matrizInfo.logoUrl) {
        try {
          const imgProps = pdf.getImageProperties(matrizInfo.logoUrl);
          const ratio = Math.min(maxW / imgProps.width, maxH / imgProps.height);
          const renderW = imgProps.width * ratio;
          const renderH = imgProps.height * ratio;
          const renderY = logoY + (maxH - renderH) / 2;
          pdf.addImage(matrizInfo.logoUrl, infoX, renderY, renderW, renderH);
          infoX += renderW + 6;
        } catch {
          pdf.addImage(matrizInfo.logoUrl, infoX, logoY, 45, 18);
          infoX += 50;
        }
      }

      let textY = logoY + 6;
      if (matrizInfo.nome) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(...rodapeCor);
        pdf.text(String(matrizInfo.nome).trim(), infoX, textY);
        textY += 4.5;
      }

      const detalhes: string[] = [];
      if (matrizInfo.cidade) detalhes.push(String(matrizInfo.cidade).trim());
      if (matrizInfo.cnpj) detalhes.push(`CNPJ: ${String(matrizInfo.cnpj).trim()}`);

      if (detalhes.length > 0) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(80, 100, 160);
        pdf.text(detalhes.join('  •  '), infoX, textY);
      }
    }

    // ── Numeração de páginas ──────────────────────────────────────────────────
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...textoClaro);
    pdf.text(
      `${pageIndex + 1} / ${totalPaginas}`,
      pageWidth - margemH,
      pageHeight - 5,
      { align: 'right' },
    );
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
