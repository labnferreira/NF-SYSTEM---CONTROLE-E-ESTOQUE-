export default function Relatorios() {
  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="bg-white border border-[#E5E8F0] rounded-2xl sm:rounded-xl p-5 sm:p-6 shadow-xs">
        <h1 className="text-gray-900 text-base sm:text-lg font-semibold">Relatórios</h1>
        <p className="text-xs sm:text-sm text-gray-500 mt-2 leading-relaxed">
          Relatórios operacionais (produção, tempo de resposta, consumo de insumos, pendências e indicadores de qualidade). Este módulo é restrito ao gestor.
        </p>
      </div>
    </div>
  );
}
