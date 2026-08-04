import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { CotacaoFinalItemPreco } from '../types/cotacao';
import { extrairCotacaoFinalComIa } from './cotacaoFinalExtracaoApi';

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
      /^(produto|nome|descr(?:icao)?|descricao|especific(?:acao)?|desc(?:\.|ricao)?)(?:s|\s+(?:dos?|das?)\s*(?:produtos?|itens?))?$/i,
      /^descri[cç][aã]o(?:\s+(?:dos?|das?))?\s*(?:produtos?|itens?)?$/i,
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
  /^\s*total(?:\s+geral)?\s*$/i,
  /^total\s+(geral|liquido|bruto|itens|produto|produtos|nf|nota|pedido|ipi|icms|pis|cofins|st|substituicao|substituição)/i,
  /^liquido\s+a\s+pagar/i,
  /^valor\s+total\s+(da\s+)?(nota|nf|pedido)/i,
  /^observ(?:ac[ãa]o|oes)?/i,
  /^obs[\.:]/i,
  /^p[aá]gina\s*\d+(\s*de\s*\d+)?$/i,
  /^rodape/i,
  /^frete/i,
  /^ip(?:i|v[ae])/i,
  /^base\s*de\s*calculo/i,
  /^nota\s*fiscal/i,
  /^certifique\s+se\s+que/i,
  /^por\s+favor/i,
  /^atenciosamente/i,
  /^atenciosamente[,;]?\s*$/i,
  /^atenciosamente\s*[:\-]/i,
  /^dados\s+do\s+emitente/i,
  /^dados\s+do\s+destinatario/i,
  /^dados\s+da\s+(empresa|loja)/i,
  /^endereco\s+comercial/i,
  /^condic(?:ao|ã[o])\s+de\s+(pagamento|entrega)/i,
  /^formas?\s+de\s+pagamento/i,
  /^meios?\s+de\s+pagamento/i,
  /^vencimentos?\s+[:\-]?/i,
  /^(chave|acesso|nfce|nfe|danfe)\s+(de\s+)?(acesso|eletronica|digital)?/i,
  /^assinaturas?\s*(digitais?|eletrônicas|eletronicas)?\s*e?/i,
  /^emitente\s*[:\-]/i,
  /^destinat(?:a|á)rio\s*[:\-]/i,
  /^natureza\s+da\s+operação/i,
  /^finalidade\s+da\s+emissão/i,
  /^presença\s+do\s+comprador/i,
  /^modalidade\s+do\s+frete/i,
  /^informações?\s+complementares?/i,
  /^informacoes?\s+(adicionais|complementares|do\s+interesse)/i,
  /^processado?\s+por/i,
  /^registrado?\s+por/i,
  /^sistema\s+(emitido|gerado|emitente)/i,
  /^campanha(s)?\s+por\s+grupos?/i,
  /^compre\s+["']?valor\s+por\s+unidade["']?\s*>/i,
  /^vincule\s+grupos?\s+iguais/i,
  /^itens\s+selecionados/i,
  /^itens\s+inclu[ií]dos/i,
  /^cancelar\s+pedido/i,
  /^voltar\s+(para|ao)\s+/i,
  /^solicitante\s*[:\-]/i,
  /^autorizado\s+por\s*[:\-]/i,
  /^confirmar\s+pedido/i,
  /^numero\s+do\s+pedido/i,
  /^entrega\s*[:\-]/i,
  /^retirada\s+no\s+(local|balc[aã]o)/i,
  /^tipo\s+de\s+(entrega|retirada)/i,
  /^outras?\s+(desp|despesas?)/i,
  /^outros?\s+(valores?|custos?|acrescimos?|descontos?)/i,
  /^icms[\s:]/i,
  /^pis[\s:]/i,
  /^cofins[\s:]/i,
  /^st[\s:]/i,
  /^icms\s*st[\s:]/i,
  /^base\s+de\s+(calculo|c[aá]lculo)\s+icms/i,
  /^aliquota[\s:]/i,
  /^desconto(s)?\s+condicional/i,
  /^desconto(s)?\s+incondicional/i,
  /^seguro[\s:]/i,
  /^despesas?\s+(adicionais|acessorias)/i,
  /^dados\s+(bancarios?|banc[aá]rios?)/i,
  /^agencia[\s:]/i,
  /^conta\s+corrente/i,
  /^chave\s+pix/i,
  /^pix[\s:]/i,
  /^boleto(s)?[\s:]/i,
  /^cart[aã]o(es)?[\s:]/i,
  /^carn[eê][\s:]/i,
  /^transferencia[\s:]/i,
  /^ted[\s:]/i,
  /^doc[\s:]/i,
  /^agradecimento/i,
  /^obrigado/i,
  /^gratid[aã]o/i,
  /^voltar\s*/i,
  /^cancelar\s*/i,
  /^confirmar\s*/i,
  /^salvar\s*/i,
  /^enviar\s*/i,
  /^baixar\s+/i,
  /^imprimir\s+/i,
  /^exportar\s+/i,
  /^e[- ]?mail[:\s]/i,
  /^site[:\s]/i,
  /^facebook/i,
  /^instagram/i,
  /^whats(?:app)?[\s:]/i,
  /^telefone(s)?[\s:]/i,
  /^celular(es)?[\s:]/i,
  /^contato(s)?[\s:]/i,
  /^hor[aá]rio(s)?\s+de\s+(atendimento|funcionamento)/i,
  /^cnpj\s*(da\s+)?(matriz|filial|empresa)/i,
  /^inscrição\s+estadual/i,
  /^inscricao\s+(estadual|municipal)/i,
  /^r[íi]gulo\s+monet[aá]rio/i,
  /^conferência\s+da\s+(conferência|conferencia)/i,
  /^acertar?\s+(quantidade|conferencia|estoque)/i,
  /^garantia/i,
  /^aviso[s]?\s+(?:legais?|importantes?|jurídicos?|de\s+privacidade)/i,
  /^politica\s+de/i,
  /^política\s+de/i,
  /^termos?\s+de\s+(uso|contrato)/i,
  /^empresa\s+emite\s+nota\s+fiscal/i,
  /^este\s+documento\s+(tem|possui)\s+validade/i,
  /^n[úu]mero\s+(?:de\s+)?série/i,
  /^autoriza(?:[çc][aã]o|ção)\s+de\s+uso/i,
  /^casa\s+do\s+conselheiro/i,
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
  if (!row || !Array.isArray(row.tokens)) return cells;
  const assignments: Array<{ token: string; x: number; col: ColumnKey | null }> = [];
  for (const token of row.tokens) {
    const col = tokenParaColuna(token, ranges);
    if (col && cells[col.key]) {
      cells[col.key].push(token.text);
    }
    assignments.push({ token: token.text, x: token.x, col: col ? col.key : null });
  }
  return cells;
};

const rowCellsTemNumerico = (cells: RowCellValues): boolean =>
  Boolean(cells) && COLUNAS_NUMERICAS.some((k) => (cells[k]?.length ?? 0) > 0);

const rowCellsApenasTextoPesado = (cells: RowCellValues): boolean => {
  if (!cells) return false;
  const temTexto = COLUNAS_TEXTO_PESADO.some((k) => (cells[k]?.length ?? 0) > 0);
  const temNum = rowCellsTemNumerico(cells);
  return temTexto && !temNum;
};

const UNIDADES_VALIDAS_REGEX =
  /^(UN|UND|CX|CAIXA|KT|KIT|RL|FR|FRASCO|FLA|FLACON|FLAC|BB|BEBEDOURO|PC|PECA|L|LT|LITRO|LITROS|ML|MILILITRO|GR|G|GRAMA|KG|QUILO|M|MT|METRO|CM|MM|JGO|JOGO|PAR|PR|DUZIA|DZ|POTE|POT|GAL|GALAO|SACHE|SACH|TUBO|TUB|CA|CAT|AMP|AMPOU|AMPOLA|BLISTER|BLI|BLS|CAR|CARTA)$/i;

