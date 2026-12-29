import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import type {
  DashboardDadosBrutos,
  DashboardFinanceiroConfig,
  FormulaPersonalizadaItem,
  ProdutoEstoqueResumo,
  ProjetoRoiItem,
} from '../types/financeiroDashboard';
import { criarConfigPadraoDashboard } from './financeiroIndicadoresEngine';
import {
  financeiroListarCaixasDiarios,
  financeiroListarCatalogos,
  financeiroListarDespesas,
} from './financeiroApi';
import { listarFaturamentosPrefeituras, obterVinculosPrefeiturasUnidadesRemoto } from './prefeiturasFaturamentoApi';
import { listarFaturamentosPlanosSaude, obterVinculosPlanosSaudeUnidadesRemoto } from './planosSaudeFaturamentoApi';
import { listarFaturamentosOngs, obterVinculosOngsUnidadesRemoto } from './ongsFaturamentoApi';
import { carregarContasReceber } from '../services/contasReceberService';
import { carregarContasPagarDoSupabase } from '../services/contasPagarSupabaseService';
import { listarContasPagar } from './contasPagarOneDriveApi';
import { isUnidadeAtiva, listarUnidades } from './unidadesApi';
import { deduplicarUnidades, normalizarNomeUnidade } from './unidadesOficiais';
import { listarHistoricoEstoque } from './estoqueHistoricoApi';
import { lerEstoqueLocal } from './estoqueSnapshot';
import { fetchSupabaseJson } from './supabaseResilience';
import { buildAuthHeaders } from './requestAuth';
import { getSession } from './session';
import {
  isTestEnvSemMockFetch,
  obterConfiguracaoUnidades,
  obterFaturamentoUnidadesMes,
  obterMetasConfigUnidades,
  type FaturamentoUnidadeMesItem,
} from '../services/faturamentoUnidadesService';
import { obterRegrasComissaoMes, type MapaRegrasComissao } from '../services/comissoesService';
import { amostrasListEvents } from './amostrasApi';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server/financeiro`;
const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
const LOCAL_CONFIG_KEY = 'financeiro_dashboard_executivo_config_v1';

const obterTenantScope = (): string => {
  const session = getSession();
  const headers = buildAuthHeaders();
  const scope =
    headers['x-matriz-slug'] ||
    headers['x-matriz-codigo'] ||
    session?.matrizSlug ||
    session?.matrizCodigo ||
    'matriz-padrao';
  return String(scope).trim() || 'matriz-padrao';
};

const obterKvKeyConfig = () => `tenant:${obterTenantScope()}:financeiro:dashboard_executivo_config`;
const obterLocalStorageKey = () => `${LOCAL_CONFIG_KEY}:${obterTenantScope()}`;

const mesclarConfig = (parcial?: Partial<DashboardFinanceiroConfig> | null): DashboardFinanceiroConfig => {
  const padrao = criarConfigPadraoDashboard();
  if (!parcial || typeof parcial !== 'object') return padrao;
  return {
    parametros: {
      ...padrao.parametros,
      ...(parcial.parametros || {}),
      pacientesPorAno: {
        ...(padrao.parametros.pacientesPorAno || {}),
        ...(parcial.parametros?.pacientesPorAno || {}),
      },
    },
    classificacaoPorDespesaId: {
      ...(parcial.classificacaoPorDespesaId || {}),
    },
    classificacaoPorTipo: {
      ...(parcial.classificacaoPorTipo || {}),
    },
    classificacaoPorCusto: {
      ...(parcial.classificacaoPorCusto || {}),
    },
    metas: {
      ...padrao.metas,
      ...(parcial.metas || {}),
    },
    projetosRoi: Array.isArray(parcial.projetosRoi) ? parcial.projetosRoi : [],
    formulasPersonalizadas: Array.isArray(parcial.formulasPersonalizadas) ? parcial.formulasPersonalizadas : [],
    updatedAt: parcial.updatedAt,
  };
};

const lerConfigLocal = (): DashboardFinanceiroConfig | null => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(obterLocalStorageKey());
    if (!raw) return null;
    return mesclarConfig(JSON.parse(raw));
  } catch {
    return null;
  }
};

const salvarConfigLocal = (config: DashboardFinanceiroConfig) => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(obterLocalStorageKey(), JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
};

export const obterConfigDashboardLocalOuPadrao = (): DashboardFinanceiroConfig =>
  lerConfigLocal() || criarConfigPadraoDashboard();

export const carregarConfigDashboardFinanceiro = async (): Promise<DashboardFinanceiroConfig> => {
  if (isTestEnvSemMockFetch()) {
    return obterConfigDashboardLocalOuPadrao();
  }
  // 1. Tenta endpoint dedicado da Edge Function
  try {
    const res = await fetch(`${API_BASE}/dashboard-config`, {
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        ...buildAuthHeaders(),
      },
    });
    if (res.ok) {
      const json = await res.json();
      const mesclado = mesclarConfig(json);
      salvarConfigLocal(mesclado);
      return mesclado;
    }
  } catch {
    // Fallback para kv_store REST abaixo
  }

  // 2. Fallback direto ao kv_store_6f68749b (multi-PC antes do redeploy de Edge Function)
  try {
    const key = obterKvKeyConfig();
    const res = await fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(key)}&select=value`, {
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
      },
    });
    if (res.ok) {
      const rows = await res.json();
      const val = Array.isArray(rows) && rows[0]?.value ? rows[0].value : null;
      if (val) {
        const parsed = typeof val === 'string' ? JSON.parse(val) : val;
        const mesclado = mesclarConfig(parsed);
        salvarConfigLocal(mesclado);
        return mesclado;
      }
    }
  } catch {
    // Fallback local
  }

  return lerConfigLocal() || criarConfigPadraoDashboard();
};

