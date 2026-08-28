import { useState } from 'react';
import { Link } from 'react-router';
import { Clock, FileText, Receipt, Sparkles, TrendingUp, Wallet } from 'lucide-react';

type ModuloEmBreve = 'contas_pagar' | 'faturamento' | null;

export default function FinanceiroHome() {
  const [moduloEmBreve, setModuloEmBreve] = useState<ModuloEmBreve>(null);

  const handleModuloClick = (modulo: ModuloEmBreve) => {
    setModuloEmBreve(modulo);
  };

  return (
    <div className="space-y-6">
      {moduloEmBreve ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-center justify-between shadow-sm animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="font-semibold text-amber-950">
                Módulo em desenvolvimento
              </p>
              <p className="text-xs text-amber-800">
                Esta funcionalidade estará disponível em breve. Utilize o botão <span className="font-semibold">DESPESAS</span> para registrar entradas e lançamentos financeiros.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModuloEmBreve(null)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-amber-800 hover:bg-amber-100 transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      ) : null}

      <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 sm:p-10 lg:p-14 shadow-sm">
        <div className="max-w-4xl mx-auto flex flex-col items-center justify-center space-y-8">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Gestão Financeira
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1D2939]">
              Painel Financeiro
            </h2>
            <p className="text-sm text-gray-500 max-w-md mx-auto">
              Selecione o fluxo operacional para gerenciar despesas, contas, receitas e faturamento do laboratório.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 w-full max-w-3xl">
            {/* Contas a pagar */}
            <button
              type="button"
              onClick={() => handleModuloClick('contas_pagar')}
              className="w-full h-32 sm:h-36 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex items-center px-6 sm:px-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20"
            >
              <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                <Wallet className="w-6 h-6" />
              </div>
              <div className="flex-1 text-center px-2">
                <span className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-wider text-white">
                  Contas a pagar
                </span>
              </div>
              <div className="w-12 shrink-0 opacity-0 pointer-events-none" aria-hidden="true" />
            </button>

            {/* DESPESAS -> /app/financeiro/despesas */}
            <Link
              to="/app/financeiro/despesas"
              className="w-full h-32 sm:h-36 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex items-center px-6 sm:px-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20"
            >
              <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                <Receipt className="w-6 h-6" />
              </div>
              <div className="flex-1 text-center px-2">
                <span className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-wider text-white">
                  DESPESAS
                </span>
              </div>
              <div className="w-12 shrink-0 opacity-0 pointer-events-none" aria-hidden="true" />
            </Link>

            {/* RECEITA -> /app/financeiro/receita */}
            <Link
              to="/app/financeiro/receita"
              className="w-full h-32 sm:h-36 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex items-center px-6 sm:px-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20"
            >
              <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                <TrendingUp className="w-6 h-6" />
              </div>
              <div className="flex-1 text-center px-2">
                <span className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-wider text-white">
                  RECEITA
                </span>
              </div>
              <div className="w-12 shrink-0 opacity-0 pointer-events-none" aria-hidden="true" />
            </Link>

            {/* FATURAMENTO */}
            <button
              type="button"
              onClick={() => handleModuloClick('faturamento')}
              className="w-full h-32 sm:h-36 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex items-center px-6 sm:px-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20"
            >
              <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                <FileText className="w-6 h-6" />
              </div>
              <div className="flex-1 text-center px-2">
                <span className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-wider text-white">
                  FATURAMENTO
                </span>
              </div>
              <div className="w-12 shrink-0 opacity-0 pointer-events-none" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
