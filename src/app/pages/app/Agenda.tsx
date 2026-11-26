import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  carregarAgendamentos,
  salvarAgendamento,
  excluirAgendamento,
  atualizarStatusAgendamento,
  gerarSlotsDoDia,
  isHorarioPassado,
  COLETADORES_PADRAO,
  carregarColetadoresMatriz,
} from '../../services/agendaColetaService';
import { extrairArquivoOuTextoDoClipboard } from '../../services/agendaWorklabOcrService';
import {
  iniciarMonitoramentoAlarmes,
  solicitarPermissaoNotificacao,
  tocarSomAlarme,
} from '../../services/agendaAlertasService';
import { AgendaCalendario } from './agenda/AgendaCalendario';
import { GradeHorariosDia } from './agenda/GradeHorariosDia';
import { ModalNovoAgendamento } from './agenda/ModalNovoAgendamento';
import { ComprovanteAgendamento } from './agenda/ComprovanteAgendamento';
import { ModalAlarmeColeta } from './agenda/ModalAlarmeColeta';

export default function Agenda() {
  const hoje = new Date();
  const hojeAno = hoje.getFullYear();
  const hojeMes = String(hoje.getMonth() + 1).padStart(2, '0');
  const hojeDia = String(hoje.getDate()).padStart(2, '0');
  const hojeYMD = `${hojeAno}-${hojeMes}-${hojeDia}`;

  // Estados principais
  const [dataSelecionada, setDataSelecionada] = useState<string>(hojeYMD);
  const [anoMesAtual, setAnoMesAtual] = useState<{ ano: number; mes: number }>({
    ano: hoje.getFullYear(),
    mes: hoje.getMonth() + 1,
  });
  const [coletadorFiltroId, setColetadorFiltroId] = useState<string>('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<'todos' | CategoriaAgendamento>('todos');
  const [agendamentos, setAgendamentos] = useState<AgendamentoColetaDomiciliar[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);

  // Modais
  const [modalAgendamentoAberto, setModalAgendamentoAberto] = useState<boolean>(false);
  const [slotHorarioSelecionado, setSlotHorarioSelecionado] = useState<string>('07:30');
  const [agendamentoEmEdicao, setAgendamentoEmEdicao] = useState<AgendamentoColetaDomiciliar | null>(
    null
  );
  const [agendamentoParaComprovante, setAgendamentoParaComprovante] =
    useState<AgendamentoColetaDomiciliar | null>(null);
  const [agendamentoAlarmeAtivo, setAgendamentoAlarmeAtivo] =
    useState<AgendamentoColetaDomiciliar | null>(null);
  const [imagemPrintPasted, setImagemPrintPasted] = useState<File | Blob | null>(null);
  const [textoPrintPasted, setTextoPrintPasted] = useState<string | null>(null);

  const [coletadores, setColetadores] = useState<ColetadorResponsavel[]>(COLETADORES_PADRAO);

  // Carrega perfis elegíveis cadastrados na Matriz (Técnico de Lab / Aux. Laboratório e Analista de Nível Superior)
  useEffect(() => {
    let ativo = true;
    const prom = carregarColetadoresMatriz?.();
    if (prom && typeof prom.then === 'function') {
      prom
        .then((lista) => {
          if (ativo && Array.isArray(lista) && lista.length > 0) {
            setColetadores(lista);
          }
        })
        .catch(() => { });
    }
    return () => {
      ativo = false;
    };
  }, []);

  // Carrega agendamentos
  const carregarDados = useCallback(async () => {
    setCarregando(true);
    try {
      const lista = await carregarAgendamentos();
      setAgendamentos(lista);
    } catch (err) {
      console.error('Erro ao carregar agendamentos:', err);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  // Inicia monitoramento de alarmes 30 minutos antes
  useEffect(() => {
    const cancelarMonitoramento = iniciarMonitoramentoAlarmes(
      () => agendamentos,
      (ag) => {
        setAgendamentoAlarmeAtivo(ag);
      }
    );

    return () => {
      if (typeof cancelarMonitoramento === 'function') {
        cancelarMonitoramento();
      }
    };
  }, [agendamentos]);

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
    const now = new Date();
    setAnoMesAtual({ ano: now.getFullYear(), mes: now.getMonth() + 1 });
    setDataSelecionada(now.toISOString().slice(0, 10));
  };

  // Lista filtrada por modalidade de atendimento (Coleta, Citologia, ECG)
  const agendamentosFiltrados = useMemo(() => {
    if (categoriaFiltro === 'todos') return agendamentos;
    return agendamentos.filter((a) => (a.categoria || 'coleta_domiciliar') === categoriaFiltro);
  }, [agendamentos, categoriaFiltro]);

  // Calcula os slots de 30 minutos do dia selecionado
  const slotsDoDia: SlotHorarioDia[] = useMemo(() => {
    return gerarSlotsDoDia(dataSelecionada, agendamentosFiltrados, coletadorFiltroId);
  }, [dataSelecionada, agendamentosFiltrados, coletadorFiltroId]);

  // Métricas do Topo
  const metricas = useMemo(() => {
    const lista = Array.isArray(agendamentosFiltrados) ? agendamentosFiltrados : [];
    const coletasHoje = lista.filter((a) => a && a.data === hojeYMD && a.status !== 'cancelado');
    const livresHoje = 24 - coletasHoje.length;

    const anoMesStr = `${anoMesAtual.ano}-${String(anoMesAtual.mes).padStart(2, '0')}`;
    const coletasMes = lista.filter(
      (a) => a && a.data?.startsWith(anoMesStr) && a.status !== 'cancelado'
    );

    return {
      totalMes: coletasMes.length,
      hojeTotal: coletasHoje.length,
      hojeLivres: Math.max(0, livresHoje),
      coletadoresAtivos: Array.isArray(coletadores) ? coletadores.length : 0,
    };
  }, [agendamentosFiltrados, hojeYMD, anoMesAtual, coletadores]);

  // Handlers de Agendamento
  const handleAbrirNovoAgendamentoNoSlot = (horario: string) => {
    if (isHorarioPassado(dataSelecionada, horario)) {
      alert('Não é possível realizar agendamentos para horários que já passaram hoje.');
      return;
    }
    setAgendamentoEmEdicao(null);
    setImagemPrintPasted(null);
    setTextoPrintPasted(null);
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
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = novo;
        return copy;
      }
      return [...prev, novo];
    });
  };

  const handleExcluirAgendamento = async (id: string) => {
    await excluirAgendamento(id);
    setAgendamentos((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAtualizarStatus = async (id: string, novoStatus: StatusAgendamentoColeta) => {
    const atualizado = await atualizarStatusAgendamento(id, novoStatus);
    if (atualizado) {
      setAgendamentos((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: novoStatus } : item))
      );
    }
  };

  return (
    <div className="flex flex-col gap-6 p-4 md:p-8 max-w-7xl mx-auto w-full">
      {/* 1. Header Principal */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2952F3] border border-blue-200 text-[11px] font-bold uppercase tracking-wider">
              Módulo Operacional
            </span>
            <span className="text-xs text-gray-400">•</span>
            <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-bold flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-purple-600" />
              Leitor OCR Worklab
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-1.5 flex items-center gap-2.5">
            <CalendarIcon className="w-7 h-7 text-[#2952F3]" />
            Agenda de Coletas, Citologias e ECG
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
      </div>

      {/* 2. Cards de KPIs e Métricas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-gray-500 uppercase">
              Total no Mês
            </span>
            <div className="text-2xl font-black text-gray-900 mt-0.5">
              {metricas.totalMes}
            </div>
            <span className="text-[10px] text-gray-400 font-medium">
              Coletas agendadas
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#2952F3] border border-blue-200 flex items-center justify-center">
            <CalendarIcon className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-gray-500 uppercase">
              Coletas de Hoje
            </span>
            <div className="text-2xl font-black text-gray-900 mt-0.5">
              {metricas.hojeTotal}
            </div>
            <span className="text-[10px] text-emerald-800 font-bold">
              Rotas ativas
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-gray-500 uppercase">
              Horários Livres Hoje
            </span>
            <div className="text-2xl font-black text-[#2952F3] mt-0.5">
              {metricas.hojeLivres}
            </div>
            <span className="text-[10px] text-gray-400 font-medium">
              de 24 slots (30 min)
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-3xl border border-gray-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-gray-500 uppercase">
              Equipe de Coleta
            </span>
            <div className="text-2xl font-black text-gray-900 mt-0.5">
              {metricas.coletadoresAtivos}
            </div>
            <span className="text-[10px] text-purple-700 font-bold">
              Profissionais aptos
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-purple-50 text-purple-700 border border-purple-200 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Layout Principal: Calendário (Esquerda) + Grade de 30 Minutos (Direita) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Coluna Esquerda: Cartela de Calendário Mensal */}
        <div className="lg:col-span-5 w-full">
          <AgendaCalendario
            dataSelecionada={dataSelecionada}
            onSelecionarData={setDataSelecionada}
            agendamentos={agendamentosFiltrados}
            coletadores={coletadores}
            coletadorFiltroId={coletadorFiltroId}
            onMudarColetadorFiltro={setColetadorFiltroId}
            anoMesAtual={anoMesAtual}
            onNavegarMes={handleNavegarMes}
            onIrParaHoje={handleIrParaHoje}
          />
        </div>

        {/* Coluna Direita: Grade de Horários de 30 Minutos */}
        <div className="lg:col-span-7 w-full">
          <GradeHorariosDia
            dataSelecionada={dataSelecionada}
            slots={slotsDoDia}
            coletadores={coletadores}
            coletadorFiltroId={coletadorFiltroId}
            onAgendarNoSlot={handleAbrirNovoAgendamentoNoSlot}
            onVerComprovante={(ag) => setAgendamentoParaComprovante(ag)}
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
        }}
        dataPadrao={dataSelecionada}
        horarioPadrao={slotHorarioSelecionado}
        categoriaPadrao={categoriaFiltro !== 'todos' ? categoriaFiltro : 'coleta_domiciliar'}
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
        onFechar={() => setAgendamentoParaComprovante(null)}
      />

      {/* Modal de Alarme Sonoro no Celular (30 min antes) */}
      <ModalAlarmeColeta
        agendamento={agendamentoAlarmeAtivo}
        onFechar={() => setAgendamentoAlarmeAtivo(null)}
        onAdiar={() => {
          setAgendamentoAlarmeAtivo(null);
          // Adia o alarme tocando novamente em 5 minutos
          setTimeout(() => {
            tocarSomAlarme(4);
          }, 300000);
        }}
      />
    </div>
  );
}
