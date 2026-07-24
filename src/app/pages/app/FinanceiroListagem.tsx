import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Download, Filter, Loader2, Search, Trash2 } from 'lucide-react';
import FinanceiroTabsNav from '../../components/FinanceiroTabsNav';
import {
  FinanceiroCatalogos,
  FinanceiroDespesa,
  financeiroExcluirDespesa,
  financeiroListarCatalogos,
  financeiroListarDespesas,
} from '../../utils/financeiroApi';
import { listarUnidades } from '../../utils/unidadesApi';

const formatMoney = (value?: number | null) => {
  if (value == null || Number.isNaN(value)) return '—';
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

type FinanceiroFiltros = {
  dataInicio: string;
  dataFim: string;
  unidade: string;
  tipo: string;
  custo: string;
  fonteFinanceira: string;
  descricao: string;
};

const filtrosIniciais: FinanceiroFiltros = {
  dataInicio: '',
  dataFim: '',
  unidade: '',
  tipo: '',
  custo: '',
  fonteFinanceira: '',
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

const sortValues = (values: string[]) =>
  Array.from(new Set(values.map((item) => String(item || '').trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );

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
  const [unidadesOptions, setUnidadesOptions] = useState<string[]>([]);
  const [filtros, setFiltros] = useState<FinanceiroFiltros>(filtrosIniciais);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [despesas, catalogosData, unidadesData] = await Promise.all([
        financeiroListarDespesas(),
        financeiroListarCatalogos(),
        listarUnidades(),
      ]);
      setItems(Array.isArray(despesas) ? despesas : []);
      setCatalogos(catalogosData);
      setUnidadesOptions(
        sortValues((Array.isArray(unidadesData) ? unidadesData : []).map((unidade) => String(unidade?.nome || ''))),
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

  useEffect(() => {
    load();
  }, []);

  const itemsFiltrados = useMemo(() => {
    const descricaoFiltro = normalizeText(filtros.descricao);
    return [...items]
      .filter((item) => {
        const dataTransacao = String(item.data_transacao || '').trim();
        if (filtros.dataInicio && dataTransacao && dataTransacao < filtros.dataInicio) return false;
        if (filtros.dataFim && dataTransacao && dataTransacao > filtros.dataFim) return false;
        if (filtros.dataInicio && !dataTransacao) return false;
        if (filtros.unidade && String(item.unidade || '').trim() !== filtros.unidade) return false;
        if (filtros.tipo && String(item.tipo || '').trim() !== filtros.tipo) return false;
        if (filtros.custo && String(item.custo || '').trim() !== filtros.custo) return false;
        if (filtros.fonteFinanceira && String(item.fonte_financeira || '').trim() !== filtros.fonteFinanceira) return false;
        if (descricaoFiltro && !normalizeText(item.descricao).includes(descricaoFiltro)) return false;
        return true;
      })
      .sort((a, b) => String(b.data_transacao || '').localeCompare(String(a.data_transacao || '')));
  }, [filtros, items]);

  const total = useMemo(
    () => itemsFiltrados.reduce((sum, item) => sum + Number(item.valor || 0), 0),
    [itemsFiltrados],
  );

  const atualizarFiltro = (key: keyof FinanceiroFiltros, value: string) => {
    setFiltros((current) => ({ ...current, [key]: value }));
  };

  const limparFiltros = () => {
    setFiltros(filtrosIniciais);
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

  const onDelete = async (id: number) => {
    const ok = confirm('Deseja excluir esta despesa?');
    if (!ok) return;
    try {
      await financeiroExcluirDespesa(id);
      await load();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-gray-900 text-xl font-semibold">Financeiro</h1>
          <p className="text-sm text-gray-500 mt-1">Listagem de despesas do Controle de Despesas</p>
        </div>
        <Link
          to="/app/financeiro/entrada"
          className="px-4 py-2 rounded-lg bg-white border border-[#E5E8F0] text-sm font-medium text-gray-700 hover:bg-[#F5F7FB] transition"
        >
          Nova entrada
        </Link>
      </div>

      <FinanceiroTabsNav value="listagem" />

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div> : null}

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
              value={filtros.dataInicio}
              onChange={(e) => atualizarFiltro('dataInicio', e.target.value)}
              className={inputBaseClassName}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Data Fim</label>
            <input
              type="date"
              value={filtros.dataFim}
              onChange={(e) => atualizarFiltro('dataFim', e.target.value)}
              className={inputBaseClassName}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Unidade</label>
            <select
              value={filtros.unidade}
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
              value={filtros.tipo}
              onChange={(e) => atualizarFiltro('tipo', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              {catalogos.tipo.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Custo</label>
            <select
              value={filtros.custo}
              onChange={(e) => atualizarFiltro('custo', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              {catalogos.custo.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm text-[#667085]">Fonte Financeira</label>
            <select
              value={filtros.fonteFinanceira}
              onChange={(e) => atualizarFiltro('fonteFinanceira', e.target.value)}
              className={selectBaseClassName}
            >
              <option value="">Selecione</option>
              {catalogos.fonte_financeira.map((option) => (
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
                value={filtros.descricao}
                onChange={(e) => atualizarFiltro('descricao', e.target.value)}
                placeholder="Buscar por descrição"
                className="w-full rounded-xl border border-[#1F2937] bg-white py-2.5 pl-9 pr-3 text-sm text-gray-900 outline-none transition focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-[#EAECF0] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm font-medium text-[#475467]">
            {itemsFiltrados.length} registro(s) encontrados • Total {formatMoney(total)}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={limparFiltros}
              className="px-3 py-2 text-sm font-medium text-[#B54708] transition hover:text-[#93370D]"
            >
              Limpar Filtros
            </button>
            <button
              type="button"
              onClick={exportarPlanilha}
              disabled={!itemsFiltrados.length}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D0D5DD] bg-white px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              Exportar Planilha
            </button>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-xl bg-[#2952F3] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1F46DE] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Atualizar
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200">
            <thead className="bg-zinc-50">
              <tr>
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
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-zinc-500">
                    Nenhuma despesa encontrada.
                  </td>
                </tr>
              ) : (
                itemsFiltrados.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="px-4 py-3 text-sm text-zinc-600">{item.data_transacao || '—'}</td>
                    <td className="px-4 py-3 text-sm text-zinc-900 font-medium">{item.descricao || '—'}</td>
                    <td className="px-4 py-3 text-sm text-zinc-600">{item.unidade || '—'}</td>
                    <td className="px-4 py-3 text-sm text-zinc-600">{item.tipo || '—'}</td>
                    <td className="px-4 py-3 text-sm text-zinc-600">{formatMoney(item.valor)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100 transition"
                      >
                        <Trash2 className="h-4 w-4 mr-2" />
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
