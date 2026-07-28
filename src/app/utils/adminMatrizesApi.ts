import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { buildAuthHeaders } from './requestAuth';

const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

export type MatrizAdminResumo = {
  id: string;
  codigo?: string;
  cnpj?: string;
  slug: string;
  nome: string;
  cidade: string;
  gestorNome: string;
  gestorEmail?: string;
  createdAt?: string;
  tipo?: string;
};

export type ResetSenhaTemporariaResumo = {
  temporaryPassword: string;
  gestorEmail: string;
  matrizSlug: string;
  matrizNome: string;
};

export type ResetLinkGestorResumo = {
  gestorEmail: string;
  matrizSlug: string;
  matrizNome: string;
  expiresAt: string;
};

export type SolicitarResetSenhaAcessoPayload = {
  login: string;
  usuario: string;
  email: string;
};

export type CriarMatrizAdminPayload = {
  nomeLaboratorio: string;
  cidade: string;
  cnpj: string;
  gestorNome: string;
  senha: string;
  slug?: string;
};

export type ConviteLaboratorioResumo = {
  token: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string | null;
  inviteUrl?: string;
  emailSent?: boolean;
  emailError?: string | null;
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

export const listarMatrizesAdmin = async (): Promise<MatrizAdminResumo[]> => {
  const res = await fetch(`${API_BASE}/admin/matrizes`, {
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
      ...buildAuthHeaders(),
    },
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return Array.isArray((json as any)?.matrizes) ? (json as any).matrizes : [];
};

export const criarMatrizComGestor = async (payload: CriarMatrizAdminPayload) => {
  const res = await fetch(`${API_BASE}/admin/matrizes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
      ...buildAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return json;
};

export const excluirMatrizAdmin = async (slug: string) => {
  const res = await fetch(`${API_BASE}/admin/matrizes/${encodeURIComponent(String(slug || '').trim())}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
      ...buildAuthHeaders(),
    },
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return json;
};

export const gerarSenhaTemporariaMatriz = async (slug: string) => {
  const res = await fetch(`${API_BASE}/admin/matrizes/${encodeURIComponent(String(slug || '').trim())}/reset-password-temp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
      ...buildAuthHeaders(),
    },
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return (json as any)?.reset as ResetSenhaTemporariaResumo;
};

export const enviarLinkResetSenhaMatriz = async (slug: string) => {
  const res = await fetch(`${API_BASE}/admin/matrizes/${encodeURIComponent(String(slug || '').trim())}/reset-password-link`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
      ...buildAuthHeaders(),
    },
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return (json as any)?.convite as ResetLinkGestorResumo;
};

export const solicitarLinkResetSenhaAcesso = async (payload: SolicitarResetSenhaAcessoPayload) => {
  const res = await fetch(`${API_BASE}/usuarios/forgot-password-link`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
    },
    body: JSON.stringify(payload),
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return (json as any)?.convite as {
    email: string;
    matrizNome: string;
    matrizCodigo: string;
    expiresAt: string;
  };
};

export const criarConviteLaboratorio = async (email: string) => {
  const res = await fetch(`${API_BASE}/admin/laboratorio-convites`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
      ...buildAuthHeaders(),
    },
    body: JSON.stringify({ email }),
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  const convite = ((json as any)?.convite || {}) as ConviteLaboratorioResumo;
  return {
    ...convite,
    inviteUrl: String((json as any)?.inviteUrl || ''),
    emailSent: Boolean((json as any)?.emailSent),
    emailError: (json as any)?.emailError ? String((json as any)?.emailError) : null,
  } satisfies ConviteLaboratorioResumo;
};

export const validarConviteLaboratorio = async (token: string) => {
  const res = await fetch(`${API_BASE}/laboratorio-convites/${encodeURIComponent(String(token || '').trim())}`, {
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
    },
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return (json as any)?.convite as { email: string; createdAt: string; expiresAt: string };
};

export const concluirCadastroLaboratorio = async (token: string, payload: CriarMatrizAdminPayload) => {
  const res = await fetch(`${API_BASE}/laboratorio-convites/${encodeURIComponent(String(token || '').trim())}/concluir`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
    },
    body: JSON.stringify(payload),
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return json;
};

export const validarResetSenhaGestor = async (token: string) => {
  const res = await fetch(`${API_BASE}/gestor-reset-senha/${encodeURIComponent(String(token || '').trim())}`, {
    headers: {
      Authorization: `Bearer ${publicAnonKey}`,
    },
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return (json as any)?.convite as {
    email: string;
    matrizSlug: string;
    matrizNome: string;
    matrizCodigo: string;
    createdAt: string;
    expiresAt: string;
  };
};

export const concluirResetSenhaGestor = async (token: string, senha: string) => {
  const res = await fetch(`${API_BASE}/gestor-reset-senha/${encodeURIComponent(String(token || '').trim())}/concluir`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
    },
    body: JSON.stringify({ senha }),
  });

  const { json, text } = await parseBody(res);
  if (!res.ok) {
    const msg =
      String((json as any)?.error || '').trim() ||
      (text ? text.slice(0, 180) : '') ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return (json as any)?.user as {
    email: string;
    matrizSlug: string;
    matrizNome: string;
    matrizCodigo: string;
  };
};
