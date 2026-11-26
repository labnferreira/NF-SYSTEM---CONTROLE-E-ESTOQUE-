import { Link } from 'react-router';
import { getSession, UserRole } from '../utils/session';

export type ConfiguracoesTabValue = 'matriz' | 'equipe' | 'unidades';

type ConfiguracoesTabsNavProps = {
  value: ConfiguracoesTabValue;
};

const tabs = [
  { value: 'matriz', label: 'Dados da matriz', to: '/app/configuracoes' },
  { value: 'equipe', label: 'Equipe', to: '/app/configuracoes/equipe' },
  { value: 'unidades', label: 'Unidades', to: '/app/configuracoes/unidades' },
] as const;

export const getConfiguracoesTabs = (role?: UserRole) =>
  tabs.filter((tab) => {
    if (tab.value === 'matriz') return true;
    return role === 'gestor';
  });

export default function ConfiguracoesTabsNav({ value }: ConfiguracoesTabsNavProps) {
  const session = getSession();
  const visibleTabs = getConfiguracoesTabs(session?.role);

  return (
    <div className="rounded-2xl border border-[#E5E8F0] bg-white p-2">
      <nav className="flex flex-nowrap sm:flex-wrap gap-2 overflow-x-auto no-scrollbar" aria-label="Navegação de configurações">
        {visibleTabs.map((tab) => {
          const active = tab.value === value;
          return (
            <Link
              key={tab.value}
              to={tab.to}
              className={`rounded-xl px-4 py-2.5 min-h-[44px] flex items-center justify-center whitespace-nowrap text-xs sm:text-sm font-semibold transition ${
                active
                  ? 'bg-[#2952F3] text-white shadow-sm'
                  : 'text-[#475467] hover:bg-[#F5F7FB] hover:text-[#101828]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
