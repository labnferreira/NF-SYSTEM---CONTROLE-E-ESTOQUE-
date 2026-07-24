import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

export type UnidadeCadastro = {
  nome: string;
  cidade: string;
  estado: string;
  slug?: string;
};

export type UnidadeResumo = {
  id: string;
  slug: string;
  nome: string;
  email?: string;
  cidade: string;
  estado?: string;
  createdAt?: string;
};

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

const parseJson = async (res: Response) => res.json().catch(() => ({}));

const authHeaders = () => ({
  Authorization: `Bearer ${publicAnonKey}`,
  ...buildAuthHeaders(),
});

export const listarUnidades = async () => {
  const res = await fetch(`${API_BASE}/unidades`, {
    headers: authHeaders(),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível carregar as unidades.'));
  }
  return Array.isArray(data?.unidades) ? (data.unidades as UnidadeResumo[]) : [];
};

export const buscarUnidadePorSlug = async (slug: string) => {
  const res = await fetch(`${API_BASE}/unidades/${encodeURIComponent(slug)}`, {
    headers: authHeaders(),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível carregar a unidade.'));
  }
  return (data?.unidade || null) as UnidadeResumo | null;
};

export const criarUnidade = async (payload: UnidadeCadastro) => {
  const res = await fetch(`${API_BASE}/unidades`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível cadastrar a unidade.'));
  }
  return data?.unidade as UnidadeResumo;
};

export const atualizarUnidade = async (slug: string, payload: UnidadeCadastro) => {
  const res = await fetch(`${API_BASE}/unidades/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível atualizar a unidade.'));
  }
  return data?.unidade as UnidadeResumo;
};

export const excluirUnidade = async (slug: string) => {
  const res = await fetch(`${API_BASE}/unidades/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível excluir a unidade.'));
  }
  return data as { ok: true };
};
