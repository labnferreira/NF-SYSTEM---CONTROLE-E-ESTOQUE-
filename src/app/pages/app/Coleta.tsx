import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import {
  ExternalLink,
  Scan,
  CheckCircle2,
  AlertTriangle,
  Clock,
  FilterX,
  Eye,
  SlidersHorizontal,
  RefreshCw,
  FlaskConical,
  Trash2,
  X,
  RotateCcw,
  Search,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Cloud,
} from 'lucide-react';
import {
  ColetaAtendimento,
  DecisaoNaoColetadoRecebimento,
  FiltrosColeta,
} from '../../types/coleta';
import {
  obterColetas,
  filtrarColetas,
  confirmarBipagemLote,
  aplicarDecisaoAmostrasNaoColetadas,
  extrairCodigosBarrasTexto,
  ItemNaoColetadoBipado,
  sincronizarColetasRemotas,
  obterInfoEtiquetaAmostra,
  mesclarListasColetas,
  registrarColetasRecebidas,
} from '../../services/coletaService';
import { getSession } from '../../utils/session';
import ModalConfirmarColeta from '../../components/ModalConfirmarColeta';
import ModalDetalheColeta from '../../components/ModalDetalheColeta';

type OrdenacaoColuna = 'codigo' | 'data' | 'etiquetas' | 'unidade' | 'status' | 'coletadora';
type DirecaoOrdenacao = 'asc' | 'desc';
type FiltroRapidoStatus = 'todos' | 'pendentes' | 'confirmados' | 'nao_coletados';

const LIMITE_ETIQUETAS_RESUMO = 4;

const obterDataHojeBr = (): string => {
  const hoje = new Date();
  const dia = String(hoje.getDate()).padStart(2, '0');
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const ano = hoje.getFullYear();
  return `${dia}/${mes}/${ano}`;
};

