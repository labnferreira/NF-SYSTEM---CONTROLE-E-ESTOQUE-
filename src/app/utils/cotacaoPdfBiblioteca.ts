import {
  COTACAO_PDF_BIBLIOTECA_STATUS_LABEL,
  COTACAO_PDF_BIBLIOTECA_STORAGE_KEY,
  defaultCotacaoPdfConfig,
  normalizarNomeSubgrupo,
  type CotacaoFinalStatus,
  type CotacaoPdfBibliotecaStatus,
  type CotacaoPdfBibliotecaItem,
  type CotacaoPdfConfig,
  type CotacaoPdfBibliotecaVinculoFinal,
  type CotacaoSubgrupo,
} from '../types/cotacao';
import {
  carregarCotacaoBibliotecaRemota,
  mesclarCotacaoBibliotecaItens,
  salvarCotacaoBibliotecaRemota,
} from './cotacaoBibliotecaApi';
import { normalizarNumeroCotacao } from './cotacaoNumero';
import { reservarNumerosCotacao as reservarNumerosCotacaoApi } from './cotacaoPdfNumeracaoApi';
import { getSession } from './session';

export const COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT = 'cotacao-pdf-biblioteca-updated';

const getBibliotecaStorageKey = () => {
  const session = getSession();
  const scope = String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
  return `${COTACAO_PDF_BIBLIOTECA_STORAGE_KEY}:${scope}`;
};

const notificarAtualizacaoCotacaoPdfBiblioteca = () => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT));
};

export const buildDefaultCotacaoPdfConfig = (): CotacaoPdfConfig => {
  const session = getSession();
  return {
    ...defaultCotacaoPdfConfig,
    rodapeEsquerdo: String(session?.matrizNome || defaultCotacaoPdfConfig.rodapeEsquerdo),
    rodapeDireito: String(session?.matrizCodigo || defaultCotacaoPdfConfig.rodapeDireito),
  };
};

const normalizarStatus = (status: unknown): CotacaoPdfBibliotecaStatus => {
  if (status === 'pedido_recebido') return 'pedido_recebido';
  if (status === 'pedido_realizado') return 'pedido_realizado';
  if (status === 'retorno_recebido') return 'retorno_recebido';
  return 'pendente';
};

const normalizarStatusFinal = (status: unknown): CotacaoFinalStatus => (status === 'finalizada' ? 'finalizada' : 'finalizada');

const normalizarVinculoFinal = (value: any): CotacaoPdfBibliotecaVinculoFinal | null => {
  if (!value || typeof value !== 'object') return null;
  return {
    finalPdfId: String(value?.finalPdfId || value?.id || ''),
    nome: String(value?.nome || ''),
    pdfNomeArquivo: String(value?.pdfNomeArquivo || ''),
    pdfDataUrl: String(value?.pdfDataUrl || ''),
    createdAt: String(value?.createdAt || ''),
    valorTotal: String(value?.valorTotal || ''),
    status: normalizarStatusFinal(value?.status),
  };
};

export const normalizarBibliotecaItem = (item: CotacaoPdfBibliotecaItem): CotacaoPdfBibliotecaItem => ({
  ...item,
  createdByName: String((item as any)?.createdByName || ''),
  config: {
    ...item.config,
    numeroCotacao: normalizarNumeroCotacao(item?.config?.numeroCotacao),
  },
  status: normalizarStatus(item.status),
  pedidoRealizadoEm: (item as any)?.pedidoRealizadoEm ? String((item as any).pedidoRealizadoEm) : undefined,
  pedidoRealizadoPor: (item as any)?.pedidoRealizadoPor ? String((item as any).pedidoRealizadoPor) : undefined,
  cotacaoFinalVinculada: normalizarVinculoFinal((item as any).cotacaoFinalVinculada),
});

