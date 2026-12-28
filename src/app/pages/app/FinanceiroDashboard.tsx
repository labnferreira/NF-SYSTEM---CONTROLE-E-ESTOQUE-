import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  Download,
  FileText,
  Filter,
  Loader2,
  RefreshCw,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import DashboardHeroKpis from '../../components/financeiro-dashboard/DashboardHeroKpis';
import DashboardDreGerencial from '../../components/financeiro-dashboard/DashboardDreGerencial';
import DashboardFluxoLiquidez from '../../components/financeiro-dashboard/DashboardFluxoLiquidez';
import DashboardEficienciaRoi from '../../components/financeiro-dashboard/DashboardEficienciaRoi';
import DashboardDiagnosticoMetas from '../../components/financeiro-dashboard/DashboardDiagnosticoMetas';
import DashboardUnidadesFontes from '../../components/financeiro-dashboard/DashboardUnidadesFontes';
import ModalParametrosMetasFinanceiras from '../../components/financeiro-dashboard/ModalParametrosMetasFinanceiras';
import { formatIndicadorValor, formatMoney } from '../../components/financeiro-dashboard/formatters';
import type {
  CanalReceitaFiltro,
  CriterioDataDespesa,
  DashboardDadosBrutos,
  DashboardFinanceiroConfig,
  DashboardFiltros,
  ProjetoRoiItem,
  RegimeContabil,
} from '../../types/financeiroDashboard';
import {
  carregarDadosBrutosDashboardFinanceiro,
  excluirProjetoRoiDashboard,
  salvarConfigDashboardFinanceiro,
  salvarProjetoRoiDashboard,
} from '../../utils/financeiroDashboardApi';
import { calcularDashboardFinanceiro } from '../../utils/financeiroIndicadoresEngine';

