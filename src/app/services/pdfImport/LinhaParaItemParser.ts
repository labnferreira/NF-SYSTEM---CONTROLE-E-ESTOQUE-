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

// Preserva espaços duplos (separadores de coluna) mas normaliza espaços internos
const limparTextoPreservandoColunas = (texto: string): string =>
  String(texto || '').replace(/([^\s])\s{3,}([^\s])/g, '$1  $2').trim();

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

const escapeRegExp = (texto: string): string => String(texto || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const UNIDADES_USUARIO = [
  "kWh", "litros", "litro", "testes", "teste", "min", "rpm", "bar", "atm", "cal",
  "nm", "μm", "mm", "cm", "dm", "km", "in", "ft", "yd", "mi", "NM", "mg", "kg",
  "lb", "oz", "ml", "m³", "gal", "°C", "°F", "m²", "ha", "ac", "KB", "MB", "GB",
  "TB", "kW", "Hz", "cal", "dB", "UN", "RL", "CX", "DZ", "CT", "PR", "FD", "PCT",
  "PC", "JG", "KT", "m", "t", "g", "l", "s", "h", "d", "K", "b", "B", "V", "A",
  "W", "Ω", "J", "N", "lm", "lx"
];

const termosParadaFabricante = [
  "SEM", "COM", "NA", "NO", "DA", "DO", "DE", "C", "LITROS", "LITRO", "TESTES",
  "TESTE", "UNIDS", "UNID", ...UNIDADES_USUARIO
];
const rxParadaFabricante = new RegExp('^(?:' + [...new Set(termosParadaFabricante)].map(escapeRegExp).join('|') + ')$', 'i');

const normalizarApresentacao = (texto: string): string =>
  limparTextoLinha(texto)
    .replace(/\b([A-Z]+)\/\s*/gi, '$1/')
    .replace(/\s*\bx\b\s*/gi, ' x ')
    .replace(new RegExp('(\\d+)\\s*(' + UNIDADES_USUARIO.map(escapeRegExp).join('|') + ')\\b', 'gi'), '$1 $2')
    .toUpperCase();

const extrairTrechoCabecalho = (textoOriginal: string): string => {
  // Não usa limparTextoLinha aqui para preservar espaços de colunas do PDF
  const texto = String(textoOriginal || '').trim();
  if (!texto) return '';
  const indiceLote = texto.search(RX_LOTE_LABEL);
  if (indiceLote >= 0) return texto.slice(0, indiceLote).trim();
  return texto;
};

const extrairApresentacaoDaLinha = (texto: string): string => {
  const textoBase = limparTextoLinha(texto);
  let resultado = '';
  
  // ─── GRUPO A: ALTA PRIORIDADE (Testes, C/, CX/, PT/, Unidades/X) ─────────────────
  
  // 1. X TESTES ou X TESTE
  const rxTestes = /\b\d+\s*testes?\b/i;
  const matchTestes = textoBase.match(rxTestes);
  
  // 2. C/ X ou C/X
  const rxC = /\bC\/\s*\d+\b/i;
  const matchC = textoBase.match(rxC);

  // 3. CX/ X ou CX/X
  const rxCx = /\bCX\/\s*\d+\b/i;
  const matchCx = textoBase.match(rxCx);

  // 4. PT/ X ou PT/X
  const rxPt = /\bPT\/\s*\d+\b/i;
  const matchPt = textoBase.match(rxPt);

  // 5. Unidades de medida seguidas por / e número (ex: CX/100, PCT/50, AMP/10, FR/5, etc.)
  const rxUnidadesBarra = /\b(?:CX|PCT|PACOTE|AMP|FR|TB|COMP|CAP|UN|UND)\/\s*\d+\b/i;
  const matchUnidadesBarra = textoBase.match(rxUnidadesBarra);

  if (matchTestes?.[0]) {
    resultado = normalizarApresentacao(matchTestes[0]);
  } else if (matchC?.[0]) {
    resultado = normalizarApresentacao(matchC[0]);
  } else if (matchCx?.[0]) {
    resultado = normalizarApresentacao(matchCx[0]);
  } else if (matchPt?.[0]) {
    resultado = normalizarApresentacao(matchPt[0]);
  } else if (matchUnidadesBarra?.[0]) {
    resultado = normalizarApresentacao(matchUnidadesBarra[0]);
  }
  // ─── GRUPO B: MÉDIA PRIORIDADE (X un, X ml, X L, X LITROS, X x Y) ─────────────────
  else {
    // 6. X un
    const rxUn = /\b\d+\s*un(?:id)?s?\b/i;
    const matchUn = textoBase.match(rxUn);
    
    // 7. Qualquer uma das unidades físicas/comerciais (Grupo B)
    const rxVolume = new RegExp('\\b\\d+\\s*(?:' + UNIDADES_USUARIO.map(escapeRegExp).join('|') + ')\\b', 'i');
    const matchVolume = textoBase.match(rxVolume);

    // Barra de apresentacao (ex: 10 x 5ml)
    const matchMultiplo = textoBase.match(RX_BARRA_APRESENTACAO);

    if (matchUn?.[0]) {
      resultado = normalizarApresentacao(matchUn[0]);
    } else if (matchVolume?.[0]) {
      resultado = normalizarApresentacao(matchVolume[0]);
    } else if (matchMultiplo?.[0]) {
      resultado = normalizarApresentacao(matchMultiplo[0]);
    }
  }

  if (resultado) {
    // Remove sufixos de unidades comuns redundantes apenas se a apresentacao comecar com C/
    if (/^C\//i.test(resultado)) {
      resultado = resultado.replace(/\s+(?:CX|UN|PCT|AMP|FR|FLAC|JGO|PAR|RL|TB|COMP|CAP|C\s*X|U\s*N)\b/gi, '').trim();
    }
  }

  return resultado;
};

const removerApresentacaoDoTexto = (texto: string, apresentacao: string): string => {
  const textoBase = limparTextoLinha(texto);
  const alvo = String(apresentacao || '').trim();
  if (!textoBase || !alvo) return textoBase;
  return limparNomeProduto(textoBase.replace(new RegExp(escapeRegExp(alvo), 'i'), ' '));
};


const MARCAS_FABRICANTES_CONHECIDOS = [
  'EMS', 'MEDLEY', 'NEO QUIMICA', 'NEOQUIMICA', 'EUROFARMA', 'CRISTALIA', 'CRISTÁLIA', 'BIOLAB', 'GEOLAB',
  'ACHE', 'ACHÉ', 'HYPERA', 'HYPOFARMA', 'FARMACE', 'HALEX ISTAR', 'HALEX', 'SAMTEC', 'IPEX', 'TEUTO',
  'UNIAO QUIMICA', 'UNIÃO QUIMICA', 'PRATI DONADUZZI', 'PRATI', 'SANOFARIS', 'BAUER', 'NOVO NORDISK',
  'PFIZER', 'NOVARTIS', 'BAYER', 'ASTRAZENECA', 'ROCHE', 'ABBOTT', 'TAKEDA', 'MERCK', 'SANOFI',
  'GLAXOSMITHKLINE', 'GSK', 'BOEHRINGER', 'JANSSEN', 'LILLY', 'BLAU', 'ZODIAC', 'LIBBS', 'MANTECORP',
  'DESCARPACK', 'SUPERMAX', 'CREMER', 'WILTEX', 'KAUER', 'BD', 'BECTON DICKINSON', 'PROTAPE',
  'SOLIDOR', 'TAYLOR', 'TKL', 'NIPRO', 'PROSINTESE', 'PROSÍNTESE', 'MEDIX', 'RIOQUIMICA', 'RIOQUÍMICA',
  'MUCAMBO', 'TALGE', 'LEMGRUBER', 'DESCARBOX', 'SURGICAL', 'HERGOM', 'ESTEST', 'POLYSUTURE',
  'ETHICON', 'COVIDIEN', 'MEDTRONIC', '3M', 'SMITH & NEPHEW', 'B. BRAUN', 'BRAUN', 'TERUMO',
  'TELEFLEX', 'VITALGOLD', 'INJEX', 'SR', 'MEDSUL', 'INCOTERM', 'GTECH', 'G-TECH', 'ACCU-CHEK',
  'ONETOUCH', 'FREESTYLE', 'BIOMED', 'LABTEST', 'BIOCLIN', 'QUIBASA', 'HUMAN', 'HMG', 'MINDRAY',
  'BECKMAN', 'BECKMAN COULTER', 'SIEMENS', 'ADVIA', 'SYSMEX', 'HORIBA', 'DIAGNOSTICA', 'EBRAM',
  'DIRUI', 'URIT', 'ALERE', 'DENTALCREMER', 'MAQUET', 'DRAGER', 'FRESENIUS', 'BAXTER', 'TORRENT',
  'SANDOZ', 'RANBAXY', 'SUN PHARMA', 'GLENMARK', 'CIPLA', 'NATULAB', 'MULTILAB', 'PHARMANEST',
];

// Sufixos jurídicos que indicam que uma palavra é nome de empresa/fabricante
const RX_SUFIXO_EMPRESA = /\b(?:LTDA|EIRELI|S\.A\.?|S\/A|ME|EPP|INDUSTRIA|IND\.?|COMERCIO|COM\.|FARMACEUTICA|FARM\.?|QUIMICA|QUIM\.?|LABORATORIO|LAB\.?|PHARMA|MEDICAL|MED\.|DISTRIBUIDORA|DIST\.?|IMPORTADORA|IMP\.?)\b/i;

// Palavras que são típicas de nomes de produtos médicos/hospitalares — não são fabricantes
const PALAVRAS_PRODUTO = new Set([
  'SOLUCAO', 'SOLUÇÃO', 'INJETAVEL', 'INJETÁVEL', 'ORAL', 'TOPICO', 'TÓPICO',
  'COMPRIMIDO', 'CAPSULA', 'CÁPSULA', 'AMPOLA', 'FRASCO', 'SERINGA', 'AGULHA',
  'CATETER', 'SONDA', 'LUVA', 'MASCARA', 'MÁSCARA', 'CURATIVO', 'GAZE', 'ALGODAO',
  'ESPARADRAPO', 'ATADURA', 'FITA', 'ADESIVO', 'BISTURI', 'SCALP', 'EQUIPO',
  'GLICOSE', 'SORO', 'RINGER', 'FISIOLOGICO', 'FISIOLÓGICO', 'ALBUMINA',
  'DIPIRONA', 'PARACETAMOL', 'IBUPROFENO', 'AMOXICILINA', 'CEFAZOLINA',
  'ALCOOL', 'ÁLCOOL', 'IODOPOVIDONA', 'CLOREXIDINA', 'HIPOCLORITO',
  'OXIGENIO', 'OXIGÊNIO', 'UMIDIFICADOR', 'NEBULIZADOR', 'TERMOMETRO',
]);

const palavraPareceProduto = (s: string): boolean => {
  const norm = normalizarString(s);
  return PALAVRAS_PRODUTO.has(norm) || /^\d/.test(s) || /^(?:C\/|N°|NR)\s*\d/i.test(s);
};

// Rótulos explícitos de fabricante: MARCA:, FABRICANTE:, FAB., LAB:, etc.
const RX_ROTULO_FABRICANTE = /(?:\bMARCA(?:\/FABRICANTE|\/FAB)?|\bFABRICANTE(?:S)?|\bFABR?\.?|\bMARCA\.?|\bMFR\.?|\bLABORATORIO|\bLAB\.?|\bF[ÁA]BRICA|\bPRODUTOR|\bDIST\.?)\s*[:\-\/=]\s*([A-Za-z0-9À-ÿ&\.\-\s]{2,45})/i;

// Fabricante entre parênteses ou colchetes, com ou sem rótulo
const RX_PARENTESES_FABRICANTE = /[\(\[]\s*(?:MARCA|FABRICANTE|FAB|PROD|MFR)?\s*[:\-\/]?\s*([A-Za-z0-9À-ÿ&\.\-\s]{2,40})\s*[\)\]]/i;

// Função auxiliar: verifica se texto é unidade de medida ou ruído numérico
const ehTextoUnidadeOuRuido = (str: string): boolean => {
  const s = str.trim();
  if (!s || s.length < 2) return true;
  if (/^(?:R\$?|\$|\d+[.,]?\d*)$/i.test(s)) return true;
  if (/^C\/\s*\d+/i.test(s)) return true;
  if (/^\d+\s*(?:ML|G|KG|MG|UN|UND|CX|PCT|L|LT|AMP|FR|BD|CP|FA|GL|TB|PAR|JGO|M|CM|MM)/i.test(s)) return true;
  if (UNIDADES_RECONHECIDAS.some((u) => u.sinonimos.includes(s.toUpperCase()))) return true;
  return false;
};

const extrairFabricanteDoCabecalho = (
  cabecalho: string,
  cabecalhoBruto?: string,
): { fabricante: string; textoSemFabricante: string } => {
  const texto = limparTextoLinha(cabecalho);
  if (!texto) return { fabricante: '', textoSemFabricante: '' };

  // ─── ESTRATÉGIA 1: Rótulo explícito ────────────────────────────────────────
  // Ex: "MARCA: DESCARPACK", "FABRICANTE: EMS", "FAB. EUROFARMA", "LAB: CRISTALIA"
  const mRotulo = texto.match(RX_ROTULO_FABRICANTE);
  if (mRotulo && mRotulo[1]) {
    const rawFab = mRotulo[1].trim();
    const partesFab = rawFab.split(/\s+/);
    const fabPalavras: string[] = [];
    for (const p of partesFab) {
      if (/^(?:R\$?|\$|\d+|C\/\d+|QTD|UN|UND|CX|PCT|KG|L|AMP|FR|LOTE|VAL|CNPJ|TEL|E-MAIL)$/i.test(p)) break;
      fabPalavras.push(p);
    }
    const fabFinal = limparNomeProduto(fabPalavras.join(' '));
    if (fabFinal.length >= 2 && !/^\d+$/.test(fabFinal)) {
      const textoSemFabricante = limparTextoLinha(texto.replace(mRotulo[0], ' '));
      return { fabricante: fabFinal, textoSemFabricante };
    }
  }

  // ─── ESTRATÉGIA 2: Parênteses ou colchetes ──────────────────────────────────
  // Ex: "(DESCARPACK)", "[MEDLEY]", "(Fab: EMS)", "[MARCA: ROCHE]"
  const mParenteses = texto.match(RX_PARENTESES_FABRICANTE);
  if (mParenteses && mParenteses[1]) {
    const fabCandidato = limparNomeProduto(mParenteses[1]);
    if (!ehTextoUnidadeOuRuido(fabCandidato) && fabCandidato.length >= 2 && !palavraPareceProduto(fabCandidato)) {
      const textoSemFabricante = limparTextoLinha(texto.replace(mParenteses[0], ' '));
      return { fabricante: fabCandidato, textoSemFabricante };
    }
  }

  // ─── ESTRATÉGIA 3: Colunas tabulares (espaços duplos / tabs) ────────────────
  // Ex: "001  DIPIRONA 500MG  MEDQUIM  100  UN  R$ 5,00"
  // Cobre tanto 2 quanto 3+ colunas
  const textoBrutoColuna = cabecalhoBruto || cabecalho;
  const colunasRaw = textoBrutoColuna.split(/\s{2,}|\t/).map((c) => limparTextoLinha(c)).filter(Boolean);
  if (colunasRaw.length >= 2) {
    // Varre da direita para a esquerda, pulando numéricos/unidades
    let indicePrimeiraColunaNumerica = colunasRaw.length;
    for (let i = colunasRaw.length - 1; i >= 0; i--) {
      const c = colunasRaw[i];
      if (/^(?:R\$\s*)?\d/.test(c) || ehTextoUnidadeOuRuido(c)) {
        indicePrimeiraColunaNumerica = i;
      } else {
        break;
      }
    }
    // Fabricante = última coluna de texto antes das colunas numéricas, excluindo a 1ª coluna
    const limiteEsquerda = colunasRaw.length >= 3 ? 1 : 0;
    for (let i = indicePrimeiraColunaNumerica - 1; i >= limiteEsquerda; i--) {
      const col = colunasRaw[i];
      if (!ehTextoUnidadeOuRuido(col) && col.length >= 2 && col.length <= 50 && !/^\d/.test(col) && !palavraPareceProduto(col)) {
        const textoSemFabricante = limparTextoLinha(
          colunasRaw.filter((_, idx) => idx !== i).join(' '),
        );
        return { fabricante: col, textoSemFabricante };
      }
    }
  }

  // ─── ESTRATÉGIA 4: Dicionário de fabricantes conhecidos ─────────────────────
  // Insensível a acentos e maiúsculas/minúsculas
  const textoNormalizado = normalizarString(texto);
  // Tenta primeiro marcas mais longas (evita substring de marca menor)
  const marcasOrdenadas = [...MARCAS_FABRICANTES_CONHECIDOS].sort((a, b) => b.length - a.length);
  for (const marca of marcasOrdenadas) {
    const marcaNorm = normalizarString(marca);
    const rxMarca = new RegExp(`(?<![A-Z0-9])${escapeRegExp(marcaNorm)}(?![A-Z0-9])`, 'i');
    if (rxMarca.test(textoNormalizado)) {
      const matchOriginal = texto.match(new RegExp(`(?<![A-Za-z0-9À-ÿ])${escapeRegExp(marca)}(?![A-Za-z0-9À-ÿ])`, 'i'));
      const fabFinal = matchOriginal ? matchOriginal[0].trim() : marca;
      const textoSemFabricante = limparTextoLinha(
        matchOriginal ? texto.replace(matchOriginal[0], ' ') : texto.replace(new RegExp(escapeRegExp(marca), 'gi'), ' '),
      );
      return { fabricante: fabFinal, textoSemFabricante };
    }
  }

  // ─── ESTRATÉGIA 5: Sufixo jurídico de empresa ───────────────────────────────
  // Ex: "PRODUTO 100UN MEDQUIM LTDA R$ 5,00" → fabricante = "MEDQUIM LTDA"
  const mSufixo = texto.match(new RegExp(`([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\\s&.]{1,40}?)\\s+${RX_SUFIXO_EMPRESA.source}`, 'i'));
  if (mSufixo && mSufixo[0]) {
    const fabCandidato = limparNomeProduto(mSufixo[0]);
    if (!ehTextoUnidadeOuRuido(fabCandidato) && fabCandidato.length >= 3 && !palavraPareceProduto(mSufixo[1])) {
      const textoSemFabricante = limparTextoLinha(texto.replace(mSufixo[0], ' '));
      return { fabricante: fabCandidato, textoSemFabricante };
    }
  }

  // ─── ESTRATÉGIA 6: Separadores variados (-, /, |, —, •, ::) ─────────────────
  // Ex: "DIPIRONA 500MG - MEDQUIM - 100 UN - R$ 5,00"
  // Ex: "001 | PRODUTO | FABRICANTE | 100 | UN | 5,00"
  const partes = texto.split(/\s+[-\/|—•]\s+|(?:\s*::\s*)/).map((p) => limparTextoLinha(p)).filter(Boolean);
  if (partes.length >= 2) {
    for (let i = partes.length - 1; i >= 1; i--) {
      const cand = partes[i];
      if (
        !ehTextoUnidadeOuRuido(cand) &&
        cand.length >= 2 && cand.length <= 50 &&
        !/^\d+$/.test(cand) &&
        !/^R\$/.test(cand) &&
        !palavraPareceProduto(cand)
      ) {
        const partesSemFab = partes.filter((_, idx) => idx !== i);
        const textoSemFabricante = limparTextoLinha(partesSemFab.join(' - '));
        return { fabricante: cand, textoSemFabricante };
      }
    }
  }

  // ─── ESTRATÉGIA 7: Heurística posicional ────────────────────────────────────
  // Último bloco de texto puro (somente letras/espaços) imediatamente antes
  // da zona numérica no final da linha (qtd, preço).
  // Ex: "DIPIRONA 500MG MEDQUIM 100 UN R$ 5,00" → zona numérica = "100 UN R$ 5,00"
  //     → candidato imediato antes = "MEDQUIM"
  const rxZonaFinal = /(?:\s+\d[\d.,]*(?:\s+(?:UN|UND|CX|PCT|KG|L|ML|FR|AMP|M|CM|MM|G|MG|M2|M3|DZ|RL|TB|CP|FA))?(?:\s+(?:R\$\s*)?\d[\d.,]*)?)+\s*$/i;
  const mZona = texto.match(rxZonaFinal);
  if (mZona && mZona.index && mZona.index > 0) {
    const textoAntesDosNumerais = texto.slice(0, mZona.index).trim();
    const tokens = textoAntesDosNumerais.split(/\s+/);
    const fabTokens: string[] = [];
    for (let i = tokens.length - 1; i >= 0; i--) {
      const t = tokens[i];
      // Para quando encontra token numérico, código, símbolo de moeda ou palavra de produto
      if (t.includes('/') || /^\d/.test(t) || /^[A-Z0-9]{1,5}[-\/]\d/.test(t) || /^R?\$$/.test(t) || rxParadaFabricante.test(t)) break;
      if (fabTokens.length > 0 && palavraPareceProduto(t)) break;
      fabTokens.unshift(t);
      // Limita a 3 tokens para o fabricante
      if (fabTokens.length >= 3) break;
    }
    if (fabTokens.length > 0) {
      const fabCandidato = limparNomeProduto(fabTokens.join(' '));
      // Só aceita se não for palavra de produto e não for a linha toda
      if (
        fabCandidato.length >= 2 &&
        fabCandidato.length < textoAntesDosNumerais.length &&
        !palavraPareceProduto(fabCandidato) &&
        !ehTextoUnidadeOuRuido(fabCandidato) &&
        !/^\d/.test(fabCandidato)
      ) {
        const textoSemFabricante = limparTextoLinha(texto.replace(fabCandidato, ' '));
        return { fabricante: fabCandidato, textoSemFabricante };
      }
    }
  }

  return { fabricante: '', textoSemFabricante: texto };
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
  // Preserva o texto bruto (com espaços de coluna do PDF) antes de colapsar
  const textoBruto = String(linha.texto || '').trim();
  const textoOriginal = limparTextoLinha(textoBruto);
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

  // Usa texto bruto (com espaços de coluna) para o cabeçalho, sem colapsar
  const cabecalhoLinhaBruto = extrairTrechoCabecalho(textoBruto);
  const { fabricante: fabricanteCabecalho, textoSemFabricante } = extrairFabricanteDoCabecalho(
    limparTextoLinha(cabecalhoLinhaBruto), // texto limpo (espaços colapsados) para estratégias 1,2,4,5
    cabecalhoLinhaBruto,                   // texto bruto (espaços duplos preservados) para estratégia 3 (colunas)
  );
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
  const unidadeFinal = limparNomeProduto(unidade?.sigla || produtoReferencia?.unidade || 'UN');
  let unidadeConteudoFinal = limparNomeProduto(apresentacaoLinha || produtoReferencia?.apresentacao || '');
  if (unidadeFinal === 'UN' && !unidadeConteudoFinal) {
    unidadeConteudoFinal = '1 UN';
  }

  return {
    id: itemVazio.id,
    codigo: codigoFinal,
    nomeProduto: nomeFinal,
    grupo: grupoFinal,
    fabricante: fabricanteFinal,
    quantidade: '',
    unidade: unidadeFinal,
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
