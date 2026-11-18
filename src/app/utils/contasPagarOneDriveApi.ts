import {
  ContaPagarItem,
  ContaPagarArquivo,
  MatrizOneDriveConfig,
  MESES_NOMES,
  TIPOS_CONTA_PADRAO,
} from '../types/contasPagar';
import { getSession } from './session';
import {
  financeiroObterTiposCatalogoLocal,
  financeiroAdicionarTipoCatalogo,
  financeiroExcluirTipoCatalogo,
} from './financeiroApi';
import {
  salvarArquivoIndexedDb,
  obterArquivoIndexedDb,
  obterUrlArquivoIndexedDb,
  removerArquivosIndexedDb,
  hidratarUrlsContasComIndexedDb,
} from './contasPagarIndexedDb';

const STORAGE_KEY_CONTAS = 'financeiro-contas-a-pagar';
const STORAGE_KEY_ONEDRIVE = 'financeiro-matriz-onedrive-config';

export const RESET_MARKER_CLEAN_ID = 'RESET_20261117_CLEAN';
export const RESET_ACK_STORAGE_KEY = 'contas_pagar_reset_ack';

/**
 * Valida se este navegador já assimilou o reset global do módulo de Contas a Pagar.
 * Se não tiver assimilado, expurga imediatamente todo o cache local e de sessão antigo.
 */
export const verificarELimparCacheReset = (): boolean => {
  try {
    if (typeof localStorage !== 'undefined') {
      const ack = localStorage.getItem(RESET_ACK_STORAGE_KEY);
      if (ack !== RESET_MARKER_CLEAN_ID) {
        const escopos = ['8188', 'matriz-padrao', 'demo-matriz', 'laboratorio-teste'];
        let tinhaLegado = false;
        escopos.forEach((esc) => {
          if (localStorage.getItem(`financeiro-contas-a-pagar:${esc}`) !== null) {
            tinhaLegado = true;
            localStorage.removeItem(`financeiro-contas-a-pagar:${esc}`);
          }
        });
        if (localStorage.getItem('financeiro-contas-a-pagar') !== null) {
          tinhaLegado = true;
          localStorage.removeItem('financeiro-contas-a-pagar');
        }
        localStorage.removeItem('contas_pagar_excluidos_locais');

        if (tinhaLegado && typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem('financeiro_contas_pagar_sessao_cache');
        }
        localStorage.setItem(RESET_ACK_STORAGE_KEY, RESET_MARKER_CLEAN_ID);
        return tinhaLegado;
      }
    }
  } catch {}
  return false;
};

export const obterChaveStorageMatriz = (chaveBase: string): string => {
  const session = getSession();
  const matrizScope = String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();
  return `${chaveBase}:${matrizScope}`;
};

/**
 * Formata o nome do arquivo da conta de acordo com a regra:
 * [mês].[dia] - [tipo da conta] - [unidade] - R$ [valor]
 */
export const formatarNomeArquivoConta = (params: {
  dataVencimento: string; // 'YYYY-MM-DD'
  tipoConta: string;
  unidadeNome: string;
  valor: number;
  extensao?: string;
}): string => {
  const partesData = params.dataVencimento.split('-');
  const mes = partesData[1] || '01';
  const dia = partesData[2] || '01';
  const valorFormatado = params.valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const ext = params.extensao || 'pdf';

  return `${mes}.${dia} - ${params.tipoConta.toUpperCase()} - ${params.unidadeNome.toUpperCase()} - R$ ${valorFormatado}.${ext}`;
};

/**
 * Formata o nome do comprovante de pagamento:
 * [mês].[dia] - COMPROVANTE - [tipo da conta] - [unidade] - R$ [valor]
 */
export const formatarNomeArquivoComprovante = (params: {
  dataPagamento: string; // 'YYYY-MM-DD'
  tipoConta: string;
  unidadeNome: string;
  valor: number;
  extensao?: string;
}): string => {
  const partesData = params.dataPagamento.split('-');
  const mes = partesData[1] || '01';
  const dia = partesData[2] || '01';
  const valorFormatado = params.valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const ext = params.extensao || 'pdf';

  return `${mes}.${dia} - COMPROVANTE - ${params.tipoConta.toUpperCase()} - ${params.unidadeNome.toUpperCase()} - R$ ${valorFormatado}.${ext}`;
};

