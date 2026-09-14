import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router';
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
} from 'lucide-react';
import {
  financeiroListarCaixasDiarios,
  CaixaDiarioItem,
} from '../../utils/financeiroApi';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import { calcularTotalFaturadoCaixa } from './FinanceiroReceita';
import {
  isMesSobNovoModelo,
  obterFaturamentoUnidadesMes,
  salvarFaturamentoUnidadesMes,
  removerFaturamentoUnidadesMes,
  type FaturamentoUnidadeMesItem,
  type FaturamentoMensalEnvelope,
} from '../../services/faturamentoUnidadesService';
import {
  processarPlanilhaFaturamento,
  converterLinhasParaItensFaturamento,
  baixarPlanilhaModeloFaturamento,
  subtrairMeses,
  calcularMediaReferenciaMeta,
  calcularMetaPelaFormula,
  type ResultadoProcessamentoPlanilha,
  type LinhaPlanilhaProcessada,
} from '../../utils/planilhaFaturamentoParser';
import {
  obterDadosModeloParaMes,
  converterModeloParaEnvelope,
  sincronizarTodosMesesComPlanilhaModelo,
} from '../../data/faturamentoModeloNFSYSTEM';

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
  const [todosCaixas, setTodosCaixas] = useState<CaixaDiarioItem[]>([]);
  const [unidadesList, setUnidadesList] = useState<UnidadeResumo[]>([]);
  const [unidadeFoco, setUnidadeFoco] = useState<string | 'todas'>('todas');
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [modoVisao, setModoVisao] = useState<'esquematico' | 'detalhado' | 'diario'>('esquematico');
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);
  const [dropdownUnidadesAberto, setDropdownUnidadesAberto] = useState<boolean>(false);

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

  const [modalAjusteUnidadeAberta, setModalAjusteUnidadeAberta] = useState<{
    unidadeNome: string;
    total: string;
    dinheiro: string;
    pix: string;
    debito: string;
    credito: string;
    outros: string;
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
    mes3Num?: number
  ) => {
    const chave = `${unidadeNome}_${anoSelecionado}_${mesSelecionado}`;
    const existente = metasCustomizadas[chave] || {};
    const novaConfig: MetaConfigLocal = {
      unidadeNome,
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

      // Carrega caixas, unidades e os envelopes mensais independentes dos 4 períodos
      const [
        resCaixas,
        resUnidades,
        rawEnvelopeAtual,
        rawEnvMesAnt1,
        rawEnvMesAnt2,
        rawEnvMesAnt3,
        rawEnvAnoAnt,
      ] = await Promise.all([
        financeiroListarCaixasDiarios(),
        listarUnidades().catch(() => []),
        obterFaturamentoUnidadesMes(anoSelecionado, mesSelecionado),
        obterFaturamentoUnidadesMes(p1.ano, p1.mes),
        obterFaturamentoUnidadesMes(p2.ano, p2.mes),
        obterFaturamentoUnidadesMes(p3.ano, p3.mes),
        obterFaturamentoUnidadesMes(anoAntNum, mesAnoAntNum),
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

      setTodosCaixas(resCaixas?.items || []);
      setUnidadesList(resUnidades || []);
      setFaturamentoMensalEnvelope(envelopeAtual);
      setFaturamentoMesAnt1Envelope(envMesAnt1);
      setFaturamentoMesAnt2Envelope(envMesAnt2);
      setFaturamentoMesAnt3Envelope(envMesAnt3);
      setFaturamentoAnoAntEnvelope(envAnoAnt);
    } catch (err) {
      console.error('Erro ao carregar dados de faturamento:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarDados();
  }, [anoSelecionado, mesSelecionado]);

  // Lista consolidada de nomes de unidades presentes no sistema e na planilha modelo
  const nomesUnidades = useMemo(() => {
    const setNomes = new Set<string>();
    setNomes.add('Matriz');
    unidadesList.forEach((u) => {
      if (u.nome) setNomes.add(u.nome.trim());
    });
    todosCaixas.forEach((c) => {
      if (c.unidadeNome) setNomes.add(c.unidadeNome.trim());
    });
    faturamentoMensalEnvelope?.itens?.forEach((it) => {
      if (it.unidadeNome) setNomes.add(it.unidadeNome.trim());
    });
    faturamentoMesAnt1Envelope?.itens?.forEach((it) => {
      if (it.unidadeNome) setNomes.add(it.unidadeNome.trim());
    });
    const modAtual = obterDadosModeloParaMes(anoSelecionado, mesSelecionado);
    modAtual?.itens?.forEach((it) => {
      if (it.unidadeNome) setNomes.add(it.unidadeNome.trim());
    });
    return Array.from(setNomes).sort((a, b) => a.localeCompare(b));
  }, [unidadesList, todosCaixas, faturamentoMensalEnvelope, faturamentoMesAnt1Envelope, anoSelecionado, mesSelecionado]);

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

    const normalizarChave = (s: string) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');

    const criarMapaEnvelope = (envelope: FaturamentoMensalEnvelope | null) => {
      const mapa = new Map<string, FaturamentoUnidadeMesItem>();
      envelope?.itens.forEach((it) => {
        mapa.set(normalizarChave(it.unidadeNome), it);
      });
      return mapa;
    };

    const mapaNovoModeloAtual = criarMapaEnvelope(faturamentoMensalEnvelope);
    const mapaNovoModeloMesAnt1 = criarMapaEnvelope(faturamentoMesAnt1Envelope);
    const mapaNovoModeloMesAnt2 = criarMapaEnvelope(faturamentoMesAnt2Envelope);
    const mapaNovoModeloMesAnt3 = criarMapaEnvelope(faturamentoMesAnt3Envelope);
    const mapaNovoModeloAnoAnt = criarMapaEnvelope(faturamentoAnoAntEnvelope);

    const extrairFaturamentoUnidade = (
      unidade: string,
      isNovo: boolean,
      mapaEnvelope: Map<string, FaturamentoUnidadeMesItem>,
      prefixoCaixa: string
    ): number => {
      const normU = normalizarChave(unidade);
      if (isNovo) {
        let itemNovo = mapaEnvelope.get(normU);
        if (!itemNovo) {
          for (const [k, v] of mapaEnvelope.entries()) {
            if (k.includes(normU) || normU.includes(k)) {
              itemNovo = v;
              break;
            }
          }
        }
        return itemNovo ? itemNovo.valorTotal : 0;
      } else {
        const caixasMes = todosCaixas.filter((c) => {
          const uNome = (c.unidadeNome || 'Matriz').trim().toLowerCase();
          const alvo = unidade.trim().toLowerCase();
          return uNome === alvo && c.dataCaixa?.startsWith(prefixoCaixa);
        });
        return caixasMes.reduce(
          (acc, c) => acc + (calcularTotalFaturadoCaixa(c) || Number(c.valorTotal) || 0),
          0
        );
      }
    };

    // Processamento por unidade
    const unidadesStats = nomesUnidades.map((unidade) => {
      const chaveConfig = `${unidade}_${anoSelecionado}_${mesSelecionado}`;
      const config: Partial<MetaConfigLocal> = metasCustomizadas[chaveConfig] || {};

      let faturamentoAtual = 0;
      let formasPagamento = {
        dinheiro: 0,
        pix: 0,
        debito: 0,
        credito: 0,
        outros: 0,
      };
      let temDetalhesFormas = false;

      // Caixas do mês atual para esta unidade
      const caixasMesAtual = todosCaixas.filter((c) => {
        const uNome = (c.unidadeNome || 'Matriz').trim().toLowerCase();
        const alvo = unidade.trim().toLowerCase();
        return uNome === alvo && c.dataCaixa?.startsWith(prefixoMesAtual);
      });

      const normU = normalizarChave(unidade);
      let itemNovoAtual = mapaNovoModeloAtual.get(normU);
      if (!itemNovoAtual) {
        for (const [k, v] of mapaNovoModeloAtual.entries()) {
          if (k.includes(normU) || normU.includes(k)) {
            itemNovoAtual = v;
            break;
          }
        }
      }

      if (isNovoModeloMesAtual) {
        if (itemNovoAtual) {
          faturamentoAtual = itemNovoAtual.valorTotal;
          formasPagamento = {
            dinheiro: itemNovoAtual.valorDinheiro || 0,
            pix: itemNovoAtual.valorPix || 0,
            debito: itemNovoAtual.valorDebito || 0,
            credito: itemNovoAtual.valorCredito || 0,
            outros: itemNovoAtual.valorOutros || 0,
          };
          temDetalhesFormas = true;
        }
      } else {
        faturamentoAtual = caixasMesAtual.reduce(
          (acc, c) => acc + (calcularTotalFaturadoCaixa(c) || Number(c.valorTotal) || 0),
          0
        );
        formasPagamento = {
          dinheiro: caixasMesAtual.reduce((acc, c) => acc + (Number(c.valorDinheiro) || 0), 0),
          pix: caixasMesAtual.reduce((acc, c) => acc + (Number(c.valorPix) || 0), 0),
          debito: caixasMesAtual.reduce((acc, c) => acc + (Number(c.valorDebito) || 0), 0),
          credito: caixasMesAtual.reduce((acc, c) => acc + (Number(c.valorCredito) || 0), 0),
          outros: caixasMesAtual.reduce((acc, c) => acc + (Number(c.valorOutros) || 0), 0),
        };
        temDetalhesFormas = faturamentoAtual > 0;
      }

      // 4 Faturamentos de Referência
      let fatMesAnt = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt1, mapaNovoModeloMesAnt1, prefixoMesAnt1);
      let fatMes2 = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt2, mapaNovoModeloMesAnt2, prefixoMesAnt2);
      let fatMes3 = extrairFaturamentoUnidade(unidade, isNovoModeloMesAnt3, mapaNovoModeloMesAnt3, prefixoMesAnt3);
      let fatAnoAnt = extrairFaturamentoUnidade(unidade, isNovoModeloAnoAnt, mapaNovoModeloAnoAnt, prefixoAnoAnt);

      // Se a importação da planilha deste mês tiver trazido os campos de referência:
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

      // % de Aumento da Meta
      const pctAumento =
        config.pctAumentoManual !== undefined
          ? config.pctAumentoManual
          : itemNovoAtual?.pctAumentoMeta !== undefined
          ? itemNovoAtual.pctAumentoMeta
          : 0;

      // Cálculo da Média Base corporativa:
      // =MÉDIA([@[Faturamento Mês Anterior]];[@[Faturamento Ano Anterior]];[@[Farturamento Mês 2]];[@[Faturamento Mês 3]])
      const { media: mediaBaseReferencia } = calcularMediaReferenciaMeta(vMesAnt, vAnoAnt, vMes2, vMes3, false);

      // Meta Calculada pela fórmula corporativa:
      // Meta = MÉDIA + (MÉDIA * [@[% de Aumento da Meta]])
      let metaCalculada = 0;
      if (config.metaManual && config.metaManual > 0) {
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
        metaCalculada = 10000;
      }

      const diasUteis = config.diasUteisManual || diasUteisPadrao || 21;
      const metaDiariaMedia = diasUteis > 0 ? metaCalculada / diasUteis : 0;

      // Dias com faturamento registrado no mês
      const diasComFaturamento = isNovoModeloMesAtual
        ? faturamentoAtual > 0
          ? diasUteis
          : 0
        : new Set(
            caixasMesAtual.filter((c) => (Number(c.valorTotal) || 0) > 0).map((c) => c.dataCaixa)
          ).size;

      const diasRestantes = Math.max(0, diasUteis - diasComFaturamento);

      // Valor faltante para atingir a meta
      const valorFaltante = faturamentoAtual - metaCalculada;
      const metaBatida = faturamentoAtual >= metaCalculada;
      const pctMetaCompleta = metaCalculada > 0 ? faturamentoAtual / metaCalculada : 0;

      // Média da meta diária restante
      let mediaDiariaNecessaria = 0;
      if (!metaBatida && diasRestantes > 0) {
        mediaDiariaNecessaria = Math.abs(valorFaltante) / diasRestantes;
      }

      // Detalhamento diário do mês
      const mapaDiario = new Map<string, CaixaDiarioItem[]>();
      caixasMesAtual.forEach((c) => {
        if (!mapaDiario.has(c.dataCaixa)) mapaDiario.set(c.dataCaixa, []);
        mapaDiario.get(c.dataCaixa)!.push(c);
      });

      const evolucaoDias = diasMesAtual.map((dt) => {
        const caixasDoDia = mapaDiario.get(dt) || [];
        const faturadoDia = caixasDoDia.reduce(
          (acc, c) => acc + (Number(c.valorTotal) || 0),
          0
        );
        const diferencaMetaDiaria = faturadoDia > 0 ? faturadoDia - metaDiariaMedia : -metaDiariaMedia;
        const atingiuMetaDia = faturadoDia >= metaDiariaMedia && faturadoDia > 0;

        return {
          data: dt,
          faturadoDia,
          metaDiaria: metaDiariaMedia,
          diferenca: diferencaMetaDiaria,
          atingiuMetaDia,
          qtdCaixas: caixasDoDia.length,
          caixas: caixasDoDia,
        };
      });

      return {
        unidade,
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
        totalCaixasRegistrados: isNovoModeloMesAtual ? (faturamentoAtual > 0 ? 1 : 0) : caixasMesAtual.length,
      };
    });

    // Totais Consolidados Gerais de todas as unidades
    const totalFaturadoGeral = unidadesStats.reduce((acc, u) => acc + u.faturamentoAtual, 0);
    const totalDinheiroGeral = unidadesStats.reduce((acc, u) => acc + u.formasPagamento.dinheiro, 0);
    const totalPixGeral = unidadesStats.reduce((acc, u) => acc + u.formasPagamento.pix, 0);
    const totalDebitoGeral = unidadesStats.reduce((acc, u) => acc + u.formasPagamento.debito, 0);
    const totalCreditoGeral = unidadesStats.reduce((acc, u) => acc + u.formasPagamento.credito, 0);
    const totalMetaGeral = unidadesStats.reduce((acc, u) => acc + u.meta, 0);
    const totalMediaBaseGeral = unidadesStats.reduce((acc, u) => acc + u.mediaBase, 0);
    const totalMesAntGeral = unidadesStats.reduce((acc, u) => acc + u.faturamentoMesAnt, 0);
    const totalMes2Geral = unidadesStats.reduce((acc, u) => acc + u.faturamentoMes2, 0);
    const totalMes3Geral = unidadesStats.reduce((acc, u) => acc + u.faturamentoMes3, 0);
    const totalAnoAntGeral = unidadesStats.reduce((acc, u) => acc + u.faturamentoAnoAnt, 0);
    const qtdMetasBatidas = unidadesStats.filter((u) => u.metaBatida).length;
    const totalUnidades = unidadesStats.length;

    return {
      unidadesStats,
      totalFaturadoGeral,
      totalDinheiroGeral,
      totalPixGeral,
      totalDebitoGeral,
      totalCreditoGeral,
      totalMetaGeral,
      totalMediaBaseGeral,
      totalMesAntGeral,
      totalMes2Geral,
      totalMes3Geral,
      totalAnoAntGeral,
      qtdMetasBatidas,
      totalUnidades,
      pctMetaGeral: totalMetaGeral > 0 ? totalFaturadoGeral / totalMetaGeral : 0,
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
    todosCaixas,
    nomesUnidades,
    anoSelecionado,
    mesSelecionado,
    metasCustomizadas,
    faturamentoMensalEnvelope,
    faturamentoMesAnt1Envelope,
    faturamentoMesAnt2Envelope,
    faturamentoMesAnt3Envelope,
    faturamentoAnoAntEnvelope,
  ]);

  // Filtragem de busca e foco de unidade
  const unidadesFiltradas = useMemo(() => {
    return dadosFaturamento.unidadesStats.filter((u) => {
      if (unidadeFoco !== 'todas' && u.unidade !== unidadeFoco) return false;
      if (termoBusca) {
        const termo = termoBusca.toLowerCase();
        return u.unidade.toLowerCase().includes(termo);
      }
      return true;
    });
  }, [dadosFaturamento.unidadesStats, unidadeFoco, termoBusca]);

  // Anos disponíveis para filtro
  const anosDisponiveis = [2023, 2024, 2025, 2026, 2027];

  const handleResetarMes = async () => {
    if (!window.confirm(`Deseja realmente remover os dados importados de ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado}?`)) {
      return;
    }
    await removerFaturamentoUnidadesMes(anoSelecionado, mesSelecionado);
    setFaturamentoMensalEnvelope(null);
    setFeedbackMensagem({ tipo: 'sucesso', texto: `Dados de ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado} resetados com sucesso.` });
    await carregarDados();
  };

  const handleSalvarAjusteUnidade = async () => {
    if (!modalAjusteUnidadeAberta) return;
    const { unidadeNome, total, dinheiro, pix, debito, credito, outros } = modalAjusteUnidadeAberta;
    const vDin = parseCurrencyValue(dinheiro);
    const vPix = parseCurrencyValue(pix);
    const vDeb = parseCurrencyValue(debito);
    const vCred = parseCurrencyValue(credito);
    const vOut = parseCurrencyValue(outros);
    let vTot = parseCurrencyValue(total);
    if (vTot === 0 && (vDin + vPix + vDeb + vCred + vOut) > 0) {
      vTot = vDin + vPix + vDeb + vCred + vOut;
    }

    const itensAtuais = faturamentoMensalEnvelope?.itens ? [...faturamentoMensalEnvelope.itens] : [];
    const idx = itensAtuais.findIndex((it) => it.unidadeNome.toLowerCase() === unidadeNome.toLowerCase());
    const novoItem: FaturamentoUnidadeMesItem = {
      id: `fat_${anoSelecionado}_${String(mesSelecionado).padStart(2, '0')}_${unidadeNome.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      ano: anoSelecionado,
      mes: mesSelecionado,
      unidadeNome,
      valorTotal: vTot,
      valorDinheiro: vDin,
      valorPix: vPix,
      valorDebito: vDeb,
      valorCredito: vCred,
      valorOutros: vOut,
      importadoEm: new Date().toISOString(),
      nomeArquivoOrigem: faturamentoMensalEnvelope?.nomeArquivoOrigem || 'Ajuste Manual',
    };

    if (idx >= 0) {
      itensAtuais[idx] = novoItem;
    } else {
      itensAtuais.push(novoItem);
    }

    await salvarFaturamentoUnidadesMes(anoSelecionado, mesSelecionado, itensAtuais, faturamentoMensalEnvelope?.nomeArquivoOrigem || 'Ajuste Manual');
    setModalAjusteUnidadeAberta(null);
    setFeedbackMensagem({ tipo: 'sucesso', texto: `Faturamento de ${unidadeNome} atualizado com sucesso!` });
    await carregarDados();
  };

  const abrirModalAjusteUnidade = (unidadeNome: string, totalAtual: number, formas: { dinheiro: number; pix: number; debito: number; credito: number; outros: number }) => {
    setModalAjusteUnidadeAberta({
      unidadeNome,
      total: totalAtual > 0 ? currencyInputFormatter.format(totalAtual) : '',
      dinheiro: formas.dinheiro > 0 ? currencyInputFormatter.format(formas.dinheiro) : '',
      pix: formas.pix > 0 ? currencyInputFormatter.format(formas.pix) : '',
      debito: formas.debito > 0 ? currencyInputFormatter.format(formas.debito) : '',
      credito: formas.credito > 0 ? currencyInputFormatter.format(formas.credito) : '',
      outros: formas.outros > 0 ? currencyInputFormatter.format(formas.outros) : '',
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
          const chave = linha.unidadeIdentificada.toLowerCase();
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

      // Mesclagem inteligente: preserva unidades já cadastradas no mês que não estavam neste arquivo
      const mapaFinal = new Map<string, FaturamentoUnidadeMesItem>();
      if (faturamentoMensalEnvelope?.itens) {
        for (const it of faturamentoMensalEnvelope.itens) {
          mapaFinal.set(it.unidadeNome.toLowerCase(), it);
        }
      }
      for (const it of novosItens) {
        mapaFinal.set(it.unidadeNome.toLowerCase(), it);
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
          const chave = `${it.unidadeNome}_${anoSelecionado}_${mesSelecionado}`;
          mapMetasAtualizado[chave] = {
            unidadeNome: it.unidadeNome,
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
      } catch {}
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

  return (
    <div className="space-y-6">
      {/* FEEDBACK DE AÇÃO */}
      {feedbackMensagem && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between text-xs font-bold transition shadow-xs ${
            feedbackMensagem.tipo === 'sucesso'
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

        {/* SELETORES DE ANO, MÊS, IMPORTAÇÃO E ATUALIZAR */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* BOTÕES EXCLUSIVOS DO NOVO MODELO (A PARTIR DE 08/2026) */}
          {dadosFaturamento.isNovoModeloMesAtual && (
            <>
              <button
                type="button"
                onClick={() => {
                  setResultadoPreviaPlanilha(null);
                  setErroPlanilha(null);
                  setNomeArquivoCarregado('');
                  setModalImportacaoAberta(true);
                }}
                className="px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                title="Importar planilha de faturamento mensal fechada (XLSX, XLS ou CSV)"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Importar Planilha</span>
              </button>

              <button
                type="button"
                onClick={() => baixarPlanilhaModeloFaturamento(nomesUnidades, mesesNomes[mesSelecionado - 1], anoSelecionado)}
                className="px-3 py-2 rounded-2xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                title="Baixar modelo em Excel já preenchido com as unidades cadastradas"
              >
                <Download className="w-4 h-4 text-gray-500" />
                <span className="hidden sm:inline">Baixar Modelo</span>
              </button>

              <button
                type="button"
                onClick={handleSincronizarPlanilhaModelo}
                disabled={carregando}
                className="px-3 py-2 rounded-2xl bg-blue-50 border border-blue-200 text-[#2952F3] hover:bg-blue-100 text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                title="Sincronizar faturamento e metas dos 20 meses da planilha modelo do OneDrive (JAN/2025 a AGO/2026)"
              >
                <Sparkles className="w-4 h-4 text-[#2952F3]" />
                <span className="hidden sm:inline">Sincronizar Modelo NFSYSTEM</span>
                <span className="sm:hidden">Sincronizar</span>
              </button>

              {faturamentoMensalEnvelope && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate max-w-[140px]" title={faturamentoMensalEnvelope.nomeArquivoOrigem}>
                    {faturamentoMensalEnvelope.nomeArquivoOrigem || 'Importado'}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetarMes}
                    title="Limpar dados importados deste mês"
                    className="ml-1 p-0.5 text-emerald-700 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </>
          )}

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
      </div>

      {/* AVISO DO NOVO MODELO (SE AGUARDANDO IMPORTAÇÃO) */}
      {dadosFaturamento.isNovoModeloMesAtual && (!faturamentoMensalEnvelope || !faturamentoMensalEnvelope.itens?.length) && (
        <div className="rounded-3xl border border-amber-200 bg-amber-50/90 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-amber-900 shadow-xs">
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-100 text-amber-800 shrink-0">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-extrabold text-sm text-amber-950">
                Aguardando importação da planilha de {mesesNomes[mesSelecionado - 1]} de {anoSelecionado}
              </h4>
              <p className="text-amber-800 mt-0.5 leading-relaxed">
                A partir de Agosto/2026, o faturamento das unidades foi desvinculado dos caixas diários de receita.
                Importe a planilha mensal fechada para registrar os totais e as formas de pagamento (Pix, Dinheiro, Débito e Crédito).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => baixarPlanilhaModeloFaturamento(nomesUnidades, mesesNomes[mesSelecionado - 1], anoSelecionado)}
              className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-bold text-xs transition cursor-pointer"
            >
              Baixar Modelo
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
              <span>Progresso geral:</span>
              <span className={`font-bold ${dadosFaturamento.pctMetaGeral >= 1 ? 'text-emerald-600' : 'text-amber-600'}`}>
                {formatPercent(dadosFaturamento.pctMetaGeral)}
              </span>
            </div>
            <div className="w-full bg-gray-100 h-2 rounded-full mt-1.5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  dadosFaturamento.pctMetaGeral >= 1 ? 'bg-emerald-500' : 'bg-[#2952F3]'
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
              {dadosFaturamento.qtdMetasBatidas} <span className="text-base text-gray-400 font-semibold">/ {dadosFaturamento.totalUnidades}</span>
            </h3>
            <p className="mt-2 text-xs text-emerald-700 font-medium">
              {dadosFaturamento.qtdMetasBatidas === dadosFaturamento.totalUnidades
                ? '🎉 100% das unidades bateram a meta!'
                : `${dadosFaturamento.totalUnidades - dadosFaturamento.qtdMetasBatidas} unidades ainda em busca da meta`}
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
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 bg-white p-4 sm:p-5 rounded-3xl border border-emerald-200/80 shadow-xs">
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
        </div>
      )}

      {/* BARRA DE FILTROS E ALTERNÂNCIA DE VISÃO */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-3xl border border-[#E5E8F0] shadow-xs">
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
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                    unidadeFoco === 'todas' && !termoBusca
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
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                        unidadeFoco === u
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

        {/* Abas de Modo de Visualização */}
        <div className="flex items-center bg-gray-100 p-1 rounded-2xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setModoVisao('esquematico')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              modoVisao === 'esquematico'
                ? 'bg-white text-[#2952F3] shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Esquemático (Planilha)
          </button>
          <button
            type="button"
            onClick={() => setModoVisao('detalhado')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              modoVisao === 'detalhado'
                ? 'bg-white text-[#2952F3] shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Cards Detalhados
          </button>
          <button
            type="button"
            onClick={() => setModoVisao('diario')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              modoVisao === 'diario'
                ? 'bg-white text-[#2952F3] shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Metas Diárias
          </button>
        </div>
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
              <div
                className="px-3 py-1.5 rounded-xl bg-blue-50/80 border border-blue-200/80 text-[11px] font-bold text-blue-900 flex items-center gap-1.5"
                title="=MÉDIA([@[Faturamento Mês Anterior]];[@[Faturamento Ano Anterior]];[@[Farturamento Mês 2]];[@[Faturamento Mês 3]])+(MÉDIA(...)*[@[% de Aumento da Meta]])"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#2952F3]" />
                <span>Fórmula: =MÉDIA(M-1; Ano Ant; M-2; M-3) + (MÉDIA * % Aumento)</span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Unidade</th>
                  <th className="py-3.5 px-4 text-center">Status Meta</th>
                  <th className="py-3.5 px-4 text-right">Faturamento Atual</th>
                  <th className="py-3.5 px-4 text-right" title={`Mês Anterior: ${mesesNomes[dadosFaturamento.periodos.p1.mes - 1]}/${dadosFaturamento.periodos.p1.ano}`}>
                    Mês Anterior ({mesesNomes[dadosFaturamento.periodos.p1.mes - 1].slice(0, 3)})
                  </th>
                  <th className="py-3.5 px-4 text-right" title={`Mês 2: ${mesesNomes[dadosFaturamento.periodos.p2.mes - 1]}/${dadosFaturamento.periodos.p2.ano}`}>
                    Mês 2 ({mesesNomes[dadosFaturamento.periodos.p2.mes - 1].slice(0, 3)})
                  </th>
                  <th className="py-3.5 px-4 text-right" title={`Mês 3: ${mesesNomes[dadosFaturamento.periodos.p3.mes - 1]}/${dadosFaturamento.periodos.p3.ano}`}>
                    Mês 3 ({mesesNomes[dadosFaturamento.periodos.p3.mes - 1].slice(0, 3)})
                  </th>
                  <th className="py-3.5 px-4 text-right" title={`Ano Anterior: ${mesesNomes[mesSelecionado - 1]}/${anoSelecionado - 1}`}>
                    Ano Anterior
                  </th>
                  <th className="py-3.5 px-4 text-right bg-blue-50/40 text-blue-900" title="MÉDIA dos 4 períodos de referência">
                    Média Base
                  </th>
                  <th className="py-3.5 px-4 text-center">% Aumento</th>
                  <th className="py-3.5 px-4 text-right font-extrabold text-blue-800" title="Meta calculada: Média Base + (Média Base * % Aumento)">
                    Meta Mensal
                  </th>
                  <th className="py-3.5 px-4 text-right">Faltante / Excedente</th>
                  <th className="py-3.5 px-4 text-center">% Atingido</th>
                  <th className="py-3.5 px-4 text-center">Dias Úteis Rest.</th>
                  <th className="py-3.5 px-4 text-right">Meta Diária Rest.</th>
                  <th className="py-3.5 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {unidadesFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={15} className="py-12 text-center text-gray-400 font-medium">
                      Nenhuma unidade encontrada para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  unidadesFiltradas.map((u) => {
                    return (
                      <tr key={u.unidade} className="hover:bg-blue-50/40 transition">
                        <td className="py-3.5 px-4 font-bold text-gray-900 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-gray-400 shrink-0" />
                          <span>{u.unidade}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              u.metaBatida
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-100 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {u.metaBatida ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                SIM
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3.5 h-3.5 text-amber-600" />
                                NÃO
                              </>
                            )}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="font-extrabold text-gray-900">
                            {formatMoney(u.faturamentoAtual)}
                          </div>
                          {u.temDetalhesFormas && (
                            <div className="flex flex-wrap justify-end gap-1 mt-1 text-[10px] font-semibold text-gray-500">
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-100" title="Dinheiro">
                                Din: {formatMoney(u.formasPagamento.dinheiro)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-100" title="Pix">
                                Pix: {formatMoney(u.formasPagamento.pix)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-100" title="Débito">
                                Déb: {formatMoney(u.formasPagamento.debito)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-800 border border-purple-100" title="Crédito">
                                Créd: {formatMoney(u.formasPagamento.credito)}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right text-gray-600">
                          {formatMoney(u.faturamentoMesAnt)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-gray-600">
                          {formatMoney(u.faturamentoMes2)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-gray-600">
                          {formatMoney(u.faturamentoMes3)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-gray-500">
                          {formatMoney(u.faturamentoAnoAnt)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-[#2952F3] bg-blue-50/40">
                          {formatMoney(u.mediaBase)}
                        </td>
                        <td className="py-3.5 px-4 text-center font-medium text-gray-600">
                          {u.pctAumento !== 0 ? (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                u.pctAumento > 0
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
                        <td className="py-3.5 px-4 text-right font-extrabold text-blue-800 bg-blue-50/20">
                          {formatMoney(u.meta)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold">
                          <span
                            className={
                              u.valorFaltante >= 0
                                ? 'text-emerald-700 font-bold'
                                : 'text-rose-600 font-bold'
                            }
                          >
                            {u.valorFaltante >= 0 ? `+${formatMoney(u.valorFaltante)}` : formatMoney(u.valorFaltante)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold">
                          <span
                            className={
                              u.pctMetaCompleta >= 1
                                ? 'text-emerald-600 font-extrabold'
                                : 'text-gray-700'
                            }
                          >
                            {formatPercent(u.pctMetaCompleta)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center text-gray-600 font-medium">
                          {u.diasRestantes} dias
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium">
                          {u.metaBatida ? (
                            <span className="text-emerald-600 font-bold text-[11px]">
                              ALCANÇADA
                            </span>
                          ) : (
                            <span className="text-amber-700 font-bold">
                              {formatMoney(u.mediaDiariaNecessaria)}/dia
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            {dadosFaturamento.isNovoModeloMesAtual && (
                              <button
                                type="button"
                                onClick={() => abrirModalAjusteUnidade(u.unidade, u.faturamentoAtual, u.formasPagamento)}
                                className="p-1.5 rounded-xl bg-gray-100 hover:bg-emerald-600 hover:text-white text-gray-700 transition cursor-pointer shadow-2xs"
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
                              className="px-2.5 py-1 rounded-xl bg-gray-100 hover:bg-[#2952F3] hover:text-white text-gray-700 font-semibold text-[11px] transition cursor-pointer shadow-2xs"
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
                    <td className="py-4 px-4 uppercase tracking-wider">TOTAL GERAL</td>
                    <td className="py-4 px-4 text-center text-emerald-800">
                      {dadosFaturamento.qtdMetasBatidas} / {dadosFaturamento.totalUnidades} batidas
                    </td>
                    <td className="py-4 px-4 text-right text-[#1E3A8A] text-sm">
                      {formatMoney(dadosFaturamento.totalFaturadoGeral)}
                    </td>
                    <td className="py-4 px-4 text-right text-gray-700">
                      {formatMoney(dadosFaturamento.totalMesAntGeral)}
                    </td>
                    <td className="py-4 px-4 text-right text-gray-700">
                      {formatMoney(dadosFaturamento.totalMes2Geral)}
                    </td>
                    <td className="py-4 px-4 text-right text-gray-700">
                      {formatMoney(dadosFaturamento.totalMes3Geral)}
                    </td>
                    <td className="py-4 px-4 text-right text-gray-600">
                      {formatMoney(dadosFaturamento.totalAnoAntGeral)}
                    </td>
                    <td className="py-4 px-4 text-right font-bold text-[#2952F3] bg-blue-100/60">
                      {formatMoney(dadosFaturamento.totalMediaBaseGeral)}
                    </td>
                    <td className="py-4 px-4 text-center text-gray-400">-</td>
                    <td className="py-4 px-4 text-right text-blue-900 font-extrabold text-sm bg-blue-100/40">
                      {formatMoney(dadosFaturamento.totalMetaGeral)}
                    </td>
                    <td className="py-4 px-4 text-right">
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
                    <td className="py-4 px-4 text-center text-emerald-700 font-extrabold">
                      {formatPercent(dadosFaturamento.pctMetaGeral)}
                    </td>
                    <td colSpan={3} className="py-4 px-4"></td>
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
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
                        u.metaBatida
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
                          className={`h-full rounded-full transition-all duration-500 ${
                            u.metaBatida ? 'bg-emerald-500' : 'bg-[#2952F3]'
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

                    {/* Detalhamento das 4 Formas de Pagamento (quando disponíveis) */}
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
                        onClick={() => abrirModalAjusteUnidade(u.unidade, u.faturamentoAtual, u.formasPagamento)}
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
              <div key={u.unidade} className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-blue-50 text-[#2952F3]">
                      <Building2 className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-lg font-extrabold text-gray-900">{u.unidade}</h3>
                      <p className="text-xs text-gray-500">
                        Faturamento total: <strong className="text-gray-900">{formatMoney(u.faturamentoAtual)}</strong> | Meta:{' '}
                        <strong className="text-blue-700">{formatMoney(u.meta)}</strong> | Meta Diária: <strong className="text-gray-700">{formatMoney(u.metaDiariaMedia)}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold ${
                        u.metaBatida ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {u.metaBatida ? 'Meta Batida' : 'Meta Não Batida'}
                    </span>
                  </div>
                </div>

                {/* AVISO DE HIATO DAS METAS DIÁRIAS (A PARTIR DE 08/2026) */}
                {dadosFaturamento.isNovoModeloMesAtual && (
                  <div className="rounded-2xl border border-blue-200 bg-blue-50/80 p-4 flex items-start gap-3 text-xs text-blue-900 shadow-xs">
                    <Info className="w-5 h-5 text-[#2952F3] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h4 className="font-extrabold text-sm text-blue-950">
                        Metas Diárias em Hiato Operacional (Fechamento Mensal Independente)
                      </h4>
                      <p className="text-blue-800 leading-relaxed">
                        A partir de Agosto/2026, a alimentação do faturamento desta unidade foi desvinculada dos caixas diários de receita e passa a ser feita por fechamento mensal consolidado (via importação de planilha/relatório).
                        A <strong>meta calculada automaticamente ({formatMoney(u.meta)})</strong> e a sua <strong>média diária planejada ({formatMoney(u.metaDiariaMedia)}/dia em {u.diasUteis} dias úteis)</strong> se mantêm 100% ativas como referência estratégica para a diretoria.
                      </p>
                    </div>
                  </div>
                )}

                {/* Grid diário do mês */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
                  {u.evolucaoDias.map((dia) => {
                    const diaNum = dia.data.split('-')[2];
                    const teveFaturamento = dia.faturadoDia > 0;
                    return (
                      <div
                        key={dia.data}
                        className={`p-3 rounded-2xl border text-center transition ${
                          dia.atingiuMetaDia
                            ? 'border-emerald-200 bg-emerald-50/50'
                            : teveFaturamento
                            ? 'border-amber-200 bg-amber-50/30'
                            : 'border-gray-100 bg-gray-50/50 opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold text-gray-500">
                          <span>Dia {diaNum}</span>
                          {dia.atingiuMetaDia && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                        </div>
                        <p className="mt-1 text-xs font-extrabold text-gray-900">
                          {teveFaturamento ? formatMoney(dia.faturadoDia) : '-'}
                        </p>
                        <span
                          className={`text-[9px] font-bold block mt-0.5 ${
                            dia.diferenca >= 0 ? 'text-emerald-700' : 'text-gray-400'
                          }`}
                        >
                          {teveFaturamento
                            ? dia.diferenca >= 0
                              ? `+${formatMoney(dia.diferenca)}`
                              : formatMoney(dia.diferenca)
                            : 'Sem caixa'}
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

            <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-100 text-xs text-blue-950 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-blue-900">
                <Sparkles className="w-4 h-4 text-[#2952F3]" />
                <span>Fórmula Corporativa da Meta:</span>
              </div>
              <p className="text-[11px] text-blue-800 font-mono">
                =MÉDIA(Mês Anterior; Ano Anterior; Mês 2; Mês 3) + (MÉDIA * % de Aumento)
              </p>
              <p className="text-[11px] text-gray-600">
                Unidade: <strong className="text-gray-900">{modalMetaAberta.unidadeNome}</strong> ({mesesNomes[mesSelecionado - 1]}/{anoSelecionado})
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
                      Ano Anterior ({mesesNomes[mesSelecionado - 1].slice(0, 3)}/{anoSelecionado - 1})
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

                <div className="mt-2 p-2.5 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between text-xs">
                  <span className="text-gray-600 font-semibold">Média Base Calculada:</span>
                  <strong className="text-base font-extrabold text-[#2952F3]">
                    {formatMoney(modalMetaAberta.mediaBase)}
                  </strong>
                </div>
              </div>

              {/* % de Aumento da Meta */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  % de Aumento da Meta
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    value={modalMetaAberta.pctAumento}
                    onChange={(e) => {
                      const novoPctStr = e.target.value;
                      const pNum = parseFloat(novoPctStr) / 100;
                      const media = modalMetaAberta.mediaBase;
                      const novaMeta = !isNaN(pNum) && media > 0 ? calcularMetaPelaFormula(media, pNum) : media;

                      setModalMetaAberta({
                        ...modalMetaAberta,
                        pctAumento: novoPctStr,
                        metaManual: novaMeta > 0 ? currencyInputFormatter.format(novaMeta) : modalMetaAberta.metaManual,
                      });
                    }}
                    placeholder="Ex: 5 (para +5%) ou -5 (para -5%)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                    %
                  </span>
                </div>
                <span className="text-[10px] text-gray-400 mt-1 block">
                  Aplica-se diretamente sobre a média aritmética ({formatMoney(modalMetaAberta.mediaBase)}).
                </span>
              </div>

              {/* Meta Mensal Resultante */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Meta Mensal Resultante (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500 select-none pointer-events-none">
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
                    v3 > 0 ? v3 : undefined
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
                className={`border-2 border-dashed rounded-3xl p-6 sm:p-8 text-center transition ${
                  resultadoPreviaPlanilha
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
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    l.unidadeReconhecida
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
                  <p className="text-xs text-gray-500">
                    Unidade: <strong className="text-gray-900">{modalAjusteUnidadeAberta.unidadeNome}</strong> ({mesesNomes[mesSelecionado - 1]}/{anoSelecionado})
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

            <div className="space-y-3.5 text-xs">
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
                    inputMode="numeric"
                    value={modalAjusteUnidadeAberta.total}
                    onChange={(e) => {
                      setModalAjusteUnidadeAberta({
                        ...modalAjusteUnidadeAberta,
                        total: formatCurrencyMask(e.target.value),
                      });
                    }}
                    placeholder="0,00"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-extrabold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Dinheiro (Espécie)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={modalAjusteUnidadeAberta.dinheiro}
                    onChange={(e) => {
                      setModalAjusteUnidadeAberta({
                        ...modalAjusteUnidadeAberta,
                        dinheiro: formatCurrencyMask(e.target.value),
                      });
                    }}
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
                    onChange={(e) => {
                      setModalAjusteUnidadeAberta({
                        ...modalAjusteUnidadeAberta,
                        pix: formatCurrencyMask(e.target.value),
                      });
                    }}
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
                    onChange={(e) => {
                      setModalAjusteUnidadeAberta({
                        ...modalAjusteUnidadeAberta,
                        debito: formatCurrencyMask(e.target.value),
                      });
                    }}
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
                    onChange={(e) => {
                      setModalAjusteUnidadeAberta({
                        ...modalAjusteUnidadeAberta,
                        credito: formatCurrencyMask(e.target.value),
                      });
                    }}
                    placeholder="0,00"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              <div className="pt-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    const soma =
                      parseCurrencyValue(modalAjusteUnidadeAberta.dinheiro) +
                      parseCurrencyValue(modalAjusteUnidadeAberta.pix) +
                      parseCurrencyValue(modalAjusteUnidadeAberta.debito) +
                      parseCurrencyValue(modalAjusteUnidadeAberta.credito) +
                      parseCurrencyValue(modalAjusteUnidadeAberta.outros);
                    setModalAjusteUnidadeAberta({
                      ...modalAjusteUnidadeAberta,
                      total: currencyInputFormatter.format(soma),
                    });
                  }}
                  className="text-[11px] font-bold text-[#2952F3] hover:underline cursor-pointer"
                >
                  ⚡ Calcular Total pela soma das formas
                </button>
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
    </div>
  );
}
