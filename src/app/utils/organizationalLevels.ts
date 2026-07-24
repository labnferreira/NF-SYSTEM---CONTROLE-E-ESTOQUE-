export const DEFAULT_ORGANIZATIONAL_LEVELS = [
  'Direção / Sócios-Diretores',
  'Gerente Geral',
  'Gestor de Qualidade',
  'Supervisor de Qualidade',
  'Coordenador do Setor Técnico',
  'Analista de Nível Superior',
  'Técnico de Análises Clínicas/Aux. de Laboratório',
  'Técnico de Unidade/Aux. Laboratório',
  'Técnico de Informática',
  'Tesoureiro',
  'Técnico Administrativo',
  'Representante Comercial',
  'Recepcionista',
  'Aux. de Serviços Gerais',
] as const;

export const normalizeOrganizationalLevels = (value: unknown): string[] => {
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const text = String(item || '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
};