const PALAVRAS_PROIBIDAS_NO_NOME: string[] = [
  'DESCONTO', 'FRETE', 'TOTAL LÍQUIDO', 'TOTAL BRUTO', 'TOTAL GERAL', 'TOTAL', 'CLIENTE', 'RAZÃO SOCIAL', 'RAZAO SOCIAL',
  'CPF', 'CNPJ', 'ENDEREÇO', 'ENDERECO', 'BAIRRO', 'CIDADE', 'UF', 'CEP', 'TELEFONE', 'WHATSAPP', 'WHATS APP',
  'CONFERENTE', 'COMPROVANTE', 'PÁGINA', 'PAGINA', 'ITENS LISTADOS', 'PRÉ-VENDA', 'PRE-VENDA',
  'CONDIÇÃO DE PAGAMENTO', 'CONDICAO DE PAGAMENTO', 'VENDEDOR', 'DATA', 'NÚMERO', 'NUMERO', 'OBSERVAÇÃO', 'OBSERVACAO',
  'ITENS SELECIONADOS', 'ITENS INCLUÍDOS', 'ITENS INCLUIDOS', 'CANCELAR PEDIDO', 'VOLTAR', 'CONFIRMAR', 'SALVAR', 'ENVIAR',
  'SOLICITANTE', 'AUTORIZADO POR', 'NÚMERO DO PEDIDO', 'NUMERO DO PEDIDO', 'ENTREGA', 'RETIRADA NO LOCAL',
  'RETIRADA NO BALCÃO', 'TIPO DE ENTREGA', 'OUTRAS DESP', 'OUTRAS DESPESAS', 'OUTROS VALORES', 'OUTROS CUSTOS',
  'ICMS', 'PIS', 'COFINS', 'ICMS ST', 'BASE DE CÁLCULO', 'BASE DE CALCULO', 'ALÍQUOTA', 'ALIQUOTA',
  'DESCONTO CONDICIONAL', 'DESCONTO INCONDICIONAL', 'SEGURO', 'DESPESAS ADICIONAIS', 'DESPESAS ACESSÓRIAS',
  'DADOS BANCÁRIOS', 'DADOS BANCARIOS', 'AGÊNCIA', 'AGENCIA', 'CONTA CORRENTE', 'CHAVE PIX', 'PIX', 'BOLETO',
  'CARTÃO', 'CARTAO', 'CARNE', 'TRANSFERÊNCIA', 'TRANSFERENCIA', 'TED', 'DOC',
  'AGRADECIMENTO', 'OBRIGADO', 'OBRIGADA', 'GRATIDÃO', 'GRATIDAO',
  'E-MAIL', 'EMAIL', 'SITE', 'FACEBOOK', 'INSTAGRAM', 'WHATSAPP', 'CELULAR', 'CONTATO',
  'HORÁRIO DE ATENDIMENTO', 'HORARIO DE ATENDIMENTO', 'HORÁRIO DE FUNCIONAMENTO',
  'INSCRIÇÃO ESTADUAL', 'INSCRICAO ESTADUAL', 'INSCRIÇÃO MUNICIPAL', 'INSCRICÃO MUNICIPAL',
  'INFORMAÇÕES COMPLEMENTARES', 'INFORMACOES COMPLEMENTARES', 'INFORMAÇÕES ADICIONAIS',
  'RÓTULO MONETÁRIO', 'ROTULO MONETARIO', 'CAMPANHA POR GRUPOS',
  'GARANTIA', 'POLÍTICA DE', 'POLITICA DE', 'TERMOS DE USO', 'TERMOS DE CONTRATO',
  'VOLTAR PARA', 'VOLTAR AO', 'BAIXAR PEDIDO', 'IMPRIMIR', 'EXPORTAR',
  'ATENCIOSAMENTE', 'ATENCIOSAMENTE,', 'DESTINATÁRIO', 'DESTINATARIO', 'EMITENTE',
  'CASA DO CONSELHEIRO', 'POR FAVOR', 'CERTIFIQUE-SE', 'CERTIFIQUE SE', 'VINCULE',
  'COMPRE "VALOR POR UNIDADE"', 'CONFIRMAR PEDIDO', 'CANCELAR',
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

const formatarComoString = (numero: number, casasDecimais: number, usarVirgula: boolean): string => {
  const fixed = Number(numero.toFixed(casasDecimais));
  const parts = fixed.toString().split('.');
  const intPart = parts[0] || '0';
  const decPart = parts[1] || '';
  const withThousand: string[] = [];
  for (let i = 0; i < intPart.length; i += 1) {
    const fromRight = intPart.length - 1 - i;
    if (i > 0 && fromRight > 0 && fromRight % 3 === 2) {
      withThousand.unshift(usarVirgula ? '.' : ',');
    }
    withThousand.unshift(intPart[i]);
  }
  const finalInt = withThousand.join('');
  if (!casasDecimais) return finalInt;
  const paddedDec = (decPart + '0'.repeat(casasDecimais)).slice(0, casasDecimais);
  return `${finalInt}${usarVirgula ? ',' : '.'}${paddedDec}`;
};

const heuristicaCorrigirPreco = (campo: 'valorUnitario' | 'valorTotal', raw: string): { stringOriginal: string; corrigido: string; num: number | null; descartadoDuplicada: boolean } => {
  const original = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!original) return { stringOriginal: original, corrigido: '', num: null, descartadoDuplicada: false };
  const pedacos = original
    .split(/[ \t]+/)
    .map((p) => p.trim())
    .filter((p) => /[0-9]/.test(p));
  if (pedacos.length === 0) return { stringOriginal: original, corrigido: original, num: null, descartadoDuplicada: false };
  const numeros: Array<{ texto: string; num: number | null }> = pedacos.map((texto) => ({
    texto,
    num: parseNumerico(texto),
  }));
  const validos = numeros.filter((n) => n.num !== null) as Array<{ texto: string; num: number }>;
  if (validos.length === 0) return { stringOriginal: original, corrigido: original, num: null, descartadoDuplicada: false };
  if (validos.length === 1) {
    return { stringOriginal: original, corrigido: validos[0].texto, num: validos[0].num, descartadoDuplicada: false };
  }
  validos.sort((a, b) => b.num - a.num);
  const usarVirgula = /,\d{1,3}(?:\s|$)/.test(original);
  const maior = validos[0];
  const segundoMaior = validos[1];
  const razao = segundoMaior.num > 0 ? maior.num / segundoMaior.num : Infinity;
  if (campo === 'valorTotal' && (razao >= 99 || maior.num >= segundoMaior.num * 100 || (Math.abs(razao - 1) < 0.02 && maior.num <= 1.5 * segundoMaior.num))) {
    return { stringOriginal: original, corrigido: maior.texto, num: maior.num, descartadoDuplicada: true };
  }
  if (campo === 'valorUnitario') {
    if (segundoMaior.num > 0 && Math.abs(razao - 1) < 0.02) {
      return { stringOriginal: original, corrigido: maior.texto, num: maior.num, descartadoDuplicada: true };
    }
    return { stringOriginal: original, corrigido: maior.texto, num: maior.num, descartadoDuplicada: false };
  }
  return { stringOriginal: original, corrigido: maior.texto, num: maior.num, descartadoDuplicada: false };
};

const FABRICANTES_CONHECIDOS: Array<{ matcher: RegExp; nomeCanonico: string }> = [
  { matcher: /\bRENYLAB\b/i, nomeCanonico: 'RENYLAB' },
  { matcher: /\bREN[\s\-]*YLAB\b/i, nomeCanonico: 'RENYLAB' },
  { matcher: /\bIN\s*VITRO\s+DIAGN[ÓO]STICA\b/i, nomeCanonico: 'IN VITRO DIAGNOSTICA LTDA' },
  { matcher: /\bIN\s*VITRO\b/i, nomeCanonico: 'IN VITRO DIAGNOSTICA LTDA' },
  { matcher: /\bBIOCON\b/i, nomeCanonico: 'BIOCON' },
  { matcher: /\bEBRAM\b/i, nomeCanonico: 'EBRAM' },
  { matcher: /\bMEDIX\b/i, nomeCanonico: 'MEDIX' },
  { matcher: /\bCRAL(?:PLAST|PLAST)?\b/i, nomeCanonico: 'CRALPLAST' },
  { matcher: /\bCRAL\b/i, nomeCanonico: 'CRALPLAST' },
  { matcher: /\bNEW\s*PROV\b/i, nomeCanonico: 'NEWPROV' },
  { matcher: /\bNEWPROV\b/i, nomeCanonico: 'NEWPROV' },
  { matcher: /\bHMGB6\b/i, nomeCanonico: 'BIOCON' },
  { matcher: /\bHMG\s?86\b/i, nomeCanonico: 'BIOCON' },
  { matcher: /\bPERFUPAR\b/i, nomeCanonico: 'PERFUPAR' },
  { matcher: /\bNEW\s*HOSP\b/i, nomeCanonico: 'NEW HOSPITALAR' },
  { matcher: /\bPRISMACOL\b/i, nomeCanonico: 'PRISMACOL' },
  { matcher: /\bKAVOD\b/i, nomeCanonico: 'KAVOD' },
  { matcher: /\bGALVANUS\b/i, nomeCanonico: 'GALVANUS' },
  { matcher: /\bBCF\b/i, nomeCanonico: 'BCF' },
  { matcher: /\bSTANDARD\b/i, nomeCanonico: 'STANDARD' },
  { matcher: /\bSTAN\s*DARD\b/i, nomeCanonico: 'STANDARD' },
  { matcher: /\bVACUTEST\b/i, nomeCanonico: 'VACUTEST' },
  { matcher: /\bKOLPLAST\b/i, nomeCanonico: 'KOLPLAST' },
  { matcher: /\bCORTEX\b/i, nomeCanonico: 'CORTEX FARMA' },
  { matcher: /\bFARMAX\b/i, nomeCanonico: 'FARMAX' },
  { matcher: /\bMAKPHAR\b/i, nomeCanonico: 'MAKPHAR' },
  { matcher: /\bMAK\s*PHAR\b/i, nomeCanonico: 'MAKPHAR' },
  { matcher: /\bFLANDERS\b/i, nomeCanonico: 'FLANDERS' },
  { matcher: /\bBLUMED\b/i, nomeCanonico: 'BLUMED' },
  { matcher: /\bJ\s*?CRAB\b/i, nomeCanonico: 'J. CRAB' },
  { matcher: /\bJ\.?\s*CRAB\b/i, nomeCanonico: 'J. CRAB' },
  { matcher: /\bI.M\s*S\.A\./i, nomeCanonico: 'IMS' },
  { matcher: /\bIMS[A-ZÀ-Úa-zà-ú]*\b/i, nomeCanonico: 'IMS' },
  { matcher: /\bHOSPICENTER\b/i, nomeCanonico: 'HOSPICENTER' },
  { matcher: /\bCARCI\b/i, nomeCanonico: 'CARCI' },
  { matcher: /\bSILFA\b/i, nomeCanonico: 'SILFA' },
  { matcher: /\bLIFECARE\b/i, nomeCanonico: 'LIFECARE' },
  { matcher: /\bOVENE\b/i, nomeCanonico: 'OVENE' },
  { matcher: /\bMERCADO\s+LIVRE\b/i, nomeCanonico: 'MERCADO LIVRE (atacado)' },
  { matcher: /\bBIOPLEX\b/i, nomeCanonico: 'BIOPLEX' },
];

const DATA_QUALQUER_REGEX = /(?:^|[^\d])(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})(?:$|[^\d])/;

const extrairFabricanteCanonico = (campoTexto: string): string | null => {
  const t = String(campoTexto || '').trim();
  if (!t) return null;
  for (const f of FABRICANTES_CONHECIDOS) {
    if (f.matcher.test(t)) return f.nomeCanonico;
  }
  return null;
};

const limparFabricante = (campo: string, nomeProduto: string): { limpo: string; temData: boolean; rejeitar: boolean } => {
  let original = String(campo || '').replace(/\s+/g, ' ').trim();
  let f = original;
  const temData = DATA_QUALQUER_REGEX.test(f);
  if (temData) {
    f = f.replace(DATA_QUALQUER_REGEX, ' ');
  }
  // Remove blocos tipo "10010008", "00974", "10010X", "LH300725", códigos de 6+ dígitos colados
  f = f.replace(/(?:^|[\s\-])(\d{5,12}[A-Z]?)(?=$|[\s\-])/gi, ' ');
  f = f.replace(/(?:^|[\s\-])([A-Z]{1,3}\d{4,10})(?=$|[\s\-])/gi, ' ');
  f = f.replace(/(?:^|[\s\-])(\d{4,10}-?\d{0,6}[A-Z]?)(?=$|[\s\-])/gi, ' ');
  f = f.replace(/\s*:\s*$/, '');
  f = f.replace(/\s{2,}/g, ' ').trim();
  const nomeCanonico = extrairFabricanteCanonico(`${nomeProduto} ${original} ${f}`);
  if (nomeCanonico) {
    return { limpo: nomeCanonico, temData, rejeitar: false };
  }
  // Se fabricante fica vazio depois de limpeza E não tem canônico, marca para tentar preencher pelo nome
  if (!f) return { limpo: '', temData, rejeitar: temData };
  // Se o fabricante "limpo" é tudo dígito/código sem letras → rejeitar item
  const semLetras = f.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '').length < 2;
  if (semLetras) return { limpo: '', temData, rejeitar: true };
  return { limpo: f, temData, rejeitar: false };
};

