import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { ADMIN_USERS } from '../data/authUsers';
import { setSession } from '../utils/session';
import { loginUsuarioRegistrado } from '../utils/usuarioCadastro';
import { solicitarLinkResetSenhaAcesso } from '../utils/adminMatrizesApi';
import { normalizarEmail, validarEmail } from '../utils/usuarioCadastro';
import { isUnidadeAtiva } from '../utils/unidadesApi';
import { limparNotificacaoSupervisorVista } from '../utils/supervisorEstoqueAlerta';

const DEMO_MATRIZ_SESSION = {
  matrizId: 'demo-matriz',
  matrizSlug: 'demo-matriz',
  matrizNome: 'Matriz Demonstracao',
  matrizGestorNome: 'Rafael',
  matrizCodigo: '0001',
};

export default function Login() {
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState('');
  const [nome, setNome] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotFeedback, setForgotFeedback] = useState('');
  const [forgotForm, setForgotForm] = useState({
    login: '',
    usuario: '',
    email: '',
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError('');

    try {
      const id = String(loginId || '').trim();
      const nomeValue = String(nome || '').trim();
      const firstName = nomeValue.split(/\s+/).filter(Boolean)[0] || '';

      const adminMatch = ADMIN_USERS.find(
        (u) => String((u as any)?.loginId || '').trim() === id && u.password === password
      );
      if (adminMatch) {
        const expected = String((adminMatch as any)?.firstName || '').trim().toLowerCase();
        if (expected && firstName && expected !== firstName.toLowerCase()) {
          setError('ID, nome ou senha incorretos.');
          return;
        }

        const isAdmin = adminMatch.role === 'admin';
        setSession({
          role: adminMatch.role,
          nome: adminMatch.label,
          email: adminMatch.email,
          ...(isAdmin ? {} : DEMO_MATRIZ_SESSION),
          permissions: {
            manageStock: adminMatch.role === 'gestor',
          },
        });
        limparNotificacaoSupervisorVista();
        navigate(adminMatch.role === 'admin' ? adminMatch.route : '/app');
        return;
      }

      const user = await loginUsuarioRegistrado({ login: id, nome: firstName, senha: password });
      if (user?.email) {
        const role =
          user.role === 'admin'
            ? 'admin'
            : user.role === 'auditoria'
              ? 'auditoria'
              : user.role === 'unidade'
                ? 'unidade'
                : user.role === 'tecnico'
                  ? 'tecnico'
                  : user.role === 'recepcao'
                    ? 'recepcao'
                    : 'gestor';

        if (role === 'unidade' && user.unidadeSlug && !isUnidadeAtiva(user.unidadeSlug)) {
          setError('O acesso desta unidade foi temporariamente desativado pela matriz. Contate a administração.');
          return;
        }

        const organizationalLevel =
          user.organizationalLevel || (user as any)?.nivel || (user as any)?.organizational_level;

        setSession({
          role,
          nome: user.nome,
          email: user.email,
          unidadeSlug: user.unidadeSlug,
          matrizId: user.matrizId,
          matrizSlug: user.matrizSlug,
          matrizNome: user.matrizNome,
          matrizGestorNome: user.matrizGestorNome,
          matrizCodigo: user.matrizCodigo,
          ...(organizationalLevel ? { organizationalLevel } : {}),
          permissions: user.permissions,
        });

        limparNotificacaoSupervisorVista();

        if (role === 'admin') {
          navigate('/dashboard-admin');
        } else if (user.unidadeSlug && user.unidadeSlug !== 'matriz' && user.unidadeSlug !== '__matriz__') {
          navigate(`/dashboard-unidade/${user.unidadeSlug}`);
        } else if (role === 'unidade' && user.unidadeSlug) {
          navigate(`/dashboard-unidade/${user.unidadeSlug}`);
        } else {
          navigate('/app');
        }
        return;
      }

      setError('ID, nome ou senha incorretos.');
    } catch {
      setError('Não foi possível acessar o servidor de autenticação. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (forgotLoading) return;

    const loginValue = String(forgotForm.login || '').replace(/\D/g, '').slice(0, 4);
    const usuarioValue = String(forgotForm.usuario || '').trim();
    const emailValue = normalizarEmail(forgotForm.email);
    const emailErro = validarEmail(emailValue);

    if (!loginValue || loginValue.length !== 4) {
      setForgotError('Informe um ID de laboratório válido.');
      setForgotFeedback('');
      return;
    }
    if (!usuarioValue) {
      setForgotError('Informe o usuário.');
      setForgotFeedback('');
      return;
    }
    if (emailErro) {
      setForgotError(emailErro);
      setForgotFeedback('');
      return;
    }

    try {
      setForgotLoading(true);
      setForgotError('');
      setForgotFeedback('');
      const result = await solicitarLinkResetSenhaAcesso({
        login: loginValue,
        usuario: usuarioValue,
        email: emailValue,
      });
      setForgotFeedback(`Link de redefinição enviado para ${result.email}. Verifique sua caixa de entrada.`);
      setForgotForm({ login: '', usuario: '', email: '' });
    } catch (e) {
      setForgotError(e instanceof Error ? e.message : 'Não foi possível enviar o link de redefinição.');
      setForgotFeedback('');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-4">
      <div className="w-full max-w-xl space-y-5">

        {/* Logo + Título */}
        <div className="text-center">
          <div className="relative mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-[24px] bg-gradient-to-br from-[#1E4ED8] via-[#4169E1] to-[#7AA2FF] shadow-[0_16px_32px_rgba(65,105,225,0.28)] ring-1 ring-white/60">
            <div className="absolute inset-[7px] rounded-[20px] border border-white/18 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.22),_transparent_55%)]" />
            <svg className="relative h-10 w-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M6.75 7.75h10.5a1.5 1.5 0 011.5 1.5v7a2 2 0 01-2 2h-9.5a2 2 0 01-2-2v-7a1.5 1.5 0 011.5-1.5z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M9 7.75V6.5A2.5 2.5 0 0111.5 4h1A2.5 2.5 0 0115 6.5v1.25" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M8.5 12h7" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M9.25 15h3.5" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M15.25 14.25l1.25 1.25 2.25-2.75" />
            </svg>
            <div className="absolute -right-1.5 -top-1.5 flex h-7 min-w-7 items-center justify-center rounded-full border border-white/70 bg-white px-1.5 text-[10px] font-semibold tracking-[0.18em] text-[#3558C8] shadow-sm">
              NF
            </div>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">NF System - Controle e Estoque</h1>
          <p className="mt-1 text-sm text-gray-500">Controle inteligente de estoque, entradas e operação em um só lugar.</p>
        </div>

        {/* Card de login */}
        <div className="bg-white rounded-xl border border-[#E5E8F0] shadow-sm p-6">
          <h2 className="text-gray-700 mb-5">Entrar</h2>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm text-gray-500 mb-1.5">ID</label>
              <input
                type="text"
                inputMode="numeric"
                value={loginId}
                onChange={(e) => { setLoginId(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(''); }}
                className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                placeholder="0000"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1.5">Usuário</label>
              <input
                type="text"
                value={nome}
                onChange={(e) => { setNome(e.target.value); setError(''); }}
                className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                placeholder="Primeiro nome ou usuário"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1.5">Senha</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(''); }}
                  className="w-full rounded-lg border border-[#E5E8F0] bg-[#F5F7FB] px-4 py-3 pr-12 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#4169E1]/30"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-gray-400 transition hover:text-[#4169E1]"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  className="text-sm font-medium text-[#4169E1] transition hover:text-[#3558C8]"
                >
                  Esqueci minha senha
                </button>
              </div>
            </div>

            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#4169E1] hover:bg-[#3558C8] text-white font-medium py-3 px-4 rounded-lg transition"
            >
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>
        </div>

      </div>

      {showForgotPassword ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#E5E8F0] bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4169E1]">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-gray-900">Redefinir senha</h3>
                <p className="mt-1 text-sm leading-6 text-gray-600">
                  Informe os dados do acesso para receber um link seguro de redefinição no e-mail cadastrado.
                </p>
              </div>
            </div>

            <form onSubmit={handleForgotPassword} className="mt-5 space-y-4">
              <label className="block">
                <span className="block text-sm text-gray-600 mb-1.5">ID do laboratório</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={forgotForm.login}
                  onChange={(e) => {
                    setForgotForm((prev) => ({ ...prev, login: e.target.value.replace(/\D/g, '').slice(0, 4) }));
                    setForgotError('');
                    setForgotFeedback('');
                  }}
                  placeholder="id do laboratório"
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                />
              </label>

              <label className="block">
                <span className="block text-sm text-gray-600 mb-1.5">Usuário</span>
                <input
                  type="text"
                  value={forgotForm.usuario}
                  onChange={(e) => {
                    setForgotForm((prev) => ({ ...prev, usuario: e.target.value }));
                    setForgotError('');
                    setForgotFeedback('');
                  }}
                  placeholder="nome de usuário"
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                />
              </label>

              <label className="block">
                <span className="block text-sm text-gray-600 mb-1.5">Email</span>
                <input
                  type="email"
                  value={forgotForm.email}
                  onChange={(e) => {
                    setForgotForm((prev) => ({ ...prev, email: e.target.value }));
                    setForgotError('');
                    setForgotFeedback('');
                  }}
                  placeholder="email"
                  className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                />
              </label>

              {forgotError ? (
                <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{forgotError}</p>
              ) : null}

              {forgotFeedback ? (
                <p className="text-sm text-green-700 bg-green-50 border border-green-100 rounded-lg px-3 py-2">{forgotFeedback}</p>
              ) : null}

              <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3 text-sm text-gray-600">
                O link é temporário e será enviado apenas se os dados informados corresponderem ao acesso cadastrado.
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPassword(false);
                    setForgotError('');
                    setForgotFeedback('');
                  }}
                  className="flex-1 rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-[#F8FAFC]"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="flex-1 rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#3558C8] disabled:opacity-70"
                >
                  {forgotLoading ? 'Enviando...' : 'Enviar link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
