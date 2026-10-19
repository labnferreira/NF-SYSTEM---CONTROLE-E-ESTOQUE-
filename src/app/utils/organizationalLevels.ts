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
  'Supervisor de Vendas',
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

export type LevelPermissionMap = Record<string, Record<string, { read: boolean; write: boolean; delete: boolean }>>;

const LOCAL_STORAGE_PERMISSIONS_KEY = 'labstock.organizational_level_permissions';

export const getOrganizationalLevelPermissionsMap = (): LevelPermissionMap => {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_PERMISSIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

export const saveOrganizationalLevelPermissions = (
  levelName: string,
  permissions: Record<string, { read: boolean; write: boolean; delete: boolean }>,
) => {
  try {
    const key = String(levelName || '').trim().toLowerCase();
    if (!key) return;
    const map = getOrganizationalLevelPermissionsMap();
    map[key] = permissions;
    localStorage.setItem(LOCAL_STORAGE_PERMISSIONS_KEY, JSON.stringify(map));
  } catch {
    // ignorar indisponibilidade de localStorage
  }
};

export const getOrganizationalLevelPermissions = (
  levelName: string,
): Record<string, { read: boolean; write: boolean; delete: boolean }> | null => {
  const key = String(levelName || '').trim().toLowerCase();
  if (!key) return null;
  const map = getOrganizationalLevelPermissionsMap();
  return map[key] || null;
};

export const removeOrganizationalLevelPermissions = (levelName: string) => {
  try {
    const key = String(levelName || '').trim().toLowerCase();
    if (!key) return;
    const map = getOrganizationalLevelPermissionsMap();
    delete map[key];
    localStorage.setItem(LOCAL_STORAGE_PERMISSIONS_KEY, JSON.stringify(map));
  } catch {
    // ignorar indisponibilidade de localStorage
  }
};
