import { fetchSupabaseJson } from './supabaseResilience';

export type EstoqueHistoricoItem = {
  id?: string;
  codigo?: string;
  nome?: string;
  classificacao?: string;
  quantidade?: number;
  unidade?: string;
  lote?: string;
  validade?: string;
  quantidadeAnterior?: number;
  quantidadeAtual?: number;
};

export type EstoqueHistoricoEvento = {
  id?: string;
  type: string;
  at: string;
  scope?: 'matriz' | 'unidade';
  unidadeSlug?: string;
  fornecedor?: string;
  totalProdutos?: number;
  totalItensConsolidado?: number;
  origem?: 'inventario' | 'edicao_lote';
  movimento?: 'entrada' | 'saida' | 'ajuste' | 'transferencia';
  produtoId?: string;
  quantidade?: number;
  quantidadeAnterior?: number;
  quantidadeAtual?: number;
  justificativa?: string;
  itens?: EstoqueHistoricoItem[];
  actor?: {
    role?: string;
    name?: string;
    email?: string;
  } | null;
};

export type EstoqueHistoricoAuditPayload = {
  type: 'entrada' | 'movimentacao' | 'inventario';
  totalProdutos?: number;
  totalItensConsolidado?: number;
  fornecedor?: string;
  origem?: 'inventario' | 'edicao_lote';
  movimento?: 'entrada' | 'saida' | 'ajuste' | 'transferencia';
  produtoId?: string;
  quantidade?: number;
  quantidadeAnterior?: number;
  quantidadeAtual?: number;
  justificativa?: string;
  itens: EstoqueHistoricoItem[];
};

export const listarHistoricoEstoque = async (unidadeSlug?: string) => {
  const path = unidadeSlug
    ? `/estoque-unidade/${encodeURIComponent(unidadeSlug)}/historico`
    : '/estoque-historico';
  const { data } = await fetchSupabaseJson<any>(path, undefined, { retries: 2 });
  return Array.isArray(data?.eventos) ? (data.eventos as EstoqueHistoricoEvento[]) : [];
};
