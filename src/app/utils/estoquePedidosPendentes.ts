import type { CotacaoFinalPdfItem } from '../types/cotacao';
import type { ProdutoLeitura } from '../types/nfe';
import { listarCotacaoPdfBiblioteca, marcarPedidoRecebidoBiblioteca } from './cotacaoPdfBiblioteca';
import { getSession } from './session';

export type PedidoRecebimentoPendenteItem = {
  id: string;
  codigo: string;
  nomeProduto: string;
  grupo: string;
  quantidade: string;
  unidade: string;
  palavrasChave: string[];
  valorUnitario?: string;
  valorTotal?: string;
};

export type PedidoRecebimentoPendente = {
  id: string;
  cotacaoFinalId: string;
  cotacaoPdfId: string;
  nome: string;
  fornecedorId: string;
  fornecedorNome: string;
  valorTotal: string;
  status: 'pendente' | 'finalizado';
  itensEsperados: PedidoRecebimentoPendenteItem[];
  pedidoOrigemId?: string;
  dataPrevistaChegada?: string;
  createdAt: string;
  updatedAt: string;
};

export type PedidoRecebimentoConferenciaItem = {
  item: PedidoRecebimentoPendenteItem;
  encontrado: boolean;
  quantidadeEsperada: number;
  quantidadeRecebida: number;
  quantidadeFaltante: number;
  valorUnitarioEsperado: number;
  valorUnitarioRecebido: number;
  valorTotalEsperado: number;
  valorTotalRecebido: number;
  divergenciaValorUnitario: boolean;
  divergenciaValorTotal: boolean;
  conferenciaOk: boolean;
  produtosRelacionados: Array<{
    codigo: string;
    nome: string;
    quantidade: number;
    valorUnitario?: number;
    valorTotal?: number;
  }>;
};

export type PedidoRecebimentoConferencia = {
  pedido: PedidoRecebimentoPendente;
  itensConferidos: PedidoRecebimentoConferenciaItem[];
  itensEncontrados: PedidoRecebimentoConferenciaItem[];
  itensFaltantes: PedidoRecebimentoConferenciaItem[];
  concluido: boolean;
};

const PEDIDOS_RECEBIMENTO_PENDENTES_KEY = 'estoque-pedidos-recebimento-pendentes';

const getPedidosPendentesStorageKey = () => {
  const session = getSession();
  const scope = String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
  return `${PEDIDOS_RECEBIMENTO_PENDENTES_KEY}:${scope}`;
};

const normalizarTexto = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const STOP_WORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'para',
  'por',
  'com',
  'sem',
  'a',
  'o',
  'as',
  'os',
  'um',
  'uma',
  'ml',
  'un',
]);

const tokenizarTexto = (value: string) =>
  Array.from(
    new Set(
      normalizarTexto(value)
        .split(' ')
        .map((token) => token.trim())
        .filter((token) => token.length >= 2 && !STOP_WORDS.has(token)),
    ),
  );

const normalizarItemEsperado = (item: CotacaoFinalPdfItem['itensSelecionados'][number]): PedidoRecebimentoPendenteItem => {
  const grupo = String(item.grupo || '').trim();
  const nomeProduto = String(item.nomeProduto || '').trim();
  return {
    id: String(item.id || crypto.randomUUID()),
    codigo: '',
    nomeProduto,
    grupo,
    quantidade: String(item.quantidade || ''),
    unidade: String(item.unidade || ''),
    palavrasChave: Array.from(new Set([...tokenizarTexto(grupo), ...tokenizarTexto(nomeProduto)])),
    valorUnitario: String((item as any).valorUnitario || ''),
    valorTotal: String((item as any).valorTotal || ''),
  };
};

