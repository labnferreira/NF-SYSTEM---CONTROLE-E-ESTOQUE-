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

type LayoutColumnKey =
  | 'item'
  | 'quantidade'
  | 'unidade'
  | 'codigo'
  | 'nomeProduto'
  | 'fabricante'
  | 'valorUnitario'
  | 'valorTotal'
  | 'desconto'
  | 'ipi'
  | 'grupo';

type DetectedColumns = {
  anchors: Record<LayoutColumnKey, number>;
  temFabricante: boolean;
  temDesconto: boolean;
  temIpi: boolean;
  temGrupo: boolean;
};

const normalizar = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const mesmaPaginaRow = (a: PdfRow, b: PdfRow) => a.page === b.page;
const mesmaPaginaToken = (a: { page: number }, b: { page: number }) => a.page === b.page;


const agruparLinhas = (tokens: PdfToken[]) => {
  const ordenados = [...tokens].sort((a, b) => {
      if (a.page !== b.page) return b.page - a.page;
      return Math.abs(a.y - b.y) <= 2 ? a.x - b.x : b.y - a.y;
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

  return rows.map((row) => ({
    ...row,
    tokens: row.tokens.sort((a, b) => a.x - b.x),
  }));
};

const lerTokensDoPdf = async (file: File) => {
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
      tokens.push({
        text,
        x: Number(transform[4] || 0),
        y: Number(transform[5] || 0),
        page: pageNumber,
      });
    }
  }

  return tokens;
};

const encontrarAncora = (tokens: PdfToken[], matcher: (value: string) => boolean, fallback: number) =>
  tokens.find((token) => matcher(normalizar(token.text)))?.x ?? fallback;

const encontrarAncoraOpcional = (tokens: PdfToken[], matcher: (value: string) => boolean) =>
  tokens.find((token) => matcher(normalizar(token.text)))?.x;

const detectarColunas = (rows: PdfRow[]) => {
  const headerTokens = rows.flatMap((row) => row.tokens);
  const item = encontrarAncoraOpcional(headerTokens, (value) => value === 'item' || value.startsWith('item ')) ?? 0;
  const quantidade =
    encontrarAncoraOpcional(headerTokens, (value) => value.includes('qtd') || value.includes('quant')) ?? 25;
  const unidade =
    encontrarAncoraOpcional(
      headerTokens,
      (value) => value === 'un' || value === 'und' || value.includes('unid') || value.includes('und.'),
    ) ?? 55;
  const codigo =
    encontrarAncoraOpcional(headerTokens, (value) => value.includes('codigo') || value === 'cod' || value.includes('cod.')) ??
    Math.max(unidade + 20, 75);
  const nomeProduto =
    encontrarAncoraOpcional(
      headerTokens,
      (value) => value.includes('descricao') || value.includes('produto') || value === 'nome' || value.includes('descricao '),
    ) ?? Math.max(codigo + 20, 110);
  const grupoEncontrado = encontrarAncoraOpcional(headerTokens, (value) =>
    value.includes('grupo') || value === 'grp' || value.startsWith('grupo ') || value.includes('classificacao'),
  );
  const valorUnitario = encontrarAncora(headerTokens, (value) => value.includes('unit'), Math.max(nomeProduto + 100, 220));
  const valorTotal = encontrarAncora(
    headerTokens,
    (value) => value.includes('preco total') || value.includes('valor total') || value.includes('tot'),
    Math.max(valorUnitario + 40, 280),
  );
  const fabricanteEncontrado = encontrarAncoraOpcional(headerTokens, (value) => value.includes('fabricante'));
  const descontoEncontrado = encontrarAncoraOpcional(
    headerTokens,
    (value) => value.includes('desconto') || value === 'desc' || value.startsWith('desc '),
  );
  const ipiEncontrado = encontrarAncoraOpcional(headerTokens, (value) => value.includes('ipi'));
  const ipi = ipiEncontrado ?? Math.max(valorTotal + 25, 330);
  const fabricante = fabricanteEncontrado ?? Math.max(nomeProduto + 240, valorTotal + 55);
  const desconto = descontoEncontrado ?? Math.max(ipi + 25, valorTotal + 65);
  const grupo =
    grupoEncontrado ??
    (() => {
      const candidatos = [unidade + 20, Math.min(codigo - 10, nomeProduto - 20), 90].filter((n) => n < nomeProduto);
      return candidatos.length > 0 ? Math.max(...candidatos) : Math.min(codigo - 10, 90);
    })();

  return {
    anchors: {
      item,
      quantidade,
      unidade,
      codigo,
      nomeProduto,
      fabricante,
      valorUnitario,
      valorTotal,
      desconto,
      ipi,
      grupo,
    },
    temFabricante: fabricanteEncontrado !== undefined,
    temDesconto: descontoEncontrado !== undefined,
    temIpi: ipiEncontrado !== undefined,
    temGrupo: grupoEncontrado !== undefined,
  } satisfies DetectedColumns & { temGrupo: boolean; anchors: DetectedColumns['anchors'] & { grupo: number } };
};

