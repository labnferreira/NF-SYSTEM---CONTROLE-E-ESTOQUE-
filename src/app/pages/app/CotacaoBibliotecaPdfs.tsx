import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Trash2 } from 'lucide-react';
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
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'pendentes' | 'realizados'>('todos');

  const totalPendentes = pdfs.filter((pdf) => !pdf.cotacaoFinalVinculada && (pdf.status || 'pendente') === 'pendente').length;
  const totalRealizados = pdfs.filter((pdf) => !pdf.cotacaoFinalVinculada && pdf.status === 'pedido_realizado').length;
  const totalGeral = pdfs.filter((pdf) => !pdf.cotacaoFinalVinculada).length;

  const pdfsPendentes = totalPendentes;
  const pdfsVisiveis = pdfs.filter((pdf) => {
    if (pdf.cotacaoFinalVinculada) return false;
    if (filtroStatus === 'pendentes') return (pdf.status || 'pendente') === 'pendente';
    if (filtroStatus === 'realizados') return pdf.status === 'pedido_realizado';
    return true;
  });

  const handleConfirmarPedidoRealizado = (pdf: CotacaoPdfBibliotecaItem, desfazer = false) => {
    confirmarPedidoRealizadoBiblioteca(pdf.id, { desfazer });
    setPdfs(listarCotacaoPdfBiblioteca());
    setFeedback(
      desfazer
        ? `Status de "${pdf.nome}" retornado para pendente.`
        : `Pedido de "${pdf.nome}" marcado como realizado com sucesso!`
    );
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
            {/* Filtros de Status */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setFiltroStatus('todos')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  filtroStatus === 'todos'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos ({totalGeral})
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus('pendentes')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  filtroStatus === 'pendentes'
                    ? 'bg-white text-amber-700 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pendentes ({totalPendentes})
              </button>
              <button
                type="button"
                onClick={() => setFiltroStatus('realizados')}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  filtroStatus === 'realizados'
                    ? 'bg-white text-emerald-700 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pedidos Feitos ({totalRealizados})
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
              {filtroStatus === 'realizados'
                ? 'Nenhum pedido marcado como realizado ainda.'
                : filtroStatus === 'pendentes'
                  ? 'Todas as pré-visualizações desta etapa já tiveram o pedido realizado!'
                  : 'Nenhuma cotação encontrada para os filtros selecionados.'}
            </div>
          ) : (
            <div className="divide-y divide-[#F1F3F9]">
              {pdfsVisiveis.map((pdf) => {
                const pedidoRealizado = pdf.status === 'pedido_realizado';
                return (
                  <div key={pdf.id} className="px-6 py-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between hover:bg-slate-50/50 transition">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-semibold text-gray-900">{pdf.nome}</p>
                        {pedidoRealizado ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            <svg className="w-3.5 h-3.5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                            </svg>
                            Pedido Realizado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                            Pendente de Pedido
                          </span>
                        )}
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
                        {pdf.pedidoRealizadoEm ? (
                          <>
                            <span>•</span>
                            <span className="text-emerald-700 font-medium">
                              Confirmado em {formatarData(pdf.pedidoRealizadoEm)}
                              {pdf.pedidoRealizadoPor ? ` por ${pdf.pedidoRealizadoPor}` : ''}
                            </span>
                          </>
                        ) : null}
                      </div>

                      <p className="text-[11px] text-gray-400 mt-1">
                        Cadastrado por {String(pdf.createdByName || '').trim() || 'Usuário não identificado'}
                      </p>
                    </div>

                    {/* Ações do Card */}
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Botão de Confirmação de Pedido Realizado */}
                      {pedidoRealizado ? (
                        <button
                          type="button"
                          onClick={() => handleConfirmarPedidoRealizado(pdf, true)}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                          title="Voltar status para pendente caso o pedido ainda não tenha sido enviado"
                        >
                          Desfazer pedido
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPdfPendenteConfirmarPedido(pdf)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
                          aria-label={`Confirmar que o pedido de ${pdf.nome} já foi feito`}
                        >
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                          </svg>
                          <span>Confirmar Pedido Feito</span>
                        </button>
                      )}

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

        <Dialog
          open={Boolean(pdfPendenteConfirmarPedido)}
          onOpenChange={(open) => (!open ? setPdfPendenteConfirmarPedido(null) : undefined)}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-gray-900">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                Confirmar Pedido Realizado
              </DialogTitle>
              <DialogDescription className="pt-2 text-sm text-gray-600 leading-relaxed">
                {pdfPendenteConfirmarPedido ? (
                  <>
                    Deseja confirmar que o pedido para a cotação{' '}
                    <strong className="text-gray-900">"{pdfPendenteConfirmarPedido.nome}"</strong> (
                    {formatarRotuloNumeroCotacao(pdfPendenteConfirmarPedido.config.numeroCotacao)}) já foi formalizado e enviado ao fornecedor?
                  </>
                ) : (
                  'Confirme a realização deste pedido.'
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-0">
              <button
                type="button"
                onClick={() => setPdfPendenteConfirmarPedido(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pdfPendenteConfirmarPedido) {
                    handleConfirmarPedidoRealizado(pdfPendenteConfirmarPedido, false);
                    setPdfPendenteConfirmarPedido(null);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 transition cursor-pointer"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                Confirmar Pedido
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
