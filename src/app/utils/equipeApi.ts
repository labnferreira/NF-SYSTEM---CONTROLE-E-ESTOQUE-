import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';
import {
  normalizeFullPermissionsMap,
  removeUserPermissionsOverride,
  saveUserPermissionsOverride,
} from './organizationalLevels';
import { getSession, setSession } from './session';

export type CriarUsuarioUnidadePayload = {
  unidadeSlug: string;
  nome: string;
  email: string;
  celular?: string;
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
  celular?: string;
  role: string;
  unidadeSlug?: string;
  organizationalLevel?: string;
  permissions?: {
    manageStock?: boolean;
    canSendSameDayBox?: boolean;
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

const API_BASE = `https://${projectId}.supabase.co/functions/v1/server`;
export const MATRIZ_UNIDADE_VALUE = '__matriz__';

const parseBody = async (res: Response) => {
  const text = await res.text().catch(() => '');
  try {
    const json = text ? JSON.parse(text) : {};
    return { json, text };
  } catch {
    return { json: {}, text };
  }
};

const montarMensagemErro = (json: unknown, text: string, status: number, fallback: string) => {
  const jsonErr = String((json as any)?.error || (json as any)?.message || '').trim();
  if (jsonErr) return jsonErr;
  if (text) return text.slice(0, 200);
  if (status) return `Erro HTTP ${status} ao processar a solicitação.`;
  return fallback;
};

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
      ...(payload.celular ? { celular: payload.celular } : {}),
      senha: payload.senha,
      role: payload.role,
      organizationalLevel: payload.organizationalLevel,
    }),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(montarMensagemErro(json, text, res.status, 'Não foi possível criar o usuário.'));
  }
  return ((json as any)?.user || null) as CriarUsuarioUnidadeResult | null;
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
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(montarMensagemErro(json, text, res.status, 'Não foi possível enviar o convite.'));
  }
  return ((json as any)?.convite || null) as ConviteTerceirizadoResumo | null;
};

export const validarConviteTerceirizado = async (token: string) => {
  const res = await fetch(`${API_BASE}/equipe/convites-terceirizados/${encodeURIComponent(String(token || '').trim())}`, {
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
    },
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(montarMensagemErro(json, text, res.status, 'Não foi possível validar o convite.'));
  }
  return ((json as any)?.convite || null) as ConviteTerceirizadoResumo | null;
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
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(montarMensagemErro(json, text, res.status, 'Não foi possível concluir o cadastro da senha.'));
  }
  return ((json as any)?.user || null) as ConcluirConviteTerceirizadoResult | null;
};

export const EQUIPE_USUARIOS_CACHE_KEY = 'labstock.equipe.usuarios.cache';

export const listarUsuariosEquipe = async () => {
  const res = await fetch(`${API_BASE}/equipe/usuarios`, {
    headers: authHeaders(),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(montarMensagemErro(json, text, res.status, 'Não foi possível carregar os usuários.'));
  }
  const lista = Array.isArray((json as any)?.usuarios) ? ((json as any).usuarios as EquipeUsuarioResumo[]) : [];
  if (typeof window !== 'undefined' && lista.length > 0) {
    try {
      localStorage.setItem(EQUIPE_USUARIOS_CACHE_KEY, JSON.stringify(lista));
    } catch {
      // ignora erro de quota
    }
  }
  return lista;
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
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(montarMensagemErro(json, text, res.status, 'Não foi possível atualizar a permissão de estoque.'));
  }
  return ((json as any)?.usuario || null) as EquipeUsuarioResumo | null;
};

export const atualizarPermissoesUsuario = async (
  email: string,
  payload: {
    organizationalLevel?: string;
    celular?: string;
    rights?: Record<string, { read?: boolean; write?: boolean; delete?: boolean }>;
    manageStock?: boolean;
    canSendSameDayBox?: boolean;
  },
) => {
  const normalizedRights = payload.rights ? normalizeFullPermissionsMap(payload.rights) : undefined;
  if (normalizedRights) {
    saveUserPermissionsOverride(email, normalizedRights);
  }

  const bodyPayload = {
    ...payload,
    ...(normalizedRights ? { rights: normalizedRights } : {}),
  };

  const res = await fetch(`${API_BASE}/equipe/usuarios/${encodeURIComponent(email)}/permissoes`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(bodyPayload),
  });
  const { json, text } = await parseBody(res);
  if (!res.ok) {
    throw new Error(montarMensagemErro(json, text, res.status, 'Não foi possível atualizar as permissões.'));
  }
  const usuario = ((json as any)?.usuario || null) as EquipeUsuarioResumo | null;

  const currentSession = getSession();
  if (
    currentSession?.email &&
    currentSession.email.trim().toLowerCase() === String(email || '').trim().toLowerCase()
  ) {
    setSession({
      ...currentSession,
      organizationalLevel: payload.organizationalLevel ?? currentSession.organizationalLevel,
      permissions: {
        ...currentSession.permissions,
        ...(payload.manageStock !== undefined ? { manageStock: payload.manageStock } : {}),
        ...(payload.canSendSameDayBox !== undefined ? { canSendSameDayBox: payload.canSendSameDayBox } : {}),
        ...(normalizedRights ? { rights: normalizedRights } : {}),
      },
    });
  }

  return usuario;
};

const isRotaNaoEncontradaGenerica = (status: number, json: unknown, text: string) => {
  if (status !== 404) return false;
  const temErroJson = Boolean((json as any)?.error || (json as any)?.message);
  if (temErroJson) return false;
  const textoLimpo = String(text || '').trim().toLowerCase();
  return textoLimpo.length <= 50 && (
    textoLimpo.includes('404 not found') ||
    textoLimpo === '404' ||
    textoLimpo.includes('route not found') ||
    !textoLimpo
  );
};

export const excluirUsuarioEquipe = async (
  email: string,
  unidadeSlug?: string | null,
) => {
  const emailNormalizado = String(email || '').trim().toLowerCase();

  let res = await fetch(`${API_BASE}/equipe/usuarios/${encodeURIComponent(emailNormalizado)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  let parsed = await parseBody(res);

  if (!res.ok && isRotaNaoEncontradaGenerica(res.status, parsed.json, parsed.text)) {
    res = await fetch(`${API_BASE}/equipe/usuarios/excluir`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ email: emailNormalizado }),
    });
    parsed = await parseBody(res);
  }

  if (!res.ok) {
    throw new Error(montarMensagemErro(parsed.json, parsed.text, res.status, 'Não foi possível excluir o usuário.'));
  }
  removeUserPermissionsOverride(emailNormalizado);
  return {
    ok: Boolean((parsed.json as any)?.ok) || res.status === 204 || res.ok,
    email: String((parsed.json as any)?.email || email),
  };
};
