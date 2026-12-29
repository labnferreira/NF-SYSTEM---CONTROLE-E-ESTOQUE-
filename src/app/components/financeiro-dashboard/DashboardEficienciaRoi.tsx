import { useState } from 'react';
import { CreditCard, Package, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import type {
  DashboardFinanceiroResultado,
  ProjetoRoiItem,
  ProjetoRoiStatus,
} from '../../types/financeiroDashboard';
import { formatMoney, formatPercent, formatVezes } from './formatters';

interface DashboardEficienciaRoiProps {
  resultado: DashboardFinanceiroResultado;
  unidadesDisponiveis: string[];
  onSalvarProjeto: (projeto: ProjetoRoiItem) => Promise<void>;
  onExcluirProjeto: (projetoId: string) => Promise<void>;
}

const CORES_TPV = ['#2952F3', '#10B981', '#F59E0B', '#8B5CF6', '#64748B'];

export default function DashboardEficienciaRoi({
  resultado,
  unidadesDisponiveis,
  onSalvarProjeto,
  onExcluirProjeto,
}: DashboardEficienciaRoiProps) {
  const [modalAberto, setModalAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [form, setForm] = useState<{
    id?: string;
    nome: string;
    categoria: string;
    unidadeNome: string;
    valorInvestido: string;
    retornoAcumulado: string;
    dataInicio: string;
    status: ProjetoRoiStatus;
    observacoes: string;
  }>({
    nome: '',
    categoria: 'Equipamento',
    unidadeNome: unidadesDisponiveis[0] || 'Matriz',
    valorInvestido: '',
    retornoAcumulado: '',
    dataInicio: new Date().toISOString().slice(0, 10),
    status: 'ativo',
    observacoes: '',
  });

  const dadosTpv = [
    { name: 'Pix', value: resultado.tpv.pix },
    { name: 'Cartão Débito', value: resultado.tpv.debito },
    { name: 'Cartão Crédito', value: resultado.tpv.credito },
    { name: 'Outros Eletrônicos', value: resultado.tpv.outrosEletronicos },
    { name: 'Dinheiro', value: resultado.tpv.dinheiro },
  ].filter((d) => d.value > 0);

  const abrirNovo = () => {
    setForm({
      nome: '',
      categoria: 'Equipamento',
      unidadeNome: unidadesDisponiveis[0] || 'Matriz',
      valorInvestido: '',
      retornoAcumulado: '',
      dataInicio: new Date().toISOString().slice(0, 10),
      status: 'ativo',
      observacoes: '',
    });
    setModalAberto(true);
  };

  const abrirEdicao = (proj: ProjetoRoiItem) => {
    setForm({
      id: proj.id,
      nome: proj.nome,
      categoria: proj.categoria,
      unidadeNome: proj.unidadeNome,
      valorInvestido: String(proj.valorInvestido),
      retornoAcumulado: String(proj.retornoAcumulado),
      dataInicio: proj.dataInicio,
      status: proj.status,
      observacoes: proj.observacoes || '',
    });
    setModalAberto(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nome.trim()) return;
    setSalvando(true);
    try {
      const now = new Date().toISOString();
      await onSalvarProjeto({
        id: form.id || `roi-${Date.now()}`,
        nome: form.nome.trim(),
        categoria: form.categoria.trim() || 'Investimento',
        unidadeNome: form.unidadeNome || 'Matriz',
        valorInvestido: Number(form.valorInvestido) || 0,
        retornoAcumulado: Number(form.retornoAcumulado) || 0,
        dataInicio: form.dataInicio || now.slice(0, 10),
        status: form.status,
        observacoes: form.observacoes.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      });
      setModalAberto(false);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* TPV & Meios de Pagamento */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-blue-50 text-[#2952F3] flex items-center justify-center">
              <CreditCard className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                TPV & Mix de Pagamentos
              </h3>
              <p className="text-[11px] text-slate-500">
                Volume eletrônico processado: {formatMoney(resultado.tpv.totalTpv)} (
                {formatPercent(resultado.tpv.participacaoSobreFaturamentoPct)})
              </p>
            </div>
          </div>

          {dadosTpv.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dadosTpv}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={66}
                      paddingAngle={2}
                    >
                      {dadosTpv.map((_, idx) => (
                        <Cell key={idx} fill={CORES_TPV[idx % CORES_TPV.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: number) => formatMoney(val)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5">
                {dadosTpv.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: CORES_TPV[idx % CORES_TPV.length] }}
                      />
                      {item.name}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatMoney(item.value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-8 text-center">
              Sem lançamentos de caixa diário com detalhamento de pagamento no período.
            </p>
          )}
        </div>

        {/* Eficiência, Rentabilidade, ROE & Estoque */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">Lucratividade vs. Rentabilidade</p>
            <div className="flex items-baseline justify-between">
              <div>
                <p className="text-[11px] text-slate-400">Lucratividade (s/ Vendas)</p>
                <p className="text-lg font-bold text-slate-900">{formatPercent(resultado.lucratividade)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-400">Rentabilidade (s/ Invest.)</p>
                <p className="text-lg font-bold text-[#2952F3]">
                  {formatPercent(resultado.rentabilidade)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              {resultado.completude.temInvestimentoTotal
                ? 'Baseado no Lucro Líquido sobre o Investimento Total cadastrado.'
                : 'Informe o Investimento Total em "Configurar Parâmetros" para habilitar a Rentabilidade.'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">ROE (Retorno s/ Patrimônio Líquido)</p>
            <p className="text-2xl font-bold text-slate-900">{formatPercent(resultado.roe)}</p>
            <p className="text-[11px] text-slate-500">
              {resultado.completude.temPatrimonioLiquido
                ? 'Mede o retorno gerado para cada real de capital próprio investido.'
                : 'Informe o Patrimônio Líquido em "Configurar Parâmetros" para calcular o ROE.'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Package className="h-3.5 w-3.5 text-amber-600" />
              <span>Giro de Estoque</span>
            </div>
            <p className="text-2xl font-bold text-slate-900">{formatVezes(resultado.giroEstoque)}</p>
            <p className="text-[11px] text-slate-500">
              {resultado.estoqueTemValorUnitario
                ? `Estoque atual: ${formatMoney(resultado.valorEstoqueAtual)} • Consumo/CMV: ${formatMoney(resultado.cmvPeriodo)}`
                : 'Cadastre custo/valor unitário nos produtos do estoque para calcular o giro financeiro.'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
              <span>Ticket Médio & ROI Consolidado</span>
            </div>
            <div className="flex items-baseline justify-between">
              <div>
                <p className="text-[11px] text-slate-400">Ticket Médio</p>
                <p className="text-lg font-bold text-slate-900">{formatMoney(resultado.ticketMedio)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-400">ROI Projetos</p>
                <p className="text-lg font-bold text-emerald-700">
                  {formatPercent(resultado.roiConsolidado)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Base:{' '}
              {resultado.pacientesAtendidosPeriodo
                ? `${resultado.pacientesAtendidosPeriodo.toLocaleString('pt-BR')} paciente(s) no período`
                : `${resultado.quantidadeVendas} lançamento(s) de receita`}{' '}
              e {resultado.projetosRoiCalculados.length} projeto(s).
            </p>
          </div>
        </div>
      </div>

      {/* Tabela de Projetos e Campanhas (ROI) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              ROI por Investimento, Campanha ou Equipamento
            </h3>
            <p className="text-[11px] text-slate-500">
              Acompanhe o retorno financeiro específico de cada iniciativa da empresa
            </p>
          </div>
          <button
            type="button"
            onClick={abrirNovo}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2952F3] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E40C8] transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo Investimento ROI
          </button>
        </div>

        {resultado.projetosRoiCalculados.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
            Nenhum investimento ou campanha cadastrada ainda. Clique em &ldquo;Novo Investimento ROI&rdquo; para acompanhar.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Iniciativa</th>
                  <th className="py-2 px-3 font-semibold">Unidade</th>
                  <th className="py-2 px-3 font-semibold text-right">Investido</th>
                  <th className="py-2 px-3 font-semibold text-right">Retorno</th>
                  <th className="py-2 px-3 font-semibold text-right">ROI</th>
                  <th className="py-2 pl-3 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {resultado.projetosRoiCalculados.map((proj) => (
                  <tr key={proj.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{proj.nome}</p>
                      <p className="text-[11px] text-slate-500">{proj.categoria}</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{proj.unidadeNome}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatMoney(proj.valorInvestido)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatMoney(proj.retornoAcumulado)}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold tabular-nums ${
                        proj.roiPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {formatPercent(proj.roiPct)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => abrirEdicao(proj)}
                          aria-label={`Editar ${proj.nome}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#2952F3] hover:bg-[#F0F4FF] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onExcluirProjeto(proj.id)}
                          aria-label={`Excluir ${proj.nome}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Editar Investimento ROI' : 'Novo Investimento ROI'}</DialogTitle>
            <DialogDescription>
              Registre campanhas, equipamentos ou ações para medir o retorno sobre o investimento.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome do Projeto / Ação *</label>
              <input
                type="text"
                required
                value={form.nome}
                onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                placeholder="Ex: Analisador Bioquímico ou Campanha Check-up"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
                <input
                  type="text"
                  value={form.categoria}
                  onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Unidade</label>
                <select
                  value={form.unidadeNome}
                  onChange={(e) => setForm((f) => ({ ...f, unidadeNome: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {(unidadesDisponiveis.length > 0 ? unidadesDisponiveis : ['Matriz']).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Valor Investido (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.valorInvestido}
                  onChange={(e) => setForm((f) => ({ ...f, valorInvestido: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Retorno Obtido (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.retornoAcumulado}
                  onChange={(e) => setForm((f) => ({ ...f, retornoAcumulado: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <DialogFooter>
              <button
                type="submit"
                disabled={salvando}
                className="w-full sm:w-auto rounded-xl bg-[#2952F3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40C8] disabled:opacity-60 cursor-pointer"
              >
                {salvando ? 'Salvando...' : 'Salvar Investimento'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
