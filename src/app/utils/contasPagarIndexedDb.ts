/**
 * Armazenamento Local Permanente de Arquivos de Contas a Pagar via IndexedDB.
 * Permite salvar Blobs e Files de boletos e comprovantes sem o limite de 5MB do localStorage,
 * garantindo retenção permanente dos documentos mesmo após reload (F5) ou limpeza de cache volátil.
 */

import { ContaPagarItem } from '../types/contasPagar';

const DB_NAME = 'financeiro_contas_pagar_db';
const DB_VERSION = 1;
const STORE_ARQUIVOS = 'arquivos';

interface RegistroArquivoDb {
  key: string; // `${contaId}:${tipo}`
  contaId: string;
  tipo: 'conta' | 'comprovante';
  blob: Blob;
  nome: string;
  mimeType: string;
  tamanhoBytes: number;
  updatedAt: string;
  permanente?: boolean;
}

let dbInstancePromise: Promise<IDBDatabase | null> | null = null;

const abrirBancoIndexedDb = (): Promise<IDBDatabase | null> => {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  if (dbInstancePromise) {
    return dbInstancePromise;
  }

  dbInstancePromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_ARQUIVOS)) {
          const store = db.createObjectStore(STORE_ARQUIVOS, { keyPath: 'key' });
          store.createIndex('contaId', 'contaId', { unique: false });
          store.createIndex('tipo', 'tipo', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        resolve(db);
      };

      request.onerror = (err) => {
        console.warn('Falha ao abrir IndexedDB de contas a pagar:', err);
        resolve(null);
      };
    } catch (err) {
      console.warn('Erro ao inicializar IndexedDB:', err);
      resolve(null);
    }
  });

  return dbInstancePromise;
};

/**
 * Salva um arquivo binário (File ou Blob) no IndexedDB associado à conta e tipo
 */
export const salvarArquivoIndexedDb = async (
  contaId: string,
  tipo: 'conta' | 'comprovante',
  arquivo: Blob | File,
  nomeArquivo: string,
  permanente?: boolean
): Promise<boolean> => {
  if (!contaId || !arquivo) return false;
  try {
    const db = await abrirBancoIndexedDb();
    if (!db) return false;

    return new Promise((resolve) => {
      const transaction = db.transaction([STORE_ARQUIVOS], 'readwrite');
      const store = transaction.objectStore(STORE_ARQUIVOS);

      const registro: RegistroArquivoDb = {
        key: `${contaId}:${tipo}`,
        contaId,
        tipo,
        blob: arquivo,
        nome: nomeArquivo || (arquivo instanceof File ? arquivo.name : `${tipo}.pdf`),
        mimeType: arquivo.type || 'application/pdf',
        tamanhoBytes: arquivo.size,
        updatedAt: new Date().toISOString(),
        permanente: permanente ?? (tipo === 'comprovante'),
      };

      const putReq = store.put(registro);
      putReq.onsuccess = () => resolve(true);
      putReq.onerror = () => resolve(false);
    });
  } catch (err) {
    console.warn('Falha ao salvar arquivo no IndexedDB:', err);
    return false;
  }
};

/**
 * Recupera o Blob binário e metadados salvos no IndexedDB
 */
export const obterArquivoIndexedDb = async (
  contaId: string,
  tipo: 'conta' | 'comprovante'
): Promise<{ blob: Blob; nome: string; mimeType: string } | null> => {
  if (!contaId) return null;
  try {
    const db = await abrirBancoIndexedDb();
    if (!db) return null;

    return new Promise((resolve) => {
      const transaction = db.transaction([STORE_ARQUIVOS], 'readonly');
      const store = transaction.objectStore(STORE_ARQUIVOS);
      const getReq = store.get(`${contaId}:${tipo}`);

      getReq.onsuccess = () => {
        const result = getReq.result as RegistroArquivoDb | undefined;
        if (result && result.blob) {
          resolve({
            blob: result.blob,
            nome: result.nome,
            mimeType: result.mimeType,
          });
        } else {
          resolve(null);
        }
      };

      getReq.onerror = () => resolve(null);
    });
  } catch (err) {
    console.warn('Falha ao obter arquivo do IndexedDB:', err);
    return null;
  }
};

/**
 * Gera uma URL navegável válida (Blob URL) a partir do arquivo persistido no IndexedDB
 */
export const obterUrlArquivoIndexedDb = async (
  contaId: string,
  tipo: 'conta' | 'comprovante'
): Promise<string | null> => {
  const item = await obterArquivoIndexedDb(contaId, tipo);
  if (!item || !item.blob) return null;

  try {
    if (typeof window !== 'undefined' && window.URL && window.URL.createObjectURL) {
      return URL.createObjectURL(item.blob);
    }
  } catch (err) {
    console.warn('Erro ao gerar ObjectURL do IndexedDB:', err);
  }
  return null;
};

/**
 * Remove os arquivos transitórios de uma conta no IndexedDB (ao excluir conta pendente).
 * Se o arquivo for comprovante ou estiver marcado como permanente, é preservado no cofre.
 */
