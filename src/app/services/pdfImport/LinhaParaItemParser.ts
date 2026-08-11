import type { CotacaoFinalItemPreco } from '../../types/cotacao';
import { extrairValidadeELoteDoTexto } from '../../utils/validade';

export type LinhaUnidadeConhecida = {
  sigla: string;
  sinonimos: string[];
};

export const UNIDADES_RECONHECIDAS: LinhaUnidadeConhecida[] = [
  { sigla: 'UN', sinonimos: ['UN', 'UND', 'UNID', 'UNIDADE', 'UNIDADES'] },
  { sigla: 'CX', sinonimos: ['CX', 'CAIXA', 'CAIXAS'] },
  { sigla: 'PCT', sinonimos: ['PCT', 'PACOTE', 'PACOTES'] },
  { sigla: 'KG', sinonimos: ['KG', 'KGS', 'KILO', 'KILOS', 'QUILO', 'QUILOS', 'QUILOGRAMA', 'QUILOGRAMAS'] },
  { sigla: 'G', sinonimos: ['G', 'GR', 'GRAMA', 'GRAMAS'] },
  { sigla: 'L', sinonimos: ['L', 'LTS', 'LT', 'LITRO', 'LITROS'] },
  { sigla: 'ML', sinonimos: ['ML', 'MILILITRO', 'MILILITROS'] },
  { sigla: 'FR', sinonimos: ['FR', 'FRASCO', 'FRASCOS', 'FRASCOS'] },
  { sigla: 'AMP', sinonimos: ['AMP', 'AMPOLA', 'AMPOLAS'] },
  { sigla: 'RL', sinonimos: ['RL', 'ROLO', 'ROLOS', 'ROLO(S)'] },
  { sigla: 'JGO', sinonimos: ['JGO', 'JOGO', 'JOGOS'] },
  { sigla: 'PAR', sinonimos: ['PAR', 'PARES'] },
  { sigla: 'M', sinonimos: ['M', 'MT', 'METRO', 'METROS'] },
  { sigla: 'CM', sinonimos: ['CM', 'CENTIMETRO', 'CENTIMETROS'] },
  { sigla: 'MM', sinonimos: ['MM', 'MILIMETRO', 'MILIMETROS'] },
  { sigla: 'M2', sinonimos: ['M2', 'M²', 'METRO QUADRADO'] },
  { sigla: 'M3', sinonimos: ['M3', 'M³', 'METRO CUBICO', 'METRO CÚBICO'] },
  { sigla: 'DZ', sinonimos: ['DZ', 'DUZIA', 'DUZIAS'] },
  { sigla: 'SC', sinonimos: ['SC', 'SACO', 'SACOS', 'SACOLA', 'SACOLAS'] },
  { sigla: 'GL', sinonimos: ['GL', 'GALAO', 'GALOES', 'GALÃO', 'GALÕES'] },
  { sigla: 'TB', sinonimos: ['TB', 'TUBO', 'TUBOS'] },
  { sigla: 'CP', sinonimos: ['CP', 'CAPSULA', 'CAPSULAS', 'CAP'] },
  { sigla: 'COMP', sinonimos: ['COMP', 'COMPRIMIDO', 'COMPRIMIDOS', 'COMPR'] },
  { sigla: 'FA', sinonimos: ['FA', 'FARDO', 'FARDOS'] },
  { sigla: 'BD', sinonimos: ['BD', 'BALDE', 'BALDES'] },
  { sigla: 'EN', sinonimos: ['EN', 'ENVELOPE', 'ENVELOPES'] },
  { sigla: 'CX2', sinonimos: ['C/2', 'CX2', 'CAIXA C/2'] },
  { sigla: 'CX5', sinonimos: ['C/5', 'CX5'] },
  { sigla: 'CX10', sinonimos: ['C/10', 'CX10'] },
  { sigla: 'CX20', sinonimos: ['C/20', 'CX20'] },
  { sigla: 'CX50', sinonimos: ['C/50', 'CX50'] },
  { sigla: 'CX100', sinonimos: ['C/100', 'CX100'] },
  { sigla: 'KIT', sinonimos: ['KIT', 'KITS', 'SETS'] },
  { sigla: 'PAL', sinonimos: ['PAL', 'PALETE', 'PALETES'] },
];

