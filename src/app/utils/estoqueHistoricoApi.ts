import { fetchSupabaseJson } from './supabaseResilience';

export type EstoqueHistoricoItem = {
  id?: string;
  codigo?: string;
  nome?: string;
  classificacao?: string;
  quantidade?: number;
  quantidadeEstoque?: number;
  unidade?: string;
  lote?: string;
  validade?: string;
  quantidadeAnterior?: number;
  quantidadeAtual?: number;
  saldoConfirmado?: number;
  verificadoServidor?: boolean;
  idAnterior?: string;
  codigoAnterior?: string;
  loteAnterior?: string;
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
  verificadoServidor?: boolean;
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

export const normalizarItensHistorico = (itensRaw: any): EstoqueHistoricoItem[] => {
  if (!itensRaw) return [];

  // Se já for array
  if (Array.isArray(itensRaw)) {
    return itensRaw.flatMap((it) => {
      if (!it) return [];
      if (typeof it === 'string') {
        const trimmed = it.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            return normalizarItensHistorico(JSON.parse(trimmed));
          } catch {
            return [{ nome: trimmed }];
          }
        }
        return [{ nome: trimmed }];
      }
      if (typeof it === 'object') {
        return [{
          id: it.id ? String(it.id) : undefined,
          codigo: it.codigo ? String(it.codigo) : (it.code ? String(it.code) : undefined),
          nome: it.nome ? String(it.nome) : (it.produto || it.descricao || it.name ? String(it.produto || it.descricao || it.name) : undefined),
          classificacao: it.classificacao ? String(it.classificacao) : undefined,
          quantidade: typeof it.quantidade === 'number' ? it.quantidade : (Number(it.quantidade) || (Number(it.qtdDisponivel) || undefined)),
          quantidadeEstoque: typeof it.quantidadeEstoque === 'number' ? it.quantidadeEstoque : (Number(it.quantidadeEstoque) || undefined),
          unidade: it.unidade ? String(it.unidade) : undefined,
          lote: it.lote ? String(it.lote) : undefined,
          validade: it.validade ? String(it.validade) : undefined,
          quantidadeAnterior: typeof it.quantidadeAnterior === 'number' ? it.quantidadeAnterior : (Number(it.quantidadeAnterior) || undefined),
          quantidadeAtual: typeof it.quantidadeAtual === 'number' ? it.quantidadeAtual : (Number(it.quantidadeAtual) || undefined),
          saldoConfirmado: typeof it.saldoConfirmado === 'number' ? it.saldoConfirmado : (Number(it.saldoConfirmado) || undefined),
          verificadoServidor: Boolean(it.verificadoServidor),
          idAnterior: it.idAnterior ? String(it.idAnterior) : undefined,
          codigoAnterior: it.codigoAnterior ? String(it.codigoAnterior) : undefined,
          loteAnterior: it.loteAnterior ? String(it.loteAnterior) : undefined,
        }];
      }
      return [{ nome: String(it) }];
    });
  }

  // Se for string
  if (typeof itensRaw === 'string') {
    const trimmed = itensRaw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        return normalizarItensHistorico(parsed);
      } catch {
        return [{ nome: trimmed }];
      }
    }
    return [{ nome: trimmed }];
  }

  // Se for objeto não-array
  if (typeof itensRaw === 'object') {
    if (Array.isArray(itensRaw.itens)) {
      return normalizarItensHistorico(itensRaw.itens);
    }
    const values = Object.values(itensRaw);
    if (values.length > 0 && typeof values[0] === 'object') {
      return normalizarItensHistorico(values);
    }
    if (itensRaw.nome || itensRaw.codigo || itensRaw.produto) {
      return [{
        id: itensRaw.id ? String(itensRaw.id) : undefined,
        codigo: itensRaw.codigo ? String(itensRaw.codigo) : undefined,
        nome: itensRaw.nome ? String(itensRaw.nome) : (itensRaw.produto ? String(itensRaw.produto) : undefined),
        classificacao: itensRaw.classificacao ? String(itensRaw.classificacao) : undefined,
        quantidade: typeof itensRaw.quantidade === 'number' ? itensRaw.quantidade : undefined,
        unidade: itensRaw.unidade ? String(itensRaw.unidade) : undefined,
        lote: itensRaw.lote ? String(itensRaw.lote) : undefined,
        validade: itensRaw.validade ? String(itensRaw.validade) : undefined,
      }];
    }
  }

  return [];
};

export const listarHistoricoEstoque = async (unidadeSlug?: string) => {
  const path = unidadeSlug
    ? `/estoque-unidade/${encodeURIComponent(unidadeSlug)}/historico`
    : '/estoque-historico';
  const { data } = await fetchSupabaseJson<any>(path, undefined, { retries: 2 });
  const eventos = Array.isArray(data?.eventos) ? (data.eventos as EstoqueHistoricoEvento[]) : [];
  return eventos.map((ev) => ({
    ...ev,
    itens: normalizarItensHistorico(ev.itens),
  }));
};

