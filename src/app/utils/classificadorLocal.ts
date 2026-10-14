// =============================================================================
//  Classificador Local Resiliente (Frontend Fallback)
//  Garante que mesmo offline ou sem backend, os grupos sejam puxados via regras,
//  atributos discriminantes e palavras-chave cadastradas no estoque.
// =============================================================================

import type { EstoqueGrupo } from './estoqueConfiguracoesApi';
import type { SugestaoGrupoItem, ItemParaSugerir } from '../services/iaGruposService';

const removerAcentosELimpar = (texto?: string | null): string => {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Extrai atributos críticos da descrição do item
 */
const extrairAtributos = (texto: string) => {
  const limpo = removerAcentosELimpar(texto);
  const atributos: {
    volume?: string;
    calibre?: string;
    aditivo?: string;
  } = {};

  const matchVol = limpo.match(/\b(\d+(?:[.,]\d+)?)\s*(ML|L|G|MG|MCG)\b/);
  if (matchVol) {
    atributos.volume = `${matchVol[1].replace(',', '.')}${matchVol[2]}`;
  }

  const matchCal = limpo.match(/\b(\d{2})\s*G\b/) || limpo.match(/\b(\d{2}(?:[.,]\d+)?)\s*X\s*(\d+(?:[.,]\d+)?)\b/);
  if (matchCal) {
    atributos.calibre = matchCal[0].replace(/\s+/g, '');
  }

  if (limpo.includes('EDTA') || limpo.includes('ROXO')) atributos.aditivo = 'EDTA';
  else if (limpo.includes('CITRATO') || limpo.includes('AZUL')) atributos.aditivo = 'CITRATO';
  else if (limpo.includes('HEPARINA') || limpo.includes('VERDE')) atributos.aditivo = 'HEPARINA';
  else if (limpo.includes('FLUORETO') || limpo.includes('CINZA')) atributos.aditivo = 'FLUORETO';
  else if (limpo.includes('SORO') || limpo.includes('VERMELHO') || limpo.includes('AMARELO')) atributos.aditivo = 'SORO';

  return atributos;
};

/**
 * Classifica localmente um item contra os grupos disponíveis no catálogo
 */
export const classificarItemLocalmente = (
  item: ItemParaSugerir,
  grupos: EstoqueGrupo[]
): SugestaoGrupoItem => {
  const descLimpa = removerAcentosELimpar(item.xProd);
  const tokensDesc = new Set(descLimpa.split(' ').filter((t) => t.length >= 3));
  const attrsItem = extrairAtributos(item.xProd);

  let melhorGrupo: EstoqueGrupo | null = null;
  let melhorScore = 0;
  let justificativa = 'Correspondência por palavras-chave locais';
  const candidatosComScore: Array<{ grupo: EstoqueGrupo; score: number }> = [];

  for (const grupo of grupos || []) {
    let score = 0;
    const nomeLimpo = removerAcentosELimpar(grupo.nome);
    const tokensGrupo = nomeLimpo.split(' ').filter((t) => t.length >= 3);
    const attrsGrupo = extrairAtributos(`${grupo.nome} ${grupo.descricao || ''} ${grupo.padraoReferencia || ''}`);

    // Conflito estrito de atributos (ex.: seringa 5ml vs grupo 3ml)
    if (attrsItem.volume && attrsGrupo.volume && attrsItem.volume !== attrsGrupo.volume) {
      continue;
    }
    if (attrsItem.calibre && attrsGrupo.calibre && attrsItem.calibre !== attrsGrupo.calibre) {
      continue;
    }

    // 1. Match direto de nome exato ou contido
    if (nomeLimpo && descLimpa.includes(nomeLimpo)) {
      score += 0.95;
      justificativa = `Nome completo do grupo "${grupo.nome}" contido na descrição`;
    }

    // 2. Decomposição estrutural do nome do grupo (hífens, parênteses, barras)
    // Atende o caso em que o grupo tem mais de uma palavra e o nome na nota só vem depois
    // Exemplo: Grupo "TGO - GOT (ASAT) IFFC" e na nota fiscal "GOT (ASAT) IFCC mod."
    const segmentosGrupo = grupo.nome
      .split(/[-/|;:()]+/)
      .map((s) => removerAcentosELimpar(s).trim())
      .filter((s) => s.length >= 3);

    for (const seg of segmentosGrupo) {
      if (descLimpa.includes(seg)) {
        score += 0.88;
        justificativa = `Termo do grupo "${seg}" identificado na descrição da nota`;
        break;
      }
    }

    // Subfrases consecutivas de 2 palavras do grupo (bigramas)
    const palavrasGrupo = nomeLimpo.split(/\s+/).filter((p) => p.length >= 3);
    for (let i = 0; i < palavrasGrupo.length - 1; i += 1) {
      const bigrama = `${palavrasGrupo[i]} ${palavrasGrupo[i + 1]}`;
      if (descLimpa.includes(bigrama)) {
        score += 0.90;
        justificativa = `Expressão "${bigrama}" encontrada na descrição da nota`;
        break;
      }
    }

    // 3. Palavras-chave cadastradas no grupo (PESO DECISIVO)
    // Se o gestor cadastrou palavras-chaves (ex: GOT, ASAT, GPT, ALAT, AVL9180),
    // a presença da palavra-chave na nota garante alta confiança
    const palavrasChave = Array.isArray(grupo.palavrasChave) ? grupo.palavrasChave : [];
    for (const kw of palavrasChave) {
      const kwLimpa = removerAcentosELimpar(kw).trim();
      if (!kwLimpa || kwLimpa.length < 2) continue;

      const regexKw = new RegExp(`(^|\\s|[\\-_/()])${kwLimpa}($|\\s|[\\-_/()])`, 'i');
      if (regexKw.test(item.xProd) || descLimpa.includes(kwLimpa)) {
        score += 0.92;
        justificativa = `Palavra-chave cadastrada "${kw.trim()}" identificada na nota`;
        break;
      }
    }

    // 4. Coincidência proporcional de tokens significativos
    let tokensCoincidentes = 0;
    for (const t of tokensGrupo) {
      if (tokensDesc.has(t)) tokensCoincidentes += 1;
    }
    if (tokensGrupo.length > 0) {
      score += (tokensCoincidentes / tokensGrupo.length) * 0.40;
    }

    // 5. Bônus por atributo coincidente
    if (attrsItem.volume && attrsGrupo.volume && attrsItem.volume === attrsGrupo.volume) {
      score += 0.20;
    }
    if (attrsItem.calibre && attrsGrupo.calibre && attrsItem.calibre === attrsGrupo.calibre) {
      score += 0.20;
    }

    // 6. Padrão de referência
    const refLimpa = removerAcentosELimpar(grupo.padraoReferencia);
    if (refLimpa && descLimpa.includes(refLimpa)) {
      score += 0.40;
    }

    if (score > 0.40) {
      candidatosComScore.push({ grupo, score: Math.min(score, 0.98) });
    }

    if (score > melhorScore) {
      melhorScore = score;
      melhorGrupo = grupo;
    }
  }

  // Ordena top 3 candidatos
  candidatosComScore.sort((a, b) => b.score - a.score);
  const top3 = candidatosComScore.slice(0, 3).map((c) => ({
    grupoId: c.grupo.id,
    nome: c.grupo.nome,
    confianca: Math.round(c.score * 100) / 100,
  }));

  const confiancaFinal = Math.min(melhorScore, 0.98);

  if (melhorGrupo && confiancaFinal >= 0.80) {
    return {
      idx: item.idx,
      grupoId: melhorGrupo.id,
      nomeGrupo: melhorGrupo.nome,
      confianca: confiancaFinal,
      faixa: confiancaFinal >= 0.88 ? 'auto' : 'sugestao',
      camada: 'lexical',
      top3,
      justificativa,
    };
  }

  if (melhorGrupo && confiancaFinal >= 0.50) {
    return {
      idx: item.idx,
      grupoId: melhorGrupo.id,
      nomeGrupo: melhorGrupo.nome,
      confianca: confiancaFinal,
      faixa: 'sugestao',
      camada: 'lexical',
      top3,
      justificativa: `Similaridade moderada com o grupo "${melhorGrupo.nome}"`,
    };
  }

  return {
    idx: item.idx,
    confianca: 0,
    faixa: 'revisao',
    camada: 'lexical',
    top3: [],
    justificativa: 'Nenhum grupo com similaridade suficiente encontrado',
  };
};

/**
 * Classifica uma lista de itens localmente
 */
export const classificarItensLocalmente = (
  itens: ItemParaSugerir[],
  grupos: EstoqueGrupo[]
): SugestaoGrupoItem[] => {
  return itens.map((item) => classificarItemLocalmente(item, grupos));
};
