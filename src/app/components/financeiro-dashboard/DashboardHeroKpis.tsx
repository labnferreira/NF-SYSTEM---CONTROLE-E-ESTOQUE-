import { useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  DollarSign,
  HelpCircle,
  Scale,
  ShieldCheck,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { DashboardFinanceiroResultado } from '../../types/financeiroDashboard';
import { formatIndice, formatMoney, formatPercent } from './formatters';

interface DashboardHeroKpisProps {
  resultado: DashboardFinanceiroResultado;
}

export default function DashboardHeroKpis({ resultado }: DashboardHeroKpisProps) {
  const [ajudaAberta, setAjudaAberta] = useState<string | null>(null);

  const varFat = resultado.comparativoIndicadores.find((r) => r.chave === 'faturamento')?.variacaoPct ?? null;
  const varEbitda = resultado.comparativoIndicadores.find((r) => r.chave === 'ebitda')?.variacaoPct ?? null;
  const varMargem = resultado.comparativoIndicadores.find((r) => r.chave === 'margem_lucro')?.variacaoPct ?? null;

  const cards = [
    {
      id: 'faturamento',
      titulo: 'Faturamento Bruto',
      valor: formatMoney(resultado.faturamento),
      subtexto: resultado.pacientesAtendidosPeriodo
        ? `${resultado.pacientesAtendidosPeriodo.toLocaleString('pt-BR')} paciente(s) • Ticket médio: ${formatMoney(resultado.ticketMedio)}`
        : `${resultado.quantidadeVendas} lançamento(s) • Ticket médio: ${formatMoney(resultado.ticketMedio)}`,
      variacao: varFat,
      icon: DollarSign,
      corCaixa: 'bg-blue-50 text-[#2952F3] border-blue-200/80',
      formula: 'Soma de todas as vendas e faturamentos do período selecionado (sem deduções).',
    },
    {
      id: 'lucro_liquido',
      titulo: 'Lucro Líquido & Margem',
      valor: formatMoney(resultado.lucroLiquido),
      subtexto: `Margem líquida: ${formatPercent(resultado.margemLucro)} • Lucro bruto: ${formatMoney(resultado.lucroBruto)}`,
      variacao: varMargem,
      icon: TrendingUp,
      corCaixa:
        resultado.lucroLiquido >= 0
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
          : 'bg-rose-50 text-rose-700 border-rose-200/80',
      formula: 'Receita Bruta − Impostos − Custos Variáveis − Custos Fixos − Depreciação/Amortização − Juros.',
    },
    {
      id: 'ebitda',
      titulo: 'EBITDA (Caixa Operacional)',
      valor: formatMoney(resultado.ebitda),
      subtexto: `Margem EBITDA: ${formatPercent(resultado.margemEbitda)} • LAJIR: ${formatMoney(resultado.lucroOperacional)}`,
      variacao: varEbitda,
      icon: Activity,
      corCaixa: 'bg-violet-50 text-violet-700 border-violet-200/80',
      formula: 'Lucro Líquido + Juros + Impostos + Depreciação + Amortização.',
    },
    {
      id: 'ponto_equilibrio',
      titulo: 'Ponto de Equilíbrio',
      valor: formatMoney(resultado.pontoEquilibrio),
      subtexto:
        resultado.pontoEquilibrio == null
          ? 'Cadastre custos fixos e receitas para calcular'
          : resultado.faltaParaPontoEquilibrio > 0
            ? `Atingido ${formatPercent(resultado.pontoEquilibrioAtingidoPct)} • Faltam ${formatMoney(resultado.faltaParaPontoEquilibrio)}`
            : `Superado (${formatPercent(resultado.pontoEquilibrioAtingidoPct)})`,
      variacao: null,
      icon: Target,
      corCaixa:
        resultado.faltaParaPontoEquilibrio === 0 && resultado.pontoEquilibrio != null
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
          : 'bg-amber-50 text-amber-700 border-amber-200/80',
      formula: 'Custos e Despesas Fixas ÷ (Margem de Contribuição % / 100).',
    },
    {
      id: 'liquidez_corrente',
      titulo: 'Liquidez Corrente',
      valor: formatIndice(resultado.liquidezCorrente),
      subtexto: `Ativo Circ.: ${formatMoney(resultado.ativoCirculante)} • Passivo Circ.: ${formatMoney(resultado.passivoCirculante)}`,
      variacao: null,
      icon: ShieldCheck,
      corCaixa:
        resultado.liquidezCorrente == null
          ? 'bg-slate-50 text-slate-600 border-slate-200'
          : resultado.liquidezCorrente >= 1
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
            : 'bg-rose-50 text-rose-700 border-rose-200/80',
      formula: 'Ativo Circulante (Caixa + Recebíveis + Estoque) ÷ Passivo Circulante (Contas a Pagar + Previstas). Ideal > 1,00.',
    },
    {
      id: 'capital_giro',
      titulo: 'Capital de Giro Líquido',
      valor: formatMoney(resultado.capitalGiro),
      subtexto: `TPV Eletrônico: ${formatMoney(resultado.tpv.totalTpv)} (${formatPercent(resultado.tpv.participacaoSobreFaturamentoPct)})`,
      variacao: null,
      icon: Scale,
      corCaixa:
        resultado.capitalGiro >= 0
          ? 'bg-cyan-50 text-cyan-700 border-cyan-200/80'
          : 'bg-rose-50 text-rose-700 border-rose-200/80',
      formula: 'Ativo Circulante − Passivo Circulante (recursos líquidos disponíveis para manter a operação).',
    },
  ];

  return (
    <section aria-label="Resumo Executivo" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
      {cards.map((card) => {
        const Icon = card.icon;
        const aberto = ajudaAberta === card.id;
        return (
          <div
            key={card.id}
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`h-9 w-9 shrink-0 rounded-xl border flex items-center justify-center ${card.corCaixa}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500 truncate">{card.titulo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAjudaAberta(aberto ? null : card.id)}
                title="Ver fórmula do indicador"
                aria-label={`Ver fórmula de ${card.titulo}`}
                className="p-1 rounded-lg text-slate-400 hover:text-[#2952F3] hover:bg-[#F0F4FF] transition cursor-pointer shrink-0"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {card.valor}
              </span>
              {card.variacao != null ? (
                <span
                  className={`inline-flex items-center gap-0.5 text-xs font-semibold px-2 py-0.5 rounded-full ${
                    card.variacao >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {card.variacao >= 0 ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  )}
                  {formatPercent(Math.abs(card.variacao))}
                </span>
              ) : null}
            </div>

            <p className="text-[11px] text-slate-500 leading-snug">{card.subtexto}</p>

            {aberto ? (
              <div className="mt-1 rounded-xl bg-[#F5F7FF] border border-[#D0DEFF] p-2.5 text-[11px] text-slate-700 leading-relaxed">
                <span className="font-semibold text-[#2952F3]">Fórmula: </span>
                {card.formula}
              </div>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
