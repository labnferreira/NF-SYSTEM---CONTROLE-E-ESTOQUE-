import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { CotacaoFinalItemPreco } from '../types/cotacao';

GlobalWorkerOptions.workerSrc = pdfWorkerSrc;

type PdfToken = {
  text: string;
  x: number;
  y: number;
  page: number;
};

type PdfRow = {
  page: number;
  y: number;
  tokens: PdfToken[];
};

type ColumnKey =
  | 'item'
  | 'codigo'
  | 'nomeProduto'
  | 'grupo'
  | 'fabricante'
  | 'quantidade'
  | 'unidade'
  | 'unidadeConteudo'
  | 'valorUnitario'
  | 'valorPorUnidade'
  | 'desconto'
  | 'valorTotal';

const COLUNAS_NUMERICAS: ColumnKey[] = [
  'item',
  'codigo',
  'quantidade',
  'unidadeConteudo',
  'valorUnitario',
  'valorPorUnidade',
  'desconto',
  'valorTotal',
];

const COLUNAS_TEXTO_PESADO: ColumnKey[] = ['nomeProduto', 'grupo', 'fabricante'];

type ColumnRange = {
  key: ColumnKey;
  anchor: number;
  start: number;
  end: number;
};

type DebugInfo = {
  tokens: PdfToken[];
  rows: PdfRow[];
  headerInfo: { rowIndex: number; anchors: Partial<Record<ColumnKey, number>> } | null;
  ranges: ColumnRange[];
  items: CotacaoFinalItemPreco[];
};

