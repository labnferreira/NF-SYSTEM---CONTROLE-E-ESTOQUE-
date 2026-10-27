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

function contemTermo(textoNorm: string, termoNorm: string): boolean {
  if (!textoNorm || !termoNorm) return false;
  const escaped = termoNorm.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const pattern = escaped.replace(/\s+/g, '\\s+');
  const regex = new RegExp(`(?:^|[^a-z0-9])${pattern}(?:[^a-z0-9]|$)`, 'i');
  return regex.test(textoNorm);
}

/**
 * Varre um texto (como nome/descrição de uma despesa) procurando referências
 * a nomes de unidades cadastradas ou oficiais da matriz, sem considerar acentos
 * ou maiúsculas/minúsculas.
 * Se encontrar, retorna o nome oficial ou cadastrado exato da unidade.
 */
export function detectarUnidadeDeTexto(
  texto?: string | null,
  unidadesDisponiveis?: string[],
): string | null {
  const rawText = String(texto || '').trim();
  if (!rawText) return null;

  const descNorm = normalizarTexto(rawText);
  if (!descNorm) return null;

  // 1. Unidades cadastradas em Configuração (se fornecidas)
  // Ordenadas por comprimento decrescente do nome normalizado para testar nomes mais específicos primeiro
  if (unidadesDisponiveis && unidadesDisponiveis.length > 0) {
    const cadastradasOrdenadas = [...unidadesDisponiveis]
      .filter((u): u is string => Boolean(u && typeof u === 'string' && u.trim()))
      .sort((a, b) => normalizarTexto(b).length - normalizarTexto(a).length);

    for (const u of cadastradasOrdenadas) {
      const uNorm = normalizarTexto(u);
      if (!uNorm) continue;
      if (contemTermo(descNorm, uNorm)) {
        return u;
      }
      // Se tiver prefixo tipo "Unidade X", "Posto X", "Filial X", tenta o radical
      const semPrefixo = uNorm.replace(/^(unidade|posto|laboratorio|filial)\s+/g, '').trim();
      if (semPrefixo && semPrefixo.length >= 3 && contemTermo(descNorm, semPrefixo)) {
        return u;
      }
    }
  }

  // 2. Apelidos e termos das 20 unidades oficiais legadas (ordenados por especificidade)
  const regrasOficiais: Array<{ termos: string[]; unidade: UnidadeOficial }> = [
    { termos: ['pm areia de barauna', 'areia de barauna', 'barauna'], unidade: 'PM Areia de Baraúna' },
    { termos: ['pm brejinho'], unidade: 'PM Brejinho' },
    { termos: ['pm salgadinho'], unidade: 'PM Salgadinho' },
    { termos: ['cacimba de areia', 'cacimba'], unidade: 'Cacimba de Areia' },
    { termos: ['s. jose de espinharas', 's jose de espinharas', 'sao jose de espinharas', 'espinharas'], unidade: 'S. José de Espinharas' },
    { termos: ['s. jose do sabugi', 's jose do sabugi', 'sao jose do sabugi', 'sabugi'], unidade: 'S. José do Sabugi' },
    { termos: ['sao jose do egito', 's. jose do egito', 's jose do egito', 'egito'], unidade: 'São José do Egito' },
    { termos: ['santa terezinha', 'santa teresinha', 'sta terezinha', 'sta teresinha', 'terezinha', 'teresinha'], unidade: 'Santa Terezinha' },
    { termos: ['vista serrana', 'vistaserrana'], unidade: 'Vista Serrana' },
    { termos: ['serra negra', 'serranegra'], unidade: 'Serra Negra' },
    { termos: ['rodoshoping', 'rodoshopping', 'rodo shopping'], unidade: 'Rodoshoping' },
    { termos: ['catingueira'], unidade: 'Catingueira' },
    { termos: ['conceicao'], unidade: 'Conceição' },
    { termos: ['condado'], unidade: 'Condado' },
    { termos: ['detran'], unidade: 'DETRAN' },
    { termos: ['jatoba', 'jatob'], unidade: 'Jatobá' },
    { termos: ['brejinho'], unidade: 'Brejinho' },
    { termos: ['salgadinho'], unidade: 'PM Salgadinho' },
    { termos: ['teixeira', 'desterro'], unidade: 'Teixeira' },
    { termos: ['tuparetama'], unidade: 'Tuparetama' },
    { termos: ['matriz', 'patos', 'gertrudes'], unidade: 'Matriz' },
  ];

  for (const regra of regrasOficiais) {
    for (const termo of regra.termos) {
      if (contemTermo(descNorm, termo)) {
        if (unidadesDisponiveis && unidadesDisponiveis.length > 0) {
          const matchCadastrada = unidadesDisponiveis.find(
            (u) => normalizarTexto(u) === normalizarTexto(regra.unidade),
          );
          if (matchCadastrada) return matchCadastrada;
        }
        return regra.unidade;
      }
    }
  }

  // 3. Busca nas unidades oficiais padrão caso nenhuma regra de apelido tenha disparado
  const oficiaisOrdenadas = [...UNIDADES_OFICIAIS].sort(
    (a, b) => normalizarTexto(b).length - normalizarTexto(a).length,
  );
  for (const oficial of oficiaisOrdenadas) {
    const oNorm = normalizarTexto(oficial);
    if (contemTermo(descNorm, oNorm)) {
      return oficial;
    }
  }

  return null;
}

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

  // 2. Análise por descrição se fornecida (varredura sem considerar acentos)
  if (desc) {
    const matchDesc = detectarUnidadeDeTexto(descricao, unidadesCadastradas);
    if (matchDesc) return matchDesc;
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
