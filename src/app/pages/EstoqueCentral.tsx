import { useEffect, useMemo, useRef, useState, useCallback, useDeferredValue } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useIsMobile } from '../components/ui/use-mobile';
import { CLASSIFICACOES_LIST } from '../data/catalogo';
import BarcodeScanner from '../components/BarcodeScanner';
import EstoqueClassificacaoDialog from '../components/EstoqueClassificacaoDialog';
import EstoqueConfiguracoesTab from '../components/EstoqueConfiguracoesTab';
import EstoqueGrupoDialog from '../components/EstoqueGrupoDialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import { ProdutoLeitura, DocumentoEntrada, Emitente } from '../types/nfe';
import { extrairValidadeELoteDoTexto, normalizarValidade, parseValidade } from '../utils/validade';
import { labelApresentacao } from '../utils/apresentacao';
import {
  calcularTotalConsolidadoItens,
  calcularTotalItemConsolidado,
  calcularTotalPorApresentacao,
  inferirQtdPorApresentacaoXml,
  normalizarQtdPorApresentacao,
  normalizarUnidadeConteudo,
} from '../utils/conteudo';
import {
  EstoqueConfiguracao,
  EstoqueConfiguracaoItem,
  EstoqueGrupo,
  formatarPalavrasChaveString,
  listarConfiguracoesEstoque,
  matchGrupoComPalavrasChave,
  normalizarPalavrasChave,
  salvarConfiguracoesEstoque,
} from '../utils/estoqueConfiguracoesApi';
import {
  obterEstadoClassificacaoGrupo,
  sincronizarClassificacaoComGrupo,
} from '../utils/estoqueGrupoClassificacao';
import { classificarItemLocalmente } from '../utils/classificadorLocal';
import {
  clearPendingEstoqueSyncKind,
  enqueuePendingEstoqueSync,
  getPendingEstoqueSyncCount,
  listPendingEstoqueSyncs,
  removePendingEstoqueSync,
} from '../utils/estoqueOfflineQueue';
import {
  EstoqueHistoricoAuditPayload,
  EstoqueHistoricoEvento,
  listarHistoricoEstoque,
  normalizarItensHistorico,
} from '../utils/estoqueHistoricoApi';
import {
  calcularResumoItemHistorico,
  calcularResumoMensalUnidadesEMatriz,
  extrairNomesItensHistorico,
} from '../utils/estoqueHistoricoResumoItem';
import { PainelResumoItemHistorico } from '../components/PainelResumoItemHistorico';
import { PainelResumoUnidadesMes } from '../components/PainelResumoUnidadesMes';
import {
  construirMarcadorReconciliacao,
  diagnosticarItensEventoHistorico,
  mapearDivergenciasPorEvento,
  type DiagnosticoItemHistorico,
} from '../utils/estoqueReconciliacao';
import {
  fetchSupabaseJson,
  isTransientSupabaseError,
  pingSupabaseHealth,
} from '../utils/supabaseResilience';
import { calcularResumoGrupos } from '../utils/estoqueGrupos';
import {
  atualizarDataPrevistaPedidoRecebimento,
  conferirPedidoRecebimentoComProdutos,
  criarPedidoRecebimentoPendenteComItens,
  listarPedidosRecebimentoPendentes,
  marcarPedidoRecebimentoFinalizado,
  type PedidoRecebimentoPendente,
} from '../utils/estoquePedidosPendentes';
import { notificarFaltaPedido } from '../utils/estoqueFaltasApi';
import { getSession } from '../utils/session';
import { validarConteudoManual } from '../utils/validarConteudoManual';
import { listarUnidades, type UnidadeResumo } from '../utils/unidadesApi';
import iconGraficoHistorico from '../assets/icon-grafico-historico.png';
import iconSyncHistorico from '../assets/icon-sync-historico.png';
import iconCaixaHistorico from '../assets/icon-caixa-historico.png';
import ModalAdicionarEntrada from './ModalAdicionarEntrada';

interface Produto {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  classificacao?: string;
  grupoId?: string;
  lote: string;
  localizacao: string;
  qtdDisponivel: number;
  qtdReservada: number;
  validade: string;
  fornecedor: string;
  unidade: string;
  nfeDetails?: ProdutoLeitura;
  emitente?: Emitente;
}

export interface ItemSaidaLote {
  idTemp: string;
  produtoId: string;
  produto: Produto;
  quantidade: number;
  modoUnidade: 'disponivel' | 'apresentacao';
  unidadeExibida: string;
  porApres: number;
  unConteudoLabel: string;
  unPrincipal: string;
  isModoDisponivel: boolean;
  maxDisponivel: number;
  novoSaldoCalculado: number;
  qtdItensConteudo: number;
  qtdEmbalagensPrincipal: number;
  novaQtdDisponivel: number;
}


type EstoqueCentralProps = {
  unidadeSlug?: string;
  unidadeNome?: string;
};

type ModalTipo = 'movimentacao' | 'inventario' | 'detalhe' | 'leitura-codigo' | 'saida' | null;

type MovTipo = 'entrada' | 'saida' | 'ajuste' | 'transferencia';
type AbaEstoque = 'estoque' | 'resumo' | 'historico' | 'configuracoes';

const STORAGE_KEY = 'estoque-central-produtos';

const novoGrupoCadastro = (): EstoqueGrupo => ({
  id: crypto.randomUUID(),
  nome: '',
  descricao: '',
  classificacao: '',
  padraoReferencia: '',
  estoqueMinimo: 0,
  unidade: 'UN',
});

const normalizarAbaEstoque = (value?: string | null): AbaEstoque => {
  switch (String(value || '').trim().toLowerCase()) {
    case 'resumo':
      return 'resumo';
    case 'historico':
      return 'historico';
    case 'configuracoes':
      return 'configuracoes';
    case 'inspecao':
      return 'estoque';
    default:
      return 'estoque';
  }
};

type ProdutoStatus = 'critico' | 'baixo' | 'vencendo' | 'vencido' | 'ok';
type EstoqueItemLookup = {
  byCode: Map<string, EstoqueConfiguracaoItem>;
  byName: Map<string, EstoqueConfiguracaoItem>;
};

const normalizeEstoqueLookupText = (value: unknown) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const formatarQuantidadeResumo = (valor: number) => {
  if (!Number.isFinite(valor)) return '0';
  if (Number.isInteger(valor)) return valor.toLocaleString('pt-BR');
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
};

const juntarResumoQuantidade = (partes: string[]) => {
  if (partes.length <= 1) return partes[0] || '';
  if (partes.length === 2) return `${partes[0]} e ${partes[1]}`;
  return `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`;
};

const somarQuantidadePorUnidade = (
  mapa: Map<string, number>,
  unidade: string,
  valor: number,
) => {
  const unidadeNormalizada = String(unidade || '').trim();
  if (!unidadeNormalizada || !Number.isFinite(valor) || valor <= 0) return;
  mapa.set(unidadeNormalizada, (mapa.get(unidadeNormalizada) || 0) + valor);
};

const formatarResumoTotalProdutos = (produtos: Produto[], getUnidade?: (p: Produto) => string) => {
  const totaisConteudo = new Map<string, number>();
  const totaisApresentacao = new Map<string, number>();

  for (const produto of produtos || []) {
    const quantidadeDisponivel = Number(produto.qtdDisponivel || 0) || 0;
    const qtdPorApresentacao = (produto as any)?.qtdPorApresentacao ?? produto.nfeDetails?.qtdPorApresentacao;
    const unidadesPorConteudo = (produto as any)?.unidadesPorConteudo ?? (produto.nfeDetails as any)?.unidadesPorConteudo;
    const unPrincipal = getUnidade ? getUnidade(produto) : String(produto.unidade || (produto as any)?.uCom || '').trim();
    const totalConteudo = calcularTotalItemConsolidado(quantidadeDisponivel, qtdPorApresentacao, unidadesPorConteudo, unPrincipal);
    const unidadeConteudoNormalizada = normalizarUnidadeConteudo(unidadesPorConteudo);
    const unidadeConteudo = unidadeConteudoNormalizada === 'ML' ? 'mL' : unidadeConteudoNormalizada || String(unidadesPorConteudo || '').trim();

    somarQuantidadePorUnidade(totaisConteudo, unidadeConteudo, totalConteudo);
    somarQuantidadePorUnidade(totaisApresentacao, unPrincipal, quantidadeDisponivel);
  }

  const partesConteudo = Array.from(totaisConteudo.entries()).map(
    ([unidade, valor]) => `${formatarQuantidadeResumo(valor)} ${unidade}`,
  );
  const partesApresentacao = Array.from(totaisApresentacao.entries())
    .filter(([unidade]) => !totaisConteudo.has(unidade))
    .map(([unidade, valor]) => `${formatarQuantidadeResumo(valor)} ${unidade}`);

  return juntarResumoQuantidade([...partesConteudo, ...partesApresentacao]);
};

const buildEstoqueItemLookup = (itens: EstoqueConfiguracaoItem[]): EstoqueItemLookup => {
  const byCode = new Map<string, EstoqueConfiguracaoItem>();
  const byName = new Map<string, EstoqueConfiguracaoItem>();

  for (const item of itens || []) {
    const codeKey = normalizeEstoqueLookupText(item.codigo);
    const nameKey = `${normalizeEstoqueLookupText(item.produto)}|${normalizeEstoqueLookupText(item.classificacao)}`;
    if (codeKey) byCode.set(codeKey, item);
    if (normalizeEstoqueLookupText(item.produto)) byName.set(nameKey, item);
  }

  return { byCode, byName };
};

const resolveEstoqueConfigItem = (produto: Produto, lookup: EstoqueItemLookup) => {
  const codeKey = normalizeEstoqueLookupText(produto.codigo);
  if (codeKey && lookup.byCode.has(codeKey)) return lookup.byCode.get(codeKey) || null;

  const nameKey = `${normalizeEstoqueLookupText(produto.nome)}|${normalizeEstoqueLookupText(produto.classificacao)}`;
  if (lookup.byName.has(nameKey)) return lookup.byName.get(nameKey) || null;

  return null;
};

const getProdutoGrupoId = (
  produto: Produto,
  lookup: EstoqueItemLookup,
  grupos?: EstoqueGrupo[],
) => {
  const itemConfigurado = resolveEstoqueConfigItem(produto, lookup);
  const direto = String(itemConfigurado?.grupoId || produto.grupoId || produto.nfeDetails?.grupoId || '').trim();
  if (direto) return direto;

  if (grupos && grupos.length > 0) {
    const nomeProd = String(produto.nome || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (nomeProd) {
      // 1. Match exato do nome do grupo
      const grupoExato = grupos.find((g) => {
        const nomeG = String(g.nome || '')
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return nomeG && nomeProd === nomeG;
      });
      if (grupoExato?.id) return grupoExato.id;

      // 2. Match por padrão de referência do grupo
      const grupoRef = grupos.find((g) => {
        const ref = String(g.padraoReferencia || '')
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return ref && (nomeProd === ref || (ref.length >= 3 && nomeProd.includes(ref)));
      });
      if (grupoRef?.id) return grupoRef.id;

      // 3. Match inteligente se o nome do grupo estiver contido no nome do produto
      const grupoContido = grupos.find((g) => {
        const nomeG = String(g.nome || '')
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return Boolean(nomeG && nomeG.length >= 4 && nomeProd.includes(nomeG));
      });
      if (grupoContido?.id) return grupoContido.id;
    }
  }

  return '';
};

const mapGrupoStatusToProdutoStatus = (status: 'ok' | 'proximo' | 'baixo' | 'zerado'): ProdutoStatus => {
  if (status === 'zerado') return 'critico';
  if (status === 'baixo' || status === 'proximo') return 'baixo';
  return 'ok';
};

function getStatus(
  p: Produto,
  options?: { grupoId?: string | null; statusPorGrupoId?: Map<string, ProdutoStatus> },
): ProdutoStatus {
  const grupoId = String(options?.grupoId || '').trim();
  const statusGrupo = grupoId ? options?.statusPorGrupoId?.get(grupoId) : null;
  if (statusGrupo === 'critico' || statusGrupo === 'baixo') return statusGrupo;
  if (p.qtdDisponivel <= 0) return 'critico';

  const venc = parseValidade(p.validade);
  if (venc) {
    const diffDias = (venc.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    if (diffDias < 0) return 'vencido';
    if (diffDias < 90) return 'vencendo';
  }
  if (statusGrupo === 'ok') return 'ok';
  if (p.qtdDisponivel <= 10) return 'baixo';
  return 'ok';
}

function getStatusBadge(status: ReturnType<typeof getStatus>) {
  switch (status) {
    case 'critico': return 'bg-red-100 text-red-700 border border-red-200';
    case 'baixo': return 'bg-orange-100 text-orange-700 border border-orange-200';
    case 'vencido': return 'bg-red-500 text-white border border-red-600';
    case 'vencendo': return 'bg-yellow-100 text-yellow-700 border border-yellow-200';
    default: return 'bg-green-100 text-green-700 border border-green-200';
  }
}

function getStatusLabel(status: ReturnType<typeof getStatus>) {
  switch (status) {
    case 'critico': return 'Crítico';
    case 'baixo': return 'Baixo';
    case 'vencido': return 'Vencido';
    case 'vencendo': return 'Vencendo';
    default: return 'OK';
  }
}

function formatarDataHoraHistorico(value?: string) {
  if (!value) return '-';
  const data = new Date(value);
  if (Number.isNaN(data.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(data);
}

function formatarDataCurta(value?: string) {
  if (!value) return '-';
  const data = new Date(`${value}T00:00:00`);
  if (Number.isNaN(data.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(data);
}

function getNomeActor(evento: EstoqueHistoricoEvento) {
  return evento.actor?.name || evento.actor?.email || 'Usuário não identificado';
}

function getIniciaisColaborador(nome?: string) {
  if (!nome) return 'US';
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'US';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

function getCorAvatarColaborador(nome?: string) {
  const cores = [
    'bg-blue-100 text-blue-700 border-blue-200',
    'bg-indigo-100 text-indigo-700 border-indigo-200',
    'bg-emerald-100 text-emerald-700 border-emerald-200',
    'bg-purple-100 text-purple-700 border-purple-200',
    'bg-rose-100 text-rose-700 border-rose-200',
    'bg-amber-100 text-amber-700 border-amber-200',
    'bg-teal-100 text-teal-700 border-teal-200',
    'bg-cyan-100 text-cyan-700 border-cyan-200',
  ];
  if (!nome) return cores[0];
  let hash = 0;
  for (let i = 0; i < nome.length; i++) {
    hash = nome.charCodeAt(i) + ((hash << 5) - hash);
  }
  return cores[Math.abs(hash) % cores.length];
}

function getBadgeTipoEvento(evento: EstoqueHistoricoEvento) {
  if (evento.type === 'estoque_entrada_registrada' || evento.movimento === 'entrada') {
    return {
      label: 'Entrada de Materiais',
      tag: 'Entrada',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      iconBg: 'bg-emerald-100 text-emerald-600',
      icon: '📥',
      tipo: 'entrada' as const,
    };
  }
  if (evento.movimento === 'saida') {
    return {
      label: 'Saída / Baixa de Estoque',
      tag: 'Saída / Baixa',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      iconBg: 'bg-rose-100 text-rose-600',
      icon: '📤',
      tipo: 'saida' as const,
    };
  }
  if (evento.type === 'estoque_produto_excluido') {
    return {
      label: 'Exclusão de Produto',
      tag: 'Exclusão',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      iconBg: 'bg-amber-100 text-amber-700',
      icon: '🗑️',
      tipo: 'exclusao' as const,
    };
  }
  if (evento.type === 'estoque_lote_atualizado' || evento.movimento === 'ajuste' || evento.origem === 'inventario') {
    return {
      label: 'Ajuste / Inventário',
      tag: 'Ajuste / Lote',
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      iconBg: 'bg-blue-100 text-blue-600',
      icon: '⚙️',
      tipo: 'ajuste' as const,
    };
  }
  return {
    label: 'Ação no Estoque',
    tag: 'Ação',
    badgeClass: 'bg-gray-50 text-gray-700 border-gray-200',
    iconBg: 'bg-gray-100 text-gray-600',
    icon: '📋',
    tipo: 'outro' as const,
  };
}

function getMensagemHistorico(evento: EstoqueHistoricoEvento) {
  const actor = getNomeActor(evento);
  const hora = formatarDataHoraHistorico(evento.at);
  const qtdItens = evento.totalProdutos || (Array.isArray(evento.itens) ? evento.itens.length : 0);
  if (evento.type === 'estoque_entrada_registrada') {
    return `${actor} fez o anexo de ${qtdItens} produto(s) às ${hora}.`;
  }
  if (evento.type === 'estoque_movimentacao_registrada') {
    return `${actor} registrou uma movimentação de ${evento.movimento || 'estoque'} às ${hora}.`;
  }
  if (evento.type === 'estoque_produto_excluido') {
    return `${actor} excluiu 1 produto do estoque às ${hora}.`;
  }
  if (evento.type === 'estoque_lote_atualizado') {
    return `${actor} atualizou ${qtdItens} produto(s) no estoque às ${hora}.`;
  }
  return `${actor} realizou uma ação no estoque às ${hora}.`;
}

const ptBrCollator = new Intl.Collator('pt-BR');

function lerProdutosCacheLocal(storageKey: string): Produto[] | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((p): p is Produto => Boolean(p && typeof p === 'object' && p.id))
      .sort((a, b) => ptBrCollator.compare(a.nome || '', b.nome || ''));
  } catch (e) {
    console.error('[LocalStorage] Erro ao parsear dados:', e);
    return null;
  }
}

function compactarProdutoParaCache(p: Produto): Produto {
  const nfe = p.nfeDetails;
  const nfeCompacto = nfe
    ? ({
      codigo: nfe.codigo,
      nome: nfe.nome,
      unidade: nfe.unidade,
      qtdPorApresentacao: nfe.qtdPorApresentacao,
      unidadesPorConteudo: nfe.unidadesPorConteudo,
      valorUnitario: nfe.valorUnitario,
      lote: nfe.lote,
      validade: nfe.validade,
      classificacao: nfe.classificacao,
      grupoId: nfe.grupoId,
      fornecedor: nfe.fornecedor,
      localizacao: nfe.localizacao,
      notaFiscal: nfe.notaFiscal,
      dataRecebimento: nfe.dataRecebimento,
      aprovacaoUso: nfe.aprovacaoUso,
    } as ProdutoLeitura)
    : undefined;

  return {
    id: p.id,
    codigo: p.codigo || '',
    nome: p.nome || '',
    categoria: p.categoria || '',
    classificacao: p.classificacao,
    grupoId: p.grupoId,
    lote: p.lote || '',
    localizacao: p.localizacao || '',
    qtdDisponivel: Number(p.qtdDisponivel ?? 0) || 0,
    qtdReservada: Number(p.qtdReservada ?? 0) || 0,
    validade: p.validade || '',
    fornecedor: p.fornecedor || '',
    unidade: p.unidade || 'UN',
    ...(nfeCompacto ? { nfeDetails: nfeCompacto } : {}),
  };
}

function salvarProdutosCacheLocal(storageKey: string, lista: Produto[]): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    // Salva diretamente em formato compacto para reduzir 70-85% do tamanho e evitar travamentos de JSON.stringify na Main Thread
    const listaCompacta = lista.map(compactarProdutoParaCache);
    localStorage.setItem(storageKey, JSON.stringify(listaCompacta));
    return true;
  } catch (errCompact) {
    console.warn(
      `[EstoqueCentral] Cota de localStorage excedida ao salvar "${storageKey}". A persistência continuará no servidor.`,
      errCompact,
    );
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignora erro ao remover cache antigo
    }
    return false;
  }
}

export default function EstoqueCentral({ unidadeSlug, unidadeNome }: EstoqueCentralProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const isUnidade = Boolean(unidadeSlug);
  const session = getSession();
  const matrizStorageScope = String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
  const queueScope = isUnidade ? 'unidade' : 'matriz';
  const storageKey = isUnidade ? `estoque-unidade-${unidadeSlug}-produtos` : `${STORAGE_KEY}:${matrizStorageScope}`;
  const produtosPath = isUnidade ? `/estoque-unidade/${unidadeSlug}` : '/produtos';
  const produtosLotePath = isUnidade ? `/estoque-unidade/${unidadeSlug}/lote` : '/produtos/lote';
  const produtosMovimentarPath = isUnidade ? `/estoque-unidade/${unidadeSlug}/movimentar` : '/produtos/movimentar';
  const voltarPath = isUnidade ? `/dashboard-unidade/${unidadeSlug}` : '/app';
  const [itensBloqueadosIds, setItensBloqueadosIds] = useState<string[]>([]);
  const movimentacaoLockRef = useRef(false);
  const tituloPagina = isUnidade ? `Estoque da Unidade` : 'Estoque Central';
  const subtituloPagina = isUnidade
    ? `Controle total dos materiais de ${unidadeNome || unidadeSlug || 'unidade'}`
    : 'Controle total dos materiais da matriz';
  const [produtos, setProdutos] = useState<Produto[]>(() => lerProdutosCacheLocal(storageKey) || []);
  const [loading, setLoading] = useState<boolean>(() => {
    if (!isUnidade) return false;
    const cached = lerProdutosCacheLocal(storageKey);
    return !(cached && cached.length > 0);
  });
  const [estoqueBuscado, setEstoqueBuscado] = useState<boolean>(() => isUnidade);
  const [buscandoEstoque, setBuscandoEstoque] = useState<boolean>(false);
  const estoqueBuscadoRef = useRef<boolean>(estoqueBuscado);
  estoqueBuscadoRef.current = estoqueBuscado;
  const [atualizandoServidor, setAtualizandoServidor] = useState(false);
  const [catalogoConfig, setCatalogoConfig] = useState<EstoqueConfiguracao | null>(null);
  const [catalogoLoading, setCatalogoLoading] = useState(false);

  const gruposPersonalizadosDisponiveis = useMemo(
    () =>
      [...(catalogoConfig?.grupos || [])].sort((a, b) =>
        String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'),
      ),
    [catalogoConfig?.grupos],
  );

  const gruposMapPorId = useMemo(() => {
    const map = new Map<string, EstoqueGrupo>();
    for (const g of catalogoConfig?.grupos || []) {
      if (g.id) map.set(g.id, g);
    }
    return map;
  }, [catalogoConfig?.grupos]);

  const itensConfiguracaoLookup = useMemo(
    () => buildEstoqueItemLookup(catalogoConfig?.itens || []),
    [catalogoConfig?.itens],
  );

  const getUnidadeProduto = useCallback(
    (produto: Produto) => {
      const grupoId = getProdutoGrupoId(produto, itensConfiguracaoLookup, gruposPersonalizadosDisponiveis);
      const grupoObj = grupoId ? gruposMapPorId.get(grupoId) : undefined;
      return grupoObj?.unidade || produto.unidade || 'UN';
    },
    [itensConfiguracaoLookup, gruposPersonalizadosDisponiveis, gruposMapPorId],
  );
  const [canManageStock, setCanManageStock] = useState(true);
  const [search, setSearch] = useState('');
  const [filtroClassificacao, setFiltroClassificacao] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState('');
  const [searchAplicada, setSearchAplicada] = useState('');
  const [filtroClassificacaoAplicada, setFiltroClassificacaoAplicada] = useState('');
  const [filtroGrupoAplicado, setFiltroGrupoAplicado] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const classificacaoInputRef = useRef<HTMLInputElement | null>(null);
  const grupoInputRef = useRef<HTMLInputElement | null>(null);
  const syncCentralFilterInputs = useCallback((nextSearch: string, nextClassif: string, nextGrupo: string) => {
    if (searchInputRef.current) searchInputRef.current.value = nextSearch;
    if (classificacaoInputRef.current) classificacaoInputRef.current.value = nextClassif;
    if (grupoInputRef.current) grupoInputRef.current.value = nextGrupo;
  }, []);
  const [statusFiltro, setStatusFiltro] = useState('Todos');
  const [abaAtiva, setAbaAtiva] = useState<AbaEstoque>(() => {
    return normalizarAbaEstoque(searchParams.get('aba'));
  });
  const abaNavegadaRef = useRef<AbaEstoque | null>(null);
  const [abaResumoAtiva, setAbaResumoAtiva] = useState<'reposicao' | 'validade'>(() => {
    const sub = searchParams.get('subaba');
    const stateSub = (location.state as { abaResumo?: string } | null)?.abaResumo;
    return sub === 'validade' || sub === 'vencidos' || stateSub === 'validade' ? 'validade' : 'reposicao';
  });
  useEffect(() => {
    const sub = searchParams.get('subaba');
    const stateSub = (location.state as { abaResumo?: string } | null)?.abaResumo;
    if (sub === 'validade' || sub === 'vencidos' || stateSub === 'validade') {
      setAbaResumoAtiva('validade');
    }
  }, [searchParams, location.state]);
  const [modal, setModal] = useState<ModalTipo>(null);
  const [inspecaoModalAberta, setInspecaoModalAberta] = useState(false);
  const [produtoSelecionado, setProdutoSelecionado] = useState<Produto | null>(null);
  const [movCodigo, setMovCodigo] = useState('');
  const [movQtd, setMovQtd] = useState(1);
  const [movTipo, setMovTipo] = useState<MovTipo>('entrada');
  const [movJustificativa, setMovJustificativa] = useState('');

  // Estado para modal de saída do estoque (com suporte a múltiplos itens e conferência)
  const [saidaProdutoId, setSaidaProdutoId] = useState('');
  const [saidaFiltroTexto, setSaidaFiltroTexto] = useState('');
  const [saidaDropdownAberto, setSaidaDropdownAberto] = useState(false);
  const [saidaQtd, setSaidaQtd] = useState(1);
  const [saidaModoUnidade, setSaidaModoUnidade] = useState<'disponivel' | 'apresentacao'>('disponivel');
  const [saidaMotivo, setSaidaMotivo] = useState<'validade' | 'avaria' | 'uso_interno' | 'envio_unidade' | 'outro'>('uso_interno');
  const [saidaUnidadeDestino, setSaidaUnidadeDestino] = useState('');
  const [unidadesLista, setUnidadesLista] = useState<UnidadeResumo[]>([]);
  const [saidaObservacao, setSaidaObservacao] = useState('');
  const [saidaMensagemErro, setSaidaMensagemErro] = useState('');
  const [processandoSaida, setProcessandoSaida] = useState(false);
  const [statusProcessamentoSaida, setStatusProcessamentoSaida] = useState('');

  // Novos estados para a lista de múltiplos itens e etapas
  const [itensSaidaLote, setItensSaidaLote] = useState<ItemSaidaLote[]>([]);
  const [saidaEtapa, setSaidaEtapa] = useState<'edicao' | 'conferencia'>('edicao');

  const [modalConfirmacaoSaida, setModalConfirmacaoSaida] = useState<{
    itens: Array<{
      id: string;
      codigo: string;
      nome: string;
      lote?: string;
      validade?: string;
      classificacao?: string;
      unidade: string;
      quantidadeBaixada: number;
      quantidadeAnterior: number;
      quantidadeAtual: number;
    }>;
    produto: {
      id: string;
      codigo: string;
      nome: string;
      lote?: string;
      validade?: string;
      classificacao?: string;
      unidade: string;
    };
    quantidadeBaixada: number;
    quantidadeAnterior: number;
    quantidadeAtual: number;
    motivoRotulo: string;
    unidadeDestinoNome?: string;
    observacao?: string;
    dataHora: string;
  } | null>(null);

  useEffect(() => {
    listarUnidades()
      .then((data) => {
        if (Array.isArray(data)) {
          setUnidadesLista(data);
        }
      })
      .catch(() => { });
  }, []);

  const montarItemSaida = (
    prod: Produto,
    qtd: number,
    modo: 'disponivel' | 'apresentacao',
  ): ItemSaidaLote | null => {
    if (!prod || qtd <= 0) return null;
    const porApres = Number(((prod as any)?.qtdPorApresentacao ?? (prod.nfeDetails as any)?.qtdPorApresentacao) || 1);
    const unConteudoRaw = String(((prod as any)?.unidadesPorConteudo ?? (prod.nfeDetails as any)?.unidadesPorConteudo) || '').trim();
    const unNorm = normalizarUnidadeConteudo(unConteudoRaw);
    const unConteudoLabel = unNorm === 'ML' ? 'mL' : (unNorm || unConteudoRaw || getUnidadeProduto(prod));
    const unPrincipal = getUnidadeProduto(prod);
    const isModoDisponivel = modo === 'disponivel' || porApres <= 1;
    const maxDisponivel = isModoDisponivel
      ? prod.qtdDisponivel
      : (porApres > 1 ? Math.round(prod.qtdDisponivel * porApres) : prod.qtdDisponivel);
    const unExibida = isModoDisponivel ? unPrincipal : unConteudoLabel;

    let novaQtdDisponivel: number;
    let qtdItensConteudo: number;
    let qtdEmbalagensPrincipal: number;

    if (isModoDisponivel) {
      qtdEmbalagensPrincipal = qtd;
      novaQtdDisponivel = Number(Math.max(0, prod.qtdDisponivel - qtd).toFixed(4));
      qtdItensConteudo = porApres > 1 ? Math.round(qtd * porApres) : qtd;
    } else {
      qtdItensConteudo = qtd;
      const totalItensAtual = porApres > 1 ? Math.round(prod.qtdDisponivel * porApres) : prod.qtdDisponivel;
      const novoTotalItens = Math.max(0, totalItensAtual - qtd);
      novaQtdDisponivel = porApres > 1 ? Number((novoTotalItens / porApres).toFixed(4)) : novoTotalItens;
      qtdEmbalagensPrincipal = porApres > 1 ? Number((qtd / porApres).toFixed(4)) : qtd;
    }

    return {
      idTemp: `item_${prod.id}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      produtoId: prod.id,
      produto: prod,
      quantidade: qtd,
      modoUnidade: modo,
      unidadeExibida: unExibida,
      porApres,
      unConteudoLabel,
      unPrincipal,
      isModoDisponivel,
      maxDisponivel,
      novoSaldoCalculado: isModoDisponivel ? novaQtdDisponivel : Math.max(0, maxDisponivel - qtd),
      qtdItensConteudo,
      qtdEmbalagensPrincipal,
      novaQtdDisponivel,
    };
  };

  const abrirModalSaida = (produtoId?: string) => {
    const idPadrao = produtoId || (produtos.length > 0 ? produtos[0].id : '');
    setSaidaProdutoId(idPadrao);
    setSaidaFiltroTexto('');
    setSaidaDropdownAberto(false);
    setSaidaModoUnidade('disponivel');
    setSaidaQtd(1);
    setSaidaMotivo('uso_interno');
    setSaidaUnidadeDestino('');
    setSaidaObservacao('');
    setSaidaMensagemErro('');
    setItensSaidaLote([]);
    setSaidaEtapa('edicao');
    listarUnidades()
      .then((data) => {
        if (Array.isArray(data)) {
          setUnidadesLista(data);
        }
      })
      .catch(() => { });
    setModal('saida');
  };

  const adicionarItemSaidaLote = () => {
    const prod = produtos.find(p => (p.id === saidaProdutoId || p.codigo === saidaProdutoId) && (p.qtdDisponivel || 0) > 0);
    if (!prod) {
      setSaidaMensagemErro('Selecione um produto disponível antes de adicionar.');
      return;
    }
    if (saidaQtd <= 0) {
      setSaidaMensagemErro('A quantidade a baixar deve ser maior que zero.');
      return;
    }

    const item = montarItemSaida(prod, saidaQtd, saidaModoUnidade);
    if (!item) return;

    if (item.quantidade > item.maxDisponivel) {
      setSaidaMensagemErro(`Quantidade informada (${item.quantidade} ${item.unidadeExibida}) é maior do que o total disponível (${item.maxDisponivel} ${item.unidadeExibida}).`);
      return;
    }

    setItensSaidaLote((prev) => {
      const idxExistente = prev.findIndex(it => it.produtoId === prod.id && it.modoUnidade === saidaModoUnidade);
      if (idxExistente >= 0) {
        const itemAtual = prev[idxExistente];
        const novaQtdTotal = Math.min(itemAtual.maxDisponivel, itemAtual.quantidade + item.quantidade);
        const itemAtualizado = montarItemSaida(prod, novaQtdTotal, saidaModoUnidade);
        if (!itemAtualizado) return prev;
        return prev.map((it, idx) => idx === idxExistente ? itemAtualizado : it);
      }
      return [...prev, item];
    });

    setSaidaMensagemErro('');
    setSaidaFiltroTexto('');
    setSaidaDropdownAberto(false);
  };

  const removerItemSaidaLote = (idTemp: string) => {
    setItensSaidaLote((prev) => prev.filter(it => it.idTemp !== idTemp));
  };

  const atualizarQtdItemSaidaLote = (idTemp: string, novaQtd: number) => {
    setItensSaidaLote((prev) => {
      return prev.map((it) => {
        if (it.idTemp !== idTemp) return it;
        const qtdSegura = Math.max(1, Math.min(it.maxDisponivel, novaQtd));
        const itemAtualizado = montarItemSaida(it.produto, qtdSegura, it.modoUnidade);
        return itemAtualizado || it;
      });
    });
  };

  const avancarParaConferencia = () => {
    setSaidaMensagemErro('');

    let itensParaProcessar: ItemSaidaLote[] = [...itensSaidaLote];
    const prodAtual = produtos.find(p => (p.id === saidaProdutoId || p.codigo === saidaProdutoId) && (p.qtdDisponivel || 0) > 0);

    // Se a lista estiver vazia E houver produto selecionado com quantidade válida, adiciona automaticamente à lista
    if (itensParaProcessar.length === 0 && prodAtual && saidaQtd > 0) {
      const itemAtual = montarItemSaida(prodAtual, saidaQtd, saidaModoUnidade);
      if (itemAtual) {
        itensParaProcessar = [itemAtual];
        setItensSaidaLote(itensParaProcessar);
      }
    }

    if (itensParaProcessar.length === 0) {
      setSaidaMensagemErro('Selecione e adicione ao menos um produto válido para conferência.');
      return;
    }

    for (const it of itensParaProcessar) {
      if (it.quantidade <= 0) {
        setSaidaMensagemErro(`A quantidade para o produto "${it.produto.nome}" deve ser maior que zero.`);
        return;
      }
      if (it.quantidade > it.maxDisponivel) {
        setSaidaMensagemErro(`Quantidade informada (${it.quantidade} ${it.unidadeExibida}) para "${it.produto.nome}" excede o disponível (${it.maxDisponivel} ${it.unidadeExibida}).`);
        return;
      }
    }

    if (saidaMotivo === 'envio_unidade' && !String(saidaUnidadeDestino || '').trim()) {
      setSaidaMensagemErro('Selecione a unidade de destino para o envio.');
      return;
    }
    if (saidaMotivo === 'outro' && !String(saidaObservacao || '').trim()) {
      setSaidaMensagemErro('A observação é obrigatória ao selecionar o motivo "Outro".');
      return;
    }

    setSaidaEtapa('conferencia');
  };

  const salvarSaidaEstoque = async () => {
    setSaidaMensagemErro('');

    let itensParaProcessar: ItemSaidaLote[] = [...itensSaidaLote];
    const prodAtual = produtos.find(p => (p.id === saidaProdutoId || p.codigo === saidaProdutoId) && (p.qtdDisponivel || 0) > 0);

    // Se a lista estiver vazia E houver produto selecionado com quantidade válida, usa o produto do formulário
    if (itensParaProcessar.length === 0 && prodAtual && saidaQtd > 0) {
      const itemAtual = montarItemSaida(prodAtual, saidaQtd, saidaModoUnidade);
      if (itemAtual) {
        itensParaProcessar.push(itemAtual);
      }
    }

    if (itensParaProcessar.length === 0) {
      setSaidaMensagemErro('Selecione e adicione ao menos um produto válido para dar saída.');
      return;
    }

    for (const it of itensParaProcessar) {
      if (it.quantidade <= 0) {
        setSaidaMensagemErro(`A quantidade para o produto "${it.produto.nome}" deve ser maior que zero.`);
        return;
      }
      if (it.quantidade > it.maxDisponivel) {
        setSaidaMensagemErro(`Quantidade informada (${it.quantidade} ${it.unidadeExibida}) para "${it.produto.nome}" excede o disponível (${it.maxDisponivel} ${it.unidadeExibida}).`);
        return;
      }
    }

    if (saidaMotivo === 'envio_unidade' && !String(saidaUnidadeDestino || '').trim()) {
      setSaidaMensagemErro('Selecione a unidade de destino para o envio.');
      return;
    }
    if (saidaMotivo === 'outro' && !String(saidaObservacao || '').trim()) {
      setSaidaMensagemErro('A observação é obrigatória ao selecionar o motivo "Outro".');
      return;
    }

    try {
      setProcessandoSaida(true);
      setStatusProcessamentoSaida(`Bloqueando ${itensParaProcessar.length} item(ns) no estoque atual para baixa...`);

      const destinoObj = unidadesLista.find(
        (u) => u.slug === saidaUnidadeDestino || u.id === saidaUnidadeDestino || u.nome === saidaUnidadeDestino,
      );
      const slugUnidadeDestino = String(destinoObj?.slug || saidaUnidadeDestino || '').trim();
      const nomeUnidadeDestino = String(destinoObj?.nome || saidaUnidadeDestino || '').trim();

      const motivoRotuloMap: Record<string, string> = {
        validade: 'Baixa por Validade / Vencimento',
        avaria: 'Baixa por Avaria / Perda',
        uso_interno: 'Uso Interno / Consumo Próprio',
        envio_unidade: `Envio a Unidade (${nomeUnidadeDestino})`,
        outro: 'Outro motivo',
      };

      const motivoRotulo = motivoRotuloMap[saidaMotivo] || saidaMotivo;

      // Agrupa a quantidade de baixa por produtoId (em unidades de qtdDisponivel) para movimento atômico com lock
      const movimentosCentralMap = new Map<string, { id: string; quantidade: number }>();
      for (const it of itensParaProcessar) {
        const qtdBaixaEstoque = it.isModoDisponivel ? it.quantidade : it.qtdEmbalagensPrincipal;
        const prev = movimentosCentralMap.get(it.produtoId);
        movimentosCentralMap.set(it.produtoId, {
          id: it.produtoId,
          quantidade: Number((((prev?.quantidade || 0) + qtdBaixaEstoque)).toFixed(4)),
        });
      }
      const movimentosCentral = Array.from(movimentosCentralMap.values());

      const itensAudit = itensParaProcessar.map((it) => {
        const qtdBaixaEstoque = it.isModoDisponivel ? it.quantidade : it.qtdEmbalagensPrincipal;
        return {
          id: it.produto.id,
          codigo: it.produto.codigo,
          nome: it.produto.nome,
          classificacao: it.produto.classificacao,
          quantidade: it.quantidade,
          quantidadeEstoque: qtdBaixaEstoque,
          quantidadeAnterior: it.maxDisponivel,
          quantidadeAtual: it.novoSaldoCalculado,
          unidade: it.unidadeExibida,
          lote: it.produto.lote,
          validade: it.produto.validade,
        };
      });

      const justificativaFormatada = [
        `Motivo: ${motivoRotulo}`,
        `Baixa: ${itensParaProcessar.length} produto(s) (${itensParaProcessar.reduce((acc, it) => acc + it.quantidade, 0)} unidades)`,
        saidaMotivo === 'envio_unidade' && nomeUnidadeDestino ? `Destino: ${nomeUnidadeDestino}` : '',
        saidaObservacao ? `Obs: ${saidaObservacao}` : '',
      ].filter(Boolean).join(' | ');

      // 1. Bloqueia os itens no estoque atual, retira atomicamente e reafirma a quantidade no servidor
      const { resultados: resultadosCentral, listaReafirmada } = await executarMovimentacaoComBloqueioEReafirmacao({
        operacao: 'saida',
        movimentos: movimentosCentral,
        audit: {
          type: 'movimentacao',
          movimento: 'saida',
          produtoId: itensParaProcessar[0].produto.id,
          quantidade: itensParaProcessar.reduce((acc, it) => acc + it.quantidade, 0),
          quantidadeAnterior: itensParaProcessar[0].maxDisponivel,
          quantidadeAtual: itensParaProcessar[0].novoSaldoCalculado,
          justificativa: justificativaFormatada,
          itens: itensAudit,
        },
        onStatus: (msg) => setStatusProcessamentoSaida(msg),
      });

      const resultadosCentralPorId = new Map(resultadosCentral.map((r) => [r.id, r]));

      // 2. Se for envio para unidade, credita atomicamente no estoque da unidade de destino com bloqueio e reafirmação
      if (saidaMotivo === 'envio_unidade' && slugUnidadeDestino) {
        setStatusProcessamentoSaida(`Bloqueando e creditando ${itensParaProcessar.length} item(ns) no estoque de ${nomeUnidadeDestino}...`);

        const sanitizarPatchUnidade = (prod: Produto): Record<string, unknown> => {
          const { qtdMinima: _qtdMinima, qtdDisponivel: _qtdDisponivel, ...rest } = (prod || {}) as any;
          const idVal =
            String(rest.id || '').trim() ||
            criarIdEstoque(String(rest.codigo || ''), String(rest.lote || ''), String(rest.validade || ''));
          const limpo: any = {
            ...rest,
            id: idVal,
            nome: String(rest.nome || 'Produto sem nome').trim().slice(0, 500),
            qtdReservada: Math.max(0, Number(rest.qtdReservada ?? 0) || 0),
          };
          for (const numField of ['qtd', 'quantidade', 'qtdPorApresentacao', 'valorUnitario', 'valorTotal']) {
            if (limpo[numField] === undefined || limpo[numField] === null || limpo[numField] === '') {
              delete limpo[numField];
              continue;
            }
            const rawStr = String(limpo[numField]).trim().replace(',', '.');
            const parsed = Number(rawStr);
            if (!Number.isFinite(parsed) || parsed < 0) {
              delete limpo[numField];
            } else {
              limpo[numField] = parsed;
            }
          }
          return limpo;
        };

        const movimentosUnidadeMap = new Map<string, { id: string; quantidade: number; produtoPatch: Record<string, unknown> }>();
        for (const it of itensParaProcessar) {
          const prodBase = it.produto;
          const unApres = Number(((prodBase as any)?.qtdPorApresentacao ?? (prodBase.nfeDetails as any)?.qtdPorApresentacao) || 1);
          const qtdAdicional = it.isModoDisponivel
            ? it.quantidade
            : (unApres > 1 ? Number((it.quantidade / unApres).toFixed(4)) : it.quantidade);
          const prev = movimentosUnidadeMap.get(prodBase.id);
          movimentosUnidadeMap.set(prodBase.id, {
            id: prodBase.id,
            quantidade: Number((((prev?.quantidade || 0) + qtdAdicional)).toFixed(4)),
            produtoPatch: sanitizarPatchUnidade(prodBase),
          });
        }

        const resumoItensTexto = itensParaProcessar
          .map((it) => `${it.produto.nome}: ${it.quantidade} ${it.unidadeExibida}`)
          .join(' | ');

        try {
          await executarMovimentacaoComBloqueioEReafirmacao({
            operacao: 'entrada',
            movimentos: Array.from(movimentosUnidadeMap.values()),
            pathMovimentar: `/estoque-unidade/${encodeURIComponent(slugUnidadeDestino)}/movimentar`,
            pathProdutosConsulta: `/estoque-unidade/${encodeURIComponent(slugUnidadeDestino)}`,
            atualizarEstadoLocal: false,
            audit: {
              type: 'movimentacao',
              movimento: 'entrada',
              motivo: `Transferência / Envio recebido da Matriz: ${itensParaProcessar.length} item(ns)`,
              justificativa: `Recebido da Matriz: ${resumoItensTexto}${saidaObservacao ? ` | Obs: ${saidaObservacao}` : ''}`,
              quantidade: itensParaProcessar.reduce((acc, it) => acc + it.quantidade, 0),
              unidadeDestino: nomeUnidadeDestino,
            },
            onStatus: (msg) => setStatusProcessamentoSaida(msg),
          });
        } catch (errUnidade: any) {
          // Compensa a baixa no estoque central caso o crédito na unidade falhe
          await executarMovimentacaoComBloqueioEReafirmacao({
            operacao: 'entrada',
            movimentos: movimentosCentral,
            audit: {
              type: 'movimentacao',
              movimento: 'entrada',
              justificativa: `Estorno automático: falha ao creditar unidade ${nomeUnidadeDestino}`,
            },
          }).catch(() => null);
          throw new Error(
            errUnidade?.data?.error ||
            errUnidade?.message ||
            `Não foi possível creditar o estoque da unidade ${nomeUnidadeDestino}.`,
          );
        }
      }

      const itensConfirmadosAudit = itensAudit.map((it) => {
        const res = resultadosCentralPorId.get(it.id);
        if (!res) return it;
        const origItem = itensParaProcessar.find((p) => p.produto.id === it.id);
        if (origItem && !origItem.isModoDisponivel && origItem.porApres > 1) {
          return {
            ...it,
            quantidadeAnterior: Math.round(res.saldoAnterior * origItem.porApres),
            quantidadeAtual: Math.round(res.saldoAtual * origItem.porApres),
          };
        }
        return {
          ...it,
          quantidadeAnterior: res.saldoAnterior,
          quantidadeAtual: res.saldoAtual,
        };
      });

      setStatusProcessamentoSaida('Reafirmando saldos e finalizando...');
      await carregarHistorico();

      const qtdTotalBaixada = itensParaProcessar.reduce((acc, it) => acc + it.quantidade, 0);

      setItensSaidaLote([]);
      setSaidaEtapa('edicao');
      if (listaReafirmada.length > 0) {
        setProdutos(listaReafirmada);
      }
      // Posiciona e atualiza a visão do sistema para o estoque imediatamente
      setEstoqueBuscado(true);
      trocarAba('estoque');
      setSearch('');
      setSearchAplicada('');
      setFiltroClassificacao('');
      setFiltroClassificacaoAplicada('');
      setFiltroGrupo('');
      setFiltroGrupoAplicado('');
      syncCentralFilterInputs('', '', '');
      setStatusFiltro('Todos');
      setProdutosDestaqueIds(itensParaProcessar.map((it) => it.produto.id));

      setModal(null);
      setProcessandoSaida(false);

      const primeiroConfirmado = itensConfirmadosAudit[0];

      setModalConfirmacaoSaida({
        itens: itensConfirmadosAudit,
        produto: {
          id: itensParaProcessar[0].produto.id,
          codigo: itensParaProcessar[0].produto.codigo,
          nome: itensParaProcessar[0].produto.nome,
          lote: itensParaProcessar[0].produto.lote,
          validade: itensParaProcessar[0].produto.validade,
          classificacao: itensParaProcessar[0].produto.classificacao,
          unidade: itensParaProcessar[0].unidadeExibida,
        },
        quantidadeBaixada: qtdTotalBaixada,
        quantidadeAnterior: primeiroConfirmado?.quantidadeAnterior ?? itensParaProcessar[0].maxDisponivel,
        quantidadeAtual: primeiroConfirmado?.quantidadeAtual ?? itensParaProcessar[0].novoSaldoCalculado,
        motivoRotulo,
        unidadeDestinoNome: nomeUnidadeDestino,
        observacao: saidaObservacao,
        dataHora: new Date().toLocaleString('pt-BR'),
      });
    } catch (err: any) {
      console.error('[salvarSaidaEstoque] Erro:', err);
      setProcessandoSaida(false);
      setSaidaMensagemErro(err?.data?.error || err?.message || 'Erro ao registrar a saída no estoque. Tente novamente.');
    }
  };

  // Estado para leitura de código de barras
  const [produtosLeitura, setProdutosLeitura] = useState<ProdutoLeitura[]>([]);
  const [pedidosRecebimentoPendentes, setPedidosRecebimentoPendentes] = useState<PedidoRecebimentoPendente[]>([]);
  const [pedidoRecebimentoSelecionadoId, setPedidoRecebimentoSelecionadoId] = useState('');
  const [etapaModalAdicionarProduto, setEtapaModalAdicionarProduto] = useState<1 | 2 | 3 | 4>(1);
  const [tabelaRecolhida, setTabelaRecolhida] = useState(false);
  const [etapa1MensagemErro, setEtapa1MensagemErro] = useState<string>('');
  const [etapa3MensagemErro, setEtapa3MensagemErro] = useState<string>('');
  const [grupoEditarGlobalId, setGrupoEditarGlobalId] = useState<string | null>(null);
  const abrirModalEditarGrupoPorId = (grupoId: string | null | undefined) => {
    if (!grupoId) return;
    setGrupoEditarGlobalId(grupoId);
    trocarAba('configuracoes');
  };
  const onGrupoAutoAbertoHandler = () => setGrupoEditarGlobalId(null);
  const [documentos, setDocumentos] = useState<DocumentoEntrada[]>([]);
  const [emitenteAtual, setEmitenteAtual] = useState<Emitente | undefined>();
  const [produtoDetalheSelecionado, setProdutoDetalheSelecionado] = useState<ProdutoLeitura | null>(null);
  const [produtoDetalheIndex, setProdutoDetalheIndex] = useState<number | null>(null);
  const [produtoDetalheEstoqueId, setProdutoDetalheEstoqueId] = useState<string | null>(null);
  const [inspecaoRecebimentoDraft, setInspecaoRecebimentoDraft] = useState<Partial<ProdutoLeitura> | null>(null);
  const [processandoEntrada, setProcessandoEntrada] = useState(false);
  const [statusProcessamentoEntrada, setStatusProcessamentoEntrada] = useState('');
  const [modalConfirmacaoEntrada, setModalConfirmacaoEntrada] = useState<{
    totalProdutos: number;
    totalItensConsolidado: number;
    novos: number;
    somados: number;
    fornecedor?: string;
    valorTotal: number;
    mensagemPendencia?: string;
    itens: Array<{
      codigo: string;
      nome: string;
      classificacao?: string;
      quantidade: number;
      quantidadeAnterior?: number;
      quantidadeAtual?: number;
      unidade: string;
      lote: string;
      validade: string;
    }>;
  } | null>(null);
  const [resumoCadastro, setResumoCadastro] = useState<{
    total: number;
    novos: number;
    somados: number;
    fornecedor?: string;
    totalItensConsolidado: number;
    totalItensOrigem: string;
    itens: Array<{
      codigo: string;
      nome: string;
      classificacao?: string;
      quantidade: number;
      quantidadeAnterior?: number;
      quantidadeAtual?: number;
      unidade: string;
      lote: string;
      validade: string;
    }>;
  } | null>(null);
  const [resumoImportacao, setResumoImportacao] = useState<{
    adicionados: number;
    mesclados: number;
    fornecedor?: string;
  } | null>(null);
  const [historico, setHistorico] = useState<EstoqueHistoricoEvento[]>([]);
  const [historicoLoading, setHistoricoLoading] = useState(() => isUnidade);
  const [historicoBuscado, setHistoricoBuscado] = useState<boolean>(() => isUnidade);
  const [buscandoHistorico, setBuscandoHistorico] = useState<boolean>(false);
  const [historicoErro, setHistoricoErro] = useState<string | null>(null);
  const [historicoSelecionado, setHistoricoSelecionado] = useState<EstoqueHistoricoEvento | null>(null);
  const [reconciliandoItemKey, setReconciliandoItemKey] = useState<string | null>(null);
  const [reconciliacaoFeedback, setReconciliacaoFeedback] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);
  const [ajusteManualItemKey, setAjusteManualItemKey] = useState<string | null>(null);
  const [ajusteManualValor, setAjusteManualValor] = useState<string>('');
  const [filtroEntradaReferencia, setFiltroEntradaReferencia] = useState<{
    eventoId?: string;
    dataHora?: string;
    fornecedor?: string;
    tipoEvento?: string;
    itens: EstoqueHistoricoItem[];
    produtosIds: string[];
    totalItens?: number;
  } | null>(null);
  const [produtosDestaqueIds, setProdutosDestaqueIds] = useState<string[]>([]);
  const [historicoFiltroColaborador, setHistoricoFiltroColaborador] = useState('Todos');
  const [historicoFiltroDataInicio, setHistoricoFiltroDataInicio] = useState('');
  const [historicoFiltroDataFim, setHistoricoFiltroDataFim] = useState('');
  const [historicoFiltroTipoAcao, setHistoricoFiltroTipoAcao] = useState('Todos');
  const [historicoBuscaTexto, setHistoricoBuscaTexto] = useState('');
  const [historicoFiltroColaboradorAplicado, setHistoricoFiltroColaboradorAplicado] = useState('Todos');
  const [historicoFiltroDataInicioAplicado, setHistoricoFiltroDataInicioAplicado] = useState('');
  const [historicoFiltroDataFimAplicado, setHistoricoFiltroDataFimAplicado] = useState('');
  const [historicoFiltroTipoAcaoAplicado, setHistoricoFiltroTipoAcaoAplicado] = useState('Todos');
  const [historicoBuscaTextoAplicada, setHistoricoBuscaTextoAplicada] = useState('');
  const [historicoBuscaInputTexto, setHistoricoBuscaInputTexto] = useState('');
  const [mostrarSugestoesHistorico, setMostrarSugestoesHistorico] = useState(false);
  const historicoBuscaInputRef = useRef<HTMLInputElement | null>(null);
  const [historicoAtalhoAtivo, setHistoricoAtalhoAtivo] = useState<'todos' | 'hoje' | '7dias' | '30dias' | 'mes'>('todos');
  const [pendingSyncCount, setPendingSyncCount] = useState(() => getPendingEstoqueSyncCount(queueScope, unidadeSlug));
  const [serverStatus, setServerStatus] = useState<'online' | 'degraded' | 'offline'>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  );
  const [syncingPending, setSyncingPending] = useState(false);
  const syncInFlightRef = useRef(false);

  const [mostrarFormManual, setMostrarFormManual] = useState(false);
  const [errosManual, setErrosManual] = useState<Record<string, string>>({});
  const [modalNovaClassificacaoAberto, setModalNovaClassificacaoAberto] = useState(false);
  const [novaClassificacao, setNovaClassificacao] = useState('');
  const [erroNovaClassificacao, setErroNovaClassificacao] = useState<string | null>(null);
  const [modalNovoGrupoAberto, setModalNovoGrupoAberto] = useState(false);
  const [novoGrupoDraft, setNovoGrupoDraft] = useState<EstoqueGrupo>(() => novoGrupoCadastro());
  const [erroNovoGrupo, setErroNovoGrupo] = useState<string | null>(null);
  const [formManual, setFormManual] = useState({
    codigo: '',
    nome: '',
    categoria: 'Coleta e Laboratório',
    classificacao: '',
    grupoId: '',
    fornecedor: '',
    localizacao: '',
    unidade: 'UN',
    quantidade: 1 as any,
    qtdPorApresentacao: '' as any,
    unidadesPorConteudo: 'UN',
    valorUnitario: undefined as number | undefined,
    precoUnitario: '',
    precoTotal: '',
    lote: '',
    validade: '',
    lotes: [{ quantidade: 1, lote: '', validade: '' }],
  });

  const refreshPendingSyncCount = () => {
    setPendingSyncCount(getPendingEstoqueSyncCount(queueScope, unidadeSlug));
  };

  const carregarPedidosRecebimentoPendentes = () => {
    setPedidosRecebimentoPendentes(listarPedidosRecebimentoPendentes());
  };

  const enqueueSyncRequest = ({
    kind,
    requestPath,
    method,
    body,
  }: {
    kind: 'lote' | 'movimentar' | 'delete_produto';
    requestPath: string;
    method: 'POST' | 'DELETE';
    body?: unknown;
  }) => {
    enqueuePendingEstoqueSync({
      kind,
      scope: queueScope,
      unidadeSlug,
      storageKey,
      requestPath,
      method,
      body,
    });
    refreshPendingSyncCount();
    setServerStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'degraded');
  };

  const recarregarPaginaAposMudanca = async () => {
    try {
      await Promise.allSettled([carregarProdutos(), carregarHistorico()]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
        window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      }
    } catch (e) {
      console.warn('[recarregarPaginaAposMudanca] Erro ao sincronizar:', e);
    }
  };

  const syncPendingQueue = async () => {
    if (syncInFlightRef.current) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setServerStatus('offline');
      refreshPendingSyncCount();
      return false;
    }

    syncInFlightRef.current = true;
    setSyncingPending(true);

    try {
      const pendingItems = listPendingEstoqueSyncs()
        .filter(
          (item) =>
            item.scope === queueScope &&
            String(item.unidadeSlug || '') === String(unidadeSlug || ''),
        )
        .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));

      const healthy = await pingSupabaseHealth();
      if (!healthy) {
        setServerStatus('degraded');
        refreshPendingSyncCount();
        return false;
      }

      if (pendingItems.length > 0) {
        for (const item of pendingItems) {
          try {
            await fetchSupabaseJson(
              item.requestPath,
              {
                method: item.method,
                body: item.body === undefined ? undefined : JSON.stringify(item.body),
              },
              { retries: 1, timeoutMs: 10_000 },
            );
            removePendingEstoqueSync(item.id);
          } catch (itemErr) {
            console.error('[EstoqueCentral] Erro ao sincronizar item pendente:', item, itemErr);
            if (isTransientSupabaseError(itemErr)) {
              setServerStatus('degraded');
              refreshPendingSyncCount();
              return false;
            }
            // Remove se não for transitório para não bloquear permanentemente a fila
            removePendingEstoqueSync(item.id);
          }
        }
      }

      refreshPendingSyncCount();
      await Promise.allSettled([carregarProdutos(), carregarHistorico(), carregarCatalogo()]);
      return true;
    } catch (err) {
      if (isTransientSupabaseError(err)) {
        setServerStatus('degraded');
        refreshPendingSyncCount();
        return false;
      }
      setServerStatus('degraded');
      refreshPendingSyncCount();
      return false;
    } finally {
      syncInFlightRef.current = false;
      setSyncingPending(false);
    }
  };

  const deletarProduto = async (produtoId: string) => {
    if (!canManageStock) return;
    if (confirm('Tem certeza que deseja deletar este produto?')) {
      const produtoExcluido = produtos.find(p => p.id === produtoId) || null;
      const novaLista = produtos.filter(p => p.id !== produtoId);
      setProdutos(novaLista);
      try {
        if (isUnidade) {
          await salvarLote(novaLista);
        } else {
          salvarProdutosCacheLocal(storageKey, novaLista);
          clearPendingEstoqueSyncKind(queueScope, 'lote', unidadeSlug);
          const deletePath = novaLista.length === 0
            ? '/produtos'
            : `/produtos/${encodeURIComponent(produtoId)}`;

          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            enqueueSyncRequest({
              kind: 'delete_produto',
              requestPath: deletePath,
              method: 'DELETE',
            });
          } else {
            await fetchSupabaseJson(deletePath, { method: 'DELETE' }, { retries: 2 });
            setServerStatus('online');
            clearPendingEstoqueSyncKind(queueScope, 'delete_produto', unidadeSlug);
          }
          refreshPendingSyncCount();
          await carregarHistorico();
        }
        setModal(null);
        setProdutoSelecionado(null);
        alert(`Produto ${produtoExcluido?.nome ? `"${produtoExcluido.nome}" ` : ''}deletado com sucesso!`);
        recarregarPaginaAposMudanca();
      } catch (err) {
        console.error('[estoque] Erro ao excluir produto:', err);
        setProdutos(produtos);
        alert('Não foi possível excluir o produto do estoque.');
      }
    }
  };

  useEffect(() => {
    const cacheLocal = lerProdutosCacheLocal(storageKey);
    if (cacheLocal && cacheLocal.length > 0) {
      setProdutos(cacheLocal);
      setLoading(false);
    }

    // Failsafe absoluto: garante que a tela nunca fique presa no spinner inicial
    const safetyTimer = setTimeout(() => {
      setLoading(false);
    }, 9_000);

    void carregarProdutos().finally(() => {
      clearTimeout(safetyTimer);
    });

    return () => {
      clearTimeout(safetyTimer);
    };
  }, [produtosPath, storageKey, isUnidade]);

  const carregarCatalogo = useCallback(async () => {
    try {
      setCatalogoLoading(true);
      const data = await listarConfiguracoesEstoque();
      setCatalogoConfig(data.configuracao || null);
      if (!isUnidade) {
        setCanManageStock(Boolean(data.permissions?.canManageStock));
      } else {
        setCanManageStock(true);
      }
    } catch {
      setCatalogoConfig(null);
      if (isUnidade) {
        setCanManageStock(true);
      }
    } finally {
      setCatalogoLoading(false);
    }
  }, [isUnidade]);

  useEffect(() => {
    void carregarCatalogo();
  }, [carregarCatalogo]);

  const historicoCarregadoKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (abaAtiva !== 'historico') return;
    const key = `${isUnidade ? 'u' : 'm'}:${unidadeSlug || ''}`;
    if (historicoCarregadoKeyRef.current === key) return;
    historicoCarregadoKeyRef.current = key;
    void Promise.allSettled([carregarProdutos(), carregarHistorico()]);
  }, [abaAtiva, isUnidade, unidadeSlug]);

  useEffect(() => {
    carregarPedidosRecebimentoPendentes();
  }, []);

  useEffect(() => {
    if (modal === 'leitura-codigo') {
      carregarPedidosRecebimentoPendentes();
    }
  }, [modal]);

  useEffect(() => {
    refreshPendingSyncCount();
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setServerStatus('online');
      void syncPendingQueue();
    };
    const handleOffline = () => {
      setServerStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (window.navigator.onLine) {
      if (getPendingEstoqueSyncCount(queueScope, unidadeSlug) > 0) {
        void syncPendingQueue();
      }
    } else {
      setServerStatus('offline');
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [queueScope, unidadeSlug, storageKey]);

  const carregarProdutosInFlightRef = useRef<Promise<void> | null>(null);

  const carregarProdutos = async () => {
    if (carregarProdutosInFlightRef.current) {
      return carregarProdutosInFlightRef.current;
    }

    const executar = async () => {
      const cacheLocal = lerProdutosCacheLocal(storageKey);
      if (cacheLocal && cacheLocal.length > 0 && produtos.length === 0) {
        setProdutos(cacheLocal);
        setLoading(false);
      }

      setAtualizandoServidor(true);
      try {
        let produtosServidor: Produto[] = [];
        let carregouDoServidor = false;
        try {
          const { data } = await fetchSupabaseJson<any>(produtosPath, undefined, {
            retries: 0,
            timeoutMs: 8_000,
          });
          produtosServidor = Array.isArray(data?.produtos) ? data.produtos : [];
          carregouDoServidor = true;
          setServerStatus('online');
          if (data?.permissions?.canManageStock !== undefined) {
            setCanManageStock(Boolean(data.permissions?.canManageStock));
          } else if (isUnidade) {
            setCanManageStock(true);
          }
        } catch (err) {
          const offline = typeof navigator !== 'undefined' && !navigator.onLine;
          setServerStatus(offline ? 'offline' : 'degraded');
          if (!isTransientSupabaseError(err)) {
            console.error('[EstoqueCentral] Erro ao buscar produtos:', err);
          }
          produtosServidor = [];
        }

        if (carregouDoServidor) {
          const fullList: Produto[] = produtosServidor.filter((p) => p && p.id);
          const ordenada = fullList.sort((a, b) => ptBrCollator.compare(a.nome || '', b.nome || ''));
          setProdutos(ordenada);
          salvarProdutosCacheLocal(storageKey, ordenada);
        } else if (cacheLocal) {
          setProdutos(cacheLocal);
        }

        refreshPendingSyncCount();

        if (carregouDoServidor && getPendingEstoqueSyncCount(queueScope, unidadeSlug) > 0) {
          void syncPendingQueue();
        }
      } catch (err) {
        console.error('[EstoqueCentral] Erro:', err);
        if (cacheLocal) {
          setProdutos(cacheLocal);
        }
      } finally {
        setLoading(false);
        setAtualizandoServidor(false);
        carregarProdutosInFlightRef.current = null;
      }
    };

    const promessa = executar();
    carregarProdutosInFlightRef.current = promessa;
    return promessa;
  };

  const handleBuscarEstoque = async () => {
    const nextSearch = searchInputRef.current ? searchInputRef.current.value : search;
    const nextClassif = classificacaoInputRef.current ? classificacaoInputRef.current.value : filtroClassificacao;
    const nextGrupo = grupoInputRef.current ? grupoInputRef.current.value : filtroGrupo;
    setSearch(nextSearch);
    setFiltroClassificacao(nextClassif);
    setFiltroGrupo(nextGrupo);
    setSearchAplicada(nextSearch);
    setFiltroClassificacaoAplicada(nextClassif);
    setFiltroGrupoAplicado(nextGrupo);
    setEstoqueBuscado(true);
    setBuscandoEstoque(true);
    try {
      await carregarProdutos();
    } finally {
      setBuscandoEstoque(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleAtualizacao = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void carregarCatalogo();
        void carregarProdutos();
      }, 150);
    };

    window.addEventListener('catalogo_configuracoes_atualizado', handleAtualizacao);
    window.addEventListener('produtos_estoque_atualizado', handleAtualizacao);
    window.addEventListener('estoque_atualizado', handleAtualizacao);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('catalogo_configuracoes_atualizado', handleAtualizacao);
      window.removeEventListener('produtos_estoque_atualizado', handleAtualizacao);
      window.removeEventListener('estoque_atualizado', handleAtualizacao);
    };
  }, [carregarCatalogo]);

  const carregarHistorico = async () => {
    try {
      setHistoricoLoading(true);
      setHistoricoErro(null);
      const eventos = await listarHistoricoEstoque(unidadeSlug);
      const eventosNormalizados = (Array.isArray(eventos) ? eventos : []).map((ev) => ({
        ...ev,
        itens: normalizarItensHistorico(ev?.itens),
      }));
      setHistorico(eventosNormalizados);
    } catch (err) {
      console.error('[historico] Erro ao carregar:', err);
      setHistorico([]);
      setHistoricoErro('Não foi possível carregar o histórico do estoque.');
    } finally {
      setHistoricoLoading(false);
    }
  };

  const aplicarAtalhoDataHistorico = (atalho: 'todos' | 'hoje' | '7dias' | '30dias' | 'mes') => {
    setHistoricoAtalhoAtivo(atalho);
    const hoje = new Date();
    const formatarISO = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dia = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${dia}`;
    };
    const hojeStr = formatarISO(hoje);

    if (atalho === 'todos') {
      setHistoricoFiltroDataInicio('');
      setHistoricoFiltroDataFim('');
    } else if (atalho === 'hoje') {
      setHistoricoFiltroDataInicio(hojeStr);
      setHistoricoFiltroDataFim(hojeStr);
    } else if (atalho === '7dias') {
      const d7 = new Date();
      d7.setDate(d7.getDate() - 6);
      setHistoricoFiltroDataInicio(formatarISO(d7));
      setHistoricoFiltroDataFim(hojeStr);
    } else if (atalho === '30dias') {
      const d30 = new Date();
      d30.setDate(d30.getDate() - 29);
      setHistoricoFiltroDataInicio(formatarISO(d30));
      setHistoricoFiltroDataFim(hojeStr);
    } else if (atalho === 'mes') {
      const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
      setHistoricoFiltroDataInicio(formatarISO(inicioMes));
      setHistoricoFiltroDataFim(hojeStr);
    }
  };

  const limparFiltrosHistorico = () => {
    setHistoricoFiltroColaborador('Todos');
    setHistoricoFiltroDataInicio('');
    setHistoricoFiltroDataFim('');
    setHistoricoFiltroTipoAcao('Todos');
    setHistoricoBuscaTexto('');
    setHistoricoFiltroColaboradorAplicado('Todos');
    setHistoricoFiltroDataInicioAplicado('');
    setHistoricoFiltroDataFimAplicado('');
    setHistoricoFiltroTipoAcaoAplicado('Todos');
    setHistoricoBuscaTextoAplicada('');
    if (historicoBuscaInputRef.current) {
      historicoBuscaInputRef.current.value = '';
    }
    setHistoricoBuscaInputTexto('');
    setMostrarSugestoesHistorico(false);
    setHistoricoAtalhoAtivo('todos');
    if (!isUnidade) {
      setHistoricoBuscado(false);
    }
  };

  const limparFiltrosEstoque = () => {
    setFiltroEntradaReferencia(null);
    setProdutosDestaqueIds([]);
    setSearch('');
    setSearchAplicada('');
    setFiltroClassificacao('');
    setFiltroClassificacaoAplicada('');
    setFiltroGrupo('');
    setFiltroGrupoAplicado('');
    setStatusFiltro('Todos');
    syncCentralFilterInputs('', '', '');
    if (!isUnidade) {
      setEstoqueBuscado(false);
    }
  };

  const handleBuscarHistorico = async () => {
    const buscaAtual = historicoBuscaInputRef.current ? historicoBuscaInputRef.current.value : historicoBuscaTexto;
    setHistoricoBuscaTexto(buscaAtual);
    setHistoricoFiltroColaboradorAplicado(historicoFiltroColaborador);
    setHistoricoFiltroDataInicioAplicado(historicoFiltroDataInicio);
    setHistoricoFiltroDataFimAplicado(historicoFiltroDataFim);
    setHistoricoFiltroTipoAcaoAplicado(historicoFiltroTipoAcao);
    setHistoricoBuscaTextoAplicada(buscaAtual);
    setHistoricoBuscado(true);
    setBuscandoHistorico(true);
    try {
      await Promise.allSettled([carregarProdutos(), carregarHistorico()]);
    } finally {
      setBuscandoHistorico(false);
    }
  };

  const colaboradoresHistorico = useMemo(() => {
    if (abaAtiva !== 'historico') return [];
    const mapa = new Map<string, { nome: string; email?: string; total: number }>();
    for (const ev of historico) {
      const nome = getNomeActor(ev);
      const key = nome.toLowerCase().trim();
      if (!mapa.has(key)) {
        mapa.set(key, { nome, email: ev.actor?.email, total: 1 });
      } else {
        mapa.get(key)!.total += 1;
      }
    }
    return Array.from(mapa.values()).sort((a, b) => ptBrCollator.compare(a.nome, b.nome));
  }, [abaAtiva, historico]);

  const historicoFiltroColaboradorEfetivo = isUnidade ? historicoFiltroColaborador : historicoFiltroColaboradorAplicado;
  const historicoFiltroDataInicioEfetivo = isUnidade ? historicoFiltroDataInicio : historicoFiltroDataInicioAplicado;
  const historicoFiltroDataFimEfetivo = isUnidade ? historicoFiltroDataFim : historicoFiltroDataFimAplicado;
  const historicoFiltroTipoAcaoEfetivo = isUnidade ? historicoFiltroTipoAcao : historicoFiltroTipoAcaoAplicado;
  const historicoBuscaTextoEfetiva = isUnidade ? historicoBuscaTexto : historicoBuscaTextoAplicada;

  const historicoFiltrado = useMemo(() => {
    if (abaAtiva !== 'historico' || (!isUnidade && !historicoBuscado)) return [];
    return historico.filter((ev) => {
      // 1. Filtro por Colaborador
      if (historicoFiltroColaboradorEfetivo !== 'Todos') {
        const nomeActor = getNomeActor(ev).toLowerCase().trim();
        if (nomeActor !== historicoFiltroColaboradorEfetivo.toLowerCase().trim()) {
          return false;
        }
      }

      // 2. Filtro por Data
      if (ev.at) {
        const dObj = new Date(ev.at);
        if (!Number.isNaN(dObj.getTime())) {
          const ano = dObj.getFullYear();
          const mes = String(dObj.getMonth() + 1).padStart(2, '0');
          const dia = String(dObj.getDate()).padStart(2, '0');
          const dataLocal = `${ano}-${mes}-${dia}`;

          if (historicoFiltroDataInicioEfetivo && dataLocal < historicoFiltroDataInicioEfetivo) {
            return false;
          }
          if (historicoFiltroDataFimEfetivo && dataLocal > historicoFiltroDataFimEfetivo) {
            return false;
          }
        }
      }

      // 3. Filtro por Tipo de Ação
      if (historicoFiltroTipoAcaoEfetivo !== 'Todos') {
        const infoTipo = getBadgeTipoEvento(ev);
        if (infoTipo.tipo !== historicoFiltroTipoAcaoEfetivo) {
          return false;
        }
      }

      // 4. Busca Textual
      if (historicoBuscaTextoEfetiva.trim()) {
        const termo = historicoBuscaTextoEfetiva.trim().toLowerCase();
        const msg = getMensagemHistorico(ev).toLowerCase();
        const fornecedor = String(ev.fornecedor || '').toLowerCase();
        const justificativa = String(ev.justificativa || '').toLowerCase();
        const autor = getNomeActor(ev).toLowerCase();
        const itensValidos = normalizarItensHistorico(ev.itens);
        const itensConcat = itensValidos
          .map((i) => {
            if (!i || typeof i !== 'object') return String(i || '');
            return `${i.nome || ''} ${i.codigo || ''} ${i.lote || ''} ${i.classificacao || ''}`;
          })
          .join(' ')
          .toLowerCase();

        const bateu = msg.includes(termo) ||
          fornecedor.includes(termo) ||
          justificativa.includes(termo) ||
          autor.includes(termo) ||
          String(ev.unidadeSlug || '').toLowerCase().includes(termo) ||
          itensConcat.includes(termo);

        if (!bateu) return false;
      }

      return true;
    });
  }, [
    abaAtiva,
    isUnidade,
    historicoBuscado,
    historico,
    historicoFiltroColaboradorEfetivo,
    historicoFiltroDataInicioEfetivo,
    historicoFiltroDataFimEfetivo,
    historicoFiltroTipoAcaoEfetivo,
    historicoBuscaTextoEfetiva,
  ]);

  const itensDisponiveisHistorico = useMemo(() => {
    if (abaAtiva !== 'historico') return [];
    return extrairNomesItensHistorico(historico);
  }, [abaAtiva, historico]);

  const sugestoesItensHistorico = useMemo(() => {
    const termo = historicoBuscaInputTexto.trim().toLowerCase();
    if (!termo) return itensDisponiveisHistorico.slice(0, 8);
    return itensDisponiveisHistorico
      .filter((nome) => nome.toLowerCase().includes(termo))
      .slice(0, 8);
  }, [itensDisponiveisHistorico, historicoBuscaInputTexto]);

  const resumoItemHistorico = useMemo(() => {
    if (abaAtiva !== 'historico' || !historicoBuscaTextoEfetiva.trim()) return null;
    return calcularResumoItemHistorico(historicoFiltrado, historicoBuscaTextoEfetiva);
  }, [abaAtiva, historicoFiltrado, historicoBuscaTextoEfetiva]);

  const resumoUnidadesMesHistorico = useMemo(() => {
    if (abaAtiva !== 'historico' || historicoBuscaTextoEfetiva.trim()) return null;
    const temFiltroData = Boolean(historicoFiltroDataInicioEfetivo || historicoFiltroDataFimEfetivo);
    if (temFiltroData) {
      const inicio = historicoFiltroDataInicioEfetivo
        ? historicoFiltroDataInicioEfetivo.split('-').reverse().join('/')
        : '';
      const fim = historicoFiltroDataFimEfetivo
        ? historicoFiltroDataFimEfetivo.split('-').reverse().join('/')
        : '';
      const periodoLabel = inicio && fim
        ? `Período: ${inicio} até ${fim}`
        : inicio
          ? `A partir de ${inicio}`
          : `Até ${fim}`;
      return {
        resumo: calcularResumoMensalUnidadesEMatriz(historicoFiltrado),
        periodoLabel,
      };
    }

    const agora = new Date();
    const mesAtualPrefix = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
    const mesAtualLabel = `Mês atual (${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()})`;
    const eventosMesAtual = historicoFiltrado.filter((ev) => {
      if (!ev.at) return false;
      const d = new Date(ev.at);
      if (Number.isNaN(d.getTime())) return false;
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return ym === mesAtualPrefix;
    });

    return {
      resumo: calcularResumoMensalUnidadesEMatriz(eventosMesAtual),
      periodoLabel: mesAtualLabel,
    };
  }, [
    abaAtiva,
    historicoBuscaTextoEfetiva,
    historicoFiltrado,
    historicoFiltroDataInicioEfetivo,
    historicoFiltroDataFimEfetivo,
  ]);

  const historicoAgrupadoPorData = useMemo(() => {
    if (abaAtiva !== 'historico') return [];
    const grupos = new Map<string, { label: string; dataFormatada: string; dataISO: string; eventos: EstoqueHistoricoEvento[] }>();
    const hoje = new Date();
    const anoH = hoje.getFullYear();
    const mesH = String(hoje.getMonth() + 1).padStart(2, '0');
    const diaH = String(hoje.getDate()).padStart(2, '0');
    const hojeISO = `${anoH}-${mesH}-${diaH}`;

    const ontem = new Date();
    ontem.setDate(ontem.getDate() - 1);
    const anoO = ontem.getFullYear();
    const mesO = String(ontem.getMonth() + 1).padStart(2, '0');
    const diaO = String(ontem.getDate()).padStart(2, '0');
    const ontemISO = `${anoO}-${mesO}-${diaO}`;

    for (const ev of historicoFiltrado) {
      const dataObj = new Date(ev.at);
      let dataISO = 'sem_data';
      let label = 'Data não identificada';
      let dataFormatada = '-';

      if (!Number.isNaN(dataObj.getTime())) {
        const ano = dataObj.getFullYear();
        const mes = String(dataObj.getMonth() + 1).padStart(2, '0');
        const dia = String(dataObj.getDate()).padStart(2, '0');
        dataISO = `${ano}-${mes}-${dia}`;
        dataFormatada = `${dia}/${mes}/${ano}`;

        if (dataISO === hojeISO) {
          label = 'Hoje';
        } else if (dataISO === ontemISO) {
          label = 'Ontem';
        } else {
          try {
            const extenso = new Intl.DateTimeFormat('pt-BR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric'
            }).format(dataObj);
            label = extenso.charAt(0).toUpperCase() + extenso.slice(1);
          } catch {
            label = dataFormatada;
          }
        }
      }

      if (!grupos.has(dataISO)) {
        grupos.set(dataISO, { label, dataFormatada, dataISO, eventos: [ev] });
      } else {
        grupos.get(dataISO)!.eventos.push(ev);
      }
    }

    return Array.from(grupos.values());
  }, [abaAtiva, historicoFiltrado]);

  const statsHistorico = useMemo(() => {
    if (abaAtiva !== 'historico' || (!isUnidade && !historicoBuscado)) {
      return {
        totalAcoes: 0,
        autoresUnicos: 0,
        totalEntradas: 0,
        totalSaidas: 0,
        totalItensMovimentados: 0,
        temFiltrosAtivos: false,
      };
    }
    const totalAcoes = historicoFiltrado.length;
    const autoresUnicos = new Set(historicoFiltrado.map(e => getNomeActor(e))).size;
    let totalEntradas = 0;
    let totalSaidas = 0;
    let totalItensMovimentados = 0;

    for (const ev of historicoFiltrado) {
      const tipo = getBadgeTipoEvento(ev).tipo;
      if (tipo === 'entrada') totalEntradas += 1;
      if (tipo === 'saida') totalSaidas += 1;
      const itensArray = normalizarItensHistorico(ev.itens);
      const itensQtd = ev.totalItensConsolidado ?? ev.totalProdutos ?? itensArray.length;
      totalItensMovimentados += Number(itensQtd) || 0;
    }

    return {
      totalAcoes,
      autoresUnicos,
      totalEntradas,
      totalSaidas,
      totalItensMovimentados,
      temFiltrosAtivos: Boolean(
        historicoFiltroColaboradorEfetivo !== 'Todos' ||
        historicoFiltroDataInicioEfetivo !== '' ||
        historicoFiltroDataFimEfetivo !== '' ||
        historicoFiltroTipoAcaoEfetivo !== 'Todos' ||
        historicoBuscaTextoEfetiva.trim() !== ''
      ),
    };
  }, [
    abaAtiva,
    isUnidade,
    historicoBuscado,
    historicoFiltrado,
    historicoFiltroColaboradorEfetivo,
    historicoFiltroDataInicioEfetivo,
    historicoFiltroDataFimEfetivo,
    historicoFiltroTipoAcaoEfetivo,
    historicoBuscaTextoEfetiva,
  ]);

  const localizarProdutosPorItemHistorico = (item: EstoqueHistoricoItem, lista: Produto[]): Produto[] => {
    const idIt = String(item.id || '').trim();
    if (idIt) {
      const porId = lista.filter((p) => p.id === idIt);
      if (porId.length > 0) return porId;
    }

    const codIt = String(item.codigo || '').trim().toLowerCase();
    const loteIt = String(item.lote || '').trim().toLowerCase();
    const valIt = String(normalizarValidade(item.validade) || item.validade || '').trim().toLowerCase();

    if (codIt) {
      const porCodigo = lista.filter((p) => String(p.codigo || '').trim().toLowerCase() === codIt);
      if (porCodigo.length > 0) {
        if (loteIt) {
          const porCodigoELote = porCodigo.filter(
            (p) => String(p.lote || '').trim().toLowerCase() === loteIt,
          );
          if (porCodigoELote.length > 0) {
            if (valIt) {
              const porCodigoLoteVal = porCodigoELote.filter(
                (p) => String(normalizarValidade(p.validade) || p.validade || '').trim().toLowerCase() === valIt,
              );
              if (porCodigoLoteVal.length > 0) return porCodigoLoteVal;
            }
            return porCodigoELote;
          }
        }
        return porCodigo;
      }
    }

    const nomeIt = String(item.nome || '').trim().toLowerCase();
    if (nomeIt) {
      const matchPorNome = lista.filter((p) => {
        const nomeP = String(p.nome || '').trim().toLowerCase();
        if (!nomeP) return false;
        if (nomeP === nomeIt) return true;
        // Evita falsos positivos com nomes muito curtos (ex: "tr" dando match em "tromboplastina")
        const menorLen = Math.min(nomeP.length, nomeIt.length);
        if (menorLen < 4) return false;
        return nomeP.includes(nomeIt) || nomeIt.includes(nomeP);
      });
      if (matchPorNome.length > 0) {
        if (loteIt) {
          const porNomeELote = matchPorNome.filter(
            (p) => String(p.lote || '').trim().toLowerCase() === loteIt,
          );
          if (porNomeELote.length > 0) return porNomeELote;
        }
        return matchPorNome;
      }
    }

    return [];
  };

  const abrirNoEstoqueComReferencia = (evento: EstoqueHistoricoEvento) => {
    const itensEvento = normalizarItensHistorico(evento.itens);
    const badge = getBadgeTipoEvento(evento);
    const hora = formatarDataHoraHistorico(evento.at);

    // Encontrar os produtos correspondentes em `produtos` com precisão por id -> código+lote -> nome
    const mapaCorrespondentes = new Map<string, Produto>();
    if (evento.produtoId) {
      for (const p of produtos) {
        if (p.id === evento.produtoId || p.codigo === evento.produtoId) {
          mapaCorrespondentes.set(p.id, p);
        }
      }
    }
    for (const it of itensEvento) {
      const encontrados = localizarProdutosPorItemHistorico(it, produtos);
      for (const p of encontrados) {
        mapaCorrespondentes.set(p.id, p);
      }
    }
    const correspondentes = Array.from(mapaCorrespondentes.values());

    const idsCorrespondentes = correspondentes.map((p) => p.id);

    // Configura o filtro de referência da ação no estoque
    setFiltroEntradaReferencia({
      eventoId: evento.id || `${evento.type}-${evento.at}`,
      dataHora: hora,
      fornecedor: evento.fornecedor,
      tipoEvento: badge.label,
      itens: itensEvento,
      produtosIds: idsCorrespondentes,
      totalItens: itensEvento.length || evento.totalProdutos || 0,
    });

    setProdutosDestaqueIds(idsCorrespondentes);

    // Reseta filtros conflitantes para garantir que os produtos apareçam
    setFiltroClassificacao('');
    setFiltroClassificacaoAplicada('');
    setFiltroGrupo('');
    setFiltroGrupoAplicado('');
    setStatusFiltro('Todos');
    setEstoqueBuscado(true);

    // Navega para a aba de estoque
    trocarAba('estoque');

    if (correspondentes.length === 1) {
      // Se há exatamente 1 produto correspondente, define busca e abre os detalhes do produto diretamente
      const prod = correspondentes[0];
      const termoProd = prod.codigo || prod.nome;
      setSearch(termoProd);
      setSearchAplicada(termoProd);
      syncCentralFilterInputs(termoProd, '', '');
      setProdutoSelecionado(prod);
      setModal('detalhe');
    } else if (correspondentes.length > 1) {
      setSearch('');
      setSearchAplicada('');
      syncCentralFilterInputs('', '', '');
    } else {
      // Se não encontrou o produto cadastrado pelo id/código/nome, define busca pelo código ou nome do primeiro item se existir
      if (itensEvento[0]?.codigo) {
        setSearch(itensEvento[0].codigo);
        setSearchAplicada(itensEvento[0].codigo);
        syncCentralFilterInputs(itensEvento[0].codigo, '', '');
      } else if (itensEvento[0]?.nome) {
        setSearch(itensEvento[0].nome);
        setSearchAplicada(itensEvento[0].nome);
        syncCentralFilterInputs(itensEvento[0].nome, '', '');
      } else {
        setSearch('');
        setSearchAplicada('');
        syncCentralFilterInputs('', '', '');
      }
    }
  };

  const executarReconciliacaoHistorico = async (
    evento: EstoqueHistoricoEvento,
    diag: DiagnosticoItemHistorico,
    operacao: 'entrada' | 'saida' | 'ajuste',
    quantidadeInformada: number,
  ) => {
    if (!canManageStock) return;
    const qtdNum = Number(quantidadeInformada);
    if (!Number.isFinite(qtdNum) || qtdNum < 0 || ((operacao === 'entrada' || operacao === 'saida') && qtdNum <= 0)) {
      setReconciliacaoFeedback({
        tipo: 'erro',
        texto: 'Informe uma quantidade válida para reconciliar o saldo.',
      });
      return;
    }

    const item = diag.item;
    const unidadeLabel = item.unidade || diag.produtoAtual?.unidade || 'UN';
    const nomeItem = diag.produtoAtual?.nome || item.nome || item.codigo || 'Produto';
    const eventoId = String(evento.id || `${evento.type}-${evento.at}`);
    const marcador = construirMarcadorReconciliacao(eventoId, diag.itemKey);
    const validadeNorm = normalizarValidade(item.validade) || String(item.validade || '');
    const produtoId =
      diag.produtoAtual?.id ||
      String(item.id || '').trim() ||
      criarIdEstoque(String(item.codigo || item.nome || ''), String(item.lote || ''), validadeNorm);

    const saldoAnterior = diag.saldoAtual;
    const saldoEsperado =
      operacao === 'entrada'
        ? Number((saldoAnterior + qtdNum).toFixed(4))
        : operacao === 'saida'
          ? Number(Math.max(0, saldoAnterior - qtdNum).toFixed(4))
          : Number(Math.max(0, qtdNum).toFixed(4));

    if (operacao === 'saida' && saldoAnterior < qtdNum) {
      setReconciliacaoFeedback({
        tipo: 'erro',
        texto: `Saldo atual (${saldoAnterior} ${unidadeLabel}) insuficiente para reaplicar baixa de ${qtdNum} ${unidadeLabel}. Use "Ajustar saldo" para definir o valor exato.`,
      });
      return;
    }

    const acaoTexto =
      operacao === 'entrada'
        ? `reaplicação de entrada (+${qtdNum} ${unidadeLabel})`
        : operacao === 'saida'
          ? `reaplicação de baixa (-${qtdNum} ${unidadeLabel})`
          : `ajuste manual para ${saldoEsperado} ${unidadeLabel}`;

    const justificativa = `Reconciliação pelo histórico (${formatarDataHoraHistorico(evento.at)}) — ${acaoTexto} ${marcador}`;

    const auditPayload: EstoqueHistoricoAuditPayload = {
      type: 'movimentacao',
      movimento: operacao === 'ajuste' ? 'ajuste' : operacao,
      produtoId,
      quantidade: qtdNum,
      quantidadeAnterior: saldoAnterior,
      quantidadeAtual: saldoEsperado,
      justificativa,
      itens: [
        {
          id: produtoId,
          codigo: diag.produtoAtual?.codigo || item.codigo || '',
          nome: nomeItem,
          classificacao: diag.produtoAtual?.classificacao || item.classificacao,
          unidade: unidadeLabel,
          lote: diag.produtoAtual?.lote || item.lote || '',
          validade: diag.produtoAtual?.validade || validadeNorm,
          quantidade: qtdNum,
          quantidadeAnterior: saldoAnterior,
          quantidadeAtual: saldoEsperado,
        },
      ],
    };

    setReconciliandoItemKey(diag.itemKey);
    setReconciliacaoFeedback(null);

    try {
      let saldoConfirmado = saldoEsperado;

      const produtoPatch: Record<string, unknown> = diag.produtoAtual
        ? {}
        : {
          id: produtoId,
          codigo: String(item.codigo || `MANUAL_${normalizarChave(nomeItem).slice(0, 24)}`),
          nome: nomeItem,
          categoria: item.classificacao || 'Coleta e Laboratório',
          classificacao: item.classificacao,
          lote: String(item.lote || ''),
          localizacao: '',
          qtdReservada: 0,
          validade: validadeNorm,
          fornecedor: evento.fornecedor || '',
          unidade: unidadeLabel,
        };

      const { data } = await fetchSupabaseJson<any>(
        produtosMovimentarPath,
        {
          method: 'POST',
          body: JSON.stringify({
            operacao,
            movimentos: [
              {
                id: produtoId,
                quantidade: qtdNum,
                produtoPatch,
              },
            ],
            audit: auditPayload,
          }),
        },
        { retries: 1, timeoutMs: 20_000 },
      );

      const resItem = Array.isArray(data?.resultados) ? data.resultados[0] : null;
      if (resItem && Number.isFinite(Number(resItem.saldoConfirmado ?? resItem.saldoAtual))) {
        saldoConfirmado = Number(resItem.saldoConfirmado ?? resItem.saldoAtual);
      }

      setAjusteManualItemKey(null);
      setAjusteManualValor('');
      await Promise.allSettled([carregarProdutos(), carregarHistorico()]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
        window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      }

      setReconciliacaoFeedback({
        tipo: 'sucesso',
        texto: `Saldo de "${nomeItem}" reconciliado com sucesso: ${saldoAnterior} → ${saldoConfirmado} ${unidadeLabel}.`,
      });
    } catch (err: any) {
      setReconciliacaoFeedback({
        tipo: 'erro',
        texto: err?.data?.error || err?.message || 'Não foi possível reconciliar o saldo no servidor.',
      });
    } finally {
      setReconciliandoItemKey(null);
    }
  };

  const abrirItemIndividualNoEstoque = (item: EstoqueHistoricoItem) => {
    setHistoricoSelecionado(null);
    const correspondente = localizarProdutosPorItemHistorico(item, produtos)[0];

    if (correspondente) {
      setFiltroEntradaReferencia({
        eventoId: `item-${correspondente.id}`,
        dataHora: '',
        tipoEvento: 'Entrada de Materiais',
        itens: [item],
        produtosIds: [correspondente.id],
        totalItens: 1,
      });
      setProdutosDestaqueIds([correspondente.id]);
      setFiltroClassificacao('');
      setFiltroClassificacaoAplicada('');
      setFiltroGrupo('');
      setFiltroGrupoAplicado('');
      setStatusFiltro('Todos');
      setEstoqueBuscado(true);
      trocarAba('estoque');
      const termoCorr = correspondente.codigo || correspondente.nome;
      setSearch(termoCorr);
      setSearchAplicada(termoCorr);
      syncCentralFilterInputs(termoCorr, '', '');
      setProdutoSelecionado(correspondente);
      setModal('detalhe');
    } else {
      setFiltroClassificacao('');
      setFiltroClassificacaoAplicada('');
      setFiltroGrupo('');
      setFiltroGrupoAplicado('');
      setStatusFiltro('Todos');
      setEstoqueBuscado(true);
      trocarAba('estoque');
      const termoItem = item.codigo || item.nome || '';
      setSearch(termoItem);
      setSearchAplicada(termoItem);
      syncCentralFilterInputs(termoItem, '', '');
    }
  };

  const abrirCriacaoGrupo = () => {
    setErroNovoGrupo(null);
    setNovoGrupoDraft(novoGrupoCadastro());
    setModalNovoGrupoAberto(true);
  };

  const abrirCriacaoClassificacao = () => {
    setErroNovaClassificacao(null);
    setNovaClassificacao('');
    setModalNovaClassificacaoAberto(true);
  };

  const fecharCriacaoClassificacao = () => {
    setModalNovaClassificacaoAberto(false);
    setErroNovaClassificacao(null);
    setNovaClassificacao('');
  };

  const fecharCriacaoGrupo = () => {
    setModalNovoGrupoAberto(false);
    setErroNovoGrupo(null);
    setNovoGrupoDraft(novoGrupoCadastro());
  };

  const salvarNovoGrupoRapido = async () => {
    const nome = String(novoGrupoDraft.nome || '').trim();
    const descricao = String(novoGrupoDraft.descricao || '').trim();
    const classificacao = String(novoGrupoDraft.classificacao || '').trim();
    const estoqueMinimo = Math.max(0, Number(novoGrupoDraft.estoqueMinimo || 0));

    if (nome.length < 2) {
      setErroNovoGrupo('Informe um nome de grupo com pelo menos 2 caracteres.');
      return;
    }

    try {
      setErroNovoGrupo(null);
      const dataAtual = await listarConfiguracoesEstoque();
      const itensPersistidos = dataAtual.configuracao?.itens || catalogoConfig?.itens || [];
      const gruposPersistidos = dataAtual.configuracao?.grupos || catalogoConfig?.grupos || [];
      const classificacoesPersistidas = dataAtual.configuracao?.classificacoes || catalogoConfig?.classificacoes || [];

      const normalizarNomeGrupo = (txt: string) =>
        String(txt || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

      const indexExistente = gruposPersistidos.findIndex(
        (g) => (g.id && g.id === novoGrupoDraft.id) || normalizarNomeGrupo(g.nome) === normalizarNomeGrupo(nome),
      );

      let grupoSalvoId = novoGrupoDraft.id || crypto.randomUUID();
      let gruposAtualizados: EstoqueGrupo[];

      if (indexExistente >= 0) {
        grupoSalvoId = gruposPersistidos[indexExistente].id || grupoSalvoId;
        gruposAtualizados = [...gruposPersistidos];
        gruposAtualizados[indexExistente] = {
          ...gruposAtualizados[indexExistente],
          id: grupoSalvoId,
          nome,
          descricao,
          classificacao: classificacao || undefined,
          estoqueMinimo,
          unidade: novoGrupoDraft.unidade ? String(novoGrupoDraft.unidade).trim().toUpperCase() : 'UN',
          palavrasChave: novoGrupoDraft.palavrasChave ?? gruposAtualizados[indexExistente].palavrasChave,
          updatedAt: new Date().toISOString(),
        };
      } else {
        gruposAtualizados = [
          ...gruposPersistidos,
          {
            ...novoGrupoDraft,
            id: grupoSalvoId,
            nome,
            descricao,
            classificacao: classificacao || undefined,
            estoqueMinimo,
            unidade: novoGrupoDraft.unidade ? String(novoGrupoDraft.unidade).trim().toUpperCase() : 'UN',
            palavrasChave: novoGrupoDraft.palavrasChave,
            updatedAt: new Date().toISOString(),
          },
        ];
      }

      const classificacoesAtualizadas = Array.from(
        new Set(
          [
            ...classificacoesPersistidas,
            ...classificacoesDisponiveis,
            ...gruposAtualizados.map((g) => g.classificacao).filter(Boolean),
            ...(classificacao ? [classificacao] : []),
          ]
            .map((item) => String(item || '').trim())
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

      const data = await salvarConfiguracoesEstoque(
        itensPersistidos,
        gruposAtualizados,
        classificacoesAtualizadas,
      );
      const configuracaoAtualizada = data.configuracao || null;
      const grupoCriado =
        configuracaoAtualizada?.grupos?.find(
          (grupo) => grupo.id === grupoSalvoId || normalizarNomeGrupo(grupo.nome) === normalizarNomeGrupo(nome),
        ) || null;

      setCatalogoConfig(configuracaoAtualizada);
      setCanManageStock(Boolean(data.permissions?.canManageStock));

      if (grupoCriado) {
        setFormManual((prev) => ({
          ...prev,
          grupoId: grupoCriado.id,
          classificacao: String(grupoCriado.classificacao || classificacao || ''),
        }));
      }

      fecharCriacaoGrupo();
    } catch (err) {
      setErroNovoGrupo(err instanceof Error ? err.message : 'Não foi possível criar o grupo agora.');
    }
  };

  const salvarNovaClassificacaoRapida = async () => {
    const nome = String(novaClassificacao || '').trim();
    if (nome.length < 2) {
      setErroNovaClassificacao('Informe uma classificação com pelo menos 2 caracteres.');
      return;
    }

    try {
      setErroNovaClassificacao(null);
      const dataAtual = await listarConfiguracoesEstoque();
      const itensPersistidos = dataAtual.configuracao?.itens || catalogoConfig?.itens || [];
      const gruposPersistidos = dataAtual.configuracao?.grupos || catalogoConfig?.grupos || [];
      const classificacoesPersistidas = dataAtual.configuracao?.classificacoes || catalogoConfig?.classificacoes || [];

      const classificacoesAtualizadas = Array.from(
        new Set(
          [...classificacoesPersistidas, ...classificacoesDisponiveis, nome]
            .map((item) => String(item || '').trim())
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

      const data = await salvarConfiguracoesEstoque(
        itensPersistidos,
        gruposPersistidos,
        classificacoesAtualizadas,
      );
      setCatalogoConfig(data.configuracao || null);
      setCanManageStock(Boolean(data.permissions?.canManageStock));
      fecharCriacaoClassificacao();
    } catch (err) {
      setErroNovaClassificacao(
        err instanceof Error ? err.message : 'Não foi possível criar a classificação agora.',
      );
    }
  };

  const trocarAba = (aba: AbaEstoque) => {
    abaNavegadaRef.current = aba;
    setAbaAtiva(aba);
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev);
      if (aba === 'estoque') {
        nextParams.delete('aba');
      } else {
        nextParams.set('aba', aba);
      }
      return nextParams;
    }, { replace: true });
  };

  const fecharModalInspecao = () => {
    setInspecaoModalAberta(false);
    abaNavegadaRef.current = 'estoque';
    setAbaAtiva('estoque');
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev);
      if (normalizarAbaEstoque(nextParams.get('aba')) === 'inspecao') {
        nextParams.delete('aba');
      }
      return nextParams;
    }, { replace: true });
  };

  useEffect(() => {
    const abaDaUrl = normalizarAbaEstoque(searchParams.get('aba'));
    if (abaNavegadaRef.current === abaDaUrl) {
      abaNavegadaRef.current = null;
      return;
    }
    setAbaAtiva(abaDaUrl);
  }, [searchParams]);

  // Auto-fechamento suave e não-bloqueante das notificações de confirmação de entrada e saída
  useEffect(() => {
    if (!modalConfirmacaoEntrada) return;
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') return;
    const timer = setTimeout(() => {
      try {
        if (typeof window !== 'undefined' && window.document) {
          setModalConfirmacaoEntrada(null);
        }
      } catch { }
    }, 4500);
    return () => clearTimeout(timer);
  }, [modalConfirmacaoEntrada]);

  useEffect(() => {
    if (!modalConfirmacaoSaida) return;
    if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') return;
    const timer = setTimeout(() => {
      try {
        if (typeof window !== 'undefined' && window.document) {
          setModalConfirmacaoSaida(null);
        }
      } catch { }
    }, 4500);
    return () => clearTimeout(timer);
  }, [modalConfirmacaoSaida]);

  useEffect(() => {
    const modo = searchParams.get('adicionar') || searchParams.get('modal');
    if (modo === 'manual' || modo === 'leitura-codigo') {
      const gId = searchParams.get('grupoId') || '';
      const gNome = searchParams.get('grupoNome') || '';
      if (typeof setProdutosLeitura === 'function') {
        setProdutosLeitura([]);
      }
      if ((gId || gNome) && typeof setFormManual === 'function') {
        setFormManual((prev) => ({
          ...prev,
          grupoId: gId || prev?.grupoId || '',
          nome: gNome || prev?.nome || '',
        }));
      }
      if (typeof setEtapaModalAdicionarProduto === 'function') {
        setEtapaModalAdicionarProduto(2);
      }
      if (typeof setMostrarFormManual === 'function') {
        setMostrarFormManual(true);
      }
      setModal('leitura-codigo');

      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('adicionar');
        next.delete('modal');
        next.delete('grupoId');
        next.delete('grupoNome');
        return next;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const salvarLote = async (produtosParaSalvar?: Produto[], auditPayload?: EstoqueHistoricoAuditPayload) => {
    try {
      const produtosParaSalvarLocal = produtosParaSalvar || produtos;

      if (!produtosParaSalvarLocal || !Array.isArray(produtosParaSalvarLocal)) {
        console.warn('[salvarLote] Nenhum produto válido para salvar');
        return;
      }

      const produtosSemMin = produtosParaSalvarLocal.map((p: any) => {
        const { qtdMinima: _qtdMinima, ...rest } = p || {};
        const idVal = String(rest.id || '').trim() || criarIdEstoque(String(rest.codigo || ''), String(rest.lote || ''), String(rest.validade || ''));
        return {
          ...rest,
          id: idVal,
          nome: String(rest.nome || 'Produto sem nome').trim(),
          qtdDisponivel: Number(rest.qtdDisponivel ?? 0) || 0,
          qtdReservada: Number(rest.qtdReservada ?? 0) || 0,
        };
      });

      salvarProdutosCacheLocal(storageKey, produtosSemMin);

      const requestBody = { produtos: produtosSemMin, audit: auditPayload, replace: true };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueSyncRequest({
          kind: 'lote',
          requestPath: produtosLotePath,
          method: 'POST',
          body: requestBody,
        });
        return;
      }

      try {
        await fetchSupabaseJson(
          produtosLotePath,
          {
            method: 'POST',
            body: JSON.stringify(requestBody),
          },
          { retries: 2, timeoutMs: 30_000 },
        );
        clearPendingEstoqueSyncKind(queueScope, 'lote', unidadeSlug);
        refreshPendingSyncCount();
        setServerStatus('online');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
          window.dispatchEvent(new CustomEvent('estoque_atualizado'));
        }
        if (auditPayload) {
          await carregarHistorico();
        }
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine && isTransientSupabaseError(err)) {
          enqueueSyncRequest({
            kind: 'lote',
            requestPath: produtosLotePath,
            method: 'POST',
            body: requestBody,
          });
          return;
        }
        setServerStatus('degraded');
        throw err;
      }
    } catch (err) {
      console.error('[salvarLote] Erro:', err);
      throw err;
    }
  };

  const executarMovimentacaoComBloqueioEReafirmacao = async (params: {
    operacao: 'entrada' | 'saida' | 'ajuste';
    movimentos: Array<{
      id: string;
      operacao?: 'entrada' | 'saida' | 'ajuste';
      quantidade: number;
      produtoPatch?: Record<string, unknown>;
    }>;
    audit: EstoqueHistoricoAuditPayload;
    pathMovimentar?: string;
    pathProdutosConsulta?: string;
    atualizarEstadoLocal?: boolean;
    onStatus?: (msg: string) => void;
  }): Promise<{
    resultados: Array<{
      id: string;
      saldoAnterior: number;
      saldoAtual: number;
      saldoConfirmado: number;
      verificado: boolean;
      produto: Produto;
    }>;
    listaReafirmada: Produto[];
    offline?: boolean;
  }> => {
    const {
      operacao,
      movimentos,
      audit,
      pathMovimentar = produtosMovimentarPath,
      pathProdutosConsulta = produtosPath,
      atualizarEstadoLocal = true,
      onStatus,
    } = params;

    if (movimentacaoLockRef.current) {
      throw new Error('Já existe uma movimentação de estoque em andamento. Aguarde a conclusão para evitar divergências.');
    }

    const idsAlvo = Array.from(new Set(movimentos.map((m) => String(m.id || '').trim()).filter(Boolean)));
    movimentacaoLockRef.current = true;
    setItensBloqueadosIds((prev) => Array.from(new Set([...prev, ...idsAlvo])));

    try {
      const requestBody = {
        operacao,
        movimentos,
        audit,
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueSyncRequest({
          kind: 'movimentar',
          requestPath: pathMovimentar,
          method: 'POST',
          body: requestBody,
        });
        return {
          resultados: [],
          listaReafirmada: produtos,
          offline: true,
        };
      }

      onStatus?.('Bloqueando itens no estoque atual e executando movimentação no servidor...');

      const { data } = await fetchSupabaseJson<any>(
        pathMovimentar,
        {
          method: 'POST',
          body: JSON.stringify(requestBody),
        },
        { retries: 1, timeoutMs: 30_000 },
      );

      if (!data?.ok || !Array.isArray(data?.resultados) || data.resultados.length === 0) {
        throw new Error(data?.error || 'O servidor não confirmou os saldos movimentados.');
      }

      const resultados = (data.resultados as any[]).map((r) => ({
        id: String(r?.id || '').trim(),
        saldoAnterior: Number(r?.saldoAnterior ?? 0),
        saldoAtual: Number(r?.saldoAtual ?? 0),
        saldoConfirmado: Number(r?.saldoConfirmado ?? r?.saldoAtual ?? 0),
        verificado: Boolean(r?.verificado ?? data?.verificado ?? true),
        produto: r?.produto as Produto,
      }));

      for (const r of resultados) {
        if (!r.verificado || Math.abs(r.saldoConfirmado - r.saldoAtual) > 0.0001) {
          throw new Error(
            `Divergência detectada ao confirmar o saldo de "${r.produto?.nome || r.id}" (esperado: ${r.saldoAtual}, confirmado: ${r.saldoConfirmado}).`,
          );
        }
      }

      onStatus?.('Reafirmando quantidades diretamente no estoque atual...');

      let listaReafirmada: Produto[] = [];
      try {
        const { data: latestData } = await fetchSupabaseJson<any>(
          pathProdutosConsulta,
          undefined,
          { retries: 1, timeoutMs: 20_000 },
        );
        if (Array.isArray(latestData?.produtos)) {
          listaReafirmada = latestData.produtos.filter((p: any) => p && p.id);
        }
      } catch {
        listaReafirmada = [];
      }

      if (listaReafirmada.length > 0) {
        const livePorId = new Map<string, Produto>(listaReafirmada.map((p) => [p.id, p]));
        for (const res of resultados) {
          const prodLive = livePorId.get(res.id);
          if (!prodLive) {
            throw new Error(
              `Falha ao reafirmar "${res.produto?.nome || res.id}" no estoque atual: item não encontrado após gravação.`,
            );
          }
          const saldoLive = Number(prodLive.qtdDisponivel ?? NaN);
          if (!Number.isFinite(saldoLive) || Math.abs(saldoLive - res.saldoAtual) > 0.0001) {
            throw new Error(
              `Divergência ao reafirmar "${prodLive.nome || res.id}" no estoque atual (esperado: ${res.saldoAtual}, encontrado: ${saldoLive}).`,
            );
          }
        }
      } else if (atualizarEstadoLocal) {
        const mapaConfirmados = new Map<string, Produto>();
        for (const res of resultados) {
          if (res.produto && res.produto.id) {
            mapaConfirmados.set(res.id, { ...res.produto, qtdDisponivel: res.saldoAtual });
          }
        }
        const vistos = new Set<string>();
        listaReafirmada = produtos.map((p) => {
          if (mapaConfirmados.has(p.id)) {
            vistos.add(p.id);
            return mapaConfirmados.get(p.id)!;
          }
          return p;
        });
        for (const [id, prod] of mapaConfirmados.entries()) {
          if (!vistos.has(id)) listaReafirmada.push(prod);
        }
      }

      if (atualizarEstadoLocal && listaReafirmada.length > 0) {
        setProdutos(listaReafirmada);
        salvarProdutosCacheLocal(storageKey, listaReafirmada);
      }

      clearPendingEstoqueSyncKind(queueScope, 'movimentar', unidadeSlug);
      refreshPendingSyncCount();
      setServerStatus('online');

      if (atualizarEstadoLocal && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
        window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      }

      return { resultados, listaReafirmada };
    } finally {
      movimentacaoLockRef.current = false;
      setItensBloqueadosIds((prev) => prev.filter((id) => !idsAlvo.includes(id)));
    }
  };

  const salvarMovimentacao = async () => {
    const prod = produtos.find(p => p.codigo === movCodigo || p.id === movCodigo);
    if (!prod) return;

    try {
      await executarMovimentacaoComBloqueioEReafirmacao({
        operacao: movTipo,
        movimentos: [
          {
            id: prod.id,
            quantidade: movQtd,
          },
        ],
        audit: {
          type: 'movimentacao',
          movimento: movTipo,
          produtoId: prod.id,
          quantidade: movQtd,
          quantidadeAnterior: prod.qtdDisponivel,
          quantidadeAtual:
            movTipo === 'entrada'
              ? prod.qtdDisponivel + movQtd
              : movTipo === 'saida'
                ? Math.max(0, prod.qtdDisponivel - movQtd)
                : movQtd,
          justificativa: movJustificativa,
          itens: [
            {
              id: prod.id,
              codigo: prod.codigo,
              nome: prod.nome,
              classificacao: prod.classificacao,
              quantidade: movQtd,
              quantidadeAnterior: prod.qtdDisponivel,
              quantidadeAtual:
                movTipo === 'entrada'
                  ? prod.qtdDisponivel + movQtd
                  : movTipo === 'saida'
                    ? Math.max(0, prod.qtdDisponivel - movQtd)
                    : movQtd,
              unidade: prod.unidade,
              lote: prod.lote,
              validade: prod.validade,
            },
          ],
        },
      });
      setModal(null);
      await carregarHistorico();
    } catch (err: any) {
      alert(err?.data?.error || err?.message || 'Não foi possível registrar a movimentação.');
    }
  };

  const handleClassificacaoRenomeada = async (antigoNome: string, novoNome: string) => {
    const antigoTrim = String(antigoNome || '').trim();
    const novoTrim = String(novoNome || '').trim();
    if (!antigoTrim || !novoTrim || antigoTrim === novoTrim) return;

    const antigoLower = antigoTrim.toLowerCase();
    const produtosAfetadosLista: Produto[] = [];

    // 1. Atualizar todos os produtos do estado local
    const produtosAtualizados = produtos.map((p) => {
      const classifProd = String(p.classificacao || '').trim().toLowerCase();
      const classifNfe = String(p.nfeDetails?.classificacao || '').trim().toLowerCase();
      const bateuProd = classifProd === antigoLower;
      const bateuNfe = classifNfe === antigoLower;

      if (bateuProd || bateuNfe) {
        const atualizado = {
          ...p,
          classificacao: bateuProd ? novoTrim : p.classificacao,
          ...(p.nfeDetails
            ? {
              nfeDetails: {
                ...p.nfeDetails,
                classificacao: bateuNfe ? novoTrim : p.nfeDetails.classificacao,
              },
            }
            : {}),
        };
        produtosAfetadosLista.push(atualizado);
        return atualizado;
      }
      return p;
    });

    const produtosAfetados = produtosAfetadosLista.length;
    setProdutos(produtosAtualizados);
    salvarProdutosCacheLocal(storageKey, produtosAtualizados);

    // 2. Persistir APENAS os produtos modificados preservando o saldo atual do servidor
    if (produtosAfetados > 0) {
      try {
        await fetchSupabaseJson(
          produtosLotePath,
          {
            method: 'POST',
            body: JSON.stringify({
              produtos: produtosAfetadosLista,
              replace: false,
              preservarSaldoServidor: true,
              audit: {
                type: 'movimentacao',
                movimento: 'ajuste',
                justificativa: `Classificação renomeada de "${antigoTrim}" para "${novoTrim}" (${produtosAfetados} produto(s) atualizados)`,
              },
            }),
          },
          { retries: 2, timeoutMs: 25_000 },
        );
      } catch (err) {
        console.warn('[EstoqueCentral] Erro ao persistir lote de produtos com classificação renomeada:', err);
      }
    }

    // 3. Atualizar estoques locais de unidades e do estoque central em cache
    if (typeof localStorage !== 'undefined') {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('estoque-unidade-') || key.startsWith('estoque-central-') || key === STORAGE_KEY)) {
            const raw = localStorage.getItem(key);
            if (raw && raw.toLowerCase().includes(antigoLower)) {
              try {
                const itensStorage = JSON.parse(raw);
                if (Array.isArray(itensStorage)) {
                  let alterouStorage = false;
                  const itensAtualizadosStorage = itensStorage.map((it: any) => {
                    if (String(it?.classificacao || '').trim().toLowerCase() === antigoLower) {
                      alterouStorage = true;
                      return {
                        ...it,
                        classificacao: novoTrim,
                        ...(it.nfeDetails && String(it.nfeDetails?.classificacao || '').trim().toLowerCase() === antigoLower
                          ? { nfeDetails: { ...it.nfeDetails, classificacao: novoTrim } }
                          : {}),
                      };
                    }
                    return it;
                  });
                  if (alterouStorage) {
                    localStorage.setItem(key, JSON.stringify(itensAtualizadosStorage));
                  }
                }
              } catch { }
            }
          }
        }
      } catch { }
    }

    // 4. Atualizar também rascunhos abertos de formulário manual e leitura
    setFormManual((prev) => {
      if (String(prev.classificacao || '').trim().toLowerCase() === antigoLower) {
        return { ...prev, classificacao: novoTrim };
      }
      return prev;
    });

    setProdutosLeitura((prev) =>
      prev.map((item) => {
        if (String(item.classificacao || '').trim().toLowerCase() === antigoLower) {
          return { ...item, classificacao: novoTrim };
        }
        return item;
      }),
    );

    setProdutoDetalheSelecionado((prev) => {
      if (prev && String(prev.classificacao || '').trim().toLowerCase() === antigoLower) {
        return { ...prev, classificacao: novoTrim };
      }
      return prev;
    });
  };

  const handleGrupoUnificado = async (grupoOrigemId: string, grupoDestinoId: string) => {
    const origemId = String(grupoOrigemId || '').trim();
    const destinoId = String(grupoDestinoId || '').trim();
    if (!origemId || !destinoId || origemId === destinoId) return;

    const produtosAfetadosLista: Produto[] = [];

    // 1. Atualizar todos os produtos do estado local que estavam no grupo de origem
    const produtosAtualizados = produtos.map((p) => {
      const pGrupoId = String(p.grupoId || '').trim();
      const nfeGrupoId = String(p.nfeDetails?.grupoId || '').trim();
      const bateuProd = pGrupoId === origemId;
      const bateuNfe = nfeGrupoId === origemId;

      if (bateuProd || bateuNfe) {
        const atualizado = {
          ...p,
          grupoId: bateuProd ? destinoId : p.grupoId,
          ...(p.nfeDetails
            ? {
              nfeDetails: {
                ...p.nfeDetails,
                grupoId: bateuNfe ? destinoId : p.nfeDetails.grupoId,
              },
            }
            : {}),
        };
        produtosAfetadosLista.push(atualizado);
        return atualizado;
      }
      return p;
    });

    const produtosAfetados = produtosAfetadosLista.length;
    setProdutos(produtosAtualizados);
    salvarProdutosCacheLocal(storageKey, produtosAtualizados);

    // 2. Persistir APENAS os produtos modificados preservando o saldo atual do servidor
    if (produtosAfetados > 0) {
      try {
        await fetchSupabaseJson(
          produtosLotePath,
          {
            method: 'POST',
            body: JSON.stringify({
              produtos: produtosAfetadosLista,
              replace: false,
              preservarSaldoServidor: true,
              audit: {
                type: 'movimentacao',
                movimento: 'ajuste',
                justificativa: `Grupo unificado (${produtosAfetados} produto(s) transferidos para o grupo destino)`,
              },
            }),
          },
          { retries: 2, timeoutMs: 25_000 },
        );
      } catch (err) {
        console.warn('[EstoqueCentral] Erro ao persistir lote de produtos com grupo unificado:', err);
      }
    }

    // 3. Atualizar estoques locais no localStorage em cache
    if (typeof localStorage !== 'undefined') {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('estoque-unidade-') || key.startsWith('estoque-central-') || key === STORAGE_KEY)) {
            const raw = localStorage.getItem(key);
            if (raw && raw.includes(origemId)) {
              try {
                const itensStorage = JSON.parse(raw);
                if (Array.isArray(itensStorage)) {
                  let alterouStorage = false;
                  const itensAtualizadosStorage = itensStorage.map((it: any) => {
                    const itGid = String(it?.grupoId || '').trim();
                    const nfeGid = String(it?.nfeDetails?.grupoId || '').trim();
                    if (itGid === origemId || nfeGid === origemId) {
                      alterouStorage = true;
                      return {
                        ...it,
                        grupoId: itGid === origemId ? destinoId : it.grupoId,
                        ...(it.nfeDetails && nfeGid === origemId
                          ? { nfeDetails: { ...it.nfeDetails, grupoId: destinoId } }
                          : {}),
                      };
                    }
                    return it;
                  });
                  if (alterouStorage) {
                    localStorage.setItem(key, JSON.stringify(itensAtualizadosStorage));
                  }
                }
              } catch { }
            }
          }
        }
      } catch { }
    }

    // 4. Atualizar detalhes de produto selecionado se aberto
    setProdutoDetalheSelecionado((prev) => {
      if (!prev) return prev;
      const pGid = String(prev.grupoId || '').trim();
      const nfeGid = String(prev.nfeDetails?.grupoId || '').trim();
      if (pGid === origemId || nfeGid === origemId) {
        return {
          ...prev,
          grupoId: pGid === origemId ? destinoId : prev.grupoId,
          ...(prev.nfeDetails
            ? {
              nfeDetails: {
                ...prev.nfeDetails,
                grupoId: nfeGid === origemId ? destinoId : prev.nfeDetails.grupoId,
              },
            }
            : {}),
        };
      }
      return prev;
    });
  };

  const normalizarTexto = (v: unknown) => String(v ?? '').trim().toLowerCase();
  const normalizarNumero = (v: unknown) => {
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100) / 100;
  };
  const normalizarChave = (v: unknown) =>
    String(v ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[^\w]/g, '_');
  const criarIdEstoque = (codigo: string, lote: string, validade: string) => {
    const c = normalizarChave(codigo);
    const l = normalizarChave(lote);
    const v = normalizarChave(validade);
    const id = [c, l, v].filter(Boolean).join('__');
    return id || c || `item__${Date.now()}`;
  };
  const compararOpcional = (a: string, b: string) => {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a === b;
  };
  const obterLote = (p: ProdutoLeitura) => normalizarTexto(p.lote ?? p.nLote);
  const obterValidade = (p: ProdutoLeitura) => {
    const raw = p.validade ?? p.dVal;
    const norm = normalizarValidade(raw);
    return normalizarTexto(norm || raw);
  };
  const obterValorUnitario = (p: ProdutoLeitura) => normalizarNumero(p.valorUnitario ?? p.vUnCom);
  const numeroOuUndefined = (v: string) => {
    const t = String(v ?? '').replace(',', '.').trim();
    if (!t) return undefined;
    const n = parseFloat(t);
    if (!Number.isFinite(n)) return undefined;
    return n;
  };
  const normalizarDataRecebimentoInput = (valor?: string) => {
    const raw = String(valor || '').trim();
    if (!raw) return '';
    const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const data = new Date(raw);
    if (Number.isNaN(data.getTime())) return '';
    return data.toISOString().slice(0, 10);
  };
  const atualizarProdutoDetalhe = (patch: Partial<ProdutoLeitura>) => {
    setProdutoDetalheSelecionado(prev => prev ? ({ ...prev, ...patch }) : prev);
  };
  const abrirInspecaoRecebimento = () => {
    const base: Partial<ProdutoLeitura> = produtosLeitura[0] || {};
    setInspecaoRecebimentoDraft({
      dataRecebimento:
        normalizarDataRecebimentoInput(String(base.dataRecebimento || '')) ||
        new Date().toISOString().slice(0, 10),
      dataEmissao: String(base.dataEmissao || ''),
      dataSaidaEntrada: String(base.dataSaidaEntrada || ''),
      naturezaOperacao: String(base.naturezaOperacao || ''),
      serieNotaFiscal: String(base.serieNotaFiscal || ''),
      chaveAcesso: String(base.chaveAcesso || ''),
      notaFiscal: String(base.notaFiscal || ''),
      fabricante: String(base.fabricante || ''),
      fornecedor: String(base.fornecedor || emitenteAtual?.xFant || emitenteAtual?.xNome || ''),
      cnpjFornecedor: String(base.cnpjFornecedor || emitenteAtual?.CNPJ || emitenteAtual?.CPF || ''),
      enderecoFornecedor: String(base.enderecoFornecedor || ''),
      cidadeFornecedor: String(base.cidadeFornecedor || ''),
      estadoFornecedor: String(base.estadoFornecedor || ''),
      cepFornecedor: String(base.cepFornecedor || ''),
      foneFornecedor: String(base.foneFornecedor || ''),
      emailFornecedor: String(base.emailFornecedor || ''),
      transportador: String(base.transportador || ''),
      modalidadeFrete: String(base.modalidadeFrete || ''),
      qtdVolumes: Number.isFinite(Number(base.qtdVolumes)) ? Number(base.qtdVolumes) : undefined,
      pesoBrutoKg: Number.isFinite(Number(base.pesoBrutoKg)) ? Number(base.pesoBrutoKg) : undefined,
      pesoLiquidoKg: Number.isFinite(Number(base.pesoLiquidoKg)) ? Number(base.pesoLiquidoKg) : undefined,
      valorTotalNota: Number.isFinite(Number(base.valorTotalNota)) ? Number(base.valorTotalNota) : undefined,
      valorTotalProdutos: Number.isFinite(Number(base.valorTotalProdutos)) ? Number(base.valorTotalProdutos) : undefined,
      valorTotalFrete: Number.isFinite(Number(base.valorTotalFrete)) ? Number(base.valorTotalFrete) : undefined,
      valorTotalSeguro: Number.isFinite(Number(base.valorTotalSeguro)) ? Number(base.valorTotalSeguro) : undefined,
      valorTotalDesconto: Number.isFinite(Number(base.valorTotalDesconto)) ? Number(base.valorTotalDesconto) : undefined,
      valorTotalOutros: Number.isFinite(Number(base.valorTotalOutros)) ? Number(base.valorTotalOutros) : undefined,
      valorTotalICMS: Number.isFinite(Number(base.valorTotalICMS)) ? Number(base.valorTotalICMS) : undefined,
      valorTotalIPI: Number.isFinite(Number(base.valorTotalIPI)) ? Number(base.valorTotalIPI) : undefined,
      valorTotalPIS: Number.isFinite(Number(base.valorTotalPIS)) ? Number(base.valorTotalPIS) : undefined,
      valorTotalCOFINS: Number.isFinite(Number(base.valorTotalCOFINS)) ? Number(base.valorTotalCOFINS) : undefined,
      responsavelRecebimento: String(base.responsavelRecebimento || session?.nome || ''),
      condicaoTransporte: String(base.condicaoTransporte || ''),
      temperaturaChegada: String(base.temperaturaChegada || ''),
      faixaTemperatura: String(base.faixaTemperatura || ''),
      embalagemIntacta: String(base.embalagemIntacta || ''),
      lacreIntegro: String(base.lacreIntegro || ''),
      aprovacaoUso: String(base.aprovacaoUso || 'Pendente'),
      observacoesRecebimento: String(base.observacoesRecebimento || ''),
      acaoNc: String(base.acaoNc || ''),
    });
  };
  const aplicarInspecaoRecebimento = () => {
    if (!inspecaoRecebimentoDraft) return;
    setProdutosLeitura((prev) =>
      prev.map((item) => ({
        ...item,
        dataRecebimento: String(inspecaoRecebimentoDraft.dataRecebimento || ''),
        dataEmissao: String(inspecaoRecebimentoDraft.dataEmissao || item.dataEmissao || ''),
        dataSaidaEntrada: String(inspecaoRecebimentoDraft.dataSaidaEntrada || item.dataSaidaEntrada || ''),
        naturezaOperacao: String(inspecaoRecebimentoDraft.naturezaOperacao || item.naturezaOperacao || ''),
        serieNotaFiscal: String(inspecaoRecebimentoDraft.serieNotaFiscal || item.serieNotaFiscal || ''),
        chaveAcesso: String(inspecaoRecebimentoDraft.chaveAcesso || item.chaveAcesso || ''),
        notaFiscal: String(inspecaoRecebimentoDraft.notaFiscal || ''),
        fabricante: String(inspecaoRecebimentoDraft.fabricante || ''),
        fornecedor: String(inspecaoRecebimentoDraft.fornecedor || item.fornecedor || ''),
        cnpjFornecedor: String(inspecaoRecebimentoDraft.cnpjFornecedor || ''),
        enderecoFornecedor: String(inspecaoRecebimentoDraft.enderecoFornecedor || item.enderecoFornecedor || ''),
        cidadeFornecedor: String(inspecaoRecebimentoDraft.cidadeFornecedor || item.cidadeFornecedor || ''),
        estadoFornecedor: String(inspecaoRecebimentoDraft.estadoFornecedor || item.estadoFornecedor || ''),
        cepFornecedor: String(inspecaoRecebimentoDraft.cepFornecedor || item.cepFornecedor || ''),
        foneFornecedor: String(inspecaoRecebimentoDraft.foneFornecedor || item.foneFornecedor || ''),
        emailFornecedor: String(inspecaoRecebimentoDraft.emailFornecedor || item.emailFornecedor || ''),
        transportador: String(inspecaoRecebimentoDraft.transportador || item.transportador || ''),
        modalidadeFrete: String(inspecaoRecebimentoDraft.modalidadeFrete || item.modalidadeFrete || ''),
        qtdVolumes: Number.isFinite(Number(inspecaoRecebimentoDraft.qtdVolumes))
          ? Number(inspecaoRecebimentoDraft.qtdVolumes)
          : item.qtdVolumes,
        pesoBrutoKg: Number.isFinite(Number(inspecaoRecebimentoDraft.pesoBrutoKg))
          ? Number(inspecaoRecebimentoDraft.pesoBrutoKg)
          : item.pesoBrutoKg,
        pesoLiquidoKg: Number.isFinite(Number(inspecaoRecebimentoDraft.pesoLiquidoKg))
          ? Number(inspecaoRecebimentoDraft.pesoLiquidoKg)
          : item.pesoLiquidoKg,
        valorTotalNota: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalNota))
          ? Number(inspecaoRecebimentoDraft.valorTotalNota)
          : item.valorTotalNota,
        valorTotalProdutos: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalProdutos))
          ? Number(inspecaoRecebimentoDraft.valorTotalProdutos)
          : item.valorTotalProdutos,
        valorTotalFrete: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalFrete))
          ? Number(inspecaoRecebimentoDraft.valorTotalFrete)
          : item.valorTotalFrete,
        valorTotalSeguro: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalSeguro))
          ? Number(inspecaoRecebimentoDraft.valorTotalSeguro)
          : item.valorTotalSeguro,
        valorTotalDesconto: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalDesconto))
          ? Number(inspecaoRecebimentoDraft.valorTotalDesconto)
          : item.valorTotalDesconto,
        valorTotalOutros: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalOutros))
          ? Number(inspecaoRecebimentoDraft.valorTotalOutros)
          : item.valorTotalOutros,
        valorTotalICMS: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalICMS))
          ? Number(inspecaoRecebimentoDraft.valorTotalICMS)
          : item.valorTotalICMS,
        valorTotalIPI: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalIPI))
          ? Number(inspecaoRecebimentoDraft.valorTotalIPI)
          : item.valorTotalIPI,
        valorTotalPIS: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalPIS))
          ? Number(inspecaoRecebimentoDraft.valorTotalPIS)
          : item.valorTotalPIS,
        valorTotalCOFINS: Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalCOFINS))
          ? Number(inspecaoRecebimentoDraft.valorTotalCOFINS)
          : item.valorTotalCOFINS,
        responsavelRecebimento: String(inspecaoRecebimentoDraft.responsavelRecebimento || ''),
        condicaoTransporte: String(inspecaoRecebimentoDraft.condicaoTransporte || ''),
        temperaturaChegada: String(inspecaoRecebimentoDraft.temperaturaChegada || ''),
        faixaTemperatura: String(inspecaoRecebimentoDraft.faixaTemperatura || ''),
        embalagemIntacta: String(inspecaoRecebimentoDraft.embalagemIntacta || ''),
        lacreIntegro: String(inspecaoRecebimentoDraft.lacreIntegro || ''),
        aprovacaoUso: String(inspecaoRecebimentoDraft.aprovacaoUso || 'Pendente'),
        observacoesRecebimento: String(inspecaoRecebimentoDraft.observacoesRecebimento || ''),
        acaoNc: String(inspecaoRecebimentoDraft.acaoNc || ''),
      })),
    );
    setInspecaoRecebimentoDraft(null);
  };
  const atualizarGrupoFormManual = (grupoId: string) => {
    const { registro } = sincronizarClassificacaoComGrupo(
      {
        grupoId: grupoId || undefined,
        classificacao: formManual.classificacao || undefined,
      },
      gruposPersonalizadosDisponiveis,
      { limparQuandoSemGrupo: true },
    );
    setFormManual((prev) => ({
      ...prev,
      grupoId: registro.grupoId || '',
      classificacao: registro.classificacao || '',
    }));
  };
  const atualizarGrupoProdutoLeitura = useCallback((index: number, produto: ProdutoLeitura, grupoId: string) => {
    const { registro } = sincronizarClassificacaoComGrupo(
      {
        ...produto,
        grupoId: grupoId || undefined,
      },
      gruposPersonalizadosDisponiveis,
      { limparQuandoSemGrupo: true },
    );
    setProdutosLeitura(prev => prev.map((item, itemIndex) => (itemIndex === index ? registro : item)));
  }, [gruposPersonalizadosDisponiveis]);

  const atualizarVariosGruposProdutosLeitura = useCallback((mapaIndicesGrupos: Record<number, string>) => {
    setProdutosLeitura(prev => {
      let alterou = false;
      const proximo = prev.map((item, itemIndex) => {
        const novoGrupoId = mapaIndicesGrupos[itemIndex];
        if (novoGrupoId !== undefined && (item.grupoId || '') !== (novoGrupoId || '')) {
          alterou = true;
          const { registro } = sincronizarClassificacaoComGrupo(
            {
              ...item,
              grupoId: novoGrupoId || undefined,
            },
            gruposPersonalizadosDisponiveis,
            { limparQuandoSemGrupo: true },
          );
          return registro;
        }
        return item;
      });
      return alterou ? proximo : prev;
    });
  }, [gruposPersonalizadosDisponiveis]);
  const atualizarGrupoProdutoDetalhe = (grupoId: string) => {
    setProdutoDetalheSelecionado((prev) => {
      if (!prev) return prev;
      const { registro } = sincronizarClassificacaoComGrupo(
        {
          ...prev,
          grupoId: grupoId || undefined,
        },
        gruposPersonalizadosDisponiveis,
        { limparQuandoSemGrupo: true },
      );
      return registro;
    });
  };

  const saoProdutosIguais = (p1: ProdutoLeitura, p2: ProdutoLeitura): boolean => {
    const nome1 = normalizarTexto(p1.nome ?? p1.xProd);
    const nome2 = normalizarTexto(p2.nome ?? p2.xProd);
    if (nome1 !== nome2) return false;

    const codigo1 = normalizarTexto(p1.codigo ?? p1.cProd);
    const codigo2 = normalizarTexto(p2.codigo ?? p2.cProd);
    if (!compararOpcional(codigo1, codigo2)) return false;

    if (!compararOpcional(normalizarTexto(p1.unidade ?? p1.uCom), normalizarTexto(p2.unidade ?? p2.uCom))) return false;
    if (!compararOpcional(obterLote(p1), obterLote(p2))) return false;
    if (!compararOpcional(obterValidade(p1), obterValidade(p2))) return false;

    if (obterValorUnitario(p1) !== obterValorUnitario(p2)) return false;

    if (!compararOpcional(normalizarTexto(p1.cEAN), normalizarTexto(p2.cEAN))) return false;
    if (!compararOpcional(normalizarTexto(p1.NCM), normalizarTexto(p2.NCM))) return false;
    if (!compararOpcional(normalizarTexto(p1.CEST), normalizarTexto(p2.CEST))) return false;
    if (!compararOpcional(normalizarTexto(p1.CFOP), normalizarTexto(p2.CFOP))) return false;
    if (!compararOpcional(normalizarTexto(p1.classificacao), normalizarTexto(p2.classificacao))) return false;
    if (!compararOpcional(normalizarTexto(p1.fornecedor), normalizarTexto(p2.fornecedor))) return false;
    if (!compararOpcional(normalizarTexto(p1.localizacao), normalizarTexto(p2.localizacao))) return false;

    return true;
  };

  // Função para adicionar produto encontrado pelo leitor
  const handleProdutoEncontrado = (produto: ProdutoLeitura) => {
    const qtdItem = Number(produto.quantidade || produto.qCom || 0) || 1;
    const infoApres = (!produto.qtdPorApresentacao || produto.qtdPorApresentacao <= 0)
      ? inferirQtdPorApresentacaoXml(produto.unidade || produto.uCom, qtdItem)
      : {};
    const textoDescricao = String(produto.nome || produto.xProd || '');
    const extracao = (!produto.validade || !produto.lote) ? extrairValidadeELoteDoTexto(textoDescricao) : null;
    const validadeFinal = produto.validade || produto.dVal || extracao?.validade || '';
    const loteFinal = produto.lote || produto.nLote || extracao?.lote || '';

    // Auto-vínculo inteligente de grupo e classificação
    let grupoIdInferido = produto.grupoId;
    if (!grupoIdInferido) {
      const cProdNorm = String(produto.cProd || produto.codigo || '').trim().toLowerCase();
      const nomeNorm = String(produto.nome || produto.xProd || '').trim().toLowerCase();

      const historico = (produtos || []).find((p: any) => {
        const codP = String(p.codigo || p.cProd || '').trim().toLowerCase();
        const nomeP = String(p.nome || p.xProd || '').trim().toLowerCase();
        return (cProdNorm && codP === cProdNorm && p.grupoId) || (nomeNorm && nomeP === nomeNorm && p.grupoId);
      });

      if (historico?.grupoId) {
        grupoIdInferido = historico.grupoId;
      } else {
        const sugestaoLocal = classificarItemLocalmente(
          {
            idx: 0,
            cProd: produto.cProd || produto.codigo,
            cEAN: produto.cEAN,
            xProd: textoDescricao,
            NCM: produto.NCM,
          },
          gruposPersonalizadosDisponiveis || []
        );
        if (sugestaoLocal.faixa === 'auto' && sugestaoLocal.grupoId) {
          grupoIdInferido = sugestaoLocal.grupoId;
        }
      }
    }

    let classificacaoFinal = produto.classificacao;
    if (grupoIdInferido) {
      const { registro } = sincronizarClassificacaoComGrupo(
        { ...produto, grupoId: grupoIdInferido },
        gruposPersonalizadosDisponiveis,
        { limparQuandoSemGrupo: false }
      );
      classificacaoFinal = registro.classificacao;
    }

    const produtoComApres: ProdutoLeitura = {
      ...produto,
      ...infoApres,
      grupoId: grupoIdInferido,
      classificacao: classificacaoFinal,
      validade: validadeFinal,
      dVal: validadeFinal,
      lote: loteFinal,
      nLote: loteFinal,
    };

    setProdutosLeitura(prev => {
      const idx = prev.findIndex(p => saoProdutosIguais(p, produtoComApres));
      if (idx === -1) return [...prev, produtoComApres];

      const existente = prev[idx];
      const novaQtd = (existente.quantidade || 0) + (produtoComApres.quantidade || 1);
      const vUn = normalizarNumero(produtoComApres.valorUnitario ?? existente.valorUnitario ?? produtoComApres.vUnCom ?? existente.vUnCom);
      const vTot = vUn * novaQtd;

      const atualizado: ProdutoLeitura = {
        ...existente,
        ...produtoComApres,
        quantidade: novaQtd,
        valorUnitario: vUn,
        valorTotal: vTot,
        qCom: novaQtd,
        vUnCom: vUn,
        vProd: vTot,
      };

      const novaLista = [...prev];
      novaLista[idx] = atualizado;
      return novaLista;
    });
  };

  // Função para adicionar vários produtos de uma vez (NF-e via QR Code)
  const handleVariosProdutosEncontrados = (novosProdutos: ProdutoLeitura[], emitente?: Emitente) => {
    setEmitenteAtual(emitente);
    const dataRecebimento = new Date().toISOString().slice(0, 10);
    const produtosNormalizados = novosProdutos.map((produto) => {
      const qtd = Number(produto.quantidade || produto.qCom || 0) || 1;
      const infoApres = (!produto.qtdPorApresentacao || produto.qtdPorApresentacao <= 0)
        ? inferirQtdPorApresentacaoXml(produto.unidade || produto.uCom, qtd)
        : {};
      const textoDescricao = String(produto.nome || produto.xProd || '');
      const extracao = (!produto.validade || !produto.lote) ? extrairValidadeELoteDoTexto(textoDescricao) : null;
      const validadeFinal = produto.validade || produto.dVal || extracao?.validade || '';
      const loteFinal = produto.lote || produto.nLote || extracao?.lote || '';

      // Auto-vínculo inteligente de grupo e classificação
      let grupoIdInferido = produto.grupoId;
      if (!grupoIdInferido) {
        const cProdNorm = String(produto.cProd || produto.codigo || '').trim().toLowerCase();
        const nomeNorm = String(produto.nome || produto.xProd || '').trim().toLowerCase();

        const historico = (produtos || []).find((p: any) => {
          const codP = String(p.codigo || p.cProd || '').trim().toLowerCase();
          const nomeP = String(p.nome || p.xProd || '').trim().toLowerCase();
          return (cProdNorm && codP === cProdNorm && p.grupoId) || (nomeNorm && nomeP === nomeNorm && p.grupoId);
        });

        if (historico?.grupoId) {
          grupoIdInferido = historico.grupoId;
        } else {
          const sugestaoLocal = classificarItemLocalmente(
            {
              idx: 0,
              cProd: produto.cProd || produto.codigo,
              cEAN: produto.cEAN,
              xProd: textoDescricao,
              NCM: produto.NCM,
            },
            gruposPersonalizadosDisponiveis || []
          );
          if (sugestaoLocal.faixa === 'auto' && sugestaoLocal.grupoId) {
            grupoIdInferido = sugestaoLocal.grupoId;
          }
        }
      }

      let classificacaoFinal = produto.classificacao;
      if (grupoIdInferido) {
        const { registro } = sincronizarClassificacaoComGrupo(
          { ...produto, grupoId: grupoIdInferido },
          gruposPersonalizadosDisponiveis,
          { limparQuandoSemGrupo: false }
        );
        classificacaoFinal = registro.classificacao;
      }

      return {
        ...produto,
        ...infoApres,
        grupoId: grupoIdInferido,
        classificacao: classificacaoFinal,
        validade: validadeFinal,
        dVal: validadeFinal,
        lote: loteFinal,
        nLote: loteFinal,
        dataRecebimento: produto.dataRecebimento || dataRecebimento,
        fornecedor: produto.fornecedor || emitente?.xNome || '',
        cnpjFornecedor: produto.cnpjFornecedor || emitente?.CNPJ || emitente?.CPF || '',
        responsavelRecebimento: produto.responsavelRecebimento || session?.nome || '',
        aprovacaoUso: produto.aprovacaoUso || 'Pendente',
      };
    });
    const listaAtualizada: ProdutoLeitura[] = [];
    let mesclados = 0;

    for (const produtoRaw of produtosNormalizados) {
      const produto = produtoRaw;
      const idx = listaAtualizada.findIndex((p) => saoProdutosIguais(p, produto));
      if (idx !== -1) {
        const existente = listaAtualizada[idx];
        const novaQtd = (existente.quantidade || 0) + (produto.quantidade || 1);
        const vUn = normalizarNumero(produto.valorUnitario ?? existente.valorUnitario ?? produto.vUnCom ?? existente.vUnCom);
        const vTot = vUn * novaQtd;

        listaAtualizada[idx] = {
          ...existente,
          ...produto,
          quantidade: novaQtd,
          valorUnitario: vUn,
          valorTotal: vTot,
          qCom: novaQtd,
          vUnCom: vUn,
          vProd: vTot,
        };
        mesclados++;
      } else {
        listaAtualizada.push(produto);
      }
    }

    setProdutosLeitura(listaAtualizada);
    setResumoImportacao({
      adicionados: listaAtualizada.length,
      mesclados,
      fornecedor: emitente?.xNome,
    });
  };

  // Função para remover produto da lista de leitura
  const removerProdutoLeitura = (index: number) => {
    setProdutosLeitura(prev => prev.filter((_, i) => i !== index));
  };

  // Função para adicionar produto manualmente (recibo)
  const adicionarProdutoManual = () => {
    const nome = String(formManual.nome || '').trim();
    const codigoInformado = String(formManual.codigo || '').trim();
    const unidade = String(formManual.unidade || 'UN').trim() || 'UN';
    const categoria = String(formManual.categoria || 'Coleta e Laboratório').trim();
    const grupoId = String(formManual.grupoId || '').trim();

    // Preço unitário: pode vir como valorUnitario (number/string) ou precoUnitario (string)
    let precoUnit = 0;
    if (typeof (formManual as any).valorUnitario === 'number' && Number.isFinite((formManual as any).valorUnitario)) {
      precoUnit = (formManual as any).valorUnitario;
    } else if ((formManual as any).valorUnitario) {
      precoUnit = parseFloat(String((formManual as any).valorUnitario).replace(/\./g, '').replace(',', '.')) || 0;
    } else if (formManual.precoUnitario) {
      precoUnit = parseFloat(String(formManual.precoUnitario).replace(/\./g, '').replace(',', '.')) || 0;
    }

    // Quantidade por apresentação e unidades por conteúdo
    const qtdPorApresentacao = normalizarQtdPorApresentacao((formManual as any).qtdPorApresentacao);
    const unidadesPorConteudo = normalizarUnidadeConteudo((formManual as any).unidadesPorConteudo) || String((formManual as any).unidadesPorConteudo || '').trim() || 'UN';

    // Quantidade e lotes
    const qtdDireta = parseInt(String((formManual as any).quantidade)) || 0;
    const loteDireto = String((formManual as any).lote || '').trim();
    const validadeDireta = formatarValidadeInput(String((formManual as any).validade || '').trim());

    let lotesProcessados: Array<{ quantidade: number; lote: string; validade: string }> = [];

    if (Array.isArray(formManual.lotes) && formManual.lotes.length > 0 && formManual.lotes.some(l => l.lote || l.validade || (l.quantidade && l.quantidade !== 1))) {
      lotesProcessados = formManual.lotes
        .map(l => ({
          quantidade: parseInt(String(l.quantidade)) || 0,
          lote: String(l.lote || '').trim(),
          validade: formatarValidadeInput(String(l.validade || '').trim()),
        }))
        .filter(l => l.quantidade > 0);
    }

    if (lotesProcessados.length === 0) {
      lotesProcessados = [{
        quantidade: qtdDireta > 0 ? qtdDireta : 1,
        lote: loteDireto,
        validade: validadeDireta,
      }];
    }

    const qtdTotal = lotesProcessados.reduce((acc, l) => acc + l.quantidade, 0);

    const erros = validarConteudoManual({
      nome,
      quantidadeTotal: qtdTotal,
      qtdPorApresentacao,
      unidadesPorConteudo,
    });

    let classificacaoFinal = String(formManual.classificacao || '').trim();
    if (grupoId) {
      const estadoGrupo = obterEstadoClassificacaoGrupo(gruposPersonalizadosDisponiveis, grupoId);
      if (!estadoGrupo.classificacao) {
        erros.grupo = estadoGrupo.alerta || 'O grupo selecionado precisa ter uma classificação vinculada antes do cadastro do produto.';
      } else if (!classificacaoFinal) {
        classificacaoFinal = estadoGrupo.classificacao;
      }
    }

    if (Object.keys(erros).length > 0) {
      setErrosManual(erros);
      return;
    }

    const baseCodigo = codigoInformado || `MANUAL_${normalizarChave(nome).slice(0, 24)}`;
    const responsavel = String(session?.nome || '').trim();
    const dataAtual = new Date().toISOString().slice(0, 10);

    const produtosManuais: ProdutoLeitura[] = lotesProcessados.map(l => {
      const precoTot = Math.round(precoUnit * l.quantidade * 100) / 100;
      return {
        codigo: baseCodigo,
        nome,
        quantidade: l.quantidade,
        unidade,
        qtdPorApresentacao,
        unidadesPorConteudo,
        valorUnitario: precoUnit,
        valorTotal: precoTot,
        validade: l.validade,
        lote: l.lote,
        nLote: l.lote,
        dVal: l.validade,
        categoria,
        classificacao: classificacaoFinal || undefined,
        grupoId: grupoId || undefined,
        fornecedor: String(formManual.fornecedor || '').trim(),
        cnpjFornecedor: '',
        dataRecebimento: dataAtual,
        notaFiscal: '',
        fabricante: '',
        condicaoTransporte: '',
        temperaturaChegada: '',
        faixaTemperatura: '',
        embalagemIntacta: '',
        lacreIntegro: '',
        aprovacaoUso: 'Pendente',
        responsavelRecebimento: responsavel,
        observacoesRecebimento: '',
        acaoNc: '',
        localizacao: String(formManual.localizacao || '').trim(),
        cProd: baseCodigo,
        xProd: nome,
        uCom: unidade,
        qCom: l.quantidade,
        vUnCom: precoUnit,
        vProd: precoTot,
      };
    });

    setProdutosLeitura(prev => [...prev, ...produtosManuais]);
    setErrosManual({});
    setEtapa3MensagemErro('');
    setFormManual({
      codigo: '',
      nome: '',
      categoria: 'Coleta e Laboratório',
      classificacao: '',
      grupoId: '',
      fornecedor: '',
      localizacao: '',
      unidade: 'UN',
      quantidade: 1,
      qtdPorApresentacao: '' as any,
      unidadesPorConteudo: 'UN',
      valorUnitario: undefined,
      precoUnitario: '',
      precoTotal: '',
      lote: '',
      validade: '',
      lotes: [{ quantidade: 1, lote: '', validade: '' }],
    });
    setMostrarFormManual(false);
  };

  // Função para calcular automaticamente quando muda quantidade ou preço unitário
  const calcularPrecoTotal = () => {
    const qtd = (formManual.lotes || []).reduce((acc, l) => acc + (parseInt(String(l.quantidade)) || 0), 0) || (formManual as any).quantidade || 1;
    const precoUnit = typeof (formManual as any).valorUnitario === 'number'
      ? (formManual as any).valorUnitario
      : parseFloat(String((formManual as any).valorUnitario || formManual.precoUnitario || '').replace(',', '.')) || 0;
    return (qtd * precoUnit).toFixed(2);
  };

  const formatarDataDigitada = (valor: string) => {
    const digitos = valor.replace(/\D/g, '').slice(0, 8);
    const dia = digitos.slice(0, 2);
    const mes = digitos.slice(2, 4);
    const ano = digitos.slice(4, 8);
    return [dia, mes, ano].filter(Boolean).join('/');
  };

  const formatarValidadeInput = (valor: string) => {
    const norm = normalizarValidade(valor);
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(norm)) return norm;
    return formatarDataDigitada(valor);
  };

  // Função para finalizar a entrada
  const finalizarEntrada = async () => {
    try {
      if (!canManageStock) {
        alert('Seu perfil está em modo somente leitura para este módulo.');
        return;
      }
      if (produtosLeitura.length === 0) {
        alert('Adicione pelo menos um item antes de finalizar a entrada.');
        return;
      }

      const itensComTotalInvalido = produtosLeitura.filter(
        (item) => calcularTotalItemConsolidado(item.quantidade, item.qtdPorApresentacao, item.unidadesPorConteudo, item.unidade ?? item.uCom) <= 0
      );
      if (itensComTotalInvalido.length > 0) {
        alert('Todos os itens precisam ter um total individual válido maior que 0.');
        return;
      }

      const totalItensConsolidado = calcularTotalConsolidadoItens(produtosLeitura);
      const totalItensValidado = produtosLeitura.reduce(
        (acc, item) => acc + calcularTotalItemConsolidado(item.quantidade, item.qtdPorApresentacao, item.unidadesPorConteudo, item.unidade ?? item.uCom),
        0
      );
      if (Math.abs(totalItensConsolidado - totalItensValidado) > 0.0001) {
        alert('O total consolidado dos itens diverge da soma dos totais individuais. Revise os itens antes de continuar.');
        return;
      }

      if (itensComGrupoSemClassificacao.length > 0) {
        const primeiroItemInvalido = itensComGrupoSemClassificacao[0];
        const estadoGrupo = obterEstadoClassificacaoGrupo(
          gruposPersonalizadosDisponiveis,
          primeiroItemInvalido.grupoId,
        );
        alert(
          estadoGrupo.alerta ||
          'Existe pelo menos um item com grupo vinculado, mas sem classificação configurada para esse grupo.',
        );
        return;
      }

      // 1. Ativar tela de carregamento
      setProcessandoEntrada(true);
      setStatusProcessamentoEntrada('Bloqueando os itens no estoque atual e preparando entrada...');

      const itensFaltantesPedido = conferenciaPedidoSelecionado?.itensFaltantes || [];

      // 2. Consultar base atual do servidor apenas para mapear IDs existentes (sem sobrescrever saldos concorrentes)
      let baseProdutosAtual: Produto[] = [...produtos];
      if (typeof navigator === 'undefined' || navigator.onLine) {
        try {
          const { data: latestData } = await fetchSupabaseJson<any>(produtosPath, undefined, {
            retries: 0,
            timeoutMs: 8_000,
          });
          if (Array.isArray(latestData?.produtos)) {
            baseProdutosAtual = latestData.produtos.filter((p: any) => p && p.id);
          }
        } catch {
          // Mantém estado local atual caso o refetch rápido falhe
        }
      }

      let novos = 0;
      let somados = 0;
      let valorTotalEntrada = 0;
      const movimentosPorId = new Map<string, { id: string; quantidade: number; produtoPatch: Record<string, unknown> }>();
      const itensResumo: Array<{
        id: string;
        codigo: string;
        nome: string;
        classificacao?: string;
        quantidade: number;
        quantidadeAnterior?: number;
        quantidadeAtual?: number;
        unidade: string;
        lote: string;
        validade: string;
      }> = [];

      for (const produtoLeitura of produtosLeitura) {
        const loteEntrada = String(produtoLeitura.lote || produtoLeitura.nLote || '');
        const validadeEntradaRaw = String(produtoLeitura.validade || produtoLeitura.dVal || '').trim();
        const validadeEntrada = normalizarValidade(validadeEntradaRaw) || validadeEntradaRaw;
        const idEntrada = criarIdEstoque(String(produtoLeitura.codigo || ''), loteEntrada, validadeEntrada);
        const produtoExistente = baseProdutosAtual.find(p =>
          p.id === idEntrada ||
          (
            normalizarTexto(p.codigo) === normalizarTexto(produtoLeitura.codigo) &&
            normalizarTexto(p.lote) === normalizarTexto(loteEntrada) &&
            normalizarTexto(p.validade) === normalizarTexto(validadeEntrada)
          )
        );

        const valorUnit = Number(produtoLeitura.valorUnitario ?? produtoLeitura.vUnCom ?? 0) || 0;
        const qtdItem = Number(produtoLeitura.quantidade || produtoLeitura.qCom || 1) || 1;
        const vTot = valorUnit > 0 && qtdItem > 0 ? Math.round(qtdItem * valorUnit * 100) / 100 : (Number(produtoLeitura.valorTotal ?? produtoLeitura.vProd ?? 0) || 0);
        valorTotalEntrada += vTot;
        const idRegistrado = produtoExistente ? produtoExistente.id : idEntrada;

        const patchItem: Record<string, unknown> = produtoExistente
          ? {
              id: idRegistrado,
              lote: loteEntrada || produtoExistente.lote,
              validade: validadeEntrada || produtoExistente.validade,
              nfeDetails: produtoLeitura,
              emitente: emitenteAtual,
              categoria: produtoLeitura.categoria || produtoExistente.categoria,
              classificacao: produtoLeitura.classificacao || produtoExistente.classificacao,
              grupoId: produtoLeitura.grupoId || produtoExistente.grupoId,
              localizacao: produtoLeitura.localizacao || produtoExistente.localizacao,
              fornecedor: produtoLeitura.fornecedor || emitenteAtual?.xNome || produtoExistente.fornecedor,
            }
          : {
              id: idRegistrado,
              codigo: produtoLeitura.codigo,
              nome: produtoLeitura.nome,
              categoria: produtoLeitura.categoria || 'Coleta e Laboratório',
              classificacao: produtoLeitura.classificacao,
              grupoId: produtoLeitura.grupoId,
              lote: loteEntrada,
              localizacao: produtoLeitura.localizacao || '',
              qtdReservada: 0,
              validade: validadeEntrada,
              fornecedor: produtoLeitura.fornecedor || emitenteAtual?.xNome || '',
              unidade: produtoLeitura.unidade,
              nfeDetails: produtoLeitura,
              emitente: emitenteAtual,
            };

        const prevMov = movimentosPorId.get(idRegistrado);
        movimentosPorId.set(idRegistrado, {
          id: idRegistrado,
          quantidade: Number((((prevMov?.quantidade || 0) + qtdItem)).toFixed(4)),
          produtoPatch: patchItem,
        });

        itensResumo.push({
          id: idRegistrado,
          codigo: String(produtoLeitura.codigo || ''),
          nome: String(produtoLeitura.nome || ''),
          classificacao: produtoLeitura.classificacao,
          quantidade: qtdItem,
          unidade: String(produtoLeitura.unidade || ''),
          lote: loteEntrada,
          validade: validadeEntrada,
        });
      }

      // 3. Bloquear os itens, somar atomicamente no servidor e reafirmar as quantidades finais
      const { resultados: resultadosEntrada, listaReafirmada } = await executarMovimentacaoComBloqueioEReafirmacao({
        operacao: 'entrada',
        movimentos: Array.from(movimentosPorId.values()),
        audit: {
          type: 'entrada',
          totalProdutos: produtosLeitura.length,
          totalItensConsolidado,
          fornecedor: emitenteAtual?.xNome,
          itens: itensResumo.map((item) => ({
            id: item.id,
            codigo: item.codigo,
            nome: item.nome,
            classificacao: item.classificacao,
            quantidade: item.quantidade,
            unidade: item.unidade,
            lote: item.lote,
            validade: item.validade,
          })),
        },
        onStatus: (msg) => setStatusProcessamentoEntrada(msg),
      });

      const resultadosEntradaPorId = new Map(resultadosEntrada.map((r) => [r.id, r]));
      const idsContados = new Set<string>();
      for (const r of resultadosEntrada) {
        if (idsContados.has(r.id)) continue;
        idsContados.add(r.id);
        if (r.saldoAnterior <= 0) novos++;
        else somados++;
      }

      const itensResumoConfirmados = itensResumo.map((it) => {
        const res = resultadosEntradaPorId.get(it.id);
        if (!res) return it;
        return {
          ...it,
          quantidadeAnterior: res.saldoAnterior,
          quantidadeAtual: res.saldoAtual,
        };
      });

      const novaListaProdutos = listaReafirmada.length > 0 ? listaReafirmada : produtos;
      await carregarHistorico();

      // 4. Salvar o documento separadamente
      const novoDocumento: DocumentoEntrada = {
        id: Date.now().toString(),
        data: new Date(),
        produtos: produtosLeitura,
        emitente: emitenteAtual,
        totalItensConsolidado,
        totalItensOrigem: 'Derivado da soma dos totais individuais (Qtd. x Qtd. por Apres.) dos itens do movimento.',
      };
      setDocumentos(prev => [...prev, novoDocumento]);

      let mensagemPendencia = '';
      if (pedidoRecebimentoSelecionado) {
        setStatusProcessamentoEntrada('Processando conferência e pedido de faltantes...');
        if (itensFaltantesPedido.length > 0) {
          const pedidoFaltantes = criarPedidoRecebimentoPendenteComItens({
            pedidoBase: pedidoRecebimentoSelecionado,
            itensEsperados: itensFaltantesPedido.map((registro) => ({
              ...registro.item,
              quantidade:
                registro.quantidadeFaltante > 0
                  ? String(Number(registro.quantidadeFaltante.toFixed(2)).toString()).replace('.', ',')
                  : registro.item.quantidade,
            })),
            nome: `${pedidoRecebimentoSelecionado.nome} - Faltantes`,
            valorTotal: pedidoRecebimentoSelecionado.valorTotal,
          });

          let notificado = false;
          if (pedidoFaltantes.saved?.fornecedorId) {
            try {
              const respostaNotificacao = await notificarFaltaPedido({
                fornecedorId: pedidoFaltantes.saved.fornecedorId,
                pedidoNome: pedidoFaltantes.saved.nome,
                fornecedorNome: pedidoFaltantes.saved.fornecedorNome,
                itensFaltantes: itensFaltantesPedido.map((registro) => ({
                  nomeProduto: registro.item.nomeProduto,
                  grupo: registro.item.grupo,
                  quantidade: registro.item.quantidade,
                  unidade: registro.item.unidade,
                })),
              });
              notificado = respostaNotificacao.notificationSent;
            } catch {
              notificado = false;
            }
          }

          mensagemPendencia =
            `${itensFaltantesPedido.length} item(ns) faltaram nesta entrada. ` +
            `Foi criado um novo pedido com os faltantes.` +
            (notificado
              ? ' O representante comercial foi notificado.'
              : ' O pedido foi criado, mas a notificação não pôde ser enviada automaticamente.');
        }
        marcarPedidoRecebimentoFinalizado(pedidoRecebimentoSelecionado.id);
        carregarPedidosRecebimentoPendentes();
      }

      setStatusProcessamentoEntrada('Concluindo entrada...');
      // Pequeno delay para transição suave de UI
      await new Promise((r) => setTimeout(r, 600));

      const qtdProdutosProcessados = produtosLeitura.length;
      const fornecedorNome = emitenteAtual?.xNome || (pedidoRecebimentoSelecionado ? pedidoRecebimentoSelecionado.fornecedorNome : undefined);

      // 5. Limpar o formulário e fechar modal de leitura
      setProdutosLeitura([]);
      setPedidoRecebimentoSelecionadoId('');
      setModal(null);
      setResumoCadastro(null);
      setEmitenteAtual(undefined);
      setProcessandoEntrada(false);

      // Posiciona e atualiza a visão do sistema para o estoque imediatamente
      setEstoqueBuscado(true);
      trocarAba('estoque');
      setSearch('');
      setSearchAplicada('');
      setFiltroClassificacao('');
      setFiltroClassificacaoAplicada('');
      setFiltroGrupo('');
      setFiltroGrupoAplicado('');
      syncCentralFilterInputs('', '', '');
      setStatusFiltro('Todos');
      const idsEntrada = novaListaProdutos
        .filter((p) => itensResumo.some((it) => it.codigo === p.codigo || it.nome === p.nome || it.lote === p.lote))
        .map((p) => p.id);
      setProdutosDestaqueIds(idsEntrada);

      // 6. Abrir tela de confirmação de entrada com os saldos reafirmados
      setModalConfirmacaoEntrada({
        totalProdutos: qtdProdutosProcessados,
        totalItensConsolidado,
        novos,
        somados,
        fornecedor: fornecedorNome,
        valorTotal: valorTotalEntrada,
        mensagemPendencia,
        itens: itensResumoConfirmados,
      });
    } catch (err: any) {
      console.error('[finalizarEntrada] Erro:', err);
      setProcessandoEntrada(false);
      const detalheErro = err?.data?.error || err?.message || 'Verifique sua conexão ou permissões e tente novamente.';
      alert(`Erro ao finalizar a entrada: ${detalheErro}`);
    }
  };

  const gruposResumo = useMemo(
    () => (!isUnidade ? calcularResumoGrupos(catalogoConfig, produtos) : []),
    [catalogoConfig, isUnidade, produtos],
  );
  const statusPorGrupoId = useMemo(
    () => new Map(gruposResumo.map((grupo) => [grupo.id, mapGrupoStatusToProdutoStatus(grupo.status)])),
    [gruposResumo],
  );

  // Pré-indexação O(1) de grupoId e status por produto (evita centenas de milhares de .normalize('NFD') por render)
  const gruposNormalizadosParaMatch = useMemo(
    () =>
      gruposPersonalizadosDisponiveis.map((g) => ({
        id: g.id,
        nomeNorm: normalizeEstoqueLookupText(g.nome),
        refNorm: normalizeEstoqueLookupText(g.padraoReferencia),
      })),
    [gruposPersonalizadosDisponiveis],
  );

  const produtoGrupoIdMap = useMemo(() => {
    const mapa = new Map<string, string>();
    const grupoPorNomeExato = new Map<string, string>();
    for (const g of gruposNormalizadosParaMatch) {
      if (g.nomeNorm && !grupoPorNomeExato.has(g.nomeNorm)) {
        grupoPorNomeExato.set(g.nomeNorm, g.id);
      }
    }

    for (const p of produtos) {
      const itemConfigurado = resolveEstoqueConfigItem(p, itensConfiguracaoLookup);
      const direto = String(itemConfigurado?.grupoId || p.grupoId || p.nfeDetails?.grupoId || '').trim();
      if (direto) {
        mapa.set(p.id, direto);
        continue;
      }

      const nomeProd = normalizeEstoqueLookupText(p.nome);
      if (!nomeProd) {
        mapa.set(p.id, '');
        continue;
      }

      const exato = grupoPorNomeExato.get(nomeProd);
      if (exato) {
        mapa.set(p.id, exato);
        continue;
      }

      let encontrado = '';
      for (const g of gruposNormalizadosParaMatch) {
        if (g.refNorm && (nomeProd === g.refNorm || (g.refNorm.length >= 3 && nomeProd.includes(g.refNorm)))) {
          encontrado = g.id;
          break;
        }
      }
      if (!encontrado) {
        for (const g of gruposNormalizadosParaMatch) {
          if (g.nomeNorm && g.nomeNorm.length >= 4 && nomeProd.includes(g.nomeNorm)) {
            encontrado = g.id;
            break;
          }
        }
      }
      mapa.set(p.id, encontrado);
    }
    return mapa;
  }, [produtos, itensConfiguracaoLookup, gruposNormalizadosParaMatch]);

  const produtoStatusMap = useMemo(() => {
    const mapa = new Map<string, ProdutoStatus>();
    for (const p of produtos) {
      const gId = produtoGrupoIdMap.get(p.id) || '';
      mapa.set(p.id, getStatus(p, { grupoId: gId, statusPorGrupoId }));
    }
    return mapa;
  }, [produtos, produtoGrupoIdMap, statusPorGrupoId]);

  const getStatusProduto = useCallback(
    (produto: Produto): ProdutoStatus =>
      produtoStatusMap.get(produto.id) ??
      getStatus(produto, {
        grupoId: produtoGrupoIdMap.get(produto.id) || '',
        statusPorGrupoId,
      }),
    [produtoStatusMap, produtoGrupoIdMap, statusPorGrupoId],
  );

  const produtosComSaldo = useMemo(
    () =>
      produtos.filter((produto) => {
        const qtdDisponivel = Number(produto.qtdDisponivel || 0) || 0;
        const qtdReservada = Number(produto.qtdReservada || 0) || 0;
        return qtdDisponivel + qtdReservada > 0;
      }),
    [produtos],
  );

  const listaBaseEstoque = useMemo(() => {
    if (filtroEntradaReferencia && filtroEntradaReferencia.produtosIds.length > 0) {
      const idsRef = new Set(filtroEntradaReferencia.produtosIds);
      const doEstoque = produtos.filter((p) => idsRef.has(p.id));
      if (doEstoque.length > 0) return doEstoque;
    }
    return produtosComSaldo;
  }, [filtroEntradaReferencia, produtos, produtosComSaldo]);

  const searchEfetiva = isUnidade ? search : searchAplicada;
  const filtroClassificacaoEfetivo = isUnidade ? filtroClassificacao : filtroClassificacaoAplicada;
  const filtroGrupoEfetivo = isUnidade ? filtroGrupo : filtroGrupoAplicado;
  const deferredSearch = useDeferredValue(searchEfetiva);

  const filtrados = useMemo(() => {
    if (!isUnidade && !estoqueBuscado) return [];
    const termo = deferredSearch.trim().toLowerCase();
    const termoClassificacao = filtroClassificacaoEfetivo.trim().toLowerCase();
    const termoGrupo = filtroGrupoEfetivo.trim().toLowerCase();
    const stFiltro = statusFiltro === 'Crítico' ? 'critico' : statusFiltro.toLowerCase();

    return listaBaseEstoque.filter((p) => {
      const grupoId = produtoGrupoIdMap.get(p.id) || '';
      const grupoObj = grupoId ? gruposMapPorId.get(grupoId) : undefined;
      if (
        termoClassificacao &&
        termoClassificacao !== 'todas' &&
        termoClassificacao !== 'todas as classificações'
      ) {
        const classifProduto = String(p.classificacao || '').toLowerCase();
        if (!classifProduto.includes(termoClassificacao)) {
          return false;
        }
      }
      if (
        termoGrupo &&
        termoGrupo !== 'todos' &&
        termoGrupo !== 'todos os grupos'
      ) {
        if (termoGrupo === '__sem_grupo__' || termoGrupo === 'sem grupo') {
          if (grupoId) return false;
        } else {
          const grupoNome = String(grupoObj?.nome || '').toLowerCase();
          const bateGrupo =
            grupoId.toLowerCase() === termoGrupo ||
            grupoNome.includes(termoGrupo) ||
            (grupoObj ? matchGrupoComPalavrasChave(grupoObj, filtroGrupoEfetivo) : false);
          if (!bateGrupo) {
            return false;
          }
        }
      }
      if (statusFiltro !== 'Todos' && getStatusProduto(p) !== stFiltro) {
        return false;
      }
      if (!termo) return true;
      if (p.nome.toLowerCase().includes(termo) || p.codigo.toLowerCase().includes(termo)) {
        return true;
      }
      return grupoObj ? matchGrupoComPalavrasChave(grupoObj, deferredSearch) : false;
    });
  }, [
    isUnidade,
    estoqueBuscado,
    listaBaseEstoque,
    deferredSearch,
    filtroClassificacaoEfetivo,
    filtroGrupoEfetivo,
    statusFiltro,
    produtoGrupoIdMap,
    gruposMapPorId,
    getStatusProduto,
  ]);

  const [paginaEstoque, setPaginaEstoque] = useState(1);
  const [itensPorPaginaEstoque, setItensPorPaginaEstoque] = useState<number>(60);

  useEffect(() => {
    setPaginaEstoque(1);
  }, [deferredSearch, filtroClassificacaoEfetivo, filtroGrupoEfetivo, statusFiltro, filtroEntradaReferencia, itensPorPaginaEstoque]);

  const totalPaginasEstoque = useMemo(
    () => (itensPorPaginaEstoque <= 0 ? 1 : Math.max(1, Math.ceil(filtrados.length / itensPorPaginaEstoque))),
    [filtrados.length, itensPorPaginaEstoque],
  );

  const filtradosPaginados = useMemo(() => {
    if (itensPorPaginaEstoque <= 0 || filtrados.length <= itensPorPaginaEstoque) return filtrados;
    const inicio = (Math.min(paginaEstoque, totalPaginasEstoque) - 1) * itensPorPaginaEstoque;
    return filtrados.slice(inicio, inicio + itensPorPaginaEstoque);
  }, [filtrados, paginaEstoque, totalPaginasEstoque, itensPorPaginaEstoque]);

  const produtosDestaqueSet = useMemo(() => {
    const s = new Set<string>(produtosDestaqueIds);
    if (filtroEntradaReferencia?.produtosIds) {
      for (const id of filtroEntradaReferencia.produtosIds) s.add(id);
    }
    return s;
  }, [produtosDestaqueIds, filtroEntradaReferencia]);

  const divergenciasPorEvento = useMemo(() => {
    if (abaAtiva !== 'historico' || historico.length === 0 || (atualizandoServidor && produtos.length === 0)) {
      return new Map<string, number>();
    }
    return mapearDivergenciasPorEvento(historico, produtos);
  }, [abaAtiva, historico, produtos, atualizandoServidor]);

  const filtrosAtivos =
    Boolean(searchEfetiva.trim()) ||
    Boolean(filtroEntradaReferencia) ||
    Boolean(filtroClassificacaoEfetivo.trim()) ||
    Boolean(filtroGrupoEfetivo.trim()) ||
    statusFiltro !== 'Todos';

  const resumoTotalFiltrados = useMemo(
    () => (filtrosAtivos && (isUnidade || estoqueBuscado) ? formatarResumoTotalProdutos(filtrados, getUnidadeProduto) : ''),
    [filtrosAtivos, isUnidade, estoqueBuscado, filtrados, getUnidadeProduto],
  );

  const { valorTotalEstoque, totalItensEstoque } = useMemo(() => {
    let valorTotal = 0;
    let totalItens = 0;
    for (const p of produtosComSaldo) {
      const valorUnitario = p.nfeDetails?.valorUnitario || 0;
      valorTotal += p.qtdDisponivel * valorUnitario;
      const qtdPorApresentacao = (p as any)?.qtdPorApresentacao ?? p.nfeDetails?.qtdPorApresentacao;
      const unidadesPorConteudo = (p as any)?.unidadesPorConteudo ?? (p.nfeDetails as any)?.unidadesPorConteudo;
      totalItens += calcularTotalItemConsolidado(
        p.qtdDisponivel,
        qtdPorApresentacao,
        unidadesPorConteudo,
        p.unidade ?? (p as any)?.uCom,
      );
    }
    return { valorTotalEstoque: valorTotal, totalItensEstoque: totalItens };
  }, [produtosComSaldo]);
  const totalProdutos = produtosComSaldo.length;
  const totalItensMovimento = useMemo(() => calcularTotalConsolidadoItens(produtosLeitura), [produtosLeitura]);
  const itensMovimentoInvalidos = useMemo(
    () =>
      produtosLeitura.filter(
        (p) => calcularTotalItemConsolidado(p.quantidade, p.qtdPorApresentacao, p.unidadesPorConteudo, p.unidade ?? p.uCom) <= 0,
      ),
    [produtosLeitura],
  );
  const gruposComAlerta = useMemo(
    () => (abaAtiva === 'resumo' ? gruposResumo.filter((grupo) => grupo.status !== 'ok') : []),
    [abaAtiva, gruposResumo],
  );
  const produtosVencendo = useMemo(
    () => (abaAtiva === 'resumo' ? produtosComSaldo.filter((produto) => getStatusProduto(produto) === 'vencendo') : []),
    [abaAtiva, produtosComSaldo, getStatusProduto],
  );
  const produtosVencidos = useMemo(
    () => (abaAtiva === 'resumo' ? produtosComSaldo.filter((produto) => getStatusProduto(produto) === 'vencido') : []),
    [abaAtiva, produtosComSaldo, getStatusProduto],
  );
  const classificacoesDisponiveis = useMemo(() => {
    const base = catalogoConfig?.classificacoes && catalogoConfig.classificacoes.length > 0
      ? [
        ...catalogoConfig.classificacoes,
        ...produtosComSaldo.map((produto) => String(produto.classificacao || '')),
      ]
      : [
        ...CLASSIFICACOES_LIST,
        ...produtosComSaldo.map((produto) => String(produto.classificacao || '')),
      ];
    const unicos = new Set<string>();
    const result: string[] = [];
    for (const value of base) {
      const nome = String(value || '').trim();
      const key = nome.toLowerCase();
      if (!nome || unicos.has(key)) continue;
      unicos.add(key);
      result.push(nome);
    }
    return result.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [catalogoConfig?.classificacoes, produtosComSaldo]);
  const opcoesFiltroClassificacao = useMemo(
    () => ['Todas', ...classificacoesDisponiveis],
    [classificacoesDisponiveis],
  );
  const opcoesFiltroGrupo = useMemo(() => {
    const gruposMap = new Map<string, { nome: string; palavrasChaveStr?: string }>();

    for (const grupo of gruposPersonalizadosDisponiveis) {
      const grupoId = String(grupo.id || '').trim();
      const grupoNome = String(grupo.nome || '').trim();
      if (!grupoId || !grupoNome) continue;
      const kwStr = formatarPalavrasChaveString(grupo.palavrasChave);
      gruposMap.set(grupoId, { nome: grupoNome, palavrasChaveStr: kwStr });
    }

    for (const produto of produtosComSaldo) {
      const grupoId = produtoGrupoIdMap.get(produto.id) || '';
      if (!grupoId || gruposMap.has(grupoId)) continue;
      gruposMap.set(grupoId, { nome: 'Grupo sem nome' });
    }

    const hasSemGrupo = produtosComSaldo.some((produto) => !(produtoGrupoIdMap.get(produto.id) || ''));
    const opcoes = Array.from(gruposMap.entries())
      .map(([value, info]) => ({
        value,
        label: info.palavrasChaveStr ? `${info.nome} (🏷️ ${info.palavrasChaveStr})` : info.nome,
        nome: info.nome,
        palavrasChaveStr: info.palavrasChaveStr,
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

    return [
      { value: 'Todos', label: 'Todos os grupos', nome: 'Todos os grupos' },
      ...(hasSemGrupo ? [{ value: '__sem_grupo__', label: 'Sem grupo', nome: 'Sem grupo' }] : []),
      ...opcoes,
    ];
  }, [gruposPersonalizadosDisponiveis, produtosComSaldo, produtoGrupoIdMap]);
  const estadoGrupoManual = useMemo(
    () => obterEstadoClassificacaoGrupo(gruposPersonalizadosDisponiveis, formManual.grupoId),
    [gruposPersonalizadosDisponiveis, formManual.grupoId],
  );
  const itensComGrupoSemClassificacao = useMemo(
    () =>
      produtosLeitura.filter((item) => {
        const grupoId = String(item.grupoId || '').trim();
        if (!grupoId) return false;
        return !obterEstadoClassificacaoGrupo(gruposPersonalizadosDisponiveis, grupoId).classificacao;
      }),
    [gruposPersonalizadosDisponiveis, produtosLeitura],
  );
  const pedidoRecebimentoSelecionado = useMemo(
    () =>
      pedidosRecebimentoPendentes.find((pedido) => pedido.id === pedidoRecebimentoSelecionadoId) || null,
    [pedidoRecebimentoSelecionadoId, pedidosRecebimentoPendentes],
  );
  const conferenciaPedidoSelecionado = useMemo(
    () =>
      pedidoRecebimentoSelecionado
        ? conferirPedidoRecebimentoComProdutos(
          pedidoRecebimentoSelecionado,
          produtosLeitura,
          gruposPersonalizadosDisponiveis,
        )
        : null,
    [pedidoRecebimentoSelecionado, produtosLeitura, gruposPersonalizadosDisponiveis],
  );
  const pedidosRecebimentoDisponiveis = useMemo(
    () => pedidosRecebimentoPendentes.filter((pedido) => pedido.status === 'pendente'),
    [pedidosRecebimentoPendentes],
  );
  const pedidosRecebimentoFinalizados = useMemo(
    () => pedidosRecebimentoPendentes.filter((pedido) => pedido.status === 'finalizado'),
    [pedidosRecebimentoPendentes],
  );
  const grupoDetalheSelecionado = useMemo(
    () =>
      produtoDetalheSelecionado?.grupoId
        ? gruposPersonalizadosDisponiveis.find((grupo) => grupo.id === produtoDetalheSelecionado.grupoId) || null
        : null,
    [gruposPersonalizadosDisponiveis, produtoDetalheSelecionado?.grupoId],
  );
  const estadoGrupoDetalhe = useMemo(
    () => obterEstadoClassificacaoGrupo(gruposPersonalizadosDisponiveis, produtoDetalheSelecionado?.grupoId),
    [gruposPersonalizadosDisponiveis, produtoDetalheSelecionado?.grupoId],
  );

  useEffect(() => {
    setFormManual((prev) => {
      if (!String(prev.grupoId || '').trim()) return prev;
      const { registro } = sincronizarClassificacaoComGrupo(
        {
          grupoId: prev.grupoId || undefined,
          classificacao: prev.classificacao || undefined,
        },
        gruposPersonalizadosDisponiveis,
      );
      const proximoGrupoId = registro.grupoId || '';
      const proximaClassificacao = registro.classificacao || '';
      if (proximoGrupoId === prev.grupoId && proximaClassificacao === prev.classificacao) {
        return prev;
      }
      return {
        ...prev,
        grupoId: proximoGrupoId,
        classificacao: proximaClassificacao,
      };
    });
    setProdutosLeitura((prev) =>
      prev.map((item) => {
        if (!String(item.grupoId || '').trim()) return item;
        const { registro } = sincronizarClassificacaoComGrupo(item, gruposPersonalizadosDisponiveis);
        if (registro.grupoId === item.grupoId && registro.classificacao === item.classificacao) {
          return item;
        }
        return registro;
      }),
    );
    setProdutoDetalheSelecionado((prev) => {
      if (!prev || !String(prev.grupoId || '').trim()) return prev;
      const { registro } = sincronizarClassificacaoComGrupo(prev, gruposPersonalizadosDisponiveis);
      if (registro.grupoId === prev.grupoId && registro.classificacao === prev.classificacao) {
        return prev;
      }
      return registro;
    });
  }, [gruposPersonalizadosDisponiveis]);

  const podeEditarDetalhe = produtoDetalheIndex !== null || produtoDetalheEstoqueId !== null;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#F8F9FC] px-6 text-center gap-4">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#4169E1]"></div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[#1D2939]">Carregando estoque...</p>
          <p className="text-xs text-gray-500">Conectando ao servidor para atualizar os materiais.</p>
        </div>
        <button
          type="button"
          onClick={() => setLoading(false)}
          className="mt-1 px-4 py-2 rounded-xl border border-[#D0D5DD] bg-white hover:bg-gray-50 text-xs font-medium text-[#344054] transition"
        >
          Abrir estoque agora
        </button>
      </div>
    );
  }

  const conteudoAbaHistorico = (
    <>
      {/* Cards de Métricas e Resumo Dinâmico */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Ações Registradas</p>
            <p className="text-2xl font-bold mt-1 text-[#4169E1]">{statsHistorico.totalAcoes}</p>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {statsHistorico.temFiltrosAtivos ? `Filtradas de ${historico.length} no total` : 'Total no sistema'}
            </p>
          </div>
          <div className="w-[78px] h-[78px] rounded-2xl bg-blue-50/80 border border-blue-100 flex items-center justify-center p-2 shrink-0 shadow-xs">
            <img src={iconGraficoHistorico} alt="Ações Registradas" className="w-full h-full object-contain" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Entradas vs Saídas</p>
            <div className="flex items-center gap-3 mt-1">
              <span className="text-sm font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                +{statsHistorico.totalEntradas} ent
              </span>
              <span className="text-sm font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200">
                -{statsHistorico.totalSaidas} saí
              </span>
            </div>
            <p className="text-[11px] text-gray-400 mt-1">Movimentações filtradas</p>
          </div>
          <div className="w-[78px] h-[78px] rounded-2xl bg-blue-50/80 border border-blue-100 flex items-center justify-center p-2 shrink-0 shadow-xs">
            <img src={iconSyncHistorico} alt="Entradas vs Saídas" className="w-full h-full object-contain" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Itens Movimentados</p>
            <p className="text-2xl font-bold mt-1 text-indigo-600">{statsHistorico.totalItensMovimentados}</p>
            <p className="text-[11px] text-gray-400 mt-0.5">Volume total de unidades</p>
          </div>
          <div className="w-[90px] h-[90px] rounded-2xl bg-blue-50/80 border border-blue-100 flex items-center justify-center p-2 shrink-0 shadow-xs">
            <img src={iconCaixaHistorico} alt="Itens Movimentados" className="w-full h-full object-contain" />
          </div>
        </div>
      </div>

      {/* Barra de Filtros e Controles Avançados */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleBuscarHistorico();
        }}
        className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-[#F1F3F9] pb-4">
          <div>
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <span>Filtros do Histórico</span>
              {statsHistorico.temFiltrosAtivos && (
                <span className="px-2 py-0.5 bg-blue-50 border border-blue-200 text-[#3558C8] text-[11px] font-semibold rounded-full">
                  Filtros Ativos ({statsHistorico.totalAcoes} resultados)
                </span>
              )}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Filtre com precisão por colaborador, intervalo de datas, tipo de ação ou nome do produto.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(statsHistorico.temFiltrosAtivos ||
              historicoFiltroColaborador !== 'Todos' ||
              historicoFiltroDataInicio !== '' ||
              historicoFiltroDataFim !== '' ||
              historicoFiltroTipoAcao !== 'Todos' ||
              historicoAtalhoAtivo !== 'todos' ||
              (!isUnidade && historicoBuscado)) && (
                <button
                  type="button"
                  onClick={limparFiltrosHistorico}
                  className="px-3 py-1.5 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 transition text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                  Limpar filtros
                </button>
              )}
            <button
              type="submit"
              disabled={buscandoHistorico}
              aria-label="Buscar"
              className="px-4 py-1.5 bg-[#4169E1] hover:bg-[#3154B8] disabled:opacity-60 text-white rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {buscandoHistorico ? 'Buscando...' : 'Buscar'}
            </button>
            <button
              type="button"
              onClick={() => void handleBuscarHistorico()}
              disabled={historicoLoading}
              className="px-3.5 py-1.5 rounded-xl border border-[#C7D2FE] text-[#3558C8] hover:bg-[#EEF2FF] transition text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              title="Recarregar dados do histórico"
            >
              <svg className={`w-3.5 h-3.5 ${historicoLoading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              {historicoLoading ? 'Atualizando...' : 'Atualizar'}
            </button>
          </div>
        </div>

        {/* Grid de Controles Principais */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {/* Filtro por Colaborador */}
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider">
              Colaborador / Responsável
            </label>
            <div className="relative">
              <select
                value={historicoFiltroColaborador}
                onChange={(e) => setHistoricoFiltroColaborador(e.target.value)}
                className="w-full pl-3 pr-8 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-xs font-medium text-gray-800 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none transition"
              >
                <option value="Todos">Todos os colaboradores ({colaboradoresHistorico.length})</option>
                {colaboradoresHistorico.map((colab) => (
                  <option key={colab.nome} value={colab.nome}>
                    {colab.nome} ({colab.total} ação{colab.total > 1 ? 'ões' : ''})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Filtro por Tipo de Ação */}
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider">
              Tipo de Ação
            </label>
            <select
              value={historicoFiltroTipoAcao}
              onChange={(e) => setHistoricoFiltroTipoAcao(e.target.value)}
              className="w-full px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-xs font-medium text-gray-800 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none transition"
            >
              <option value="Todos">Todas as ações</option>
              <option value="entrada">📥 Entradas de Materiais</option>
              <option value="saida">📤 Saídas / Baixas de Estoque</option>
              <option value="ajuste">⚙️ Ajustes / Inventário / Lote</option>
              <option value="exclusao">🗑️ Exclusões de Produto</option>
            </select>
          </div>

          {/* Busca Textual */}
          <div className="space-y-1 sm:col-span-2 lg:col-span-1">
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider">
              Pesquisa Rápida
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <input
                ref={historicoBuscaInputRef}
                type="text"
                placeholder="Buscar por produto, lote, fornecedor, etc..."
                defaultValue={historicoBuscaTexto}
                onFocus={() => setMostrarSugestoesHistorico(true)}
                onBlur={() => {
                  setTimeout(() => setMostrarSugestoesHistorico(false), 150);
                }}
                onChange={(e) => {
                  setHistoricoBuscaInputTexto(e.target.value);
                  setMostrarSugestoesHistorico(true);
                }}
                className="w-full pl-9 pr-8 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-xs font-medium text-gray-800 placeholder-gray-400 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none transition"
              />
              {historicoBuscaInputTexto && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    if (historicoBuscaInputRef.current) {
                      historicoBuscaInputRef.current.value = '';
                    }
                    setHistoricoBuscaInputTexto('');
                    setHistoricoBuscaTexto('');
                    setHistoricoBuscaTextoAplicada('');
                    setMostrarSugestoesHistorico(false);
                  }}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  ✕
                </button>
              )}
              {mostrarSugestoesHistorico && sugestoesItensHistorico.length > 0 && (
                <ul
                  role="listbox"
                  aria-label="Sugestões de itens"
                  className="absolute z-30 mt-1 w-full bg-white border border-[#E2E8F0] rounded-xl shadow-lg max-h-56 overflow-y-auto py-1"
                >
                  {sugestoesItensHistorico.map((nomeItem) => (
                    <li key={nomeItem}>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          if (historicoBuscaInputRef.current) {
                            historicoBuscaInputRef.current.value = nomeItem;
                          }
                          setHistoricoBuscaInputTexto(nomeItem);
                          setHistoricoBuscaTexto(nomeItem);
                          setHistoricoBuscaTextoAplicada(nomeItem);
                          setHistoricoFiltroColaboradorAplicado(historicoFiltroColaborador);
                          setHistoricoFiltroDataInicioAplicado(historicoFiltroDataInicio);
                          setHistoricoFiltroDataFimAplicado(historicoFiltroDataFim);
                          setHistoricoFiltroTipoAcaoAplicado(historicoFiltroTipoAcao);
                          setMostrarSugestoesHistorico(false);
                          if (!isUnidade && !historicoBuscado) {
                            setHistoricoBuscado(true);
                          }
                        }}
                        className="w-full text-left px-3 py-2 text-xs text-gray-700 hover:bg-[#EEF2FF] hover:text-[#3558C8] transition cursor-pointer truncate"
                      >
                        {nomeItem}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Filtro de Datas com Atalhos e Seletores */}
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Atalhos Rápidos */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-gray-500 mr-1 flex items-center gap-1">
              <span>📅 Período:</span>
            </span>
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'hoje', label: 'Hoje' },
              { id: '7dias', label: 'Últimos 7 dias' },
              { id: '30dias', label: 'Últimos 30 dias' },
              { id: 'mes', label: 'Este Mês' },
            ].map((at) => {
              const isAtivo = historicoAtalhoAtivo === at.id;
              return (
                <button
                  key={at.id}
                  type="button"
                  onClick={() => aplicarAtalhoDataHistorico(at.id as any)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${isAtivo
                    ? 'bg-[#4169E1] text-white shadow-sm'
                    : 'bg-white border border-[#E2E8F0] text-gray-700 hover:bg-gray-50'
                    }`}
                >
                  {at.label}
                </button>
              );
            })}
          </div>

          {/* Seleção Manual de Datas */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-gray-500 font-medium">De:</span>
              <input
                type="date"
                value={historicoFiltroDataInicio}
                onChange={(e) => {
                  setHistoricoFiltroDataInicio(e.target.value);
                  setHistoricoAtalhoAtivo('todos');
                }}
                className="px-2.5 py-1 bg-white border border-[#E2E8F0] rounded-lg text-xs font-medium text-gray-800 focus:ring-1 focus:ring-[#4169E1] outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-gray-500 font-medium">Até:</span>
              <input
                type="date"
                value={historicoFiltroDataFim}
                onChange={(e) => {
                  setHistoricoFiltroDataFim(e.target.value);
                  setHistoricoAtalhoAtivo('todos');
                }}
                className="px-2.5 py-1 bg-white border border-[#E2E8F0] rounded-lg text-xs font-medium text-gray-800 focus:ring-1 focus:ring-[#4169E1] outline-none"
              />
            </div>
          </div>
        </div>
      </form>

      {/* Linha do Tempo Organizada por Datas */}
      <section className="space-y-4">
        {resumoItemHistorico && (!isUnidade ? historicoBuscado : true) && !historicoLoading && !historicoErro && (
          <PainelResumoItemHistorico
            resumo={resumoItemHistorico}
            dataInicio={historicoFiltroDataInicioEfetivo}
            dataFim={historicoFiltroDataFimEfetivo}
            formatarDataHora={formatarDataHoraHistorico}
          />
        )}
        {!resumoItemHistorico && resumoUnidadesMesHistorico && (!isUnidade ? historicoBuscado : true) && !historicoLoading && !historicoErro && (
          <PainelResumoUnidadesMes
            resumo={resumoUnidadesMesHistorico.resumo}
            periodoLabel={resumoUnidadesMesHistorico.periodoLabel}
          />
        )}
        {!isUnidade && !historicoBuscado ? (
          <div className="bg-white rounded-2xl border border-dashed border-[#CBD5E1] shadow-sm p-12 text-center space-y-2">
            <p className="text-sm font-medium text-gray-700">
              Os eventos do histórico ainda não foram carregados.
            </p>
            <p className="text-xs text-gray-500">
              Selecione os filtros desejados e clique no botão <strong>Buscar</strong> para carregar o histórico.
            </p>
          </div>
        ) : historicoLoading ? (
          <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-12 text-center space-y-3">
            <div className="w-10 h-10 border-3 border-[#4169E1] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-gray-600">Carregando histórico do estoque...</p>
          </div>
        ) : historicoErro ? (
          <div className="bg-white rounded-2xl border border-red-200 shadow-sm p-6 text-center space-y-3">
            <div className="w-12 h-12 bg-red-100 text-red-600 rounded-full flex items-center justify-center text-xl mx-auto">
              ⚠️
            </div>
            <p className="text-sm font-semibold text-red-700">{historicoErro}</p>
            <button
              type="button"
              onClick={carregarHistorico}
              className="px-4 py-2 bg-red-600 text-white rounded-xl text-xs font-semibold hover:bg-red-700 transition"
            >
              Tentar Novamente
            </button>
          </div>
        ) : historicoFiltrado.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-[#CBD5E1] shadow-sm p-12 text-center space-y-3">
            <div className="w-14 h-14 bg-gray-100 text-gray-400 rounded-2xl flex items-center justify-center text-2xl mx-auto">
              🔍
            </div>
            <div>
              <p className="text-base font-semibold text-gray-800">Nenhum evento encontrado</p>
              <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                {statsHistorico.temFiltrosAtivos
                  ? 'Não foram encontrados registros para o colaborador, datas ou filtros aplicados.'
                  : 'Ainda não há ações registradas no histórico do estoque.'}
              </p>
            </div>
            {statsHistorico.temFiltrosAtivos && (
              <button
                type="button"
                onClick={limparFiltrosHistorico}
                className="px-4 py-2 bg-[#4169E1] text-white rounded-xl text-xs font-semibold hover:bg-[#3558C8] transition"
              >
                Redefinir Filtros
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {historicoAgrupadoPorData.map((grupoData) => (
              <div key={grupoData.dataISO} className="space-y-3">
                {/* Divisor do Dia com Badge */}
                <div className="flex items-center gap-3">
                  <div className="h-px bg-[#E2E8F0] flex-1" />
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-white border border-[#E2E8F0] rounded-full shadow-xs">
                    <span className="text-xs font-bold text-gray-800">
                      📅 {grupoData.label}
                    </span>
                    {grupoData.dataFormatada !== '-' && (
                      <span className="text-[11px] text-gray-400 font-mono">
                        ({grupoData.dataFormatada})
                      </span>
                    )}
                    <span className="px-2 py-0.5 bg-[#EEF2FF] text-[#3558C8] text-[10px] font-bold rounded-full">
                      {grupoData.eventos.length} ação{grupoData.eventos.length > 1 ? 'ões' : ''}
                    </span>
                  </div>
                  <div className="h-px bg-[#E2E8F0] flex-1" />
                </div>

                {/* Lista de Cards de Eventos do Dia */}
                <div className="space-y-3">
                  {grupoData.eventos.map((evento) => {
                    const badge = getBadgeTipoEvento(evento);
                    const nomeActor = getNomeActor(evento);
                    const iniciais = getIniciaisColaborador(nomeActor);
                    const corAvatar = getCorAvatarColaborador(nomeActor);
                    const hora = formatarDataHoraHistorico(evento.at);
                    const listaItens = normalizarItensHistorico(evento.itens);
                    const itensCount = listaItens.length || evento.totalProdutos || 0;
                    const evKeyDiverg = String(evento.id || `${evento.type}-${evento.at}`);
                    const qtdDivergencias = divergenciasPorEvento.get(evKeyDiverg) || 0;

                    return (
                      <div
                        key={evento.id || `${evento.type}-${evento.at}`}
                        className={`bg-white rounded-2xl border shadow-sm hover:shadow-md transition p-4 sm:p-5 ${qtdDivergencias > 0 ? 'border-amber-300 ring-1 ring-amber-100' : 'border-[#E5E8F0]'
                          }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                          {/* Lado Esquerdo: Avatar, Informações e Conteúdo */}
                          <div className="flex items-start gap-3.5 flex-1 min-w-0">
                            {/* Avatar do Colaborador */}
                            <div
                              className={`w-11 h-11 rounded-2xl border flex items-center justify-center font-bold text-xs shrink-0 shadow-xs ${corAvatar}`}
                              title={nomeActor}
                            >
                              {iniciais}
                            </div>

                            {/* Detalhes da Ação */}
                            <div className="space-y-1.5 flex-1 min-w-0">
                              {/* Header: Nome do Colaborador, Perfil e Badges */}
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-gray-900">
                                  {nomeActor}
                                </span>
                                {evento.actor?.role && (
                                  <span className="px-2 py-0.5 bg-gray-100 text-gray-600 text-[10px] font-medium rounded-md">
                                    {evento.actor.role}
                                  </span>
                                )}
                                <span className="text-xs text-gray-400 font-mono">
                                  • {hora}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.badgeClass}`}
                                >
                                  <span>{badge.icon}</span>
                                  <span>{badge.tag}</span>
                                </span>
                                {qtdDivergencias > 0 && (
                                  <span
                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-amber-300 bg-amber-50 text-amber-800"
                                    title="Clique em Ver produtos para conferir e reconciliar o saldo com base neste registro"
                                  >
                                    <span>⚠️</span>
                                    <span>
                                      {qtdDivergencias} {qtdDivergencias === 1 ? 'divergência no saldo' : 'divergências no saldo'}
                                    </span>
                                  </span>
                                )}
                              </div>

                              {/* Mensagem Descritiva da Ação */}
                              <p className="text-xs sm:text-sm font-medium text-gray-800 break-words">
                                {getMensagemHistorico(evento)}
                              </p>

                              {/* Metadados Adicionais (Fornecedor, Unidade, Justificativa) */}
                              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-gray-500">
                                <span className="inline-flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1 rounded-lg font-medium text-gray-700">
                                  🏢 {evento.unidadeSlug ? `Unidade ${evento.unidadeSlug}` : 'Estoque Central da Matriz'}
                                </span>
                                {evento.fornecedor && (
                                  <span className="inline-flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1 rounded-lg font-medium text-gray-700">
                                    🚚 Fornecedor: <strong className="text-gray-900">{evento.fornecedor}</strong>
                                  </span>
                                )}
                                {evento.totalItensConsolidado ? (
                                  <span className="inline-flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1 rounded-lg font-medium text-gray-700">
                                    📦 Total: <strong className="text-gray-900">{Number.isInteger(evento.totalItensConsolidado) ? String(evento.totalItensConsolidado) : evento.totalItensConsolidado.toFixed(2).replace('.', ',')} unidades</strong>
                                  </span>
                                ) : null}
                              </div>

                              {/* Justificativa / Observação */}
                              {evento.justificativa && (
                                <div className="p-2.5 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs text-amber-900 flex items-start gap-2 mt-1.5">
                                  <span className="text-sm shrink-0">📝</span>
                                  <div className="min-w-0">
                                    <span className="font-semibold text-amber-950">Justificativa/Motivo: </span>
                                    <span className="italic">{evento.justificativa}</span>
                                  </div>
                                </div>
                              )}

                              {/* Prévia dos Produtos da Ação (se houver lista de itens) */}
                              {listaItens.length > 0 && (
                                <div className="pt-2">
                                  <div className="flex flex-wrap gap-1.5">
                                    {listaItens.slice(0, 3).map((it, idx) => (
                                      <span
                                        key={idx}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded-lg text-xs text-gray-700 shadow-2xs font-medium"
                                      >
                                        <span className="font-semibold text-gray-900">{it?.nome || it?.codigo || 'Produto'}</span>
                                        {it?.quantidade !== undefined && (
                                          <span className="text-[#3558C8] font-bold">
                                            ({it.quantidade}{it.unidade ? ` ${it.unidade}` : ''})
                                          </span>
                                        )}
                                        {it?.lote && (
                                          <span className="text-gray-400 text-[10px]">
                                            • L: {it.lote}
                                          </span>
                                        )}
                                      </span>
                                    ))}
                                    {listaItens.length > 3 && (
                                      <span className="inline-flex items-center px-2 py-1 bg-gray-100 border border-gray-200 rounded-lg text-xs text-gray-600 font-semibold">
                                        +{listaItens.length - 3} outro(s)
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Lado Direito: Ações */}
                          <div className="flex sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-gray-100">
                            <button
                              type="button"
                              onClick={() => {
                                setReconciliacaoFeedback(null);
                                setAjusteManualItemKey(null);
                                setAjusteManualValor('');
                                setHistoricoSelecionado(evento);
                              }}
                              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-[#EEF2FF] border border-[#C7D2FE] text-[#3558C8] hover:bg-[#E0E7FF] transition text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                              Ver produtos {itensCount > 0 ? `(${itensCount})` : ''}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (badge.tipo === 'entrada' || evento.type === 'estoque_entrada_registrada' || evento.movimento === 'entrada') {
                                  abrirNoEstoqueComReferencia(evento);
                                } else {
                                  trocarAba('estoque');
                                  setSearch('');
                                }
                              }}
                              title={badge.tipo === 'entrada' || evento.type === 'estoque_entrada_registrada' || evento.movimento === 'entrada' ? 'Abrir no estoque e ver a referência deste material' : 'Ir para a lista do estoque'}
                              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-[#E5E8F0] text-gray-700 hover:bg-[#F8FAFC] transition text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
                            >
                              Lista do estoque
                              <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

    </>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#1D2939] font-sans">
      {/* Conteúdo da tela de estoque: desativado da renderização do navegador enquanto o modal de entrada estiver aberto para eliminar lentidão e travamentos */}
      <div
        className={modal === 'leitura-codigo' ? 'hidden' : 'contents'}
        style={modal === 'leitura-codigo' ? { display: 'none' } : undefined}
        aria-hidden={modal === 'leitura-codigo'}
      >
        <header className="bg-white border-b border-[#E5E8F0] px-6 py-4 sticky top-0 z-30 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(voltarPath)} className="w-9 h-9 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-500 hover:bg-gray-100 transition">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold text-[#1D2939]">{tituloPagina}</h1>
                {atualizandoServidor ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-medium text-blue-700">
                    <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
                    Atualizando...
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-gray-500">{subtituloPagina}</p>
            </div>
          </div>
          {isUnidade || abaAtiva === 'estoque' ? (
            <div className="flex items-center gap-3">
              {canManageStock ? (
                <>
                  <button
                    onClick={() => { setProdutosLeitura([]); setModal('leitura-codigo'); }}
                    disabled={itensBloqueadosIds.length > 0}
                    className="flex items-center gap-2 px-4 py-2 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-50 text-white rounded-lg text-sm font-medium transition shadow-sm"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                    </svg>
                    Adicionar Produto
                  </button>
                  <button
                    onClick={() => abrirModalSaida()}
                    disabled={itensBloqueadosIds.length > 0}
                    className="flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white rounded-lg text-sm font-medium transition shadow-sm"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    Registrar Saída
                  </button>
                </>
              ) : (
                <div className="px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-sm font-medium">
                  Estoque em modo somente leitura
                </div>
              )}
            </div>
          ) : null}
        </header>

        <main className="p-6 max-w-7xl mx-auto space-y-6">
          {itensBloqueadosIds.length > 0 ? (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-900 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse" />
              <span>Bloqueando {itensBloqueadosIds.length} item(ns) no estoque atual durante a movimentação para evitar divergências...</span>
            </div>
          ) : null}
          {serverStatus !== 'online' || pendingSyncCount > 0 ? (
            <div
              className={`rounded-2xl border px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${serverStatus === 'offline'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : serverStatus === 'degraded'
                  ? 'bg-yellow-50 border-yellow-200 text-yellow-900'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
                }`}
            >
              <div>
                <p className="text-sm font-semibold">
                  {serverStatus === 'offline'
                    ? 'Sem conexão com o servidor.'
                    : serverStatus === 'degraded'
                      ? 'Conexão instável com o Supabase.'
                      : 'Sincronização pendente em andamento.'}
                </p>
                <p className="text-xs mt-1">
                  {serverStatus === 'offline'
                    ? 'As alterações ficam salvas localmente e serão reenviadas quando a internet voltar.'
                    : serverStatus === 'degraded'
                      ? 'O estoque continua funcionando com cache local e reenvio automático assim que o servidor responder.'
                      : 'Existem alterações locais aguardando confirmação no servidor.'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {pendingSyncCount > 0 ? (
                  <span className="px-3 py-1 rounded-full bg-white/80 border border-current/20 text-xs font-semibold">
                    {pendingSyncCount} sincronização(ões) pendente(s)
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => void syncPendingQueue()}
                  disabled={syncingPending || serverStatus === 'offline'}
                  className="px-4 py-2 rounded-xl bg-white border border-current/20 text-sm font-medium disabled:opacity-60"
                >
                  {syncingPending
                    ? 'Sincronizando...'
                    : pendingSyncCount > 0
                      ? 'Tentar sincronizar'
                      : 'Tentar novamente'}
                </button>
              </div>
            </div>
          ) : null}

          {!isUnidade ? (
            <Tabs value={abaAtiva} onValueChange={(value) => trocarAba(value as AbaEstoque)}>
              <TabsList className="bg-[#F5F7FB] border border-[#E5E8F0] flex flex-wrap h-auto p-1 gap-1">
                <TabsTrigger value="estoque">Estoque</TabsTrigger>
                <TabsTrigger value="resumo">Resumo e Alertas</TabsTrigger>
                <TabsTrigger value="historico">Histórico</TabsTrigger>
                <TabsTrigger value="configuracoes">Configurações de Estoque</TabsTrigger>
              </TabsList>

              <TabsContent value="estoque" className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
                  {[
                    { label: 'Total de Produtos', value: totalProdutos, color: 'text-[#4169E1]' },
                    {
                      label: 'Total de Itens',
                      value: String(Math.round(totalItensEstoque)),
                      color: 'text-[#7C3AED]',
                    },
                    {
                      label: 'Valor Total (Est.)',
                      value: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valorTotalEstoque),
                      color: 'text-green-600'
                    },
                  ].map((stat, i) => (
                    <div key={i} className="bg-white p-5 rounded-2xl border border-[#E5E8F0] shadow-sm">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">{stat.label}</p>
                      <p className={`text-2xl font-bold mt-1 ${stat.color}`}>{stat.value}</p>
                    </div>
                  ))}
                </div>

                {!canManageStock ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-800">
                    Você pode consultar o estoque e os grupos, mas apenas usuários autorizados podem editar itens, importar novos produtos e alterar o catálogo central.
                  </div>
                ) : null}

                <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">Acompanhe o resumo do estoque</p>
                    <p className="text-xs text-gray-500 mt-1">
                      Consulte grupos consolidados, alertas de reposição e itens próximos do estoque mínimo.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => trocarAba('resumo')}
                    className="px-4 py-2.5 rounded-xl border border-[#C7D2FE] text-[#3558C8] hover:bg-[#EEF2FF] transition text-sm font-medium"
                  >
                    Abrir resumo e alertas
                  </button>
                </div>

                {filtroEntradaReferencia && (
                  <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-indigo-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center text-xl shrink-0 shadow-xs">
                        📥
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-gray-900">
                            Referência do Estoque: {filtroEntradaReferencia.tipoEvento || 'Entrada de Materiais'}
                          </h3>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            {filtroEntradaReferencia.produtosIds.length} produto(s) localizado(s)
                          </span>
                        </div>
                        <p className="text-xs text-gray-600 mt-1">
                          Mostrando a situação e o saldo de como os materiais desta entrada estão registrados no estoque central.
                          {filtroEntradaReferencia.fornecedor ? ` • Fornecedor: ${filtroEntradaReferencia.fornecedor}` : ''}
                          {filtroEntradaReferencia.dataHora ? ` • Horário: ${filtroEntradaReferencia.dataHora}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setFiltroEntradaReferencia(null);
                          setProdutosDestaqueIds([]);
                          setSearch('');
                          setSearchAplicada('');
                          syncCentralFilterInputs('', '', '');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-white border border-[#CBD5E1] text-gray-700 hover:bg-gray-50 transition text-xs font-semibold flex items-center gap-1.5 shadow-2xs"
                      >
                        <svg className="w-3.5 h-3.5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                        Limpar filtro / Ver estoque completo
                      </button>
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm overflow-hidden">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleBuscarEstoque();
                    }}
                    className="p-4 border-b border-[#E5E8F0] space-y-3"
                  >
                    <div className="flex flex-col md:flex-row gap-4 items-end justify-between">
                      <div className="relative w-full md:w-96">
                        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                        <input
                          ref={searchInputRef}
                          type="text"
                          placeholder="Buscar por nome ou código..."
                          defaultValue={search}
                          className="w-full pl-10 pr-4 py-2 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                        />
                      </div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2 w-full md:w-auto shrink-0">
                        <div>
                          <label htmlFor="filtro-classificacao-central" className="block text-[11px] font-semibold text-gray-500 mb-0.5">
                            Selecionar classificação
                          </label>
                          <input
                            ref={classificacaoInputRef}
                            id="filtro-classificacao-central"
                            type="text"
                            list="estoque-classificacoes-list"
                            placeholder="Todas as classificações"
                            defaultValue={filtroClassificacao}
                            className="px-3 py-1.5 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none w-full sm:w-52"
                          />
                          <datalist id="estoque-classificacoes-list">
                            {classificacoesDisponiveis.map((c) => (
                              <option key={c} value={c} />
                            ))}
                          </datalist>
                        </div>

                        <div>
                          <label htmlFor="filtro-grupos-central" className="block text-[11px] font-semibold text-gray-500 mb-0.5">
                            Selecionar grupos
                          </label>
                          <input
                            ref={grupoInputRef}
                            id="filtro-grupos-central"
                            type="text"
                            list="estoque-grupos-list"
                            placeholder="Todos os grupos"
                            defaultValue={filtroGrupo}
                            className="px-3 py-1.5 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none w-full sm:w-52"
                          />
                          <datalist id="estoque-grupos-list">
                            {opcoesFiltroGrupo
                              .filter((opcao) => opcao.value !== 'Todos')
                              .map((opcao) => (
                                <option key={opcao.value} value={opcao.nome} />
                              ))}
                          </datalist>
                        </div>

                        <button
                          type="submit"
                          disabled={buscandoEstoque}
                          aria-label="Buscar"
                          className="px-4 py-2 bg-[#4169E1] hover:bg-[#3154B8] disabled:opacity-60 text-white rounded-xl text-sm font-semibold transition flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                          {buscandoEstoque ? 'Buscando...' : 'Buscar'}
                        </button>

                        {(estoqueBuscado || filtrosAtivos) && (
                          <button
                            type="button"
                            onClick={limparFiltrosEstoque}
                            className="px-3 py-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 transition text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                            Limpar filtros
                          </button>
                        )}

                        {filtrosAtivos && resumoTotalFiltrados && (
                          <div className="px-3 py-1.5 bg-[#EEF2FF] border border-[#E0E7FF] rounded-xl text-sm font-semibold text-[#4169E1] whitespace-nowrap text-center">
                            Total: {resumoTotalFiltrados}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {['Todos', 'OK', 'Baixo', 'Crítico', 'Vencendo', 'Vencido'].map((st) => {
                        const ativo = statusFiltro === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStatusFiltro(st)}
                            className={
                              ativo
                                ? 'px-3 py-1.5 rounded-full text-xs font-semibold bg-[#4169E1] text-white border border-[#4169E1]'
                                : 'px-3 py-1.5 rounded-full text-xs font-medium bg-white text-gray-700 border border-[#E5E8F0] hover:bg-[#F5F7FB]'
                            }
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </form>

                  {!estoqueBuscado ? (
                    <div className="p-12 text-center text-gray-500 space-y-2">
                      <p className="text-sm font-medium text-gray-700">
                        Os itens do estoque ainda não foram carregados.
                      </p>
                      <p className="text-xs text-gray-500">
                        Preencha os filtros desejados e clique no botão <strong>Buscar</strong> para carregar os itens.
                      </p>
                    </div>
                  ) : atualizandoServidor && produtos.length === 0 ? (
                    <div className="p-12 text-center text-gray-500 flex flex-col items-center gap-3">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#4169E1]"></div>
                      <p className="text-sm font-medium text-gray-600">Carregando itens do estoque...</p>
                    </div>
                  ) : (
                    <>
                      {!isMobile ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left">
                            <thead className="bg-[#F5F7FB] text-xs text-gray-500 uppercase">
                              <tr>
                                <th className="px-6 py-3 font-medium">Produto</th>
                                <th className="px-6 py-3 font-medium">Status</th>
                                <th className="px-6 py-3 font-medium text-right">Qtd. Disponível</th>
                                <th className="px-6 py-3 font-medium text-right">Total</th>
                                <th className="px-6 py-3 font-medium">Validade</th>
                                <th className="px-6 py-3 font-medium">Localização</th>
                                <th className="px-6 py-3 font-medium text-right">Ações</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F3F9]">
                              {filtradosPaginados.map((p) => {
                                const isDestacado = produtosDestaqueSet.has(p.id);
                                const st = getStatusProduto(p);
                                const unidadeExibida = getUnidadeProduto(p);
                                const totalEstoque = (p.qtdDisponivel || 0) + (p.qtdReservada || 0);
                                const porApres = Number((p.nfeDetails as any)?.qtdPorApresentacao ?? 0) || 0;
                                const unConteudo = String((p.nfeDetails as any)?.unidadesPorConteudo || '').trim();
                                const unNorm = normalizarUnidadeConteudo(unConteudo);
                                const unLabel = unNorm === 'ML' ? 'mL' : unConteudo;
                                const totalConteudo = calcularTotalItemConsolidado(p.qtdDisponivel || 0, porApres, unConteudo, unidadeExibida ?? (p as any)?.uCom);
                                return (
                                  <tr
                                    key={p.id}
                                    className={
                                      isDestacado
                                        ? 'bg-emerald-50/50 hover:bg-emerald-50/80 border-l-4 border-l-emerald-500 transition'
                                        : 'hover:bg-[#F8F9FC] transition'
                                    }
                                  >
                                    <td className="px-6 py-4">
                                      <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] flex items-center justify-center text-[#4169E1] font-bold text-xs shrink-0">
                                          {String(p.codigo || '').substring(0, 2).toUpperCase()}
                                        </div>
                                        <div>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <p className="font-medium text-gray-900">{p.nome}</p>
                                            {isDestacado && (
                                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                <span>📥</span> Referência da Entrada
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-xs text-gray-500 font-mono">
                                            {p.codigo}{p.classificacao ? ` • ${p.classificacao}` : ''}
                                          </p>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="px-6 py-4">
                                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusBadge(st)}`}>
                                        {getStatusLabel(st)}
                                      </span>
                                    </td>
                                    <td className="px-6 py-4 text-right font-semibold text-gray-900">
                                      <div className="leading-tight">
                                        <div>
                                          {totalEstoque}{' '}
                                          <span className="text-xs text-gray-400 font-normal">{unidadeExibida}</span>
                                        </div>
                                        <div className="text-xs text-gray-500 font-normal">
                                          Disponível: {p.qtdDisponivel}{' '}
                                          <span className="text-xs text-gray-400">{unidadeExibida}</span>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="px-6 py-4 text-right text-gray-700">
                                      {porApres ? (
                                        <div className="leading-tight">
                                          <div className="font-semibold text-gray-900">
                                            {Number.isInteger(totalConteudo) ? String(totalConteudo) : totalConteudo.toFixed(2).replace('.', ',')}
                                            {unLabel ? ` ${unLabel}` : ''}
                                          </div>
                                          <div className="text-xs text-gray-500">
                                            {p.qtdDisponivel} × {Number.isInteger(porApres) ? String(porApres) : porApres.toFixed(2).replace('.', ',')}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="text-gray-400">—</span>
                                      )}
                                    </td>
                                    <td className="px-6 py-4 text-gray-600 text-sm">
                                      {p.validade || '-'}
                                    </td>
                                    <td className="px-6 py-4 text-gray-600 text-sm">
                                      {p.localizacao || '-'}
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                      <div className="flex items-center justify-end gap-2">
                                        <button onClick={() => { setProdutoSelecionado(p); setModal('detalhe'); }} className="p-2 text-gray-500 hover:text-[#4169E1] hover:bg-[#EEF2FF] rounded-lg transition">
                                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="divide-y divide-[#F1F3F9] p-3 space-y-3">
                          {filtradosPaginados.map((p) => {
                            const st = getStatusProduto(p);
                            const unidadeExibida = getUnidadeProduto(p);
                            const totalEstoque = (p.qtdDisponivel || 0) + (p.qtdReservada || 0);
                            const porApres = Number((p.nfeDetails as any)?.qtdPorApresentacao ?? 0) || 0;
                            const unConteudo = String((p.nfeDetails as any)?.unidadesPorConteudo || '').trim();
                            const unNorm = normalizarUnidadeConteudo(unConteudo);
                            const unLabel = unNorm === 'ML' ? 'mL' : unConteudo;
                            const totalConteudo = calcularTotalItemConsolidado(p.qtdDisponivel || 0, porApres, unConteudo, unidadeExibida ?? (p as any)?.uCom);

                            return (
                              <div key={p.id} className="bg-white rounded-xl border border-gray-100 p-3.5 shadow-xs space-y-3">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] flex items-center justify-center text-[#4169E1] font-bold text-xs shrink-0">
                                      {String(p.codigo || '').substring(0, 2).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="font-semibold text-gray-900 text-sm truncate">{p.nome}</p>
                                      <p className="text-xs text-gray-500 font-mono truncate">
                                        {p.codigo}{p.classificacao ? ` • ${p.classificacao}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${getStatusBadge(st)}`}>
                                    {getStatusLabel(st)}
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-100">
                                  <div>
                                    <span className="text-gray-400 block font-medium">Disponível / Total</span>
                                    <span className="font-bold text-gray-900">
                                      {p.qtdDisponivel} <span className="font-normal text-gray-500">{unidadeExibida}</span>
                                    </span>
                                    {totalEstoque !== p.qtdDisponivel && (
                                      <span className="text-[10px] text-gray-400 block">Total: {totalEstoque}</span>
                                    )}
                                  </div>
                                  <div>
                                    <span className="text-gray-400 block font-medium">Validade</span>
                                    <span className="text-gray-700 font-medium">{p.validade || '—'}</span>
                                  </div>
                                  {porApres > 0 && (
                                    <div>
                                      <span className="text-gray-400 block font-medium">Conteúdo Total</span>
                                      <span className="font-semibold text-gray-900">
                                        {Number.isInteger(totalConteudo) ? String(totalConteudo) : totalConteudo.toFixed(2).replace('.', ',')}
                                        {unLabel ? ` ${unLabel}` : ''}
                                      </span>
                                    </div>
                                  )}
                                  <div>
                                    <span className="text-gray-400 block font-medium">Localização</span>
                                    <span className="text-gray-700 font-medium">{p.localizacao || '—'}</span>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => { setProdutoSelecionado(p); setModal('detalhe'); }}
                                  className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2 px-3 bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#4169E1] rounded-xl text-xs font-semibold transition"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                                  <span>Ver Detalhes do Produto</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {filtrados.length === 0 && (
                        <div className="p-12 text-center text-gray-500">
                          Nenhum produto encontrado com os filtros atuais.
                        </div>
                      )}
                      {filtrados.length > 60 && (
                        <div className="px-6 py-3.5 border-t border-[#E5E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3 text-xs text-gray-600">
                          <span>
                            Exibindo <strong>{filtradosPaginados.length}</strong> de <strong>{filtrados.length}</strong> produtos
                            {itensPorPaginaEstoque > 0 ? ` (página ${Math.min(paginaEstoque, totalPaginasEstoque)} de ${totalPaginasEstoque})` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            {itensPorPaginaEstoque > 0 && totalPaginasEstoque > 1 && (
                              <>
                                <button
                                  type="button"
                                  disabled={paginaEstoque <= 1}
                                  onClick={() => setPaginaEstoque((p) => Math.max(1, p - 1))}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-gray-50 disabled:opacity-40 font-medium cursor-pointer"
                                >
                                  Anterior
                                </button>
                                <button
                                  type="button"
                                  disabled={paginaEstoque >= totalPaginasEstoque}
                                  onClick={() => setPaginaEstoque((p) => Math.min(totalPaginasEstoque, p + 1))}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-gray-50 disabled:opacity-40 font-medium cursor-pointer"
                                >
                                  Próxima
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setItensPorPaginaEstoque((atual) => (atual > 0 ? 0 : 60))}
                              className="px-2.5 py-1.5 rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] text-[#3558C8] hover:bg-[#E0E7FF] font-semibold cursor-pointer"
                            >
                              {itensPorPaginaEstoque > 0 ? 'Mostrar todos' : 'Paginar (60)'}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="resumo" className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Grupos monitorados</p>
                    <p className="text-2xl font-bold mt-1 text-[#4169E1]">{gruposResumo.length}</p>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Alertas ativos</p>
                    <p className="text-2xl font-bold mt-1 text-red-600">{gruposComAlerta.length + produtosVencendo.length + produtosVencidos.length}</p>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm p-5">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Classificações ativas</p>
                    <p className="text-2xl font-bold mt-1 text-[#7C3AED]">{classificacoesDisponiveis.length}</p>
                  </div>
                </div>

                <Tabs value={abaResumoAtiva} onValueChange={(value) => setAbaResumoAtiva(value as 'reposicao' | 'validade')} className="space-y-4">
                  <TabsList className="bg-[#F5F7FB] border border-[#E5E8F0] flex flex-wrap h-auto p-1 gap-1">
                    <TabsTrigger value="reposicao">Alertas de reposição</TabsTrigger>
                    <TabsTrigger value="validade">Vencendo e vencido</TabsTrigger>
                  </TabsList>

                  <TabsContent value="reposicao">
                    <section className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#E5E8F0] flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-gray-900">Alertas de reposição</p>
                          <p className="text-xs text-gray-500 mt-1">
                            {catalogoLoading ? 'Atualizando dados...' : 'Itens monitorados a partir dos grupos configurados.'}
                          </p>
                        </div>
                        {gruposComAlerta.length ? (
                          <span className="px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                            {gruposComAlerta.length} alerta(s)
                          </span>
                        ) : null}
                      </div>
                      <div className="p-4 space-y-3">
                        {gruposComAlerta.length ? (
                          gruposComAlerta.map((grupo) => (
                            <div
                              key={grupo.id}
                              className={`rounded-xl border px-4 py-3 ${grupo.status === 'zerado'
                                ? 'bg-red-50 border-red-200'
                                : grupo.status === 'baixo'
                                  ? 'bg-orange-50 border-orange-200'
                                  : 'bg-yellow-50 border-yellow-200'
                                }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <p className="text-sm font-semibold text-gray-900">{grupo.nome}</p>
                                  <p className="text-xs text-gray-600 mt-1">
                                    Total atual: {Number.isInteger(grupo.totalAtual) ? grupo.totalAtual : grupo.totalAtual.toFixed(2).replace('.', ',')} {grupo.unidade}
                                  </p>
                                  <p className="text-xs text-gray-600">
                                    Estoque mínimo: {grupo.estoqueMinimo} {grupo.unidade}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => navigate('/cotacao')}
                                  className="px-3 py-2 rounded-lg border border-white/70 bg-white text-xs font-medium text-[#3558C8] hover:bg-[#EEF2FF]"
                                >
                                  Ajustar grupo
                                </button>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="rounded-xl border border-dashed border-[#D7DDEA] px-4 py-8 text-sm text-gray-500 text-center">
                            Nenhum alerta ativo no momento.
                          </div>
                        )}
                      </div>
                    </section>
                  </TabsContent>

                  <TabsContent value="validade">
                    <section className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#E5E8F0] flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-gray-900">Vencendo e vencido</p>
                          <p className="text-xs text-gray-500 mt-1">
                            Acompanhe os produtos com validade próxima ou já expirada.
                          </p>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                          {produtosVencendo.length + produtosVencidos.length} item(ns)
                        </span>
                      </div>
                      <div className="p-4 grid grid-cols-1 xl:grid-cols-2 gap-4">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-yellow-700">Vencendo</p>
                            <span className="text-xs font-medium text-yellow-700">{produtosVencendo.length} item(ns)</span>
                          </div>
                          {produtosVencendo.length ? (
                            produtosVencendo.map((produto) => (
                              <div key={`vencendo-${produto.id}`} className="rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3">
                                <p className="text-sm font-semibold text-gray-900">{produto.nome}</p>
                                <p className="text-xs text-gray-600 mt-1">{produto.codigo}{produto.classificacao ? ` • ${produto.classificacao}` : ''}</p>
                                <p className="text-xs text-gray-600">Validade: {produto.validade || '-'}</p>
                                <p className="text-xs text-gray-600">Quantidade disponível: {produto.qtdDisponivel} {produto.unidade}</p>
                              </div>
                            ))
                          ) : (
                            <div className="rounded-xl border border-dashed border-[#D7DDEA] px-4 py-8 text-sm text-gray-500 text-center">
                              Nenhum item vencendo no momento.
                            </div>
                          )}
                        </div>

                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-red-700">Vencidos</p>
                            <span className="text-xs font-medium text-red-700">{produtosVencidos.length} item(ns)</span>
                          </div>
                          {produtosVencidos.length ? (
                            produtosVencidos.map((produto) => (
                              <div key={`vencido-${produto.id}`} className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                                <p className="text-sm font-semibold text-gray-900">{produto.nome}</p>
                                <p className="text-xs text-gray-600 mt-1">{produto.codigo}{produto.classificacao ? ` • ${produto.classificacao}` : ''}</p>
                                <p className="text-xs text-gray-600">Validade: {produto.validade || '-'}</p>
                                <p className="text-xs text-gray-600">Quantidade disponível: {produto.qtdDisponivel} {produto.unidade}</p>
                              </div>
                            ))
                          ) : (
                            <div className="rounded-xl border border-dashed border-[#D7DDEA] px-4 py-8 text-sm text-gray-500 text-center">
                              Nenhum item vencido no momento.
                            </div>
                          )}
                        </div>
                      </div>
                    </section>
                  </TabsContent>

                </Tabs>
              </TabsContent>

              <TabsContent value="historico" className="space-y-6">
                {conteudoAbaHistorico}
              </TabsContent>

              <TabsContent value="configuracoes" className="space-y-6">
                <EstoqueConfiguracoesTab
                  produtosBase={produtos}
                  canManageStock={canManageStock}
                  onConfiguracaoAtualizada={setCatalogoConfig}
                  grupoParaAutoAbrirId={grupoEditarGlobalId}
                  onGrupoAutoAberto={onGrupoAutoAbertoHandler}
                  onClassificacaoRenomeada={handleClassificacaoRenomeada}
                  onGrupoUnificado={handleGrupoUnificado}
                />
              </TabsContent>
            </Tabs>
          ) : (
            <Tabs value={abaAtiva === 'historico' ? 'historico' : 'estoque'} onValueChange={(value) => trocarAba(value as AbaEstoque)}>
              <TabsList className="bg-[#F5F7FB] border border-[#E5E8F0] flex flex-wrap h-auto p-1 gap-1">
                <TabsTrigger value="estoque">Estoque</TabsTrigger>
                <TabsTrigger value="historico">Histórico</TabsTrigger>
              </TabsList>

              <TabsContent value="estoque" className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
                  {[
                    { label: 'Total de Produtos', value: totalProdutos, color: 'text-[#4169E1]' },
                    {
                      label: 'Total de Itens',
                      value: String(Math.round(totalItensEstoque)),
                      color: 'text-[#7C3AED]',
                    },
                    {
                      label: 'Valor Total (Est.)',
                      value: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valorTotalEstoque),
                      color: 'text-green-600'
                    },
                  ].map((stat, i) => (
                    <div key={i} className="bg-white p-5 rounded-2xl border border-[#E5E8F0] shadow-sm">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">{stat.label}</p>
                      <p className={`text-2xl font-bold mt-1 ${stat.color}`}>{stat.value}</p>
                    </div>
                  ))}
                </div>

                <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-[#E5E8F0] space-y-3">
                    <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                      <div className="relative w-full md:w-96">
                        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                        <input
                          type="text"
                          placeholder="Buscar por nome ou código..."
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          className="w-full pl-10 pr-4 py-2 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                        />
                      </div>
                      <div className="flex flex-col sm:flex-row flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
                        <input
                          type="text"
                          list="estoque-classificacoes-list-unidade"
                          placeholder="Todas as classificações"
                          value={filtroClassificacao}
                          onChange={(e) => setFiltroClassificacao(e.target.value)}
                          className="px-3 py-1.5 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none w-full sm:w-auto"
                        />
                        <datalist id="estoque-classificacoes-list-unidade">
                          {classificacoesDisponiveis.map((c) => <option key={c} value={c} />)}
                        </datalist>
                        <input
                          type="text"
                          list="estoque-grupos-list-unidade"
                          placeholder="Todos os grupos"
                          value={filtroGrupo}
                          onChange={(e) => setFiltroGrupo(e.target.value)}
                          className="px-3 py-1.5 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none w-full sm:w-auto"
                        />
                        <datalist id="estoque-grupos-list-unidade">
                          {opcoesFiltroGrupo
                            .filter((opcao) => opcao.value !== 'Todos')
                            .map((opcao) => (
                              <option key={opcao.value} value={opcao.nome} />
                            ))}
                        </datalist>
                        {filtrosAtivos && resumoTotalFiltrados && (
                          <div className="px-3 py-1.5 bg-[#EEF2FF] border border-[#E0E7FF] rounded-xl text-sm font-semibold text-[#4169E1] whitespace-nowrap text-center">
                            Total: {resumoTotalFiltrados}
                          </div>
                        )}
                        {canManageStock && (
                          <button
                            type="button"
                            onClick={() => { setProdutosLeitura([]); setModal('leitura-codigo'); }}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-xl text-sm font-medium transition shadow-sm whitespace-nowrap ml-auto"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                            Adicionar Produto
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {['Todos', 'OK', 'Baixo', 'Crítico', 'Vencendo', 'Vencido'].map((st) => {
                        const ativo = statusFiltro === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStatusFiltro(st)}
                            className={
                              ativo
                                ? 'px-3 py-1.5 rounded-full text-xs font-semibold bg-[#4169E1] text-white border border-[#4169E1]'
                                : 'px-3 py-1.5 rounded-full text-xs font-medium bg-white text-gray-700 border border-[#E5E8F0] hover:bg-[#F5F7FB]'
                            }
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {!isMobile ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-[#F5F7FB] text-xs text-gray-500 uppercase">
                          <tr>
                            <th className="px-6 py-3 font-medium">Produto</th>
                            <th className="px-6 py-3 font-medium">Status</th>
                            <th className="px-6 py-3 font-medium text-right">Qtd. Disponível</th>
                            <th className="px-6 py-3 font-medium text-right">Total</th>
                            <th className="px-6 py-3 font-medium">Validade</th>
                            <th className="px-6 py-3 font-medium">Localização</th>
                            <th className="px-6 py-3 font-medium text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F3F9]">
                          {filtradosPaginados.map((p) => {
                            const st = getStatusProduto(p);
                            const unidadeExibida = getUnidadeProduto(p);
                            const totalEstoque = (p.qtdDisponivel || 0) + (p.qtdReservada || 0);
                            const porApres = Number((p.nfeDetails as any)?.qtdPorApresentacao ?? 0) || 0;
                            const unConteudo = String((p.nfeDetails as any)?.unidadesPorConteudo || '').trim();
                            const unNorm = normalizarUnidadeConteudo(unConteudo);
                            const unLabel = unNorm === 'ML' ? 'mL' : unConteudo;
                            const totalConteudo = calcularTotalItemConsolidado(p.qtdDisponivel || 0, porApres, unConteudo, unidadeExibida ?? (p as any)?.uCom);
                            return (
                              <tr key={p.id} className="hover:bg-[#F8F9FC] transition">
                                <td className="px-6 py-4">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] flex items-center justify-center text-[#4169E1] font-bold text-xs">
                                      {String(p.codigo || '').substring(0, 2).toUpperCase()}
                                    </div>
                                    <div>
                                      <p className="font-medium text-gray-900">{p.nome}</p>
                                      <p className="text-xs text-gray-500 font-mono">
                                        {p.codigo}{p.classificacao ? ` • ${p.classificacao}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-6 py-4">
                                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusBadge(st)}`}>
                                    {getStatusLabel(st)}
                                  </span>
                                </td>
                                <td className="px-6 py-4 text-right font-semibold text-gray-900">
                                  <div className="leading-tight">
                                    <div>
                                      {totalEstoque}{' '}
                                      <span className="text-xs text-gray-400 font-normal">{unidadeExibida}</span>
                                    </div>
                                    <div className="text-xs text-gray-500 font-normal">
                                      Disponível: {p.qtdDisponivel}{' '}
                                      <span className="text-xs text-gray-400">{unidadeExibida}</span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-6 py-4 text-right text-gray-700">
                                  {porApres ? (
                                    <div className="leading-tight">
                                      <div className="font-semibold text-gray-900">
                                        {Number.isInteger(totalConteudo) ? String(totalConteudo) : totalConteudo.toFixed(2).replace('.', ',')}
                                        {unLabel ? ` ${unLabel}` : ''}
                                      </div>
                                      <div className="text-xs text-gray-500">
                                        {p.qtdDisponivel} × {Number.isInteger(porApres) ? String(porApres) : porApres.toFixed(2).replace('.', ',')}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </td>
                                <td className="px-6 py-4 text-gray-600 text-sm">
                                  {p.validade || '-'}
                                </td>
                                <td className="px-6 py-4 text-gray-600 text-sm">
                                  {p.localizacao || '-'}
                                </td>
                                <td className="px-6 py-4 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <button onClick={() => { setProdutoSelecionado(p); setModal('detalhe'); }} className="p-2 text-gray-500 hover:text-[#4169E1] hover:bg-[#EEF2FF] rounded-lg transition">
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F1F3F9] p-3 space-y-3">
                      {filtradosPaginados.map((p) => {
                        const st = getStatusProduto(p);
                        const unidadeExibida = getUnidadeProduto(p);
                        const totalEstoque = (p.qtdDisponivel || 0) + (p.qtdReservada || 0);
                        const porApres = Number((p.nfeDetails as any)?.qtdPorApresentacao ?? 0) || 0;
                        const unConteudo = String((p.nfeDetails as any)?.unidadesPorConteudo || '').trim();
                        const unNorm = normalizarUnidadeConteudo(unConteudo);
                        const unLabel = unNorm === 'ML' ? 'mL' : unConteudo;
                        const totalConteudo = calcularTotalItemConsolidado(p.qtdDisponivel || 0, porApres, unConteudo, unidadeExibida ?? (p as any)?.uCom);

                        return (
                          <div key={p.id} className="bg-white rounded-xl border border-gray-100 p-3.5 shadow-xs space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] flex items-center justify-center text-[#4169E1] font-bold text-xs shrink-0">
                                  {String(p.codigo || '').substring(0, 2).toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-gray-900 text-sm truncate">{p.nome}</p>
                                  <p className="text-xs text-gray-500 font-mono truncate">
                                    {p.codigo}{p.classificacao ? ` • ${p.classificacao}` : ''}
                                  </p>
                                </div>
                              </div>
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${getStatusBadge(st)}`}>
                                {getStatusLabel(st)}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-100">
                              <div>
                                <span className="text-gray-400 block font-medium">Disponível / Total</span>
                                <span className="font-bold text-gray-900">
                                  {p.qtdDisponivel} <span className="font-normal text-gray-500">{unidadeExibida}</span>
                                </span>
                                {totalEstoque !== p.qtdDisponivel && (
                                  <span className="text-[10px] text-gray-400 block">Total: {totalEstoque}</span>
                                )}
                              </div>
                              <div>
                                <span className="text-gray-400 block font-medium">Validade</span>
                                <span className="text-gray-700 font-medium">{p.validade || '—'}</span>
                              </div>
                              {porApres > 0 && (
                                <div>
                                  <span className="text-gray-400 block font-medium">Conteúdo Total</span>
                                  <span className="font-semibold text-gray-900">
                                    {Number.isInteger(totalConteudo) ? String(totalConteudo) : totalConteudo.toFixed(2).replace('.', ',')}
                                    {unLabel ? ` ${unLabel}` : ''}
                                  </span>
                                </div>
                              )}
                              <div>
                                <span className="text-gray-400 block font-medium">Localização</span>
                                <span className="text-gray-700 font-medium">{p.localizacao || '—'}</span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => { setProdutoSelecionado(p); setModal('detalhe'); }}
                              className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2 px-3 bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#4169E1] rounded-xl text-xs font-semibold transition"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                              <span>Ver Detalhes do Produto</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {filtrados.length === 0 && (
                    <div className="p-12 text-center text-gray-500 space-y-3">
                      <p>Nenhum produto encontrado com os filtros atuais.</p>
                      {canManageStock && (
                        <div>
                          <button
                            type="button"
                            onClick={() => { setProdutosLeitura([]); setModal('leitura-codigo'); }}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-xl text-sm font-medium transition shadow-sm"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                            </svg>
                            Adicionar Produto
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="historico" className="space-y-6">
                {conteudoAbaHistorico}
              </TabsContent>
            </Tabs>
          )}
        </main>
      </div>

      {/* Modal Movimentação */}
      {modal === 'movimentacao' && (
        <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-md shadow-xl my-auto max-h-[92dvh] sm:max-h-[92vh] flex flex-col overflow-hidden pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:pb-0">
            <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <h2 className="text-gray-900 font-semibold">Movimentar Estoque</h2>
              <button onClick={() => setModal(null)} className="w-9 h-9 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Produto</label>
                <select
                  value={movCodigo}
                  onChange={(e) => setMovCodigo(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                >
                  <option value="">Selecione um produto</option>
                  {produtos.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.codigo} - {p.nome}{p.lote ? ` • Lote ${p.lote}` : ''}{p.validade ? ` • Val ${p.validade}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Tipo de Movimentação</label>
                <div className="grid grid-cols-3 gap-2">
                  {['entrada', 'saida', 'ajuste'].map((t) => (
                    <button
                      key={t}
                      onClick={() => setMovTipo(t as MovTipo)}
                      className={`min-h-[44px] py-2 text-xs font-medium rounded-lg border transition ${movTipo === t ? 'bg-[#4169E1] text-white border-[#4169E1]' : 'bg-white text-gray-700 border-[#E5E8F0] hover:bg-gray-50'}`}
                    >
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Quantidade</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={movQtd}
                  onChange={(e) => setMovQtd(Math.max(0, parseInt(e.target.value) || 0))}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Justificativa (opcional)</label>
                <textarea
                  value={movJustificativa}
                  onChange={(e) => setMovJustificativa(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none resize-none"
                />
              </div>
              <div className="flex gap-3 pt-1">
                <button onClick={() => setModal(null)} className="flex-1 min-h-[44px] py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100 transition">
                  Cancelar
                </button>
                <button onClick={salvarMovimentacao} disabled={!movCodigo} className="flex-1 min-h-[44px] py-2.5 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-50 text-white rounded-lg text-sm font-medium transition">
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Interativo de Saída de Estoque (com suporte a Múltiplos Itens e Conferência) */}
      {modal === 'saida' && (() => {
        const termoBusca = saidaFiltroTexto.trim().toLowerCase();
        const produtosFiltradosSaida = produtos
          .filter(p => {
            const pApres = Number(((p as any)?.qtdPorApresentacao) ?? ((p.nfeDetails as any)?.qtdPorApresentacao)) || 1;
            const pTotalItens = pApres > 1 ? Math.round((p.qtdDisponivel || 0) * pApres) : (p.qtdDisponivel || 0);
            if ((p.qtdDisponivel || 0) <= 0 || pTotalItens <= 0) return false;

            if (!termoBusca) return true;
            const pGrupoId = getProdutoGrupoId(p, itensConfiguracaoLookup, gruposPersonalizadosDisponiveis);
            const grupoObj = pGrupoId ? gruposMapPorId.get(pGrupoId) : undefined;
            const nome = (p.nome || '').toLowerCase();
            const codigo = (p.codigo || '').toLowerCase();
            const lote = (p.lote || '').toLowerCase();
            const categoria = (p.categoria || '').toLowerCase();
            const matchKeywords = grupoObj ? matchGrupoComPalavrasChave(grupoObj, termoBusca) : false;
            return (
              nome.includes(termoBusca) ||
              codigo.includes(termoBusca) ||
              lote.includes(termoBusca) ||
              categoria.includes(termoBusca) ||
              matchKeywords
            );
          })
          .sort((a, b) => {
            const valA = parseValidade(a.validade);
            const valB = parseValidade(b.validade);

            if (valA && valB) return valA.getTime() - valB.getTime();
            if (valA) return -1;
            if (valB) return 1;
            return a.nome.localeCompare(b.nome, 'pt-BR');
          });

        const prodSelecionado = produtos.find(p => (p.id === saidaProdutoId || p.codigo === saidaProdutoId) && (p.qtdDisponivel || 0) > 0);
        const porApres = prodSelecionado ? (Number((prodSelecionado as any)?.qtdPorApresentacao ?? (prodSelecionado.nfeDetails as any)?.qtdPorApresentacao) || 1) : 1;
        const unConteudoRaw = prodSelecionado ? String(((prodSelecionado as any)?.unidadesPorConteudo ?? (prodSelecionado.nfeDetails as any)?.unidadesPorConteudo) || '').trim() : '';
        const unNorm = normalizarUnidadeConteudo(unConteudoRaw);
        const unConteudoLabel = unNorm === 'ML' ? 'mL' : (unNorm || unConteudoRaw || prodSelecionado?.unidade || 'UN');
        const unPrincipal = prodSelecionado?.unidade || 'UN';

        const isModoDisponivel = saidaModoUnidade === 'disponivel' || porApres <= 1;

        const totalItensDisponiveis = prodSelecionado
          ? (porApres > 1 ? Math.round(prodSelecionado.qtdDisponivel * porApres) : prodSelecionado.qtdDisponivel)
          : 0;

        const maxDisponivel = prodSelecionado
          ? (isModoDisponivel ? prodSelecionado.qtdDisponivel : totalItensDisponiveis)
          : 0;

        const unExibida = isModoDisponivel ? unPrincipal : unConteudoLabel;

        const novoSaldoCalculado = Math.max(0, maxDisponivel - saidaQtd);
        const excedeEstoque = prodSelecionado ? saidaQtd > maxDisponivel : false;

        const motivosLista = [
          { id: 'uso_interno', label: 'Uso Interno', icon: '📦', desc: 'Consumo na própria matriz' },
          { id: 'envio_unidade', label: 'Envio a Unidade', icon: '🚚', desc: 'Creditar no estoque da unidade' },
          { id: 'validade', label: 'Vencimento', icon: '⏳', desc: 'Produto vencido/expirado' },
          { id: 'avaria', label: 'Avaria / Perda', icon: '⚠️', desc: 'Danificado ou estragado' },
          { id: 'outro', label: 'Outro', icon: '📝', desc: 'Outro motivo' },
        ];

        const totalItensNaLista = itensSaidaLote.length;
        const totalUnidadesNaLista = itensSaidaLote.reduce((acc, it) => acc + it.quantidade, 0);

        return (
          <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden border border-[#E5E8F0] animate-fadeIn my-auto max-h-[95dvh] sm:max-h-[94vh] flex flex-col pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:pb-0">
              {/* Header do Modal */}
              <div className="px-5 sm:px-6 py-4 bg-[#FFF5F5] border-b border-[#FEE2E2] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-[#FEE2E2] flex items-center justify-center text-[#DC2626] shrink-0 shadow-xs">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm sm:text-base font-semibold text-gray-900 truncate">Registrar Saída / Baixa de Estoque</h2>
                      {totalItensNaLista > 0 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#DC2626] text-white">
                          {totalItensNaLista} {totalItensNaLista === 1 ? 'item' : 'itens'} na lista
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 truncate">
                      {saidaEtapa === 'edicao'
                        ? 'Selecione produtos, quantidades e adicione à lista para baixar tudo de uma vez'
                        : 'Conferência prévia dos produtos antes de confirmar a saída de estoque'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="w-8 h-8 rounded-lg bg-white border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition shrink-0 ml-2 cursor-pointer shadow-2xs"
                  title="Fechar"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Barra de Abas de Navegação (Etapas) */}
              <div className="px-5 sm:px-6 pt-3 pb-2 bg-slate-50 border-b border-[#E5E8F0] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSaidaEtapa('edicao')}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${saidaEtapa === 'edicao'
                      ? 'bg-white text-gray-900 shadow-xs border border-gray-200'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'
                      }`}
                  >
                    <span>📦 1. Selecionar Produtos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (totalItensNaLista > 0 || (prodSelecionado && saidaQtd > 0)) {
                        setSaidaEtapa('conferencia');
                      }
                    }}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${saidaEtapa === 'conferencia'
                      ? 'bg-white text-gray-900 shadow-xs border border-gray-200'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-white/60'
                      }`}
                  >
                    <span>📋 2. Conferência ({totalItensNaLista})</span>
                  </button>
                </div>

                {totalItensNaLista > 0 && (
                  <span className="text-xs text-gray-500 font-medium hidden sm:inline-block">
                    Total a baixar: <strong className="text-gray-900">{totalUnidadesNaLista}</strong> unidades
                  </span>
                )}
              </div>

              {/* Corpo do Modal */}
              <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
                {/* Mensagem de Erro de Validação */}
                {saidaMensagemErro && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs font-medium text-red-700 animate-fadeIn">
                    <svg className="w-4 h-4 shrink-0 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span>{saidaMensagemErro}</span>
                  </div>
                )}

                {/* ETAPA 1: SELEÇÃO E ADIÇÃO DE PRODUTOS */}
                {saidaEtapa === 'edicao' && (
                  <>
                    {/* Bloco de Adição de Produto */}
                    <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-4">
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold uppercase tracking-wider text-gray-700">
                          Buscar & Selecionar Produto
                        </label>
                        {totalItensNaLista > 0 && (
                          <span className="text-[11px] text-blue-600 font-semibold">
                            Você pode adicionar múltiplos produtos abaixo
                          </span>
                        )}
                      </div>

                      {/* Input de Busca Autocomplete */}
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                        </div>

                        <input
                          type="text"
                          placeholder="Digite o nome, código ou lote para pesquisar produto..."
                          value={saidaFiltroTexto}
                          onFocus={() => setSaidaDropdownAberto(true)}
                          onChange={(e) => {
                            setSaidaFiltroTexto(e.target.value);
                            setSaidaDropdownAberto(true);
                          }}
                          className="w-full pl-10 pr-9 py-2.5 bg-white border border-[#E5E8F0] rounded-xl text-sm font-medium text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-[#DC26264D] focus:border-[#DC2626] outline-none transition shadow-2xs"
                        />

                        {saidaFiltroTexto ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSaidaFiltroTexto('');
                              setSaidaDropdownAberto(true);
                            }}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
                            title="Limpar pesquisa"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        ) : (
                          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-gray-400">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        )}

                        {/* Dropdown Flutuante */}
                        {saidaDropdownAberto && (
                          <>
                            <div
                              className="fixed inset-0 z-10"
                              onClick={() => setSaidaDropdownAberto(false)}
                            />

                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#E5E8F0] rounded-2xl shadow-xl z-20 max-h-60 overflow-y-auto divide-y divide-gray-100">
                              {produtosFiltradosSaida.length === 0 ? (
                                <div className="p-3.5 text-center text-xs text-gray-500 font-medium">
                                  Nenhum produto encontrado
                                </div>
                              ) : (
                                produtosFiltradosSaida.map(p => {
                                  const pApres = Number(((p as any)?.qtdPorApresentacao) ?? ((p.nfeDetails as any)?.qtdPorApresentacao)) || 1;
                                  const pUnRaw = String((((p as any)?.unidadesPorConteudo) ?? ((p.nfeDetails as any)?.unidadesPorConteudo)) || '').trim();
                                  const pUnNorm = normalizarUnidadeConteudo(pUnRaw);
                                  const pUnLabel = pUnNorm === 'ML' ? 'mL' : (pUnNorm || pUnRaw || p.unidade || 'UN');
                                  const pTotalItens = pApres > 1 ? Math.round(p.qtdDisponivel * pApres) : p.qtdDisponivel;
                                  const isSelected = p.id === saidaProdutoId;

                                  const dataVenc = parseValidade(p.validade);
                                  const diffDias = dataVenc ? Math.ceil((dataVenc.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;

                                  return (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onClick={() => {
                                        setSaidaProdutoId(p.id);
                                        setSaidaFiltroTexto(p.nome);
                                        setSaidaMensagemErro('');
                                        setSaidaDropdownAberto(false);
                                      }}
                                      className={`w-full text-left p-3 hover:bg-red-50/50 transition flex items-center justify-between group cursor-pointer ${isSelected ? 'bg-red-50/80' : ''
                                        }`}
                                    >
                                      <div>
                                        <p className="text-xs font-semibold text-gray-900 group-hover:text-[#DC2626] transition">
                                          {p.nome}
                                        </p>
                                        <p className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                          <span>Código: <span className="font-mono text-gray-700">{p.codigo || 'S/C'}</span></span>
                                          {p.lote ? <span>• Lote: {p.lote}</span> : null}
                                          {(() => {
                                            const pGrupoId = getProdutoGrupoId(p, itensConfiguracaoLookup, gruposPersonalizadosDisponiveis);
                                            const pGrupo = pGrupoId ? gruposMapPorId.get(pGrupoId) : undefined;
                                            if (!pGrupo) return null;
                                            const kwStr = formatarPalavrasChaveString(pGrupo.palavrasChave);
                                            return (
                                              <span className="inline-flex items-center gap-1 text-[10px] bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded font-medium border border-purple-100">
                                                📁 {pGrupo.nome}
                                                {kwStr ? <span className="text-purple-500 font-normal">({kwStr})</span> : null}
                                              </span>
                                            );
                                          })()}
                                        </p>
                                        {p.validade && (
                                          <span className={`inline-flex items-center text-[10px] font-semibold mt-1 px-1.5 py-0.5 rounded ${diffDias !== null && diffDias < 0
                                            ? 'bg-red-100 text-red-700'
                                            : diffDias !== null && diffDias < 90
                                              ? 'bg-amber-100 text-amber-800'
                                              : 'bg-gray-100 text-gray-600'
                                            }`}>
                                            Val: {p.validade} {diffDias !== null ? (diffDias < 0 ? '(Vencido)' : `(${diffDias} dias)`) : ''}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-right shrink-0 ml-2">
                                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-gray-100 text-gray-700 group-hover:bg-red-100 group-hover:text-[#DC2626]">
                                          {p.qtdDisponivel} {getUnidadeProduto(p)}
                                        </span>
                                        {pApres > 1 && (
                                          <p className="text-[10px] text-gray-400 mt-0.5">
                                            ({pTotalItens} {pUnLabel})
                                          </p>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Detalhes do Produto Selecionado */}
                      {prodSelecionado && (
                        <div className="space-y-3 pt-1">
                          <div className="p-3.5 bg-white border border-[#E5E8F0] rounded-xl flex items-center justify-between text-xs shadow-2xs">
                            <div>
                              <span className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold block">Item Selecionado</span>
                              <strong className="text-gray-900 text-sm font-semibold">{prodSelecionado.nome}</strong>
                              <p className="text-gray-500 text-[11px] mt-0.5">
                                {prodSelecionado.codigo ? `Código: ${prodSelecionado.codigo}` : ''}{' '}
                                {prodSelecionado.lote ? `• Lote: ${prodSelecionado.lote}` : ''}{' '}
                                {prodSelecionado.validade ? `• Validade: ${prodSelecionado.validade}` : ''}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold block">Disponível</span>
                              <strong className="text-emerald-700 font-bold text-sm">
                                {prodSelecionado.qtdDisponivel} {unPrincipal}
                              </strong>
                              {porApres > 1 && (
                                <p className="text-[11px] text-gray-500 mt-0.5">
                                  ({totalItensDisponiveis} {unConteudoLabel})
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Seleção do Modo de Saída (fracionamento) */}
                          {porApres > 1 && (
                            <div className="p-3 bg-white border border-[#E2E8F0] rounded-xl space-y-1.5 shadow-2xs">
                              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600">
                                Unidade de Medida da Baixa
                              </label>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSaidaModoUnidade('disponivel');
                                    setSaidaQtd(1);
                                    if (saidaMensagemErro) setSaidaMensagemErro('');
                                  }}
                                  className={`p-2.5 rounded-xl border text-xs font-medium transition flex items-center justify-center gap-2 cursor-pointer ${saidaModoUnidade === 'disponivel'
                                    ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs font-bold'
                                    : 'bg-white border-[#E2E8F0] text-gray-700 hover:bg-gray-50'
                                    }`}
                                >
                                  <span className="text-sm">📦</span>
                                  <div className="text-left">
                                    <p className="leading-tight">Qtd Disponível ({unPrincipal})</p>
                                    <p className={`text-[10px] ${saidaModoUnidade === 'disponivel' ? 'text-blue-100' : 'text-gray-400'}`}>
                                      Embalagem ({prodSelecionado.qtdDisponivel} {unPrincipal})
                                    </p>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSaidaModoUnidade('apresentacao');
                                    setSaidaQtd(1);
                                    if (saidaMensagemErro) setSaidaMensagemErro('');
                                  }}
                                  className={`p-2.5 rounded-xl border text-xs font-medium transition flex items-center justify-center gap-2 cursor-pointer ${saidaModoUnidade === 'apresentacao'
                                    ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs font-bold'
                                    : 'bg-white border-[#E2E8F0] text-gray-700 hover:bg-gray-50'
                                    }`}
                                >
                                  <span className="text-sm">🧪</span>
                                  <div className="text-left">
                                    <p className="leading-tight">Apresentação ({unConteudoLabel})</p>
                                    <p className={`text-[10px] ${saidaModoUnidade === 'apresentacao' ? 'text-blue-100' : 'text-gray-400'}`}>
                                      Conteúdo ({totalItensDisponiveis} {unConteudoLabel})
                                    </p>
                                  </div>
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Quantidade a Dar Saída e Botão de Adicionar à Lista */}
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                                Quantidade a Baixar ({unExibida})
                              </label>
                              <span className="text-xs font-medium text-gray-500">
                                Disponível:{' '}
                                <strong className="text-gray-900">
                                  {maxDisponivel} {unExibida}
                                </strong>
                                {porApres > 1 && (
                                  <span className="text-gray-400 ml-1">
                                    ({isModoDisponivel ? `${totalItensDisponiveis} ${unConteudoLabel}` : `${prodSelecionado.qtdDisponivel} ${unPrincipal}`})
                                  </span>
                                )}
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <div className="flex items-center gap-2 flex-1">
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={maxDisponivel > 0 ? maxDisponivel : 1}
                                  value={saidaQtd}
                                  onChange={(e) => setSaidaQtd(Math.max(1, parseInt(e.target.value) || 0))}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      adicionarItemSaidaLote();
                                    }
                                  }}
                                  className={`w-28 min-h-[44px] px-3.5 py-2.5 bg-white border rounded-xl text-base font-semibold text-gray-900 outline-none transition ${excedeEstoque ? 'border-red-500 bg-red-50 text-red-900' : 'border-[#E5E8F0] focus:ring-2 focus:ring-[#DC26264D] focus:border-[#DC2626]'
                                    }`}
                                />
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setSaidaQtd(prev => Math.max(1, prev - 1))}
                                    className="min-h-[44px] min-w-[40px] px-2.5 py-2 bg-white border border-[#E5E8F0] rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer flex items-center justify-center"
                                    title="Diminuir 1"
                                  >
                                    -1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSaidaQtd(prev => prev + 1)}
                                    className="min-h-[44px] min-w-[40px] px-2.5 py-2 bg-white border border-[#E5E8F0] rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer flex items-center justify-center"
                                    title="Aumentar 1"
                                  >
                                    +1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSaidaQtd(prev => prev + 5)}
                                    className="min-h-[44px] min-w-[40px] px-2.5 py-2 bg-white border border-[#E5E8F0] rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer flex items-center justify-center"
                                    title="Aumentar 5"
                                  >
                                    +5
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSaidaQtd(maxDisponivel > 0 ? maxDisponivel : 1)}
                                    className="min-h-[44px] px-2.5 py-2 bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] rounded-lg text-xs font-semibold hover:bg-red-200 transition cursor-pointer flex items-center justify-center"
                                    title="Selecionar quantidade máxima disponível"
                                  >
                                    Máx ({maxDisponivel})
                                  </button>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={adicionarItemSaidaLote}
                                disabled={excedeEstoque || saidaQtd <= 0}
                                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                                </svg>
                                <span>+ Adicionar à Lista</span>
                              </button>
                            </div>
                          </div>

                          {/* Card de Resumo de Saldo Restante */}
                          <div className={`p-3 rounded-xl border flex items-center justify-around text-center transition ${excedeEstoque ? 'bg-red-50 border-red-200 text-red-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            }`}>
                            <div>
                              <p className="text-[10px] font-medium uppercase tracking-wider text-gray-500">Estoque Total</p>
                              <p className="text-sm font-bold text-gray-800">{maxDisponivel} <span className="text-[11px] font-normal">{unExibida}</span></p>
                            </div>
                            <div className="text-gray-400 font-bold text-sm">➔</div>
                            <div>
                              <p className="text-[10px] font-medium uppercase tracking-wider text-red-600">Saída</p>
                              <p className="text-sm font-bold text-red-700">-{saidaQtd} <span className="text-[11px] font-normal">{unExibida}</span></p>
                            </div>
                            <div className="text-gray-400 font-bold text-sm">➔</div>
                            <div>
                              <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-600">Novo Saldo</p>
                              <p className={`text-sm font-bold ${excedeEstoque ? 'text-red-700' : 'text-emerald-700'}`}>
                                {novoSaldoCalculado} <span className="text-[11px] font-normal">{unExibida}</span>
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Bloco de Lista / Carrinho de Itens Selecionados */}
                    {totalItensNaLista > 0 && (
                      <div className="border border-blue-200 bg-blue-50/40 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs">
                              {totalItensNaLista}
                            </span>
                            <h3 className="text-xs sm:text-sm font-bold text-gray-900">
                              Produtos Selecionados para Saída
                            </h3>
                          </div>
                          <span className="text-xs text-blue-800 font-semibold">
                            Total: {totalUnidadesNaLista} unidades
                          </span>
                        </div>

                        <div className="max-h-52 overflow-y-auto divide-y divide-blue-100 bg-white rounded-xl border border-blue-100">
                          {itensSaidaLote.map((it) => (
                            <div key={it.idTemp} className="p-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 transition">
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-gray-900 truncate">{it.produto.nome}</p>
                                <div className="flex items-center gap-2 text-[11px] text-gray-500 mt-0.5 flex-wrap">
                                  {it.produto.codigo && <span className="font-mono bg-gray-100 px-1 rounded">{it.produto.codigo}</span>}
                                  {it.produto.lote && <span>Lote: <strong>{it.produto.lote}</strong></span>}
                                  {it.produto.validade && <span>Val: <strong>{it.produto.validade}</strong></span>}
                                  <span className="text-emerald-700 font-medium">{`Saldo: ${it.maxDisponivel} ➔ Resta: ${it.novoSaldoCalculado} ${it.unidadeExibida}`}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                                  <button
                                    type="button"
                                    onClick={() => atualizarQtdItemSaidaLote(it.idTemp, it.quantidade - 1)}
                                    className="w-6 h-6 rounded bg-white text-gray-700 hover:bg-gray-200 flex items-center justify-center font-bold text-xs cursor-pointer shadow-2xs"
                                    title="Diminuir 1"
                                  >
                                    -
                                  </button>
                                  <span className="px-2 font-bold text-gray-900 min-w-8 text-center">
                                    {it.quantidade} <span className="font-normal text-[10px] text-gray-500">{it.unidadeExibida}</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => atualizarQtdItemSaidaLote(it.idTemp, it.quantidade + 1)}
                                    disabled={it.quantidade >= it.maxDisponivel}
                                    className="w-6 h-6 rounded bg-white text-gray-700 hover:bg-gray-200 disabled:opacity-40 flex items-center justify-center font-bold text-xs cursor-pointer shadow-2xs"
                                    title="Aumentar 1"
                                  >
                                    +
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => removerItemSaidaLote(it.idTemp)}
                                  className="w-7 h-7 rounded-lg text-red-500 hover:bg-red-50 flex items-center justify-center transition cursor-pointer"
                                  title="Remover produto da lista"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Motivo da Saída */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                        Motivo da Saída
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {motivosLista.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSaidaMotivo(m.id as any);
                              if (saidaMensagemErro) setSaidaMensagemErro('');
                            }}
                            className={`p-2.5 text-left rounded-xl border text-xs font-medium transition flex flex-col justify-between gap-1 cursor-pointer ${saidaMotivo === m.id
                              ? 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B] shadow-sm'
                              : 'bg-white border-[#E5E8F0] text-gray-700 hover:bg-gray-50'
                              }`}
                          >
                            <span className="text-base">{m.icon}</span>
                            <span className="font-semibold">{m.label}</span>
                            <span className="text-[10px] text-gray-500 leading-tight">{m.desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Seleção de Unidade de Destino quando for Envio a Unidade */}
                    {saidaMotivo === 'envio_unidade' && (
                      <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl space-y-1.5 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-semibold uppercase tracking-wider text-blue-900">
                            Unidade de Destino <span className="text-red-500 font-bold">*</span>
                          </label>
                          <span className="text-[11px] text-blue-700 font-medium">
                            Credita diretamente no estoque da unidade selecionada
                          </span>
                        </div>
                        <select
                          value={saidaUnidadeDestino}
                          onChange={(e) => {
                            setSaidaUnidadeDestino(e.target.value);
                            if (saidaMensagemErro) setSaidaMensagemErro('');
                          }}
                          className="w-full px-3 py-2 bg-white border border-blue-300 rounded-lg text-xs font-semibold text-gray-800 outline-none focus:ring-2 focus:ring-blue-400"
                        >
                          <option value="">Selecione a unidade que receberá o material...</option>
                          {unidadesLista.map((u) => (
                            <option key={u.id || u.slug} value={u.slug || u.id}>
                              {u.nome} {u.cidade ? `(${u.cidade})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Observação / Justificativa */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
                        {saidaMotivo === 'outro' ? (
                          <span>
                            Observação / Justificativa <span className="text-red-500 font-bold">* (Obrigatório)</span>
                          </span>
                        ) : (
                          'Observação / Nº Requisição (Opcional)'
                        )}
                      </label>
                      <textarea
                        value={saidaObservacao}
                        onChange={(e) => {
                          setSaidaObservacao(e.target.value);
                          if (saidaMensagemErro) setSaidaMensagemErro('');
                        }}
                        placeholder={saidaMotivo === 'outro' ? "Descreva detalhadamente o motivo da saída..." : "Ex: Solicitado pela Dra. Maria, requisição Nº 4092..."}
                        rows={2}
                        className={`w-full px-3.5 py-2 bg-[#F5F7FB] border rounded-xl text-xs font-medium text-gray-900 outline-none resize-none transition ${saidaMotivo === 'outro' && !saidaObservacao.trim()
                          ? 'border-amber-300 focus:ring-2 focus:ring-amber-400'
                          : 'border-[#E5E8F0] focus:ring-2 focus:ring-[#DC26264D] focus:border-[#DC2626]'
                          }`}
                      />
                    </div>
                  </>
                )}

                {/* ETAPA 2: CONFERÊNCIA E REVISÃO ANTES DA BAIXA */}
                {saidaEtapa === 'conferencia' && (() => {
                  const itensEfetivos = totalItensNaLista > 0
                    ? itensSaidaLote
                    : (prodSelecionado && saidaQtd > 0
                      ? [montarItemSaida(prodSelecionado, saidaQtd, saidaModoUnidade)!].filter(Boolean)
                      : []);

                  const totalGeralUnidades = itensEfetivos.reduce((acc, it) => acc + it.quantidade, 0);

                  const destinoObj = unidadesLista.find(
                    (u) => u.slug === saidaUnidadeDestino || u.id === saidaUnidadeDestino || u.nome === saidaUnidadeDestino,
                  );

                  return (
                    <div className="space-y-5 animate-fadeIn">
                      {/* Banner de Conferência */}
                      <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3">
                        <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-emerald-950">
                            Conferência de Saída ({itensEfetivos.length} {itensEfetivos.length === 1 ? 'produto' : 'produtos'})
                          </h4>
                          <p className="text-xs text-emerald-800 mt-0.5">
                            Verifique os produtos e os saldos resultantes antes de confirmar a baixa definitiva no estoque central.
                          </p>
                        </div>
                      </div>

                      {/* Resumo de Parâmetros */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center">
                          <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider block">Total de Produtos</span>
                          <strong className="text-base font-bold text-gray-900">{itensEfetivos.length}</strong>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center">
                          <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider block">Unidades a Baixar</span>
                          <strong className="text-base font-bold text-red-600">-{totalGeralUnidades}</strong>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center">
                          <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider block">Motivo</span>
                          <strong className="text-xs font-bold text-gray-900 truncate block">
                            {motivosLista.find(m => m.id === saidaMotivo)?.label || saidaMotivo}
                          </strong>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center">
                          <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider block">Destino</span>
                          <strong className="text-xs font-bold text-blue-700 truncate block">
                            {saidaMotivo === 'envio_unidade' ? (destinoObj?.nome || 'Unidade') : 'Matriz'}
                          </strong>
                        </div>
                      </div>

                      {/* Tabela de Conferência */}
                      <div className="border border-[#E5E8F0] rounded-2xl overflow-hidden shadow-2xs">
                        <div className="bg-[#F8FAFC] px-4 py-3 border-b border-[#E5E8F0] flex items-center justify-between">
                          <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                            Lista de Itens a Baixar ({itensEfetivos.length})
                          </span>
                          <span className="text-xs text-gray-400">Saldos conferidos</span>
                        </div>
                        <div className="max-h-64 overflow-y-auto divide-y divide-gray-100 bg-white">
                          {itensEfetivos.map((it, idx) => (
                            <div key={it.idTemp || idx} className="p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 transition">
                              <div className="min-w-0 flex-1">
                                <p className="font-bold text-gray-900 truncate">{it.produto.nome}</p>
                                <p className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-2 flex-wrap">
                                  {it.produto.codigo && <span className="font-mono bg-gray-100 px-1 rounded">{it.produto.codigo}</span>}
                                  {it.produto.lote && <span>Lote: <strong>{it.produto.lote}</strong></span>}
                                  {it.produto.validade && <span>Val: <strong>{it.produto.validade}</strong></span>}
                                </p>
                              </div>

                              <div className="flex items-center gap-4 shrink-0 text-right">
                                <div>
                                  <span className="text-[10px] uppercase text-gray-400 block font-semibold">Atual</span>
                                  <strong className="text-gray-700 font-mono text-xs">{it.maxDisponivel} {it.unidadeExibida}</strong>
                                </div>
                                <div className="text-red-600 font-bold text-sm">
                                  ➔ -{it.quantidade}
                                </div>
                                <div>
                                  <span className="text-[10px] uppercase text-emerald-600 block font-semibold">Novo Saldo</span>
                                  <strong className="text-emerald-700 font-mono text-xs font-bold">{it.novoSaldoCalculado} {it.unidadeExibida}</strong>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Observação / Requisição */}
                      {saidaObservacao && (
                        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                          <span className="text-[10px] font-semibold uppercase text-gray-500 block mb-0.5">Observação / Justificativa</span>
                          <p className="text-gray-800 font-medium">{saidaObservacao}</p>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Botões de Ação no Rodapé */}
                <div className="flex items-center gap-3 pt-2">
                  {saidaEtapa === 'conferencia' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSaidaEtapa('edicao')}
                        className="flex-1 min-h-[44px] py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-700 rounded-xl text-sm font-medium hover:bg-gray-100 transition cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                        </svg>
                        <span>Voltar e Adicionar Mais Produtos</span>
                      </button>

                      <button
                        type="button"
                        onClick={salvarSaidaEstoque}
                        disabled={processandoSaida}
                        className="flex-1 min-h-[44px] py-2.5 bg-[#DC2626] hover:bg-[#B91C1C] active:bg-[#991B1B] disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {processandoSaida ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                            <span>Processando saída...</span>
                          </>
                        ) : (
                          <>
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            <span>
                              {totalItensNaLista > 1
                                ? `Confirmar Saída (${totalItensNaLista} itens)`
                                : 'Confirmar Saída'}
                            </span>
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setModal(null)}
                        className="min-h-[44px] py-2.5 px-5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-700 rounded-xl text-sm font-medium hover:bg-gray-100 transition cursor-pointer flex items-center justify-center"
                      >
                        Cancelar
                      </button>

                      <button
                        type="button"
                        onClick={avancarParaConferencia}
                        disabled={
                          (totalItensNaLista === 0 && (!prodSelecionado || saidaQtd <= 0 || excedeEstoque)) ||
                          (saidaMotivo === 'envio_unidade' && !saidaUnidadeDestino) ||
                          (saidaMotivo === 'outro' && !saidaObservacao.trim())
                        }
                        className="flex-1 min-h-[44px] py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <span>
                          Verificar e Conferir Lista ({totalItensNaLista > 0 ? totalItensNaLista : 1} itens) ➔
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Detalhes */}
      {modal === 'detalhe' && produtoSelecionado && (() => {
        const p = produtoSelecionado;
        const st = getStatusProduto(p);
        const unidadeExibida = getUnidadeProduto(p);
        const totalDisp = p.qtdDisponivel;
        const totalRes = p.qtdReservada;
        return (
          <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl w-full max-w-md shadow-xl my-auto max-h-[92vh] flex flex-col overflow-hidden">
              <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
                <h2 className="text-gray-900 font-semibold">Detalhes do Produto</h2>
                <button aria-label="Fechar detalhes" onClick={() => { setModal(null); setProdutoSelecionado(null); }} className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
              <div className="p-6 space-y-5 overflow-y-auto flex-1">
                {filtroEntradaReferencia && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2.5">
                    <div className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div className="flex-1 text-xs">
                      <span className="font-bold text-emerald-900 block">📥 Referência Atual no Estoque Central</span>
                      <span className="text-emerald-700">Visualizando o saldo e os dados atuais deste material decorrentes da entrada ({filtroEntradaReferencia.tipoEvento} - {filtroEntradaReferencia.dataHora}).</span>
                    </div>
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-gray-900 leading-tight">{p.nome}</h3>
                    <p className="text-xs font-mono text-gray-400 mt-1">{String(p.codigo || '')}</p>
                  </div>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium shrink-0 ${getStatusBadge(st)}`}>
                    {getStatusLabel(st)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Total em estoque', value: `${totalDisp + totalRes} ${unidadeExibida}`, bold: true },
                    { label: 'Disponível', value: `${totalDisp} ${unidadeExibida}` },
                    { label: 'Reservado', value: `${totalRes} ${unidadeExibida}` },
                    { label: 'Classificação', value: p.classificacao || '-' },
                    { label: 'Localização', value: p.localizacao },
                    { label: 'Lote', value: p.lote },
                    { label: 'Validade', value: p.validade },
                    { label: 'Fornecedor', value: p.fornecedor },
                    { label: 'Und. Medida', value: unidadeExibida },
                  ].map(({ label, value, bold }) => (
                    <div key={label} className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                      <p className="text-xs text-gray-400">{label}</p>
                      <p className={`text-sm mt-0.5 ${bold ? 'font-semibold text-[#4169E1]' : 'text-gray-700'}`}>{value}</p>
                    </div>
                  ))}
                </div>

                {p.emitente && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                    <h4 className="text-sm font-semibold text-blue-800 mb-3">Dados do Fornecedor</h4>
                    <div className="grid grid-cols-1 gap-2">
                      {p.emitente.xNome && (
                        <div>
                          <p className="text-xs text-blue-600">Nome</p>
                          <p className="text-sm text-blue-900">{p.emitente.xNome}</p>
                        </div>
                      )}
                      {p.emitente.xFant && (
                        <div>
                          <p className="text-xs text-blue-600">Nome Fantasia</p>
                          <p className="text-sm text-blue-900">{p.emitente.xFant}</p>
                        </div>
                      )}
                      {p.emitente.CNPJ && (
                        <div>
                          <p className="text-xs text-blue-600">CNPJ</p>
                          <p className="text-sm text-blue-900">{p.emitente.CNPJ}</p>
                        </div>
                      )}
                      {(p.emitente.xLgr || p.emitente.nro) && (
                        <div>
                          <p className="text-xs text-blue-600">Endereço</p>
                          <p className="text-sm text-blue-900">
                            {p.emitente.xLgr} {p.emitente.nro && `, ${p.emitente.nro}`} {p.emitente.xCpl && `- ${p.emitente.xCpl}`}
                          </p>
                        </div>
                      )}
                      {(p.emitente.xBairro || p.emitente.xMun || p.emitente.UF) && (
                        <div>
                          <p className="text-xs text-blue-600">Localização</p>
                          <p className="text-sm text-blue-900">
                            {p.emitente.xBairro && `${p.emitente.xBairro} - `}{p.emitente.xMun} {p.emitente.UF && `/ ${p.emitente.UF}`}
                          </p>
                        </div>
                      )}
                      {p.emitente.CEP && (
                        <div>
                          <p className="text-xs text-blue-600">CEP</p>
                          <p className="text-sm text-blue-900">{p.emitente.CEP}</p>
                        </div>
                      )}
                      {p.emitente.fone && (
                        <div>
                          <p className="text-xs text-blue-600">Telefone</p>
                          <p className="text-sm text-blue-900">{p.emitente.fone}</p>
                        </div>
                      )}
                      {p.emitente.email && (
                        <div>
                          <p className="text-xs text-blue-600">E-mail</p>
                          <p className="text-sm text-blue-900">{p.emitente.email}</p>
                        </div>
                      )}
                      {p.emitente.IE && (
                        <div>
                          <p className="text-xs text-blue-600">Inscrição Estadual</p>
                          <p className="text-sm text-blue-900">{p.emitente.IE}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex gap-3 pt-1">
                  {canManageStock ? (
                    <button
                      onClick={() => deletarProduto(p.id)}
                      className="py-2.5 bg-red-50 border border-red-200 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100 transition flex items-center justify-center"
                      title="Deletar produto"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  ) : null}
                  {p.nfeDetails && (
                    <button
                      onClick={() => {
                        setProdutoDetalheIndex(null);
                        setProdutoDetalheEstoqueId(p.id);
                        setProdutoDetalheSelecionado({
                          ...p.nfeDetails!,
                          codigo: p.nfeDetails?.codigo || p.codigo,
                          nome: p.nfeDetails?.nome || p.nome,
                          unidade: p.nfeDetails?.unidade || p.unidade,
                          categoria: p.nfeDetails?.categoria || p.categoria,
                          classificacao: p.nfeDetails?.classificacao ?? p.classificacao,
                          grupoId: p.nfeDetails?.grupoId ?? p.grupoId,
                          fornecedor: p.nfeDetails?.fornecedor || p.fornecedor,
                          cnpjFornecedor: p.nfeDetails?.cnpjFornecedor || p.emitente?.CNPJ || p.emitente?.CPF || '',
                          dataRecebimento:
                            normalizarDataRecebimentoInput(p.nfeDetails?.dataRecebimento) ||
                            new Date().toISOString().slice(0, 10),
                          localizacao: p.nfeDetails?.localizacao || p.localizacao,
                          lote: p.nfeDetails?.lote || p.lote,
                          validade: p.nfeDetails?.validade || p.validade,
                        });
                        setProdutoSelecionado(null);
                        setModal(null);
                      }}
                      className="flex-1 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition flex items-center justify-center gap-2"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      Ver NF-e
                    </button>
                  )}
                  <button
                    onClick={() => { setModal(null); setProdutoSelecionado(null); }}
                    className="px-5 py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100 transition"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Inventário/Novo Item */}
      {modal === 'inventario' && (
        <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl flex flex-col" style={{ maxHeight: '90vh' }}>
            <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-gray-900">Novo Item • Inventário</h2>
                <p className="text-xs text-gray-400 mt-0.5">Adicione ou edite materiais no estoque</p>
              </div>
              <button onClick={() => setModal(null)} className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-700">Editar Lista do Estoque</h3>
              </div>
              <div className="border border-[#E5E8F0] rounded-lg overflow-auto max-h-96">
                <table className="w-full text-sm min-w-[520px]">
                  <thead className="bg-[#F5F7FB] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Produto</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Qtd Disp</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Classif.</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-400 uppercase">Lote</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F3F9]">
                    {produtos.map((p, idx) => (
                      <tr key={p.id} className="hover:bg-[#F8F9FC]">
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={p.nome}
                            onChange={(e) => {
                              const novos = [...produtos];
                              novos[idx].nome = e.target.value;
                              setProdutos(novos);
                            }}
                            className="w-48 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            value={p.qtdDisponivel}
                            onChange={(e) => {
                              const novos = [...produtos];
                              novos[idx].qtdDisponivel = parseInt(e.target.value) || 0;
                              setProdutos(novos);
                            }}
                            className="w-20 border border-[#E5E8F0] rounded px-2 py-1 text-xs text-center bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={p.classificacao || ''}
                            onChange={(e) => {
                              const novos = [...produtos];
                              novos[idx].classificacao = e.target.value;
                              setProdutos(novos);
                            }}
                            className="w-28 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                          >
                            <option value="">—</option>
                            {classificacoesDisponiveis.map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={p.lote}
                            onChange={(e) => {
                              const novos = [...produtos];
                              novos[idx].lote = e.target.value;
                              setProdutos(novos);
                            }}
                            className="w-28 border border-[#E5E8F0] rounded px-2 py-1 text-xs bg-white focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#E5E8F0] shrink-0 flex gap-3">
              <button onClick={() => setModal(null)} className="flex-1 py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100 transition">
                Cancelar
              </button>
              <button
                onClick={async () => {
                  try {
                    await salvarLote(produtos, {
                      type: 'inventario',
                      origem: 'inventario',
                      totalProdutos: produtos.length,
                      itens: produtos.slice(0, 50).map((item) => ({
                        id: item.id,
                        codigo: item.codigo,
                        nome: item.nome,
                        classificacao: item.classificacao,
                        quantidade: item.qtdDisponivel,
                        unidade: item.unidade,
                        lote: item.lote,
                        validade: item.validade,
                      })),
                    });
                    setModal(null);
                    recarregarPaginaAposMudanca();
                  } catch (err) {
                    console.error('[inventario] Erro:', err);
                  }
                }}
                disabled={!canManageStock}
                className="flex-1 py-2.5 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-lg text-sm font-medium transition flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Salvar Alterações
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Leitura de Código de Barras - Adicionar Entrada (renderizado como componente JSX para isolar hooks) */}
      {modal === 'leitura-codigo' && (
        <ModalAdicionarEntrada
          {...{
            ...(typeof BarcodeScanner !== 'undefined' ? { BarcodeScanner } : {}),
            ...(typeof Tooltip !== 'undefined' ? { Tooltip } : {}),
            ...(typeof TooltipContent !== 'undefined' ? { TooltipContent } : {}),
            ...(typeof TooltipTrigger !== 'undefined' ? { TooltipTrigger } : {}),
            ...(typeof abrirCriacaoClassificacao !== 'undefined' ? { abrirCriacaoClassificacao } : {}),
            ...(typeof abrirCriacaoGrupo !== 'undefined' ? { abrirCriacaoGrupo } : {}),
            ...(typeof abrirInspecaoRecebimento !== 'undefined' ? { abrirInspecaoRecebimento } : {}),
            ...(typeof adicionarProdutoManual !== 'undefined' ? { adicionarProdutoManual } : {}),
            ...(typeof atualizarGrupoFormManual !== 'undefined' ? { atualizarGrupoFormManual } : {}),
            ...(typeof atualizarGrupoProdutoLeitura !== 'undefined' ? { atualizarGrupoProdutoLeitura } : {}),
            ...(typeof atualizarVariosGruposProdutosLeitura !== 'undefined' ? { atualizarVariosGruposProdutosLeitura } : {}),
            ...(typeof calcularTotalItemConsolidado !== 'undefined' ? { calcularTotalItemConsolidado } : {}),
            ...(typeof calcularTotalPorApresentacao !== 'undefined' ? { calcularTotalPorApresentacao } : {}),
            ...(typeof canManageStock !== 'undefined' ? { canManageStock } : {}),
            ...(typeof novaClassificacao !== 'undefined' ? { novaClassificacao } : {}),
            ...(typeof conferenciaPedidoSelecionado !== 'undefined' ? { conferenciaPedidoSelecionado } : {}),
            ...(typeof emitenteAtual !== 'undefined' ? { emitenteAtual } : {}),
            ...(typeof errosManual !== 'undefined' ? { errosManual } : {}),
            ...(typeof estadoGrupoManual !== 'undefined' ? { estadoGrupoManual } : {}),
            ...(typeof etapaModalAdicionarProduto !== 'undefined' ? { etapaModalAdicionarProduto } : {}),
            ...(typeof finalizarEntrada !== 'undefined' ? { finalizarEntrada } : {}),
            ...(typeof formManual !== 'undefined' ? { formManual } : {}),
            ...(typeof formatarValidadeInput !== 'undefined' ? { formatarValidadeInput } : {}),
            ...(typeof gruposPersonalizadosDisponiveis !== 'undefined' ? { gruposPersonalizadosDisponiveis } : {}),
            ...(typeof handleProdutoEncontrado !== 'undefined' ? { handleProdutoEncontrado } : {}),
            ...(typeof handleVariosProdutosEncontrados !== 'undefined' ? { handleVariosProdutosEncontrados } : {}),
            ...(typeof itensComGrupoSemClassificacao !== 'undefined' ? { itensComGrupoSemClassificacao } : {}),
            ...(typeof itensMovimentoInvalidos !== 'undefined' ? { itensMovimentoInvalidos } : {}),
            ...(typeof labelApresentacao !== 'undefined' ? { labelApresentacao } : {}),
            ...(typeof mostrarFormManual !== 'undefined' ? { mostrarFormManual } : {}),
            ...(typeof normalizarUnidadeConteudo !== 'undefined' ? { normalizarUnidadeConteudo } : {}),
            ...(typeof obterEstadoClassificacaoGrupo !== 'undefined' ? { obterEstadoClassificacaoGrupo } : {}),
            ...(typeof pedidoRecebimentoSelecionado !== 'undefined' ? { pedidoRecebimentoSelecionado } : {}),
            ...(typeof pedidoRecebimentoSelecionadoId !== 'undefined' ? { pedidoRecebimentoSelecionadoId } : {}),
            ...(typeof pedidosRecebimentoDisponiveis !== 'undefined' ? { pedidosRecebimentoDisponiveis } : {}),
            ...(typeof produtos !== 'undefined' ? { produtos } : {}),
            ...(typeof produtosLeitura !== 'undefined' ? { produtosLeitura } : {}),
            ...(typeof removerProdutoLeitura !== 'undefined' ? { removerProdutoLeitura } : {}),
            ...(typeof setErrosManual !== 'undefined' ? { setErrosManual } : {}),
            ...(typeof setEtapaModalAdicionarProduto !== 'undefined' ? { setEtapaModalAdicionarProduto } : {}),
            ...(typeof setFormManual !== 'undefined' ? { setFormManual } : {}),
            ...(typeof setModal !== 'undefined' ? { setModal } : {}),
            ...(typeof setMostrarFormManual !== 'undefined' ? { setMostrarFormManual } : {}),
            ...(typeof setPedidoRecebimentoSelecionadoId !== 'undefined' ? { setPedidoRecebimentoSelecionadoId } : {}),
            ...(typeof setProdutosLeitura !== 'undefined' ? { setProdutosLeitura } : {}),
            ...(typeof totalItensMovimento !== 'undefined' ? { totalItensMovimento } : {}),
            ...(typeof trocarAba !== 'undefined' ? { trocarAba } : {}),
            ...(typeof tabelaRecolhida !== 'undefined' ? { tabelaRecolhida } : {}),
            ...(typeof setTabelaRecolhida !== 'undefined' ? { setTabelaRecolhida } : {}),
            ...(typeof pedidosRecebimentoPendentes !== 'undefined' ? { pedidosRecebimentoPendentes } : {}),
            ...(typeof abrirModalEditarGrupoPorId !== 'undefined' ? { abrirModalEditarGrupoPorId } : {}),
            ...(typeof etapa1MensagemErro !== 'undefined' ? { etapa1MensagemErro } : {}),
            ...(typeof setEtapa1MensagemErro !== 'undefined' ? { setEtapa1MensagemErro } : {}),
            ...(typeof etapa3MensagemErro !== 'undefined' ? { etapa3MensagemErro } : {}),
            ...(typeof setEtapa3MensagemErro !== 'undefined' ? { setEtapa3MensagemErro } : {}),
            ...(typeof processandoEntrada !== 'undefined' ? { processandoEntrada } : {}),
            ...(typeof statusProcessamentoEntrada !== 'undefined' ? { statusProcessamentoEntrada } : {}),
          }}
        />
      )}

      {inspecaoRecebimentoDraft && (
        <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl shadow-xl flex flex-col" style={{ maxHeight: '90vh' }}>
            <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-gray-900 text-lg font-semibold">Conferência do recebimento</h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Essas informações serão aplicadas ao conjunto inteiro deste recebimento ({produtosLeitura.length} item(ns)).
                </p>
              </div>
              <button
                onClick={() => setInspecaoRecebimentoDraft(null)}
                className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-6 space-y-7">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Documento (NF-e)</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data de recebimento</p>
                    <input
                      type="date"
                      value={normalizarDataRecebimentoInput(String(inspecaoRecebimentoDraft.dataRecebimento || ''))}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), dataRecebimento: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data de emissão</p>
                    <input
                      type="date"
                      value={normalizarDataRecebimentoInput(String(inspecaoRecebimentoDraft.dataEmissao || ''))}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), dataEmissao: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data saída/entrada</p>
                    <input
                      type="date"
                      value={normalizarDataRecebimentoInput(String(inspecaoRecebimentoDraft.dataSaidaEntrada || ''))}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), dataSaidaEntrada: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Nota fiscal</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.notaFiscal || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), notaFiscal: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Série</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.serieNotaFiscal || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), serieNotaFiscal: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Natureza da operação</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.naturezaOperacao || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), naturezaOperacao: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Chave de acesso</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.chaveAcesso || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), chaveAcesso: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Fornecedor</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">Fornecedor • Emitente</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.fornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), fornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">CNPJ/CPF</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.cnpjFornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), cnpjFornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Endereço</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.enderecoFornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), enderecoFornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Cidade</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.cidadeFornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), cidadeFornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">UF</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.estadoFornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), estadoFornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">CEP</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.cepFornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), cepFornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Telefone</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.foneFornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), foneFornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">E-mail</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.emailFornecedor || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), emailFornecedor: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Fabricante</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.fabricante || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), fabricante: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Transporte e Volumes</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">Transportador</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.transportador || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), transportador: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Modalidade do frete</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.modalidadeFrete || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), modalidadeFrete: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Qtd. de volumes</p>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={Number.isFinite(Number(inspecaoRecebimentoDraft.qtdVolumes)) ? String(inspecaoRecebimentoDraft.qtdVolumes) : ''}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), qtdVolumes: e.target.value ? Number(e.target.value) : undefined }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Peso bruto (kg)</p>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={Number.isFinite(Number(inspecaoRecebimentoDraft.pesoBrutoKg)) ? String(inspecaoRecebimentoDraft.pesoBrutoKg) : ''}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), pesoBrutoKg: e.target.value ? Number(e.target.value) : undefined }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Peso líquido (kg)</p>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={Number.isFinite(Number(inspecaoRecebimentoDraft.pesoLiquidoKg)) ? String(inspecaoRecebimentoDraft.pesoLiquidoKg) : ''}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), pesoLiquidoKg: e.target.value ? Number(e.target.value) : undefined }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Totais da NF-e</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'Total produtos', key: 'valorTotalProdutos' as const },
                    { label: 'Frete', key: 'valorTotalFrete' as const },
                    { label: 'Seguro', key: 'valorTotalSeguro' as const },
                    { label: 'Desconto', key: 'valorTotalDesconto' as const },
                    { label: 'Outros', key: 'valorTotalOutros' as const },
                    { label: 'Total ICMS', key: 'valorTotalICMS' as const },
                    { label: 'Total IPI', key: 'valorTotalIPI' as const },
                    { label: 'Total PIS', key: 'valorTotalPIS' as const },
                    { label: 'Total COFINS', key: 'valorTotalCOFINS' as const },
                  ].map(({ label, key }) => (
                    <div key={key} className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                      <p className="text-xs text-gray-400">{label} (R$)</p>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={Number.isFinite(Number(inspecaoRecebimentoDraft[key])) ? String(inspecaoRecebimentoDraft[key]) : ''}
                        onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), [key]: e.target.value ? Number(e.target.value) : undefined }))}
                        disabled={!canManageStock}
                        className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                      />
                    </div>
                  ))}
                  <div className="bg-[#4169E11A] rounded-lg px-3 py-2.5 border border-[#4169E133]">
                    <p className="text-xs text-[#4169E1] font-medium">Valor total NF (R$)</p>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={Number.isFinite(Number(inspecaoRecebimentoDraft.valorTotalNota)) ? String(inspecaoRecebimentoDraft.valorTotalNota) : ''}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), valorTotalNota: e.target.value ? Number(e.target.value) : undefined }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#4169E14D] rounded text-sm text-gray-800 font-semibold focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Inspeção do Recebimento</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">Responsável pelo recebimento</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.responsavelRecebimento || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), responsavelRecebimento: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Condição de transporte</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.condicaoTransporte || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), condicaoTransporte: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Temperatura na chegada (°C)</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.temperaturaChegada || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), temperaturaChegada: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Faixa aceitável</p>
                    <input
                      type="text"
                      value={String(inspecaoRecebimentoDraft.faixaTemperatura || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), faixaTemperatura: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Embalagem intacta?</p>
                    <select
                      value={String(inspecaoRecebimentoDraft.embalagemIntacta || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), embalagemIntacta: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    >
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Integridade do lacre?</p>
                    <select
                      value={String(inspecaoRecebimentoDraft.lacreIntegro || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), lacreIntegro: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    >
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Aprovação para uso</p>
                    <select
                      value={String(inspecaoRecebimentoDraft.aprovacaoUso || 'Pendente')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), aprovacaoUso: e.target.value }))}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    >
                      <option value="Pendente">Pendente</option>
                      <option value="Aprovado">Aprovado</option>
                      <option value="Reprovado">Reprovado</option>
                    </select>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Observações</p>
                    <textarea
                      value={String(inspecaoRecebimentoDraft.observacoesRecebimento || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), observacoesRecebimento: e.target.value }))}
                      rows={2}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none resize-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Ação em caso de NC</p>
                    <textarea
                      value={String(inspecaoRecebimentoDraft.acaoNc || '')}
                      onChange={(e) => setInspecaoRecebimentoDraft((prev) => ({ ...(prev || {}), acaoNc: e.target.value }))}
                      rows={2}
                      disabled={!canManageStock}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none resize-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#E5E8F0] shrink-0 flex gap-3">
              <button
                onClick={() => setInspecaoRecebimentoDraft(null)}
                className="flex-1 py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100 transition"
              >
                Cancelar
              </button>
              <button
                onClick={aplicarInspecaoRecebimento}
                disabled={!canManageStock}
                className="flex-1 py-2.5 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-50 text-white rounded-lg text-sm font-medium transition"
              >
                Aplicar ao recebimento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalhes da NF-e */}
      {produtoDetalheSelecionado && (
        <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-5xl shadow-xl flex flex-col" style={{ maxHeight: '95vh' }}>
            <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-gray-900 text-lg font-semibold">Detalhes do Produto (NF-e)</h2>
                <p className="text-xs text-gray-400 mt-0.5">{produtoDetalheSelecionado.nome}</p>
              </div>
              <button onClick={() => { setProdutoDetalheSelecionado(null); setProdutoDetalheIndex(null); setProdutoDetalheEstoqueId(null); }} className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-6 space-y-6">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Dados Gerais</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Código (estoque)</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.codigo || produtoDetalheSelecionado.cProd || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ codigo: e.target.value, cProd: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">Nome (estoque)</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.nome || produtoDetalheSelecionado.xProd || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ nome: e.target.value, xProd: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Classificação</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.classificacao || ''}
                      readOnly
                      disabled
                      placeholder={produtoDetalheSelecionado.grupoId ? 'Grupo sem classificação vinculada' : 'Sem grupo vinculado'}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                    <p className="mt-1 text-[11px] text-gray-500">
                      Campo preenchido automaticamente a partir do grupo selecionado.
                    </p>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Grupo vinculado</p>
                    <select
                      value={produtoDetalheSelecionado.grupoId || ''}
                      onChange={(e) => atualizarGrupoProdutoDetalhe(e.target.value)}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    >
                      <option value="">Sem grupo vinculado</option>
                      {produtoDetalheSelecionado.grupoId && !grupoDetalheSelecionado ? (
                        <option value={produtoDetalheSelecionado.grupoId}>Grupo não encontrado</option>
                      ) : null}
                      {gruposPersonalizadosDisponiveis.map((grupo) => (
                        <option key={grupo.id} value={grupo.id}>
                          {grupo.nome}
                        </option>
                      ))}
                    </select>
                    {estadoGrupoDetalhe.alerta ? (
                      <p className="mt-1 text-xs text-red-600">{estadoGrupoDetalhe.alerta}</p>
                    ) : null}
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Código EAN</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.cEAN || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ cEAN: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Código NCM</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.NCM || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ NCM: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Código CEST</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.CEST || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ CEST: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">CFOP</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.CFOP || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ CFOP: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Descrição</p>
                    <textarea
                      value={produtoDetalheSelecionado.xProd || produtoDetalheSelecionado.nome || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ xProd: e.target.value, nome: produtoDetalheSelecionado.nome || e.target.value })}
                      rows={2}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none resize-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Quantidade e Valores</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Unidade</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.unidade || produtoDetalheSelecionado.uCom || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ unidade: e.target.value, uCom: e.target.value, uTrib: produtoDetalheSelecionado.uTrib || e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Quantidade</p>
                    <input
                      type="number"
                      value={produtoDetalheSelecionado.quantidade ?? produtoDetalheSelecionado.qCom ?? ''}
                      onChange={(e) => {
                        const q = numeroOuUndefined(e.target.value);
                        const qtd = q ?? 0;
                        const vUn = normalizarNumero(produtoDetalheSelecionado.valorUnitario ?? produtoDetalheSelecionado.vUnCom);
                        const vTot = Math.round(qtd * vUn * 100) / 100;
                        atualizarProdutoDetalhe({
                          quantidade: q,
                          qCom: q,
                          qTrib: produtoDetalheSelecionado.qTrib ?? q,
                          qLote: (produtoDetalheSelecionado.qLote !== undefined || produtoDetalheSelecionado.nLote) ? q : produtoDetalheSelecionado.qLote,
                          valorTotal: vTot,
                          vProd: vTot,
                        });
                      }}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Valor Unitário</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-gray-400">R$</span>
                      <input
                        type="number"
                        value={produtoDetalheSelecionado.valorUnitario ?? produtoDetalheSelecionado.vUnCom ?? ''}
                        onChange={(e) => {
                          const v = numeroOuUndefined(e.target.value);
                          const vUn = normalizarNumero(v ?? 0);
                          const qtd = normalizarNumero(produtoDetalheSelecionado.quantidade ?? produtoDetalheSelecionado.qCom);
                          const vTot = Math.round(qtd * vUn * 100) / 100;
                          atualizarProdutoDetalhe({
                            valorUnitario: v,
                            vUnCom: v,
                            vUnTrib: produtoDetalheSelecionado.vUnTrib ?? v,
                            valorTotal: vTot,
                            vProd: vTot,
                          });
                        }}
                        disabled={!podeEditarDetalhe}
                        className="w-full px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                      />
                    </div>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Valor Total</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-gray-400">R$</span>
                      <input
                        type="number"
                        value={produtoDetalheSelecionado.valorTotal ?? produtoDetalheSelecionado.vProd ?? ''}
                        onChange={(e) => {
                          const v = numeroOuUndefined(e.target.value);
                          atualizarProdutoDetalhe({ valorTotal: v, vProd: v });
                        }}
                        disabled={!podeEditarDetalhe}
                        className="w-full px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Tributação</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Código EAN Tributável</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.cEANTrib || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ cEANTrib: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Unidade Tributável</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.uTrib || produtoDetalheSelecionado.unidade || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ uTrib: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Quantidade Tributável</p>
                    <input
                      type="number"
                      value={produtoDetalheSelecionado.qTrib ?? ''}
                      onChange={(e) => atualizarProdutoDetalhe({ qTrib: numeroOuUndefined(e.target.value) })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Valor Unitário Tributação</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-gray-400">R$</span>
                      <input
                        type="number"
                        value={produtoDetalheSelecionado.vUnTrib ?? ''}
                        onChange={(e) => atualizarProdutoDetalhe({ vUnTrib: numeroOuUndefined(e.target.value) })}
                        disabled={!podeEditarDetalhe}
                        className="w-full px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Rastreabilidade</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Número do Lote</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.lote || produtoDetalheSelecionado.nLote || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ lote: e.target.value, nLote: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Quantidade no Lote</p>
                    <input
                      type="number"
                      value={produtoDetalheSelecionado.qLote ?? produtoDetalheSelecionado.quantidade ?? ''}
                      onChange={(e) => atualizarProdutoDetalhe({ qLote: numeroOuUndefined(e.target.value) })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data de Fabricação</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.dFab || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ dFab: e.target.value })}
                      placeholder="AAAA-MM-DD"
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data de Validade</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.validade || produtoDetalheSelecionado.dVal || ''}
                      onChange={(e) => {
                        const val = formatarValidadeInput(e.target.value);
                        atualizarProdutoDetalhe({ validade: val, dVal: val });
                      }}
                      placeholder="DD/MM/AAAA"
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Código de Agregação</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.cAgreg || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ cAgreg: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Documento (NF-e)</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data de recebimento</p>
                    <input
                      type="date"
                      value={normalizarDataRecebimentoInput(produtoDetalheSelecionado.dataRecebimento)}
                      onChange={(e) => atualizarProdutoDetalhe({ dataRecebimento: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data de emissão</p>
                    <input
                      type="date"
                      value={normalizarDataRecebimentoInput(produtoDetalheSelecionado.dataEmissao)}
                      onChange={(e) => atualizarProdutoDetalhe({ dataEmissao: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Data saída/entrada</p>
                    <input
                      type="date"
                      value={normalizarDataRecebimentoInput(produtoDetalheSelecionado.dataSaidaEntrada)}
                      onChange={(e) => atualizarProdutoDetalhe({ dataSaidaEntrada: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Nota fiscal</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.notaFiscal || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ notaFiscal: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Série</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.serieNotaFiscal || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ serieNotaFiscal: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Natureza operação</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.naturezaOperacao || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ naturezaOperacao: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Chave de acesso</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.chaveAcesso || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ chaveAcesso: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Fornecedor</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">Fornecedor • Emitente</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.fornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ fornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">CNPJ/CPF</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.cnpjFornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ cnpjFornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Endereço</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.enderecoFornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ enderecoFornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Cidade</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.cidadeFornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ cidadeFornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">UF</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.estadoFornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ estadoFornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">CEP</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.cepFornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ cepFornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Telefone</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.foneFornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ foneFornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">E-mail</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.emailFornecedor || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ emailFornecedor: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Fabricante</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.fabricante || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ fabricante: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Transporte e Volumes</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">Transportador</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.transportador || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ transportador: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Modalidade frete</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.modalidadeFrete || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ modalidadeFrete: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Qtd. volumes</p>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={Number.isFinite(Number(produtoDetalheSelecionado.qtdVolumes)) ? String(produtoDetalheSelecionado.qtdVolumes) : ''}
                      onChange={(e) => atualizarProdutoDetalhe({ qtdVolumes: e.target.value ? Number(e.target.value) : undefined })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Peso bruto (kg)</p>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={Number.isFinite(Number(produtoDetalheSelecionado.pesoBrutoKg)) ? String(produtoDetalheSelecionado.pesoBrutoKg) : ''}
                      onChange={(e) => atualizarProdutoDetalhe({ pesoBrutoKg: e.target.value ? Number(e.target.value) : undefined })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Peso líquido (kg)</p>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={Number.isFinite(Number(produtoDetalheSelecionado.pesoLiquidoKg)) ? String(produtoDetalheSelecionado.pesoLiquidoKg) : ''}
                      onChange={(e) => atualizarProdutoDetalhe({ pesoLiquidoKg: e.target.value ? Number(e.target.value) : undefined })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Totais da NF-e</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'Total produtos', key: 'valorTotalProdutos' as const },
                    { label: 'Frete', key: 'valorTotalFrete' as const },
                    { label: 'Seguro', key: 'valorTotalSeguro' as const },
                    { label: 'Desconto', key: 'valorTotalDesconto' as const },
                    { label: 'Outros', key: 'valorTotalOutros' as const },
                    { label: 'Total ICMS', key: 'valorTotalICMS' as const },
                    { label: 'Total IPI', key: 'valorTotalIPI' as const },
                    { label: 'Total PIS', key: 'valorTotalPIS' as const },
                    { label: 'Total COFINS', key: 'valorTotalCOFINS' as const },
                  ].map(({ label, key }) => (
                    <div key={key} className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                      <p className="text-xs text-gray-400">{label} (R$)</p>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={Number.isFinite(Number(produtoDetalheSelecionado[key])) ? String(produtoDetalheSelecionado[key]) : ''}
                        onChange={(e) => atualizarProdutoDetalhe({ [key]: e.target.value ? Number(e.target.value) : undefined })}
                        disabled={!podeEditarDetalhe}
                        className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                      />
                    </div>
                  ))}
                  <div className="bg-[#4169E11A] rounded-lg px-3 py-2.5 border border-[#4169E133]">
                    <p className="text-xs text-[#4169E1] font-medium">Valor total NF (R$)</p>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={Number.isFinite(Number(produtoDetalheSelecionado.valorTotalNota)) ? String(produtoDetalheSelecionado.valorTotalNota) : ''}
                      onChange={(e) => atualizarProdutoDetalhe({ valorTotalNota: e.target.value ? Number(e.target.value) : undefined })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#4169E14D] rounded text-sm text-gray-800 font-semibold focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Inspeção de recebimento</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2">
                    <p className="text-xs text-gray-400">Responsável pelo recebimento</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.responsavelRecebimento || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ responsavelRecebimento: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Condição de transporte</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.condicaoTransporte || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ condicaoTransporte: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Temperatura na chegada (°C)</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.temperaturaChegada || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ temperaturaChegada: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Faixa aceitável</p>
                    <input
                      type="text"
                      value={produtoDetalheSelecionado.faixaTemperatura || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ faixaTemperatura: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Embalagem intacta?</p>
                    <select
                      value={produtoDetalheSelecionado.embalagemIntacta || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ embalagemIntacta: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    >
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Integridade do lacre?</p>
                    <select
                      value={produtoDetalheSelecionado.lacreIntegro || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ lacreIntegro: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    >
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                    <p className="text-xs text-gray-400">Aprovação para uso</p>
                    <select
                      value={produtoDetalheSelecionado.aprovacaoUso || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ aprovacaoUso: e.target.value })}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                    >
                      <option value="">Não informado</option>
                      <option value="Pendente">Pendente</option>
                      <option value="Aprovado">Aprovado</option>
                      <option value="Reprovado">Reprovado</option>
                    </select>
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Observações</p>
                    <textarea
                      value={produtoDetalheSelecionado.observacoesRecebimento || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ observacoesRecebimento: e.target.value })}
                      rows={2}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none resize-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                  <div className="bg-[#F5F7FB] rounded-lg px-3 py-2.5 md:col-span-2 lg:col-span-3">
                    <p className="text-xs text-gray-400">Ação em caso de NC</p>
                    <textarea
                      value={produtoDetalheSelecionado.acaoNc || ''}
                      onChange={(e) => atualizarProdutoDetalhe({ acaoNc: e.target.value })}
                      rows={2}
                      disabled={!podeEditarDetalhe}
                      className="w-full mt-1 px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none resize-none disabled:bg-gray-100 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4169E1] border-b border-[#E5E8F0] pb-2">Impostos</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'ICMS', key: 'vICMS' as const },
                    { label: 'ICMS ST', key: 'vICMSST' as const },
                    { label: 'IPI', key: 'vIPI' as const },
                    { label: 'PIS', key: 'vPIS' as const },
                    { label: 'COFINS', key: 'vCOFINS' as const },
                    { label: 'Seguro', key: 'vSeg' as const },
                    { label: 'Frete', key: 'vFrete' as const },
                    { label: 'Desconto', key: 'vDesc' as const },
                    { label: 'Outros', key: 'vOutro' as const },
                  ].map(({ label, key }) => (
                    <div key={label} className="bg-[#F5F7FB] rounded-lg px-3 py-2.5">
                      <p className="text-xs text-gray-400">{label}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-gray-400">R$</span>
                        <input
                          type="number"
                          value={(produtoDetalheSelecionado[key] as number | undefined) ?? ''}
                          onChange={(e) => atualizarProdutoDetalhe({ [key]: numeroOuUndefined(e.target.value) } as Partial<ProdutoLeitura>)}
                          disabled={!podeEditarDetalhe}
                          className="w-full px-2 py-1.5 bg-white border border-[#E5E8F0] rounded text-sm font-mono text-gray-700 focus:ring-2 focus:ring-[#4169E14D] focus:border-[#4169E1] outline-none disabled:bg-gray-100 disabled:opacity-70"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#E5E8F0] shrink-0">
              <div className="flex gap-3">
                <button
                  onClick={() => { setProdutoDetalheSelecionado(null); setProdutoDetalheIndex(null); setProdutoDetalheEstoqueId(null); }}
                  className="flex-1 py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] text-gray-600 rounded-lg text-sm font-medium hover:bg-gray-100 transition"
                >
                  Fechar
                </button>
                <button
                  onClick={async () => {
                    if (!produtoDetalheSelecionado) return;

                    if (produtoDetalheIndex !== null) {
                      setProdutosLeitura(prev => prev.map((p, i) => i === produtoDetalheIndex ? produtoDetalheSelecionado : p));
                      setProdutoDetalheSelecionado(null);
                      setProdutoDetalheIndex(null);
                      setProdutoDetalheEstoqueId(null);
                      return;
                    }

                    if (produtoDetalheEstoqueId) {
                      const oldId = produtoDetalheEstoqueId;
                      const oldIdx = produtos.findIndex(p => p.id === oldId);
                      if (oldIdx === -1) return;
                      const oldProduto = produtos[oldIdx];

                      const novoCodigo = String(produtoDetalheSelecionado.codigo || produtoDetalheSelecionado.cProd || oldProduto.codigo || '').trim();
                      const novoLote = String(produtoDetalheSelecionado.lote || produtoDetalheSelecionado.nLote || oldProduto.lote || '').trim();
                      const novaValidade = String(produtoDetalheSelecionado.validade || produtoDetalheSelecionado.dVal || oldProduto.validade || '').trim();
                      const novoId = criarIdEstoque(novoCodigo, novoLote, novaValidade);

                      let novaLista = [...produtos];

                      const aplicarEdicao = (base: Produto, id: string): Produto => ({
                        ...base,
                        id,
                        codigo: novoCodigo || base.codigo,
                        nome: String(produtoDetalheSelecionado.nome || produtoDetalheSelecionado.xProd || base.nome || '').trim() || base.nome,
                        categoria: String(produtoDetalheSelecionado.categoria || base.categoria || '').trim() || base.categoria,
                        classificacao: produtoDetalheSelecionado.classificacao || base.classificacao,
                        grupoId: produtoDetalheSelecionado.grupoId,
                        lote: novoLote,
                        localizacao: String(produtoDetalheSelecionado.localizacao || base.localizacao || '').trim(),
                        fornecedor: String(produtoDetalheSelecionado.fornecedor || base.fornecedor || '').trim(),
                        validade: novaValidade,
                        unidade: String(produtoDetalheSelecionado.unidade || produtoDetalheSelecionado.uCom || base.unidade || '').trim() || base.unidade,
                        nfeDetails: produtoDetalheSelecionado,
                      });

                      if (novoId !== oldId) {
                        const targetIdx = novaLista.findIndex(p => p.id === novoId);
                        if (targetIdx !== -1 && targetIdx !== oldIdx) {
                          const ok = confirm('Já existe um item com esse código/lote/validade. Deseja somar os estoques e manter um único item?');
                          if (!ok) return;

                          const target = novaLista[targetIdx];
                          novaLista[targetIdx] = {
                            ...aplicarEdicao(target, target.id),
                            qtdDisponivel: target.qtdDisponivel + oldProduto.qtdDisponivel,
                            qtdReservada: target.qtdReservada + oldProduto.qtdReservada,
                          };

                          novaLista = novaLista.filter((_, i) => i !== oldIdx);
                        } else {
                          novaLista[oldIdx] = aplicarEdicao(oldProduto, novoId);
                        }
                      } else {
                        novaLista[oldIdx] = aplicarEdicao(oldProduto, oldId);
                      }

                      setProdutos(novaLista);
                      salvarProdutosCacheLocal(storageKey, novaLista);
                      const auditEdicao = {
                        type: 'inventario' as const,
                        origem: 'edicao_lote' as const,
                        totalProdutos: 1,
                        itens: [
                          {
                            id: novoId,
                            idAnterior: novoId !== oldId ? oldId : undefined,
                            codigo: novoCodigo || oldProduto.codigo,
                            codigoAnterior: novoCodigo !== oldProduto.codigo ? oldProduto.codigo : undefined,
                            nome: String(produtoDetalheSelecionado.nome || produtoDetalheSelecionado.xProd || oldProduto.nome || ''),
                            classificacao: produtoDetalheSelecionado.classificacao || oldProduto.classificacao,
                            quantidade: oldProduto.qtdDisponivel,
                            unidade: String(produtoDetalheSelecionado.unidade || produtoDetalheSelecionado.uCom || oldProduto.unidade || ''),
                            lote: novoLote,
                            loteAnterior: novoLote !== oldProduto.lote ? oldProduto.lote : undefined,
                            validade: novaValidade,
                          },
                        ],
                      };

                      if (novoId === oldId) {
                        await fetchSupabaseJson(
                          produtosLotePath,
                          {
                            method: 'POST',
                            body: JSON.stringify({
                              produtos: [novaLista[oldIdx]],
                              replace: false,
                              preservarSaldoServidor: true,
                              audit: auditEdicao,
                            }),
                          },
                          { retries: 2, timeoutMs: 25_000 },
                        );
                      } else {
                        await salvarLote(novaLista, auditEdicao);
                      }
                      setProdutoDetalheSelecionado(null);
                      setProdutoDetalheIndex(null);
                      setProdutoDetalheEstoqueId(null);
                      recarregarPaginaAposMudanca();
                    }
                  }}
                  disabled={!canManageStock || (produtoDetalheIndex === null && !produtoDetalheEstoqueId)}
                  className="flex-1 py-2.5 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-50 text-white rounded-lg text-sm font-medium transition"
                >
                  Salvar Alterações
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {historicoSelecionado && (
        <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-5xl shadow-xl flex flex-col" style={{ maxHeight: '90vh' }}>
            <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-gray-900 text-lg font-semibold">Produtos da ação</h2>
                <p className="text-xs text-gray-400 mt-0.5">{getMensagemHistorico(historicoSelecionado)}</p>
              </div>
              <button
                onClick={() => {
                  setHistoricoSelecionado(null);
                  setReconciliacaoFeedback(null);
                  setAjusteManualItemKey(null);
                }}
                className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-[#F5F7FB] rounded-lg px-4 py-3">
                  <p className="text-xs text-gray-400">Usuário</p>
                  <p className="text-sm font-semibold text-gray-900">{getNomeActor(historicoSelecionado)}</p>
                </div>
                <div className="bg-[#F5F7FB] rounded-lg px-4 py-3">
                  <p className="text-xs text-gray-400">Data e hora</p>
                  <p className="text-sm font-semibold text-gray-900">{formatarDataHoraHistorico(historicoSelecionado.at)}</p>
                </div>
                <div className="bg-[#F5F7FB] rounded-lg px-4 py-3">
                  <p className="text-xs text-gray-400">Itens da ação</p>
                  <p className="text-sm font-semibold text-gray-900">
                    {normalizarItensHistorico(historicoSelecionado.itens).length}
                  </p>
                </div>
                <div className="bg-[#F5F7FB] rounded-lg px-4 py-3 md:col-span-3">
                  <p className="text-xs text-gray-400">Local</p>
                  <p className="text-sm font-semibold text-gray-900">
                    {historicoSelecionado.unidadeSlug ? `Unidade ${historicoSelecionado.unidadeSlug}` : 'Estoque central da matriz'}
                  </p>
                </div>
              </div>

              {reconciliacaoFeedback && (
                <div
                  className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 ${reconciliacaoFeedback.tipo === 'sucesso'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                >
                  <span>{reconciliacaoFeedback.texto}</span>
                  <button
                    type="button"
                    onClick={() => setReconciliacaoFeedback(null)}
                    className="text-xs opacity-70 hover:opacity-100 shrink-0"
                  >
                    Fechar
                  </button>
                </div>
              )}

              {(() => {
                const diagnosticos = diagnosticarItensEventoHistorico(historicoSelecionado, produtos, historico);
                if (diagnosticos.length === 0) {
                  return (
                    <div className="rounded-xl border border-dashed border-[#D7DDEA] px-4 py-8 text-sm text-gray-500 text-center">
                      Esta ação não trouxe uma lista detalhada de produtos.
                    </div>
                  );
                }

                const totalDivergentes = diagnosticos.filter((d) => d.status === 'divergente').length;

                return (
                  <div className="space-y-3">
                    {totalDivergentes > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                        <span className="text-base leading-none">⚠️</span>
                        <div>
                          <p className="font-semibold text-amber-950">
                            {totalDivergentes} {totalDivergentes === 1 ? 'item com saldo divergente' : 'itens com saldo divergente'} em relação a este registro
                          </p>
                          <p className="mt-0.5 text-amber-800">
                            Use <strong>Reaplicar</strong> para aplicar a movimentação pendente ou <strong>Ajustar saldo</strong> para definir exatamente a quantidade física atual. Toda correção fica registrada no histórico.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="overflow-x-auto border border-[#E5E8F0] rounded-xl">
                      <table className="w-full text-left">
                        <thead className="bg-[#F5F7FB] text-xs text-gray-500 uppercase">
                          <tr>
                            <th className="px-4 py-3 font-medium">Código</th>
                            <th className="px-4 py-3 font-medium">Produto</th>
                            <th className="px-4 py-3 font-medium">Histórico</th>
                            <th className="px-4 py-3 font-medium">Saldo Atual</th>
                            <th className="px-4 py-3 font-medium">Lote / Val.</th>
                            <th className="px-4 py-3 font-medium text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F3F9]">
                          {diagnosticos.map((diag, index) => {
                            const { item } = diag;
                            const unidadeLabel = item.unidade || diag.produtoAtual?.unidade || '';
                            const isBusy = reconciliandoItemKey === diag.itemKey;
                            const isEditandoSaldo = ajusteManualItemKey === diag.itemKey;
                            const badgeStatus =
                              diag.status === 'divergente'
                                ? { label: 'Divergente', cls: 'bg-red-50 text-red-700 border-red-200' }
                                : diag.status === 'atencao'
                                  ? { label: 'Conferir', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
                                  : diag.status === 'reconciliado'
                                    ? { label: 'Reconciliado', cls: 'bg-blue-50 text-blue-700 border-blue-200' }
                                    : { label: 'Compatível', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };

                            return (
                              <tr
                                key={`${historicoSelecionado.id || historicoSelecionado.at}-${diag.itemKey}-${index}`}
                                className={
                                  diag.status === 'divergente'
                                    ? 'bg-amber-50/40 hover:bg-amber-50/70 transition'
                                    : 'hover:bg-slate-50 transition'
                                }
                              >
                                <td className="px-4 py-3 text-sm font-mono text-gray-700 align-top">
                                  {item.codigo || '-'}
                                </td>
                                <td className="px-4 py-3 text-sm text-gray-900 font-medium align-top">
                                  <div>{item.nome || '-'}</div>
                                  {item.classificacao && (
                                    <div className="text-xs text-gray-400 font-normal">{item.classificacao}</div>
                                  )}
                                  {diag.status !== 'ok' && (
                                    <div className="text-[11px] text-gray-500 font-normal mt-0.5">{diag.motivo}</div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-sm text-gray-700 font-semibold align-top whitespace-nowrap">
                                  <div>
                                    {diag.tipoEvento === 'entrada' ? '+' : diag.tipoEvento === 'saida' ? '-' : ''}
                                    {item.quantidade ?? '-'}{unidadeLabel ? ` ${unidadeLabel}` : ''}
                                  </div>
                                  {item.quantidadeAnterior !== undefined && item.quantidadeAtual !== undefined && (
                                    <div className="text-[11px] text-gray-400 font-normal">
                                      {item.quantidadeAnterior} → {item.quantidadeAtual}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-sm align-top whitespace-nowrap">
                                  <div className="font-semibold text-gray-900">
                                    {diag.produtoAtual
                                      ? `${diag.saldoAtual}${unidadeLabel ? ` ${unidadeLabel}` : ''}`
                                      : 'Não localizado'}
                                  </div>
                                  <span
                                    title={diag.motivo}
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border mt-1 ${badgeStatus.cls}`}
                                  >
                                    {badgeStatus.label}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-xs text-gray-600 align-top whitespace-nowrap">
                                  <div>{item.lote ? `L: ${item.lote}` : '-'}</div>
                                  <div className="text-gray-400">{item.validade || ''}</div>
                                </td>
                                <td className="px-4 py-3 text-sm text-right align-top">
                                  <div className="flex flex-col items-end gap-1.5">
                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                      {canManageStock && diag.acaoSugerida && !diag.jaReconciliado && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void executarReconciliacaoHistorico(
                                              historicoSelecionado,
                                              diag,
                                              diag.acaoSugerida!.operacao,
                                              diag.acaoSugerida!.quantidade,
                                            )
                                          }
                                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50 ${diag.acaoSugerida.operacao === 'entrada'
                                            ? 'bg-emerald-600 hover:bg-emerald-700'
                                            : 'bg-amber-600 hover:bg-amber-700'
                                            }`}
                                          title={diag.motivo}
                                        >
                                          {isBusy ? 'Aplicando...' : diag.acaoSugerida.label}
                                        </button>
                                      )}
                                      {canManageStock && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => {
                                            if (isEditandoSaldo) {
                                              setAjusteManualItemKey(null);
                                              setAjusteManualValor('');
                                            } else {
                                              setAjusteManualItemKey(diag.itemKey);
                                              setAjusteManualValor(
                                                String(
                                                  diag.tipoEvento === 'entrada' && diag.saldoAtual < diag.quantidadeEvento
                                                    ? diag.quantidadeEvento
                                                    : item.quantidadeAtual !== undefined
                                                      ? item.quantidadeAtual
                                                      : diag.saldoAtual,
                                                ),
                                              );
                                            }
                                          }}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                                        >
                                          Ajustar saldo
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => abrirItemIndividualNoEstoque(item)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#2563EB] text-xs font-semibold transition cursor-pointer"
                                        title="Localizar e abrir este item no estoque"
                                      >
                                        Ver no estoque
                                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                        </svg>
                                      </button>
                                    </div>

                                    {isEditandoSaldo && (
                                      <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1.5 mt-1">
                                        <input
                                          type="number"
                                          min={0}
                                          step="any"
                                          aria-label={`Novo saldo para ${item.nome || item.codigo}`}
                                          value={ajusteManualValor}
                                          onChange={(e) => setAjusteManualValor(e.target.value)}
                                          className="w-20 px-2 py-1 text-xs border border-slate-300 rounded bg-white text-gray-900 font-semibold"
                                        />
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void executarReconciliacaoHistorico(
                                              historicoSelecionado,
                                              diag,
                                              'ajuste',
                                              Number(ajusteManualValor),
                                            )
                                          }
                                          className="px-2.5 py-1 rounded bg-[#4169E1] hover:bg-[#3558C8] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                        >
                                          Salvar
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setAjusteManualItemKey(null);
                                            setAjusteManualValor('');
                                          }}
                                          className="px-2 py-1 rounded text-gray-500 hover:bg-gray-200 text-xs cursor-pointer"
                                        >
                                          Cancelar
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="px-6 py-4 border-t border-[#E5E8F0] shrink-0 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => abrirNoEstoqueComReferencia(historicoSelecionado)}
                className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Abrir referência no estoque
              </button>
              <button
                type="button"
                onClick={() => {
                  setHistoricoSelecionado(null);
                  setReconciliacaoFeedback(null);
                  setAjusteManualItemKey(null);
                }}
                className="py-2.5 px-5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {resumoCadastro && (
        <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl shadow-xl flex flex-col" style={{ maxHeight: '90vh' }}>
            <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-gray-900 text-lg font-semibold">Cadastro concluído</h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {resumoCadastro.total} item(ns) processado(s) • {resumoCadastro.novos} novo(s) • {resumoCadastro.somados} somado(s)
                </p>
              </div>
              <button
                onClick={() => setResumoCadastro(null)}
                className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-[#F5F7FB] rounded-lg px-4 py-3">
                  <p className="text-xs text-gray-400">Fornecedor</p>
                  <p className="text-sm font-semibold text-gray-900">{resumoCadastro.fornecedor || '-'}</p>
                </div>
                <div className="bg-[#F5F7FB] rounded-lg px-4 py-3">
                  <p className="text-xs text-gray-400">Resumo</p>
                  <p className="text-sm font-semibold text-gray-900">
                    +{resumoCadastro.novos} | Σ{resumoCadastro.somados}
                  </p>
                </div>
                <div className="bg-[#F5F7FB] rounded-lg px-4 py-3 md:col-span-2">
                  <p className="text-xs text-gray-400">Total consolidado dos itens</p>
                  <p className="text-sm font-semibold text-[#7C3AED]">
                    {Number.isInteger(resumoCadastro.totalItensConsolidado)
                      ? String(resumoCadastro.totalItensConsolidado)
                      : resumoCadastro.totalItensConsolidado.toFixed(2).replace('.', ',')}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">{resumoCadastro.totalItensOrigem}</p>
                </div>
              </div>

              <div className="border border-[#E5E8F0] rounded-lg overflow-hidden">
                <div className="bg-[#F5F7FB] px-4 py-2 text-xs font-medium text-gray-500 uppercase">Itens cadastrados</div>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-white sticky top-0">
                      <tr className="text-xs text-gray-500 uppercase">
                        <th className="px-4 py-2 text-left font-medium">Produto</th>
                        <th className="px-4 py-2 text-left font-medium">Classif.</th>
                        <th className="px-4 py-2 text-right font-medium">Qtd</th>
                        <th className="px-4 py-2 text-left font-medium">Lote</th>
                        <th className="px-4 py-2 text-left font-medium">Validade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F3F9]">
                      {resumoCadastro.itens.map((it, i) => (
                        <tr key={`${it.codigo}-${it.lote}-${it.validade}-${i}`} className="hover:bg-[#F8F9FC]">
                          <td className="px-4 py-2">
                            <p className="text-gray-900">{it.nome}</p>
                            <p className="text-xs text-gray-400 font-mono">{it.codigo}</p>
                          </td>
                          <td className="px-4 py-2 text-xs text-gray-600">{it.classificacao || '-'}</td>
                          <td className="px-4 py-2 text-right font-semibold text-gray-900">
                            {it.quantidade} <span className="text-xs text-gray-400 font-normal">{it.unidade}</span>
                          </td>
                          <td className="px-4 py-2 text-xs text-gray-600">{it.lote || '-'}</td>
                          <td className="px-4 py-2 text-xs text-gray-600">{it.validade || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-1 gap-3 border-t border-[#E5E8F0] px-6 py-4 md:grid-cols-2">
              <button
                onClick={() => setResumoCadastro(null)}
                className="w-full rounded-lg border border-[#D7DCEC] bg-white py-2.5 text-sm font-medium text-gray-700 transition hover:bg-[#F8FAFC]"
              >
                Fechar resumo
              </button>
              <button
                onClick={() => setResumoCadastro(null)}
                className="w-full rounded-lg bg-[#4169E1] py-2.5 text-sm font-medium text-white transition hover:bg-[#3558C8]"
              >
                Continuar na inspeção
              </button>
            </div>
          </div>
        </div>
      )}

      {resumoImportacao && (
        <div className="fixed inset-0 bg-[#0000004D] backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-6 py-5 border-b border-[#E5E8F0] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-gray-900 text-lg font-semibold">NF-e importada com sucesso</h2>
                {resumoImportacao.fornecedor && (
                  <p className="text-xs text-gray-400 mt-0.5">{resumoImportacao.fornecedor}</p>
                )}
              </div>
              <button
                onClick={() => setResumoImportacao(null)}
                className="w-8 h-8 rounded-lg bg-[#F5F7FB] border border-[#E5E8F0] flex items-center justify-center text-gray-400 hover:text-gray-600 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-6 space-y-3 overflow-y-auto flex-1">
              <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-green-100 flex items-center justify-center text-green-700 shrink-0">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-green-800">Produtos adicionados à lista de entrada</p>
                    <p className="text-xs text-green-800 mt-0.5">
                      {resumoImportacao.adicionados} adicionados
                      {resumoImportacao.mesclados > 0 ? ` • ${resumoImportacao.mesclados} mesclados (mesmas informações)` : ''}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#E5E8F0]">
              <button
                onClick={() => setResumoImportacao(null)}
                className="w-full py-2.5 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-lg text-sm font-medium transition"
              >
                Ok
              </button>
            </div>
          </div>
        </div>
      )}

      <EstoqueGrupoDialog
        open={modalNovoGrupoAberto}
        onOpenChange={(open) => {
          if (open) {
            setErroNovoGrupo(null);
            setModalNovoGrupoAberto(true);
            return;
          }
          fecharCriacaoGrupo();
        }}
        draft={novoGrupoDraft}
        onDraftChange={setNovoGrupoDraft}
        classificacoes={classificacoesDisponiveis}
        canManageStock={canManageStock}
        onConfirm={salvarNovoGrupoRapido}
        error={erroNovoGrupo}
      />
      <EstoqueClassificacaoDialog
        open={modalNovaClassificacaoAberto}
        onOpenChange={(open) => {
          if (open) {
            setErroNovaClassificacao(null);
            setModalNovaClassificacaoAberto(true);
            return;
          }
          fecharCriacaoClassificacao();
        }}
        value={novaClassificacao}
        onValueChange={setNovaClassificacao}
        canManageStock={canManageStock}
        onConfirm={salvarNovaClassificacaoRapida}
        error={erroNovaClassificacao}
      />

      {/* Modal de Carregamento ao Processar Entrada */}
      {processandoEntrada && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-[120] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl p-8 flex flex-col items-center text-center border border-[#E5E8F0] space-y-5 animate-in zoom-in-95 duration-200">
            <div className="relative">
              <div className="w-20 h-20 rounded-full border-4 border-[#EEF2FF] border-t-[#2563EB] animate-spin flex items-center justify-center" />
              <div className="absolute inset-0 flex items-center justify-center text-[#2563EB]">
                <svg className="w-8 h-8 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </div>
            </div>
            <div>
              <h3 className="text-xl font-bold text-gray-900 tracking-tight">Processando Entrada no Estoque</h3>
              <p className="text-sm text-gray-600 mt-2 font-medium">{statusProcessamentoEntrada || 'Salvando produtos e atualizando saldos...'}</p>
            </div>
            <div className="w-full bg-[#F1F5F9] h-2.5 rounded-full overflow-hidden">
              <div className="bg-gradient-to-r from-[#2563EB] to-[#7C3AED] h-full rounded-full animate-pulse w-full" />
            </div>
            <p className="text-xs text-gray-400">Por favor, aguarde alguns instantes enquanto os dados são sincronizados.</p>
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Entrada Concluída */}
      {modalConfirmacaoEntrada && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalConfirmacaoEntrada(null);
          }}
          className="fixed inset-0 bg-black/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[92vh] border border-[#E5E8F0] overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header com Sucesso */}
            <div className="px-6 pt-6 pb-4 border-b border-[#F1F5F9] flex items-start justify-between bg-gradient-to-b from-[#F0FDF4] to-white shrink-0">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 shadow-sm">
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200 mb-1">
                    ✓ Entrada Concluída
                  </span>
                  <h2 className="text-xl font-bold text-gray-900">Entrada Registrada no Estoque!</h2>
                  <p className="text-xs text-gray-500">Os produtos e lotes foram adicionados com sucesso ao estoque central.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConfirmacaoEntrada(null)}
                className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-600 transition"
                title="Fechar"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Conteúdo com Resumo */}
            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {modalConfirmacaoEntrada.mensagemPendencia && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-3">
                  <svg className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <div className="flex-1">
                    <p className="font-semibold text-sm text-amber-950">Aviso sobre o pedido de recebimento</p>
                    <p className="mt-0.5">{modalConfirmacaoEntrada.mensagemPendencia}</p>
                  </div>
                </div>
              )}

              {/* Grade de KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5 text-center">
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Produtos</p>
                  <p className="text-lg font-bold text-gray-900 mt-1">{modalConfirmacaoEntrada.totalProdutos}</p>
                  <p className="text-[10px] text-gray-400">itens processados</p>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5 text-center">
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Total Geral</p>
                  <p className="text-lg font-bold text-[#7C3AED] mt-1">
                    {Number.isInteger(modalConfirmacaoEntrada.totalItensConsolidado)
                      ? String(modalConfirmacaoEntrada.totalItensConsolidado)
                      : modalConfirmacaoEntrada.totalItensConsolidado.toFixed(2).replace('.', ',')}
                  </p>
                  <p className="text-[10px] text-gray-400">unidades totais</p>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5 text-center">
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Novos / Somados</p>
                  <p className="text-lg font-bold text-emerald-600 mt-1">
                    +{modalConfirmacaoEntrada.novos} <span className="text-xs text-gray-400 font-normal">/</span> +{modalConfirmacaoEntrada.somados}
                  </p>
                  <p className="text-[10px] text-gray-400">cadastros / saldos</p>
                </div>
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5 text-center">
                  <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Valor Total</p>
                  <p className="text-lg font-bold text-gray-900 mt-1 tabular-nums text-sm sm:text-base">
                    {modalConfirmacaoEntrada.valorTotal > 0
                      ? modalConfirmacaoEntrada.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                      : '—'}
                  </p>
                  <p className="text-[10px] text-gray-400 truncate">{modalConfirmacaoEntrada.fornecedor || 'Entrada'}</p>
                </div>
              </div>

              {/* Lista dos Itens da Entrada */}
              {modalConfirmacaoEntrada.itens && modalConfirmacaoEntrada.itens.length > 0 && (
                <div className="border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
                  <div className="bg-[#F8FAFC] px-4 py-2.5 border-b border-[#E2E8F0] flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                      Itens incluídos nesta entrada ({modalConfirmacaoEntrada.itens.length})
                    </span>
                    <span className="text-[11px] text-gray-400">Lote e Validade confirmados</span>
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-gray-100">
                    {modalConfirmacaoEntrada.itens.map((it, idx) => (
                      <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#F8FAFC] transition">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-gray-900 truncate">{it.nome}</p>
                          <div className="flex items-center gap-2 text-gray-400 text-[11px] mt-0.5">
                            {it.codigo && <span className="font-mono bg-gray-100 px-1 rounded">{it.codigo}</span>}
                            {it.classificacao && <span className="text-blue-600 font-medium">{it.classificacao}</span>}
                            {it.lote && <span>Lote: <strong className="text-gray-600">{it.lote}</strong></span>}
                            {it.validade && <span>Val: <strong className="text-gray-600">{it.validade}</strong></span>}
                          </div>
                        </div>
                        <div className="text-right shrink-0 flex items-center gap-3">
                          {it.quantidadeAtual !== undefined && (
                            <span className="text-xs text-gray-500">
                              {it.quantidadeAnterior ?? 0} ➔ <strong className="text-emerald-700">{it.quantidadeAtual}</strong> {it.unidade}
                            </span>
                          )}
                          <span className="font-bold text-emerald-700 text-sm">
                            +{it.quantidade} <span className="text-gray-400 text-[11px] font-normal">{it.unidade}</span>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer com botões de ação */}
            <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E5E8F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Quantidades reafirmadas no estoque</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalConfirmacaoEntrada(null);
                    window.print();
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                  </svg>
                  Imprimir comprovante
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalConfirmacaoEntrada(null);
                    trocarAba('estoque');
                    setSearch('');
                  }}
                  className="px-6 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-sm transition inline-flex items-center gap-2 cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  Concluir e Ver Estoque
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Carregamento ao Processar Saída */}
      {processandoSaida && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-[120] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl p-8 flex flex-col items-center text-center border border-[#E5E8F0] space-y-5 animate-in zoom-in-95 duration-200">
            <div className="relative">
              <div className="w-20 h-20 rounded-full border-4 border-[#FEE2E2] border-t-[#DC2626] animate-spin flex items-center justify-center" />
              <div className="absolute inset-0 flex items-center justify-center text-[#DC2626]">
                <svg className="w-8 h-8 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </div>
            </div>
            <div>
              <h3 className="text-xl font-bold text-gray-900 tracking-tight">Processando Saída de Estoque</h3>
              <p className="text-sm text-gray-600 mt-2 font-medium">{statusProcessamentoSaida || 'Atualizando saldo e registrando movimentação...'}</p>
            </div>
            <div className="w-full bg-[#F1F5F9] h-2.5 rounded-full overflow-hidden">
              <div className="bg-gradient-to-r from-[#DC2626] to-[#F59E0B] h-full rounded-full animate-pulse w-full" />
            </div>
            <p className="text-xs text-gray-400">Por favor, aguarde alguns instantes enquanto a baixa é concluída.</p>
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Saída Concluída */}
      {modalConfirmacaoSaida && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalConfirmacaoSaida(null);
          }}
          className="fixed inset-0 bg-black/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-3xl w-full max-w-xl shadow-2xl flex flex-col max-h-[92vh] border border-[#E5E8F0] overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header com Sucesso da Saída */}
            <div className="px-6 pt-6 pb-4 border-b border-[#F1F5F9] flex items-start justify-between bg-gradient-to-b from-[#FFF5F5] to-white shrink-0">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-red-100 border border-red-200 text-[#DC2626] flex items-center justify-center shrink-0 shadow-sm">
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                  </svg>
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-100 text-red-800 border border-red-200 mb-1">
                    ✓ Saída Confirmada
                  </span>
                  <h2 className="text-xl font-bold text-gray-900">Saída Registrada com Sucesso!</h2>
                  <p className="text-xs text-gray-500">A baixa no estoque central foi processada e salva no histórico.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConfirmacaoSaida(null)}
                className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-600 transition"
                title="Fechar"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Corpo com Detalhes da Baixa */}
            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {modalConfirmacaoSaida.itens && modalConfirmacaoSaida.itens.length > 1 ? (
                /* Exibição consolidada para múltiplos produtos */
                <div className="space-y-4">
                  {/* Grade de KPIs Resumo */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5 text-center">
                      <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Produtos Baixados</p>
                      <p className="text-xl font-bold text-gray-900 mt-1">{modalConfirmacaoSaida.itens.length}</p>
                      <p className="text-[10px] text-gray-400">itens processados</p>
                    </div>
                    <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5 text-center">
                      <p className="text-[11px] font-medium text-red-600 uppercase tracking-wider">Total Baixado</p>
                      <p className="text-xl font-bold text-red-700 mt-1">-{modalConfirmacaoSaida.quantidadeBaixada}</p>
                      <p className="text-[10px] text-red-500">unidades totais</p>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 text-center col-span-2 sm:col-span-1">
                      <p className="text-[11px] font-medium text-blue-700 uppercase tracking-wider">Destino</p>
                      <p className="text-sm font-bold text-blue-900 mt-1 truncate">
                        {modalConfirmacaoSaida.unidadeDestinoNome || 'Matriz'}
                      </p>
                      <p className="text-[10px] text-blue-600 truncate">{modalConfirmacaoSaida.motivoRotulo}</p>
                    </div>
                  </div>

                  {/* Tabela de Itens Baixados */}
                  <div className="border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-2xs">
                    <div className="bg-[#F8FAFC] px-4 py-2.5 border-b border-[#E2E8F0] flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                        Itens Baixados nesta operação ({modalConfirmacaoSaida.itens.length})
                      </span>
                      <span className="text-[11px] text-gray-400">Saldos atualizados</span>
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-gray-100 bg-white">
                      {modalConfirmacaoSaida.itens.map((it, idx) => (
                        <div key={idx} className="p-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F8FAFC] transition">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-gray-900 truncate">{it.nome}</p>
                            <div className="flex items-center gap-2 text-gray-500 text-[11px] mt-0.5 flex-wrap">
                              {it.codigo && <span className="font-mono bg-gray-100 px-1 rounded">{it.codigo}</span>}
                              {it.lote && <span>Lote: <strong>{it.lote}</strong></span>}
                              {it.validade && <span>Val: <strong>{it.validade}</strong></span>}
                            </div>
                          </div>
                          <div className="text-right shrink-0 flex items-center gap-3">
                            <span className="text-xs text-gray-500">
                              {it.quantidadeAnterior} ➔ <strong className="text-emerald-700">{it.quantidadeAtual}</strong> {it.unidade}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">
                              -{it.quantidade}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Exibição tradicional para 1 produto */
                <>
                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1">Produto Baixado</p>
                    <p className="text-base font-bold text-gray-900">{modalConfirmacaoSaida.produto.nome}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-gray-500">
                      {modalConfirmacaoSaida.produto.codigo && (
                        <span className="bg-white px-2 py-0.5 rounded-md border border-[#E2E8F0] font-mono font-medium">
                          Cód: {modalConfirmacaoSaida.produto.codigo}
                        </span>
                      )}
                      {modalConfirmacaoSaida.produto.classificacao && (
                        <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md border border-blue-100 font-medium">
                          {modalConfirmacaoSaida.produto.classificacao}
                        </span>
                      )}
                      {modalConfirmacaoSaida.produto.lote && (
                        <span className="bg-white px-2 py-0.5 rounded-md border border-[#E2E8F0]">
                          Lote: <strong>{modalConfirmacaoSaida.produto.lote}</strong>
                        </span>
                      )}
                      {modalConfirmacaoSaida.produto.validade && (
                        <span className="bg-white px-2 py-0.5 rounded-md border border-[#E2E8F0]">
                          Val: <strong>{modalConfirmacaoSaida.produto.validade}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Grade de Saldos Antes e Depois */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5 text-center">
                      <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Saldo Anterior</p>
                      <p className="text-lg font-bold text-gray-800 mt-1">{modalConfirmacaoSaida.quantidadeAnterior}</p>
                      <p className="text-[10px] text-gray-400">{modalConfirmacaoSaida.produto.unidade}</p>
                    </div>
                    <div className="bg-red-50 border border-red-200 rounded-2xl p-3.5 text-center">
                      <p className="text-[11px] font-medium text-red-600 uppercase tracking-wider">Quantidade Baixada</p>
                      <p className="text-lg font-bold text-red-700 mt-1">-{modalConfirmacaoSaida.quantidadeBaixada}</p>
                      <p className="text-[10px] text-red-500">{modalConfirmacaoSaida.produto.unidade}</p>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-center">
                      <p className="text-[11px] font-medium text-emerald-600 uppercase tracking-wider">Novo Saldo</p>
                      <p className="text-lg font-bold text-emerald-700 mt-1">{modalConfirmacaoSaida.quantidadeAtual}</p>
                      <p className="text-[10px] text-emerald-600">{modalConfirmacaoSaida.produto.unidade}</p>
                    </div>
                  </div>
                </>
              )}

              {/* Motivo e Observações */}
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500 font-medium">Motivo do Registro:</span>
                  <span className="font-bold text-gray-900 bg-white px-2.5 py-1 rounded-lg border border-[#E2E8F0]">
                    {modalConfirmacaoSaida.motivoRotulo}
                  </span>
                </div>
                {modalConfirmacaoSaida.observacao && (
                  <div className="pt-2 border-t border-[#E2E8F0]">
                    <span className="text-gray-500 font-medium block mb-0.5">Observação / Justificativa:</span>
                    <p className="text-gray-800 font-medium bg-white p-2.5 rounded-lg border border-[#E2E8F0]">
                      {modalConfirmacaoSaida.observacao}
                    </p>
                  </div>
                )}
                <div className="pt-1 flex items-center justify-between text-[11px] text-gray-400">
                  <span>Data e hora da baixa:</span>
                  <span className="font-mono">{modalConfirmacaoSaida.dataHora}</span>
                </div>
              </div>
            </div>

            {/* Footer com botões */}
            <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E5E8F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Quantidades baixadas e reafirmadas no estoque</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalConfirmacaoSaida(null);
                    window.print();
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                  </svg>
                  Imprimir comprovante
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalConfirmacaoSaida(null);
                    trocarAba('estoque');
                    setSearch('');
                  }}
                  className="px-6 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold shadow-sm transition inline-flex items-center gap-2 cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  Concluir e Ver Estoque
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
