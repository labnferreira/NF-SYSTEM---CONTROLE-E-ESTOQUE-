import { jsPDF } from 'jspdf';
import { useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
import {
  AmostrasDiscrepancy,
  AmostrasSampleBatchCreate,
  AmostrasSampleEvent,
  AmostrasSendDateCount,
  AmostrasUnit,
  AmostrasUser,
  amostrasCreateBatch,
  amostrasListDiscrepancies,
  amostrasListEvents,
  amostrasListSendDates,
  amostrasListUnits,
  amostrasMe,
} from '../../utils/amostrasApi';
import { useNavigate } from 'react-router';
import { setSession } from '../../utils/session';
import { getSession } from '../../utils/session';
import { resolverCapacidadesAmostras } from '../../utils/amostrasPermissoes';

const isoToday = () => new Date().toISOString().slice(0, 10);

const isoFirstDayOfMonth = () => {
  const d = new Date();
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  return first.toISOString().slice(0, 10);
};

const formatDateBr = (iso: string) => {
  const s = String(iso || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return s;
  return `${m[3]}/${m[2]}/${m[1]}`;
};

export default function Amostras() {
  const navigate = useNavigate();
  const session = getSession();
  const [user, setUser] = useState<AmostrasUser | null>(null);
  const isUnidade = String(user?.role || '') === 'unidade';

  const [loading, setLoading] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [units, setUnits] = useState<AmostrasUnit[]>([]);
  const [sendDates, setSendDates] = useState<AmostrasSendDateCount[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);

  const [registerUnitId, setRegisterUnitId] = useState<string | ''>('');
  const [boxStatus, setBoxStatus] = useState<
    '' | 'sent' | 'received' | 'not_sent' | 'not_received'
  >('');
  const [barcodesText, setBarcodesText] = useState('');

  const [startDate, setStartDate] = useState(isoFirstDayOfMonth());
  const [endDate, setEndDate] = useState(isoToday());
  const [summaryTotal, setSummaryTotal] = useState<number | null>(null);
  const [summaryDiscrepancies, setSummaryDiscrepancies] = useState<number | null>(null);
  const [filteredDiscrepancies, setFilteredDiscrepancies] = useState<AmostrasDiscrepancy[]>([]);

  const unitNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of units) map.set(u.id, u.name);
    return map;
  }, [units]);

  const logout = () => {
    setSession(null);
    navigate('/', { replace: true });
  };

  const clearState = () => {
    setUser(null);
    setUnits([]);
    setSendDates([]);
    setEvents([]);
    setFilteredDiscrepancies([]);
    setSummaryTotal(null);
    setSummaryDiscrepancies(null);
    setError(null);
  };

  const refreshBase = async () => {
    const me = await amostrasMe();
    const [unitsData, datesData, eventsData] = await Promise.all([
      amostrasListUnits(),
      amostrasListSendDates(),
      amostrasListEvents({ end_date: isoToday() }),
    ]);
    setUser(me);
    const unitsArray = Array.isArray(unitsData) ? unitsData : [];
    const unidadeDoUsuario = me?.unit_id ? unitsArray.find((unit) => String(unit.id) === String(me.unit_id)) : null;
    const unitsVisiveis = String(me?.role || '') === 'unidade' && unidadeDoUsuario ? [unidadeDoUsuario] : unitsArray;
    setUnits(unitsVisiveis);
    setSendDates(Array.isArray(datesData) ? datesData : []);
    setEvents(Array.isArray(eventsData) ? eventsData : []);
    if (String(me?.role || '') === 'unidade' && me?.unit_id) {
      setRegisterUnitId(String(me.unit_id));
    } else if (!registerUnitId && unitsArray.length > 0) {
      setRegisterUnitId(unitsArray[0].id);
    }
  };

  const refreshSummary = async () => {
    const [eventsData, discrepanciesData] = await Promise.all([
      amostrasListEvents({ start_date: startDate || undefined, end_date: endDate || undefined }),
      amostrasListDiscrepancies({ start_date: startDate || undefined, end_date: endDate || undefined }),
    ]);
    const total = Array.isArray(eventsData) ? eventsData.length : 0;
    const discTotal = Array.isArray(discrepanciesData)
      ? discrepanciesData.reduce((sum, item) => sum + Math.abs(Number(item.pending || 0)), 0)
      : 0;
    setSummaryTotal(total);
    setSummaryDiscrepancies(discTotal);
    setFilteredDiscrepancies(Array.isArray(discrepanciesData) ? discrepanciesData : []);
  };

  const refreshAll = async () => {
    setLoading(true);
    setError(null);
    try {
      await refreshBase();
      await refreshSummary();
    } catch (e) {
      const msg = String(e);
      setError(msg);
      if (msg.includes('401') || msg.toLowerCase().includes('não autenticado')) clearState();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const parsedBarcodes = useMemo(() => {
    return String(barcodesText || '')
      .split(/\r?\n|,|;/g)
      .map((v) => v.trim())
      .filter(Boolean);
  }, [barcodesText]);

  const registerSamples = async () => {
    if (!registerUnitId || parsedBarcodes.length === 0) return;
    setRegistering(true);
    setError(null);
    try {
      const payload: AmostrasSampleBatchCreate = {
        unit_id: String(registerUnitId),
        event_type: 'sent',
        barcodes: parsedBarcodes,
        box_status: boxStatus || null,
      };
      await amostrasCreateBatch(payload);
      setBarcodesText('');
      await refreshAll();
    } catch (e) {
      setError(String(e));
    } finally {
      setRegistering(false);
    }
  };

  const exportDiscrepanciesPdf = async () => {
    setExporting(true);
    setError(null);
    try {
      const start = startDate || isoFirstDayOfMonth();
      const end = endDate || isoToday();
      const discrepancies = await amostrasListDiscrepancies({ start_date: start, end_date: end });
      const rows = (Array.isArray(discrepancies) ? discrepancies : [])
        .map((d) => ({
          unit: unitNameById.get(d.unit_id) || `Unidade ${d.unit_id}`,
          barcode: String(d.barcode || ''),
          sent: Number(d.sent_count || 0),
          received: Number(d.received_count || 0),
          pending: Number(d.pending || 0),
        }))
        .sort((a, b) => (a.unit === b.unit ? a.barcode.localeCompare(b.barcode) : a.unit.localeCompare(b.unit)));

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const marginX = 14;
      const bottom = pageHeight - 14;

      const xUnit = marginX;
      const xCode = 52;
      const xSent = 130;
      const xRec = 152;
      const xPend = 177;

      let y = 18;

      const header = () => {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(14);
        pdf.setTextColor(17, 24, 39);
        pdf.text('Relatório de discrepâncias de amostras', marginX, y);
        y += 7;

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(55, 65, 81);
        pdf.text(`Período: ${formatDateBr(start)} a ${formatDateBr(end)}`, marginX, y);
        y += 10;

        pdf.setDrawColor(229, 231, 235);
        pdf.line(marginX, y, pageWidth - marginX, y);
        y += 8;

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(17, 24, 39);
        pdf.text('Unidade', xUnit, y);
        pdf.text('Código', xCode, y);
        pdf.text('Enviados', xSent, y, { align: 'right' });
        pdf.text('Recebidos', xRec, y, { align: 'right' });
        pdf.text('Pendentes', xPend, y, { align: 'right' });
        y += 6;

        pdf.setDrawColor(229, 231, 235);
        pdf.line(marginX, y, pageWidth - marginX, y);
        y += 6;
      };

      const ensureSpace = (height = 8) => {
        if (y + height <= bottom) return;
        pdf.addPage();
        y = 18;
        header();
      };

      header();

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(17, 24, 39);

      if (rows.length === 0) {
        pdf.setTextColor(107, 114, 128);
        pdf.text('Nenhuma discrepância encontrada para o período.', marginX, y);
      } else {
        for (const row of rows) {
          ensureSpace(7);
          pdf.setTextColor(17, 24, 39);
          pdf.text(String(row.unit).slice(0, 22), xUnit, y);
          pdf.text(String(row.barcode).slice(0, 22), xCode, y);
          pdf.text(String(row.sent), xSent, y, { align: 'right' });
          pdf.text(String(row.received), xRec, y, { align: 'right' });
          pdf.text(String(row.pending), xPend, y, { align: 'right' });
          y += 6;
        }
      }

      const totalPages = pdf.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        pdf.setPage(p);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        pdf.setTextColor(107, 114, 128);
        pdf.text(`${p}/${totalPages}`, pageWidth - marginX, pageHeight - 10, { align: 'right' });
      }

      pdf.save(`relatorio-discrepancias-amostras-${start}-a-${end}.pdf`);
    } catch (e) {
      setError(String(e));
    } finally {
      setExporting(false);
    }
  };

  if (!user) {
    return (
      <div className="space-y-6 bg-zinc-50">
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
          <aside className="rounded-xl border border-zinc-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200">
              <div className="text-indigo-600 font-bold tracking-tight">Controle Amostras</div>
            </div>
            <div className="p-4 text-sm text-zinc-500">Carregando informações do laboratório...</div>
          </aside>
          <main className="space-y-4">
            {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}
            <div className="rounded-xl border border-zinc-200 bg-white shadow-sm p-5 text-sm text-zinc-600">
              {loading ? 'Carregando...' : 'Não foi possível carregar o módulo de amostras.'}
            </div>
          </main>
        </div>
      </div>
    );
  }

  const historico = sendDates.slice(0, 10);
  const lastEvents = events.slice(0, 10);
  const capacidades = resolverCapacidadesAmostras(session, user);

  return (
    <AmostrasShell title="Dashboard" user={user}>
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Perfil atual</p>
          <p className="mt-2 text-lg font-semibold text-zinc-900">{capacidades.perfilLabel}</p>
          <p className="mt-1 text-sm text-zinc-500">{capacidades.escopoLabel}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Permissão em amostras</p>
          <p className="mt-2 text-lg font-semibold text-zinc-900">{capacidades.resumoPermissoes}</p>
          <p className="mt-1 text-sm text-zinc-500">{capacidades.descricaoPerfil}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Telas disponíveis</p>
          <p className="mt-2 text-lg font-semibold text-zinc-900">{capacidades.telasDisponiveis.length}</p>
          <p className="mt-1 text-sm text-zinc-500">{capacidades.telasDisponiveis.join(' • ')}</p>
        </div>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
        <div className="text-sm font-semibold text-zinc-900">Responsabilidades do perfil</div>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
          {capacidades.responsabilidades.map((item) => (
            <div key={item} className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
              {item}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">
        <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
          <div className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
            <span className="text-indigo-600 text-lg leading-none">+</span> Registro de amostras
          </div>
          <div className="mt-4 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4">
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Unidade</label>
                <select
                  value={registerUnitId}
                  onChange={(e) => setRegisterUnitId(e.target.value)}
                  disabled={!capacidades.podeSelecionarOutraUnidade}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                {!capacidades.podeSelecionarOutraUnidade ? (
                  <p className="text-xs text-zinc-500">A unidade fica travada no perfil operacional vinculado ao usuário.</p>
                ) : null}
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-600">Status da Caixa</label>
                <select
                  value={boxStatus}
                  onChange={(e) => setBoxStatus(e.target.value as any)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                >
                  <option value="">Selecione...</option>
                  <option value="sent">CAIXA</option>
                  <option value="not_sent">CAIXA NÃO ENVIADO</option>
                  <option value="received">RECEBIDA</option>
                  <option value="not_received">NÃO RECEBIDA</option>
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-600">Códigos de barras</label>
              <textarea
                value={barcodesText}
                onChange={(e) => setBarcodesText(e.target.value)}
                placeholder="Escaneie ou digite os códigos aqui..."
                className="w-full min-h-[120px] rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
              />
              <div className="flex items-center justify-between">
                <div className="text-xs text-zinc-500">{parsedBarcodes.length} código(s)</div>
                <button
                  type="button"
                  onClick={registerSamples}
                  disabled={registering || !registerUnitId || parsedBarcodes.length === 0}
                  className="min-w-[220px] flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
                >
                  {registering ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Registrar Envios
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
          <div className="text-sm font-semibold text-zinc-900">Resumo</div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Início</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Fim</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
              />
            </div>
            <button
              type="button"
              onClick={() => refreshSummary()}
              disabled={loading}
              className="col-span-2 flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 transition-all"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Filtrar Resultados
            </button>
          </div>

          <div className="mt-6 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-zinc-600">Total de registros</span>
              <span className="font-semibold text-zinc-900">{summaryTotal ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-600">Discrepâncias</span>
              <span className="font-semibold text-red-600">{summaryDiscrepancies ?? '—'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={exportDiscrepanciesPdf}
            disabled={exporting || !capacidades.podeExportarDiscrepancias}
            className="mt-6 w-full flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-60 transition-all"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {!capacidades.podeExportarDiscrepancias ? 'Exportação disponível na matriz' : 'Exportar Relatório PDF'}
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-zinc-900">Histórico de Envios</div>
          <button
            type="button"
            onClick={() => refreshAll()}
            disabled={loading}
            className="flex items-center justify-center rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition-all"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4 mr-2" />}
            Atualizar
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
          {historico.map((d) => (
            <div key={d.send_date} className="rounded-lg border border-zinc-200 px-3 py-3 text-center">
              <div className="text-sm font-semibold text-zinc-900">{d.send_date}</div>
              <div className="text-xs text-zinc-500 mt-1">{d.count} itens</div>
            </div>
          ))}
          {historico.length === 0 ? <div className="text-sm text-zinc-500">Nenhuma data encontrada.</div> : null}
        </div>
      </div>

      <div className="rounded-xl bg-white shadow-sm border border-zinc-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50/50">
          <div className="text-sm font-semibold text-zinc-900">Últimos registros</div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200">
            <thead className="bg-zinc-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Código</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Tipo</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Unidade</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Usuário</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">Data/Hora</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-zinc-200">
              {lastEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-sm text-zinc-500">
                    Nenhum registro encontrado.
                  </td>
                </tr>
              ) : (
                lastEvents.map((e) => (
                  <tr key={e.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="px-6 py-4 text-sm font-medium text-zinc-900">{e.barcode}</td>
                    <td className="px-6 py-4 text-sm text-zinc-600">{e.event_type}</td>
                    <td className="px-6 py-4 text-sm text-zinc-600">{e.unit_name || '-'}</td>
                    <td className="px-6 py-4 text-sm text-zinc-600">{e.user_name || '-'}</td>
                    <td className="px-6 py-4 text-sm text-zinc-600">{e.event_timestamp}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="hidden">
        {filteredDiscrepancies.length}
      </div>
    </AmostrasShell>
  );
}