/**
 * Retorna o caminho da pasta de depósito no OneDrive:
 * Depósito para pagamento / [Número e Nome do Mês] /
 */
export const obterPathOneDriveDeposito = (mesCompetencia: string): string => {
  const mesNome = MESES_NOMES[mesCompetencia] || `${mesCompetencia} - Mês`;
  return `Depósito para pagamento/${mesNome}`;
};

/**
 * Retorna o caminho da pasta em Arquivos Digitais no OneDrive após pagamento:
 * Arquivos Digitais [ANO] / [Número e Nome do Mês] / [Unidade] / [Tipo da Conta] /
 */
export const obterPathOneDriveArquivosDigitais = (params: {
  ano: string;
  mes: string;
  unidadeNome: string;
  tipoConta: string;
}): string => {
  const mesNome = MESES_NOMES[params.mes] || `${params.mes} - Mês`;
  return `Arquivos Digitais ${params.ano}/${mesNome}/${params.unidadeNome.toUpperCase()}/${params.tipoConta.toUpperCase()}`;
};

// ==================== OPERAÇÕES DE DADOS ====================

// Cache em memória que retém os dados completos dos arquivos PDF e imagens durante a sessão
const cacheUrlsPdfEmMemoria = new Map<string, { arquivoUrl?: string; comprovanteUrl?: string }>();
const cacheArquivosBlobEmMemoria = new Map<string, File | Blob>();

/**
 * Registra explicitamente uma URL ou arquivo no cache em memória para acesso imediato
 */
export const registrarArquivoNoCacheMemoria = (
  contaId: string,
  tipo: 'conta' | 'comprovante',
  url: string,
  arquivoReal?: File | Blob
) => {
  const prev = cacheUrlsPdfEmMemoria.get(contaId) || {};
  if (tipo === 'conta' && url && url !== '#' && !url.startsWith('#')) {
    prev.arquivoUrl = url;
  }
  if (tipo === 'comprovante' && url && url !== '#' && !url.startsWith('#')) {
    prev.comprovanteUrl = url;
  }
  cacheUrlsPdfEmMemoria.set(contaId, prev);

  if (arquivoReal) {
    cacheArquivosBlobEmMemoria.set(`${contaId}:${tipo}`, arquivoReal);
    // Também indexa pelo nome do arquivo para buscas diretas se disponível
    const nome = 'name' in arquivoReal && typeof (arquivoReal as any).name === 'string'
      ? (arquivoReal as any).name
      : `${tipo}.pdf`;
    cacheArquivosBlobEmMemoria.set(nome, arquivoReal);

    // Persiste no IndexedDB permanente para garantir retenção no F5 e sobrevivência sem depender de localStorage
    void salvarArquivoIndexedDb(contaId, tipo, arquivoReal, nome).catch(() => {});
  }
};

/**
 * Recupera o objeto File/Blob real mantido em memória durante a sessão
 */
export const obterArquivoRealDoCacheMemoria = (
  identificador: string,
  tipo?: 'conta' | 'comprovante'
): File | Blob | undefined => {
  if (tipo) {
    const peloPar = cacheArquivosBlobEmMemoria.get(`${identificador}:${tipo}`);
    if (peloPar) return peloPar;
  }
  return cacheArquivosBlobEmMemoria.get(identificador);
};

/**
 * Recupera URL mantida no cache em memória
 */
export const obterUrlPdfDoCacheMemoria = (
  contaId: string,
  tipo: 'conta' | 'comprovante'
): string | undefined => {
  const cache = cacheUrlsPdfEmMemoria.get(contaId);
  return tipo === 'conta' ? cache?.arquivoUrl : cache?.comprovanteUrl;
};

