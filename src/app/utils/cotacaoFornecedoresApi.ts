import { fetchSupabaseJson } from './supabaseResilience';

export type PadraoFabricanteLayout =
  | 'sufixo_hifen'
  | 'coluna_isolada'
  | 'rotulo_explicito'
  | 'parenteses'
  | 'auto';

export type CotacaoFornecedorPdfLayout = {
  amostraNomeArquivo?: string;
  padraoFabricante?: PadraoFabricanteLayout;
  ordemColunas?: string[];
  delimitador?: 'espaco_duplo' | 'tab' | 'hifen' | 'barra' | 'pipe' | 'auto';
  formatoQtdUnitario?: 'c_barra' | 'testes' | 'un' | 'auto';
  termosIgnorar?: string[];
  treinadoEm?: string;
};

export type CotacaoFornecedor = {
  id: string;
  nome: string;
  cnpj: string;
  responsavel: string;
  telefone: string;
  email: string;
  observacoes: string;
  grupoIds: string[];
  layoutPdfConfig?: CotacaoFornecedorPdfLayout | null;
  createdAt?: string;
  updatedAt?: string;
};

export type CotacaoFornecedoresResponse = {
  fornecedores: CotacaoFornecedor[];
  permissions: {
    canManageStock: boolean;
  };
};

export type SalvarCotacaoFornecedorPayload = {
  nome: string;
  cnpj: string;
  responsavel: string;
  telefone: string;
  email: string;
  observacoes: string;
  grupoIds: string[];
  layoutPdfConfig?: CotacaoFornecedorPdfLayout | null;
};

export const listarCotacaoFornecedores = async () => {
  const { data } = await fetchSupabaseJson<CotacaoFornecedoresResponse>('/cotacao/fornecedores', undefined, { retries: 2 });
  return {
    fornecedores: Array.isArray(data?.fornecedores) ? data.fornecedores : [],
    permissions: {
      canManageStock: Boolean(data?.permissions?.canManageStock),
    },
  };
};

export const criarCotacaoFornecedor = async (payload: SalvarCotacaoFornecedorPayload) => {
  const { data } = await fetchSupabaseJson<CotacaoFornecedoresResponse & { fornecedor?: CotacaoFornecedor }>(
    '/cotacao/fornecedores',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { retries: 2 },
  );
  return {
    fornecedor: (data?.fornecedor || null) as CotacaoFornecedor | null,
    fornecedores: Array.isArray(data?.fornecedores) ? data.fornecedores : [],
    permissions: {
      canManageStock: Boolean(data?.permissions?.canManageStock),
    },
  };
};

export const atualizarCotacaoFornecedor = async (id: string, payload: SalvarCotacaoFornecedorPayload) => {
  const { data } = await fetchSupabaseJson<CotacaoFornecedoresResponse & { fornecedor?: CotacaoFornecedor }>(
    `/cotacao/fornecedores/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    { retries: 2 },
  );
  return {
    fornecedor: (data?.fornecedor || null) as CotacaoFornecedor | null,
    fornecedores: Array.isArray(data?.fornecedores) ? data.fornecedores : [],
    permissions: {
      canManageStock: Boolean(data?.permissions?.canManageStock),
    },
  };
};

export const excluirCotacaoFornecedor = async (id: string) => {
  const { data } = await fetchSupabaseJson<CotacaoFornecedoresResponse>(
    `/cotacao/fornecedores/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
    { retries: 2 },
  );
  return {
    fornecedores: Array.isArray(data?.fornecedores) ? data.fornecedores : [],
    permissions: {
      canManageStock: Boolean(data?.permissions?.canManageStock),
    },
  };
};
