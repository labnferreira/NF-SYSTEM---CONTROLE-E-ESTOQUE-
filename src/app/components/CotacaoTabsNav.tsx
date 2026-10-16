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
    step: string;
    label: string;
    badgeDesc?: string;
  }> = [
    { value: 'lista', step: '1', label: 'Cotação' },
    { value: 'biblioteca', step: '2', label: 'Pré-visualização' },
    { value: 'final', step: '3', label: 'Pedidos' },
  ];

  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-2.5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
      {/* Fluxo Sequencial 1, 2, 3 */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {flowItems.map((item, index) => {
          const active = activePrimaryValue === item.value;
          return (
            <div key={item.value} className="flex items-center">
              <button
                type="button"
                onClick={() => navigate(tabPathMap[item.value])}
                className={`group relative flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-200 cursor-pointer ${
                  active
                    ? 'bg-[#3558C8] text-white shadow-md shadow-[#3558C8]/25 ring-1 ring-[#3558C8]'
                    : 'bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF2FF] hover:text-[#3558C8] border border-slate-200/80'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold transition ${
                    active
                      ? 'bg-white text-[#3558C8]'
                      : 'bg-slate-200 text-slate-600 group-hover:bg-[#C7D2FE] group-hover:text-[#3558C8]'
                  }`}
                >
                  {item.step}
                </span>
                <span>{item.label}</span>
              </button>

              {index < flowItems.length - 1 && (
                <div className="hidden sm:flex items-center px-1 text-slate-300">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              )}
            </div>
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
