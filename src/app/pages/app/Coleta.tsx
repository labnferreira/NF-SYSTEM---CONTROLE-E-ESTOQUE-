import { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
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
  Package,
  Camera,
  Settings,
  FileSearch,
} from 'lucide-react';
import {
  ColetaAtendimento,
  ConfiguracaoColetaParametros,
  DecisaoNaoColetadoRecebimento,
  FiltrosColeta,
} from '../../types/coleta';
import {
  COLETA_CONFIG_UPDATED_EVENT,
  obterColetas,
  excluirColetaComandaAsync,
  filtrarColetas,
  confirmarBipagemLote,
  aplicarDecisaoAmostrasNaoColetadas,
  extrairSequenciaCodigosBarrasTexto,
  ItemNaoColetadoBipado,
  sincronizarColetasRemotas,
  sincronizarLotesAmostrasParaTriagem,
  obterInfoEtiquetaAmostra,
  analisarEtiquetaColeta,
  mesclarListasColetas,
  registrarColetasRecebidas,
  salvarNovoAtendimentoAsync,
  registrarLoteAmostrasParaColeta,
  carregarUsuariosResponsaveisColeta,
  filtrarUsuariosResponsaveisColeta,
  obterConfiguracaoColeta,
  sincronizarConfiguracaoColeta,
  validarCodigoEtiquetaColeta,
  formatarMensagemCodigoForaPadrao,
  UsuarioResponsavelColeta,
} from '../../services/coletaService';
import { amostrasListUnits, AmostrasUnit } from '../../utils/amostrasApi';
import { getSession } from '../../utils/session';
import ModalConfirmarColeta from '../../components/ModalConfirmarColeta';
import ModalDetalheColeta from '../../components/ModalDetalheColeta';
import ModalConferenciaRecebimentoCaixas from '../../components/ModalConferenciaRecebimentoCaixas';
import ModalLeitorCameraColeta from '../../components/ModalLeitorCameraColeta';
import ModalConfiguracaoColeta from '../../components/ModalConfiguracaoColeta';
import ModalConferenciaPdfTriagem from '../../components/ModalConferenciaPdfTriagem';
import { useIsMobile } from '../../components/ui/use-mobile';

type OrdenacaoColuna = 'codigo' | 'data' | 'etiquetas' | 'unidade' | 'status' | 'coletadora';
type DirecaoOrdenacao = 'asc' | 'desc';
type FiltroRapidoStatus = 'todos' | 'pendentes' | 'confirmados' | 'nao_coletados';

type AmostraNaoEncontradaClassificacao = {
  codigoBarras: string;
  quantidadeTubos: number;
  unidadeOrigem: string;
  unidadeCustom: string;
  coletadora: string;
  coletadoraCustom: string;
  tipoClassificacao: 'local' | 'terceirizado';
  codigoComanda: string;
};

