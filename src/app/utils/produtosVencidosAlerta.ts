import { hasModuleAccess } from './accessControl';
import type { Session } from './session';
import { fetchSupabaseJson } from './supabaseResilience';
import { parseValidade } from './validade';

export const NOTIFICACAO_PRODUTOS_VENCIDOS_KEY = 'labstock.notificacao_produtos_vencidos_vista';

export type ProdutoVencidoAlertaItem = {
  id: string;
  codigo: string;
  nome: string;
  classificacao?: string;
  lote?: string;
  validade?: string;
  qtdDisponivel: number;
  unidade?: string;
};

export type RelatorioProdutosVencidosMatriz = {
  totalProdutosVencidos: number;
  produtos: ProdutoVencidoAlertaItem[];
  temProdutosVencidos: boolean;
  autorizado: boolean;
};

export const podeReceberAlertaProdutosVencidosMatriz = (
  session: Session | null,
  canManageStockFromServer?: boolean,
): boolean => {
  if (!session) return false;
  if (session.role === 'unidade') return false;

  const temAcessoHistoricoMatriz = hasModuleAccess(session, 'estoque', 'read');
  if (!temAcessoHistoricoMatriz) return false;

  const podeDarBaixaEstoque =
    hasModuleAccess(session, 'estoque', 'write') ||
    Boolean(session.permissions?.manageStock) ||
    Boolean(canManageStockFromServer);

  return podeDarBaixaEstoque;
};

export const foiNotificacaoProdutosVencidosVista = (): boolean => {
  try {
    return sessionStorage.getItem(NOTIFICACAO_PRODUTOS_VENCIDOS_KEY) === 'true';
  } catch {
    return false;
  }
};

export const marcarNotificacaoProdutosVencidosComoVista = (): void => {
  try {
    sessionStorage.setItem(NOTIFICACAO_PRODUTOS_VENCIDOS_KEY, 'true');
  } catch {
    // silencioso
  }
};

export const limparNotificacaoProdutosVencidosVista = (): void => {
  try {
    sessionStorage.removeItem(NOTIFICACAO_PRODUTOS_VENCIDOS_KEY);
  } catch {
    // silencioso
  }
};

export const obterProdutosVencidosEmEstoque = (
  produtos: any[],
  agoraMs: number = Date.now(),
): Omit<RelatorioProdutosVencidosMatriz, 'autorizado'> => {
  const vencidos: ProdutoVencidoAlertaItem[] = [];

  for (const p of produtos || []) {
    if (!p || !p.id) continue;
    const qtdDisponivel = Number(p.qtdDisponivel || 0) || 0;
    if (qtdDisponivel <= 0) continue;

    const venc = parseValidade(p.validade);
    if (!venc) continue;

    const diffDias = (venc.getTime() - agoraMs) / (1000 * 60 * 60 * 24);
    if (diffDias < 0) {
      vencidos.push({
        id: String(p.id),
        codigo: String(p.codigo || ''),
        nome: String(p.nome || 'Produto sem nome'),
        classificacao: p.classificacao ? String(p.classificacao) : undefined,
        lote: p.lote ? String(p.lote) : undefined,
        validade: p.validade ? String(p.validade) : undefined,
        qtdDisponivel,
        unidade: p.unidade ? String(p.unidade) : 'UN',
      });
    }
  }

  vencidos.sort((a, b) => {
    const va = parseValidade(a.validade)?.getTime() ?? 0;
    const vb = parseValidade(b.validade)?.getTime() ?? 0;
    return va - vb || a.nome.localeCompare(b.nome, 'pt-BR');
  });

  return {
    totalProdutosVencidos: vencidos.length,
    produtos: vencidos,
    temProdutosVencidos: vencidos.length > 0,
  };
};

export const carregarRelatorioProdutosVencidosMatriz = async (
  session: Session | null,
): Promise<RelatorioProdutosVencidosMatriz> => {
  const vazio: RelatorioProdutosVencidosMatriz = {
    totalProdutosVencidos: 0,
    produtos: [],
    temProdutosVencidos: false,
    autorizado: false,
  };

  if (!session || session.role === 'unidade' || !hasModuleAccess(session, 'estoque', 'read')) {
    return vazio;
  }

  try {
    const { data } = await fetchSupabaseJson<any>('/produtos', undefined, {
      retries: 1,
      timeoutMs: 8_000,
    });
    const canManageStockServer =
      data?.permissions?.canManageStock !== undefined ? Boolean(data.permissions.canManageStock) : undefined;

    if (!podeReceberAlertaProdutosVencidosMatriz(session, canManageStockServer)) {
      return vazio;
    }

    const produtosServidor = Array.isArray(data?.produtos) ? data.produtos : [];
    const resumo = obterProdutosVencidosEmEstoque(produtosServidor);
    return {
      ...resumo,
      autorizado: true,
    };
  } catch (err) {
    console.warn('[produtosVencidosAlerta] Não foi possível carregar produtos vencidos:', err);
    return vazio;
  }
};
