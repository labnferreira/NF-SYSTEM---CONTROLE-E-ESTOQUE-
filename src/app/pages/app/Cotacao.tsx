import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Trash2 } from 'lucide-react';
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
import {
  COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT,
  listarCotacaoPdfBiblioteca,
  sincronizarCotacaoPdfBibliotecaApi,
} from '../../utils/cotacaoPdfBiblioteca';
import {
  COTACAO_PDF_BIBLIOTECA_STATUS_LABEL,
  COTACAO_GRUPOS_STORAGE_KEY,
  COTACAO_SUBGRUPOS_STORAGE_KEY,
  type CotacaoPdfBibliotecaItem,
  type CotacaoSubgrupo,
} from '../../types/cotacao';
import {
  listarConfiguracoesEstoque,
  salvarConfiguracoesEstoque,
  type EstoqueConfiguracao,
  type EstoqueGrupo,
} from '../../utils/estoqueConfiguracoesApi';
import EstoqueGrupoDialog from '../../components/EstoqueGrupoDialog';
import EstoqueGrupoItensModal from '../../components/EstoqueGrupoItensModal';
import {
  calcularResumoGrupos,
  EstoqueGrupoResumo,
  obterCategoriaCanonicaGrupo,
} from '../../utils/estoqueGrupos';
import { fetchSupabaseJson } from '../../utils/supabaseResilience';
import { listarCotacaoFornecedores } from '../../utils/cotacaoFornecedoresApi';
import { getSession } from '../../utils/session';

type ProdutoCotacao = {
  id: string;
  codigo: string;
  nome: string;
  classificacao?: string;
  grupoId?: string;
  unidade?: string;
  uCom?: string;
  qtdDisponivel: number;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  nfeDetails?: {
    qtdPorApresentacao?: number;
    unidadesPorConteudo?: string;
    grupoId?: string;
    unidade?: string;
  };
};

const statusLabel: Record<EstoqueGrupoResumo['status'], string> = {
  ok: 'OK',
  proximo: 'Próximo do mínimo',
  baixo: 'Abaixo do mínimo',
  zerado: 'Sem estoque',
};

const statusClassName: Record<EstoqueGrupoResumo['status'], string> = {
  ok: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  proximo: 'bg-amber-50 text-amber-700 border border-amber-200',
  baixo: 'bg-orange-50 text-orange-700 border border-orange-200',
  zerado: 'bg-red-50 text-red-700 border border-red-200',
};

const criarCotacaoSelecaoDiretaId = () => `cotacao-selecao-direta-${crypto.randomUUID()}`;

const normalizarTextoBusca = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export { obterCategoriaCanonicaGrupo };

