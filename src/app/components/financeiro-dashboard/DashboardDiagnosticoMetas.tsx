import { Link } from 'react-router';
import { AlertTriangle, ArrowUpRight, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { DashboardFinanceiroResultado } from '../../types/financeiroDashboard';
import { formatIndicadorValor, formatPercent } from './formatters';

interface DashboardDiagnosticoMetasProps {
  resultado: DashboardFinanceiroResultado;
}

export default function DashboardDiagnosticoMetas({ resultado }: DashboardDiagnosticoMetasProps) {
  return (
    <div className="space-y-4">
      {/* Diagnóstico Automático */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            Diagnóstico Financeiro & Ações Recomendadas
          </h3>
          <p className="text-[11px] text-slate-500">
            Análise automática de pontos fortes, pontos de atenção e prioridades com base nos 15 indicadores
          </p>
        </div>

        {resultado.diagnosticos.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 flex items-center gap-2">
            <Info className="h-4 w-4 text-[#2952F3] shrink-0" />
            <span>Lance receitas, despesas e parâmetros patrimoniais para gerar o diagnóstico automático.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {resultado.diagnosticos.map((diag) => {
              const estilo =
                diag.nivel === 'forte'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : diag.nivel === 'critico'
                    ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                    : 'border-amber-200 bg-amber-50/70 text-amber-950';
              const Icon =
                diag.nivel === 'forte'
                  ? CheckCircle2
                  : diag.nivel === 'critico'
                    ? ShieldAlert
                    : AlertTriangle;
              const corIcon =
                diag.nivel === 'forte'
                  ? 'text-emerald-600'
                  : diag.nivel === 'critico'
                    ? 'text-rose-600'
                    : 'text-amber-600';

              return (
                <div key={diag.id} className={`rounded-xl border p-3.5 space-y-1.5 ${estilo}`}>
                  <div className="flex items-start gap-2">
                    <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${corIcon}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold">{diag.titulo}</p>
                      <p className="text-[11px] opacity-85 mt-0.5">{diag.descricao}</p>
                      <p className="text-[11px] font-medium mt-1.5">
                        Ação sugerida: {diag.acaoRecomendada}
                      </p>
                      {diag.linkRota ? (
                        <Link
                          to={diag.linkRota}
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2952F3] hover:underline"
                        >
                          {diag.linkRotulo || 'Ir para o módulo'} <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Painel Completo dos 15 Indicadores + TPV */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            Matriz Completa dos 15 Indicadores Financeiros + TPV
          </h3>
          <p className="text-[11px] text-slate-500">
            Comparativo entre Realizado, Período Anterior, Meta da Empresa e Referência de Mercado
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3 font-semibold">Indicador & Fórmula</th>
                <th className="py-2 px-3 font-semibold text-right">Atual</th>
                <th className="py-2 px-3 font-semibold text-right">Anterior</th>
                <th className="py-2 px-3 font-semibold text-right">Var.</th>
                <th className="py-2 px-3 font-semibold text-right">Meta</th>
                <th className="py-2 px-3 font-semibold text-right">Mercado</th>
                <th className="py-2 pl-3 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {resultado.comparativoIndicadores.map((item) => {
                const badge =
                  item.status === 'acima_meta'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : item.status === 'na_faixa'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : item.status === 'abaixo_meta'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200';
                const badgeTexto =
                  item.status === 'acima_meta'
                    ? 'Na meta'
                    : item.status === 'na_faixa'
                      ? 'Atenção'
                      : item.status === 'abaixo_meta'
                        ? 'Abaixo'
                        : 'Sem meta';

                return (
                  <tr key={item.chave}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{item.nome}</p>
                      <p className="text-[11px] text-slate-500">{item.formula}</p>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums">
                      {formatIndicadorValor(item.atual, item.unidadeFormato)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                      {formatIndicadorValor(item.anterior, item.unidadeFormato)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {item.variacaoPct == null ? '—' : formatPercent(item.variacaoPct)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums">
                      {formatIndicadorValor(item.meta, item.unidadeFormato)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-500 tabular-nums">
                      {formatIndicadorValor(item.mercado, item.unidadeFormato)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge}`}>
                        {badgeTexto}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
