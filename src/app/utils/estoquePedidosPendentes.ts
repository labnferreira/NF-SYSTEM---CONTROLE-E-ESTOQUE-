import type { CotacaoFinalPdfItem } from '../types/cotacao';
import type { ProdutoLeitura } from '../types/nfe';
import { getSession } from './session';

export type PedidoRecebimentoPendenteItem = {
  id: string;
  codigo: string;
  nomeProduto: string;
  grupo: string;
  quantidade: string;
  unidade: string;
  palavrasChave: string[];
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
  produtosRelacionados: Array<{
    codigo: string;
    nome: string;
    quantidade: number;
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
  try {
    const raw = localStorage.getItem(getPedidosPendentesStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .map((item) => normalizarPedido(item))
          .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      : [];
  } catch {
    return [];
  }
};

const salvarPedidosRecebimentoPendentes = (items: PedidoRecebimentoPendente[]) => {
  localStorage.setItem(getPedidosPendentesStorageKey(), JSON.stringify(items));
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

const montarTextoBuscaProduto = (produto: ProdutoLeitura) =>
  normalizarTexto(
    [
      produto.codigo,
      produto.cProd,
      produto.nome,
      produto.xProd,
      produto.classificacao,
      produto.fornecedor,
      produto.fabricante,
    ]
      .filter(Boolean)
      .join(' '),
  );

const produtoCorrespondeAoItem = (item: PedidoRecebimentoPendenteItem, produto: ProdutoLeitura) => {
  const codigoItem = normalizarTexto(item.codigo);
  const codigoProduto = normalizarTexto(String(produto.codigo || produto.cProd || ''));
  if (codigoItem && codigoProduto && codigoItem === codigoProduto) {
    return true;
  }

  const textoProduto = montarTextoBuscaProduto(produto);
  const palavrasGrupo = tokenizarTexto(item.grupo);
  if (palavrasGrupo.length > 0 && palavrasGrupo.some((token) => textoProduto.includes(token))) {
    return true;
  }

  const palavrasNome = tokenizarTexto(item.nomeProduto);
  return palavrasNome.some((token) => textoProduto.includes(token));
};

export const conferirPedidoRecebimentoComProdutos = (
  pedido: PedidoRecebimentoPendente,
  produtos: ProdutoLeitura[],
): PedidoRecebimentoConferencia => {
  const itensConferidos = pedido.itensEsperados.map<PedidoRecebimentoConferenciaItem>((item) => {
    const relacionados = produtos.filter((produto) => produtoCorrespondeAoItem(item, produto));
    const quantidadeEsperada = Number(String(item.quantidade || '').replace(',', '.')) || 0;
    const quantidadeRecebida = relacionados.reduce(
      (acc, produto) => acc + (Number(produto.quantidade || produto.qCom || 0) || 0),
      0,
    );
    const quantidadeFaltante = Math.max(quantidadeEsperada - quantidadeRecebida, 0);
    return {
      item,
      encontrado: relacionados.length > 0,
      quantidadeEsperada,
      quantidadeRecebida,
      quantidadeFaltante,
      produtosRelacionados: relacionados.map((produto) => ({
        codigo: String(produto.codigo || produto.cProd || ''),
        nome: String(produto.nome || produto.xProd || ''),
        quantidade: Number(produto.quantidade || produto.qCom || 0) || 0,
      })),
    };
  });

  const itensEncontrados = itensConferidos.filter((item) => item.encontrado && item.quantidadeFaltante <= 0);
  const itensFaltantes = itensConferidos.filter((item) => item.quantidadeFaltante > 0 || !item.encontrado);

  return {
    pedido,
    itensConferidos,
    itensEncontrados,
    itensFaltantes,
    concluido: itensFaltantes.length === 0,
  };
};
