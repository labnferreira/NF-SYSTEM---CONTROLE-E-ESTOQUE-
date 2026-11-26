import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  Building2,
  Clock,
  CreditCard,
  FileText,
  FolderArchive,
  Landmark,
  Receipt,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';

type ModuloEmBreve =
  | 'contas_pagar'
  | 'faturamento_prefeituras'
  | 'faturamento_unidades'
  | 'faturamento_planos'
  | null;

export default function FinanceiroHome() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [visao, setVisao] = useState<'principal' | 'faturamento' | 'contas'>(() => {
    const v = searchParams.get('visao') || searchParams.get('aba');
    if (v === 'faturamento') return 'faturamento';
    if (v === 'contas') return 'contas';
    return 'principal';
  });
  const [moduloEmBreve, setModuloEmBreve] = useState<ModuloEmBreve>(null);

  useEffect(() => {
    const v = searchParams.get('visao') || searchParams.get('aba');
    if (v === 'faturamento') {
      setVisao('faturamento');
    } else if (v === 'contas') {
      setVisao('contas');
    } else {
      setVisao('principal');
    }
  }, [searchParams]);

  const mudarVisao = (novaVisao: 'principal' | 'faturamento' | 'contas') => {
    setVisao(novaVisao);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (novaVisao === 'principal') {
        next.delete('visao');
        next.delete('aba');
      } else {
        next.set('visao', novaVisao);
      }
      return next;
    });
  };

  const handleModuloClick = (modulo: ModuloEmBreve) => {
    setModuloEmBreve(modulo);
  };

  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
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
                Esta funcionalidade estará disponível em breve no fluxo financeiro do laboratório.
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
          {visao === 'principal' ? (
            <>
              <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  Gestão Financeira
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#1D2939]">
                  Painel Financeiro
                </h2>
                <p className="text-sm text-gray-500 max-w-md mx-auto">
                  Selecione o fluxo operacional para gerenciar despesas, arquivos digitais, receitas e faturamento do laboratório.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 w-full max-w-4xl">
                {/* ARQUIVOS DIGITAIS (Abre HUB de Arquivos Digitais / Contas) */}
                <button
                  type="button"
                  onClick={() => mudarVisao('contas')}
                  aria-label="ARQUIVOS DIGITAIS"
                  className="w-full h-32 sm:h-36 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex items-center px-6 sm:px-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                    <FolderArchive className="w-6 h-6" />
                  </div>
                  <div className="flex-1 text-center px-2">
                    <span className="text-xl sm:text-2xl font-extrabold tracking-wider text-white">
                      ARQUIVOS DIGITAIS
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
                    <span className="text-xl sm:text-2xl font-extrabold tracking-wider text-white">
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
                    <span className="text-xl sm:text-2xl font-extrabold tracking-wider text-white">
                      RECEITA
                    </span>
                  </div>
                  <div className="w-12 shrink-0 opacity-0 pointer-events-none" aria-hidden="true" />
                </Link>

                {/* FATURAMENTO -> Abre HUB de Faturamento */}
                <button
                  type="button"
                  onClick={() => mudarVisao('faturamento')}
                  className="w-full h-32 sm:h-36 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex items-center px-6 sm:px-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <div className="flex-1 text-center px-2">
                    <span className="text-xl sm:text-2xl font-extrabold tracking-wider text-white">
                      FATURAMENTO
                    </span>
                  </div>
                  <div className="w-12 shrink-0 opacity-0 pointer-events-none" aria-hidden="true" />
                </button>
              </div>
            </>
          ) : visao === 'contas' ? (
            <>
              {/* SUB-HUB DE CONTAS */}
              <div className="w-full flex items-center justify-between pb-2 border-b border-gray-100">
                <button
                  type="button"
                  onClick={() => mudarVisao('principal')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E5E8F0] bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition shadow-xs cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-[#2952F3]" />
                  Voltar ao Painel Financeiro
                </button>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  Módulo de Arquivos Digitais
                </div>
              </div>

              <div className="text-center space-y-2">
                <h2 className="text-2xl sm:text-3xl font-bold text-[#1D2939]">
                  Hub de Arquivos Digitais
                </h2>
                <p className="text-sm text-gray-500 max-w-md mx-auto">
                  Selecione a operação para gerenciar contas a pagar, arquivos digitais ou despesas previstas.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 w-full max-w-3xl">
                {/* 1. Contas a Pagar -> /app/financeiro/contas-a-pagar */}
                <Link
                  to="/app/financeiro/contas-a-pagar"
                  className="w-full h-36 sm:h-40 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex flex-col justify-between p-6 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20 text-left"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center justify-between w-full">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                      <FolderArchive className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold text-blue-100 uppercase tracking-wider backdrop-blur-xs">
                      Saídas
                    </span>
                  </div>
                  <div className="mt-2">
                    <span className="text-lg sm:text-xl font-extrabold tracking-wide text-white block leading-snug">
                      Contas a Pagar
                    </span>
                    <span className="text-xs text-blue-100/90 font-medium block mt-1">
                      Boletos, arquivos digitais, depósitos e comprovantes
                    </span>
                  </div>
                </Link>

                {/* 2. Despesas Previstas */}
                <Link
                  to="/app/financeiro/contas-a-receber"
                  className="w-full h-36 sm:h-40 rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex flex-col justify-between p-6 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20 text-left"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center justify-between w-full">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-400/30 text-[10px] font-bold text-emerald-100 uppercase tracking-wider backdrop-blur-xs border border-emerald-300/30">
                      Previsão
                    </span>
                  </div>
                  <div className="mt-2">
                    <span className="text-lg sm:text-xl font-extrabold tracking-wide text-white block leading-snug">
                      Despesas Previstas
                    </span>
                    <span className="text-xs text-blue-100/90 font-medium block mt-1">
                      Previsão de despesas, faturas e saídas programadas
                    </span>
                  </div>
                </Link>
              </div>
            </>
          ) : (
            <>
              {/* SUB-HUB DE FATURAMENTO */}
              <div className="w-full flex items-center justify-between pb-2 border-b border-gray-100">
                <button
                  type="button"
                  onClick={() => mudarVisao('principal')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E5E8F0] bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition shadow-xs cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-[#2952F3]" />
                  Voltar ao Painel Financeiro
                </button>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  Módulo de Faturamento
                </div>
              </div>

              <div className="text-center space-y-2">
                <h2 className="text-2xl sm:text-3xl font-bold text-[#1D2939]">
                  Hub de Faturamento
                </h2>
                <p className="text-sm text-gray-500 max-w-md mx-auto">
                  Selecione o canal de faturamento para acompanhar convênios, contratos públicos e faturamento de unidades.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 w-full max-w-4xl">
                {/* 1. Faturamento das Prefeituras -> /app/financeiro/faturamento-prefeituras */}
                <Link
                  to="/app/financeiro/faturamento-prefeituras"
                  className="w-full min-h-[240px] sm:min-h-[260px] rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex flex-col justify-between p-6 sm:p-7 pb-7 sm:pb-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20 text-left"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center justify-between w-full">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition shadow-xs">
                      <Landmark className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white/15 text-[10px] font-bold text-blue-100 uppercase tracking-wider backdrop-blur-xs">
                      Público
                    </span>
                  </div>
                  <div className="mt-4">
                    <span className="text-lg sm:text-xl font-extrabold tracking-wide text-white block leading-snug">
                      Faturamento das Prefeituras
                    </span>
                    <span className="text-xs text-blue-100/90 font-medium block mt-2 leading-relaxed">
                      Contratos, valores pagos e pendentes
                    </span>
                  </div>
                </Link>

                {/* 2. Faturamento das Unidades -> /app/financeiro/faturamento/unidades */}
                <Link
                  to="/app/financeiro/faturamento/unidades"
                  className="w-full min-h-[240px] sm:min-h-[260px] rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex flex-col justify-between p-6 sm:p-7 pb-7 sm:pb-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20 text-left"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center justify-between w-full">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition shadow-xs">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white/15 text-[10px] font-bold text-blue-100 uppercase tracking-wider backdrop-blur-xs">
                      Rede Própria
                    </span>
                  </div>
                  <div className="mt-4">
                    <span className="text-lg sm:text-xl font-extrabold tracking-wide text-white block leading-snug">
                      Faturamento das Unidades
                    </span>
                    <span className="text-xs text-blue-100/90 font-medium block mt-2 leading-relaxed">
                      Metas mensais, diárias e comparativos
                    </span>
                  </div>
                </Link>

                {/* 3. Faturamento dos Planos de Saúde -> /app/financeiro/faturamento-planos-saude */}
                <Link
                  to="/app/financeiro/faturamento-planos-saude"
                  className="w-full min-h-[240px] sm:min-h-[260px] rounded-3xl bg-gradient-to-br from-[#4175FC] via-[#2D5BF6] to-[#1D4ED8] text-white flex flex-col justify-between p-6 sm:p-7 pb-7 sm:pb-8 shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/35 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 cursor-pointer group relative overflow-hidden border border-blue-300/40 ring-2 ring-blue-400/20 text-left sm:col-span-2 lg:col-span-1"
                >
                  <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center justify-between w-full">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm text-white group-hover:bg-white/25 transition shadow-xs">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-white/15 text-[10px] font-bold text-blue-100 uppercase tracking-wider backdrop-blur-xs">
                      Convênios
                    </span>
                  </div>
                  <div className="mt-4">
                    <span className="text-lg sm:text-xl font-extrabold tracking-wide text-white block leading-snug">
                      Faturamento dos Planos de Saúde
                    </span>
                    <span className="text-xs text-blue-100/90 font-medium block mt-2 leading-relaxed">
                      Guias TISS, convênios e operadoras de saúde
                    </span>
                  </div>
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
