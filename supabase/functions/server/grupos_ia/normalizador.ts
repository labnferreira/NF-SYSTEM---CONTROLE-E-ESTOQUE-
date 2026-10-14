// =============================================================================
//  Normalizador e Extrator de Atributos Discriminantes (grupos_ia)
// =============================================================================

export type AtributosProduto = {
  volumeMl?: number;
  calibre?: string;
  aditivo?: string;
  publico?: 'infantil' | 'adulto';
  cor?: string;
  tamanho?: 'P' | 'M' | 'G';
  tipoIdentificado?: string;
};

// Dicionário de abreviações e equivalências comuns no domínio farmacêutico e laboratorial
export const ABREVIACOES_LABORATORIAIS: Record<string, string> = {
  tr: 'teste rapido',
  sol: 'solucao',
  hip: 'hipodermica',
  vac: 'vacuo',
  vacuo: 'vacuo',
  ped: 'pediatrico',
  inf: 'infantil',
  ad: 'adulto',
  gluc: 'glicose',
  dext: 'dextrose',
  col: 'coletor',
  tub: 'tubo',
  ser: 'seringa',
  agulh: 'agulha',
  escalp: 'escalpe',
  citr: 'citrato',
  fluor: 'fluoreto',
  hepar: 'heparina',
  urin: 'urina',
  fezes: 'fezes',
  cx: 'caixa',
  fr: 'frasco',
  kt: 'kit',
  amp: 'ampola',
  perf: 'perfurocortante',
  // Bioquímica e Enzimas
  iffc: 'ifcc',
  asat: 'ast got tgo',
  got: 'tgo asat ast',
  tgo: 'got asat ast',
  alat: 'alt gpt tgp',
  gpt: 'tgp alat alt',
  tgp: 'gpt alat alt',
  fa: 'fosfatase alcalina',
  ggt: 'gama gt',
  cpk: 'creatina quinase ck',
  ck: 'creatina quinase cpk',
  ldh: 'lactato desidrogenase dhl',
  dhl: 'lactato desidrogenase ldh',
};

/**
 * Remove acentuação e caracteres especiais, convertendo para minúsculas
 */
export const removerAcentosELimpar = (texto: string): string =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Normaliza e expande abreviações técnicas da descrição do produto
 */
