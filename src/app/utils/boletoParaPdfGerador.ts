import { jsPDF } from 'jspdf';
import { LAB_INFO } from '../data/labInfo';
import { getSession } from './session';
import type { BoletoFebrabanDecodificado } from './boletoFebrabanParser';

export interface GerarBoletoPdfOptions {
  boleto: BoletoFebrabanDecodificado;
  beneficiario?: string;
  pagador?: string;
  unidadeNome?: string;
  tipoConta?: string;
  dataVencimentoOverride?: string; // YYYY-MM-DD
  valorOverride?: number;
  observacoes?: string;
}

// Tabela oficial Interleaved 2 of 5 (ITF / FEBRABAN): 0 = fino, 1 = largo
const ITF_PADROES: Record<string, string> = {
  '0': '00110',
  '1': '10001',
  '2': '01001',
  '3': '11000',
  '4': '00101',
  '5': '10100',
  '6': '01100',
  '7': '00011',
  '8': '10010',
  '9': '01010',
};

/**
 * Codifica uma sequência numérica de tamanho par (44 dígitos FEBRABAN) na sequência de barras/espaços ITF
 */
export const codificarBarrasItf = (
  codigo44: string
): Array<{ barra: boolean; largura: number }> => {
  const limpo = String(codigo44 || '').replace(/\D/g, '');
  const par = limpo.length % 2 === 0 ? limpo : `0${limpo}`;
  const elementos: Array<{ barra: boolean; largura: number }> = [];

  // Start code ITF: fino barra, fino espaço, fino barra, fino espaço
  elementos.push(
    { barra: true, largura: 1 },
    { barra: false, largura: 1 },
    { barra: true, largura: 1 },
    { barra: false, largura: 1 }
  );

  // Pares de dígitos intercalados (1º dígito = barras, 2º dígito = espaços)
  for (let i = 0; i < par.length; i += 2) {
    const p1 = ITF_PADROES[par[i]] || '00110';
    const p2 = ITF_PADROES[par[i + 1]] || '00110';
    for (let j = 0; j < 5; j += 1) {
      elementos.push({ barra: true, largura: p1[j] === '1' ? 3 : 1 });
      elementos.push({ barra: false, largura: p2[j] === '1' ? 3 : 1 });
    }
  }

  // Stop code ITF: largo barra, fino espaço, fino barra
  elementos.push(
    { barra: true, largura: 3 },
    { barra: false, largura: 1 },
    { barra: true, largura: 1 }
  );

  return elementos;
};

/**
 * Desenha o código de barras ITF vetorial em alta precisão diretamente no jsPDF
 */
const desenharCodigoBarrasItfPdf = (
  doc: jsPDF,
  codigo44: string,
  x: number,
  y: number,
  larguraAlvoMm = 103,
  alturaMm = 14
): void => {
  const elementos = codificarBarrasItf(codigo44);
  const totalUnidades = elementos.reduce((acc, el) => acc + el.largura, 0);
  if (totalUnidades <= 0) return;

  const moduloMm = larguraAlvoMm / totalUnidades;
  let cursorX = x;

  doc.setFillColor(0, 0, 0);
  for (const el of elementos) {
    const w = el.largura * moduloMm;
    if (el.barra) {
      doc.rect(cursorX, y, w, alturaMm, 'F');
    }
    cursorX += w;
  }
};

const formatarMoeda = (valor: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);

const formatarDataBr = (iso?: string): string => {
  if (!iso) return 'Contra Apresentação';
  const partes = String(iso).slice(0, 10).split('-');
  if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
  return iso;
};

/**
 * Gera o documento PDF A4 (Ficha de Compensação FEBRABAN) a partir de um boleto decodificado.
 */