const separarQtdUn = (qtdBruta: string, unBruta: string): { quantidade: string; unidade: string; mudou: boolean } => {
  const q = String(qtdBruta || '').replace(/\s+/g, ' ').trim();
  let u = String(unBruta || '').replace(/\s+/g, ' ').trim();
  let mudou = false;
  const m1 = q.match(/^(\d+(?:[.,]\d+)?)\s*([A-Za-zÀ-ÖØ-öø-ÿ]{2,10})$/);
  if (m1) {
    const novoQtd = String(m1[1]);
    const novoUn = String(m1[2]).toUpperCase();
    if (unidadeValida(novoUn) || (!u && novoUn.length <= 6)) {
      return { quantidade: novoQtd, unidade: u || novoUn, mudou: true };
    }
  }
  const m2 = q.match(/^(\d+(?:[.,]\d+)?)\s*([A-Za-zÀ-ÖØ-öø-ÿ]{2,10})\s*/);
  if (m2 && (!u || unidadeValida(String(m2[2]).toUpperCase()))) {
    return { quantidade: String(m2[1]), unidade: u || String(m2[2]).toUpperCase(), mudou: true };
  }
  if (!q) return { quantidade: q, unidade: u, mudou };
  const apenasNumQtd = q.replace(/[^\d.,]/g, '');
  if (apenasNumQtd && apenasNumQtd !== q) {
    const resto = q.replace(apenasNumQtd, '').replace(/[^\p{L}]+/gu, '').trim();
    if (resto && resto.length <= 8) {
      return { quantidade: apenasNumQtd, unidade: u || resto.toUpperCase(), mudou: true };
    }
  }
  return { quantidade: q, unidade: u, mudou };
};

const separarPrecoEDesconto = (valorUnitarioBruto: string, descontoBruto: string): { vlUnit: string; desc: string; mudou: boolean } => {
  const vu = String(valorUnitarioBruto || '').replace(/\s+/g, ' ').trim();
  let desc = String(descontoBruto || '').trim();
  if (!vu) return { vlUnit: vu, desc, mudou: false };
  if (/^0+(?:[.,]0+)?%?$/.test(desc) || /^0+(?:[.,]0+)?\s*%?$/.test(desc)) desc = '';
  // Procura 2 valores numéricos grudados no Vl.Unit; segundo é quase sempre %desc (ex: "19,0800 0,00", "7,5200 0,00 %"
  const partes = vu.split(/\s+/).filter((p) => /\d/.test(p));
  if (partes.length >= 2) {
    const primeiros = [];
    for (let i = 0; i < partes.length - 1; i += 1) primeiros.push(partes[i]);
    const ultimo = partes[partes.length - 1];
    const numUltimo = parseNumerico(ultimo);
    if (numUltimo !== null && Math.abs(numUltimo) < 100 && /0?[.,]0{1,4}\s*%?$/.test(ultimo)) {
      if (!desc) desc = /[%]$/.test(ultimo) ? ultimo : `${ultimo}%`;
      const novoVu = primeiros.join(' ');
      const corr = heuristicaCorrigirPreco('valorUnitario', novoVu);
      return { vlUnit: corr.corrigido || novoVu, desc, mudou: true };
    }
    // Se o último é muito pequeno (zero decimal ou < 1) e o primeiro é 3+ dígitos, é desconto zero
    if (numUltimo !== null && numUltimo < 1) {
      const corr = heuristicaCorrigirPreco('valorUnitario', primeiros.join(' '));
      if (!desc) desc = `${ultimo}%`;
      return { vlUnit: corr.corrigido || primeiros.join(' '), desc, mudou: true };
    }
  }
  return { vlUnit: vu, desc, mudou: false };
};

const extrairUnDoNome = (nomeProduto: string, unAtual: string): string | null => {
  if (unAtual && unidadeValida(unAtual)) return null;
  const n = String(nomeProduto || '').toUpperCase();
  const padroes = [
    /\s(\d{1,3}\s?L)\b/i,
    /\s(\d{1,4}\s?ML)\b/i,
    /\b(\d{1,3}L)\b/i,
    /\b(\d{1,4}ML)\b/i,
    /\s(LT|L)\s*$/i,
    /\s(KG|GR|G)\s*$/i,
  ];
  for (const re of padroes) {
    const m = n.match(re);
    if (!m) continue;
    const achado = (m[1] || m[0] || '').toUpperCase().replace(/\s+/g, '');
    if (/LT$|L$/.test(achado)) return 'LT';
    if (/ML$/.test(achado)) return 'ML';
    if (/KG$/.test(achado)) return 'KG';
    if (/GR$|G$/.test(achado)) return 'GR';
  }
  if (/DILUENTE|DETERGENTE|LISANTE/.test(n)) return 'LT';
  return null;
};

