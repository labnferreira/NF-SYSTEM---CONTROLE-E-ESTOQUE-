import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useIsMobile } from '../../components/ui/use-mobile';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import type { CotacaoFinalItemPreco, CotacaoFinalPdfItem, CotacaoPdfBibliotecaItem, CotacaoSubgrupo } from '../../types/cotacao';
import {
  importarLinhasEditaveisDoPdfArquivo,
  type LinhaTabelaEditavel,
  type PdfImportStage,
} from '../../services/pdfImport/cotacaoImportArquivo';
import { nomeProdutoPareceContaminado, parsearLinhaEditavelParaItem } from '../../services/pdfImport/LinhaParaItemParser';
import { extrairFabricanteEQtdUnitComIA } from '../../services/pdfImport/PdfAiExtractor';
import {
  filtrarLinhasPdfPorCotacaoReferencia,
  type FiltroPorPalavraChaveResultado,
  type ProdutoCotacaoReferencia,
} from '../../services/pdfImport/FiltroPorPalavraChaveCotacao';
import { gerarPdfCotacaoFinalSelecionada } from '../../utils/cotacaoFinalPdfGerador';
import {
  calcularValorTotalSelecionadoCotacaoFinal,
  listarCotacaoFinalPdfs,
  salvarOuAtualizarCotacaoFinalPdf,
} from '../../utils/cotacaoFinalPdfs';
import { listarCotacaoFornecedores, type CotacaoFornecedor } from '../../utils/cotacaoFornecedoresApi';
import {
  cadastrarCotacaoPdfBiblioteca,
  isCotacaoEmPreVisualizacao,
  listarCotacoesEmPreVisualizacao,
  sincronizarCotacaoPdfBibliotecaApi,
  vincularCotacaoFinalNaBiblioteca,
} from '../../utils/cotacaoPdfBiblioteca';
import { criarOuAtualizarPedidoRecebimentoPendente } from '../../utils/estoquePedidosPendentes';
import type { EstoqueGrupoResumo } from '../../utils/estoqueGrupos';
import { normalizarTexto } from '../../utils/textos';

// #region debug-point A:cotacao-final-debug-helper
const DEBUG_COTACAO_URL = 'http://127.0.0.1:7777/event';
const DEBUG_COTACAO_SESSION = 'cotacao-itens-duplicados';
const DEBUG_COTACAO_RUN = 'post-fix';
const resumirItemDebug = (item: Partial<CotacaoFinalItemPreco>) => ({
  id: String(item.id || ''),
  codigo: String(item.codigo || ''),
  nomeProduto: String(item.nomeProduto || ''),
  grupo: String(item.grupo || ''),
  fabricante: String(item.fabricante || ''),
  quantidade: String(item.quantidade || ''),
  validade: String(item.validade || ''),
  lote: String(item.lote || ''),
  assinatura: [
    String(item.codigo || '').trim().toLowerCase(),
    normalizarTexto(item.nomeProduto),
    normalizarTexto(item.grupo),
    normalizarTexto(item.fabricante),
  ].join('|'),
});
const reportarDebugCotacao = (
  hypothesisId: string,
  location: string,
  msg: string,
  data: Record<string, unknown>,
) => {
  fetch(DEBUG_COTACAO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId: DEBUG_COTACAO_SESSION,
      runId: DEBUG_COTACAO_RUN,
      hypothesisId,
      location,
      msg: `[DEBUG] ${msg}`,
      data,
      ts: Date.now(),
    }),
  }).catch(() => {});
};
// #endregion

