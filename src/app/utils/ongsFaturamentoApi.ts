import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from './session';
import {
  obterEscoposMatrizFaturamento,
  obterEscoposAlvoPersistencia,
  isTestEnvSemMockFetch,
} from '../services/faturamentoUnidadesService';

export type StatusPagamentoOng = 'PAGO' | 'PENDENTE' | 'VENCIDO' | 'A_VENCER' | 'PARCIAL';

export interface FaturamentoOngItem {
  id: string;
  ong: string;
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
  status: StatusPagamentoOng | string;
  formaPagamento: string;
  fonteFinanceira: string;
  descricaoNota?: string;
  observacoes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const STORAGE_KEY_FATURAMENTOS_ONGS = 'labstock_faturamento_ongs_items';
export const STORAGE_KEY_ONGS = 'labstock_faturamento_ongs_lista';
export const STORAGE_KEY_ONGS_VINCULOS = 'labstock_faturamento_ongs_vinculos_unidades';
export const FATURAMENTO_ONGS_UPDATED_EVENT = 'faturamento_ongs_updated';
export const ONGS_VINCULOS_UPDATED_EVENT = 'ongs_vinculos_updated';
const BROADCAST_CHANNEL_NAME = 'faturamento_ongs_channel';

const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

/**
 * Retorna o slug/código da matriz atual para isolamento multi-tenant
 */
export const obterEscopoMatrizOngs = (escopoCustom?: string): string => {
  if (escopoCustom) return escopoCustom;
  const session = getSession();
  return String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();
};

export const obterSupabaseKeyItensOngs = (escopoCustom?: string): string => {
  const matriz = obterEscopoMatrizOngs(escopoCustom);
  return `tenant:${matriz}:financeiro:faturamento_ongs:itens`;
};

export const obterSupabaseKeyListaOngs = (escopoCustom?: string): string => {
  const matriz = obterEscopoMatrizOngs(escopoCustom);
  return `tenant:${matriz}:financeiro:faturamento_ongs:lista`;
};

export const obterSupabaseKeyVinculosOngs = (escopoCustom?: string): string => {
  const matriz = obterEscopoMatrizOngs(escopoCustom);
  return `tenant:${matriz}:financeiro:faturamento_ongs:vinculos`;
};

/**
 * Notifica outras abas e componentes da aplicação sobre atualizações
 */
const notificarAtualizacaoLocalEBroadcast = (dados?: any) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(FATURAMENTO_ONGS_UPDATED_EVENT, { detail: dados }));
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

const lerPrimeiroValorRemotoMultiescopo = async <T,>(
  montarChave: (escopo: string) => string
): Promise<T | null> => {
  if (isTestEnvSemMockFetch()) return null;
  const escopos = obterEscoposMatrizFaturamento();
  const resultados = await Promise.all(
    escopos.map(async (escopo, ordem) => {
      try {
        const supabaseKey = montarChave(escopo);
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
        if (Array.isArray(data) && data.length > 0 && data[0]?.value !== undefined && data[0]?.value !== null) {
          const parsed =
            typeof data[0].value === 'string' ? JSON.parse(data[0].value) : data[0].value;
          const ts =
            parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? Number(parsed._atualizadoEm || 0)
              : 0;
          return { parsed: parsed as T, ts, ordem };
        }
      } catch {
        // tenta próximos escopos
      }
      return null;
    })
  );

  const validos = resultados.filter((r): r is NonNullable<typeof r> => r !== null);
  if (validos.length === 0) return null;
  validos.sort((a, b) => {
    if (b.ts !== a.ts) return b.ts - a.ts;
    return a.ordem - b.ordem;
  });
  return validos[0].parsed;
};

