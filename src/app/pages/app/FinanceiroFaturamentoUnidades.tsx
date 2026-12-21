import { useState, useEffect, useMemo, useRef, useCallback, Fragment } from 'react';
import { Link } from 'react-router';
import { CalendarioCompetenciaInput } from '../../components/CalendarioCompetenciaInput';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  DollarSign,
  Landmark,
  Percent,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
  XCircle,
  FileSpreadsheet,
  Cloud,
  CloudUpload,
  Upload,
  Download,
  FileUp,
  Edit3,
  AlertCircle,
  Info,
  CreditCard,
  Wallet,
  Banknote,
  QrCode,
  Save,
  X,
  Trash2,
  Eye,
  EyeOff,
  History,
  SlidersHorizontal,
  CalendarPlus,
  CalendarDays,
  Award,
  Coins,
  ShieldCheck,
  Printer,
  FileText,
  HelpCircle,
  Check,
  Plus,
  User,
  UserPlus,
  UserCheck,
  Briefcase,
  FlaskConical,
  Loader2,
  Pencil,
} from 'lucide-react';
import {
  financeiroExcluirCaixaDiario,
} from '../../utils/financeiroApi';
import {
  listarUnidades,
  UnidadeResumo,
  isMesAtualOuFuturo,
  isUnidadeInativaNoCadastro,
  isUnidadeAtiva,
} from '../../utils/unidadesApi';
import {
  isMesSobNovoModelo,
  obterFaturamentoUnidadesMes,
  salvarFaturamentoUnidadesMes,
  removerFaturamentoUnidadesMes,
  obterConfiguracaoUnidades,
  salvarConfiguracaoUnidades,
  obterMetasConfigUnidades,
  salvarMetasConfigUnidades,
  obterFaturamentoDiarioUnidadesMes,
  salvarFaturamentoDiarioUnidadesMes,
  removerFaturamentoDiarioDia,
  limparFaturamentoDiarioMes,
  ajustarFaturamentoTotalUnidadeMes,
  formatarErroBancoDados,
  assinarSincronizacaoRemotaFaturamento,
  notificarSincronizacaoFaturamento as notificarSincronizacaoFaturamentoGlobal,
  isAmbienteTesteVitest,
  type FaturamentoUnidadeMesItem,
  type FaturamentoMensalEnvelope,
  type UnidadeFaturamentoConfig,
  type UnidadeDivisaoConfig,
  type MapaConfiguracaoUnidades,
  type FaturamentoDiarioUnidadeItem,
  type FaturamentoDiarioEnvelope,
} from '../../services/faturamentoUnidadesService';
import {
  obterRegrasDuplicidadesCaixas,
  salvarRegrasDuplicidadesCaixas,
  type MapaRegrasDuplicidadesCaixa,
  encontrarRegraDuplicidade,
} from '../../services/conciliacaoCaixaFaturamentoService';
import {
  processarPlanilhaFaturamento,
  converterLinhasParaItensFaturamento,
  baixarPlanilhaModeloFaturamento,
  subtrairMeses,
  calcularMediaReferenciaMeta,
  calcularMetaPelaFormula,
  obterNomeCanonicoUnidade,
  normalizarTexto,
  processarPlanilhaFaturamentoDiario,
  converterLinhasParaItensFaturamentoDiario,
  type ResultadoProcessamentoPlanilha,
  type LinhaPlanilhaProcessada,
  type ResultadoProcessamentoPlanilhaDiaria,
  type LinhaPlanilhaDiariaProcessada,
} from '../../utils/planilhaFaturamentoParser';
import {
  obterDadosModeloParaMes,
  converterModeloParaEnvelope,
  sincronizarTodosMesesComPlanilhaModelo,
} from '../../data/faturamentoModeloNFSYSTEM';
import {
  RegraComissaoUnidade,
  MapaRegrasComissao,
  ResultadoCalculoComissao,
  obterChaveComissao,
  obterRegrasComissaoMes,
  salvarRegrasComissaoMes,
  copiarRegrasComissaoMesAnterior,
  calcularComissaoUnidade,
  avaliarComissaoHoje,
  avaliarBonusMeta,
  avaliarBonusFaturamento,
  gerarFormulaExcelSe,
  FAIXAS_BONUS_FATURAMENTO_PADRAO,
  REGRA_COMISSAO_PADRAO,
  FaixaEscalonadaComissao,
  FaixaBonusFaturamento,
  ColaboradorComissaoConfig,
  UnidadeColaboradoresConfig,
  MapaConfiguracaoColaboradoresComissao,
  obterChaveUnidadeColaborador,
  obterConfiguracaoColaboradoresComissao,
  salvarConfiguracaoColaboradoresComissao,
  CategoriaComissaoEspecial,
  ItemComissaoEspecial,
  CATEGORIAS_COMISSAO_ESPECIAL,
  isUnidadeMatriz,
  calcularApuracaoSupervisorVendas,
  ItemApuracaoUnidadeSupervisor,
  ResultadoApuracaoSupervisorVendas,
  sanitizarRegraComissaoEspeciaisParaMes,
  sanitizarMapaRegrasComissaoParaMes,
} from '../../services/comissoesService';
import {
  listarFaturamentosPrefeituras,
  obterVinculosPrefeiturasUnidades,
  obterVinculosPrefeiturasUnidadesRemoto,
  calcularPagamentosPrefeiturasPorUnidadeMes,
  type FaturamentoPrefeituraItem,
  type ResumoPagamentosPrefeituraUnidadeMes,
} from '../../utils/prefeiturasFaturamentoApi';
import {
  obterPlanosSaudeCadastrados,
  obterPlanosSaudeCadastradosRemoto,
  listarFaturamentosPlanosSaude,
  obterVinculosPlanosSaudeUnidades,
  obterVinculosPlanosSaudeUnidadesRemoto,
  calcularPagamentosPlanosSaudePorUnidadeMes,
  type FaturamentoPlanoSaudeItem,
  FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT,
  STORAGE_KEY_PLANOS_SAUDE,
} from '../../utils/planosSaudeFaturamentoApi';
import {
  listarFaturamentosOngs,
  obterVinculosOngsUnidades,
  obterVinculosOngsUnidadesRemoto,
  calcularPagamentosOngsPorUnidadeMes,
  type FaturamentoOngItem,
} from '../../utils/ongsFaturamentoApi';
import { getSession } from '../../utils/session';
import { isMatriz8188, obterUnidadesWorklabMapeamento } from '../../integrations/worklab8188/constants';
import { CentralWorklabModal } from '../../integrations/worklab8188/CentralWorklabModal';

interface ItemComissaoEspecialForm {
  id: string;
  categoria: CategoriaComissaoEspecial;
  nome: string;
  percentual: string;
  base: string;
}

const formatMoney = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

const formatPercent = (val: number) =>
  `${(val * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

const currencyInputFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatCurrencyMask = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number') {
    return isNaN(val) ? '' : currencyInputFormatter.format(val);
  }
  const str = String(val);
  const digits = str.replace(/\D/g, '');
  if (!digits) return '';
  const num = parseInt(digits, 10) / 100;
  return currencyInputFormatter.format(num);
};

const parseCurrencyValue = (val: string | number | undefined | null): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return 0;
  return Number(digits) / 100;
};

const garantirMascaraMoeda = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null || val === '') return '0,00';
  if (typeof val === 'number') {
    return isNaN(val) ? '0,00' : currencyInputFormatter.format(val);
  }
  const s = String(val).trim();
  if (!s || s === '0' || s === '0.0' || s === '0.00') return '0,00';
  if (!s.includes(',')) {
    return formatCurrencyMask(s) || '0,00';
  }
  return s;
};

const mesesNomes = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export interface MetaConfigLocal {
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  ano: number;
  mes: number; // 1 a 12
  metaManual?: number; // Se o usuário quiser fixar meta manual
  pctAumentoManual?: number; // % aumento em relação à média (ex: 0.05 para +5%)
  diasUteisManual?: number; // Dias úteis do mês (ex: 21)
  faturamentoMesAntManual?: number;
  faturamentoAnoAntManual?: number;
  faturamentoMes2Manual?: number;
  faturamentoMes3Manual?: number;
  salvoManualmente?: boolean;
}

export const notificarSincronizacaoFaturamento = (silenciarJanelaAtual: boolean = false) => {
  notificarSincronizacaoFaturamentoGlobal(silenciarJanelaAtual);
};


export default function FinanceiroFaturamentoUnidades() {
  const agora = new Date();
  const [anoSelecionado, setAnoSelecionado] = useState<number>(agora.getFullYear());
  const [mesSelecionado, setMesSelecionado] = useState<number>(agora.getMonth() + 1);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [unidadesList, setUnidadesList] = useState<UnidadeResumo[]>([]);
  const [unidadeFoco, setUnidadeFoco] = useState<string | 'todas'>('todas');
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [modoVisao, setModoVisao] = useState<'esquematico' | 'detalhado' | 'diario' | 'comissoes'>('esquematico');
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);
  const [dropdownUnidadesAberto, setDropdownUnidadesAberto] = useState<boolean>(false);
  const [modalHistoricoReferenciaAberta, setModalHistoricoReferenciaAberta] = useState<boolean>(false);
  const [unidadeFiltroHistorico, setUnidadeFiltroHistorico] = useState<string>('');

  const temFiltroUnidadeAtivo = useMemo(() => {
    return (unidadeFoco !== 'todas' && Boolean(unidadeFoco)) || Boolean(termoBusca.trim());
  }, [unidadeFoco, termoBusca]);

  // Configurações e metas personalizadas salvas no localStorage
  const [metasCustomizadas, setMetasCustomizadas] = useState<Record<string, MetaConfigLocal>>(() => {
    try {
      const salvo = localStorage.getItem('financeiro_faturamento_metas_config');
      return salvo ? JSON.parse(salvo) : {};
    } catch {
      return {};
    }
  });

  // Configurações cadastrais das unidades (faturamento, metas e exibição)
  const [configUnidades, setConfigUnidades] = useState<MapaConfiguracaoUnidades>(() => {
    try {
      const salvo = typeof window !== 'undefined' ? localStorage.getItem('financeiro_configuracao_unidades_faturamento') : null;
      return salvo ? JSON.parse(salvo) : {};
    } catch {
      return {};
    }
  });
  const [modalConfigUnidadesAberta, setModalConfigUnidadesAberta] = useState<boolean>(false);
  const [abaModalConfigUnidades, setAbaModalConfigUnidades] = useState<'geral' | 'supervisor'>('geral');
  const [configUnidadesRascunho, setConfigUnidadesRascunho] = useState<MapaConfiguracaoUnidades>({});
  const [salvandoConfigUnidades, setSalvandoConfigUnidades] = useState<boolean>(false);
  const [termoBuscaConfigUnidades, setTermoBuscaConfigUnidades] = useState<string>('');
  const [filtroTipoConfigUnidades, setFiltroTipoConfigUnidades] = useState<
    'todas' | 'com_meta' | 'sem_meta' | 'sem_faturamento' | 'ocultas'
  >('todas');
  const [mostrarOcultasNaTabela, setMostrarOcultasNaTabela] = useState<boolean>(false);
  const [unidadeConfigExpandida, setUnidadeConfigExpandida] = useState<string | null>(null);
  const [regrasDuplicidadesCaixa, setRegrasDuplicidadesCaixa] = useState<MapaRegrasDuplicidadesCaixa>({});
  const [regrasDuplicidadesCaixaRascunho, setRegrasDuplicidadesCaixaRascunho] = useState<MapaRegrasDuplicidadesCaixa>({});

  // Estados para Exportação em PDF do Quadro Esquemático
  const [modalExportarPdfQuadroAberto, setModalExportarPdfQuadroAberto] = useState<boolean>(false);
  const [modoSelecaoPdfQuadro, setModoSelecaoPdfQuadro] = useState<'todas' | 'selecionadas'>('todas');
  const [unidadesSelecionadasPdf, setUnidadesSelecionadasPdf] = useState<string[]>([]);
  const [termoBuscaModalPdf, setTermoBuscaModalPdf] = useState<string>('');
  const [gerandoPdfQuadro, setGerandoPdfQuadro] = useState<boolean>(false);

  // Estados de Faturamento Mensal Independente dos 4 períodos de referência
  const [faturamentoMensalEnvelope, setFaturamentoMensalEnvelope] = useState<FaturamentoMensalEnvelope | null>(null);
  const [faturamentoMesAnt1Envelope, setFaturamentoMesAnt1Envelope] = useState<FaturamentoMensalEnvelope | null>(null);
  const [faturamentoMesAnt2Envelope, setFaturamentoMesAnt2Envelope] = useState<FaturamentoMensalEnvelope | null>(null);
  const [faturamentoMesAnt3Envelope, setFaturamentoMesAnt3Envelope] = useState<FaturamentoMensalEnvelope | null>(null);
  const [faturamentoAnoAntEnvelope, setFaturamentoAnoAntEnvelope] = useState<FaturamentoMensalEnvelope | null>(null);

  // Estados dos Modais de Importação e Ajuste
  const [modalImportacaoAberta, setModalImportacaoAberta] = useState<boolean>(false);
  const [processandoPlanilha, setProcessandoPlanilha] = useState<boolean>(false);
  const [resultadoPreviaPlanilha, setResultadoPreviaPlanilha] = useState<ResultadoProcessamentoPlanilha | null>(null);
  const [nomeArquivoCarregado, setNomeArquivoCarregado] = useState<string>('');
  const [erroPlanilha, setErroPlanilha] = useState<string | null>(null);
  const [salvandoImportacao, setSalvandoImportacao] = useState<boolean>(false);

  // Estados de Faturamento Diário (Lançamento / Importação Dia a Dia)
  const [faturamentoDiarioEnvelope, setFaturamentoDiarioEnvelope] = useState<FaturamentoDiarioEnvelope | null>(null);
  const [faturamentoDiarioMesAnt1Envelope, setFaturamentoDiarioMesAnt1Envelope] = useState<FaturamentoDiarioEnvelope | null>(null);
  const [faturamentoDiarioMesAnt2Envelope, setFaturamentoDiarioMesAnt2Envelope] = useState<FaturamentoDiarioEnvelope | null>(null);
  const [faturamentoDiarioMesAnt3Envelope, setFaturamentoDiarioMesAnt3Envelope] = useState<FaturamentoDiarioEnvelope | null>(null);
  const [faturamentoDiarioAnoAntEnvelope, setFaturamentoDiarioAnoAntEnvelope] = useState<FaturamentoDiarioEnvelope | null>(null);
  const [modalImportacaoDiariaAberta, setModalImportacaoDiariaAberta] = useState<boolean>(false);
  const [processandoPlanilhaDiaria, setProcessandoPlanilhaDiaria] = useState<boolean>(false);
  const [resultadoPreviaDiaria, setResultadoPreviaDiaria] = useState<ResultadoProcessamentoPlanilhaDiaria | null>(null);
  const [nomeArquivoDiarioCarregado, setNomeArquivoDiarioCarregado] = useState<string>('');
  const [erroPlanilhaDiaria, setErroPlanilhaDiaria] = useState<string | null>(null);
  const [salvandoImportacaoDiaria, setSalvandoImportacaoDiaria] = useState<boolean>(false);

  // Integração Worklab (Exclusivo Matriz 8188)
  const session = useMemo(() => getSession(), []);
  const ehMatriz8188 = useMemo(() => isMatriz8188(session), [session]);
  const [modalWorklab8188Aberta, setModalWorklab8188Aberta] = useState<boolean>(false);
  const [dataReferenciaDiaria, setDataReferenciaDiaria] = useState<string>(() => {
    const d = new Date();
    const a = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${a}-${m}-${dia}`;
  });
  const [modalGerenciarDiasAberto, setModalGerenciarDiasAberto] = useState<boolean>(false);

  const [modalAjusteUnidadeAberta, setModalAjusteUnidadeAberta] = useState<{
    unidadeNome: string;
    divisaoId?: string;
    divisaoNome?: string;
    total: string;
    dinheiro: string;
    pix: string;
    debito: string;
    credito: string;
    outros: string;
    itensDiarios?: FaturamentoDiarioUnidadeItem[];
    temDiario?: boolean;
    totalNum?: number;
    dinheiroNum?: number;
    pixNum?: number;
    debitoNum?: number;
    creditoNum?: number;
    outrosNum?: number;
  } | null>(null);

  // Estado do Modal de Ajustar Faturamento nos Meses Anteriores (Substitui totalmente, não soma)
  const [modalAjusteFaturamentoMesAnterior, setModalAjusteFaturamentoMesAnterior] = useState<{
    unidadeNome: string;
    divisaoId?: string;
    divisaoNome?: string;
    anoAlvo: number;
    mesAlvo: number;
    labelPeriodo: string;
    valorAtual: number;
    novoValor: string;
    salvando: boolean;
  } | null>(null);

  // Estado para Lançamento / Edição Manual de Caixa de Metas Diárias
  const [modalLancamentoManualDiario, setModalLancamentoManualDiario] = useState<{
    unidadeNome: string;
    divisaoId?: string;
    divisaoNome?: string;
    data: string;
    dia: number;
    dinheiro: string;
    pix: string;
    debito: string;
    credito: string;
    outros: string;
    total: string;
  } | null>(null);
  const [salvandoLancamentoManualDiario, setSalvandoLancamentoManualDiario] = useState<boolean>(false);

  // Estados de Regras e Painel de Comissões
  const [regrasComissao, setRegrasComissao] = useState<MapaRegrasComissao>(() => {
    try {
      if (typeof window !== 'undefined') {
        const mesStr = String(agora.getMonth() + 1).padStart(2, '0');
        const salvo = localStorage.getItem(`financeiro_comissoes_unidades_${agora.getFullYear()}_${mesStr}`);
        if (salvo) {
          return sanitizarMapaRegrasComissaoParaMes(
            JSON.parse(salvo),
            agora.getFullYear(),
            agora.getMonth() + 1
          );
        }
      }
    } catch {
      return {};
    }
    return {};
  });
  const regrasComissaoRef = useRef(regrasComissao);
  useEffect(() => {
    regrasComissaoRef.current = regrasComissao;
  }, [regrasComissao]);
  const anoSelecionadoRef = useRef(anoSelecionado);
  const mesSelecionadoRef = useRef(mesSelecionado);
  useEffect(() => {
    anoSelecionadoRef.current = anoSelecionado;
    mesSelecionadoRef.current = mesSelecionado;
  }, [anoSelecionado, mesSelecionado]);
  const periodoRegrasCarregadoRef = useRef(`${agora.getFullYear()}_${agora.getMonth() + 1}`);
  const [configColaboradores, setConfigColaboradores] = useState<MapaConfiguracaoColaboradoresComissao>(() => {
    try {
      const salvo = typeof window !== 'undefined' ? localStorage.getItem('financeiro_comissoes_config_colaboradores') : null;
      return salvo ? JSON.parse(salvo) : {};
    } catch {
      return {};
    }
  });
  const [modalConfigColaboradoresAberta, setModalConfigColaboradoresAberta] = useState<boolean>(false);
  const modalConfigColaboradoresAbertaRef = useRef(false);
  useEffect(() => {
    modalConfigColaboradoresAbertaRef.current = modalConfigColaboradoresAberta;
  }, [modalConfigColaboradoresAberta]);

  const configColaboradoresRef = useRef(configColaboradores);
  useEffect(() => {
    configColaboradoresRef.current = configColaboradores;
  }, [configColaboradores]);

  const [configColaboradoresRascunho, setConfigColaboradoresRascunho] = useState<MapaConfiguracaoColaboradoresComissao>({});
  const [salvandoConfigColaboradores, setSalvandoConfigColaboradores] = useState<boolean>(false);
  const [termoBuscaModalColaboradores, setTermoBuscaModalColaboradores] = useState<string>('');
  const [unidadeColabExpandida, setUnidadeColabExpandida] = useState<string | null>(null);

  const [termoBuscaComissao, setTermoBuscaComissao] = useState<string>('');
  const [filtroComissao, setFiltroComissao] = useState<'todas' | 'bonificadas' | 'porto_seguro' | 'ajuda_custo'>('todas');
  const [modoVisualizacaoComissao, setModoVisualizacaoComissao] = useState<'essencial' | 'detalhada' | 'prevista'>('essencial');
  const [diretrizesComissaoExpandidas, setDiretrizesComissaoExpandidas] = useState<boolean>(false);
  const [modoPagamentosPlanos, setModoPagamentosPlanos] = useState<Record<number, 'juntar' | 'separado'>>({});
  const [modoPagamentosOngs, setModoPagamentosOngs] = useState<Record<number, 'juntar' | 'separado'>>({});
  const [modalComissaoAberta, setModalComissaoAberta] = useState<{
    unidadeNome: string;
    divisaoId?: string;
    divisaoNome?: string;
    colaboradorId?: string;
    nomeColaborador?: string;
    cargoColaborador?: string;
    salarioBase: string;
    meta: number;
    faturamentoAtual: number;
    metaBatida: boolean;
    faturamentoMesAnt: number;
    faturamentoMes2: number;
    faturamentoMes3: number;
    desativarPortoSeguro: boolean;
    portoSeguro: string;
    ajudaCusto: string;
    bonusMetaPercentual: string;
    bonusMetaPercentualNaoBateuMeta: string;
    bonusMetaBaseCalculo?: 'meta' | 'faturamento';
    bonusMetaBaseCalculoNaoBateu?: 'meta' | 'faturamento';
    bonusMetaFaixas: FaixaEscalonadaComissao[];
    bonusMetaFormula: string;
    bonusFaturamentoValor: string;
    bonusFaturamentoThreshold: string;
    usarFaixasBonusFaturamento: boolean;
    comissaoHojePercentual: string;
    comissaoHojeFormula: string;
    comissaoHojeFaixas: FaixaEscalonadaComissao[];
    comissoesEspeciais: ItemComissaoEspecialForm[];
    comissaoPascPercentual: string;
    comissaoPascBase: string;
    comissaoMedicoPercentual: string;
    comissaoMedicoBase: string;
    comissaoPrefeituraPercentual: string;
    comissaoPrefeituraBase: string;
    descontoToxicologicoAtivo: boolean;
    toxicologicoPrecoUnitario: string;
    toxicologicoQuantidade: string;
    supervisorVendasAtivo: boolean;
    supervisorPercentualBateuMeta: string;
    supervisorPercentualNaoBateuMeta: string;
    abaAtiva?: 'salario' | 'comissaoHoje' | 'bonus' | 'portoSeguro' | 'especiais' | 'toxicologico' | 'supervisor';
  } | null>(null);
  const [salvandoComissao, setSalvandoComissao] = useState<boolean>(false);
  const [faturamentosPrefeituras, setFaturamentosPrefeituras] = useState<FaturamentoPrefeituraItem[]>([]);
  const [vinculosPrefeituras, setVinculosPrefeituras] = useState<Record<string, string>>(() =>
    obterVinculosPrefeiturasUnidades()
  );
  const [faturamentosPlanosSaude, setFaturamentosPlanosSaude] = useState<FaturamentoPlanoSaudeItem[]>([]);
  const [vinculosPlanosSaude, setVinculosPlanosSaude] = useState<Record<string, string>>(() =>
    obterVinculosPlanosSaudeUnidades()
  );
  const [faturamentosOngs, setFaturamentosOngs] = useState<FaturamentoOngItem[]>([]);
  const [vinculosOngs, setVinculosOngs] = useState<Record<string, string>>(() =>
    obterVinculosOngsUnidades()
  );
  const [planosSaudeCadastrados, setPlanosSaudeCadastrados] = useState<string[]>(() =>
    obterPlanosSaudeCadastrados()
  );
  const [copiandoRegrasMesAnterior, setCopiandoRegrasMesAnterior] = useState<boolean>(false);
  const copiandoRegrasMesAnteriorRef = useRef(false);
  useEffect(() => {
    copiandoRegrasMesAnteriorRef.current = copiandoRegrasMesAnterior;
  }, [copiandoRegrasMesAnterior]);
  const [popoverFormulaAberta, setPopoverFormulaAberta] = useState<{
    unidadeNome: string;
    divisaoNome?: string;
    nomeColaborador?: string;
    faturamentoAtual: number;
    percentual: number;
    formula: string;
    comissaoHojeValor: number;
    bateuMeta: boolean;
    descontoToxicologicoAtivo?: boolean;
    toxicologicoPrecoUnitario?: number;
    toxicologicoQuantidade?: number;
    toxicologicoValorTotal?: number;
    baseFaturamentoHoje?: number;
  } | null>(null);

  const [feedbackMensagem, setFeedbackMensagem] = useState<{
    tipo: 'sucesso' | 'erro';
    texto: string;
    isBancoDados?: boolean;
    detalheTecnico?: string;
  } | null>(null);

  // Estados de Persistência na Nuvem (Supabase) e Sincronização Automática (Always-On)
  const [salvandoNuvem, setSalvandoNuvem] = useState<boolean>(false);
  const salvandoNuvemRef = useRef<boolean>(false);
  const usuarioAlterouDadosRef = useRef<boolean>(false);

  const marcarAlteracaoUsuario = useCallback(() => {
    usuarioAlterouDadosRef.current = true;
  }, []);
  const [autoSyncAtivo, setAutoSyncAtivo] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined') {
        const salvo = localStorage.getItem('financeiro_faturamento_auto_sync_ativo');
        // Sincronização com o banco de dados Supabase é 100% automática por padrão
        if (salvo === null) {
          localStorage.setItem('financeiro_faturamento_auto_sync_ativo', 'true');
          return true;
        }
        return salvo !== 'false';
      }
      return true;
    } catch {
      return true;
    }
  });
  const [ultimaSincronizacaoNuvem, setUltimaSincronizacaoNuvem] = useState<Date | null>(() => {
    try {
      if (typeof window !== 'undefined') {
        const salvo = localStorage.getItem('financeiro_faturamento_ultima_sync_hora');
        return salvo ? new Date(salvo) : null;
      }
      return null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (feedbackMensagem) {
      // Erros de banco de dados permanecem visíveis por 14 segundos para permitir leitura e ação
      const duracao = feedbackMensagem.isBancoDados ? 14000 : 4500;
      const timer = setTimeout(() => {
        if (isMountedRef.current) setFeedbackMensagem(null);
      }, duracao);
      return () => clearTimeout(timer);
    }
  }, [feedbackMensagem]);

  // Modal para editar meta / dias úteis / % de aumento e referências
  const [modalMetaAberta, setModalMetaAberta] = useState<{
    unidadeNome: string;
    divisaoId?: string;
    divisaoNome?: string;
    metaCalculada: number;
    metaManual: string;
    pctAumento: string;
    diasUteis: string;
    faturamentoMesAnt: string;
    faturamentoAnoAnt: string;
    faturamentoMes2: string;
    faturamentoMes3: string;
    mediaBase: number;
    fatMesAntReal?: number;
    fatAnoAntReal?: number;
    fatMes2Real?: number;
    fatMes3Real?: number;
  } | null>(null);

  const salvarMetaConfig = (
    unidadeNome: string,
    metaManualNum?: number,
    pctAumNum?: number,
    diasUteisNum?: number,
    mesAntNum?: number | null,
    anoAntNum?: number | null,
    mes2Num?: number | null,
    mes3Num?: number | null,
    divisaoId?: string,
    divisaoNome?: string
  ) => {
    const uCanonico = obterNomeCanonicoUnidade(unidadeNome);
    const chave = divisaoId
      ? `${uCanonico}__${divisaoId}_${anoSelecionado}_${mesSelecionado}`
      : `${uCanonico}_${anoSelecionado}_${mesSelecionado}`;
    // Garantir que 'existente' tenha tipagem adequada para evitar erro de propriedade inexistente
    const existente: Partial<MetaConfigLocal> = metasCustomizadas[chave] ?? {};

    const novaConfig: MetaConfigLocal = {
      unidadeNome: uCanonico,
      divisaoId: divisaoId || existente.divisaoId,
      divisaoNome: divisaoNome || existente.divisaoNome,
      ano: anoSelecionado,
      mes: mesSelecionado,
      metaManual: metaManualNum !== undefined ? metaManualNum : existente.metaManual,
      pctAumentoManual: pctAumNum !== undefined ? pctAumNum : existente.pctAumentoManual,
      diasUteisManual: diasUteisNum !== undefined ? diasUteisNum : existente.diasUteisManual,
      faturamentoMesAntManual: mesAntNum === null ? undefined : (mesAntNum !== undefined ? mesAntNum : existente.faturamentoMesAntManual),
      faturamentoAnoAntManual: anoAntNum === null ? undefined : (anoAntNum !== undefined ? anoAntNum : existente.faturamentoAnoAntManual),
      faturamentoMes2Manual: mes2Num === null ? undefined : (mes2Num !== undefined ? mes2Num : existente.faturamentoMes2Manual),
      faturamentoMes3Manual: mes3Num === null ? undefined : (mes3Num !== undefined ? mes3Num : existente.faturamentoMes3Manual),
      salvoManualmente: true,
    };
    const novoMap = { ...metasCustomizadas, [chave]: novaConfig };
    const chaveUnificada = `${uCanonico}_${anoSelecionado}_${mesSelecionado}`;
    if (chave !== chaveUnificada && pctAumNum !== undefined) {
      if (novoMap[chaveUnificada]) {
        novoMap[chaveUnificada] = { ...novoMap[chaveUnificada], pctAumentoManual: pctAumNum, salvoManualmente: true };
      }
    }
    setMetasCustomizadas(novoMap);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(novoMap));
      }
    } catch { }
    void salvarMetasConfigUnidades(novoMap, [chave])
      .then((mapaNuvem) => {
        if (isMountedRef.current && mapaNuvem) {
          setMetasCustomizadas((prev) => ({ ...mapaNuvem, ...prev, [chave]: novaConfig }));
        }
        const agoraSync = new Date();
        setUltimaSincronizacaoNuvem(agoraSync);
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('financeiro_faturamento_ultima_sync_hora', agoraSync.toISOString());
          }
        } catch { }
        notificarSincronizacaoFaturamento(true);
      })
      .catch((err) => {
        console.error('[FaturamentoUnidades] Erro ao sincronizar meta com nuvem:', err);
        if (isMountedRef.current) {
          const motivoTecnico = formatarErroBancoDados(err);
          setFeedbackMensagem({
            tipo: 'erro',
            texto: `⚠️ Banco de Dados na Nuvem (Supabase) indisponível: ${motivoTecnico} A meta foi salva com segurança apenas neste computador (cache local), mas NÃO pôde ser sincronizada com os outros computadores.`,
            isBancoDados: true,
            detalheTecnico: String(err?.message || err),
          });
        }
      });
  };

  /**
   * Persiste explicitamente todos os dados atuais (metas, configurações, fechamento mensal, faturamento diário e comissões)
   * no Supabase para sincronização universal entre todos os computadores.
   * Ao ser executado uma vez com sucesso, ativa o modo de sincronização automática permanente.
   */
  const handleSalvarDadosNuvem = async (isAutomatico: boolean = false) => {
    if (salvandoNuvemRef.current) return;
    salvandoNuvemRef.current = true;
    setSalvandoNuvem(true);
    try {
      // 1. Salva metas customizadas no Supabase
      await salvarMetasConfigUnidades(metasCustomizadas);

      // 2. Salva configurações cadastrais das unidades (faturamento, metas, visibilidade) no Supabase
      await salvarConfiguracaoUnidades(configUnidades);

      // 3. Se houver envelope mensal com itens, persiste no Supabase
      if (faturamentoMensalEnvelope?.itens && faturamentoMensalEnvelope.itens.length > 0) {
        await salvarFaturamentoUnidadesMes(
          anoSelecionado,
          mesSelecionado,
          faturamentoMensalEnvelope.itens,
          faturamentoMensalEnvelope.nomeArquivoOrigem
        );
      }

      // 4. Se houver envelope diário com itens, persiste no Supabase
      if (faturamentoDiarioEnvelope?.itens && faturamentoDiarioEnvelope.itens.length > 0) {
        await salvarFaturamentoDiarioUnidadesMes(
          anoSelecionado,
          mesSelecionado,
          faturamentoDiarioEnvelope.itens,
          faturamentoDiarioEnvelope.nomeArquivoOrigem,
          true
        );
      }

      // 5. Salva regras de comissões do mês no Supabase
      const regrasParaSalvar = regrasComissaoRef.current || regrasComissao;
      if (regrasParaSalvar && Object.keys(regrasParaSalvar).length > 0) {
        await salvarRegrasComissaoMes(anoSelecionado, mesSelecionado, regrasParaSalvar);
      }

      // 6. Salva configuração de colaboradores no Supabase
      const configColabParaSalvar = configColaboradoresRef.current || configColaboradores;
      if (configColabParaSalvar && Object.keys(configColabParaSalvar).length > 0) {
        await salvarConfiguracaoColaboradoresComissao(configColabParaSalvar);
      }

      // Ativa permanentemente o modo automático após salvar com sucesso
      setAutoSyncAtivo(true);
      const agoraSync = new Date();
      setUltimaSincronizacaoNuvem(agoraSync);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('financeiro_faturamento_auto_sync_ativo', 'true');
          localStorage.setItem('financeiro_faturamento_ultima_sync_hora', agoraSync.toISOString());
        }
      } catch { }

      // Notifica outras abas sem eco na janela atual
      notificarSincronizacaoFaturamento(true);

      if (!isAutomatico && isMountedRef.current) {
        setFeedbackMensagem({
          tipo: 'sucesso',
          texto: 'Dados salvos com sucesso no Supabase! Sincronização automática ativa para qualquer alteração.',
        });
      }
    } catch (err: any) {
      console.error('[FaturamentoUnidades] Erro ao salvar dados na nuvem:', err);
      if (!isAutomatico && isMountedRef.current) {
        const motivoTecnico = formatarErroBancoDados(err);
        setFeedbackMensagem({
          tipo: 'erro',
          texto: `⚠️ Falha ao sincronizar com o Banco de Dados (Supabase): ${motivoTecnico} Os dados continuam salvos com segurança neste computador (armazenamento local).`,
          isBancoDados: true,
          detalheTecnico: String(err?.message || err),
        });
      }
    } finally {
      salvandoNuvemRef.current = false;
      if (isMountedRef.current) {
        setSalvandoNuvem(false);
      }
    }
  };

  // Debounce para sincronização automática contínua no Supabase: SOMENTE quando o usuário mexer ou alterar algo
  const primeiroRenderSyncRef = useRef(true);
  useEffect(() => {
    if (primeiroRenderSyncRef.current) {
      primeiroRenderSyncRef.current = false;
      return;
    }
    // Padrão: só sincroniza se o usuário realmente mexeu ou alterou algum dado
    if (!usuarioAlterouDadosRef.current || !autoSyncAtivo) {
      return;
    }
    usuarioAlterouDadosRef.current = false;

    const timer = setTimeout(() => {
      void handleSalvarDadosNuvem(true);
    }, 800);

    return () => clearTimeout(timer);
  }, [
    metasCustomizadas,
    configUnidades,
    faturamentoMensalEnvelope,
    faturamentoDiarioEnvelope,
    regrasComissao,
    configColaboradores,
    autoSyncAtivo,
  ]);

  const temModalEdicaoAbertoRef = useRef(false);
  temModalEdicaoAbertoRef.current = Boolean(
    modalConfigColaboradoresAberta ||
    modalComissaoAberta ||
    modalConfigUnidadesAberta ||
    modalMetaAberta ||
    modalLancamentoManualDiario ||
    modalAjusteFaturamentoMesAnterior ||
    modalImportacaoAberta ||
    modalImportacaoDiariaAberta
  );

  const requisicaoAtualRef = useRef(0);

  const carregarDados = async (silencioso = false) => {
    // Leituras e recarregamentos não devem ser interpretados como edição do usuário
    usuarioAlterouDadosRef.current = false;

    // Se qualquer modal de edição estiver aberto, não roda recarregamento silencioso em background para não atrapalhar a digitação
    if (silencioso && (modalConfigColaboradoresAbertaRef.current || temModalEdicaoAbertoRef.current)) {
      return;
    }
    const idReq = ++requisicaoAtualRef.current;
    const anoCarregar = anoSelecionado;
    const mesCarregar = mesSelecionado;
    const chavePeriodoCarregar = `${anoCarregar}_${mesCarregar}`;
    if (periodoRegrasCarregadoRef.current !== chavePeriodoCarregar && !copiandoRegrasMesAnteriorRef.current) {
      periodoRegrasCarregadoRef.current = chavePeriodoCarregar;
      let cacheMesAlvo: MapaRegrasComissao = {};
      try {
        if (typeof window !== 'undefined') {
          const mesStr = String(mesCarregar).padStart(2, '0');
          const salvoLocal = localStorage.getItem(`financeiro_comissoes_unidades_${anoCarregar}_${mesStr}`);
          if (salvoLocal) {
            cacheMesAlvo = sanitizarMapaRegrasComissaoParaMes(
              JSON.parse(salvoLocal),
              anoCarregar,
              mesCarregar
            );
          }
        }
      } catch {
        cacheMesAlvo = {};
      }
      regrasComissaoRef.current = cacheMesAlvo;
      setRegrasComissao(cacheMesAlvo);
    }
    if (!silencioso) {
      setCarregando(true);
    }
    try {
      const p1 = subtrairMeses(anoCarregar, mesCarregar, 1);
      const p2 = subtrairMeses(anoCarregar, mesCarregar, 2);
      const p3 = subtrairMeses(anoCarregar, mesCarregar, 3);
      const anoAntNum = anoCarregar - 1;
      const mesAnoAntNum = mesCarregar;

      // Carrega unidades e os envelopes mensais independentes dos 4 períodos + lançamentos diários e metas
      const [
        resUnidades,
        rawEnvelopeAtual,
        rawEnvMesAnt1,
        rawEnvMesAnt2,
        rawEnvMesAnt3,
        rawEnvAnoAnt,
        cfgUnidades,
        rawEnvDiario,
        cfgComissoes,
        cfgColabs,
        ftsPrefeituras,
        vincsPrefeituras,
        ftsPlanosSaude,
        vincsPlanosSaude,
        ftsOngs,
        vincsOngs,
        planosSaudeRemotos,
        cfgMetasRemotas,
        rawEnvDiarioMesAnt1,
        rawEnvDiarioMesAnt2,
        rawEnvDiarioMesAnt3,
        rawEnvDiarioAnoAnt,
      ] = await Promise.all([
        listarUnidades().catch(() => []),
        obterFaturamentoUnidadesMes(anoCarregar, mesCarregar).catch(() => null),
        obterFaturamentoUnidadesMes(p1.ano, p1.mes).catch(() => null),
        obterFaturamentoUnidadesMes(p2.ano, p2.mes).catch(() => null),
        obterFaturamentoUnidadesMes(p3.ano, p3.mes).catch(() => null),
        obterFaturamentoUnidadesMes(anoAntNum, mesAnoAntNum).catch(() => null),
        obterConfiguracaoUnidades().catch(() => ({} as MapaConfiguracaoUnidades)),
        obterFaturamentoDiarioUnidadesMes(anoCarregar, mesCarregar).catch(() => null),
        obterRegrasComissaoMes(anoCarregar, mesCarregar).catch(() => ({})),
        obterConfiguracaoColaboradoresComissao().catch(() => ({} as MapaConfiguracaoColaboradoresComissao)),
        listarFaturamentosPrefeituras().catch(() => []),
        obterVinculosPrefeiturasUnidadesRemoto().catch(() => ({})),
        listarFaturamentosPlanosSaude().catch(() => []),
        obterVinculosPlanosSaudeUnidadesRemoto().catch(() => ({})),
        listarFaturamentosOngs().catch(() => []),
        obterVinculosOngsUnidadesRemoto().catch(() => ({})),
        obterPlanosSaudeCadastradosRemoto().catch(() => obterPlanosSaudeCadastrados()),
        obterMetasConfigUnidades().catch(() => ({} as Record<string, any>)),
        obterFaturamentoDiarioUnidadesMes(p1.ano, p1.mes).catch(() => null),
        obterFaturamentoDiarioUnidadesMes(p2.ano, p2.mes).catch(() => null),
        obterFaturamentoDiarioUnidadesMes(p3.ano, p3.mes).catch(() => null),
        obterFaturamentoDiarioUnidadesMes(anoAntNum, mesAnoAntNum).catch(() => null),
      ]);

      // Fallback inteligente para dados da Planilha Modelo Oficial NFSYSTEM caso não haja envelope cadastrado
      const modAtual = obterDadosModeloParaMes(anoCarregar, mesCarregar);
      const envelopeAtual = rawEnvelopeAtual || (modAtual ? converterModeloParaEnvelope(modAtual) : null);

      const modM1 = obterDadosModeloParaMes(p1.ano, p1.mes);
      const envMesAnt1 = rawEnvMesAnt1 || (modM1 ? converterModeloParaEnvelope(modM1) : null);

      const modM2 = obterDadosModeloParaMes(p2.ano, p2.mes);
      const envMesAnt2 = rawEnvMesAnt2 || (modM2 ? converterModeloParaEnvelope(modM2) : null);

      const modM3 = obterDadosModeloParaMes(p3.ano, p3.mes);
      const envMesAnt3 = rawEnvMesAnt3 || (modM3 ? converterModeloParaEnvelope(modM3) : null);

      const modAnoAnt = obterDadosModeloParaMes(anoAntNum, mesAnoAntNum);
      const envAnoAnt = rawEnvAnoAnt || (modAnoAnt ? converterModeloParaEnvelope(modAnoAnt) : null);

      if (!isMountedRef.current || idReq !== requisicaoAtualRef.current) return;
      setUnidadesList(resUnidades || []);
      setConfigUnidades(cfgUnidades || {});
      if (!copiandoRegrasMesAnteriorRef.current) {
        const comissoesCarregadas = cfgComissoes && typeof cfgComissoes === 'object' ? cfgComissoes : {};
        regrasComissaoRef.current = comissoesCarregadas;
        setRegrasComissao(comissoesCarregadas);
      }
      if (cfgColabs && !modalConfigColaboradoresAbertaRef.current) {
        configColaboradoresRef.current = cfgColabs;
        setConfigColaboradores(cfgColabs);
      }
      if (ftsPrefeituras) {
        setFaturamentosPrefeituras(ftsPrefeituras);
      }
      if (vincsPrefeituras && Object.keys(vincsPrefeituras).length > 0) {
        setVinculosPrefeituras(vincsPrefeituras);
      }
      if (ftsPlanosSaude) {
        setFaturamentosPlanosSaude(ftsPlanosSaude);
      }
      if (vincsPlanosSaude && Object.keys(vincsPlanosSaude).length > 0) {
        setVinculosPlanosSaude(vincsPlanosSaude);
      }
      if (ftsOngs) {
        setFaturamentosOngs(ftsOngs);
      }
      if (vincsOngs && Object.keys(vincsOngs).length > 0) {
        setVinculosOngs(vincsOngs);
      }
      if (Array.isArray(planosSaudeRemotos)) {
        setPlanosSaudeCadastrados(planosSaudeRemotos);
      }
      if (cfgMetasRemotas && typeof cfgMetasRemotas === 'object' && Object.keys(cfgMetasRemotas).length > 0) {
        setMetasCustomizadas(cfgMetasRemotas);
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(cfgMetasRemotas));
          }
        } catch { }
      }
      setFaturamentoMensalEnvelope(envelopeAtual);
      setFaturamentoMesAnt1Envelope(envMesAnt1);
      setFaturamentoMesAnt2Envelope(envMesAnt2);
      setFaturamentoMesAnt3Envelope(envMesAnt3);
      setFaturamentoAnoAntEnvelope(envAnoAnt);
      setFaturamentoDiarioEnvelope(rawEnvDiario);
      setFaturamentoDiarioMesAnt1Envelope(rawEnvDiarioMesAnt1);
      setFaturamentoDiarioMesAnt2Envelope(rawEnvDiarioMesAnt2);
      setFaturamentoDiarioMesAnt3Envelope(rawEnvDiarioMesAnt3);
      setFaturamentoDiarioAnoAntEnvelope(rawEnvDiarioAnoAnt);
    } catch (err) {
      if (typeof window !== 'undefined' && isMountedRef.current) {
        console.error('Erro ao carregar dados de faturamento:', err);
      }
    } finally {
      if (typeof window !== 'undefined' && isMountedRef.current && idReq === requisicaoAtualRef.current) {
        try {
          setCarregando(false);
        } catch {
          // Teardown de ambiente de teste
        }
      }
    }
  };

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Expurgar caixas diários órfãos gerados por importações anteriores de faturamento diário
  useEffect(() => {
    const expurgarCaixasLegadosImportacao = async () => {
      try {
        const raw =
          localStorage.getItem('financeiro_caixas_diarios') ||
          localStorage.getItem('caixas_diarios_financeiro_cache');
        if (!raw) return;
        const caixas = JSON.parse(raw);
        if (!Array.isArray(caixas)) return;
        const criadosPorImportacao = caixas.filter(
          (c: any) =>
            c.responsavel === 'Importação Diária' ||
            (typeof c.id === 'string' &&
              c.id.startsWith('cx-diario-') &&
              c.observacoes?.includes('Importado via planilha diária:'))
        );
        for (const c of criadosPorImportacao) {
          await financeiroExcluirCaixaDiario(c.id, c.unidadeNome, c.dataCaixa);
        }
      } catch { }
    };
    void expurgarCaixasLegadosImportacao();
  }, []);

  useEffect(() => {
    carregarDados();
  }, [anoSelecionado, mesSelecionado]);

  // Mantém a data de referência padrão da importação diária sempre no mês selecionado
  useEffect(() => {
    setDataReferenciaDiaria((prev) => {
      const mesStr = String(mesSelecionado).padStart(2, '0');
      const prefixoEsperado = `${anoSelecionado}-${mesStr}`;
      if (prev && prev.startsWith(prefixoEsperado)) {
        return prev;
      }
      return `${anoSelecionado}-${mesStr}-01`;
    });
  }, [anoSelecionado, mesSelecionado]);

  // Sincronização em tempo real multi-dispositivo (BroadcastChannel, foco da janela, storage, visibilitychange e polling ativo no Supabase)
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        channel = new BroadcastChannel('faturamento_unidades_sync');
        channel.onmessage = () => {
          if (isMountedRef.current && !modalConfigColaboradoresAbertaRef.current) {
            void carregarDados(true);
          }
        };
      } catch {
        channel = null;
      }
    }

    let debounceSyncTimer: ReturnType<typeof setTimeout> | null = null;
    const recarregarStatus = () => {
      if (
        isMountedRef.current &&
        !modalConfigColaboradoresAbertaRef.current &&
        !temModalEdicaoAbertoRef.current &&
        !salvandoNuvemRef.current
      ) {
        void carregarDados(true);
      }
    };

    const agendarRecarregamentoRemoto = () => {
      if (debounceSyncTimer) clearTimeout(debounceSyncTimer);
      debounceSyncTimer = setTimeout(() => {
        recarregarStatus();
      }, 300);
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        agendarRecarregamentoRemoto();
      }
    };

    window.addEventListener('unidades_status_updated', recarregarStatus);
    window.addEventListener('faturamento_remoto_atualizado', recarregarStatus);
    window.addEventListener('focus', agendarRecarregamentoRemoto);
    window.addEventListener('online', agendarRecarregamentoRemoto);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const cancelarRealtimeRemoto = assinarSincronizacaoRemotaFaturamento(agendarRecarregamentoRemoto);
    const intervaloPollingNuvem = !isAmbienteTesteVitest()
      ? setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          recarregarStatus();
        }
      }, 15000)
      : null;

    let channelPlanosSaude: BroadcastChannel | null = null;
    const sincronizarPlanosSaude = () => {
      if (!isMountedRef.current) return;
      setPlanosSaudeCadastrados(obterPlanosSaudeCadastrados());
      void obterPlanosSaudeCadastradosRemoto()
        .then((lista) => {
          if (isMountedRef.current && Array.isArray(lista)) {
            setPlanosSaudeCadastrados(lista);
          }
        })
        .catch(() => { });
    };

    const handleStoragePlanosSaude = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY_PLANOS_SAUDE) {
        sincronizarPlanosSaude();
      }
    };

    window.addEventListener(FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT, sincronizarPlanosSaude);
    window.addEventListener('storage', handleStoragePlanosSaude);

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        channelPlanosSaude = new BroadcastChannel('faturamento_planos_saude_channel');
        channelPlanosSaude.onmessage = () => {
          sincronizarPlanosSaude();
        };
      } catch {
        channelPlanosSaude = null;
      }
    }

    return () => {
      if (debounceSyncTimer) clearTimeout(debounceSyncTimer);
      if (intervaloPollingNuvem) clearInterval(intervaloPollingNuvem);
      cancelarRealtimeRemoto();
      window.removeEventListener('unidades_status_updated', recarregarStatus);
      window.removeEventListener('faturamento_remoto_atualizado', recarregarStatus);
      window.removeEventListener('focus', agendarRecarregamentoRemoto);
      window.removeEventListener('online', agendarRecarregamentoRemoto);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener(FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT, sincronizarPlanosSaude);
      window.removeEventListener('storage', handleStoragePlanosSaude);
      if (channel) {
        try {
          channel.close();
        } catch { }
      }
      if (channelPlanosSaude) {
        try {
          channelPlanosSaude.close();
        } catch { }
      }
    };
  }, [anoSelecionado, mesSelecionado]);

  // Lista consolidada de nomes de unidades presentes no sistema e na planilha modelo (sem duplicidades)
  const nomesUnidades = useMemo(() => {
    const mapaUnidades = new Map<string, string>();

    const registrarNome = (rawNome?: string | null) => {
      if (!rawNome) return;
      const canonico = obterNomeCanonicoUnidade(rawNome);
      if (!canonico) return;
      const chave = normalizarTexto(canonico);
      if (!chave) return;

      if (!mapaUnidades.has(chave)) {
        mapaUnidades.set(chave, canonico);
      }
    };

    // Garante presença da Matriz
    registrarNome('Matriz');

    unidadesList.forEach((u) => {
      if (u.nome) registrarNome(u.nome);
    });
    Object.values(configUnidades || {}).forEach((cfg) => {
      if (cfg?.unidadeNome) registrarNome(cfg.unidadeNome);
    });
    faturamentoDiarioEnvelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoDiarioMesAnt1Envelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoMensalEnvelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoMesAnt1Envelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoMesAnt2Envelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoMesAnt3Envelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoAnoAntEnvelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    const modAtual = obterDadosModeloParaMes(anoSelecionado, mesSelecionado);
    modAtual?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });

    let lista = Array.from(mapaUnidades.values());

    // Se estiver no mês atual ou meses seguintes, unidades marcadas como inativas
    // no cadastro geral (/app/configuracoes/unidades) NÃO devem aparecer.
    // Em meses anteriores, o histórico financeiro é preservado e elas podem aparecer.
    if (isMesAtualOuFuturo(anoSelecionado, mesSelecionado)) {
      lista = lista.filter((nome) => !isUnidadeInativaNoCadastro(nome, unidadesList));
    }

    return lista.sort((a, b) => a.localeCompare(b));
  }, [
    unidadesList,
    configUnidades,
    faturamentoDiarioEnvelope,
    faturamentoDiarioMesAnt1Envelope,
    faturamentoMensalEnvelope,
    faturamentoMesAnt1Envelope,
    faturamentoMesAnt2Envelope,
    faturamentoMesAnt3Envelope,
    faturamentoAnoAntEnvelope,
    anoSelecionado,
    mesSelecionado,
  ]);

  // Lista de unidades mapeadas na Central Worklab (exclusivo Matriz 8188)
  // Se qualquer unidade tiver 'temFaturamento' ativo em configUnidades, ela é adicionada dinamicamente
  const unidadesWorklabMapeadas = useMemo(() => {
    return obterUnidadesWorklabMapeamento(configUnidades, nomesUnidades);
  }, [configUnidades, nomesUnidades]);

  // Caso uma unidade inativa estivesse em foco e agora foi ocultada, reseta o foco para 'todas'
  useEffect(() => {
    if (unidadeFoco !== 'todas' && !nomesUnidades.includes(unidadeFoco)) {
      setUnidadeFoco('todas');
      setTermoBusca('');
    }
  }, [nomesUnidades, unidadeFoco]);

  // Cálculos dinâmicos e esquemáticos por unidade no mês selecionado
  const dadosFaturamento = useMemo(() => {
    const mesStr = String(mesSelecionado).padStart(2, '0');
    const anoStr = String(anoSelecionado);
    const prefixoMesAtual = `${anoStr}-${mesStr}`;

    const p1 = subtrairMeses(anoSelecionado, mesSelecionado, 1);
    const p2 = subtrairMeses(anoSelecionado, mesSelecionado, 2);
    const p3 = subtrairMeses(anoSelecionado, mesSelecionado, 3);
    const anoAntNum = anoSelecionado - 1;
    const mesAnoAntNum = mesSelecionado;

    const prefixoMesAnt1 = `${p1.ano}-${String(p1.mes).padStart(2, '0')}`;
    const prefixoMesAnt2 = `${p2.ano}-${String(p2.mes).padStart(2, '0')}`;
    const prefixoMesAnt3 = `${p3.ano}-${String(p3.mes).padStart(2, '0')}`;
    const prefixoAnoAnt = `${anoAntNum}-${String(mesAnoAntNum).padStart(2, '0')}`;

    // Dias do mês atual
    const ultimoDiaMes = new Date(anoSelecionado, mesSelecionado, 0).getDate();
    const diasMesAtual: string[] = [];
    for (let d = 1; d <= ultimoDiaMes; d++) {
      diasMesAtual.push(`${anoStr}-${mesStr}-${String(d).padStart(2, '0')}`);
    }

    // Calcula dias úteis padrão do mês (segunda a sábado ou dias com caixa)
    let diasUteisPadrao = 0;
    for (let d = 1; d <= ultimoDiaMes; d++) {
      const dataObj = new Date(anoSelecionado, mesSelecionado - 1, d);
      const diaSemana = dataObj.getDay(); // 0 = Domingo
      if (diaSemana !== 0) {
        diasUteisPadrao++;
      }
    }

    const isNovoModeloMesAtual = isMesSobNovoModelo(anoSelecionado, mesSelecionado);
    const isNovoModeloMesAnt1 = isMesSobNovoModelo(p1.ano, p1.mes);
    const isNovoModeloMesAnt2 = isMesSobNovoModelo(p2.ano, p2.mes);
    const isNovoModeloMesAnt3 = isMesSobNovoModelo(p3.ano, p3.mes);
    const isNovoModeloAnoAnt = isMesSobNovoModelo(anoAntNum, mesAnoAntNum);

    const normalizarChave = (s: string) => normalizarTexto(obterNomeCanonicoUnidade(s));

    interface EnvelopeProcessado {
      mapaConsolidado: Map<string, FaturamentoUnidadeMesItem>;
      mapaPorDivisao: Map<string, FaturamentoUnidadeMesItem>;
      listaPorUnidade: Map<string, FaturamentoUnidadeMesItem[]>;
    }

    const criarMapaEnvelope = (envelope: FaturamentoMensalEnvelope | null): EnvelopeProcessado => {
      const mapaConsolidado = new Map<string, FaturamentoUnidadeMesItem>();
      const mapaPorDivisao = new Map<string, FaturamentoUnidadeMesItem>();
      const listaPorUnidade = new Map<string, FaturamentoUnidadeMesItem[]>();
      const divisoesRegistradas = new Set<string>();

      envelope?.itens.forEach((it) => {
        const nomeCanonico = obterNomeCanonicoUnidade(it.unidadeNome);
        const chave = normalizarTexto(nomeCanonico);
        const divId = it.divisaoId || '';
        const chaveDiv = `${chave}__${divId}`;

        const itemClonado = {
          ...it,
          unidadeNome: nomeCanonico,
        };

        mapaPorDivisao.set(chaveDiv, itemClonado);

        if (!listaPorUnidade.has(chave)) {
          listaPorUnidade.set(chave, []);
        }
        const lista = listaPorUnidade.get(chave)!;
        const idxNaLista = lista.findIndex((x) => (x.divisaoId || '') === divId);
        if (idxNaLista >= 0) {
          lista[idxNaLista] = itemClonado;
        } else {
          lista.push(itemClonado);
        }

        // Se essa divisão/unidade já foi processada, evita somar duplicado no consolidado
        if (divisoesRegistradas.has(chaveDiv)) {
          const existente = mapaConsolidado.get(chave);
          if (existente && !divId) {
            // Unidade sem divisões: o item mais recente substitui
            mapaConsolidado.set(chave, {
              ...itemClonado,
              divisaoId: undefined,
              divisaoNome: undefined,
              divisaoIndex: undefined,
            });
          }
          return;
        }
        divisoesRegistradas.add(chaveDiv);

        const existente = mapaConsolidado.get(chave);
        if (existente) {
          existente.valorTotal = Math.round((existente.valorTotal + (it.valorTotal || 0)) * 100) / 100;
          existente.valorDinheiro = Math.round(((existente.valorDinheiro || 0) + (it.valorDinheiro || 0)) * 100) / 100;
          existente.valorPix = Math.round(((existente.valorPix || 0) + (it.valorPix || 0)) * 100) / 100;
          existente.valorDebito = Math.round(((existente.valorDebito || 0) + (it.valorDebito || 0)) * 100) / 100;
          existente.valorCredito = Math.round(((existente.valorCredito || 0) + (it.valorCredito || 0)) * 100) / 100;
          existente.valorOutros = Math.round(((existente.valorOutros || 0) + (it.valorOutros || 0)) * 100) / 100;
          existente.faturamentoMesAnt = Math.round(((existente.faturamentoMesAnt || 0) + (it.faturamentoMesAnt || 0)) * 100) / 100;
          existente.faturamentoAnoAnt = Math.round(((existente.faturamentoAnoAnt || 0) + (it.faturamentoAnoAnt || 0)) * 100) / 100;
          existente.faturamentoMes2 = Math.round(((existente.faturamentoMes2 || 0) + (it.faturamentoMes2 || 0)) * 100) / 100;
          existente.faturamentoMes3 = Math.round(((existente.faturamentoMes3 || 0) + (it.faturamentoMes3 || 0)) * 100) / 100;
          existente.metaPlanilha = Math.round(((existente.metaPlanilha || 0) + (it.metaPlanilha || 0)) * 100) / 100;
          if (!existente.pctAumentoMeta && it.pctAumentoMeta) existente.pctAumentoMeta = it.pctAumentoMeta;
          existente.divisaoId = undefined;
          existente.divisaoNome = undefined;
          existente.divisaoIndex = undefined;
        } else {
          mapaConsolidado.set(chave, {
            ...itemClonado,
            divisaoId: undefined,
            divisaoNome: undefined,
            divisaoIndex: undefined,
          });
        }
      });

      return { mapaConsolidado, mapaPorDivisao, listaPorUnidade };
    };

    const mapaNovoModeloAtual = criarMapaEnvelope(faturamentoMensalEnvelope);
    const mapaNovoModeloMesAnt1 = criarMapaEnvelope(faturamentoMesAnt1Envelope);
    const mapaNovoModeloMesAnt2 = criarMapaEnvelope(faturamentoMesAnt2Envelope);
    const mapaNovoModeloMesAnt3 = criarMapaEnvelope(faturamentoMesAnt3Envelope);
    const mapaNovoModeloAnoAnt = criarMapaEnvelope(faturamentoAnoAntEnvelope);

    const extrairFaturamentoUnidade = (
      unidade: string,
      isNovo: boolean,
      envProcessado: EnvelopeProcessado,
      prefixoCaixa: string,
      divisaoId?: string,
      envDiario?: FaturamentoDiarioEnvelope | null,
      isDivisaoPrincipal: boolean = true
    ): number => {
      const uCanonico = obterNomeCanonicoUnidade(unidade);
      const normU = normalizarTexto(uCanonico);

      // 1. Prioridade Soberana: Se há lançamentos em Metas Diárias no mês anterior para esta unidade/divisão
      if (envDiario && Array.isArray(envDiario.itens) && envDiario.itens.length > 0) {
        const itensDiariosBrutos = envDiario.itens.filter((it) => {
          if (prefixoCaixa && it.data && !it.data.startsWith(prefixoCaixa)) return false;
          const normIt = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
          if (normIt !== normU && !normIt.includes(normU) && !normU.includes(normIt)) return false;
          if (divisaoId) {
            return (
              it.divisaoId === divisaoId ||
              (!it.divisaoId && (isDivisaoPrincipal || divisaoId === 'div_1' || divisaoId.toLowerCase().includes('geral')))
            );
          }
          return true;
        });

        // Se houver mais de um caixa do mesmo dia, o mais novo substitui o mais antigo (toma o lugar, NÃO soma)
        const mapaItensPassadosPorDia = new Map<string, FaturamentoDiarioUnidadeItem>();
        itensDiariosBrutos.forEach((it) => {
          const dtIso = it.data || `${it.ano}-${String(it.mes).padStart(2, '0')}-${String(it.dia || 1).padStart(2, '0')}`;
          mapaItensPassadosPorDia.set(dtIso, it);
        });
        const itensDiarios = Array.from(mapaItensPassadosPorDia.values());

        const totalDiario = Math.round(itensDiarios.reduce((acc, it) => acc + (it.valorTotal || 0), 0) * 100) / 100;
        if (totalDiario > 0) {
          return totalDiario;
        }
      }

      // 2. Se há envelope mensal ou planilha modelo para este mês anterior
      if (divisaoId) {
        const itemDiv = envProcessado.mapaPorDivisao.get(`${normU}__${divisaoId}`);
        if (itemDiv && itemDiv.valorTotal > 0) return itemDiv.valorTotal;
      }
      let itemNovo = envProcessado.mapaConsolidado.get(normU);
      if (!itemNovo) {
        for (const [k, v] of envProcessado.mapaConsolidado.entries()) {
          if (k === normU || k.includes(normU) || normU.includes(k)) {
            itemNovo = v;
            break;
          }
        }
      }
      if (itemNovo && itemNovo.valorTotal > 0) return itemNovo.valorTotal;

      return 0;
    };

    // Processamento por unidade com suporte a divisões de metas
    const unidadesStats = nomesUnidades.flatMap((unidade) => {
      const uCanonico = obterNomeCanonicoUnidade(unidade);
      const normU = normalizarTexto(uCanonico);
      const isCadastradaInativa = isUnidadeInativaNoCadastro(unidade, unidadesList);

      // Configuração cadastral da unidade (faturamento, metas e exibição)
      const cfgUnidade: UnidadeFaturamentoConfig = configUnidades[normU] || {
        unidadeNome: uCanonico,
        temFaturamento: true,
        temMeta: true,
        visivelNoFaturamento: true,
      };

      const temFaturamentoUnidade = cfgUnidade.temFaturamento !== false;
      const temMetaUnidade = cfgUnidade.temMeta !== false;
      const visivelNoFaturamento = cfgUnidade.visivelNoFaturamento !== false;
      const participaSupervisorVendas =
        cfgUnidade.participaSupervisorVendas !== undefined
          ? cfgUnidade.participaSupervisorVendas
          : !isUnidadeMatriz(uCanonico) && temMetaUnidade;

      // Verifica se a unidade possui divisões configuradas manualmente ou detectadas da planilha
      const itensDoEnvelopeAtual = mapaNovoModeloAtual.listaPorUnidade.get(normU) || [];

      interface DefDivisao {
        divisaoId: string;
        divisaoNome: string;
        divisaoIndex: number;
        temMeta: boolean;
        temFaturamento: boolean;
        participaSupervisorVendas: boolean;
      }

      let divisoes: DefDivisao[] = [];

      const foiConfiguradaExplicitamenteSemDivisao =
        cfgUnidade.qtdDivisoes === 1 ||
        (cfgUnidade.qtdDivisoes !== undefined && cfgUnidade.qtdDivisoes <= 1);

      if (
        !foiConfiguradaExplicitamenteSemDivisao &&
        cfgUnidade.qtdDivisoes &&
        cfgUnidade.qtdDivisoes > 1 &&
        cfgUnidade.divisoes &&
        cfgUnidade.divisoes.length > 0
      ) {
        divisoes = cfgUnidade.divisoes.map((d, idx) => {
          const temMetaDiv = d.temMeta !== false && temMetaUnidade;
          const participaDiv =
            d.participaSupervisorVendas !== undefined
              ? d.participaSupervisorVendas
              : cfgUnidade.participaSupervisorVendas !== undefined
                ? cfgUnidade.participaSupervisorVendas
                : !isUnidadeMatriz(uCanonico) && temMetaDiv;
          return {
            divisaoId: d.id || `div_${idx + 1}`,
            divisaoNome: d.nome || (idx === 0 ? 'Geral' : `Atendente ${idx}`),
            divisaoIndex: idx,
            temMeta: temMetaDiv,
            temFaturamento: d.temFaturamento !== false && temFaturamentoUnidade,
            participaSupervisorVendas: participaDiv,
          };
        });
      } else if (!foiConfiguradaExplicitamenteSemDivisao && itensDoEnvelopeAtual.length > 1) {
        divisoes = itensDoEnvelopeAtual.map((it, idx) => ({
          divisaoId: it.divisaoId || `div_${idx + 1}`,
          divisaoNome: it.divisaoNome || (idx === 0 ? 'Geral' : `Atendente ${idx}`),
          divisaoIndex: it.divisaoIndex !== undefined ? it.divisaoIndex : idx,
          temMeta: temMetaUnidade,
          temFaturamento: temFaturamentoUnidade,
          participaSupervisorVendas,
        }));
      } else {
        divisoes = [
          {
            divisaoId: '',
            divisaoNome: '',
            divisaoIndex: 0,
            temMeta: temMetaUnidade,
            temFaturamento: temFaturamentoUnidade,
            participaSupervisorVendas,
          },
        ];
      }

      return divisoes.map((div, idx) => {
        const isDivisao = divisoes.length > 1;
        const identificadorUnico = isDivisao ? `${uCanonico}__${div.divisaoId || idx}` : uCanonico;
        const temFaturamento = div.temFaturamento;
        const temMeta = div.temMeta;

        // Chave de meta específica desta divisão
        const chaveConfigCanonico = isDivisao
          ? `${uCanonico}__${div.divisaoId || `div_${idx + 1}`}_${anoSelecionado}_${mesSelecionado}`
          : `${uCanonico}_${anoSelecionado}_${mesSelecionado}`;

        let config: Partial<MetaConfigLocal> = metasCustomizadas[chaveConfigCanonico] || {};
        if (isDivisao) {
          const chaveUnificada = `${uCanonico}_${anoSelecionado}_${mesSelecionado}`;
          const configUnificada = metasCustomizadas[chaveUnificada];
          if (configUnificada) {
            config = {
              ...configUnificada,
              ...config,
              pctAumentoManual: config.pctAumentoManual !== undefined ? config.pctAumentoManual : configUnificada.pctAumentoManual,
              metaManual: config.metaManual !== undefined ? config.metaManual : (idx === 0 ? configUnificada.metaManual : undefined),
            };
          }
        }

        let faturamentoAtual = 0;
        let formasPagamento = {
          dinheiro: 0,
          pix: 0,
          debito: 0,
          credito: 0,
          outros: 0,
        };
        let temDetalhesFormas = false;

        // Item do envelope para esta divisão ou para a unidade
        let itemNovoAtual: FaturamentoUnidadeMesItem | undefined;
        if (isDivisao) {
          itemNovoAtual =
            mapaNovoModeloAtual.mapaPorDivisao.get(`${normU}__${div.divisaoId}`) ||
            itensDoEnvelopeAtual[idx];
        } else {
          itemNovoAtual = mapaNovoModeloAtual.mapaConsolidado.get(normU);
        }

        // Lançamentos legados salvos como "Ajuste Manual" são ignorados para não distorcer dados de Metas Diárias
        const itemValidoAtual = itemNovoAtual?.nomeArquivoOrigem === 'Ajuste Manual' ? undefined : itemNovoAtual;

        // Lançamentos diários importados para esta unidade / divisão no mês atual (correspondência canônica exata)
        const prefixoMesAtualIso = `${anoSelecionado}-${String(mesSelecionado).padStart(2, '0')}`;
        const itensDiariosUnidadeBrutos = (faturamentoDiarioEnvelope?.itens || []).filter((it) => {
          // Garante que o lançamento pertença estritamente ao ano e mês selecionados
          if (it.data && !it.data.startsWith(prefixoMesAtualIso)) return false;
          if (it.mes && it.mes !== mesSelecionado) return false;
          if (it.ano && it.ano !== anoSelecionado) return false;

          const normItem = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
          const bateUnidade = normItem === normU;
          if (!bateUnidade) return false;
          if (isDivisao && div.divisaoId) {
            return it.divisaoId === div.divisaoId || (!it.divisaoId && idx === 0);
          }
          return true;
        });

        // Se houver mais de um caixa do mesmo dia, o mais novo substitui o mais antigo (toma o lugar, NÃO soma)
        const mapaItensPorDia = new Map<string, FaturamentoDiarioUnidadeItem>();
        itensDiariosUnidadeBrutos.forEach((it) => {
          const partes = (it.data || '').split('-');
          const dNum = partes.length === 3 ? parseInt(partes[2], 10) : it.dia || 1;
          const dtIso = `${anoSelecionado}-${String(mesSelecionado).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
          mapaItensPorDia.set(dtIso, { ...it, data: dtIso, dia: dNum });
        });
        const itensDiariosUnidade = Array.from(mapaItensPorDia.values());

        const totalDiarioUnidade = Math.round(itensDiariosUnidade.reduce((acc, it) => acc + (it.valorTotal || 0), 0) * 100) / 100;
        const totalDinheiroDiario = Math.round(itensDiariosUnidade.reduce((acc, it) => acc + (it.valorDinheiro || 0), 0) * 100) / 100;
        const totalPixDiario = Math.round(itensDiariosUnidade.reduce((acc, it) => acc + (it.valorPix || 0), 0) * 100) / 100;
        const totalDebitoDiario = Math.round(itensDiariosUnidade.reduce((acc, it) => acc + (it.valorDebito || 0), 0) * 100) / 100;
        const totalCreditoDiario = Math.round(itensDiariosUnidade.reduce((acc, it) => acc + (it.valorCredito || 0), 0) * 100) / 100;
        const totalOutrosDiario = Math.round(itensDiariosUnidade.reduce((acc, it) => acc + (it.valorOutros || 0), 0) * 100) / 100;

        if (temFaturamento) {
          // O valor que aparece em Quadro Esquemático de Metas e Faturamento Mensal
          // é soberanamente a soma dos valores dos dias em Metas Diárias
          const temLancamentosDiarios = itensDiariosUnidade.length > 0 || totalDiarioUnidade > 0;

          if (temLancamentosDiarios) {
            faturamentoAtual = totalDiarioUnidade;
            formasPagamento = {
              dinheiro: totalDinheiroDiario,
              pix: totalPixDiario,
              debito: totalDebitoDiario,
              credito: totalCreditoDiario,
              outros: totalOutrosDiario,
            };
            temDetalhesFormas =
              totalDiarioUnidade > 0 ||
              totalDinheiroDiario > 0 ||
              totalPixDiario > 0 ||
              totalDebitoDiario > 0 ||
              totalCreditoDiario > 0 ||
              totalOutrosDiario > 0;
          } else if (itemValidoAtual) {
            // Fallback: se ainda não houver lançamentos diários registrados para a unidade neste mês
            faturamentoAtual = itemValidoAtual.valorTotal;
            formasPagamento = {
              dinheiro: itemValidoAtual.valorDinheiro || 0,
              pix: itemValidoAtual.valorPix || 0,
              debito: itemValidoAtual.valorDebito || 0,
              credito: itemValidoAtual.valorCredito || 0,
              outros: itemValidoAtual.valorOutros || 0,
            };
            temDetalhesFormas = true;
          } else {
            faturamentoAtual = 0;
            formasPagamento = {
              dinheiro: 0,
              pix: 0,
              debito: 0,
              credito: 0,
              outros: 0,
            };
            temDetalhesFormas = false;
          }
        }

        // 4 Faturamentos de Referência
        const isDivPrincipal = !isDivisao || idx === 0 || !div.divisaoId || div.divisaoId === 'div_1';
        let fatMesAnt = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt1, mapaNovoModeloMesAnt1, prefixoMesAnt1, div.divisaoId, faturamentoDiarioMesAnt1Envelope, isDivPrincipal);
        let fatMes2 = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt2, mapaNovoModeloMesAnt2, prefixoMesAnt2, div.divisaoId, faturamentoDiarioMesAnt2Envelope, isDivPrincipal);
        let fatMes3 = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt3, mapaNovoModeloMesAnt3, prefixoMesAnt3, div.divisaoId, faturamentoDiarioMesAnt3Envelope, isDivPrincipal);
        let fatAnoAnt = extrairFaturamentoUnidade(unidade, isNovoModeloAnoAnt, mapaNovoModeloAnoAnt, prefixoAnoAnt, div.divisaoId, faturamentoDiarioAnoAntEnvelope, isDivPrincipal);

        // Se a importação da planilha deste mês tiver trazido os campos de referência para este item,
        // apenas preenche se o histórico apurado no sistema estiver zerado (nunca sobrescreve o real apurado com dados inventados).
        if (itemValidoAtual) {
          if ((!fatMesAnt || fatMesAnt <= 0) && itemValidoAtual.faturamentoMesAnt !== undefined && itemValidoAtual.faturamentoMesAnt > 0) {
            fatMesAnt = itemValidoAtual.faturamentoMesAnt;
          }
          if ((!fatAnoAnt || fatAnoAnt <= 0) && itemValidoAtual.faturamentoAnoAnt !== undefined && itemValidoAtual.faturamentoAnoAnt > 0) {
            fatAnoAnt = itemValidoAtual.faturamentoAnoAnt;
          }
          if ((!fatMes2 || fatMes2 <= 0) && itemValidoAtual.faturamentoMes2 !== undefined && itemValidoAtual.faturamentoMes2 > 0) {
            fatMes2 = itemValidoAtual.faturamentoMes2;
          }
          if ((!fatMes3 || fatMes3 <= 0) && itemValidoAtual.faturamentoMes3 !== undefined && itemValidoAtual.faturamentoMes3 > 0) {
            fatMes3 = itemValidoAtual.faturamentoMes3;
          }
        }

        // Os faturamentos históricos de referência são 100% REAIS apurados do sistema:
        // Sem valores inventados e sem sobrescrita manual, garantindo fidelidade contábil estrita.
        const vMesAnt = fatMesAnt || 0;
        const vAnoAnt = fatAnoAnt || 0;
        const vMes2 = fatMes2 || 0;
        const vMes3 = fatMes3 || 0;

        // % de Aumento da Meta (ex: 10% para Serra Negra Geral, 0% para Atendente)
        let pctAumento =
          config.pctAumentoManual !== undefined
            ? config.pctAumentoManual
            : itemValidoAtual?.pctAumentoMeta !== undefined
              ? itemValidoAtual.pctAumentoMeta
              : 0;

        // Cálculo da Média Base corporativa:
        const { media: mediaBaseReferencia } = calcularMediaReferenciaMeta(vMesAnt, vAnoAnt, vMes2, vMes3, false);

        // Meta Calculada pela fórmula corporativa (ou 0 caso a unidade/divisão não tenha metas):
        let metaCalculada = 0;
        if (!temMeta) {
          metaCalculada = 0;
        } else if (config.metaManual && config.metaManual > 0) {
          metaCalculada = config.metaManual;
        } else if (itemValidoAtual?.metaPlanilha && itemValidoAtual.metaPlanilha > 0) {
          metaCalculada = itemValidoAtual.metaPlanilha;
        } else if (mediaBaseReferencia > 0) {
          metaCalculada = calcularMetaPelaFormula(mediaBaseReferencia, pctAumento);
        } else if (vMesAnt > 0) {
          metaCalculada = calcularMetaPelaFormula(vMesAnt, pctAumento);
        } else {
          metaCalculada = isDivisao ? (idx === 0 ? 30000 : 10000) : 10000;
        }

        // Se a meta foi informada manualmente ou veio da planilha sem pctAumentoManual explícito,
        // mas a Média Base é positiva e a meta difere da média, deriva matematicamente o percentual real
        if (config.pctAumentoManual === undefined && mediaBaseReferencia > 0 && metaCalculada > 0 && Math.abs(metaCalculada - mediaBaseReferencia) > 0.01) {
          pctAumento = Math.round(((metaCalculada - mediaBaseReferencia) / mediaBaseReferencia) * 10000) / 10000;
        }

        const diasUteis = temMeta ? (config.diasUteisManual || diasUteisPadrao || 21) : 0;
        const metaDiariaMedia = temMeta && diasUteis > 0 ? metaCalculada / diasUteis : 0;

        // Dias com faturamento registrado no mês (com base exclusiva nos lançamentos diários importados)
        const datasDiariasPreenchidas = new Set(
          itensDiariosUnidade.filter((it) => (it.valorTotal || 0) > 0).map((it) => it.data)
        );

        const diasComFaturamento = datasDiariasPreenchidas.size > 0
          ? datasDiariasPreenchidas.size
          : faturamentoAtual > 0
            ? (diasUteis || diasUteisPadrao || 21)
            : 0;

        // Cálculo de Dias Restantes baseado no calendário do mês:
        // Se estamos no dia 25 de um mês com 30 dias, a unidade terá 6 dias (contando com hoje: 30 - 25 + 1)
        const agora = new Date();
        const anoAtualReal = agora.getFullYear();
        const mesAtualReal = agora.getMonth() + 1;
        const diaAtualReal = agora.getDate();

        let diasRestantes = 0;
        if (temMeta) {
          if (anoSelecionado < anoAtualReal || (anoSelecionado === anoAtualReal && mesSelecionado < mesAtualReal)) {
            // Mês anterior (já encerrado)
            diasRestantes = 0;
          } else if (anoSelecionado === anoAtualReal && mesSelecionado === mesAtualReal) {
            // Mês atual: total de dias no mês - dia de hoje + 1 (contando com hoje)
            diasRestantes = Math.max(0, ultimoDiaMes - diaAtualReal + 1);
          } else {
            // Mês futuro: todos os dias do mês
            diasRestantes = ultimoDiaMes;
          }
        }

        // Valor faltante para atingir a meta
        const valorFaltante = temMeta ? faturamentoAtual - metaCalculada : 0;
        const metaBatida = temMeta && metaCalculada > 0 ? faturamentoAtual >= (metaCalculada - 0.009) : false;
        const pctMetaCompleta = temMeta && metaCalculada > 0 ? faturamentoAtual / metaCalculada : 0;

        // Média da meta diária restante
        let mediaDiariaNecessaria = 0;
        if (temMeta && !metaBatida && diasRestantes > 0) {
          mediaDiariaNecessaria = Math.abs(valorFaltante) / diasRestantes;
        }

        // Detalhamento diário do mês: se houver mais de um caixa no mesmo dia, o mais novo substitui o mais antigo (toma o lugar, NÃO soma)
        const mapaItensDiariosPorData = new Map<string, FaturamentoDiarioUnidadeItem>();
        itensDiariosUnidade.forEach((it) => {
          mapaItensDiariosPorData.set(it.data, { ...it });
        });

        const evolucaoDias = diasMesAtual.map((dt) => {
          const itemDiario = mapaItensDiariosPorData.get(dt);
          const faturadoDia = itemDiario && itemDiario.valorTotal > 0 ? itemDiario.valorTotal : 0;
          const diferencaMetaDiaria = faturadoDia > 0 ? faturadoDia - metaDiariaMedia : -metaDiariaMedia;
          const atingiuMetaDia = faturadoDia >= metaDiariaMedia && faturadoDia > 0;

          return {
            data: dt,
            faturadoDia,
            metaDiaria: metaDiariaMedia,
            diferenca: diferencaMetaDiaria,
            atingiuMetaDia,
            qtdCaixas: faturadoDia > 0 ? 1 : 0,
            caixas: [],
            itemDiario,
          };
        });

        // Identifica se a meta desta unidade/divisão já foi configurada e salva manualmente pelo usuário
        const chaveUnificadaLocal = `${uCanonico}_${anoSelecionado}_${mesSelecionado}`;
        const chaveConfigNorm = isDivisao
          ? `${normU}__${div.divisaoId || `div_${idx + 1}`}_${anoSelecionado}_${mesSelecionado}`
          : `${normU}_${anoSelecionado}_${mesSelecionado}`;
        const chaveCanonicoSemData = isDivisao
          ? `${uCanonico}__${div.divisaoId || `div_${idx + 1}`}`
          : uCanonico;

        const isMetaSalva = Boolean(
          config.salvoManualmente ||
          (config.metaManual !== undefined && config.metaManual > 0) ||
          config.pctAumentoManual !== undefined ||
          config.diasUteisManual !== undefined ||
          Boolean(metasCustomizadas[chaveConfigCanonico]?.salvoManualmente) ||
          Boolean(metasCustomizadas[chaveConfigCanonico]?.metaManual) ||
          Boolean(metasCustomizadas[chaveConfigCanonico]?.pctAumentoManual !== undefined) ||
          Boolean(metasCustomizadas[chaveConfigNorm]?.salvoManualmente) ||
          Boolean(metasCustomizadas[chaveCanonicoSemData]?.salvoManualmente) ||
          Boolean(metasCustomizadas[normU]?.salvoManualmente) ||
          Boolean(metasCustomizadas[chaveUnificadaLocal]?.salvoManualmente)
        );

        return {
          identificadorUnico,
          unidade,
          divisaoId: div.divisaoId,
          divisaoNome: div.divisaoNome,
          divisaoIndex: div.divisaoIndex,
          isDivisao,
          totalDivisoes: divisoes.length,
          isCadastradaInativa,
          temFaturamento,
          temMeta,
          visivelNoFaturamento,
          participaSupervisorVendas: div.participaSupervisorVendas,
          faturamentoAtual,
          formasPagamento,
          temDetalhesFormas,
          meta: metaCalculada,
          mediaBase: mediaBaseReferencia,
          pctAumento,
          faturamentoMesAnt: vMesAnt,
          faturamentoAnoAnt: vAnoAnt,
          faturamentoMes2: vMes2,
          faturamentoMes3: vMes3,
          fatMesAntReal: fatMesAnt,
          fatAnoAntReal: fatAnoAnt,
          fatMes2Real: fatMes2,
          fatMes3Real: fatMes3,
          valorFaltante,
          metaBatida,
          pctMetaCompleta,
          diasUteis,
          diasComFaturamento,
          diasRestantes,
          metaDiariaMedia,
          mediaDiariaNecessaria,
          evolucaoDias,
          totalCaixasRegistrados: datasDiariasPreenchidas.size > 0 ? datasDiariasPreenchidas.size : (faturamentoAtual > 0 ? 1 : 0),
          totalDiarioUnidade,
          qtdDiasLancados: datasDiariasPreenchidas.size,
          itensDiariosUnidade,
          isMetaSalva,
        };
      });
    });

    // Totais Consolidados Gerais
    const unidadesVisiveis = unidadesStats.filter((u) => u.visivelNoFaturamento);
    const unidadesComFaturamento = unidadesVisiveis.filter((u) => u.temFaturamento);
    const unidadesComMeta = unidadesVisiveis.filter((u) => u.temMeta);

    const totalFaturadoGeral = unidadesComFaturamento.reduce((acc, u) => acc + u.faturamentoAtual, 0);
    const totalDinheiroGeral = unidadesComFaturamento.reduce((acc, u) => acc + u.formasPagamento.dinheiro, 0);
    const totalPixGeral = unidadesComFaturamento.reduce((acc, u) => acc + u.formasPagamento.pix, 0);
    const totalDebitoGeral = unidadesComFaturamento.reduce((acc, u) => acc + u.formasPagamento.debito, 0);
    const totalCreditoGeral = unidadesComFaturamento.reduce((acc, u) => acc + u.formasPagamento.credito, 0);
    const totalOutrosGeral = unidadesComFaturamento.reduce((acc, u) => acc + (u.formasPagamento.outros || 0), 0);
    const totalMetaGeral = unidadesComMeta.reduce((acc, u) => acc + u.meta, 0);
    const totalMediaBaseGeral = unidadesComMeta.reduce((acc, u) => acc + u.mediaBase, 0);
    const totalMesAntGeral = unidadesComFaturamento.reduce((acc, u) => acc + u.faturamentoMesAnt, 0);
    const totalMes2Geral = unidadesComFaturamento.reduce((acc, u) => acc + u.faturamentoMes2, 0);
    const totalMes3Geral = unidadesComFaturamento.reduce((acc, u) => acc + u.faturamentoMes3, 0);
    const totalAnoAntGeral = unidadesComFaturamento.reduce((acc, u) => acc + u.faturamentoAnoAnt, 0);
    const qtdMetasBatidas = unidadesComMeta.filter((u) => u.metaBatida).length;
    const totalUnidades = unidadesVisiveis.length;
    const totalUnidadesComMeta = unidadesComMeta.length;
    const totalUnidadesComFaturamento = unidadesComFaturamento.length;

    const faturadoDasUnidadesComMeta = unidadesComMeta.reduce((acc, u) => acc + u.faturamentoAtual, 0);
    const pctMetaGeral = totalMetaGeral > 0 ? faturadoDasUnidadesComMeta / totalMetaGeral : 0;

    return {
      unidadesStats,
      totalFaturadoGeral,
      totalDinheiroGeral,
      totalPixGeral,
      totalDebitoGeral,
      totalCreditoGeral,
      totalOutrosGeral,
      totalMetaGeral,
      totalMediaBaseGeral,
      totalMesAntGeral,
      totalMes2Geral,
      totalMes3Geral,
      totalAnoAntGeral,
      totalDiarioGeral: unidadesComFaturamento.reduce((acc, u) => acc + (u.totalDiarioUnidade || 0), 0),
      totalDiasComLancamentoDiario: Array.from(
        new Set((faturamentoDiarioEnvelope?.itens || []).map((it) => it.data))
      ).length,
      qtdMetasBatidas,
      totalUnidades,
      totalUnidadesComMeta,
      totalUnidadesComFaturamento,
      pctMetaGeral,
      isNovoModeloMesAtual,
      periodos: {
        p1,
        p2,
        p3,
        anoAntNum,
        mesAnoAntNum,
      },
    };
  }, [
    nomesUnidades,
    anoSelecionado,
    mesSelecionado,
    metasCustomizadas,
    configUnidades,
    faturamentoMensalEnvelope,
    faturamentoMesAnt1Envelope,
    faturamentoMesAnt2Envelope,
    faturamentoMesAnt3Envelope,
    faturamentoAnoAntEnvelope,
    faturamentoDiarioEnvelope,
  ]);

  // Filtragem de busca e foco de unidade
  const unidadesFiltradas = useMemo(() => {
    const termo = normalizarTexto(termoBusca.trim());
    const foco = unidadeFoco !== 'todas' && Boolean(unidadeFoco) ? normalizarTexto(unidadeFoco.trim()) : '';

    return dadosFaturamento.unidadesStats.filter((u) => {
      if (!mostrarOcultasNaTabela && !u.visivelNoFaturamento) return false;

      const uNorm = normalizarTexto(u.unidade || '');
      const divNorm = u.divisaoNome ? normalizarTexto(u.divisaoNome) : '';

      // 1. Se houver unidade específica em foco (selecionada no dropdown ou botão)
      if (foco) {
        const atendeFoco = uNorm === foco || uNorm.includes(foco);
        if (!atendeFoco) return false;
      }

      // 2. Se houver termo digitado no campo de busca que não seja idêntico ao foco
      if (termo && termo !== foco) {
        const atendeTermo = uNorm.includes(termo) || divNorm.includes(termo);
        if (!atendeTermo) return false;
      }

      return true;
    });
  }, [dadosFaturamento.unidadesStats, unidadeFoco, termoBusca, mostrarOcultasNaTabela]);

  // Lista filtrada para o Modal de Histórico de Referência (M-1, M-2, M-3, Ano Anterior)
  const unidadesModalHistorico = useMemo(() => {
    if (!unidadeFiltroHistorico.trim()) return dadosFaturamento.unidadesStats;
    const t = unidadeFiltroHistorico.toLowerCase().trim();
    return dadosFaturamento.unidadesStats.filter((u) => u.unidade.toLowerCase().includes(t));
  }, [dadosFaturamento.unidadesStats, unidadeFiltroHistorico]);

  // Anos disponíveis para filtro
  const anosDisponiveis = [2023, 2024, 2025, 2026, 2027];

  const handleAbrirModalConfigUnidades = () => {
    const rascunho: MapaConfiguracaoUnidades = {};
    nomesUnidades.forEach((u) => {
      const uCanonico = obterNomeCanonicoUnidade(u);
      const chaveNorm = normalizarTexto(uCanonico);
      const existente = configUnidades[chaveNorm];
      const statsDaUnidade = (dadosFaturamento.unidadesStats || []).filter(
        (s) => normalizarTexto(obterNomeCanonicoUnidade(s.unidade)) === chaveNorm
      );
      const foiConfiguradaUnica = existente?.qtdDivisoes === 1;
      const qtdDivisoes =
        existente?.qtdDivisoes && existente.qtdDivisoes > 1
          ? existente.qtdDivisoes
          : (!foiConfiguradaUnica && statsDaUnidade.length > 1 ? statsDaUnidade.length : 1);
      let divisoes: UnidadeDivisaoConfig[] = [];

      if (existente?.divisoes && existente.divisoes.length > 0) {
        divisoes = JSON.parse(JSON.stringify(existente.divisoes));
      } else if (!foiConfiguradaUnica && statsDaUnidade.length > 1) {
        divisoes = statsDaUnidade.map((s, i) => ({
          id: s.divisaoId || `div_${i + 1}`,
          nome: s.divisaoNome || (i === 0 ? 'Geral' : (i === 1 ? 'Atendente' : `Atendente ${i}`)),
          ordem: i + 1,
          temMeta: s.temMeta !== false,
          temFaturamento: s.temFaturamento !== false,
          participaSupervisorVendas: s.participaSupervisorVendas,
        }));
      } else {
        for (let i = 0; i < qtdDivisoes; i++) {
          divisoes.push({
            id: `div_${i + 1}`,
            nome: i === 0 ? 'Geral' : (i === 1 ? 'Atendente' : `Atendente ${i}`),
            ordem: i + 1,
            temMeta: true,
            temFaturamento: true,
          });
        }
      }

      rascunho[chaveNorm] = {
        unidadeNome: uCanonico,
        temFaturamento: existente?.temFaturamento !== false,
        temMeta: existente?.temMeta !== false,
        visivelNoFaturamento: existente?.visivelNoFaturamento !== false,
        participaSupervisorVendas: existente?.participaSupervisorVendas,
        qtdDivisoes,
        divisoes,
        observacao: existente?.observacao || '',
      };
    });
    setConfigUnidadesRascunho(rascunho);
    setTermoBuscaConfigUnidades('');
    setFiltroTipoConfigUnidades('todas');
    setUnidadeConfigExpandida(null);
    void obterRegrasDuplicidadesCaixas().then((r) => {
      if (r) {
        setRegrasDuplicidadesCaixa(r);
        setRegrasDuplicidadesCaixaRascunho({ ...r });
      }
    });
    setModalConfigUnidadesAberta(true);
  };

  const handleAlterarQtdDivisoesUnidade = (chaveNorm: string, novaQtd: number) => {
    setConfigUnidadesRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item) return prev;
      const qtdValida = Math.max(1, Math.min(6, novaQtd));
      const divisoesAtuais = item.divisoes ? [...item.divisoes] : [];
      const novasDivisoes: UnidadeDivisaoConfig[] = [];
      for (let i = 0; i < qtdValida; i++) {
        if (divisoesAtuais[i]) {
          novasDivisoes.push({ ...divisoesAtuais[i], ordem: i + 1 });
        } else {
          novasDivisoes.push({
            id: `div_${i + 1}`,
            nome: i === 0 ? 'Geral' : (i === 1 ? 'Atendente' : `Atendente ${i}`),
            ordem: i + 1,
            temMeta: true,
            temFaturamento: true,
            ...(item.participaSupervisorVendas !== undefined
              ? { participaSupervisorVendas: item.participaSupervisorVendas }
              : {}),
          });
        }
      }
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          qtdDivisoes: qtdValida,
          divisoes: novasDivisoes,
        },
      };
    });
  };

  const handleAlterarNomeDivisaoUnidade = (chaveNorm: string, divisaoIndex: number, novoNome: string) => {
    setConfigUnidadesRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item || !item.divisoes) return prev;
      const novas = [...item.divisoes];
      if (novas[divisaoIndex]) {
        novas[divisaoIndex] = { ...novas[divisaoIndex], nome: novoNome };
      }
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          divisoes: novas,
        },
      };
    });
  };

  const handleAlterarPropDivisaoUnidade = (
    chaveNorm: string,
    divisaoIndex: number,
    prop: 'temMeta' | 'temFaturamento'
  ) => {
    setConfigUnidadesRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item || !item.divisoes) return prev;
      const novas = [...item.divisoes];
      if (novas[divisaoIndex]) {
        novas[divisaoIndex] = {
          ...novas[divisaoIndex],
          [prop]: !novas[divisaoIndex][prop],
        };
      }
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          divisoes: novas,
        },
      };
    });
  };

  const handleSalvarConfigUnidades = async () => {
    setSalvandoConfigUnidades(true);
    try {
      const payloadFinal: MapaConfiguracaoUnidades = {
        ...configUnidades,
        ...configUnidadesRascunho,
      };

      // Se alguma unidade foi configurada para 1 divisão (desfazendo divisões anteriores):
      // Consolida tanto o envelope mensal quanto os lançamentos diários para garantir que
      // o Quadro Esquemático e os lançamentos reflitam a soma total da unidade e limpem 'Geral'/'Atendente'
      let houveConsolidacaoMensal = false;
      let itensMensaisAtualizados = faturamentoMensalEnvelope?.itens ? [...faturamentoMensalEnvelope.itens] : [];

      let houveConsolidacaoDiaria = false;
      let itensDiariosAtualizados = faturamentoDiarioEnvelope?.itens ? [...faturamentoDiarioEnvelope.itens] : [];

      Object.entries(payloadFinal).forEach(([chaveNorm, cfg]) => {
        if (cfg.qtdDivisoes === 1) {
          // 1. Consolidação no Envelope Mensal
          const itensDaUnidade = itensMensaisAtualizados.filter((it) => {
            const itCanonico = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
            return itCanonico === chaveNorm;
          });

          if (itensDaUnidade.length > 1 || itensDaUnidade.some((it) => it.divisaoId || it.divisaoNome)) {
            houveConsolidacaoMensal = true;
            // Remove as divisões antigas da lista
            itensMensaisAtualizados = itensMensaisAtualizados.filter((it) => {
              const itCanonico = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
              return itCanonico !== chaveNorm;
            });

            // Consolida todos os itens num único item somado
            const primeiro = itensDaUnidade[0];
            const nomeCanonico = obterNomeCanonicoUnidade(cfg.unidadeNome || primeiro.unidadeNome);
            const totalDin = Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.valorDinheiro || 0), 0) * 100) / 100;
            const totalPix = Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.valorPix || 0), 0) * 100) / 100;
            const totalDeb = Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.valorDebito || 0), 0) * 100) / 100;
            const totalCred = Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.valorCredito || 0), 0) * 100) / 100;
            const totalOut = Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.valorOutros || 0), 0) * 100) / 100;
            const totalFaturado =
              Math.round((totalDin + totalPix + totalDeb + totalCred + totalOut) * 100) / 100 ||
              Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.valorTotal || 0), 0) * 100) / 100;

            const itemUnificado: FaturamentoUnidadeMesItem = {
              ...primeiro,
              id: `fat_${anoSelecionado}_${String(mesSelecionado).padStart(2, '0')}_${chaveNorm}`,
              unidadeNome: nomeCanonico,
              divisaoId: undefined,
              divisaoNome: undefined,
              divisaoIndex: undefined,
              valorTotal: totalFaturado,
              valorDinheiro: totalDin,
              valorPix: totalPix,
              valorDebito: totalDeb,
              valorCredito: totalCred,
              valorOutros: totalOut,
              faturamentoMesAnt: Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.faturamentoMesAnt || 0), 0) * 100) / 100 || undefined,
              faturamentoAnoAnt: Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.faturamentoAnoAnt || 0), 0) * 100) / 100 || undefined,
              faturamentoMes2: Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.faturamentoMes2 || 0), 0) * 100) / 100 || undefined,
              faturamentoMes3: Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.faturamentoMes3 || 0), 0) * 100) / 100 || undefined,
              metaPlanilha: Math.round(itensDaUnidade.reduce((acc, it) => acc + (it.metaPlanilha || 0), 0) * 100) / 100 || undefined,
            };

            itensMensaisAtualizados.push(itemUnificado);
          }

          // 2. Consolidação no Envelope Diário
          itensDiariosAtualizados = itensDiariosAtualizados.map((it) => {
            const itCanonico = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
            if (itCanonico === chaveNorm && (it.divisaoId || it.divisaoNome)) {
              houveConsolidacaoDiaria = true;
              return {
                ...it,
                divisaoId: undefined,
                divisaoNome: undefined,
              };
            }
            return it;
          });
        }
      });

      if (houveConsolidacaoMensal && faturamentoMensalEnvelope) {
        await salvarFaturamentoUnidadesMes(
          anoSelecionado,
          mesSelecionado,
          itensMensaisAtualizados,
          faturamentoMensalEnvelope.nomeArquivoOrigem || 'Ajuste e Consolidação de Divisões'
        );
      }

      if (houveConsolidacaoDiaria && faturamentoDiarioEnvelope) {
        await salvarFaturamentoDiarioUnidadesMes(
          anoSelecionado,
          mesSelecionado,
          itensDiariosAtualizados,
          faturamentoDiarioEnvelope.nomeArquivoOrigem || 'Consolidação de Divisões Diárias'
        );
      }

      const salvo = await salvarConfiguracaoUnidades(payloadFinal);
      setConfigUnidades(salvo);
      if (Object.keys(regrasDuplicidadesCaixaRascunho).length > 0) {
        await salvarRegrasDuplicidadesCaixas(regrasDuplicidadesCaixaRascunho);
        setRegrasDuplicidadesCaixa(regrasDuplicidadesCaixaRascunho);
      }
      setModalConfigUnidadesAberta(false);
      const agoraSync = new Date();
      setUltimaSincronizacaoNuvem(agoraSync);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('financeiro_faturamento_ultima_sync_hora', agoraSync.toISOString());
        }
      } catch { }
      notificarSincronizacaoFaturamento(true);
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'Configurações das unidades salvas e consolidadas com sucesso!',
      });
      await carregarDados();
    } catch (err) {
      console.error('Erro ao salvar configurações de unidades:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: 'Erro ao salvar configurações das unidades.',
      });
    } finally {
      setSalvandoConfigUnidades(false);
    }
  };

  const handleTogglePropUnidade = (
    chaveNorm: string,
    prop: 'temFaturamento' | 'temMeta' | 'visivelNoFaturamento' | 'participaSupervisorVendas'
  ) => {
    setConfigUnidadesRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item) return prev;
      const valorAtual =
        prop === 'participaSupervisorVendas'
          ? (item.participaSupervisorVendas !== undefined
            ? item.participaSupervisorVendas
            : (!isUnidadeMatriz(item.unidadeNome || chaveNorm) && item.temMeta !== false))
          : item[prop];
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          [prop]: !valorAtual,
        },
      };
    });
  };

  const handleToggleParticipaSupervisorDivisao = (
    chaveNorm: string,
    divisaoIndex: number
  ) => {
    setConfigUnidadesRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item || !item.divisoes || !item.divisoes[divisaoIndex]) return prev;
      const isMatriz = isUnidadeMatriz(item.unidadeNome || chaveNorm);
      const novas = [...item.divisoes];
      const div = novas[divisaoIndex];
      const temMetaDiv = div.temMeta !== false && item.temMeta !== false;
      const valorAtual =
        div.participaSupervisorVendas !== undefined
          ? div.participaSupervisorVendas
          : item.participaSupervisorVendas !== undefined
            ? item.participaSupervisorVendas
            : !isMatriz && temMetaDiv;
      novas[divisaoIndex] = {
        ...div,
        participaSupervisorVendas: !valorAtual,
      };
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          divisoes: novas,
        },
      };
    });
  };

  const handleAcaoEmLoteConfig = (
    acao:
      | 'todas_com_meta'
      | 'todas_sem_meta'
      | 'todas_com_faturamento'
      | 'restaurar_padrao'
      | 'supervisor_todas_filiais'
      | 'supervisor_apenas_com_meta'
      | 'supervisor_nenhuma'
  ) => {
    setConfigUnidadesRascunho((prev) => {
      const proximo = { ...prev };
      Object.keys(proximo).forEach((k) => {
        const item = proximo[k];
        const isMatriz = isUnidadeMatriz(item.unidadeNome || k);
        if (acao === 'todas_com_meta') {
          proximo[k] = { ...item, temMeta: true };
        } else if (acao === 'todas_sem_meta') {
          proximo[k] = { ...item, temMeta: false };
        } else if (acao === 'todas_com_faturamento') {
          proximo[k] = { ...item, temFaturamento: true };
        } else if (acao === 'restaurar_padrao') {
          proximo[k] = {
            ...item,
            temFaturamento: true,
            temMeta: true,
            visivelNoFaturamento: true,
            participaSupervisorVendas: !isMatriz,
            ...(item.divisoes
              ? {
                divisoes: item.divisoes.map((d) => ({
                  ...d,
                  temFaturamento: true,
                  temMeta: true,
                  participaSupervisorVendas: !isMatriz,
                })),
              }
              : {}),
          };
        } else if (acao === 'supervisor_todas_filiais') {
          proximo[k] = {
            ...item,
            participaSupervisorVendas: !isMatriz,
            ...(item.divisoes
              ? {
                divisoes: item.divisoes.map((d) => ({
                  ...d,
                  participaSupervisorVendas: !isMatriz,
                })),
              }
              : {}),
          };
        } else if (acao === 'supervisor_apenas_com_meta') {
          proximo[k] = {
            ...item,
            participaSupervisorVendas: !isMatriz && item.temMeta !== false,
            ...(item.divisoes
              ? {
                divisoes: item.divisoes.map((d) => ({
                  ...d,
                  participaSupervisorVendas: !isMatriz && item.temMeta !== false && d.temMeta !== false,
                })),
              }
              : {}),
          };
        } else if (acao === 'supervisor_nenhuma') {
          proximo[k] = {
            ...item,
            participaSupervisorVendas: false,
            ...(item.divisoes
              ? {
                divisoes: item.divisoes.map((d) => ({
                  ...d,
                  participaSupervisorVendas: false,
                })),
              }
              : {}),
          };
        }
      });
      return proximo;
    });
  };

  const unidadesModalConfigFiltradas = useMemo(() => {
    return nomesUnidades
      .map((u) => {
        const uCanonico = obterNomeCanonicoUnidade(u);
        const chaveNorm = normalizarTexto(uCanonico);
        const cfg = configUnidadesRascunho[chaveNorm] || {
          unidadeNome: uCanonico,
          temFaturamento: true,
          temMeta: true,
          visivelNoFaturamento: true,
        };
        return {
          nomeOriginal: u,
          uCanonico,
          chaveNorm,
          cfg,
        };
      })
      .filter((item) => {
        if (termoBuscaConfigUnidades.trim()) {
          const t = termoBuscaConfigUnidades.toLowerCase().trim();
          if (!item.uCanonico.toLowerCase().includes(t) && !item.nomeOriginal.toLowerCase().includes(t)) {
            return false;
          }
        }
        if (filtroTipoConfigUnidades === 'com_meta') return item.cfg.temMeta;
        if (filtroTipoConfigUnidades === 'sem_meta') return !item.cfg.temMeta;
        if (filtroTipoConfigUnidades === 'sem_faturamento') return !item.cfg.temFaturamento;
        if (filtroTipoConfigUnidades === 'ocultas') return !item.cfg.visivelNoFaturamento;
        return true;
      });
  }, [nomesUnidades, configUnidadesRascunho, termoBuscaConfigUnidades, filtroTipoConfigUnidades]);

  const handleResetarMes = async () => {
    if (!window.confirm(`Deseja realmente remover os dados importados de ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado}?`)) {
      return;
    }
    await removerFaturamentoUnidadesMes(anoSelecionado, mesSelecionado);
    notificarSincronizacaoFaturamento();
    setFaturamentoMensalEnvelope(null);
    setFeedbackMensagem({ tipo: 'sucesso', texto: `Dados de ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado} resetados com sucesso.` });
    await carregarDados();
  };


  const abrirModalAjusteUnidade = (
    unidadeNome: string,
    totalAtual: number,
    formas: { dinheiro: number; pix: number; debito: number; credito: number; outros: number },
    divisaoId?: string,
    divisaoNome?: string
  ) => {
    const normU = normalizarTexto(obterNomeCanonicoUnidade(unidadeNome));
    const itensDiarios = (faturamentoDiarioEnvelope?.itens || [])
      .filter((it) => {
        const normItem = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
        const bate = normItem === normU;
        if (!bate) return false;
        if (divisaoId) {
          return it.divisaoId === divisaoId;
        }
        return true;
      })
      .sort((a, b) => a.data.localeCompare(b.data));

    // Se houver mais de um caixa do mesmo dia, o mais novo substitui o mais antigo (toma o lugar, NÃO soma)
    const mapaItensConsolidados = new Map<string, FaturamentoDiarioUnidadeItem>();
    itensDiarios.forEach((it) => {
      mapaItensConsolidados.set(it.data, { ...it });
    });
    const listaItensConsolidados = Array.from(mapaItensConsolidados.values()).sort((a, b) => a.data.localeCompare(b.data));

    const temDiario = listaItensConsolidados.length > 0;
    const vDin = temDiario
      ? listaItensConsolidados.reduce((acc, it) => acc + (it.valorDinheiro || 0), 0)
      : (formas?.dinheiro || 0);
    const vPix = temDiario
      ? listaItensConsolidados.reduce((acc, it) => acc + (it.valorPix || 0), 0)
      : (formas?.pix || 0);
    const vDeb = temDiario
      ? listaItensConsolidados.reduce((acc, it) => acc + (it.valorDebito || 0), 0)
      : (formas?.debito || 0);
    const vCred = temDiario
      ? listaItensConsolidados.reduce((acc, it) => acc + (it.valorCredito || 0), 0)
      : (formas?.credito || 0);
    let vOut = temDiario
      ? listaItensConsolidados.reduce((acc, it) => acc + (it.valorOutros || 0), 0)
      : (formas?.outros || 0);

    const somaFormas = Math.round((vDin + vPix + vDeb + vCred + vOut) * 100) / 100;
    if (somaFormas === 0 && totalAtual > 0 && !temDiario) {
      vOut = totalAtual;
    }
    const totalCalculado = somaFormas > 0 ? somaFormas : (totalAtual > 0 ? totalAtual : 0);

    setModalAjusteUnidadeAberta({
      unidadeNome,
      divisaoId,
      divisaoNome,
      total: totalCalculado > 0 ? currencyInputFormatter.format(totalCalculado) : '0,00',
      dinheiro: vDin > 0 ? currencyInputFormatter.format(vDin) : '',
      pix: vPix > 0 ? currencyInputFormatter.format(vPix) : '',
      debito: vDeb > 0 ? currencyInputFormatter.format(vDeb) : '',
      credito: vCred > 0 ? currencyInputFormatter.format(vCred) : '',
      outros: vOut > 0 ? currencyInputFormatter.format(vOut) : '',
      itensDiarios: listaItensConsolidados,
      temDiario,
      totalNum: totalCalculado,
      dinheiroNum: vDin,
      pixNum: vPix,
      debitoNum: vDeb,
      creditoNum: vCred,
      outrosNum: vOut,
    });
  };

  // HANDLERS DE AJUSTE MANUAL DE FATURAMENTO TOTAL (SUBSTITUI TOTALMENTE, NÃO SOMA)
  const abrirModalAjustarFaturamentoMes = (
    unidadeNome: string,
    anoAlvo: number,
    mesAlvo: number,
    valorAtual: number,
    divisaoId?: string,
    divisaoNome?: string,
    labelPeriodo?: string
  ) => {
    const lbl = labelPeriodo || `${mesesNomes[mesAlvo - 1]} de ${anoAlvo}`;
    setModalAjusteFaturamentoMesAnterior({
      unidadeNome: obterNomeCanonicoUnidade(unidadeNome),
      divisaoId,
      divisaoNome,
      anoAlvo,
      mesAlvo,
      labelPeriodo: lbl,
      valorAtual,
      novoValor: valorAtual > 0 ? currencyInputFormatter.format(valorAtual) : '',
      salvando: false,
    });
  };

  const handleSalvarAjusteFaturamentoMes = async () => {
    if (!modalAjusteFaturamentoMesAnterior) return;
    const { unidadeNome, divisaoId, divisaoNome, anoAlvo, mesAlvo, labelPeriodo, novoValor } = modalAjusteFaturamentoMesAnterior;
    const valorNum = parseCurrencyValue(novoValor);

    setModalAjusteFaturamentoMesAnterior((prev) => (prev ? { ...prev, salvando: true } : null));
    try {
      const { diarioEnvelope, mensalEnvelope } = await ajustarFaturamentoTotalUnidadeMes(
        anoAlvo,
        mesAlvo,
        unidadeNome,
        valorNum,
        divisaoId,
        divisaoNome
      );

      // Atualiza envelopes no estado local se corresponderem ao mês exibido ou períodos de referência
      if (anoAlvo === anoSelecionado && mesAlvo === mesSelecionado) {
        setFaturamentoDiarioEnvelope(diarioEnvelope);
        setFaturamentoMensalEnvelope(mensalEnvelope);
      }
      if (anoAlvo === dadosFaturamento.periodos.p1.ano && mesAlvo === dadosFaturamento.periodos.p1.mes) {
        setFaturamentoMesAnt1Envelope(mensalEnvelope);
        setFaturamentoDiarioMesAnt1Envelope(diarioEnvelope);
      }
      if (anoAlvo === dadosFaturamento.periodos.p2.ano && mesAlvo === dadosFaturamento.periodos.p2.mes) {
        setFaturamentoMesAnt2Envelope(mensalEnvelope);
        setFaturamentoDiarioMesAnt2Envelope(diarioEnvelope);
      }
      if (anoAlvo === dadosFaturamento.periodos.p3.ano && mesAlvo === dadosFaturamento.periodos.p3.mes) {
        setFaturamentoMesAnt3Envelope(mensalEnvelope);
        setFaturamentoDiarioMesAnt3Envelope(diarioEnvelope);
      }
      if (anoAlvo === dadosFaturamento.periodos.anoAntNum && mesAlvo === dadosFaturamento.periodos.mesAnoAntNum) {
        setFaturamentoAnoAntEnvelope(mensalEnvelope);
        setFaturamentoDiarioAnoAntEnvelope(diarioEnvelope);
      }

      const agoraSync = new Date();
      setUltimaSincronizacaoNuvem(agoraSync);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('financeiro_faturamento_ultima_sync_hora', agoraSync.toISOString());
        }
      } catch { }
      notificarSincronizacaoFaturamento(true);
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `Faturamento de ${unidadeNome} em ${labelPeriodo} foi ajustado para ${formatMoney(valorNum)} com sucesso! O valor anterior foi totalmente substituído e não somado.`,
      });
      setModalAjusteFaturamentoMesAnterior(null);
    } catch (err: any) {
      console.error('[FaturamentoUnidades] Erro ao ajustar faturamento do mês anterior:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: err?.message || 'Erro ao salvar ajuste de faturamento.',
      });
      setModalAjusteFaturamentoMesAnterior((prev) => (prev ? { ...prev, salvando: false } : null));
    }
  };

  // HANDLERS DE LANÇAMENTO MANUAL EM METAS DIÁRIAS
  const handleAbrirLancamentoManualDiario = (
    unidadeNome: string,
    dataIso?: string,
    divisaoId?: string,
    divisaoNome?: string
  ) => {
    const dt = dataIso || `${anoSelecionado}-${String(mesSelecionado).padStart(2, '0')}-01`;
    const diaNum = parseInt(dt.split('-')[2] || '1', 10);
    const normU = normalizarTexto(obterNomeCanonicoUnidade(unidadeNome));

    // Procura se já existe lançamento para essa unidade e data (pega o mais recente)
    const itensExistentes = (faturamentoDiarioEnvelope?.itens || []).filter((it) => {
      const bateU = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome)) === normU;
      const bateData = it.data === dt;
      if (!bateU || !bateData) return false;
      if (divisaoId) return it.divisaoId === divisaoId;
      return true;
    });
    const existente = itensExistentes.length > 0 ? itensExistentes[itensExistentes.length - 1] : undefined;

    const vDin = existente?.valorDinheiro || 0;
    const vPix = existente?.valorPix || 0;
    const vDeb = existente?.valorDebito || 0;
    const vCred = existente?.valorCredito || 0;
    const vOut = existente?.valorOutros || 0;
    const vTot = existente?.valorTotal || (vDin + vPix + vDeb + vCred + vOut);

    setModalLancamentoManualDiario({
      unidadeNome: obterNomeCanonicoUnidade(unidadeNome),
      divisaoId,
      divisaoNome,
      data: dt,
      dia: diaNum,
      dinheiro: vDin > 0 ? currencyInputFormatter.format(vDin) : '',
      pix: vPix > 0 ? currencyInputFormatter.format(vPix) : '',
      debito: vDeb > 0 ? currencyInputFormatter.format(vDeb) : '',
      credito: vCred > 0 ? currencyInputFormatter.format(vCred) : '',
      outros: vOut > 0 ? currencyInputFormatter.format(vOut) : '',
      total: vTot > 0 ? currencyInputFormatter.format(vTot) : '0,00',
    });
  };

  const handleAtualizarFormaPagamentoManualDiario = (
    campo: 'dinheiro' | 'pix' | 'debito' | 'credito' | 'outros',
    valorBruto: string
  ) => {
    if (!modalLancamentoManualDiario) return;
    const formatado = formatCurrencyMask(valorBruto);
    const atualizado = {
      ...modalLancamentoManualDiario,
      [campo]: formatado,
    };

    const vDin = campo === 'dinheiro' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.dinheiro);
    const vPix = campo === 'pix' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.pix);
    const vDeb = campo === 'debito' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.debito);
    const vCred = campo === 'credito' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.credito);
    const vOut = campo === 'outros' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.outros);

    const soma = Math.round((vDin + vPix + vDeb + vCred + vOut) * 100) / 100;
    atualizado.total = soma > 0 ? currencyInputFormatter.format(soma) : '0,00';

    setModalLancamentoManualDiario(atualizado);
  };

  const handleSalvarLancamentoManualDiario = async () => {
    if (!modalLancamentoManualDiario) return;
    setSalvandoLancamentoManualDiario(true);
    try {
      const { unidadeNome, divisaoId, divisaoNome, data, dia, dinheiro, pix, debito, credito, outros } = modalLancamentoManualDiario;
      const vDin = parseCurrencyValue(dinheiro);
      const vPix = parseCurrencyValue(pix);
      const vDeb = parseCurrencyValue(debito);
      const vCred = parseCurrencyValue(credito);
      const vOut = parseCurrencyValue(outros);
      const vTot = Math.round((vDin + vPix + vDeb + vCred + vOut) * 100) / 100;

      const partesData = (data || '').split('-');
      const anoItem = partesData.length === 3 ? parseInt(partesData[0], 10) : anoSelecionado;
      const mesItem = partesData.length === 3 ? parseInt(partesData[1], 10) : mesSelecionado;
      const diaItem = partesData.length === 3 ? parseInt(partesData[2], 10) : dia;

      const uCanonico = obterNomeCanonicoUnidade(unidadeNome);
      const chaveNorm = normalizarTexto(uCanonico);

      const novoItem: FaturamentoDiarioUnidadeItem = {
        id: `fatdia_${data}_${chaveNorm}${divisaoId ? `_${divisaoId}` : ''}`,
        ano: anoItem,
        mes: mesItem,
        dia: diaItem,
        data,
        unidadeNome: uCanonico,
        divisaoId,
        divisaoNome,
        valorTotal: vTot,
        valorDinheiro: vDin,
        valorPix: vPix,
        valorDebito: vDeb,
        valorCredito: vCred,
        valorOutros: vOut,
        importadoEm: new Date().toISOString(),
        nomeArquivoOrigem: 'Lançamento Metas Diárias',
      };

      await salvarFaturamentoDiarioUnidadesMes(
        anoItem,
        mesItem,
        [novoItem],
        'Lançamento Metas Diárias'
      );
      const agoraSync = new Date();
      setUltimaSincronizacaoNuvem(agoraSync);
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('financeiro_faturamento_ultima_sync_hora', agoraSync.toISOString());
        }
      } catch { }
      notificarSincronizacaoFaturamento(true);

      setModalLancamentoManualDiario(null);
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `Caixa do Dia ${String(dia).padStart(2, '0')} (${uCanonico}) gravado com sucesso em Metas Diárias!`,
      });
      await carregarDados();
    } catch (err: any) {
      console.error('Erro ao salvar lançamento diário:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: `Erro ao salvar lançamento diário: ${err?.message || err}`,
      });
    } finally {
      setSalvandoLancamentoManualDiario(false);
    }
  };

  const handleArquivosSelecionados = async (files: FileList | File[]) => {
    const listaArquivos = Array.from(files);
    if (listaArquivos.length === 0) return;

    setNomeArquivoCarregado(
      listaArquivos.length === 1 ? listaArquivos[0].name : `${listaArquivos.length} relatórios/planilhas selecionados`
    );
    setErroPlanilha(null);
    setProcessandoPlanilha(true);

    try {
      const mapaLinhas = new Map<string, LinhaPlanilhaProcessada>();
      let periodoDetectado: string | undefined;
      let mesDetectado: number | undefined;
      let anoDetectado: number | undefined;
      let totalBrutoNominal = 0;
      let totalAPagar = 0;
      let tipoLayout: 'movimento_diario' | 'tabela_simples' = 'tabela_simples';

      for (const file of listaArquivos) {
        const res = await processarPlanilhaFaturamento(file, nomesUnidades, {
          ano: anoSelecionado,
          mes: mesSelecionado,
        });
        if (res.tipoLayoutDetectado === 'movimento_diario') {
          tipoLayout = 'movimento_diario';
        }
        if (res.periodoDetectado && !periodoDetectado) {
          periodoDetectado = res.periodoDetectado;
          mesDetectado = res.mesDetectado;
          anoDetectado = res.anoDetectado;
        }
        if (res.totalBrutoNominal) {
          totalBrutoNominal += res.totalBrutoNominal;
        }
        if (res.totalAPagar) {
          totalAPagar += res.totalAPagar;
        }

        for (const linha of res.linhas) {
          const chave = linha.divisaoId
            ? `${linha.unidadeIdentificada.toLowerCase()}__${linha.divisaoId}`
            : linha.unidadeIdentificada.toLowerCase();
          if (mapaLinhas.has(chave)) {
            const anterior = mapaLinhas.get(chave)!;
            mapaLinhas.set(chave, {
              ...anterior,
              valorTotal: Math.round((anterior.valorTotal + linha.valorTotal) * 100) / 100,
              valorDinheiro: Math.round((anterior.valorDinheiro + linha.valorDinheiro) * 100) / 100,
              valorPix: Math.round((anterior.valorPix + linha.valorPix) * 100) / 100,
              valorDebito: Math.round((anterior.valorDebito + linha.valorDebito) * 100) / 100,
              valorCredito: Math.round((anterior.valorCredito + linha.valorCredito) * 100) / 100,
              valorOutros: Math.round((anterior.valorOutros + linha.valorOutros) * 100) / 100,
              metaPlanilha:
                anterior.metaPlanilha !== undefined || linha.metaPlanilha !== undefined
                  ? Math.round(((anterior.metaPlanilha || 0) + (linha.metaPlanilha || 0)) * 100) / 100
                  : undefined,
              faturamentoMesAnt:
                anterior.faturamentoMesAnt !== undefined || linha.faturamentoMesAnt !== undefined
                  ? Math.round(((anterior.faturamentoMesAnt || 0) + (linha.faturamentoMesAnt || 0)) * 100) / 100
                  : undefined,
              faturamentoAnoAnt:
                anterior.faturamentoAnoAnt !== undefined || linha.faturamentoAnoAnt !== undefined
                  ? Math.round(((anterior.faturamentoAnoAnt || 0) + (linha.faturamentoAnoAnt || 0)) * 100) / 100
                  : undefined,
              faturamentoMes2:
                anterior.faturamentoMes2 !== undefined || linha.faturamentoMes2 !== undefined
                  ? Math.round(((anterior.faturamentoMes2 || 0) + (linha.faturamentoMes2 || 0)) * 100) / 100
                  : undefined,
              faturamentoMes3:
                anterior.faturamentoMes3 !== undefined || linha.faturamentoMes3 !== undefined
                  ? Math.round(((anterior.faturamentoMes3 || 0) + (linha.faturamentoMes3 || 0)) * 100) / 100
                  : undefined,
              pctAumentoMeta: anterior.pctAumentoMeta !== undefined ? anterior.pctAumentoMeta : linha.pctAumentoMeta,
            });
          } else {
            mapaLinhas.set(chave, { ...linha });
          }
        }
      }

      const linhasConsolidadas = Array.from(mapaLinhas.values());
      if (linhasConsolidadas.length === 0) {
        throw new Error('Nenhum dado válido de faturamento pôde ser extraído dos arquivos selecionados.');
      }

      const totalGeral = Math.round(linhasConsolidadas.reduce((acc, l) => acc + l.valorTotal, 0) * 100) / 100;
      const totalDinheiro = Math.round(linhasConsolidadas.reduce((acc, l) => acc + l.valorDinheiro, 0) * 100) / 100;
      const totalPix = Math.round(linhasConsolidadas.reduce((acc, l) => acc + l.valorPix, 0) * 100) / 100;
      const totalDebito = Math.round(linhasConsolidadas.reduce((acc, l) => acc + l.valorDebito, 0) * 100) / 100;
      const totalCredito = Math.round(linhasConsolidadas.reduce((acc, l) => acc + l.valorCredito, 0) * 100) / 100;
      const totalOutros = Math.round(linhasConsolidadas.reduce((acc, l) => acc + l.valorOutros, 0) * 100) / 100;
      const qtdReconhecidas = linhasConsolidadas.filter((l) => l.unidadeReconhecida).length;
      const qtdNaoReconhecidas = linhasConsolidadas.length - qtdReconhecidas;

      setResultadoPreviaPlanilha({
        linhas: linhasConsolidadas,
        totalGeral,
        totalDinheiro,
        totalPix,
        totalDebito,
        totalCredito,
        totalOutros,
        qtdReconhecidas,
        qtdNaoReconhecidas,
        periodoDetectado,
        mesDetectado,
        anoDetectado,
        tipoLayoutDetectado: tipoLayout,
        totalBrutoNominal: totalBrutoNominal > 0 ? totalBrutoNominal : totalGeral,
        totalAPagar: totalAPagar,
      });
    } catch (err: any) {
      console.error('Erro ao processar arquivo(s):', err);
      setErroPlanilha(err?.message || 'Erro inesperado ao ler a planilha.');
    } finally {
      setProcessandoPlanilha(false);
    }
  };

  const handleConfirmarImportacao = async () => {
    if (!resultadoPreviaPlanilha || resultadoPreviaPlanilha.linhas.length === 0) return;
    setSalvandoImportacao(true);
    try {
      const novosItens = converterLinhasParaItensFaturamento(
        resultadoPreviaPlanilha.linhas,
        anoSelecionado,
        mesSelecionado,
        nomeArquivoCarregado || 'relatorio_movimento.xlsx'
      );

      // Mesclagem inteligente: consolida e unifica preservando linhas de divisões distintas
      const mapaFinal = new Map<string, FaturamentoUnidadeMesItem>();
      if (faturamentoMensalEnvelope?.itens) {
        for (const it of faturamentoMensalEnvelope.itens) {
          const canonico = obterNomeCanonicoUnidade(it.unidadeNome);
          const chaveItem = it.divisaoId
            ? `${normalizarTexto(canonico)}__${it.divisaoId}`
            : normalizarTexto(canonico);
          mapaFinal.set(chaveItem, { ...it, unidadeNome: canonico });
        }
      }
      for (const it of novosItens) {
        const canonico = obterNomeCanonicoUnidade(it.unidadeNome);
        const chaveItem = it.divisaoId
          ? `${normalizarTexto(canonico)}__${it.divisaoId}`
          : normalizarTexto(canonico);
        mapaFinal.set(chaveItem, { ...it, unidadeNome: canonico });
      }
      const itensFinais = Array.from(mapaFinal.values());

      await salvarFaturamentoUnidadesMes(
        anoSelecionado,
        mesSelecionado,
        itensFinais,
        nomeArquivoCarregado || 'relatorio_movimento.xlsx'
      );

      // Sincroniza configurações de metas e referências da planilha no localStorage caso informadas
      let mapMetasAtualizado = { ...metasCustomizadas };
      let houveAtualizacaoMetas = false;
      const chavesMetasAlteradas: string[] = [];
      for (const it of novosItens) {
        if (
          it.pctAumentoMeta !== undefined ||
          it.metaPlanilha !== undefined ||
          it.faturamentoMesAnt !== undefined ||
          it.faturamentoAnoAnt !== undefined ||
          it.faturamentoMes2 !== undefined ||
          it.faturamentoMes3 !== undefined
        ) {
          const chave = it.divisaoId
            ? `${it.unidadeNome}__${it.divisaoId}_${anoSelecionado}_${mesSelecionado}`
            : `${it.unidadeNome}_${anoSelecionado}_${mesSelecionado}`;
          mapMetasAtualizado[chave] = {
            unidadeNome: it.unidadeNome,
            divisaoId: it.divisaoId,
            divisaoNome: it.divisaoNome,
            ano: anoSelecionado,
            mes: mesSelecionado,
            pctAumentoManual: it.pctAumentoMeta !== undefined ? it.pctAumentoMeta : mapMetasAtualizado[chave]?.pctAumentoManual,
            metaManual: it.metaPlanilha !== undefined ? it.metaPlanilha : mapMetasAtualizado[chave]?.metaManual,
            diasUteisManual: mapMetasAtualizado[chave]?.diasUteisManual,
          };
          chavesMetasAlteradas.push(chave);
          houveAtualizacaoMetas = true;
        }
      }
      if (houveAtualizacaoMetas) {
        setMetasCustomizadas(mapMetasAtualizado);
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(mapMetasAtualizado));
          }
        } catch { }
        await salvarMetasConfigUnidades(mapMetasAtualizado, chavesMetasAlteradas).catch((err) => {
          console.error('[FaturamentoUnidades] Erro ao sincronizar metas importadas com nuvem:', err);
        });
      }
      notificarSincronizacaoFaturamento();

      setModalImportacaoAberta(false);
      setResultadoPreviaPlanilha(null);
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `Faturamento de ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado} importado com sucesso! (${novosItens.length} unidades atualizadas, total de ${itensFinais.length} no mês)`,
      });
      await carregarDados();
    } catch (err: any) {
      console.error('Erro ao salvar faturamento importado:', err);
      setErroPlanilha(err?.message || 'Falha ao salvar faturamento.');
    } finally {
      setSalvandoImportacao(false);
    }
  };

  const handleSincronizarPlanilhaModelo = async () => {
    try {
      setCarregando(true);
      const res = sincronizarTodosMesesComPlanilhaModelo();
      try {
        const salvo = localStorage.getItem('financeiro_faturamento_metas_config');
        if (salvo) {
          const parsed = JSON.parse(salvo);
          setMetasCustomizadas(parsed);
          await salvarMetasConfigUnidades(parsed).catch((err) => {
            console.warn('[FaturamentoUnidades] Erro ao sincronizar metas com nuvem:', err);
          });
        }
      } catch { }
      notificarSincronizacaoFaturamento();
      await carregarDados();
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `${res.totalMesesSincronizados} meses de faturamento e metas (JAN/2025 a AGO/2026) sincronizados com sucesso da Planilha Modelo NFSYSTEM!`,
      });
    } catch (err: any) {
      console.error('Erro ao sincronizar com planilha modelo:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: `Erro ao sincronizar com a planilha modelo: ${err?.message || err}`,
      });
    } finally {
      setCarregando(false);
    }
  };

  // HANDLERS DE FATURAMENTO DIÁRIO (DIA A DIA)
  const handleArquivosDiariosSelecionados = async (arquivos: FileList | File[]) => {
    const files = Array.from(arquivos);
    if (!files.length) return;

    setProcessandoPlanilhaDiaria(true);
    setErroPlanilhaDiaria(null);

    try {
      const todosItensProcessados: LinhaPlanilhaDiariaProcessada[] = [];
      const nomesArquivos: string[] = [];
      let periodoDetectado: string | undefined;
      let totalBrutoNominal = 0;
      let totalAPagar = 0;
      let tipoLayoutDetectado: 'relatorio_movimento_diario' | 'colunas_com_data' | 'grade_dias' | 'tabela_simples_dia' = 'tabela_simples_dia';

      for (const file of files) {
        nomesArquivos.push(file.name);
        const res = await processarPlanilhaFaturamentoDiario(file, nomesUnidades, {
          anoPadrao: anoSelecionado,
          mesPadrao: mesSelecionado,
          dataReferenciaPadrao: dataReferenciaDiaria,
          unidadePadrao: unidadeFoco !== 'todas' ? unidadeFoco : undefined,
        });

        if (res.tipoLayoutDetectado === 'relatorio_movimento_diario') {
          tipoLayoutDetectado = 'relatorio_movimento_diario';
        } else if (tipoLayoutDetectado === 'tabela_simples_dia') {
          tipoLayoutDetectado = res.tipoLayoutDetectado;
        }

        if (res.periodoDetectado && !periodoDetectado) {
          periodoDetectado = res.periodoDetectado;
        }
        if (res.totalBrutoNominal) {
          totalBrutoNominal += res.totalBrutoNominal;
        }
        if (res.totalAPagar) {
          totalAPagar += res.totalAPagar;
        }

        if (res.linhas.length > 0) {
          todosItensProcessados.push(...res.linhas);
        }
      }

      if (todosItensProcessados.length === 0) {
        setErroPlanilhaDiaria(
          'Não foi possível identificar registros de faturamento diário válidos no(s) arquivo(s). Verifique se contém nomes de unidades e valores.'
        );
        return;
      }

      const totalGeral = Math.round(todosItensProcessados.reduce((acc, l) => acc + l.valorTotal, 0) * 100) / 100;
      const totalDinheiro = Math.round(todosItensProcessados.reduce((acc, l) => acc + (l.valorDinheiro || 0), 0) * 100) / 100;
      const totalPix = Math.round(todosItensProcessados.reduce((acc, l) => acc + (l.valorPix || 0), 0) * 100) / 100;
      const totalDebito = Math.round(todosItensProcessados.reduce((acc, l) => acc + (l.valorDebito || 0), 0) * 100) / 100;
      const totalCredito = Math.round(todosItensProcessados.reduce((acc, l) => acc + (l.valorCredito || 0), 0) * 100) / 100;
      const totalOutros = Math.round(todosItensProcessados.reduce((acc, l) => acc + (l.valorOutros || 0), 0) * 100) / 100;
      const diasEncontrados = Array.from(new Set(todosItensProcessados.map((l) => l.data))).sort();

      if (diasEncontrados.length === 1) {
        setDataReferenciaDiaria(diasEncontrados[0]);
      }

      const reconhecidasTotal = todosItensProcessados.filter((l) => l.unidadeReconhecida).length;
      const naoReconhecidasTotal = todosItensProcessados.length - reconhecidasTotal;

      setNomeArquivoDiarioCarregado(nomesArquivos.join(', '));
      setResultadoPreviaDiaria({
        linhas: todosItensProcessados,
        totalGeral,
        totalDinheiro,
        totalPix,
        totalDebito,
        totalCredito,
        totalOutros,
        qtdDiasDetectados: diasEncontrados.length,
        qtdUnidades: new Set(todosItensProcessados.map((l) => l.unidadeIdentificada)).size,
        dataDetectada: diasEncontrados[0],
        diasIdentificados: diasEncontrados,
        tipoLayoutDetectado,
        periodoDetectado,
        totalBrutoNominal: totalBrutoNominal > 0 ? totalBrutoNominal : totalGeral,
        totalAPagar,
        qtdReconhecidas: reconhecidasTotal,
        qtdNaoReconhecidas: naoReconhecidasTotal,
      });
    } catch (err: any) {
      console.error('Erro ao processar arquivo(s) de faturamento diário:', err);
      setErroPlanilhaDiaria(err?.message || 'Erro inesperado ao ler a planilha diária.');
    } finally {
      setProcessandoPlanilhaDiaria(false);
    }
  };

  const handleConfirmarImportacaoDiaria = async () => {
    if (!resultadoPreviaDiaria || resultadoPreviaDiaria.linhas.length === 0) return;
    setSalvandoImportacaoDiaria(true);
    try {
      const novosItens = converterLinhasParaItensFaturamentoDiario(
        resultadoPreviaDiaria.linhas,
        anoSelecionado,
        mesSelecionado,
        nomeArquivoDiarioCarregado || 'movimento_diario.xlsx'
      );

      // Agrupa os itens pela competência real de cada lançamento (ano e mês da sua data)
      const itensPorCompetencia = new Map<string, { ano: number; mes: number; itens: FaturamentoDiarioUnidadeItem[] }>();
      for (const it of novosItens) {
        const anoIt = it.ano || anoSelecionado;
        const mesIt = it.mes || mesSelecionado;
        const chaveComp = `${anoIt}-${mesIt}`;
        if (!itensPorCompetencia.has(chaveComp)) {
          itensPorCompetencia.set(chaveComp, { ano: anoIt, mes: mesIt, itens: [] });
        }
        itensPorCompetencia.get(chaveComp)!.itens.push(it);
      }

      for (const grupo of itensPorCompetencia.values()) {
        await salvarFaturamentoDiarioUnidadesMes(
          grupo.ano,
          grupo.mes,
          grupo.itens,
          nomeArquivoDiarioCarregado || 'movimento_diario.xlsx'
        );
      }
      notificarSincronizacaoFaturamento();

      setModalImportacaoDiariaAberta(false);
      setResultadoPreviaDiaria(null);
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `${novosItens.length} lançamento(s) diário(s) gravado(s) com sucesso nas metas e faturamento das unidades!`,
      });
      await carregarDados();
    } catch (err: any) {
      console.error('Erro ao salvar lançamentos diários:', err);
      setErroPlanilhaDiaria(err?.message || 'Falha ao gravar os lançamentos diários.');
    } finally {
      setSalvandoImportacaoDiaria(false);
    }
  };

  const handleLimparFaturamentoDiario = async () => {
    if (
      !confirm(
        `Deseja realmente excluir todos os lançamentos diários importados em ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado}?`
      )
    ) {
      return;
    }
    try {
      setFaturamentoDiarioEnvelope({ ano: anoSelecionado, mes: mesSelecionado, itens: [] });
      await limparFaturamentoDiarioMes(anoSelecionado, mesSelecionado);
      notificarSincronizacaoFaturamento();
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'Lançamentos diários removidos com sucesso!',
      });
      await carregarDados();
    } catch (err: any) {
      console.error('Erro ao limpar lançamentos diários:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: `Erro ao limpar faturamento diário: ${err?.message || err}`,
      });
    }
  };

  const handleRemoverDiaFaturamentoDiario = async (dia: number, unidadeNome?: string) => {
    try {
      setFaturamentoDiarioEnvelope((prev) => {
        if (!prev) return null;
        const filtrados = prev.itens.filter((it) => {
          if (it.dia === dia) {
            if (unidadeNome) {
              return it.unidadeNome.trim().toLowerCase() !== unidadeNome.trim().toLowerCase();
            }
            return false;
          }
          return true;
        });
        return { ...prev, itens: filtrados };
      });
      await removerFaturamentoDiarioDia(anoSelecionado, mesSelecionado, dia, unidadeNome);
      notificarSincronizacaoFaturamento();
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `Lançamento do dia ${String(dia).padStart(2, '0')} removido com sucesso!`,
      });
      await carregarDados();
    } catch (err: any) {
      console.error('Erro ao remover lançamento do dia:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: `Erro ao remover dia: ${err?.message || err}`,
      });
    }
  };

  // Conversão numérica resiliente para inputs com vírgula ou ponto (padrão brasileiro)
  const converterStringParaNumero = (valor: any): number => {
    if (typeof valor === 'number') return isNaN(valor) ? 0 : valor;
    if (!valor) return 0;
    const limpo = String(valor).trim().replace(/\s+/g, '').replace('R$', '');
    if (limpo.includes(',') && limpo.includes('.')) {
      if (limpo.lastIndexOf(',') > limpo.lastIndexOf('.')) {
        return parseFloat(limpo.replace(/\./g, '').replace(',', '.')) || 0;
      } else {
        return parseFloat(limpo.replace(/,/g, '')) || 0;
      }
    }
    if (limpo.includes(',')) {
      return parseFloat(limpo.replace(',', '.')) || 0;
    }
    return parseFloat(limpo) || 0;
  };

  // Normalização inteligente de bases especiais (PASC, Médico, Prefeitura)
  // Aceita formatos com vírgula (9.558,20 ou 9558,20), ponto (9558.20) ou inteiros sem pontuação (955820)
  const normalizarBaseEspecial = (valor: any, _faturamentoRef?: number): number => {
    if (typeof valor === 'number') {
      return isNaN(valor) ? 0 : valor;
    }
    if (!valor) return 0;
    const str = String(valor).trim().replace(/\s+/g, '').replace('R$', '');
    if (!str) return 0;

    return converterStringParaNumero(str);
  };

  // Localização resiliente da regra de comissão com múltiplos fallbacks de normalização
  const localizarRegraComissao = (
    regras: MapaRegrasComissao | null | undefined,
    unidadeNome: string,
    divisaoId?: string,
    colaboradorId?: string
  ): RegraComissaoUnidade => {
    if (!regras) return REGRA_COMISSAO_PADRAO;
    const canonicoU = obterNomeCanonicoUnidade(unidadeNome);
    const normCanonico = normalizarTexto(canonicoU);
    const normU = normalizarTexto(unidadeNome);
    const lowerTrimU = (unidadeNome || '').trim().toLowerCase();
    const lowerCanonico = canonicoU.trim().toLowerCase();

    const chavesParaTentar = [
      obterChaveComissao(unidadeNome, divisaoId, colaboradorId),
      obterChaveComissao(canonicoU, divisaoId, colaboradorId),
      colaboradorId ? `${normCanonico}__colab_${colaboradorId}` : normCanonico,
      colaboradorId ? `${normU}__colab_${colaboradorId}` : normU,
      colaboradorId ? `${lowerCanonico}__colab_${colaboradorId}` : lowerCanonico,
      colaboradorId ? `${lowerTrimU}__colab_${colaboradorId}` : lowerTrimU,
      divisaoId ? `${normCanonico}__${divisaoId}` : normCanonico,
      divisaoId ? `${normU}__${divisaoId}` : normU,
      divisaoId ? `${lowerCanonico}__${divisaoId}` : lowerCanonico,
      divisaoId ? `${lowerTrimU}__${divisaoId}` : lowerTrimU,
    ];

    if (divisaoId && colaboradorId) {
      chavesParaTentar.push(
        `${normCanonico}__${divisaoId}__colab_${colaboradorId}`,
        `${normU}__${divisaoId}__colab_${colaboradorId}`,
        `${lowerCanonico}__${divisaoId}__colab_${colaboradorId}`
      );
    }

    if (divisaoId && !colaboradorId) {
      chavesParaTentar.push(
        obterChaveComissao(unidadeNome),
        obterChaveComissao(canonicoU),
        normCanonico,
        normU,
        lowerCanonico
      );
    }

    for (const ch of chavesParaTentar) {
      if (regras[ch]) {
        return regras[ch];
      }
    }

    return REGRA_COMISSAO_PADRAO;
  };

  // Obtém divisões de metas disponíveis para a unidade a partir de dadosFaturamento ou de configUnidades
  const obterDivisoesDisponiveisUnidade = useCallback(
    (uNome: string): Array<{
      id: string;
      nome: string;
      meta?: number;
      faturamento?: number;
    }> => {
      const uCanonico = obterNomeCanonicoUnidade(uNome);
      const norm = normalizarTexto(uCanonico);
      const cfgU = configUnidades[norm];

      // 1. Tentar pegar de dadosFaturamento.unidadesStats se já calculado
      const statsDivisoes = (dadosFaturamento?.unidadesStats || []).filter(
        (s) =>
          (normalizarTexto(s.unidade) === norm ||
            normalizarTexto(obterNomeCanonicoUnidade(s.unidade)) === norm) &&
          Boolean(s.divisaoId)
      );

      if (statsDivisoes.length > 1) {
        return statsDivisoes.map((s, idx) => ({
          id: s.divisaoId || `div_${idx + 1}`,
          nome: s.divisaoNome || (idx === 0 ? 'Geral / Base' : `Divisão ${idx + 1}`),
          meta: s.meta,
          faturamento: s.faturamentoAtual,
        }));
      }

      // 2. Tentar pegar de configUnidades
      if (
        cfgU &&
        cfgU.qtdDivisoes &&
        cfgU.qtdDivisoes > 1 &&
        Array.isArray(cfgU.divisoes) &&
        cfgU.divisoes.length > 0
      ) {
        return cfgU.divisoes.map((d, idx) => ({
          id: d.id || `div_${idx + 1}`,
          nome: d.nome || (idx === 0 ? 'Geral / Base' : `Atendente ${idx}`),
        }));
      }

      return [];
    },
    [configUnidades, dadosFaturamento?.unidadesStats]
  );

  // Processamento e Consolidação do Painel de Comissões
  const dadosComissoes = useMemo(() => {
    let totalPagoGeral = 0;
    let totalSalarioBaseGeral = 0;
    let totalPortoSeguroGeral = 0;
    let totalAjudaCustoGeral = 0;
    let totalBonusMetaGeral = 0;
    let totalBonusMetaPadraoGeral = 0;
    let totalBonusMetaFaixasGeral = 0;
    let totalBonusFaturamentoGeral = 0;
    let totalComissaoHojeGeral = 0;
    let totalComissoesEspeciaisGeral = 0;
    let totalSupervisorGeral = 0;

    let qtdUnidadesBonificadas = 0;
    let qtdPortoSeguroAtivo = 0;
    let totalPrevisaoSalarioMetaGeral = 0;

    const lista: Array<(typeof dadosFaturamento.unidadesStats)[0] & {
      colaboradorId?: string;
      nomeColaborador?: string;
      cargoColaborador?: string;
      chaveComissao: string;
      regra: RegraComissaoUnidade;
      calc: ResultadoCalculoComissao;
      calcPrevisto?: ResultadoCalculoComissao;
    }> = [];

    dadosFaturamento.unidadesStats
      .filter((u) => u.temFaturamento || u.temMeta)
      .forEach((u) => {
        const chaveUnidadeColab = obterChaveUnidadeColaborador(u.unidade, u.divisaoId);
        const canonicoU = obterNomeCanonicoUnidade(u.unidade);
        const normCanonico = normalizarTexto(canonicoU);
        const normUnidade = normalizarTexto(u.unidade);
        const chaveDivCanonico = u.divisaoId ? `${normCanonico}__${u.divisaoId}` : normCanonico;
        const chaveDivUnidade = u.divisaoId ? `${normUnidade}__${u.divisaoId}` : normUnidade;

        const cfgColab =
          configColaboradores[chaveUnidadeColab] ||
          configColaboradores[chaveDivCanonico] ||
          configColaboradores[chaveDivUnidade] ||
          configColaboradores[normCanonico] ||
          configColaboradores[normUnidade] ||
          configColaboradores[(u.unidade || '').trim().toLowerCase()] ||
          configColaboradores[canonicoU.trim().toLowerCase()];

        const colaboradoresAtivos = (cfgColab?.colaboradores || []).filter((c) => c.ativo !== false);

        // Determina os colaboradores elegíveis para esta linha de faturamento/divisão
        let colaboradoresParaEstaLinha: ColaboradorComissaoConfig[] = [];
        if (cfgColab?.separarPorColaboradores && colaboradoresAtivos.length > 0) {
          if (u.divisaoId) {
            const temColabComDivisao = colaboradoresAtivos.some((c) => Boolean(c.divisaoId));
            if (temColabComDivisao) {
              // Se há colaboradores alocados especificamente a divisões, filtra os vinculados a esta divisaoId
              // e os que não têm divisaoId definida (gerais/compartilhados)
              colaboradoresParaEstaLinha = colaboradoresAtivos.filter(
                (c) => c.divisaoId === u.divisaoId || !c.divisaoId
              );
            } else {
              // Compatibilidade: nenhum colaborador tem divisaoId explicitamente definida
              colaboradoresParaEstaLinha = colaboradoresAtivos;
            }
          } else {
            // Unidade sem divisão de metas
            colaboradoresParaEstaLinha = colaboradoresAtivos;
          }

          // A unidade está separada por colaboradores, mas nenhum deles está vinculado a esta divisão.
          // Como divisões são a mesma unidade (só o faturamento muda), não gera linha avulsa da divisão
          // na tabela de comissões — a comissão fica apenas com os colaboradores vinculados.
          if (colaboradoresParaEstaLinha.length === 0) {
            return;
          }
        }

        const isUnidadeInativa = u.visivelNoFaturamento === false || Boolean(u.isCadastradaInativa);
        const isUnidadeAtiva = !isUnidadeInativa;

        const resumoPrefeituras = calcularPagamentosPrefeiturasPorUnidadeMes(
          u.unidade,
          anoSelecionado,
          mesSelecionado,
          faturamentosPrefeituras,
          vinculosPrefeituras
        );

        const aplicarPrefeiturasNaRegra = (regraOriginal: RegraComissaoUnidade): RegraComissaoUnidade => {
          const competenciaAtual = `${anoSelecionado}-${String(mesSelecionado).padStart(2, '0')}`;
          const temListaExplicitaSalva = Array.isArray(regraOriginal.comissoesEspeciais);
          const r: RegraComissaoUnidade = {
            ...sanitizarRegraComissaoEspeciaisParaMes(regraOriginal, anoSelecionado, mesSelecionado),
          };
          const temVinculo =
            Array.isArray(resumoPrefeituras?.prefeiturasVinculadas) &&
            resumoPrefeituras.prefeiturasVinculadas.length > 0;

          // Se a unidade possui prefeituras vinculadas ou pagamentos registrados no mês
          if (temVinculo || resumoPrefeituras.totalPago > 0) {
            const listaEsp = Array.isArray(r.comissoesEspeciais) ? [...r.comissoesEspeciais] : [];
            const idxPref = listaEsp.findIndex(
              (e) =>
                e.categoria === 'prefeitura' ||
                e.id === 'esp_prefeitura' ||
                e.id?.startsWith('esp_pref_') ||
                e.nome?.toLowerCase().includes('prefeitura')
            );

            const nomePref =
              resumoPrefeituras.prefeiturasDetalhadas.map((p) => p.prefeitura).join(', ') ||
              resumoPrefeituras.prefeiturasVinculadas.join(', ') ||
              'Prefeitura';

            if (idxPref >= 0) {
              const itemPref = listaEsp[idxPref];
              const isAutoOuSemCompetenciaAtual = Boolean(
                itemPref.id?.startsWith('esp_pref_auto_') ||
                itemPref.competenciaBase !== competenciaAtual ||
                !regraOriginal._atualizadoEm
              );
              const baseManualSalva = Number(itemPref.base) || 0;
              const baseEfetiva =
                resumoPrefeituras.totalPago > 0
                  ? (!isAutoOuSemCompetenciaAtual && baseManualSalva > 0 ? baseManualSalva : resumoPrefeituras.totalPago)
                  : (isAutoOuSemCompetenciaAtual ? 0 : baseManualSalva);

              listaEsp[idxPref] = {
                ...itemPref,
                nome: itemPref.nome?.trim() ? itemPref.nome : nomePref,
                percentual: itemPref.percentual ?? r.comissaoPrefeituraPercentual ?? 5.0,
                base: baseEfetiva,
              };
              r.comissoesEspeciais = listaEsp;
              r.comissaoPrefeituraBase = baseEfetiva;
              if (!r.comissaoPrefeituraPercentual) {
                r.comissaoPrefeituraPercentual = listaEsp[idxPref].percentual || 5.0;
              }
            } else if (resumoPrefeituras.totalPago > 0 && !temListaExplicitaSalva) {
              if (!r.comissaoPrefeituraPercentual) {
                r.comissaoPrefeituraPercentual = 5.0;
              }
              r.comissaoPrefeituraBase = resumoPrefeituras.totalPago;
              listaEsp.push({
                id: `esp_pref_auto_${u.unidade}`,
                categoria: 'prefeitura',
                nome: nomePref,
                percentual: r.comissaoPrefeituraPercentual || 5.0,
                base: resumoPrefeituras.totalPago,
                competenciaBase: competenciaAtual,
              });
              r.comissoesEspeciais = listaEsp;
            } else if (temListaExplicitaSalva) {
              // O usuário salvou explicitamente a lista sem contrato de prefeitura: respeita a remoção
              r.comissoesEspeciais = listaEsp;
              r.comissaoPrefeituraBase = 0;
            } else {
              r.comissaoPrefeituraBase = resumoPrefeituras.totalPago;
            }
          } else {
            // Unidade sem vínculo com prefeitura: se tiver item automático de prefeitura de meses anteriores, zera a base
            if (Array.isArray(r.comissoesEspeciais)) {
              let alterou = false;
              const novas = r.comissoesEspeciais.map((esp) => {
                if (esp.id?.startsWith('esp_pref_auto_')) {
                  alterou = true;
                  return { ...esp, base: 0 };
                }
                return esp;
              });
              if (alterou) {
                r.comissoesEspeciais = novas;
                r.comissaoPrefeituraBase = 0;
              }
            }
          }
          return r;
        };

        if (cfgColab?.separarPorColaboradores && colaboradoresParaEstaLinha.length > 0) {
          // Desmembra a unidade em linhas individuais para cada colaborador cadastrado
          colaboradoresParaEstaLinha.forEach((colab) => {
            const chave = obterChaveComissao(u.unidade, u.divisaoId, colab.id);
            const regraEncontrada = localizarRegraComissao(regrasComissao, u.unidade, u.divisaoId, colab.id);
            const isSupervisorColab = colab.tipoFuncao === 'supervisor' || colab.cargo?.toLowerCase().includes('supervisor');
            const pBateuSup = colab.supervisorPercentualBateuMeta !== undefined
              ? Number(colab.supervisorPercentualBateuMeta)
              : regraEncontrada.supervisorPercentualBateuMeta !== undefined
                ? Number(regraEncontrada.supervisorPercentualBateuMeta)
                : 1.0;
            const pNaoBateuSup = colab.supervisorPercentualNaoBateuMeta !== undefined
              ? Number(colab.supervisorPercentualNaoBateuMeta)
              : regraEncontrada.supervisorPercentualNaoBateuMeta !== undefined
                ? Number(regraEncontrada.supervisorPercentualNaoBateuMeta)
                : 0.5;

            const ehMatrizUnidade = isUnidadeMatriz(u.unidade);
            const regraBase: RegraComissaoUnidade = {
              ...regraEncontrada,
              nomeColaborador: regraEncontrada.nomeColaborador || colab.nome,
              cargoColaborador: (ehMatrizUnidade && isSupervisorColab)
                ? (colab.cargo || 'Supervisor de Vendas')
                : (regraEncontrada.cargoColaborador || colab.cargo),
              ...(ehMatrizUnidade && isSupervisorColab
                ? {
                  supervisorVendasAtivo: true,
                  supervisorPercentualBateuMeta: pBateuSup,
                  supervisorPercentualNaoBateuMeta: pNaoBateuSup,
                }
                : !ehMatrizUnidade
                  ? { supervisorVendasAtivo: false }
                  : {}),
            };
            const regra = aplicarPrefeiturasNaRegra(regraBase);
            if (!ehMatrizUnidade) {
              regra.supervisorVendasAtivo = false;
              regra.supervisorValorTotal = 0;
              regra.supervisorDetalhes = undefined;
            } else if (regra.supervisorVendasAtivo) {
              const apuracaoSup = calcularApuracaoSupervisorVendas(
                dadosFaturamento.unidadesStats.filter((st) => st.visivelNoFaturamento !== false && !st.isCadastradaInativa),
                regra.supervisorPercentualBateuMeta ?? 1,
                regra.supervisorPercentualNaoBateuMeta ?? 0.5
              );
              regra.supervisorValorTotal = apuracaoSup.totalComissao;
              regra.supervisorDetalhes = apuracaoSup.itens;
            }
            const bateuApurado = u.temMeta && u.meta > 0 ? u.faturamentoAtual >= (u.meta - 0.009) : Boolean(u.metaBatida);
            const calc: ResultadoCalculoComissao = calcularComissaoUnidade(
              u.unidade,
              u.divisaoId,
              u.divisaoNome,
              u.meta,
              u.faturamentoAtual,
              bateuApurado,
              regra
            );

            const fatPrevisto = u.temMeta && u.meta > 0 ? Math.max(u.meta, u.faturamentoAtual) : u.faturamentoAtual;
            const calcPrevisto: ResultadoCalculoComissao = calcularComissaoUnidade(
              u.unidade,
              u.divisaoId,
              u.divisaoNome,
              u.meta,
              fatPrevisto,
              true,
              regra
            );

            if (isUnidadeAtiva) {
              totalPagoGeral += calc.valorFinal;
              totalSalarioBaseGeral += (calc.salarioBaseValor || 0);
              totalPortoSeguroGeral += calc.portoSeguroValor;
              totalAjudaCustoGeral += calc.ajudaCustoValor;
              totalBonusMetaGeral += calc.bonusMetaValor;
              totalBonusMetaPadraoGeral += (calc.bonusMetaPadraoValor || 0);
              totalBonusMetaFaixasGeral += (calc.bonusMetaFaixasValor || 0);
              totalBonusFaturamentoGeral += calc.bonusFaturamentoValor;
              totalComissaoHojeGeral += calc.comissaoHojeValor;
              totalComissoesEspeciaisGeral +=
                calc.comissoesEspeciaisTotal !== undefined
                  ? calc.comissoesEspeciaisTotal
                  : calc.comissaoPascValor + calc.comissaoMedicoValor + calc.comissaoPrefeituraValor;
              totalSupervisorGeral += calc.supervisorValorTotal || 0;

              if (calc.bateuMeta && (calc.bonusMetaValor > 0 || calc.bonusFaturamentoValor > 0)) {
                qtdUnidadesBonificadas++;
              }
              if (calc.portoSeguroAtivo) {
                qtdPortoSeguroAtivo++;
              }
            }

            if (isUnidadeAtiva) {
              totalPrevisaoSalarioMetaGeral += calcPrevisto.valorFinal;
            }

            lista.push({
              ...u,
              identificadorUnico: `${u.identificadorUnico}__colab_${colab.id}`,
              colaboradorId: colab.id,
              nomeColaborador: colab.nome,
              cargoColaborador: isSupervisorColab ? (colab.cargo || 'Supervisor de Vendas') : (colab.cargo || colab.nome),
              chaveComissao: chave,
              regra,
              calc,
              calcPrevisto,
            });
          });
        } else {
          // Linha padrão da unidade / divisão
          const ehMatrizLinha = isUnidadeMatriz(u.unidade);
          const chave = obterChaveComissao(u.unidade, u.divisaoId);
          const regraOriginal = localizarRegraComissao(regrasComissao, u.unidade, u.divisaoId);
          const regra = aplicarPrefeiturasNaRegra(regraOriginal);
          if (!ehMatrizLinha) {
            regra.supervisorVendasAtivo = false;
            regra.supervisorValorTotal = 0;
            regra.supervisorDetalhes = undefined;
          } else if (regra.supervisorVendasAtivo) {
            const apuracaoSup = calcularApuracaoSupervisorVendas(
              dadosFaturamento.unidadesStats.filter((st) => st.visivelNoFaturamento !== false && !st.isCadastradaInativa),
              regra.supervisorPercentualBateuMeta ?? 1,
              regra.supervisorPercentualNaoBateuMeta ?? 0.5
            );
            regra.supervisorValorTotal = apuracaoSup.totalComissao;
            regra.supervisorDetalhes = apuracaoSup.itens;
          }
          const bateuApurado = u.temMeta && u.meta > 0 ? u.faturamentoAtual >= (u.meta - 0.009) : Boolean(u.metaBatida);
          const calc: ResultadoCalculoComissao = calcularComissaoUnidade(
            u.unidade,
            u.divisaoId,
            u.divisaoNome,
            u.meta,
            u.faturamentoAtual,
            bateuApurado,
            regra
          );

          const fatPrevisto = u.temMeta && u.meta > 0 ? Math.max(u.meta, u.faturamentoAtual) : u.faturamentoAtual;
          const calcPrevisto: ResultadoCalculoComissao = calcularComissaoUnidade(
            u.unidade,
            u.divisaoId,
            u.divisaoNome,
            u.meta,
            fatPrevisto,
            true,
            regra
          );

          if (isUnidadeAtiva) {
            totalPagoGeral += calc.valorFinal;
            totalSalarioBaseGeral += (calc.salarioBaseValor || 0);
            totalPortoSeguroGeral += calc.portoSeguroValor;
            totalAjudaCustoGeral += calc.ajudaCustoValor;
            totalBonusMetaGeral += calc.bonusMetaValor;
            totalBonusMetaPadraoGeral += (calc.bonusMetaPadraoValor || 0);
            totalBonusMetaFaixasGeral += (calc.bonusMetaFaixasValor || 0);
            totalBonusFaturamentoGeral += calc.bonusFaturamentoValor;
            totalComissaoHojeGeral += calc.comissaoHojeValor;
            totalComissoesEspeciaisGeral +=
              calc.comissoesEspeciaisTotal !== undefined
                ? calc.comissoesEspeciaisTotal
                : calc.comissaoPascValor + calc.comissaoMedicoValor + calc.comissaoPrefeituraValor;
            totalSupervisorGeral += calc.supervisorValorTotal || 0;

            if (calc.bateuMeta && (calc.bonusMetaValor > 0 || calc.bonusFaturamentoValor > 0)) {
              qtdUnidadesBonificadas++;
            }
            if (calc.portoSeguroAtivo) {
              qtdPortoSeguroAtivo++;
            }
          }

          if (isUnidadeAtiva) {
            totalPrevisaoSalarioMetaGeral += calcPrevisto.valorFinal;
          }

          lista.push({
            ...u,
            chaveComissao: chave,
            regra,
            calc,
            calcPrevisto,
          });
        }
      });

    return {
      lista,
      totalPagoGeral,
      totalSalarioBaseGeral,
      totalPortoSeguroGeral,
      totalAjudaCustoGeral,
      totalBonusMetaGeral,
      totalBonusMetaPadraoGeral,
      totalBonusMetaFaixasGeral,
      totalBonusFaturamentoGeral,
      totalComissaoHojeGeral,
      totalComissoesEspeciaisGeral,
      totalSupervisorGeral,
      totalPrevisaoSalarioMetaGeral,

      qtdUnidadesBonificadas,
      qtdPortoSeguroAtivo,
      totalUnidadesComissao: lista.filter((it) => it.visivelNoFaturamento !== false && !it.isCadastradaInativa).length,
    };
  }, [
    dadosFaturamento.unidadesStats,
    regrasComissao,
    configColaboradores,
    faturamentosPrefeituras,
    vinculosPrefeituras,
    anoSelecionado,
    mesSelecionado,
  ]);

  const comissoesFiltradas = useMemo(() => {
    return dadosComissoes.lista.filter((item) => {
      if (!mostrarOcultasNaTabela && (item.visivelNoFaturamento === false || item.isCadastradaInativa)) {
        return false;
      }
      if (termoBuscaComissao.trim()) {
        const t = termoBuscaComissao.toLowerCase().trim();
        const nomeCompleto = `${item.unidade} ${item.divisaoNome || ''} ${item.nomeColaborador || ''} ${item.cargoColaborador || ''}`.toLowerCase();
        if (!nomeCompleto.includes(t)) return false;
      }
      if (filtroComissao === 'bonificadas') {
        return item.calc.bateuMeta && (item.calc.bonusMetaValor > 0 || item.calc.bonusFaturamentoValor > 0);
      }
      if (filtroComissao === 'porto_seguro') {
        return item.calc.portoSeguroAtivo;
      }
      if (filtroComissao === 'ajuda_custo') {
        return item.calc.ajudaCustoValor > 0;
      }
      return true;
    });
  }, [dadosComissoes.lista, termoBuscaComissao, filtroComissao, mostrarOcultasNaTabela]);

  const handleAbrirModalComissao = (item: (typeof dadosComissoes.lista)[0]) => {
    const planosAtuais = obterPlanosSaudeCadastrados();
    setPlanosSaudeCadastrados(planosAtuais);
    void obterPlanosSaudeCadastradosRemoto()
      .then((listaRemota) => {
        if (isMountedRef.current && Array.isArray(listaRemota)) {
          setPlanosSaudeCadastrados(listaRemota);
        }
      })
      .catch(() => { });

    const regraLimpaMes = sanitizarRegraComissaoEspeciaisParaMes(
      item.regra,
      anoSelecionado,
      mesSelecionado
    );
    const bateu = item.temMeta && item.meta > 0 ? item.faturamentoAtual >= (item.meta - 0.009) : Boolean(item.metaBatida);
    const valorGarantia = regraLimpaMes.salarioBase ?? regraLimpaMes.portoSeguroValor ?? regraLimpaMes.portoSeguro ?? 0;
    const isDesativado = Boolean(
      regraLimpaMes.desativarPortoSeguro ||
      (regraLimpaMes.salarioBase === 0 && regraLimpaMes.portoSeguroValor === 0 && regraLimpaMes.portoSeguro === 0)
    );

    setModalComissaoAberta({
      unidadeNome: item.unidade,
      divisaoId: item.divisaoId,
      divisaoNome: item.divisaoNome,
      colaboradorId: item.colaboradorId,
      nomeColaborador: item.nomeColaborador || regraLimpaMes.nomeColaborador,
      cargoColaborador: item.cargoColaborador || regraLimpaMes.cargoColaborador,
      salarioBase: String(valorGarantia),
      meta: item.meta,
      faturamentoAtual: item.faturamentoAtual,
      metaBatida: bateu,
      faturamentoMesAnt: item.faturamentoMesAnt,
      faturamentoMes2: item.faturamentoMes2,
      faturamentoMes3: item.faturamentoMes3,
      desativarPortoSeguro: isDesativado,
      portoSeguro: String(valorGarantia),
      ajudaCusto: String(regraLimpaMes.ajudaCustoValor ?? regraLimpaMes.ajudaCusto ?? 0),
      bonusMetaPercentual: String(regraLimpaMes.bonusMetaPercentual ?? 1),
      bonusMetaPercentualNaoBateuMeta: String(regraLimpaMes.bonusMetaPercentualNaoBateuMeta ?? 0),
      bonusMetaBaseCalculo: regraLimpaMes.bonusMetaBaseCalculo || 'meta',
      bonusMetaBaseCalculoNaoBateu: regraLimpaMes.bonusMetaBaseCalculoNaoBateu || 'meta',
      bonusMetaFaixas: Array.isArray(regraLimpaMes.bonusMetaFaixas) ? [...regraLimpaMes.bonusMetaFaixas] : [],
      bonusMetaFormula: regraLimpaMes.bonusMetaFormula || item.calc.bonusMetaFormula || '',
      bonusFaturamentoValor: String(regraLimpaMes.bonusFaturamentoValor ?? 0),
      bonusFaturamentoThreshold: String(regraLimpaMes.bonusFaturamentoThreshold ?? 0),
      usarFaixasBonusFaturamento: false,
      comissaoHojePercentual: String(regraLimpaMes.comissaoHojePercentual ?? 0),
      comissaoHojeFormula: regraLimpaMes.comissaoHojeFormula || item.calc.comissaoHojeFormula || '',
      comissaoHojeFaixas: Array.isArray(regraLimpaMes.comissaoHojeFaixas) ? [...regraLimpaMes.comissaoHojeFaixas] : [],
      comissoesEspeciais: (() => {
        const resumoPrefModal = calcularPagamentosPrefeiturasPorUnidadeMes(
          item.unidade,
          anoSelecionado,
          mesSelecionado,
          faturamentosPrefeituras,
          vinculosPrefeituras
        );
        const temVinculoModal =
          Array.isArray(resumoPrefModal?.prefeiturasVinculadas) &&
          resumoPrefModal.prefeiturasVinculadas.length > 0;

        const competenciaModal = `${anoSelecionado}-${String(mesSelecionado).padStart(2, '0')}`;
        if (Array.isArray(regraLimpaMes.comissoesEspeciais)) {
          const listaEsp = regraLimpaMes.comissoesEspeciais.map((esp) => {
            let baseNum = normalizarBaseEspecial(esp.base, item.faturamentoAtual);
            const isPref =
              esp.categoria === 'prefeitura' ||
              esp.id === 'esp_prefeitura' ||
              esp.id?.startsWith('esp_pref_') ||
              esp.nome?.toLowerCase().includes('prefeitura');

            const isAutoOuSemEdicaoManualMes = Boolean(
              esp.id?.startsWith('esp_pref_auto_') ||
              esp.competenciaBase !== competenciaModal ||
              !regraLimpaMes._atualizadoEm
            );

            if (isPref) {
              if (resumoPrefModal.totalPago > 0) {
                if (isAutoOuSemEdicaoManualMes || baseNum === 0) {
                  baseNum = resumoPrefModal.totalPago;
                }
              } else if (temVinculoModal && isAutoOuSemEdicaoManualMes) {
                baseNum = 0;
              } else if (esp.id?.startsWith('esp_pref_auto_')) {
                baseNum = 0;
              }
            }

            const nomeVinculoPref =
              resumoPrefModal.prefeiturasDetalhadas.map((p) => p.prefeitura).join(', ') ||
              resumoPrefModal.prefeiturasVinculadas.join(', ') ||
              'Prefeitura';
            const nomePadraoPref = !esp.nome || esp.nome.trim().toLowerCase() === 'prefeitura';

            return {
              id: esp.id || `esp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              categoria: esp.categoria || 'plano_saude',
              nome:
                isPref && temVinculoModal && nomePadraoPref
                  ? nomeVinculoPref
                  : (esp.nome || 'PASC'),
              percentual: String(esp.percentual ?? 5),
              base: garantirMascaraMoeda(baseNum),
            };
          });

          // Só adiciona automaticamente contrato de prefeitura se a regra ainda não foi editada/salva manualmente pelo usuário
          if (
            !regraLimpaMes._atualizadoEm &&
            resumoPrefModal.totalPago > 0 &&
            !listaEsp.some((esp) => esp.categoria === 'prefeitura')
          ) {
            listaEsp.push({
              id: 'esp_prefeitura',
              categoria: 'prefeitura' as const,
              nome:
                resumoPrefModal.prefeiturasDetalhadas.map((p) => p.prefeitura).join(', ') ||
                resumoPrefModal.prefeiturasVinculadas.join(', ') ||
                'Prefeitura',
              percentual: String(regraLimpaMes.comissaoPrefeituraPercentual ?? 5),
              base: garantirMascaraMoeda(resumoPrefModal.totalPago),
            });
          }
          return listaEsp;
        }

        const pascBaseNum = normalizarBaseEspecial(regraLimpaMes.comissaoPascBase, item.faturamentoAtual);
        const medBaseNum = normalizarBaseEspecial(regraLimpaMes.comissaoMedicoBase, item.faturamentoAtual);
        let prefBaseNum = normalizarBaseEspecial(regraLimpaMes.comissaoPrefeituraBase, item.faturamentoAtual);
        if (temVinculoModal || resumoPrefModal.totalPago > 0) {
          prefBaseNum = resumoPrefModal.totalPago;
        }
        const planoInicialPadrao =
          planosAtuais.find((p) => p.trim().toLowerCase() === 'pasc') ||
          planosAtuais[0] ||
          '';
        return [
          {
            id: 'esp_pasc',
            categoria: 'plano_saude' as const,
            nome: planoInicialPadrao,
            percentual: String(regraLimpaMes.comissaoPascPercentual ?? 5),
            base: garantirMascaraMoeda(pascBaseNum),
          },
          {
            id: 'esp_medico',
            categoria: 'medico' as const,
            nome: 'Médico Parceiro',
            percentual: String(regraLimpaMes.comissaoMedicoPercentual ?? 5),
            base: garantirMascaraMoeda(medBaseNum),
          },
          {
            id: 'esp_prefeitura',
            categoria: 'prefeitura' as const,
            nome:
              resumoPrefModal.prefeiturasDetalhadas.map((p) => p.prefeitura).join(', ') ||
              resumoPrefModal.prefeiturasVinculadas.join(', ') ||
              'Prefeitura',
            percentual: String(regraLimpaMes.comissaoPrefeituraPercentual ?? 5),
            base: garantirMascaraMoeda(prefBaseNum),
          },
        ];
      })(),
      comissaoPascPercentual: String(regraLimpaMes.comissaoPascPercentual ?? 5),
      comissaoPascBase: garantirMascaraMoeda(
        normalizarBaseEspecial(regraLimpaMes.comissaoPascBase, item.faturamentoAtual)
      ),
      comissaoMedicoPercentual: String(regraLimpaMes.comissaoMedicoPercentual ?? 5),
      comissaoMedicoBase: garantirMascaraMoeda(
        normalizarBaseEspecial(regraLimpaMes.comissaoMedicoBase, item.faturamentoAtual)
      ),
      comissaoPrefeituraPercentual: String(regraLimpaMes.comissaoPrefeituraPercentual ?? 5),
      comissaoPrefeituraBase: (() => {
        const resumoPrefModal = calcularPagamentosPrefeiturasPorUnidadeMes(
          item.unidade,
          anoSelecionado,
          mesSelecionado,
          faturamentosPrefeituras,
          vinculosPrefeituras
        );
        const temVinculoModal =
          Array.isArray(resumoPrefModal?.prefeiturasVinculadas) &&
          resumoPrefModal.prefeiturasVinculadas.length > 0;
        if (temVinculoModal || resumoPrefModal.totalPago > 0) {
          return garantirMascaraMoeda(resumoPrefModal.totalPago);
        }
        const b = normalizarBaseEspecial(regraLimpaMes.comissaoPrefeituraBase, item.faturamentoAtual);
        if (b > 0) return garantirMascaraMoeda(b);
        return '0,00';
      })(),
      descontoToxicologicoAtivo: Boolean(regraLimpaMes.descontoToxicologicoAtivo),
      toxicologicoPrecoUnitario: regraLimpaMes.toxicologicoPrecoUnitario !== undefined
        ? garantirMascaraMoeda(regraLimpaMes.toxicologicoPrecoUnitario)
        : '0,00',
      toxicologicoQuantidade: String(regraLimpaMes.toxicologicoQuantidade ?? 0),
      supervisorVendasAtivo: isUnidadeMatriz(item.unidade) && Boolean(regraLimpaMes.supervisorVendasAtivo),
      supervisorPercentualBateuMeta: String(regraLimpaMes.supervisorPercentualBateuMeta ?? 1),
      supervisorPercentualNaoBateuMeta: String(regraLimpaMes.supervisorPercentualNaoBateuMeta ?? 0.5),
      abaAtiva: 'portoSeguro',
    });
  };

  const handleSalvarRegraComissao = async () => {
    if (!modalComissaoAberta) return;
    setSalvandoComissao(true);
    try {
      const anoSalvar = anoSelecionado;
      const mesSalvar = mesSelecionado;
      const competenciaSalvar = `${anoSalvar}-${String(mesSalvar).padStart(2, '0')}`;
      const uNome = modalComissaoAberta.unidadeNome;
      const uCanonico = obterNomeCanonicoUnidade(uNome);
      const normCanonico = normalizarTexto(uCanonico);
      const normU = normalizarTexto(uNome);
      const lowerU = (uNome || '').trim().toLowerCase();
      const lowerCanonico = uCanonico.trim().toLowerCase();
      const divId = modalComissaoAberta.divisaoId;
      const colabId = modalComissaoAberta.colaboradorId;

      const chavePrincipal = obterChaveComissao(uNome, divId, colabId);
      const chaveCanonico = obterChaveComissao(uCanonico, divId, colabId);
      const chaveNormCanonico = colabId
        ? (divId ? `${normCanonico}__${divId}__colab_${colabId}` : `${normCanonico}__colab_${colabId}`)
        : (divId ? `${normCanonico}__${divId}` : normCanonico);
      const chaveNormU = colabId
        ? (divId ? `${normU}__${divId}__colab_${colabId}` : `${normU}__colab_${colabId}`)
        : (divId ? `${normU}__${divId}` : normU);
      const chaveLowerU = colabId
        ? (divId ? `${lowerU}__${divId}__colab_${colabId}` : `${lowerU}__colab_${colabId}`)
        : (divId ? `${lowerU}__${divId}` : lowerU);
      const chaveLowerCanonico = colabId
        ? (divId ? `${lowerCanonico}__${divId}__colab_${colabId}` : `${lowerCanonico}__colab_${colabId}`)
        : (divId ? `${lowerCanonico}__${divId}` : lowerCanonico);

      const isDesativadoPS = modalComissaoAberta.desativarPortoSeguro;
      const valorBaseGarantia = isDesativadoPS
        ? 0
        : converterStringParaNumero(modalComissaoAberta.salarioBase) ||
        converterStringParaNumero(modalComissaoAberta.portoSeguro) ||
        0;
      const valorAjudaCusto = converterStringParaNumero(modalComissaoAberta.ajudaCusto);
      const valorBonusMeta = converterStringParaNumero(modalComissaoAberta.bonusMetaPercentual);
      const valorBonusMetaNaoBateu = converterStringParaNumero(modalComissaoAberta.bonusMetaPercentualNaoBateuMeta);
      const valorBonusFat = converterStringParaNumero(modalComissaoAberta.bonusFaturamentoValor);
      const thresholdBonusFat = converterStringParaNumero(modalComissaoAberta.bonusFaturamentoThreshold);
      const pctHoje = converterStringParaNumero(modalComissaoAberta.comissaoHojePercentual);

      const comissoesEspeciaisSalvar: ItemComissaoEspecial[] = (
        modalComissaoAberta.comissoesEspeciais || []
      ).map((esp) => ({
        id: esp.id,
        categoria: esp.categoria,
        nome: esp.nome.trim() || 'Contrato Especial',
        percentual: converterStringParaNumero(esp.percentual),
        base: normalizarBaseEspecial(esp.base, modalComissaoAberta.faturamentoAtual),
        competenciaBase: competenciaSalvar,
      }));

      const pascItem = comissoesEspeciaisSalvar.find(
        (e) => e.nome.toUpperCase().includes('PASC') || e.id === 'esp_pasc'
      );
      const medItem = comissoesEspeciaisSalvar.find(
        (e) => e.categoria === 'medico' || e.id === 'esp_medico'
      );
      const prefItem = comissoesEspeciaisSalvar.find(
        (e) => e.categoria === 'prefeitura' || e.id === 'esp_prefeitura'
      );

      const novaRegra: RegraComissaoUnidade = {
        unidadeNome: uCanonico,
        divisaoId: divId,
        divisaoNome: modalComissaoAberta.divisaoNome,
        colaboradorId: colabId,
        nomeColaborador: modalComissaoAberta.nomeColaborador,
        cargoColaborador: modalComissaoAberta.cargoColaborador,
        salarioBase: valorBaseGarantia,
        portoSeguro: valorBaseGarantia,
        portoSeguroValor: valorBaseGarantia,
        desativarPortoSeguro: isDesativadoPS,
        ajudaCusto: valorAjudaCusto,
        ajudaCustoValor: valorAjudaCusto,
        bonusMetaPercentual: valorBonusMeta,
        bonusMetaPercentualNaoBateuMeta: valorBonusMetaNaoBateu,
        bonusMetaBaseCalculo: modalComissaoAberta.bonusMetaBaseCalculo || 'meta',
        bonusMetaBaseCalculoNaoBateu: modalComissaoAberta.bonusMetaBaseCalculoNaoBateu || 'meta',
        bonusMetaFaixas: modalComissaoAberta.bonusMetaFaixas.length > 0 ? modalComissaoAberta.bonusMetaFaixas : undefined,
        bonusMetaFormula: modalComissaoAberta.bonusMetaFormula.trim() || undefined,
        bonusFaturamentoValor: valorBonusFat,
        bonusFaturamentoThreshold: thresholdBonusFat > 0 ? thresholdBonusFat : undefined,
        bonusFaturamentoFaixas: modalComissaoAberta.usarFaixasBonusFaturamento
          ? FAIXAS_BONUS_FATURAMENTO_PADRAO
          : undefined,
        comissaoHojePercentual: pctHoje,
        comissaoHojeFormula: modalComissaoAberta.comissaoHojeFormula.trim() || undefined,
        comissaoHojeFaixas: modalComissaoAberta.comissaoHojeFaixas.length > 0 ? modalComissaoAberta.comissaoHojeFaixas : undefined,
        comissoesEspeciais: comissoesEspeciaisSalvar,
        competenciaBaseEspeciais: competenciaSalvar,
        comissaoPascPercentual: pascItem ? pascItem.percentual : 0,
        comissaoPascBase: pascItem ? pascItem.base : 0,
        comissaoMedicoPercentual: medItem ? medItem.percentual : 0,
        comissaoMedicoBase: medItem ? medItem.base : 0,
        comissaoPrefeituraPercentual: prefItem ? prefItem.percentual : 0,
        comissaoPrefeituraBase: prefItem ? prefItem.base : 0,
        descontoToxicologicoAtivo: Boolean(modalComissaoAberta.descontoToxicologicoAtivo),
        toxicologicoPrecoUnitario: converterStringParaNumero(modalComissaoAberta.toxicologicoPrecoUnitario),
        toxicologicoQuantidade: parseInt(modalComissaoAberta.toxicologicoQuantidade, 10) || 0,
        toxicologicoValorTotal: Math.round(
          (converterStringParaNumero(modalComissaoAberta.toxicologicoPrecoUnitario) *
            (parseInt(modalComissaoAberta.toxicologicoQuantidade, 10) || 0)) *
          100
        ) / 100,
        supervisorVendasAtivo: isUnidadeMatriz(uCanonico) && Boolean(modalComissaoAberta.supervisorVendasAtivo),
        supervisorPercentualBateuMeta: converterStringParaNumero(modalComissaoAberta.supervisorPercentualBateuMeta),
        supervisorPercentualNaoBateuMeta: converterStringParaNumero(modalComissaoAberta.supervisorPercentualNaoBateuMeta),
        _atualizadoEm: Date.now(),
      };

      const novasRegras: MapaRegrasComissao = {
        ...(regrasComissao || {}),
        [chavePrincipal]: novaRegra,
        [chaveCanonico]: novaRegra,
        [chaveNormCanonico]: novaRegra,
        [chaveNormU]: novaRegra,
        [chaveLowerU]: novaRegra,
        [chaveLowerCanonico]: novaRegra,
      };

      // Atualização imediata do estado: a tabela reflete instantaneamente os novos valores
      regrasComissaoRef.current = novasRegras;
      setRegrasComissao(novasRegras);
      setModalComissaoAberta(null);

      // Persistência assíncrona no mês onde a regra foi salva
      const salvo = await salvarRegrasComissaoMes(anoSalvar, mesSalvar, novasRegras);
      notificarSincronizacaoFaturamento(true);
      if (
        salvo &&
        Object.keys(salvo).length > 0 &&
        anoSelecionadoRef.current === anoSalvar &&
        mesSelecionadoRef.current === mesSalvar
      ) {
        const consolidadoMes = { ...salvo, [chavePrincipal]: novaRegra };
        regrasComissaoRef.current = consolidadoMes;
        setRegrasComissao((prev) => ({ ...prev, ...consolidadoMes }));
      }

      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `Regras de remuneração de ${uCanonico}${modalComissaoAberta.divisaoNome ? ' (' + modalComissaoAberta.divisaoNome + ')' : ''}${modalComissaoAberta.nomeColaborador ? ' - ' + modalComissaoAberta.nomeColaborador : ''} atualizadas e propagadas para os meses seguintes!`,
      });
    } catch (err) {
      console.error('Erro ao salvar regras de comissão:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: 'Erro ao persistir regras remotamente, mas as alterações foram aplicadas localmente.',
      });
    } finally {
      setSalvandoComissao(false);
    }
  };

  // Funções de Gestão e Configuração de Colaboradores em Comissões
  const handleAbrirModalConfigColaboradores = () => {
    const rascunho: MapaConfiguracaoColaboradoresComissao = JSON.parse(JSON.stringify(configColaboradores || {}));
    nomesUnidades.forEach((u) => {
      const uCanonico = obterNomeCanonicoUnidade(u);
      const chaveNorm = normalizarTexto(uCanonico);
      if (!rascunho[chaveNorm]) {
        rascunho[chaveNorm] = {
          unidadeNome: uCanonico,
          separarPorColaboradores: false,
          colaboradores: [],
        };
      }
    });
    setConfigColaboradoresRascunho(rascunho);
    setTermoBuscaModalColaboradores('');
    setUnidadeColabExpandida(null);
    setModalConfigColaboradoresAberta(true);
  };

  const handleToggleSepararColaboradores = (chaveNorm: string, nomePadrao?: string) => {
    setConfigColaboradoresRascunho((prev) => {
      const item = prev[chaveNorm] || {
        unidadeNome: nomePadrao || chaveNorm,
        separarPorColaboradores: false,
        colaboradores: [],
      };
      const novoSeparar = !item.separarPorColaboradores;
      let colaboradores = item.colaboradores && item.colaboradores.length > 0 ? [...item.colaboradores] : [];
      if (novoSeparar && colaboradores.length === 0) {
        const divs = obterDivisoesDisponiveisUnidade(nomePadrao || chaveNorm);
        if (divs.length > 1) {
          colaboradores = divs.map((d, idx) => ({
            id: `colab_${Date.now()}_${idx + 1}`,
            nome: `Colaborador ${idx + 1} (${d.nome})`,
            cargo: 'Atendente',
            ativo: true,
            divisaoId: d.id,
            divisaoNome: d.nome,
          }));
        } else {
          colaboradores = [
            {
              id: `colab_${Date.now()}_1`,
              nome: 'Colaborador 1',
              cargo: 'Atendente',
              ativo: true,
            },
            {
              id: `colab_${Date.now()}_2`,
              nome: 'Colaborador 2',
              cargo: 'Atendente',
              ativo: true,
            },
          ];
        }
      }
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          separarPorColaboradores: novoSeparar,
          colaboradores,
        },
      };
    });
    setUnidadeColabExpandida(chaveNorm);
  };

  const handleAdicionarColaborador = (chaveNorm: string, nomePadrao?: string) => {
    setConfigColaboradoresRascunho((prev) => {
      const item = prev[chaveNorm] || {
        unidadeNome: nomePadrao || chaveNorm,
        separarPorColaboradores: true,
        colaboradores: [],
      };
      const colaboradores = item.colaboradores ? [...item.colaboradores] : [];
      const novoId = `colab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const divs = obterDivisoesDisponiveisUnidade(nomePadrao || chaveNorm);
      let divSugerida: { id: string; nome: string } | undefined;
      if (divs.length > 1) {
        const divsJaUsadas = new Set(colaboradores.map((c) => c.divisaoId).filter(Boolean));
        divSugerida = divs.find((d) => !divsJaUsadas.has(d.id)) || divs[0];
      }

      colaboradores.push({
        id: novoId,
        nome: `Colaborador ${colaboradores.length + 1}`,
        cargo: 'Atendente',
        ativo: true,
        ...(divSugerida ? { divisaoId: divSugerida.id, divisaoNome: divSugerida.nome } : {}),
      });
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          separarPorColaboradores: true,
          colaboradores,
        },
      };
    });
    setUnidadeColabExpandida(chaveNorm);
  };

  const handleAlterarColaborador = (
    chaveNorm: string,
    colabId: string,
    campoOuObjeto: keyof ColaboradorComissaoConfig | Partial<ColaboradorComissaoConfig>,
    valor?: any
  ) => {
    setConfigColaboradoresRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item || !item.colaboradores) return prev;
      const colaboradores = item.colaboradores.map((c) => {
        if (c.id === colabId) {
          if (typeof campoOuObjeto === 'object' && campoOuObjeto !== null) {
            return { ...c, ...campoOuObjeto };
          }
          return { ...c, [campoOuObjeto as string]: valor };
        }
        return c;
      });
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          colaboradores,
        },
      };
    });
  };

  const handleRemoverColaborador = (chaveNorm: string, colabId: string) => {
    setConfigColaboradoresRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item || !item.colaboradores) return prev;
      const colaboradores = item.colaboradores.filter((c) => c.id !== colabId);
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          colaboradores,
        },
      };
    });
  };

  const handleSalvarConfigColaboradores = async () => {
    setSalvandoConfigColaboradores(true);
    try {
      const salvo = await salvarConfiguracaoColaboradoresComissao(configColaboradoresRascunho);
      configColaboradoresRef.current = salvo;
      setConfigColaboradores(salvo);

      // Sincroniza regras individuais de colaboradores que forem supervisor de vendas
      const novasRegras = { ...(regrasComissao || {}) };
      let houveMudancaRegras = false;

      Object.entries(configColaboradoresRascunho).forEach(([chaveU, cfg]) => {
        if (cfg.separarPorColaboradores && cfg.colaboradores) {
          cfg.colaboradores.forEach((c) => {
            const chColab = obterChaveComissao(cfg.unidadeNome, c.divisaoId, c.id);
            const rAtual = novasRegras[chColab] || {
              unidadeNome: cfg.unidadeNome,
              divisaoId: c.divisaoId,
              colaboradorId: c.id,
              nomeColaborador: c.nome,
              cargoColaborador: c.cargo,
            };

            const isSup = c.tipoFuncao === 'supervisor' || c.cargo?.toLowerCase().includes('supervisor');
            if (isSup) {
              novasRegras[chColab] = {
                ...rAtual,
                nomeColaborador: c.nome,
                cargoColaborador: c.cargo || 'Supervisor de Vendas',
                supervisorVendasAtivo: true,
                supervisorPercentualBateuMeta:
                  c.supervisorPercentualBateuMeta !== undefined
                    ? c.supervisorPercentualBateuMeta
                    : (rAtual.supervisorPercentualBateuMeta ?? 1.0),
                supervisorPercentualNaoBateuMeta:
                  c.supervisorPercentualNaoBateuMeta !== undefined
                    ? c.supervisorPercentualNaoBateuMeta
                    : (rAtual.supervisorPercentualNaoBateuMeta ?? 0.5),
              };
              houveMudancaRegras = true;
            }
          });
        }
      });

      if (houveMudancaRegras) {
        await salvarRegrasComissaoMes(anoSelecionado, mesSelecionado, novasRegras);
        setRegrasComissao(novasRegras);
      }

      setModalConfigColaboradoresAberta(false);
      modalConfigColaboradoresAbertaRef.current = false;

      // Notifica outras abas/instâncias sem forçar a janela atual a descartar o que acabou de salvar
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        try {
          const channel = new BroadcastChannel('faturamento_unidades_sync');
          channel.postMessage({ timestamp: Date.now() });
          channel.close();
        } catch { }
      }

      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'Configuração de colaboradores salva com sucesso!',
      });
    } catch (err) {
      console.error('Erro ao salvar configuração de colaboradores:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: 'Erro ao salvar configuração de colaboradores.',
      });
    } finally {
      setSalvandoConfigColaboradores(false);
    }
  };

  // GAP 11: Copiar regras do mês anterior
  const handleCopiarRegrasMesAnterior = async () => {
    const mesAnt = mesSelecionado === 1 ? 12 : mesSelecionado - 1;
    const anoAnt = mesSelecionado === 1 ? anoSelecionado - 1 : anoSelecionado;

    const confirmou = window.confirm(
      `Deseja copiar as regras de comissão de ${mesesNomes[mesAnt - 1]} de ${anoAnt} para ${mesesNomes[mesSelecionado - 1]} de ${anoSelecionado}?`
    );
    if (!confirmou) return;

    setCopiandoRegrasMesAnterior(true);
    try {
      const clonadas = await copiarRegrasComissaoMesAnterior(
        anoAnt,
        mesAnt,
        anoSelecionado,
        mesSelecionado
      );
      regrasComissaoRef.current = clonadas;
      setRegrasComissao(clonadas);

      // Notifica outras abas/instâncias sem forçar a janela atual a descartar o que acabou de clonar
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        try {
          const channel = new BroadcastChannel('faturamento_unidades_sync');
          channel.postMessage({ timestamp: Date.now() });
          channel.close();
        } catch { }
      }

      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `Regras de comissão importadas com sucesso de ${mesesNomes[mesAnt - 1]}/${anoAnt}!`,
      });
    } catch (err: any) {
      console.error('Erro ao copiar regras de comissão:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: err?.message || 'Nenhuma regra encontrada no mês anterior para copiar.',
      });
    } finally {
      setCopiandoRegrasMesAnterior(false);
    }
  };

  // GAP 12: Exportação detalhada com as linhas da planilha NFSYSTEM
  const handleExportarComissoesExcel = () => {
    try {
      const cabecalhos = [
        'Unidade',
        'Divisão',
        'Colaborador / Atendente',
        'Faturamento Atual (R$)',
        'Meta Mensal (R$)',
        '% Atingido',
        'Status Meta',
        '% Base Comissão por Faturamento (Fórmula/Taxa)',
        'Comissão por Faturamento (R$)',
        'Bônus Meta Padrão (R$)',
        'Faixas Bônus Meta (R$)',
        'Bônus Faturamento Faixas (R$)',
        'Porto Seguro Piso (R$)',
        'Porto Seguro Acionado?',
        'Ajuda de Custo (R$)',
        'Comissão PASC (R$)',
        'Comissão Médico (R$)',
        'Comissão Prefeitura (R$)',
        'PREVISÃO SALARIAL TOTAL (R$)',
        'Observações',
      ];

      const listaExportar = mostrarOcultasNaTabela
        ? dadosComissoes.lista
        : dadosComissoes.lista.filter((item) => item.visivelNoFaturamento !== false && !item.isCadastradaInativa);

      const linhasDados = listaExportar.map((item) => [
        item.unidade,
        item.divisaoNome || 'Geral',
        item.nomeColaborador
          ? `${item.nomeColaborador}${item.cargoColaborador ? ` (${item.cargoColaborador})` : ''}`
          : item.calc.nomeColaborador || item.regra.nomeColaborador || 'Não informado',
        item.faturamentoAtual,
        item.meta,
        `${(item.calc.pctMeta * 100).toFixed(1)}%`,
        item.calc.bateuMeta ? 'BATEU META' : 'NÃO BATEU',
        item.calc.comissaoHojeFormula || `${item.calc.comissaoHojePercentual}%`,
        item.calc.comissaoHojeValor,
        item.calc.bonusMetaPadraoValor || 0,
        item.calc.bonusMetaFaixasValor || 0,
        item.calc.bonusFaturamentoValor,
        item.calc.portoSeguroValor,
        item.calc.portoSeguroAtivo ? 'SIM' : 'NÃO',
        item.calc.ajudaCustoValor,
        item.calc.comissaoPascValor,
        item.calc.comissaoMedicoValor,
        item.calc.comissaoPrefeituraValor,
        item.calc.salarioPrevisaoTotal,
        item.regra.observacao || '',
      ]);

      const totalPrevisaoSalarialGeral = dadosComissoes.lista.reduce(
        (acc, it) => acc + it.calc.salarioPrevisaoTotal,
        0
      );

      const linhaTotal = [
        'TOTAL GERAL',
        '',
        '',
        dadosFaturamento.totalFaturadoGeral,
        dadosFaturamento.totalMetaGeral,
        `${(dadosFaturamento.pctMetaGeral * 100).toFixed(1)}%`,
        `${dadosComissoes.qtdUnidadesBonificadas} batidas`,
        '',
        dadosComissoes.totalComissaoHojeGeral,
        dadosComissoes.totalBonusMetaPadraoGeral,
        dadosComissoes.totalBonusMetaFaixasGeral,
        dadosComissoes.totalBonusFaturamentoGeral,
        dadosComissoes.totalPortoSeguroGeral,
        `${dadosComissoes.qtdPortoSeguroAtivo} ativos`,
        dadosComissoes.totalAjudaCustoGeral,
        dadosComissoes.lista.reduce((acc, it) => acc + it.calc.comissaoPascValor, 0),
        dadosComissoes.lista.reduce((acc, it) => acc + it.calc.comissaoMedicoValor, 0),
        dadosComissoes.lista.reduce((acc, it) => acc + it.calc.comissaoPrefeituraValor, 0),
        totalPrevisaoSalarialGeral,
        '',
      ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([cabecalhos, ...linhasDados, linhaTotal]);

      ws['!cols'] = [
        { wch: 26 },
        { wch: 18 },
        { wch: 22 },
        { wch: 20 },
        { wch: 18 },
        { wch: 14 },
        { wch: 16 },
        { wch: 36 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 22 },
        { wch: 18 },
        { wch: 18 },
        { wch: 16 },
        { wch: 18 },
        { wch: 18 },
        { wch: 20 },
        { wch: 26 },
        { wch: 32 },
      ];

      const nomeAba = `Comissões ${mesesNomes[mesSelecionado - 1]}`;
      XLSX.utils.book_append_sheet(wb, ws, nomeAba.slice(0, 31));
      XLSX.writeFile(
        wb,
        `Relatorio_Comissoes_Unidades_${mesesNomes[mesSelecionado - 1]}_${anoSelecionado}.xlsx`
      );

      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'Planilha Excel de Comissões exportada com sucesso!',
      });
    } catch (err: any) {
      console.error('Erro ao exportar comissões Excel:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: 'Erro ao gerar arquivo Excel.',
      });
    }
  };

  const handleExportarComissoesCSV = () => {
    try {
      const cabecalhos = [
        'Unidade',
        'Divisão',
        'Colaborador / Atendente',
        'Faturamento Atual (R$)',
        'Meta Mensal (R$)',
        '% Atingido',
        'Status Meta',
        'Porto Seguro (R$)',
        'Bônus Meta Padrão (R$)',
        'Faixas Bônus Meta (R$)',
        'Ajuda de Custo (R$)',
        'Outros Bônus (R$)',
        'TOTAL A PAGAR (R$)',
        'Observações',
      ];

      const linhas = dadosComissoes.lista.map((item) => [
        `"${item.unidade.replace(/"/g, '""')}"`,
        `"${(item.divisaoNome || 'Geral').replace(/"/g, '""')}"`,
        `"${(item.nomeColaborador ? `${item.nomeColaborador}${item.cargoColaborador ? ` (${item.cargoColaborador})` : ''}` : (item.calc.nomeColaborador || item.regra.nomeColaborador || 'Não informado')).replace(/"/g, '""')}"`,
        item.faturamentoAtual.toFixed(2).replace('.', ','),
        item.meta.toFixed(2).replace('.', ','),
        `${(item.calc.pctMeta * 100).toFixed(1)}%`,
        item.calc.bateuMeta ? 'BATEU META' : 'NÃO BATEU',
        item.calc.portoSeguroValor.toFixed(2).replace('.', ','),
        (item.calc.bonusMetaPadraoValor || 0).toFixed(2).replace('.', ','),
        (item.calc.bonusMetaFaixasValor || 0).toFixed(2).replace('.', ','),
        item.calc.ajudaCustoValor.toFixed(2).replace('.', ','),
        item.calc.bonusFaturamentoValor.toFixed(2).replace('.', ','),
        item.calc.valorFinal.toFixed(2).replace('.', ','),
        `"${(item.regra.observacao || '').replace(/"/g, '""')}"`,
      ]);

      const linhaTotal = [
        '"TOTAL GERAL"',
        '""',
        '""',
        dadosFaturamento.totalFaturadoGeral.toFixed(2).replace('.', ','),
        dadosFaturamento.totalMetaGeral.toFixed(2).replace('.', ','),
        `${(dadosFaturamento.pctMetaGeral * 100).toFixed(1)}%`,
        `"${dadosComissoes.qtdUnidadesBonificadas} batidas"`,
        dadosComissoes.totalPortoSeguroGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalBonusMetaPadraoGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalBonusMetaFaixasGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalAjudaCustoGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalBonusFaturamentoGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalPagoGeral.toFixed(2).replace('.', ','),
        '""',
      ];

      const csvContent =
        '\uFEFF' +
        [cabecalhos.join(';'), ...linhas.map((l) => l.join(';')), linhaTotal.join(';')].join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Relatorio_Comissoes_Unidades_${mesesNomes[mesSelecionado - 1]}_${anoSelecionado}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'Arquivo CSV de Comissões baixado com sucesso!',
      });
    } catch (err) {
      console.error('Erro ao exportar CSV:', err);
    }
  };

  const handleImprimirComissoes = () => {
    window.print();
  };

  const handleBaixarPdfComissoes = () => {
    try {
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth(); // 297 mm
      const pageHeight = doc.internal.pageSize.getHeight(); // 210 mm
      const marginX = 12;
      const marginY = 12;
      const contentWidth = pageWidth - marginX * 2; // 273 mm

      // Helper para truncar texto sem estourar célula
      const fitText = (text: string, maxWidth: number) => {
        const str = String(text || '').trim();
        if (doc.getTextWidth(str) <= maxWidth) return str;
        let t = str;
        while (t.length > 0 && doc.getTextWidth(t + '…') > maxWidth) {
          t = t.slice(0, -1);
        }
        return t ? t + '…' : '';
      };

      const formatarMoedaPdf = (val: number) =>
        new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

      const mesNome = mesesNomes[mesSelecionado - 1] || `Mês ${mesSelecionado}`;
      const tituloPeriodo = `${mesNome} / ${anoSelecionado}`;
      const dataHoraEmissao = `${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

      // ─── CABEÇALHO DO DOCUMENTO (Faixa decorativa e títulos) ───
      const desenharCabecalhoPagina = (numPagina: number) => {
        // Faixa azul marinho superior
        doc.setFillColor(15, 23, 42); // slate-900
        doc.roundedRect(marginX, marginY, contentWidth, 20, 2, 2, 'F');

        // Faixa decorativa de destaque
        doc.setFillColor(41, 82, 243); // #2952F3
        doc.rect(marginX, marginY + 18, contentWidth, 2, 'F');

        // Título principal
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text('RELATÓRIO MENSAL DE COMISSÕES E REMUNERAÇÃO', marginX + 6, marginY + 8);

        // Subtítulo
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(203, 213, 225); // slate-300
        doc.text(
          `Competência: ${tituloPeriodo}  •  Sistema de Gestão Financeira e Rastreabilidade NF-SYSTEM`,
          marginX + 6,
          marginY + 14
        );

        // Data de emissão à direita
        doc.setFontSize(7.5);
        doc.setTextColor(226, 232, 240);
        doc.text(`Emissão: ${dataHoraEmissao}`, marginX + contentWidth - 6, marginY + 8, { align: 'right' });
        doc.text(`Página ${numPagina}`, marginX + contentWidth - 6, marginY + 14, { align: 'right' });
      };

      // Desenhar cabeçalho da página 1
      desenharCabecalhoPagina(1);

      // ─── CARDS DE RESUMO (Apenas na página 1) ───
      let currentY = marginY + 24;

      const cardW = (contentWidth - 9) / 4; // 4 cards com espaçamento de 3mm
      const cardH = 14;

      const cards = [
        {
          label: 'FATURAMENTO TOTAL',
          valor: formatarMoedaPdf(dadosFaturamento.totalFaturadoGeral),
          sub: `${formatPercent(dadosFaturamento.pctMetaGeral)} da meta atingido`,
          bg: [239, 246, 255] as const,
          border: [191, 219, 254] as const,
          corTexto: [30, 64, 175] as const,
        },
        {
          label: 'META GLOBAL DA REDE',
          valor: formatarMoedaPdf(dadosFaturamento.totalMetaGeral),
          sub: `${dadosComissoes.qtdUnidadesBonificadas} de ${dadosComissoes.totalUnidadesComissao} metas batidas`,
          bg: [245, 243, 255] as const,
          border: [221, 214, 254] as const,
          corTexto: [109, 40, 217] as const,
        },
        {
          label: 'COMISSÕES & BÔNUS',
          valor: formatarMoedaPdf(dadosComissoes.totalComissaoHojeGeral + dadosComissoes.totalBonusMetaGeral),
          sub: `Comissão: ${formatarMoedaPdf(dadosComissoes.totalComissaoHojeGeral)} | Bônus: ${formatarMoedaPdf(dadosComissoes.totalBonusMetaGeral)}`,
          bg: [236, 253, 245] as const,
          border: [167, 243, 208] as const,
          corTexto: [4, 120, 87] as const,
        },
        {
          label: 'PREVISÃO SALARIAL TOTAL',
          valor: formatarMoedaPdf(dadosComissoes.totalPagoGeral),
          sub: `${dadosComissoes.totalUnidadesComissao} unidades/divisões apuradas`,
          bg: [254, 242, 242] as const,
          border: [254, 202, 202] as const,
          corTexto: [185, 28, 28] as const,
        },
      ];

      cards.forEach((c, i) => {
        const cx = marginX + i * (cardW + 3);
        doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
        doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
        doc.setLineWidth(0.3);
        doc.roundedRect(cx, currentY, cardW, cardH, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(c.label, cx + 3, currentY + 3.8);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(c.corTexto[0], c.corTexto[1], c.corTexto[2]);
        doc.text(c.valor, cx + 3, currentY + 8.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text(fitText(c.sub, cardW - 6), cx + 3, currentY + 12);
      });

      currentY += cardH + 4;

      // ─── DEFINIÇÃO DAS COLUNAS DA TABELA ───
      type ColunaPdf = {
        label: string;
        width: number;
        align: 'left' | 'center' | 'right';
      };

      const colunas: ColunaPdf[] = [
        { label: 'Unidade / Divisão', width: 31, align: 'left' },
        { label: 'Colaborador', width: 32, align: 'left' },
        { label: 'Faturamento', width: 23, align: 'right' },
        { label: 'Meta', width: 21, align: 'right' },
        { label: '% Meta', width: 14, align: 'center' },
        { label: 'Status da Meta', width: 19, align: 'center' },
        { label: 'Comissão', width: 19, align: 'right' },
        { label: 'Bônus Meta', width: 19, align: 'right' },
        { label: 'Faixas Meta', width: 19, align: 'right' },
        { label: 'Salário/Piso', width: 20, align: 'right' },
        { label: 'Aj. Custo', width: 15, align: 'right' },
        { label: 'Especiais', width: 15, align: 'right' },
        { label: 'Salário Total', width: 26, align: 'right' },
      ];

      const rowHeight = 6.2;
      const headerTableH = 7;
      let paginaAtual = 1;

      const desenharHeaderTabela = (y: number) => {
        doc.setFillColor(30, 41, 59); // slate-800
        doc.rect(marginX, y, contentWidth, headerTableH, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(255, 255, 255);

        let curX = marginX;
        colunas.forEach((col) => {
          let tx = curX + 1.5;
          if (col.align === 'right') tx = curX + col.width - 1.5;
          if (col.align === 'center') tx = curX + col.width / 2;
          doc.text(col.label, tx, y + 4.6, { align: col.align });
          curX += col.width;
        });

        return y + headerTableH;
      };

      currentY = desenharHeaderTabela(currentY);

      // ─── LINHAS DA TABELA DE COMISSÕES ───
      const listaComissoes = mostrarOcultasNaTabela
        ? dadosComissoes.lista
        : dadosComissoes.lista.filter((item) => item.visivelNoFaturamento !== false && !item.isCadastradaInativa);

      listaComissoes.forEach((item, idx) => {
        // Verificar se precisa quebrar de página
        if (currentY + rowHeight > pageHeight - 16) {
          // Rodapé da página anterior
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(148, 163, 184);
          doc.setDrawColor(226, 232, 240);
          doc.line(marginX, pageHeight - 8, marginX + contentWidth, pageHeight - 8);
          doc.text(
            'NF-SYSTEM Gestão e Rastreabilidade • Documento gerado eletronicamente para fins de conferência e pagamento.',
            marginX,
            pageHeight - 5
          );

          doc.addPage('a4', 'landscape');
          paginaAtual += 1;
          desenharCabecalhoPagina(paginaAtual);
          currentY = marginY + 24;
          currentY = desenharHeaderTabela(currentY);
        }

        const isEven = idx % 2 === 0;
        doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
        doc.rect(marginX, currentY, contentWidth, rowHeight, 'F');

        // Borda inferior fininha
        doc.setDrawColor(241, 245, 249);
        doc.setLineWidth(0.15);
        doc.line(marginX, currentY + rowHeight, marginX + contentWidth, currentY + rowHeight);

        const { calc } = item;
        const somaEspeciais =
          calc.comissoesEspeciaisTotal !== undefined
            ? calc.comissoesEspeciaisTotal
            : calc.comissaoPascValor + calc.comissaoMedicoValor + calc.comissaoPrefeituraValor;

        const colabTexto = item.nomeColaborador
          ? `${item.nomeColaborador}${item.cargoColaborador ? ` (${item.cargoColaborador})` : ''}`
          : calc.nomeColaborador || item.regra.nomeColaborador || '-';

        const unidadeTexto = item.divisaoNome ? `${item.unidade} - ${item.divisaoNome}` : item.unidade;

        const salarioPisoExibido =
          calc.salarioBaseValor > 0
            ? calc.salarioBaseValor
            : calc.portoSeguroAtivo
              ? calc.portoSeguroValor
              : 0;

        const dadosLinha = [
          { val: fitText(unidadeTexto, 30), align: 'left' as const, bold: true },
          { val: fitText(colabTexto, 29), align: 'left' as const, bold: false },
          { val: formatarMoedaPdf(item.faturamentoAtual), align: 'right' as const, bold: false },
          { val: formatarMoedaPdf(item.meta), align: 'right' as const, bold: false },
          { val: `${(calc.pctMeta * 100).toFixed(1)}%`, align: 'center' as const, bold: false },
          {
            val: calc.bateuMeta ? 'BATIDA' : 'Ñ BATIDA',
            align: 'center' as const,
            bold: true,
            cor: calc.bateuMeta ? ([22, 101, 52] as const) : ([180, 83, 9] as const),
          },
          { val: formatarMoedaPdf(calc.comissaoHojeValor), align: 'right' as const, bold: false },
          { val: formatarMoedaPdf(calc.bonusMetaPadraoValor || 0), align: 'right' as const, bold: false },
          { val: formatarMoedaPdf(calc.bonusMetaFaixasValor || 0), align: 'right' as const, bold: false },
          { val: formatarMoedaPdf(salarioPisoExibido), align: 'right' as const, bold: false },
          { val: formatarMoedaPdf(calc.ajudaCustoValor), align: 'right' as const, bold: false },
          { val: formatarMoedaPdf(somaEspeciais), align: 'right' as const, bold: false },
          {
            val: formatarMoedaPdf(calc.salarioPrevisaoTotal),
            align: 'right' as const,
            bold: true,
            cor: [30, 58, 138] as const,
          },
        ];

        let curX = marginX;
        dadosLinha.forEach((cel, cIdx) => {
          const colDef = colunas[cIdx];
          doc.setFont('helvetica', cel.bold ? 'bold' : 'normal');
          doc.setFontSize(6.5);
          if (cel.cor) {
            doc.setTextColor(cel.cor[0], cel.cor[1], cel.cor[2]);
          } else {
            doc.setTextColor(30, 41, 59);
          }

          let tx = curX + 1.5;
          if (cel.align === 'right') tx = curX + colDef.width - 1.5;
          if (cel.align === 'center') tx = curX + colDef.width / 2;
          doc.text(cel.val, tx, currentY + 4.3, { align: cel.align });
          curX += colDef.width;
        });

        currentY += rowHeight;
      });

      // ─── LINHA DE TOTAIS GERAIS ───
      if (currentY + rowHeight + 2 > pageHeight - 16) {
        doc.addPage('a4', 'landscape');
        paginaAtual += 1;
        desenharCabecalhoPagina(paginaAtual);
        currentY = marginY + 24;
      }

      const totalEspeciaisGeral = listaComissoes.reduce((acc, it) => {
        const { calc } = it;
        return (
          acc +
          (calc.comissoesEspeciaisTotal !== undefined
            ? calc.comissoesEspeciaisTotal
            : calc.comissaoPascValor + calc.comissaoMedicoValor + calc.comissaoPrefeituraValor)
        );
      }, 0);

      const totalSalarioPisoGeral =
        (dadosComissoes.totalSalarioBaseGeral || 0) + dadosComissoes.totalPortoSeguroGeral;

      doc.setFillColor(224, 231, 255); // indigo-100
      doc.rect(marginX, currentY, contentWidth, rowHeight + 1.5, 'F');
      doc.setDrawColor(99, 102, 241);
      doc.setLineWidth(0.4);
      doc.line(marginX, currentY, marginX + contentWidth, currentY);
      doc.line(marginX, currentY + rowHeight + 1.5, marginX + contentWidth, currentY + rowHeight + 1.5);

      const totaisLinha = [
        { val: 'TOTAL GERAL', align: 'left' as const, bold: true },
        { val: `${listaComissoes.length} un/div`, align: 'left' as const, bold: false },
        { val: formatarMoedaPdf(dadosFaturamento.totalFaturadoGeral), align: 'right' as const, bold: true },
        { val: formatarMoedaPdf(dadosFaturamento.totalMetaGeral), align: 'right' as const, bold: true },
        { val: `${(dadosFaturamento.pctMetaGeral * 100).toFixed(1)}%`, align: 'center' as const, bold: true },
        { val: `${dadosComissoes.qtdUnidadesBonificadas} bat.`, align: 'center' as const, bold: true },
        { val: formatarMoedaPdf(dadosComissoes.totalComissaoHojeGeral), align: 'right' as const, bold: true },
        { val: formatarMoedaPdf(dadosComissoes.totalBonusMetaPadraoGeral), align: 'right' as const, bold: true },
        { val: formatarMoedaPdf(dadosComissoes.totalBonusMetaFaixasGeral), align: 'right' as const, bold: true },
        { val: formatarMoedaPdf(totalSalarioPisoGeral), align: 'right' as const, bold: true },
        { val: formatarMoedaPdf(dadosComissoes.totalAjudaCustoGeral), align: 'right' as const, bold: true },
        { val: formatarMoedaPdf(totalEspeciaisGeral), align: 'right' as const, bold: true },
        { val: formatarMoedaPdf(dadosComissoes.totalPagoGeral), align: 'right' as const, bold: true },
      ];

      let curTotX = marginX;
      totaisLinha.forEach((tot, cIdx) => {
        const colDef = colunas[cIdx];
        doc.setFont('helvetica', tot.bold ? 'bold' : 'normal');
        doc.setFontSize(6.7);
        doc.setTextColor(15, 23, 42); // slate-900

        let tx = curTotX + 1.5;
        if (tot.align === 'right') tx = curTotX + colDef.width - 1.5;
        if (tot.align === 'center') tx = curTotX + colDef.width / 2;
        doc.text(tot.val, tx, currentY + 5.2, { align: tot.align });
        curTotX += colDef.width;
      });

      // ─── RODAPÉ FINAL ───
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, pageHeight - 8, marginX + contentWidth, pageHeight - 8);
      doc.text(
        'NF-SYSTEM Gestão e Rastreabilidade • Documento gerado eletronicamente para fins de conferência e pagamento.',
        marginX,
        pageHeight - 5
      );

      // Salvar e fazer download direto do arquivo
      const nomeArquivo = `Relatorio_Comissoes_Unidades_${mesNome}_${anoSelecionado}.pdf`
        .replace(/\s+/g, '_')
        .replace(/[^\w.-]/g, '');

      doc.save(nomeArquivo);

      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'Relatório de comissões em PDF gerado e baixado com sucesso!',
      });
    } catch (err) {
      console.error('Erro ao gerar relatório de comissões em PDF:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: 'Erro ao gerar o relatório em PDF das comissões.',
      });
    }
  };

  // ─── EXPORTAÇÃO EM PDF DO QUADRO ESQUEMÁTICO DE METAS E FATURAMENTO ───
  const handleAbrirModalExportarPdfQuadro = () => {
    const idsVisiveis = dadosFaturamento.unidadesStats
      .filter((u) => mostrarOcultasNaTabela || u.visivelNoFaturamento)
      .map((u) => u.identificadorUnico || (u.isDivisao ? `${u.unidade}__${u.divisaoId}` : u.unidade));
    setUnidadesSelecionadasPdf(idsVisiveis);
    setModoSelecaoPdfQuadro('todas');
    setTermoBuscaModalPdf('');
    setModalExportarPdfQuadroAberto(true);
  };

  const handleToggleUnidadePdf = (id: string) => {
    setUnidadesSelecionadasPdf((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelecionarTodasPdf = () => {
    const ids = dadosFaturamento.unidadesStats
      .filter((u) => mostrarOcultasNaTabela || u.visivelNoFaturamento)
      .map((u) => u.identificadorUnico || (u.isDivisao ? `${u.unidade}__${u.divisaoId}` : u.unidade));
    setUnidadesSelecionadasPdf(ids);
  };

  const handleLimparSelecaoPdf = () => {
    setUnidadesSelecionadasPdf([]);
  };

  const handleBaixarPdfQuadroEsquematico = () => {
    try {
      setGerandoPdfQuadro(true);
      const unidadesDisponiveis = dadosFaturamento.unidadesStats.filter(
        (u) => mostrarOcultasNaTabela || u.visivelNoFaturamento
      );

      const unidadesExportar =
        modoSelecaoPdfQuadro === 'todas'
          ? unidadesDisponiveis
          : unidadesDisponiveis.filter((u) => {
            const id = u.identificadorUnico || (u.isDivisao ? `${u.unidade}__${u.divisaoId}` : u.unidade);
            return unidadesSelecionadasPdf.includes(id);
          });

      if (unidadesExportar.length === 0) {
        setFeedbackMensagem({
          tipo: 'erro',
          texto: 'Selecione pelo menos uma unidade para gerar o relatório em PDF.',
        });
        setGerandoPdfQuadro(false);
        return;
      }

      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth(); // 297 mm
      const pageHeight = doc.internal.pageSize.getHeight(); // 210 mm
      const marginX = 12;
      const marginY = 12;
      const contentWidth = pageWidth - marginX * 2; // 273 mm

      const fitText = (text: string, maxWidth: number) => {
        const str = String(text || '').trim();
        if (doc.getTextWidth(str) <= maxWidth) return str;
        let t = str;
        while (t.length > 0 && doc.getTextWidth(t + '…') > maxWidth) {
          t = t.slice(0, -1);
        }
        return t ? t + '…' : '';
      };

      const formatarMoedaPdf = (val: number) =>
        new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

      const mesNome = mesesNomes[mesSelecionado - 1] || `Mês ${mesSelecionado}`;
      const tituloPeriodo = `${mesNome} / ${anoSelecionado}`;
      const dataHoraEmissao = `${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

      // Totais consolidados para as unidades selecionadas
      const totalFaturadoGrupo = unidadesExportar.reduce(
        (acc, u) => acc + (u.temFaturamento ? u.faturamentoAtual || 0 : 0),
        0
      );
      const totalMetaGrupo = unidadesExportar.reduce((acc, u) => acc + (u.temMeta ? u.meta || 0 : 0), 0);
      const diferencaGrupo = totalFaturadoGrupo - totalMetaGrupo;
      const pctMetaGrupo = totalMetaGrupo > 0 ? (totalFaturadoGrupo / totalMetaGrupo) * 100 : 0;
      const totalComMeta = unidadesExportar.filter((u) => u.temMeta).length;
      const totalMetasBatidas = unidadesExportar.filter((u) => u.temMeta && u.metaBatida).length;

      // ─── CABEÇALHO DO DOCUMENTO ───
      const desenharCabecalhoPagina = (numPagina: number) => {
        // Faixa azul marinho superior (slate-900)
        doc.setFillColor(15, 23, 42);
        doc.roundedRect(marginX, marginY, contentWidth, 20, 2, 2, 'F');

        // Faixa decorativa azul elétrico (#2952F3)
        doc.setFillColor(41, 82, 243);
        doc.rect(marginX, marginY + 18, contentWidth, 2, 'F');

        // Título principal
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text('QUADRO ESQUEMÁTICO DE METAS E FATURAMENTO MENSAL', marginX + 6, marginY + 8);

        // Subtítulo e escopo
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(203, 213, 225);
        const escopoTexto =
          modoSelecaoPdfQuadro === 'todas'
            ? 'Todas as Unidades da Rede'
            : `${unidadesExportar.length} Unidades Selecionadas`;
        doc.text(
          `Competência: ${tituloPeriodo}  •  Escopo: ${escopoTexto}  •  NF-SYSTEM Gestão e Rastreabilidade`,
          marginX + 6,
          marginY + 14
        );

        // Data de emissão e numeração de página
        doc.setFontSize(7.5);
        doc.setTextColor(226, 232, 240);
        doc.text(`Emissão: ${dataHoraEmissao}`, marginX + contentWidth - 6, marginY + 8, { align: 'right' });
        doc.text(`Página ${numPagina}`, marginX + contentWidth - 6, marginY + 14, { align: 'right' });
      };

      desenharCabecalhoPagina(1);

      // ─── CARDS DE RESUMO EXECUTIVO (Página 1) ───
      let currentY = marginY + 24;
      const cardW = (contentWidth - 9) / 4;
      const cardH = 14;

      const cards = [
        {
          label: 'FATURAMENTO REALIZADO',
          valor: formatarMoedaPdf(totalFaturadoGrupo),
          sub: `${pctMetaGrupo.toFixed(1)}% da meta atingida`,
          bg: [239, 246, 255] as const,
          border: [191, 219, 254] as const,
          corTexto: [30, 64, 175] as const,
        },
        {
          label: 'META TOTAL DO GRUPO',
          valor: formatarMoedaPdf(totalMetaGrupo),
          sub: `${totalMetasBatidas} de ${totalComMeta} metas batidas`,
          bg: [245, 243, 255] as const,
          border: [221, 214, 254] as const,
          corTexto: [109, 40, 217] as const,
        },
        {
          label: 'SALDO / DIFERENÇA',
          valor: `${diferencaGrupo >= 0 ? '+' : ''}${formatarMoedaPdf(diferencaGrupo)}`,
          sub: diferencaGrupo >= 0 ? 'Superávit positivo sobre a meta' : 'Faltante para atingir a meta',
          bg: diferencaGrupo >= 0 ? ([236, 253, 245] as const) : ([254, 242, 242] as const),
          border: diferencaGrupo >= 0 ? ([167, 243, 208] as const) : ([254, 202, 202] as const),
          corTexto: diferencaGrupo >= 0 ? ([4, 120, 87] as const) : ([185, 28, 28] as const),
        },
        {
          label: 'UNIDADES NO RELATÓRIO',
          valor: `${unidadesExportar.length} Unidades / Divisões`,
          sub: modoSelecaoPdfQuadro === 'todas' ? 'Todas as unidades incluídas' : 'Seleção manual de unidades',
          bg: [248, 250, 252] as const,
          border: [226, 232, 240] as const,
          corTexto: [51, 65, 85] as const,
        },
      ];

      cards.forEach((c, i) => {
        const cx = marginX + i * (cardW + 3);
        doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
        doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
        doc.setLineWidth(0.3);
        doc.roundedRect(cx, currentY, cardW, cardH, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(c.label, cx + 3, currentY + 3.8);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(c.corTexto[0], c.corTexto[1], c.corTexto[2]);
        doc.text(c.valor, cx + 3, currentY + 8.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text(fitText(c.sub, cardW - 6), cx + 3, currentY + 12);
      });

      currentY += cardH + 4;

      // ─── COLUNAS DA TABELA (Largura total: 273mm) ───
      type ColunaPdf = {
        label: string;
        width: number;
        align: 'left' | 'center' | 'right';
      };

      const colunas: ColunaPdf[] = [
        { label: 'Unidade / Divisão', width: 56, align: 'left' },
        { label: 'Status da Meta', width: 32, align: 'center' },
        { label: 'Meta Mensal', width: 34, align: 'right' },
        { label: '% Ajuste', width: 20, align: 'center' },
        { label: 'Faturamento', width: 36, align: 'right' },
        { label: 'Diferença', width: 35, align: 'right' },
        { label: '% Atingida', width: 22, align: 'center' },
        { label: 'Meta Diária', width: 38, align: 'right' },
      ];

      const rowHeight = 6.2;
      const headerTableH = 7;
      let paginaAtual = 1;

      const desenharHeaderTabela = (y: number) => {
        doc.setFillColor(30, 41, 59); // slate-800
        doc.rect(marginX, y, contentWidth, headerTableH, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(255, 255, 255);

        let curX = marginX;
        colunas.forEach((col) => {
          let tx = curX + 1.5;
          if (col.align === 'right') tx = curX + col.width - 1.5;
          if (col.align === 'center') tx = curX + col.width / 2;
          doc.text(col.label, tx, y + 4.6, { align: col.align });
          curX += col.width;
        });

        return y + headerTableH;
      };

      currentY = desenharHeaderTabela(currentY);

      // ─── LINHAS DE DADOS DAS UNIDADES ───
      unidadesExportar.forEach((u, idx) => {
        if (currentY + rowHeight > pageHeight - 16) {
          // Rodapé da página anterior
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(148, 163, 184);
          doc.setDrawColor(226, 232, 240);
          doc.line(marginX, pageHeight - 8, marginX + contentWidth, pageHeight - 8);
          doc.text(
            'NF-SYSTEM Gestão e Rastreabilidade • Quadro Esquemático de Metas e Faturamento Mensal • Documento gerado eletronicamente.',
            marginX,
            pageHeight - 5
          );

          doc.addPage('a4', 'landscape');
          paginaAtual += 1;
          desenharCabecalhoPagina(paginaAtual);
          currentY = marginY + 24;
          currentY = desenharHeaderTabela(currentY);
        }

        const isEven = idx % 2 === 0;
        doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
        doc.rect(marginX, currentY, contentWidth, rowHeight, 'F');

        doc.setDrawColor(241, 245, 249);
        doc.setLineWidth(0.15);
        doc.line(marginX, currentY + rowHeight, marginX + contentWidth, currentY + rowHeight);

        const unidadeNomeExibido = u.isDivisao && u.divisaoNome
          ? `${u.unidade} - ${u.divisaoNome}`
          : u.unidade;

        const statusTexto = !u.temMeta
          ? 'SEM META'
          : u.metaBatida
            ? 'ALCANÇADA'
            : 'NÃO ALCANÇADA';

        const statusCor = !u.temMeta
          ? ([100, 116, 139] as const)
          : u.metaBatida
            ? ([22, 101, 52] as const)
            : ([180, 83, 9] as const);

        const metaTexto = !u.temMeta ? 'Sem meta' : formatarMoedaPdf(u.meta);

        let pctAjusteTexto = '0%';
        if (!u.temMeta) {
          pctAjusteTexto = '—';
        } else if (u.pctAumento !== 0) {
          pctAjusteTexto = u.pctAumento > 0
            ? `+${(u.pctAumento * 100).toFixed(1)}%`
            : `${(u.pctAumento * 100).toFixed(1)}%`;
        }

        const fatTexto = !u.temFaturamento ? 'Não fatura' : formatarMoedaPdf(u.faturamentoAtual);

        const difTexto = !u.temMeta
          ? '—'
          : u.valorFaltante >= 0
            ? `+${formatarMoedaPdf(u.valorFaltante)}`
            : formatarMoedaPdf(u.valorFaltante);

        const difCor = !u.temMeta
          ? ([100, 116, 139] as const)
          : u.valorFaltante >= 0
            ? ([22, 101, 52] as const)
            : ([185, 28, 28] as const);

        const pctAtingidaTexto = !u.temMeta
          ? '—'
          : `${(u.pctMetaCompleta * 100).toFixed(1)}%`;

        const pctAtingidaCor = !u.temMeta
          ? ([100, 116, 139] as const)
          : u.pctMetaCompleta >= 1
            ? ([22, 101, 52] as const)
            : ([30, 41, 59] as const);

        const metaDiariaTexto = !u.temMeta
          ? '—'
          : `${formatarMoedaPdf(u.metaDiariaMedia)}/d`;

        const dadosLinha = [
          { val: fitText(unidadeNomeExibido, 54), align: 'left' as const, bold: true },
          { val: statusTexto, align: 'center' as const, bold: true, cor: statusCor },
          { val: metaTexto, align: 'right' as const, bold: false },
          { val: pctAjusteTexto, align: 'center' as const, bold: false },
          { val: fatTexto, align: 'right' as const, bold: true },
          { val: difTexto, align: 'right' as const, bold: true, cor: difCor },
          { val: pctAtingidaTexto, align: 'center' as const, bold: true, cor: pctAtingidaCor },
          { val: metaDiariaTexto, align: 'right' as const, bold: false },
        ];

        let curX = marginX;
        dadosLinha.forEach((cel, cIdx) => {
          const colDef = colunas[cIdx];
          doc.setFont('helvetica', cel.bold ? 'bold' : 'normal');
          doc.setFontSize(6.5);
          if (cel.cor) {
            doc.setTextColor(cel.cor[0], cel.cor[1], cel.cor[2]);
          } else {
            doc.setTextColor(30, 41, 59);
          }

          let tx = curX + 1.5;
          if (cel.align === 'right') tx = curX + colDef.width - 1.5;
          if (cel.align === 'center') tx = curX + colDef.width / 2;
          doc.text(cel.val, tx, currentY + 4.3, { align: cel.align });
          curX += colDef.width;
        });

        currentY += rowHeight;
      });

      // ─── LINHA DE TOTAIS GERAIS ───
      if (currentY + rowHeight + 2 > pageHeight - 16) {
        doc.addPage('a4', 'landscape');
        paginaAtual += 1;
        desenharCabecalhoPagina(paginaAtual);
        currentY = marginY + 24;
      }

      doc.setFillColor(224, 231, 255); // indigo-100
      doc.rect(marginX, currentY, contentWidth, rowHeight + 1.5, 'F');
      doc.setDrawColor(99, 102, 241);
      doc.setLineWidth(0.4);
      doc.line(marginX, currentY, marginX + contentWidth, currentY);
      doc.line(marginX, currentY + rowHeight + 1.5, marginX + contentWidth, currentY + rowHeight + 1.5);

      const totaisLinha = [
        { val: `TOTAL GERAL (${unidadesExportar.length} un/div)`, align: 'left' as const, bold: true },
        { val: `${totalMetasBatidas}/${totalComMeta} bat.`, align: 'center' as const, bold: true },
        { val: formatarMoedaPdf(totalMetaGrupo), align: 'right' as const, bold: true },
        { val: '—', align: 'center' as const, bold: false },
        { val: formatarMoedaPdf(totalFaturadoGrupo), align: 'right' as const, bold: true },
        {
          val: `${diferencaGrupo >= 0 ? '+' : ''}${formatarMoedaPdf(diferencaGrupo)}`,
          align: 'right' as const,
          bold: true,
          cor: diferencaGrupo >= 0 ? ([22, 101, 52] as const) : ([185, 28, 28] as const),
        },
        { val: `${pctMetaGrupo.toFixed(1)}%`, align: 'center' as const, bold: true },
        { val: '—', align: 'right' as const, bold: false },
      ];

      let curTotX = marginX;
      totaisLinha.forEach((tot, cIdx) => {
        const colDef = colunas[cIdx];
        doc.setFont('helvetica', tot.bold ? 'bold' : 'normal');
        doc.setFontSize(6.7);
        if (tot.cor) {
          doc.setTextColor(tot.cor[0], tot.cor[1], tot.cor[2]);
        } else {
          doc.setTextColor(15, 23, 42);
        }

        let tx = curTotX + 1.5;
        if (tot.align === 'right') tx = curTotX + colDef.width - 1.5;
        if (tot.align === 'center') tx = curTotX + colDef.width / 2;
        doc.text(tot.val, tx, currentY + 5.2, { align: tot.align });
        curTotX += colDef.width;
      });

      // ─── RODAPÉ DA ÚLTIMA PÁGINA ───
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, pageHeight - 8, marginX + contentWidth, pageHeight - 8);
      doc.text(
        'NF-SYSTEM Gestão e Rastreabilidade • Quadro Esquemático de Metas e Faturamento Mensal • Documento gerado eletronicamente.',
        marginX,
        pageHeight - 5
      );

      const nomeArquivo = `Quadro_Esquematico_Metas_${mesNome}_${anoSelecionado}.pdf`
        .replace(/\s+/g, '_')
        .replace(/[^\w.-]/g, '');

      doc.save(nomeArquivo);

      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'PDF do Quadro Esquemático exportado com sucesso!',
      });
      setModalExportarPdfQuadroAberto(false);
    } catch (err) {
      console.error('[QuadroEsquematico] Erro ao gerar PDF:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: 'Falha ao gerar o documento PDF do Quadro Esquemático.',
      });
    } finally {
      setGerandoPdfQuadro(false);
    }
  };

  const renderAbasModoVisao = () => (
    <div className="flex items-center bg-gray-100 p-1 rounded-2xl w-full shrink-0">
      <button
        type="button"
        onClick={() => setModoVisao('esquematico')}
        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${modoVisao === 'esquematico'
            ? 'bg-white text-[#2952F3] shadow-xs'
            : 'text-gray-600 hover:text-gray-900'
          }`}
      >
        Esquemático (Planilha)
      </button>
      <button
        type="button"
        onClick={() => setModoVisao('detalhado')}
        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${modoVisao === 'detalhado'
            ? 'bg-white text-[#2952F3] shadow-xs'
            : 'text-gray-600 hover:text-gray-900'
          }`}
      >
        Cards Detalhados
      </button>
      <button
        type="button"
        onClick={() => setModoVisao('diario')}
        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${modoVisao === 'diario'
            ? 'bg-white text-[#2952F3] shadow-xs'
            : 'text-gray-600 hover:text-gray-900'
          }`}
      >
        Metas Diárias
      </button>
      <button
        type="button"
        onClick={() => setModoVisao('comissoes')}
        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ml-auto ${modoVisao === 'comissoes'
            ? 'bg-white text-[#2952F3] shadow-xs'
            : 'text-gray-600 hover:text-gray-900'
          }`}
      >
        Comissões
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* FEEDBACK DE AÇÃO */}
      {feedbackMensagem && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-semibold transition shadow-sm ${feedbackMensagem.tipo === 'sucesso'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-red-50 border-red-200 text-red-950'
            }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {feedbackMensagem.tipo === 'sucesso' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="flex flex-col gap-0.5">
              {feedbackMensagem.isBancoDados && (
                <span className="font-extrabold text-red-800 uppercase tracking-wider text-[10.5px] flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-red-600" />
                  Alerta do Banco de Dados na Nuvem (Supabase)
                </span>
              )}
              <span className="leading-relaxed">{feedbackMensagem.texto}</span>
              {feedbackMensagem.detalheTecnico && feedbackMensagem.detalheTecnico !== feedbackMensagem.texto && (
                <span className="text-[11px] text-red-700/80 font-mono mt-0.5">
                  Diagnóstico: {feedbackMensagem.detalheTecnico}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            {feedbackMensagem.isBancoDados && (
              <button
                type="button"
                onClick={() => handleSalvarDadosNuvem(false)}
                disabled={salvandoNuvem}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shadow-xs"
                title="Tentar sincronizar dados novamente com a nuvem"
              >
                {salvandoNuvem ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Tentar Sincronizar Novamente
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedbackMensagem(null)}
              className="p-1.5 text-gray-500 hover:text-gray-800 rounded-lg hover:bg-black/5 cursor-pointer"
              title="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* CABEÇALHO COM BREADCRUMB E AÇÕES */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#E5E8F0] shadow-xs">
        <div className="flex items-center gap-4">
          <Link
            to="/app/financeiro?aba=faturamento"
            className="p-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-gray-600 hover:bg-[#2952F3] hover:text-white hover:border-[#2952F3] transition shadow-xs cursor-pointer group"
            title="Voltar ao Hub de Faturamento"
          >
            <ArrowLeft className="w-5 h-5 transition-transform group-hover:-translate-x-0.5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2952F3] border border-blue-200 text-[11px] font-bold uppercase tracking-wider">
                Rede Própria & Filiais
              </span>
              <span className="text-xs text-gray-400">•</span>
              {dadosFaturamento.isNovoModeloMesAtual ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                  Fechamento Mensal Independente
                </span>
              ) : (
                <span className="text-xs font-semibold text-gray-500">
                  Histórico Consolidado dos Caixas
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-1 flex items-center gap-2.5">
              <Building2 className="w-7 h-7 text-[#2952F3]" />
              Faturamento das Unidades & Metas
            </h1>
          </div>
        </div>

        {/* STATUS DE ARQUIVOS CARREGADOS E SINCRONIZAÇÃO */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* BOTÃO SALVAR DADOS NO SUPABASE / SINCRONIZAÇÃO AUTOMÁTICA */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Salvar Dados no Supabase"
              onClick={() => handleSalvarDadosNuvem(false)}
              disabled={salvandoNuvem}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer shadow-xs ${autoSyncAtivo
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200'
                : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-200'
                } disabled:opacity-60 disabled:cursor-not-allowed`}
              title={
                autoSyncAtivo
                  ? 'Sincronização em tempo real ativa no Supabase (Always-On). Clique para forçar gravação imediata de todos os dados.'
                  : 'Sincronizar e persistir todos os dados no Supabase.'
              }
            >
              {salvandoNuvem ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Salvando no Supabase...</span>
                </>
              ) : autoSyncAtivo ? (
                <>
                  <Cloud className="w-4 h-4 text-emerald-100" />
                  <span>Salvo na Nuvem (Automático)</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping" />
                </>
              ) : (
                <>
                  <CloudUpload className="w-4 h-4 text-white" />
                  <span>Salvar Dados no Supabase</span>
                </>
              )}
            </button>
            {ultimaSincronizacaoNuvem && (
              <span className="hidden sm:inline-flex items-center text-[10px] text-gray-500 font-medium bg-gray-50 px-2 py-1 rounded-lg border border-gray-200">
                Sync: {ultimaSincronizacaoNuvem.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
            {ehMatriz8188 && (
              <button
                type="button"
                onClick={() => setModalWorklab8188Aberta(true)}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-700 via-indigo-700 to-indigo-800 hover:from-blue-800 hover:to-indigo-900 text-white font-extrabold text-xs transition cursor-pointer shadow-md shadow-indigo-600/20 flex items-center gap-1.5"
                title="Central Worklab exclusiva para Matriz 8188 (Importação em lote das 10 unidades)"
              >
                <FileSpreadsheet className="w-4 h-4 text-cyan-300" />
                <span>Central Worklab (8188)</span>
                <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold text-white">Lote 10</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* AVISO DO NOVO MODELO (SE AGUARDANDO IMPORTAÇÃO MENSAL OU DIÁRIA) */}
      {dadosFaturamento.isNovoModeloMesAtual &&
        (!faturamentoMensalEnvelope || !faturamentoMensalEnvelope.itens?.length) &&
        (!faturamentoDiarioEnvelope || !faturamentoDiarioEnvelope.itens?.length) && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50/90 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-amber-900 shadow-xs">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-amber-100 text-amber-800 shrink-0">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-amber-950">
                  Aguardando importação de faturamento de {mesesNomes[mesSelecionado - 1]} de {anoSelecionado}
                </h4>
                <p className="text-amber-800 mt-0.5 leading-relaxed">
                  A partir de Agosto/2026, você pode importar tanto a <strong>planilha mensal fechada</strong> quanto lançar <strong>planilhas/relatórios diários (dia a dia)</strong>.
                  Os valores lançados dia a dia são somados automaticamente para concluir a meta de cada unidade!
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {ehMatriz8188 && (
                <button
                  type="button"
                  onClick={() => setModalWorklab8188Aberta(true)}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800 text-white font-extrabold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
                  title="Importar em lote do Worklab"
                >
                  <FileSpreadsheet className="w-4 h-4 text-cyan-300" />
                  <span>Central Worklab (8188)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setResultadoPreviaDiaria(null);
                  setErroPlanilhaDiaria(null);
                  setNomeArquivoDiarioCarregado('');
                  setModalImportacaoDiariaAberta(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Importar Diário</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setResultadoPreviaPlanilha(null);
                  setErroPlanilha(null);
                  setNomeArquivoCarregado('');
                  setModalImportacaoAberta(true);
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs transition cursor-pointer shadow-xs"
              >
                Importar Planilha
              </button>
            </div>
          </div>
        )}

      {/* AVISO INFORMATIVO DE FATURAMENTO DIÁRIO EM ANDAMENTO (QUANDO HÁ DIAS MAS NÃO HÁ PLANILHA MENSAL FECHADA) */}
      {dadosFaturamento.isNovoModeloMesAtual &&
        (!faturamentoMensalEnvelope || !faturamentoMensalEnvelope.itens?.length) &&
        faturamentoDiarioEnvelope &&
        faturamentoDiarioEnvelope.itens?.length > 0 && (
          <div className="rounded-3xl border border-indigo-200 bg-indigo-50/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-indigo-950 shadow-xs">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-indigo-100 text-indigo-700 shrink-0">
                <CalendarDays className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-indigo-950">
                  {`Faturamento Diário em Andamento (${dadosFaturamento.totalDiasComLancamentoDiario} dia(s) registrado(s))`}
                </h4>
                <p className="text-indigo-800 mt-0.5 leading-relaxed">
                  Os lançamentos diários somam atualmente <strong>{formatMoney(dadosFaturamento.totalDiarioGeral)}</strong> e estão abatendo progressivamente as metas de cada unidade. Você pode continuar importando novos dias ou importar a planilha mensal consolidada a qualquer momento.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalGerenciarDiasAberto(true)}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
                title="Visualizar lista de lançamentos diários"
              >
                <CalendarDays className="w-4 h-4 text-indigo-600" />
                <span>Ver Lançamentos</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setResultadoPreviaDiaria(null);
                  setErroPlanilhaDiaria(null);
                  setNomeArquivoDiarioCarregado('');
                  setModalImportacaoDiariaAberta(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>+ Lançar Outro Dia</span>
              </button>
            </div>
          </div>
        )}

      {/* KPI CARDS CONSOLIDADOS DO MÊS E FAIXA DE FORMAS DE PAGAMENTO (OCULTOS NA ABA DE COMISSÕES) */}
      {modoVisao !== 'comissoes' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Total Faturado no Mês */}
            <div className="rounded-3xl border border-blue-200 bg-linear-to-br from-blue-50/90 via-white to-indigo-50/50 p-6 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
                  Faturamento Consolidado
                </span>
                <span className="p-2.5 rounded-2xl bg-blue-100 text-[#2952F3]">
                  <TrendingUp className="w-5 h-5" />
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                  {formatMoney(dadosFaturamento.totalFaturadoGeral)}
                </h3>
                <div className="flex items-center gap-1.5 mt-2 text-xs text-blue-700 font-semibold">
                  <span>Mês: {mesesNomes[mesSelecionado - 1]}/{anoSelecionado}</span>
                </div>
              </div>
            </div>

            {/* Card 2: Meta Geral Consolidada */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Meta Total do Mês
                </span>
                <span className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
                  <Target className="w-5 h-5" />
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                  {formatMoney(dadosFaturamento.totalMetaGeral)}
                </h3>
                <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
                  <span>{dadosFaturamento.totalUnidadesComMeta} un. com meta:</span>
                  <span className={`font-bold ${dadosFaturamento.pctMetaGeral >= 1 ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {formatPercent(dadosFaturamento.pctMetaGeral)}
                  </span>
                </div>
                <div className="w-full bg-gray-100 h-2 rounded-full mt-1.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${dadosFaturamento.pctMetaGeral >= 1 ? 'bg-emerald-500' : 'bg-[#2952F3]'
                      }`}
                    style={{ width: `${Math.min(100, dadosFaturamento.pctMetaGeral * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Card 3: Metas Batidas */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Unidades com Meta Batida
                </span>
                <span className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="w-5 h-5" />
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                  {dadosFaturamento.qtdMetasBatidas} <span className="text-base text-gray-400 font-semibold">/ {dadosFaturamento.totalUnidadesComMeta}</span>
                </h3>
                <p className="mt-2 text-xs text-emerald-700 font-medium">
                  {dadosFaturamento.totalUnidadesComMeta === 0
                    ? 'Nenhuma unidade configurada com meta'
                    : dadosFaturamento.qtdMetasBatidas === dadosFaturamento.totalUnidadesComMeta
                      ? '🎉 100% das unidades com meta bateram a meta!'
                      : `${dadosFaturamento.totalUnidadesComMeta - dadosFaturamento.qtdMetasBatidas} unidades em busca da meta`}
                </p>
              </div>
            </div>

            {/* Card 4: Comparativo com Mês Anterior */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Mês Anterior (Realizado)
                </span>
                <span className="p-2.5 rounded-2xl bg-purple-50 text-purple-600">
                  <Calendar className="w-5 h-5" />
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
                  {formatMoney(dadosFaturamento.totalMesAntGeral)}
                </h3>
                <div className="flex items-center gap-1.5 mt-2 text-xs">
                  {dadosFaturamento.totalFaturadoGeral >= dadosFaturamento.totalMesAntGeral ? (
                    <span className="text-emerald-700 font-bold flex items-center gap-0.5">
                      <TrendingUp className="w-3.5 h-3.5" />
                      +
                      {dadosFaturamento.totalMesAntGeral > 0
                        ? formatPercent((dadosFaturamento.totalFaturadoGeral - dadosFaturamento.totalMesAntGeral) / dadosFaturamento.totalMesAntGeral)
                        : '100%'} vs mês anterior
                    </span>
                  ) : (
                    <span className="text-rose-700 font-bold flex items-center gap-0.5">
                      <TrendingDown className="w-3.5 h-3.5" />
                      {formatPercent((dadosFaturamento.totalFaturadoGeral - dadosFaturamento.totalMesAntGeral) / dadosFaturamento.totalMesAntGeral)} vs mês anterior
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Faixa de Totais por Forma de Pagamento no Fechamento Mensal */}
          {dadosFaturamento.isNovoModeloMesAtual && dadosFaturamento.totalFaturadoGeral > 0 && (
            <div className={`grid grid-cols-2 ${(dadosFaturamento.totalOutrosGeral || 0) > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-3.5 bg-white p-4 sm:p-5 rounded-3xl border border-emerald-200/80 shadow-xs`}>
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-gray-500 block">Dinheiro (Espécie)</span>
                  <span className="text-base font-extrabold text-gray-900">{formatMoney(dadosFaturamento.totalDinheiroGeral)}</span>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100">
                <div className="p-2.5 rounded-xl bg-blue-100 text-[#2952F3]">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-gray-500 block">Pix</span>
                  <span className="text-base font-extrabold text-gray-900">{formatMoney(dadosFaturamento.totalPixGeral)}</span>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-100">
                <div className="p-2.5 rounded-xl bg-indigo-100 text-indigo-800">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-gray-500 block">Cartão Débito</span>
                  <span className="text-base font-extrabold text-gray-900">{formatMoney(dadosFaturamento.totalDebitoGeral)}</span>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-purple-50/70 border border-purple-100">
                <div className="p-2.5 rounded-xl bg-purple-100 text-purple-800">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-gray-500 block">Cartão Crédito</span>
                  <span className="text-base font-extrabold text-gray-900">{formatMoney(dadosFaturamento.totalCreditoGeral)}</span>
                </div>
              </div>
              {(dadosFaturamento.totalOutrosGeral || 0) > 0 && (
                <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-100">
                  <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800">
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-500 block">Outros Meios</span>
                    <span className="text-base font-extrabold text-gray-900">{formatMoney(dadosFaturamento.totalOutrosGeral)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Abas de Modo de Visualização (Exibidas acima do filtro quando nos modos Esquemático, Cards e Diário) */}
      {modoVisao !== 'comissoes' && renderAbasModoVisao()}

      {/* BARRA UNIFICADA DE FILTRO E SELEÇÃO DE UNIDADES (Esquemático, Cards Detalhados e Metas Diárias) */}
      {modoVisao !== 'comissoes' && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-3xl border border-[#E5E8F0] shadow-xs">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {modoVisao === 'diario' ? (
              /* No modo Diário: Seletor Direto de Unidades (Sem campo de pesquisa textual) */
              <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-2xl px-3.5 py-2 shadow-2xs text-xs">
                <span className="text-gray-500 font-bold text-xs whitespace-nowrap">Unidade:</span>
                <select
                  value={unidadeFoco}
                  onChange={(e) => {
                    const sel = e.target.value;
                    setUnidadeFoco(sel);
                    setTermoBusca(sel !== 'todas' ? sel : '');
                  }}
                  className="bg-transparent font-extrabold text-[#2952F3] focus:outline-none cursor-pointer text-xs sm:text-sm"
                >
                  <option value="todas">-- Todas as Unidades --</option>
                  {nomesUnidades.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              /* Nos modos Esquemático e Cards Detalhados: Campo de Busca Rápida com Autocomplete */
              <>
                <div className="relative flex-1 min-w-[240px] max-w-md">
                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={termoBusca}
                      onFocus={() => setDropdownUnidadesAberto(true)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTermoBusca(val);
                        const matchExato = nomesUnidades.find(
                          (u) => normalizarTexto(u) === normalizarTexto(val.trim())
                        );
                        if (matchExato) {
                          setUnidadeFoco(matchExato);
                        } else if (!val.trim()) {
                          setUnidadeFoco('todas');
                        }
                      }}
                      placeholder="Digite para buscar ou selecione a unidade..."
                      className="w-full pl-9 pr-9 py-2.5 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                    />
                    {termoBusca || unidadeFoco !== 'todas' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTermoBusca('');
                          setUnidadeFoco('todas');
                          setDropdownUnidadesAberto(false);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                        title="Limpar seleção de unidade"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDropdownUnidadesAberto((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                        title="Ver lista de unidades"
                      >
                        <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${dropdownUnidadesAberto ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </div>

                  {dropdownUnidadesAberto && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setDropdownUnidadesAberto(false)}
                      />
                      <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-gray-200 shadow-xl z-30 max-h-60 overflow-y-auto divide-y divide-gray-100 p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setUnidadeFoco('todas');
                            setTermoBusca('');
                            setDropdownUnidadesAberto(false);
                          }}
                          className={`w-full text-left px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${unidadeFoco === 'todas' && !termoBusca
                              ? 'bg-blue-50 text-[#2952F3]'
                              : 'text-gray-700 hover:bg-gray-50'
                            }`}
                        >
                          <span>Todas as Unidades ({nomesUnidades.length})</span>
                          {unidadeFoco === 'todas' && !termoBusca && (
                            <CheckCircle2 className="w-4 h-4 text-[#2952F3]" />
                          )}
                        </button>
                        {nomesUnidades
                          .filter((u) => {
                            if (!termoBusca.trim()) return true;
                            return normalizarTexto(u).includes(normalizarTexto(termoBusca.trim()));
                          })
                          .map((u) => {
                            const estaSelecionada =
                              unidadeFoco === u ||
                              (termoBusca && normalizarTexto(u) === normalizarTexto(termoBusca.trim()));
                            return (
                              <button
                                key={u}
                                type="button"
                                onClick={() => {
                                  setUnidadeFoco(u);
                                  setTermoBusca(u);
                                  setDropdownUnidadesAberto(false);
                                }}
                                className={`w-full text-left px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${estaSelecionada
                                    ? 'bg-blue-50 text-[#2952F3]'
                                    : 'text-gray-700 hover:bg-gray-50'
                                  }`}
                              >
                                <span>{u}</span>
                                {estaSelecionada && (
                                  <CheckCircle2 className="w-4 h-4 text-[#2952F3]" />
                                )}
                              </button>
                            );
                          })}
                      </div>
                    </>
                  )}
                </div>

                {/* Badge da unidade selecionada */}
                {unidadeFoco !== 'todas' && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-blue-50 text-[#2952F3] border border-blue-200 shrink-0">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>{unidadeFoco}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setUnidadeFoco('todas');
                        setTermoBusca('');
                      }}
                      className="hover:text-blue-900 ml-0.5 cursor-pointer"
                      title="Remover filtro de unidade"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
              </>
            )}
          </div>

          {/* Seletor de Competência (Mês / Ano) */}
          <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
            <CalendarioCompetenciaInput
              mes={mesSelecionado}
              ano={anoSelecionado}
              onChange={(novoMes, novoAno) => {
                setMesSelecionado(novoMes);
                setAnoSelecionado(novoAno);
              }}
              ariaLabel="Selecionar mês e ano de competência"
            />
          </div>
        </div>
      )}

      {/* MODO 1: TABELA ESQUEMÁTICA E DINÂMICA (ESTILO DA PLANILHA ORIGINAL) */}
      {modoVisao === 'esquematico' && (
        <div className="rounded-3xl border border-[#E5E8F0] bg-white overflow-hidden shadow-sm">
          <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
                <Target className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-gray-900">
                  Quadro Esquemático de Metas e Faturamento Mensal
                </h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-gray-500">
                    Competência: <strong className="text-gray-800">{mesesNomes[mesSelecionado - 1]}/{anoSelecionado}</strong>
                  </span>
                  <span className="text-xs text-gray-400">•</span>
                  <span className="text-xs text-gray-500">
                    {unidadesFiltradas.length} unidade(s) listada(s)
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAbrirModalExportarPdfQuadro}
                className="px-3 py-1.5 rounded-xl bg-[#2952F3] hover:bg-blue-700 text-white shadow-2xs text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer hover:shadow"
                title="Exportar Quadro Esquemático de Metas e Faturamento em PDF (todas ou seleção de unidades)"
              >
                <FileText className="w-3.5 h-3.5 text-white" />
                <span>Exportar PDF</span>
              </button>

              <button
                type="button"
                onClick={handleAbrirModalConfigUnidades}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 shadow-2xs text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer hover:border-blue-300"
                title="Configurar quais unidades possuem faturamento comercial e metas"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2952F3]" />
                <span>Configurar Unidades</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUnidadeFiltroHistorico('');
                  setModalHistoricoReferenciaAberta(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 shadow-2xs text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer hover:border-blue-300"
                title="Visualizar faturamentos dos períodos anteriores (M-1, M-2, M-3 e Ano Anterior)"
              >
                <History className="w-3.5 h-3.5 text-[#2952F3]" />
                <span>Ver Períodos Anteriores</span>
              </button>

              {nomesUnidades.some(
                (u) => configUnidades[normalizarTexto(obterNomeCanonicoUnidade(u))]?.visivelNoFaturamento === false
              ) && (
                  <button
                    type="button"
                    onClick={() => setMostrarOcultasNaTabela(!mostrarOcultasNaTabela)}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${mostrarOcultasNaTabela
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    title={mostrarOcultasNaTabela ? 'Ocultar unidades desativadas' : 'Exibir também unidades desativadas'}
                  >
                    {mostrarOcultasNaTabela ? (
                      <EyeOff className="w-3.5 h-3.5 text-blue-600" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-gray-400" />
                    )}
                    <span>{mostrarOcultasNaTabela ? 'Ocultar Inativas' : 'Mostrar Inativas'}</span>
                  </button>
                )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-auto">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Unidade</th>
                  <th className="py-2.5 px-2 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right font-extrabold text-blue-800" title="Meta corporativa planejada para o mês">
                    Meta Mensal
                  </th>
                  <th className="py-2.5 px-2 text-center" title="Percentual de ajuste da meta">% de Ajuste</th>
                  <th className="py-2.5 px-3 text-right">Faturamento</th>
                  <th className="py-2.5 px-3 text-right" title="Faltante ou Excedente da Meta">Diferença</th>
                  <th className="py-2.5 px-2 text-center">% Atingida</th>
                  <th className="py-2.5 px-3 text-right" title="Meta Diária Planejada fixa (Meta Mensal ÷ Dias Úteis) e Ritmo Diário Restante">Meta Diária</th>
                  <th className="py-2.5 px-2 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {unidadesFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-gray-400 font-medium">
                      Nenhuma unidade encontrada para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  unidadesFiltradas.map((u) => {
                    return (
                      <tr
                        key={u.identificadorUnico || u.unidade}
                        className={`hover:bg-blue-50/40 transition ${!u.visivelNoFaturamento ? 'opacity-50 bg-gray-50/40' : ''
                          }`}
                      >
                        <td className="py-2.5 px-3 font-bold text-gray-900">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Building2 className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            <span className="truncate max-w-[130px] lg:max-w-none" title={u.unidade}>{u.unidade}</span>
                            {u.isDivisao && (
                              <span
                                className="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0"
                                title={`Divisão de metas da unidade: ${u.divisaoNome}`}
                              >
                                <Users className="w-2.5 h-2.5 text-indigo-600" />
                                <span>{u.divisaoNome}</span>
                              </span>
                            )}
                            {u.isCadastradaInativa && (
                              <span
                                className="text-[9px] px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-medium shrink-0"
                                title="Esta unidade foi desativada no cadastro geral de unidades (/app/configuracoes/unidades), mas seus dados deste mês anterior permanecem registrados."
                              >
                                Desativada no Cadastro
                              </span>
                            )}
                            {!u.visivelNoFaturamento && !u.isCadastradaInativa && (
                              <span className="text-[9px] px-1 py-0.5 rounded-md bg-gray-200 text-gray-600 font-normal shrink-0">
                                Inativa
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          {!u.temMeta ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-500 border border-gray-200">
                              Sem Meta
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${u.metaBatida
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-100 text-amber-800 border border-amber-200'
                                }`}
                            >
                              {u.metaBatida ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  Alcançada
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-3 h-3 text-amber-600" />
                                  Não Alcançado
                                </>
                              )}
                            </span>
                          )}
                        </td>
                        {/* 3. Meta Mensal */}
                        <td className="py-2.5 px-3 text-right font-extrabold text-blue-800 bg-blue-50/20 whitespace-nowrap">
                          {!u.temMeta ? (
                            <span className="text-gray-400 italic text-xs font-normal">Sem meta</span>
                          ) : (
                            formatMoney(u.meta)
                          )}
                        </td>

                        {/* 4. % de Ajuste */}
                        <td className="py-2.5 px-2 text-center font-medium text-gray-600 whitespace-nowrap">
                          {!u.temMeta ? (
                            <span className="text-gray-400">—</span>
                          ) : u.pctAumento !== 0 ? (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${u.pctAumento > 0
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-orange-50 text-orange-700'
                                }`}
                            >
                              {u.pctAumento > 0 ? `+${formatPercent(u.pctAumento)}` : formatPercent(u.pctAumento)}
                            </span>
                          ) : (
                            <span className="text-gray-400">0%</span>
                          )}
                        </td>

                        {/* 5. Faturamento */}
                        <td className="py-2.5 px-3 text-right">
                          {!u.temFaturamento ? (
                            <span className="text-gray-400 italic text-xs font-medium">Não fatura</span>
                          ) : (
                            <>
                              <div className="font-extrabold text-gray-900 whitespace-nowrap">
                                {formatMoney(u.faturamentoAtual)}
                              </div>
                              {u.qtdDiasLancados > 0 && (
                                <div className="flex justify-end mt-0.5">
                                  <span
                                    className="inline-flex items-center gap-1 text-[9px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded"
                                    title={`Soma de ${u.qtdDiasLancados} dia(s) registrados em Metas Diárias`}
                                  >
                                    <CalendarDays className="w-2.5 h-2.5 text-indigo-600 shrink-0" />
                                    <span>{u.qtdDiasLancados}d em Metas Diárias</span>
                                  </span>
                                </div>
                              )}
                              {u.temDetalhesFormas && (
                                <div className="flex flex-wrap justify-end gap-1 mt-1 text-[9px] font-semibold text-gray-500 max-w-[200px] ml-auto">
                                  {u.formasPagamento.dinheiro > 0 && (
                                    <span className="px-1 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-100 whitespace-nowrap" title={`Dinheiro: ${formatMoney(u.formasPagamento.dinheiro)}`}>
                                      Din: {formatMoney(u.formasPagamento.dinheiro)}
                                    </span>
                                  )}
                                  {u.formasPagamento.pix > 0 && (
                                    <span className="px-1 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-100 whitespace-nowrap" title={`Pix: ${formatMoney(u.formasPagamento.pix)}`}>
                                      Pix: {formatMoney(u.formasPagamento.pix)}
                                    </span>
                                  )}
                                  {u.formasPagamento.debito > 0 && (
                                    <span className="px-1 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-100 whitespace-nowrap" title={`Débito: ${formatMoney(u.formasPagamento.debito)}`}>
                                      Déb: {formatMoney(u.formasPagamento.debito)}
                                    </span>
                                  )}
                                  {u.formasPagamento.credito > 0 && (
                                    <span className="px-1 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-100 whitespace-nowrap" title={`Crédito: ${formatMoney(u.formasPagamento.credito)}`}>
                                      Créd: {formatMoney(u.formasPagamento.credito)}
                                    </span>
                                  )}
                                  {(u.formasPagamento.outros || 0) > 0 && (
                                    <span className="px-1 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-100 whitespace-nowrap" title={`Outros Meios: ${formatMoney(u.formasPagamento.outros)}`}>
                                      Out: {formatMoney(u.formasPagamento.outros)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                          {!u.temMeta ? (
                            <span className="text-gray-400">—</span>
                          ) : (
                            <span
                              className={
                                u.valorFaltante >= 0
                                  ? 'text-emerald-700 font-bold'
                                  : 'text-rose-600 font-bold'
                              }
                            >
                              {u.valorFaltante >= 0 ? `+${formatMoney(u.valorFaltante)}` : formatMoney(u.valorFaltante)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center font-bold whitespace-nowrap">
                          {!u.temMeta ? (
                            <span className="text-gray-400 text-xs font-normal">—</span>
                          ) : (
                            <span
                              className={
                                u.pctMetaCompleta >= 1
                                  ? 'text-emerald-600 font-extrabold'
                                  : 'text-gray-700'
                              }
                            >
                              {formatPercent(u.pctMetaCompleta)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium whitespace-nowrap">
                          {!u.temMeta ? (
                            <span className="text-gray-400">—</span>
                          ) : (
                            <div>
                              <div className="font-extrabold text-gray-900 text-xs" title={`Meta Diária Planejada fixa: ${formatMoney(u.metaDiariaMedia)}/dia (${u.diasUteis} dias úteis)`}>
                                {formatMoney(u.metaDiariaMedia)}
                                <span className="text-[10px] text-gray-500 font-normal">/d</span>
                              </div>
                              {u.metaBatida ? (
                                <span className="text-emerald-600 font-bold text-[10px] inline-flex items-center gap-0.5">
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  ALCANÇADA
                                </span>
                              ) : (
                                <span
                                  className="text-[10px] text-amber-700 font-semibold block mt-0.5"
                                  title={`Ritmo restante necessário: faltam ${formatMoney(u.valorFaltante < 0 ? Math.abs(u.valorFaltante) : 0)} em ${u.diasRestantes} dias restantes`}
                                >
                                  Faltam {formatMoney(u.mediaDiariaNecessaria)}/d
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {dadosFaturamento.isNovoModeloMesAtual && (
                              <button
                                type="button"
                                onClick={() =>
                                  abrirModalAjusteUnidade(
                                    u.unidade,
                                    u.faturamentoAtual,
                                    u.formasPagamento,
                                    u.divisaoId,
                                    u.divisaoNome
                                  )
                                }
                                className="p-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 transition cursor-pointer shadow-2xs border border-indigo-100"
                                title="Visualizar meios de pagamento da unidade (Metas Diárias)"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                abrirModalAjustarFaturamentoMes(
                                  u.unidade,
                                  anoSelecionado,
                                  mesSelecionado,
                                  u.faturamentoAtual,
                                  u.divisaoId,
                                  u.divisaoNome,
                                  `${mesesNomes[mesSelecionado - 1]} de ${anoSelecionado}`
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-600 hover:text-white text-amber-800 font-semibold text-[10px] transition cursor-pointer shadow-2xs border border-amber-200"
                              title={`Ajustar Faturamento de ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado} (substitui totalmente o valor)`}
                            >
                              Ajustar Fat.
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const metaVal = u.meta || 0;
                                const diasVal = u.diasUteis || 21;
                                const mediaVal = u.mediaBase || 0;
                                let pctVal = u.pctAumento;
                                if ((pctVal === 0 || isNaN(pctVal)) && mediaVal > 0 && metaVal > 0 && Math.abs(metaVal - mediaVal) > 0.01) {
                                  pctVal = (metaVal - mediaVal) / mediaVal;
                                }
                                const pctStr = (!isNaN(pctVal) && pctVal !== 0)
                                  ? (Math.round(pctVal * 1000) / 10).toString()
                                  : '0';
                                setModalMetaAberta({
                                  unidadeNome: u.unidade,
                                  divisaoId: u.divisaoId,
                                  divisaoNome: u.divisaoNome,
                                  metaCalculada: metaVal,
                                  metaManual: currencyInputFormatter.format(metaVal),
                                  pctAumento: pctStr,
                                  diasUteis: diasVal.toString(),
                                  faturamentoMesAnt: (u.fatMesAntReal || u.faturamentoMesAnt) > 0 ? currencyInputFormatter.format(u.fatMesAntReal || u.faturamentoMesAnt) : '',
                                  faturamentoAnoAnt: (u.fatAnoAntReal || u.faturamentoAnoAnt) > 0 ? currencyInputFormatter.format(u.fatAnoAntReal || u.faturamentoAnoAnt) : '',
                                  faturamentoMes2: (u.fatMes2Real || u.faturamentoMes2) > 0 ? currencyInputFormatter.format(u.fatMes2Real || u.faturamentoMes2) : '',
                                  faturamentoMes3: (u.fatMes3Real || u.faturamentoMes3) > 0 ? currencyInputFormatter.format(u.fatMes3Real || u.faturamentoMes3) : '',
                                  mediaBase: u.mediaBase,
                                  fatMesAntReal: u.fatMesAntReal,
                                  fatAnoAntReal: u.fatAnoAntReal,
                                  fatMes2Real: u.fatMes2Real,
                                  fatMes3Real: u.fatMes3Real,
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-bold text-[10px] transition cursor-pointer shadow-2xs border ${u.isMetaSalva
                                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border-emerald-300'
                                : 'bg-gray-100 hover:bg-[#2952F3] hover:text-white text-gray-700 border-gray-200'
                                }`}
                              title={
                                u.isMetaSalva
                                  ? 'Meta configurada e salva (Clique para editar)'
                                  : 'Ajustar Meta / Dias Úteis'
                              }
                            >
                              <Target
                                className={`w-3 h-3 ${u.isMetaSalva ? 'text-emerald-700' : 'text-gray-500'
                                  }`}
                              />
                              <span>Meta</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {unidadesFiltradas.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-100/90 font-extrabold text-xs text-gray-900 border-t-2 border-gray-300">
                    <td className="py-3 px-3 uppercase tracking-wider">TOTAL GERAL</td>
                    <td className="py-3 px-2 text-center text-emerald-800 text-[11px] whitespace-nowrap">
                      {dadosFaturamento.qtdMetasBatidas}/{dadosFaturamento.totalUnidadesComMeta} batidas
                    </td>
                    {/* 3. Meta Mensal */}
                    <td className="py-3 px-3 text-right text-blue-900 font-extrabold text-xs sm:text-sm bg-blue-100/40 whitespace-nowrap">
                      {formatMoney(dadosFaturamento.totalMetaGeral)}
                    </td>

                    {/* 4. % de Ajuste */}
                    <td className="py-3 px-2 text-center text-gray-400">-</td>

                    {/* 5. Faturamento */}
                    <td className="py-3 px-3 text-right text-[#1E3A8A] text-xs sm:text-sm whitespace-nowrap">
                      {formatMoney(dadosFaturamento.totalFaturadoGeral)}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <span
                        className={
                          dadosFaturamento.totalFaturadoGeral >= dadosFaturamento.totalMetaGeral
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }
                      >
                        {formatMoney(dadosFaturamento.totalFaturadoGeral - dadosFaturamento.totalMetaGeral)}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-center text-emerald-700 font-extrabold whitespace-nowrap">
                      {formatPercent(dadosFaturamento.pctMetaGeral)}
                    </td>
                    <td colSpan={2} className="py-3 px-3"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* MODO 2: CARDS DETALHADOS POR UNIDADE */}
      {modoVisao === 'detalhado' && (
        !temFiltroUnidadeAtivo ? (
          <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2952F3] mx-auto mb-3">
              <Search className="w-7 h-7" />
            </div>
            <h3 className="text-base font-extrabold text-gray-900">
              Selecione ou busque uma unidade para visualizar os Cards Detalhados
            </h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
              Utilize o campo de busca acima ou clique em uma das unidades cadastradas para ver o desempenho detalhado.
            </p>
            <div className="pt-4 flex flex-wrap justify-center gap-2 max-w-3xl mx-auto">
              {nomesUnidades.map((nomeU) => (
                <button
                  key={nomeU}
                  type="button"
                  onClick={() => {
                    setUnidadeFoco(nomeU);
                    setTermoBusca(nomeU);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-blue-50 hover:border-[#2952F3] hover:text-[#2952F3] text-xs font-bold text-gray-700 transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                >
                  <Building2 className="w-3.5 h-3.5 text-gray-400" />
                  <span>{nomeU}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {unidadesFiltradas.map((u) => (
              <div
                key={u.unidade}
                className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-lg font-bold text-gray-900">{u.unidade}</h4>
                        <span className="text-xs text-gray-500">
                          {u.totalCaixasRegistrados} caixas no período
                        </span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${u.metaBatida
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                    >
                      {u.metaBatida ? 'Alcançada' : 'Não Alcançado'}
                    </span>
                  </div>

                  <div className="mt-5 space-y-3">
                    <div className="flex justify-between items-baseline">
                      <span className="text-xs font-semibold text-gray-500">Faturamento Realizado:</span>
                      <span className="text-xl font-extrabold text-gray-900">{formatMoney(u.faturamentoAtual)}</span>
                    </div>

                    <div className="flex justify-between items-baseline">
                      <span className="text-xs font-semibold text-gray-500">Meta Estabelecida:</span>
                      <span className="text-sm font-bold text-blue-700">{formatMoney(u.meta)}</span>
                    </div>

                    {/* Barra de Progresso */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-gray-400">Progresso da Meta</span>
                        <span className={`font-bold ${u.metaBatida ? 'text-emerald-600' : 'text-blue-700'}`}>
                          {formatPercent(u.pctMetaCompleta)}
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${u.metaBatida ? 'bg-emerald-500' : 'bg-[#2952F3]'
                            }`}
                          style={{ width: `${Math.min(100, u.pctMetaCompleta * 100)}%` }}
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-gray-100 space-y-2 text-xs">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-gray-700">Faturamentos de Referência</span>
                        <span className="text-[10px] font-extrabold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md border border-blue-100">
                          Média Base: {formatMoney(u.mediaBase)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
                        <div className="bg-gray-50 p-2 rounded-xl">
                          <span className="text-gray-400 block truncate" title={`Mês Anterior: ${mesesNomes[dadosFaturamento.periodos.p1.mes - 1]}`}>
                            M-1 ({mesesNomes[dadosFaturamento.periodos.p1.mes - 1].slice(0, 3)})
                          </span>
                          <strong className="text-gray-800 font-bold">{formatMoney(u.faturamentoMesAnt)}</strong>
                        </div>
                        <div className="bg-gray-50 p-2 rounded-xl">
                          <span className="text-gray-400 block truncate" title={`Mês 2: ${mesesNomes[dadosFaturamento.periodos.p2.mes - 1]}`}>
                            M-2 ({mesesNomes[dadosFaturamento.periodos.p2.mes - 1].slice(0, 3)})
                          </span>
                          <strong className="text-gray-800 font-bold">{formatMoney(u.faturamentoMes2)}</strong>
                        </div>
                        <div className="bg-gray-50 p-2 rounded-xl">
                          <span className="text-gray-400 block truncate" title={`Mês 3: ${mesesNomes[dadosFaturamento.periodos.p3.mes - 1]}`}>
                            M-3 ({mesesNomes[dadosFaturamento.periodos.p3.mes - 1].slice(0, 3)})
                          </span>
                          <strong className="text-gray-800 font-bold">{formatMoney(u.faturamentoMes3)}</strong>
                        </div>
                        <div className="bg-gray-50 p-2 rounded-xl">
                          <span className="text-gray-400 block truncate" title={`Ano Anterior: ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado - 1}`}>
                            Ano Ant.
                          </span>
                          <strong className="text-gray-800 font-bold">{formatMoney(u.faturamentoAnoAnt)}</strong>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-0.5 text-gray-500">
                        <span>% Aumento da Meta:</span>
                        <strong className="text-blue-700">{u.pctAumento > 0 ? `+${formatPercent(u.pctAumento)}` : formatPercent(u.pctAumento)}</strong>
                      </div>
                    </div>

                    {/* Detalhamento das Formas de Pagamento (quando disponíveis) */}
                    {u.temDetalhesFormas && (
                      <div className="pt-2 border-t border-gray-100">
                        <span className="text-[10px] font-bold uppercase text-gray-400 block mb-1.5">
                          Formas de Pagamento
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <div className="flex justify-between items-center px-2 py-1 rounded-xl bg-emerald-50/70 border border-emerald-100">
                            <span className="text-emerald-900 font-medium">Dinheiro:</span>
                            <strong className="text-emerald-800 font-extrabold">{formatMoney(u.formasPagamento.dinheiro)}</strong>
                          </div>
                          <div className="flex justify-between items-center px-2 py-1 rounded-xl bg-blue-50/70 border border-blue-100">
                            <span className="text-blue-900 font-medium">Pix:</span>
                            <strong className="text-blue-800 font-extrabold">{formatMoney(u.formasPagamento.pix)}</strong>
                          </div>
                          <div className="flex justify-between items-center px-2 py-1 rounded-xl bg-indigo-50/70 border border-indigo-100">
                            <span className="text-indigo-900 font-medium">Débito:</span>
                            <strong className="text-indigo-800 font-extrabold">{formatMoney(u.formasPagamento.debito)}</strong>
                          </div>
                          <div className="flex justify-between items-center px-2 py-1 rounded-xl bg-purple-50/70 border border-purple-100">
                            <span className="text-purple-900 font-medium">Crédito:</span>
                            <strong className="text-purple-800 font-extrabold">{formatMoney(u.formasPagamento.credito)}</strong>
                          </div>
                          {(u.formasPagamento.outros || 0) > 0 && (
                            <div className="col-span-2 flex justify-between items-center px-2 py-1 rounded-xl bg-amber-50/70 border border-amber-100">
                              <span className="text-amber-900 font-medium">Outros Meios:</span>
                              <strong className="text-amber-800 font-extrabold">{formatMoney(u.formasPagamento.outros)}</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-xs text-gray-500 font-medium">
                    {u.metaBatida
                      ? `Excedente: +${formatMoney(u.valorFaltante)}`
                      : `Faltam: ${formatMoney(Math.abs(u.valorFaltante))}`}
                  </span>
                  <div className="flex items-center gap-2">
                    {dadosFaturamento.isNovoModeloMesAtual && (
                      <button
                        type="button"
                        onClick={() =>
                          abrirModalAjusteUnidade(
                            u.unidade,
                            u.faturamentoAtual,
                            u.formasPagamento,
                            u.divisaoId,
                            u.divisaoNome
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200 px-2.5 py-1 rounded-xl transition cursor-pointer shadow-2xs"
                        title="Visualizar Meios de Pagamento (Metas Diárias)"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Meios de Pagamento</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setUnidadeFoco(u.unidade);
                        setTermoBusca(u.unidade);
                        setModoVisao('diario');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#2952F3] hover:underline cursor-pointer"
                    >
                      Ver Metas Diárias <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* MODO 3: VISUALIZAÇÃO ESQUEMÁTICA DIÁRIA DO MÊS */}
      {modoVisao === 'diario' && (
        <div className="space-y-6">
          {unidadesFiltradas.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-50 text-gray-400 mx-auto mb-2">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-base font-extrabold text-gray-900">
                Nenhuma unidade encontrada para "{termoBusca || unidadeFoco}"
              </h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
                Verifique a digitação ou selecione outra unidade no seletor acima.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTermoBusca('');
                  setUnidadeFoco('todas');
                }}
                className="mt-3 px-4 py-2 rounded-xl bg-[#2952F3] text-white text-xs font-bold hover:bg-blue-700 transition cursor-pointer"
              >
                Ver Todas as Unidades ({dadosFaturamento.unidadesStats.length})
              </button>
            </div>
          ) : (
            unidadesFiltradas.map((u) => (
              <div key={u.identificadorUnico || u.unidade} className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                      <Building2 className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-extrabold text-gray-900">{u.unidade}</h3>
                        {u.isDivisao && (
                          <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <Users className="w-3.5 h-3.5 text-indigo-600" />
                            <span>{u.divisaoNome}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500">
                        Faturamento total: <strong className="text-gray-900">{formatMoney(u.faturamentoAtual)}</strong> | Meta:{' '}
                        <strong className="text-blue-700">{formatMoney(u.meta)}</strong> | Meta Diária: <strong className="text-gray-700">{formatMoney(u.metaDiariaMedia)}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold ${u.metaBatida ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                    >
                      {u.metaBatida ? 'Alcançada' : 'Não Alcançado'}
                    </span>
                  </div>
                </div>

                {/* AVISO DO MODELO DE FATURAMENTO DIÁRIO E MENSAL */}
                {dadosFaturamento.isNovoModeloMesAtual && (
                  u.qtdDiasLancados > 0 ? (
                    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-indigo-900 shadow-xs">
                      <div className="flex items-start gap-3">
                        <CalendarDays className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h4 className="font-extrabold text-sm text-indigo-950">
                            Faturamento Diário Ativo ({u.qtdDiasLancados} dia(s) registrado(s) no mês)
                          </h4>
                          <p className="text-indigo-800 leading-relaxed">
                            Esta unidade possui lançamentos diários totalizando <strong>{formatMoney(u.totalDiarioUnidade)}</strong> somados na conclusão da meta ({formatMoney(u.meta)}). Cada dia lançado alimenta os cards do calendário abaixo.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                        <button
                          type="button"
                          onClick={() => {
                            handleAbrirLancamentoManualDiario(u.unidade, undefined, u.divisaoId, u.divisaoNome);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>+ Lançar Caixa do Dia</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResultadoPreviaDiaria(null);
                            setErroPlanilhaDiaria(null);
                            setNomeArquivoDiarioCarregado('');
                            setModalImportacaoDiariaAberta(true);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
                        >
                          <CalendarPlus className="w-4 h-4" />
                          <span>+ Importar Planilha</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-blue-200 bg-blue-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-blue-900 shadow-xs">
                      <div className="flex items-start gap-3">
                        <Info className="w-5 h-5 text-[#2952F3] shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h4 className="font-extrabold text-sm text-blue-950">
                            Metas Diárias em Hiato Operacional (Fechamento Mensal Independente)
                          </h4>
                          <p className="text-blue-800 leading-relaxed">
                            A partir de Agosto/2026, a alimentação do faturamento desta unidade foi desvinculada dos caixas diários de receita. A <strong>meta calculada automaticamente ({formatMoney(u.meta)})</strong> e a sua <strong>média diária planejada ({formatMoney(u.metaDiariaMedia)}/dia em {u.diasUteis} dias úteis)</strong> se mantêm ativas. Você pode importar a planilha mensal ou lançar relatórios diários dia a dia para que os valores alimentem este calendário e abatam a meta!
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                        <button
                          type="button"
                          onClick={() => {
                            handleAbrirLancamentoManualDiario(u.unidade, undefined, u.divisaoId, u.divisaoNome);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-[#2952F3] hover:bg-blue-700 text-white font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          <span>+ Lançar Caixa do Dia</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResultadoPreviaDiaria(null);
                            setErroPlanilhaDiaria(null);
                            setNomeArquivoDiarioCarregado('');
                            setModalImportacaoDiariaAberta(true);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-white hover:bg-blue-50 border border-blue-200 text-[#2952F3] font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5"
                        >
                          <CalendarPlus className="w-4 h-4" />
                          <span>Importar Diário</span>
                        </button>
                      </div>
                    </div>
                  )
                )}

                {/* Grid diário do mês */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
                  {u.evolucaoDias.map((dia) => {
                    const diaNum = dia.data.split('-')[2];
                    const teveFaturamento = dia.faturadoDia > 0;
                    const isDiarioImportado = Boolean(dia.itemDiario);
                    const temCaixas = dia.qtdCaixas > 0;
                    return (
                      <div
                        key={dia.data}
                        onClick={() => {
                          setDataReferenciaDiaria(dia.data);
                          setResultadoPreviaDiaria(null);
                          setErroPlanilhaDiaria(null);
                          setNomeArquivoDiarioCarregado('');
                          setModalImportacaoDiariaAberta(true);
                        }}
                        title={`Clique para importar o movimento do Dia ${diaNum} (${dia.data.split('-').reverse().join('/')}) da unidade ${u.unidade}`}
                        className={`p-3 rounded-2xl border text-center transition cursor-pointer hover:shadow-md hover:scale-[1.02] relative group select-none ${dia.atingiuMetaDia
                          ? 'border-emerald-200 bg-emerald-50/60 hover:border-emerald-400'
                          : teveFaturamento
                            ? 'border-amber-200 bg-amber-50/40 hover:border-amber-400'
                            : 'border-gray-100 bg-gray-50/50 hover:border-indigo-300 hover:bg-indigo-50/40'
                          }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold text-gray-500">
                          <span className="flex items-center gap-1">
                            Dia {diaNum}
                            {(isDiarioImportado || temCaixas) && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-indigo-600 inline-block"
                                title="Movimento diário registrado"
                              />
                            )}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAbrirLancamentoManualDiario(u.unidade, dia.data, u.divisaoId, u.divisaoNome);
                              }}
                              className="p-0.5 rounded-md hover:bg-indigo-100 hover:text-indigo-700 transition text-gray-400 opacity-0 group-hover:opacity-100"
                              title={`Lançar / Editar caixa do Dia ${diaNum} manualmente`}
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            {dia.atingiuMetaDia ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Upload className="w-3 h-3 text-gray-300 opacity-0 group-hover:opacity-100 group-hover:text-indigo-600 transition" />
                            )}
                          </div>
                        </div>
                        <p className="mt-1 text-xs font-extrabold text-gray-900">
                          {teveFaturamento ? formatMoney(dia.faturadoDia) : '-'}
                        </p>
                        <span
                          className={`text-[9px] font-bold block mt-0.5 ${dia.diferenca >= 0 ? 'text-emerald-700' : 'text-gray-400'
                            }`}
                        >
                          {teveFaturamento
                            ? dia.diferenca >= 0
                              ? `+${formatMoney(dia.diferenca)}`
                              : formatMoney(dia.diferenca)
                            : isDiarioImportado || temCaixas ? 'Sem vendas' : 'Sem caixa'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODO 4: PAINEL DE COMISSÕES */}
      {modoVisao === 'comissoes' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Cabeçalho da Aba de Comissões e Ações */}
          <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-black text-gray-900 tracking-tight">
                    Apuração de Comissões & Bonificações
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800">
                    {mesesNomes[mesSelecionado - 1]} / {anoSelecionado}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1 max-w-2xl">
                  Demonstrativo consolidado de remuneração variável por unidade e atendente, considerando a garantia mínima de Porto Seguro, bonificação por meta batida (1% do faturamento), ajuda de custo e incentivos.
                </p>
              </div>
            </div>

            {/* Botões de Ação e Exportação */}
            <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto shrink-0">
              <button
                type="button"
                onClick={handleAbrirModalConfigColaboradores}
                className="px-3.5 py-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 hover:bg-purple-100 transition text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                title="Configurar colaboradores por unidade e definir comissões individuais diferentes"
              >
                <Users className="w-4 h-4 text-purple-600" />
                <span>Separar por Colaboradores</span>
              </button>
              <button
                type="button"
                onClick={handleBaixarPdfComissoes}
                className="px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 active:bg-red-200 border border-red-200 text-red-700 transition text-xs font-black flex items-center gap-2 shadow-xs cursor-pointer"
                title="Baixar relatório completo de comissões do mês em formato PDF"
              >
                <FileText className="w-4 h-4 text-red-600" />
                <span>Baixar pdf</span>
              </button>
            </div>
          </div>

          {/* Diretrizes de Remuneração Variável (Recolhível e Clean) */}
          <div className="rounded-2xl bg-white border border-[#E5E8F0] shadow-2xs overflow-hidden transition-all duration-200">
            <button
              type="button"
              onClick={() => setDiretrizesComissaoExpandidas(!diretrizesComissaoExpandidas)}
              className="w-full p-3.5 sm:p-4 flex items-center justify-between gap-3 text-left hover:bg-gray-50/70 transition cursor-pointer"
              title={diretrizesComissaoExpandidas ? 'Recolher diretrizes de remuneração' : 'Expandir diretrizes de remuneração'}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-blue-50 text-[#2952F3] shrink-0">
                  <Info className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                      Diretrizes de Remuneração Variável
                    </span>
                    <span className="text-xs text-gray-400 font-normal hidden md:inline">•</span>
                    <span className="text-xs text-gray-500 truncate hidden md:inline">
                      Critérios aplicados no cálculo mensal de comissões, bônus e garantias
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-bold text-[#2952F3] bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl border border-blue-200/80 transition shrink-0">
                <span>{diretrizesComissaoExpandidas ? 'Recolher critérios' : 'Ver critérios e regras'}</span>
                {diretrizesComissaoExpandidas ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </div>
            </button>

            {diretrizesComissaoExpandidas && (
              <div className="p-4 pt-1 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50/40">
                <div className="p-3 rounded-xl bg-white border border-slate-100 shadow-2xs flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Target className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-gray-900">Comissão Variável</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                      Percentual sobre as vendas do período, configurado por unidade ou colaborador.
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-white border border-slate-100 shadow-2xs flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-gray-900">Porto Seguro</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                      Piso salarial assegurado caso as comissões apuradas fiquem abaixo do valor mínimo.
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-white border border-slate-100 shadow-2xs flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Award className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-gray-900">Bônus por Meta</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                      Bonificação adicional concedida ao atingir ou superar a meta de vendas do mês.
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-white border border-slate-100 shadow-2xs flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Coins className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-gray-900">Incentivos & Convênios</h4>
                    <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                      Ajuda de custo, premiação por faixas e comissões especiais corporativas.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Cards de Métricas e Totais de Comissões (KPIs) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Total Geral */}
            <div className="p-5 rounded-3xl bg-white border border-[#E5E8F0] shadow-xs hover:border-[#2952F3] transition flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-gray-500">Previsão Salarial Total</span>
                <div className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
                  <DollarSign className="w-5 h-5" />
                </div>
              </div>
              <div>
                <h3 className="text-2xl font-black text-gray-900 tracking-tight">
                  {formatMoney(dadosComissoes.totalPagoGeral)}
                </h3>
                <div className="flex flex-wrap items-center justify-between gap-1 mt-1 text-[11px] font-semibold">
                  <span className="text-gray-400">{dadosComissoes.totalUnidadesComissao} unidades/divisões apuradas</span>
                  {dadosComissoes.totalPrevisaoSalarioMetaGeral > 0 && (
                    <span className="text-emerald-700 font-bold" title="Previsão salarial global caso 100% das unidades atinjam suas metas">
                      Cenário 100% meta: {formatMoney(dadosComissoes.totalPrevisaoSalarioMetaGeral)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Card 2: Comissão por Faturamento & Bônus de Meta */}
            <div className="p-5 rounded-3xl bg-white border border-emerald-100 shadow-xs hover:border-emerald-300 transition flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-gray-500">Comissão por Faturamento + Bônus Meta</span>
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                  <Award className="w-5 h-5" />
                </div>
              </div>
              <div>
                <h3 className="text-2xl font-black text-emerald-700 tracking-tight">
                  {formatMoney(dadosComissoes.totalComissaoHojeGeral + dadosComissoes.totalBonusMetaGeral)}
                </h3>
                <p className="text-[11px] font-bold text-emerald-600 mt-1 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Faturamento: {formatMoney(dadosComissoes.totalComissaoHojeGeral)} | Meta: {formatMoney(dadosComissoes.totalBonusMetaGeral)}</span>
                </p>
              </div>
            </div>

            {/* Card 3: Salário Base & Porto Seguro */}
            <div className="p-5 rounded-3xl bg-white border border-blue-100 shadow-xs hover:border-blue-300 transition flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-gray-500">Salário Base & Piso</span>
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <ShieldCheck className="w-5 h-5" />
                </div>
              </div>
              <div>
                <h3 className="text-2xl font-black text-blue-700 tracking-tight">
                  {formatMoney(
                    (dadosComissoes.totalSalarioBaseGeral || 0) + dadosComissoes.totalPortoSeguroGeral
                  )}
                </h3>
                <p className="text-[11px] font-semibold text-gray-500 mt-1">
                  Salário Base: {formatMoney(dadosComissoes.totalSalarioBaseGeral || 0)} | Piso: {formatMoney(dadosComissoes.totalPortoSeguroGeral)}
                </p>
              </div>
            </div>

            {/* Card 4: Ajuda de Custo & Especiais */}
            <div className="p-5 rounded-3xl bg-white border border-purple-100 shadow-xs hover:border-purple-300 transition flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-gray-500">Ajuda Custo & Especiais</span>
                <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
                  <Coins className="w-5 h-5" />
                </div>
              </div>
              <div>
                <h3 className="text-2xl font-black text-purple-700 tracking-tight">
                  {formatMoney(
                    dadosComissoes.totalAjudaCustoGeral +
                    dadosComissoes.totalBonusFaturamentoGeral +
                    dadosComissoes.totalComissoesEspeciaisGeral
                  )}
                </h3>
                <p className="text-[11px] font-semibold text-gray-500 mt-1">
                  Ajuda: {formatMoney(dadosComissoes.totalAjudaCustoGeral)} | Especiais: {formatMoney(dadosComissoes.totalComissoesEspeciaisGeral)}
                </p>
              </div>
            </div>
          </div>

          {/* Abas de Modo de Visualização (Posicionadas simetricamente logo acima do filtro de pesquisa) */}
          {renderAbasModoVisao()}

          {/* Barra de Filtros, Visualizações e Busca */}
          <div className="rounded-3xl border border-[#E5E8F0] bg-white p-4 shadow-xs flex flex-col xl:flex-row items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full xl:w-auto">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Pesquisar unidade, divisão ou atendente..."
                  value={termoBuscaComissao}
                  onChange={(e) => setTermoBuscaComissao(e.target.value)}
                  className="w-full pl-10 pr-9 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs focus:bg-white focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3] outline-hidden transition"
                />
                {termoBuscaComissao && (
                  <button
                    type="button"
                    onClick={() => setTermoBuscaComissao('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Seletor de Modo: Visão Essencial vs Visão Detalhada vs Comissão Prevista */}
              <div className="inline-flex flex-wrap items-center p-1 bg-gray-100 rounded-xl border border-gray-200 text-xs w-full sm:w-auto justify-center shrink-0">
                <button
                  type="button"
                  onClick={() => setModoVisualizacaoComissao('essencial')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${modoVisualizacaoComissao === 'essencial'
                      ? 'bg-white text-[#2952F3] shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                    }`}
                  title="Visão Essencial e Consolidada: exibe apenas os valores fundamentais sem poluição visual"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Visão Essencial</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModoVisualizacaoComissao('detalhada')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${modoVisualizacaoComissao === 'detalhada'
                      ? 'bg-white text-gray-900 shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                    }`}
                  title="Visão Detalhada: exibe todas as 13 colunas analíticas individualizadas"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Visão Detalhada</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModoVisualizacaoComissao('prevista')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${modoVisualizacaoComissao === 'prevista'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                    }`}
                  title="Comissão Prevista: exibe apenas as comissões previstas das unidades no cenário de 100% da meta"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>Comissão Prevista</span>
                </button>
              </div>

              {/* Seletor de Mês e Ano */}
              <CalendarioCompetenciaInput
                mes={mesSelecionado}
                ano={anoSelecionado}
                onChange={(novoMes, novoAno) => {
                  setMesSelecionado(novoMes);
                  setAnoSelecionado(novoAno);
                }}
                ariaLabel="Selecionar mês e ano das comissões"
              />
            </div>

            {/* Ações e Filtros de Inativas */}
            <div className="flex flex-wrap items-center gap-1.5 w-full xl:w-auto justify-start xl:justify-end">
              <button
                type="button"
                onClick={() => setFiltroComissao('todas')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${filtroComissao === 'todas'
                  ? 'bg-[#2952F3] text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
              >
                Todas ({dadosComissoes.totalUnidadesComissao})
              </button>

              {nomesUnidades.some(
                (u) =>
                  configUnidades[normalizarTexto(obterNomeCanonicoUnidade(u))]?.visivelNoFaturamento === false ||
                  isUnidadeInativaNoCadastro(u, unidadesList)
              ) && (
                  <button
                    type="button"
                    onClick={() => setMostrarOcultasNaTabela(!mostrarOcultasNaTabela)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${mostrarOcultasNaTabela
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    title={mostrarOcultasNaTabela ? 'Ocultar unidades desativadas' : 'Exibir também unidades desativadas'}
                  >
                    {mostrarOcultasNaTabela ? (
                      <EyeOff className="w-3.5 h-3.5 text-blue-600" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-gray-400" />
                    )}
                    <span>{mostrarOcultasNaTabela ? 'Ocultar Inativas' : 'Mostrar Inativas'}</span>
                  </button>
                )}
            </div>
          </div>

          {/* Tabela de Apuração de Comissões por Unidade */}
          <div className="rounded-3xl border border-[#E5E8F0] bg-white overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse table-auto">
                {modoVisualizacaoComissao === 'essencial' ? (
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-500">
                      <th className="py-3 px-3">Unidade / Colaborador</th>
                      <th className="py-3 px-3 text-right">Faturamento & Meta</th>
                      <th className="py-3 px-3 text-right" title="Soma consolidada de comissão por vendas + bônus de meta">Comissões & Bônus</th>
                      <th className="py-3 px-3 text-right" title="Salário Base fixo ou garantia mínima de Porto Seguro">Salário Base / Piso</th>
                      <th className="py-3 px-3 text-right" title="Ajuda de custo e comissões especiais corporativas (PASC, Médicos, Prefeituras)">Incentivos & Extras</th>
                      <th className="py-3 px-3 text-right" title="Remuneração total prevista a pagar">Salário Total</th>
                      <th className="py-3 px-2 text-center">Ações</th>
                    </tr>
                  </thead>
                ) : modoVisualizacaoComissao === 'prevista' ? (
                  <thead>
                    <tr className="bg-emerald-50/70 border-b border-emerald-200/70 text-[10px] font-black uppercase tracking-wider text-emerald-900">
                      <th className="py-3 px-3">Unidade / Colaborador</th>
                      <th className="py-3 px-3 text-right" title="Faturamento simulado considerando 100% da meta atingida">Faturamento Previsto & Meta</th>
                      <th className="py-3 px-3 text-right" title="Comissão sobre vendas + bônus de meta no cenário de meta batida">Comissões & Bônus (Prev.)</th>
                      <th className="py-3 px-3 text-right" title="Salário Base fixo ou garantia mínima de Porto Seguro">Salário Base / Piso</th>
                      <th className="py-3 px-3 text-right" title="Ajuda de custo e comissões especiais corporativas">Incentivos & Extras</th>
                      <th className="py-3 px-3 text-right" title="Previsão salarial total caso a unidade atinja 100% da meta">Salário Total Previsto</th>
                      <th className="py-3 px-2 text-center">Ações</th>
                    </tr>
                  </thead>
                ) : (
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-500">
                      <th className="py-2.5 px-2.5">Unidade</th>
                      <th className="py-2.5 px-1.5 text-center" title="Pacientes e Exames no mês (GAP 8)">Operac.</th>
                      <th className="py-2.5 px-2 text-right">Faturamento</th>
                      <th className="py-2.5 px-1.5 text-center">Status da Meta</th>
                      <th className="py-2.5 px-2 text-right" title="Comissão por Faturamento">Comissão</th>
                      <th className="py-2.5 px-2 text-right" title="Bônus de Meta Padrão (% fixo sobre a meta da unidade ao bater a meta - sem desconto toxicológico)">Bônus Padrão</th>
                      <th className="py-2.5 px-2 text-right" title="Faixas Condicionais de Bônus de Meta (com dedução de toxicológicos se ativa)">Faixas Bônus Meta</th>
                      <th className="py-2.5 px-2 text-right" title="Bônus por Faixa de Faturamento">Bônus Faixa</th>
                      <th className="py-2.5 px-2 text-right" title="Salário Base Fixo somado integralmente e Garantia Mínima de Porto Seguro">Salário Base / Piso</th>
                      <th className="py-2.5 px-2 text-right" title="Ajuda de Custo">Aj. Custo</th>
                      <th className="py-2.5 px-2 text-right" title="PASC, Médico e Prefeitura">Especiais</th>
                      <th className="py-2.5 px-2.5 text-right" title="Previsão Salarial Total">Salário Total</th>
                      <th className="py-2.5 px-1.5 text-center">Ações</th>
                    </tr>
                  </thead>
                )}
                <tbody className="divide-y divide-gray-100 text-xs">
                  {comissoesFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={modoVisualizacaoComissao === 'detalhada' ? 13 : 7} className="py-12 text-center text-gray-400">
                        <Percent className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                        <p className="font-semibold text-gray-600">Nenhuma unidade encontrada com os filtros selecionados.</p>
                        <p className="text-[11px] text-gray-400 mt-1">Ajuste os termos de busca ou filtros acima.</p>
                      </td>
                    </tr>
                  ) : (
                    comissoesFiltradas.map((item) => {
                      const { calc } = item;
                      const somaEspeciais =
                        calc.comissoesEspeciaisTotal !== undefined
                          ? calc.comissoesEspeciaisTotal
                          : calc.comissaoPascValor + calc.comissaoMedicoValor + calc.comissaoPrefeituraValor;

                      // Valores consolidados para a Visão Essencial
                      const comissaoTotalVariavel =
                        calc.comissaoHojeValor +
                        (calc.bonusMetaPadraoValor ?? 0) +
                        (calc.bonusMetaFaixasValor ?? 0) +
                        calc.bonusFaturamentoValor;

                      const extrasTotal = calc.ajudaCustoValor + somaEspeciais;

                      // Previsão de Meta Batida (Cenário onde a unidade atinge 100% da meta)
                      const temMetaDefinida = Boolean(item.temMeta && item.meta > 0);
                      const fatPrevisto = temMetaDefinida ? Math.max(item.meta, item.faturamentoAtual) : item.faturamentoAtual;
                      const calcPrevisto = item.calcPrevisto || calcularComissaoUnidade(
                        item.unidade,
                        item.divisaoId,
                        item.divisaoNome,
                        item.meta,
                        fatPrevisto,
                        true,
                        item.regra
                      );

                      const somaEspeciaisPrevista =
                        calcPrevisto.comissoesEspeciaisTotal !== undefined
                          ? calcPrevisto.comissoesEspeciaisTotal
                          : calcPrevisto.comissaoPascValor + calcPrevisto.comissaoMedicoValor + calcPrevisto.comissaoPrefeituraValor;

                      const comissaoTotalVariavelPrevista =
                        calcPrevisto.comissaoHojeValor +
                        (calcPrevisto.bonusMetaPadraoValor ?? 0) +
                        (calcPrevisto.bonusMetaFaixasValor ?? 0) +
                        calcPrevisto.bonusFaturamentoValor;

                      const extrasTotalPrevisto = calcPrevisto.ajudaCustoValor + somaEspeciaisPrevista;

                      // RENDERIZAÇÃO EXCLUSIVA DE COMISSÃO PREVISTA (CENÁRIO 100% DA META POR UNIDADE)
                      if (modoVisualizacaoComissao === 'prevista') {
                        return (
                          <tr
                            key={`${item.identificadorUnico}__somente_prevista`}
                            className={`bg-emerald-50/25 hover:bg-emerald-50/60 transition-colors group ${item.visivelNoFaturamento === false || item.isCadastradaInativa ? 'opacity-50' : ''
                              }`}
                          >
                            {/* 1. Unidade / Colaborador + selo Comissão prevista */}
                            <td className="py-3 px-3">
                              <div className="flex flex-col gap-1 pl-2.5 border-l-2 border-emerald-500">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-gray-900 group-hover:text-emerald-800 transition text-xs whitespace-nowrap">
                                    {item.unidade}
                                  </span>
                                  {item.divisaoNome && (
                                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
                                      {item.divisaoNome}
                                    </span>
                                  )}
                                  <span
                                    className={`inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full font-extrabold border shrink-0 ${temMetaDefinida
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                        : 'bg-gray-100 text-gray-600 border-gray-200'
                                      }`}
                                    title={
                                      temMetaDefinida
                                        ? 'Previsão calculada caso a unidade atinja 100% da meta'
                                        : 'Unidade sem meta definida no mês (calculado sobre o faturamento atual)'
                                    }
                                  >
                                    <Sparkles className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                                    <span>Comissão prevista</span>
                                  </span>
                                </div>

                                {item.nomeColaborador && (
                                  <div className="flex items-center gap-1">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-50 text-purple-700 border border-purple-200 shadow-2xs">
                                      <User className="w-2.5 h-2.5 text-purple-600 shrink-0" />
                                      <span>{item.nomeColaborador}</span>
                                      {item.cargoColaborador && (
                                        <span className="text-purple-500 font-normal text-[9px]">({item.cargoColaborador})</span>
                                      )}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* 2. Faturamento Previsto & Meta */}
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="flex flex-col items-end gap-0.5 leading-tight">
                                <span className="font-black text-emerald-900 text-xs">
                                  {formatMoney(fatPrevisto)}
                                </span>
                                {temMetaDefinida ? (
                                  <>
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                      <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                      <span>Meta Batida</span>
                                    </span>
                                    <span className="text-[10px] text-gray-400 font-normal">
                                      Meta: {formatMoney(item.meta)}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-[10px] text-gray-400 font-medium">Sem meta definida</span>
                                )}
                              </div>
                            </td>

                            {/* 3. Comissões & Bônus previstos */}
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {comissaoTotalVariavelPrevista > 0 ? (
                                <div className="flex flex-col items-end leading-tight gap-0.5">
                                  <span className="font-bold text-emerald-700 text-xs">
                                    {formatMoney(comissaoTotalVariavelPrevista)}
                                  </span>
                                  <div className="flex items-center gap-1 flex-wrap justify-end text-[10px] text-emerald-700 font-medium">
                                    {((calcPrevisto.bonusMetaPadraoValor ?? 0) + (calcPrevisto.bonusMetaFaixasValor ?? 0)) > 0 && (
                                      <span title="Bônus por bater a meta">
                                        Bônus: {formatMoney((calcPrevisto.bonusMetaPadraoValor ?? 0) + (calcPrevisto.bonusMetaFaixasValor ?? 0))}
                                      </span>
                                    )}
                                    {calcPrevisto.comissaoHojeValor > 0 && (
                                      <span title="Comissão sobre faturamento">
                                        • Fat: {formatMoney(calcPrevisto.comissaoHojeValor)}
                                      </span>
                                    )}
                                    {calcPrevisto.bonusFaturamentoValor > 0 && (
                                      <span title="Bônus por faixa de faturamento">
                                        • Faixa: {formatMoney(calcPrevisto.bonusFaturamentoValor)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* 4. Salário Base / Piso */}
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {calcPrevisto.salarioBaseValor > 0 ? (
                                <span className="font-bold text-blue-900 text-xs">
                                  {formatMoney(calcPrevisto.salarioBaseValor)}
                                </span>
                              ) : calcPrevisto.portoSeguroAtivo ? (
                                <div className="flex flex-col items-end leading-tight gap-0.5">
                                  <span className="font-bold text-blue-700 text-xs">
                                    {formatMoney(calcPrevisto.portoSeguroValor)}
                                  </span>
                                  <span className="text-[9px] text-blue-600 font-bold">Porto Seguro</span>
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* 5. Incentivos & Extras */}
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {extrasTotalPrevisto > 0 ? (
                                <div className="flex flex-col items-end leading-tight gap-0.5">
                                  <span className="font-bold text-purple-700 text-xs">
                                    {formatMoney(extrasTotalPrevisto)}
                                  </span>
                                  <div className="flex items-center gap-1 text-[10px] text-gray-500 font-medium">
                                    {calcPrevisto.ajudaCustoValor > 0 && (
                                      <span>Ajuda: {formatMoney(calcPrevisto.ajudaCustoValor)}</span>
                                    )}
                                    {somaEspeciaisPrevista > 0 && (
                                      <span>• Esp.: {formatMoney(somaEspeciaisPrevista)}</span>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* 6. Salário Total Previsto */}
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-950 border border-emerald-300 font-black text-xs sm:text-sm shadow-2xs">
                                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                                <span>{formatMoney(calcPrevisto.salarioPrevisaoTotal)}</span>
                              </div>
                            </td>

                            {/* 7. Ações */}
                            <td className="py-3 px-2 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleAbrirModalComissao(item)}
                                className="p-1.5 rounded-lg bg-white hover:bg-emerald-600 hover:text-white border border-emerald-200 text-emerald-700 transition shadow-2xs cursor-pointer inline-flex items-center justify-center mx-auto"
                                title="Editar regras de comissão, colaborador e valores desta unidade"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      }

                      // RENDERIZAÇÃO DA VISÃO ESSENCIAL (7 COLUNAS LIMPAS E DIRETAS)
                      if (modoVisualizacaoComissao === 'essencial') {
                        return (
                          <Fragment key={item.identificadorUnico}>
                            <tr
                              className={`hover:bg-blue-50/30 transition-colors group ${item.visivelNoFaturamento === false || item.isCadastradaInativa
                                  ? 'opacity-50 bg-gray-50/40'
                                  : ''
                                }`}
                            >
                              {/* 1. Unidade / Colaborador */}
                              <td className="py-3 px-3">
                                <div className="flex flex-col gap-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-gray-900 group-hover:text-[#2952F3] transition text-xs whitespace-nowrap">
                                      {item.unidade}
                                    </span>
                                    {item.divisaoNome && (
                                      <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
                                        {item.divisaoNome}
                                      </span>
                                    )}
                                    {item.isCadastradaInativa && (
                                      <span
                                        className="text-[9px] px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-medium shrink-0"
                                        title="Esta unidade foi desativada no cadastro geral de unidades"
                                      >
                                        Desativada no Cadastro
                                      </span>
                                    )}
                                    {item.visivelNoFaturamento === false && !item.isCadastradaInativa && (
                                      <span className="text-[9px] px-1 py-0.5 rounded-md bg-gray-200 text-gray-600 font-normal shrink-0">
                                        Inativa
                                      </span>
                                    )}
                                  </div>

                                  {item.nomeColaborador && (
                                    <div className="flex items-center gap-1">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-50 text-purple-700 border border-purple-200 shadow-2xs">
                                        <User className="w-2.5 h-2.5 text-purple-600 shrink-0" />
                                        <span>{item.nomeColaborador}</span>
                                        {item.cargoColaborador && (
                                          <span className="text-purple-500 font-normal text-[9px]">({item.cargoColaborador})</span>
                                        )}
                                      </span>
                                    </div>
                                  )}

                                  {item.regra.supervisorVendasAtivo && (
                                    <div className="flex items-center gap-1">
                                      <span
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs"
                                        title={`Supervisor de Vendas: + ${formatMoney(calc.supervisorValorTotal)} (${calc.supervisorPercentualBateuMeta}% se bater meta / ${calc.supervisorPercentualNaoBateuMeta}% se não bater meta das filiais)`}
                                      >
                                        <TrendingUp className="w-2.5 h-2.5 text-indigo-600 shrink-0" />
                                        <span>Supervisor Filiais: +{formatMoney(calc.supervisorValorTotal)}</span>
                                      </span>
                                    </div>
                                  )}

                                  {((item as any).pacientesAtendidosMes > 0 || (item as any).examesMes > 0) && (
                                    <span className="text-[10px] text-gray-400 font-medium">
                                      {(item as any).pacientesAtendidosMes ?? 0} pac • {(item as any).examesMes ?? 0} ex.
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* 2. Faturamento & Meta */}
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div className="flex flex-col items-end gap-1">
                                  <span className="font-bold text-gray-900 text-xs">
                                    {formatMoney(item.faturamentoAtual)}
                                  </span>
                                  {item.visivelNoFaturamento === false || item.isCadastradaInativa ? (
                                    <span className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[9px] font-semibold bg-gray-100 text-gray-500 border border-gray-200">
                                      Unidade Inativa
                                    </span>
                                  ) : calc.bateuMeta ? (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                      <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                      <span>Alcançada</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                      <XCircle className="w-2.5 h-2.5 text-amber-600" />
                                      <span>Não Alcançado</span>
                                    </span>
                                  )}
                                  {item.meta > 0 && (
                                    <span className="text-[10px] text-gray-400 font-normal">
                                      Meta: {formatMoney(item.meta)}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* 3. Comissões & Bônus */}
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                {comissaoTotalVariavel > 0 ? (
                                  <div className="flex flex-col items-end leading-tight gap-0.5">
                                    <span className="font-bold text-emerald-700 text-xs">
                                      {formatMoney(comissaoTotalVariavel)}
                                    </span>
                                    <div className="flex items-center gap-1 flex-wrap justify-end text-[10px] text-gray-500 font-medium">
                                      {calc.comissaoHojeValor > 0 && ((calc.bonusMetaPadraoValor ?? 0) + (calc.bonusMetaFaixasValor ?? 0) + calc.bonusFaturamentoValor) > 0 ? (
                                        <span title="Comissão sobre Faturamento">Fat: {formatMoney(calc.comissaoHojeValor)}</span>
                                      ) : calc.comissaoHojeValor > 0 ? (
                                        <span title="Comissão sobre Faturamento">Comissão s/ Fat.</span>
                                      ) : null}
                                      {((calc.bonusMetaPadraoValor ?? 0) + (calc.bonusMetaFaixasValor ?? 0)) > 0 && (
                                        <span className="text-teal-700 font-semibold" title="Bônus de Meta">
                                          {calc.comissaoHojeValor > 0 && '• '}Bônus: {formatMoney((calc.bonusMetaPadraoValor ?? 0) + (calc.bonusMetaFaixasValor ?? 0))}
                                        </span>
                                      )}
                                      {calc.bonusFaturamentoValor > 0 && (
                                        <span className="text-amber-700 font-semibold" title="Bônus por Faixa de Faturamento">
                                          • Faixa: {formatMoney(calc.bonusFaturamentoValor)}
                                        </span>
                                      )}
                                    </div>
                                    {calc.descontoToxicologicoAtivo && calc.toxicologicoValorTotal > 0 && (
                                      <span
                                        className="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200"
                                        title={`Desconto Toxicológico aplicado: - ${formatMoney(calc.toxicologicoValorTotal)}`}
                                      >
                                        <FlaskConical className="w-2.5 h-2.5 text-amber-600" />
                                        <span>- {formatMoney(calc.toxicologicoValorTotal)} tox.</span>
                                      </span>
                                    )}
                                  </div>
                                ) : calc.descontoToxicologicoAtivo && calc.toxicologicoValorTotal > 0 ? (
                                  <div className="flex flex-col items-end leading-tight gap-0.5">
                                    <span className="text-gray-300 font-semibold">—</span>
                                    <span
                                      className="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200"
                                      title={`Desconto Toxicológico configurado: - ${formatMoney(calc.toxicologicoValorTotal)}`}
                                    >
                                      <FlaskConical className="w-2.5 h-2.5 text-amber-600" />
                                      <span>- {formatMoney(calc.toxicologicoValorTotal)}</span>
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-gray-300 font-semibold">—</span>
                                )}
                              </td>

                              {/* 4. Salário Base / Piso */}
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                {calc.salarioBaseValor > 0 ? (
                                  <div className="flex flex-col items-end leading-tight gap-0.5">
                                    <span className="font-bold text-blue-900 text-xs">
                                      {formatMoney(calc.salarioBaseValor)}
                                    </span>
                                    {calc.portoSeguroAtivo && (
                                      <span className="text-[9px] text-blue-600 font-bold" title={`Garantia mínima (Porto Seguro) garantida: ${formatMoney(calc.portoSeguroValor)}`}>
                                        Piso Acionado
                                      </span>
                                    )}
                                  </div>
                                ) : calc.portoSeguroAtivo ? (
                                  <div className="flex flex-col items-end leading-tight gap-0.5">
                                    <span className="font-bold text-blue-700 text-xs">
                                      {formatMoney(calc.portoSeguroValor)}
                                    </span>
                                    <span className="text-[9px] text-blue-600 font-bold">Porto Seguro</span>
                                  </div>
                                ) : item.regra.desativarPortoSeguro || item.regra.portoSeguroValor === 0 ? (
                                  <span className="text-[9px] text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded border border-gray-100">Desat.</span>
                                ) : (
                                  <span className="text-gray-300 font-semibold">—</span>
                                )}
                              </td>

                              {/* 5. Incentivos & Extras */}
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                {extrasTotal > 0 ? (
                                  <div className="flex flex-col items-end leading-tight gap-0.5">
                                    <span className="font-bold text-purple-700 text-xs">
                                      {formatMoney(extrasTotal)}
                                    </span>
                                    <div className="flex items-center gap-1 text-[10px] text-gray-500 font-medium">
                                      {calc.ajudaCustoValor > 0 && somaEspeciais > 0 ? (
                                        <span title="Ajuda de Custo">Ajuda: {formatMoney(calc.ajudaCustoValor)}</span>
                                      ) : calc.ajudaCustoValor > 0 ? (
                                        <span title="Ajuda de Custo Fixa">Ajuda de custo</span>
                                      ) : null}
                                      {somaEspeciais > 0 && (
                                        <span className="text-teal-700 font-semibold" title="Comissões Especiais (Convênios, Médicos, Prefeituras)">
                                          {calc.ajudaCustoValor > 0 && '• '}Esp.: {formatMoney(somaEspeciais)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-gray-300 font-semibold">—</span>
                                )}
                              </td>

                              {/* 6. Salário Total */}
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <span className="text-xs sm:text-sm font-black text-gray-900 group-hover:text-[#2952F3] transition">
                                  {formatMoney(calc.salarioPrevisaoTotal)}
                                </span>
                              </td>

                              {/* 7. Ações */}
                              <td className="py-3 px-2 text-center whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleAbrirModalComissao(item)}
                                  className="p-1.5 rounded-lg bg-gray-50 hover:bg-[#2952F3] hover:text-white border border-gray-200 text-gray-600 transition shadow-2xs cursor-pointer inline-flex items-center justify-center mx-auto"
                                  title="Editar regras de comissão, colaborador e valores desta unidade"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>

                          </Fragment>
                        );
                      }

                      return (
                        <Fragment key={item.identificadorUnico}>
                          <tr
                            className={`hover:bg-blue-50/30 transition-colors group ${item.visivelNoFaturamento === false || item.isCadastradaInativa
                                ? 'opacity-50 bg-gray-50/40'
                                : ''
                              }`}
                          >
                            {/* Unidade e Divisão */}
                            <td className="py-2.5 px-2.5">
                              <div className="flex flex-col">
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className="font-bold text-gray-900 group-hover:text-[#2952F3] transition text-xs whitespace-nowrap">
                                    {item.unidade}
                                  </span>
                                  {item.divisaoNome && (
                                    <span className="px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
                                      {item.divisaoNome}
                                    </span>
                                  )}
                                  {item.isCadastradaInativa && (
                                    <span
                                      className="text-[9px] px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-medium shrink-0"
                                      title="Esta unidade foi desativada no cadastro geral de unidades"
                                    >
                                      Desativada no Cadastro
                                    </span>
                                  )}
                                  {item.visivelNoFaturamento === false && !item.isCadastradaInativa && (
                                    <span className="text-[9px] px-1 py-0.5 rounded-md bg-gray-200 text-gray-600 font-normal shrink-0">
                                      Inativa
                                    </span>
                                  )}
                                </div>
                                {item.nomeColaborador && (
                                  <div className="flex items-center gap-1 mt-1">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-50 text-purple-700 border border-purple-200 shadow-2xs">
                                      <User className="w-2.5 h-2.5 text-purple-600 shrink-0" />
                                      <span>{item.nomeColaborador}</span>
                                      {item.cargoColaborador && (
                                        <span className="text-purple-500 font-normal text-[9px]">({item.cargoColaborador})</span>
                                      )}
                                    </span>
                                  </div>
                                )}
                                {item.regra.supervisorVendasAtivo && (
                                  <div className="flex items-center gap-1 mt-1">
                                    <span
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs"
                                      title={`Supervisor de Vendas: + ${formatMoney(calc.supervisorValorTotal)} (${calc.supervisorPercentualBateuMeta}% se bater meta / ${calc.supervisorPercentualNaoBateuMeta}% se não bater meta das filiais)`}
                                    >
                                      <TrendingUp className="w-2.5 h-2.5 text-indigo-600 shrink-0" />
                                      <span>Supervisor Filiais: +{formatMoney(calc.supervisorValorTotal)}</span>
                                    </span>
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Operacional: Pacientes & Exames (GAP 8) */}
                            <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                              <div className="flex flex-col items-center text-[10px] text-gray-500 leading-tight">
                                <span className="font-semibold text-gray-700">
                                  {(item as any).pacientesAtendidosMes ?? 0} pac.
                                </span>
                                <span className="text-gray-400">
                                  {(item as any).examesMes ?? 0} ex.
                                </span>
                              </div>
                            </td>

                            {/* Faturamento Atual */}
                            <td className="py-2.5 px-2 text-right font-bold text-gray-900 text-xs whitespace-nowrap">
                              {formatMoney(item.faturamentoAtual)}
                            </td>

                            {/* Status da Meta */}
                            <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                              {item.visivelNoFaturamento === false || item.isCadastradaInativa ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-semibold bg-gray-100 text-gray-500 border border-gray-200">
                                  Unidade Inativa
                                </span>
                              ) : calc.bateuMeta ? (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                  <span>Alcançada</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                  <XCircle className="w-2.5 h-2.5 text-amber-600" />
                                  <span>Não Alcançado</span>
                                </span>
                              )}
                            </td>

                            {/* Comissão Hoje (R$) */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {calc.comissaoHojeValor > 0 ? (
                                <span className="font-bold text-indigo-700 text-xs">
                                  {formatMoney(calc.comissaoHojeValor)}
                                </span>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* 1. Bônus de Meta Padrão */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {(calc.bonusMetaPadraoValor ?? 0) > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className={`font-bold text-xs ${calc.bonusMetaPadraoCondicao === 'nao_bateu' || !calc.bateuMeta
                                    ? 'text-amber-800'
                                    : 'text-emerald-700'
                                    }`}>
                                    {formatMoney(calc.bonusMetaPadraoValor)}
                                  </span>
                                  <span
                                    className={`text-[9px] font-bold ${calc.bonusMetaPadraoCondicao === 'nao_bateu' || !calc.bateuMeta
                                      ? 'text-amber-700'
                                      : 'text-emerald-600'
                                      }`}
                                    title={`Calculado sobre a Meta Estabelecida de ${formatMoney(calc.bonusMetaPadraoBase ?? item.meta)} (${calc.bonusMetaPadraoCondicao === 'nao_bateu' || !calc.bateuMeta ? 'Faixa: Meta Não Batida' : 'Faixa: Meta Batida'
                                      })`}
                                  >
                                    {calc.bonusMetaPadraoPercentual ?? calc.regraAplicada?.bonusMetaPercentual ?? 1}% s/{' '}
                                    {((calc.bateuMeta ? calc.regraAplicada?.bonusMetaBaseCalculo : calc.regraAplicada?.bonusMetaBaseCalculoNaoBateu) === 'faturamento') ? 'Fat' : 'Meta'}
                                    {(calc.bonusMetaPadraoCondicao === 'nao_bateu' || !calc.bateuMeta) && (
                                      <span className="text-[8px] font-extrabold uppercase text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200 ml-0.5">
                                        não bateu
                                      </span>
                                    )}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* 2. Faixas Condicionais de Bônus de Meta */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {(calc.bonusMetaFaixasValor ?? 0) > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="font-bold text-teal-700 text-xs">
                                    {formatMoney(calc.bonusMetaFaixasValor)}
                                  </span>
                                  <span
                                    className="text-[9px] text-teal-600 font-bold"
                                    title={`Faixa atingida sobre a Base Líquida de ${formatMoney(calc.bonusMetaFaixasBase ?? item.faturamentoAtual)}`}
                                  >
                                    {calc.bonusMetaFaixasPercentual}%
                                  </span>
                                  {calc.descontoToxicologicoAtivo && calc.toxicologicoValorTotal > 0 && (
                                    <span
                                      className="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200 mt-0.5"
                                      title={`Desconto Toxicológico aplicado nas Faixas de Bônus Meta: - ${formatMoney(calc.toxicologicoValorTotal)} (${calc.toxicologicoQuantidade} un a ${formatMoney(calc.toxicologicoPrecoUnitario)}). Base líquida considerada: ${formatMoney(calc.bonusMetaFaixasBase ?? Math.max(0, calc.baseFaturamentoHoje - calc.toxicologicoValorTotal))}`}
                                    >
                                      <FlaskConical className="w-2.5 h-2.5 text-amber-600" />
                                      <span>- {formatMoney(calc.toxicologicoValorTotal)}</span>
                                    </span>
                                  )}
                                </div>
                              ) : calc.descontoToxicologicoAtivo && calc.toxicologicoValorTotal > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="text-gray-400 font-semibold text-xs">—</span>
                                  <span
                                    className="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200 mt-0.5"
                                    title={`Desconto Toxicológico configurado: - ${formatMoney(calc.toxicologicoValorTotal)} (deduzido exclusivamente das Faixas de Bônus Meta ao bater a meta)`}
                                  >
                                    <FlaskConical className="w-2.5 h-2.5 text-amber-600" />
                                    <span>- {formatMoney(calc.toxicologicoValorTotal)}</span>
                                  </span>
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* Bônus Faixa Faturamento */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {calc.bonusFaturamentoValor > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="font-semibold text-amber-700 text-xs">
                                    {formatMoney(calc.bonusFaturamentoValor)}
                                  </span>
                                  {calc.bonusFaturamentoFaixaRotulo && (
                                    <span className="text-[9px] text-amber-600 max-w-[80px] truncate" title={calc.bonusFaturamentoFaixaRotulo}>
                                      {calc.bonusFaturamentoFaixaRotulo}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* Salário Base / Piso */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {calc.salarioBaseValor > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="font-bold text-blue-900 text-xs">
                                    {formatMoney(calc.salarioBaseValor)}
                                  </span>
                                  {calc.portoSeguroAtivo && (
                                    <span className="text-[9px] text-blue-600 font-bold" title={`Garantia mínima (Porto Seguro) garantida: ${formatMoney(calc.portoSeguroValor)}`}>
                                      Piso Acionado
                                    </span>
                                  )}
                                </div>
                              ) : calc.portoSeguroAtivo ? (
                                <span className="font-bold text-blue-700 text-xs">
                                  {formatMoney(calc.portoSeguroValor)}
                                </span>
                              ) : item.regra.desativarPortoSeguro || item.regra.portoSeguroValor === 0 ? (
                                <span className="text-[9px] text-gray-400 bg-gray-50 px-1 py-0.5 rounded border border-gray-100">Desat.</span>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* Ajuda de Custo */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {calc.ajudaCustoValor > 0 ? (
                                <span className="font-semibold text-purple-700 text-xs">
                                  {formatMoney(calc.ajudaCustoValor)}
                                </span>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* Especiais (Planos, Convênios, Prefeituras, ONGs, Hospitais, Médicos) */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {somaEspeciais > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="font-semibold text-teal-700 text-xs">
                                    {formatMoney(somaEspeciais)}
                                  </span>
                                  {(() => {
                                    const ativos = (calc.comissoesEspeciais || []).filter((e) => (e.valorCalculado || 0) > 0);
                                    if (ativos.length > 0) {
                                      const labelCurto = ativos.map((e) => e.nome.length > 7 ? e.nome.substring(0, 6) + '…' : e.nome).join('+');
                                      const tooltipCompleto = ativos.map((e) => `${e.nome} (${e.percentual}% de ${formatMoney(e.base)}): ${formatMoney(e.valorCalculado || 0)}`).join(' | ');
                                      return (
                                        <span className="text-[9px] text-teal-600 max-w-[120px] truncate" title={tooltipCompleto}>
                                          {labelCurto}
                                        </span>
                                      );
                                    }
                                    const legadosLabels = [
                                      calc.comissaoPascValor > 0 ? `PASC ${formatMoney(calc.comissaoPascValor)}` : null,
                                      calc.comissaoMedicoValor > 0 ? `Méd ${formatMoney(calc.comissaoMedicoValor)}` : null,
                                      calc.comissaoPrefeituraValor > 0 ? `Pref ${formatMoney(calc.comissaoPrefeituraValor)}` : null,
                                    ].filter(Boolean);
                                    return (
                                      <span className="text-[9px] text-teal-600" title={legadosLabels.join(' | ')}>
                                        {[
                                          calc.comissaoPascValor > 0 ? 'PASC' : null,
                                          calc.comissaoMedicoValor > 0 ? 'Méd' : null,
                                          calc.comissaoPrefeituraValor > 0 ? 'Pref' : null,
                                        ].filter(Boolean).join('+')}
                                      </span>
                                    );
                                  })()}
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* Previsão Salarial Total */}
                            <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                              <span className="text-xs sm:text-sm font-black text-gray-900 group-hover:text-[#2952F3] transition">
                                {formatMoney(calc.salarioPrevisaoTotal)}
                              </span>
                            </td>

                            {/* Ações */}
                            <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleAbrirModalComissao(item)}
                                className="p-1.5 rounded-lg bg-gray-50 hover:bg-[#2952F3] hover:text-white border border-gray-200 text-gray-600 transition shadow-2xs cursor-pointer inline-flex items-center justify-center mx-auto"
                                title="Editar regras de comissão, colaborador e valores desta unidade"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>

                        </Fragment>
                      );
                    })
                  )}
                </tbody>

                {/* Linha de Totais Gerais */}
                {comissoesFiltradas.length > 0 && (
                  modoVisualizacaoComissao === 'prevista' ? (
                    <tfoot className="bg-emerald-50/70 border-t-2 border-emerald-200 font-black text-xs">
                      <tr>
                        <td className="py-3 px-3 text-emerald-950 uppercase whitespace-nowrap">
                          TOTAL PREVISTO ({comissoesFiltradas.length})
                        </td>
                        <td className="py-3 px-3 text-right text-emerald-900 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce(
                              (acc, it) => acc + (it.temMeta && it.meta > 0 ? Math.max(it.meta, it.faturamentoAtual) : it.faturamentoAtual),
                              0
                            )
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-emerald-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce((acc, it) => {
                              const fatPrev = it.temMeta && it.meta > 0 ? Math.max(it.meta, it.faturamentoAtual) : it.faturamentoAtual;
                              const cp = it.calcPrevisto || calcularComissaoUnidade(it.unidade, it.divisaoId, it.divisaoNome, it.meta, fatPrev, true, it.regra);
                              return (
                                acc +
                                cp.comissaoHojeValor +
                                (cp.bonusMetaPadraoValor ?? 0) +
                                (cp.bonusMetaFaixasValor ?? 0) +
                                cp.bonusFaturamentoValor
                              );
                            }, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-blue-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce((acc, it) => {
                              const fatPrev = it.temMeta && it.meta > 0 ? Math.max(it.meta, it.faturamentoAtual) : it.faturamentoAtual;
                              const cp = it.calcPrevisto || calcularComissaoUnidade(it.unidade, it.divisaoId, it.divisaoNome, it.meta, fatPrev, true, it.regra);
                              return acc + (cp.salarioBaseValor > 0 ? cp.salarioBaseValor : cp.portoSeguroAtivo ? cp.portoSeguroValor : 0);
                            }, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-purple-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce((acc, it) => {
                              const fatPrev = it.temMeta && it.meta > 0 ? Math.max(it.meta, it.faturamentoAtual) : it.faturamentoAtual;
                              const cp = it.calcPrevisto || calcularComissaoUnidade(it.unidade, it.divisaoId, it.divisaoNome, it.meta, fatPrev, true, it.regra);
                              const esp = cp.comissoesEspeciaisTotal !== undefined
                                ? cp.comissoesEspeciaisTotal
                                : cp.comissaoPascValor + cp.comissaoMedicoValor + cp.comissaoPrefeituraValor;
                              return acc + cp.ajudaCustoValor + esp;
                            }, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-sm text-emerald-800 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce((acc, it) => {
                              const fatPrev = it.temMeta && it.meta > 0 ? Math.max(it.meta, it.faturamentoAtual) : it.faturamentoAtual;
                              const cp = it.calcPrevisto || calcularComissaoUnidade(it.unidade, it.divisaoId, it.divisaoNome, it.meta, fatPrev, true, it.regra);
                              return acc + cp.salarioPrevisaoTotal;
                            }, 0)
                          )}
                        </td>
                        <td className="py-3 px-2 text-center text-emerald-700/60">
                          —
                        </td>
                      </tr>
                    </tfoot>
                  ) : modoVisualizacaoComissao === 'essencial' ? (
                    <tfoot className="bg-gray-50/80 border-t-2 border-gray-200 font-black text-xs">
                      <tr>
                        <td className="py-3 px-3 text-gray-900 uppercase whitespace-nowrap">
                          TOTAL ({comissoesFiltradas.length})
                        </td>
                        <td className="py-3 px-3 text-right text-gray-900 whitespace-nowrap">
                          <div className="flex flex-col items-end">
                            <span>{formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.faturamentoAtual, 0))}</span>
                            <span className="text-[10px] text-emerald-700 font-bold">
                              {comissoesFiltradas.filter((it) => it.calc.bateuMeta).length} batidas
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right text-emerald-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce(
                              (acc, it) =>
                                acc +
                                it.calc.comissaoHojeValor +
                                (it.calc.bonusMetaPadraoValor ?? 0) +
                                (it.calc.bonusMetaFaixasValor ?? 0) +
                                it.calc.bonusFaturamentoValor,
                              0
                            )
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-blue-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce(
                              (acc, it) =>
                                acc +
                                (it.calc.salarioBaseValor > 0
                                  ? it.calc.salarioBaseValor
                                  : it.calc.portoSeguroAtivo
                                    ? it.calc.portoSeguroValor
                                    : 0),
                              0
                            )
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-purple-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce(
                              (acc, it) =>
                                acc +
                                it.calc.ajudaCustoValor +
                                (it.calc.comissoesEspeciaisTotal !== undefined
                                  ? it.calc.comissoesEspeciaisTotal
                                  : it.calc.comissaoPascValor +
                                  it.calc.comissaoMedicoValor +
                                  it.calc.comissaoPrefeituraValor),
                              0
                            )
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-sm text-[#2952F3] whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.salarioPrevisaoTotal, 0))}
                        </td>
                        <td className="py-3 px-2 text-center text-gray-400">
                          —
                        </td>
                      </tr>
                    </tfoot>
                  ) : (
                    <tfoot className="bg-gray-50/80 border-t-2 border-gray-200 font-black text-xs">
                      <tr>
                        <td className="py-3 px-2.5 text-gray-900 uppercase whitespace-nowrap">
                          TOTAL ({comissoesFiltradas.length})
                        </td>
                        <td className="py-3 px-1.5 text-center text-gray-500 whitespace-nowrap text-[11px]">
                          {comissoesFiltradas.reduce((acc, it) => acc + (Number((it as any).pacientesAtendidosMes) || 0), 0)} pac
                        </td>
                        <td className="py-3 px-2 text-right text-gray-900 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.faturamentoAtual, 0))}
                        </td>
                        <td className="py-3 px-1.5 text-center text-emerald-700 whitespace-nowrap text-[11px]">
                          {comissoesFiltradas.filter((it) => it.calc.bateuMeta).length} bat.
                        </td>
                        <td className="py-3 px-2 text-right text-indigo-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.comissaoHojeValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-emerald-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + (it.calc.bonusMetaPadraoValor ?? 0), 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-teal-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + (it.calc.bonusMetaFaixasValor ?? 0), 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-amber-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.bonusFaturamentoValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-blue-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce(
                              (acc, it) =>
                                acc +
                                (it.calc.salarioBaseValor > 0
                                  ? it.calc.salarioBaseValor
                                  : it.calc.portoSeguroAtivo
                                    ? it.calc.portoSeguroValor
                                    : 0),
                              0
                            )
                          )}
                        </td>
                        <td className="py-3 px-2 text-right text-purple-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.ajudaCustoValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-teal-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce(
                              (acc, it) =>
                                acc +
                                (it.calc.comissoesEspeciaisTotal !== undefined
                                  ? it.calc.comissoesEspeciaisTotal
                                  : it.calc.comissaoPascValor +
                                  it.calc.comissaoMedicoValor +
                                  it.calc.comissaoPrefeituraValor),
                              0
                            )
                          )}
                        </td>
                        <td className="py-3 px-2.5 text-right text-sm text-[#2952F3] whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.salarioPrevisaoTotal, 0))}
                        </td>
                        <td className="py-3 px-1.5 text-center text-gray-400">
                          —
                        </td>
                      </tr>
                    </tfoot>
                  )
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE HISTÓRICO DE FATURAMENTOS DOS PERÍODOS ANTERIORES */}
      {modalHistoricoReferenciaAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl p-6 shadow-xl border border-gray-100 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900">
                    Faturamentos Históricos de Referência
                  </h3>
                  <p className="text-xs text-gray-500">
                    Períodos base utilizados para calcular a Média Base da Meta de {mesesNomes[mesSelecionado - 1]} de {anoSelecionado}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalHistoricoReferenciaAberta(false);
                  setUnidadeFiltroHistorico('');
                }}
                className="text-gray-400 hover:text-gray-600 cursor-pointer p-1 rounded-lg hover:bg-gray-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Banner da Fórmula */}
            <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100 text-xs text-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#2952F3] shrink-0" />
                <div>
                  <span className="font-bold text-blue-900">Fórmula Corporativa: </span>
                  <span className="font-mono text-blue-800">=MÉDIA(Mês Anterior; Mês 2; Mês 3; Ano Anterior)</span>
                </div>
              </div>
              <div className="text-[11px] text-blue-700 font-semibold bg-blue-100/60 px-2.5 py-1 rounded-xl">
                4 Meses de Referência
              </div>
            </div>

            {/* 4 Cards de Totais dos Períodos */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
                <span className="text-[11px] font-bold text-gray-500 block truncate" title={`Mês Anterior: ${mesesNomes[dadosFaturamento.periodos.p1.mes - 1]}/${dadosFaturamento.periodos.p1.ano}`}>
                  Mês Anterior ({mesesNomes[dadosFaturamento.periodos.p1.mes - 1].slice(0, 3)}/{dadosFaturamento.periodos.p1.ano})
                </span>
                <span className="text-sm sm:text-base font-extrabold text-gray-900 block mt-1">
                  {formatMoney(dadosFaturamento.totalMesAntGeral)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
                <span className="text-[11px] font-bold text-gray-500 block truncate" title={`Mês 2: ${mesesNomes[dadosFaturamento.periodos.p2.mes - 1]}/${dadosFaturamento.periodos.p2.ano}`}>
                  Mês 2 ({mesesNomes[dadosFaturamento.periodos.p2.mes - 1].slice(0, 3)}/{dadosFaturamento.periodos.p2.ano})
                </span>
                <span className="text-sm sm:text-base font-extrabold text-gray-900 block mt-1">
                  {formatMoney(dadosFaturamento.totalMes2Geral)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
                <span className="text-[11px] font-bold text-gray-500 block truncate" title={`Mês 3: ${mesesNomes[dadosFaturamento.periodos.p3.mes - 1]}/${dadosFaturamento.periodos.p3.ano}`}>
                  Mês 3 ({mesesNomes[dadosFaturamento.periodos.p3.mes - 1].slice(0, 3)}/{dadosFaturamento.periodos.p3.ano})
                </span>
                <span className="text-sm sm:text-base font-extrabold text-gray-900 block mt-1">
                  {formatMoney(dadosFaturamento.totalMes3Geral)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100">
                <span className="text-[11px] font-bold text-gray-500 block truncate" title={`Ano Anterior: ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado - 1}`}>
                  Ano Anterior ({mesesNomes[mesSelecionado - 1].slice(0, 3)}/{anoSelecionado - 1})
                </span>
                <span className="text-sm sm:text-base font-extrabold text-gray-900 block mt-1">
                  {formatMoney(dadosFaturamento.totalAnoAntGeral)}
                </span>
              </div>
            </div>

            {/* Barra de Filtro de Unidade dentro do Modal */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={unidadeFiltroHistorico}
                  onChange={(e) => setUnidadeFiltroHistorico(e.target.value)}
                  placeholder="Buscar unidade no histórico..."
                  className="w-full pl-8 pr-8 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
                {unidadeFiltroHistorico && (
                  <button
                    type="button"
                    onClick={() => setUnidadeFiltroHistorico('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="text-xs text-gray-500">
                Exibindo <strong>{unidadesModalHistorico.length}</strong> de {dadosFaturamento.unidadesStats.length} unidades
              </div>
            </div>

            {/* Tabela de Referência */}
            <div className="rounded-2xl border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto max-h-[48vh]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-gray-50 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Unidade</th>
                      <th className="py-3 px-4 text-right">
                        Mês Anterior ({mesesNomes[dadosFaturamento.periodos.p1.mes - 1].slice(0, 3)})
                      </th>
                      <th className="py-3 px-4 text-right">
                        Mês 2 ({mesesNomes[dadosFaturamento.periodos.p2.mes - 1].slice(0, 3)})
                      </th>
                      <th className="py-3 px-4 text-right">
                        Mês 3 ({mesesNomes[dadosFaturamento.periodos.p3.mes - 1].slice(0, 3)})
                      </th>
                      <th className="py-3 px-4 text-right">
                        Ano Anterior ({mesesNomes[mesSelecionado - 1].slice(0, 3)}/{anoSelecionado - 1})
                      </th>
                      <th className="py-3 px-4 text-right bg-blue-50/50 text-blue-900 font-extrabold">
                        Média Base
                      </th>
                      <th className="py-3 px-4 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {unidadesModalHistorico.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-gray-400">
                          Nenhuma unidade encontrada para a busca.
                        </td>
                      </tr>
                    ) : (
                      unidadesModalHistorico.map((u) => (
                        <tr key={u.unidade} className="hover:bg-blue-50/30 transition">
                          <td className="py-3 px-4 font-bold text-gray-900 flex items-center gap-2">
                            <Building2 className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            <span>{u.unidade}</span>
                          </td>
                          <td className="py-3 px-4 text-right text-gray-600">
                            <div className="flex items-center justify-end gap-1">
                              <span>{formatMoney(u.faturamentoMesAnt)}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  abrirModalAjustarFaturamentoMes(
                                    u.unidade,
                                    dadosFaturamento.periodos.p1.ano,
                                    dadosFaturamento.periodos.p1.mes,
                                    u.faturamentoMesAnt,
                                    u.divisaoId,
                                    u.divisaoNome,
                                    `Mês Anterior (${mesesNomes[dadosFaturamento.periodos.p1.mes - 1]}/${dadosFaturamento.periodos.p1.ano})`
                                  );
                                }}
                                className="p-1 rounded text-gray-400 hover:text-amber-700 hover:bg-amber-50 transition cursor-pointer"
                                title={`Ajustar faturamento de ${mesesNomes[dadosFaturamento.periodos.p1.mes - 1]}/${dadosFaturamento.periodos.p1.ano} (substituição total)`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right text-gray-600">
                            <div className="flex items-center justify-end gap-1">
                              <span>{formatMoney(u.faturamentoMes2)}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  abrirModalAjustarFaturamentoMes(
                                    u.unidade,
                                    dadosFaturamento.periodos.p2.ano,
                                    dadosFaturamento.periodos.p2.mes,
                                    u.faturamentoMes2,
                                    u.divisaoId,
                                    u.divisaoNome,
                                    `Mês 2 (${mesesNomes[dadosFaturamento.periodos.p2.mes - 1]}/${dadosFaturamento.periodos.p2.ano})`
                                  );
                                }}
                                className="p-1 rounded text-gray-400 hover:text-amber-700 hover:bg-amber-50 transition cursor-pointer"
                                title={`Ajustar faturamento de ${mesesNomes[dadosFaturamento.periodos.p2.mes - 1]}/${dadosFaturamento.periodos.p2.ano} (substituição total)`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right text-gray-600">
                            <div className="flex items-center justify-end gap-1">
                              <span>{formatMoney(u.faturamentoMes3)}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  abrirModalAjustarFaturamentoMes(
                                    u.unidade,
                                    dadosFaturamento.periodos.p3.ano,
                                    dadosFaturamento.periodos.p3.mes,
                                    u.faturamentoMes3,
                                    u.divisaoId,
                                    u.divisaoNome,
                                    `Mês 3 (${mesesNomes[dadosFaturamento.periodos.p3.mes - 1]}/${dadosFaturamento.periodos.p3.ano})`
                                  );
                                }}
                                className="p-1 rounded text-gray-400 hover:text-amber-700 hover:bg-amber-50 transition cursor-pointer"
                                title={`Ajustar faturamento de ${mesesNomes[dadosFaturamento.periodos.p3.mes - 1]}/${dadosFaturamento.periodos.p3.ano} (substituição total)`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right text-gray-500">
                            <div className="flex items-center justify-end gap-1">
                              <span>{formatMoney(u.faturamentoAnoAnt)}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  abrirModalAjustarFaturamentoMes(
                                    u.unidade,
                                    dadosFaturamento.periodos.anoAntNum,
                                    dadosFaturamento.periodos.mesAnoAntNum,
                                    u.faturamentoAnoAnt,
                                    u.divisaoId,
                                    u.divisaoNome,
                                    `Ano Anterior (${mesesNomes[dadosFaturamento.periodos.mesAnoAntNum - 1]}/${dadosFaturamento.periodos.anoAntNum})`
                                  );
                                }}
                                className="p-1 rounded text-gray-400 hover:text-amber-700 hover:bg-amber-50 transition cursor-pointer"
                                title={`Ajustar faturamento de ${mesesNomes[dadosFaturamento.periodos.mesAnoAntNum - 1]}/${dadosFaturamento.periodos.anoAntNum} (substituição total)`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-[#2952F3] bg-blue-50/30">
                            {formatMoney(u.mediaBase)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  abrirModalAjustarFaturamentoMes(
                                    u.unidade,
                                    dadosFaturamento.periodos.p1.ano,
                                    dadosFaturamento.periodos.p1.mes,
                                    u.faturamentoMesAnt,
                                    u.divisaoId,
                                    u.divisaoNome,
                                    `Mês Anterior (${mesesNomes[dadosFaturamento.periodos.p1.mes - 1]}/${dadosFaturamento.periodos.p1.ano})`
                                  );
                                }}
                                className="px-2 py-1 rounded-xl bg-amber-50 hover:bg-amber-600 hover:text-white text-amber-800 font-semibold text-[11px] border border-amber-200 transition cursor-pointer"
                                title={`Ajustar Faturamento do Mês Anterior (${mesesNomes[dadosFaturamento.periodos.p1.mes - 1]}/${dadosFaturamento.periodos.p1.ano})`}
                              >
                                Ajustar Fat.
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalHistoricoReferenciaAberta(false);
                                  const metaVal = u.meta || 0;
                                  const diasVal = u.diasUteis || 21;
                                  const mediaVal = u.mediaBase || 0;
                                  let pctVal = u.pctAumento;
                                  if ((pctVal === 0 || isNaN(pctVal)) && mediaVal > 0 && metaVal > 0 && Math.abs(metaVal - mediaVal) > 0.01) {
                                    pctVal = (metaVal - mediaVal) / mediaVal;
                                  }
                                  const pctStr = (!isNaN(pctVal) && pctVal !== 0)
                                    ? (Math.round(pctVal * 1000) / 10).toString()
                                    : '0';
                                  setModalMetaAberta({
                                    unidadeNome: u.unidade,
                                    divisaoId: u.divisaoId,
                                    divisaoNome: u.divisaoNome,
                                    metaCalculada: metaVal,
                                    metaManual: currencyInputFormatter.format(metaVal),
                                    pctAumento: pctStr,
                                    diasUteis: diasVal.toString(),
                                    faturamentoMesAnt: (u.fatMesAntReal || u.faturamentoMesAnt) > 0 ? currencyInputFormatter.format(u.fatMesAntReal || u.faturamentoMesAnt) : '',
                                    faturamentoAnoAnt: (u.fatAnoAntReal || u.faturamentoAnoAnt) > 0 ? currencyInputFormatter.format(u.fatAnoAntReal || u.faturamentoAnoAnt) : '',
                                    faturamentoMes2: (u.fatMes2Real || u.faturamentoMes2) > 0 ? currencyInputFormatter.format(u.fatMes2Real || u.faturamentoMes2) : '',
                                    faturamentoMes3: (u.fatMes3Real || u.faturamentoMes3) > 0 ? currencyInputFormatter.format(u.fatMes3Real || u.faturamentoMes3) : '',
                                    mediaBase: u.mediaBase,
                                    fatMesAntReal: u.fatMesAntReal,
                                    fatAnoAntReal: u.fatAnoAntReal,
                                    fatMes2Real: u.fatMes2Real,
                                    fatMes3Real: u.fatMes3Real,
                                  });
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-semibold text-[11px] transition cursor-pointer border ${u.isMetaSalva
                                  ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border-emerald-300'
                                  : 'bg-gray-100 hover:bg-[#2952F3] hover:text-white text-gray-700 border-gray-200'
                                  }`}
                                title={
                                  u.isMetaSalva
                                    ? 'Meta configurada e salva (Clique para editar)'
                                    : 'Ajustar Meta / Valores desta unidade'
                                }
                              >
                                <Target className={`w-3 h-3 ${u.isMetaSalva ? 'text-emerald-700' : 'text-gray-500'}`} />
                                <span>Ajustar Meta</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gray-100/90 font-extrabold text-xs text-gray-900 border-t-2 border-gray-300">
                      <td className="py-3.5 px-4 uppercase tracking-wider">TOTAL</td>
                      <td className="py-3.5 px-4 text-right text-gray-700">
                        {formatMoney(dadosFaturamento.totalMesAntGeral)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-gray-700">
                        {formatMoney(dadosFaturamento.totalMes2Geral)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-gray-700">
                        {formatMoney(dadosFaturamento.totalMes3Geral)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-gray-600">
                        {formatMoney(dadosFaturamento.totalAnoAntGeral)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-[#2952F3] bg-blue-100/60">
                        {formatMoney(dadosFaturamento.totalMediaBaseGeral)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Rodapé do Modal */}
            <div className="pt-2 border-t border-gray-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  setModalHistoricoReferenciaAberta(false);
                  setUnidadeFiltroHistorico('');
                }}
                className="px-5 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE AJUSTE DE METAS & DIAS ÚTEIS COM FÓRMULA CORPORATIVA */}
      {modalMetaAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-3xl p-6 shadow-xl border border-gray-100 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target className="w-5 h-5 text-[#2952F3]" />
                <h3 className="text-lg font-bold text-gray-900">
                  Configurar Meta da Unidade
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalMetaAberta(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            {/* Toggle para ativar/desativar meta da unidade */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-gray-50 border border-gray-200">
              <div>
                <span className="text-xs font-bold text-gray-800 block">Acompanhar Meta desta Unidade</span>
                <span className="text-[11px] text-gray-500">
                  {configUnidades[normalizarTexto(obterNomeCanonicoUnidade(modalMetaAberta.unidadeNome))]?.temMeta !== false
                    ? 'Esta unidade possui acompanhamento e cobrança de metas'
                    : 'Unidade sem cobrança de metas (exibirá "Sem meta")'}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const uCanonico = obterNomeCanonicoUnidade(modalMetaAberta.unidadeNome);
                  const chaveNorm = normalizarTexto(uCanonico);
                  const atual = configUnidades[chaveNorm] || {
                    unidadeNome: uCanonico,
                    temFaturamento: true,
                    temMeta: true,
                    visivelNoFaturamento: true,
                  };
                  const novaMeta = !atual.temMeta;
                  const novoCfg: MapaConfiguracaoUnidades = {
                    ...configUnidades,
                    [chaveNorm]: {
                      ...atual,
                      temMeta: novaMeta,
                    },
                  };
                  setConfigUnidades(novoCfg);
                  await salvarConfiguracaoUnidades(novoCfg);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${configUnidades[normalizarTexto(obterNomeCanonicoUnidade(modalMetaAberta.unidadeNome))]?.temMeta !== false
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-gray-200 text-gray-600'
                  }`}
              >
                {configUnidades[normalizarTexto(obterNomeCanonicoUnidade(modalMetaAberta.unidadeNome))]?.temMeta !== false
                  ? 'Meta Ativa'
                  : 'Sem Meta'}
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100 text-xs text-blue-950 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-blue-900">
                <Sparkles className="w-4 h-4 text-[#2952F3]" />
                <span>Fórmula Corporativa da Meta:</span>
              </div>
              <p className="text-[11px] text-blue-800 font-mono">
                =MÉDIA(Mês Anterior; Ano Anterior; Mês 2; Mês 3) + (MÉDIA * % de Aumento)
              </p>
              <p className="text-[11px] text-gray-600 flex items-center gap-1.5 flex-wrap">
                <span>Unidade:</span>
                <strong className="text-gray-900">{modalMetaAberta.unidadeNome}</strong>
                {modalMetaAberta.divisaoNome && (
                  <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    <Users className="w-3 h-3 text-indigo-600" />
                    <span>{modalMetaAberta.divisaoNome}</span>
                  </span>
                )}
                <span>({mesesNomes[mesSelecionado - 1]}/{anoSelecionado})</span>
              </p>
            </div>

            <div className="space-y-4">
              {/* 4 Faturamentos de Referência */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-gray-700">
                    Faturamentos Históricos de Referência (R$)
                  </label>
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold select-none" title="Faturamentos históricos apurados 100% dos lançamentos reais passados">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Real Apurado (Não modificável)</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-bold text-gray-500 block">
                        Mês Anterior ({mesesNomes[dadosFaturamento.periodos.p1.mes - 1].slice(0, 3)})
                      </label>
                      {modalMetaAberta.fatMesAntReal !== undefined && modalMetaAberta.fatMesAntReal > 0 && (
                        <span className="text-[9px] font-semibold text-emerald-700" title="Faturamento apurado real do mês anterior">
                          Real: {formatMoney(modalMetaAberta.fatMesAntReal)}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      readOnly
                      tabIndex={-1}
                      value={modalMetaAberta.faturamentoMesAnt}
                      placeholder="0,00"
                      title="Faturamento real do mês anterior apurado pelo histórico (somente leitura)"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-100 text-xs font-bold text-gray-700 cursor-not-allowed select-none focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-bold text-gray-500 block">
                        Mês 2 ({mesesNomes[dadosFaturamento.periodos.p2.mes - 1].slice(0, 3)})
                      </label>
                      {modalMetaAberta.fatMes2Real !== undefined && modalMetaAberta.fatMes2Real > 0 && (
                        <span className="text-[9px] font-semibold text-emerald-700" title="Faturamento apurado real de 2 meses atrás">
                          Real: {formatMoney(modalMetaAberta.fatMes2Real)}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      readOnly
                      tabIndex={-1}
                      value={modalMetaAberta.faturamentoMes2}
                      placeholder="0,00"
                      title="Faturamento real de 2 meses atrás apurado pelo histórico (somente leitura)"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-100 text-xs font-bold text-gray-700 cursor-not-allowed select-none focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-bold text-gray-500 block">
                        Mês 3 ({mesesNomes[dadosFaturamento.periodos.p3.mes - 1].slice(0, 3)})
                      </label>
                      {modalMetaAberta.fatMes3Real !== undefined && modalMetaAberta.fatMes3Real > 0 && (
                        <span className="text-[9px] font-semibold text-emerald-700" title="Faturamento apurado real de 3 meses atrás">
                          Real: {formatMoney(modalMetaAberta.fatMes3Real)}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      readOnly
                      tabIndex={-1}
                      value={modalMetaAberta.faturamentoMes3}
                      placeholder="0,00"
                      title="Faturamento real de 3 meses atrás apurado pelo histórico (somente leitura)"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-100 text-xs font-bold text-gray-700 cursor-not-allowed select-none focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-bold text-gray-500 block">
                        Ano Anterior ({mesesNomes[dadosFaturamento.periodos.mesAnoAntNum - 1].slice(0, 3)}/{dadosFaturamento.periodos.anoAntNum})
                      </label>
                      {modalMetaAberta.fatAnoAntReal !== undefined && modalMetaAberta.fatAnoAntReal > 0 && (
                        <span className="text-[9px] font-semibold text-emerald-700" title="Faturamento apurado real do mesmo mês no ano anterior">
                          Real: {formatMoney(modalMetaAberta.fatAnoAntReal)}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      readOnly
                      tabIndex={-1}
                      value={modalMetaAberta.faturamentoAnoAnt}
                      placeholder="0,00"
                      title="Faturamento real do mesmo mês no ano anterior apurado pelo histórico (somente leitura)"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-100 text-xs font-bold text-gray-700 cursor-not-allowed select-none focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Média Base Resultante */}
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-gray-700 block">Média Aritmética Base</span>
                  <span className="text-[10px] text-gray-500">Média dos períodos com faturamento preenchido</span>
                </div>
                <span className="text-base font-extrabold text-[#2952F3]">
                  {formatMoney(modalMetaAberta.mediaBase)}
                </span>
              </div>

              {/* Fórmula Corporativa */}
              <div className="space-y-3.5 p-4 rounded-2xl bg-blue-50/50 border border-blue-100">
                <div className="flex items-center gap-2 pb-1 border-b border-blue-100/70">
                  <Sparkles className="w-4 h-4 text-[#2952F3]" />
                  <span className="text-xs font-bold text-blue-950">Fórmula Corporativa de Meta</span>
                  <span className="text-[10px] text-blue-700 font-semibold bg-blue-100/70 px-2 py-0.5 rounded-lg ml-auto">
                    Média Base + % Aumento
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* % de Aumento */}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      % de Aumento sobre a Média Base
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 select-none pointer-events-none">
                        %
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={modalMetaAberta.pctAumento}
                        onChange={(e) => {
                          const inputStr = e.target.value;
                          const normalizado = inputStr.replace(',', '.');
                          const pNum = parseFloat(normalizado) / 100;
                          const media = modalMetaAberta.mediaBase;
                          let novaMeta = 0;
                          if (media > 0 && !isNaN(pNum)) {
                            novaMeta = calcularMetaPelaFormula(media, pNum);
                          }
                          setModalMetaAberta({
                            ...modalMetaAberta,
                            pctAumento: inputStr,
                            metaManual: novaMeta > 0 ? currencyInputFormatter.format(novaMeta) : modalMetaAberta.metaManual,
                          });
                        }}
                        placeholder="Ex: 5 para +5%"
                        className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                      />
                    </div>
                    <span className="text-[10px] text-gray-400 mt-1 block">
                      Aplica-se diretamente sobre a média aritmética ({formatMoney(modalMetaAberta.mediaBase)}).
                    </span>
                  </div>

                  {/* Dias Úteis */}
                  <div>
                    <label htmlFor="input-dias-uteis-modal" className="block text-xs font-bold text-gray-700 mb-1">
                      Dias Úteis de Funcionamento
                    </label>
                    <input
                      id="input-dias-uteis-modal"
                      type="number"
                      value={modalMetaAberta.diasUteis}
                      onChange={(e) => {
                        setModalMetaAberta({
                          ...modalMetaAberta,
                          diasUteis: e.target.value,
                        });
                      }}
                      placeholder="Ex: 21"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                    />
                    <span className="text-[10px] text-gray-400 mt-1 block">
                      Total de dias úteis no mês selecionado.
                    </span>
                  </div>
                </div>

                {/* Meta Mensal Resultante */}
                <div>
                  <label htmlFor="input-meta-mensal-resultante" className="block text-xs font-bold text-blue-950 mb-1">
                    Meta Mensal Resultante (R$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-blue-500 select-none pointer-events-none">
                      R$
                    </span>
                    <input
                      id="input-meta-mensal-resultante"
                      type="text"
                      inputMode="numeric"
                      value={modalMetaAberta.metaManual}
                      onChange={(e) => {
                        const novoValorStr = formatCurrencyMask(e.target.value);
                        const valNum = parseCurrencyValue(novoValorStr);
                        const media = modalMetaAberta.mediaBase;
                        let novoPct = modalMetaAberta.pctAumento;
                        if (media > 0 && valNum > 0) {
                          novoPct = (((valNum - media) / media) * 100).toFixed(1);
                        }
                        setModalMetaAberta({
                          ...modalMetaAberta,
                          metaManual: novoValorStr,
                          pctAumento: novoPct,
                        });
                      }}
                      placeholder="0,00"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-blue-200 bg-white text-sm font-black text-blue-950 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                    />
                  </div>
                  <span className="text-[10px] text-blue-700/80 mt-1 block">
                    Calculada automaticamente com base na fórmula (Média + %) ou ajustável diretamente.
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setModalMetaAberta(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const mNum = parseCurrencyValue(modalMetaAberta.metaManual);
                  const pctStrLimpa = (modalMetaAberta.pctAumento || '').replace(',', '.');
                  let pNum = parseFloat(pctStrLimpa) / 100;
                  const media = modalMetaAberta.mediaBase;
                  if ((isNaN(pNum) || pNum === 0) && media > 0 && mNum > 0 && Math.abs(mNum - media) > 0.01) {
                    pNum = Math.round(((mNum - media) / media) * 10000) / 10000;
                  }
                  const dNum = parseInt(modalMetaAberta.diasUteis, 10);
                  salvarMetaConfig(
                    modalMetaAberta.unidadeNome,
                    mNum > 0 ? mNum : undefined,
                    !isNaN(pNum) ? pNum : 0,
                    !isNaN(dNum) ? dNum : undefined,
                    null,
                    null,
                    null,
                    null,
                    modalMetaAberta.divisaoId,
                    modalMetaAberta.divisaoNome
                  );
                  setFeedbackMensagem({
                    tipo: 'sucesso',
                    texto: `Configuração da meta de ${modalMetaAberta.unidadeNome} salva com sucesso!`,
                  });
                  setModalMetaAberta(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-[#2952F3] text-white text-xs font-bold hover:bg-[#1D4ED8] transition cursor-pointer shadow-sm"
              >
                Salvar Configuração
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE IMPORTAÇÃO DE PLANILHA / RELATÓRIO MENSAL (OPÇÃO 2) */}
      {modalImportacaoAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 flex flex-col overflow-hidden">
            {/* Header do Modal */}
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-700">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900">
                    Importação de Planilha / Relatório Mensal
                  </h3>
                  <p className="text-xs text-gray-500">
                    Mês de Fechamento: <strong className="text-gray-900">{mesesNomes[mesSelecionado - 1]} de {anoSelecionado}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalImportacaoAberta(false);
                  setResultadoPreviaPlanilha(null);
                  setErroPlanilha(null);
                }}
                className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo com Scroll */}
            <div className="flex-1 overflow-y-auto py-5 space-y-5 pr-1">
              {/* Área de Seleção de Arquivo / Drag & Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleArquivosSelecionados(e.dataTransfer.files);
                  }
                }}
                className={`border-2 border-dashed rounded-3xl p-6 sm:p-8 text-center transition ${resultadoPreviaPlanilha
                  ? 'border-emerald-300 bg-emerald-50/30'
                  : 'border-gray-200 bg-gray-50/60 hover:bg-gray-50 hover:border-[#2952F3]'
                  }`}
              >
                <div className="flex flex-col items-center justify-center">
                  <div className="p-3.5 rounded-2xl bg-white shadow-xs border border-gray-100 text-[#2952F3] mb-3">
                    <FileUp className="w-7 h-7" />
                  </div>
                  <h4 className="text-sm font-bold text-gray-900">
                    {nomeArquivoCarregado ? nomeArquivoCarregado : 'Arraste os relatórios das unidades aqui ou clique para selecionar'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-1 max-w-md">
                    Formatos aceitos: <strong>.xlsx, .xls ou .csv</strong>. Compatível diretamente com o <strong>Relatório Movimento Diário Detalhado</strong> e modelos padrão. Suporta seleção de múltiplas unidades simultâneas ou consecutivas.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    <label className="px-4 py-2 rounded-xl bg-[#2952F3] hover:bg-[#1D4ED8] text-white text-xs font-bold transition shadow-xs cursor-pointer">
                      <span>{nomeArquivoCarregado ? 'Adicionar / Trocar Arquivos' : 'Selecionar Relatório(s)'}</span>
                      <input
                        type="file"
                        multiple
                        accept=".xlsx, .xls, .csv"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            handleArquivosSelecionados(e.target.files);
                          }
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => baixarPlanilhaModeloFaturamento(nomesUnidades, mesesNomes[mesSelecionado - 1], anoSelecionado)}
                      className="px-4 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-gray-500" />
                      <span>Baixar Modelo Pré-Preenchido</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Status de Carregamento */}
              {processandoPlanilha && (
                <div className="p-6 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center gap-3 text-xs font-bold text-blue-900">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#2952F3]" />
                  <span>Analisando e processando colunas e rodapé dos relatórios...</span>
                </div>
              )}

              {/* Erros Encontrados */}
              {erroPlanilha && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-bold block">Aviso na leitura da planilha:</strong>
                    <span>{erroPlanilha}</span>
                  </div>
                </div>
              )}

              {/* Avisos de unidades não reconhecidas exatamente */}
              {resultadoPreviaPlanilha && resultadoPreviaPlanilha.qtdNaoReconhecidas > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-amber-950">
                    <Info className="w-4 h-4 text-amber-600" />
                    <span>Observações da importação:</span>
                  </div>
                  <p className="text-[11px] text-amber-800">
                    {resultadoPreviaPlanilha.qtdNaoReconhecidas} unidade(s) tiveram correspondência aproximada. Confira a lista na prévia antes de confirmar.
                  </p>
                </div>
              )}

              {/* Prévia dos Dados Processados */}
              {resultadoPreviaPlanilha && resultadoPreviaPlanilha.linhas.length > 0 && (
                <div className="space-y-4">
                  {/* Banner informativo de Layout Movimento Diário */}
                  {resultadoPreviaPlanilha.tipoLayoutDetectado === 'movimento_diario' && (
                    <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
                      <div className="flex flex-wrap items-center gap-2 font-bold">
                        <span className="px-2 py-0.5 rounded-md bg-[#2952F3] text-white text-[10px] uppercase font-extrabold tracking-wider">
                          Movimento Diário Detalhado
                        </span>
                        {resultadoPreviaPlanilha.periodoDetectado && (
                          <span className="text-gray-700 font-medium">
                            Período: <strong className="text-gray-900">{resultadoPreviaPlanilha.periodoDetectado}</strong>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        {resultadoPreviaPlanilha.totalBrutoNominal !== undefined && (
                          <span className="text-gray-600 font-medium">
                            Total Nominal: <strong className="text-gray-900 font-bold">{formatMoney(resultadoPreviaPlanilha.totalBrutoNominal)}</strong>
                          </span>
                        )}
                        {resultadoPreviaPlanilha.totalAPagar !== undefined && resultadoPreviaPlanilha.totalAPagar > 0 && (
                          <span className="text-amber-800 font-medium bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                            A Pagar (Convênios): <strong className="font-bold">{formatMoney(resultadoPreviaPlanilha.totalAPagar)}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Cards de Resumo da Importação */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Total Realizado</span>
                      <strong className="text-sm font-extrabold text-[#1E3A8A]">{formatMoney(resultadoPreviaPlanilha.totalGeral)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Dinheiro</span>
                      <strong className="text-sm font-extrabold text-emerald-800">{formatMoney(resultadoPreviaPlanilha.totalDinheiro)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Pix</span>
                      <strong className="text-sm font-extrabold text-blue-800">{formatMoney(resultadoPreviaPlanilha.totalPix)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Débito</span>
                      <strong className="text-sm font-extrabold text-indigo-800">{formatMoney(resultadoPreviaPlanilha.totalDebito)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Crédito</span>
                      <strong className="text-sm font-extrabold text-purple-800">{formatMoney(resultadoPreviaPlanilha.totalCredito)}</strong>
                    </div>
                  </div>

                  {/* Tabela de Prévia Linha a Linha */}
                  <div className="rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
                    <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between text-xs font-bold text-gray-700">
                      <span>
                        Prévia das Unidades ({resultadoPreviaPlanilha.qtdReconhecidas} de {resultadoPreviaPlanilha.linhas.length} reconhecidas)
                      </span>
                      <span className="text-[11px] text-gray-500 font-normal">
                        Verifique os valores antes de confirmar a importação
                      </span>
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50/60 text-[10px] font-bold uppercase text-gray-500 border-b border-gray-100 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3">Unidade Reconhecida</th>
                            <th className="py-2.5 px-3 text-right">Total (R$)</th>
                            <th className="py-2.5 px-3 text-right">Dinheiro</th>
                            <th className="py-2.5 px-3 text-right">Pix</th>
                            <th className="py-2.5 px-3 text-right">Débito</th>
                            <th className="py-2.5 px-3 text-right">Crédito</th>
                            <th className="py-2.5 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {resultadoPreviaPlanilha.linhas.map((l, i) => (
                            <tr key={i} className="hover:bg-gray-50/70">
                              <td className="py-2.5 px-3 font-bold text-gray-900">
                                {l.unidadeIdentificada}
                              </td>
                              <td className="py-2.5 px-3 text-right font-extrabold text-blue-900">
                                {formatMoney(l.valorTotal)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-emerald-800 font-semibold">
                                {formatMoney(l.valorDinheiro)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-blue-800 font-semibold">
                                {formatMoney(l.valorPix)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-indigo-800 font-semibold">
                                {formatMoney(l.valorDebito)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-purple-800 font-semibold">
                                {formatMoney(l.valorCredito)}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${l.unidadeReconhecida
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                    }`}
                                >
                                  {l.unidadeReconhecida ? (
                                    <>
                                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                      OK
                                    </>
                                  ) : (
                                    <>
                                      <AlertCircle className="w-3 h-3 text-amber-600" />
                                      Ajustado
                                    </>
                                  )}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé do Modal */}
            <div className="pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-gray-500">
                Os dados importados alimentarão o faturamento do mês e manterão o cálculo automático das metas.
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setModalImportacaoAberta(false);
                    setResultadoPreviaPlanilha(null);
                    setErroPlanilha(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={salvandoImportacao || !resultadoPreviaPlanilha || resultadoPreviaPlanilha.linhas.length === 0}
                  onClick={handleConfirmarImportacao}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  {salvandoImportacao ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Gravando...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirmar e Gravar Faturamento</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE IMPORTAÇÃO DE FATURAMENTO DIÁRIO (DIA A DIA) */}
      {modalImportacaoDiariaAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 flex flex-col overflow-hidden">
            {/* Header do Modal */}
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-700">
                  <CalendarPlus className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900">
                    Importação de Faturamento Diário (Dia a Dia)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Mês de Referência: <strong className="text-gray-900">{mesesNomes[mesSelecionado - 1]} de {anoSelecionado}</strong> — os valores lançados somam progressivamente na meta de cada unidade
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalImportacaoDiariaAberta(false);
                  setResultadoPreviaDiaria(null);
                  setErroPlanilhaDiaria(null);
                }}
                className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo com Scroll */}
            <div className="flex-1 overflow-y-auto py-5 space-y-5 pr-1">
              {/* Seletor de Data de Referência Padrão */}
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <CalendarDays className="w-5 h-5 text-indigo-600 shrink-0" />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-indigo-950">Data de Referência do Movimento:</span>
                      <span className="font-extrabold text-indigo-700 bg-white px-2 py-0.5 rounded-md border border-indigo-200">
                        {dataReferenciaDiaria.split('-').reverse().join('/')}
                      </span>
                      {unidadeFoco !== 'todas' && (
                        <span className="font-bold text-gray-700 bg-white px-2 py-0.5 rounded-md border border-gray-200">
                          Unidade Alvo: <strong className="text-gray-900">{unidadeFoco}</strong>
                        </span>
                      )}
                    </div>
                    <p className="text-indigo-800 text-[11px] mt-0.5">
                      Ao importar a planilha diária, os lançamentos serão registrados no faturamento diário das unidades e alimentarão as metas do mês!
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="date"
                    value={dataReferenciaDiaria}
                    onChange={(e) => setDataReferenciaDiaria(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-indigo-950 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs"
                  />
                </div>
              </div>

              {/* Área de Seleção de Arquivo / Drag & Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleArquivosDiariosSelecionados(e.dataTransfer.files);
                  }
                }}
                className={`border-2 border-dashed rounded-3xl p-6 sm:p-8 text-center transition ${resultadoPreviaDiaria
                  ? 'border-indigo-300 bg-indigo-50/30'
                  : 'border-gray-200 bg-gray-50/60 hover:bg-gray-50 hover:border-indigo-500'
                  }`}
              >
                <div className="flex flex-col items-center justify-center">
                  <div className="p-3.5 rounded-2xl bg-white shadow-xs border border-gray-100 text-indigo-600 mb-3">
                    <FileUp className="w-7 h-7" />
                  </div>
                  <h4 className="text-sm font-bold text-gray-900">
                    {nomeArquivoDiarioCarregado
                      ? nomeArquivoDiarioCarregado
                      : 'Arraste a planilha diária ou relatório do movimento aqui'}
                  </h4>
                  <p className="text-xs text-gray-500 mt-1 max-w-md">
                    Formatos aceitos: <strong>.xlsx, .xls ou .csv</strong>. Compatível com o <strong>Relatório Movimento Diário Detalhado</strong> do sistema, planilhas com coluna de data, matrizes de dias (1 a 31) ou fechamentos do dia.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    <label className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{nomeArquivoDiarioCarregado ? 'Adicionar / Trocar Arquivos' : 'Selecionar Arquivo Diário'}</span>
                      <input
                        type="file"
                        multiple
                        accept=".xlsx, .xls, .csv"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            handleArquivosDiariosSelecionados(e.target.files);
                          }
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => baixarPlanilhaModeloFaturamento(nomesUnidades, mesesNomes[mesSelecionado - 1], anoSelecionado)}
                      className="px-4 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-gray-500" />
                      <span>Baixar Modelo Pré-Preenchido</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Feedback de processamento ou erro */}
              {processandoPlanilhaDiaria && (
                <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center gap-2 text-xs font-bold text-blue-800">
                  <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                  <span>Processando registros e datas da planilha diária...</span>
                </div>
              )}

              {erroPlanilhaDiaria && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-bold">Atenção:</strong> {erroPlanilhaDiaria}
                  </div>
                </div>
              )}

              {/* Avisos de unidades não reconhecidas exatamente */}
              {resultadoPreviaDiaria && resultadoPreviaDiaria.qtdNaoReconhecidas !== undefined && resultadoPreviaDiaria.qtdNaoReconhecidas > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-amber-950">
                    <Info className="w-4 h-4 text-amber-600" />
                    <span>Observações da importação:</span>
                  </div>
                  <p className="text-[11px] text-amber-800">
                    {resultadoPreviaDiaria.qtdNaoReconhecidas} unidade(s) tiveram correspondência aproximada. Confira a lista na prévia antes de confirmar.
                  </p>
                </div>
              )}

              {/* Pré-visualização dos Registros Diários */}
              {resultadoPreviaDiaria && resultadoPreviaDiaria.linhas.length > 0 && (
                <div className="space-y-4">
                  {/* Banner informativo de Layout Movimento Diário */}
                  {(resultadoPreviaDiaria.tipoLayoutDetectado === 'relatorio_movimento_diario' || resultadoPreviaDiaria.periodoDetectado) && (
                    <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
                      <div className="flex flex-wrap items-center gap-2 font-bold">
                        <span className="px-2 py-0.5 rounded-md bg-[#2952F3] text-white text-[10px] uppercase font-extrabold tracking-wider">
                          Movimento Diário Detalhado
                        </span>
                        {resultadoPreviaDiaria.periodoDetectado && (
                          <span className="text-gray-700 font-medium">
                            Período: <strong className="text-gray-900">{resultadoPreviaDiaria.periodoDetectado}</strong>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        {resultadoPreviaDiaria.totalBrutoNominal !== undefined && (
                          <span className="text-gray-600 font-medium">
                            Total Nominal: <strong className="text-gray-900 font-bold">{formatMoney(resultadoPreviaDiaria.totalBrutoNominal)}</strong>
                          </span>
                        )}
                        {resultadoPreviaDiaria.totalAPagar !== undefined && resultadoPreviaDiaria.totalAPagar > 0 && (
                          <span className="text-amber-800 font-medium bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                            A Pagar (Convênios): <strong className="font-bold">{formatMoney(resultadoPreviaDiaria.totalAPagar)}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Cards de Resumo da Importação */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Total Realizado</span>
                      <strong className="text-sm font-extrabold text-[#1E3A8A]">{formatMoney(resultadoPreviaDiaria.totalGeral)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Dinheiro</span>
                      <strong className="text-sm font-extrabold text-emerald-800">{formatMoney(resultadoPreviaDiaria.totalDinheiro)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Pix</span>
                      <strong className="text-sm font-extrabold text-blue-800">{formatMoney(resultadoPreviaDiaria.totalPix)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Débito</span>
                      <strong className="text-sm font-extrabold text-indigo-800">{formatMoney(resultadoPreviaDiaria.totalDebito)}</strong>
                    </div>
                    <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-100">
                      <span className="text-[10px] font-bold uppercase text-gray-500 block">Crédito</span>
                      <strong className="text-sm font-extrabold text-purple-800">{formatMoney(resultadoPreviaDiaria.totalCredito)}</strong>
                    </div>
                  </div>

                  {/* Tabela de Prévia Linha a Linha */}
                  <div className="rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
                    <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between text-xs font-bold text-gray-700">
                      <span>
                        Prévia das Unidades ({resultadoPreviaDiaria.qtdReconhecidas ?? resultadoPreviaDiaria.linhas.filter((l) => l.unidadeReconhecida).length} de {resultadoPreviaDiaria.linhas.length} reconhecidas)
                      </span>
                      <span className="text-[11px] text-gray-500 font-normal">
                        Verifique os valores antes de confirmar a importação
                      </span>
                    </div>
                    <div className="max-h-60 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50/60 text-[10px] font-bold uppercase text-gray-500 border-b border-gray-100 sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3">Unidade Reconhecida</th>
                            <th className="py-2.5 px-3">Data / Dia</th>
                            <th className="py-2.5 px-3 text-right">Total (R$)</th>
                            <th className="py-2.5 px-3 text-right">Dinheiro</th>
                            <th className="py-2.5 px-3 text-right">Pix</th>
                            <th className="py-2.5 px-3 text-right">Débito</th>
                            <th className="py-2.5 px-3 text-right">Crédito</th>
                            <th className="py-2.5 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {resultadoPreviaDiaria.linhas.map((l, i) => (
                            <tr key={i} className="hover:bg-gray-50/70">
                              <td className="py-2.5 px-3 font-bold text-gray-900">
                                {l.unidadeIdentificada || l.unidadeNome || l.unidadeOriginal}
                              </td>
                              <td className="py-2.5 px-3 font-bold text-indigo-700 whitespace-nowrap">
                                Dia {l.data.split('-')[2]} ({l.data.split('-').reverse().join('/')})
                              </td>
                              <td className="py-2.5 px-3 text-right font-extrabold text-blue-900 whitespace-nowrap">
                                {formatMoney(l.valorTotal)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-emerald-800 font-semibold whitespace-nowrap">
                                {formatMoney(l.valorDinheiro || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-blue-800 font-semibold whitespace-nowrap">
                                {formatMoney(l.valorPix || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-indigo-800 font-semibold whitespace-nowrap">
                                {formatMoney(l.valorDebito || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-purple-800 font-semibold whitespace-nowrap">
                                {formatMoney(l.valorCredito || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${l.unidadeReconhecida
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                    }`}
                                >
                                  {l.unidadeReconhecida ? (
                                    <>
                                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                      OK
                                    </>
                                  ) : (
                                    <>
                                      <AlertCircle className="w-3 h-3 text-amber-600" />
                                      Ajustado
                                    </>
                                  )}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé do Modal */}
            <div className="pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-gray-500">
                Os lançamentos da planilha serão gravados no faturamento diário das unidades e abaterão a meta da unidade no dia.
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setModalImportacaoDiariaAberta(false);
                    setResultadoPreviaDiaria(null);
                    setErroPlanilhaDiaria(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    salvandoImportacaoDiaria ||
                    !resultadoPreviaDiaria ||
                    resultadoPreviaDiaria.linhas.length === 0
                  }
                  onClick={handleConfirmarImportacaoDiaria}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  {salvandoImportacaoDiaria ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Gravando Faturamento Diário...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirmar e Gravar Faturamento Diário</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CENTRAL WORKLAB (EXCLUSIVO MATRIZ ID 8188) */}
      {ehMatriz8188 && modalWorklab8188Aberta && (
        <CentralWorklabModal
          aberta={modalWorklab8188Aberta}
          aoFechar={() => setModalWorklab8188Aberta(false)}
          anoSelecionado={anoSelecionado}
          mesSelecionado={mesSelecionado}
          mesNome={mesesNomes[mesSelecionado - 1]}
          nomesUnidadesCadastradas={nomesUnidades}
          unidadesMapeamento={unidadesWorklabMapeadas}
          aoSalvarSucesso={async (qtdItens) => {
            setFeedbackMensagem({
              tipo: 'sucesso',
              texto: `${qtdItens} lançamentos diários do Worklab importados com sucesso na Matriz 8188!`,
            });
            await carregarDados();
          }}
        />
      )}

      {/* MODAL DE GERENCIAMENTO DE LANÇAMENTOS DIÁRIOS */}
      {modalGerenciarDiasAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-3xl max-h-[85vh] bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 flex flex-col overflow-hidden space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-700">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900">
                    Lançamentos Diários de {mesesNomes[mesSelecionado - 1]}/{anoSelecionado}
                  </h3>
                  <p className="text-xs text-gray-500">
                    Total: <strong className="text-gray-900">{formatMoney(dadosFaturamento.totalDiarioGeral)}</strong> em <strong className="text-indigo-700">{dadosFaturamento.totalDiasComLancamentoDiario} dia(s)</strong> registrados
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalGerenciarDiasAberto(false)}
                className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {(!faturamentoDiarioEnvelope?.itens || faturamentoDiarioEnvelope.itens.length === 0) ? (
                <div className="text-center py-10 text-gray-400 text-xs">
                  Nenhum lançamento diário registrado neste mês.
                </div>
              ) : (
                <div className="rounded-2xl border border-gray-200 overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200 sticky top-0">
                      <tr>
                        <th className="px-3 py-2.5">Data</th>
                        <th className="px-3 py-2.5">Unidade</th>
                        <th className="px-3 py-2.5 text-right">Faturado (R$)</th>
                        <th className="px-3 py-2.5 text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {faturamentoDiarioEnvelope.itens
                        .filter((it) => {
                          if (isMesAtualOuFuturo(anoSelecionado, mesSelecionado)) {
                            return !isUnidadeInativaNoCadastro(it.unidadeNome, unidadesList);
                          }
                          return true;
                        })
                        .sort((a, b) => a.data.localeCompare(b.data) || a.unidadeNome.localeCompare(b.unidadeNome))
                        .map((it) => {
                          const diaNum = it.data.split('-')[2];
                          return (
                            <tr key={it.id} className="hover:bg-gray-50/50">
                              <td className="px-3 py-2 font-bold text-indigo-700 whitespace-nowrap">
                                Dia {diaNum} ({it.data.split('-').reverse().join('/')})
                              </td>
                              <td className="px-3 py-2 font-bold text-gray-900">
                                {it.unidadeNome}
                              </td>
                              <td className="px-3 py-2 text-right font-extrabold text-emerald-700 whitespace-nowrap">
                                {formatMoney(it.valorTotal)}
                              </td>
                              <td className="px-3 py-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoverDiaFaturamentoDiario(it.dia, it.unidadeNome)}
                                  title={`Remover lançamento do dia ${diaNum} (${it.unidadeNome})`}
                                  className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
              <button
                type="button"
                onClick={handleLimparFaturamentoDiario}
                className="px-3 py-1.5 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar Todos os Dias</span>
              </button>

              <button
                type="button"
                onClick={() => setModalGerenciarDiasAberto(false)}
                className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE VISUALIZAR MEIOS DE PAGAMENTO (SOMA EM METAS DIÁRIAS) */}
      {modalAjusteUnidadeAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-2xl max-h-[90vh] bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 flex flex-col overflow-hidden space-y-4">
            {/* Cabeçalho do Modal */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-sm">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-extrabold text-gray-900">
                      Visualizar Meios de Pagamento
                    </h3>
                    {modalAjusteUnidadeAberta.temDiario ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <CalendarDays className="w-3 h-3 text-emerald-600" />
                        <span>Soma de Metas Diárias ({modalAjusteUnidadeAberta.itensDiarios?.length || 0}d)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                        Fechamento Mensal
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span>Unidade:</span>
                    <strong className="text-gray-900">{modalAjusteUnidadeAberta.unidadeNome}</strong>
                    {modalAjusteUnidadeAberta.divisaoNome && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        <Users className="w-3 h-3 text-indigo-600" />
                        <span>{modalAjusteUnidadeAberta.divisaoNome}</span>
                      </span>
                    )}
                    <span>• {mesesNomes[mesSelecionado - 1]}/{anoSelecionado}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalAjusteUnidadeAberta(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer p-1.5 rounded-xl hover:bg-gray-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo com Scroll */}
            <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
              {/* Banner de Total Faturado */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50/80 via-indigo-50/80 to-slate-50 border border-indigo-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div>
                  <span className="text-[10px] font-extrabold uppercase text-gray-500 tracking-wider block">
                    Valor Total Faturado (Soma dos Meios)
                  </span>
                  <div className="text-2xl font-black text-gray-900 mt-0.5">
                    {formatMoney(modalAjusteUnidadeAberta.totalNum || parseCurrencyValue(modalAjusteUnidadeAberta.total))}
                  </div>
                </div>
                {modalAjusteUnidadeAberta.temDiario ? (
                  <div className="text-right">
                    <span className="text-xs font-bold text-indigo-700 bg-white px-3 py-1.5 rounded-xl border border-indigo-200 shadow-2xs inline-flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Soma consolidada de {modalAjusteUnidadeAberta.itensDiarios?.length || 0} dia(s) em Metas Diárias</span>
                    </span>
                  </div>
                ) : (
                  <div className="text-right">
                    <span className="text-xs font-medium text-gray-500 bg-white px-3 py-1.5 rounded-xl border border-gray-200">
                      Fechamento consolidado do mês
                    </span>
                  </div>
                )}
              </div>

              {/* Cards Resumo dos 5 Meios de Pagamento */}
              {(() => {
                const tot = modalAjusteUnidadeAberta.totalNum || parseCurrencyValue(modalAjusteUnidadeAberta.total) || 1;
                const vDin = modalAjusteUnidadeAberta.dinheiroNum || parseCurrencyValue(modalAjusteUnidadeAberta.dinheiro);
                const vPix = modalAjusteUnidadeAberta.pixNum || parseCurrencyValue(modalAjusteUnidadeAberta.pix);
                const vDeb = modalAjusteUnidadeAberta.debitoNum || parseCurrencyValue(modalAjusteUnidadeAberta.debito);
                const vCred = modalAjusteUnidadeAberta.creditoNum || parseCurrencyValue(modalAjusteUnidadeAberta.credito);
                const vOut = modalAjusteUnidadeAberta.outrosNum || parseCurrencyValue(modalAjusteUnidadeAberta.outros);

                const calcPct = (v: number) => (tot > 0 ? `${Math.round((v / tot) * 100)}%` : '0%');

                return (
                  <div className="space-y-2">
                    <span className="text-[11px] font-bold text-gray-700 block uppercase tracking-wider">
                      Soma dos Meios de Pagamento {modalAjusteUnidadeAberta.temDiario ? '(Metas Diárias)' : '(Mensal)'}
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200/80">
                        <div className="flex items-center justify-between text-[10px] font-bold text-emerald-800 uppercase">
                          <span>Dinheiro</span>
                          <span className="text-emerald-700">{calcPct(vDin)}</span>
                        </div>
                        <div className="text-sm font-black text-emerald-950 mt-1 whitespace-nowrap">
                          {formatMoney(vDin)}
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-blue-50/80 border border-blue-200/80">
                        <div className="flex items-center justify-between text-[10px] font-bold text-blue-800 uppercase">
                          <span>Pix / Transferência</span>
                          <span className="text-blue-700">{calcPct(vPix)}</span>
                        </div>
                        <div className="text-sm font-black text-blue-950 mt-1 whitespace-nowrap">
                          {formatMoney(vPix)}
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-indigo-50/80 border border-indigo-200/80">
                        <div className="flex items-center justify-between text-[10px] font-bold text-indigo-800 uppercase">
                          <span>Débito</span>
                          <span className="text-indigo-700">{calcPct(vDeb)}</span>
                        </div>
                        <div className="text-sm font-black text-indigo-950 mt-1 whitespace-nowrap">
                          {formatMoney(vDeb)}
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-purple-50/80 border border-purple-200/80">
                        <div className="flex items-center justify-between text-[10px] font-bold text-purple-800 uppercase">
                          <span>Crédito</span>
                          <span className="text-purple-700">{calcPct(vCred)}</span>
                        </div>
                        <div className="text-sm font-black text-purple-950 mt-1 whitespace-nowrap">
                          {formatMoney(vCred)}
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200/80 col-span-2 sm:col-span-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-amber-800 uppercase">
                          <span>Outros</span>
                          <span className="text-amber-700">{calcPct(vOut)}</span>
                        </div>
                        <div className="text-sm font-black text-amber-950 mt-1 whitespace-nowrap">
                          {formatMoney(vOut)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Tabela de Discriminação dos Dias Lançados em Metas Diárias */}
              {modalAjusteUnidadeAberta.itensDiarios && modalAjusteUnidadeAberta.itensDiarios.length > 0 ? (
                <div className="space-y-2 pt-2 border-t border-gray-100">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-indigo-600" />
                      <span>Discriminação dos Dias em Metas Diárias ({modalAjusteUnidadeAberta.itensDiarios.length} lançamentos)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUnidadeFoco(modalAjusteUnidadeAberta.unidadeNome);
                        setTermoBusca(modalAjusteUnidadeAberta.unidadeNome);
                        setModoVisao('diario');
                        setModalAjusteUnidadeAberta(null);
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <span>Abrir Calendário Diário</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="rounded-2xl border border-gray-200 overflow-hidden shadow-2xs max-h-48 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 text-[10px] font-bold uppercase text-gray-500 border-b border-gray-200 sticky top-0">
                        <tr>
                          <th className="py-2 px-2.5">Dia</th>
                          <th className="py-2 px-2 text-right">Dinheiro</th>
                          <th className="py-2 px-2 text-right">Pix</th>
                          <th className="py-2 px-2 text-right">Débito</th>
                          <th className="py-2 px-2 text-right">Crédito</th>
                          <th className="py-2 px-2 text-right">Outros</th>
                          <th className="py-2 px-2.5 text-right font-extrabold text-gray-900">Total Dia</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {modalAjusteUnidadeAberta.itensDiarios.map((it) => (
                          <tr key={it.id} className="hover:bg-indigo-50/30 transition">
                            <td className="py-1.5 px-2.5 font-bold text-indigo-700 whitespace-nowrap">
                              Dia {it.dia} ({it.data.split('-').reverse().join('/')})
                            </td>
                            <td className="py-1.5 px-2 text-right text-emerald-800">{it.valorDinheiro ? formatMoney(it.valorDinheiro) : '-'}</td>
                            <td className="py-1.5 px-2 text-right text-blue-800">{it.valorPix ? formatMoney(it.valorPix) : '-'}</td>
                            <td className="py-1.5 px-2 text-right text-indigo-800">{it.valorDebito ? formatMoney(it.valorDebito) : '-'}</td>
                            <td className="py-1.5 px-2 text-right text-purple-800">{it.valorCredito ? formatMoney(it.valorCredito) : '-'}</td>
                            <td className="py-1.5 px-2 text-right text-amber-800">{it.valorOutros ? formatMoney(it.valorOutros) : '-'}</td>
                            <td className="py-1.5 px-2.5 text-right font-extrabold text-gray-900 whitespace-nowrap">
                              {formatMoney(it.valorTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-gray-50 font-bold border-t border-gray-200 text-xs">
                        <tr>
                          <td className="py-2 px-2.5 text-gray-700">Total Somado:</td>
                          <td className="py-2 px-2 text-right text-emerald-900">{formatMoney(modalAjusteUnidadeAberta.dinheiroNum || 0)}</td>
                          <td className="py-2 px-2 text-right text-blue-900">{formatMoney(modalAjusteUnidadeAberta.pixNum || 0)}</td>
                          <td className="py-2 px-2 text-right text-indigo-900">{formatMoney(modalAjusteUnidadeAberta.debitoNum || 0)}</td>
                          <td className="py-2 px-2 text-right text-purple-900">{formatMoney(modalAjusteUnidadeAberta.creditoNum || 0)}</td>
                          <td className="py-2 px-2 text-right text-amber-900">{formatMoney(modalAjusteUnidadeAberta.outrosNum || 0)}</td>
                          <td className="py-2 px-2.5 text-right font-black text-indigo-900">{formatMoney(modalAjusteUnidadeAberta.totalNum || 0)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Nenhum dia lançado em Metas Diárias ainda para esta unidade neste mês.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUnidadeFoco(modalAjusteUnidadeAberta.unidadeNome);
                      setTermoBusca(modalAjusteUnidadeAberta.unidadeNome);
                      setModoVisao('diario');
                      setModalAjusteUnidadeAberta(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shrink-0 transition cursor-pointer flex items-center gap-1.5 self-start sm:self-center"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Lançar em Metas Diárias</span>
                  </button>
                </div>
              )}

              {/* Aviso: Dados controlados exclusivamente pelas Metas Diárias */}
              <div className="pt-2 border-t border-gray-100">
                <div className="p-3.5 rounded-2xl bg-indigo-50/80 border border-indigo-200 flex items-start gap-2.5 text-[11px] text-indigo-900">
                  <Info className="w-4.5 h-4.5 text-indigo-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-bold block">
                      Os valores de faturamento e meios de pagamento são calculados exclusivamente a partir dos lançamentos em <strong>Metas Diárias</strong>.
                    </span>
                    <span className="text-indigo-700 block">
                      Para alterar o faturamento desta unidade, utilize a aba <strong>Metas Diárias</strong> para registrar ou corrigir os caixas diários de cada dia.
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Rodapé do Modal */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-gray-100 shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setUnidadeFoco(modalAjusteUnidadeAberta.unidadeNome);
                    setTermoBusca(modalAjusteUnidadeAberta.unidadeNome);
                    setModoVisao('diario');
                    setModalAjusteUnidadeAberta(null);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition cursor-pointer flex items-center gap-1.5"
                >
                  <CalendarDays className="w-4 h-4 text-indigo-600" />
                  <span>Ir para Metas Diárias</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const u = modalAjusteUnidadeAberta.unidadeNome;
                    const divId = modalAjusteUnidadeAberta.divisaoId;
                    const divNom = modalAjusteUnidadeAberta.divisaoNome;
                    const tot = modalAjusteUnidadeAberta.totalNum || parseCurrencyValue(modalAjusteUnidadeAberta.total);
                    setModalAjusteUnidadeAberta(null);
                    abrirModalAjustarFaturamentoMes(
                      u,
                      anoSelecionado,
                      mesSelecionado,
                      tot,
                      divId,
                      divNom,
                      `${mesesNomes[mesSelecionado - 1]} de ${anoSelecionado}`
                    );
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition cursor-pointer flex items-center gap-1.5"
                  title="Substitui integralmente o faturamento deste mês, sem somar"
                >
                  <DollarSign className="w-4 h-4 text-amber-600" />
                  <span>Ajustar Faturamento Total</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const u = modalAjusteUnidadeAberta.unidadeNome;
                    const divId = modalAjusteUnidadeAberta.divisaoId;
                    const divNom = modalAjusteUnidadeAberta.divisaoNome;
                    handleAbrirLancamentoManualDiario(u, undefined, divId, divNom);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>+ Lançar Caixa do Dia</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setModalAjusteUnidadeAberta(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE LANÇAMENTO MANUAL EM METAS DIÁRIAS */}
      {modalLancamentoManualDiario && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg max-h-[90vh] bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 flex flex-col overflow-hidden space-y-4">
            {/* Cabeçalho */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white shadow-sm">
                  <CalendarPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900">
                    Lançamento em Metas Diárias
                  </h3>
                  <p className="text-xs text-gray-500 flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span>Unidade:</span>
                    <strong className="text-gray-900">{modalLancamentoManualDiario.unidadeNome}</strong>
                    {modalLancamentoManualDiario.divisaoNome && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        <Users className="w-3 h-3 text-indigo-600" />
                        <span>{modalLancamentoManualDiario.divisaoNome}</span>
                      </span>
                    )}
                    <span>• {mesesNomes[mesSelecionado - 1]}/{anoSelecionado}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalLancamentoManualDiario(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer p-1.5 rounded-xl hover:bg-gray-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Formulário com Scroll */}
            <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
              {/* Seletor do Dia */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between gap-3">
                <div>
                  <label htmlFor="lancamento-diario-dia" className="text-[11px] font-extrabold text-indigo-950 uppercase tracking-wider block">
                    Dia do Mês
                  </label>
                  <span className="text-[10px] text-indigo-700 block">
                    Data correspondente: {modalLancamentoManualDiario.data.split('-').reverse().join('/')}
                  </span>
                </div>
                <div className="w-28">
                  <select
                    value={modalLancamentoManualDiario.dia}
                    onChange={(e) => {
                      const novoDia = Number(e.target.value);
                      if (!Number.isNaN(novoDia)) {
                        setModalLancamentoManualDiario((prev) =>
                          prev ? { ...prev, dia: novoDia } : null
                        );
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-indigo-900"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        Dia {String(d).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                  <div className="text-[11px] font-extrabold text-indigo-900 mt-1 text-right">
                    R$ {modalLancamentoManualDiario.total}
                  </div>
                </div>
                <span className="text-[10px] font-bold text-indigo-700 bg-white px-2.5 py-1 rounded-xl border border-indigo-200">
                  Soma automática dos 5 meios
                </span>
              </div>

              {/* 5 Meios de Pagamento */}
              <div className="space-y-3">
                <span className="text-[11px] font-bold text-gray-700 block uppercase tracking-wider">
                  Discriminação dos Meios de Pagamento
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Dinheiro */}
                  <div className="p-3 bg-emerald-50/50 rounded-2xl border border-emerald-200/80 space-y-1">
                    <label htmlFor="lancamento-dinheiro" className="block font-bold text-emerald-950 text-xs">
                      Dinheiro (Espécie)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-emerald-600 text-xs">R$</span>
                      <input
                        id="lancamento-dinheiro"
                        type="text"
                        inputMode="numeric"
                        value={modalLancamentoManualDiario.dinheiro}
                        onChange={(e) => handleAtualizarFormaPagamentoManualDiario('dinheiro', e.target.value)}
                        placeholder="0,00"
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-emerald-300 bg-white font-bold text-emerald-950 text-sm focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-hidden"
                      />
                    </div>
                  </div>

                  {/* Pix */}
                  <div className="p-3 bg-blue-50/50 rounded-2xl border border-blue-200/80 space-y-1">
                    <label htmlFor="lancamento-pix" className="block font-bold text-blue-950 text-xs">
                      Pix
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-blue-600 text-xs">R$</span>
                      <input
                        id="lancamento-pix"
                        type="text"
                        inputMode="numeric"
                        value={modalLancamentoManualDiario.pix}
                        onChange={(e) => handleAtualizarFormaPagamentoManualDiario('pix', e.target.value)}
                        placeholder="0,00"
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-blue-300 bg-white font-bold text-blue-950 text-sm focus:border-blue-600 focus:ring-1 focus:ring-blue-600 outline-hidden"
                      />
                    </div>
                  </div>

                  {/* Cartão de Débito */}
                  <div className="p-3 bg-indigo-50/50 rounded-2xl border border-indigo-200/80 space-y-1">
                    <label htmlFor="lancamento-debito" className="block font-bold text-indigo-950 text-xs">
                      Cartão de Débito
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-indigo-600 text-xs">R$</span>
                      <input
                        id="lancamento-debito"
                        type="text"
                        inputMode="numeric"
                        value={modalLancamentoManualDiario.debito}
                        onChange={(e) => handleAtualizarFormaPagamentoManualDiario('debito', e.target.value)}
                        placeholder="0,00"
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-indigo-300 bg-white font-bold text-indigo-950 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 outline-hidden"
                      />
                    </div>
                  </div>

                  {/* Cartão de Crédito */}
                  <div className="p-3 bg-purple-50/50 rounded-2xl border border-purple-200/80 space-y-1">
                    <label htmlFor="lancamento-credito" className="block font-bold text-purple-950 text-xs">
                      Cartão de Crédito
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-purple-600 text-xs">R$</span>
                      <input
                        id="lancamento-credito"
                        type="text"
                        inputMode="numeric"
                        value={modalLancamentoManualDiario.credito}
                        onChange={(e) => handleAtualizarFormaPagamentoManualDiario('credito', e.target.value)}
                        placeholder="0,00"
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-purple-300 bg-white font-bold text-purple-950 text-sm focus:border-purple-600 focus:ring-1 focus:ring-purple-600 outline-hidden"
                      />
                    </div>
                  </div>

                  {/* Outros */}
                  <div className="p-3 bg-amber-50/50 rounded-2xl border border-amber-200/80 space-y-1 sm:col-span-2">
                    <label htmlFor="lancamento-outros" className="block font-bold text-amber-950 text-xs">
                      Outros (Convênios, Cheques, Outras Maneiras)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-amber-600 text-xs">R$</span>
                      <input
                        id="lancamento-outros"
                        type="text"
                        inputMode="numeric"
                        value={modalLancamentoManualDiario.outros}
                        onChange={(e) => handleAtualizarFormaPagamentoManualDiario('outros', e.target.value)}
                        placeholder="0,00"
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-amber-300 bg-white font-bold text-amber-950 text-sm focus:border-amber-600 focus:ring-1 focus:ring-amber-600 outline-hidden"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Rodapé */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100 shrink-0">
              <button
                type="button"
                onClick={() => setModalLancamentoManualDiario(null)}
                disabled={salvandoLancamentoManualDiario}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSalvarLancamentoManualDiario}
                disabled={salvandoLancamentoManualDiario}
                className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                {salvandoLancamentoManualDiario ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Salvar Caixa do Dia</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE AJUSTAR FATURAMENTO TOTAL DO MÊS ANTERIOR (SUBSTITUI TOTALMENTE, NÃO SOMA) */}
      {modalAjusteFaturamentoMesAnterior && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 flex flex-col space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-gray-900">
                    Ajustar Faturamento
                  </h3>
                  <p className="text-xs text-gray-500 flex items-center gap-1.5 flex-wrap">
                    <strong className="text-gray-800">{modalAjusteFaturamentoMesAnterior.unidadeNome}</strong>
                    {modalAjusteFaturamentoMesAnterior.divisaoNome && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                        {modalAjusteFaturamentoMesAnterior.divisaoNome}
                      </span>
                    )}
                    <span>• {modalAjusteFaturamentoMesAnterior.labelPeriodo}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalAjusteFaturamentoMesAnterior(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer p-1 rounded-lg hover:bg-gray-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Alerta de Substituição Total */}
            <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold text-amber-900 block">Substituição Total de Faturamento:</span>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  O valor informado abaixo irá <strong>modificar totalmente o faturamento</strong> desta unidade no período selecionado, <strong>sem se somar ao valor que já está</strong>.
                </p>
              </div>
            </div>

            {/* Comparativo de Valor */}
            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-gray-500 tracking-wider block">
                  Faturamento Atual Registrado
                </span>
                <span className="text-sm font-extrabold text-gray-700">
                  {formatMoney(modalAjusteFaturamentoMesAnterior.valorAtual)}
                </span>
              </div>
              {modalAjusteFaturamentoMesAnterior.novoValor && (
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase text-gray-500 tracking-wider block">
                    Diferença
                  </span>
                  <span className={`text-xs font-bold ${parseCurrencyValue(modalAjusteFaturamentoMesAnterior.novoValor) >= modalAjusteFaturamentoMesAnterior.valorAtual
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                    }`}>
                    {parseCurrencyValue(modalAjusteFaturamentoMesAnterior.novoValor) >= modalAjusteFaturamentoMesAnterior.valorAtual ? '+' : ''}
                    {formatMoney(parseCurrencyValue(modalAjusteFaturamentoMesAnterior.novoValor) - modalAjusteFaturamentoMesAnterior.valorAtual)}
                  </span>
                </div>
              )}
            </div>

            {/* Input do Novo Faturamento */}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Novo Faturamento Total (R$)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 select-none pointer-events-none">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={modalAjusteFaturamentoMesAnterior.novoValor}
                  onChange={(e) => {
                    const novo = formatCurrencyMask(e.target.value);
                    setModalAjusteFaturamentoMesAnterior({
                      ...modalAjusteFaturamentoMesAnterior,
                      novoValor: novo,
                    });
                  }}
                  placeholder="0,00"
                  className="w-full pl-10 pr-3.5 py-3 rounded-2xl border border-gray-200 bg-white text-base font-black text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                />
              </div>
              <span className="text-[10px] text-gray-500 mt-1 block">
                Informe o valor consolidado correto deste mês.
              </span>
            </div>

            {/* Botões de Ação */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setModalAjusteFaturamentoMesAnterior(null)}
                disabled={modalAjusteFaturamentoMesAnterior.salvando}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSalvarAjusteFaturamentoMes}
                disabled={modalAjusteFaturamentoMesAnterior.salvando}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition cursor-pointer shadow-sm flex items-center gap-1.5 disabled:opacity-50"
              >
                {modalAjusteFaturamentoMesAnterior.salvando ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Salvar Faturamento</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIGURAÇÃO DE UNIDADES (FATURAMENTO, METAS E VISIBILIDADE) */}
      {modalConfigUnidadesAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-3xl shadow-2xl border border-gray-100 flex flex-col overflow-hidden">
            {/* Cabeçalho */}
            <div className="p-5 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-gray-900">
                    Configuração das Unidades (Faturamento e Metas)
                  </h3>
                  <p className="text-xs text-gray-500">
                    Ajuste quais unidades operam com faturamento comercial, quais possuem metas, divisão de metas por atendente e quais devem ser exibidas no painel.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConfigUnidadesAberta(false)}
                className="p-1.5 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Abas de Navegação do Modal: Geral vs Supervisor de Vendas */}
            <div className="px-5 pt-3 border-b border-gray-100 bg-gray-50/70 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAbaModalConfigUnidades('geral')}
                className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all cursor-pointer flex items-center gap-2 border-b-2 ${abaModalConfigUnidades === 'geral'
                  ? 'border-[#2952F3] text-[#2952F3] bg-white shadow-2xs'
                  : 'border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-100'
                  }`}
              >
                <Building2 className="w-4 h-4" />
                <span>1. Faturamento e Metas Gerais</span>
              </button>
              <button
                type="button"
                onClick={() => setAbaModalConfigUnidades('supervisor')}
                className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all cursor-pointer flex items-center gap-2 border-b-2 ${abaModalConfigUnidades === 'supervisor'
                  ? 'border-purple-600 text-purple-700 bg-white shadow-2xs'
                  : 'border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-100'
                  }`}
              >
                <Briefcase className="w-4 h-4" />
                <span>2. Comissão de Supervisor de Vendas (Aba de Correção)</span>
              </button>
            </div>

            {/* CONTEÚDO DA ABA 1: GERAL (FATURAMENTO E METAS) */}
            {abaModalConfigUnidades === 'geral' && (
              <div className="flex-1 flex flex-col overflow-hidden">

                {/* Aviso quando houver unidades inativas no cadastro geral */}
                {isMesAtualOuFuturo(anoSelecionado, mesSelecionado) &&
                  unidadesList.some((u) => !isUnidadeAtiva(u) || u.ativo === false) && (
                    <div className="mx-5 mt-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-900 shrink-0">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          Unidades desativadas em <strong>Configurações &gt; Unidades</strong> não são exibidas neste mês atual e posteriores. Ao reativá-las, elas voltam a ser controladas aqui automaticamente.
                        </span>
                      </div>
                      <Link
                        to="/app/configuracoes/unidades"
                        className="px-2.5 py-1 rounded-lg bg-amber-200/60 hover:bg-amber-200 text-amber-900 font-bold transition whitespace-nowrap text-[11px]"
                      >
                        Gerenciar Unidades
                      </Link>
                    </div>
                  )}

                {/* Banner de Sincronização Dinâmica com Central Worklab (Matriz 8188) */}
                {ehMatriz8188 && (
                  <div className="mx-4 mt-3 p-3 rounded-2xl bg-gradient-to-r from-blue-50/90 to-indigo-50/90 border border-blue-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900 shrink-0">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>
                        <strong>Mapeamento Central Worklab:</strong> Qualquer unidade configurada como <strong>Fatura</strong> é adicionada automaticamente como unidade de captação e lançamento no Worklab.
                      </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-blue-600 text-white font-extrabold text-[11px] shadow-2xs">
                      {unidadesWorklabMapeadas.length} Unidades Mapeadas
                    </span>
                  </div>
                )}

                {/* Barra de Busca, Ações em Lote e Filtros */}
                <div className="p-4 border-b border-gray-100 bg-gray-50/60 space-y-3 shrink-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={termoBuscaConfigUnidades}
                        onChange={(e) => setTermoBuscaConfigUnidades(e.target.value)}
                        placeholder="Buscar unidade na lista de configurações..."
                        className="w-full pl-9 pr-8 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
                      />
                      {termoBuscaConfigUnidades && (
                        <button
                          type="button"
                          onClick={() => setTermoBuscaConfigUnidades('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Ações em Lote */}
                    <div className="flex items-center gap-1.5 shrink-0 text-xs">
                      <button
                        type="button"
                        onClick={() => handleAcaoEmLoteConfig('todas_com_meta')}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-blue-50 hover:text-blue-700 text-[11px] font-bold transition cursor-pointer"
                        title="Ativar cobrança de metas para todas as unidades"
                      >
                        Todas com Meta
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAcaoEmLoteConfig('todas_sem_meta')}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-amber-50 hover:text-amber-700 text-[11px] font-bold transition cursor-pointer"
                        title="Desativar cobrança de metas de todas as unidades"
                      >
                        Todas sem Meta
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAcaoEmLoteConfig('restaurar_padrao')}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 text-[11px] font-bold transition cursor-pointer"
                        title="Restaurar padrão (todas ativas com metas e faturamento)"
                      >
                        Restaurar Padrão
                      </button>
                    </div>
                  </div>

                  {/* Filtros rápidos de visualização */}
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[11px] font-bold text-gray-500 mr-1">Filtrar:</span>
                    {(
                      [
                        { id: 'todas', label: 'Todas' },
                        { id: 'com_meta', label: 'Com Metas' },
                        { id: 'sem_meta', label: 'Sem Metas' },
                        { id: 'sem_faturamento', label: 'Sem Faturamento' },
                        { id: 'ocultas', label: 'Ocultas' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFiltroTipoConfigUnidades(f.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${filtroTipoConfigUnidades === f.id
                          ? 'bg-[#2952F3] text-white shadow-2xs'
                          : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                          }`}
                      >
                        {f.label}
                      </button>
                    ))}
                    <span className="text-[11px] text-gray-400 ml-auto">
                      Mostrando <strong>{unidadesModalConfigFiltradas.length}</strong> de {nomesUnidades.length}
                    </span>
                  </div>
                </div>

                {/* Tabela de Unidades */}
                <div className="flex-1 overflow-y-auto p-4 max-h-[50vh]">
                  <div className="rounded-2xl border border-gray-200 overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50/90 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider sticky top-0 bg-gray-50 z-10">
                        <tr>
                          <th className="py-3 px-4">Unidade</th>
                          <th className="py-3 px-4 text-center">Faturamento</th>
                          <th className="py-3 px-4 text-center">Metas</th>
                          <th className="py-3 px-4 text-center">Divisão de Metas</th>
                          <th className="py-3 px-4 text-center">Exibir no Painel</th>
                          <th className="py-3 px-4 text-center">Status</th>
                        </tr>
                      </thead>
                      {unidadesModalConfigFiltradas.length === 0 ? (
                        <tbody className="divide-y divide-gray-100">
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-gray-400">
                              <p>Nenhuma unidade encontrada com os filtros selecionados.</p>
                              {termoBuscaConfigUnidades.trim() && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const novoNome = termoBuscaConfigUnidades.trim();
                                    const uCanonico = obterNomeCanonicoUnidade(novoNome);
                                    const chaveNorm = normalizarTexto(uCanonico);
                                    setConfigUnidadesRascunho((prev) => ({
                                      ...prev,
                                      [chaveNorm]: {
                                        unidadeNome: uCanonico,
                                        temFaturamento: true,
                                        temMeta: true,
                                        visivelNoFaturamento: true,
                                        qtdDivisoes: 1,
                                        divisoes: [{ id: 'div_1', nome: 'Geral', ordem: 1, temMeta: true, temFaturamento: true }],
                                      },
                                    }));
                                    setTermoBuscaConfigUnidades('');
                                  }}
                                  className="mt-3 px-3.5 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 transition cursor-pointer shadow-2xs inline-flex items-center gap-1.5"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Adicionar "{termoBuscaConfigUnidades.trim()}" com Faturamento Ativo (Fatura)
                                </button>
                              )}
                            </td>
                          </tr>
                        </tbody>
                      ) : (
                        unidadesModalConfigFiltradas.map((item) => {
                          const { uCanonico, chaveNorm, cfg } = item;
                          const isExpandido = unidadeConfigExpandida === chaveNorm;
                          const qtdDiv = cfg.qtdDivisoes || 1;

                          return (
                            <tbody key={chaveNorm} className="divide-y divide-gray-100 border-b border-gray-100">
                              <tr className="hover:bg-blue-50/20 transition">
                                <td className="py-3 px-4 font-bold text-gray-900">
                                  <div className="flex items-center gap-2">
                                    <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
                                    <span>{uCanonico}</span>
                                    {qtdDiv > 1 && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 font-bold">
                                        {qtdDiv} divisões
                                      </span>
                                    )}
                                    {ehMatriz8188 && cfg.temFaturamento && (
                                      <span
                                        className="text-[9px] px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-bold inline-flex items-center gap-1"
                                        title="Esta unidade está marcada como 'Fatura' e fará parte do mapeamento da Central Worklab"
                                      >
                                        Worklab
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePropUnidade(chaveNorm, 'temFaturamento')}
                                    className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer inline-flex items-center gap-1.5 ${cfg.temFaturamento
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                      : 'bg-gray-100 text-gray-500 border border-gray-200 hover:bg-gray-200'
                                      }`}
                                    title={
                                      cfg.temFaturamento
                                        ? 'Clique para desativar faturamento desta unidade'
                                        : 'Clique para ativar faturamento comercial'
                                    }
                                  >
                                    {cfg.temFaturamento ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>Fatura</span>
                                      </>
                                    ) : (
                                      <>
                                        <XCircle className="w-3.5 h-3.5 text-gray-400" />
                                        <span>Não Fatura</span>
                                      </>
                                    )}
                                  </button>
                                </td>
                                <td className="py-3 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePropUnidade(chaveNorm, 'temMeta')}
                                    className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer inline-flex items-center gap-1.5 ${cfg.temMeta
                                      ? 'bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100'
                                      : 'bg-gray-100 text-gray-500 border border-gray-200 hover:bg-gray-200'
                                      }`}
                                    title={
                                      cfg.temMeta
                                        ? 'Clique para desativar cobrança de metas desta unidade'
                                        : 'Clique para ativar metas desta unidade'
                                    }
                                  >
                                    {cfg.temMeta ? (
                                      <>
                                        <Target className="w-3.5 h-3.5 text-blue-600" />
                                        <span>Com Meta</span>
                                      </>
                                    ) : (
                                      <>
                                        <XCircle className="w-3.5 h-3.5 text-gray-400" />
                                        <span>Sem Meta</span>
                                      </>
                                    )}
                                  </button>
                                </td>
                                <td className="py-3 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setUnidadeConfigExpandida(isExpandido ? null : chaveNorm)
                                    }
                                    className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer inline-flex items-center gap-1.5 ${qtdDiv > 1
                                      ? 'bg-indigo-100 text-indigo-900 border border-indigo-300 hover:bg-indigo-200 shadow-2xs'
                                      : isExpandido
                                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                        : 'bg-gray-100 text-gray-600 border border-gray-200 hover:bg-gray-200'
                                      }`}
                                    title="Clique para selecionar em quantas vezes separar as metas e nomear cada divisão/atendente"
                                  >
                                    <Users className="w-3.5 h-3.5 text-indigo-600" />
                                    <span>{qtdDiv > 1 ? `${qtdDiv}x Divisões` : '1x (Única)'}</span>
                                  </button>
                                </td>
                                <td className="py-3 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePropUnidade(chaveNorm, 'visivelNoFaturamento')}
                                    className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer inline-flex items-center gap-1.5 ${cfg.visivelNoFaturamento
                                      ? 'bg-purple-50 text-purple-800 border border-purple-200 hover:bg-purple-100'
                                      : 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                                      }`}
                                    title={
                                      cfg.visivelNoFaturamento
                                        ? 'Unidade visível na tabela principal'
                                        : 'Unidade oculta da tabela principal'
                                    }
                                  >
                                    {cfg.visivelNoFaturamento ? (
                                      <>
                                        <Eye className="w-3.5 h-3.5 text-purple-600" />
                                        <span>Visível</span>
                                      </>
                                    ) : (
                                      <>
                                        <EyeOff className="w-3.5 h-3.5 text-rose-600" />
                                        <span>Oculta</span>
                                      </>
                                    )}
                                  </button>
                                </td>
                                <td className="py-3 px-4 text-center">
                                  {!cfg.visivelNoFaturamento ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                                      Oculta
                                    </span>
                                  ) : cfg.temFaturamento && cfg.temMeta ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                      Faturamento & Metas
                                    </span>
                                  ) : cfg.temFaturamento && !cfg.temMeta ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                      Apenas Faturamento
                                    </span>
                                  ) : !cfg.temFaturamento && cfg.temMeta ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                                      Apenas Metas
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">
                                      Inativa
                                    </span>
                                  )}
                                </td>
                              </tr>

                              {/* Subpainel Expansível de Divisão de Metas */}
                              {isExpandido && (
                                <tr className="bg-indigo-50/50 border-b border-indigo-100">
                                  <td colSpan={6} className="p-4 space-y-3">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-indigo-100">
                                      <div>
                                        <h5 className="font-extrabold text-xs text-indigo-950 flex items-center gap-1.5">
                                          <Users className="w-4 h-4 text-indigo-600" />
                                          <span>Divisão de Metas e Atendentes: {uCanonico}</span>
                                        </h5>
                                        <p className="text-[11px] text-indigo-800 mt-0.5">
                                          Selecione em quantas vezes separar as metas desta unidade (ex: 2 para a unidade + atendente específica como Serra Negra) e defina o nome de cada uma:
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-indigo-200 shadow-2xs self-start sm:self-center">
                                        <span className="text-[11px] font-bold text-gray-600 px-2">
                                          Separar em:
                                        </span>
                                        {[1, 2, 3, 4, 5].map((qtd) => (
                                          <button
                                            key={qtd}
                                            type="button"
                                            onClick={() => handleAlterarQtdDivisoesUnidade(chaveNorm, qtd)}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${qtdDiv === qtd
                                              ? 'bg-indigo-600 text-white shadow-2xs'
                                              : 'text-gray-600 hover:bg-gray-100'
                                              }`}
                                          >
                                            {qtd === 1 ? '1 (Única)' : `${qtd}x`}
                                          </button>
                                        ))}
                                      </div>
                                    </div>

                                    {qtdDiv > 1 ? (
                                      <div className="space-y-2 pt-1">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                          {(cfg.divisoes || []).map((div, dIdx) => (
                                            <div
                                              key={div.id || dIdx}
                                              className="p-3 bg-white rounded-2xl border border-indigo-200 shadow-2xs space-y-2"
                                            >
                                              <div className="flex items-center justify-between text-[11px] font-bold text-gray-500">
                                                <span>Divisão #{dIdx + 1}</span>
                                                <span className="text-indigo-600 font-bold">
                                                  {dIdx === 0 ? 'Geral / Base' : `Atendente ${dIdx}`}
                                                </span>
                                              </div>
                                              <div>
                                                <label className="block text-[10px] font-bold text-gray-600 mb-1">
                                                  Nome da Divisão / Atendente:
                                                </label>
                                                <input
                                                  type="text"
                                                  value={div.nome || ''}
                                                  onChange={(e) =>
                                                    handleAlterarNomeDivisaoUnidade(chaveNorm, dIdx, e.target.value)
                                                  }
                                                  placeholder={dIdx === 0 ? 'Ex: Geral / Matriz' : `Ex: Atendente Letícia`}
                                                  className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                                />
                                              </div>

                                              {/* Seleção de Envio de Caixa à Matriz */}
                                              {(() => {
                                                const regraU = encontrarRegraDuplicidade(regrasDuplicidadesCaixaRascunho, uCanonico, uCanonico);
                                                const dId = div.id || `div_${dIdx + 1}`;
                                                const isEnvia = regraU?.modoEnvio === 'apenas_divisao'
                                                  ? (regraU.divisaoId === dId || (regraU.divisaoNome && regraU.divisaoNome === div.nome))
                                                  : (dIdx === 0 && !regraU);
                                                return (
                                                  <div className="pt-2 border-t border-indigo-100 flex items-center justify-between">
                                                    <span className="text-[10px] font-bold text-gray-600">
                                                      Manda caixa à matriz:
                                                    </span>
                                                    <button
                                                      type="button"
                                                      onClick={() => {
                                                        setRegrasDuplicidadesCaixaRascunho((prev) => ({
                                                          ...prev,
                                                          [chaveNorm]: {
                                                            unidadeNome: uCanonico,
                                                            modoEnvio: 'apenas_divisao',
                                                            divisaoId: dId,
                                                            divisaoNome: div.nome || (dIdx === 0 ? 'Geral' : `Atendente ${dIdx}`),
                                                          },
                                                        }));
                                                      }}
                                                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${isEnvia
                                                          ? 'bg-indigo-600 text-white shadow-xs'
                                                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                                        }`}
                                                    >
                                                      {isEnvia ? '✓ Sim (Envia)' : 'Definir'}
                                                    </button>
                                                  </div>
                                                );
                                              })()}
                                            </div>
                                          ))}
                                        </div>
                                        <p className="text-[10px] text-indigo-700 italic">
                                          💡 Ao salvar, esta unidade será exibida no Quadro Esquemático com {qtdDiv} linhas independentes, permitindo que cada atendente e a própria unidade tenham suas metas e faturamentos acompanhados separadamente.
                                        </p>
                                      </div>
                                    ) : (
                                      <div className="text-xs text-gray-500 bg-white/80 p-3 rounded-xl border border-gray-200">
                                        Esta unidade opera com meta única corporativa (padrão). Clique em <strong>2x, 3x, etc.</strong> acima caso deseje desmembrar metas para atendentes específicos.
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          );
                        })
                      )}
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* CONTEÚDO DA ABA 2: COMISSÃO DE SUPERVISOR DE VENDAS (ABA DE CORREÇÃO) */}
            {abaModalConfigUnidades === 'supervisor' && (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Banner Explicativo com Ações em Lote */}
                <div className="p-4 bg-purple-50/70 border-b border-purple-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shrink-0">
                  <div className="flex items-start gap-2.5">
                    <div className="p-2 rounded-xl bg-purple-600 text-white shrink-0 mt-0.5">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-purple-950">
                        Aba de Correção: Participação no Faturamento do Supervisor de Vendas
                      </h4>
                      <p className="text-[11px] text-purple-800 leading-relaxed">
                        Defina quais unidades e filiais fazem parte da base de faturamento para o cálculo da comissão de Supervisor de Vendas.
                        Por padrão de mercado, a <strong>Matriz é desconsiderada</strong> para remunerar apenas sobre o faturamento das filiais.
                      </p>
                    </div>
                  </div>

                  {/* Ações em Lote do Supervisor */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAcaoEmLoteConfig('supervisor_todas_filiais')}
                      className="px-2.5 py-1.5 rounded-xl bg-purple-600 text-white text-[11px] font-bold hover:bg-purple-700 transition cursor-pointer shadow-2xs"
                      title="Marcar todas as filiais como participantes (mantém Matriz de fora)"
                    >
                      Todas as Filiais
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAcaoEmLoteConfig('supervisor_apenas_com_meta')}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-purple-200 text-purple-800 text-[11px] font-bold hover:bg-purple-100 transition cursor-pointer"
                      title="Marcar apenas as filiais que possuem meta definida"
                    >
                      Apenas com Meta
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAcaoEmLoteConfig('supervisor_nenhuma')}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 text-[11px] font-bold hover:bg-gray-100 transition cursor-pointer"
                      title="Desmarcar todas as unidades"
                    >
                      Nenhuma
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAcaoEmLoteConfig('restaurar_padrao')}
                      className="px-2.5 py-1.5 rounded-xl bg-gray-100 text-gray-700 text-[11px] font-bold hover:bg-gray-200 transition cursor-pointer"
                      title="Restaurar padrão da rede"
                    >
                      Restaurar Padrão
                    </button>
                  </div>
                </div>

                {/* Barra de Busca, Resumo de Métricas e Tabela de Correção */}
                {(() => {
                  const statsPorUnidade = new Map<string, typeof dadosFaturamento.unidadesStats>();
                  (dadosFaturamento.unidadesStats || []).forEach((s) => {
                    const chave = normalizarTexto(obterNomeCanonicoUnidade(s.unidade));
                    const listaAtual = statsPorUnidade.get(chave) || [];
                    listaAtual.push(s);
                    statsPorUnidade.set(chave, listaAtual);
                  });

                  const normalizarDivId = (id?: string) =>
                    (id || '').trim().toLowerCase().replace(/-/g, '_');

                  const unidadesSupervisorTotal = nomesUnidades.flatMap((u) => {
                    const uCanonico = obterNomeCanonicoUnidade(u);
                    const chaveNorm = normalizarTexto(uCanonico);
                    const cfg = configUnidadesRascunho[chaveNorm] || {
                      unidadeNome: uCanonico,
                      temFaturamento: true,
                      temMeta: true,
                      visivelNoFaturamento: true,
                    };
                    const statsDaUnidade = statsPorUnidade.get(chaveNorm) || [];
                    const isMatriz = isUnidadeMatriz(uCanonico);

                    const temDivisoesAtivas =
                      Boolean(cfg.qtdDivisoes && cfg.qtdDivisoes > 1) &&
                      Array.isArray(cfg.divisoes) &&
                      cfg.divisoes.length > 1;

                    if (temDivisoesAtivas && cfg.divisoes) {
                      return cfg.divisoes.map((div, dIdx) => {
                        const divId = div.id || `div_${dIdx + 1}`;
                        const divIdNorm = normalizarDivId(divId);
                        const divNome =
                          (div.nome || '').trim() ||
                          (dIdx === 0 ? 'Geral' : dIdx === 1 ? 'Atendente' : `Atendente ${dIdx}`);

                        let stat = statsDaUnidade.find(
                          (s) => s.divisaoId && normalizarDivId(s.divisaoId) === divIdNorm
                        );
                        if (!stat) {
                          if (statsDaUnidade.length > 1) {
                            stat =
                              statsDaUnidade.find((s) => s.divisaoIndex === dIdx) ||
                              statsDaUnidade[dIdx];
                          } else if (statsDaUnidade.length === 1 && !statsDaUnidade[0].isDivisao) {
                            stat = dIdx === 0 ? statsDaUnidade[0] : undefined;
                          }
                        }

                        const temMetaDiv = div.temMeta !== false && cfg.temMeta !== false;
                        const participa =
                          div.participaSupervisorVendas !== undefined
                            ? div.participaSupervisorVendas
                            : cfg.participaSupervisorVendas !== undefined
                              ? cfg.participaSupervisorVendas
                              : !isMatriz && temMetaDiv;

                        return {
                          chaveLinha: `${chaveNorm}__${divId}`,
                          uCanonico,
                          chaveNorm,
                          cfg,
                          isMatriz,
                          isDivisao: true,
                          divisaoId: divId,
                          divisaoNome: divNome,
                          divisaoIndex: dIdx,
                          totalDivisoes: cfg.divisoes!.length,
                          participa,
                          faturamentoAtual: stat?.faturamentoAtual || 0,
                          meta: stat?.meta || 0,
                          metaBatida: Boolean(stat?.metaBatida),
                        };
                      });
                    }

                    const statUnico = statsDaUnidade.length === 1 ? statsDaUnidade[0] : undefined;
                    const faturamentoConsolidado =
                      statUnico !== undefined
                        ? statUnico.faturamentoAtual || 0
                        : Math.round(
                          statsDaUnidade.reduce((acc, s) => acc + (s.faturamentoAtual || 0), 0) * 100
                        ) / 100;
                    const metaConsolidada =
                      statUnico !== undefined
                        ? statUnico.meta || 0
                        : Math.round(
                          statsDaUnidade.reduce((acc, s) => acc + (s.meta || 0), 0) * 100
                        ) / 100;
                    const metaBatidaConsolidada =
                      statUnico !== undefined
                        ? Boolean(statUnico.metaBatida)
                        : metaConsolidada > 0 && faturamentoConsolidado >= metaConsolidada - 0.009;

                    const participa =
                      cfg.participaSupervisorVendas !== undefined
                        ? cfg.participaSupervisorVendas
                        : !isMatriz && cfg.temMeta !== false;

                    return [
                      {
                        chaveLinha: chaveNorm,
                        uCanonico,
                        chaveNorm,
                        cfg,
                        isMatriz,
                        isDivisao: false,
                        divisaoId: undefined as string | undefined,
                        divisaoNome: undefined as string | undefined,
                        divisaoIndex: undefined as number | undefined,
                        totalDivisoes: 1,
                        participa,
                        faturamentoAtual: faturamentoConsolidado,
                        meta: metaConsolidada,
                        metaBatida: metaBatidaConsolidada,
                      },
                    ];
                  });

                  const totalParticipantes = unidadesSupervisorTotal.filter((u) => u.participa).length;
                  const faturamentoParticipantes = unidadesSupervisorTotal
                    .filter((u) => u.participa)
                    .reduce((acc, u) => acc + u.faturamentoAtual, 0);
                  const totalExcluidas = unidadesSupervisorTotal.filter((u) => !u.participa).length;

                  const filtradas = unidadesSupervisorTotal.filter((u) => {
                    if (!termoBuscaConfigUnidades.trim()) return true;
                    const t = termoBuscaConfigUnidades.toLowerCase().trim();
                    return (
                      u.uCanonico.toLowerCase().includes(t) ||
                      (u.divisaoNome ? u.divisaoNome.toLowerCase().includes(t) : false)
                    );
                  });

                  return (
                    <div className="flex-1 flex flex-col overflow-hidden">
                      {/* Indicadores / Resumo em Tempo Real */}
                      <div className="p-3 bg-white border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{totalParticipantes} filiais participam</span>
                          </span>
                          <span className="px-2.5 py-1 rounded-xl bg-purple-50 text-purple-900 border border-purple-200 font-bold flex items-center gap-1.5">
                            <TrendingUp className="w-3.5 h-3.5 text-purple-700" />
                            <span>Fat. na Base: {formatMoney(faturamentoParticipantes)}</span>
                          </span>
                          <span className="px-2.5 py-1 rounded-xl bg-gray-100 text-gray-700 border border-gray-200 font-bold flex items-center gap-1.5">
                            <XCircle className="w-3.5 h-3.5 text-gray-400" />
                            <span>{totalExcluidas} excluídas / não participam</span>
                          </span>
                        </div>

                        <div className="relative w-64 max-w-full">
                          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={termoBuscaConfigUnidades}
                            onChange={(e) => setTermoBuscaConfigUnidades(e.target.value)}
                            placeholder="Buscar unidade ou divisão..."
                            className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-gray-200 text-xs focus:ring-1 focus:ring-purple-600 outline-none"
                          />
                          {termoBuscaConfigUnidades && (
                            <button
                              type="button"
                              onClick={() => setTermoBuscaConfigUnidades('')}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Tabela de Correção do Supervisor de Vendas */}
                      <div className="flex-1 overflow-y-auto p-4 max-h-[50vh]">
                        <div className="rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-gray-50/90 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider sticky top-0 bg-gray-50 z-10">
                              <tr>
                                <th className="py-3 px-4">Unidade / Tipo</th>
                                <th className="py-3 px-4 text-center">Faturamento Mês</th>
                                <th className="py-3 px-4 text-center">Meta do Mês</th>
                                <th className="py-3 px-4 text-center">Participa do Supervisor de Vendas?</th>
                                <th className="py-3 px-4">Impacto na Comissão</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {filtradas.length === 0 ? (
                                <tr>
                                  <td colSpan={5} className="py-8 text-center text-gray-400">
                                    Nenhuma unidade encontrada com os termos buscados.
                                  </td>
                                </tr>
                              ) : (
                                filtradas.map((item) => {
                                  const {
                                    chaveLinha,
                                    uCanonico,
                                    chaveNorm,
                                    isMatriz,
                                    isDivisao,
                                    divisaoNome,
                                    divisaoIndex,
                                    totalDivisoes,
                                    participa,
                                    faturamentoAtual,
                                    meta,
                                    metaBatida,
                                  } = item;
                                  return (
                                    <tr
                                      key={chaveLinha}
                                      className={`transition ${participa ? 'hover:bg-purple-50/20' : 'bg-gray-50/40 hover:bg-gray-50 text-gray-500'
                                        } ${isDivisao ? 'border-l-2 border-l-indigo-400' : ''}`}
                                    >
                                      <td className="py-3 px-4 font-bold text-gray-900">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <Building2 className={`w-4 h-4 ${participa ? 'text-purple-600' : 'text-gray-400'} shrink-0`} />
                                          <span>{uCanonico}</span>
                                          {isDivisao && divisaoNome && (
                                            <span
                                              className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-extrabold"
                                              title={`Divisão ${(divisaoIndex ?? 0) + 1} de ${totalDivisoes} de ${uCanonico}`}
                                            >
                                              {divisaoNome}
                                            </span>
                                          )}
                                          {isMatriz ? (
                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 font-extrabold">
                                              Matriz
                                            </span>
                                          ) : (
                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100 font-bold">
                                              Filial
                                            </span>
                                          )}
                                        </div>
                                      </td>

                                      <td className="py-3 px-4 text-center font-bold text-gray-800">
                                        {formatMoney(faturamentoAtual)}
                                      </td>

                                      <td className="py-3 px-4 text-center">
                                        {meta > 0 ? (
                                          <div className="inline-flex flex-col items-center">
                                            <span className="font-bold text-gray-800">{formatMoney(meta)}</span>
                                            {metaBatida ? (
                                              <span className="text-[10px] text-emerald-700 font-bold">Alcançada</span>
                                            ) : (
                                              <span className="text-[10px] text-amber-700 font-semibold">Não Alcançado</span>
                                            )}
                                          </div>
                                        ) : (
                                          <span className="text-gray-400 italic text-[11px]">Sem meta</span>
                                        )}
                                      </td>

                                      <td className="py-3 px-4 text-center">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            isDivisao && divisaoIndex !== undefined
                                              ? handleToggleParticipaSupervisorDivisao(chaveNorm, divisaoIndex)
                                              : handleTogglePropUnidade(chaveNorm, 'participaSupervisorVendas')
                                          }
                                          className={`px-3.5 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer inline-flex items-center gap-1.5 shadow-2xs hover:scale-105 active:scale-95 ${participa
                                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                            : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                                            }`}
                                          title={
                                            participa
                                              ? isDivisao
                                                ? `Clique para desativar a divisão ${divisaoNome} do rateio do supervisor`
                                                : 'Clique para desativar esta unidade do rateio do supervisor'
                                              : isDivisao
                                                ? `Clique para incluir a divisão ${divisaoNome} no faturamento do supervisor`
                                                : 'Clique para incluir esta unidade no faturamento do supervisor'
                                          }
                                        >
                                          {participa ? (
                                            <>
                                              <CheckCircle2 className="w-3.5 h-3.5" />
                                              <span>SIM (Participa)</span>
                                            </>
                                          ) : (
                                            <>
                                              <XCircle className="w-3.5 h-3.5 text-gray-500" />
                                              <span>NÃO (Não Participa)</span>
                                            </>
                                          )}
                                        </button>
                                      </td>

                                      <td className="py-3 px-4 text-[11px]">
                                        {participa ? (
                                          <span className="text-emerald-700 font-semibold flex items-center gap-1">
                                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                            <span>
                                              {isDivisao
                                                ? 'Faturamento desta divisão entra na base de apuração do supervisor'
                                                : 'Faturamento entra na base de apuração do supervisor'}
                                            </span>
                                          </span>
                                        ) : isMatriz ? (
                                          <span className="text-amber-700 font-medium">
                                            Matriz: desconsiderada por padrão da comissão de filiais
                                          </span>
                                        ) : (
                                          <span className="text-gray-400">
                                            {isDivisao
                                              ? 'Divisão desmarcada / faturamento desconsiderado no supervisor'
                                              : 'Unidade desmarcada / faturamento desconsiderado no supervisor'}
                                          </span>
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
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Rodapé do Modal */}
            <div className="p-4 border-t border-gray-100 bg-white flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-gray-500 text-center sm:text-left">
                As configurações são salvas na nuvem e sincronizadas com todos os usuários do sistema.
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalConfigUnidadesAberta(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSalvarConfigUnidades}
                  disabled={salvandoConfigUnidades}
                  className="px-5 py-2.5 rounded-xl bg-[#2952F3] text-white text-xs font-bold hover:bg-blue-700 transition cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{salvandoConfigUnidades ? 'Salvando...' : 'Salvar Configurações'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIGURAÇÃO DE COLABORADORES POR UNIDADE (COMISSÕES DIFERENTES) */}
      {modalConfigColaboradoresAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden">
            {/* Cabeçalho */}
            <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-purple-50/50 via-white to-indigo-50/30">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-purple-600 text-white flex items-center justify-center shadow-sm">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900 tracking-tight">
                    Configuração de Colaboradores em Comissões
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Separe as unidades por colaboradores para atribuir regras, percentuais e salários de comissão diferentes para cada um.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConfigColaboradoresAberta(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-xl hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Barra de Busca de Unidades */}
            <div className="p-4 bg-gray-50/80 border-b border-gray-100 flex items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar unidade..."
                  value={termoBuscaModalColaboradores}
                  onChange={(e) => setTermoBuscaModalColaboradores(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-gray-200 text-xs focus:border-purple-600 focus:ring-1 focus:ring-purple-600 outline-hidden transition"
                />
              </div>
              <div className="text-xs text-gray-500 font-medium">
                {
                  Object.values(configColaboradoresRascunho).filter((c) => c.separarPorColaboradores).length
                }{' '}
                unidade(s) com separação ativa
              </div>
            </div>

            {/* Lista de Unidades */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {nomesUnidades
                .filter((u) => {
                  if (!termoBuscaModalColaboradores.trim()) return true;
                  return u.toLowerCase().includes(termoBuscaModalColaboradores.toLowerCase());
                })
                .map((u) => {
                  const uCanonico = obterNomeCanonicoUnidade(u);
                  const chaveNorm = normalizarTexto(uCanonico);
                  const cfg = configColaboradoresRascunho[chaveNorm] || {
                    unidadeNome: uCanonico,
                    separarPorColaboradores: false,
                    colaboradores: [],
                  };
                  const isSeparado = Boolean(cfg.separarPorColaboradores);
                  const colaboradores = cfg.colaboradores || [];
                  const isExpandido = unidadeColabExpandida === chaveNorm || isSeparado;
                  const divisoesDisponiveis = obterDivisoesDisponiveisUnidade(uCanonico);
                  const temDivisoes = divisoesDisponiveis.length > 1;
                  const isMatriz = isUnidadeMatriz(uCanonico);

                  return (
                    <div
                      key={chaveNorm}
                      className={`rounded-2xl border transition-all ${isSeparado
                        ? 'border-purple-200 bg-purple-50/20 shadow-xs'
                        : 'border-gray-200 bg-white hover:border-gray-300'
                        }`}
                    >
                      {/* Topo da Unidade */}
                      <div className="p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Building2 className={`w-4 h-4 ${isSeparado ? 'text-purple-600' : 'text-gray-400'}`} />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-gray-900 text-sm">{uCanonico}</span>
                              {isSeparado && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                                  <Users className="w-3 h-3" />
                                  <span>{colaboradores.filter((c) => c.ativo !== false).length} colaborador(es)</span>
                                </span>
                              )}
                              {temDivisoes && (
                                <span
                                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200"
                                  title="Esta unidade possui metas divididas configuradas em Configuração das Unidades"
                                >
                                  <Target className="w-3 h-3 text-indigo-600" />
                                  <span>{divisoesDisponiveis.length} Metas Divididas</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 sm:gap-3">
                          {/* Botão de ação explícito */}
                          {!isSeparado ? (
                            <button
                              type="button"
                              onClick={() => handleToggleSepararColaboradores(chaveNorm, uCanonico)}
                              className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs hover:scale-[1.02] active:scale-[0.98]"
                              title="Clique para fazer a divisão e cadastrar colaboradores nesta unidade"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Fazer Divisão</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className="px-2.5 py-1 rounded-xl bg-purple-100 text-purple-800 text-xs font-black flex items-center gap-1 border border-purple-200">
                                <Check className="w-3 h-3 text-purple-700" />
                                <span>Divisão Ativa</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleToggleSepararColaboradores(chaveNorm, uCanonico)}
                                className="px-2 py-1 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 text-[11px] font-semibold transition cursor-pointer"
                                title="Desfazer divisão e voltar para comissão única da unidade"
                              >
                                Voltar p/ Única
                              </button>
                            </div>
                          )}

                          {/* Switch toggle independente e sem conflito de eventos */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isSeparado}
                            onClick={() => handleToggleSepararColaboradores(chaveNorm, uCanonico)}
                            className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 cursor-pointer ${isSeparado ? 'bg-purple-600' : 'bg-gray-300 hover:bg-gray-400'
                              }`}
                            title={isSeparado ? 'Divisão ativa. Clique para desativar' : 'Comissão única. Clique para fazer a divisão'}
                          >
                            <span
                              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${isSeparado ? 'translate-x-5' : 'translate-x-0'
                                }`}
                            />
                          </button>

                          {isSeparado && (
                            <button
                              type="button"
                              onClick={() =>
                                setUnidadeColabExpandida(unidadeColabExpandida === chaveNorm ? null : chaveNorm)
                              }
                              className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition cursor-pointer"
                              title="Expandir/recolher colaboradores"
                            >
                              <ChevronRight
                                className={`w-4 h-4 transform transition-transform ${isExpandido ? 'rotate-90' : ''
                                  }`}
                              />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Seção expandida de colaboradores */}
                      {isSeparado && isExpandido && (
                        <div className="px-4 pb-4 pt-2 border-t border-purple-100 bg-white/70 rounded-b-2xl space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-purple-600" />
                              <span>Colaboradores Cadastrados nesta Unidade:</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAdicionarColaborador(chaveNorm, uCanonico)}
                              className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Adicionar Colaborador</span>
                            </button>
                          </div>

                          {colaboradores.length === 0 ? (
                            <p className="text-xs text-gray-400 italic py-2">
                              Nenhum colaborador adicionado. Clique no botão acima para adicionar.
                            </p>
                          ) : (
                            <div className="space-y-2.5">
                              {colaboradores.map((colab, colabIdx) => (
                                <div
                                  key={colab.id || colabIdx}
                                  className="p-3 bg-gray-50/90 rounded-2xl border border-gray-200 space-y-2.5 hover:border-purple-200 transition"
                                >
                                  <div className="flex items-center gap-2">
                                    <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-purple-100 text-purple-700 font-bold text-xs shrink-0">
                                      {colabIdx + 1}
                                    </div>

                                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        placeholder="Nome do colaborador..."
                                        value={colab.nome}
                                        onChange={(e) =>
                                          handleAlterarColaborador(chaveNorm, colab.id, 'nome', e.target.value)
                                        }
                                        className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-gray-800 focus:border-purple-600 focus:ring-1 focus:ring-purple-600 outline-hidden"
                                      />
                                      <input
                                        type="text"
                                        placeholder="Cargo (ex: Atendente, Gerente...)"
                                        value={colab.cargo || ''}
                                        onChange={(e) =>
                                          handleAlterarColaborador(chaveNorm, colab.id, 'cargo', e.target.value)
                                        }
                                        className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs text-gray-700 focus:border-purple-600 focus:ring-1 focus:ring-purple-600 outline-hidden"
                                      />
                                    </div>

                                    <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-gray-600 px-2 shrink-0">
                                      <input
                                        type="checkbox"
                                        checked={colab.ativo !== false}
                                        onChange={(e) =>
                                          handleAlterarColaborador(chaveNorm, colab.id, 'ativo', e.target.checked)
                                        }
                                        className="w-3.5 h-3.5 rounded text-purple-600 focus:ring-purple-500 cursor-pointer"
                                      />
                                      <span>Ativo</span>
                                    </label>

                                    <button
                                      type="button"
                                      onClick={() => handleRemoverColaborador(chaveNorm, colab.id)}
                                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer shrink-0"
                                      title="Remover colaborador"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {/* Seletor de Perfil / Função na Unidade (Atendente vs Supervisor de Vendas) e Divisão de Metas */}
                                  <div className="pt-2 border-t border-purple-100 bg-white/90 px-3 py-2.5 rounded-xl space-y-2.5">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                                        <Briefcase className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                        <span>Função na Divisão / Unidade:</span>
                                      </div>
                                      <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleAlterarColaborador(chaveNorm, colab.id, {
                                              tipoFuncao: 'atendente',
                                              cargo: colab.cargo === 'Supervisor de Vendas' ? 'Atendente' : colab.cargo,
                                            });
                                          }}
                                          className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${colab.tipoFuncao !== 'supervisor'
                                            ? 'bg-white text-purple-700 shadow-xs'
                                            : 'text-gray-600 hover:text-gray-900'
                                            }`}
                                        >
                                          Atendente
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleAlterarColaborador(chaveNorm, colab.id, {
                                              tipoFuncao: 'supervisor',
                                              cargo: 'Supervisor de Vendas',
                                              supervisorPercentualBateuMeta: colab.supervisorPercentualBateuMeta ?? 1.0,
                                              supervisorPercentualNaoBateuMeta: colab.supervisorPercentualNaoBateuMeta ?? 0.5,
                                            });
                                          }}
                                          className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${colab.tipoFuncao === 'supervisor'
                                            ? 'bg-purple-600 text-white shadow-xs'
                                            : 'text-gray-600 hover:text-gray-900'
                                            }`}
                                        >
                                          Supervisor de Vendas
                                        </button>
                                      </div>
                                    </div>

                                    {/* Configuração específica de Supervisor de Vendas */}
                                    {colab.tipoFuncao === 'supervisor' ? (
                                      <div className="p-3 bg-purple-50/80 border border-purple-200 rounded-xl space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-1.5 text-xs font-bold text-purple-900">
                                            <TrendingUp className="w-3.5 h-3.5 text-purple-700" />
                                            <span>Comissão sobre Faturamento das Filiais Participantes:</span>
                                          </div>
                                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-200/80 text-purple-900 font-extrabold">
                                            Apuração de Supervisor
                                          </span>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                          <div>
                                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                                              % Filial BATEU a Meta:
                                            </label>
                                            <div className="relative">
                                              <input
                                                type="number"
                                                step="0.1"
                                                min="0"
                                                value={colab.supervisorPercentualBateuMeta ?? 1.0}
                                                onChange={(e) =>
                                                  handleAlterarColaborador(
                                                    chaveNorm,
                                                    colab.id,
                                                    'supervisorPercentualBateuMeta',
                                                    parseFloat(e.target.value) || 0
                                                  )
                                                }
                                                className="w-full px-3 py-1.5 pr-7 rounded-lg bg-white border border-gray-200 text-xs font-bold text-gray-900 focus:border-purple-600 focus:ring-1 focus:ring-purple-600 outline-hidden"
                                              />
                                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs pointer-events-none">
                                                %
                                              </span>
                                            </div>
                                          </div>

                                          <div>
                                            <label className="block text-[11px] font-bold text-gray-700 mb-1">
                                              % Filial NÃO BATEU a Meta:
                                            </label>
                                            <div className="relative">
                                              <input
                                                type="number"
                                                step="0.1"
                                                min="0"
                                                value={colab.supervisorPercentualNaoBateuMeta ?? 0.5}
                                                onChange={(e) =>
                                                  handleAlterarColaborador(
                                                    chaveNorm,
                                                    colab.id,
                                                    'supervisorPercentualNaoBateuMeta',
                                                    parseFloat(e.target.value) || 0
                                                  )
                                                }
                                                className="w-full px-3 py-1.5 pr-7 rounded-lg bg-white border border-gray-200 text-xs font-bold text-gray-900 focus:border-purple-600 focus:ring-1 focus:ring-purple-600 outline-hidden"
                                              />
                                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs pointer-events-none">
                                                %
                                              </span>
                                            </div>
                                          </div>
                                        </div>

                                        {/* Card com prévia de filiais participantes e comissão prevista */}
                                        {(() => {
                                          const pB = colab.supervisorPercentualBateuMeta ?? 1.0;
                                          const pNB = colab.supervisorPercentualNaoBateuMeta ?? 0.5;
                                          const apuracao = calcularApuracaoSupervisorVendas(
                                            dadosFaturamento.unidadesStats.filter((st) => st.visivelNoFaturamento !== false && !st.isCadastradaInativa),
                                            pB,
                                            pNB
                                          );
                                          return (
                                            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-white rounded-lg border border-purple-100 text-xs">
                                              <span className="text-gray-600 text-[11px]">
                                                <strong>{apuracao.itens.length}</strong> filiais participantes ({apuracao.qtdBatidas} bateram meta)
                                              </span>
                                              <div className="flex items-center gap-3">
                                                <span className="text-[11px] text-gray-500">
                                                  Fat. Filiais: <strong>{formatMoney(apuracao.totalFaturamento)}</strong>
                                                </span>
                                                <span className="text-xs font-black text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
                                                  Comissão: {formatMoney(apuracao.totalComissao)}
                                                </span>
                                              </div>
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    ) : (
                                      /* Se for Atendente e houver divisões ativas */
                                      temDivisoes && (
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                                          <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                                            <Target className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                            <span>Vincular à Meta da Unidade:</span>
                                          </div>
                                          <div className="flex-1 max-w-md">
                                            <select
                                              value={colab.divisaoId || ''}
                                              onChange={(e) => {
                                                const selId = e.target.value;
                                                const selDiv = divisoesDisponiveis.find((d) => d.id === selId);
                                                handleAlterarColaborador(chaveNorm, colab.id, {
                                                  divisaoId: selId || undefined,
                                                  divisaoNome: selDiv ? selDiv.nome : undefined,
                                                });
                                              }}
                                              className="w-full px-3 py-1.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-xs font-bold text-indigo-900 focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 outline-hidden cursor-pointer"
                                            >
                                              <option value="">Todas / Sem divisão específica</option>
                                              {divisoesDisponiveis.map((div) => (
                                                <option key={div.id} value={div.id}>
                                                  {div.nome} {div.meta !== undefined && div.meta > 0 ? `(Meta: ${formatMoney(div.meta)})` : ''}
                                                </option>
                                              ))}
                                            </select>
                                          </div>
                                        </div>
                                      )
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {temDivisoes && (
                            <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-100 text-[11px] text-indigo-900 flex items-start gap-2">
                              <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                              <span>
                                Esta unidade possui <strong>{divisoesDisponiveis.length} divisões de meta</strong> configuradas em Configuração das Unidades. Você pode vincular cada colaborador diretamente à meta/divisão correta acima (ex: Recepção, Coleta).
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>

            {/* Rodapé do Modal */}
            <div className="p-4 border-t border-gray-100 bg-white flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-gray-500 text-center sm:text-left">
                Cada colaborador aparecerá como uma linha individual na tabela de comissões com suas próprias regras.
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalConfigColaboradoresAberta(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSalvarConfigColaboradores}
                  disabled={salvandoConfigColaboradores}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold hover:bg-purple-700 transition cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{salvandoConfigColaboradores ? 'Salvando...' : 'Salvar Colaboradores'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POPOVER / MODAL DE INSPEÇÃO DA FUNÇÃO E FÓRMULA DE % BASE COMISSÃO */}
      {popoverFormulaAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Função & Cálculo de % Base Comissão
                  </h3>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-xs font-black text-indigo-700">
                      {popoverFormulaAberta.unidadeNome}
                    </span>
                    {popoverFormulaAberta.divisaoNome && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                        {popoverFormulaAberta.divisaoNome}
                      </span>
                    )}
                    {popoverFormulaAberta.nomeColaborador && (
                      <span className="text-[11px] font-bold text-gray-600">
                        • {popoverFormulaAberta.nomeColaborador}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPopoverFormulaAberta(null)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-xl hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Caixa de Exibição da Função da Planilha */}
            <div className="space-y-2">
              <label className="text-[11px] font-black uppercase text-gray-500 tracking-wider">
                Fórmula / Função Aplicada ("COMISSÃO POR FATURAMENTO")
              </label>
              <div className="p-3.5 rounded-2xl bg-slate-900 text-indigo-300 font-mono text-xs border border-slate-800 shadow-inner break-all select-all">
                {popoverFormulaAberta.formula}
              </div>
              <p className="text-[11px] text-gray-500">
                Regra condicional avaliada sobre o faturamento acumulado da unidade no mês.
              </p>
            </div>

            {/* Memória de Cálculo Passo a Passo */}
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-600 font-semibold">Faturamento Atual da Unidade:</span>
                <span className="font-bold text-gray-900">
                  {formatMoney(popoverFormulaAberta.faturamentoAtual)}
                </span>
              </div>
              {popoverFormulaAberta.descontoToxicologicoAtivo && (popoverFormulaAberta.toxicologicoValorTotal ?? 0) > 0 && (
                <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/90 p-2 rounded-xl border border-amber-200 text-[11px]">
                  <FlaskConical className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    Desconto Toxicológico de <strong>- {formatMoney(popoverFormulaAberta.toxicologicoValorTotal ?? 0)}</strong> está ativo nesta unidade e é deduzido do <strong>Bônus de Meta e Faixas</strong> (Aba 4).
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-gray-600 font-semibold">% Apurado pela Função:</span>
                <span className="font-black text-indigo-700 bg-white px-2 py-0.5 rounded-lg border border-indigo-200">
                  {popoverFormulaAberta.percentual.toString().replace('.', ',')}%
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-indigo-200/60">
                <span className="font-black text-indigo-900 uppercase text-[11px]">
                  Total Comissão por Faturamento:
                </span>
                <span className="font-black text-base text-indigo-700">
                  {formatMoney(popoverFormulaAberta.comissaoHojeValor)}
                </span>
              </div>
            </div>

            {/* Ações do Popover */}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPopoverFormulaAberta(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  const item = dadosComissoes.lista.find(
                    (it) =>
                      it.unidade.trim().toLowerCase() ===
                      popoverFormulaAberta.unidadeNome.trim().toLowerCase() &&
                      (it.divisaoNome || '') === (popoverFormulaAberta.divisaoNome || '')
                  );
                  setPopoverFormulaAberta(null);
                  if (item) handleAbrirModalComissao(item);
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar Regras desta Unidade</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL COMPLETO DE EDIÇÃO DE REGRAS DE COMISSÃO DA UNIDADE / ATENDENTE */}
      {modalComissaoAberta && (() => {
        const ehMatrizModal = isUnidadeMatriz(modalComissaoAberta.unidadeNome);
        const abaAtualBruta =
          (modalComissaoAberta.abaAtiva === 'salario' ? 'portoSeguro' : modalComissaoAberta.abaAtiva) ||
          'portoSeguro';
        const abaAtualModal =
          !ehMatrizModal && abaAtualBruta === 'supervisor' ? 'portoSeguro' : abaAtualBruta;
        const pctMetaAlcancada =
          modalComissaoAberta.meta > 0
            ? (modalComissaoAberta.faturamentoAtual / modalComissaoAberta.meta) * 100
            : 0;
        const mesLabelCurto = (mesesNomes[mesSelecionado - 1] || String(mesSelecionado)).slice(0, 3);

        // Indicadores visuais de status (bolinha verde/cinza) nas abas
        const basePisoAtivo =
          (!modalComissaoAberta.desativarPortoSeguro &&
            converterStringParaNumero(modalComissaoAberta.salarioBase || modalComissaoAberta.portoSeguro) > 0) ||
          converterStringParaNumero(modalComissaoAberta.ajudaCusto) > 0;
        const toxTabAtivo = Boolean(modalComissaoAberta.descontoToxicologicoAtivo);
        const comFatTabAtivo =
          modalComissaoAberta.comissaoHojeFaixas.length > 0 ||
          converterStringParaNumero(modalComissaoAberta.comissaoHojePercentual) > 0;
        const bonusTabAtivo =
          converterStringParaNumero(modalComissaoAberta.bonusMetaPercentual) > 0 ||
          converterStringParaNumero(modalComissaoAberta.bonusMetaPercentualNaoBateuMeta) > 0 ||
          modalComissaoAberta.bonusMetaFaixas.length > 0 ||
          converterStringParaNumero(modalComissaoAberta.bonusFaturamentoValor) > 0;
        const especiaisTabAtivo = (modalComissaoAberta.comissoesEspeciais || []).length > 0;
        const supervisorTabAtivo = ehMatrizModal && Boolean(modalComissaoAberta.supervisorVendasAtivo);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-2 sm:p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-slate-50 rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden" style={{ backgroundColor: "#F8FAFC" }}>
              {/* 1. Cabeçalho Limpo em Azul-Marinho (#1e2959) */}
              <header className="bg-slate-900 text-white px-4 sm:px-5 py-3 flex items-center justify-between gap-3 shrink-0" style={{ backgroundColor: "#1e2959" }}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                    <Award className="w-4 h-4 text-amber-300" />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate">
                      Regras de Remuneração e Comissões
                    </h3>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[11px] font-semibold text-blue-100 whitespace-nowrap">
                      <Building2 className="w-3 h-3 text-blue-300" />
                      <span>
                        {modalComissaoAberta.unidadeNome} • {mesLabelCurto}/{anoSelecionado}
                      </span>
                    </span>
                    {modalComissaoAberta.divisaoNome && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-400/20 border border-sky-300/25 text-[11px] font-semibold text-sky-100 whitespace-nowrap">
                        Divisão: {modalComissaoAberta.divisaoNome}
                      </span>
                    )}
                    {modalComissaoAberta.nomeColaborador && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-400/20 border border-purple-300/25 text-[11px] font-semibold text-purple-100 whitespace-nowrap">
                        <User className="w-3 h-3 text-purple-200" />
                        <span>{modalComissaoAberta.nomeColaborador}</span>
                        {modalComissaoAberta.cargoColaborador && (
                          <span className="opacity-80 text-[10px]">({modalComissaoAberta.cargoColaborador})</span>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setModalComissaoAberta(null)}
                  aria-label="Fechar modal"
                  title="Fechar modal"
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 text-white flex items-center justify-center shrink-0 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </header>

              {/* 2. Faixa Única Horizontal de Métricas (Fixa no Topo) */}
              <div className="bg-white border-b border-slate-200/80 px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs tabular-nums shrink-0">
                <div className="flex items-center flex-wrap gap-x-4 gap-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400 font-semibold">Realizado:</span>
                    <strong className="text-slate-900 font-extrabold text-sm">
                      {formatMoney(modalComissaoAberta.faturamentoAtual)}
                    </strong>
                  </div>

                  <span className="text-slate-200 hidden sm:inline">|</span>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 font-semibold">Meta:</span>
                    <strong className="text-blue-700 font-extrabold">
                      {formatMoney(modalComissaoAberta.meta)}
                    </strong>
                    {modalComissaoAberta.meta > 0 ? (
                      <div className="flex items-center gap-1.5">
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${modalComissaoAberta.metaBatida ? 'bg-emerald-500' : 'bg-blue-600'
                              }`}
                            style={{ width: `${Math.min(100, pctMetaAlcancada)}%` }}
                          />
                        </div>
                        <span
                          className={`text-[11px] font-extrabold ${modalComissaoAberta.metaBatida ? 'text-emerald-700' : 'text-blue-700'
                            }`}
                        >
                          ({Math.round(pctMetaAlcancada)}%)
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400">(Sem meta)</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400 font-semibold hidden sm:inline">Status:</span>
                  {modalComissaoAberta.metaBatida ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      Alcançada (≥ 100%)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                      <AlertCircle className="w-3 h-3 text-amber-600" />
                      Não Alcançado (&lt; 100%)
                    </span>
                  )}
                </div>
              </div>

              {/* 3. Navegação em Abas Pill com Indicador de Ativação (Fixa, sem barra de rolagem; Supervisor apenas na Matriz) */}
              <nav
                aria-label="Etapas das regras"
                className={`bg-slate-100/90 border-b border-slate-200/80 px-4 sm:px-5 py-2.5 grid gap-2 shrink-0 ${ehMatrizModal ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
                  }`}
              >
                {[
                  { id: 'portoSeguro', label: 'Porto Seguro & Ajuda', activeDot: basePisoAtivo },
                  { id: 'toxicologico', label: 'Desconto Toxicológico', activeDot: toxTabAtivo },
                  { id: 'comissaoHoje', label: 'Com. Faturamento', activeDot: comFatTabAtivo },
                  { id: 'bonus', label: 'Bônus Meta & Faixas', activeDot: bonusTabAtivo },
                  { id: 'especiais', label: 'Especiais', activeDot: especiaisTabAtivo },
                  ...(ehMatrizModal
                    ? [{ id: 'supervisor', label: 'Supervisor de Vendas', activeDot: supervisorTabAtivo }]
                    : []),
                ].map((tab) => {
                  const isActive = abaAtualModal === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() =>
                        setModalComissaoAberta((prev) =>
                          prev ? { ...prev, abaAtiva: tab.id as any } : null
                        )
                      }
                      style={isActive ? { backgroundColor: "#1e2959" } : undefined}
                      className={`h-9 w-full min-w-0 px-2.5 rounded-full text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${isActive
                          ? 'bg-slate-900 text-white font-bold shadow-sm'
                          : 'bg-white text-slate-600 font-semibold border border-slate-200/80 hover:text-slate-900 hover:border-slate-300'
                        }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full shrink-0 ${tab.activeDot
                            ? isActive
                              ? 'bg-emerald-400'
                              : 'bg-emerald-500'
                            : isActive
                              ? 'bg-white/35'
                              : 'bg-slate-300'
                          }`}
                      />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Corpo Scrollável do Modal */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                {/* CONTEÚDO DAS ABAS */}
                <div className="space-y-3.5 text-xs">
                  {/* ABA 1: PORTO SEGURO & AJUDA DE CUSTO (UNIFICADO) */}
                  {abaAtualModal === 'portoSeguro' && (
                    <div className="space-y-3.5 animate-in fade-in duration-150">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {/* Card do Salário Base / Porto Seguro */}
                        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3 flex flex-col justify-between">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <h4 className="text-sm font-extrabold text-slate-900 truncate">
                                  Salário Base / Piso Garantido
                                </h4>
                                <span
                                  title="Salário base fixo da colaboradora/unidade (Porto Seguro), somado integralmente com as comissões e bônus na Previsão Salarial Total."
                                  className="w-4 h-4 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold inline-flex items-center justify-center cursor-help shrink-0"
                                >
                                  ?
                                </span>
                              </div>

                              <label className="inline-flex items-center gap-2 cursor-pointer select-none shrink-0">
                                <span
                                  className={`text-[11px] font-bold ${modalComissaoAberta.desativarPortoSeguro
                                      ? 'text-rose-600'
                                      : 'text-emerald-700'
                                    }`}
                                >
                                  {modalComissaoAberta.desativarPortoSeguro ? 'Desativado' : 'Ativo'}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={modalComissaoAberta.desativarPortoSeguro}
                                  onChange={(e) =>
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, desativarPortoSeguro: e.target.checked } : null
                                    )
                                  }
                                  className="sr-only"
                                />
                                <span
                                  aria-hidden="true"
                                  className={`w-9 h-5 rounded-full relative transition-colors ${modalComissaoAberta.desativarPortoSeguro ? 'bg-slate-200' : 'bg-emerald-600'
                                    }`}
                                >
                                  <span
                                    className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow-2xs transition-transform ${modalComissaoAberta.desativarPortoSeguro ? 'translate-x-0' : 'translate-x-4'
                                      }`}
                                  />
                                </span>
                              </label>
                            </div>

                            {!modalComissaoAberta.desativarPortoSeguro ? (
                              <div className="space-y-1">
                                <label
                                  htmlFor="modal-comissao-salario-base-porto"
                                  className="block text-[11px] font-bold text-slate-500"
                                >
                                  Salário Base / Porto Seguro (R$)
                                </label>
                                <div className="relative">
                                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">
                                    R$
                                  </span>
                                  <input
                                    id="modal-comissao-salario-base-porto"
                                    type="number"
                                    step="50"
                                    value={modalComissaoAberta.salarioBase || modalComissaoAberta.portoSeguro}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setModalComissaoAberta((prev) =>
                                        prev ? { ...prev, salarioBase: val, portoSeguro: val } : null
                                      );
                                    }}
                                    className="w-full h-10 pl-9 pr-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-blue-600 focus:bg-white transition"
                                    placeholder="500.00"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-800 text-[11px] leading-relaxed">
                                Salário base desativado. A colaboradora/unidade atua exclusivamente por comissões de faturamento e bônus.
                              </div>
                            )}
                          </div>

                          <p className="text-[11px] text-slate-500">
                            Garantia mínima (Porto Seguro) somada às comissões e bônus.
                          </p>
                        </div>

                        {/* Card da Ajuda de Custo Fixa */}
                        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3 flex flex-col justify-between">
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <h4 className="text-sm font-extrabold text-slate-900 truncate">
                                  Ajuda de Custo Fixa
                                </h4>
                                <span
                                  title="Valor adicional fixo somado diretamente à remuneração, independente de metas e fora da garantia do piso."
                                  className="w-4 h-4 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold inline-flex items-center justify-center cursor-help shrink-0"
                                >
                                  ?
                                </span>
                              </div>
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-100 shrink-0">
                                Fixo Mensal
                              </span>
                            </div>

                            <div className="space-y-1">
                              <label
                                htmlFor="modal-comissao-ajuda-custo"
                                className="block text-[11px] font-bold text-slate-500"
                              >
                                Ajuda de Custo Fixa (R$)
                              </label>
                              <div className="relative">
                                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">
                                  R$
                                </span>
                                <input
                                  id="modal-comissao-ajuda-custo"
                                  type="number"
                                  step="50"
                                  value={modalComissaoAberta.ajudaCusto}
                                  onChange={(e) =>
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, ajudaCusto: e.target.value } : null
                                    )
                                  }
                                  className="w-full h-10 pl-9 pr-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-blue-600 focus:bg-white transition"
                                  placeholder="0"
                                />
                              </div>
                            </div>
                          </div>

                          <p className="text-[11px] text-slate-500">
                            Complemento mensal fixo pago fora da garantia de piso.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ABA 2: DESCONTO TOXICOLÓGICO */}
                  {abaAtualModal === 'toxicologico' && (
                    <div className="space-y-3.5 animate-in fade-in duration-150">
                      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-4">
                        {/* Cabeçalho Integrado com Switch */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
                              <FlaskConical className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h4 className="text-sm font-extrabold text-slate-900">
                                  2. Desconto de Exames Toxicológicos na Base de Comissões
                                </h4>
                                <span
                                  title="Deduz (Preço × Qtd) do faturamento apenas para apurar a base líquida das Faixas Condicionais de Bônus de Meta (Aba 4). A Comissão por Faturamento (Aba 3) permanece integral."
                                  className="w-4 h-4 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold inline-flex items-center justify-center cursor-help shrink-0"
                                >
                                  ?
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Abate o valor dos exames na base líquida das Faixas Condicionais de Bônus de Meta (Aba 4).
                              </p>
                            </div>
                          </div>

                          <label className="inline-flex items-center gap-2 cursor-pointer select-none shrink-0 self-start sm:self-center">
                            <span
                              className={`text-[11px] font-bold ${modalComissaoAberta.descontoToxicologicoAtivo
                                  ? 'text-amber-700'
                                  : 'text-slate-400'
                                }`}
                            >
                              {modalComissaoAberta.descontoToxicologicoAtivo ? 'Ativo' : 'Desativado'}
                            </span>
                            <input
                              type="checkbox"
                              aria-label={modalComissaoAberta.descontoToxicologicoAtivo ? 'Ativo' : 'Desativado'}
                              checked={modalComissaoAberta.descontoToxicologicoAtivo}
                              onChange={(e) =>
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, descontoToxicologicoAtivo: e.target.checked } : null
                                )
                              }
                              className="sr-only peer"
                            />
                            <div className="w-10 h-5 bg-slate-200 peer-checked:bg-amber-500 rounded-full relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:shadow-2xs after:transition-transform peer-checked:after:translate-x-5" />
                          </label>
                        </div>

                        {/* 2 Inputs lado a lado */}
                        <div
                          className={`grid grid-cols-1 sm:grid-cols-2 gap-3 transition-opacity ${modalComissaoAberta.descontoToxicologicoAtivo
                              ? 'opacity-100'
                              : 'opacity-50 pointer-events-none'
                            }`}
                        >
                          <div>
                            <label
                              htmlFor="modal-comissao-preco-toxicologico"
                              className="block text-[11px] font-bold text-slate-600 mb-1"
                            >
                              Preço do Toxicológico (R$)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                R$
                              </span>
                              <input
                                id="modal-comissao-preco-toxicologico"
                                type="text"
                                inputMode="numeric"
                                value={garantirMascaraMoeda(modalComissaoAberta.toxicologicoPrecoUnitario)}
                                onChange={(e) => {
                                  const val = formatCurrencyMask(e.target.value);
                                  setModalComissaoAberta((prev) =>
                                    prev ? { ...prev, toxicologicoPrecoUnitario: val } : null
                                  );
                                }}
                                className="w-full h-10 pl-9 pr-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-amber-500 focus:bg-white transition"
                                placeholder="0,00"
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="modal-comissao-qtd-toxicologico"
                              className="block text-[11px] font-bold text-slate-600 mb-1"
                            >
                              Quantidade Feita no Mês
                            </label>
                            <input
                              id="modal-comissao-qtd-toxicologico"
                              type="number"
                              min="0"
                              step="1"
                              value={modalComissaoAberta.toxicologicoQuantidade}
                              onChange={(e) => {
                                const val = e.target.value;
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, toxicologicoQuantidade: val } : null
                                );
                              }}
                              className="w-full h-10 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-amber-500 focus:bg-white transition"
                              placeholder="0"
                            />
                          </div>
                        </div>

                        {/* Faixa Fina de Resultado ao Vivo */}
                        {(() => {
                          const preco = converterStringParaNumero(modalComissaoAberta.toxicologicoPrecoUnitario);
                          const qtd = parseInt(modalComissaoAberta.toxicologicoQuantidade, 10) || 0;
                          const totalTox = Math.round((preco * qtd) * 100) / 100;
                          const fat = modalComissaoAberta.faturamentoAtual;
                          const baseLiq =
                            modalComissaoAberta.descontoToxicologicoAtivo && totalTox > 0
                              ? Math.max(0, Math.round((fat - totalTox) * 100) / 100)
                              : fat;

                          return (
                            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                              <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-slate-600 font-semibold">
                                <span>
                                  Unitário: <strong className="text-slate-900">{formatMoney(preco)}</strong> ×{' '}
                                  <strong className="text-slate-900">{qtd}</strong> exames
                                </span>
                                <span className="text-slate-300 hidden sm:inline">•</span>
                                <span>
                                  Desconto:{' '}
                                  <strong className="text-rose-600 font-extrabold">
                                    {totalTox > 0 ? `- ${formatMoney(totalTox)}` : 'R$ 0,00'}
                                  </strong>
                                </span>
                              </div>

                              <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                                <span>Base Líquida p/ Faixas Bônus:</span>
                                <strong className="text-emerald-700 font-extrabold">{formatMoney(baseLiq)}</strong>
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}

                  {/* ABA 3: COMISSÃO POR FATURAMENTO COM FÓRMULAS E FAIXAS DINÂMICAS */}
                  {abaAtualModal === 'comissaoHoje' && (
                    <div className="space-y-3.5 animate-in fade-in duration-150">
                      {modalComissaoAberta.descontoToxicologicoAtivo && (
                        <div className="px-3.5 py-2.5 bg-amber-50/80 border border-amber-200/90 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <FlaskConical className="w-4 h-4 text-amber-600 shrink-0" />
                            <span className="text-amber-900">
                              <strong>Desconto Toxicológico Ativo (Aba 2)</strong> — deduzido apenas nas Faixas de Bônus (Aba 4). Esta comissão usa o faturamento integral.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setModalComissaoAberta((prev) =>
                                prev ? { ...prev, abaAtiva: 'toxicologico' } : null
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-800 text-[11px] font-bold hover:bg-amber-100 transition cursor-pointer shrink-0"
                          >
                            Ajustar Toxicológico (Aba 2)
                          </button>
                        </div>
                      )}

                      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-sm font-extrabold text-slate-900">
                              Faixas Condicionais de Faturamento
                            </h4>
                            <span
                              title="Adicione faixas de faturamento e o valor ganho pela unidade; o sistema gera a fórmula automaticamente."
                              className="w-4 h-4 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold inline-flex items-center justify-center cursor-help"
                            >
                              ?
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {modalComissaoAberta.comissaoHojeFaixas.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModalComissaoAberta((prev) =>
                                    prev
                                      ? {
                                        ...prev,
                                        comissaoHojeFaixas: [],
                                        comissaoHojePercentual: '0',
                                        comissaoHojeFormula: '',
                                      }
                                      : null
                                  );
                                }}
                                className="h-8 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-[11px] font-bold transition cursor-pointer"
                              >
                                Limpar Faixas
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const faixas = modalComissaoAberta.comissaoHojeFaixas;
                                const ult = faixas[faixas.length - 1];
                                const novoMin = ult ? Math.max(0, ult.faturamentoMin - 2000) : 10000;
                                const novoVal = ult ? Math.max(0, ult.percentual - 100) : 400;
                                const novas = [
                                  ...faixas,
                                  { faturamentoMin: novoMin, percentual: novoVal, operador: 'maior_igual' as const },
                                ];
                                const formula = gerarFormulaExcelSe(
                                  novas,
                                  parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0,
                                  false
                                );
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                                );
                              }}
                              className="h-8 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Adicionar Faixa Condicional</span>
                            </button>
                          </div>
                        </div>

                        {/* Lista Dinâmica de Faixas */}
                        {modalComissaoAberta.comissaoHojeFaixas.length === 0 ? (
                          <div className="py-5 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400">
                            Nenhuma faixa condicional adicionada. Clique em{' '}
                            <strong className="text-slate-600">Adicionar Faixa Condicional</strong> acima.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {modalComissaoAberta.comissaoHojeFaixas.map((fx, idx) => (
                              <div
                                key={idx}
                                className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80 text-xs tabular-nums transition hover:border-blue-300"
                              >
                                <span className="font-extrabold text-slate-400 text-[11px] w-6 text-center shrink-0">
                                  #{idx + 1}
                                </span>
                                <select
                                  value={fx.operador || 'maior_igual'}
                                  onChange={(e) => {
                                    const op = e.target.value as 'maior_igual' | 'menor';
                                    const novas = [...modalComissaoAberta.comissaoHojeFaixas];
                                    novas[idx] = { ...novas[idx], operador: op };
                                    const formula = gerarFormulaExcelSe(
                                      novas,
                                      parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0,
                                      false
                                    );
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                                    );
                                  }}
                                  className="h-8 px-2.5 rounded-lg border border-slate-200 font-bold bg-white text-slate-800 text-xs focus:outline-hidden focus:border-blue-600 cursor-pointer shrink-0"
                                >
                                  <option value="maior_igual">Se passar de R$</option>
                                  <option value="menor">Se tiver abaixo de R$</option>
                                </select>
                                <div className="relative w-32 shrink-0">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-[11px]">
                                    R$
                                  </span>
                                  <input
                                    type="number"
                                    step="500"
                                    value={fx.faturamentoMin}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      const novas = [...modalComissaoAberta.comissaoHojeFaixas];
                                      novas[idx] = { ...novas[idx], faturamentoMin: val };
                                      const formula = gerarFormulaExcelSe(
                                        novas,
                                        parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0,
                                        false
                                      );
                                      setModalComissaoAberta((prev) =>
                                        prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                                      );
                                    }}
                                    className="w-full h-8 pl-7 pr-2.5 rounded-lg border border-slate-200 font-bold bg-white text-slate-900 focus:outline-hidden focus:border-blue-600"
                                    placeholder={fx.operador === 'menor' ? '6000' : '10000'}
                                  />
                                </div>
                                <span className="font-semibold text-slate-500 shrink-0">ganha</span>
                                <div className="relative w-32 shrink-0">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-[11px]">
                                    R$
                                  </span>
                                  <input
                                    type="number"
                                    step="50"
                                    value={fx.percentual}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      const novas = [...modalComissaoAberta.comissaoHojeFaixas];
                                      novas[idx] = { ...novas[idx], percentual: val };
                                      const formula = gerarFormulaExcelSe(
                                        novas,
                                        parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0,
                                        false
                                      );
                                      setModalComissaoAberta((prev) =>
                                        prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                                      );
                                    }}
                                    className="w-full h-8 pl-7 pr-2.5 rounded-lg border border-slate-200 font-extrabold bg-white text-blue-700 focus:outline-hidden focus:border-blue-600 text-right"
                                    placeholder={fx.operador === 'menor' ? '0' : '400'}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const novas = modalComissaoAberta.comissaoHojeFaixas.filter((_, i) => i !== idx);
                                    const formula = gerarFormulaExcelSe(
                                      novas,
                                      parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0,
                                      false
                                    );
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                                    );
                                  }}
                                  className="w-7 h-7 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center transition cursor-pointer ml-auto shrink-0"
                                  title="Excluir faixa"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Valor Base Padrão (R$) */}
                        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="font-bold text-slate-800 block text-xs">
                              Valor Base Padrão (R$)
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Pago caso o faturamento não atinja nenhuma faixa acima.
                            </span>
                          </div>
                          <div className="relative w-36">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">
                              R$
                            </span>
                            <input
                              type="number"
                              step="50"
                              value={modalComissaoAberta.comissaoHojePercentual}
                              onChange={(e) => {
                                const val = e.target.value;
                                const formula = gerarFormulaExcelSe(
                                  modalComissaoAberta.comissaoHojeFaixas,
                                  parseFloat(val) || 0,
                                  false
                                );
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, comissaoHojePercentual: val, comissaoHojeFormula: formula } : null
                                );
                              }}
                              placeholder="0"
                              className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 text-right tabular-nums focus:outline-hidden focus:border-blue-600 focus:bg-white transition"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ABA 4: BÔNUS DE META BATIDA (PADRÃO & FAIXAS CONDICIONAIS DIVIDIDAS) */}
                  {abaAtualModal === 'bonus' && (
                    <div className="space-y-3.5 animate-in fade-in duration-150">
                      {/* Banner compacto de aviso caso haja Desconto Toxicológico ativo */}
                      {(() => {
                        const precoTox = converterStringParaNumero(modalComissaoAberta.toxicologicoPrecoUnitario);
                        const qtdTox = parseInt(modalComissaoAberta.toxicologicoQuantidade, 10) || 0;
                        const totTox = Math.round((precoTox * qtdTox) * 100) / 100;
                        const isAtivo = modalComissaoAberta.descontoToxicologicoAtivo && totTox > 0;
                        const baseLiq = Math.max(0, Math.round((modalComissaoAberta.faturamentoAtual - totTox) * 100) / 100);

                        if (!isAtivo) return null;

                        return (
                          <div className="px-3.5 py-2.5 bg-amber-50/80 border border-amber-200/90 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                            <div className="flex items-center gap-2 min-w-0">
                              <FlaskConical className="w-4 h-4 text-amber-600 shrink-0" />
                              <span className="text-amber-900">
                                <strong>Desconto Toxicológico Ativo (Aba 2):</strong> -{formatMoney(totTox)} ({qtdTox} ex.) → Base Faixas:{' '}
                                <strong className="text-emerald-800">{formatMoney(baseLiq)}</strong>
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, abaAtiva: 'toxicologico' } : null
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-800 text-[11px] font-bold hover:bg-amber-100 transition cursor-pointer shrink-0"
                            >
                              Ajustar Toxicológico (Aba 2)
                            </button>
                          </div>
                        );
                      })()}

                      {/* Cabeçalho discreto da Aba 4 */}
                      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                            Bônus de Meta Batida (Meta Estabelecida & Faixas)
                          </h4>
                          <span
                            title="Duas modalidades independentes: 1) Bônus de Meta Padrão (% sobre a meta ou faturamento, sem desconto toxicológico); 2) Faixas Condicionais sobre a base líquida (pago mesmo sem bater a meta)."
                            className="w-4 h-4 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-bold inline-flex items-center justify-center cursor-help"
                          >
                            ?
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/80">
                          Duas Comissões Independentes
                        </span>
                      </div>

                      {/* SEÇÃO 1: BÔNUS DE META PADRÃO (2 Cards Lado a Lado) */}
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 px-0.5">
                          <span className="text-xs font-extrabold text-slate-800">
                            1. Bônus de Meta Padrão (% sobre a meta estabelecida ao bater a meta)
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {/* Card Verde: Se BATER a Meta (>= 100%) */}
                          <div
                            className={`rounded-2xl p-3.5 border space-y-2.5 transition tabular-nums ${modalComissaoAberta.metaBatida
                                ? 'bg-emerald-50/75 border-emerald-300 ring-1 ring-emerald-400/50'
                                : 'bg-emerald-50/45 border-emerald-200/80'
                              }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Se BATER a meta (&gt;= 100%)
                              </span>
                              {modalComissaoAberta.metaBatida && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                                  Ativa no Mês
                                </span>
                              )}
                            </div>

                            {/* Switch Pela Meta / Por Faturamento */}
                            <div className="flex items-center justify-between gap-2 bg-white/85 p-1.5 rounded-xl border border-emerald-200/60">
                              <span className="text-[11px] font-semibold text-slate-600 pl-1">Base:</span>
                              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaBaseCalculo: 'meta' } : null
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${(modalComissaoAberta.bonusMetaBaseCalculo || 'meta') === 'meta'
                                      ? 'bg-emerald-600 text-white shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                  Pela Meta
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaBaseCalculo: 'faturamento' } : null
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${modalComissaoAberta.bonusMetaBaseCalculo === 'faturamento'
                                      ? 'bg-emerald-600 text-white shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                  Por Faturamento
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-3 pt-0.5">
                              <div className="relative w-28 shrink-0">
                                <input
                                  type="number"
                                  step="0.1"
                                  value={modalComissaoAberta.bonusMetaPercentual}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const formula = gerarFormulaExcelSe(
                                      modalComissaoAberta.bonusMetaFaixas,
                                      parseFloat(val) || 0
                                    );
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaPercentual: val, bonusMetaFormula: formula } : null
                                    );
                                  }}
                                  className="w-full h-9 pl-3 pr-7 bg-white border border-emerald-300 rounded-xl text-sm font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-emerald-600"
                                  placeholder="1.0"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-emerald-600">
                                  %
                                </span>
                              </div>

                              <div className="text-right min-w-0">
                                <span className="block text-[10px] font-semibold text-emerald-800/80 truncate">
                                  {modalComissaoAberta.bonusMetaBaseCalculo === 'faturamento'
                                    ? `s/ Fat. ${formatMoney(modalComissaoAberta.faturamentoAtual)}`
                                    : `s/ Meta ${formatMoney(modalComissaoAberta.meta)}`}
                                </span>
                                <strong className="text-sm font-extrabold text-emerald-700">
                                  ={' '}
                                  {formatMoney(
                                    ((modalComissaoAberta.bonusMetaBaseCalculo === 'faturamento'
                                      ? modalComissaoAberta.faturamentoAtual
                                      : modalComissaoAberta.meta) *
                                      (parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0)) /
                                    100
                                  )}
                                </strong>
                              </div>
                            </div>
                          </div>

                          {/* Card Âmbar: Se NÃO BATER a Meta (< 100%) */}
                          <div
                            className={`rounded-2xl p-3.5 border space-y-2.5 transition tabular-nums ${!modalComissaoAberta.metaBatida
                                ? 'bg-amber-50/80 border-amber-300 ring-1 ring-amber-400/50'
                                : 'bg-amber-50/45 border-amber-200/80'
                              }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                                Se NÃO BATER a meta (&lt; 100%)
                              </span>
                              {!modalComissaoAberta.metaBatida && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                                  Ativa no Mês
                                </span>
                              )}
                            </div>

                            {/* Switch Pela Meta / Por Faturamento */}
                            <div className="flex items-center justify-between gap-2 bg-white/85 p-1.5 rounded-xl border border-amber-200/80">
                              <span className="text-[11px] font-semibold text-slate-600 pl-1">Base:</span>
                              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaBaseCalculoNaoBateu: 'meta' } : null
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${(modalComissaoAberta.bonusMetaBaseCalculoNaoBateu || 'meta') === 'meta'
                                      ? 'bg-amber-600 text-white shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                  Pela Meta
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaBaseCalculoNaoBateu: 'faturamento' } : null
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${modalComissaoAberta.bonusMetaBaseCalculoNaoBateu === 'faturamento'
                                      ? 'bg-amber-600 text-white shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                  Por Faturamento
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-3 pt-0.5">
                              <div className="relative w-28 shrink-0">
                                <input
                                  type="number"
                                  step="0.1"
                                  value={modalComissaoAberta.bonusMetaPercentualNaoBateuMeta}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaPercentualNaoBateuMeta: val } : null
                                    );
                                  }}
                                  className="w-full h-9 pl-3 pr-7 bg-white border border-amber-300 rounded-xl text-sm font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-amber-600"
                                  placeholder="0.0"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-amber-600">
                                  %
                                </span>
                              </div>

                              <div className="text-right min-w-0">
                                <span className="block text-[10px] font-semibold text-amber-900/80 truncate">
                                  {modalComissaoAberta.bonusMetaBaseCalculoNaoBateu === 'faturamento'
                                    ? `s/ Fat. ${formatMoney(modalComissaoAberta.faturamentoAtual)}`
                                    : `s/ Meta ${formatMoney(modalComissaoAberta.meta)}`}
                                </span>
                                <strong className="text-sm font-extrabold text-amber-900">
                                  ={' '}
                                  {formatMoney(
                                    ((modalComissaoAberta.bonusMetaBaseCalculoNaoBateu === 'faturamento'
                                      ? modalComissaoAberta.faturamentoAtual
                                      : modalComissaoAberta.meta) *
                                      (parseFloat(modalComissaoAberta.bonusMetaPercentualNaoBateuMeta) || 0)) /
                                    100
                                  )}
                                </strong>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* SEÇÃO 2: FAIXAS CONDICIONAIS DE BÔNUS DE META (Bloco Compacto) */}
                      <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <h5 className="text-xs font-extrabold text-slate-900">
                              2. Faixas Condicionais de Bônus de Meta (Escalonamento por Faturamento)
                            </h5>
                            <span
                              title="Percentual adicional sobre a base líquida (já descontando toxicológico, se ativo), pago mesmo sem bater 100% da meta."
                              className="w-4 h-4 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold inline-flex items-center justify-center cursor-help shrink-0"
                            >
                              ?
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {modalComissaoAberta.bonusMetaFaixas.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModalComissaoAberta((prev) =>
                                    prev
                                      ? {
                                        ...prev,
                                        bonusMetaFaixas: [],
                                        bonusMetaFormula: '',
                                      }
                                      : null
                                  );
                                }}
                                className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-[11px] font-bold transition cursor-pointer"
                              >
                                Limpar Faixas
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const faixas = modalComissaoAberta.bonusMetaFaixas;
                                const ult = faixas[faixas.length - 1];
                                const novoMin = ult ? Math.max(0, ult.faturamentoMin - 2000) : 10000;
                                const novoPct = ult ? Math.max(0.5, ult.percentual - 0.5) : 2.0;
                                const novas = [
                                  ...faixas,
                                  { faturamentoMin: novoMin, percentual: novoPct, operador: 'maior_igual' as const },
                                ];
                                const formula = gerarFormulaExcelSe(
                                  novas,
                                  parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0
                                );
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                                );
                              }}
                              className="h-7 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Adicionar Faixa Condicional</span>
                            </button>
                          </div>
                        </div>

                        {modalComissaoAberta.bonusMetaFaixas.length === 0 ? (
                          <p className="text-[11px] text-slate-400">
                            Nenhuma faixa condicional configurada. Aplica-se apenas o Bônus Padrão acima.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {modalComissaoAberta.bonusMetaFaixas.map((fx, idx) => (
                              <div
                                key={idx}
                                className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80 text-xs tabular-nums transition hover:border-emerald-300"
                              >
                                <span className="font-extrabold text-slate-400 text-[11px] w-6 text-center shrink-0">
                                  #{idx + 1}
                                </span>
                                <select
                                  value={fx.operador || 'maior_igual'}
                                  onChange={(e) => {
                                    const op = e.target.value as 'maior_igual' | 'menor';
                                    const novas = [...modalComissaoAberta.bonusMetaFaixas];
                                    novas[idx] = { ...novas[idx], operador: op };
                                    const formula = gerarFormulaExcelSe(
                                      novas,
                                      parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0
                                    );
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                                    );
                                  }}
                                  className="h-8 px-2.5 rounded-lg border border-slate-200 font-bold bg-white text-slate-800 text-xs focus:outline-hidden focus:border-emerald-600 cursor-pointer shrink-0"
                                >
                                  <option value="maior_igual">Se passar de R$</option>
                                  <option value="menor">Se tiver abaixo de R$</option>
                                </select>
                                <div className="relative w-32 shrink-0">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-[11px]">
                                    R$
                                  </span>
                                  <input
                                    type="number"
                                    step="500"
                                    value={fx.faturamentoMin}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      const novas = [...modalComissaoAberta.bonusMetaFaixas];
                                      novas[idx] = { ...novas[idx], faturamentoMin: val };
                                      const formula = gerarFormulaExcelSe(
                                        novas,
                                        parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0
                                      );
                                      setModalComissaoAberta((prev) =>
                                        prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                                      );
                                    }}
                                    className="w-full h-8 pl-7 pr-2.5 rounded-lg border border-slate-200 font-bold bg-white text-slate-900 focus:outline-hidden focus:border-emerald-600"
                                    placeholder={fx.operador === 'menor' ? '8000' : '10000'}
                                  />
                                </div>
                                <span className="font-semibold text-slate-500 shrink-0">bônus é</span>
                                <div className="relative w-24 shrink-0">
                                  <input
                                    type="number"
                                    step="0.1"
                                    value={fx.percentual}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      const novas = [...modalComissaoAberta.bonusMetaFaixas];
                                      novas[idx] = { ...novas[idx], percentual: val };
                                      const formula = gerarFormulaExcelSe(
                                        novas,
                                        parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0
                                      );
                                      setModalComissaoAberta((prev) =>
                                        prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                                      );
                                    }}
                                    className="w-full h-8 pl-2.5 pr-6 rounded-lg border border-slate-200 font-extrabold bg-white text-emerald-700 focus:outline-hidden focus:border-emerald-600 text-right text-xs"
                                    placeholder="2"
                                  />
                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-[11px]">
                                    %
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const novas = modalComissaoAberta.bonusMetaFaixas.filter((_, i) => i !== idx);
                                    const formula = gerarFormulaExcelSe(
                                      novas,
                                      parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0
                                    );
                                    setModalComissaoAberta((prev) =>
                                      prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                                    );
                                  }}
                                  className="w-7 h-7 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center transition cursor-pointer ml-auto shrink-0"
                                  title="Excluir faixa"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* SEÇÃO 3: BÔNUS CAMPANHA (2 Inputs Lado a Lado) */}
                      <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs space-y-2.5">
                        <div className="flex items-center gap-1.5">
                          <h5 className="text-xs font-extrabold text-slate-900">3. Bônus Campanha</h5>
                          <span
                            title="Prêmio pontual concedido quando o faturamento atingir o valor mínimo estipulado."
                            className="w-4 h-4 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold inline-flex items-center justify-center cursor-help"
                          >
                            ?
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                              Outros Bônus / Campanha (R$)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                R$
                              </span>
                              <input
                                type="number"
                                step="50"
                                value={modalComissaoAberta.bonusFaturamentoValor}
                                onChange={(e) =>
                                  setModalComissaoAberta((prev) =>
                                    prev ? { ...prev, bonusFaturamentoValor: e.target.value } : null
                                  )
                                }
                                className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-blue-600 focus:bg-white transition"
                                placeholder="0"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 mb-1">
                              Threshold / Faturamento Mínimo (R$)
                            </label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                R$
                              </span>
                              <input
                                type="number"
                                step="500"
                                value={modalComissaoAberta.bonusFaturamentoThreshold}
                                onChange={(e) =>
                                  setModalComissaoAberta((prev) =>
                                    prev ? { ...prev, bonusFaturamentoThreshold: e.target.value } : null
                                  )
                                }
                                className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-blue-600 focus:bg-white transition"
                                placeholder="0"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ABA 5: COMISSÕES ESPECIAIS CORPORATIVAS (PLANOS DE SAÚDE, PREFEITURAS, ONGS, HOSPITAIS) */}
                  {abaAtualModal === 'especiais' && (
                    <div className="space-y-3.5 animate-in fade-in duration-150">
                      {/* Barra Superior Enxuta com Resumo + Prefeitura + CTA */}
                      {(() => {
                        const totalBaseEspeciais = (modalComissaoAberta.comissoesEspeciais || []).reduce(
                          (acc, esp) =>
                            acc + normalizarBaseEspecial(esp.base, modalComissaoAberta.faturamentoAtual),
                          0
                        );
                        const totalComissaoEspeciais = (modalComissaoAberta.comissoesEspeciais || []).reduce(
                          (acc, esp) => {
                            const b = normalizarBaseEspecial(esp.base, modalComissaoAberta.faturamentoAtual);
                            const p = converterStringParaNumero(esp.percentual);
                            return acc + (p > 0 && b > 0 ? (b * p) / 100 : 0);
                          },
                          0
                        );
                        const resumoPrefModal = calcularPagamentosPrefeiturasPorUnidadeMes(
                          modalComissaoAberta.unidadeNome,
                          anoSelecionado,
                          mesSelecionado,
                          faturamentosPrefeituras,
                          vinculosPrefeituras
                        );
                        const temPrefeiturasVinculadas =
                          Array.isArray(resumoPrefModal?.prefeiturasVinculadas) &&
                          resumoPrefModal.prefeiturasVinculadas.length > 0;
                        const temPagamentos = (resumoPrefModal?.totalPago || 0) > 0;

                        const resumoPlanosModal = calcularPagamentosPlanosSaudePorUnidadeMes(
                          modalComissaoAberta.unidadeNome,
                          anoSelecionado,
                          mesSelecionado,
                          faturamentosPlanosSaude,
                          vinculosPlanosSaude
                        );
                        const temPlanosVinculados =
                          Array.isArray(resumoPlanosModal?.planosVinculados) &&
                          resumoPlanosModal.planosVinculados.length > 0;
                        const temPagamentosPlanos = (resumoPlanosModal?.totalPago || 0) > 0;

                        const resumoOngsModal = calcularPagamentosOngsPorUnidadeMes(
                          modalComissaoAberta.unidadeNome,
                          anoSelecionado,
                          mesSelecionado,
                          faturamentosOngs,
                          vinculosOngs
                        );
                        const temOngsVinculadas =
                          Array.isArray(resumoOngsModal?.ongsVinculadas) &&
                          resumoOngsModal.ongsVinculadas.length > 0;
                        const temPagamentosOngs = (resumoOngsModal?.totalPago || 0) > 0;

                        return (
                          <>
                            <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h4 className="text-sm font-extrabold text-slate-900">
                                    Comissões Especiais Corporativas
                                  </h4>
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                    {modalComissaoAberta.comissoesEspeciais.length}{' '}
                                    {modalComissaoAberta.comissoesEspeciais.length === 1 ? 'contrato' : 'contratos'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-slate-600">
                                  <span>
                                    Total em bases corporativas:{' '}
                                    <strong className="text-slate-900 font-extrabold">
                                      {formatMoney(totalBaseEspeciais)}
                                    </strong>
                                  </span>
                                  <span className="text-slate-300">•</span>
                                  <span>
                                    Previsão Comissões Especiais:{' '}
                                    <strong className="text-emerald-700 font-extrabold">
                                      {formatMoney(totalComissaoEspeciais)}
                                    </strong>
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  const novoId = `esp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
                                  const novoItem: ItemComissaoEspecialForm = {
                                    id: novoId,
                                    categoria: 'plano_saude',
                                    nome: planosSaudeCadastrados[0] || '',
                                    percentual: '5.0',
                                    base: '0,00',
                                  };
                                  setModalComissaoAberta((prev) =>
                                    prev
                                      ? {
                                        ...prev,
                                        comissoesEspeciais: [...(prev.comissoesEspeciais || []), novoItem],
                                      }
                                      : null
                                  );
                                }}
                                className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Adicionar Comissão</span>
                              </button>
                            </div>

                            {/* Banner de Pagamentos Recebidos de Prefeituras Vinculadas no Mês */}
                            {temPagamentos ? (
                              <div className="bg-white rounded-2xl p-3.5 border border-purple-200/90 shadow-xs space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2.5">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 border border-purple-100 flex items-center justify-center shrink-0">
                                      <Landmark className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-extrabold text-slate-900 text-xs">
                                          Pagamentos de Prefeituras Vinculadas ({mesesNomes[mesSelecionado - 1] || mesSelecionado}/{anoSelecionado})
                                        </span>
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                                          Total Pago: {formatMoney(resumoPrefModal.totalPago)}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500 mt-0.5">
                                        Alimentam automaticamente a base da Comissão Prefeitura (%).
                                      </p>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModalComissaoAberta((prev) => {
                                        if (!prev) return null;
                                        const listaAtual = [...(prev.comissoesEspeciais || [])];
                                        const idxPref = listaAtual.findIndex((e) => e.categoria === 'prefeitura');
                                        const baseStr = formatMoney(resumoPrefModal.totalPago).replace('R$', '').trim();
                                        const nomePref =
                                          resumoPrefModal.prefeiturasDetalhadas.map((p) => p.prefeitura).join(', ') ||
                                          'Prefeitura';
                                        if (idxPref >= 0) {
                                          listaAtual[idxPref] = {
                                            ...listaAtual[idxPref],
                                            base: baseStr,
                                            nome: listaAtual[idxPref].nome || nomePref,
                                          };
                                        } else {
                                          listaAtual.push({
                                            id: 'esp_prefeitura',
                                            categoria: 'prefeitura',
                                            nome: nomePref,
                                            percentual: prev.comissaoPrefeituraPercentual || '5.0',
                                            base: baseStr,
                                          });
                                        }
                                        return {
                                          ...prev,
                                          comissoesEspeciais: listaAtual,
                                          comissaoPrefeituraBase: baseStr,
                                        };
                                      });
                                    }}
                                    className="h-8 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold flex items-center gap-1.5 transition shrink-0 cursor-pointer shadow-2xs"
                                    title="Sincronizar a base de prefeitura com o total de pagamentos recebidos no mês"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Sincronizar Base Prefeitura</span>
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                                  {resumoPrefModal.prefeiturasDetalhadas.map((p, pIdx) => (
                                    <div
                                      key={pIdx}
                                      className="px-3 py-2 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between text-xs tabular-nums"
                                    >
                                      <div className="truncate mr-2">
                                        <p className="font-bold text-slate-900 truncate" title={p.prefeitura}>
                                          {p.prefeitura}
                                        </p>
                                        <p className="text-[10px] text-slate-500">
                                          PGTO: {p.dataPagamento ? p.dataPagamento.split('T')[0].split('-').reverse().join('/') : '-'}{' '}
                                          {p.numeroNotaFiscal ? `• NF ${p.numeroNotaFiscal}` : ''}
                                        </p>
                                      </div>
                                      <span className="font-extrabold text-emerald-700 shrink-0">
                                        {formatMoney(p.valorPago)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : temPrefeiturasVinculadas ? (
                              <div className="px-3.5 py-2 bg-purple-50/70 border border-purple-200/80 rounded-xl flex items-center gap-2 text-[11px] text-purple-900">
                                <Landmark className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                <span>
                                  Prefeitura vinculada: <strong>{resumoPrefModal.prefeiturasVinculadas.join(', ')}</strong>. Nenhum pagamento registrado com data no mês de {mesesNomes[mesSelecionado - 1] || mesSelecionado}/{anoSelecionado}.
                                </span>
                              </div>
                            ) : null}

                            {/* Banner de Pagamentos Recebidos de Planos de Saúde Vinculados no Mês */}
                            {temPagamentosPlanos ? (
                              <div className="bg-white rounded-2xl p-3.5 border border-blue-200/90 shadow-xs space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2.5">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
                                      <Landmark className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-extrabold text-slate-900 text-xs">
                                          Pagamentos de Planos de Saúde Vinculados ({mesesNomes[mesSelecionado - 1] || mesSelecionado}/{anoSelecionado})
                                        </span>
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                                          Total Pago: {formatMoney(resumoPlanosModal.totalPago)}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500 mt-0.5">
                                        Alimentam automaticamente a base da Comissão Plano de Saúde (%).
                                      </p>
                                    </div>
                                  </div>

                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                                  {resumoPlanosModal.planosDetalhados.map((p, pIdx) => {
                                    const modoAtual = modoPagamentosPlanos[pIdx] || 'juntar';
                                    return (
                                      <div
                                        key={pIdx}
                                        className={`px-3 py-2.5 rounded-xl border flex flex-col justify-between gap-2 text-xs tabular-nums transition ${modoAtual === 'separado'
                                            ? 'bg-violet-50/40 border-violet-200/90'
                                            : 'bg-slate-50/80 border-slate-200/80'
                                          }`}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <p className="font-bold text-slate-900 truncate" title={p.planoSaude}>
                                            {p.planoSaude}
                                          </p>
                                          <span className="font-extrabold text-emerald-700 shrink-0">
                                            {formatMoney(p.valorPago)}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                          <p className="text-[10px] text-slate-500 truncate">
                                            PGTO: {p.dataPagamento ? p.dataPagamento.split('T')[0].split('-').reverse().join('/') : '-'}{' '}
                                            {p.numeroNotaFiscal ? `• NF ${p.numeroNotaFiscal}` : ''}
                                          </p>
                                          <select
                                            value={modoAtual}
                                            onChange={(e) => {
                                              const novoModo = e.target.value as 'juntar' | 'separado';
                                              const novosModos = { ...modoPagamentosPlanos, [pIdx]: novoModo };
                                              setModoPagamentosPlanos(novosModos);

                                              setModalComissaoAberta((prev) => {
                                                if (!prev) return null;
                                                let totalJunto = 0;
                                                const nomesJuntos = new Set<string>();
                                                const separadosPorPlano = new Map<string, number>();

                                                resumoPlanosModal.planosDetalhados.forEach((item, idx) => {
                                                  const m = novosModos[idx] || 'juntar';
                                                  const nome = (item.planoSaude || 'Plano de Saúde').trim();
                                                  if (m === 'juntar') {
                                                    totalJunto += item.valorPago || 0;
                                                    if (nome) nomesJuntos.add(nome);
                                                  } else {
                                                    separadosPorPlano.set(nome, (separadosPorPlano.get(nome) || 0) + (item.valorPago || 0));
                                                  }
                                                });

                                                // Preserva comissões que não são de plano_saude ou que foram criadas manualmente sem vínculo
                                                const outrasComissoes = (prev.comissoesEspeciais || []).filter(
                                                  (c) => c.categoria !== 'plano_saude'
                                                );
                                                const existentesPlano = (prev.comissoesEspeciais || []).filter(
                                                  (c) => c.categoria === 'plano_saude'
                                                );

                                                const novasComissoesPlano: typeof existentesPlano = [];

                                                if (totalJunto > 0) {
                                                  const existenteJunto = existentesPlano.find((c) => c.id === 'esp_plano_saude');
                                                  novasComissoesPlano.push({
                                                    id: 'esp_plano_saude',
                                                    categoria: 'plano_saude',
                                                    nome: Array.from(nomesJuntos).join(', ') || 'Plano de Saúde',
                                                    percentual: existenteJunto?.percentual || '5.0',
                                                    base: formatMoney(totalJunto).replace('R$', '').trim(),
                                                  });
                                                }

                                                separadosPorPlano.forEach((totalPlano, nomePlano) => {
                                                  const existenteSep = existentesPlano.find(
                                                    (c) =>
                                                      c.id !== 'esp_plano_saude' &&
                                                      (c.nome || '').trim().toLowerCase() === nomePlano.toLowerCase()
                                                  );
                                                  novasComissoesPlano.push({
                                                    id: existenteSep?.id || `esp_plano_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                                                    categoria: 'plano_saude',
                                                    nome: nomePlano,
                                                    percentual: existenteSep?.percentual || '5.0',
                                                    base: formatMoney(totalPlano).replace('R$', '').trim(),
                                                  });
                                                });

                                                return {
                                                  ...prev,
                                                  comissoesEspeciais: [...outrasComissoes, ...novasComissoesPlano],
                                                };
                                              });
                                            }}
                                            className={`h-6 px-2 rounded-full border text-[10px] font-bold focus:outline-none focus:ring-2 cursor-pointer transition shrink-0 ${modoAtual === 'separado'
                                                ? 'border-violet-300 bg-violet-100/80 text-violet-800 focus:ring-violet-500/30'
                                                : 'border-blue-200 bg-blue-50 text-blue-700 focus:ring-blue-500/30'
                                              }`}
                                            title="Escolha se este pagamento será juntado ou terá comissão separada"
                                          >
                                            <option value="juntar">Juntar</option>
                                            <option value="separado">Separado</option>
                                          </select>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : temPlanosVinculados ? (
                              <div className="px-3.5 py-2 bg-blue-50/70 border border-blue-200/80 rounded-xl flex items-center gap-2 text-[11px] text-blue-900">
                                <Landmark className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span>
                                  Plano de saúde vinculado: <strong>{resumoPlanosModal.planosVinculados.join(', ')}</strong>. Nenhum pagamento registrado com data no mês de {mesesNomes[mesSelecionado - 1] || mesSelecionado}/{anoSelecionado}.
                                </span>
                              </div>
                            ) : null}

                            {/* Banner de Pagamentos Recebidos de ONGs e Hospitais Parceiros Vinculados no Mês */}
                            {temPagamentosOngs ? (
                              <div className="bg-white rounded-2xl p-3.5 border border-amber-200/90 shadow-xs space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2.5">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0">
                                      <Landmark className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-extrabold text-slate-900 text-xs">
                                          Pagamentos de ONGs e Hospitais Parceiros Vinculados ({mesesNomes[mesSelecionado - 1] || mesSelecionado}/{anoSelecionado})
                                        </span>
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                                          Total Pago: {formatMoney(resumoOngsModal.totalPago)}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500 mt-0.5">
                                        Alimentam automaticamente a base da Comissão ONG / Hospital Parceiro (%).
                                      </p>
                                    </div>
                                  </div>

                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                                  {resumoOngsModal.ongsDetalhadas.map((o, oIdx) => {
                                    const modoAtual = modoPagamentosOngs[oIdx] || 'juntar';
                                    return (
                                      <div
                                        key={oIdx}
                                        className={`px-3 py-2.5 rounded-xl border flex flex-col justify-between gap-2 text-xs tabular-nums transition ${modoAtual === 'separado'
                                            ? 'bg-violet-50/40 border-violet-200/90'
                                            : 'bg-slate-50/80 border-slate-200/80'
                                          }`}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <p className="font-bold text-slate-900 truncate" title={o.ong}>
                                            {o.ong}
                                          </p>
                                          <span className="font-extrabold text-emerald-700 shrink-0">
                                            {formatMoney(o.valorPago)}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                          <p className="text-[10px] text-slate-500 truncate">
                                            PGTO: {o.dataPagamento ? o.dataPagamento.split('T')[0].split('-').reverse().join('/') : '-'}{' '}
                                            {o.numeroNotaFiscal ? `• NF ${o.numeroNotaFiscal}` : ''}
                                          </p>
                                          <select
                                            value={modoAtual}
                                            onChange={(e) => {
                                              const novoModo = e.target.value as 'juntar' | 'separado';
                                              const novosModos = { ...modoPagamentosOngs, [oIdx]: novoModo };
                                              setModoPagamentosOngs(novosModos);

                                              setModalComissaoAberta((prev) => {
                                                if (!prev) return null;
                                                let totalJunto = 0;
                                                const nomesJuntos = new Set<string>();
                                                const separadosPorOng = new Map<string, number>();

                                                resumoOngsModal.ongsDetalhadas.forEach((item, idx) => {
                                                  const m = novosModos[idx] || 'juntar';
                                                  const nome = (item.ong || 'ONG / Hospital Parceiro').trim();
                                                  if (m === 'juntar') {
                                                    totalJunto += item.valorPago || 0;
                                                    if (nome) nomesJuntos.add(nome);
                                                  } else {
                                                    separadosPorOng.set(nome, (separadosPorOng.get(nome) || 0) + (item.valorPago || 0));
                                                  }
                                                });

                                                const outrasComissoes = (prev.comissoesEspeciais || []).filter(
                                                  (c) => c.categoria !== 'ong' && c.categoria !== 'hospital'
                                                );
                                                const existentesOng = (prev.comissoesEspeciais || []).filter(
                                                  (c) => c.categoria === 'ong' || c.categoria === 'hospital'
                                                );

                                                const novasComissoesOng: typeof existentesOng = [];

                                                if (totalJunto > 0) {
                                                  const nomeJunto = Array.from(nomesJuntos).join(', ') || 'ONG / Hospital Parceiro';
                                                  const existenteJunto = existentesOng.find((c) => c.id === 'esp_ong_hospital');
                                                  novasComissoesOng.push({
                                                    id: 'esp_ong_hospital',
                                                    categoria: nomeJunto.toLowerCase().includes('hospital') ? 'hospital' : 'ong',
                                                    nome: nomeJunto,
                                                    percentual: existenteJunto?.percentual || '5.0',
                                                    base: formatMoney(totalJunto).replace('R$', '').trim(),
                                                  });
                                                }

                                                separadosPorOng.forEach((totalOng, nomeOng) => {
                                                  const existenteSep = existentesOng.find(
                                                    (c) =>
                                                      c.id !== 'esp_ong_hospital' &&
                                                      (c.nome || '').trim().toLowerCase() === nomeOng.toLowerCase()
                                                  );
                                                  novasComissoesOng.push({
                                                    id: existenteSep?.id || `esp_ong_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                                                    categoria: nomeOng.toLowerCase().includes('hospital') ? 'hospital' : 'ong',
                                                    nome: nomeOng,
                                                    percentual: existenteSep?.percentual || '5.0',
                                                    base: formatMoney(totalOng).replace('R$', '').trim(),
                                                  });
                                                });

                                                return {
                                                  ...prev,
                                                  comissoesEspeciais: [...outrasComissoes, ...novasComissoesOng],
                                                };
                                              });
                                            }}
                                            className={`h-6 px-2 rounded-full border text-[10px] font-bold focus:outline-none focus:ring-2 cursor-pointer transition shrink-0 ${modoAtual === 'separado'
                                                ? 'border-violet-300 bg-violet-100/80 text-violet-800 focus:ring-violet-500/30'
                                                : 'border-amber-200 bg-amber-50 text-amber-800 focus:ring-amber-500/30'
                                              }`}
                                            title="Escolha se este pagamento será juntado ou terá comissão separada"
                                          >
                                            <option value="juntar">Juntar</option>
                                            <option value="separado">Separado</option>
                                          </select>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : temOngsVinculadas ? (
                              <div className="px-3.5 py-2 bg-amber-50/70 border border-amber-200/80 rounded-xl flex items-center gap-2 text-[11px] text-amber-900">
                                <Landmark className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>
                                  ONG / Hospital vinculado: <strong>{resumoOngsModal.ongsVinculadas.join(', ')}</strong>. Nenhum pagamento registrado com data no mês de {mesesNomes[mesSelecionado - 1] || mesSelecionado}/{anoSelecionado}.
                                </span>
                              </div>
                            ) : null}
                          </>
                        );
                      })()}

                      {/* Lista Dinâmica de Comissões Especiais em Cards Compactos */}
                      {modalComissaoAberta.comissoesEspeciais.length === 0 ? (
                        <div className="bg-white rounded-2xl p-6 text-center border border-dashed border-slate-200 space-y-2">
                          <p className="text-xs font-semibold text-slate-500">
                            Nenhuma comissão especial corporativa configurada para esta unidade.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const novoId = `esp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
                              setModalComissaoAberta((prev) =>
                                prev
                                  ? {
                                    ...prev,
                                    comissoesEspeciais: [
                                      {
                                        id: novoId,
                                        categoria: 'plano_saude',
                                        nome: planosSaudeCadastrados[0] || '',
                                        percentual: '5.0',
                                        base: '0,00',
                                      },
                                    ],
                                  }
                                  : null
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs transition border border-blue-200 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar Primeira Comissão Especial</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {modalComissaoAberta.comissoesEspeciais.map((itemEsp, idx) => {
                              const baseNum = normalizarBaseEspecial(
                                itemEsp.base,
                                modalComissaoAberta.faturamentoAtual
                              );
                              const pctNum = converterStringParaNumero(itemEsp.percentual);
                              const valorCalc =
                                pctNum > 0 && baseNum > 0
                                  ? Math.round(((baseNum * pctNum) / 100) * 100) / 100
                                  : 0;

                              const badgeCores: Record<CategoriaComissaoEspecial, string> = {
                                plano_saude: 'bg-blue-50 text-blue-700 border-blue-200',
                                prefeitura: 'bg-purple-50 text-purple-700 border-purple-200',
                                ong: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                                hospital: 'bg-cyan-50 text-cyan-700 border-cyan-200',
                                medico: 'bg-amber-50 text-amber-800 border-amber-200',
                                outro: 'bg-slate-100 text-slate-700 border-slate-200',
                              };

                              const isPlanoSaude = itemEsp.categoria === 'plano_saude';
                              const planoCorrespondente = isPlanoSaude
                                ? planosSaudeCadastrados.find(
                                  (p) => p.trim().toLowerCase() === (itemEsp.nome || '').trim().toLowerCase()
                                )
                                : undefined;
                              const valorSelectPlano = planoCorrespondente ?? (itemEsp.nome || '');

                              return (
                                <div
                                  key={itemEsp.id}
                                  className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs space-y-2.5 tabular-nums transition hover:border-blue-300"
                                >
                                  {/* Cabeçalho compacto do Card */}
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-[11px] font-extrabold text-slate-400 shrink-0">
                                        #{idx + 1}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${badgeCores[itemEsp.categoria] || badgeCores.outro
                                          }`}
                                      >
                                        {CATEGORIAS_COMISSAO_ESPECIAL.find((c) => c.id === itemEsp.categoria)?.rotulo ||
                                          'Comissão Especial'}
                                      </span>
                                      <span className="font-extrabold text-slate-900 text-xs truncate">
                                        {itemEsp.nome || 'Novo Contrato'}
                                      </span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setModalComissaoAberta((prev) =>
                                          prev
                                            ? {
                                              ...prev,
                                              comissoesEspeciais: prev.comissoesEspeciais.filter(
                                                (it) => it.id !== itemEsp.id
                                              ),
                                            }
                                            : null
                                        );
                                      }}
                                      className="w-7 h-7 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center transition cursor-pointer shrink-0"
                                      title="Remover esta comissão especial"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {/* Campos: Tipo de Parceiro e Nome / Convênio */}
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                                        Tipo de Parceiro
                                      </label>
                                      <select
                                        value={itemEsp.categoria}
                                        onChange={(e) => {
                                          const novaCat = e.target.value as CategoriaComissaoEspecial;
                                          let novoNome = itemEsp.nome;
                                          const nomeAtualEhPlanoCadastrado = planosSaudeCadastrados.some(
                                            (p) => p.trim().toLowerCase() === (itemEsp.nome || '').trim().toLowerCase()
                                          );
                                          if (novaCat === 'plano_saude' && !nomeAtualEhPlanoCadastrado) {
                                            novoNome = planosSaudeCadastrados[0] || '';
                                          } else if (novaCat === 'prefeitura' && (!itemEsp.nome || nomeAtualEhPlanoCadastrado)) {
                                            novoNome = 'Prefeitura';
                                          } else if (novaCat === 'ong' && (!itemEsp.nome || nomeAtualEhPlanoCadastrado)) {
                                            novoNome = 'ONG Parceira';
                                          } else if (novaCat === 'hospital' && (!itemEsp.nome || nomeAtualEhPlanoCadastrado)) {
                                            novoNome = 'Hospital Parceiro';
                                          } else if (novaCat === 'medico' && (!itemEsp.nome || nomeAtualEhPlanoCadastrado)) {
                                            novoNome = 'Médico Parceiro';
                                          }

                                          setModalComissaoAberta((prev) => {
                                            if (!prev) return null;
                                            const novas = prev.comissoesEspeciais.map((it) =>
                                              it.id === itemEsp.id ? { ...it, categoria: novaCat, nome: novoNome } : it
                                            );
                                            return { ...prev, comissoesEspeciais: novas };
                                          });
                                        }}
                                        className="w-full h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:outline-hidden focus:border-blue-600 focus:bg-white cursor-pointer"
                                      >
                                        {CATEGORIAS_COMISSAO_ESPECIAL.map((cat) => (
                                          <option key={cat.id} value={cat.id}>
                                            {cat.rotulo}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                                        {itemEsp.categoria === 'plano_saude'
                                          ? `Plano de Saúde (${planosSaudeCadastrados.length} ${planosSaudeCadastrados.length === 1 ? 'opção' : 'opções'})`
                                          : itemEsp.categoria === 'prefeitura'
                                            ? 'Nome da Prefeitura'
                                            : itemEsp.categoria === 'ong'
                                              ? 'Nome da ONG'
                                              : itemEsp.categoria === 'hospital'
                                                ? 'Nome do Hospital Parceiro'
                                                : itemEsp.categoria === 'medico'
                                                  ? 'Médico Parceiro'
                                                  : 'Nome do Convênio / Contrato'}
                                      </label>

                                      {isPlanoSaude ? (
                                        <select
                                          value={valorSelectPlano}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setModalComissaoAberta((prev) => {
                                              if (!prev) return null;
                                              const novas = prev.comissoesEspeciais.map((it) =>
                                                it.id === itemEsp.id ? { ...it, nome: val } : it
                                              );
                                              return { ...prev, comissoesEspeciais: novas };
                                            });
                                          }}
                                          className="w-full h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-extrabold text-slate-900 focus:outline-hidden focus:border-blue-600 focus:bg-white cursor-pointer"
                                        >
                                          {!valorSelectPlano && (
                                            <option value="">Selecione o plano de saúde</option>
                                          )}
                                          {!planoCorrespondente && Boolean(itemEsp.nome?.trim()) && (
                                            <option value={itemEsp.nome}>
                                              {itemEsp.nome} (fora da lista atual)
                                            </option>
                                          )}
                                          {planosSaudeCadastrados.map((plano) => (
                                            <option key={plano} value={plano}>
                                              {plano}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          type="text"
                                          value={itemEsp.nome}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setModalComissaoAberta((prev) => {
                                              if (!prev) return null;
                                              const novas = prev.comissoesEspeciais.map((it) =>
                                                it.id === itemEsp.id ? { ...it, nome: val } : it
                                              );
                                              return { ...prev, comissoesEspeciais: novas };
                                            });
                                          }}
                                          className="w-full h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-extrabold text-slate-900 focus:outline-hidden focus:border-blue-600 focus:bg-white"
                                          placeholder={
                                            itemEsp.categoria === 'prefeitura'
                                              ? 'Ex: Prefeitura Municipal de Patos'
                                              : itemEsp.categoria === 'ong'
                                                ? 'Ex: ONG Amigos da Saúde'
                                                : itemEsp.categoria === 'hospital'
                                                  ? 'Ex: Hospital São Francisco'
                                                  : itemEsp.categoria === 'medico'
                                                    ? 'Ex: Dr. Marcelo / Cardiologia'
                                                    : 'Nome da parceria'
                                          }
                                        />
                                      )}
                                    </div>
                                  </div>

                                  {/* Campos: % de Comissão e Base em R$ */}
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                                        Comissão (%)
                                      </label>
                                      <div className="relative">
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          value={itemEsp.percentual}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setModalComissaoAberta((prev) => {
                                              if (!prev) return null;
                                              const novas = prev.comissoesEspeciais.map((it) =>
                                                it.id === itemEsp.id ? { ...it, percentual: val } : it
                                              );
                                              return { ...prev, comissoesEspeciais: novas };
                                            });
                                          }}
                                          className="w-full h-8 pl-2.5 pr-6 bg-slate-50 border border-slate-200 rounded-lg text-xs font-extrabold text-slate-900 focus:outline-hidden focus:border-blue-600 focus:bg-white"
                                          placeholder="5.0"
                                        />
                                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                                          %
                                        </span>
                                      </div>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                                        Base Faturamento (R$)
                                      </label>
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        value={garantirMascaraMoeda(itemEsp.base)}
                                        onChange={(e) => {
                                          const val = formatCurrencyMask(e.target.value);
                                          setModalComissaoAberta((prev) => {
                                            if (!prev) return null;
                                            const novas = prev.comissoesEspeciais.map((it) =>
                                              it.id === itemEsp.id ? { ...it, base: val } : it
                                            );
                                            return { ...prev, comissoesEspeciais: novas };
                                          });
                                        }}
                                        className="w-full h-8 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-extrabold text-slate-900 focus:outline-hidden focus:border-blue-600 focus:bg-white"
                                        placeholder="0,00"
                                      />
                                    </div>
                                  </div>

                                  {/* Rodapé compacto do card */}
                                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                                    <span className="text-slate-400 font-medium">
                                      Base: <strong className="text-slate-700 font-bold">{formatMoney(baseNum)}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-extrabold">
                                      Apurado ({pctNum}%): {formatMoney(valorCalc)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Botão discreto para adicionar outra comissão especial */}
                          <button
                            type="button"
                            onClick={() => {
                              const novoId = `esp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
                              setModalComissaoAberta((prev) => {
                                if (!prev) return null;
                                const usados = new Set(
                                  (prev.comissoesEspeciais || [])
                                    .filter((e) => e.categoria === 'plano_saude')
                                    .map((e) => (e.nome || '').trim().toLowerCase())
                                );
                                const proximoPlano =
                                  planosSaudeCadastrados.find((p) => !usados.has(p.trim().toLowerCase())) ||
                                  planosSaudeCadastrados[0] ||
                                  '';
                                const novoItem: ItemComissaoEspecialForm = {
                                  id: novoId,
                                  categoria: 'plano_saude',
                                  nome: proximoPlano,
                                  percentual: '5.0',
                                  base: '0,00',
                                };
                                return {
                                  ...prev,
                                  comissoesEspeciais: [...(prev.comissoesEspeciais || []), novoItem],
                                };
                              });
                            }}
                            className="w-full py-2.5 px-3 rounded-xl border border-dashed border-blue-300 hover:border-blue-500 text-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 bg-white hover:bg-blue-50/50 transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar Mais Uma Comissão Especial (Plano / Prefeitura / ONG / Hospital)</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ABA 6: SUPERVISOR DE VENDAS (EXCLUSIVO DA MATRIZ — FILIAIS EXCETO MATRIZ) */}
                  {ehMatrizModal && abaAtualModal === 'supervisor' && (
                    <div className="space-y-3.5 animate-in fade-in duration-150">
                      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-4">
                        {/* Cabeçalho Integrado com Switch */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
                              <Users className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm font-extrabold text-slate-900">
                                  Comissão de Supervisor de Vendas
                                </h4>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/80">
                                  Todas as Filiais (Menos Matriz)
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Rateio percentual sobre o faturamento das filiais com meta configurada no mês selecionado.
                              </p>
                            </div>
                          </div>

                          <label className="inline-flex items-center gap-2 cursor-pointer select-none shrink-0 self-start sm:self-center">
                            <span
                              className={`text-[11px] font-bold ${modalComissaoAberta.supervisorVendasAtivo ? 'text-indigo-700' : 'text-slate-400'
                                }`}
                            >
                              {modalComissaoAberta.supervisorVendasAtivo ? 'Ativa' : 'Inativa'}
                            </span>
                            <input
                              type="checkbox"
                              aria-label="Ativar Regra de Supervisor de Vendas"
                              checked={modalComissaoAberta.supervisorVendasAtivo}
                              onChange={(e) => {
                                const ativo = e.target.checked;
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, supervisorVendasAtivo: ativo } : null
                                );
                              }}
                              className="sr-only peer"
                            />
                            <div className="w-10 h-5 bg-slate-200 peer-checked:bg-indigo-600 rounded-full relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:shadow-2xs after:transition-transform peer-checked:after:translate-x-5" />
                          </label>
                        </div>

                        {!modalComissaoAberta.supervisorVendasAtivo ? (
                          <div className="py-6 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50 space-y-1">
                            <p className="text-xs font-semibold text-slate-500">
                              Regra de Supervisor desativada para esta apuração.
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Ative a chave acima para definir os percentuais de supervisão e visualizar o rateio das filiais.
                            </p>
                          </div>
                        ) : (
                          (() => {
                            const pBateuNum = converterStringParaNumero(modalComissaoAberta.supervisorPercentualBateuMeta);
                            const pNaoBateuNum = converterStringParaNumero(modalComissaoAberta.supervisorPercentualNaoBateuMeta);
                            const apuracao = calcularApuracaoSupervisorVendas(
                              dadosFaturamento.unidadesStats.filter(
                                (st) => st.visivelNoFaturamento !== false && !st.isCadastradaInativa
                              ),
                              pBateuNum,
                              pNaoBateuNum
                            );

                            return (
                              <div className="space-y-3.5">
                                {/* Inputs % Lado a Lado */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-[11px] font-bold text-emerald-800 mb-1">
                                      % se a filial BATER a meta (≥ 100%)
                                    </label>
                                    <div className="relative">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={modalComissaoAberta.supervisorPercentualBateuMeta}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setModalComissaoAberta((prev) =>
                                            prev ? { ...prev, supervisorPercentualBateuMeta: val } : null
                                          );
                                        }}
                                        className="w-full h-9 pl-3 pr-7 bg-emerald-50/50 border border-emerald-200 rounded-xl text-xs font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-emerald-600 focus:bg-white transition"
                                        placeholder="1.0"
                                      />
                                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-600">
                                        %
                                      </span>
                                    </div>
                                  </div>

                                  <div>
                                    <label className="block text-[11px] font-bold text-amber-800 mb-1">
                                      % se a filial NÃO BATER a meta (&lt; 100%)
                                    </label>
                                    <div className="relative">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={modalComissaoAberta.supervisorPercentualNaoBateuMeta}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setModalComissaoAberta((prev) =>
                                            prev ? { ...prev, supervisorPercentualNaoBateuMeta: val } : null
                                          );
                                        }}
                                        className="w-full h-9 pl-3 pr-7 bg-amber-50/50 border border-amber-200 rounded-xl text-xs font-extrabold text-slate-900 tabular-nums focus:outline-hidden focus:border-amber-600 focus:bg-white transition"
                                        placeholder="0.5"
                                      />
                                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-600">
                                        %
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Faixa Compacta de Métricas Consolidadas */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                                  <div className="px-3 py-2 bg-slate-50 rounded-xl border border-slate-200/80">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                                      Filiais no Cálculo
                                    </span>
                                    <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                                      {apuracao.itens.length} filiais
                                    </p>
                                  </div>

                                  <div className="px-3 py-2 bg-emerald-50/60 rounded-xl border border-emerald-200/80">
                                    <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                                      Metas Batidas
                                    </span>
                                    <p className="text-sm font-extrabold text-emerald-800 mt-0.5">
                                      {apuracao.qtdBatidas} bat.{' '}
                                      <span className="text-[10px] font-semibold text-emerald-600">
                                        ({apuracao.qtdNaoBatidas} abaixo)
                                      </span>
                                    </p>
                                  </div>

                                  <div className="px-3 py-2 bg-slate-50 rounded-xl border border-slate-200/80">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                                      Faturamento Filiais
                                    </span>
                                    <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                                      {formatMoney(apuracao.totalFaturamento)}
                                    </p>
                                  </div>

                                  <div className="px-3 py-2 bg-indigo-50 rounded-xl border border-indigo-200/80">
                                    <span className="text-[10px] font-bold text-indigo-700 uppercase block">
                                      Comissão Supervisor
                                    </span>
                                    <p className="text-sm font-extrabold text-indigo-900 mt-0.5">
                                      {formatMoney(apuracao.totalComissao)}
                                    </p>
                                  </div>
                                </div>

                                {/* Tabela Demonstrativa das Filiais */}
                                <div className="rounded-xl border border-slate-200/80 overflow-hidden bg-white">
                                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
                                    <div className="flex items-center gap-1.5">
                                      <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                                      <span className="font-extrabold text-slate-800 text-xs">
                                        Demonstrativo por Unidade Filial (Mês Atual)
                                      </span>
                                    </div>
                                    <span className="text-[10px] font-bold text-slate-500">
                                      {apuracao.itens.length} filiais com meta
                                    </span>
                                  </div>

                                  <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
                                    <table className="w-full text-left text-xs border-collapse tabular-nums">
                                      <thead className="bg-slate-50/90 text-[10px] font-bold uppercase text-slate-500 sticky top-0 z-10 border-b border-slate-200/80">
                                        <tr>
                                          <th className="py-2 px-3">Filial</th>
                                          <th className="py-2 px-3 text-right">Realizado</th>
                                          <th className="py-2 px-3 text-right">Meta</th>
                                          <th className="py-2 px-3 text-center">Status</th>
                                          <th className="py-2 px-3 text-center">% Aplicada</th>
                                          <th className="py-2 px-3 text-right">Comissão Sup.</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {apuracao.itens.length === 0 ? (
                                          <tr>
                                            <td colSpan={6} className="py-5 text-center text-slate-400">
                                              Nenhuma filial com meta configurada encontrada neste mês.
                                            </td>
                                          </tr>
                                        ) : (
                                          apuracao.itens.map((filial, fIdx) => (
                                            <tr
                                              key={`${filial.unidadeNome}_${filial.divisaoId || fIdx}`}
                                              className="hover:bg-slate-50/80 transition-colors"
                                            >
                                              <td className="py-2 px-3 font-bold text-slate-800">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                  <span>{filial.unidadeNome}</span>
                                                  {filial.divisaoNome && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 font-bold">
                                                      {filial.divisaoNome}
                                                    </span>
                                                  )}
                                                </div>
                                              </td>
                                              <td className="py-2 px-3 text-right font-semibold text-slate-700">
                                                {formatMoney(filial.faturamento)}
                                              </td>
                                              <td className="py-2 px-3 text-right text-slate-500">
                                                {formatMoney(filial.meta)}
                                              </td>
                                              <td className="py-2 px-3 text-center whitespace-nowrap">
                                                {filial.bateuMeta ? (
                                                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    Alcançada
                                                  </span>
                                                ) : (
                                                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                                    Não Alcançado
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 px-3 text-center font-bold text-indigo-700">
                                                {filial.percentualAplicado.toString().replace('.', ',')}%
                                              </td>
                                              <td className="py-2 px-3 text-right font-extrabold text-indigo-700">
                                                {formatMoney(filial.valorComissao)}
                                              </td>
                                            </tr>
                                          ))
                                        )}
                                      </tbody>
                                      {apuracao.itens.length > 0 && (
                                        <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-xs">
                                          <tr>
                                            <td className="py-2.5 px-3 uppercase text-slate-700">
                                              Total ({apuracao.itens.length})
                                            </td>
                                            <td className="py-2.5 px-3 text-right text-slate-900">
                                              {formatMoney(apuracao.totalFaturamento)}
                                            </td>
                                            <td className="py-2.5 px-3 text-right text-slate-400">—</td>
                                            <td className="py-2.5 px-3 text-center text-emerald-700">
                                              {apuracao.qtdBatidas} bat.
                                            </td>
                                            <td className="py-2.5 px-3 text-center text-slate-400">—</td>
                                            <td className="py-2.5 px-3 text-right text-indigo-900 text-sm">
                                              {formatMoney(apuracao.totalComissao)}
                                            </td>
                                          </tr>
                                        </tfoot>
                                      )}
                                    </table>
                                  </div>
                                </div>
                              </div>
                            );
                          })()
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* 4. RODAPÉ FIXO ENXUTO (2 LINHAS COMPACTAS: RESUMO INLINE + AÇÕES) */}
              {(() => {
                const ps = modalComissaoAberta.desativarPortoSeguro
                  ? 0
                  : converterStringParaNumero(modalComissaoAberta.salarioBase || modalComissaoAberta.portoSeguro);
                const ac = converterStringParaNumero(modalComissaoAberta.ajudaCusto);
                const bmp = converterStringParaNumero(modalComissaoAberta.bonusMetaPercentual);
                const bmpNaoBateu = converterStringParaNumero(modalComissaoAberta.bonusMetaPercentualNaoBateuMeta);
                const ob = converterStringParaNumero(modalComissaoAberta.bonusFaturamentoValor);
                const th = converterStringParaNumero(modalComissaoAberta.bonusFaturamentoThreshold);
                const pctH = converterStringParaNumero(modalComissaoAberta.comissaoHojePercentual);

                const comissoesEspeciaisSimulacao: ItemComissaoEspecial[] = (
                  modalComissaoAberta.comissoesEspeciais || []
                ).map((esp) => ({
                  id: esp.id,
                  categoria: esp.categoria,
                  nome: esp.nome.trim() || 'Contrato Especial',
                  percentual: converterStringParaNumero(esp.percentual),
                  base: normalizarBaseEspecial(esp.base, modalComissaoAberta.faturamentoAtual),
                }));

                const apuracaoSupervisorSimulada = (ehMatrizModal && modalComissaoAberta.supervisorVendasAtivo)
                  ? calcularApuracaoSupervisorVendas(
                    dadosFaturamento.unidadesStats.filter(
                      (st) => st.visivelNoFaturamento !== false && !st.isCadastradaInativa
                    ),
                    converterStringParaNumero(modalComissaoAberta.supervisorPercentualBateuMeta),
                    converterStringParaNumero(modalComissaoAberta.supervisorPercentualNaoBateuMeta)
                  )
                  : null;

                const simulacaoCalc = calcularComissaoUnidade(
                  modalComissaoAberta.unidadeNome,
                  modalComissaoAberta.divisaoId,
                  modalComissaoAberta.divisaoNome,
                  modalComissaoAberta.meta,
                  modalComissaoAberta.faturamentoAtual,
                  modalComissaoAberta.metaBatida,
                  {
                    unidadeNome: modalComissaoAberta.unidadeNome,
                    divisaoId: modalComissaoAberta.divisaoId,
                    salarioBase: ps,
                    portoSeguroValor: ps,
                    portoSeguro: ps,
                    desativarPortoSeguro: modalComissaoAberta.desativarPortoSeguro,
                    ajudaCustoValor: ac,
                    bonusMetaPercentual: bmp,
                    bonusMetaPercentualNaoBateuMeta: bmpNaoBateu,
                    bonusMetaBaseCalculo: modalComissaoAberta.bonusMetaBaseCalculo || 'meta',
                    bonusMetaBaseCalculoNaoBateu: modalComissaoAberta.bonusMetaBaseCalculoNaoBateu || 'meta',
                    bonusMetaFaixas: modalComissaoAberta.bonusMetaFaixas,
                    bonusMetaFormula: modalComissaoAberta.bonusMetaFormula.trim() || undefined,
                    bonusFaturamentoValor: ob,
                    bonusFaturamentoThreshold: th > 0 ? th : undefined,
                    bonusFaturamentoFaixas: modalComissaoAberta.usarFaixasBonusFaturamento
                      ? FAIXAS_BONUS_FATURAMENTO_PADRAO
                      : undefined,
                    comissaoHojePercentual: pctH,
                    comissaoHojeFormula: modalComissaoAberta.comissaoHojeFormula.trim() || undefined,
                    comissaoHojeFaixas: modalComissaoAberta.comissaoHojeFaixas,
                    comissoesEspeciais: comissoesEspeciaisSimulacao,
                    comissaoPascPercentual: converterStringParaNumero(modalComissaoAberta.comissaoPascPercentual),
                    comissaoPascBase: normalizarBaseEspecial(
                      modalComissaoAberta.comissaoPascBase,
                      modalComissaoAberta.faturamentoAtual
                    ),
                    comissaoMedicoPercentual: converterStringParaNumero(modalComissaoAberta.comissaoMedicoPercentual),
                    comissaoMedicoBase: normalizarBaseEspecial(
                      modalComissaoAberta.comissaoMedicoBase,
                      modalComissaoAberta.faturamentoAtual
                    ),
                    comissaoPrefeituraPercentual: converterStringParaNumero(
                      modalComissaoAberta.comissaoPrefeituraPercentual
                    ),
                    comissaoPrefeituraBase: normalizarBaseEspecial(
                      modalComissaoAberta.comissaoPrefeituraBase,
                      modalComissaoAberta.faturamentoAtual
                    ),
                    descontoToxicologicoAtivo: modalComissaoAberta.descontoToxicologicoAtivo,
                    toxicologicoPrecoUnitario: converterStringParaNumero(
                      modalComissaoAberta.toxicologicoPrecoUnitario
                    ),
                    toxicologicoQuantidade: parseInt(modalComissaoAberta.toxicologicoQuantidade, 10) || 0,
                    toxicologicoValorTotal:
                      Math.round(
                        converterStringParaNumero(modalComissaoAberta.toxicologicoPrecoUnitario) *
                        (parseInt(modalComissaoAberta.toxicologicoQuantidade, 10) || 0) *
                        100
                      ) / 100,
                    supervisorVendasAtivo: ehMatrizModal && Boolean(modalComissaoAberta.supervisorVendasAtivo),
                    supervisorPercentualBateuMeta: converterStringParaNumero(
                      modalComissaoAberta.supervisorPercentualBateuMeta
                    ),
                    supervisorPercentualNaoBateuMeta: converterStringParaNumero(
                      modalComissaoAberta.supervisorPercentualNaoBateuMeta
                    ),
                    supervisorValorTotal: apuracaoSupervisorSimulada ? apuracaoSupervisorSimulada.totalComissao : 0,
                    supervisorDetalhes: apuracaoSupervisorSimulada ? apuracaoSupervisorSimulada.itens : undefined,
                  }
                );

                const totalEspeciaisSimulado =
                  simulacaoCalc.comissoesEspeciais && simulacaoCalc.comissoesEspeciais.length > 0
                    ? simulacaoCalc.comissoesEspeciais.reduce((acc, e) => acc + (e.valorCalculado || 0), 0)
                    : (simulacaoCalc.comissaoPascValor || 0) +
                    (simulacaoCalc.comissaoMedicoValor || 0) +
                    (simulacaoCalc.comissaoPrefeituraValor || 0);

                const totalBonusMetaSimulado =
                  (simulacaoCalc.bonusMetaPadraoValor || 0) +
                  (simulacaoCalc.bonusMetaFaixasValor || 0) +
                  (simulacaoCalc.bonusFaturamentoValor || 0);

                const basePisoDisplay =
                  simulacaoCalc.salarioBaseValor > 0
                    ? formatMoney(simulacaoCalc.salarioBaseValor)
                    : simulacaoCalc.portoSeguroAtivo
                      ? formatMoney(simulacaoCalc.portoSeguroValor)
                      : 'Inativo';

                return (
                  <footer className="bg-white border-t border-slate-200 px-4 sm:px-5 py-3 space-y-2.5 shrink-0">
                    {/* Linha 1: Chips compactos inline à esquerda + Previsão Total à direita */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[11px]"
                          title={
                            simulacaoCalc.portoSeguroAtivo
                              ? `Garantia mínima (Porto Seguro): ${formatMoney(simulacaoCalc.portoSeguroValor)}`
                              : 'Salário Base / Piso'
                          }
                        >
                          Base/Piso: <strong className="text-slate-900">{basePisoDisplay}</strong>
                          {ac > 0 && <span className="text-slate-500"> +{formatMoney(ac)}</span>}
                        </span>

                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[11px]">
                          Com. Fat.: <strong className="text-slate-900">{formatMoney(simulacaoCalc.comissaoHojeValor)}</strong>
                        </span>

                        <span
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[11px]"
                          title={`Bônus Padrão: ${formatMoney(simulacaoCalc.bonusMetaPadraoValor)} | Faixas: ${formatMoney(simulacaoCalc.bonusMetaFaixasValor)} | Campanha: ${formatMoney(simulacaoCalc.bonusFaturamentoValor)}`}
                        >
                          Bônus Meta:{' '}
                          <strong className={totalBonusMetaSimulado > 0 ? 'text-emerald-700' : 'text-slate-900'}>
                            {formatMoney(totalBonusMetaSimulado)}
                          </strong>
                        </span>

                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[11px]">
                          Especiais:{' '}
                          <strong className={totalEspeciaisSimulado > 0 ? 'text-teal-700' : 'text-slate-900'}>
                            {formatMoney(totalEspeciaisSimulado)}
                          </strong>
                        </span>

                        {simulacaoCalc.descontoToxicologicoAtivo && simulacaoCalc.toxicologicoValorTotal > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 font-semibold text-[11px]"
                            title={`${simulacaoCalc.toxicologicoQuantidade} exames deduzidos das Faixas de Bônus Meta`}
                          >
                            <FlaskConical className="w-3 h-3 text-amber-600" />
                            <span>
                              Tox.: <strong className="text-amber-950">- {formatMoney(simulacaoCalc.toxicologicoValorTotal)}</strong>
                            </span>
                          </span>
                        )}

                        {ehMatrizModal &&
                          simulacaoCalc.supervisorVendasAtivo &&
                          (simulacaoCalc.supervisorValorTotal > 0 || (apuracaoSupervisorSimulada?.itens?.length || 0) > 0) && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200/80 font-semibold text-[11px]">
                              <Users className="w-3 h-3 text-indigo-600" />
                              <span>
                                Supervisor: <strong className="text-indigo-950">{formatMoney(simulacaoCalc.supervisorValorTotal)}</strong>
                              </span>
                            </span>
                          )}
                      </div>

                      <div className="flex items-center gap-1.5 ml-auto">
                        <span className="text-slate-500 font-bold text-xs">Previsão Total:</span>
                        <strong className="text-base sm:text-lg font-extrabold text-blue-700">
                          {formatMoney(simulacaoCalc.salarioPrevisaoTotal)}
                        </strong>
                      </div>
                    </div>

                    {/* Linha 2: Cancelar à esquerda; Avançar + Salvar Regras da Unidade à direita */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setModalComissaoAberta(null)}
                        className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600 transition cursor-pointer"
                      >
                        Cancelar
                      </button>

                      <div className="flex items-center gap-2 flex-wrap ml-auto">
                        {abaAtualModal !== 'especiais' && abaAtualModal !== 'supervisor' && (
                          <button
                            type="button"
                            onClick={() => {
                              const proxima =
                                abaAtualModal === 'portoSeguro'
                                  ? 'toxicologico'
                                  : abaAtualModal === 'toxicologico'
                                    ? 'comissaoHoje'
                                    : abaAtualModal === 'comissaoHoje'
                                      ? 'bonus'
                                      : 'especiais';
                              setModalComissaoAberta((prev) => (prev ? { ...prev, abaAtiva: proxima } : null));
                            }}
                            className="h-9 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 active:scale-95 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <span>
                              {abaAtualModal === 'portoSeguro'
                                ? 'Avançar para 2. Desconto Toxicológico'
                                : abaAtualModal === 'toxicologico'
                                  ? 'Avançar para 3. Com. Faturamento'
                                  : abaAtualModal === 'comissaoHoje'
                                    ? 'Avançar para 4. Bônus Meta & Faixas'
                                    : 'Avançar para 5. Especiais'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {ehMatrizModal && abaAtualModal === 'especiais' && modalComissaoAberta.supervisorVendasAtivo && (
                          <button
                            type="button"
                            onClick={() =>
                              setModalComissaoAberta((prev) => (prev ? { ...prev, abaAtiva: 'supervisor' } : null))
                            }
                            className="h-9 px-3.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <span>Avançar para 6. Supervisor</span>
                            <ArrowRight className="w-3.5 h-3.5 text-indigo-600" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleSalvarRegraComissao}
                          disabled={salvandoComissao}
                          className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{salvandoComissao ? 'Salvando...' : 'Salvar Regras da Unidade'}</span>
                        </button>
                      </div>
                    </div>
                  </footer>
                );
              })()}
            </div>
          </div>
        );
      })()}

      {/* MODAL DE EXPORTAÇÃO EM PDF DO QUADRO ESQUEMÁTICO */}
      {modalExportarPdfQuadroAberto && (() => {
        const unidadesDisponiveis = dadosFaturamento.unidadesStats.filter(
          (u) => mostrarOcultasNaTabela || u.visivelNoFaturamento
        );

        const unidadesFiltradasModal = unidadesDisponiveis.filter((u) => {
          if (!termoBuscaModalPdf.trim()) return true;
          const termo = termoBuscaModalPdf.toLowerCase().trim();
          const matchUnidade = u.unidade.toLowerCase().includes(termo);
          const matchDivisao = u.divisaoNome ? u.divisaoNome.toLowerCase().includes(termo) : false;
          return matchUnidade || matchDivisao;
        });

        const unidadesExportarCalculo =
          modoSelecaoPdfQuadro === 'todas'
            ? unidadesDisponiveis
            : unidadesDisponiveis.filter((u) => {
              const id = u.identificadorUnico || (u.isDivisao ? `${u.unidade}__${u.divisaoId}` : u.unidade);
              return unidadesSelecionadasPdf.includes(id);
            });

        const totalFaturadoModal = unidadesExportarCalculo.reduce(
          (acc, u) => acc + (u.temFaturamento ? u.faturamentoAtual || 0 : 0),
          0
        );
        const totalMetaModal = unidadesExportarCalculo.reduce(
          (acc, u) => acc + (u.temMeta ? u.meta || 0 : 0),
          0
        );
        const diferencaModal = totalFaturadoModal - totalMetaModal;
        const pctMetaModal = totalMetaModal > 0 ? (totalFaturadoModal / totalMetaModal) * 100 : 0;
        const totalMetasBatidasModal = unidadesExportarCalculo.filter((u) => u.temMeta && u.metaBatida).length;
        const totalComMetaModal = unidadesExportarCalculo.filter((u) => u.temMeta).length;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-3xl max-h-[92vh] overflow-hidden bg-white rounded-3xl shadow-2xl border border-gray-100 flex flex-col">
              {/* Cabeçalho do Modal */}
              <div className="p-5 sm:p-6 border-b border-gray-100 flex items-center justify-between shrink-0 bg-linear-to-r from-blue-50/50 via-white to-indigo-50/30">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3] border border-blue-100 shadow-2xs">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-gray-900">
                      Exportar Quadro Esquemático em PDF
                    </h3>
                    <p className="text-xs text-gray-500">
                      {mesesNomes[mesSelecionado - 1]} de {anoSelecionado} • Escolha o escopo das unidades para o relatório
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalExportarPdfQuadroAberto(false)}
                  className="text-gray-400 hover:text-gray-600 cursor-pointer p-1.5 rounded-xl hover:bg-gray-100 transition"
                  title="Fechar modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Corpo do Modal */}
              <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
                {/* Opções de Escopo (Cards Rádio) */}
                <div>
                  <label className="text-xs font-bold text-gray-700 block mb-2">
                    Escopo das unidades a exportar:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Opção 1: Todas */}
                    <button
                      type="button"
                      onClick={() => setModoSelecaoPdfQuadro('todas')}
                      className={`p-4 rounded-2xl border text-left transition cursor-pointer flex items-start gap-3 ${modoSelecaoPdfQuadro === 'todas'
                          ? 'bg-blue-50/70 border-blue-400 shadow-xs'
                          : 'bg-white border-gray-200 hover:bg-gray-50'
                        }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0 ${modoSelecaoPdfQuadro === 'todas'
                            ? 'border-[#2952F3] bg-[#2952F3]'
                            : 'border-gray-300 bg-white'
                          }`}
                      >
                        {modoSelecaoPdfQuadro === 'todas' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-extrabold text-sm text-gray-900">Todas as Unidades</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                            {unidadesDisponiveis.length} un.
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Exporta o quadro consolidado completo com todas as unidades e divisões ativas da rede.
                        </p>
                      </div>
                    </button>

                    {/* Opção 2: Seleção Manual */}
                    <button
                      type="button"
                      onClick={() => setModoSelecaoPdfQuadro('selecionadas')}
                      className={`p-4 rounded-2xl border text-left transition cursor-pointer flex items-start gap-3 ${modoSelecaoPdfQuadro === 'selecionadas'
                          ? 'bg-blue-50/70 border-blue-400 shadow-xs'
                          : 'bg-white border-gray-200 hover:bg-gray-50'
                        }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0 ${modoSelecaoPdfQuadro === 'selecionadas'
                            ? 'border-[#2952F3] bg-[#2952F3]'
                            : 'border-gray-300 bg-white'
                          }`}
                      >
                        {modoSelecaoPdfQuadro === 'selecionadas' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-extrabold text-sm text-gray-900">Selecionar Unidades</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                            {unidadesSelecionadasPdf.length} de {unidadesDisponiveis.length}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Escolha manualmente quais unidades ou divisões específicas entrarão no arquivo PDF.
                        </p>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Bloco de Seleção Manual de Unidades (se ativo) */}
                {modoSelecaoPdfQuadro === 'selecionadas' && (
                  <div className="rounded-2xl border border-gray-200 bg-gray-50/50 p-4 space-y-3">
                    {/* Barra de Filtro e Ações Rápidas */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={termoBuscaModalPdf}
                          onChange={(e) => setTermoBuscaModalPdf(e.target.value)}
                          placeholder="Buscar unidade na lista..."
                          className="w-full pl-8 pr-8 py-1.5 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                        />
                        {termoBuscaModalPdf && (
                          <button
                            type="button"
                            onClick={() => setTermoBuscaModalPdf('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleSelecionarTodasPdf}
                          className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-[11px] font-bold text-gray-700 transition cursor-pointer"
                        >
                          Selecionar Todas
                        </button>
                        <button
                          type="button"
                          onClick={handleLimparSelecaoPdf}
                          className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-[11px] font-bold text-gray-700 transition cursor-pointer"
                        >
                          Limpar Seleção
                        </button>
                      </div>
                    </div>

                    {/* Lista com Checkboxes */}
                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {unidadesFiltradasModal.length === 0 ? (
                        <div className="py-6 text-center text-xs text-gray-400 font-medium">
                          Nenhuma unidade encontrada para "{termoBuscaModalPdf}".
                        </div>
                      ) : (
                        unidadesFiltradasModal.map((u) => {
                          const id =
                            u.identificadorUnico ||
                            (u.isDivisao ? `${u.unidade}__${u.divisaoId}` : u.unidade);
                          const selecionada = unidadesSelecionadasPdf.includes(id);

                          return (
                            <div
                              key={id}
                              onClick={() => handleToggleUnidadePdf(id)}
                              className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition ${selecionada
                                  ? 'bg-blue-50/80 border-blue-200'
                                  : 'bg-white border-gray-200 hover:bg-gray-50'
                                }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${selecionada
                                      ? 'bg-[#2952F3] border-[#2952F3] text-white'
                                      : 'border-gray-300 bg-white'
                                    }`}
                                >
                                  {selecionada && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-xs text-gray-900 truncate">
                                      {u.unidade}
                                    </span>
                                    {u.isDivisao && (
                                      <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                                        {u.divisaoNome}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                {!u.temMeta ? (
                                  <span className="text-[10px] font-medium text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                    Sem Meta
                                  </span>
                                ) : (
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${u.metaBatida
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-amber-100 text-amber-800'
                                      }`}
                                  >
                                    {u.metaBatida ? 'Alcançada' : 'Não Alcançado'}
                                  </span>
                                )}
                                <div className="text-right">
                                  <span className="text-xs font-bold text-gray-900 block leading-tight">
                                    {formatMoney(u.faturamentoAtual)}
                                  </span>
                                  {u.temMeta && (
                                    <span className="text-[10px] text-gray-400 block leading-tight">
                                      Meta: {formatMoney(u.meta)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Card de Resumo Financeiro Dinâmico do Escopo */}
                <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-300 pb-2 border-b border-slate-800">
                    <span>Resumo do Relatório a Ser Gerado</span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-600/40 text-blue-300 border border-blue-500/40 font-mono text-[11px]">
                      {unidadesExportarCalculo.length} {unidadesExportarCalculo.length === 1 ? 'unidade' : 'unidades'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Faturamento</span>
                      <span className="text-sm sm:text-base font-extrabold text-white block mt-0.5">
                        {formatMoney(totalFaturadoModal)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Meta do Grupo</span>
                      <span className="text-sm sm:text-base font-extrabold text-blue-300 block mt-0.5">
                        {formatMoney(totalMetaModal)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Diferença / Saldo</span>
                      <span
                        className={`text-sm sm:text-base font-extrabold block mt-0.5 ${diferencaModal >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                      >
                        {diferencaModal >= 0 ? `+${formatMoney(diferencaModal)}` : formatMoney(diferencaModal)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">% Atingida</span>
                      <span className="text-sm sm:text-base font-extrabold text-emerald-400 block mt-0.5">
                        {pctMetaModal.toFixed(1)}%
                      </span>
                      <span className="text-[9px] text-slate-400">
                        {totalMetasBatidasModal} de {totalComMetaModal} batidas
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Rodapé do Modal com Botões de Ação */}
              <div className="p-4 sm:p-5 border-t border-gray-100 flex items-center justify-between gap-3 bg-gray-50 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalExportarPdfQuadroAberto(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-200 transition cursor-pointer"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={handleBaixarPdfQuadroEsquematico}
                  disabled={
                    gerandoPdfQuadro ||
                    (modoSelecaoPdfQuadro === 'selecionadas' && unidadesSelecionadasPdf.length === 0)
                  }
                  className="px-5 py-2.5 rounded-xl bg-[#2952F3] hover:bg-blue-700 text-white text-xs font-black transition cursor-pointer shadow-md flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {gerandoPdfQuadro ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Gerando PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Baixar Relatório em PDF</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