const similaridadeTexto = (a: string, b: string): number => {
  const A = String(a || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const B = String(b || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (A === B) return 1;
  if (A.length === 0 || B.length === 0) return 0;
  if (Math.abs(A.length - B.length) >= 6) return 0;
  // Snippet: Levenshtein distance
  const matrix: number[][] = [];
  for (let i = 0; i <= B.length; i += 1) matrix[i] = [i];
  for (let j = 0; j <= A.length; j += 1) matrix[0][j] = j;
  for (let i = 1; i <= B.length; i += 1) {
    for (let j = 1; j <= A.length; j += 1) {
      if (B.charAt(i - 1) === A.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1,
        );
      }
    }
  }
  const distancia = matrix[B.length][A.length];
  const maior = Math.max(A.length, B.length);
  if (maior === 0) return 1;
  const sim = 1 - distancia / maior;
  return Math.max(0, Math.min(1, sim));
};

const corrigirAutomaticamenteCampos = (itens: CotacaoFinalItemPreco[]): CotacaoFinalItemPreco[] => {
  return itens.map((it) => {
    const limpo = { ...it };
    const separado = separarQtdUn(limpo.quantidade || '', limpo.unidade || '');
    if (separado.mudou || !limpo.quantidade || !limpo.unidade) {
      limpo.quantidade = separado.quantidade || limpo.quantidade;
      limpo.unidade = separado.unidade || limpo.unidade;
    }
    if (typeof limpo.unidade === 'string' && limpo.unidade) {
      const unTrunc = limpo.unidade.replace(/^(\d{1,4})([A-Za-z]+)$/, '$2');
      if (unTrunc && /^[A-Za-z]{2,8}$/.test(unTrunc) && unidadeValida(unTrunc)) {
        limpo.unidade = unTrunc.toUpperCase();
      }
      if (/^[0-9]{1,4}\s?[A-Za-z]{2,8}$/.test(limpo.unidade)) {
        const m = limpo.unidade.match(/^([0-9]{1,4})\s?([A-Za-z]{2,8})$/);
        if (m && m[2] && unidadeValida(m[2])) {
          const qtdPrefixo = String(m[1]);
          if (!limpo.quantidade || String(limpo.quantidade).replace(/[^\d]/g, '').length === 0) {
            limpo.quantidade = qtdPrefixo;
          }
          limpo.unidade = String(m[2]).toUpperCase();
        }
      }
    }
    if (typeof limpo.unidade === 'string' && limpo.unidade && !unidadeValida(limpo.unidade)) {
      const unUpper = limpo.unidade.toUpperCase();
      const procura = [
        ['CAIXA', 'CX'],
        ['CAIXAS', 'CX'],
        ['KITS', 'KT'],
        ['KIT', 'KT'],
        ['UNIDADES', 'UN'],
        ['UNIDADE', 'UN'],
        ['UND', 'UN'],
        ['PECAS', 'PC'],
        ['PECA', 'PC'],
        ['PEÇA', 'PC'],
        ['PEÇAS', 'PC'],
        ['LITROS', 'LT'],
        ['LITRO', 'LT'],
        ['QUILOS', 'KG'],
        ['QUILO', 'KG'],
        ['GRAMA', 'GR'],
        ['GRAMAS', 'GR'],
        ['METROS', 'M'],
        ['METRO', 'M'],
        ['METROS CÚBICOS', 'M3'],
        ['PAR', 'PR'],
        ['PARES', 'PR'],
        ['JOGOS', 'JGO'],
        ['JOGO', 'JGO'],
        ['DUZIAS', 'DZ'],
        ['DUZIA', 'DZ'],
        ['GALOES', 'GAL'],
        ['GALAO', 'GAL'],
        ['GALÕES', 'GAL'],
        ['GALÃO', 'GAL'],
        ['POTES', 'POT'],
        ['POTE', 'POT'],
        ['SACHES', 'SACH'],
        ['SACHE', 'SACH'],
        ['SACHÊ', 'SACH'],
        ['SACHÊS', 'SACH'],
        ['TUBOS', 'TUB'],
        ['TUBO', 'TUB'],
      ] as const;
      for (const [de, para] of procura) {
        if (unUpper.includes(de)) {
          limpo.unidade = para;
          break;
        }
      }
    }
    if (!limpo.unidade || !unidadeValida(limpo.unidade)) {
      const unExtraida = extrairUnDoNome(limpo.nomeProduto || '', limpo.unidade || '');
      if (unExtraida) limpo.unidade = unExtraida;
    }
    const separadoPrecos = separarPrecoEDesconto(limpo.valorUnitario || '', limpo.desconto || '');
    if (separadoPrecos.mudou) {
      limpo.valorUnitario = separadoPrecos.vlUnit;
      limpo.desconto = separadoPrecos.desc;
    }
    const vlUnit = heuristicaCorrigirPreco('valorUnitario', limpo.valorUnitario || '');
    const vlTot = heuristicaCorrigirPreco('valorTotal', limpo.valorTotal || '');
    if (vlUnit.corrigido) limpo.valorUnitario = vlUnit.corrigido;
    if (vlTot.corrigido) limpo.valorTotal = vlTot.corrigido;
    const qtdNum = parseNumerico(limpo.quantidade);
    const unitNum = vlUnit.num ?? parseNumerico(limpo.valorUnitario);
    const totalNum = vlTot.num ?? parseNumerico(limpo.valorTotal);
    if (qtdNum !== null && qtdNum > 0) {
      if (unitNum !== null && unitNum > 0 && (totalNum === null || totalNum <= 0)) {
        const calculado = qtdNum * unitNum;
        const usarVirgula = /,/.test(String(limpo.valorUnitario || ''));
        const decimais = ((String(limpo.valorUnitario || '').split(/[,.]/)[1] || '').length || 2);
        limpo.valorTotal = formatarComoString(calculado, decimais, usarVirgula);
      }
      if (totalNum !== null && totalNum > 0 && (unitNum === null || unitNum <= 0)) {
        const calculado = totalNum / qtdNum;
        const usarVirgula = /,/.test(String(limpo.valorTotal || ''));
        const decimais = ((String(limpo.valorTotal || '').split(/[,.]/)[1] || '').length || 2);
        limpo.valorUnitario = formatarComoString(calculado, decimais, usarVirgula);
      }
      if (unitNum !== null && unitNum > 0 && totalNum !== null && totalNum > 0) {
        const esperado = qtdNum * unitNum;
        const razao = Math.max(esperado, totalNum) / (Math.min(esperado, totalNum) || 1);
        if (razao > 1.3 && razao <= 10000) {
          const usarVirgula = /,/.test(String(limpo.valorTotal || ''));
          const decimais = ((String(limpo.valorTotal || '').split(/[,.]/)[1] || '').length || 2);
          limpo.valorTotal = formatarComoString(esperado, decimais, usarVirgula);
        }
      }
    }
    if (typeof limpo.nomeProduto === 'string' && limpo.nomeProduto) {
      let nome = limpo.nomeProduto;
      nome = nome.replace(/\s+\|\s+[A-Z]{2,3}$/i, '');
      nome = nome.replace(/^[0-9]{1,6}[\s.\-]+/, '');
      nome = nome.replace(/^\s*-\s*/, '');
      nome = nome.replace(/\s{2,}/g, ' ').trim();
      limpo.nomeProduto = nome;
    }
    const fabricanteLimpo = limparFabricante(limpo.fabricante || '', limpo.nomeProduto || '');
    if (fabricanteLimpo.limpo) limpo.fabricante = fabricanteLimpo.limpo;
    else if (!limpo.fabricante || fabricanteLimpo.rejeitar) {
      // Tentar extrair canônico do nome do produto
      const doNome = extrairFabricanteCanonico(limpo.nomeProduto || '');
      limpo.fabricante = doNome || fabricanteLimpo.limpo || limpo.fabricante;
    }
    return limpo;
  });
};

const dedupFuzzyItens = (itens: CotacaoFinalItemPreco[]): CotacaoFinalItemPreco[] => {
  if (itens.length <= 1) return itens;
  const manter = new Set<number>();
  for (let i = 0; i < itens.length; i += 1) manter.add(i);
  for (let i = 0; i < itens.length; i += 1) {
    if (!manter.has(i)) continue;
    const a = itens[i];
    const qtdA = parseNumerico(a.quantidade) ?? -1;
    const unA = String(a.unidade || '').toUpperCase();
    for (let j = i + 1; j < itens.length; j += 1) {
      if (!manter.has(j)) continue;
      const b = itens[j];
      const sim = similaridadeTexto(a.nomeProduto || '', b.nomeProduto || '');
      const qtdB = parseNumerico(b.quantidade) ?? -2;
      const unB = String(b.unidade || '').toUpperCase();
      const mesmaQtdUn = qtdA === qtdB && unA === unB;
      const mesmosPrecos =
        parseNumerico(a.valorUnitario || '') === parseNumerico(b.valorUnitario || '') &&
        parseNumerico(a.valorTotal || '') === parseNumerico(b.valorTotal || '');
      if (sim >= 0.78 && (mesmaQtdUn || mesmosPrecos)) {
        // Mantem o item com maior score heurístico: nome mais longo (geralmente mais completo), fabricante se existe, ou primeiro (mais alto no PDF)
        const scoreA =
          (a.nomeProduto?.length || 0) +
          (a.fabricante?.length > 3 ? 20 : 0) +
          (unidadeValida(a.unidade) ? 8 : 0) +
          (parseNumerico(a.valorTotal) !== null ? 6 : 0);
        const scoreB =
          (b.nomeProduto?.length || 0) +
          (b.fabricante?.length > 3 ? 20 : 0) +
          (unidadeValida(b.unidade) ? 8 : 0) +
          (parseNumerico(b.valorTotal) !== null ? 6 : 0);
        if (scoreA >= scoreB) manter.delete(j);
        else manter.delete(i);
        break;
      }
    }
  }
  const saida: CotacaoFinalItemPreco[] = [];
  for (let i = 0; i < itens.length; i += 1) {
    if (manter.has(i)) saida.push(itens[i]);
  }
  return saida;
};

const rejeitarItensComFabricanteDataCodigo = (itens: CotacaoFinalItemPreco[]): CotacaoFinalItemPreco[] => {
  const mantidos: CotacaoFinalItemPreco[] = [];
  const rejeitados: CotacaoFinalItemPreco[] = [];
  for (const it of itens) {
    const original = String(it.fabricante || '').replace(/\s+/g, ' ').trim();
    const temData = DATA_QUALQUER_REGEX.test(original);
    const semLetras = original.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '').length < 2;
    const can = extrairFabricanteCanonico(`${it.nomeProduto || ''} ${original}`);
    if (can) {
      mantidos.push({ ...it, fabricante: can });
      continue;
    }
    // Rejeita se fabricante é data + códigos vazios E o nome do produto NÃO tem fabricante canônico identificado
    if ((temData && semLetras) || (temData && original.replace(/[\s\-0-9\/\.]/g, '').length < 2)) {
      rejeitados.push(it);
      continue;
    }
    // Rejeita se o fabricante for um bloco puro de códigos e o item tem UN claramente errada tipo BB em detergente
    if (semLetras && original.length > 4 && !it.fabricante) {
      rejeitados.push(it);
      continue;
    }
    mantidos.push(it);
  }
  if (rejeitados.length > 0) {
    // eslint-disable-next-line no-console
    console.warn(
      '[PDF LIMPEZA UNIVERSAL] %d item(ns) rejeitados por fabricante=data/código (itens 15-19 de PDF mesclado). Primeiros nomes: %s',
      rejeitados.length,
      rejeitados.slice(0, 3).map((r) => (r.nomeProduto || '').slice(0, 40)).join(' | '),
    );
  }
  return mantidos;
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
  let coerenciaOk = true;
  if (qtdOk && precoUnitNumero !== null && precoUnitNumero > 0 && precoTotalNumero !== null && precoTotalNumero > 0) {
    const esperado = qtdNumero * precoUnitNumero;
    const maxV = Math.max(esperado, precoTotalNumero);
    const minV = Math.min(esperado, precoTotalNumero);
    const razao = minV > 0 ? maxV / minV : Infinity;
    if (razao > 2.0 && razao < Infinity) coerenciaOk = false;
  }
  const nomePalavraProibida = textoContemPalavraProibida(nome);
  const nomeRacioLoteValCnpj = extrairRacioLoteValCnpj(nome);

  let score = 1;
  if (!nomeOk) score -= 0.3;
  if (!qtdOk) score -= 0.3;
  if (!unOk) score -= 0.25;
  if (!precoOk) score -= 0.25;
  if (!coerenciaOk) score -= 0.2;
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
  } else if (!coerenciaOk) {
    const esperado = (qtdNumero ?? 1) * (precoUnitNumero ?? 1);
    motivo = `INCOERÊNCIA QTD×UNITÁRIO ≠ TOTAL: esperado ≈ ${esperado.toFixed(2)} / recebido ${precoTotalNumero} (ruído? item fantasma?)`;
  }

  const valido = !motivo && score >= 0.65;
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
  const itensCorrigidos = corrigirAutomaticamenteCampos(items);
  const aposRejeitarDataCodigo = rejeitarItensComFabricanteDataCodigo(itensCorrigidos);
  const comFiltroDedup = dedupFuzzyItens(aposRejeitarDataCodigo);
  const itensUnicos: Array<{ item: CotacaoFinalItemPreco; key: string }> = [];
  for (let i = 0; i < comFiltroDedup.length; i += 1) {
    const it = comFiltroDedup[i];
    const k = `${normalizar(it.nomeProduto)}|${normalizar(it.fabricante)}|${String(it.quantidade)}|${String(it.unidade)}|${String(it.valorUnitario)}|${String(it.valorTotal)}`.replace(/\s+/g, '');
    if (itensUnicos.some((u) => u.key === k)) continue;
    itensUnicos.push({ item: it, key: k });
  }
  const itensDedup = itensUnicos.map((u) => u.item);

  for (let i = 0; i < itensDedup.length; i += 1) {
    const it = itensDedup[i];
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
      if ((cells.nomeProduto?.length ?? 0) > 0) ult.nomeProduto = juntar([String(ult.nomeProduto || ''), juntar(cells.nomeProduto)]);
      if ((cells.grupo?.length ?? 0) > 0) ult.grupo = juntar([String(ult.grupo || ''), juntar(cells.grupo)]);
      if ((cells.fabricante?.length ?? 0) > 0) ult.fabricante = juntar([String(ult.fabricante || ''), juntar(cells.fabricante)]);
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

const REGEX_DESCONTO_VALOR_FUNDIDO =
  /^(\d{1,3}(?:[.,]\d+)?(?:\s*%\s*|\s+%\s*|%\s*))(.*)$/;

const separarDescontoEValorTotalFundidos = (it: CotacaoFinalItemPreco): CotacaoFinalItemPreco => {
  const valorTotal = String(it.valorTotal || '').trim();
  if (!valorTotal) return it;
  const m = valorTotal.match(REGEX_DESCONTO_VALOR_FUNDIDO);
  if (!m) return it;
  const desconto = String(m[1] || '').trim();
  const resto = String(m[2] || '').trim();
  if (!resto || !desconto) return it;
  const descontoNum = parseNumerico(desconto.replace(/%/g, ''));
  const restoNum = parseNumerico(resto);
  if (descontoNum === null || restoNum === null) return it;
  const novo = { ...it };
  novo.desconto = String(it.desconto || '').trim() ? `${String(it.desconto || '').trim()} ${desconto}`.trim() : desconto;
  novo.valorTotal = resto;
  // eslint-disable-next-line no-console
  console.debug(
    '[PDF RESCUE] Separado desconto+valorTotal: desconto="%s" valorTotal="%s" (antes="%s")',
    novo.desconto,
    novo.valorTotal,
    valorTotal,
  );
  return novo;
};

const REGEX_LIMPAR_LOTE_VALIDADE = [
  /Lote\s*\(s\)\s*:[^\r\n]*/gi,
  /Lote\b[^\r\n]*/gi,
  /Validade\b[^\r\n]*/gi,
  /Vencimento\b[^\r\n]*/gi,
  /(?:[A-Z]{1,4}\d{6,}[A-Z0-9]*)(?:\s*-\s*\d{1,2}[/-]\d{1,2}[/-]\d{2,4})+/g,
  /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
  /\b(?:\d{1,2}\/\d{4}|\d{4}-\d{2})\b/g,
  /\(\s*\d+\s*\)/g,
];

const REGEX_LIMPAR_MARCADORES_RUIM = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

const limparRuidosDeLoteEValidadeDoNome = (nome: string): string => {
  let s = nome;
  for (const r of REGEX_LIMPAR_LOTE_VALIDADE) s = s.replace(r, ' ');
  s = s.replace(REGEX_LIMPAR_MARCADORES_RUIM, ' ');
  s = s.replace(/\s{2,}/g, ' ').trim();
  return s;
};

const extrairFabricanteDeBlob = (blob: string): { fabricante: string; resto: string } => {
  let fabricante = '';
  let resto = blob;

  const regexFabMarcador = /\b(?:PRODUTOS PARA SA[ÚU]DE LTDA|PRODUTOS PARA SA[ÚU]DE|IND[ÚU]STRIA|FARMAC[ÊE]UTICA|LABORAT[ÓO]RIO|QU[ÍI]MICA|COM\.|IMP\.|EXP\.)\b[^.\r\n]{0,120}?$/is;
  const mMarca = blob.match(regexFabMarcador);
  if (mMarca) {
    const idx = mMarca.index ?? -1;
    if (idx >= 0) {
      const antesTexto = blob.slice(0, idx).trim();
      const trechoFabCompleto = (mMarca[0] || '').trim();
      const palavrasAntes = antesTexto.split(/\s+/).filter(Boolean);
      const pegar = Math.min(4, palavrasAntes.length);
      const nomeFab = [...palavrasAntes.slice(palavrasAntes.length - pegar), trechoFabCompleto].join(' ').trim();
      fabricante = nomeFab;
      resto = [antesTexto.split(/\s+/).slice(0, palavrasAntes.length - pegar).join(' '), blob.slice(idx + (mMarca[0] || '').length)].join(' ').trim();
    }
  }

  if (!fabricante) {
    const regexFimFabricante =
      /(.*?)\s+(?:LT|CA|CX|UN|RL|FR|BB|PC|KT|JGO|ML|GR|KG|M|MT)\s*\(\s*\d+\s*\)/is;
    const mFab = blob.match(regexFimFabricante);
    if (mFab) {
      const antes = String(mFab[1] || '').trim();
      const palavras = antes.split(/\s+/).filter(Boolean);
      const ultimoToken = palavras[palavras.length - 1] || '';
      if (ultimoToken && /[A-Z0-9]/.test(ultimoToken) && ultimoToken.length >= 3) {
        fabricante = ultimoToken.trim();
        resto = [palavras.slice(0, -1).join(' '), blob.slice(antes.length)].filter(Boolean).join(' ').trim();
      }
    }
  }

  if (!fabricante) {
    const padraoCodFabInicio = /^(\d{5,}(?:[A-Z]+\d*)?|[A-Z]{2,}\d{2,})\s+(.{6,})/;
    const m2 = blob.match(padraoCodFabInicio);
    if (m2) {
      fabricante = String(m2[1] || '').trim();
      resto = String(m2[2] || '').trim();
    }
  }

  return { fabricante, resto };
};

const resgatarCamposDeLayoutInvertido = (it: CotacaoFinalItemPreco): CotacaoFinalItemPreco => {
  const nomeLimpo = String(it.nomeProduto || '').trim();
  const fabLimpo = String(it.fabricante || '').trim();
  const grupoLimpo = String(it.grupo || '').trim();
  const conteudoTexto = fabLimpo.length >= grupoLimpo.length ? fabLimpo : grupoLimpo;
  const fonteCampo = fabLimpo.length >= grupoLimpo.length ? 'fabricante' : 'grupo';

  if (nomeLimpo.length >= 4 || conteudoTexto.length < 8) return it;

  const extracao = extrairFabricanteDeBlob(conteudoTexto);
  let sobra = extracao.resto || conteudoTexto;
  let fabricanteExtraido = extracao.fabricante || '';

  const nomeBruto = sobra.trim();
  const nomeLimpoResgatado = limparRuidosDeLoteEValidadeDoNome(nomeBruto);
  const densidadeAntes = extrairRacioLoteValCnpj(nomeBruto);
  const densidadeDepois = extrairRacioLoteValCnpj(nomeLimpoResgatado);

  const novo = { ...it };
  novo.nomeProduto = nomeLimpoResgatado || nomeBruto;
  if (fabricanteExtraido) {
    novo.fabricante = fabricanteExtraido;
  }
  if (grupoLimpo && !novo.grupo) novo.grupo = grupoLimpo;
  // eslint-disable-next-line no-console
  console.debug(
    '[PDF RESCUE] Layout invertido resgatado via campo "%s" → nomeProduto="%s" fabricante="%s" densidadeLotVal %d%%→%d%% (antes nomeVazio="%s" conteudo="%s")',
    fonteCampo,
    novo.nomeProduto.slice(0, 80),
    novo.fabricante,
    Math.round(densidadeAntes * 100),
    Math.round(densidadeDepois * 100),
    nomeLimpo,
    conteudoTexto.slice(0, 120),
  );
  return novo;
};

const aplicarResgateLayout = (items: CotacaoFinalItemPreco[]): CotacaoFinalItemPreco[] => {
  if (items.length === 0) return items;
  const qtdeNomeVazioAntes = items.filter((i) => String(i.nomeProduto || '').trim().length < 4).length;
  // eslint-disable-next-line no-console
  console.info(
    '[PDF RESCUE] Aplicando resgate de layout: %d itens com nomeProduto ausente/pequeno (de %d).',
    qtdeNomeVazioAntes,
    items.length,
  );
  const comResgate = items
    .map((it) => resgatarCamposDeLayoutInvertido(it))
    .map((it) => separarDescontoEValorTotalFundidos(it));
  const qtdeNomeVazioDepois = comResgate.filter((i) => String(i.nomeProduto || '').trim().length < 4).length;
  // eslint-disable-next-line no-console
  console.info(
    '[PDF RESCUE] Concluído. Itens com nomeProduto ausente: %d → %d (recuperados %d).',
    qtdeNomeVazioAntes,
    qtdeNomeVazioDepois,
    Math.max(0, qtdeNomeVazioAntes - qtdeNomeVazioDepois),
  );
  return comResgate;
};

export const combinarResultadosCotacaoFinal = (
  referencia: CotacaoFinalItemPreco[],
  complementares: CotacaoFinalItemPreco[],
  options: { preservarComplementaresNaoCasados?: boolean } = {},
) => {
  const { preservarComplementaresNaoCasados = true } = options;
  if (!complementares || complementares.length === 0) {
    return dedupFuzzyItens(removerDuplicadosResiduais(referencia));
  }
  if (!referencia || referencia.length === 0) {
    return dedupFuzzyItens(removerDuplicadosResiduais(complementares));
  }

  const casadosIdx = new Set<number>();
  const resultado: CotacaoFinalItemPreco[] = referencia.map((ref) => {
    const idxComp = complementares.findIndex((comp) => {
      const sim = similaridadeTexto(ref.nomeProduto || '', comp.nomeProduto || '');
      return sim >= 0.75;
    });
    if (idxComp >= 0) {
      casadosIdx.add(idxComp);
      const comp = complementares[idxComp];
      return {
        ...ref,
        fabricante: ref.fabricante || comp.fabricante || '',
        grupo: ref.grupo || comp.grupo || '',
        desconto: ref.desconto || comp.desconto || '',
        valorTotal: ref.valorTotal || comp.valorTotal || '',
        valorUnitario: ref.valorUnitario || comp.valorUnitario || '',
      };
    }
    return ref;
  });

  if (preservarComplementaresNaoCasados) {
    complementares.forEach((comp, idx) => {
      if (!casadosIdx.has(idx)) {
        resultado.push(comp);
      }
    });
  }

  return dedupFuzzyItens(removerDuplicadosResiduais(resultado));
};

const PDF_NODEJS_PARSER_URL = (() => {
  try {
    const rawValue =
      (typeof import.meta !== 'undefined' && (import.meta as any)?.env?.VITE_PDF_PARSER_URL as string | undefined) ||
      (typeof import.meta !== 'undefined' && (import.meta as any)?.env?.VITE_NODE_PARSER_URL as string | undefined) ||
      '';
    const url = rawValue.trim();
    if (!url) return '';
    if (typeof window === 'undefined') return url;
    const host = window.location.hostname || '';
    const isLocalhost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local');
    return isLocalhost ? url : '';
  } catch {
    return '';
  }
})();

const normalizarRespostaNodeItens = (rawItens: any[], providerOrigem: string): CotacaoFinalItemPreco[] =>
  rawItens
    .map((raw: any) => ({
      id: String(
        raw?.id ||
          `node-${
            typeof crypto !== 'undefined' && crypto && (crypto as any).randomUUID
              ? (crypto as any).randomUUID()
              : String(Date.now() + Math.random())
          }`,
      ),
      codigo: String(raw?.codigo ?? ''),
      nomeProduto: String(raw?.nomeProduto ?? '').trim(),
      grupo: String(raw?.grupo ?? ''),
      fabricante: String(raw?.fabricante ?? '').trim(),
      quantidade: String(raw?.quantidade ?? raw?.qtd ?? '').trim(),
      unidade: (String(raw?.unidade ?? raw?.un ?? '').trim() || '').toUpperCase(),
      unidadeConteudo: raw?.unidadeConteudo == null ? undefined : String(raw.unidadeConteudo),
      valorUnitario: String(raw?.valorUnitario ?? raw?.vlUnit ?? '').trim(),
      desconto: String(raw?.desconto ?? '0'),
      valorTotal: String(raw?.valorTotal ?? raw?.vlTot ?? '').trim(),
      selecionado: typeof raw?.selecionado === 'boolean' ? raw.selecionado : true,
      origemExtracao: providerOrigem,
    }))
    .filter((it) => it.nomeProduto.length >= 3);

const extrairItensPelaApiNode = async (
  file: File,
  modo: 'auto' | 'regex' | 'llm' = 'auto',
): Promise<{ ok: true; itens: CotacaoFinalItemPreco[]; provider: string } | { ok: false }> => {
  if (!PDF_NODEJS_PARSER_URL) {
    // eslint-disable-next-line no-console
    console.info('[PDF NODE] VITE_PDF_PARSER_URL não configurado ou host não-local. Usando apenas parser local.');
    return { ok: false };
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), modo === 'llm' ? 120_000 : 45_000);
  try {
    const query = modo === 'regex' ? '?engine=regex' : modo === 'llm' ? '?engine=llm' : '';
    // eslint-disable-next-line no-console
    console.info(
      '[PDF NODE] Tentando servidor Node local em %s/pdf/parse%s (modo=%s timeout=%ds)...',
      PDF_NODEJS_PARSER_URL,
      query,
      modo,
      modo === 'llm' ? 120 : 45,
    );
    const body = new FormData();
    body.append('pdf', file, file.name || 'cotacao.pdf');
    const res = await fetch(`${PDF_NODEJS_PARSER_URL}/pdf/parse${query}`, {
      method: 'POST',
      mode: 'cors',
      credentials: 'include',
      body,
      signal: controller.signal,
    });
    if (!res.ok) {
      // eslint-disable-next-line no-console
      console.warn('[PDF NODE] Resposta não OK: %d %s — caindo no parser local.', res.status, res.statusText);
      return { ok: false };
    }
    const json = (await res.json()) as any;
    if (!json?.ok || !Array.isArray(json?.itens)) {
      // eslint-disable-next-line no-console
      console.warn('[PDF NODE] Resposta inválida — caindo no parser local. %o', json);
      return { ok: false };
    }
    const provider = String(json.provider || 'pdf-parse+docx (servidor Node local)');
    const itens = normalizarRespostaNodeItens(json.itens, provider);
    // eslint-disable-next-line no-console
    console.info('[PDF NODE] Extraído pelo servidor: provider=%s total=%d', provider, itens.length);
    return { ok: true, itens, provider };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(
      '[PDF NODE] Falha (modo=%s) — caindo no parser local. %s',
      modo,
      err && (err as Error).message ? (err as Error).message : err,
    );
    return { ok: false };
  } finally {
    window.clearTimeout(timeoutId);
  }
};

