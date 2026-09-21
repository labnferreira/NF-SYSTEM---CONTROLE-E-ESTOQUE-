import { Link } from 'react-router';

type FinanceiroTabsNavProps = {
  value: 'dashboard' | 'despesas' | 'entrada' | 'listagem' | 'configuracoes';
};

const tabs = [
  { value: 'dashboard', label: 'Dashboard', to: '/app/financeiro/despesas/dashboard' },
  { value: 'despesas', label: 'Nova despesa', to: '/app/financeiro/despesas' },
  { value: 'listagem', label: 'Listagem', to: '/app/financeiro/listagem' },
  { value: 'configuracoes', label: 'Configurações', to: '/app/financeiro/configuracoes' },
] as const;

export default function FinanceiroTabsNav({ value }: FinanceiroTabsNavProps) {
  const normalizedValue = value === 'entrada' ? 'despesas' : value;

  return (
    <div className="rounded-2xl border border-[#E5E8F0] bg-white p-2">
      <nav className="flex flex-wrap items-center gap-2" aria-label="Navegação do financeiro">
        {tabs.map((tab) => {
          const active = tab.value === normalizedValue;
          const isConfig = tab.value === 'configuracoes';
          return (
            <Link
              key={tab.value}
              to={tab.to}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                isConfig ? 'ml-auto' : ''
              } ${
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
