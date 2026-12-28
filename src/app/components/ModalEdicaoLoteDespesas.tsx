import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Layers, Loader2 } from 'lucide-react';
import {
  FinanceiroCatalogos,
  FinanceiroDespesa,
  FinanceiroDespesaPayload,
  financeiroAtualizarDespesa,
} from '../utils/financeiroApi';
import {
  formatCurrencyInput,
  formatMoney,
  parseCurrencyInput,
  sortValues,
  toCompetenciaApi,
} from '../utils/financeiroFormatters';
import { normalizarNomeUnidade } from '../utils/unidadesOficiais';

export type DespesaLoteItem = FinanceiroDespesa & {
  idsAgrupados?: number[];
  quantidadeIguais?: number;
};

type CampoLoteKey =
  | 'tipo'
  | 'custo'
  | 'unidade'
  | 'fonte_financeira'
  | 'forma_pagamento'
  | 'competenciaInput'
  | 'data_transacao'
  | 'vencimento'
  | 'data_pagamento'
  | 'valor';

type ModoDescricao = 'manter' | 'substituir' | 'definir';

interface ModalEdicaoLoteDespesasProps {
  open: boolean;
  onClose: () => void;
  despesas: DespesaLoteItem[];
  catalogos: FinanceiroCatalogos;
  unidadesOptions: string[];
  formasPagamentoOptions: string[];
  onPartialRefresh?: () => void | Promise<void>;
  onSuccess: (info: {
    totalRegistrosAtualizados: number;
    totalLinhas: number;
    resumoCampos: string[];
  }) => void | Promise<void>;
}

const INITIAL_ENABLED: Record<CampoLoteKey, boolean> = {
  tipo: false,
  custo: false,
  unidade: false,
  fonte_financeira: false,
  forma_pagamento: false,
  competenciaInput: false,
  data_transacao: false,
  vencimento: false,
  data_pagamento: false,
  valor: false,
};

