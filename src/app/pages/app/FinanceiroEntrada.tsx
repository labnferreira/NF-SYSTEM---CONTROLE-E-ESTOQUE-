import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Maximize2,
  RefreshCw,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import FinanceiroTabsNav from '../../components/FinanceiroTabsNav';
import ModalImportarPlanilhaDespesas from '../../components/ModalImportarPlanilhaDespesas';
import SelectDigitavel from '../../components/SelectDigitavel';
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
import { isUnidadeAtiva, listarUnidades } from '../../utils/unidadesApi';
import { normalizarNomeUnidade, deduplicarUnidades, detectarUnidadeDeTexto } from '../../utils/unidadesOficiais';
import {
  carregarContasPagarDoSupabase,
  obterContasPagasPendentesConferencia,
  salvarContaPagarNoSupabase,
  gerarPayloadDespesaDeConta,
  obterDoCofrePermanenteBd,
  sincronizarTodasContasPagasComDespesas,
} from '../../services/contasPagarSupabaseService';
import {
  listarContasPagar,
  obterArquivoRealDoCacheMemoria,
} from '../../utils/contasPagarOneDriveApi';
import { obterArquivoIndexedDb } from '../../utils/contasPagarIndexedDb';
import { ContaPagarItem } from '../../types/contasPagar';
import {
  extrairPalavraChaveDeNomeArquivo,
  encontrarRegraAplicavel,
} from '../../utils/financeiroImportRulesDefaults';

export interface FileQueueItem {
  id: string;
  file: File;
  status: 'pending' | 'processing' | 'ready' | 'saved' | 'error' | 'skipped';
  formState?: FinanceiroDespesaPayload;
  regraAplicada?: string | null;
  regraPendenteCriacao?: FinanceiroRegraImportacaoPayload | null;
  error?: string;
  savedPayload?: FinanceiroDespesaPayload;
}

export interface ConferenciaDespesaItem {
  descricao: string;
  valor: number | null;
  data_transacao?: string | null;
  competencia?: string | null;
  unidade?: string | null;
  custo?: string | null;
  tipo?: string | null;
  forma_pagamento?: string | null;
}

export interface DespesaParaSalvar {
  payload: FinanceiroDespesaPayload;
  regraPendenteCriacao?: FinanceiroRegraImportacaoPayload | null;
  regraAplicada?: string | null;
  fileQueueId?: string;
  contaPagarId?: string;
}

export interface ModalConfirmacaoDespesa {
  etapa: 'conferir' | 'sucesso';
  titulo: string;
  mensagem: string;
  totalDespesas: number;
  valorTotal: number;
  itensConferencia: ConferenciaDespesaItem[];
  despesasParaSalvar: DespesaParaSalvar[];
  regraAplicada?: string | null;
}

export type ModalSucessoDespesa = ModalConfirmacaoDespesa;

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

const defaultCatalogos: FinanceiroCatalogos = {
  custo: [],
  fonte_financeira: [],
  unidade: [],
  tipo: [],
  forma_pagamento: [],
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

const ehTermoBancarioGenerico = (t: string): boolean => {
  const norm = String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!norm || norm.length < 2) return true;
  return /^(sicredi|bradesco|itau|santander|inter|nubank|caixa|bb|banco|comprovante|recibo|boleto|pix|transferencia|extrato|documento|arquivo|despesa)(\s*_\d+|\s*\d+)?$/i.test(
    norm,
  );
};

const regraPayloadFromSuggestion = (
  raw: Record<string, unknown>,
  sourceText: string | undefined,
  regras: FinanceiroRegraImportacao[],
  unidadesDisponiveis?: string[],
): FinanceiroRegraImportacaoPayload | null => {
  const descricaoSugerida = String(getSuggestedValue(raw.descricao) || '').trim();
  const palavraChaveDescricao = descricaoSugerida ? extrairPalavraChaveDeNomeArquivo(descricaoSugerida) : '';
  const palavraChaveArquivo = sourceText ? extrairPalavraChaveDeNomeArquivo(sourceText) : '';

  // Prioriza a palavra-chave que veio da descrição real do documento (ex: "Internet BrisaNet Matriz" -> "Internet BrisaNet Matriz" ou "Brisanet")
  // e NUNCA aceita nomes genéricos de instituições bancárias como "sicredi"
  const palavraChave = (
    (palavraChaveDescricao && !ehTermoBancarioGenerico(palavraChaveDescricao) ? palavraChaveDescricao : '') ||
    (descricaoSugerida && !ehTermoBancarioGenerico(descricaoSugerida) ? descricaoSugerida : '') ||
    (palavraChaveArquivo && !ehTermoBancarioGenerico(palavraChaveArquivo) ? palavraChaveArquivo : '')
  ).trim();
  if (!palavraChave || palavraChave.length < 2 || ehTermoBancarioGenerico(palavraChave)) return null;

  const regraExistente = encontrarRegraAplicavel(
    {
      descricao: palavraChave,
    },
    sourceText,
    regras,
  );
  if (regraExistente) return null;

  let unidadeSugerida: string | null = null;
  if (raw.unidade) {
    const rawUnidadeStr = String(getSuggestedValue(raw.unidade) || '').trim();
    if (rawUnidadeStr) {
      unidadeSugerida = normalizarNomeUnidade(rawUnidadeStr, undefined, rawUnidadeStr, unidadesDisponiveis);
    }
  }
  if (!unidadeSugerida) {
    const textoVarredura = String(descricaoSugerida || sourceText || '').trim();
    unidadeSugerida = detectarUnidadeDeTexto(textoVarredura, unidadesDisponiveis);
  }

  return {
    palavra_chave: palavraChave,
    custo: String(getSuggestedValue(raw.custo) || '').trim() || null,
    fonte_financeira: String(getSuggestedValue(raw.fonte_financeira) || '').trim() || null,
    unidade: unidadeSugerida,
    tipo: String(getSuggestedValue(raw.tipo) || '').trim() || null,
    forma_pagamento: String(getSuggestedValue(raw.forma_pagamento) || '').trim() || null,
  };
};

const buildFormFromSuggestions = (
  baseForm: FinanceiroDespesaPayload,
  raw: Record<string, unknown>,
  sourceText: string | undefined,
  regras: FinanceiroRegraImportacao[],
  catalogosDisponiveis?: FinanceiroCatalogos,
  unidadesDisponiveis?: string[],
): {
  form: FinanceiroDespesaPayload;
  regraAplicada: string | null;
  regraPendenteCriacao: FinanceiroRegraImportacaoPayload | null;
} => {
  const next: FinanceiroDespesaPayload = { ...baseForm };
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
    if (key === 'unidade') {
      const sugerida = String(suggested).trim();
      next[key] = normalizarNomeUnidade(sugerida, raw.descricao as string, sugerida, unidadesDisponiveis);
      continue;
    }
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

  const regra = encontrarRegraAplicavel(raw, sourceText, regras);
  let regraAplicadaText: string | null = null;
  let pendenteCriacao: FinanceiroRegraImportacaoPayload | null = null;

  if (regra) {
    regraAplicadaText = regra.palavra_chave;
    if (regra.custo) next.custo = regra.custo;
    if (regra.fonte_financeira) next.fonte_financeira = regra.fonte_financeira;
    if (regra.unidade) next.unidade = regra.unidade;
    if (regra.tipo) next.tipo = regra.tipo;
    if (regra.forma_pagamento) next.forma_pagamento = regra.forma_pagamento;
  } else {
    pendenteCriacao = regraPayloadFromSuggestion(raw, sourceText, regras, unidadesDisponiveis);
  }

  // Se a unidade não veio definida, realiza varredura automática no nome/descrição da despesa (sem acentos)
  if (!next.unidade) {
    const textoVarredura = String(next.descricao || raw.descricao || sourceText || '').trim();
    if (textoVarredura) {
      const unidadeDetectada = detectarUnidadeDeTexto(textoVarredura, unidadesDisponiveis);
      if (unidadeDetectada) {
        next.unidade = unidadeDetectada;
        if (pendenteCriacao && !pendenteCriacao.unidade) {
          pendenteCriacao.unidade = unidadeDetectada;
        }
      }
    }
  }

  // Validação estrita do Tipo contra o catálogo oficial:
  // Se for "Outros" e não existir "Outros" no catálogo, ou se não estiver no catálogo, não atribui tipo fantasma.
  if (next.tipo) {
    const tipoTrim = next.tipo.trim();
    if (tipoTrim.toLowerCase() === 'outros') {
      const outrosExisteNoCatalogo = catalogosDisponiveis?.tipo?.some(
        (t) => t.trim().toLowerCase() === 'outros'
      );
      if (!outrosExisteNoCatalogo) {
        next.tipo = '';
      }
    } else if (catalogosDisponiveis?.tipo && catalogosDisponiveis.tipo.length > 0) {
      const correspondente = catalogosDisponiveis.tipo.find(
        (t) => t.trim().toLowerCase() === tipoTrim.toLowerCase()
      );
      if (correspondente) {
        next.tipo = correspondente;
      }
    }
  }

  return { form: next, regraAplicada: regraAplicadaText, regraPendenteCriacao: pendenteCriacao };
};

