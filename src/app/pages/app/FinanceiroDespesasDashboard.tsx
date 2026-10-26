import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router';
import { ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import FinanceiroTabsNav from '../../components/FinanceiroTabsNav';
import FinanceiroDespesasDashboardView from '../../components/FinanceiroDespesasDashboardView';
import ModalExportarPlanilhaDespesas from '../../components/ModalExportarPlanilhaDespesas';
import {
  FinanceiroCatalogos,
  FinanceiroDespesa,
  financeiroListarCatalogos,
  financeiroListarDespesas,
} from '../../utils/financeiroApi';
import { isUnidadeAtiva, listarUnidades } from '../../utils/unidadesApi';
import { deduplicarUnidades } from '../../utils/unidadesOficiais';

export default function FinanceiroDespesasDashboard() {
  const navigate = useNavigate();
  const [despesas, setDespesas] = useState<FinanceiroDespesa[]>([]);
  const [catalogos, setCatalogos] = useState<FinanceiroCatalogos>({
    custo: [],
    fonte_financeira: [],
    unidade: [],
    tipo: [],
    forma_pagamento: [],
  });
  const [unidadesOptions, setUnidadesOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalExportarAberto, setModalExportarAberto] = useState(false);

  const carregarDados = async () => {
    setLoading(true);
    setError(null);
    try {
      const [despesasData, catalogosData, unidadesData] = await Promise.all([
        financeiroListarDespesas(),
        financeiroListarCatalogos(),
        listarUnidades(),
      ]);

      setDespesas(Array.isArray(despesasData) ? despesasData : []);
      if (catalogosData) setCatalogos(catalogosData);

      const cadastradas = (Array.isArray(unidadesData) ? unidadesData : [])
        .filter((u: any) => u && isUnidadeAtiva(u))
        .map((u: any) => String(u?.nome || '').trim())
        .filter(Boolean);

      setUnidadesOptions(
        cadastradas.length > 0
          ? deduplicarUnidades(cadastradas, cadastradas)
          : deduplicarUnidades(catalogosData?.unidade || []),
      );
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarDados();
  }, []);

  return (
    <div className="space-y-6">
      {/* Topo com botão voltar */}
      <div className="flex items-center justify-between">
        <Link
          to="/app/financeiro"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar para Painel Financeiro
        </Link>
        <button
          type="button"
          onClick={carregarDados}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar Dados
        </button>
      </div>

      {/* Abas do Financeiro */}
      <FinanceiroTabsNav value="dashboard" />

      {/* Tratamento de Erro */}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-center justify-between">
          <p>Erro ao carregar despesas: {error}</p>
          <button
            type="button"
            onClick={carregarDados}
            className="px-3 py-1 rounded-lg bg-red-100 font-semibold hover:bg-red-200 transition"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Loading ou Conteúdo */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-16 flex flex-col items-center justify-center gap-3 text-slate-500 shadow-sm">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          <p className="text-sm font-medium">Carregando indicadores e gráficos das despesas...</p>
        </div>
      ) : (
        <FinanceiroDespesasDashboardView
          despesas={despesas}
          unidadesOptions={unidadesOptions}
          catalogos={catalogos}
          onNovaDespesa={() => navigate('/app/financeiro/despesas')}
          onExportarPlanilha={() => setModalExportarAberto(true)}
        />
      )}

      {/* Modal de Exportar Planilha */}
      <ModalExportarPlanilhaDespesas
        open={modalExportarAberto}
        onOpenChange={setModalExportarAberto}
        despesas={despesas}
        tiposDisponiveis={catalogos.tipo}
        unidadesDisponiveis={unidadesOptions}
      />
    </div>
  );
}
