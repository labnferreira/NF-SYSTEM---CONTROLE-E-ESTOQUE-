import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  EstoqueGrupo,
  EstoqueConfiguracaoItem,
  UNIDADES_MEDIDA_ESTOQUE_PADRAO,
  UNIDADES_MEDIDA_OPCOES,
  obterNomeUnidadeMedida,
  salvarConfiguracoesEstoque,
  listarConfiguracoesEstoque,
} from '../utils/estoqueConfiguracoesApi';
import { fetchSupabaseJson } from '../utils/supabaseResilience';
import { extrairApresentacaoCompleta } from '../utils/apresentacao';
import UnidadeMedidaInput from './UnidadeMedidaInput';

export type ItemGrupoEstoque = {
  id: string;
  codigo: string;
  nome: string;
  classificacao?: string;
  grupoId?: string;
  lote?: string;
  validade?: string;
  localizacao?: string;
  qtdDisponivel: number;
  qtdReservada?: number;
  unidade: string;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  apresentacao?: string;
  fornecedor?: string;
  origem: 'produto' | 'catalogo';
  dadosOriginais?: any;
};

type EstoqueGrupoItensModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grupo: EstoqueGrupo | null;
  produtos?: any[];
  itensConfiguracao?: EstoqueConfiguracaoItem[];
  gruposDisponiveis?: EstoqueGrupo[];
  classificacoesDisponiveis?: string[];
  canManageStock?: boolean;
  onProdutosAtualizados?: (novosProdutos: any[]) => void | Promise<void>;
  onConfiguracaoAtualizada?: (novaConfig: any) => void | Promise<void>;
  onAdicionarItemManual?: (grupo: EstoqueGrupo) => void;
};

function sanitizarProdutoParaCache(p: any) {
  if (!p || typeof p !== 'object') return null;
  return {
    id: p.id,
    codigo: p.codigo || '',
    nome: p.nome || '',
    categoria: p.categoria || '',
    classificacao: p.classificacao || '',
    grupoId: p.grupoId || '',
    lote: p.lote || '',
    validade: p.validade || '',
    localizacao: p.localizacao || '',
    qtdDisponivel: Number(p.qtdDisponivel ?? 0) || 0,
    qtdReservada: Number(p.qtdReservada ?? 0) || 0,
    unidade: p.unidade || 'UN',
    qtdPorApresentacao: p.qtdPorApresentacao,
    unidadesPorConteudo: p.unidadesPorConteudo,
    fornecedor: p.fornecedor || '',
    valorUnitario: p.valorUnitario,
  };
}

function salvarProdutosLocalStorageSeguro(produtos: any[]) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const listaSanitizada = Array.isArray(produtos)
      ? produtos.map(sanitizarProdutoParaCache).filter(Boolean)
      : [];
    localStorage.setItem('estoque-matriz-produtos', JSON.stringify(listaSanitizada));
  } catch (errQuota) {
    console.warn(
      '[EstoqueGrupoItensModal] Cota de localStorage atingida ao salvar cache de produtos. A persistência continua no servidor.',
      errQuota,
    );
    try {
      localStorage.removeItem('estoque-matriz-produtos');
    } catch {}
  }
}

