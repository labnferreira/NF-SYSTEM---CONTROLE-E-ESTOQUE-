import { useNavigate } from 'react-router';

export type CotacaoTabValue = 'lista' | 'especificacoes' | 'biblioteca' | 'fornecedores' | 'final' | 'grupos';

const tabPathMap: Record<CotacaoTabValue, string> = {
  lista: '/cotacao',
  especificacoes: '/cotacao/especificacoes',
  biblioteca: '/cotacao/pdfs',
  fornecedores: '/cotacao/fornecedores',
  final: '/cotacao/final',
  grupos: '/cotacao/grupos',
};

type CotacaoTabsNavProps = {
  value: CotacaoTabValue;
};

export default function CotacaoTabsNav({ value }: CotacaoTabsNavProps) {
  const navigate = useNavigate();
  const activePrimaryValue = value === 'especificacoes' ? 'lista' : value;

  const flowItems: Array<{
    value: 'lista' | 'biblioteca' | 'final';
    label: string;
    badgeDesc?: string;
  }> = [
    { value: 'lista', label: 'Cotação' },
    { value: 'biblioteca', label: 'Pré-visualização' },
    { value: 'final', label: 'Pedidos' },
  ];

  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-2.5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
      {/* Navegação principal */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {flowItems.map((item) => {
          const active = activePrimaryValue === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => navigate(tabPathMap[item.value])}
              className={`group relative flex items-center rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-200 cursor-pointer ${
                active
                  ? 'bg-[#3558C8] text-white shadow-md shadow-[#3558C8]/25 ring-1 ring-[#3558C8]'
                  : 'bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF2FF] hover:text-[#3558C8] border border-slate-200/80'
              }`}
            >
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Ações de Apoio: Histórico e Fornecedores */}
      <div className="flex flex-wrap items-center justify-start lg:justify-end gap-2 pt-2 border-t border-slate-100 lg:pt-0 lg:border-t-0">
        {/* Histórico */}
        <button
          type="button"
          onClick={() => navigate(tabPathMap['grupos'])}
          className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
            activePrimaryValue === 'grupos'
              ? 'bg-[#3558C8] text-white shadow-md shadow-[#3558C8]/25 ring-1 ring-[#3558C8]'
              : 'border border-slate-200/80 bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF2FF] hover:text-[#3558C8]'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span>Histórico</span>
        </button>

        {/* Fornecedores */}
        <button
          type="button"
          onClick={() => navigate(tabPathMap['fornecedores'])}
          className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition cursor-pointer ${
            activePrimaryValue === 'fornecedores'
              ? 'bg-[#3558C8] text-white shadow-md shadow-[#3558C8]/25 ring-1 ring-[#3558C8]'
              : 'border border-slate-200/80 bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF2FF] hover:text-[#3558C8]'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
            />
          </svg>
          <span>Fornecedores</span>
        </button>
      </div>
    </div>
  );
}
