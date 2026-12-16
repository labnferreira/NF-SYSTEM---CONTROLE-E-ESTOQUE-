import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from './session';
import { dataPagamentoPertenceAoMesUnidade } from './competenciaPagamento';

export type StatusPagamentoPlanoSaude = 'PAGO' | 'PENDENTE' | 'VENCIDO' | 'A_VENCER' | 'PARCIAL';

export interface FaturamentoPlanoSaudeItem {
  id: string;
  planoSaude: string;
  unidadeId?: string;
  unidadeNome?: string;
  unidade?: string;
  periodoInicial: string;
  periodoFinal: string;
  numeroNotaFiscal: string;
  dataEmissao: string;
  dataEnvioLote?: string;
  valorFaturamento: number;
  acrescimosOuParcelas: number;
  valorTotal: number;
  valorPago: number;
  valorPendente: number;
  vencimento: string;
  dataPagamento: string;
  status: StatusPagamentoPlanoSaude | string;
  formaPagamento: string;
  fonteFinanceira: string;
  observacoes?: string;
  descricaoNota?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const STORAGE_KEY_FATURAMENTOS = 'labstock_faturamento_planos_saude_items';
export const STORAGE_KEY_PLANOS_SAUDE = 'labstock_faturamento_planos_saude_lista';
export const STORAGE_KEY_PLANOS_SAUDE_VINCULOS = 'labstock_faturamento_planos_saude_vinculos_unidades';
export const FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT = 'faturamento_planos_saude_updated';
export const PLANOS_SAUDE_VINCULOS_UPDATED_EVENT = 'planos_saude_vinculos_updated';
const BROADCAST_CHANNEL_NAME = 'faturamento_planos_saude_channel';

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

export const PLANOS_SAUDE_PADRAO = [
  'UNIMED',
  'BRADESCO SAÚDE',
  'AMIL',
  'SULAMÉRICA',
  'CASSI',
  'POSTAL SAÚDE',
  'GEAP',
  'IPÊ SAÚDE',
  'HAPVIDA',
  'NOTREDAME INTERMÉDICA',
  'PASC',
];

/**
 * Retorna o slug/código da matriz atual para isolamento multi-tenant
 */
export const obterEscopoMatrizPlanosSaude = (): string => {
  const session = getSession();
  return String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();
};

export const obterSupabaseKeyItens = (): string => {
  const matriz = obterEscopoMatrizPlanosSaude();
  return `tenant:${matriz}:financeiro:faturamento_planos_saude:itens`;
};

export const obterSupabaseKeyListaPlanosSaude = (): string => {
  const matriz = obterEscopoMatrizPlanosSaude();
  return `tenant:${matriz}:financeiro:faturamento_planos_saude:lista`;
};

export const obterSupabaseKeyVinculosPlanosSaude = (): string => {
  const matriz = obterEscopoMatrizPlanosSaude();
  return `tenant:${matriz}:financeiro:faturamento_planos_saude:vinculos`;
};

/**
 * Notifica outras abas e componentes da aplicação sobre atualizações
 */
const notificarAtualizacaoLocalEBroadcast = (dados?: any) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT, { detail: dados }));
    } catch {
      // Ignora erro de dispatch
    }
    try {
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        bc.postMessage({ type: 'UPDATED', timestamp: Date.now() });
        bc.close();
      }
    } catch {
      // Ignora erro de broadcast
    }
  }
};

/**
 * Obtém a lista de planos de saúde cadastrados (cache síncrono com fallback)
 */
export const obterPlanosSaudeCadastrados = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PLANOS_SAUDE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return PLANOS_SAUDE_PADRAO;
};

const isTestEnvSemMockFetch = (): boolean => {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
    const f = globalThis.fetch as any;
    if (!f || (!f._isMockFunction && !f.mock && !f.__promisify__)) {
      return true;
    }
  }
  return false;
};

/**
 * Carrega a lista de planos de saúde do Supabase e sincroniza no cache local
 */