const parseDataBrParaDate = (dataBr: string): Date | null => {
  const match = String(dataBr || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const dia = Number(match[1]);
  const mes = Number(match[2]) - 1;
  const ano = Number(match[3]);
  const dt = new Date(ano, mes, dia);
  if (Number.isNaN(dt.getTime())) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
};

const passouDeUmDiaSemConferencia = (dataBr: string): boolean => {
  const dt = parseDataBrParaDate(dataBr);
  if (!dt) return false;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const diffDias = Math.floor((hoje.getTime() - dt.getTime()) / 86_400_000);
  return diffDias > 1;
};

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

  const [searchParams, setSearchParams] = useSearchParams();
  const dataParam = searchParams.get('data') || '';
  const unidadeParam = searchParams.get('unidade') || searchParams.get('fromUnidade') || '';
  const codigoParam = searchParams.get('codigo') || searchParams.get('lote') || '';
  const caixasParam = searchParams.get('caixas') || '';

  const temDeepLinkEspecifico = Boolean(codigoParam || caixasParam === '1');

  const dataInicial = useMemo(() => {
    if (!dataParam || !temDeepLinkEspecifico) return obterDataHojeBr();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataParam)) {
      return isoParaBrDate(dataParam);
    }
    return dataParam;
  }, [dataParam, temDeepLinkEspecifico]);

  const [coletas, setColetas] = useState<ColetaAtendimento[]>([]);
  const [filtros, setFiltros] = useState<FiltrosColeta>(() => ({
    codigo: codigoParam,
    data: dataInicial,
    etiquetas: '',
    unidade: unidadeParam,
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
  const [modalCaixasAberto, setModalCaixasAberto] = useState(() => caixasParam === '1');
  const [modalCameraAberto, setModalCameraAberto] = useState(false);
  const [modalConfigColetaAberto, setModalConfigColetaAberto] = useState(false);
  const [modalConferenciaPdfAberto, setModalConferenciaPdfAberto] = useState(false);
  const [configColeta, setConfigColeta] = useState<ConfiguracaoColetaParametros>(() =>
    obterConfiguracaoColeta()
  );
  const somenteLeituraConfig = Boolean(
    session && session.role === 'auditoria' && !session.permissions?.rights?.coleta?.write
  );
  const [unidadeConferenciaPreselecionada, setUnidadeConferenciaPreselecionada] = useState<string>('');
  const [dataConferenciaPreselecionada, setDataConferenciaPreselecionada] = useState<string>('');
  const isMobile = useIsMobile();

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

  // Modal de seleção e classificação para amostras não encontradas na triagem
  const [itensNaoEncontradosModal, setItensNaoEncontradosModal] = useState<
    AmostraNaoEncontradaClassificacao[]
  >([]);
  const [erroModalNaoEncontrados, setErroModalNaoEncontrados] = useState<string | null>(null);
  const [salvandoNaoEncontrados, setSalvandoNaoEncontrados] = useState(false);
  const [opcoesUnidadesOrigem, setOpcoesUnidadesOrigem] = useState<AmostrasUnit[]>([]);
  const [opcoesColetadorasOrigem, setOpcoesColetadorasOrigem] = useState<UsuarioResponsavelColeta[]>([]);

  const codigosBipRapidoFila = useMemo(
    () => extrairSequenciaCodigosBarrasTexto(bipRapidoTexto),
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
    const sincronizarTudo = async (forcarReconciliacao = false) => {
      const remotos = await sincronizarColetasRemotas();
      setColetas(remotos);
      const reconciliados = await sincronizarLotesAmostrasParaTriagem(filtros.data, {
        forcar: forcarReconciliacao,
      });
      setColetas(reconciliados);
      marcarHoraSincronizacao();
    };

    carregarDados();
    void sincronizarTudo(true);
    void sincronizarConfiguracaoColeta().then(setConfigColeta);

    const handleConfigAtualizada = (ev: Event) => {
      const detail = (ev as CustomEvent<ConfiguracaoColetaParametros>)?.detail;
      if (detail) {
        setConfigColeta(detail);
      } else {
        setConfigColeta(obterConfiguracaoColeta());
      }
    };
    window.addEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);

    // Carrega unidades e coletadoras disponíveis para eventual classificação de amostras não encontradas
    void amostrasListUnits()
      .then((lista) => {
        if (Array.isArray(lista)) {
          setOpcoesUnidadesOrigem(lista.filter((u) => u && u.active !== false));
        }
      })
      .catch(() => { });

    void carregarUsuariosResponsaveisColeta()
      .then((lista) => {
        setOpcoesColetadorasOrigem(filtrarUsuariosResponsaveisColeta(lista));
      })
      .catch(() => { });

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
      void sincronizarTudo(false);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        carregarDados();
        void sincronizarTudo(false);
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      void sincronizarTudo(false);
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
      window.removeEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);
      window.removeEventListener('labstock:coletas-atualizadas', handleAtualizacao);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
      if (bc) {
        try {
          bc.close();
        } catch { }
      }
    };
  }, []);

  useEffect(() => {
    const d = searchParams.get('data');
    const u = searchParams.get('unidade') || searchParams.get('fromUnidade');
    const c = searchParams.get('codigo') || searchParams.get('lote');
    const cx = searchParams.get('caixas');

    if (d && !c && cx !== '1') {
      // Remove parâmetro ?data= antigo da URL para que o F5 sempre inicie no dia atual
      const next = new URLSearchParams(searchParams);
      next.delete('data');
      setSearchParams(next, { replace: true });
      setFiltros((prev) => ({
        ...prev,
        data: obterDataHojeBr(),
      }));
      return;
    }

    if ((d !== null && (c || cx === '1')) || u !== null || c !== null) {
      setFiltros((prev) => ({
        ...prev,
        data: d && (c || cx === '1') ? (/^\d{4}-\d{2}-\d{2}$/.test(d) ? isoParaBrDate(d) : d) : prev.data,
        unidade: u !== null ? u : prev.unidade,
        codigo: c !== null ? c : prev.codigo,
      }));
    }
    if (cx === '1') {
      setModalCaixasAberto(true);
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    void sincronizarLotesAmostrasParaTriagem(filtros.data).then((reconciliados) => {
      setColetas((prev) => mesclarListasColetas(reconciliados, prev));
    });
  }, [filtros.data]);

  const handleSincronizarManual = async () => {
    setSincronizando(true);
    try {
      const remotos = await sincronizarColetasRemotas();
      setColetas((prev) => mesclarListasColetas(remotos, prev));
      const reconciliados = await sincronizarLotesAmostrasParaTriagem(filtros.data, {
        forcar: true,
      });
      setColetas((prev) => mesclarListasColetas(reconciliados, prev));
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

    let mensagemFeedback = res.mensagem;
    let tipoFeedback: 'sucesso' | 'erro' =
      res.sucesso && res.naoEncontrados.length === 0 ? 'sucesso' : res.sucesso ? 'sucesso' : 'erro';

    if (res.naoEncontrados.length > 0) {
      const contagemValidos = new Map<string, number>();
      const codigosInvalidos: string[] = [];

      for (const cod of res.naoEncontrados) {
        const limpo = String(cod || '').trim();
        if (!limpo) continue;
        if (!validarCodigoEtiquetaColeta(limpo, configColeta).valido) {
          if (!codigosInvalidos.includes(limpo)) codigosInvalidos.push(limpo);
          continue;
        }
        contagemValidos.set(limpo, (contagemValidos.get(limpo) || 0) + 1);
      }

      if (contagemValidos.size > 0) {
        const itensClassificacao: AmostraNaoEncontradaClassificacao[] = Array.from(
          contagemValidos.entries()
        ).map(([codigoBarras, quantidadeTubos]) => {
          const analise = analisarEtiquetaColeta(codigoBarras, configColeta);
          return {
            codigoBarras,
            quantidadeTubos,
            unidadeOrigem: '',
            unidadeCustom: '',
            coletadora: '',
            coletadoraCustom: '',
            tipoClassificacao: analise.tipoOrigem === 'terceirizado' ? 'terceirizado' : 'local',
            codigoComanda: analise.comandaExtraida || '',
          };
        });

        setErroModalNaoEncontrados(null);
        setItensNaoEncontradosModal(itensClassificacao);
      }

      if (codigosInvalidos.length > 0) {
        tipoFeedback = 'erro';
        mensagemFeedback = formatarMensagemCodigoForaPadrao(codigosInvalidos, configColeta);
      }
    }

    setBipRapidoFeedback({
      tipo: tipoFeedback,
      mensagem: mensagemFeedback,
    });

    setBipRapidoTexto('');
    setTimeout(() => {
      setBipRapidoFeedback(null);
    }, 6000);
  };

  const atualizarItemNaoEncontrado = (
    idx: number,
    patch: Partial<AmostraNaoEncontradaClassificacao>
  ) => {
    setErroModalNaoEncontrados(null);
    setItensNaoEncontradosModal((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const handleConfirmarNaoEncontrados = async () => {
    if (salvandoNaoEncontrados || itensNaoEncontradosModal.length === 0) return;

    for (const item of itensNaoEncontradosModal) {
      if (!validarCodigoEtiquetaColeta(item.codigoBarras.trim(), configColeta).valido) {
        setErroModalNaoEncontrados(
          formatarMensagemCodigoForaPadrao([item.codigoBarras], configColeta)
        );
        return;
      }
      const unidadeEfetiva =
        item.unidadeOrigem === '__OUTRO__' ? item.unidadeCustom.trim() : item.unidadeOrigem.trim();
      const coletadoraEfetiva =
        item.coletadora === '__OUTRO__' ? item.coletadoraCustom.trim() : item.coletadora.trim();

      if (!unidadeEfetiva) {
        setErroModalNaoEncontrados(
          `Selecione de onde vem a amostra "${item.codigoBarras}" (Matriz ou Unidade).`
        );
        return;
      }
      if (!coletadoraEfetiva) {
        setErroModalNaoEncontrados(
          `Informe quem é a coletadora/responsável pela amostra "${item.codigoBarras}".`
        );
        return;
      }
      if (unidadeEfetiva === 'MTZ' && !item.codigoComanda.trim()) {
        setErroModalNaoEncontrados(
          `Informe o número da comanda para a amostra da Matriz "${item.codigoBarras}".`
        );
        return;
      }
    }

    setSalvandoNaoEncontrados(true);
    setErroModalNaoEncontrados(null);

    try {
      const hojeBr = obterDataHojeBr();
      const hojeIso = brParaIsoDate(hojeBr) || new Date().toISOString().slice(0, 10);

      // Agrupa amostras da Matriz por (comanda, coletadora) e de Unidades por (unidade, coletadora)
      const gruposMatriz = new Map<
        string,
        { codigo: string; coletadora: string; codigos: string[]; tubosPorCodigo: Record<string, number> }
      >();
      const gruposUnidade = new Map<
        string,
        { unidadeNome: string; coletadora: string; codigos: string[] }
      >();

      const todosCodigosConfirmar: string[] = [];

      for (const item of itensNaoEncontradosModal) {
        const unidadeEfetiva =
          item.unidadeOrigem === '__OUTRO__' ? item.unidadeCustom.trim() : item.unidadeOrigem.trim();
        const coletadoraEfetiva =
          item.coletadora === '__OUTRO__' ? item.coletadoraCustom.trim() : item.coletadora.trim();

        for (let q = 0; q < item.quantidadeTubos; q++) {
          todosCodigosConfirmar.push(item.codigoBarras);
        }

        if (unidadeEfetiva === 'MTZ') {
          const comanda = item.codigoComanda.trim();
          const chave = `${comanda}__${coletadoraEfetiva.toLowerCase()}`;
          const grp = gruposMatriz.get(chave) || {
            codigo: comanda,
            coletadora: coletadoraEfetiva,
            codigos: [],
            tubosPorCodigo: {},
          };
          grp.codigos.push(item.codigoBarras);
          grp.tubosPorCodigo[item.codigoBarras] =
            (grp.tubosPorCodigo[item.codigoBarras] || 0) + item.quantidadeTubos;
          gruposMatriz.set(chave, grp);
        } else {
          const chave = `${unidadeEfetiva.toLowerCase()}__${coletadoraEfetiva.toLowerCase()}`;
          const grp = gruposUnidade.get(chave) || {
            unidadeNome: unidadeEfetiva,
            coletadora: coletadoraEfetiva,
            codigos: [],
          };
          for (let q = 0; q < item.quantidadeTubos; q++) {
            grp.codigos.push(item.codigoBarras);
          }
          gruposUnidade.set(chave, grp);
        }
      }

      for (const grp of gruposMatriz.values()) {
        await salvarNovoAtendimentoAsync({
          codigo: grp.codigo,
          data: hojeBr,
          coletadora: grp.coletadora,
          unidade: 'MTZ',
          codigosBarras: grp.codigos,
          quantidadeTubosPorCodigo: grp.tubosPorCodigo,
        });
      }

      for (const grp of gruposUnidade.values()) {
        const unitMatch = opcoesUnidadesOrigem.find(
          (u) => u.name.trim().toLowerCase() === grp.unidadeNome.trim().toLowerCase()
        );
        await registrarLoteAmostrasParaColeta({
          unidadeNome: grp.unidadeNome,
          unidadeId: unitMatch?.id,
          usuarioNome: grp.coletadora,
          dataEnvio: hojeIso,
          codigosBarras: grp.codigos,
        });
      }

      // Após registrar a origem e coletadora, confirma a bipagem na triagem
      const resBip = confirmarBipagemLote(todosCodigosConfirmar, usuarioNome);
      carregarDados();

      setItensNaoEncontradosModal([]);
      setErroModalNaoEncontrados(null);
      setBipRapidoFeedback({
        tipo: 'sucesso',
        mensagem: `${itensNaoEncontradosModal.length} amostra(s) classificada(s) e confirmada(s) na triagem. ${resBip.mensagem}`,
      });
      setTimeout(() => {
        setBipRapidoFeedback(null);
      }, 6000);
    } catch (err) {
      setErroModalNaoEncontrados(
        err instanceof Error ? err.message : 'Não foi possível registrar a classificação da amostra.'
      );
    } finally {
      setSalvandoNaoEncontrados(false);
    }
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

  const handleExcluirComanda = async (c: ColetaAtendimento) => {
    const res = await excluirColetaComandaAsync(c);
    if (res.sucesso) {
      setModalDetalheAberto(false);
      setColetaParaDetalhe(null);
      setModalConferirAberto(false);
      setColetaParaConferir(null);
      setColetas((prev) => prev.filter((item) => item.id !== c.id));
      carregarDados();
      setBipRapidoFeedback({ tipo: 'sucesso', mensagem: res.mensagem });
      setTimeout(() => setBipRapidoFeedback(null), 5000);
    } else {
      setBipRapidoFeedback({ tipo: 'erro', mensagem: res.mensagem });
      setTimeout(() => setBipRapidoFeedback(null), 5000);
    }
  };

  return (
    <div className="p-4 md:p-5 space-y-4 max-w-7xl mx-auto">
      {/* Cabeçalho Enxuto */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Triagem de Coleta</h1>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModalConferenciaPdfAberto(true)}
            className="px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-900 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
            title="Importar PDF de etiquetas do WorkLab Web e comparar via IA com as amostras cadastradas no dia"
          >
            <FileSearch className="w-3.5 h-3.5 text-indigo-600" />
            Conferência PDF (IA)
          </button>
          <button
            type="button"
            onClick={() => setModalConfigColetaAberto(true)}
            className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
            title="Configurar quantidade de caracteres e prefixos iniciais aceitos em /coleta e /amostras"
          >
            <Settings className="w-3.5 h-3.5 text-indigo-600" />
            Configuração de Coleta
          </button>
          <button
            type="button"
            onClick={() => {
              setUnidadeConferenciaPreselecionada('');
              setDataConferenciaPreselecionada('');
              setModalCaixasAberto(true);
            }}
            className="px-3.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
            title="Conferir recebimento físico de caixas térmicas enviadas pelas filiais"
          >
            <Package className="w-3.5 h-3.5 text-amber-600" />
            Confirmação de Recebimento de Caixas
          </button>
          <button
            type="button"
            onClick={() => void handleSincronizarManual()}
            disabled={sincronizando}
            title="Atualizar lista"
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sincronizando ? 'animate-spin text-blue-600' : ''}`} />
            Atualizar
          </button>
          <Link
            to="/coleta"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-1.5 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Cadastrar Nova Coleta
          </Link>
        </div>
      </div>

      {/* Cartões KPIs Compactos (Clicáveis para filtrar) */}
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setFiltroRapidoStatus('todos')}
          className={`text-left px-4 py-2.5 rounded-xl border transition flex items-center justify-between ${filtroRapidoStatus === 'todos'
            ? 'bg-[#4169E1] text-white border-[#4169E1] shadow-xs'
            : 'bg-white text-slate-800 border-[#E5E8F0] hover:bg-[#F8FAFC]'
            }`}
        >
          <span
            className={`text-[11px] font-semibold uppercase tracking-wider ${filtroRapidoStatus === 'todos' ? 'text-blue-100' : 'text-slate-500'
              }`}
          >
            Total Comandas
          </span>
          <span className="text-xl font-bold">{kpis.total}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setFiltroRapidoStatus((prev) => (prev === 'confirmados' ? 'todos' : 'confirmados'))
          }
          className={`text-left px-4 py-2.5 rounded-xl border transition flex items-center justify-between ${filtroRapidoStatus === 'confirmados'
            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
            : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50/50'
            }`}
        >
          <span
            className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1 ${filtroRapidoStatus === 'confirmados' ? 'text-emerald-100' : 'text-emerald-700'
              }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Confirmadas
          </span>
          <span className="text-xl font-bold">{kpis.confirmadas}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setFiltroRapidoStatus((prev) => (prev === 'pendentes' ? 'todos' : 'pendentes'))
          }
          className={`text-left px-4 py-2.5 rounded-xl border transition flex items-center justify-between ${filtroRapidoStatus === 'pendentes'
            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
            : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50/50'
            }`}
        >
          <span
            className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1 ${filtroRapidoStatus === 'pendentes' ? 'text-amber-100' : 'text-amber-700'
              }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Pendentes
          </span>
          <span className="text-xl font-bold">{kpis.pendentes}</span>
        </button>
      </div>

      {/* Estação de Triagem e Leitor de Amostras */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-800 rounded-2xl p-4 md:p-5 shadow-lg text-white">
        <form onSubmit={handleBipRapidoSubmit} className="space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Lado Esquerdo: Identificação da Estação de Bipagem */}
            <div className="flex items-center gap-3.5 shrink-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 shadow-inner">
                <Scan className="w-6 h-6 text-indigo-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-white">
                    Triagem de Amostras
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Leitor Pronto
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Bipe o código de barras com leitor óptico ou insira em lote para conferência
                </p>
              </div>
            </div>

            {/* Lado Direito: Input estilizado de leitura rápida + Botões */}
            <div className="flex-1 w-full lg:max-w-2xl">
              <div className="flex items-stretch gap-2">
                <div className="relative flex-1">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Scan className="w-4 h-4 text-indigo-400" />
                  </div>
                  <textarea
                    rows={1}
                    value={bipRapidoTexto}
                    onChange={(e) => setBipRapidoTexto(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        processarBipRapido();
                      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        processarBipRapido();
                      }
                    }}
                    placeholder="Bipe a etiqueta física..."
                    className="w-full pl-10 pr-20 py-2.5 text-xs font-mono bg-slate-800/80 hover:bg-slate-800 focus:bg-slate-900 border border-slate-700 focus:border-indigo-400 rounded-xl text-white placeholder-slate-400 focus:ring-2 focus:ring-indigo-400/40 focus:outline-none transition resize-none leading-relaxed"
                  />
                  {bipRapidoTexto.trim() !== '' && (
                    <button
                      type="button"
                      onClick={() => setBipRapidoTexto('')}
                      className="absolute right-2.5 top-2.5 text-[11px] font-semibold text-slate-400 hover:text-white px-2 py-0.5 rounded-md hover:bg-white/10 transition cursor-pointer"
                      title="Limpar campo"
                    >
                      Limpar
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setModalCameraAberto(true)}
                  className="px-3.5 py-2.5 bg-slate-700 hover:bg-slate-600 active:scale-98 text-white text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 shrink-0 cursor-pointer min-h-[44px]"
                  title="Ler código de barras pela câmera do celular"
                >
                  <Camera className="w-4 h-4 text-indigo-400" />
                  <span className="hidden sm:inline">Câmera</span>
                </button>

                <button
                  type="submit"
                  className="px-5 py-2.5 bg-gradient-to-r from-indigo-500 to-blue-600 hover:from-indigo-600 hover:to-blue-700 active:scale-98 text-white text-xs font-bold rounded-xl transition shadow-md shadow-indigo-900/40 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer min-h-[44px]"
                >
                  <Scan className="w-4 h-4" />
                  Bipar
                </button>
              </div>

              {/* Informações de fila e atalhos */}
              <div className="flex items-center justify-between text-[11px] mt-1.5 px-1">
                <span className="text-slate-400 text-[10px]">
                  💡 Pressione <kbd className="px-1 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[9px]">Enter</kbd> após bipar • Aceita leitor fixo ou manual
                </span>
                {codigosBipRapidoFila.length > 0 && (
                  <span className="font-bold text-indigo-300 bg-indigo-500/20 px-2 py-0.5 rounded-md border border-indigo-400/30">
                    {codigosBipRapidoFila.length} etiqueta(s) na fila para confirmar
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Tags visuais das etiquetas na fila quando houver mais de 1 código */}
          {codigosBipRapidoFila.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Etiquetas detectadas:
              </span>
              {codigosBipRapidoFila.slice(0, 12).map((cod) => (
                <span
                  key={cod}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-800 text-indigo-200 border border-indigo-400/20"
                >
                  {cod}
                </span>
              ))}
              {codigosBipRapidoFila.length > 12 && (
                <span className="text-[10px] text-slate-400 font-semibold">
                  +{codigosBipRapidoFila.length - 12} mais...
                </span>
              )}
            </div>
          )}
        </form>

        {bipRapidoFeedback && (
          <div
            className={`mt-3 p-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition shadow-sm ${bipRapidoFeedback.tipo === 'sucesso'
              ? 'bg-emerald-950/80 text-emerald-200 border border-emerald-500/40'
              : 'bg-rose-950/80 text-rose-200 border border-rose-500/40'
              }`}
          >
            {bipRapidoFeedback.tipo === 'sucesso' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span className="flex-1">{bipRapidoFeedback.mensagem}</span>
          </div>
        )}
      </div>

      {/* Tabela de Coletas */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        {/* Barra Única: Data + Busca Rápida */}
        <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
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
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition border ${filtros.data === ''
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
            >
              Todos os dias
            </button>

            {temFiltroAtivo && (
              <button
                type="button"
                onClick={handleLimparFiltros}
                className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1 font-semibold hover:underline ml-1"
              >
                <FilterX className="w-3.5 h-3.5" />
                Limpar filtros
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={buscaGlobal}
              onChange={(e) => {
                setBuscaGlobal(e.target.value);
              }}
              placeholder="Busca rápida (comanda, tubo, nome)..."
              className="w-full pl-8 pr-7 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
            {buscaGlobal && (
              <button
                type="button"
                onClick={() => {
                  setBuscaGlobal('');
                }}
                className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Tabela Principal Desktop vs Lista em Cards Mobile */}
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          {!isMobile ? (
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

                        {/* Etiquetas */}
                        <td className="px-3.5 py-2.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-800">
                                ({item.amostrasConfirmadas}/{item.totalAmostras} etiquetas)
                              </span>
                              {item.status === 'pendente' ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                  Pendente de confirmação
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  100% Confirmado
                                </span>
                              )}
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
                                const atrasadaSemConferencia =
                                  !a.bipadoConfirmacao && passouDeUmDiaSemConferencia(item.data);
                                return (
                                  <span
                                    key={a.id}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-mono ${isAlicotar || a.bipadoConfirmacao
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                      : naoColetadoOrigem || isDescarte || atrasadaSemConferencia
                                        ? 'bg-red-50 border-red-300 text-red-900'
                                        : 'bg-amber-50 border-amber-300 text-amber-900'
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
                                    {(a.quantidadeTubos ?? 1) > 1 && (
                                      <span
                                        className={`font-sans text-[10px] font-bold px-1 rounded border ${a.bipadoConfirmacao
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : atrasadaSemConferencia
                                            ? 'bg-red-50 text-red-800 border-red-200'
                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                          }`}
                                      >
                                        {a.bipsConfirmados ?? 0}/{a.quantidadeTubos} tubos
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
                                    ) : a.bipadoConfirmacao ? (
                                      <span className="font-sans text-[10px] font-bold px-1 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                        Triado
                                      </span>
                                    ) : atrasadaSemConferencia ? (
                                      <span className="font-sans text-[10px] font-bold px-1 rounded bg-red-100 text-red-800 border border-red-200">
                                        Pendente
                                      </span>
                                    ) : (
                                      <span className="font-sans text-[10px] font-bold px-1 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                        Pendente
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
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase ${item.status === 'confirmado'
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
          ) : (
            /* Lista em Cards para Mobile (< 768px) */
            <div className="divide-y divide-slate-100 p-2 sm:p-3 space-y-3">
              {coletasFiltradasEOrdenadas.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  <Scan className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-sm text-slate-600">Nenhum registro encontrado</p>
                  <p className="text-xs text-slate-400 mt-1">Ajuste os filtros ou a data selecionada</p>
                </div>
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

                  return (
                    <div
                      key={`mobile-${item.id}`}
                      className="bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-2xs space-y-3"
                    >
                      {/* Header do Card: Código + Status + Data */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-xs text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                            {item.codigo}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${item.status === 'confirmado'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                          >
                            {item.status === 'confirmado' ? 'Confirmado' : 'Pendente'}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-slate-500">
                          {item.data}
                        </span>
                      </div>

                      {/* Origem e Coletador */}
                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Unidade</span>
                          <span className="font-semibold text-slate-700 truncate block">{item.unidade}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Coletadora</span>
                          <span className="font-medium text-slate-700 truncate block">{item.coletadora || 'Não informado'}</span>
                        </div>
                      </div>

                      {/* Resumo de Etiquetas com Progresso */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700">
                            {item.amostrasConfirmadas}/{item.totalAmostras} etiquetas bipadas
                          </span>
                          <span className="text-[11px] font-extrabold text-slate-500">
                            {pctConcluido}%
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${pctConcluido === 100 ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                            style={{ width: `${pctConcluido}%` }}
                          />
                        </div>

                        {/* Tags de amostras */}
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          {amostrasVisiveis.map((a) => {
                            const naoColetadoOrigem =
                              a.situacaoColeta === 'nao_coletado' || a.statusItem === 'nao_coletado';
                            const atrasadaSemConferencia =
                              !a.bipadoConfirmacao && passouDeUmDiaSemConferencia(item.data);
                            return (
                              <span
                                key={a.id}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono ${a.bipadoConfirmacao
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                  : naoColetadoOrigem || atrasadaSemConferencia
                                    ? 'bg-red-50 text-red-800 border-red-300'
                                    : 'bg-amber-50 text-amber-800 border-amber-300'
                                  }`}
                              >
                                {a.codigoBarrasEtiqueta}
                                <span className="font-sans font-bold">
                                  {a.bipadoConfirmacao
                                    ? 'Triado'
                                    : naoColetadoOrigem
                                      ? 'Não coletado'
                                      : 'Pendente'}
                                </span>
                              </span>
                            );
                          })}
                          {item.amostras.length > LIMITE_ETIQUETAS_RESUMO && (
                            <button
                              type="button"
                              onClick={() => toggleExpandirComanda(item.id)}
                              className="text-[10px] font-bold text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full"
                            >
                              {isExpandida ? 'Recolher' : `+${qtdOcultas}`}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Botões de Ação Mobile (>= 44px) */}
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => handleAbrirDetalhe(item)}
                          className="min-h-[44px] flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
                        >
                          <Eye className="w-4 h-4 text-slate-500" />
                          Detalhes
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAbrirConferencia(item)}
                          className="min-h-[44px] flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-xs cursor-pointer"
                        >
                          <Scan className="w-4 h-4" />
                          Conferir
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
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
        aoExcluir={handleExcluirComanda}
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
        aoExcluir={handleExcluirComanda}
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
            <div className="px-6 py-4 bg-white border-b border-[#E5E8F0] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-50 text-amber-600 rounded-lg border border-amber-200">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">
                    Atenção na 2ª Bipagem
                  </span>
                  <h2 className="text-base font-bold text-gray-900 leading-tight">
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
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg transition"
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
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${isAlicotar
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
                        className={`px-3.5 py-1.5 rounded-lg text-xs border transition flex items-center gap-1.5 ${isAlicotar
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
                        className={`px-3.5 py-1.5 rounded-lg text-xs border transition flex items-center gap-1.5 ${isDescarte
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
                className="px-6 py-2.5 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 text-white" />
                Confirmar Decisão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Classificação e Origem para Amostras Não Encontradas no Bip */}
      {itensNaoEncontradosModal.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Classificar Amostra Não Encontrada"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-6 py-4 bg-amber-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h2 className="text-base font-bold leading-tight">
                    Amostra(s) Não Encontrada(s) na Triagem
                  </h2>
                  <p className="text-xs text-amber-200 mt-0.5">
                    Classifique a amostra e informe a origem (de onde vem) e quem coletou para incluir e triar.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setItensNaoEncontradosModal([]);
                  setErroModalNaoEncontrados(null);
                }}
                aria-label="Fechar modal de amostra não encontrada"
                className="text-slate-300 hover:text-white transition p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {erroModalNaoEncontrados && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
                  {erroModalNaoEncontrados}
                </div>
              )}

              <div className="space-y-3">
                {itensNaoEncontradosModal.map((item, idx) => (
                  <div
                    key={`${item.codigoBarras}-${idx}`}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="font-mono font-bold text-sm text-slate-900">
                          {item.codigoBarras}
                        </span>
                        {item.quantidadeTubos > 1 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                            {item.quantidadeTubos} tubos
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => atualizarItemNaoEncontrado(idx, { tipoClassificacao: 'local' })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${item.tipoClassificacao === 'local'
                            ? 'bg-blue-600 text-white border-blue-700'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                        >
                          Exame Local
                        </button>
                        <button
                          type="button"
                          onClick={() => atualizarItemNaoEncontrado(idx, { tipoClassificacao: 'terceirizado' })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${item.tipoClassificacao === 'terceirizado'
                            ? 'bg-purple-600 text-white border-purple-700'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                        >
                          Terceirizado
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                          De onde vem (Origem) *
                        </label>
                        <select
                          aria-label={`Origem da amostra ${item.codigoBarras}`}
                          value={item.unidadeOrigem}
                          onChange={(e) =>
                            atualizarItemNaoEncontrado(idx, {
                              unidadeOrigem: e.target.value,
                              unidadeCustom: '',
                            })
                          }
                          className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        >
                          <option value="">Selecione a origem...</option>
                          <option value="MTZ">Matriz (MTZ)</option>
                          {opcoesUnidadesOrigem.map((u, uIdx) => (
                            <option key={u.id || `${u.name}-${uIdx}`} value={u.name}>
                              Unidade: {u.name}
                            </option>
                          ))}
                          <option value="__OUTRO__">Outra unidade / informar manualmente...</option>
                        </select>
                        {item.unidadeOrigem === '__OUTRO__' && (
                          <input
                            type="text"
                            aria-label={`Informar origem manual da amostra ${item.codigoBarras}`}
                            value={item.unidadeCustom}
                            onChange={(e) => atualizarItemNaoEncontrado(idx, { unidadeCustom: e.target.value })}
                            placeholder="Digite o nome da unidade..."
                            className="mt-1.5 w-full px-3 py-1.5 border border-slate-300 bg-white rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                          />
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                          Coletador(a) *
                        </label>
                        <select
                          aria-label={`Coletadora da amostra ${item.codigoBarras}`}
                          value={item.coletadora}
                          onChange={(e) =>
                            atualizarItemNaoEncontrado(idx, {
                              coletadora: e.target.value,
                              coletadoraCustom: '',
                            })
                          }
                          className="w-full px-3 py-2 border border-slate-300 bg-white rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        >
                          <option value="">Selecione a coletadora...</option>
                          {opcoesColetadorasOrigem.map((c, cIdx) => (
                            <option key={c.email || `${c.nome}-${cIdx}`} value={c.nome}>
                              {c.nome}
                            </option>
                          ))}
                          <option value="__OUTRO__">Outro / Digitar nome...</option>
                        </select>
                        {item.coletadora === '__OUTRO__' && (
                          <input
                            type="text"
                            aria-label={`Informar nome da coletadora da amostra ${item.codigoBarras}`}
                            value={item.coletadoraCustom}
                            onChange={(e) => atualizarItemNaoEncontrado(idx, { coletadoraCustom: e.target.value })}
                            placeholder="Digite o nome da coletadora..."
                            className="mt-1.5 w-full px-3 py-1.5 border border-slate-300 bg-white rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                          />
                        )}
                      </div>
                    </div>

                    {item.unidadeOrigem === 'MTZ' && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide mb-1">
                          Número da Comanda *
                        </label>
                        <input
                          type="text"
                          aria-label={`Número da comanda da amostra ${item.codigoBarras}`}
                          value={item.codigoComanda}
                          onChange={(e) => atualizarItemNaoEncontrado(idx, { codigoComanda: e.target.value })}
                          placeholder="Ex: 139012"
                          className="w-full sm:w-56 px-3 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                disabled={salvandoNaoEncontrados}
                onClick={() => {
                  setItensNaoEncontradosModal([]);
                  setErroModalNaoEncontrados(null);
                }}
                className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-medium transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvandoNaoEncontrados}
                onClick={() => void handleConfirmarNaoEncontrados()}
                className="px-6 py-2.5 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-60 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-white" />
                {salvandoNaoEncontrados ? 'Registrando...' : 'Registrar e Triar Amostra(s)'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal de Confirmação de Recebimento de Caixas direto na Triagem */}
      <ModalConferenciaRecebimentoCaixas
        open={modalCaixasAberto}
        onOpenChange={setModalCaixasAberto}
        dataReferenciaIso={dataConferenciaPreselecionada || brParaIsoDate(filtros.data) || brParaIsoDate(dataHojeFormatada)}
        unidadePreselecionadaId={unidadeConferenciaPreselecionada}
        usuarioNome={usuarioNome}
        onAbrirRastreamento={() => {
          window.location.href = '/app/financeiro/receita?rastrear=1';
        }}
        onConfirmado={(msg) => {
          setBipRapidoFeedback({ tipo: 'sucesso', mensagem: msg });
          setTimeout(() => setBipRapidoFeedback(null), 6000);
        }}
      />

      {/* Leitor de Código de Barras via Câmera do Celular */}
      <ModalLeitorCameraColeta
        aberto={modalCameraAberto}
        onFechar={() => setModalCameraAberto(false)}
        onDetectarCodigo={(cod) => {
          setBipRapidoTexto(cod);
          setTimeout(() => {
            processarBipRapido();
          }, 80);
        }}
      />

      {/* Conferência Diária de Etiquetas via PDF (WorkLab Web) + IA */}
      <ModalConferenciaPdfTriagem
        open={modalConferenciaPdfAberto}
        onOpenChange={setModalConferenciaPdfAberto}
        dataReferenciaInicialIso={brParaIsoDate(filtros.data) || brParaIsoDate(dataHojeFormatada)}
        coletasAtuais={coletas}
      />

      {/* Configuração de Coleta (Parâmetros de Aceitação para /coleta e /amostras) */}
      <ModalConfiguracaoColeta
        aberto={modalConfigColetaAberto}
        aoFechar={() => setModalConfigColetaAberto(false)}
        somenteLeitura={somenteLeituraConfig}
        aoSalvar={(novaCfg) => {
          setConfigColeta(novaCfg);
          setBipRapidoFeedback({
            tipo: 'sucesso',
            mensagem: 'Configuração de coleta salva e sincronizada para /coleta e /amostras.',
          });
          setTimeout(() => setBipRapidoFeedback(null), 5000);
        }}
      />
    </div>
  );
}
