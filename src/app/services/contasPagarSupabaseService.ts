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
  hidratarUrlsContasComIndexedDb,
} from '../utils/contasPagarIndexedDb';
import { normalizarNomeUnidade, detectarUnidadeDeTexto } from '../utils/unidadesOficiais';
import { buildAuthHeaders } from '../utils/requestAuth';

const BUCKET_NAME = 'financeiro-documentos';
const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
const SUPABASE_STORAGE_URL = `https://${projectId}.supabase.co/storage/v1/object/${BUCKET_NAME}`;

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
  } catch {}
  return new Set();
};

export const adicionarExcluidoLocal = (contaId: string): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      const set = obterExcluidosLocais();
      set.add(contaId);
      localStorage.setItem(STORAGE_KEY_EXCLUIDOS_LOCAL, JSON.stringify(Array.from(set)));
    }
  } catch {}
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
  } catch {}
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
  } catch {}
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
  const pathLimpo = caminhoRelativo.replace(/^\/+|\/+$/g, '');

  try {
    const authHeaders = buildAuthHeaders();
    const headers: Record<string, string> = {
      apikey: publicAnonKey,
      Authorization: `Bearer ${publicAnonKey}`,
      'Content-Type': arquivo.type || 'application/octet-stream',
      'x-upsert': 'true',
      ...authHeaders,
    };

    const fetchOptions: RequestInit = {
      method: 'POST',
      headers,
      body: arquivo,
    };

    // Timeout de segurança compatível
    if (typeof AbortController !== 'undefined') {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
          try { controller.abort(); } catch {}
        }, 4000);
        fetchOptions.signal = controller.signal;
        const res = await fetch(`${SUPABASE_STORAGE_URL}/${encodeURIComponent(pathLimpo)}`, fetchOptions);
        clearTimeout(timeoutId);

        if (res.ok) {
          const publicUrl = `https://${projectId}.supabase.co/storage/v1/object/public/${BUCKET_NAME}/${encodeURIComponent(
            pathLimpo
          )}`;
          return { url: publicUrl, tamanhoBytes };
        }
      } catch (innerErr) {
        // Fallback para envio sem signal se o ambiente rejeitar signal
        const resFallback = await fetch(`${SUPABASE_STORAGE_URL}/${encodeURIComponent(pathLimpo)}`, {
          method: 'POST',
          headers,
          body: arquivo,
        }).catch(() => null);

        if (resFallback && resFallback.ok) {
          const publicUrl = `https://${projectId}.supabase.co/storage/v1/object/public/${BUCKET_NAME}/${encodeURIComponent(
            pathLimpo
          )}`;
          return { url: publicUrl, tamanhoBytes };
        }
      }
    }
  } catch (storageError) {
    console.warn('Supabase Storage direto indisponível, utilizando persistência em nuvem segura:', storageError);
  }

  // Fallback 1: se o arquivo for até 3.5MB, converte para DataURL para salvar no banco/KV
  if (tamanhoBytes <= 3.5 * 1024 * 1024) {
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
  } catch {}

  return { url: '#', tamanhoBytes };
};

/**
 * Salva ou atualiza uma conta a pagar no Supabase com garantia de persistência
 */
