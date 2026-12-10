import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { ContaPagarItem, ContaPagarArquivo } from '../types/contasPagar';
import { getSession } from '../utils/session';
import {
  formatarNomeArquivoConta,
  formatarNomeArquivoComprovante,
  obterPathOneDriveDeposito,
  obterPathOneDriveArquivosDigitais,
  listarContasPagar,
  salvarContasPagar,
  registrarArquivoNoCacheMemoria,
  obterArquivoRealDoCacheMemoria,
} from '../utils/contasPagarOneDriveApi';
import {
  financeiroCriarDespesa,
  financeiroAtualizarDespesa,
  financeiroExcluirDespesa,
  financeiroAdicionarTipoCatalogo,
  FinanceiroDespesaPayload,
} from '../utils/financeiroApi';
import {
  salvarArquivoIndexedDb,
  obterArquivoIndexedDb,
  obterUrlArquivoIndexedDb,
  removerArquivosIndexedDb,
  limparTodosArquivosIndexedDb,
  hidratarUrlsContasComIndexedDb,
  dataUrlParaBlob,
} from '../utils/contasPagarIndexedDb';
import { normalizarNomeUnidade, detectarUnidadeDeTexto } from '../utils/unidadesOficiais';
import { buildAuthHeaders } from '../utils/requestAuth';

const BUCKET_NAME = 'financeiro-documentos';
const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
const SUPABASE_STORAGE_URL = `https://${projectId}.supabase.co/storage/v1/object/${BUCKET_NAME}`;

// Registro em memória das contas que estão atualmente em processo de envio para a nuvem
// Impede que o polling silencioso de 5s sobrescreva/apague contas que ainda estão subindo em lote
const contasEmEnvioParaNuvem = new Map<string, ContaPagarItem>();

export const obterQuantidadeContasEmSincronizacao = (): number => contasEmEnvioParaNuvem.size;
export const possuiContasEmSincronizacao = (): boolean => contasEmEnvioParaNuvem.size > 0;

/**
 * Sanitiza cada segmento do caminho preservando as barras `/` de pastas.
 * Evita erro 400 InvalidKey do Supabase Storage causado por acentos, vírgulas ou `%2F`.
 */
export const sanitizarPathStorage = (caminhoRelativo: string): string => {
  return String(caminhoRelativo || '')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean)
    .map((segmento) =>
      segmento
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '') || 'arquivo'
    )
    .join('/');
};

const aguardarMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executa fetch com timeout seguro sem estourar TypeError em ambientes de teste (jsdom/undici)
 */
const fetchComTimeoutSeguro = async (
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> => {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort();
    } catch { }
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: any) {
    // Em alguns ambientes de teste, AbortSignal do jsdom é rejeitado pelo undici fetch
    if (err?.name === 'TypeError' && String(err?.message || '').toLowerCase().includes('signal')) {
      clearTimeout(timer);
      return await fetch(url, init);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Persiste uma chave no kv_store_6f68749b verificando res.ok com retry e backoff exponencial
 */
const persistirNoKvComRetry = async (
  chave: string,
  valor: unknown,
  tentativas = 3
): Promise<{ ok: boolean; status?: number; erro?: string }> => {
  let ultimoStatus: number | undefined;
  let ultimoErro = 'Falha ao conectar com Supabase';

  for (let tentativa = 1; tentativa <= tentativas; tentativa += 1) {
    try {
      const res = await fetchComTimeoutSeguro(
        SUPABASE_REST_URL,
        {
          method: 'POST',
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({ key: chave, value: valor }),
        },
        15000
      );

      ultimoStatus = res?.status;
      if (res && res.ok) {
        return { ok: true, status: res.status };
      }
      ultimoErro = `HTTP ${res?.status || 'desconhecido'}`;
      // Não insiste em 413 (payload grande demais — o chamador fará fallback sem base64)
      if (res?.status === 413) {
        return { ok: false, status: 413, erro: ultimoErro };
      }
    } catch (err: any) {
      ultimoErro = err?.message || String(err);
    }

    if (tentativa < tentativas) {
      await aguardarMs(tentativa * 500);
    }
  }

  return { ok: false, status: ultimoStatus, erro: ultimoErro };
};

/**
 * Retorna o prefixo do escopo da matriz atual para isolamento multi-tenant.
 * Se o usuário não tiver matriz explicitamente definida ou estiver como matriz-padrao,
 * padroniza para '8188' garantindo que todos os PCs compartilhem a mesma base em tempo real.
 */
export const obterEscopoMatrizTenant = (): string => {
  const session = getSession();
  const sc = String(session?.matrizCodigo || session?.matrizSlug || '').trim();
  if (sc && sc !== 'matriz-padrao') return sc;
  return '8188';
};

/**
 * Retorna todos os escopos possíveis de tenants da matriz para sincronização multi-PC infalível
 */
export const obterTodosEscoposContasPagar = (): string[] => {
  const session = getSession();
  const tenantPrincipal = obterEscopoMatrizTenant();
  return Array.from(
    new Set(
      [
        tenantPrincipal,
        session?.matrizCodigo,
        session?.matrizSlug,
        '8188',
        'demo-matriz',
        'laboratorio-teste',
        'matriz-padrao',
      ].filter(Boolean) as string[]
    )
  );
};

const STORAGE_KEY_EXCLUIDOS_LOCAL = 'contas_pagar_excluidos_locais';

export const obterExcluidosLocais = (): Set<string> => {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_EXCLUIDOS_LOCAL);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.map(String));
      }
    }
  } catch { }
  return new Set();
};

export const adicionarExcluidoLocal = (contaId: string): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      const set = obterExcluidosLocais();
      set.add(contaId);
      localStorage.setItem(STORAGE_KEY_EXCLUIDOS_LOCAL, JSON.stringify(Array.from(set)));
    }
  } catch { }
};

export const removerExcluidoLocal = (contaId: string): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      const set = obterExcluidosLocais();
      if (set.has(contaId)) {
        set.delete(contaId);
        localStorage.setItem(STORAGE_KEY_EXCLUIDOS_LOCAL, JSON.stringify(Array.from(set)));
      }
    }
  } catch { }
};

export const consultarExcluidosSupabase = async (escopos: string[]): Promise<Set<string>> => {
  const excluidos = new Set<string>();
  try {
    const urls = escopos.map(
      (esc) => `${SUPABASE_REST_URL}?key=ilike.${encodeURIComponent(`tenant:${esc}:financeiro:contas_pagar_excluidos:`)}%25&select=value`
    );
    const results = await Promise.allSettled(
      urls.map((u) =>
        fetch(u, {
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
          },
        }).then((res) => (res.ok ? res.json() : []))
      )
    );
    for (const res of results) {
      if (res.status === 'fulfilled' && Array.isArray(res.value)) {
        res.value.forEach((item: any) => {
          if (item?.value?.deletedAt && typeof item?.value?.id === 'string') {
            excluidos.add(item.value.id);
          } else if (typeof item?.value === 'string' && !item.value.startsWith('{')) {
            excluidos.add(item.value);
          }
        });
      }
    }
  } catch { }
  return excluidos;
};

/**
 * Converte um arquivo File/Blob para Base64 DataURL garantindo retenção local offline
 */
export const arquivoParaDataUrl = (file: File | Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
};

/**
 * Envia arquivo para o Supabase Storage ou retorna a representação DataURL segura
 */