const normalizarPedido = (item: any): PedidoRecebimentoPendente => ({
  id: String(item?.id || crypto.randomUUID()),
  cotacaoFinalId: String(item?.cotacaoFinalId || ''),
  cotacaoPdfId: String(item?.cotacaoPdfId || ''),
  nome: String(item?.nome || ''),
  fornecedorId: String(item?.fornecedorId || ''),
  fornecedorNome: String(item?.fornecedorNome || ''),
  valorTotal: String(item?.valorTotal || ''),
  status: item?.status === 'finalizado' ? 'finalizado' : 'pendente',
  itensEsperados: Array.isArray(item?.itensEsperados)
    ? item.itensEsperados.map((current: any) => ({
        id: String(current?.id || crypto.randomUUID()),
        codigo: String(current?.codigo || ''),
        nomeProduto: String(current?.nomeProduto || ''),
        grupo: String(current?.grupo || ''),
        quantidade: String(current?.quantidade || ''),
        unidade: String(current?.unidade || ''),
        valorUnitario: current?.valorUnitario != null ? String(current.valorUnitario) : undefined,
        valorTotal: current?.valorTotal != null ? String(current.valorTotal) : undefined,
        palavrasChave: Array.isArray(current?.palavrasChave)
          ? current.palavrasChave.map((token: unknown) => String(token || '')).filter(Boolean)
          : Array.from(
              new Set([
                ...tokenizarTexto(String(current?.grupo || '')),
                ...tokenizarTexto(String(current?.nomeProduto || '')),
              ]),
            ),
      }))
    : [],
  pedidoOrigemId: item?.pedidoOrigemId ? String(item.pedidoOrigemId) : undefined,
  dataPrevistaChegada: item?.dataPrevistaChegada ? String(item.dataPrevistaChegada) : undefined,
  createdAt: String(item?.createdAt || new Date().toISOString()),
  updatedAt: String(item?.updatedAt || new Date().toISOString()),
});

export const listarPedidosRecebimentoPendentes = (): PedidoRecebimentoPendente[] => {
  let pedidosBase: PedidoRecebimentoPendente[] = [];
  try {
    const raw = localStorage.getItem(getPedidosPendentesStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        pedidosBase = parsed.map((item) => normalizarPedido(item));
      }
    }
  } catch {
    pedidosBase = [];
  }

  // Integrar cotações da biblioteca marcadas como "pedido_realizado"
  try {
    const cotacoesBiblioteca = listarCotacaoPdfBiblioteca();
    const mapExistentes = new Map(pedidosBase.map((p) => [p.id, p]));

    for (const preview of cotacoesBiblioteca) {
      if (preview.status !== 'pedido_realizado' && preview.status !== 'pedido_recebido') continue;

      const existente = mapExistentes.get(preview.id) || pedidosBase.find((p) => p.cotacaoPdfId === preview.id);
      if (existente) {
        if (preview.status === 'pedido_recebido' && existente.status !== 'finalizado') {
          existente.status = 'finalizado';
        }
        continue;
      }

      const itensEsperados: PedidoRecebimentoPendenteItem[] = (preview.subgrupo?.grupos || []).map((grupo) => {
        const nomeProduto = String(grupo.nome || '').trim();
        const grupoNome = String(grupo.descricao || grupo.nome || '').trim();
        return {
          id: grupo.id,
          codigo: '',
          nomeProduto,
          grupo: grupoNome,
          quantidade: String(grupo.quantidadeSolicitada ?? grupo.totalAtual ?? 1),
          unidade: grupo.unidade || grupo.unidadeConteudo || 'UN',
          palavrasChave: Array.from(new Set([...tokenizarTexto(nomeProduto), ...tokenizarTexto(grupoNome)])),
          valorUnitario: '',
          valorTotal: '',
        };
      });

      const nomeExibicao = preview.config?.numeroCotacao
        ? `Cotação #${preview.config.numeroCotacao} - ${preview.nome}`
        : preview.nome;

      const novoPedido: PedidoRecebimentoPendente = {
        id: preview.id,
        cotacaoFinalId: preview.cotacaoFinalVinculada?.finalPdfId || '',
        cotacaoPdfId: preview.id,
        nome: nomeExibicao,
        fornecedorId: '',
        fornecedorNome: preview.pedidoRealizadoPor || 'Pedido Realizado',
        valorTotal: preview.cotacaoFinalVinculada?.valorTotal || '',
        status: preview.status === 'pedido_recebido' ? 'finalizado' : 'pendente',
        itensEsperados,
        createdAt: preview.createdAt,
        updatedAt: preview.pedidoRealizadoEm || preview.updatedAt || preview.createdAt,
      };

      pedidosBase.push(novoPedido);
      mapExistentes.set(novoPedido.id, novoPedido);
    }
  } catch (err) {
    console.warn('Erro ao carregar cotações da biblioteca para pedidos pendentes:', err);
  }

  return pedidosBase.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
};

