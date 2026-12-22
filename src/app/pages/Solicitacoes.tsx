import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ArrowLeft,
  ArrowUpDown,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Package2,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Truck,
} from 'lucide-react';
import { useIsMobile } from '../components/ui/use-mobile';
import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from '../utils/requestAuth';
import { listarConfiguracoesEstoque } from '../utils/estoqueConfiguracoesApi';
import { resolverItensSolicitacaoComGrupos } from '../utils/solicitacaoGrupoResolver';

interface SolicitacaoItem {
  id: string;
  produto: string;
  codigo: string;
  unidade: string;
  quantidade: number;
  grupoOriginalNome?: string;
  grupoOriginalCodigo?: string;
}

interface Solicitacao {
  id: string;
  unidadeSlug: string;
  unidadeNome: string;
  criadaEm: string;
  status: string;
  itens: SolicitacaoItem[];
}

type Ordenacao = 'recentes' | 'antigas' | 'mais_itens';
type AbaSolicitacoes = 'abertas' | 'historico';

const isFinalizada = (status: string) =>
  ['Enviada', 'Rejeitada', 'Finalizada', 'Concluída', 'Concluida'].includes(status);

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

const fmtData = (iso: string) => {
  try {
    const d = new Date(iso);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

const getTotalUnidades = (itens: SolicitacaoItem[]) =>
  itens.reduce((acc, it) => acc + (Number(it.quantidade) || 1), 0);

export default function Solicitacoes() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [aba, setAba] = useState<AbaSolicitacoes>('abertas');
  const [filtroStatus, setFiltroStatus] = useState('Todas');
  const [filtroUnidade, setFiltroUnidade] = useState('Todas');
  const [ordenacao, setOrdenacao] = useState<Ordenacao>('recentes');
  const [busca, setBusca] = useState('');
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [modalExcluirSol, setModalExcluirSol] = useState<Solicitacao | null>(null);
  const [justificativaExclusao, setJustificativaExclusao] = useState('');
  const [erroModalExcluir, setErroModalExcluir] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [solicitacoes, setSolicitacoes] = useState<Solicitacao[]>([]);

  const carregarSolicitacoes = useCallback(async () => {
    try {
      setLoading(true);
      setErro(null);
      const [res, configRes] = await Promise.all([
        fetch(`${API_BASE}/solicitacoes`, {
          headers: { Authorization: `Bearer ${publicAnonKey}`, ...buildAuthHeaders() },
        }),
        listarConfiguracoesEstoque().catch(() => ({ configuracao: null })),
      ]);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      const gruposConfig = Array.isArray(configRes?.configuracao?.grupos)
        ? configRes.configuracao.grupos
        : [];
      const listaRaw: Solicitacao[] = Array.isArray(data?.solicitacoes) ? data.solicitacoes : [];
      const lista = listaRaw.map((sol) => ({
        ...sol,
        itens: resolverItensSolicitacaoComGrupos(sol.itens, gruposConfig),
      }));
      setSolicitacoes(lista);
    } catch (err) {
      setErro(String(err));
      setSolicitacoes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregarSolicitacoes();
  }, [carregarSolicitacoes]);

  const getStatusMeta = (status: string) => {
    switch (status) {
      case 'Pendente':
        return {
          badge: 'bg-amber-50 text-amber-700 border-amber-200',
          dot: 'bg-amber-500',
        };
      case 'Aprovada':
        return {
          badge: 'bg-blue-50 text-blue-700 border-blue-200',
          dot: 'bg-blue-500',
        };
      case 'Enviada':
        return {
          badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          dot: 'bg-emerald-500',
        };
      default:
        return {
          badge: 'bg-slate-100 text-slate-700 border-slate-200',
          dot: 'bg-slate-400',
        };
    }
  };

  const unidadesDisponiveis = useMemo(() => {
    const nomes = Array.from(
      new Set(solicitacoes.map((s) => s.unidadeNome).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return ['Todas', ...nomes];
  }, [solicitacoes]);

  const solicitacoesDaAba = useMemo(
    () =>
      solicitacoes.filter((s) =>
        aba === 'historico' ? isFinalizada(s.status) : !isFinalizada(s.status)
      ),
    [aba, solicitacoes]
  );

  const resumoAbas = useMemo(
    () => ({
      abertas: solicitacoes.filter((s) => !isFinalizada(s.status)).length,
      historico: solicitacoes.filter((s) => isFinalizada(s.status)).length,
    }),
    [solicitacoes]
  );

  const resumoStatus = useMemo(() => {
    return {
      Todas: solicitacoesDaAba.length,
      Pendente: solicitacoesDaAba.filter((s) => s.status === 'Pendente').length,
      Aprovada: solicitacoesDaAba.filter((s) => s.status === 'Aprovada').length,
      Enviada: solicitacoesDaAba.filter((s) => s.status === 'Enviada').length,
      Rejeitada: solicitacoesDaAba.filter((s) => s.status === 'Rejeitada').length,
    };
  }, [solicitacoesDaAba]);

  const solicitacoesFiltradas = useMemo(() => {
    const b = busca.trim().toLowerCase();
    const filtradas = solicitacoesDaAba.filter((s) => {
      const matchStatus = filtroStatus === 'Todas' || s.status === filtroStatus;
      const matchUnidade = filtroUnidade === 'Todas' || s.unidadeNome === filtroUnidade;
      const matchBusca =
        !b ||
        s.id.toLowerCase().includes(b) ||
        s.unidadeNome.toLowerCase().includes(b) ||
        s.unidadeSlug.toLowerCase().includes(b) ||
        s.itens.some((it) => it.produto.toLowerCase().includes(b));
      return matchStatus && matchUnidade && matchBusca;
    });

    return [...filtradas].sort((a, b) => {
      if (ordenacao === 'antigas') {
        return new Date(a.criadaEm).getTime() - new Date(b.criadaEm).getTime();
      }
      if (ordenacao === 'mais_itens') {
        return getTotalUnidades(b.itens) - getTotalUnidades(a.itens);
      }
      return new Date(b.criadaEm).getTime() - new Date(a.criadaEm).getTime();
    });
  }, [busca, filtroStatus, filtroUnidade, ordenacao, solicitacoesDaAba]);

  const toggleExpandido = (id: string) => {
    setExpandidos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const abrirModalExcluir = (sol: Solicitacao) => {
    setModalExcluirSol(sol);
    setJustificativaExclusao('');
    setErroModalExcluir(null);
  };

  const handleConfirmarExclusao = async () => {
    if (!modalExcluirSol) return;
    const motivo = justificativaExclusao.trim();
    if (!motivo) {
      setErroModalExcluir('Informe o motivo da exclusão.');
      return;
    }

    try {
      setExcluindoId(modalExcluirSol.id);
      setErroModalExcluir(null);
      setErro(null);
      const res = await fetch(`${API_BASE}/solicitacoes/${modalExcluirSol.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${publicAnonKey}`,
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({
          status: 'Rejeitada',
          justificativa: motivo,
          mensagemHistorico: `Solicitação excluída: ${motivo}`,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      setSolicitacoes((prev) =>
        prev.map((item) =>
          item.id === modalExcluirSol.id ? { ...item, status: 'Rejeitada' } : item
        )
      );
      setModalExcluirSol(null);
      setJustificativaExclusao('');
    } catch (err) {
      setErroModalExcluir(String(err));
    } finally {
      setExcluindoId(null);
    }
  };

  const kpiCards =
    aba === 'abertas'
      ? [
          {
            key: 'Todas',
            label: 'Total em Aberto',
            count: resumoStatus.Todas,
            icon: Layers,
            activeClass: 'border-[#4169E1] bg-[#EEF2FF]/70 ring-2 ring-[#4169E1]/20',
            iconClass: 'bg-[#EEF2FF] text-[#4169E1]',
          },
          {
            key: 'Pendente',
            label: 'Pendentes',
            count: resumoStatus.Pendente,
            icon: Clock,
            activeClass: 'border-amber-400 bg-amber-50/70 ring-2 ring-amber-400/20',
            iconClass: 'bg-amber-50 text-amber-600',
          },
          {
            key: 'Aprovada',
            label: 'Aprovadas',
            count: resumoStatus.Aprovada,
            icon: CheckCircle2,
            activeClass: 'border-blue-400 bg-blue-50/70 ring-2 ring-blue-400/20',
            iconClass: 'bg-blue-50 text-blue-600',
          },
        ]
      : [
          {
            key: 'Todas',
            label: 'Total Finalizadas',
            count: resumoStatus.Todas,
            icon: Layers,
            activeClass: 'border-[#4169E1] bg-[#EEF2FF]/70 ring-2 ring-[#4169E1]/20',
            iconClass: 'bg-[#EEF2FF] text-[#4169E1]',
          },
          {
            key: 'Enviada',
            label: 'Enviadas',
            count: resumoStatus.Enviada,
            icon: Truck,
            activeClass: 'border-emerald-400 bg-emerald-50/70 ring-2 ring-emerald-400/20',
            iconClass: 'bg-emerald-50 text-emerald-600',
          },
          {
            key: 'Rejeitada',
            label: 'Rejeitadas',
            count: resumoStatus.Rejeitada,
            icon: Clock,
            activeClass: 'border-rose-400 bg-rose-50/70 ring-2 ring-rose-400/20',
            iconClass: 'bg-rose-50 text-rose-600',
          },
        ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Abas Em Aberto / Histórico */}
      <div className="flex items-center gap-2 bg-white p-1.5 rounded-xl border border-[#E5E8F0] w-fit">
        <button
          type="button"
          onClick={() => {
            setAba('abertas');
            setFiltroStatus('Todas');
          }}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 ${
            aba === 'abertas'
              ? 'bg-[#4169E1] text-white shadow-xs'
              : 'text-gray-600 hover:bg-[#F5F7FB]'
          }`}
        >
          <span>Em Aberto</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
              aba === 'abertas' ? 'bg-white/20 text-white' : 'bg-[#F5F7FB] text-gray-600'
            }`}
          >
            {resumoAbas.abertas}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setAba('historico');
            setFiltroStatus('Todas');
          }}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-2 ${
            aba === 'historico'
              ? 'bg-[#4169E1] text-white shadow-xs'
              : 'text-gray-600 hover:bg-[#F5F7FB]'
          }`}
        >
          <span>Histórico</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
              aba === 'historico' ? 'bg-white/20 text-white' : 'bg-[#F5F7FB] text-gray-600'
            }`}
          >
            {resumoAbas.historico}
          </span>
        </button>
      </div>

      {/* Cards de Resumo por Status */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            const ativo = filtroStatus === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setFiltroStatus(card.key)}
                className={`text-left p-3.5 sm:p-4 rounded-xl border bg-white transition cursor-pointer flex items-center justify-between gap-3 ${
                  ativo
                    ? card.activeClass
                    : 'border-[#E5E8F0] hover:border-slate-300'
                }`}
              >
                <div>
                  <span className="text-xs font-medium text-gray-500 block">{card.label}</span>
                  <span className="text-xl sm:text-2xl font-bold text-gray-900 mt-0.5 block">
                    {card.count}
                  </span>
                </div>
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconClass}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Barra de Filtros e Organização */}
        <div className="bg-white rounded-xl border border-[#E5E8F0] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            {/* Busca */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nº, unidade ou grupo solicitado..."
                className="w-full pl-10 pr-4 py-2 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-[#F5F7FB] text-sm"
              />
            </div>

            {/* Filtro por Unidade */}
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
              <select
                value={filtroUnidade}
                onChange={(e) => setFiltroUnidade(e.target.value)}
                aria-label="Filtrar por unidade"
                className="w-full md:w-52 px-3 py-2 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
              >
                {unidadesDisponiveis.map((u) => (
                  <option key={u} value={u}>
                    {u === 'Todas' ? 'Todas as unidades' : u}
                  </option>
                ))}
              </select>
            </div>

            {/* Ordenação */}
            <div className="flex items-center gap-2">
              <ArrowUpDown className="w-4 h-4 text-gray-400 shrink-0" />
              <select
                value={ordenacao}
                onChange={(e) => setOrdenacao(e.target.value as Ordenacao)}
                aria-label="Ordenar solicitações"
                className="w-full md:w-48 px-3 py-2 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] text-sm text-gray-700 focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
              >
                <option value="recentes">Mais recentes</option>
                <option value="antigas">Mais antigas</option>
                <option value="mais_itens">Maior quantidade</option>
              </select>
            </div>
          </div>
        </div>

        {/* Lista de Solicitações */}
        <div className="bg-white rounded-xl border border-[#E5E8F0] overflow-hidden">
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#E5E8F0] flex items-center justify-between">
            <h2 className="text-gray-800 font-semibold text-sm sm:text-base">
              {solicitacoesFiltradas.length}{' '}
              {solicitacoesFiltradas.length === 1 ? 'solicitação encontrada' : 'solicitações encontradas'}
            </h2>
            <div className="flex items-center gap-3">
              {(filtroStatus !== 'Todas' || filtroUnidade !== 'Todas' || busca.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltroStatus('Todas');
                    setFiltroUnidade('Todas');
                    setBusca('');
                  }}
                  className="text-xs font-medium text-[#4169E1] hover:underline cursor-pointer"
                >
                  Limpar filtros
                </button>
              )}
              <button
                type="button"
                onClick={carregarSolicitacoes}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E8F0] bg-[#F5F7FB] hover:bg-[#EEF2FF] text-xs font-medium text-gray-700 hover:text-[#4169E1] transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="px-6 py-12 text-center text-sm text-gray-500">
              Carregando solicitações...
            </div>
          ) : erro ? (
            <div className="px-6 py-12 text-center text-sm text-red-600">
              Erro ao carregar: {erro}
            </div>
          ) : solicitacoesFiltradas.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1">
              <p className="text-sm font-medium text-gray-700">Nenhuma solicitação encontrada</p>
              <p className="text-xs text-gray-400">
                Ajuste os filtros ou aguarde novas solicitações das unidades.
              </p>
            </div>
          ) : !isMobile ? (
            <div className="divide-y divide-[#F1F3F9]">
              {solicitacoesFiltradas.map((sol) => {
                const statusMeta = getStatusMeta(sol.status);
                const totalUnidades = getTotalUnidades(sol.itens);
                const isExpanded = !!expandidos[sol.id];

                return (
                  <div key={sol.id} className="p-4 sm:px-6 hover:bg-[#F8FAFF] transition">
                    <div className="flex items-center justify-between gap-4">
                      {/* Identificação + Unidade + Data */}
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="min-w-[100px]">
                          <span className="text-sm font-bold text-gray-900 block">
                            #{sol.id.slice(0, 8)}
                          </span>
                          <span className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3" />
                            {fmtData(sol.criadaEm)}
                          </span>
                        </div>

                        <div className="h-8 w-px bg-[#E5E8F0]" />

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-gray-800 truncate">
                              {sol.unidadeNome}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusMeta.badge}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                              {sol.status}
                            </span>
                          </div>
                          <div className="text-xs text-gray-500 mt-1 flex items-center gap-2">
                            <span>
                              <strong className="text-gray-700">{sol.itens.length}</strong>{' '}
                              {sol.itens.length === 1 ? 'grupo' : 'grupos'}
                            </span>
                            <span className="text-gray-300">•</span>
                            <span>
                              <strong className="text-gray-700">{totalUnidades}</strong>{' '}
                              {totalUnidades === 1 ? 'unidade solicitada' : 'unidades solicitadas'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Ações */}
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleExpandido(sol.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E8F0] bg-white hover:bg-gray-50 text-xs font-medium text-gray-600 transition cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              Ocultar itens
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              Ver itens
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => navigate(`/app/separacao/${sol.id}`)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#4169E1] hover:bg-[#3558C8] text-white text-xs sm:text-sm font-medium rounded-lg transition cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Abrir Separação
                        </button>

                        {!isFinalizada(sol.status) && (
                          <button
                            type="button"
                            onClick={() => abrirModalExcluir(sol)}
                            disabled={excluindoId === sol.id}
                            title="Excluir solicitação"
                            aria-label={`Excluir solicitação ${sol.id.slice(0, 8)}`}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-[#E5E8F0] text-gray-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Lista expandida dos itens */}
                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-dashed border-[#E5E8F0] flex flex-wrap gap-2">
                        {sol.itens.map((it) => (
                          <span
                            key={it.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#F5F7FB] border border-[#E5E8F0] text-gray-700"
                          >
                            <Package2 className="w-3.5 h-3.5 text-[#4169E1]" />
                            <span>{it.produto}</span>
                            {it.grupoOriginalNome && (
                              <span className="text-[10px] text-indigo-600 font-normal">
                                (unificado de {it.grupoOriginalNome})
                              </span>
                            )}
                            <span className="px-1.5 py-0.2 rounded bg-white border border-[#E5E8F0] text-[11px] font-bold text-gray-800">
                              {Number(it.quantidade) || 1}x
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-3 space-y-3 bg-[#F5F7FB]/50">
              {solicitacoesFiltradas.map((sol) => {
                const statusMeta = getStatusMeta(sol.status);
                const totalUnidades = getTotalUnidades(sol.itens);
                const isExpanded = !!expandidos[sol.id];

                return (
                  <div
                    key={sol.id}
                    className="bg-white p-3.5 rounded-xl border border-[#E5E8F0] shadow-2xs space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-bold text-gray-900">#{sol.id.slice(0, 8)}</span>
                        <span className="text-[11px] text-gray-400 block">{fmtData(sol.criadaEm)}</span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusMeta.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                        {sol.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-[#F5F7FB] p-2.5 rounded-lg border border-[#E5E8F0]">
                      <div>
                        <span className="text-gray-400 block font-medium">Unidade</span>
                        <span className="text-gray-800 font-semibold">{sol.unidadeNome}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block font-medium">Resumo</span>
                        <span className="text-gray-800 font-semibold">
                          {sol.itens.length} {sol.itens.length === 1 ? 'grupo' : 'grupos'} ({totalUnidades} un.)
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpandido(sol.id)}
                      className="w-full py-1.5 text-xs font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-lg border border-[#E5E8F0] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          Ocultar itens <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Ver itens ({sol.itens.length}) <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>

                    {isExpanded && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {sol.itens.map((it) => (
                          <span
                            key={it.id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs bg-[#F5F7FB] border border-[#E5E8F0] text-gray-700"
                          >
                            <Package2 className="w-3 h-3 text-[#4169E1]" />
                            {it.produto}
                            {it.grupoOriginalNome ? ` (de: ${it.grupoOriginalNome})` : ''} ({Number(it.quantidade) || 1}x)
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/app/separacao/${sol.id}`)}
                        className="flex-1 min-h-[42px] flex items-center justify-center gap-1.5 px-4 py-2 bg-[#4169E1] hover:bg-[#3558C8] text-white text-xs font-bold rounded-xl transition cursor-pointer"
                      >
                        <span>Abrir Separação</span>
                        <span aria-hidden="true">→</span>
                      </button>
                      {!isFinalizada(sol.status) && (
                        <button
                          type="button"
                          onClick={() => abrirModalExcluir(sol)}
                          disabled={excluindoId === sol.id}
                          title="Excluir solicitação"
                          aria-label={`Excluir solicitação ${sol.id.slice(0, 8)}`}
                          className="min-h-[42px] w-11 flex items-center justify-center rounded-xl border border-[#E5E8F0] text-gray-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50 transition cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      {modalExcluirSol && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E5E8F0] shadow-xl w-full max-w-md p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-gray-900">
                Excluir Solicitação #{modalExcluirSol.id.slice(0, 8)}
              </h3>
              <p className="text-xs text-gray-500 mt-1">
                Unidade: <strong>{modalExcluirSol.unidadeNome}</strong>. Informe o motivo da exclusão abaixo.
              </p>
            </div>

            <textarea
              rows={3}
              value={justificativaExclusao}
              onChange={(e) => setJustificativaExclusao(e.target.value)}
              placeholder="Descreva o motivo da exclusão..."
              className="w-full px-3 py-2 border border-[#E5E8F0] rounded-xl text-sm text-gray-800 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none resize-none"
              autoFocus
            />

            {erroModalExcluir && (
              <p className="text-xs text-rose-600 font-medium">{erroModalExcluir}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setModalExcluirSol(null);
                  setErroModalExcluir(null);
                }}
                disabled={excluindoId === modalExcluirSol.id}
                className="px-4 py-2 rounded-xl border border-[#E5E8F0] text-xs sm:text-sm font-medium text-gray-600 hover:bg-gray-50 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarExclusao}
                disabled={excluindoId === modalExcluirSol.id}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
              >
                {excluindoId === modalExcluirSol.id ? 'Excluindo...' : 'Confirmar Exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
