import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Loader2,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import {
  FinanceiroCatalogos,
  FinanceiroDespesa,
  FinanceiroDespesaPayload,
  FinanceiroRegraImportacao,
  financeiroAtualizarDespesa,
  financeiroCriarRegraImportacao,
  financeiroListarRegrasImportacao,
  financeiroObterRegrasImportacaoLocal,
} from '../utils/financeiroApi';
import {
  formatCurrencyInput,
  formatMoney,
  parseCurrencyInput,
  sortValues,
  toCompetenciaApi,
} from '../utils/financeiroFormatters';
import {
  encontrarRegraAplicavel,
  extrairPalavraChaveDeNomeArquivo,
} from '../utils/financeiroImportRulesDefaults';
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
type AbaModalLote = 'campos' | 'regras';
type StatusRevisaoRegra = 'aplicada' | 'pulada';

interface ModalEdicaoLoteDespesasProps {
  open: boolean;
  onClose: () => void;
  despesas: DespesaLoteItem[];
  catalogos: FinanceiroCatalogos;
  unidadesOptions: string[];
  formasPagamentoOptions: string[];
  regrasImportacao?: FinanceiroRegraImportacao[];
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
  regrasImportacao,
  onPartialRefresh,
  onSuccess,
}: ModalEdicaoLoteDespesasProps) {
  const [abaModal, setAbaModal] = useState<AbaModalLote>('campos');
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

  // Estados da aba "Reaplicar regras de importação (uma a uma)"
  const [regras, setRegras] = useState<FinanceiroRegraImportacao[]>(() => regrasImportacao || []);
  const [carregandoRegras, setCarregandoRegras] = useState(false);
  const [indiceRegraAtual, setIndiceRegraAtual] = useState(0);
  const [sobrescreverComRegra, setSobrescreverComRegra] = useState(true);
  const [regraManualPorDespesa, setRegraManualPorDespesa] = useState<Record<number, string>>({});
  const [statusRevisaoPorDespesa, setStatusRevisaoPorDespesa] = useState<Record<number, StatusRevisaoRegra>>({});
  const [aplicandoRegraIndividual, setAplicandoRegraIndividual] = useState(false);
  const [feedbackRegra, setFeedbackRegra] = useState<string | null>(null);
  const [novaRegraForm, setNovaRegraForm] = useState({
    itemId: 0,
    palavra_chave: '',
    custo: '',
    tipo: '',
    unidade: '',
    fonte_financeira: '',
    forma_pagamento: '',
    salvarRegraFixa: true,
  });

  useEffect(() => {
    if (!open) return;
    setAbaModal('campos');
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
    setIndiceRegraAtual(0);
    setSobrescreverComRegra(true);
    setRegraManualPorDespesa({});
    setStatusRevisaoPorDespesa({});
    setAplicandoRegraIndividual(false);
    setFeedbackRegra(null);

    if (Array.isArray(regrasImportacao)) {
      setRegras(regrasImportacao);
      return;
    }

    const fallbackLocal =
      typeof financeiroObterRegrasImportacaoLocal === 'function' ? financeiroObterRegrasImportacaoLocal() : [];
    if (Array.isArray(fallbackLocal) && fallbackLocal.length > 0) {
      setRegras(fallbackLocal);
    }

    if (typeof financeiroListarRegrasImportacao === 'function') {
      let ativo = true;
      setCarregandoRegras(true);
      Promise.resolve(financeiroListarRegrasImportacao())
        .then((lista) => {
          if (ativo && Array.isArray(lista)) {
            setRegras(lista);
          }
        })
        .catch(() => {
          // mantém fallback local em caso de falha de rede
        })
        .finally(() => {
          if (ativo) setCarregandoRegras(false);
        });
      return () => {
        ativo = false;
      };
    }
  }, [open, regrasImportacao]);

  const handleFechar = () => {
    if (saving || aplicandoRegraIndividual) return;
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

  const resolverRegraItem = (item: DespesaLoteItem): FinanceiroRegraImportacao | null => {
    const manualId = regraManualPorDespesa[item.id];
    if (manualId === '__NONE__') return null;
    if (manualId) {
      const encontrada = regras.find((r) => r.id === manualId);
      if (encontrada) return encontrada;
    }
    return encontrarRegraAplicavel(
      item as unknown as Record<string, unknown>,
      String(item.descricao || ''),
      regras,
    );
  };

  const montarPayloadDeRegra = (
    item: DespesaLoteItem,
    regra: FinanceiroRegraImportacao,
  ): FinanceiroDespesaPayload => {
    const payload: FinanceiroDespesaPayload = {};
    const podeAlterar = (atual: string | null | undefined) =>
      sobrescreverComRegra || !String(atual || '').trim();

    if (regra.custo && podeAlterar(item.custo) && String(regra.custo).trim() !== String(item.custo || '').trim()) {
      payload.custo = regra.custo;
    }
    if (regra.tipo && podeAlterar(item.tipo) && String(regra.tipo).trim() !== String(item.tipo || '').trim()) {
      payload.tipo = regra.tipo;
    }
    if (
      regra.fonte_financeira &&
      podeAlterar(item.fonte_financeira) &&
      String(regra.fonte_financeira).trim() !== String(item.fonte_financeira || '').trim()
    ) {
      payload.fonte_financeira = regra.fonte_financeira;
    }
    if (
      regra.forma_pagamento &&
      podeAlterar(item.forma_pagamento) &&
      String(regra.forma_pagamento).trim() !== String(item.forma_pagamento || '').trim()
    ) {
      payload.forma_pagamento = regra.forma_pagamento;
    }
    if (regra.unidade && podeAlterar(item.unidade)) {
      const unidNorm = normalizarNomeUnidade(regra.unidade, item.descricao);
      if (unidNorm && unidNorm !== normalizarNomeUnidade(item.unidade, item.descricao)) {
        payload.unidade = unidNorm;
      } else if (!String(item.unidade || '').trim() && unidNorm) {
        payload.unidade = unidNorm;
      }
    }
    return payload;
  };

  const analiseRegrasPorDespesa = useMemo(() => {
    return despesas.map((item) => {
      const regra = resolverRegraItem(item);
      const payload = regra ? montarPayloadDeRegra(item, regra) : {};
      const temAlteracao = Object.keys(payload).length > 0;
      return { item, regra, payload, temAlteracao };
    });
  }, [despesas, regras, regraManualPorDespesa, sobrescreverComRegra]);

  const indiceSeguro = Math.min(indiceRegraAtual, Math.max(0, analiseRegrasPorDespesa.length - 1));
  const itemRegraAtual = analiseRegrasPorDespesa[indiceSeguro] || null;
  const totalComRegraAlteravel = analiseRegrasPorDespesa.filter((a) => a.temAlteracao).length;
  const totalAplicadas = Object.values(statusRevisaoPorDespesa).filter((s) => s === 'aplicada').length;

  useEffect(() => {
    if (!open || !itemRegraAtual) return;
    const item = itemRegraAtual.item;
    setNovaRegraForm((prev) => {
      if (prev.itemId === item.id) return prev;
      const keywordSugerida =
        (typeof extrairPalavraChaveDeNomeArquivo === 'function'
          ? extrairPalavraChaveDeNomeArquivo(String(item.descricao || ''))
          : '') || String(item.descricao || '').trim();
      return {
        itemId: item.id,
        palavra_chave: keywordSugerida,
        custo: String(item.custo || '').trim(),
        tipo: String(item.tipo || '').trim(),
        unidade: '',
        fonte_financeira: '',
        forma_pagamento: '',
        salvarRegraFixa: true,
      };
    });
  }, [open, itemRegraAtual?.item.id]);

  if (!open) return null;

  const avancarParaProxima = (fromIndex: number) => {
    if (fromIndex + 1 < analiseRegrasPorDespesa.length) {
      setIndiceRegraAtual(fromIndex + 1);
    }
  };

  const montarPayloadClassificacaoAvulsa = (item: DespesaLoteItem): FinanceiroDespesaPayload => {
    const payload: FinanceiroDespesaPayload = {};
    if (novaRegraForm.custo && novaRegraForm.custo !== String(item.custo || '').trim()) {
      payload.custo = novaRegraForm.custo;
    }
    if (novaRegraForm.tipo && novaRegraForm.tipo !== String(item.tipo || '').trim()) {
      payload.tipo = novaRegraForm.tipo;
    }
    if (novaRegraForm.unidade) {
      const unidNorm = normalizarNomeUnidade(novaRegraForm.unidade, item.descricao);
      if (unidNorm !== normalizarNomeUnidade(item.unidade || '', item.descricao) || !String(item.unidade || '').trim()) {
        payload.unidade = unidNorm;
      }
    }
    if (
      novaRegraForm.fonte_financeira &&
      novaRegraForm.fonte_financeira !== String(item.fonte_financeira || '').trim()
    ) {
      payload.fonte_financeira = novaRegraForm.fonte_financeira;
    }
    if (
      novaRegraForm.forma_pagamento &&
      novaRegraForm.forma_pagamento !== String(item.forma_pagamento || '').trim()
    ) {
      payload.forma_pagamento = novaRegraForm.forma_pagamento;
    }
    return payload;
  };

  const handleAplicarRegraIndividual = async (avancar = true) => {
    if (!itemRegraAtual) return;
    const { item, regra } = itemRegraAtual;

    // Caso 1: Existe regra selecionada/encontrada -> aplica campos da regra
    if (regra) {
      const { payload } = itemRegraAtual;
      if (Object.keys(payload).length === 0) {
        setFeedbackRegra('Esta despesa já está idêntica aos campos da regra selecionada.');
        setStatusRevisaoPorDespesa((prev) => ({ ...prev, [item.id]: 'pulada' }));
        if (avancar) avancarParaProxima(indiceSeguro);
        return;
      }

      setErro(null);
      setFeedbackRegra(null);
      setAplicandoRegraIndividual(true);

      const ids = item.idsAgrupados && item.idsAgrupados.length > 0 ? item.idsAgrupados : [item.id];
      try {
        for (const id of ids) {
          await financeiroAtualizarDespesa(id, payload);
        }
        setTeveAtualizacaoParcial(true);
        setStatusRevisaoPorDespesa((prev) => ({ ...prev, [item.id]: 'aplicada' }));
        setFeedbackRegra(
          `Regra "${regra.palavra_chave}" aplicada em "${item.descricao || `#${item.id}`}".`,
        );
        if (avancar) avancarParaProxima(indiceSeguro);
      } catch (err) {
        setErro(`Falha ao aplicar regra em "${item.descricao || item.id}": ${String(err)}`);
      } finally {
        setAplicandoRegraIndividual(false);
      }
      return;
    }

    // Caso 2: Nenhuma regra correspondente -> classifica avulso e opcionalmente cria a regra de importação
    const payloadAvulso = montarPayloadClassificacaoAvulsa(item);
    const temCampoParaRegra = Boolean(
      novaRegraForm.custo ||
        novaRegraForm.tipo ||
        novaRegraForm.unidade ||
        novaRegraForm.fonte_financeira ||
        novaRegraForm.forma_pagamento,
    );

    if (Object.keys(payloadAvulso).length === 0 && !(novaRegraForm.salvarRegraFixa && temCampoParaRegra)) {
      setErro('Preencha ao menos um campo (como Custo ou Tipo) para classificar ou criar a regra.');
      return;
    }

    if (novaRegraForm.salvarRegraFixa && !novaRegraForm.palavra_chave.trim()) {
      setErro('Informe a palavra-chave para salvar a nova regra de importação.');
      return;
    }

    setErro(null);
    setFeedbackRegra(null);
    setAplicandoRegraIndividual(true);

    try {
      let msgRegra = '';
      if (novaRegraForm.salvarRegraFixa && typeof financeiroCriarRegraImportacao === 'function') {
        const criada = await financeiroCriarRegraImportacao({
          palavra_chave: novaRegraForm.palavra_chave.trim(),
          custo: novaRegraForm.custo || null,
          tipo: novaRegraForm.tipo || null,
          unidade: novaRegraForm.unidade || null,
          fonte_financeira: novaRegraForm.fonte_financeira || null,
          forma_pagamento: novaRegraForm.forma_pagamento || null,
        });
        if (criada && criada.id) {
          setRegras((prev) => [...prev, criada]);
          setRegraManualPorDespesa((prev) => ({ ...prev, [item.id]: criada.id }));
        }
        msgRegra = ` e regra "${novaRegraForm.palavra_chave.trim()}" cadastrada`;
      }

      if (Object.keys(payloadAvulso).length > 0) {
        const ids = item.idsAgrupados && item.idsAgrupados.length > 0 ? item.idsAgrupados : [item.id];
        for (const id of ids) {
          await financeiroAtualizarDespesa(id, payloadAvulso);
        }
        setTeveAtualizacaoParcial(true);
      }

      setStatusRevisaoPorDespesa((prev) => ({ ...prev, [item.id]: 'aplicada' }));
      setFeedbackRegra(
        `Despesa "${item.descricao || `#${item.id}`}" atualizada${msgRegra}.`,
      );
      if (avancar) avancarParaProxima(indiceSeguro);
    } catch (err) {
      setErro(`Falha ao classificar/criar regra para "${item.descricao || item.id}": ${String(err)}`);
    } finally {
      setAplicandoRegraIndividual(false);
    }
  };

  const handlePularIndividual = () => {
    if (!itemRegraAtual) return;
    setFeedbackRegra(null);
    setErro(null);
    setStatusRevisaoPorDespesa((prev) => ({ ...prev, [itemRegraAtual.item.id]: 'pulada' }));
    avancarParaProxima(indiceSeguro);
  };

  const handleAplicarRegrasEmTodas = async () => {
    const alvos = analiseRegrasPorDespesa.filter(
      (a) => a.temAlteracao && statusRevisaoPorDespesa[a.item.id] !== 'aplicada',
    );
    if (alvos.length === 0) {
      setErro('Nenhuma despesa selecionada possui alterações pendentes pelas regras de importação.');
      return;
    }

    setErro(null);
    setFeedbackRegra(null);
    setSaving(true);

    const registrosParaSalvar: Array<{ id: number; linhaId: number; payload: FinanceiroDespesaPayload }> = [];
    for (const alvo of alvos) {
      const ids =
        alvo.item.idsAgrupados && alvo.item.idsAgrupados.length > 0 ? alvo.item.idsAgrupados : [alvo.item.id];
      for (const id of ids) {
        registrosParaSalvar.push({ id, linhaId: alvo.item.id, payload: alvo.payload });
      }
    }

    setProgresso({ atual: 0, total: registrosParaSalvar.length });
    let atualizados = 0;
    const linhasAplicadas = new Set<number>();
    const falhas: Array<{ id: number; erro: string }> = [];

    try {
      for (let i = 0; i < registrosParaSalvar.length; i++) {
        const reg = registrosParaSalvar[i];
        try {
          await financeiroAtualizarDespesa(reg.id, reg.payload);
          atualizados++;
          linhasAplicadas.add(reg.linhaId);
        } catch (err) {
          falhas.push({ id: reg.id, erro: String(err) });
        }
        setProgresso({ atual: i + 1, total: registrosParaSalvar.length });
      }

      if (linhasAplicadas.size > 0) {
        setStatusRevisaoPorDespesa((prev) => {
          const next = { ...prev };
          for (const lid of linhasAplicadas) next[lid] = 'aplicada';
          return next;
        });
      }

      if (falhas.length > 0) {
        if (atualizados > 0) setTeveAtualizacaoParcial(true);
        setErro(
          `${atualizados} registro(s) atualizado(s), mas ${falhas.length} falharam. Último erro: ${falhas[falhas.length - 1].erro}`,
        );
        return;
      }

      await onSuccess({
        totalRegistrosAtualizados: atualizados,
        totalLinhas: linhasAplicadas.size,
        resumoCampos: [`Regras de importação reaplicadas em ${linhasAplicadas.size} despesa(s)`],
      });
    } finally {
      setSaving(false);
    }
  };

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
            disabled={saving || aplicandoRegraIndividual}
            className="rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-60 transition cursor-pointer"
          >
            Fechar
          </button>
        </div>

        {/* Alternador entre Edição em Massa vs Reaplicar Regras uma a uma */}
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 border border-slate-200">
          <button
            type="button"
            disabled={saving || aplicandoRegraIndividual}
            onClick={() => {
              setErro(null);
              setAbaModal('campos');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              abaModal === 'campos'
                ? 'bg-white text-[#2952F3] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Edição em massa (mesmos campos)
          </button>
          <button
            type="button"
            disabled={saving || aplicandoRegraIndividual}
            onClick={() => {
              setErro(null);
              setAbaModal('regras');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              abaModal === 'regras'
                ? 'bg-white text-[#2952F3] shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Repassar regras de importação (uma a uma)
            <span className="ml-1 rounded-full bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-bold text-[#2952F3]">
              {regras.length}
            </span>
          </button>
        </div>

        {abaModal === 'campos' ? (
        <>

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
        </>
        ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-800">
                Repassar regras de importação nas despesas selecionadas ({despesas.length})
              </p>
              <p className="text-[11px] text-slate-500">
                {carregandoRegras
                  ? 'Carregando regras cadastradas...'
                  : `${regras.length} regra(s) disponível(is) • ${totalComRegraAlteravel} despesa(s) com alteração sugerida • ${totalAplicadas} aplicada(s) nesta sessão`}
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-white p-0.5 border border-slate-200">
              <button
                type="button"
                disabled={saving || aplicandoRegraIndividual}
                onClick={() => setSobrescreverComRegra(true)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                  sobrescreverComRegra ? 'bg-[#2952F3] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sobrescrever com a regra
              </button>
              <button
                type="button"
                disabled={saving || aplicandoRegraIndividual}
                onClick={() => setSobrescreverComRegra(false)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                  !sobrescreverComRegra ? 'bg-[#2952F3] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Só campos vazios
              </button>
            </div>
          </div>

          {itemRegraAtual ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              {/* Barra de navegação 1 a 1 */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#F0F4FF] border border-[#D0DEFF] px-2.5 py-0.5 text-xs font-bold text-[#2952F3]">
                    Despesa {indiceSeguro + 1} de {analiseRegrasPorDespesa.length}
                  </span>
                  {statusRevisaoPorDespesa[itemRegraAtual.item.id] === 'aplicada' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Regra aplicada
                    </span>
                  ) : statusRevisaoPorDespesa[itemRegraAtual.item.id] === 'pulada' ? (
                    <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      Pulada
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={indiceSeguro === 0 || saving || aplicandoRegraIndividual}
                    onClick={() => {
                      setFeedbackRegra(null);
                      setIndiceRegraAtual((idx) => Math.max(0, idx - 1));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Anterior
                  </button>
                  <button
                    type="button"
                    disabled={indiceSeguro >= analiseRegrasPorDespesa.length - 1 || saving || aplicandoRegraIndividual}
                    onClick={() => {
                      setFeedbackRegra(null);
                      setIndiceRegraAtual((idx) => Math.min(analiseRegrasPorDespesa.length - 1, idx + 1));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    Próxima <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Dados da despesa atual */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Despesa atual</p>
                  <p className="text-sm font-bold text-slate-900 break-words">
                    {itemRegraAtual.item.descricao || '—'}
                  </p>
                  <p className="text-xs text-slate-600">
                    Data: <strong>{itemRegraAtual.item.data_transacao || '—'}</strong> • Valor:{' '}
                    <strong>{formatMoney(itemRegraAtual.item.valor)}</strong>
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] text-slate-700">
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5">
                      Custo: <strong>{itemRegraAtual.item.custo || 'Em branco'}</strong>
                    </span>
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5">
                      Tipo: <strong>{itemRegraAtual.item.tipo || 'Em branco'}</strong>
                    </span>
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5">
                      Unidade: <strong>{itemRegraAtual.item.unidade || 'Em branco'}</strong>
                    </span>
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5">
                      Fonte: <strong>{itemRegraAtual.item.fonte_financeira || 'Em branco'}</strong>
                    </span>
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5">
                      Pagamento: <strong>{itemRegraAtual.item.forma_pagamento || 'Em branco'}</strong>
                    </span>
                  </div>
                </div>

                {/* Seletor da regra + prévia Antes -> Depois */}
                <div className="rounded-xl border border-blue-200 bg-blue-50/30 p-3 space-y-2">
                  <div className="space-y-1">
                    <label htmlFor="lote-regra-selecionada" className="text-[11px] font-bold uppercase tracking-wide text-[#2952F3]">
                      Regra de importação para esta despesa
                    </label>
                    <select
                      id="lote-regra-selecionada"
                      aria-label="Regra de importação para esta despesa"
                      value={regraManualPorDespesa[itemRegraAtual.item.id] ?? (itemRegraAtual.regra?.id || '__NONE__')}
                      disabled={saving || aplicandoRegraIndividual}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRegraManualPorDespesa((prev) => ({
                          ...prev,
                          [itemRegraAtual.item.id]: val,
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                    >
                      <option value="__NONE__">Nenhuma regra selecionada</option>
                      {regras.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.palavra_chave}
                          {r.custo || r.tipo ? ` (${[r.custo, r.tipo].filter(Boolean).join(' • ')})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!itemRegraAtual.regra ? (
                    <div className="space-y-2.5 rounded-lg bg-white border border-amber-200 p-3 text-xs">
                      <p className="text-amber-800 font-medium">
                        Nenhuma regra automática correspondeu. Preencha abaixo para classificar agora e/ou cadastrar uma nova regra:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label htmlFor="nova-regra-custo" className="text-[11px] font-semibold text-slate-600">
                            Custo
                          </label>
                          <select
                            id="nova-regra-custo"
                            aria-label="Novo Custo"
                            value={novaRegraForm.custo}
                            disabled={saving || aplicandoRegraIndividual}
                            onChange={(e) => setNovaRegraForm((f) => ({ ...f, custo: e.target.value }))}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            <option value="">Manter atual</option>
                            {custoOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="nova-regra-tipo" className="text-[11px] font-semibold text-slate-600">
                            Tipo
                          </label>
                          <select
                            id="nova-regra-tipo"
                            aria-label="Novo Tipo"
                            value={novaRegraForm.tipo}
                            disabled={saving || aplicandoRegraIndividual}
                            onChange={(e) => setNovaRegraForm((f) => ({ ...f, tipo: e.target.value }))}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            <option value="">Manter atual</option>
                            {tipoOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="nova-regra-unidade" className="text-[11px] font-semibold text-slate-600">
                            Unidade
                          </label>
                          <select
                            id="nova-regra-unidade"
                            aria-label="Nova Unidade"
                            value={novaRegraForm.unidade}
                            disabled={saving || aplicandoRegraIndividual}
                            onChange={(e) => setNovaRegraForm((f) => ({ ...f, unidade: e.target.value }))}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            <option value="">Manter atual</option>
                            {unidadesOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="nova-regra-fonte" className="text-[11px] font-semibold text-slate-600">
                            Fonte Financeira
                          </label>
                          <select
                            id="nova-regra-fonte"
                            aria-label="Nova Fonte Financeira"
                            value={novaRegraForm.fonte_financeira}
                            disabled={saving || aplicandoRegraIndividual}
                            onChange={(e) =>
                              setNovaRegraForm((f) => ({ ...f, fonte_financeira: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                          >
                            <option value="">Manter atual</option>
                            {fonteOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-1 border-t border-slate-100">
                        <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={novaRegraForm.salvarRegraFixa}
                            disabled={saving || aplicandoRegraIndividual}
                            onChange={(e) =>
                              setNovaRegraForm((f) => ({ ...f, salvarRegraFixa: e.target.checked }))
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-[#2952F3]"
                          />
                          Salvar também como nova regra de importação (para futuras e próximas despesas)
                        </label>
                        {novaRegraForm.salvarRegraFixa && (
                          <input
                            aria-label="Palavra-chave da nova regra"
                            value={novaRegraForm.palavra_chave}
                            disabled={saving || aplicandoRegraIndividual}
                            onChange={(e) =>
                              setNovaRegraForm((f) => ({ ...f, palavra_chave: e.target.value }))
                            }
                            placeholder="Palavra-chave (ex: CUSTAS DO PROCESSO)"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        )}
                      </div>
                    </div>
                  ) : !itemRegraAtual.temAlteracao ? (
                    <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-2">
                      Regra <strong>&ldquo;{itemRegraAtual.regra.palavra_chave}&rdquo;</strong> identificada — todos os campos já estão preenchidos conforme a regra.
                    </p>
                  ) : (
                    <div className="space-y-1 rounded-lg bg-white border border-blue-200 p-2.5 text-xs">
                      <p className="font-semibold text-[#2952F3]">
                        Alterações pela regra &ldquo;{itemRegraAtual.regra.palavra_chave}&rdquo;:
                      </p>
                      {itemRegraAtual.payload.custo !== undefined ? (
                        <p>
                          Custo: <span className="text-slate-400">{itemRegraAtual.item.custo || 'Em branco'}</span> →{' '}
                          <strong className="text-slate-900">{itemRegraAtual.payload.custo}</strong>
                        </p>
                      ) : null}
                      {itemRegraAtual.payload.tipo !== undefined ? (
                        <p>
                          Tipo: <span className="text-slate-400">{itemRegraAtual.item.tipo || 'Em branco'}</span> →{' '}
                          <strong className="text-slate-900">{itemRegraAtual.payload.tipo}</strong>
                        </p>
                      ) : null}
                      {itemRegraAtual.payload.unidade !== undefined ? (
                        <p>
                          Unidade: <span className="text-slate-400">{itemRegraAtual.item.unidade || 'Em branco'}</span> →{' '}
                          <strong className="text-slate-900">{itemRegraAtual.payload.unidade}</strong>
                        </p>
                      ) : null}
                      {itemRegraAtual.payload.fonte_financeira !== undefined ? (
                        <p>
                          Fonte: <span className="text-slate-400">{itemRegraAtual.item.fonte_financeira || 'Em branco'}</span> →{' '}
                          <strong className="text-slate-900">{itemRegraAtual.payload.fonte_financeira}</strong>
                        </p>
                      ) : null}
                      {itemRegraAtual.payload.forma_pagamento !== undefined ? (
                        <p>
                          Pagamento: <span className="text-slate-400">{itemRegraAtual.item.forma_pagamento || 'Em branco'}</span> →{' '}
                          <strong className="text-slate-900">{itemRegraAtual.payload.forma_pagamento}</strong>
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>

              {/* Botões de ação 1 a 1 */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving || aplicandoRegraIndividual}
                  onClick={handlePularIndividual}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Pular despesa
                </button>
                <button
                  type="button"
                  disabled={
                    saving ||
                    aplicandoRegraIndividual ||
                    (itemRegraAtual.regra
                      ? !itemRegraAtual.temAlteracao
                      : Object.keys(montarPayloadClassificacaoAvulsa(itemRegraAtual.item)).length === 0 &&
                        !(
                          novaRegraForm.salvarRegraFixa &&
                          Boolean(
                            novaRegraForm.custo ||
                              novaRegraForm.tipo ||
                              novaRegraForm.unidade ||
                              novaRegraForm.fonte_financeira ||
                              novaRegraForm.forma_pagamento,
                          )
                        ))
                  }
                  onClick={() => handleAplicarRegraIndividual(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2952F3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F46DE] disabled:opacity-50 cursor-pointer"
                >
                  {aplicandoRegraIndividual ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {!itemRegraAtual.regra
                    ? novaRegraForm.salvarRegraFixa
                      ? indiceSeguro < analiseRegrasPorDespesa.length - 1
                        ? 'Criar regra, aplicar e ir para próxima'
                        : 'Criar regra e aplicar nesta despesa'
                      : indiceSeguro < analiseRegrasPorDespesa.length - 1
                        ? 'Salvar classificação e ir para próxima'
                        : 'Salvar classificação nesta despesa'
                    : indiceSeguro < analiseRegrasPorDespesa.length - 1
                      ? 'Aplicar regra e ir para próxima'
                      : 'Aplicar regra nesta despesa'}
                </button>
              </div>
            </div>
          ) : null}

          {feedbackRegra && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {feedbackRegra}
            </div>
          )}

          {erro && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{erro}</div>
          )}

          {saving && progresso && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                <span>Reaplicando regras nas despesas...</span>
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAECF0]">
            <button
              type="button"
              onClick={handleFechar}
              disabled={saving || aplicandoRegraIndividual}
              className="rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-60 transition cursor-pointer"
            >
              {teveAtualizacaoParcial ? 'Concluir e atualizar lista' : 'Fechar'}
            </button>
            <button
              type="button"
              onClick={handleAplicarRegrasEmTodas}
              disabled={saving || aplicandoRegraIndividual || totalComRegraAlteravel === 0}
              className="inline-flex items-center justify-center rounded-lg border border-[#2952F3] bg-[#F0F4FF] px-4 py-2 text-sm font-semibold text-[#1F46DE] hover:bg-[#E4ECFF] disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              Aplicar automaticamente em todas com regra ({totalComRegraAlteravel})
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