const salvarPedidosRecebimentoPendentes = (items: PedidoRecebimentoPendente[]) => {
  try {
    localStorage.setItem(getPedidosPendentesStorageKey(), JSON.stringify(items));
  } catch (err) {
    console.warn('[estoquePedidosPendentes] Cota de localStorage excedida ao salvar pedidos pendentes:', err);
  }
};

export const criarOuAtualizarPedidoRecebimentoPendente = (cotacaoFinal: CotacaoFinalPdfItem) => {
  const atuais = listarPedidosRecebimentoPendentes();
  const now = new Date().toISOString();
  const payload: PedidoRecebimentoPendente = {
    id: crypto.randomUUID(),
    cotacaoFinalId: cotacaoFinal.id,
    cotacaoPdfId: cotacaoFinal.cotacaoPdfId,
    nome: cotacaoFinal.nome,
    fornecedorId: cotacaoFinal.fornecedorId,
    fornecedorNome: cotacaoFinal.fornecedorNome,
    valorTotal: cotacaoFinal.valorTotalSelecionado,
    status: 'pendente',
    itensEsperados: cotacaoFinal.itensSelecionados.map((item) => normalizarItemEsperado(item)),
    createdAt: now,
    updatedAt: now,
  };

  const existenteIndex = atuais.findIndex((item) => item.cotacaoFinalId === cotacaoFinal.id);
  if (existenteIndex >= 0) {
    const existente = atuais[existenteIndex];
    const atualizado: PedidoRecebimentoPendente = {
      ...existente,
      ...payload,
      id: existente.id,
      createdAt: existente.createdAt,
      updatedAt: now,
    };
    const next = atuais.map((item, index) => (index === existenteIndex ? atualizado : item));
    salvarPedidosRecebimentoPendentes(next);
    return { saved: atualizado, items: next, created: false };
  }

  const next = [payload, ...atuais];
  salvarPedidosRecebimentoPendentes(next);
  return { saved: payload, items: next, created: true };
};

export const removerPedidoRecebimentoPendente = (id: string) => {
  const next = listarPedidosRecebimentoPendentes().filter((item) => item.id !== id);
  salvarPedidosRecebimentoPendentes(next);
  return next;
};

export const marcarPedidoRecebimentoFinalizado = (id: string) => {
  const now = new Date().toISOString();
  const next = listarPedidosRecebimentoPendentes().map((item) =>
    item.id === id
      ? {
          ...item,
          status: 'finalizado' as const,
          updatedAt: now,
        }
      : item,
  );
  salvarPedidosRecebimentoPendentes(next);

  // Também sincroniza o status para pedido_recebido na biblioteca de cotações se for o mesmo id
  try {
    marcarPedidoRecebidoBiblioteca(id);
  } catch {
    // Ignora se não for da biblioteca
  }

  return next;
};

export const atualizarDataPrevistaPedidoRecebimento = (id: string, dataPrevistaChegada?: string) => {
  const now = new Date().toISOString();
  const valorNormalizado = String(dataPrevistaChegada || '').trim();
  const next = listarPedidosRecebimentoPendentes().map((item) =>
    item.id === id
      ? {
          ...item,
          dataPrevistaChegada: valorNormalizado || undefined,
          updatedAt: now,
        }
      : item,
  );
  salvarPedidosRecebimentoPendentes(next);
  return next;
};

