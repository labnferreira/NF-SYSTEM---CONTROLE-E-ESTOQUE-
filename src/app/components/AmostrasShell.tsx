import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowLeft, History, LayoutDashboard } from 'lucide-react';
import { AmostrasUser } from '../utils/amostrasApi';
import { registerNavigationVisit } from '../utils/appNavigationStats';
import { getSession } from '../utils/session';
import { resolverCapacidadesAmostras } from '../utils/amostrasPermissoes';

type Props = {
  title: string;
  user: AmostrasUser;
  children: React.ReactNode;
};

const navItems: { key: 'dashboard' | 'historico'; to: string; label: string; icon: any }[] = [
  { key: 'dashboard', to: '/app/amostras', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'historico', to: '/app/coleta', label: 'Triagem de amostras', icon: History },
];

export default function AmostrasShell({ title, user, children }: Props) {
  const location = useLocation();
  const session = getSession();
  const capacidades = resolverCapacidadesAmostras(session, user);
  const fromUnidadeSlug = new URLSearchParams(location.search).get('fromUnidade') || '';
  const isContextoUnidade = Boolean(fromUnidadeSlug) || session?.role === 'unidade';
  const withContext = (path: string) =>
    fromUnidadeSlug ? `${path}?fromUnidade=${encodeURIComponent(fromUnidadeSlug)}` : path;
  const visibleNavItems = navItems
    .filter((item) => capacidades.telasDisponiveis.includes(item.key))
    .map((item) => {
      if (item.key === 'historico' && isContextoUnidade) {
        return {
          ...item,
          to: withContext('/app/amostras/historico'),
          label: 'Histórico de envios',
        };
      }
      return {
        ...item,
        to: withContext(item.to),
      };
    });
  const currentNavItem =
    visibleNavItems.find((item) => location.pathname === item.to.split('?')[0]) ||
    visibleNavItems.find((item) => location.pathname.startsWith(item.to.split('?')[0])) ||
    null;
  const voltarParaDashboard = fromUnidadeSlug ? `/dashboard-unidade/${encodeURIComponent(fromUnidadeSlug)}` : '/app';
  const voltarParaDashboardLabel = fromUnidadeSlug ? 'Voltar ao dashboard da unidade' : 'Voltar ao dashboard';

  useEffect(() => {
    if (!currentNavItem) return;
    const pathBase = currentNavItem.to.split('?')[0];
    registerNavigationVisit({
      key: 'amostras',
      label: 'Amostras',
      path: pathBase,
    });
  }, [currentNavItem]);

  return (
    <div className="min-h-[calc(100vh-140px)] bg-zinc-50">
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
        <aside className="rounded-xl border border-zinc-200 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200">
            <div className="text-indigo-600 font-bold tracking-tight">Controle Amostras</div>
            <div className="mt-3 inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
              {capacidades.perfilLabel}
            </div>
            <p className="mt-2 text-xs leading-5 text-zinc-500">{capacidades.descricaoPerfil}</p>
          </div>

          <div className="p-3 space-y-2">
            <div className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider px-2">Menu</div>
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to.split('?')[0];
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    active ? 'bg-indigo-50 text-indigo-700' : 'text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="p-4 border-t border-zinc-200 mt-2">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-sm font-semibold">
                {(user.full_name || user.username || '?').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-900 truncate">{user.full_name || user.username}</div>
                <div className="text-xs text-zinc-500 truncate">{String(user.role || '')}</div>
              </div>
            </div>
          </div>
        </aside>

        <main className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                to={voltarParaDashboard}
                aria-label={voltarParaDashboardLabel}
                title={voltarParaDashboardLabel}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-2xl font-bold text-zinc-900 tracking-tight">{title}</h1>
            </div>
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
