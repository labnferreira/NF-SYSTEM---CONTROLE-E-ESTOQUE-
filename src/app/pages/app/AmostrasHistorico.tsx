import { useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
import {
  amostrasListEvents,
  amostrasListSendDates,
  amostrasMe,
  type AmostrasSampleEvent,
  type AmostrasSendDateCount,
  type AmostrasUser,
} from '../../utils/amostrasApi';

const isoToday = () => new Date().toISOString().slice(0, 10);

const isoFirstDayOfMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
};

const formatarStatusCaixa = (status: string | null | undefined) => {
  const tokens = String(status || '')
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);
  if (tokens.length === 0) return '-';

  const labels: Record<string, string> = {
    sent: 'Caixa enviado',
    not_sent: 'Caixa não enviado',
    received: 'Recebido',
    not_received: 'Não recebido',
  };

  return tokens.map((item) => labels[item] || item).join(' • ');
};

const formatarEvento = (tipo: string) => {
  if (tipo === 'sent') return 'Envio';
  if (tipo === 'received') return 'Recebimento';
  return tipo || '-';
};

export default function AmostrasHistorico() {
  const [user, setUser] = useState<AmostrasUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(isoFirstDayOfMonth());
  const [endDate, setEndDate] = useState(isoToday());
  const [sendDates, setSendDates] = useState<AmostrasSendDateCount[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);

  const carregar = async () => {
    setLoading(true);
    setError(null);
    try {
      const [me, datas, eventos] = await Promise.all([
        amostrasMe(),
        amostrasListSendDates(),
        amostrasListEvents({ start_date: startDate || undefined, end_date: endDate || undefined }),
      ]);
      setUser(me);
      setSendDates(Array.isArray(datas) ? datas : []);
      setEvents(Array.isArray(eventos) ? eventos : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível carregar o histórico de envios.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  const historico = useMemo(() => sendDates.slice(0, 12), [sendDates]);
  const totalEventos = events.length;
  const totalEnvios = events.filter((event) => event.event_type === 'sent').length;
  const totalRecebimentos = events.filter((event) => event.event_type === 'received').length;

  if (!user) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-5 text-sm text-zinc-600 shadow-sm">
        {loading ? 'Carregando histórico de envios...' : error || 'Não foi possível carregar o módulo de histórico.'}
      </div>
    );
  }

  return (
    <AmostrasShell title="Histórico de Envios" user={user}>
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}

      <section className="rounded-2xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-xl font-semibold text-gray-900">Acompanhe os envios e recebimentos do módulo</h2>
            <p className="mt-2 text-sm leading-6 text-gray-600">
              Aqui ficam as datas de movimentação e o histórico completo dos registros, com o mesmo padrão visual das demais páginas do sistema.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:min-w-[420px]">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Início</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition-all focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-600">Fim</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition-all focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => void carregar()}
            disabled={loading}
            className="inline-flex items-center justify-center rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#3558C8] disabled:opacity-60"
          >
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Atualizar histórico
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[#E5E8F0] bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Eventos no período</p>
          <p className="mt-1 text-2xl font-bold text-[#4169E1]">{totalEventos}</p>
        </div>
        <div className="rounded-2xl border border-[#E5E8F0] bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Envios registrados</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{totalEnvios}</p>
        </div>
        <div className="rounded-2xl border border-[#E5E8F0] bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Recebimentos registrados</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{totalRecebimentos}</p>
        </div>
      </section>

      <section className="rounded-2xl border border-[#E5E8F0] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Datas com movimentação</h3>
            <p className="mt-1 text-sm text-gray-500">Resumo das últimas datas registradas no módulo.</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          {historico.map((item) => (
            <div key={item.send_date} className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3 text-center">
              <div className="text-sm font-semibold text-gray-900">{item.send_date}</div>
              <div className="mt-1 text-xs text-gray-500">{item.count} item(ns)</div>
            </div>
          ))}
          {historico.length === 0 ? <div className="text-sm text-gray-500">Nenhuma data encontrada.</div> : null}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#E5E8F0] bg-white shadow-sm">
        <div className="border-b border-[#E5E8F0] px-6 py-4">
          <h3 className="text-sm font-semibold text-gray-900">Registros do período</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E5E8F0]">
            <thead className="bg-[#F5F7FB]">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Código</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Movimento</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Status da caixa</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Unidade</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Usuário</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Data/Hora</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F9] bg-white">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-gray-500">
                    Nenhum registro encontrado para o período selecionado.
                  </td>
                </tr>
              ) : (
                events.map((event) => (
                  <tr key={event.id} className="transition hover:bg-[#F8FAFF]">
                    <td className="px-6 py-4 text-sm font-medium text-gray-900">{event.barcode}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{formatarEvento(event.event_type)}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{formatarStatusCaixa(event.box_status)}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{event.unit_name || '-'}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{event.user_name || '-'}</td>
                    <td className="px-6 py-4 text-sm text-gray-600">{event.event_timestamp}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AmostrasShell>
  );
}
