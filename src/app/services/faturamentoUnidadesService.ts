import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { supabase } from '../../../utils/supabase/client';
import { getSession } from '../utils/session';
import { obterNomeCanonicoUnidade, normalizarTexto } from '../utils/planilhaFaturamentoParser';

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
  _atualizadoEm?: number;
}

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

/* ==========================================================================
   CACHE LOCAL SEGURO (proteção contra QuotaExceededError do localStorage)
   O localStorage é apenas cache: a fonte oficial é o Supabase. Se o navegador
   estiver sem espaço, liberamos caches antigos re-baixáveis e, em último caso,
   mantemos o valor em memória — a gravação na nuvem NUNCA é interrompida.
   ========================================================================== */
const memoriaCacheLocal = new Map<string, string>();

const PREFIXOS_CACHE_LIBERAVEIS = [
  'financeiro_faturamento_diario_unidades_',
  'financeiro_faturamento_unidades_',
  'labstock.equipe.usuarios.cache',
];

const isErroQuota = (err: unknown): boolean => {
  const e = err as { name?: string; code?: number; message?: string } | null;
  if (!e) return false;
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    /quota/i.test(String(e.message || ''))
  );
};

const liberarEspacoCacheLocal = (chaveAtual: string): void => {
  try {
    const chaves: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) chaves.push(k);
    }
    for (const k of chaves) {
      if (k === chaveAtual) continue;
      if (PREFIXOS_CACHE_LIBERAVEIS.some((p) => k.startsWith(p))) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // ignora
  }
};

function cacheLocalGet(chave: string): string | null {
  let doStorage: string | null = null;
  try {
    doStorage = localStorage.getItem(chave);
  } catch {
    doStorage = null;
  }
  if (doStorage !== null) return doStorage;
  return memoriaCacheLocal.get(chave) ?? null;
}

function cacheLocalSet(chave: string, valor: string): void {
  try {
    localStorage.setItem(chave, valor);
    memoriaCacheLocal.delete(chave);
    return;
  } catch (err) {
    if (!isErroQuota(err)) {
      memoriaCacheLocal.set(chave, valor);
      return;
    }
  }
  // 1ª tentativa: remove o valor antigo desta chave e caches re-baixáveis de outros meses
  try {
    localStorage.removeItem(chave);
  } catch {
    // ignora
  }
  liberarEspacoCacheLocal(chave);
  try {
    localStorage.setItem(chave, valor);
    memoriaCacheLocal.delete(chave);
    return;
  } catch {
    // 2ª: mantém em memória (sessão atual) e segue para o Supabase normalmente
    memoriaCacheLocal.set(chave, valor);
    console.warn(
      `[FaturamentoUnidades] localStorage sem espaço para "${chave}"; mantendo em memória e sincronizando via Supabase.`
    );
  }
}

function cacheLocalRemove(chave: string): void {
  memoriaCacheLocal.delete(chave);
  try {
    localStorage.removeItem(chave);
  } catch {
    // ignora
  }
}

/**
 * Retorna os escopos conhecidos para sincronização e busca em nuvem multi-dispositivo
 */
export const obterEscoposMatrizFaturamento = (): string[] => {
  const session = getSession();
  const matrizSlug = String(session?.matrizSlug || '').trim();
  const matrizCodigo = String(session?.matrizCodigo || '').trim();

  return Array.from(
    new Set(
      [
        matrizSlug,
        matrizCodigo,
        'laboratorio-teste',
        'demo-matriz',
        '8188',
        'matriz-padrao',
        'default',
      ].filter(Boolean) as string[],
    ),
  );
};

export const obterEscoposAlvoPersistencia = (): string[] => {
  return Array.from(
    new Set([
      ...obterEscoposMatrizFaturamento(),
      '8188',
      'laboratorio-teste',
      'demo-matriz',
      'matriz-padrao',
      'default',
    ]),
  );
};

export const isAmbienteTesteVitest = (): boolean => {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
};

const extrairTimestampRemoto = (valor: any): number => {
  if (!valor || typeof valor !== 'object') return 0;
  const tsNum = Number(valor._atualizadoEm);
  if (Number.isFinite(tsNum) && tsNum > 0) return tsNum;
  if (typeof valor.importadoEm === 'string' && valor.importadoEm) {
    const parsed = Date.parse(valor.importadoEm);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
};

export const isTestEnvSemMockFetch = (): boolean => {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    const f = globalThis.fetch as any;
    if (!f || (!f._isMockFunction && !f.mock && !f.__promisify__)) {
      return true;
    }
  }
  return false;
};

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

const obterSupabaseKey = (ano: number, mes: number, escopoCustom?: string): string => {
  const session = getSession();
  const matrizSlug = escopoCustom || String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  const mesStr = String(mes).padStart(2, '0');
  return `tenant:${matrizSlug}:financeiro:faturamento_mensal_unidades:${ano}-${mesStr}`;
};

/**
 * Carrega os dados de faturamento do mês do Supabase com busca multiescopo e fallback para o localStorage
 */
