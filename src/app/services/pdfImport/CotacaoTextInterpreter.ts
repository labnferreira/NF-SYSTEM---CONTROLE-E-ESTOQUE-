import type { CotacaoFinalItemPreco } from '../../types/cotacao';

type NumeralClassificado = {
  original: string;
  valorNumerico: number;
  tipo: 'moeda' | 'percentual' | 'inteiro' | 'decimal' | 'outro';
  inicioIndex: number;
  fimIndex: number;
};

const UNIDADES_MEDIDA_CONHECIDAS: string[] = [
  'UN', 'UND', 'UNID', 'UNIDADE',
  'CX', 'CAIXA', 'CXS',
  'PCT', 'PACOTE', 'PACOTES',
  'KG', 'KGS', 'QUILO', 'QUILOGRAMA',
  'G', 'GR', 'GRAMA', 'GRAMAS',
  'L', 'LTS', 'LITRO', 'LITROS',
  'ML', 'MILILITRO',
  'FR', 'FRASCO', 'FRASCOS',
  'AMP', 'AMPOLA', 'AMPOLAS',
  'JGO', 'JOGO', 'JOGOS',
  'PAR', 'Pares',
  'M', 'MT', 'METRO', 'METROS',
  'CM', 'CENTIMETRO',
  'MM', 'MILIMETRO',
  'M2', 'M3',
  'DZ', 'DUZIA',
  'SC', 'SACO', 'SACOLA',
  'GL', 'GALAO', 'GALAO',
  'TB', 'TUBO', 'TUBOS',
  'CP', 'CAPSULA', 'CAPSULAS',
  'COMP', 'COMPRIMIDO', 'COMPRIMIDOS',
  'FA', 'FARDO', 'FARDOS',
  'RL', 'ROLO', 'ROLOS',
];

const REGEX_MOEDA_BR = /(?:R\$\s*)?\b\d{1,3}(?:\.\d{3})*,\d{2}\b/;
const REGEX_MOEDA_BR_GLOBAL = /(?:R\$\s*)?\b\d{1,3}(?:\.\d{3})*,\d{2}\b/g;
const REGEX_PERCENTUAL = /\b\d{1,3}(?:[.,]\d{1,3})?\s*%/g;
const REGEX_NUMERO_QUALQUER = /\b\d+(?:[.,]\d+)?\b/g;

