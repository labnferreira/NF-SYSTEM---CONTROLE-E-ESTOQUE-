import { readFileSync, writeFileSync } from 'node:fs';

const orig = process.argv[2];
const out = process.argv[3];
let s = readFileSync(orig, 'utf8');

const BEFORE_ANCHOR = `const ancorasIguais = (a: Partial<Record<ColumnKey, number>>, b: Partial<Record<ColumnKey, number>>) => {
  const keysA = new Set(Object.keys(a));
  const keysB = new Set(Object.keys(b));
  if (keysA.size !== keysB.size) return false;
  for (const k of Array.from(keysA) as ColumnKey[]) {
    if (Math.abs((a[k] as number) - (b[k] as number)) > 18) return false;
  }
  return true;
};

`;

const palavraEscape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const palavraEscapeTS = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\\\$&');

const UNIDADES_TS =
  '/^(UN|UND|CX|CAIXA|KT|KIT|RL|FR|FRASCO|BB|BEBEDOURO|PC|PECA|L|LT|LITRO|LITROS|ML|MILILITRO|GR|G|GRAMA|KG|QUILO|M|MT|METRO|CM|MM|JGO|JOGO|PAR|PR|DUZIA|DZ|POTE|POT|GAL|GALAO|SACHE|SACH|TUBO|TUB|CA|CAT|AMPOU|AMP|FLACON|FLAC|BLISTER|BLI|BLS|CAR|CARTA)$/i';

const PROIBIDAS: string[] = [
  'DESCONTO','FRETE','TOTAL LÍQUIDO','TOTAL BRUTO','TOTAL','CLIENTE','RAZÃO SOCIAL','RAZAO SOCIAL',
  'CPF','CNPJ','ENDEREÇO','ENDERECO','BAIRRO','CIDADE','UF','CEP','TELEFONE','WHATSAPP','WHATS APP',
  'CONFERENTE','COMPROVANTE','PÁGINA','PAGINA','ITENS LISTADOS','PRÉ-VENDA','PRE-VENDA',
  'CONDIÇÃO DE PAGAMENTO','CONDICAO DE PAGAMENTO','VENDEDOR','DATA','NÚMERO','NUMERO','OBSERVAÇÃO','OBSERVACAO',
];

const PROIBIDAS_SRC_JS = '(?<![A-Z0-9])(' + PROIBIDAS.map(palavraEscape).join('|') + ')(?![A-Z0-9])';
const PROIBIDAS_SRC_TS = '(?<![A-Z0-9])(' + PROIBIDAS.map(palavraEscapeTS).join('|') + ')(?![A-Z0-9])';

const LOTE_VAL_SRC = [
  'LOT(?:E|Ê)?\\s*[:=]?\\s*[A-Z0-9]{2,}',
  'LOT\\.?:\\s*[A-Z0-9]{2,}',
  'VALID(?:A|Á)DE\\s*[:=]?\\s*\\d{1,2}[/\\-.]\\d{1,2}(?:[/\\-.]\\d{2,4})?',
  'VAL(?:\\.)?:\\s*\\d{1,2}[/\\-.]\\d{1,4}',
  'VCTO(?:\\.)?\\s*[:=]?\\s*\\d{1,2}[/\\-.]\\d{1,4}',
  'VENCIMENTO\\s*[:=]?\\s*\\d{1,2}[/\\-.]\\d{1,2}(?:[/\\-.]\\d{2,4})?',
  'CNPJ\\s*[:=]?\\s*\\d{2}[\\.\\s]?\\d{3}[\\.\\s]?\\d{3}[\\/\\s\\-]?\\d{4}[\\-\\s]?\\d{2}',
  'C\\.N\\.P\\.J\\.?\\s*[:=]?\\s*\\d',
  '\\d{2}\\.\\d{3}\\.\\d{3}\\/\\d{4}\\-\\d{2}',
].join('|');

const LOTE_VAL_SRC_TS = LOTE_VAL_SRC.replace(/\\/g, '\\\\');

const SEMANTIC_TS = `const UNIDADES_VALIDAS_REGEX =
  ${UNIDADES_TS};

const PALAVRAS_PROIBIDAS_NO_NOME: string[] = [
  ${PROIBIDAS.map((p) => `'${p.replace(/'/g, "\\'")}'`).join(',')},
];

