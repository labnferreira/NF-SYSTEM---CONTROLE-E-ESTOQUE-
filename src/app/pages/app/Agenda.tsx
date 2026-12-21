import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Calendar as CalendarIcon,
  Plus,
  Clock,
  Sparkles,
  Users,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  MapPin,
  Send,
  BellRing,
} from 'lucide-react';
import type {
  AgendamentoColetaDomiciliar,
  SlotHorarioDia,
  StatusAgendamentoColeta,
  ColetadorResponsavel,
  CategoriaAgendamento,
} from '../../types/agendaColeta';
import {
  AGENDA_COLETAS_UPDATED_EVENT,
  carregarAgendamentos,
  salvarAgendamento,
  excluirAgendamento,
  atualizarStatusAgendamento,
  gerarSlotsDoDia,
  isHorarioPassado,
  carregarColetadoresMatriz,
  listarAgendamentosLocal,
  obterDataEHoraAtual,
} from '../../services/agendaColetaService';
import { extrairArquivoOuTextoDoClipboard } from '../../services/agendaWorklabOcrService';
import {
  listarCategoriasAgendaCustomizadas,
  salvarCategoriaAgendaCustomizada,
  removerCategoriaAgendaCustomizada,
  type CategoriaAgendaCustomizada,
} from '../../services/agendaCategoriasService';
import { AgendaCalendario } from './agenda/AgendaCalendario';
import { GradeHorariosDia } from './agenda/GradeHorariosDia';
import { ModalNovoAgendamento } from './agenda/ModalNovoAgendamento';
import { ComprovanteAgendamento } from './agenda/ComprovanteAgendamento';
import { ModalCriarAlarmeCelular } from '../../components/ModalCriarAlarmeCelular';
import { lerDadosAlarmeDaQuery, type DadosAlarmeCelular } from '../../utils/alarmeCelular';

const INTERVALO_AUTO_ATUALIZACAO_AGENDA_MS = 15000; // 15 segundos com aba visível
const INTERVALO_RELOGIO_SLOTS_MS = 30000; // 30 segundos para atualizar virada de horários/dia

const gerarAssinaturaAgendamentos = (lista: AgendamentoColetaDomiciliar[]): string => {
  if (!Array.isArray(lista) || lista.length === 0) return '';
  return lista
    .map(
      (a) =>
        `${a.id}|${a.atualizadoEm || ''}|${a.status || ''}|${a.data || ''}|${a.horario || ''}|${
          a.coletadorResponsavel?.id || ''
        }|${a.paciente?.nome || ''}|${a.criadoPor || ''}`
    )
    .sort()
    .join(';;');
};