const deslocarDataBr = (dataBrBase: string, deltaDias: number): string => {
  const m = String(dataBrBase || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const dataRef = m
    ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
    : new Date();
  dataRef.setDate(dataRef.getDate() + deltaDias);
  const dia = String(dataRef.getDate()).padStart(2, '0');
  const mes = String(dataRef.getMonth() + 1).padStart(2, '0');
  const ano = dataRef.getFullYear();
  return `${dia}/${mes}/${ano}`;
};

const brParaIsoDate = (dataBr: string): string => {
  const m = String(dataBr || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
};

const isoParaBrDate = (dataIso: string): string => {
  const m = String(dataIso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
};

export default function Coleta() {
  const session = getSession();
  const usuarioNome = session?.nome || 'Coletadora';
  const dataHojeFormatada = useMemo(() => obterDataHojeBr(), []);

  const [coletas, setColetas] = useState<ColetaAtendimento[]>([]);
  const [filtros, setFiltros] = useState<FiltrosColeta>(() => ({
    codigo: '',
    data: obterDataHojeBr(),
    etiquetas: '',
    unidade: '',
    status: '',
    coletadora: '',
  }));
  const [buscaGlobal, setBuscaGlobal] = useState('');
  const [filtroRapidoStatus, setFiltroRapidoStatus] = useState<FiltroRapidoStatus>('todos');
  const [comandasExpandidas, setComandasExpandidas] = useState<Record<string, boolean>>({});
  const [ultimaSincronizacao, setUltimaSincronizacao] = useState<string>('');

  const [ordenacao, setOrdenacao] = useState<{
    coluna: OrdenacaoColuna | null;
    direcao: DirecaoOrdenacao;
  }>({
    coluna: null,
    direcao: 'desc',
  });
  const [sincronizando, setSincronizando] = useState(false);

  // Modais de Conferência (2º Bip) e Detalhes
  const [modalConferirAberto, setModalConferirAberto] = useState(false);
  const [coletaParaConferir, setColetaParaConferir] = useState<ColetaAtendimento | null>(null);
  const [modalDetalheAberto, setModalDetalheAberto] = useState(false);
  const [coletaParaDetalhe, setColetaParaDetalhe] = useState<ColetaAtendimento | null>(null);

  // Leitor Rápido Global (Barra superior - Múltiplas etiquetas de uma vez)
  const [bipRapidoTexto, setBipRapidoTexto] = useState('');
  const [bipRapidoFeedback, setBipRapidoFeedback] = useState<{
    tipo: 'sucesso' | 'erro';
    mensagem: string;
  } | null>(null);

  // Modal de decisão (Alicotar / Descarte) para etiquetas bipadas que estavam como Não coletado
  const [itensNaoColetadosModal, setItensNaoColetadosModal] = useState<ItemNaoColetadoBipado[]>([]);
  const [decisoesNaoColetados, setDecisoesNaoColetados] = useState<
    Record<string, DecisaoNaoColetadoRecebimento>
  >({});
  const [erroModalNaoColetados, setErroModalNaoColetados] = useState<string | null>(null);

  const codigosBipRapidoFila = useMemo(
    () => extrairCodigosBarrasTexto(bipRapidoTexto),
    [bipRapidoTexto]
  );

  const carregarDados = () => {
    const dados = obterColetas();
    setColetas(dados);
  };

  const marcarHoraSincronizacao = () => {
    const agora = new Date();
    setUltimaSincronizacao(
      agora.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
  };

  useEffect(() => {
    carregarDados();
    void sincronizarColetasRemotas().then((remotos) => {
      setColetas((prev) => mesclarListasColetas(remotos, prev));
      marcarHoraSincronizacao();
    });

    const handleAtualizacao = (e: Event) => {
      const detail = (e as CustomEvent<ColetaAtendimento[]>)?.detail;
      if (Array.isArray(detail)) {
        setColetas(detail);
      } else {
        carregarDados();
      }
      marcarHoraSincronizacao();
    };

    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'labstock.coletas.v2') {
        carregarDados();
      }
    };

    window.addEventListener('labstock:coletas-atualizadas', handleAtualizacao);
    window.addEventListener('storage', handleStorage);

    const handleFocus = () => {
      carregarDados();
      void sincronizarColetasRemotas().then((remotos) => {
        setColetas((prev) => mesclarListasColetas(remotos, prev));
        marcarHoraSincronizacao();
      });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        carregarDados();
        void sincronizarColetasRemotas().then((remotos) => {
          setColetas((prev) => mesclarListasColetas(remotos, prev));
          marcarHoraSincronizacao();
        });
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      void sincronizarColetasRemotas().then((remotos) => {
        setColetas((prev) => mesclarListasColetas(remotos, prev));
        marcarHoraSincronizacao();
      });
    }, 3000);

    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel('labstock_coletas_sync');
        bc.onmessage = (ev: MessageEvent) => {
          if (Array.isArray(ev?.data?.itens)) {
            const consolidada = registrarColetasRecebidas(ev.data.itens as ColetaAtendimento[]);
            setColetas((prev) => mesclarListasColetas(consolidada, prev));
          } else {
            carregarDados();
          }
          marcarHoraSincronizacao();
          void sincronizarColetasRemotas().then((remotos) => {
            setColetas((prev) => mesclarListasColetas(remotos, prev));
            marcarHoraSincronizacao();
          });
        };
      } catch {
        bc = null;
      }
    }

    return () => {
      window.removeEventListener('labstock:coletas-atualizadas', handleAtualizacao);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
      if (bc) {
        try {
          bc.close();
        } catch {}
      }
    };
  }, []);

  const handleSincronizarManual = async () => {
    setSincronizando(true);
    try {
      const remotos = await sincronizarColetasRemotas();
      setColetas((prev) => mesclarListasColetas(remotos, prev));
      marcarHoraSincronizacao();
    } finally {
      setSincronizando(false);
    }
  };

  // Filtragem e ordenação
  const coletasFiltradasEOrdenadas = useMemo(() => {
    let filtradas = filtrarColetas(coletas, filtros);

    if (filtroRapidoStatus === 'pendentes') {
      filtradas = filtradas.filter((c) => c.status !== 'confirmado');
    } else if (filtroRapidoStatus === 'confirmados') {
      filtradas = filtradas.filter((c) => c.status === 'confirmado');
    } else if (filtroRapidoStatus === 'nao_coletados') {
      filtradas = filtradas.filter((c) =>
        c.amostras.some(
          (a) =>
            a.situacaoColeta === 'nao_coletado' ||
            a.statusItem === 'nao_coletado' ||
            Boolean(a.decisaoNaoColetado)
        )
      );
    }

    const termoGlobal = buscaGlobal.trim().toLowerCase();
    if (termoGlobal) {
      filtradas = filtradas.filter((c) => {
        if (c.codigo.toLowerCase().includes(termoGlobal)) return true;
        if (c.data.toLowerCase().includes(termoGlobal)) return true;
        if (c.unidade.toLowerCase().includes(termoGlobal)) return true;
        if ((c.coletadora || '').toLowerCase().includes(termoGlobal)) return true;
        if ((c.conferente || '').toLowerCase().includes(termoGlobal)) return true;
        return c.amostras.some((a) =>
          a.codigoBarrasEtiqueta.toLowerCase().includes(termoGlobal)
        );
      });
    }

    return [...filtradas].sort((a, b) => {
      if (!ordenacao.coluna) {
        return String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''));
      }

      let valA: string = '';
      let valB: string = '';

      switch (ordenacao.coluna) {
        case 'codigo':
          valA = a.codigo;
          valB = b.codigo;
          break;
        case 'data':
          valA = a.data;
          valB = b.data;
          break;
        case 'etiquetas':
          valA = `${a.amostrasConfirmadas}/${a.totalAmostras}`;
          valB = `${b.amostrasConfirmadas}/${b.totalAmostras}`;
          break;
        case 'unidade':
          valA = a.unidade;
          valB = b.unidade;
          break;
        case 'status':
          valA = a.status;
          valB = b.status;
          break;
        case 'coletadora':
          valA = a.coletadora;
          valB = b.coletadora;
          break;
      }

      const cmp = valA.localeCompare(valB, 'pt-BR', { numeric: true });
      return ordenacao.direcao === 'asc' ? cmp : -cmp;
    });
  }, [coletas, filtros, filtroRapidoStatus, buscaGlobal, ordenacao]);

  // Coletas do período selecionado (Hoje por padrão, ou data filtrada / todos os dias)
  const coletasDoPeriodo = useMemo(() => {
    const fData = filtros.data.trim().toLowerCase();
    if (!fData) return coletas;
    return coletas.filter((c) => String(c.data || '').trim().toLowerCase().includes(fData));
  }, [coletas, filtros.data]);

  // Contadores KPIs (refletem o dia selecionado, por padrão Hoje)
  const kpis = useMemo(() => {
    const total = coletasDoPeriodo.length;
    const confirmadas = coletasDoPeriodo.filter((c) => c.status === 'confirmado').length;
    const pendentes = coletasDoPeriodo.filter((c) => c.status !== 'confirmado').length;
    const comNaoColetado = coletasDoPeriodo.filter((c) =>
      c.amostras.some(
        (a) =>
          a.situacaoColeta === 'nao_coletado' ||
          a.statusItem === 'nao_coletado' ||
          Boolean(a.decisaoNaoColetado)
      )
    ).length;
    const totalAmostrasGeral = coletasDoPeriodo.reduce(
      (acc, c) => acc + (c.totalAmostras || c.amostras.length),
      0
    );
    const totalAmostrasFiltradas = coletasFiltradasEOrdenadas.reduce(
      (acc, c) => acc + (c.totalAmostras || c.amostras.length),
      0
    );
    return {
      total,
      confirmadas,
      pendentes,
      comNaoColetado,
      totalAmostrasGeral,
      totalAmostrasFiltradas,
    };
  }, [coletasDoPeriodo, coletasFiltradasEOrdenadas]);

  const handleMudarOrdenacao = (coluna: OrdenacaoColuna) => {
    setOrdenacao((prev) => {
      if (prev.coluna === coluna) {
        return {
          coluna,
          direcao: prev.direcao === 'asc' ? 'desc' : 'asc',
        };
      }
      return {
        coluna,
        direcao: 'asc',
      };
    });
  };

  const handleLimparFiltros = () => {
    setFiltros({
      codigo: '',
      data: dataHojeFormatada,
      etiquetas: '',
      unidade: '',
      status: '',
      coletadora: '',
    });
    setBuscaGlobal('');
    setFiltroRapidoStatus('todos');
  };

  const temFiltroAtivo =
    filtros.codigo.trim() !== '' ||
    filtros.etiquetas.trim() !== '' ||
    filtros.unidade.trim() !== '' ||
    filtros.status.trim() !== '' ||
    filtros.coletadora.trim() !== '' ||
    filtros.data.trim() !== dataHojeFormatada ||
    buscaGlobal.trim() !== '' ||
    filtroRapidoStatus !== 'todos';

  const toggleExpandirComanda = (id: string) => {
    setComandasExpandidas((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const processarBipRapido = () => {
    if (codigosBipRapidoFila.length === 0) return;

    const res = confirmarBipagemLote(codigosBipRapidoFila, usuarioNome);
    carregarDados();

    if (res.naoColetadosBipados.length > 0) {
      const mapaInicial: Record<string, DecisaoNaoColetadoRecebimento> = {};
      for (const item of res.naoColetadosBipados) {
        if (item.amostra.decisaoNaoColetado) {
          mapaInicial[item.amostra.id] = item.amostra.decisaoNaoColetado;
        }
      }
      setDecisoesNaoColetados(mapaInicial);
      setErroModalNaoColetados(null);
      setItensNaoColetadosModal(res.naoColetadosBipados);
    }

    setBipRapidoFeedback({
      tipo: res.sucesso && res.naoEncontrados.length === 0 ? 'sucesso' : res.sucesso ? 'sucesso' : 'erro',
      mensagem: res.mensagem,
    });

    setBipRapidoTexto('');
    setTimeout(() => {
      setBipRapidoFeedback(null);
    }, 6000);
  };

  const handleBipRapidoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    processarBipRapido();
  };

  const handleSelecionarDecisaoNaoColetado = (
    amostraId: string,
    decisao: DecisaoNaoColetadoRecebimento
  ) => {
    setErroModalNaoColetados(null);
    setDecisoesNaoColetados((prev) => ({
      ...prev,
      [amostraId]: decisao,
    }));
  };

  const handleConfirmarDecisoesNaoColetados = () => {
    const pendentesSemEscolha = itensNaoColetadosModal.filter(
      (item) => !decisoesNaoColetados[item.amostra.id]
    );
    if (pendentesSemEscolha.length > 0) {
      setErroModalNaoColetados(
        'Selecione Alicotar ou Descarte para todas as amostras listadas antes de confirmar.'
      );
      return;
    }

    const payload = itensNaoColetadosModal.map((item) => ({
      coletaId: item.coletaId,
      amostraId: item.amostra.id,
      decisao: decisoesNaoColetados[item.amostra.id],
    }));

    const resultado = aplicarDecisaoAmostrasNaoColetadas(payload, usuarioNome);
    carregarDados();
    setItensNaoColetadosModal([]);
    setDecisoesNaoColetados({});
    setErroModalNaoColetados(null);

    if (resultado.sucesso) {
      setBipRapidoFeedback({
        tipo: 'sucesso',
        mensagem: resultado.mensagem,
      });
      setTimeout(() => {
        setBipRapidoFeedback(null);
      }, 6000);
    }
  };

  const resumoDecisoesModal = useMemo(() => {
    let alicotar = 0;
    let descarte = 0;
    for (const item of itensNaoColetadosModal) {
      const escolha = decisoesNaoColetados[item.amostra.id];
      if (escolha === 'alicotar') alicotar += 1;
      if (escolha === 'descarte') descarte += 1;
    }
    return { alicotar, descarte };
  }, [itensNaoColetadosModal, decisoesNaoColetados]);

  const handleAbrirConferencia = (c: ColetaAtendimento) => {
    setColetaParaConferir(c);
    setModalConferirAberto(true);
  };

  const handleAbrirDetalhe = (c: ColetaAtendimento) => {
    setColetaParaDetalhe(c);
    setModalDetalheAberto(true);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Cabeçalho da Página */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Rastreabilidade de Coleta</h1>
            <span className="bg-blue-100 text-blue-800 text-xs font-semibold px-2.5 py-0.5 rounded-full">
              Dupla Bipagem
            </span>
            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <Cloud className="w-3 h-3 text-emerald-600" />
              Sincronizado na Nuvem (Todos os Perfis)
              {ultimaSincronizacao ? ` • ${ultimaSincronizacao}` : ''}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Acompanhamento compartilhado em tempo real das comandas registradas no Novo Atendimento / Coleta e conferência física de recebimento (2º bip).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSincronizarManual()}
            disabled={sincronizando}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? 'animate-spin text-blue-600' : ''}`} />
            Atualizar
          </button>
          <Link
            to="/coleta"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Cadastrar Nova Coleta
          </Link>
        </div>
      </div>

      {/* Cartões KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Total Comandas
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-slate-900">{kpis.total}</span>
            <span className="text-xs text-slate-400 font-medium">Cadastradas</span>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider block flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Confirmadas
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-emerald-800">{kpis.confirmadas}</span>
            <span className="text-xs text-emerald-600 font-medium">100% Etiquetas OK</span>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider block flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Pendentes
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-amber-700">{kpis.pendentes}</span>
            <span className="text-xs text-amber-600 font-medium">Aguardando 2º Bip</span>
          </div>
        </div>
      </div>

      {/* Leitor Rápido Global (Barra de Bipagem Rápida em Lote) */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-xl p-4 shadow-md">
        <form
          onSubmit={handleBipRapidoSubmit}
          className="flex flex-col lg:flex-row lg:items-start justify-between gap-4"
        >
          <div className="flex items-start gap-2.5">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg shrink-0 mt-0.5">
              <Scan className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block">
                Leitor Rápido - 2ª Bipagem (Recebimento / Conferência)
              </span>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Bipe várias etiquetas seguidas (uma por linha, espaço ou vírgula) e clique em <strong>Bipar</strong> para confirmar todas de uma vez.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2 w-full lg:w-[500px]">
            <div className="flex-1 space-y-1">
              <textarea
                rows={2}
                value={bipRapidoTexto}
                onChange={(e) => setBipRapidoTexto(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    processarBipRapido();
                  }
                }}
                placeholder="Bipe a etiqueta física..."
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:ring-2 focus:ring-emerald-500 focus:outline-none resize-y"
              />
              {codigosBipRapidoFila.length > 0 && (
                <div className="flex items-center justify-between text-[11px] text-emerald-300 px-0.5">
                  <span className="font-semibold">
                    {codigosBipRapidoFila.length} etiqueta(s) na fila para confirmar
                  </span>
                  <span className="text-slate-400 text-[10px]">Ctrl+Enter para confirmar</span>
                </div>
              )}
            </div>

            <div className="flex sm:flex-col gap-1.5 shrink-0">
              <button
                type="submit"
                className="flex-1 sm:flex-none px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition shrink-0"
              >
                Bipar
              </button>
              {bipRapidoTexto.trim() !== '' && (
                <button
                  type="button"
                  onClick={() => setBipRapidoTexto('')}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-600 text-[11px] font-semibold rounded-lg transition flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Limpar
                </button>
              )}
            </div>
          </div>
        </form>

        {bipRapidoFeedback && (
          <div
            className={`mt-2.5 p-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
              bipRapidoFeedback.tipo === 'sucesso'
                ? 'bg-emerald-950/80 text-emerald-200 border border-emerald-800'
                : 'bg-red-950/80 text-red-200 border border-red-800'
            }`}
          >
            {bipRapidoFeedback.tipo === 'sucesso' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{bipRapidoFeedback.mensagem}</span>
          </div>
        )}
      </div>

      {/* Tabela de Coletas Otimizada para Alto Volume Diário */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        {/* Barra Superior de Filtros Rápidos, Busca Global e Paginação */}
        <div className="p-3.5 border-b border-slate-200 bg-slate-50/90 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Abas Rápidas de Status */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setFiltroRapidoStatus('todos');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                  filtroRapidoStatus === 'todos'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Todas as comandas ({kpis.total})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFiltroRapidoStatus('pendentes');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border flex items-center gap-1.5 ${
                  filtroRapidoStatus === 'pendentes'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                    : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Aguardando 2º Bip ({kpis.pendentes})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFiltroRapidoStatus('confirmados');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border flex items-center gap-1.5 ${
                  filtroRapidoStatus === 'confirmados'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                    : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Já Confirmadas ({kpis.confirmadas})
              </button>
              {kpis.comNaoColetado > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltroRapidoStatus('nao_coletados');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border flex items-center gap-1.5 ${
                    filtroRapidoStatus === 'nao_coletados'
                      ? 'bg-red-600 text-white border-red-600 shadow-2xs'
                      : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                  }`}
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Com Não Coletado / Decisão ({kpis.comNaoColetado})
                </button>
              )}
            </div>

            {/* Busca Global */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={buscaGlobal}
                  onChange={(e) => {
                    setBuscaGlobal(e.target.value);
                  }}
                  placeholder="Busca rápida (comanda, tubo, nome)..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
                {buscaGlobal && (
                  <button
                    type="button"
                    onClick={() => {
                      setBuscaGlobal('');
                    }}
                    className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Linha de Filtro Rápido por Dia + Resumo de Contagem */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Período:
              </span>

              <div className="inline-flex items-center bg-white border border-slate-200 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setFiltros((prev) => ({
                      ...prev,
                      data: deslocarDataBr(prev.data || dataHojeFormatada, -1),
                    }));
                  }}
                  title="Dia anterior"
                  aria-label="Dia anterior"
                  className="px-1.5 py-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition border-r border-slate-200"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="date"
                  aria-label="Buscar data específica"
                  value={brParaIsoDate(filtros.data)}
                  onChange={(e) => {
                    const br = isoParaBrDate(e.target.value);
                    setFiltros((prev) => ({
                      ...prev,
                      data: br || dataHojeFormatada,
                    }));
                  }}
                  className="px-2 py-0.5 text-[11px] font-semibold bg-transparent text-slate-700 focus:outline-none"
                  title="Escolher uma data específica no calendário"
                />
                <button
                  type="button"
                  onClick={() => {
                    setFiltros((prev) => ({
                      ...prev,
                      data: deslocarDataBr(prev.data || dataHojeFormatada, 1),
                    }));
                  }}
                  title="Próximo dia"
                  aria-label="Próximo dia"
                  className="px-1.5 py-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition border-l border-slate-200"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setFiltros((prev) => ({ ...prev, data: '' }));
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition border ${
                  filtros.data === ''
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Todos os dias
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600 font-medium">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Exibindo <strong>{coletasFiltradasEOrdenadas.length}</strong> de{' '}
                  <strong>{coletas.length}</strong> comanda(s)
                </span>
                <span className="text-slate-400">•</span>
                <span className="text-slate-500">
                  <strong>{kpis.totalAmostrasFiltradas}</strong> amostra(s)/tubo(s)
                </span>
              </div>

              {temFiltroAtivo && (
                <button
                  type="button"
                  onClick={handleLimparFiltros}
                  className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1 font-semibold hover:underline"
                >
                  <FilterX className="w-3.5 h-3.5" />
                  Limpar filtros
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tabela Principal com Cabeçalho Fixo para Alto Volume */}
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 shadow-2xs">
              {/* Linha 1: Títulos das Colunas com Ícone de Ordenação ⇅ */}
              <tr className="bg-slate-100 text-slate-700 text-xs font-semibold border-b border-slate-200 select-none">
                <th
                  onClick={() => handleMudarOrdenacao('codigo')}
                  className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-200/70 transition w-28"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Código</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('data')}
                  className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-200/70 transition w-28"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Data</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('etiquetas')}
                  className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-200/70 transition"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Etiquetas</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('unidade')}
                  className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-200/70 transition w-24"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Unidade</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('status')}
                  className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-200/70 transition w-32"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Status</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('coletadora')}
                  className="px-3.5 py-2.5 cursor-pointer hover:bg-slate-200/70 transition w-48"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Coletadora</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th className="px-3.5 py-2.5 text-right w-28">
                  <span>Ações</span>
                </th>
              </tr>

              {/* Linha 2: Campos de Filtro Inline Logo Abaixo do Cabeçalho */}
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-3.5 py-1.5">
                  <input
                    aria-label="Filtrar por código"
                    type="text"
                    value={filtros.codigo}
                    onChange={(e) => {
                      setFiltros((prev) => ({ ...prev, codigo: e.target.value }));
                    }}
                    placeholder="Código"
                    className="w-full px-2 py-1 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-3.5 py-1.5">
                  <input
                    aria-label="Filtrar por data"
                    type="text"
                    value={filtros.data}
                    onChange={(e) => {
                      setFiltros((prev) => ({ ...prev, data: e.target.value }));
                    }}
                    placeholder="Data"
                    className="w-full px-2 py-1 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-3.5 py-1.5">
                  <input
                    aria-label="Filtrar por etiquetas"
                    type="text"
                    value={filtros.etiquetas}
                    onChange={(e) => {
                      setFiltros((prev) => ({ ...prev, etiquetas: e.target.value }));
                    }}
                    placeholder="Etiquetas / Código de barras"
                    className="w-full px-2 py-1 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-3.5 py-1.5">
                  <input
                    aria-label="Filtrar por unidade"
                    type="text"
                    value={filtros.unidade}
                    onChange={(e) => {
                      setFiltros((prev) => ({ ...prev, unidade: e.target.value }));
                    }}
                    placeholder="Unidade"
                    className="w-full px-2 py-1 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-3.5 py-1.5">
                  <input
                    aria-label="Filtrar por status"
                    type="text"
                    value={filtros.status}
                    onChange={(e) => {
                      setFiltros((prev) => ({ ...prev, status: e.target.value }));
                    }}
                    placeholder="Status"
                    className="w-full px-2 py-1 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-3.5 py-1.5">
                  <input
                    aria-label="Filtrar por coletadora"
                    type="text"
                    value={filtros.coletadora}
                    onChange={(e) => {
                      setFiltros((prev) => ({ ...prev, coletadora: e.target.value }));
                    }}
                    placeholder="Coletadora"
                    className="w-full px-2 py-1 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-3.5 py-1.5 text-right" />
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-xs">
              {coletasFiltradasEOrdenadas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    <Scan className="w-9 h-9 mx-auto text-slate-300 mb-2" />
                    <p className="font-semibold text-slate-600">Nenhum registro de coleta no momento.</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      As comandas registradas na página de Novo Atendimento / Coleta aparecerão automaticamente aqui para todos os perfis.
                    </p>
                    {filtros.data !== '' && coletas.length > 0 && (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => {
                            setFiltros((prev) => ({ ...prev, data: '' }));
                          }}
                          className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Ver comandas de outros dias ({coletas.length} no histórico)
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                coletasFiltradasEOrdenadas.map((item) => {
                  const isExpandida =
                    Boolean(comandasExpandidas[item.id]) ||
                    filtros.etiquetas.trim() !== '' ||
                    buscaGlobal.trim() !== '';
                  const amostrasVisiveis = isExpandida
                    ? item.amostras
                    : item.amostras.slice(0, LIMITE_ETIQUETAS_RESUMO);
                  const qtdOcultas = Math.max(0, item.amostras.length - amostrasVisiveis.length);
                  const pctConcluido =
                    item.totalAmostras > 0
                      ? Math.min(100, Math.round((item.amostrasConfirmadas / item.totalAmostras) * 100))
                      : 0;
                  const horaCriacao = item.criadoEm
                    ? new Date(item.criadoEm).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '';

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/90 transition text-slate-800 align-top"
                    >
                      {/* Código */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono">
                        <span className="font-bold text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                          {item.codigo}
                        </span>
                      </td>

                      {/* Data */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="font-medium text-slate-800">{item.data}</span>
                          {horaCriacao && (
                            <span className="text-[10px] text-slate-400">{horaCriacao}</span>
                          )}
                        </div>
                      </td>

                      {/* Etiquetas (Compacto com barra de progresso e expansão sob demanda) */}
                      <td className="px-3.5 py-2.5">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-800">
                              ({item.amostrasConfirmadas}/{item.totalAmostras} etiquetas)
                            </span>
                            <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  item.status === 'confirmado' ? 'bg-emerald-500' : 'bg-amber-500'
                                }`}
                                style={{ width: `${pctConcluido}%` }}
                              />
                            </div>
                            {item.amostras.length > LIMITE_ETIQUETAS_RESUMO && (
                              <button
                                type="button"
                                onClick={() => toggleExpandirComanda(item.id)}
                                className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-full flex items-center gap-0.5 transition"
                              >
                                {isExpandida ? (
                                  <>
                                    <ChevronUp className="w-3 h-3" />
                                    Recolher
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3 h-3" />
                                    +{qtdOcultas} etiqueta(s)
                                  </>
                                )}
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            {amostrasVisiveis.map((a) => {
                              const info = obterInfoEtiquetaAmostra(a);
                              const naoColetadoOrigem =
                                a.situacaoColeta === 'nao_coletado' || a.statusItem === 'nao_coletado';
                              const isAlicotar = a.decisaoNaoColetado === 'alicotar';
                              const isDescarte = a.decisaoNaoColetado === 'descarte';
                              return (
                                <span
                                  key={a.id}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-mono ${
                                    isAlicotar
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                      : naoColetadoOrigem || isDescarte
                                      ? 'bg-red-50 border-red-200 text-red-800'
                                      : a.bipadoConfirmacao
                                      ? 'bg-emerald-50/60 border-emerald-200 text-slate-800'
                                      : 'bg-slate-100 border-slate-200 text-slate-700'
                                  }`}
                                >
                                  <span>{a.codigoBarrasEtiqueta}</span>
                                  {info.tipoOrigem === 'local' && (
                                    <span className="font-sans text-[10px] font-bold px-1 rounded bg-blue-100 text-blue-700">
                                      Local • Ex.{info.codigoTipoExame}
                                    </span>
                                  )}
                                  {info.tipoOrigem === 'terceirizado' && (
                                    <span className="font-sans text-[10px] font-bold px-1 rounded bg-purple-100 text-purple-700">
                                      Terceirizado
                                    </span>
                                  )}
                                  {isAlicotar ? (
                                    <span className="font-sans text-[10px] font-bold px-1.5 rounded bg-emerald-600 text-white">
                                      Alicotar
                                    </span>
                                  ) : isDescarte ? (
                                    <span className="font-sans text-[10px] font-bold px-1.5 rounded bg-red-700 text-white">
                                      Descarte
                                    </span>
                                  ) : naoColetadoOrigem ? (
                                    <span className="font-sans text-[10px] font-bold px-1 rounded bg-red-600 text-white">
                                      Não coletado
                                    </span>
                                  ) : (
                                    <span className="font-sans text-[10px] font-bold px-1 rounded bg-emerald-100 text-emerald-800">
                                      Coletado
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </td>

                      {/* Unidade */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                          {item.unidade}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                            item.status === 'confirmado'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {item.status === 'confirmado' ? 'Confirmado' : 'Pendente'}
                        </span>
                      </td>

                      {/* Coletadora */}
                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-col">
                          <span className="font-medium text-slate-800">
                            {item.coletadora || 'Não informado'}
                          </span>
                          {item.conferente && item.conferente !== item.coletadora && (
                            <span className="text-[10px] text-slate-400">
                              Conf.: {item.conferente}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Ações */}
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleAbrirConferencia(item)}
                            title="2ª Bipagem / Conferir Amostras"
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold transition flex items-center gap-1 shadow-2xs"
                          >
                            <Scan className="w-3 h-3" />
                            Conferir
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAbrirDetalhe(item)}
                            title="Ver detalhes da comanda"
                            className="p-1 hover:bg-slate-200 text-slate-600 rounded transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modais */}
      <ModalConfirmarColeta
        aberto={modalConferirAberto}
        coletaInicial={coletaParaConferir}
        aoFechar={() => {
          setModalConferirAberto(false);
          setColetaParaConferir(null);
        }}
        aoAtualizar={() => {
          carregarDados();
        }}
        usuarioLogadoNome={usuarioNome}
      />

      <ModalDetalheColeta
        aberto={modalDetalheAberto}
        coleta={coletaParaDetalhe}
        aoFechar={() => {
          setModalDetalheAberto(false);
          setColetaParaDetalhe(null);
        }}
        aoAbrirConferencia={(c) => {
          setColetaParaConferir(c);
          setModalConferirAberto(true);
        }}
      />

      {/* Modal de Decisão para Etiquetas Bipadas que Estavam Marcadas como Não Coletado */}
      {itensNaoColetadosModal.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Amostras Marcadas como Não Coletado"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/20 text-amber-400 rounded-lg border border-amber-400/30">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                    Atenção na 2ª Bipagem
                  </span>
                  <h2 className="text-base font-bold leading-tight">
                    Amostra(s) Registrada(s) como Não Coletado
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setItensNaoColetadosModal([]);
                  setDecisoesNaoColetados({});
                  setErroModalNaoColetados(null);
                }}
                aria-label="Fechar modal de decisão"
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumo */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-slate-600">
                As etiquetas marcadas como <strong>Coletado</strong> já foram analisadas e confirmadas. Defina o destino das{' '}
                <strong>{itensNaoColetadosModal.length}</strong> etiqueta(s) abaixo:
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                  {resumoDecisoesModal.alicotar} Alicotar
                </span>
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold text-[11px]">
                  {resumoDecisoesModal.descarte} Descarte
                </span>
              </div>
            </div>

            {/* Lista de Amostras Não Coletadas */}
            <div className="p-6 overflow-y-auto space-y-3 flex-1">
              {erroModalNaoColetados && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{erroModalNaoColetados}</span>
                </div>
              )}

              {itensNaoColetadosModal.map((item, idx) => {
                const info = obterInfoEtiquetaAmostra(item.amostra);
                const escolha = decisoesNaoColetados[item.amostra.id];
                const isAlicotar = escolha === 'alicotar';
                const isDescarte = escolha === 'descarte';

                return (
                  <div
                    key={item.amostra.id}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                      isAlicotar
                        ? 'bg-emerald-50/50 border-emerald-300'
                        : isDescarte
                        ? 'bg-red-50/50 border-red-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {item.amostra.codigoBarrasEtiqueta}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-mono">
                          Comanda #{item.codigoComanda}
                        </span>
                        {info.tipoOrigem === 'local' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                            Local • Ex.{info.codigoTipoExame}
                          </span>
                        )}
                        {info.tipoOrigem === 'terceirizado' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
                            Terceirizado
                          </span>
                        )}
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white">
                          Não coletado
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 pl-8">
                        Coletadora: <strong className="text-slate-700">{item.coletadora}</strong> • Data:{' '}
                        <strong className="text-slate-700">{item.data}</strong> • Unidade:{' '}
                        <strong className="text-slate-700">{item.unidade}</strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pl-8 sm:pl-0">
                      <button
                        type="button"
                        aria-pressed={isAlicotar}
                        onClick={() => handleSelecionarDecisaoNaoColetado(item.amostra.id, 'alicotar')}
                        className={`px-3.5 py-1.5 rounded-lg text-xs border transition flex items-center gap-1.5 ${
                          isAlicotar
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 font-bold shadow-sm ring-2 ring-emerald-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300 font-semibold'
                        }`}
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        Alicotar
                      </button>

                      <button
                        type="button"
                        aria-pressed={isDescarte}
                        onClick={() => handleSelecionarDecisaoNaoColetado(item.amostra.id, 'descarte')}
                        className={`px-3.5 py-1.5 rounded-lg text-xs border transition flex items-center gap-1.5 ${
                          isDescarte
                            ? 'bg-red-600 hover:bg-red-700 text-white border-red-700 font-bold shadow-sm ring-2 ring-red-200'
                            : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-300 font-semibold'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Descarte
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setItensNaoColetadosModal([]);
                  setDecisoesNaoColetados({});
                  setErroModalNaoColetados(null);
                }}
                className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-medium transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarDecisoesNaoColetados}
                className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Confirmar Decisão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