export const removerArquivosIndexedDb = async (contaId: string, forcarRemoverComprovante = false): Promise<boolean> => {
  if (!contaId) return false;
  try {
    const db = await abrirBancoIndexedDb();
    if (!db) return false;

    return new Promise((resolve) => {
      const transaction = db.transaction([STORE_ARQUIVOS], 'readwrite');
      const store = transaction.objectStore(STORE_ARQUIVOS);

      store.delete(`${contaId}:conta`);
      if (forcarRemoverComprovante) {
        store.delete(`${contaId}:comprovante`);
      }

      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
};

/**
 * Limpa arquivos transitórios no IndexedDB, preservando rigorosamente comprovantes e arquivos permanentes.
 */
export const limparTodosArquivosIndexedDb = async (preservarPermanentes = true): Promise<boolean> => {
  try {
    const db = await abrirBancoIndexedDb();
    if (!db) return false;

    if (!preservarPermanentes) {
      return new Promise((resolve) => {
        const transaction = db.transaction([STORE_ARQUIVOS], 'readwrite');
        const store = transaction.objectStore(STORE_ARQUIVOS);
        const clearReq = store.clear();
        clearReq.onsuccess = () => resolve(true);
        clearReq.onerror = () => resolve(false);
      });
    }

    // Preserva comprovantes e registros permanentes
    return new Promise((resolve) => {
      const transaction = db.transaction([STORE_ARQUIVOS], 'readwrite');
      const store = transaction.objectStore(STORE_ARQUIVOS);
      const req = store.openCursor();

      req.onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue>).result;
        if (cursor) {
          const item = cursor.value as RegistroArquivoDb;
          if (!item.permanente && item.tipo !== 'comprovante') {
            cursor.delete();
          }
          cursor.continue();
        } else {
          resolve(true);
        }
      };
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
};

/**
 * Converte de forma segura uma string DataURL em um Blob binário
 */
export const dataUrlParaBlob = (dataUrl: string): Blob | null => {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch {
    return null;
  }
};

/**
 * Restaura e hidrata as URLs dos arquivos de uma lista de contas a pagar
 * caso estejam vazias, inválidas ('#') ou de sessões expiradas
 */
export const hidratarUrlsContasComIndexedDb = async (
  contas: ContaPagarItem[]
): Promise<ContaPagarItem[]> => {
  if (!Array.isArray(contas) || contas.length === 0) return contas;
  if (typeof window === 'undefined' || !window.indexedDB) return contas;

  const atualizadas: ContaPagarItem[] = [];

  for (const c of contas) {
    let itemAtualizado = { ...c };

    // 1. Verifica arquivo da conta (boleto/fatura)
    const urlConta = itemAtualizado.arquivoConta?.url;
    const precisaRestaurarConta =
      !urlConta || urlConta === '#' || urlConta.startsWith('#') || urlConta.startsWith('blob:');

    if (precisaRestaurarConta) {
      const arquivoDb = await obterArquivoIndexedDb(c.id, 'conta');
      if (arquivoDb?.blob) {
        try {
          const novaUrl = URL.createObjectURL(arquivoDb.blob);
          itemAtualizado = {
            ...itemAtualizado,
            arquivoConta: {
              ...itemAtualizado.arquivoConta,
              url: novaUrl,
              tamanhoBytes: arquivoDb.blob.size,
            },
          };
        } catch {}
      }
    } else if (urlConta && urlConta.startsWith('data:')) {
      // Valida e armazena cópia binária no IndexedDB para acesso ultra veloz e economia de memória
      void obterArquivoIndexedDb(c.id, 'conta').then((existente) => {
        if (!existente) {
          const blob = dataUrlParaBlob(urlConta);
          if (blob) {
            void salvarArquivoIndexedDb(c.id, 'conta', blob, itemAtualizado.arquivoConta?.nome || 'conta.pdf');
          }
        }
      }).catch(() => {});
    }

    // 2. Verifica arquivo do comprovante
    if (itemAtualizado.arquivoComprovante) {
      const urlComp = itemAtualizado.arquivoComprovante?.url;
      const precisaRestaurarComp =
        !urlComp || urlComp === '#' || urlComp.startsWith('#') || urlComp.startsWith('blob:');

      if (precisaRestaurarComp) {
        const compDb = await obterArquivoIndexedDb(c.id, 'comprovante');
        if (compDb?.blob) {
          try {
            const novaUrlComp = URL.createObjectURL(compDb.blob);
            itemAtualizado = {
              ...itemAtualizado,
              arquivoComprovante: {
                ...itemAtualizado.arquivoComprovante,
                url: novaUrlComp,
                tamanhoBytes: compDb.blob.size,
              },
            };
          } catch {}
        }
      } else if (urlComp && urlComp.startsWith('data:')) {
        void obterArquivoIndexedDb(c.id, 'comprovante').then((existente) => {
          if (!existente) {
            const blob = dataUrlParaBlob(urlComp);
            if (blob) {
              void salvarArquivoIndexedDb(c.id, 'comprovante', blob, itemAtualizado.arquivoComprovante?.nome || 'comprovante.pdf');
            }
          }
        }).catch(() => {});
      }
    }

    atualizadas.push(itemAtualizado);
  }

  return atualizadas;
};