export const obterFaturamentoUnidadesMes = async (
  ano: number,
  mes: number
): Promise<FaturamentoMensalEnvelope | null> => {
  const storageKey = obterStorageKey(ano, mes);
  const cacheLocalStr = typeof window !== 'undefined' ? cacheLocalGet(storageKey) : null;
  const cacheLocal: FaturamentoMensalEnvelope | null = cacheLocalStr ? JSON.parse(cacheLocalStr) : null;

  if (isTestEnvSemMockFetch()) {
    return cacheLocal;
  }

  const escopos = obterEscoposMatrizFaturamento();
  const resultados = await Promise.all(
    escopos.map(async (escopo, ordem) => {
      try {
        const supabaseKey = obterSupabaseKey(ano, mes, escopo);
        const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
        const res = await fetch(url, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
          const remoto = (typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value) as FaturamentoMensalEnvelope;
          if (remoto && Array.isArray(remoto.itens)) {
            return { remoto, ts: extrairTimestampRemoto(remoto), qtd: remoto.itens.length, ordem };
          }
        }
      } catch {
        // continua nos demais escopos
      }
      return null;
    })
  );

  const candidatos = resultados.filter((r): r is NonNullable<typeof r> => r !== null);
  if (candidatos.length > 0) {
    candidatos.sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      if (b.qtd !== a.qtd) return b.qtd - a.qtd;
      return a.ordem - b.ordem;
    });
    const vencedor = candidatos[0].remoto;
    if (typeof window !== 'undefined') {
      cacheLocalSet(storageKey, JSON.stringify(vencedor));
    }
    return vencedor;
  }

  return cacheLocal;
};

/**
 * Salva os dados de faturamento mensal das unidades no Supabase e no localStorage com replicação multiescopo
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

  const agoraTs = Date.now();
  const envelope: FaturamentoMensalEnvelope = {
    ano,
    mes,
    itens,
    importadoEm,
    importadoPor,
    nomeArquivoOrigem: nomeArquivo || 'Importação Manual / Planilha',
    _atualizadoEm: agoraTs,
  };

  // Salva no localStorage imediatamente
  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined') {
    cacheLocalSet(storageKey, JSON.stringify(envelope));
  }

  if (isTestEnvSemMockFetch()) {
    return envelope;
  }

  // Grava no Supabase replicando para todos os escopos conhecidos para sincronização entre computadores
  const escoposAlvo = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      const supabaseKey = obterSupabaseKey(ano, mes, escopo);
      try {
        const res = await fetch(SUPABASE_REST_URL, {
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
        if (!res.ok) {
          console.warn(`[FaturamentoUnidades] Falha ao sincronizar Supabase (${escopo}):`, res.status, res.statusText);
        }
      } catch (err) {
        console.warn(`[FaturamentoUnidades] Erro ao sincronizar com Supabase no escopo ${escopo}:`, err);
      }
    })
  );

  notificarSincronizacaoFaturamento(true);
  return envelope;
};

/**
 * Remove os dados de faturamento do mês (caso o usuário deseje resetar a importação)
 */
export const removerFaturamentoUnidadesMes = async (ano: number, mes: number): Promise<void> => {
  const storageKey = obterStorageKey(ano, mes);
  if (typeof window !== 'undefined') {
    cacheLocalRemove(storageKey);
  }

  if (isTestEnvSemMockFetch()) {
    return;
  }

  const escoposAlvo = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      const supabaseKey = obterSupabaseKey(ano, mes, escopo);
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
        console.warn(`[FaturamentoUnidades] Erro ao sobrescrever vazio no Supabase (${escopo}):`, err);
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
        console.warn(`[FaturamentoUnidades] Erro ao deletar no Supabase (${escopo}):`, err);
      }
    })
  );
};

export interface UnidadeDivisaoConfig {
  id: string; // ex: 'div-1', 'div-2'
  nome: string; // ex: 'Geral', 'Atendente', 'Balcão'
  ordem?: number;
  temMeta?: boolean;
  temFaturamento?: boolean;
  participaSupervisorVendas?: boolean; // Se esta divisão participa do faturamento/comissão do supervisor de vendas
  observacao?: string;
}

export interface UnidadeFaturamentoConfig {
  unidadeNome: string;
  temFaturamento: boolean; // Se a unidade opera com faturamento comercial (default: true)
  temMeta: boolean; // Se a unidade possui metas a serem acompanhadas (default: true)
  visivelNoFaturamento: boolean; // Se deve ser exibida no painel de faturamento (default: true)
  participaSupervisorVendas?: boolean; // Se a unidade participa do faturamento/comissão do supervisor de vendas (default: filiais com meta = true, matriz = false)
  observacao?: string;
  qtdDivisoes?: number; // Quantidade de divisões da unidade (default: 1)
  divisoes?: UnidadeDivisaoConfig[]; // Lista de divisões configuradas
}

export type MapaConfiguracaoUnidades = Record<string, UnidadeFaturamentoConfig>;

const STORAGE_KEY_CONFIG_UNIDADES = 'financeiro_configuracao_unidades_faturamento';

const obterSupabaseKeyConfigUnidades = (escopoCustom?: string): string => {
  const session = getSession();
  const matrizSlug = escopoCustom || String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  return `tenant:${matrizSlug}:financeiro:configuracao_unidades_faturamento`;
};

/**
 * Obtém o mapa de configurações de unidades (faturamento, metas e visibilidade) com suporte multiescopo
 */