const palavraEscape = (t: string) => t.replace(/[.*+?^${}()|[\\\\]\\\\\\\\]/g, '\\\\\\\\$&');
const palavrasSrc = '(?<![A-Z0-9])(' + PALAVRAS_PROIBIDAS_NO_NOME.map(palavraEscape).join('|') + ')(?![A-Z0-9])';
const PALAVRAS_PROIBIDAS_REGEX = new RegExp(palavrasSrc, 'i');
void PROIBIDAS_SRC_TS_MARKER;

const loteValRegexSrc = [
  'LOT(?:E|Ê)?\\\\\\\\s*[:=]?\\\\\\\\s*[A-Z0-9]{2,}',
  'LOT\\\\\\\\.?:\\\\\\\\s*[A-Z0-9]{2,}',
  'VALID(?:A|Á)DE\\\\\\\\s*[:=]?\\\\\\\\s*\\\\\\\\d{1,2}[/\\\\\\\\-.]\\\\\\\\d{1,2}(?:[/\\\\\\\\-.]\\\\\\\\d{2,4})?',
  'VAL(?:\\\\\\\\.)?:\\\\\\\\s*\\\\\\\\d{1,2}[/\\\\\\\\-.]\\\\\\\\d{1,4}',
  'VCTO(?:\\\\\\\\.)?\\\\\\\\s*[:=]?\\\\\\\\s*\\\\\\\\d{1,2}[/\\\\\\\\-.]\\\\\\\\d{1,4}',
  'VENCIMENTO\\\\\\\\s*[:=]?\\\\\\\\s*\\\\\\\\d{1,2}[/\\\\\\\\-.]\\\\\\\\d{1,2}(?:[/\\\\\\\\-.]\\\\\\\\d{2,4})?',
  'CNPJ\\\\\\\\s*[:=]?\\\\\\\\s*\\\\\\\\d{2}[\\\\\\\\.\\\\\\\\s]?\\\\\\\\d{3}[\\\\\\\\.\\\\\\\\s]?\\\\\\\\d{3}[\\\\\\\\/\\\\\\\\s\\\\\\\\-]?\\\\\\\\d{4}[\\\\\\\\-\\\\\\\\s]?\\\\\\\\d{2}',
  'C\\\\\\\\.N\\\\\\\\.P\\\\\\\\.J\\\\\\\\.?\\\\\\\\s*[:=]?\\\\\\\\s*\\\\\\\\d',
  '\\\\\\\\d{2}\\\\\\\\.\\\\\\\\d{3}\\\\\\\\.\\\\\\\\d{3}\\\\\\\\/\\\\\\\\d{4}\\\\\\\\-\\\\\\\\d{2}',
].join('|');
void LOTE_VAL_SRC_MARKER;

const regexLoteValCNPJ = new RegExp(loteValRegexSrc, 'i');
`;

if (!s.includes(BEFORE_ANCHOR)) {
  process.stderr.write('FAIL BEFORE_ANCHOR not found\n');
  process.exit(2);
}

const RE_ESCAPE_BLOCK = /const palavraEscape = \(t: string\) => t\.replace\(\/\[\.\\*\+\?\^\$\{\}\(\)\|\[\\]\\\\\]\/g, ['"]([^'"]+)['"]\);\s*\n\s*const palavrasSrc = ['"]\(\?<!\[A-Z0-9\]\)\([^'"]+\)\(\?!\[A-Z0-9\]\)['"];\s*\n\s*const PALAVRAS_PROIBIDAS_REGEX = new RegExp\(palavrasSrc, ['"]i['"]\);\s*\n\s*void PROIBIDAS_SRC_TS_MARKER;\s*\n\s*\n\s*const loteValRegexSrc = \[[\s\S]*?\]\.join\(['"]\|['"]\);\s*\n\s*void LOTE_VAL_SRC_MARKER;/;

const AFTER_PROIBIDAS = `const regexLoteValCNPJ = new RegExp(loteValRegexSrc, 'i');

const extrairRacioLoteValCnpj = (nome: string): number => {
  const texto = String(nome || '').replace(/\\\\\\\\s+/g, ' ').trim();
  if (!texto) return 0;
  let caracteres = 0;
  let cursor = 0;
  const re = new RegExp(regexLoteValCNPJ.source, regexLoteValCNPJ.flags + 'g');
  const matches = Array.from(texto.matchAll(re) || []);
  for (const m of matches) {
    const start = Number(m.index || 0);
    const len = String(m[0]).length;
    const end = start + len;
    if (end <= cursor) continue;
    const s = Math.max(cursor, start);
    const e = end;
    if (e > s) caracteres += (e - s);
    cursor = Math.max(cursor, e);
  }
  return caracteres / texto.length;
};

