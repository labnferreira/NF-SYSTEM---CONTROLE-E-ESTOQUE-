import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Loader2, MessageSquareText, Pencil, RefreshCw, Trash2 } from 'lucide-react';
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

  return {
    envio: tokens.find((item) => item === 'sent' || item === 'not_sent') || '',
    recebimento: tokens.find((item) => item === 'received' || item === 'not_received') || '',
  };
};

const obterMetaStatusCaixa = (token: string, tipo: 'envio' | 'recebimento') => {
  if (tipo === 'envio' && token === 'sent') {
    return {
      label: 'Caixa enviada',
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
  const [user, setUser] = useState<AmostrasUser | null>(null);
  const [units, setUnits] = useState<AmostrasUnit[]>([]);
  const [sendDates, setSendDates] = useState<AmostrasSendDateCount[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [registeringReceived, setRegisteringReceived] = useState(false);
  const [deletingSample, setDeletingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [conferenceDate, setConferenceDate] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [receivedCodesText, setReceivedCodesText] = useState('');
  const [observationDraft, setObservationDraft] = useState('');
  const [observationsByContext, setObservationsByContext] = useState<Record<string, ObservacaoSessao[]>>({});
  const [samplePendingDelete, setSamplePendingDelete] = useState<ExclusaoAmostraPendente | null>(null);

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
  const metaEnvio = obterMetaStatusCaixa(statusCaixa.envio, 'envio');
  const metaRecebimento = obterMetaStatusCaixa(statusCaixa.recebimento, 'recebimento');
  const tituloStatusCaixa =
    statusCaixa.envio === 'not_sent'
      ? 'Caixa não enviada'
      : statusCaixa.envio === 'sent'
        ? 'Caixa enviada'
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

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[240px_1fr]">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Unidade</label>
                <select
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  disabled={String(user.role || '').trim().toLowerCase() === 'unidade'}
                  className="w-full rounded-xl border border-[#6366F1] bg-white px-3 py-2.5 text-sm text-zinc-900 outline-none transition-all focus:ring-2 focus:ring-[#6366F1]/20"
                >
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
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
    </AmostrasShell>
  );
}