const gravarValorRemotoMultiescopo = async (
  montarChave: (escopo: string) => string,
  valor: any
): Promise<void> => {
  if (isTestEnvSemMockFetch()) return;
  const escopos = obterEscoposAlvoPersistencia();
  await Promise.allSettled(
    escopos.map(async (escopo) => {
      try {
        const supabaseKey = montarChave(escopo);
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
            value: valor,
          }),
        });
      } catch (err) {
        console.warn(`[FaturamentoOngs] Erro ao sincronizar no Supabase (${escopo}):`, err);
      }
    })
  );
};

/**
 * Obtém a lista de ONGs cadastradas (cache síncrono com fallback)
 */
export const obterOngsCadastradas = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ONGS);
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
 * Carrega a lista de ONGs do Supabase e sincroniza no cache local
 */
export const obterOngsCadastradasRemoto = async (): Promise<string[]> => {
  const cacheLocal = obterOngsCadastradas();
  try {
    const remoto = await lerPrimeiroValorRemotoMultiescopo<string[] | { itens?: string[] }>(
      obterSupabaseKeyListaOngs
    );
    const listaRemota = Array.isArray(remoto)
      ? remoto
      : Array.isArray((remoto as any)?.itens)
        ? (remoto as any).itens
        : null;
    if (listaRemota) {
      try {
        localStorage.setItem(STORAGE_KEY_ONGS, JSON.stringify(listaRemota));
      } catch {}
      return listaRemota;
    }
  } catch (err) {
    console.warn('[FaturamentoOngs] Falha ao carregar lista de ONGs do Supabase:', err);
  }
  return cacheLocal;
};

/**
 * Salva a lista de ONGs cadastradas localmente e no Supabase
 */
export const salvarOngsCadastradas = (lista: string[]): string[] => {
  const limpa = Array.from(new Set(lista.map((p) => p.trim())))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  try {
    localStorage.setItem(STORAGE_KEY_ONGS, JSON.stringify(limpa));
  } catch {
    // ignora falha local
  }

  void gravarValorRemotoMultiescopo(obterSupabaseKeyListaOngs, {
    itens: limpa,
    _atualizadoEm: Date.now(),
  });

  notificarAtualizacaoLocalEBroadcast();
  return limpa;
};

/**
 * Adiciona uma ONG à lista
 */
export const adicionarOng = (nome: string): string[] => {
  const lista = obterOngsCadastradas();
  const nomeTrim = nome.trim();
  if (!nomeTrim) return lista;
  if (!lista.some((p) => p.toLowerCase() === nomeTrim.toLowerCase())) {
    const novaLista = [...lista, nomeTrim];
    return salvarOngsCadastradas(novaLista);
  }
  return lista;
};

/**
 * Edita o nome de uma ONG existente na lista e sincroniza.
 * Também atualiza o nome em todos os faturamentos cadastrados e vínculos para ela.
 */
export const editarOng = async (nomeAntigo: string, nomeNovo: string): Promise<string[]> => {
  const nomeAntigoTrim = nomeAntigo.trim();
  const nomeNovoTrim = nomeNovo.trim();
  if (!nomeNovoTrim || !nomeAntigoTrim) throw new Error('Nome inválido.');
  if (nomeAntigoTrim.toLowerCase() === nomeNovoTrim.toLowerCase()) return obterOngsCadastradas();

  const lista = obterOngsCadastradas();
  if (lista.some((p) => p.toLowerCase() === nomeNovoTrim.toLowerCase())) {
    throw new Error(`Já existe uma ONG com o nome "${nomeNovoTrim}".`);
  }

  const novaLista = lista.map((p) =>
    p.toLowerCase() === nomeAntigoTrim.toLowerCase() ? nomeNovoTrim : p
  );
  const listaAtualizada = salvarOngsCadastradas(novaLista);

  try {
    const faturamentos = await listarFaturamentosOngs();
    const faturamentosAtualizados = faturamentos.map((f) =>
      f.ong.toLowerCase() === nomeAntigoTrim.toLowerCase()
        ? { ...f, ong: nomeNovoTrim, updatedAt: new Date().toISOString() }
        : f
    );
    const algumAtualizado = faturamentosAtualizados.some(
      (f, i) => f.ong !== faturamentos[i].ong
    );
    if (algumAtualizado) {
      await salvarTodosFaturamentosOngs(faturamentosAtualizados);
    }
  } catch (err) {
    console.warn('[FaturamentoOngs] Erro ao renomear ONG nos faturamentos:', err);
  }

  try {
    const vinculos = obterVinculosOngsUnidades();
    const chaveAntiga = Object.keys(vinculos).find(
      (k) => k.toLowerCase() === nomeAntigoTrim.toLowerCase()
    );
    if (chaveAntiga) {
      const unidadeVinculada = vinculos[chaveAntiga];
      delete vinculos[chaveAntiga];
      vinculos[nomeNovoTrim] = unidadeVinculada;
      salvarVinculosOngsUnidades(vinculos);
    }
  } catch (err) {
    console.warn('[FaturamentoOngs] Erro ao atualizar vínculo após renomear ONG:', err);
  }

  return listaAtualizada;
};