export const listarContasPagar = (): ContaPagarItem[] => {
  try {
    verificarELimparCacheReset();
    const raw = localStorage.getItem(obterChaveStorageMatriz(STORAGE_KEY_CONTAS));
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Restaura as URLs reais dos arquivos a partir do cache em memória e normaliza unidade
        return parsed.map((item: ContaPagarItem) => {
          const cache = cacheUrlsPdfEmMemoria.get(item.id);
          const uNomeLimpo = item.unidadeNome?.toUpperCase().includes('PATOS') ? 'Matriz' : (item.unidadeNome || 'Matriz');
          const baseItem = uNomeLimpo !== item.unidadeNome ? { ...item, unidadeNome: uNomeLimpo } : item;
          if (!cache) return baseItem;
          return {
            ...baseItem,
            arquivoConta: {
              ...baseItem.arquivoConta,
              url: (cache.arquivoUrl && cache.arquivoUrl !== '#' && !cache.arquivoUrl.startsWith('#')) ? cache.arquivoUrl : baseItem.arquivoConta?.url,
            },
            arquivoComprovante: baseItem.arquivoComprovante
              ? {
                  ...baseItem.arquivoComprovante,
                  url: (cache.comprovanteUrl && cache.comprovanteUrl !== '#' && !cache.comprovanteUrl.startsWith('#')) ? cache.comprovanteUrl : baseItem.arquivoComprovante?.url,
                }
              : null,
          };
        });
      }
      return [];
    }
    return [];
  } catch {
    return [];
  }
};

export const salvarContasPagar = (contas: ContaPagarItem[]): void => {
  // Salva no cache em memória todas as URLs válidas dos arquivos e garante persistência no IndexedDB
  contas.forEach((c) => {
    const prev = cacheUrlsPdfEmMemoria.get(c.id) || {};
    if (c.arquivoConta?.url && c.arquivoConta.url !== '#' && !c.arquivoConta.url.startsWith('#') && c.arquivoConta.url.length > 5) {
      prev.arquivoUrl = c.arquivoConta.url;
    }
    if (c.arquivoComprovante?.url && c.arquivoComprovante.url !== '#' && !c.arquivoComprovante.url.startsWith('#') && c.arquivoComprovante.url.length > 5) {
      prev.comprovanteUrl = c.arquivoComprovante.url;
    }
    cacheUrlsPdfEmMemoria.set(c.id, prev);

    // Se houver arquivo real em memória para a conta ou comprovante, garante no IndexedDB
    const blobConta = cacheArquivosBlobEmMemoria.get(`${c.id}:conta`);
    if (blobConta) {
      void salvarArquivoIndexedDb(c.id, 'conta', blobConta, c.arquivoConta?.nome || 'conta.pdf').catch(() => {});
    }
    const blobComp = cacheArquivosBlobEmMemoria.get(`${c.id}:comprovante`);
    if (blobComp) {
      void salvarArquivoIndexedDb(c.id, 'comprovante', blobComp, c.arquivoComprovante?.nome || 'comprovante.pdf').catch(() => {});
    }
  });

  try {
    localStorage.setItem(obterChaveStorageMatriz(STORAGE_KEY_CONTAS), JSON.stringify(contas));
    localStorage.setItem(RESET_ACK_STORAGE_KEY, RESET_MARKER_CLEAN_ID);
  } catch {
    // Se estourar a cota de 5MB do localStorage por causa de arquivos PDF embutidos,
    // armazena apenas os metadados no cache local sem travar a aplicação,
    // preservando os PDFs completos no IndexedDB e cache em memória
    try {
      const leves = contas.map((c) => ({
        ...c,
        arquivoConta: {
          ...c.arquivoConta,
          url: c.arquivoConta?.url?.length > 1000 ? '#' : c.arquivoConta?.url,
        },
        arquivoComprovante: c.arquivoComprovante
          ? {
              ...c.arquivoComprovante,
              url: c.arquivoComprovante?.url?.length > 1000 ? '#' : c.arquivoComprovante?.url,
            }
          : null,
      }));
      localStorage.setItem(obterChaveStorageMatriz(STORAGE_KEY_CONTAS), JSON.stringify(leves));
    } catch {
      // ignora se ainda assim não couber
    }
  }
};

