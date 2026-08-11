import type { CotacaoFinalItemPreco } from '../types/cotacao';

export interface PostProcessadoFrontendStats {
  entrada: number;
  removidosNomeItemVazio: number;
  removidosRuidoCabecalho: number;
  removidosIncompletos: number;
  mergeados: number;
  dedupRemovidos: number;
  saida: number;
}

export interface PostProcessadoFrontendResultado {
  itens: CotacaoFinalItemPreco[];
  stats: PostProcessadoFrontendStats;
}

const RX_NUMERACAO_ITEM_VAZIA =
  /^(?:item|itens?|produto|prod|linha|seq|sequencia|sequência|ordem|ord|nº|no\.?|número|numero)?\s*#?\s*\d{1,6}(?:\.\d{0,3})?\s*$/i;

const RX_ITEM_SEM_DESCRICAO = /^Item\s+\d{1,5}\s*\(sem descrição\)\s*$/i;

const RX_PALAVRAS_RUIDO_CABECALHO = new Set(
  [
    'codigo',
    'código',
    'cod',
    'sku',
    'descricao',
    'descrição',
    'descr',
    'produto',
    'produtos',
    'nome',
    'item',
    'itens',
    'especificacao',
    'especificação',
    'quantidade',
    'qtd',
    'qde',
    'qtde',
    'und',
    'unidade',
    'unid',
    'unitario',
    'unitário',
    'vl',
    'valor',
    'total',
    'preco',
    'preço',
    'ip.i',
    'ipi',
    'icms',
    'st',
    'desconto',
    'desc',
    '%',
    'marca',
    'fabricante',
    'fornecedor',
    'cnpj',
    'emissao',
    'emissão',
    'pedido',
    'compra',
    'cotacao',
    'cotação',
    'pagina',
    'página',
    'continuação',
    'continuacao',
    'subtotal',
    'sub-total',
    'observacao',
    'observação',
  ].map((s) => s.toLowerCase()),
);

const RX_APENAS_NUMEROS_E_PONTUACAO = /^[\d\s.,;#*()\-/%$]+$/;

const normalizarStr = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const extrairNumeroStr = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v !== 'string') return null;
  const limpo = v.replace(/\s+/g, '').replace(/,/g, '.').replace(/[^\d.\-R$]/g, '');
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
};

const itemTemCamposObrigatoriosMinimos = (it: CotacaoFinalItemPreco): boolean => {
  const temNome = String(it.nomeProduto || '').trim().length >= 4;
  const temCod = String(it.codigo || '').trim().length >= 2;
  const temQtd = extrairNumeroStr(it.quantidade) != null;
  const temUnit = extrairNumeroStr(it.valorUnitario) != null;
  const temTot = extrairNumeroStr(it.valorTotal) != null;
  if (temNome || temCod) return true;
  if ((temQtd || temUnit || temTot) && (temNome || temCod)) return true;
  return temQtd || temUnit || temTot;
};

const itemEHeaderOuRuido = (it: CotacaoFinalItemPreco): boolean => {
  const nomeNorm = normalizarStr(it.nomeProduto);
  if (!nomeNorm) return false;
  const tokens = nomeNorm
    .split(/\s+/)
    .filter((t) => t.length > 0 && t.length <= 20)
    .filter(Boolean);
  if (tokens.length === 0) return false;
  if (RX_APENAS_NUMEROS_E_PONTUACAO.test(nomeNorm) && tokens.length < 2) return false;
  const todosSaoRuido =
    tokens.every((t) => RX_PALAVRAS_RUIDO_CABECALHO.has(t.toLowerCase()) || /^\d+$/.test(t));
  if (todosSaoRuido && tokens.length >= 3) return true;
  return (
    todosSaoRuido &&
    !extrairNumeroStr(it.valorUnitario) &&
    !extrairNumeroStr(it.valorTotal) &&
    !extrairNumeroStr(it.quantidade)
  );
};

const nomeEhApenasNumeracaoItemVazia = (it: CotacaoFinalItemPreco): boolean => {
  const nome = String(it.nomeProduto || '').trim();
  if (!nome) {
    const cod = String(it.codigo || '').trim();
    if (RX_NUMERACAO_ITEM_VAZIA.test(cod) && extrairNumeroStr(it.quantidade) == null && extrairNumeroStr(it.valorUnitario) == null) {
      return true;
    }
    return false;
  }
  if (RX_ITEM_SEM_DESCRICAO.test(nome)) return true;
  if (!RX_NUMERACAO_ITEM_VAZIA.test(nome)) return false;
  return (
    extrairNumeroStr(it.quantidade) == null &&
    extrairNumeroStr(it.valorUnitario) == null &&
    extrairNumeroStr(it.valorTotal) == null &&
    String(it.fabricante || '').trim().length < 3 &&
    String(it.codigo || '').trim().length < 3
  );
};

