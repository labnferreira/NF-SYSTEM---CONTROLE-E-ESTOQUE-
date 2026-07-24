import { normalizarNumeroCotacao } from './cotacaoNumero';
import { getSession } from './session';
import { fetchSupabaseJson, SupabaseApiError } from './supabaseResilience';

type ReservarNumerosCotacaoResponse = {
  ok?: boolean;
  numeros?: string[];
  ultimoNumero?: string;
  proximoNumero?: number;
};

const COTACAO_NUMERACAO_FALLBACK_STORAGE_KEY = 'cotacao.pdf.numeracao.fallback';

const isNotFoundError = (error: unknown) =>
  error instanceof SupabaseApiError ? error.status === 404 : error instanceof Error && /\b404\b|not found/i.test(error.message);

const getFallbackStorageKey = () => {
  const session = getSession();
  const scope = String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
  return `${COTACAO_NUMERACAO_FALLBACK_STORAGE_KEY}:${scope}`;
};

const reservarNumerosCotacaoFallback = (quantidade: number) => {
  const storageKey = getFallbackStorageKey();
  const quantidadeSegura = Math.max(1, Math.trunc(Number(quantidade) || 0));
  let nextNumero = 1;

  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : null;
    const valorAtual = Number(parsed?.nextNumero);
    if (Number.isFinite(valorAtual) && valorAtual > 0) nextNumero = valorAtual;
  } catch {
    nextNumero = 1;
  }

  const numeros = Array.from({ length: quantidadeSegura }, (_, index) => normalizarNumeroCotacao(nextNumero + index));

  try {
    localStorage.setItem(storageKey, JSON.stringify({ nextNumero: nextNumero + quantidadeSegura }));
  } catch {
    return numeros;
  }

  return numeros;
};

export const reservarNumerosCotacao = async (quantidade: number) => {
  const quantidadeSegura = Math.max(1, Math.trunc(Number(quantidade) || 0));
  try {
    const { data } = await fetchSupabaseJson<ReservarNumerosCotacaoResponse>(
      '/cotacao/pdfs/numeracao/reservar',
      {
        method: 'POST',
        body: JSON.stringify({ quantidade: quantidadeSegura }),
      },
      { retries: 2 },
    );

    const numeros = Array.isArray(data?.numeros) ? data.numeros.map((item) => normalizarNumeroCotacao(item)) : [];
    if (numeros.length !== quantidadeSegura) {
      throw new Error('A numeração automática da cotação retornou uma quantidade inválida de registros.');
    }

    return numeros;
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    return reservarNumerosCotacaoFallback(quantidadeSegura);
  }
};