export default function FinanceiroEntrada() {
  const [catalogos, setCatalogos] = useState<FinanceiroCatalogos>(defaultCatalogos);
  const [unidadesOptions, setUnidadesOptions] = useState<string[]>([]);
  const [regrasImportacao, setRegrasImportacao] = useState<FinanceiroRegraImportacao[]>([]);
  const [form, setForm] = useState<FinanceiroDespesaPayload>(initialForm);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [regraAplicada, setRegraAplicada] = useState<string | null>(null);
  const [regraPendenteCriacao, setRegraPendenteCriacao] = useState<FinanceiroRegraImportacaoPayload | null>(null);
  const [criandoRegra, setCriandoRegra] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isDragAddActive, setIsDragAddActive] = useState(false);
  const [sincronizandoComprovantes, setSincronizandoComprovantes] = useState(false);
  const [modalConfirmacao, setModalConfirmacao] = useState<ModalConfirmacaoDespesa | null>(null);
  const [salvandoConfirmacao, setSalvandoConfirmacao] = useState(false);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [modalPreviewExpandido, setModalPreviewExpandido] = useState(false);
  const [planilhaParaImportar, setPlanilhaParaImportar] = useState<File | null>(null);
  const [modalPlanilhaAberto, setModalPlanilhaAberto] = useState(false);

  // Estados para fluxo de conferência de Contas Pagas (pendentes de confirmação pelo usuário)
  const [searchParams, setSearchParams] = useSearchParams();
  const [contasPagasPendentes, setContasPagasPendentes] = useState<ContaPagarItem[]>([]);
  const [contaPendenteAtiva, setContaPendenteAtiva] = useState<ContaPagarItem | null>(null);
  const [carregandoComprovantePendente, setCarregandoComprovantePendente] = useState(false);
  const [carregandoPendentes, setCarregandoPendentes] = useState(false);

  // Fila de arquivos para seleção e processamento sequencial
  const [fileQueue, setFileQueue] = useState<FileQueueItem[]>([]);
  const [currentQueueId, setCurrentQueueId] = useState<string | null>(null);
  const isProcessingQueueRef = useRef(false);
  const fileQueueRef = useRef<FileQueueItem[]>(fileQueue);
  const currentQueueIdRef = useRef<string | null>(currentQueueId);
  const catalogosRef = useRef<FinanceiroCatalogos>(catalogos);
  const unidadesOptionsRef = useRef<string[]>(unidadesOptions);
  const regrasImportacaoRef = useRef<FinanceiroRegraImportacao[]>(regrasImportacao);
  const queueScrollContainerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll da esteira/carrinho para sempre acompanhar o item ativo em edição
  useEffect(() => {
    if (!currentQueueId) return;

    const frameId = requestAnimationFrame(() => {
      const container = queueScrollContainerRef.current;
      if (!container) return;

      const activeEl = container.querySelector<HTMLElement>(`[data-queue-id="${currentQueueId}"]`);
      if (!activeEl) return;

      const containerRect = container.getBoundingClientRect();
      const itemRect = activeEl.getBoundingClientRect();

      // Calcula o ponto exato para centralizar suavemente a pílula ativa no carrinho
      const currentScroll = container.scrollLeft;
      const itemRelativeLeft = itemRect.left - containerRect.left;
      const targetScrollLeft = currentScroll + itemRelativeLeft - (containerRect.width / 2) + (itemRect.width / 2);

      if (typeof container.scrollTo === 'function') {
        container.scrollTo({
          left: Math.max(0, targetScrollLeft),
          behavior: 'smooth',
        });
      } else {
        container.scrollLeft = Math.max(0, targetScrollLeft);
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [currentQueueId, fileQueue.length]);

  useEffect(() => {
    catalogosRef.current = catalogos;
  }, [catalogos]);

  useEffect(() => {
    unidadesOptionsRef.current = unidadesOptions;
  }, [unidadesOptions]);

  useEffect(() => {
    regrasImportacaoRef.current = regrasImportacao;
  }, [regrasImportacao]);

  useEffect(() => {
    fileQueueRef.current = fileQueue;
  }, [fileQueue]);

  useEffect(() => {
    currentQueueIdRef.current = currentQueueId;
  }, [currentQueueId]);

  const selecionarContaPendenteParaConferencia = useCallback(async (conta: ContaPagarItem) => {
    setContaPendenteAtiva(conta);
    setCurrentQueueId(null);
    setRegraPendenteCriacao(null);
    setError(null);

    // Pré-preenche o formulário com os dados da conta a pagar
    const payloadBase = gerarPayloadDespesaDeConta(conta);
    setForm(payloadBase);
    setRegraAplicada(conta.tipoConta ? `Conta a Pagar: ${conta.tipoConta}` : 'Contas a Pagar');

    // Carrega o comprovante para exibição na tela dividida
    setCarregandoComprovantePendente(true);
    try {
      let urlComprovante: string | null = null;

      // 1. IndexedDB permanente
      try {
        const arqDb = await obterArquivoIndexedDb(conta.id, 'comprovante');
        if (arqDb?.blob) {
          urlComprovante = URL.createObjectURL(arqDb.blob);
        }
      } catch {}

      // 2. Cache em memória da sessão
      if (!urlComprovante) {
        const arqMem =
          obterArquivoRealDoCacheMemoria(conta.id, 'comprovante') ||
          obterArquivoRealDoCacheMemoria(conta.arquivoComprovante?.nome || '');
        if (arqMem) {
          urlComprovante = URL.createObjectURL(arqMem);
        }
      }

      // 3. Cofre permanente no BD (Supabase KV)
      if (!urlComprovante) {
        const docCofre = await obterDoCofrePermanenteBd(conta.id, 'comprovante');
        if (docCofre?.conteudoDataUrl) {
          urlComprovante = docCofre.conteudoDataUrl;
        }
      }

      // 4. URL direta (Storage ou link web)
      if (!urlComprovante && conta.arquivoComprovante?.url && conta.arquivoComprovante.url !== '#' && !conta.arquivoComprovante.url.startsWith('#')) {
        urlComprovante = conta.arquivoComprovante.url;
      }

      setFilePreviewUrl(urlComprovante);
    } catch (err) {
      console.warn('Erro ao carregar visualização do comprovante da conta:', err);
    } finally {
      setCarregandoComprovantePendente(false);
    }
  }, []);

  const carregarContasPagasPendentes = useCallback(async (contaIdParaSelecionar?: string | null) => {
    try {
      setCarregandoPendentes(true);
      const rawTodas = await carregarContasPagarDoSupabase();
      const todas = Array.isArray(rawTodas) ? rawTodas : [];
      const pendentes = todas.filter((c) => c && c.status === 'PAGO' && c.arquivoComprovante && !c.despesaId);
      setContasPagasPendentes(pendentes);

      const targetId = contaIdParaSelecionar || searchParams.get('contaId');
      if (targetId) {
        const alvo = pendentes.find((c) => c.id === targetId);
        if (alvo) {
          void selecionarContaPendenteParaConferencia(alvo);
        }
      }
      return pendentes;
    } catch (err) {
      console.warn('Erro ao carregar contas pendentes do Supabase, tentando local:', err);
      const rawLocais = obterContasPagasPendentesConferencia();
      const pendentesLocais = Array.isArray(rawLocais) ? rawLocais : [];
      setContasPagasPendentes(pendentesLocais);
      return pendentesLocais;
    } finally {
      setCarregandoPendentes(false);
    }
  }, [searchParams, selecionarContaPendenteParaConferencia]);

  const cancelarConferenciaContaPendente = useCallback(() => {
    setContaPendenteAtiva(null);
    setFilePreviewUrl(null);
    setForm(initialForm);
    setRegraAplicada(null);
    setRegraPendenteCriacao(null);
    if (searchParams.get('contaId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('contaId');
      setSearchParams(next);
    }
  }, [searchParams, setSearchParams]);

  const handleSincronizarComprovantes = async () => {
    try {
      setSincronizandoComprovantes(true);
      setError(null);
      const res = await sincronizarTodasContasPagasComDespesas();
      setSuccess(`Sincronização concluída! ${res.sincronizadas} comprovante(s) de Contas a Pagar integrados em Despesas.`);
      await carregarContasPagasPendentes();
    } catch (err: any) {
      setError(err?.message || 'Falha ao sincronizar comprovantes de contas a pagar.');
    } finally {
      setSincronizandoComprovantes(false);
    }
  };

  useEffect(() => {
    if (!success) return;
    const timeoutId = window.setTimeout(() => {
      if (typeof window !== 'undefined') {
        setSuccess(null);
      }
    }, 3000);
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
        setCatalogos(catalogosData || defaultCatalogos);

        // A seleção de unidade deve ser as que estão cadastradas em Configuração (/app/configuracoes/unidades)
        const unidadesCadastradas = (Array.isArray(unidadesData) ? unidadesData : [])
          .filter((u) => u && isUnidadeAtiva(u))
          .map((unidade) => String(unidade?.nome || '').trim())
          .filter(Boolean);

        const opcoesUnidades = unidadesCadastradas.length > 0
          ? deduplicarUnidades(unidadesCadastradas, unidadesCadastradas)
          : deduplicarUnidades(catalogosData?.unidade || []);

        setUnidadesOptions(opcoesUnidades);
        setRegrasImportacao(Array.isArray(regrasData) ? regrasData : []);

        // Carrega as contas pagas que estão pendentes de conferência pelo usuário
        void carregarContasPagasPendentes();
      } catch (e) {
        setError(formatarErro(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [carregarContasPagasPendentes]);

  const competenciaSugerida = useMemo(() => {
    if (!form.data_transacao) return '';
    return String(form.data_transacao).slice(0, 7);
  }, [form.data_transacao]);

  // Processamento sequencial em fila ("entra 1 depois o outro")
  useEffect(() => {
    if (isProcessingQueueRef.current) return;

    const nextPending = fileQueue.find((item) => item.status === 'pending');
    if (!nextPending) return;

    isProcessingQueueRef.current = true;

    // Marca o arquivo atual da fila como "processing"
    setFileQueue((prev) =>
      prev.map((item) => (item.id === nextPending.id ? { ...item, status: 'processing' } : item)),
    );

    // Se ainda não houver nenhum arquivo selecionado como ativo, define este
    setCurrentQueueId((curr) => curr || nextPending.id);

    (async () => {
      try {
        const data = await financeiroIngestArquivo(nextPending.file);
        const fileNameDescription = nextPending.file.name.replace(/\.[^.]+$/, '').trim();
        const descricaoExtraida = (data?.descricao && String(data.descricao).trim()) || fileNameDescription;
        const rawData = {
          ...(data as Record<string, unknown>),
          descricao: descricaoExtraida,
        };

        const { form: parsedForm, regraAplicada: rAplicada, regraPendenteCriacao: rPendente } =
          buildFormFromSuggestions(
            initialForm,
            rawData,
            nextPending.file.name,
            regrasImportacaoRef.current,
            catalogosRef.current,
            unidadesOptionsRef.current,
          );
        parsedForm.descricao = descricaoExtraida;
        if (!parsedForm.unidade) {
          const uDetectada = detectarUnidadeDeTexto(descricaoExtraida, unidadesOptionsRef.current);
          if (uDetectada) {
            parsedForm.unidade = uDetectada;
            if (rPendente && !rPendente.unidade) {
              rPendente.unidade = uDetectada;
            }
          }
        }

        setFileQueue((prev) =>
          prev.map((item) =>
            item.id === nextPending.id
              ? {
                  ...item,
                  status: 'ready',
                  auditoriaStatus: 'idle',
                  formState: parsedForm,
                  regraAplicada: rAplicada,
                  regraPendenteCriacao: rPendente,
                }
              : item,
          ),
        );

        // Se o usuário está atualmente posicionado neste arquivo, atualiza o formulário da tela
        setCurrentQueueId((curr) => {
          if (curr === nextPending.id) {
            setForm(parsedForm);
            setRegraAplicada(rAplicada);
            setRegraPendenteCriacao(rPendente);
          }
          return curr;
        });
      } catch (err) {
        const fallbackDesc = nextPending.file.name.replace(/\.[^.]+$/, '').trim();
        const fallbackUnidade = detectarUnidadeDeTexto(fallbackDesc, unidadesOptionsRef.current);
        const fallbackForm: FinanceiroDespesaPayload = {
          ...initialForm,
          descricao: fallbackDesc,
          unidade: fallbackUnidade || initialForm.unidade,
        };
        setFileQueue((prev) =>
          prev.map((item) =>
            item.id === nextPending.id
              ? {
                  ...item,
                  status: 'error',
                  error: formatarErro(err),
                  formState: fallbackForm,
                }
              : item,
          ),
        );
        setCurrentQueueId((curr) => {
          if (curr === nextPending.id) {
            setForm(fallbackForm);
          }
          return curr;
        });
      } finally {
        isProcessingQueueRef.current = false;
      }
    })();
  }, [fileQueue, regrasImportacao]);



  const isSpreadsheetFile = (file: File) => /\.(xlsx|xls|csv)$/i.test(String(file?.name || ''));

  const abrirImportacaoPlanilha = (file: File) => {
    setError(null);
    setPlanilhaParaImportar(file);
    setModalPlanilhaAberto(true);
  };

  const onUploadFiles = (files: File[]) => {
    if (!files || files.length === 0) return;
    setError(null);

    const planilhas = files.filter(isSpreadsheetFile);
    const outrosArquivos = files.filter((f) => !isSpreadsheetFile(f));

    if (planilhas.length > 0) {
      abrirImportacaoPlanilha(planilhas[0]);
      if (outrosArquivos.length === 0) return;
    }

    const prev = fileQueueRef.current;
    // 1. Manter 100% dos arquivos já existentes (inclusive os salvos e em conferência)
    // 2. Prevenir arquivos idênticos duplicados acidentalmente
    const existingSignatures = new Set(
      prev.map((it) => `${it.file.name}_${it.file.size}_${it.file.lastModified}`),
    );

    const filesToAdd = outrosArquivos.filter(
      (file) => !existingSignatures.has(`${file.name}_${file.size}_${file.lastModified}`),
    );

    if (filesToAdd.length === 0) {
      setSuccess('Todos os arquivos selecionados já estão na fila.');
      return;
    }

    const newItems: FileQueueItem[] = filesToAdd.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      status: 'pending',
    }));

    const updated = [...prev, ...newItems];
    fileQueueRef.current = updated;
    setFileQueue(updated);

    // Se ainda não houver arquivo ativo, seleciona o primeiro dos novos
    if (!currentQueueId || !prev.some((it) => it.id === currentQueueId)) {
      setCurrentQueueId(newItems[0].id);
    }

    if (prev.length > 0) {
      setSuccess(
        `${newItems.length} novo(s) comprovante(s) adicionado(s) à fila! (Total: ${updated.length} arquivos)`,
      );
    }
  };

  const onDropFiles = async (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length > 0) {
      onUploadFiles(files);
    }
  };

  const onSelectQueueItem = (itemId: string) => {
    const target = fileQueueRef.current.find((it) => it.id === itemId);
    if (!target) return;
    setCurrentQueueId(target.id);
    const fileNameDescription = target.file.name.replace(/\.[^.]+$/, '').trim();
    if (target.formState) {
      const desc = target.formState.descricao || fileNameDescription;
      let targetUnidade = target.formState.unidade;
      if (!targetUnidade) {
        targetUnidade = detectarUnidadeDeTexto(desc, unidadesOptionsRef.current) || '';
      }
      setForm({ ...target.formState, descricao: desc, unidade: targetUnidade });
      setRegraAplicada(target.regraAplicada || null);
      setRegraPendenteCriacao(target.regraPendenteCriacao || null);
    } else {
      const unidadeAuto = detectarUnidadeDeTexto(fileNameDescription, unidadesOptionsRef.current) || '';
      setForm({ ...initialForm, descricao: fileNameDescription, unidade: unidadeAuto });
      setRegraAplicada(null);
      setRegraPendenteCriacao(null);
    }
  };

  const onSkipCurrentFile = () => {
    if (!currentQueueId) return;
    const prevQueue = fileQueueRef.current;
    const updatedQueue = prevQueue.map((it) =>
      it.id === currentQueueId ? { ...it, status: 'skipped' as const } : it,
    );
    fileQueueRef.current = updatedQueue;
    setFileQueue(updatedQueue);

    const currentIndex = updatedQueue.findIndex((it) => it.id === currentQueueId);
    const nextItem =
      updatedQueue.slice(currentIndex + 1).find((it) => it.status !== 'saved' && it.status !== 'skipped') ||
      updatedQueue.find((it) => it.status !== 'saved' && it.status !== 'skipped');

    if (nextItem) {
      setCurrentQueueId(nextItem.id);
      const nextFileName = nextItem.file.name.replace(/\.[^.]+$/, '').trim();
      if (nextItem.formState) {
        const desc = nextItem.formState.descricao || nextFileName;
        let nextUnidade = nextItem.formState.unidade;
        if (!nextUnidade) {
          nextUnidade = detectarUnidadeDeTexto(desc, unidadesOptionsRef.current) || '';
        }
        setForm({ ...nextItem.formState, descricao: desc, unidade: nextUnidade });
        setRegraAplicada(nextItem.regraAplicada || null);
        setRegraPendenteCriacao(nextItem.regraPendenteCriacao || null);
      } else {
        const unidadeAuto = detectarUnidadeDeTexto(nextFileName, unidadesOptionsRef.current) || '';
        setForm({ ...initialForm, descricao: nextFileName, unidade: unidadeAuto });
        setRegraAplicada(null);
        setRegraPendenteCriacao(null);
      }
    } else {
      const itensProntos = updatedQueue.filter((it) => it.status === 'saved' && (it.savedPayload || it.formState));
      if (itensProntos.length > 0) {
        const despesasParaSalvar: DespesaParaSalvar[] = itensProntos.map((it) => ({
          payload: it.savedPayload || it.formState!,
          regraPendenteCriacao: it.regraPendenteCriacao,
          regraAplicada: it.regraAplicada,
          fileQueueId: it.id,
        }));
        const itensConferencia: ConferenciaDespesaItem[] = despesasParaSalvar.map((it) => ({
          descricao: String(it.payload.descricao || 'Despesa'),
          valor: it.payload.valor ?? null,
          data_transacao: it.payload.data_transacao,
          competencia: it.payload.competencia,
          unidade: it.payload.unidade,
          custo: it.payload.custo,
          tipo: it.payload.tipo,
          forma_pagamento: it.payload.forma_pagamento,
        }));
        const valorTotal = itensConferencia.reduce((acc, it) => acc + (Number(it.valor) || 0), 0);
        setModalConfirmacao({
          etapa: 'conferir',
          titulo: itensProntos.length > 1 ? 'Conferência de Despesas Lançadas' : 'Conferência da Despesa',
          mensagem: `Confira os dados antes de salvar no sistema (${itensProntos.length} despesa(s)).`,
          totalDespesas: itensProntos.length,
          valorTotal,
          itensConferencia,
          despesasParaSalvar,
        });
      } else {
        setCurrentQueueId(null);
        setForm(initialForm);
        setRegraAplicada(null);
        setRegraPendenteCriacao(null);
      }
    }
  };

  const onClearQueue = () => {
    fileQueueRef.current = [];
    setFileQueue([]);
    setCurrentQueueId(null);
    setForm(initialForm);
    setRegraAplicada(null);
    setRegraPendenteCriacao(null);
    setModalConfirmacao(null);
  };

  const aplicarRegraNasDemaisDespesasDaFila = (
    regra: FinanceiroRegraImportacao,
    filaAtual: FileQueueItem[],
    ignorarQueueId?: string,
  ): { filaAtualizada: FileQueueItem[]; itensAfetados: number } => {
    let afetados = 0;
    const filaAtualizada = filaAtual.map((it) => {
      if (it.id === ignorarQueueId) return it;

      const textoDescricao = String(
        it.formState?.descricao ||
        it.savedPayload?.descricao ||
        it.file?.name?.replace(/\.[^.]+$/, '') ||
        ''
      ).trim();

      const match = encontrarRegraAplicavel(
        {
          descricao: textoDescricao,
          ...(it.formState || {}),
        },
        it.file?.name,
        [regra],
      );

      if (match) {
        afetados++;
        const baseForm = it.formState || initialForm;
        const nextForm: FinanceiroDespesaPayload = {
          ...baseForm,
          descricao: baseForm.descricao || textoDescricao,
        };
        if (regra.custo) nextForm.custo = regra.custo;
        if (regra.fonte_financeira) nextForm.fonte_financeira = regra.fonte_financeira;
        if (regra.unidade) nextForm.unidade = regra.unidade;
        if (regra.tipo) nextForm.tipo = regra.tipo;
        if (regra.forma_pagamento) nextForm.forma_pagamento = regra.forma_pagamento;

        const nextSaved = it.savedPayload
          ? {
              ...it.savedPayload,
              descricao: it.savedPayload.descricao || textoDescricao,
              ...(regra.custo ? { custo: regra.custo } : {}),
              ...(regra.fonte_financeira ? { fonte_financeira: regra.fonte_financeira } : {}),
              ...(regra.unidade ? { unidade: regra.unidade } : {}),
              ...(regra.tipo ? { tipo: regra.tipo } : {}),
              ...(regra.forma_pagamento ? { forma_pagamento: regra.forma_pagamento } : {}),
            }
          : undefined;

        return {
          ...it,
          formState: nextForm,
          ...(nextSaved ? { savedPayload: nextSaved } : {}),
          regraAplicada: regra.palavra_chave,
          regraPendenteCriacao: null, // Regra já criada e aplicada, não deve pedir novamente!
        };
      }

      return it;
    });

    return { filaAtualizada, itensAfetados: afetados };
  };

  const onCriarEAplicarRegraNoLote = async () => {
    if (!regraPendenteCriacao?.palavra_chave?.trim()) return;
    setCriandoRegra(true);
    setError(null);
    try {
      const regraPayload: FinanceiroRegraImportacaoPayload = {
        palavra_chave: regraPendenteCriacao.palavra_chave.trim(),
        custo: form.custo || regraPendenteCriacao.custo || null,
        fonte_financeira: form.fonte_financeira || regraPendenteCriacao.fonte_financeira || null,
        unidade: form.unidade || regraPendenteCriacao.unidade || null,
        tipo: form.tipo || regraPendenteCriacao.tipo || null,
        forma_pagamento: form.forma_pagamento || regraPendenteCriacao.forma_pagamento || null,
      };

      let criada: FinanceiroRegraImportacao | null = null;
      try {
        criada = await financeiroCriarRegraImportacao(regraPayload);
      } catch (e) {
        console.warn('Aviso: criando regra localmente para este lote:', e);
      }

      const regraFinal: FinanceiroRegraImportacao = criada || {
        id: `regra-${Date.now()}`,
        ...regraPayload,
        ativo: true,
      };

      const novaLista = [
        ...regrasImportacaoRef.current.filter(
          (r) => (r.palavra_chave || '').toLowerCase() !== (regraFinal.palavra_chave || '').toLowerCase()
        ),
        regraFinal,
      ].sort((a, b) => (a?.palavra_chave || '').localeCompare(b?.palavra_chave || '', 'pt-BR'));

      regrasImportacaoRef.current = novaLista;
      setRegrasImportacao(novaLista);

      // Aplica imediatamente na despesa atual
      setRegraAplicada(regraFinal.palavra_chave);
      setRegraPendenteCriacao(null);
      setForm((prev) => ({
        ...prev,
        ...(regraFinal.custo ? { custo: regraFinal.custo } : {}),
        ...(regraFinal.fonte_financeira ? { fonte_financeira: regraFinal.fonte_financeira } : {}),
        ...(regraFinal.unidade ? { unidade: regraFinal.unidade } : {}),
        ...(regraFinal.tipo ? { tipo: regraFinal.tipo } : {}),
        ...(regraFinal.forma_pagamento ? { forma_pagamento: regraFinal.forma_pagamento } : {}),
      }));

      // Aplica nas demais despesas da fila
      const { filaAtualizada, itensAfetados } = aplicarRegraNasDemaisDespesasDaFila(
        regraFinal,
        fileQueueRef.current,
        currentQueueId || undefined,
      );

      const filaFinal = filaAtualizada.map((it) =>
        it.id === currentQueueId
          ? {
              ...it,
              regraAplicada: regraFinal.palavra_chave,
              regraPendenteCriacao: null,
              formState: { ...form, ...regraFinal },
            }
          : it,
      );

      fileQueueRef.current = filaFinal;
      setFileQueue(filaFinal);

      const msg = itensAfetados > 0
        ? `Regra "${regraFinal.palavra_chave}" criada e aplicada nesta e em mais ${itensAfetados} despesa(s) deste lote!`
        : `Regra "${regraFinal.palavra_chave}" criada com sucesso para este lote!`;
      setSuccess(msg);
    } catch (err) {
      setError(formatarErro(err));
    } finally {
      setCriandoRegra(false);
    }
  };

  const onDescartarRegraPendente = () => {
    setRegraPendenteCriacao(null);
    if (currentQueueId) {
      const updatedQueue = fileQueueRef.current.map((it) =>
        it.id === currentQueueId ? { ...it, regraPendenteCriacao: null } : it,
      );
      fileQueueRef.current = updatedQueue;
      setFileQueue(updatedQueue);
    }
  };

  const onDescartarTodasRegrasModalConfirmacao = () => {
    setModalConfirmacao((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        despesasParaSalvar: prev.despesasParaSalvar.map((it) => ({
          ...it,
          regraPendenteCriacao: null,
        })),
        regraAplicada: null,
      };
    });
  };

  const onSave = async (criarRegra: boolean = true) => {
    setError(null);
    setSuccess(null);

    const regraParaSalvar = criarRegra ? regraPendenteCriacao : null;
    let regraCriadaObj: FinanceiroRegraImportacao | null = null;

    if (criarRegra && regraParaSalvar && regraParaSalvar.palavra_chave?.trim()) {
      setCriandoRegra(true);
      const regraPayload: FinanceiroRegraImportacaoPayload = {
        palavra_chave: regraParaSalvar.palavra_chave.trim(),
        custo: form.custo || regraParaSalvar.custo || null,
        fonte_financeira: form.fonte_financeira || regraParaSalvar.fonte_financeira || null,
        unidade: form.unidade || regraParaSalvar.unidade || null,
        tipo: form.tipo || regraParaSalvar.tipo || null,
        forma_pagamento: form.forma_pagamento || regraParaSalvar.forma_pagamento || null,
      };

      try {
        const criada = await financeiroCriarRegraImportacao(regraPayload);
        regraCriadaObj = criada || {
          id: `regra-${Date.now()}`,
          ...regraPayload,
          ativo: true,
        };
      } catch (err) {
        console.warn('Falha ao persistir regra via API, aplicando em memória para o lote:', err);
        regraCriadaObj = {
          id: `regra-${Date.now()}`,
          ...regraPayload,
          ativo: true,
        };
      } finally {
        setCriandoRegra(false);
      }

      if (regraCriadaObj) {
        const novaLista = [
          ...regrasImportacaoRef.current.filter(
            (r) => (r.palavra_chave || '').toLowerCase() !== (regraCriadaObj!.palavra_chave || '').toLowerCase()
          ),
          regraCriadaObj,
        ].sort((a, b) => (a?.palavra_chave || '').localeCompare(b?.palavra_chave || '', 'pt-BR'));

        regrasImportacaoRef.current = novaLista;
        setRegrasImportacao(novaLista);
      }
    }

    if (!criarRegra) {
      setRegraPendenteCriacao(null);
    }

    let descricaoFinal = String(form.descricao || '').trim();
    if (!descricaoFinal && currentQueueId) {
      const itemAtual = fileQueueRef.current.find((it) => it.id === currentQueueId);
      if (itemAtual?.file) {
        descricaoFinal = itemAtual.file.name.replace(/\.[^.]+$/, '').trim();
      }
    }

    const payloadAtual: FinanceiroDespesaPayload = {
      ...form,
      unidade: form.unidade ? normalizarNomeUnidade(form.unidade, descricaoFinal || form.descricao, form.unidade, unidadesOptionsRef.current) : null,
      descricao: descricaoFinal || form.descricao,
      competencia: toCompetenciaApi(form.competencia || competenciaSugerida) || null,
    };

    const regraMsg = regraCriadaObj?.palavra_chave || regraAplicada || (regraParaSalvar ? `Regra: ${regraParaSalvar.palavra_chave}` : null);

    if (currentQueueId) {
      const prevQueue = fileQueueRef.current;
      const currentIndex = prevQueue.findIndex((it) => it.id === currentQueueId);

      // Marca o item atual como conferido na fila com seu payload
      let updatedQueue = prevQueue.map((it) =>
        it.id === currentQueueId
          ? {
              ...it,
              status: 'saved' as const,
              savedPayload: payloadAtual,
              formState: payloadAtual,
              regraPendenteCriacao: regraCriadaObj ? null : regraParaSalvar,
              regraAplicada: regraCriadaObj?.palavra_chave || regraAplicada,
            }
          : it,
      );

      // Se uma nova regra foi criada, passa ela nas demais despesas da fila!
      if (regraCriadaObj) {
        const { filaAtualizada, itensAfetados } = aplicarRegraNasDemaisDespesasDaFila(
          regraCriadaObj,
          updatedQueue,
          currentQueueId,
        );
        updatedQueue = filaAtualizada;
        if (itensAfetados > 0) {
          setSuccess(`Regra "${regraCriadaObj.palavra_chave}" criada e aplicada em ${itensAfetados} outra(s) despesa(s) deste lote!`);
        }
      }

      fileQueueRef.current = updatedQueue;
      setFileQueue(updatedQueue);

      // Busca próximo item pendente
      const nextItem =
        updatedQueue.slice(currentIndex + 1).find((it) => it.status !== 'saved' && it.status !== 'skipped') ||
        updatedQueue.find((it) => it.status !== 'saved' && it.status !== 'skipped');

      if (nextItem) {
        // Se ainda há próximo item, avança para o próximo SEM salvar no sistema!
        setCurrentQueueId(nextItem.id);
        const nextFileName = nextItem.file.name.replace(/\.[^.]+$/, '').trim();
        if (nextItem.formState) {
          const desc = nextItem.formState.descricao || nextFileName;
          setForm({ ...nextItem.formState, descricao: desc });
          setRegraAplicada(nextItem.regraAplicada || null);
          setRegraPendenteCriacao(nextItem.regraPendenteCriacao || null);
        } else {
          setForm({ ...initialForm, descricao: nextFileName });
          setRegraAplicada(null);
          setRegraPendenteCriacao(null);
        }
        setModalConfirmacao(null);
        return;
      }

      // Chegou ao fim da fila (ou lote completo pronto): abre modal para CONFERÊNCIA E CONFIRMAÇÃO
      const itensProntos = updatedQueue.filter((it) => it.status !== 'skipped' && (it.savedPayload || it.formState));
      const despesasParaSalvar: DespesaParaSalvar[] = itensProntos.map((it) => ({
        payload: it.savedPayload || it.formState || payloadAtual,
        regraPendenteCriacao: it.regraPendenteCriacao,
        regraAplicada: it.regraAplicada,
        fileQueueId: it.id,
      }));

      if (despesasParaSalvar.length === 0) {
        despesasParaSalvar.push({
          payload: payloadAtual,
          regraPendenteCriacao: regraCriadaObj ? null : regraParaSalvar,
          regraAplicada: regraCriadaObj?.palavra_chave || regraAplicada,
          fileQueueId: currentQueueId,
        });
      }

      const itensConferencia: ConferenciaDespesaItem[] = despesasParaSalvar.map((it) => ({
        descricao: String(it.payload.descricao || 'Despesa'),
        valor: it.payload.valor ?? null,
        data_transacao: it.payload.data_transacao,
        competencia: it.payload.competencia,
        unidade: it.payload.unidade,
        custo: it.payload.custo,
        tipo: it.payload.tipo,
        forma_pagamento: it.payload.forma_pagamento,
      }));

      const valorTotal = itensConferencia.reduce((acc, it) => acc + (Number(it.valor) || 0), 0);
      const totalDespesas = despesasParaSalvar.length;

      setModalConfirmacao({
        etapa: 'conferir',
        titulo: totalDespesas > 1 ? 'Conferência de Despesas Lançadas' : 'Conferência da Despesa',
        mensagem: totalDespesas > 1
          ? `Confira os dados do lote (${totalDespesas} despesas) antes de salvar no sistema.`
          : 'Confira os dados da despesa antes de gravar no sistema.',
        totalDespesas,
        valorTotal,
        itensConferencia,
        despesasParaSalvar,
        regraAplicada: regraMsg,
      });
    } else {
      // Despesa única / avulsa OU conferência de conta paga: abre modal para CONFERÊNCIA E CONFIRMAÇÃO
      const itemUnico: ConferenciaDespesaItem = {
        descricao: String(payloadAtual.descricao || (contaPendenteAtiva ? `[Contas a Pagar #${contaPendenteAtiva.id}] ${contaPendenteAtiva.tipoConta}` : 'Despesa avulsa')),
        valor: payloadAtual.valor,
        data_transacao: payloadAtual.data_transacao,
        competencia: payloadAtual.competencia,
        unidade: payloadAtual.unidade,
        custo: payloadAtual.custo,
        tipo: payloadAtual.tipo,
        forma_pagamento: payloadAtual.forma_pagamento,
      };

      setModalConfirmacao({
        etapa: 'conferir',
        titulo: contaPendenteAtiva ? 'Conferência de Conta Paga' : 'Conferência da Despesa',
        mensagem: contaPendenteAtiva
          ? 'Confira os dados da conta paga antes de confirmar e cadastrar oficialmente no sistema.'
          : 'Confira os dados antes de gravar a despesa no sistema.',
        totalDespesas: 1,
        valorTotal: Number(payloadAtual.valor) || 0,
        itensConferencia: [itemUnico],
        despesasParaSalvar: [
          {
            payload: payloadAtual,
            regraPendenteCriacao: regraCriadaObj ? null : regraParaSalvar,
            regraAplicada: regraCriadaObj?.palavra_chave || regraAplicada,
            contaPagarId: contaPendenteAtiva?.id,
          },
        ],
        regraAplicada: regraMsg,
      });
    }
  };

  const onConfirmarESalvarNoSistema = async () => {
    if (!modalConfirmacao || modalConfirmacao.despesasParaSalvar.length === 0) return;
    setSalvandoConfirmacao(true);
    setError(null);
    try {
      const { despesasParaSalvar, totalDespesas } = modalConfirmacao;
      const regrasCriadasSet = new Set<string>();

      for (const item of despesasParaSalvar) {
        if (item.regraPendenteCriacao?.palavra_chave?.trim()) {
          const chaveNormalizada = item.regraPendenteCriacao.palavra_chave.trim().toLowerCase();
          if (!regrasCriadasSet.has(chaveNormalizada)) {
            regrasCriadasSet.add(chaveNormalizada);
            try {
              const regraPayload: FinanceiroRegraImportacaoPayload = {
                palavra_chave: item.regraPendenteCriacao.palavra_chave.trim(),
                custo: item.payload.custo || item.regraPendenteCriacao.custo || null,
                fonte_financeira: item.payload.fonte_financeira || item.regraPendenteCriacao.fonte_financeira || null,
                unidade: item.payload.unidade || item.regraPendenteCriacao.unidade || null,
                tipo: item.payload.tipo || item.regraPendenteCriacao.tipo || null,
                forma_pagamento: item.payload.forma_pagamento || item.regraPendenteCriacao.forma_pagamento || null,
              };
              const createdRule = await financeiroCriarRegraImportacao(regraPayload);
              if (createdRule) {
                setRegrasImportacao((current) =>
                  [...current, createdRule].sort((a, b) =>
                    (a?.palavra_chave || '').localeCompare(b?.palavra_chave || '', 'pt-BR'),
                  ),
                );
              }
            } catch (ruleError) {
              console.error('Erro ao cadastrar regra:', ruleError);
            }
          }
        }

        const resDespesa = await financeiroCriarDespesa(item.payload);
        const novoDespesaId = resDespesa?.id;

        // Se esta despesa veio de uma conta a pagar pendente de conferência, vincula definitivamente
        const contaIdAlvo = item.contaPagarId || (contaPendenteAtiva ? contaPendenteAtiva.id : undefined);
        if (contaIdAlvo && novoDespesaId) {
          const todas = listarContasPagar();
          const idx = todas.findIndex((c) => c.id === contaIdAlvo);
          if (idx !== -1) {
            todas[idx].despesaId = novoDespesaId;
            await salvarContaPagarNoSupabase(todas[idx]);
          }
        }
      }

      fileQueueRef.current = [];
      setFileQueue([]);
      setCurrentQueueId(null);
      setForm(initialForm);
      setRegraAplicada(null);
      setRegraPendenteCriacao(null);

      const eraContaPendente = Boolean(contaPendenteAtiva);
      if (eraContaPendente) {
        setContaPendenteAtiva(null);
        setFilePreviewUrl(null);
        void carregarContasPagasPendentes();
        if (searchParams.get('contaId')) {
          const next = new URLSearchParams(searchParams);
          next.delete('contaId');
          setSearchParams(next);
        }
      }

      const msgSucesso = eraContaPendente
        ? 'Despesa conferida e cadastrada com sucesso! Vinculada à conta a pagar.'
        : totalDespesas > 1
        ? `Lote de ${totalDespesas} despesas finalizado com sucesso no sistema!`
        : 'Despesa lançada com sucesso no sistema!';

      setSuccess(msgSucesso);

      setModalConfirmacao({
        ...modalConfirmacao,
        etapa: 'sucesso',
        titulo: eraContaPendente
          ? 'Despesa Conferida e Cadastrada!'
          : totalDespesas > 1
          ? 'Conferência de Despesas Lançadas'
          : 'Despesa Lançada com Sucesso!',
        mensagem: msgSucesso,
      });
    } catch (e) {
      setError(formatarErro(e));
    } finally {
      setSalvandoConfirmacao(false);
    }
  };

  const setField = (key: keyof FinanceiroDespesaPayload, value: string | number) => {
    const nextVal = key === 'valor' ? (typeof value === 'number' ? value : parseCurrencyInput(value)) : value;
    setForm((prev) => {
      let updated = { ...prev, [key]: nextVal };

      // Se a descrição for alterada, executa varredura automática no nome da despesa para selecionar unidade
      if (key === 'descricao' && typeof nextVal === 'string') {
        const unidadeDetectada = detectarUnidadeDeTexto(nextVal, unidadesOptionsRef.current);
        if (unidadeDetectada) {
          updated = { ...updated, unidade: unidadeDetectada };
        }
      }

      if (currentQueueId) {
        setFileQueue((q) =>
          q.map((it) => (it.id === currentQueueId ? { ...it, formState: updated } : it)),
        );
      }
      return updated;
    });
  };



  const renderSelect = (
    label: string,
    key: keyof FinanceiroDespesaPayload,
    options: string[] = [],
    id?: string,
  ) => {
    return (
      <SelectDigitavel
        id={id}
        label={label}
        value={String(form[key] || '')}
        onChange={(val) => setField(key, val)}
        options={options}
        placeholder="Selecione ou digite..."
      />
    );
  };

  const totalFilesInQueue = fileQueue.length;
  const savedFilesInQueue = fileQueue.filter((it) => it.status === 'saved').length;
  const currentItemIndex = fileQueue.findIndex((it) => it.id === currentQueueId);
  const currentItem = currentQueueId ? fileQueue[currentItemIndex] : null;
  const progressPercent = totalFilesInQueue > 0 ? Math.round((savedFilesInQueue / totalFilesInQueue) * 100) : 0;

  useEffect(() => {
    if (contaPendenteAtiva) {
      return;
    }
    const activeFile = currentItem?.file;
    if (!activeFile) {
      setFilePreviewUrl(null);
      return;
    }
    if (typeof window !== 'undefined' && typeof window.URL !== 'undefined' && typeof window.URL.createObjectURL === 'function') {
      const url = window.URL.createObjectURL(activeFile);
      setFilePreviewUrl(url);
      return () => {
        if (typeof window.URL.revokeObjectURL === 'function') {
          window.URL.revokeObjectURL(url);
        }
      };
    } else {
      setFilePreviewUrl('blob:preview-simulado');
    }
  }, [currentItem?.file, contaPendenteAtiva]);

  return (
    <div
      className="space-y-6"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 0) {
          onUploadFiles(files);
        }
      }}
    >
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
            <p className="text-sm text-gray-500 mt-1">Lançamento de despesas integrado ao Controle de Despesas</p>
          </div>
        </div>
      </div>

      <FinanceiroTabsNav value="despesas" />

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div> : null}
      {success ? <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{success}</div> : null}
      {regraPendenteCriacao ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-amber-950">Nova regra de importação detectada</span>
              <span className="text-[11px] text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full font-semibold">
                Classificação Automática
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={criandoRegra}
                onClick={onCriarEAplicarRegraNoLote}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 transition cursor-pointer shadow-xs disabled:opacity-50"
                title="Cadastra esta regra agora e já preenche automaticamente as outras despesas deste lote"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-100" />
                <span>{criandoRegra ? 'Aplicando...' : 'Aplicar regra a este lote'}</span>
              </button>
              <button
                type="button"
                onClick={onDescartarRegraPendente}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white/90 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 hover:text-amber-950 transition cursor-pointer shadow-2xs"
                title="Ignorar esta sugestão e não cadastrar a regra no sistema"
              >
                <X className="w-3.5 h-3.5 text-amber-700" />
                <span>Dispensar regra</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs pt-1">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 col-span-full">
              <span className="text-amber-900 font-bold shrink-0">Palavra-chave da regra:</span>
              <input
                type="text"
                value={regraPendenteCriacao.palavra_chave}
                onChange={(e) =>
                  setRegraPendenteCriacao((prev) =>
                    prev ? { ...prev, palavra_chave: e.target.value } : null
                  )
                }
                className="flex-1 min-w-[200px] max-w-md rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-amber-950 font-bold focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-2xs"
                placeholder="Ex: Aluguel Jatobá"
                title="Você pode ajustar a palavra-chave que acionará esta regra nos próximos comprovantes"
              />
            </div>
            <div><span className="text-amber-700 font-medium">Categoria (Custo):</span> {String(form.custo || regraPendenteCriacao.custo || '—')}</div>
            <div><span className="text-amber-700 font-medium">Fonte Financeira:</span> {String(form.fonte_financeira || regraPendenteCriacao.fonte_financeira || '—')}</div>
            <div><span className="text-amber-700 font-medium">Unidade:</span> {String(form.unidade || regraPendenteCriacao.unidade || '—')}</div>
            <div><span className="text-amber-700 font-medium">Tipo:</span> {String(form.tipo || regraPendenteCriacao.tipo || '—')}</div>
            <div><span className="text-amber-700 font-medium">Forma de Pagamento:</span> {String(form.forma_pagamento || regraPendenteCriacao.forma_pagamento || '—')}</div>
          </div>
          <div className="pt-1 border-t border-amber-200/60 text-amber-800 text-xs">
            <span>
              Ao salvar esta despesa, a regra acima será criada automaticamente e aplicada com precisão nas próximas importações que contiverem essa palavra-chave.
            </span>
          </div>
        </div>
      ) : null}

      {/* SEÇÃO: CONTAS PAGAS PENDENTES DE CONFERÊNCIA */}
      {Array.isArray(contasPagasPendentes) && contasPagasPendentes.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50/90 via-white to-amber-50/60 p-5 shadow-xs space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-amber-950">
                    Contas Pagas Pendentes de Conferência ({contasPagasPendentes.length})
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                    Aguardando confirmação
                  </span>
                </div>
                <p className="text-xs text-amber-800/80 mt-0.5">
                  Contas com comprovante pago em Contas a Pagar. Confira o documento e os dados antes de oficializar o lançamento da despesa.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => carregarContasPagasPendentes()}
                disabled={carregandoPendentes}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-xs font-semibold transition cursor-pointer shadow-2xs disabled:opacity-50"
                title="Atualizar lista de contas pendentes de conferência"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-700 ${carregandoPendentes ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>
          </div>

          {/* Cards horizontais das contas pendentes */}
          <div
            style={{ scrollbarWidth: 'thin' }}
            className="flex items-center gap-2.5 overflow-x-auto pb-2 pt-1 scroll-smooth"
          >
            {contasPagasPendentes.map((conta) => {
              const isAtiva = contaPendenteAtiva?.id === conta.id;
              const valorFormatado = currencyFormatter.format(Number(conta.valorPago || conta.valor || 0));
              return (
                <div
                  key={conta.id}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-xs transition-all shrink-0 shadow-2xs ${
                    isAtiva
                      ? 'border-amber-500 bg-amber-100/90 text-amber-950 ring-2 ring-amber-400 font-medium'
                      : 'border-amber-200/90 bg-white hover:border-amber-300 text-zinc-800'
                  }`}
                >
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-zinc-900">{conta.tipoConta || 'Despesa'}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-semibold border border-amber-200">
                        {conta.unidadeNome || 'Matriz'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                      <span>{conta.dataPagamento || conta.dataVencimento}</span>
                      <span>•</span>
                      <strong className="text-emerald-700 font-bold">R$ {valorFormatado}</strong>
                    </div>
                    {conta.arquivoComprovante?.nome && (
                      <span className="text-[10px] text-zinc-400 truncate max-w-[150px]" title={conta.arquivoComprovante.nome}>
                        {conta.arquivoComprovante.nome}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      isAtiva
                        ? cancelarConferenciaContaPendente()
                        : selecionarContaPendenteParaConferencia(conta)
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer shadow-xs ${
                      isAtiva
                        ? 'bg-amber-600 text-white hover:bg-amber-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                    title={
                      isAtiva
                        ? 'Cancelar conferência desta conta'
                        : 'Visualizar comprovante e conferir para cadastrar'
                    }
                  >
                    {isAtiva ? (
                      <>
                        <X className="w-3.5 h-3.5" />
                        <span>Cancelar</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Conferir e Cadastrar</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* FILA DE PROCESSAMENTO SEQUENCIAL DE ARQUIVOS */}
      {totalFilesInQueue > 0 && (
        <div className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/70 via-white to-blue-50/50 p-5 shadow-xs space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-zinc-900">
                    Fila de Leitura Sequencial ({savedFilesInQueue} de {totalFilesInQueue} despesas salvas)
                  </h3>
                  {fileQueue.some((it) => it.status === 'processing') && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800 animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Lendo arquivo na ordem...
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Os arquivos são lidos um após o outro em sequência. Você pode conferir os dados de cada um e salvar para avançar.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClearQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium transition cursor-pointer"
                title="Limpar todos os arquivos da fila"
              >
                <Trash2 className="w-3.5 h-3.5 text-zinc-400" />
                <span>Limpar fila</span>
              </button>
            </div>
          </div>

          {/* Barra de progresso */}
          <div className="w-full bg-zinc-200/80 rounded-full h-2 overflow-hidden">
            <div
              className="bg-indigo-600 h-2 rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Lista de pílulas dos arquivos (carrinho com scroll e acompanhamento automático) */}
          <div
            ref={queueScrollContainerRef}
            style={{ scrollbarWidth: 'thin' }}
            className="flex items-center gap-2 overflow-x-auto pb-2 pt-1 scroll-smooth"
          >
              {fileQueue.map((item, idx) => {
                const isCurrent = item.id === currentQueueId;
                return (
                  <button
                    key={item.id}
                    data-queue-id={item.id}
                    type="button"
                    onClick={() => onSelectQueueItem(item.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-all shrink-0 cursor-pointer ${
                      isCurrent
                        ? 'border-indigo-500 bg-indigo-50/90 text-indigo-950 ring-2 ring-indigo-400/40 shadow-2xs font-semibold'
                        : item.status === 'saved'
                        ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
                        : item.status === 'processing'
                        ? 'border-blue-300 bg-blue-50/70 text-blue-900 animate-pulse'
                        : item.status === 'error'
                        ? 'border-red-200 bg-red-50/60 text-red-800'
                        : item.status === 'skipped'
                        ? 'border-zinc-200 bg-zinc-100 text-zinc-500 line-through'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                    }`}
                    title={`${item.file.name} - Clique para ver/editar`}
                  >
                    <span className="text-[10px] font-bold opacity-60">#{idx + 1}</span>
                    {item.status === 'saved' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : item.status === 'processing' ? (
                      <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                    ) : item.status === 'error' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                    ) : item.status === 'ready' ? (
                      <FileText className="w-3.5 h-3.5 text-indigo-600" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-zinc-400" />
                    )}
                    <span className="max-w-[130px] truncate">{item.file.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/90 border border-black/5 font-semibold">
                      {item.status === 'saved'
                        ? 'Salvo'
                        : item.status === 'processing'
                        ? 'Lendo...'
                        : item.status === 'ready'
                        ? isCurrent
                          ? 'Em edição'
                          : 'Pronto'
                        : item.status === 'skipped'
                        ? 'Pulado'
                        : item.status === 'error'
                        ? 'Erro'
                        : 'Na fila'}
                    </span>
                    {item.regraAplicada && (
                      <span
                        className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold"
                        title={`Regra aplicada: ${item.regraAplicada}`}
                      >
                        Regra: {item.regraAplicada}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* ÁREA PRINCIPAL: COM VISUALIZAÇÃO SE HOUVER ARQUIVO, OU GRID PADRÃO */}
      {currentItem || contaPendenteAtiva ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* VISUALIZAÇÃO DA CONTA / COMPROVANTE / PDF / IMAGEM */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-bold text-xs uppercase shadow-2xs ${
                  contaPendenteAtiva ? 'bg-amber-100 text-amber-800' : 'bg-indigo-50 text-indigo-700'
                }`}>
                  {contaPendenteAtiva
                    ? (contaPendenteAtiva.arquivoComprovante?.nome?.toLowerCase().endsWith('.pdf') ? 'PDF' : 'IMG')
                    : (currentItem?.file.name.toLowerCase().endsWith('.pdf') || currentItem?.file.type === 'application/pdf' ? 'PDF' : 'IMG')}
                </span>
                <div className="min-w-0">
                  <div
                    className="text-sm font-bold text-zinc-900 truncate"
                    title={contaPendenteAtiva ? (contaPendenteAtiva.arquivoComprovante?.nome || 'Comprovante') : currentItem?.file.name}
                  >
                    {contaPendenteAtiva ? (contaPendenteAtiva.arquivoComprovante?.nome || 'Comprovante de Pagamento') : currentItem?.file.name}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {contaPendenteAtiva ? (
                      <span className="text-amber-800 font-semibold">
                        Conta #{contaPendenteAtiva.id} • {contaPendenteAtiva.unidadeNome} • {contaPendenteAtiva.tipoConta}
                      </span>
                    ) : (
                      `${((currentItem?.file.size || 0) / 1024).toFixed(1)} KB • Arquivo #${currentItemIndex + 1} de ${totalFilesInQueue}`
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={!filePreviewUrl}
                  onClick={() => setModalPreviewExpandido(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-50 text-zinc-700 text-xs font-medium transition cursor-pointer shadow-2xs"
                  title="Expandir visualização do arquivo"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Expandir</span>
                </button>
                {filePreviewUrl ? (
                  <a
                    href={filePreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium transition cursor-pointer shadow-2xs"
                    title="Abrir arquivo em nova aba"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Nova aba</span>
                  </a>
                ) : null}
              </div>
            </div>

            <div className="w-full rounded-xl border border-zinc-200 bg-zinc-50 overflow-hidden flex items-center justify-center min-h-[580px]">
              {carregandoComprovantePendente ? (
                <div className="flex flex-col items-center justify-center gap-2 text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
                  <span className="text-xs">Carregando comprovante do cofre permanente...</span>
                </div>
              ) : !filePreviewUrl ? (
                <div className="flex flex-col items-center justify-center gap-2 text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                  <span className="text-xs">Carregando visualização do arquivo...</span>
                </div>
              ) : (contaPendenteAtiva
                  ? (contaPendenteAtiva.arquivoComprovante?.nome?.toLowerCase().endsWith('.pdf') || filePreviewUrl.startsWith('data:application/pdf'))
                  : (currentItem?.file.name.toLowerCase().endsWith('.pdf') || currentItem?.file.type === 'application/pdf')
                ) ? (
                <iframe
                  src={filePreviewUrl}
                  title={`Visualização - ${contaPendenteAtiva ? (contaPendenteAtiva.arquivoComprovante?.nome || 'Comprovante') : currentItem?.file.name}`}
                  className="w-full h-[620px] rounded-xl border-none bg-white"
                />
              ) : (
                <div className="w-full h-[620px] p-2 flex items-center justify-center overflow-auto">
                  <img
                    src={filePreviewUrl}
                    alt={contaPendenteAtiva ? (contaPendenteAtiva.arquivoComprovante?.nome || 'Comprovante') : currentItem?.file.name}
                    className="max-h-full max-w-full object-contain rounded-lg shadow-sm"
                  />
                </div>
              )}
            </div>
          </div>

          {/* DADOS DA DESPESA / FORMULÁRIO DE CONFERÊNCIA */}
          <div className="space-y-6">
            <div className="rounded-xl border border-[#E5E8F0] bg-white p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-gray-900">Conferência & Dados da Despesa</div>
                {loading && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-indigo-600 font-medium">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Carregando catálogos...
                  </span>
                )}
              </div>

              {/* Seletor ativo da conferência de conta pendente ou da fila de arquivos */}
              {contaPendenteAtiva ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-50/90 border border-amber-300 text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Conferência de Conta Paga: <strong className="font-bold">{contaPendenteAtiva.tipoConta}</strong> •{' '}
                      <strong>{contaPendenteAtiva.unidadeNome}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={cancelarConferenciaContaPendente}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-[11px] font-semibold transition cursor-pointer self-end sm:self-auto shadow-2xs"
                    title="Cancelar conferência desta conta e voltar ao formulário padrão"
                  >
                    <X className="w-3 h-3 text-amber-700" />
                    <span>Cancelar conferência</span>
                  </button>
                </div>
              ) : currentItem ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50/80 border border-indigo-100 text-xs">
                  <div className="flex items-center gap-2 text-indigo-950 font-medium">
                    <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>
                      Arquivo <strong className="font-bold">#{currentItemIndex + 1}</strong> de{' '}
                      <strong>{totalFilesInQueue}</strong>:{' '}
                      <span className="font-semibold text-zinc-900">{currentItem.file.name}</span>
                    </span>
                    {currentItem.status === 'processing' && (
                      <span className="inline-flex items-center gap-1 text-blue-700 bg-blue-100 px-2 py-0.5 rounded-md font-semibold text-[11px]">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Extraindo dados...
                      </span>
                    )}
                    {regraAplicada && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-md"
                        title="Regra de importação correspondente aplicada automaticamente"
                      >
                        Regra: {regraAplicada}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onSkipCurrentFile}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-800 text-[11px] font-medium transition cursor-pointer self-end sm:self-auto"
                    title="Pular este arquivo e ir para o próximo"
                  >
                    <SkipForward className="w-3 h-3 text-indigo-600" />
                    <span>Pular arquivo</span>
                  </button>
                </div>
              ) : null}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="despesa-data-transacao" className="text-xs font-medium text-zinc-600">Data da transação</label>
                  <input
                    id="despesa-data-transacao"
                    type="date"
                    value={String(form.data_transacao || '')}
                    onChange={(e) => setField('data_transacao', e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="despesa-competencia" className="text-xs font-medium text-zinc-600">Competência</label>
                  <input
                    id="despesa-competencia"
                    type="month"
                    value={toCompetenciaInput(form.competencia || competenciaSugerida || '')}
                    onChange={(e) => setField('competencia', e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="despesa-valor" className="text-xs font-medium text-zinc-600">Valor</label>
                  <input
                    id="despesa-valor"
                    inputMode="numeric"
                    value={formatCurrencyInput(form.valor)}
                    onChange={(e) => setField('valor', e.target.value)}
                    placeholder="0,00"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                {renderSelect('Unidade', 'unidade', unidadesOptions, 'despesa-unidade')}
                {renderSelect('Tipo', 'tipo', catalogos?.tipo || [], 'despesa-tipo')}
                {renderSelect('Custo', 'custo', catalogos?.custo || [], 'despesa-custo')}
                {renderSelect('Fonte financeira', 'fonte_financeira', catalogos?.fonte_financeira || [], 'despesa-fonte')}
                {renderSelect('Forma de pagamento', 'forma_pagamento', catalogos?.forma_pagamento || [], 'despesa-forma')}
                <div className="space-y-1">
                  <label htmlFor="despesa-vencimento" className="text-xs font-medium text-zinc-600">Vencimento</label>
                  <input
                    id="despesa-vencimento"
                    type="date"
                    value={String(form.vencimento || '')}
                    onChange={(e) => setField('vencimento', e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="despesa-pagamento" className="text-xs font-medium text-zinc-600">Data de pagamento</label>
                  <input
                    id="despesa-pagamento"
                    type="date"
                    value={String(form.data_pagamento || '')}
                    onChange={(e) => setField('data_pagamento', e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1 md:col-span-2">
                  <label htmlFor="despesa-descricao" className="text-xs font-medium text-zinc-600">Descrição</label>
                  <input
                    id="despesa-descricao"
                    value={String(form.descricao || '')}
                    onChange={(e) => setField('descricao', e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {contaPendenteAtiva ? (
                  <button
                    type="button"
                    onClick={cancelarConferenciaContaPendente}
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-800 transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancelar conferência</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSkipCurrentFile}
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-800 transition cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Pular e ir para o próximo</span>
                  </button>
                )}
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  {contaPendenteAtiva ? (
                    <button
                      type="button"
                      onClick={() => onSave(true)}
                      disabled={saving}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 transition-all cursor-pointer shadow-xs"
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>Confirmar e Cadastrar Despesa</span>
                    </button>
                  ) : (
                    <>
                      {regraPendenteCriacao && (
                        <button
                          type="button"
                          onClick={() => onSave(false)}
                          disabled={saving || criandoRegra || currentItem?.status === 'processing'}
                          className="inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-60 transition cursor-pointer shadow-2xs"
                          title="Salvar esta despesa sem criar a regra de importação"
                        >
                          {currentItemIndex < totalFilesInQueue - 1
                            ? `Salvar sem regra e ir para o próximo (${currentItemIndex + 1}/${totalFilesInQueue})`
                            : 'Salvar sem regra'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSave(true)}
                        disabled={saving || criandoRegra || currentItem?.status === 'processing'}
                        className="flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-all cursor-pointer shadow-xs"
                      >
                        {saving || criandoRegra ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                        {regraPendenteCriacao
                          ? currentItemIndex < totalFilesInQueue - 1
                            ? `Criar regra e ir para o próximo (${currentItemIndex + 1}/${totalFilesInQueue})`
                            : 'Criar regra e salvar despesa'
                          : currentItemIndex < totalFilesInQueue - 1
                          ? `Salvar despesa e ir para o próximo (${currentItemIndex + 1}/${totalFilesInQueue})`
                          : 'Salvar despesa'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Adicionar mais arquivos */}
            {!contaPendenteAtiva && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragAddActive(true);
                }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setIsDragAddActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  setIsDragAddActive(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragAddActive(false);
                  const files = Array.from(e.dataTransfer.files || []);
                  if (files.length > 0) onUploadFiles(files);
                }}
                className={`rounded-2xl border border-dashed transition-all p-4 text-center ${
                  isDragAddActive
                    ? 'border-indigo-500 bg-indigo-50/90 ring-2 ring-indigo-300'
                    : 'border-zinc-300 bg-zinc-50/70 hover:bg-zinc-100/70'
                }`}
              >
                <label className="cursor-pointer inline-flex items-center justify-center gap-2 text-xs font-semibold text-indigo-700 hover:text-indigo-800">
                  <Upload className="w-4 h-4" />
                  <span>Adicionar mais comprovantes ou notas (PDF ou imagem)</span>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length > 0) onUploadFiles(files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">
          <div className="rounded-xl border border-[#E5E8F0] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-gray-900">Entrada manual / Dados da despesa</div>
              {loading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-indigo-600 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Carregando catálogos...
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label htmlFor="despesa-data-transacao" className="text-xs font-medium text-zinc-600">Data da transação</label>
                <input
                  id="despesa-data-transacao"
                  type="date"
                  value={String(form.data_transacao || '')}
                  onChange={(e) => setField('data_transacao', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="despesa-competencia" className="text-xs font-medium text-zinc-600">Competência</label>
                <input
                  id="despesa-competencia"
                  type="month"
                  value={toCompetenciaInput(form.competencia || competenciaSugerida || '')}
                  onChange={(e) => setField('competencia', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="despesa-valor" className="text-xs font-medium text-zinc-600">Valor</label>
                <input
                  id="despesa-valor"
                  inputMode="numeric"
                  value={formatCurrencyInput(form.valor)}
                  onChange={(e) => setField('valor', e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              {renderSelect('Unidade', 'unidade', unidadesOptions, 'despesa-unidade')}
              {renderSelect('Tipo', 'tipo', catalogos?.tipo || [], 'despesa-tipo')}
              {renderSelect('Custo', 'custo', catalogos?.custo || [], 'despesa-custo')}
              {renderSelect('Fonte financeira', 'fonte_financeira', catalogos?.fonte_financeira || [], 'despesa-fonte')}
              {renderSelect('Forma de pagamento', 'forma_pagamento', catalogos?.forma_pagamento || [], 'despesa-forma')}
              <div className="space-y-1">
                <label htmlFor="despesa-vencimento" className="text-xs font-medium text-zinc-600">Vencimento</label>
                <input
                  id="despesa-vencimento"
                  type="date"
                  value={String(form.vencimento || '')}
                  onChange={(e) => setField('vencimento', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="despesa-pagamento" className="text-xs font-medium text-zinc-600">Data de pagamento</label>
                <input
                  id="despesa-pagamento"
                  type="date"
                  value={String(form.data_pagamento || '')}
                  onChange={(e) => setField('data_pagamento', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1 md:col-span-2 lg:col-span-2">
                <label htmlFor="despesa-descricao" className="text-xs font-medium text-zinc-600">Descrição</label>
                <input
                  id="despesa-descricao"
                  value={String(form.descricao || '')}
                  onChange={(e) => setField('descricao', e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {regraPendenteCriacao && (
                  <button
                    type="button"
                    onClick={() => onSave(false)}
                    disabled={saving || criandoRegra}
                    className="inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-60 transition cursor-pointer shadow-2xs"
                    title="Salvar esta despesa sem criar a regra de importação"
                  >
                    Salvar sem regra
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSave(true)}
                  disabled={saving || criandoRegra}
                  className="flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-all cursor-pointer shadow-xs"
                >
                  {saving || criandoRegra ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {regraPendenteCriacao ? 'Criar regra e salvar despesa' : 'Salvar despesa'}
                </button>
              </div>
          </div>

          <div className="rounded-xl border border-[#E5E8F0] bg-white p-6 space-y-4">
            <div className="text-sm font-semibold text-gray-900">Extração automática</div>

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
              onDrop={onDropFiles}
              className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center text-sm font-medium cursor-pointer transition-all ${
                isDragActive
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-300'
                  : 'border-zinc-300 text-zinc-700 hover:bg-zinc-50 hover:border-zinc-400'
              }`}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Upload className="h-5 w-5" />
              </div>
              <div>
                <span className="font-semibold text-zinc-900">
                  {isDragActive ? 'Solte os arquivos aqui' : 'Enviar PDFs ou imagens'}
                </span>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Selecione 1 ou vários arquivos (leitura sequencial com visualização)
                </p>
                <p className="text-[11px] text-indigo-600 font-medium mt-1">
                  Nas fotos, pode nomear como: <span className="font-semibold underline">21.09 - 150,00.png</span> (data e valor automáticos)
                </p>
              </div>
              <input
                type="file"
                accept="application/pdf,image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) {
                    onUploadFiles(files);
                  }
                  e.target.value = '';
                }}
              />
            </label>

            <label
              className="flex items-center gap-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-4 text-left text-sm cursor-pointer transition-all hover:bg-emerald-50 hover:border-emerald-400"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-zinc-900 block">
                  Importar planilha (.xlsx, .xls, .csv)
                </span>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Anexe uma planilha para ler e cadastrar as despesas linha a linha
                </p>
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    abrirImportacaoPlanilha(file);
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* MODAL EXPANDIDO DE VISUALIZAÇÃO DO ARQUIVO */}
      {modalPreviewExpandido && filePreviewUrl && (currentItem || contaPendenteAtiva) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalPreviewExpandido(false);
          }}
        >
          <div className="relative w-full max-w-5xl h-[90vh] rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-600" />
                <span className="font-bold text-sm text-zinc-900 truncate max-w-md">
                  {contaPendenteAtiva
                    ? (contaPendenteAtiva.arquivoComprovante?.nome || 'Comprovante de Pagamento')
                    : currentItem?.file.name}
                </span>
                <span className="text-xs text-zinc-500">
                  {contaPendenteAtiva
                    ? `(Conta #${contaPendenteAtiva.id} • ${contaPendenteAtiva.unidadeNome})`
                    : `(${((currentItem?.file.size || 0) / 1024).toFixed(1)} KB)`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={filePreviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 text-xs font-medium transition cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Nova aba</span>
                </a>
                <button
                  type="button"
                  onClick={() => setModalPreviewExpandido(false)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 hover:bg-zinc-200 transition cursor-pointer"
                  title="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-zinc-100 p-2 overflow-hidden flex items-center justify-center">
              {(contaPendenteAtiva
                ? (contaPendenteAtiva.arquivoComprovante?.nome || '').toLowerCase().endsWith('.pdf')
                : (currentItem?.file.name.toLowerCase().endsWith('.pdf') || currentItem?.file.type === 'application/pdf')) ||
              filePreviewUrl.startsWith('data:application/pdf') ? (
                <iframe
                  src={filePreviewUrl}
                  title={contaPendenteAtiva ? (contaPendenteAtiva.arquivoComprovante?.nome || 'Comprovante') : currentItem?.file.name}
                  className="w-full h-full rounded-xl border border-zinc-200 bg-white"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center overflow-auto p-4">
                  <img
                    src={filePreviewUrl}
                    alt={contaPendenteAtiva ? (contaPendenteAtiva.arquivoComprovante?.nome || 'Comprovante') : currentItem?.file.name}
                    className="max-h-full max-w-full object-contain rounded-lg shadow-sm"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO E CONFERÊNCIA DE DESPESAS */}
      {modalConfirmacao && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-confirmacao-titulo"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !salvandoConfirmacao) {
              setModalConfirmacao(null);
            }
          }}
        >
          <div className="relative w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-zinc-100 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Barra superior decorativa */}
            <div
              className={`h-2 w-full bg-gradient-to-r ${
                modalConfirmacao.etapa === 'conferir'
                  ? 'from-indigo-600 via-blue-600 to-cyan-500'
                  : 'from-emerald-500 via-teal-500 to-indigo-600'
              }`}
            />

            {/* Cabeçalho do modal */}
            <div className="p-6 pb-4 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-xs ring-4 ${
                    modalConfirmacao.etapa === 'conferir'
                      ? 'bg-indigo-100 text-indigo-600 ring-indigo-50'
                      : 'bg-emerald-100 text-emerald-600 ring-emerald-50'
                  }`}
                >
                  {modalConfirmacao.etapa === 'conferir' ? (
                    modalConfirmacao.totalDespesas > 1 ? (
                      <Layers className="w-6 h-6" />
                    ) : (
                      <FileText className="w-6 h-6" />
                    )
                  ) : (
                    <CheckCircle2 className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <h3 id="modal-confirmacao-titulo" className="text-lg font-bold text-zinc-900 leading-tight">
                    {modalConfirmacao.titulo}
                  </h3>
                  <p className="text-xs text-zinc-500 mt-1">
                    {modalConfirmacao.mensagem}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={salvandoConfirmacao}
                onClick={() => setModalConfirmacao(null)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition cursor-pointer disabled:opacity-40"
                title="Fechar"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo com a conferência das despesas */}
            <div className="px-6 py-2 overflow-y-auto space-y-3.5 flex-1 text-sm">
              {/* Alerta de confirmação prévia na etapa de conferência */}
              {modalConfirmacao.etapa === 'conferir' && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 flex items-start gap-2.5 text-xs text-indigo-900">
                  <AlertCircle className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">Atenção para conferência prévia:</span>
                    <span>
                      {modalConfirmacao.totalDespesas > 1
                        ? `Foram revisadas ${modalConfirmacao.totalDespesas} despesas. Nenhuma despesa foi gravada ainda. Ao clicar em "Confirmar e Salvar no Sistema", todas serão registradas de uma só vez.`
                        : 'Esta despesa ainda NÃO foi salva no sistema. Confira os valores e detalhes abaixo antes de confirmar o salvamento definitivo.'}
                    </span>
                  </div>
                </div>
              )}

              {/* Barra de resumo quando houver mais de uma despesa no lote */}
              {modalConfirmacao.itensConferencia.length > 1 && (
                <div
                  className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                    modalConfirmacao.etapa === 'conferir'
                      ? 'border-indigo-200 bg-indigo-50/60'
                      : 'border-emerald-200 bg-emerald-50/70'
                  }`}
                >
                  <div className="text-xs">
                    <span
                      className={`font-bold block ${
                        modalConfirmacao.etapa === 'conferir' ? 'text-indigo-950' : 'text-emerald-900'
                      }`}
                    >
                      Lote de {modalConfirmacao.totalDespesas} despesas {modalConfirmacao.etapa === 'conferir' ? 'pronto para salvar' : 'salvo com sucesso'}
                    </span>
                    <span
                      className={`text-[11px] ${
                        modalConfirmacao.etapa === 'conferir' ? 'text-indigo-700' : 'text-emerald-700'
                      }`}
                    >
                      {modalConfirmacao.etapa === 'conferir'
                        ? 'Revise os dados abaixo antes de persistir no sistema.'
                        : 'Todas as despesas foram gravadas e conferidas com sucesso.'}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-[10px] uppercase font-bold block ${
                        modalConfirmacao.etapa === 'conferir' ? 'text-indigo-800/80' : 'text-emerald-800/80'
                      }`}
                    >
                      Valor Total
                    </span>
                    <span
                      className={`text-base font-extrabold ${
                        modalConfirmacao.etapa === 'conferir' ? 'text-indigo-950' : 'text-emerald-900'
                      }`}
                    >
                      {`R$ ${currencyFormatter.format(modalConfirmacao.valorTotal)}`}
                    </span>
                  </div>
                </div>
              )}

              {/* Se houver múltiplas despesas, lista de conferência das despesas do lote */}
              {modalConfirmacao.itensConferencia.length > 1 ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider px-1">
                    Lista de Conferência ({modalConfirmacao.itensConferencia.length} despesas)
                  </div>
                  <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                    {modalConfirmacao.itensConferencia.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="font-semibold text-zinc-900 truncate">
                            <span className="text-zinc-400 font-normal mr-1.5">#{idx + 1}</span>
                            {item.descricao}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                            {item.data_transacao && (
                              <span>Data: <strong className="text-zinc-700">{item.data_transacao}</strong></span>
                            )}
                            {item.forma_pagamento && (
                              <span>• Pagto: <strong className="text-zinc-700">{item.forma_pagamento}</strong></span>
                            )}
                            {item.unidade && (
                              <span>• Unidade: <strong className="text-zinc-700">{item.unidade}</strong></span>
                            )}
                            {item.custo && (
                              <span>• Custo: <strong className="text-zinc-700">{item.custo}</strong></span>
                            )}
                            {item.tipo && (
                              <span>• Tipo: <strong className="text-zinc-700">{item.tipo}</strong></span>
                            )}
                          </div>
                        </div>
                        <div
                          className={`text-sm font-bold shrink-0 self-end sm:self-center ${
                            modalConfirmacao.etapa === 'conferir' ? 'text-indigo-900' : 'text-emerald-800'
                          }`}
                        >
                          {item.valor !== null && Number.isFinite(item.valor)
                            ? `R$ ${currencyFormatter.format(item.valor)}`
                            : 'R$ 0,00'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* Card detalhado de despesa única */
                <div
                  className={`rounded-xl border p-4 space-y-3 ${
                    modalConfirmacao.etapa === 'conferir'
                      ? 'border-indigo-100 bg-indigo-50/40'
                      : 'border-emerald-100 bg-emerald-50/50'
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-2 border-b pb-2.5 ${
                      modalConfirmacao.etapa === 'conferir'
                        ? 'border-indigo-100/80 text-indigo-900'
                        : 'border-emerald-100/80 text-emerald-900'
                    }`}
                  >
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      Descrição da Despesa
                    </span>
                    <span
                      className={`text-base font-bold ${
                        modalConfirmacao.etapa === 'conferir' ? 'text-indigo-900' : 'text-emerald-800'
                      }`}
                    >
                      {modalConfirmacao.itensConferencia[0]?.valor !== null &&
                      Number.isFinite(modalConfirmacao.itensConferencia[0]?.valor)
                        ? `R$ ${currencyFormatter.format(modalConfirmacao.itensConferencia[0]?.valor)}`
                        : 'R$ 0,00'}
                    </span>
                  </div>

                  <div className="font-semibold text-zinc-900 text-sm break-all">
                    {modalConfirmacao.itensConferencia[0]?.descricao}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs text-zinc-600">
                    {modalConfirmacao.itensConferencia[0]?.data_transacao && (
                      <div>
                        <span className="text-zinc-400 block font-medium">Data da Transação</span>
                        <span className="font-semibold text-zinc-800">{modalConfirmacao.itensConferencia[0]?.data_transacao}</span>
                      </div>
                    )}
                    {modalConfirmacao.itensConferencia[0]?.competencia && (
                      <div>
                        <span className="text-zinc-400 block font-medium">Competência</span>
                        <span className="font-semibold text-zinc-800">{modalConfirmacao.itensConferencia[0]?.competencia}</span>
                      </div>
                    )}
                    {modalConfirmacao.itensConferencia[0]?.unidade && (
                      <div>
                        <span className="text-zinc-400 block font-medium">Unidade</span>
                        <span className="font-semibold text-zinc-800">{modalConfirmacao.itensConferencia[0]?.unidade}</span>
                      </div>
                    )}
                    {modalConfirmacao.itensConferencia[0]?.forma_pagamento && (
                      <div>
                        <span className="text-zinc-400 block font-medium">Forma de Pagamento</span>
                        <span className="font-semibold text-zinc-800">{modalConfirmacao.itensConferencia[0]?.forma_pagamento}</span>
                      </div>
                    )}
                    {modalConfirmacao.itensConferencia[0]?.custo && (
                      <div>
                        <span className="text-zinc-400 block font-medium">Categoria / Custo</span>
                        <span className="font-semibold text-zinc-800">{modalConfirmacao.itensConferencia[0]?.custo}</span>
                      </div>
                    )}
                    {modalConfirmacao.itensConferencia[0]?.tipo && (
                      <div>
                        <span className="text-zinc-400 block font-medium">Tipo</span>
                        <span className="font-semibold text-zinc-800">{modalConfirmacao.itensConferencia[0]?.tipo}</span>
                      </div>
                    )}
                  </div>

                  {modalConfirmacao.despesasParaSalvar.some((it) => it.regraPendenteCriacao) && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                        <span className="truncate">
                          Regra a cadastrar:{' '}
                          <strong>
                            {modalConfirmacao.despesasParaSalvar
                              .filter((it) => it.regraPendenteCriacao?.palavra_chave)
                              .map((it) => it.regraPendenteCriacao?.palavra_chave)
                              .join(', ')}
                          </strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onDescartarTodasRegrasModalConfirmacao}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-amber-950 underline shrink-0 cursor-pointer"
                        title="Salvar apenas as despesas sem cadastrar estas regras no sistema"
                      >
                        <X className="w-3 h-3" />
                        <span>Dispensar regras</span>
                      </button>
                    </div>
                  )}

                  {modalConfirmacao.regraAplicada && (
                    <div className="text-[11px] text-blue-700 bg-blue-50/80 rounded-lg p-2 border border-blue-100 flex items-center gap-1.5 font-medium">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>{modalConfirmacao.regraAplicada}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Rodapé com botões de ação */}
            <div className="p-4 px-6 bg-zinc-50 border-t border-zinc-100 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              {modalConfirmacao.etapa === 'conferir' ? (
                <>
                  <button
                    type="button"
                    disabled={salvandoConfirmacao}
                    onClick={() => setModalConfirmacao(null)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 text-xs font-semibold transition cursor-pointer order-2 sm:order-1 shadow-2xs disabled:opacity-50"
                  >
                    <span>Voltar e Corrigir</span>
                  </button>

                  <button
                    type="button"
                    disabled={salvandoConfirmacao}
                    onClick={onConfirmarESalvarNoSistema}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs cursor-pointer order-1 sm:order-2 disabled:opacity-70"
                  >
                    {salvandoConfirmacao ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Salvando no Sistema...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Confirmar e Salvar no Sistema</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/app/financeiro/listagem"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 text-xs font-semibold transition cursor-pointer order-2 sm:order-1 shadow-2xs"
                  >
                    <span>Ver Dados Detalhados</span>
                    <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setModalConfirmacao(null)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs cursor-pointer order-1 sm:order-2"
                  >
                    <span>OK, Entendido</span>
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ModalImportarPlanilhaDespesas
        open={modalPlanilhaAberto}
        onOpenChange={(nextOpen) => {
          setModalPlanilhaAberto(nextOpen);
          if (!nextOpen) {
            setPlanilhaParaImportar(null);
          }
        }}
        file={planilhaParaImportar}
        unidadesOptions={unidadesOptions}
        catalogos={catalogos}
        onImportSuccess={async ({ sucesso }) => {
          setSuccess(`${sucesso} despesa(s) importada(s) da planilha com sucesso!`);
          try {
            const catalogosAtualizados = await financeiroListarCatalogos();
            if (catalogosAtualizados) {
              setCatalogos(catalogosAtualizados);
            }
          } catch {}
        }}
      />
    </div>
  );
}
