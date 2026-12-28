import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  BarChart3,
  Building2,
  ChevronRight,
  Clock,
  CreditCard,
  FileSpreadsheet,
  FolderArchive,
  FolderOpen,
  HeartHandshake,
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
  | 'dashboard_financeiro'
  | null;

const CARD_BASE_CLASS =
  'w-full min-h-[76px] bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex items-center gap-3.5 text-left active:scale-[0.98] hover:border-slate-300 hover:shadow-md transition cursor-pointer group';

const ICON_BOX_BASE_CLASS =
  'h-12 w-12 shrink-0 rounded-2xl flex items-center justify-center text-white shadow-sm';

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

  return (
    <div className="max-w-2xl mx-auto pt-1 sm:pt-4 pb-24 space-y-4 sm:space-y-6">
      {moduloEmBreve ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 flex items-center justify-between gap-3 shadow-sm animate-in fade-in duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-amber-950">Módulo em desenvolvimento</p>
              <p className="text-xs text-amber-800">
                Esta funcionalidade estará disponível em breve no fluxo financeiro do laboratório.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModuloEmBreve(null)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-amber-800 hover:bg-amber-100 transition cursor-pointer shrink-0"
          >
            Fechar
          </button>
        </div>
      ) : null}

      {visao === 'principal' ? (
        <>
          {/* Cabeçalho Compacto */}
          <header className="space-y-1.5 px-0.5 text-left md:text-center">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-[11px] font-semibold">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Gestão Financeira</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
              Painel Financeiro
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-snug max-w-lg md:mx-auto">
              Selecione o fluxo operacional para gerenciar despesas, arquivos digitais, receitas e faturamento do laboratório.
            </p>
          </header>

          {/* Lista Vertical Limpa (Mobile) / Grid 2 colunas (Desktop) */}
          <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:gap-4 w-full">
            {/* 1. Arquivos Digitais (Abre HUB de Arquivos Digitais / Contas) */}
            <button
              type="button"
              onClick={() => mudarVisao('contas')}
              className={CARD_BASE_CLASS}
            >
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-blue-500 to-indigo-600`}>
                <FolderOpen className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Arquivos Digitais
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Boletos, notas fiscais e comprovantes
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </button>

            {/* 2. Despesas -> /app/financeiro/despesas */}
            <Link to="/app/financeiro/despesas" className={CARD_BASE_CLASS}>
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-rose-500 to-red-600`}>
                <Receipt className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Despesas
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Contas a pagar e saídas operacionais
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>

            {/* 3. Receita -> /app/financeiro/receita */}
            <Link to="/app/financeiro/receita" className={CARD_BASE_CLASS}>
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-emerald-500 to-green-600`}>
                <TrendingUp className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Receita
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Entradas, recebimentos e caixa
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>

            {/* 4. Faturamento -> Abre HUB de Faturamento */}
            <button
              type="button"
              onClick={() => mudarVisao('faturamento')}
              className={CARD_BASE_CLASS}
            >
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-amber-500 to-orange-600`}>
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Faturamento
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Convênios, guias e fechamento mensal
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </button>
          </div>

          {/* 5. Dashboard Financeiro -> Visão executiva consolidada */}
          <div className="w-full rounded-2xl border border-[#D0DEFF] bg-gradient-to-br from-white via-white to-[#F5F7FF] p-4 sm:p-5 shadow-sm space-y-3">
            <Link
              to="/app/financeiro/dashboard"
              className="w-full flex items-center gap-3.5 text-left rounded-xl p-1 -m-1 hover:bg-[#F0F4FF]/60 active:scale-[0.99] transition cursor-pointer group"
            >
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-[#2952F3] to-violet-600`}>
                <BarChart3 className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900 text-base leading-snug break-words">
                  Dashboard Financeiro
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[10px] font-semibold text-[#2952F3] uppercase tracking-wider">
                  Visão Executiva
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-[#2952F3]/70 shrink-0 group-hover:text-[#2952F3] group-hover:translate-x-0.5 transition" />
            </Link>

            <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed border-t border-[#E6EDFF] pt-3">
              Visão executiva consolidada do laboratório, reunindo receitas, despesas, faturamento e os principais indicadores financeiros — como lucro bruto e líquido, margens, ponto de equilíbrio, liquidez corrente, EBITDA, ticket médio e ROI — para acompanhar a saúde financeira e apoiar decisões estratégicas.
            </p>
          </div>
        </>
      ) : visao === 'contas' ? (
        <>
          {/* SUB-HUB DE ARQUIVOS DIGITAIS / CONTAS */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
            <button
              type="button"
              onClick={() => mudarVisao('principal')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] transition shadow-xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-[#2952F3]" />
              Voltar ao Painel Financeiro
            </button>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-[11px] font-semibold">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Módulo de Arquivos Digitais</span>
            </div>
          </div>

          <header className="space-y-1 px-0.5 text-left md:text-center">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
              Hub de Arquivos Digitais
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-snug max-w-lg md:mx-auto">
              Selecione a operação para gerenciar contas a pagar, arquivos digitais ou despesas previstas.
            </p>
          </header>

          <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:gap-4 w-full">
            {/* 1. Contas a Pagar -> /app/financeiro/contas-a-pagar */}
            <Link to="/app/financeiro/contas-a-pagar" className={CARD_BASE_CLASS}>
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-blue-500 to-indigo-600`}>
                <FolderArchive className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200/80 text-[10px] font-semibold text-blue-700 uppercase tracking-wider">
                  Saídas
                </span>
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Contas a Pagar
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Boletos, arquivos digitais, depósitos e comprovantes
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>

            {/* 2. Despesas Previstas -> /app/financeiro/contas-a-receber */}
            <Link to="/app/financeiro/contas-a-receber" className={CARD_BASE_CLASS}>
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-emerald-500 to-teal-600`}>
                <Wallet className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                  Previsão
                </span>
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Despesas Previstas
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Previsão de despesas, faturas e saídas programadas
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>
          </div>
        </>
      ) : (
        <>
          {/* SUB-HUB DE FATURAMENTO */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
            <button
              type="button"
              onClick={() => mudarVisao('principal')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] transition shadow-xs cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-[#2952F3]" />
              Voltar ao Painel Financeiro
            </button>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-[11px] font-semibold">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Módulo de Faturamento</span>
            </div>
          </div>

          <header className="space-y-1 px-0.5 text-left md:text-center">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
              Hub de Faturamento
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-snug max-w-lg md:mx-auto">
              Selecione o canal de faturamento para acompanhar convênios, contratos públicos e faturamento de unidades.
            </p>
          </header>

          <div className="flex flex-col gap-3 md:grid md:grid-cols-2 md:gap-4 w-full">
            {/* 1. Faturamento das Prefeituras -> /app/financeiro/faturamento-prefeituras */}
            <Link to="/app/financeiro/faturamento-prefeituras" className={CARD_BASE_CLASS}>
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-amber-500 to-orange-600`}>
                <Landmark className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                  Público
                </span>
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Faturamento das Prefeituras
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Contratos, valores pagos e pendentes
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>

            {/* 2. Faturamento das Unidades -> /app/financeiro/faturamento/unidades */}
            <Link to="/app/financeiro/faturamento/unidades" className={CARD_BASE_CLASS}>
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-blue-500 to-indigo-600`}>
                <Building2 className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200/80 text-[10px] font-bold text-blue-700 uppercase tracking-wider">
                  Rede Própria
                </span>
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Faturamento das Unidades
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Metas mensais, diárias e comparativos
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>

            {/* 3. Faturamento dos Planos de Saúde -> /app/financeiro/faturamento-planos-saude */}
            <Link
              to="/app/financeiro/faturamento-planos-saude"
              className={CARD_BASE_CLASS}
            >
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-emerald-500 to-green-600`}>
                <CreditCard className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                  Convênios
                </span>
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  Faturamento dos Planos de Saúde
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Guias TISS, convênios e operadoras de saúde
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>

            {/* 4. ONGs e Hospitais Parceiros -> /app/financeiro/faturamento-ongs-hospitais */}
            <Link
              to="/app/financeiro/faturamento-ongs-hospitais"
              className={CARD_BASE_CLASS}
            >
              <div className={`${ICON_BOX_BASE_CLASS} bg-gradient-to-br from-rose-500 to-pink-600`}>
                <HeartHandshake className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="inline-block mb-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200/80 text-[10px] font-bold text-rose-700 uppercase tracking-wider">
                  Parcerias
                </span>
                <span className="block font-semibold text-slate-900 text-base leading-snug break-words">
                  ONGs e Hospitais Parceiros
                </span>
                <span className="block text-xs text-slate-500 leading-snug break-words mt-0.5">
                  Convênios sociais, hospitais e instituições parceiras
                </span>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 group-hover:text-slate-600 group-hover:translate-x-0.5 transition" />
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