export const obterPlanosSaudeCadastradosRemoto = async (): Promise<string[]> => {
  const cacheLocal = obterPlanosSaudeCadastrados();
  if (isTestEnvSemMockFetch()) {
    return cacheLocal;
  }
  try {
    const supabaseKey = obterSupabaseKeyListaPlanosSaude();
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

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto: string[] =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        if (Array.isArray(remoto) && remoto.length > 0) {
          try {
            localStorage.setItem(STORAGE_KEY_PLANOS_SAUDE, JSON.stringify(remoto));
          } catch {}
          return remoto;
        }
      }
    }
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Falha ao carregar lista de planos de saúde do Supabase:', err);
  }
  return cacheLocal;
};

/**
 * Salva a lista de planos de saúde cadastrados localmente e no Supabase
 */
export const salvarPlanosSaudeCadastrados = (lista: string[]): string[] => {
  const limpa = Array.from(new Set(lista.map((p) => p.trim()))).filter(Boolean).sort((a, b) => a.localeCompare(b));
  try {
    localStorage.setItem(STORAGE_KEY_PLANOS_SAUDE, JSON.stringify(limpa));
  } catch {
    // ignora falha local
  }

  // Sincroniza em nuvem no Supabase
  try {
    const supabaseKey = obterSupabaseKeyListaPlanosSaude();
    fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: limpa,
      }),
    }).catch((err) => {
      console.warn('[FaturamentoPlanosSaude] Erro ao sincronizar planos de saúde no Supabase:', err);
    });
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Erro ao disparar sincronização no Supabase:', err);
  }

  notificarAtualizacaoLocalEBroadcast();
  return limpa;
};

/**
 * Adiciona um plano de saúde à lista
 */
export const adicionarPlanoSaude = (nome: string): string[] => {
  const lista = obterPlanosSaudeCadastrados();
  const nomeTrim = nome.trim();
  if (!nomeTrim) return lista;
  if (!lista.some((p) => p.toLowerCase() === nomeTrim.toLowerCase())) {
    const novaLista = [...lista, nomeTrim];
    return salvarPlanosSaudeCadastrados(novaLista);
  }
  return lista;
};

/**
 * Edita o nome de um plano de saúde existente na lista e sincroniza
 * Também atualiza o nome em todos os faturamentos cadastrados para ele
 */
export const editarPlanoSaude = async (nomeAntigo: string, nomeNovo: string): Promise<string[]> => {
  const nomeAntigoTrim = nomeAntigo.trim();
  const nomeNovoTrim = nomeNovo.trim();
  if (!nomeNovoTrim || !nomeAntigoTrim) throw new Error('Nome inválido.');
  if (nomeAntigoTrim.toLowerCase() === nomeNovoTrim.toLowerCase()) return obterPlanosSaudeCadastrados();

  const lista = obterPlanosSaudeCadastrados();
  // Verifica duplicidade
  if (lista.some((p) => p.toLowerCase() === nomeNovoTrim.toLowerCase())) {
    throw new Error(`Já existe um plano de saúde com o nome "${nomeNovoTrim}".`);
  }

  const novaLista = lista.map((p) =>
    p.toLowerCase() === nomeAntigoTrim.toLowerCase() ? nomeNovoTrim : p
  );
  const listaAtualizada = salvarPlanosSaudeCadastrados(novaLista);

  // Migra vínculo de unidade caso o plano renomeado estivesse vinculado
  const vinculosAtuais = obterVinculosPlanosSaudeUnidades();
  const chaveAntiga = Object.keys(vinculosAtuais).find(
    (k) => k.trim().toLowerCase() === nomeAntigoTrim.toLowerCase()
  );
  if (chaveAntiga) {
    const unidadeVinculada = vinculosAtuais[chaveAntiga];
    delete vinculosAtuais[chaveAntiga];
    if (unidadeVinculada) {
      vinculosAtuais[nomeNovoTrim] = unidadeVinculada;
    }
    salvarVinculosPlanosSaudeUnidades(vinculosAtuais);
  }

  // Atualiza nome nos faturamentos existentes
  try {
    const faturamentos = await listarFaturamentosPlanosSaude();
    const faturamentosAtualizados = faturamentos.map((f) =>
      f.planoSaude.toLowerCase() === nomeAntigoTrim.toLowerCase()
        ? { ...f, planoSaude: nomeNovoTrim, updatedAt: new Date().toISOString() }
        : f
    );
    const algumAtualizado = faturamentosAtualizados.some(
      (f, i) => f.planoSaude !== faturamentos[i].planoSaude
    );
    if (algumAtualizado) {
      await salvarTodosFaturamentosPlanosSaude(faturamentosAtualizados);
    }
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Erro ao renomear plano nos faturamentos:', err);
  }

  return listaAtualizada;
};

