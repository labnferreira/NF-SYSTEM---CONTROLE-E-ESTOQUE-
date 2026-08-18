import type { CotacaoFornecedorPdfLayout, PadraoFabricanteLayout } from '../../utils/cotacaoFornecedoresApi';
import {
  extrairTokens,
  parsearLinhaEditavelParaItem,
} from './LinhaParaItemParser';
import type { CotacaoFinalItemPreco } from '../../types/cotacao';

export type PreviaTreinamentoFornecedor = {
  layout: CotacaoFornecedorPdfLayout;
  itensExemplo: CotacaoFinalItemPreco[];
  confianca: 'alta' | 'media' | 'baixa';
  diagnostico: string[];
};

export const treinarLayoutPdfFornecedor = (
  linhas: { texto: string }[],
  nomeArquivo?: string,
): PreviaTreinamentoFornecedor => {
  const diagnostico: string[] = [];
  const linhasNaoVazias = (linhas || [])
    .map((l) => String(l.texto || '').trim())
    .filter((t) => t.length > 5);

  let contagemSufixoHifen = 0;
  let contagemColunaIsolada = 0;
  let contagemRotuloExplicito = 0;
  let contagemParenteses = 0;
  let contagemCBarra = 0;
  let contagemTestes = 0;
  let contagemEspacosDuplos = 0;
  let contagemPipes = 0;
  let contagemBarras = 0;

  const linhasProdutos = linhasNaoVazias.filter((texto) => {
    const tokens = extrairTokens(texto);
    const moedas = tokens.filter((t) => t.tipo === 'moeda');
    const numeros = tokens.filter((t) => t.tipo === 'numero');
    return moedas.length > 0 || (numeros.length >= 2 && texto.length > 15);
  });

  const amostra = linhasProdutos.slice(0, 30);

  for (const texto of amostra) {
    if (/\b(?:MARCA|FABRICANTE|FAB|LAB)\s*[:\-\/=]/i.test(texto)) {
      contagemRotuloExplicito++;
    }
    if (/[\(\[]\s*[A-Z0-9À-ÿ\s]{2,20}\s*[\)\]]/i.test(texto)) {
      contagemParenteses++;
    }
    if (/\s*(?:[-–—]|::)\s*[A-Z0-9À-ÿ&.\s]{2,40}\s*(?:R\$|\d|$)/i.test(texto)) {
      contagemSufixoHifen++;
    }
    if (/\s{2,}[A-Za-z0-9À-ÿ]{2,30}\s{2,}/.test(texto)) {
      contagemColunaIsolada++;
    }

    if (/\bC\/\s*\d+/i.test(texto) || /\bCX\/\s*\d+/i.test(texto)) {
      contagemCBarra++;
    }
    if (/\b\d+\s*testes?\b/i.test(texto)) {
      contagemTestes++;
    }

    if (/\s{2,}|\t/.test(texto)) contagemEspacosDuplos++;
    if (/\|/.test(texto)) contagemPipes++;
    if (/\s+\/\s+/.test(texto)) contagemBarras++;
  }

  // Define padrão de fabricante
  let padraoFabricante: PadraoFabricanteLayout = 'auto';
  if (contagemRotuloExplicito >= 2) {
    padraoFabricante = 'rotulo_explicito';
    diagnostico.push('Identificado rótulo explícito de fabricante (ex: MARCA: / FAB:)');
  } else if (contagemParenteses >= 2 && contagemParenteses >= contagemSufixoHifen) {
    padraoFabricante = 'parenteses';
    diagnostico.push('Fabricante detectado entre parênteses/colchetes');
  } else if (contagemSufixoHifen >= 2) {
    padraoFabricante = 'sufixo_hifen';
    diagnostico.push('Fabricante detectado no final da descrição com hífen (ex: PRODUTO - FABRICANTE)');
  } else if (contagemColunaIsolada >= 2) {
    padraoFabricante = 'coluna_isolada';
    diagnostico.push('Fabricante formatado em coluna tabular separada');
  } else {
    diagnostico.push('Padrão de fabricante dinâmico/automático');
  }

  // Define delimitador
  let delimitador: CotacaoFornecedorPdfLayout['delimitador'] = 'auto';
  if (contagemPipes >= 3) {
    delimitador = 'pipe';
    diagnostico.push('Colunas delimitadas por barra vertical (pipe |)');
  } else if (contagemEspacosDuplos >= 3) {
    delimitador = 'espaco_duplo';
    diagnostico.push('Colunas delimitadas por múltiplos espaços (formato tabular de PDF)');
  } else if (contagemBarras >= 3) {
    delimitador = 'barra';
    diagnostico.push('Colunas delimitadas por barras (/)');
  } else if (contagemSufixoHifen >= 3) {
    delimitador = 'hifen';
    diagnostico.push('Colunas delimitadas por hífen (-)');
  }

  // Define formato de Qtd Unitária
  let formatoQtdUnitario: CotacaoFornecedorPdfLayout['formatoQtdUnitario'] = 'auto';
  if (contagemCBarra >= 2) {
    formatoQtdUnitario = 'c_barra';
    diagnostico.push('Quantidade por embalagem no formato C/X ou CX/X (ex: C/100, CX/50)');
  } else if (contagemTestes >= 2) {
    formatoQtdUnitario = 'testes';
    diagnostico.push('Quantidade por embalagem em número de testes (ex: 100 TESTES)');
  }

  const layout: CotacaoFornecedorPdfLayout = {
    amostraNomeArquivo: nomeArquivo || 'modelo_fornecedor.pdf',
    padraoFabricante,
    delimitador,
    formatoQtdUnitario,
    ordemColunas: ['codigo', 'nomeProduto', 'fabricante', 'quantidade', 'unidade', 'valorUnitario', 'valorTotal'],
    termosIgnorar: [],
    treinadoEm: new Date().toISOString(),
  };

  // Gera amostra de itens parseados para o usuário visualizar
  const itensExemplo = amostra.slice(0, 5).map((l) => parsearLinhaEditavelParaItem({ texto: l }, null, layout));

  const confianca: PreviaTreinamentoFornecedor['confianca'] =
    amostra.length >= 3 && itensExemplo.some((i) => i.nomeProduto && (i.valorUnitario || i.valorTotal))
      ? 'alta'
      : amostra.length > 0
        ? 'media'
        : 'baixa';

  return {
    layout,
    itensExemplo,
    confianca,
    diagnostico,
  };
};
