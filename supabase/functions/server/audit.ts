import { createKvStore, KvStore } from "./kv_store.tsx";
import { Principal } from "./authz.ts";

export type StockAuditItem = {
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

export type AuditEvent =
  | { type: "access_denied"; path: string; method: string; reason: string; actor: Principal | null }
  | { type: "matriz_criada"; matrizSlug: string; email: string; actor?: Principal | null }
  | { type: "matriz_atualizada_pelo_gestor"; matrizSlug: string; campos: string[]; actor?: Principal | null }
  | { type: "matriz_excluida"; matrizSlug: string; projectRef?: string; actor?: Principal | null }
  | { type: "laboratorio_convite_criado"; email: string; token: string; actor?: Principal | null }
  | { type: "laboratorio_convite_enviado"; email: string; token: string; actor?: Principal | null }
  | { type: "laboratorio_convite_envio_falhou"; email: string; token: string; error?: any; actor?: Principal | null }
  | { type: "terceiro_convite_criado"; email: string; unidadeSlug?: string; actor?: Principal | null }
  | { type: "terceiro_convite_enviado"; email: string; unidadeSlug?: string; actor?: Principal | null }
  | { type: "terceiro_convite_concluido"; email: string; unidadeSlug?: string; matrizSlug: string; username?: string; actor?: Principal | null }
  | { type: "usuario_permissao_estoque_atualizada"; email: string; manageStock: boolean; actor?: Principal | null }
  | { type: "usuario_permissoes_atualizadas"; email: string; manageStock?: boolean; organizationalLevel?: string; actor?: Principal | null }
  | { type: "usuario_senha_redefinida_gestor"; email: string; actor?: Principal | null }
  | { type: "usuario_excluido"; email: string; actor?: Principal | null }
  | { type: "usuario_link_reset_senha_solicitado"; matrizSlug: string; gestorEmail: string; actor?: Principal | null | { role?: string; email?: string; name?: string } }
  | { type: "matriz_senha_temporaria_gerada"; matrizSlug: string; gestorEmail: string; actor?: Principal | null }
  | { type: "matriz_link_reset_senha_criado"; matrizSlug: string; gestorEmail: string; actor?: Principal | null }
  | { type: "matriz_link_reset_senha_enviado"; matrizSlug: string; gestorEmail: string; actor?: Principal | null }
  | { type: "matriz_link_reset_senha_concluido"; matrizSlug: string; gestorEmail: string; actor?: Principal | null }
  | { type: "unidade_criada"; unidadeSlug: string; email?: string; actor?: Principal | null }
  | { type: "unidade_atualizada"; unidadeSlug: string; actor?: Principal | null }
  | { type: "unidade_excluida"; unidadeSlug: string; actor?: Principal | null }
  | { type: "usuario_unidade_criado"; unidadeSlug?: string; email: string; actor?: Principal | null }
  | { type: "estoque_catalogo_salvo"; matrizSlug: string; itens: number; grupos: number; classificacoes: number; actor?: Principal | null }
  | { type: "estoque_configuracoes_salvas"; unidadeSlug: string; itens: number; actor?: Principal | null }
  | {
      type: "estoque_entrada_registrada";
      scope: "matriz" | "unidade";
      unidadeSlug?: string;
      totalProdutos: number;
      totalItensConsolidado?: number;
      fornecedor?: string;
      verificadoServidor?: boolean;
      itens: StockAuditItem[];
      actor?: Principal | null;
    }
  | {
      type: "estoque_movimentacao_registrada";
      scope: "matriz" | "unidade";
      unidadeSlug?: string;
      movimento: "entrada" | "saida" | "ajuste" | "transferencia";
      produtoId: string;
      quantidade: number;
      quantidadeAnterior: number;
      quantidadeAtual: number;
      verificadoServidor?: boolean;
      justificativa?: string;
      itens: StockAuditItem[];
      actor?: Principal | null;
    }
  | {
      type: "estoque_lote_atualizado";
      scope: "matriz" | "unidade";
      unidadeSlug?: string;
      origem: "inventario" | "edicao_lote";
      totalProdutos: number;
      itens: StockAuditItem[];
      actor?: Principal | null;
    }
  | {
      type: "estoque_produto_excluido";
      scope: "matriz" | "unidade";
      unidadeSlug?: string;
      produtoId: string;
      itens: StockAuditItem[];
      actor?: Principal | null;
    }
  | { type: "cotacao_fornecedor_criado"; matrizSlug: string; fornecedorId: string; nome: string; grupos: number; actor?: Principal | null }
  | { type: "cotacao_fornecedor_atualizado"; matrizSlug: string; fornecedorId: string; nome: string; grupos: number; actor?: Principal | null }
  | { type: "cotacao_fornecedor_excluido"; matrizSlug: string; fornecedorId: string; nome: string; actor?: Principal | null }
  | { type: "cotacao_especificacoes_subgrupos_anexados"; matrizSlug: string; subgrupos: number; actor?: Principal | null }
  | { type: "cotacao_especificacoes_subgrupos_substituidos"; matrizSlug: string; subgrupos: number; actor?: Principal | null }
  | { type: "cotacao_numeracao_reservada"; matrizSlug: string; quantidade: number; ultimoNumero?: string; actor?: Principal | null }
  | { type: "solicitacao_criada"; solicitacaoId: string; unidadeSlug: string; actor?: Principal | null; itens: number }
  | { type: "solicitacao_status"; solicitacaoId: string; from: string; to: string; actor?: Principal | null }
  | { type: "solicitacao_enviada"; solicitacaoId: string; unidadeSlug: string; actor?: Principal | null; itens: number }
  | {
      type: "solicitacoes_grupo_migrado";
      grupoOrigemId: string;
      grupoOrigemNome: string;
      grupoDestinoId: string;
      grupoDestinoNome: string;
      solicitacoesAtualizadas: number;
      itensAtualizados: number;
      actor?: Principal | null;
    };

const hub = createKvStore();

export const writeAudit = async (event: AuditEvent, store?: KvStore) => {
  const id = crypto.randomUUID();
  const key = `audit:${new Date().toISOString()}:${id}`;
  await (store ?? hub).set(key, { ...event, id, at: new Date().toISOString() });
};