/**
 * Exclui um plano de saúde da lista cadastrada e sincroniza
 */
export const excluirPlanoSaude = (nome: string): string[] => {
  const lista = obterPlanosSaudeCadastrados();
  const filtrada = lista.filter((p) => p.toLowerCase() !== nome.trim().toLowerCase());
  return salvarPlanosSaudeCadastrados(filtrada);
};

/**
 * Obtém o mapa de vínculos { [planoSaudeNome]: unidadeNome } do cache local
 */
export const obterVinculosPlanosSaudeUnidades = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PLANOS_SAUDE_VINCULOS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {}
  return {};
};

/**
 * Carrega o mapa de vínculos de planos de saúde do Supabase e sincroniza no cache local
 */
export const obterVinculosPlanosSaudeUnidadesRemoto = async (): Promise<Record<string, string>> => {
  const cacheLocal = obterVinculosPlanosSaudeUnidades();
  try {
    const supabaseKey = obterSupabaseKeyVinculosPlanosSaude();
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
        const remoto: Record<string, string> =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        if (remoto && typeof remoto === 'object' && !Array.isArray(remoto)) {
          try {
            localStorage.setItem(STORAGE_KEY_PLANOS_SAUDE_VINCULOS, JSON.stringify(remoto));
          } catch {}
          return remoto;
        }
      }
    }
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Erro ao carregar vínculos de planos do Supabase:', err);
  }
  return cacheLocal;
};

/**
 * Salva o mapa de vínculos de planos de saúde localmente e no Supabase
 */
export const salvarVinculosPlanosSaudeUnidades = (vinculos: Record<string, string>): Record<string, string> => {
  const limpos: Record<string, string> = {};
  for (const [plano, unid] of Object.entries(vinculos)) {
    const p = (plano || '').trim();
    const u = (unid || '').trim();
    if (p && u) {
      limpos[p] = u;
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY_PLANOS_SAUDE_VINCULOS, JSON.stringify(limpos));
  } catch {}

  try {
    const supabaseKey = obterSupabaseKeyVinculosPlanosSaude();
    fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: supabaseKey,
        value: limpos,
      }),
    }).catch((err) => {
      console.warn('[FaturamentoPlanosSaude] Erro ao sincronizar vínculos no Supabase:', err);
    });
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Erro ao disparar sincronização de vínculos no Supabase:', err);
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(PLANOS_SAUDE_VINCULOS_UPDATED_EVENT, { detail: limpos }));
      window.dispatchEvent(new CustomEvent(FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT));
    } catch {}
  }

  return limpos;
};

/**
 * Vincula ou desvincula um plano de saúde a uma unidade da rede
 */
export const vincularPlanoSaudeAUnidade = (
  planoSaude: string,
  unidadeNome: string | null | undefined
): Record<string, string> => {
  const vinculos = { ...obterVinculosPlanosSaudeUnidades() };
  const pTrim = (planoSaude || '').trim();
  if (!pTrim) return vinculos;

  const chavesParaRemover = Object.keys(vinculos).filter(
    (k) => k.toLowerCase() === pTrim.toLowerCase()
  );
  for (const k of chavesParaRemover) {
    delete vinculos[k];
  }

  if (unidadeNome && unidadeNome.trim()) {
    vinculos[pTrim] = unidadeNome.trim();
  }

  return salvarVinculosPlanosSaudeUnidades(vinculos);
};