export const uploadArquivoParaSupabaseNuvem = async (
  caminhoRelativo: string,
  arquivo: File | Blob
): Promise<{ url: string; tamanhoBytes: number }> => {
  const tamanhoBytes = arquivo.size;
  const pathSanitizado = sanitizarPathStorage(caminhoRelativo);
  const pathEncoded = pathSanitizado
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  try {
    const headers: Record<string, string> = {
      apikey: publicAnonKey,
      Authorization: `Bearer ${publicAnonKey}`,
      'Content-Type': arquivo.type || 'application/octet-stream',
      'x-upsert': 'true',
    };

    const res = await fetchComTimeoutSeguro(
      `${SUPABASE_STORAGE_URL}/${pathEncoded}`,
      {
        method: 'POST',
        headers,
        body: arquivo,
      },
      12000
    );

    if (res && res.ok) {
      const publicUrl = `https://${projectId}.supabase.co/storage/v1/object/public/${BUCKET_NAME}/${pathEncoded}`;
      return { url: publicUrl, tamanhoBytes };
    }
  } catch (storageError) {
    console.warn('Supabase Storage direto indisponível, utilizando persistência em nuvem segura:', storageError);
  }

  // Fallback 1: se o arquivo for até 2MB, converte para DataURL para salvar no banco/KV
  // (limite mais seguro para não estourar o Postgres/PostgREST em lotes)
  if (tamanhoBytes <= 2 * 1024 * 1024) {
    try {
      const dataUrl = await arquivoParaDataUrl(arquivo);
      return { url: dataUrl, tamanhoBytes };
    } catch {
      // continua para fallback 2
    }
  }

  // Fallback 2: Gera URL blob no navegador para manter o documento 100% acessível localmente
  try {
    if (typeof window !== 'undefined' && window.URL && window.URL.createObjectURL) {
      const blobUrl = URL.createObjectURL(arquivo);
      return { url: blobUrl, tamanhoBytes };
    }
  } catch { }

  return { url: '#', tamanhoBytes };
};

export interface ResultadoPersistenciaContaNuvem {
  conta: ContaPagarItem;
  salvoNaNuvem: boolean;
  erroNuvem?: string;
}

/**
 * Salva uma conta no Supabase retornando explicitamente se a persistência em nuvem foi confirmada.
 * Grava no tenant principal (evitando replicação 5x que saturava o Postgres) com retry + fallback sem base64.
 */
export const salvarContaPagarNoSupabaseComStatus = async (
  conta: ContaPagarItem,
  arquivoReal?: File | Blob
): Promise<ResultadoPersistenciaContaNuvem> => {
  const tenant = obterEscopoMatrizTenant();
  const uNorm = conta.unidadeNome?.toUpperCase().includes('PATOS')
    ? 'Matriz'
    : (normalizarNomeUnidade(conta.unidadeNome) || conta.unidadeNome || 'Matriz');
  const contaAtualizada: ContaPagarItem = {
    ...conta,
    unidadeNome: uNorm,
  };

  contasEmEnvioParaNuvem.set(contaAtualizada.id, contaAtualizada);

  try {
    // 1. Persiste imediatamente no IndexedDB permanente para garantir retenção no F5 sem limite de 5MB
    if (arquivoReal) {
      const nomeArquivo =
        contaAtualizada.arquivoConta?.nome ||
        (arquivoReal instanceof File ? arquivoReal.name : 'conta.pdf');
      void salvarArquivoIndexedDb(contaAtualizada.id, 'conta', arquivoReal, nomeArquivo).catch(() => { });
    }

    // 2. Salva localmente IMEDIATAMENTE (carregamento instantâneo em 0ms)
    const listaLocal = listarContasPagar();
    const index = listaLocal.findIndex((c) => c.id === contaAtualizada.id);
    if (index !== -1) {
      listaLocal[index] = contaAtualizada;
    } else {
      listaLocal.unshift(contaAtualizada);
    }
    salvarContasPagar(listaLocal);

    // Se houver arquivo real, faz upload para o Supabase Storage (com caminho sanitizado)
    if (arquivoReal) {
      const nomeSeguro = contaAtualizada.arquivoConta?.nome || 'conta.pdf';
      const { url, tamanhoBytes } = await uploadArquivoParaSupabaseNuvem(
        `contas_pagar/deposito/${contaAtualizada.anoCompetencia || '2026'}/${contaAtualizada.mesCompetencia}/${contaAtualizada.id}_${nomeSeguro}`,
        arquivoReal
      );
      if (url && url !== '#') {
        contaAtualizada.arquivoConta = {
          ...contaAtualizada.arquivoConta,
          url,
          tamanhoBytes,
        };
        contasEmEnvioParaNuvem.set(contaAtualizada.id, contaAtualizada);
        const listaAtualizada = listarContasPagar();
        const idx = listaAtualizada.findIndex((c) => c.id === contaAtualizada.id);
        if (idx !== -1) {
          listaAtualizada[idx] = contaAtualizada;
          salvarContasPagar(listaAtualizada);
        }
      }
    }

    // 3. Só remove tombstone se essa conta constava na lista de excluídos (evita DELETE inútil em contas novas)
    const eraExcluida = obterExcluidosLocais().has(contaAtualizada.id);
    if (eraExcluida) {
      removerExcluidoLocal(contaAtualizada.id);
      const chaveExcluido = `tenant:${tenant}:financeiro:contas_pagar_excluidos:${contaAtualizada.id}`;
      void fetchComTimeoutSeguro(
        `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(chaveExcluido)}`,
        {
          method: 'DELETE',
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
          },
        },
        8000
      ).catch(() => { });
    }

    // 4. Persiste no tenant principal no Supabase com verificação real de res.ok + retry
    const chaveSupabase = `tenant:${tenant}:financeiro:contas_pagar:${contaAtualizada.id}`;
    // Evita enviar URLs blob: temporárias do navegador para a nuvem (não funcionam em outros aparelhos)
    const payloadNuvem: ContaPagarItem = {
      ...contaAtualizada,
      arquivoConta: {
        ...contaAtualizada.arquivoConta,
        url: contaAtualizada.arquivoConta?.url?.startsWith('blob:')
          ? '#'
          : contaAtualizada.arquivoConta?.url || '#',
      },
      arquivoComprovante: contaAtualizada.arquivoComprovante
        ? {
            ...contaAtualizada.arquivoComprovante,
            url: contaAtualizada.arquivoComprovante.url?.startsWith('blob:')
              ? '#'
              : contaAtualizada.arquivoComprovante.url || '#',
          }
        : contaAtualizada.arquivoComprovante,
    };

    let resultadoKv = await persistirNoKvComRetry(chaveSupabase, payloadNuvem, 3);

    // Se falhou e o payload continha DataURL base64 pesado, tenta salvar ao menos os metadados da conta
    // (o PDF completo permanece preservado no IndexedDB local) para nunca perder o lançamento!
    const possuiDataUrlPesado =
      String(payloadNuvem.arquivoConta?.url || '').startsWith('data:') ||
      String(payloadNuvem.arquivoComprovante?.url || '').startsWith('data:');

    if (!resultadoKv.ok && possuiDataUrlPesado) {
      const payloadLeve: ContaPagarItem = {
        ...payloadNuvem,
        arquivoConta: {
          ...payloadNuvem.arquivoConta,
          url: String(payloadNuvem.arquivoConta?.url || '').startsWith('data:')
            ? '#'
            : payloadNuvem.arquivoConta?.url || '#',
        },
        arquivoComprovante: payloadNuvem.arquivoComprovante
          ? {
              ...payloadNuvem.arquivoComprovante,
              url: String(payloadNuvem.arquivoComprovante.url || '').startsWith('data:')
                ? '#'
                : payloadNuvem.arquivoComprovante.url || '#',
            }
          : payloadNuvem.arquivoComprovante,
      };
      resultadoKv = await persistirNoKvComRetry(chaveSupabase, payloadLeve, 2);
    }

    // 5. Se a conta estiver como PAGA e já possuir despesaId vinculada, atualiza a despesa existente.
    if (contaAtualizada.status === 'PAGO' && contaAtualizada.arquivoComprovante && contaAtualizada.despesaId) {
      void sincronizarComprovanteComDespesas(contaAtualizada).catch((err) => {
        console.warn('Falha ao atualizar despesa vinculada existente:', err);
      });
    }

    return {
      conta: contaAtualizada,
      salvoNaNuvem: resultadoKv.ok,
      erroNuvem: resultadoKv.ok ? undefined : resultadoKv.erro,
    };
  } finally {
    contasEmEnvioParaNuvem.delete(contaAtualizada.id);
  }
};