const extrairItensPelaIaEdgeFunction = async (
  file: File,
): Promise<{ ok: true; itens: CotacaoFinalItemPreco[]; provider: string; model: string } | { ok: false }> => {
  try {
    const tokensPlanos = await lerTokensDoPdf(file);
    const rowsPlanos = agruparLinhas(tokensPlanos);
    const textoExtraido = rowsPlanos
      .map((row) => row.tokens.map((t) => t.text).join(' '))
      .join('\n')
      .trim();

    if (textoExtraido.length < 20) {
      console.warn('[PDF IA EDGE] Texto extraído muito pequeno (%d chars) — pulando.', textoExtraido.length);
      return { ok: false };
    }

    console.info(
      '[PDF IA EDGE] Tentando extração via OpenAI GPT (Edge Function Supabase) — texto=%d chars...',
      textoExtraido.length,
    );

    const resposta = await extrairCotacaoFinalComIa({ textoExtraido });
    if (!resposta || !resposta.configured || !Array.isArray(resposta.itens) || resposta.itens.length === 0) {
      console.warn('[PDF IA EDGE] Resposta inválida ou vazia da Edge Function IA — caindo no próximo método.');
      return { ok: false };
    }

    const itens: CotacaoFinalItemPreco[] = resposta.itens
      .map((raw: any) => ({
        id: String(
          raw?.id ||
            (typeof crypto !== 'undefined' && crypto && (crypto as any).randomUUID
              ? (crypto as any).randomUUID()
              : String(Date.now() + Math.random())),
        ),
        nomeProduto: String(raw?.nomeProduto || '').trim(),
        grupo: String(raw?.grupo || ''),
        fabricante: String(raw?.fabricante || '').trim(),
        quantidade: String(raw?.quantidade || raw?.qtd || '').trim(),
        unidade: (String(raw?.unidade || raw?.un || '').trim() || '').toUpperCase(),
        unidadeConteudo: raw?.unidadeConteudo == null ? undefined : String(raw.unidadeConteudo),
        valorUnitario: String(raw?.valorUnitario || raw?.vlUnit || '').trim(),
        desconto: String(raw?.desconto || raw?.desc || '0'),
        valorTotal: String(raw?.valorTotal || raw?.vlTot || '').trim(),
        selecionado: typeof raw?.selecionado === 'boolean' ? raw.selecionado : true,
        origemExtracao: `openai-gpt (Edge Function) • model=${resposta.model || 'gpt-4.1-mini'}`,
      }))
      .filter((it) => it.nomeProduto.length >= 3);

    if (itens.length === 0) {
      console.warn('[PDF IA EDGE] Zero itens válidos após normalização — caindo no próximo método.');
      return { ok: false };
    }

    console.info(
      '[PDF IA EDGE] Extração via IA com sucesso! provider=%s model=%s totalItens=%d',
      resposta.provider,
      resposta.model,
      itens.length,
    );

    return {
      ok: true,
      itens,
      provider: resposta.provider || 'openai-gpt (Edge Function)',
      model: resposta.model || 'gpt-4.1-mini',
    };
  } catch (err) {
    console.warn(
      '[PDF IA EDGE] Falha na extração via IA — caindo no próximo método. %s',
      err && (err as Error).message ? (err as Error).message : err,
    );
    return { ok: false };
  }
};

