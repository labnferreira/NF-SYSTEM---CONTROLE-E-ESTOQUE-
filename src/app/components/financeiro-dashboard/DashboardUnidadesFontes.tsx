import { Link } from 'react-router';
import {
  ArrowUpRight,
  Building2,
  Landmark,
} from 'lucide-react';
import type { DashboardFinanceiroResultado } from '../../types/financeiroDashboard';
import { formatMoney } from './formatters';

interface DashboardUnidadesFontesProps {
  resultado: DashboardFinanceiroResultado;
  unidadeSelecionada: string;
  onSelecionarUnidade: (unidade: string) => void;
}

export default function DashboardUnidadesFontes({
  resultado,
  unidadeSelecionada,
  onSelecionarUnidade,
}: DashboardUnidadesFontesProps) {
  const unidades = resultado.desempenhoPorUnidade || [];
  const fontes = resultado.resumoPorFonteFinanceira || [];
  const semVinculo = resultado.receitaSemVinculoUnidade;

  if (unidades.length === 0 && fontes.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Ranking & Resultado por Unidade */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-blue-50 text-[#2952F3] flex items-center justify-center">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Resultado & Metas por Unidade (Matriz × Filiais)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Receitas, despesas e resultado líquido das unidades marcadas como Faturamento
                </p>
              </div>
            </div>
            <Link
              to="/app/financeiro/faturamento/unidades"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2952F3] hover:underline"
            >
              Metas & Comissões <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          {unidades.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Sem movimentação para as unidades marcadas como Faturamento no período selecionado.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-2 font-semibold">Unidade</th>
                    <th className="py-2 px-2 font-semibold text-right">Receita</th>
                    <th className="py-2 px-2 font-semibold text-right">Despesas</th>
                    <th className="py-2 pl-2 font-semibold text-right">Resultado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unidades.map((u) => {
                    const ativa =
                      unidadeSelecionada !== 'TODAS' &&
                      unidadeSelecionada.toLowerCase() === u.unidade.toLowerCase();
                    return (
                      <tr
                        key={u.unidade}
                        className={ativa ? 'bg-[#F0F4FF]/80' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-2 pr-2 font-semibold text-slate-900">
                          <button
                            type="button"
                            onClick={() => onSelecionarUnidade(ativa ? 'TODAS' : u.unidade)}
                            className="text-left hover:text-[#2952F3] hover:underline cursor-pointer"
                            title={ativa ? 'Mostrar todas as unidades' : `Filtrar dashboard para ${u.unidade}`}
                          >
                            {u.unidade}
                          </button>
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-slate-800 tabular-nums">
                          {formatMoney(u.receitaTotal)}
                        </td>
                        <td className="py-2 px-2 text-right text-rose-600 tabular-nums">
                          {formatMoney(u.custosDespesas)}
                        </td>
                        <td
                          className={`py-2 pl-2 text-right font-bold tabular-nums ${
                            u.resultadoLiquido >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatMoney(u.resultadoLiquido)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {semVinculo && semVinculo.total > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Sem vínculo de unidade:</strong> {formatMoney(semVinculo.total)} em faturamentos sem unidade vinculada (
                {[
                  semVinculo.prefeituras > 0 ? `Prefeituras: ${formatMoney(semVinculo.prefeituras)}` : null,
                  semVinculo.planos > 0 ? `Planos: ${formatMoney(semVinculo.planos)}` : null,
                  semVinculo.ongs > 0 ? `ONGs: ${formatMoney(semVinculo.ongs)}` : null,
                ]
                  .filter(Boolean)
                  .join(' • ')}
                ).
              </span>
            </div>
          ) : null}
        </div>

        {/* Consolidado por Fonte Financeira / Bancos */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Landmark className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Movimento por Fonte Financeira / Banco
              </h3>
              <p className="text-[11px] text-slate-500">
                Entradas, saídas e recebíveis em aberto agrupados por conta/fonte
              </p>
            </div>
          </div>

          {fontes.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Sem lançamentos com fonte financeira registrada no período.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-2 font-semibold">Fonte Financeira</th>
                    <th className="py-2 px-2 font-semibold text-right">Entradas</th>
                    <th className="py-2 px-2 font-semibold text-right">Saídas</th>
                    <th className="py-2 pl-2 font-semibold text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fontes.map((f) => (
                    <tr key={f.fonte}>
                      <td className="py-2 pr-2">
                        <p className="font-semibold text-slate-800">{f.fonte}</p>
                        {f.recebiveisPendentes > 0 ? (
                          <p className="text-[10px] text-amber-700">
                            A receber: {formatMoney(f.recebiveisPendentes)}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-2 px-2 text-right text-emerald-700 tabular-nums">
                        {formatMoney(f.entradas)}
                      </td>
                      <td className="py-2 px-2 text-right text-rose-600 tabular-nums">
                        {formatMoney(f.saidas)}
                      </td>
                      <td
                        className={`py-2 pl-2 text-right font-bold tabular-nums ${
                          f.saldoPeriodo >= 0 ? 'text-slate-900' : 'text-rose-600'
                        }`}
                      >
                        {formatMoney(f.saldoPeriodo)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