const RX_MOEDA_BR = /(?:R\$\s*)?\b\d{1,3}(?:\.\d{3})*,\d{2,4}\b/g;
const RX_MOEDA_BR_INICIO = /^(?:R\$\s*)?\b\d{1,3}(?:\.\d{3})*,\d{2,4}\b/;
const RX_PCT_DESCONTO = /\b\d{1,3}(?:[.,]\d{1,4})?\s*%(?=\s|$)/g;
const RX_NUMERO = /\b\d+(?:[.,]\d+)?\b/g;
const RX_POSSIVEL_CODIGO_INICIO = /^([A-Za-z0-9\-\/\.]{4,40}?)\s+[-–]\s+|^([A-Za-z]{0,8}-?\d{3,15}(?:[A-Za-z]{0,4})?)\s+/;
const RX_SEPARADOR_CODIGO = /^([A-Za-z0-9._\-\/]{3,40})\s*[-–|.:]\s*/;
const RX_BARRA_APRESENTACAO = /\b(\d+)\s*(?:x|X|×)\s*(\d+(?:[.,]\d+)?)\s*(ml|mL|ML|g|G|kg|KG|mg|MG|L|LTS|lt|un|UN)?\b/;
const RX_APRESENTACAO_C = /\bC\/\s*\d+(?:[.,]\d+)?(?:\s*[A-Za-z]{1,5})?\b/i;
const RX_LOTE_LABEL = /\bLote(?:\(s\))?\s*:/i;
const RX_TRECHO_COMERCIAL = /\b(condi(?:cao|ção)|cond\.?\s*pag|pagamento|prazo|frete|vendedor(?:a)?|representante|contato|telefone|celular|whats(?:app)?|email|e-mail|site|cnpj|cpf|pix|boleto|transferencia|transferência|dados bancarios|dados bancários|pedido minimo|pedido mínimo)\b/i;
const TOKENS_IGNORADOS_ADERENCIA = new Set([
  'DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'EM', 'PARA', 'POR', 'COM', 'SEM',
  'A', 'O', 'AS', 'OS', 'UM', 'UMA', 'UN', 'UND', 'KIT', 'CX', 'PCT', 'FR',
]);

type TokenEncontrado = {
  original: string;
  inicio: number;
  fim: number;
  tipo: 'moeda' | 'percentual' | 'numero' | 'unidade' | 'apresentacao';
  valorNumerico?: number;
  valorString?: string;
};

