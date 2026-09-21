import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';

export interface FaturamentoUnidadeMesItem {
  id: string;
  ano: number;
  mes: number; // 1 a 12
  unidadeNome: string;
  divisaoId?: string; // ID da divisão/atendente (ex: 'div-1', 'div-2')
  divisaoNome?: string; // Nome da divisão ou atendente (ex: 'Geral', 'Atendente')
  divisaoIndex?: number; // Índice da divisão (1, 2, ...)
  valorTotal: number;
  valorDinheiro: number;
  valorPix: number;
  valorDebito: number;
  valorCredito: number;
  valorOutros?: number;
  importadoEm?: string;
  importadoPor?: string;
  nomeArquivoOrigem?: string;
  faturamentoMesAnt?: number;
  faturamentoAnoAnt?: number;
  faturamentoMes2?: number;
  faturamentoMes3?: number;
  pctAumentoMeta?: number;
  metaPlanilha?: number;
}

export interface FaturamentoMensalEnvelope {
  ano: number;
  mes: number;
  itens: FaturamentoUnidadeMesItem[];
  importadoEm?: string;
  importadoPor?: string;
  nomeArquivoOrigem?: string;
}

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

/**
 * Retorna se o mês/ano selecionado está sob o novo modelo de corte (a partir de Agosto/2026)
 */
export const isMesSobNovoModelo = (ano: number, mes: number): boolean => {
  if (ano > 2026) return true;
  if (ano === 2026 && mes >= 8) return true;
  return false;
};

const obterStorageKey = (ano: number, mes: number): string => {
  const mesStr = String(mes).padStart(2, '0');
  return `financeiro_faturamento_unidades_${ano}_${mesStr}`;
};

const obterSupabaseKey = (ano: number, mes: number): string => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  const mesStr = String(mes).padStart(2, '0');
  return `tenant:${matrizSlug}:financeiro:faturamento_mensal_unidades:${ano}-${mesStr}`;
};

/**
 * Carrega os dados de faturamento do mês do Supabase com fallback para o localStorage
 */
export const obterFaturamentoUnidadesMes = async (
  ano: number,
  mes: number
): Promise<FaturamentoMensalEnvelope | null> => {
  const storageKey = obterStorageKey(ano, mes);
  const cacheLocalStr = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
  const cacheLocal: FaturamentoMensalEnvelope | null = cacheLocalStr ? JSON.parse(cacheLocalStr) : null;

  try {
    const supabaseKey = obterSupabaseKey(ano, mes);
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto = data[0].value as FaturamentoMensalEnvelope;
        if (typeof window !== 'undefined') {
          localStorage.setItem(storageKey, JSON.stringify(remoto));
        }
        return remoto;
      }
    }
  } catch (err) {
    console.warn('[FaturamentoUnidades] Falha ao consultar Supabase, usando cache local:', err);
  }

  return cacheLocal;
};

/**
 * Salva os dados de faturamento mensal das unidades no Supabase e no localStorage
 */
export const salvarFaturamentoUnidadesMes = async (
  ano: number,
  mes: number,
  itens: FaturamentoUnidadeMesItem[],
  nomeArquivo?: string
): Promise<FaturamentoMensalEnvelope> => {
  const session = getSession();
  const importadoPor = String(session?.nome || session?.email || 'Gestor').trim();
  const importadoEm = new Date().toISOString();

  const envelope: FaturamentoMensalEnvelope = {
    ano,
    mes,
    itens,
    importadoEm,
    importadoPor,
    nomeArquivoOrigem: nomeArquivo || 'Importação Manual / Planilha',
  };

  // Salva no localStorage imediatamente
  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined') {
    localStorage.setItem(storageKey, JSON.stringify(envelope));
  }

  // Grava no Supabase
  try {
    const supabaseKey = obterSupabaseKey(ano, mes);
    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: envelope,
      }),
    });
  } catch (err) {
    console.warn('[FaturamentoUnidades] Erro ao sincronizar com o Supabase:', err);
  }

  return envelope;
};

/**
 * Remove os dados de faturamento do mês (caso o usuário deseje resetar a importação)
 */
