import { fetchSupabaseJson } from './supabaseResilience';
import { mergeGruposPadrao } from './estoqueGruposPadrao';

export type EstoqueConfiguracaoItem = {
  id: string;
  codigo: string;
  produto: string;
  classificacao: string;
  apresentacao: string;
  categoria: string;
  unidade: string;
  fornecedor: string;
  localizacao: string;
  qtd: number;
  qtdPorApresentacao: number;
  unidadesPorConteudo: string;
  observacoes: string;
  grupoId?: string;
  updatedAt?: string;
};

export type EstoqueGrupo = {
  id: string;
  nome: string;
  descricao?: string;
  classificacao?: string;
  padraoReferencia?: string;
  estoqueMinimo: number;
  updatedAt?: string;
};

export type EstoqueConfiguracao = {
  matrizSlug: string;
  updatedAt?: string | null;
  itens: EstoqueConfiguracaoItem[];
  grupos: EstoqueGrupo[];
  classificacoes: string[];
};

const withMergedGrupos = (configuracao: EstoqueConfiguracao | null) => {
  if (!configuracao) return null;
  // Apenas se a configuração for nova e nunca foi salva inicializamos os grupos padrão
  if (!configuracao.updatedAt && (!configuracao.grupos || configuracao.grupos.length === 0)) {
    return {
      ...configuracao,
      grupos: mergeGruposPadrao([]),
    };
  }
  return configuracao;
};

export const listarConfiguracoesEstoque = async () => {
  const { data } = await fetchSupabaseJson<any>('/estoque-configuracoes', undefined, { retries: 2 });
  return {
    configuracao: withMergedGrupos((data?.configuracao || null) as EstoqueConfiguracao | null),
    permissions: {
      canManageStock: Boolean(data?.permissions?.canManageStock),
    },
  };
};

export const salvarConfiguracoesEstoque = async (
  itens: EstoqueConfiguracaoItem[],
  grupos: EstoqueGrupo[],
  classificacoes: string[],
) => {
  const { data } = await fetchSupabaseJson<any>('/estoque-configuracoes', {
    method: 'PUT',
    body: JSON.stringify({ itens, grupos, classificacoes }),
  }, { retries: 2 });
  return {
    configuracao: withMergedGrupos((data?.configuracao || null) as EstoqueConfiguracao | null),
    permissions: {
      canManageStock: Boolean(data?.permissions?.canManageStock),
    },
  };
};