/**
 * Exclui uma ONG da lista cadastrada e sincroniza
 */
export const excluirOng = (nome: string): string[] => {
  const lista = obterOngsCadastradas();
  const nomeTrim = nome.trim().toLowerCase();
  const filtrada = lista.filter((p) => p.toLowerCase() !== nomeTrim);

  try {
    const vinculos = obterVinculosOngsUnidades();
    const chave = Object.keys(vinculos).find((k) => k.toLowerCase() === nomeTrim);
    if (chave) {
      delete vinculos[chave];
      salvarVinculosOngsUnidades(vinculos);
    }
  } catch (err) {
    console.warn('[FaturamentoOngs] Erro ao remover vínculo na exclusão da ONG:', err);
  }

  return salvarOngsCadastradas(filtrada);
};

/**
 * Obtém o mapa de vínculos de ONGs para unidades { [nomeOng]: nomeUnidade }
 */
export const obterVinculosOngsUnidades = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ONGS_VINCULOS);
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
export const obterVinculosOngsUnidadesRemoto = async (): Promise<Record<string, string>> => {
  const cacheLocal = obterVinculosOngsUnidades();
  try {
    const remoto = await lerPrimeiroValorRemotoMultiescopo<Record<string, any>>(
      obterSupabaseKeyVinculosOngs
    );
    if (remoto && typeof remoto === 'object' && !Array.isArray(remoto)) {
      const limpo: Record<string, string> = {};
      for (const [k, v] of Object.entries(remoto)) {
        if (!k.startsWith('_') && typeof v === 'string' && v.trim()) {
          limpo[k] = v.trim();
        }
      }
      try {
        localStorage.setItem(STORAGE_KEY_ONGS_VINCULOS, JSON.stringify(limpo));
      } catch {}
      return limpo;
    }
  } catch (err) {
    console.warn('[FaturamentoOngs] Erro ao carregar vínculos de ONGs do Supabase:', err);
  }
  return cacheLocal;
};

/**
 * Salva o mapa de vínculos de ONGs localmente e no Supabase
 */
export const salvarVinculosOngsUnidades = (vinculos: Record<string, string>): Record<string, string> => {
  const limpos: Record<string, string> = {};
  for (const [ong, unid] of Object.entries(vinculos)) {
    const o = (ong || '').trim();
    const u = (unid || '').trim();
    if (o && u) {
      limpos[o] = u;
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY_ONGS_VINCULOS, JSON.stringify(limpos));
  } catch {}

  void gravarValorRemotoMultiescopo(obterSupabaseKeyVinculosOngs, {
    ...limpos,
    _atualizadoEm: Date.now(),
  });

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(ONGS_VINCULOS_UPDATED_EVENT, { detail: limpos }));
      window.dispatchEvent(new CustomEvent(FATURAMENTO_ONGS_UPDATED_EVENT));
    } catch {}
  }

  return limpos;
};

/**
 * Vincula ou desvincula uma ONG a uma unidade da rede
 */
