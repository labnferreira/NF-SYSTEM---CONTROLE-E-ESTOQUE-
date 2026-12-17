import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import CotacaoFlowGuide from '../../components/CotacaoFlowGuide';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { formatarRotuloNumeroCotacao } from '../../utils/cotacaoNumero';
import {
  COTACAO_SUBGRUPOS_STORAGE_KEY,
  type CotacaoPdfBibliotecaItem,
  type CotacaoSubgrupo,
} from '../../types/cotacao';
import {
  COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT,
  atualizarCotacaoPdfBiblioteca,
  cadastrarCotacaoPdfBiblioteca,
  confirmarPedidoComDivisaoDeItensBiblioteca,
  confirmarPedidoRealizadoBiblioteca,
  listarCotacaoPdfBiblioteca,
  removerCotacaoPdfBiblioteca,
  sincronizarCotacaoPdfBibliotecaApi,
} from '../../utils/cotacaoPdfBiblioteca';
import { listarConfiguracoesEstoque } from '../../utils/estoqueConfiguracoesApi';
import { calcularResumoGrupos, type EstoqueGrupoResumo } from '../../utils/estoqueGrupos';
import { fetchSupabaseJson } from '../../utils/supabaseResilience';

const lerSubgruposSalvos = (): CotacaoSubgrupo[] => {
  try {
    const raw = sessionStorage.getItem(COTACAO_SUBGRUPOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const formatarData = (value: string) => {
  try {
    return new Date(value).toLocaleString('pt-BR');
  } catch {
    return value;
  }
};

const normalizarTextoBusca = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const MOTIVOS_JUSTIFICATIVA_SUGESTOES = [
  'Sem estoque no fornecedor',
  'Preço acima do orçamento',
  'Prazo de entrega inviável',
  'Fornecedor não cotou este item',
  'Aguardando especificação técnica',
] as const;

type ProdutoCotacao = {
  id: string;
  codigo: string;
  nome: string;
  classificacao?: string;
  grupoId?: string;
  qtdDisponivel: number;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  nfeDetails?: {
    qtdPorApresentacao?: number;
    unidadesPorConteudo?: string;
    grupoId?: string;
  };
};

export default function CotacaoBibliotecaPdfs() {
  const navigate = useNavigate();
  const location = useLocation();
  const [pdfs, setPdfs] = useState<CotacaoPdfBibliotecaItem[]>(() => listarCotacaoPdfBiblioteca());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [subgruposDisponiveis, setSubgruposDisponiveis] = useState<CotacaoSubgrupo[]>(() => lerSubgruposSalvos());
  const [pdfPendenteRemocao, setPdfPendenteRemocao] = useState<CotacaoPdfBibliotecaItem | null>(null);
  const [loadingCriacao, setLoadingCriacao] = useState(false);
  const [sincronizandoNuvem, setSincronizandoNuvem] = useState(false);
  const [modalAdicionarGruposAberto, setModalAdicionarGruposAberto] = useState(false);
  const [modalQuantidadesAberto, setModalQuantidadesAberto] = useState(false);
  const [pdfPendenteAdicionarGrupos, setPdfPendenteAdicionarGrupos] = useState<CotacaoPdfBibliotecaItem | null>(null);
  const [gruposDisponiveis, setGruposDisponiveis] = useState<EstoqueGrupoResumo[]>([]);
  const [loadingGruposDisponiveis, setLoadingGruposDisponiveis] = useState(false);
  const [erroGruposDisponiveis, setErroGruposDisponiveis] = useState<string | null>(null);
  const [grupoIdsAdicionar, setGrupoIdsAdicionar] = useState<string[]>([]);
  const [quantidadesPorGrupoId, setQuantidadesPorGrupoId] = useState<Record<string, number>>({});
  const [termoPesquisaGrupo, setTermoPesquisaGrupo] = useState('');
  const [pdfPendenteConfirmarPedido, setPdfPendenteConfirmarPedido] = useState<CotacaoPdfBibliotecaItem | null>(null);
  const [itensPedidoMarcados, setItensPedidoMarcados] = useState<string[]>([]);
  const [justificativasPorItem, setJustificativasPorItem] = useState<Record<string, string>>({});
  const [tentouSalvarSemJustificativa, setTentouSalvarSemJustificativa] = useState(false);
  const [salvandoPedidoComItens, setSalvandoPedidoComItens] = useState(false);

  const pdfsVisiveis = pdfs.filter(
    (pdf) => !pdf.cotacaoFinalVinculada && (pdf.status || 'pendente') === 'pendente',
  );

  const totalPendentes = pdfsVisiveis.length;
  const totalHistoricoPedidos = pdfs.filter(
    (pdf) => !pdf.cotacaoFinalVinculada && (pdf.status === 'pedido_realizado' || pdf.status === 'pedido_recebido'),
  ).length;
  const pdfsPendentes = totalPendentes;

  const abrirModalConfirmarPedido = (pdf: CotacaoPdfBibliotecaItem) => {
    setPdfPendenteConfirmarPedido(pdf);
    const todosIds = (pdf.subgrupo?.grupos || []).map((g) => g.id);
    setItensPedidoMarcados(todosIds);
    const initJust: Record<string, string> = {};
    (pdf.subgrupo?.grupos || []).forEach((g) => {
      if (g.justificativaNaoCotado) {
        initJust[g.id] = g.justificativaNaoCotado;
      }
    });
    setJustificativasPorItem(initJust);
    setTentouSalvarSemJustificativa(false);
  };

  const fecharModalConfirmarPedido = () => {
    setPdfPendenteConfirmarPedido(null);
    setItensPedidoMarcados([]);
    setJustificativasPorItem({});
    setTentouSalvarSemJustificativa(false);
    setSalvandoPedidoComItens(false);
  };

  const handleDefinirJustificativa = (grupoId: string, texto: string) => {
    setJustificativasPorItem((prev) => ({
      ...prev,
      [grupoId]: texto,
    }));
  };

  const handleCopiarJustificativaParaTodos = (texto: string) => {
    if (!pdfPendenteConfirmarPedido) return;
    const gruposNaoMarcados = (pdfPendenteConfirmarPedido.subgrupo?.grupos || []).filter(
      (g) => !itensPedidoMarcados.includes(g.id),
    );
    setJustificativasPorItem((prev) => {
      const next = { ...prev };
      gruposNaoMarcados.forEach((g) => {
        next[g.id] = texto;
      });
      return next;
    });
  };

  const toggleItemPedidoMarcado = (id: string) => {
    setItensPedidoMarcados((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const marcarTodosItensPedido = () => {
    if (!pdfPendenteConfirmarPedido) return;
    const todosIds = (pdfPendenteConfirmarPedido.subgrupo?.grupos || []).map((g) => g.id);
    setItensPedidoMarcados(todosIds);
  };

  const desmarcarTodosItensPedido = () => {
    setItensPedidoMarcados([]);
  };

  const handleConfirmarPedidoComItens = async () => {
    if (!pdfPendenteConfirmarPedido) return;

    const gruposNaoMarcados = (pdfPendenteConfirmarPedido.subgrupo?.grupos || []).filter(
      (g) => !itensPedidoMarcados.includes(g.id),
    );

    const pendentesSemJustificativa = gruposNaoMarcados.filter(
      (g) => !justificativasPorItem[g.id]?.trim(),
    );

    if (pendentesSemJustificativa.length > 0) {
      setTentouSalvarSemJustificativa(true);
      return;
    }

    try {
      setSalvandoPedidoComItens(true);
      const resultado = await confirmarPedidoComDivisaoDeItensBiblioteca(
        pdfPendenteConfirmarPedido.id,
        itensPedidoMarcados,
        { justificativasPorItem },
      );
      setPdfs(listarCotacaoPdfBiblioteca());
      const msg = resultado.novaCotacaoCriada
        ? `Pedido confirmado para ${resultado.totalItensPedidos} item(ns) e movido para o Histórico de Grupos. Nova cotação "${resultado.novaCotacaoCriada.nome}" criada na Pré-visualização com ${resultado.totalItensPendentes} item(ns) pendente(s).`
        : `Pedido de "${pdfPendenteConfirmarPedido.nome}" marcado como realizado com sucesso e movido para o Histórico de Grupos!`;

      fecharModalConfirmarPedido();
      navigate('/cotacao/grupos', { state: { mensagemFluxo: msg } });
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Não foi possível confirmar o pedido.');
    } finally {
      setSalvandoPedidoComItens(false);
    }
  };

  const handleConfirmarPedidoRealizado = (pdf: CotacaoPdfBibliotecaItem, desfazer = false) => {
    confirmarPedidoRealizadoBiblioteca(pdf.id, { desfazer });
    setPdfs(listarCotacaoPdfBiblioteca());
    if (!desfazer) {
      navigate('/cotacao/grupos', {
        state: {
          mensagemFluxo: `Pedido de "${pdf.nome}" marcado como realizado e movido para o Histórico de Grupos com sucesso!`,
        },
      });
    } else {
      setFeedback(`Status de "${pdf.nome}" retornado para pendente na pré-visualização.`);
    }
  };

  const proximaAcaoBiblioteca =
    pdfs.length === 0
      ? 'Voltar para a seleção de grupos e enviar uma nova pré-visualização antes de seguir.'
      : pdfsPendentes > 0
        ? 'Visualizar as COTAÇÕES pendentes para revisar os detalhes e confirmar os pedidos realizados.'
        : 'Todos os PDFs já têm pedido realizado ou retorno recebido. Você pode seguir direto para os pedidos.';

  useEffect(() => {
    // 1. Carrega imediatamente do cache local para resposta instantânea
    setPdfs(listarCotacaoPdfBiblioteca());
    setSubgruposDisponiveis(lerSubgruposSalvos());

    // 2. Busca e sincroniza com a nuvem (Supabase) para carregar cotações de outros usuários
    let active = true;
    const sincronizar = async () => {
      try {
        setSincronizandoNuvem(true);
        const atualizados = await sincronizarCotacaoPdfBibliotecaApi();
        if (active) {
          setPdfs(atualizados);
        }
      } catch (err) {
        console.warn('Erro ao sincronizar cotações com a nuvem:', err);
      } finally {
        if (active) setSincronizandoNuvem(false);
      }
    };

    void sincronizar();

    // 3. Ouve atualizações de cotações locais ou remotas
    const handleAtualizacao = () => {
      setPdfs(listarCotacaoPdfBiblioteca());
    };
    window.addEventListener(COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT, handleAtualizacao);
    window.addEventListener('focus', sincronizar);

    return () => {
      active = false;
      window.removeEventListener(COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT, handleAtualizacao);
      window.removeEventListener('focus', sincronizar);
    };
  }, []);

  useEffect(() => {
    const state = (location.state as { cadastrarAtuais?: boolean } | null) || null;
    if (!state?.cadastrarAtuais) return;
    const criar = async () => {
      const subgrupos = lerSubgruposSalvos();
      if (subgrupos.length === 0) return;
      try {
        setLoadingCriacao(true);
        const novos = await cadastrarCotacaoPdfBiblioteca(subgrupos);
        setPdfs(listarCotacaoPdfBiblioteca());
        setSubgruposDisponiveis(subgrupos);
        setFeedback(`${novos.length} PDF(s) criado(s) ou atualizado(s) na pré-visualização.`);
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : 'Não foi possível gerar a pré-visualização agora.');
      } finally {
        setLoadingCriacao(false);
        navigate('/cotacao/pdfs', { replace: true });
      }
    };
    void criar();
  }, [location.state, navigate]);

  const confirmarRemocao = () => {
    if (!pdfPendenteRemocao) return;
    setPdfs(removerCotacaoPdfBiblioteca(pdfPendenteRemocao.id));
    setFeedback(`PDF "${pdfPendenteRemocao.nome}" removido da pré-visualização.`);
    setPdfPendenteRemocao(null);
  };

  useEffect(() => {
    if (!modalAdicionarGruposAberto) return;
    if (loadingGruposDisponiveis) return;
    if (gruposDisponiveis.length > 0) return;

    const carregar = async () => {
      try {
        setErroGruposDisponiveis(null);
        setLoadingGruposDisponiveis(true);
        const [{ configuracao }, { data }] = await Promise.all([
          listarConfiguracoesEstoque(),
          fetchSupabaseJson<{ produtos?: ProdutoCotacao[] }>('/produtos', undefined, { retries: 2 }),
        ]);
        const produtos = Array.isArray(data?.produtos) ? data.produtos : [];
        const resumo = calcularResumoGrupos(configuracao, produtos).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        setGruposDisponiveis(resumo);
      } catch (error) {
        setErroGruposDisponiveis(error instanceof Error ? error.message : 'Não foi possível carregar os grupos agora.');
        setGruposDisponiveis([]);
      } finally {
        setLoadingGruposDisponiveis(false);
      }
    };

    void carregar();
  }, [gruposDisponiveis.length, loadingGruposDisponiveis, modalAdicionarGruposAberto]);

  const abrirModalAdicionarGrupos = (pdf: CotacaoPdfBibliotecaItem) => {
    setPdfPendenteAdicionarGrupos(pdf);
    setGrupoIdsAdicionar([]);
    setErroGruposDisponiveis(null);
    setTermoPesquisaGrupo('');
    setModalAdicionarGruposAberto(true);
  };

  const fecharModalAdicionarGrupos = () => {
    setModalAdicionarGruposAberto(false);
    setPdfPendenteAdicionarGrupos(null);
    setGrupoIdsAdicionar([]);
    setQuantidadesPorGrupoId({});
    setErroGruposDisponiveis(null);
    setTermoPesquisaGrupo('');
  };

  const fecharModalQuantidades = () => {
    setModalQuantidadesAberto(false);
    setPdfPendenteAdicionarGrupos(null);
    setGrupoIdsAdicionar([]);
    setQuantidadesPorGrupoId({});
    setErroGruposDisponiveis(null);
    setTermoPesquisaGrupo('');
  };

  const avancarParaDefinirQuantidades = () => {
    if (!pdfPendenteAdicionarGrupos || grupoIdsAdicionar.length === 0) return;

    const selecionados = gruposDisponiveis.filter((grupo) => grupoIdsAdicionar.includes(grupo.id));
    if (selecionados.length === 0) {
      setFeedback('Selecione ao menos um grupo para adicionar.');
      return;
    }

    setQuantidadesPorGrupoId((prev) => {
      const novo: Record<string, number> = { ...prev };
      for (const g of selecionados) {
        if (novo[g.id] === undefined) {
          const falta = Math.max(0, (g.estoqueMinimo || 0) - (g.totalAtual || 0));
          novo[g.id] = g.quantidadeSolicitada ?? (falta > 0 ? falta : 1);
        }
      }
      return novo;
    });

    setModalAdicionarGruposAberto(false);
    setModalQuantidadesAberto(true);
  };

  const removerGrupoAdicionar = (grupoId: string) => {
    setGrupoIdsAdicionar((current) => current.filter((id) => id !== grupoId));
    setQuantidadesPorGrupoId((prev) => {
      const next = { ...prev };
      delete next[grupoId];
      return next;
    });
  };

  const voltarParaSelecaoGrupos = () => {
    setModalQuantidadesAberto(false);
    setModalAdicionarGruposAberto(true);
  };

  const confirmarAdicionarGrupos = () => {
    if (!pdfPendenteAdicionarGrupos) return;

    const selecionados = gruposDisponiveis.filter((grupo) => grupoIdsAdicionar.includes(grupo.id));
    if (selecionados.length === 0) {
      setFeedback('Selecione ao menos um grupo para adicionar.');
      return;
    }

    const selecionadosComQuantidade = selecionados.map((grupo) => ({
      ...grupo,
      quantidadeSolicitada:
        quantidadesPorGrupoId[grupo.id] !== undefined
          ? Math.max(1, Number(quantidadesPorGrupoId[grupo.id]) || 1)
          : (grupo.quantidadeSolicitada ?? 1),
    }));

    const atualizado = atualizarCotacaoPdfBiblioteca(pdfPendenteAdicionarGrupos.id, (item) => {
      const byId = new Map<string, EstoqueGrupoResumo>();
      for (const grupo of item.subgrupo.grupos) byId.set(grupo.id, grupo);
      for (const grupo of selecionadosComQuantidade) byId.set(grupo.id, grupo);
      return {
        ...item,
        subgrupo: {
          ...item.subgrupo,
          grupos: Array.from(byId.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        },
      };
    });

    setPdfs(listarCotacaoPdfBiblioteca());
    if (atualizado) {
      setFeedback(`${selecionadosComQuantidade.length} item(ns) adicionado(s) em "${atualizado.nome}".`);
    }
    fecharModalQuantidades();
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
          <button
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
            <h1 className="text-gray-900 text-lg font-semibold">Pré-visualização</h1>
            <p className="text-sm text-gray-500 mt-1">
              Todos os PDFs das cotações ficam armazenados aqui para abrir, revisar e configurar depois.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="biblioteca" />

        <CotacaoFlowGuide
          title="Revise rapidamente o que já entrou na pré-visualização"
          description="Aqui ficam os PDFs gerados a partir dos subgrupos. Você pode ajustar o status, abrir cada PDF para revisão e decidir quando seguir para o retorno dos fornecedores."
          nextStep={proximaAcaoBiblioteca}
          metrics={[]}
          checkpoints={[
            { label: 'PDFs cadastrados', done: pdfs.length > 0 },
            { label: 'PDFs revisados', done: pdfs.length > 0 && pdfsPendentes < pdfs.length },
            { label: 'Pronto para cotação final', done: pdfs.length > 0 },
          ]}
          actions={[
            {
              label: pdfs.length > 0 ? 'Ir para cotação final' : 'Voltar para seleção',
              onClick: () => navigate(pdfs.length > 0 ? '/cotacao/final' : '/cotacao'),
            },
            {
              label: 'Cadastrar fornecedores',
              onClick: () => navigate('/cotacao/fornecedores'),
              variant: 'secondary',
            },
          ]}
        />

        {feedback ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{feedback}</div>
        ) : null}

        <section className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-[#E5E8F0] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-gray-900">Pré-visualização das Cotações</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Acompanhe o status, confirme pedidos realizados e ajuste as cotações cadastradas.
              </p>
            </div>
            {/* Atalho para Histórico de Pedidos Realizados */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/cotacao/grupos')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer shadow-2xs"
                title="Acessar o histórico de pedidos realizados e recebidos"
              >
                <span>Ver pedidos no Histórico</span>
                {totalHistoricoPedidos > 0 && (
                  <span className="rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5">
                    {totalHistoricoPedidos} no histórico
                  </span>
                )}
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </div>

          {loadingCriacao ? (
            <div className="px-6 py-10 text-sm text-gray-500">Gerando numeração automática e preparando a pré-visualização...</div>
          ) : pdfs.length === 0 && sincronizandoNuvem ? (
            <div className="px-6 py-10 text-sm text-gray-500 flex items-center gap-2">
              <svg className="animate-spin h-4 w-4 text-blue-600" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Sincronizando cotações da matriz em nuvem...
            </div>
          ) : pdfs.length === 0 ? (
            <div className="px-6 py-10 text-sm text-gray-500">
              Nenhum PDF foi cadastrado ainda. Vá em `/cotacao`, selecione os grupos e envie direto para a pré-visualização.
            </div>
          ) : pdfsVisiveis.length === 0 ? (
            <div className="px-6 py-10 text-sm text-gray-500">
              {totalHistoricoPedidos > 0
                ? 'Todas as cotações pendentes já tiveram seu pedido confirmado e foram movidas para o Histórico!'
                : 'Nenhuma cotação pendente de pedido no momento.'}
            </div>
          ) : (
            <div className="divide-y divide-[#F1F3F9]">
              {pdfsVisiveis.map((pdf) => {
                return (
                  <div key={pdf.id} className="px-6 py-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between hover:bg-slate-50/50 transition">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-semibold text-gray-900">{pdf.nome}</p>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                          Pendente de Pedido
                        </span>
                      </div>

                      <p className="text-sm text-gray-500 mt-1">{formatarRotuloNumeroCotacao(pdf.config.numeroCotacao)}</p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                        <span className="font-medium text-slate-700">{pdf.subgrupo.grupos.length} item(ns)</span>
                        <button
                          type="button"
                          onClick={() => abrirModalAdicionarGrupos(pdf)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#D9E2FF] bg-[#F8FAFF] text-[#3558C8] hover:bg-[#EEF3FF] transition cursor-pointer"
                          aria-label={`Adicionar grupos em ${pdf.nome}`}
                          title="Adicionar mais grupos neste PDF"
                        >
                          <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            <path
                              fillRule="evenodd"
                              d="M10 4.25a.75.75 0 01.75.75v4.25H15a.75.75 0 010 1.5h-4.25V15a.75.75 0 01-1.5 0v-4.25H5a.75.75 0 010-1.5h4.25V5a.75.75 0 01.75-.75z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                        <span>•</span>
                        <span>Criado em {formatarData(pdf.createdAt)}</span>
                      </div>

                      <p className="text-[11px] text-gray-400 mt-1">
                        Cadastrado por {String(pdf.createdByName || '').trim() || 'Usuário não identificado'}
                      </p>

                      {pdf.subgrupo.grupos.some((g) => g.justificativaNaoCotado) && (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1 w-fit max-w-full">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>
                            {(() => {
                              const comMotivo = pdf.subgrupo.grupos.filter((g) => g.justificativaNaoCotado);
                              if (comMotivo.length === 1) {
                                return `Motivo da pendência: ${comMotivo[0].justificativaNaoCotado}`;
                              }
                              return `Motivos da pendência: ${comMotivo
                                .map((g) => `${g.nome}: ${g.justificativaNaoCotado}`)
                                .join(' • ')}`;
                            })()}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Ações do Card */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => abrirModalConfirmarPedido(pdf)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
                        aria-label={`Confirmar que o pedido de ${pdf.nome} já foi feito`}
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                        <span>Confirmar Pedido Feito</span>
                      </button>

                      {/* Botão Ajustes / Visualização */}
                      <button
                        type="button"
                        onClick={() => navigate(`/cotacao/pdfs/${encodeURIComponent(pdf.id)}`)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3558C8] px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#2848AF] transition cursor-pointer"
                        aria-label={`Abrir ${pdf.nome}`}
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M15 12a3 3 0 11-6 0 3 3 0 016 0zm6.938 0C20.716 7.939 16.892 5 12 5S3.284 7.939 2.062 12C3.284 16.061 7.108 19 12 19s8.716-2.939 9.938-7z"
                          />
                        </svg>
                        <span>Ajustes da cotação</span>
                      </button>

                      {/* Botão Remover */}
                      <button
                        type="button"
                        onClick={() => setPdfPendenteRemocao(pdf)}
                        className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 transition cursor-pointer"
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <Dialog open={Boolean(pdfPendenteRemocao)} onOpenChange={(open) => (!open ? setPdfPendenteRemocao(null) : undefined)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Remover PDF da pré-visualização?</DialogTitle>
              <DialogDescription>
                {pdfPendenteRemocao
                  ? `O PDF "${pdfPendenteRemocao.nome}" será removido da pré-visualização.`
                  : 'Confirme a remoção deste PDF.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setPdfPendenteRemocao(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarRemocao}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 transition"
              >
                Confirmar remoção
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* MODAL DE CONFIRMAÇÃO DE ITENS COTADOS DO PEDIDO */}
        <Dialog
          open={Boolean(pdfPendenteConfirmarPedido)}
          onOpenChange={(open) => (!open ? fecharModalConfirmarPedido() : undefined)}
        >
          <DialogContent className="sm:max-w-xl md:max-w-2xl max-h-[92vh] flex flex-col overflow-hidden p-0 rounded-2xl">
            {/* Faixa decorativa superior */}
            <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-indigo-600" />

            <div className="p-6 pb-2 space-y-3">
              <DialogHeader className="text-left space-y-1">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 shadow-2xs">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <DialogTitle className="text-base font-bold text-gray-900 leading-tight">
                      Confirmar Pedido Realizado
                    </DialogTitle>
                    <p className="text-xs text-gray-500 font-medium">
                      {pdfPendenteConfirmarPedido?.nome}{' '}
                      <span className="text-indigo-600 font-semibold">
                        ({formatarRotuloNumeroCotacao(pdfPendenteConfirmarPedido?.config.numeroCotacao)})
                      </span>
                    </p>
                  </div>
                </div>
                <DialogDescription className="text-xs text-gray-600 pt-1 leading-relaxed">
                  Confira abaixo os itens desta cotação. Marque os que foram <strong>cotados com sucesso</strong> e tiveram o pedido realizado. Os itens desmarcados exigem uma <strong>justificativa</strong> e serão agrupados automaticamente em uma <strong>nova cotação</strong> para continuidade.
                </DialogDescription>
              </DialogHeader>

              {/* Barra de Ações Rápidas e Contadores */}
              {pdfPendenteConfirmarPedido && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <Check className="w-3 h-3 text-emerald-600" />
                      {itensPedidoMarcados.length} cotado(s) com sucesso
                    </span>
                    {(pdfPendenteConfirmarPedido.subgrupo?.grupos?.length || 0) - itensPedidoMarcados.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        <ArrowRight className="w-3 h-3 text-amber-600" />
                        {(pdfPendenteConfirmarPedido.subgrupo?.grupos?.length || 0) - itensPedidoMarcados.length} p/ nova cotação
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={marcarTodosItensPedido}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline px-1.5 py-0.5 cursor-pointer"
                    >
                      Marcar todos
                    </button>
                    <span className="text-gray-300">•</span>
                    <button
                      type="button"
                      onClick={desmarcarTodosItensPedido}
                      className="text-xs font-semibold text-gray-500 hover:text-gray-700 hover:underline px-1.5 py-0.5 cursor-pointer"
                    >
                      Desmarcar todos
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Lista com scroll dos itens cotados */}
            <div className="px-6 py-2 overflow-y-auto max-h-[420px] space-y-2.5">
              {pdfPendenteConfirmarPedido?.subgrupo?.grupos && pdfPendenteConfirmarPedido.subgrupo.grupos.length > 0 ? (
                (() => {
                  const totalGrupos = pdfPendenteConfirmarPedido.subgrupo.grupos.length;
                  const totalDesmarcados = totalGrupos - itensPedidoMarcados.length;

                  return pdfPendenteConfirmarPedido.subgrupo.grupos.map((grupo) => {
                    const marcado = itensPedidoMarcados.includes(grupo.id);
                    const justificativaAtual = justificativasPorItem[grupo.id] || '';
                    const semJustificativa = !marcado && tentouSalvarSemJustificativa && !justificativaAtual.trim();

                    return (
                      <div
                        key={grupo.id}
                        onClick={() => toggleItemPedidoMarcado(grupo.id)}
                        className={`flex flex-col p-3 rounded-xl border text-xs cursor-pointer transition select-none ${
                          marcado
                            ? 'border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50/80 shadow-2xs'
                            : semJustificativa
                              ? 'border-red-300 bg-red-50/40 shadow-xs'
                              : 'border-amber-200/90 bg-amber-50/30 hover:bg-amber-50/50 text-gray-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={marcado}
                              onChange={(e) => {
                                e.stopPropagation();
                                toggleItemPedidoMarcado(grupo.id);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0">
                              <span
                                className={`font-semibold block truncate ${
                                  marcado ? 'text-gray-900' : 'text-gray-700'
                                }`}
                              >
                                {grupo.nome}
                              </span>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 mt-0.5">
                                <span>
                                  Quantidade:{' '}
                                  <strong className="text-gray-700">
                                    {grupo.quantidadeSolicitada ?? grupo.totalAtual ?? 1}{' '}
                                    {grupo.unidade || grupo.unidadeConteudo || 'UN'}
                                  </strong>
                                </span>
                                {grupo.categoria && (
                                  <span className="text-gray-400">• {grupo.categoria}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {marcado ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100/80 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                <Check className="w-3 h-3 text-emerald-700" />
                                Cotado com sucesso
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100/90 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                <ArrowRight className="w-3 h-3 text-amber-700" />
                                Pendente (Nova cotação)
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Bloco de Justificativa para grupo não cotado */}
                        {!marcado && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-2.5 pt-2.5 border-t border-amber-200/70 flex flex-col gap-2 cursor-default"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor={`justificativa-${grupo.id}`}
                                className="text-[11px] font-semibold text-amber-950 flex items-center gap-1.5"
                              >
                                <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>Motivo pelo qual não foi cotado com sucesso:</span>
                                <span className="text-red-500 font-bold" title="Obrigatório">*</span>
                              </label>

                              {totalDesmarcados > 1 && justificativaAtual.trim() && (
                                <button
                                  type="button"
                                  onClick={() => handleCopiarJustificativaParaTodos(justificativaAtual)}
                                  className="text-[10px] font-semibold text-amber-800 hover:text-amber-950 hover:underline cursor-pointer"
                                  title="Copiar esta justificativa para todos os outros itens desmarcados"
                                >
                                  Aplicar a todos os desmarcados
                                </button>
                              )}
                            </div>

                            {/* Sugestões rápidas de motivos */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {MOTIVOS_JUSTIFICATIVA_SUGESTOES.map((motivo) => {
                                const isAtivo = justificativaAtual === motivo;
                                return (
                                  <button
                                    key={motivo}
                                    type="button"
                                    onClick={() =>
                                      handleDefinirJustificativa(grupo.id, isAtivo ? '' : motivo)
                                    }
                                    className={`text-[10px] px-2.5 py-0.5 rounded-full border transition cursor-pointer select-none font-medium ${
                                      isAtivo
                                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                                        : 'bg-white text-gray-700 border-gray-200 hover:bg-amber-50 hover:border-amber-300'
                                    }`}
                                  >
                                    {motivo}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Campo de texto livre */}
                            <div>
                              <input
                                id={`justificativa-${grupo.id}`}
                                type="text"
                                value={justificativaAtual}
                                onChange={(e) => handleDefinirJustificativa(grupo.id, e.target.value)}
                                placeholder="Ou digite o motivo (ex: item indisponível no catálogo do fornecedor)..."
                                className={`w-full text-xs rounded-lg px-2.5 py-1.5 bg-white border transition focus:outline-none focus:ring-1 ${
                                  semJustificativa
                                    ? 'border-red-400 focus:border-red-500 focus:ring-red-400 text-red-900 bg-red-50/30 placeholder-red-300'
                                    : 'border-gray-200 focus:border-amber-500 focus:ring-amber-400 text-gray-800 placeholder-gray-400'
                                }`}
                              />
                              {semJustificativa && (
                                <p className="text-[10px] font-semibold text-red-600 mt-1 flex items-center gap-1">
                                  <span>* Por favor, informe uma justificativa para este item desmarcado.</span>
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  });
                })()
              ) : (
                <div className="text-center py-6 text-xs text-gray-500">
                  Nenhum item encontrado nesta cotação.
                </div>
              )}
            </div>

            {/* Caixa de resumo contextual */}
            <div className="px-6 py-2">
              {pdfPendenteConfirmarPedido && (
                (() => {
                  const total = pdfPendenteConfirmarPedido.subgrupo?.grupos?.length || 0;
                  const marcados = itensPedidoMarcados.length;
                  const pendentes = total - marcados;

                  if (marcados === total && total > 0) {
                    return (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold">Todos os itens foram cotados com sucesso e terão o pedido confirmado.</span>
                          <p className="text-[11px] text-emerald-800 mt-0.5">
                            Esta cotação será finalizada integralmente e nenhum item restante ficará pendente.
                          </p>
                        </div>
                      </div>
                    );
                  }

                  if (marcados > 0 && pendentes > 0) {
                    const pendentesSemJustificativa = (pdfPendenteConfirmarPedido.subgrupo?.grupos || [])
                      .filter((g) => !itensPedidoMarcados.includes(g.id))
                      .filter((g) => !justificativasPorItem[g.id]?.trim()).length;

                    return (
                      <div
                        className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 transition ${
                          pendentesSemJustificativa > 0 && tentouSalvarSemJustificativa
                            ? 'border-red-300 bg-red-50 text-red-900'
                            : 'border-amber-200 bg-amber-50/90 text-amber-950'
                        }`}
                      >
                        <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold">
                            {marcados} item(ns) cotado(s) com sucesso • {pendentes} item(ns) remanescente(s)
                          </span>
                          <p className="text-[11px] text-amber-800 mt-0.5">
                            Uma <strong>nova cotação pendente</strong> será criada automaticamente com os {pendentes} item(ns) desmarcados contendo as justificativas para você dar andamento posteriormente!
                          </p>
                          {pendentesSemJustificativa > 0 && (
                            <p
                              className={`text-[11px] font-bold mt-1 ${
                                tentouSalvarSemJustificativa ? 'text-red-700' : 'text-amber-900'
                              }`}
                            >
                              ⚠️ {pendentesSemJustificativa} item(ns) desmarcado(s) ainda precisa(m) de justificativa preenchida.
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Todos os itens marcados como pendentes.</span>
                        <p className="text-[11px] text-amber-700 mt-0.5">
                          Ao confirmar, todos os itens não cotados serão enviados para uma nova cotação com suas respectivas justificativas.
                        </p>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>

            {/* Rodapé com botões de ação */}
            <DialogFooter className="p-4 px-6 bg-gray-50/90 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <button
                type="button"
                disabled={salvandoPedidoComItens}
                onClick={fecharModalConfirmarPedido}
                className="w-full sm:w-auto rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer shadow-2xs disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvandoPedidoComItens}
                onClick={handleConfirmarPedidoComItens}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {salvandoPedidoComItens ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-1" />
                    Processando...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    {itensPedidoMarcados.length === 0 ? (
                      'Marcar como Pendente'
                    ) : pdfPendenteConfirmarPedido &&
                    itensPedidoMarcados.length < (pdfPendenteConfirmarPedido.subgrupo?.grupos?.length || 0) ? (
                      `Confirmar (${itensPedidoMarcados.length}) e Criar Nova Cotação (${(pdfPendenteConfirmarPedido.subgrupo?.grupos?.length || 0) - itensPedidoMarcados.length})`
                    ) : (
                      'Confirmar Pedido Realizado'
                    )}
                  </>
                )}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={modalAdicionarGruposAberto}
          onOpenChange={(open) => {
            if (!open) fecharModalAdicionarGrupos();
          }}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Adicionar grupos na cotação</DialogTitle>
              <DialogDescription>
                Selecione os grupos que deseja incluir no PDF de pré-visualização.
              </DialogDescription>
            </DialogHeader>

            {erroGruposDisponiveis ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erroGruposDisponiveis}</div>
            ) : null}

            {loadingGruposDisponiveis ? (
              <div className="text-sm text-gray-500">Carregando grupos...</div>
            ) : !pdfPendenteAdicionarGrupos ? (
              <div className="text-sm text-gray-500">Nenhum PDF selecionado.</div>
            ) : (
              <div className="space-y-3">
                {(() => {
                  if (gruposDisponiveis.length === 0) {
                    return <div className="text-sm text-gray-500">Nenhum grupo disponível para adicionar agora.</div>;
                  }
                  const idsJaNoPdf = new Set(pdfPendenteAdicionarGrupos.subgrupo.grupos.map((grupo) => grupo.id));
                  const gruposParaAdicionar = gruposDisponiveis
                    .filter((grupo) => !idsJaNoPdf.has(grupo.id))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
                  const termo = normalizarTextoBusca(termoPesquisaGrupo);
                  const gruposFiltrados = !termo
                    ? gruposParaAdicionar
                    : gruposParaAdicionar.filter((grupo) => {
                        const nome = normalizarTextoBusca(grupo.nome);
                        const descricao = normalizarTextoBusca(grupo.descricao || '');
                        return nome.includes(termo) || descricao.includes(termo);
                      });

                  if (gruposParaAdicionar.length === 0) {
                    return <div className="text-sm text-gray-500">Todos os grupos já estão incluídos neste PDF.</div>;
                  }

                  return (
                    <div className="space-y-3">
                      <div>
                        <input
                          type="text"
                          value={termoPesquisaGrupo}
                          onChange={(event) => setTermoPesquisaGrupo(event.target.value)}
                          placeholder="Pesquisar grupo"
                          className="w-full rounded-xl border border-[#D9E2FF] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-[#4169E1]"
                        />
                      </div>
                      {gruposFiltrados.length === 0 ? (
                        <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] p-4 text-sm text-gray-500">
                          Nenhum grupo encontrado para a pesquisa informada.
                        </div>
                      ) : (
                        <div className="max-h-72 space-y-2 overflow-auto rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] p-3">
                          {gruposFiltrados.map((grupo) => {
                            const checked = grupoIdsAdicionar.includes(grupo.id);
                            return (
                              <label
                                key={grupo.id}
                                className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E5E8F0] bg-white px-3 py-2 hover:bg-[#F8FAFC] transition"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setGrupoIdsAdicionar((current) =>
                                      current.includes(grupo.id)
                                        ? current.filter((id) => id !== grupo.id)
                                        : [...current, grupo.id],
                                    )
                                  }
                                  className="mt-1 h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                                />
                                <span className="min-w-0">
                                  <span className="block text-sm font-medium text-gray-900">{grupo.nome}</span>
                                  {grupo.descricao ? <span className="mt-0.5 block text-xs text-gray-500">{grupo.descricao}</span> : null}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            <DialogFooter>
              <button
                type="button"
                onClick={fecharModalAdicionarGrupos}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={avancarParaDefinirQuantidades}
                disabled={loadingGruposDisponiveis || !pdfPendenteAdicionarGrupos || grupoIdsAdicionar.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#3558C8] transition disabled:opacity-60 disabled:hover:bg-[#4169E1]"
              >
                <span>Avançar para quantidades</span>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={modalQuantidadesAberto}
          onOpenChange={(open) => {
            if (!open) fecharModalQuantidades();
          }}
        >
          <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
            <DialogHeader className="p-6 pb-4 border-b border-[#E5E8F0]">
              <DialogTitle className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                Definir quantidade dos itens
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm text-gray-500">
                {pdfPendenteAdicionarGrupos
                  ? `Ajuste a quantidade solicitada de cada item antes de incluir na cotação "${pdfPendenteAdicionarGrupos.nome}".`
                  : 'Ajuste a quantidade solicitada de cada item antes de incluir na cotação.'}
              </DialogDescription>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs text-blue-800 flex items-center justify-between">
                <span>
                  {gruposDisponiveis.filter((grupo) => grupoIdsAdicionar.includes(grupo.id)).length} item(ns) selecionado(s) para adicionar.
                </span>
                <span className="font-semibold text-blue-900">
                  Total de unidades: {gruposDisponiveis
                    .filter((grupo) => grupoIdsAdicionar.includes(grupo.id))
                    .reduce((acc, grupo) => acc + (Number(quantidadesPorGrupoId[grupo.id] ?? grupo.quantidadeSolicitada ?? 1) || 0), 0)}
                </span>
              </div>

              <div className="space-y-2">
                {gruposDisponiveis.filter((grupo) => grupoIdsAdicionar.includes(grupo.id)).length === 0 ? (
                  <div className="py-10 text-center text-gray-500">
                    <p className="text-sm font-medium">Nenhum item selecionado para adicionar.</p>
                    <p className="text-xs text-gray-400 mt-1">Volte para a etapa anterior para selecionar itens.</p>
                  </div>
                ) : (
                  gruposDisponiveis
                    .filter((grupo) => grupoIdsAdicionar.includes(grupo.id))
                    .map((grupo, idx) => {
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
                                Estoque Atual: <strong className="text-gray-800">{grupo.totalAtual} {grupo.unidade || 'UN'}</strong>
                              </span>
                              <span>•</span>
                              <span>
                                Mínimo: <strong className="text-gray-800">{grupo.estoqueMinimo} {grupo.unidade || 'UN'}</strong>
                              </span>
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
                            <span className="text-xs font-semibold text-gray-500 w-8">{grupo.unidade || 'UN'}</span>

                            <button
                              type="button"
                              onClick={() => removerGrupoAdicionar(grupo.id)}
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
                onClick={voltarParaSelecaoGrupos}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-medium text-gray-700 hover:bg-gray-100 transition cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={grupoIdsAdicionar.length === 0}
                onClick={confirmarAdicionarGrupos}
                className="rounded-xl bg-[#4169E1] px-5 py-2.5 text-xs sm:text-sm font-medium text-white hover:bg-[#3558C8] transition flex items-center gap-1.5 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Adicionar à cotação</span>
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

      </div>
    </div>
  );
}
