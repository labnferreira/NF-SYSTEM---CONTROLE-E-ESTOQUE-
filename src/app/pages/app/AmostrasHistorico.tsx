import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CheckCircle2, ClipboardCheck, Loader2, MessageSquareText, Package, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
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
    const qtd = extra?.boxesCount && extra.boxesCount > 1 ? `${extra.boxesCount} caixas enviadas` : 'Caixa enviada';
    const ref = extra?.refDates && extra.refDates.length > 0 ? ` (Ref: ${extra.refDates.map(formatarDataBr).join(', ')})` : '';
    return {
      label: `${qtd}${ref}`,
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    };
  }

  if (tipo === 'envio' && token === 'not_sent') {
    return {
      label: 'Caixa não enviada',
      className: 'border-zinc-200 bg-zinc-100 text-zinc-700',
    };
  }

  if (tipo === 'recebimento' && token === 'received') {
    return {
      label: 'Recebida',
      className: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    };
  }

  if (tipo === 'recebimento' && token === 'not_received') {
    return {
      label: 'Não recebida',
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

export default function AmostrasHistorico() {
  const session = getSession();
  const [searchParams] = useSearchParams();
  const dataFromUrl = searchParams.get('data') || '';

  const [user, setUser] = useState<AmostrasUser | null>(null);
  const [units, setUnits] = useState<AmostrasUnit[]>([]);
  const [sendDates, setSendDates] = useState<AmostrasSendDateCount[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);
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
  const [caixasCheckState, setCaixasCheckState] = useState<Record<number, boolean>>({});
  const [submittingCaixaRecebimento, setSubmittingCaixaRecebimento] = useState(false);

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
      const [me, datas, unidades, eventos] = await Promise.all([
        amostrasMe(),
        amostrasListSendDates(),
        amostrasListUnits(),
        amostrasListEvents({ start_date: targetDate, end_date: targetDate }),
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

      setUser(me);
      setUnits(unitsVisiveis);
      setSendDates(datasOrdenadas);
      setEvents(Array.isArray(eventos) ? eventos : []);
      setSelectedUnitId((current) => {
        if (roleAtual === 'unidade' && me?.unit_id) return String(me.unit_id);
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

  const unidadesComStatus = useMemo<UnidadeComStatus[]>(() => {
    return units.map((unit) => {
      const unitEvents = events.filter((e) => String(e.unit_id || '') === String(unit.id));
      const sentEvents = unitEvents.filter((e) => e.event_type === 'sent');
      const receivedEvents = unitEvents.filter((e) => e.event_type === 'received');
      const sentCount = sentEvents.length;
      const receivedCount = receivedEvents.length;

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

      const conferido = sentCount > 0 ? receivedCount >= sentCount : caixaRecebida;

      return {
        id: unit.id,
        name: unit.name,
        code: unit.code,
        status: conferido ? 'conferido' : 'pendente',
        sentCount,
        receivedCount,
        caixaEnviada,
        caixaRecebida,
      };
    });
  }, [units, events]);

  const unidadeSelecionadaComStatus = useMemo(
    () => unidadesComStatus.find((u) => String(u.id) === String(selectedUnitId)) || null,
    [unidadesComStatus, selectedUnitId],
  );

  useEffect(() => {
    if (unidadesComStatus.length === 0) return;
    const unidadeAtual = unidadesComStatus.find((u) => String(u.id) === String(selectedUnitId));
    if (!unidadeAtual || unidadeAtual.status === 'sem_envio') {
      const primeiraComEnvio = unidadesComStatus.find((u) => u.status !== 'sem_envio');
      if (primeiraComEnvio) {
        setSelectedUnitId(primeiraComEnvio.id);
      }
    }
  }, [unidadesComStatus, selectedUnitId]);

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
        responsavelPadrao: string;
        responsavelRecebimento: string;
      }
    >();

    for (const event of conferenceEvents) {
      const barcode = String(event.barcode || '').trim();
      if (!barcode) continue;

      const unitId = String(event.unit_id || selectedUnitId || '').trim();
      const key = `${unitId}::${barcode}`;
      const current = map.get(key) || {
        unitId,
        unitName: String(event.unit_name || selectedUnit?.name || '-').trim() || '-',
        barcode,
        sentCount: 0,
        receivedCount: 0,
        responsavelPadrao: '',
        responsavelRecebimento: '',
      };

      if (event.event_type === 'sent') current.sentCount += 1;
      if (event.event_type === 'received') current.receivedCount += 1;

      if (event.user_name) current.responsavelPadrao = String(event.user_name);
      if (event.event_type === 'received' && event.user_name) {
        current.responsavelRecebimento = String(event.user_name);
      }

      map.set(key, current);
    }

    return Array.from(map.values())
      .map<LinhaConferencia>((item) => {
        const diferenca = Math.abs(item.sentCount - item.receivedCount);
        const status: LinhaConferencia['status'] =
          item.sentCount === item.receivedCount ? 'confirmed' : item.sentCount > item.receivedCount ? 'pending' : 'extra';

        return {
          unitId: item.unitId,
          unitName: item.unitName,
          barcode: item.barcode,
          sentCount: item.sentCount,
          receivedCount: item.receivedCount,
          responsavel: item.responsavelRecebimento || item.responsavelPadrao || '-',
          status,
          diferenca,
        };
      })
      .sort((a, b) => {
        if (orderMap[a.status] !== orderMap[b.status]) return orderMap[a.status] - orderMap[b.status];
        return a.barcode.localeCompare(b.barcode);
      });
  }, [conferenceEvents, selectedUnit?.name, selectedUnitId]);

  const resumoStatus = useMemo(
    () =>
      linhasConferencia.reduce(
        (acc, item) => {
          if (item.status === 'confirmed') acc.confirmed += 1;
          if (item.status === 'pending') acc.pending += 1;
          if (item.status === 'extra') acc.extra += 1;
          return acc;
        },
        { confirmed: 0, pending: 0, extra: 0 },
      ),
    [linhasConferencia],
  );

  const eventoComStatusCaixa = useMemo(
    () => conferenceEvents.find((event) => String(event.box_status || '').trim()),
    [conferenceEvents],
  );

  const statusCaixa = useMemo(
    () => parseStatusCaixa(eventoComStatusCaixa?.box_status),
    [eventoComStatusCaixa],
  );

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

    if (unidadeAtual?.status === 'pendente' && !unidadesComModalVisto[chaveContexto]) {
      const total = statusCaixa.boxesCount || 1;
      const checks: Record<number, boolean> = {};
      for (let i = 0; i < total; i++) {
        checks[i] = true;
      }
      setCaixasCheckState(checks);
      setModalCaixaAberto(true);
      setUnidadesComModalVisto((prev) => ({ ...prev, [chaveContexto]: true }));
    }
  }, [selectedUnitId, unidadesComStatus, statusCaixa.boxesCount, conferenceDate, user, unidadesComModalVisto]);

  const abrirModalConferenciaCaixas = () => {
    const total = statusCaixa.boxesCount || 1;
    const checks: Record<number, boolean> = {};
    for (let i = 0; i < total; i++) {
      checks[i] = true;
    }
    setCaixasCheckState(checks);
    setModalCaixaAberto(true);
  };

  const confirmarRecebimentoCaixas = async () => {
    if (!selectedUnitId) return;
    const totalCaixas = statusCaixa.boxesCount || 1;
    const caixasRecebidasIndices = Object.entries(caixasCheckState)
      .filter(([, checked]) => Boolean(checked))
      .map(([idx]) => parseInt(idx, 10));
    const totalRecebidas = caixasRecebidasIndices.length;

    if (totalRecebidas === 0) {
      setError('Selecione ao menos uma caixa para confirmar o recebimento ou cancele.');
      return;
    }

    setSubmittingCaixaRecebimento(true);
    setError(null);
    try {
      const statusRecebido = totalRecebidas === totalCaixas 
        ? 'sent|received' 
        : `sent|partial_received:${totalRecebidas}/${totalCaixas}`;

      const barcodesPendentes = linhasConferencia
        .filter((l) => l.status === 'pending' || l.sentCount > l.receivedCount)
        .map((l) => l.barcode);

      await amostrasCreateBatch({
        unit_id: selectedUnitId,
        send_date: conferenceDate || isoToday(),
        event_type: 'received',
        barcodes: barcodesPendentes,
        box_status: statusRecebido,
      });

      const textoObs = `Confirmação de recebimento: ${totalRecebidas} de ${totalCaixas} caixa(s) recebida(s) pela matriz.`;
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

      setFeedback(`Recebimento de ${totalRecebidas} caixa(s) da unidade ${selectedUnit?.name || ''} confirmado com sucesso!`);
      setModalCaixaAberto(false);
      await carregar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível confirmar o recebimento das caixas.');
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

  if (!user) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-5 text-sm text-zinc-600 shadow-sm">
        {loading ? 'Carregando histórico de envios...' : error || 'Não foi possível carregar o módulo de histórico.'}
      </div>
    );
  }

  const capacidades = resolverCapacidadesAmostras(session, user);
  const metaEnvio = obterMetaStatusCaixa(statusCaixa.envio, 'envio', {
    boxesCount: statusCaixa.boxesCount,
    refDates: statusCaixa.refDates,
  });
  const metaRecebimento = obterMetaStatusCaixa(statusCaixa.recebimento, 'recebimento');
  const tituloStatusCaixa =
    statusCaixa.envio === 'not_sent'
      ? 'Caixa não enviada'
      : statusCaixa.envio === 'sent'
        ? statusCaixa.boxesCount > 1
          ? `${statusCaixa.boxesCount} caixas enviadas`
          : 'Caixa enviada'
        : 'Status da caixa';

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
                A leitura abaixo respeita a separação atual entre envio da caixa e fluxo de recebimento.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${metaEnvio.className}`}>
                  {metaEnvio.label}
                </span>
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${metaRecebimento.className}`}>
                  {metaRecebimento.label}
                </span>
                {capacidades.podeControlarRecebimento && statusCaixa.envio === 'sent' ? (
                  <button
                    type="button"
                    onClick={abrirModalConferenciaCaixas}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer shadow-2xs ${
                      statusCaixa.recebimento === 'received'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-amber-300 bg-amber-500 text-white hover:bg-amber-600'
                    }`}
                  >
                    <Package className="h-3.5 w-3.5" />
                    {statusCaixa.recebimento === 'received' ? 'Revisar Caixas Recebidas' : 'Confirmar Recebimento de Caixas'}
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
          </div>
        </div>

        <div className="overflow-x-auto">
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
                  <td colSpan={7} className="px-6 py-12 text-center text-sm text-gray-500">
                    Nenhum registro encontrado para a data e unidade selecionadas.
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
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#C7D2FE] bg-white text-[#4F46E5] transition hover:bg-[#EEF2FF]"
                              title="Adicionar código ao recebimento"
                              aria-label={`Adicionar código ${linha.barcode} ao recebimento`}
                            >
                              <Pencil className="h-4 w-4" />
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
              className="bg-red-600 hover:bg-red-700"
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
                  Unidade: <span className="font-semibold text-white">{selectedUnit?.name || 'Unidade'}</span> · Data: {formatarDataBr(conferenceDate || isoToday())}
                </DialogDescription>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-zinc-700">
                {statusCaixa.boxesCount > 1
                  ? `Esta unidade enviou ${statusCaixa.boxesCount} caixas. Verifique cada uma:`
                  : 'Esta unidade enviou 1 caixa. Confirme o recebimento:'}
              </div>
              {statusCaixa.boxesCount > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    const todos = Object.values(caixasCheckState).every(Boolean);
                    const novo: Record<number, boolean> = {};
                    for (let i = 0; i < (statusCaixa.boxesCount || 1); i++) {
                      novo[i] = !todos;
                    }
                    setCaixasCheckState(novo);
                  }}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800 transition cursor-pointer"
                >
                  {Object.values(caixasCheckState).every(Boolean) ? 'Desmarcar todas' : 'Marcar todas'}
                </button>
              ) : null}
            </div>

            {/* Lista de Caixas */}
            <div className="space-y-2.5">
              {Array.from({ length: Math.max(1, statusCaixa.boxesCount || 1) }).map((_, idx) => {
                const isChecked = Boolean(caixasCheckState[idx]);
                const dataRef = statusCaixa.refDates?.[idx] || null;

                return (
                  <label
                    key={idx}
                    className={`flex items-start gap-3.5 p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                      isChecked
                        ? 'border-emerald-300 bg-emerald-50/50 shadow-2xs'
                        : 'border-zinc-200 bg-white hover:bg-zinc-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => {
                        setCaixasCheckState((prev) => ({
                          ...prev,
                          [idx]: e.target.checked,
                        }));
                      }}
                      className="mt-0.5 h-4 w-4 rounded-sm border-zinc-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-zinc-900">
                          Caixa {idx + 1} {statusCaixa.boxesCount > 1 ? `de ${statusCaixa.boxesCount}` : ''}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            isChecked
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-zinc-100 text-zinc-600'
                          }`}
                        >
                          {isChecked ? 'Recebida' : 'Pendente'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-600 mt-1">
                        Referente a: <span className="font-medium text-zinc-900">{dataRef ? formatarDataBr(dataRef) : formatarDataBr(conferenceDate || isoToday())}</span>
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start gap-2">
              <span className="text-sm">ℹ️</span>
              <span>
                Ao confirmar o recebimento, o status da caixa será atualizado na matriz para esta unidade.
              </span>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 bg-zinc-50 border-t border-zinc-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
            <button
              type="button"
              onClick={() => setModalCaixaAberto(false)}
              disabled={submittingCaixaRecebimento}
              className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
            >
              Conferir mais tarde
            </button>
            <button
              type="button"
              onClick={confirmarRecebimentoCaixas}
              disabled={submittingCaixaRecebimento || Object.values(caixasCheckState).filter(Boolean).length === 0}
              className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
            >
              {submittingCaixaRecebimento ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
              Confirmar Recebimento ({Object.values(caixasCheckState).filter(Boolean).length} caixa(s))
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AmostrasShell>
  );
}
