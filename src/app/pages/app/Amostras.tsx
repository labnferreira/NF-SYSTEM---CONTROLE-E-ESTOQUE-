import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Building2, Calendar, FileText, Loader2, Package, Printer, Send, Thermometer, X } from 'lucide-react';
import AmostrasShell from '../../components/AmostrasShell';
import { CalendarioCompetenciaInput } from '../../components/CalendarioCompetenciaInput';
import { EtiquetaLote50x25Preview } from '../../components/EtiquetaLote50x25Preview';
import {
  DadosEtiquetaLote,
  formatarDataEtiqueta,
  imprimirEtiquetaLote50x25,
} from '../../utils/etiquetaLoteImpressao';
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
import {
  COLETA_CONFIG_UPDATED_EVENT,
  descreverPadraoColeta,
  formatarMensagemCodigoForaPadrao,
  obterConfiguracaoColeta,
  registrarLoteAmostrasParaColeta,
  sincronizarConfiguracaoColeta,
  validarCodigoEtiquetaColeta,
} from '../../services/coletaService';
import type { ConfiguracaoColetaParametros } from '../../types/coleta';
import { useLocation, useNavigate } from 'react-router';
import { setSession } from '../../utils/session';
import { getSession } from '../../utils/session';
import { resolverCapacidadesAmostras } from '../../utils/amostrasPermissoes';
import { useIsMobile } from '../../components/ui/use-mobile';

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

const isUnidadeMatch = (
  evUnitId: string,
  evUnitName: string,
  targetUnitId: string,
  targetUnit?: AmostrasUnit
) => {
  if (!targetUnitId) return false;
  if (evUnitId && evUnitId === String(targetUnitId)) return true;
  if (targetUnit) {
    if (targetUnit.id && evUnitId === String(targetUnit.id)) return true;
    if (targetUnit.code && evUnitId === String(targetUnit.code)) return true;
    if (targetUnit.name && evUnitName && evUnitName.toLowerCase() === String(targetUnit.name).toLowerCase()) return true;
    if (targetUnit.code && evUnitName && evUnitName.toLowerCase() === String(targetUnit.code).toLowerCase()) return true;
  }
  return false;
};

function isCodigoAmostraPadraoValido(
  codigo?: string | null,
  configColeta?: ConfiguracaoColetaParametros
): boolean {
  const limpo = String(codigo || '').trim();
  if (!limpo || limpo === '__BOX__') return true;
  return validarCodigoEtiquetaColeta(limpo, configColeta).valido;
}