const parseNumeroBrasileiro = (value: string): number | null => {
  const limpo = String(value || '')
    .replace(/R\$/g, '')
    .replace(/[^0-9,.-]/g, '')
    .replace(/\s+/g, '')
    .trim();
  let normalized = limpo;
  if (limpo.includes(',')) {
    normalized = limpo.replace(/\./g, '').replace(',', '.');
  }
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

const formatarMoeda = (value: number | null) => {
  if (value === null || !Number.isFinite(value)) return '';
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const extrairQuantidadeNumericaDaUnidadeConteudo = (unidadeConteudo: string): number | null => {
  if (!unidadeConteudo) return null;
  const texto = String(unidadeConteudo).trim().toUpperCase();
  const matchX = texto.match(/^(\d+)\s*X/);
  if (matchX) {
    const num = Number.parseInt(matchX[1], 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const matchNum = texto.match(/(\d+)/);
  if (matchNum) {
    const num = Number.parseInt(matchNum[1], 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
};

const calcularQtdPorValor = (unidadeConteudo: string, valorUnitarioRaw: string): number | null => {
  const qtdUnit = extrairQuantidadeNumericaDaUnidadeConteudo(unidadeConteudo);
  const vUnit = parseNumeroBrasileiro(valorUnitarioRaw);
  if (qtdUnit !== null && vUnit !== null && vUnit > 0) {
    return qtdUnit / vUnit;
  }
  return null;
};

const criarItemVazio = (): CotacaoFinalItemPreco => ({
  id: String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
  codigo: '',
  nomeProduto: '',
  grupo: '',
  fabricante: '',
  quantidade: '',
  unidade: 'UN',
  unidadeConteudo: '',
  valorUnitario: '',
  desconto: '',
  valorTotal: '',
  lote: '',
  validade: '',
  selecionado: true,
  origemExtracao: 'manual',
});

const recalcularValorTotal = (quantidadeRaw: string, valorUnitarioRaw: string, descontoRaw: string, valorTotalAtualRaw: string): string => {
  const qtd = parseNumeroBrasileiro(quantidadeRaw);
  const vUnit = parseNumeroBrasileiro(valorUnitarioRaw);
  const desc = parseNumeroBrasileiro(descontoRaw);
  const vTotalAtual = parseNumeroBrasileiro(valorTotalAtualRaw);
  if (qtd !== null && vUnit !== null) {
    const subtotal = qtd * vUnit;
    const descontoMonetario = desc !== null && desc >= 0 && desc <= 100 ? (subtotal * desc) / 100 : 0;
    const novoTotal = subtotal - descontoMonetario;
    if (vTotalAtual === null || Math.abs(novoTotal - vTotalAtual) > 0.009) {
      return formatarMoeda(Math.max(0, novoTotal));
    }
  }
  return valorTotalAtualRaw || '';
};

const CHAVE_DEDUP_CAMPOS: (keyof CotacaoFinalItemPreco)[] = [
  'codigo',
  'nomeProduto',
  'grupo',
  'fabricante',
  'quantidade',
  'unidade',
  'unidadeConteudo',
  'valorUnitario',
  'desconto',
  'valorTotal',
  'lote',
  'validade',
];

const montarChaveDedupItem = (item: CotacaoFinalItemPreco): string => {
  const valores = CHAVE_DEDUP_CAMPOS.map((campo) => {
    const v = item[campo];
    if (typeof v === 'undefined' || v === null) return '';
    return String(v);
  });
  return JSON.stringify(valores);
};

type DeduplicacaoResultado = {
  itens: CotacaoFinalItemPreco[];
  duplicatasRemovidas: number;
};

const deduplicarItensCotacaoFinal = (entrada: CotacaoFinalItemPreco[]): DeduplicacaoResultado => {
  if (!Array.isArray(entrada) || entrada.length === 0) {
    return { itens: [], duplicatasRemovidas: 0 };
  }
  const vistos = new Set<string>();
  const unicos: CotacaoFinalItemPreco[] = [];
  let duplicatas = 0;
  for (const item of entrada) {
    const chave = montarChaveDedupItem(item);
    if (vistos.has(chave)) {
      duplicatas += 1;
      continue;
    }
    vistos.add(chave);
    unicos.push(item);
  }
  return { itens: unicos, duplicatasRemovidas: duplicatas };
};

const ordenarItensPorNomeProduto = (entrada: CotacaoFinalItemPreco[]): CotacaoFinalItemPreco[] =>
  [...(Array.isArray(entrada) ? entrada : [])].sort((a, b) => {
    const nomeA = String(a.nomeProduto || '').trim();
    const nomeB = String(b.nomeProduto || '').trim();
    if (!nomeA && !nomeB) return 0;
    if (!nomeA) return 1;
    if (!nomeB) return -1;
    return nomeA.localeCompare(nomeB, 'pt-BR', { sensitivity: 'base' });
  });

const ordenarItensPelaOrdemCongelada = (
  entrada: CotacaoFinalItemPreco[],
  ordemIds: string[],
): CotacaoFinalItemPreco[] => {
  const ordem = Array.isArray(ordemIds) ? ordemIds.filter(Boolean) : [];
  if (ordem.length === 0) return ordenarItensPorNomeProduto(entrada);
  const itensPorId = new Map(entrada.map((item) => [item.id, item]));
  const idsCongelados = new Set(ordem);
  const congelados = ordem
    .map((id) => itensPorId.get(id))
    .filter((item): item is CotacaoFinalItemPreco => Boolean(item));
  const restantes = ordenarItensPorNomeProduto(entrada.filter((item) => !idsCongelados.has(item.id)));
  return [...congelados, ...restantes];
};

const STOP_WORDS_CONFERENCIA = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'por', 'com', 'sem',
  'a', 'o', 'as', 'os', 'um', 'uma', 'na', 'no', 'nas', 'nos', 'n', 'c', 'kit',
  'un', 'und', 'cx', 'pct', 'fr', 'ml', 'l', 'lt', 'g', 'kg', 'mg',
]);

type ReferenciaConferenciaCotacao = {
  id: string;
  nome: string;
  nomeNormalizado: string;
  tokens: string[];
};

type ItemConferenciaMatch = {
  referencia: ReferenciaConferenciaCotacao | null;
  score: number;
  tipo: 'exato_nome' | 'exato_grupo' | 'contido_nome' | 'contido_grupo' | 'tokens' | 'nenhum';
};

type ConferenciaProblemaItem = {
  etapa: 1 | 2 | 3;
  severidade: 'erro' | 'alerta';
  itemId?: string;
  titulo: string;
  detalhe: string;
};

type ConferenciaEtapaResumo = {
  numero: 1 | 2 | 3;
  titulo: string;
  status: 'ok' | 'alerta' | 'erro';
  resumo: string;
};

type ConferenciaItensPedido = {
  etapas: ConferenciaEtapaResumo[];
  problemas: ConferenciaProblemaItem[];
  problemasPorItem: Map<string, ConferenciaProblemaItem[]>;
  bloqueiaFinalizacao: boolean;
};

type OrcamentoSlotState = {
  slotId: number;
  slotNome: string;
  fornecedorId: string;
  fornecedorNome: string;
  observacoes: string;
  itens: CotacaoFinalItemPreco[];
  pdfSalvo: CotacaoFinalPdfItem | null;
  pdfImportStage: PdfImportStage;
  pdfImportMensagem: string | null;
  pdfImportAvisos: string[];
  linhasExtraidasPdf: LinhaTabelaEditavel[];
  ultimoFiltroPalavrasChave: FiltroPorPalavraChaveResultado | null;
};

type ComparacaoGrupoFornecedor = {
  slotId: number;
  fornecedorNome: string;
  itemId: string | null;
  valorUnitario: string;
  valorTotal: string;
  unidadeConteudo: string;
  selecionado: boolean;
};

type ComparacaoGrupoLinha = {
  chave: string;
  grupoLabel: string;
  itemLabel: string;
  fornecedores: ComparacaoGrupoFornecedor[];
};

type ComparacaoValorStatus = 'menor' | 'maior' | 'igual' | 'neutro';

type FinalizacaoSlotResumo = {
  slotId: number;
  slotNome: string;
  fornecedorNome: string;
  itensSelecionados: number;
  valorTotalSelecionado: string;
  status: 'pronto' | 'pendente';
  motivo: string | null;
};

type ResumoComplementarCotacao = {
  referenciasFaltantes: ReferenciaConferenciaCotacao[];
  gruposFaltantes: EstoqueGrupoResumo[];
};

const MAX_ORCAMENTO_SLOTS = 100;

const criarOrcamentoSlotInicial = (slotId: number): OrcamentoSlotState => ({
  slotId,
  slotNome: `Orçamento ${slotId}`,
  fornecedorId: '',
  fornecedorNome: '',
  observacoes: '',
  itens: [],
  pdfSalvo: null,
  pdfImportStage: 'inicial',
  pdfImportMensagem: null,
  pdfImportAvisos: [],
  linhasExtraidasPdf: [],
  ultimoFiltroPalavrasChave: null,
});

const renumerarOrcamentoSlots = (slots: OrcamentoSlotState[]): OrcamentoSlotState[] => {
  return slots.map((slot, index) => {
    const novoSlotId = index + 1;
    return {
      ...slot,
      slotId: novoSlotId,
      slotNome: `Orçamento ${novoSlotId}`,
    };
  });
};

const criarOrcamentoSlotDeCotacaoSalva = (
  slotId: number,
  cotacaoFinalSalva: CotacaoFinalPdfItem | null,
): OrcamentoSlotState => {
  if (!cotacaoFinalSalva) return criarOrcamentoSlotInicial(slotId);
  return {
    ...criarOrcamentoSlotInicial(slotId),
    slotNome: String(cotacaoFinalSalva.origemPdfSlotNome || `Orçamento ${slotId}`),
    fornecedorId: String(cotacaoFinalSalva.fornecedorId || ''),
    fornecedorNome: String(cotacaoFinalSalva.fornecedorNome || ''),
    observacoes: String(cotacaoFinalSalva.observacoes || ''),
    itens:
      Array.isArray(cotacaoFinalSalva.itensCotados) && cotacaoFinalSalva.itensCotados.length > 0
        ? cotacaoFinalSalva.itensCotados
        : cotacaoFinalSalva.itensSelecionados || [],
    pdfSalvo: cotacaoFinalSalva,
  };
};

const slotTemConteudo = (slot: OrcamentoSlotState) =>
  Boolean(
    String(slot.fornecedorId || '').trim() ||
      String(slot.observacoes || '').trim() ||
      slot.itens.length > 0 ||
      slot.pdfSalvo,
  );

const normalizarChaveComparacaoGrupo = (grupo: string, nomeProduto: string) =>
  normalizarTexto(String(grupo || nomeProduto || '').trim());

const obterStatusComparacaoValor = (valorAtual: string, valores: string[]): ComparacaoValorStatus => {
  const atual = parseNumeroBrasileiro(valorAtual);
  if (atual === null) return 'neutro';
  const numeros = valores
    .map((valor) => parseNumeroBrasileiro(valor))
    .filter((valor): valor is number => valor !== null);
  if (numeros.length <= 1) return 'neutro';

  const iguaisAoAtual = numeros.filter((valor) => Math.abs(valor - atual) <= 0.0001).length;
  if (iguaisAoAtual > 1) return 'igual';

  const menor = Math.min(...numeros);
  const maior = Math.max(...numeros);
  if (Math.abs(menor - maior) <= 0.0001) return 'igual';
  if (Math.abs(atual - menor) <= 0.0001) return 'menor';
  if (Math.abs(atual - maior) <= 0.0001) return 'maior';
  return 'neutro';
};

const obterClasseComparacaoValor = (status: ComparacaoValorStatus) => {
  if (status === 'menor') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'maior') return 'border-red-200 bg-red-50 text-red-700';
  if (status === 'igual') return 'border-sky-200 bg-sky-50 text-sky-700';
  return 'border-gray-200 bg-gray-50 text-gray-700';
};

const tokenizarTextoConferencia = (value: string): string[] =>
  Array.from(
    new Set(
      normalizarTexto(value)
        .split(' ')
        .map((token) => token.trim())
        .filter((token) => token.length >= 2 && !STOP_WORDS_CONFERENCIA.has(token)),
    ),
  );

const montarReferenciasConferenciaCotacao = (cotacao: CotacaoPdfBibliotecaItem | null): ReferenciaConferenciaCotacao[] => {
  if (!cotacao?.subgrupo?.grupos?.length) return [];
  return cotacao.subgrupo.grupos
    .map((grupo) => {
      const nome = String(grupo.nome || '').trim();
      return {
        id: String(grupo.id || nome),
        nome,
        nomeNormalizado: normalizarTexto(nome),
        tokens: tokenizarTextoConferencia(nome),
      };
    })
    .filter((ref) => ref.nomeNormalizado);
};

const encontrarReferenciaConferencia = (
  item: CotacaoFinalItemPreco,
  referencias: ReferenciaConferenciaCotacao[],
): ItemConferenciaMatch => {
  const nome = String(item.nomeProduto || '').trim();
  const grupo = String(item.grupo || '').trim();
  const nomeNorm = normalizarTexto(nome);
  const grupoNorm = normalizarTexto(grupo);
  const tokensNome = tokenizarTextoConferencia(nome);
  const tokensGrupo = tokenizarTextoConferencia(grupo);
  let melhor: ItemConferenciaMatch = { referencia: null, score: 0, tipo: 'nenhum' };
  let empate = false;

  for (const referencia of referencias) {
    let score = 0;
    let tipo: ItemConferenciaMatch['tipo'] = 'nenhum';
    if (nomeNorm && nomeNorm === referencia.nomeNormalizado) {
      score = 150;
      tipo = 'exato_nome';
    } else if (grupoNorm && grupoNorm === referencia.nomeNormalizado) {
      score = 145;
      tipo = 'exato_grupo';
    } else if (nomeNorm && nomeNorm.length >= 8 && referencia.nomeNormalizado.includes(nomeNorm)) {
      score = 90;
      tipo = 'contido_nome';
    } else if (grupoNorm && grupoNorm.length >= 8 && referencia.nomeNormalizado.includes(grupoNorm)) {
      score = 80;
      tipo = 'contido_grupo';
    } else {
      const intersecaoNome = tokensNome.filter((token) => referencia.tokens.includes(token)).length;
      const intersecaoGrupo = tokensGrupo.filter((token) => referencia.tokens.includes(token)).length;
      const maiorIntersecao = Math.max(intersecaoNome, intersecaoGrupo);
      if (maiorIntersecao >= 2) {
        score = maiorIntersecao * 20 + (intersecaoGrupo > 0 ? 4 : 0);
        tipo = 'tokens';
      }
    }
    if (score <= 0) continue;
    if (score > melhor.score) {
      melhor = { referencia, score, tipo };
      empate = false;
      continue;
    }
    if (score === melhor.score && melhor.referencia && melhor.referencia.id !== referencia.id) {
      empate = true;
    }
  }

  if (empate && melhor.score < 120) {
    return { referencia: null, score: melhor.score, tipo: 'nenhum' };
  }
  return melhor;
};

const montarConferenciaItensPedido = (
  itensBase: CotacaoFinalItemPreco[],
  referencias: ReferenciaConferenciaCotacao[],
  options?: { ignorarCobertura?: boolean },
): ConferenciaItensPedido => {
  const itens = Array.isArray(itensBase) ? itensBase : [];
  const problemas: ConferenciaProblemaItem[] = [];
  const problemasPorItem = new Map<string, ConferenciaProblemaItem[]>();
  const matches = new Map<string, ItemConferenciaMatch>();
  const referenciasCobertas = new Set<string>();
  const duplicadosPorChave = new Map<string, CotacaoFinalItemPreco[]>();

  const adicionarProblema = (problema: ConferenciaProblemaItem) => {
    problemas.push(problema);
    if (!problema.itemId) return;
    const lista = problemasPorItem.get(problema.itemId) || [];
    lista.push(problema);
    problemasPorItem.set(problema.itemId, lista);
  };

  for (const item of itens) {
    const match = encontrarReferenciaConferencia(item, referencias);
    matches.set(item.id, match);
    if (match.referencia) referenciasCobertas.add(match.referencia.id);

    const nome = String(item.nomeProduto || '').trim();
    const grupo = String(item.grupo || '').trim();
    const nomeNorm = normalizarTexto(nome);
    const grupoNorm = normalizarTexto(grupo);
    const referenciaNorm = normalizarTexto(match.referencia?.nome || '');

    if (!nome && !grupo) {
      adicionarProblema({
        etapa: 1,
        severidade: 'erro',
        itemId: item.id,
        titulo: 'Item sem identificação',
        detalhe: 'Preencha nome do produto ou grupo para que a cotação consiga conferir esse item.',
      });
    } else if (!match.referencia) {
      adicionarProblema({
        etapa: 1,
        severidade: 'erro',
        itemId: item.id,
        titulo: 'Item sem correspondência forte',
        detalhe: `O item "${nome || grupo}" não bateu com nenhum produto/grupo da cotação de referência.`,
      });
    } else if (grupoNorm && grupoNorm !== referenciaNorm) {
      adicionarProblema({
        etapa: 1,
        severidade: 'alerta',
        itemId: item.id,
        titulo: 'Grupo diferente da cotação',
        detalhe: `O grupo atual está como "${grupo}", mas a referência reconhecida é "${match.referencia.nome}".`,
      });
    }

    const chaveDuplicidade = `${match.referencia?.id || `SEMREF|${nomeNorm}|${grupoNorm}`}|V:${normalizarTexto(String(item.validade || ''))}|L:${normalizarTexto(String(item.lote || ''))}`;
    const bucket = duplicadosPorChave.get(chaveDuplicidade) || [];
    bucket.push(item);
    duplicadosPorChave.set(chaveDuplicidade, bucket);
  }

  for (const bucket of duplicadosPorChave.values()) {
    if (bucket.length <= 1) continue;
    const referencia = matches.get(bucket[0].id)?.referencia;
    const detalheDuplicado = bucket
      .map((item) => String(item.nomeProduto || item.grupo || item.codigo || item.id))
      .join(' | ');
    for (const item of bucket) {
      adicionarProblema({
        etapa: 2,
        severidade: 'erro',
        itemId: item.id,
        titulo: 'Possível duplicidade',
        detalhe: referencia
          ? `Existem ${bucket.length} ocorrências para "${referencia.nome}" com o mesmo lote/validade. Conferir: ${detalheDuplicado}.`
          : `Existem ${bucket.length} ocorrências com a mesma assinatura do item. Conferir: ${detalheDuplicado}.`,
      });
    }
  }

  if (!options?.ignorarCobertura) {
    for (const referencia of referencias) {
      if (!referenciasCobertas.has(referencia.id)) {
        adicionarProblema({
          etapa: 3,
          severidade: 'erro',
          titulo: 'Produto da cotação sem item no pedido',
          detalhe: `Falta lançar ou corrigir o item referente a "${referencia.nome}".`,
        });
      }
    }
  }

  const etapas: ConferenciaEtapaResumo[] = [1, 2, 3].map((numero) => {
    const etapaProblemas = problemas.filter((problema) => problema.etapa === numero);
    const temErro = etapaProblemas.some((problema) => problema.severidade === 'erro');
    const temAlerta = etapaProblemas.some((problema) => problema.severidade === 'alerta');
    const status: ConferenciaEtapaResumo['status'] = temErro ? 'erro' : temAlerta ? 'alerta' : 'ok';
    const titulo =
      numero === 1
        ? 'Etapa 1: identificação e nome'
        : numero === 2
          ? 'Etapa 2: duplicidade'
          : 'Etapa 3: cobertura da cotação';
    const resumo =
      numero === 1
        ? temErro || temAlerta
          ? `${etapaProblemas.length} divergência(s) de identificação/nome encontradas.`
          : 'Todos os itens conferidos batem com a cotação pelo nome/grupo.'
        : numero === 2
          ? temErro
            ? `${etapaProblemas.length} ocorrência(s) de possível duplicidade detectadas.`
            : 'Nenhuma duplicidade restante encontrada.'
          : temErro
            ? `${etapaProblemas.length} pendência(s) de cobertura da cotação detectadas.`
            : 'Todos os produtos da cotação possuem cobertura nos itens do pedido.';
    return { numero: numero as 1 | 2 | 3, titulo, status, resumo };
  });

  return {
    etapas,
    problemas,
    problemasPorItem,
    bloqueiaFinalizacao: problemas.some((problema) => problema.severidade === 'erro'),
  };
};

const obterReferenciasFaltantesNosItens = (
  itensBase: CotacaoFinalItemPreco[],
  referencias: ReferenciaConferenciaCotacao[],
) => {
  const cobertas = new Set<string>();
  for (const item of Array.isArray(itensBase) ? itensBase : []) {
    const match = encontrarReferenciaConferencia(item, referencias);
    if (match.referencia?.id) cobertas.add(match.referencia.id);
  }
  return referencias.filter((referencia) => !cobertas.has(referencia.id));
};

type AgrupamentoPorProdutoReferencia = {
  itens: CotacaoFinalItemPreco[];
  colapsadosPorProduto: number;
  expandidosPorValidade: number;
  mensagem: string;
};

const montarAssinaturaProduto = (item: CotacaoFinalItemPreco): string => {
  const codigo = String(item.codigo || '').trim().toLowerCase();
  const nome = normalizarTexto(item.nomeProduto);
  const grupo = normalizarTexto(item.grupo);
  const fabricante = normalizarTexto(item.fabricante);
  return `${codigo}|${nome}|${grupo}|${fabricante}`;
};

const agruparPorProdutoReferenciaCotacao = (
  itens: CotacaoFinalItemPreco[],
  mapaReferenciaPorLinha?: Map<string, ProdutoCotacaoReferencia> | null,
  linhasUsadas?: Array<{ id: string }> | null,
): AgrupamentoPorProdutoReferencia => {
  const porChaveProduto = new Map<string, CotacaoFinalItemPreco[]>();
  const assinaturaParaChaveBase = new Map<string, string>();
  const referenciaPorBucket = new Map<string, ProdutoCotacaoReferencia>();
  for (let i = 0; i < itens.length; i++) {
    const item = itens[i];
    const linha = linhasUsadas?.[i];
    const ref = linha && mapaReferenciaPorLinha ? mapaReferenciaPorLinha.get(linha.id) : null;
    let chaveBase: string | null = null;
    if (ref) {
      const refCod = String(ref.codigo || '').trim().toLowerCase();
      const refNome = normalizarTexto(ref.nomeProduto);
      const refGrupo = normalizarTexto(ref.grupo);
      const refFab = normalizarTexto(ref.fabricante);
      const assinaturaRef = `${refCod}|${refNome}|${refGrupo}|${refFab}`;
      const refId = String(ref.id || '').trim();
      if (refId) {
        chaveBase = `REF|${refId}`;
        if (assinaturaRef && !assinaturaParaChaveBase.has(assinaturaRef)) assinaturaParaChaveBase.set(assinaturaRef, chaveBase);
      } else if (assinaturaRef) {
        chaveBase = `ASS|${assinaturaRef}`;
        assinaturaParaChaveBase.set(assinaturaRef, chaveBase);
      }
    }
    const assinaturaItem = montarAssinaturaProduto(item);
    if (!chaveBase) {
      const preExistente = assinaturaParaChaveBase.get(assinaturaItem);
      chaveBase = preExistente || `INF|${assinaturaItem}`;
    }
    if (assinaturaItem && !assinaturaParaChaveBase.has(assinaturaItem)) assinaturaParaChaveBase.set(assinaturaItem, chaveBase);
    const validadeChave = String(item.validade || '').trim();
    const loteChave = String(item.lote || '').trim();
    const chave = `${chaveBase}|V:${validadeChave}|L:${loteChave}`;
    const existente = porChaveProduto.get(chave) || [];
    existente.push(item);
    porChaveProduto.set(chave, existente);
    if (ref && !referenciaPorBucket.has(chave)) referenciaPorBucket.set(chave, ref);
  }

  const saida: CotacaoFinalItemPreco[] = [];
  let totalColapsados = 0;
  let totalExpandidos = 0;

  const contagemPorRef = new Map<string, number>();
  for (const k of porChaveProduto.keys()) {
    const base = k.split('|V:')[0] || '';
    contagemPorRef.set(base, (contagemPorRef.get(base) || 0) + 1);
  }

  for (const [chave, itensMesmo] of porChaveProduto) {
    if (itensMesmo.length === 0) continue;
    const primeiro = itensMesmo[0];
    const referenciaBucket = referenciaPorBucket.get(chave) || null;
    const base = chave.split('|V:')[0] || '';
    const qtdBasesMesmaRef = contagemPorRef.get(base) || 1;

    let itemFinal = { ...primeiro };
    if (itensMesmo.length > 1) {
      let qtdSomada = 0;
      let totalSomado = 0;
      let descontoMelhor: string = '';
      let vUnitMelhor = primeiro.valorUnitario;
      let temQuantidade = false;
      let temTotal = false;
      for (const sub of itensMesmo) {
        const q = parseNumeroBrasileiro(sub.quantidade);
        const t = parseNumeroBrasileiro(sub.valorTotal);
        if (q !== null && q > 0) {
          qtdSomada += q;
          temQuantidade = true;
        }
        if (t !== null && t > 0) {
          totalSomado += t;
          temTotal = true;
        }
        if (sub.desconto && !descontoMelhor) descontoMelhor = sub.desconto;
        if (!vUnitMelhor && sub.valorUnitario) vUnitMelhor = sub.valorUnitario;
      }
      const melhoresCampos = itensMesmo.reduce((melhor, atual) => {
        const pontos = [atual.nomeProduto, atual.grupo, atual.fabricante, atual.codigo, atual.valorUnitario, atual.quantidade, atual.valorTotal]
          .filter((c) => String(c || '').trim().length > 0).length;
        const pontosMelhor = [melhor.nomeProduto, melhor.grupo, melhor.fabricante, melhor.codigo, melhor.valorUnitario, melhor.quantidade, melhor.valorTotal]
          .filter((c) => String(c || '').trim().length > 0).length;
        return pontos > pontosMelhor ? atual : melhor;
      }, primeiro);
      itemFinal = {
        ...melhoresCampos,
        id: String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
        quantidade: temQuantidade
          ? Number.isInteger(qtdSomada)
            ? String(Math.round(qtdSomada))
            : formatarMoeda(qtdSomada).replace(/,?0+$/, '') || formatarMoeda(qtdSomada)
          : itemFinal.quantidade,
        valorTotal: temTotal ? formatarMoeda(Math.max(0, totalSomado)) : itemFinal.valorTotal,
        valorUnitario: vUnitMelhor || itemFinal.valorUnitario,
        desconto: descontoMelhor || itemFinal.desconto,
      };
      totalColapsados += itensMesmo.length - 1;
    }
    if (referenciaBucket) {
      itemFinal = {
        ...itemFinal,
        codigo: String(referenciaBucket.codigo || itemFinal.codigo || '').trim(),
        grupo: String(referenciaBucket.grupo || referenciaBucket.nomeProduto || itemFinal.grupo || '').trim(),
        fabricante: String(referenciaBucket.fabricante || itemFinal.fabricante || '').trim(),
      };
    }
    saida.push(itemFinal);
    if (qtdBasesMesmaRef > 1) totalExpandidos += 1;
  }
  const mensagem =
    totalColapsados === 0 && totalExpandidos === 0
      ? ''
      : `${totalColapsados > 0 ? `${totalColapsados} linha(s) mesmos produto(s) foram agrupada(s) somando quantidades e totais. ` : ''}${totalExpandidos > 0 ? `${totalExpandidos} ocorrência(s) de mesmo produto com validade/lote distinto(s) foram mantidas como itens separados.` : ''}`;
  // #region debug-point B:agrupamento
  reportarDebugCotacao('B', 'CotacaoFinal.tsx:agruparPorProdutoReferenciaCotacao', 'Resumo do agrupamento por produto', {
    entrada: itens.length,
    saida: saida.length,
    colapsados: totalColapsados,
    expandidosPorValidade: totalExpandidos,
    buckets: Array.from(porChaveProduto.entries()).slice(0, 12).map(([bucket, itensBucket]) => ({
      bucket,
      quantidade: itensBucket.length,
      itens: itensBucket.slice(0, 4).map((it) => resumirItemDebug(it)),
    })),
  });
  // #endregion
  return { itens: saida, colapsadosPorProduto: totalColapsados, expandidosPorValidade: totalExpandidos, mensagem };
};

export default function CotacaoFinal() {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();

  const [fornecedoresDisponiveis, setFornecedoresDisponiveis] = useState<CotacaoFornecedor[]>([]);
  const [carregandoFornecedores, setCarregandoFornecedores] = useState(false);
  const [cotacoesDisponiveis, setCotacoesDisponiveis] = useState<CotacaoPdfBibliotecaItem[]>([]);
  const [cotacaoVinculadaId, setCotacaoVinculadaId] = useState('');
  const [cotacaoVinculadaNome, setCotacaoVinculadaNome] = useState('');
  const [orcamentos, setOrcamentos] = useState<OrcamentoSlotState[]>(() => [
    criarOrcamentoSlotInicial(1),
  ]);
  const [slotIdsDisponiveis, setSlotIdsDisponiveis] = useState<number[]>([1]);
  const [slotAtivoId, setSlotAtivoId] = useState<number>(1);
  const [erro, setErro] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [comparacaoModalAberto, setComparacaoModalAberto] = useState(false);
  const [comparacaoBusca, setComparacaoBusca] = useState('');
  const [comparacaoLinhaAtivaChave, setComparacaoLinhaAtivaChave] = useState<string | null>(null);
  const [finalizacaoModalAberto, setFinalizacaoModalAberto] = useState(false);
  const [itensPedidoMinimizados, setItensPedidoMinimizados] = useState(false);
  const [tabelaItensEmEdicao, setTabelaItensEmEdicao] = useState(false);
  const [ordemCongeladaItensIds, setOrdemCongeladaItensIds] = useState<string[]>([]);
  const [itemPendenteRemocao, setItemPendenteRemocao] = useState<string | null>(null);
  const arquivoInputRef = useRef<HTMLInputElement | null>(null);
  const itensPedidoSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let ativo = true;
    setCotacoesDisponiveis(listarCotacoesEmPreVisualizacao());

    (async () => {
      try {
        setCarregandoFornecedores(true);
        const [fornecedores, cotacoesSincronizadas] = await Promise.all([
          listarCotacaoFornecedores(),
          sincronizarCotacaoPdfBibliotecaApi(),
        ]);
        if (!ativo) return;
        const lista = Array.isArray(fornecedores?.fornecedores) ? fornecedores.fornecedores : [];
        setFornecedoresDisponiveis(lista);
        setCotacoesDisponiveis(
          (Array.isArray(cotacoesSincronizadas) ? cotacoesSincronizadas : []).filter(isCotacaoEmPreVisualizacao),
        );
      } catch (e) {
        if (!ativo) return;
        setErro(e instanceof Error ? e.message : 'Não foi possível carregar os dados do formulário.');
      } finally {
        if (ativo) {
          setCarregandoFornecedores(false);
        }
      }
    })();

    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pdfSelecionadoId = new URLSearchParams(location.search).get('pdfSelecionadoId') || '';

  useEffect(() => {
    if (!pdfSelecionadoId || cotacoesDisponiveis.length === 0) return;
    const match = cotacoesDisponiveis.find((c) => c.id === pdfSelecionadoId) || null;
    if (match && !cotacaoVinculadaId) {
      setCotacaoVinculadaId(match.id);
      setCotacaoVinculadaNome(match.nome);
    }
  }, [cotacoesDisponiveis, pdfSelecionadoId, cotacaoVinculadaId]);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 2800);
    return () => window.clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    if (!comparacaoModalAberto) {
      setComparacaoBusca('');
      return;
    }
    setComparacaoLinhaAtivaChave((atual) => atual);
  }, [comparacaoModalAberto]);

  const slotAtivo = useMemo(
    () => orcamentos.find((slot) => slot.slotId === slotAtivoId) || orcamentos[0] || criarOrcamentoSlotInicial(1),
    [orcamentos, slotAtivoId],
  );

  const atualizarSlotPorId = (slotId: number, updater: (slot: OrcamentoSlotState) => OrcamentoSlotState) => {
    setOrcamentos((atuais) =>
      atuais.map((slot) => (slot.slotId === slotId ? updater(slot) : slot)),
    );
  };

  const atualizarSlotAtivo = (updater: (slot: OrcamentoSlotState) => OrcamentoSlotState) => {
    atualizarSlotPorId(slotAtivoId, updater);
  };

  const fornecedorSelecionadoId = slotAtivo?.fornecedorId || '';
  const fornecedorSelecionadoNome = slotAtivo?.fornecedorNome || '';
  const observacoes = slotAtivo?.observacoes || '';
  const itens = slotAtivo?.itens || [];
  const pdfImportStage = slotAtivo?.pdfImportStage || 'inicial';
  const pdfImportMensagem = slotAtivo?.pdfImportMensagem || null;
  const pdfImportAvisos = slotAtivo?.pdfImportAvisos || [];
  const exibirPdfImportMensagem =
    Boolean(pdfImportMensagem) &&
    !String(pdfImportMensagem || '').trim().toLowerCase().startsWith('filtro por palavras-chave:');
  const linhasExtraidasPdf = slotAtivo?.linhasExtraidasPdf || [];
  const ultimoFiltroPalavrasChave = slotAtivo?.ultimoFiltroPalavrasChave || null;

  const setFornecedorSelecionadoId = (value: string) => {
    atualizarSlotAtivo((slot) => ({ ...slot, fornecedorId: value }));
  };
  const setFornecedorSelecionadoNome = (value: string) => {
    atualizarSlotAtivo((slot) => ({ ...slot, fornecedorNome: value }));
  };
  const setObservacoes = (value: string) => {
    atualizarSlotAtivo((slot) => ({ ...slot, observacoes: value }));
  };
  const setItens = (value: React.SetStateAction<CotacaoFinalItemPreco[]>) => {
    atualizarSlotAtivo((slot) => ({
      ...slot,
      itens: typeof value === 'function' ? (value as (prev: CotacaoFinalItemPreco[]) => CotacaoFinalItemPreco[])(slot.itens) : value,
    }));
  };
  const setPdfImportStage = (value: PdfImportStage) => {
    atualizarSlotAtivo((slot) => ({ ...slot, pdfImportStage: value }));
  };
  const setPdfImportMensagem = (value: string | null) => {
    atualizarSlotAtivo((slot) => ({ ...slot, pdfImportMensagem: value }));
  };
  const setPdfImportAvisos = (value: string[]) => {
    atualizarSlotAtivo((slot) => ({ ...slot, pdfImportAvisos: value }));
  };
  const setLinhasExtraidasPdf = (value: React.SetStateAction<LinhaTabelaEditavel[]>) => {
    atualizarSlotAtivo((slot) => ({
      ...slot,
      linhasExtraidasPdf:
        typeof value === 'function'
          ? (value as (prev: LinhaTabelaEditavel[]) => LinhaTabelaEditavel[])(slot.linhasExtraidasPdf)
          : value,
    }));
  };
  const setUltimoFiltroPalavrasChave = (value: React.SetStateAction<FiltroPorPalavraChaveResultado | null>) => {
    atualizarSlotAtivo((slot) => ({
      ...slot,
      ultimoFiltroPalavrasChave:
        typeof value === 'function'
          ? (value as (prev: FiltroPorPalavraChaveResultado | null) => FiltroPorPalavraChaveResultado | null)(slot.ultimoFiltroPalavrasChave)
          : value,
    }));
  };

  useEffect(() => {
    if (!cotacaoVinculadaId) return;
    if (!fornecedorSelecionadoId && fornecedoresDisponiveis.length === 1) {
      const unico = fornecedoresDisponiveis[0];
      setFornecedorSelecionadoId(unico.id);
      setFornecedorSelecionadoNome(String(unico.nome || ''));
    }
  }, [cotacaoVinculadaId, fornecedorSelecionadoId, fornecedoresDisponiveis]);

  useEffect(() => {
    if (!fornecedorSelecionadoId) {
      setFornecedorSelecionadoNome('');
      return;
    }
    const f = fornecedoresDisponiveis.find((x) => x.id === fornecedorSelecionadoId) || null;
    setFornecedorSelecionadoNome(String(f?.nome || ''));
  }, [fornecedorSelecionadoId, fornecedoresDisponiveis]);

  useEffect(() => {
    const match = cotacoesDisponiveis.find((c) => c.id === cotacaoVinculadaId) || null;
    setCotacaoVinculadaNome(match ? match.nome : '');
  }, [cotacaoVinculadaId, cotacoesDisponiveis]);

  useEffect(() => {
    if (!cotacaoVinculadaId) {
      setOrcamentos([criarOrcamentoSlotInicial(1)]);
      setSlotIdsDisponiveis([1]);
      setSlotAtivoId(1);
      return;
    }
    const salvasDaCotacao = listarCotacaoFinalPdfs().filter((item) => item.cotacaoPdfId === cotacaoVinculadaId);
    const idsComConteudo = salvasDaCotacao
      .map((item) => Number(item.origemPdfSlotId))
      .filter((id) => Number.isInteger(id) && id > 0);
    const proximosIdsDisponiveis = Array.from(new Set([1, ...idsComConteudo])).sort((a, b) => a - b);
    setOrcamentos(
      proximosIdsDisponiveis.map((slotId) => {
        const salva = salvasDaCotacao.find((item) => item.origemPdfSlotId === slotId) || null;
        return criarOrcamentoSlotDeCotacaoSalva(slotId, salva);
      }),
    );
    setSlotIdsDisponiveis(proximosIdsDisponiveis);
    setSlotAtivoId((atual) => (proximosIdsDisponiveis.includes(atual) ? atual : proximosIdsDisponiveis[0]));
  }, [cotacaoVinculadaId]);

  const cotacaoAtual = useMemo(
    () => cotacoesDisponiveis.find((c) => c.id === cotacaoVinculadaId) || null,
    [cotacoesDisponiveis, cotacaoVinculadaId],
  );

  const gruposDisponiveis = useMemo<string[]>(() => {
    if (!cotacaoAtual) return [];
    return Array.from(
      new Set(
        (cotacaoAtual.subgrupo?.grupos || [])
          .map((g) => String(g.nome || '').trim())
          .filter(Boolean),
      ),
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [cotacaoAtual]);

  const itensSelecionados = useMemo(() => itens.filter((i) => i.selecionado), [itens]);
  const itensOrdenadosPorNome = useMemo(
    () => (tabelaItensEmEdicao ? ordenarItensPelaOrdemCongelada(itens, ordemCongeladaItensIds) : ordenarItensPorNomeProduto(itens)),
    [itens, ordemCongeladaItensIds, tabelaItensEmEdicao],
  );
  const todosSelecionados = Boolean(itens.length) && itensSelecionados.length === itens.length;
  const valorTotalSelecionadoFormatado = useMemo(() => calcularValorTotalSelecionadoCotacaoFinal(itensSelecionados), [itensSelecionados]);
  const referenciasConferenciaCotacao = useMemo(() => montarReferenciasConferenciaCotacao(cotacaoAtual), [cotacaoAtual]);
  const conferenciaItensPedido = useMemo(
    () => montarConferenciaItensPedido(itens, referenciasConferenciaCotacao),
    [itens, referenciasConferenciaCotacao],
  );
  const itensSelecionadosComNomeSuspeito = useMemo(
    () =>
      itensSelecionados.filter((item) => {
        const match = encontrarReferenciaConferencia(item, referenciasConferenciaCotacao);
        const referenciaNome = String(match.referencia?.nome || item.grupo || '').trim();
        return nomeProdutoPareceContaminado(String(item.nomeProduto || ''), referenciaNome);
      }),
    [itensSelecionados, referenciasConferenciaCotacao],
  );
  const orcamentosDisponiveis = useMemo(
    () => slotIdsDisponiveis
      .map((slotId) => orcamentos.find((slot) => slot.slotId === slotId) || criarOrcamentoSlotInicial(slotId)),
    [orcamentos, slotIdsDisponiveis],
  );
  const totalSlotsPreenchidos = useMemo(
    () => orcamentosDisponiveis.filter((slot) => slotTemConteudo(slot)).length,
    [orcamentosDisponiveis],
  );
  const podeAdicionarNovoOrcamento = Boolean(cotacaoVinculadaId) && slotIdsDisponiveis.length < MAX_ORCAMENTO_SLOTS;

  const adicionarNovoOrcamento = () => {
    if (!cotacaoVinculadaId) {
      setErro('Selecione a cotação de referência antes de adicionar um novo orçamento.');
      return;
    }
    const proximoSlotId = (Math.max(0, ...slotIdsDisponiveis) || 0) + 1;
    if (proximoSlotId > MAX_ORCAMENTO_SLOTS) {
      setErro(`O limite de ${MAX_ORCAMENTO_SLOTS} orçamentos foi atingido.`);
      return;
    }
    setOrcamentos((atuais) => [
      ...atuais.filter((s) => s.slotId !== proximoSlotId),
      criarOrcamentoSlotInicial(proximoSlotId),
    ]);
    setSlotIdsDisponiveis((atuais) => [...atuais, proximoSlotId].sort((a, b) => a - b));
    setSlotAtivoId(proximoSlotId);
    setErro(null);
    setFeedback(`Orçamento ${proximoSlotId} adicionado.`);
  };

  const podeRemoverOrcamento = slotIdsDisponiveis.length > 1;

  const removerOrcamentoAtual = () => {
    if (!podeRemoverOrcamento) return;
    const slotRemoverId = slotAtivoId;
    const indexRemovido = orcamentos.findIndex((s) => s.slotId === slotRemoverId);

    const filtrados = orcamentos.filter((slot) => slot.slotId !== slotRemoverId);
    const renumerados = renumerarOrcamentoSlots(filtrados);
    const novosSlotIds = renumerados.map((s) => s.slotId);

    const novoIndexAtivo = Math.min(
      indexRemovido >= 0 ? indexRemovido : 0,
      renumerados.length - 1,
    );
    const novoSlotAtivoId = renumerados[novoIndexAtivo]?.slotId || 1;

    setOrcamentos(renumerados);
    setSlotIdsDisponiveis(novosSlotIds);
    setSlotAtivoId(novoSlotAtivoId);
    setErro(null);
    setFeedback(`Orçamento ${slotRemoverId} removido. Os orçamentos seguintes foram reordenados.`);
  };

  const linhasComparacaoOrcamentos = useMemo<ComparacaoGrupoLinha[]>(() => {
    if (orcamentosDisponiveis.length < 1) return [];
    const base = new Map<string, { grupoLabel: string; itemLabel: string; ordem: number }>();

    gruposDisponiveis.forEach((grupo, index) => {
      const chave = normalizarChaveComparacaoGrupo(grupo, grupo);
      if (!chave || base.has(chave)) return;
      base.set(chave, {
        grupoLabel: grupo,
        itemLabel: grupo,
        ordem: index,
      });
    });

    let ordemExtra = gruposDisponiveis.length;
    for (const slot of orcamentosDisponiveis) {
      for (const item of slot.itens) {
        const chave = normalizarChaveComparacaoGrupo(String(item.grupo || ''), String(item.nomeProduto || ''));
        if (!chave || base.has(chave)) continue;
        base.set(chave, {
          grupoLabel: String(item.grupo || item.nomeProduto || '').trim(),
          itemLabel: String(item.nomeProduto || item.grupo || '').trim(),
          ordem: ordemExtra,
        });
        ordemExtra += 1;
      }
    }

    return Array.from(base.entries())
      .sort((a, b) => {
        const ordemA = a[1].ordem;
        const ordemB = b[1].ordem;
        if (ordemA !== ordemB) return ordemA - ordemB;
        return a[1].grupoLabel.localeCompare(b[1].grupoLabel, 'pt-BR');
      })
      .map(([chave, meta]) => {
        const fornecedores: Array<{
          slotId: number;
          fornecedorNome: string;
          itemId: string | null;
          valorUnitario: string;
          valorTotal: string;
          unidadeConteudo: string;
          selecionado: boolean;
        }> = [];

        for (const slot of orcamentosDisponiveis) {
          const itensDoGrupo = slot.itens.filter((item) => {
            const chaveItem = normalizarChaveComparacaoGrupo(String(item.grupo || ''), String(item.nomeProduto || ''));
            return chaveItem === chave;
          });

          if (itensDoGrupo.length === 0) {
            fornecedores.push({
              slotId: slot.slotId,
              fornecedorNome: String(slot.fornecedorNome || slot.slotNome || `Fornecedor ${slot.slotId}`).trim(),
              itemId: null,
              valorUnitario: '',
              valorTotal: '',
              unidadeConteudo: '',
              selecionado: false,
            });
          } else {
            itensDoGrupo.forEach((item, idx) => {
              const fornecedorBase = String(slot.fornecedorNome || slot.slotNome || `Fornecedor ${slot.slotId}`).trim();
              const detalheMarca = item.fabricante ? `Marca: ${item.fabricante}` : '';
              const detalheNome = item.nomeProduto && item.nomeProduto !== meta.grupoLabel ? item.nomeProduto : '';
              const detalhe = [detalheMarca, detalheNome].filter(Boolean).join(' | ');

              const sufixo = (itensDoGrupo.length > 1 || orcamentosDisponiveis.length === 1) && detalhe
                ? ` (${detalhe})`
                : itensDoGrupo.length > 1
                  ? ` (Opção ${idx + 1})`
                  : '';

              fornecedores.push({
                slotId: slot.slotId,
                fornecedorNome: `${fornecedorBase}${sufixo}`,
                itemId: item.id,
                valorUnitario: String(item.valorUnitario || '').trim(),
                valorTotal: String(item.valorTotal || '').trim(),
                unidadeConteudo: String(item.unidadeConteudo || '').trim(),
                selecionado: Boolean(item.selecionado),
              });
            });
          }
        }

        return {
          chave,
          grupoLabel: meta.grupoLabel,
          itemLabel: meta.itemLabel,
          fornecedores,
        };
      })
      .filter((linha) => linha.fornecedores.some((fornecedor) => fornecedor.itemId));
  }, [gruposDisponiveis, orcamentosDisponiveis]);

  const linhasComparacaoFiltradas = useMemo(() => {
    const busca = normalizarTexto(comparacaoBusca);
    if (!busca) return linhasComparacaoOrcamentos;
    return linhasComparacaoOrcamentos.filter((linha) => {
      const alvo = normalizarTexto(`${linha.grupoLabel} ${linha.itemLabel}`);
      return alvo.includes(busca);
    });
  }, [comparacaoBusca, linhasComparacaoOrcamentos]);

  useEffect(() => {
    if (linhasComparacaoFiltradas.length === 0) {
      setComparacaoLinhaAtivaChave(null);
      return;
    }
    const chaveExiste = linhasComparacaoFiltradas.some((linha) => linha.chave === comparacaoLinhaAtivaChave);
    if (!chaveExiste) {
      setComparacaoLinhaAtivaChave(linhasComparacaoFiltradas[0].chave);
    }
  }, [comparacaoLinhaAtivaChave, linhasComparacaoFiltradas]);

  const comparacaoLinhaAtivaIndex = useMemo(
    () => linhasComparacaoFiltradas.findIndex((linha) => linha.chave === comparacaoLinhaAtivaChave),
    [comparacaoLinhaAtivaChave, linhasComparacaoFiltradas],
  );

  const comparacaoLinhaAtiva = useMemo(
    () => (comparacaoLinhaAtivaIndex >= 0 ? linhasComparacaoFiltradas[comparacaoLinhaAtivaIndex] : null),
    [comparacaoLinhaAtivaIndex, linhasComparacaoFiltradas],
  );

  const obterItensSelecionadosDoSlot = (slot: OrcamentoSlotState) => slot.itens.filter((item) => item.selecionado);

  const validarAntesDeSalvar = (slot: OrcamentoSlotState, modo: 'pdf' | 'finalizar' = 'finalizar'): string | null => {
    const itensSlot = Array.isArray(slot.itens) ? slot.itens : [];
    const itensSelecionadosSlot = obterItensSelecionadosDoSlot(slot);

    if (!slot.fornecedorId || !String(slot.fornecedorNome || '').trim()) {
      return modo === 'pdf'
        ? 'Selecione um fornecedor antes de baixar o PDF.'
        : `Selecione um fornecedor no ${slot.slotNome.toLowerCase()} antes de finalizar.`;
    }
    if (itensSlot.length === 0) {
      return modo === 'pdf'
        ? 'Adicione pelo menos um item antes de baixar o PDF.'
        : `Adicione pelo menos um item no ${slot.slotNome.toLowerCase()}.`;
    }
    if (itensSelecionadosSlot.length === 0) {
      return modo === 'pdf'
        ? 'Selecione pelo menos um item para baixar o PDF.'
        : `Selecione pelo menos um item no ${slot.slotNome.toLowerCase()} para finalizar.`;
    }
    const invalidos = itensSelecionadosSlot.filter((i) => !String(i.nomeProduto || '').trim());
    if (invalidos.length > 0) {
      return `Preencha o nome do produto em ${invalidos.length} item(ns) selecionado(s).`;
    }
    const nomesSuspeitos = itensSelecionadosSlot.filter((item) => {
      const match = encontrarReferenciaConferencia(item, referenciasConferenciaCotacao);
      const referenciaNome = String(match.referencia?.nome || item.grupo || '').trim();
      return nomeProdutoPareceContaminado(String(item.nomeProduto || ''), referenciaNome);
    });
    if (nomesSuspeitos.length > 0) {
      return `Revise o nome do produto em ${nomesSuspeitos.length} item(ns) selecionado(s). O sistema identificou nome próprio ou texto comercial indevido em Itens do pedido.`;
    }
    if (modo === 'pdf') {
      const itensSemQuantidade = itensSelecionadosSlot.filter((i) => !String(i.quantidade || '').trim());
      if (itensSemQuantidade.length > 0) {
        return `Preencha a Qtd em ${itensSemQuantidade.length} item(ns) selecionado(s) antes de baixar o PDF.`;
      }
      return null;
    }
    if (gruposDisponiveis.length > 0) {
      const gruposEsperados = new Map<string, string>();
      for (const g of gruposDisponiveis) {
        const nome = String(g || '').trim();
        const norm = normalizarTexto(nome);
        if (norm && !gruposEsperados.has(norm)) gruposEsperados.set(norm, nome);
      }
      const gruposNosItens = new Map<string, string>();
      for (const it of itensSelecionadosSlot) {
        const nome = String(it.grupo || '').trim();
        const norm = normalizarTexto(nome);
        if (norm && !gruposNosItens.has(norm)) gruposNosItens.set(norm, nome);
      }
      const extras: string[] = [];
      for (const [norm, original] of gruposNosItens) {
        if (!gruposEsperados.has(norm)) extras.push(original);
      }
      if (extras.length > 0) {
        const pecas: string[] = [];
        pecas.push(`Esperado ${gruposEsperados.size} grupo(s) de referência, encontrado ${gruposNosItens.size} grupo(s) nos itens.`);
        pecas.push(`Grupos extras (não existem na cotação): ${extras.join(', ')}.`);
        return `Inconsistência nos grupos da cotação. ${pecas.join(' ')} Ajuste os itens antes de finalizar.`;
      }
    }
    const conferenciaSlot = montarConferenciaItensPedido(itensSlot, referenciasConferenciaCotacao, {
      ignorarCobertura: modo === 'finalizar',
    });
    if (conferenciaSlot.bloqueiaFinalizacao) {
      return 'Os itens do pedido precisam ser revisados antes de finalizar.';
    }
    return null;
  };

  const normalizarItensDoSlot = (slot: OrcamentoSlotState) => {
    const agrupados = agruparPorProdutoReferenciaCotacao(slot.itens).itens;
    const dedup = deduplicarItensCotacaoFinal(agrupados);
    return {
      agrupados,
      dedup,
      itensSelecionadosDedup: dedup.itens.filter((item) => item.selecionado),
    };
  };

  const resumoFinalizacaoSlots = useMemo<FinalizacaoSlotResumo[]>(() =>
    orcamentosDisponiveis
      .filter((slot) => slotTemConteudo(slot))
      .map((slot) => {
        const itensSelecionadosSlot = obterItensSelecionadosDoSlot(slot);
        const motivo = validarAntesDeSalvar(slot, 'finalizar');
        return {
          slotId: slot.slotId,
          slotNome: slot.slotNome,
          fornecedorNome: String(slot.fornecedorNome || slot.slotNome || `Fornecedor ${slot.slotId}`),
          itensSelecionados: itensSelecionadosSlot.length,
          valorTotalSelecionado: calcularValorTotalSelecionadoCotacaoFinal(itensSelecionadosSlot),
          status: motivo ? 'pendente' : 'pronto',
          motivo,
        };
      }),
    [orcamentosDisponiveis, gruposDisponiveis, referenciasConferenciaCotacao],
  );

  const pedidosProntosParaFinalizar = useMemo(
    () => resumoFinalizacaoSlots.filter((slot) => slot.status === 'pronto'),
    [resumoFinalizacaoSlots],
  );

  const resumoComplementarFinalizacao = useMemo<ResumoComplementarCotacao>(() => {
    if (!cotacaoAtual?.subgrupo?.grupos?.length || referenciasConferenciaCotacao.length === 0) {
      return { referenciasFaltantes: [], gruposFaltantes: [] };
    }

    const itensSelecionadosPreparados = orcamentosDisponiveis
      .filter((slot) => slotTemConteudo(slot) && validarAntesDeSalvar(slot, 'finalizar') === null)
      .flatMap((slot) => normalizarItensDoSlot(slot).itensSelecionadosDedup);

    const referenciasFaltantes = obterReferenciasFaltantesNosItens(itensSelecionadosPreparados, referenciasConferenciaCotacao);
    if (referenciasFaltantes.length === 0) {
      return { referenciasFaltantes: [], gruposFaltantes: [] };
    }

    const referenciaIdsFaltantes = new Set(referenciasFaltantes.map((referencia) => referencia.id));
    const gruposFaltantes = (cotacaoAtual.subgrupo.grupos || []).filter((grupo) =>
      referenciaIdsFaltantes.has(String(grupo.id || grupo.nome || '').trim()),
    );

    return { referenciasFaltantes, gruposFaltantes };
  }, [cotacaoAtual, orcamentosDisponiveis, referenciasConferenciaCotacao]);

  const selecionarItemViaComparacao = (
    slotId: number,
    itemId: string | null,
    opcoes?: { chaveGrupo?: string; proximaChave?: string | null; manterModalAberto?: boolean },
  ) => {
    if (!itemId) return;
    setErro(null);
    setSlotAtivoId(slotId);
    // Alterna o estado de selecao do item clicado no slot do fornecedor,
    // sem desmarcar os outros fornecedores/itens do mesmo grupo
    setOrcamentos((atuais) =>
      atuais.map((slot) => ({
        ...slot,
        itens: slot.itens.map((item) => {
          if (slot.slotId === slotId && item.id === itemId) {
            return { ...item, selecionado: !item.selecionado };
          }
          return item;
        }),
      }))
    );
    if (opcoes?.manterModalAberto) {
      return;
    }
    window.setTimeout(() => {
      itensPedidoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const recalcularFiltroParaLinhas = (linhasBase: LinhaTabelaEditavel[]) => {
    if (!cotacaoVinculadaId) {
      return {
        resultadoFiltro: null as FiltroPorPalavraChaveResultado | null,
        mapaReferenciaPorLinha: new Map<string, ProdutoCotacaoReferencia>(),
      };
    }
    const resultadoFiltro = filtrarLinhasPdfPorCotacaoReferencia({
      cotacaoPdfId: cotacaoVinculadaId,
      linhas: linhasBase,
    });
    const mapaReferenciaPorLinha = new Map<string, ProdutoCotacaoReferencia>();
    if (resultadoFiltro.executado) {
      for (const linha of resultadoFiltro.linhasMantidas) {
        if (linha.correspondeProduto) mapaReferenciaPorLinha.set(linha.linhaId, linha.correspondeProduto);
      }
      for (const linha of resultadoFiltro.linhasDescartadas) {
        if (linha.correspondeProduto && !mapaReferenciaPorLinha.has(linha.linhaId)) {
          mapaReferenciaPorLinha.set(linha.linhaId, linha.correspondeProduto);
        }
      }
    }
    return { resultadoFiltro, mapaReferenciaPorLinha };
  };

  const adicionarItem = () => {
    setItens((current) => [...current, criarItemVazio()]);
  };

  const alterarCampoItem = (itemId: string, campo: keyof CotacaoFinalItemPreco, valor: string | boolean) => {
    setItens((current) =>
      current.map((item) => {
        if (item.id !== itemId) return item;
        const next = { ...item, [campo]: valor } as CotacaoFinalItemPreco;
        if (next.unidade === 'UN' && !next.unidadeConteudo) {
          next.unidadeConteudo = '1 UN';
        }
        if (campo === 'quantidade' || campo === 'valorUnitario' || campo === 'desconto') {
          next.valorTotal = recalcularValorTotal(
            campo === 'quantidade' ? String(valor) : next.quantidade,
            campo === 'valorUnitario' ? String(valor) : next.valorUnitario,
            campo === 'desconto' ? String(valor) : next.desconto,
            next.valorTotal,
          );
        }
        return next;
      }),
    );
  };

  const aplicarGrupoEmLote = (somenteSelecionados: boolean, grupoNovo: string) => {
    const grupoLimpo = String(grupoNovo || '').trim();
    setItens((current) =>
      current.map((item) => {
        if (somenteSelecionados && !item.selecionado) return item;
        return { ...item, grupo: grupoLimpo };
      }),
    );
    const total = somenteSelecionados ? itensSelecionados.length : itens.length;
    setFeedback(
      grupoLimpo
        ? `Grupo "${grupoLimpo}" aplicado em ${total} item(ns).`
        : `Grupos limpos em ${total} item(ns).`,
    );
  };

  const solicitarRemocaoItem = (itemId: string) => {
    setItemPendenteRemocao(itemId);
  };

  const confirmarRemocaoItem = () => {
    if (!itemPendenteRemocao) return;
    const item = itens.find((i) => i.id === itemPendenteRemocao) || null;
    setItens((current) => current.filter((i) => i.id !== itemPendenteRemocao));
    setItemPendenteRemocao(null);
    setErro(null);
    setFeedback(
      item && item.nomeProduto.trim()
        ? `Produto "${item.nomeProduto.trim()}" foi removido.`
        : 'Item removido.',
    );
  };

  const alterarSelecaoTodos = (selecionado: boolean) => {
    setItens((current) => current.map((item) => ({ ...item, selecionado })));
  };

  const handleGerarPdf = async () => {
    setErro(null);
    const { agrupados, dedup, itensSelecionadosDedup } = normalizarItensDoSlot(slotAtivo);
    if (dedup.duplicatasRemovidas > 0 || agrupados.length !== itens.length) setItens(dedup.itens);
    const slotNormalizado = { ...slotAtivo, itens: dedup.itens };
    const falha = validarAntesDeSalvar(slotNormalizado, 'pdf');
    if (falha) {
      setErro(falha);
      return;
    }
    if (itensSelecionadosDedup.length === 0) {
      setErro('Selecione pelo menos um item para baixar o PDF.');
      return;
    }
    try {
      setGerandoPdf(true);
      const titulo = `Pedido - ${fornecedorSelecionadoNome.trim()}`;
      await gerarPdfCotacaoFinalSelecionada({
        titulo,
        fornecedorNome: fornecedorSelecionadoNome.trim(),
        preVisualizacaoNome: cotacaoVinculadaNome || 'Cotação manual',
        itens: itensSelecionadosDedup,
        download: true,
      });
      const sufixo = dedup.duplicatasRemovidas > 0 ? ` (${dedup.duplicatasRemovidas} cópia(s) idêntica(s) removida(s)).` : '.';
      setFeedback(`PDF do pedido gerado e iniciado o download${sufixo}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar o PDF do pedido.');
    } finally {
      setGerandoPdf(false);
    }
  };

  const salvarSlotFinal = async (slotEmUso: OrcamentoSlotState) => {
    atualizarSlotPorId(slotEmUso.slotId, (slot) => ({ ...slot, pdfSalvo: null }));
    const { agrupados, dedup, itensSelecionadosDedup } = normalizarItensDoSlot(slotEmUso);
    if (dedup.duplicatasRemovidas > 0 || agrupados.length !== slotEmUso.itens.length) {
      atualizarSlotPorId(slotEmUso.slotId, (slot) => ({ ...slot, itens: dedup.itens }));
    }
    const slotNormalizado = { ...slotEmUso, itens: dedup.itens };
    const falha = validarAntesDeSalvar(slotNormalizado, 'finalizar');
    if (falha) {
      throw new Error(`${slotEmUso.slotNome}: ${falha}`);
    }

    let pdfCompiladoNome = '';
    let pdfCompiladoDataUrl = '';
    let pdfCompiladoTamanho = 0;
    try {
      const gerado = await gerarPdfCotacaoFinalSelecionada({
        titulo: `Pedido - ${String(slotNormalizado.fornecedorNome || '').trim()}`,
        fornecedorNome: String(slotNormalizado.fornecedorNome || '').trim(),
        preVisualizacaoNome: cotacaoVinculadaNome || 'Cotação manual',
        itens: itensSelecionadosDedup,
        download: false,
      });
      pdfCompiladoNome = gerado.fileName;
      pdfCompiladoDataUrl = gerado.pdfDataUrl;
      pdfCompiladoTamanho = gerado.pdfTamanhoBytes;
    } catch {
      // PDF gerado falhou mas salvamento pode continuar
    }

    const valorTotalSelecionado = calcularValorTotalSelecionadoCotacaoFinal(itensSelecionadosDedup);
    const payload: Omit<CotacaoFinalPdfItem, 'id' | 'createdAt' | 'updatedAt'> = {
      nome: `Pedido ${String(slotNormalizado.fornecedorNome || '').trim()} — ${new Date().toLocaleString('pt-BR')}`,
      fornecedorId: slotNormalizado.fornecedorId,
      fornecedorNome: String(slotNormalizado.fornecedorNome || '').trim(),
      cotacaoPdfId: cotacaoVinculadaId,
      cotacaoPdfNome: cotacaoVinculadaNome,
      origemPdfSlotId: slotEmUso.slotId,
      origemPdfSlotNome: slotEmUso.slotNome,
      itensCotados: dedup.itens,
      itensSelecionados: itensSelecionadosDedup,
      observacoes: String(slotNormalizado.observacoes || '').trim(),
      status: 'finalizada',
      valorTotalSelecionado,
      pdfNomeArquivo: pdfCompiladoNome,
      pdfDataUrl: pdfCompiladoDataUrl,
      pdfTamanhoBytes: pdfCompiladoTamanho,
      pdfCompiladoNomeArquivo: pdfCompiladoNome,
      pdfCompiladoDataUrl,
      pdfCompiladoTamanhoBytes: pdfCompiladoTamanho,
    };

    const { saved, created } = salvarOuAtualizarCotacaoFinalPdf(payload);
    atualizarSlotPorId(slotEmUso.slotId, (slot) => ({ ...slot, itens: dedup.itens, pdfSalvo: saved }));
    try {
      criarOuAtualizarPedidoRecebimentoPendente(saved);
    } catch {
      // ignore: salvamento do pedido pendente é secundário
    }
    if (cotacaoVinculadaId) {
      try {
        vincularCotacaoFinalNaBiblioteca(cotacaoVinculadaId, {
          finalPdfId: saved.id,
          nome: saved.nome,
          pdfNomeArquivo: saved.pdfNomeArquivo || saved.pdfCompiladoNomeArquivo || '',
          pdfDataUrl: saved.pdfDataUrl || saved.pdfCompiladoDataUrl || '',
          createdAt: saved.createdAt,
          valorTotal: saved.valorTotalSelecionado,
          status: 'finalizada',
        });
      } catch {
        // vínculo da biblioteca é complementar ao salvamento do pedido
      }
    }
    return { saved, created, deduplicadas: dedup.duplicatasRemovidas, valorTotalSelecionado };
  };

  const finalizarSlots = async (slotsParaFinalizar: OrcamentoSlotState[]) => {
    setErro(null);
    if (slotsParaFinalizar.length === 0) {
      setErro('Nenhum pedido está pronto para finalizar.');
      return;
    }
    try {
      setSalvando(true);
      const idsFinalizados = new Set(slotsParaFinalizar.map((s) => s.slotId));
      const slotsRestantesComConteudo = orcamentosDisponiveis.filter(
        (s) => !idsFinalizados.has(s.slotId) && slotTemConteudo(s),
      );

      let cotacaoComplementarCriada: { nome: string; numero: string; grupos: number } | null = null;
      if (slotsRestantesComConteudo.length === 0 && resumoComplementarFinalizacao.gruposFaltantes.length > 0) {
        const nomeBase = String(cotacaoAtual?.nome || cotacaoVinculadaNome || 'Cotação').trim() || 'Cotação';
        const subgrupoComplementar: CotacaoSubgrupo = {
          id: `cotacao-complementar-${crypto.randomUUID()}`,
          nome: `Complementar - ${nomeBase}`,
          grupos: resumoComplementarFinalizacao.gruposFaltantes,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        const [novaCotacao] = await cadastrarCotacaoPdfBiblioteca([subgrupoComplementar]);
        setCotacoesDisponiveis(listarCotacoesEmPreVisualizacao());
        cotacaoComplementarCriada = novaCotacao
          ? {
              nome: String(novaCotacao.nome || subgrupoComplementar.nome),
              numero: String(novaCotacao.config?.numeroCotacao || '').trim(),
              grupos: resumoComplementarFinalizacao.gruposFaltantes.length,
            }
          : {
              nome: subgrupoComplementar.nome,
              numero: '',
              grupos: resumoComplementarFinalizacao.gruposFaltantes.length,
            };
      }

      let totalDeduplicadas = 0;
      for (const slot of slotsParaFinalizar) {
        const resultado = await salvarSlotFinal(slot);
        totalDeduplicadas += resultado.deduplicadas;
      }

      const novosSlotIds = slotIdsDisponiveis.filter((id) => !idsFinalizados.has(id));

      if (novosSlotIds.length === 0) {
        setOrcamentos([criarOrcamentoSlotInicial(1)]);
        setSlotIdsDisponiveis([1]);
        setSlotAtivoId(1);
      } else {
        const filtrados = orcamentos.filter((s) => !idsFinalizados.has(s.slotId));
        const renumerados = renumerarOrcamentoSlots(filtrados);
        const novosIds = renumerados.map((s) => s.slotId);
        setOrcamentos(renumerados);
        setSlotIdsDisponiveis(novosIds);
        setSlotAtivoId(novosIds[0]);
      }

      setFinalizacaoModalAberto(false);

      const mensagemComplementar = cotacaoComplementarCriada
        ? `Cotação complementar criada${cotacaoComplementarCriada.numero ? ` (${cotacaoComplementarCriada.numero})` : ''} com ${cotacaoComplementarCriada.grupos} item(ns)/grupo(s) faltante(s).`
        : '';
      const mensagemSucesso = `${slotsParaFinalizar.length} pedido(s) finalizado(s) e enviado(s) para Estoque Central.${
        mensagemComplementar ? ` ${mensagemComplementar}` : ''
      }${totalDeduplicadas > 0 ? ` ${totalDeduplicadas} cópia(s) idêntica(s) foram removidas no processo.` : ''}`;

      if (slotsRestantesComConteudo.length === 0) {
        navigate('/cotacao/grupos', {
          state: {
            pedidosFinalizados: slotsParaFinalizar.length,
            enviadosParaInspecao: true,
            destinoInspecao: '/estoque-central',
            mensagemFluxo: mensagemComplementar,
          },
        });
        setFeedback(mensagemSucesso);
      } else {
        setFeedback(
          `${mensagemSucesso} Você ainda possui ${slotsRestantesComConteudo.length} orçamento(s) pendente(s) nesta tela.`,
        );
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível finalizar os pedidos.');
    } finally {
      setSalvando(false);
    }
  };

  const handleFinalizarTodosPedidos = () => {
    const slotsParaFinalizar = orcamentosDisponiveis.filter((slot) => {
      if (!slotTemConteudo(slot)) return false;
      return validarAntesDeSalvar(slot, 'finalizar') === null;
    });
    return finalizarSlots(slotsParaFinalizar);
  };

  const handleFinalizarSlotEspecifico = (slotId: number) => {
    const slot = orcamentosDisponiveis.find((s) => s.slotId === slotId);
    if (!slot) return;
    return finalizarSlots([slot]);
  };

  const resetarFormulario = () => {
    const slotId = slotAtivoId;
    const slotNome = slotAtivo?.slotNome || `Orçamento ${slotId}`;
    atualizarSlotPorId(slotId, () => criarOrcamentoSlotInicial(slotId));
    setErro(null);
    setFeedback(`${slotNome} limpo com sucesso.`);
    if (arquivoInputRef.current) arquivoInputRef.current.value = '';
  };

  const solicitarSelecaoArquivoPdf = () => {
    setErro(null);
    setPdfImportMensagem(null);
    setPdfImportAvisos([]);
    if (!arquivoInputRef.current) return;
    arquivoInputRef.current.click();
  };

  const handleArquivoPdfSelecionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = e.target.files;
    if (!arquivos || arquivos.length === 0) return;
    const arquivo = arquivos[0];
    const slotProcessamentoId = slotAtivoId;
    const slotProcessamentoNome = slotAtivo?.slotNome || `Orçamento ${slotProcessamentoId}`;
    const setStageSlot = (value: PdfImportStage) => {
      atualizarSlotPorId(slotProcessamentoId, (slot) => ({ ...slot, pdfImportStage: value }));
    };
    const setMensagemSlot = (value: string | null) => {
      atualizarSlotPorId(slotProcessamentoId, (slot) => ({ ...slot, pdfImportMensagem: value }));
    };
    const setAvisosSlot = (value: string[]) => {
      atualizarSlotPorId(slotProcessamentoId, (slot) => ({ ...slot, pdfImportAvisos: value }));
    };
    const setLinhasSlot = (value: LinhaTabelaEditavel[]) => {
      atualizarSlotPorId(slotProcessamentoId, (slot) => ({ ...slot, linhasExtraidasPdf: value }));
    };
    const setFiltroSlot = (value: FiltroPorPalavraChaveResultado | null) => {
      atualizarSlotPorId(slotProcessamentoId, (slot) => ({ ...slot, ultimoFiltroPalavrasChave: value }));
    };
    const atualizarItensSlot = (updater: (atuais: CotacaoFinalItemPreco[]) => CotacaoFinalItemPreco[]) => {
      atualizarSlotPorId(slotProcessamentoId, (slot) => ({ ...slot, itens: updater(slot.itens) }));
    };
    try {
      setErro(null);
      setMensagemSlot(null);
      setAvisosSlot([]);
      setLinhasSlot([]);
      setFiltroSlot(null);
      setStageSlot('abrindo_pdf');
      setMensagemSlot(`Abrindo "${arquivo.name}" em ${slotProcessamentoNome}...`);
      const resultado = await importarLinhasEditaveisDoPdfArquivo(arquivo);
      setAvisosSlot(Array.isArray(resultado.avisos) ? [...resultado.avisos] : []);
      setStageSlot(resultado.stage);
      if (resultado.necessitaDeOCR) {
        setMensagemSlot(resultado.mensagem);
        setErro(resultado.mensagem);
        return;
      }
      if (resultado.linhas.length === 0) {
        setMensagemSlot(resultado.mensagem);
        setErro(resultado.mensagem);
        return;
      }

      const temCotacaoVinculada = Boolean(String(cotacaoVinculadaId || '').trim());
      const linhasComConteudo = resultado.linhas.filter((l) => String(l.texto || '').trim().length > 0);
      let linhasParaParsear: typeof linhasComConteudo = linhasComConteudo;
      let linhasMostradas: LinhaTabelaEditavel[] = resultado.linhas;
      let mensagemFiltro: string | null = null;
      let resultadoFiltro: FiltroPorPalavraChaveResultado | null = null;

      if (temCotacaoVinculada) {
        setMensagemSlot(
          `Comparando ${linhasComConteudo.length} linha(s) com os produtos da cotação "${cotacaoVinculadaNome || cotacaoVinculadaId}"...`,
        );
        resultadoFiltro = filtrarLinhasPdfPorCotacaoReferencia({
          cotacaoPdfId: cotacaoVinculadaId,
          linhas: resultado.linhas,
        });
        setFiltroSlot(resultadoFiltro);
        if (!resultadoFiltro.executado && resultadoFiltro.necessitaVincularCotacao) {
          mensagemFiltro = resultadoFiltro.mensagem;
        } else if (!resultadoFiltro.executado) {
          mensagemFiltro = resultadoFiltro.mensagem;
        } else {
          // Todas as linhas continuam visíveis na referência do PDF, mas só
          // entram automaticamente no pedido as linhas reconhecidas na cotação.
          const idsImportaveis = new Set(resultadoFiltro.linhasMantidas.map((r) => r.linhaId));
          linhasParaParsear = linhasComConteudo.filter((l) => idsImportaveis.has(l.id));
          linhasMostradas = resultado.linhas;
          mensagemFiltro = resultadoFiltro.mensagem;
        }
      }

      const mapaReferenciaPorLinha = new Map<string, ProdutoCotacaoReferencia>();
      if (resultadoFiltro?.executado) {
        for (const r of resultadoFiltro.linhasMantidas) {
          if (r.correspondeProduto) {
            mapaReferenciaPorLinha.set(r.linhaId, r.correspondeProduto);
          }
        }
      }

      const slotAtual = orcamentos.find((s) => s.slotId === slotProcessamentoId);
      const fornecedorDoSlot =
        fornecedoresDisponiveis.find(
          (f) =>
            (slotAtual?.fornecedorId && f.id === slotAtual.fornecedorId) ||
            (Boolean(f.nome) && Boolean(slotAtual?.fornecedorNome) && f.nome.toLowerCase() === slotAtual.fornecedorNome.toLowerCase()),
        ) || null;
      const layoutFornecedor = fornecedorDoSlot?.layoutPdfConfig || null;

      const parseadosDireto = linhasParaParsear.map((linha) => ({
        linha,
        item: parsearLinhaEditavelParaItem(
          linha,
          mapaReferenciaPorLinha.get(linha.id) || null,
          layoutFornecedor,
        ),
      }));

      const agrupamento = agruparPorProdutoReferenciaCotacao(
        parseadosDireto.map((p) => p.item),
        mapaReferenciaPorLinha,
        parseadosDireto.map((p) => p.linha),
      );
      
      let itensParseados = agrupamento.itens;

      // #region debug-point C:import-parse
      reportarDebugCotacao('C', 'CotacaoFinal.tsx:handleArquivoPdfSelecionado:parse', 'Linhas parseadas do PDF antes do agrupamento', {
        arquivo: arquivo.name,
        linhasExtraidas: resultado.linhas.length,
        linhasComConteudo: linhasComConteudo.length,
        linhasParaParsear: linhasParaParsear.length,
        linhasMantidas: resultadoFiltro?.linhasMantidas.length ?? null,
        linhasDescartadas: resultadoFiltro?.linhasDescartadas.length ?? null,
        parseados: parseadosDireto.slice(0, 10).map((p) => ({
          linhaId: p.linha.id,
          texto: String(p.linha.texto || '').slice(0, 220),
          referencia: mapaReferenciaPorLinha.get(p.linha.id)
            ? {
                id: String(mapaReferenciaPorLinha.get(p.linha.id)?.id || ''),
                codigo: String(mapaReferenciaPorLinha.get(p.linha.id)?.codigo || ''),
                nomeProduto: String(mapaReferenciaPorLinha.get(p.linha.id)?.nomeProduto || ''),
                grupo: String(mapaReferenciaPorLinha.get(p.linha.id)?.grupo || ''),
              }
            : null,
          item: resumirItemDebug(p.item),
        })),
      });
      // #endregion
      // #endregion

      const usarLeituraIa = true;
      if (usarLeituraIa) {
        setMensagemSlot(`Iniciando leitura avançada com Inteligência Artificial de Apoio (pode demorar alguns segundos)...`);
        const textoCompleto = linhasParaParsear.map((l) => l.texto).join('\n');
        const iaResultado = await extrairFabricanteEQtdUnitComIA(itensParseados, textoCompleto);
        
        if (iaResultado.sucesso && iaResultado.itens.length > 0) {
          // Cruza os dados da IA (fabricante e unidadeConteudo) com os itens do parseador do sistema x/y
          itensParseados = itensParseados.map((item) => {
            const matchIa = iaResultado.itens.find(
              (iaItem) => 
                String(iaItem.nomeProdutoOriginal).trim().toLowerCase() === String(item.nomeProduto).trim().toLowerCase()
            );
            if (matchIa) {
              return {
                ...item,
                fabricante: matchIa.fabricante || item.fabricante,
                unidadeConteudo: matchIa.unidadeConteudo || item.unidadeConteudo,
                origemExtracao: 'ia_apoio',
              };
            }
            return item;
          });

          if (mensagemFiltro) {
            setMensagemSlot(`${iaResultado.mensagem} ${mensagemFiltro}`);
          } else {
            setMensagemSlot(iaResultado.mensagem);
          }
        } else {
          // Se a IA falhar ou não estiver configurada (ex. rodando fora da vercel), apenas avisa e segue com o x/y normal
          const avisoMsg = iaResultado.mensagem || "Não foi possível usar a IA de apoio.";
          if (mensagemFiltro) {
            setMensagemSlot(`${avisoMsg} ${mensagemFiltro}`);
          } else {
            setMensagemSlot(avisoMsg);
          }
        }
      }
      // Produtos sem preços não entram na tabela de Itens do pedido
      itensParseados = itensParseados.filter((item) => {
        const precoUnit = parseNumeroBrasileiro(item.valorUnitario);
        const precoTotal = parseNumeroBrasileiro(item.valorTotal);
        return (precoUnit !== null && precoUnit > 0) || (precoTotal !== null && precoTotal > 0);
      });

      setLinhasSlot(linhasMostradas);

      if (itensParseados.length === 0) {
        setMensagemSlot(
          mensagemFiltro ||
            'As linhas do PDF foram extraídas, mas nenhuma linha reconhecida da cotação gerou item automático. Revise as linhas abaixo.',
        );
        if (mensagemFiltro) setFeedback(mensagemFiltro);
        else setFeedback(resultado.mensagem);
        return;
      }
      let deduplicacao: DeduplicacaoResultado = { itens: [], duplicatasRemovidas: 0 };
      const integridadeQtd = null;
      atualizarItensSlot((atuais) => {
        const existentes = Array.isArray(atuais) ? atuais : [];
        const concatenados = [...existentes, ...itensParseados];
        deduplicacao = deduplicarItensCotacaoFinal(concatenados);
        // #region debug-point A:import-set-itens
        reportarDebugCotacao('A', 'CotacaoFinal.tsx:handleArquivoPdfSelecionado:setItens', 'Resultado do merge inicial de itens importados', {
          existentes: existentes.length,
          importados: itensParseados.length,
          concatenados: concatenados.length,
          aposDedup: deduplicacao.itens.length,
          duplicatasRemovidas: deduplicacao.duplicatasRemovidas,
          itensImportados: itensParseados.slice(0, 10).map((it) => resumirItemDebug(it)),
          itensFinais: deduplicacao.itens.slice(0, 10).map((it) => resumirItemDebug(it)),
        });
        // #endregion
        return deduplicacao.itens;
      });
      const parseadosComCampo = itensParseados.filter(
        (i) =>
          String(i.nomeProduto || '').trim().length > 0 &&
          (i.quantidade !== '' || i.valorUnitario !== '' || i.valorTotal !== '' || i.codigo !== ''),
      ).length;
      const linhasExtrasForaDaCotacao = Math.max(0, linhasComConteudo.length - linhasParaParsear.length);
      const prefixoFiltro =
        resultadoFiltro?.executado && resultadoFiltro.linhaAnalisadas > 0
          ? `${linhasParaParsear.length} linha(s) reconhecida(s) na cotação foram adicionadas ao pedido. ${linhasExtrasForaDaCotacao > 0 ? `${linhasExtrasForaDaCotacao} linha(s) não entraram automaticamente no pedido. ` : ''}${agrupamento.mensagem} `
          : '';
      const sufixoDedup =
        deduplicacao.duplicatasRemovidas > 0
          ? ` (${deduplicacao.duplicatasRemovidas} cópia(s) idêntica(s) removida(s)).`
          : '.';
      const sufixoIntegridade = '';
      setFeedback(
        parseadosComCampo === itensParseados.length
          ? `${slotProcessamentoNome}: ${prefixoFiltro}${itensParseados.length} item(ns) importado(s) automaticamente de "${arquivo.name}"${sufixoDedup}${sufixoIntegridade}`
          : `${slotProcessamentoNome}: ${prefixoFiltro}${itensParseados.length} item(ns) importado(s). ${itensParseados.length - parseadosComCampo} item(ns) precisam de complemento manual${sufixoDedup}${sufixoIntegridade}`,
      );
      if (mensagemFiltro && resultadoFiltro?.executado) {
        setMensagemSlot(mensagemFiltro);
      } else {
        setMensagemSlot(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível extrair linhas do PDF.';
      setStageSlot('erro');
      setMensagemSlot(msg);
      setErro(msg);
    } finally {
      if (arquivoInputRef.current) arquivoInputRef.current.value = '';
    }
  };

  const reimportarIncluindoDescartados = () => {
    if (!ultimoFiltroPalavrasChave) return;
    const linhasAtuais = linhasExtraidasPdf.filter((l) => String(l.texto || '').trim().length > 0);
    const { resultadoFiltro: filtroAtual, mapaReferenciaPorLinha: mapaReimport } = recalcularFiltroParaLinhas(linhasAtuais);
    if (filtroAtual) setUltimoFiltroPalavrasChave(filtroAtual);
    const idsDescartados = new Set((filtroAtual?.linhasDescartadas || ultimoFiltroPalavrasChave.linhasDescartadas).map((r) => r.linhaId));
    const linhas = linhasExtraidasPdf.filter((l) => idsDescartados.has(l.id));
    if (linhas.length === 0) {
      setErro('Nenhuma linha descartada para reimportar.');
      return;
    }
    const itensCrus = linhas.map((l) => parsearLinhaEditavelParaItem(l, mapaReimport.get(l.id) || null));
    const agrupamento = agruparPorProdutoReferenciaCotacao(itensCrus, mapaReimport, linhas);
    const novosItens = agrupamento.itens.filter((item) => {
      const precoUnit = parseNumeroBrasileiro(item.valorUnitario);
      const precoTotal = parseNumeroBrasileiro(item.valorTotal);
      return (precoUnit !== null && precoUnit > 0) || (precoTotal !== null && precoTotal > 0);
    });
    let deduplicacao: DeduplicacaoResultado = { itens: [], duplicatasRemovidas: 0 };
    setItens((atuais) => {
      const existentes = Array.isArray(atuais) ? atuais : [];
      const combinados = [...existentes, ...novosItens];
      const agrupadosJuntos = agruparPorProdutoReferenciaCotacao(combinados).itens;
      deduplicacao = deduplicarItensCotacaoFinal(agrupadosJuntos);
      // #region debug-point A:reimport-set-itens
      reportarDebugCotacao('A', 'CotacaoFinal.tsx:reimportarIncluindoDescartados:setItens', 'Resultado do merge de linhas descartadas reimportadas', {
        existentes: existentes.length,
        novosItens: novosItens.length,
        combinados: combinados.length,
        agrupadosJuntos: agrupadosJuntos.length,
        aposDedup: deduplicacao.itens.length,
        duplicatasRemovidas: deduplicacao.duplicatasRemovidas,
        itensNovos: novosItens.slice(0, 10).map((it) => resumirItemDebug(it)),
      });
      // #endregion
      return deduplicacao.itens;
    });
    const sufixoAgrup = agrupamento.mensagem ? ` ${agrupamento.mensagem}` : '';
    const sufixoDedup =
      deduplicacao.duplicatasRemovidas > 0
        ? ` (${deduplicacao.duplicatasRemovidas} cópia(s) idêntica(s) removida(s)).`
        : '.';
    setFeedback(`${novosItens.length} linha(s) descartada(s) foram adicionadas manualmente ao pedido${sufixoAgrup}${sufixoDedup}`);
    setUltimoFiltroPalavrasChave((anterior) => {
      if (!anterior) return anterior;
      return {
        ...anterior,
        mensagem: `Itens descartados reimportados: ${novosItens.length}. Filtro original permaneceu: ${anterior.linhasMantidas.length}/${anterior.linhaAnalisadas} linhas relevantes.${sufixoAgrup}`,
      };
    });
  };

  const alterarConteudoLinhaExtraida = (idLinha: string, novoTexto: string) => {
    setLinhasExtraidasPdf((atuais) =>
      atuais.map((linha) => (linha.id === idLinha ? { ...linha, texto: novoTexto } : linha)),
    );
  };

  const removerLinhaExtraida = (idLinha: string) => {
    setLinhasExtraidasPdf((atuais) => atuais.filter((linha) => linha.id !== idLinha));
  };

  const adicionarLinhaExtraidaVazia = () => {
    const nova: LinhaTabelaEditavel = {
      id: String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `nova-linha-${Date.now()}-${Math.random()}`),
      pagina: 0,
      texto: '',
    };
    setLinhasExtraidasPdf((atuais) => [...atuais, nova]);
  };

  const limparTabelaLinhasExtraidas = () => {
    setLinhasExtraidasPdf([]);
    setPdfImportStage('inicial');
    setPdfImportMensagem(null);
  };

  const confirmarLinhasComoItensDoPedido = () => {
    const linhasValidas = linhasExtraidasPdf.filter((l) => String(l.texto || '').trim().length > 0);
    if (linhasValidas.length === 0) {
      setErro('Nenhuma linha válida para confirmar. Edite ou adicione linhas com conteúdo antes de continuar.');
      return;
    }
    const { resultadoFiltro: filtroAtual, mapaReferenciaPorLinha: mapaConfirm } = recalcularFiltroParaLinhas(linhasValidas);
    if (filtroAtual) setUltimoFiltroPalavrasChave(filtroAtual);
    const idsImportaveis = new Set((filtroAtual?.linhasMantidas || []).map((linha) => linha.linhaId));
    const linhasImportaveis =
      cotacaoVinculadaId && filtroAtual?.executado
        ? linhasValidas.filter((linha) => idsImportaveis.has(linha.id))
        : linhasValidas;
    if (linhasImportaveis.length === 0) {
      setErro('Nenhuma linha reconhecida da cotação está pronta para entrar em Itens do pedido. Revise as linhas do PDF.');
      return;
    }
    const itensCrus: CotacaoFinalItemPreco[] = linhasImportaveis.map((linha) =>
      parsearLinhaEditavelParaItem(linha, mapaConfirm.get(linha.id) || null),
    );
    const agrupamento = agruparPorProdutoReferenciaCotacao(itensCrus, mapaConfirm, linhasImportaveis);
    const novosItens = agrupamento.itens.filter((item) => {
      const precoUnit = parseNumeroBrasileiro(item.valorUnitario);
      const precoTotal = parseNumeroBrasileiro(item.valorTotal);
      return (precoUnit !== null && precoUnit > 0) || (precoTotal !== null && precoTotal > 0);
    });
    const parseadosComSucesso = novosItens.filter(
      (i) =>
        String(i.nomeProduto || '').trim().length > 0 &&
        (i.quantidade !== '' || i.valorUnitario !== '' || i.valorTotal !== '' || i.codigo !== ''),
    ).length;
    let deduplicacao: DeduplicacaoResultado = { itens: [], duplicatasRemovidas: 0 };
    setItens((atuais) => {
      const existentes = Array.isArray(atuais) ? atuais : [];
      const combinados = [...existentes, ...novosItens];
      const agrupadosJuntos = agruparPorProdutoReferenciaCotacao(combinados).itens;
      deduplicacao = deduplicarItensCotacaoFinal(agrupadosJuntos);
      // #region debug-point A:confirmar-set-itens
      reportarDebugCotacao('A', 'CotacaoFinal.tsx:confirmarLinhasComoItensDoPedido:setItens', 'Resultado do merge ao confirmar linhas como itens', {
        existentes: existentes.length,
        novosItens: novosItens.length,
        combinados: combinados.length,
        agrupadosJuntos: agrupadosJuntos.length,
        aposDedup: deduplicacao.itens.length,
        duplicatasRemovidas: deduplicacao.duplicatasRemovidas,
        itensNovos: novosItens.slice(0, 10).map((it) => resumirItemDebug(it)),
      });
      // #endregion
      return deduplicacao.itens;
    });
    const sufixoAgrup = agrupamento.mensagem ? ` ${agrupamento.mensagem}` : '';
    const sufixoDedup =
      deduplicacao.duplicatasRemovidas > 0
        ? ` (${deduplicacao.duplicatasRemovidas} cópia(s) idêntica(s) removida(s)).`
        : '.';
    setFeedback(
      novosItens.length === parseadosComSucesso
        ? `${novosItens.length} linha(s) reconhecida(s) da cotação foram convertida(s) para itens do pedido.${sufixoAgrup} Revise os valores e complete campos em branco se precisar${sufixoDedup}`
        : `${novosItens.length} linha(s) reconhecida(s) foram convertida(s).${sufixoAgrup} ${novosItens.length - parseadosComSucesso} linha(s) não tiveram todos os campos identificados — complete manualmente${sufixoDedup}`,
    );
    const idsProcessados = new Set(linhasImportaveis.map((linha) => linha.id));
    const linhasRestantes = linhasExtraidasPdf.filter((linha) => !idsProcessados.has(linha.id));
    if (linhasRestantes.length === 0) {
      limparTabelaLinhasExtraidas();
      return;
    }
    setLinhasExtraidasPdf(linhasRestantes);
  };

  const itemPendenteRemocaoObj = itemPendenteRemocao ? itens.find((i) => i.id === itemPendenteRemocao) || null : null;

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/app')}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Voltar
            </button>
            <div className="h-4 w-px bg-[#E5E8F0]" />
            <div>
              <h1 className="text-gray-900 text-lg font-semibold">Pedidos</h1>
              <p className="text-sm text-gray-500 mt-1">Monte e finalize os pedidos da cotação.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFinalizacaoModalAberto(true)}
            disabled={orcamentosDisponiveis.filter((slot) => slotTemConteudo(slot)).length === 0 || salvando}
            className="inline-flex items-center justify-center rounded-xl bg-[#3558C8] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#2848AF] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {salvando ? 'Finalizando...' : 'Finalizar Pedido'}
          </button>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="final" />

        {erro ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 whitespace-pre-line">{erro}</div> : null}
        {feedback ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 whitespace-pre-line">{feedback}</div>
        ) : null}

        <section className="bg-white border border-[#E5E8F0] rounded-xl p-5">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Dados gerais do pedido</h2>
            <p className="text-sm text-gray-500 mt-1">
              Editando <strong className="text-gray-800">{slotAtivo?.slotNome || `Orçamento ${slotAtivoId}`}</strong>.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-gray-500">
                Cotação de referência <span className="text-red-600">*</span> <span className="text-[11px] text-gray-400 normal-case tracking-normal">(obrigatória antes de importar PDF)</span>
              </label>
              <select
                value={cotacaoVinculadaId}
                onChange={(e) => setCotacaoVinculadaId(e.target.value)}
                className="w-full rounded-xl border border-[#D7DCEC] bg-white px-4 py-3 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
              >
                <option value="">Selecione uma cotação</option>
                {cotacoesDisponiveis.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} • nº {c.config.numeroCotacao}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-gray-500">
                Fornecedor <span className="text-red-600">*</span>
              </label>
              <select
                value={fornecedorSelecionadoId}
                disabled={!cotacaoVinculadaId || carregandoFornecedores}
                onChange={(e) => setFornecedorSelecionadoId(e.target.value)}
                className="w-full rounded-xl border border-[#D7DCEC] bg-white px-4 py-3 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="">
                  {!cotacaoVinculadaId
                    ? 'Selecione a cotação primeiro'
                    : carregandoFornecedores
                      ? 'Carregando fornecedores...'
                      : 'Selecione um fornecedor'}
                </option>
                {fornecedoresDisponiveis.map((f) => (
                  <option key={f.id} value={f.id}>
                    {String(f.nome || f.id)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#E5E8F0] bg-[#FAFBFD] px-4 py-3 md:flex-row md:items-end md:justify-between">
            <div className="flex-1">
              <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-gray-500">
                Orçamento atual
              </label>
              <div className="flex flex-col gap-2 md:flex-row md:items-center">
                <select
                  value={slotAtivoId}
                  onChange={(e) => setSlotAtivoId(Number(e.target.value))}
                  disabled={!cotacaoVinculadaId || orcamentosDisponiveis.length === 0}
                  className="w-full md:max-w-[220px] rounded-xl border border-[#D7DCEC] bg-white px-4 py-3 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF] disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {orcamentosDisponiveis.map((slot) => (
                    <option key={slot.slotId} value={slot.slotId}>
                      {slot.slotNome}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-400">
                  {totalSlotsPreenchidos}/{slotIdsDisponiveis.length} preenchido(s)
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {podeRemoverOrcamento ? (
                <button
                  type="button"
                  onClick={removerOrcamentoAtual}
                  className="inline-flex items-center justify-center rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-medium text-red-600 transition hover:bg-red-50"
                  title="Remover orçamento selecionado"
                >
                  Remover orçamento
                </button>
              ) : null}
              <button
                type="button"
                onClick={adicionarNovoOrcamento}
                disabled={!podeAdicionarNovoOrcamento}
                className="inline-flex items-center justify-center rounded-xl border border-[#C7D2FE] bg-white px-4 py-3 text-sm font-medium text-[#3558C8] transition hover:bg-[#EEF2FF] disabled:cursor-not-allowed disabled:opacity-50"
              >
                + Adicionar novo orçamento
              </button>
            </div>
          </div>

          {gruposDisponiveis.length > 0 ? (
            <div className="mt-4 text-xs text-gray-400">
              {gruposDisponiveis.length} grupo(s) na cotação vinculada
            </div>
          ) : null}
        </section>

        <section className="bg-white border border-[#E5E8F0] rounded-xl p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-base font-semibold text-gray-900">Importar Orçamento</h2>
              <p className="text-sm text-gray-500 mt-1">Importe o PDF do orçamento atual.</p>
              {!cotacaoVinculadaId ? (
                <p className="mt-2 text-xs text-amber-700">
                  Selecione a cotação de referência para liberar a importação.
                </p>
              ) : null}
              {exibirPdfImportMensagem ? (
                <p className={`mt-2 text-xs ${pdfImportStage === 'erro' || pdfImportStage === 'detectando_imagem' ? 'text-red-600' : 'text-gray-500'}`}>
                  {pdfImportMensagem}
                </p>
              ) : null}
              {pdfImportAvisos.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {pdfImportAvisos.map((aviso, idx) => (
                    <li
                      key={idx}
                      className="text-[11px] leading-snug text-amber-800 whitespace-pre-line"
                    >
                      {aviso}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className="flex items-center gap-3">
              <input
                ref={arquivoInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleArquivoPdfSelecionado}
                className="hidden"
                disabled={!cotacaoVinculadaId}
              />
              <button
                type="button"
                onClick={solicitarSelecaoArquivoPdf}
                disabled={
                  !cotacaoVinculadaId ||
                  pdfImportStage === 'abrindo_pdf' ||
                  pdfImportStage === 'extraindo_texto'
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 disabled:border-gray-300 disabled:text-gray-400 bg-white border-[#C7D2FE] text-[#3558C8] hover:bg-[#EEF2FF]"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.9 5 5 0 019.9-1A5.5 5.5 0 0118 16H7zM12 12v8m0-8l-3 3m3-3l3 3" />
                </svg>
                {!cotacaoVinculadaId
                  ? 'Selecione a cotação primeiro'
                  : pdfImportStage === 'abrindo_pdf'
                    ? 'Abrindo orçamento...'
                    : pdfImportStage === 'extraindo_texto'
                      ? 'Processando orçamento...'
                      : 'Selecionar orçamento (PDF)'}
              </button>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-xs text-gray-400">
              Apenas linhas reconhecidas na cotação entram automaticamente nos itens do pedido.
            </p>
          </div>
        </section>

        <section ref={itensPedidoSectionRef} className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0]">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <h2 className="text-base font-semibold text-gray-900">Itens do pedido</h2>
                <p className="mt-1 text-xs text-gray-400">
                  {itensSelecionados.length} / {itens.length} item(ns) selecionado(s) • Total: R$&nbsp;
                  <span className="font-semibold text-gray-700">{valorTotalSelecionadoFormatado}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={adicionarItem}
                  className="inline-flex items-center justify-center rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2.5 text-sm font-medium text-[#3558C8] transition hover:bg-[#E0E7FF]"
                >
                  + Adicionar item
                </button>
                <button
                  type="button"
                  onClick={() => alterarSelecaoTodos(!todosSelecionados)}
                  disabled={!itens.length}
                  className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-[#3558C8] transition hover:bg-[#F1F5FF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {todosSelecionados ? 'Limpar seleção' : 'Selecionar todos'}
                </button>
                <button
                  type="button"
                  onClick={handleGerarPdf}
                  disabled={gerandoPdf || salvando || !itensSelecionados.length}
                  className="inline-flex items-center justify-center rounded-xl border border-[#4169E1]/20 bg-[#EEF2FF] px-4 py-2.5 text-sm font-medium text-[#3558C8] transition hover:bg-[#E0E7FF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {gerandoPdf ? 'Gerando PDF...' : 'Baixar pedido (PDF)'}
                </button>
                <button
                  type="button"
                  onClick={() => setComparacaoModalAberto(true)}
                  disabled={!linhasComparacaoOrcamentos.length}
                  className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-[#3558C8] transition hover:bg-[#F1F5FF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Conferir Valores
                </button>
                <button
                  type="button"
                  onClick={() => setItensPedidoMinimizados((atual) => !atual)}
                  className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-gray-600 transition hover:bg-[#F8FAFC]"
                >
                  {itensPedidoMinimizados ? 'Expandir tabela' : 'Minimizar tabela'}
                </button>
              </div>
            </div>
          </div>

          {itensPedidoMinimizados ? (
            <div className="px-6 py-5 text-sm text-gray-500">
              Tabela de itens minimizada.
            </div>
          ) : !itens.length ? (
            <div className="px-6 py-16 text-sm text-gray-500 text-center">
              Nenhum item adicionado. Clique em <strong className="text-gray-700">"Adicionar item"</strong> para começar.
            </div>
          ) : !isMobile ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Sel</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Cód.</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Nome</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Descrição</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Fabricante</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Qtd por Unit</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Qtd</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Un</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl.Unit</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Desc %</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl. Total</th>
                    <th className="px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Ação</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y divide-[#F1F3F9]"
                  onFocusCapture={() => {
                    if (tabelaItensEmEdicao) return;
                    setOrdemCongeladaItensIds(itensOrdenadosPorNome.map((current) => current.id));
                    setTabelaItensEmEdicao(true);
                  }}
                  onBlurCapture={(event) => {
                    const proximoFoco = event.relatedTarget;
                    if (proximoFoco instanceof Node && event.currentTarget.contains(proximoFoco)) return;
                    setTabelaItensEmEdicao(false);
                    setOrdemCongeladaItensIds([]);
                  }}
                >
                  {itensOrdenadosPorNome.map((item) => {
                    return (
                    <tr
                      key={item.id}
                      className={item.selecionado ? 'bg-[#EAF2FF]' : 'bg-white'}
                    >
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={item.selecionado}
                            onChange={(e) => alterarCampoItem(item.id, 'selecionado', e.target.checked)}
                            className="h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                          />
                        </label>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          value={item.codigo || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'codigo', e.target.value)}
                          className="w-24 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="0001"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 w-[400px]">
                        <input
                          type="text"
                          value={item.nomeProduto || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'nomeProduto', e.target.value)}
                          className="w-full rounded-xl border border-[#D7DCEC] bg-white px-4 py-3 text-sm font-medium text-gray-900 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Nome completo do produto"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          list={`grupo-list-${item.id}`}
                          value={item.grupo || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'grupo', e.target.value)}
                          className="w-40 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Grupo"
                        />
                        {gruposDisponiveis.length > 0 ? (
                          <datalist id={`grupo-list-${item.id}`}>
                            {gruposDisponiveis.map((g) => (
                              <option key={g} value={g} />
                            ))}
                          </datalist>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          value={item.fabricante || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'fabricante', e.target.value)}
                          className="w-40 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Fabricante"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          value={item.unidadeConteudo || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'unidadeConteudo', e.target.value)}
                          className="w-32 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="Ex: c/100"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.quantidade || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'quantidade', e.target.value)}
                          className="w-24 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="0"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          value={item.unidade || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'unidade', e.target.value)}
                          className="w-20 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="UN"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.valorUnitario || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'valorUnitario', e.target.value)}
                          className="w-32 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="0,00"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.desconto || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'desconto', e.target.value)}
                          className="w-20 rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="0%"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold text-gray-800">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.valorTotal || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'valorTotal', e.target.value)}
                          className="w-32 rounded-lg border border-[#C7D2FE] bg-[#F5F8FF] px-3 py-2 text-sm font-semibold text-gray-800 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                          placeholder="0,00"
                        />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => solicitarRemocaoItem(item.id)}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 transition"
                          title="Remover item"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F3F9] p-3 space-y-3">
              {itensOrdenadosPorNome.map((item) => (
                <div key={item.id} className={`p-4 rounded-xl border space-y-3 transition ${item.selecionado ? 'bg-[#F5F8FF] border-[#C7D2FE]' : 'bg-white border-gray-100 shadow-xs'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.selecionado}
                        onChange={(e) => alterarCampoItem(item.id, 'selecionado', e.target.checked)}
                        className="h-5 w-5 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                      />
                      <span className="text-xs font-bold text-gray-700">Selecionar para pedido</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => solicitarRemocaoItem(item.id)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                      title="Remover item"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
                      </svg>
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">Nome do Produto</label>
                    <input
                      type="text"
                      value={item.nomeProduto || ''}
                      onChange={(e) => alterarCampoItem(item.id, 'nomeProduto', e.target.value)}
                      className="w-full rounded-xl border border-[#D7DCEC] bg-white px-3.5 py-2.5 text-sm font-semibold text-gray-900 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                      placeholder="Nome completo do produto"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">Código</label>
                      <input
                        type="text"
                        value={item.codigo || ''}
                        onChange={(e) => alterarCampoItem(item.id, 'codigo', e.target.value)}
                        className="w-full rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-xs font-mono text-gray-700 outline-none"
                        placeholder="0001"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">Grupo / Categoria</label>
                      <input
                        type="text"
                        list={`grupo-list-mob-${item.id}`}
                        value={item.grupo || ''}
                        onChange={(e) => alterarCampoItem(item.id, 'grupo', e.target.value)}
                        className="w-full rounded-lg border border-[#D7DCEC] bg-white px-3 py-2 text-xs text-gray-700 outline-none"
                        placeholder="Grupo"
                      />
                      {gruposDisponiveis.length > 0 ? (
                        <datalist id={`grupo-list-mob-${item.id}`}>
                          {gruposDisponiveis.map((g) => (
                            <option key={g} value={g} />
                          ))}
                        </datalist>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-100">
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-0.5">Quantidade</label>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.quantidade || ''}
                          onChange={(e) => alterarCampoItem(item.id, 'quantidade', e.target.value)}
                          className="w-full rounded-lg border border-[#D7DCEC] bg-white px-2 py-1.5 text-xs font-bold text-gray-900 text-center outline-none"
                          placeholder="0"
                        />
                        <span className="text-[10px] text-gray-400 font-semibold">{item.unidade || 'UN'}</span>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-0.5">Vl. Unitário</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.valorUnitario || ''}
                        onChange={(e) => alterarCampoItem(item.id, 'valorUnitario', e.target.value)}
                        className="w-full rounded-lg border border-[#D7DCEC] bg-white px-2 py-1.5 text-xs font-bold text-gray-900 text-center outline-none"
                        placeholder="0,00"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-0.5">Vl. Total</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.valorTotal || ''}
                        onChange={(e) => alterarCampoItem(item.id, 'valorTotal', e.target.value)}
                        className="w-full rounded-lg border border-[#C7D2FE] bg-[#F5F8FF] px-2 py-1.5 text-xs font-bold text-[#3558C8] text-center outline-none"
                        placeholder="0,00"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">Fabricante</label>
                      <input
                        type="text"
                        value={item.fabricante || ''}
                        onChange={(e) => alterarCampoItem(item.id, 'fabricante', e.target.value)}
                        className="w-full rounded-lg border border-[#D7DCEC] bg-white px-2.5 py-1.5 text-xs text-gray-700 outline-none"
                        placeholder="Fabricante"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-500 mb-0.5">Qtd/Apresentação</label>
                      <input
                        type="text"
                        value={item.unidadeConteudo || ''}
                        onChange={(e) => alterarCampoItem(item.id, 'unidadeConteudo', e.target.value)}
                        className="w-full rounded-lg border border-[#D7DCEC] bg-white px-2.5 py-1.5 text-xs text-gray-700 outline-none"
                        placeholder="Ex: c/100"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

      </div>

      <Dialog open={comparacaoModalAberto} onOpenChange={setComparacaoModalAberto}>
        <DialogContent className="flex !h-[95dvh] sm:!h-[90vh] !w-[98vw] sm:!w-[96vw] !max-w-7xl flex-col overflow-hidden p-0 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:pb-0">
          <DialogHeader className="border-b border-[#E5E8F0] px-6 py-5 text-left">
            <DialogTitle>Conferir valores por grupo</DialogTitle>
            <DialogDescription className="mt-2 space-y-2 text-sm text-gray-500">
              <span className="block">
                Selecione um grupo na lateral e clique no fornecedor desejado. O modal permanece aberto para você seguir comparando item por item.
              </span>
              <span className="block">
                Verde = menor valor, vermelho = maior valor, azul bebê = valores iguais.
              </span>
            </DialogDescription>
          </DialogHeader>
          {!linhasComparacaoOrcamentos.length ? (
            <div className="flex-1 py-8 text-center text-sm text-gray-500">
              Nenhuma comparação disponível no momento.
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              <aside className="border-b border-[#E5E8F0] p-4 lg:w-[280px] lg:border-b-0 lg:border-r">
                <input
                  type="text"
                  value={comparacaoBusca}
                  onChange={(e) => setComparacaoBusca(e.target.value)}
                  placeholder="Buscar grupo ou item"
                  className="w-full rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
                />
                <div className="mt-3 text-xs text-gray-400">
                  {linhasComparacaoFiltradas.length} grupo(s) encontrado(s)
                </div>
                <div className="mt-3 max-h-[22rem] space-y-2 overflow-auto lg:max-h-[calc(90vh-200px)]">
                  {linhasComparacaoFiltradas.map((linha, index) => (
                    <button
                      key={linha.chave}
                      type="button"
                      onClick={() => setComparacaoLinhaAtivaChave(linha.chave)}
                      className={`w-full rounded-xl border px-3 py-3 text-left transition ${
                        comparacaoLinhaAtiva?.chave === linha.chave
                          ? 'border-[#4169E1] bg-[#EEF2FF]'
                          : 'border-[#E5E8F0] bg-white hover:border-[#C7D2FE] hover:bg-[#FAFCFF]'
                      }`}
                    >
                      <div className="text-[11px] uppercase tracking-wider text-gray-400">Grupo {index + 1}</div>
                      <div className="mt-1 text-sm font-semibold text-gray-900">{linha.grupoLabel || '-'}</div>
                      {linha.itemLabel && linha.itemLabel !== linha.grupoLabel ? (
                        <div className="mt-1 text-xs text-gray-500 line-clamp-2">{linha.itemLabel}</div>
                      ) : null}
                    </button>
                  ))}
                </div>
              </aside>

              <div className="flex min-h-0 flex-1 flex-col">
                <div className="border-b border-[#E5E8F0] px-5 py-4">
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                      Menor valor
                    </div>
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                      Maior valor
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
                      Valores iguais
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-auto p-5">
                  {!comparacaoLinhaAtiva ? (
                    <div className="py-12 text-center text-sm text-gray-500">
                      Nenhum grupo encontrado com a busca atual.
                    </div>
                  ) : (
                    <>
                      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-[#E5E8F0] bg-[#FAFBFD] p-4 md:flex-row md:items-center md:justify-between">
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-gray-400">
                            Grupo {comparacaoLinhaAtivaIndex + 1} de {linhasComparacaoFiltradas.length}
                          </div>
                          <div className="mt-1 text-lg font-semibold text-gray-900">{comparacaoLinhaAtiva.grupoLabel || '-'}</div>
                          {comparacaoLinhaAtiva.itemLabel && comparacaoLinhaAtiva.itemLabel !== comparacaoLinhaAtiva.grupoLabel ? (
                            <div className="mt-1 text-sm text-gray-500">{comparacaoLinhaAtiva.itemLabel}</div>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const anterior = linhasComparacaoFiltradas[Math.max(0, comparacaoLinhaAtivaIndex - 1)];
                              if (anterior) setComparacaoLinhaAtivaChave(anterior.chave);
                            }}
                            disabled={comparacaoLinhaAtivaIndex <= 0}
                            className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Anterior
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const proxima = linhasComparacaoFiltradas[Math.min(linhasComparacaoFiltradas.length - 1, comparacaoLinhaAtivaIndex + 1)];
                              if (proxima) setComparacaoLinhaAtivaChave(proxima.chave);
                            }}
                            disabled={comparacaoLinhaAtivaIndex >= linhasComparacaoFiltradas.length - 1}
                            className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Próximo
                          </button>
                        </div>
                      </div>

                      <div className={`grid gap-4 ${
                        comparacaoLinhaAtiva.fornecedores.length >= 4
                          ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'
                          : comparacaoLinhaAtiva.fornecedores.length === 3
                            ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
                            : 'grid-cols-1 md:grid-cols-2'
                      }`}>
                        {comparacaoLinhaAtiva.fornecedores.map((fornecedor, index) => {
                          const valoresUnitarios = comparacaoLinhaAtiva.fornecedores.map((item) => item.valorUnitario);
                          const valoresTotais = comparacaoLinhaAtiva.fornecedores.map((item) => item.valorTotal);
                          const statusUnitario = obterStatusComparacaoValor(fornecedor.valorUnitario, valoresUnitarios);
                          const statusTotal = obterStatusComparacaoValor(fornecedor.valorTotal, valoresTotais);
                          const proximaChave =
                            linhasComparacaoFiltradas[comparacaoLinhaAtivaIndex + 1]?.chave ||
                            comparacaoLinhaAtiva.chave;
                          return (
                            <button
                              key={`${comparacaoLinhaAtiva.chave}-${fornecedor.slotId}-${fornecedor.itemId || index}`}
                              type="button"
                              onClick={() =>
                                selecionarItemViaComparacao(fornecedor.slotId, fornecedor.itemId, {
                                  chaveGrupo: comparacaoLinhaAtiva.chave,
                                  proximaChave,
                                  manterModalAberto: true,
                                })
                              }
                              disabled={!fornecedor.itemId}
                              className={`rounded-2xl border p-4 text-left transition ${
                                fornecedor.selecionado
                                  ? 'border-[#4169E1] bg-[#F5F8FF]'
                                  : 'border-[#E5E8F0] bg-white hover:border-[#C7D2FE] hover:bg-[#FAFCFF]'
                              } disabled:cursor-not-allowed disabled:opacity-60`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="text-sm font-semibold text-gray-900">
                                  {String(fornecedor.fornecedorNome || `Fornecedor ${fornecedor.slotId}`)}
                                </div>
                                {fornecedor.selecionado ? (
                                  <span className="rounded-full bg-[#E0E7FF] px-2.5 py-1 text-[11px] font-medium text-[#3558C8]">
                                    No pedido
                                  </span>
                                ) : null}
                              </div>

                              <div className="mt-4 space-y-3">
                                <div>
                                  <div className="mb-1 text-[11px] uppercase tracking-wider text-gray-400">Vl. Unit</div>
                                  <div className={`rounded-xl border px-3 py-3 text-lg font-semibold ${obterClasseComparacaoValor(statusUnitario)}`}>
                                    {fornecedor.valorUnitario || '-'}
                                  </div>
                                </div>
                                <div>
                                  <div className="mb-1 text-[11px] uppercase tracking-wider text-gray-400">Vl. Total</div>
                                  <div className={`rounded-xl border px-3 py-3 text-lg font-semibold ${obterClasseComparacaoValor(statusTotal)}`}>
                                    {fornecedor.valorTotal || '-'}
                                  </div>
                                </div>
                                <div>
                                  <div className="mb-1 text-[11px] uppercase tracking-wider text-gray-400">Qtd Unit / Vl. Unit</div>
                                  <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-3 text-lg font-semibold text-gray-700">
                                    {(() => {
                                      const resDiv = calcularQtdPorValor(fornecedor.unidadeConteudo, fornecedor.valorUnitario);
                                      return resDiv !== null ? resDiv.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : '-';
                                    })()}
                                  </div>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={finalizacaoModalAberto} onOpenChange={setFinalizacaoModalAberto}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Finalizar Pedido</DialogTitle>
            <DialogDescription>
              Ao confirmar, os pedidos prontos serão salvos, enviados para <strong className="text-gray-700">Estoque Central &gt; Inspeção</strong> e você voltará para <strong className="text-gray-700">/cotacao/grupos</strong>. Se ainda faltar cobertura da cotação, uma nova cotação complementar será criada automaticamente com os itens pendentes.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
              <div className="rounded-xl border border-[#E5E8F0] bg-[#FAFBFD] px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-gray-400">Pedidos prontos</div>
                <div className="mt-1 text-xl font-semibold text-gray-900">{pedidosProntosParaFinalizar.length}</div>
              </div>
              <div className="rounded-xl border border-[#E5E8F0] bg-[#FAFBFD] px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-gray-400">Orçamentos em uso</div>
                <div className="mt-1 text-xl font-semibold text-gray-900">{resumoFinalizacaoSlots.length}</div>
              </div>
              <div className="rounded-xl border border-[#E5E8F0] bg-[#FAFBFD] px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-gray-400">Cotação vinculada</div>
                <div className="mt-1 text-sm font-semibold text-gray-900">{cotacaoVinculadaNome || 'Não informada'}</div>
              </div>
              <div className="rounded-xl border border-[#E5E8F0] bg-[#FAFBFD] px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-gray-400">Complementar</div>
                <div className="mt-1 text-xl font-semibold text-gray-900">{resumoComplementarFinalizacao.gruposFaltantes.length}</div>
              </div>
            </div>

            {resumoComplementarFinalizacao.gruposFaltantes.length > 0 ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
                Ao finalizar agora, o sistema vai criar uma nova cotação complementar com{' '}
                <strong>{resumoComplementarFinalizacao.gruposFaltantes.length} item(ns)/grupo(s)</strong> ainda não coberto(s):{' '}
                {resumoComplementarFinalizacao.referenciasFaltantes.map((referencia) => referencia.nome).join(', ')}.
              </div>
            ) : null}

            {resumoFinalizacaoSlots.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Ainda não há orçamento com conteúdo para finalizar.
              </div>
            ) : (
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {resumoFinalizacaoSlots.map((slot) => (
                  <div
                    key={slot.slotId}
                    className={`rounded-xl border px-4 py-3 ${
                      slot.status === 'pronto'
                        ? 'border-emerald-200 bg-emerald-50'
                        : 'border-amber-200 bg-amber-50'
                    }`}
                  >
                    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-gray-900">{slot.slotNome}</span>
                          {slot.slotId === slotAtivoId ? (
                            <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-medium text-[#3558C8]">
                              Ativo
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 text-sm text-gray-600">{slot.fornecedorNome}</div>
                        <div className="mt-0.5 text-xs text-gray-500">
                          {slot.itensSelecionados} item(ns) • Total R$ {slot.valorTotalSelecionado}
                        </div>
                      </div>
                      {slot.status === 'pronto' ? (
                        <button
                          type="button"
                          onClick={() => handleFinalizarSlotEspecifico(slot.slotId)}
                          disabled={salvando}
                          className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {salvando ? 'Finalizando...' : 'Finalizar este pedido'}
                        </button>
                      ) : (
                        <div className="text-xs text-amber-800 max-w-xs">{slot.motivo}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={() => setFinalizacaoModalAberto(false)}
              className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-[#F8FAFC]"
            >
              Cancelar
            </button>
            {pedidosProntosParaFinalizar.length > 1 ? (
              <button
                type="button"
                onClick={handleFinalizarTodosPedidos}
                disabled={salvando}
                className="inline-flex items-center justify-center rounded-xl bg-[#3558C8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2848AF] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {salvando ? 'Finalizando...' : `Finalizar todos (${pedidosProntosParaFinalizar.length} pedidos)`}
              </button>
            ) : pedidosProntosParaFinalizar.length === 1 ? (
              <button
                type="button"
                onClick={handleFinalizarTodosPedidos}
                disabled={salvando}
                className="inline-flex items-center justify-center rounded-xl bg-[#3558C8] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2848AF] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {salvando ? 'Finalizando...' : 'Finalizar pedido'}
              </button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(itemPendenteRemocao)} onOpenChange={(open) => (!open ? setItemPendenteRemocao(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remover este item?</DialogTitle>
            <DialogDescription>
              {itemPendenteRemocaoObj?.nomeProduto?.trim()
                ? `Confirma a remoção do produto "${itemPendenteRemocaoObj.nomeProduto.trim()}"?`
                : 'Esta ação é irreversível. O item será apagado da cotação atual.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setItemPendenteRemocao(null)}
              className="inline-flex items-center justify-center rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-[#F8FAFC]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmarRemocaoItem}
              className="inline-flex items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
            >
              Remover item
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