export const vincularOngAUnidade = (
  ong: string,
  unidadeNome: string | null | undefined
): Record<string, string> => {
  const vinculos = { ...obterVinculosOngsUnidades() };
  const oTrim = (ong || '').trim();
  if (!oTrim) return vinculos;

  const chavesParaRemover = Object.keys(vinculos).filter(
    (k) => k.toLowerCase() === oTrim.toLowerCase()
  );
  for (const k of chavesParaRemover) {
    delete vinculos[k];
  }

  if (unidadeNome && unidadeNome.trim()) {
    vinculos[oTrim] = unidadeNome.trim();
  }

  return salvarVinculosOngsUnidades(vinculos);
};

/**
 * Obtém a unidade vinculada a uma ONG (ou null se não vinculada)
 */
export const obterUnidadeVinculadaOng = (
  ong: string,
  vinculos = obterVinculosOngsUnidades()
): string | null => {
  if (!ong) return null;
  const oTrim = ong.trim().toLowerCase();
  for (const [nomeOng, unid] of Object.entries(vinculos)) {
    if (nomeOng.trim().toLowerCase() === oTrim && unid && unid.trim()) {
      return unid.trim();
    }
  }
  return null;
};

export interface ResumoPagamentosOngUnidadeMes {
  unidadeNome: string;
  ano: number;
  mes: number;
  totalPago: number;
  ongsVinculadas: string[];
  ongsDetalhadas: Array<{
    ong: string;
    valorPago: number;
    dataPagamento: string;
    numeroNotaFiscal?: string;
  }>;
}

/**
 * Calcula a soma dos valores pagos no mês especificado para as ONGs vinculadas a uma dada unidade
 */
