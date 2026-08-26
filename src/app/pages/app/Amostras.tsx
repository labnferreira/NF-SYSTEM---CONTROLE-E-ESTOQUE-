import { useEffect, useMemo, useState } from 'react';
import { Calendar, Loader2 } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
import {
  AmostrasSampleBatchCreate,
  AmostrasSampleEvent,
  AmostrasSendDateCount,
  AmostrasUnit,
  AmostrasUser,
  amostrasCreateBatch,
  amostrasListEvents,
  amostrasListSendDates,
  amostrasListUnits,
  amostrasMe,
} from '../../utils/amostrasApi';
import { useLocation, useNavigate } from 'react-router';
import { setSession } from '../../utils/session';
import { getSession } from '../../utils/session';
import { resolverCapacidadesAmostras } from '../../utils/amostrasPermissoes';

const isoToday = () => new Date().toISOString().slice(0, 10);

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const formatarDataBr = (iso: string) => {
  const s = String(iso || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return s;
  return `${m[3]}/${m[2]}/${m[1]}`;
};

const formatarDataHoraRegistro = (value: string) => {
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

const obterMetaTipoRegistro = (eventType: string) => {
  if (eventType === 'received') {
    return {
      label: 'Recebido',
      className: 'bg-[#F2E8FF] text-[#7C3AED]',
    };
  }

  if (eventType === 'sent') {
    return {
      label: 'Enviado',
      className: 'bg-[#DBEAFE] text-[#2563EB]',
    };
  }

  return {
    label: eventType || '-',
    className: 'bg-zinc-100 text-zinc-600',
  };
};

export default function Amostras() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = getSession();
  const [user, setUser] = useState<AmostrasUser | null>(null);

  const [loading, setLoading] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [units, setUnits] = useState<AmostrasUnit[]>([]);
  const [events, setEvents] = useState<AmostrasSampleEvent[]>([]);
  const [sendDates, setSendDates] = useState<AmostrasSendDateCount[]>([]);

  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());

  const [registerUnitId, setRegisterUnitId] = useState<string | ''>('');
  const [boxStatusEnvio, setBoxStatusEnvio] = useState<'' | 'sent' | 'not_sent'>('');
  const [boxQuantity, setBoxQuantity] = useState<number>(1);
  const [boxRefDates, setBoxRefDates] = useState<string[]>([]);
  const [inputRefDate, setInputRefDate] = useState<string>(isoToday());
  const [barcodesText, setBarcodesText] = useState('');

  const alterarQuantidadeCaixas = (novaQtdOuFn: number | ((prev: number) => number)) => {
    setBoxQuantity((prev) => {
      const proxima = typeof novaQtdOuFn === 'function' ? novaQtdOuFn(prev) : novaQtdOuFn;
      const qtdValida = Math.max(1, proxima || 1);
      setBoxRefDates((dates) => (dates.length > qtdValida ? dates.slice(0, qtdValida) : dates));
      return qtdValida;
    });
  };

  const adicionarDataRef = (dataStr: string) => {
    const d = String(dataStr || '').trim();
    if (!d) return;
    if (boxRefDates.length >= boxQuantity) return;
    if (!boxRefDates.includes(d)) {
      setBoxRefDates((prev) => {
        if (prev.length >= boxQuantity) return prev;
        return [...prev, d].sort((a, b) => b.localeCompare(a));
      });
    }
  };

  const removerDataRef = (dataStr: string) => {
    setBoxRefDates((prev) => prev.filter((d) => d !== dataStr));
  };

  const clearState = () => {
    setUser(null);
    setUnits([]);
    setEvents([]);
    setSendDates([]);
    setError(null);
  };

  const refreshBase = async () => {
    const me = await amostrasMe();
    const [unitsData, eventsData, sendDatesData] = await Promise.all([
      amostrasListUnits(),
      amostrasListEvents({ end_date: isoToday() }),
      amostrasListSendDates(),
    ]);
    setUser(me);
    const unitsArray = Array.isArray(unitsData) ? unitsData : [];
    const unidadeDoUsuario = me?.unit_id ? unitsArray.find((unit) => String(unit.id) === String(me.unit_id)) : null;
    const unitsVisiveis = String(me?.role || '') === 'unidade' && unidadeDoUsuario ? [unidadeDoUsuario] : unitsArray;
    setUnits(unitsVisiveis);
    setEvents(Array.isArray(eventsData) ? eventsData : []);
    setSendDates(Array.isArray(sendDatesData) ? sendDatesData : []);
    if (String(me?.role || '') === 'unidade' && me?.unit_id) {
      setRegisterUnitId(String(me.unit_id));
    } else if (!registerUnitId && unitsArray.length > 0) {
      setRegisterUnitId(unitsArray[0].id);
    }
  };

  const refreshAll = async () => {
    setLoading(true);
    setError(null);
    try {
      await refreshBase();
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

  const anosDisponiveis = useMemo(() => {
    const anosSet = new Set<number>();
    anosSet.add(new Date().getFullYear());
    for (const item of sendDates) {
      const ano = parseInt(item.send_date.slice(0, 4), 10);
      if (!Number.isNaN(ano)) anosSet.add(ano);
    }
    return Array.from(anosSet).sort((a, b) => b - a);
  }, [sendDates]);

  const datasDoMes = useMemo(() => {
    const mesPad = String(selectedMonth + 1).padStart(2, '0');
    const prefixo = `${selectedYear}-${mesPad}`;
    return sendDates
      .filter((item) => item.send_date.startsWith(prefixo))
      .sort((a, b) => b.send_date.localeCompare(a.send_date));
  }, [sendDates, selectedMonth, selectedYear]);

  const navegarParaHistorico = (sendDate: string) => {
    const fromUnidadeSlug = new URLSearchParams(location.search).get('fromUnidade') || '';
    const params = new URLSearchParams();
    params.set('data', sendDate);
    if (fromUnidadeSlug) params.set('fromUnidade', fromUnidadeSlug);
    navigate(`/app/amostras/historico?${params.toString()}`);
  };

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
      let statusCaixaPayload: string | null = null;
      if (boxStatusEnvio === 'sent') {
        const qtd = Math.max(1, boxQuantity || 1);
        const refPart = boxRefDates.length > 0 ? `|ref:${boxRefDates.join(',')}` : '';
        statusCaixaPayload = `sent|boxes:${qtd}${refPart}`;
      } else if (boxStatusEnvio === 'not_sent') {
        statusCaixaPayload = 'not_sent';
      }

      const payload: AmostrasSampleBatchCreate = {
        unit_id: String(registerUnitId),
        event_type: 'sent',
        barcodes: parsedBarcodes,
        box_status: statusCaixaPayload,
      };
      await amostrasCreateBatch(payload);
      setBarcodesText('');
      setBoxStatusEnvio('');
      setBoxQuantity(1);
      setBoxRefDates([]);
      setInputRefDate(isoToday());
      await refreshAll();
    } catch (e) {
      setError(String(e));
    } finally {
      setRegistering(false);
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

  const lastEvents = events.slice(0, 10);
  const capacidades = resolverCapacidadesAmostras(session, user);

  return (
    <AmostrasShell title="Dashboard" user={user}>
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div> : null}

      {/* Histórico de Envios por Dias do Mês */}
      <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-2.5 text-zinc-900 font-semibold text-base">
            <Calendar className="h-5 w-5 text-indigo-600" />
            <span>Histórico de Envios</span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all cursor-pointer"
            >
              {MESES.map((nome, idx) => (
                <option key={idx} value={idx}>
                  {nome}
                </option>
              ))}
            </select>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all cursor-pointer"
            >
              {anosDisponiveis.map((ano) => (
                <option key={ano} value={ano}>
                  {ano}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-6">
          {datasDoMes.length === 0 ? (
            <div className="py-8 text-center text-sm text-zinc-500 bg-zinc-50 rounded-xl border border-dashed border-zinc-200">
              Nenhum envio registrado em {MESES[selectedMonth]} de {selectedYear}.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {datasDoMes.map((item) => (
                <button
                  key={item.send_date}
                  type="button"
                  onClick={() => navegarParaHistorico(item.send_date)}
                  className="flex flex-col items-center justify-center rounded-xl border border-zinc-200 bg-white px-3 py-3.5 hover:border-indigo-500 hover:shadow-xs transition-all text-center group cursor-pointer"
                >
                  <span className="text-sm font-semibold text-zinc-900 group-hover:text-indigo-600 transition-colors">
                    {formatarDataBr(item.send_date)}
                  </span>
                  <span className="mt-1 text-xs text-zinc-500 group-hover:text-zinc-700">
                    {item.count} {item.count === 1 ? 'item' : 'itens'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
        <div className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
          <span className="text-indigo-600 text-lg leading-none">+</span> Registro de amostras
        </div>
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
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
              <label className="text-xs font-medium text-zinc-600">Status de envio da caixa</label>
              <select
                value={boxStatusEnvio}
                onChange={(e) => setBoxStatusEnvio(e.target.value as '' | 'sent' | 'not_sent')}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
              >
                <option value="">Selecione...</option>
                <option value="sent">Caixa enviado</option>
                <option value="not_sent">Caixa não enviado</option>
              </select>
            </div>

            {boxStatusEnvio === 'sent' ? (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 space-y-3 transition-all animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-950">Detalhes do Envio</span>
                  <span className="text-[11px] font-medium text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                    {boxQuantity} {boxQuantity === 1 ? 'caixa' : 'caixas'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">Quantas caixas?</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Diminuir quantidade de caixas"
                      onClick={() => alterarQuantidadeCaixas((q) => Math.max(1, q - 1))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm font-bold text-zinc-700 hover:bg-zinc-50 active:scale-95 transition"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="1"
                      value={boxQuantity}
                      onChange={(e) => alterarQuantidadeCaixas(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="h-8 w-20 rounded-lg border border-zinc-300 bg-white px-2 text-center text-sm font-semibold text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      aria-label="Aumentar quantidade de caixas"
                      onClick={() => alterarQuantidadeCaixas((q) => q + 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm font-bold text-zinc-700 hover:bg-zinc-50 active:scale-95 transition"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-zinc-700">De quais dias são referentes?</label>
                    <span className="text-[11px] font-medium text-zinc-500">
                      {boxRefDates.length}/{boxQuantity} selecionado(s)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={inputRefDate}
                      onChange={(e) => setInputRefDate(e.target.value)}
                      disabled={boxRefDates.length >= boxQuantity}
                      className="h-8 flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:bg-zinc-100 disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      onClick={() => adicionarDataRef(inputRefDate)}
                      disabled={boxRefDates.length >= boxQuantity || !inputRefDate || boxRefDates.includes(inputRefDate)}
                      className="h-8 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 active:scale-95 transition whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      + Adicionar
                    </button>
                  </div>
                  {boxRefDates.length >= boxQuantity ? (
                    <p className="text-[11px] font-medium text-amber-700">
                      Limite de {boxQuantity} {boxQuantity === 1 ? 'dia' : 'dias'} atingido (conforme as {boxQuantity} {boxQuantity === 1 ? 'caixa enviada' : 'caixas enviadas'}).
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1 pt-1">
                  <span className="text-[11px] font-medium text-zinc-500">
                    Dias selecionados ({boxRefDates.length}/{boxQuantity}):
                  </span>
                  {boxRefDates.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-indigo-200 bg-white/70 px-3 py-2 text-xs text-zinc-500 italic">
                      Nenhum dia selecionado. Selecione uma data acima e clique em &quot;+ Adicionar&quot; (máx. {boxQuantity}).
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {boxRefDates.map((dataStr) => (
                        <span
                          key={dataStr}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-xs font-medium text-indigo-950 shadow-2xs"
                        >
                          <span>{formatarDataBr(dataStr)}</span>
                          <button
                            type="button"
                            onClick={() => removerDataRef(dataStr)}
                            className="ml-0.5 text-zinc-400 hover:text-red-600 transition cursor-pointer"
                            title="Remover data"
                          >
                            &times;
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-600">Códigos de barras</label>
            <textarea
              value={barcodesText}
              onChange={(e) => setBarcodesText(e.target.value)}
              placeholder="Escaneie ou digite os códigos aqui..."
              className="w-full min-h-[140px] rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
            />
            <div className="flex items-center justify-between pt-2">
              <div className="text-xs text-zinc-500">{parsedBarcodes.length} código(s) informado(s)</div>
              <button
                type="button"
                onClick={registerSamples}
                disabled={registering || !registerUnitId || parsedBarcodes.length === 0}
                className="min-w-[220px] flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-xs"
              >
                {registering ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Registrar Envios
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-white shadow-sm border border-zinc-200 overflow-hidden">
        <div className="px-5 py-4 bg-[#F2F2F2]">
          <div className="text-[22px] font-semibold tracking-[-0.02em] text-zinc-900">Últimos registros</div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead className="bg-[#E8E8E8]">
              <tr>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Código</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Tipo</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Unidade</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Usuário</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">Data/Hora</th>
              </tr>
            </thead>
            <tbody className="bg-white">
              {lastEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-sm text-zinc-500">
                    Nenhum registro encontrado.
                  </td>
                </tr>
              ) : (
                lastEvents.map((e) => {
                  const tipoMeta = obterMetaTipoRegistro(e.event_type);

                  return (
                    <tr key={e.id} className="border-b border-[#E5E7EB] last:border-b-0">
                      <td className="px-4 py-4 text-[15px] font-medium text-[#111827]">{e.barcode}</td>
                      <td className="px-4 py-4">
                        <span className={`inline-flex rounded-md px-2.5 py-1 text-[11px] font-semibold ${tipoMeta.className}`}>
                          {tipoMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-[15px] text-[#334155]">{e.unit_name || '-'}</td>
                      <td className="px-4 py-4 text-[15px] text-[#334155]">{e.user_name || '-'}</td>
                      <td className="px-4 py-4 text-[14px] text-[#6B7280]">{formatarDataHoraRegistro(e.event_timestamp)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AmostrasShell>
  );
}