export default function Agenda() {
  const [relogioAtual, setRelogioAtual] = useState<{ hojeYMD: string; horaAtual: string }>(() =>
    obterDataEHoraAtual()
  );
  const hojeYMD = relogioAtual.hojeYMD;
  const [anoInicial, mesInicial] = hojeYMD.split('-').map(Number);

  // Estados principais
  const [dataSelecionada, setDataSelecionada] = useState<string>(hojeYMD);
  const [anoMesAtual, setAnoMesAtual] = useState<{ ano: number; mes: number }>({
    ano: anoInicial,
    mes: mesInicial,
  });
  const [coletadorFiltroId, setColetadorFiltroId] = useState<string>('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<'todos' | CategoriaAgendamento>('todos');
  const [categoriasCustomizadas, setCategoriasCustomizadas] = useState<CategoriaAgendaCustomizada[]>(
    () => listarCategoriasAgendaCustomizadas()
  );
  const [modalNovaAgendaAberto, setModalNovaAgendaAberto] = useState(false);
  const [novoNomeAgenda, setNovoNomeAgenda] = useState('');
  const [novoEmojiAgenda, setNovoEmojiAgenda] = useState('📅');
  const [agendamentos, setAgendamentos] = useState<AgendamentoColetaDomiciliar[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const assinaturaAgendamentosRef = useRef<string | null>(null);
  const sincronizandoRef = useRef<boolean>(false);
  const montadoRef = useRef<boolean>(true);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
    };
  }, []);

  // Modais
  const [modalAgendamentoAberto, setModalAgendamentoAberto] = useState<boolean>(false);
  const [slotHorarioSelecionado, setSlotHorarioSelecionado] = useState<string>('07:30');
  const [categoriaModalForcada, setCategoriaModalForcada] = useState<CategoriaAgendamento | null>(null);
  const [agendamentoEmEdicao, setAgendamentoEmEdicao] = useState<AgendamentoColetaDomiciliar | null>(
    null
  );
  const [agendamentoParaComprovante, setAgendamentoParaComprovante] =
    useState<AgendamentoColetaDomiciliar | null>(null);
  const [dadosAlarmeCelular, setDadosAlarmeCelular] = useState<DadosAlarmeCelular | null>(() =>
    typeof window !== 'undefined' ? lerDadosAlarmeDaQuery(window.location.search) : null
  );
  const [imagemPrintPasted, setImagemPrintPasted] = useState<File | Blob | null>(null);
  const [textoPrintPasted, setTextoPrintPasted] = useState<string | null>(null);

  const [coletadores, setColetadores] = useState<ColetadorResponsavel[]>([]);

  const aplicarAgendamentosSeMudou = useCallback((lista: AgendamentoColetaDomiciliar[]) => {
    if (!montadoRef.current) return;
    const segura = Array.isArray(lista) ? lista : [];
    const novaAssinatura = gerarAssinaturaAgendamentos(segura);
    if (novaAssinatura === assinaturaAgendamentosRef.current) {
      return;
    }
    assinaturaAgendamentosRef.current = novaAssinatura;
    setAgendamentos(segura);
  }, []);

  // Carrega coletadores elegíveis da Matriz (Técnico de Lab / Aux. Laboratório e Analista de Nível Superior)
  const carregarColetadores = useCallback(async () => {
    try {
      const prom = carregarColetadoresMatriz?.();
      if (prom && typeof prom.then === 'function') {
        const lista = await prom;
        if (montadoRef.current && Array.isArray(lista) && lista.length > 0) {
          setColetadores(lista);
        }
      }
    } catch {
      // silencioso
    }
  }, []);

  useEffect(() => {
    void carregarColetadores();
  }, [carregarColetadores]);

  // Carrega agendamentos (suporta modo silencioso para auto-atualização sem piscar tela)
  const carregarDados = useCallback(
    async (opcoes?: { silencioso?: boolean }) => {
      if (sincronizandoRef.current) return;
      sincronizandoRef.current = true;
      const silencioso = Boolean(opcoes?.silencioso);
      if (!silencioso) {
        setCarregando(true);
      }
      try {
        const lista = await carregarAgendamentos();
        aplicarAgendamentosSeMudou(lista);
      } catch (err) {
        if (!silencioso) {
          console.error('Erro ao carregar agendamentos:', err);
        }
      } finally {
        sincronizandoRef.current = false;
        if (!silencioso && montadoRef.current) {
          setCarregando(false);
        }
      }
    },
    [aplicarAgendamentosSeMudou]
  );

  // Detecta abertura via botão "CRIAR ALARME" da notificação (?criarAlarme=1&...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const verificarQueryAlarme = () => {
      const dados = lerDadosAlarmeDaQuery(window.location.search);
      if (dados) {
        setDadosAlarmeCelular(dados);
      }
    };
    verificarQueryAlarme();
    window.addEventListener('popstate', verificarQueryAlarme);
    return () => {
      window.removeEventListener('popstate', verificarQueryAlarme);
    };
  }, []);

  const handleFecharModalAlarmeCelular = useCallback(() => {
    setDadosAlarmeCelular(null);
    if (typeof window !== 'undefined' && window.location.search.includes('criarAlarme=')) {
      try {
        const url = new URL(window.location.href);
        ['criarAlarme', 'data', 'horario', 'paciente', 'endereco', 'categoria', 'antecedencia'].forEach(
          (k) => url.searchParams.delete(k)
        );
        const novaUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', novaUrl);
      } catch {
        // ignora
      }
    }
  }, []);

  // Carga inicial
  useEffect(() => {
    void carregarDados();
  }, [carregarDados]);

  // Auto-atualização contínua sempre que necessário:
  // 1) Polling silencioso a cada 15s enquanto a aba estiver visível e online
  // 2) Ao voltar para a aba / desbloquear celular (visibilitychange / focus)
  // 3) Ao reconectar à internet (online)
  // 4) Ao receber atualização local ou de outra aba (AGENDA_COLETAS_UPDATED_EVENT / storage)
  // 5) Ao receber Web Push de coleta pelo Service Worker (AGENDA_PUSH_RECEIVED)
  useEffect(() => {
    const atualizarSeVisivel = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void carregarDados({ silencioso: true });
    };

    const intervalId = setInterval(atualizarSeVisivel, INTERVALO_AUTO_ATUALIZACAO_AGENDA_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setRelogioAtual(obterDataEHoraAtual());
        void carregarDados({ silencioso: true });
      }
    };

    const handleFocus = () => {
      setRelogioAtual(obterDataEHoraAtual());
      void carregarDados({ silencioso: true });
    };

    const handleOnline = () => {
      void carregarDados({ silencioso: true });
      void carregarColetadores();
    };

    const handleAgendaLocalAtualizada = (event: Event) => {
      const detail = (event as CustomEvent<AgendamentoColetaDomiciliar[]>)?.detail;
      if (Array.isArray(detail)) {
        aplicarAgendamentosSeMudou(detail);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'nf_agenda_coletas_domiciliares_v1') {
        aplicarAgendamentosSeMudou(listarAgendamentosLocal());
      }
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'AGENDA_PUSH_RECEIVED') {
        void carregarDados({ silencioso: true });
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener(AGENDA_COLETAS_UPDATED_EVENT, handleAgendaLocalAtualizada);
    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener(AGENDA_COLETAS_UPDATED_EVENT, handleAgendaLocalAtualizada);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [carregarDados, carregarColetadores, aplicarAgendamentosSeMudou]);

  // Atualiza automaticamente o relógio dos slots (horários passados e virada do dia)
  useEffect(() => {
    const timer = setInterval(() => {
      const proximo = obterDataEHoraAtual();
      setRelogioAtual((prev) => {
        if (prev.hojeYMD === proximo.hojeYMD && prev.horaAtual === proximo.horaAtual) {
          return prev;
        }
        // Se virou o dia e o usuário estava olhando "hoje", acompanha o novo dia automaticamente
        if (prev.hojeYMD !== proximo.hojeYMD) {
          setDataSelecionada((dataAtual) => (dataAtual === prev.hojeYMD ? proximo.hojeYMD : dataAtual));
        }
        return proximo;
      });
    }, INTERVALO_RELOGIO_SLOTS_MS);

    return () => clearInterval(timer);
  }, []);

  // Captura global de Ctrl+V na página para abrir o modal direto ao colar print ou texto
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (modalAgendamentoAberto) return;
      const conteudo = extrairArquivoOuTextoDoClipboard(e);
      if (!conteudo) return;

      if (conteudo.tipo === 'imagem') {
        e.preventDefault();
        setImagemPrintPasted(conteudo.blob);
        setTextoPrintPasted(null);
        setAgendamentoEmEdicao(null);
        setModalAgendamentoAberto(true);
      } else if (conteudo.tipo === 'texto') {
        const t = conteudo.texto.toUpperCase();
        if (
          t.includes('PACIENTE') ||
          t.includes('FICHÁRIO') ||
          t.includes('ENDEREÇO') ||
          t.includes('CPF') ||
          t.includes('DIAGNÓSTICO')
        ) {
          e.preventDefault();
          setTextoPrintPasted(conteudo.texto);
          setImagemPrintPasted(null);
          setAgendamentoEmEdicao(null);
          setModalAgendamentoAberto(true);
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    document.addEventListener('paste', handleGlobalPaste);
    return () => {
      window.removeEventListener('paste', handleGlobalPaste);
      document.removeEventListener('paste', handleGlobalPaste);
    };
  }, [modalAgendamentoAberto]);

  // Navegação no calendário
  const handleNavegarMes = (delta: number) => {
    setAnoMesAtual((prev) => {
      let novoMes = prev.mes + delta;
      let novoAno = prev.ano;
      if (novoMes > 12) {
        novoMes = 1;
        novoAno += 1;
      } else if (novoMes < 1) {
        novoMes = 12;
        novoAno -= 1;
      }
      return { ano: novoAno, mes: novoMes };
    });
  };

  const handleIrParaHoje = () => {
    const { hojeYMD: agoraYMD, horaAtual } = obterDataEHoraAtual();
    const [ano, mes] = agoraYMD.split('-').map(Number);
    setRelogioAtual({ hojeYMD: agoraYMD, horaAtual });
    setAnoMesAtual({ ano, mes });
    setDataSelecionada(agoraYMD);
  };

  // Lista filtrada por modalidade de atendimento (Coleta, Citologia, ECG)
  const agendamentosFiltrados = useMemo(() => {
    if (categoriaFiltro === 'todos') return agendamentos;
    return agendamentos.filter((a) => (a.categoria || 'coleta_domiciliar') === categoriaFiltro);
  }, [agendamentos, categoriaFiltro]);

  // Calcula os slots de 30 minutos do dia selecionado (reativo ao relógio local, equipe e modalidade)
  const slotsDoDia: SlotHorarioDia[] = useMemo(() => {
    return gerarSlotsDoDia(
      dataSelecionada,
      agendamentosFiltrados,
      coletadorFiltroId,
      relogioAtual.horaAtual,
      coletadores.length,
      categoriaFiltro
    );
  }, [
    dataSelecionada,
    agendamentosFiltrados,
    coletadorFiltroId,
    relogioAtual.horaAtual,
    coletadores.length,
    categoriaFiltro,
  ]);

  // Métricas do Topo
  const metricas = useMemo(() => {
    const lista = Array.isArray(agendamentosFiltrados) ? agendamentosFiltrados : [];
    const coletasHoje = lista.filter((a) => a && a.data === hojeYMD && a.status !== 'cancelado');
    const slotsHojeLivres = gerarSlotsDoDia(
      hojeYMD,
      lista,
      coletadorFiltroId,
      relogioAtual.horaAtual,
      coletadores.length,
      categoriaFiltro
    ).filter((s) => s.disponivel).length;

    const anoMesStr = `${anoMesAtual.ano}-${String(anoMesAtual.mes).padStart(2, '0')}`;
    const coletasMes = lista.filter(
      (a) => a && a.data?.startsWith(anoMesStr) && a.status !== 'cancelado'
    );

    return {
      totalMes: coletasMes.length,
      hojeTotal: coletasHoje.length,
      hojeLivres: slotsHojeLivres,
      coletadoresAtivos: Array.isArray(coletadores) ? coletadores.length : 0,
    };
  }, [
    agendamentosFiltrados,
    hojeYMD,
    anoMesAtual,
    coletadores,
    coletadorFiltroId,
    relogioAtual.horaAtual,
    categoriaFiltro,
  ]);

  // Handlers de Agendamento
  const handleAbrirNovoAgendamentoNoSlot = (
    horario: string,
    categoriaForcada?: CategoriaAgendamento
  ) => {
    if (isHorarioPassado(dataSelecionada, horario)) {
      alert('Não é possível realizar agendamentos para horários que já passaram hoje.');
      return;
    }
    setAgendamentoEmEdicao(null);
    setImagemPrintPasted(null);
    setTextoPrintPasted(null);
    setCategoriaModalForcada(categoriaForcada || null);
    setSlotHorarioSelecionado(horario);
    setModalAgendamentoAberto(true);
  };

  const handleAbrirEdicao = (ag: AgendamentoColetaDomiciliar) => {
    setAgendamentoEmEdicao(ag);
    setSlotHorarioSelecionado(ag.horario);
    setModalAgendamentoAberto(true);
  };

  const handleSalvarAgendamento = async (novo: AgendamentoColetaDomiciliar) => {
    await salvarAgendamento(novo);
    // Atualiza estado local imediatamente
    setAgendamentos((prev) => {
      const idx = prev.findIndex((item) => item.id === novo.id);
      const proxima =
        idx !== -1
          ? prev.map((item, i) => (i === idx ? novo : item))
          : [...prev, novo];
      assinaturaAgendamentosRef.current = gerarAssinaturaAgendamentos(proxima);
      return proxima;
    });
  };

  const handleExcluirAgendamento = async (id: string) => {
    await excluirAgendamento(id);
    setAgendamentos((prev) => {
      const proxima = prev.filter((item) => item.id !== id);
      assinaturaAgendamentosRef.current = gerarAssinaturaAgendamentos(proxima);
      return proxima;
    });
  };

  const handleAtualizarStatus = async (id: string, novoStatus: StatusAgendamentoColeta) => {
    const atualizado = await atualizarStatusAgendamento(id, novoStatus);
    if (atualizado) {
      setAgendamentos((prev) => {
        const proxima = prev.map((item) => (item.id === id ? { ...item, status: novoStatus } : item));
        assinaturaAgendamentosRef.current = gerarAssinaturaAgendamentos(proxima);
        return proxima;
      });
    }
  };

  return (
    <div className="flex flex-col gap-4 sm:gap-5 p-0.5 sm:p-2 max-w-full mx-auto w-full min-w-0">
      {/* 1. Header Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2952F3] border border-blue-200 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">
              Módulo Operacional
            </span>
            <span className="text-xs text-gray-400">•</span>
            <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap">
              <Sparkles className="w-3 h-3 text-purple-600 shrink-0" />
              Leitor OCR Worklab
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-gray-900 mt-1.5 flex items-center gap-2.5">
            <CalendarIcon className="w-6 h-6 sm:w-7 sm:h-7 text-[#2952F3] shrink-0" />
            <span className="leading-tight">Agenda de Coletas, Citologias e ECG</span>
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1 font-medium">
            Agendamento de coletas domiciliares, citologias e eletrocardiogramas com horários, alarmes e roteiros
          </p>
        </div>

        {/* Botões de Ação do Topo */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAgendamentoEmEdicao(null);
              setImagemPrintPasted(null);
              setTextoPrintPasted(null);
              setCategoriaModalForcada(null);
              setSlotHorarioSelecionado('07:30');
              if (dataSelecionada < hojeYMD) {
                setDataSelecionada(hojeYMD);
              }
              setModalAgendamentoAberto(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#2952F3] hover:bg-blue-700 text-white rounded-2xl text-xs font-black shadow-md transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Agendamento</span>
          </button>
        </div>
      </div>

      {/* 1.1 Seletor de Modalidades (Filtros Rápidos com Scroll Fluído Mobile) */}
      <div className="flex items-center gap-2 bg-white p-2 sm:p-2.5 rounded-2xl border border-gray-200 shadow-xs overflow-x-auto no-scrollbar pb-2 sm:pb-2.5">
        <button
          type="button"
          onClick={() => setCategoriaFiltro('todos')}
          className={`shrink-0 flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer ${categoriaFiltro === 'todos'
            ? 'bg-slate-900 text-white shadow-xs'
            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
            }`}
        >
          <span>Todos</span>
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-full ${categoriaFiltro === 'todos' ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-700'
              }`}
          >
            {agendamentos.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCategoriaFiltro('coleta_domiciliar')}
          className={`shrink-0 flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer ${categoriaFiltro === 'coleta_domiciliar'
            ? 'bg-[#2952F3] text-white shadow-xs'
            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
            }`}
        >
          <span>🩸 Coletas Domiciliares</span>
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-full ${categoriaFiltro === 'coleta_domiciliar'
              ? 'bg-white/20 text-white'
              : 'bg-blue-100 text-blue-800'
              }`}
          >
            {agendamentos.filter((a) => !a.categoria || a.categoria === 'coleta_domiciliar').length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCategoriaFiltro('citologia')}
          className={`shrink-0 flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer ${categoriaFiltro === 'citologia'
            ? 'bg-purple-600 text-white shadow-xs'
            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
            }`}
        >
          <span>🔬 Citologias (Preventivo)</span>
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-full ${categoriaFiltro === 'citologia'
              ? 'bg-white/20 text-white'
              : 'bg-purple-100 text-purple-800'
              }`}
          >
            {agendamentos.filter((a) => a.categoria === 'citologia').length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCategoriaFiltro('eletrocardiograma')}
          className={`shrink-0 flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer ${categoriaFiltro === 'eletrocardiograma'
            ? 'bg-rose-600 text-white shadow-xs'
            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
            }`}
        >
          <span>🫀 Eletrocardiograma (ECG)</span>
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-full ${categoriaFiltro === 'eletrocardiograma'
              ? 'bg-white/20 text-white'
              : 'bg-rose-100 text-rose-800'
              }`}
          >
            {agendamentos.filter((a) => a.categoria === 'eletrocardiograma').length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCategoriaFiltro('medico')}
          className={`shrink-0 flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer ${categoriaFiltro === 'medico'
            ? 'bg-teal-600 text-white shadow-xs'
            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
            }`}
        >
          <span>🩺 Médicos</span>
          <span
            className={`text-[10px] font-black px-2 py-0.5 rounded-full ${categoriaFiltro === 'medico'
              ? 'bg-white/20 text-white'
              : 'bg-teal-100 text-teal-800'
              }`}
          >
            {agendamentos.filter((a) => a.categoria === 'medico').length}
          </span>
        </button>

        {categoriasCustomizadas.map((cat) => (
          <div key={cat.id} className="relative inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setCategoriaFiltro(cat.id)}
              className={`shrink-0 flex items-center gap-2 pl-4 pr-7 py-2 min-h-[40px] rounded-xl text-xs font-bold transition cursor-pointer ${categoriaFiltro === cat.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                }`}
            >
              <span>
                {cat.emoji} {cat.nome}
              </span>
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded-full ${categoriaFiltro === cat.id
                  ? 'bg-white/20 text-white'
                  : 'bg-indigo-100 text-indigo-800'
                  }`}
              >
                {agendamentos.filter((a) => a.categoria === cat.id).length}
              </span>
            </button>
            <button
              type="button"
              title={`Excluir ${cat.nome}`}
              onClick={(e) => {
                e.stopPropagation();
                removerCategoriaAgendaCustomizada(cat.id);
                setCategoriasCustomizadas(listarCategoriasAgendaCustomizadas());
                if (categoriaFiltro === cat.id) setCategoriaFiltro('todos');
              }}
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black transition cursor-pointer ${categoriaFiltro === cat.id
                ? 'text-white/80 hover:text-white hover:bg-white/20'
                : 'text-gray-400 hover:text-rose-600 hover:bg-rose-50'
                }`}
            >
              ×
            </button>
          </div>
        ))}

        <button
          type="button"
          onClick={() => setModalNovaAgendaAberto(true)}
          className="shrink-0 flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl text-xs font-bold text-[#2952F3] hover:bg-blue-50 border border-dashed border-blue-300 transition cursor-pointer"
          title="Criar nova agenda / modalidade de encontro ou exame"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nova Agenda</span>
        </button>
      </div>

      {/* 2. Cards de KPIs e Métricas */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-gray-500 uppercase block truncate">
              Total no Mês
            </span>
            <div className="text-2xl font-black text-gray-900 mt-0.5">
              {metricas.totalMes}
            </div>
            <span className="text-[10px] text-gray-400 font-medium block truncate">
              Coletas agendadas
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-2xl bg-blue-50 text-[#2952F3] border border-blue-200 flex items-center justify-center">
            <CalendarIcon className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-gray-500 uppercase block truncate">
              Coletas de Hoje
            </span>
            <div className="text-2xl font-black text-gray-900 mt-0.5">
              {metricas.hojeTotal}
            </div>
            <span className="text-[10px] text-emerald-800 font-bold block truncate">
              Rotas ativas
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-2xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-gray-500 uppercase block truncate">
              Horários Livres Hoje
            </span>
            <div className="text-2xl font-black text-[#2952F3] mt-0.5">
              {metricas.hojeLivres}
            </div>
            <span className="text-[10px] text-gray-400 font-medium block truncate">
              de 24 slots (30 min)
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-gray-500 uppercase block truncate">
              Equipe de Coleta
            </span>
            <div className="text-2xl font-black text-gray-900 mt-0.5">
              {metricas.coletadoresAtivos}
            </div>
            <span className="text-[10px] text-purple-700 font-bold block truncate">
              Profissionais aptos
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-2xl bg-purple-50 text-purple-700 border border-purple-200 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Layout Principal: Calendário (Esquerda) + Grade de 30 Minutos (Direita) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start min-w-0">
        {/* Coluna Esquerda: Cartela de Calendário Mensal */}
        <div className="xl:col-span-5 w-full min-w-0">
          <AgendaCalendario
            dataSelecionada={dataSelecionada}
            onSelecionarData={setDataSelecionada}
            agendamentos={agendamentosFiltrados}
            coletadores={coletadores}
            coletadorFiltroId={coletadorFiltroId}
            categoriaFiltro={categoriaFiltro}
            onMudarColetadorFiltro={setColetadorFiltroId}
            anoMesAtual={anoMesAtual}
            onNavegarMes={handleNavegarMes}
            onIrParaHoje={handleIrParaHoje}
          />
        </div>

        {/* Coluna Direita: Grade de Horários de 30 Minutos */}
        <div className="xl:col-span-7 w-full min-w-0">
          <GradeHorariosDia
            dataSelecionada={dataSelecionada}
            slots={slotsDoDia}
            coletadores={coletadores}
            coletadorFiltroId={coletadorFiltroId}
            categoriaFiltro={categoriaFiltro}
            onAgendarNoSlot={handleAbrirNovoAgendamentoNoSlot}
            onVerComprovante={(ag) => setAgendamentoParaComprovante(ag)}
            onCriarAlarme={(ag) =>
              setDadosAlarmeCelular({
                data: ag.data,
                horario: ag.horario,
                paciente: ag.paciente.nome,
                endereco:
                  ag.categoria === 'citologia' || ag.categoria === 'eletrocardiograma'
                    ? 'Laboratório Matriz'
                    : [ag.endereco.logradouro, ag.endereco.numero, ag.endereco.bairro]
                        .filter(Boolean)
                        .join(', '),
                categoria: ag.categoria,
                antecedenciaMinutos: 0,
              })
            }
            onEditarAgendamento={handleAbrirEdicao}
            onExcluirAgendamento={handleExcluirAgendamento}
            onAtualizarStatus={handleAtualizarStatus}
          />
        </div>
      </div>

      {/* 4. Modais Integrados */}
      {/* Modal de Agendamento (com suporte a Ctrl+V de Print do Worklab) */}
      <ModalNovoAgendamento
        aberto={modalAgendamentoAberto}
        onFechar={() => {
          setModalAgendamentoAberto(false);
          setImagemPrintPasted(null);
          setTextoPrintPasted(null);
          setAgendamentoEmEdicao(null);
          setCategoriaModalForcada(null);
        }}
        dataPadrao={dataSelecionada}
        horarioPadrao={slotHorarioSelecionado}
        categoriaPadrao={
          categoriaModalForcada || (categoriaFiltro !== 'todos' ? categoriaFiltro : 'coleta_domiciliar')
        }
        coletadorPadraoId={coletadorFiltroId}
        coletadores={coletadores}
        agendamentosExistentes={agendamentos}
        agendamentoEdicao={agendamentoEmEdicao}
        imagemInicial={imagemPrintPasted}
        textoInicial={textoPrintPasted}
        onSalvar={handleSalvarAgendamento}
      />

      {/* Modal de Comprovante / Print do Agendamento */}
      <ComprovanteAgendamento
        agendamento={agendamentoParaComprovante}
        coletadores={coletadores}
        onFechar={() => setAgendamentoParaComprovante(null)}
      />

      {/* Modal de Criação de Alarme Nativo no Celular (acionado pela notificação) */}
      <ModalCriarAlarmeCelular
        dados={dadosAlarmeCelular}
        onFechar={handleFecharModalAlarmeCelular}
      />

      {/* Modal para criar Nova Agenda / Modalidade */}
      {modalNovaAgendaAberto && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">Criar Nova Agenda</h3>
              <button
                type="button"
                onClick={() => setModalNovaAgendaAberto(false)}
                className="text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                Fechar
              </button>
            </div>
            <p className="text-xs text-gray-500">
              Crie uma nova aba de agenda para encontros, exames ou atendimentos específicos.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Nome da Agenda / Encontro / Exame *
                </label>
                <input
                  type="text"
                  value={novoNomeAgenda}
                  onChange={(e) => setNovoNomeAgenda(e.target.value)}
                  placeholder="Ex: Ultrassom, Reunião Externa, Parcerias..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2952F3]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Ícone</label>
                <div className="flex flex-wrap gap-2">
                  {['📅', '🩺', '🤝', '🧪', '🏥', '📋', '🚗', '💊'].map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setNovoEmojiAgenda(em)}
                      className={`w-9 h-9 rounded-xl text-base flex items-center justify-center border transition cursor-pointer ${novoEmojiAgenda === em
                        ? 'border-[#2952F3] bg-blue-50'
                        : 'border-gray-200 hover:bg-gray-50'
                        }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalNovaAgendaAberto(false)}
                className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!novoNomeAgenda.trim()}
                onClick={() => {
                  if (!novoNomeAgenda.trim()) return;
                  const criada = salvarCategoriaAgendaCustomizada(novoNomeAgenda, novoEmojiAgenda);
                  setCategoriasCustomizadas(listarCategoriasAgendaCustomizadas());
                  setCategoriaFiltro(criada.id);
                  setNovoNomeAgenda('');
                  setModalNovaAgendaAberto(false);
                  setCategoriaModalForcada(criada.id);
                  setModalAgendamentoAberto(true);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-[#2952F3] hover:bg-blue-700 disabled:opacity-50 rounded-xl cursor-pointer"
              >
                Criar Agenda
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