const chaveDedup = (it: CotacaoFinalItemPreco): string => {
  const codNorm = normalizarStr(it.codigo);
  const nomeNorm = normalizarStr(it.nomeProduto).replace(/\s+/g, ' ');
  const unNorm = String(it.unidade || '').toUpperCase().trim();
  const qtd = extrairNumeroStr(it.quantidade);
  const vlUnit = extrairNumeroStr(it.valorUnitario);
  const vlTot = extrairNumeroStr(it.valorTotal);
  const temCod = codNorm.length >= 2;
  if (temCod) return `COD:${codNorm}|${unNorm}|${qtd ?? ''}|${vlUnit ?? ''}|${vlTot ?? ''}`;
  return `NOME:${nomeNorm}|FAB:${normalizarStr(it.fabricante)}|${unNorm}|${qtd ?? ''}|${vlUnit ?? ''}|${vlTot ?? ''}`;
};

const itensSaoComplementares = (a: CotacaoFinalItemPreco, b: CotacaoFinalItemPreco): boolean => {
  const aNomeLen = String(a.nomeProduto || '').trim().length;
  const bNomeLen = String(b.nomeProduto || '').trim().length;
  const aTemPreco = extrairNumeroStr(a.valorUnitario) != null || extrairNumeroStr(a.valorTotal) != null;
  const bTemPreco = extrairNumeroStr(b.valorUnitario) != null || extrairNumeroStr(b.valorTotal) != null;
  const aTemQtd = extrairNumeroStr(a.quantidade) != null;
  const bTemQtd = extrairNumeroStr(b.quantidade) != null;
  const mesmaQtd = aTemQtd && bTemQtd && extrairNumeroStr(a.quantidade) === extrairNumeroStr(b.quantidade);
  const mesmoCod = normalizarStr(a.codigo).length > 1 && normalizarStr(b.codigo).length > 1 && normalizarStr(a.codigo) === normalizarStr(b.codigo);
  const mesmoUn = String(a.unidade || '').toUpperCase().trim() === String(b.unidade || '').toUpperCase().trim();
  const mesmoTotal = extrairNumeroStr(a.valorTotal) != null && extrairNumeroStr(b.valorTotal) != null && extrairNumeroStr(a.valorTotal) === extrairNumeroStr(b.valorTotal);
  const aPareceNumeroItemVazio = nomeEhApenasNumeracaoItemVazia(a) || (aNomeLen < 4 && aTemQtd === false && aTemPreco === false);
  const bPareceNumeroItemVazio = nomeEhApenasNumeracaoItemVazia(b) || (bNomeLen < 4 && bTemQtd === false && bTemPreco === false);
  if (aPareceNumeroItemVazio && bNomeLen >= 4 && (bTemPreco || bTemQtd) && (mesmoUn || mesmoCod || mesmaQtd || mesmoTotal)) return true;
  if (bPareceNumeroItemVazio && aNomeLen >= 4 && (aTemPreco || aTemQtd) && (mesmoUn || mesmoCod || mesmaQtd || mesmoTotal)) return true;
  if (mesmoCod && (aNomeLen === 0 || bNomeLen === 0)) return true;
  return false;
};

const escolherCampo = (va: unknown, vb: unknown, favorecerMaior = true): any => {
  const sa = typeof va === 'string' ? va.trim() : va;
  const sb = typeof vb === 'string' ? vb.trim() : vb;
  const saVazio = sa === '' || sa == null;
  const sbVazio = sb === '' || sb == null;
  if (saVazio && sbVazio) return '';
  if (saVazio) return vb;
  if (sbVazio) return va;
  if (!favorecerMaior) return va;
  return String(sa).length >= String(sb).length ? va : vb;
};