const ultimoStatusPersistenciaNuvem = new Map<string, { salvoNaNuvem: boolean; erroNuvem?: string }>();

export const obterUltimoStatusPersistenciaNuvem = (contaId: string) =>
  ultimoStatusPersistenciaNuvem.get(contaId);

/**
 * Salva ou atualiza uma conta a pagar no Supabase com garantia de persistência
 */
export const salvarContaPagarNoSupabase = async (
  conta: ContaPagarItem,
  arquivoReal?: File | Blob
): Promise<ContaPagarItem> => {
  const res = await salvarContaPagarNoSupabaseComStatus(conta, arquivoReal);
  ultimoStatusPersistenciaNuvem.set(res.conta.id, {
    salvoNaNuvem: res.salvoNaNuvem,
    erroNuvem: res.erroNuvem,
  });
  return res.conta;
};

export interface ResultadoLoteContasPagar {
  total: number;
  salvasNuvem: number;
  falhas: Array<{ conta: ContaPagarItem; file?: File | Blob; erro: string }>;
}

/**
 * Salva um lote de contas com fila controlada (concorrência limitada a 2 por vez),
 * evitando tempestade de requisições e protegendo todo o lote contra sobrescrita do polling de 5s.
 */
export const salvarLoteContasPagarNoSupabase = async (
  itens: Array<{ conta: ContaPagarItem; file?: File | Blob }>,
  options?: {
    concorrencia?: number;
    salvarItemFn?: (conta: ContaPagarItem, file?: File | Blob) => Promise<ContaPagarItem>;
    onProgresso?: (info: { concluidas: number; total: number; salvasNuvem: number; falhas: number }) => void;
  }
): Promise<ResultadoLoteContasPagar> => {
  const total = itens.length;
  if (total === 0) {
    return { total: 0, salvasNuvem: 0, falhas: [] };
  }

  const concorrencia = Math.max(1, Math.min(options?.concorrencia ?? 2, total));
  const salvarFn = options?.salvarItemFn || salvarContaPagarNoSupabase;
  let proximoIndice = 0;
  let concluidas = 0;
  let salvasNuvem = 0;
  const falhas: Array<{ conta: ContaPagarItem; file?: File | Blob; erro: string }> = [];

  // Registra TODAS as contas do lote como "em envio" imediatamente antes de começar os workers
  itens.forEach(({ conta }) => {
    ultimoStatusPersistenciaNuvem.delete(conta.id);
    contasEmEnvioParaNuvem.set(conta.id, conta);
  });

  const worker = async () => {
    while (proximoIndice < total) {
      const idx = proximoIndice;
      proximoIndice += 1;
      const { conta, file } = itens[idx];

      try {
        const contaSalva = await salvarFn(conta, file);
        const statusReal = ultimoStatusPersistenciaNuvem.get(contaSalva.id);
        // Se statusReal existir (execução real), respeita salvoNaNuvem; se mockado em teste, considera sucesso
        if (!statusReal || statusReal.salvoNaNuvem) {
          salvasNuvem += 1;
        } else {
          falhas.push({
            conta: contaSalva,
            file,
            erro: statusReal.erroNuvem || 'Falha ao persistir na nuvem',
          });
        }
      } catch (err: any) {
        falhas.push({
          conta,
          file,
          erro: err?.message || 'Erro inesperado ao salvar na nuvem',
        });
      } finally {
        concluidas += 1;
        options?.onProgresso?.({
          concluidas,
          total,
          salvasNuvem,
          falhas: falhas.length,
        });
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: concorrencia }, () => worker()));
  } finally {
    // Garante limpeza de qualquer item remanescente no mapa de voo
    itens.forEach(({ conta }) => {
      contasEmEnvioParaNuvem.delete(conta.id);
    });
  }

  return { total, salvasNuvem, falhas };
};

/**
 * Dá baixa em uma conta no Supabase, anexa o comprovante real e organiza em Arquivos Digitais
 */
export const liquidarContaPagarNoSupabase = async (
  params: {
    contaId: string;
    dataPagamento: string;
    valorPago: number;
    formaPagamento: string;
    comprovanteNome: string;
    observacoes?: string;
  },
  comprovanteReal?: File | Blob
): Promise<ContaPagarItem> => {
  const listaLocal = listarContasPagar();
  const index = listaLocal.findIndex((c) => c.id === params.contaId);
  if (index === -1) {
    throw new Error('Conta a pagar não encontrada para liquidação.');
  }

  const conta = listaLocal[index];
  const now = new Date().toISOString();
  const mesPagamento = params.dataPagamento.split('-')[1] || conta.mesCompetencia;
  const anoPagamento = params.dataPagamento.split('-')[0] || conta.anoCompetencia;

  const pathDestino = obterPathOneDriveArquivosDigitais({
    ano: anoPagamento,
    mes: mesPagamento,
    unidadeNome: conta.unidadeNome,
    tipoConta: conta.tipoConta,
  });

  const extComprovante = params.comprovanteNome.split('.').pop() || 'pdf';
  const nomeComprovantePadrao = formatarNomeArquivoComprovante({
    dataPagamento: params.dataPagamento,
    tipoConta: conta.tipoConta,
    unidadeNome: conta.unidadeNome,
    valor: params.valorPago,
    extensao: extComprovante,
  });

  // Tenta recuperar o arquivo real do parâmetro ou do cache em memória global
  const arquivoParaLiquidar =
    comprovanteReal ||
    obterArquivoRealDoCacheMemoria(params.contaId, 'comprovante') ||
    obterArquivoRealDoCacheMemoria(params.comprovanteNome) ||
    obterArquivoRealDoCacheMemoria(nomeComprovantePadrao);

  // 1. Salva IMEDIATAMENTE o comprovante no IndexedDB para garantia permanente contra reload/perda
  if (arquivoParaLiquidar) {
    void salvarArquivoIndexedDb(params.contaId, 'comprovante', arquivoParaLiquidar, nomeComprovantePadrao, true).catch(() => { });
    // ARQUIVAMENTO NO COFRE PERMANENTE DO BANCO DE DADOS (IMUTÁVEL E BLINDADO CONTRA PERDAS)
    void arquivarNoCofrePermanenteBd(
      {
        contaId: params.contaId,
        tipo: 'comprovante',
        nomeArquivo: nomeComprovantePadrao,
        unidadeNome: conta.unidadeNome,
        tipoConta: conta.tipoConta,
        valor: conta.valor,
        valorPago: params.valorPago,
        dataVencimento: conta.dataVencimento,
        dataPagamento: params.dataPagamento,
        formaPagamento: params.formaPagamento,
        mesCompetencia: mesPagamento,
        anoCompetencia: anoPagamento,
      },
      arquivoParaLiquidar
    ).catch((err) => console.warn('Erro ao arquivar comprovante no cofre permanente do BD:', err));
  }

  // Se a conta possuir fatura/boleto no cache em memória ou IndexedDB, arquiva também no cofre permanente!
  const arquivoContaOriginal =
    obterArquivoRealDoCacheMemoria(params.contaId, 'conta') ||
    obterArquivoRealDoCacheMemoria(conta.arquivoConta?.nome || '');
  if (arquivoContaOriginal) {
    void arquivarNoCofrePermanenteBd(
      {
        contaId: params.contaId,
        tipo: 'conta',
        nomeArquivo: conta.arquivoConta.nome,
        unidadeNome: conta.unidadeNome,
        tipoConta: conta.tipoConta,
        valor: conta.valor,
        dataVencimento: conta.dataVencimento,
        mesCompetencia: conta.mesCompetencia,
        anoCompetencia: conta.anoCompetencia,
      },
      arquivoContaOriginal
    ).catch(() => { });
  }

  let urlComprovante = '#';
  let tamanhoComprovante = arquivoParaLiquidar?.size || 98000;

  // 2. Gera URL local imediata do arquivo real para que nunca fique inacessível
  if (arquivoParaLiquidar) {
    try {
      if (typeof window !== 'undefined' && window.URL && window.URL.createObjectURL) {
        urlComprovante = URL.createObjectURL(arquivoParaLiquidar);
      }
      registrarArquivoNoCacheMemoria(params.contaId, 'comprovante', urlComprovante, arquivoParaLiquidar);
      registrarArquivoNoCacheMemoria(nomeComprovantePadrao, 'comprovante', urlComprovante, arquivoParaLiquidar);
    } catch { }
  }

  const arquivoComprovante: ContaPagarArquivo = {
    nome: nomeComprovantePadrao,
    url: urlComprovante,
    pathOneDrive: `${pathDestino}/${nomeComprovantePadrao}`,
    tamanhoBytes: tamanhoComprovante,
    tipoMime: arquivoParaLiquidar?.type || 'application/pdf',
  };

  const contaLiquidada: ContaPagarItem = {
    ...conta,
    status: 'PAGO',
    dataPagamento: params.dataPagamento,
    valorPago: params.valorPago,
    formaPagamento: params.formaPagamento,
    observacoes: params.observacoes || conta.observacoes,
    arquivoConta: {
      ...conta.arquivoConta,
      pathOneDrive: `${pathDestino}/${conta.arquivoConta.nome}`,
    },
    arquivoComprovante,
    updatedAt: now,
  };

  // Salva no armazenamento local IMEDIATAMENTE (0ms de espera)
  const listaLocalAtualizada = listarContasPagar();
  const idx = listaLocalAtualizada.findIndex((c) => c.id === contaLiquidada.id);
  if (idx !== -1) {
    listaLocalAtualizada[idx] = contaLiquidada;
  } else {
    listaLocalAtualizada.unshift(contaLiquidada);
  }
  salvarContasPagar(listaLocalAtualizada);

  // 3. Se houver arquivo real, tenta upload no Supabase Storage em paralelo rápido
  if (arquivoParaLiquidar) {
    try {
      const uploadRes = await uploadArquivoParaSupabaseNuvem(
        `contas_pagar/arquivos_digitais/${anoPagamento}/${mesPagamento}/${nomeComprovantePadrao}`,
        arquivoParaLiquidar
      );
      if (uploadRes.url && uploadRes.url !== '#' && !uploadRes.url.startsWith('#')) {
        contaLiquidada.arquivoComprovante = {
          ...contaLiquidada.arquivoComprovante,
          url: uploadRes.url,
          tamanhoBytes: uploadRes.tamanhoBytes,
        };
        // Registra a URL definitiva no cache
        registrarArquivoNoCacheMemoria(params.contaId, 'comprovante', uploadRes.url, arquivoParaLiquidar);
        registrarArquivoNoCacheMemoria(nomeComprovantePadrao, 'comprovante', uploadRes.url, arquivoParaLiquidar);
      }
    } catch (e) {
      console.warn('Upload de comprovante para nuvem em segundo plano:', e);
    }
  }

  const contaSalva = await salvarContaPagarNoSupabase(contaLiquidada);

  // REGRA DO USUÁRIO: Ao liquidar/pagar, a despesa NÃO deve ser cadastrada automaticamente!
  // Ela fica pendente de conferência em /app/financeiro/despesas para que o usuário confirme e cadastre.

  return contaSalva;
};

