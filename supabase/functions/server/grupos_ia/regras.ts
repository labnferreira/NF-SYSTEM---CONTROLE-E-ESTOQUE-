// =============================================================================
//  Motor de Regras, Atributos e Pontuação Lexical (grupos_ia)
// =============================================================================

import {
  AtributosProduto,
  extrairAtributosDiscriminantes,
  normalizarTextoProduto,
  removerAcentosELimpar,
  temConflitoEstritoAtributo,
} from './normalizador.ts';

export type GrupoCandidato = {
  id: string;
  nome: string;
  descricao?: string;
  classificacao?: string;
  palavrasChave?: string[] | string;
};

export type ResultadoScoreGrupo = {
  grupoId: string;
  score: number; // 0.0 a 1.0
  confianca: number;
  motivos: string[];
  atributosDetectados: AtributosProduto;
};

// Mapeamento de famílias NCM para grupos de estoque compatíveis
const NCM_FAMILIAS: Record<string, string[]> = {
  '9018': ['seringa', 'agulha', 'escalpe', 'lanceta', 'coletor', 'conector'],
  '3822': ['tubo', 'kit', 'teste', 'reagente', 'dextrose', 'lactose', 'mif'],
  '4818': ['papel', 'toalha', 'higienico'],
  '3923': ['sacola', 'copo', 'envelope', 'frasco'],
  '3926': ['caixa perfurocortante', 'coletor'],
  '4015': ['luva'],
  '6307': ['mascara'],
  '3215': ['tinta'],
  '3401': ['sabao', 'detergente'],
  '3402': ['desinfetante', 'limpeza'],
};

/**
 * Stopwords genéricas que não discriminam produtos
 */
const STOPWORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos',
  'para', 'com', 'por', 'sem', 'ou', 'e', 'a', 'o', 'as', 'os',
  'um', 'uma', 'uns', 'umas', 'c', 'ref', 'tipo', 'marca', 'un', 'cx',
]);

/**
 * Calcula a pontuação de compatibilidade de um produto com um grupo de estoque
 */