export const gerarBoletoPdf = (options: GerarBoletoPdfOptions): jsPDF => {
  const { boleto } = options;
  if (!boleto?.valido || !boleto.codigoBarras44 || !boleto.linhaDigitavelFormatada) {
    throw new Error('Boleto inválido para geração de PDF.');
  }

  const session = getSession();
  const nomeLab = String(session?.matrizNome || LAB_INFO.nome).trim() || LAB_INFO.nome;
  const unidade = String(options.unidadeNome || '').trim();
  const pagador =
    String(options.pagador || '').trim() ||
    (unidade ? `${nomeLab} — Unidade ${unidade}` : nomeLab);
  const beneficiario =
    String(options.beneficiario || '').trim() ||
    (boleto.tipo === 'concessionaria'
      ? boleto.segmentoNome || 'Concessionária / Arrecadação'
      : 'Conforme registro bancário do título');
  const tipoConta =
    String(options.tipoConta || '').trim() ||
    boleto.tipoContaSugerido ||
    (boleto.tipo === 'concessionaria' ? 'Concessionária / Tributo' : 'Boleto Bancário');
  const dataVencimento = options.dataVencimentoOverride || boleto.dataVencimento;
  const valorFinal =
    typeof options.valorOverride === 'number' && options.valorOverride > 0
      ? options.valorOverride
      : Number(boleto.valor) || 0;
  const observacoes = String(options.observacoes || '').trim();

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 186mm

  const agora = new Date();
  const dataEmissaoStr = agora.toLocaleDateString('pt-BR');
  const horaEmissaoStr = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const tituloInstituicao =
    boleto.tipo === 'boleto_bancario'
      ? boleto.bancoNome || `Banco ${boleto.bancoCodigo}`
      : boleto.segmentoNome || 'Arrecadação / Concessionária';
  const codigoInstituicao =
    boleto.tipo === 'boleto_bancario'
      ? `${boleto.bancoCodigo}-${boleto.bancoDigito || '0'}`
      : `SEG-${boleto.segmentoCodigo || '8'}`;

  // =========================================================================
  // 1. RECIBO DO PAGADOR (PARTE SUPERIOR)
  // =========================================================================
  let y = 12;

  // Cabeçalho institucional discreto NF System
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, y, contentWidth, 14, 2, 2, 'F');
  doc.setFillColor(41, 82, 243);
  doc.rect(marginX, y + 12.5, contentWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('BOLETO PARA PAGAMENTO — RECIBO DO PAGADOR', marginX + 5, y + 6.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`${nomeLab} • Gerado via NF System em ${dataEmissaoStr} às ${horaEmissaoStr}`, marginX + 5, y + 10.6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(
    boleto.tipo === 'boleto_bancario' ? 'PADRÃO FEBRABAN (47 DÍGITOS)' : 'CONCESSIONÁRIA / TRIBUTO (48 DÍGITOS)',
    marginX + contentWidth - 5,
    y + 7.5,
    { align: 'right' }
  );

  y += 19;

  // Grade Resumo do Recibo do Pagador
  const desenharCelula = (
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    label: string,
    valorTexto: string,
    opts?: { bold?: boolean; alignRight?: boolean; fontSize?: number; fillBg?: [number, number, number] }
  ) => {
    if (opts?.fillBg) {
      doc.setFillColor(...opts.fillBg);
      doc.rect(cx, cy, cw, ch, 'F');
    }
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.rect(cx, cy, cw, ch);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), cx + 2, cy + 3.5);

    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(opts?.fontSize || 8.5);
    doc.setTextColor(15, 23, 42);
    const textoAjustado = doc.splitTextToSize(valorTexto || '—', cw - 4)[0] || '—';
    if (opts?.alignRight) {
      doc.text(textoAjustado, cx + cw - 2, cy + ch - 2.3, { align: 'right' });
    } else {
      doc.text(textoAjustado, cx + 2, cy + ch - 2.3);
    }
  };

  desenharCelula(marginX, y, 118, 11, 'Beneficiário / Emissor', `${beneficiario} (${tituloInstituicao})`, { bold: true });
  desenharCelula(marginX + 118, y, 34, 11, 'Vencimento', formatarDataBr(dataVencimento), {
    bold: true,
    alignRight: true,
    fillBg: [248, 250, 252],
  });
  desenharCelula(
    marginX + 152,
    y,
    34,
    11,
    'Valor do Documento',
    valorFinal > 0 ? formatarMoeda(valorFinal) : 'A definir no banco',
    { bold: true, alignRight: true, fontSize: 9.2, fillBg: [236, 253, 245] }
  );
  y += 11;

  desenharCelula(marginX, y, 118, 11, 'Pagador / Unidade', pagador, { bold: true });
  desenharCelula(marginX + 118, y, 34, 11, 'Categoria / Conta', tipoConta);
  desenharCelula(marginX + 152, y, 34, 11, 'Data Emissão PDF', dataEmissaoStr, { alignRight: true });
  y += 11;

  desenharCelula(marginX, y, contentWidth, 11, 'Linha Digitável', boleto.linhaDigitavelFormatada, {
    bold: true,
    fontSize: 9.2,
    fillBg: [248, 250, 252],
  });
  y += 15;

  // Caixa discreta de aviso de segurança
  doc.setFillColor(255, 251, 235);
  doc.setDrawColor(253, 230, 138);
  doc.roundedRect(marginX, y, contentWidth, 10, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(146, 64, 14);
  doc.text(
    'Aviso: Este PDF é uma representação visual estruturada a partir do código de barras/linha digitável informado.',
    marginX + 3,
    y + 4.3
  );
  doc.text(
    'Confira sempre o beneficiário, valor e vencimento no aplicativo do banco antes de confirmar o pagamento.',
    marginX + 3,
    y + 8
  );

  y += 18;

  // =========================================================================
  // LINHA PONTILHADA DE CORTE
  // =========================================================================
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([2, 1.5], 0);
  doc.line(marginX, y, marginX + contentWidth, y);
  doc.setLineDashPattern([], 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Corte na linha pontilhada — Ficha de Compensação', marginX + contentWidth, y - 1.5, {
    align: 'right',
  });

  y += 8;

  // =========================================================================
  // 2. FICHA DE COMPENSAÇÃO (PADRÃO FEBRABAN)
  // =========================================================================
  // Cabeçalho do Banco + Linha Digitável
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(marginX, y + 10, marginX + contentWidth, y + 10);

  // Nome Banco
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  const nomeBancoCurto = doc.splitTextToSize(tituloInstituicao, 46)[0] || tituloInstituicao;
  doc.text(nomeBancoCurto, marginX + 1, y + 7.2);

  // Separadores verticais do código do banco
  doc.line(marginX + 49, y + 1, marginX + 49, y + 10);
  doc.setFontSize(12);
  doc.text(codigoInstituicao, marginX + 59.5, y + 7.5, { align: 'center' });
  doc.line(marginX + 70, y + 1, marginX + 70, y + 10);

  // Linha Digitável em destaque à direita
  doc.setFont('courier', 'bold');
  doc.setFontSize(boleto.tipo === 'concessionaria' ? 8.6 : 9.4);
  doc.text(boleto.linhaDigitavelFormatada, marginX + contentWidth, y + 7.4, { align: 'right' });

  y += 10;

  // Corpo da Ficha de Compensação
  const colEsqW = 140;
  const colDirX = marginX + colEsqW;
  const colDirW = contentWidth - colEsqW; // 46mm

  // Linha 1: Local de Pagamento | Vencimento
  desenharCelula(
    marginX,
    y,
    colEsqW,
    11,
    'Local de Pagamento',
    'PAGÁVEL EM QUALQUER BANCO OU APLICATIVO BANCÁRIO ATÉ O VENCIMENTO',
    { bold: true, fontSize: 8 }
  );
  desenharCelula(colDirX, y, colDirW, 11, 'Vencimento', formatarDataBr(dataVencimento), {
    bold: true,
    alignRight: true,
    fontSize: 9.5,
    fillBg: [248, 250, 252],
  });
  y += 11;

  // Linha 2: Beneficiário | Código / Agência
  desenharCelula(marginX, y, colEsqW, 11, 'Beneficiário', beneficiario, { bold: true });
  desenharCelula(colDirX, y, colDirW, 11, 'Banco / Segmento', codigoInstituicao, {
    alignRight: true,
    bold: true,
  });
  y += 11;

  // Linha 3: Data Doc | Espécie | Moeda | Valor do Documento
  desenharCelula(marginX, y, 35, 11, 'Data do Documento', dataEmissaoStr);
  desenharCelula(marginX + 35, y, 45, 11, 'Tipo / Classificação', tipoConta);
  desenharCelula(marginX + 80, y, 30, 11, 'Espécie Moeda', 'R$ (BRL)');
  desenharCelula(marginX + 110, y, 30, 11, 'Modalidade', boleto.tipo === 'boleto_bancario' ? 'Bancário' : 'Arrecadação');
  desenharCelula(
    colDirX,
    y,
    colDirW,
    11,
    '(=) Valor do Documento',
    valorFinal > 0 ? formatarMoeda(valorFinal) : 'A definir',
    { bold: true, alignRight: true, fontSize: 9.8, fillBg: [236, 253, 245] }
  );
  y += 11;

  // Linha 4: Instruções (esquerda) + Blocos de valores (direita)
  const alturaInstrucoes = 33;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, colEsqW, alturaInstrucoes);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('INSTRUÇÕES / OBSERVAÇÕES', marginX + 2, y + 3.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  const linhasInstrucoes = [
    observacoes ? observacoes : `Referente a: ${tipoConta}`,
    `Código de Barras (44 dígitos): ${boleto.codigoBarras44}`,
    `Linha Digitável: ${boleto.linhaDigitavelFormatada}`,
    'Documento gerado eletronicamente pelo NF System para conferência e leitura bancária.',
  ];
  let yInst = y + 9;
  linhasInstrucoes.forEach((linha) => {
    const quebradas = doc.splitTextToSize(linha, colEsqW - 4);
    quebradas.slice(0, 2).forEach((q: string) => {
      if (yInst < y + alturaInstrucoes - 2) {
        doc.text(q, marginX + 2, yInst);
        yInst += 4.3;
      }
    });
  });

  desenharCelula(colDirX, y, colDirW, 11, '(-) Desconto / Abatimento', '', { alignRight: true });
  desenharCelula(colDirX, y + 11, colDirW, 11, '(+) Juros / Multa', '', { alignRight: true });
  desenharCelula(
    colDirX,
    y + 22,
    colDirW,
    11,
    '(=) Valor Cobrado',
    valorFinal > 0 ? formatarMoeda(valorFinal) : '',
    { bold: true, alignRight: true, fontSize: 9.5, fillBg: [248, 250, 252] }
  );

  y += alturaInstrucoes;

  // Linha 5: Pagador
  desenharCelula(marginX, y, contentWidth, 13, 'Pagador', pagador, { bold: true, fontSize: 8.8 });
  y += 18;

  // =========================================================================
  // 3. CÓDIGO DE BARRAS OFICIAL ITF (44 DÍGITOS) + AUTENTICAÇÃO MECÂNICA
  // =========================================================================
  desenharCodigoBarrasItfPdf(doc, boleto.codigoBarras44, marginX, y, 108, 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('AUTENTICAÇÃO MECÂNICA — FICHA DE COMPENSAÇÃO', marginX + contentWidth, y + 3, {
    align: 'right',
  });

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(boleto.codigoBarras44, marginX, y + 19);

  // Rodapé institucional
  const yRodape = 286;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(marginX, yRodape - 3, marginX + contentWidth, yRodape - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${nomeLab} • NF System — Conversor de Linha Digitável para Boleto PDF (Padrão FEBRABAN)`,
    marginX,
    yRodape
  );

  return doc;
};

/**
 * Monta um nome de arquivo padronizado para o PDF gerado
 */
export const montarNomeArquivoBoletoPdf = (options: GerarBoletoPdfOptions): string => {
  const dataRef = options.dataVencimentoOverride || options.boleto.dataVencimento;
  const dataPrefix = dataRef && /^\d{4}-\d{2}-\d{2}$/.test(dataRef)
    ? `${dataRef.slice(5, 7)}.${dataRef.slice(8, 10)}`
    : new Date().toISOString().slice(5, 10).replace('-', '.');

  const tipoLimpo = (
    options.tipoConta ||
    options.boleto.tipoContaSugerido ||
    options.boleto.bancoNome ||
    'BOLETO'
  )
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, 28);

  const unidadeLimpa = (options.unidadeNome || 'MATRIZ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, 20);

  const valor =
    typeof options.valorOverride === 'number' && options.valorOverride > 0
      ? options.valorOverride
      : Number(options.boleto.valor) || 0;

  const valorStr = valor > 0 ? ` - R$ ${valor.toFixed(2).replace('.', ',')}` : '';
  return `${dataPrefix} - ${tipoLimpo || 'BOLETO'} - ${unidadeLimpa || 'MATRIZ'}${valorStr}.pdf`;
};

/**
 * Gera um objeto File (application/pdf) pronto para upload no Supabase ou Web Share API
 */
export const gerarArquivoPdfBoleto = (options: GerarBoletoPdfOptions): File => {
  const doc = gerarBoletoPdf(options);
  const nomeArquivo = montarNomeArquivoBoletoPdf(options);
  const arrayBuffer = doc.output('arraybuffer');
  const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
  return new File([blob], nomeArquivo, { type: 'application/pdf' });
};

/**
 * Gera e dispara o download imediato do PDF do boleto
 */
export const baixarBoletoPdf = (options: GerarBoletoPdfOptions): string => {
  const doc = gerarBoletoPdf(options);
  const nomeArquivo = montarNomeArquivoBoletoPdf(options);
  doc.save(nomeArquivo);
  return nomeArquivo;
};