/**
 * Obtém a unidade vinculada a um plano de saúde (ou null se não vinculada)
 */
export const obterUnidadeVinculadaPlanoSaude = (
  planoSaude: string,
  vinculos = obterVinculosPlanosSaudeUnidades()
): string | null => {
  if (!planoSaude) return null;
  const pTrim = planoSaude.trim().toLowerCase();
  for (const [plano, unid] of Object.entries(vinculos)) {
    if (plano.trim().toLowerCase() === pTrim && unid && unid.trim()) {
      return unid.trim();
    }
  }
  return null;
};

export interface ResumoPagamentosPlanoSaudeUnidadeMes {
  unidadeNome: string;
  ano: number;
  mes: number;
  totalPago: number;
  planosVinculados: string[];
  planosDetalhados: {
    planoSaude: string;
    valorPago: number;
    dataPagamento: string;
    numeroNotaFiscal: string;
  }[];
}

/**
 * Calcula a soma dos valores pagos no mês especificado para os planos de saúde vinculados a uma dada unidade.
 * Para a Matriz, considera pagamentos do dia 16 do mês de referência até o dia 15 do mês seguinte.
 */
export const calcularPagamentosPlanosSaudePorUnidadeMes = (
  unidadeNome: string,
  ano: number,
  mes: number,
  faturamentos: FaturamentoPlanoSaudeItem[],
  vinculos = obterVinculosPlanosSaudeUnidades()
): ResumoPagamentosPlanoSaudeUnidadeMes => {
  const normAlvo = (unidadeNome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const planosVinculados: string[] = [];
  if (vinculos && typeof vinculos === 'object') {
    Object.entries(vinculos).forEach(([plano, unid]) => {
      if (!unid) return;
      const n = unid
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
      if (n === normAlvo || n.includes(normAlvo) || normAlvo.includes(n)) {
        planosVinculados.push(plano);
      }
    });
  }

  const planosDetalhados: ResumoPagamentosPlanoSaudeUnidadeMes['planosDetalhados'] = [];
  let totalPago = 0;

  faturamentos.forEach((item) => {
    const vFaturamento = Number(item.valorFaturamento) || 0;
    if (vFaturamento <= 0) return;

    if (!dataPagamentoPertenceAoMesUnidade(item.dataPagamento, ano, mes, unidadeNome)) return;

    const unidVinculada =
      (item.unidadeNome && item.unidadeNome.trim()) ||
      (item.unidade && item.unidade.trim()) ||
      obterUnidadeVinculadaPlanoSaude(item.planoSaude, vinculos);
    if (!unidVinculada) return;

    const normVinculada = unidVinculada
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

    if (
      normVinculada === normAlvo ||
      normVinculada.includes(normAlvo) ||
      normAlvo.includes(normVinculada)
    ) {
      totalPago += vFaturamento;
      planosDetalhados.push({
        planoSaude: item.planoSaude,
        valorPago: vFaturamento,
        dataPagamento: item.dataPagamento,
        numeroNotaFiscal: item.numeroNotaFiscal,
      });
    }
  });

  return {
    unidadeNome,
    ano,
    mes,
    totalPago: Math.round(totalPago * 100) / 100,
    planosVinculados,
    planosDetalhados,
  };
};

/**
 * Lista todos os faturamentos de planos de saúde consultando o Supabase com fallback local
 */
export const listarFaturamentosPlanosSaude = async (): Promise<FaturamentoPlanoSaudeItem[]> => {
  let cacheLocal: FaturamentoPlanoSaudeItem[] | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FATURAMENTOS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cacheLocal = parsed;
      }
    }
  } catch {
    // fallback
  }

  try {
    const supabaseKey = obterSupabaseKeyItens();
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

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto: FaturamentoPlanoSaudeItem[] =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        if (Array.isArray(remoto)) {
          try {
            localStorage.setItem(STORAGE_KEY_FATURAMENTOS, JSON.stringify(remoto));
          } catch {}
          return remoto;
        }
      }
    }
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Falha ao consultar Supabase, utilizando cache local:', err);
  }

  if (cacheLocal && cacheLocal.length > 0) {
    return cacheLocal;
  }

  return [];
};

