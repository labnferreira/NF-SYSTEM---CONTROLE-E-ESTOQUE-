import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Boxes, CheckCircle2, ClipboardCheck, Loader2, MessageSquareText, Minus, Package, Pencil, Plus, Printer, RefreshCw, Scan, Trash2, XCircle } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
import { EtiquetaLote50x25Preview } from '../../components/EtiquetaLote50x25Preview';
import {
  DadosEtiquetaLote,
  formatarDataEtiqueta,
  imprimirEtiquetaLote50x25,
} from '../../utils/etiquetaLoteImpressao';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  amostrasCreateBatch,
  amostrasDeleteSample,
  amostrasListEvents,
  amostrasListSendDates,
  amostrasListUnits,
  amostrasMe,
  type AmostrasSampleEvent,
  type AmostrasSendDateCount,
  type AmostrasUnit,
  type AmostrasUser,
} from '../../utils/amostrasApi';
import { getSession } from '../../utils/session';
import { resolverCapacidadesAmostras } from '../../utils/amostrasPermissoes';
import {
  COLETA_CONFIG_UPDATED_EVENT,
  descreverPadraoColeta,
  formatarMensagemCodigoForaPadrao,
  gerarCodigoLoteColeta,
  obterColetas,
  obterConfiguracaoColeta,
  registrarLoteAmostrasParaColeta,
  sincronizarColetasRemotas,
  sincronizarConfiguracaoColeta,
  sincronizarConfirmacoesTriagemParaAmostras,
  validarCodigoEtiquetaColeta,
} from '../../services/coletaService';
import type { ColetaAtendimento, ConfiguracaoColetaParametros } from '../../types/coleta';
import { useIsMobile } from '../../components/ui/use-mobile';

type LinhaConferencia = {
  unitId: string;
  unitName: string;
  barcode: string;
  sentCount: number;
  receivedCount: number;
  responsavel: string;
  status: 'confirmed' | 'pending' | 'extra';
  diferenca: number;
};

type ObservacaoSessao = {
  id: string;
  texto: string;
  autor: string;
  criadoEm: string;
};

type ExclusaoAmostraPendente = {
  unitId: string;
  unitName: string;
  barcode: string;
  sendDate: string;
};

const isoToday = () => new Date().toISOString().slice(0, 10);

const formatarDataBr = (value: string) => {
  const iso = String(value || '').trim();
  if (!iso) return '-';
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
};

const formatarDataHoraBr = (value: string) => {
  const iso = String(value || '').trim();
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
};

const parseStatusCaixa = (status: string | null | undefined) => {
  const tokens = String(status || '')
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);

  const envioToken = tokens.find((item) => item.startsWith('sent') || item === 'not_sent') || '';
  const envio = envioToken.startsWith('sent') ? 'sent' : (envioToken === 'not_sent' ? 'not_sent' : '');
  const recebimento = tokens.find((item) => item === 'received' || item === 'not_received') || '';

  const boxesToken = tokens.find((t) => t.startsWith('boxes:') || t.startsWith('qtd:'));
  const boxesCount = boxesToken ? parseInt(boxesToken.split(':')[1], 10) : 1;

  const refToken = tokens.find((t) => t.startsWith('ref:') || t.startsWith('dates:'));
  const refDates = refToken ? refToken.split(':')[1].split(',').filter(Boolean) : [];

  return {
    envio,
    recebimento,
    boxesCount: Number.isNaN(boxesCount) || boxesCount < 1 ? 1 : boxesCount,
    refDates,
  };
};

const obterMetaStatusCaixa = (
  token: string,
  tipo: 'envio' | 'recebimento',
  extra?: { boxesCount?: number; refDates?: string[] },
) => {
  if (tipo === 'envio' && token === 'sent') {
    const qtd = extra?.boxesCount && extra.boxesCount > 1 ? `${extra.boxesCount} caixas enviados` : 'Caixa enviado';
    const ref = extra?.refDates && extra.refDates.length > 0 ? ` (Ref: ${extra.refDates.map(formatarDataBr).join(', ')})` : '';
    return {
      label: `${qtd}${ref}`,
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    };
  }

  if (tipo === 'envio' && token === 'not_sent') {
    return {
      label: 'Caixa não enviado',
      className: 'border-zinc-200 bg-zinc-100 text-zinc-700',
    };
  }

  if (tipo === 'recebimento' && token === 'received') {
    return {
      label: 'Recebido',
      className: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    };
  }

  if (tipo === 'recebimento' && token === 'not_received') {
    return {
      label: 'Não recebido',
      className: 'border-amber-200 bg-amber-50 text-amber-700',
    };
  }

  return {
    label: tipo === 'envio' ? 'Envio não informado' : 'Recebimento não informado',
    className: 'border-zinc-200 bg-white text-zinc-500',
  };
};

type StatusUnidadeHistorico = 'sem_envio' | 'pendente' | 'conferido';

type UnidadeComStatus = {
  id: string;
  name: string;
  code?: string;
  status: StatusUnidadeHistorico;
  sentCount: number;
  receivedCount: number;
  caixaEnviada: boolean;
  caixaRecebida: boolean;
};

const obterMetaStatusUnidade = (status: StatusUnidadeHistorico) => {
  if (status === 'conferido') {
    return {
      label: 'Conferido',
      prefixo: '🟢',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      dotClass: 'bg-emerald-500',
      optionClass: 'text-emerald-800 bg-emerald-50 font-medium',
      selectBorderClass: 'border-emerald-400 focus:border-emerald-500 focus:ring-emerald-200',
    };
  }

  if (status === 'pendente') {
    return {
      label: 'Pendente',
      prefixo: '🟡',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      dotClass: 'bg-amber-500',
      optionClass: 'text-amber-800 bg-amber-50 font-medium',
      selectBorderClass: 'border-amber-400 focus:border-amber-500 focus:ring-amber-200',
    };
  }

  return {
    label: 'Sem envios',
    prefixo: '⚪',
    badgeClass: 'bg-zinc-100 text-zinc-500 border-zinc-200',
    dotClass: 'bg-zinc-400',
    optionClass: 'text-zinc-400 bg-zinc-100',
    selectBorderClass: 'border-zinc-300 focus:border-indigo-500 focus:ring-indigo-200',
  };
};

const obterMetaLinha = (status: LinhaConferencia['status'], diferenca: number) => {
  if (status === 'confirmed') {
    return {
      label: 'Conferido',
      rowClassName: 'bg-[#F4FBF6]',
      badgeClassName: 'bg-[#DFF5E5] text-[#2F855A]',
    };
  }

  if (status === 'pending') {
    return {
      label: `Pendente (${diferenca})`,
      rowClassName: 'bg-[#FFF9E9]',
      badgeClassName: 'bg-[#FDE9B5] text-[#B7791F]',
    };
  }

  return {
    label: `Extra (${diferenca})`,
    rowClassName: 'bg-[#FFF1F2]',
    badgeClassName: 'bg-[#FFD5DA] text-[#C53030]',
  };
};

const normalizarCodigos = (value: string) =>
  String(value || '')
    .split(/\r?\n|,|;/g)
    .map((item) => item.trim())
    .filter(Boolean);

const normComparacaoTriagem = (value: unknown) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const brDataParaIso = (valor?: string) => {
  const limpa = String(valor || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(limpa)) return limpa;
  const match = limpa.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
};

const coletaPertenceAUnidadeEData = (
  coleta: ColetaAtendimento,
  unit: { id?: string; name?: string; code?: string } | null | undefined,
  targetDateIso: string,
) => {
  if (!coleta || !unit) return false;
  const coletaIso = brDataParaIso(coleta.data);
  if (targetDateIso && coletaIso && coletaIso !== targetDateIso) return false;

  const uColeta = normComparacaoTriagem(coleta.unidade);
  if (!uColeta || uColeta === 'mtz' || uColeta === 'matriz') {
    if (unit.name && targetDateIso) {
      return (
        String(coleta.codigo || '').trim().toLowerCase() ===
        gerarCodigoLoteColeta(unit.name, targetDateIso).toLowerCase()
      );
    }
    return false;
  }

  const uName = normComparacaoTriagem(unit.name);
  const uCode = normComparacaoTriagem(unit.code);
  const uId = normComparacaoTriagem(unit.id);
  if (uName && uColeta === uName) return true;
  if (uCode && uColeta === uCode) return true;
  if (uId && uColeta === uId) return true;
  if (unit.name && targetDateIso) {
    return (
      String(coleta.codigo || '').trim().toLowerCase() ===
      gerarCodigoLoteColeta(unit.name, targetDateIso).toLowerCase()
    );
  }
  return false;
};