export const obterConfiguracaoUnidades = async (): Promise<MapaConfiguracaoUnidades> => {
  const cacheLocalStr = typeof window !== 'undefined' ? cacheLocalGet(STORAGE_KEY_CONFIG_UNIDADES) : null;
  let cacheLocal: MapaConfiguracaoUnidades = {};
  if (cacheLocalStr) {
    try {
      cacheLocal = JSON.parse(cacheLocalStr);
    } catch {
      cacheLocal = {};
    }
  }

  if (isTestEnvSemMockFetch()) {
    return cacheLocal;
  }

  const escopos = obterEscoposMatrizFaturamento();
  const resultados = await Promise.all(
    escopos.map(async (escopo, ordem) => {
      try {
        const supabaseKey = obterSupabaseKeyConfigUnidades(escopo);
        const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
        const res = await fetch(url, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
          const rawRemoto = typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
          if (rawRemoto && typeof rawRemoto === 'object') {
            const ts = extrairTimestampRemoto(rawRemoto);
            const limpo: MapaConfiguracaoUnidades = {};
            for (const [k, v] of Object.entries(rawRemoto)) {
              if (!k.startsWith('_') && v && typeof v === 'object') {
                limpo[k] = v as UnidadeFaturamentoConfig;
              }
            }
            const qtd = Object.keys(limpo).length;
            if (qtd > 0) {
              return { limpo, ts, qtd, ordem };
            }
          }
        }
      } catch {
        // continua nos demais escopos
      }
      return null;
    })
  );

  const candidatos = resultados.filter((r): r is NonNullable<typeof r> => r !== null);
  if (candidatos.length > 0) {
    candidatos.sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      if (b.qtd !== a.qtd) return b.qtd - a.qtd;
      return a.ordem - b.ordem;
    });
    const vencedor = candidatos[0].limpo;
    if (typeof window !== 'undefined') {
      cacheLocalSet(STORAGE_KEY_CONFIG_UNIDADES, JSON.stringify(vencedor));
    }
    return vencedor;
  }

  return cacheLocal;
};

/**
 * Salva o mapa de configurações de unidades com replicação multiescopo no Supabase
 */
export const salvarConfiguracaoUnidades = async (
  mapa: MapaConfiguracaoUnidades
): Promise<MapaConfiguracaoUnidades> => {
  const mapaLimpo: MapaConfiguracaoUnidades = {};
  for (const [k, v] of Object.entries(mapa || {})) {
    if (!k.startsWith('_') && v && typeof v === 'object') {
      mapaLimpo[k] = v;
    }
  }

  if (typeof window !== 'undefined') {
    cacheLocalSet(STORAGE_KEY_CONFIG_UNIDADES, JSON.stringify(mapaLimpo));
  }

  if (isTestEnvSemMockFetch()) {
    return mapaLimpo;
  }

  const payloadNuvem = {
    ...mapaLimpo,
    _atualizadoEm: Date.now(),
  };

  const escoposAlvo = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      try {
        const supabaseKey = obterSupabaseKeyConfigUnidades(escopo);
        const res = await fetch(SUPABASE_REST_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: supabaseKey,
            value: payloadNuvem,
          }),
        });
        if (!res.ok) {
          console.warn(`[FaturamentoUnidades] Falha ao sincronizar configuração (${escopo}):`, res.status, res.statusText);
        }
      } catch (err) {
        console.warn(`[FaturamentoUnidades] Erro ao sincronizar configuração de unidades (${escopo}):`, err);
      }
    })
  );

  notificarSincronizacaoFaturamento(true);
  return mapaLimpo;
};

/* ==========================================================================
   METAS PERSONALIZADAS E DIAS ÚTEIS DAS UNIDADES (COMPARTILHADO EM NUVEM)
   ========================================================================== */

const STORAGE_KEY_METAS_CONFIG = 'financeiro_faturamento_metas_config';

const obterSupabaseKeyMetasConfig = (escopoCustom?: string): string => {
  const session = getSession();
  const matrizSlug = escopoCustom || String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  return `tenant:${matrizSlug}:financeiro:faturamento_metas_config`;
};

/**
 * Obtém o mapa de metas customizadas por unidade com sincronização multiescopo
 */
export const obterMetasConfigUnidades = async (): Promise<Record<string, any>> => {
  let cacheLocal: Record<string, any> = {};
  if (typeof window !== 'undefined') {
    try {
      const salvo = cacheLocalGet(STORAGE_KEY_METAS_CONFIG);
      if (salvo) cacheLocal = JSON.parse(salvo);
    } catch {
      cacheLocal = {};
    }
  }

  if (isTestEnvSemMockFetch()) {
    return cacheLocal;
  }

  const remotoMaisRecente = await lerMetasRemotasMaisRecentes();
  if (remotoMaisRecente && Object.keys(remotoMaisRecente).length > 0) {
    if (typeof window !== 'undefined') {
      cacheLocalSet(STORAGE_KEY_METAS_CONFIG, JSON.stringify(remotoMaisRecente));
    }
    return remotoMaisRecente;
  }

  return cacheLocal;
};

/**
 * Lê a versão mais recente do mapa de metas diretamente da nuvem (sem mesclar com o cache local).
 * Retorna null quando não há nada salvo na nuvem ou a nuvem está inacessível.
 */