const INITIAL_VALUES = {
  tipo: '',
  custo: '',
  unidade: '',
  fonte_financeira: '',
  forma_pagamento: '',
  competenciaInput: '',
  data_transacao: '',
  vencimento: '',
  data_pagamento: '',
  valor: null as number | null,
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const aplicarSubstituicaoDescricao = (original: string, buscar: string, substituir: string) => {
  if (!buscar) return original;
  const regex = new RegExp(escapeRegExp(buscar), 'gi');
  return original.replace(regex, substituir);
};

const resumirValoresAtuais = (
  despesas: DespesaLoteItem[],
  getter: (item: DespesaLoteItem) => string | null | undefined,
) => {
  const contagem = new Map<string, number>();
  for (const item of despesas) {
    const val = String(getter(item) || '').trim() || 'Não informado';
    contagem.set(val, (contagem.get(val) || 0) + 1);
  }
  const entries = Array.from(contagem.entries()).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return '—';
  if (entries.length === 1) return `${entries[0][0]} (${entries[0][1]})`;
  const top = entries
    .slice(0, 2)
    .map(([label, qty]) => `${label} (${qty})`)
    .join(', ');
  return entries.length > 2 ? `${top} +${entries.length - 2}` : top;
};

export default function ModalEdicaoLoteDespesas({
  open,
  onClose,
  despesas,
  catalogos,
  unidadesOptions,
  formasPagamentoOptions,
  onPartialRefresh,
  onSuccess,
}: ModalEdicaoLoteDespesasProps) {
  const [enabledFields, setEnabledFields] = useState<Record<CampoLoteKey, boolean>>(INITIAL_ENABLED);
  const [values, setValues] = useState(INITIAL_VALUES);
  const [modoDescricao, setModoDescricao] = useState<ModoDescricao>('manter');
  const [descBuscar, setDescBuscar] = useState('');
  const [descSubstituir, setDescSubstituir] = useState('');
  const [descNova, setDescNova] = useState('');
  const [mostrarLista, setMostrarLista] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progresso, setProgresso] = useState<{ atual: number; total: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [teveAtualizacaoParcial, setTeveAtualizacaoParcial] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEnabledFields(INITIAL_ENABLED);
    setValues(INITIAL_VALUES);
    setModoDescricao('manter');
    setDescBuscar('');
    setDescSubstituir('');
    setDescNova('');
    setMostrarLista(false);
    setSaving(false);
    setProgresso(null);
    setErro(null);
    setTeveAtualizacaoParcial(false);
  }, [open]);

  const handleFechar = () => {
    if (saving) return;
    if (teveAtualizacaoParcial) {
      void onPartialRefresh?.();
    }
    onClose();
  };

  const tipoOptions = useMemo(
    () => sortValues([...(catalogos?.tipo || []), ...despesas.map((d) => d.tipo)]),
    [catalogos?.tipo, despesas],
  );

  const custoOptions = useMemo(
    () => sortValues([...(catalogos?.custo || []), ...despesas.map((d) => d.custo)]),
    [catalogos?.custo, despesas],
  );

  const fonteOptions = useMemo(
    () => sortValues([...(catalogos?.fonte_financeira || []), ...despesas.map((d) => d.fonte_financeira)]),
    [catalogos?.fonte_financeira, despesas],
  );

  const formaOptions = useMemo(
    () => sortValues([...formasPagamentoOptions, ...despesas.map((d) => d.forma_pagamento)]),
    [formasPagamentoOptions, despesas],
  );

  const selectFields = useMemo(
    () => [
      { key: 'tipo' as const, label: 'Tipo', options: tipoOptions },
      { key: 'custo' as const, label: 'Categoria (Custo)', options: custoOptions },
      { key: 'unidade' as const, label: 'Unidade', options: unidadesOptions },
      { key: 'fonte_financeira' as const, label: 'Fonte Financeira', options: fonteOptions },
      { key: 'forma_pagamento' as const, label: 'Forma de Pagamento', options: formaOptions },
    ],
    [tipoOptions, custoOptions, unidadesOptions, fonteOptions, formaOptions],
  );

  const dateFields = useMemo(
    () => [
      { key: 'competenciaInput' as const, label: 'Competência', inputType: 'month' as const },
      { key: 'data_transacao' as const, label: 'Data da transação', inputType: 'date' as const },
      { key: 'vencimento' as const, label: 'Vencimento', inputType: 'date' as const },
      { key: 'data_pagamento' as const, label: 'Data de pagamento', inputType: 'date' as const },
    ],
    [],
  );

  const valorTotal = useMemo(
    () => despesas.reduce((sum, item) => sum + Number(item.valor || 0), 0),
    [despesas],
  );

  const registrosExpandidos = useMemo(() => {
    const lista: Array<{ id: number; item: DespesaLoteItem }> = [];
    const vistos = new Set<number>();
    for (const item of despesas) {
      const ids = item.idsAgrupados && item.idsAgrupados.length > 0 ? item.idsAgrupados : [item.id];
      for (const id of ids) {
        if (id != null && !vistos.has(id)) {
          vistos.add(id);
          lista.push({ id, item });
        }
      }
    }
    return lista;
  }, [despesas]);

  const previewSubstituicao = useMemo(() => {
    if (modoDescricao !== 'substituir' || !descBuscar.trim()) {
      return { correspondencias: 0, exemploAntes: '', exemploDepois: '' };
    }
    const buscar = descBuscar.trim();
    const regexTeste = new RegExp(escapeRegExp(buscar), 'i');
    let correspondencias = 0;
    let exemploAntes = '';
    let exemploDepois = '';
    for (const item of despesas) {
      const desc = String(item.descricao || '');
      if (regexTeste.test(desc)) {
        correspondencias++;
        if (!exemploAntes) {
          exemploAntes = desc;
          exemploDepois = aplicarSubstituicaoDescricao(desc, buscar, descSubstituir);
        }
      }
    }
    return { correspondencias, exemploAntes, exemploDepois };
  }, [modoDescricao, descBuscar, descSubstituir, despesas]);

  const resumoCamposAlterados = useMemo(() => {
    const resumo: string[] = [];
    if (enabledFields.tipo && values.tipo) resumo.push(`Tipo → ${values.tipo}`);
    if (enabledFields.custo && values.custo) resumo.push(`Custo → ${values.custo}`);
    if (enabledFields.unidade && values.unidade) resumo.push(`Unidade → ${values.unidade}`);
    if (enabledFields.fonte_financeira && values.fonte_financeira) {
      resumo.push(`Fonte Financeira → ${values.fonte_financeira}`);
    }
    if (enabledFields.forma_pagamento && values.forma_pagamento) {
      resumo.push(`Forma de Pagamento → ${values.forma_pagamento}`);
    }
    if (enabledFields.competenciaInput && values.competenciaInput) {
      resumo.push(`Competência → ${values.competenciaInput}`);
    }
    if (enabledFields.data_transacao && values.data_transacao) {
      resumo.push(`Data da transação → ${values.data_transacao}`);
    }
    if (enabledFields.vencimento && values.vencimento) {
      resumo.push(`Vencimento → ${values.vencimento}`);
    }
    if (enabledFields.data_pagamento && values.data_pagamento) {
      resumo.push(`Data de pagamento → ${values.data_pagamento}`);
    }
    if (enabledFields.valor && values.valor != null && Number.isFinite(values.valor)) {
      resumo.push(`Valor → ${formatMoney(values.valor)}`);
    }
    if (modoDescricao === 'substituir' && descBuscar.trim()) {
      resumo.push(`Descrição: substituir "${descBuscar.trim()}" por "${descSubstituir}"`);
    } else if (modoDescricao === 'definir' && descNova.trim()) {
      resumo.push(`Descrição → "${descNova.trim()}"`);
    }
    return resumo;
  }, [enabledFields, values, modoDescricao, descBuscar, descSubstituir, descNova]);

  if (!open) return null;

  const toggleField = (key: CampoLoteKey, checked: boolean) => {
    setEnabledFields((prev) => ({ ...prev, [key]: checked }));
    if (!checked) {
      setValues((prev) => ({ ...prev, [key]: key === 'valor' ? null : '' }));
    }
  };

  const setTextFieldValue = (key: Exclude<CampoLoteKey, 'valor'>, val: string) => {
    setValues((prev) => ({ ...prev, [key]: val }));
    setEnabledFields((prev) => ({ ...prev, [key]: Boolean(val) }));
  };

  const setValorFieldValue = (raw: string) => {
    const parsed = parseCurrencyInput(raw);
    setValues((prev) => ({ ...prev, valor: parsed }));
    setEnabledFields((prev) => ({ ...prev, valor: parsed != null }));
  };

  const validarFormulario = (): string | null => {
    const activeStandardKeys = (Object.keys(enabledFields) as CampoLoteKey[]).filter((k) => enabledFields[k]);

    for (const key of activeStandardKeys) {
      if (key === 'valor') {
        if (values.valor == null || !Number.isFinite(values.valor)) {
          return 'Informe um valor numérico válido ou desmarque o campo Valor.';
        }
      } else if (!String(values[key] || '').trim()) {
        return 'Preencha ou desmarque os campos selecionados para alteração.';
      }
    }

    if (modoDescricao === 'substituir' && !descBuscar.trim()) {
      return 'Informe o trecho de texto a localizar na descrição.';
    }
    if (modoDescricao === 'definir' && !descNova.trim()) {
      return 'Informe a nova descrição para aplicar em todas as despesas.';
    }

    if (resumoCamposAlterados.length === 0) {
      return 'Selecione ou preencha ao menos um campo financeiro para atualizar.';
    }

    if (
      activeStandardKeys.length === 0 &&
      modoDescricao === 'substituir' &&
      previewSubstituicao.correspondencias === 0
    ) {
      return 'Nenhuma das despesas selecionadas contém o texto informado na descrição.';
    }

    return null;
  };

  const handleAplicar = async () => {
    const erroValidacao = validarFormulario();
    if (erroValidacao) {
      setErro(erroValidacao);
      return;
    }

    setErro(null);
    setSaving(true);

    const itensParaSalvar = registrosExpandidos.filter(({ item }) => {
      const hasOtherChanges = (Object.keys(enabledFields) as CampoLoteKey[]).some((k) => enabledFields[k]);
      if (hasOtherChanges) return true;
      if (modoDescricao === 'definir') return true;
      if (modoDescricao === 'substituir') {
        const descAtual = String(item.descricao || '');
        return aplicarSubstituicaoDescricao(descAtual, descBuscar.trim(), descSubstituir) !== descAtual;
      }
      return false;
    });

    setProgresso({ atual: 0, total: itensParaSalvar.length });

    let atualizados = 0;
    const falhas: Array<{ id: number; erro: string }> = [];

    try {
      for (let i = 0; i < itensParaSalvar.length; i++) {
        const { id, item } = itensParaSalvar[i];
        const payload: FinanceiroDespesaPayload = {};

        if (enabledFields.tipo && values.tipo) payload.tipo = values.tipo;
        if (enabledFields.custo && values.custo) payload.custo = values.custo;
        if (enabledFields.fonte_financeira && values.fonte_financeira) {
          payload.fonte_financeira = values.fonte_financeira;
        }
        if (enabledFields.forma_pagamento && values.forma_pagamento) {
          payload.forma_pagamento = values.forma_pagamento;
        }
        if (enabledFields.competenciaInput && values.competenciaInput) {
          payload.competencia = toCompetenciaApi(values.competenciaInput);
        }
        if (enabledFields.data_transacao && values.data_transacao) {
          payload.data_transacao = values.data_transacao;
        }
        if (enabledFields.vencimento && values.vencimento) {
          payload.vencimento = values.vencimento;
        }
        if (enabledFields.data_pagamento && values.data_pagamento) {
          payload.data_pagamento = values.data_pagamento;
        }
        if (enabledFields.valor && values.valor != null && Number.isFinite(values.valor)) {
          payload.valor = Number(values.valor);
        }

        if (modoDescricao === 'definir' && descNova.trim()) {
          payload.descricao = descNova.trim();
        } else if (modoDescricao === 'substituir' && descBuscar.trim()) {
          const descAtual = String(item.descricao || '');
          const descAlterada = aplicarSubstituicaoDescricao(descAtual, descBuscar.trim(), descSubstituir);
          if (descAlterada !== descAtual) {
            payload.descricao = descAlterada;
          }
        }

        if (enabledFields.unidade && values.unidade) {
          payload.unidade = normalizarNomeUnidade(values.unidade, payload.descricao || item.descricao);
        }

        try {
          await financeiroAtualizarDespesa(id, payload);
          atualizados++;
        } catch (err) {
          falhas.push({ id, erro: String(err) });
        }

        setProgresso({ atual: i + 1, total: itensParaSalvar.length });
      }

      if (falhas.length > 0) {
        if (atualizados > 0) {
          setTeveAtualizacaoParcial(true);
        }
        setErro(
          `${atualizados} registro(s) atualizado(s), mas ${falhas.length} falharam. Último erro: ${falhas[falhas.length - 1].erro}`,
        );
        return;
      }

      await onSuccess({
        totalRegistrosAtualizados: atualizados,
        totalLinhas: despesas.length,
        resumoCampos: resumoCamposAlterados,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-edicao-lote-titulo"
    >
      <div className="w-full max-w-4xl rounded-2xl bg-white p-6 shadow-xl space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2952F3]">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h3 id="modal-edicao-lote-titulo" className="text-lg font-semibold text-[#101828]">
                Editar despesas em lote
              </h3>
              <p className="text-sm text-[#667085]">
                <strong>{despesas.length}</strong> despesa(s) exibida(s)
                {registrosExpandidos.length > despesas.length
                  ? ` (${registrosExpandidos.length} lançamentos incluindo duplicatas unificadas)`
                  : ''}{' '}
                • Total <strong>{formatMoney(valorTotal)}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleFechar}
            disabled={saving}
            className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-60 transition cursor-pointer"
          >
            Fechar
          </button>
        </div>

        {/* Resumo dos valores atuais no lote */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Valores atuais no lote selecionado
            </span>
            <button
              type="button"
              onClick={() => setMostrarLista((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2952F3] hover:text-[#1F46DE] cursor-pointer"
            >
              {mostrarLista ? (
                <>
                  Ocultar despesas incluídas <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Ver despesas incluídas ({despesas.length}) <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs text-slate-700">
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
              <strong>Tipo:</strong> {resumirValoresAtuais(despesas, (d) => d.tipo)}
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
              <strong>Custo:</strong> {resumirValoresAtuais(despesas, (d) => d.custo)}
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
              <strong>Unidade:</strong> {resumirValoresAtuais(despesas, (d) => d.unidade)}
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
              <strong>Fonte:</strong> {resumirValoresAtuais(despesas, (d) => d.fonte_financeira)}
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
              <strong>Pagamento:</strong> {resumirValoresAtuais(despesas, (d) => d.forma_pagamento)}
            </span>
          </div>

          {mostrarLista && (
            <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
              {despesas.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-slate-700"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-slate-500 mr-2">{item.data_transacao || '—'}</span>
                    <span className="font-medium text-slate-900">{item.descricao || '—'}</span>
                    <span className="ml-2 text-slate-500">
                      ({item.tipo || 'Sem tipo'} • {item.custo || 'Sem custo'} • {item.unidade || 'Sem unidade'})
                    </span>
                  </div>
                  <span className="font-semibold text-slate-800 shrink-0">{formatMoney(item.valor)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <p className="text-xs text-[#475467]">
          Altere apenas os campos desejados abaixo. Os campos mantidos como{' '}
          <strong>&quot;Manter atual&quot;</strong> preservarão os dados individuais de cada lançamento.
        </p>

        {/* Campos de seleção (Tipo, Custo, Unidade, Fonte, Forma de Pagamento) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {selectFields.map(({ key, label, options }) => {
            const ativo = enabledFields[key];
            return (
              <div
                key={key}
                className={`rounded-xl border p-3 space-y-1.5 transition ${
                  ativo ? 'border-[#2952F3] bg-blue-50/40' : 'border-zinc-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`lote-field-${key}`} className="text-xs font-semibold text-zinc-700">
                    {label}
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ativo}
                      disabled={saving}
                      onChange={(e) => toggleField(key, e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-zinc-300 text-[#2952F3]"
                    />
                    {ativo ? <span className="text-[#2952F3] font-semibold">Alterar</span> : 'Manter'}
                  </label>
                </div>
                <select
                  id={`lote-field-${key}`}
                  aria-label={label}
                  value={values[key]}
                  disabled={saving}
                  onChange={(e) => setTextFieldValue(key, e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3]"
                >
                  <option value="">Manter valor atual</option>
                  {options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}

          {/* Campos de data / competência */}
          {dateFields.map(({ key, label, inputType }) => {
            const ativo = enabledFields[key];
            return (
              <div
                key={key}
                className={`rounded-xl border p-3 space-y-1.5 transition ${
                  ativo ? 'border-[#2952F3] bg-blue-50/40' : 'border-zinc-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`lote-field-${key}`} className="text-xs font-semibold text-zinc-700">
                    {label}
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ativo}
                      disabled={saving}
                      onChange={(e) => toggleField(key, e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-zinc-300 text-[#2952F3]"
                    />
                    {ativo ? <span className="text-[#2952F3] font-semibold">Alterar</span> : 'Manter'}
                  </label>
                </div>
                <input
                  id={`lote-field-${key}`}
                  aria-label={label}
                  type={inputType}
                  value={values[key]}
                  disabled={saving}
                  onChange={(e) => setTextFieldValue(key, e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3]"
                />
              </div>
            );
          })}

          {/* Valor (opcional, desativado por padrão) */}
          <div
            className={`rounded-xl border p-3 space-y-1.5 transition ${
              enabledFields.valor ? 'border-[#2952F3] bg-blue-50/40' : 'border-zinc-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="lote-field-valor" className="text-xs font-semibold text-zinc-700">
                Valor (todas iguais)
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabledFields.valor}
                  disabled={saving}
                  onChange={(e) => toggleField('valor', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-300 text-[#2952F3]"
                />
                {enabledFields.valor ? <span className="text-[#2952F3] font-semibold">Alterar</span> : 'Manter'}
              </label>
            </div>
            <input
              id="lote-field-valor"
              aria-label="Valor (todas iguais)"
              inputMode="numeric"
              value={formatCurrencyInput(values.valor)}
              disabled={saving}
              onChange={(e) => setValorFieldValue(e.target.value)}
              placeholder="Manter valores individuais"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3]"
            />
          </div>
        </div>

        {/* Edição prática de Descrição em lote */}
        <div
          className={`rounded-xl border p-4 space-y-3 transition ${
            modoDescricao !== 'manter' ? 'border-[#2952F3] bg-blue-50/30' : 'border-zinc-200 bg-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-700">Descrição</span>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              {(
                [
                  { id: 'manter', label: 'Manter atual' },
                  { id: 'substituir', label: 'Substituir trecho' },
                  { id: 'definir', label: 'Definir igual para todas' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  disabled={saving}
                  onClick={() => setModoDescricao(tab.id)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                    modoDescricao === tab.id
                      ? 'bg-white text-[#2952F3] shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {modoDescricao === 'substituir' && (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="lote-desc-buscar" className="text-xs text-zinc-600">
                    Texto a localizar
                  </label>
                  <input
                    id="lote-desc-buscar"
                    value={descBuscar}
                    disabled={saving}
                    onChange={(e) => setDescBuscar(e.target.value)}
                    placeholder="Ex: CDH Reagentes"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="lote-desc-substituir" className="text-xs text-zinc-600">
                    Substituir por
                  </label>
                  <input
                    id="lote-desc-substituir"
                    value={descSubstituir}
                    disabled={saving}
                    onChange={(e) => setDescSubstituir(e.target.value)}
                    placeholder="Ex: CDH Fornecedor"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
              {descBuscar.trim() && (
                <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs text-slate-700">
                  {previewSubstituicao.correspondencias > 0 ? (
                    <span>
                      <strong>{previewSubstituicao.correspondencias}</strong> de {despesas.length} despesa(s) contêm o
                      trecho. Prévia: <span className="line-through text-slate-400">{previewSubstituicao.exemploAntes}</span>{' '}
                      → <strong className="text-[#2952F3]">{previewSubstituicao.exemploDepois}</strong>
                    </span>
                  ) : (
                    <span className="text-amber-700">
                      Nenhuma despesa selecionada contém &quot;{descBuscar.trim()}&quot;.
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {modoDescricao === 'definir' && (
            <div className="space-y-1">
              <label htmlFor="lote-desc-nova" className="text-xs text-zinc-600">
                Nova descrição para todas as despesas do lote
              </label>
              <input
                id="lote-desc-nova"
                value={descNova}
                disabled={saving}
                onChange={(e) => setDescNova(e.target.value)}
                placeholder="Digite a nova descrição"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          )}
        </div>

        {/* Prévia das alterações ou erro */}
        {resumoCamposAlterados.length > 0 && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
            <strong>Alterações que serão aplicadas:</strong> {resumoCamposAlterados.join(' • ')}
          </div>
        )}

        {erro && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{erro}</div>
        )}

        {saving && progresso && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-600">
              <span>Atualizando despesas...</span>
              <span>
                {progresso.atual} de {progresso.total}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-[#2952F3] transition-all duration-150"
                style={{
                  width: `${progresso.total > 0 ? Math.round((progresso.atual / progresso.total) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EAECF0]">
          <button
            type="button"
            onClick={handleFechar}
            disabled={saving}
            className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-60 transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleAplicar}
            disabled={saving || resumoCamposAlterados.length === 0}
            className="inline-flex items-center justify-center rounded-lg bg-[#2952F3] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1F46DE] disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Aplicar em {despesas.length} despesa(s)
          </button>
        </div>
      </div>
    </div>
  );
}
