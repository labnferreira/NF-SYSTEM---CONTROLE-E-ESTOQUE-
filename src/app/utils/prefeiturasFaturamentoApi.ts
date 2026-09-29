import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from './session';

export type StatusPagamentoPrefeitura = 'PAGO' | 'PENDENTE' | 'VENCIDO' | 'A_VENCER' | 'PARCIAL';

export interface FaturamentoPrefeituraItem {
  id: string;
  prefeitura: string;
  periodoInicial: string;
  periodoFinal: string;
  numeroNotaFiscal: string;
  dataEmissao: string;
  valorFaturamento: number;
  acrescimosOuParcelas: number;
  valorTotal: number;
  valorPago: number;
  valorPendente: number;
  vencimento: string;
  dataPagamento: string;
  status: StatusPagamentoPrefeitura | string;
  formaPagamento: string;
  fonteFinanceira: string;
  descricaoNota?: string;
  observacoes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const STORAGE_KEY_FATURAMENTOS = 'labstock_faturamento_prefeituras_items';
export const STORAGE_KEY_PREFEITURAS = 'labstock_faturamento_prefeituras_lista';
export const STORAGE_KEY_PREFEITURAS_VINCULOS = 'labstock_faturamento_prefeituras_vinculos_unidades';
export const FATURAMENTO_PREFEITURAS_UPDATED_EVENT = 'faturamento_prefeituras_updated';
export const PREFEITURAS_VINCULOS_UPDATED_EVENT = 'prefeituras_vinculos_updated';
const BROADCAST_CHANNEL_NAME = 'faturamento_prefeituras_channel';

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

/**
 * Retorna o slug/código da matriz atual para isolamento multi-tenant
 */
export const obterEscopoMatrizPrefeituras = (): string => {
  const session = getSession();
  return String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();
};

export const obterSupabaseKeyItens = (): string => {
  const matriz = obterEscopoMatrizPrefeituras();
  return `tenant:${matriz}:financeiro:faturamento_prefeituras:itens`;
};

export const obterSupabaseKeyListaPrefeituras = (): string => {
  const matriz = obterEscopoMatrizPrefeituras();
  return `tenant:${matriz}:financeiro:faturamento_prefeituras:lista`;
};

export const obterSupabaseKeyVinculosPrefeituras = (): string => {
  const matriz = obterEscopoMatrizPrefeituras();
  return `tenant:${matriz}:financeiro:faturamento_prefeituras:vinculos`;
};

/**
 * Notifica outras abas e componentes da aplicação sobre atualizações
 */
const notificarAtualizacaoLocalEBroadcast = (dados?: any) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(FATURAMENTO_PREFEITURAS_UPDATED_EVENT, { detail: dados }));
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
 * Obtém a lista de prefeituras cadastradas (cache síncrono com fallback)
 */
export const obterPrefeiturasCadastradas = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFEITURAS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback
  }
  return [];
};

/**
 * Carrega a lista de prefeituras do Supabase e sincroniza no cache local
 */
export const obterPrefeiturasCadastradasRemoto = async (): Promise<string[]> => {
  const cacheLocal = obterPrefeiturasCadastradas();
  try {
    const supabaseKey = obterSupabaseKeyListaPrefeituras();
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
        const remoto: string[] =
          typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
        if (Array.isArray(remoto) && remoto.length > 0) {
          try {
            localStorage.setItem(STORAGE_KEY_PREFEITURAS, JSON.stringify(remoto));
          } catch {}
          return remoto;
        }
      }
    }
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Falha ao carregar lista de prefeituras do Supabase:', err);
  }
  return cacheLocal;
};

/**
 * Salva a lista de prefeituras cadastradas localmente e no Supabase
 */
export const salvarPrefeiturasCadastradas = (lista: string[]): string[] => {
  const limpa = Array.from(new Set(lista.map((p) => p.trim()))).filter(Boolean).sort((a, b) => a.localeCompare(b));
  try {
    localStorage.setItem(STORAGE_KEY_PREFEITURAS, JSON.stringify(limpa));
  } catch {
    // ignora falha local
  }

  // Sincroniza em nuvem no Supabase
  try {
    const supabaseKey = obterSupabaseKeyListaPrefeituras();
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
      console.warn('[FaturamentoPrefeituras] Erro ao sincronizar prefeituras no Supabase:', err);
    });
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Erro ao disparar sincronização no Supabase:', err);
  }

  notificarAtualizacaoLocalEBroadcast();
  return limpa;
};

/**
 * Adiciona uma prefeitura à lista
 */