const mergeItens = (a: CotacaoFinalItemPreco, b: CotacaoFinalItemPreco): CotacaoFinalItemPreco => {
  const aNomeLen = String(a.nomeProduto || '').trim().length;
  const bNomeLen = String(b.nomeProduto || '').trim().length;
  return {
    ...a,
    ...b,
    id: a.id || b.id || `merged-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    codigo: escolherCampo(a.codigo, b.codigo),
    nomeProduto: aNomeLen >= bNomeLen ? (a.nomeProduto || b.nomeProduto || '') : (b.nomeProduto || a.nomeProduto || ''),
    fabricante: escolherCampo(a.fabricante, b.fabricante),
    grupo: escolherCampo(a.grupo, b.grupo),
    unidade: (String(a.unidade || b.unidade || '').toUpperCase().trim()) || a.unidade || b.unidade || '',
    quantidade: (String(a.quantidade || '').trim() ? String(a.quantidade) : String(b.quantidade || '')),
    unidadeConteudo: escolherCampo(a.unidadeConteudo, b.unidadeConteudo, false),
    valorUnitario: String(a.valorUnitario || '').trim() ? String(a.valorUnitario) : String(b.valorUnitario || ''),
    desconto: escolherCampo(a.desconto, b.desconto),
    valorTotal: String(a.valorTotal || '').trim() ? String(a.valorTotal) : String(b.valorTotal || ''),
    selecionado: Boolean(a.selecionado || b.selecionado),
    origemExtracao: [a.origemExtracao, b.origemExtracao].filter(Boolean).join('+') || a.origemExtracao || b.origemExtracao || 'frontend-merged',
  };
};

const executarMergesComplementares = (itens: CotacaoFinalItemPreco[]): { itens: CotacaoFinalItemPreco[]; mergeados: number } => {
  let mergeados = 0;
  let working = [...itens];
  for (let max = 0; max < 2; max += 1) {
    const next: CotacaoFinalItemPreco[] = [];
    let i = 0;
    let mudou = false;
    while (i < working.length) {
      const cur = working[i];
      const nxt1 = working[i + 1];
      const nxt2 = working[i + 2];
      if (nxt1 && itensSaoComplementares(cur, nxt1)) {
        next.push(mergeItens(cur, nxt1));
        mergeados += 1;
        mudou = true;
        i += 2;
        continue;
      }
      if (nxt2 && itensSaoComplementares(cur, nxt2)) {
        next.push(cur);
        next.push(mergeItens(nxt1, nxt2));
        mergeados += 1;
        mudou = true;
        i += 3;
        continue;
      }
      next.push(cur);
      i += 1;
    }
    working = next;
    if (!mudou) break;
  }
  return { itens: working, mergeados };
};

const executarDedupForte = (itens: CotacaoFinalItemPreco[]): { itens: CotacaoFinalItemPreco[]; dedupRemovidos: number } => {
  const mapa = new Map<string, CotacaoFinalItemPreco>();
  let dedupRemovidos = 0;
  for (const it of itens) {
    const k = chaveDedup(it);
    const existente = mapa.get(k);
    if (!existente) {
      mapa.set(k, { ...it });
      continue;
    }
    const chaveNomeCod = `${normalizarStr(existente.nomeProduto)}|${normalizarStr(existente.codigo)}`;
    const novoChaveNomeCod = `${normalizarStr(it.nomeProduto)}|${normalizarStr(it.codigo)}`;
    if (chaveNomeCod.length <= 5 && novoChaveNomeCod.length > chaveNomeCod.length) {
      mapa.set(k, mergeItens(existente, it));
    } else {
      mapa.set(k, mergeItens(existente, it));
    }
    dedupRemovidos += 1;
  }
  return { itens: Array.from(mapa.values()), dedupRemovidos };
};

export function postProcessarItensExtraidosFrontend(
  entradaItens: CotacaoFinalItemPreco[] | undefined | null,
): PostProcessadoFrontendResultado {
  const stats: PostProcessadoFrontendStats = {
    entrada: 0,
    removidosNomeItemVazio: 0,
    removidosRuidoCabecalho: 0,
    removidosIncompletos: 0,
    mergeados: 0,
    dedupRemovidos: 0,
    saida: 0,
  };
  const entrada = Array.isArray(entradaItens) ? entradaItens.filter(Boolean) : [];
  stats.entrada = entrada.length;

  if (stats.entrada === 0) {
    return { itens: [], stats };
  }

  const etapa1: CotacaoFinalItemPreco[] = [];
  for (const it of entrada) {
    if (nomeEhApenasNumeracaoItemVazia(it)) { stats.removidosNomeItemVazio += 1; continue; }
    const nomeLimpo = String(it.nomeProduto || '').replace(RX_ITEM_SEM_DESCRICAO, '').trim();
    const clone = { ...it, nomeProduto: nomeLimpo };
    if (itemEHeaderOuRuido(clone)) { stats.removidosRuidoCabecalho += 1; continue; }
    etapa1.push(clone);
  }

  const { itens: etapa2, mergeados } = executarMergesComplementares(etapa1);
  stats.mergeados = mergeados;

  const { itens: etapa3, dedupRemovidos } = executarDedupForte(etapa2);
  stats.dedupRemovidos = dedupRemovidos;

  const etapa4: CotacaoFinalItemPreco[] = [];
  for (const it of etapa3) {
    if (!itemTemCamposObrigatoriosMinimos(it)) { stats.removidosIncompletos += 1; continue; }
    etapa4.push(it);
  }
  stats.saida = etapa4.length;

  return { itens: etapa4, stats };
}