const lerMetasRemotasMaisRecentes = async (): Promise<Record<string, any> | null> => {
  const escopos = obterEscoposMatrizFaturamento();
  const resultados = await Promise.all(
    escopos.map(async (escopo, ordem) => {
      try {
        const supabaseKey = obterSupabaseKeyMetasConfig(escopo);
        const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
        const res = await fetch(url, {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
            apikey: publicAnonKey,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
          const rawRemoto = typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
          if (rawRemoto && typeof rawRemoto === 'object') {
            const ts = extrairTimestampRemoto(rawRemoto);
            const limpo: Record<string, any> = {};
            for (const [k, v] of Object.entries(rawRemoto)) {
              if (!k.startsWith('_')) {
                limpo[k] = v;
              }
            }
            return { limpo, ts, qtd: Object.keys(limpo).length, ordem };
          }
        }
      } catch {
        // continua nos demais escopos
      }
      return null;
    })
  );

  const candidatos = resultados.filter((r): r is NonNullable<typeof r> => r !== null);
  if (candidatos.length === 0) return null;
  candidatos.sort((a, b) => {
    if (b.ts !== a.ts) return b.ts - a.ts;
    if (b.qtd !== a.qtd) return b.qtd - a.qtd;
    return a.ordem - b.ordem;
  });
  return candidatos[0].limpo;
};

/**
 * Converte erros técnicos do Supabase / fetch em mensagens claras e explícitas em português,
 * indicando exatamente o que ocorreu com o banco de dados na nuvem.
 */
export const formatarErroBancoDados = (erro: unknown): string => {
  if (!erro) return 'Sem conexão com o servidor ou banco de dados indisponível.';
  const msg = typeof erro === 'string' ? erro : (erro as any)?.message || String(erro);

  if (msg.includes('401')) {
    return 'Falha de Permissão/Autenticação (HTTP 401): O banco de dados Supabase recusou a gravação devido às regras de acesso ou segurança da tabela.';
  }
  if (msg.includes('403')) {
    return 'Acesso Proibido (HTTP 403): O usuário ou matriz atual não possui permissão para gravar dados nesta tabela do banco.';
  }
  if (msg.includes('404')) {
    return 'Recurso não encontrado (HTTP 404): A tabela de armazenamento no banco de dados não foi localizada.';
  }
  if (msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('504')) {
    return `Servidor do banco de dados na nuvem temporariamente fora do ar ou sobrecarregado (${msg.match(/50\d/)?.[0] || 'HTTP 5xx'}).`;
  }
  if (
    msg.toLowerCase().includes('failed to fetch') ||
    msg.toLowerCase().includes('network') ||
    msg.toLowerCase().includes('abort') ||
    msg.toLowerCase().includes('sem conexão')
  ) {
    return 'Sem conexão com a internet ou servidor do Supabase inacessível.';
  }
  if (msg.includes('row-level security') || msg.includes('42501')) {
    return 'Políticas de segurança do banco de dados (RLS 42501) impediram a gravação dos dados no Supabase.';
  }

  return msg;
};

/**
 * Salva o mapa de metas customizadas no Supabase e no localStorage.
 *
 * Quando `chavesAlteradas` é informado, apenas essas chaves são aplicadas sobre a versão
 * mais recente da nuvem. Isso evita que um computador com cache desatualizado sobrescreva
 * metas/percentuais alterados em outro computador.
 *
 * Lança erro se nenhum escopo da nuvem aceitar a gravação (o dado ficaria só neste computador).
 */
export const salvarMetasConfigUnidades = async (
  metas: Record<string, any>,
  chavesAlteradas?: string[]
): Promise<Record<string, any>> => {
  let mapaFinal: Record<string, any> = metas;

  if (!isTestEnvSemMockFetch() && chavesAlteradas && chavesAlteradas.length > 0) {
    const remoto = await lerMetasRemotasMaisRecentes();
    if (remoto) {
      mapaFinal = { ...remoto };
      for (const chave of chavesAlteradas) {
        if (metas[chave] === undefined) {
          delete mapaFinal[chave];
        } else {
          mapaFinal[chave] = metas[chave];
        }
      }
    }
  }

  const mapaLimpo: Record<string, any> = {};
  for (const [k, v] of Object.entries(mapaFinal || {})) {
    if (!k.startsWith('_')) {
      mapaLimpo[k] = v;
    }
  }

  if (typeof window !== 'undefined') {
    cacheLocalSet(STORAGE_KEY_METAS_CONFIG, JSON.stringify(mapaLimpo));
  }

  if (isTestEnvSemMockFetch()) {
    return mapaLimpo;
  }

  const payloadNuvem = {
    ...mapaLimpo,
    _atualizadoEm: Date.now(),
  };

  const escoposAlvo = obterEscoposAlvoPersistencia();
  const resultados = await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      const supabaseKey = obterSupabaseKeyMetasConfig(escopo);
      const res = await fetch(SUPABASE_REST_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${publicAnonKey}`,
          apikey: publicAnonKey,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          key: supabaseKey,
          value: payloadNuvem,
        }),
      });
      if (!res.ok) {
        const detalhe = await res.text().catch(() => '');
        console.warn(`[FaturamentoUnidades] Falha ao sincronizar metas no Supabase (${escopo}):`, res.status, detalhe);
        throw new Error(`HTTP ${res.status}`);
      }
    })
  );

  const sucesso = resultados.some((r) => r.status === 'fulfilled');
  if (!sucesso) {
    const motivo = resultados.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason;
    const detalhe = formatarErroBancoDados(motivo);
    throw new Error(
      `Banco de Dados na Nuvem (Supabase) indisponível: ${detalhe} A alteração foi salva com segurança apenas neste computador (cache local) e NÃO pôde ser sincronizada com os outros computadores.`
    );
  }

  notificarSincronizacaoFaturamento(true);
  return mapaLimpo;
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
  _atualizadoEm?: number;
}

const obterStorageKeyDiario = (ano: number, mes: number): string => {
  const mesStr = String(mes).padStart(2, '0');
  return `financeiro_faturamento_diario_unidades_${ano}_${mesStr}`;
};

const obterSupabaseKeyDiario = (ano: number, mes: number, escopoCustom?: string): string => {
  const session = getSession();
  const matrizSlug = escopoCustom || String(session?.matrizSlug || session?.matrizCodigo || 'laboratorio-teste').trim();
  const mesStr = String(mes).padStart(2, '0');
  return `tenant:${matrizSlug}:financeiro:faturamento_diario_unidades:${ano}-${mesStr}`;
};

/**
 * Carrega todos os lançamentos diários importados para o mês/ano selecionado com busca multiescopo
 */
/**
 * Gera uma chave única canônica para identificar o caixa de uma unidade/divisão em um dia específico.
 */
export const obterChaveItemDiario = (
  it: FaturamentoDiarioUnidadeItem,
  anoComp?: number,
  mesComp?: number
): string => {
  const partes = (it.data || '').split('-');
  const a = partes.length === 3 ? parseInt(partes[0], 10) : it.ano || anoComp || 2026;
  const m = partes.length === 3 ? parseInt(partes[1], 10) : it.mes || mesComp || 1;
  const d = partes.length === 3 ? parseInt(partes[2], 10) : it.dia || 1;
  const dataIso = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const canonU = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome || ''));
  const divRaw = (it.divisaoId || '').trim().toLowerCase();
  const divNormalizada = (!divRaw || divRaw === 'geral' || divRaw === 'div_1' || divRaw === 'div-1') ? 'geral' : divRaw;

  return `${dataIso}__${canonU}__${divNormalizada}`;
};

/**
 * Sanitiza itens do envelope diário para garantir que pertençam estritamente ao ano e mês esperados
 * e garante que caixas do mesmo dia se substituam (o mais novo toma o lugar do mais antigo, sem somar).
 */
const sanitizarItensDiariosEnvelope = (
  envelope: FaturamentoDiarioEnvelope | null,
  ano: number,
  mes: number
): { envelopeLimpo: FaturamentoDiarioEnvelope | null; itensDeOutroMes: FaturamentoDiarioUnidadeItem[] } => {
  if (!envelope || !Array.isArray(envelope.itens) || envelope.itens.length === 0) {
    return { envelopeLimpo: envelope, itensDeOutroMes: [] };
  }

  const prefixoEsperado = `${ano}-${String(mes).padStart(2, '0')}`;
  const itensDoMes: FaturamentoDiarioUnidadeItem[] = [];
  const itensDeOutroMes: FaturamentoDiarioUnidadeItem[] = [];

  for (const it of envelope.itens) {
    const partes = (it.data || '').split('-');
    const aItem = partes.length === 3 ? parseInt(partes[0], 10) : it.ano || ano;
    const mItem = partes.length === 3 ? parseInt(partes[1], 10) : it.mes || mes;
    const dItem = partes.length === 3 ? parseInt(partes[2], 10) : it.dia || 1;
    const dataIso = `${aItem}-${String(mItem).padStart(2, '0')}-${String(dItem).padStart(2, '0')}`;
    const prefixoItem = `${aItem}-${String(mItem).padStart(2, '0')}`;

    if (prefixoItem === prefixoEsperado) {
      itensDoMes.push({ ...it, ano, mes, dia: dItem, data: dataIso, unidadeNome: obterNomeCanonicoUnidade(it.unidadeNome) });
    } else {
      itensDeOutroMes.push({ ...it, ano: aItem, mes: mItem, dia: dItem, data: dataIso });
    }
  }

  // Deduplicação: se houver mais de um caixa do mesmo dia para a mesma unidade/divisão,
  // o mais novo substitui o mais antigo tomando o seu lugar (não soma)
  const mapaDeduplicado = new Map<string, FaturamentoDiarioUnidadeItem>();
  for (const it of itensDoMes) {
    const chave = obterChaveItemDiario(it, ano, mes);
    mapaDeduplicado.set(chave, it);
  }

  const envelopeLimpo: FaturamentoDiarioEnvelope = {
    ...envelope,
    ano,
    mes,
    itens: Array.from(mapaDeduplicado.values()),
  };

  return { envelopeLimpo, itensDeOutroMes };
};

/**
 * Carrega todos os lançamentos diários importados para o mês/ano selecionado com busca multiescopo
 */
export const obterFaturamentoDiarioUnidadesMes = async (
  ano: number,
  mes: number
): Promise<FaturamentoDiarioEnvelope | null> => {
  const storageKey = obterStorageKeyDiario(ano, mes);
  const cacheLocalStr = typeof window !== 'undefined' ? cacheLocalGet(storageKey) : null;
  let cacheLocal: FaturamentoDiarioEnvelope | null = null;
  try {
    cacheLocal = cacheLocalStr ? JSON.parse(cacheLocalStr) : null;
  } catch {
    cacheLocal = null;
  }
  if (cacheLocal && (!cacheLocal.itens || cacheLocal.itens.length === 0)) {
    cacheLocal = null;
  }

  let envelopeRetornado: FaturamentoDiarioEnvelope | null = cacheLocal;

  if (!isTestEnvSemMockFetch()) {
    const escopos = obterEscoposMatrizFaturamento();
    const resultados = await Promise.all(
      escopos.map(async (escopo, ordem) => {
        try {
          const supabaseKey = obterSupabaseKeyDiario(ano, mes, escopo);
          const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(supabaseKey)}&select=value`;
          const res = await fetch(url, {
            cache: 'no-store',
            headers: {
              Authorization: `Bearer ${publicAnonKey}`,
              apikey: publicAnonKey,
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              Pragma: 'no-cache',
            },
          });
          if (!res.ok) return null;
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
            const remoto = (typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value) as FaturamentoDiarioEnvelope;
            if (remoto && Array.isArray(remoto.itens)) {
              return { remoto, ts: extrairTimestampRemoto(remoto), qtd: remoto.itens.length, ordem };
            }
          }
        } catch {
          // continua nos demais escopos
        }
        return null;
      })
    );

    const candidatos = resultados.filter((r): r is NonNullable<typeof r> => r !== null);
    if (candidatos.length > 0) {
      candidatos.sort((a, b) => {
        if (b.ts !== a.ts) return b.ts - a.ts;
        if (b.qtd !== a.qtd) return b.qtd - a.qtd;
        return a.ordem - b.ordem;
      });
      envelopeRetornado = candidatos[0].remoto;
    }
  }

  const { envelopeLimpo, itensDeOutroMes } = sanitizarItensDiariosEnvelope(envelopeRetornado, ano, mes);

  // Se foram detectados itens com datas de outros meses misturados indevidamente neste envelope:
  if (itensDeOutroMes.length > 0) {
    if (typeof window !== 'undefined' && envelopeLimpo) {
      cacheLocalSet(storageKey, JSON.stringify(envelopeLimpo));
    }
    // Encaminha e salva automaticamente cada item no seu mês correto
    const grupos = new Map<string, { ano: number; mes: number; itens: FaturamentoDiarioUnidadeItem[] }>();
    for (const it of itensDeOutroMes) {
      const chave = `${it.ano}-${it.mes}`;
      if (!grupos.has(chave)) {
        grupos.set(chave, { ano: it.ano, mes: it.mes, itens: [] });
      }
      grupos.get(chave)!.itens.push(it);
    }
    for (const g of grupos.values()) {
      void salvarFaturamentoDiarioUnidadesMes(g.ano, g.mes, g.itens);
    }
  } else if (envelopeRetornado && typeof window !== 'undefined') {
    cacheLocalSet(storageKey, JSON.stringify(envelopeRetornado));
  }

  return envelopeLimpo;
};