export const adicionarPrefeitura = (nome: string): string[] => {
  const lista = obterPrefeiturasCadastradas();
  const nomeTrim = nome.trim();
  if (!nomeTrim) return lista;
  if (!lista.some((p) => p.toLowerCase() === nomeTrim.toLowerCase())) {
    const novaLista = [...lista, nomeTrim];
    return salvarPrefeiturasCadastradas(novaLista);
  }
  return lista;
};

/**
 * Edita o nome de uma prefeitura existente na lista e sincroniza
 * Também atualiza o nome em todos os faturamentos cadastrados para ela
 */
export const editarPrefeitura = async (nomeAntigo: string, nomeNovo: string): Promise<string[]> => {
  const nomeAntigoTrim = nomeAntigo.trim();
  const nomeNovoTrim = nomeNovo.trim();
  if (!nomeNovoTrim || !nomeAntigoTrim) throw new Error('Nome inválido.');
  if (nomeAntigoTrim.toLowerCase() === nomeNovoTrim.toLowerCase()) return obterPrefeiturasCadastradas();

  const lista = obterPrefeiturasCadastradas();
  // Verifica duplicidade
  if (lista.some((p) => p.toLowerCase() === nomeNovoTrim.toLowerCase())) {
    throw new Error(`Já existe uma prefeitura com o nome "${nomeNovoTrim}".`);
  }

  const novaLista = lista.map((p) =>
    p.toLowerCase() === nomeAntigoTrim.toLowerCase() ? nomeNovoTrim : p
  );
  const listaAtualizada = salvarPrefeiturasCadastradas(novaLista);

  // Atualiza nome nos faturamentos existentes
  try {
    const faturamentos = await listarFaturamentosPrefeituras();
    const faturamentosAtualizados = faturamentos.map((f) =>
      f.prefeitura.toLowerCase() === nomeAntigoTrim.toLowerCase()
        ? { ...f, prefeitura: nomeNovoTrim, updatedAt: new Date().toISOString() }
        : f
    );
    const algumAtualizado = faturamentosAtualizados.some(
      (f, i) => f.prefeitura !== faturamentos[i].prefeitura
    );
    if (algumAtualizado) {
      await salvarTodosFaturamentosPrefeituras(faturamentosAtualizados);
    }
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Erro ao renomear prefeitura nos faturamentos:', err);
  }

  // Atualiza nome também no mapa de vínculos de unidades se existir
  try {
    const vinculos = obterVinculosPrefeiturasUnidades();
    const chaveAntiga = Object.keys(vinculos).find((k) => k.toLowerCase() === nomeAntigoTrim.toLowerCase());
    if (chaveAntiga) {
      const unidadeVinculada = vinculos[chaveAntiga];
      delete vinculos[chaveAntiga];
      vinculos[nomeNovoTrim] = unidadeVinculada;
      salvarVinculosPrefeiturasUnidades(vinculos);
    }
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Erro ao atualizar vínculo após renomear prefeitura:', err);
  }

  return listaAtualizada;
};

/**
 * Exclui uma prefeitura da lista cadastrada e sincroniza
 */
export const excluirPrefeitura = (nome: string): string[] => {
  const lista = obterPrefeiturasCadastradas();
  const nomeTrim = nome.trim().toLowerCase();
  const filtrada = lista.filter((p) => p.toLowerCase() !== nomeTrim);

  // Remove também dos vínculos
  try {
    const vinculos = obterVinculosPrefeiturasUnidades();
    const chave = Object.keys(vinculos).find((k) => k.toLowerCase() === nomeTrim);
    if (chave) {
      delete vinculos[chave];
      salvarVinculosPrefeiturasUnidades(vinculos);
    }
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Erro ao remover vínculo na exclusão da prefeitura:', err);
  }

  return salvarPrefeiturasCadastradas(filtrada);
};

/**
 * Obtém o mapa de vínculos de prefeituras para unidades { [nomePrefeitura]: nomeUnidade }
 */
export const obterVinculosPrefeiturasUnidades = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFEITURAS_VINCULOS);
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
 * Carrega o mapa de vínculos do Supabase e sincroniza no cache local
 */
export const obterVinculosPrefeiturasUnidadesRemoto = async (): Promise<Record<string, string>> => {
  const cacheLocal = obterVinculosPrefeiturasUnidades();
  try {
    const supabaseKey = obterSupabaseKeyVinculosPrefeituras();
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
            localStorage.setItem(STORAGE_KEY_PREFEITURAS_VINCULOS, JSON.stringify(remoto));
          } catch {}
          return remoto;
        }
      }
    }
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Erro ao carregar vínculos de prefeituras do Supabase:', err);
  }
  return cacheLocal;
};