export const pontuarCompatibilidadeGrupo = (
  descricaoOriginal: string,
  grupo: GrupoCandidato,
  ncm?: string
): ResultadoScoreGrupo => {
  const atributos = extrairAtributosDiscriminantes(descricaoOriginal);
  const nomeGrupoLimpo = removerAcentosELimpar(grupo.nome);
  const descricaoExpandida = normalizarTextoProduto(descricaoOriginal);

  // 1. Verificação de conflito estrito de atributos
  // Se o produto possui um atributo incompatível (ex: 5ml x 3ml), elimina sumariamente
  if (temConflitoEstritoAtributo(atributos, grupo.nome)) {
    return {
      grupoId: grupo.id,
      score: 0,
      confianca: 0,
      motivos: ['Conflito estrito de atributo discriminante'],
      atributosDetectados: atributos,
    };
  }

  const motivos: string[] = [];
  let scoreBruto = 0;

  // 2. Bônus por correspondência de atributos
  if (atributos.volumeMl !== undefined) {
    const volGrupoRegex = new RegExp(`\\b${atributos.volumeMl}\\s*ml\\b`, 'i');
    if (volGrupoRegex.test(nomeGrupoLimpo)) {
      scoreBruto += 0.35;
      motivos.push(`Volume compatível (${atributos.volumeMl}ml)`);
    }
  }

  if (atributos.calibre) {
    const calibreGrupoRegex = new RegExp(`\\b${atributos.calibre}\\b`, 'i');
    if (calibreGrupoRegex.test(nomeGrupoLimpo.toUpperCase())) {
      scoreBruto += 0.35;
      motivos.push(`Calibre compatível (${atributos.calibre})`);
    }
  }

  if (atributos.aditivo) {
    if (nomeGrupoLimpo.includes(removerAcentosELimpar(atributos.aditivo))) {
      scoreBruto += 0.40;
      motivos.push(`Aditivo de tubo compatível (${atributos.aditivo})`);
    }
  }

  if (atributos.publico) {
    if (nomeGrupoLimpo.includes(atributos.publico)) {
      scoreBruto += 0.25;
      motivos.push(`Público compatível (${atributos.publico})`);
    }
  }

  if (atributos.cor) {
    if (nomeGrupoLimpo.includes(atributos.cor)) {
      scoreBruto += 0.35;
      motivos.push(`Cor compatível (${atributos.cor})`);
    }
  }

  // 3. Decomposição estrutural do nome do grupo (hífens, parênteses, barras)
  // Caso comum: grupo "TGO - GOT (ASAT) IFFC" e na nota fiscal vem apenas "GOT (ASAT) IFCC..."
  const segmentosGrupo = grupo.nome
    .split(/[-/|;:()]+/)
    .map((s) => removerAcentosELimpar(s).trim())
    .filter((s) => s.length >= 3 && !STOPWORDS.has(s));

  for (const seg of segmentosGrupo) {
    if (descricaoExpandida.includes(seg)) {
      scoreBruto += 0.55;
      motivos.push(`Segmento do grupo contido na nota: "${seg}"`);
      break;
    }
  }

  // Verifica subfrases de 2 palavras do grupo presentes na descrição da nota
  const palavrasNomeGrupo = nomeGrupoLimpo.split(/\s+/).filter((p) => p.length >= 3 && !STOPWORDS.has(p));
  for (let i = 0; i < palavrasNomeGrupo.length - 1; i += 1) {
    const bigrama = `${palavrasNomeGrupo[i]} ${palavrasNomeGrupo[i + 1]}`;
    if (descricaoExpandida.includes(bigrama)) {
      scoreBruto += 0.60;
      motivos.push(`Expressão composta encontrada: "${bigrama}"`);
      break;
    }
  }

  // 4. Similaridade lexical de tokens
  const tokensDescricao = new Set(
    descricaoExpandida.split(/\s+/).filter((t) => t.length > 2 && !STOPWORDS.has(t))
  );

  const tokensGrupo = new Set(
    removerAcentosELimpar(`${grupo.nome} ${grupo.descricao || ''}`)
      .split(/\s+/)
      .filter((t) => t.length > 2 && !STOPWORDS.has(t))
  );

  let tokensEmComum = 0;
  for (const token of tokensGrupo) {
    if (tokensDescricao.has(token)) {
      tokensEmComum += 1;
    }
  }

  if (tokensGrupo.size > 0) {
    const ratioTokens = tokensEmComum / tokensGrupo.size;
    scoreBruto += ratioTokens * 0.45;
    if (ratioTokens > 0.5) {
      motivos.push(`Correspondência de termos principais (${tokensEmComum}/${tokensGrupo.size})`);
    }
  }

  // 5. Verificação das palavras-chave cadastradas no grupo (PESO DECISIVO)
  // Se o gestor cadastrou palavras-chaves (ex: GOT, ASAT, GPT, ALAT, AVL9180),
  // a presença da palavra-chave na nota é evidência direta de alta confiança.
  if (grupo.palavrasChave) {
    const tags = Array.isArray(grupo.palavrasChave)
      ? grupo.palavrasChave
      : String(grupo.palavrasChave).split(/[,;\n]+/);

    for (const tag of tags) {
      const tagLimpa = removerAcentosELimpar(tag).trim();
      if (!tagLimpa || tagLimpa.length < 2) continue;

      // Match exato de palavra ou contida
      const regexTag = new RegExp(`(^|\\s|[\\-_/()])${tagLimpa}($|\\s|[\\-_/()])`, 'i');
      if (regexTag.test(descricaoOriginal) || descricaoExpandida.includes(tagLimpa)) {
        scoreBruto += 0.65;
        motivos.push(`Palavra-chave cadastrada encontrada: "${tag.trim()}"`);
        break;
      }
    }
  }

  // 6. Verificação de compatibilidade de NCM
  const ncm4 = String(ncm || '').trim().slice(0, 4);
  if (ncm4 && NCM_FAMILIAS[ncm4]) {
    const familias = NCM_FAMILIAS[ncm4];
    const compativel = familias.some((f) => nomeGrupoLimpo.includes(f));
    if (compativel) {
      scoreBruto += 0.15;
      motivos.push(`NCM ${ncm4} compatível com a família do grupo`);
    }
  }

  // Normalização do score final para [0.0, 1.0]
  const scoreFinal = Math.min(1.0, Math.max(0.0, scoreBruto));
  const confianca = Math.round(scoreFinal * 100) / 100;

  return {
    grupoId: grupo.id,
    score: scoreFinal,
    confianca,
    motivos,
    atributosDetectados: atributos,
  };
};

/**
 * Avalia uma lista de grupos candidatos e retorna os melhores classificados
 */
export const rankearGruposPorRegras = (
  descricaoOriginal: string,
  grupos: GrupoCandidato[],
  ncm?: string
): ResultadoScoreGrupo[] => {
  const resultados = grupos.map((g) => pontuarCompatibilidadeGrupo(descricaoOriginal, g, ncm));
  return resultados.sort((a, b) => b.score - a.score);
};