const criarMapaColunas = (detected: DetectedColumns) => {
  const ordered = Object.entries(detected.anchors).sort((a, b) => a[1] - b[1]) as Array<[LayoutColumnKey, number]>;

  return ordered.map(([key, x], index) => {
    const next = ordered[index + 1];
    const end = next ? (x + next[1]) / 2 : Number.POSITIVE_INFINITY;
    return { key, start: x - 5, end };
  });
};

const linhaEhCabecalho = (row: PdfRow) => {
  const text = normalizar(row.tokens.map((token) => token.text).join(' '));
  const temDescricao = text.includes('descricao') || text.includes('produto') || text.includes('nome');
  const temQuantidade = text.includes('qtd') || text.includes('quant');
  const temUnidade = text.includes(' un ') || text.startsWith('un ') || text.includes(' und') || text.includes('unid');
  const temValores = text.includes('unit') || text.includes('tot');
  return temDescricao && temQuantidade && temValores && (temUnidade || text.includes('codigo') || text.includes('fabricante'));
};

const linhaEhRodapeOuMeta = (row: PdfRow) => {
  const text = normalizar(row.tokens.map((token) => token.text).join(' '));
  if (!text) return true;
  return (
    text.includes('total geral') ||
    text.includes('subtotal') ||
    text.includes('total produtos') ||
    text.includes('total ipi') ||
    text.includes('outras desp') ||
    text.includes('observacao') ||
    text.includes('observacoes') ||
    text.includes('prazo de entrega') ||
    text.includes('condicao de pagamento') ||
    text.includes('validade da proposta') ||
    text.includes('frete') ||
    text.includes('transportadora') ||
    text.includes('representante') ||
    text.includes('email') ||
    text.includes('telefone') ||
    text.includes('cnpj') ||
    text.includes('inscricao estadual') ||
    text.includes('endereco') ||
    text.includes('bairro') ||
    text.includes('cidade') ||
    text.includes('cep')
  );
};

const linhaTemEstruturaDeItem = (row: PdfRow) => {
  const tokens = row.tokens.map((token) => String(token.text || '').trim()).filter(Boolean);
  if (tokens.length < 3) return false;

  const possuiDescricao = tokens.some((token) => /[a-z]/i.test(token) && !ehSeparadorOuRuido(token));
  const monetarios = tokens.filter((token) => ehTokenMonetario(token)).length;
  const numericos = tokens.filter((token) => ehTokenNumero(token) || ehTokenPercentual(token)).length;
  const possuiQuantidade = tokens.some((token) => ehTokenNumero(token));
  const possuiUnidade = tokens.some((token) => ehTokenUnidade(token));

  if (!possuiDescricao) return false;
  if (monetarios >= 2) return true;
  if (monetarios >= 1 && possuiQuantidade) return true;
  return possuiQuantidade && possuiUnidade && numericos >= 2;
};

const linhaEhDado = (row: PdfRow) => {
  const text = normalizar(row.tokens.map((token) => token.text).join(' '));
  if (!text) return false;
  if (linhaEhCabecalho(row)) return false;
  if (text.includes('pagina') || linhaEhRodapeOuMeta(row)) return false;
  return linhaTemEstruturaDeItem(row);
};

const linhaEhPossivelContinuacao = (row: PdfRow) => {
  const text = row.tokens.map((token) => token.text).join(' ').trim();
  const normalized = normalizar(text);
  if (!normalized) return false;
  if (linhaEhCabecalho(row)) return false;
  if (ehSeparadorOuRuido(text)) return false;
  if (normalized.includes('pagina') || linhaEhRodapeOuMeta(row)) return false;
  if (normalized.includes(':')) return false;
  if (row.tokens.some((token) => ehTokenMonetario(token.text) || ehTokenNumero(token.text))) return false;
  return row.tokens.length >= 2 && /[a-z]/i.test(text);
};

const unidadeRegex = /^(un|und|pc|pct|pcte|pact|kit|cx|cxs|fr|frasco|amp|ampola|rl|rolo|par|pcts|env|kg|g|mg|ml|lt|l|sc|sv|tb|caps?)$/i;
const moedaRegex = /^(r\$\s*)?[\d.]+,\d{2,4}$/i;
const percentualRegex = /^[\d.,]+(\s*%)?$/;
const numeroRegex = /^[\d.,]+$/;
const codigoRegex = /^[a-z0-9./-]{2,20}$/i;