export const obterOneDriveConfigMatriz = (): MatrizOneDriveConfig => {
  try {
    const raw = localStorage.getItem(obterChaveStorageMatriz(STORAGE_KEY_ONEDRIVE));
    if (!raw) {
      return {
        conectado: false,
        pastaRaizDeposito: 'Depósito para pagamento',
        pastaRaizArquivosDigitais: 'Arquivos Digitais',
      };
    }
    const parsed = JSON.parse(raw);
    return {
      pastaRaizDeposito: 'Depósito para pagamento',
      pastaRaizArquivosDigitais: 'Arquivos Digitais',
      ...parsed,
      conectado: Boolean(parsed.conectado && (parsed.accessToken || parsed.contaEmail)),
    };
  } catch {
    return {
      conectado: false,
      pastaRaizDeposito: 'Depósito para pagamento',
      pastaRaizArquivosDigitais: 'Arquivos Digitais',
    };
  }
};

export const salvarOneDriveConfigMatriz = (config: MatrizOneDriveConfig): void => {
  localStorage.setItem(obterChaveStorageMatriz(STORAGE_KEY_ONEDRIVE), JSON.stringify(config));
};

const STORAGE_KEY_TIPOS_CONTA = 'financeiro-tipos-conta-personalizados';

/**
 * Retorna os tipos de conta disponíveis, unificados com o catálogo oficial em /app/financeiro/configuracoes (chave "tipo")
 */
export const listarTiposConta = (): string[] => {
  try {
    // 1. Tenta carregar do catálogo oficial unificado de Tipo do Financeiro (/app/financeiro/configuracoes)
    const tiposCatalogo = financeiroObterTiposCatalogoLocal();
    if (Array.isArray(tiposCatalogo) && tiposCatalogo.length > 0) {
      return tiposCatalogo.filter((t) => typeof t === 'string' && t.trim().toLowerCase() !== 'outros');
    }

    // 2. Fallback para storage prévio de tipos de contas a pagar
    const raw = localStorage.getItem(obterChaveStorageMatriz(STORAGE_KEY_TIPOS_CONTA));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((t: string) => typeof t === 'string' && t.trim().toLowerCase() !== 'outros');
      }
    }
    return [...TIPOS_CONTA_PADRAO];
  } catch {
    return [...TIPOS_CONTA_PADRAO];
  }
};

export const cadastrarNovoTipoConta = (novoTipo: string): string[] => {
  const nomeLimpo = novoTipo.trim();
  if (!nomeLimpo) return listarTiposConta();

  const atuais = listarTiposConta();
  const existe = atuais.some((t) => t.toLowerCase() === nomeLimpo.toLowerCase());
  const atualizada = existe ? atuais : [...atuais, nomeLimpo];

  try {
    localStorage.setItem(obterChaveStorageMatriz(STORAGE_KEY_TIPOS_CONTA), JSON.stringify(atualizada));
  } catch {}

  // Sincroniza em background com o catálogo oficial de /app/financeiro/configuracoes
  void financeiroAdicionarTipoCatalogo(nomeLimpo).catch(() => {});

  return atualizada;
};

export const excluirTipoConta = (tipoParaExcluir: string): string[] => {
  const nomeLimpo = tipoParaExcluir.trim().toLowerCase();
  const atuais = listarTiposConta();
  const atualizada = atuais.filter((t) => t.trim().toLowerCase() !== nomeLimpo);

  try {
    localStorage.setItem(obterChaveStorageMatriz(STORAGE_KEY_TIPOS_CONTA), JSON.stringify(atualizada));
  } catch {}

  // Sincroniza em background com o catálogo oficial de /app/financeiro/configuracoes
  void financeiroExcluirTipoCatalogo(tipoParaExcluir).catch(() => {});

  return atualizada;
};

/**
 * Cria ou atualiza uma nova conta no estado PENDENTE ("Depósito para pagamento")
 */
