import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, CheckCircle2, Loader2, RefreshCw, Upload, Wallet } from 'lucide-react';
import FinanceiroTabsNav from '../../components/FinanceiroTabsNav';
import {
  FinanceiroCatalogos,
  FinanceiroDespesaPayload,
  FinanceiroRegraImportacao,
  FinanceiroRegraImportacaoPayload,
  financeiroCriarDespesa,
  financeiroCriarRegraImportacao,
  financeiroIngestArquivo,
  financeiroIngestTexto,
  financeiroListarCatalogos,
  financeiroListarRegrasImportacao,
} from '../../utils/financeiroApi';
import { formatarErro } from '../../utils/formatarErro';
import { listarUnidades } from '../../utils/unidadesApi';
import { sincronizarTodasContasPagasComDespesas } from '../../services/contasPagarSupabaseService';

const initialForm: FinanceiroDespesaPayload = {
  data_transacao: '',
  custo: '',
  fonte_financeira: '',
  unidade: '',
  tipo: '',
  descricao: '',
  valor: null,
  competencia: '',
  vencimento: '',
  data_pagamento: '',
  forma_pagamento: '',
};

const getSuggestedValue = (value: unknown) => {
  if (value && typeof value === 'object' && 'valor' in (value as Record<string, unknown>)) {
    return (value as Record<string, unknown>).valor;
  }
  return value;
};

const normalizeText = (value: unknown) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const sortValues = (values: string[]) =>
  Array.from(new Set(values.map((item) => String(item || '').trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );

const toCompetenciaInput = (value: unknown) => {
  const text = String(value || '').trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.slice(0, 7);
  if (/^\d{4}-\d{2}$/.test(text)) return text;
  return '';
};

const toCompetenciaApi = (value: unknown) => {
  const text = toCompetenciaInput(value);
  if (!text) return '';
  return `${text}-01`;
};

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const parseCurrencyInput = (value: string) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return null;
  const parsed = Number(digits) / 100;
  return Number.isFinite(parsed) ? parsed : null;
};

const formatCurrencyInput = (value: unknown) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return '';
  return currencyFormatter.format(parsed);
};