export const calcularPagamentosOngsPorUnidadeMes = (
  unidadeNome: string,
  ano: number,
  mes: number,
  faturamentos: FaturamentoOngItem[],
  vinculos = obterVinculosOngsUnidades()
): ResumoPagamentosOngUnidadeMes => {
  const normAlvo = (unidadeNome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const ongsVinculadas: string[] = [];
  if (vinculos && typeof vinculos === 'object') {
    Object.entries(vinculos).forEach(([ong, unid]) => {
      if (!unid) return;
      const n = unid
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
      if (n === normAlvo || n.includes(normAlvo) || normAlvo.includes(n)) {
        ongsVinculadas.push(ong);
      }
    });
  }

  const ongsDetalhadas: ResumoPagamentosOngUnidadeMes['ongsDetalhadas'] = [];
  let totalPago = 0;

  faturamentos.forEach((item) => {
    const vPago = Number(item.valorPago) || 0;
    if (vPago <= 0) return;

    const dtPgto = String(item.dataPagamento || '').trim().split('T')[0];
    if (!dtPgto) return;
    const partes = dtPgto.split('-');
    if (partes.length < 2) return;
    const anoPgto = parseInt(partes[0], 10);
    const mesPgto = parseInt(partes[1], 10);

    if (anoPgto !== ano || mesPgto !== mes) return;

    const unidVinculada = obterUnidadeVinculadaOng(item.ong, vinculos);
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
      ongsDetalhadas.push({
        ong: item.ong,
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
    ongsVinculadas,
    ongsDetalhadas,
  };
};

/**
 * Lista todos os faturamentos de ONGs consultando o Supabase (cloud-first) com fallback local
 */
export const listarFaturamentosOngs = async (): Promise<FaturamentoOngItem[]> => {
  let cacheLocal: FaturamentoOngItem[] | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FATURAMENTOS_ONGS);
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
    const remoto = await lerPrimeiroValorRemotoMultiescopo<
      FaturamentoOngItem[] | { itens?: FaturamentoOngItem[] }
    >(obterSupabaseKeyItensOngs);
    const itensRemotos = Array.isArray(remoto)
      ? remoto
      : Array.isArray((remoto as any)?.itens)
        ? (remoto as any).itens
        : null;
    if (itensRemotos) {
      try {
        localStorage.setItem(STORAGE_KEY_FATURAMENTOS_ONGS, JSON.stringify(itensRemotos));
      } catch {}
      return itensRemotos;
    }
  } catch (err) {
    console.warn('[FaturamentoOngs] Falha ao consultar Supabase, utilizando cache local:', err);
  }

  if (cacheLocal && cacheLocal.length > 0) {
    return cacheLocal;
  }

  return [];
};

/**
 * Salva todos os faturamentos de ONGs tanto localmente quanto no Supabase (multiescopo)
 */
export const salvarTodosFaturamentosOngs = async (items: FaturamentoOngItem[]) => {
  try {
    localStorage.setItem(STORAGE_KEY_FATURAMENTOS_ONGS, JSON.stringify(items));
  } catch (err) {
    console.warn('[FaturamentoOngs] Falha ao gravar localStorage:', err);
  }

  await gravarValorRemotoMultiescopo(obterSupabaseKeyItensOngs, {
    itens: items,
    _atualizadoEm: Date.now(),
  });

  notificarAtualizacaoLocalEBroadcast();
};

/**
 * Cria um novo lançamento de faturamento de ONG e sincroniza no Supabase
 */
export const criarFaturamentoOng = async (
  item: Omit<FaturamentoOngItem, 'id' | 'createdAt' | 'updatedAt'>
): Promise<FaturamentoOngItem> => {
  const lista = await listarFaturamentosOngs();
  const novo: FaturamentoOngItem = {
    ...item,
    id: `ong-fat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const atualizado = [novo, ...lista];
  await salvarTodosFaturamentosOngs(atualizado);

  adicionarOng(item.ong);

  return novo;
};

/**
 * Atualiza um lançamento existente respeitando o status informado pelo usuário
 */
export const atualizarFaturamentoOng = async (
  id: string,
  dados: Partial<FaturamentoOngItem>
): Promise<FaturamentoOngItem> => {
  const lista = await listarFaturamentosOngs();
  const index = lista.findIndex((x) => x.id === id);
  if (index === -1) {
    throw new Error('Lançamento de faturamento não encontrado.');
  }

  const atualizadoItem: FaturamentoOngItem = {
    ...lista[index],
    ...dados,
    updatedAt: new Date().toISOString(),
  };

  const valFat = Number(atualizadoItem.valorFaturamento) || 0;
  const acresc = Number(atualizadoItem.acrescimosOuParcelas) || 0;
  atualizadoItem.valorTotal = Math.round((valFat + acresc) * 100) / 100;

  const valPago = Number(atualizadoItem.valorPago) || 0;
  atualizadoItem.valorPendente = Math.max(
    0,
    Math.round((atualizadoItem.valorTotal - valPago) * 100) / 100
  );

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
  await salvarTodosFaturamentosOngs(lista);
  if (atualizadoItem.ong) {
    adicionarOng(atualizadoItem.ong);
  }
  return atualizadoItem;
};

/**
 * Atualização rápida de status de um lançamento diretamente na tabela com sincronização no Supabase
 */
export const atualizarStatusFaturamentoOng = async (
  id: string,
  novoStatus: StatusPagamentoOng | string
): Promise<FaturamentoOngItem> => {
  const lista = await listarFaturamentosOngs();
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

  const atualizado: FaturamentoOngItem = {
    ...itemAtual,
    status: statusFormatado,
    valorPago,
    valorPendente,
    dataPagamento,
    updatedAt: new Date().toISOString(),
  };

  lista[index] = atualizado;
  await salvarTodosFaturamentosOngs(lista);
  return atualizado;
};

/**
 * Exclui um lançamento e sincroniza a remoção no Supabase
 */
export const excluirFaturamentoOng = async (id: string): Promise<boolean> => {
  const lista = await listarFaturamentosOngs();
  const filtrada = lista.filter((x) => x.id !== id);
  await salvarTodosFaturamentosOngs(filtrada);
  return true;
};