export const listarCotacaoPdfBiblioteca = (): CotacaoPdfBibliotecaItem[] => {
  try {
    const raw = localStorage.getItem(getBibliotecaStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((item) => normalizarBibliotecaItem(item)) : [];
  } catch {
    return [];
  }
};

/**
 * Indica se a cotação ainda está pendente na tela de Pré-visualização
 * (sem pedido realizado, recebido ou cotação final vinculada).
 */
export const isCotacaoEmPreVisualizacao = (item: CotacaoPdfBibliotecaItem): boolean =>
  !item.cotacaoFinalVinculada && (item.status || 'pendente') === 'pendente';

/**
 * Lista apenas as cotações atualmente pendentes na tela de Pré-visualização.
 */
export const listarCotacoesEmPreVisualizacao = (): CotacaoPdfBibliotecaItem[] =>
  listarCotacaoPdfBiblioteca().filter(isCotacaoEmPreVisualizacao);

export const salvarCotacaoPdfBiblioteca = (
  items: CotacaoPdfBibliotecaItem[],
  options?: { syncRemoto?: boolean },
) => {
  localStorage.setItem(getBibliotecaStorageKey(), JSON.stringify(items));
  notificarAtualizacaoCotacaoPdfBiblioteca();
  if (options?.syncRemoto !== false) {
    void salvarCotacaoBibliotecaRemota(items).catch(() => {});
  }
};

/**
 * Sincroniza as cotações da pré-visualização com a nuvem (Supabase),
 * permitindo que cotações criadas por qualquer usuário ou computador apareçam para todos.
 */
export const sincronizarCotacaoPdfBibliotecaApi = async (): Promise<CotacaoPdfBibliotecaItem[]> => {
  try {
    const remotos = await carregarCotacaoBibliotecaRemota();
    const locais = listarCotacaoPdfBiblioteca();

    if (remotos.length > 0) {
      const mesclados = mesclarCotacaoBibliotecaItens(locais, remotos);
      localStorage.setItem(getBibliotecaStorageKey(), JSON.stringify(mesclados));
      notificarAtualizacaoCotacaoPdfBiblioteca();

      const temItensNaoSalvosNaCloud = locais.some(
        (local) => !remotos.some((remoto) => remoto.id === local.id),
      );
      if (temItensNaoSalvosNaCloud) {
        void salvarCotacaoBibliotecaRemota(mesclados).catch(() => {});
      }

      return mesclados;
    }

    if (locais.length > 0) {
      void salvarCotacaoBibliotecaRemota(locais).catch(() => {});
      return locais;
    }

    return [];
  } catch (error) {
    console.warn('Falha ao sincronizar cotações da biblioteca:', error);
    return listarCotacaoPdfBiblioteca();
  }
};

export const cadastrarCotacaoPdfBiblioteca = async (
  subgrupos: CotacaoSubgrupo[],
  options?: {
    reservarNumeros?: (quantidade: number) => Promise<string[]>;
  },
) => {
  const atuais = listarCotacaoPdfBiblioteca();
  const now = new Date().toISOString();
  const session = getSession();
  const createdByName = String(session?.nome || session?.email || '').trim();
  const novos: CotacaoPdfBibliotecaItem[] = [];
  const atualizadosPorSubgrupo = new Set<string>();
  const novosSubgrupos = subgrupos.filter(
    (subgrupo) => !atuais.some((item) => String(item.subgrupo.id || '').trim() === String(subgrupo.id || '').trim()),
  );
  const reservarNumeros = options?.reservarNumeros || reservarNumerosCotacaoApi;
  const numerosReservados =
    novosSubgrupos.length > 0 ? await reservarNumeros(novosSubgrupos.length) : [];
  let numeroIndex = 0;

  const next = atuais.map((item) => {
    const subgrupoCorrespondente = subgrupos.find((subgrupo) => subgrupo.id === item.subgrupo.id);
    if (!subgrupoCorrespondente) return item;

    atualizadosPorSubgrupo.add(subgrupoCorrespondente.id);
    const atualizado = {
      ...item,
      nome: normalizarNomeSubgrupo(subgrupoCorrespondente.nome),
      subgrupo: subgrupoCorrespondente,
      config: {
        ...item.config,
        numeroCotacao: normalizarNumeroCotacao(item.config?.numeroCotacao),
      },
      updatedAt: now,
    };
    novos.push(atualizado);
    return atualizado;
  });

  for (const subgrupo of subgrupos) {
    if (atualizadosPorSubgrupo.has(subgrupo.id)) continue;

    const novoItem: CotacaoPdfBibliotecaItem = {
      id: crypto.randomUUID(),
      nome: normalizarNomeSubgrupo(subgrupo.nome),
      subgrupo,
      config: {
        ...buildDefaultCotacaoPdfConfig(),
        numeroCotacao: normalizarNumeroCotacao(numerosReservados[numeroIndex]),
      },
      createdByName,
      status: 'pendente',
      createdAt: now,
      updatedAt: now,
    };
    numeroIndex += 1;
    novos.push(novoItem);
    next.unshift(novoItem);
  }

  salvarCotacaoPdfBiblioteca(next);
  return novos;
};

export const obterCotacaoPdfBibliotecaPorId = (id: string) =>
  listarCotacaoPdfBiblioteca().find((item) => item.id === id) || null;

export const obterCotacaoPdfBibliotecaPorIdAsync = async (id: string) => {
  const local = obterCotacaoPdfBibliotecaPorId(id);
  if (local) return local;
  const remotos = await sincronizarCotacaoPdfBibliotecaApi();
  return remotos.find((item) => item.id === id) || null;
};

export const removerCotacaoPdfBiblioteca = (id: string) => {
  const atuais = listarCotacaoPdfBiblioteca();
  const next = atuais.filter((item) => item.id !== id);
  salvarCotacaoPdfBiblioteca(next);
  return next;
};

export const atualizarCotacaoPdfBiblioteca = (id: string, updater: (item: CotacaoPdfBibliotecaItem) => CotacaoPdfBibliotecaItem) => {
  const atuais = listarCotacaoPdfBiblioteca();
  const next = atuais.map((item) =>
    item.id === id
      ? {
          ...normalizarBibliotecaItem(updater(item)),
          updatedAt: new Date().toISOString(),
        }
      : item,
  );
  salvarCotacaoPdfBiblioteca(next);
  return next.find((item) => item.id === id) || null;
};

export const vincularCotacaoFinalNaBiblioteca = (
  id: string,
  vinculo: CotacaoPdfBibliotecaVinculoFinal,
) =>
  atualizarCotacaoPdfBiblioteca(id, (item) => ({
    ...item,
    status: 'retorno_recebido',
    cotacaoFinalVinculada: {
      ...vinculo,
      status: normalizarStatusFinal(vinculo.status),
    },
  }));

export const limparVinculosCotacaoFinalBiblioteca = () => {
  const atuais = listarCotacaoPdfBiblioteca();
  const next = atuais.map((item) =>
    normalizarBibliotecaItem({
      ...item,
      status: 'pendente',
      cotacaoFinalVinculada: null,
    }),
  );
  salvarCotacaoPdfBiblioteca(next);
  return next;
};

export const confirmarPedidoRealizadoBiblioteca = (
  id: string,
  opcoes?: { desfazer?: boolean },
) => {
  const session = getSession();
  const userName = String(session?.nome || session?.email || '').trim();
  const now = new Date().toISOString();

  return atualizarCotacaoPdfBiblioteca(id, (item) => ({
    ...item,
    status: opcoes?.desfazer ? 'pendente' : 'pedido_realizado',
    pedidoRealizadoEm: opcoes?.desfazer ? undefined : now,
    pedidoRealizadoPor: opcoes?.desfazer ? undefined : userName,
  }));
};

export const marcarPedidoRecebidoBiblioteca = (
  id: string,
  opcoes?: { desfazer?: boolean },
) => {
  const session = getSession();
  const userName = String(session?.nome || session?.email || '').trim();
  const now = new Date().toISOString();

  return atualizarCotacaoPdfBiblioteca(id, (item) => ({
    ...item,
    status: opcoes?.desfazer ? 'pedido_realizado' : 'pedido_recebido',
    pedidoRecebidoEm: opcoes?.desfazer ? undefined : now,
    pedidoRecebidoPor: opcoes?.desfazer ? undefined : userName,
  }));
};

export const atualizarStatusCotacaoPdfBiblioteca = (
  id: string,
  novoStatus: CotacaoPdfBibliotecaStatus,
) => {
  const session = getSession();
  const userName = String(session?.nome || session?.email || '').trim();
  const now = new Date().toISOString();

  return atualizarCotacaoPdfBiblioteca(id, (item) => {
    const atualizacoes: Partial<CotacaoPdfBibliotecaItem> = {
      status: novoStatus,
    };
    if (novoStatus === 'pedido_realizado' && !item.pedidoRealizadoEm) {
      atualizacoes.pedidoRealizadoEm = now;
      atualizacoes.pedidoRealizadoPor = userName;
    }
    if (novoStatus === 'pedido_recebido' && !item.pedidoRecebidoEm) {
      atualizacoes.pedidoRecebidoEm = now;
      atualizacoes.pedidoRecebidoPor = userName;
    }
    return {
      ...item,
      ...atualizacoes,
    };
  });
};

export type ConfirmarPedidoItensResultado = {
  cotacaoAtualizada: CotacaoPdfBibliotecaItem | null;
  novaCotacaoCriada: CotacaoPdfBibliotecaItem | null;
  totalItensPedidos: number;
  totalItensPendentes: number;
};

export type ConfirmarPedidoItensOpcoes = {
  nomeNovaCotacao?: string;
  justificativasPorItem?: Record<string, string>;
};

export const confirmarPedidoComDivisaoDeItensBiblioteca = async (
  pdfId: string,
  itemIdsConfirmados: string[],
  opcoes?: ConfirmarPedidoItensOpcoes,
): Promise<ConfirmarPedidoItensResultado> => {
  const atuais = listarCotacaoPdfBiblioteca();
  const index = atuais.findIndex((item) => item.id === pdfId);
  if (index === -1) {
    return {
      cotacaoAtualizada: null,
      novaCotacaoCriada: null,
      totalItensPedidos: 0,
      totalItensPendentes: 0,
    };
  }

  const cotaAtual = atuais[index];
  const todosOsGrupos = cotaAtual.subgrupo?.grupos || [];
  const setConfirmados = new Set(itemIdsConfirmados);

  const itensPedidos = todosOsGrupos.filter((g) => setConfirmados.has(g.id));
  const itensNaoPedidos = todosOsGrupos
    .filter((g) => !setConfirmados.has(g.id))
    .map((g) => {
      const just = String(opcoes?.justificativasPorItem?.[g.id] || '').trim();
      return {
        ...g,
        justificativaNaoCotado: just || g.justificativaNaoCotado || undefined,
      };
    });

  const session = getSession();
  const userName = String(session?.nome || session?.email || '').trim();
  const now = new Date().toISOString();

  const linhasJustificativas = itensNaoPedidos
    .filter((g) => Boolean(g.justificativaNaoCotado))
    .map((g) => `• ${g.nome}: ${g.justificativaNaoCotado}`);

  const prefixoObs = linhasJustificativas.length > 0
    ? `Motivo da pendência:\n${linhasJustificativas.join('\n')}`
    : '';

  const obsFinal = prefixoObs
    ? cotaAtual.config?.observacoes
      ? `${prefixoObs}\n\n${cotaAtual.config.observacoes}`
      : prefixoObs
    : cotaAtual.config?.observacoes || '';

  // Se nenhum item foi marcado como pedido (ex.: cotação com apenas 1 item marcado como pendente),
  // modifica a própria cotação existente em vez de criar uma nova.
  if (itensPedidos.length === 0) {
    const cotaPendenteAtualizada: CotacaoPdfBibliotecaItem = {
      ...cotaAtual,
      subgrupo: {
        ...cotaAtual.subgrupo,
        grupos: itensNaoPedidos,
      },
      config: {
        ...cotaAtual.config,
        observacoes: obsFinal,
      },
      status: 'pendente',
      justificativasNaoCotados: opcoes?.justificativasPorItem || cotaAtual.justificativasNaoCotados,
      updatedAt: now,
    };

    atuais[index] = normalizarBibliotecaItem(cotaPendenteAtualizada);
    salvarCotacaoPdfBiblioteca(atuais);

    return {
      cotacaoAtualizada: atuais[index],
      novaCotacaoCriada: null,
      totalItensPedidos: 0,
      totalItensPendentes: itensNaoPedidos.length,
    };
  }

  // 1. Atualiza a cotação original para conter apenas os itens pedidos
  const cotaOriginalAtualizada: CotacaoPdfBibliotecaItem = {
    ...cotaAtual,
    subgrupo: {
      ...cotaAtual.subgrupo,
      grupos: itensPedidos,
    },
    status: 'pedido_realizado',
    pedidoRealizadoEm: now,
    pedidoRealizadoPor: userName,
    justificativasNaoCotados: opcoes?.justificativasPorItem || cotaAtual.justificativasNaoCotados,
    updatedAt: now,
  };

  atuais[index] = normalizarBibliotecaItem(cotaOriginalAtualizada);
  salvarCotacaoPdfBiblioteca(atuais);

  let novaCotacaoCriada: CotacaoPdfBibliotecaItem | null = null;

  // 2. Se houver itens que não foram pedidos, cria uma nova cotação com eles
  if (itensNaoPedidos.length > 0) {
    const nomeBase = opcoes?.nomeNovaCotacao?.trim() || `${cotaAtual.nome} (Itens pendentes)`;
    const subgrupoNovo: CotacaoSubgrupo = {
      id: `cotacao-pendente-${crypto.randomUUID()}`,
      nome: nomeBase,
      grupos: itensNaoPedidos,
      createdAt: now,
      updatedAt: now,
    };

    const [nova] = await cadastrarCotacaoPdfBiblioteca([subgrupoNovo]);

    if (nova) {
      atualizarCotacaoPdfBiblioteca(nova.id, (it) => ({
        ...it,
        config: {
          ...it.config,
          observacoes: obsFinal,
        },
        subgrupo: {
          ...it.subgrupo,
          grupos: itensNaoPedidos,
        },
      }));
      novaCotacaoCriada = listarCotacaoPdfBiblioteca().find((i) => i.id === nova.id) || nova;
    } else {
      novaCotacaoCriada = null;
    }
  }

  return {
    cotacaoAtualizada: cotaOriginalAtualizada,
    novaCotacaoCriada,
    totalItensPedidos: itensPedidos.length,
    totalItensPendentes: itensNaoPedidos.length,
  };
};