export const criarPedidoRecebimentoPendenteComItens = (input: {
  pedidoBase: PedidoRecebimentoPendente;
  itensEsperados: PedidoRecebimentoPendenteItem[];
  nome?: string;
  valorTotal?: string;
}) => {
  const itensEsperados = Array.isArray(input.itensEsperados) ? input.itensEsperados : [];
  if (!itensEsperados.length) {
    return { saved: null, items: listarPedidosRecebimentoPendentes(), created: false };
  }

  const atuais = listarPedidosRecebimentoPendentes();
  const now = new Date().toISOString();
  const quantidadePendenciasRelacionadas = atuais.filter((item) => item.pedidoOrigemId === input.pedidoBase.id).length;
  const nome = String(input.nome || '').trim() || `${input.pedidoBase.nome} - Faltantes ${quantidadePendenciasRelacionadas + 1}`;

  const payload: PedidoRecebimentoPendente = {
    id: crypto.randomUUID(),
    cotacaoFinalId: input.pedidoBase.cotacaoFinalId,
    cotacaoPdfId: input.pedidoBase.cotacaoPdfId,
    nome,
    fornecedorId: input.pedidoBase.fornecedorId,
    fornecedorNome: input.pedidoBase.fornecedorNome,
    valorTotal: String(input.valorTotal || input.pedidoBase.valorTotal || ''),
    status: 'pendente',
    itensEsperados: itensEsperados.map((item) => ({
      ...item,
      id: String(item.id || crypto.randomUUID()),
      palavrasChave: Array.isArray(item.palavrasChave) ? item.palavrasChave : [],
    })),
    pedidoOrigemId: input.pedidoBase.id,
    dataPrevistaChegada: input.pedidoBase.dataPrevistaChegada,
    createdAt: now,
    updatedAt: now,
  };

  const next = [payload, ...atuais];
  salvarPedidosRecebimentoPendentes(next);
  return { saved: payload, items: next, created: true };
};

export type GrupoReferencia = {
  id: string;
  nome: string;
  [key: string]: unknown;
};