export const cadastrarContaPagar = (
  dados: Omit<ContaPagarItem, 'id' | 'createdAt' | 'updatedAt' | 'matrizId'>
): ContaPagarItem => {
  const session = getSession();
  const matrizId = String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();
  const matrizCodigo = session?.matrizCodigo || '';
  const now = new Date().toISOString();

  const mesComp = dados.dataVencimento.split('-')[1] || '01';
  const anoComp = dados.dataVencimento.split('-')[0] || '2026';

  const pathDeposito = obterPathOneDriveDeposito(mesComp);
  const nomePadronizado = formatarNomeArquivoConta({
    dataVencimento: dados.dataVencimento,
    tipoConta: dados.tipoConta,
    unidadeNome: dados.unidadeNome,
    valor: dados.valor,
    extensao: dados.arquivoConta.nome.split('.').pop() || 'pdf',
  });

  const novaConta: ContaPagarItem = {
    ...dados,
    id: `cp-${crypto.randomUUID()}`,
    matrizId,
    matrizCodigo,
    mesCompetencia: mesComp,
    anoCompetencia: anoComp,
    status: 'PENDENTE',
    arquivoConta: {
      ...dados.arquivoConta,
      nome: nomePadronizado,
      pathOneDrive: `${pathDeposito}/${nomePadronizado}`,
    },
    createdAt: now,
    updatedAt: now,
  };

  const lista = listarContasPagar();
  const atualizada = [novaConta, ...lista];
  salvarContasPagar(atualizada);
  return novaConta;
};

/**
 * Cria uma nova conta e faz upload do arquivo real no OneDrive se conectado
 */
export const cadastrarContaPagarComUpload = async (
  dados: Omit<ContaPagarItem, 'id' | 'createdAt' | 'updatedAt' | 'matrizId'>,
  arquivoReal?: File | Blob
): Promise<ContaPagarItem> => {
  const conta = cadastrarContaPagar(dados);

  if (arquivoReal) {
    const config = obterOneDriveConfigMatriz();
    if (config.conectado && config.accessToken) {
      try {
        const { uploadArquivoRealOneDrive } = await import('../services/oneDriveRealService');
        const pathDeposito = obterPathOneDriveDeposito(conta.mesCompetencia);
        const resUpload = await uploadArquivoRealOneDrive({
          caminhoPasta: pathDeposito,
          nomeArquivo: conta.arquivoConta.nome,
          arquivo: arquivoReal,
        });

        // Atualiza a conta com o ID e webUrl do OneDrive real
        const lista = listarContasPagar();
        const index = lista.findIndex((c) => c.id === conta.id);
        if (index !== -1) {
          lista[index].arquivoConta.oneDriveItemId = resUpload.id;
          lista[index].arquivoConta.webUrl = resUpload.webUrl;
          if (resUpload.size) lista[index].arquivoConta.tamanhoBytes = resUpload.size;
          salvarContasPagar(lista);
          return lista[index];
        }
      } catch (uploadError) {
        console.warn('Upload no OneDrive real falhou, mantido localmente:', uploadError);
      }
    }
  }

  return conta;
};

/**
 * Dá baixa em uma conta a pagar, anexa o comprovante e move automaticamente
 * os arquivos para a estrutura "Arquivos Digitais [ANO] / [Mês] / [Unidade] / [Tipo Conta]"
 */
