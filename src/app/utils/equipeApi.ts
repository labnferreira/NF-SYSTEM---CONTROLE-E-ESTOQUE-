import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

export type CriarUsuarioUnidadePayload = {
  unidadeSlug: string;
  nome: string;
  email: string;
  senha: string;
  role?: string;
  organizationalLevel?: string;
};

export type CriarUsuarioUnidadeResult = {
  nome: string;
  unidadeSlug?: string;
  login: string;
  usuario: string;
};

export type CriarConviteTerceirizadoPayload = {
  unidadeSlug: string;
  email: string;
};

export type ConviteTerceirizadoResumo = {
  email: string;
  unidadeSlug: string;
  unidadeNome: string;
  createdAt?: string;
  expiresAt: string;
};

export type ConcluirConviteTerceirizadoPayload = {
  usuario: string;
  senha: string;
};

export type ConcluirConviteTerceirizadoResult = {
  email: string;
  unidadeSlug?: string;
  login: string;
  usuario: string;
};

export type EquipeUsuarioResumo = {
  nome: string;
  email: string;
  role: string;
  unidadeSlug?: string;
  organizationalLevel?: string;
  permissions?: {
    manageStock?: boolean;
    rights?: Record<
      string,
      {
        read?: boolean;
        write?: boolean;
        delete?: boolean;
      }
    >;
  };
};

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;
export const MATRIZ_UNIDADE_VALUE = '__matriz__';

const parseJson = async (res: Response) => res.json().catch(() => ({}));

const authHeaders = () => ({
  Authorization: `Bearer ${publicAnonKey}`,
  ...buildAuthHeaders(),
});

export const criarUsuarioUnidade = async (payload: CriarUsuarioUnidadePayload) => {
  const res = await fetch(`${API_BASE}/unidades/${encodeURIComponent(payload.unidadeSlug)}/usuarios`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({
      nome: payload.nome,
      email: payload.email,
      senha: payload.senha,
      role: payload.role,
      organizationalLevel: payload.organizationalLevel,
    }),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível criar o usuário.'));
  }
  return (data?.user || null) as CriarUsuarioUnidadeResult | null;
};

export const criarConviteTerceirizado = async (payload: CriarConviteTerceirizadoPayload) => {
  const res = await fetch(`${API_BASE}/equipe/convites-terceirizados`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({
      unidadeSlug: payload.unidadeSlug,
      email: payload.email,
    }),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível enviar o convite.'));
  }
  return (data?.convite || null) as ConviteTerceirizadoResumo | null;
};

export const validarConviteTerceirizado = async (token: string) => {
  const res = await fetch(`${API_BASE}/equipe/convites-terceirizados/${encodeURIComponent(String(token || '').trim())}`, {
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
    },
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível validar o convite.'));
  }
  return (data?.convite || null) as ConviteTerceirizadoResumo | null;
};

export const concluirConviteTerceirizado = async (
  token: string,
  payload: ConcluirConviteTerceirizadoPayload,
) => {
  const res = await fetch(
    `${API_BASE}/equipe/convites-terceirizados/${encodeURIComponent(String(token || '').trim())}/concluir`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${publicAnonKey}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível concluir o cadastro da senha.'));
  }
  return (data?.user || null) as ConcluirConviteTerceirizadoResult | null;
};

export const listarUsuariosEquipe = async () => {
  const res = await fetch(`${API_BASE}/equipe/usuarios`, {
    headers: authHeaders(),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível carregar os usuários.'));
  }
  return Array.isArray(data?.usuarios) ? (data.usuarios as EquipeUsuarioResumo[]) : [];
};

export const atualizarPermissaoEstoqueUsuario = async (email: string, manageStock: boolean) => {
  const res = await fetch(`${API_BASE}/equipe/usuarios/${encodeURIComponent(email)}/permissoes/estoque`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ manageStock }),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível atualizar a permissão de estoque.'));
  }
  return (data?.usuario || null) as EquipeUsuarioResumo | null;
};

export const atualizarPermissoesUsuario = async (
  email: string,
  payload: {
    organizationalLevel?: string;
    rights?: Record<string, { read?: boolean; write?: boolean; delete?: boolean }>;
    manageStock?: boolean;
  },
) => {
  const res = await fetch(`${API_BASE}/equipe/usuarios/${encodeURIComponent(email)}/permissoes`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível atualizar as permissões.'));
  }
  return (data?.usuario || null) as EquipeUsuarioResumo | null;
};

export const excluirUsuarioEquipe = async (email: string) => {
  const res = await fetch(`${API_BASE}/equipe/usuarios/${encodeURIComponent(email)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível excluir o usuário.'));
  }
  return { ok: Boolean(data?.ok), email: String(data?.email || email) };
};
