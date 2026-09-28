import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router';
import * as XLSX from 'xlsx';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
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
  obterFaturamentoDiarioUnidadesMes,
  salvarFaturamentoDiarioUnidadesMes,
  removerFaturamentoDiarioDia,
  limparFaturamentoDiarioMes,
  type FaturamentoUnidadeMesItem,
  type FaturamentoMensalEnvelope,
  type UnidadeFaturamentoConfig,
  type UnidadeDivisaoConfig,
  type MapaConfiguracaoUnidades,
  type FaturamentoDiarioUnidadeItem,
  type FaturamentoDiarioEnvelope,
} from '../../services/faturamentoUnidadesService';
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
} from '../../services/comissoesService';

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
}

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
  const [configUnidadesRascunho, setConfigUnidadesRascunho] = useState<MapaConfiguracaoUnidades>({});
  const [salvandoConfigUnidades, setSalvandoConfigUnidades] = useState<boolean>(false);
  const [termoBuscaConfigUnidades, setTermoBuscaConfigUnidades] = useState<string>('');
  const [filtroTipoConfigUnidades, setFiltroTipoConfigUnidades] = useState<
    'todas' | 'com_meta' | 'sem_meta' | 'sem_faturamento' | 'ocultas'
  >('todas');
  const [mostrarOcultasNaTabela, setMostrarOcultasNaTabela] = useState<boolean>(false);
  const [unidadeConfigExpandida, setUnidadeConfigExpandida] = useState<string | null>(null);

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
  const [modalImportacaoDiariaAberta, setModalImportacaoDiariaAberta] = useState<boolean>(false);
  const [processandoPlanilhaDiaria, setProcessandoPlanilhaDiaria] = useState<boolean>(false);
  const [resultadoPreviaDiaria, setResultadoPreviaDiaria] = useState<ResultadoProcessamentoPlanilhaDiaria | null>(null);
  const [nomeArquivoDiarioCarregado, setNomeArquivoDiarioCarregado] = useState<string>('');
  const [erroPlanilhaDiaria, setErroPlanilhaDiaria] = useState<string | null>(null);
  const [salvandoImportacaoDiaria, setSalvandoImportacaoDiaria] = useState<boolean>(false);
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
  } | null>(null);

  // Estados de Regras e Painel de Comissões
  const [regrasComissao, setRegrasComissao] = useState<MapaRegrasComissao>({});
  const [termoBuscaComissao, setTermoBuscaComissao] = useState<string>('');
  const [filtroComissao, setFiltroComissao] = useState<'todas' | 'bonificadas' | 'porto_seguro' | 'ajuda_custo'>('todas');
  const [modalComissaoAberta, setModalComissaoAberta] = useState<{
    unidadeNome: string;
    divisaoId?: string;
    divisaoNome?: string;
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
    bonusMetaFaixas: FaixaEscalonadaComissao[];
    bonusMetaFormula: string;
    bonusFaturamentoValor: string;
    bonusFaturamentoThreshold: string;
    usarFaixasBonusFaturamento: boolean;
    comissaoHojePercentual: string;
    comissaoHojeFormula: string;
    comissaoHojeFaixas: FaixaEscalonadaComissao[];
    comissaoPascPercentual: string;
    comissaoPascBase: string;
    comissaoMedicoPercentual: string;
    comissaoMedicoBase: string;
    comissaoPrefeituraPercentual: string;
    comissaoPrefeituraBase: string;
    valorAjusteManual: string;
    abaAtiva?: 'salario' | 'comissaoHoje' | 'bonus' | 'portoSeguro' | 'especiais';
  } | null>(null);
  const [salvandoComissao, setSalvandoComissao] = useState<boolean>(false);
  const [copiandoRegrasMesAnterior, setCopiandoRegrasMesAnterior] = useState<boolean>(false);
  const [popoverFormulaAberta, setPopoverFormulaAberta] = useState<{
    unidadeNome: string;
    divisaoNome?: string;
    nomeColaborador?: string;
    faturamentoAtual: number;
    percentual: number;
    formula: string;
    comissaoHojeValor: number;
    bateuMeta: boolean;
  } | null>(null);

  const [feedbackMensagem, setFeedbackMensagem] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    if (feedbackMensagem) {
      const timer = setTimeout(() => setFeedbackMensagem(null), 3500);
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
  } | null>(null);

  const salvarMetaConfig = (
    unidadeNome: string,
    metaManualNum?: number,
    pctAumNum?: number,
    diasUteisNum?: number,
    mesAntNum?: number,
    anoAntNum?: number,
    mes2Num?: number,
    mes3Num?: number,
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
      faturamentoMesAntManual: mesAntNum !== undefined ? mesAntNum : existente.faturamentoMesAntManual,
      faturamentoAnoAntManual: anoAntNum !== undefined ? anoAntNum : existente.faturamentoAnoAntManual,
      faturamentoMes2Manual: mes2Num !== undefined ? mes2Num : existente.faturamentoMes2Manual,
      faturamentoMes3Manual: mes3Num !== undefined ? mes3Num : existente.faturamentoMes3Manual,
    };
    const novoMap = { ...metasCustomizadas, [chave]: novaConfig };
    setMetasCustomizadas(novoMap);
    localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(novoMap));
  };

  const carregarDados = async () => {
    setCarregando(true);
    try {
      const p1 = subtrairMeses(anoSelecionado, mesSelecionado, 1);
      const p2 = subtrairMeses(anoSelecionado, mesSelecionado, 2);
      const p3 = subtrairMeses(anoSelecionado, mesSelecionado, 3);
      const anoAntNum = anoSelecionado - 1;
      const mesAnoAntNum = mesSelecionado;

      // Carrega unidades e os envelopes mensais independentes dos 4 períodos + lançamentos diários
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
      ] = await Promise.all([
        listarUnidades().catch(() => []),
        obterFaturamentoUnidadesMes(anoSelecionado, mesSelecionado),
        obterFaturamentoUnidadesMes(p1.ano, p1.mes),
        obterFaturamentoUnidadesMes(p2.ano, p2.mes),
        obterFaturamentoUnidadesMes(p3.ano, p3.mes),
        obterFaturamentoUnidadesMes(anoAntNum, mesAnoAntNum),
        obterConfiguracaoUnidades().catch(() => ({} as MapaConfiguracaoUnidades)),
        obterFaturamentoDiarioUnidadesMes(anoSelecionado, mesSelecionado),
        obterRegrasComissaoMes(anoSelecionado, mesSelecionado).catch(() => ({})),
      ]);

      // Fallback inteligente para dados da Planilha Modelo Oficial NFSYSTEM caso não haja envelope cadastrado
      const modAtual = obterDadosModeloParaMes(anoSelecionado, mesSelecionado);
      const envelopeAtual = rawEnvelopeAtual || (modAtual ? converterModeloParaEnvelope(modAtual) : null);

      const modM1 = obterDadosModeloParaMes(p1.ano, p1.mes);
      const envMesAnt1 = rawEnvMesAnt1 || (modM1 ? converterModeloParaEnvelope(modM1) : null);

      const modM2 = obterDadosModeloParaMes(p2.ano, p2.mes);
      const envMesAnt2 = rawEnvMesAnt2 || (modM2 ? converterModeloParaEnvelope(modM2) : null);

      const modM3 = obterDadosModeloParaMes(p3.ano, p3.mes);
      const envMesAnt3 = rawEnvMesAnt3 || (modM3 ? converterModeloParaEnvelope(modM3) : null);

      const modAnoAnt = obterDadosModeloParaMes(anoAntNum, mesAnoAntNum);
      const envAnoAnt = rawEnvAnoAnt || (modAnoAnt ? converterModeloParaEnvelope(modAnoAnt) : null);

      if (!isMountedRef.current) return;
      setUnidadesList(resUnidades || []);
      setConfigUnidades(cfgUnidades || {});
      setRegrasComissao(cfgComissoes || {});
      setFaturamentoMensalEnvelope(envelopeAtual);
      setFaturamentoMesAnt1Envelope(envMesAnt1);
      setFaturamentoMesAnt2Envelope(envMesAnt2);
      setFaturamentoMesAnt3Envelope(envMesAnt3);
      setFaturamentoAnoAntEnvelope(envAnoAnt);
      setFaturamentoDiarioEnvelope(rawEnvDiario);
    } catch (err) {
      if (isMountedRef.current) {
        console.error('Erro ao carregar dados de faturamento:', err);
      }
    } finally {
      if (isMountedRef.current) {
        setCarregando(false);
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

  // Sincronização em tempo real quando status de unidades é alternado em /app/configuracoes/unidades
  useEffect(() => {
    const recarregarStatus = () => {
      carregarDados();
    };
    window.addEventListener('unidades_status_updated', recarregarStatus);
    window.addEventListener('storage', recarregarStatus);
    return () => {
      window.removeEventListener('unidades_status_updated', recarregarStatus);
      window.removeEventListener('storage', recarregarStatus);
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
    faturamentoDiarioEnvelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoMensalEnvelope?.itens?.forEach((it) => {
      if (it.unidadeNome) registrarNome(it.unidadeNome);
    });
    faturamentoMesAnt1Envelope?.itens?.forEach((it) => {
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
  }, [unidadesList, faturamentoDiarioEnvelope, faturamentoMensalEnvelope, faturamentoMesAnt1Envelope, anoSelecionado, mesSelecionado]);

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
            mapaConsolidado.set(chave, { ...itemClonado });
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
          if (!existente.faturamentoMesAnt && it.faturamentoMesAnt) existente.faturamentoMesAnt = it.faturamentoMesAnt;
          if (!existente.faturamentoAnoAnt && it.faturamentoAnoAnt) existente.faturamentoAnoAnt = it.faturamentoAnoAnt;
          if (!existente.faturamentoMes2 && it.faturamentoMes2) existente.faturamentoMes2 = it.faturamentoMes2;
          if (!existente.faturamentoMes3 && it.faturamentoMes3) existente.faturamentoMes3 = it.faturamentoMes3;
          if (!existente.metaPlanilha && it.metaPlanilha) existente.metaPlanilha = it.metaPlanilha;
          if (!existente.pctAumentoMeta && it.pctAumentoMeta) existente.pctAumentoMeta = it.pctAumentoMeta;
        } else {
          mapaConsolidado.set(chave, {
            ...itemClonado,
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
      divisaoId?: string
    ): number => {
      const uCanonico = obterNomeCanonicoUnidade(unidade);
      const normU = normalizarTexto(uCanonico);
      if (divisaoId) {
        const itemDiv = envProcessado.mapaPorDivisao.get(`${normU}__${divisaoId}`);
        if (itemDiv) return itemDiv.valorTotal;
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
      return itemNovo ? itemNovo.valorTotal : 0;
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

      // Verifica se a unidade possui divisões configuradas manualmente ou detectadas da planilha
      const itensDoEnvelopeAtual = mapaNovoModeloAtual.listaPorUnidade.get(normU) || [];

      interface DefDivisao {
        divisaoId: string;
        divisaoNome: string;
        divisaoIndex: number;
        temMeta: boolean;
        temFaturamento: boolean;
      }

      let divisoes: DefDivisao[] = [];

      if (
        cfgUnidade.qtdDivisoes &&
        cfgUnidade.qtdDivisoes > 1 &&
        cfgUnidade.divisoes &&
        cfgUnidade.divisoes.length > 0
      ) {
        divisoes = cfgUnidade.divisoes.map((d, idx) => ({
          divisaoId: d.id || `div_${idx + 1}`,
          divisaoNome: d.nome || (idx === 0 ? 'Geral' : `Atendente ${idx}`),
          divisaoIndex: idx,
          temMeta: d.temMeta !== false && temMetaUnidade,
          temFaturamento: d.temFaturamento !== false && temFaturamentoUnidade,
        }));
      } else if (itensDoEnvelopeAtual.length > 1) {
        divisoes = itensDoEnvelopeAtual.map((it, idx) => ({
          divisaoId: it.divisaoId || `div_${idx + 1}`,
          divisaoNome: it.divisaoNome || (idx === 0 ? 'Geral' : `Atendente ${idx}`),
          divisaoIndex: it.divisaoIndex !== undefined ? it.divisaoIndex : idx,
          temMeta: temMetaUnidade,
          temFaturamento: temFaturamentoUnidade,
        }));
      } else {
        divisoes = [
          {
            divisaoId: '',
            divisaoNome: '',
            divisaoIndex: 0,
            temMeta: temMetaUnidade,
            temFaturamento: temFaturamentoUnidade,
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
        if (!config.metaManual && !config.pctAumentoManual && idx === 0) {
          const chaveUnificada = `${uCanonico}_${anoSelecionado}_${mesSelecionado}`;
          if (metasCustomizadas[chaveUnificada]) {
            config = metasCustomizadas[chaveUnificada];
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

        // Lançamentos diários importados para esta unidade / divisão no mês atual
        const itensDiariosUnidade = (faturamentoDiarioEnvelope?.itens || []).filter((it) => {
          const normItem = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
          const bateUnidade = normItem === normU || normItem.includes(normU) || normU.includes(normItem);
          if (!bateUnidade) return false;
          if (isDivisao && div.divisaoId) {
            return it.divisaoId === div.divisaoId || (!it.divisaoId && idx === 0);
          }
          return true;
        });

        const totalDiarioUnidade = itensDiariosUnidade.reduce((acc, it) => acc + (it.valorTotal || 0), 0);
        const totalDinheiroDiario = itensDiariosUnidade.reduce((acc, it) => acc + (it.valorDinheiro || 0), 0);
        const totalPixDiario = itensDiariosUnidade.reduce((acc, it) => acc + (it.valorPix || 0), 0);
        const totalDebitoDiario = itensDiariosUnidade.reduce((acc, it) => acc + (it.valorDebito || 0), 0);
        const totalCreditoDiario = itensDiariosUnidade.reduce((acc, it) => acc + (it.valorCredito || 0), 0);
        const totalOutrosDiario = itensDiariosUnidade.reduce((acc, it) => acc + (it.valorOutros || 0), 0);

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
          } else if (itemNovoAtual) {
            // Fallback: se ainda não houver lançamentos diários registrados para a unidade neste mês
            faturamentoAtual = itemNovoAtual.valorTotal;
            formasPagamento = {
              dinheiro: itemNovoAtual.valorDinheiro || 0,
              pix: itemNovoAtual.valorPix || 0,
              debito: itemNovoAtual.valorDebito || 0,
              credito: itemNovoAtual.valorCredito || 0,
              outros: itemNovoAtual.valorOutros || 0,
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
        let fatMesAnt = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt1, mapaNovoModeloMesAnt1, prefixoMesAnt1, div.divisaoId);
        let fatMes2 = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt2, mapaNovoModeloMesAnt2, prefixoMesAnt2, div.divisaoId);
        let fatMes3 = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt3, mapaNovoModeloMesAnt3, prefixoMesAnt3, div.divisaoId);
        let fatAnoAnt = extrairFaturamentoUnidade(unidade, isNovoModeloAnoAnt, mapaNovoModeloAnoAnt, prefixoAnoAnt, div.divisaoId);

        // Se a importação da planilha deste mês tiver trazido os campos de referência para este item:
        if (itemNovoAtual) {
          if (itemNovoAtual.faturamentoMesAnt !== undefined && itemNovoAtual.faturamentoMesAnt > 0) {
            fatMesAnt = itemNovoAtual.faturamentoMesAnt;
          }
          if (itemNovoAtual.faturamentoAnoAnt !== undefined && itemNovoAtual.faturamentoAnoAnt > 0) {
            fatAnoAnt = itemNovoAtual.faturamentoAnoAnt;
          }
          if (itemNovoAtual.faturamentoMes2 !== undefined && itemNovoAtual.faturamentoMes2 > 0) {
            fatMes2 = itemNovoAtual.faturamentoMes2;
          }
          if (itemNovoAtual.faturamentoMes3 !== undefined && itemNovoAtual.faturamentoMes3 > 0) {
            fatMes3 = itemNovoAtual.faturamentoMes3;
          }
        }

        // Aplica configurações manuais salvas se existirem
        const vMesAnt = config.faturamentoMesAntManual !== undefined ? config.faturamentoMesAntManual : fatMesAnt;
        const vAnoAnt = config.faturamentoAnoAntManual !== undefined ? config.faturamentoAnoAntManual : fatAnoAnt;
        const vMes2 = config.faturamentoMes2Manual !== undefined ? config.faturamentoMes2Manual : fatMes2;
        const vMes3 = config.faturamentoMes3Manual !== undefined ? config.faturamentoMes3Manual : fatMes3;

        // % de Aumento da Meta (ex: 10% para Serra Negra Geral, 0% para Atendente)
        const pctAumento =
          config.pctAumentoManual !== undefined
            ? config.pctAumentoManual
            : itemNovoAtual?.pctAumentoMeta !== undefined
              ? itemNovoAtual.pctAumentoMeta
              : 0;

        // Cálculo da Média Base corporativa:
        const { media: mediaBaseReferencia } = calcularMediaReferenciaMeta(vMesAnt, vAnoAnt, vMes2, vMes3, false);

        // Meta Calculada pela fórmula corporativa (ou 0 caso a unidade/divisão não tenha metas):
        let metaCalculada = 0;
        if (!temMeta) {
          metaCalculada = 0;
        } else if (config.metaManual && config.metaManual > 0) {
          metaCalculada = config.metaManual;
        } else if (itemNovoAtual?.metaPlanilha && itemNovoAtual.metaPlanilha > 0) {
          metaCalculada = itemNovoAtual.metaPlanilha;
        } else if (mediaBaseReferencia > 0) {
          metaCalculada = calcularMetaPelaFormula(mediaBaseReferencia, pctAumento);
        } else if (vMesAnt > 0) {
          metaCalculada = calcularMetaPelaFormula(vMesAnt, pctAumento);
        } else if (faturamentoAtual > 0) {
          metaCalculada = calcularMetaPelaFormula(faturamentoAtual, pctAumento);
        } else {
          metaCalculada = isDivisao ? (idx === 0 ? 30000 : 10000) : 10000;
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

        const diasRestantes = Math.max(0, diasUteis - diasComFaturamento);

        // Valor faltante para atingir a meta
        const valorFaltante = temMeta ? faturamentoAtual - metaCalculada : 0;
        const metaBatida = temMeta && metaCalculada > 0 ? faturamentoAtual >= (metaCalculada - 0.009) : false;
        const pctMetaCompleta = temMeta && metaCalculada > 0 ? faturamentoAtual / metaCalculada : 0;

        // Média da meta diária restante
        let mediaDiariaNecessaria = 0;
        if (temMeta && !metaBatida && diasRestantes > 0) {
          mediaDiariaNecessaria = Math.abs(valorFaltante) / diasRestantes;
        }

        // Detalhamento diário do mês com base nos lançamentos diários de faturamento
        const mapaItensDiariosPorData = new Map<string, FaturamentoDiarioUnidadeItem>();
        itensDiariosUnidade.forEach((it) => {
          mapaItensDiariosPorData.set(it.data, it);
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
    return dadosFaturamento.unidadesStats.filter((u) => {
      if (!mostrarOcultasNaTabela && !u.visivelNoFaturamento) return false;
      if (unidadeFoco !== 'todas' && u.unidade !== unidadeFoco) return false;
      if (termoBusca) {
        const termo = termoBusca.toLowerCase();
        return u.unidade.toLowerCase().includes(termo);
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
      const qtdDivisoes = existente?.qtdDivisoes && existente.qtdDivisoes > 1 ? existente.qtdDivisoes : 1;
      let divisoes: UnidadeDivisaoConfig[] = [];

      if (existente?.divisoes && existente.divisoes.length > 0) {
        divisoes = JSON.parse(JSON.stringify(existente.divisoes));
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
        qtdDivisoes,
        divisoes,
        observacao: existente?.observacao || '',
      };
    });
    setConfigUnidadesRascunho(rascunho);
    setTermoBuscaConfigUnidades('');
    setFiltroTipoConfigUnidades('todas');
    setUnidadeConfigExpandida(null);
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
      const salvo = await salvarConfiguracaoUnidades(payloadFinal);
      setConfigUnidades(salvo);
      setModalConfigUnidadesAberta(false);
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: 'Configurações das unidades salvas com sucesso!',
      });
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
    prop: 'temFaturamento' | 'temMeta' | 'visivelNoFaturamento'
  ) => {
    setConfigUnidadesRascunho((prev) => {
      const item = prev[chaveNorm];
      if (!item) return prev;
      return {
        ...prev,
        [chaveNorm]: {
          ...item,
          [prop]: !item[prop],
        },
      };
    });
  };

  const handleAcaoEmLoteConfig = (
    acao: 'todas_com_meta' | 'todas_sem_meta' | 'todas_com_faturamento' | 'restaurar_padrao'
  ) => {
    setConfigUnidadesRascunho((prev) => {
      const proximo = { ...prev };
      Object.keys(proximo).forEach((k) => {
        if (acao === 'todas_com_meta') {
          proximo[k] = { ...proximo[k], temMeta: true };
        } else if (acao === 'todas_sem_meta') {
          proximo[k] = { ...proximo[k], temMeta: false };
        } else if (acao === 'todas_com_faturamento') {
          proximo[k] = { ...proximo[k], temFaturamento: true };
        } else if (acao === 'restaurar_padrao') {
          proximo[k] = {
            ...proximo[k],
            temFaturamento: true,
            temMeta: true,
            visivelNoFaturamento: true,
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
    setFaturamentoMensalEnvelope(null);
    setFeedbackMensagem({ tipo: 'sucesso', texto: `Dados de ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado} resetados com sucesso.` });
    await carregarDados();
  };

  const handleAtualizarFormaPagamentoAjuste = (
    campo: 'dinheiro' | 'pix' | 'debito' | 'credito' | 'outros',
    valorBruto: string
  ) => {
    if (!modalAjusteUnidadeAberta) return;
    const formatado = formatCurrencyMask(valorBruto);
    const atualizado = {
      ...modalAjusteUnidadeAberta,
      [campo]: formatado,
    };

    const vDin = campo === 'dinheiro' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.dinheiro);
    const vPix = campo === 'pix' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.pix);
    const vDeb = campo === 'debito' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.debito);
    const vCred = campo === 'credito' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.credito);
    const vOut = campo === 'outros' ? parseCurrencyValue(formatado) : parseCurrencyValue(atualizado.outros);

    const soma = Math.round((vDin + vPix + vDeb + vCred + vOut) * 100) / 100;
    atualizado.total = soma > 0 ? currencyInputFormatter.format(soma) : '0,00';

    setModalAjusteUnidadeAberta(atualizado);
  };

  const handleSalvarAjusteUnidade = async () => {
    if (!modalAjusteUnidadeAberta) return;
    const { unidadeNome, divisaoId, divisaoNome, dinheiro, pix, debito, credito, outros } = modalAjusteUnidadeAberta;
    const uCanonico = obterNomeCanonicoUnidade(unidadeNome);
    const chaveNorm = normalizarTexto(uCanonico);
    const vDin = parseCurrencyValue(dinheiro);
    const vPix = parseCurrencyValue(pix);
    const vDeb = parseCurrencyValue(debito);
    const vCred = parseCurrencyValue(credito);
    const vOut = parseCurrencyValue(outros);
    // O valor total faturado é a soma exata dos 5 meios
    const vTot = Math.round((vDin + vPix + vDeb + vCred + vOut) * 100) / 100;

    const itensAtuais = faturamentoMensalEnvelope?.itens ? [...faturamentoMensalEnvelope.itens] : [];

    // Localiza item anterior para herdar configurações de metas e referências se houver
    const itemAnterior = itensAtuais.find((it) => {
      const itCanonico = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
      if (itCanonico !== chaveNorm) return false;
      if (divisaoId) return it.divisaoId === divisaoId;
      return !it.divisaoId || it.divisaoId === 'div_1';
    }) || null;

    const novoItem: FaturamentoUnidadeMesItem = {
      id: `fat_${anoSelecionado}_${String(mesSelecionado).padStart(2, '0')}_${chaveNorm}${divisaoId ? `_${divisaoId}` : ''}`,
      ano: anoSelecionado,
      mes: mesSelecionado,
      unidadeNome: uCanonico,
      divisaoId: divisaoId || itemAnterior?.divisaoId,
      divisaoNome: divisaoNome || itemAnterior?.divisaoNome,
      divisaoIndex: itemAnterior?.divisaoIndex,
      valorTotal: vTot,
      valorDinheiro: vDin,
      valorPix: vPix,
      valorDebito: vDeb,
      valorCredito: vCred,
      valorOutros: vOut,
      importadoEm: new Date().toISOString(),
      nomeArquivoOrigem: faturamentoMensalEnvelope?.nomeArquivoOrigem || 'Ajuste Manual',
      faturamentoMesAnt: itemAnterior?.faturamentoMesAnt,
      faturamentoAnoAnt: itemAnterior?.faturamentoAnoAnt,
      faturamentoMes2: itemAnterior?.faturamentoMes2,
      faturamentoMes3: itemAnterior?.faturamentoMes3,
      pctAumentoMeta: itemAnterior?.pctAumentoMeta,
      metaPlanilha: itemAnterior?.metaPlanilha,
    };

    // Remove qualquer item anterior dessa unidade/divisão para evitar duplicatas no envelope
    const itensAtualizados = itensAtuais.filter((it) => {
      const itCanonico = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
      if (itCanonico !== chaveNorm) return true;
      if (divisaoId) {
        return it.divisaoId !== divisaoId;
      }
      // Se a unidade não possui divisão, remove todas as entradas anteriores da mesma unidade
      return false;
    });

    itensAtualizados.push(novoItem);

    await salvarFaturamentoUnidadesMes(
      anoSelecionado,
      mesSelecionado,
      itensAtualizados,
      faturamentoMensalEnvelope?.nomeArquivoOrigem || 'Ajuste Manual'
    );
    setModalAjusteUnidadeAberta(null);
    setFeedbackMensagem({
      tipo: 'sucesso',
      texto: `Faturamento de ${uCanonico}${divisaoNome ? ` (${divisaoNome})` : ''} atualizado com sucesso!`,
    });
    await carregarDados();
  };

  const abrirModalAjusteUnidade = (
    unidadeNome: string,
    totalAtual: number,
    formas: { dinheiro: number; pix: number; debito: number; credito: number; outros: number },
    divisaoId?: string,
    divisaoNome?: string
  ) => {
    const vDin = formas?.dinheiro || 0;
    const vPix = formas?.pix || 0;
    const vDeb = formas?.debito || 0;
    const vCred = formas?.credito || 0;
    let vOut = formas?.outros || 0;

    const somaFormas = Math.round((vDin + vPix + vDeb + vCred + vOut) * 100) / 100;
    // Caso houvesse faturamento total mas nenhuma forma especificada, aloca inicialmente em 'outros'
    // garantindo que a soma dos 5 meios feche perfeitamente com o total
    if (somaFormas === 0 && totalAtual > 0) {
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
    });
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
            faturamentoMesAntManual: it.faturamentoMesAnt !== undefined ? it.faturamentoMesAnt : mapMetasAtualizado[chave]?.faturamentoMesAntManual,
            faturamentoAnoAntManual: it.faturamentoAnoAnt !== undefined ? it.faturamentoAnoAnt : mapMetasAtualizado[chave]?.faturamentoAnoAntManual,
            faturamentoMes2Manual: it.faturamentoMes2 !== undefined ? it.faturamentoMes2 : mapMetasAtualizado[chave]?.faturamentoMes2Manual,
            faturamentoMes3Manual: it.faturamentoMes3 !== undefined ? it.faturamentoMes3 : mapMetasAtualizado[chave]?.faturamentoMes3Manual,
            diasUteisManual: mapMetasAtualizado[chave]?.diasUteisManual,
          };
          houveAtualizacaoMetas = true;
        }
      }
      if (houveAtualizacaoMetas) {
        setMetasCustomizadas(mapMetasAtualizado);
        localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(mapMetasAtualizado));
      }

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
        if (salvo) setMetasCustomizadas(JSON.parse(salvo));
      } catch { }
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

      // Salva exclusivamente no envelope de faturamento diário das unidades (sem tocar em caixas de receita)
      await salvarFaturamentoDiarioUnidadesMes(
        anoSelecionado,
        mesSelecionado,
        novosItens,
        nomeArquivoDiarioCarregado || 'movimento_diario.xlsx'
      );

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

  // Processamento e Consolidação do Painel de Comissões
  const dadosComissoes = useMemo(() => {
    let totalPagoGeral = 0;
    let totalPortoSeguroGeral = 0;
    let totalAjudaCustoGeral = 0;
    let totalBonusMetaGeral = 0;
    let totalBonusFaturamentoGeral = 0;
    let totalComissaoHojeGeral = 0;
    let totalComissoesEspeciaisGeral = 0;
    let totalAjustesGeral = 0;
    let qtdUnidadesBonificadas = 0;
    let qtdPortoSeguroAtivo = 0;

    const lista = dadosFaturamento.unidadesStats
      .filter((u) => u.temFaturamento || u.temMeta)
      .map((u) => {
        const chave = obterChaveComissao(u.unidade, u.divisaoId);
        const regra = (regrasComissao && regrasComissao[chave]) || REGRA_COMISSAO_PADRAO;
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

        totalPagoGeral += calc.valorFinal;
        totalPortoSeguroGeral += calc.portoSeguroValor;
        totalAjudaCustoGeral += calc.ajudaCustoValor;
        totalBonusMetaGeral += calc.bonusMetaValor;
        totalBonusFaturamentoGeral += calc.bonusFaturamentoValor;
        totalComissaoHojeGeral += calc.comissaoHojeValor;
        totalComissoesEspeciaisGeral +=
          calc.comissaoPascValor + calc.comissaoMedicoValor + calc.comissaoPrefeituraValor;
        totalAjustesGeral += calc.valorAjusteManual;

        if (calc.bateuMeta && (calc.bonusMetaValor > 0 || calc.bonusFaturamentoValor > 0)) {
          qtdUnidadesBonificadas++;
        }
        if (calc.portoSeguroAtivo) {
          qtdPortoSeguroAtivo++;
        }

        return {
          ...u,
          chaveComissao: chave,
          regra,
          calc,
        };
      });

    return {
      lista,
      totalPagoGeral,
      totalPortoSeguroGeral,
      totalAjudaCustoGeral,
      totalBonusMetaGeral,
      totalBonusFaturamentoGeral,
      totalComissaoHojeGeral,
      totalComissoesEspeciaisGeral,
      totalAjustesGeral,
      qtdUnidadesBonificadas,
      qtdPortoSeguroAtivo,
      totalUnidadesComissao: lista.length,
    };
  }, [dadosFaturamento.unidadesStats, regrasComissao]);

  const comissoesFiltradas = useMemo(() => {
    return dadosComissoes.lista.filter((item) => {
      if (termoBuscaComissao.trim()) {
        const t = termoBuscaComissao.toLowerCase().trim();
        const nomeCompleto = `${item.unidade} ${item.divisaoNome || ''}`.toLowerCase();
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
  }, [dadosComissoes.lista, termoBuscaComissao, filtroComissao]);

  const handleAbrirModalComissao = (item: (typeof dadosComissoes.lista)[0]) => {
    const bateu = item.temMeta && item.meta > 0 ? item.faturamentoAtual >= (item.meta - 0.009) : Boolean(item.metaBatida);
    setModalComissaoAberta({
      unidadeNome: item.unidade,
      divisaoId: item.divisaoId,
      divisaoNome: item.divisaoNome,
      salarioBase: item.regra.salarioBase ? String(item.regra.salarioBase) : '',
      meta: item.meta,
      faturamentoAtual: item.faturamentoAtual,
      metaBatida: bateu,
      faturamentoMesAnt: item.faturamentoMesAnt,
      faturamentoMes2: item.faturamentoMes2,
      faturamentoMes3: item.faturamentoMes3,
      desativarPortoSeguro: Boolean(item.regra.desativarPortoSeguro || item.regra.portoSeguroValor === 0),
      portoSeguro: String(item.regra.portoSeguroValor ?? item.regra.portoSeguro ?? 2500),
      ajudaCusto: String(item.regra.ajudaCustoValor ?? item.regra.ajudaCusto ?? 0),
      bonusMetaPercentual: String(item.regra.bonusMetaPercentual ?? 1),
      bonusMetaFaixas: Array.isArray(item.regra.bonusMetaFaixas) ? [...item.regra.bonusMetaFaixas] : [],
      bonusMetaFormula: item.regra.bonusMetaFormula || item.calc.bonusMetaFormula || '',
      bonusFaturamentoValor: String(item.regra.bonusFaturamentoValor ?? 0),
      bonusFaturamentoThreshold: String(item.regra.bonusFaturamentoThreshold ?? 0),
      usarFaixasBonusFaturamento: Boolean(
        item.regra.bonusFaturamentoFaixas && item.regra.bonusFaturamentoFaixas.length > 0
      ),
      comissaoHojePercentual: String(item.regra.comissaoHojePercentual ?? 0),
      comissaoHojeFormula: item.regra.comissaoHojeFormula || item.calc.comissaoHojeFormula || '',
      comissaoHojeFaixas: Array.isArray(item.regra.comissaoHojeFaixas) ? [...item.regra.comissaoHojeFaixas] : [],
      comissaoPascPercentual: String(item.regra.comissaoPascPercentual ?? 5),
      comissaoPascBase: String(item.regra.comissaoPascBase ?? 0),
      comissaoMedicoPercentual: String(item.regra.comissaoMedicoPercentual ?? 5),
      comissaoMedicoBase: String(item.regra.comissaoMedicoBase ?? 0),
      comissaoPrefeituraPercentual: String(item.regra.comissaoPrefeituraPercentual ?? 5),
      comissaoPrefeituraBase: String(item.regra.comissaoPrefeituraBase ?? 0),
      valorAjusteManual: String(item.regra.valorAjusteManual ?? 0),
      abaAtiva: 'salario',
    });
  };

  const handleSalvarRegraComissao = async () => {
    if (!modalComissaoAberta) return;
    setSalvandoComissao(true);
    try {
      const chave = obterChaveComissao(modalComissaoAberta.unidadeNome, modalComissaoAberta.divisaoId);
      const isDesativadoPS = modalComissaoAberta.desativarPortoSeguro;
      const valorPortoSeguro = isDesativadoPS ? 0 : parseFloat(modalComissaoAberta.portoSeguro) || 0;
      const valorAjudaCusto = parseFloat(modalComissaoAberta.ajudaCusto) || 0;
      const valorBonusMeta = parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0;
      const valorBonusFat = parseFloat(modalComissaoAberta.bonusFaturamentoValor) || 0;
      const thresholdBonusFat = parseFloat(modalComissaoAberta.bonusFaturamentoThreshold) || 0;
      const pctHoje = parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0;

      const novaRegra: RegraComissaoUnidade = {
        unidadeNome: modalComissaoAberta.unidadeNome,
        divisaoId: modalComissaoAberta.divisaoId,
        divisaoNome: modalComissaoAberta.divisaoNome,
        salarioBase: parseFloat(modalComissaoAberta.salarioBase) || undefined,
        portoSeguro: valorPortoSeguro,
        portoSeguroValor: valorPortoSeguro,
        desativarPortoSeguro: isDesativadoPS,
        ajudaCusto: valorAjudaCusto,
        ajudaCustoValor: valorAjudaCusto,
        bonusMetaPercentual: valorBonusMeta,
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
        comissaoPascPercentual: parseFloat(modalComissaoAberta.comissaoPascPercentual) || 0,
        comissaoPascBase: parseFloat(modalComissaoAberta.comissaoPascBase) || 0,
        comissaoMedicoPercentual: parseFloat(modalComissaoAberta.comissaoMedicoPercentual) || 0,
        comissaoMedicoBase: parseFloat(modalComissaoAberta.comissaoMedicoBase) || 0,
        comissaoPrefeituraPercentual: parseFloat(modalComissaoAberta.comissaoPrefeituraPercentual) || 0,
        comissaoPrefeituraBase: parseFloat(modalComissaoAberta.comissaoPrefeituraBase) || 0,
        valorAjusteManual: parseFloat(modalComissaoAberta.valorAjusteManual) || 0,
      };

      const novasRegras: MapaRegrasComissao = {
        ...(regrasComissao || {}),
        [chave]: novaRegra,
      };

      const salvo = await salvarRegrasComissaoMes(anoSelecionado, mesSelecionado, novasRegras);
      setRegrasComissao(salvo || novasRegras);
      setModalComissaoAberta(null);
      setFeedbackMensagem({
        tipo: 'sucesso',
        texto: `Regras de comissão de ${modalComissaoAberta.unidadeNome}${modalComissaoAberta.divisaoNome ? ' (' + modalComissaoAberta.divisaoNome + ')' : ''} salvas com sucesso!`,
      });
    } catch (err) {
      console.error('Erro ao salvar regras de comissão:', err);
      setFeedbackMensagem({
        tipo: 'erro',
        texto: 'Erro ao salvar regras de comissão.',
      });
    } finally {
      setSalvandoComissao(false);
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
      setRegrasComissao(clonadas);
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

  // GAP 12: Exportação detalhada com as 7 linhas da planilha NFSYSTEM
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
        '% Base Comissão Hoje (Fórmula/Taxa)',
        'Comissão Hoje (R$)',
        'Bônus Meta Batida (R$)',
        'Bônus Faturamento Faixas (R$)',
        'Porto Seguro Piso (R$)',
        'Porto Seguro Acionado?',
        'Ajuda de Custo (R$)',
        'Comissão PASC (R$)',
        'Comissão Médico (R$)',
        'Comissão Prefeitura (R$)',
        'Ajuste Manual (R$)',
        'PREVISÃO SALARIAL TOTAL (R$)',
        'Observações',
      ];

      const linhasDados = dadosComissoes.lista.map((item) => [
        item.unidade,
        item.divisaoNome || 'Geral',
        item.calc.nomeColaborador || item.regra.nomeColaborador || 'Não informado',
        item.faturamentoAtual,
        item.meta,
        `${(item.calc.pctMeta * 100).toFixed(1)}%`,
        item.calc.bateuMeta ? 'BATEU META' : 'NÃO BATEU',
        item.calc.comissaoHojeFormula || `${item.calc.comissaoHojePercentual}%`,
        item.calc.comissaoHojeValor,
        item.calc.bonusMetaValor,
        item.calc.bonusFaturamentoValor,
        item.calc.portoSeguroValor,
        item.calc.portoSeguroAtivo ? 'SIM' : 'NÃO',
        item.calc.ajudaCustoValor,
        item.calc.comissaoPascValor,
        item.calc.comissaoMedicoValor,
        item.calc.comissaoPrefeituraValor,
        item.calc.valorAjusteManual,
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
        dadosComissoes.totalBonusMetaGeral,
        dadosComissoes.totalBonusFaturamentoGeral,
        dadosComissoes.totalPortoSeguroGeral,
        `${dadosComissoes.qtdPortoSeguroAtivo} ativos`,
        dadosComissoes.totalAjudaCustoGeral,
        dadosComissoes.lista.reduce((acc, it) => acc + it.calc.comissaoPascValor, 0),
        dadosComissoes.lista.reduce((acc, it) => acc + it.calc.comissaoMedicoValor, 0),
        dadosComissoes.lista.reduce((acc, it) => acc + it.calc.comissaoPrefeituraValor, 0),
        dadosComissoes.totalAjustesGeral,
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
        { wch: 22 },
        { wch: 18 },
        { wch: 18 },
        { wch: 16 },
        { wch: 18 },
        { wch: 18 },
        { wch: 20 },
        { wch: 18 },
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
        'Faturamento Atual (R$)',
        'Meta Mensal (R$)',
        '% Atingido',
        'Status Meta',
        'Porto Seguro (R$)',
        'Bônus Meta 1% (R$)',
        'Ajuda de Custo (R$)',
        'Outros Bônus (R$)',
        'Ajuste Manual (R$)',
        'TOTAL A PAGAR (R$)',
        'Observações',
      ];

      const linhas = dadosComissoes.lista.map((item) => [
        `"${item.unidade.replace(/"/g, '""')}"`,
        `"${(item.divisaoNome || 'Geral').replace(/"/g, '""')}"`,
        item.faturamentoAtual.toFixed(2).replace('.', ','),
        item.meta.toFixed(2).replace('.', ','),
        `${(item.calc.pctMeta * 100).toFixed(1)}%`,
        item.calc.bateuMeta ? 'BATEU META' : 'NÃO BATEU',
        item.calc.portoSeguroValor.toFixed(2).replace('.', ','),
        item.calc.bonusMetaValor.toFixed(2).replace('.', ','),
        item.calc.ajudaCustoValor.toFixed(2).replace('.', ','),
        item.calc.bonusFaturamentoValor.toFixed(2).replace('.', ','),
        item.calc.valorAjusteManual.toFixed(2).replace('.', ','),
        item.calc.valorFinal.toFixed(2).replace('.', ','),
        `"${(item.regra.observacao || '').replace(/"/g, '""')}"`,
      ]);

      const linhaTotal = [
        '"TOTAL GERAL"',
        '""',
        dadosFaturamento.totalFaturadoGeral.toFixed(2).replace('.', ','),
        dadosFaturamento.totalMetaGeral.toFixed(2).replace('.', ','),
        `${(dadosFaturamento.pctMetaGeral * 100).toFixed(1)}%`,
        `"${dadosComissoes.qtdUnidadesBonificadas} batidas"`,
        dadosComissoes.totalPortoSeguroGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalBonusMetaGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalAjudaCustoGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalBonusFaturamentoGeral.toFixed(2).replace('.', ','),
        dadosComissoes.totalAjustesGeral.toFixed(2).replace('.', ','),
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

  return (
    <div className="space-y-6">
      {/* FEEDBACK DE AÇÃO */}
      {feedbackMensagem && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between text-xs font-bold transition shadow-xs ${feedbackMensagem.tipo === 'sucesso'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
            }`}
        >
          <div className="flex items-center gap-2">
            {feedbackMensagem.tipo === 'sucesso' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600" />
            )}
            <span>{feedbackMensagem.texto}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMensagem(null)}
            className="p-1 text-gray-500 hover:text-gray-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* CABEÇALHO COM BREADCRUMB E AÇÕES */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#E5E8F0] shadow-xs">
        <div className="flex items-center gap-4">
          <Link
            to="/app/financeiro"
            className="p-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-gray-600 hover:bg-[#2952F3] hover:text-white hover:border-[#2952F3] transition shadow-xs cursor-pointer group"
            title="Voltar ao Painel Financeiro"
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

        {/* STATUS DE ARQUIVOS CARREGADOS */}
        <div className="flex flex-wrap items-center gap-2.5">
          {dadosFaturamento.isNovoModeloMesAtual && (
            <>
              {faturamentoMensalEnvelope && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate max-w-[140px]" title={faturamentoMensalEnvelope.nomeArquivoOrigem}>
                    {faturamentoMensalEnvelope.nomeArquivoOrigem || 'Fechamento Mensal'}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetarMes}
                    title="Limpar fechamento mensal deste mês"
                    className="ml-1 p-0.5 text-emerald-700 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {faturamentoDiarioEnvelope && faturamentoDiarioEnvelope.itens?.length > 0 && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-800">
                  <CalendarDays className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span
                    className="truncate max-w-[160px]"
                    title={`${dadosFaturamento.totalDiasComLancamentoDiario} dia(s) lançado(s): ${formatMoney(dadosFaturamento.totalDiarioGeral)}`}
                  >
                    {dadosFaturamento.totalDiasComLancamentoDiario} dia(s) ({formatMoney(dadosFaturamento.totalDiarioGeral)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setModalGerenciarDiasAberto(true)}
                    title="Visualizar lista de lançamentos diários"
                    className="ml-0.5 px-1 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 hover:bg-indigo-200 cursor-pointer"
                  >
                    Ver
                  </button>
                  <button
                    type="button"
                    onClick={handleLimparFaturamentoDiario}
                    title="Limpar todos os lançamentos diários deste mês"
                    className="p-0.5 text-indigo-700 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}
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
                  Faturamento Diário em Andamento ({dadosFaturamento.totalDiasComLancamentoDiario} dia(s) registrado(s))
                </h4>
                <p className="text-indigo-800 mt-0.5 leading-relaxed">
                  Os lançamentos diários somam atualmente <strong>{formatMoney(dadosFaturamento.totalDiarioGeral)}</strong> e estão abatendo progressivamente as metas de cada unidade. Você pode continuar importando novos dias ou importar a planilha mensal consolidada a qualquer momento.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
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

      {/* KPI CARDS CONSOLIDADOS DO MÊS */}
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

      {/* BARRA DE FILTROS E ALTERNÂNCIA DE VISÃO */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-3xl border border-[#E5E8F0] shadow-xs">
        {/* GRUPO DE FILTROS: UNIDADE, MÊS/ANO E RECARREGAR */}
        <div className="flex flex-wrap items-center gap-3">
          {/* CAMPO UNIFICADO E DIGITÁVEL DE SELEÇÃO POR UNIDADES */}
          <div className="relative min-w-[260px] sm:min-w-[320px]">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={termoBusca}
                onFocus={() => setDropdownUnidadesAberto(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  setTermoBusca(val);
                  setDropdownUnidadesAberto(true);
                  if (!val.trim()) {
                    setUnidadeFoco('todas');
                  }
                }}
                placeholder="Digite para buscar ou selecione a unidade..."
                className="w-full pl-9 pr-9 py-2.5 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
              />
              {termoBusca ? (
                <button
                  type="button"
                  onClick={() => {
                    setTermoBusca('');
                    setUnidadeFoco('todas');
                    setDropdownUnidadesAberto(false);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                  title="Limpar seleção"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDropdownUnidadesAberto((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                >
                  <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${dropdownUnidadesAberto ? 'rotate-90' : ''}`} />
                </button>
              )}
            </div>

            {/* LISTA SUSPENSA COM SUGESTÕES DIGITÁVEIS */}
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
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${unidadeFoco === 'todas' && !termoBusca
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
                    .filter((u) => !termoBusca || u.toLowerCase().includes(termoBusca.toLowerCase()))
                    .map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => {
                          setUnidadeFoco(u);
                          setTermoBusca(u);
                          setDropdownUnidadesAberto(false);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${unidadeFoco === u
                            ? 'bg-blue-50 text-[#2952F3]'
                            : 'text-gray-700 hover:bg-gray-50'
                          }`}
                      >
                        <div className="flex items-center gap-2">
                          <Building2 className="w-3.5 h-3.5 text-gray-400" />
                          <span>{u}</span>
                        </div>
                        {unidadeFoco === u && (
                          <CheckCircle2 className="w-4 h-4 text-[#2952F3]" />
                        )}
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>
      </div>
          {/* SELETOR DE MÊS E ANO */}
          <div className="flex items-center bg-gray-50 border border-gray-200 rounded-2xl p-1 shadow-xs">
            <select
              value={mesSelecionado}
              onChange={(e) => setMesSelecionado(Number(e.target.value))}
              className="bg-transparent text-xs sm:text-sm font-bold text-gray-800 px-3 py-1.5 focus:outline-none cursor-pointer"
            >
              {mesesNomes.map((nome, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {nome}
                </option>
              ))}
            </select>
            <select
              value={anoSelecionado}
              onChange={(e) => setAnoSelecionado(Number(e.target.value))}
              className="bg-transparent text-xs sm:text-sm font-bold text-gray-800 px-3 py-1.5 border-l border-gray-200 focus:outline-none cursor-pointer"
            >
              {anosDisponiveis.map((ano) => (
                <option key={ano} value={ano}>
                  {ano}
                </option>
              ))}
            </select>
          </div>

          {/* BOTÃO RECARREGAR */}
          <button
            type="button"
            onClick={carregarDados}
            disabled={carregando}
            className="p-2.5 rounded-2xl bg-white border border-gray-200 text-gray-600 hover:text-[#2952F3] hover:border-[#2952F3] transition shadow-xs cursor-pointer flex items-center gap-1.5 text-xs font-bold"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin text-[#2952F3]' : ''}`} />
            <span className="hidden sm:inline">Recarregar</span>
          </button>
        </div>

        {/* Abas de Modo de Visualização */}
        <div className="flex items-center bg-gray-100 p-1 rounded-2xl self-start xl:self-auto shrink-0">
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
                  <p className="text-xs text-gray-500">
                    Referência: {mesesNomes[mesSelecionado - 1]} de {anoSelecionado}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
                    <th className="py-2.5 px-3 text-right">Faturamento</th>
                    <th className="py-2.5 px-3 text-right bg-blue-50/40 text-blue-900" title="MÉDIA dos 4 períodos de referência">
                      Média Base
                    </th>
                    <th className="py-2.5 px-2 text-center">% Aumento</th>
                    <th className="py-2.5 px-3 text-right font-extrabold text-blue-800" title="Meta calculada: Média Base + (Média Base * % Aumento)">
                      Meta Mensal
                    </th>
                    <th className="py-2.5 px-3 text-right" title="Faltante ou Excedente da Meta">Diferença</th>
                    <th className="py-2.5 px-2 text-center">% Atingido</th>
                    <th className="py-2.5 px-2 text-center" title="Dias Úteis Restantes">Dias Rest.</th>
                    <th className="py-2.5 px-3 text-right" title="Meta Diária Restante">Meta Diária</th>
                    <th className="py-2.5 px-2 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {unidadesFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-gray-400 font-medium">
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
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${u.metaBatida
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                              >
                                {u.metaBatida ? (
                                  <>
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                    SIM
                                  </>
                                ) : (
                                  <>
                                    <XCircle className="w-3 h-3 text-amber-600" />
                                    NÃO
                                  </>
                                )}
                              </span>
                            )}
                          </td>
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
                          <td className="py-2.5 px-3 text-right font-bold text-[#2952F3] bg-blue-50/40 whitespace-nowrap">
                            {!u.temMeta ? (
                              <span className="text-gray-400">—</span>
                            ) : (
                              <div className="flex items-center justify-end gap-1">
                                <span>{formatMoney(u.mediaBase)}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUnidadeFiltroHistorico(u.unidade);
                                    setModalHistoricoReferenciaAberta(true);
                                  }}
                                  className="p-0.5 rounded text-blue-500 hover:text-blue-800 hover:bg-blue-100/80 transition cursor-pointer"
                                  title={`Ver faturamentos de referência de ${u.unidade} (M-1, M-2, M-3, Ano Ant)`}
                                  aria-label={`Ver faturamentos anteriores de ${u.unidade}`}
                                >
                                  <Info className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </td>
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
                          <td className="py-2.5 px-3 text-right font-extrabold text-blue-800 bg-blue-50/20 whitespace-nowrap">
                            {!u.temMeta ? (
                              <span className="text-gray-400 italic text-xs font-normal">Sem meta</span>
                            ) : (
                              formatMoney(u.meta)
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
                          <td className="py-2.5 px-2 text-center text-gray-600 font-medium whitespace-nowrap">
                            {!u.temMeta ? (
                              <span className="text-gray-400">—</span>
                            ) : (
                              `${u.diasRestantes}d`
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium whitespace-nowrap">
                            {!u.temMeta ? (
                              <span className="text-gray-400">—</span>
                            ) : u.metaBatida ? (
                              <span className="text-emerald-600 font-bold text-[10px]">
                                ALCANÇADA
                              </span>
                            ) : (
                              <span className="text-amber-700 font-bold text-xs">
                                {formatMoney(u.mediaDiariaNecessaria)}<span className="text-[10px] font-normal text-gray-500">/d</span>
                              </span>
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
                                  className="p-1 rounded-lg bg-gray-100 hover:bg-emerald-600 hover:text-white text-gray-700 transition cursor-pointer shadow-2xs"
                                  title="Editar faturamento e formas de pagamento da unidade"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setModalMetaAberta({
                                    unidadeNome: u.unidade,
                                    divisaoId: u.divisaoId,
                                    divisaoNome: u.divisaoNome,
                                    metaCalculada: u.meta,
                                    metaManual: currencyInputFormatter.format(u.meta || 0),
                                    pctAumento: (u.pctAumento * 100).toString(),
                                    diasUteis: u.diasUteis.toString(),
                                    faturamentoMesAnt: u.faturamentoMesAnt > 0 ? currencyInputFormatter.format(u.faturamentoMesAnt) : '',
                                    faturamentoAnoAnt: u.faturamentoAnoAnt > 0 ? currencyInputFormatter.format(u.faturamentoAnoAnt) : '',
                                    faturamentoMes2: u.faturamentoMes2 > 0 ? currencyInputFormatter.format(u.faturamentoMes2) : '',
                                    faturamentoMes3: u.faturamentoMes3 > 0 ? currencyInputFormatter.format(u.faturamentoMes3) : '',
                                    mediaBase: u.mediaBase,
                                  })
                                }
                                className="px-2 py-1 rounded-lg bg-gray-100 hover:bg-[#2952F3] hover:text-white text-gray-700 font-semibold text-[10px] transition cursor-pointer shadow-2xs"
                                title="Ajustar Meta / Dias Úteis"
                              >
                                Meta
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
                      <td className="py-3 px-3 text-right text-[#1E3A8A] text-xs sm:text-sm whitespace-nowrap">
                        {formatMoney(dadosFaturamento.totalFaturadoGeral)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-[#2952F3] bg-blue-100/60 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <span>{formatMoney(dadosFaturamento.totalMediaBaseGeral)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setUnidadeFiltroHistorico('');
                              setModalHistoricoReferenciaAberta(true);
                            }}
                            className="p-0.5 rounded text-blue-600 hover:text-blue-900 hover:bg-blue-200/60 transition cursor-pointer"
                            title="Ver faturamentos anteriores de todas as unidades"
                            aria-label="Ver faturamentos anteriores de todas as unidades"
                          >
                            <Info className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center text-gray-400">-</td>
                      <td className="py-3 px-3 text-right text-blue-900 font-extrabold text-xs sm:text-sm bg-blue-100/40 whitespace-nowrap">
                        {formatMoney(dadosFaturamento.totalMetaGeral)}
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
                      <td colSpan={3} className="py-3 px-3"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* MODO 2: CARDS DETALHADOS POR UNIDADE (EXIBIDO APÓS FILTRAGEM OU SELEÇÃO) */}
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
                Utilize o campo de busca acima para pesquisar pelo nome da unidade ou clique para selecionar na lista.
              </p>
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
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                          }`}
                      >
                        {u.metaBatida ? 'Meta Batida 🎉' : 'Meta em Aberto'}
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
                          className="inline-flex items-center gap-1 text-xs font-bold text-gray-600 hover:text-emerald-700 bg-gray-100 hover:bg-emerald-50 px-2.5 py-1 rounded-xl transition cursor-pointer"
                          title="Editar Valores"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Editar</span>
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

        {/* MODO 3: VISUALIZAÇÃO ESQUEMÁTICA DIÁRIA DO MÊS (EXIBIDO APÓS FILTRAGEM OU SELEÇÃO) */}
        {modoVisao === 'diario' && (
          !temFiltroUnidadeAtivo ? (
            <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2952F3] mx-auto mb-3">
                <Calendar className="w-7 h-7" />
              </div>
              <h3 className="text-base font-extrabold text-gray-900">
                Selecione ou busque uma unidade para visualizar as Metas Diárias
              </h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
                Escolha uma unidade no campo de pesquisa acima para analisar o desempenho diário detalhado de cada dia do mês.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {unidadesFiltradas.map((u) => (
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
                        className={`px-3 py-1 rounded-full text-xs font-bold ${u.metaBatida ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}
                      >
                        {u.metaBatida ? 'Meta Batida' : 'Meta Não Batida'}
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
                        <button
                          type="button"
                          onClick={() => {
                            setResultadoPreviaDiaria(null);
                            setErroPlanilhaDiaria(null);
                            setNomeArquivoDiarioCarregado('');
                            setModalImportacaoDiariaAberta(true);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shrink-0 transition cursor-pointer shadow-xs flex items-center gap-1.5 self-start sm:self-center"
                        >
                          <CalendarPlus className="w-4 h-4" />
                          <span>+ Importar Mais Dias</span>
                        </button>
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
                        <button
                          type="button"
                          onClick={() => {
                            setResultadoPreviaDiaria(null);
                            setErroPlanilhaDiaria(null);
                            setNomeArquivoDiarioCarregado('');
                            setModalImportacaoDiariaAberta(true);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-[#2952F3] hover:bg-blue-700 text-white font-bold text-xs shrink-0 transition cursor-pointer shadow-xs flex items-center gap-1.5 self-start sm:self-center"
                        >
                          <CalendarPlus className="w-4 h-4" />
                          <span>Importar Diário</span>
                        </button>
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
                            {dia.atingiuMetaDia ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Upload className="w-3 h-3 text-gray-300 opacity-0 group-hover:opacity-100 group-hover:text-indigo-600 transition" />
                            )}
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
              ))}
            </div>
          )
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
                  onClick={handleCopiarRegrasMesAnterior}
                  disabled={copiandoRegrasMesAnterior}
                  className="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 transition text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                  title="Copiar todas as regras de comissão configuradas no mês anterior para o mês atual (GAP 11)"
                >
                  <RefreshCw className={`w-4 h-4 text-indigo-600 ${copiandoRegrasMesAnterior ? 'animate-spin' : ''}`} />
                  <span>{copiandoRegrasMesAnterior ? 'Copiando...' : 'Copiar Mês Anterior'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportarComissoesExcel}
                  className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Exportar dados completos em formato Microsoft Excel (.xlsx)"
                >
                  <Download className="w-4 h-4 text-emerald-600" />
                  <span>Exportar Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportarComissoesCSV}
                  className="px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-[#2952F3] hover:bg-blue-100 transition text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Exportar dados em formato CSV para planilhas"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[#2952F3]" />
                  <span>Exportar CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleImprimirComissoes}
                  className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 transition text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Imprimir relatório de comissões"
                >
                  <Printer className="w-4 h-4 text-gray-500" />
                  <span className="hidden sm:inline">Imprimir</span>
                </button>
              </div>
            </div>

            {/* Banner com as Regras de Negócio Estabelecidas */}
            <div className="rounded-3xl bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-6 shadow-md relative overflow-hidden">
              <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-center gap-2 mb-3">
                  <div className="p-1 rounded-lg bg-white/20 text-white">
                    <HelpCircle className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-200">
                    Regras Oficiais NFSYSTEM — Resumo Salarial (Colunas M, N, O, P)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-2">
                  <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/10">
                    <div className="flex items-center gap-2 text-indigo-300 font-bold text-xs mb-1">
                      <Target className="w-4 h-4" />
                      <span>% Base Comissão ("Hoje")</span>
                    </div>
                    <p className="text-sm font-black text-white">Fórmulas & Faixas =SE(...)</p>
                    <p className="text-[11px] text-blue-200/80 mt-1 leading-tight">
                      Clique no badge "% Base" de qualquer unidade para inspecionar a fórmula e função de cálculo.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/10">
                    <div className="flex items-center gap-2 text-emerald-300 font-bold text-xs mb-1">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Porto Seguro (Garantia)</span>
                    </div>
                    <p className="text-sm font-black text-white">Piso R$ 2.500 ou Configurado</p>
                    <p className="text-[11px] text-blue-200/80 mt-1 leading-tight">
                      Garantido quando a meta não é batida ou o variável é inferior ao piso (desativável por unidade).
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/10">
                    <div className="flex items-center gap-2 text-amber-300 font-bold text-xs mb-1">
                      <Award className="w-4 h-4" />
                      <span>Bônus Meta & Faturamento</span>
                    </div>
                    <p className="text-sm font-black text-white">1% a 2% + Faixas (6k a 11k)</p>
                    <p className="text-[11px] text-blue-200/80 mt-1 leading-tight">
                      Premiação por faixas de faturamento: 6k (R$ 50), 7k (R$ 100) até 11k (R$ 500).
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/10">
                    <div className="flex items-center gap-2 text-purple-300 font-bold text-xs mb-1">
                      <Coins className="w-4 h-4" />
                      <span>Comissões Especiais</span>
                    </div>
                    <p className="text-sm font-black text-white">PASC, Médico, Prefeitura</p>
                    <p className="text-[11px] text-blue-200/80 mt-1 leading-tight">
                      Percentuais dedicados de 5% sobre bases corporativas e contratos de prefeituras.
                    </p>
                  </div>
                </div>
              </div>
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
                  <p className="text-[11px] font-semibold text-gray-400 mt-1">
                    {dadosComissoes.totalUnidadesComissao} unidades/divisões apuradas
                  </p>
                </div>
              </div>

              {/* Card 2: Comissão Hoje & Bônus de Meta */}
              <div className="p-5 rounded-3xl bg-white border border-emerald-100 shadow-xs hover:border-emerald-300 transition flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-gray-500">Comissão Hoje + Bônus Meta</span>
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
                    <span>Hoje: {formatMoney(dadosComissoes.totalComissaoHojeGeral)} | Meta: {formatMoney(dadosComissoes.totalBonusMetaGeral)}</span>
                  </p>
                </div>
              </div>

              {/* Card 3: Porto Seguro */}
              <div className="p-5 rounded-3xl bg-white border border-blue-100 shadow-xs hover:border-blue-300 transition flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-gray-500">Porto Seguro Acionado</span>
                  <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                </div>
                <div>
                  <h3 className="text-2xl font-black text-blue-700 tracking-tight">
                    {formatMoney(dadosComissoes.totalPortoSeguroGeral)}
                  </h3>
                  <p className="text-[11px] font-semibold text-gray-500 mt-1">
                    {dadosComissoes.qtdPortoSeguroAtivo} unidade(s) com garantia ativa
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
                        dadosComissoes.totalComissoesEspeciaisGeral +
                        dadosComissoes.totalAjustesGeral
                    )}
                  </h3>
                  <p className="text-[11px] font-semibold text-gray-500 mt-1">
                    Ajuda: {formatMoney(dadosComissoes.totalAjudaCustoGeral)} | Especiais: {formatMoney(dadosComissoes.totalComissoesEspeciaisGeral)}
                  </p>
                </div>
              </div>
            </div>

            {/* Barra de Filtros e Busca */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white p-4 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
              <div className="relative w-full md:w-80">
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

              {/* Pílulas de Filtro */}
              <div className="flex flex-wrap items-center gap-1.5 w-full md:w-auto">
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
                <button
                  type="button"
                  onClick={() => setFiltroComissao('bonificadas')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1 ${filtroComissao === 'bonificadas'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                    }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Meta Batida ({dadosComissoes.qtdUnidadesBonificadas})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroComissao('porto_seguro')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1 ${filtroComissao === 'porto_seguro'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
                    }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Porto Seguro ({dadosComissoes.qtdPortoSeguroAtivo})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroComissao('ajuda_custo')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1 ${filtroComissao === 'ajuda_custo'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200'
                    }`}
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>Ajuda de Custo</span>
                </button>
              </div>
            </div>

            {/* Tabela de Apuração de Comissões por Unidade */}
            <div className="rounded-3xl border border-[#E5E8F0] bg-white overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse table-auto">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-500">
                      <th className="py-2.5 px-2.5">Unidade</th>
                      <th className="py-2.5 px-1.5 text-center" title="Pacientes e Exames no mês (GAP 8)">Operac.</th>
                      <th className="py-2.5 px-2 text-right">Faturamento</th>
                      <th className="py-2.5 px-2 text-right">Meta</th>
                      <th className="py-2.5 px-1.5 text-center">Status</th>
                      <th className="py-2.5 px-1.5 text-center" title="Clique para inspecionar a fórmula/função da comissão">% Base</th>
                      <th className="py-2.5 px-2 text-right" title="Comissão Apurada Hoje">Comissão</th>
                      <th className="py-2.5 px-2 text-right">Bônus Meta</th>
                      <th className="py-2.5 px-2 text-right" title="Bônus por Faixa de Faturamento">Bônus Faixa</th>
                      <th className="py-2.5 px-2 text-right" title="Garantia de Porto Seguro">Porto Seg.</th>
                      <th className="py-2.5 px-2 text-right" title="Ajuda de Custo">Aj. Custo</th>
                      <th className="py-2.5 px-2 text-right" title="PASC, Médico e Prefeitura">Especiais</th>
                      <th className="py-2.5 px-2 text-right">Ajuste</th>
                      <th className="py-2.5 px-2.5 text-right" title="Previsão Salarial Total">Salário Total</th>
                      <th className="py-2.5 px-1.5 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs">
                    {comissoesFiltradas.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="py-12 text-center text-gray-400">
                          <Percent className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                          <p className="font-semibold text-gray-600">Nenhuma unidade encontrada com os filtros selecionados.</p>
                          <p className="text-[11px] text-gray-400 mt-1">Ajuste os termos de busca ou filtros acima.</p>
                        </td>
                      </tr>
                    ) : (
                      comissoesFiltradas.map((item) => {
                        const { calc } = item;
                        const somaEspeciais =
                          calc.comissaoPascValor + calc.comissaoMedicoValor + calc.comissaoPrefeituraValor;

                        return (
                          <tr
                            key={item.identificadorUnico}
                            className="hover:bg-blue-50/30 transition-colors group"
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
                                </div>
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

                            {/* Meta e Progresso */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {item.meta > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="font-semibold text-gray-700 text-xs">
                                    {formatMoney(item.meta)}
                                  </span>
                                  <span className="text-[10px] text-gray-400 mt-0.5">
                                    {formatPercent(calc.pctMeta)}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-gray-400 text-[11px]">Sem meta</span>
                              )}
                            </td>

                            {/* Status da Meta */}
                            <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                              {calc.bateuMeta ? (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                  <span>Batida</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-gray-100 text-gray-600 border border-gray-200">
                                  <ShieldCheck className="w-2.5 h-2.5 text-blue-500" />
                                  <span>Não Bat.</span>
                                </span>
                              )}
                            </td>

                            {/* % BASE COMISSÃO (COM BOTÃO CLICÁVEL DE FUNÇÃO DA COMISSÃO) */}
                            <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setPopoverFormulaAberta({
                                    unidadeNome: item.unidade,
                                    divisaoNome: item.divisaoNome,
                                    nomeColaborador: item.regra?.nomeColaborador,
                                    faturamentoAtual: item.faturamentoAtual,
                                    percentual: calc.comissaoHojePercentual,
                                    formula: calc.comissaoHojeFormula || `${calc.comissaoHojePercentual}%`,
                                    comissaoHojeValor: calc.comissaoHojeValor,
                                    bateuMeta: calc.bateuMeta,
                                  })
                                }
                                className="group/btn inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 transition cursor-pointer text-[10px] font-black shadow-2xs"
                                title="Clique para ver detalhes da fórmula e funções de cálculo da comissão"
                              >
                                <Target className="w-2.5 h-2.5 text-indigo-600 group-hover/btn:scale-110 transition-transform" />
                                <span>{calc.comissaoHojePercentual.toString().replace('.', ',')}%</span>
                              </button>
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

                            {/* Bônus Meta */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {calc.bonusMetaValor > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="font-bold text-emerald-700 text-xs">
                                    {formatMoney(calc.bonusMetaValor)}
                                  </span>
                                  <span className="text-[9px] text-emerald-600 font-bold">
                                    {calc.regraAplicada.bonusMetaPercentual}%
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

                            {/* Porto Seguro */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {calc.portoSeguroAtivo ? (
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

                            {/* Especiais (PASC / Médico / Prefeitura) */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {somaEspeciais > 0 ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="font-semibold text-teal-700 text-xs">
                                    {formatMoney(somaEspeciais)}
                                  </span>
                                  <span className="text-[9px] text-teal-600" title={[
                                    calc.comissaoPascValor > 0 ? `PASC ${formatMoney(calc.comissaoPascValor)}` : null,
                                    calc.comissaoMedicoValor > 0 ? `Méd ${formatMoney(calc.comissaoMedicoValor)}` : null,
                                    calc.comissaoPrefeituraValor > 0 ? `Pref ${formatMoney(calc.comissaoPrefeituraValor)}` : null,
                                  ].filter(Boolean).join(' | ')}>
                                    {[
                                      calc.comissaoPascValor > 0 ? `PASC` : null,
                                      calc.comissaoMedicoValor > 0 ? `Méd` : null,
                                      calc.comissaoPrefeituraValor > 0 ? `Pref` : null,
                                    ].filter(Boolean).join('+')}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-gray-300 font-semibold">—</span>
                              )}
                            </td>

                            {/* Ajuste Manual */}
                            <td className="py-2.5 px-2 text-right whitespace-nowrap">
                              {calc.valorAjusteManual !== 0 ? (
                                <span
                                  className={`font-semibold text-xs ${
                                    calc.valorAjusteManual > 0 ? 'text-emerald-700' : 'text-red-700'
                                  }`}
                                >
                                  {calc.valorAjusteManual > 0 ? `+${formatMoney(calc.valorAjusteManual)}` : formatMoney(calc.valorAjusteManual)}
                                </span>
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
                        );
                      })
                    )}
                  </tbody>

                  {/* Linha de Totais Gerais */}
                  {comissoesFiltradas.length > 0 && (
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
                        <td className="py-3 px-2 text-right text-gray-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.meta, 0))}
                        </td>
                        <td className="py-3 px-1.5 text-center text-emerald-700 whitespace-nowrap text-[11px]">
                          {comissoesFiltradas.filter((it) => it.calc.bateuMeta).length} bat.
                        </td>
                        <td className="py-3 px-1.5 text-center text-indigo-700 whitespace-nowrap">
                          —
                        </td>
                        <td className="py-3 px-2 text-right text-indigo-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.comissaoHojeValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-emerald-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.bonusMetaValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-amber-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.bonusFaturamentoValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-blue-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.portoSeguroValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-purple-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.ajudaCustoValor, 0))}
                        </td>
                        <td className="py-3 px-2 text-right text-teal-700 whitespace-nowrap">
                          {formatMoney(
                            comissoesFiltradas.reduce(
                              (acc, it) =>
                                acc +
                                it.calc.comissaoPascValor +
                                it.calc.comissaoMedicoValor +
                                it.calc.comissaoPrefeituraValor,
                              0
                            )
                          )}
                        </td>
                        <td className="py-3 px-2 text-right text-gray-700 whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.valorAjusteManual, 0))}
                        </td>
                        <td className="py-3 px-2.5 text-right text-sm text-[#2952F3] whitespace-nowrap">
                          {formatMoney(comissoesFiltradas.reduce((acc, it) => acc + it.calc.salarioPrevisaoTotal, 0))}
                        </td>
                        <td className="py-3 px-1.5 text-center text-gray-400">
                          —
                        </td>
                      </tr>
                    </tfoot>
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
                              {formatMoney(u.faturamentoMesAnt)}
                            </td>
                            <td className="py-3 px-4 text-right text-gray-600">
                              {formatMoney(u.faturamentoMes2)}
                            </td>
                            <td className="py-3 px-4 text-right text-gray-600">
                              {formatMoney(u.faturamentoMes3)}
                            </td>
                            <td className="py-3 px-4 text-right text-gray-500">
                              {formatMoney(u.faturamentoAnoAnt)}
                            </td>
                            <td className="py-3 px-4 text-right font-bold text-[#2952F3] bg-blue-50/30">
                              {formatMoney(u.mediaBase)}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setModalHistoricoReferenciaAberta(false);
                                  setModalMetaAberta({
                                    unidadeNome: u.unidade,
                                    metaCalculada: u.meta,
                                    metaManual: currencyInputFormatter.format(u.meta || 0),
                                    pctAumento: (u.pctAumento * 100).toString(),
                                    diasUteis: u.diasUteis.toString(),
                                    faturamentoMesAnt: u.faturamentoMesAnt > 0 ? currencyInputFormatter.format(u.faturamentoMesAnt) : '',
                                    faturamentoAnoAnt: u.faturamentoAnoAnt > 0 ? currencyInputFormatter.format(u.faturamentoAnoAnt) : '',
                                    faturamentoMes2: u.faturamentoMes2 > 0 ? currencyInputFormatter.format(u.faturamentoMes2) : '',
                                    faturamentoMes3: u.faturamentoMes3 > 0 ? currencyInputFormatter.format(u.faturamentoMes3) : '',
                                    mediaBase: u.mediaBase,
                                  });
                                }}
                                className="px-2.5 py-1 rounded-xl bg-gray-100 hover:bg-[#2952F3] hover:text-white text-gray-700 font-semibold text-[11px] transition cursor-pointer"
                                title="Ajustar Meta / Valores desta unidade"
                              >
                                Ajustar Meta
                              </button>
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
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    Faturamentos Históricos de Referência (R$)
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-gray-500 block mb-0.5">
                        Mês Anterior ({mesesNomes[dadosFaturamento.periodos.p1.mes - 1].slice(0, 3)})
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalMetaAberta.faturamentoMesAnt}
                        onChange={(e) => {
                          const novoVal = formatCurrencyMask(e.target.value);
                          const vAnt = parseCurrencyValue(novoVal);
                          const vAno = parseCurrencyValue(modalMetaAberta.faturamentoAnoAnt);
                          const v2 = parseCurrencyValue(modalMetaAberta.faturamentoMes2);
                          const v3 = parseCurrencyValue(modalMetaAberta.faturamentoMes3);
                          const { media } = calcularMediaReferenciaMeta(vAnt, vAno, v2, v3, false);
                          const pNum = parseFloat(modalMetaAberta.pctAumento) / 100;
                          const novaMeta = calcularMetaPelaFormula(media, !isNaN(pNum) ? pNum : 0);
                          setModalMetaAberta({
                            ...modalMetaAberta,
                            faturamentoMesAnt: novoVal,
                            mediaBase: media,
                            metaManual: novaMeta > 0 ? currencyInputFormatter.format(novaMeta) : modalMetaAberta.metaManual,
                          });
                        }}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-500 block mb-0.5">
                        Mês 2 ({mesesNomes[dadosFaturamento.periodos.p2.mes - 1].slice(0, 3)})
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalMetaAberta.faturamentoMes2}
                        onChange={(e) => {
                          const novoVal = formatCurrencyMask(e.target.value);
                          const vAnt = parseCurrencyValue(modalMetaAberta.faturamentoMesAnt);
                          const vAno = parseCurrencyValue(modalMetaAberta.faturamentoAnoAnt);
                          const v2 = parseCurrencyValue(novoVal);
                          const v3 = parseCurrencyValue(modalMetaAberta.faturamentoMes3);
                          const { media } = calcularMediaReferenciaMeta(vAnt, vAno, v2, v3, false);
                          const pNum = parseFloat(modalMetaAberta.pctAumento) / 100;
                          const novaMeta = calcularMetaPelaFormula(media, !isNaN(pNum) ? pNum : 0);
                          setModalMetaAberta({
                            ...modalMetaAberta,
                            faturamentoMes2: novoVal,
                            mediaBase: media,
                            metaManual: novaMeta > 0 ? currencyInputFormatter.format(novaMeta) : modalMetaAberta.metaManual,
                          });
                        }}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-500 block mb-0.5">
                        Mês 3 ({mesesNomes[dadosFaturamento.periodos.p3.mes - 1].slice(0, 3)})
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalMetaAberta.faturamentoMes3}
                        onChange={(e) => {
                          const novoVal = formatCurrencyMask(e.target.value);
                          const vAnt = parseCurrencyValue(modalMetaAberta.faturamentoMesAnt);
                          const vAno = parseCurrencyValue(modalMetaAberta.faturamentoAnoAnt);
                          const v2 = parseCurrencyValue(modalMetaAberta.faturamentoMes2);
                          const v3 = parseCurrencyValue(novoVal);
                          const { media } = calcularMediaReferenciaMeta(vAnt, vAno, v2, v3, false);
                          const pNum = parseFloat(modalMetaAberta.pctAumento) / 100;
                          const novaMeta = calcularMetaPelaFormula(media, !isNaN(pNum) ? pNum : 0);
                          setModalMetaAberta({
                            ...modalMetaAberta,
                            faturamentoMes3: novoVal,
                            mediaBase: media,
                            metaManual: novaMeta > 0 ? currencyInputFormatter.format(novaMeta) : modalMetaAberta.metaManual,
                          });
                        }}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-500 block mb-0.5">
                        Ano Anterior ({mesesNomes[dadosFaturamento.periodos.mesAnoAntNum - 1].slice(0, 3)}/{dadosFaturamento.periodos.anoAntNum})
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalMetaAberta.faturamentoAnoAnt}
                        onChange={(e) => {
                          const novoVal = formatCurrencyMask(e.target.value);
                          const vAnt = parseCurrencyValue(modalMetaAberta.faturamentoMesAnt);
                          const vAno = parseCurrencyValue(novoVal);
                          const v2 = parseCurrencyValue(modalMetaAberta.faturamentoMes2);
                          const v3 = parseCurrencyValue(modalMetaAberta.faturamentoMes3);
                          const { media } = calcularMediaReferenciaMeta(vAnt, vAno, v2, v3, false);
                          const pNum = parseFloat(modalMetaAberta.pctAumento) / 100;
                          const novaMeta = calcularMetaPelaFormula(media, !isNaN(pNum) ? pNum : 0);
                          setModalMetaAberta({
                            ...modalMetaAberta,
                            faturamentoAnoAnt: novoVal,
                            mediaBase: media,
                            metaManual: novaMeta > 0 ? currencyInputFormatter.format(novaMeta) : modalMetaAberta.metaManual,
                          });
                        }}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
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
                      type="number"
                      step="0.1"
                      value={modalMetaAberta.pctAumento}
                      onChange={(e) => {
                        const novoPctStr = e.target.value;
                        const pNum = parseFloat(novoPctStr) / 100;
                        const media = modalMetaAberta.mediaBase;
                        const novaMeta = calcularMetaPelaFormula(media, !isNaN(pNum) ? pNum : 0);
                        setModalMetaAberta({
                          ...modalMetaAberta,
                          pctAumento: novoPctStr,
                          metaManual: novaMeta > 0 ? currencyInputFormatter.format(novaMeta) : modalMetaAberta.metaManual,
                        });
                      }}
                      placeholder="Ex: 5 para +5%"
                      className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                    />
                  </div>
                  <span className="text-[10px] text-gray-400 mt-1 block">
                    Aplica-se diretamente sobre a média aritmética ({formatMoney(modalMetaAberta.mediaBase)}).
                  </span>
                </div>

                {/* Meta Manual Fixa */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Meta Mensal Estabelecida (R$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 select-none pointer-events-none">
                      R$
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={modalMetaAberta.metaManual}
                      onChange={(e) => {
                        const novoValorStr = formatCurrencyMask(e.target.value);
                        const valNum = parseCurrencyValue(novoValorStr);
                        const media = modalMetaAberta.mediaBase;
                        let novoPct = '';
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
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                    />
                  </div>
                  <span className="text-[10px] text-gray-400 mt-1 block">
                    Valor final em R$ estabelecido como meta mensal para esta unidade.
                  </span>
                </div>

                {/* Dias Úteis */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Dias Úteis de Funcionamento
                  </label>
                  <input
                    type="number"
                    value={modalMetaAberta.diasUteis}
                    onChange={(e) =>
                      setModalMetaAberta({ ...modalMetaAberta, diasUteis: e.target.value })
                    }
                    placeholder="Ex: 21"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                  />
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
                    const pNum = parseFloat(modalMetaAberta.pctAumento) / 100;
                    const dNum = parseInt(modalMetaAberta.diasUteis, 10);
                    const vAnt = parseCurrencyValue(modalMetaAberta.faturamentoMesAnt);
                    const vAno = parseCurrencyValue(modalMetaAberta.faturamentoAnoAnt);
                    const v2 = parseCurrencyValue(modalMetaAberta.faturamentoMes2);
                    const v3 = parseCurrencyValue(modalMetaAberta.faturamentoMes3);
                    salvarMetaConfig(
                      modalMetaAberta.unidadeNome,
                      mNum > 0 ? mNum : undefined,
                      !isNaN(pNum) ? pNum : undefined,
                      !isNaN(dNum) ? dNum : undefined,
                      vAnt > 0 ? vAnt : undefined,
                      vAno > 0 ? vAno : undefined,
                      v2 > 0 ? v2 : undefined,
                      v3 > 0 ? v3 : undefined,
                      modalMetaAberta.divisaoId,
                      modalMetaAberta.divisaoNome
                    );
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

        {/* MODAL DE AJUSTE RÁPIDO DE FATURAMENTO DA UNIDADE */}
        {modalAjusteUnidadeAberta && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-xl border border-gray-100 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
                    <Edit3 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">
                      Ajustar Faturamento
                    </h3>
                    <p className="text-xs text-gray-500 flex items-center gap-1.5 flex-wrap">
                      <span>Unidade:</span>
                      <strong className="text-gray-900">{modalAjusteUnidadeAberta.unidadeNome}</strong>
                      {modalAjusteUnidadeAberta.divisaoNome && (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          <Users className="w-3 h-3 text-indigo-600" />
                          <span>{modalAjusteUnidadeAberta.divisaoNome}</span>
                        </span>
                      )}
                      <span>({mesesNomes[mesSelecionado - 1]}/{anoSelecionado})</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalAjusteUnidadeAberta(null)}
                  className="text-gray-400 hover:text-gray-600 cursor-pointer p-1"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Valor Total Faturado (R$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
                      R$
                    </span>
                    <input
                      type="text"
                      readOnly
                      tabIndex={-1}
                      value={modalAjusteUnidadeAberta.total || '0,00'}
                      placeholder="0,00"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-100/90 text-sm font-extrabold text-gray-900 cursor-not-allowed select-none shadow-inner"
                      title="O valor total é a soma dos 5 meios de faturamento abaixo e não é editável diretamente."
                    />
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-bold text-gray-700 block mb-2 uppercase tracking-wide">
                    Meios de Faturamento (5 Formas)
                  </span>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Dinheiro (Espécie)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalAjusteUnidadeAberta.dinheiro}
                        onChange={(e) => handleAtualizarFormaPagamentoAjuste('dinheiro', e.target.value)}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Pix
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalAjusteUnidadeAberta.pix}
                        onChange={(e) => handleAtualizarFormaPagamentoAjuste('pix', e.target.value)}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Cartão de Débito
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalAjusteUnidadeAberta.debito}
                        onChange={(e) => handleAtualizarFormaPagamentoAjuste('debito', e.target.value)}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Cartão de Crédito
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalAjusteUnidadeAberta.credito}
                        onChange={(e) => handleAtualizarFormaPagamentoAjuste('credito', e.target.value)}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="block font-bold text-gray-700 mb-1 flex items-center justify-between">
                        <span>Outros (Convênios, Cheques, Outras Maneiras)</span>
                        <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          Outros Meios
                        </span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={modalAjusteUnidadeAberta.outros}
                        onChange={(e) => handleAtualizarFormaPagamentoAjuste('outros', e.target.value)}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <p className="text-[10px] text-gray-500 mt-1">
                        Valores recebidos por outros meios (convênios, faturado a prazo, depósitos, transferências, etc.).
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-blue-50/80 border border-blue-100 flex items-center gap-2 text-[11px] text-blue-900">
                  <Info className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    O <strong>Valor Total Faturado</strong> é a soma exata dos 5 meios acima e se atualiza automaticamente a cada alteração.
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalAjusteUnidadeAberta(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSalvarAjusteUnidade}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Salvar Faturamento</span>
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
                            Nenhuma unidade encontrada com os filtros selecionados.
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
                Fórmula / Função Aplicada ("COMISSÃO HOJE")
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
              <div className="flex items-center justify-between">
                <span className="text-gray-600 font-semibold">% Apurado pela Função:</span>
                <span className="font-black text-indigo-700 bg-white px-2 py-0.5 rounded-lg border border-indigo-200">
                  {popoverFormulaAberta.percentual.toString().replace('.', ',')}%
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-indigo-200/60">
                <span className="font-black text-indigo-900 uppercase text-[11px]">
                  Total Comissão Hoje (Pessoal):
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
      {modalComissaoAberta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl p-6 shadow-xl border border-gray-100 space-y-4">
            {/* Cabeçalho */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Regras de Comissão NFSYSTEM
                  </h3>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-xs font-black text-[#2952F3]">
                      {modalComissaoAberta.unidadeNome}
                    </span>
                    {modalComissaoAberta.divisaoNome && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                        {modalComissaoAberta.divisaoNome}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalComissaoAberta(null)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-xl hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumo do Desempenho no Mês */}
            <div className="grid grid-cols-3 gap-2.5 p-3.5 bg-gray-50 rounded-2xl border border-gray-100 text-center">
              <div>
                <span className="text-[10px] font-bold uppercase text-gray-500">Faturamento</span>
                <p className="text-xs font-black text-gray-900 mt-0.5">
                  {formatMoney(modalComissaoAberta.faturamentoAtual)}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-gray-500">Meta Estabelecida</span>
                <p className="text-xs font-black text-gray-900 mt-0.5">
                  {formatMoney(modalComissaoAberta.meta)}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-gray-500">Status</span>
                <div className="mt-0.5">
                  {modalComissaoAberta.metaBatida ? (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                      Meta Batida 🎯
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800">
                      Não Batida 🛡️
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Abas de Navegação Interna do Modal */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-gray-100 rounded-2xl">
              {[
                { id: 'salario', label: '1. Salário Base' },
                { id: 'comissaoHoje', label: '2. Base ("Hoje")' },
                { id: 'bonus', label: '3. Bônus Meta & Faixas' },
                { id: 'portoSeguro', label: '4. Porto Seguro & Ajuda' },
                { id: 'especiais', label: '5. Especiais (PASC/Méd/Pref)' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setModalComissaoAberta((prev) =>
                      prev ? { ...prev, abaAtiva: tab.id as any } : null
                    )
                  }
                  className={`flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold transition cursor-pointer text-center ${
                    (modalComissaoAberta.abaAtiva || 'salario') === tab.id
                      ? 'bg-white text-[#2952F3] shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* CONTEÚDO DAS ABAS */}
            <div className="space-y-4 text-xs min-h-[220px]">
              {/* ABA 1: SALÁRIO BASE */}
              {(modalComissaoAberta.abaAtiva || 'salario') === 'salario' && (
                <div className="space-y-4 animate-in fade-in duration-150 py-2">
                  <div className="p-4 bg-blue-50/70 border border-blue-100 rounded-2xl flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-blue-600 text-white shrink-0 shadow-2xs">
                      <Coins className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-blue-950">Base Salarial Fixa da Unidade</h4>
                      <p className="text-[11px] text-blue-800 mt-0.5">
                        Configure o salário base fixo contratual da unidade para acompanhamento gerencial e composição da folha de pagamento.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-800 text-xs mb-1.5">
                      Salário Base Contratual (R$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-gray-400 text-xs">R$</span>
                      <input
                        type="number"
                        step="50"
                        value={modalComissaoAberta.salarioBase}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, salarioBase: e.target.value } : null
                          )
                        }
                        className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-gray-200 focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/20 outline-hidden font-extrabold text-sm text-gray-900"
                        placeholder="1412.00"
                      />
                    </div>
                    <span className="text-[11px] text-gray-500 mt-1 block">
                      Salário base fixo contratual da carteira (para contraste com as parcelas e bônus variáveis).
                    </span>
                  </div>
                </div>
              )}

              {/* ABA 2: % BASE COMISSÃO / COMISSÃO HOJE COM FÓRMULAS E FAIXAS DINÂMICAS */}
              {modalComissaoAberta.abaAtiva === 'comissaoHoje' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-2xl">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-indigo-950 text-xs flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        Configuração de Fórmulas e Faixas Condicionais
                      </span>
                      <span className="text-[10px] font-bold text-indigo-700 bg-white px-2 py-0.5 rounded-md border border-indigo-200">
                        O sistema gera a fórmula automaticamente
                      </span>
                    </div>
                    <p className="text-[11px] text-indigo-800 mb-2">
                      Você não precisa escrever códigos ou fórmulas manuais: basta adicionar as faixas de faturamento e o valor numérico ganho pela unidade que é somado diretamente ao total.
                    </p>
                    {modalComissaoAberta.comissaoHojeFaixas.length > 0 && (
                      <div className="flex items-center justify-end pt-1 border-t border-indigo-200/50">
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
                          className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-600 text-[11px] font-bold hover:bg-gray-100 cursor-pointer transition shadow-2xs"
                        >
                          Limpar Faixas
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Lista de Faixas Condicionais da Base */}
                  <div className="space-y-2">
                    <label className="block font-bold text-gray-800 text-xs">
                      Faixas Condicionais de Base
                    </label>

                    {modalComissaoAberta.comissaoHojeFaixas.length === 0 ? (
                      <div className="p-3 text-center rounded-2xl border border-dashed border-gray-200 text-gray-400 bg-gray-50/50">
                        Nenhuma faixa condicional adicionada ainda. Clique no botão abaixo para adicionar.
                      </div>
                    ) : (
                      modalComissaoAberta.comissaoHojeFaixas.map((fx, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-2.5 bg-gray-50 rounded-2xl border border-gray-200 text-xs"
                        >
                          <select
                            value={fx.operador || 'maior_igual'}
                            onChange={(e) => {
                              const op = e.target.value as 'maior_igual' | 'menor';
                              const novas = [...modalComissaoAberta.comissaoHojeFaixas];
                              novas[idx] = { ...novas[idx], operador: op };
                              const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0, false);
                              setModalComissaoAberta((prev) =>
                                prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-xl border border-gray-300 font-bold bg-white text-gray-800 text-xs focus:outline-hidden focus:border-indigo-500 cursor-pointer shadow-2xs shrink-0"
                          >
                            <option value="maior_igual">Se passar de R$</option>
                            <option value="menor">Se tiver abaixo de R$</option>
                          </select>
                          <input
                            type="number"
                            step="500"
                            value={fx.faturamentoMin}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              const novas = [...modalComissaoAberta.comissaoHojeFaixas];
                              novas[idx] = { ...novas[idx], faturamentoMin: val };
                              const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0, false);
                              setModalComissaoAberta((prev) =>
                                prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                              );
                            }}
                            className="w-28 px-2.5 py-1.5 rounded-xl border border-gray-300 font-bold bg-white text-gray-900 focus:outline-hidden focus:border-indigo-500"
                            placeholder={fx.operador === 'menor' ? '6000' : '10000'}
                          />
                          <span className="font-bold text-gray-600 shrink-0">ganha R$</span>
                          <div className="relative w-28">
                            <input
                              type="number"
                              step="50"
                              value={fx.percentual}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                const novas = [...modalComissaoAberta.comissaoHojeFaixas];
                                novas[idx] = { ...novas[idx], percentual: val };
                                const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0, false);
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                                );
                              }}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-gray-300 font-bold bg-white text-gray-900 focus:outline-hidden focus:border-indigo-500 text-right"
                              placeholder={fx.operador === 'menor' ? '0' : '400'}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const novas = modalComissaoAberta.comissaoHojeFaixas.filter((_, i) => i !== idx);
                              const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0, false);
                              setModalComissaoAberta((prev) =>
                                prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                              );
                            }}
                            className="p-1.5 rounded-xl text-red-500 hover:bg-red-50 transition cursor-pointer ml-auto"
                            title="Excluir faixa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const faixas = modalComissaoAberta.comissaoHojeFaixas;
                        const ult = faixas[faixas.length - 1];
                        const novoMin = ult ? Math.max(0, ult.faturamentoMin - 2000) : 10000;
                        const novoVal = ult ? Math.max(0, ult.percentual - 100) : 400;
                        const novas = [...faixas, { faturamentoMin: novoMin, percentual: novoVal, operador: 'maior_igual' as const }];
                        const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0, false);
                        setModalComissaoAberta((prev) =>
                          prev ? { ...prev, comissaoHojeFaixas: novas, comissaoHojeFormula: formula } : null
                        );
                      }}
                      className="w-full py-2.5 px-3 rounded-2xl border-2 border-dashed border-[#2952F3]/40 hover:border-[#2952F3] text-[#2952F3] font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-blue-50/50 transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar Faixa Condicional</span>
                    </button>
                  </div>

                  {/* Valor Base Padrão (Abaixo da menor faixa) */}
                  <div className="flex items-center justify-between p-3 bg-gray-50 rounded-2xl border border-gray-200">
                    <div>
                      <span className="font-bold text-gray-800 block text-xs">
                        Valor Base Padrão (se não atingir as faixas acima)
                      </span>
                      <span className="text-[11px] text-gray-500">
                        Valor numérico somado ao total quando o faturamento estiver abaixo da menor faixa condicional.
                      </span>
                    </div>
                    <div className="relative w-28">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-gray-400 text-xs">R$</span>
                      <input
                        type="number"
                        step="50"
                        value={modalComissaoAberta.comissaoHojePercentual}
                        onChange={(e) => {
                          const val = e.target.value;
                          const formula = gerarFormulaExcelSe(modalComissaoAberta.comissaoHojeFaixas, parseFloat(val) || 0, false);
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, comissaoHojePercentual: val, comissaoHojeFormula: formula } : null
                          );
                        }}
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-gray-300 font-bold bg-white text-gray-900 text-right"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ABA 3: BÔNUS DE META BATIDA COM FAIXAS DINÂMICAS E BÔNUS DE FATURAMENTO */}
              {modalComissaoAberta.abaAtiva === 'bonus' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="p-3 bg-emerald-50/70 border border-emerald-100 rounded-2xl">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-emerald-600" />
                        Bônus de Meta Batida (% sobre Faturamento)
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                        Fórmula Automática
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-800">
                      Defina as faixas de percentual de bônus ganho sobre o faturamento. O sistema constrói a regra condicional automaticamente.
                    </p>
                    {modalComissaoAberta.bonusMetaFaixas.length > 0 && (
                      <div className="flex items-center justify-end pt-1 border-t border-emerald-200/50">
                        <button
                          type="button"
                          onClick={() => {
                            setModalComissaoAberta((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    bonusMetaFaixas: [],
                                    bonusMetaPercentual: '1.0',
                                    bonusMetaFormula: '',
                                  }
                                : null
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-gray-600 text-[11px] font-bold hover:bg-gray-100 cursor-pointer transition shadow-2xs"
                        >
                          Limpar Faixas
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Faixas Condicionais de Bônus de Meta */}
                  <div className="space-y-2">
                    <label className="block font-bold text-gray-800 text-xs">
                      Faixas Condicionais de Bônus de Meta
                    </label>

                    {modalComissaoAberta.bonusMetaFaixas.length === 0 ? (
                      <div className="p-3 text-center rounded-2xl border border-dashed border-gray-200 text-gray-400 bg-gray-50/50">
                        Nenhuma faixa condicional adicionada para Bônus de Meta.
                      </div>
                    ) : (
                      modalComissaoAberta.bonusMetaFaixas.map((fx, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-2.5 bg-gray-50 rounded-2xl border border-gray-200 text-xs"
                        >
                          <span className="font-bold text-gray-600 shrink-0">Se passar de R$</span>
                          <input
                            type="number"
                            step="500"
                            value={fx.faturamentoMin}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              const novas = [...modalComissaoAberta.bonusMetaFaixas];
                              novas[idx] = { ...novas[idx], faturamentoMin: val };
                              const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0);
                              setModalComissaoAberta((prev) =>
                                prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                              );
                            }}
                            className="w-28 px-2.5 py-1.5 rounded-xl border border-gray-300 font-bold bg-white text-gray-900 focus:outline-hidden focus:border-emerald-500"
                            placeholder="10000"
                          />
                          <span className="font-bold text-gray-600 shrink-0">bônus de meta é</span>
                          <div className="relative w-24">
                            <input
                              type="number"
                              step="0.1"
                              value={fx.percentual}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                const novas = [...modalComissaoAberta.bonusMetaFaixas];
                                novas[idx] = { ...novas[idx], percentual: val };
                                const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0);
                                setModalComissaoAberta((prev) =>
                                  prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                                );
                              }}
                              className="w-full px-2.5 py-1.5 pr-6 rounded-xl border border-gray-300 font-bold bg-white text-gray-900 focus:outline-hidden focus:border-emerald-500"
                              placeholder="2"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 font-bold text-gray-400 text-xs">%</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const novas = modalComissaoAberta.bonusMetaFaixas.filter((_, i) => i !== idx);
                              const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0);
                              setModalComissaoAberta((prev) =>
                                prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                              );
                            }}
                            className="p-1.5 rounded-xl text-red-500 hover:bg-red-50 transition cursor-pointer ml-auto"
                            title="Excluir faixa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const faixas = modalComissaoAberta.bonusMetaFaixas;
                        const ult = faixas[faixas.length - 1];
                        const novoMin = ult ? Math.max(0, ult.faturamentoMin - 2000) : 10000;
                        const novoPct = ult ? Math.max(0.5, ult.percentual - 0.5) : 2.0;
                        const novas = [...faixas, { faturamentoMin: novoMin, percentual: novoPct }];
                        const formula = gerarFormulaExcelSe(novas, parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0);
                        setModalComissaoAberta((prev) =>
                          prev ? { ...prev, bonusMetaFaixas: novas, bonusMetaFormula: formula } : null
                        );
                      }}
                      className="w-full py-2.5 px-3 rounded-2xl border-2 border-dashed border-emerald-500/40 hover:border-emerald-600 text-emerald-700 font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-emerald-50/50 transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Adicionar Faixa Condicional</span>
                    </button>
                  </div>

                  {/* Bônus de Meta Padrão */}
                  <div className="flex items-center justify-between p-3 bg-gray-50 rounded-2xl border border-gray-200">
                    <div>
                      <span className="font-bold text-gray-800 block text-xs">
                        Bônus de Meta Padrão (% sobre faturamento ao bater a meta)
                      </span>
                      <span className="text-[11px] text-gray-500">
                        Percentual base concedido ao bater a meta se não atingir as faixas condicionais superiores.
                      </span>
                    </div>
                    <div className="relative w-24">
                      <input
                        type="number"
                        step="0.1"
                        value={modalComissaoAberta.bonusMetaPercentual}
                        onChange={(e) => {
                          const val = e.target.value;
                          const formula = gerarFormulaExcelSe(modalComissaoAberta.bonusMetaFaixas, parseFloat(val) || 0);
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, bonusMetaPercentual: val, bonusMetaFormula: formula } : null
                          );
                        }}
                        className="w-full px-2.5 py-1.5 pr-6 rounded-xl border border-gray-300 font-bold bg-white text-gray-900 text-right"
                        placeholder="1.0"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 font-bold text-gray-400 text-xs">%</span>
                    </div>
                  </div>

                  {/* Premiação progressiva por faturamento (6k a 11k) */}
                  <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2 mt-2">
                    <label className="font-bold text-amber-900 flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={modalComissaoAberta.usarFaixasBonusFaturamento}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, usarFaixasBonusFaturamento: e.target.checked } : null
                          )
                        }
                        className="rounded text-amber-600 focus:ring-amber-500"
                      />
                      <span>Adicionar Tabela de Faixas NFSYSTEM em R$ (6k a 11k)</span>
                    </label>
                    <p className="text-[11px] text-amber-800">
                      Premiação fixa adicional por faturamento: ≥ 11k (R$ 500) | ≥ 10k (R$ 400) | ≥ 9k (R$ 300) | ≥ 8k (R$ 200) | ≥ 7k (R$ 100) | ≥ 6k (R$ 50).
                    </p>
                  </div>

                  {!modalComissaoAberta.usarFaixasBonusFaturamento && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">
                          Outros Bônus / Campanha (R$)
                        </label>
                        <input
                          type="number"
                          step="50"
                          value={modalComissaoAberta.bonusFaturamentoValor}
                          onChange={(e) =>
                            setModalComissaoAberta((prev) =>
                              prev ? { ...prev, bonusFaturamentoValor: e.target.value } : null
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3] outline-hidden font-bold"
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">
                          Threshold / Faturamento Mínimo (R$)
                        </label>
                        <input
                          type="number"
                          step="500"
                          value={modalComissaoAberta.bonusFaturamentoThreshold}
                          onChange={(e) =>
                            setModalComissaoAberta((prev) =>
                              prev ? { ...prev, bonusFaturamentoThreshold: e.target.value } : null
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3] outline-hidden font-bold"
                          placeholder="0"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ABA 4: PORTO SEGURO & AJUDA DE CUSTO */}
              {modalComissaoAberta.abaAtiva === 'portoSeguro' && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-2xl flex items-center justify-between">
                    <div>
                      <span className="font-bold text-blue-900 block">
                        Garantia Mínima "Porto Seguro"
                      </span>
                      <span className="text-[11px] text-blue-700">
                        Marque se esta unidade NÃO deve ter piso garantido (GAP 6).
                      </span>
                    </div>
                    <label className="flex items-center gap-1.5 font-bold text-blue-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={modalComissaoAberta.desativarPortoSeguro}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, desativarPortoSeguro: e.target.checked } : null
                          )
                        }
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span>Desativar</span>
                    </label>
                  </div>

                  {!modalComissaoAberta.desativarPortoSeguro && (
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Valor do Porto Seguro (R$)
                      </label>
                      <input
                        type="number"
                        step="50"
                        value={modalComissaoAberta.portoSeguro}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, portoSeguro: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3] outline-hidden font-bold"
                        placeholder="2500"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Ajuda de Custo Fixa (R$)
                      </label>
                      <input
                        type="number"
                        step="50"
                        value={modalComissaoAberta.ajudaCusto}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, ajudaCusto: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3] outline-hidden font-bold"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Ajuste Manual / Correção (R$)
                      </label>
                      <input
                        type="number"
                        step="10"
                        value={modalComissaoAberta.valorAjusteManual}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, valorAjusteManual: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3] outline-hidden font-bold"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ABA 5: ESPECIAIS (PASC, MÉDICO, PREFEITURA) */}
              {modalComissaoAberta.abaAtiva === 'especiais' && (
                <div className="space-y-3 animate-in fade-in duration-150">
                  <p className="text-[11px] text-gray-500">
                    Comissões corporativas específicas das colunas M, N, O e P da planilha NFSYSTEM (GAPs 2, 3 e 4).
                  </p>

                  {/* PASC */}
                  <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-2xl border border-gray-200">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Comissão PASC (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={modalComissaoAberta.comissaoPascPercentual}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, comissaoPascPercentual: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                        placeholder="5.0"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Base PASC (R$)
                      </label>
                      <input
                        type="number"
                        step="100"
                        value={modalComissaoAberta.comissaoPascBase}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, comissaoPascBase: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {/* Médico */}
                  <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-2xl border border-gray-200">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Comissão Médico (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={modalComissaoAberta.comissaoMedicoPercentual}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, comissaoMedicoPercentual: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                        placeholder="5.0"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Base Médico (R$)
                      </label>
                      <input
                        type="number"
                        step="100"
                        value={modalComissaoAberta.comissaoMedicoBase}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, comissaoMedicoBase: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {/* Prefeitura */}
                  <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-2xl border border-gray-200">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Comissão Prefeitura (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={modalComissaoAberta.comissaoPrefeituraPercentual}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, comissaoPrefeituraPercentual: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                        placeholder="5.0"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Base Prefeitura (R$)
                      </label>
                      <input
                        type="number"
                        step="100"
                        value={modalComissaoAberta.comissaoPrefeituraBase}
                        onChange={(e) =>
                          setModalComissaoAberta((prev) =>
                            prev ? { ...prev, comissaoPrefeituraBase: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Simulação em Tempo Real — RESUMO SALARIAL (Colunas M, N, O, P da Planilha NFSYSTEM) */}
            {(() => {
              const ps = modalComissaoAberta.desativarPortoSeguro
                ? 0
                : parseFloat(modalComissaoAberta.portoSeguro) || 0;
              const ac = parseFloat(modalComissaoAberta.ajudaCusto) || 0;
              const bmp = parseFloat(modalComissaoAberta.bonusMetaPercentual) || 0;
              const ob = parseFloat(modalComissaoAberta.bonusFaturamentoValor) || 0;
              const th = parseFloat(modalComissaoAberta.bonusFaturamentoThreshold) || 0;
              const aj = parseFloat(modalComissaoAberta.valorAjusteManual) || 0;
              const pctH = parseFloat(modalComissaoAberta.comissaoHojePercentual) || 0;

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
                  portoSeguroValor: ps,
                  desativarPortoSeguro: modalComissaoAberta.desativarPortoSeguro,
                  ajudaCustoValor: ac,
                  bonusMetaPercentual: bmp,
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
                  comissaoPascPercentual: parseFloat(modalComissaoAberta.comissaoPascPercentual) || 0,
                  comissaoPascBase: parseFloat(modalComissaoAberta.comissaoPascBase) || 0,
                  comissaoMedicoPercentual: parseFloat(modalComissaoAberta.comissaoMedicoPercentual) || 0,
                  comissaoMedicoBase: parseFloat(modalComissaoAberta.comissaoMedicoBase) || 0,
                  comissaoPrefeituraPercentual:
                    parseFloat(modalComissaoAberta.comissaoPrefeituraPercentual) || 0,
                  comissaoPrefeituraBase: parseFloat(modalComissaoAberta.comissaoPrefeituraBase) || 0,
                  valorAjusteManual: aj,
                }
              );

              return (
                <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-blue-700 tracking-wider">
                      Resumo Salarial Apurado (Colunas M, N, O, P)
                    </span>
                    <span className="text-base font-black text-[#2952F3]">
                      Previsão: {formatMoney(simulacaoCalc.salarioPrevisaoTotal)}
                    </span>
                  </div>
                  <div className="text-[11px] text-blue-900 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-blue-200/60">
                    <div>
                      <span className="text-gray-500 block text-[10px]">Comissão Hoje:</span>
                      <span className="font-bold">{formatMoney(simulacaoCalc.comissaoHojeValor)}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 block text-[10px]">Bônus Meta:</span>
                      <span className="font-bold">{formatMoney(simulacaoCalc.bonusMetaValor)}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 block text-[10px]">Bônus Faixa Fat:</span>
                      <span className="font-bold">{formatMoney(simulacaoCalc.bonusFaturamentoValor)}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 block text-[10px]">Porto Seguro:</span>
                      <span className="font-bold">
                        {simulacaoCalc.portoSeguroAtivo
                          ? formatMoney(simulacaoCalc.portoSeguroValor)
                          : 'Inativo'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Rodapé / Ações */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setModalComissaoAberta(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSalvarRegraComissao}
                disabled={salvandoComissao}
                className="px-5 py-2.5 rounded-xl bg-[#2952F3] text-white text-xs font-bold hover:bg-blue-700 transition cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{salvandoComissao ? 'Salvando...' : 'Salvar Regras da Unidade'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