/**
 * Salva ou mescla novos lançamentos diários para o mês com replicação multiescopo no Supabase.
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
      const chave = obterChaveItemDiario(it, ano, mes);
      mapaItens.set(chave, it);
    }
  }

  // Separa novos itens que possam pertencer a outra competência pela sua dataIso
  const prefixoEsperado = `${ano}-${String(mes).padStart(2, '0')}`;
  const itensDeOutrasCompetencias = new Map<string, { ano: number; mes: number; itens: FaturamentoDiarioUnidadeItem[] }>();

  for (const it of novosItens) {
    const partes = (it.data || '').split('-');
    const aItem = partes.length === 3 ? parseInt(partes[0], 10) : it.ano || ano;
    const mItem = partes.length === 3 ? parseInt(partes[1], 10) : it.mes || mes;
    const dItem = partes.length === 3 ? parseInt(partes[2], 10) : it.dia || 1;
    const dataIso = `${aItem}-${String(mItem).padStart(2, '0')}-${String(dItem).padStart(2, '0')}`;
    const prefixoItem = `${aItem}-${String(mItem).padStart(2, '0')}`;

    const itemFormatado: FaturamentoDiarioUnidadeItem = {
      ...it,
      ano: aItem,
      mes: mItem,
      dia: dItem,
      data: dataIso,
      unidadeNome: obterNomeCanonicoUnidade(it.unidadeNome),
      importadoEm: it.importadoEm || importadoEm,
      importadoPor: it.importadoPor || importadoPor,
      nomeArquivoOrigem: it.nomeArquivoOrigem || nomeArquivo || 'Importação Diária',
    };

    const chave = obterChaveItemDiario(itemFormatado, aItem, mItem);

    if (prefixoItem === prefixoEsperado) {
      // Ao colocar mais de um caixa do mesmo dia, o novo substitui o mais antigo (toma o seu lugar, NÃO soma)
      for (const [k, itemExistente] of mapaItens.entries()) {
        if (obterChaveItemDiario(itemExistente, ano, mes) === chave) {
          mapaItens.delete(k);
        }
      }
      mapaItens.set(chave, itemFormatado);
    } else {
      const chaveOutra = `${aItem}-${mItem}`;
      if (!itensDeOutrasCompetencias.has(chaveOutra)) {
        itensDeOutrasCompetencias.set(chaveOutra, { ano: aItem, mes: mItem, itens: [] });
      }
      itensDeOutrasCompetencias.get(chaveOutra)!.itens.push(itemFormatado);
    }
  }

  // Se houver lançamentos com datas pertencentes a outros meses, grava-os nos seus envelopes corretos
  if (itensDeOutrasCompetencias.size > 0) {
    for (const outra of itensDeOutrasCompetencias.values()) {
      void salvarFaturamentoDiarioUnidadesMes(
        outra.ano,
        outra.mes,
        outra.itens,
        nomeArquivo
      );
    }
  }

  // Garante que o envelope final contenha única e exclusivamente itens da competência (ano, mes)
  const itensValidosDoMes = Array.from(mapaItens.values()).filter((it) => {
    const partes = (it.data || '').split('-');
    const aItem = partes.length === 3 ? parseInt(partes[0], 10) : it.ano || ano;
    const mItem = partes.length === 3 ? parseInt(partes[1], 10) : it.mes || mes;
    return aItem === ano && mItem === mes;
  });

  const itensOrdenados = itensValidosDoMes.sort((a, b) => {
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
    _atualizadoEm: Date.now(),
  };

  const storageKey = obterStorageKeyDiario(ano, mes);
  if (typeof window !== 'undefined') {
    if (envelope.itens.length === 0) {
      cacheLocalRemove(storageKey);
    } else {
      cacheLocalSet(storageKey, JSON.stringify(envelope));
    }
  }

  if (isTestEnvSemMockFetch()) {
    return envelope;
  }

  const escoposAlvo = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      try {
        const supabaseKey = obterSupabaseKeyDiario(ano, mes, escopo);
        const res = await fetch(SUPABASE_REST_URL, {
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
        if (!res.ok) {
          console.warn(`[FaturamentoUnidadesDiario] Falha ao sincronizar diário (${escopo}):`, res.status, res.statusText);
        }
      } catch (err) {
        console.warn(`[FaturamentoUnidadesDiario] Erro ao sincronizar diário (${escopo}):`, err);
      }
    })
  );

  notificarSincronizacaoFaturamento(true);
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
    cacheLocalRemove(storageKey);
  }

  if (isTestEnvSemMockFetch()) {
    return;
  }

  const escoposAlvo = obterEscoposAlvoPersistencia();
  const envelopeVazio: FaturamentoDiarioEnvelope = {
    ano,
    mes,
    itens: [],
    importadoEm: new Date().toISOString(),
  };

  await Promise.allSettled(
    escoposAlvo.map(async (escopo) => {
      const supabaseKey = obterSupabaseKeyDiario(ano, mes, escopo);
      // 1. Sobrescreve no Supabase com envelope vazio garantido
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
            value: envelopeVazio,
          }),
        });
      } catch (err) {
        console.warn(`[FaturamentoUnidadesDiario] Erro ao sobrescrever vazio (${escopo}):`, err);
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
        console.warn(`[FaturamentoUnidadesDiario] Erro ao deletar no Supabase (${escopo}):`, err);
      }
    })
  );
};

/**
 * Substitui integralmente o faturamento de uma unidade em um mês específico (mês anterior ou qualquer competência),
 * removendo todos os lançamentos anteriores daquela unidade e garantindo que o novo valor NÃO se soma aos anteriores.
 */