const normalizar = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const HEADER_PADROES: Array<{ key: ColumnKey; patterns: RegExp[] }> = [
  { key: 'item', patterns: [/^item$/i, /^#$/i] },
  { key: 'codigo', patterns: [/^cod(?:igo)?$/i, /^ref(?:\.|erencia)?$/i, /^cod\.?$/i, /^sku$/i, /^cod\.bar(?:ras)?$/i] },
  {
    key: 'nomeProduto',
    patterns: [
      /^(produto|nome|descr(?:icao)?|descricao|especific(?:acao)?|desc(?:\.|ricao)?)$/i,
      /^prod\.?$/i,
    ],
  },
  { key: 'grupo', patterns: [/^grupo$/i, /^classif(?:icacao)?$/i, /^categ(?:oria)?$/i, /^gru\.?$/i] },
  { key: 'fabricante', patterns: [/^(fabricante|marca|fab|fornecedor|laboratorio|lab\.?|forn\.?)$/i] },
  { key: 'quantidade', patterns: [/^(qtd|quantidade|qtd\.|quant\.?)$/i] },
  { key: 'unidade', patterns: [/^un$/i, /^und\.?$/i, /^unid\.?$/i, /^unidade$/i, /^unid\.?\s*med(?:ida)?\.?$/i] },
  {
    key: 'unidadeConteudo',
    patterns: [
      /^(unidade\s*de\s*conteudo|conteudo\s*unidade|conteudo|apresentacao|embalagem|volume|und\s*conteudo|und\.?\s*conteudo|conteudo.*und)$/i,
    ],
  },
  {
    key: 'valorUnitario',
    patterns: [
      /^(valor\s*unit[aá]rio|vl\.?\s*unit[aá]rio|pre[cç]o\s*unit[aá]rio|pre[cç]o|vl\.?\s*unit\.?|vlr\.?\s*unit[aá]rio|r\$\s*unit[aá]rio|unit[aá]rio)$/i,
    ],
  },
  {
    key: 'valorPorUnidade',
    patterns: [
      /^(valor\s*por\s*unidade|valor\s*\/\s*unidade|vl\.?\s*por\s*und\.?|pre[cç]o\s*por\s*unidade|vl\/un|vl\/und|custo\s*por\s*unidade|valor\s*unidade)$/i,
    ],
  },
  {
    key: 'desconto',
    patterns: [/^(desconto|desc\.?|%|perc\.?|porcentagem|desconto\s*%|desc%|desc\s*%)$/i],
  },
  {
    key: 'valorTotal',
    patterns: [/^(valor\s*total|vl\.?\s*total|total|pre[cç]o\s*total|vlr\.?\s*total|r\$\s*total|tot\.?)$/i],
  },
];

const RODAPE_OU_TOTAL_PATTERNS = [
  /^totalizador/i,
  /^sub[- ]?total/i,
  /^total(?:\s+geral)?\s*[:=]/i,
  /^observ(?:ac[ãa]o|oes)?/i,
  /^obs[\.:]/i,
  /^p[aá]gina\s*\d+(\s*de\s*\d+)?$/i,
  /^rodape/i,
  /^frete/i,
  /^ip(?:i|v[ae])/i,
  /^base\s*de\s*calculo/i,
  /^liquido\s*a\s*pagar/i,
  /^nota\s*fiscal/i,
];

const matchHeaderText = (text: string): ColumnKey | null => {
  const t = String(text || '').trim().replace(/[()\[\]]/g, '').replace(/\s{2,}/g, ' ');
  for (const { key, patterns } of HEADER_PADROES) {
    for (const re of patterns) {
      if (re.test(t)) return key;
    }
  }
  return null;
};

const ehRodapeOuTotalLinha = (row: PdfRow): boolean => {
  const wholeText = normalizar(row.tokens.map((t) => t.text).join(' '));
  if (!wholeText) return false;
  for (const re of RODAPE_OU_TOTAL_PATTERNS) {
    if (re.test(wholeText)) return true;
  }
  return false;
};

const encontrarAncoraHeaderPorCoordenadas = (
  row: PdfRow,
): Partial<Record<ColumnKey, number>> => {
  const anchors: Partial<Record<ColumnKey, number>> = {};
  const tokensSorted = [...row.tokens].sort((a, b) => a.x - b.x);
  if (tokensSorted.length === 0) return anchors;

  const janelaMaxGapX = 40;

  for (let i = 0; i < tokensSorted.length; i += 1) {
    let acc = tokensSorted[i].text;
    let anchorX = tokensSorted[i].x;
    let finalJ = i;
    for (let j = i + 1; j < tokensSorted.length; j += 1) {
      const prev = tokensSorted[j - 1];
      const curr = tokensSorted[j];
      const gap = curr.x - (prev.x + prev.text.length * 1.8);
      if (gap > janelaMaxGapX) break;
      acc = `${acc} ${curr.text}`;
      finalJ = j;
    }
    const key = matchHeaderText(acc);
    if (key) {
      if (anchors[key] === undefined) anchors[key] = anchorX;
    }
    for (let k = i; k <= finalJ; k += 1) {
      const single = matchHeaderText(tokensSorted[k].text);
      if (single && anchors[single] === undefined) {
        anchors[single] = tokensSorted[k].x;
      }
    }
  }

  // eslint-disable-next-line no-console
  console.debug('[PDF HEADER TOKENS] page=%s y=%f tokens(coord-based matches)=%o', row.page, row.y, anchors);

  return anchors;
};

const lerTokensDoPdf = async (file: File): Promise<PdfToken[]> => {
  const buffer = await file.arrayBuffer();
  const loadingTask = getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const tokens: PdfToken[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();
    for (const rawItem of textContent.items as Array<{ str?: string; transform?: number[] }>) {
      const text = String(rawItem?.str || '').trim();
      const transform = Array.isArray(rawItem?.transform) ? rawItem.transform : null;
      if (!text || !transform) continue;
      const t: PdfToken = {
        text,
        x: Number(transform[4] || 0),
        y: Number(transform[5] || 0),
        page: pageNumber,
      };
      tokens.push(t);
      // eslint-disable-next-line no-console
      console.debug('[PDF TOKEN] page=%s x=%f y=%f text="%s"', t.page, t.x.toFixed(2), t.y.toFixed(2), t.text);
    }
  }

  return tokens;
};

const agruparLinhas = (tokens: PdfToken[]): PdfRow[] => {
  const ordenados = [...tokens].sort((a, b) => {
    if (a.page !== b.page) return b.page - a.page;
    if (Math.abs(a.y - b.y) <= 2) return a.x - b.x;
    return b.y - a.y;
  });
  const rows: PdfRow[] = [];

  for (const token of ordenados) {
    const row = rows.find((current) => current.page === token.page && Math.abs(current.y - token.y) <= 2.5);
    if (row) {
      row.tokens.push(token);
    } else {
      rows.push({ page: token.page, y: token.y, tokens: [token] });
    }
  }

  const rowsFinal = rows.map((row) => ({
    ...row,
    tokens: row.tokens.sort((a, b) => a.x - b.x),
  }));

  for (let r = 0; r < rowsFinal.length; r += 1) {
    const row = rowsFinal[r];
    // eslint-disable-next-line no-console
    console.debug(
      '[PDF ROW] idx=%d page=%s y=%f tokens=[%s]',
      r,
      row.page,
      row.y.toFixed(2),
      row.tokens.map((t) => `{x:${t.x.toFixed(1)} "${t.text}"}`).join(', '),
    );
  }
  return rowsFinal;
};

const detectarHeaderRow = (
  rows: PdfRow[],
): { rowIndex: number; anchors: Partial<Record<ColumnKey, number>>; headerKeys: Set<ColumnKey> } | null => {
  for (let i = 0; i < Math.min(rows.length, 120); i += 1) {
    const row = rows[i];
    const anchors = encontrarAncoraHeaderPorCoordenadas(row);
    const keysFound = Object.keys(anchors).length as number;
    const hasQuantidade = !!anchors.quantidade;
    const hasNome = !!anchors.nomeProduto;
    const hasTotal = !!anchors.valorTotal;
    const hasUnidade = !!anchors.unidade;
    const hasUnitario = !!anchors.valorUnitario;
    const countRelevantes = [hasQuantidade, hasNome, hasTotal, hasUnidade, hasUnitario].filter(Boolean).length;
    if (keysFound >= 3 && countRelevantes >= 3) {
      // eslint-disable-next-line no-console
      console.info(
        '[PDF HEADER DETECTADO] Linha %d page=%s y=%f anchors=%o keys=%d relevantes=%d',
        i,
        row.page,
        row.y.toFixed(2),
        anchors,
        keysFound,
        countRelevantes,
      );
      return { rowIndex: i, anchors, headerKeys: new Set(Object.keys(anchors) as ColumnKey[]) };
    }
  }
  // eslint-disable-next-line no-console
  console.warn('[PDF HEADER] NÃO encontrado nas primeiras 120 linhas.');
  return null;
};

const calcularRangesColunas = (anchors: Partial<Record<ColumnKey, number>>): ColumnRange[] => {
  const sorted = (Object.entries(anchors) as Array<[ColumnKey, number]>)
    .filter(([, x]) => Number.isFinite(x))
    .sort((a, b) => a[1] - b[1]);
  if (sorted.length === 0) return [];
  const ranges: ColumnRange[] = sorted.map(([key, anchor], idx) => {
    const prevAnchor = idx > 0 ? sorted[idx - 1][1] : anchor - 300;
    const nextAnchor = idx < sorted.length - 1 ? sorted[idx + 1][1] : anchor + 300;
    const start = (prevAnchor + anchor) / 2;
    const end = (anchor + nextAnchor) / 2;
    return { key, anchor, start, end };
  });
  // eslint-disable-next-line no-console
  console.info(
    '[PDF COLUNAS (RANGES)] %d colunas → %o',
    ranges.length,
    ranges.map((r) => `${r.key} [${r.start.toFixed(1)} ← anchor ${r.anchor.toFixed(1)} → ${r.end.toFixed(1)}]`),
  );
  return ranges;
};

const tokenParaColuna = (token: PdfToken, ranges: ColumnRange[]): ColumnRange | null => {
  for (const r of ranges) {
    if (token.x >= r.start && token.x < r.end) return r;
  }
  let best: ColumnRange | null = null;
  let bestDist = Infinity;
  for (const r of ranges) {
    const d = Math.abs(token.x - r.anchor);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
};

type RowCellValues = Record<ColumnKey, string[]>;

const emptyCells = (): RowCellValues =>
  ({
    item: [],
    codigo: [],
    nomeProduto: [],
    grupo: [],
    fabricante: [],
    quantidade: [],
    unidade: [],
    unidadeConteudo: [],
    valorUnitario: [],
    valorPorUnidade: [],
    desconto: [],
    valorTotal: [],
  } as RowCellValues);

const rowToCells = (row: PdfRow, ranges: ColumnRange[]): RowCellValues => {
  const cells = emptyCells();
  const assignments: Array<{ token: string; x: number; col: ColumnKey | null }> = [];
  for (const token of row.tokens) {
    const col = tokenParaColuna(token, ranges);
    if (col) cells[col.key].push(token.text);
    assignments.push({ token: token.text, x: token.x, col: col ? col.key : null });
  }
  // eslint-disable-next-line no-console
  console.debug(
    '[PDF CELL] page=%s y=%f → assignments=%o cells=%o',
    row.page,
    row.y.toFixed(2),
    assignments,
    Object.fromEntries(
      (Object.entries(cells) as Array<[ColumnKey, string[]]>).filter(([, v]) => v.length > 0),
    ),
  );
  return cells;
};

const rowCellsTemNumerico = (cells: RowCellValues): boolean => COLUNAS_NUMERICAS.some((k) => cells[k].length > 0);

const rowCellsApenasTextoPesado = (cells: RowCellValues): boolean => {
  const temTexto = COLUNAS_TEXTO_PESADO.some((k) => cells[k].length > 0);
  const temNum = rowCellsTemNumerico(cells);
  return temTexto && !temNum;
};

const UNIDADES_VALIDAS_REGEX =
  /^(UN|UND|CX|CAIXA|KT|KIT|RL|FR|FRASCO|BB|BEBEDOURO|PC|PECA|L|LT|LITRO|LITROS|ML|MILILITRO|GR|G|GRAMA|KG|QUILO|M|MT|METRO|CM|MM|JGO|JOGO|PAR|PR|DUZIA|DZ|POTE|POT|GAL|GALAO|SACHE|SACH|TUBO|TUB|CA|CAT|AMPOU|AMP|FLACON|FLAC|BLISTER|BLI|BLS|CAR|CARTA)$/i;

const PALAVRAS_PROIBIDAS_NO_NOME: string[] = [
  'DESCONTO', 'FRETE', 'TOTAL LÍQUIDO', 'TOTAL BRUTO', 'TOTAL', 'CLIENTE', 'RAZÃO SOCIAL', 'RAZAO SOCIAL',
  'CPF', 'CNPJ', 'ENDEREÇO', 'ENDERECO', 'BAIRRO', 'CIDADE', 'UF', 'CEP', 'TELEFONE', 'WHATSAPP', 'WHATS APP',
  'CONFERENTE', 'COMPROVANTE', 'PÁGINA', 'PAGINA', 'ITENS LISTADOS', 'PRÉ-VENDA', 'PRE-VENDA',
  'CONDIÇÃO DE PAGAMENTO', 'CONDICAO DE PAGAMENTO', 'VENDEDOR', 'DATA', 'NÚMERO', 'NUMERO', 'OBSERVAÇÃO', 'OBSERVACAO',
];

const palavraEscape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const palavrasSrc = '(?<![A-Z0-9])(' + PALAVRAS_PROIBIDAS_NO_NOME.map(palavraEscape).join('|') + ')(?![A-Z0-9])';
const PALAVRAS_PROIBIDAS_REGEX = new RegExp(palavrasSrc, 'i');

const loteValRegexSrc = [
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
const regexLoteValCNPJ = new RegExp(loteValRegexSrc, 'i');

const extrairRacioLoteValCnpj = (nome: string): number => {
  const texto = String(nome || '').replace(/\s+/g, ' ').trim();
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
  const str = String(raw || '').replace(/\s+/g, '').trim();
  if (!str) return null;
  const temVirgula = /,\d{1,4}$/.test(str);
  const temMilhar = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(str);
  if (temMilhar || temVirgula) {
    const n = Number(str.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  if (/^\d+(\.\d+)?$/.test(str)) {
    const n = Number(str);
    return Number.isFinite(n) ? n : null;
  }
  if (/^\d+(,\d+)?$/.test(str)) {
    const n = Number(str.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  const dig = str.replace(/[^\d,.\-+]/g, '');
  if (!dig) return null;
  const n = Number(dig.replace(/\./g, '').replace(',', '.'));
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
    nomeOk: boolean;
    qtdOk: boolean;
    qtdNumero: number | null;
    unOk: boolean;
    precoOk: boolean;
    precoUnitNumero: number | null;
    precoTotalNumero: number | null;
    nomePalavraProibida: string | null;
    nomeRacioLoteValCnpj: number;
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
  if (nomePalavraProibida) {
    motivo = `NOME CONTÉM PALAVRA PROIBIDA: "${nomePalavraProibida}"`;
  } else if (nomeRacioLoteValCnpj > 0.4) {
    motivo = `TEXTO COM ${(nomeRacioLoteValCnpj * 100).toFixed(0)}% DE LOTES / VALIDADE / CNPJ (limite 40%)`;
  } else if (!nomeOk) {
    motivo = 'NOME DO PRODUTO AUSENTE';
  } else if (!qtdOk) {
    motivo = qtdNumero === null
      ? `QUANTIDADE INVÁLIDA: não-numérica "${it.quantidade}"`
      : `QUANTIDADE INVÁLIDA: zero ou negativa (${qtdNumero})`;
  } else if (!unOk) {
    motivo = `UNIDADE INVÁLIDA ("${it.unidade}") — aceitas UN/CX/KT/RL/FR/BB/PC/LT/ML/GR/KG/M...`;
  } else if (!precoOk) {
    motivo = `VALOR UNITÁRIO (${precoUnitNumero}) E VALOR TOTAL (${precoTotalNumero}) AMBOS INVÁLIDOS OU ≤ 0`;
  }

  const valido = !motivo;
  const paraRevisao = valido && score < 0.9;

  return {
    valido,
    paraRevisao,
    motivoRejeicao: motivo,
    scoreConfianca: score,
    campos: {
      nomeOk, qtdOk, qtdNumero, unOk, precoOk, precoUnitNumero, precoTotalNumero,
      nomePalavraProibida, nomeRacioLoteValCnpj,
    },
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
      `LINHA #${i + 1} NOME="${String(it.nomeProduto || '').slice(0, 70)}" ` +
      `QTD="${it.quantidade}" UN="${it.unidade}" VLUNIT="${it.valorUnitario}" VLTOT="${it.valorTotal}" ` +
      `GRUPO="${it.grupo}" FAB="${it.fabricante}" UNDCONTEUDO="${it.unidadeConteudo}" DESCONTO="${it.desconto}"`;
    const campos =
      `{nomeOk=${v.campos.nomeOk} qtdOk=${v.campos.qtdOk}(${v.campos.qtdNumero}) unOk=${v.campos.unOk} ` +
      `precoOk=${v.campos.precoOk}(unit=${v.campos.precoUnitNumero}/tot=${v.campos.precoTotalNumero}) ` +
      `palavraProibida=${JSON.stringify(v.campos.nomePalavraProibida)} loteValRatio=${(v.campos.nomeRacioLoteValCnpj * 100).toFixed(0)}%}`;

    if (!v.valido) {
      // eslint-disable-next-line no-console
      console.warn(
        '%c[PDF REJECT]%c Motivo: %s\n  Linha: %s\n  Campos encontrados: %s\n  Score: %s%',
        'background:#c00;color:#fff;font-weight:bold',
        'font-weight:bold',
        v.motivoRejeicao,
        linhaDiagnostico,
        campos,
        (v.scoreConfianca * 100).toFixed(1),
      );
      rejeitados.push({
        item: it,
        motivo: v.motivoRejeicao || '(sem motivo)',
        score: v.scoreConfianca,
        linhaDiagnostico,
      });
      continue;
    }

    if (v.paraRevisao) {
      // eslint-disable-next-line no-console
      console.warn(
        '%c[PDF REVIEW]%c Score %s% < 90% → lista de revisão.\n  Linha: %s\n  Campos encontrados: %s',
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

const ancorasIguais = (a: Partial<Record<ColumnKey, number>>, b: Partial<Record<ColumnKey, number>>) => {
  const keysA = new Set(Object.keys(a));
  const keysB = new Set(Object.keys(b));
  if (keysA.size !== keysB.size) return false;
  for (const k of Array.from(keysA) as ColumnKey[]) {
    if (Math.abs((a[k] as number) - (b[k] as number)) > 18) return false;
  }
  return true;
};

const itemVazioUtil = (item: CotacaoFinalItemPreco): boolean => {
  const nomeLimpo = String(item.nomeProduto || '').trim();
  const totalLimpo = String(item.valorTotal || '').replace(/[.\s,]/g, '');
  const qtdLimpa = String(item.quantidade || '').replace(/[.\s,]/g, '');
  const unitLimpo = String(item.valorUnitario || '').replace(/[.\s,]/g, '');
  if (nomeLimpo.length >= 4) return false;
  if (totalLimpo.length >= 2 || qtdLimpa.length >= 1 || unitLimpo.length >= 2) return false;
  return true;
};

const juntar = (parts: string[]): string =>
  ((parts as string[] | null | undefined) ?? []).join(' ').replace(/\s+/g, ' ').trim();

const construirItemAPartirDasCells = (
  cells: RowCellValues,
): CotacaoFinalItemPreco => ({
  id: crypto.randomUUID(),
  nomeProduto: juntar(cells.nomeProduto),
  grupo: juntar(cells.grupo),
  fabricante: juntar(cells.fabricante),
  quantidade: juntar(cells.quantidade),
  unidade: juntar(cells.unidade),
  unidadeConteudo: juntar(cells.unidadeConteudo),
  valorUnitario: juntar(cells.valorUnitario),
  desconto: juntar(cells.desconto),
  valorTotal: juntar(cells.valorTotal),
  selecionado: true,
});

const extrairItensDasLinhas = (
  rows: PdfRow[],
  headerInfo: { rowIndex: number; anchors: Partial<Record<ColumnKey, number>>; headerKeys: Set<ColumnKey> },
): CotacaoFinalItemPreco[] => {
  const ranges = calcularRangesColunas(headerInfo.anchors);
  if (ranges.length === 0) return [];

  const items: CotacaoFinalItemPreco[] = [];
  const itemPages: number[] = [];

  for (let i = headerInfo.rowIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];

    const headerAnchors = encontrarAncoraHeaderPorCoordenadas(row);
    const contaHeader = Object.keys(headerAnchors).length;
    const headerFlags = [
      headerAnchors.quantidade,
      headerAnchors.valorTotal,
      headerAnchors.nomeProduto,
      headerAnchors.unidade,
    ].filter(Boolean).length;
    if (contaHeader >= 3 && headerFlags >= 2 && ancorasIguais(headerInfo.anchors, headerAnchors)) {
      continue;
    }

    if (ehRodapeOuTotalLinha(row)) continue;

    const cells = rowToCells(row, ranges);
    const temNum = rowCellsTemNumerico(cells);
    const apenasTexto = rowCellsApenasTextoPesado(cells);

    if (!temNum && !apenasTexto) continue;

    const ultimo = items[items.length - 1];
    const ultimaItemPage = itemPages[itemPages.length - 1] || 0;
    const mesmaPagina = ultimaItemPage === 0 || row.page === 0 || ultimaItemPage === row.page;

    if (apenasTexto && ultimo && mesmaPagina && !temNum) {
      const addNome = juntar(cells.nomeProduto);
      const addGrupo = juntar(cells.grupo);
      const addFabricante = juntar(cells.fabricante);
      if (addNome) ultimo.nomeProduto = [String(ultimo.nomeProduto || ''), addNome].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      if (addGrupo) ultimo.grupo = [String(ultimo.grupo || ''), addGrupo].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      if (addFabricante) ultimo.fabricante = [String(ultimo.fabricante || ''), addFabricante].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      continue;
    }

    const novo = construirItemAPartirDasCells(cells);
    items.push(novo);
    itemPages.push(row.page);
  }

  return items.filter((it) => !itemVazioUtil(it));
};

const detectarHeaderRowNaPagina = (
  rows: PdfRow[],
): { rowIndex: number; anchors: Partial<Record<ColumnKey, number>>; headerKeys: Set<ColumnKey> } | null => {
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const anchors = encontrarAncoraHeaderPorCoordenadas(row);
    const keysFound = Object.keys(anchors).length as number;
    const countRelevantes = [
      !!anchors.quantidade,
      !!anchors.nomeProduto,
      !!anchors.valorTotal,
      !!anchors.unidade,
      !!anchors.valorUnitario,
    ].filter(Boolean).length;
    if (keysFound >= 3 && countRelevantes >= 3) {
      return { rowIndex: i, anchors, headerKeys: new Set(Object.keys(anchors) as ColumnKey[]) };
    }
  }
  return null;
};

const tokensParaRoundsXDistintos = (rows: PdfRow[]): number[] => {
  const hist = new Map<number, number>();
  for (const r of rows) {
    for (const t of r.tokens) {
      const key = Math.round(t.x);
      hist.set(key, (hist.get(key) || 0) + 1);
    }
  }
  return Array.from(hist.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 16)
    .map(([x]) => x)
    .sort((a, b) => a - b);
};

const detectarTabelaPorColunasDistintas = (rows: PdfRow[]): { anchors: Partial<Record<ColumnKey, number>> } | null => {
  const linhasRelevantes = rows.filter((r) => !ehRodapeOuTotalLinha(r));
  if (linhasRelevantes.length < 2) return null;
  const xs = tokensParaRoundsXDistintos(linhasRelevantes);
  if (xs.length < 4) return null;
  const anchors: Partial<Record<ColumnKey, number>> = {
    nomeProduto: xs[0],
    quantidade: xs[Math.max(0, xs.length - 4)],
    unidade: xs[Math.max(0, xs.length - 3)],
    valorUnitario: xs[Math.max(0, xs.length - 2)],
    valorTotal: xs[xs.length - 1],
  };
  const ranges = calcularRangesColunas(anchors);
  let linhasComNumerico = 0;
  for (const r of linhasRelevantes) {
    const cells = rowToCells(r, ranges);
    if (rowCellsTemNumerico(cells)) linhasComNumerico += 1;
    if (linhasComNumerico >= 2) return { anchors };
  }
  return null;
};

const extrairItensPorFallBackColunasDistintas = (
  rows: PdfRow[],
  anchors: Partial<Record<ColumnKey, number>>,
): CotacaoFinalItemPreco[] => {
  const ranges = calcularRangesColunas(anchors);
  if (ranges.length === 0) return [];
  const items: CotacaoFinalItemPreco[] = [];
  for (const row of rows) {
    if (ehRodapeOuTotalLinha(row)) continue;
    const cells = rowToCells(row, ranges);
    if (!rowCellsTemNumerico(cells) && !rowCellsApenasTextoPesado(cells)) continue;
    const ult = items[items.length - 1];
    if (rowCellsApenasTextoPesado(cells) && ult) {
      if (cells.nomeProduto.length > 0) ult.nomeProduto = juntar([String(ult.nomeProduto || ''), juntar(cells.nomeProduto)]);
      if (cells.grupo.length > 0) ult.grupo = juntar([String(ult.grupo || ''), juntar(cells.grupo)]);
      if (cells.fabricante.length > 0) ult.fabricante = juntar([String(ult.fabricante || ''), juntar(cells.fabricante)]);
      continue;
    }
    items.push(construirItemAPartirDasCells(cells));
  }
  return items.filter((it) => !itemVazioUtil(it));
};

const sortRowsCrescentePorYPagina = (rows: PdfRow[]): PdfRow[] =>
  [...rows].sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    return b.y - a.y;
  });

type PaginaExtracao = {
  tokens: PdfToken[];
  rowsAsc: PdfRow[];
  tabelaEncontrada: boolean;
  produtos: CotacaoFinalItemPreco[];
  modo: 'header' | 'fallback-colunas' | 'nenhum';
  anchors?: Partial<Record<ColumnKey, number>>;
  ranges?: ColumnRange[];
};

const extrairPagina = async (
  pdf: Awaited<ReturnType<typeof import('pdfjs-dist').getDocument>['promise']>,
  pageNumber: number,
): Promise<PaginaExtracao> => {
  const page = await pdf.getPage(pageNumber);
  const textContent = await page.getTextContent();
  const tokens: PdfToken[] = [];
  for (const rawItem of textContent.items as Array<{ str?: string; transform?: number[] }>) {
    const text = String(rawItem?.str || '').trim();
    const transform = Array.isArray(rawItem?.transform) ? rawItem.transform : null;
    if (!text || !transform) continue;
    tokens.push({
      text,
      x: Number(transform[4] || 0),
      y: Number(transform[5] || 0),
      page: pageNumber,
    });
  }
  const rowsRaw = agruparLinhas(tokens);
  const rowsAsc = sortRowsCrescentePorYPagina(rowsRaw);
  const headerInfo = detectarHeaderRowNaPagina(rowsAsc);
  if (headerInfo) {
    const produtos = extrairItensDasLinhas(rowsAsc, headerInfo);
    const ranges = calcularRangesColunas(headerInfo.anchors);
    return {
      tokens,
      rowsAsc,
      tabelaEncontrada: true,
      produtos,
      modo: 'header',
      anchors: headerInfo.anchors,
      ranges,
    };
  }
  const fallback = detectarTabelaPorColunasDistintas(rowsAsc);
  if (fallback) {
    const produtos = extrairItensPorFallBackColunasDistintas(rowsAsc, fallback.anchors);
    const ranges = calcularRangesColunas(fallback.anchors);
    return {
      tokens,
      rowsAsc,
      tabelaEncontrada: produtos.length > 0,
      produtos,
      modo: 'fallback-colunas',
      anchors: fallback.anchors,
      ranges,
    };
  }
  return {
    tokens,
    rowsAsc,
    tabelaEncontrada: false,
    produtos: [],
    modo: 'nenhum',
  };
};

const removerDuplicadosResiduais = (items: CotacaoFinalItemPreco[]): CotacaoFinalItemPreco[] => {
  const seen = new Set<string>();
  const result: CotacaoFinalItemPreco[] = [];
  for (const it of items) {
    const key = [
      String(it.nomeProduto || '').trim().toLowerCase(),
      String(it.grupo || '').trim().toLowerCase(),
      String(it.fabricante || '').trim().toLowerCase(),
      String(it.quantidade || '').trim(),
      String(it.unidade || '').trim(),
      String(it.unidadeConteudo || '').trim(),
      String(it.valorUnitario || '').trim(),
      String(it.valorTotal || '').trim(),
    ].join('||');
    if (seen.has(key)) {
      // eslint-disable-next-line no-console
      console.debug('[PDF DEDUP] Removendo duplicado: "%s"', it.nomeProduto);
      continue;
    }
    seen.add(key);
    result.push(it);
  }
  return result;
};

const combinarItensComReferenciaNoNomeProduto = (
  referencia: CotacaoFinalItemPreco[],
  complementares: CotacaoFinalItemPreco[],
): CotacaoFinalItemPreco[] => (complementares.length === 0 ? referencia : referencia.length === 0 ? complementares : referencia);

const combinarItensExtraidos = (
  tabular: CotacaoFinalItemPreco[],
  extra: CotacaoFinalItemPreco[],
): CotacaoFinalItemPreco[] => (tabular.length > 0 ? tabular : extra);

export const combinarResultadosCotacaoFinal = (
  referencia: CotacaoFinalItemPreco[],
  complementares: CotacaoFinalItemPreco[],
) => removerDuplicadosResiduais(combinarItensComReferenciaNoNomeProduto(referencia, complementares));

export const extrairItensCotacaoDoPdf = async (file: File): Promise<CotacaoFinalItemPreco[]> => {
  // eslint-disable-next-line no-console
  console.groupCollapsed('[PDF EXTRAÇÃO] Iniciando: "%s" (%d bytes)', file.name, file.size);
  try {
    const buffer = await file.arrayBuffer();
    const loadingTask = getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const totalPaginas = Number(pdf.numPages) || 0;
    // eslint-disable-next-line no-console
    console.info('[PDF] Total de páginas: %d', totalPaginas);

    const paginas: PaginaExtracao[] = [];
    const todosTokens: PdfToken[] = [];
    const todosRows: PdfRow[] = [];
    const produtosBrutos: CotacaoFinalItemPreco[] = [];

    for (let pageNumber = 1; pageNumber <= totalPaginas; pageNumber += 1) {
      const extracao = await extrairPagina(pdf, pageNumber);
      paginas.push(extracao);
      todosTokens.push(...extracao.tokens);
      todosRows.push(...extracao.rowsAsc);
      produtosBrutos.push(...extracao.produtos);
      // eslint-disable-next-line no-console
      console.info(
        '[PDF] Página %d: tabela encontrada = %s',
        pageNumber,
        extracao.tabelaEncontrada ? 'SIM' : 'NÃO',
      );
      // eslint-disable-next-line no-console
      console.info('[PDF] Página %d: produtos encontrados = %d', pageNumber, extracao.produtos.length);
    }

    const deduplicados = removerDuplicadosResiduais(produtosBrutos);
    const splitValidacao = aplicarValidacaoSemantica(deduplicados);
    const validos = splitValidacao.validos;

    const debug: DebugInfo & {
      paginas: PaginaExtracao[];
      totalPaginas: number;
      splitValidacao: ValidacaoFinalSplit;
      revisao: CotacaoFinalItemPreco[];
      rejeitados: ValidacaoFinalSplit['rejeitados'];
    } = {
      tokens: todosTokens,
      rows: todosRows,
      headerInfo: null,
      ranges: [],
      items: deduplicados,
      paginas,
      totalPaginas,
      splitValidacao,
      revisao: splitValidacao.revisao,
      rejeitados: splitValidacao.rejeitados,
    };
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__PDF_DEBUG_LAST__ = debug;
      // eslint-disable-next-line no-console
      console.info(
        '[PDF DEBUG] window.__PDF_DEBUG_LAST__ disponível: {tokens, rows, paginas[], totalPaginas, items (brutos), splitValidacao:{validos,revisao,rejeitados}}.',
      );
    } catch (_) { /* sem-op SSR */ }

    // eslint-disable-next-line no-console
    console.info('[PDF] Total final de produtos = %d', validos.length + splitValidacao.revisao.length);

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
};

export const extrairTextoCotacaoDoPdf = async (file: File): Promise<string> => {
  const tokens = await lerTokensDoPdf(file);
  const rows = agruparLinhas(tokens);
  void combinarItensExtraidos;
  return rows.map((row) => row.tokens.map((token) => token.text).join(' ')).join('\n');
};
