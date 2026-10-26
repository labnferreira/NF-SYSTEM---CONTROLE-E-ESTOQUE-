/**
 * Lista estrita e imutável das 20 unidades oficiais da Matriz.
 * Qualquer variação tipográfica, caixa alta/baixa, erro de digitação ou alias
 * deve ser mapeado exclusivamente para uma destas 20 unidades.
 */
export const UNIDADES_OFICIAIS = [
  'Brejinho',
  'Cacimba de Areia',
  'Catingueira',
  'Conceição',
  'Condado',
  'DETRAN',
  'Jatobá',
  'Matriz',
  'PM Areia de Baraúna',
  'PM Brejinho',
  'PM Salgadinho',
  'Rodoshoping',
  'S. José de Espinharas',
  'S. José do Sabugi',
  'Santa Terezinha',
  'São José do Egito',
  'Serra Negra',
  'Teixeira',
  'Tuparetama',
  'Vista Serrana',
] as const;

export type UnidadeOficial = (typeof UNIDADES_OFICIAIS)[number];

const normalizarTexto = (str: string) =>
  String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Mapeia qualquer variação de nome de unidade (ex.: "CACImba de Areia", "Jatobááá",
 * "sta Terezinha", "Vista serrana", "MATRIZ", "Casa", "Desterro") para a sua
 * respectiva unidade oficial única entre as 20 unidades da matriz.
 * Se o nome for de uma unidade nova cadastrada em Configuração, preserva o nome da unidade.
 */
export function normalizarNomeUnidade(
  nome?: string | null,
  descricao?: string | null,
  fallback = 'Matriz',
  unidadesCadastradas?: string[],
): string {
  const raw = String(nome || '').trim();
  const desc = normalizarTexto(String(descricao || ''));
  const norm = normalizarTexto(raw).replace(/^(unidade|posto|laboratorio)\s+/g, '');

  if (!norm && !desc) return fallback;

  // 0. Se fornecidas unidades cadastradas em configuração, tenta correspondência direta nelas primeiro
  if (unidadesCadastradas && unidadesCadastradas.length > 0) {
    const matchCadastrada = unidadesCadastradas.find(
      (u) => normalizarTexto(u) === norm || normalizarTexto(u) === normalizarTexto(raw),
    );
    if (matchCadastrada) return matchCadastrada;
  }

  // 1. Regras por radical de nome das 20 unidades oficiais legadas
  if (norm.includes('cacimba')) return 'Cacimba de Areia';
  if (norm.includes('catingueira')) return 'Catingueira';
  if (norm.includes('conceicao')) return 'Conceição';
  if (norm.includes('condado')) return 'Condado';
  if (norm.includes('detran')) return 'DETRAN';
  if (norm.includes('jatob')) return 'Jatobá';
  if (norm.includes('rodo') || norm.includes('shopping')) return 'Rodoshoping';
  if (norm.includes('salgadinho')) return 'PM Salgadinho';
  if (norm.includes('espinharas')) return 'S. José de Espinharas';
  if (norm.includes('sabugi')) return 'S. José do Sabugi';
  if (norm.includes('egito')) return 'São José do Egito';
  if (norm.includes('terezinha') || norm.includes('teresinha')) return 'Santa Terezinha';
  if (norm.includes('serra negra') || norm.includes('serranegra')) return 'Serra Negra';
  if (norm.includes('vista serrana') || norm.includes('vistaserrana') || (norm.includes('vista') && norm.includes('serrana')))
    return 'Vista Serrana';
  if (norm.includes('pm brejinho')) return 'PM Brejinho';
  if (norm.includes('brejinho')) return 'Brejinho';
  if (norm.includes('barauna') || norm.includes('areia')) return 'PM Areia de Baraúna';
  if (norm.includes('teixeira') || norm.includes('desterro')) return 'Teixeira';
  if (norm.includes('tuparetama')) return 'Tuparetama';
  if (norm.includes('gertrudes')) return 'Matriz';
  if (
    norm.includes('matriz') ||
    norm.includes('patos') ||
    norm.includes('nferreira') ||
    norm.includes('multipel') ||
    norm.includes('casa')
  ) {
    return 'Matriz';
  }

  // 2. Análise por descrição se fornecida
  if (desc) {
    if (unidadesCadastradas && unidadesCadastradas.length > 0) {
      const matchDesc = unidadesCadastradas.find((u) => desc.includes(normalizarTexto(u)));
      if (matchDesc) return matchDesc;
    }
    if (desc.includes('cacimba')) return 'Cacimba de Areia';
    if (desc.includes('catingueira')) return 'Catingueira';
    if (desc.includes('conceicao')) return 'Conceição';
    if (desc.includes('condado')) return 'Condado';
    if (desc.includes('detran')) return 'DETRAN';
    if (desc.includes('jatoba')) return 'Jatobá';
    if (desc.includes('rodo')) return 'Rodoshoping';
    if (desc.includes('espinharas')) return 'S. José de Espinharas';
    if (desc.includes('sabugi')) return 'S. José do Sabugi';
    if (desc.includes('egito')) return 'São José do Egito';
    if (desc.includes('teixeira')) return 'Teixeira';
    if (desc.includes('terezinha')) return 'Santa Terezinha';
    if (desc.includes('brejinho')) return 'Brejinho';
    if (desc.includes('tuparetama')) return 'Tuparetama';
  }

  // 3. Busca exata ou insensível na lista oficial
  const matchOficial = UNIDADES_OFICIAIS.find(
    (u) => normalizarTexto(u) === norm,
  );
  if (matchOficial) return matchOficial;

  // 4. Se o nome original foi informado e não corresponde aos termos da matriz nem das 20 legadas,
  // preserva o próprio nome informado (garantindo que novas unidades cadastradas em Configuração não sejam descartadas)
  if (raw) return raw;

  return fallback;
}

/**
 * Deduplica estritamente uma lista de nomes de unidades, mapeando todas as duplicatas
 * conhecidas para a sua unidade oficial e preservando novas unidades cadastradas.
 */
export function deduplicarUnidades(
  lista?: (string | null | undefined)[],
  unidadesCadastradas?: string[],
): string[] {
  if (!lista || lista.length === 0) {
    return [...UNIDADES_OFICIAIS];
  }

  const set = new Set<string>();
  for (const item of lista) {
    if (!item) continue;
    const trimmed = String(item).trim();
    if (!trimmed) continue;
    const oficial = normalizarNomeUnidade(trimmed, undefined, trimmed, unidadesCadastradas);
    if (oficial) {
      set.add(oficial);
    }
  }

  return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