export const normalizarTextoProduto = (descricao: string): string => {
  const base = removerAcentosELimpar(descricao)
    .replace(/[\/\-_,;.:+()[\]{}'"`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = base.split(' ');
  const expandidos = tokens.map((token) => ABREVIACOES_LABORATORIAIS[token] || token);
  return expandidos.join(' ');
};

/**
 * Extrai atributos numéricos e discriminantes (volume, calibre, cor, etc.)
 */
export const extrairAtributosDiscriminantes = (descricao: string): AtributosProduto => {
  const limpo = removerAcentosELimpar(descricao);
  const atributos: AtributosProduto = {};

  // 1. Extração de Volume em ML (ex: 3ml, 5 ml, 10ml, 20ml, 300ml)
  const volMatch = limpo.match(/\b(\d+(?:[.,]\d+)?)\s*ml\b/i);
  if (volMatch) {
    const volNum = parseFloat(volMatch[1].replace(',', '.'));
    if (Number.isFinite(volNum)) {
      atributos.volumeMl = volNum;
    }
  }

  // 2. Extração de Calibre (ex: 23g, 25g, 21g, 25x0.6, 25x0,7)
  const calibreMatch = limpo.match(/\b(\d{2}\s*g|\d{2}\s*x\s*0[.,]\d+)\b/i);
  if (calibreMatch) {
    atributos.calibre = calibreMatch[1].replace(/\s+/g, '').replace(',', '.').toUpperCase();
  }

  // 3. Aditivo / tipo de tubo
  if (/\bedta\b/i.test(limpo)) atributos.aditivo = 'EDTA';
  else if (/\bcitrato\b/i.test(limpo)) atributos.aditivo = 'Citrato';
  else if (/\bfluoreto\b/i.test(limpo)) atributos.aditivo = 'Fluoreto';
  else if (/\bheparina\b/i.test(limpo)) atributos.aditivo = 'Heparina';
  else if (/\bsoro\b/i.test(limpo)) atributos.aditivo = 'Soro';
  else if (/\btrace\b/i.test(limpo)) atributos.aditivo = 'Trace';
  else if (/\bsalivete\b|\bcortisol\b/i.test(limpo)) atributos.aditivo = 'Cortisol Salivete';

  // 4. Público (infantil x adulto)
  if (/\b(infantil|pediatrico|ped|inf)\b/i.test(limpo)) {
    atributos.publico = 'infantil';
  } else if (/\badulto\b/i.test(limpo)) {
    atributos.publico = 'adulto';
  }

  // 5. Cor de tampa ou tinta
  if (/\bazul\b/i.test(limpo)) atributos.cor = 'azul';
  else if (/\bamarel[ao]\b/i.test(limpo)) atributos.cor = 'amarela';
  else if (/\bpret[ao]\b/i.test(limpo)) atributos.cor = 'preto';
  else if (/\bmagenta\b/i.test(limpo)) atributos.cor = 'magenta';

  // 6. Tamanho (P, M, G)
  const tamMatch = limpo.match(/\b(tamanho\s+|tam\s+)?([pmg])\b/i);
  if (tamMatch && /sacola|luva|certificado/i.test(limpo)) {
    atributos.tamanho = tamMatch[2].toUpperCase() as 'P' | 'M' | 'G';
  }

  return atributos;
};

/**
 * Avalia se há conflito estrito de atributo entre um produto e um grupo
 * Exemplo: se o produto possui explicitamente 5ml e o grupo é "Seringa 3 ml", retorna TRUE (conflito rígido).
 */
export const temConflitoEstritoAtributo = (
  atributosProduto: AtributosProduto,
  nomeGrupo: string
): boolean => {
  const grupoLimpo = removerAcentosELimpar(nomeGrupo);

  // Conflito de volume em seringas/coletores
  if (atributosProduto.volumeMl !== undefined) {
    const volGrupoMatch = grupoLimpo.match(/\b(\d+(?:[.,]\d+)?)\s*ml\b/i);
    if (volGrupoMatch) {
      const volGrupoNum = parseFloat(volGrupoMatch[1].replace(',', '.'));
      if (Number.isFinite(volGrupoNum) && volGrupoNum !== atributosProduto.volumeMl) {
        return true; // Conflito: ex: 5ml != 3ml
      }
    }
  }

  // Conflito de calibre em agulhas/escalpes
  if (atributosProduto.calibre) {
    const calibreGrupoMatch = grupoLimpo.match(/\b(\d{2}\s*g)\b/i);
    if (calibreGrupoMatch) {
      const calibreGrupo = calibreGrupoMatch[1].replace(/\s+/g, '').toUpperCase();
      if (atributosProduto.calibre.endsWith('G') && calibreGrupo !== atributosProduto.calibre) {
        return true; // Conflito: ex: 25G != 23G
      }
    }
  }

  // Conflito de aditivo em tubos
  if (atributosProduto.aditivo && /tubo/i.test(grupoLimpo)) {
    const aditivosConhecidos = ['edta', 'citrato', 'fluoreto', 'heparina', 'soro', 'trace'];
    for (const aditivo of aditivosConhecidos) {
      if (grupoLimpo.includes(aditivo) && removerAcentosELimpar(atributosProduto.aditivo) !== aditivo) {
        return true; // Conflito: ex: Citrato != EDTA
      }
    }
  }

  // Conflito infantil vs adulto
  if (atributosProduto.publico === 'infantil' && grupoLimpo.includes('adulto')) {
    return true;
  }
  if (atributosProduto.publico === 'adulto' && (grupoLimpo.includes('infantil') || grupoLimpo.includes('pediatrico'))) {
    return true;
  }

  // Conflito de cor em tintas
  if (atributosProduto.cor && /tinta/i.test(grupoLimpo)) {
    const cores = ['azul', 'amarela', 'preto', 'magenta'];
    for (const cor of cores) {
      if (grupoLimpo.includes(cor) && atributosProduto.cor !== cor) {
        return true;
      }
    }
  }

  return false;
};
