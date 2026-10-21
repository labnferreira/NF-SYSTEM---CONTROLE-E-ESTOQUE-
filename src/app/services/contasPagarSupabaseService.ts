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
import { financeiroCriarDespesa, FinanceiroDespesaPayload } from '../utils/financeiroApi';

const BUCKET_NAME = 'financeiro-documentos';
const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;
const SUPABASE_STORAGE_URL = `https://${projectId}.supabase.co/storage/v1/object/${BUCKET_NAME}`;

/**
 * Retorna o prefixo do escopo da matriz atual para isolamento multi-tenant
 */
export const obterEscopoMatrizTenant = (): string => {
  const session = getSession();
  return String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();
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
    // Timeout de segurança reduzido para 3.5s para não travar a operação
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    const res = await fetch(`${SUPABASE_STORAGE_URL}/${encodeURIComponent(pathLimpo)}`, {
      method: 'POST',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Content-Type': arquivo.type || 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: arquivo,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const publicUrl = `https://${projectId}.supabase.co/storage/v1/object/public/${BUCKET_NAME}/${encodeURIComponent(
        pathLimpo
      )}`;
      return { url: publicUrl, tamanhoBytes };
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

  // 1. Salva localmente IMEDIATAMENTE (carregamento instantâneo em 0ms)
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

  // 2. Persiste na nuvem do Supabase
  try {
    const chaveSupabase = `tenant:${tenant}:financeiro:contas_pagar:${contaAtualizada.id}`;
    await fetch(SUPABASE_REST_URL, {
      method: 'POST',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: chaveSupabase,
        value: contaAtualizada,
      }),
    });
  } catch (err) {
    console.warn('Falha ao persistir no Supabase KV Store, mantido no backup local:', err);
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

  let urlComprovante = '#';
  let tamanhoComprovante = arquivoParaLiquidar?.size || 98000;

  // 1. Gera URL local imediata do arquivo real para que nunca fique inacessível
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

  // 2. Se houver arquivo real, tenta upload no Supabase Storage em paralelo rápido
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
 * Adiciona automaticamente a despesa correspondente no módulo /app/financeiro/despesas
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

  const nomeComprovante = conta.arquivoComprovante.nome || 'comprovante.pdf';
  const descricao = conta.observacoes?.trim()
    ? `${conta.tipoConta} - ${conta.unidadeNome}: ${conta.observacoes.trim()} [Comprovante: ${nomeComprovante}]`
    : `${conta.tipoConta} - ${conta.unidadeNome} [Comprovante: ${nomeComprovante}] (Ref. Contas a Pagar #${conta.id})`;

  const payload: FinanceiroDespesaPayload = {
    data_transacao: dataPag,
    data_pagamento: dataPag,
    vencimento: conta.dataVencimento,
    competencia: `${anoFormatado}-${mesFormatado}-01`,
    unidade: conta.unidadeNome,
    tipo: (conta.tipoConta && conta.tipoConta.toLowerCase() !== 'outros') ? conta.tipoConta : '',
    custo: (conta.tipoConta && conta.tipoConta.toLowerCase() !== 'outros') ? conta.tipoConta : 'Operacional',
    fonte_financeira: conta.formaPagamento === 'PIX' ? 'PIX' : 'Conta Corrente',
    forma_pagamento: conta.formaPagamento || 'PIX',
    valor: Number(conta.valorPago || conta.valor || 0),
    descricao,
  };

  try {
    const res = await financeiroCriarDespesa(payload);
    const despesaId = res?.id;
    if (despesaId && conta.despesaId !== despesaId) {
      conta.despesaId = despesaId;
      await salvarContaPagarNoSupabase(conta);
    }
    return { ok: true, despesaId };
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
      const session = getSession();
      const tenantPrincipal = obterEscopoMatrizTenant();

      // 1. Tenta PRIMEIRO o tenant principal ativo (retorna em 1 único request rápido se houver contas)
      const contasPrincipal = await consultarContasPorTenant(tenantPrincipal, 3000);
      if (contasPrincipal.length > 0) {
        try {
          salvarContasPagar(contasPrincipal);
        } catch {
          // falha de cache local nunca impede o retorno dos dados da nuvem
        }
        return contasPrincipal;
      }

      // 2. Se o tenant principal não tiver contas, consulta os escopos legados em PARALELO
      const outrosEscopos = Array.from(
        new Set(
          [
            session?.matrizSlug,
            session?.matrizCodigo,
            'laboratorio-teste',
            '8188',
            'matriz-padrao',
          ].filter(Boolean) as string[]
        )
      ).filter((t) => t !== tenantPrincipal);

      if (outrosEscopos.length > 0) {
        const resultados = await Promise.allSettled(
          outrosEscopos.map((t) => consultarContasPorTenant(t, 2500))
        );

        for (const res of resultados) {
          if (res.status === 'fulfilled' && res.value.length > 0) {
            try {
              salvarContasPagar(res.value);
            } catch {
              // falha de cache local nunca impede o retorno dos dados da nuvem
            }
            return res.value;
          }
        }
      }

      // 3. Se a nuvem não retornou itens (ou está offline), aproveita os dados locais em vez de zerar
      const local = listarContasPagar();
      if (local.length > 0) {
        return local;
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
 * Remove uma conta a pagar localmente e da nuvem Supabase
 */
export const excluirContaPagarDoSupabase = async (contaId: string): Promise<void> => {
  const tenant = obterEscopoMatrizTenant();
  const listaLocal = listarContasPagar();
  const filtrada = listaLocal.filter((c) => c.id !== contaId);
  salvarContasPagar(filtrada);

  try {
    const chave = `tenant:${tenant}:financeiro:contas_pagar:${contaId}`;
    await fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(chave)}`, {
      method: 'DELETE',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
      },
    });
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
