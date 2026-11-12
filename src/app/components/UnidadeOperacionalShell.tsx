import { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { getSession, setSession } from '../utils/session';
import { hasModuleAccess } from '../utils/accessControl';

type UnidadeTabKey = 'dashboard' | 'nova-solicitacao' | 'estoque' | 'receber' | 'historico' | 'amostras' | 'triagem';

type Props = {
  slug?: string;
  active: UnidadeTabKey;
  title: string;
  subtitle: string;
  unidadeNome?: string;
  children: ReactNode;
  headerActions?: ReactNode;
};

const NAV_ITEMS: Array<{
  key: UnidadeTabKey;
  label: string;
  icon: string;
}> = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  {
    key: 'nova-solicitacao',
    label: 'Nova Solicitação',
    icon: 'M12 4v16m8-8H4',
  },
  {
    key: 'estoque',
    label: 'Meu Estoque',
    icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  },
  {
    key: 'receber',
    label: 'Receber Materiais',
    icon: 'M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10',
  },
  {
    key: 'historico',
    label: 'Histórico',
    icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    key: 'amostras',
    label: 'Amostras',
    icon: 'M19.428 15.428a2 2 0 00-1.428-.595h-1.5a2 2 0 01-2-2v-1.5a2 2 0 00-.595-1.428l-2.667-2.667a2 2 0 00-1.428-.595H8.5a2 2 0 00-2 2V18.5a2 2 0 002 2H18.5a2 2 0 002-2v-1.238a2 2 0 00-.595-1.428l-.477-.406z',
  },
  {
    key: 'triagem',
    label: 'Triagem das Coletas',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
];

const getPathByKey = (key: UnidadeTabKey, slug: string) => {
  if (key === 'dashboard') return `/dashboard-unidade/${slug}`;
  if (key === 'nova-solicitacao') return `/nova-solicitacao/${slug}`;
  if (key === 'estoque') return `/estoque-unidade/${slug}`;
  if (key === 'receber') return `/receber-materiais/${slug}`;
  if (key === 'amostras') return `/app/amostras?fromUnidade=${encodeURIComponent(slug)}`;
  if (key === 'triagem') return `/app/coleta?fromUnidade=${encodeURIComponent(slug)}`;
  return `/historico-unidade/${slug}`;
};

export default function UnidadeOperacionalShell({
  slug,
  active,
  title,
  subtitle,
  unidadeNome,
  children,
  headerActions,
}: Props) {
  const navigate = useNavigate();
  const session = getSession();
  const slugAtual = slug ?? '';
  const nome = unidadeNome || slugAtual || 'Unidade';

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (!session) return true;
    if (item.key === 'dashboard') return true;
    if (item.key === 'nova-solicitacao' || item.key === 'receber' || item.key === 'historico') {
      return hasModuleAccess(session, 'solicitacoes', 'read');
    }
    if (item.key === 'estoque') {
      return hasModuleAccess(session, 'estoque', 'read');
    }
    if (item.key === 'amostras') {
      return hasModuleAccess(session, 'amostras', 'read');
    }
    if (item.key === 'triagem') {
      return hasModuleAccess(session, 'coleta', 'read') || hasModuleAccess(session, 'amostras', 'read');
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[#4169E1] rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-2 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            </div>
            <div>
              <h1 className="text-gray-900">{title}</h1>
              <p className="text-xs text-gray-400">
                {nome} · {subtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {headerActions}
            <button
              onClick={() => {
                setSession(null);
                navigate('/');
              }}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Sair
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-col md:flex-row">
        <aside className="w-full md:w-60 bg-white border-b md:border-b-0 md:border-r border-[#E5E8F0] md:min-h-[calc(100vh-57px)]">
          <nav className="p-3 flex gap-1 md:gap-0.5 md:flex-col overflow-x-auto md:overflow-visible">
            {visibleNavItems.map((item) => (
              <button
                key={item.key}
                onClick={() => slugAtual && navigate(getPathByKey(item.key, slugAtual))}
                className={`w-auto md:w-full shrink-0 flex items-center gap-3 text-left px-3 py-2.5 rounded-lg transition text-sm whitespace-nowrap ${
                  active === item.key
                    ? 'bg-[#EEF2FF] text-[#4169E1] font-medium'
                    : 'text-gray-600 hover:bg-[#F5F7FB] hover:text-gray-900'
                }`}
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} />
                </svg>
                {item.label}
              </button>
            ))}
          </nav>
        </aside>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