/**
 * Salva o mapa de vínculos de prefeituras localmente e no Supabase
 */
export const salvarVinculosPrefeiturasUnidades = (vinculos: Record<string, string>): Record<string, string> => {
  const limpos: Record<string, string> = {};
  for (const [pref, unid] of Object.entries(vinculos)) {
    const p = (pref || '').trim();
    const u = (unid || '').trim();
    if (p && u) {
      limpos[p] = u;
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY_PREFEITURAS_VINCULOS, JSON.stringify(limpos));
  } catch {}

  // Sincroniza em nuvem no Supabase
  try {
    const supabaseKey = obterSupabaseKeyVinculosPrefeituras();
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
      console.warn('[FaturamentoPrefeituras] Erro ao sincronizar vínculos no Supabase:', err);
    });
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Erro ao disparar sincronização de vínculos no Supabase:', err);
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(PREFEITURAS_VINCULOS_UPDATED_EVENT, { detail: limpos }));
      window.dispatchEvent(new CustomEvent(FATURAMENTO_PREFEITURAS_UPDATED_EVENT));
    } catch {}
  }

  return limpos;
};

/**
 * Vincula ou desvincula uma prefeitura a uma unidade da rede
 */
export const vincularPrefeituraAUnidade = (
  prefeitura: string,
  unidadeNome: string | null | undefined
): Record<string, string> => {
  const vinculos = { ...obterVinculosPrefeiturasUnidades() };
  const pTrim = (prefeitura || '').trim();
  if (!pTrim) return vinculos;

  // Remove qualquer chave existente para essa prefeitura (busca case-insensitive)
  const chavesParaRemover = Object.keys(vinculos).filter(
    (k) => k.toLowerCase() === pTrim.toLowerCase()
  );
  for (const k of chavesParaRemover) {
    delete vinculos[k];
  }

  if (unidadeNome && unidadeNome.trim()) {
    vinculos[pTrim] = unidadeNome.trim();
  }

  return salvarVinculosPrefeiturasUnidades(vinculos);
};

/**
 * Obtém a unidade vinculada a uma prefeitura (ou null se não vinculada)
 */
export const obterUnidadeVinculadaPrefeitura = (
  prefeitura: string,
  vinculos = obterVinculosPrefeiturasUnidades()
): string | null => {
  if (!prefeitura) return null;
  const pTrim = prefeitura.trim().toLowerCase();
  for (const [pref, unid] of Object.entries(vinculos)) {
    if (pref.trim().toLowerCase() === pTrim && unid && unid.trim()) {
      return unid.trim();
    }
  }
  return null;
};

export interface ResumoPagamentosPrefeituraUnidadeMes {
  unidadeNome: string;
  ano: number;
  mes: number;
  totalPago: number;
  prefeiturasVinculadas: string[];
  prefeiturasDetalhadas: Array<{
    prefeitura: string;
    valorPago: number;
    dataPagamento: string;
    numeroNotaFiscal?: string;
  }>;
}

/**
 * Calcula a soma dos valores pagos no mês especificado para as prefeituras vinculadas a uma dada unidade
 */