export default function Amostras() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = getSession();
  const [user, setUser] = useState<AmostrasUser | null>(null);
  const fromUnidadeSlug = new URLSearchParams(location.search).get('fromUnidade') || '';
  const isContextoUnidade =
    Boolean(fromUnidadeSlug) ||
    String(session?.role || '').toLowerCase() === 'unidade' ||
    String(user?.role || '').toLowerCase() === 'unidade';

  const [loading, setLoading] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalErroDatasCaixas, setModalErroDatasCaixas] = useState<{
    qtdCaixas: number;
    qtdDatas: number;
  } | null>(null);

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
  const [temperaturaEnvio, setTemperaturaEnvio] = useState<string>('');
  const [barcodesText, setBarcodesText] = useState('');
  const [configColeta, setConfigColeta] = useState<ConfiguracaoColetaParametros>(() =>
    obterConfiguracaoColeta()
  );
  const isMobile = useIsMobile();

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

  useEffect(() => {
    if (!podeEnviarMesmoDia) {
      setInputRefDate((prev) => (prev >= isoToday() ? dataOntem : prev));
    }
  }, [podeEnviarMesmoDia, dataOntem]);

  const datasCaixasJaEnviados = useMemo(() => {
    if (!registerUnitId) return new Set<string>();
    const targetUnit = units.find((u) => String(u.id) === String(registerUnitId) || u.code === registerUnitId);
    const set = new Set<string>();

    for (const e of events) {
      if (e.event_type !== 'sent' || !e.box_status) continue;
      const evUnitId = String(e.unit_id || '');
      const evUnitName = String(e.unit_name || '');
      if (!isUnidadeMatch(evUnitId, evUnitName, registerUnitId, targetUnit)) continue;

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
  }, [events, registerUnitId, units]);

  useEffect(() => {
    setBoxRefDates([]);
  }, [registerUnitId]);

  const temDataCaixaJaEnviada = useMemo(() => {
    if (boxStatusEnvio !== 'sent') return false;
    if (boxRefDates.length > 0) {
      return boxRefDates.some((d) => datasCaixasJaEnviados.has(d));
    }
    if (boxQuantity === 1) {
      const dt = inputRefDate || (podeEnviarMesmoDia ? isoToday() : dataOntem);
      return datasCaixasJaEnviados.has(dt);
    }
    return false;
  }, [boxStatusEnvio, boxRefDates, boxQuantity, inputRefDate, podeEnviarMesmoDia, dataOntem, datasCaixasJaEnviados]);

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
    if (d > isoToday()) {
      setError(`A data ${formatarDataBr(d)} é futura. O envio de caixas é restrito à data de hoje para trás.`);
      return;
    }
    if (!podeEnviarMesmoDia && d >= isoToday()) {
      setError(`Você não possui permissão para enviar caixa referente ao mesmo dia (${formatarDataBr(d)}). Selecione apenas dias anteriores.`);
      return;
    }
    if (datasCaixasJaEnviados.has(d)) {
      setError(`O caixa referente à data ${formatarDataBr(d)} já foi enviado anteriormente em outro lote por esta unidade. Não é permitido enviar o mesmo caixa duas vezes.`);
      return;
    }
    if (boxRefDates.length >= boxQuantity) return;
    if (!boxRefDates.includes(d)) {
      setError(null);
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
      amostrasListEvents(),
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
    void sincronizarConfiguracaoColeta().then(setConfigColeta);

    const handleConfigAtualizada = (ev: Event) => {
      const detail = (ev as CustomEvent<ConfiguracaoColetaParametros>)?.detail;
      setConfigColeta(detail || obterConfiguracaoColeta());
    };
    const handleFocusConfig = () => {
      void sincronizarConfiguracaoColeta({ forcar: true }).then(setConfigColeta);
    };
    window.addEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);
    window.addEventListener('focus', handleFocusConfig);
    return () => {
      window.removeEventListener(COLETA_CONFIG_UPDATED_EVENT, handleConfigAtualizada);
      window.removeEventListener('focus', handleFocusConfig);
    };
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
    const params = new URLSearchParams();
    params.set('data', sendDate);
    if (fromUnidadeSlug) params.set('fromUnidade', fromUnidadeSlug);
    navigate(`${isContextoUnidade ? '/app/amostras/historico' : '/app/coleta'}?${params.toString()}`);
  };

  const parsedBarcodes = useMemo(() => {
    return String(barcodesText || '')
      .split(/\r?\n|,|;/g)
      .map((v) => v.trim())
      .filter(Boolean);
  }, [barcodesText]);

  const codigosForaPadrao = useMemo(
    () => parsedBarcodes.filter((c) => !isCodigoAmostraPadraoValido(c, configColeta)),
    [parsedBarcodes, configColeta]
  );

  const descricaoPadraoColeta = useMemo(
    () => descreverPadraoColeta(configColeta),
    [configColeta]
  );

  const jaEnviouLoteHoje = useMemo(() => {
    if (!registerUnitId) return false;
    const hoje = isoToday();
    const targetUnit = units.find((u) => String(u.id) === String(registerUnitId) || u.code === registerUnitId);

    return events.some((e) => {
      if (e.event_type !== 'sent') return false;
      const evUnitId = String(e.unit_id || '');
      const evUnitName = String(e.unit_name || '');
      if (!isUnidadeMatch(evUnitId, evUnitName, registerUnitId, targetUnit)) return false;

      // Validação estrita pela data de envio registrada no lote (send_date)
      const dataEnvioLote = String(e.send_date || '').trim();
      return dataEnvioLote === hoje;
    });
  }, [events, registerUnitId, units]);

  const [modalConfirmacaoAberto, setModalConfirmacaoAberto] = useState(false);
  const [modalImpressaoAberto, setModalImpressaoAberto] = useState(false);
  const [dadosEtiquetaImpressao, setDadosEtiquetaImpressao] = useState<DadosEtiquetaLote | null>(null);

  const nomeUnidadeSelecionada = useMemo(() => {
    const u = units.find((item) => String(item.id) === String(registerUnitId) || item.code === registerUnitId);
    return u?.name || 'Unidade selecionada';
  }, [units, registerUnitId]);

  const datasReferentesParaExibicao = useMemo(() => {
    if (boxRefDates.length > 0) return boxRefDates;
    if (boxQuantity === 1) {
      const hoje = isoToday();
      return [inputRefDate || (podeEnviarMesmoDia ? hoje : dataOntem)];
    }
    return [];
  }, [boxRefDates, boxQuantity, inputRefDate, podeEnviarMesmoDia, dataOntem]);

  const handleAbrirConfirmacao = () => {
    if (!registerUnitId) return;
    if (jaEnviouLoteHoje) {
      setError('Esta unidade já enviou o lote referente ao dia de hoje. Não é permitido enviar mais de um lote por dia.');
      return;
    }
    if (parsedBarcodes.length === 0 && !boxStatusEnvio) return;

    if (codigosForaPadrao.length > 0) {
      setError(formatarMensagemCodigoForaPadrao(codigosForaPadrao, configColeta));
      return;
    }

    setError(null);
    const hoje = isoToday();
    let datesFinal = [...boxRefDates];

    if (boxStatusEnvio === 'sent') {
      const qtd = Math.max(1, boxQuantity || 1);
      if (qtd > 1 && datesFinal.length < qtd) {
        setError(null);
        setModalErroDatasCaixas({
          qtdCaixas: qtd,
          qtdDatas: datesFinal.length,
        });
        return;
      }
      if (qtd === 1 && datesFinal.length === 0) {
        const dtPadrao = inputRefDate || (podeEnviarMesmoDia ? hoje : dataOntem);
        datesFinal = [dtPadrao];
      }

      const setUnicas = new Set(datesFinal);
      if (setUnicas.size !== datesFinal.length) {
        setError('Não é permitido selecionar datas repetidas para caixas no mesmo lote.');
        return;
      }

      for (const d of datesFinal) {
        if (d > hoje) {
          setError(`A data referente ${formatarDataBr(d)} é futura. O envio de caixas é restrito à data atual para trás.`);
          return;
        }
        if (!podeEnviarMesmoDia && d >= hoje) {
          setError(`Você não possui permissão para enviar caixa referente ao mesmo dia (${formatarDataBr(d)}). Selecione apenas dias anteriores.`);
          return;
        }
        if (datasCaixasJaEnviados.has(d)) {
          setError(`O caixa referente à data ${formatarDataBr(d)} já foi enviado anteriormente em outro lote por esta unidade.`);
          return;
        }
      }
    }

    setModalConfirmacaoAberto(true);
  };

  const executarEnvioAmostras = async () => {
    if (!registerUnitId) return;
    if (jaEnviouLoteHoje) {
      setError('Esta unidade já enviou o lote referente ao dia de hoje. Não é permitido enviar mais de um lote por dia.');
      setModalConfirmacaoAberto(false);
      return;
    }
    if (parsedBarcodes.length === 0 && !boxStatusEnvio) return;

    if (codigosForaPadrao.length > 0) {
      setError(formatarMensagemCodigoForaPadrao(codigosForaPadrao, configColeta));
      setModalConfirmacaoAberto(false);
      return;
    }

    setRegistering(true);
    setError(null);
    try {
      const hoje = isoToday();
      let datesFinal = [...boxRefDates];

      if (boxStatusEnvio === 'sent') {
        const qtd = Math.max(1, boxQuantity || 1);
        if (qtd === 1 && datesFinal.length === 0) {
          const dtPadrao = inputRefDate || (podeEnviarMesmoDia ? hoje : dataOntem);
          datesFinal = [dtPadrao];
        }
      }

      let statusCaixaPayload: string | null = null;
      if (boxStatusEnvio === 'sent') {
        const qtd = Math.max(1, boxQuantity || 1);
        const refPart = datesFinal.length > 0 ? `|ref:${datesFinal.join(',')}` : '';
        statusCaixaPayload = `sent|boxes:${qtd}${refPart}`;
      } else if (boxStatusEnvio === 'not_sent') {
        statusCaixaPayload = 'not_sent';
      }

      const barcodesToSend = parsedBarcodes.length > 0 ? parsedBarcodes : ['__BOX__'];
      const agora = new Date();
      const horaLocal = String(agora.getHours()).padStart(2, '0');
      const minutoLocal = String(agora.getMinutes()).padStart(2, '0');
      const sendTime = `${horaLocal}:${minutoLocal}`;
      const batchId = `lote_${registerUnitId}_${isoToday()}`;

      const payload: AmostrasSampleBatchCreate = {
        batch_id: batchId,
        unit_id: String(registerUnitId),
        send_date: isoToday(),
        send_time: sendTime,
        event_type: 'sent',
        barcodes: barcodesToSend,
        box_status: statusCaixaPayload,
        send_temperature: temperaturaEnvio.trim() || null,
      };

      const dadosEtiqueta: DadosEtiquetaLote = {
        unidadeNome: nomeUnidadeSelecionada,
        dataEnvio: hoje,
        horaEnvio: sendTime,
        qtdAmostras: parsedBarcodes.length,
        boxStatusEnvio: boxStatusEnvio || 'not_sent',
        boxQuantity: Math.max(1, boxQuantity || 1),
        boxRefDates: datesFinal,
        loteId: batchId,
        usuarioNome: user?.full_name?.trim() || user?.username?.trim() || session?.nome?.trim() || undefined,
        temperaturaEnvio: temperaturaEnvio.trim() || null,
      };

      await amostrasCreateBatch(payload);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('amostras_lote_enviado', { detail: { batchId, unitId: registerUnitId } }));
      }

      // Integrar com Rastreabilidade de Coletas (/app/coleta)
      if (parsedBarcodes.length > 0) {
        try {
          await registrarLoteAmostrasParaColeta({
            batchId,
            unidadeNome: nomeUnidadeSelecionada,
            unidadeId: String(registerUnitId),
            usuarioNome: user?.full_name?.trim() || user?.username?.trim() || session?.nome?.trim() || undefined,
            dataEnvio: isoToday(),
            codigosBarras: parsedBarcodes,
          });
        } catch (coletaErr) {
          console.warn('Erro ao integrar lote com Triagem de Coletas:', coletaErr);
        }
      }

      setDadosEtiquetaImpressao(dadosEtiqueta);
      setModalConfirmacaoAberto(false);
      setModalImpressaoAberto(true);

      // Dispara a impressão na impressora de etiqueta 50x25
      imprimirEtiquetaLote50x25(dadosEtiqueta);

      setBarcodesText('');
      setTemperaturaEnvio('');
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
          <CalendarioCompetenciaInput
            mes={selectedMonth + 1}
            ano={selectedYear}
            onChange={(novoMes, novoAno) => {
              setSelectedMonth(novoMes - 1);
              setSelectedYear(novoAno);
            }}
            ariaLabel="Selecionar mês e ano do histórico de envios"
          />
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

      {/* Status de Envio da Caixa (Separado) */}
      <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
        <div className="flex items-center gap-2.5 text-zinc-900 font-semibold text-base">
          <Package className="h-5 w-5 text-indigo-600" />
          <span>Status de envio da caixa</span>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Informe se a caixa/malote físico foi despachado pela unidade e configure a quantidade e dias referentes.
        </p>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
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
        </div>

        {boxStatusEnvio === 'sent' ? (
          <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-4 transition-all animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-950">Detalhes do Envio</span>
              <span className="text-[11px] font-medium text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                {boxQuantity} {boxQuantity === 1 ? 'caixa' : 'caixas'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-700">Quantas caixas?</label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Diminuir quantidade de caixas"
                    onClick={() => alterarQuantidadeCaixas((q) => Math.max(1, q - 1))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm font-bold text-zinc-700 hover:bg-zinc-50 active:scale-95 transition cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    value={boxQuantity}
                    onChange={(e) => alterarQuantidadeCaixas(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="h-9 w-24 rounded-lg border border-zinc-300 bg-white px-2 text-center text-sm font-semibold text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    aria-label="Aumentar quantidade de caixas"
                    onClick={() => alterarQuantidadeCaixas((q) => q + 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-sm font-bold text-zinc-700 hover:bg-zinc-50 active:scale-95 transition cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="input-ref-date" className="text-xs font-medium text-zinc-700">De quais dias são referentes?</label>
                  <span className="text-[11px] font-medium text-zinc-500">
                    {boxRefDates.length}/{boxQuantity} selecionado(s)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="input-ref-date"
                    type="date"
                    value={inputRefDate}
                    max={dataMaximaPermitida}
                    onChange={(e) => {
                      setInputRefDate(e.target.value);
                      setError(null);
                    }}
                    disabled={boxRefDates.length >= boxQuantity}
                    className="h-9 flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:bg-zinc-100 disabled:cursor-not-allowed"
                  />
                  <button
                    type="button"
                    onClick={() => adicionarDataRef(inputRefDate)}
                    disabled={
                      boxRefDates.length >= boxQuantity ||
                      !inputRefDate ||
                      inputRefDate > dataMaximaPermitida ||
                      datasCaixasJaEnviados.has(inputRefDate) ||
                      boxRefDates.includes(inputRefDate)
                    }
                    className="h-9 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 active:scale-95 transition whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    + Adicionar
                  </button>
                </div>
                {inputRefDate > isoToday() ? (
                  <p className="text-[11px] font-semibold text-red-600">
                    ⚠️ Não é permitido selecionar datas futuras ({formatarDataBr(inputRefDate)}). O envio é restrito à data de hoje para trás.
                  </p>
                ) : !podeEnviarMesmoDia && inputRefDate >= isoToday() ? (
                  <p className="text-[11px] font-semibold text-amber-700">
                    ⚠️ O seu usuário não possui permissão para enviar caixa referente ao mesmo dia ({formatarDataBr(inputRefDate)}). Selecione apenas dias anteriores.
                  </p>
                ) : datasCaixasJaEnviados.has(inputRefDate) ? (
                  <p className="text-[11px] font-semibold text-amber-700">
                    ⚠️ O caixa referente à data {formatarDataBr(inputRefDate)} já foi enviado em um lote anterior por esta unidade. Não é permitido enviar o mesmo caixa duas vezes.
                  </p>
                ) : null}
                {!podeEnviarMesmoDia ? (
                  <p className="text-[11px] font-medium text-zinc-500">
                    🔒 Permissão do usuário: envio restrito a caixas de dias anteriores.
                  </p>
                ) : null}
                {boxRefDates.length >= boxQuantity ? (
                  <p className="text-[11px] font-medium text-amber-700">
                    Limite de {boxQuantity} {boxQuantity === 1 ? 'dia' : 'dias'} atingido (conforme os {boxQuantity} {boxQuantity === 1 ? 'caixa enviado' : 'caixas enviados'}).
                  </p>
                ) : null}
              </div>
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

      {/* Registro de Amostras */}
      <div className="rounded-xl bg-white p-6 shadow-sm border border-zinc-200">
        <div className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
          <span className="text-indigo-600 text-lg leading-none">+</span> Registro de amostras
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Escaneie ou digite os códigos de barras das amostras coletadas para envio à matriz.
        </p>

        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="input-temperatura-envio"
                className="text-xs font-semibold text-sky-950 flex items-center gap-1.5"
              >
                <Thermometer className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Temperatura de envio do lote (°C)</span>
              </label>
              <span className="text-[11px] text-sky-700 font-medium">
                Temperatura na saída da unidade
              </span>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1 sm:max-w-[240px]">
                <input
                  id="input-temperatura-envio"
                  type="text"
                  inputMode="decimal"
                  value={temperaturaEnvio}
                  onChange={(e) => setTemperaturaEnvio(e.target.value)}
                  placeholder="Ex: 4,5 °C ou 2 a 8 °C"
                  className="w-full h-9 rounded-lg border border-sky-200 bg-white pl-3 pr-9 text-sm font-medium text-zinc-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-sky-600 pointer-events-none">
                  °C
                </span>
              </div>
              <p className="text-[11px] text-zinc-500">
                Informe a temperatura térmica da caixa/lote ao sair da unidade.
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-600">Códigos de barras</label>
              <span className="text-[11px] text-zinc-500">
                Padrão aceito: <strong className="text-zinc-700">{descricaoPadraoColeta}</strong>
              </span>
            </div>
            <textarea
              value={barcodesText}
              onChange={(e) => setBarcodesText(e.target.value)}
              placeholder="Escaneie ou digite os códigos aqui..."
              className={`w-full min-h-[140px] rounded-lg border px-3 py-2 text-sm outline-none transition-all ${
                codigosForaPadrao.length > 0
                  ? 'border-red-500 bg-red-50/40 text-red-700 focus:border-red-500 focus:ring-1 focus:ring-red-500'
                  : 'border-zinc-300 text-zinc-900 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500'
              }`}
            />
            {codigosForaPadrao.length > 0 && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 space-y-1">
                <p className="font-semibold">
                  Código fora do padrão ({descricaoPadraoColeta}). Bipe novamente:
                </p>
                <p className="font-mono font-bold text-red-600 break-all">
                  {codigosForaPadrao.join(', ')}
                </p>
              </div>
            )}
          </div>

          {jaEnviouLoteHoje ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold text-amber-800 flex flex-wrap items-center justify-between gap-2">
              <span>⚠️ Esta unidade já enviou o lote do dia de hoje. Não é permitido enviar mais de um lote por dia.</span>
              <button
                type="button"
                onClick={() => {
                  const hoje = isoToday();
                  const targetUnit = units.find(
                    (u) => String(u.id) === String(registerUnitId) || u.code === registerUnitId
                  );
                  const eventosHoje = events.filter((e) => {
                    if (e.event_type !== 'sent') return false;
                    if (String(e.send_date || '').trim() !== hoje) return false;
                    return isUnidadeMatch(String(e.unit_id || ''), String(e.unit_name || ''), registerUnitId, targetUnit);
                  });
                  const eventoCaixa = [...eventosHoje].reverse().find((e) => e.box_status);
                  const parsedCaixa = eventoCaixa?.box_status
                    ? String(eventoCaixa.box_status).split('|').map((t) => t.trim())
                    : [];
                  const boxToken = parsedCaixa.find((t) => t.startsWith('boxes:'));
                  const refToken = parsedCaixa.find((t) => t.startsWith('ref:') || t.startsWith('dates:'));
                  const qtdAmostrasHoje = eventosHoje
                    .map((e) => String(e.barcode || '').trim())
                    .filter((b) => b && b !== '__BOX__').length;
                  const evRef = eventoCaixa || eventosHoje[0];

                  const dadosReimpressao: DadosEtiquetaLote = {
                    unidadeNome: nomeUnidadeSelecionada,
                    dataEnvio: hoje,
                    horaEnvio: evRef?.send_time || (evRef?.event_timestamp ? String(evRef.event_timestamp).slice(11, 16) : undefined),
                    qtdAmostras: qtdAmostrasHoje,
                    boxStatusEnvio: parsedCaixa.includes('sent') ? 'sent' : 'not_sent',
                    boxQuantity: boxToken ? Math.max(1, parseInt(boxToken.split(':')[1], 10) || 1) : 1,
                    boxRefDates: refToken ? refToken.split(':')[1].split(',').filter(Boolean) : [],
                    loteId: evRef?.batch_id || `lote_${registerUnitId}_${hoje}`,
                    usuarioNome: evRef?.user_name || user?.full_name?.trim() || user?.username?.trim() || session?.nome?.trim() || undefined,
                    temperaturaEnvio: evRef?.send_temperature || null,
                  };
                  setDadosEtiquetaImpressao(dadosReimpressao);
                  setModalImpressaoAberto(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer shadow-2xs"
              >
                <Printer className="h-3.5 w-3.5" />
                Reimprimir Etiqueta
              </button>
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <div className="text-xs text-zinc-500">
              {parsedBarcodes.length} código(s) informado(s)
              {boxStatusEnvio ? ` · Status da caixa: ${boxStatusEnvio === 'sent' ? `Enviado (${boxQuantity} cx)` : 'Não enviado'}` : ''}
              {temperaturaEnvio.trim() ? ` · Temp.: ${temperaturaEnvio.trim()}${temperaturaEnvio.includes('°') ? '' : ' °C'}` : ''}
            </div>
            <button
              type="button"
              onClick={handleAbrirConfirmacao}
              disabled={registering || !registerUnitId || jaEnviouLoteHoje || temDataCaixaJaEnviada || (parsedBarcodes.length === 0 && !boxStatusEnvio)}
              className="w-full sm:w-auto min-w-[220px] min-h-[44px] flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-xs cursor-pointer"
            >
              {registering ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Registrar Envios
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-white shadow-sm border border-zinc-200 overflow-hidden">
        <div className="px-5 py-4 bg-[#F2F2F2]">
          <div className="text-[22px] font-semibold tracking-[-0.02em] text-zinc-900">Últimos registros</div>
        </div>
        <div className="overflow-x-auto">
          {!isMobile ? (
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
                  const codigoValido = isCodigoAmostraPadraoValido(e.barcode, configColeta);

                  return (
                    <tr key={e.id} className="border-b border-[#E5E7EB] last:border-b-0">
                      <td className="px-4 py-4 text-[15px] font-medium">
                        <span className={codigoValido ? 'text-[#111827]' : 'text-red-600 font-bold'}>
                          {e.barcode}
                        </span>
                        {!codigoValido && (
                          <span className="block text-[11px] font-semibold text-red-600">
                            Fora do padrão — bipar novamente
                          </span>
                        )}
                      </td>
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
          ) : (
          /* Versão em Cards para Mobile (< 768px) */
          <div className="divide-y divide-zinc-200 p-3 space-y-3">
            {lastEvents.length === 0 ? (
              <div className="py-8 text-center text-sm text-zinc-500">
                Nenhum registro encontrado.
              </div>
            ) : (
              lastEvents.map((e) => {
                const tipoMeta = obterMetaTipoRegistro(e.event_type);
                const codigoValido = isCodigoAmostraPadraoValido(e.barcode, configColeta);

                return (
                  <div
                    key={`mobile-${e.id}`}
                    className="bg-white border border-zinc-200 rounded-xl p-3.5 shadow-2xs space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={`text-sm font-bold font-mono px-2 py-0.5 rounded border inline-block ${
                            codigoValido
                              ? 'text-zinc-900 bg-zinc-100 border-zinc-200'
                              : 'text-red-600 bg-red-50 border-red-200'
                          }`}
                        >
                          {e.barcode}
                        </span>
                        {!codigoValido && (
                          <span className="block text-[11px] font-semibold text-red-600 mt-0.5">
                            Fora do padrão — bipar novamente
                          </span>
                        )}
                      </div>
                      <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold ${tipoMeta.className}`}>
                        {tipoMeta.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-zinc-50 p-2 rounded-lg border border-zinc-100">
                      <div>
                        <span className="text-[10px] font-bold text-zinc-400 uppercase block">Unidade</span>
                        <span className="font-semibold text-zinc-700 truncate block">{e.unit_name || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-zinc-400 uppercase block">Usuário</span>
                        <span className="font-medium text-zinc-700 truncate block">{e.user_name || '-'}</span>
                      </div>
                    </div>

                    <div className="text-[11px] text-zinc-400 text-right">
                      {formatarDataHoraRegistro(e.event_timestamp)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          )}
        </div>
      </div>

      {/* Modal de Confirmação de Registro de Envios */}
      {modalConfirmacaoAberto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-confirmacao"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            {/* Cabeçalho */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-zinc-100 bg-gradient-to-r from-indigo-50/60 via-white to-white">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-100/80 text-indigo-700">
                  <Send className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="titulo-modal-confirmacao" className="text-base font-bold text-zinc-900">
                    Confirmar Registro de Envios
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Revise os dados da remessa antes de confirmar o envio à Matriz
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConfirmacaoAberto(false)}
                disabled={registering}
                className="p-2 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Corpo do Modal */}
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              {/* Unidade e Data */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5">
                  <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block">
                    Unidade de Origem
                  </span>
                  <div className="flex items-center gap-2 mt-1.5 font-bold text-zinc-900 text-sm">
                    <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span className="truncate">{nomeUnidadeSelecionada}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5">
                  <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block">
                    Data do Envio
                  </span>
                  <div className="flex items-center gap-2 mt-1.5 font-bold text-zinc-900 text-sm">
                    <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>{formatarDataBr(isoToday())}</span>
                  </div>
                </div>
              </div>

              {/* Status do Malote / Caixas */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-600 flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-indigo-600" />
                    Status da Caixa / Malote Físico
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      boxStatusEnvio === 'sent'
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : boxStatusEnvio === 'not_sent'
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {boxStatusEnvio === 'sent'
                      ? `Enviado (${boxQuantity} ${boxQuantity > 1 ? 'caixas' : 'caixa'})`
                      : boxStatusEnvio === 'not_sent'
                      ? 'Não enviado'
                      : 'Não informado'}
                  </span>
                </div>

                {boxStatusEnvio === 'sent' && datasReferentesParaExibicao.length > 0 ? (
                  <div className="pt-2 border-t border-zinc-200/80">
                    <span className="text-[11px] font-medium text-zinc-500 block mb-1.5">
                      Dias referentes das caixas:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {datasReferentesParaExibicao.map((dt, idx) => (
                        <span
                          key={`${dt}-${idx}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold"
                        >
                          <Calendar className="w-3 h-3 text-indigo-500" />
                          Caixa {idx + 1}: {formatarDataBr(dt)}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Amostras / Códigos de Barras */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-600 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-indigo-600" />
                    Amostras Registradas
                  </span>
                  <span className="text-xs font-bold text-zinc-900 bg-white px-2.5 py-0.5 rounded-lg border border-zinc-200">
                    {parsedBarcodes.length} {parsedBarcodes.length === 1 ? 'código' : 'códigos'}
                  </span>
                </div>

                {parsedBarcodes.length > 0 ? (
                  <div className="max-h-28 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-2.5 flex flex-wrap gap-1.5">
                    {parsedBarcodes.map((code, i) => (
                      <span
                        key={`${code}-${i}`}
                        className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 text-xs font-mono border border-zinc-200"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 italic">
                    Nenhum código de barras escaneado (será registrado apenas o envio da caixa física).
                  </p>
                )}
              </div>

              {/* Aviso de Confirmação */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Após confirmar, este lote será transmitido para o módulo de <strong>Conferência da Matriz</strong> e <strong>Receitas Financeiras</strong>. Não será possível enviar outro lote para esta unidade hoje.
                </span>
              </div>
            </div>

            {/* Rodapé com Ações */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-zinc-100 bg-zinc-50">
              <button
                type="button"
                onClick={() => setModalConfirmacaoAberto(false)}
                disabled={registering}
                className="px-4 py-2 rounded-xl border border-zinc-300 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer disabled:opacity-50"
              >
                Voltar e Editar
              </button>
              <button
                type="button"
                onClick={executarEnvioAmostras}
                disabled={registering}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-sm transition cursor-pointer disabled:opacity-60 flex items-center gap-2"
              >
                {registering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Confirmar e Registrar Envio
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* TELA DE IMPRESSÃO DA ETIQUETA (50x25mm) APÓS CONFIRMAR E REGISTRAR ENVIO */}
      {modalImpressaoAberto && dadosEtiquetaImpressao ? (
        <div
          data-testid="modal-impressao-etiqueta"
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Impressão da Etiqueta do Lote"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-zinc-200 animate-in zoom-in-95 duration-200 space-y-5">
            <div className="flex items-start justify-between border-b border-zinc-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200 shadow-2xs">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Impressão da Etiqueta do Lote
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Etiqueta térmica de 50x25mm para identificação da remessa
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalImpressaoAberto(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Notificação de sucesso do registro */}
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2 font-medium">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                ✓
              </span>
              <span>Lote registrado com sucesso! A impressão da etiqueta foi acionada.</span>
            </div>

            {/* Pré-visualização da etiqueta 50x25mm */}
            <EtiquetaLote50x25Preview
              dados={dadosEtiquetaImpressao}
              onImprimir={() => imprimirEtiquetaLote50x25(dadosEtiquetaImpressao)}
              mostrarBotao={false}
            />

            {/* Resumo compacto */}
            <div className="grid grid-cols-2 gap-2 text-xs bg-zinc-50 p-3 rounded-xl border border-zinc-200">
              <div>
                <span className="text-zinc-500 block text-[11px]">Unidade:</span>
                <span className="font-bold text-zinc-900">{dadosEtiquetaImpressao.unidadeNome}</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[11px]">Data do Envio:</span>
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
                  {dadosEtiquetaImpressao.boxStatusEnvio === 'sent'
                    ? `Enviado (${dadosEtiquetaImpressao.boxQuantity || 1} cx)`
                    : 'Não enviado'}
                </span>
              </div>
            </div>

            {/* Ações do Rodapé */}
            <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-zinc-100">
              {!isContextoUnidade && (
                <button
                  type="button"
                  onClick={() => {
                    setModalImpressaoAberto(false);
                    const dataDestino = dadosEtiquetaImpressao?.dataEnvio || isoToday();
                    navigate(`/app/coleta?data=${encodeURIComponent(dataDestino)}`);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                >
                  Ver na Triagem de Amostras
                </button>
              )}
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
                className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-sm transition cursor-pointer flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Etiqueta (50x25)</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal de Alerta: Quantidade de Caixas x Datas Informadas */}
      {modalErroDatasCaixas ? (
        <div
          data-testid="modal-erro-datas-caixas"
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-label="Atenção: Datas das caixas incompletas"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-zinc-200 animate-in zoom-in-95 duration-200 text-center space-y-5">
            {/* Ícone de Atenção */}
            <div className="relative mx-auto flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 shadow-xs">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-gray-900">
                Datas referentes incompletas
              </h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                Você selecionou{' '}
                <span className="font-bold text-gray-900">
                  {modalErroDatasCaixas.qtdCaixas} caixas
                </span>
                , mas informou apenas{' '}
                <span className="font-bold text-gray-900">
                  {modalErroDatasCaixas.qtdDatas} data(s) referente(s)
                </span>
                .
              </p>
              <div className="pt-2">
                <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-3 text-xs text-amber-900 font-medium leading-relaxed">
                  Selecione uma data diferente para cada caixa antes de confirmar o envio do lote.
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setModalErroDatasCaixas(null)}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 shadow-sm hover:shadow transition cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AmostrasShell>
  );
}
