import { ShieldAlert, Wallet } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardFinanceiroResultado } from '../../types/financeiroDashboard';
import { formatIndice, formatMoney, formatVezes } from './formatters';

interface DashboardFluxoLiquidezProps {
  resultado: DashboardFinanceiroResultado;
}

export default function DashboardFluxoLiquidez({ resultado }: DashboardFluxoLiquidezProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Gráfico de Fluxo de Caixa Realizado */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <div className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Fluxo de Caixa Mensal (Entradas × Saídas × Saldo)
              </h3>
              <p className="text-[11px] text-slate-500">
                Regime de caixa efetivo nos {resultado.serieMensal.length} meses da série
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={resultado.serieMensal}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `R$${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: number) => formatMoney(value)}
                  contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="entradasCaixa"
                  name="Entradas"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.18}
                />
                <Area
                  type="monotone"
                  dataKey="saidasCaixa"
                  name="Saídas"
                  stroke="#EF4444"
                  fill="#EF4444"
                  fillOpacity={0.15}
                />
                <Area
                  type="monotone"
                  dataKey="saldoAcumulado"
                  name="Saldo Acumulado"
                  stroke="#2952F3"
                  fill="#2952F3"
                  fillOpacity={0.1}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Projeção 30 / 60 / 90 dias + Cobertura de Juros */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Projeção de Caixa (30 / 60 / 90 dias)
            </h3>
            <p className="text-[11px] text-slate-500">
              Saldo em caixa + recebíveis previstos − contas a pagar/previstas até cada horizonte
            </p>
          </div>

          <div className="space-y-2.5">
            {resultado.projecaoFluxo.map((proj) => (
              <div
                key={proj.horizonteDias}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 flex items-center justify-between gap-2"
              >
                <div>
                  <p className="text-xs font-bold text-slate-800">{proj.rotulo}</p>
                  <p className="text-[11px] text-slate-500">
                    +{formatMoney(proj.recebimentosPrevistos)} a receber • −
                    {formatMoney(proj.pagamentosPrevistos)} a pagar
                  </p>
                </div>
                <span
                  className={`text-sm font-bold tabular-nums ${
                    proj.saldoProjetado >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatMoney(proj.saldoProjetado)}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
            <div className="rounded-xl bg-[#F5F7FF] border border-[#D0DEFF] p-3">
              <p className="text-[11px] font-semibold text-slate-500">Liquidez Corrente</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {formatIndice(resultado.liquidezCorrente)}
              </p>
              <p className="text-[10px] text-slate-500">Referência saudável ≥ 1,00</p>
            </div>
            <div className="rounded-xl bg-[#F5F7FF] border border-[#D0DEFF] p-3">
              <p className="text-[11px] font-semibold text-slate-500">Cobertura de Juros</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {formatVezes(resultado.indiceCoberturaJuros)}
              </p>
              <p className="text-[10px] text-slate-500">LAJIR ÷ Juros ({formatMoney(resultado.juros)})</p>
            </div>
          </div>
        </div>
      </div>

      {/* Recebíveis Pendentes por Canal vs Obrigações */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Receitas e Recebíveis por Canal</h3>
            <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
              Pendente: {formatMoney(resultado.recebiveisPendentesTotal)}
            </span>
          </div>
          <div className="space-y-2">
            {resultado.receitaPorCanal.map((canal) => (
              <div
                key={canal.canal}
                className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0"
              >
                <span className="font-medium text-slate-700">{canal.nome}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-slate-900 font-semibold">{formatMoney(canal.valor)}</span>
                  <span className="text-[11px] text-slate-500">
                    (Pend.: {formatMoney(canal.pendente)})
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Saúde de Curto Prazo (Ativo × Passivo)</h3>
            {resultado.recebiveisAtrasadosTotal > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                <ShieldAlert className="h-3.5 w-3.5" />
                Atrasados: {formatMoney(resultado.recebiveisAtrasadosTotal)}
              </span>
            ) : null}
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">Ativo Circulante Total</span>
              <span className="font-bold text-emerald-700 tabular-nums">
                {formatMoney(resultado.ativoCirculante)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">Recebíveis Pendentes + Estoque Valorado</span>
              <span className="font-medium text-slate-800 tabular-nums">
                {formatMoney(resultado.recebiveisPendentesTotal)} + {formatMoney(resultado.valorEstoqueAtual)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <span className="text-slate-600">Passivo Circulante Total (Obrigações)</span>
              <span className="font-bold text-rose-600 tabular-nums">
                {formatMoney(resultado.passivoCirculante)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-600">Capital de Giro Líquido</span>
              <span
                className={`font-bold tabular-nums ${
                  resultado.capitalGiro >= 0 ? 'text-slate-900' : 'text-rose-600'
                }`}
              >
                {formatMoney(resultado.capitalGiro)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
