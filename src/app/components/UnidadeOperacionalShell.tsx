import { ReactNode, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ClipboardList,
  FlaskConical,
  History,
  Home,
  LogOut,
  Package,
  PackageCheck,
  PlusCircle,
  TestTube2,
  type LucideIcon,
} from 'lucide-react';
import { getSession, setSession } from '../utils/session';
import { hasModuleAccess } from '../utils/accessControl';
import {
  buscarMinhaMatrizConfiguracao,
  obterLogoMatrizSalvaLocal,
  salvarLogoMatrizSalvaLocal,
} from '../utils/matrizConfiguracoesApi';
import { LAB_INFO } from '../data/labInfo';

type UnidadeTabKey = 'dashboard' | 'nova-solicitacao' | 'estoque' | 'historico' | 'amostras' | 'triagem';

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
  description: string;
  icon: LucideIcon;
  softBgClass: string;
}> = [
    {
      key: 'dashboard',
      label: 'Dashboard',
      description: 'Visão geral da unidade e atalhos rápidos.',
      icon: Home,
      softBgClass: 'bg-blue-50 text-blue-600',
    },
    {
      key: 'nova-solicitacao',
      label: 'Nova Solicitação',
      description: 'Criar pedido de abastecimento para a matriz.',
      icon: PlusCircle,
      softBgClass: 'bg-indigo-50 text-indigo-600',
    },
    {
      key: 'estoque',
      label: 'Meu Estoque',
      description: 'Disponibilidade local e controle de insumos.',
      icon: Package,
      softBgClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      key: 'historico',
      label: 'Histórico',
      description: 'Movimentações e solicitações anteriores.',
      icon: History,
      softBgClass: 'bg-amber-50 text-amber-600',
    },
    {
      key: 'amostras',
      label: 'Amostras',
      description: 'Rastreabilidade e fluxo interno de coleta.',
      icon: TestTube2,
      softBgClass: 'bg-violet-50 text-violet-600',
    },
    {
      key: 'triagem',
      label: 'Triagem das Coletas',
      description: 'Bipagem física e triagem das coletas.',
      icon: ClipboardList,
      softBgClass: 'bg-teal-50 text-teal-600',
    },
  ];

const getPathByKey = (key: UnidadeTabKey, slug: string) => {
  if (key === 'dashboard') return `/dashboard-unidade/${slug}`;
  if (key === 'nova-solicitacao') return `/nova-solicitacao/${slug}`;
  if (key === 'estoque') return `/estoque-unidade/${slug}`;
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
  const matrizNome = session?.matrizNome || LAB_INFO.nome;
  const [logoUrl, setLogoUrl] = useState<string>(
    () => session?.matrizLogoUrl || obterLogoMatrizSalvaLocal() || ''
  );

  useEffect(() => {
    let montado = true;
    const buscarLogo = async () => {
      const salvaLocal = obterLogoMatrizSalvaLocal();
      if (salvaLocal && montado) {
        setLogoUrl(salvaLocal);
      }
      try {
        const matriz = await buscarMinhaMatrizConfiguracao();
        if (montado && matriz?.logoUrl) {
          setLogoUrl(matriz.logoUrl);
          salvarLogoMatrizSalvaLocal(matriz.logoUrl);
        }
      } catch {
        // silencioso
      }
    };
    void buscarLogo();
    return () => {
      montado = false;
    };
  }, []);

  const currentItem = NAV_ITEMS.find((item) => item.key === active) || NAV_ITEMS[0];

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (!session) return true;
    if (item.key === 'dashboard') return true;
    if (item.key === 'nova-solicitacao' || item.key === 'historico') {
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
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sair
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-col md:flex-row">
        <aside className="w-full md:w-72 bg-[#F8FAFF] border-b md:border-b-0 md:border-r border-[#E5E8F0] md:min-h-[calc(100vh-57px)] flex flex-col">
          <div className="hidden md:block px-3 pt-3 pb-2 space-y-2.5">
            <div className="rounded-2xl border border-[#DCE5FF] bg-gradient-to-br from-[#1F3C88] via-[#3558C8] to-[#6B8CFF] px-4 py-4 text-white shadow-sm">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/25 bg-white/20 shadow-sm backdrop-blur ring-2 ring-white/20">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Logo da matriz"
                      className="h-full w-full rounded-full object-cover object-center"
                    />
                  ) : (
                    <FlaskConical className="w-5 h-5 text-white" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-[0.14em] text-white/75">
                    Painel da unidade
                  </div>
                  <div className="mt-1 text-base font-semibold leading-tight truncate">{nome}</div>
                  <div className="mt-1 text-xs text-white/80 truncate">{matrizNome}</div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E8F0] bg-white/90 px-3 py-2">
              <div className="text-[11px] uppercase tracking-[0.12em] text-gray-400">Área atual</div>
              <div className="mt-1 text-sm font-semibold text-gray-900">{currentItem.label}</div>
              <div className="mt-1 text-xs text-gray-500">{currentItem.description}</div>
            </div>
          </div>

          <nav className="p-3 pt-2 flex gap-1.5 md:gap-1 md:flex-col overflow-x-auto md:overflow-visible">
            {visibleNavItems.map((item) => {
              const IconComponent = item.icon;
              const isActive = active === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => slugAtual && navigate(getPathByKey(item.key, slugAtual))}
                  className={`w-auto md:w-full shrink-0 flex items-center gap-2.5 text-left px-2.5 py-2 rounded-xl transition text-sm whitespace-nowrap active:scale-[0.98] cursor-pointer ${isActive
                      ? 'bg-[#EEF2FF] text-[#3558C8] font-medium shadow-sm'
                      : 'text-gray-600 hover:bg-white hover:text-gray-900'
                    }`}
                >
                  <span
                    className={`rounded-xl h-9 w-9 flex items-center justify-center shrink-0 ${item.softBgClass}`}
                  >
                    <IconComponent className="h-[18px] w-[18px]" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
