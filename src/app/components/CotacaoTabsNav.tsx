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
  const flowItems: Array<{ value: 'lista' | 'biblioteca' | 'final'; label: string }> = [
    { value: 'lista', label: '1. Cotação' },
    { value: 'biblioteca', label: '2. Pré-visualização' },
    { value: 'final', label: '3. Pedidos' },
  ];
  const secondaryItems: Array<{ value: 'grupos' | 'fornecedores'; label: string }> = [
    { value: 'grupos', label: 'Histórico' },
    { value: 'fornecedores', label: 'Fornecedores' },
  ];

  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl border border-[#E5E8F0] bg-white p-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap gap-2">
        {flowItems.map((item) => {
          const active = activePrimaryValue === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => navigate(tabPathMap[item.value])}
              className={`rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-[#4169E1] text-white'
                  : 'border border-[#E5E8F0] bg-[#F8FAFC] text-gray-700 hover:bg-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {secondaryItems.map((item) => {
          const active = activePrimaryValue === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => navigate(tabPathMap[item.value])}
              className={`rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-[#4169E1] text-white'
                  : 'border border-[#E5E8F0] bg-[#F8FAFC] text-gray-700 hover:bg-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