export const removerFaturamentoUnidadesMes = async (ano: number, mes: number): Promise<void> => {
  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined') {
    localStorage.removeItem(storageKey);
  }

  const supabaseKey = obterSupabaseKey(ano, mes);
  try {
    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: { ano, mes, itens: [], importadoEm: new Date().toISOString() },
      }),
    });
  } catch (err) {
    console.warn('[FaturamentoUnidades] Erro ao sobrescrever vazio no Supabase:', err);
  }

  try {
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}`;
    await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });
  } catch (err) {
    console.warn('[FaturamentoUnidades] Erro ao deletar no Supabase:', err);
  }
};

export interface UnidadeDivisaoConfig {
  id: string; // ex: 'div-1', 'div-2'
  nome: string; // ex: 'Geral', 'Atendente', 'Balcão'
  ordem?: number;
  temMeta?: boolean;
  temFaturamento?: boolean;
  observacao?: string;
}

export interface UnidadeFaturamentoConfig {
  unidadeNome: string;
  temFaturamento: boolean; // Se a unidade opera com faturamento comercial (default: true)
  temMeta: boolean; // Se a unidade possui metas a serem acompanhadas (default: true)
  visivelNoFaturamento: boolean; // Se deve ser exibida no painel de faturamento (default: true)
  observacao?: string;
  qtdDivisoes?: number; // Quantidade de divisões da unidade (default: 1)
  divisoes?: UnidadeDivisaoConfig[]; // Lista de divisões configuradas
}

export type MapaConfiguracaoUnidades = Record<string, UnidadeFaturamentoConfig>;

const STORAGE_KEY_CONFIG_UNIDADES = 'financeiro_configuracao_unidades_faturamento';

const obterSupabaseKeyConfigUnidades = (): string => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  return `tenant:${matrizSlug}:financeiro:configuracao_unidades_faturamento`;
};

/**
 * Obtém o mapa de configurações de unidades (faturamento, metas e visibilidade)
 */
export const obterConfiguracaoUnidades = async (): Promise<MapaConfiguracaoUnidades> => {
  const cacheLocalStr = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_CONFIG_UNIDADES) : null;
  let cacheLocal: MapaConfiguracaoUnidades = {};
  if (cacheLocalStr) {
    try {
      cacheLocal = JSON.parse(cacheLocalStr);
    } catch {
      cacheLocal = {};
    }
  }

  try {
    const supabaseKey = obterSupabaseKeyConfigUnidades();
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto = data[0].value as MapaConfiguracaoUnidades;
        if (typeof window !== 'undefined') {
          localStorage.setItem(STORAGE_KEY_CONFIG_UNIDADES, JSON.stringify(remoto));
        }
        return remoto;
      }
    }
  } catch (err) {
    console.warn('[FaturamentoUnidades] Falha ao consultar configuração de unidades no Supabase, usando local:', err);
  }

  return cacheLocal;
};

/**
 * Salva o mapa de configurações de unidades
 */
export const salvarConfiguracaoUnidades = async (
  mapa: MapaConfiguracaoUnidades
): Promise<MapaConfiguracaoUnidades> => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_CONFIG_UNIDADES, JSON.stringify(mapa));
  }

  try {
    const supabaseKey = obterSupabaseKeyConfigUnidades();
    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: mapa,
      }),
    });
  } catch (err) {
    console.warn('[FaturamentoUnidades] Erro ao sincronizar configuração de unidades com o Supabase:', err);
  }

  return mapa;
};

/* ==========================================================================
   FATURAMENTO DIÁRIO DAS UNIDADES (DIA A DIA / PLANILHAS DIÁRIAS)
   ========================================================================== */

export interface FaturamentoDiarioUnidadeItem {
  id: string;
  ano: number;
  mes: number; // 1 a 12
  dia: number; // 1 a 31
  data: string; // 'YYYY-MM-DD'
  unidadeNome: string;
  divisaoId?: string;
  divisaoNome?: string;
  divisaoIndex?: number;
  valorTotal: number;
  valorDinheiro: number;
  valorPix: number;
  valorDebito: number;
  valorCredito: number;
  valorOutros?: number;
  nomeArquivoOrigem?: string;
  importadoEm?: string;
  importadoPor?: string;
}

export interface FaturamentoDiarioEnvelope {
  ano: number;
  mes: number;
  itens: FaturamentoDiarioUnidadeItem[];
  importadoEm?: string;
  importadoPor?: string;
  nomeArquivoOrigem?: string;
}

const obterStorageKeyDiario = (ano: number, mes: number): string => {
  const mesStr = String(mes).padStart(2, '0');
  return `financeiro_faturamento_diario_unidades_${ano}_${mesStr}`;
};

const obterSupabaseKeyDiario = (ano: number, mes: number): string => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  const mesStr = String(mes).padStart(2, '0');
  return `tenant:${matrizSlug}:financeiro:faturamento_diario_unidades:${ano}-${mesStr}`;
};

/**
 * Carrega todos os lançamentos diários importados para o mês/ano selecionado
 */
export const obterFaturamentoDiarioUnidadesMes = async (
  ano: number,
  mes: number
): Promise<FaturamentoDiarioEnvelope | null> => {
  const storageKey = obterStorageKeyDiario(ano, mes);
  const cacheLocalStr = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
  let cacheLocal: FaturamentoDiarioEnvelope | null = cacheLocalStr ? JSON.parse(cacheLocalStr) : null;
  if (cacheLocal && (!cacheLocal.itens || cacheLocal.itens.length === 0)) {
    cacheLocal = null;
  }

  try {
    const supabaseKey = obterSupabaseKeyDiario(ano, mes);
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto = data[0].value as FaturamentoDiarioEnvelope;
        if (typeof window !== 'undefined') {
          if (!remoto.itens || remoto.itens.length === 0) {
            localStorage.removeItem(storageKey);
            return null;
          } else {
            localStorage.setItem(storageKey, JSON.stringify(remoto));
          }
        }
        return (!remoto.itens || remoto.itens.length === 0) ? null : remoto;
      }
    }
  } catch (err) {
    console.warn('[FaturamentoUnidadesDiario] Falha ao consultar Supabase, usando cache local:', err);
  }

  return cacheLocal;
};

/**
 * Salva ou mescla novos lançamentos diários para o mês.
 * Se já houver lançamentos para a mesma unidade e mesma data, atualiza.
 */
export const salvarFaturamentoDiarioUnidadesMes = async (
  ano: number,
  mes: number,
  novosItens: FaturamentoDiarioUnidadeItem[],
  nomeArquivo?: string,
  substituirTodos: boolean = false
): Promise<FaturamentoDiarioEnvelope> => {
  const session = getSession();
  const importadoPor = String(session?.nome || session?.email || 'Gestor').trim();
  const importadoEm = new Date().toISOString();

  // Carrega itens existentes para mesclagem inteligente (caso não seja substituição total)
  const existente = await obterFaturamentoDiarioUnidadesMes(ano, mes);
  const mapaItens = new Map<string, FaturamentoDiarioUnidadeItem>();

  if (!substituirTodos && existente?.itens) {
    for (const it of existente.itens) {
      const chave = `${it.data}_${it.unidadeNome.trim().toLowerCase()}_${it.divisaoId || 'geral'}`;
      mapaItens.set(chave, it);
    }
  }

  for (const it of novosItens) {
    const chave = `${it.data}_${it.unidadeNome.trim().toLowerCase()}_${it.divisaoId || 'geral'}`;
    mapaItens.set(chave, {
      ...it,
      importadoEm: it.importadoEm || importadoEm,
      importadoPor: it.importadoPor || importadoPor,
      nomeArquivoOrigem: it.nomeArquivoOrigem || nomeArquivo || 'Importação Diária',
    });
  }

  const itensOrdenados = Array.from(mapaItens.values()).sort((a, b) => {
    if (a.data !== b.data) return a.data.localeCompare(b.data);
    return a.unidadeNome.localeCompare(b.unidadeNome);
  });

  const envelope: FaturamentoDiarioEnvelope = {
    ano,
    mes,
    itens: itensOrdenados,
    importadoEm,
    importadoPor,
    nomeArquivoOrigem: nomeArquivo || existente?.nomeArquivoOrigem || 'Importação Diária',
  };

  const storageKey = obterStorageKeyDiario(ano, mes);
  if (typeof window !== 'undefined') {
    if (envelope.itens.length === 0) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(envelope));
    }
  }

  try {
    const supabaseKey = obterSupabaseKeyDiario(ano, mes);
    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: envelope,
      }),
    });
  } catch (err) {
    console.warn('[FaturamentoUnidadesDiario] Erro ao sincronizar diário com o Supabase:', err);
  }

  return envelope;
};

/**
 * Remove os lançamentos de um dia específico (ou de uma unidade em um dia)
 */
export const removerFaturamentoDiarioDia = async (
  ano: number,
  mes: number,
  dia: number,
  unidadeNome?: string
): Promise<FaturamentoDiarioEnvelope> => {
  const envelope = await obterFaturamentoDiarioUnidadesMes(ano, mes);
  if (!envelope || !envelope.itens || envelope.itens.length === 0) {
    await limparFaturamentoDiarioMes(ano, mes);
    return { ano, mes, itens: [] };
  }

  const itensFiltrados = envelope.itens.filter((it) => {
    if (it.dia === dia) {
      if (unidadeNome) {
        return it.unidadeNome.trim().toLowerCase() !== unidadeNome.trim().toLowerCase();
      }
      return false;
    }
    return true;
  });

  if (itensFiltrados.length === 0) {
    await limparFaturamentoDiarioMes(ano, mes);
    return { ano, mes, itens: [] };
  }

  return salvarFaturamentoDiarioUnidadesMes(
    ano,
    mes,
    itensFiltrados,
    envelope.nomeArquivoOrigem,
    true
  );
};

/**
 * Limpa todos os lançamentos diários do mês
 */
export const limparFaturamentoDiarioMes = async (ano: number, mes: number): Promise<void> => {
  const storageKey = obterStorageKeyDiario(ano, mes);
  if (typeof window !== 'undefined') {
    localStorage.removeItem(storageKey);
  }

  const supabaseKey = obterSupabaseKeyDiario(ano, mes);

  // 1. Sobrescreve no Supabase com envelope vazio garantido (protegendo contra bloqueios de RLS no DELETE)
  try {
    const envelopeVazio: FaturamentoDiarioEnvelope = {
      ano,
      mes,
      itens: [],
      importadoEm: new Date().toISOString(),
    };
    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: envelopeVazio,
      }),
    });
  } catch (err) {
    console.warn('[FaturamentoUnidadesDiario] Erro ao sobrescrever envelope vazio no Supabase:', err);
  }

  // 2. Tenta também DELETE explícito
  try {
    const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}`;
    await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });
  } catch (err) {
    console.warn('[FaturamentoUnidadesDiario] Erro ao deletar diários no Supabase:', err);
  }
};