export const ajustarFaturamentoTotalUnidadeMes = async (
  ano: number,
  mes: number,
  unidadeNome: string,
  novoValorTotal: number,
  divisaoId?: string,
  divisaoNome?: string,
  formas?: { dinheiro: number; pix: number; debito: number; credito: number; outros: number }
): Promise<{ diarioEnvelope: FaturamentoDiarioEnvelope; mensalEnvelope: FaturamentoMensalEnvelope }> => {
  const uCanonico = obterNomeCanonicoUnidade(unidadeNome);
  const normU = normalizarTexto(uCanonico);

  // 1. Atualiza Envelope Diário: limpa lançamentos anteriores desta unidade no mês e adiciona item com novo total
  const diarioAtual = await obterFaturamentoDiarioUnidadesMes(ano, mes);
  const itensDiariosFiltrados = (diarioAtual?.itens || []).filter((it) => {
    const normIt = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
    const bateUnidade = normIt === normU || normIt.includes(normU) || normU.includes(normIt);
    if (!bateUnidade) return true;
    if (divisaoId && it.divisaoId) {
      return it.divisaoId !== divisaoId;
    }
    return false; // Remove todos os lançamentos anteriores desta unidade
  });

  const itemDiarioAjustado: FaturamentoDiarioUnidadeItem = {
    id: `ajuste-fat-${ano}-${mes}-${normU}-${divisaoId || 'geral'}-${Date.now()}`,
    ano,
    mes,
    dia: 1,
    data: `${ano}-${String(mes).padStart(2, '0')}-01`,
    unidadeNome: uCanonico,
    divisaoId,
    divisaoNome,
    valorTotal: novoValorTotal,
    valorDinheiro: formas?.dinheiro || 0,
    valorPix: formas?.pix || 0,
    valorDebito: formas?.debito || 0,
    valorCredito: formas?.credito || 0,
    valorOutros: formas?.outros !== undefined ? formas.outros : (formas ? 0 : novoValorTotal),
    nomeArquivoOrigem: 'Ajuste Manual de Faturamento',
    importadoEm: new Date().toISOString(),
    importadoPor: 'Gestor',
  };

  const novosItensDiarios = [...itensDiariosFiltrados, itemDiarioAjustado];
  const diarioEnvelope = await salvarFaturamentoDiarioUnidadesMes(
    ano,
    mes,
    novosItensDiarios,
    'Ajuste Manual de Faturamento',
    true // substituirTodos = true (garante que não soma com nada)
  );

  // 2. Atualiza Envelope Mensal: substitui item desta unidade
  const mensalAtual = await obterFaturamentoUnidadesMes(ano, mes);
  const itensMensaisFiltrados = (mensalAtual?.itens || []).filter((it) => {
    const normIt = normalizarTexto(obterNomeCanonicoUnidade(it.unidadeNome));
    const bateUnidade = normIt === normU || normIt.includes(normU) || normU.includes(normIt);
    if (!bateUnidade) return true;
    if (divisaoId && it.divisaoId) {
      return it.divisaoId !== divisaoId;
    }
    return false;
  });

  const itemMensalAjustado: FaturamentoUnidadeMesItem = {
    id: `fat-mensal-ajuste-${ano}-${mes}-${normU}-${divisaoId || 'geral'}-${Date.now()}`,
    ano,
    mes,
    unidadeNome: uCanonico,
    divisaoId,
    divisaoNome,
    valorTotal: novoValorTotal,
    valorDinheiro: formas?.dinheiro || 0,
    valorPix: formas?.pix || 0,
    valorDebito: formas?.debito || 0,
    valorCredito: formas?.credito || 0,
    valorOutros: formas?.outros !== undefined ? formas.outros : (formas ? 0 : novoValorTotal),
  };

  const novosItensMensais = [...itensMensaisFiltrados, itemMensalAjustado];
  const mensalEnvelope = await salvarFaturamentoUnidadesMes(
    ano,
    mes,
    novosItensMensais,
    'Ajuste Manual de Faturamento'
  );

  return { diarioEnvelope, mensalEnvelope };
};

