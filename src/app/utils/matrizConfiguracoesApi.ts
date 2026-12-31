import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';
import type { LevelPermissionMap, OrganizationalLevelRulesMap } from './organizationalLevels';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

export type MatrizConfiguracaoResumo = {
  id: string;
  slug: string;
  codigo: string;
  nome: string;
  cidade: string;
  cnpj: string;
  gestorNome: string;
  gestorEmail: string;
  logoUrl?: string;
  createdAt?: string;
  organizationalLevels?: string[];
  organizationalLevelRules?: OrganizationalLevelRulesMap;
  organizationalLevelPermissions?: LevelPermissionMap;
};

export type MatrizContextoResumo = {
  slug: string;
  codigo: string;
  nome: string;
  gestorNome: string;
  logoUrl?: string;
};

export type MatrizConfiguracaoPayload = {
  nome: string;
  cidade: string;
  cnpj: string;
  gestorNome: string;
  logoUrl?: string;
  organizationalLevels?: string[];
  organizationalLevelRules?: OrganizationalLevelRulesMap;
  organizationalLevelPermissions?: LevelPermissionMap;
  updatedLevelPermission?: {
    levelName: string;
    previousLevelName?: string;
    permissions: Record<string, { read: boolean; write: boolean; delete: boolean }>;
  };
};

export type AtualizarMinhaSenhaPayload = {
  senhaAtual: string;
  novaSenha: string;
};

const parseBody = async (res: Response) => {
  const text = await res.text().catch(() => '');
  try {
    const json = text ? JSON.parse(text) : {};
    return { json, text };
  } catch {
    return { json: {}, text };
  }
};

const authHeaders = () => ({
  Authorization: `Bearer ${publicAnonKey}`,
  ...buildAuthHeaders(),
});

const LOCAL_STORAGE_LOGO_KEY = 'labstock.matriz_logo_url';

export const obterLogoMatrizSalvaLocal = (): string => {
  try {
    return localStorage.getItem(LOCAL_STORAGE_LOGO_KEY) || '';
  } catch {
    return '';
  }
};

export const salvarLogoMatrizSalvaLocal = (logoUrl: string): void => {
  try {
    if (logoUrl) {
      localStorage.setItem(LOCAL_STORAGE_LOGO_KEY, logoUrl);
    } else {
      localStorage.removeItem(LOCAL_STORAGE_LOGO_KEY);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('matriz_logo_updated', { detail: { logoUrl } }));
    }
  } catch {
    // Ignora se localStorage estiver indisponivel
  }
};

export const buscarMinhaMatrizConfiguracao = async (): Promise<MatrizConfiguracaoResumo> => {
  const res = await fetch(`${API_BASE}/matriz/me`, {
    headers: authHeaders(),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(String((json as any)?.error || '').trim() || text || `HTTP ${res.status}`);
  }
  const matriz = ((json as any)?.matriz || {}) as MatrizConfiguracaoResumo & { logo_url?: string };
  const logoLocal = obterLogoMatrizSalvaLocal();
  const serverLogo = typeof matriz.logoUrl === 'string' ? matriz.logoUrl : (matriz.logo_url ?? '');
  const finalLogo = serverLogo !== undefined ? serverLogo : logoLocal;
  salvarLogoMatrizSalvaLocal(finalLogo);
  return { ...matriz, logoUrl: finalLogo };
};

export const buscarContextoMinhaMatriz = async (): Promise<MatrizContextoResumo> => {
  const res = await fetch(`${API_BASE}/matriz/contexto`, {
    headers: authHeaders(),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(String((json as any)?.error || '').trim() || text || `HTTP ${res.status}`);
  }
  const matriz = ((json as any)?.matriz || {}) as MatrizContextoResumo & { logo_url?: string };
  const logoLocal = obterLogoMatrizSalvaLocal();
  const serverLogo = typeof matriz.logoUrl === 'string' ? matriz.logoUrl : (matriz.logo_url ?? '');
  const finalLogo = serverLogo !== undefined ? serverLogo : logoLocal;
  salvarLogoMatrizSalvaLocal(finalLogo);
  return { ...matriz, logoUrl: finalLogo };
};

export const salvarMinhaMatrizConfiguracao = async (
  payload: MatrizConfiguracaoPayload,
): Promise<MatrizConfiguracaoResumo> => {
  if (payload.logoUrl !== undefined) {
    salvarLogoMatrizSalvaLocal(payload.logoUrl);
  }
  const res = await fetch(`${API_BASE}/matriz/me`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({
      ...payload,
      logo_url: payload.logoUrl,
    }),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(String((json as any)?.error || '').trim() || text || `HTTP ${res.status}`);
  }
  const matriz = ((json as any)?.matriz || {}) as MatrizConfiguracaoResumo & { logo_url?: string };
  const serverLogo = typeof matriz.logoUrl === 'string' ? matriz.logoUrl : (matriz.logo_url ?? payload.logoUrl ?? '');
  const finalLogo = serverLogo;
  salvarLogoMatrizSalvaLocal(finalLogo);
  return { ...matriz, logoUrl: finalLogo };
};

export const atualizarMinhaSenha = async (payload: AtualizarMinhaSenhaPayload) => {
  const res = await fetch(`${API_BASE}/usuarios/minha-senha`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(String((json as any)?.error || '').trim() || text || `HTTP ${res.status}`);
  }
  return {
    ok: Boolean((json as any)?.ok),
  };
};