export const extrairItensCotacaoDoPdf = async (file: File): Promise<CotacaoFinalItemPreco[]> => {
  // eslint-disable-next-line no-console
  console.groupCollapsed('[PDF EXTRAÇÃO] Iniciando: "%s" (%d bytes)', file.name, file.size);
  try {
    // Ordem de tentativas (PRIORIDADE ALTA → BAIXA):
    //  0. 🥇 IA GPT via Edge Function Supabase (NOVO — melhor qualidade, layout-agnóstico)
    //  1. API Node local com engine=auto (LLM se OPENAI_API_KEY configurada no server; senão regex)
    //  2. Se retornou vazio → tenta explicitamente engine=regex (fallback imediato)
    //  3. Se ainda falhou → parser TypeScript local do browser (pdfjs + geometria)

    // ===== PASSO 0: EXTRAÇÃO VIA IA GPT (MÉTODO PRIORITÁRIO) =====
    const respostaIa = await extrairItensPelaIaEdgeFunction(file);
    if (respostaIa.ok) {
      const iaResgatados = aplicarResgateLayout(respostaIa.itens);
      const splitIa = aplicarValidacaoSemantica(iaResgatados);
      console.info(
        '%c[PDF IA EDGE GPT]%c processadas=%d | ✅ ACEITOS=%d | ⚠️ REVISÃO=%d | ❌ REJEITADOS=%d',
        'background:#7c3aed;color:#fff;font-weight:bold',
        'font-weight:bold',
        splitIa.linhasProcessadas,
        splitIa.validos.length,
        splitIa.revisao.length,
        splitIa.rejeitados.length,
      );
      // validos e revisao são CotacaoFinalItemPreco[] — não envoltos em {item: ...}
      const iaPrincipais = splitIa.validos.length > 0 || splitIa.revisao.length > 0
        ? [...splitIa.validos, ...splitIa.revisao]
        : iaResgatados;
      if (iaPrincipais.length > 0) {
        console.info(
          '[PDF SELETOR] Método escolhido: IA GPT via Edge Function provider=%s model=%s',
          respostaIa.provider,
          respostaIa.model,
        );
        console.info('[PDF] Total final de produtos = %d', iaPrincipais.length);
        console.groupEnd();
        return iaPrincipais;
      }
    }

    for (const modo of ['auto', 'regex'] as Array<'auto' | 'regex'>) {
      const respostaApi = await extrairItensPelaApiNode(file, modo);
      if (respostaApi.ok) {
        const apiResgatados = aplicarResgateLayout(respostaApi.itens);
        const splitApi = aplicarValidacaoSemantica(apiResgatados);
        // eslint-disable-next-line no-console
        console.info(
          '%c[PDF NODE modo=%s]%c processadas=%d | ✅ ACEITOS=%d | ⚠️ REVISÃO=%d | ❌ REJEITADOS=%d',
          'background:#10b981;color:#fff;font-weight:bold',
          modo,
          'font-weight:bold',
          splitApi.linhasProcessadas,
          splitApi.validos.length,
          splitApi.revisao.length,
          splitApi.rejeitados.length,
        );
        // validos e revisao são CotacaoFinalItemPreco[] — não envoltos em {item: ...}
        const apiPrincipais = splitApi.validos.length > 0 || splitApi.revisao.length > 0
          ? [...splitApi.validos, ...splitApi.revisao]
          : apiResgatados;
        if (apiPrincipais.length > 0) {
          // eslint-disable-next-line no-console
          console.info('[PDF SELETOR] Modo escolhido: NODE provider=%s', respostaApi.provider);
          // eslint-disable-next-line no-console
          console.info('[PDF] Total final de produtos = %d', apiPrincipais.length);
          console.groupEnd();
          return apiPrincipais;
        }
      }
    }

    const tokensPlanos = await lerTokensDoPdf(file);
    const rowsPlanos = agruparLinhas(tokensPlanos);

    /* ================= ESTRATÉGIA 1 — EXTRATOR UNIVERSAL (layout-agnóstico) ============
     * Inspirado em:
     *   pdf2docx   → converter PDF → estrutura de "parágrafos + tabelas" (DOCX)
     *   python-docx → iterar document.paragraphs / document.tables / .rows / .cells
     *
     * Reimplementado 100% em TypeScript sobre pdf.js + coordenadas X/Y:
     *   1. detectarBlocosPorGaps() → paragraphs/células classificadas por tipo
     *   2. agruparBlocosEmTabelas() → agrupa blocos consecutivos "tipo tabela"
     *   3. mapearColunasParaKeys()  → infere semanticamente (ou genericamente) cada coluna
     *   4. extrairItensDeTabelaUniversal() → lê cada célula → item CotacaoFinalItemPreco
     * ===================================================================================== */
    const universaisBrutos = extrairUniversalItensCotacao(rowsPlanos);
    const universaisResgatados = aplicarResgateLayout(universaisBrutos);
    const splitUniversal = aplicarValidacaoSemantica(universaisResgatados);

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
    const resgatados = aplicarResgateLayout(deduplicados);
    const splitValidacao = aplicarValidacaoSemantica(resgatados);

    const uniaoBrutos = removerDuplicadosResiduais([...universaisResgatados, ...resgatados]);
    const uniaoSplit = aplicarValidacaoSemantica(uniaoBrutos);

    const escolherSplit = (): {
      principal: ValidacaoFinalSplit;
      modo: 'UNIVERSAL' | 'DETALHE' | 'UNIAO';
    } => {
      const ptsUniversal = splitUniversal.validos.length * 100 + splitUniversal.revisao.length * 10 + (splitUniversal.rejeitados.length > 0 ? 1 : 0);
      const ptsDetalhe = splitValidacao.validos.length * 100 + splitValidacao.revisao.length * 10 + (splitValidacao.rejeitados.length > 0 ? 1 : 0);
      const ptsUniao = uniaoSplit.validos.length * 100 + uniaoSplit.revisao.length * 10 + (uniaoSplit.rejeitados.length > 0 ? 1 : 0);
      if (ptsUniao >= ptsUniversal && ptsUniao >= ptsDetalhe) return { principal: uniaoSplit, modo: 'UNIAO' };
      if (ptsUniversal >= ptsDetalhe) return { principal: splitUniversal, modo: 'UNIVERSAL' };
      return { principal: splitValidacao, modo: 'DETALHE' };
    };
    const { principal: split, modo } = escolherSplit();
    const validos = split.validos;
    // eslint-disable-next-line no-console
    console.info(
      '[PDF SELETOR] Modo escolhido: %s  →  VALIDOS=%d | REVISAO=%d | REJEITADOS=%d',
      modo,
      validos.length,
      split.revisao.length,
      split.rejeitados.length,
    );
    // eslint-disable-next-line no-console
    console.info(
      '  · Score modo UNIVERSAL: V=%d R=%d REJ=%d',
      splitUniversal.validos.length,
      splitUniversal.revisao.length,
      splitUniversal.rejeitados.length,
    );
    // eslint-disable-next-line no-console
    console.info(
      '  · Score modo DETALHE:   V=%d R=%d REJ=%d',
      splitValidacao.validos.length,
      splitValidacao.revisao.length,
      splitValidacao.rejeitados.length,
    );
    // eslint-disable-next-line no-console
    console.info(
      '  · Score modo UNIAO:     V=%d R=%d REJ=%d',
      uniaoSplit.validos.length,
      uniaoSplit.revisao.length,
      uniaoSplit.rejeitados.length,
    );

    const debug: DebugInfo & {
      paginas: PaginaExtracao[];
      totalPaginas: number;
      splitValidacao: ValidacaoFinalSplit;
      revisao: CotacaoFinalItemPreco[];
      rejeitados: ValidacaoFinalSplit['rejeitados'];
      modo: string;
      extracaoUniversal: {
        blocos: BlocoConteudo[];
        tabelas: TabelaDetectada[];
        itensBrutos: CotacaoFinalItemPreco[];
        split: ValidacaoFinalSplit;
      } | null;
    } = {
      tokens: todosTokens,
      rows: todosRows,
      headerInfo: null,
      ranges: [],
      items: deduplicados,
      paginas,
      totalPaginas,
      splitValidacao: split,
      revisao: split.revisao,
      rejeitados: split.rejeitados,
      modo,
      extracaoUniversal: {
        blocos: detectarBlocosPorGaps(rowsPlanos),
        tabelas: agruparBlocosEmTabelas(detectarBlocosPorGaps(rowsPlanos)),
        itensBrutos: universaisBrutos,
        split: splitUniversal,
      },
    };
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__PDF_DEBUG_LAST__ = debug;
      // eslint-disable-next-line no-console
      console.info(
        '[PDF DEBUG] window.__PDF_DEBUG_LAST__ disponível: {..., modo, extracaoUniversal:{blocos, tabelas, itensBrutos, split}}.',
      );
    } catch (_) { /* sem-op SSR */ }

    // eslint-disable-next-line no-console
    console.info('[PDF] Total final de produtos = %d', validos.length + split.revisao.length);

    if (validos.length === 0 && split.revisao.length === 0 && split.rejeitados.length === 0) {
      throw new Error('Não foi possível extrair itens deste PDF. Verifique se o arquivo possui texto selecionável.');
    }
    if (validos.length === 0 && split.revisao.length === 0 && split.rejeitados.length > 0) {
      // eslint-disable-next-line no-console
      console.warn(
        '[PDF FALLBACK] Nenhum item válido ou em revisão. Liberando %d rejeitados como "REVISÃO" para o usuário ajustar manualmente.',
        split.rejeitados.length,
      );
      const motivos = new Map<string, number>();
      for (const r of split.rejeitados) {
        const k = String(r.motivo || 'OUTRO');
        motivos.set(k, (motivos.get(k) || 0) + 1);
      }
      const motivosStr = Array.from(motivos.entries())
        .slice(0, 5)
        .map(([k, v]) => `"${k}" ×${v}`)
        .join('  ');
      // eslint-disable-next-line no-console
      console.warn('[PDF FALLBACK] Motivos dos rejeitados (Top 5): %s', motivosStr);
      return split.rejeitados.map((r) => r.item);
    }
    if (validos.length === 0) {
      // eslint-disable-next-line no-console
      console.warn(
        '[PDF AVISO] Nenhum item com score ≥ 90%%. Retornando REVISÃO (%d itens) como fallback.',
        split.revisao.length,
      );
      return split.revisao;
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

/*
 * =============================================================
 * EXTRATOR UNIVERSAL DE TABELAS (estratégia "pdf2docx + python-docx"
 * reimplementada em TypeScript sobre pdf.js + coordenadas X/Y)
 *
 * Objetivo: funcionar para QUALQUER PDF de cotação / nota / pedido
 * sem depender de layouts conhecidos.
 *
 * Pipeline inspirado no workflow mostrado nas imagens:
 *   1) extrair tokens com coordenadas (pdf.js → "o PDF")
 *   2) agrupar em blocos de conteúdo (análogo ao DOCX: paragraphs + cells)
 *   3) detectar grids de tabela via gaps verticais + alinhamentos horizontais
 *   4) para cada tabela detectada, inferir colunas por "âncoras frequentes"
 *   5) converter linhas da tabela → itens CotacaoFinalItemPreco
 * =============================================================
 */

type BlocoConteudo = {
  page: number;
  yTop: number;
  yBottom: number;
  xLeft: number;
  xRight: number;
  texto: string;
  tokens: PdfToken[];
  tipo: 'paragrafo' | 'titulo' | 'celulaTabela' | 'headerTabela';
};

type TabelaDetectada = {
  page: number;
  yTop: number;
  yBottom: number;
  xLeft: number;
  xRight: number;
  linhas: PdfRow[];
  anchorsColunas: Array<{ key: ColumnKey | 'generico'; x: number; start: number; end: number; label?: string }>;
  headerRow: PdfRow | null;
};

const calcularGapVerticalEntreLinhas = (rows: PdfRow[]): { gaps: number[]; medianaGap: number; medianaAlturaLinha: number } => {
  if (rows.length < 2) return { gaps: [], medianaGap: 0, medianaAlturaLinha: 0 };
  const gaps: number[] = [];
  const alturas: number[] = [];
  const byPage = new Map<number, PdfRow[]>();
  for (const r of rows) {
    if (!byPage.has(r.page)) byPage.set(r.page, []);
    byPage.get(r.page)!.push(r);
  }
  byPage.forEach((linhas) => {
    const ordenadasY = [...linhas].sort((a, b) => b.y - a.y);
    for (let i = 0; i < ordenadasY.length; i += 1) {
      const alt = ordenadasY[i].tokens.length > 1
        ? Math.max(...ordenadasY[i].tokens.map((t) => t.y)) - Math.min(...ordenadasY[i].tokens.map((t) => t.y))
        : 6;
      alturas.push(Math.max(3, alt || 6));
      if (i === 0) continue;
      const gap = Math.abs(ordenadasY[i - 1].y - ordenadasY[i].y);
      if (gap > 0 && gap < 500) gaps.push(gap);
    }
  });
  gaps.sort((a, b) => a - b);
  alturas.sort((a, b) => a - b);
  const medianaGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 8;
  const medianaAlturaLinha = alturas.length ? alturas[Math.floor(alturas.length / 2)] : 8;
  return { gaps, medianaGap, medianaAlturaLinha };
};

const detectarBlocosPorGaps = (rows: PdfRow[]): BlocoConteudo[] => {
  const { medianaGap, medianaAlturaLinha } = calcularGapVerticalEntreLinhas(rows);
  const limiarBreakBloco = Math.max(medianaGap * 1.8, medianaAlturaLinha * 1.6, 18);
  const byPage = new Map<number, PdfRow[]>();
  for (const r of rows) {
    if (!byPage.has(r.page)) byPage.set(r.page, []);
    byPage.get(r.page)!.push(r);
  }
  const blocos: BlocoConteudo[] = [];
  byPage.forEach((linhas, page) => {
    const ordenadasY = [...linhas].sort((a, b) => b.y - a.y);
    let buffer: PdfRow[] = [];
    const flush = () => {
      if (buffer.length === 0) return;
      const tokens = buffer.flatMap((r) => r.tokens);
      if (tokens.length === 0) {
        buffer = [];
        return;
      }
      const yTop = Math.max(...tokens.map((t) => t.y));
      const yBottom = Math.min(...tokens.map((t) => t.y));
      const xLeft = Math.min(...tokens.map((t) => t.x));
      const xRight = Math.max(...tokens.map((t) => t.x + t.text.length * 1.6));
      const texto = buffer.map((r) => r.tokens.map((t) => t.text).join(' ')).join('\n').trim();
      const allXs = tokens.map((t) => t.x).sort((a, b) => a - b);
      let tipo: BlocoConteudo['tipo'] = 'paragrafo';
      if (allXs.length >= 8) {
        let breaks = 0;
        for (let i = 1; i < allXs.length; i += 1) if (allXs[i] - allXs[i - 1] > 24) breaks += 1;
        if (breaks >= 3 && texto.length >= 40) tipo = 'celulaTabela';
      }
      if (buffer.length === 1 && texto.length < 80) {
        const firstT = tokens[0];
        const key = matchHeaderText(firstT.text);
        const keysInRow = buffer[0].tokens.filter((t) => matchHeaderText(t.text)).length;
        if (key || keysInRow >= 2) tipo = 'headerTabela';
      }
      if (buffer.length >= 4 && tokens.length >= 16) tipo = 'celulaTabela';
      blocos.push({ page, yTop, yBottom, xLeft, xRight, texto, tokens, tipo });
      buffer = [];
    };
    for (let i = 0; i < ordenadasY.length; i += 1) {
      if (buffer.length === 0) {
        buffer.push(ordenadasY[i]);
        continue;
      }
      const prevY = buffer[buffer.length - 1].y;
      const gap = Math.abs(prevY - ordenadasY[i].y);
      if (gap > limiarBreakBloco) {
        flush();
        buffer.push(ordenadasY[i]);
      } else {
        buffer.push(ordenadasY[i]);
      }
    }
    flush();
  });
  // eslint-disable-next-line no-console
  console.info(
    '[PDF UNIVERSAL] Detectados %d blocos (gap mediano=%fpt, limiar quebra bloco=%fpt, alt linha=%fpt)',
    blocos.length,
    medianaGap.toFixed(1),
    limiarBreakBloco.toFixed(1),
    medianaAlturaLinha.toFixed(1),
  );
  return blocos;
};

const agruparBlocosEmTabelas = (blocos: BlocoConteudo[]): TabelaDetectada[] => {
  const tabelas: TabelaDetectada[] = [];
  const byPage = new Map<number, BlocoConteudo[]>();
  for (const b of blocos) {
    if (!byPage.has(b.page)) byPage.set(b.page, []);
    byPage.get(b.page)!.push(b);
  }
  byPage.forEach((blocosPagina, page) => {
    const ordenados = [...blocosPagina].sort((a, b) => b.yTop - a.yTop);
    const uniao: Array<{ blocos: BlocoConteudo[]; isTabela: boolean }> = [];
    for (const b of ordenados) {
      const ultimo = uniao[uniao.length - 1];
      const pareceTabela = b.tipo === 'celulaTabela' || b.tipo === 'headerTabela';
      if (ultimo && ultimo.isTabela === pareceTabela) {
        ultimo.blocos.push(b);
      } else {
        uniao.push({ blocos: [b], isTabela: pareceTabela });
      }
    }
    for (const g of uniao) {
      if (!g.isTabela) continue;
      if (g.blocos.length < 3) continue;
      const rowsDentro: PdfRow[] = g.blocos.flatMap((bl) => {
        const rows: PdfRow[] = [];
        const byY = new Map<number, PdfToken[]>();
        for (const t of bl.tokens) {
          const k = Math.round(t.y * 2) / 2;
          if (!byY.has(k)) byY.set(k, []);
          byY.get(k)!.push(t);
        }
        byY.forEach((toks, y) => {
          toks.sort((a, b) => a.x - b.x);
          rows.push({ page, y, tokens: toks });
        });
        return rows;
      });
      rowsDentro.sort((a, b) => b.y - a.y);
      if (rowsDentro.length < 3) continue;
      const todosTokens = rowsDentro.flatMap((r) => r.tokens);
      const yTop = Math.max(...todosTokens.map((t) => t.y));
      const yBottom = Math.min(...todosTokens.map((t) => t.y));
      const xLeft = Math.min(...todosTokens.map((t) => t.x));
      const xRight = Math.max(...todosTokens.map((t) => t.x + t.text.length * 1.6));
      let headerRow: PdfRow | null = rowsDentro.find((r) => r.tokens.some((t) => matchHeaderText(t.text))) || null;
      if (!headerRow && rowsDentro.length > 0) headerRow = rowsDentro[0];
      const anchors: TabelaDetectada['anchorsColunas'] = [];
      if (headerRow) {
        const headersMatch = encontrarAncoraHeaderPorCoordenadas(headerRow);
        const anchorsOrdenados = (Object.keys(headersMatch) as ColumnKey[])
          .map((k) => ({ key: k as ColumnKey, x: headersMatch[k]! }))
          .sort((a, b) => a.x - b.x);
        if (anchorsOrdenados.length >= 3) {
          for (let i = 0; i < anchorsOrdenados.length; i += 1) {
            const prev = i > 0 ? anchorsOrdenados[i - 1].x + 10 : xLeft - 20;
            const next = i < anchorsOrdenados.length - 1 ? anchorsOrdenados[i + 1].x - 2 : xRight + 30;
            anchors.push({
              key: anchorsOrdenados[i].key,
              x: anchorsOrdenados[i].x,
              start: prev,
              end: next,
              label: anchorsOrdenados[i].key,
            });
          }
        }
      }
      if (anchors.length < 3) {
        const todasPosicoesX: number[] = [];
        for (const r of rowsDentro) {
          const xs = r.tokens.map((t) => t.x).sort((a, b) => a - b);
          for (let i = 0; i < xs.length; i += 1) {
            if (i === 0) {
              todasPosicoesX.push(xs[i]);
              continue;
            }
            if (xs[i] - xs[i - 1] > 20) todasPosicoesX.push(xs[i]);
          }
        }
        const freq = new Map<number, number>();
        for (const x of todasPosicoesX) {
          const bucket = Math.round(x / 6) * 6;
          freq.set(bucket, (freq.get(bucket) || 0) + 1);
        }
        const candidatas = Array.from(freq.entries())
          .filter(([, c]) => c >= Math.min(3, rowsDentro.length * 0.5))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .sort((a, b) => a[0] - b[0]);
        for (let i = 0; i < candidatas.length; i += 1) {
          const [x] = candidatas[i];
          const start = i === 0 ? xLeft - 20 : (candidatas[i - 1][0] + x) / 2;
          const end = i === candidatas.length - 1 ? xRight + 30 : (candidatas[i + 1][0] + x) / 2;
          anchors.push({ key: 'generico', x, start, end, label: `COL_${i + 1}` });
        }
      }
      tabelas.push({ page, yTop, yBottom, xLeft, xRight, linhas: rowsDentro, anchorsColunas: anchors, headerRow });
    }
  });
  // eslint-disable-next-line no-console
  console.info('[PDF UNIVERSAL] %d tabela(s) detectada(s) nos blocos.', tabelas.length);
  tabelas.forEach((tb, i) => {
    // eslint-disable-next-line no-console
    console.info(
      '  · Tabela #%d  p=%d  %f→%f (alt=%f)  %d linhas  anchors=%d',
      i + 1,
      tb.page,
      tb.yBottom.toFixed(0),
      tb.yTop.toFixed(0),
      (tb.yTop - tb.yBottom).toFixed(0),
      tb.linhas.length,
      tb.anchorsColunas.length,
    );
  });
  return tabelas;
};

const mapearColunasParaKeys = (
  anchors: TabelaDetectada['anchorsColunas'],
  primeiraLinha: PdfRow | null,
): Array<{ anchor: TabelaDetectada['anchorsColunas'][number]; role: ColumnKey }> => {
  const result: Array<{ anchor: TabelaDetectada['anchorsColunas'][number]; role: ColumnKey }> = [];
  const genericasFaltantes: ColumnKey[] = [
    'codigo',
    'nomeProduto',
    'grupo',
    'fabricante',
    'quantidade',
    'unidade',
    'unidadeConteudo',
    'valorUnitario',
    'valorPorUnidade',
    'desconto',
    'valorTotal',
  ];
  const usadas = new Set<ColumnKey>();
  for (const a of anchors) {
    if (a.key !== 'generico') {
      result.push({ anchor: a, role: a.key as ColumnKey });
      usadas.add(a.key as ColumnKey);
    }
  }
  for (const a of anchors) {
    if (a.key !== 'generico') continue;
    let inferido: ColumnKey | null = null;
    if (primeiraLinha) {
      const headerTokens = primeiraLinha.tokens.filter(
        (t) => t.x >= a.start - 5 && t.x < a.end + 5,
      );
      const headerText = headerTokens.map((t) => t.text).join(' ').trim();
      if (headerText) inferido = matchHeaderText(headerText);
      if (!inferido) {
        for (const t of headerTokens) {
          const k = matchHeaderText(t.text);
          if (k) {
            inferido = k;
            break;
          }
        }
      }
    }
    if (inferido && !usadas.has(inferido)) {
      result.push({ anchor: a, role: inferido });
      usadas.add(inferido);
      continue;
    }
    const proximaGeneric = genericasFaltantes.find((k) => !usadas.has(k));
    if (proximaGeneric) {
      result.push({ anchor: a, role: proximaGeneric });
      usadas.add(proximaGeneric);
    } else {
      result.push({ anchor: a, role: 'nomeProduto' });
    }
  }
  return result;
};

const extrairItensDeTabelaUniversal = (tabela: TabelaDetectada): CotacaoFinalItemPreco[] => {
  const items: CotacaoFinalItemPreco[] = [];
  if (tabela.linhas.length < 2) return items;
  const mapeamento = mapearColunasParaKeys(tabela.anchorsColunas, tabela.headerRow);
  const mapeamentoOrdenado = [...mapeamento].sort((a, b) => a.anchor.x - b.anchor.x);
  const yHeader = tabela.headerRow?.y ?? null;
  for (const linha of tabela.linhas) {
    if (yHeader !== null && Math.abs(linha.y - yHeader) < 1.5) continue;
    if (ehRodapeOuTotalLinha(linha)) continue;
    const obj: Partial<Record<ColumnKey, string>> = {};
    for (const { anchor, role } of mapeamentoOrdenado) {
      const cells = linha.tokens.filter((t) => t.x >= anchor.start - 3 && t.x < anchor.end + 3);
      cells.sort((a, b) => a.x - b.x);
      const texto = cells.map((c) => c.text).join(' ').trim();
      if (texto) {
        if (obj[role]) {
          obj[role] = `${obj[role]} ${texto}`;
        } else {
          obj[role] = texto;
        }
      }
    }
    const item: CotacaoFinalItemPreco = {
      id: crypto.randomUUID(),
      nomeProduto: String(obj.nomeProduto || '').trim(),
      grupo: String(obj.grupo || '').trim(),
      fabricante: String(obj.fabricante || '').trim(),
      quantidade: String(obj.quantidade || '').trim(),
      unidade: String(obj.unidade || '').trim(),
      unidadeConteudo: String(obj.unidadeConteudo || '').trim(),
      valorUnitario: String(obj.valorUnitario || '').trim(),
      desconto: String(obj.desconto || '').trim(),
      valorTotal: String(obj.valorTotal || '').trim(),
      selecionado: true,
    };
    const hasDado =
      item.nomeProduto.length > 0 ||
      item.codigo.length > 0 ||
      item.fabricante.length > 0 ||
      item.quantidade.length > 0 ||
      item.valorUnitario.length > 0 ||
      item.valorTotal.length > 0;
    if (!hasDado) continue;
    items.push(item);
  }
  // eslint-disable-next-line no-console
  console.info(
    '[PDF UNIVERSAL] Extraídas %d linhas-produto de tabela p=%d [%d colunas mapeadas: %s]',
    items.length,
    tabela.page,
    mapeamentoOrdenado.length,
    mapeamentoOrdenado
      .map(({ anchor, role }) => `${role || anchor.label || '?'}@x=${anchor.x.toFixed(0)}`)
      .join(', '),
  );
  return items;
};

const extrairUniversalItensCotacao = (rows: PdfRow[]): CotacaoFinalItemPreco[] => {
  // eslint-disable-next-line no-console
  console.info('[PDF UNIVERSAL] Iniciando extração UNIVERSAL sobre %d linhas (todas páginas).', rows.length);
  const blocos = detectarBlocosPorGaps(rows);
  const tabelas = agruparBlocosEmTabelas(blocos);
  if (tabelas.length === 0) {
    // eslint-disable-next-line no-console
    console.warn('[PDF UNIVERSAL] Nenhuma tabela detectada. Retornando vazio.');
    return [];
  }
  const items: CotacaoFinalItemPreco[] = [];
  for (const tb of tabelas) items.push(...extrairItensDeTabelaUniversal(tb));
  const dedup = removerDuplicadosResiduais(items);
  // eslint-disable-next-line no-console
  console.info('[PDF UNIVERSAL] Total de itens extraídos (antes da validação): %d (dedup).', dedup.length);
  return dedup;
};
