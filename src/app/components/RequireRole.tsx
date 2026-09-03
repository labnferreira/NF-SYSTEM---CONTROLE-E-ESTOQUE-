import type { ReactElement } from 'react';
import { Navigate, useParams } from 'react-router';
import { getSession, UserRole } from '../utils/session';
import { hasModuleAccess } from '../utils/accessControl';
import { isUnidadeAtiva } from '../utils/unidadesApi';

type Props = {
  allow: UserRole[];
  enforceUnidadeSlug?: boolean;
  moduleKey?: string;
  action?: 'read' | 'write' | 'delete';
  children: ReactElement;
};

export default function RequireRole({ allow, enforceUnidadeSlug, moduleKey, action = 'read', children }: Props) {
  const session = getSession();
  const params = useParams<{ slug?: string }>();

  if (!session) return <Navigate to="/" replace />;

  const roleAllowed = allow.includes(session.role);
  const moduleAllowed = moduleKey ? hasModuleAccess(session, moduleKey, action) : false;

  if (!roleAllowed && !moduleAllowed) {
    if (session.role === 'admin') {
      return <Navigate to="/dashboard-admin" replace />;
    }
    return <Navigate to="/app" replace />;
  }

  // Verifica se a unidade do usuário ou a unidade acessada está desativada
  const slug = params.slug || session.unidadeSlug;
  if (slug && !isUnidadeAtiva(slug)) {
    // Gestores e admin ainda podem gerenciar em /app/configuracoes/unidades, mas rotas operacionais de unidade ficam bloqueadas
    if (session.role === 'unidade' || enforceUnidadeSlug) {
      return (
        <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 p-6 shadow-sm text-center space-y-4">
            <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center mx-auto">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Unidade Desativada</h2>
              <p className="text-xs text-gray-500 mt-1">
                O acesso aos módulos operacionais desta unidade foi temporariamente suspenso pela administração da matriz.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  window.location.href = '/';
                }}
                className="w-full py-2.5 px-4 bg-gray-900 hover:bg-black text-white text-xs font-semibold rounded-xl transition"
              >
                Sair / Voltar ao Início
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  if (enforceUnidadeSlug && session.role === 'unidade') {
    const slug = params.slug;
    if (slug && session.unidadeSlug && slug !== session.unidadeSlug) {
      return <Navigate to="/app" replace />;
    }
  }

  return children;
}
