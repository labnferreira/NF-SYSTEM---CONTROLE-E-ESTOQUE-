import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DashboardFinanceiroResultado,
  FormulaPersonalizadaItem,
} from '../../types/financeiroDashboard';
import {
  avaliarFormulaPersonalizada,
  formatarValorFormula,
  type ContextoAvaliacaoFormula,
} from '../../utils/financeiroFormulasEngine';
import { formatPercent } from './formatters';
import ModalConstrutorFormula from './ModalConstrutorFormula';

interface DashboardFormulasPersonalizadasProps {
  formulas: FormulaPersonalizadaItem[];
  resultado: DashboardFinanceiroResultado;
  onSalvarFormula: (formula: FormulaPersonalizadaItem) => Promise<void>;
  onExcluirFormula: (formulaId: string) => Promise<void>;
}

export default function DashboardFormulasPersonalizadas({
  formulas,
  resultado,
  onSalvarFormula,
  onExcluirFormula,
}: DashboardFormulasPersonalizadasProps) {
  const [modalAberto, setModalAberto] = useState(false);
  const [formulaEdicao, setFormulaEdicao] = useState<FormulaPersonalizadaItem | null>(null);

  const ctx = resultado.contextoFormulas;

  const contextoAtual = useMemo<ContextoAvaliacaoFormula>(
    () => ({
      variaveis: ctx?.variaveisPeriodo || {},
      despesasPorTipo: ctx?.despesasPorTipoPeriodo || {},
      fontesEntrada: ctx?.fontesEntradaPeriodo || {},
      fontesSaida: ctx?.fontesSaidaPeriodo || {},
    }),
    [ctx],
  );

  const contextoAnterior = useMemo<ContextoAvaliacaoFormula | null>(() => {
    if (!ctx?.variaveisAnterior) return null;
    return {
      variaveis: ctx.variaveisAnterior,
      despesasPorTipo: ctx.despesasPorTipoAnterior || {},
    };
  }, [ctx]);

  const abrirNova = () => {
    setFormulaEdicao(null);
    setModalAberto(true);
  };

  const abrirEdicao = (f: FormulaPersonalizadaItem) => {
    setFormulaEdicao(f);
    setModalAberto(true);
  };

  return (
    <section
      aria-label="Indicadores e Gráficos Personalizados"
      className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] flex items-center justify-center shrink-0">
            <Calculator className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Indicadores & Gráficos Personalizados
            </h3>
            <p className="text-[11px] text-slate-500">
              Crie suas próprias fórmulas com as métricas, despesas e fontes do sistema e gere gráficos automáticos no painel
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={abrirNova}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2952F3] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40C8] transition cursor-pointer shadow-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          Nova Fórmula
        </button>
      </div>

      {formulas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
          <p className="text-xs font-semibold text-slate-700">
            Nenhuma fórmula personalizada criada ainda
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {formulas.map((f) => {
            const evalAtual = avaliarFormulaPersonalizada(f.expressao, contextoAtual);
            const evalAnt = contextoAnterior
              ? avaliarFormulaPersonalizada(f.expressao, contextoAnterior)
              : null;

            const variacaoPct =
              evalAtual.ok &&
              evalAtual.valor != null &&
              evalAnt?.ok &&
              evalAnt.valor != null &&
              evalAnt.valor !== 0
                ? ((evalAtual.valor - evalAnt.valor) / Math.abs(evalAnt.valor)) * 100
                : null;

            const dentroMeta =
              f.metaValor != null && evalAtual.ok && evalAtual.valor != null
                ? f.metaDirecao === 'menor_melhor'
                  ? evalAtual.valor <= f.metaValor
                  : evalAtual.valor >= f.metaValor
                : null;

            const corGrafico = f.cor || '#2952F3';
            const dadosGrafico =
              f.tipoGrafico === 'nenhum'
                ? []
                : f.dimensaoGrafico === 'unidade'
                  ? (ctx?.unidadesSeries || []).map((u) => {
                      const res = avaliarFormulaPersonalizada(f.expressao, {
                        variaveis: u.variaveis,
                        despesasPorTipo: u.despesasPorTipo,
                      });
                      return {
                        label: u.unidade,
                        valor: res.ok && res.valor != null ? Number(res.valor.toFixed(2)) : 0,
                      };
                    })
                  : (ctx?.seriesMensais || []).map((m) => {
                      const res = avaliarFormulaPersonalizada(f.expressao, {
                        variaveis: m.variaveis,
                        despesasPorTipo: m.despesasPorTipo,
                      });
                      return {
                        label: m.rotulo,
                        valor: res.ok && res.valor != null ? Number(res.valor.toFixed(2)) : 0,
                      };
                    });

            return (
              <div
                key={f.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 truncate">{f.nome}</h4>
                      {dentroMeta !== null ? (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            dentroMeta
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {dentroMeta ? 'Na meta' : 'Fora da meta'}
                        </span>
                      ) : null}
                    </div>
                    {f.descricao ? (
                      <p className="text-[11px] text-slate-500 mt-0.5">{f.descricao}</p>
                    ) : null}
                    <p className="text-[10px] font-mono text-slate-400 truncate mt-1" title={f.expressao}>
                      {f.expressao}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => abrirEdicao(f)}
                      aria-label={`Editar fórmula ${f.nome}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#2952F3] hover:bg-[#F0F4FF] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onExcluirFormula(f.id)}
                      aria-label={`Excluir fórmula ${f.nome}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    {evalAtual.ok ? (
                      <span className="text-2xl font-bold text-slate-900 tabular-nums">
                        {formatarValorFormula(evalAtual.valor, f.formato)}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-rose-600">
                        {evalAtual.erro || 'Não calculável'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {f.metaValor != null ? (
                      <span className="text-[11px] text-slate-500">
                        Meta: <strong>{formatarValorFormula(f.metaValor, f.formato)}</strong>
                      </span>
                    ) : null}
                    {variacaoPct != null ? (
                      <span
                        className={`inline-flex items-center gap-0.5 text-xs font-semibold px-2 py-0.5 rounded-full ${
                          variacaoPct >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {variacaoPct >= 0 ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        )}
                        {formatPercent(Math.abs(variacaoPct))}
                      </span>
                    ) : null}
                  </div>
                </div>

                {f.tipoGrafico !== 'nenhum' && dadosGrafico.length > 0 ? (
                  <div className="h-44 w-full pt-1">
                    <ResponsiveContainer width="100%" height="100%">
                      {f.tipoGrafico === 'linha' ? (
                        <LineChart data={dadosGrafico}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 10, fill: '#64748B' }} width={54} />
                          <Tooltip
                            formatter={(val: number) => formatarValorFormula(val, f.formato)}
                            contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 11 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="valor"
                            name={f.nome}
                            stroke={corGrafico}
                            strokeWidth={2.2}
                            dot={{ r: 3 }}
                          />
                        </LineChart>
                      ) : f.tipoGrafico === 'area' ? (
                        <AreaChart data={dadosGrafico}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 10, fill: '#64748B' }} width={54} />
                          <Tooltip
                            formatter={(val: number) => formatarValorFormula(val, f.formato)}
                            contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 11 }}
                          />
                          <Area
                            type="monotone"
                            dataKey="valor"
                            name={f.nome}
                            stroke={corGrafico}
                            fill={corGrafico}
                            fillOpacity={0.18}
                          />
                        </AreaChart>
                      ) : (
                        <BarChart data={dadosGrafico}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 10, fill: '#64748B' }} width={54} />
                          <Tooltip
                            formatter={(val: number) => formatarValorFormula(val, f.formato)}
                            contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 11 }}
                          />
                          <Bar dataKey="valor" name={f.nome} fill={corGrafico} radius={[4, 4, 0, 0]} />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <ModalConstrutorFormula
        aberto={modalAberto}
        onOpenChange={setModalAberto}
        formulaEdicao={formulaEdicao}
        contextoAtual={contextoAtual}
        tiposDespesa={ctx?.tiposDespesaDisponiveis || []}
        fontesDisponiveis={resultado.auditoria?.fontesDisponiveis || []}
        onSalvar={onSalvarFormula}
      />
    </section>
  );
}