export default function AmostrasHistorico() {
  const session = getSession();
  const [searchParams] = useSearchParams();
  const dataFromUrl = searchParams.get('data') || '';
  const fromUnidadeSlug = searchParams.get('fromUnidade') || '';

  const [user, setUser] = useState<AmostrasUser | null>(null);
  const [units, setUnits] = useState<AmostrasUnit[]>([]);
  const [sendDates, setSendDates] = useState<AmostrasSendDateCount[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);
  const [coletasTriagem, setColetasTriagem] = useState<ColetaAtendimento[]>(() => obterColetas());
  const [loading, setLoading] = useState(false);
  const [registeringReceived, setRegisteringReceived] = useState(false);
  const [deletingSample, setDeletingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [conferenceDate, setConferenceDate] = useState(dataFromUrl);
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [receivedCodesText, setReceivedCodesText] = useState('');
  const [observationDraft, setObservationDraft] = useState('');
  const [observationsByContext, setObservationsByContext] = useState<Record<string, ObservacaoSessao[]>>({});
  const [samplePendingDelete, setSamplePendingDelete] = useState<ExclusaoAmostraPendente | null>(null);
  const [modalCaixaAberto, setModalCaixaAberto] = useState(false);
  const [unidadesComModalVisto, setUnidadesComModalVisto] = useState<Record<string, boolean>>({});
  const [quantidadeCaixasRecebidas, setQuantidadeCaixasRecebidas] = useState<number>(1);
  const [submittingCaixaRecebimento, setSubmittingCaixaRecebimento] = useState(false);
  const isMobile = useIsMobile();

  // Estados para edição do lote e adição de novas amostras
  const [modalEditarLoteAberto, setModalEditarLoteAberto] = useState(false);
  const [novosCodigosText, setNovosCodigosText] = useState('');
  const [submittingNovasAmostras, setSubmittingNovasAmostras] = useState(false);
  const [adicionandoCaixa, setAdicionandoCaixa] = useState(false);
  const [modalAdicionarCaixaAberto, setModalAdicionarCaixaAberto] = useState(false);
  const [dataRefNovoCaixa, setDataRefNovoCaixa] = useState('');
  const [erroAdicionarCaixa, setErroAdicionarCaixa] = useState<string | null>(null);
  const [erroEdicaoLote, setErroEdicaoLote] = useState<string | null>(null);
  const [modalImpressaoAberto, setModalImpressaoAberto] = useState(false);
  const [dadosEtiquetaImpressao, setDadosEtiquetaImpressao] = useState<DadosEtiquetaLote | null>(null);
  const [configColeta, setConfigColeta] = useState<ConfiguracaoColetaParametros>(() =>
    obterConfiguracaoColeta()
  );

  useEffect(() => {
    void sincronizarConfiguracaoColeta().then(setConfigColeta);
    const handleConfigAtualizada = (ev: Event) => {
      const detail = (ev as CustomEvent<ConfiguracaoColetaParametros>)?.detail;
      setConfigColeta(detail || obterConfiguracaoColeta());
    };
    window.addEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);
    return () => {
      window.removeEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);
    };
  }, []);

  useEffect(() => {
    const d = searchParams.get('data');
    if (d && d !== conferenceDate) {
      setConferenceDate(d);
    }
  }, [searchParams]);

  const carregar = async () => {
    const targetDate = conferenceDate || isoToday();

    setLoading(true);
    setError(null);

    try {
      const [me, datas, unidades, eventos, coletasSync] = await Promise.all([
        amostrasMe(),
        amostrasListSendDates(),
        amostrasListUnits(),
        amostrasListEvents({ start_date: targetDate, end_date: targetDate }),
        sincronizarColetasRemotas().catch(() => obterColetas()),
      ]);

      const datasOrdenadas = (Array.isArray(datas) ? datas : []).slice().sort((a, b) => b.send_date.localeCompare(a.send_date));
      if (!conferenceDate && datasOrdenadas[0]?.send_date && datasOrdenadas[0].send_date !== targetDate) {
        setConferenceDate(datasOrdenadas[0].send_date);
        setLoading(false);
        return;
      }

      const allUnits = Array.isArray(unidades) ? unidades : [];
      const roleAtual = String(me?.role || '').trim().toLowerCase();
      const unidadeDoUsuario = me?.unit_id ? allUnits.find((unit) => String(unit.id) === String(me.unit_id)) : null;
      const unitsVisiveis = roleAtual === 'unidade' && unidadeDoUsuario ? [unidadeDoUsuario] : allUnits;
      const coletasLista = Array.isArray(coletasSync) && coletasSync.length > 0 ? coletasSync : obterColetas();

      setUser(me);
      setUnits(unitsVisiveis);
      setSendDates(datasOrdenadas);
      setEvents(Array.isArray(eventos) ? eventos : []);
      setColetasTriagem(coletasLista);
      if (roleAtual !== 'unidade' && coletasLista.length > 0) {
        const coletasDaData = coletasLista.filter((c) => {
          const iso = brDataParaIso(c.data);
          return (!iso || iso === targetDate) && c.amostras.some((a) => a.bipadoConfirmacao || Number(a.bipsConfirmados || 0) > 0);
        });
        if (coletasDaData.length > 0) {
          void sincronizarConfirmacoesTriagemParaAmostras(coletasDaData);
        }
      }
      setSelectedUnitId((current) => {
        if (roleAtual === 'unidade' && me?.unit_id) return String(me.unit_id);
        if (fromUnidadeSlug) {
          const slugNorm = fromUnidadeSlug.toLowerCase().trim();
          const uFound = unitsVisiveis.find((unit) =>
            (unit.code && unit.code.toLowerCase().trim() === slugNorm) ||
            (unit.name && unit.name.toLowerCase().trim() === slugNorm) ||
            String(unit.id).toLowerCase().trim() === slugNorm
          );
          if (uFound) return String(uFound.id);
        }
        if (current && unitsVisiveis.some((unit) => String(unit.id) === current)) return current;
        return unitsVisiveis[0]?.id || '';
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível carregar o histórico de envios.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void carregar();
  }, [conferenceDate]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const targetDateIso = conferenceDate || isoToday();

  const unidadesComStatus = useMemo<UnidadeComStatus[]>(() => {
    return units.map((unit) => {
      const unitEvents = events.filter((e) => String(e.unit_id || '') === String(unit.id));
      const sampleEvents = unitEvents.filter((e) => e.barcode !== '__BOX__');
      const sentEvents = sampleEvents.filter((e) => e.event_type === 'sent');
      const receivedEvents = sampleEvents.filter((e) => e.event_type === 'received');
      const sentCount = sentEvents.length;
      const receivedCountEvents = receivedEvents.length;

      const coletasUnidade = coletasTriagem.filter((c) =>
        coletaPertenceAUnidadeEData(c, unit, targetDateIso),
      );

      // Mapeia confirmações vindas da Triagem (/app/coleta) por código de barras
      const triagemPorBarcode = new Map<string, { bips: number; confirmada: boolean }>();
      for (const col of coletasUnidade) {
        for (const am of col.amostras || []) {
          const bc = String(am.codigoBarrasEtiqueta || '').trim().toLowerCase();
          if (!bc) continue;
          const totalTubos = Math.max(1, Number(am.quantidadeTubos || 1));
          const bips = am.bipadoConfirmacao ? totalTubos : Math.max(0, Number(am.bipsConfirmados || 0));
          const prev = triagemPorBarcode.get(bc);
          triagemPorBarcode.set(bc, {
            bips: Math.max(prev?.bips || 0, bips),
            confirmada: Boolean(prev?.confirmada || am.bipadoConfirmacao),
          });
        }
      }

      const sentPorBarcode = new Map<string, number>();
      for (const ev of sentEvents) {
        const bc = String(ev.barcode || '').trim().toLowerCase();
        if (bc) sentPorBarcode.set(bc, (sentPorBarcode.get(bc) || 0) + 1);
      }
      const receivedPorBarcode = new Map<string, number>();
      for (const ev of receivedEvents) {
        const bc = String(ev.barcode || '').trim().toLowerCase();
        if (bc) receivedPorBarcode.set(bc, (receivedPorBarcode.get(bc) || 0) + 1);
      }

      let receivedCountUnificado = receivedCountEvents;
      if (triagemPorBarcode.size > 0) {
        const todasChaves = new Set<string>([
          ...sentPorBarcode.keys(),
          ...receivedPorBarcode.keys(),
        ]);
        let somaRecebidos = 0;
        for (const bc of todasChaves) {
          const evRec = receivedPorBarcode.get(bc) || 0;
          const evSent = sentPorBarcode.get(bc) || 0;
          const tri = triagemPorBarcode.get(bc);
          if (tri) {
            somaRecebidos += tri.confirmada ? Math.max(evRec, evSent, tri.bips) : Math.max(evRec, tri.bips);
          } else {
            somaRecebidos += evRec;
          }
        }
        receivedCountUnificado = Math.max(receivedCountEvents, somaRecebidos);
      }

      const caixaEnviada = unitEvents.some((e) => {
        const { envio } = parseStatusCaixa(e.box_status);
        return envio === 'sent';
      });
      const caixaRecebida = unitEvents.some((e) => {
        const { recebimento } = parseStatusCaixa(e.box_status);
        return recebimento === 'received';
      });

      const temEnvio = sentCount > 0 || caixaEnviada;

      if (!temEnvio) {
        return {
          id: unit.id,
          name: unit.name,
          code: unit.code,
          status: 'sem_envio',
          sentCount: 0,
          receivedCount: 0,
          caixaEnviada: false,
          caixaRecebida: false,
        };
      }

      const loteConfirmadoNaTriagem =
        coletasUnidade.length > 0 && coletasUnidade.every((c) => c.status === 'confirmado');
      const conferido =
        sentCount > 0
          ? receivedCountUnificado >= sentCount || loteConfirmadoNaTriagem
          : caixaRecebida;

      return {
        id: unit.id,
        name: unit.name,
        code: unit.code,
        status: conferido ? 'conferido' : 'pendente',
        sentCount,
        receivedCount: receivedCountUnificado,
        caixaEnviada,
        caixaRecebida,
      };
    });
  }, [units, events, coletasTriagem, targetDateIso]);

  const unidadeSelecionadaComStatus = useMemo(
    () => unidadesComStatus.find((u) => String(u.id) === String(selectedUnitId)) || null,
    [unidadesComStatus, selectedUnitId],
  );

  useEffect(() => {
    if (unidadesComStatus.length === 0) return;
    if (fromUnidadeSlug) {
      const slugNorm = fromUnidadeSlug.toLowerCase().trim();
      const uFromUrl = unidadesComStatus.find((u) =>
        (u.code && u.code.toLowerCase().trim() === slugNorm) ||
        (u.name && u.name.toLowerCase().trim() === slugNorm) ||
        String(u.id).toLowerCase().trim() === slugNorm
      );
      if (uFromUrl) {
        if (String(uFromUrl.id) !== selectedUnitId) {
          setSelectedUnitId(String(uFromUrl.id));
        }
        return;
      }
    }
    const unidadeAtual = unidadesComStatus.find((u) => String(u.id) === String(selectedUnitId));
    if (!unidadeAtual || unidadeAtual.status === 'sem_envio') {
      const primeiraComEnvio = unidadesComStatus.find((u) => u.status !== 'sem_envio');
      if (primeiraComEnvio) {
        setSelectedUnitId(primeiraComEnvio.id);
      }
    }
  }, [unidadesComStatus, selectedUnitId, fromUnidadeSlug]);

  const selectedUnit = useMemo(
    () => units.find((unit) => String(unit.id) === String(selectedUnitId)) || null,
    [selectedUnitId, units],
  );

  const conferenceEvents = useMemo(() => {
    if (!selectedUnitId) return events;
    return events.filter((event) => String(event.unit_id || '') === String(selectedUnitId));
  }, [events, selectedUnitId]);

  const linhasConferencia = useMemo(() => {
    const orderMap: Record<LinhaConferencia['status'], number> = {
      confirmed: 0,
      pending: 1,
      extra: 2,
    };

    const map = new Map<
      string,
      {
        unitId: string;
        unitName: string;
        barcode: string;
        sentCount: number;
        receivedCount: number;
        responsavelRecebimento: string;
      }
    >();

    for (const event of conferenceEvents) {
      const barcode = String(event.barcode || '').trim();
      if (!barcode || barcode === '__BOX__') continue;

      const unitId = String(event.unit_id || selectedUnitId || '').trim();
      const key = `${unitId}::${barcode}`;
      const current = map.get(key) || {
        unitId,
        unitName: String(event.unit_name || selectedUnit?.name || '-').trim() || '-',
        barcode,
        sentCount: 0,
        receivedCount: 0,
        responsavelRecebimento: '',
      };

      if (event.event_type === 'sent') current.sentCount += 1;
      if (event.event_type === 'received') {
        current.receivedCount += 1;
        if (event.user_name) {
          current.responsavelRecebimento = String(event.user_name);
        }
      }

      map.set(key, current);
    }

    const triagemPorBarcode = new Map<string, { bips: number; confirmada: boolean; conferente: string }>();
    if (selectedUnit) {
      const coletasUnidadeSelecionada = coletasTriagem.filter((c) =>
        coletaPertenceAUnidadeEData(c, selectedUnit, targetDateIso),
      );
      for (const col of coletasUnidadeSelecionada) {
        for (const am of col.amostras || []) {
          const bc = String(am.codigoBarrasEtiqueta || '').trim().toLowerCase();
          if (!bc) continue;
          const totalTubos = Math.max(1, Number(am.quantidadeTubos || 1));
          const bips = am.bipadoConfirmacao ? totalTubos : Math.max(0, Number(am.bipsConfirmados || 0));
          const conferente = String(am.conferenteNome || col.conferente || '').trim();
          const prev = triagemPorBarcode.get(bc);
          triagemPorBarcode.set(bc, {
            bips: Math.max(prev?.bips || 0, bips),
            confirmada: Boolean(prev?.confirmada || am.bipadoConfirmacao),
            conferente: prev?.conferente || conferente,
          });
        }
      }
    }

    return Array.from(map.values())
      .map<LinhaConferencia>((item) => {
        const tri = triagemPorBarcode.get(item.barcode.trim().toLowerCase());
        const receivedCount = tri
          ? tri.confirmada
            ? Math.max(item.receivedCount, item.sentCount, tri.bips)
            : Math.max(item.receivedCount, tri.bips)
          : item.receivedCount;

        const diferenca = Math.abs(item.sentCount - receivedCount);
        const status: LinhaConferencia['status'] =
          item.sentCount === receivedCount ? 'confirmed' : item.sentCount > receivedCount ? 'pending' : 'extra';

        // O responsável é exibido após a conferência (seja pelo recebimento direto ou pela Triagem)
        const responsavel =
          receivedCount > 0
            ? (item.responsavelRecebimento || tri?.conferente || '-')
            : '-';

        return {
          unitId: item.unitId,
          unitName: item.unitName,
          barcode: item.barcode,
          sentCount: item.sentCount,
          receivedCount,
          responsavel,
          status,
          diferenca,
        };
      })
      .sort((a, b) => {
        if (orderMap[a.status] !== orderMap[b.status]) return orderMap[a.status] - orderMap[b.status];
        return a.barcode.localeCompare(b.barcode);
      });
  }, [conferenceEvents, selectedUnit, selectedUnitId, coletasTriagem, targetDateIso]);

  const resumoStatus = useMemo(
    () =>
      linhasConferencia.reduce(
        (acc, item) => {
          if (item.status === 'confirmed') acc.confirmed += Math.max(1, item.receivedCount || item.sentCount);
          if (item.status === 'pending') acc.pending += Math.max(1, item.sentCount - item.receivedCount);
          if (item.status === 'extra') acc.extra += Math.max(1, item.receivedCount - item.sentCount);
          return acc;
        },
        { confirmed: 0, pending: 0, extra: 0 },
      ),
    [linhasConferencia],
  );

  const eventosOrdenados = useMemo(
    () =>
      [...conferenceEvents].sort((a, b) =>
        String(b.event_timestamp || '').localeCompare(String(a.event_timestamp || ''))
      ),
    [conferenceEvents]
  );

  const eventoEnvio = useMemo(
    () => eventosOrdenados.find((event) => event.event_type === 'sent' && String(event.box_status || '').trim()),
    [eventosOrdenados]
  );

  const eventoComStatusCaixa = useMemo(
    () => eventoEnvio || eventosOrdenados.find((event) => String(event.box_status || '').trim()),
    [eventoEnvio, eventosOrdenados]
  );

  const statusCaixa = useMemo(
    () => parseStatusCaixa(eventoComStatusCaixa?.box_status),
    [eventoComStatusCaixa]
  );

  const totalCaixasEnviadas = useMemo(
    () => Math.max(statusCaixa.boxesCount || 1, statusCaixa.refDates?.length || 1, 1),
    [statusCaixa]
  );

  const ultimoEventoConferencia = useMemo(
    () => eventosOrdenados.find((event) => event.event_type === 'received' && String(event.box_status || '').trim()),
    [eventosOrdenados]
  );

  const statusConferencia = useMemo(
    () => parseStatusCaixa(ultimoEventoConferencia?.box_status),
    [ultimoEventoConferencia]
  );

  const houveConferencia = Boolean(ultimoEventoConferencia);
  const totalRecebidas = statusConferencia.recebimento === 'received'
    ? (statusConferencia.boxesCount || totalCaixasEnviadas)
    : 0;

  const metaRecebimento = useMemo(() => {
    if (houveConferencia) {
      if (statusConferencia.recebimento === 'received') {
        const qtd = statusConferencia.boxesCount || totalCaixasEnviadas;
        return {
          label:
            qtd >= totalCaixasEnviadas
              ? totalCaixasEnviadas > 1
                ? `${totalCaixasEnviadas} caixas recebidos ✓`
                : 'Caixa recebido ✓'
              : `${qtd} de ${totalCaixasEnviadas} recebido(s) ✓`,
          className: 'border-emerald-300 bg-emerald-50 text-emerald-800 font-bold',
        };
      }
      if (statusConferencia.recebimento === 'not_received') {
        return {
          label: totalCaixasEnviadas > 1 ? `${totalCaixasEnviadas} caixas não recebidos ✕` : 'Caixa não recebido ✕',
          className: 'border-rose-300 bg-rose-50 text-rose-800 font-bold',
        };
      }
    }
    return {
      label: 'Pendente de conferência',
      className: 'border-amber-300 bg-amber-50 text-amber-800 font-medium',
    };
  }, [houveConferencia, statusConferencia, totalCaixasEnviadas]);

  const codigosRecebidos = useMemo(() => normalizarCodigos(receivedCodesText), [receivedCodesText]);
  const contextoObservacao = `${conferenceDate || isoToday()}::${selectedUnitId || 'todas'}`;
  const observacoes = observationsByContext[contextoObservacao] || [];

  const datasRecentes = useMemo(() => sendDates.slice(0, 6), [sendDates]);

  useEffect(() => {
    if (!selectedUnitId || !user) return;
    const roleAtual = String(user.role || '').trim().toLowerCase();
    if (roleAtual === 'unidade') return; // apenas matriz/gestor/recepção confere caixas

    const unidadeAtual = unidadesComStatus.find((u) => String(u.id) === String(selectedUnitId));
    const chaveContexto = `${conferenceDate || isoToday()}::${selectedUnitId}`;

    // Não reabre o modal automaticamente se a unidade já teve conferência
    if (
      unidadeAtual?.status === 'pendente' &&
      !houveConferencia &&
      !unidadesComModalVisto[chaveContexto]
    ) {
      setQuantidadeCaixasRecebidas(totalCaixasEnviadas);
      setModalCaixaAberto(true);
      setUnidadesComModalVisto((prev) => ({ ...prev, [chaveContexto]: true }));
    }
  }, [
    selectedUnitId,
    unidadesComStatus,
    conferenceDate,
    user,
    unidadesComModalVisto,
    houveConferencia,
    totalCaixasEnviadas,
  ]);

  const abrirModalConferenciaCaixas = () => {
    const qtdInicial = statusConferencia.recebimento === 'received' && statusConferencia.boxesCount
      ? Math.min(totalCaixasEnviadas, statusConferencia.boxesCount)
      : totalCaixasEnviadas;
    setQuantidadeCaixasRecebidas(qtdInicial);
    setModalCaixaAberto(true);
  };

  useEffect(() => {
    if (searchParams.get('caixas') === '1' && selectedUnitId && totalCaixasEnviadas > 0) {
      abrirModalConferenciaCaixas();
    }
  }, [searchParams, selectedUnitId, totalCaixasEnviadas]);

  const confirmarRecebimentoCaixas = async () => {
    if (!selectedUnitId) return;
    const qtd = Math.max(0, Math.min(totalCaixasEnviadas, quantidadeCaixasRecebidas));
    const datasRefOriginais = eventoComStatusCaixa
      ? parseStatusCaixa(eventoComStatusCaixa.box_status).refDates
      : [];
    const refSuffix = datasRefOriginais.length > 0 ? `|ref:${datasRefOriginais.join(',')}` : '';

    setSubmittingCaixaRecebimento(true);
    setError(null);
    try {
      if (qtd > 0) {
        const statusRecebido = `sent|received|boxes:${qtd}${refSuffix}`;
        await amostrasCreateBatch({
          unit_id: selectedUnitId,
          send_date: conferenceDate || isoToday(),
          event_type: 'received',
          barcodes: ['__BOX__'],
          box_status: statusRecebido,
        });

        const textoObs = `Confirmação de recebimento: ${qtd} caixa(s) recebido(s) no lote (total declarado pela unidade: ${totalCaixasEnviadas}).`;
        const itemObs: ObservacaoSessao = {
          id: crypto.randomUUID(),
          texto: textoObs,
          autor: user?.full_name || user?.username || 'Matriz',
          criadoEm: new Date().toISOString(),
        };
        setObservationsByContext((prev) => ({
          ...prev,
          [contextoObservacao]: [itemObs, ...(prev[contextoObservacao] || [])],
        }));

        setFeedback(`Recebimento de ${qtd} caixa(s) confirmado com sucesso!`);
      } else {
        const statusNaoRecebido = `sent|not_received|boxes:${totalCaixasEnviadas}${refSuffix}`;
        await amostrasCreateBatch({
          unit_id: selectedUnitId,
          send_date: conferenceDate || isoToday(),
          event_type: 'received',
          barcodes: ['__BOX__'],
          box_status: statusNaoRecebido,
        });

        const textoObs = `Aviso de não recebimento: Lote com ${totalCaixasEnviadas} caixa(s) da unidade ${selectedUnit?.name || ''} marcado como NÃO RECEBIDO.`;
        const itemObs: ObservacaoSessao = {
          id: crypto.randomUUID(),
          texto: textoObs,
          autor: user?.full_name || user?.username || 'Matriz',
          criadoEm: new Date().toISOString(),
        };
        setObservationsByContext((prev) => ({
          ...prev,
          [contextoObservacao]: [itemObs, ...(prev[contextoObservacao] || [])],
        }));

        setFeedback(`Lote marcado como não recebido.`);
      }

      setModalCaixaAberto(false);
      await carregar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível confirmar o recebimento dos caixas.');
    } finally {
      setSubmittingCaixaRecebimento(false);
    }
  };

  const marcarCaixasNaoRecebidas = async () => {
    if (!selectedUnitId) return;
    const datasRefOriginais = eventoComStatusCaixa
      ? parseStatusCaixa(eventoComStatusCaixa.box_status).refDates
      : [];
    const refSuffix = datasRefOriginais.length > 0 ? `|ref:${datasRefOriginais.join(',')}` : '';

    setSubmittingCaixaRecebimento(true);
    setError(null);
    try {
      const statusNaoRecebido = `sent|not_received|boxes:${totalCaixasEnviadas}${refSuffix}`;

      await amostrasCreateBatch({
        unit_id: selectedUnitId,
        send_date: conferenceDate || isoToday(),
        event_type: 'received',
        barcodes: ['__BOX__'],
        box_status: statusNaoRecebido,
      });

      const textoObs = `Aviso de não recebimento: Lote com ${totalCaixasEnviadas} caixa(s) da unidade ${selectedUnit?.name || ''} marcado como NÃO RECEBIDO.`;
      const itemObs: ObservacaoSessao = {
        id: crypto.randomUUID(),
        texto: textoObs,
        autor: user?.full_name || user?.username || 'Matriz',
        criadoEm: new Date().toISOString(),
      };
      setObservationsByContext((prev) => ({
        ...prev,
        [contextoObservacao]: [itemObs, ...(prev[contextoObservacao] || [])],
      }));

      setFeedback(`Lote da unidade ${selectedUnit?.name || ''} marcado como não recebido.`);
      setModalCaixaAberto(false);
      await carregar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível registrar o não recebimento dos caixas.');
    } finally {
      setSubmittingCaixaRecebimento(false);
    }
  };

  const adicionarCodigoAoRascunho = (barcode: string) => {
    const atual = normalizarCodigos(receivedCodesText);
    if (atual.includes(barcode)) return;
    setReceivedCodesText((prev) => `${prev.trim() ? `${prev.trim()}\n` : ''}${barcode}`);
  };

  const confirmarExclusaoAmostra = async () => {
    if (!samplePendingDelete) return;

    setDeletingSample(true);
    setError(null);
    try {
      const response = await amostrasDeleteSample({
        unit_id: samplePendingDelete.unitId,
        barcode: samplePendingDelete.barcode,
        send_date: samplePendingDelete.sendDate,
      });

      if (!response.deleted) {
        setError('Nenhum registro dessa amostra foi encontrado para exclusão.');
        return;
      }

      setFeedback(`A amostra ${samplePendingDelete.barcode} foi excluída com sucesso.`);
      setSamplePendingDelete(null);
      await carregar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir a amostra selecionada.');
    } finally {
      setDeletingSample(false);
    }
  };

  const registrarRecebidos = async () => {
    if (!selectedUnitId || codigosRecebidos.length === 0) return;

    setRegisteringReceived(true);
    setError(null);
    try {
      await amostrasCreateBatch({
        unit_id: selectedUnitId,
        send_date: conferenceDate || isoToday(),
        event_type: 'received',
        barcodes: codigosRecebidos,
      });
      setReceivedCodesText('');
      await carregar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível registrar os recebimentos.');
    } finally {
      setRegisteringReceived(false);
    }
  };

  const adicionarObservacao = () => {
    const texto = String(observationDraft || '').trim();
    if (!texto) return;

    const item: ObservacaoSessao = {
      id: crypto.randomUUID(),
      texto,
      autor: user?.full_name || user?.username || 'Equipe',
      criadoEm: new Date().toISOString(),
    };

    setObservationsByContext((prev) => ({
      ...prev,
      [contextoObservacao]: [item, ...(prev[contextoObservacao] || [])],
    }));
    setObservationDraft('');
  };

  const amostrasEnviadasNoLote = useMemo(() => {
    if (!selectedUnitId) return [];
    return conferenceEvents.filter(
      (e) => e.event_type === 'sent' && e.barcode && e.barcode !== '__BOX__'
    );
  }, [conferenceEvents, selectedUnitId]);

  const codigosEnviadosNoLote = useMemo(() => {
    return Array.from(new Set(amostrasEnviadasNoLote.map((e) => String(e.barcode).trim()).filter(Boolean)));
  }, [amostrasEnviadasNoLote]);

  const novosCodigosDigitados = useMemo(() => {
    return normalizarCodigos(novosCodigosText);
  }, [novosCodigosText]);

  const codigosForaPadraoNovos = useMemo(
    () =>
      novosCodigosDigitados.filter((codigo) => {
        const limpo = String(codigo || '').trim();
        return (
          Boolean(limpo) &&
          limpo !== '__BOX__' &&
          !validarCodigoEtiquetaColeta(limpo, configColeta).valido
        );
      }),
    [novosCodigosDigitados, configColeta]
  );

  const descricaoPadraoColeta = useMemo(
    () => descreverPadraoColeta(configColeta),
    [configColeta]
  );

  const codigosJaExistentesDigitados = useMemo(() => {
    const setExistentes = new Set(codigosEnviadosNoLote);
    return novosCodigosDigitados.filter((c) => setExistentes.has(c));
  }, [novosCodigosDigitados, codigosEnviadosNoLote]);

  const codigosEfetivosNovos = useMemo(() => {
    const setExistentes = new Set(codigosEnviadosNoLote);
    return novosCodigosDigitados.filter((c) => !setExistentes.has(c));
  }, [novosCodigosDigitados, codigosEnviadosNoLote]);

  const abrirModalEditarLote = () => {
    setErroEdicaoLote(null);
    setNovosCodigosText('');
    setModalEditarLoteAberto(true);
  };

  const salvarNovasAmostrasNoLote = async () => {
    if (!selectedUnitId) {
      setErroEdicaoLote('Selecione uma unidade para adicionar amostras.');
      return;
    }

    if (codigosEfetivosNovos.length === 0) {
      if (codigosJaExistentesDigitados.length > 0) {
        setErroEdicaoLote('Todos os códigos informados já constam cadastrados neste lote.');
      } else {
        setErroEdicaoLote('Informe ao menos um novo código de barras para adicionar ao lote.');
      }
      return;
    }

    if (codigosForaPadraoNovos.length > 0) {
      setErroEdicaoLote(
        formatarMensagemCodigoForaPadrao(codigosForaPadraoNovos, configColeta)
      );
      return;
    }

    setSubmittingNovasAmostras(true);
    setErroEdicaoLote(null);

    try {
      const batchIdExistente =
        eventoComStatusCaixa?.batch_id ||
        conferenceEvents.find((e) => e.event_type === 'sent' && e.batch_id)?.batch_id ||
        `lote_${selectedUnitId}_${conferenceDate || isoToday()}`;

      await amostrasCreateBatch({
        unit_id: selectedUnitId,
        send_date: conferenceDate || isoToday(),
        event_type: 'sent',
        barcodes: codigosEfetivosNovos,
        batch_id: batchIdExistente,
        is_append: true,
        allow_append: true,
      });

      // Integrar todas as amostras do lote (anteriores + novas, preservando duplicidades/tubos) com a Triagem de Coletas (/app/coleta)
      try {
        const todosCodigosDoLote = [
          ...amostrasEnviadasNoLote.map((e) => String(e.barcode || '').trim()).filter(Boolean),
          ...codigosEfetivosNovos,
        ];
        await registrarLoteAmostrasParaColeta({
          batchId: batchIdExistente,
          unidadeNome: selectedUnit?.name || 'Unidade',
          unidadeId: String(selectedUnitId),
          usuarioNome: user?.full_name?.trim() || user?.username?.trim() || session?.nome?.trim() || undefined,
          dataEnvio: conferenceDate || isoToday(),
          codigosBarras: todosCodigosDoLote,
        });
      } catch (coletaErr) {
        console.warn('Erro ao integrar amostras adicionadas no histórico com Triagem de Coletas:', coletaErr);
      }

      const qtdAdicionada = codigosEfetivosNovos.length;
      const textoObs = `Edição do lote: +${qtdAdicionada} nova(s) amostra(s) adicionada(s) ao lote de ${formatarDataBr(conferenceDate || isoToday())}.`;
      const itemObs: ObservacaoSessao = {
        id: crypto.randomUUID(),
        texto: textoObs,
        autor: user?.full_name || user?.username || 'Unidade',
        criadoEm: new Date().toISOString(),
      };

      setObservationsByContext((prev) => ({
        ...prev,
        [contextoObservacao]: [itemObs, ...(prev[contextoObservacao] || [])],
      }));

      setFeedback(`${qtdAdicionada} nova(s) amostra(s) adicionada(s) com sucesso ao lote!`);
      setModalEditarLoteAberto(false);
      setNovosCodigosText('');
      await carregar();
    } catch (e) {
      setErroEdicaoLote(e instanceof Error ? e.message : 'Não foi possível adicionar novas amostras ao lote.');
    } finally {
      setSubmittingNovasAmostras(false);
    }
  };

  const podeEnviarMesmoDia = useMemo(() => {
    const roleSessao = String(session?.role || '').toLowerCase();
    if (roleSessao === 'gestor' || roleSessao === 'admin') return true;
    if (user) {
      const role = String(user.role || '').toLowerCase();
      if (role === 'gestor' || role === 'admin') return true;
      return Boolean(user.permissions?.canSendSameDayBox);
    }
    return Boolean((session as any)?.permissions?.canSendSameDayBox);
  }, [session, user]);

  const dataOntem = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }, []);

  const dataMaximaPermitida = podeEnviarMesmoDia ? isoToday() : dataOntem;

  const datasCaixasJaEnviados = useMemo(() => {
    const set = new Set<string>();
    for (const e of events) {
      if (e.event_type !== 'sent' || !e.box_status) continue;
      if (selectedUnitId && String(e.unit_id || '') !== String(selectedUnitId)) continue;
      const tokens = String(e.box_status).split('|').map((t) => t.trim());
      // Só conta como caixa já enviado se o status for efetivamente 'sent' (ignora 'not_sent')
      if (!tokens.includes('sent')) continue;
      const refToken = tokens.find((t) => t.startsWith('ref:') || t.startsWith('dates:'));
      if (refToken) {
        const dates = refToken.split(':')[1].split(',').filter(Boolean);
        for (const d of dates) {
          if (d.trim()) set.add(d.trim());
        }
      } else if (e.send_date) {
        set.add(String(e.send_date).trim());
      }
    }
    return set;
  }, [events, selectedUnitId]);

  const abrirModalAdicionarCaixa = () => {
    setErroAdicionarCaixa(null);
    const padrao = podeEnviarMesmoDia ? isoToday() : dataOntem;
    setDataRefNovoCaixa(padrao);
    setModalAdicionarCaixaAberto(true);
  };

  const abrirReimpressaoEtiqueta = () => {
    const eventoRef =
      eventoComStatusCaixa ||
      conferenceEvents.find((e) => e.event_type === 'sent' && String(e.unit_id || '') === String(selectedUnitId)) ||
      conferenceEvents.find((e) => e.event_type === 'sent');

    let horaEnvio = eventoRef?.send_time;
    if (!horaEnvio && eventoRef?.event_timestamp) {
      const dt = new Date(eventoRef.event_timestamp);
      if (!Number.isNaN(dt.getTime())) {
        horaEnvio = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      } else {
        horaEnvio = String(eventoRef.event_timestamp).slice(11, 16);
      }
    }

    const dadosEtiqueta: DadosEtiquetaLote = {
      unidadeNome: selectedUnit?.name || eventoRef?.unit_name || 'Unidade',
      dataEnvio: conferenceDate || isoToday(),
      horaEnvio,
      qtdAmostras: amostrasEnviadasNoLote.length,
      boxStatusEnvio: statusCaixa.envio === 'sent' ? 'sent' : 'not_sent',
      boxQuantity: totalCaixasEnviadas,
      boxRefDates: statusCaixa.refDates,
      loteId: eventoRef?.batch_id || `lote_${selectedUnitId}_${conferenceDate || isoToday()}`,
      usuarioNome: eventoRef?.user_name || user?.full_name || user?.username,
      temperaturaEnvio: eventoRef?.send_temperature || null,
    };

    setDadosEtiquetaImpressao(dadosEtiqueta);
    setModalImpressaoAberto(true);
  };

  const handleAdicionarCaixaNoLote = async () => {
    if (!selectedUnitId) return;
    const dataEscolhida = String(dataRefNovoCaixa || '').trim();
    if (!dataEscolhida) {
      setErroAdicionarCaixa('Informe a data referente ao caixa.');
      return;
    }
    if (dataEscolhida > isoToday()) {
      setErroAdicionarCaixa(`A data ${formatarDataBr(dataEscolhida)} é futura. O envio de caixas é restrito até a data de hoje.`);
      return;
    }
    if (!podeEnviarMesmoDia && dataEscolhida >= isoToday()) {
      setErroAdicionarCaixa(`O seu usuário não possui permissão para enviar caixa referente ao mesmo dia (${formatarDataBr(dataEscolhida)}). Selecione apenas dias anteriores.`);
      return;
    }
    if (datasCaixasJaEnviados.has(dataEscolhida) || statusCaixa.refDates.includes(dataEscolhida)) {
      setErroAdicionarCaixa(`O caixa referente à data ${formatarDataBr(dataEscolhida)} já foi enviado anteriormente por esta unidade. Não é permitido repetir o envio de caixas.`);
      return;
    }

    setAdicionandoCaixa(true);
    setErroAdicionarCaixa(null);
    setError(null);
    try {
      const novaQtdCaixas = statusCaixa.envio === 'sent' ? totalCaixasEnviadas + 1 : 1;
      const novasRefDates = Array.from(new Set([...(statusCaixa.refDates || []), dataEscolhida])).sort((a, b) =>
        b.localeCompare(a)
      );
      const refSuffix = novasRefDates.length > 0 ? `|ref:${novasRefDates.join(',')}` : '';
      const batchIdExistente =
        eventoComStatusCaixa?.batch_id ||
        conferenceEvents.find((e) => e.event_type === 'sent' && e.batch_id)?.batch_id ||
        `lote_${selectedUnitId}_${conferenceDate || isoToday()}`;

      await amostrasCreateBatch({
        unit_id: selectedUnitId,
        send_date: conferenceDate || isoToday(),
        event_type: 'sent',
        barcodes: ['__BOX__'],
        box_status: `sent|boxes:${novaQtdCaixas}${refSuffix}`,
        batch_id: batchIdExistente,
        is_append: true,
        allow_append: true,
      });

      setModalAdicionarCaixaAberto(false);
      setFeedback(`Caixa referente a ${formatarDataBr(dataEscolhida)} adicionado com sucesso! Total neste envio: ${novaQtdCaixas} caixa(s).`);

      const agora = new Date();
      const horaLocal = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
      const dadosEtiqueta: DadosEtiquetaLote = {
        unidadeNome: selectedUnit?.name || 'Unidade',
        dataEnvio: conferenceDate || isoToday(),
        horaEnvio: horaLocal,
        qtdAmostras: amostrasEnviadasNoLote.length,
        boxStatusEnvio: 'sent',
        boxQuantity: novaQtdCaixas,
        boxRefDates: novasRefDates,
        loteId: batchIdExistente,
        usuarioNome: user?.full_name || user?.username,
      };
      setDadosEtiquetaImpressao(dadosEtiqueta);
      setModalImpressaoAberto(true);
      imprimirEtiquetaLote50x25(dadosEtiqueta);

      await carregar();
    } catch (e) {
      setErroAdicionarCaixa(e instanceof Error ? e.message : 'Não foi possível adicionar mais um caixa.');
    } finally {
      setAdicionandoCaixa(false);
    }
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-5 text-sm text-zinc-600 shadow-sm">
        {loading ? 'Carregando histórico de envios...' : error || 'Não foi possível carregar o módulo de histórico.'}
      </div>
    );
  }

  const capacidades = resolverCapacidadesAmostras(session, user);
  const metaEnvio = obterMetaStatusCaixa(statusCaixa.envio, 'envio', {
    boxesCount: totalCaixasEnviadas,
    refDates: statusCaixa.refDates,
  });

  const tituloStatusCaixa =
    statusCaixa.envio === 'not_sent'
      ? 'Caixa não enviado'
      : statusCaixa.envio === 'sent'
        ? totalCaixasEnviadas > 1
          ? `${totalCaixasEnviadas} caixas enviados`
          : 'Caixa enviado'
        : 'Status do caixa';

  return (
    <AmostrasShell title="Histórico de Envios" user={user}>
      {feedback ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 shadow-sm">{feedback}</div> : null}
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}

      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#4F46E5]">
              <ClipboardCheck className="h-4 w-4" />
              Conferência de Envios
            </div>
            <p className="mt-2 text-sm text-gray-600">
              Data: <span className="font-medium text-gray-900">{formatarDataBr(conferenceDate || isoToday())}</span>
              {' '} - Unidade: <span className="font-medium text-gray-900">{selectedUnit?.name || 'Todas'}</span>
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Data</label>
              <input
                type="date"
                value={conferenceDate || isoToday()}
                onChange={(e) => setConferenceDate(e.target.value)}
                className="w-full min-w-[180px] rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition-all focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <button
              type="button"
              onClick={() => void carregar()}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-xl bg-[#4F46E5] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#4338CA] disabled:opacity-60"
            >
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              Atualizar
            </button>

            {!fromUnidadeSlug &&
              String(session?.role || '').toLowerCase() !== 'unidade' &&
              String(user?.role || '').toLowerCase() !== 'unidade' && (
                <Link
                  to="/app/coleta"
                  className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 shadow-xs gap-2"
                  title="Ir para Triagem de Amostras com leitor de código de barras"
                >
                  <Scan className="h-4 w-4" />
                  Triagem de Amostras
                </Link>
              )}
          </div>
        </div>

        {datasRecentes.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {datasRecentes.map((item) => {
              const active = item.send_date === (conferenceDate || isoToday());
              return (
                <button
                  key={item.send_date}
                  type="button"
                  onClick={() => setConferenceDate(item.send_date)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-[#4F46E5] bg-[#EEF2FF] text-[#4338CA]'
                      : 'border-[#E5E7EB] bg-white text-gray-600 hover:border-[#C7D2FE] hover:text-[#4338CA]'
                  }`}
                >
                  {formatarDataBr(item.send_date)} · {item.count}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="mt-5 rounded-2xl border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ECECEC] text-zinc-600">
              <ClipboardCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">{tituloStatusCaixa}</p>
              <p className="mt-1 text-xs text-gray-500">
                Indica se o caixa foi enviado nesta data. Você também pode adicionar mais caixas ou editar o lote.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${metaEnvio.className}`}>
                  {metaEnvio.label}
                </span>
                {capacidades.podeRegistrarAmostras ? (
                  <>
                    <button
                      type="button"
                      onClick={abrirModalEditarLote}
                      className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50 hover:border-indigo-400 active:scale-95 cursor-pointer shadow-2xs"
                      title="Adicionar novas amostras a este lote já cadastrado"
                    >
                      <Pencil className="h-3.5 w-3.5 text-indigo-600" />
                      Editar Lote / Adicionar Amostras
                    </button>
                    <button
                      type="button"
                      onClick={abrirModalAdicionarCaixa}
                      disabled={adicionandoCaixa}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 hover:border-emerald-400 active:scale-95 disabled:opacity-50 cursor-pointer shadow-2xs"
                      title="Adicionar mais um caixa físico ao envio desta data"
                    >
                      <Plus className="h-3.5 w-3.5 text-emerald-600" />
                      Adicionar Caixa
                    </button>
                  </>
                ) : null}
                {(statusCaixa.envio === 'sent' || codigosEnviadosNoLote.length > 0) ? (
                  <button
                    type="button"
                    onClick={abrirReimpressaoEtiqueta}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 hover:border-zinc-400 active:scale-95 cursor-pointer shadow-2xs"
                    title="Visualizar e reimprimir a etiqueta 50x25mm deste envio"
                  >
                    <Printer className="h-3.5 w-3.5 text-zinc-600" />
                    Reimprimir Etiqueta
                  </button>
                ) : null}
                {capacidades.podeControlarRecebimento && statusCaixa.envio === 'sent' ? (
                  <button
                    type="button"
                    onClick={abrirModalConferenciaCaixas}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer shadow-2xs ${
                      totalRecebidas === totalCaixasEnviadas && totalCaixasEnviadas > 0 && houveConferencia
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : totalRecebidas > 0
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                        : 'border-amber-300 bg-amber-500 text-white hover:bg-amber-600'
                    }`}
                  >
                    <Package className="h-3.5 w-3.5" />
                    {totalRecebidas === totalCaixasEnviadas && totalCaixasEnviadas > 0 && houveConferencia
                      ? 'Caixas Confirmados (Revisar)'
                      : totalRecebidas > 0
                      ? 'Revisar Caixas Recebidos'
                      : houveConferencia
                      ? 'Revisar Recebimento de Caixas'
                      : 'Confirmar Recebimento de Caixas'}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {capacidades.podeControlarRecebimento ? (
          <div className="mt-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <ClipboardCheck className="h-4 w-4 text-[#4F46E5]" />
              Registro de Recebimento
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[280px_1fr]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-600">Unidade</label>
                  {unidadeSelecionadaComStatus ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        obterMetaStatusUnidade(unidadeSelecionadaComStatus.status).badgeClass
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          obterMetaStatusUnidade(unidadeSelecionadaComStatus.status).dotClass
                        }`}
                      />
                      {obterMetaStatusUnidade(unidadeSelecionadaComStatus.status).label}
                    </span>
                  ) : null}
                </div>
                <select
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  disabled={String(user.role || '').trim().toLowerCase() === 'unidade'}
                  className={`w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition-all focus:ring-2 ${
                    unidadeSelecionadaComStatus
                      ? obterMetaStatusUnidade(unidadeSelecionadaComStatus.status).selectBorderClass
                      : 'border-[#6366F1] focus:ring-[#6366F1]/20'
                  }`}
                >
                  {unidadesComStatus.map((unit) => {
                    const meta = obterMetaStatusUnidade(unit.status);
                    const isSemEnvio = unit.status === 'sem_envio';
                    const isPendente = unit.status === 'pendente';
                    const isConferido = unit.status === 'conferido';

                    return (
                      <option
                        key={unit.id}
                        value={unit.id}
                        disabled={isSemEnvio}
                        className={
                          isSemEnvio
                            ? 'text-zinc-400 bg-zinc-100'
                            : isPendente
                              ? 'text-amber-800 bg-amber-50 font-medium'
                              : 'text-emerald-800 bg-emerald-50 font-medium'
                        }
                      >
                        {isSemEnvio
                          ? `⚪ ${unit.name} (Sem envios)`
                          : isPendente
                            ? `🟡 ${unit.name} (Pendente${unit.sentCount > 0 ? ` - ${unit.sentCount} itens` : ''})`
                            : `🟢 ${unit.name} (Conferido${unit.receivedCount > 0 ? ` - ${unit.receivedCount} itens` : ''})`}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-3">
                <label className="text-xs font-medium text-zinc-600">Códigos Recebidos</label>
                <textarea
                  value={receivedCodesText}
                  onChange={(e) => setReceivedCodesText(e.target.value)}
                  placeholder="Cole ou escaneie os códigos recebidos aqui (um por linha)..."
                  className="min-h-[92px] w-full rounded-xl border border-[#D1D5DB] px-3 py-2.5 text-sm text-zinc-900 outline-none transition-all focus:border-[#6366F1] focus:ring-1 focus:ring-[#6366F1]"
                />
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs text-zinc-500">{codigosRecebidos.length} código(s) preparado(s) para conferência.</div>
                  <button
                    type="button"
                    onClick={registrarRecebidos}
                    disabled={registeringReceived || !selectedUnitId || codigosRecebidos.length === 0}
                    className="inline-flex min-w-[220px] items-center justify-center rounded-lg bg-[#635BFF] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5548F3] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {registeringReceived ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Registrar Recebidos
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-[#E5E7EB] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-500">Tabela de Conferência</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
              {resumoStatus.confirmed} Conferido
            </span>
            <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-semibold text-[#B45309]">
              {resumoStatus.pending} Pendente
            </span>
            <span className="inline-flex items-center rounded-full bg-[#FEE2E2] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626]">
              {resumoStatus.extra} Divergente
            </span>
            {capacidades.podeRegistrarAmostras ? (
              <button
                type="button"
                onClick={abrirModalEditarLote}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 hover:text-indigo-900 hover:border-indigo-300 active:scale-95 cursor-pointer shadow-2xs ml-1"
                title="Editar este lote e adicionar novas amostras"
              >
                <Plus className="h-3.5 w-3.5 text-indigo-600" />
                Adicionar Amostras ao Lote
              </button>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto">
          {!isMobile ? (
            <table className="min-w-full">
            <thead className="bg-[#F3F4F6]">
              <tr>
                <th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">Unidade</th>
                <th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">Código</th>
                <th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">Enviados</th>
                <th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">Recebidos</th>
                <th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">Responsável</th>
                <th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">Status</th>
                <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">Ações</th>
              </tr>
            </thead>
            <tbody>
              {linhasConferencia.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center">
                    {statusCaixa.envio === 'sent' || (unidadeSelecionadaComStatus && unidadeSelecionadaComStatus.caixaEnviada) ? (
                      <div className="flex flex-col items-center justify-center space-y-2 max-w-md mx-auto">
                        <div className="p-3 rounded-2xl bg-indigo-50 text-[#635BFF]">
                          <Package className="w-6 h-6" />
                        </div>
                        <p className="font-bold text-gray-900 text-sm">
                          Envio de Caixa(s) Físico(s) ({totalCaixasEnviadas} {totalCaixasEnviadas > 1 ? 'caixas' : 'caixa'})
                        </p>
                        <p className="text-xs text-gray-500">
                          Esta unidade registrou o envio de {totalCaixasEnviadas} {totalCaixasEnviadas > 1 ? 'caixas' : 'caixa'}
                          {statusCaixa.refDates && statusCaixa.refDates.length > 0 ? (
                            <>
                              {' '}referente(s) ao dia{' '}
                              <strong className="text-gray-700">
                                {statusCaixa.refDates.map(formatarDataBr).join(', ')}
                              </strong>
                            </>
                          ) : null}{' '}
                          sem amostras biológicas com código de barras.
                        </p>
                        {capacidades.podeRegistrarAmostras ? (
                          <button
                            type="button"
                            onClick={abrirModalEditarLote}
                            className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#4338CA] active:scale-95 cursor-pointer shadow-xs"
                          >
                            <Plus className="h-4 w-4" />
                            Adicionar Amostras a este Lote
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <p className="text-sm text-gray-500">
                          Nenhum registro de amostra encontrado para a data e unidade selecionadas.
                        </p>
                        {capacidades.podeRegistrarAmostras ? (
                          <button
                            type="button"
                            onClick={abrirModalEditarLote}
                            className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#4338CA] active:scale-95 cursor-pointer shadow-xs"
                          >
                            <Plus className="h-4 w-4" />
                            Cadastrar / Adicionar Amostras no Lote
                          </button>
                        ) : null}
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                linhasConferencia.map((linha) => {
                  const metaLinha = obterMetaLinha(linha.status, linha.diferenca);

                  return (
                    <tr key={`${linha.unitId}-${linha.barcode}`} className={`border-t border-[#E5E7EB] ${metaLinha.rowClassName}`}>
                      <td className="px-5 py-4 text-sm text-gray-700">{linha.unitName}</td>
                      <td className="px-5 py-4 text-sm font-medium text-gray-900">{linha.barcode}</td>
                      <td className="px-5 py-4 text-sm text-gray-700">{linha.sentCount}</td>
                      <td className="px-5 py-4 text-sm text-gray-700">{linha.receivedCount}</td>
                      <td className="px-5 py-4 text-sm text-gray-700">{linha.responsavel}</td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${metaLinha.badgeClassName}`}>
                          {metaLinha.label}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          {capacidades.podeControlarRecebimento ? (
                            <button
                              type="button"
                              onClick={() => adicionarCodigoAoRascunho(linha.barcode)}
                              className="rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-[#6366F1] hover:text-[#4F46E5] active:scale-95 cursor-pointer"
                            >
                              + Recebido
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              setSamplePendingDelete({
                                unitId: linha.unitId,
                                unitName: linha.unitName,
                                barcode: linha.barcode,
                                sendDate: conferenceDate || isoToday(),
                              })
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#FECACA] bg-white text-[#DC2626] transition hover:bg-[#FEF2F2]"
                            title="Excluir amostra da conferência"
                            aria-label={`Excluir amostra ${linha.barcode} da conferência`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          ) : (
          /* Cards de Conferência para Mobile (< 768px) */
          <div className="divide-y divide-gray-100 p-3 space-y-3">
            {linhasConferencia.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-500">
                {statusCaixa.envio === 'sent' || (unidadeSelecionadaComStatus && unidadeSelecionadaComStatus.caixaEnviada)
                  ? `Envio de Caixa(s) Físico(s) (${totalCaixasEnviadas} cx) sem códigos de barras.`
                  : 'Nenhum registro de amostra encontrado.'}
              </div>
            ) : (
              linhasConferencia.map((linha) => {
                const metaLinha = obterMetaLinha(linha.status, linha.diferenca);

                return (
                  <div
                    key={`mobile-conf-${linha.unitId}-${linha.barcode}`}
                    className={`rounded-2xl border p-3.5 shadow-2xs space-y-3 ${metaLinha.rowClassName || 'bg-white border-gray-200'}`}
                  >
                    {/* Header do Card */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-xs text-gray-900 bg-white border border-gray-200 px-2 py-0.5 rounded-md shadow-2xs">
                        {linha.barcode}
                      </span>
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${metaLinha.badgeClassName}`}>
                        {metaLinha.label}
                      </span>
                    </div>

                    {/* Unidade e Responsável */}
                    <div className="grid grid-cols-2 gap-2 text-xs bg-gray-50/70 p-2.5 rounded-xl border border-gray-100">
                      <div>
                        <span className="text-[10px] font-bold text-gray-400 uppercase block">Unidade</span>
                        <span className="font-semibold text-gray-700 truncate block">{linha.unitName}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-gray-400 uppercase block">Responsável</span>
                        <span className="font-medium text-gray-700 truncate block">{linha.responsavel || '-'}</span>
                      </div>
                    </div>

                    {/* Quantidades e Ações */}
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-3 text-xs">
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block">Env.</span>
                          <span className="font-bold text-gray-800">{linha.sentCount}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold block">Rec.</span>
                          <span className="font-bold text-gray-800">{linha.receivedCount}</span>
                        </div>
                        {linha.diferenca !== 0 && (
                          <div>
                            <span className="text-[10px] text-gray-400 font-bold block">Dif.</span>
                            <span className="font-bold text-rose-600">{linha.diferenca}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {capacidades.podeControlarRecebimento ? (
                          <button
                            type="button"
                            onClick={() => adicionarCodigoAoRascunho(linha.barcode)}
                            className="min-h-[44px] px-3 py-2 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold text-zinc-700 hover:border-[#6366F1] hover:text-[#4F46E5] active:scale-95 transition cursor-pointer shadow-2xs flex items-center gap-1"
                          >
                            + Recebido
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() =>
                            setSamplePendingDelete({
                              unitId: linha.unitId,
                              unitName: linha.unitName,
                              barcode: linha.barcode,
                              sendDate: conferenceDate || isoToday(),
                            })
                          }
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEF2F2] active:scale-95 transition shadow-2xs"
                          title="Excluir amostra"
                          aria-label={`Excluir amostra ${linha.barcode}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          <MessageSquareText className="h-4 w-4 text-[#4F46E5]" />
          Observações e Comentários
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1fr_280px]">
          <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#FAFAFA] px-4 py-5">
            {observacoes.length === 0 ? (
              <div className="flex min-h-[92px] items-center justify-center text-center text-xs text-gray-500">
                Nenhum comentário registrado para esta unidade nesta data.
              </div>
            ) : (
              <div className="space-y-3">
                {observacoes.map((item) => (
                  <div key={item.id} className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-3">
                    <p className="text-sm text-gray-700">{item.texto}</p>
                    <p className="mt-2 text-[11px] text-gray-400">
                      {item.autor} · {formatarDataHoraBr(item.criadoEm)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4">
            <div className="text-xs font-medium text-gray-600">Adicionar nova observação</div>
            <textarea
              value={observationDraft}
              onChange={(e) => setObservationDraft(e.target.value)}
              placeholder="Escreva sua observação..."
              className="mt-3 min-h-[92px] w-full rounded-xl border border-[#D1D5DB] bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition-all focus:border-[#6366F1] focus:ring-1 focus:ring-[#6366F1]"
            />
            <button
              type="button"
              onClick={adicionarObservacao}
              disabled={!String(observationDraft || '').trim()}
              className="mt-3 inline-flex w-full items-center justify-center rounded-lg bg-[#6B7280] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4B5563] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Enviar Comentário
            </button>
          </div>
        </div>
      </section>

      <AlertDialog open={Boolean(samplePendingDelete)} onOpenChange={(open) => (!open && !deletingSample ? setSamplePendingDelete(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esta amostra?</AlertDialogTitle>
            <AlertDialogDescription>
              Confirme se deseja excluir a amostra <strong>{samplePendingDelete?.barcode || '-'}</strong> da unidade{' '}
              <strong>{samplePendingDelete?.unitName || '-'}</strong> na data{' '}
              <strong>{formatarDataBr(samplePendingDelete?.sendDate || '')}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingSample}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmarExclusaoAmostra();
              }}
              disabled={deletingSample}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {deletingSample ? 'Excluindo...' : 'Confirmar exclusão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={modalCaixaAberto} onOpenChange={setModalCaixaAberto}>
        <DialogContent className="sm:max-w-lg p-0 overflow-hidden border-zinc-200 shadow-2xl rounded-2xl">
          <div className="bg-gradient-to-r from-indigo-600 to-indigo-700 px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur-xs">
                <Package className="h-6 w-6" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Confirmação de Recebimento de Caixas
                </DialogTitle>
                <DialogDescription className="text-xs text-indigo-100 mt-0.5">
                  Unidade: <span className="font-semibold text-white">{selectedUnit?.name || 'Unidade'}</span> · Lote do dia: {formatarDataBr(conferenceDate || isoToday())}
                </DialogDescription>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-5 max-h-[65vh] overflow-y-auto">
            {/* Resumo do envio do lote */}
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-indigo-900">Resumo do Lote Enviado</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                  <Boxes className="h-3.5 w-3.5" />
                  {totalCaixasEnviadas} {totalCaixasEnviadas > 1 ? 'caixas declaradas' : 'caixa declarada'}
                </span>
              </div>
              <p className="text-xs text-indigo-700">
                A unidade informou o envio de <strong>{totalCaixasEnviadas} {totalCaixasEnviadas > 1 ? 'caixas' : 'caixa'}</strong> para este lote.
              </p>
            </div>

            {/* Controle de Quantidade Recebida */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider">
                Quantidade de Caixas Recebidas pela Matriz
              </label>

              <div className="flex items-center justify-center gap-3 bg-zinc-50 border border-zinc-200 rounded-2xl p-4">
                <button
                  type="button"
                  onClick={() => setQuantidadeCaixasRecebidas((prev) => Math.max(0, prev - 1))}
                  disabled={quantidadeCaixasRecebidas <= 0}
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-300 bg-white text-xl font-bold text-zinc-700 hover:bg-zinc-100 active:scale-95 transition cursor-pointer shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Diminuir quantidade de caixas"
                >
                  <Minus className="h-5 w-5" />
                </button>

                <div className="flex flex-col items-center">
                  <input
                    type="number"
                    min="0"
                    max={totalCaixasEnviadas}
                    value={quantidadeCaixasRecebidas}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      const safeVal = Number.isNaN(val) ? 0 : Math.max(0, Math.min(totalCaixasEnviadas, val));
                      setQuantidadeCaixasRecebidas(safeVal);
                    }}
                    className="w-24 text-center text-3xl font-extrabold text-indigo-700 bg-white border border-indigo-200 rounded-xl py-2 outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  <span className="text-[11px] font-semibold text-zinc-500 mt-1">
                    {quantidadeCaixasRecebidas === 1 ? 'caixa recebido' : 'caixas recebidos'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setQuantidadeCaixasRecebidas((prev) => Math.min(totalCaixasEnviadas, prev + 1))}
                  disabled={quantidadeCaixasRecebidas >= totalCaixasEnviadas}
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-300 bg-white text-xl font-bold text-zinc-700 hover:bg-zinc-100 active:scale-95 transition cursor-pointer shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Aumentar quantidade de caixas"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>

              <p className="text-[11px] text-zinc-500 text-center">
                A quantidade recebida é limitada ao total informado no envio (máx: {totalCaixasEnviadas} {totalCaixasEnviadas === 1 ? 'caixa' : 'caixas'}).
              </p>

              {/* Botões rápidos */}
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQuantidadeCaixasRecebidas(totalCaixasEnviadas)}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                >
                  Confirmar Total ({totalCaixasEnviadas})
                </button>
                <button
                  type="button"
                  onClick={() => setQuantidadeCaixasRecebidas(0)}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                >
                  Zerar (0)
                </button>
              </div>
            </div>

            {/* Aviso visual do status a ser registrado */}
            {quantidadeCaixasRecebidas === totalCaixasEnviadas && totalCaixasEnviadas > 0 ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-xs text-emerald-900 flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                <span>
                  Lote completo: <strong>{quantidadeCaixasRecebidas} caixa(s)</strong> serão confirmados como recebidos.
                </span>
              </div>
            ) : quantidadeCaixasRecebidas > 0 ? (
              <div className="rounded-xl border border-indigo-300 bg-indigo-50/80 p-3 text-xs text-indigo-900 flex items-center gap-2.5">
                <Package className="h-5 w-5 text-indigo-600 shrink-0" />
                <span>
                  Recebimento registrado: <strong>{quantidadeCaixasRecebidas} de {totalCaixasEnviadas} caixa(s)</strong> recebidos.
                </span>
              </div>
            ) : (
              <div className="rounded-xl border border-rose-300 bg-rose-50/80 p-3 text-xs text-rose-900 flex items-center gap-2.5">
                <XCircle className="h-5 w-5 text-rose-600 shrink-0" />
                <span>
                  Aviso: <strong>0 caixas recebidos</strong>. O lote será registrado como não recebido na matriz.
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="px-6 py-4 bg-zinc-50 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setModalCaixaAberto(false)}
              disabled={submittingCaixaRecebimento}
              className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
            >
              Conferir mais tarde
            </button>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={marcarCaixasNaoRecebidas}
                disabled={submittingCaixaRecebimento}
                className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submittingCaixaRecebimento ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="mr-1.5 h-3.5 w-3.5 text-rose-600" />
                )}
                Marcar como não recebido
              </button>
              <button
                type="button"
                onClick={confirmarRecebimentoCaixas}
                disabled={submittingCaixaRecebimento}
                className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
              >
                {submittingCaixaRecebimento ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                )}
                Confirmar Recebimento ({quantidadeCaixasRecebidas} caixa(s))
              </button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Edição de Lote: Adicionar Novas Amostras */}
      <Dialog open={modalEditarLoteAberto} onOpenChange={setModalEditarLoteAberto}>
        <DialogContent className="sm:max-w-lg p-0 overflow-hidden border-zinc-200 shadow-2xl rounded-2xl">
          <div className="bg-gradient-to-r from-indigo-600 to-indigo-700 px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur-xs">
                <Pencil className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Editar Lote: Adicionar Novas Amostras
                </DialogTitle>
                <DialogDescription className="text-xs text-indigo-100 mt-0.5">
                  Unidade: <span className="font-semibold text-white">{selectedUnit?.name || 'Unidade'}</span> · Data do Lote: {formatarDataBr(conferenceDate || isoToday())}
                </DialogDescription>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
            {/* Informações atuais do lote */}
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-indigo-950">Status do Lote Cadastrado</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                  <Boxes className="h-3.5 w-3.5" />
                  {amostrasEnviadasNoLote.length} {amostrasEnviadasNoLote.length === 1 ? 'amostra já cadastrada' : 'amostras já cadastradas'}
                </span>
              </div>
              <p className="text-xs text-indigo-800">
                Você pode adicionar novas amostras a este lote já enviado. Elas serão incorporadas ao envio do dia{' '}
                <strong>{formatarDataBr(conferenceDate || isoToday())}</strong> e ficarão disponíveis imediatamente para conferência.
              </p>
            </div>

            {erroEdicaoLote ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {erroEdicaoLote}
              </div>
            ) : null}

            {/* Inserção de novos códigos */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-700 uppercase tracking-wider">
                  Novos Códigos de Barras
                </label>
                {novosCodigosDigitados.length > 0 ? (
                  <span className="text-[11px] font-semibold text-indigo-700">
                    {codigosEfetivosNovos.length} nova(s) para adicionar
                  </span>
                ) : null}
              </div>

              <textarea
                value={novosCodigosText}
                onChange={(e) => {
                  setNovosCodigosText(e.target.value);
                  if (erroEdicaoLote) setErroEdicaoLote(null);
                }}
                placeholder="Cole ou escaneie os novos códigos de barras aqui (um por linha)..."
                rows={5}
                className={`w-full rounded-xl border p-3 text-sm outline-none transition ${
                  codigosForaPadraoNovos.length > 0
                    ? 'border-red-500 bg-red-50/40 text-red-700 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                    : 'border-zinc-300 text-zinc-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
                }`}
              />

              {codigosForaPadraoNovos.length > 0 ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 space-y-1">
                  <p className="font-semibold">
                    Código fora do padrão ({descricaoPadraoColeta}). Bipe novamente:
                  </p>
                  <p className="font-mono font-bold text-red-600 break-all">
                    {codigosForaPadraoNovos.join(', ')}
                  </p>
                </div>
              ) : null}

              {codigosJaExistentesDigitados.length > 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">
                    Aviso de duplicidade ({codigosJaExistentesDigitados.length}):
                  </p>
                  <p className="text-[11px] text-amber-800">
                    O(s) código(s) <strong className="font-mono">{codigosJaExistentesDigitados.slice(0, 5).join(', ')}{codigosJaExistentesDigitados.length > 5 ? '...' : ''}</strong> já está(ão) no lote e não será(ão) duplicado(s).
                  </p>
                </div>
              ) : null}

              <p className="text-[11px] text-zinc-500">
                Dica: Digite, escaneie com leitor de código de barras ou cole uma lista de códigos (um por linha).
              </p>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 bg-zinc-50 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setModalEditarLoteAberto(false);
                setNovosCodigosText('');
                setErroEdicaoLote(null);
              }}
              disabled={submittingNovasAmostras}
              className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvarNovasAmostrasNoLote}
              disabled={submittingNovasAmostras || codigosEfetivosNovos.length === 0}
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
            >
              {submittingNovasAmostras ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-1.5 h-4 w-4" />
              )}
              {codigosEfetivosNovos.length > 0
                ? `Adicionar ${codigosEfetivosNovos.length} Amostra(s) ao Lote`
                : 'Adicionar Amostras ao Lote'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal para Adicionar Caixa (informando data referente ao caixa, sem repetir envios) */}
      <Dialog open={modalAdicionarCaixaAberto} onOpenChange={setModalAdicionarCaixaAberto}>
        <DialogContent className="sm:max-w-md p-0 overflow-hidden border-zinc-200 shadow-2xl rounded-2xl">
          <div className="bg-gradient-to-r from-emerald-600 to-teal-700 px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur-xs">
                <Package className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Adicionar Caixa ao Envio
                </DialogTitle>
                <DialogDescription className="text-xs text-emerald-100 mt-0.5">
                  Unidade: <span className="font-semibold text-white">{selectedUnit?.name || 'Unidade'}</span> · Lote de {formatarDataBr(conferenceDate || isoToday())}
                </DialogDescription>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-4">
            {erroAdicionarCaixa ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {erroAdicionarCaixa}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-700 uppercase tracking-wider">
                Data referente a este caixa
              </label>
              <input
                type="date"
                value={dataRefNovoCaixa}
                max={dataMaximaPermitida}
                onChange={(e) => {
                  setErroAdicionarCaixa(null);
                  setDataRefNovoCaixa(e.target.value);
                }}
                className="w-full rounded-xl border border-zinc-300 px-3 py-2.5 text-sm text-zinc-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
              {!podeEnviarMesmoDia && dataRefNovoCaixa >= isoToday() ? (
                <p className="text-[11px] font-semibold text-amber-700">
                  ⚠️ Você não possui permissão para enviar caixa referente ao mesmo dia ({formatarDataBr(dataRefNovoCaixa)}). Selecione apenas dias anteriores.
                </p>
              ) : dataRefNovoCaixa && (datasCaixasJaEnviados.has(dataRefNovoCaixa) || statusCaixa.refDates.includes(dataRefNovoCaixa)) ? (
                <p className="text-[11px] font-semibold text-rose-700">
                  ⚠️ O caixa referente à data {formatarDataBr(dataRefNovoCaixa)} já foi enviado anteriormente. Não é permitido repetir o envio de caixas.
                </p>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  {podeEnviarMesmoDia
                    ? 'Permissão liberada para envio de caixa do mesmo dia ou dias anteriores (sem repetir datas já enviadas).'
                    : 'Selecione uma data anterior a hoje que ainda não tenha sido enviada.'}
                </p>
              )}
            </div>

            {statusCaixa.refDates.length > 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1.5">
                <p className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider">
                  Caixas já registrados neste lote ({totalCaixasEnviadas})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {statusCaixa.refDates.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                    >
                      {formatarDataBr(d)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <DialogFooter className="px-6 py-4 bg-zinc-50 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setModalAdicionarCaixaAberto(false);
                setErroAdicionarCaixa(null);
              }}
              disabled={adicionandoCaixa}
              className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleAdicionarCaixaNoLote}
              disabled={
                adicionandoCaixa ||
                !dataRefNovoCaixa ||
                dataRefNovoCaixa > isoToday() ||
                (!podeEnviarMesmoDia && dataRefNovoCaixa >= isoToday()) ||
                datasCaixasJaEnviados.has(dataRefNovoCaixa) ||
                statusCaixa.refDates.includes(dataRefNovoCaixa)
              }
              className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
            >
              {adicionandoCaixa ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-1.5 h-4 w-4" />
              )}
              Confirmar Caixa
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Impressão da Etiqueta (50x25mm) ao Adicionar Caixa */}
      {modalImpressaoAberto && dadosEtiquetaImpressao ? (
        <div
          data-testid="modal-impressao-etiqueta-historico"
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Impressão da Etiqueta do Lote"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-zinc-200 animate-in zoom-in-95 duration-200 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Impressão da Etiqueta do Caixa
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Etiqueta térmica de 50x25mm para identificação da remessa
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalImpressaoAberto(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                aria-label="Fechar janela de impressão"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Novo caixa registrado! A impressão da etiqueta foi acionada.</span>
            </div>

            <EtiquetaLote50x25Preview
              dados={dadosEtiquetaImpressao}
              onImprimir={() => imprimirEtiquetaLote50x25(dadosEtiquetaImpressao)}
              mostrarBotao={false}
            />

            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-xs text-zinc-700 grid grid-cols-2 gap-2">
              <div>
                <span className="text-zinc-500 block text-[11px]">Unidade:</span>
                <span className="font-bold text-zinc-900">{dadosEtiquetaImpressao.unidadeNome}</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[11px]">Data / Hora:</span>
                <span className="font-bold text-zinc-900">
                  {formatarDataEtiqueta(dadosEtiquetaImpressao.dataEnvio)} {dadosEtiquetaImpressao.horaEnvio || ''}
                </span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[11px]">Amostras:</span>
                <span className="font-bold text-zinc-900">{dadosEtiquetaImpressao.qtdAmostras} código(s)</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[11px]">Status da Caixa:</span>
                <span className="font-bold text-zinc-900">
                  Enviado ({dadosEtiquetaImpressao.boxQuantity || 1} cx)
                </span>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setModalImpressaoAberto(false)}
                className="px-4 py-2.5 rounded-xl border border-zinc-300 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
              >
                Concluir
              </button>
              <button
                type="button"
                onClick={() => imprimirEtiquetaLote50x25(dadosEtiquetaImpressao)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-sm transition cursor-pointer flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Etiqueta (50x25)</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AmostrasShell>
  );
}
