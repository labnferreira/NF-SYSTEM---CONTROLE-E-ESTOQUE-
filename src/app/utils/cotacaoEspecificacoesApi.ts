import type { CotacaoSubgrupo } from '../types/cotacao';
import { fetchSupabaseJson } from './supabaseResilience';

type CotacaoEspecificacoesResponse = {
  subgrupos: CotacaoSubgrupo[];
};

export const listarCotacaoEspecificacoesSubgrupos = async () => {
  const { data } = await fetchSupabaseJson<CotacaoEspecificacoesResponse>('/cotacao/especificacoes/subgrupos', undefined, {
    retries: 2,
  });

  return {
    subgrupos: Array.isArray(data?.subgrupos) ? data.subgrupos : [],
  };
};

export const anexarCotacaoEspecificacoesSubgrupos = async (subgrupos: CotacaoSubgrupo[]) => {
  const { data } = await fetchSupabaseJson<CotacaoEspecificacoesResponse>(
    '/cotacao/especificacoes/subgrupos',
    {
      method: 'POST',
      body: JSON.stringify({ subgrupos }),
    },
    { retries: 2 },
  );

  return {
    subgrupos: Array.isArray(data?.subgrupos) ? data.subgrupos : [],
  };
};

export const substituirCotacaoEspecificacoesSubgrupos = async (subgrupos: CotacaoSubgrupo[]) => {
  const { data } = await fetchSupabaseJson<CotacaoEspecificacoesResponse>(
    '/cotacao/especificacoes/subgrupos',
    {
      method: 'PUT',
      body: JSON.stringify({ subgrupos }),
    },
    { retries: 2 },
  );

  return {
    subgrupos: Array.isArray(data?.subgrupos) ? data.subgrupos : [],
  };
};
