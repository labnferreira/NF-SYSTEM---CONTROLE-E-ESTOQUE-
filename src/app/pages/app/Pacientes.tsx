export default function Pacientes() {
  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="bg-white border border-[#E5E8F0] rounded-2xl sm:rounded-xl p-5 sm:p-6 shadow-xs">
        <h1 className="text-gray-900 text-base sm:text-lg font-semibold">Pacientes</h1>
        <p className="text-xs sm:text-sm text-gray-500 mt-2 leading-relaxed">
          Cadastro, atualização e busca de pacientes. Este módulo está preparado para receber as rotinas do laboratório (dados pessoais, documentos, convênios e histórico).
        </p>
      </div>
    </div>
  );
}
