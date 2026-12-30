import { projectId, publicAnonKey } from '../../../utils/supabase/info';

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

export const ALL_PERMISSION_MODULE_KEYS = [
  'pacientes',
  'agenda',
  'exames',
  'laudos',
  'amostras',
  'coleta',
  'triagem-coletas',
  'equipamentos',
  'cotacao',
  'estoque',
  'solicitacoes',
  'relatorios',
  'financeiro',
  'configuracoes',
] as const;

export type CrudPermissionFlag = { read: boolean; write: boolean; delete: boolean };

export const normalizeFullPermissionsMap = (
  raw: Record<string, Partial<CrudPermissionFlag> | undefined> | null | undefined,
): Record<string, CrudPermissionFlag> => {
  const result: Record<string, CrudPermissionFlag> = {};
  for (const key of ALL_PERMISSION_MODULE_KEYS) {
    const item = raw?.[key];
    result[key] = {
      read: Boolean(item?.read),
      write: Boolean(item?.write),
      delete: Boolean(item?.delete),
    };
  }
  if (raw && typeof raw === 'object') {
    for (const [key, item] of Object.entries(raw)) {
      const normalizedKey = String(key || '').trim();
      if (!normalizedKey || result[normalizedKey]) continue;
      result[normalizedKey] = {
        read: Boolean(item?.read),
        write: Boolean(item?.write),
        delete: Boolean(item?.delete),
      };
    }
  }
  return result;
};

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

export type OrganizationalLevelRule = {
  unitOnly?: boolean;
};

export type OrganizationalLevelRulesMap = Record<string, OrganizationalLevelRule>;

const LOCAL_STORAGE_PERMISSIONS_KEY = 'labstock.organizational_level_permissions';
const LOCAL_STORAGE_USER_PERMISSIONS_KEY = 'labstock.user_permissions_override';
const LOCAL_STORAGE_LEVEL_RULES_KEY = 'labstock.organizational_level_rules';
const KV_LEVEL_PERMISSIONS_KEY = 'global:config:organizational_level_permissions';
const KV_USER_PERMISSIONS_KEY = 'global:config:user_permissions_override';
const KV_LEVEL_RULES_KEY = 'global:config:organizational_level_rules';

const isTestEnv = (): boolean => {
  try {
    return Boolean((import.meta as any)?.env?.VITEST || (globalThis as any)?.process?.env?.VITEST);
  } catch {
    return false;
  }
};

const emitPermissionsUpdated = () => {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('permissions_updated'));
    }
  } catch {
    // silencioso
  }
};

const pushKvValue = async (kvKey: string, value: unknown) => {
  if (isTestEnv()) return;
  try {
    await fetch(`https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b?on_conflict=key`, {
      method: 'POST',
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({ key: kvKey, value }),
    });
  } catch {
    // silencioso
  }
};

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
    map[key] = normalizeFullPermissionsMap(permissions);
    localStorage.setItem(LOCAL_STORAGE_PERMISSIONS_KEY, JSON.stringify(map));
    void pushKvValue(KV_LEVEL_PERMISSIONS_KEY, map);
    emitPermissionsUpdated();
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
  return map[key] ? normalizeFullPermissionsMap(map[key]) : null;
};

export const removeOrganizationalLevelPermissions = (levelName: string) => {
  try {
    const key = String(levelName || '').trim().toLowerCase();
    if (!key) return;
    const map = getOrganizationalLevelPermissionsMap();
    delete map[key];
    localStorage.setItem(LOCAL_STORAGE_PERMISSIONS_KEY, JSON.stringify(map));
    void pushKvValue(KV_LEVEL_PERMISSIONS_KEY, map);
    emitPermissionsUpdated();
  } catch {
    // ignorar indisponibilidade de localStorage
  }
};

export const getUserPermissionsOverrideMap = (): LevelPermissionMap => {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_USER_PERMISSIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

export const saveUserPermissionsOverride = (
  email: string,
  permissions: Record<string, Partial<CrudPermissionFlag> | undefined>,
) => {
  try {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return;
    const map = getUserPermissionsOverrideMap();
    map[key] = normalizeFullPermissionsMap(permissions);
    localStorage.setItem(LOCAL_STORAGE_USER_PERMISSIONS_KEY, JSON.stringify(map));
    void pushKvValue(KV_USER_PERMISSIONS_KEY, map);
    emitPermissionsUpdated();
  } catch {
    // silencioso
  }
};

export const getUserPermissionsOverride = (
  email: string | undefined | null,
): Record<string, CrudPermissionFlag> | null => {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return null;
  const map = getUserPermissionsOverrideMap();
  return map[key] ? normalizeFullPermissionsMap(map[key]) : null;
};

export const removeUserPermissionsOverride = (email: string | undefined | null) => {
  try {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return;
    const map = getUserPermissionsOverrideMap();
    if (!(key in map)) return;
    delete map[key];
    localStorage.setItem(LOCAL_STORAGE_USER_PERMISSIONS_KEY, JSON.stringify(map));
    void pushKvValue(KV_USER_PERMISSIONS_KEY, map);
    emitPermissionsUpdated();
  } catch {
    // silencioso
  }
};

export const getDefaultOrganizationalLevelUnitOnly = (levelName: string): boolean => {
  const value = String(levelName || '').trim().toLowerCase();
  if (!value) return false;
  return value.includes('técnico de unidade') || value.includes('tecnico de unidade');
};

export const normalizeOrganizationalLevelRules = (value: unknown): OrganizationalLevelRulesMap => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: OrganizationalLevelRulesMap = {};
  for (const [rawKey, rawRule] of Object.entries(value as Record<string, any>)) {
    const key = String(rawKey || '').trim().toLowerCase();
    if (!key) continue;
    if (rawRule && typeof rawRule === 'object' && typeof rawRule.unitOnly === 'boolean') {
      result[key] = { unitOnly: rawRule.unitOnly };
    }
  }
  return result;
};