export const liquidarContaPagarComComprovante = (params: {
  contaId: string;
  dataPagamento: string;
  valorPago: number;
  formaPagamento: string;
  comprovante: {
    nome: string;
    url: string;
    tamanhoBytes?: number;
    tipoMime?: string;
  };
  observacoes?: string;
}): ContaPagarItem => {
  const lista = listarContasPagar();
  const index = lista.findIndex((c) => c.id === params.contaId);
  if (index === -1) {
    throw new Error('Conta a pagar não encontrada.');
  }

  const conta = lista[index];
  const now = new Date().toISOString();
  const mesPagamento = params.dataPagamento.split('-')[1] || conta.mesCompetencia;
  const anoPagamento = params.dataPagamento.split('-')[0] || conta.anoCompetencia;

  // Caminho no OneDrive dos Arquivos Digitais
  const pathDestinoArquivos = obterPathOneDriveArquivosDigitais({
    ano: anoPagamento,
    mes: mesPagamento,
    unidadeNome: conta.unidadeNome,
    tipoConta: conta.tipoConta,
  });

  // Novo path do arquivo original da conta na pasta digital
  const novoPathConta = `${pathDestinoArquivos}/${conta.arquivoConta.nome}`;

  // Nome padronizado do comprovante
  const extComprovante = params.comprovante.nome.split('.').pop() || 'pdf';
  const nomeComprovantePadrao = formatarNomeArquivoComprovante({
    dataPagamento: params.dataPagamento,
    tipoConta: conta.tipoConta,
    unidadeNome: conta.unidadeNome,
    valor: params.valorPago,
    extensao: extComprovante,
  });

  const arquivoComprovante: ContaPagarArquivo = {
    nome: nomeComprovantePadrao,
    url: params.comprovante.url,
    pathOneDrive: `${pathDestinoArquivos}/${nomeComprovantePadrao}`,
    tamanhoBytes: params.comprovante.tamanhoBytes,
    tipoMime: params.comprovante.tipoMime,
  };

  const contaAtualizada: ContaPagarItem = {
    ...conta,
    status: 'PAGO',
    dataPagamento: params.dataPagamento,
    valorPago: params.valorPago,
    formaPagamento: params.formaPagamento,
    observacoes: params.observacoes || conta.observacoes,
    arquivoConta: {
      ...conta.arquivoConta,
      pathOneDrive: novoPathConta,
    },
    arquivoComprovante,
    updatedAt: now,
  };

  lista[index] = contaAtualizada;
  salvarContasPagar(lista);
  return contaAtualizada;
};

/**
 * Liquida a conta com upload real do comprovante e movimentação dos arquivos no OneDrive
 */
export const liquidarContaPagarComUpload = async (
  params: {
    contaId: string;
    dataPagamento: string;
    valorPago: number;
    formaPagamento: string;
    comprovante: {
      nome: string;
      url: string;
      tamanhoBytes?: number;
      tipoMime?: string;
    };
    observacoes?: string;
  },
  arquivoComprovanteReal?: File | Blob
): Promise<ContaPagarItem> => {
  const conta = liquidarContaPagarComComprovante(params);

  const config = obterOneDriveConfigMatriz();
  if (config.conectado && config.accessToken) {
    try {
      const { uploadArquivoRealOneDrive, moverArquivoRealOneDrive } = await import('../services/oneDriveRealService');
      const mesPagamento = params.dataPagamento.split('-')[1] || conta.mesCompetencia;
      const anoPagamento = params.dataPagamento.split('-')[0] || conta.anoCompetencia;
      const pathDestino = obterPathOneDriveArquivosDigitais({
        ano: anoPagamento,
        mes: mesPagamento,
        unidadeNome: conta.unidadeNome,
        tipoConta: conta.tipoConta,
      });

      // 1. Upload do comprovante no OneDrive
      if (arquivoComprovanteReal && conta.arquivoComprovante) {
        const resComprovante = await uploadArquivoRealOneDrive({
          caminhoPasta: pathDestino,
          nomeArquivo: conta.arquivoComprovante.nome,
          arquivo: arquivoComprovanteReal,
        });

        conta.arquivoComprovante.oneDriveItemId = resComprovante.id;
        conta.arquivoComprovante.webUrl = resComprovante.webUrl;
        if (resComprovante.size) conta.arquivoComprovante.tamanhoBytes = resComprovante.size;
      }

      // 2. Se a conta original já tinha um arquivo no OneDrive, move para Arquivos Digitais
      if (conta.arquivoConta.oneDriveItemId) {
        const resMove = await moverArquivoRealOneDrive({
          itemId: conta.arquivoConta.oneDriveItemId,
          novoCaminhoPasta: pathDestino,
        });
        if (resMove.webUrl) conta.arquivoConta.webUrl = resMove.webUrl;
      }

      const lista = listarContasPagar();
      const index = lista.findIndex((c) => c.id === conta.id);
      if (index !== -1) {
        lista[index] = conta;
        salvarContasPagar(lista);
      }
    } catch (err) {
      console.warn('Operações no OneDrive real durante liquidação falharam:', err);
    }
  }

  return conta;
};

