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
  palavrasChave?: string[] | string;
  updatedAt?: string;
};

/**
 * Normaliza palavras-chave em uma lista limpa de strings sem duplicatas
 */
export function normalizarPalavrasChave(valor: unknown): string[] {
  if (!valor) return [];
  const listaBruta: string[] = [];
  if (Array.isArray(valor)) {
    for (const item of valor) {
      if (typeof item === 'string') {
        item.split(/[,;\n]+/).forEach((parte) => listaBruta.push(parte.trim()));
      }
    }
  } else if (typeof valor === 'string') {
    valor.split(/[,;\n]+/).forEach((parte) => listaBruta.push(parte.trim()));
  }

  const vistas = new Set<string>();
  const resultado: string[] = [];
  for (const item of listaBruta) {
    const limpo = item.trim();
    const chave = limpo
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (limpo && !vistas.has(chave)) {
      vistas.add(chave);
      resultado.push(limpo);
    }
  }
  return resultado;
}

/**
 * Retorna as palavras-chave formatadas em string separada por vírgulas
 */
export function formatarPalavrasChaveString(palavras?: string[] | string): string {
  return normalizarPalavrasChave(palavras).join(', ');
}

/**
 * Avalia se um grupo atende a um determinado termo de pesquisa considerando nome,
 * descrição, classificação e todas as suas palavras-chave cadastradas
 */
export function matchGrupoComPalavrasChave(
  grupo: EstoqueGrupo | null | undefined,
  termoBusca?: string | null,
): boolean {
  if (!grupo) return false;
  const termoNorm = String(termoBusca || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!termoNorm) return true;

  const nomeNorm = String(grupo.nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (nomeNorm.includes(termoNorm)) return true;

  const descNorm = String(grupo.descricao || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (descNorm.includes(termoNorm)) return true;

  const classifNorm = String(grupo.classificacao || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (classifNorm.includes(termoNorm)) return true;

  const palavras = normalizarPalavrasChave(grupo.palavrasChave);
  return palavras.some((palavra) => {
    const palavraNorm = palavra
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return palavraNorm.includes(termoNorm) || termoNorm.includes(palavraNorm);
  });
}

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
