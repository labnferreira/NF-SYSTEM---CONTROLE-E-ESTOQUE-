import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { EquipamentoPublico, StatusEquipamento } from '../types/equipamentos';
import { obterUrlConsultaPublica } from './etiquetaPatrimonioImpressao';

export type FichaTecnicaPdfOpcoes = {
  urlBasePublica?: string;
  incluirQrCode?: boolean;
};

const statusInfo: Record<
  StatusEquipamento,
  { label: string; cor: [number, number, number]; descricao: string }
> = {
  em_uso: {
    label: 'EM USO',
    cor: [16, 149, 93], // verde esmeralda
    descricao: 'Equipamento ativo e em operação regular.',
  },
  estoque: {
    label: 'DISPONÍVEL / ESTOQUE',
    cor: [37, 99, 235], // azul
    descricao: 'Equipamento funcional disponível para alocação.',
  },
  manutencao: {
    label: 'EM MANUTENÇÃO',
    cor: [217, 119, 6], // âmbar
    descricao: 'Equipamento em avaliação técnica ou reparo.',
  },
  inoperante: {
    label: 'INOPERANTE',
    cor: [234, 88, 12], // laranja forte
    descricao: 'Equipamento aguardando decisão de conserto ou baixa.',
  },
  baixado: {
    label: 'BAIXADO',
    cor: [71, 85, 105], // cinza ardósia
    descricao: 'Retirado oficialmente do inventário de ativos da empresa.',
  },
  descartado: {
    label: 'DESCARTADO ECOLOGICAMENTE',
    cor: [225, 29, 72], // rosa escuro / vermelho
    descricao: 'Encaminhado para descarte técnico e reciclagem ambiental.',
  },
  emprestado: {
    label: 'EMPRESTADO',
    cor: [147, 51, 234], // roxo
    descricao: 'Cedido temporariamente a terceiro ou parceiro externo.',
  },
  extraviado: {
    label: 'EXTRAVIADO',
    cor: [220, 38, 38], // vermelho
    descricao: 'Paradeiro não localizado em auditoria física.',
  },
};

const formatarDataPtBr = (dataIso?: string): string => {
  if (!dataIso) return '-';
  try {
    const limpa = dataIso.includes('T') ? dataIso : `${dataIso}T12:00:00`;
    const d = new Date(limpa);
    if (isNaN(d.getTime())) return dataIso;
    return d.toLocaleDateString('pt-BR');
  } catch {
    return dataIso;
  }
};