const ehSeparadorOuRuido = (text: string) => {
  const normalized = normalizar(text);
  if (!normalized) return true;
  if (/^[-_=/.]{3,}$/.test(text)) return true;
  return (
    normalized.includes('codigo') ||
    normalized.includes('descri') ||
    normalized.includes('produto') ||
    normalized.includes('fabricante') ||
    normalized.includes('vl. tot') ||
    normalized.includes('vl tot') ||
    normalized.includes('vl. unit') ||
    normalized.includes('valor total') ||
    normalized.includes('valor unit') ||
    normalized.includes('emissao') ||
    normalized.includes('cliente') ||
    normalized.includes('fornecedor')
  );
};

const ehTokenMonetario = (text: string) => moedaRegex.test(String(text || '').replace(/\s+/g, ''));
const ehTokenPercentual = (text: string) => percentualRegex.test(String(text || '').replace(/\s+/g, ''));
const ehTokenNumero = (text: string) => numeroRegex.test(String(text || '').replace(/\s+/g, ''));
const ehTokenUnidade = (text: string) => unidadeRegex.test(String(text || '').trim());
const ehTokenCodigo = (text: string) => codigoRegex.test(String(text || '').trim());
const ehTokenPercentualSimbolo = (text: string) => String(text || '').trim() === '%';

const separarDescricaoEFabricante = (tokens: PdfToken[]) => {
  if (tokens.length === 0) return { nomeProduto: '', fabricante: '' };
  if (tokens.length === 1) return { nomeProduto: tokens[0].text, fabricante: '' };

  const gaps = tokens.slice(1).map((token, index) => ({
    index,
    gap: token.x - tokens[index].x,
  }));
  const maiorGap = gaps.reduce<{ index: number; gap: number } | null>(
    (best, current) => (best === null || current.gap > best.gap ? current : best),
    null,
  );

  if (maiorGap && maiorGap.gap >= 18) {
    const descricao = tokens.slice(0, maiorGap.index + 1).map((token) => token.text).join(' ').trim();
    const fabricante = tokens.slice(maiorGap.index + 1).map((token) => token.text).join(' ').trim();
    if (descricao) return { nomeProduto: descricao, fabricante };
  }

  return {
    nomeProduto: tokens.map((token) => token.text).join(' ').trim(),
    fabricante: '',
  };
};

const parseLinhaTabular = (row: PdfRow, permitirFabricante: boolean, ignorarColunaIpi: boolean): CotacaoFinalItemPreco | null => {
  const tokens = row.tokens
    .map((token) => ({
      ...token,
      text: String(token.text || '').trim(),
    }))
    .filter((token) => token.text);
  const textos = tokens.map((token) => token.text);
  const fullText = textos.join(' ');
  if (tokens.length < 4 || ehSeparadorOuRuido(fullText)) return null;

  let end = tokens.length - 1;
  const item: CotacaoFinalItemPreco = {
    id: crypto.randomUUID(),
    nomeProduto: '',
    grupo: '',
    fabricante: '',
    quantidade: '',
    unidade: '',
    unidadeConteudo: '',
    valorUnitario: '',
    desconto: '',
    valorTotal: '',
    selecionado: true,
  };

  if (
    ignorarColunaIpi &&
    end >= 2 &&
    ehTokenMonetario(tokens[end].text) &&
    ehTokenMonetario(tokens[end - 1].text) &&
    ehTokenMonetario(tokens[end - 2].text)
  ) {
    end -= 1;
  }

  if (end >= 0 && ehTokenMonetario(tokens[end].text)) {
    item.valorTotal = tokens[end].text;
    end -= 1;
  }
  if (end >= 0 && ehTokenPercentualSimbolo(tokens[end].text) && end >= 1 && ehTokenNumero(tokens[end - 1].text)) {
    item.desconto = `${tokens[end - 1].text} %`;
    end -= 2;
  } else if (end >= 0 && ehTokenPercentual(tokens[end].text) && tokens[end].text.includes('%')) {
    item.desconto = tokens[end].text;
    end -= 1;
  }
  if (end >= 0 && ehTokenMonetario(tokens[end].text)) {
    item.valorUnitario = tokens[end].text;
    end -= 1;
  }
  if (end >= 0 && ehTokenUnidade(tokens[end].text)) {
    item.unidade = tokens[end].text;
    end -= 1;
  }
  if (end >= 0 && ehTokenNumero(tokens[end].text)) {
    item.quantidade = tokens[end].text;
    end -= 1;
  } else if (end >= 1 && ehTokenNumero(tokens[end - 1].text) && ehTokenUnidade(tokens[end].text)) {
    item.quantidade = tokens[end - 1].text;
    item.unidade = tokens[end].text;
    end -= 2;
  }

  let start = 0;
  if (tokens.length > 0 && ehTokenCodigo(tokens[0].text) && /\d/.test(tokens[0].text)) {
    start = 1;
  }

  let descricaoStart = start;
  if (!item.quantidade && descricaoStart <= end && ehTokenNumero(tokens[descricaoStart].text)) {
    item.quantidade = tokens[descricaoStart].text;
    descricaoStart += 1;
  }
  if (!item.unidade && descricaoStart <= end && ehTokenUnidade(tokens[descricaoStart].text)) {
    item.unidade = tokens[descricaoStart].text;
    descricaoStart += 1;
  }
  if (descricaoStart <= end && ehTokenCodigo(tokens[descricaoStart].text) && /\d/.test(tokens[descricaoStart].text)) {
    descricaoStart += 1;
  }

  const descricaoTokens = tokens
    .slice(descricaoStart, end + 1)
    .filter((token) => !ehSeparadorOuRuido(token.text));
  if (permitirFabricante) {
    const partes = separarDescricaoEFabricante(descricaoTokens);
    item.nomeProduto = partes.nomeProduto;
    item.fabricante = partes.fabricante;
  } else {
    item.nomeProduto = descricaoTokens.map((token) => token.text).join(' ').trim();
    item.fabricante = '';
  }

  if (!item.nomeProduto && !item.fabricante) return null;
  return item;
};