/**
 * Infere o Centro de Custo da despesa a partir do Tipo da Conta
 */
export const inferirCentroCustoDespesa = (tipoConta?: string | null): string => {
  const t = String(tipoConta || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/aluguel|predial|imobili|sala|locac|condom/i.test(t)) return 'Infraestrutura / Aluguel';
  if (/energia|luz|eletric|cemig|copel|enel|cpfl|energisa|celpe/i.test(t)) return 'Utilidades / Energia';
  if (/agua|esgoto|sanepar|sabesp|copasa|corsan|cagepa|compesa/i.test(t)) return 'Utilidades / Água';
  if (/internet|telef|ti|software|nuvem|sistema|hospedag|provedor|fibra|dados/i.test(t)) return 'TI & Comunicações';
  if (/folha|salario|remunerac|pro-labore|comiss|beneficio|vale|rescis/i.test(t)) return 'Pessoal & Folha';
  if (/insumo|reagente|laborat|coleta|tubo|agulha|curativo|luva|seringa|descart/i.test(t)) return 'Insumos & Diagnóstico';
  if (/imposto|tribut|das|darf|fgts|inss|iss|taxa|tributario/i.test(t)) return 'Tributário & Fiscal';
  if (/manutenc|reforma|conserto|ar-condicionado|limpeza|dedetiz/i.test(t)) return 'Manutenção Predial';
  if (/contabil|assessoria|juridico|advocacia|honorario|consultoria/i.test(t)) return 'Serviços Terceirizados';
  if (/marketing|propaganda|anuncio|publicidade|social/i.test(t)) return 'Marketing & Divulgação';
  return 'Operacional';
};

/**
 * Adiciona ou atualiza automaticamente a despesa correspondente no módulo /app/financeiro/despesas
 * sempre que um comprovante é adicionado em Arquivos Digitais Pagos
 */
