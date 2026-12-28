import { Link } from 'react-router';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import type { DashboardFinanceiroResultado } from '../../types/financeiroDashboard';
import { formatMoney, formatPercent } from './formatters';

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
  const audit = resultado.auditoria;

  const temPendenciasAuditoria =
    Boolean(audit) &&
    ((audit?.contasPagasSemDespesaQtd || 0) > 0 ||
      (audit?.despesasPrevistasSemValorQtd || 0) > 0 ||
      (audit?.amostrasPendentesLotesCount || 0) > 0 ||
      (audit?.despesasCompetenciaDivergenteQtd || 0) > 0);

  if (unidades.length === 0 && fontes.length === 0 && !temPendenciasAuditoria) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Auditoria Transversal entre Módulos */}
      {temPendenciasAuditoria && audit ? (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                Conciliação & Pendências nos Demais Módulos Financeiros
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              Atalhos diretos para regularização na origem
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {audit.contasPagasSemDespesaQtd > 0 ? (
              <Link
                to="/app/financeiro/despesas"
                className="rounded-xl border border-amber-200 bg-white p-3 hover:border-amber-400 transition flex flex-col justify-between gap-1"
              >
                <span className="text-[11px] font-semibold text-amber-800">
                  Contas Pagas s/ Despesa
                </span>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {audit.contasPagasSemDespesaQtd} conta(s) ({formatMoney(audit.contasPagasSemDespesaValor)})
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2952F3]">
                  Conferir comprovantes <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>
            ) : null}

            {audit.amostrasPendentesLotesCount > 0 ? (
              <Link
                to="/app/financeiro/receita/pendentes"
                className="rounded-xl border border-amber-200 bg-white p-3 hover:border-amber-400 transition flex flex-col justify-between gap-1"
              >
                <span className="text-[11px] font-semibold text-amber-800">
                  Lotes / Caixas em Conferência
                </span>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {audit.amostrasPendentesLotesCount} lote(s) aguardando
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2952F3]">
                  Abrir Conferência <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>
            ) : null}

            {audit.despesasPrevistasSemValorQtd > 0 ? (
              <Link
                to="/app/financeiro/contas-a-receber"
                className="rounded-xl border border-amber-200 bg-white p-3 hover:border-amber-400 transition flex flex-col justify-between gap-1"
              >
                <span className="text-[11px] font-semibold text-amber-800">
                  Despesas Previstas s/ Valor
                </span>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {audit.despesasPrevistasSemValorQtd} previsão(ões) em aberto
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2952F3]">
                  Atualizar valores <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>
            ) : null}

            {audit.despesasCompetenciaDivergenteQtd > 0 ? (
              <Link
                to="/app/financeiro/listagem"
                className="rounded-xl border border-slate-200 bg-white p-3 hover:border-[#2952F3] transition flex flex-col justify-between gap-1"
              >
                <span className="text-[11px] font-semibold text-slate-700">
                  Competência ≠ Data Transação
                </span>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {audit.despesasCompetenciaDivergenteQtd} despesa(s) no período
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2952F3]">
                  Ver em Despesas <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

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
                  Receitas, Faturamento Worklab × Meta, Despesas, Comissões e Pendências por unidade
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
              Sem movimentação por unidade no período selecionado.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-2 font-semibold">Unidade</th>
                    <th className="py-2 px-2 font-semibold text-right">Receita</th>
                    <th className="py-2 px-2 font-semibold text-right">Worklab / Meta</th>
                    <th className="py-2 px-2 font-semibold text-right">Despesas</th>
                    <th className="py-2 px-2 font-semibold text-right">Resultado</th>
                    <th className="py-2 pl-2 font-semibold text-right">Pendências</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {unidades.map((u) => {
                    const ativa =
                      unidadeSelecionada !== 'TODAS' &&
                      unidadeSelecionada.toLowerCase() === u.unidade.toLowerCase();
                    const podeFiltrar = u.unidade !== 'Sem Vínculo de Unidade';
                    return (
                      <tr
                        key={u.unidade}
                        className={ativa ? 'bg-[#F0F4FF]/80' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-2 pr-2 font-semibold text-slate-900">
                          {podeFiltrar ? (
                            <button
                              type="button"
                              onClick={() => onSelecionarUnidade(ativa ? 'TODAS' : u.unidade)}
                              className="text-left hover:text-[#2952F3] hover:underline cursor-pointer"
                              title={ativa ? 'Mostrar todas as unidades' : `Filtrar dashboard para ${u.unidade}`}
                            >
                              {u.unidade}
                            </button>
                          ) : (
                            <span className="text-slate-500">{u.unidade}</span>
                          )}
                          {u.comissoesPrevistas > 0 ? (
                            <p className="text-[10px] font-normal text-slate-500">
                              Comissões calc.: {formatMoney(u.comissoesPrevistas)}
                            </p>
                          ) : null}
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-slate-800 tabular-nums">
                          {formatMoney(u.receitaTotal)}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {u.faturamentoWorklab > 0 ? (
                            <div>
                              <span className="font-medium text-slate-800">
                                {formatMoney(u.faturamentoWorklab)}
                              </span>
                              {u.atingimentoMetaPct != null ? (
                                <p
                                  className={`text-[10px] font-semibold ${
                                    u.atingimentoMetaPct >= 100 ? 'text-emerald-600' : 'text-amber-600'
                                  }`}
                                >
                                  {formatPercent(u.atingimentoMetaPct)} da meta
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right text-rose-600 tabular-nums">
                          {formatMoney(u.custosDespesas)}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-bold tabular-nums ${
                            u.resultadoLiquido >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatMoney(u.resultadoLiquido)}
                        </td>
                        <td className="py-2 pl-2 text-right tabular-nums">
                          {u.caixasPendentesQtd > 0 ? (
                            <span className="inline-block rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              {u.caixasPendentesQtd} cx ({formatMoney(u.caixasPendentesValor)})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700">
                              <ShieldCheck className="h-3 w-3" /> Em dia
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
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