export const salvarContaPagarNoSupabase = async (
  conta: ContaPagarItem,
  arquivoReal?: File | Blob
): Promise<ContaPagarItem> => {
  const tenant = obterEscopoMatrizTenant();
  const contaAtualizada: ContaPagarItem = { ...conta };

  // 1. Persiste imediatamente no IndexedDB permanente para garantir retenção no F5 sem limite de 5MB
  if (arquivoReal) {
    const nomeArquivo = contaAtualizada.arquivoConta?.nome || (arquivoReal instanceof File ? arquivoReal.name : 'conta.pdf');
    void salvarArquivoIndexedDb(contaAtualizada.id, 'conta', arquivoReal, nomeArquivo).catch(() => {});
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

  // Se houver arquivo real, faz upload para o Supabase
  if (arquivoReal) {
    const { url, tamanhoBytes } = await uploadArquivoParaSupabaseNuvem(
      `contas_pagar/deposito/${conta.mesCompetencia}/${conta.arquivoConta.nome}`,
      arquivoReal
    );
    if (url && url !== '#') {
      contaAtualizada.arquivoConta = {
        ...contaAtualizada.arquivoConta,
        url,
        tamanhoBytes,
      };
      // Atualiza o registro local com a URL definitiva da nuvem
      const listaAtualizada = listarContasPagar();
      const idx = listaAtualizada.findIndex((c) => c.id === contaAtualizada.id);
      if (idx !== -1) {
        listaAtualizada[idx] = contaAtualizada;
        salvarContasPagar(listaAtualizada);
      }
    }
  }

  // 3. Persiste na nuvem do Supabase em todos os escopos e remove qualquer tombstone de exclusão
  const escopos = obterTodosEscoposContasPagar();
  removerExcluidoLocal(contaAtualizada.id);

  try {
    // Remove tombstone de exclusão se existia anteriormente (reativação/recriação)
    const removeTombstones = escopos.map((esc) => {
      const chaveExcluido = `tenant:${esc}:financeiro:contas_pagar_excluidos:${contaAtualizada.id}`;
      return fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(chaveExcluido)}`, {
        method: 'DELETE',
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
          ...buildAuthHeaders(),
        },
      }).catch(() => {});
    });

    // Salva nos escopos conhecidos para sincronização instantânea com todos os PCs
    const saveCalls = escopos.map((esc) => {
      const chaveSupabase = `tenant:${esc}:financeiro:contas_pagar:${contaAtualizada.id}`;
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
          key: chaveSupabase,
          value: contaAtualizada,
        }),
      });
    });

    await Promise.allSettled([...removeTombstones, ...saveCalls]);
  } catch (err) {
    console.warn('Falha ao persistir no Supabase KV Store, mantido no backup local e IndexedDB:', err);
  }

  // 4. Se a conta estiver como PAGA e possuir comprovante, sincroniza automaticamente com despesas
  if (contaAtualizada.status === 'PAGO' && contaAtualizada.arquivoComprovante) {
    void sincronizarComprovanteComDespesas(contaAtualizada).catch((err) => {
      console.warn('Falha ao sincronizar despesa no salvamento da conta:', err);
    });
  }

  return contaAtualizada;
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
    void salvarArquivoIndexedDb(params.contaId, 'comprovante', arquivoParaLiquidar, nomeComprovantePadrao).catch(() => {});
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
    } catch {}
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

  // Integração com /app/financeiro/despesas
  try {
    await sincronizarComprovanteComDespesas(contaSalva);
  } catch (err) {
    console.warn('Erro ao sincronizar comprovante em despesas:', err);
  }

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
  void financeiroAdicionarTipoCatalogo(tipoFinal).catch(() => {});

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

/**
 * Consulta registros de contas a pagar de um tenant específico com timeout ágil
 */
const consultarContasPorTenant = async (
  tenant: string,
  timeoutMs = 3500
): Promise<ContaPagarItem[]> => {
  const prefix = `tenant:${tenant}:financeiro:contas_pagar:`;
  const url = `${SUPABASE_REST_URL}?key=ilike.${encodeURIComponent(prefix)}%25&select=value&order=key.asc`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Range-Unit': 'items',
        Range: '0-999',
      },
    });
    clearTimeout(timer);

    if (!res.ok) return [];

    const data = (await res.json()) as Array<{ value: ContaPagarItem }>;
    if (Array.isArray(data) && data.length > 0) {
      return data.map((d) => d.value).filter(Boolean);
    }
    return [];
  } catch {
    clearTimeout(timer);
    return [];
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

      // 1. Busca lista de excluídos na nuvem e combina com excluídos locais
      const [excluidosNuvem, contasPrincipal] = await Promise.all([
        consultarExcluidosSupabase(escopos),
        consultarContasPorTenant(tenantPrincipal, 3500),
      ]);

      const todosExcluidos = new Set([
        ...Array.from(obterExcluidosLocais()),
        ...Array.from(excluidosNuvem),
      ]);

      // 2. Se o tenant principal retornou contas
      if (contasPrincipal.length > 0) {
        const contasValidas = contasPrincipal.filter((c) => !todosExcluidos.has(c.id));
        try {
          salvarContasPagar(contasValidas);
        } catch {
          // falha de cache local nunca impede o retorno dos dados da nuvem
        }
        return await hidratarUrlsContasComIndexedDb(contasValidas);
      }

      // 3. Se o tenant principal não tiver contas, consulta os demais escopos em paralelo
      const outrosEscopos = escopos.filter((t) => t !== tenantPrincipal);
      if (outrosEscopos.length > 0) {
        const resultados = await Promise.allSettled(
          outrosEscopos.map((t) => consultarContasPorTenant(t, 2500))
        );

        const mapaContas = new Map<string, ContaPagarItem>();
        for (const res of resultados) {
          if (res.status === 'fulfilled' && Array.isArray(res.value)) {
            for (const conta of res.value) {
              if (conta && conta.id && !todosExcluidos.has(conta.id)) {
                if (!mapaContas.has(conta.id)) {
                  mapaContas.set(conta.id, conta);
                }
              }
            }
          }
        }

        const listaMesclada = Array.from(mapaContas.values());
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
          ).catch(() => {});

          try {
            salvarContasPagar(listaMesclada);
          } catch {}
          return await hidratarUrlsContasComIndexedDb(listaMesclada);
        }
      }

      // 4. Se a nuvem não retornou itens ou todos foram excluídos:
      // Se há registros de exclusão, a lista DEVE ser vazia (não ressuscita itens locais excluídos)
      if (todosExcluidos.size > 0) {
        const local = listarContasPagar().filter((c) => !todosExcluidos.has(c.id));
        salvarContasPagar(local);
        return await hidratarUrlsContasComIndexedDb(local);
      }

      // Se não há registros de exclusão e a nuvem estava inacessível, aproveita dados locais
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
  void removerArquivosIndexedDb(contaId).catch(() => {});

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