export const conferirPedidoRecebimentoComProdutos = (
  pedido: PedidoRecebimentoPendente,
  produtos: ProdutoLeitura[],
  grupos: GrupoReferencia[] = [],
): PedidoRecebimentoConferencia => {
  const gruposLookup = new Map<string, GrupoReferencia>();
  const gruposPorNomeNormalizado = new Map<string, GrupoReferencia>();
  for (const gp of grupos) {
    const id = String(gp.id || '').trim();
    const nomeNormalizado = normalizarTexto(gp.nome || '');
    if (id) gruposLookup.set(id, gp);
    if (nomeNormalizado) gruposPorNomeNormalizado.set(nomeNormalizado, gp);
  }

  const qtdPorGrupoId = new Map<string, number>();
  const totalPorGrupoId = new Map<string, number>();
  const unitariosPorGrupoId = new Map<string, number[]>();
  const produtosPorGrupoId = new Map<string, ProdutoLeitura[]>();
  for (const produto of produtos) {
    const grupoId = String(produto.grupoId || '').trim();
    if (!grupoId) continue;
    const qtd = Number(produto.quantidade || produto.qCom || 0) || 0;
    const vUnit =
      Number(produto.valorUnitario ?? produto.vUnCom ?? 0) || 0;
    const vTotal =
      Number(produto.valorTotal ?? produto.vProd ?? 0) ||
      (qtd > 0 ? qtd * vUnit : 0);
    qtdPorGrupoId.set(grupoId, (qtdPorGrupoId.get(grupoId) || 0) + qtd);
    totalPorGrupoId.set(grupoId, (totalPorGrupoId.get(grupoId) || 0) + vTotal);
    if (vUnit > 0) {
      const arr = unitariosPorGrupoId.get(grupoId) || [];
      arr.push(vUnit);
      unitariosPorGrupoId.set(grupoId, arr);
    }
    if (!produtosPorGrupoId.has(grupoId)) {
      produtosPorGrupoId.set(grupoId, []);
    }
    produtosPorGrupoId.get(grupoId)!.push(produto);
  }

  const parseValor = (raw: unknown): number => {
    const str = String(raw || '').trim();
    if (!str) return NaN;
    const normalizado = str.replace(/\./g, '').replace(',', '.');
    const n = Number(normalizado);
    return Number.isFinite(n) ? n : NaN;
  };
  const quaseIgual = (a: number, b: number, tolerancia: number = 0.02) => {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return true;
    if (a === 0 && b === 0) return true;
    if (a === 0 || b === 0) return false;
    const diffPct = Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));
    return diffPct <= tolerancia;
  };
  const media = (arr: number[]) =>
    arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;

  const itensConferidos = pedido.itensEsperados.map<PedidoRecebimentoConferenciaItem>((item) => {
    const nomeGrupoItemNormalizado = normalizarTexto(item.grupo || '');
    const grupoDoItem = nomeGrupoItemNormalizado
      ? gruposPorNomeNormalizado.get(nomeGrupoItemNormalizado) || undefined
      : undefined;
    const grupoId = grupoDoItem ? String(grupoDoItem.id || '').trim() : '';

    const produtosRelacionados: ProdutoLeitura[] = grupoId && produtosPorGrupoId.has(grupoId)
      ? produtosPorGrupoId.get(grupoId)!
      : [];
    const quantidadeRecebida = grupoId && qtdPorGrupoId.has(grupoId) ? qtdPorGrupoId.get(grupoId)! : 0;
    const quantidadeEsperada = Number(String(item.quantidade || '').replace(',', '.')) || 0;
    const quantidadeFaltante = Math.max(quantidadeEsperada - quantidadeRecebida, 0);
    const grupoExisteEmProdutosAdicionados = grupoId ? qtdPorGrupoId.has(grupoId) : false;

    const valorUnitarioEsperado = parseValor(item.valorUnitario);
    const valorTotalEsperado = parseValor(item.valorTotal);

    const mediaUnitarioRecebido = grupoId && unitariosPorGrupoId.has(grupoId)
      ? media(unitariosPorGrupoId.get(grupoId)!)
      : 0;
    const somaTotalRecebida = grupoId && totalPorGrupoId.has(grupoId) ? totalPorGrupoId.get(grupoId)! : 0;

    const valorUnitarioRecebido = Number.isFinite(valorUnitarioEsperado)
      ? mediaUnitarioRecebido
      : mediaUnitarioRecebido;
    const valorTotalRecebido = Number.isFinite(valorTotalEsperado)
      ? somaTotalRecebida
      : somaTotalRecebida;

    const divergenciaValorUnitario = Number.isFinite(valorUnitarioEsperado)
      ? !quaseIgual(valorUnitarioRecebido, valorUnitarioEsperado)
      : false;
    const divergenciaValorTotal = Number.isFinite(valorTotalEsperado)
      ? !quaseIgual(valorTotalRecebido, valorTotalEsperado)
      : false;

    const encontrado = grupoExisteEmProdutosAdicionados;
    const valoresOk = !divergenciaValorUnitario && !divergenciaValorTotal;
    const quantidadeOk = quantidadeFaltante <= 0;

    return {
      item,
      encontrado,
      quantidadeEsperada,
      quantidadeRecebida,
      quantidadeFaltante,
      valorUnitarioEsperado: Number.isFinite(valorUnitarioEsperado) ? valorUnitarioEsperado : 0,
      valorUnitarioRecebido,
      valorTotalEsperado: Number.isFinite(valorTotalEsperado) ? valorTotalEsperado : 0,
      valorTotalRecebido,
      divergenciaValorUnitario,
      divergenciaValorTotal,
      conferenciaOk: encontrado && quantidadeOk && valoresOk,
      produtosRelacionados: produtosRelacionados.map((produto) => ({
        codigo: String(produto.codigo || produto.cProd || ''),
        nome: String(produto.nome || produto.xProd || ''),
        quantidade: Number(produto.quantidade || produto.qCom || 0) || 0,
        valorUnitario:
          Number(produto.valorUnitario ?? produto.vUnCom ?? 0) || undefined,
        valorTotal:
          Number(produto.valorTotal ?? produto.vProd ?? 0) || undefined,
      })),
    };
  });

  const itensEncontrados = itensConferidos.filter(
    (item) => (item as any).conferenciaOk === true,
  );
  const itensFaltantes = itensConferidos.filter(
    (item) => (item as any).conferenciaOk !== true,
  );

  return {
    pedido,
    itensConferidos,
    itensEncontrados,
    itensFaltantes,
    concluido: itensFaltantes.length === 0,
  };
};
