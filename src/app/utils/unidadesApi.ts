import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

export type UnidadeCadastro = {
  nome: string;
  cidade: string;
  estado: string;
  slug?: string;
  ativo?: boolean;
};

export type UnidadeResumo = {
  id: string;
  slug: string;
  nome: string;
  email?: string;
  cidade: string;
  estado?: string;
  ativo?: boolean;
  createdAt?: string;
};

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;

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
  const lista = Array.isArray(data?.unidades) ? (data.unidades as UnidadeResumo[]) : [];
  return lista.map((u) => ({
    ...u,
    ativo: u.ativo !== undefined ? u.ativo : isUnidadeAtiva(u),
  }));
};

export const buscarUnidadePorSlug = async (slug: string) => {
  const res = await fetch(`${API_BASE}/unidades/${encodeURIComponent(slug)}`, {
    headers: authHeaders(),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível carregar a unidade.'));
  }
  const u = (data?.unidade || null) as UnidadeResumo | null;
  if (!u) return null;
  return {
    ...u,
    ativo: u.ativo !== undefined ? u.ativo : isUnidadeAtiva(u),
  };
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

const STATUS_LOCAL_KEY = 'labstock.unidades_status_desativadas';

export const getUnidadesDesativadasLocal = (): string[] => {
  try {
    const raw = localStorage.getItem(STATUS_LOCAL_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const setUnidadeDesativadaLocal = (slug: string, desativada: boolean) => {
  try {
    const current = new Set(getUnidadesDesativadasLocal());
    if (desativada) {
      current.add(slug);
    } else {
      current.delete(slug);
    }
    localStorage.setItem(STATUS_LOCAL_KEY, JSON.stringify(Array.from(current)));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('unidades_status_updated', { detail: { slug, desativada } }));
    }
  } catch {
    // ignora se indisponível
  }
};

export const isUnidadeAtiva = (unidade: { slug: string; ativo?: boolean } | string): boolean => {
  const slug = typeof unidade === 'string' ? unidade : unidade.slug;
  if (!slug || slug === 'matriz' || slug === '__matriz__') return true;
  const desativadas = getUnidadesDesativadasLocal();
  if (desativadas.includes(slug)) return false;
  if (typeof unidade !== 'string' && unidade.ativo === false) return false;
  return true;
};

export const alternarStatusUnidade = async (unidade: UnidadeResumo, ativo: boolean): Promise<UnidadeResumo> => {
  // Salva no backend se disponível
  try {
    const atualizado = await atualizarUnidade(unidade.slug, {
      nome: unidade.nome,
      cidade: unidade.cidade,
      estado: unidade.estado || '',
      ativo,
    });
    setUnidadeDesativadaLocal(unidade.slug, !ativo);
    return { ...atualizado, ativo };
  } catch (e) {
    // Se a API não persistir o campo ativo diretamente no endpoint legado, assegura no fallback local
    setUnidadeDesativadaLocal(unidade.slug, !ativo);
    return { ...unidade, ativo };
  }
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
