import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft, BarChart3, Download, Filter, Layers, Loader2, Pencil, Search, Table, Trash2 } from 'lucide-react';
import FinanceiroTabsNav from '../../components/FinanceiroTabsNav';
import FinanceiroDespesasDashboardView from '../../components/FinanceiroDespesasDashboardView';
import ModalEdicaoLoteDespesas from '../../components/ModalEdicaoLoteDespesas';
import ModalExportarPlanilhaDespesas from '../../components/ModalExportarPlanilhaDespesas';
import {
  FinanceiroCatalogos,
  FinanceiroDespesa,
  FinanceiroDespesaPayload,
  financeiroAtualizarDespesa,
  financeiroExcluirDespesa,
  financeiroListarCatalogos,
  financeiroListarDespesas,
} from '../../utils/financeiroApi';
import { isUnidadeAtiva, listarUnidades } from '../../utils/unidadesApi';
import { normalizarNomeUnidade, deduplicarUnidades } from '../../utils/unidadesOficiais';
import { extrairDataDespesa, unificarDespesasRepetidas } from '../../utils/financeiroDeduplicacao';
import type { DashboardFinanceiroConfig } from '../../types/financeiroDashboard';
import {
  carregarConfigDashboardFinanceiro,
  obterConfigDashboardLocalOuPadrao,
} from '../../utils/financeiroDashboardApi';
import {
  classificarNaturezaDespesa,
  despesaCorrespondeFiltroCusto,
  OPCOES_FILTRO_CUSTO_ESPECIAL,
  ROTULO_NATUREZA_GERENCIAL,
} from '../../utils/financeiroIndicadoresEngine';
import {
  formatCurrencyInput,
  formatMoney,
  parseCurrencyInput,
  sortValues,
  toCompetenciaApi,
  toCompetenciaInput,
} from '../../utils/financeiroFormatters';

type FinanceiroFiltros = {
  dataInicio: string;
  dataFim: string;
  unidade: string;
  tipo: string;
  custo: string;
  fonteFinanceira: string;
  formaPagamento: string;
  descricao: string;
};

const filtrosIniciais: FinanceiroFiltros = {
  dataInicio: '',
  dataFim: '',
  unidade: '',
  tipo: '',
  custo: '',
  fonteFinanceira: '',
  formaPagamento: '',
  descricao: '',
};

const inputBaseClassName =
  'w-full rounded-xl border border-[#1F2937] bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20';

const selectBaseClassName = `${inputBaseClassName} appearance-auto`;

const normalizeText = (value?: string | null) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const formatDateForExport = (value?: string | null) => String(value || '').trim();

const csvEscape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