const formatarMoeda = (valor?: number): string => {
  if (typeof valor !== 'number' || isNaN(valor)) return '-';
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

/**
 * Desenha uma página individual de Ficha Técnica dentro de uma instância jsPDF
 */
export const desenharFichaTecnicaNoDoc = async (
  pdf: jsPDF,
  eq: EquipamentoPublico,
  paginaAtual: number = 1,
  totalPaginas: number = 1,
  opcoes?: FichaTecnicaPdfOpcoes,
) => {
  const pageWidth = pdf.internal.pageSize.getWidth(); // 210 mm
  const pageHeight = pdf.internal.pageSize.getHeight(); // 297 mm
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182 mm

  // Paleta de cores corporativa
  const corPrimaria: [number, number, number] = [15, 23, 42]; // Slate-900
  const corSecundaria: [number, number, number] = [30, 41, 59]; // Slate-800
  const corBorda: [number, number, number] = [226, 232, 240]; // Slate-200
  const corFundoCard: [number, number, number] = [248, 250, 252]; // Slate-50
  const corTextoEscuro: [number, number, number] = [15, 23, 42];
  const corTextoMutado: [number, number, number] = [100, 116, 139]; // Slate-500

  let currentY = 12;

  // ── 1. CABEÇALHO CORPORATIVO ──────────────────────────────────────────────
  const headerHeight = 24;
  pdf.setFillColor(...corPrimaria);
  pdf.roundedRect(marginX, currentY, contentWidth, headerHeight, 3, 3, 'F');

  // Adiciona Logo se existir (tentativa segura)
  let logoOffset = 0;
  if (eq.logoUrl && eq.logoUrl.startsWith('data:image')) {
    try {
      const imgProps = pdf.getImageProperties(eq.logoUrl);
      const aspect = imgProps.width / imgProps.height;
      const logoW = Math.min(22, 16 * aspect);
      const logoH = logoW / aspect;
      const logoY = currentY + (headerHeight - logoH) / 2;
      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(marginX + 4, currentY + 3, 26, 18, 2, 2, 'F');
      pdf.addImage(eq.logoUrl, 'PNG', marginX + 5, logoY, logoW, logoH);
      logoOffset = 28;
    } catch {
      logoOffset = 0;
    }
  }

  // Título e Nome da Empresa
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.text('FICHA TÉCNICA DO PRODUTO & PRONTUÁRIO PATRIMONIAL', marginX + 6 + logoOffset, currentY + 9);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(203, 213, 225);
  const empresaTexto = eq.empresaNome || 'Sistema de Controle de Bens & Rastreabilidade';
  pdf.text(empresaTexto, marginX + 6 + logoOffset, currentY + 15);

  const agoraTexto = `Emissão: ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  pdf.setFontSize(7.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(agoraTexto, marginX + contentWidth - 4, currentY + 20, { align: 'right' });

  currentY += headerHeight + 5;

  // ── 2. CARD DO CÓDIGO DE PATRIMÔNIO, STATUS E QR CODE ─────────────────────
  const cardPatrimonioH = 28;
  pdf.setFillColor(...corFundoCard);
  pdf.setDrawColor(...corBorda);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(marginX, currentY, contentWidth, cardPatrimonioH, 3, 3, 'FD');

  // Código de Patrimônio
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(...corTextoMutado);
  pdf.text('CÓDIGO DE PATRIMÔNIO', marginX + 5, currentY + 7);

  pdf.setFont('courier', 'bold');
  pdf.setFontSize(18);
  pdf.setTextColor(...corPrimaria);
  pdf.text(eq.patrimonio, marginX + 5, currentY + 16);

  // Status Badge
  const stInfo = statusInfo[eq.status] || statusInfo.em_uso;
  pdf.setFillColor(...stInfo.cor);
  pdf.roundedRect(marginX + 5, currentY + 19, 52, 6, 1.5, 1.5, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text(stInfo.label, marginX + 31, currentY + 23.3, { align: 'center' });

  // Detalhe central: Categoria e Nome do Equipamento
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(...corTextoEscuro);
  const descLinhas = pdf.splitTextToSize(eq.descricao || 'Equipamento Sem Descrição', 78);
  pdf.text(descLinhas[0] || '', marginX + 65, currentY + 10);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...corTextoMutado);
  pdf.text(`Categoria: ${(eq.categoria || 'Geral').toUpperCase()}`, marginX + 65, currentY + 16);
  if (eq.local) {
    pdf.text(`Alocação: ${eq.local}`, marginX + 65, currentY + 22);
  }

  // QR Code de Autenticação / Rastreabilidade
  if (opcoes?.incluirQrCode !== false) {
    try {
      const urlConsulta = obterUrlConsultaPublica(eq.patrimonio, opcoes?.urlBasePublica);
      const qrDataUrl = await QRCode.toDataURL(urlConsulta, {
        margin: 1,
        width: 140,
        errorCorrectionLevel: 'M',
      });
      const qrSize = 22;
      const qrX = marginX + contentWidth - qrSize - 4;
      const qrY = currentY + 3;

      pdf.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.setTextColor(...corTextoMutado);
      pdf.text('Escanear p/ Ficha', qrX + qrSize / 2, qrY + qrSize + 2.5, { align: 'center' });
    } catch (err) {
      console.warn('Erro ao embutir QR Code no PDF:', err);
    }
  }

  currentY += cardPatrimonioH + 5;

  // ── 3. SEÇÃO: IDENTIFICAÇÃO E RESPONSABILIDADE ────────────────────────────
  const drawSecaoTitulo = (titulo: string, yPos: number): number => {
    pdf.setFillColor(...corSecundaria);
    pdf.rect(marginX, yPos, 2.5, 5.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(...corPrimaria);
    pdf.text(titulo, marginX + 5, yPos + 4.2);
    return yPos + 8;
  };

  currentY = drawSecaoTitulo('1. IDENTIFICAÇÃO E ATRIBUIÇÃO DE RESPONSABILIDADE', currentY);

  const cardRespY = currentY;
  const colW = (contentWidth - 6) / 3;

  const camposIdentificacao = [
    { label: 'RESPONSÁVEL PELO APARELHO', valor: eq.responsavelNome || 'Não atribuído', destaque: true },
    { label: 'LOCALIZAÇÃO ATUAL', valor: eq.local || 'Matriz' },
    { label: 'SETOR / DEPARTAMENTO', valor: eq.setor || 'Geral' },
    { label: 'MARCA / FABRICANTE', valor: eq.marca || '-' },
    { label: 'MODELO DO APARELHO', valor: eq.modelo || '-' },
    { label: 'NÚMERO DE SÉRIE / CHAVE', valor: eq.numeroSerie || '-', mono: true },
  ];

  const itemHeight = 12;
  camposIdentificacao.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = marginX + col * (colW + 3);
    const y = cardRespY + row * (itemHeight + 2);

    pdf.setFillColor(c.destaque ? 241 : 248, c.destaque ? 245 : 250, c.destaque ? 249 : 252);
    pdf.setDrawColor(c.destaque ? 199 : 226, c.destaque ? 210 : 232, c.destaque ? 254 : 240);
    pdf.roundedRect(x, y, colW, itemHeight, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(c.destaque ? 30 : 100, c.destaque ? 58 : 116, c.destaque ? 138 : 139);
    pdf.text(c.label, x + 2.5, y + 4.2);

    pdf.setFont(c.mono ? 'courier' : 'helvetica', c.destaque ? 'bold' : 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...corTextoEscuro);
    const textoLimpo = pdf.splitTextToSize(c.valor, colW - 5);
    pdf.text(textoLimpo[0] || '-', x + 2.5, y + 8.8);
  });

  currentY += itemHeight * 2 + 7;

  // ── 4. SEÇÃO: DADOS DE AQUISIÇÃO E GARANTIA ───────────────────────────────
  currentY = drawSecaoTitulo('2. DADOS DE AQUISIÇÃO, FORNECEDOR E GARANTIA', currentY);

  const camposAquisicao = [
    { label: 'DATA DE AQUISIÇÃO', valor: formatarDataPtBr(eq.dataAquisicao) },
    { label: 'VALOR PATRIMONIAL', valor: formatarMoeda(eq.valorAquisicao) },
    { label: 'VIGÊNCIA DA GARANTIA', valor: formatarDataPtBr(eq.garantiaAte) },
    { label: 'FORNECEDOR', valor: eq.fornecedor || '-' },
    { label: 'NOTA FISCAL (NF)', valor: eq.notaFiscal || '-' },
    { label: 'CADASTRO NO SISTEMA', valor: formatarDataPtBr(eq.criadoEm) },
  ];

  const cardAqY = currentY;
  camposAquisicao.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = marginX + col * (colW + 3);
    const y = cardAqY + row * (itemHeight + 2);

    pdf.setFillColor(...corFundoCard);
    pdf.setDrawColor(...corBorda);
    pdf.roundedRect(x, y, colW, itemHeight, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(...corTextoMutado);
    pdf.text(c.label, x + 2.5, y + 4.2);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...corTextoEscuro);
    const textoLimpo = pdf.splitTextToSize(c.valor, colW - 5);
    pdf.text(textoLimpo[0] || '-', x + 2.5, y + 8.8);
  });

  currentY += itemHeight * 2 + 7;

  // ── 5. SEÇÃO: ESPECIFICAÇÕES TÉCNICAS DO PRODUTO ───────────────────────────
  currentY = drawSecaoTitulo('3. ESPECIFICAÇÕES TÉCNICAS DO PRODUTO', currentY);

  const specs = Object.entries(eq.especificacoes || {}).filter(([_, val]) => val && String(val).trim());

  if (specs.length === 0) {
    pdf.setFillColor(...corFundoCard);
    pdf.setDrawColor(...corBorda);
    pdf.roundedRect(marginX, currentY, contentWidth, 12, 2, 2, 'FD');
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...corTextoMutado);
    pdf.text('Nenhuma especificação técnica adicional cadastrada para este item.', marginX + 6, currentY + 7.5);
    currentY += 16;
  } else {
    const halfW = (contentWidth - 4) / 2;
    const specRowH = 8.5;

    specs.forEach(([chave, valor], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = marginX + col * (halfW + 4);
      const y = currentY + row * (specRowH + 1.5);

      pdf.setFillColor(...corFundoCard);
      pdf.setDrawColor(...corBorda);
      pdf.roundedRect(x, y, halfW, specRowH, 1.5, 1.5, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(...corSecundaria);
      pdf.text(chave, x + 3, y + 5.5);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(...corTextoEscuro);
      const valQuebrado = pdf.splitTextToSize(String(valor), halfW - 48);
      pdf.text(valQuebrado[0] || '-', x + halfW - 3, y + 5.5, { align: 'right' });
    });

    const totalLinhasSpecs = Math.ceil(specs.length / 2);
    currentY += totalLinhasSpecs * (specRowH + 1.5) + 5;
  }

  // ── 6. SEÇÃO: SITUAÇÃO PATRIMONIAL / BAIXA OU DESCARTE (SE HOUVER) ─────────
  if (eq.dadosBaixa || eq.dadosDescarte || eq.observacoes) {
    currentY = drawSecaoTitulo('4. SITUAÇÃO PATRIMONIAL, BAIXA OU DESCARTE', currentY);

    if (eq.dadosBaixa) {
      const baixaH = 18;
      pdf.setFillColor(254, 242, 242);
      pdf.setDrawColor(254, 202, 202);
      pdf.roundedRect(marginX, currentY, contentWidth, baixaH, 2, 2, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(153, 27, 27);
      pdf.text(
        `BAIXA PATRIMONIAL CONCLUÍDA EM ${formatarDataPtBr(eq.dadosBaixa.dataBaixa)} | RESPONSÁVEL: ${eq.dadosBaixa.responsavel || '-'}`,
        marginX + 4,
        currentY + 5.5,
      );

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(127, 29, 29);
      const laudoTxt = `Motivo: ${eq.dadosBaixa.motivo} — Laudo Técnico: ${eq.dadosBaixa.laudoTecnico || '-'}`;
      const laudoLinhas = pdf.splitTextToSize(laudoTxt, contentWidth - 8);
      pdf.text(laudoLinhas.slice(0, 2), marginX + 4, currentY + 11);

      currentY += baixaH + 3;
    }

    if (eq.dadosDescarte) {
      const descH = 18;
      pdf.setFillColor(255, 241, 242);
      pdf.setDrawColor(254, 205, 211);
      pdf.roundedRect(marginX, currentY, contentWidth, descH, 2, 2, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(159, 18, 57);
      pdf.text(
        `DESCARTE TÉCNICO & AMBIENTAL EM ${formatarDataPtBr(eq.dadosDescarte.dataDescarte)} | DESTINATÁRIO: ${eq.dadosDescarte.destinatario || '-'}`,
        marginX + 4,
        currentY + 5.5,
      );

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(136, 19, 55);
      const descTxt = `Certificado: ${eq.dadosDescarte.certificadoDestinacao || 'N/A'} — Conformidade: PNRS Lei 12.305/2010 e ABNT NBR 16156.`;
      pdf.text(descTxt, marginX + 4, currentY + 11);

      currentY += descH + 3;
    }

    if (eq.observacoes) {
      pdf.setFillColor(...corFundoCard);
      pdf.setDrawColor(...corBorda);
      pdf.roundedRect(marginX, currentY, contentWidth, 11, 1.5, 1.5, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(...corTextoMutado);
      pdf.text('OBSERVAÇÕES ADICIONAIS:', marginX + 3, currentY + 4.5);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(...corTextoEscuro);
      const obsLinhas = pdf.splitTextToSize(eq.observacoes, contentWidth - 8);
      pdf.text(obsLinhas[0] || '', marginX + 3, currentY + 8.5);
      currentY += 14;
    }
  }

  // ── 7. RODAPÉ INSTITUCIONAL & AUTENTICIDADE DIGITAL ────────────────────────
  const footerY = pageHeight - 14;
  pdf.setDrawColor(...corBorda);
  pdf.setLineWidth(0.3);
  pdf.line(marginX, footerY - 2, marginX + contentWidth, footerY - 2);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(...corTextoMutado);
  pdf.text(
    'Ficha Técnica gerada eletronicamente pelo Sistema de Controle de Bens e Rastreabilidade entre Matriz e Unidades.',
    marginX,
    footerY + 2.5,
  );

  const hashAutenticidade = `AUTENTICIDADE: ${eq.patrimonio}-${(eq.numeroSerie || 'SN').slice(0, 6).toUpperCase()}-${new Date().getFullYear()}`;
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(7);
  pdf.text(hashAutenticidade, marginX + contentWidth, footerY + 2.5, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.text(
    `Página ${paginaAtual} de ${totalPaginas} • Documento Oficial para fins de Inventário, Auditoria e Suporte Técnico`,
    marginX,
    footerY + 7,
  );
};

/**
 * Cria o documento PDF da Ficha Técnica Oficial de um Equipamento
 */
export const criarFichaTecnicaEquipamentoPdf = async (
  eq: EquipamentoPublico,
  opcoes?: FichaTecnicaPdfOpcoes,
): Promise<jsPDF> => {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await desenharFichaTecnicaNoDoc(pdf, eq, 1, 1, opcoes);
  return pdf;
};

/**
 * Dispara o download imediato da Ficha Técnica do Equipamento em formato PDF
 */
export const baixarFichaTecnicaEquipamentoPdf = async (
  eq: EquipamentoPublico,
  opcoes?: FichaTecnicaPdfOpcoes,
): Promise<string> => {
  const pdf = await criarFichaTecnicaEquipamentoPdf(eq, opcoes);
  const nomeArquivo = `Ficha_Tecnica_Patrimonio_${eq.patrimonio.replace(/[^\w-]/g, '_')}.pdf`;
  pdf.save(nomeArquivo);
  return nomeArquivo;
};

/**
 * Gera e retorna o URL Blob do PDF para abertura em nova aba / visualização direta
 */
export const obterBlobUrlFichaTecnicaPdf = async (
  eq: EquipamentoPublico,
  opcoes?: FichaTecnicaPdfOpcoes,
): Promise<string> => {
  const pdf = await criarFichaTecnicaEquipamentoPdf(eq, opcoes);
  const blob = pdf.output('blob');
  return URL.createObjectURL(blob);
};

/**
 * Exporta em lote TODAS as Fichas Técnicas dos equipamentos cadastrados em um único arquivo PDF
 */
export const exportarTodasFichasTecnicasPdf = async (
  equipamentos: EquipamentoPublico[],
  opcoes?: FichaTecnicaPdfOpcoes,
): Promise<string> => {
  if (!equipamentos || equipamentos.length === 0) {
    throw new Error('Nenhum equipamento disponível para exportar fichas técnicas.');
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const total = equipamentos.length;

  for (let i = 0; i < total; i++) {
    if (i > 0) {
      pdf.addPage();
    }
    await desenharFichaTecnicaNoDoc(pdf, equipamentos[i], i + 1, total, opcoes);
  }

  const dataAtual = new Date().toISOString().slice(0, 10);
  const nomeArquivo = `Dossie_Fichas_Tecnicas_Patrimonios_${dataAtual}.pdf`;
  pdf.save(nomeArquivo);
  return nomeArquivo;
};
