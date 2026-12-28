import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, ChevronDown, ChevronRight, FileSpreadsheet, Target } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardFinanceiroResultado } from '../../types/financeiroDashboard';
import { formatMoney, formatPercent } from './formatters';

interface DashboardDreGerencialProps {
  resultado: DashboardFinanceiroResultado;
}

export default function DashboardDreGerencial({ resultado }: DashboardDreGerencialProps) {
  const [linhaExpandida, setLinhaExpandida] = useState<string | null>(null);

  const pePct = Math.min(100, Math.max(0, resultado.pontoEquilibrioAtingidoPct ?? 0));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* DRE Gerencial Automática */}
      <div className="lg:col-span-6 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-[#F0F4FF] text-[#2952F3] flex items-center justify-center">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                DRE Gerencial do Período
              </h3>
              <p className="text-[11px] text-slate-500">
                Demonstrativo automático de receita, custos, EBITDA e resultado líquido
              </p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
          {resultado.dre.map((linha) => {
            const temDetalhes = Boolean(linha.detalhes && linha.detalhes.length > 0);
            const aberta = linhaExpandida === linha.chave;
            const bgLinha =
              linha.tipo === 'resultado'
                ? linha.valor >= 0
                  ? 'bg-emerald-50/70'
                  : 'bg-rose-50/70'
                : linha.destaque
                  ? 'bg-slate-50/90'
                  : 'bg-white';

            return (
              <div key={linha.chave} className={bgLinha}>
                <button
                  type="button"
                  disabled={!temDetalhes}
                  onClick={() => temDetalhes && setLinhaExpandida(aberta ? null : linha.chave)}
                  className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left text-xs sm:text-sm ${
                    temDetalhes ? 'cursor-pointer hover:bg-slate-100/70' : 'cursor-default'
                  }`}
                >
                  <span
                    className={`flex items-center gap-1.5 min-w-0 ${
                      linha.destaque || linha.tipo === 'resultado'
                        ? 'font-semibold text-slate-900'
                        : 'text-slate-700'
                    }`}
                  >
                    {temDetalhes ? (
                      aberta ? (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )
                    ) : (
                      <span className="w-3.5 shrink-0" />
                    )}
                    <span className="truncate">{linha.rotulo}</span>
                  </span>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="text-[11px] text-slate-400 w-14 text-right">
                      {formatPercent(Math.abs(linha.percentualSobreFaturamento))}
                    </span>
                    <span
                      className={`font-semibold w-28 text-right ${
                        linha.valor < 0
                          ? 'text-rose-600'
                          : linha.tipo === 'resultado'
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {formatMoney(linha.valor)}
                    </span>
                  </div>
                </button>
                {aberta && linha.detalhes ? (
                  <div className="px-8 pb-2.5 pt-1 bg-slate-50/70 space-y-1">
                    {linha.chave === 'custos_fixos' && (resultado.custosFixosInferidos || 0) > 0 ? (
                      <div className="mb-1.5 rounded-lg border border-amber-200/80 bg-amber-50/80 px-2.5 py-1.5 text-[10px] text-amber-900">
                        Composição: <strong>{formatMoney(resultado.custosFixosExplicitos)}</strong> marcados como{' '}
                        <em>Custo = Fixo</em> no módulo Despesas +{' '}
                        <strong>{formatMoney(resultado.custosFixosInferidos)}</strong> inferidos pela categoria (sem campo Custo preenchido).
                      </div>
                    ) : null}
                    {linha.chave === 'custos_variaveis' && (resultado.custosVariaveisInferidos || 0) > 0 ? (
                      <div className="mb-1.5 rounded-lg border border-amber-200/80 bg-amber-50/80 px-2.5 py-1.5 text-[10px] text-amber-900">
                        Composição: <strong>{formatMoney(resultado.custosVariaveisExplicitos)}</strong> marcados como{' '}
                        <em>Custo = Variável</em> + <strong>{formatMoney(resultado.custosVariaveisInferidos)}</strong> inferidos pela categoria.
                      </div>
                    ) : null}
                    {linha.detalhes.map((det) => (
                      <div
                        key={det.categoria}
                        className="flex items-center justify-between text-[11px] text-slate-600"
                      >
                        <span className="truncate">{det.categoria}</span>
                        <span className="font-medium tabular-nums">{formatMoney(det.valor)}</span>
                      </div>
                    ))}
                    {linha.linkRota ? (
                      <div className="pt-1 flex justify-end">
                        <Link
                          to={linha.linkRota}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2952F3] hover:underline"
                        >
                          {linha.linkRotulo || 'Abrir módulo'} <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Ponto de Equilíbrio + Evolução Mensal */}
      <div className="lg:col-span-6 flex flex-col gap-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <Target className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Ponto de Equilíbrio & Estrutura de Custos
                </h3>
                <p className="text-[11px] text-slate-500">
                  Margem de contribuição: {formatPercent(resultado.margemContribuicao)} • Fixos:{' '}
                  {formatMoney(resultado.custosFixos)} • Variáveis: {formatMoney(resultado.custosVariaveis)}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Faturamento atual: {formatMoney(resultado.faturamento)}</span>
              <span>Meta de equilíbrio: {formatMoney(resultado.pontoEquilibrio)}</span>
            </div>
            <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  pePct >= 100 ? 'bg-emerald-500' : pePct >= 70 ? 'bg-amber-500' : 'bg-rose-500'
                }`}
                style={{ width: `${pePct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              {resultado.pontoEquilibrio == null
                ? 'Sem dados suficientes de receita e custos fixos neste período.'
                : resultado.faltaParaPontoEquilibrio > 0
                  ? `Faltam ${formatMoney(resultado.faltaParaPontoEquilibrio)} para cobrir todos os custos fixos e variáveis do período.`
                  : 'Ponto de equilíbrio atingido! Toda receita adicional contribui diretamente para o lucro operacional.'}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm flex-1 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Evolução Mensal ({resultado.serieMensal.length} Meses)
            </h3>
            <p className="text-[11px] text-slate-500">
              Comparativo entre Faturamento, Custos Fixos, Custos Variáveis e EBITDA
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resultado.serieMensal}>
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
                <Bar dataKey="faturamento" name="Faturamento" fill="#2952F3" radius={[4, 4, 0, 0]} />
                <Bar dataKey="custosVariaveis" name="Custos Variáveis" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="custosFixos" name="Custos Fixos" fill="#EF4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ebitda" name="EBITDA" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