const criarIdItem = (): string =>
  String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random()}`);

const normalizarString = (s: string): string =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

const tokenizarParaAderencia = (texto: string): string[] =>
  normalizarString(texto)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !TOKENS_IGNORADOS_ADERENCIA.has(token));

const parseNumeroBR = (s: string): number | null => {
  const limpo = String(s || '').trim().replace(/[R$\s%]/g, '');
  const temVirgula = limpo.includes(',');
  const temPonto = limpo.includes('.');
  let conversao = limpo;
  if (temVirgula && temPonto) {
    conversao = limpo.replace(/\./g, '').replace(',', '.');
  } else if (temVirgula) {
    conversao = limpo.replace(',', '.');
  }
  const n = Number.parseFloat(conversao);
  return Number.isFinite(n) ? n : null;
};

const formatarMoedaBR = (valor: number): string =>
  valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatarNumeroBR = (valor: number, casasDecimais = 2): string =>
  valor.toLocaleString('pt-BR', {
    minimumFractionDigits: casasDecimais,
    maximumFractionDigits: casasDecimais,
  });

const extrairTokens = (linha: string): TokenEncontrado[] => {
  const tokens: TokenEncontrado[] = [];
  let m: RegExpExecArray | null;

  const rxPct = new RegExp(RX_PCT_DESCONTO.source, 'g');
  while ((m = rxPct.exec(linha)) !== null) {
    const original = m[0];
    const valorNumerico = parseNumeroBR(original.replace(/%/g, ''));
    if (valorNumerico === null) continue;
    tokens.push({
      original,
      inicio: m.index,
      fim: m.index + original.length,
      tipo: 'percentual',
      valorNumerico,
    });
  }

  const rxMoeda = new RegExp(RX_MOEDA_BR.source, 'g');
  while ((m = rxMoeda.exec(linha)) !== null) {
    const original = m[0];
    const sobrepoe = tokens.some(
      (t) => !(m!.index + m![0].length - 1 < t.inicio || m!.index > t.fim - 1),
    );
    if (sobrepoe) continue;
    const valorNumerico = parseNumeroBR(original);
    if (valorNumerico === null) continue;
    tokens.push({
      original,
      inicio: m.index,
      fim: m.index + original.length,
      tipo: 'moeda',
      valorNumerico,
    });
  }

  const rxNum = new RegExp(RX_NUMERO.source, 'g');
  while ((m = rxNum.exec(linha)) !== null) {
    const original = m[0];
    const sobrepoe = tokens.some(
      (t) => !(m!.index + m![0].length - 1 < t.inicio || m!.index > t.fim - 1),
    );
    if (sobrepoe) continue;
    const valorNumerico = parseNumeroBR(original);
    if (valorNumerico === null) continue;
    tokens.push({
      original,
      inicio: m.index,
      fim: m.index + original.length,
      tipo: 'numero',
      valorNumerico,
    });
  }

  return tokens.sort((a, b) => a.inicio - b.inicio);
};

const detectarUnidadeNaLinha = (linha: string): { sigla: string; start: number; end: number } | null => {
  const normalizado = ` ${linha} `;
  const matches: { sigla: string; start: number; end: number; comprimento: number }[] = [];
  for (const entrada of UNIDADES_RECONHECIDAS) {
    for (const variante of [entrada.sigla, ...entrada.sinonimos]) {
      const rxVariante = new RegExp(
        `(?<![A-Za-zÀ-ÿ0-9])${variante.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-zÀ-ÿ0-9])`,
        'gi',
      );
      let mm: RegExpExecArray | null;
      while ((mm = rxVariante.exec(normalizado)) !== null) {
        const start = Math.max(0, mm.index - 1);
        const end = Math.min(normalizado.length, start + mm[0].length + 0);
        matches.push({ sigla: entrada.sigla, start, end, comprimento: variante.length });
      }
    }
  }
  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const aProximoFim = (linha.length + 1) - a.end;
    const bProximoFim = (linha.length + 1) - b.end;
    if (aProximoFim !== bProximoFim) return aProximoFim - bProximoFim;
    return b.comprimento - a.comprimento;
  });
  return matches[0];
};

const extrairCodigoInicio = (textoLimpo: string): { codigo: string; resto: string } => {
  const t = String(textoLimpo || '').trim();
  if (!t) return { codigo: '', resto: '' };
  const mSeparador = t.match(RX_SEPARADOR_CODIGO);
  if (mSeparador && mSeparador.index === 0 && mSeparador[1]) {
    return {
      codigo: mSeparador[1].trim(),
      resto: t.slice(mSeparador[0].length).trim(),
    };
  }
  const mInicio = t.match(RX_POSSIVEL_CODIGO_INICIO);
  if (mInicio) {
    const codigo = mInicio[1] || mInicio[2] || '';
    if (codigo) {
      const resto = t.slice(mInicio[0].length).trim();
      if (resto.length >= 3) return { codigo, resto };
    }
  }
  return { codigo: '', resto: t };
};

const removerTokensDoTexto = (texto: string, tokens: TokenEncontrado[]): string => {
  let saida = String(texto || '');
  const ordenados = [...tokens].sort((a, b) => b.inicio - a.inicio);
  for (const t of ordenados) {
    saida = saida.slice(0, t.inicio) + ' '.repeat(t.fim - t.inicio) + saida.slice(t.fim);
  }
  return saida.replace(/\s+/g, ' ').trim();
};

const limparNomeProduto = (texto: string): string => {
  let t = String(texto || '').trim();
  t = t.replace(/\s+/g, ' ');
  t = t.replace(/^[\s\-–|.:;,()\[\]\/]+/, '');
  t = t.replace(/[\s\-–|.:;,()\[\]\/]+$/, '');
  t = t.replace(/\s{2,}/g, ' ');
  return t;
};

const limparTextoLinha = (texto: string): string => String(texto || '').replace(/\s+/g, ' ').trim();

const removerTrechoComercialDoTexto = (texto: string): string => {
  const base = limparTextoLinha(texto);
  const match = base.match(RX_TRECHO_COMERCIAL);
  if (!match || typeof match.index !== 'number') return base;
  return limparNomeProduto(base.slice(0, match.index));
};

export const nomeProdutoPareceContaminado = (nomeProduto: string, nomeReferencia = ''): boolean => {
  const nome = limparNomeProduto(nomeProduto);
  if (!nome) return false;
  if (/[>@]/.test(nome) || RX_TRECHO_COMERCIAL.test(nome)) return true;

  const referencia = limparNomeProduto(nomeReferencia);
  if (!referencia) return false;

  const nomeNormalizado = normalizarString(nome).replace(/\s+/g, ' ');
  const referenciaNormalizada = normalizarString(referencia).replace(/\s+/g, ' ');
  if (nomeNormalizado === referenciaNormalizada) return false;
  if (nomeNormalizado.includes(referenciaNormalizada) || referenciaNormalizada.includes(nomeNormalizado)) return false;

  const tokensNome = tokenizarParaAderencia(nome);
  const tokensReferencia = tokenizarParaAderencia(referencia);
  if (tokensNome.length === 0 || tokensReferencia.length === 0) return false;

  const intersecao = tokensNome.filter((token) => tokensReferencia.includes(token)).length;
  if (intersecao > 0) return false;

  // Mantém o nome do PDF quando ele parece um produto válido, mesmo que seja
  // diferente da descrição da cotação. Só bloqueamos aqui casos que parecem
  // claramente linha comercial/contato e não nome de item.
  const pareceLinhaComercialSemAderencia =
    tokensNome.length >= 5 &&
    /[:;]|(?:\d{2,}\/\d{2,}\/?\d*)/.test(nome);

  if (pareceLinhaComercialSemAderencia) return true;
  return false;
};

const resolverNomeProdutoFinal = (nomeLinha: string, nomeReferencia: string): string => {
  const referencia = limparNomeProduto(nomeReferencia);
  const nomeSemTrechoComercial = removerTrechoComercialDoTexto(nomeLinha);
  const candidato = limparNomeProduto(nomeSemTrechoComercial || nomeLinha);
  if (!candidato) return referencia;
  if (nomeProdutoPareceContaminado(candidato, referencia)) {
    return referencia || candidato;
  }
  return candidato;
};

const normalizarApresentacao = (texto: string): string =>
  limparTextoLinha(texto)
    .replace(/\bC\/\s*/i, 'C/')
    .replace(/\s*x\s*/gi, ' x ')
    .toUpperCase();

const extrairTrechoCabecalho = (textoOriginal: string): string => {
  const texto = limparTextoLinha(textoOriginal);
  if (!texto) return '';
  const indiceLote = texto.search(RX_LOTE_LABEL);
  if (indiceLote >= 0) return texto.slice(0, indiceLote).trim();
  return texto;
};

const extrairApresentacaoDaLinha = (texto: string): string => {
  const textoBase = limparTextoLinha(texto);
  const matchCx = textoBase.match(RX_APRESENTACAO_C);
  if (matchCx?.[0]) return normalizarApresentacao(matchCx[0]);
  const matchMultiplo = textoBase.match(RX_BARRA_APRESENTACAO);
  if (matchMultiplo?.[0]) return normalizarApresentacao(matchMultiplo[0]);
  return '';
};

const removerApresentacaoDoTexto = (texto: string, apresentacao: string): string => {
  const textoBase = limparTextoLinha(texto);
  const alvo = String(apresentacao || '').trim();
  if (!textoBase || !alvo) return textoBase;
  return limparNomeProduto(textoBase.replace(new RegExp(escapeRegExp(alvo), 'i'), ' '));
};

const escapeRegExp = (texto: string): string => String(texto || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const extrairFabricanteDoCabecalho = (cabecalho: string): { fabricante: string; textoSemFabricante: string } => {
  const texto = limparTextoLinha(cabecalho);
  if (!texto) return { fabricante: '', textoSemFabricante: '' };
  const partes = texto.split(/\s-\s/).map((parte) => limparTextoLinha(parte)).filter(Boolean);
  if (partes.length < 2) return { fabricante: '', textoSemFabricante: texto };
  const fabricante = partes[partes.length - 1];
  const textoSemFabricante = limparTextoLinha(partes.slice(0, -1).join(' - '));
  return { fabricante, textoSemFabricante };
};

export type ProdutoReferenciaPreenchimento = {
  codigo: string;
  nomeProduto: string;
  grupo: string;
  fabricante: string;
  apresentacao: string;
};

export const parsearLinhaEditavelParaItem = (
  linha: { id?: string; texto: string; pagina?: number },
  produtoReferencia?: ProdutoReferenciaPreenchimento | null,
): CotacaoFinalItemPreco => {
  const textoOriginal = limparTextoLinha(linha.texto);
  const extracao = extrairValidadeELoteDoTexto(textoOriginal);
  const textoLimpoSemDatas = extracao.textoLimpo || textoOriginal;
  const itemVazio: CotacaoFinalItemPreco = {
    id: criarIdItem(),
    codigo: '',
    nomeProduto: textoOriginal,
    grupo: '',
    fabricante: '',
    quantidade: '',
    unidade: 'UN',
    unidadeConteudo: '',
    valorUnitario: '',
    desconto: '',
    valorTotal: '',
    lote: extracao.lote || '',
    validade: extracao.validade || '',
    selecionado: true,
    origemExtracao: 'linha_texto_pdf',
  };
  if (!textoOriginal) return itemVazio;

  const cabecalhoLinha = extrairTrechoCabecalho(textoOriginal);
  const { fabricante: fabricanteCabecalho, textoSemFabricante } = extrairFabricanteDoCabecalho(cabecalhoLinha);
  const apresentacaoLinha = extrairApresentacaoDaLinha(textoSemFabricante);
  const textoSemApresentacao = removerApresentacaoDoTexto(textoSemFabricante, apresentacaoLinha);
  const { codigo: codigoCabecalho, resto: restoCabecalho } = extrairCodigoInicio(textoSemApresentacao || textoLimpoSemDatas);
  const nomeProdutoLinha = limparNomeProduto(restoCabecalho || textoSemApresentacao || cabecalhoLinha || textoLimpoSemDatas);

  const tokens = extrairTokens(textoOriginal);
  const moedas = tokens.filter((t) => t.tipo === 'moeda').sort((a, b) => a.inicio - b.inicio);
  const percentuais = tokens.filter((t) => t.tipo === 'percentual').sort((a, b) => a.inicio - b.inicio);
  const unidade = detectarUnidadeNaLinha(textoLimpoSemDatas);

  let valorUnitario: number | null = null;
  let valorTotal: number | null = null;
  let descontoPct: number | null = null;
  let descontoMonetario: number | null = null;

  if (moedas.length >= 2) {
    valorUnitario = moedas[moedas.length - 2].valorNumerico ?? null;
    valorTotal = moedas[moedas.length - 1].valorNumerico ?? null;
    if (moedas.length >= 3 && percentuais.length === 0) {
      descontoMonetario = moedas[moedas.length - 3].valorNumerico ?? null;
    }
  } else if (moedas.length === 1) {
    valorUnitario = moedas[0].valorNumerico ?? null;
  }

  if (percentuais.length > 0) {
    const pct = percentuais[percentuais.length - 1].valorNumerico ?? null;
    if (pct !== null && pct >= 0 && pct <= 100) descontoPct = pct;
  }
  const temReferenciaCotacao =
    Boolean(String(produtoReferencia?.nomeProduto || '').trim()) ||
    Boolean(String(produtoReferencia?.grupo || '').trim()) ||
    Boolean(String(produtoReferencia?.codigo || '').trim());
  const codigoFinal = String(produtoReferencia?.codigo || codigoCabecalho || '').trim();
  const nomeFinal = resolverNomeProdutoFinal(
    String(nomeProdutoLinha || ''),
    String(produtoReferencia?.nomeProduto || ''),
  );
  const grupoFinal = limparNomeProduto(
    temReferenciaCotacao
      ? String(produtoReferencia?.grupo || produtoReferencia?.nomeProduto || nomeFinal || '')
      : String(nomeFinal || ''),
  );
  const fabricanteFinal = limparNomeProduto(fabricanteCabecalho || produtoReferencia?.fabricante || '');
  const unidadeConteudoFinal = limparNomeProduto(apresentacaoLinha || produtoReferencia?.apresentacao || '');

  return {
    id: itemVazio.id,
    codigo: codigoFinal,
    nomeProduto: nomeFinal,
    grupo: grupoFinal,
    fabricante: fabricanteFinal,
    quantidade: '',
    unidade: unidade?.sigla || 'UN',
    unidadeConteudo: unidadeConteudoFinal,
    valorUnitario: valorUnitario !== null && valorUnitario >= 0 ? formatarMoedaBR(valorUnitario) : '',
    desconto:
      descontoPct !== null && descontoPct > 0
        ? formatarNumeroBR(descontoPct, descontoPct % 1 === 0 ? 0 : 2)
        : descontoMonetario !== null && descontoMonetario > 0
          ? `-${formatarMoedaBR(descontoMonetario)}`
          : '',
    valorTotal: valorTotal !== null && valorTotal >= 0 ? formatarMoedaBR(Math.max(0, valorTotal)) : '',
    lote: itemVazio.lote,
    validade: itemVazio.validade,
    selecionado: true,
    origemExtracao: extracao.validade || extracao.lote ? 'linha_texto_pdf_validade_detectada' : 'linha_texto_pdf',
  };
};