const temConteudoDeItem = (item: CotacaoFinalItemPreco | null) => {
  if (!item) return false;
  return Boolean(
    String(item.nomeProduto || '').trim() &&
      (String(item.quantidade || '').trim() ||
        String(item.valorUnitario || '').trim() ||
        String(item.valorTotal || '').trim()),
  );
};

const quebrarTokens = (value: string) =>
  String(value || '')
    .replace(/\u00a0/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

const ehTokenMonetarioStrict = (value: string) =>
  /^[\d.]+,\d{2,4}$/.test(String(value || '').replace(/\s+/g, ''));
const ehTokenNumeroStrict = (value: string) =>
  /^\d+(?:[.,]\d+)?$/.test(String(value || '').replace(/\s+/g, ''));
const ehTokenUnidadeStrict = (value: string) => unidadeRegex.test(String(value || '').trim());

const contarDigitos = (value: string) => (String(value || '').match(/\d/g) || []).length;

const sanitizarCamposConcatenados = (item: CotacaoFinalItemPreco): CotacaoFinalItemPreco => {
  const qtdToks = quebrarTokens(item.quantidade);
  const undToks = quebrarTokens(item.unidade);
  const unitToks = quebrarTokens(item.valorUnitario);
  const totalToks = quebrarTokens(item.valorTotal);

  const result: CotacaoFinalItemPreco = { ...item };

  const qtdNumericas = qtdToks.filter(ehTokenNumeroStrict);
  if (qtdNumericas.length === 1) {
    result.quantidade = qtdNumericas[0];
  } else if (qtdNumericas.length > 1) {
    const porMenorDigitos = [...qtdNumericas].sort((a, b) => contarDigitos(a) - contarDigitos(b));
    result.quantidade = porMenorDigitos[0];
  }

  if (undToks.length === 1 && ehTokenUnidadeStrict(undToks[0])) {
    result.unidade = undToks[0];
  } else if (undToks.length > 1) {
    const validas = undToks.filter(ehTokenUnidadeStrict);
    if (validas.length === 1) result.unidade = validas[0];
    else if (validas.length > 1) result.unidade = validas[validas.length - 1];
  }

  const unitNumericos = unitToks.filter(ehTokenMonetarioStrict);
  if (unitNumericos.length === 1) {
    result.valorUnitario = unitNumericos[0];
  } else if (unitNumericos.length > 1) {
    const porDigitos = [...unitNumericos].sort((a, b) => contarDigitos(b) - contarDigitos(a));
    result.valorUnitario = porDigitos[0];
  }

  const totalNumericos = totalToks.filter(ehTokenMonetarioStrict);
  if (totalNumericos.length === 1) {
    result.valorTotal = totalNumericos[0];
  } else if (totalNumericos.length > 1) {
    const porDigitos = [...totalNumericos].sort((a, b) => contarDigitos(b) - contarDigitos(a));
    result.valorTotal = porDigitos[0];
  }

  return result;
};

const normalizarItemExtraido = (itemRaw: CotacaoFinalItemPreco): CotacaoFinalItemPreco => {
  const item = sanitizarCamposConcatenados(itemRaw);
  return (
    {
  ...item,
  nomeProduto: String(item.nomeProduto || '').replace(/\s+/g, ' ').trim(),
  grupo: String(item.grupo || '').replace(/\s+/g, ' ').trim(),
  fabricante: String(item.fabricante || '').replace(/\s+/g, ' ').trim(),
  quantidade: String(item.quantidade || '').replace(/\s+/g, ' ').trim(),
  unidade: String(item.unidade || '').replace(/\s+/g, ' ').trim(),
  valorUnitario: String(item.valorUnitario || '').replace(/\s+/g, ' ').trim(),
  desconto: String(item.desconto || '').replace(/\s+/g, ' ').trim(),
  valorTotal: String(item.valorTotal || '').replace(/\s+/g, ' ').trim(),
}
  );
};

const normalizarTextoComparavel = (value: string) =>
  normalizar(String(value || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim());

const descricaoComparavelItem = (item: CotacaoFinalItemPreco) =>
  normalizarTextoComparavel([item.nomeProduto, item.fabricante].filter(Boolean).join(' '));

const itensCompartilhamDescricao = (a: CotacaoFinalItemPreco, b: CotacaoFinalItemPreco) => {
  const descricaoA = descricaoComparavelItem(a);
  const descricaoB = descricaoComparavelItem(b);
  if (!descricaoA || !descricaoB) return false;
  if (descricaoA === descricaoB) return true;
  if (descricaoA.includes(descricaoB) || descricaoB.includes(descricaoA)) return true;

  const palavrasA = new Set(descricaoA.split(' ').filter((parte) => parte.length > 2));
  const palavrasB = new Set(descricaoB.split(' ').filter((parte) => parte.length > 2));
  if (palavrasA.size === 0 || palavrasB.size === 0) return false;

  let intersecao = 0;
  for (const palavra of palavrasA) {
    if (palavrasB.has(palavra)) intersecao += 1;
  }

  const minimo = Math.min(palavrasA.size, palavrasB.size);
  return minimo > 0 && intersecao / minimo >= 0.75;
};

const preencherComparavel = (value: string) => String(value || '').replace(/\s+/g, '').trim();

const camposNumericosSaoCompativeis = (a: string, b: string) => !a || !b || a === b;

const itensCompartilhamAlgumBackbone = (a: CotacaoFinalItemPreco, b: CotacaoFinalItemPreco) => {
  const quantidadeA = preencherComparavel(a.quantidade);
  const quantidadeB = preencherComparavel(b.quantidade);
  const unidadeA = normalizarTextoComparavel(a.unidade);
  const unidadeB = normalizarTextoComparavel(b.unidade);
  const unitarioA = preencherComparavel(a.valorUnitario);
  const unitarioB = preencherComparavel(b.valorUnitario);
  const totalA = preencherComparavel(a.valorTotal);
  const totalB = preencherComparavel(b.valorTotal);

  const quantidadeUnidadeCompativel =
    quantidadeA &&
    quantidadeB &&
    quantidadeA === quantidadeB &&
    camposNumericosSaoCompativeis(unidadeA, unidadeB);

  const unitarioCompativel = unitarioA && unitarioB && unitarioA === unitarioB;
  const totalCompativel = totalA && totalB && totalA === totalB;

  return {
    quantidadeUnidadeCompativel,
    unitarioCompativel,
    totalCompativel,
  };
};

const itemPareceDuplicado = (a: CotacaoFinalItemPreco, b: CotacaoFinalItemPreco) => {
  if (!itensCompartilhamDescricao(a, b)) return false;

  const { quantidadeUnidadeCompativel, unitarioCompativel, totalCompativel } = itensCompartilhamAlgumBackbone(a, b);

  if (quantidadeUnidadeCompativel && (unitarioCompativel || totalCompativel)) return true;
  if (unitarioCompativel && totalCompativel) return true;
  if (totalCompativel && !preencherComparavel(a.quantidade) && !preencherComparavel(b.quantidade)) return true;

  return false;
};

const pontuarItem = (item: CotacaoFinalItemPreco) =>
  [
    item.nomeProduto,
    item.fabricante,
    item.quantidade,
    item.unidade,
    item.valorUnitario,
    item.desconto,
    item.valorTotal,
  ].reduce((acc, value) => acc + (String(value || '').trim() ? 1 : 0), 0) +
  descricaoComparavelItem(item).length / 1000;

const chaveItemExtraido = (item: CotacaoFinalItemPreco) =>
  [
    normalizar(item.nomeProduto),
    normalizar(item.fabricante),
    String(item.quantidade || '').trim(),
    normalizar(item.unidade),
    String(item.valorUnitario || '').trim(),
    String(item.valorTotal || '').trim(),
  ].join('|');

const combinarItensExtraidos = (primary: CotacaoFinalItemPreco[], secondary: CotacaoFinalItemPreco[]) => {
  const merged = [...primary, ...secondary]
    .filter((item): item is CotacaoFinalItemPreco => temConteudoDeItem(item))
    .map((item) => normalizarItemExtraido(item));

  const seen = new Set<string>();
  const result: CotacaoFinalItemPreco[] = [];

  for (const item of merged) {
    const key = chaveItemExtraido(item);
    if (!key) continue;
    if (seen.has(key)) continue;

    const duplicadoIndex = result.findIndex((current) => itemPareceDuplicado(current, item));
    if (duplicadoIndex >= 0) {
      if (pontuarItem(item) > pontuarItem(result[duplicadoIndex])) {
        const chaveAtual = chaveItemExtraido(result[duplicadoIndex]);
        seen.delete(chaveAtual);
        result[duplicadoIndex] = item;
        seen.add(key);
      }
      continue;
    }

    seen.add(key);
    result.push(item);
  }

  return result;
};

const removerDuplicadosResiduais = (items: CotacaoFinalItemPreco[]) => {
  const result: CotacaoFinalItemPreco[] = [];

  for (const item of items) {
    const duplicadoIndex = result.findIndex((current) => itemPareceDuplicado(current, item));
    if (duplicadoIndex >= 0) {
      if (pontuarItem(item) > pontuarItem(result[duplicadoIndex])) {
        result[duplicadoIndex] = item;
      }
      continue;
    }
    result.push(item);
  }

  return result;
};

const itemTemNumericos = (item: CotacaoFinalItemPreco | null) =>
  Boolean(
    item &&
      (String(item.quantidade || '').trim() ||
        String(item.valorUnitario || '').trim() ||
        String(item.valorTotal || '').trim()),
  );

const itemTemDescricao = (item: CotacaoFinalItemPreco | null) =>
  Boolean(item && (String(item.nomeProduto || '').trim() || String(item.fabricante || '').trim()));

const mesclarItens = (base: CotacaoFinalItemPreco, complemento: CotacaoFinalItemPreco): CotacaoFinalItemPreco => ({
  ...base,
  nomeProduto: [String(base.nomeProduto || '').trim(), String(complemento.nomeProduto || '').trim()].filter(Boolean).join(' ').trim(),
  fabricante: [String(base.fabricante || '').trim(), String(complemento.fabricante || '').trim()].filter(Boolean).join(' ').trim(),
  quantidade: String(base.quantidade || '').trim() || String(complemento.quantidade || '').trim(),
  unidade: String(base.unidade || '').trim() || String(complemento.unidade || '').trim(),
  valorUnitario: String(base.valorUnitario || '').trim() || String(complemento.valorUnitario || '').trim(),
  desconto: String(base.desconto || '').trim() || String(complemento.desconto || '').trim(),
  valorTotal: String(base.valorTotal || '').trim() || String(complemento.valorTotal || '').trim(),
  selecionado: true,
});

const escolherTextoMaisCompleto = (atual: string, complemento: string) => {
  const valorAtual = String(atual || '').trim();
  const valorComplemento = String(complemento || '').trim();
  if (!valorAtual) return valorComplemento;
  if (!valorComplemento) return valorAtual;

  const atualNormalizado = normalizarTextoComparavel(valorAtual);
  const complementoNormalizado = normalizarTextoComparavel(valorComplemento);
  if (atualNormalizado === complementoNormalizado) {
    return valorComplemento.length > valorAtual.length ? valorComplemento : valorAtual;
  }
  if (complementoNormalizado.includes(atualNormalizado)) return valorComplemento;
  if (atualNormalizado.includes(complementoNormalizado)) return valorAtual;
  return valorComplemento.length > valorAtual.length ? valorComplemento : valorAtual;
};

const complementarItem = (base: CotacaoFinalItemPreco, complemento: CotacaoFinalItemPreco): CotacaoFinalItemPreco => ({
  ...base,
  nomeProduto: escolherTextoMaisCompleto(base.nomeProduto, complemento.nomeProduto),
  fabricante: escolherTextoMaisCompleto(base.fabricante, complemento.fabricante),
  quantidade: String(base.quantidade || '').trim() || String(complemento.quantidade || '').trim(),
  unidade: String(base.unidade || '').trim() || String(complemento.unidade || '').trim(),
  valorUnitario: String(base.valorUnitario || '').trim() || String(complemento.valorUnitario || '').trim(),
  desconto: String(base.desconto || '').trim() || String(complemento.desconto || '').trim(),
  valorTotal: String(base.valorTotal || '').trim() || String(complemento.valorTotal || '').trim(),
  selecionado: true,
});

const consolidarItensQuebrados = (items: CotacaoFinalItemPreco[], itemPages?: number[]) => {
  const pages = itemPages && itemPages.length === items.length ? itemPages : items.map(() => 0);
  const result: CotacaoFinalItemPreco[] = [];
  const resultPages: number[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const current = normalizarItemExtraido(items[i]);
    const currentPage = pages[i];
    const last = result[result.length - 1];
    const lastPage = resultPages[resultPages.length - 1];
    const mesmaPagina = lastPage === 0 || currentPage === 0 || lastPage === currentPage;
    if (!last) {
      result.push(current);
      resultPages.push(currentPage);
      continue;
    }

    const lastTemDescricao = itemTemDescricao(last);
    const lastTemNumericos = itemTemNumericos(last);
    const currentTemDescricao = itemTemDescricao(current);
    const currentTemNumericos = itemTemNumericos(current);

    if (mesmaPagina && lastTemDescricao && !lastTemNumericos && currentTemNumericos) {
      result[result.length - 1] = mesclarItens(last, current);
      continue;
    }

    if (mesmaPagina && lastTemNumericos && currentTemDescricao && !currentTemNumericos) {
      result[result.length - 1] = mesclarItens(last, current);
      continue;
    }

    if (mesmaPagina && lastTemDescricao && currentTemDescricao && !lastTemNumericos && !currentTemNumericos) {
      result[result.length - 1] = mesclarItens(last, current);
      continue;
    }

    result.push(current);
    resultPages.push(currentPage);
  }

  return result;
};

const extrairPaginaDaRow = (row: PdfRow): number => row.page ?? (row.tokens[0] as unknown as { page?: number })?.page ?? 0;

const tokenNoCampo = (x: number, columns: ReturnType<typeof criarMapaColunas>) =>
  columns.find((column) => x >= column.start && x < column.end)?.key || 'nomeProduto';

const linhaTemNomeProdutoNaColuna = (row: PdfRow, columns: ReturnType<typeof criarMapaColunas>) => {
  const colunaNomeProduto = columns.find((column) => column.key === 'nomeProduto');
  if (!colunaNomeProduto) return false;

  return row.tokens.some((token) => {
    const text = String(token.text || '').trim();
    if (!text || ehSeparadorOuRuido(text) || !/[a-z]/i.test(text)) return false;
    return token.x >= colunaNomeProduto.start && token.x < colunaNomeProduto.end;
  });
};

const montarItem = (
  row: PdfRow,
  columns: ReturnType<typeof criarMapaColunas>,
  detected: DetectedColumns,
): CotacaoFinalItemPreco | null => {
  const acc: Record<string, string[]> = {
    nomeProduto: [],
    fabricante: [],
    quantidade: [],
    unidade: [],
    valorUnitario: [],
    desconto: [],
    valorTotal: [],
  };

  for (const token of row.tokens) {
    const key = tokenNoCampo(token.x, columns);
    if (key === 'item' || key === 'codigo' || key === 'ipi') continue;
    if (key === 'grupo' && !detected.temGrupo) {
      acc.nomeProduto.push(token.text);
      continue;
    }
    if (key === 'fabricante' && !detected.temFabricante) continue;
    if (key === 'desconto' && !detected.temDesconto) continue;
    acc[key].push(token.text);
  }

  const item: CotacaoFinalItemPreco = {
    id: crypto.randomUUID(),
    nomeProduto: acc.nomeProduto.join(' ').trim(),
    grupo: '',
    fabricante: acc.fabricante.join(' ').trim(),
    quantidade: acc.quantidade.join(' ').trim(),
    unidade: acc.unidade.join(' ').trim(),
    unidadeConteudo: '',
    valorUnitario: acc.valorUnitario.join(' ').trim(),
    desconto: acc.desconto.join(' ').trim(),
    valorTotal: acc.valorTotal.join(' ').trim(),
    selecionado: true,
  };

  if (!item.nomeProduto && !item.fabricante && !item.valorTotal) return null;
  return item;
};

const extrairLinhasDaTabela = (rows: PdfRow[]) => {
  const headerIndex = rows.findIndex((row) => linhaEhCabecalho(row));
  const rowsBase = headerIndex >= 0 ? rows.slice(headerIndex) : rows;
  const linhas: PdfRow[] = [];
  let encontrouDado = false;
  let ultimaPaginaDado = 0;

  for (const row of rowsBase) {
    if (linhaEhCabecalho(row)) {
      linhas.push(row);
      continue;
    }

    if (linhaEhRodapeOuMeta(row)) {
      if (encontrouDado && ultimaPaginaDado > 0 && row.page === ultimaPaginaDado) break;
      continue;
    }

    if (linhaEhDado(row)) {
      encontrouDado = true;
      ultimaPaginaDado = row.page;
      linhas.push(row);
      continue;
    }

    if (encontrouDado && linhaEhPossivelContinuacao(row) && (ultimaPaginaDado === 0 || row.page === ultimaPaginaDado)) {
      linhas.push(row);
    }
  }

  return linhas;
};

const montarItensPorNomeProduto = (
  rows: PdfRow[],
  columns: ReturnType<typeof criarMapaColunas>,
  detected: DetectedColumns,
) => {
  const agrupados: CotacaoFinalItemPreco[] = [];
  const itemPages: number[] = [];

  for (const row of rows) {
    if (linhaEhCabecalho(row)) continue;

    const item = montarItem(row, columns, detected);
    if (!item) continue;

    const possuiNomeNaColuna = linhaTemNomeProdutoNaColuna(row, columns);
    const ultimo = agrupados[agrupados.length - 1];
    const ultimaPagina = itemPages[itemPages.length - 1] ?? 0;
    const paginaAtual = extrairPaginaDaRow(row);
    const paginaMudou = ultimaPagina > 0 && paginaAtual > 0 && ultimaPagina !== paginaAtual;

    if (possuiNomeNaColuna || !ultimo || paginaMudou) {
      agrupados.push(item);
      itemPages.push(paginaAtual);
      continue;
    }

    agrupados[agrupados.length - 1] = mesclarItens(ultimo, item);
    itemPages[itemPages.length - 1] = itemPages[itemPages.length - 1] || paginaAtual;
  }

  return consolidarItensQuebrados(agrupados, itemPages)
    .map((item) => normalizarItemExtraido(item))
    .filter((item) => temConteudoDeItem(item));
};

const combinarItensComReferenciaNoNomeProduto = (
  referencia: CotacaoFinalItemPreco[],
  complementares: CotacaoFinalItemPreco[],
  options?: {
    preservarComplementaresNaoCasados?: boolean;
  },
) => {
  const base = referencia
    .map((item) => normalizarItemExtraido(item))
    .filter((item) => temConteudoDeItem(item));

  if (base.length === 0) {
    return combinarItensExtraidos(complementares, []);
  }

  const secundarios = complementares
    .map((item) => normalizarItemExtraido(item))
    .filter((item) => temConteudoDeItem(item));

  const secundariosUtilizados = new Set<number>();
  const reconciliados = base.map((itemBase) => {
    const correspondentes = secundarios
      .map((itemComplementar, index) => ({ itemComplementar, index }))
      .filter(({ itemComplementar }) => itemPareceDuplicado(itemBase, itemComplementar));

    for (const correspondente of correspondentes) {
      secundariosUtilizados.add(correspondente.index);
    }

    return correspondentes.reduce(
      (acc, { itemComplementar }) => complementarItem(acc, itemComplementar),
      itemBase,
    );
  });

  if (options?.preservarComplementaresNaoCasados === false) {
    return combinarItensExtraidos(reconciliados, []);
  }

  const secundariosRestantes = secundarios.filter((_, index) => !secundariosUtilizados.has(index));
  return combinarItensExtraidos(reconciliados, secundariosRestantes);
};

export const combinarResultadosCotacaoFinal = (
  referencia: CotacaoFinalItemPreco[],
  complementares: CotacaoFinalItemPreco[],
  options?: {
    preservarComplementaresNaoCasados?: boolean;
  },
) => removerDuplicadosResiduais(combinarItensComReferenciaNoNomeProduto(referencia, complementares, options));

export const extrairItensCotacaoDoPdf = async (file: File) => {
  const tokens = await lerTokensDoPdf(file);
  const rows = agruparLinhas(tokens);
  const linhasDaTabela = extrairLinhasDaTabela(rows);
  const relevantRows = linhasDaTabela.length > 0 ? linhasDaTabela : rows;
  const detectedColumns = detectarColunas(relevantRows);
  const columns = criarMapaColunas(detectedColumns);
  const linhasDeDados = linhasDaTabela.filter((row) => !linhaEhCabecalho(row));
  const itensTabularesPages = linhasDeDados.map(extrairPaginaDaRow);
  const itensTabulares = consolidarItensQuebrados(
    linhasDeDados
      .map((row) => parseLinhaTabular(row, detectedColumns.temFabricante, detectedColumns.temIpi))
      .filter(Boolean) as CotacaoFinalItemPreco[],
    itensTabularesPages,
  );

  const items = montarItensPorNomeProduto(
    relevantRows.filter((row) => linhaEhDado(row) || linhaEhPossivelContinuacao(row)),
    columns,
    detectedColumns,
  );
  const layoutTabularComCodigoEDescricao =
    !detectedColumns.temFabricante &&
    detectedColumns.anchors.codigo < detectedColumns.anchors.nomeProduto &&
    detectedColumns.anchors.valorUnitario > detectedColumns.anchors.nomeProduto;

  if (layoutTabularComCodigoEDescricao && itensTabulares.length > 0) {
    return combinarItensExtraidos(itensTabulares, []);
  }

  const combinados = combinarItensComReferenciaNoNomeProduto(items, itensTabulares);

  if (combinados.length > 0) {
    return combinados;
  }

  if (items.length === 0 && itensTabulares.length === 0) {
    throw new Error('Não foi possível extrair itens deste PDF. Verifique se o arquivo possui texto selecionável.');
  }

  return items.length > 0 ? items : itensTabulares;
};

export const extrairTextoCotacaoDoPdf = async (file: File) => {
  const tokens = await lerTokensDoPdf(file);
  const rows = agruparLinhas(tokens);
  return rows.map((row) => row.tokens.map((token) => token.text).join(' ')).join('\n');
};