export default function EstoqueGrupoItensModal({
  open,
  onOpenChange,
  grupo,
  produtos: produtosProps,
  itensConfiguracao: itensConfigProps,
  gruposDisponiveis = [],
  classificacoesDisponiveis = [],
  canManageStock = true,
  onProdutosAtualizados,
  onConfiguracaoAtualizada,
  onAdicionarItemManual,
}: EstoqueGrupoItensModalProps) {
  let navigate: any = null;
  try {
    navigate = useNavigate();
  } catch {
    navigate = null;
  }

  const [busca, setBusca] = useState('');
  const [produtosLocais, setProdutosLocais] = useState<any[]>([]);
  const [itensCatalogoLocais, setItensCatalogoLocais] = useState<EstoqueConfiguracaoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);
  const [mostrarZerados, setMostrarZerados] = useState(false);

  // Estados dos formulários internos
  const [subModalTipo, setSubModalTipo] = useState<'entrada' | 'saida' | 'editar' | null>(null);
  const [itemSelecionado, setItemSelecionado] = useState<ItemGrupoEstoque | null>(null);

  // Form Entrada / Saída
  const [movQtd, setMovQtd] = useState<number>(1);
  const [movUnidade, setMovUnidade] = useState<string>('UN');
  const [movQtdPorApresentacao, setMovQtdPorApresentacao] = useState<number>(1);
  const [movLote, setMovLote] = useState<string>('');
  const [movValidade, setMovValidade] = useState<string>('');
  const [movLocalizacao, setMovLocalizacao] = useState<string>('');
  const [movMotivo, setMovMotivo] = useState<string>('uso_interno');
  const [movObservacao, setMovObservacao] = useState<string>('');
  const [salvandoMov, setSalvandoMov] = useState(false);

  // Form Edição de Cadastro
  const [editNome, setEditNome] = useState('');
  const [editCodigo, setEditCodigo] = useState('');
  const [editGrupoId, setEditGrupoId] = useState('');
  const [editClassificacao, setEditClassificacao] = useState('');
  const [editUnidade, setEditUnidade] = useState('UN');
  const [editLocalizacao, setEditLocalizacao] = useState('');
  const [editQtdPorApresentacao, setEditQtdPorApresentacao] = useState<number>(1);
  const [editUnidadesPorConteudo, setEditUnidadesPorConteudo] = useState<string>('UN');
  const [editApresentacao, setEditApresentacao] = useState<string>('');
  const [salvandoEdit, setSalvandoEdit] = useState(false);

  // Carregar produtos e catálogo quando abrir
  useEffect(() => {
    if (!open) {
      setFeedback(null);
      setSubModalTipo(null);
      setItemSelecionado(null);
      return;
    }

    if (produtosProps && produtosProps.length > 0) {
      setProdutosLocais(produtosProps);
    } else {
      // Carrega do servidor (com fallback no localStorage) para evitar saldo obsoleto
      let carregouLocal = false;
      try {
        const local = localStorage.getItem('estoque-matriz-produtos');
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed)) {
            setProdutosLocais(parsed);
            carregouLocal = true;
          }
        }
      } catch {
        setProdutosLocais([]);
      }
      if (!carregouLocal) {
        setProdutosLocais([]);
      }
      void Promise.resolve()
        .then(() => fetchSupabaseJson<any>('/produtos', undefined, { retries: 1, timeoutMs: 10_000 }))
        .then((res) => {
          const remotos = Array.isArray(res?.data?.produtos) ? res.data.produtos : null;
          if (remotos && remotos.length > 0) {
            setProdutosLocais(remotos);
          }
        })
        .catch(() => {});
    }

    if (itensConfigProps && itensConfigProps.length > 0) {
      setItensCatalogoLocais(itensConfigProps);
    } else {
      void Promise.resolve()
        .then(() => listarConfiguracoesEstoque())
        .then((data) => {
          if (data?.configuracao?.itens) {
            setItensCatalogoLocais(data.configuracao.itens);
          }
        })
        .catch(() => {});
    }
  }, [open, produtosProps, itensConfigProps]);

  // Limpa feedback após 4 segundos
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  // Lookup de catálogo por código e nome
  const itensCatalogoLookup = useMemo(() => {
    const map = new Map<string, EstoqueConfiguracaoItem>();
    for (const item of itensCatalogoLocais) {
      if (item.codigo) map.set(item.codigo.trim().toLowerCase(), item);
      if (item.produto) map.set(item.produto.trim().toLowerCase(), item);
    }
    return map;
  }, [itensCatalogoLocais]);

  // Normalização de texto estrita
  const norm = (str?: unknown) =>
    String(str || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  // Itens estritamente vinculados a este grupo específico
  const itensDoGrupo = useMemo<ItemGrupoEstoque[]>(() => {
    if (!grupo || !grupo.id) return [];
    const grupoIdAlvo = grupo.id.trim();
    const grupoNomeAlvo = norm(grupo.nome);
    const grupoRef = norm(grupo.padraoReferencia);

    const resultado: ItemGrupoEstoque[] = [];
    const codigosAdicionados = new Set<string>();

    // 1. Percorre produtos em estoque físico
    for (const p of produtosLocais) {
      const prodGrupoId = String(p.grupoId || p.nfeDetails?.grupoId || '').trim();
      const prodCodigo = String(p.codigo || '').trim().toLowerCase();
      const prodNome = norm(p.nome);

      // Checa match por catálogo
      const configItem =
        (prodCodigo ? itensCatalogoLookup.get(prodCodigo) : undefined) ||
        (prodNome ? itensCatalogoLookup.get(prodNome) : undefined);
      const grupoIdCatalogo = configItem ? String(configItem.grupoId || '').trim() : '';

      // Se o produto está explicitamente atribuído a OUTRO grupo, não pode aparecer aqui
      if (prodGrupoId && prodGrupoId !== grupoIdAlvo && norm(prodGrupoId) !== grupoNomeAlvo && (grupoRef ? norm(prodGrupoId) !== grupoRef : true)) {
        continue;
      }
      if (grupoIdCatalogo && grupoIdCatalogo !== grupoIdAlvo) {
        continue;
      }

      // Regra estrita de vínculo:
      // - Vínculo direto por ID (no produto ou no catálogo)
      // - Ou vínculo direto por nome exato do grupo no produto
      // - Ou correspondência exata do nome do produto com o nome do grupo (quando não tiver outro grupo)
      const vinculado =
        (prodGrupoId && prodGrupoId === grupoIdAlvo) ||
        (grupoIdCatalogo && grupoIdCatalogo === grupoIdAlvo) ||
        (prodGrupoId && (norm(prodGrupoId) === grupoNomeAlvo || (grupoRef && norm(prodGrupoId) === grupoRef))) ||
        (!prodGrupoId && !grupoIdCatalogo && prodNome && (prodNome === grupoNomeAlvo || (grupoRef && prodNome === grupoRef)));

      if (vinculado) {
        const infoExtracao = extrairApresentacaoCompleta(p.nome);
        const qtdApres = Number(p.qtdPorApresentacao ?? p.nfeDetails?.qtdPorApresentacao ?? configItem?.qtdPorApresentacao ?? infoExtracao?.qtdPorApresentacao ?? 1) || 1;
        const unidConteudo = p.unidadesPorConteudo || p.nfeDetails?.unidadesPorConteudo || configItem?.unidadesPorConteudo || infoExtracao?.unidadesPorConteudo || '';
        const apresRotulo = p.apresentacao || configItem?.apresentacao || (infoExtracao ? `${qtdApres} ${unidConteudo}` : '');

        resultado.push({
          id: p.id,
          codigo: p.codigo || '',
          nome: p.nome || '',
          classificacao: p.classificacao || configItem?.classificacao || grupo.classificacao,
          grupoId: prodGrupoId || grupoIdCatalogo || grupo.id,
          lote: p.lote || '',
          validade: p.validade || '',
          localizacao: p.localizacao || '',
          qtdDisponivel: Number(p.qtdDisponivel || 0),
          qtdReservada: Number(p.qtdReservada || 0),
          unidade: (p.unidade || configItem?.unidade || grupo.unidade || 'UN').trim().toUpperCase(),
          qtdPorApresentacao: qtdApres,
          unidadesPorConteudo: unidConteudo,
          apresentacao: apresRotulo,
          fornecedor: p.fornecedor || p.nfeDetails?.fornecedor || '',
          origem: 'produto',
          dadosOriginais: p,
        });
        if (p.codigo) codigosAdicionados.add(p.codigo.trim().toLowerCase());
      }
    }

    // 2. Percorre itens de catálogo que não estejam em produtos físicos
    for (const item of itensCatalogoLocais) {
      if (String(item.grupoId || '').trim() === grupoIdAlvo) {
        const cod = String(item.codigo || '').trim().toLowerCase();
        if (cod && codigosAdicionados.has(cod)) continue;

        const infoExtracaoCat = extrairApresentacaoCompleta(item.produto);
        const qtdApresCat = Number(item.qtdPorApresentacao || infoExtracaoCat?.qtdPorApresentacao || 1) || 1;
        const unidConteudoCat = item.unidadesPorConteudo || infoExtracaoCat?.unidadesPorConteudo || '';
        const apresRotuloCat = item.apresentacao || (infoExtracaoCat ? `${qtdApresCat} ${unidConteudoCat}` : '');

        resultado.push({
          id: item.id || `item-cat-${item.codigo}`,
          codigo: item.codigo || '',
          nome: item.produto || '',
          classificacao: item.classificacao || grupo.classificacao,
          grupoId: item.grupoId,
          localizacao: item.localizacao || '',
          qtdDisponivel: 0,
          qtdReservada: 0,
          unidade: (item.unidade || grupo.unidade || 'UN').trim().toUpperCase(),
          qtdPorApresentacao: qtdApresCat,
          unidadesPorConteudo: unidConteudoCat,
          apresentacao: apresRotuloCat,
          fornecedor: item.fornecedor || '',
          origem: 'catalogo',
          dadosOriginais: item,
        });
      }
    }

    return resultado;
  }, [grupo, produtosLocais, itensCatalogoLocais, itensCatalogoLookup]);

  // Separação estrita entre itens com estoque disponível (> 0) e itens zerados (<= 0)
  const itensComEstoque = useMemo(() => {
    return itensDoGrupo.filter((it) => (it.qtdDisponivel || 0) > 0);
  }, [itensDoGrupo]);

  const itensZerados = useMemo(() => {
    return itensDoGrupo.filter((it) => (it.qtdDisponivel || 0) <= 0);
  }, [itensDoGrupo]);

  // Saldo total disponível considera estritamente itens com saldo > 0
  const totalDisponivel = useMemo(() => {
    return itensComEstoque.reduce((acc, it) => acc + (it.qtdDisponivel || 0), 0);
  }, [itensComEstoque]);

  // O grupo está zerado se não houver saldo ou não houver itens com estoque disponível
  const estaZerado = totalDisponivel <= 0 || itensComEstoque.length === 0;

  // Unidade para exibição coerente no rodapé
  const unidadeRodape = useMemo(() => {
    if (itensComEstoque.length > 0) {
      const unidades = Array.from(new Set(itensComEstoque.map((it) => (it.unidade || '').trim().toUpperCase()).filter(Boolean)));
      if (unidades.length === 1) return unidades[0];
    }
    return (grupo?.unidade || 'UN').trim().toUpperCase();
  }, [itensComEstoque, grupo?.unidade]);

  // Itens filtrados pela busca (apenas itens com estoque na listagem principal)
  const itensFiltrados = useMemo(() => {
    const b = busca.trim().toLowerCase();
    if (!b) return itensComEstoque;
    return itensComEstoque.filter(
      (it) =>
        it.nome.toLowerCase().includes(b) ||
        it.codigo.toLowerCase().includes(b) ||
        (it.classificacao && it.classificacao.toLowerCase().includes(b)),
    );
  }, [itensComEstoque, busca]);

  // Itens zerados filtrados
  const itensZeradosFiltrados = useMemo(() => {
    const b = busca.trim().toLowerCase();
    if (!b) return itensZerados;
    return itensZerados.filter(
      (it) =>
        it.nome.toLowerCase().includes(b) ||
        it.codigo.toLowerCase().includes(b) ||
        (it.classificacao && it.classificacao.toLowerCase().includes(b)),
    );
  }, [itensZerados, busca]);

  // Abrir Modal de Entrada
  const abrirEntrada = (item: ItemGrupoEstoque) => {
    setItemSelecionado(item);
    setMovQtd(1);
    setMovUnidade((item.unidade || grupo?.unidade || 'UN').toUpperCase());
    setMovQtdPorApresentacao(Number(item.qtdPorApresentacao) > 0 ? Number(item.qtdPorApresentacao) : 1);
    setMovLote(item.lote || '');
    setMovValidade(item.validade || '');
    setMovLocalizacao(item.localizacao || '');
    setMovObservacao('');
    setSubModalTipo('entrada');
  };

  // Abrir Modal de Entrada para o Grupo (quando o grupo está zerado ou sem itens vinculados)
  const abrirEntradaGrupo = (itemExistente?: ItemGrupoEstoque) => {
    if (itemExistente) {
      abrirEntrada(itemExistente);
      return;
    }

    const itemZerado = itensZerados[0];
    const codigoSugerido =
      itemZerado?.codigo ||
      `MANUAL_${String(grupo?.nome || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')}`;

    const novoItem: ItemGrupoEstoque = {
      id: itemZerado?.id || `novo_prod_${Date.now()}`,
      codigo: codigoSugerido,
      nome: itemZerado?.nome || grupo?.nome || 'Item do Grupo',
      classificacao: grupo?.classificacao || itemZerado?.classificacao || '',
      grupoId: grupo?.id,
      unidade: itemZerado?.unidade || grupo?.unidade || 'UN',
      qtdPorApresentacao: Number(itemZerado?.qtdPorApresentacao) > 0 ? Number(itemZerado?.qtdPorApresentacao) : 1,
      qtdDisponivel: Number(itemZerado?.qtdDisponivel || 0),
      qtdReservada: 0,
      origem: 'produto',
      fornecedor: itemZerado?.fornecedor || '',
      lote: itemZerado?.lote || '',
      validade: itemZerado?.validade || '',
      localizacao: itemZerado?.localizacao || '',
    };

    setItemSelecionado(novoItem);
    setMovQtd(1);
    setMovUnidade((novoItem.unidade || 'UN').toUpperCase());
    setMovQtdPorApresentacao(novoItem.qtdPorApresentacao || 1);
    setMovLote(novoItem.lote || '');
    setMovValidade(novoItem.validade || '');
    setMovLocalizacao(novoItem.localizacao || '');
    setMovObservacao('');
    setSubModalTipo('entrada');
  };

  // Abrir Modal de Saída
  const abrirSaida = (item: ItemGrupoEstoque) => {
    setItemSelecionado(item);
    setMovQtd(1);
    setMovMotivo('uso_interno');
    setMovObservacao('');
    setSubModalTipo('saida');
  };

  // Abrir Modal de Editar Cadastro
  const abrirEditar = (item: ItemGrupoEstoque) => {
    setItemSelecionado(item);
    setEditNome(item.nome);
    setEditCodigo(item.codigo);
    setEditGrupoId(item.grupoId || grupo?.id || '');
    setEditClassificacao(item.classificacao || grupo?.classificacao || '');
    setEditUnidade((item.unidade || grupo?.unidade || 'UN').trim().toUpperCase());
    setEditLocalizacao(item.localizacao || '');
    setEditQtdPorApresentacao(Number(item.qtdPorApresentacao) > 0 ? Number(item.qtdPorApresentacao) : 1);
    setEditUnidadesPorConteudo((item.unidadesPorConteudo || item.unidade || 'UN').trim().toUpperCase());
    setEditApresentacao(item.apresentacao || '');
    setSubModalTipo('editar');
  };

  // Localiza índice priorizando ID exato do lote antes de código genérico
  const localizarIndiceProduto = (lista: any[], item: ItemGrupoEstoque): number => {
    const porId = lista.findIndex((p) => p && String(p.id) === String(item.id));
    if (porId >= 0) return porId;
    if (item.codigo) {
      const codAlvo = String(item.codigo).trim().toLowerCase();
      const loteAlvo = String(item.lote || '').trim().toLowerCase();
      if (loteAlvo) {
        const porCodELote = lista.findIndex(
          (p) =>
            p &&
            String(p.codigo || '').trim().toLowerCase() === codAlvo &&
            String(p.lote || '').trim().toLowerCase() === loteAlvo,
        );
        if (porCodELote >= 0) return porCodELote;
      }
      return lista.findIndex((p) => p && String(p.codigo || '').trim().toLowerCase() === codAlvo);
    }
    return -1;
  };

  // Confirmar Entrada
  const handleConfirmarEntrada = async () => {
    if (!itemSelecionado) return;
    const qtdEntrada = Number(movQtd);
    if (!Number.isFinite(qtdEntrada) || qtdEntrada <= 0) {
      setFeedback({ tipo: 'erro', texto: 'A quantidade de entrada deve ser maior que zero.' });
      return;
    }

    setSalvandoMov(true);
    const listaAnterior = [...produtosLocais];
    try {
      let novaLista = [...produtosLocais];
      const prodIndex = localizarIndiceProduto(novaLista, itemSelecionado);
      const unidFinal = (movUnidade || itemSelecionado.unidade || grupo?.unidade || 'UN').trim().toUpperCase();
      const apresFinal = Number(movQtdPorApresentacao) > 0 ? Number(movQtdPorApresentacao) : 1;
      let produtoIdAlvo = '';
      let produtoPatch: Record<string, unknown>;
      const saldoAnteriorEstimado = prodIndex >= 0 ? Number(novaLista[prodIndex]?.qtdDisponivel) || 0 : 0;

      if (prodIndex >= 0) {
        const prod = novaLista[prodIndex];
        produtoIdAlvo = prod.id;
        produtoPatch = {
          unidade: unidFinal,
          qtdPorApresentacao: apresFinal,
          lote: movLote.trim() || prod.lote,
          validade: movValidade.trim() || prod.validade,
          localizacao: movLocalizacao.trim() || prod.localizacao,
          ...(prod.nfeDetails
            ? {
                nfeDetails: {
                  ...prod.nfeDetails,
                  unidade: unidFinal,
                  qtdPorApresentacao: apresFinal,
                  lote: movLote.trim() || prod.nfeDetails.lote,
                  validade: movValidade.trim() || prod.nfeDetails.validade,
                },
              }
            : {}),
        };
      } else {
        // Se era item apenas do catálogo, cria produto no estoque físico de forma atômica no servidor
        produtoIdAlvo = `prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        produtoPatch = {
          id: produtoIdAlvo,
          codigo: itemSelecionado.codigo || `COD-${Date.now()}`,
          nome: itemSelecionado.nome,
          categoria: itemSelecionado.classificacao || grupo?.classificacao || 'Geral',
          classificacao: itemSelecionado.classificacao || grupo?.classificacao,
          grupoId: grupo?.id,
          lote: movLote.trim() || 'LOTE-INICIAL',
          localizacao: movLocalizacao.trim(),
          qtdReservada: 0,
          validade: movValidade.trim(),
          fornecedor: itemSelecionado.fornecedor || '',
          unidade: unidFinal,
          qtdPorApresentacao: apresFinal,
        };
      }

      // Movimentação atômica no servidor (bloqueio exclusivo + reafirmação real do saldo)
      const { data } = await fetchSupabaseJson<any>(
        '/produtos/movimentar',
        {
          method: 'POST',
          body: JSON.stringify({
            operacao: 'entrada',
            movimentos: [
              {
                id: produtoIdAlvo,
                quantidade: qtdEntrada,
                produtoPatch,
              },
            ],
            audit: {
              type: 'entrada',
              movimento: 'entrada',
              produtoId: produtoIdAlvo,
              quantidade: qtdEntrada,
              quantidadeAnterior: saldoAnteriorEstimado,
              quantidadeAtual: Number((saldoAnteriorEstimado + qtdEntrada).toFixed(4)),
              justificativa: movObservacao || 'Entrada registrada via gerenciamento do grupo',
              itens: [
                {
                  id: produtoIdAlvo,
                  nome: String(produtoPatch.nome || itemSelecionado.nome || ''),
                  codigo: String(produtoPatch.codigo || itemSelecionado.codigo || ''),
                  quantidade: qtdEntrada,
                  unidade: unidFinal,
                  lote: String(produtoPatch.lote || ''),
                  validade: String(produtoPatch.validade || ''),
                  qtdPorApresentacao: apresFinal,
                },
              ],
            },
          }),
        },
        { retries: 2, timeoutMs: 20_000 },
      );

      const resItem = Array.isArray(data?.resultados) ? data.resultados[0] : null;
      if (!data?.ok || !resItem) {
        throw new Error(data?.error || 'O servidor não confirmou a entrada no estoque.');
      }
      const saldoAtual = Number(resItem.saldoAtual ?? 0);
      const saldoConfirmado = Number(resItem.saldoConfirmado ?? resItem.saldoAtual ?? 0);
      if (resItem.verificado === false || !Number.isFinite(saldoConfirmado) || Math.abs(saldoConfirmado - saldoAtual) > 0.0001) {
        throw new Error('Divergência detectada ao reafirmar a entrada no servidor.');
      }

      const produtoConfirmado = (resItem.produto && typeof resItem.produto === 'object'
        ? { ...resItem.produto, qtdDisponivel: saldoConfirmado }
        : {
            ...(prodIndex >= 0 ? novaLista[prodIndex] : {}),
            ...produtoPatch,
            id: produtoIdAlvo,
            qtdDisponivel: saldoConfirmado,
          }) as ProdutoGrupoItem;

      if (prodIndex >= 0) {
        novaLista[prodIndex] = produtoConfirmado;
      } else {
        novaLista.push(produtoConfirmado);
      }

      salvarProdutosLocalStorageSeguro(novaLista);
      setProdutosLocais(novaLista);

      // Disparar sincronização
      window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
      window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      if (onProdutosAtualizados) void onProdutosAtualizados(novaLista);

      setFeedback({
        tipo: 'sucesso',
        texto: `Entrada de ${qtdEntrada} ${unidFinal} de "${itemSelecionado.nome}" registrada com sucesso!`,
      });
      setSubModalTipo(null);
      setItemSelecionado(null);
    } catch (e: any) {
      setProdutosLocais(listaAnterior);
      setFeedback({
        tipo: 'erro',
        texto: e?.data?.error || e?.message || 'Falha ao salvar entrada no servidor. Tente novamente.',
      });
    } finally {
      setSalvandoMov(false);
    }
  };

  // Confirmar Saída
  const handleConfirmarSaida = async () => {
    if (!itemSelecionado) return;
    const qtdSaida = Number(movQtd);
    if (!Number.isFinite(qtdSaida) || qtdSaida <= 0) {
      setFeedback({ tipo: 'erro', texto: 'A quantidade de saída deve ser maior que zero.' });
      return;
    }
    if (qtdSaida > itemSelecionado.qtdDisponivel) {
      setFeedback({
        tipo: 'erro',
        texto: `Quantidade indisponível. Saldo atual: ${itemSelecionado.qtdDisponivel} ${itemSelecionado.unidade}.`,
      });
      return;
    }

    setSalvandoMov(true);
    const listaAnterior = [...produtosLocais];
    try {
      let novaLista = [...produtosLocais];
      const prodIndex = localizarIndiceProduto(novaLista, itemSelecionado);

      if (prodIndex < 0) {
        throw new Error('Produto não localizado na lista de estoque para registrar a saída.');
      }

      const prod = novaLista[prodIndex];
      const saldoAnterior = Number(prod.qtdDisponivel) || 0;
      if (qtdSaida > saldoAnterior) {
        throw new Error(`Quantidade indisponível. Saldo atual: ${saldoAnterior} ${prod.unidade || itemSelecionado.unidade}.`);
      }

      const novaQtdEstimada = Number(Math.max(0, saldoAnterior - qtdSaida).toFixed(4));

      const { data } = await fetchSupabaseJson<any>(
        '/produtos/movimentar',
        {
          method: 'POST',
          body: JSON.stringify({
            operacao: 'saida',
            movimentos: [
              {
                id: prod.id,
                quantidade: qtdSaida,
              },
            ],
            audit: {
              type: 'movimentacao',
              movimento: 'saida',
              produtoId: prod.id,
              quantidade: qtdSaida,
              quantidadeAnterior: saldoAnterior,
              quantidadeAtual: novaQtdEstimada,
              justificativa: `${movMotivo}: ${movObservacao || 'Saída via grupo'}`,
              itens: [
                {
                  id: prod.id,
                  nome: prod.nome,
                  codigo: prod.codigo,
                  lote: prod.lote,
                  validade: prod.validade,
                  unidade: prod.unidade || itemSelecionado.unidade,
                  quantidade: qtdSaida,
                  quantidadeAnterior: saldoAnterior,
                  quantidadeAtual: novaQtdEstimada,
                },
              ],
            },
          }),
        },
        { retries: 2, timeoutMs: 20_000 },
      );

      const resItem = Array.isArray(data?.resultados) ? data.resultados[0] : null;
      if (!data?.ok || !resItem) {
        throw new Error(data?.error || 'O servidor não confirmou a saída no estoque.');
      }
      const saldoAtual = Number(resItem.saldoAtual ?? 0);
      const saldoConfirmado = Number(resItem.saldoConfirmado ?? resItem.saldoAtual ?? 0);
      if (resItem.verificado === false || !Number.isFinite(saldoConfirmado) || Math.abs(saldoConfirmado - saldoAtual) > 0.0001) {
        throw new Error('Divergência detectada ao reafirmar a saída no servidor.');
      }

      const produtoAtualizado = (resItem.produto && typeof resItem.produto === 'object'
        ? { ...resItem.produto, qtdDisponivel: saldoConfirmado }
        : { ...prod, qtdDisponivel: saldoConfirmado }) as ProdutoGrupoItem;
      novaLista[prodIndex] = produtoAtualizado;

      salvarProdutosLocalStorageSeguro(novaLista);
      setProdutosLocais(novaLista);

      window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
      window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      if (onProdutosAtualizados) void onProdutosAtualizados(novaLista);

      setFeedback({
        tipo: 'sucesso',
        texto: `Saída de ${qtdSaida} ${itemSelecionado.unidade} de "${itemSelecionado.nome}" registrada com sucesso!`,
      });
      setSubModalTipo(null);
      setItemSelecionado(null);
    } catch (e: any) {
      setProdutosLocais(listaAnterior);
      setFeedback({
        tipo: 'erro',
        texto: e?.data?.error || e?.message || 'Falha ao salvar saída no servidor. Tente novamente.',
      });
    } finally {
      setSalvandoMov(false);
    }
  };

  // Confirmar Alteração de Cadastro
  const handleConfirmarEdicaoCadastro = async () => {
    if (!itemSelecionado) return;
    const nomeLimpo = editNome.trim();
    if (!nomeLimpo) {
      setFeedback({ tipo: 'erro', texto: 'O nome do produto não pode ficar em branco.' });
      return;
    }

    setSalvandoEdit(true);
    const listaAnterior = [...produtosLocais];
    try {
      const qtdPorApresFinal = Math.max(1, Number(editQtdPorApresentacao) || 1);
      const unidConteudoFinal = (editUnidadesPorConteudo || 'UN').trim().toUpperCase();
      const apresentacaoFinal = editApresentacao.trim() || `${qtdPorApresFinal} ${unidConteudoFinal}`;

      // 1. Atualiza na lista de produtos físicos
      let novaListaProdutos = [...produtosLocais];
      const prodIndex = localizarIndiceProduto(novaListaProdutos, itemSelecionado);

      if (prodIndex >= 0) {
        const prodOriginal = novaListaProdutos[prodIndex];
        const produtoEditado = {
          ...prodOriginal,
          nome: nomeLimpo,
          codigo: editCodigo.trim() || prodOriginal.codigo,
          grupoId: editGrupoId || undefined,
          classificacao: editClassificacao.trim() || undefined,
          unidade: editUnidade.trim().toUpperCase() || 'UN',
          qtdPorApresentacao: qtdPorApresFinal,
          unidadesPorConteudo: unidConteudoFinal,
          apresentacao: apresentacaoFinal,
          localizacao: editLocalizacao.trim() || prodOriginal.localizacao,
          ...(prodOriginal.nfeDetails
            ? {
                nfeDetails: {
                  ...prodOriginal.nfeDetails,
                  nome: nomeLimpo,
                  codigo: editCodigo.trim() || prodOriginal.nfeDetails.codigo,
                  grupoId: editGrupoId || undefined,
                  classificacao: editClassificacao.trim() || undefined,
                  unidade: editUnidade.trim().toUpperCase() || 'UN',
                  qtdPorApresentacao: qtdPorApresFinal,
                  unidadesPorConteudo: unidConteudoFinal,
                },
              }
            : {}),
        };
        novaListaProdutos[prodIndex] = produtoEditado;

        await fetchSupabaseJson(
          '/produtos/lote',
          {
            method: 'POST',
            body: JSON.stringify({ produtos: [produtoEditado], preservarSaldoServidor: true }),
          },
          { retries: 2, timeoutMs: 20_000 },
        );

        salvarProdutosLocalStorageSeguro(novaListaProdutos);
        setProdutosLocais(novaListaProdutos);
      }

      // 2. Atualiza no catálogo de configurações
      let novosItensCatalogo = [...itensCatalogoLocais];
      const catIndex = novosItensCatalogo.findIndex(
        (it) => it.id === itemSelecionado.id || (it.codigo && it.codigo === itemSelecionado.codigo) || (it.produto && it.produto === itemSelecionado.nome),
      );

      if (catIndex >= 0) {
        novosItensCatalogo[catIndex] = {
          ...novosItensCatalogo[catIndex],
          produto: nomeLimpo,
          codigo: editCodigo.trim() || novosItensCatalogo[catIndex].codigo,
          grupoId: editGrupoId || undefined,
          classificacao: editClassificacao.trim() || novosItensCatalogo[catIndex].classificacao,
          unidade: editUnidade.trim().toUpperCase() || 'UN',
          qtdPorApresentacao: qtdPorApresFinal,
          unidadesPorConteudo: unidConteudoFinal,
          apresentacao: apresentacaoFinal,
          localizacao: editLocalizacao.trim() || novosItensCatalogo[catIndex].localizacao,
        };
      } else if (editGrupoId) {
        novosItensCatalogo.push({
          id: `item_${Date.now()}`,
          codigo: editCodigo.trim() || itemSelecionado.codigo,
          produto: nomeLimpo,
          grupoId: editGrupoId,
          classificacao: editClassificacao.trim(),
          unidade: editUnidade.trim().toUpperCase() || 'UN',
          localizacao: editLocalizacao.trim(),
          apresentacao: apresentacaoFinal,
          categoria: 'Geral',
          fornecedor: itemSelecionado.fornecedor || '',
          qtd: 0,
          qtdPorApresentacao: qtdPorApresFinal,
          unidadesPorConteudo: unidConteudoFinal,
          observacoes: '',
        });
      }

      setItensCatalogoLocais(novosItensCatalogo);
      const confRes = await salvarConfiguracoesEstoque(novosItensCatalogo, gruposDisponiveis, classificacoesDisponiveis).catch(() => null);
      if (confRes?.configuracao && onConfiguracaoAtualizada) {
        void onConfiguracaoAtualizada(confRes.configuracao);
      }

      // Eventos globais
      window.dispatchEvent(new CustomEvent('catalogo_configuracoes_atualizado'));
      window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado'));
      window.dispatchEvent(new CustomEvent('estoque_atualizado'));
      if (onProdutosAtualizados) void onProdutosAtualizados(novaListaProdutos);

      setFeedback({
        tipo: 'sucesso',
        texto: `Cadastro do item "${nomeLimpo}" atualizado com sucesso!`,
      });
      setSubModalTipo(null);
      setItemSelecionado(null);
    } catch (e: any) {
      setProdutosLocais(listaAnterior);
      setFeedback({ tipo: 'erro', texto: e?.data?.error || e?.message || 'Falha ao atualizar cadastro do item.' });
    } finally {
      setSalvandoEdit(false);
    }
  };

  if (!grupo) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby="dialog-itens-grupo-desc" className="sm:max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden bg-white rounded-2xl shadow-2xl border border-[#E5E8F0]">
        <DialogHeader className="sr-only">
          <DialogTitle>Itens do grupo {grupo.nome}</DialogTitle>
          <DialogDescription id="dialog-itens-grupo-desc">
            Lista de itens vinculados ao grupo {grupo.nome}, com opções de alteração cadastral, entrada e saída.
          </DialogDescription>
        </DialogHeader>
        {/* Cabeçalho */}
        <div className="px-6 py-5 border-b border-[#E5E8F0] bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EEF2FF] text-[#4169E1] border border-[#C7D2FE]">
                  Grupo de Estoque
                </span>
                {grupo.classificacao && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200">
                    🏷️ {grupo.classificacao}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Estoque Mínimo: {grupo.estoqueMinimo} {grupo.unidade || 'UN'}
                </span>
              </div>
              <h2 className="text-xl font-bold text-gray-900 mt-2 flex items-center gap-2">
                <span>📁 {grupo.nome}</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Gerencie todos os itens associados a este grupo, altere cadastros e realize movimentações de entrada ou saída.
              </p>
            </div>
          </div>

          {/* Feedback */}
          {feedback && (
            <div
              className={`mt-3 px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between border ${
                feedback.tipo === 'sucesso'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <span>{feedback.texto}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-xs opacity-70 hover:opacity-100 ml-2"
              >
                ✕
              </button>
            </div>
          )}

          {/* Busca rápida */}
          <div className="mt-4">
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Buscar itens deste grupo por nome, código ou classificação..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-white border border-[#E5E8F0] rounded-xl text-sm focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none shadow-xs"
              />
            </div>
          </div>
        </div>

        {/* Corpo com a listagem de itens */}
        <div className="p-6 overflow-y-auto flex-1 space-y-3 bg-[#F8F9FC]">
          {itensDoGrupo.length === 0 ? (
            /* Painel: Nenhum item vinculado a este grupo com botão Dar Entrada ao centro */
            <div className="bg-white rounded-2xl border border-dashed border-[#D7DDEA] p-8 text-center space-y-4 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-2xl mx-auto shadow-xs border border-amber-200">
                📦
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-gray-900">
                  Nenhum item vinculado a este grupo
                </h3>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Os produtos podem ser vinculados a este grupo na entrada da NF-e, por palavras-chave ou editando o cadastro do produto.
                </p>
              </div>

              {/* Botão ao centro solicitado pelo usuário para dar a entrada */}
              <div className="pt-2 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => abrirEntradaGrupo()}
                  disabled={!canManageStock}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition shadow-sm cursor-pointer disabled:bg-gray-300 disabled:cursor-not-allowed"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                  </svg>
                  Dar entrada
                </button>
              </div>
            </div>
          ) : estaZerado ? (
            /* Painel de Estado Zerado: possui itens vinculados mas com saldo 0 */
            <div className="bg-white rounded-2xl border border-dashed border-[#D7DDEA] p-8 text-center space-y-4 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-2xl mx-auto shadow-xs border border-amber-200">
                📦
              </div>
              <div className="space-y-1">
                <span className="inline-block px-3 py-1 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-full mb-1">
                  Estoque Zerado (0 {grupo.unidade || 'UN'})
                </span>
                <h3 className="text-base font-bold text-gray-900">
                  Nenhum item com saldo disponível para este grupo
                </h3>
                <p className="text-xs text-gray-500 max-w-md mx-auto">
                  Este grupo possui itens cadastrados, porém todos estão atualmente com saldo zerado. Dê entrada para reabastecer o estoque.
                </p>
              </div>

              {/* Botão ao centro */}
              <div className="pt-2 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => abrirEntradaGrupo(itensZerados[0])}
                  disabled={!canManageStock}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition shadow-sm cursor-pointer disabled:bg-gray-300 disabled:cursor-not-allowed"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                  </svg>
                  Dar entrada
                </button>
              </div>

              {/* Se existirem registros cadastrados que ficaram zerados, permite ver/reabastecer */}
              {itensZerados.length > 0 && (
                <div className="mt-4 pt-4 border-t border-gray-100 text-left">
                  <button
                    type="button"
                    onClick={() => setMostrarZerados((prev) => !prev)}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-800 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <span>{mostrarZerados ? '▼ Ocultar' : '▶ Ver'} registros com saldo zerado deste grupo ({itensZerados.length})</span>
                  </button>
                  {mostrarZerados && (
                    <div className="mt-3 space-y-2">
                      {itensZeradosFiltrados.map((item) => (
                        <div key={item.id} className="bg-gray-50/80 rounded-xl border border-gray-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-gray-200 text-gray-700">
                                {item.codigo || 'S/C'}
                              </span>
                              <p className="font-semibold text-gray-800">{item.nome}</p>
                            </div>
                            <div className="flex items-center gap-2 text-gray-400 text-[11px] mt-1 flex-wrap">
                              {item.lote && <span>Lote: {item.lote}</span>}
                              {item.validade && <span>Validade: {item.validade}</span>}
                              {item.fornecedor && <span>Fornecedor: {item.fornecedor}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 justify-end">
                            <span className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 font-bold text-[11px]">
                              0 {item.unidade} (Zerado)
                            </span>
                            <button
                              type="button"
                              onClick={() => abrirEntrada(item)}
                              disabled={!canManageStock}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-200 text-white rounded-lg text-xs font-semibold transition cursor-pointer"
                            >
                              + Entrada
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirEditar(item)}
                              disabled={!canManageStock}
                              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-lg text-xs font-medium transition cursor-pointer"
                            >
                              Editar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : itensFiltrados.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5E8F0] p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-xl mx-auto font-bold">
                🔍
              </div>
              <h3 className="text-base font-semibold text-gray-900">
                Nenhum item com estoque corresponde à busca
              </h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Tente pesquisar por outro termo ou limpe o campo de busca.
              </p>
            </div>
          ) : (
            <>
              {itensFiltrados.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-xl border border-[#E5E8F0] p-4 shadow-xs hover:border-[#C7D2FE] hover:shadow-sm transition flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  {/* Dados do item */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                        {item.codigo || 'S/C'}
                      </span>
                      {item.classificacao && (
                        <span className="text-xs text-gray-500 font-medium bg-[#F5F7FB] px-2 py-0.5 rounded border border-[#E5E8F0]">
                          {item.classificacao}
                        </span>
                      )}
                      {item.origem === 'catalogo' && (
                        <span className="text-[10px] font-semibold bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200">
                          Catálogo (Sem estoque físico)
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm font-bold text-gray-900 mt-1 truncate" title={item.nome}>
                      {item.nome}
                    </h4>

                    <div className="flex items-center gap-3 text-xs text-gray-500 mt-1.5 flex-wrap">
                      {item.lote && <span>Lote: <strong className="text-gray-700">{item.lote}</strong></span>}
                      {item.validade && <span>Validade: <strong className="text-gray-700">{item.validade}</strong></span>}
                      <span>
                        Apresentação:{' '}
                        <strong className="text-gray-800">
                          {item.apresentacao || `${item.qtdPorApresentacao || 1} ${item.unidadesPorConteudo || item.unidade || 'UN'}`}
                        </strong>
                      </span>
                      {item.localizacao && <span>Local: <strong className="text-gray-700">{item.localizacao}</strong></span>}
                      {item.fornecedor && <span>Fornecedor: <span className="text-gray-600 truncate max-w-[200px] inline-block align-bottom">{item.fornecedor}</span></span>}
                    </div>
                  </div>

                  {/* Saldo e Ações */}
                  <div className="flex items-center gap-4 shrink-0 flex-wrap justify-between md:justify-end">
                    {/* Badge de Saldo */}
                    <div className="text-right">
                      <div className="flex items-center gap-1.5 justify-end">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-sm font-bold ${
                          item.qtdDisponivel <= (grupo.estoqueMinimo || 1)
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}>
                          {item.qtdDisponivel} {item.unidade}
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {item.qtdReservada ? `Reservado: ${item.qtdReservada} ${item.unidade}` : 'Disponível em estoque'}
                      </p>
                    </div>

                    {/* Botões de Ação */}
                    <div className="flex items-center gap-1.5">
                      {/* Botão Entrada */}
                      <button
                        type="button"
                        onClick={() => abrirEntrada(item)}
                        disabled={!canManageStock}
                        title="Registrar entrada de estoque deste item"
                        className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-200 text-white rounded-lg text-xs font-semibold transition shadow-xs"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                        </svg>
                        Entrada
                      </button>

                      {/* Botão Saída */}
                      <button
                        type="button"
                        onClick={() => abrirSaida(item)}
                        disabled={!canManageStock || item.qtdDisponivel <= 0}
                        title={item.qtdDisponivel <= 0 ? 'Item sem saldo disponível' : 'Registrar saída de estoque'}
                        className="flex items-center gap-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:hover:bg-rose-600 text-white rounded-lg text-xs font-semibold transition shadow-xs cursor-pointer disabled:cursor-not-allowed"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M20 12H4" />
                        </svg>
                        Saída
                      </button>

                      {/* Botão Alterar Cadastro */}
                      <button
                        type="button"
                        onClick={() => abrirEditar(item)}
                        disabled={!canManageStock}
                        title="Alterar cadastro do item (grupo, nome, código, classificação)"
                        className="flex items-center gap-1 px-3 py-1.5 bg-[#F5F7FB] hover:bg-[#EEF2FF] text-[#4169E1] border border-[#E5E8F0] hover:border-[#C7D2FE] rounded-lg text-xs font-semibold transition"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                        Editar Cadastro
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Se existirem itens zerados no mesmo grupo que possui outros itens ativos */}
              {itensZerados.length > 0 && (
                <div className="mt-4 pt-4 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={() => setMostrarZerados((prev) => !prev)}
                    className="text-xs font-medium text-gray-500 hover:text-gray-800 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <span>{mostrarZerados ? '▼ Ocultar' : '▶ Ver'} itens esgotados / sem saldo ({itensZerados.length})</span>
                  </button>
                  {mostrarZerados && (
                    <div className="mt-2 space-y-2">
                      {itensZeradosFiltrados.map((item) => (
                        <div key={item.id} className="bg-white/70 rounded-xl border border-dashed border-gray-200 p-3 flex items-center justify-between gap-3 text-xs opacity-75 hover:opacity-100 transition">
                          <div>
                            <span className="font-mono text-[11px] text-gray-500">{item.codigo || 'S/C'}</span> • <span className="font-medium text-gray-700">{item.nome}</span>
                            <span className="text-gray-500 ml-2">
                              (Apres.: <strong className="text-gray-700">{item.apresentacao || `${item.qtdPorApresentacao || 1} ${item.unidadesPorConteudo || item.unidade || 'UN'}`}</strong>)
                            </span>
                            {item.lote && <span className="text-gray-400 text-[11px] ml-2">Lote: {item.lote}</span>}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-red-600 font-bold bg-red-50 px-2 py-0.5 rounded">0 {item.unidade}</span>
                            <button
                              type="button"
                              onClick={() => abrirEntrada(item)}
                              className="px-2 py-0.5 bg-emerald-600 text-white rounded text-xs font-semibold"
                            >
                              + Entrada
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Rodapé do Modal Principal */}
        <div className="px-6 py-3.5 bg-white border-t border-[#E5E8F0] flex items-center justify-between text-xs text-gray-500">
          <p>
            {itensDoGrupo.length === 0 ? (
              <span>Total: <strong>0</strong> itens no grupo • <strong>0 {unidadeRodape}</strong> em estoque</span>
            ) : estaZerado ? (
              <span className="text-red-500 font-medium">Grupo zerado • 0 {unidadeRodape} em estoque</span>
            ) : (
              <span>
                Total: <strong>{itensComEstoque.length}</strong> {itensComEstoque.length === 1 ? 'item com estoque' : 'itens com estoque'} • <strong>{totalDisponivel} {unidadeRodape}</strong> disponíveis
              </span>
            )}
          </p>
        </div>
      </DialogContent>

      {/* Submodal de ENTRADA */}
      {subModalTipo === 'entrada' && itemSelecionado && (
        <Dialog open={true} onOpenChange={() => setSubModalTipo(null)}>
          <DialogContent className="sm:max-w-md bg-white rounded-2xl shadow-xl">
            <DialogHeader>
              <div className="flex items-center gap-2 text-emerald-700">
                <span className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center font-bold text-sm">
                  📥
                </span>
                <DialogTitle>Registrar Entrada no Estoque</DialogTitle>
              </div>
              <DialogDescription>
                Adicione saldo ao produto <strong>{itemSelecionado.nome}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="bg-[#F8F9FC] p-3 rounded-xl border border-[#E5E8F0] text-xs space-y-1">
                <p><strong>Item:</strong> {itemSelecionado.nome}</p>
                <p><strong>Código:</strong> {itemSelecionado.codigo || 'S/C'}</p>
                <p><strong>Saldo atual:</strong> {itemSelecionado.qtdDisponivel} {movUnidade || itemSelecionado.unidade}</p>
              </div>

              {/* Quantidade a adicionar e Unidade de medida */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Quantidade a adicionar *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={movQtd}
                    onChange={(e) => setMovQtd(Math.max(1, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-sm font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                    autoFocus
                  />
                  <div className="flex gap-1 mt-2 flex-wrap">
                    {[1, 5, 10, 20, 50, 100].map((qtdRapida) => (
                      <button
                        key={qtdRapida}
                        type="button"
                        onClick={() => setMovQtd(qtdRapida)}
                        className="px-2 py-1 text-xs font-medium rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition cursor-pointer"
                      >
                        +{qtdRapida}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Unidade de medida *
                  </label>
                  <UnidadeMedidaInput
                    aria-label="Unidade de medida do produto"
                    value={movUnidade}
                    onChange={(val) => setMovUnidade(val)}
                    placeholder="Ex: UN, CX, ML, L, KG"
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-sm font-semibold text-gray-900 bg-white outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Quantidade por Apresentação */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Quantidade por apresentação (unidades por embalagem)
                </label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={movQtdPorApresentacao}
                  onChange={(e) => setMovQtdPorApresentacao(Math.max(1, Number(e.target.value) || 1))}
                  placeholder="Ex: 1 para UN avulsa, 100 para CX com 100"
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  {movQtdPorApresentacao > 1 ? (
                    <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block">
                      Total: {movQtd} {movUnidade || 'embalagens'} × {movQtdPorApresentacao} = {movQtd * movQtdPorApresentacao} unidades básicas
                    </span>
                  ) : (
                    <span>1 unidade básica por embalagem de {movUnidade || 'UN'}.</span>
                  )}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Lote (Opcional)</label>
                  <input
                    type="text"
                    value={movLote}
                    onChange={(e) => setMovLote(e.target.value)}
                    placeholder="Ex: LOTE-123"
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Validade (Opcional)</label>
                  <input
                    type="date"
                    value={movValidade}
                    onChange={(e) => setMovValidade(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Localização (Opcional)</label>
                <input
                  type="text"
                  value={movLocalizacao}
                  onChange={(e) => setMovLocalizacao(e.target.value)}
                  placeholder="Ex: Prateleira B2, Geladeira 1"
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Observação / Motivo</label>
                <input
                  type="text"
                  value={movObservacao}
                  onChange={(e) => setMovObservacao(e.target.value)}
                  placeholder="Ex: Reposição rápida / entrada avulsa"
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E8F0]">
              <button
                type="button"
                onClick={() => setSubModalTipo(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-xl transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarEntrada}
                disabled={salvandoMov || movQtd <= 0}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition shadow-xs flex items-center gap-1.5"
              >
                {salvandoMov ? 'Salvando...' : 'Confirmar Entrada'}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Submodal de SAÍDA */}
      {subModalTipo === 'saida' && itemSelecionado && (
        <Dialog open={true} onOpenChange={() => setSubModalTipo(null)}>
          <DialogContent className="sm:max-w-md bg-white rounded-2xl shadow-xl">
            <DialogHeader>
              <div className="flex items-center gap-2 text-rose-700">
                <span className="w-7 h-7 rounded-lg bg-rose-100 flex items-center justify-center font-bold text-sm">
                  📤
                </span>
                <DialogTitle>Registrar Saída do Estoque</DialogTitle>
              </div>
              <DialogDescription>
                Dê baixa de saldo no produto <strong>{itemSelecionado.nome}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="bg-[#F8F9FC] p-3 rounded-xl border border-[#E5E8F0] text-xs space-y-1">
                <p><strong>Item:</strong> {itemSelecionado.nome}</p>
                <p><strong>Saldo Disponível:</strong> <span className="font-bold text-rose-700">{itemSelecionado.qtdDisponivel} {itemSelecionado.unidade}</span></p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Quantidade a baixar ({itemSelecionado.unidade}) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={itemSelecionado.qtdDisponivel}
                  step="any"
                  value={movQtd}
                  onChange={(e) => setMovQtd(Math.min(itemSelecionado.qtdDisponivel, Math.max(1, Number(e.target.value) || 0)))}
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-sm font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
                  autoFocus
                />
                <div className="flex gap-1.5 mt-2">
                  {[1, 2, 5, 10].filter((q) => q <= itemSelecionado.qtdDisponivel).map((qtdRapida) => (
                    <button
                      key={qtdRapida}
                      type="button"
                      onClick={() => setMovQtd(qtdRapida)}
                      className="px-2 py-1 text-xs font-medium rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition"
                    >
                      -{qtdRapida}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setMovQtd(itemSelecionado.qtdDisponivel)}
                    className="px-2 py-1 text-xs font-bold rounded-lg bg-red-100 text-red-800 border border-red-300 hover:bg-red-200 transition ml-auto"
                  >
                    Baixar Total ({itemSelecionado.qtdDisponivel})
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Motivo da Saída *</label>
                <select
                  value={movMotivo}
                  onChange={(e) => setMovMotivo(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs font-medium text-gray-800 outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 bg-white"
                >
                  <option value="uso_interno">Uso Interno / Consumo</option>
                  <option value="ajuste_estoque">Ajuste de Estoque / Inventário</option>
                  <option value="descarte">Descarte / Vencido / Avaria</option>
                  <option value="envio_unidade">Envio para Unidade</option>
                  <option value="outro">Outro motivo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Observações adicionais</label>
                <input
                  type="text"
                  value={movObservacao}
                  onChange={(e) => setMovObservacao(e.target.value)}
                  placeholder="Ex: Baixa para procedimento ambulatorial"
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E8F0]">
              <button
                type="button"
                onClick={() => setSubModalTipo(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-xl transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarSaida}
                disabled={salvandoMov || movQtd <= 0 || movQtd > itemSelecionado.qtdDisponivel}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition shadow-xs flex items-center gap-1.5"
              >
                {salvandoMov ? 'Salvando...' : 'Confirmar Saída'}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Submodal de EDITAR CADASTRO */}
      {subModalTipo === 'editar' && itemSelecionado && (
        <Dialog open={true} onOpenChange={() => setSubModalTipo(null)}>
          <DialogContent className="sm:max-w-lg bg-white rounded-2xl shadow-xl">
            <DialogHeader>
              <div className="flex items-center gap-2 text-[#4169E1]">
                <span className="w-7 h-7 rounded-lg bg-[#EEF2FF] flex items-center justify-center font-bold text-sm">
                  ✏️
                </span>
                <DialogTitle>Alterar Cadastro do Item</DialogTitle>
              </div>
              <DialogDescription>
                Atualize o grupo, nome, código e classificação deste produto.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {/* Seleção do Grupo Vinculado */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Grupo Vinculado *
                </label>
                <select
                  value={editGrupoId}
                  onChange={(e) => setEditGrupoId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs font-semibold text-indigo-900 bg-indigo-50/50 outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                >
                  <option value="">Sem grupo (Desvincular)</option>
                  {gruposDisponiveis.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nome} {g.classificacao ? `(${g.classificacao})` : ''}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-gray-500 mt-1">
                  Você pode transferir este item para outro grupo ou mantê-lo neste grupo.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nome do Item *</label>
                <input
                  type="text"
                  value={editNome}
                  onChange={(e) => setEditNome(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-sm font-medium text-gray-900 outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                  placeholder="Nome completo do item"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Código</label>
                  <input
                    type="text"
                    value={editCodigo}
                    onChange={(e) => setEditCodigo(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs font-mono outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                    placeholder="Ex: MAT-001"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Classificação</label>
                  <select
                    value={editClassificacao}
                    onChange={(e) => setEditClassificacao(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] bg-white"
                  >
                    <option value="">Selecione a classificação...</option>
                    {classificacoesDisponiveis.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-unidade" className="block text-xs font-semibold text-gray-700 mb-1">
                    Unidade de Medida (Embalagem) *
                  </label>
                  <UnidadeMedidaInput
                    id="edit-unidade"
                    aria-label="Unidade de Medida (Embalagem)"
                    value={editUnidade}
                    onChange={(val) => setEditUnidade(val)}
                    placeholder="Ex: UN, CX, KT, FR, PCT"
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Localização no Estoque</label>
                  <input
                    type="text"
                    value={editLocalizacao}
                    onChange={(e) => setEditLocalizacao(e.target.value)}
                    placeholder="Ex: Prateleira 3"
                    className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-xs outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                  />
                </div>
              </div>

              {/* Bloco de Apresentação e Unidade por Conteúdo */}
              <div className="p-3.5 bg-blue-50/50 rounded-2xl border border-blue-100/80 space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                    <span>📦</span> Apresentação e Conteúdo
                  </h5>
                  <span className="text-[11px] font-medium text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-md">
                    1 {editUnidade || 'UN'} = {editQtdPorApresentacao} {editUnidadesPorConteudo || 'UN'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Qtd. por Apresentação *
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      aria-label="Qtd. por Apresentação"
                      value={editQtdPorApresentacao}
                      onChange={(e) => setEditQtdPorApresentacao(Math.max(1, Number(e.target.value) || 1))}
                      placeholder="Ex: 1, 100, 240"
                      className="w-full px-3 py-2 border border-[#E5E8F0] bg-white rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-unidade-conteudo" className="block text-xs font-semibold text-gray-700 mb-1">
                      Unidade por Apresentação *
                    </label>
                    <UnidadeMedidaInput
                      id="edit-unidade-conteudo"
                      aria-label="Unidade por Apresentação"
                      value={editUnidadesPorConteudo}
                      onChange={(val) => setEditUnidadesPorConteudo(val)}
                      placeholder="Ex: ML, UN, G, L, KG"
                      className="w-full px-3 py-2 border border-[#E5E8F0] bg-white rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Descrição da Apresentação (Opcional)
                  </label>
                  <input
                    type="text"
                    value={editApresentacao}
                    onChange={(e) => setEditApresentacao(e.target.value)}
                    placeholder={`Ex: ${editQtdPorApresentacao} ${editUnidadesPorConteudo || 'UN'}`}
                    className="w-full px-3 py-2 border border-[#E5E8F0] bg-white rounded-xl text-xs outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E8F0]">
              <button
                type="button"
                onClick={() => setSubModalTipo(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-xl transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarEdicaoCadastro}
                disabled={salvandoEdit || !editNome.trim()}
                className="px-4 py-2 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition shadow-xs flex items-center gap-1.5"
              >
                {salvandoEdit ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Dialog>
  );
}
