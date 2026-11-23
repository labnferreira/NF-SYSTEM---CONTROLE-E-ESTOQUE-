import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  Loader2,
  MapPin,
  Package,
  PackageCheck,
  RefreshCw,
  Search,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  amostrasListEvents,
  amostrasListUnits,
  type AmostrasSampleEvent,
  type AmostrasUnit,
} from '../utils/amostrasApi';

export interface ModalRastreamentoEnvioCaixasProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dataReferenciaIso?: string; // YYYY-MM-DD
  onAbrirConferenciaUnidade?: (unidadeId: string, dataIso: string) => void;
}

export type StatusRastreamentoCaixa =
  | 'em_transito'
  | 'recebido_total'
  | 'recebido_parcial'
  | 'nao_recebido';

export interface ItemRastreamentoCaixa {
  id: string;
  batchId?: string;
  unitId: string;
  unitName: string;
  unitCode?: string;
  sendDate: string;
  sendTime?: string;
  remetenteNome: string;
  caixasEnviadas: number;
  caixasRecebidas?: number;
  refDates: string[];
  statusRastreamento: StatusRastreamentoCaixa;
  conferidoPor?: string;
  conferidoEmTimestamp?: string;
  totalAmostras: number;
  eventoEnvio: AmostrasSampleEvent;
  eventoRecebimento?: AmostrasSampleEvent;
}

const parseStatusCaixa = (status: string | null | undefined) => {
  const tokens = String(status || '')
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);

  const envioToken = tokens.find((item) => item.startsWith('sent') || item === 'not_sent') || '';
  const envio = envioToken.startsWith('sent') ? 'sent' : envioToken === 'not_sent' ? 'not_sent' : '';
  const recebimento = tokens.find(
    (item) => item === 'received' || item === 'not_received' || item === 'conferido' || item === 'checked'
  ) || '';
  const conferido = tokens.includes('checked') || tokens.includes('conferido');

  const boxesToken = tokens.find((t) => t.startsWith('boxes:') || t.startsWith('qtd:'));
  const boxesCount = boxesToken ? parseInt(boxesToken.split(':')[1], 10) : 1;

  const refToken = tokens.find((t) => t.startsWith('ref:') || t.startsWith('dates:'));
  const refDates = refToken
    ? refToken
        .split(':')[1]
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

  return {
    envio,
    recebimento,
    conferido,
    boxesCount: Number.isNaN(boxesCount) || boxesCount < 1 ? 1 : boxesCount,
    refDates,
    conferidoPor,
  };
};

const formatarDataBr = (iso: string) => {
  const s = String(iso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [ano, mes, dia] = s.split('-');
    return `${dia}/${mes}/${ano}`;
  }
  return s || '-';
};

const formatarHoraBr = (isoOrTime: string) => {
  if (!isoOrTime) return '';
  if (/^\d{2}:\d{2}/.test(isoOrTime)) {
    return isoOrTime.slice(0, 5);
  }
  try {
    const d = new Date(isoOrTime);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
  } catch {}
  return isoOrTime;
};

const isoHoje = () => new Date().toISOString().slice(0, 10);