const REALTIME_CHANNEL_FATURAMENTO = 'nfsystem_faturamento_unidades_global';
const ORIGEM_CLIENTE_SYNC = `cli_${Math.random().toString(36).slice(2, 10)}_${Date.now()}`;
let canalRealtimeGlobal: ReturnType<typeof supabase.channel> | null = null;
let canalRealtimePronto = false;
const ouvintesRemotosFaturamento = new Set<() => void>();

const garantirCanalRealtimeFaturamento = () => {
  if (typeof window === 'undefined' || isAmbienteTesteVitest()) return null;
  if (canalRealtimeGlobal) return canalRealtimeGlobal;

  try {
    const ch = supabase.channel(REALTIME_CHANNEL_FATURAMENTO, {
      config: { broadcast: { self: false } },
    });

    ch.on('broadcast', { event: 'faturamento_updated' }, (msg: any) => {
      if (msg?.payload?.origem === ORIGEM_CLIENTE_SYNC) return;
      ouvintesRemotosFaturamento.forEach((cb) => {
        try {
          cb();
        } catch {
          // ignora erro individual
        }
      });
    });

    ch.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'kv_store_6f68749b',
      },
      (payload: any) => {
        const keyAlterada = String(payload?.new?.key || payload?.old?.key || '');
        if (
          !keyAlterada ||
          keyAlterada.includes('faturamento') ||
          keyAlterada.includes('comissoes') ||
          keyAlterada.includes('configuracao_unidades') ||
          keyAlterada.includes('duplicidades_caixas')
        ) {
          ouvintesRemotosFaturamento.forEach((cb) => {
            try {
              cb();
            } catch {
              // ignora erro individual
            }
          });
        }
      }
    );

    ch.subscribe((status) => {
      canalRealtimePronto = status === 'SUBSCRIBED';
    });

    canalRealtimeGlobal = ch;
    return ch;
  } catch {
    return null;
  }
};