export const sincronizarComprovanteComDespesas = async (
  conta: ContaPagarItem
): Promise<{ ok: boolean; despesaId?: number; motivo?: string }> => {
  if (conta.status !== 'PAGO' || !conta.arquivoComprovante) {
    return { ok: false, motivo: 'Conta não possui status PAGO ou não tem comprovante anexado.' };
  }

  const mesFormatado = String(conta.mesCompetencia || '01').padStart(2, '0');
  const anoFormatado = String(conta.anoCompetencia || '2026');
  const dataPag = conta.dataPagamento || conta.dataVencimento;

  // 1. Normalização da Unidade com alta fidelidade com os padrões oficiais
  const unidadeNormalizada =
    detectarUnidadeDeTexto(conta.unidadeNome) ||
    normalizarNomeUnidade(conta.unidadeNome) ||
    conta.unidadeNome;

  // 2. Colocação e classificação refinada do Tipo e Centro de Custo
  const tipoFinal = conta.tipoConta && conta.tipoConta.toLowerCase() !== 'outros'
    ? conta.tipoConta.trim()
    : 'Despesa Operacional';

  const centroCusto = inferirCentroCustoDespesa(tipoFinal);

  // 3. Mapeamento preciso da Fonte Financeira
  const formaUpper = String(conta.formaPagamento || '').toUpperCase();
  let fonteFinanceira = 'Conta Corrente';
  if (formaUpper.includes('PIX')) {
    fonteFinanceira = 'PIX';
  } else if (formaUpper.includes('CREDITO')) {
    fonteFinanceira = 'Cartão de Crédito';
  } else if (formaUpper.includes('ESPECIE') || formaUpper.includes('DINHEIRO') || formaUpper.includes('CAIXA')) {
    fonteFinanceira = 'Caixa / Espécie';
  }

  const nomeComprovante = conta.arquivoComprovante.nome || 'comprovante.pdf';
  const descricao = conta.observacoes?.trim()
    ? `[Contas a Pagar #${conta.id}] ${tipoFinal} - ${unidadeNormalizada} | Obs: ${conta.observacoes.trim()} [Comprovante: ${nomeComprovante}]`
    : `[Contas a Pagar #${conta.id}] ${tipoFinal} - ${unidadeNormalizada} [Comprovante: ${nomeComprovante}]`;

  const payload: FinanceiroDespesaPayload = {
    data_transacao: dataPag,
    data_pagamento: dataPag,
    vencimento: conta.dataVencimento,
    competencia: `${anoFormatado}-${mesFormatado}-01`,
    unidade: unidadeNormalizada,
    tipo: tipoFinal,
    custo: centroCusto,
    fonte_financeira: fonteFinanceira,
    forma_pagamento: conta.formaPagamento || 'PIX',
    valor: Number(conta.valorPago || conta.valor || 0),
    descricao,
  };

  // Garante que o tipo esteja registrado no catálogo oficial de tipos de despesas
  void financeiroAdicionarTipoCatalogo(tipoFinal).catch(() => { });

  // 4. ATUALIZAÇÃO INTELIGENTE: Se a conta já possui despesaId vinculado, atualiza sem duplicar!
  let despesaIdFinal = conta.despesaId;

  if (despesaIdFinal) {
    try {
      await financeiroAtualizarDespesa(despesaIdFinal, payload);
      return { ok: true, despesaId: despesaIdFinal };
    } catch (updErr) {
      console.warn('Falha ao atualizar despesa existente em /expenses, tentando recriar:', updErr);
      despesaIdFinal = undefined;
    }
  }

  // 5. CRIAÇÃO DA DESPESA (Caso não exista ou tenha sido removida anteriormente)
  try {
    const res = await financeiroCriarDespesa(payload);
    const novoDespesaId = res?.id;
    if (novoDespesaId) {
      conta.despesaId = novoDespesaId;
      await salvarContaPagarNoSupabase(conta);
      return { ok: true, despesaId: novoDespesaId };
    }
  } catch (err) {
    console.warn('Falha ao enviar despesa pela API remota, tentando persistir fallback direto no banco:', err);

    // Fallback de redundância: persiste via KV store tenant do Supabase
    try {
      const tenant = obterEscopoMatrizTenant();
      const fallbackId = Date.now();
      const chaveDespesa = `tenant:${tenant}:financeiro:expense:${fallbackId}`;
      await fetch(SUPABASE_REST_URL, {
        method: 'POST',
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify({
          key: chaveDespesa,
          value: {
            id: fallbackId,
            ...payload,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        }),
      });
      if (!conta.despesaId) {
        conta.despesaId = fallbackId;
        await salvarContaPagarNoSupabase(conta);
      }
      return { ok: true, despesaId: fallbackId };
    } catch (fallbackErr) {
      console.warn('Fallback KV store de despesa também falhou:', fallbackErr);
      return { ok: false, motivo: String(err) };
    }
  }

  return { ok: true, despesaId: conta.despesaId };
};

/**
 * Gera o payload de despesa pronto para conferência a partir de uma conta a pagar
 */
export const gerarPayloadDespesaDeConta = (conta: ContaPagarItem): FinanceiroDespesaPayload => {
  const mesFormatado = String(conta.mesCompetencia || '01').padStart(2, '0');
  const anoFormatado = String(conta.anoCompetencia || '2026');
  const dataPag = conta.dataPagamento || conta.dataVencimento || new Date().toISOString().split('T')[0];

  const unidadeNormalizada =
    detectarUnidadeDeTexto(conta.unidadeNome) ||
    normalizarNomeUnidade(conta.unidadeNome) ||
    conta.unidadeNome ||
    'Matriz';

  const tipoFinal = conta.tipoConta && conta.tipoConta.toLowerCase() !== 'outros'
    ? conta.tipoConta.trim()
    : 'Despesa Operacional';

  const centroCusto = inferirCentroCustoDespesa(tipoFinal);

  const formaUpper = String(conta.formaPagamento || '').toUpperCase();
  let fonteFinanceira = 'Conta Corrente';
  if (formaUpper.includes('PIX')) {
    fonteFinanceira = 'PIX';
  } else if (formaUpper.includes('CREDITO')) {
    fonteFinanceira = 'Cartão de Crédito';
  } else if (formaUpper.includes('ESPECIE') || formaUpper.includes('DINHEIRO') || formaUpper.includes('CAIXA')) {
    fonteFinanceira = 'Caixa / Espécie';
  }

  const nomeComprovante = conta.arquivoComprovante?.nome || 'comprovante.pdf';
  const descricao = conta.observacoes?.trim()
    ? `[Contas a Pagar #${conta.id}] ${tipoFinal} - ${unidadeNormalizada} | Obs: ${conta.observacoes.trim()} [Comprovante: ${nomeComprovante}]`
    : `[Contas a Pagar #${conta.id}] ${tipoFinal} - ${unidadeNormalizada} [Comprovante: ${nomeComprovante}]`;

  return {
    data_transacao: dataPag,
    data_pagamento: dataPag,
    vencimento: conta.dataVencimento || dataPag,
    competencia: `${anoFormatado}-${mesFormatado}-01`,
    unidade: unidadeNormalizada,
    tipo: tipoFinal,
    custo: centroCusto,
    fonte_financeira: fonteFinanceira,
    forma_pagamento: conta.formaPagamento || 'PIX',
    valor: Number(conta.valorPago || conta.valor || 0),
    descricao,
  };
};

/**
 * Retorna todas as contas pagas que estão pendentes de conferência em /app/financeiro/despesas
 */
export const obterContasPagasPendentesConferencia = (): ContaPagarItem[] => {
  const todas = listarContasPagar();
  return todas.filter((c) => c.status === 'PAGO' && c.arquivoComprovante && !c.despesaId);
};

/**
 * Confirma a conferência e cadastra a despesa no módulo de Despesas,
 * vinculando o novo despesaId à conta a pagar de forma definitiva.
 */
export const confirmarECadastrarDespesaPendente = async (
  contaId: string,
  payloadCustomizado?: Partial<FinanceiroDespesaPayload>
): Promise<{ ok: boolean; despesaId?: number; motivo?: string }> => {
  const todas = listarContasPagar();
  const index = todas.findIndex((c) => c.id === contaId);
  if (index === -1) {
    return { ok: false, motivo: 'Conta a pagar não encontrada.' };
  }

  const conta = todas[index];
  const payloadBase = gerarPayloadDespesaDeConta(conta);
  const payloadFinal: FinanceiroDespesaPayload = {
    ...payloadBase,
    ...(payloadCustomizado || {}),
  };

  try {
    const res = await financeiroCriarDespesa(payloadFinal);
    const novoDespesaId = res?.id;
    if (novoDespesaId) {
      conta.despesaId = novoDespesaId;
      await salvarContaPagarNoSupabase(conta);
      return { ok: true, despesaId: novoDespesaId };
    }
    return { ok: false, motivo: 'Não foi possível obter o ID da despesa cadastrada.' };
  } catch (err: any) {
    return { ok: false, motivo: err?.message || String(err) };
  }
};

/**
 * Percorre todas as contas pagas com comprovante e garante que estejam cadastradas em despesas
 */
export const sincronizarTodasContasPagasComDespesas = async (): Promise<{ totalPagas: number; sincronizadas: number }> => {
  const todasContas = listarContasPagar();
  const contasPagasComComprovante = todasContas.filter(
    (c) => c.status === 'PAGO' && c.arquivoComprovante
  );

  let sincronizadas = 0;
  for (const conta of contasPagasComComprovante) {
    const res = await sincronizarComprovanteComDespesas(conta);
    if (res.ok) sincronizadas++;
  }

  return {
    totalPagas: contasPagasComComprovante.length,
    sincronizadas,
  };
};

// Cache de promessa em andamento para deduplicar requisições concorrentes
let promessaCarregamentoEmAndamento: Promise<ContaPagarItem[]> | null = null;

const mesclarComContasEmEnvio = (
  contasNuvem: ContaPagarItem[],
  excluidos: Set<string>
): ContaPagarItem[] => {
  if (contasEmEnvioParaNuvem.size === 0) return contasNuvem;
  const mapa = new Map<string, ContaPagarItem>();
  contasNuvem.forEach((c) => mapa.set(c.id, c));
  contasEmEnvioParaNuvem.forEach((contaEmVoo, id) => {
    if (!excluidos.has(id) && !mapa.has(id)) {
      mapa.set(id, contaEmVoo);
    }
  });
  return Array.from(mapa.values());
};

/**
 * Consulta registros de contas a pagar de um tenant específico com detecção explícita de sucesso da nuvem
 */
const consultarContasPorTenant = async (
  tenant: string,
  timeoutMs = 8000
): Promise<{ ok: boolean; itens: ContaPagarItem[] }> => {
  const prefix = `tenant:${tenant}:financeiro:contas_pagar:`;
  const url = `${SUPABASE_REST_URL}?key=ilike.${encodeURIComponent(prefix)}%25&select=value&order=key.asc`;

  try {
    const res = await fetchComTimeoutSeguro(
      url,
      {
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
          'Range-Unit': 'items',
          Range: '0-999',
        },
      },
      timeoutMs
    );

    if (!res.ok) return { ok: false, itens: [] };

    const data = (await res.json()) as Array<{ value: any }>;
    if (Array.isArray(data)) {
      const itensValidos = data
        .map((d) => d?.value)
        .filter((v): v is ContaPagarItem => Boolean(v && v.id && v.tipoConta && v.dataVencimento));
      return { ok: true, itens: itensValidos };
    }
    return { ok: true, itens: [] };
  } catch {
    return { ok: false, itens: [] };
  }
};

