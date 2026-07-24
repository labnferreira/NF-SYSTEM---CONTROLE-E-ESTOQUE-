import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { ADMIN_USERS } from '../data/authUsers';

export const API_BASE = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b`;

export type CadastroForm = {
  nome: string;
  email: string;
  senha: string;
  confirmarSenha: string;
  aceitouTermos: boolean;
};

export type CadastroErrors = Partial<Record<keyof CadastroForm, string>>;

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SENHA_FORTE_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

export const normalizarEmail = (email: string) => String(email || '').trim().toLowerCase();

export const isReservedEmail = (email: string) => {
  const normalized = normalizarEmail(email);
  return ADMIN_USERS.some((user) => normalizarEmail(user.email) === normalized);
};

export const validarNome = (nome: string) => {
  const value = String(nome || '').trim();
  if (!value) return 'Informe o nome completo.';
  if (value.length < 3) return 'O nome deve ter pelo menos 3 caracteres.';
  if (value.length > 100) return 'O nome deve ter no máximo 100 caracteres.';
  return '';
};

export const validarEmail = (email: string) => {
  const value = normalizarEmail(email);
  if (!value) return 'Informe o e-mail.';
  if (!EMAIL_REGEX.test(value)) return 'Informe um e-mail válido.';
  return '';
};

export const validarSenha = (senha: string) => {
  const value = String(senha || '');
  if (!value) return 'Informe a senha.';
  if (!SENHA_FORTE_REGEX.test(value)) {
    return 'A senha deve ter no mínimo 8 caracteres, 1 letra maiúscula, 1 letra minúscula, 1 número e 1 caractere especial.';
  }
  return '';
};

export const validarConfirmacaoSenha = (senha: string, confirmarSenha: string) => {
  if (!String(confirmarSenha || '')) return 'Confirme a senha.';
  if (senha !== confirmarSenha) return 'As senhas não coincidem.';
  return '';
};

export const validarTermos = (aceitouTermos: boolean) => {
  return aceitouTermos ? '' : 'Você deve aceitar os termos de uso e a política de privacidade.';
};

export const validarFormularioCadastro = (form: CadastroForm): CadastroErrors => {
  const errors: CadastroErrors = {};
  const nome = validarNome(form.nome);
  const email = validarEmail(form.email);
  const senha = validarSenha(form.senha);
  const confirmarSenha = validarConfirmacaoSenha(form.senha, form.confirmarSenha);
  const aceitouTermos = validarTermos(form.aceitouTermos);

  if (nome) errors.nome = nome;
  if (email) errors.email = email;
  if (senha) errors.senha = senha;
  if (confirmarSenha) errors.confirmarSenha = confirmarSenha;
  if (aceitouTermos) errors.aceitouTermos = aceitouTermos;

  return errors;
};

export const calcularForcaSenha = (senha: string) => {
  const value = String(senha || '');
  let score = 0;
  if (value.length >= 8) score += 20;
  if (/[A-Z]/.test(value)) score += 20;
  if (/[a-z]/.test(value)) score += 20;
  if (/\d/.test(value)) score += 20;
  if (/[^A-Za-z0-9]/.test(value)) score += 20;

  if (score <= 20) return { score, label: 'Fraca', color: 'bg-red-500' };
  if (score <= 40) return { score, label: 'Média', color: 'bg-orange-500' };
  if (score <= 60) return { score, label: 'Boa', color: 'bg-yellow-500' };
  return { score, label: 'Forte', color: 'bg-green-500' };
};

const parseJson = async (res: Response) => {
  return res.json().catch(() => ({}));
};

export const verificarEmailDuplicado = async (email: string) => {
  const normalized = normalizarEmail(email);
  if (!normalized || !EMAIL_REGEX.test(normalized)) return { exists: false };
  if (isReservedEmail(normalized)) {
    return { exists: true, reserved: true, message: 'Este e-mail já está em uso no sistema.' };
  }

  const res = await fetch(`${API_BASE}/usuarios/check-email?email=${encodeURIComponent(normalized)}`, {
    headers: { Authorization: `Bearer ${publicAnonKey}` },
  });
  const data = await parseJson(res);
  return {
    exists: Boolean(data?.exists),
    reserved: false,
    message: data?.exists ? 'Este e-mail já está cadastrado.' : '',
  };
};

export const registrarUsuario = async (payload: { nome: string; email: string; senha: string }) => {
  const res = await fetch(`${API_BASE}/usuarios/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
    },
    body: JSON.stringify({
      nome: payload.nome.trim(),
      email: normalizarEmail(payload.email),
      senha: payload.senha,
    }),
  });

  const data = await parseJson(res);
  if (!res.ok) {
    throw new Error(String(data?.error || 'Não foi possível concluir o cadastro.'));
  }
  return data;
};

export const loginUsuarioRegistrado = async (payload: { login: string; nome: string; senha: string }) => {
  const res = await fetch(`${API_BASE}/usuarios/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publicAnonKey}`,
    },
    body: JSON.stringify({
      login: String(payload.login || '').trim(),
      nome: String(payload.nome || '').trim(),
      senha: payload.senha,
    }),
  });

  const data = await parseJson(res);
  if (!res.ok) return null;
  return data?.user || null;
};