export default function Cotacao() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [gruposResumo, setGruposResumo] = useState<EstoqueGrupoResumo[]>([]);
  const [fornecedoresCadastrados, setFornecedoresCadastrados] = useState(0);
  const [pdfsDaCotacao, setPdfsDaCotacao] = useState<CotacaoPdfBibliotecaItem[]>([]);
  const [gruposSelecionadosIds, setGruposSelecionadosIds] = useState<string[]>([]);
  const [termoPesquisa, setTermoPesquisa] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('Todas');
  const [modalQuantidadesAberto, setModalQuantidadesAberto] = useState(false);
  const [quantidadesPorGrupoId, setQuantidadesPorGrupoId] = useState<Record<string, number>>({});
  const [modalNovaCotacaoAberto, setModalNovaCotacaoAberto] = useState(false);
  const [nomeNovaCotacao, setNomeNovaCotacao] = useState('');
  const [erroNovaCotacao, setErroNovaCotacao] = useState<string | null>(null);

  const [configEstoque, setConfigEstoque] = useState<EstoqueConfiguracao | null>(null);
  const [produtosEstoque, setProdutosEstoque] = useState<ProdutoCotacao[]>([]);
  const produtosEstoqueRef = useRef<ProdutoCotacao[]>([]);
  produtosEstoqueRef.current = produtosEstoque;
  const [canManageStock, setCanManageStock] = useState(true);
  const [modalEditarGrupoAberto, setModalEditarGrupoAberto] = useState(false);
  const [grupoEditandoDraft, setGrupoEditandoDraft] = useState<EstoqueGrupo | null>(null);
  const [salvandoGrupo, setSalvandoGrupo] = useState(false);
  const [excluindoGrupo, setExcluindoGrupo] = useState(false);
  const [erroEdicaoGrupo, setErroEdicaoGrupo] = useState<string | null>(null);
  const [modalItensGrupoAberto, setModalItensGrupoAberto] = useState(false);

  const itensGrupoCount = useMemo(() => {
    if (!grupoEditandoDraft?.id) return 0;
    const gId = grupoEditandoDraft.id.trim();
    const gNome = String(grupoEditandoDraft.nome || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    // Lookup de catálogo por código e produto
    const catMap = new Map<string, string>();
    for (const it of configEstoque?.itens || []) {
      const g = String(it.grupoId || '').trim();
      if (g) {
        if (it.codigo) catMap.set(it.codigo.trim().toLowerCase(), g);
        if (it.produto) catMap.set(it.produto.trim().toLowerCase(), g);
      }
    }

    return produtosEstoque.filter((p) => {
      const saldo = Number(p.qtdDisponivel || 0);
      if (saldo <= 0) return false; // Itens zerados não são contabilizados como itens com estoque

      const pGId = String(p.grupoId || '').trim();
      const pCod = String(p.codigo || '').trim().toLowerCase();
      const pNome = String(p.nome || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const catGrupoId = (pCod ? catMap.get(pCod) : undefined) || (pNome ? catMap.get(pNome) : undefined);

      if (pGId && pGId !== gId && pGId.toLowerCase() !== gNome) return false;
      if (catGrupoId && catGrupoId !== gId) return false;

      return pGId === gId || catGrupoId === gId || (pNome && gNome && pNome === gNome);
    }).length;
  }, [grupoEditandoDraft, produtosEstoque, configEstoque?.itens]);

  const [sucessoEdicaoGrupo, setSucessoEdicaoGrupo] = useState<string | null>(null);

  useEffect(() => {
    const carregar = async () => {
      try {
        setLoading(true);
        setErro(null);
        const [{ configuracao, permissions }, { data }] = await Promise.all([
          listarConfiguracoesEstoque(),
          fetchSupabaseJson<{ produtos?: ProdutoCotacao[] }>('/produtos', undefined, { retries: 2 }),
        ]);

        const produtos = Array.isArray(data?.produtos) ? data.produtos : [];
        setConfigEstoque(configuracao);
        setProdutosEstoque(produtos);
        if (permissions && typeof permissions.canManageStock === 'boolean') {
          setCanManageStock(permissions.canManageStock);
        }
        setGruposResumo(calcularResumoGrupos(configuracao, produtos));
      } catch (error) {
        setErro(error instanceof Error ? error.message : 'Não foi possível gerar a lista de cotação.');
        setGruposResumo([]);
      } finally {
        setLoading(false);
      }
    };

    void carregar();

    const handleConfiguracaoAtualizada = (event?: Event) => {
      if ((event as CustomEvent)?.detail?.source === 'cotacao') return;
      const customDetail = (event as CustomEvent)?.detail?.configuracao;
      const eventType = event?.type;

      // Sempre busca /produtos atualizado quando há movimentação de estoque externa
      const recarregarDoServidor = async () => {
        try {
          const [cfgRes, prodRes] = await Promise.all([
            customDetail && Array.isArray(customDetail.grupos) && customDetail.grupos.length > 0
              ? Promise.resolve({ configuracao: customDetail as EstoqueConfiguracao })
              : listarConfiguracoesEstoque(),
            eventType === 'estoque_atualizado' || eventType === 'produtos_estoque_atualizado'
              ? fetchSupabaseJson<{ produtos?: ProdutoCotacao[] }>('/produtos', undefined, { retries: 1 })
              : Promise.resolve({ data: { produtos: produtosEstoqueRef.current } }),
          ]);
          const cfgFinal = cfgRes?.configuracao;
          const produtosFinais = Array.isArray(prodRes?.data?.produtos)
            ? prodRes.data.produtos
            : produtosEstoqueRef.current;
          setProdutosEstoque(produtosFinais);
          if (cfgFinal) {
            setConfigEstoque(cfgFinal);
            setGruposResumo(calcularResumoGrupos(cfgFinal, produtosFinais));
          }
        } catch (errSync) {
          console.warn('[Cotacao] Falha ao sincronizar estoque atualizado:', errSync);
        }
      };

      void recarregarDoServidor();
    };

    window.addEventListener('catalogo_configuracoes_atualizado', handleConfiguracaoAtualizada);
    window.addEventListener('produtos_estoque_atualizado', handleConfiguracaoAtualizada);
    window.addEventListener('estoque_atualizado', handleConfiguracaoAtualizada);
    return () => {
      window.removeEventListener('catalogo_configuracoes_atualizado', handleConfiguracaoAtualizada);
      window.removeEventListener('produtos_estoque_atualizado', handleConfiguracaoAtualizada);
      window.removeEventListener('estoque_atualizado', handleConfiguracaoAtualizada);
    };
  }, []);

  const abrirModalEditarGrupo = (grupoResumo: EstoqueGrupoResumo) => {
    setErroEdicaoGrupo(null);
    const grupoOriginal = configEstoque?.grupos?.find((g) => g.id === grupoResumo.id);
    const unidadeDefinida = String(grupoOriginal?.unidade || '').trim().toUpperCase();
    const unidadeFinal = (unidadeDefinida || grupoResumo.unidade || 'UN').trim().toUpperCase();
    const draft: EstoqueGrupo = grupoOriginal
      ? { ...grupoOriginal, unidade: unidadeFinal }
      : {
          id: grupoResumo.id,
          nome: grupoResumo.nome,
          descricao: grupoResumo.descricao || '',
          classificacao: grupoResumo.classificacao || grupoResumo.categoria || '',
          estoqueMinimo: grupoResumo.estoqueMinimo || 0,
          unidade: unidadeFinal,
          palavrasChave: [],
        };
    setGrupoEditandoDraft(draft);
    setModalEditarGrupoAberto(true);
  };

  const salvarEdicaoGrupo = async () => {
    if (!grupoEditandoDraft) return;

    const nome = String(grupoEditandoDraft.nome || '').trim();
    const descricao = String(grupoEditandoDraft.descricao || '').trim();
    const classificacao = String(grupoEditandoDraft.classificacao || '').trim();
    const estoqueMinimo = Math.max(0, Number(grupoEditandoDraft.estoqueMinimo || 0));

    if (nome.length < 2) {
      setErroEdicaoGrupo('Informe um nome de grupo com pelo menos 2 caracteres.');
      return;
    }

    const outrosGrupos = (configEstoque?.grupos || []).filter((g) => g.id !== grupoEditandoDraft.id);
    if (
      outrosGrupos.some(
        (g) => String(g.nome || '').trim().toLowerCase() === nome.toLowerCase(),
      )
    ) {
      setErroEdicaoGrupo('Já existe outro grupo cadastrado com esse nome.');
      return;
    }

    try {
      setSalvandoGrupo(true);
      setErroEdicaoGrupo(null);

      const novaUnidade = grupoEditandoDraft.unidade ? String(grupoEditandoDraft.unidade).trim().toUpperCase() : 'UN';

      const grupoAtualizado: EstoqueGrupo = {
        ...grupoEditandoDraft,
        nome,
        descricao: descricao || undefined,
        classificacao: classificacao || undefined,
        estoqueMinimo,
        unidade: novaUnidade,
        palavrasChave: grupoEditandoDraft.palavrasChave || [],
      };

      const gruposAtuais = configEstoque?.grupos || [];
      const grupoExiste = gruposAtuais.some((g) => g.id === grupoEditandoDraft.id);
      const novosGrupos = grupoExiste
        ? gruposAtuais.map((g) => (g.id === grupoEditandoDraft.id ? grupoAtualizado : g))
        : [...gruposAtuais, grupoAtualizado];

      // Sincroniza todos os itens do catálogo vinculados a este grupo com a nova unidade
      const itensAtuais = configEstoque?.itens || [];
      const itensAtualizados = itensAtuais.map((it) => {
        const pertenceAoGrupo = it.grupoId === grupoAtualizado.id || (it.produto && it.produto.trim().toLowerCase() === nome.toLowerCase());
        if (pertenceAoGrupo) {
          return { ...it, grupoId: grupoAtualizado.id, unidade: novaUnidade };
        }
        return it;
      });
      const classificacoes = configEstoque?.classificacoes || [];

      const response = await salvarConfiguracoesEstoque(itensAtualizados, novosGrupos, classificacoes);
      const gruposRemotos = response.configuracao?.grupos || novosGrupos;
      const gruposAtualizados = gruposRemotos.map((gRemoto) => {
        if (gRemoto.id === grupoAtualizado.id) {
          return { ...gRemoto, unidade: novaUnidade };
        }
        const gEnviado = novosGrupos.find((g) => g.id === gRemoto.id);
        return {
          ...gRemoto,
          unidade: (gRemoto.unidade || gEnviado?.unidade || 'UN').trim().toUpperCase(),
        };
      });

      const configAtualizada: EstoqueConfiguracao = {
        matrizSlug: response.configuracao?.matrizSlug || configEstoque?.matrizSlug || '',
        updatedAt: response.configuracao?.updatedAt || new Date().toISOString(),
        itens: response.configuracao?.itens || itensAtualizados,
        grupos: gruposAtualizados,
        classificacoes: response.configuracao?.classificacoes || classificacoes,
      };

      // Atualiza a unidade nos produtos vinculados a esse grupo
      const produtosModificados: ProdutoCotacao[] = [];
      const produtosAtualizados = produtosEstoque.map((p) => {
        const item = (configEstoque?.itens || []).find((it) => it.codigo === p.codigo || it.produto === p.nome);
        const grupoId = item?.grupoId || String(p.grupoId || p.nfeDetails?.grupoId || '').trim();
        const nomeProd = String(p.nome || '').trim().toLowerCase();
        const nomeGrupo = nome.toLowerCase();
        const matchPorNome = nomeProd === nomeGrupo || (nomeGrupo.length >= 4 && nomeProd.includes(nomeGrupo));
        if (grupoId === grupoAtualizado.id || matchPorNome) {
          const atualizado = {
            ...p,
            grupoId: grupoAtualizado.id,
            unidade: novaUnidade,
          };
          produtosModificados.push(atualizado);
          return atualizado;
        }
        return p;
      });

      if (produtosModificados.length > 0) {
        // Envia APENAS os produtos modificados preservando saldo atual no servidor (evita sobrescrever movimentações concorrentes)
        await fetchSupabaseJson(
          '/produtos/lote',
          {
            method: 'POST',
            body: JSON.stringify({ produtos: produtosModificados, replace: false, preservarSaldoServidor: true }),
          },
          { retries: 2, timeoutMs: 20_000 },
        );

        // Atualiza chaves no localStorage para sincronizar com EstoqueCentral
        try {
          const session = getSession();
          const matrizScope = String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
          localStorage.setItem(`estoque-produtos:${matrizScope}`, JSON.stringify(produtosAtualizados));
          localStorage.setItem(`labstock_produtos_estoque_matriz:${matrizScope}`, JSON.stringify(produtosAtualizados));
          localStorage.setItem('labstock_produtos_estoque_matriz', JSON.stringify(produtosAtualizados));
        } catch {
          // ignore
        }
      }

      // Dispara eventos para sincronização em tempo real entre telas e abas
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('catalogo_configuracoes_atualizado', { detail: { configuracao: configAtualizada, source: 'cotacao' } }));
        window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado', { detail: { source: 'cotacao' } }));
        window.dispatchEvent(new CustomEvent('estoque_atualizado', { detail: { source: 'cotacao' } }));
      }

      setConfigEstoque(configAtualizada);
      setProdutosEstoque(produtosAtualizados);
      setGruposResumo(calcularResumoGrupos(configAtualizada, produtosAtualizados));
      setModalEditarGrupoAberto(false);
      setGrupoEditandoDraft(null);
      setSucessoEdicaoGrupo(`Grupo "${nome}" atualizado com sucesso!`);
      setTimeout(() => {
        setSucessoEdicaoGrupo(null);
      }, 4000);
    } catch (error) {
      setErroEdicaoGrupo(error instanceof Error ? error.message : 'Não foi possível salvar as alterações do grupo.');
    } finally {
      setSalvandoGrupo(false);
    }
  };

  const excluirGrupoCotacao = async () => {
    if (!grupoEditandoDraft?.id) return;

    const grupoId = grupoEditandoDraft.id;
    const nomeGrupo = grupoEditandoDraft.nome || 'Grupo';

    try {
      setExcluindoGrupo(true);
      setErroEdicaoGrupo(null);

      // 1. Remove do catálogo de grupos
      const gruposAtuais = configEstoque?.grupos || [];
      const novosGrupos = gruposAtuais.filter((g) => g.id !== grupoId);

      // 2. Remove vínculo em itens do catálogo
      const itensAtuais = configEstoque?.itens || [];
      const itensAtualizados = itensAtuais.map((it) => {
        const pertenceAoGrupo = it.grupoId === grupoId || (it.produto && it.produto.trim().toLowerCase() === nomeGrupo.toLowerCase());
        if (pertenceAoGrupo) {
          return { ...it, grupoId: undefined };
        }
        return it;
      });
      const classificacoes = configEstoque?.classificacoes || [];

      // 3. Salva a nova configuração
      const response = await salvarConfiguracoesEstoque(itensAtualizados, novosGrupos, classificacoes);
      const gruposRemotos = response.configuracao?.grupos || novosGrupos;

      const configAtualizada: EstoqueConfiguracao = {
        matrizSlug: response.configuracao?.matrizSlug || configEstoque?.matrizSlug || '',
        updatedAt: response.configuracao?.updatedAt || new Date().toISOString(),
        itens: response.configuracao?.itens || itensAtualizados,
        grupos: gruposRemotos,
        classificacoes: response.configuracao?.classificacoes || classificacoes,
      };

      // 4. Desvincula o grupo nos produtos em estoque
      const produtosModificados: ProdutoCotacao[] = [];
      const produtosAtualizados = produtosEstoque.map((p) => {
        const item = (configEstoque?.itens || []).find((it) => it.codigo === p.codigo || it.produto === p.nome);
        const pGrupoId = item?.grupoId || String(p.grupoId || p.nfeDetails?.grupoId || '').trim();
        const nomeProd = String(p.nome || '').trim().toLowerCase();
        const nomeAlvo = nomeGrupo.toLowerCase();
        const matchPorNome = nomeProd === nomeAlvo || (nomeAlvo.length >= 4 && nomeProd.includes(nomeAlvo));
        if (pGrupoId === grupoId || matchPorNome) {
          const atualizado = {
            ...p,
            grupoId: undefined,
          };
          produtosModificados.push(atualizado);
          return atualizado;
        }
        return p;
      });

      if (produtosModificados.length > 0) {
        await fetchSupabaseJson(
          '/produtos/lote',
          {
            method: 'POST',
            body: JSON.stringify({ produtos: produtosModificados, replace: false, preservarSaldoServidor: true }),
          },
          { retries: 2, timeoutMs: 20_000 },
        );

        try {
          const session = getSession();
          const matrizScope = String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
          localStorage.setItem(`estoque-produtos:${matrizScope}`, JSON.stringify(produtosAtualizados));
          localStorage.setItem(`labstock_produtos_estoque_matriz:${matrizScope}`, JSON.stringify(produtosAtualizados));
          localStorage.setItem('labstock_produtos_estoque_matriz', JSON.stringify(produtosAtualizados));
        } catch {
          // ignore
        }
      }

      // 5. Remove da seleção de cotação se estiver selecionado
      removerGrupoDaCotacao(grupoId);

      // 6. Notifica outros componentes e abas
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('catalogo_configuracoes_atualizado', { detail: { configuracao: configAtualizada, source: 'cotacao' } }));
        window.dispatchEvent(new CustomEvent('produtos_estoque_atualizado', { detail: { source: 'cotacao' } }));
        window.dispatchEvent(new CustomEvent('estoque_atualizado', { detail: { source: 'cotacao' } }));
      }

      setConfigEstoque(configAtualizada);
      setProdutosEstoque(produtosAtualizados);
      setGruposResumo(calcularResumoGrupos(configAtualizada, produtosAtualizados));
      setModalEditarGrupoAberto(false);
      setGrupoEditandoDraft(null);
      setSucessoEdicaoGrupo(`Grupo "${nomeGrupo}" excluído com sucesso!`);
      setTimeout(() => {
        setSucessoEdicaoGrupo(null);
      }, 4000);
    } catch (error) {
      setErroEdicaoGrupo(error instanceof Error ? error.message : 'Não foi possível excluir o grupo.');
    } finally {
      setExcluindoGrupo(false);
    }
  };

  useEffect(() => {
    const carregarFornecedores = async () => {
      try {
        const fornecedoresData = await listarCotacaoFornecedores();
        setFornecedoresCadastrados(fornecedoresData.fornecedores.length);
      } catch {
        setFornecedoresCadastrados(0);
      }
    };

    void carregarFornecedores();
  }, []);

  useEffect(() => {
    const carregar = () => {
      setPdfsDaCotacao(listarCotacaoPdfBiblioteca());
    };
    carregar();

    let active = true;
    void sincronizarCotacaoPdfBibliotecaApi().then((atualizados) => {
      if (active && Array.isArray(atualizados)) {
        setPdfsDaCotacao(atualizados);
      }
    });

    window.addEventListener(COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT, carregar);
    return () => {
      active = false;
      window.removeEventListener(COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT, carregar);
    };
  }, []);

  const gruposParaCotacao = useMemo(
    () =>
      gruposResumo
        .sort((a, b) => {
          const prioridade = (status: EstoqueGrupoResumo['status']) =>
            status === 'zerado' ? 0 : status === 'baixo' ? 1 : status === 'proximo' ? 2 : 3;
          return prioridade(a.status) - prioridade(b.status) || a.nome.localeCompare(b.nome, 'pt-BR');
        }),
    [gruposResumo],
  );

  const categoriasDisponiveis = useMemo(() => {
    const unicos = new Set<string>();
    for (const g of gruposParaCotacao) {
      const cat = obterCategoriaCanonicaGrupo(g);
      if (cat) unicos.add(cat);
    }
    return Array.from(unicos).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [gruposParaCotacao]);

  const contagemPorCategoria = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const g of gruposParaCotacao) {
      const cat = obterCategoriaCanonicaGrupo(g);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [gruposParaCotacao]);

  const totalSugestaoCotacao = useMemo(
    () =>
      gruposParaCotacao.reduce((acc, grupo) => {
        const falta = Math.max(0, grupo.estoqueMinimo - grupo.totalAtual);
        return acc + falta;
      }, 0),
    [gruposParaCotacao],
  );

  const gruposSelecionados = useMemo(
    () => gruposParaCotacao.filter((grupo) => gruposSelecionadosIds.includes(grupo.id)),
    [gruposParaCotacao, gruposSelecionadosIds],
  );

  const gruposFiltradosParaCotacao = useMemo(() => {
    const termo = normalizarTextoBusca(termoPesquisa);
    return gruposParaCotacao.filter((grupo) => {
      // Filtro por Categoria
      if (filtroCategoria !== 'Todas') {
        const catGrupo = obterCategoriaCanonicaGrupo(grupo);
        if (catGrupo.toLowerCase() !== filtroCategoria.toLowerCase()) return false;
      }

      // Filtro por Texto
      if (!termo) return true;
      const nome = normalizarTextoBusca(grupo.nome);
      const descricao = normalizarTextoBusca(grupo.descricao || '');
      const categoria = normalizarTextoBusca(obterCategoriaCanonicaGrupo(grupo));
      return (
        nome.includes(termo) ||
        descricao.includes(termo) ||
        categoria.includes(termo)
      );
    });
  }, [gruposParaCotacao, termoPesquisa, filtroCategoria]);

  const gruposSelecionadosVisiveis = useMemo(
    () => gruposFiltradosParaCotacao.filter((grupo) => gruposSelecionadosIds.includes(grupo.id)),
    [gruposFiltradosParaCotacao, gruposSelecionadosIds],
  );

  useEffect(() => {
    setGruposSelecionadosIds((current) => current.filter((id) => gruposParaCotacao.some((grupo) => grupo.id === id)));
  }, [gruposParaCotacao]);

  const toggleGrupoSelecionado = (grupoId: string) => {
    setGruposSelecionadosIds((current) =>
      current.includes(grupoId) ? current.filter((id) => id !== grupoId) : [...current, grupoId],
    );
  };

  const removerGrupoDaCotacao = (grupoId: string) => {
    setGruposSelecionadosIds((current) => current.filter((id) => id !== grupoId));
    setQuantidadesPorGrupoId((prev) => {
      const next = { ...prev };
      delete next[grupoId];
      return next;
    });
  };

  const toggleSelecionarTodos = () => {
    const idsVisiveis = gruposFiltradosParaCotacao.map((grupo) => grupo.id);
    if (idsVisiveis.length === 0) return;

    const todosVisiveisSelecionados = idsVisiveis.every((id) => gruposSelecionadosIds.includes(id));

    if (todosVisiveisSelecionados) {
      setGruposSelecionadosIds((current) => current.filter((id) => !idsVisiveis.includes(id)));
      return;
    }

    setGruposSelecionadosIds((current) => Array.from(new Set([...current, ...idsVisiveis])));
  };

  const irParaSecaoAlertas = () => {
    document.getElementById('cotacao-alertas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const abrirModalQuantidades = () => {
    if (gruposSelecionados.length === 0) return;
    // Inicializa quantidades para itens selecionados caso ainda não tenham sido definidos
    setQuantidadesPorGrupoId((prev) => {
      const novo: Record<string, number> = { ...prev };
      for (const g of gruposSelecionados) {
        if (novo[g.id] === undefined) {
          const falta = Math.max(0, g.estoqueMinimo - g.totalAtual);
          novo[g.id] = g.quantidadeSolicitada ?? (falta > 0 ? falta : 1);
        }
      }
      return novo;
    });
    setModalQuantidadesAberto(true);
  };

  const avancarParaNomeCotacao = () => {
    if (gruposSelecionados.length === 0) return;
    setModalQuantidadesAberto(false);
    setErroNovaCotacao(null);
    setNomeNovaCotacao('');
    setModalNovaCotacaoAberto(true);
  };

  const enviarDiretoParaPreVisualizacao = () => {
    if (gruposSelecionados.length === 0) return;

    const nomeCotacao = String(nomeNovaCotacao || '').trim();
    if (!nomeCotacao) {
      setErroNovaCotacao('Informe um nome para a nova cotação.');
      return;
    }

    const gruposComQuantidade = gruposSelecionados.map((g) => ({
      ...g,
      quantidadeSolicitada: quantidadesPorGrupoId[g.id] !== undefined ? Number(quantidadesPorGrupoId[g.id]) : (g.quantidadeSolicitada ?? 1),
    }));

    const subgrupoDireto: CotacaoSubgrupo = {
      id: criarCotacaoSelecaoDiretaId(),
      nome: nomeCotacao,
      grupos: gruposComQuantidade,
    };

    sessionStorage.setItem(COTACAO_SUBGRUPOS_STORAGE_KEY, JSON.stringify([subgrupoDireto]));
    sessionStorage.setItem(COTACAO_GRUPOS_STORAGE_KEY, JSON.stringify(gruposComQuantidade));
    setModalNovaCotacaoAberto(false);
    navigate('/cotacao/pdfs', {
      state: {
        cadastrarAtuais: true,
        fluxoDireto: true,
      },
    });
  };

  const irParaEspecificacoes = () => {
    if (gruposSelecionados.length === 0) return;

    const subgrupoDireto: CotacaoSubgrupo = {
      id: criarCotacaoSelecaoDiretaId(),
      nome: 'Seleção atual',
      grupos: gruposSelecionados,
    };

    sessionStorage.setItem(COTACAO_SUBGRUPOS_STORAGE_KEY, JSON.stringify([subgrupoDireto]));
    sessionStorage.setItem(COTACAO_GRUPOS_STORAGE_KEY, JSON.stringify(gruposSelecionados));
    navigate('/cotacao/especificacoes', {
      state: {
        novosSubgrupos: [subgrupoDireto],
        subgruposSelecionados: [subgrupoDireto],
        gruposSelecionados,
      },
    });
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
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
            <h1 className="text-gray-900 text-lg font-semibold">Cotação</h1>
            <p className="text-sm text-gray-500 mt-1">
              Central para organizar cotações de materiais, comparar fornecedores e acompanhar negociações da matriz.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="lista" />
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-2.5 text-xs text-blue-900">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
            <span>
              <b className="font-semibold text-blue-950">Fluxo da Cotação:</b> Selecione os grupos desejados para gerar a pré-visualização e avançar para os pedidos.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/cotacao/fornecedores')}
            className="font-medium text-[#3558C8] hover:text-[#2848AF] hover:underline transition cursor-pointer"
          >
            Cadastrar fornecedores
          </button>
        </div>

        {erro ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erro}</div>
        ) : null}

        {sucessoEdicaoGrupo ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2">
              <span className="text-emerald-600 font-bold">✓</span>
              <span>{sucessoEdicaoGrupo}</span>
            </div>
            <button
              type="button"
              onClick={() => setSucessoEdicaoGrupo(null)}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        ) : null}

        <section id="cotacao-alertas" className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-gray-900 text-base font-semibold">1. Selecione os grupos da cotação</h2>
              <p className="text-sm text-gray-500 mt-1">
                Marque os grupos desejados e use o botão principal para cadastrar a nova cotação.
              </p>
            </div>
            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              <p className="text-xs text-gray-500">
                {gruposSelecionados.length > 0
                  ? `${gruposSelecionados.length} grupo(s) selecionado(s)`
                  : 'Selecione um ou mais grupos para continuar'}
              </p>
              <button
                type="button"
                onClick={abrirModalQuantidades}
                disabled={gruposSelecionados.length === 0}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition disabled:cursor-not-allowed disabled:bg-[#B9C4D6]"
              >
                Cadastrar nova cotação
              </button>
            </div>
          </div>

          <div className="px-6 py-4 border-b border-[#E5E8F0] bg-white space-y-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1">
                    Pesquisar grupos
                  </label>
                  <div className="relative">
                    <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input
                      type="text"
                      value={termoPesquisa}
                      onChange={(e) => setTermoPesquisa(e.target.value)}
                      placeholder="Digite o nome, código ou descrição..."
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1">
                    Filtrar por Categoria
                  </label>
                  <div className="relative">
                    <select
                      value={filtroCategoria}
                      onChange={(e) => setFiltroCategoria(e.target.value)}
                      aria-label="Filtrar por Categoria"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] text-sm font-medium text-gray-800 outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] appearance-none cursor-pointer"
                    >
                      <option value="Todas">Todas as Categorias ({gruposParaCotacao.length})</option>
                      {categoriasDisponiveis.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat} ({contagemPorCategoria[cat] || 0})
                        </option>
                      ))}
                    </select>
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-gray-400">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {(termoPesquisa.trim() || filtroCategoria !== 'Todas') && (
                  <button
                    type="button"
                    onClick={() => {
                      setTermoPesquisa('');
                      setFiltroCategoria('Todas');
                    }}
                    className="px-3 py-2 text-xs font-semibold text-[#DC2626] hover:bg-red-50 rounded-lg border border-red-200 transition flex items-center gap-1 cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Limpar Filtros
                  </button>
                )}
                <span className="text-xs font-medium text-gray-500 bg-[#F5F7FB] px-3 py-2 rounded-lg border border-[#E5E8F0]">
                  {gruposFiltradosParaCotacao.length} de {gruposParaCotacao.length} grupo(s)
                </span>
              </div>
            </div>

            {/* Chips Rápidos de Categorias */}
            {categoriasDisponiveis.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-0.5 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setFiltroCategoria('Todas')}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    filtroCategoria === 'Todas'
                      ? 'bg-[#4169E1] text-white shadow-xs'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  Todas ({gruposParaCotacao.length})
                </button>
                {categoriasDisponiveis.map((cat) => {
                  const isActive = filtroCategoria === cat;
                  const count = contagemPorCategoria[cat] || 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFiltroCategoria(cat)}
                      className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition cursor-pointer flex items-center gap-1 ${
                        isActive
                          ? 'bg-[#4169E1] text-white font-bold shadow-xs'
                          : 'bg-[#F0F3FA] text-gray-700 hover:bg-[#E2E8F0]'
                      }`}
                    >
                      <span>{cat}</span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-600'}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Barra de Ações Rápidas de Seleção */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F3F9] text-xs text-gray-600">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-gray-700">
                  {gruposSelecionadosVisiveis.length} de {gruposFiltradosParaCotacao.length} visíveis selecionados
                </span>
                <span className="text-gray-300">•</span>
                <button
                  type="button"
                  onClick={() => {
                    const idsVisiveis = gruposFiltradosParaCotacao.map((g) => g.id);
                    setGruposSelecionadosIds((current) => Array.from(new Set([...current, ...idsVisiveis])));
                  }}
                  className="font-medium text-[#4169E1] hover:underline cursor-pointer"
                >
                  Selecionar todos desta lista
                </button>
                <span className="text-gray-300">•</span>
                <button
                  type="button"
                  onClick={() => {
                    const idsVisiveis = gruposFiltradosParaCotacao.map((g) => g.id);
                    setGruposSelecionadosIds((current) => current.filter((id) => !idsVisiveis.includes(id)));
                  }}
                  className="font-medium text-gray-500 hover:text-gray-700 cursor-pointer"
                >
                  Desmarcar desta lista
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const idsNecessitamCompra = gruposFiltradosParaCotacao
                    .filter((g) => g.status === 'zerado' || g.status === 'baixo' || g.status === 'proximo')
                    .map((g) => g.id);
                  setGruposSelecionadosIds((current) => Array.from(new Set([...current, ...idsNecessitamCompra])));
                }}
                className="font-medium text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-md transition cursor-pointer flex items-center gap-1"
              >
                <span>⚠️</span>
                <span>Selecionar itens que precisam de compra</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">Gerando lista de cotação...</div>
          ) : gruposParaCotacao.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">
              Nenhum grupo cadastrado foi encontrado no momento.
            </div>
          ) : gruposFiltradosParaCotacao.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">
              Nenhum grupo corresponde aos filtros selecionados.
            </div>
          ) : !isMobile ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-[#F5F7FB]">
                  <tr>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            gruposFiltradosParaCotacao.length > 0 &&
                            gruposSelecionadosVisiveis.length === gruposFiltradosParaCotacao.length
                          }
                          onChange={toggleSelecionarTodos}
                          className="h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                        />
                        <span>Selecionar</span>
                      </label>
                    </th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Grupo</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Categoria</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Estoque atual</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Estoque mínimo</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F9]">
                  {gruposFiltradosParaCotacao.map((grupo) => {
                    const selecionado = gruposSelecionadosIds.includes(grupo.id);
                    return (
                      <tr
                        key={grupo.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={selecionado}
                        onClick={() => toggleGrupoSelecionado(grupo.id)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return;
                          event.preventDefault();
                          toggleGrupoSelecionado(grupo.id);
                        }}
                        className={`cursor-pointer transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#4169E1]/30 ${
                          selecionado ? 'bg-[#F5F8FF]' : 'hover:bg-[#F8F9FC]'
                        }`}
                      >
                        <td className="px-6 py-4">
                          <input
                            type="checkbox"
                            checked={selecionado}
                            onChange={() => toggleGrupoSelecionado(grupo.id)}
                            onClick={(event) => event.stopPropagation()}
                            className="h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                          />
                        </td>
                        <td className="px-6 py-4">
                          <div>
                            <p className="text-sm font-medium text-gray-900">{grupo.nome}</p>
                            <p className="text-xs text-gray-500 mt-1">{grupo.descricao || 'Sem descrição informada'}</p>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#EEF2FF] text-[#3558C8] border border-[#C7D2FE]">
                            {obterCategoriaCanonicaGrupo(grupo)}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-700">
                          <div className="flex flex-col gap-0.5 leading-snug">
                            <div className="font-semibold text-gray-900 flex items-center gap-1">
                              <span className="text-xs font-normal text-gray-500">Qtd:</span>
                              <span>{grupo.quantidadeTotal ?? grupo.totalAtual}</span>
                              <span className="text-xs text-gray-500 font-normal">
                                {grupo.unidade}
                              </span>
                            </div>
                            <div className="text-xs text-gray-600 flex items-center gap-1">
                              <span className="text-[11px] text-gray-400">Qtd/apres.:</span>
                              <span className="font-medium text-gray-700">
                                {(grupo.quantidadeTotal ?? grupo.totalAtual) <= 0
                                  ? (grupo.qtdPorApresentacaoFormatada || `0 ${grupo.unidadeConteudo || grupo.unidade}`)
                                  : (grupo.qtdPorApresentacaoFormatada || `${grupo.qtdPorApresentacao ?? 1} ${grupo.unidadeConteudo || grupo.unidade}`)}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {grupo.estoqueMinimo} {grupo.unidade}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${statusClassName[grupo.status]}`}>
                            {statusLabel[grupo.status]}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              abrirModalEditarGrupo(grupo);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D7DDEA] bg-white text-xs font-medium text-[#3558C8] hover:bg-[#EEF2FF] hover:border-[#C7D2FE] transition shadow-xs cursor-pointer"
                            title={`Editar dados do grupo ${grupo.nome}`}
                          >
                            <svg className="w-3.5 h-3.5 text-[#4169E1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                            </svg>
                            <span>Editar grupo</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F3F9] p-3 space-y-3">
              {gruposFiltradosParaCotacao.map((grupo) => {
                const selecionado = gruposSelecionadosIds.includes(grupo.id);
                return (
                  <div
                    key={grupo.id}
                    onClick={() => toggleGrupoSelecionado(grupo.id)}
                    className={`p-3.5 rounded-xl border space-y-3 transition cursor-pointer ${
                      selecionado ? 'bg-[#F5F8FF] border-[#C7D2FE]' : 'bg-white border-gray-100 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={selecionado}
                          onChange={() => toggleGrupoSelecionado(grupo.id)}
                          onClick={(event) => event.stopPropagation()}
                          className="h-5 w-5 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-gray-900 truncate">{grupo.nome}</p>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#EEF2FF] text-[#3558C8] border border-[#C7D2FE] mt-0.5">
                            {obterCategoriaCanonicaGrupo(grupo)}
                          </span>
                        </div>
                      </div>
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${statusClassName[grupo.status]}`}>
                        {statusLabel[grupo.status]}
                      </span>
                    </div>

                    {grupo.descricao && (
                      <p className="text-xs text-gray-500 line-clamp-2">{grupo.descricao}</p>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-100">
                      <div>
                        <span className="text-gray-400 block font-medium">Estoque Atual</span>
                        <span className="font-bold text-gray-900 text-sm">
                          {grupo.quantidadeTotal ?? grupo.totalAtual} <span className="font-normal text-xs text-gray-500">{grupo.unidade}</span>
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block font-medium">Estoque Mínimo</span>
                        <span className="font-semibold text-gray-700 text-sm">
                          {grupo.estoqueMinimo} {grupo.unidade}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        abrirModalEditarGrupo(grupo);
                      }}
                      className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2 px-3 bg-white border border-[#D7DDEA] hover:bg-[#EEF2FF] hover:border-[#C7D2FE] text-[#3558C8] rounded-xl text-xs font-semibold transition cursor-pointer shadow-xs"
                    >
                      <svg className="w-4 h-4 text-[#4169E1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                      <span>Editar dados do grupo</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {gruposSelecionados.length > 0 ? (
          <section className="rounded-2xl border border-[#DCE4F5] bg-white p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-sm font-semibold text-gray-900">{gruposSelecionados.length} grupo(s) pronto(s) para seguir</p>
                <p className="text-sm text-gray-500 mt-1">
                  Ao continuar, a aplicação cria ou atualiza a pré-visualização direta com os grupos selecionados.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={abrirModalQuantidades}
                  className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
                >
                  Cadastrar nova cotação
                </button>
                <button
                  type="button"
                  onClick={irParaSecaoAlertas}
                  className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
                >
                  Revisar seleção
                </button>
              </div>
            </div>
          </section>
        ) : null}
      </div>

      {/* MODAL 1: DEFINIR QUANTIDADES DE CADA ITEM ANTES DA COTAÇÃO */}
      <Dialog open={modalQuantidadesAberto} onOpenChange={setModalQuantidadesAberto}>
        <DialogContent className="sm:max-w-2xl max-h-[92dvh] sm:max-h-[85vh] flex flex-col p-0 overflow-hidden pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:pb-0">
          <DialogHeader className="p-6 pb-4 border-b border-[#E5E8F0]">
            <DialogTitle className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-[#2952F3] text-xs font-bold">
                1/2
              </span>
              Definir quantidade dos itens
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-gray-500">
              Ajuste a quantidade solicitada de cada item selecionado antes de avançar para a pré-visualização.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-6 space-y-3">
            <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs text-blue-800 flex items-center justify-between">
              <span>{gruposSelecionados.length} item(ns) selecionado(s) para esta cotação.</span>
              <span className="font-semibold text-blue-900">
                Total de unidades: {gruposSelecionados.reduce((acc, g) => acc + (Number(quantidadesPorGrupoId[g.id] ?? g.quantidadeSolicitada ?? 1) || 0), 0)}
              </span>
            </div>

            <div className="space-y-2">
              {gruposSelecionados.length === 0 ? (
                <div className="py-10 text-center text-gray-500">
                  <p className="text-sm font-medium">Nenhum item selecionado para a cotação.</p>
                  <p className="text-xs text-gray-400 mt-1">Selecione itens na lista principal para definir quantidades.</p>
                </div>
              ) : (
                gruposSelecionados.map((grupo, idx) => {
                  const qtdAtual = quantidadesPorGrupoId[grupo.id] ?? (grupo.quantidadeSolicitada ?? 1);
                  return (
                    <div
                      key={grupo.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border border-gray-200 bg-white hover:border-[#2952F3]/40 transition shadow-2xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-gray-100 text-[10px] font-bold text-gray-600">
                            {idx + 1}
                          </span>
                          <h4 className="text-sm font-bold text-gray-900 truncate">{grupo.nome}</h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-gray-500">
                          {grupo.categoria && (
                            <span className="bg-gray-100 px-2 py-0.5 rounded-md font-medium text-gray-700">
                              {grupo.categoria}
                            </span>
                          )}
                          <span>
                            Estoque Atual: <strong className="text-gray-800">{grupo.quantidadeTotal ?? grupo.totalAtual} {grupo.unidadeEmbalagem || grupo.unidade}</strong>
                            <span className="text-gray-500 font-normal ml-1">
                              (Apres.: {(grupo.quantidadeTotal ?? grupo.totalAtual) <= 0
                                ? (grupo.qtdPorApresentacaoFormatada || `0 ${grupo.unidadeConteudo || grupo.unidade}`)
                                : (grupo.qtdPorApresentacaoFormatada || `${grupo.qtdPorApresentacao ?? 1} ${grupo.unidadeConteudo || grupo.unidade}`)})
                            </span>
                          </span>
                          <span>•</span>
                          <span>Mínimo: <strong className="text-gray-800">{grupo.estoqueMinimo} {grupo.unidade}</strong></span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <label className="text-xs font-semibold text-gray-600">Qtd:</label>
                        <div className="flex items-center rounded-xl border border-gray-200 bg-[#F8FAFC] overflow-hidden focus-within:border-[#2952F3] focus-within:ring-2 focus-within:ring-[#2952F3]/20">
                          <button
                            type="button"
                            aria-label={`Diminuir quantidade de ${grupo.nome}`}
                            onClick={() =>
                              setQuantidadesPorGrupoId((prev) => ({
                                ...prev,
                                [grupo.id]: Math.max(1, (Number(prev[grupo.id] ?? qtdAtual) || 1) - 1),
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs font-bold text-gray-600 hover:bg-gray-200 transition cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            value={qtdAtual}
                            aria-label={`Quantidade de ${grupo.nome}`}
                            onChange={(e) => {
                              const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                              setQuantidadesPorGrupoId((prev) => ({ ...prev, [grupo.id]: val }));
                            }}
                            className="w-14 text-center text-xs font-bold text-gray-900 bg-transparent outline-none py-1.5"
                          />
                          <button
                            type="button"
                            aria-label={`Aumentar quantidade de ${grupo.nome}`}
                            onClick={() =>
                              setQuantidadesPorGrupoId((prev) => ({
                                ...prev,
                                [grupo.id]: (Number(prev[grupo.id] ?? qtdAtual) || 1) + 1,
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs font-bold text-gray-600 hover:bg-gray-200 transition cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <span className="text-xs font-semibold text-gray-500 w-8">{grupo.unidade}</span>

                        <button
                          type="button"
                          onClick={() => removerGrupoDaCotacao(grupo.id)}
                          title="Tirar item da cotação"
                          aria-label={`Tirar ${grupo.nome} da cotação`}
                          className="flex items-center justify-center p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition border border-transparent hover:border-red-200 cursor-pointer ml-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <DialogFooter className="p-4 sm:p-6 border-t border-[#E5E8F0] bg-gray-50 flex flex-row items-center justify-between">
            <button
              type="button"
              onClick={() => setModalQuantidadesAberto(false)}
              className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-medium text-gray-700 hover:bg-gray-100 transition cursor-pointer"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={gruposSelecionados.length === 0}
              onClick={avancarParaNomeCotacao}
              className="rounded-xl bg-[#4169E1] px-5 py-2.5 text-xs sm:text-sm font-medium text-white hover:bg-[#3558C8] transition flex items-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Avançar para cotação</span>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: CADASTRAR NOVA COTAÇÃO (NOME DA COTAÇÃO) */}
      <Dialog open={modalNovaCotacaoAberto} onOpenChange={setModalNovaCotacaoAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cadastrar nova cotação</DialogTitle>
            <DialogDescription>
              Informe um nome para esta cotação antes de abrir a pré-visualização.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nome da cotação</label>
              <input
                type="text"
                value={nomeNovaCotacao}
                onChange={(e) => {
                  setNomeNovaCotacao(e.target.value);
                  if (erroNovaCotacao) setErroNovaCotacao(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    enviarDiretoParaPreVisualizacao();
                  }
                }}
                placeholder="Ex.: Cotação mensal de reposição"
                className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1]"
                autoFocus
              />
            </div>

            {erroNovaCotacao ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {erroNovaCotacao}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => {
                setModalNovaCotacaoAberto(false);
                setErroNovaCotacao(null);
              }}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={enviarDiretoParaPreVisualizacao}
              className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
            >
              Cadastrar nova cotação
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {grupoEditandoDraft ? (
        <EstoqueGrupoDialog
          open={modalEditarGrupoAberto}
          onOpenChange={(aberto) => {
            setModalEditarGrupoAberto(aberto);
            if (!aberto) {
              setGrupoEditandoDraft(null);
              setErroEdicaoGrupo(null);
            }
          }}
          draft={grupoEditandoDraft}
          onDraftChange={setGrupoEditandoDraft}
          classificacoes={configEstoque?.classificacoes || []}
          canManageStock={canManageStock}
          onConfirm={salvarEdicaoGrupo}
          onDelete={excluirGrupoCotacao}
          deleting={excluindoGrupo}
          title="Editar grupo"
          description="Ajuste os dados do grupo (nome, classificação vinculada, estoque mínimo, etc.) enquanto realiza a cotação."
          confirmLabel={salvandoGrupo ? 'Salvando...' : 'Salvar alterações'}
          error={erroEdicaoGrupo}
          onAbrirItensVinculados={() => setModalItensGrupoAberto(true)}
          itensVinculadosCount={itensGrupoCount}
        />
      ) : null}

      {modalItensGrupoAberto && grupoEditandoDraft && (
        <EstoqueGrupoItensModal
          open={modalItensGrupoAberto}
          onOpenChange={setModalItensGrupoAberto}
          grupo={grupoEditandoDraft}
          produtos={produtosEstoque}
          itensConfiguracao={configEstoque?.itens || []}
          gruposDisponiveis={configEstoque?.grupos || []}
          classificacoesDisponiveis={configEstoque?.classificacoes || []}
          canManageStock={canManageStock}
          onProdutosAtualizados={(novos) => {
            setProdutosEstoque(novos);
            setGruposResumo(calcularResumoGrupos(configEstoque, novos));
          }}
          onConfiguracaoAtualizada={(novaConfig) => {
            setConfigEstoque(novaConfig);
            setGruposResumo(calcularResumoGrupos(novaConfig, produtosEstoque));
          }}
          onAdicionarItemManual={(g) => {
            navigate(`/estoque-central?adicionar=manual&grupoId=${encodeURIComponent(g.id)}&grupoNome=${encodeURIComponent(g.nome || '')}`);
          }}
        />
      )}
    </div>
  );
}
