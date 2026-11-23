import { useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  Loader2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from './ui/dialog';
import {
  amostrasCreateBatch,
  amostrasListEvents,
  amostrasListUnits,
  type AmostrasSampleEvent,
  type AmostrasUnit,
} from '../utils/amostrasApi';

export interface ModalConferenciaRecebimentoCaixasProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dataReferenciaIso?: string; // YYYY-MM-DD
  unidadePreselecionadaId?: string;
  usuarioNome?: string;
  onConfirmado?: (mensagem: string) => void;
  onAbrirRastreamento?: () => void;
}

const parseStatusCaixa = (status: string | null | undefined) => {
  const tokens = String(status || '')
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);

  const envioToken = tokens.find((item) => item.startsWith('sent') || item === 'not_sent') || '';
  const envio = envioToken.startsWith('sent') ? 'sent' : (envioToken === 'not_sent' ? 'not_sent' : '');
  const recebimento = tokens.find((item) => item === 'received' || item === 'not_received') || '';
  const boxesToken = tokens.find((item) => item.startsWith('boxes:')) || '';
  const boxesCount = boxesToken ? parseInt(boxesToken.replace('boxes:', ''), 10) || 0 : undefined;
  const refToken = tokens.find((item) => item.startsWith('ref:')) || '';
  const refDates = refToken
    ? refToken
        .replace('ref:', '')
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean)
    : [];

  const porToken = tokens.find((item) => item.startsWith('por:')) || '';
  let conferidoPor = '';
  if (porToken) {
    try {
      conferidoPor = decodeURIComponent(porToken.slice(4)).trim();
    } catch {
      conferidoPor = porToken.slice(4).trim();
    }
  }

  return { envio, recebimento, boxesCount, refDates, conferidoPor };
};

const formatarDataBr = (iso: string) => {
  const s = String(iso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [ano, mes, dia] = s.split('-');
    return `${dia}/${mes}/${ano}`;
  }
  return s || '-';
};

const isoHoje = () => new Date().toISOString().slice(0, 10);