export default function FinanceiroEntrada() {
  const [catalogos, setCatalogos] = useState<FinanceiroCatalogos>({
    custo: [],
    fonte_financeira: [],
    unidade: [],
    tipo: [],
    forma_pagamento: [],
  });
  const [unidadesOptions, setUnidadesOptions] = useState<string[]>([]);
  const [regrasImportacao, setRegrasImportacao] = useState<FinanceiroRegraImportacao[]>([]);
  const [form, setForm] = useState<FinanceiroDespesaPayload>(initialForm);
  const [textoLivre, setTextoLivre] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [regraAplicada, setRegraAplicada] = useState<string | null>(null);
  const [regraPendenteCriacao, setRegraPendenteCriacao] = useState<FinanceiroRegraImportacaoPayload | null>(null);
  const [criandoRegra, setCriandoRegra] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [sincronizandoComprovantes, setSincronizandoComprovantes] = useState(false);

  const handleSincronizarComprovantes = async () => {
    try {
      setSincronizandoComprovantes(true);
      setError(null);
      const res = await sincronizarTodasContasPagasComDespesas();
      setSuccess(`Sincronização concluída! ${res.sincronizadas} comprovante(s) de Contas a Pagar integrados em Despesas.`);
    } catch (err: any) {
      setError(err?.message || 'Falha ao sincronizar comprovantes de contas a pagar.');
    } finally {
      setSincronizandoComprovantes(false);
    }
  };

  useEffect(() => {
    if (!success) return;
    const timeoutId = window.setTimeout(() => setSuccess(null), 2500);
    return () => window.clearTimeout(timeoutId);
  }, [success]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [catalogosData, regrasData, unidadesData] = await Promise.all([
          financeiroListarCatalogos(),
          financeiroListarRegrasImportacao(),
          listarUnidades(),
        ]);
        setCatalogos(catalogosData);
        setUnidadesOptions(
          sortValues((Array.isArray(unidadesData) ? unidadesData : []).map((unidade) => String(unidade?.nome || ''))),
        );
        setRegrasImportacao(Array.isArray(regrasData) ? regrasData : []);
      } catch (e) {
        setError(formatarErro(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const competenciaSugerida = useMemo(() => {
    if (!form.data_transacao) return '';
    return String(form.data_transacao).slice(0, 7);
  }, [form.data_transacao]);

  const encontrarRegraAplicavel = (raw: Record<string, unknown>, sourceText?: string) => {
    const base = normalizeText(
      [
        sourceText,
        raw.descricao,
        raw.tipo,
        raw.custo,
        raw.unidade,
        raw.fonte_financeira,
        raw.forma_pagamento,
      ]
        .filter(Boolean)
        .join(' '),
    );
    if (!base) return null;
    return (
      regrasImportacao.find((regra) => {
        const palavra = normalizeText(regra.palavra_chave);
        return palavra && base.includes(palavra);
      }) || null
    );
  };

  const regraPayloadFromSuggestion = (raw: Record<string, unknown>, sourceText?: string): FinanceiroRegraImportacaoPayload | null => {
    const descricaoNormalizada = String(getSuggestedValue(raw.descricao) || '').trim();
    const nomeArquivo = sourceText ? String(sourceText).replace(/\.[^.]+$/, '').trim() : '';
    const palavraChave = descricaoNormalizada || nomeArquivo;
    if (!palavraChave) return null;
    const regraExistente = encontrarRegraAplicavel({ descricao: palavraChave, custo: getSuggestedValue(raw.custo), unidade: getSuggestedValue(raw.unidade), tipo: getSuggestedValue(raw.tipo), fonte_financeira: getSuggestedValue(raw.fonte_financeira), forma_pagamento: getSuggestedValue(raw.forma_pagamento) }, sourceText);
    if (regraExistente) return null;
    return {
      palavra_chave: palavraChave,
      custo: String(getSuggestedValue(raw.custo) || '').trim() || null,
      fonte_financeira: String(getSuggestedValue(raw.fonte_financeira) || '').trim() || null,
      unidade: String(getSuggestedValue(raw.unidade) || '').trim() || null,
      tipo: String(getSuggestedValue(raw.tipo) || '').trim() || null,
      forma_pagamento: String(getSuggestedValue(raw.forma_pagamento) || '').trim() || null,
    };
  };

  const applySuggestions = (raw: Record<string, unknown>, sourceText?: string) => {
    const next: FinanceiroDespesaPayload = { ...form };
    const mapKeys: Array<keyof FinanceiroDespesaPayload> = [
      'unidade',
      'tipo',
      'descricao',
      'valor',
      'competencia',
      'custo',
      'fonte_financeira',
      'forma_pagamento',
      'data_transacao',
      'vencimento',
      'data_pagamento',
    ];
    for (const key of mapKeys) {
      const suggested = getSuggestedValue(raw[key]);
      if (suggested === undefined || suggested === null || String(suggested).trim() === '') continue;
      if (key === 'valor') {
        next[key] = Number(suggested);
        continue;
      }
      if (key === 'competencia') {
        next[key] = toCompetenciaInput(suggested);
        continue;
      }
      next[key] = String(suggested);
    }
    const regra = encontrarRegraAplicavel(raw, sourceText);
    if (regra) {
      if (regra.custo) next.custo = regra.custo;
      if (regra.fonte_financeira) next.fonte_financeira = regra.fonte_financeira;
      if (regra.unidade) next.unidade = regra.unidade;
      if (regra.tipo) next.tipo = regra.tipo;
      if (regra.forma_pagamento) next.forma_pagamento = regra.forma_pagamento;
      setRegraAplicada(`Regra aplicada automaticamente: ${regra.palavra_chave}`);
      setRegraPendenteCriacao(null);
    } else {
      setRegraAplicada(null);
      setRegraPendenteCriacao(regraPayloadFromSuggestion(raw, sourceText));
    }
    setForm(next);
  };

  const onAnalyzeText = async () => {
    if (!textoLivre.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await financeiroIngestTexto(textoLivre.trim());
      applySuggestions(data as Record<string, unknown>, textoLivre.trim());
    } catch (e) {
      setError(formatarErro(e));
    } finally {
      setLoading(false);
    }
  };

  const onUploadFile = async (file: File | null) => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const data = await financeiroIngestArquivo(file);
      const fileNameDescription = file.name.replace(/\.[^.]+$/, '').trim();
      applySuggestions(
        {
          ...(data as Record<string, unknown>),
          descricao: fileNameDescription || (data as Record<string, unknown>).descricao,
        },
        file.name,
      );
    } catch (e) {
      setError(formatarErro(e));
    } finally {
      setLoading(false);
    }
  };

  const onDropFile = async (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    await onUploadFile(event.dataTransfer.files?.[0] || null);
  };

  const onSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: FinanceiroDespesaPayload = {
        ...form,
        competencia: toCompetenciaApi(form.competencia || competenciaSugerida) || null,
      };

      if (regraPendenteCriacao?.palavra_chave.trim()) {
        setCriandoRegra(true);
        try {
          const regraPayload: FinanceiroRegraImportacaoPayload = {
            palavra_chave: regraPendenteCriacao.palavra_chave.trim(),
            custo: payload.custo || regraPendenteCriacao.custo || null,
            fonte_financeira: payload.fonte_financeira || regraPendenteCriacao.fonte_financeira || null,
            unidade: payload.unidade || regraPendenteCriacao.unidade || null,
            tipo: payload.tipo || regraPendenteCriacao.tipo || null,
            forma_pagamento: payload.forma_pagamento || regraPendenteCriacao.forma_pagamento || null,
          };
          const createdRule = await financeiroCriarRegraImportacao(regraPayload);
          setRegrasImportacao((current) =>
            [...current, createdRule].sort((a, b) =>
              a.palavra_chave.localeCompare(b.palavra_chave, 'pt-BR'),
            ),
          );
          setSuccess(`Regra "${createdRule.palavra_chave}" criada automaticamente e despesa lançada.`);
        } catch (ruleError) {
          setError(formatarErro(ruleError));
          return;
        } finally {
          setCriandoRegra(false);
        }
      }

      await financeiroCriarDespesa(payload);
      setForm(initialForm);
      setTextoLivre('');
      setRegraAplicada(null);
      setRegraPendenteCriacao(null);
      if (!success) setSuccess('Despesa lançada com sucesso.');
    } catch (e) {
      setError(formatarErro(e));
    } finally {
      setSaving(false);
    }
  };

  const setField = (key: keyof FinanceiroDespesaPayload, value: string) => {
    setForm((prev) => ({
      ...prev,
      [key]: key === 'valor' ? parseCurrencyInput(value) : value,
    }));
  };

  const renderSelect = (label: string, key: keyof FinanceiroDespesaPayload, options: string[]) => (
    <div className="space-y-1">
      <label className="text-xs font-medium text-zinc-600">{label}</label>
      <select
        value={String(form[key] || '')}
        onChange={(e) => setField(key, e.target.value)}
        className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
      >
        <option value="">Selecione...</option>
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
            <h1 className="text-gray-900 text-xl font-semibold">Financeiro</h1>
            <p className="text-sm text-gray-500 mt-1">Lançamento de despesas integrado ao Controle de Despesas</p>
          </div>
        </div>
      </div>

      <FinanceiroTabsNav value="despesas" />

      {/* BANNER DE INTEGRAÇÃO COM CONTAS A PAGAR */}
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/90 to-teal-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-emerald-950">
              Integração com Contas a Pagar & Arquivos Digitais
            </h4>
            <p className="text-[11px] text-emerald-800 mt-0.5">
              Cada comprovante anexado em Contas a Pagar (Arquivos Digitais Pagos) é lançado automaticamente aqui no módulo de despesas.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/app/financeiro/contas-a-pagar"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-bold transition shadow-2xs"
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Contas a Pagar</span>
          </Link>
          <button
            type="button"
            onClick={handleSincronizarComprovantes}
            disabled={sincronizandoComprovantes}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-60 cursor-pointer"
            title="Sincronizar comprovantes de contas a pagar já liquidadas"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoComprovantes ? 'animate-spin' : ''}`} />
            <span>{sincronizandoComprovantes ? 'Sincronizando...' : 'Sincronizar Comprovantes'}</span>
          </button>
        </div>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div> : null}
      {success ? <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{success}</div> : null}
      {regraAplicada ? <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">{regraAplicada}</div> : null}
      {regraPendenteCriacao ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 space-y-2">
          <div className="font-semibold">Nova regra de importação detectada</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            <div><span className="text-amber-700 font-medium">Palavra-chave:</span> {regraPendenteCriacao.palavra_chave}</div>
            <div><span className="text-amber-700 font-medium">Categoria (Custo):</span> {String(form.custo || regraPendenteCriacao.custo || '—')}</div>
            <div><span className="text-amber-700 font-medium">Fonte Financeira:</span> {String(form.fonte_financeira || regraPendenteCriacao.fonte_financeira || '—')}</div>
            <div><span className="text-amber-700 font-medium">Unidade:</span> {String(form.unidade || regraPendenteCriacao.unidade || '—')}</div>
            <div><span className="text-amber-700 font-medium">Tipo:</span> {String(form.tipo || regraPendenteCriacao.tipo || '—')}</div>
            <div><span className="text-amber-700 font-medium">Forma de Pagamento:</span> {String(form.forma_pagamento || regraPendenteCriacao.forma_pagamento || '—')}</div>
          </div>
          <div className="text-amber-800">Ao salvar esta despesa, a regra acima será criada automaticamente e aplicada nas próximas importações.</div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">
        <div className="rounded-xl border border-[#E5E8F0] bg-white p-6 space-y-4">
          <div className="text-sm font-semibold text-gray-900">Entrada manual</div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Data da transação</label>
              <input type="date" value={String(form.data_transacao || '')} onChange={(e) => setField('data_transacao', e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Competência</label>
              <input
                type="month"
                value={toCompetenciaInput(form.competencia || competenciaSugerida || '')}
                onChange={(e) => setField('competencia', e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Valor</label>
              <input
                inputMode="numeric"
                value={formatCurrencyInput(form.valor)}
                onChange={(e) => setField('valor', e.target.value)}
                placeholder="0,00"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            {renderSelect('Unidade', 'unidade', unidadesOptions)}
            {renderSelect('Tipo', 'tipo', catalogos.tipo)}
            {renderSelect('Custo', 'custo', catalogos.custo)}
            {renderSelect('Fonte financeira', 'fonte_financeira', catalogos.fonte_financeira)}
            {renderSelect('Forma de pagamento', 'forma_pagamento', catalogos.forma_pagamento)}
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Vencimento</label>
              <input type="date" value={String(form.vencimento || '')} onChange={(e) => setField('vencimento', e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Data de pagamento</label>
              <input type="date" value={String(form.data_pagamento || '')} onChange={(e) => setField('data_pagamento', e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
            </div>
            <div className="space-y-1 md:col-span-2 lg:col-span-2">
              <label className="text-xs font-medium text-zinc-600">Descrição</label>
              <input value={String(form.descricao || '')} onChange={(e) => setField('descricao', e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onSave}
              disabled={saving || criandoRegra}
              className="flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-all"
            >
              {saving || criandoRegra ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {regraPendenteCriacao ? 'Criar regra e salvar despesa' : 'Salvar despesa'}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5E8F0] bg-white p-6 space-y-4">
          <div className="text-sm font-semibold text-gray-900">Extração automática</div>
          <textarea
            value={textoLivre}
            onChange={(e) => setTextoLivre(e.target.value)}
            placeholder="Cole aqui o texto do comprovante, nota ou extrato..."
            className="min-h-[160px] w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={onAnalyzeText}
            disabled={loading || !textoLivre.trim()}
            className="w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 transition-all"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin inline-block mr-2" /> : null}
            Analisar texto
          </button>

          <label
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragActive(true);
            }}
            onDragEnter={(event) => {
              event.preventDefault();
              setIsDragActive(true);
            }}
            onDragLeave={(event) => {
              event.preventDefault();
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setIsDragActive(false);
            }}
            onDrop={onDropFile}
            className={`flex items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-4 text-sm font-medium cursor-pointer transition-all ${
              isDragActive
                ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                : 'border-zinc-300 text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <Upload className="h-4 w-4" />
            {isDragActive ? 'Solte o arquivo aqui' : 'Enviar PDF ou imagem'}
            <input
              type="file"
              accept="application/pdf,image/*"
              className="hidden"
              onChange={(e) => onUploadFile(e.target.files?.[0] || null)}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