export const getOrganizationalLevelRulesMap = (): OrganizationalLevelRulesMap => {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_LEVEL_RULES_KEY);
    if (!raw) return {};
    return normalizeOrganizationalLevelRules(JSON.parse(raw));
  } catch {
    return {};
  }
};

export const setOrganizationalLevelRulesMap = (rules: OrganizationalLevelRulesMap) => {
  try {
    const normalized = normalizeOrganizationalLevelRules(rules);
    localStorage.setItem(LOCAL_STORAGE_LEVEL_RULES_KEY, JSON.stringify(normalized));
  } catch {
    // ignorar indisponibilidade de localStorage
  }
};

export const saveOrganizationalLevelRule = (levelName: string, rule: OrganizationalLevelRule) => {
  try {
    const key = String(levelName || '').trim().toLowerCase();
    if (!key) return;
    const map = getOrganizationalLevelRulesMap();
    map[key] = { unitOnly: Boolean(rule?.unitOnly) };
    localStorage.setItem(LOCAL_STORAGE_LEVEL_RULES_KEY, JSON.stringify(map));
    void pushKvValue(KV_LEVEL_RULES_KEY, map);
    emitPermissionsUpdated();
  } catch {
    // ignorar indisponibilidade de localStorage
  }
};

export const removeOrganizationalLevelRule = (levelName: string) => {
  try {
    const key = String(levelName || '').trim().toLowerCase();
    if (!key) return;
    const map = getOrganizationalLevelRulesMap();
    if (!(key in map)) return;
    delete map[key];
    localStorage.setItem(LOCAL_STORAGE_LEVEL_RULES_KEY, JSON.stringify(map));
    void pushKvValue(KV_LEVEL_RULES_KEY, map);
    emitPermissionsUpdated();
  } catch {
    // ignorar indisponibilidade de localStorage
  }
};

export const isOrganizationalLevelUnitOnly = (
  levelName: string,
  serverRules?: OrganizationalLevelRulesMap | null,
): boolean => {
  const key = String(levelName || '').trim().toLowerCase();
  if (!key) return false;
  const normalizedServer = serverRules ? normalizeOrganizationalLevelRules(serverRules) : null;
  if (normalizedServer && normalizedServer[key] && typeof normalizedServer[key].unitOnly === 'boolean') {
    return Boolean(normalizedServer[key].unitOnly);
  }
  const localMap = getOrganizationalLevelRulesMap();
  if (localMap[key] && typeof localMap[key].unitOnly === 'boolean') {
    return Boolean(localMap[key].unitOnly);
  }
  return getDefaultOrganizationalLevelUnitOnly(levelName);
};

export const syncPermissionsConfigFromCloud = async (): Promise<boolean> => {
  if (isTestEnv()) return false;
  try {
    const url = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b?key=in.(${encodeURIComponent(
      `"${KV_LEVEL_PERMISSIONS_KEY}","${KV_USER_PERMISSIONS_KEY}","${KV_LEVEL_RULES_KEY}"`,
    )})&select=key,value`;
    const res = await fetch(url, {
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
      },
    });
    if (!res.ok) return false;
    const rows = await res.json();
    if (!Array.isArray(rows)) return false;
    let changed = false;
    for (const row of rows) {
      if (row?.key === KV_LEVEL_PERMISSIONS_KEY && row?.value && typeof row.value === 'object') {
        const merged = { ...row.value, ...getOrganizationalLevelPermissionsMap() };
        const serialized = JSON.stringify(merged);
        if (localStorage.getItem(LOCAL_STORAGE_PERMISSIONS_KEY) !== serialized) {
          localStorage.setItem(LOCAL_STORAGE_PERMISSIONS_KEY, serialized);
          changed = true;
        }
      }
      if (row?.key === KV_USER_PERMISSIONS_KEY && row?.value && typeof row.value === 'object') {
        const merged = { ...row.value, ...getUserPermissionsOverrideMap() };
        const serialized = JSON.stringify(merged);
        if (localStorage.getItem(LOCAL_STORAGE_USER_PERMISSIONS_KEY) !== serialized) {
          localStorage.setItem(LOCAL_STORAGE_USER_PERMISSIONS_KEY, serialized);
          changed = true;
        }
      }
      if (row?.key === KV_LEVEL_RULES_KEY && row?.value && typeof row.value === 'object') {
        const merged = { ...normalizeOrganizationalLevelRules(row.value), ...getOrganizationalLevelRulesMap() };
        const serialized = JSON.stringify(merged);
        if (localStorage.getItem(LOCAL_STORAGE_LEVEL_RULES_KEY) !== serialized) {
          localStorage.setItem(LOCAL_STORAGE_LEVEL_RULES_KEY, serialized);
          changed = true;
        }
      }
    }
    if (changed) emitPermissionsUpdated();
    return changed;
  } catch {
    return false;
  }
};