export default function FinanceiroListagem() {
  const [items, setItems] = useState<FinanceiroDespesa[]>([]);
  const [catalogos, setCatalogos] = useState<FinanceiroCatalogos>({
    custo: [],
    fonte_financeira: [],
    unidade: [],
    tipo: [],
    forma_pagamento: [],
  });
  const [dashboardConfig, setDashboardConfig] = useState<DashboardFinanceiroConfig>(() =>
    obterConfigDashboardLocalOuPadrao(),
  );
  const [unidadesOptions, setUnidadesOptions] = useState<string[]>([]);
  const [filtrosRascunho, setFiltrosRascunho] = useState<FinanceiroFiltros>(filtrosIniciais);
  const [filtrosAplicados, setFiltrosAplicados] = useState<FinanceiroFiltros>(filtrosIniciais);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [modalExportarAberto, setModalExportarAberto] = useState(false);
  const [modalLoteAberto, setModalLoteAberto] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [edicao, setEdicao] = useState<(FinanceiroDespesaPayload & { id: number; competenciaInput?: string; idsAgrupados?: number[] }) | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [modoVisao, setModoVisao] = useState<'tabela' | 'dashboard'>(
    tabParam === 'dashboard' ? 'dashboard' : 'tabela',
  );

  useEffect(() => {
    if (tabParam === 'dashboard') {
      setModoVisao('dashboard');
    } else if (tabParam === 'tabela') {
      setModoVisao('tabela');
    }
  }, [tabParam]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [despesas, catalogosData, unidadesData, dashConfigData] = await Promise.all([
        financeiroListarDespesas(),
        financeiroListarCatalogos(),
        listarUnidades(),
        carregarConfigDashboardFinanceiro().catch(() => obterConfigDashboardLocalOuPadrao()),
      ]);
      setDashboardConfig(dashConfigData);
      setItems(Array.isArray(despesas) ? despesas : []);
      setCatalogos(
        catalogosData || {
          custo: [],
          fonte_financeira: [],
          unidade: [],
          tipo: [],
          forma_pagamento: [],
        },
      );
      const cadastradas = (Array.isArray(unidadesData) ? unidadesData : [])
        .filter((u) => u && isUnidadeAtiva(u))
        .map((unidade) => String(unidade?.nome || '').trim())
        .filter(Boolean);

      setUnidadesOptions(
        cadastradas.length > 0
          ? deduplicarUnidades(cadastradas, cadastradas)
          : deduplicarUnidades(catalogosData?.unidade || []),
      );
    } catch (e) {
      setError(String(e));
      setItems([]);
      setCatalogos({
        custo: [],
        fonte_financeira: [],
        unidade: [],
        tipo: [],
        forma_pagamento: [],
      });
      setUnidadesOptions([]);
    } finally {
      setLoading(false);
    }
  };

  const formasPagamentoOptions = useMemo(() => {
    const fromCatalog = catalogos?.forma_pagamento || [];
    const fromItems = items.map((i) => i.forma_pagamento).filter(Boolean) as string[];
    return sortValues([...fromCatalog, ...fromItems]);
  }, [catalogos?.forma_pagamento, items]);

  const custoOptions = useMemo(() => {
    const fromCatalog = catalogos?.custo || [];
    const fromItems = items.map((i) => i.custo).filter(Boolean) as string[];
    return sortValues([...fromCatalog, ...fromItems]);
  }, [catalogos?.custo, items]);

  useEffect(() => {
    load();
  }, []);

  const temFiltroAtivo = useMemo(() => {
    return Boolean(
      filtrosAplicados.dataInicio ||
      filtrosAplicados.dataFim ||
      filtrosAplicados.unidade ||
      filtrosAplicados.tipo ||
      filtrosAplicados.custo ||
      filtrosAplicados.fonteFinanceira ||
      filtrosAplicados.formaPagamento ||
      filtrosAplicados.descricao.trim()
    );
  }, [filtrosAplicados]);

  const temAlteracaoPendente = useMemo(() => {
    return (
      filtrosRascunho.dataInicio !== filtrosAplicados.dataInicio ||
      filtrosRascunho.dataFim !== filtrosAplicados.dataFim ||
      filtrosRascunho.unidade !== filtrosAplicados.unidade ||
      filtrosRascunho.tipo !== filtrosAplicados.tipo ||
      filtrosRascunho.custo !== filtrosAplicados.custo ||
      filtrosRascunho.fonteFinanceira !== filtrosAplicados.fonteFinanceira ||
      filtrosRascunho.formaPagamento !== filtrosAplicados.formaPagamento ||
      filtrosRascunho.descricao.trim() !== filtrosAplicados.descricao.trim()
    );
  }, [filtrosRascunho, filtrosAplicados]);

  const itemsFiltrados = useMemo(() => {
    if (!temFiltroAtivo) {
      return [];
    }

    const descricaoFiltro = normalizeText(filtrosAplicados.descricao);
    const filtrados = [...items]
      .filter((item) => {
        const dataTransacao = extrairDataDespesa(item);
        if (filtrosAplicados.dataInicio && dataTransacao && dataTransacao < filtrosAplicados.dataInicio) return false;
        if (filtrosAplicados.dataFim && dataTransacao && dataTransacao > filtrosAplicados.dataFim) return false;
        if (filtrosAplicados.dataInicio && !dataTransacao) return false;
        if (filtrosAplicados.unidade && normalizarNomeUnidade(item.unidade, item.descricao).toUpperCase() !== filtrosAplicados.unidade.toUpperCase()) return false;
        if (filtrosAplicados.tipo && String(item.tipo || '').trim().toUpperCase() !== filtrosAplicados.tipo.toUpperCase()) return false;
        if (filtrosAplicados.custo && !despesaCorrespondeFiltroCusto(item, filtrosAplicados.custo, dashboardConfig)) return false;
        if (filtrosAplicados.fonteFinanceira && String(item.fonte_financeira || '').trim().toUpperCase() !== filtrosAplicados.fonteFinanceira.toUpperCase()) return false;
        if (filtrosAplicados.formaPagamento && String(item.forma_pagamento || '').trim().toUpperCase() !== filtrosAplicados.formaPagamento.toUpperCase()) return false;
        if (descricaoFiltro && !normalizeText(item.descricao).includes(descricaoFiltro)) return false;
        return true;
      })
      .sort((a, b) => {
        const compData = extrairDataDespesa(b).localeCompare(extrairDataDespesa(a));
        if (compData !== 0) return compData;
        return String(a.descricao || '').localeCompare(String(b.descricao || ''), 'pt-BR');
      });

    return unificarDespesasRepetidas(filtrados);
  }, [filtrosAplicados, items, temFiltroAtivo, dashboardConfig]);

  const total = useMemo(
    () => itemsFiltrados.reduce((sum, item) => sum + Number(item.valor || 0), 0),
    [itemsFiltrados],
  );

  const totalRegistrosOriginais = useMemo(() => {
    return itemsFiltrados.reduce((acc, item) => acc + (item.quantidadeIguais || 1), 0);
  }, [itemsFiltrados]);

  const totalDuplicadosUnificados = totalRegistrosOriginais - itemsFiltrados.length;

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const todasSelecionadas =
    itemsFiltrados.length > 0 && itemsFiltrados.every((item) => selectedSet.has(item.id));

  const despesasParaLote = useMemo(
    () => (selectedIds.length > 0 ? itemsFiltrados.filter((item) => selectedSet.has(item.id)) : itemsFiltrados),
    [itemsFiltrados, selectedIds.length, selectedSet],
  );

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const validIds = new Set(itemsFiltrados.map((item) => item.id));
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [itemsFiltrados]);

  const toggleSelectId = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (todasSelecionadas) {
      setSelectedIds([]);
    } else {
      setSelectedIds(itemsFiltrados.map((item) => item.id));
    }
  };

  const atualizarFiltro = (key: keyof FinanceiroFiltros, value: string) => {
    setFiltrosRascunho((current) => ({ ...current, [key]: value }));
  };

  const handleAtualizar = () => {
    setSelectedIds([]);
    setFiltrosAplicados(filtrosRascunho);
    void load();
  };

  const limparFiltros = () => {
    setSelectedIds([]);
    setFiltrosRascunho(filtrosIniciais);
    setFiltrosAplicados(filtrosIniciais);
  };

  const exportarPlanilha = () => {
    if (!itemsFiltrados.length) return;

    const cabecalho = [
      'Data',
      'Descricao',
      'Unidade',
      'Tipo',
      'Custo',
      'Fonte Financeira',
      'Valor',
      'Competencia',
      'Vencimento',
      'Data Pagamento',
      'Forma Pagamento',
    ];

    const linhas = itemsFiltrados.map((item) =>
      [
        formatDateForExport(item.data_transacao),
        item.descricao,
        item.unidade,
        item.tipo,
        item.custo,
        item.fonte_financeira,
        item.valor == null ? '' : Number(item.valor).toFixed(2).replace('.', ','),
        item.competencia,
        formatDateForExport(item.vencimento),
        formatDateForExport(item.data_pagamento),
        item.forma_pagamento,
      ]
        .map(csvEscape)
        .join(';'),
    );

    const csv = ['\uFEFF' + cabecalho.map(csvEscape).join(';'), ...linhas].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'financeiro-listagem.csv';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const onDelete = async (item: FinanceiroDespesa & { idsAgrupados?: number[] }) => {
    const ids = item.idsAgrupados && item.idsAgrupados.length > 0 ? item.idsAgrupados : [item.id];
    const ok = confirm(
      ids.length > 1
        ? `Deseja excluir esta despesa? (${ids.length} lançamentos idênticos unificados serão excluídos)`
        : 'Deseja excluir esta despesa?'
    );
    if (!ok) return;
    try {
      await Promise.all(ids.map((id) => financeiroExcluirDespesa(id)));
      await load();
    } catch (e) {
      setError(String(e));
    }
  };

  const onEdit = (item: FinanceiroDespesa & { idsAgrupados?: number[] }) => {
    setEdicao({
      id: item.id,
      idsAgrupados: item.idsAgrupados,
      data_transacao: item.data_transacao || '',
      custo: item.custo || '',
      fonte_financeira: item.fonte_financeira || '',
      unidade: item.unidade || '',
      tipo: item.tipo || '',
      descricao: item.descricao || '',
      valor: Number.isFinite(Number(item.valor)) ? Number(item.valor) : null,
      competenciaInput: toCompetenciaInput(item.competencia || ''),
      competencia: item.competencia || '',
      vencimento: item.vencimento || '',
      data_pagamento: item.data_pagamento || '',
      forma_pagamento: item.forma_pagamento || '',
    });
  };

  const setEdicaoField = (key: keyof FinanceiroDespesaPayload | 'competenciaInput', value: string) => {
    setEdicao((current) => {
      if (!current) return current;
      if (key === 'valor') {
        return { ...current, valor: parseCurrencyInput(value) };
      }
      if (key === 'competenciaInput') {
        return { ...current, competenciaInput: value, competencia: toCompetenciaApi(value) || '' };
      }
      return { ...current, [key]: value };
    });
  };

  const salvarEdicao = async () => {
    if (!edicao) return;
    setSavingEdit(true);
    setError(null);
    try {
      const payload: FinanceiroDespesaPayload = {
        data_transacao: edicao.data_transacao || null,
        custo: edicao.custo || null,
        fonte_financeira: edicao.fonte_financeira || null,
        unidade: edicao.unidade ? normalizarNomeUnidade(edicao.unidade, edicao.descricao) : null,
        tipo: edicao.tipo || null,
        descricao: edicao.descricao || null,
        valor: Number.isFinite(Number(edicao.valor)) ? Number(edicao.valor) : null,
        competencia: toCompetenciaApi(edicao.competenciaInput || edicao.competencia) || null,
        vencimento: edicao.vencimento || null,
        data_pagamento: edicao.data_pagamento || null,
        forma_pagamento: edicao.forma_pagamento || null,
      };
      const ids = edicao.idsAgrupados && edicao.idsAgrupados.length > 0 ? edicao.idsAgrupados : [edicao.id];
      await Promise.all(ids.map((id) => financeiroAtualizarDespesa(id, payload)));
      setEdicao(null);
      await load();
    } catch (e) {
      setError(String(e));
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/app/financeiro"
            className="p-2.5 rounded-2xl border border-[#E5E8F0] bg-white text-gray-600 hover:text-gray-900 hover:bg-[#F5F7FB] transition shadow-xs cursor-pointer"
            title="Voltar ao Painel Financeiro"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-gray-900 text-xl font-semibold">Despesas</h1>
            <p className="text-sm text-gray-500 mt-1">Tabela detalhada de despesas e gráficos do Controle de Despesas</p>
          </div>
        </div>
      </div>

      <FinanceiroTabsNav value="listagem" />

      {/* Alternador de Visualização: Tabela ou Dashboard */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl bg-slate-100 p-1 border border-slate-200 shadow-inner">
          <button
            type="button"
            onClick={() => {
              setModoVisao('tabela');
              setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.delete('tab');
                return next;
              });
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              modoVisao === 'tabela'
                ? 'bg-white text-blue-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table className="w-4 h-4 text-slate-500" />
            Tabela Detalhada
          </button>
          <button
            type="button"
            onClick={() => {
              setModoVisao('dashboard');
              setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                next.set('tab', 'dashboard');
                return next;
              });
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              modoVisao === 'dashboard'
                ? 'bg-white text-blue-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-blue-600" />
            Dashboard e Gráficos
          </button>
        </div>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div> : null}
      {mensagemSucesso ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
          {mensagemSucesso}
        </div>
      ) : null}

      {modoVisao === 'dashboard' ? (
        <FinanceiroDespesasDashboardView
          despesas={items}
          filtrosIniciais={{
            dataInicio: filtrosAplicados.dataInicio,
            dataFim: filtrosAplicados.dataFim,
            unidade: filtrosAplicados.unidade,
            tipo: filtrosAplicados.tipo,
            custo: filtrosAplicados.custo,
            fonteFinanceira: filtrosAplicados.fonteFinanceira,
            formaPagamento: filtrosAplicados.formaPagamento,
            buscaTexto: filtrosAplicados.descricao,
          }}
          onFiltrosChange={(novos) => {
            const updater = (prev: FinanceiroFiltros) => ({
              ...prev,
              ...(novos.dataInicio !== undefined ? { dataInicio: novos.dataInicio } : {}),
              ...(novos.dataFim !== undefined ? { dataFim: novos.dataFim } : {}),
              ...(novos.unidade !== undefined ? { unidade: novos.unidade === 'TODAS' ? '' : novos.unidade } : {}),
              ...(novos.tipo !== undefined ? { tipo: novos.tipo === 'TODOS' ? '' : novos.tipo } : {}),
              ...(novos.custo !== undefined ? { custo: novos.custo === 'TODOS' ? '' : novos.custo } : {}),
              ...(novos.fonteFinanceira !== undefined
                ? { fonteFinanceira: novos.fonteFinanceira === 'TODAS' ? '' : novos.fonteFinanceira }
                : {}),
              ...(novos.formaPagamento !== undefined
                ? { formaPagamento: novos.formaPagamento === 'TODAS' ? '' : novos.formaPagamento }
                : {}),
              ...(novos.buscaTexto !== undefined ? { descricao: novos.buscaTexto } : {}),
            });
            setFiltrosRascunho(updater);
            setFiltrosAplicados(updater);
          }}
          unidadesOptions={unidadesOptions}
          catalogos={catalogos}
          dashboardConfig={dashboardConfig}
          onExportarPlanilha={() => setModalExportarAberto(true)}
        />
      ) : (
        <div className="rounded-2xl border border-[#E5E8F0] bg-white p-6 space-y-5">
          <div className="flex items-center gap-2 text-[#344054]">
            <Filter className="h-4 w-4" />
            <h2 className="text-base font-semibold">Filtros</h2>
          </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Data Início</label>
            <input
              type="date"
              value={filtrosRascunho.dataInicio}
              onChange={(e) => atualizarFiltro('dataInicio', e.target.value)}
              className={inputBaseClassName}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Data Fim</label>
            <input
              type="date"
              value={filtrosRascunho.dataFim}
              onChange={(e) => atualizarFiltro('dataFim', e.target.value)}
              className={inputBaseClassName}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Unidade</label>
            <select
              value={filtrosRascunho.unidade}
              onChange={(e) => atualizarFiltro('unidade', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              {unidadesOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Tipo</label>
            <select
              value={filtrosRascunho.tipo}
              onChange={(e) => atualizarFiltro('tipo', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              {(catalogos?.tipo || []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="filtro-custo" className="text-sm text-[#667085]">Custo</label>
            <select
              id="filtro-custo"
              aria-label="Custo"
              value={filtrosRascunho.custo}
              onChange={(e) => atualizarFiltro('custo', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              <optgroup label="Não informados / Inferidos">
                {OPCOES_FILTRO_CUSTO_ESPECIAL.map((opt) => (
                  <option key={opt.valor} value={opt.valor}>
                    {opt.rotulo}
                  </option>
                ))}
              </optgroup>
              {custoOptions.length > 0 && (
                <optgroup label="Custos cadastrados">
                  {custoOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Fonte Financeira</label>
            <select
              value={filtrosRascunho.fonteFinanceira}
              onChange={(e) => atualizarFiltro('fonteFinanceira', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              {(catalogos?.fonte_financeira || []).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="filtro-forma-pagamento" className="text-sm text-[#667085]">Forma de Pagamento</label>
            <select
              id="filtro-forma-pagamento"
              aria-label="Forma de Pagamento"
              value={filtrosRascunho.formaPagamento}
              onChange={(e) => atualizarFiltro('formaPagamento', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              {formasPagamentoOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <label className="text-sm text-[#667085]">Descrição</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" />
              <input
                value={filtrosRascunho.descricao}
                onChange={(e) => atualizarFiltro('descricao', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAtualizar();
                }}
                placeholder="Buscar por descrição (pressione Enter ou clique em Atualizar)"
                className="w-full rounded-xl border border-[#1F2937] bg-white py-2.5 pl-9 pr-3 text-sm text-gray-900 outline-none transition focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-[#EAECF0] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm font-medium text-[#475467] flex items-center gap-2 flex-wrap">
            {temFiltroAtivo ? (
              <>
                <span>
                  <strong>{itemsFiltrados.length}</strong> registro(s) exibido(s) • Total <strong>{formatMoney(total)}</strong>
                </span>
                {totalDuplicadosUnificados > 0 && (
                  <span
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs"
                    title={`${totalDuplicadosUnificados} lançamento(s) com mesma data, descrição e valor unificado(s) em um só`}
                  >
                    {totalDuplicadosUnificados} duplicata(s) idêntica(s) unificada(s)
                  </span>
                )}
              </>
            ) : (
              <span className="text-gray-500">
                Nenhum filtro aplicado. Selecione os filtros acima para consultar as despesas.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {temFiltroAtivo && (
              <button
                type="button"
                onClick={limparFiltros}
                className="px-3 py-2 text-sm font-medium text-[#B54708] transition hover:text-[#93370D] cursor-pointer"
              >
                Limpar Filtros
              </button>
            )}
            {temFiltroAtivo && itemsFiltrados.length > 0 && (
              <>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition cursor-pointer"
                  >
                    Limpar seleção ({selectedIds.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalLoteAberto(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#2952F3]/30 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-[#1F46DE] transition hover:bg-blue-100 cursor-pointer"
                >
                  <Layers className="h-4 w-4" />
                  {selectedIds.length > 0
                    ? `Editar selecionadas (${selectedIds.length})`
                    : `Editar filtradas (${itemsFiltrados.length})`}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setModalExportarAberto(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D0D5DD] bg-white px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB] cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#2952F3]" />
              Exportar Planilha
            </button>
            {temAlteracaoPendente && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs">
                Filtros alterados • Clique em Atualizar para aplicar
              </span>
            )}
            <button
              type="button"
              onClick={handleAtualizar}
              className={`inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer shadow-xs ${
                temAlteracaoPendente
                  ? 'bg-blue-600 hover:bg-blue-700 ring-2 ring-blue-400 ring-offset-1'
                  : 'bg-[#2952F3] hover:bg-[#1F46DE]'
              }`}
            >
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Atualizar
            </button>
          </div>
        </div>

        {!temFiltroAtivo ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50/70 p-12 text-center shadow-xs">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2952F3] mx-auto mb-3">
              <Filter className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-gray-900">
              Aplique os filtros acima para exibir a listagem
            </h3>
            <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
              Selecione uma data inicial/final, unidade, tipo, custo, fonte, forma de pagamento ou busque por descrição para visualizar os lançamentos de despesas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200">
              <thead className="bg-zinc-50">
                <tr>
                  <th className="w-10 px-4 py-3 text-left">
                    <input
                      type="checkbox"
                      aria-label="Selecionar todas as despesas filtradas"
                      checked={todasSelecionadas}
                      disabled={itemsFiltrados.length === 0}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-zinc-300 text-[#2952F3] cursor-pointer disabled:opacity-50"
                    />
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Data</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Descrição</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Unidade</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Tipo</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Valor</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-zinc-500 uppercase tracking-wider">Ações</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-zinc-200">
                {itemsFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-sm text-zinc-500">
                      <Search className="w-6 h-6 mx-auto mb-2 text-zinc-400" />
                      <p className="font-semibold text-zinc-700">Nenhuma despesa encontrada com os filtros selecionados.</p>
                      <p className="text-xs text-zinc-400 mt-0.5">Ajuste os filtros acima para encontrar outros registros.</p>
                    </td>
                  </tr>
                ) : (
                  itemsFiltrados.map((item) => {
                    const isSelected = selectedSet.has(item.id);
                    return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${isSelected ? 'bg-blue-50/50 hover:bg-blue-50/70' : 'hover:bg-zinc-50'}`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar despesa ${item.descricao || item.id}`}
                          checked={isSelected}
                          onChange={() => toggleSelectId(item.id)}
                          className="h-4 w-4 rounded border-zinc-300 text-[#2952F3] cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3 text-sm text-zinc-600">{item.data_transacao || '—'}</td>
                      <td className="px-4 py-3 text-sm text-zinc-900 font-medium">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span>{item.descricao || '—'}</span>
                          {item.quantidadeIguais > 1 && (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs"
                              title={`${item.quantidadeIguais} lançamentos com mesma data, descrição e valor unificados`}
                            >
                              {item.quantidadeIguais}x unificados
                            </span>
                          )}
                          {item.forma_pagamento && (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs"
                              title={`Forma de Pagamento: ${item.forma_pagamento}`}
                            >
                              💳 {item.forma_pagamento}
                            </span>
                          )}
                          {!String(item.custo || '').trim() && (() => {
                            const { natureza, explicita } = classificarNaturezaDespesa(item, dashboardConfig);
                            const rotulo = ROTULO_NATUREZA_GERENCIAL[natureza] || 'Sem classificação';
                            if (explicita) return null;
                            return (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border shadow-2xs ${
                                  natureza === 'nao_classificado'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                }`}
                                title="Campo Custo em branco no lançamento; exibição de como o Dashboard Financeiro classifica este item."
                              >
                                {natureza === 'nao_classificado'
                                  ? 'Custo não informado'
                                  : `Custo não informado • Inferido: ${rotulo}`}
                              </span>
                            );
                          })()}
                        </div>
                        {(item.descricao?.includes('[Comprovante:') || item.descricao?.includes('Ref. Contas a Pagar')) && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                              📄 Comprovante Pago
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-zinc-600">{item.unidade || '—'}</td>
                      <td className="px-4 py-3 text-sm text-zinc-600">{item.tipo || '—'}</td>
                      <td className="px-4 py-3 text-sm text-zinc-600">{formatMoney(item.valor)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            className="inline-flex items-center justify-center rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] transition cursor-pointer"
                          >
                            <Pencil className="h-4 w-4 mr-2" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(item)}
                            className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {edicao ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-4xl rounded-2xl bg-white p-6 shadow-xl space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-[#101828]">Editar despesa</h3>
                <p className="text-sm text-[#667085]">Atualize os campos financeiros da despesa selecionada.</p>
              </div>
              <button
                type="button"
                onClick={() => setEdicao(null)}
                className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] transition"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Data da transação</label>
                <input
                  type="date"
                  value={String(edicao.data_transacao || '')}
                  onChange={(e) => setEdicaoField('data_transacao', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Competência</label>
                <input
                  type="month"
                  value={String(edicao.competenciaInput || '')}
                  onChange={(e) => setEdicaoField('competenciaInput', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Valor</label>
                <input
                  inputMode="numeric"
                  value={formatCurrencyInput(edicao.valor)}
                  onChange={(e) => setEdicaoField('valor', e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Unidade</label>
                <select
                  value={String(edicao.unidade || '')}
                  onChange={(e) => setEdicaoField('unidade', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                >
                  <option value="">Selecione...</option>
                  {unidadesOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Tipo</label>
                <select
                  value={String(edicao.tipo || '')}
                  onChange={(e) => setEdicaoField('tipo', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                >
                  <option value="">Selecione...</option>
                  {catalogos.tipo.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Categoria (Custo)</label>
                <select
                  value={String(edicao.custo || '')}
                  onChange={(e) => setEdicaoField('custo', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                >
                  <option value="">Selecione...</option>
                  {catalogos.custo.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Fonte Financeira</label>
                <select
                  value={String(edicao.fonte_financeira || '')}
                  onChange={(e) => setEdicaoField('fonte_financeira', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                >
                  <option value="">Selecione...</option>
                  {catalogos.fonte_financeira.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Forma de Pagamento</label>
                <select
                  value={String(edicao.forma_pagamento || '')}
                  onChange={(e) => setEdicaoField('forma_pagamento', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                >
                  <option value="">Selecione...</option>
                  {catalogos.forma_pagamento.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Vencimento</label>
                <input
                  type="date"
                  value={String(edicao.vencimento || '')}
                  onChange={(e) => setEdicaoField('vencimento', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Data de pagamento</label>
                <input
                  type="date"
                  value={String(edicao.data_pagamento || '')}
                  onChange={(e) => setEdicaoField('data_pagamento', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1 md:col-span-2 lg:col-span-2">
                <label className="text-xs font-medium text-zinc-600">Descrição</label>
                <input
                  value={String(edicao.descricao || '')}
                  onChange={(e) => setEdicaoField('descricao', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EAECF0]">
              <button
                type="button"
                onClick={() => setEdicao(null)}
                className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={salvarEdicao}
                disabled={savingEdit}
                className="inline-flex items-center justify-center rounded-lg bg-[#2952F3] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1F46DE] disabled:opacity-60 transition-all"
              >
                {savingEdit ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Salvar alterações
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ModalExportarPlanilhaDespesas
        open={modalExportarAberto}
        onOpenChange={setModalExportarAberto}
        despesas={items}
        unidadesDisponiveis={unidadesOptions}
        tiposDisponiveis={catalogos?.tipo || []}
        filtrosAtivos={{
          dataInicio: filtrosAplicados.dataInicio,
          dataFim: filtrosAplicados.dataFim,
          tipo: filtrosAplicados.tipo,
          unidade: filtrosAplicados.unidade,
        }}
        onSuccess={({ totalExportado }) => {
          setMensagemSucesso(`Planilha gerada e exportada com sucesso (${totalExportado} registros incluídos)!`);
          setTimeout(() => setMensagemSucesso(null), 5000);
        }}
      />

      <ModalEdicaoLoteDespesas
        open={modalLoteAberto}
        onClose={() => setModalLoteAberto(false)}
        despesas={despesasParaLote}
        catalogos={catalogos}
        unidadesOptions={unidadesOptions}
        formasPagamentoOptions={formasPagamentoOptions}
        onPartialRefresh={load}
        onSuccess={async ({ totalRegistrosAtualizados, totalLinhas, resumoCampos }) => {
          setModalLoteAberto(false);
          setSelectedIds([]);
          await load();
          const detalheCampos = resumoCampos.length > 0 ? ` (${resumoCampos.join(' • ')})` : '';
          const sufixoUnificados =
            totalRegistrosAtualizados > totalLinhas
              ? ` em ${totalRegistrosAtualizados} lançamentos`
              : '';
          setMensagemSucesso(
            `${totalLinhas} despesa(s) atualizada(s)${sufixoUnificados} com sucesso!${detalheCampos}`,
          );
          setTimeout(() => setMensagemSucesso(null), 7000);
        }}
      />
    </div>
  );
}
