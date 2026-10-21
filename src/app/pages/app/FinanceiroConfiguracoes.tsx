import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRightLeft, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import FinanceiroTabsNav from '../../components/FinanceiroTabsNav';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  FinanceiroCatalogoKey,
  FinanceiroCatalogos,
  FinanceiroRegraImportacao,
  FinanceiroRegraImportacaoPayload,
  financeiroCriarRegraImportacao,
  financeiroExcluirRegraImportacao,
  financeiroListarCatalogos,
  financeiroListarRegrasImportacao,
  financeiroSalvarCatalogos,
  financeiroAtualizarRegraImportacao,
  financeiroRenomearOpcaoCatalogo,
} from '../../utils/financeiroApi';
import { listarUnidades } from '../../utils/unidadesApi';

const catalogosVazios: FinanceiroCatalogos = {
  custo: [],
  fonte_financeira: [],
  unidade: [],
  tipo: [],
  forma_pagamento: [],
};

const catalogoLabels: Record<FinanceiroCatalogoKey, string> = {
  custo: 'Categoria (Custo)',
  fonte_financeira: 'Fonte Financeira',
  unidade: 'Unidade',
  tipo: 'Tipo',
  forma_pagamento: 'Forma de Pagamento',
};

const catalogoOrder: FinanceiroCatalogoKey[] = ['custo', 'fonte_financeira', 'tipo', 'forma_pagamento'];

const selectClassName =
  'w-full rounded-xl border border-[#D0D5DD] bg-white px-3 py-2.5 text-sm text-[#101828] outline-none transition focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/20';

const inputClassName = `${selectClassName} placeholder:text-[#98A2B3]`;