export default function ModalConferenciaRecebimentoCaixas({
  open,
  onOpenChange,
  dataReferenciaIso,
  unidadePreselecionadaId,
  usuarioNome = 'Matriz',
  onConfirmado,
  onAbrirRastreamento,
}: ModalConferenciaRecebimentoCaixasProps) {
  const [dataConsulta, setDataConsulta] = useState<string>(dataReferenciaIso || isoHoje());
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [units, setUnits] = useState<AmostrasUnit[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<string>(unidadePreselecionadaId || '');
  const [quantidadeCaixasRecebidas, setQuantidadeCaixasRecebidas] = useState<number>(1);

  // Sincroniza data inicial quando o modal abre
  useEffect(() => {
    if (open) {
      const dataAlvo = dataReferenciaIso || isoHoje();
      setDataConsulta(dataAlvo);
      if (unidadePreselecionadaId) {
        setSelectedUnitId(unidadePreselecionadaId);
      }
      void carregarDados(dataAlvo, unidadePreselecionadaId);
    }
  }, [open, dataReferenciaIso, unidadePreselecionadaId]);

  const carregarDados = async (data: string, preselectUnitId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [listaUnidades, listaEventos] = await Promise.all([
        amostrasListUnits(),
        amostrasListEvents({ start_date: data, end_date: data }),
      ]);

      const unidadesValidas = Array.isArray(listaUnidades) ? listaUnidades : [];
      const eventosValidos = Array.isArray(listaEventos) ? listaEventos : [];

      setUnits(unidadesValidas);
      setEvents(eventosValidos);

      // Encontra as unidades com envio
      const unidadesEnviaram = unidadesValidas.filter((u) => {
        return eventosValidos.some((e) => {
          const { envio } = parseStatusCaixa(e.box_status);
          if (envio !== 'sent') return false;
          const eUnitId = String(e.unit_id || '').trim().toLowerCase();
          const eUnitName = String(e.unit_name || '').trim().toLowerCase();
          const uId = String(u.id || '').trim().toLowerCase();
          const uCode = String(u.code || '').trim().toLowerCase();
          const uName = String(u.name || '').trim().toLowerCase();
          return (
            (eUnitId && (eUnitId === uId || eUnitId === uCode || eUnitId === uName)) ||
            (eUnitName && (eUnitName === uName || eUnitName === uCode || eUnitName === uId))
          );
        });
      });

      const alvoId = preselectUnitId || selectedUnitId;
      if (alvoId && unidadesEnviaram.some((u) => String(u.id) === String(alvoId))) {
        setSelectedUnitId(alvoId);
      } else {
        setSelectedUnitId(unidadesEnviaram[0]?.id || '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar envios das unidades.');
    } finally {
      setLoading(false);
    }
  };

  // Eventos e caixas da unidade selecionada
  const eventosUnidade = useMemo(() => {
    if (!selectedUnitId) return [];
    return events.filter((e) => {
      if (String(e.unit_id) === String(selectedUnitId)) return true;
      const u = units.find((un) => String(un.id) === String(selectedUnitId));
      if (u) {
        const eUnitId = String(e.unit_id || '').trim().toLowerCase();
        const eUnitName = String(e.unit_name || '').trim().toLowerCase();
        const uId = String(u.id || '').trim().toLowerCase();
        const uCode = String(u.code || '').trim().toLowerCase();
        const uName = String(u.name || '').trim().toLowerCase();
        return (
          (eUnitId && (eUnitId === uId || eUnitId === uCode || eUnitId === uName)) ||
          (eUnitName && (eUnitName === uName || eUnitName === uCode || eUnitName === uId))
        );
      }
      return false;
    });
  }, [events, selectedUnitId, units]);

  const eventoCaixaEnviado = useMemo(() => {
    return eventosUnidade.find((e) => {
      const { envio } = parseStatusCaixa(e.box_status);
      return envio === 'sent';
    });
  }, [eventosUnidade]);

  const eventoCaixaRecebido = useMemo(() => {
    const recebidos = eventosUnidade.filter((e) => {
      const { recebimento } = parseStatusCaixa(e.box_status);
      return recebimento === 'received' || recebimento === 'not_received';
    });
    return recebidos.sort((a, b) =>
      String(b.event_timestamp || '').localeCompare(String(a.event_timestamp || ''))
    )[0];
  }, [eventosUnidade]);

  const nomeConferente = useMemo(() => {
    const doStatus = parseStatusCaixa(eventoCaixaRecebido?.box_status).conferidoPor;
    return doStatus || String(eventoCaixaRecebido?.user_name || '').trim();
  }, [eventoCaixaRecebido]);

  const tokenConferente = `|por:${encodeURIComponent(String(usuarioNome || 'Matriz').trim() || 'Matriz')}`;

  const statusCaixa = useMemo(() => {
    return parseStatusCaixa(eventoCaixaEnviado?.box_status);
  }, [eventoCaixaEnviado]);

  const statusRecebimento = useMemo(() => {
    return parseStatusCaixa(eventoCaixaRecebido?.box_status);
  }, [eventoCaixaRecebido]);

  const totalCaixasEnviadas = useMemo(() => {
    if (statusCaixa.envio !== 'sent') return 0;
    return statusCaixa.boxesCount && statusCaixa.boxesCount > 0 ? statusCaixa.boxesCount : 1;
  }, [statusCaixa]);

  // Lista exclusivamente as unidades que enviaram caixas na data da consulta
  const unidadesComEnvio = useMemo(() => {
    const encontradas: AmostrasUnit[] = [];
    const idsAdicionados = new Set<string>();

    for (const u of units) {
      const temEnvio = events.some((e) => {
        const { envio } = parseStatusCaixa(e.box_status);
        if (envio !== 'sent') return false;

        const eUnitId = String(e.unit_id || '').trim().toLowerCase();
        const eUnitName = String(e.unit_name || '').trim().toLowerCase();
        const uId = String(u.id || '').trim().toLowerCase();
        const uCode = String(u.code || '').trim().toLowerCase();
        const uName = String(u.name || '').trim().toLowerCase();

        return (
          (eUnitId && (eUnitId === uId || eUnitId === uCode || eUnitId === uName)) ||
          (eUnitName && (eUnitName === uName || eUnitName === uCode || eUnitName === uId))
        );
      });

      if (temEnvio && !idsAdicionados.has(String(u.id))) {
        encontradas.push(u);
        idsAdicionados.add(String(u.id));
      }
    }

    // Se houver algum evento com unit_name ou unit_id não presente no catálogo de units:
    for (const e of events) {
      const { envio } = parseStatusCaixa(e.box_status);
      if (envio !== 'sent') continue;

      const eUnitId = String(e.unit_id || '').trim();
      const eUnitName = String(e.unit_name || '').trim();
      if (!eUnitId && !eUnitName) continue;

      const jaExiste = encontradas.some(
        (u) =>
          (eUnitId && String(u.id).toLowerCase() === eUnitId.toLowerCase()) ||
          (eUnitName && u.name.toLowerCase() === eUnitName.toLowerCase())
      );

      if (!jaExiste) {
        const idFallback = eUnitId || `unit_fallback_${eUnitName}`;
        if (!idsAdicionados.has(idFallback)) {
          encontradas.push({
            id: idFallback,
            name: eUnitName || eUnitId,
            code: '',
            active: true,
          });
          idsAdicionados.add(idFallback);
        }
      }
    }

    return encontradas.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [units, events]);

  // Garante que a unidade selecionada seja sempre uma das que enviaram caixas
  useEffect(() => {
    if (unidadesComEnvio.length > 0) {
      const exists = unidadesComEnvio.some((u) => String(u.id) === String(selectedUnitId));
      if (!exists) {
        setSelectedUnitId(unidadesComEnvio[0].id);
      }
    } else {
      setSelectedUnitId('');
    }
  }, [unidadesComEnvio, selectedUnitId]);

  // Atualiza a quantidade recebida com base no envio ou histórico
  useEffect(() => {
    if (totalCaixasEnviadas > 0) {
      if (statusRecebimento.recebimento === 'received' && typeof statusRecebimento.boxesCount === 'number') {
        setQuantidadeCaixasRecebidas(Math.min(totalCaixasEnviadas, statusRecebimento.boxesCount));
      } else {
        setQuantidadeCaixasRecebidas(totalCaixasEnviadas);
      }
    } else {
      setQuantidadeCaixasRecebidas(0);
    }
  }, [selectedUnitId, totalCaixasEnviadas, statusRecebimento]);

  const unidadeSelecionada = useMemo(() => {
    return (
      unidadesComEnvio.find((u) => String(u.id) === String(selectedUnitId)) ||
      units.find((u) => String(u.id) === String(selectedUnitId))
    );
  }, [unidadesComEnvio, units, selectedUnitId]);

  const confirmarRecebimento = async () => {
    if (!selectedUnitId) return;
    const qtd = Math.max(0, Math.min(totalCaixasEnviadas, quantidadeCaixasRecebidas));
    const refSuffix =
      statusCaixa.refDates.length > 0 ? `|ref:${statusCaixa.refDates.join(',')}` : '';

    setSubmitting(true);
    setError(null);
    try {
      if (qtd > 0) {
        const statusRecebido = `sent|received|boxes:${qtd}${refSuffix}${tokenConferente}`;
        await amostrasCreateBatch({
          unit_id: selectedUnitId,
          send_date: dataConsulta,
          event_type: 'received',
          barcodes: ['__BOX__'],
          box_status: statusRecebido,
        });

        const msg = `Recebimento de ${qtd} caixa(s) da unidade ${unidadeSelecionada?.name || ''} confirmado com sucesso!`;
        onConfirmado?.(msg);
      } else {
        const statusNaoRecebido = `sent|not_received|boxes:${totalCaixasEnviadas}${refSuffix}${tokenConferente}`;
        await amostrasCreateBatch({
          unit_id: selectedUnitId,
          send_date: dataConsulta,
          event_type: 'received',
          barcodes: ['__BOX__'],
          box_status: statusNaoRecebido,
        });

        const msg = `Lote da unidade ${unidadeSelecionada?.name || ''} marcado como NÃO RECEBIDO.`;
        onConfirmado?.(msg);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('caixas_pendentes_atualizados'));
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível confirmar o recebimento dos caixas.');
    } finally {
      setSubmitting(false);
    }
  };

  const marcarNaoRecebido = async () => {
    if (!selectedUnitId) return;
    const refSuffix =
      statusCaixa.refDates.length > 0 ? `|ref:${statusCaixa.refDates.join(',')}` : '';

    setSubmitting(true);
    setError(null);
    try {
      const statusNaoRecebido = `sent|not_received|boxes:${totalCaixasEnviadas}${refSuffix}${tokenConferente}`;
      await amostrasCreateBatch({
        unit_id: selectedUnitId,
        send_date: dataConsulta,
        event_type: 'received',
        barcodes: ['__BOX__'],
        box_status: statusNaoRecebido,
      });

      const msg = `Lote da unidade ${unidadeSelecionada?.name || ''} marcado como NÃO RECEBIDO.`;
      onConfirmado?.(msg);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('caixas_pendentes_atualizados'));
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível registrar como não recebido.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full sm:max-w-xl max-h-[92vh] flex flex-col p-0 overflow-hidden border-zinc-200 shadow-2xl rounded-2xl">
        {/* Cabeçalho do Modal */}
        <div className="bg-gradient-to-r from-indigo-600 to-indigo-700 px-6 py-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur-xs">
                <Package className="h-6 w-6" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Confirmação de Recebimento de Caixas
                </DialogTitle>
                <DialogDescription className="text-xs text-indigo-100 mt-0.5">
                  Conferência física das caixas térmicas enviadas pelas filiais à Matriz
                </DialogDescription>
              </div>
            </div>

            {onAbrirRastreamento && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onAbrirRastreamento();
                }}
                className="flex items-center gap-1.5 text-xs font-bold bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 rounded-xl border border-white/20 transition cursor-pointer shrink-0 shadow-2xs"
                title="Rastrear envio e status de todas as caixas térmicas"
              >
                <Truck className="w-3.5 h-3.5 text-indigo-200" />
                Rastrear Envios
              </button>
            )}
          </div>
        </div>

        {/* Corpo do Modal */}
        <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2">
              <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Filtros rápidos: Data e Unidade */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-zinc-50 border border-zinc-200 rounded-xl p-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 uppercase tracking-wider mb-1">
                Data do Envio
              </label>
              <input
                type="date"
                value={dataConsulta}
                onChange={(e) => {
                  const d = e.target.value;
                  setDataConsulta(d);
                  void carregarDados(d);
                }}
                className="w-full text-xs font-semibold bg-white border border-zinc-300 rounded-lg px-2.5 py-1.5 text-zinc-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 uppercase tracking-wider mb-1">
                Unidade Remetente
              </label>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                disabled={unidadesComEnvio.length === 0}
                className="w-full text-xs font-semibold bg-white border border-zinc-300 rounded-lg px-2.5 py-1.5 text-zinc-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none disabled:bg-zinc-100 disabled:text-zinc-400 disabled:cursor-not-allowed"
              >
                {unidadesComEnvio.length === 0 ? (
                  <option value="" disabled>
                    Nenhuma unidade com envio nesta data
                  </option>
                ) : (
                  unidadesComEnvio.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="py-8 flex flex-col items-center justify-center text-zinc-500 text-xs gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
              <span>Consultando envios de caixas da unidade...</span>
            </div>
          ) : unidadesComEnvio.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center space-y-2">
              <p className="text-xs font-semibold text-amber-900">
                Nenhuma unidade enviou caixas térmicas em {formatarDataBr(dataConsulta)}.
              </p>
              <p className="text-[11px] text-amber-700">
                Verifique se as filiais registraram o envio de amostras ou ajuste a data acima para conferir os lotes enviados.
              </p>
            </div>
          ) : totalCaixasEnviadas === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center space-y-2">
              <p className="text-xs font-semibold text-amber-900">
                Nenhuma caixa térmica declarada para a unidade{' '}
                <strong>{unidadeSelecionada?.name || 'selecionada'}</strong> em {formatarDataBr(dataConsulta)}.
              </p>
              <p className="text-[11px] text-amber-700">
                Selecione outra unidade ou ajuste a data acima para conferir os lotes enviados.
              </p>
            </div>
          ) : (
            <>
              {/* Resumo do envio do lote */}
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-900">Resumo do Lote Declarado</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                    <Boxes className="h-3.5 w-3.5" />
                    {totalCaixasEnviadas} {totalCaixasEnviadas > 1 ? 'caixas declaradas' : 'caixa declarada'}
                  </span>
                </div>
                <p className="text-xs text-indigo-700">
                  A unidade <strong>{unidadeSelecionada?.name}</strong> informou o envio de{' '}
                  <strong>
                    {totalCaixasEnviadas} {totalCaixasEnviadas > 1 ? 'caixas' : 'caixa'}
                  </strong>
                  {statusCaixa.refDates.length > 0
                    ? ` (Ref: ${statusCaixa.refDates.map(formatarDataBr).join(', ')})`
                    : ''}
                  .
                </p>
                {statusRecebimento.recebimento === 'received' && (
                  <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 pt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Já conferido anteriormente ({statusRecebimento.boxesCount || totalCaixasEnviadas} caixa(s) confirmada(s)), por {nomeConferente || 'usuário não identificado'}.
                  </p>
                )}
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
                        const safeVal = Number.isNaN(val)
                          ? 0
                          : Math.max(0, Math.min(totalCaixasEnviadas, val));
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
                    onClick={() =>
                      setQuantidadeCaixasRecebidas((prev) =>
                        Math.min(totalCaixasEnviadas, prev + 1)
                      )
                    }
                    disabled={quantidadeCaixasRecebidas >= totalCaixasEnviadas}
                    className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-300 bg-white text-xl font-bold text-zinc-700 hover:bg-zinc-100 active:scale-95 transition cursor-pointer shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Aumentar quantidade de caixas"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>

                <p className="text-[11px] text-zinc-500 text-center">
                  Quantidade limitada ao total informado no envio (máx: {totalCaixasEnviadas}{' '}
                  {totalCaixasEnviadas === 1 ? 'caixa' : 'caixas'}).
                </p>

                {/* Botões de Ação Rápida */}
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

              {/* Status Visual */}
              {quantidadeCaixasRecebidas === totalCaixasEnviadas && totalCaixasEnviadas > 0 ? (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-xs text-emerald-900 flex items-center gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  <span>
                    Lote completo: <strong>{quantidadeCaixasRecebidas} caixa(s)</strong> serão confirmados como recebidos na Matriz.
                  </span>
                </div>
              ) : quantidadeCaixasRecebidas > 0 ? (
                <div className="rounded-xl border border-indigo-300 bg-indigo-50/80 p-3 text-xs text-indigo-900 flex items-center gap-2.5">
                  <Package className="h-5 w-5 text-indigo-600 shrink-0" />
                  <span>
                    Recebimento parcial: <strong>{quantidadeCaixasRecebidas} de {totalCaixasEnviadas} caixa(s)</strong> recebidos.
                  </span>
                </div>
              ) : (
                <div className="rounded-xl border border-rose-300 bg-rose-50/80 p-3 text-xs text-rose-900 flex items-center gap-2.5">
                  <XCircle className="h-5 w-5 text-rose-600 shrink-0" />
                  <span>
                    Aviso: <strong>0 caixas recebidos</strong>. O lote será registrado como não recebido.
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Rodapé do Modal */}
        <DialogFooter className="px-5 py-4 bg-zinc-50 border-t border-zinc-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className="w-full sm:w-auto rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
          >
            Fechar
          </button>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            {totalCaixasEnviadas > 0 && (
              <button
                type="button"
                onClick={marcarNaoRecebido}
                disabled={submitting}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="mr-1.5 h-3.5 w-3.5 text-rose-600" />
                )}
                Marcar como não recebido
              </button>
            )}
            <button
              type="button"
              onClick={confirmarRecebimento}
              disabled={submitting || totalCaixasEnviadas === 0}
              className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-md shadow-emerald-200"
            >
              {submitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
              )}
              Confirmar Recebimento ({quantidadeCaixasRecebidas} cx)
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