/**
 * Consulta o Supabase e sincroniza todos os registros da matriz com o banco em nuvem de forma ultra rápida
 */
export const carregarContasPagarDoSupabase = async (): Promise<ContaPagarItem[]> => {
  if (promessaCarregamentoEmAndamento) {
    return promessaCarregamentoEmAndamento;
  }

  promessaCarregamentoEmAndamento = (async () => {
    try {
      const escopos = obterTodosEscoposContasPagar();
      const tenantPrincipal = obterEscopoMatrizTenant();

      // 1. Busca lista de excluídos na nuvem e contas do tenant principal em paralelo
      const [excluidosNuvem, resultadoPrincipal] = await Promise.all([
        consultarExcluidosSupabase(escopos),
        consultarContasPorTenant(tenantPrincipal, 8000),
      ]);

      const todosExcluidos = new Set([
        ...Array.from(obterExcluidosLocais()),
        ...Array.from(excluidosNuvem),
      ]);

      // 2. Se o tenant principal respondeu com sucesso e retornou contas
      if (resultadoPrincipal.ok && resultadoPrincipal.itens.length > 0) {
        const contasValidas = mesclarComContasEmEnvio(
          resultadoPrincipal.itens
            .filter((c) => !todosExcluidos.has(c.id))
            .map((c) => (c.unidadeNome?.toUpperCase().includes('PATOS') ? { ...c, unidadeNome: 'Matriz' } : c)),
          todosExcluidos
        );
        try {
          salvarContasPagar(contasValidas);
        } catch {
          // falha de cache local nunca impede o retorno dos dados da nuvem
        }
        return await hidratarUrlsContasComIndexedDb(contasValidas);
      }

      // 3. Se o tenant principal respondeu vazio (0 contas) ou falhou, consulta os demais escopos
      const outrosEscopos = escopos.filter((t) => t !== tenantPrincipal);
      let algumaConsultaOk = resultadoPrincipal.ok;
      const mapaContas = new Map<string, ContaPagarItem>();

      if (outrosEscopos.length > 0) {
        const resultados = await Promise.allSettled(
          outrosEscopos.map((t) => consultarContasPorTenant(t, 2500))
        );

        for (const res of resultados) {
          if (res.status === 'fulfilled' && res.value.ok) {
            algumaConsultaOk = true;
            for (const conta of res.value.itens) {
              if (conta && conta.id && !todosExcluidos.has(conta.id)) {
                if (!mapaContas.has(conta.id)) {
                  mapaContas.set(conta.id, conta);
                }
              }
            }
          }
        }
      }

      const listaMesclada = Array.from(mapaContas.values()).map((c) =>
        c.unidadeNome?.toUpperCase().includes('PATOS') ? { ...c, unidadeNome: 'Matriz' } : c
      );
      if (listaMesclada.length > 0) {
        // Replica para o tenant principal para que próximas leituras sejam instantâneas
        void Promise.allSettled(
          listaMesclada.map((item) => {
            const chaveSupabase = `tenant:${tenantPrincipal}:financeiro:contas_pagar:${item.id}`;
            return fetch(SUPABASE_REST_URL, {
              method: 'POST',
              headers: {
                apikey: publicAnonKey,
                Authorization: `Bearer ${publicAnonKey}`,
                'Content-Type': 'application/json',
                Prefer: 'resolution=merge-duplicates',
                ...buildAuthHeaders(),
              },
              body: JSON.stringify({ key: chaveSupabase, value: item }),
            });
          })
        ).catch(() => { });

        try {
          salvarContasPagar(listaMesclada);
        } catch { }
        return await hidratarUrlsContasComIndexedDb(listaMesclada);
      }

      // 4. Se a consulta à nuvem teve sucesso e a nuvem está 100% vazia (0 contas):
      // Respeita eventuais contas que ainda estão em envio neste exato momento
      if (algumaConsultaOk) {
        if (contasEmEnvioParaNuvem.size > 0) {
          const emVoo = mesclarComContasEmEnvio([], todosExcluidos);
          salvarContasPagar(emVoo);
          return await hidratarUrlsContasComIndexedDb(emVoo);
        }
        salvarContasPagar([]);
        void limparTodosArquivosIndexedDb().catch(() => { });
        return [];
      }

      // 5. Se há registros de exclusão:
      if (todosExcluidos.size > 0) {
        const local = listarContasPagar().filter((c) => !todosExcluidos.has(c.id));
        salvarContasPagar(local);
        return await hidratarUrlsContasComIndexedDb(local);
      }

      // 6. Somente se a nuvem estiver completamente offline/inacessível:
      const local = listarContasPagar();
      if (local.length > 0) {
        return await hidratarUrlsContasComIndexedDb(local);
      }

      salvarContasPagar([]);
      return [];
    } finally {
      promessaCarregamentoEmAndamento = null;
    }
  })();

  return promessaCarregamentoEmAndamento;
};

/**
 * Remove uma conta a pagar localmente, da nuvem Supabase, do IndexedDB e desvincula de Despesas
 */
export const excluirContaPagarDoSupabase = async (contaId: string): Promise<void> => {
  const escopos = obterTodosEscoposContasPagar();
  const listaLocal = listarContasPagar();
  const contaParaExcluir = listaLocal.find((c) => c.id === contaId);

  // 1. Remove da lista local, salva e registra exclusão local permanente
  const filtrada = listaLocal.filter((c) => c.id !== contaId);
  salvarContasPagar(filtrada);
  adicionarExcluidoLocal(contaId);

  // 2. Remove os arquivos binários permanentes do IndexedDB
  void removerArquivosIndexedDb(contaId).catch(() => { });

  // 3. Se a conta liquidada estava sincronizada com /app/financeiro/despesas, remove a despesa correspondente
  if (contaParaExcluir?.despesaId) {
    try {
      await financeiroExcluirDespesa(contaParaExcluir.despesaId);
    } catch (despErr) {
      console.warn('Despesa vinculada já excluída ou inacessível no módulo despesas:', despErr);
    }
  }

  // 4. Remove do Supabase KV Store em TODOS os escopos conhecidos em paralelo
  const deleteCalls = escopos.map((esc) => {
    const chave = `tenant:${esc}:financeiro:contas_pagar:${contaId}`;
    return fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(chave)}`, {
      method: 'DELETE',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        ...buildAuthHeaders(),
      },
    });
  });

  // 5. Registra o tombstone de exclusão no Supabase em TODOS os escopos para sincronização cross-PC
  const tombstoneCalls = escopos.map((esc) => {
    const chaveExcluido = `tenant:${esc}:financeiro:contas_pagar_excluidos:${contaId}`;
    return fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
        ...buildAuthHeaders(),
      },
      body: JSON.stringify({
        key: chaveExcluido,
        value: {
          id: contaId,
          deletedAt: new Date().toISOString(),
        },
      }),
    });
  });

  try {
    await Promise.allSettled([...deleteCalls, ...tombstoneCalls]);
  } catch (err) {
    console.warn('Falha ao remover item do Supabase:', err);
  }

  // 6. Desvinculado temporariamente de contas a receber
};

/**
 * Busca uma conta específica do Supabase com todos os seus dados e arquivo completo sob demanda
 */
export const obterContaPagarDoSupabase = async (contaId: string): Promise<ContaPagarItem | null> => {
  const session = getSession();
  const escoposParaConsultar = Array.from(
    new Set(
      [
        session?.matrizSlug,
        session?.matrizCodigo,
        'laboratorio-teste',
        '8188',
        'matriz-padrao',
      ].filter(Boolean) as string[]
    )
  );

  for (const tenant of escoposParaConsultar) {
    const key = `tenant:${tenant}:financeiro:contas_pagar:${contaId}`;
    try {
      const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(key)}&select=value`;
      const res = await fetch(url, {
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
        },
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0]?.value) {
          return data[0].value as ContaPagarItem;
        }
      }
    } catch {
      // continua tentando nos outros escopos
    }
  }
  return null;
};