export default function ModalRastreamentoEnvioCaixas({
  open,
  onOpenChange,
  dataReferenciaIso,
  onAbrirConferenciaUnidade,
}: ModalRastreamentoEnvioCaixasProps) {
  const [dataConsulta, setDataConsulta] = useState<string>(dataReferenciaIso || isoHoje());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [units, setUnits] = useState<AmostrasUnit[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);

  // Filtros internos
  const [busca, setBusca] = useState('');
  const [statusFiltro, setStatusFiltro] = useState<'todos' | StatusRastreamentoCaixa>('todos');
  const [unidadeFiltro, setUnidadeFiltro] = useState<string>('todas');

  useEffect(() => {
    if (open) {
      const d = dataReferenciaIso || isoHoje();
      setDataConsulta(d);
      void carregarDados(d);
    }
  }, [open, dataReferenciaIso]);

  const carregarDados = async (data: string) => {
    setLoading(true);
    setError(null);
    try {
      const [listaUnidades, listaEventos] = await Promise.all([
        amostrasListUnits(),
        amostrasListEvents({ start_date: data, end_date: data }),
      ]);
      setUnits(Array.isArray(listaUnidades) ? listaUnidades : []);
      setEvents(Array.isArray(listaEventos) ? listaEventos : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar eventos para rastreamento.');
    } finally {
      setLoading(false);
    }
  };

  // Consolidação dos dados de rastreamento por remessa / lote de caixas
  const itensRastreamento = useMemo<ItemRastreamentoCaixa[]>(() => {
    if (!events.length) return [];

    // Agrupa eventos por unidade e data/lote
    const grupos = new Map<string, AmostrasSampleEvent[]>();

    for (const ev of events) {
      const chave = ev.batch_id
        ? `batch:${ev.batch_id}`
        : `unit:${ev.unit_id || ev.unit_name}:${ev.send_date || dataConsulta}`;

      if (!grupos.has(chave)) {
        grupos.set(chave, []);
      }
      grupos.get(chave)!.push(ev);
    }

    const resultado: ItemRastreamentoCaixa[] = [];

    for (const [chave, evs] of grupos.entries()) {
      // Procura evento de envio
      const evsEnvio = evs.filter((e) => {
        if (e.event_type !== 'sent') return false;
        const { envio } = parseStatusCaixa(e.box_status);
        return envio === 'sent';
      });

      if (evsEnvio.length === 0) continue;

      // Evento de envio mais relevante
      const eventoEnvio = evsEnvio[0];
      const parsedEnvio = parseStatusCaixa(eventoEnvio.box_status);

      // Evento de recebimento (se houver)
      const evsRecebimento = evs.filter((e) => {
        if (e.event_type !== 'received') return false;
        const { recebimento } = parseStatusCaixa(e.box_status);
        return recebimento === 'received' || recebimento === 'not_received';
      });

      const eventoRecebimento = evsRecebimento.sort((a, b) =>
        String(b.event_timestamp || '').localeCompare(String(a.event_timestamp || ''))
      )[0];

      const parsedRecebimento = eventoRecebimento
        ? parseStatusCaixa(eventoRecebimento.box_status)
        : null;

      // Nome da unidade associada
      const unitObj = units.find(
        (u) =>
          String(u.id) === String(eventoEnvio.unit_id) ||
          (u.code && String(u.code).toLowerCase() === String(eventoEnvio.unit_id).toLowerCase()) ||
          u.name.toLowerCase() === String(eventoEnvio.unit_name || '').toLowerCase()
      );

      const unitName = unitObj?.name || eventoEnvio.unit_name || eventoEnvio.unit_id || 'Unidade';
      const unitId = unitObj?.id || String(eventoEnvio.unit_id || '');

      const caixasEnviadas = Math.max(1, parsedEnvio.boxesCount || 1);

      // Determinação de status
      let statusRastreamento: StatusRastreamentoCaixa = 'em_transito';
      let caixasRecebidas: number | undefined = undefined;

      if (parsedRecebimento) {
        if (parsedRecebimento.recebimento === 'not_received') {
          statusRastreamento = 'nao_recebido';
          caixasRecebidas = 0;
        } else if (parsedRecebimento.recebimento === 'received') {
          caixasRecebidas = typeof parsedRecebimento.boxesCount === 'number'
            ? parsedRecebimento.boxesCount
            : caixasEnviadas;

          if (caixasRecebidas >= caixasEnviadas) {
            statusRastreamento = 'recebido_total';
          } else if (caixasRecebidas > 0) {
            statusRastreamento = 'recebido_parcial';
          } else {
            statusRastreamento = 'nao_recebido';
          }
        }
      }

      // Amostras vinculadas (códigos de barras diferentes de __BOX__)
      const amostrasCodigos = new Set<string>();
      for (const e of evs) {
        if (e.barcode && e.barcode !== '__BOX__') {
          amostrasCodigos.add(e.barcode);
        }
      }

      const conferidoPor = parsedRecebimento?.conferidoPor || eventoRecebimento?.user_name || undefined;

      resultado.push({
        id: chave,
        batchId: eventoEnvio.batch_id || undefined,
        unitId,
        unitName,
        unitCode: unitObj?.code,
        sendDate: eventoEnvio.send_date || dataConsulta,
        sendTime: eventoEnvio.send_time || formatarHoraBr(eventoEnvio.event_timestamp),
        remetenteNome: eventoEnvio.user_name || 'Operador da Filial',
        caixasEnviadas,
        caixasRecebidas,
        refDates: parsedEnvio.refDates,
        statusRastreamento,
        conferidoPor,
        conferidoEmTimestamp: eventoRecebimento?.event_timestamp,
        totalAmostras: amostrasCodigos.size,
        eventoEnvio,
        eventoRecebimento,
      });
    }

    return resultado.sort((a, b) => a.unitName.localeCompare(b.unitName, 'pt-BR'));
  }, [events, units, dataConsulta]);

  // Filtros aplicados
  const itensFiltrados = useMemo(() => {
    return itensRastreamento.filter((item) => {
      // Filtro de status
      if (statusFiltro !== 'todos' && item.statusRastreamento !== statusFiltro) {
        return false;
      }
      // Filtro de unidade
      if (unidadeFiltro !== 'todas' && String(item.unitId) !== String(unidadeFiltro)) {
        return false;
      }
      // Busca textual
      if (busca.trim()) {
        const termo = busca.toLowerCase().trim();
        const matchNome = item.unitName.toLowerCase().includes(termo);
        const matchRemetente = item.remetenteNome.toLowerCase().includes(termo);
        const matchConferente = (item.conferidoPor || '').toLowerCase().includes(termo);
        const matchLote = (item.batchId || '').toLowerCase().includes(termo);
        if (!matchNome && !matchRemetente && !matchConferente && !matchLote) {
          return false;
        }
      }
      return true;
    });
  }, [itensRastreamento, statusFiltro, unidadeFiltro, busca]);

  // Contadores para métricas rápidas
  const metricas = useMemo(() => {
    let totalCaixas = 0;
    let emTransito = 0;
    let recebidas = 0;
    let divergencias = 0;

    for (const it of itensRastreamento) {
      totalCaixas += it.caixasEnviadas;
      if (it.statusRastreamento === 'em_transito') {
        emTransito += it.caixasEnviadas;
      } else if (it.statusRastreamento === 'recebido_total') {
        recebidas += it.caixasRecebidas || it.caixasEnviadas;
      } else if (it.statusRastreamento === 'recebido_parcial') {
        divergencias += (it.caixasEnviadas - (it.caixasRecebidas || 0));
        recebidas += (it.caixasRecebidas || 0);
      } else if (it.statusRastreamento === 'nao_recebido') {
        divergencias += it.caixasEnviadas;
      }
    }

    return {
      totalRemessas: itensRastreamento.length,
      totalCaixas,
      emTransito,
      recebidas,
      divergencias,
    };
  }, [itensRastreamento]);

  const renderBadgeStatus = (status: StatusRastreamentoCaixa, enviadas: number, recebidas?: number) => {
    switch (status) {
      case 'em_transito':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
            <Truck className="w-3.5 h-3.5 text-amber-700 animate-pulse" />
            Em Trânsito para a Matriz
          </span>
        );
      case 'recebido_total':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
            Recebido na Matriz ({recebidas ?? enviadas}/{enviadas})
          </span>
        );
      case 'recebido_parcial':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-900 border border-indigo-300">
            <AlertTriangle className="w-3.5 h-3.5 text-indigo-700" />
            Recebido Parcial ({recebidas}/{enviadas} caixas)
          </span>
        );
      case 'nao_recebido':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-900 border border-rose-300">
            <XCircle className="w-3.5 h-3.5 text-rose-700" />
            Não Recebido na Matriz
          </span>
        );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full sm:max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden border-zinc-200 shadow-2xl rounded-2xl">
        {/* Cabeçalho do Rastreamento */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-6 py-5 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 backdrop-blur-xs">
                <Truck className="h-6 w-6 text-indigo-300" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
                  Rastreamento de Envio de Caixas
                  <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-white/10 text-indigo-200">
                    Logística & Matriz
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300 mt-0.5">
                  Acompanhe em tempo real o despacho, transporte e conferência física das caixas térmicas
                </DialogDescription>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void carregarDados(dataConsulta)}
              disabled={loading}
              className="flex items-center gap-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-lg transition border border-white/15 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-300' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>

        {/* Corpo com Barra de Filtros e Cards */}
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto bg-slate-50/50">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2">
              <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Cards de Métricas */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Total Caixas
              </span>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-black text-slate-900">{metricas.totalCaixas}</span>
                <span className="text-xs text-slate-500 font-semibold">{metricas.totalRemessas} remessa(s)</span>
              </div>
            </div>

            <div className="bg-white border border-amber-200 rounded-xl p-3 shadow-2xs">
              <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider block">
                Em Trânsito
              </span>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-black text-amber-600">{metricas.emTransito}</span>
                <span className="text-xs text-amber-700 font-semibold">aguardando</span>
              </div>
            </div>

            <div className="bg-white border border-emerald-200 rounded-xl p-3 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
                Recebidas
              </span>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-black text-emerald-600">{metricas.recebidas}</span>
                <span className="text-xs text-emerald-700 font-semibold">conferidas</span>
              </div>
            </div>

            <div className="bg-white border border-rose-200 rounded-xl p-3 shadow-2xs">
              <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block">
                Divergências
              </span>
              <div className="flex items-baseline justify-between mt-1">
                <span className="text-2xl font-black text-rose-600">{metricas.divergencias}</span>
                <span className="text-xs text-rose-700 font-semibold">pendências</span>
              </div>
            </div>
          </div>

          {/* Barra de Filtros */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 shadow-2xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Data do Envio */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Data de Despacho
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={dataConsulta}
                    onChange={(e) => {
                      const d = e.target.value;
                      setDataConsulta(d);
                      void carregarDados(d);
                    }}
                    className="w-full text-xs font-semibold bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const hoje = isoHoje();
                      setDataConsulta(hoje);
                      void carregarDados(hoje);
                    }}
                    className="px-2 py-1.5 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition shrink-0 cursor-pointer"
                  >
                    Hoje
                  </button>
                </div>
              </div>

              {/* Status */}
              <div>
                <label htmlFor="filtro-status-rastreamento" className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Status de Rastreamento
                </label>
                <select
                  id="filtro-status-rastreamento"
                  aria-label="Status de Rastreamento"
                  value={statusFiltro}
                  onChange={(e) => setStatusFiltro(e.target.value as any)}
                  className="w-full text-xs font-semibold bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  <option value="todos">Todos os Status</option>
                  <option value="em_transito">🚚 Em Trânsito (Pendente)</option>
                  <option value="recebido_total">✅ Recebido Integralmente</option>
                  <option value="recebido_parcial">⚠️ Recebido com Pendência (Parcial)</option>
                  <option value="nao_recebido">❌ Não Recebido</option>
                </select>
              </div>

              {/* Unidade */}
              <div>
                <label htmlFor="filtro-unidade-rastreamento" className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                  Filial Remetente
                </label>
                <select
                  id="filtro-unidade-rastreamento"
                  aria-label="Filial Remetente"
                  value={unidadeFiltro}
                  onChange={(e) => setUnidadeFiltro(e.target.value)}
                  className="w-full text-xs font-semibold bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  <option value="todas">Todas as Filiais</option>
                  {Array.from(new Set(itensRastreamento.map((it) => it.unitId))).map((uid) => {
                    const item = itensRastreamento.find((it) => it.unitId === uid);
                    return (
                      <option key={uid} value={uid}>
                        {item?.unitName || uid}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Busca rápida */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Buscar por filial, responsável pelo envio, lote ou conferente..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Listagem de Remessas com Rastreamento */}
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              <span className="font-semibold">Buscando histórico e status das caixas térmicas...</span>
            </div>
          ) : itensFiltrados.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <Truck className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-800">
                  Nenhum envio de caixa encontrado para {formatarDataBr(dataConsulta)}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {busca || statusFiltro !== 'todos' || unidadeFiltro !== 'todas'
                    ? 'Nenhuma remessa corresponde aos filtros aplicados. Tente ajustar a busca ou os seletores.'
                    : 'Nenhuma filial despachou caixas térmicas nesta data. Altere a data acima para consultar outros dias.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {itensFiltrados.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl p-4 transition shadow-2xs space-y-3"
                >
                  {/* Linha Superior: Unidade, Status e Ação */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-xs border border-indigo-100 shrink-0">
                        <Boxes className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">{item.unitName}</h3>
                          {item.batchId && (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                              Lote: {item.batchId}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          Filial Remetente • {item.caixasEnviadas} {item.caixasEnviadas > 1 ? 'caixas térmicas declaradas' : 'caixa térmica declarada'}
                          {item.totalAmostras > 0 && ` • ${item.totalAmostras} amostra(s)`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {renderBadgeStatus(item.statusRastreamento, item.caixasEnviadas, item.caixasRecebidas)}

                      {onAbrirConferenciaUnidade && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenChange(false);
                            onAbrirConferenciaUnidade(item.unitId, item.sendDate);
                          }}
                          className="px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition shadow-2xs flex items-center gap-1 cursor-pointer"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          {item.statusRastreamento === 'em_transito' ? 'Conferir Recebimento' : 'Reconferir'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Linha do Tempo / Timeline de Rastreabilidade */}
                  <div className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-3">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                      Etapas da Rastreabilidade
                    </span>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* Etapa 1: Despacho na Filial */}
                      <div className="flex items-start gap-2.5">
                        <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-800">1. Despacho na Filial</p>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {formatarDataBr(item.sendDate)} {item.sendTime ? `às ${item.sendTime}` : ''}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            Por: <strong className="text-slate-700">{item.remetenteNome}</strong>
                          </p>
                          {item.refDates && item.refDates.length > 0 && (
                            <p className="text-[10px] text-indigo-700 mt-0.5 font-medium">
                              Ref: {item.refDates.map(formatarDataBr).join(', ')}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Etapa 2: Transporte para a Matriz */}
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                            item.statusRastreamento === 'em_transito'
                              ? 'bg-amber-100 text-amber-700 ring-2 ring-amber-300'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-800">2. Transporte Logístico</p>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {item.statusRastreamento === 'em_transito' ? (
                              <span className="text-amber-700 font-semibold">Em deslocamento para a Matriz</span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">Entregue no destino</span>
                            )}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            Destino: <strong className="text-slate-700">Laboratório Central (Matriz)</strong>
                          </p>
                        </div>
                      </div>

                      {/* Etapa 3: Chegada e Conferência Física */}
                      <div className="flex items-start gap-2.5">
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                            item.statusRastreamento === 'em_transito'
                              ? 'bg-slate-200 text-slate-400'
                              : item.statusRastreamento === 'recebido_total'
                              ? 'bg-emerald-100 text-emerald-700'
                              : item.statusRastreamento === 'recebido_parcial'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {item.statusRastreamento === 'em_transito' ? (
                            <Clock className="w-3.5 h-3.5" />
                          ) : item.statusRastreamento === 'recebido_total' ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-800">3. Conferência na Matriz</p>
                          {item.statusRastreamento === 'em_transito' ? (
                            <p className="text-[11px] text-slate-500 italic mt-0.5">
                              Aguardando conferência física na recepção
                            </p>
                          ) : (
                            <>
                              <p className="text-[11px] text-slate-700 font-semibold mt-0.5">
                                {item.caixasRecebidas !== undefined
                                  ? `${item.caixasRecebidas} de ${item.caixasEnviadas} caixa(s) confirmada(s)`
                                  : 'Conferido na Matriz'}
                              </p>
                              {item.conferidoPor && (
                                <p className="text-[10px] text-slate-600">
                                  Conferido por: <strong className="text-slate-800">{item.conferidoPor}</strong>
                                </p>
                              )}
                              {item.conferidoEmTimestamp && (
                                <p className="text-[10px] text-slate-500">
                                  Hora: {formatarHoraBr(item.conferidoEmTimestamp)}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