export const excluirContaPagar = (contaId: string): void => {
  const lista = listarContasPagar();
  const filtrada = lista.filter((c) => c.id !== contaId);
  salvarContasPagar(filtrada);
};

// ==================== DADOS DE EXEMPLO ====================
function gerarDadosExemploContas(): ContaPagarItem[] {
  const session = getSession();
  const matrizId = String(session?.matrizSlug || session?.matrizCodigo || 'matriz-padrao').trim();

  return [
    {
      id: 'cp-exemplo-1',
      matrizId,
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
      tipoConta: 'Energia',
      mesCompetencia: '09',
      anoCompetencia: '2026',
      dataVencimento: '2026-09-15',
      dataEmissao: '2026-09-01',
      valor: 485.5,
      status: 'PENDENTE',
      arquivoConta: {
        nome: '09.15 - ENERGIA - MATRIZ - R$ 485,50.pdf',
        url: '#',
        pathOneDrive: 'Depósito para pagamento/09 - Setembro/09.15 - ENERGIA - MATRIZ - R$ 485,50.pdf',
      },
      createdAt: '2026-09-01T10:00:00.000Z',
      updatedAt: '2026-09-01T10:00:00.000Z',
    },
    {
      id: 'cp-exemplo-2',
      matrizId,
      unidadeId: 'u-teixeira',
      unidadeNome: 'Teixeira',
      tipoConta: 'Internet / Telefonia',
      mesCompetencia: '09',
      anoCompetencia: '2026',
      dataVencimento: '2026-09-10',
      dataEmissao: '2026-09-01',
      valor: 199.9,
      status: 'PENDENTE',
      arquivoConta: {
        nome: '09.10 - INTERNET / TELEFONIA - TEIXEIRA - R$ 199,90.pdf',
        url: '#',
        pathOneDrive: 'Depósito para pagamento/09 - Setembro/09.10 - INTERNET / TELEFONIA - TEIXEIRA - R$ 199,90.pdf',
      },
      createdAt: '2026-09-01T10:00:00.000Z',
      updatedAt: '2026-09-01T10:00:00.000Z',
    },
    {
      id: 'cp-exemplo-3',
      matrizId,
      unidadeId: 'u-matriz',
      unidadeNome: 'Matriz',
      tipoConta: 'Aluguel',
      mesCompetencia: '08',
      anoCompetencia: '2026',
      dataVencimento: '2026-08-05',
      dataEmissao: '2026-08-01',
      dataPagamento: '2026-08-05',
      valor: 2500.0,
      valorPago: 2500.0,
      formaPagamento: 'PIX',
      status: 'PAGO',
      arquivoConta: {
        nome: '08.05 - ALUGUEL - MATRIZ - R$ 2.500,00.pdf',
        url: '#',
        pathOneDrive: 'Arquivos Digitais 2026/08 - Agosto/MATRIZ/ALUGUEL/08.05 - ALUGUEL - MATRIZ - R$ 2.500,00.pdf',
      },
      arquivoComprovante: {
        nome: '08.05 - COMPROVANTE - ALUGUEL - MATRIZ - R$ 2.500,00.pdf',
        url: '#',
        pathOneDrive: 'Arquivos Digitais 2026/08 - Agosto/MATRIZ/ALUGUEL/08.05 - COMPROVANTE - ALUGUEL - MATRIZ - R$ 2.500,00.pdf',
      },
      createdAt: '2026-08-01T10:00:00.000Z',
      updatedAt: '2026-08-05T14:30:00.000Z',
    },
  ];
}
