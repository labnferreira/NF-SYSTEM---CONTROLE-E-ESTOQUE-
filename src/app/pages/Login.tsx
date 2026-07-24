import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ADMIN_USERS } from '../data/authUsers';
import { setSession } from '../utils/session';
import { loginUsuarioRegistrado } from '../utils/usuarioCadastro';

const DEMO_MATRIZ_SESSION = {
  matrizId: 'demo-matriz',
  matrizSlug: 'demo-matriz',
  matrizNome: 'Matriz Demonstracao',
  matrizCodigo: '0001',
};

export default function Login() {
  const navigate = useNavigate();
  const [loginId, setLoginId] = useState('');
  const [nome, setNome] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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

        setSession({
          role,
          nome: user.nome,
          email: user.email,
          unidadeSlug: user.unidadeSlug,
          matrizId: user.matrizId,
          matrizSlug: user.matrizSlug,
          matrizNome: user.matrizNome,
          matrizCodigo: user.matrizCodigo,
          permissions: user.permissions,
        });

        if (role === 'admin') {
          navigate('/dashboard-admin');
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

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-4">
      <div className="w-full max-w-xl space-y-5">

        {/* Logo + Título */}
        <div className="text-center">
          <div className="w-14 h-14 bg-[#4169E1] rounded-xl mx-auto mb-4 flex items-center justify-center shadow-md">
            <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          </div>
          <h1 className="text-gray-900">CircleLABs</h1>
          <p className="text-gray-400 mt-1 text-sm">Operações laboratoriais com unidades dinâmicas</p>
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
              <input
                type="password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none transition bg-[#F5F7FB]"
                placeholder="••••••••"
              />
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

        {/* Acesso rápido */}
        <div className="bg-white rounded-xl border border-[#E5E8F0] shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-medium text-gray-600">Acesso rápido</p>
            <span className="text-xs bg-[#EEF2FF] text-[#4169E1] px-2 py-0.5 rounded-full">DEMONSTRAÇÃO</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
            {ADMIN_USERS.map((user) => (
              <button
                key={user.email}
                onClick={() => {
                  const isAdmin = user.role === 'admin';
                  setSession({
                    role: user.role,
                    nome: user.label,
                    email: user.email,
                    ...(isAdmin ? {} : DEMO_MATRIZ_SESSION),
                    permissions: {
                      manageStock: user.role === 'gestor',
                    },
                  });
                  navigate(user.role === 'admin' ? user.route : '/app');
                }}
                className="flex items-center gap-3 bg-[#F5F7FB] hover:bg-[#EEF2FF] border border-[#E5E8F0] hover:border-[#4169E1]/30 text-gray-700 hover:text-[#4169E1] rounded-lg px-3 py-2.5 transition text-left group"
              >
                <div className="w-7 h-7 bg-[#EEF2FF] group-hover:bg-[#4169E1] text-[#4169E1] group-hover:text-white rounded-md flex items-center justify-center shrink-0 transition">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={user.iconPath} />
                  </svg>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium leading-tight truncate">{user.label}</div>
                  <div className="text-xs text-gray-400 leading-tight truncate">ID {(user as any).loginId}</div>
                </div>
              </button>
            ))}

          </div>

          <p className="text-xs text-gray-400 text-center">Todas as senhas de demonstração: <span className="font-mono font-medium text-gray-500">123456</span></p>
        </div>

      </div>
    </div>
  );
}