export const calcularPagamentosPrefeiturasPorUnidadeMes = (
  unidadeNome: string,
  ano: number,
  mes: number,
  faturamentos: FaturamentoPrefeituraItem[],
  vinculos = obterVinculosPrefeiturasUnidades()
): ResumoPagamentosPrefeituraUnidadeMes => {
  const normAlvo = (unidadeNome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const prefeiturasVinculadas: string[] = [];
  if (vinculos && typeof vinculos === 'object') {
    Object.entries(vinculos).forEach(([pref, unid]) => {
      if (!unid) return;
      const n = unid
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
      if (n === normAlvo || n.includes(normAlvo) || normAlvo.includes(n)) {
        prefeiturasVinculadas.push(pref);
      }
    });
  }

  const prefeiturasDetalhadas: ResumoPagamentosPrefeituraUnidadeMes['prefeiturasDetalhadas'] = [];
  let totalPago = 0;

  faturamentos.forEach((item) => {
    const vPago = Number(item.valorPago) || 0;
    if (vPago <= 0) return;

    // Extrai data de pagamento (formato YYYY-MM-DD ou ISO)
    const dtPgto = String(item.dataPagamento || '').trim().split('T')[0];
    if (!dtPgto) return;
    const partes = dtPgto.split('-');
    if (partes.length < 2) return;
    const anoPgto = parseInt(partes[0], 10);
    const mesPgto = parseInt(partes[1], 10);

    if (anoPgto !== ano || mesPgto !== mes) return;

    // Verifica se a prefeitura desse item possui vínculo com a unidade alvo
    const unidVinculada = obterUnidadeVinculadaPrefeitura(item.prefeitura, vinculos);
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
      totalPago += vPago;
      prefeiturasDetalhadas.push({
        prefeitura: item.prefeitura,
        valorPago: vPago,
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
    prefeiturasVinculadas,
    prefeiturasDetalhadas,
  };
};

/**
 * Lista todos os faturamentos de prefeituras consultando o Supabase com fallback local
 */
export const listarFaturamentosPrefeituras = async (): Promise<FaturamentoPrefeituraItem[]> => {
  let cacheLocal: FaturamentoPrefeituraItem[] | null = null;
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
      headers: {
        Authorization: `Bearer ${publicAnonKey}`,
        apikey: publicAnonKey,
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
        const remoto: FaturamentoPrefeituraItem[] =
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
    console.warn('[FaturamentoPrefeituras] Falha ao consultar Supabase, utilizando cache local:', err);
  }

  // Se já temos cache local, retorna ele
  if (cacheLocal && cacheLocal.length > 0) {
    return cacheLocal;
  }

  // Sem dados no Supabase nem no cache local: tenant ainda não possui registros
  return [];
};

/**
 * Salva todos os faturamentos de prefeituras tanto localmente quanto no Supabase
 */
export const salvarTodosFaturamentosPrefeituras = async (items: FaturamentoPrefeituraItem[]) => {
  // 1. Salva localmente para resposta instantânea
  try {
    localStorage.setItem(STORAGE_KEY_FATURAMENTOS, JSON.stringify(items));
  } catch (err) {
    console.warn('[FaturamentoPrefeituras] Falha ao gravar localStorage:', err);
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
    console.warn('[FaturamentoPrefeituras] Erro ao salvar dados no Supabase:', err);
  }

  // 3. Notifica abas e eventos
  notificarAtualizacaoLocalEBroadcast();
};

/**
 * Cria um novo lançamento de faturamento e sincroniza no Supabase
 */
export const criarFaturamentoPrefeitura = async (
  item: Omit<FaturamentoPrefeituraItem, 'id' | 'createdAt' | 'updatedAt'>
): Promise<FaturamentoPrefeituraItem> => {
  const lista = await listarFaturamentosPrefeituras();
  const novo: FaturamentoPrefeituraItem = {
    ...item,
    id: `pref-fat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const atualizado = [novo, ...lista];
  await salvarTodosFaturamentosPrefeituras(atualizado);

  // Adiciona a prefeitura à lista cadastrada se for nova
  adicionarPrefeitura(item.prefeitura);

  return novo;
};

/**
 * Atualiza um lançamento existente respeitando o status informado pelo usuário
 */
export const atualizarFaturamentoPrefeitura = async (
  id: string,
  dados: Partial<FaturamentoPrefeituraItem>
): Promise<FaturamentoPrefeituraItem> => {
  const lista = await listarFaturamentosPrefeituras();
  const index = lista.findIndex((x) => x.id === id);
  if (index === -1) {
    throw new Error('Lançamento de faturamento não encontrado.');
  }

  const atualizadoItem: FaturamentoPrefeituraItem = {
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
  await salvarTodosFaturamentosPrefeituras(lista);
  if (atualizadoItem.prefeitura) {
    adicionarPrefeitura(atualizadoItem.prefeitura);
  }
  return atualizadoItem;
};

/**
 * Atualização rápida de status de um lançamento diretamente na tabela
 * com sincronização imediata no Supabase
 */
export const atualizarStatusFaturamentoPrefeitura = async (
  id: string,
  novoStatus: StatusPagamentoPrefeitura | string
): Promise<FaturamentoPrefeituraItem> => {
  const lista = await listarFaturamentosPrefeituras();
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

  const atualizado: FaturamentoPrefeituraItem = {
    ...itemAtual,
    status: statusFormatado,
    valorPago,
    valorPendente,
    dataPagamento,
    updatedAt: new Date().toISOString(),
  };

  lista[index] = atualizado;
  await salvarTodosFaturamentosPrefeituras(lista);
  return atualizado;
};

/**
 * Exclui um lançamento e sincroniza a remoção no Supabase
 */
export const excluirFaturamentoPrefeitura = async (id: string): Promise<boolean> => {
  const lista = await listarFaturamentosPrefeituras();
  const filtrada = lista.filter((x) => x.id !== id);
  await salvarTodosFaturamentosPrefeituras(filtrada);
  return true;
};
