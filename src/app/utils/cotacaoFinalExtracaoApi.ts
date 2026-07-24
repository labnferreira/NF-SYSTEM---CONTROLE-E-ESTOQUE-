import type { CotacaoFinalItemPreco } from '../types/cotacao';
import { fetchSupabaseJson } from './supabaseResilience';

type ExtrairCotacaoFinalComIaPayload = {
  textoExtraido: string;
  nomesEsperados?: string[];
};

type ExtrairCotacaoFinalComIaResponse = {
  itens: CotacaoFinalItemPreco[];
  provider: string;
  model: string;
  configured: boolean;
};

export const extrairCotacaoFinalComIa = async (payload: ExtrairCotacaoFinalComIaPayload) => {
  const { data } = await fetchSupabaseJson<ExtrairCotacaoFinalComIaResponse>(
    '/cotacao/final/extrair-itens',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { retries: 1 },
  );

  return {
    itens: Array.isArray(data?.itens) ? data.itens : [],
    provider: String(data?.provider || ''),
    model: String(data?.model || ''),
    configured: Boolean(data?.configured),
  };
};