const parseNumerico = (raw: string): number | null => {
  const str = String(raw || '').replace(/\\\\\\\\s+/g, '').trim();
  if (!str) return null;
  const temVirgula = /,\\\\\\\\d{1,4}$/.test(str);
  const temMilhar = /^\\\\\\\\d{1,3}(\\\\\\\\.\\\\\\\\d{3})+(,\\\\\\\\d+)?$/.test(str);
  if (temMilhar || temVirgula) {
    const n = Number(str.replace(/\\\\\\\\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  if (/^\\\\\\\\d+(\\\\\\\\.\\\\\\\\d+)?$/.test(str)) {
    const n = Number(str); return Number.isFinite(n) ? n : null;
  }
  if (/^\\\\\\\\d+(,\\\\\\\\d+)?$/.test(str)) {
    const n = Number(str.replace(',', '.')); return Number.isFinite(n) ? n : null;
  }
  const dig = str.replace(/[^\\\\\\\\d,.\\\\\\\\-+]/g, '');
  if (!dig) return null;
  const n = Number(dig.replace(/\\\\\\\\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const unidadeValida = (u: string): boolean => UNIDADES_VALIDAS_REGEX.test(String(u || '').trim());

const textoContemPalavraProibida = (n: string): string | null => {
  const m = String(n || '').match(PALAVRAS_PROIBIDAS_REGEX);
  return m ? String(m[0]).toUpperCase() : null;
};

type ValidacaoResultado = {
  valido: boolean;
  paraRevisao: boolean;
  motivoRejeicao: string | null;
  scoreConfianca: number;
  campos: {
    nomeOk: boolean; qtdOk: boolean; qtdNumero: number | null; unOk: boolean; precoOk: boolean;
    precoUnitNumero: number | null; precoTotalNumero: number | null;
    nomePalavraProibida: string | null; nomeRacioLoteValCnpj: number;
  };
};

const avaliarItem = (it: CotacaoFinalItemPreco): ValidacaoResultado => {
  const nome = String(it.nomeProduto || '').trim();
  const nomeOk = nome.length >= 2;
  const qtdNumero = parseNumerico(it.quantidade);
  const qtdOk = qtdNumero !== null && qtdNumero > 0;
  const unOk = unidadeValida(it.unidade);
  const precoUnitNumero = parseNumerico(it.valorUnitario);
  const precoTotalNumero = parseNumerico(it.valorTotal);
  const precoOk =
    (precoUnitNumero !== null && precoUnitNumero > 0) ||
    (precoTotalNumero !== null && precoTotalNumero > 0);
  const nomePalavraProibida = textoContemPalavraProibida(nome);
  const nomeRacioLoteValCnpj = extrairRacioLoteValCnpj(nome);

  let score = 1;
  if (!nomeOk) score -= 0.3;
  if (!qtdOk) score -= 0.3;
  if (!unOk) score -= 0.25;
  if (!precoOk) score -= 0.25;
  if (nomePalavraProibida) score -= 1;
  if (nomeRacioLoteValCnpj > 0.4) score -= 1;
  if (nomeRacioLoteValCnpj > 0.2 && nomeRacioLoteValCnpj <= 0.4) score -= 0.15;
  if (!it.fabricante && !it.grupo) score -= 0.05;
  if (!it.unidadeConteudo && precoUnitNumero !== null && precoTotalNumero !== null) score -= 0.02;
  score = Math.max(0, Math.min(1, score));

  let motivo: string | null = null;
  if (nomePalavraProibida) motivo = \`NOME CONTÉM PALAVRA PROIBIDA: "\\\${nomePalavraProibida}"\`;
  else if (nomeRacioLoteValCnpj > 0.4)
    motivo = \`TEXTO COM \\\${(nomeRacioLoteValCnpj * 100).toFixed(0)}% DE LOTES / VALIDADE / CNPJ (limite 40%)\`;
  else if (!nomeOk) motivo = 'NOME DO PRODUTO AUSENTE';
  else if (!qtdOk)
    motivo = qtdNumero === null
      ? \`QUANTIDADE INVÁLIDA: não-numérica "\\\${it.quantidade}"\`
      : \`QUANTIDADE INVÁLIDA: zero ou negativa (\\\${qtdNumero})\`;
  else if (!unOk) motivo = \`UNIDADE INVÁLIDA ("\\\${it.unidade}") — aceitas UN/CX/KT/RL/FR/BB/PC/LT/ML/GR/KG/M...\`;
  else if (!precoOk)
    motivo = \`VALOR UNITÁRIO (\\\${precoUnitNumero}) E VALOR TOTAL (\\\${precoTotalNumero}) AMBOS INVÁLIDOS OU ≤ 0\`;

  const valido = !motivo;
  const paraRevisao = valido && score < 0.9;

  return {
    valido, paraRevisao, motivoRejeicao: motivo, scoreConfianca: score,
    campos: { nomeOk, qtdOk, qtdNumero, unOk, precoOk, precoUnitNumero, precoTotalNumero, nomePalavraProibida, nomeRacioLoteValCnpj },
  };
};

type ValidacaoFinalSplit = {
  validos: CotacaoFinalItemPreco[];
  revisao: CotacaoFinalItemPreco[];
  rejeitados: Array<{ item: CotacaoFinalItemPreco; motivo: string; score: number; linhaDiagnostico: string }>;
  linhasProcessadas: number;
};

const aplicarValidacaoSemantica = (items: CotacaoFinalItemPreco[]): ValidacaoFinalSplit => {
  const validos: CotacaoFinalItemPreco[] = [];
  const revisao: CotacaoFinalItemPreco[] = [];
  const rejeitados: ValidacaoFinalSplit['rejeitados'] = [];

  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    const v = avaliarItem(it);
    const linhaDiagnostico =
      \`LINHA #\\\${i + 1} NOME="\\\${String(it.nomeProduto || '').slice(0, 70)}" \` +
      \`QTD="\\\${it.quantidade}" UN="\\\${it.unidade}" VLUNIT="\\\${it.valorUnitario}" VLTOT="\\\${it.valorTotal}" \` +
      \`GRUPO="\\\${it.grupo}" FAB="\\\${it.fabricante}" UNDCONTEUDO="\\\${it.unidadeConteudo}" DESCONTO="\\\${it.desconto}"\`;
    const campos =
      \`{nomeOk=\\\${v.campos.nomeOk} qtdOk=\\\${v.campos.qtdOk}(\\\${v.campos.qtdNumero}) unOk=\\\${v.campos.unOk} \` +
      \`precoOk=\\\${v.campos.precoOk}(unit=\\\${v.campos.precoUnitNumero}/tot=\\\${v.campos.precoTotalNumero}) \` +
      \`palavraProibida=\\\${JSON.stringify(v.campos.nomePalavraProibida)} loteValRatio=\\\${(v.campos.nomeRacioLoteValCnpj * 100).toFixed(0)}%}\`;

    if (!v.valido) {
      // eslint-disable-next-line no-console
      console.warn(
        '%c[PDF REJECT]%c Motivo: %s\\\\n  Linha: %s\\\\n  Campos encontrados: %s\\\\n  Score: %s%',
        'background:#c00;color:#fff;font-weight:bold',
        'font-weight:bold',
        v.motivoRejeicao,
        linhaDiagnostico,
        campos,
        (v.scoreConfianca * 100).toFixed(1),
      );
      rejeitados.push({
        item: it, motivo: v.motivoRejeicao || '(sem motivo)', score: v.scoreConfianca, linhaDiagnostico,
      });
      continue;
    }

    if (v.paraRevisao) {
      // eslint-disable-next-line no-console
      console.warn(
        '%c[PDF REVIEW]%c Score %s% < 90% → lista de revisão.\\\\n  Linha: %s\\\\n  Campos encontrados: %s',
        'background:#f70;color:#fff;font-weight:bold',
        '',
        (v.scoreConfianca * 100).toFixed(1),
        linhaDiagnostico,
        campos,
      );
      revisao.push({ ...it, selecionado: false });
      continue;
    }

    // eslint-disable-next-line no-console
    console.info(
      '%c[PDF ACCEPT]%c Score %s% ✓ %s UN=%s QTD=%s VLUNIT=%s VLTOTAL=%s',
      'background:#0a0;color:#fff;font-weight:bold',
      '',
      (v.scoreConfianca * 100).toFixed(1),
      String(it.nomeProduto || '').slice(0, 60),
      it.unidade,
      it.quantidade,
      it.valorUnitario || '-',
      it.valorTotal || '-',
    );
    validos.push(it);
  }

  // eslint-disable-next-line no-console
  console.info(
    '%c[PDF VALIDAÇÃO]%c processadas=%d | ✅ ACEITOS=%d | ⚠️ REVISÃO=%d | ❌ REJEITADOS=%d',
    'background:#268;color:#fff;font-weight:bold',
    'font-weight:bold',
    items.length, validos.length, revisao.length, rejeitados.length,
  );

  return { validos, revisao, rejeitados, linhasProcessadas: items.length };
};

`;

const TAIL_AFTER_PROIBIDAS_MARKERS = AFTER_PROIBIDAS.replace(/\\\\\\\\/g, '\\').replace(/\\\\\\\$/g, '$').replace(/\\\\n/g, '\n');

// Build full semantic block by doing 2 post-replaces via regex to inject correct PROIBIDAS_SRC_TS and LOTE_VAL_SRC_TS.
const tmpBlock = BEFORE_ANCHOR + SEMANTIC_TS + TAIL_AFTER_PROIBIDAS_MARKERS;
const finalBlock = tmpBlock
  .replace(/const palavrasSrc = ['"][^'"]*['"];/, `const palavrasSrc = '${PROIBIDAS_SRC_TS.replace(/'/g, "\\'")}';`)
  .replace(/const loteValRegexSrc = \[[\s\S]*?\]\.join\(['"]\|['"]\);/, `const loteValRegexSrc = [\n  ${LOTE_VAL_SRC.split('|').map((x) => `'${x.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`).join(',\n  ')},\n].join('|');`)
  .replace(/void PROIBIDAS_SRC_TS_MARKER;\s*\n/, '')
  .replace(/void LOTE_VAL_SRC_MARKER;\s*\n/, '');

s = s.split(BEFORE_ANCHOR).join(finalBlock);

const EXPORT_OLD = /export const extrairItensCotacaoDoPdf\s*=\s*async\s*\(file:\s*File\)\s*:\s*Promise<CotacaoFinalItemPreco\[\]>\s*=>\s*\{[\s\S]*?\n\};/;
if (!EXPORT_OLD.test(s)) {
  process.stderr.write('FAIL EXPORT_OLD regex\n');
  process.exit(3);
}

const EXPORT_NEW = `export const extrairItensCotacaoDoPdf = async (file: File): Promise<CotacaoFinalItemPreco[]> => {
  // eslint-disable-next-line no-console
  console.groupCollapsed('[PDF EXTRAÇÃO] Iniciando: "%s" (%d bytes)', file.name, file.size);
  try {
    const tokens = await lerTokensDoPdf(file);
    const rows = agruparLinhas(tokens);
    const headerInfo = detectarHeaderRow(rows);
    let items: CotacaoFinalItemPreco[] = [];
    let ranges: ColumnRange[] = [];
    if (headerInfo) {
      items = extrairItensDasLinhas(rows, headerInfo);
      ranges = calcularRangesColunas(headerInfo.anchors);
    }
    if (items.length === 0) items = construirFallBackSeSemHeader(rows);
    const deduplicados = removerDuplicadosResiduais(items);
    const splitValidacao = aplicarValidacaoSemantica(deduplicados);
    const validos = splitValidacao.validos;
    const debug = {
      tokens,
      rows,
      headerInfo,
      ranges,
      items: deduplicados,
      splitValidacao,
      revisao: splitValidacao.revisao,
      rejeitados: splitValidacao.rejeitados,
    };
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__PDF_DEBUG_LAST__ = debug;
      // eslint-disable-next-line no-console
      console.info(
        '[PDF DEBUG] window.__PDF_DEBUG_LAST__ = { tokens, rows, headerInfo, ranges, items (brutos), splitValidacao, revisao, rejeitados }. validos=%d revisao=%d rejeitados=%d',
        validos.length, splitValidacao.revisao.length, splitValidacao.rejeitados.length,
      );
    } catch (_) { /* sem-op em SSR */ }
    if (validos.length === 0 && splitValidacao.revisao.length === 0 && splitValidacao.rejeitados.length === 0) {
      throw new Error('Não foi possível extrair itens deste PDF. Verifique se o arquivo possui texto selecionável.');
    }
    if (validos.length === 0) {
      // eslint-disable-next-line no-console
      console.warn(
        '[PDF AVISO] Nenhum item com score ≥ 90%%. Retornando REVISÃO (%d itens) como fallback.',
        splitValidacao.revisao.length,
      );
      return splitValidacao.revisao;
    }
    return validos;
  } finally {
    // eslint-disable-next-line no-console
    console.groupEnd();
  }
};`;

s = s.replace(EXPORT_OLD, EXPORT_NEW);

// Consistency: replace PROIBIDAS_SRC_JS placeholder (markers were already removed)
void PROIBIDAS_SRC_JS;

writeFileSync(out, s, 'utf8');
process.stdout.write('OK semântica injetada\n');