export const assinarSincronizacaoRemotaFaturamento = (onRemoteUpdate: () => void): (() => void) => {
  if (typeof window === 'undefined' || isAmbienteTesteVitest()) {
    return () => {};
  }
  ouvintesRemotosFaturamento.add(onRemoteUpdate);
  garantirCanalRealtimeFaturamento();
  return () => {
    ouvintesRemotosFaturamento.delete(onRemoteUpdate);
  };
};

export const notificarSincronizacaoFaturamento = (ignorarJanelaAtual: boolean = false) => {
  if (typeof window !== 'undefined') {
    try {
      if ('BroadcastChannel' in window) {
        const channel = new BroadcastChannel('faturamento_unidades_sync');
        channel.postMessage({ timestamp: Date.now(), origem: ORIGEM_CLIENTE_SYNC });
        channel.close();
      }
      if (!ignorarJanelaAtual) {
        window.dispatchEvent(new Event('faturamento_remoto_atualizado'));
      }
    } catch {
      // Silencia falhas eventuais
    }

    if (!isAmbienteTesteVitest()) {
      try {
        const ch = garantirCanalRealtimeFaturamento();
        if (ch && canalRealtimePronto) {
          void ch.send({
            type: 'broadcast',
            event: 'faturamento_updated',
            payload: { timestamp: Date.now(), origem: ORIGEM_CLIENTE_SYNC },
          });
        }
      } catch {
        // Silencia falha eventual de WebSocket
      }
    }
  }
};


