import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

export type MatrizConfiguracaoResumo = {
  id: string;
  slug: string;
  codigo: string;
  nome: string;
  cidade: string;
  cnpj: string;
  gestorNome: string;
  gestorEmail: string;
  createdAt?: string;
  organizationalLevels?: string[];
};

export type MatrizContextoResumo = {
  slug: string;
  codigo: string;
  nome: string;
  gestorNome: string;
};

export type MatrizConfiguracaoPayload = {
  nome: string;
  cidade: string;
  cnpj: string;
  gestorNome: string;
  organizationalLevels?: string[];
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

export const buscarMinhaMatrizConfiguracao = async (): Promise<MatrizConfiguracaoResumo> => {
  const res = await fetch(`${API_BASE}/matriz/me`, {
    headers: authHeaders(),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(String((json as any)?.error || '').trim() || text || `HTTP ${res.status}`);
  }
  return (json as any)?.matriz as MatrizConfiguracaoResumo;
};

export const buscarContextoMinhaMatriz = async (): Promise<MatrizContextoResumo> => {
  const res = await fetch(`${API_BASE}/matriz/contexto`, {
    headers: authHeaders(),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(String((json as any)?.error || '').trim() || text || `HTTP ${res.status}`);
  }
  return (json as any)?.matriz as MatrizContextoResumo;
};

export const salvarMinhaMatrizConfiguracao = async (
  payload: MatrizConfiguracaoPayload,
): Promise<MatrizConfiguracaoResumo> => {
  const res = await fetch(`${API_BASE}/matriz/me`, {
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
  return (json as any)?.matriz as MatrizConfiguracaoResumo;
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