/**
 * Salva todos os faturamentos de planos de saúde tanto localmente quanto no Supabase
 */
export const salvarTodosFaturamentosPlanosSaude = async (items: FaturamentoPlanoSaudeItem[]) => {
  // 1. Salva localmente para resposta instantânea
  try {
    localStorage.setItem(STORAGE_KEY_FATURAMENTOS, JSON.stringify(items));
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Falha ao gravar localStorage:', err);
  }

  // 2. Persiste em nuvem no Supabase na tabela multi-tenant kv_store_6f68749b
  try {
    const supabaseKey = obterSupabaseKeyItens();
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
        value: items,
      }),
    });
  } catch (err) {
    console.warn('[FaturamentoPlanosSaude] Erro ao salvar dados no Supabase:', err);
  }

  // 3. Notifica abas e eventos
  notificarAtualizacaoLocalEBroadcast();
};

/**
 * Cria um novo lançamento de faturamento e sincroniza no Supabase
 */
export const criarFaturamentoPlanoSaude = async (
  item: Omit<FaturamentoPlanoSaudeItem, 'id' | 'createdAt' | 'updatedAt'>
): Promise<FaturamentoPlanoSaudeItem> => {
  const lista = await listarFaturamentosPlanosSaude();
  const novo: FaturamentoPlanoSaudeItem = {
    ...item,
    id: `plano-fat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const atualizado = [novo, ...lista];
  await salvarTodosFaturamentosPlanosSaude(atualizado);

  // Adiciona o plano de saúde à lista cadastrada se for novo
  adicionarPlanoSaude(item.planoSaude);

  return novo;
};

/**
 * Atualiza um lançamento existente respeitando o status informado pelo usuário
 */
export const atualizarFaturamentoPlanoSaude = async (
  id: string,
  dados: Partial<FaturamentoPlanoSaudeItem>
): Promise<FaturamentoPlanoSaudeItem> => {
  const lista = await listarFaturamentosPlanosSaude();
  const index = lista.findIndex((x) => x.id === id);
  if (index === -1) {
    throw new Error('Lançamento de faturamento não encontrado.');
  }

  const atualizadoItem: FaturamentoPlanoSaudeItem = {
    ...lista[index],
    ...dados,
    updatedAt: new Date().toISOString(),
  };

  // Recalcula valor total e valor pendente se valores foram modificados
  const valFat = Number(atualizadoItem.valorFaturamento) || 0;
  const acresc = Number(atualizadoItem.acrescimosOuParcelas) || 0;
  atualizadoItem.valorTotal = Math.round((valFat + acresc) * 100) / 100;

  const valPago = Number(atualizadoItem.valorPago) || 0;
  atualizadoItem.valorPendente = Math.max(0, Math.round((atualizadoItem.valorTotal - valPago) * 100) / 100);

  // Respeita a intenção explícita do status se foi fornecido nos dados
  if (dados.status) {
    atualizadoItem.status = String(dados.status).toUpperCase();
  } else if (valPago >= atualizadoItem.valorTotal && atualizadoItem.valorTotal > 0) {
    atualizadoItem.status = 'PAGO';
  } else if (atualizadoItem.vencimento) {
    const hojeStr = new Date().toISOString().split('T')[0];
    if (atualizadoItem.vencimento < hojeStr && atualizadoItem.valorPendente > 0) {
      atualizadoItem.status = 'VENCIDO';
    } else {
      atualizadoItem.status = 'PENDENTE';
    }
  }

  // Validação estrita: para status PAGO é obrigatório ter todas as informações de pagamento
  if (atualizadoItem.status === 'PAGO') {
    if (valPago <= 0) {
      throw new Error('Para salvar como PAGO, é obrigatório informar o Valor Pago (maior que zero).');
    }
    if (!atualizadoItem.dataPagamento || !atualizadoItem.dataPagamento.trim()) {
      throw new Error('Para salvar como PAGO, é obrigatório informar a Data de Pagamento.');
    }
    if (!atualizadoItem.formaPagamento || !atualizadoItem.formaPagamento.trim()) {
      throw new Error('Para salvar como PAGO, é obrigatório informar a Forma de Pagamento.');
    }
    if (!atualizadoItem.fonteFinanceira || !atualizadoItem.fonteFinanceira.trim()) {
      throw new Error('Para salvar como PAGO, é obrigatório informar a Fonte Financeira (Banco).');
    }
  }

  lista[index] = atualizadoItem;
  await salvarTodosFaturamentosPlanosSaude(lista);
  if (atualizadoItem.planoSaude) {
    adicionarPlanoSaude(atualizadoItem.planoSaude);
  }
  return atualizadoItem;
};

/**
 * Atualização rápida de status de um lançamento diretamente na tabela
 * com sincronização imediata no Supabase
 */
export const atualizarStatusFaturamentoPlanoSaude = async (
  id: string,
  novoStatus: StatusPagamentoPlanoSaude | string
): Promise<FaturamentoPlanoSaudeItem> => {
  const lista = await listarFaturamentosPlanosSaude();
  const index = lista.findIndex((x) => x.id === id);
  if (index === -1) {
    throw new Error('Lançamento de faturamento não encontrado.');
  }

  const itemAtual = lista[index];
  const statusFormatado = novoStatus.toUpperCase();
  const total = Number(itemAtual.valorTotal) || Number(itemAtual.valorFaturamento) || 0;

  let valorPago = Number(itemAtual.valorPago) || 0;
  let valorPendente = Number(itemAtual.valorPendente) || total;
  let dataPagamento = itemAtual.dataPagamento || '';

  if (statusFormatado === 'PAGO') {
    if (valorPago <= 0) {
      if (total > 0) {
        valorPago = total;
        valorPendente = 0;
      } else {
        throw new Error('Para mudar para PAGO, é obrigatório informar o Valor Pago.');
      }
    }
    if (!dataPagamento) {
      dataPagamento = new Date().toISOString().split('T')[0];
    }
    if (!itemAtual.formaPagamento || !itemAtual.formaPagamento.trim()) {
      throw new Error('Para mudar para PAGO, é obrigatório informar a Forma de Pagamento.');
    }
    if (!itemAtual.fonteFinanceira || !itemAtual.fonteFinanceira.trim()) {
      throw new Error('Para mudar para PAGO, é obrigatório informar a Fonte Financeira (Banco).');
    }
  } else if (statusFormatado === 'PENDENTE' || statusFormatado === 'VENCIDO') {
    if (valorPago >= total && total > 0) {
      valorPago = 0;
      valorPendente = total;
      dataPagamento = '';
    }
  }

  const atualizado: FaturamentoPlanoSaudeItem = {
    ...itemAtual,
    status: statusFormatado,
    valorPago,
    valorPendente,
    dataPagamento,
    updatedAt: new Date().toISOString(),
  };

  lista[index] = atualizado;
  await salvarTodosFaturamentosPlanosSaude(lista);
  return atualizado;
};

/**
 * Exclui um lançamento e sincroniza a remoção no Supabase
 */
export const excluirFaturamentoPlanoSaude = async (id: string): Promise<boolean> => {
  const lista = await listarFaturamentosPlanosSaude();
  const filtrada = lista.filter((x) => x.id !== id);
  await salvarTodosFaturamentosPlanosSaude(filtrada);
  return true;
};
