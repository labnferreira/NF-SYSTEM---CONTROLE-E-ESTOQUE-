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

export type GrupoUnificadoOrigem = {
  id: string;
  nome: string;
  unificadoEm?: string;
};

export type EstoqueGrupo = {
  id: string;
  nome: string;
  descricao?: string;
  classificacao?: string;
  padraoReferencia?: string;
  estoqueMinimo: number;
  unidade?: string;
  palavrasChave?: string[] | string;
  gruposUnificadosOrigem?: GrupoUnificadoOrigem[];
  updatedAt?: string;
};

export const UNIDADES_MEDIDA_ESTOQUE_PADRAO = [
  'UN',
  'ML',
  'L',
  'G',
  'KG',
  'AMP',
  'FA',
  'KT',
  'KIT',
  'CX',
  'PCT',
  'FR',
  'GL',
  'TUBO',
  'TB',
  'SER',
  'CJ',
  'FD',
  'PAR',
  'ROLO',
  'RL',
  'PC',
  'BL',
  'LT',
  'TESTE',
  'DOSE',
  'COMP',
] as const;

export const UNIDADES_MEDIDA_NOMES: Record<string, string> = {
  UN: 'Unidade',
  ML: 'Mililitro',
  L: 'Litro',
  G: 'Grama',
  KG: 'Quilo',
  AMP: 'Ampola',
  FA: 'Frasco-Ampola',
  KT: 'Kit',
  KIT: 'Kit',
  CX: 'Caixa',
  PCT: 'Pacote',
  FR: 'Frasco',
  GL: 'Galão',
  TUBO: 'Tubo',
  TB: 'Tubo',
  SER: 'Seringa',
  CJ: 'Conjunto',
  FD: 'Fardo',
  PAR: 'Par',
  ROLO: 'Rolo',
  RL: 'Rolo',
  PC: 'Peça',
  BL: 'Blister',
  LT: 'Lata',
  TESTE: 'Teste / Reação',
  DOSE: 'Dose',
  COMP: 'Comprimido',
};

export const UNIDADES_MEDIDA_OPCOES = UNIDADES_MEDIDA_ESTOQUE_PADRAO.map((sigla) => ({
  sigla,
  nome: UNIDADES_MEDIDA_NOMES[sigla] || sigla,
  label: `${sigla} - ${UNIDADES_MEDIDA_NOMES[sigla] || sigla}`,
}));

export function obterNomeUnidadeMedida(sigla?: string | null): string {
  if (!sigla) return '';
  const s = String(sigla).trim().toUpperCase();
  return UNIDADES_MEDIDA_NOMES[s] || s;
}

export function obterLabelUnidadeMedida(sigla?: string | null): string {
  if (!sigla) return '';
  const s = String(sigla).trim().toUpperCase();
  const nome = UNIDADES_MEDIDA_NOMES[s];
  return nome ? `${s} - ${nome}` : s;
}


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
 * Divide uma frase ou texto com várias palavras em uma lista de palavras-chave individuais limpas,
 * ignorando stopwords comuns (como "de", "para", "e", "com") e duplicatas.
 */
export function quebrarFraseEmPalavrasChave(texto: unknown): string[] {
  if (!texto) return [];
  const partes: string[] = [];
  if (Array.isArray(texto)) {
    for (const item of texto) {
      if (typeof item === 'string') {
        partes.push(...item.split(/[\s,;./\\|\-_+()\[\]{}'"`:?!=]+/));
      }
    }
  } else if (typeof texto === 'string') {
    partes.push(...texto.split(/[\s,;./\\|\-_+()\[\]{}'"`:?!=]+/));
  }

  const stopwords = new Set([
    'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos',
    'para', 'pra', 'com', 'por', 'sem', 'ou', 'e', 'a', 'o', 'as', 'os',
    'um', 'uma', 'uns', 'umas', 'que', 'se', 'ao', 'aos', 'pelo', 'pela',
  ]);

  const vistas = new Set<string>();
  const resultado: string[] = [];
  for (const parte of partes) {
    const limpo = parte.trim();
    if (!limpo || limpo.length <= 1) continue;
    const chave = limpo
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (stopwords.has(chave)) continue;
    if (!vistas.has(chave)) {
      vistas.add(chave);
      resultado.push(limpo);
    }
  }
  return resultado;
}

/**
 * Avalia se um grupo atende a um determinado termo de pesquisa considerando nome,
 * descrição, classificação e todas as suas palavras-chave cadastradas (sejam frases completas ou termos individuais)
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
  if (palavras.length === 0) return false;

  // 1. Match direto como substring (termo na palavra/frase cadastrada ou vice-versa)
  const matchDireto = palavras.some((palavra) => {
    const palavraNorm = palavra
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return palavraNorm.includes(termoNorm) || termoNorm.includes(palavraNorm);
  });
  if (matchDireto) return true;

  // 2. Match por tokens / palavras da busca e palavras do grupo (para frases completas)
  const tokensBusca = termoNorm
    .split(/[\s,;./\\|\-_+()\[\]{}'"`:?!=]+/)
    .filter((t) => t.length > 1);
  if (tokensBusca.length === 0) return false;

  // Extrai tokens de todas as palavras/frases cadastradas no grupo
  const tokensGrupo = new Set<string>();
  for (const palavra of palavras) {
    const pNorm = palavra
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    pNorm.split(/[\s,;./\\|\-_+()\[\]{}'"`:?!=]+/).forEach((tk) => {
      if (tk.length > 1) tokensGrupo.add(tk);
    });
  }

  // Verifica se todos os tokens da busca batem em algum token do grupo
  const todosTokensBatem = tokensBusca.every((tBusca) => {
    for (const tGrupo of tokensGrupo) {
      if (tGrupo.includes(tBusca) || tBusca.includes(tGrupo)) return true;
    }
    return false;
  });
  if (todosTokensBatem) return true;

  // Se o termo buscado for uma descrição ou nome de produto mais longo,
  // verifica se qualquer token chave do grupo (com 3+ letras) está contido no termo buscado
  for (const tGrupo of tokensGrupo) {
    if (tGrupo.length >= 3 && termoNorm.includes(tGrupo)) {
      return true;
    }
  }

  return false;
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

export const migrarGrupoEmSolicitacoes = async (payload: {
  grupoOrigemId: string;
  grupoOrigemNome: string;
  grupoDestinoId: string;
  grupoDestinoNome: string;
  grupoDestinoUnidade?: string;
}): Promise<{ ok: boolean; solicitacoesAtualizadas: number; itensAtualizados: number }> => {
  try {
    const { data } = await fetchSupabaseJson<any>(
      '/solicitacoes/migrar-grupo',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      { retries: 1 },
    );
    return {
      ok: Boolean(data?.ok),
      solicitacoesAtualizadas: Number(data?.solicitacoesAtualizadas || 0),
      itensAtualizados: Number(data?.itensAtualizados || 0),
    };
  } catch (err) {
    console.warn('Falha ao migrar grupo unificado nas solicitações no backend:', err);
    return { ok: false, solicitacoesAtualizadas: 0, itensAtualizados: 0 };
  }
};
