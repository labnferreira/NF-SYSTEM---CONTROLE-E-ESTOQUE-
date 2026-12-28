import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Banknote,
  BarChart3,
  Boxes,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Eye,
  Filter,
  Loader2,
  Package,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  DollarSign,
  Truck,
  User,
  UserCheck,
  Wallet,
} from 'lucide-react';
import FinanceiroReceitaDashboard from '../../components/FinanceiroReceitaDashboard';
import ControleCaixasDevidosView from '../../components/ControleCaixasDevidosView';
import ModalRastreamentoEnvioCaixas from '../../components/ModalRastreamentoEnvioCaixas';
import {
  conciliarFaturamentoComCaixas,
  gerarChaveConciliacao,
  RelatorioCaixasDevidosGeral,
  MapaRegrasDuplicidadesCaixa,
  obterRegrasDuplicidadesCaixas,
  salvarRegrasDuplicidadesCaixas,
} from '../../services/conciliacaoCaixaFaturamentoService';
import { normalizarTexto } from '../../utils/planilhaFaturamentoParser';
import {
  obterFaturamentoDiarioUnidadesMes,
  FaturamentoDiarioUnidadeItem,
  obterFaturamentoUnidadesMes,
  FaturamentoUnidadeMesItem,
  obterConfiguracaoUnidades,
  MapaConfiguracaoUnidades,
} from '../../services/faturamentoUnidadesService';
import {
  obterDadosModeloParaMes,
  converterModeloParaEnvelope,
} from '../../data/faturamentoModeloNFSYSTEM';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import {
  EquipeUsuarioResumo,
  listarUsuariosEquipe,
  MATRIZ_UNIDADE_VALUE,
} from '../../utils/equipeApi';
import {
  amostrasCreateBatch,
  amostrasListEvents,
  amostrasListSendDates,
  amostrasListUnits,
  AmostrasSampleEvent,
  AmostrasUnit,
} from '../../utils/amostrasApi';
import {
  CaixaDiarioItem,
  CaixaExcluidoItem,
  deduplicarCaixas,
  FINANCEIRO_LOCAL_CAIXAS_KEY,
  FINANCEIRO_LOCAL_EXCLUIDOS_KEY,
  financeiroExcluirCaixaDiario,
  financeiroListarCaixasDiarios,
  financeiroRegistrarCaixaExcluido,
  financeiroRegistrarCaixasExcluidosLote,
  financeiroSalvarCaixaDiario,
} from '../../utils/financeiroApi';

export type { CaixaDiarioItem };

export interface CaixaPendenteEnvio {
  id: string;
  loteId?: string;
  unitId: string;
  unidadeNome: string;
  dataEnvio: string;
  horaEnvio?: string;
  boxesCount: number;
  qtdRecebidaMatriz?: number;
  refDates: string[];
  eventTimestamp?: string;
  boxStatus?: string | null;
  statusEnvio: 'pendente' | 'nao_recebido' | 'recebido' | 'conferido';
  numeroCaixa?: number;
  totalCaixasLote?: number;
}

export interface FluxoLancamentoMultiplo {
  pendenteId: string;
  unidadeNome: string;
  totalCaixas: number;
  caixaAtualIndex: number; // 0 para 1/3, 1 para 2/3, etc.
  refDates: string[];
  dataEnvio: string;
  caixasSalvos: {
    id: string;
    dataCaixa: string;
    valorTotal: number;
  }[];
}

const formatMoney = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

export const calcularTotalCaixa = (c: Partial<CaixaDiarioItem> | null | undefined): number => {
  if (!c) return 0;
  // Entradas: soma direta de todas as entradas faturadas (Dinheiro + PIX + Débito + Crédito + Outros)
  // O Envio de Dinheiro em Espécie (valorEnvioCaixa) é apenas informativo.
  // A dedução/diminuição do total ocorre apenas pelo valor das Saídas/despesas.
  const entradas =
    (Number(c.valorDinheiro) || 0) +
    (Number(c.valorPix) || 0) +
    (Number(c.valorDebito) || 0) +
    (Number(c.valorCredito) || 0) +
    (Number(c.valorOutros) || 0);
  const saidas = Number(c.valorSaida) || 0;
  return Math.max(0, entradas - saidas);
};

export const calcularTotalFaturadoCaixa = (c: Partial<CaixaDiarioItem> | null | undefined): number => {
  if (!c) return 0;
  return (
    (Number(c.valorDinheiro) || 0) +
    (Number(c.valorPix) || 0) +
    (Number(c.valorDebito) || 0) +
    (Number(c.valorCredito) || 0) +
    (Number(c.valorOutros) || 0)
  );
};

export const normalizarCaixa = (c: CaixaDiarioItem): CaixaDiarioItem => ({
  ...c,
  valorDinheiro: Number(c.valorDinheiro) || 0,
  valorPix: Number(c.valorPix) || 0,
  valorDebito: Number(c.valorDebito) || 0,
  valorCredito: Number(c.valorCredito) || 0,
  valorEnvioCaixa: Number(c.valorEnvioCaixa) || 0,
  valorSaida: Number(c.valorSaida) || 0,
  valorOutros: Number(c.valorOutros) || 0,
  valorTotal: calcularTotalCaixa(c),
});

export const isCaixaValidoVinculo = (
  c: CaixaDiarioItem,
  unidadesCadastradas: UnidadeResumo[],
  usuariosCadastrados: EquipeUsuarioResumo[]
): boolean => {
  if (!c) return false;
  const resp = (c.responsavel || '').trim();
  if (resp === 'Central Worklab (8188)' || resp === 'Lançamento Oficial Worklab') {
    return false;
  }
  return true;
};

const formatDate = (iso: string) => {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return iso;
};

const parseStatusCaixa = (status: string | null | undefined) => {
  const tokens = String(status || '')
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);

  const envioToken = tokens.find((item) => item.startsWith('sent') || item === 'not_sent') || '';
  const envio = envioToken.startsWith('sent') ? 'sent' : envioToken === 'not_sent' ? 'not_sent' : '';
  const recebimento = tokens.find(
    (item) => item === 'received' || item === 'not_received' || item === 'conferido' || item === 'checked'
  ) || '';
  const conferido = tokens.includes('checked') || tokens.includes('conferido');

  const boxesToken = tokens.find((t) => t.startsWith('boxes:') || t.startsWith('qtd:'));
  const boxesCount = boxesToken ? parseInt(boxesToken.split(':')[1], 10) : 1;

  const refToken = tokens.find((t) => t.startsWith('ref:') || t.startsWith('dates:'));
  const refDates = refToken ? refToken.split(':')[1].split(',').filter(Boolean) : [];

  return {
    envio,
    recebimento,
    conferido,
    boxesCount: Number.isNaN(boxesCount) || boxesCount < 1 ? 1 : boxesCount,
    refDates,
  };
};

const SESSION_RECEITA_DATA_INICIO = 'financeiro_receita_data_inicio';
const SESSION_RECEITA_DATA_FIM = 'financeiro_receita_data_fim';
const SESSION_RECEITA_DADOS_CARREGADOS = 'financeiro_receita_dados_carregados';
const SESSION_RECEITA_UNIDADE = 'financeiro_receita_unidade_filtro';
const SESSION_RECEITA_STATUS = 'financeiro_receita_status_filtro';
const SESSION_RECEITA_BUSCA = 'financeiro_receita_busca';
const SESSION_RECEITA_DATA_FILTRO = 'financeiro_receita_data_filtro';
const SESSION_RECEITA_ABA_ATIVA = 'financeiro_receita_aba_ativa';
const SESSION_RECEITA_SUBABA_CONFERENCIA = 'financeiro_receita_subaba_conferencia';

type AbaReceitaAtiva = 'dashboard' | 'caixas_diarios' | 'conferencia_caixas' | 'caixas_resolver';
type SubAbaConferenciaCaixas = 'pendentes' | 'nao_enviados';