const criarIdItem = (): string =>
  String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`);

const parseNumeroQualquer = (token: string): number | null => {
  const limpo = String(token || '').trim().replace(/[R$\s%]/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number.parseFloat(limpo);
  return Number.isFinite(n) ? n : null;
};

const extrairTodosNumerais = (linha: string): NumeralClassificado[] => {
  const encontrados: NumeralClassificado[] = [];
  const adicionar = (match: RegExpExecArray, tipo: NumeralClassificado['tipo']) => {
    const original = match[0];
    const valor = parseNumeroQualquer(original);
    if (valor === null) return;
    encontrados.push({
      original,
      valorNumerico: valor,
      tipo,
      inicioIndex: match.index,
      fimIndex: match.index + original.length,
    });
  };

  let m: RegExpExecArray | null;
  const rxMoeda = new RegExp(REGEX_MOEDA_BR.source, 'g');
  while ((m = rxMoeda.exec(linha)) !== null) adicionar(m, 'moeda');

  const rxPct = new RegExp(REGEX_PERCENTUAL.source.replace('%', '\\s*%'), 'g');
  while ((m = rxPct.exec(linha)) !== null) {
    const sobrepoe = encontrados.some(
      (e) => !(m!.index + m![0].length - 1 < e.inicioIndex || m!.index > e.fimIndex - 1),
    );
    if (!sobrepoe) adicionar(m, 'percentual');
  }

  const rxNum = new RegExp(REGEX_NUMERO_QUALQUER.source, 'g');
  while ((m = rxNum.exec(linha)) !== null) {
    const sobrepoe = encontrados.some(
      (e) => !(m!.index + m![0].length - 1 < e.inicioIndex || m!.index > e.fimIndex - 1),
    );
    if (sobrepoe) continue;
    const original = m[0];
    const temVirgula = original.includes(',');
    const temPonto = original.includes('.');
    const tipo: NumeralClassificado['tipo'] = temVirgula || (temPonto && /\.\d{2}$/.test(original) === false)
      ? 'decimal'
      : 'inteiro';
    const valor = parseNumeroQualquer(original);
    if (valor === null) continue;
    encontrados.push({ original, valorNumerico: valor, tipo, inicioIndex: m.index, fimIndex: m.index + original.length });
  }
  return encontrados;
};

const formatarNumeroBrasileiro = (valor: number, casasDecimais = 2): string =>
  valor.toLocaleString('pt-BR', {
    minimumFractionDigits: casasDecimais,
    maximumFractionDigits: casasDecimais,
  });

const formatarMoedaBrasileira = (valor: number): string => formatarNumeroBrasileiro(valor, 2);

const removerNumeraisDaLinha = (linha: string, numerais: NumeralClassificado[]): string => {
  let saida = String(linha || '');
  const ordenados = [...numerais].sort((a, b) => b.inicioIndex - a.inicioIndex);
  for (const n of ordenados) {
    saida = saida.slice(0, n.inicioIndex) + ' '.repeat(n.original.length) + saida.slice(n.fimIndex);
  }
  return saida;
};

const encontrarUnidadeNaLinha = (linha: string, numerais: NumeralClassificado[]): { unidade: string; limpo: string } => {
  const limpaNumerais = removerNumeraisDaLinha(linha, numerais);
  const tokens = limpaNumerais.split(/[\s\u00A0|:;|]+/).map((t) => t.trim()).filter(Boolean);
  for (const token of tokens) {
    const semPontuacao = token.replace(/[().,\[\]\-\/]/g, '').toUpperCase();
    const match = UNIDADES_MEDIDA_CONHECIDAS.find((u) => u.toUpperCase() === semPontuacao) || null;
    if (match) return { unidade: match, limpo: limpaNumerais };
  }
  return { unidade: 'UN', limpo: limpaNumerais };
};

const extrairCodigoDoNome = (texto: string): { codigo: string; nomeRestante: string } => {
  const partes = String(texto || '').trim().split(/\s+/);
  if (partes.length === 0) return { codigo: '', nomeRestante: '' };
  const primeiro = partes[0];
  const pareceCodigo =
    (/\d/.test(primeiro) && /[A-Za-zÀ-ÿ]/.test(primeiro) && primeiro.length <= 30) ||
    (/^\d{4,20}$/.test(primeiro)) ||
    (/^[A-Za-z]{2,6}-?\d{3,12}$/.test(primeiro)) ||
    (/^[A-Za-z0-9]{4,20}$/.test(primeiro) && /\d/.test(primeiro));
  if (pareceCodigo) {
    return {
      codigo: primeiro.replace(/[().,\[\]:;]/g, ''),
      nomeRestante: partes.slice(1).join(' ').trim(),
    };
  }
  return { codigo: '', nomeRestante: partes.join(' ').trim() };
};

const limparNomeProduto = (texto: string): string => {
  let t = String(texto || '');
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(/^[|+\-.,;:()\[\]\s\u00A0]+/, '');
  t = t.replace(/[|+\-.,;:()\[\]\s\u00A0]+$/, '');
  return t;
};

const classificarMoedasQtdEDesconto = (numerais: NumeralClassificado[]) => {
  const moedas = numerais.filter((n) => n.tipo === 'moeda').sort((a, b) => b.valorNumerico - a.valorNumerico);
  const percentuais = numerais.filter((n) => n.tipo === 'percentual');
  const outros = numerais.filter((n) => n.tipo === 'inteiro' || n.tipo === 'decimal');

  let quantidade: number | null = null;
  let valorUnitario: number | null = null;
  let valorTotal: number | null = null;
  let descontoPct: number | null = null;
  let descontoMonetario: number | null = null;

  if (percentuais.length > 0) {
    const pct = percentuais[0];
    if (pct.valorNumerico >= 0 && pct.valorNumerico <= 100) descontoPct = pct.valorNumerico;
  }

  if (moedas.length >= 2) {
    valorTotal = moedas[0].valorNumerico;
    valorUnitario = moedas[1].valorNumerico;
    if (moedas.length >= 3) {
      const terceiro = moedas[2].valorNumerico;
      if (terceiro < (valorTotal || 0)) descontoMonetario = terceiro;
    }
  } else if (moedas.length === 1) {
    valorUnitario = moedas[0].valorNumerico;
  }

  for (const outro of outros) {
    if (outro.valorNumerico <= 0) continue;
    if (quantidade === null) {
      if (outro.tipo === 'inteiro' && outro.valorNumerico >= 1 && outro.valorNumerico <= 999999) {
        quantidade = outro.valorNumerico;
        continue;
      }
      if (outro.tipo === 'decimal' && outro.valorNumerico >= 0.001 && outro.valorNumerico <= 999999) {
        quantidade = outro.valorNumerico;
        continue;
      }
    }
    if (valorUnitario === null && outro.tipo === 'decimal' && outro.valorNumerico >= 0.01) {
      valorUnitario = outro.valorNumerico;
      continue;
    }
    if (valorUnitario !== null && valorTotal === null && outro.tipo === 'decimal') {
      valorTotal = outro.valorNumerico;
    }
  }

  return { quantidade, valorUnitario, valorTotal, descontoPct, descontoMonetario };
};

export const interpretarTextoBrutoComoCotacao = (
  linhasTexto: string[],
  _textoBruto: string,
): { itens: CotacaoFinalItemPreco[]; qtdLinhasAnalisadas: number; qtdItensEncontrados: number } => {
  const itens: CotacaoFinalItemPreco[] = [];
  let linhasAnalisadas = 0;
  const linhas = Array.isArray(linhasTexto) ? linhasTexto : String(linhasTexto || '').split(/\r?\n/);

  for (const linhaBruta of linhas) {
    const linha = String(linhaBruta || '').trim();
    if (linha.length < 6) continue;
    linhasAnalisadas += 1;

    const numerais = extrairTodosNumerais(linha);
    const qtdMoedas = numerais.filter((n) => n.tipo === 'moeda').length;
    const qtdOutrosNumeros = numerais.filter((n) => n.tipo === 'inteiro' || n.tipo === 'decimal').length;
    if (qtdMoedas === 0 && qtdOutrosNumeros < 2) continue;

    const classificados = classificarMoedasQtdEDesconto(numerais);
    const temQtd = classificados.quantidade !== null && classificados.quantidade > 0;
    const temValor = classificados.valorUnitario !== null || classificados.valorTotal !== null;
    if (!temQtd || !temValor) continue;

    const { unidade } = encontrarUnidadeNaLinha(linha, numerais);
    const semNumerais = removerNumeraisDaLinha(linha, numerais);
    const semUnidade = semNumerais.split(/\s+/).filter((t) => {
      const s = t.replace(/[().,\[\]\-\/]/g, '').toUpperCase();
      return !UNIDADES_MEDIDA_CONHECIDAS.includes(s);
    }).join(' ');
    const { codigo, nomeRestante } = extrairCodigoDoNome(semUnidade);
    const nomeProduto = limparNomeProduto(nomeRestante);
    if (nomeProduto.length < 3) continue;

    let qtd = classificados.quantidade!;
    let vUnit = classificados.valorUnitario !== null ? classificados.valorUnitario : 0;
    let vTotal = classificados.valorTotal !== null ? classificados.valorTotal : 0;
    if (vUnit === 0 && vTotal > 0 && qtd > 0) vUnit = vTotal / qtd;
    if (vTotal === 0 && vUnit > 0) vTotal = qtd * vUnit;
    const desconto: string = classificados.descontoPct !== null
      ? formatarNumeroBrasileiro(classificados.descontoPct, classificados.descontoPct % 1 === 0 ? 0 : 2)
      : classificados.descontoMonetario !== null
        ? `-${formatarMoedaBrasileira(classificados.descontoMonetario)}`
        : '';
    if (classificados.descontoPct !== null && vTotal > 0) {
      const subtotal = qtd * vUnit;
      const descontoCalc = subtotal * (classificados.descontoPct / 100);
      vTotal = subtotal - descontoCalc;
    }

    const qtdStr = qtd % 1 === 0 ? String(Math.round(qtd)) : formatarNumeroBrasileiro(qtd, 4).replace(/,?0+$/, '').replace(',', ',');
    itens.push({
      id: criarIdItem(),
      codigo,
      nomeProduto,
      grupo: '',
      fabricante: '',
      quantidade: qtdStr,
      unidade,
      unidadeConteudo: '',
      valorUnitario: formatarMoedaBrasileira(vUnit),
      desconto,
      valorTotal: formatarMoedaBrasileira(Math.max(0, vTotal)),
      selecionado: true,
      origemExtracao: 'texto_bruto_pdf',
    });
  }

  return {
    itens,
    qtdLinhasAnalisadas: linhasAnalisadas,
    qtdItensEncontrados: itens.length,
  };
};