const formatDateLocal = (dt: Date) => {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const obterIntervaloMesAtual = () => {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth() + 1;
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const prefix = `${ano}-${String(mes).padStart(2, '0')}`;
  return {
    inicio: `${prefix}-01`,
    fim: `${prefix}-${String(ultimoDia).padStart(2, '0')}`,
  };
};

export default function FinanceiroDashboard() {
  const padraoMes = useMemo(() => obterIntervaloMesAtual(), []);
  const [filtros, setFiltros] = useState<DashboardFiltros>({
    dataInicio: padraoMes.inicio,
    dataFim: padraoMes.fim,
    unidade: 'TODAS',
    regime: 'competencia',
    canal: 'TODOS',
    fonteFinanceira: 'TODAS',
    criterioDataDespesa: 'competencia',
  });
  const [dadosBrutos, setDadosBrutos] = useState<DashboardDadosBrutos | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [modalConfigAberto, setModalConfigAberto] = useState(false);

  const carregar = useCallback(async (range?: { dataInicio: string; dataFim: string }) => {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await carregarDadosBrutosDashboardFinanceiro(range || { dataInicio: padraoMes.inicio, dataFim: padraoMes.fim });
      setDadosBrutos(dados);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar dados financeiros.');
    } finally {
      setCarregando(false);
    }
  }, [padraoMes.inicio, padraoMes.fim]);

  useEffect(() => {
    carregar({ dataInicio: filtros.dataInicio, dataFim: filtros.dataFim });
  }, [filtros.dataInicio, filtros.dataFim, carregar]);

  const resultado = useMemo(() => {
    if (!dadosBrutos) return null;
    return calcularDashboardFinanceiro(dadosBrutos, filtros);
  }, [dadosBrutos, filtros]);

  const aplicarAtalhoPeriodo = (tipo: 'mes_atual' | 'trimestre' | 'ano') => {
    const hoje = new Date();
    const ano = hoje.getFullYear();
    const mes = hoje.getMonth();
    if (tipo === 'mes_atual') {
      const m = obterIntervaloMesAtual();
      setFiltros((f) => ({ ...f, dataInicio: m.inicio, dataFim: m.fim }));
      return;
    }
    if (tipo === 'trimestre') {
      const ini = new Date(ano, mes - 2, 1);
      const fim = new Date(ano, mes + 1, 0);
      setFiltros((f) => ({
        ...f,
        dataInicio: formatDateLocal(ini),
        dataFim: formatDateLocal(fim),
      }));
      return;
    }
    setFiltros((f) => ({ ...f, dataInicio: `${ano}-01-01`, dataFim: `${ano}-12-31` }));
  };

  const handleSalvarConfig = async (novaConfig: DashboardFinanceiroConfig) => {
    const salva = await salvarConfigDashboardFinanceiro(novaConfig);
    setDadosBrutos((prev) => (prev ? { ...prev, config: salva } : prev));
  };

  const handleSalvarProjeto = async (proj: ProjetoRoiItem) => {
    if (!dadosBrutos) return;
    const salva = await salvarProjetoRoiDashboard(dadosBrutos.config, proj);
    setDadosBrutos((prev) => (prev ? { ...prev, config: salva } : prev));
  };

  const handleExcluirProjeto = async (id: string) => {
    if (!dadosBrutos) return;
    const salva = await excluirProjetoRoiDashboard(dadosBrutos.config, id);
    setDadosBrutos((prev) => (prev ? { ...prev, config: salva } : prev));
  };

  const exportarCsv = () => {
    if (!resultado) return;
    const linhas = [
      ['Indicador', 'Valor Atual', 'Periodo Anterior', 'Meta', 'Mercado', 'Formula'],
      ...resultado.comparativoIndicadores.map((r) => [
        r.nome,
        formatIndicadorValor(r.atual, r.unidadeFormato),
        formatIndicadorValor(r.anterior, r.unidadeFormato),
        formatIndicadorValor(r.meta, r.unidadeFormato),
        formatIndicadorValor(r.mercado, r.unidadeFormato),
        r.formula,
      ]),
    ];
    const csv = linhas
      .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dashboard-financeiro-${filtros.dataInicio}-${filtros.dataFim}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportarPdf = () => {
    if (!resultado) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFontSize(16);
    doc.text('Relatório Executivo — Dashboard Financeiro', 40, 44);
    doc.setFontSize(10);
    doc.text(
      `Período: ${filtros.dataInicio} a ${filtros.dataFim} | Unidade: ${filtros.unidade} | Regime: ${filtros.regime.toUpperCase()}`,
      40,
      64,
    );

    let y = 92;
    doc.setFontSize(12);
    doc.text('DRE Gerencial Resumida', 40, y);
    y += 18;
    doc.setFontSize(9.5);
    for (const linha of resultado.dre) {
      doc.text(linha.rotulo, 40, y);
      doc.text(formatMoney(linha.valor), 540, y, { align: 'right' });
      y += 15;
    }

    y += 14;
    doc.setFontSize(12);
    doc.text('Principais Indicadores Financeiros', 40, y);
    y += 18;
    doc.setFontSize(9.5);
    for (const ind of resultado.comparativoIndicadores) {
      if (y > 780) {
        doc.addPage();
        y = 48;
      }
      doc.text(ind.nome, 40, y);
      doc.text(formatIndicadorValor(ind.atual, ind.unidadeFormato), 540, y, { align: 'right' });
      y += 15;
    }

    doc.save(`dashboard-financeiro-${filtros.dataInicio}-${filtros.dataFim}.pdf`);
  };

  return (
    <div className="max-w-7xl mx-auto pt-1 sm:pt-3 pb-24 space-y-5">
      {/* Cabeçalho e Navegação */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/app/financeiro"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-xs shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-[#2952F3]" />
            Voltar
          </Link>
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F0F4FF] border border-[#D0DEFF] text-[#2952F3] text-[10px] font-semibold">
              <Sparkles className="w-3 h-3" />
              <span>Visão Executiva Consolidada</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900 leading-tight truncate">
              Dashboard Financeiro
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModalConfigAberto(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D0DEFF] bg-[#F0F4FF] px-3 py-2 text-xs font-semibold text-[#2952F3] hover:bg-[#E4ECFF] transition cursor-pointer"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Configurar Parâmetros & Metas
          </button>
          <button
            type="button"
            onClick={exportarCsv}
            disabled={!resultado}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={exportarPdf}
            disabled={!resultado}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Exportar PDF
          </button>
        </div>
      </div>

      {/* Filtros Globais */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Filter className="h-3.5 w-3.5 text-[#2952F3]" />
            Contexto da Análise
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => aplicarAtalhoPeriodo('mes_atual')}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Mês Atual
            </button>
            <button
              type="button"
              onClick={() => aplicarAtalhoPeriodo('trimestre')}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Últimos 3 Meses
            </button>
            <button
              type="button"
              onClick={() => aplicarAtalhoPeriodo('ano')}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Ano Atual
            </button>
            <button
              type="button"
              onClick={() => carregar({ dataInicio: filtros.dataInicio, dataFim: filtros.dataFim })}
              title="Atualizar dados"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3 w-3 ${carregando ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Data Inicial</label>
            <input
              type="date"
              value={filtros.dataInicio}
              onChange={(e) => setFiltros((f) => ({ ...f, dataInicio: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Data Final</label>
            <input
              type="date"
              value={filtros.dataFim}
              onChange={(e) => setFiltros((f) => ({ ...f, dataFim: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Unidade</label>
            <select
              value={filtros.unidade}
              onChange={(e) => setFiltros((f) => ({ ...f, unidade: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="TODAS">Todas as Unidades</option>
              {(dadosBrutos?.unidadesDisponiveis || []).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Regime Contábil</label>
            <select
              value={filtros.regime}
              onChange={(e) => setFiltros((f) => ({ ...f, regime: e.target.value as RegimeContabil }))}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="competencia">Competência (Faturado/Incorrido)</option>
              <option value="caixa">Caixa (Recebido/Pago)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Canal de Receita</label>
            <select
              value={filtros.canal}
              onChange={(e) => setFiltros((f) => ({ ...f, canal: e.target.value as CanalReceitaFiltro }))}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="TODOS">Todos os Canais</option>
              <option value="CAIXA_UNIDADES">Caixas & Receita Direta</option>
              <option value="PREFEITURAS">Prefeituras</option>
              <option value="PLANOS_SAUDE">Planos de Saúde</option>
              <option value="ONGS_HOSPITAIS">ONGs e Hospitais</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Fonte Financeira</label>
            <select
              value={filtros.fonteFinanceira || 'TODAS'}
              onChange={(e) => setFiltros((f) => ({ ...f, fonteFinanceira: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
            >
              <option value="TODAS">Todas as Fontes</option>
              {(resultado?.auditoria?.fontesDisponiveis || dadosBrutos?.catalogos?.fonte_financeira || []).map((fonte) => (
                <option key={fonte} value={fonte}>
                  {fonte}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Data das Despesas</label>
            <select
              disabled={filtros.regime === 'caixa'}
              value={filtros.regime === 'caixa' ? 'transacao' : (filtros.criterioDataDespesa || 'competencia')}
              onChange={(e) =>
                setFiltros((f) => ({ ...f, criterioDataDespesa: e.target.value as CriterioDataDespesa }))
              }
              title="Escolha entre mês de competência contábil ou data de transação/vencimento (igual ao módulo Despesas)."
              className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="competencia">Competência Contábil</option>
              <option value="transacao">Data da Transação (Listagem)</option>
            </select>
          </div>
        </div>
      </div>

      {carregando && !resultado ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 flex flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-[#2952F3]" />
          <p className="text-xs font-medium">Consolidando indicadores financeiros...</p>
        </div>
      ) : erro ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          {erro}
        </div>
      ) : resultado ? (
        <>
          <DashboardHeroKpis resultado={resultado} />
          <DashboardDreGerencial resultado={resultado} />
          <DashboardUnidadesFontes
            resultado={resultado}
            unidadeSelecionada={filtros.unidade}
            onSelecionarUnidade={(unidade) => setFiltros((f) => ({ ...f, unidade }))}
          />
          <DashboardFluxoLiquidez resultado={resultado} />
          <DashboardEficienciaRoi
            resultado={resultado}
            unidadesDisponiveis={dadosBrutos?.unidadesDisponiveis || []}
            onSalvarProjeto={handleSalvarProjeto}
            onExcluirProjeto={handleExcluirProjeto}
          />
          <DashboardDiagnosticoMetas resultado={resultado} />
        </>
      ) : null}

      {dadosBrutos ? (
        <ModalParametrosMetasFinanceiras
          aberto={modalConfigAberto}
          onOpenChange={setModalConfigAberto}
          config={dadosBrutos.config}
          catalogos={dadosBrutos.catalogos}
          onSalvar={handleSalvarConfig}
        />
      ) : null}
    </div>
  );
}
