import {
  listarConfiguracoesEstoque,
  type EstoqueConfiguracao,
} from './estoqueConfiguracoesApi';
import {
  calcularResumoGrupos,
  type EstoqueGrupoResumo,
} from './estoqueGrupos';
import { fetchSupabaseJson } from './supabaseResilience';

export const NOTIFICACAO_SUPERVISOR_KEY = 'labstock.supervisor_notificacao_estoque_vista';

export type GrupoAbaixoDoMinimoResumo = EstoqueGrupoResumo & {
  qtdNecessariaCompra: number;
};

export type GruposAbaixoMinimoPorClassificacao = {
  classificacao: string;
  grupos: GrupoAbaixoDoMinimoResumo[];
  totalNecessarioCompra: number;
};

export type RelatorioEstoqueSupervisor = {
  totalGruposAbaixoDoMinimo: number;
  gruposPorClassificacao: GruposAbaixoMinimoPorClassificacao[];
  temGruposParaComprar: boolean;
};

/**
 * Identifica se um determinado nível organizacional corresponde a Supervisor de Vendas.
 * Trata variações de caixa alta/baixa, acentuação e pequenos espaçamentos.
 */
export const isSupervisorDeVendas = (nivel?: string | null): boolean => {
  if (!nivel || typeof nivel !== 'string') return false;
  const limpo = nivel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return (
    limpo === 'supervisor de vendas' ||
    limpo.includes('supervisor de vendas') ||
    limpo === 'supervisor vendas' ||
    limpo.includes('supervisor vendas') ||
    limpo === 'supervisora de vendas' ||
    limpo.includes('supervisora de vendas')
  );
};

export const foiNotificacaoSupervisorVista = (): boolean => {
  try {
    return sessionStorage.getItem(NOTIFICACAO_SUPERVISOR_KEY) === 'true';
  } catch {
    return false;
  }
};

export const marcarNotificacaoSupervisorComoVista = (): void => {
  try {
    sessionStorage.setItem(NOTIFICACAO_SUPERVISOR_KEY, 'true');
  } catch {
    // silencioso
  }
};

export const limparNotificacaoSupervisorVista = (): void => {
  try {
    sessionStorage.removeItem(NOTIFICACAO_SUPERVISOR_KEY);
  } catch {
    // silencioso
  }
};

/**
 * Calcula os grupos de cotação que estão abaixo do mínimo e agrupa por classificação.
 */
export const obterGruposAbaixoDoMinimo = (
  configuracao: EstoqueConfiguracao | null | undefined,
  produtos: any[],
): RelatorioEstoqueSupervisor => {
  const todosGrupos = calcularResumoGrupos(configuracao, produtos);

  const gruposAbaixo = todosGrupos
    .filter((g) => g.status === 'zerado' || g.status === 'baixo' || g.totalAtual < g.estoqueMinimo)
    .map((g) => {
      const deficit = Math.max(0, g.estoqueMinimo - g.totalAtual);
      const qtdNecessariaCompra = deficit > 0 ? deficit : 1;
      return {
        ...g,
        qtdNecessariaCompra,
      };
    });

  const mapClassificacao = new Map<string, GrupoAbaixoDoMinimoResumo[]>();

  for (const grupo of gruposAbaixo) {
    const classificacao =
      String(grupo.classificacao || grupo.categoria || '').trim() || 'Sem Classificação';
    const lista = mapClassificacao.get(classificacao) || [];
    lista.push(grupo);
    mapClassificacao.set(classificacao, lista);
  }

  const gruposPorClassificacao: GruposAbaixoMinimoPorClassificacao[] = Array.from(
    mapClassificacao.entries(),
  )
    .map(([classificacao, grupos]) => {
      const gruposOrdenados = grupos.sort((a, b) => {
        const prioridade = (st: string) => (st === 'zerado' ? 0 : 1);
        return prioridade(a.status) - prioridade(b.status) || a.nome.localeCompare(b.nome, 'pt-BR');
      });
      const totalNecessarioCompra = grupos.reduce((acc, curr) => acc + curr.qtdNecessariaCompra, 0);
      return {
        classificacao,
        grupos: gruposOrdenados,
        totalNecessarioCompra,
      };
    })
    .sort((a, b) => a.classificacao.localeCompare(b.classificacao, 'pt-BR'));

  return {
    totalGruposAbaixoDoMinimo: gruposAbaixo.length,
    gruposPorClassificacao,
    temGruposParaComprar: gruposAbaixo.length > 0,
  };
};

/**
 * Busca remotamente os dados de estoque e produtos e retorna o relatório consolidado de compras.
 */
export const carregarRelatorioEstoqueSupervisor = async (): Promise<RelatorioEstoqueSupervisor> => {
  try {
    const [{ configuracao }, { data }] = await Promise.all([
      listarConfiguracoesEstoque(),
      fetchSupabaseJson<{ produtos?: any[] }>('/produtos', undefined, { retries: 2 }),
    ]);

    const produtos = Array.isArray(data?.produtos) ? data.produtos : [];
    return obterGruposAbaixoDoMinimo(configuracao, produtos);
  } catch (error) {
    console.warn('Erro ao carregar relatório de estoque para o supervisor:', error);
    return {
      totalGruposAbaixoDoMinimo: 0,
      gruposPorClassificacao: [],
      temGruposParaComprar: false,
    };
  }
};