export const salvarConfigDashboardFinanceiro = async (
  config: DashboardFinanceiroConfig,
): Promise<DashboardFinanceiroConfig> => {
  const comTimestamp: DashboardFinanceiroConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  salvarConfigLocal(comTimestamp);

  // 1. Tenta salvar via Edge Function
  let salvouViaServer = false;
  try {
    const res = await fetch(`${API_BASE}/dashboard-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        ...buildAuthHeaders(),
      },
      body: JSON.stringify(comTimestamp),
    });
    if (res.ok) {
      salvouViaServer = true;
    }
  } catch {
    // Fallback kv_store abaixo
  }

  // 2. Garante persistência também no kv_store_6f68749b se o endpoint novo ainda não estiver publicado
  if (!salvouViaServer) {
    try {
      await fetch(SUPABASE_REST_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          key: obterKvKeyConfig(),
          value: comTimestamp,
        }),
      });
    } catch {
      // Cache local já foi salvo
    }
  }

  return comTimestamp;
};

export const salvarProjetoRoiDashboard = async (
  configAtual: DashboardFinanceiroConfig,
  projeto: ProjetoRoiItem,
): Promise<DashboardFinanceiroConfig> => {
  const existentes = Array.isArray(configAtual.projetosRoi) ? [...configAtual.projetosRoi] : [];
  const idx = existentes.findIndex((p) => p.id === projeto.id);
  if (idx >= 0) existentes[idx] = projeto;
  else existentes.unshift(projeto);
  return salvarConfigDashboardFinanceiro({
    ...configAtual,
    projetosRoi: existentes,
  });
};

export const excluirProjetoRoiDashboard = async (
  configAtual: DashboardFinanceiroConfig,
  projetoId: string,
): Promise<DashboardFinanceiroConfig> => {
  const filtrados = (configAtual.projetosRoi || []).filter((p) => p.id !== projetoId);
  return salvarConfigDashboardFinanceiro({
    ...configAtual,
    projetosRoi: filtrados,
  });
};

export const salvarFormulaPersonalizadaDashboard = async (
  configAtual: DashboardFinanceiroConfig,
  formula: FormulaPersonalizadaItem,
): Promise<DashboardFinanceiroConfig> => {
  const existentes = Array.isArray(configAtual.formulasPersonalizadas)
    ? [...configAtual.formulasPersonalizadas]
    : [];
  const idx = existentes.findIndex((f) => f.id === formula.id);
  if (idx >= 0) existentes[idx] = formula;
  else existentes.unshift(formula);
  return salvarConfigDashboardFinanceiro({
    ...configAtual,
    formulasPersonalizadas: existentes,
  });
};

export const excluirFormulaPersonalizadaDashboard = async (
  configAtual: DashboardFinanceiroConfig,
  formulaId: string,
): Promise<DashboardFinanceiroConfig> => {
  const filtradas = (configAtual.formulasPersonalizadas || []).filter((f) => f.id !== formulaId);
  return salvarConfigDashboardFinanceiro({
    ...configAtual,
    formulasPersonalizadas: filtradas,
  });
};

const enumerarCompetenciasIntervalo = (dataInicio?: string, dataFim?: string): Array<{ ano: number; mes: number }> => {
  const hoje = new Date();
  const ini = dataInicio && /^\d{4}-\d{2}/.test(dataInicio) ? dataInicio.slice(0, 7) : `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  const fim = dataFim && /^\d{4}-\d{2}/.test(dataFim) ? dataFim.slice(0, 7) : ini;
  const [ai, mi] = ini.split('-').map(Number);
  const [af, mf] = fim.split('-').map(Number);
  if (!ai || !mi || !af || !mf) return [{ ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 }];

  const lista: Array<{ ano: number; mes: number }> = [];
  let y = ai;
  let m = mi;
  while ((y < af || (y === af && m <= mf)) && lista.length < 12) {
    lista.push({ ano: y, mes: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return lista;
};

export const carregarDadosBrutosDashboardFinanceiro = async (
  opcoes?: { dataInicio?: string; dataFim?: string },
): Promise<DashboardDadosBrutos> => {
  const competencias = enumerarCompetenciasIntervalo(opcoes?.dataInicio, opcoes?.dataFim);
  const [
    despesasRes,
    catalogosRes,
    caixasRes,
    prefeiturasRes,
    planosRes,
    ongsRes,
    despesasPrevistasRes,
    contasPagarRes,
    vinculosPrefRes,
    vinculosPlanosRes,
    vinculosOngsRes,
    unidadesRes,
    configRes,
    produtosRes,
    historicoRes,
    configUnidadesRes,
    metasUnidadesRes,
    fatUnidadesRes,
    comissoesRes,
    amostrasEventosRes,
  ] = await Promise.allSettled([
    financeiroListarDespesas(),
    financeiroListarCatalogos(),
    financeiroListarCaixasDiarios(),
    listarFaturamentosPrefeituras(),
    listarFaturamentosPlanosSaude(),
    listarFaturamentosOngs(),
    carregarContasReceber(),
    carregarContasPagarDoSupabase(),
    obterVinculosPrefeiturasUnidadesRemoto(),
    obterVinculosPlanosSaudeUnidadesRemoto(),
    obterVinculosOngsUnidadesRemoto(),
    listarUnidades(),
    carregarConfigDashboardFinanceiro(),
    fetchSupabaseJson<{ produtos?: ProdutoEstoqueResumo[] }>('/produtos', undefined, {
      retries: 0,
      timeoutMs: 6000,
    }),
    listarHistoricoEstoque(),
    obterConfiguracaoUnidades(),
    obterMetasConfigUnidades(),
    Promise.all(competencias.map((c) => obterFaturamentoUnidadesMes(c.ano, c.mes).catch(() => null))),
    Promise.all(
      competencias.map(async (c) => ({
        comp: `${c.ano}-${String(c.mes).padStart(2, '0')}`,
        regras: await obterRegrasComissaoMes(c.ano, c.mes).catch(() => ({} as MapaRegrasComissao)),
      })),
    ),
    isTestEnvSemMockFetch() ? Promise.resolve([]) : amostrasListEvents().catch(() => []),
  ]);

  const despesas = despesasRes.status === 'fulfilled' && Array.isArray(despesasRes.value) ? despesasRes.value : [];
  const catalogos =
    catalogosRes.status === 'fulfilled' && catalogosRes.value
      ? catalogosRes.value
      : { custo: [], fonte_financeira: [], unidade: [], tipo: [], forma_pagamento: [] };
  const caixas = caixasRes.status === 'fulfilled' && Array.isArray(caixasRes.value?.items) ? caixasRes.value.items : [];
  const caixasExcluidos = caixasRes.status === 'fulfilled' && Array.isArray(caixasRes.value?.excluidos) ? caixasRes.value.excluidos : [];
  const faturamentosPrefeituras =
    prefeiturasRes.status === 'fulfilled' && Array.isArray(prefeiturasRes.value) ? prefeiturasRes.value : [];
  const faturamentosPlanos =
    planosRes.status === 'fulfilled' && Array.isArray(planosRes.value) ? planosRes.value : [];
  const faturamentosOngs =
    ongsRes.status === 'fulfilled' && Array.isArray(ongsRes.value) ? ongsRes.value : [];
  const vinculosPrefeituras =
    vinculosPrefRes.status === 'fulfilled' && vinculosPrefRes.value && typeof vinculosPrefRes.value === 'object'
      ? vinculosPrefRes.value
      : {};
  const vinculosPlanos =
    vinculosPlanosRes.status === 'fulfilled' && vinculosPlanosRes.value && typeof vinculosPlanosRes.value === 'object'
      ? vinculosPlanosRes.value
      : {};
  const vinculosOngs =
    vinculosOngsRes.status === 'fulfilled' && vinculosOngsRes.value && typeof vinculosOngsRes.value === 'object'
      ? vinculosOngsRes.value
      : {};
  const despesasPrevistas =
    despesasPrevistasRes.status === 'fulfilled' && Array.isArray(despesasPrevistasRes.value)
      ? despesasPrevistasRes.value
      : [];
  const contasPagar =
    contasPagarRes.status === 'fulfilled' && Array.isArray(contasPagarRes.value)
      ? contasPagarRes.value
      : listarContasPagar();
  const config =
    configRes.status === 'fulfilled' && configRes.value ? configRes.value : criarConfigPadraoDashboard();

  const produtosEstoque =
    produtosRes.status === 'fulfilled' && Array.isArray(produtosRes.value?.data?.produtos)
      ? produtosRes.value.data.produtos
      : (lerEstoqueLocal() as ProdutoEstoqueResumo[]);

  const estoqueHistorico =
    historicoRes.status === 'fulfilled' && Array.isArray(historicoRes.value) ? historicoRes.value : [];

  const configUnidadesFaturamento =
    configUnidadesRes.status === 'fulfilled' && configUnidadesRes.value && typeof configUnidadesRes.value === 'object'
      ? configUnidadesRes.value
      : {};

  const metasUnidadesConfig =
    metasUnidadesRes.status === 'fulfilled' && metasUnidadesRes.value && typeof metasUnidadesRes.value === 'object'
      ? metasUnidadesRes.value
      : {};

  const faturamentoUnidadesItens: FaturamentoUnidadeMesItem[] =
    fatUnidadesRes.status === 'fulfilled' && Array.isArray(fatUnidadesRes.value)
      ? fatUnidadesRes.value.flatMap((env) => (env && Array.isArray(env.itens) ? env.itens : []))
      : [];

  const regrasComissaoPorMes: Record<string, MapaRegrasComissao> = {};
  if (comissoesRes.status === 'fulfilled' && Array.isArray(comissoesRes.value)) {
    for (const item of comissoesRes.value) {
      if (item?.comp && item?.regras) {
        regrasComissaoPorMes[item.comp] = item.regras;
      }
    }
  }

  let amostrasPendentesLotesCount = 0;
  if (amostrasEventosRes.status === 'fulfilled' && Array.isArray(amostrasEventosRes.value)) {
    const grupos = new Map<string, string>();
    for (const ev of amostrasEventosRes.value) {
      const statusStr = String((ev as { box_status?: string })?.box_status || '').trim().toLowerCase();
      if (!statusStr) continue;
      const uId = String((ev as { unit_id?: string; unit_name?: string })?.unit_id || (ev as { unit_name?: string })?.unit_name || '');
      const sDate = String((ev as { send_date?: string })?.send_date || '');
      if (!uId || !sDate) continue;
      const chave = `${uId}__${sDate}`;
      // Mantém último status conhecido do lote
      if (!grupos.has(chave) || statusStr.includes('checked') || statusStr.includes('conferido') || statusStr.includes('received')) {
        grupos.set(chave, statusStr);
      }
    }
    for (const st of grupos.values()) {
      if (st.includes('sent') && !st.includes('conferido') && !st.includes('checked')) {
        amostrasPendentesLotesCount += 1;
      }
    }
  }

  const unidadesServer =
    unidadesRes.status === 'fulfilled' && Array.isArray(unidadesRes.value)
      ? unidadesRes.value.filter(isUnidadeAtiva).map((u) => u.nome)
      : [];

  const unidadesDisponiveis = deduplicarUnidades([
    ...unidadesServer,
    ...(catalogos.unidade || []),
    ...despesas.map((d) => d.unidade || ''),
    ...caixas.map((c) => c.unidadeNome || ''),
    ...faturamentoUnidadesItens.map((f) => f.unidadeNome || ''),
    ...Object.values(vinculosPrefeituras),
    ...Object.values(vinculosPlanos),
    ...Object.values(vinculosOngs),
  ]).map((u) => normalizarNomeUnidade(u));

  return {
    despesas,
    catalogos,
    caixas,
    caixasExcluidos,
    faturamentosPrefeituras,
    faturamentosPlanos,
    faturamentosOngs,
    faturamentoUnidadesItens,
    configUnidadesFaturamento,
    metasUnidadesConfig,
    regrasComissaoPorMes,
    amostrasPendentesLotesCount,
    vinculosPrefeituras,
    vinculosPlanos,
    vinculosOngs,
    contasPagar,
    despesasPrevistas,
    produtosEstoque,
    estoqueHistorico,
    unidadesDisponiveis: Array.from(new Set(unidadesDisponiveis)).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    config,
  };
};