export default function FinanceiroReceita() {
  const location = useLocation();
  const navigate = useNavigate();

  const getAbaFromPath = (pathname: string): AbaReceitaAtiva => {
    const p = pathname.toLowerCase();
    if (p.includes('/receita/dashboard') || p.includes('/receita/dashbord')) return 'dashboard';
    if (p.includes('/receita/diarios') || p.includes('/receita/diários')) return 'caixas_diarios';
    if (p.includes('/receita/caixas-a-serem-resolvidos') || p.includes('/receita/resolver')) return 'caixas_resolver';
    if (
      p.includes('/receita/pendentes') ||
      p.includes('/receita/caixas-devidos') ||
      p.includes('/receita/devidos') ||
      p.includes('/receita/conferencia')
    ) {
      return 'conferencia_caixas';
    }

    try {
      const saved = sessionStorage.getItem(SESSION_RECEITA_ABA_ATIVA);
      if (saved === 'caixas_pendentes' || saved === 'caixas_devidos') {
        return 'conferencia_caixas';
      }
      if (saved && ['dashboard', 'caixas_diarios', 'conferencia_caixas', 'caixas_resolver'].includes(saved)) {
        return saved as AbaReceitaAtiva;
      }
    } catch {
      // fallback
    }
    return 'caixas_diarios';
  };

  const getSubAbaFromPath = (pathname: string): SubAbaConferenciaCaixas => {
    const p = pathname.toLowerCase();
    if (p.includes('/receita/caixas-devidos') || p.includes('/receita/devidos')) return 'nao_enviados';
    if (p.includes('/receita/pendentes')) return 'pendentes';

    try {
      const savedLegacy = sessionStorage.getItem(SESSION_RECEITA_ABA_ATIVA);
      if (savedLegacy === 'caixas_devidos') return 'nao_enviados';
      if (savedLegacy === 'caixas_pendentes') return 'pendentes';
      const savedSub = sessionStorage.getItem(SESSION_RECEITA_SUBABA_CONFERENCIA);
      if (savedSub === 'pendentes' || savedSub === 'nao_enviados') {
        return savedSub;
      }
    } catch {
      // fallback
    }
    return 'pendentes';
  };

  const [abaAtiva, setAbaAtivaState] = useState<AbaReceitaAtiva>(() => {
    return getAbaFromPath(location.pathname);
  });

  const [subAbaConferencia, setSubAbaConferenciaState] = useState<SubAbaConferenciaCaixas>(() => {
    return getSubAbaFromPath(location.pathname);
  });

  const [filtroUnidadeConferencia, setFiltroUnidadeConferencia] = useState<string>('');

  // Mantém a aba ativa em sincronia caso a URL mude externamente com rota explícita
  useEffect(() => {
    const p = location.pathname.toLowerCase();
    if (p.includes('/receita/dashboard') || p.includes('/receita/dashbord')) setAbaAtivaState('dashboard');
    else if (p.includes('/receita/diarios') || p.includes('/receita/diários')) setAbaAtivaState('caixas_diarios');
    else if (p.includes('/receita/caixas-a-serem-resolvidos') || p.includes('/receita/resolver')) setAbaAtivaState('caixas_resolver');
    else if (p.includes('/receita/pendentes')) {
      setAbaAtivaState('conferencia_caixas');
      setSubAbaConferenciaState('pendentes');
    } else if (p.includes('/receita/caixas-devidos') || p.includes('/receita/devidos')) {
      setAbaAtivaState('conferencia_caixas');
      setSubAbaConferenciaState('nao_enviados');
    } else if (p.includes('/receita/conferencia')) {
      setAbaAtivaState('conferencia_caixas');
    }
  }, [location.pathname]);

  const setAbaAtiva = (novaAba: AbaReceitaAtiva) => {
    setAbaAtivaState(novaAba);
    try {
      sessionStorage.setItem(SESSION_RECEITA_ABA_ATIVA, novaAba);
    } catch {
      // ignore
    }
  };

  const setSubAbaConferencia = (novaSubAba: SubAbaConferenciaCaixas) => {
    setSubAbaConferenciaState(novaSubAba);
    try {
      sessionStorage.setItem(SESSION_RECEITA_SUBABA_CONFERENCIA, novaSubAba);
    } catch {
      // ignore
    }
  };

  const [caixas, setCaixas] = useState<CaixaDiarioItem[]>([]);
  const [todosCaixasLancadosDb, setTodosCaixasLancadosDb] = useState<CaixaDiarioItem[]>([]);
  const [caixasExcluidos, setCaixasExcluidos] = useState<CaixaExcluidoItem[]>([]);

  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [usuariosEquipe, setUsuariosEquipe] = useState<EquipeUsuarioResumo[]>([]);
  const [dropdownResponsavelAberto, setDropdownResponsavelAberto] = useState(false);
  const responsavelContainerRef = useRef<HTMLDivElement>(null);
  const [caixasPendentesAmostras, setCaixasPendentesAmostras] = useState<CaixaPendenteEnvio[]>([]);
  const [statusIndividualPorCaixa, setStatusIndividualPorCaixa] = useState<
    Record<string, 'pendente' | 'nao_recebido' | 'recebido' | 'conferido'>
  >(() => {
    try {
      const saved = localStorage.getItem('status_caixas_individuais_financeiro');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return {};
  });
  const getPrimeiroDiaMesAtual = () => {
    const agora = new Date();
    return new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString().slice(0, 10);
  };

  const getHojeIso = () => {
    return new Date().toISOString().slice(0, 10);
  };

  const [carregandoCaixas, setCarregandoCaixas] = useState(false);
  const [carregandoPendentes, setCarregandoPendentes] = useState(false);
  const [carregandoInicial, setCarregandoInicial] = useState(true);
  const [dadosCarregados, setDadosCarregados] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_RECEITA_DADOS_CARREGADOS) === 'true';
    } catch {
      return false;
    }
  });
  const [fluxoMultiplo, setFluxoMultiplo] = useState<FluxoLancamentoMultiplo | null>(null);

  const [busca, setBusca] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_RECEITA_BUSCA) || '';
    } catch {
      return '';
    }
  });

  const [unidadeFiltro, setUnidadeFiltro] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_RECEITA_UNIDADE) || 'Todas';
    } catch {
      return 'Todas';
    }
  });

  const [statusFiltro, setStatusFiltro] = useState<'todos' | 'conferido' | 'pendente' | 'divergente'>(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_RECEITA_STATUS);
      if (saved && ['todos', 'conferido', 'pendente', 'divergente'].includes(saved)) {
        return saved as any;
      }
    } catch {
      // fallback
    }
    return 'todos';
  });

  const [dataFiltro, setDataFiltro] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_RECEITA_DATA_FILTRO) || '';
    } catch {
      return '';
    }
  });

  const [dataInicioFiltro, setDataInicioFiltro] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_RECEITA_DATA_INICIO) || '';
    } catch {
      return '';
    }
  });

  const [dataFimFiltro, setDataFimFiltro] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_RECEITA_DATA_FIM) || '';
    } catch {
      return '';
    }
  });

  const dataInicioRef = useRef(dataInicioFiltro);
  const dataFimRef = useRef(dataFimFiltro);
  dataInicioRef.current = dataInicioFiltro;
  dataFimRef.current = dataFimFiltro;

  const [modalRastreamentoAberto, setModalRastreamentoAberto] = useState(() => {
    try {
      const search = new URLSearchParams(window.location.search);
      return search.get('rastrear') === '1' || search.get('rastreamento') === '1';
    } catch {
      return false;
    }
  });

  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [salvandoCaixa, setSalvandoCaixa] = useState(false);
  const isSubmittingRef = useRef(false);
  const [modalDetalhesAberto, setModalDetalhesAberto] = useState<CaixaDiarioItem | null>(null);
  const [modalDuplicidadeInfo, setModalDuplicidadeInfo] = useState<{
    responsavel: string;
    dataCaixa: string;
  } | null>(null);
  const [caixaParaExcluir, setCaixaParaExcluir] = useState<CaixaDiarioItem | null>(null);
  const [excluindoCaixa, setExcluindoCaixa] = useState(false);
  const [caixaEditandoId, setCaixaEditandoId] = useState<string | null>(null);
  const [sucessoMsg, setSucessoMsg] = useState<string | null>(null);
  const timeoutMsgRef = useRef<any>(null);
  const isMountedRef = useRef(true);

  const exibirSucessoMsg = (msg: string, tempo = 3500) => {
    setSucessoMsg(msg);
    if (timeoutMsgRef.current) clearTimeout(timeoutMsgRef.current);
    timeoutMsgRef.current = setTimeout(() => {
      if (isMountedRef.current && typeof window !== 'undefined') {
        setSucessoMsg(null);
      }
    }, tempo);
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timeoutMsgRef.current) clearTimeout(timeoutMsgRef.current);
    };
  }, []);

  const [form, setForm] = useState({
    unidadeNome: 'Matriz',
    dataCaixa: new Date().toISOString().slice(0, 10),
    dataRecebimento: new Date().toISOString().slice(0, 10),
    valorDinheiro: '',
    valorPix: '',
    valorDebito: '',
    valorCredito: '',
    valorEnvioCaixa: '',
    valorSaida: '',
    valorOutros: '',
    status: 'conferido' as 'conferido' | 'pendente' | 'divergente',
    responsavel: '',
    observacoes: '',
    origemPendenteId: undefined as string | undefined,
  });

  // Estado e dados para a aba de Caixas Devidos (Conciliação D+1 e Unidades de Faturamento)
  const [competenciaDevidos, setCompetenciaDevidos] = useState(() => {
    return new Date().toISOString().slice(0, 7); // 'YYYY-MM'
  });
  const [faturamentoItensDevidos, setFaturamentoItensDevidos] = useState<FaturamentoDiarioUnidadeItem[]>([]);
  const [faturamentoMensalItensDevidos, setFaturamentoMensalItensDevidos] = useState<FaturamentoUnidadeMesItem[]>([]);
  const [unidadesCadastradasDevidos, setUnidadesCadastradasDevidos] = useState<UnidadeResumo[]>([]);
  const [carregandoFaturamentoDevidos, setCarregandoFaturamentoDevidos] = useState(false);
  const [regrasDuplicidades, setRegrasDuplicidades] = useState<MapaRegrasDuplicidadesCaixa>({});
  const [configUnidadesDevidos, setConfigUnidadesDevidos] = useState<MapaConfiguracaoUnidades>({});

  const carregarFaturamentoDevidos = useCallback(async (comp?: string) => {
    const c = comp || competenciaDevidos;
    if (!c || !/^\d{4}-\d{2}$/.test(c)) return;
    const [anoStr, mesStr] = c.split('-');
    const ano = parseInt(anoStr, 10);
    const mes = parseInt(mesStr, 10);

    setCarregandoFaturamentoDevidos(true);
    try {
      const [envelopeDiario, envelopeMensal, regras, config, unidadesRes] = await Promise.all([
        obterFaturamentoDiarioUnidadesMes(ano, mes),
        obterFaturamentoUnidadesMes(ano, mes).catch(() => null),
        obterRegrasDuplicidadesCaixas().catch(() => ({})),
        obterConfiguracaoUnidades().catch(() => ({})),
        listarUnidades().catch(() => []),
      ]);

      const itensDiarios = Array.isArray(envelopeDiario?.itens)
        ? envelopeDiario.itens
        : Array.isArray(envelopeDiario)
          ? (envelopeDiario as unknown as FaturamentoDiarioUnidadeItem[])
          : [];

      // Fallback para o modelo oficial de faturamento das unidades se não houver envelope mensal gravado
      const modAtual = obterDadosModeloParaMes(ano, mes);
      const envelopeAtual = envelopeMensal || (modAtual ? converterModeloParaEnvelope(modAtual) : null);
      const itensMensais = Array.isArray(envelopeAtual?.itens) ? envelopeAtual.itens : [];

      setFaturamentoItensDevidos(itensDiarios);
      setFaturamentoMensalItensDevidos(itensMensais);
      if (regras) setRegrasDuplicidades(regras);
      if (config) setConfigUnidadesDevidos(config);
      if (unidadesRes) setUnidadesCadastradasDevidos(unidadesRes);
    } catch (err) {
      console.warn('[FinanceiroReceita] Falha ao carregar faturamento para conciliação:', err);
    } finally {
      setCarregandoFaturamentoDevidos(false);
    }
  }, [competenciaDevidos]);

  const handleSalvarRegrasDuplicidades = async (novasRegras: MapaRegrasDuplicidadesCaixa) => {
    setRegrasDuplicidades(novasRegras);
    await salvarRegrasDuplicidadesCaixas(novasRegras);
    exibirSucessoMsg('Configuração de envio de caixas por duplicidades salva com sucesso!');
  };

  useEffect(() => {
    void carregarFaturamentoDevidos(competenciaDevidos);
  }, [competenciaDevidos, carregarFaturamentoDevidos]);

  // Sincronização em tempo real caso o faturamento de unidades ou status cadastral mude em outra tela/aba
  useEffect(() => {
    const recarregar = () => {
      void carregarFaturamentoDevidos(competenciaDevidos);
    };
    window.addEventListener('faturamento_remoto_atualizado', recarregar);
    window.addEventListener('unidades_status_updated', recarregar);
    return () => {
      window.removeEventListener('faturamento_remoto_atualizado', recarregar);
      window.removeEventListener('unidades_status_updated', recarregar);
    };
  }, [carregarFaturamentoDevidos, competenciaDevidos]);

  const handleLancarCaixaDevido = (unidadeNome: string, dataCaixaIso: string) => {
    setCaixaEditandoId(null);
    setForm({
      unidadeNome: unidadeNome || 'Matriz',
      dataCaixa: dataCaixaIso || new Date().toISOString().slice(0, 10),
      dataRecebimento: new Date().toISOString().slice(0, 10),
      valorDinheiro: '',
      valorPix: '',
      valorDebito: '',
      valorCredito: '',
      valorEnvioCaixa: '',
      valorSaida: '',
      valorOutros: '',
      status: 'conferido',
      responsavel: '',
      observacoes: '',
      origemPendenteId: undefined,
    });
    setModalNovoAberto(true);
    setAbaAtiva('caixas_diarios');
  };
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        responsavelContainerRef.current &&
        !responsavelContainerRef.current.contains(event.target as Node)
      ) {
        setDropdownResponsavelAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Carrega lista de unidades, usuários da equipe e caixas diários do banco de dados
  const carregarCaixasDiariosDb = async (dIni?: string, dFim?: string) => {
    const start_date = dIni !== undefined ? dIni : dataInicioRef.current;
    const end_date = dFim !== undefined ? dFim : dataFimRef.current;
    setCarregandoCaixas(true);
    try {
      const [unidadesRes, usuariosRes, caixasDbRes, caixasTodosDbRes] = await Promise.all([
        listarUnidades().catch(() => [] as UnidadeResumo[]),
        listarUsuariosEquipe().catch(() => [] as EquipeUsuarioResumo[]),
        financeiroListarCaixasDiarios(start_date, end_date).catch(() => ({ items: [] as CaixaDiarioItem[], excluidos: [] as CaixaExcluidoItem[] })),
        financeiroListarCaixasDiarios().catch(() => ({ items: [] as CaixaDiarioItem[], excluidos: [] as CaixaExcluidoItem[] })),
      ]);
      if (isMountedRef.current && typeof window !== 'undefined') {
        setUnidades(unidadesRes);
        setUsuariosEquipe(usuariosRes);
        const listaDb = (caixasDbRes?.items && Array.isArray(caixasDbRes.items))
          ? caixasDbRes.items
          : (caixasTodosDbRes?.items && Array.isArray(caixasTodosDbRes.items))
            ? caixasTodosDbRes.items
            : [];
        let lista = listaDb.map(normalizarCaixa);
        setCaixas(lista);

        if (caixasTodosDbRes?.items && Array.isArray(caixasTodosDbRes.items)) {
          let listaTodos = caixasTodosDbRes.items.map(normalizarCaixa);
          setTodosCaixasLancadosDb(listaTodos);
        } else if (caixasDbRes?.items && Array.isArray(caixasDbRes.items)) {
          let listaTodos = caixasDbRes.items.map(normalizarCaixa);
          setTodosCaixasLancadosDb(listaTodos);
        }
        if (caixasDbRes?.excluidos && Array.isArray(caixasDbRes.excluidos)) {
          setCaixasExcluidos(caixasDbRes.excluidos);
        } else if (caixasTodosDbRes?.excluidos && Array.isArray(caixasTodosDbRes.excluidos)) {
          setCaixasExcluidos(caixasTodosDbRes.excluidos);
        }
      }
    } finally {
      if (isMountedRef.current && typeof window !== 'undefined') {
        setCarregandoCaixas(false);
      }
    }
  };

  // Carrega caixas pendentes enviados pelas unidades em /app/amostras (sempre carrega todos, independente de filtros de data)
  const carregarCaixasPendentes = async () => {
    setCarregandoPendentes(true);
    try {
      const [unidadesAmostras, todosEventosRes, datasEnvioRes, caixasTodosDbRes] = await Promise.all([
        amostrasListUnits().catch(() => [] as AmostrasUnit[]),
        amostrasListEvents().catch(() => [] as AmostrasSampleEvent[]),
        amostrasListSendDates().catch(() => [] as AmostrasSendDateCount[]),
        financeiroListarCaixasDiarios().catch(() => ({ items: [] as CaixaDiarioItem[], excluidos: [] as CaixaExcluidoItem[] })),
      ]);

      if (caixasTodosDbRes?.items && Array.isArray(caixasTodosDbRes.items)) {
        setTodosCaixasLancadosDb(caixasTodosDbRes.items.map(normalizarCaixa));
      }
      if (caixasTodosDbRes?.excluidos && Array.isArray(caixasTodosDbRes.excluidos)) {
        setCaixasExcluidos(caixasTodosDbRes.excluidos);
      }

      const unitMap = new Map(unidadesAmostras.map((u) => [String(u.id), u.name]));
      const todosEventos = Array.isArray(todosEventosRes) ? [...todosEventosRes] : [];

      // Garante que a data de hoje e datas de remessas recentes sejam sempre checadas para trazer envios em tempo real
      const hojeIso = new Date().toISOString().slice(0, 10);
      const datasConhecidas = new Set(todosEventos.map((e) => String(e.send_date || '').trim()).filter(Boolean));
      const datasExtras = (datasEnvioRes || [])
        .map((d) => d.send_date)
        .concat([hojeIso])
        .filter((d) => Boolean(d && !datasConhecidas.has(d)))
        .slice(0, 20);

      if (datasExtras.length > 0) {
        const eventosExtrasPorData = await Promise.all(
          datasExtras.map((dt) =>
            amostrasListEvents({ start_date: dt, end_date: dt }).catch(() => [] as AmostrasSampleEvent[])
          )
        );
        todosEventos.push(...eventosExtrasPorData.flat());
      }

      // Agrupa todos os eventos por unidade e data de envio (pois cada unidade envia no máximo 1 lote por dia)
      const gruposPorUnidadeELote = new Map<
        string,
        {
          unitId: string;
          unitName: string;
          sendDate: string;
          sendTime?: string;
          batchId?: string;
          eventTimestamp?: string;
          eventos: AmostrasSampleEvent[];
        }
      >();

      for (const evt of todosEventos) {
        if (!evt.box_status || !String(evt.box_status).trim()) continue;
        const uId = String(evt.unit_id || evt.unit_name || 'unidade');
        const sDate = String(evt.send_date || evt.event_timestamp?.slice(0, 10) || new Date().toISOString().slice(0, 10));
        const sTime = evt.send_time || (evt.event_timestamp ? evt.event_timestamp.slice(11, 16) : undefined);
        const bId = evt.batch_id || `${sDate}_${sTime || '00:00'}`;
        const chaveGrupo = `${uId}_${sDate}`;

        if (!gruposPorUnidadeELote.has(chaveGrupo)) {
          const nomeUnidade = evt.unit_name || unitMap.get(String(evt.unit_id)) || 'Unidade';
          gruposPorUnidadeELote.set(chaveGrupo, {
            unitId: evt.unit_id || '',
            unitName: nomeUnidade,
            sendDate: sDate,
            sendTime: sTime,
            batchId: evt.batch_id || bId,
            eventTimestamp: evt.eventTimestamp || evt.event_timestamp,
            eventos: [],
          });
        }
        gruposPorUnidadeELote.get(chaveGrupo)!.eventos.push(evt);
      }

      const pendentes: CaixaPendenteEnvio[] = [];

      for (const [chaveGrupo, grupo] of gruposPorUnidadeELote.entries()) {
        const eventosOrdenados = [...grupo.eventos].sort((a, b) =>
          String(b.event_timestamp || '').localeCompare(String(a.event_timestamp || ''))
        );

        const eventoEnvio = eventosOrdenados.find((e) => e.event_type === 'sent') || eventosOrdenados[0];
        const { envio, boxesCount: envioBoxesCount, refDates: envioRefDates } = parseStatusCaixa(
          eventoEnvio?.box_status
        );

        const algumEnviado = eventosOrdenados.some((e) => parseStatusCaixa(e.box_status).envio === 'sent');
        if (!algumEnviado && envio !== 'sent') continue;

        let todasDatas = envioRefDates && envioRefDates.length > 0 ? [...envioRefDates] : [];
        if (todasDatas.length === 0) {
          for (const ev of eventosOrdenados) {
            const parsed = parseStatusCaixa(ev.box_status);
            if (parsed.refDates && parsed.refDates.length > 0) {
              for (const rd of parsed.refDates) {
                if (!todasDatas.includes(rd)) todasDatas.push(rd);
              }
            }
          }
        }
        if (todasDatas.length === 0) {
          const total = Math.max(envioBoxesCount || 1, 1);
          todasDatas = Array.from({ length: total }, () => grupo.sendDate);
        }

        const eventoRecebimento = eventosOrdenados.find(
          (e) => e.event_type === 'received' && String(e.box_status || '').trim()
        );

        const totalEnviado = Math.max(envioBoxesCount || 1, todasDatas.length || 1);
        let statusEnvio: 'pendente' | 'nao_recebido' | 'recebido' | 'conferido' = 'pendente';
        let qtdRecebidaMatriz = 0;

        // O evento mais recente com status dita a situação atual do lote/caixa
        const ultimoEvento = eventosOrdenados[0];
        const parsedUltimo = parseStatusCaixa(ultimoEvento?.box_status);

        if (parsedUltimo.conferido || parsedUltimo.recebimento === 'conferido' || parsedUltimo.recebimento === 'checked') {
          statusEnvio = 'conferido';
          qtdRecebidaMatriz = parsedUltimo.boxesCount ?? totalEnviado;
        } else if (parsedUltimo.recebimento === 'received') {
          statusEnvio = 'recebido';
          qtdRecebidaMatriz = parsedUltimo.boxesCount ?? totalEnviado;
        } else if (parsedUltimo.recebimento === 'not_received') {
          statusEnvio = 'nao_recebido';
          qtdRecebidaMatriz = 0;
        } else if (eventoRecebimento) {
          const parsedConf = parseStatusCaixa(eventoRecebimento.box_status);
          if (parsedConf.conferido || parsedConf.recebimento === 'conferido' || parsedConf.recebimento === 'checked') {
            statusEnvio = 'conferido';
            qtdRecebidaMatriz = parsedConf.boxesCount ?? totalEnviado;
          } else if (parsedConf.recebimento === 'received') {
            statusEnvio = 'recebido';
            qtdRecebidaMatriz = parsedConf.boxesCount ?? totalEnviado;
          } else if (parsedConf.recebimento === 'not_received') {
            statusEnvio = 'nao_recebido';
            qtdRecebidaMatriz = 0;
          } else {
            statusEnvio = 'pendente';
            qtdRecebidaMatriz = 0;
          }
        } else {
          // Lote enviado pela unidade que ainda não foi recebido nem conferido -> chega estritamente como PENDENTE
          statusEnvio = 'pendente';
          qtdRecebidaMatriz = 0;
        }

        pendentes.push({
          id: `cx-pend-${chaveGrupo}`,
          loteId: grupo.batchId,
          unitId: grupo.unitId,
          unidadeNome: grupo.unitName,
          dataEnvio: grupo.sendDate,
          horaEnvio: grupo.sendTime || (grupo.eventTimestamp ? grupo.eventTimestamp.slice(11, 16) : undefined),
          boxesCount: totalEnviado,
          qtdRecebidaMatriz: qtdRecebidaMatriz,
          refDates: todasDatas,
          statusEnvio: statusEnvio,
          boxStatus: eventoRecebimento?.box_status || eventoEnvio?.box_status || null,
          eventTimestamp: grupo.eventTimestamp,
        });
      }

      setCaixasPendentesAmostras(pendentes);
    } catch (err) {
      console.error('Erro ao carregar caixas pendentes de amostras:', err);
    } finally {
      if (isMountedRef.current && typeof window !== 'undefined') {
        setCarregandoPendentes(false);
      }
    }
  };

  const recarregarTodosDados = async (dIni?: string, dFim?: string) => {
    setCarregandoCaixas(true);
    setDadosCarregados(true);
    try {
      await carregarCaixasDiariosDb(dIni, dFim);
    } finally {
      if (isMountedRef.current && typeof window !== 'undefined') {
        setCarregandoInicial(false);
      }
    }
  };

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_RECEITA_ABA_ATIVA, abaAtiva);
    } catch {
      // ignore
    }
  }, [abaAtiva]);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_RECEITA_UNIDADE, unidadeFiltro);
    } catch {
      // ignore
    }
  }, [unidadeFiltro]);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_RECEITA_STATUS, statusFiltro);
    } catch {
      // ignore
    }
  }, [statusFiltro]);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_RECEITA_BUSCA, busca);
    } catch {
      // ignore
    }
  }, [busca]);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_RECEITA_DATA_FILTRO, dataFiltro);
    } catch {
      // ignore
    }
  }, [dataFiltro]);

  const carregarDadosPeriodo = async (dIni: string, dFim: string) => {
    setDataInicioFiltro(dIni);
    setDataFimFiltro(dFim);
    dataInicioRef.current = dIni;
    dataFimRef.current = dFim;
    setDadosCarregados(true);
    try {
      sessionStorage.setItem(SESSION_RECEITA_DATA_INICIO, dIni || '');
      sessionStorage.setItem(SESSION_RECEITA_DATA_FIM, dFim || '');
      sessionStorage.setItem(SESSION_RECEITA_DADOS_CARREGADOS, 'true');
    } catch {
      // ignore
    }
    await recarregarTodosDados(dIni, dFim);
  };

  const limparIntervalo = () => {
    setDataInicioFiltro('');
    setDataFimFiltro('');
    dataInicioRef.current = '';
    dataFimRef.current = '';
    setDadosCarregados(false);
    setCaixas([]);
    try {
      sessionStorage.removeItem(SESSION_RECEITA_DATA_INICIO);
      sessionStorage.removeItem(SESSION_RECEITA_DATA_FIM);
      sessionStorage.removeItem(SESSION_RECEITA_DADOS_CARREGADOS);
    } catch {
      // ignore
    }
  };

  // Ao entrar em receita, carrega metadados (unidades e equipe) e os caixas pendentes de amostras.
  // Se havia intervalo carregado na sessão atual da aba, restaura os caixas diários correspondentes.
  useEffect(() => {
    let active = true;

    const promises: Promise<any>[] = [
      listarUnidades().catch(() => [] as UnidadeResumo[]),
      listarUsuariosEquipe().catch(() => [] as EquipeUsuarioResumo[]),
      carregarCaixasPendentes().catch(() => { }),
    ];

    const salvoCarregado = sessionStorage.getItem(SESSION_RECEITA_DADOS_CARREGADOS) === 'true';
    const dIniSalva = sessionStorage.getItem(SESSION_RECEITA_DATA_INICIO);
    const dFimSalva = sessionStorage.getItem(SESSION_RECEITA_DATA_FIM);

    if (salvoCarregado && dIniSalva && dFimSalva) {
      promises.push(carregarCaixasDiariosDb(dIniSalva, dFimSalva).catch(() => { }));
    } else if (salvoCarregado) {
      promises.push(carregarCaixasDiariosDb().catch(() => { }));
    }

    Promise.all(promises)
      .then(([unidadesRes, usuariosRes]) => {
        if (active && isMountedRef.current && typeof window !== 'undefined') {
          if (unidadesRes) setUnidades(unidadesRes);
          if (usuariosRes) setUsuariosEquipe(usuariosRes);
        }
      })
      .finally(() => {
        if (active && isMountedRef.current && typeof window !== 'undefined') {
          setCarregandoInicial(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Sincronização em tempo real para quando as unidades enviarem novos lotes em /app/amostras ou retorno de foco
  useEffect(() => {
    const handleRecarregarPendentes = () => {
      void carregarCaixasPendentes();
    };
    window.addEventListener('amostras_lote_enviado', handleRecarregarPendentes);
    window.addEventListener('caixas_pendentes_atualizados', handleRecarregarPendentes);
    window.addEventListener('focus', handleRecarregarPendentes);
    return () => {
      window.removeEventListener('amostras_lote_enviado', handleRecarregarPendentes);
      window.removeEventListener('caixas_pendentes_atualizados', handleRecarregarPendentes);
      window.removeEventListener('focus', handleRecarregarPendentes);
    };
  }, []);

  const persistirCaixas = (novos: CaixaDiarioItem[]) => {
    setCaixas(novos);
    try {
      localStorage.setItem(FINANCEIRO_LOCAL_CAIXAS_KEY, JSON.stringify(novos));
      localStorage.setItem('caixas_diarios_financeiro_cache', JSON.stringify(novos));
    } catch {
      // ignore
    }
  };

  const currencyInputFormatter = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const formatCurrencyMask = (value: string) => {
    const digits = String(value || '').replace(/\D/g, '');
    if (!digits) return '';
    const num = Number(digits) / 100;
    return currencyInputFormatter.format(num);
  };

  const parseCurrencyValue = (val: string | number) => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    const digits = String(val || '').replace(/\D/g, '');
    if (!digits) return 0;
    return Number(digits) / 100;
  };

  const temAlgumValorPreenchido = useMemo(() => {
    const d = parseCurrencyValue(form.valorDinheiro);
    const p = parseCurrencyValue(form.valorPix);
    const db = parseCurrencyValue(form.valorDebito);
    const c = parseCurrencyValue(form.valorCredito);
    const ec = parseCurrencyValue(form.valorEnvioCaixa);
    const s = parseCurrencyValue(form.valorSaida);
    const o = parseCurrencyValue(form.valorOutros);
    return d > 0 || p > 0 || db > 0 || c > 0 || ec > 0 || s > 0 || o > 0;
  }, [
    form.valorDinheiro,
    form.valorPix,
    form.valorDebito,
    form.valorCredito,
    form.valorEnvioCaixa,
    form.valorSaida,
    form.valorOutros,
  ]);

  const formValorTotal = useMemo(() => {
    const d = parseCurrencyValue(form.valorDinheiro);
    const p = parseCurrencyValue(form.valorPix);
    const db = parseCurrencyValue(form.valorDebito);
    const c = parseCurrencyValue(form.valorCredito);
    const ec = parseCurrencyValue(form.valorEnvioCaixa);
    const s = parseCurrencyValue(form.valorSaida);
    const o = parseCurrencyValue(form.valorOutros);
    return calcularTotalCaixa({
      valorDinheiro: d,
      valorPix: p,
      valorDebito: db,
      valorCredito: c,
      valorEnvioCaixa: ec,
      valorSaida: s,
      valorOutros: o,
    });
  }, [
    form.valorDinheiro,
    form.valorPix,
    form.valorDebito,
    form.valorCredito,
    form.valorEnvioCaixa,
    form.valorSaida,
    form.valorOutros,
  ]);

  const handleSalvarCaixa = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || salvandoCaixa) return;
    if (!form.dataCaixa) {
      alert('Por favor, informe a data do caixa.');
      return;
    }

    const responsavelNome = form.responsavel.trim() || 'Operador';
    const responsavelNormalizado = responsavelNome.toLowerCase();
    const dataCaixaFormatada = form.dataCaixa;
    const unidadeNormalizada = (form.unidadeNome || 'Matriz').trim().toLowerCase();

    // Reúne todos os caixas conhecidos no sistema (tela atual e histórico geral) para checagem abrangente
    const todosCaixasConhecidos = deduplicarCaixas([
      ...caixas,
      ...todosCaixasLancadosDb,
    ]);

    // Validação: em novos cadastros, impede que o mesmo Responsável pelo Fechamento cadastre mais de um caixa para a mesma data.
    // Em modo de edição (caixaEditandoId presente), a alteração/salvamento ocorre normalmente.
    if (!caixaEditandoId) {
      const caixaExistenteResponsavel = todosCaixasConhecidos.find(
        (c) =>
          String(c.dataCaixa || '').trim() === dataCaixaFormatada &&
          String(c.responsavel || '').trim().toLowerCase() === responsavelNormalizado
      );

      if (caixaExistenteResponsavel) {
        setModalDuplicidadeInfo({
          responsavel: responsavelNome,
          dataCaixa: dataCaixaFormatada,
        });
        return;
      }
    }

    // Ativa trava imediata contra múltiplos cliques / submissões simultâneas
    isSubmittingRef.current = true;
    setSalvandoCaixa(true);

    try {
      // Se houver caixa existente com a mesma origemPendenteId, reutiliza o ID para evitar duplicação no banco
      const caixaExistenteMesmaOrigem = form.origemPendenteId
        ? todosCaixasConhecidos.find((c) => c.origemPendenteId && c.origemPendenteId === form.origemPendenteId)
        : null;

      const targetId =
        caixaEditandoId || caixaExistenteMesmaOrigem?.id || `cx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const novoItem: CaixaDiarioItem = {
        id: targetId,
        unidadeNome: form.unidadeNome || 'Matriz',
        dataCaixa: form.dataCaixa,
        dataRecebimento: form.dataRecebimento || new Date().toISOString().slice(0, 10),
        valorDinheiro: parseCurrencyValue(form.valorDinheiro),
        valorPix: parseCurrencyValue(form.valorPix),
        valorDebito: parseCurrencyValue(form.valorDebito),
        valorCredito: parseCurrencyValue(form.valorCredito),
        valorEnvioCaixa: parseCurrencyValue(form.valorEnvioCaixa),
        valorSaida: parseCurrencyValue(form.valorSaida),
        valorOutros: parseCurrencyValue(form.valorOutros),
        valorTotal: formValorTotal,
        status: form.status,
        responsavel: responsavelNome,
        observacoes: form.observacoes.trim() || undefined,
        origemPendenteId:
          form.origemPendenteId ||
          (caixaEditandoId ? caixas.find((c) => c.id === caixaEditandoId)?.origemPendenteId : undefined),
      };

      // Remove das exclusões se por acaso estava marcado como excluído antes
      setCaixasExcluidos((prev) =>
        prev.filter(
          (e) =>
            !(
              e.id === novoItem.id ||
              (e.unidadeNome.toLowerCase() === novoItem.unidadeNome.toLowerCase() &&
                e.dataCaixa === novoItem.dataCaixa)
            )
        )
      );

      // Se a data do novo caixa estiver fora do filtro atual, expande o filtro para exibi-lo imediatamente
      if (dataInicioFiltro && form.dataCaixa < dataInicioFiltro) {
        setDataInicioFiltro(form.dataCaixa);
        dataInicioRef.current = form.dataCaixa;
      }
      if (dataFimFiltro && form.dataCaixa > dataFimFiltro) {
        setDataFimFiltro(form.dataCaixa);
        dataFimRef.current = form.dataCaixa;
      }

      // Elimina qualquer duplicata prévia garantindo que o novo registro substitua itens redundantes
      const atualizados = deduplicarCaixas([
        novoItem,
        ...caixas.filter((c) => {
          if (c.id === novoItem.id) return false;
          if (novoItem.origemPendenteId && c.origemPendenteId === novoItem.origemPendenteId) return false;
          if (
            c.unidadeNome.trim().toLowerCase() === novoItem.unidadeNome.trim().toLowerCase() &&
            c.dataCaixa === novoItem.dataCaixa &&
            c.responsavel.trim().toLowerCase() === novoItem.responsavel.trim().toLowerCase()
          ) {
            return false;
          }
          return true;
        }),
      ]);

      persistirCaixas(atualizados);
      setTodosCaixasLancadosDb((prev) => deduplicarCaixas([novoItem, ...prev]));
      void financeiroSalvarCaixaDiario(novoItem).finally(() => {
        isSubmittingRef.current = false;
        setSalvandoCaixa(false);
      });

      // Se estiver em fluxo de múltiplas caixas e ainda houver caixas pendentes de lançamento
      if (fluxoMultiplo && fluxoMultiplo.caixaAtualIndex + 1 < fluxoMultiplo.totalCaixas) {
        const proximoIndex = fluxoMultiplo.caixaAtualIndex + 1;
        const proximaData =
          fluxoMultiplo.refDates[proximoIndex] ||
          fluxoMultiplo.refDates[0] ||
          fluxoMultiplo.dataEnvio ||
          new Date().toISOString().slice(0, 10);

        const novosSalvos = [
          ...fluxoMultiplo.caixasSalvos,
          { id: novoItem.id, dataCaixa: form.dataCaixa, valorTotal: formValorTotal },
        ];

        setFluxoMultiplo({
          ...fluxoMultiplo,
          caixaAtualIndex: proximoIndex,
          caixasSalvos: novosSalvos,
        });

        setForm({
          unidadeNome: fluxoMultiplo.unidadeNome,
          dataCaixa: proximaData,
          dataRecebimento: form.dataRecebimento || new Date().toISOString().slice(0, 10),
          valorDinheiro: '',
          valorPix: '',
          valorDebito: '',
          valorCredito: '',
          valorEnvioCaixa: '',
          valorSaida: '',
          valorOutros: '',
          status: 'conferido',
          responsavel: form.responsavel, // mantém o responsável preenchido para agilizar
          observacoes: `Caixa ${proximoIndex + 1}/${fluxoMultiplo.totalCaixas} — Ref: ${formatDate(proximaData)}`,
          origemPendenteId: `${fluxoMultiplo.pendenteId}-cx-${proximoIndex + 1}`,
        });

        exibirSucessoMsg(
          `Caixa ${fluxoMultiplo.caixaAtualIndex + 1}/${fluxoMultiplo.totalCaixas} (${formatDate(
            form.dataCaixa,
          )}) registrado com sucesso! Agora preencha o Caixa ${proximoIndex + 1}/${fluxoMultiplo.totalCaixas}.`,
          3500,
        );
      } else {
        // Concluiu todos os caixas do fluxo ou caixa único / edição
        const msg = caixaEditandoId
          ? `Informações do caixa de ${form.unidadeNome} atualizadas com sucesso!`
          : fluxoMultiplo
            ? `Todos os ${fluxoMultiplo.totalCaixas} caixas da unidade ${fluxoMultiplo.unidadeNome} foram lançados com sucesso!`
            : 'Caixa diário registrado com sucesso!';

        setCaixaEditandoId(null);
        setFluxoMultiplo(null);
        setForm({
          unidadeNome: 'Matriz',
          dataCaixa: new Date().toISOString().slice(0, 10),
          dataRecebimento: new Date().toISOString().slice(0, 10),
          valorDinheiro: '',
          valorPix: '',
          valorDebito: '',
          valorCredito: '',
          valorEnvioCaixa: '',
          valorSaida: '',
          valorOutros: '',
          status: 'conferido',
          responsavel: '',
          observacoes: '',
          origemPendenteId: undefined,
        });

        setModalNovoAberto(false);
        exibirSucessoMsg(msg, 4000);
      }
    } catch {
      isSubmittingRef.current = false;
      setSalvandoCaixa(false);
    }
  };

  const handleAbrirNovoCaixa = () => {
    setCaixaEditandoId(null);
    setFluxoMultiplo(null);
    setForm({
      unidadeNome: 'Matriz',
      dataCaixa: new Date().toISOString().slice(0, 10),
      dataRecebimento: new Date().toISOString().slice(0, 10),
      valorDinheiro: '',
      valorPix: '',
      valorDebito: '',
      valorCredito: '',
      valorEnvioCaixa: '',
      valorSaida: '',
      valorOutros: '',
      status: 'conferido',
      responsavel: '',
      observacoes: '',
      origemPendenteId: undefined,
    });
    setModalNovoAberto(true);
  };

  const handleAbrirEdicaoCaixa = (item: CaixaDiarioItem) => {
    setCaixaEditandoId(item.id);
    setFluxoMultiplo(null);
    setForm({
      unidadeNome: item.unidadeNome,
      dataCaixa: item.dataCaixa,
      dataRecebimento: item.dataRecebimento || item.dataCaixa,
      valorDinheiro: item.valorDinheiro > 0 ? currencyInputFormatter.format(item.valorDinheiro) : '',
      valorPix: item.valorPix > 0 ? currencyInputFormatter.format(item.valorPix) : '',
      valorDebito: item.valorDebito > 0 ? currencyInputFormatter.format(item.valorDebito) : '',
      valorCredito: item.valorCredito > 0 ? currencyInputFormatter.format(item.valorCredito) : '',
      valorEnvioCaixa: (item.valorEnvioCaixa || 0) > 0 ? currencyInputFormatter.format(item.valorEnvioCaixa || 0) : '',
      valorSaida: (item.valorSaida || 0) > 0 ? currencyInputFormatter.format(item.valorSaida || 0) : '',
      valorOutros: item.valorOutros > 0 ? currencyInputFormatter.format(item.valorOutros) : '',
      status: item.status,
      responsavel: item.responsavel || '',
      observacoes: item.observacoes || '',
      origemPendenteId: item.origemPendenteId,
    });
    setModalNovoAberto(true);
  };

  const handleAbrirRegistroParaPendente = (pendente: CaixaPendenteEnvio) => {
    setCaixaEditandoId(null);
    // Regra: Apenas caixas com status 'conferido' podem ser lançados no financeiro
    if (pendente.statusEnvio !== 'conferido') {
      alert('Apenas caixas com status "Conferido" podem ser lançados.');
      return;
    }

    // Se o item for uma caixa individual dividida de um lote:
    if (pendente.numeroCaixa && pendente.totalCaixasLote && pendente.totalCaixasLote > 1) {
      const dataRef = pendente.refDates[0] || pendente.dataEnvio || new Date().toISOString().slice(0, 10);
      setFluxoMultiplo(null);
      setForm({
        unidadeNome: pendente.unidadeNome,
        dataCaixa: dataRef,
        dataRecebimento: new Date().toISOString().slice(0, 10),
        valorDinheiro: '',
        valorPix: '',
        valorDebito: '',
        valorCredito: '',
        valorEnvioCaixa: '',
        valorSaida: '',
        valorOutros: '',
        status: 'conferido',
        responsavel: '',
        observacoes: `Caixa ${pendente.numeroCaixa}/${pendente.totalCaixasLote} — Ref: ${formatDate(dataRef)}`,
        origemPendenteId: pendente.id,
      });
      setModalNovoAberto(true);
      return;
    }

    // Pega apenas as datas referentes restantes que ainda não foram lançadas
    const refDatesRestantes = (pendente.refDates || []).filter((dt) => {
      const jaLancado = caixas.some(
        (c) =>
          (c.origemPendenteId && c.origemPendenteId === pendente.id) ||
          ((c.unidadeNome.trim().toLowerCase() === pendente.unidadeNome.trim().toLowerCase() ||
            (c.unidadeSlug && pendente.unitId && c.unidadeSlug === pendente.unitId)) &&
            c.dataCaixa === dt)
      );
      return !jaLancado;
    });

    const refDates =
      refDatesRestantes.length > 0
        ? refDatesRestantes
        : [pendente.dataEnvio || new Date().toISOString().slice(0, 10)];
    const total = refDates.length;

    if (total > 1) {
      const primeiraData = refDates[0];
      setFluxoMultiplo({
        pendenteId: pendente.loteId || pendente.id,
        unidadeNome: pendente.unidadeNome,
        totalCaixas: total,
        caixaAtualIndex: 0,
        refDates,
        dataEnvio: pendente.dataEnvio,
        caixasSalvos: [],
      });

      setForm({
        unidadeNome: pendente.unidadeNome,
        dataCaixa: primeiraData,
        dataRecebimento: new Date().toISOString().slice(0, 10),
        valorDinheiro: '',
        valorPix: '',
        valorDebito: '',
        valorCredito: '',
        valorEnvioCaixa: '',
        valorSaida: '',
        valorOutros: '',
        status: 'conferido',
        responsavel: '',
        observacoes: `Caixa 1/${total} — Ref: ${formatDate(primeiraData)}`,
        origemPendenteId: `${pendente.id}-cx-1`,
      });
    } else {
      setFluxoMultiplo(null);
      setForm({
        unidadeNome: pendente.unidadeNome,
        dataCaixa: refDates[0] || pendente.dataEnvio || new Date().toISOString().slice(0, 10),
        dataRecebimento: new Date().toISOString().slice(0, 10),
        valorDinheiro: '',
        valorPix: '',
        valorDebito: '',
        valorCredito: '',
        valorEnvioCaixa: '',
        valorSaida: '',
        valorOutros: '',
        status: 'conferido',
        responsavel: '',
        observacoes: `Caixa referente ao dia ${formatDate(refDates[0] || pendente.dataEnvio)}`,
        origemPendenteId: pendente.id,
      });
    }
    setModalNovoAberto(true);
  };

  const handleAlterarStatusPendente = async (
    item: CaixaPendenteEnvio,
    novoStatus: 'pendente' | 'nao_recebido' | 'recebido' | 'conferido'
  ) => {
    // Atualiza o status individual da caixa selecionada (conferência 1 a 1)
    setStatusIndividualPorCaixa((prev) => {
      const atualizado = { ...prev, [item.id]: novoStatus };
      try {
        localStorage.setItem('status_caixas_individuais_financeiro', JSON.stringify(atualizado));
      } catch {
        // ignore
      }
      return atualizado;
    });

    const totalCaixas = item.totalCaixasLote || item.boxesCount;

    // Se for um lote único (sem caixas múltiplas divididas), atualiza o estado consolidado
    if (!item.numeroCaixa || (item.totalCaixasLote && item.totalCaixasLote <= 1)) {
      const loteIdAlvo = item.loteId || item.id;
      setCaixasPendentesAmostras((prev) =>
        prev.map((p) => (p.id === loteIdAlvo || p.id === item.id ? { ...p, statusEnvio: novoStatus } : p))
      );
    }

    try {
      let boxStatusPayload: string;
      let eventType: 'sent' | 'received';

      if (novoStatus === 'conferido') {
        boxStatusPayload = `sent|received|checked|boxes:${totalCaixas}`;
        eventType = 'received';
      } else if (novoStatus === 'recebido') {
        boxStatusPayload = `sent|received|boxes:${totalCaixas}`;
        eventType = 'received';
      } else if (novoStatus === 'nao_recebido') {
        boxStatusPayload = `sent|not_received|boxes:${totalCaixas}`;
        eventType = 'received';
      } else {
        boxStatusPayload = `sent|boxes:${totalCaixas}`;
        eventType = 'sent';
      }

      await amostrasCreateBatch({
        unit_id: item.unitId,
        send_date: item.dataEnvio,
        event_type: eventType,
        barcodes: ['__BOX__'],
        box_status: boxStatusPayload,
      });
    } catch (err) {
      console.error('Erro ao atualizar status do lote de caixas:', err);
    }
  };

  const handleConfirmarRecebimento = (id: string) => {
    const atualizados = caixas.map((c) => (c.id === id ? { ...c, status: 'conferido' as const } : c));
    persistirCaixas(atualizados);
  };

  const handleExcluirCaixa = (id: string) => {
    const itemAlvo = caixas.find((c) => c.id === id);
    if (itemAlvo) {
      setCaixaParaExcluir(itemAlvo);
    }
  };

  const handleConfirmarExclusaoCaixa = async () => {
    if (!caixaParaExcluir) return;
    const itemAlvo = caixaParaExcluir;
    const id = itemAlvo.id;

    setExcluindoCaixa(true);
    try {
      const atualizados = caixas.filter((c) => c.id !== id);
      persistirCaixas(atualizados);

      const itemExclusao: CaixaExcluidoItem = {
        id,
        unidadeNome: itemAlvo.unidadeNome,
        dataCaixa: itemAlvo.dataCaixa,
        deletedAt: new Date().toISOString(),
      };
      setCaixasExcluidos((prev) => [
        ...prev.filter(
          (e) =>
            !(
              e.id === id ||
              (e.unidadeNome.toLowerCase() === itemAlvo.unidadeNome.toLowerCase() &&
                e.dataCaixa === itemAlvo.dataCaixa)
            )
        ),
        itemExclusao,
      ]);

      await financeiroExcluirCaixaDiario(id, itemAlvo.unidadeNome, itemAlvo.dataCaixa);
      exibirSucessoMsg(`Registro de caixa da unidade ${itemAlvo.unidadeNome} excluído com sucesso!`, 3000);
      setCaixaParaExcluir(null);
    } catch (err) {
      console.error('[FinanceiroReceita] Erro ao excluir caixa:', err);
    } finally {
      setExcluindoCaixa(false);
    }
  };

  const handleExcluirCaixaResolver = async (item: CaixaPendenteEnvio) => {
    if (
      !window.confirm(
        `Tem certeza que deseja excluir permanentemente este caixa não recebido da unidade ${item.unidadeNome}?`
      )
    ) {
      return;
    }

    const novasExclusoes: CaixaExcluidoItem[] = [];
    const datas =
      item.refDates && item.refDates.length > 0
        ? item.refDates
        : [item.dataEnvio || new Date().toISOString().slice(0, 10)];

    for (const dt of datas) {
      const itemExclusaoDireto: CaixaExcluidoItem = {
        id: item.id,
        unidadeNome: item.unidadeNome,
        unidadeSlug: item.unitId,
        dataCaixa: dt,
        deletedAt: new Date().toISOString(),
      };
      novasExclusoes.push(itemExclusaoDireto);

      const itemExclusaoComData: CaixaExcluidoItem = {
        id: `${item.id}-${dt}`,
        unidadeNome: item.unidadeNome,
        unidadeSlug: item.unitId,
        dataCaixa: dt,
        deletedAt: new Date().toISOString(),
      };
      novasExclusoes.push(itemExclusaoComData);

      if (item.loteId && item.loteId !== item.id) {
        novasExclusoes.push({
          id: `${item.loteId}-${dt}`,
          unidadeNome: item.unidadeNome,
          unidadeSlug: item.unitId,
          dataCaixa: dt,
          deletedAt: new Date().toISOString(),
        });
      }

      void financeiroRegistrarCaixaExcluido(item.unidadeNome, dt, item.id);
      void financeiroExcluirCaixaDiario(item.id, item.unidadeNome, dt);
      void financeiroRegistrarCaixaExcluido(item.unidadeNome, dt, `${item.id}-${dt}`);
      void financeiroExcluirCaixaDiario(`${item.id}-${dt}`, item.unidadeNome, dt);
    }

    // Limpa do mapa de status individual por caixa
    setStatusIndividualPorCaixa((prev) => {
      const next = { ...prev };
      delete next[item.id];
      if (item.loteId) delete next[item.loteId];
      try {
        localStorage.setItem('status_caixas_individuais_financeiro', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    setCaixasExcluidos((prev) => {
      const combinados = [...prev, ...novasExclusoes];
      const unicos: CaixaExcluidoItem[] = [];
      for (const e of combinados) {
        if (
          !unicos.some(
            (u) =>
              u.id === e.id ||
              (u.unidadeNome.toLowerCase() === e.unidadeNome.toLowerCase() && u.dataCaixa === e.dataCaixa && u.id === e.id)
          )
        ) {
          unicos.push(e);
        }
      }
      try {
        localStorage.setItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, JSON.stringify(unicos));
      } catch {
        // ignore
      }
      return unicos;
    });

    exibirSucessoMsg(`Caixa da unidade ${item.unidadeNome} excluído com sucesso.`, 3000);
  };

  const handleExcluirTodosResolver = async () => {
    if (resolverFiltrados.length === 0) return;
    if (
      !window.confirm(
        `Tem certeza que deseja excluir permanentemente todos os ${resolverFiltrados.length} caixas a serem resolvidos?`
      )
    ) {
      return;
    }

    const novasExclusoes: CaixaExcluidoItem[] = [];

    for (const item of resolverFiltrados) {
      const datas =
        item.refDates && item.refDates.length > 0
          ? item.refDates
          : [item.dataEnvio || new Date().toISOString().slice(0, 10)];

      for (const dt of datas) {
        novasExclusoes.push({
          id: item.id,
          unidadeNome: item.unidadeNome,
          unidadeSlug: item.unitId,
          dataCaixa: dt,
          deletedAt: new Date().toISOString(),
        });
        novasExclusoes.push({
          id: `${item.id}-${dt}`,
          unidadeNome: item.unidadeNome,
          unidadeSlug: item.unitId,
          dataCaixa: dt,
          deletedAt: new Date().toISOString(),
        });
        if (item.loteId && item.loteId !== item.id) {
          novasExclusoes.push({
            id: `${item.loteId}-${dt}`,
            unidadeNome: item.unidadeNome,
            unidadeSlug: item.unitId,
            dataCaixa: dt,
            deletedAt: new Date().toISOString(),
          });
        }
      }
    }

    void financeiroRegistrarCaixasExcluidosLote(novasExclusoes);
    for (const exc of novasExclusoes) {
      void financeiroExcluirCaixaDiario(exc.id, exc.unidadeNome, exc.dataCaixa);
    }

    // Limpa do mapa de status individual
    setStatusIndividualPorCaixa((prev) => {
      const next = { ...prev };
      for (const item of resolverFiltrados) {
        delete next[item.id];
        if (item.loteId) delete next[item.loteId];
      }
      try {
        localStorage.setItem('status_caixas_individuais_financeiro', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    setCaixasExcluidos((prev) => {
      const combinados = [...prev, ...novasExclusoes];
      const unicos: CaixaExcluidoItem[] = [];
      for (const e of combinados) {
        if (
          !unicos.some(
            (u) =>
              u.id === e.id ||
              (u.unidadeNome.toLowerCase() === e.unidadeNome.toLowerCase() && u.dataCaixa === e.dataCaixa && u.id === e.id)
          )
        ) {
          unicos.push(e);
        }
      }
      try {
        localStorage.setItem(FINANCEIRO_LOCAL_EXCLUIDOS_KEY, JSON.stringify(unicos));
      } catch {
        // ignore
      }
      return unicos;
    });

    exibirSucessoMsg(`Todos os ${resolverFiltrados.length} caixas a serem resolvidos foram excluídos com sucesso!`, 4000);
  };

  const caixasFiltrados = useMemo(() => {
    const filtrados = caixas.filter((c) => {
      if (!isCaixaValidoVinculo(c, unidades, usuariosEquipe)) {
        return false;
      }

      const matchBusca =
        !busca.trim() ||
        c.unidadeNome.toLowerCase().includes(busca.toLowerCase()) ||
        c.responsavel.toLowerCase().includes(busca.toLowerCase()) ||
        (c.observacoes && c.observacoes.toLowerCase().includes(busca.toLowerCase()));

      const matchUnidade = unidadeFiltro === 'Todas' || c.unidadeNome === unidadeFiltro;
      const matchStatus = statusFiltro === 'todos' || c.status === statusFiltro;
      const matchData = !dataFiltro || c.dataCaixa === dataFiltro;

      return matchBusca && matchUnidade && matchStatus && matchData;
    });

    return deduplicarCaixas(filtrados);
  }, [caixas, unidades, usuariosEquipe, busca, unidadeFiltro, statusFiltro, dataFiltro]);

  const todosCaixasAbertos = useMemo(() => {
    const itensResultado: CaixaPendenteEnvio[] = [];
    const todosOsCaixasDiarios = deduplicarCaixas([...todosCaixasLancadosDb, ...caixas]);

    for (const p of caixasPendentesAmostras) {
      const normalizarNomeUnidadeExato = (nome: string) =>
        normalizarTexto(nome || '').replace(/^(unidade|posto|laboratorio)\s+/, '').trim();

      const matchUnidade = (c: CaixaDiarioItem | CaixaExcluidoItem) => {
        const cNorm = normalizarNomeUnidadeExato(c.unidadeNome || '');
        const pNorm = normalizarNomeUnidadeExato(p.unidadeNome || '');
        if (cNorm && pNorm && cNorm === pNorm) return true;
        if (
          'unidadeSlug' in c &&
          c.unidadeSlug &&
          p.unitId &&
          String(c.unidadeSlug).trim().toLowerCase() === String(p.unitId).trim().toLowerCase()
        ) {
          return true;
        }
        return false;
      };

      const isItemExcluido = (itemId: string, dt: string) => {
        return caixasExcluidos.some(
          (e) =>
            e.id === itemId ||
            e.id === p.id ||
            e.id === p.loteId ||
            e.id === `${itemId}-${dt}` ||
            e.id === `${p.id}-${dt}` ||
            (p.loteId && e.id === `${p.loteId}-${dt}`) ||
            (e.id.startsWith(p.id) || p.id.startsWith(e.id)) ||
            (matchUnidade(e) &&
              String(e.dataCaixa || '').trim() === String(dt || '').trim() &&
              (!e.deletedAt || e.deletedAt.slice(0, 10) >= String(p.dataEnvio || '').trim()))
        );
      };

      let todasDatas = p.refDates && p.refDates.length > 0 ? [...p.refDates] : [];
      const totalEsperado = Math.max(p.boxesCount || 1, todasDatas.length || 1);
      while (todasDatas.length < totalEsperado) {
        todasDatas.push(p.dataEnvio || new Date().toISOString().slice(0, 10));
      }

      const isItemLancado = (itemId: string, dt: string, idx: number) => {
        const dataRef = String(dt || '').trim().slice(0, 10);
        const vinculadoPorOrigem = todosOsCaixasDiarios.some(
          (c) =>
            c.origemPendenteId === itemId ||
            c.origemPendenteId === `${p.id}-cx-${idx + 1}` ||
            c.origemPendenteId === p.id ||
            (p.loteId && c.origemPendenteId === p.loteId)
        );
        if (vinculadoPorOrigem) return true;

        // Se já existe caixa cadastrado em Caixas Diários para a mesma unidade e data referente
        // (mesmo sem vínculo de origem / sem alterar status em Lotes Enviados pelas Unidades),
        // ele deve sair automaticamente de Lotes Enviados pelas Unidades.
        const ocorrenciaDataNoLote = todasDatas
          .slice(0, idx)
          .filter((d) => String(d || '').trim().slice(0, 10) === dataRef).length;
        const caixasMesmaUnidadeEData = todosOsCaixasDiarios.filter(
          (c) => matchUnidade(c) && String(c.dataCaixa || '').trim().slice(0, 10) === dataRef
        );

        return caixasMesmaUnidadeEData.length > ocorrenciaDataNoLote;
      };

      // Filtra apenas as caixas que NÃO foram lançadas E NÃO foram excluídas
      const caixasNaoLancados: { index: number; dataRef: string }[] = [];
      todasDatas.forEach((dt, idx) => {
        const itemId = `${p.id}-cx-${idx + 1}`;
        if (!isItemLancado(itemId, dt, idx) && !isItemExcluido(itemId, dt)) {
          caixasNaoLancados.push({ index: idx, dataRef: dt });
        }
      });

      if (caixasNaoLancados.length === 0) continue;

      // Se o lote tiver mais de 1 caixa, divide SEMPRE em caixas individuais
      if (totalEsperado > 1) {
        for (const un of caixasNaoLancados) {
          const itemId = `${p.id}-cx-${un.index + 1}`;
          let statusItem = statusIndividualPorCaixa[itemId];

          if (!statusItem) {
            // Se a Matriz recebeu apenas X caixas de N (ex: recebeu 1 de 2):
            // Os primeiros X caixas mantêm o status recebido/conferido
            // Os demais caixas recebem o status 'nao_recebido'
            if (p.statusEnvio === 'recebido' || p.statusEnvio === 'conferido') {
              const qtdRecebida = p.qtdRecebidaMatriz ?? totalEsperado;
              statusItem = un.index < qtdRecebida ? p.statusEnvio : 'nao_recebido';
            } else {
              statusItem = p.statusEnvio;
            }
          }

          itensResultado.push({
            id: itemId,
            loteId: p.loteId || p.id,
            unitId: p.unitId,
            unidadeNome: p.unidadeNome,
            dataEnvio: p.dataEnvio,
            horaEnvio: p.horaEnvio,
            boxesCount: 1,
            refDates: [un.dataRef],
            statusEnvio: statusItem,
            numeroCaixa: un.index + 1,
            totalCaixasLote: totalEsperado,
            boxStatus: p.boxStatus,
            eventTimestamp: p.eventTimestamp,
          });
        }
      } else {
        // Lote de apenas 1 caixa
        const statusItem = statusIndividualPorCaixa[p.id] || p.statusEnvio;
        itensResultado.push({
          ...p,
          loteId: p.loteId || p.id,
          horaEnvio: p.horaEnvio,
          boxesCount: 1,
          refDates: caixasNaoLancados.map((u) => u.dataRef),
          statusEnvio: statusItem,
          totalCaixasLote: 1,
        });
      }
    }

    const chavesVistas = new Set<string>();
    const itensUnicos: CaixaPendenteEnvio[] = [];

    for (const item of itensResultado) {
      const dataPrincipal = item.refDates[0] || item.dataEnvio || '';
      const numCaixa = item.numeroCaixa ? `_cx_${item.numeroCaixa}` : '';
      const chave = `${item.unidadeNome.trim().toLowerCase()}_${item.loteId || item.id}_${dataPrincipal}${numCaixa}`;
      if (!chavesVistas.has(chave)) {
        chavesVistas.add(chave);
        itensUnicos.push(item);
      }
    }

    return itensUnicos;
  }, [caixasPendentesAmostras, todosCaixasLancadosDb, caixas, caixasExcluidos, statusIndividualPorCaixa]);

  const caixasPendentesVisiveis = useMemo(() => {
    // Na aba "Caixas Pendentes" (Lotes Enviados pelas Unidades), exibe todas as caixas que não foram marcadas como "não recebido"
    return todosCaixasAbertos.filter((item) => item.statusEnvio !== 'nao_recebido');
  }, [todosCaixasAbertos]);

  const caixasResolverVisiveis = useMemo(() => {
    // Na aba "Caixas a serem resolvidos", exibe exclusivamente os caixas marcados como "não recebido"
    return todosCaixasAbertos.filter((item) => item.statusEnvio === 'nao_recebido');
  }, [todosCaixasAbertos]);

  const faturamentoPorChaveDiaMap = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const it of faturamentoItensDevidos || []) {
      if (!it?.data || !it?.unidadeNome) continue;
      const chave = gerarChaveConciliacao(it.data, it.unidadeNome);
      mapa.set(chave, (mapa.get(chave) || 0) + (Number(it.valorTotal) || 0));
    }
    return mapa;
  }, [faturamentoItensDevidos]);

  const relatorioDevidos = useMemo(() => {
    const dataHojeIso = new Date().toISOString().slice(0, 10);
    return conciliarFaturamentoComCaixas(
      faturamentoItensDevidos,
      todosCaixasLancadosDb,
      dataHojeIso,
      competenciaDevidos,
      regrasDuplicidades,
      configUnidadesDevidos,
      faturamentoMensalItensDevidos,
      unidadesCadastradasDevidos,
      todosCaixasAbertos
    );
  }, [
    faturamentoItensDevidos,
    todosCaixasLancadosDb,
    competenciaDevidos,
    regrasDuplicidades,
    configUnidadesDevidos,
    faturamentoMensalItensDevidos,
    unidadesCadastradasDevidos,
    todosCaixasAbertos,
  ]);

  const pendentesFiltrados = useMemo(() => {
    const lista = [...caixasPendentesVisiveis].sort((a, b) => {
      const cmpUnidade = a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR', { sensitivity: 'base' });
      if (cmpUnidade !== 0) return cmpUnidade;

      if (a.numeroCaixa && b.numeroCaixa) {
        return a.numeroCaixa - b.numeroCaixa;
      }

      return String(b.dataEnvio || '').localeCompare(String(a.dataEnvio || ''));
    });

    if (!filtroUnidadeConferencia.trim()) return lista;
    const termo = filtroUnidadeConferencia.trim().toLowerCase();
    return lista.filter((item) => item.unidadeNome.toLowerCase().includes(termo));
  }, [caixasPendentesVisiveis, filtroUnidadeConferencia]);

  const resolverFiltrados = useMemo(() => {
    return [...caixasResolverVisiveis].sort((a, b) => {
      const cmpUnidade = a.unidadeNome.localeCompare(b.unidadeNome, 'pt-BR', { sensitivity: 'base' });
      if (cmpUnidade !== 0) return cmpUnidade;

      if (a.numeroCaixa && b.numeroCaixa) {
        return a.numeroCaixa - b.numeroCaixa;
      }

      return String(b.dataEnvio || '').localeCompare(String(a.dataEnvio || ''));
    });
  }, [caixasResolverVisiveis]);

  const contadoresEsquematica = useMemo(() => {
    let pendentesRecebimento = 0;
    let recebidosAguardandoConferencia = 0;
    let conferidosProntos = 0;

    for (const item of pendentesFiltrados) {
      if (item.statusEnvio === 'pendente') pendentesRecebimento++;
      else if (item.statusEnvio === 'recebido') recebidosAguardandoConferencia++;
      else if (item.statusEnvio === 'conferido') conferidosProntos++;
    }

    return {
      pendentesRecebimento,
      recebidosAguardandoConferencia,
      conferidosProntos,
      total: pendentesFiltrados.length,
    };
  }, [pendentesFiltrados]);

  const handleReceberTodosPendentes = async () => {
    const pendentes = pendentesFiltrados.filter((i) => i.statusEnvio === 'pendente');
    if (pendentes.length === 0) return;
    for (const p of pendentes) {
      await handleAlterarStatusPendente(p, 'recebido');
    }
  };

  const handleConferirTodosRecebidos = async () => {
    const recebidos = pendentesFiltrados.filter((i) => i.statusEnvio === 'recebido');
    if (recebidos.length === 0) return;
    for (const p of recebidos) {
      await handleAlterarStatusPendente(p, 'conferido');
    }
  };

  const totais = useMemo(() => {
    let totalRecebido = 0;
    let totalPendente = 0;
    let totalFaturado = 0;
    let totalDinheiro = 0;
    let totalPix = 0;
    let totalDebito = 0;
    let totalCredito = 0;
    let totalOutros = 0;
    let totalCartoes = 0;
    let qtdPendentes = 0;

    for (const c of caixasFiltrados) {
      const valTotal = calcularTotalCaixa(c);
      const valFaturado = calcularTotalFaturadoCaixa(c);
      totalFaturado += valFaturado;

      if (c.status === 'conferido') {
        totalRecebido += valTotal;
      } else {
        totalPendente += valTotal;
        qtdPendentes += 1;
      }
      totalDinheiro += Number(c.valorDinheiro) || 0;
      totalPix += Number(c.valorPix) || 0;
      totalDebito += Number(c.valorDebito) || 0;
      totalCredito += Number(c.valorCredito) || 0;
      totalOutros += Number(c.valorOutros) || 0;
      totalCartoes += (Number(c.valorDebito) || 0) + (Number(c.valorCredito) || 0) + (Number(c.valorOutros) || 0);
    }

    return {
      totalRecebido,
      totalPendente,
      totalFaturado,
      totalDinheiro,
      totalPix,
      totalDebito,
      totalCredito,
      totalOutros,
      totalCartoes,
      qtdPendentes,
      totalGeral: totalRecebido + totalPendente,
    };
  }, [caixasFiltrados]);

  const opcoesUnidades = useMemo(() => {
    const lista = ['Matriz'];
    unidades.forEach((u) => {
      if (u.nome && !lista.includes(u.nome)) {
        lista.push(u.nome);
      }
    });
    if (form.unidadeNome && !lista.includes(form.unidadeNome)) {
      lista.push(form.unidadeNome);
    }
    return lista;
  }, [unidades, form.unidadeNome]);

  const usuariosDaUnidadeSelecionada = useMemo(() => {
    const unidadeObj = unidades.find((u) => u.nome === form.unidadeNome);
    const slug = unidadeObj?.slug;
    const isMatriz = form.unidadeNome === 'Matriz';

    return usuariosEquipe.filter((usr) => {
      if (isMatriz) {
        return (
          !usr.unidadeSlug ||
          usr.unidadeSlug === MATRIZ_UNIDADE_VALUE ||
          ['admin', 'gestor', 'diretoria', 'recepcao', 'tecnico'].includes(String(usr.role || '').toLowerCase())
        );
      }
      if (slug && usr.unidadeSlug === slug) return true;
      return false;
    });
  }, [usuariosEquipe, unidades, form.unidadeNome]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/app/financeiro"
            className="p-2.5 rounded-2xl border border-[#E5E8F0] bg-white text-gray-600 hover:text-gray-900 hover:bg-[#F5F7FB] transition shadow-xs cursor-pointer"
            title="Voltar ao Painel Financeiro"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-gray-900 text-xl font-semibold">Receitas — Caixas Diários</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Controle e conferência dos caixas diários
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModalRastreamentoAberto(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-sm font-semibold transition shadow-2xs cursor-pointer"
            title="Rastrear envio e status de caixas térmicas das filiais em tempo real"
          >
            <Truck className="w-4 h-4 text-indigo-600" />
            <span>Rastrear Envio de Caixas</span>
          </button>
          <button
            type="button"
            onClick={handleAbrirNovoCaixa}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2952F3] text-white text-sm font-semibold hover:bg-[#1F3C88] shadow-md transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Registrar Caixa Diário
          </button>
        </div>
      </div>

      {/* Navegação Superior com Abas Unificadas: Dashboard | Caixas Diários | Conferência de Caixas | Caixas a serem resolvidos */}
      <div className="rounded-2xl border border-[#E5E8F0] bg-white p-2">
        <nav className="flex flex-wrap gap-2" aria-label="Navegação de receitas">
          <button
            type="button"
            onClick={() => setAbaAtiva('dashboard')}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition cursor-pointer flex items-center gap-2 ${abaAtiva === 'dashboard'
              ? 'bg-[#2952F3] text-white shadow-sm'
              : 'text-[#475467] hover:bg-[#F5F7FB] hover:text-[#101828]'
              }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('caixas_diarios')}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition cursor-pointer ${abaAtiva === 'caixas_diarios'
              ? 'bg-[#2952F3] text-white shadow-sm'
              : 'text-[#475467] hover:bg-[#F5F7FB] hover:text-[#101828]'
              }`}
          >
            Caixas Diários
          </button>

          <button
            type="button"
            onClick={() => {
              setAbaAtiva('conferencia_caixas');
              void carregarCaixasPendentes();
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition cursor-pointer flex items-center gap-2 ${abaAtiva === 'conferencia_caixas'
              ? 'bg-[#2952F3] text-white shadow-sm'
              : 'text-[#475467] hover:bg-[#F5F7FB] hover:text-[#101828]'
              }`}
          >
            <Package className="w-4 h-4" />
            <span>Conferência de Caixas</span>
            {caixasPendentesVisiveis.length + relatorioDevidos.totalGeralCaixasDevendo > 0 ? (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${abaAtiva === 'conferencia_caixas' ? 'bg-white text-[#2952F3]' : 'bg-amber-100 text-amber-800'
                  }`}
              >
                {caixasPendentesVisiveis.length + relatorioDevidos.totalGeralCaixasDevendo}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('caixas_resolver')}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition cursor-pointer flex items-center gap-2 ${abaAtiva === 'caixas_resolver'
              ? 'bg-[#2952F3] text-white shadow-sm'
              : 'text-[#475467] hover:bg-[#F5F7FB] hover:text-[#101828]'
              }`}
          >
            <span>Caixas a serem resolvidos</span>
            {caixasResolverVisiveis.length > 0 ? (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${abaAtiva === 'caixas_resolver' ? 'bg-white text-[#2952F3]' : 'bg-rose-100 text-rose-800'
                  }`}
              >
                {caixasResolverVisiveis.length}
              </span>
            ) : null}
          </button>
        </nav>
      </div>

      {/* ABA 0: Dashboard de Receitas (com seu próprio filtro dedicado e autônomo) */}
      {abaAtiva === 'dashboard' && (
        <FinanceiroReceitaDashboard
          unidadeSelecionada={unidadeFiltro}
          unidadesDisponiveis={opcoesUnidades}
        />
      )}

      {/* Barra de Filtro de Intervalo de Datas para Caixas Diários */}
      {abaAtiva === 'caixas_diarios' ? (
        <div className="rounded-2xl border border-[#E5E8F0] bg-white p-4 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                <Calendar className="w-4 h-4 text-[#2952F3]" />
                <span>Intervalo de Datas (Caixas Diários):</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E5E8F0] rounded-xl px-3 py-1.5 focus-within:border-[#2952F3] focus-within:ring-2 focus-within:ring-[#2952F3]/20 transition">
                  <span className="text-xs text-gray-500 font-medium whitespace-nowrap">Data Início:</span>
                  <input
                    type="date"
                    aria-label="Data Início"
                    value={dataInicioFiltro}
                    onChange={(e) => {
                      setDataInicioFiltro(e.target.value);
                      dataInicioRef.current = e.target.value;
                    }}
                    className="bg-transparent text-xs font-semibold text-gray-800 focus:outline-none cursor-pointer"
                  />
                </div>

                <span className="text-gray-400 text-xs font-medium">até</span>

                <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E5E8F0] rounded-xl px-3 py-1.5 focus-within:border-[#2952F3] focus-within:ring-2 focus-within:ring-[#2952F3]/20 transition">
                  <span className="text-xs text-gray-500 font-medium whitespace-nowrap">Data Fim:</span>
                  <input
                    type="date"
                    aria-label="Data Fim"
                    value={dataFimFiltro}
                    onChange={(e) => {
                      setDataFimFiltro(e.target.value);
                      dataFimRef.current = e.target.value;
                    }}
                    className="bg-transparent text-xs font-semibold text-gray-800 focus:outline-none cursor-pointer"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void carregarDadosPeriodo(dataInicioRef.current, dataFimRef.current)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2952F3] text-white text-xs font-semibold hover:bg-[#1F3C88] shadow-xs transition cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5" />
                  Filtrar Intervalo
                </button>

                {(dataInicioFiltro || dataFimFiltro || dadosCarregados) ? (
                  <button
                    type="button"
                    onClick={limparIntervalo}
                    className="px-2.5 py-1.5 text-xs text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer"
                    title="Limpar filtro de data"
                  >
                    Limpar intervalo
                  </button>
                ) : null}
              </div>
            </div>

            {/* Atalhos Rápidos */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-gray-400 text-[11px] font-medium mr-1">Atalhos:</span>
              <button
                type="button"
                onClick={() => {
                  const hoje = new Date().toISOString().slice(0, 10);
                  void carregarDadosPeriodo(hoje, hoje);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setDate(d.getDate() - 7);
                  const ini = d.toISOString().slice(0, 10);
                  const fim = new Date().toISOString().slice(0, 10);
                  void carregarDadosPeriodo(ini, fim);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
              >
                Últimos 7 dias
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setDate(d.getDate() - 30);
                  const ini = d.toISOString().slice(0, 10);
                  const fim = new Date().toISOString().slice(0, 10);
                  void carregarDadosPeriodo(ini, fim);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
              >
                Últimos 30 dias
              </button>
              <button
                type="button"
                onClick={() => {
                  const agora = new Date();
                  const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString().slice(0, 10);
                  const hoje = agora.toISOString().slice(0, 10);
                  void carregarDadosPeriodo(primeiroDia, hoje);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F5F7FB] text-gray-700 hover:bg-blue-50 hover:text-[#2952F3] border border-[#E5E8F0] font-medium transition cursor-pointer"
              >
                Mês Atual
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal de Carregamento de Caixas Diários (ao filtrar intervalo de datas) */}
      {abaAtiva === 'caixas_diarios' && carregandoCaixas && (
        <div
          data-testid="loading-caixas-lotes"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Carregando caixas diários"
        >
          <div className="bg-white rounded-3xl border border-[#E5E8F0] shadow-2xl p-6 sm:p-8 max-w-md w-full text-center space-y-6 transform scale-100 animate-in zoom-in-95 duration-200">
            {/* Ícone com pulso e anel animado */}
            <div className="relative mx-auto flex items-center justify-center w-20 h-20 rounded-3xl bg-linear-to-tr from-[#2952F3] to-[#4F73FF] text-white shadow-xl shadow-blue-500/25">
              <Boxes className="w-10 h-10 animate-pulse" />
              <div className="absolute -top-1.5 -right-1.5 flex h-5 w-5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-5 w-5 bg-emerald-500 border-2 border-white items-center justify-center text-[9px] font-bold text-white">✓</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2">
                <h3 className="text-lg font-bold text-gray-900">
                  Carregando caixas diários...
                </h3>
                <RefreshCw className="w-4 h-4 text-[#2952F3] animate-spin" />
              </div>
              <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                Aguarde um momento enquanto consultamos os registros dos caixas diários para o período selecionado...
              </p>
            </div>

            {/* Barra de progresso contínua animada */}
            <div className="w-full bg-blue-50 rounded-full h-2 overflow-hidden border border-blue-100/80">
              <div className="bg-linear-to-r from-[#2952F3] via-indigo-500 to-[#2952F3] h-full rounded-full animate-pulse w-full"></div>
            </div>
          </div>
        </div>
      )}

      {sucessoMsg ? (
        <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-800 flex items-center justify-between shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-green-600" />
            <span className="font-semibold">{sucessoMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSucessoMsg(null)}
            className="text-xs text-green-700 hover:underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      ) : null}

      {/* Cards de Indicadores Rápidos de Caixas Diários (Total Faturado, Total Conferido, Dinheiro, PIX, Crédito e Débito) */}
      {abaAtiva === 'caixas_diarios' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {/* Card 1: Total Faturado (Sem desconto de saídas) */}
          <div className="rounded-2xl border border-blue-200 bg-linear-to-br from-blue-50/80 via-white to-indigo-50/50 py-5 px-[27px] shadow-sm flex flex-col justify-between min-h-[145px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-bold text-[#1E3A8A] uppercase tracking-wider">
                Total Faturado
              </span>
              <span className="p-2 rounded-xl bg-blue-100 text-[#2952F3] shrink-0">
                <TrendingUp className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2">
              <p className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">{formatMoney(totais.totalFaturado)}</p>
              <p className="mt-1 text-xs text-blue-700 font-medium">Entradas brutas (sem saídas)</p>
            </div>
          </div>

          {/* Card 2: Total Conferido (Recebido Líquido) */}
          <div className="rounded-2xl border border-[#E5E8F0] bg-white py-5 px-[27px] shadow-sm flex flex-col justify-between min-h-[145px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-bold text-gray-600 uppercase tracking-wider">
                Total Conferido (Recebido)
              </span>
              <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2">
              <p className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">{formatMoney(totais.totalRecebido)}</p>
              <p className="mt-1 text-xs text-emerald-700 font-medium">Caixas conferidos e validados</p>
            </div>
          </div>

          {/* Card 3: Dinheiro em Espécie */}
          <div className="rounded-2xl border border-[#E5E8F0] bg-white py-5 px-[27px] shadow-sm flex flex-col justify-between min-h-[145px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-bold text-gray-600 uppercase tracking-wider">Dinheiro</span>
              <span className="p-2 rounded-xl bg-amber-50 text-amber-600 shrink-0">
                <Banknote className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2">
              <p className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">
                {formatMoney(totais.totalDinheiro)}
              </p>
              <p className="mt-1 text-xs text-gray-500">Em espécie / Envio</p>
            </div>
          </div>

          {/* Card 4: PIX */}
          <div className="rounded-2xl border border-[#E5E8F0] bg-white py-5 px-[27px] shadow-sm flex flex-col justify-between min-h-[145px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-bold text-gray-600 uppercase tracking-wider">PIX</span>
              <span className="p-2 rounded-xl bg-teal-50 text-teal-600 shrink-0">
                <QrCode className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2">
              <p className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">
                {formatMoney(totais.totalPix)}
              </p>
              <p className="mt-1 text-xs text-gray-500">Transferência instantânea</p>
            </div>
          </div>

          {/* Card 5: Cartão de Crédito */}
          <div className="rounded-2xl border border-[#E5E8F0] bg-white py-5 px-[27px] shadow-sm flex flex-col justify-between min-h-[145px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-bold text-gray-600 uppercase tracking-wider">Cartão Crédito</span>
              <span className="p-2 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                <CreditCard className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2">
              <p className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">{formatMoney(totais.totalCredito)}</p>
              <p className="mt-1 text-xs text-gray-500">Vendas no crédito</p>
            </div>
          </div>

          {/* Card 6: Cartão de Débito */}
          <div className="rounded-2xl border border-[#E5E8F0] bg-white py-5 px-[27px] shadow-sm flex flex-col justify-between min-h-[145px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-bold text-gray-600 uppercase tracking-wider">Cartão Débito</span>
              <span className="p-2 rounded-xl bg-purple-50 text-purple-600 shrink-0">
                <CreditCard className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-2">
              <p className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight">{formatMoney(totais.totalDebito)}</p>
              <p className="mt-1 text-xs text-gray-500">Vendas no débito</p>
            </div>
          </div>
        </div>
      ) : null}

      {/* ABA 1: Caixas Diários (Lançamentos Gerais) */}
      {abaAtiva === 'caixas_diarios' ? (
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-6">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por unidade, responsável ou observação..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E5E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-gray-500">
                <Filter className="w-3.5 h-3.5" />
                <span>Unidade:</span>
              </div>
              <select
                value={unidadeFiltro}
                onChange={(e) => setUnidadeFiltro(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E5E8F0] bg-white text-xs font-medium text-gray-700 focus:outline-none focus:border-[#2952F3]"
              >
                <option value="Todas">Todas as unidades</option>
                {opcoesUnidades.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>

              <select
                value={statusFiltro}
                onChange={(e) => setStatusFiltro(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-[#E5E8F0] bg-white text-xs font-medium text-gray-700 focus:outline-none focus:border-[#2952F3]"
              >
                <option value="todos">Todos os status</option>
                <option value="conferido">Conferidos / Recebidos</option>
                <option value="pendente">Pendentes</option>
                <option value="divergente">Divergentes</option>
              </select>
            </div>
          </div>

          {/* Tabela de Caixas Diários */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5E8F0] text-xs font-semibold text-gray-500 uppercase tracking-wider bg-[#F8FAFC]">
                  <th className="py-3 px-4 rounded-l-xl">Unidade / Origem</th>
                  <th className="py-3 px-4">Data do Caixa</th>
                  <th className="py-3 px-4">Recebimento</th>
                  <th className="py-3 px-4">Detalhamento</th>
                  <th className="py-3 px-4">Total do Caixa</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Responsável</th>
                  <th className="py-3 px-4 text-center rounded-r-xl">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8F0]">
                {!dadosCarregados && caixas.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-gray-500 text-sm">
                      <div className="flex flex-col items-center justify-center space-y-3">
                        <div className="p-3 rounded-2xl bg-blue-50 text-[#2952F3]">
                          <Calendar className="w-6 h-6" />
                        </div>
                        <p className="font-semibold text-gray-800 text-sm">
                          Selecione um Intervalo de Datas para Carregar
                        </p>
                        <p className="text-xs text-gray-400 max-w-sm">
                          Para manter o sistema rápido e leve, os caixas são carregados apenas após a seleção das datas. Escolha a Data Início e Data Fim acima ou use os atalhos.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const agora = new Date();
                              const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString().slice(0, 10);
                              const hoje = agora.toISOString().slice(0, 10);
                              void carregarDadosPeriodo(primeiroDia, hoje);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#2952F3] text-white text-xs font-semibold hover:bg-[#1F3C88] transition cursor-pointer shadow-xs"
                          >
                            Carregar Mês Atual
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() - 7);
                              const ini = d.toISOString().slice(0, 10);
                              const fim = new Date().toISOString().slice(0, 10);
                              void carregarDadosPeriodo(ini, fim);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E8F0] text-gray-700 text-xs font-semibold hover:bg-blue-50 hover:text-[#2952F3] transition cursor-pointer"
                          >
                            Últimos 7 dias
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : carregandoCaixas && caixas.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-gray-500 text-sm">
                      <div className="flex flex-col items-center justify-center space-y-3">
                        <div className="p-3 rounded-2xl bg-blue-50 text-[#2952F3] animate-pulse">
                          <Wallet className="w-6 h-6 animate-bounce" />
                        </div>
                        <div className="flex items-center justify-center gap-2 font-semibold text-gray-800">
                          <RefreshCw className="w-4 h-4 text-[#2952F3] animate-spin" />
                          <span>Carregando lançamentos de caixas diários...</span>
                        </div>
                        <p className="text-xs text-gray-400 max-w-sm">
                          Buscando registros e fechamentos de caixas salvos no sistema.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : caixasFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-gray-500 text-sm">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <div className="p-3 rounded-2xl bg-gray-100 text-gray-400">
                          <Wallet className="w-6 h-6" />
                        </div>
                        <p className="font-semibold text-gray-700">
                          {caixas.length === 0
                            ? 'Nenhum caixa diário registrado ainda'
                            : 'Nenhum caixa encontrado para os filtros selecionados'}
                        </p>
                        <p className="text-xs text-gray-400 max-w-sm">
                          {caixas.length === 0
                            ? 'Clique em "+ Registrar Caixa Diário" para lançar o fechamento de caixa recebido da matriz ou de uma unidade.'
                            : 'Tente alterar os termos de busca ou filtros selecionados.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  caixasFiltrados.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F8FAFF] transition">
                      <td className="py-3.5 px-4 font-semibold text-gray-900">
                        <div className="flex items-center gap-2">
                          <span className="p-1.5 rounded-lg bg-blue-50 text-[#2952F3]">
                            <Building2 className="w-4 h-4" />
                          </span>
                          <span>{item.unidadeNome}</span>
                        </div>
                        {item.observacoes ? (
                          <div className="text-xs text-gray-400 font-normal mt-0.5 max-w-xs truncate">
                            {item.observacoes}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-gray-700 font-medium whitespace-nowrap">
                        {formatDate(item.dataCaixa)}
                      </td>
                      <td className="py-3.5 px-4 text-gray-500 text-xs whitespace-nowrap">
                        {formatDate(item.dataRecebimento)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-gray-600">
                        <div className="flex flex-wrap gap-1.5">
                          {(item.valorEnvioCaixa || 0) > 0 ? (
                            <span
                              className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium"
                              title={`Enviado à Matriz: ${formatMoney(item.valorEnvioCaixa || 0)}${item.valorDinheiro > 0 ? ` (Faturado: ${formatMoney(item.valorDinheiro)})` : ''}`}
                            >
                              Envio Espécie: {formatMoney(item.valorEnvioCaixa || 0)}
                              {item.valorDinheiro > 0 && item.valorDinheiro !== item.valorEnvioCaixa ? (
                                <span className="text-[10px] text-gray-500 ml-1 font-normal">(Fat: {formatMoney(item.valorDinheiro)})</span>
                              ) : null}
                            </span>
                          ) : item.valorDinheiro > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Espécie: {formatMoney(item.valorDinheiro)}
                            </span>
                          ) : null}
                          {item.valorPix > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                              PIX: {formatMoney(item.valorPix)}
                            </span>
                          ) : null}
                          {item.valorDebito + item.valorCredito > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                              Cartões: {formatMoney(item.valorDebito + item.valorCredito)}
                            </span>
                          ) : null}
                          {(item.valorSaida || 0) > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                              Saída: -{formatMoney(item.valorSaida || 0)}
                            </span>
                          ) : null}
                          {item.valorOutros > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-gray-50 text-gray-700 border border-gray-200">
                              Outros: {formatMoney(item.valorOutros)}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-emerald-600 text-base whitespace-nowrap">
                        {formatMoney(calcularTotalCaixa(item))}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${item.status === 'conferido'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'pendente'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-800'
                            }`}
                        >
                          {item.status === 'conferido'
                            ? 'Conferido / Recebido'
                            : item.status === 'pendente'
                              ? 'Pendente'
                              : 'Divergente'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-gray-700 text-xs whitespace-nowrap">
                        {item.responsavel || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {item.status === 'pendente' ? (
                            <button
                              type="button"
                              onClick={() => handleConfirmarRecebimento(item.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-300 text-xs font-medium hover:bg-emerald-100 transition cursor-pointer"
                              title="Marcar como conferido e recebido"
                            >
                              Conferir
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => handleAbrirEdicaoCaixa(item)}
                            className="p-1.5 rounded-lg text-gray-500 hover:text-[#2952F3] hover:bg-blue-50 transition cursor-pointer"
                            title="Editar informações do caixa"
                            aria-label={`Editar informações do caixa de ${item.unidadeNome}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExcluirCaixa(item.id)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                            title="Excluir registro"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* ABA 2 UNIFICADA: Conferência de Caixas (Caixas Pendentes + Caixas Não Enviados) */}
      {abaAtiva === 'conferencia_caixas' ? (
        <div className="space-y-5">
          {/* Painel Superior Unificado + Indicadores Cruzados */}
          <div className="rounded-3xl border border-[#E5E8F0] bg-white p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Package className="w-5 h-5 text-[#2952F3]" />
                  Conferência de Caixas
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Visão unificada dos caixas enviados pelas unidades em /app/amostras e dos caixas não enviados pelo faturamento (D+1)
                </p>
              </div>

              {/* Subvisões integradas */}
              <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl bg-[#F5F7FB] p-1.5 border border-[#E5E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setSubAbaConferencia('pendentes');
                    void carregarCaixasPendentes();
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${subAbaConferencia === 'pendentes'
                    ? 'bg-[#2952F3] text-white shadow-xs'
                    : 'text-[#475467] hover:bg-white hover:text-gray-900'
                    }`}
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>Caixas Pendentes (Recebimento)</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${subAbaConferencia === 'pendentes'
                      ? 'bg-white text-[#2952F3]'
                      : 'bg-amber-100 text-amber-800'
                      }`}
                  >
                    {caixasPendentesVisiveis.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSubAbaConferencia('nao_enviados')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${subAbaConferencia === 'nao_enviados'
                    ? 'bg-[#2952F3] text-white shadow-xs'
                    : 'text-[#475467] hover:bg-white hover:text-gray-900'
                    }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Caixas Não Enviados (Faturamento)</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${subAbaConferencia === 'nao_enviados'
                      ? 'bg-white text-rose-700'
                      : relatorioDevidos.totalGeralCaixasDevendo > 0
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-emerald-100 text-emerald-800'
                      }`}
                  >
                    {relatorioDevidos.totalGeralCaixasDevendo}
                  </span>
                </button>
              </div>
            </div>

            {/* 4 KPIs Unificados Clicáveis */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <button
                type="button"
                onClick={() => setSubAbaConferencia('pendentes')}
                className={`text-left p-3.5 rounded-2xl border transition cursor-pointer space-y-1 ${subAbaConferencia === 'pendentes'
                  ? 'border-amber-300 bg-amber-50/70 shadow-2xs'
                  : 'border-slate-200 bg-slate-50/60 hover:bg-amber-50/40'
                  }`}
              >
                <div className="flex items-center justify-between text-amber-900 font-bold">
                  <span>Aguardando Conferência</span>
                  <Truck className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-xl font-extrabold text-amber-950">
                  {contadoresEsquematica.pendentesRecebimento + contadoresEsquematica.recebidosAguardandoConferencia}
                </div>
                <p className="text-[11px] text-amber-800/80">
                  {contadoresEsquematica.pendentesRecebimento} pendente(s) · {contadoresEsquematica.recebidosAguardandoConferencia} recebido(s)
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSubAbaConferencia('pendentes')}
                className={`text-left p-3.5 rounded-2xl border transition cursor-pointer space-y-1 ${subAbaConferencia === 'pendentes'
                  ? 'border-emerald-300 bg-emerald-50/70 shadow-2xs'
                  : 'border-slate-200 bg-slate-50/60 hover:bg-emerald-50/40'
                  }`}
              >
                <div className="flex items-center justify-between text-emerald-900 font-bold">
                  <span>Conferidos (Prontos p/ Lançar)</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-xl font-extrabold text-emerald-950">
                  {contadoresEsquematica.conferidosProntos}
                </div>
                <p className="text-[11px] text-emerald-800/80">
                  Liberados para lançamento nos Caixas Diários
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSubAbaConferencia('nao_enviados')}
                className={`text-left p-3.5 rounded-2xl border transition cursor-pointer space-y-1 ${subAbaConferencia === 'nao_enviados'
                  ? 'border-rose-300 bg-rose-50/70 shadow-2xs'
                  : 'border-slate-200 bg-slate-50/60 hover:bg-rose-50/40'
                  }`}
              >
                <div className="flex items-center justify-between text-rose-900 font-bold">
                  <span>Não Enviados (Faturamento)</span>
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                </div>
                <div className="text-xl font-extrabold text-rose-950">
                  {relatorioDevidos.totalGeralCaixasDevendo}
                </div>
                <p className="text-[11px] text-rose-800/80">
                  {relatorioDevidos.totalUnidadesComAtraso} unidade(s) com atraso D+1
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAbaAtiva('caixas_resolver')}
                className="text-left p-3.5 rounded-2xl border border-rose-200 bg-white hover:bg-rose-50/60 transition cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between text-rose-900 font-bold">
                  <span>A Resolver (Não Recebidos)</span>
                  <AlertCircle className="w-4 h-4 text-rose-600" />
                </div>
                <div className="text-xl font-extrabold text-rose-950">
                  {caixasResolverVisiveis.length}
                </div>
                <p className="text-[11px] text-rose-700 font-medium">
                  Abrir aba dedicada de resolução
                </p>
              </button>
            </div>
          </div>

          {/* SUBVISÃO 1: Caixas Pendentes (Recebimento e Conferência dos Lotes Enviados) */}
          {subAbaConferencia === 'pendentes' ? (
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <Package className="w-5 h-5 text-[#2952F3]" />
                    Lotes Enviados pelas Unidades
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Caixas chegam como Pendente até serem recebidos e conferidos por algum usuário para liberação do lançamento
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {filtroUnidadeConferencia && (
                    <button
                      type="button"
                      onClick={() => setFiltroUnidadeConferencia('')}
                      className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold transition cursor-pointer"
                    >
                      Unidade: {filtroUnidadeConferencia} ×
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setModalRastreamentoAberto(true)}
                    className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-bold shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
                    title="Rastrear envio e status de caixas térmicas das filiais em tempo real"
                  >
                    <Truck className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Rastrear Envio de Caixas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void carregarCaixasPendentes()}
                    disabled={carregandoPendentes}
                    className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold shadow-2xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    title="Atualizar lista de caixas e lotes pendentes"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#2952F3] ${carregandoPendentes ? 'animate-spin' : ''}`} />
                    <span>Atualizar</span>
                  </button>

                  {contadoresEsquematica.pendentesRecebimento > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleReceberTodosPendentes()}
                      className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#2952F3] border border-blue-200 text-xs font-bold transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
                      title="Marcar todos os caixas pendentes como recebidos na Matriz"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Receber Todos ({contadoresEsquematica.pendentesRecebimento})
                    </button>
                  )}
                  {contadoresEsquematica.recebidosAguardandoConferencia > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleConferirTodosRecebidos()}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
                      title="Conferir todos os caixas já recebidos"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Conferir Todos ({contadoresEsquematica.recebidosAguardandoConferencia})
                    </button>
                  )}
                </div>
              </div>

              {/* Esteira Esquemática de Recebimento e Conferência */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Boxes className="w-4 h-4 text-[#2952F3]" />
                    Esquemática do Fluxo de Caixas Pendentes
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {pendentesFiltrados.length} caixa(s) sob controle
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  {/* Etapa 1 */}
                  <div className="p-3 rounded-xl bg-white border border-amber-200 shadow-2xs space-y-1">
                    <div className="flex items-center justify-between text-amber-900 font-bold">
                      <span className="flex items-center gap-1.5">
                        <Package className="w-4 h-4 text-amber-600" />
                        1. Envio da Unidade
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                        {contadoresEsquematica.pendentesRecebimento} pendente(s)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Chega como <strong>Pendente</strong> no sistema aguardando transporte e recebimento físico.
                    </p>
                  </div>

                  {/* Etapa 2 */}
                  <div className="p-3 rounded-xl bg-white border border-blue-200 shadow-2xs space-y-1">
                    <div className="flex items-center justify-between text-blue-900 font-bold">
                      <span className="flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-blue-600" />
                        2. Recebido (Matriz)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 text-[10px] font-extrabold">
                        {contadoresEsquematica.recebidosAguardandoConferencia} recebido(s)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Caixa recebido fisicamente pela equipe. Aguarda conferência de algum usuário.
                    </p>
                  </div>

                  {/* Etapa 3 */}
                  <div className="p-3 rounded-xl bg-white border border-emerald-200 shadow-2xs space-y-1">
                    <div className="flex items-center justify-between text-emerald-900 font-bold">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        3. Conferido
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold">
                        {contadoresEsquematica.conferidosProntos} conferido(s)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Conferência física concluída por algum usuário. Caixa apto para lançamento financeiro.
                    </p>
                  </div>

                  {/* Etapa 4 */}
                  <div className="p-3 rounded-xl bg-white border border-indigo-200 shadow-2xs space-y-1">
                    <div className="flex items-center justify-between text-indigo-900 font-bold">
                      <span className="flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4 text-indigo-600" />
                        4. Lançar Caixa
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 text-[10px] font-extrabold">
                        Liberado
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Lançamento liberado para registro dos valores nos Caixas Diários de Receita.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-blue-950 flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#2952F3] shrink-0" />
                <span>
                  <strong>Regra de Conferência:</strong> O lançamento de caixa é permitido somente para caixas marcados como <strong className="text-emerald-700">Conferido</strong>. Altere o status do caixa para &quot;Conferido&quot; após a conferência para liberar o lançamento.
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5E8F0] text-xs font-semibold text-gray-500 uppercase tracking-wider bg-[#F8FAFC]">
                      <th className="py-3 px-4 rounded-l-xl">Unidade</th>
                      <th className="py-3 px-4 text-center">Qtd. Caixas</th>
                      <th className="py-3 px-4">Lote do dia</th>
                      <th className="py-3 px-4">Dias Referentes das Caixas</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-center rounded-r-xl">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E8F0]">
                    {carregandoPendentes && pendentesFiltrados.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-gray-500 text-sm">
                          <div className="flex flex-col items-center justify-center space-y-3">
                            <div className="p-3 rounded-2xl bg-blue-50 text-[#2952F3] animate-pulse">
                              <Boxes className="w-6 h-6 animate-bounce" />
                            </div>
                            <div className="flex items-center justify-center gap-2 font-semibold text-gray-800">
                              <RefreshCw className="w-4 h-4 text-[#2952F3] animate-spin" />
                              <span>Buscando remessas e lotes pendentes...</span>
                            </div>
                            <p className="text-xs text-gray-400 max-w-sm">
                              Buscando envios, status de recebimento e caixas pendentes de lançamento.
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : pendentesFiltrados.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-gray-500 text-sm">
                          <div className="flex flex-col items-center justify-center space-y-2">
                            <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-600">
                              <CheckCircle2 className="w-6 h-6" />
                            </div>
                            <p className="font-semibold text-gray-700">Nenhum caixa pendente de recebimento</p>
                            <p className="text-xs text-gray-400 max-w-sm">
                              Quando alguma unidade marcar &quot;Caixa Enviado&quot; no módulo de Amostras, o registro aparecerá aqui automaticamente.
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      pendentesFiltrados.map((item) => {
                        const faturadoRef = item.refDates.reduce((acc, rd) => {
                          const v = faturamentoPorChaveDiaMap.get(
                            gerarChaveConciliacao(rd, item.unidadeNome)
                          );
                          return acc + (v || 0);
                        }, 0);

                        return (
                          <tr key={item.id} className="hover:bg-[#F8FAFF] transition">
                            <td className="py-3.5 px-4 font-bold text-gray-900">
                              <div className="flex items-center gap-2">
                                <span className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
                                  <Building2 className="w-4 h-4" />
                                </span>
                                <div className="flex flex-col">
                                  <span>{item.unidadeNome}</span>
                                  {item.numeroCaixa && item.totalCaixasLote && item.totalCaixasLote > 1 ? (
                                    <span className="text-[11px] font-semibold text-[#2952F3]">
                                      Caixa {item.numeroCaixa} de {item.totalCaixasLote}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <Boxes className="w-3.5 h-3.5" />
                                {item.numeroCaixa && item.totalCaixasLote && item.totalCaixasLote > 1
                                  ? `Caixa ${item.numeroCaixa}/${item.totalCaixasLote}`
                                  : `${item.boxesCount} ${item.boxesCount > 1 ? 'caixas' : 'caixa'}`}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-gray-700 font-semibold whitespace-nowrap">
                              <div className="flex flex-col">
                                <span>{formatDate(item.dataEnvio)}</span>
                                {item.horaEnvio ? (
                                  <span className="text-[11px] font-normal text-gray-500">às {item.horaEnvio}</span>
                                ) : null}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-gray-600">
                              <div className="flex flex-wrap gap-1.5">
                                {item.refDates.map((rd, i) => (
                                  <span
                                    key={`${rd}-${i}`}
                                    className="px-2 py-0.5 rounded-md bg-[#EEF2FF] text-[#2952F3] text-xs font-medium border border-[#D0DEFF]"
                                  >
                                    {formatDate(rd)}
                                  </span>
                                ))}
                              </div>
                              {faturadoRef > 0 ? (
                                <span className="block text-[11px] font-semibold text-emerald-700 mt-1">
                                  Faturado ref.: {formatMoney(faturadoRef)}
                                </span>
                              ) : null}
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <select
                                aria-label={`Status do lote ${item.unidadeNome}${item.numeroCaixa ? ` Caixa ${item.numeroCaixa}` : ''}`}
                                value={item.statusEnvio}
                                onChange={(e) =>
                                  void handleAlterarStatusPendente(
                                    item,
                                    e.target.value as 'pendente' | 'nao_recebido' | 'recebido' | 'conferido'
                                  )
                                }
                                className={`rounded-full px-3 py-1 text-xs font-bold border transition cursor-pointer outline-none ${item.statusEnvio === 'conferido'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 focus:ring-2 focus:ring-emerald-400'
                                  : item.statusEnvio === 'recebido'
                                    ? 'bg-blue-50 text-blue-800 border-blue-300 focus:ring-2 focus:ring-blue-400'
                                    : item.statusEnvio === 'nao_recebido'
                                      ? 'bg-rose-50 text-rose-800 border-rose-300 focus:ring-2 focus:ring-rose-400'
                                      : 'bg-amber-50 text-amber-800 border-amber-300 focus:ring-2 focus:ring-amber-400'
                                  }`}
                              >
                                <option value="pendente">Pendente</option>
                                <option value="nao_recebido">Não recebido</option>
                                <option value="recebido">Recebido (Matriz)</option>
                                <option value="conferido">Conferido</option>
                              </select>
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              {item.statusEnvio === 'nao_recebido' ? (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200">
                                  Não recebido na matriz
                                </span>
                              ) : item.statusEnvio === 'conferido' ? (
                                <button
                                  type="button"
                                  onClick={() => handleAbrirRegistroParaPendente(item)}
                                  className="px-3 py-1.5 rounded-xl bg-[#2952F3] text-white text-xs font-semibold hover:bg-[#1F3C88] shadow-xs transition cursor-pointer"
                                >
                                  Lançar Caixa
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  title="O caixa precisa ser marcado como Conferido para permitir o lançamento financeiro"
                                  className="px-3 py-1.5 rounded-xl bg-gray-100 text-gray-400 border border-gray-200 text-xs font-semibold cursor-not-allowed"
                                >
                                  Aguardando conferência
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* SUBVISÃO 2: Caixas Não Enviados (Conciliação D+1 com Faturamento) */
            <ControleCaixasDevidosView
              relatorio={relatorioDevidos}
              carregando={carregandoFaturamentoDevidos}
              onRecarregar={carregarFaturamentoDevidos}
              onLancarCaixa={handleLancarCaixaDevido}
              onLancarCaixaPendente={(pendenteId) => {
                const alvo = todosCaixasAbertos.find((x) => x.id === pendenteId);
                if (alvo) {
                  handleAbrirRegistroParaPendente(alvo);
                }
              }}
              onIrParaConferencia={(unidadeNome) => {
                setFiltroUnidadeConferencia(unidadeNome);
                setSubAbaConferencia('pendentes');
              }}
              onIrParaResolver={() => setAbaAtiva('caixas_resolver')}
              competenciaSelecionada={competenciaDevidos}
              onMudarCompetencia={setCompetenciaDevidos}
              regrasDuplicidades={regrasDuplicidades}
              onSalvarRegrasDuplicidades={handleSalvarRegrasDuplicidades}
            />
          )}
        </div>
      ) : null}

      {/* ABA 3: Caixas a serem resolvidos (Marcados como Não Recebidos) */}
      {abaAtiva === 'caixas_resolver' ? (
        <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-rose-600" />
                Caixas a serem resolvidos
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Exibe as caixas e lotes marcados como não recebidos na Matriz para alinhamento e resolução com as unidades
              </p>
            </div>

            {resolverFiltrados.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExcluirTodosResolver}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 active:scale-95 transition cursor-pointer shadow-xs"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  Deletar tudo
                </button>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-rose-100 bg-rose-50/70 p-3.5 text-xs text-rose-950 flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              <strong>Caixas Não Recebidos:</strong> Estes itens foram marcados como não recebidos pela Matriz. Ao localizar ou alinhar com a unidade, altere o status para <strong className="text-amber-800">Pendente</strong>, <strong className="text-blue-800">Recebido</strong> ou <strong className="text-emerald-800">Conferido</strong> para prosseguir com o fluxo.
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5E8F0] text-xs font-semibold text-gray-500 uppercase tracking-wider bg-[#F8FAFC]">
                  <th className="py-3 px-4 rounded-l-xl">Unidade</th>
                  <th className="py-3 px-4 text-center">Qtd. Caixas</th>
                  <th className="py-3 px-4">Lote do dia</th>
                  <th className="py-3 px-4">Dias Referentes das Caixas</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center rounded-r-xl">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8F0]">
                {carregandoPendentes && resolverFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-500 text-sm">
                      <div className="flex flex-col items-center justify-center space-y-3">
                        <div className="p-3 rounded-2xl bg-rose-50 text-rose-600 animate-pulse">
                          <AlertCircle className="w-6 h-6 animate-bounce" />
                        </div>
                        <div className="flex items-center justify-center gap-2 font-semibold text-gray-800">
                          <RefreshCw className="w-4 h-4 text-rose-600 animate-spin" />
                          <span>Carregando caixas pendentes de resolução...</span>
                        </div>
                        <p className="text-xs text-gray-400 max-w-sm">
                          Sincronizando lotes com status não recebido.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : resolverFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-500 text-sm">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-600">
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <p className="font-semibold text-gray-700">Nenhum caixa a ser resolvido</p>
                        <p className="text-xs text-gray-400 max-w-sm">
                          Não há caixas marcados como não recebidos pendentes de resolução no momento.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  resolverFiltrados.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F8FAFF] transition">
                      <td className="py-3.5 px-4 font-bold text-gray-900">
                        <div className="flex items-center gap-2">
                          <span className="p-1.5 rounded-lg bg-rose-50 text-rose-700">
                            <Building2 className="w-4 h-4" />
                          </span>
                          <div className="flex flex-col">
                            <span>{item.unidadeNome}</span>
                            {item.numeroCaixa && item.totalCaixasLote && item.totalCaixasLote > 1 ? (
                              <span className="text-[11px] font-semibold text-rose-700">
                                Caixa {item.numeroCaixa} de {item.totalCaixasLote}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-800 border border-rose-200">
                          <Boxes className="w-3.5 h-3.5" />
                          {item.numeroCaixa && item.totalCaixasLote && item.totalCaixasLote > 1
                            ? `Caixa ${item.numeroCaixa}/${item.totalCaixasLote}`
                            : `${item.boxesCount} ${item.boxesCount > 1 ? 'caixas' : 'caixa'}`}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-gray-700 font-semibold whitespace-nowrap">
                        <div className="flex flex-col">
                          <span>{formatDate(item.dataEnvio)}</span>
                          {item.horaEnvio ? (
                            <span className="text-[11px] font-normal text-gray-500">às {item.horaEnvio}</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-gray-600">
                        <div className="flex flex-wrap gap-1.5">
                          {item.refDates.map((rd, i) => (
                            <span
                              key={`${rd}-${i}`}
                              className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 text-xs font-medium border border-rose-200"
                            >
                              {formatDate(rd)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <select
                          aria-label={`Status do lote ${item.unidadeNome}${item.numeroCaixa ? ` Caixa ${item.numeroCaixa}` : ''}`}
                          value={item.statusEnvio}
                          onChange={(e) =>
                            void handleAlterarStatusPendente(
                              item,
                              e.target.value as 'pendente' | 'nao_recebido' | 'recebido' | 'conferido'
                            )
                          }
                          className="rounded-full px-3 py-1 text-xs font-bold border transition cursor-pointer outline-none bg-rose-50 text-rose-800 border-rose-300 focus:ring-2 focus:ring-rose-400"
                        >
                          <option value="pendente">Pendente</option>
                          <option value="nao_recebido">Não recebido</option>
                          <option value="recebido">Recebido (Matriz)</option>
                          <option value="conferido">Conferido</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-2">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200">
                            Requer resolução
                          </span>
                          <button
                            type="button"
                            onClick={() => handleExcluirCaixaResolver(item)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                            title="Excluir este caixa"
                            aria-label={`Excluir caixa ${item.unidadeNome}${item.numeroCaixa ? ` Caixa ${item.numeroCaixa}` : ''}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Modal Registrar Caixa Diário */}
      {modalNovoAberto ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-[#E5E8F0] animate-in zoom-in-95 duration-150 my-8">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2.5 rounded-2xl ${caixaEditandoId
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-[#EEF2FF] text-[#2952F3]'
                    }`}
                >
                  {caixaEditandoId ? <Pencil className="w-6 h-6" /> : <Wallet className="w-6 h-6" />}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900">
                    {caixaEditandoId
                      ? 'Editar Informações do Caixa'
                      : fluxoMultiplo
                        ? `Lançamento de Caixas — Entrada ${fluxoMultiplo.caixaAtualIndex + 1} de ${fluxoMultiplo.totalCaixas}`
                        : 'Registrar Caixa Diário'}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {caixaEditandoId
                      ? `Edição das informações e valores do caixa referente a ${formatDate(form.dataCaixa)} da unidade ${form.unidadeNome}`
                      : fluxoMultiplo
                        ? `Entrada individual referente ao dia ${formatDate(form.dataCaixa)} da unidade ${fluxoMultiplo.unidadeNome}`
                        : 'Lançamento do movimento de caixa recebido da Matriz ou Unidade'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCaixaEditandoId(null);
                  setFluxoMultiplo(null);
                  setModalNovoAberto(false);
                }}
                className="text-gray-400 hover:text-gray-600 p-1.5 rounded-xl hover:bg-gray-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Stepper de Múltiplos Caixas (1/3, 2/3, 3/3) */}
            {fluxoMultiplo ? (
              <div className="mb-5 p-4 rounded-2xl bg-linear-to-r from-[#EEF2FF] to-[#F5F7FB] border border-[#C7D2FE] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#2952F3] text-white text-xs font-bold uppercase tracking-wider shadow-xs">
                      Caixa {fluxoMultiplo.caixaAtualIndex + 1} de {fluxoMultiplo.totalCaixas}
                    </span>
                    <span className="text-xs font-bold text-gray-800">
                      Entrada {fluxoMultiplo.caixaAtualIndex + 1}/{fluxoMultiplo.totalCaixas}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-[#2952F3]">
                    {fluxoMultiplo.unidadeNome}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {fluxoMultiplo.refDates.map((dt, idx) => {
                    const salvo = idx < fluxoMultiplo.caixaAtualIndex;
                    const ativo = idx === fluxoMultiplo.caixaAtualIndex;
                    return (
                      <div
                        key={`${dt}-${idx}`}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${salvo
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : ativo
                            ? 'bg-[#2952F3] text-white shadow-xs scale-102 ring-2 ring-[#2952F3]/30'
                            : 'bg-white/80 text-gray-400 border border-gray-200'
                          }`}
                      >
                        {salvo ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : null}
                        {ativo ? <Clock className="w-3.5 h-3.5 text-white animate-pulse" /> : null}
                        <span>
                          Caixa {idx + 1}/{fluxoMultiplo.totalCaixas} ({formatDate(dt)})
                          {salvo ? ' ✓' : ativo ? ' (atual)' : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSalvarCaixa} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Unidades</span>
                    {!caixaEditandoId && Boolean(form.origemPendenteId || fluxoMultiplo) ? (
                      <span className="text-[10px] text-amber-700 font-medium normal-case">
                        Bloqueada para este caixa
                      </span>
                    ) : null}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      list="unidades-datalist"
                      value={form.unidadeNome}
                      disabled={!caixaEditandoId && Boolean(form.origemPendenteId || fluxoMultiplo)}
                      onChange={(e) => setForm({ ...form, unidadeNome: e.target.value })}
                      placeholder="Digite ou selecione a unidade..."
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3] disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-not-allowed"
                    />
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  </div>
                  <datalist id="unidades-datalist">
                    {opcoesUnidades.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>

                <div ref={responsavelContainerRef} className="relative">
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Responsável pelo Fechamento</span>
                    {usuariosDaUnidadeSelecionada.length > 0 ? (
                      <span className="text-[11px] text-[#2952F3] font-medium lowercase">
                        {usuariosDaUnidadeSelecionada.length} usuário(s) em {form.unidadeNome}
                      </span>
                    ) : null}
                  </label>

                  <div className="relative">
                    <input
                      type="text"
                      autoComplete="off"
                      value={form.responsavel}
                      onChange={(e) => {
                        setForm({ ...form, responsavel: e.target.value });
                        setDropdownResponsavelAberto(true);
                      }}
                      onFocus={() => setDropdownResponsavelAberto(true)}
                      placeholder="Digite ou selecione o responsável..."
                      className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-[#E5E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                    />
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <button
                      type="button"
                      onClick={() => setDropdownResponsavelAberto(!dropdownResponsavelAberto)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 rounded-md transition cursor-pointer"
                      title="Ver lista de usuários da unidade"
                    >
                      <ChevronDown className={`w-4 h-4 transition-transform ${dropdownResponsavelAberto ? 'rotate-180' : ''}`} />
                    </button>
                  </div>

                  {/* Dropdown Customizado com os Usuários Cadastrados na Unidade */}
                  {dropdownResponsavelAberto && usuariosDaUnidadeSelecionada.length > 0 ? (
                    <div
                      className="absolute z-60 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-2xl bg-white border border-[#E5E8F0] shadow-xl p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-100"
                    >
                      <div className="px-3 py-1.5 text-[11px] font-semibold text-gray-400 uppercase tracking-wider border-b border-[#F0F2F6] flex items-center justify-between">
                        <span>Usuários de {form.unidadeNome}</span>
                        <button
                          type="button"
                          onClick={() => setDropdownResponsavelAberto(false)}
                          className="text-gray-400 hover:text-gray-600 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                      {usuariosDaUnidadeSelecionada
                        .filter((u) => {
                          if (!form.responsavel.trim()) return true;
                          const q = form.responsavel.toLowerCase();
                          return u.nome.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                        })
                        .map((usr) => (
                          <button
                            key={usr.email}
                            type="button"
                            onClick={() => {
                              setForm({ ...form, responsavel: usr.nome });
                              setDropdownResponsavelAberto(false);
                            }}
                            className={`w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl transition cursor-pointer ${form.responsavel === usr.nome
                              ? 'bg-[#EEF2FF] text-[#2952F3]'
                              : 'hover:bg-[#F8FAFC] text-gray-800'
                              }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-7 h-7 rounded-full bg-[#E0E7FF] text-[#2952F3] flex items-center justify-center text-xs font-bold shrink-0">
                                {usr.nome ? usr.nome.charAt(0).toUpperCase() : 'U'}
                              </div>
                              <div className="truncate">
                                <div className="text-sm font-semibold truncate">{usr.nome}</div>
                                <div className="text-xs text-gray-400 truncate">{usr.email}</div>
                              </div>
                            </div>
                            {usr.role ? (
                              <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 shrink-0">
                                {usr.role}
                              </span>
                            ) : null}
                          </button>
                        ))}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Data do Caixa (Referente) *</span>
                    {!caixaEditandoId && Boolean(form.origemPendenteId || fluxoMultiplo) ? (
                      <span className="text-[10px] text-amber-700 font-medium normal-case">
                        Bloqueada para este caixa
                      </span>
                    ) : null}
                  </label>
                  <input
                    type="date"
                    required
                    aria-label="Data do Caixa (Referente)"
                    value={form.dataCaixa}
                    disabled={!caixaEditandoId && Boolean(form.origemPendenteId || fluxoMultiplo)}
                    onChange={(e) => setForm({ ...form, dataCaixa: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3] disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Data de Recebimento na Matriz *</span>
                    {!caixaEditandoId && Boolean(form.origemPendenteId || fluxoMultiplo) ? (
                      <span className="text-[10px] text-amber-700 font-medium normal-case">
                        Bloqueada para este caixa
                      </span>
                    ) : null}
                  </label>
                  <input
                    type="date"
                    required
                    aria-label="Data de Recebimento na Matriz"
                    value={form.dataRecebimento}
                    disabled={!caixaEditandoId && Boolean(form.origemPendenteId || fluxoMultiplo)}
                    onChange={(e) => setForm({ ...form, dataRecebimento: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3] disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Valores Discriminados em Moeda R$ */}
              <div className="rounded-2xl border border-[#E5E8F0] bg-[#F8FAFC] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Detalhamento dos Valores do Caixa (R$)
                  </span>
                  <span className="text-[11px] text-gray-400 font-medium">Valores em Reais</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs text-gray-600 mb-1 font-semibold">
                      Dinheiro em Espécie
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.valorDinheiro}
                        onChange={(e) => setForm({ ...form, valorDinheiro: formatCurrencyMask(e.target.value) })}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-gray-600 mb-1 font-semibold">
                      PIX / Transferência
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.valorPix}
                        onChange={(e) => setForm({ ...form, valorPix: formatCurrencyMask(e.target.value) })}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-gray-600 mb-1 font-semibold">
                      Cartão de Débito
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.valorDebito}
                        onChange={(e) => setForm({ ...form, valorDebito: formatCurrencyMask(e.target.value) })}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-gray-600 mb-1 font-semibold">
                      Cartão de Crédito
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.valorCredito}
                        onChange={(e) => setForm({ ...form, valorCredito: formatCurrencyMask(e.target.value) })}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-gray-600 mb-1 font-semibold flex items-center justify-between">
                      <span>Envio de Dinheiro em Espécie</span>
                      <span className="text-[10px] text-amber-700 font-normal">Enviado à matriz</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.valorEnvioCaixa}
                        onChange={(e) => setForm({ ...form, valorEnvioCaixa: formatCurrencyMask(e.target.value) })}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                    </div>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      Valor informativo enviado à Matriz (o cálculo do caixa deduz apenas as Saídas).
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs text-gray-600 mb-1 font-semibold">
                      Saída
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.valorSaida}
                        onChange={(e) => setForm({ ...form, valorSaida: formatCurrencyMask(e.target.value) })}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-gray-600 mb-1 font-semibold">
                      Outros / Convênios
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.valorOutros}
                        onChange={(e) => setForm({ ...form, valorOutros: formatCurrencyMask(e.target.value) })}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                    </div>
                  </div>
                </div>

                {/* Total Calculado */}
                <div className="pt-3 border-t border-[#E5E8F0] flex items-center justify-between">
                  <span className="text-sm font-bold text-gray-800">Total Geral do Caixa:</span>
                  <span className="text-xl font-extrabold text-emerald-600">
                    {formatMoney(formValorTotal)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    Status da Conferência
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E8F0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                  >
                    <option value="conferido">Conferido / Recebido</option>
                    <option value="pendente">Pendente de Conferência</option>
                    <option value="divergente">Com Divergência</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    Observações
                  </label>
                  <input
                    type="text"
                    value={form.observacoes}
                    onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                    placeholder="Ex: Sem divergências / Lote #102"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#E5E8F0]">
                <div>
                  {fluxoMultiplo ? (
                    <span className="text-xs text-gray-500 font-medium">
                      Caixa <strong className="text-gray-800">{fluxoMultiplo.caixaAtualIndex + 1}</strong> de <strong className="text-gray-800">{fluxoMultiplo.totalCaixas}</strong>
                      {fluxoMultiplo.caixasSalvos.length > 0 ? ` (${fluxoMultiplo.caixasSalvos.length} salvo(s))` : ''}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setCaixaEditandoId(null);
                      setFluxoMultiplo(null);
                      setModalNovoAberto(false);
                    }}
                    className="px-4 py-2.5 rounded-xl border border-[#E5E8F0] text-sm font-medium text-gray-600 hover:bg-gray-50 transition cursor-pointer"
                  >
                    {fluxoMultiplo && fluxoMultiplo.caixaAtualIndex > 0 ? 'Fechar' : 'Cancelar'}
                  </button>
                  <button
                    type="submit"
                    disabled={!form.dataCaixa || salvandoCaixa}
                    className="px-5 py-2.5 rounded-xl bg-[#2952F3] text-white text-sm font-semibold hover:bg-[#1F3C88] shadow-md transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {salvandoCaixa ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Salvando Caixa...</span>
                      </>
                    ) : caixaEditandoId
                      ? 'Salvar Alterações'
                      : fluxoMultiplo && fluxoMultiplo.caixaAtualIndex + 1 < fluxoMultiplo.totalCaixas
                        ? `Salvar Caixa ${fluxoMultiplo.caixaAtualIndex + 1}/${fluxoMultiplo.totalCaixas} e Avançar →`
                        : fluxoMultiplo
                          ? `Concluir Entrada Final (${fluxoMultiplo.totalCaixas}/${fluxoMultiplo.totalCaixas})`
                          : 'Salvar Caixa Diário'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal Detalhes do Caixa */}
      {modalDetalhesAberto ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-[#E5E8F0] animate-in zoom-in-95 duration-150 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-2xl bg-blue-50 text-[#2952F3]">
                  <Building2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{modalDetalhesAberto.unidadeNome}</h3>
                  <p className="text-xs text-gray-500">
                    Caixa referente a {formatDate(modalDetalhesAberto.dataCaixa)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalDetalhesAberto(null)}
                className="text-gray-400 hover:text-gray-600 p-1.5 rounded-xl hover:bg-gray-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5E8F0] p-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Dinheiro em Espécie (Faturado):</span>
                <span className="font-semibold text-gray-900">
                  {formatMoney(modalDetalhesAberto.valorDinheiro)}
                </span>
              </div>
              {(modalDetalhesAberto.valorEnvioCaixa || 0) > 0 ? (
                <div className="flex justify-between text-amber-800 bg-amber-50/70 px-2.5 py-1 rounded-lg">
                  <span className="font-semibold">Envio de Dinheiro (Entra no Total):</span>
                  <span className="font-bold text-amber-900">
                    {formatMoney(modalDetalhesAberto.valorEnvioCaixa || 0)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between text-gray-600">
                <span>PIX / Transferência:</span>
                <span className="font-semibold text-gray-900">
                  {formatMoney(modalDetalhesAberto.valorPix)}
                </span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Cartão de Débito:</span>
                <span className="font-semibold text-gray-900">
                  {formatMoney(modalDetalhesAberto.valorDebito)}
                </span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Cartão de Crédito:</span>
                <span className="font-semibold text-gray-900">
                  {formatMoney(modalDetalhesAberto.valorCredito)}
                </span>
              </div>
              {(modalDetalhesAberto.valorSaida || 0) > 0 ? (
                <div className="flex justify-between text-gray-600">
                  <span>Saída:</span>
                  <span className="font-semibold text-rose-600">
                    -{formatMoney(modalDetalhesAberto.valorSaida || 0)}
                  </span>
                </div>
              ) : null}
              {modalDetalhesAberto.valorOutros > 0 ? (
                <div className="flex justify-between text-gray-600">
                  <span>Outros / Convênios:</span>
                  <span className="font-semibold text-gray-900">
                    {formatMoney(modalDetalhesAberto.valorOutros)}
                  </span>
                </div>
              ) : null}
              <div className="pt-2 border-t border-[#E5E8F0] flex justify-between text-base font-bold">
                <span className="text-gray-800">Total do Caixa:</span>
                <span className="text-emerald-600">{formatMoney(modalDetalhesAberto.valorTotal)}</span>
              </div>
            </div>

            <div className="space-y-1 text-xs text-gray-500">
              <div>
                <span className="font-semibold text-gray-700">Data de Recebimento:</span>{' '}
                {formatDate(modalDetalhesAberto.dataRecebimento)}
              </div>
              <div>
                <span className="font-semibold text-gray-700">Responsável:</span>{' '}
                {modalDetalhesAberto.responsavel || '—'}
              </div>
              {modalDetalhesAberto.observacoes ? (
                <div>
                  <span className="font-semibold text-gray-700">Observações:</span>{' '}
                  {modalDetalhesAberto.observacoes}
                </div>
              ) : null}
            </div>

            <div className="flex justify-end pt-3">
              <button
                type="button"
                onClick={() => setModalDetalhesAberto(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 text-sm font-semibold hover:bg-gray-200 transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal de Bloqueio por Duplicidade de Responsável e Data */}
      {modalDuplicidadeInfo ? (
        <div
          data-testid="modal-duplicidade-responsavel"
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Caixa já cadastrado para este responsável"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-[#E5E8F0] animate-in zoom-in-95 duration-200 text-center space-y-5">
            {/* Ícone de Alerta / Atenção */}
            <div className="relative mx-auto flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 shadow-xs">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-gray-900">
                Caixa já cadastrado
              </h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                O responsável{' '}
                <span className="font-bold text-gray-900">
                  &ldquo;{modalDuplicidadeInfo.responsavel}&rdquo;
                </span>{' '}
                já possui um caixa cadastrado para o dia{' '}
                <span className="font-bold text-gray-900">
                  {formatDate(modalDuplicidadeInfo.dataCaixa)}
                </span>
                .
              </p>
              <div className="pt-2">
                <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3 text-xs text-amber-900 font-medium">
                  Não é permitido cadastrar mais de um caixa para o mesmo responsável na mesma data.
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setModalDuplicidadeInfo(null)}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#2952F3] text-white text-sm font-semibold hover:bg-[#1F3C88] shadow-sm hover:shadow transition cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal de Confirmação para Excluir Caixa Diário */}
      {caixaParaExcluir ? (
        <div
          data-testid="modal-confirmar-exclusao-caixa"
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão de caixa diário"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-[#E5E8F0] animate-in zoom-in-95 duration-200 text-center space-y-5">
            {/* Ícone de Exclusão / Alerta */}
            <div className="relative mx-auto flex items-center justify-center w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 shadow-xs">
              <Trash2 className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-gray-900">
                Excluir Caixa Diário?
              </h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                Tem certeza que deseja excluir permanentemente o registro de caixa da unidade{' '}
                <span className="font-bold text-gray-900">
                  {caixaParaExcluir.unidadeNome}
                </span>{' '}
                referente ao dia{' '}
                <span className="font-bold text-gray-900">
                  {formatDate(caixaParaExcluir.dataCaixa)}
                </span>
                ?
              </p>

              {/* Card com Detalhes do Caixa */}
              <div className="mt-3 p-4 rounded-2xl bg-gray-50 border border-gray-200 text-left text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-gray-500">Unidade:</span>
                  <span className="font-semibold text-gray-800">{caixaParaExcluir.unidadeNome}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Data do Caixa:</span>
                  <span className="font-semibold text-gray-800">{formatDate(caixaParaExcluir.dataCaixa)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Valor Total:</span>
                  <span className="font-bold text-emerald-600">{formatMoney(caixaParaExcluir.valorTotal)}</span>
                </div>
                {caixaParaExcluir.responsavel ? (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Responsável:</span>
                    <span className="font-semibold text-gray-800">{caixaParaExcluir.responsavel}</span>
                  </div>
                ) : null}
              </div>

              <div className="pt-2">
                <div className="rounded-xl bg-rose-50/80 border border-rose-200/80 p-3 text-xs text-rose-800 font-medium text-left">
                  Esta ação removerá este caixa do sistema e do banco de dados permanentemente.
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-col-reverse sm:flex-row gap-3 justify-end sm:justify-center">
              <button
                type="button"
                onClick={() => setCaixaParaExcluir(null)}
                disabled={excluindoCaixa}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-gray-300 text-gray-700 text-sm font-semibold hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarExclusaoCaixa}
                disabled={excluindoCaixa}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 shadow-sm hover:shadow transition cursor-pointer disabled:opacity-50"
              >
                {excluindoCaixa ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    Confirmar Exclusão
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal de Rastreamento de Envio de Caixas das Filiais */}
      <ModalRastreamentoEnvioCaixas
        open={modalRastreamentoAberto}
        onOpenChange={setModalRastreamentoAberto}
        dataReferenciaIso={dataInicioFiltro || new Date().toISOString().split('T')[0]}
        onAbrirConferenciaUnidade={(_unidadeId, _dataIso) => {
          setModalRastreamentoAberto(false);
          setAbaAtiva('conferencia_caixas');
          setSubAbaConferencia('pendentes');
        }}
      />
    </div>
  );
}