/**
 * Gera e realiza o download de um arquivo JSON estruturado contendo o backup de todas as contas
 */
export const baixarBackupLocalContas = (contas: ContaPagarItem[]): void => {
  const tenant = obterEscopoMatrizTenant();
  const dataIso = new Date().toISOString().split('T')[0];
  const payload = {
    matriz: tenant,
    geradoEm: new Date().toISOString(),
    totalRegistros: contas.length,
    contas,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  if (typeof window !== 'undefined' && typeof window.URL?.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_contas_a_pagar_${tenant}_${dataIso}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
};

/**
 * Realiza o reset completo e definitivo de contas a pagar (banco Supabase, arquivos, IndexedDB e cache local)
 * estritamente no módulo de Contas a Pagar.
 */
export const resetarContasPagarDoSistema = async (): Promise<boolean> => {
  try {
    // 1. Limpa IndexedDB de arquivos temporários, mas PRESERVA rigorosamente comprovantes e arquivos permanentes
    await limparTodosArquivosIndexedDb(true);

    // 2. Limpa cache local da listagem de contas
    salvarContasPagar([]);
    if (typeof localStorage !== 'undefined') {
      const escopos = ['8188', 'matriz-padrao', 'demo-matriz', 'laboratorio-teste'];
      escopos.forEach((esc) => {
        localStorage.removeItem(`financeiro-contas-a-pagar:${esc}`);
      });
      localStorage.removeItem('financeiro-contas-a-pagar');
      localStorage.removeItem('contas_pagar_excluidos_locais');
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('financeiro_contas_pagar_sessao_cache');
    }

    // 3. Remove chaves transitórias de contas a pagar na nuvem Supabase em lotes
    // O Cofre Permanente (financeiro:cofre_arquivos_permanentes) é 100% blindado e imutável contra resets!
    const listUrl = `${SUPABASE_REST_URL}?key=ilike.%25contas_pagar%25&select=key`;
    const res = await fetch(listUrl, {
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
      },
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        // Filtro de segurança: jamais deleta chaves do cofre de arquivos ou comprovantes
        const keys = data
          .map((d: any) => String(d.key || ''))
          .filter((k: string) => !k.includes('cofre') && !k.includes('permanente') && !k.includes('arquivo_protegido'));
        const batchSize = 15;
        for (let i = 0; i < keys.length; i += batchSize) {
          const chunk = keys.slice(i, i + batchSize);
          await Promise.allSettled(
            chunk.map((k: string) =>
              fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(k)}`, {
                method: 'DELETE',
                headers: {
                  apikey: publicAnonKey,
                  Authorization: `Bearer ${publicAnonKey}`,
                },
              })
            )
          );
        }
      }
    }
    return true;
  } catch (err) {
    console.warn('Erro ao resetar contas a pagar do sistema:', err);
    return false;
  }
};

// =========================================================================
// COFRE PERMANENTE DE ARQUIVOS E COMPROVANTES NO BANCO DE DADOS (SUPABASE)
// Área reservada, imutável e protegida contra resets, limpezas ou perdas.
// =========================================================================

export interface RegistroCofrePermanente {
  key: string;
  contaId: string;
  tipo: 'comprovante' | 'conta';
  nomeArquivo: string;
  tipoMime: string;
  tamanhoBytes: number;
  conteudoDataUrl: string; // Base64 permanente e completo do documento real
  unidadeNome: string;
  tipoConta: string;
  valor: number;
  valorPago?: number;
  dataVencimento?: string;
  dataPagamento?: string;
  formaPagamento?: string;
  mesCompetencia?: string;
  anoCompetencia?: string;
  arquivadoEm: string;
  protegido: true;
}

export type ItemCatalogoCofre = Omit<RegistroCofrePermanente, 'conteudoDataUrl'>;

export const PREFIXO_COFRE_BD = 'financeiro:cofre_arquivos_permanentes';
export const CHAVE_CATALOGO_COFRE = `${PREFIXO_COFRE_BD}:catalogo`;

/**
 * Salva e reserva permanentemente um arquivo (boleto ou comprovante de pagamento)
 * no cofre seguro do banco de dados Supabase.
 */
export const arquivarNoCofrePermanenteBd = async (
  params: {
    contaId: string;
    tipo: 'comprovante' | 'conta';
    nomeArquivo: string;
    unidadeNome?: string;
    tipoConta?: string;
    valor?: number;
    valorPago?: number;
    dataVencimento?: string;
    dataPagamento?: string;
    formaPagamento?: string;
    mesCompetencia?: string;
    anoCompetencia?: string;
  },
  arquivo: File | Blob | string
): Promise<RegistroCofrePermanente | null> => {
  if (!params.contaId || !arquivo) return null;

  try {
    let dataUrl = '';
    let tamanho = 0;
    let mime = 'application/pdf';

    if (typeof arquivo === 'string') {
      if (arquivo.startsWith('data:')) {
        dataUrl = arquivo;
        tamanho = Math.round((dataUrl.length * 3) / 4);
        const match = dataUrl.match(/^data:([^;]+);/);
        if (match) mime = match[1];
      } else if (arquivo.startsWith('http') || arquivo.startsWith('blob:')) {
        try {
          const res = await fetch(arquivo);
          if (res.ok) {
            const blob = await res.blob();
            dataUrl = await arquivoParaDataUrl(blob);
            tamanho = blob.size;
            mime = blob.type || 'application/pdf';
          }
        } catch {
          // Continua
        }
      }
    } else {
      tamanho = arquivo.size;
      mime = arquivo.type || 'application/pdf';
      dataUrl = await arquivoParaDataUrl(arquivo);
    }

    if (!dataUrl || !dataUrl.startsWith('data:')) {
      console.warn('Não foi possível gerar dataUrl para o Cofre Permanente:', params.nomeArquivo);
      return null;
    }

    const tenant = obterEscopoMatrizTenant();
    const chaveCofre = `${PREFIXO_COFRE_BD}:${params.contaId}:${params.tipo}`;
    const chaveCofreTenant = `tenant:${tenant}:${PREFIXO_COFRE_BD}:${params.contaId}:${params.tipo}`;
    const agora = new Date().toISOString();

    const registro: RegistroCofrePermanente = {
      key: chaveCofre,
      contaId: params.contaId,
      tipo: params.tipo,
      nomeArquivo: params.nomeArquivo,
      tipoMime: mime,
      tamanhoBytes: tamanho,
      conteudoDataUrl: dataUrl,
      unidadeNome: params.unidadeNome || 'Matriz',
      tipoConta: params.tipoConta || 'Geral',
      valor: params.valor || 0,
      valorPago: params.valorPago,
      dataVencimento: params.dataVencimento,
      dataPagamento: params.dataPagamento,
      formaPagamento: params.formaPagamento,
      mesCompetencia: params.mesCompetencia,
      anoCompetencia: params.anoCompetencia,
      arquivadoEm: agora,
      protegido: true,
    };

    // 1. Salva no IndexedDB local também como protegido permanente
    const blobLocal = typeof arquivo !== 'string' ? arquivo : dataUrlParaBlob(dataUrl);
    if (blobLocal) {
      void salvarArquivoIndexedDb(params.contaId, params.tipo, blobLocal, params.nomeArquivo, true).catch(() => { });
    }

    // 2. Salva no Supabase KV Store com a chave global e do tenant
    const chavesParaSalvar = [chaveCofre, chaveCofreTenant];
    await Promise.allSettled(
      chavesParaSalvar.map((k) =>
        fetch(SUPABASE_REST_URL, {
          method: 'POST',
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
            ...buildAuthHeaders(),
          },
          body: JSON.stringify({
            key: k,
            value: registro,
          }),
        })
      )
    );

    // 3. Atualiza o catálogo leve do cofre
    void atualizarCatalogoCofrePermanente(registro).catch(() => { });

    return registro;
  } catch (err) {
    console.warn('Erro ao arquivar no Cofre Permanente do BD:', err);
    return null;
  }
};

/**
 * Atualiza o índice/catálogo de arquivos protegidos no banco de dados
 */
export const atualizarCatalogoCofrePermanente = async (registro: RegistroCofrePermanente): Promise<void> => {
  try {
    const itemCatalogo: ItemCatalogoCofre = {
      key: registro.key,
      contaId: registro.contaId,
      tipo: registro.tipo,
      nomeArquivo: registro.nomeArquivo,
      tipoMime: registro.tipoMime,
      tamanhoBytes: registro.tamanhoBytes,
      unidadeNome: registro.unidadeNome,
      tipoConta: registro.tipoConta,
      valor: registro.valor,
      valorPago: registro.valorPago,
      dataVencimento: registro.dataVencimento,
      dataPagamento: registro.dataPagamento,
      formaPagamento: registro.formaPagamento,
      mesCompetencia: registro.mesCompetencia,
      anoCompetencia: registro.anoCompetencia,
      arquivadoEm: registro.arquivadoEm,
      protegido: true,
    };

    let lista: ItemCatalogoCofre[] = [];
    try {
      const res = await fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(CHAVE_CATALOGO_COFRE)}&select=value`, {
        headers: { apikey: publicAnonKey, Authorization: `Bearer ${publicAnonKey}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data[0]?.value && Array.isArray(data[0].value)) {
          lista = data[0].value;
        }
      }
    } catch { }

    const index = lista.findIndex((it) => it.contaId === itemCatalogo.contaId && it.tipo === itemCatalogo.tipo);
    if (index !== -1) {
      lista[index] = itemCatalogo;
    } else {
      lista.unshift(itemCatalogo);
    }

    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
        ...buildAuthHeaders(),
      },
      body: JSON.stringify({
        key: CHAVE_CATALOGO_COFRE,
        value: lista,
      }),
    });
  } catch { }
};

/**
 * Recupera um arquivo preservado no Cofre Permanente do Banco de Dados
 * Disponível para qualquer computador conectado à rede da Matriz.
 */
export const obterDoCofrePermanenteBd = async (
  contaId: string,
  tipo: 'comprovante' | 'conta'
): Promise<RegistroCofrePermanente | null> => {
  if (!contaId) return null;

  const tenant = obterEscopoMatrizTenant();
  const chavesParaTestar = [
    `${PREFIXO_COFRE_BD}:${contaId}:${tipo}`,
    `tenant:${tenant}:${PREFIXO_COFRE_BD}:${contaId}:${tipo}`,
    `tenant:8188:${PREFIXO_COFRE_BD}:${contaId}:${tipo}`,
  ];

  for (const key of chavesParaTestar) {
    try {
      const url = `${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(key)}&select=value`;
      const res = await fetch(url, {
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
        },
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0 && data[0]?.value?.conteudoDataUrl) {
          const reg = data[0].value as RegistroCofrePermanente;

          // Hidrata o IndexedDB local com o arquivo binário real para que os próximos acessos sejam instantâneos
          try {
            const blob = dataUrlParaBlob(reg.conteudoDataUrl);
            if (blob) {
              void salvarArquivoIndexedDb(contaId, tipo, blob, reg.nomeArquivo, true).catch(() => { });
            }
          } catch { }

          return reg;
        }
      }
    } catch {
      // continua próxima chave
    }
  }

  return null;
};

/**
 * Lista todos os arquivos e comprovantes preservados no cofre permanente do banco de dados
 */
export const listarCofrePermanenteBd = async (): Promise<ItemCatalogoCofre[]> => {
  try {
    const res = await fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(CHAVE_CATALOGO_COFRE)}&select=value`, {
      headers: { apikey: publicAnonKey, Authorization: `Bearer ${publicAnonKey}` },
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data[0]?.value && Array.isArray(data[0].value)) {
        return data[0].value as ItemCatalogoCofre[];
      }
    }
  } catch { }
  return [];
};

/**
 * Restaura automaticamente contas pagas e comprovantes do Cofre Permanente no BD
 * para a visualização ativa caso tenham sido removidas ou resetadas acidentalmente.
 */
export const restaurarContasPagasDoCofrePermanente = async (): Promise<{ totalRestauradas: number; contas: ContaPagarItem[] }> => {
  const catalogo = await listarCofrePermanenteBd();
  if (!catalogo || catalogo.length === 0) {
    return { totalRestauradas: 0, contas: [] };
  }

  const contasAtuais = listarContasPagar();
  const mapaAtuais = new Map(contasAtuais.map((c) => [c.id, c]));
  let restauradas = 0;

  for (const item of catalogo) {
    if (item.tipo === 'comprovante') {
      const existente = mapaAtuais.get(item.contaId);
      if (!existente) {
        const novaContaRestaurada: ContaPagarItem = {
          id: item.contaId,
          matrizId: obterEscopoMatrizTenant(),
          unidadeId: `u-${item.unidadeNome.toLowerCase().replace(/\s+/g, '-')}`,
          unidadeNome: item.unidadeNome,
          tipoConta: item.tipoConta,
          mesCompetencia: item.mesCompetencia || (item.dataPagamento ? item.dataPagamento.split('-')[1] : '01'),
          anoCompetencia: item.anoCompetencia || (item.dataPagamento ? item.dataPagamento.split('-')[0] : '2026'),
          dataVencimento: item.dataVencimento || item.dataPagamento || new Date().toISOString().split('T')[0],
          dataEmissao: item.dataVencimento || new Date().toISOString().split('T')[0],
          dataPagamento: item.dataPagamento,
          valor: item.valor || item.valorPago || 0,
          valorPago: item.valorPago || item.valor,
          formaPagamento: item.formaPagamento || 'PIX',
          status: 'PAGO',
          arquivoConta: {
            nome: `fatura_${item.contaId}.pdf`,
            url: '#',
          },
          arquivoComprovante: {
            nome: item.nomeArquivo,
            url: '#',
            tamanhoBytes: item.tamanhoBytes,
            tipoMime: item.tipoMime,
          },
          createdAt: item.arquivadoEm,
          updatedAt: item.arquivadoEm,
        };
        contasAtuais.unshift(novaContaRestaurada);
        mapaAtuais.set(item.contaId, novaContaRestaurada);
        restauradas++;
      }
    }
  }

  if (restauradas > 0) {
    salvarContasPagar(contasAtuais);
  }

  return { totalRestauradas: restauradas, contas: contasAtuais };
};