const sortValues = (values: string[]) =>
  Array.from(new Set(values.map((item) => item.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));

const formatRuleFields = (rule: FinanceiroRegraImportacao) => {
  const entries = [
    rule.custo ? `Categoria: ${rule.custo}` : null,
    rule.fonte_financeira ? `Fonte: ${rule.fonte_financeira}` : null,
    rule.unidade ? `Unidade: ${rule.unidade}` : null,
    rule.tipo ? `Tipo: ${rule.tipo}` : null,
    rule.forma_pagamento ? `Pagamento: ${rule.forma_pagamento}` : null,
  ].filter(Boolean);
  return entries.length ? entries.join(' • ') : 'Nenhum campo automático definido.';
};

export default function FinanceiroConfiguracoes() {
  const [activeTab, setActiveTab] = useState<'catalogos' | 'regras'>('catalogos');
  const [catalogos, setCatalogos] = useState<FinanceiroCatalogos>(catalogosVazios);
  const [unidadesOptions, setUnidadesOptions] = useState<string[]>([]);
  const [regras, setRegras] = useState<FinanceiroRegraImportacao[]>([]);
  const [termoBuscaRegras, setTermoBuscaRegras] = useState('');
  const [catalogoSelecionado, setCatalogoSelecionado] = useState<FinanceiroCatalogoKey>('custo');
  const [novaOpcao, setNovaOpcao] = useState('');
  const [novaRegra, setNovaRegra] = useState<FinanceiroRegraImportacaoPayload>({
    palavra_chave: '',
    custo: '',
    fonte_financeira: '',
    unidade: '',
    tipo: '',
    forma_pagamento: '',
  });
  const [loading, setLoading] = useState(false);
  const [savingCatalogo, setSavingCatalogo] = useState(false);
  const [savingRegra, setSavingRegra] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [catalogoEdicao, setCatalogoEdicao] = useState<{
    key: FinanceiroCatalogoKey;
    original: string;
    value: string;
    modo: 'renomear' | 'transferir';
    destinoExistente: string;
  } | null>(null);
  const [regraEdicao, setRegraEdicao] = useState<(FinanceiroRegraImportacaoPayload & { id: string }) | null>(null);

  const carregar = async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalogosData, regrasData, unidadesData] = await Promise.all([
        financeiroListarCatalogos(),
        financeiroListarRegrasImportacao(),
        listarUnidades(),
      ]);
      setCatalogos(catalogosData);
      setRegras(Array.isArray(regrasData) ? regrasData : []);
      setUnidadesOptions(
        sortValues((Array.isArray(unidadesData) ? unidadesData : []).map((unidade) => String(unidade?.nome || ''))),
      );
    } catch (e) {
      setError(String(e));
      setCatalogos(catalogosVazios);
      setUnidadesOptions([]);
      setRegras([]);
    } finally {
      setLoading(false);
    }
  };

  const regrasFiltradas = useMemo(() => {
    const termo = termoBuscaRegras.trim().toLowerCase();
    if (!termo) return regras;
    return regras.filter((regra) => {
      const matchPalavraChave = String(regra.palavra_chave || '').toLowerCase().includes(termo);
      const matchCusto = String(regra.custo || '').toLowerCase().includes(termo);
      const matchFonte = String(regra.fonte_financeira || '').toLowerCase().includes(termo);
      const matchUnidade = String(regra.unidade || '').toLowerCase().includes(termo);
      const matchTipo = String(regra.tipo || '').toLowerCase().includes(termo);
      const matchForma = String(regra.forma_pagamento || '').toLowerCase().includes(termo);
      return matchPalavraChave || matchCusto || matchFonte || matchUnidade || matchTipo || matchForma;
    });
  }, [regras, termoBuscaRegras]);

  useEffect(() => {
    void carregar();
  }, []);

  const opcoesAtuais = useMemo(() => catalogos[catalogoSelecionado] || [], [catalogos, catalogoSelecionado]);

  const salvarCatalogos = async (nextCatalogos: FinanceiroCatalogos, message: string) => {
    setSavingCatalogo(true);
    setError(null);
    setSuccess(null);
    try {
      const saved = await financeiroSalvarCatalogos(nextCatalogos);
      setCatalogos(saved);
      setSuccess(message);
    } catch (e) {
      setError(String(e));
    } finally {
      setSavingCatalogo(false);
    }
  };

  const adicionarOpcao = async () => {
    const option = novaOpcao.trim();
    if (!option) return;
    const nextCatalogos: FinanceiroCatalogos = {
      ...catalogos,
      [catalogoSelecionado]: sortValues([...(catalogos[catalogoSelecionado] || []), option]),
    };
    await salvarCatalogos(nextCatalogos, `${catalogoLabels[catalogoSelecionado]} atualizada com sucesso.`);
    setNovaOpcao('');
  };

  const removerOpcao = async (option: string) => {
    const nextCatalogos: FinanceiroCatalogos = {
      ...catalogos,
      [catalogoSelecionado]: (catalogos[catalogoSelecionado] || []).filter((item) => item !== option),
    };
    await salvarCatalogos(nextCatalogos, `${option} removido de ${catalogoLabels[catalogoSelecionado]}.`);

    // Limpa a opção removida de quaisquer regras de importação associadas para evitar regras com categorias fantasmas
    const keyCampo = catalogoSelecionado as keyof FinanceiroRegraImportacao;
    const regrasParaAtualizar = regras.filter((r) => r[keyCampo] === option);
    if (regrasParaAtualizar.length > 0) {
      for (const regra of regrasParaAtualizar) {
        try {
          await financeiroSalvarRegraImportacao({
            ...regra,
            [keyCampo]: null,
          });
        } catch {}
      }
      const atualizadas = await financeiroListarRegrasImportacao();
      setRegras(Array.isArray(atualizadas) ? atualizadas : []);
    }
  };

  const opcoesParaTransferencia = useMemo(() => {
    if (!catalogoEdicao) return [];
    return (catalogos[catalogoEdicao.key] || []).filter((item) => item !== catalogoEdicao.original);
  }, [catalogos, catalogoEdicao]);

  const jaExisteNoCatalogo = useMemo(() => {
    if (!catalogoEdicao || catalogoEdicao.modo !== 'renomear') return false;
    const v = catalogoEdicao.value.trim().toLowerCase();
    if (!v || v === catalogoEdicao.original.trim().toLowerCase()) return false;
    return (catalogos[catalogoEdicao.key] || []).some((item) => item.toLowerCase() === v);
  }, [catalogoEdicao, catalogos]);

  const salvarEdicaoCatalogo = async () => {
    if (!catalogoEdicao) return;
    const isTransfer = catalogoEdicao.modo === 'transferir';
    const nextValue = isTransfer ? catalogoEdicao.destinoExistente.trim() : catalogoEdicao.value.trim();
    if (!nextValue) return;

    if (nextValue === catalogoEdicao.original) {
      setCatalogoEdicao(null);
      return;
    }

    setSavingCatalogo(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await financeiroRenomearOpcaoCatalogo({
        key: catalogoEdicao.key,
        oldValue: catalogoEdicao.original,
        newValue: nextValue,
      });

      if (res?.catalogos) {
        setCatalogos(res.catalogos);
      } else {
        const currentOptions = catalogos[catalogoEdicao.key] || [];
        const filtered = currentOptions.filter((item) => item !== catalogoEdicao.original);
        if (!filtered.includes(nextValue)) {
          filtered.push(nextValue);
        }
        setCatalogos({
          ...catalogos,
          [catalogoEdicao.key]: sortValues(filtered),
        });
      }

      if (res?.regrasAtualizadas && res.regrasAtualizadas > 0) {
        const atualizadas = await financeiroListarRegrasImportacao();
        setRegras(Array.isArray(atualizadas) ? atualizadas : []);
      }

      const despesasTxt =
        res?.despesasAtualizadas && res.despesasAtualizadas > 0
          ? ` e ${res.despesasAtualizadas} despesa(s) vinculada(s) foram transferidas`
          : '';
      const regrasTxt =
        res?.regrasAtualizadas && res.regrasAtualizadas > 0
          ? ` e ${res.regrasAtualizadas} regra(s) de importação atualizada(s)`
          : '';

      const acaoTxt = isTransfer || jaExisteNoCatalogo ? 'transferido para' : 'alterado para';
      setSuccess(
        `"${catalogoEdicao.original}" ${acaoTxt} "${nextValue}" com sucesso${despesasTxt}${regrasTxt}.`,
      );
      setCatalogoEdicao(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setSavingCatalogo(false);
    }
  };

  const criarRegra = async () => {
    if (!novaRegra.palavra_chave.trim()) return;
    setSavingRegra(true);
    setError(null);
    setSuccess(null);
    try {
      const criada = await financeiroCriarRegraImportacao({
        palavra_chave: novaRegra.palavra_chave.trim(),
        custo: novaRegra.custo || null,
        fonte_financeira: novaRegra.fonte_financeira || null,
        unidade: novaRegra.unidade || null,
        tipo: novaRegra.tipo || null,
        forma_pagamento: novaRegra.forma_pagamento || null,
      });
      setRegras((current) =>
        [...current, criada].sort((a, b) => a.palavra_chave.localeCompare(b.palavra_chave, 'pt-BR')),
      );
      setNovaRegra({
        palavra_chave: '',
        custo: '',
        fonte_financeira: '',
        unidade: '',
        tipo: '',
        forma_pagamento: '',
      });
      setSuccess('Regra de importação criada com sucesso.');
    } catch (e) {
      setError(String(e));
    } finally {
      setSavingRegra(false);
    }
  };

  const removerRegra = async (id: string) => {
    setError(null);
    setSuccess(null);
    try {
      await financeiroExcluirRegraImportacao(id);
      setRegras((current) => current.filter((item) => item.id !== id));
      setSuccess('Regra de importação removida com sucesso.');
    } catch (e) {
      setError(String(e));
    }
  };

  const salvarEdicaoRegra = async () => {
    if (!regraEdicao || !regraEdicao.palavra_chave.trim()) return;
    setSavingRegra(true);
    setError(null);
    setSuccess(null);
    try {
      const atualizada = await financeiroAtualizarRegraImportacao(regraEdicao.id, {
        palavra_chave: regraEdicao.palavra_chave.trim(),
        custo: regraEdicao.custo || null,
        fonte_financeira: regraEdicao.fonte_financeira || null,
        unidade: regraEdicao.unidade || null,
        tipo: regraEdicao.tipo || null,
        forma_pagamento: regraEdicao.forma_pagamento || null,
      });
      setRegras((current) =>
        current
          .map((item) => (item.id === atualizada.id ? atualizada : item))
          .sort((a, b) => a.palavra_chave.localeCompare(b.palavra_chave, 'pt-BR')),
      );
      setRegraEdicao(null);
      setSuccess('Regra de importação atualizada com sucesso.');
    } catch (e) {
      setError(String(e));
    } finally {
      setSavingRegra(false);
    }
  };

  const renderSelect = (
    label: string,
    key: keyof FinanceiroRegraImportacaoPayload,
    options: string[],
  ) => (
    <div className="space-y-1.5">
      <label className="text-sm font-medium text-[#344054]">{label}</label>
      <select
        value={String(novaRegra[key] || '')}
        onChange={(e) => setNovaRegra((current) => ({ ...current, [key]: e.target.value }))}
        className={selectClassName}
      >
        <option value="">(Ignorar)</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-6">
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
          <p className="mt-1 text-sm text-gray-500">Configure os catálogos e as regras de importação do módulo de despesas.</p>
        </div>
      </div>

      <FinanceiroTabsNav value="configuracoes" />

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div> : null}
      {success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{success}</div> : null}

      <div className="rounded-2xl border border-[#E5E8F0] bg-white p-6">
        <div className="border-b border-[#EAECF0]">
          <div className="flex flex-wrap gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('catalogos')}
              className={`border-b-2 px-1 pb-3 text-sm font-medium transition ${
                activeTab === 'catalogos'
                  ? 'border-[#2952F3] text-[#2952F3]'
                  : 'border-transparent text-[#667085] hover:text-[#344054]'
              }`}
            >
              Catálogos
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('regras')}
              className={`border-b-2 px-1 pb-3 text-sm font-medium transition ${
                activeTab === 'regras'
                  ? 'border-[#2952F3] text-[#2952F3]'
                  : 'border-transparent text-[#667085] hover:text-[#344054]'
              }`}
            >
              Regras de Importação
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-sm text-[#667085]">Carregando configurações...</div>
        ) : activeTab === 'catalogos' ? (
          <div className="mt-5 overflow-hidden rounded-2xl border border-[#E5E8F0]">
            <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]">
              <aside className="border-b border-[#E5E8F0] bg-[#F8FAFC] p-3 md:border-b-0 md:border-r">
                <div className="space-y-1">
                  {catalogoOrder.map((key) => {
                    const active = key === catalogoSelecionado;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCatalogoSelecionado(key)}
                        className={`flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                          active
                            ? 'bg-[#DCE8FF] text-[#2952F3]'
                            : 'text-[#344054] hover:bg-white hover:text-[#101828]'
                        }`}
                      >
                        {catalogoLabels[key]}
                      </button>
                    );
                  })}
                </div>
              </aside>

              <div className="p-5">
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold text-[#101828]">{catalogoLabels[catalogoSelecionado]}</h2>
                    <p className="mt-1 text-sm text-[#667085]">
                      {catalogoSelecionado === 'custo' && 'Opcoes usadas nas regras e nos lancamentos para categoria.'}
                      {catalogoSelecionado === 'fonte_financeira' && 'Opcoes usadas nas regras e nos lancamentos para fonte financeira.'}
                      {catalogoSelecionado === 'tipo' && 'Opcoes usadas nas regras e nos lancamentos para tipo.'}
                      {catalogoSelecionado === 'forma_pagamento' && 'Opcoes usadas nas regras e nos lancamentos para forma de pagamento.'}
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 md:flex-row">
                    <input
                      value={novaOpcao}
                      onChange={(e) => setNovaOpcao(e.target.value)}
                      placeholder="Nova opção..."
                      className={inputClassName}
                    />
                    <button
                      type="button"
                      onClick={adicionarOpcao}
                      disabled={savingCatalogo || !novaOpcao.trim()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2952F3] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1F46DE] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Plus className="h-4 w-4" />
                      Adicionar
                    </button>
                  </div>

                  <div className="min-h-[220px] rounded-xl border border-[#EAECF0] bg-white">
                    {opcoesAtuais.length === 0 ? (
                      <div className="px-6 py-16 text-center text-sm text-[#98A2B3]">Nenhuma opção cadastrada.</div>
                    ) : (
                      <div className="divide-y divide-[#EAECF0]">
                        {opcoesAtuais.map((option) => (
                          <div key={option} className="flex items-center justify-between gap-3 px-4 py-3">
                            <span className="text-sm font-medium text-[#101828]">{option}</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setCatalogoEdicao({
                                    key: catalogoSelecionado,
                                    original: option,
                                    value: option,
                                    modo: 'transferir',
                                    destinoExistente: '',
                                  })
                                }
                                className="inline-flex items-center justify-center rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB]"
                                title={`Transferir despesas de ${option} para outra opção existente`}
                              >
                                <ArrowRightLeft className="mr-2 h-4 w-4 text-[#2952F3]" />
                                Transferir
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setCatalogoEdicao({
                                    key: catalogoSelecionado,
                                    original: option,
                                    value: option,
                                    modo: 'renomear',
                                    destinoExistente: '',
                                  })
                                }
                                className="inline-flex items-center justify-center rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB]"
                              >
                                <Pencil className="mr-2 h-4 w-4" />
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => void removerOpcao(option)}
                                className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Remover
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="rounded-2xl border border-[#E5E8F0] bg-white p-5">
              <div>
                <h2 className="text-lg font-semibold text-[#101828]">Nova Regra</h2>
                <p className="mt-1 text-sm text-[#667085]">
                  Use palavras-chave para preencher campos automaticamente durante a importacao.
                </p>
              </div>
              <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-[#344054]">Palavra-chave</label>
                  <input
                    value={novaRegra.palavra_chave}
                    onChange={(e) => setNovaRegra((current) => ({ ...current, palavra_chave: e.target.value }))}
                    placeholder="Ex: Uber"
                    className={inputClassName}
                  />
                </div>
                {renderSelect('Categoria (Custo)', 'custo', catalogos.custo)}
                {renderSelect('Fonte Financeira', 'fonte_financeira', catalogos.fonte_financeira)}
                {renderSelect('Unidade', 'unidade', unidadesOptions)}
                {renderSelect('Tipo', 'tipo', catalogos.tipo)}
                {renderSelect('Forma de Pagamento', 'forma_pagamento', catalogos.forma_pagamento)}
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={criarRegra}
                  disabled={savingRegra || !novaRegra.palavra_chave.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#12B76A] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#039855] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  Criar Regra
                </button>
              </div>
            </div>

            {/* Barra de Pesquisa de Regras */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={termoBuscaRegras}
                  onChange={(e) => setTermoBuscaRegras(e.target.value)}
                  placeholder="Pesquisar por palavra-chave, categoria, tipo..."
                  className="w-full rounded-xl border border-gray-300 bg-white py-2 pl-9 pr-8 text-sm text-gray-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                {termoBuscaRegras && (
                  <button
                    type="button"
                    onClick={() => setTermoBuscaRegras('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                    title="Limpar pesquisa"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="text-xs font-medium text-gray-500">
                {regrasFiltradas.length} {regrasFiltradas.length === 1 ? 'regra encontrada' : 'regras encontradas'}
                {termoBuscaRegras && ` de ${regras.length}`}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#E5E8F0] bg-white">
              <table className="min-w-full divide-y divide-[#EAECF0]">
                <thead className="bg-[#F9FAFB]">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-[#667085]">Palavra-chave</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-[#667085]">Campos automáticos</th>
                    <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-[#667085]">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECF0] bg-white">
                  {regras.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-10 text-center text-sm text-[#98A2B3]">
                        Nenhuma regra cadastrada.
                      </td>
                    </tr>
                  ) : regrasFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-10 text-center text-sm text-gray-500">
                        Nenhuma regra encontrada para "{termoBuscaRegras}".
                        <button
                          type="button"
                          onClick={() => setTermoBuscaRegras('')}
                          className="ml-2 font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          Limpar busca
                        </button>
                      </td>
                    </tr>
                  ) : (
                    regrasFiltradas.map((regra) => (
                      <tr key={regra.id}>
                        <td className="px-4 py-3 text-sm font-medium text-[#101828]">{regra.palavra_chave}</td>
                        <td className="px-4 py-3 text-sm text-[#475467]">{formatRuleFields(regra)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setRegraEdicao({
                                  id: regra.id,
                                  palavra_chave: regra.palavra_chave,
                                  custo: regra.custo || '',
                                  fonte_financeira: regra.fonte_financeira || '',
                                  unidade: regra.unidade || '',
                                  tipo: regra.tipo || '',
                                  forma_pagamento: regra.forma_pagamento || '',
                                })
                              }
                              className="inline-flex items-center justify-center rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB]"
                            >
                              <Pencil className="mr-2 h-4 w-4" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => void removerRegra(regra.id)}
                              className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100"
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Excluir
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <Dialog open={Boolean(catalogoEdicao)} onOpenChange={(open) => (!open ? setCatalogoEdicao(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {catalogoEdicao?.modo === 'transferir' ? 'Transferir opções e despesas' : 'Editar ou transferir opção'}
            </DialogTitle>
            <DialogDescription>
              {catalogoEdicao
                ? `Gerencie a opção "${catalogoEdicao.original}" em ${catalogoLabels[catalogoEdicao.key]}.`
                : 'Edite a opção selecionada.'}
            </DialogDescription>
          </DialogHeader>

          {/* Seletor de Modo: Renomear ou Transferir */}
          <div className="flex rounded-xl bg-[#F2F4F7] p-1">
            <button
              type="button"
              onClick={() =>
                setCatalogoEdicao((current) => (current ? { ...current, modo: 'renomear' } : null))
              }
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                catalogoEdicao?.modo === 'renomear'
                  ? 'bg-white text-[#101828] shadow-sm'
                  : 'text-[#475467] hover:text-[#101828]'
              }`}
            >
              Renomear (Novo nome)
            </button>
            <button
              type="button"
              onClick={() =>
                setCatalogoEdicao((current) => (current ? { ...current, modo: 'transferir' } : null))
              }
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                catalogoEdicao?.modo === 'transferir'
                  ? 'bg-white text-[#2952F3] shadow-sm'
                  : 'text-[#475467] hover:text-[#101828]'
              }`}
            >
              Transferir para existente
            </button>
          </div>

          {catalogoEdicao?.modo === 'transferir' ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#475467]">Opção de Origem (atual)</label>
                <div className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-sm font-semibold text-[#101828]">
                  {catalogoEdicao.original}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#344054]">
                  Transferir todas as despesas para a opção já cadastrada:
                </label>
                <select
                  value={catalogoEdicao.destinoExistente}
                  onChange={(e) =>
                    setCatalogoEdicao((current) =>
                      current ? { ...current, destinoExistente: e.target.value } : current,
                    )
                  }
                  className={selectClassName}
                >
                  <option value="">Selecione uma opção existente...</option>
                  {opcoesParaTransferencia.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {catalogoEdicao.destinoExistente ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  <span className="font-semibold">Confirmação da transferência:</span> Todas as despesas e regras de importação vinculadas a <strong className="font-bold text-amber-950">"{catalogoEdicao.original}"</strong> serão transferidas para <strong className="font-bold text-amber-950">"{catalogoEdicao.destinoExistente}"</strong>. A opção antiga <strong className="font-bold text-amber-950">"{catalogoEdicao.original}"</strong> será unificada e removida do catálogo.
                </div>
              ) : (
                <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs leading-relaxed text-blue-800">
                  Selecione acima a opção existente que passará a constar em todas as despesas de <strong>"{catalogoEdicao.original}"</strong>.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#344054]">Novo nome</label>
                <input
                  value={catalogoEdicao?.value || ''}
                  onChange={(e) =>
                    setCatalogoEdicao((current) =>
                      current ? { ...current, value: e.target.value } : current,
                    )
                  }
                  className={inputClassName}
                  placeholder="Digite o novo nome"
                />
              </div>

              {jaExisteNoCatalogo ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  <span className="font-semibold">Opção já cadastrada:</span> O nome <strong className="font-bold text-amber-950">"{catalogoEdicao?.value.trim()}"</strong> já existe em {catalogoEdicao ? catalogoLabels[catalogoEdicao.key] : ''}. Ao salvar, todas as despesas de <strong className="font-bold text-amber-950">"{catalogoEdicao?.original}"</strong> serão transferidas para ela e unificadas!
                </div>
              ) : (
                catalogoEdicao && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs leading-relaxed text-blue-800">
                    <span className="font-semibold">Atualização em cascata:</span> Todas as despesas e regras de importação vinculadas a <strong className="font-semibold text-blue-950">"{catalogoEdicao.original}"</strong> serão automaticamente migradas para o novo nome.
                  </div>
                )
              )}
            </div>
          )}

          <DialogFooter>
            <button
              type="button"
              onClick={() => setCatalogoEdicao(null)}
              disabled={savingCatalogo}
              className="rounded-xl border border-[#D0D5DD] bg-white px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB] disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void salvarEdicaoCatalogo()}
              disabled={
                savingCatalogo ||
                (catalogoEdicao?.modo === 'transferir'
                  ? !catalogoEdicao.destinoExistente
                  : !catalogoEdicao?.value.trim())
              }
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2952F3] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1F46DE] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingCatalogo ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  {catalogoEdicao?.modo === 'transferir' ? 'Transferindo...' : 'Salvando e migrando...'}
                </>
              ) : catalogoEdicao?.modo === 'transferir' || jaExisteNoCatalogo ? (
                'Transferir e unificar'
              ) : (
                'Salvar e migrar'
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(regraEdicao)} onOpenChange={(open) => (!open ? setRegraEdicao(null) : undefined)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Editar regra de importação</DialogTitle>
            <DialogDescription>Atualize a palavra-chave e os campos automáticos desta regra.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#344054]">Palavra-chave</label>
              <input
                value={regraEdicao?.palavra_chave || ''}
                onChange={(e) =>
                  setRegraEdicao((current) => (current ? { ...current, palavra_chave: e.target.value } : current))
                }
                placeholder="Ex: Uber"
                className={inputClassName}
              />
            </div>
            {[
              ['Categoria (Custo)', 'custo', catalogos.custo],
              ['Fonte Financeira', 'fonte_financeira', catalogos.fonte_financeira],
              ['Unidade', 'unidade', unidadesOptions],
              ['Tipo', 'tipo', catalogos.tipo],
              ['Forma de Pagamento', 'forma_pagamento', catalogos.forma_pagamento],
            ].map(([label, key, options]) => (
              <div key={String(key)} className="space-y-1.5">
                <label className="text-sm font-medium text-[#344054]">{label}</label>
                <select
                  value={String(regraEdicao?.[key as keyof typeof regraEdicao] || '')}
                  onChange={(e) =>
                    setRegraEdicao((current) =>
                      current ? { ...current, [key as string]: e.target.value } : current,
                    )
                  }
                  className={selectClassName}
                >
                  <option value="">(Ignorar)</option>
                  {(options as string[]).map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setRegraEdicao(null)}
              className="rounded-xl border border-[#D0D5DD] bg-white px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-[#F9FAFB]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void salvarEdicaoRegra()}
              disabled={savingRegra || !regraEdicao?.palavra_chave.trim()}
              className="rounded-xl bg-[#2952F3] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1F46DE] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Salvar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
