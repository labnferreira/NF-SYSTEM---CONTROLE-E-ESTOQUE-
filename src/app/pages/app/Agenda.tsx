import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar as CalendarIcon,
  Plus,
  Camera,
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
} from '../../types/agendaColeta';
import {
  carregarAgendamentos,
  salvarAgendamento,
  excluirAgendamento,
  atualizarStatusAgendamento,
  gerarSlotsDoDia,
  COLETADORES_PADRAO,
  carregarColetadoresMatriz,
} from '../../services/agendaColetaService';
import {
  lerClipboardDoNavegador,
  extrairArquivoOuTextoDoClipboard,
} from '../../services/agendaWorklabOcrService';
import {
  iniciarMonitoramentoAlarmes,
  solicitarPermissaoNotificacao,
  tocarSomAlarme,
} from '../../services/agendaAlertasService';
import { AgendaCalendario } from './agenda/AgendaCalendario';
import { GradeHorariosDia } from './agenda/GradeHorariosDia';
import { AgendaChatCopilot } from './agenda/AgendaChatCopilot';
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
        .catch(() => {});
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

  // Handler de clique no botão do topo "Colar Print Worklab (Ctrl+V)"
  const handleColarPrintTopo = async () => {
    setAgendamentoEmEdicao(null);
    setSlotHorarioSelecionado('07:30');
    setModalAgendamentoAberto(true);

    try {
      const conteudo = await lerClipboardDoNavegador();
      if (conteudo) {
        if (conteudo.tipo === 'imagem') {
          setImagemPrintPasted(conteudo.blob);
          setTextoPrintPasted(null);
        } else if (conteudo.tipo === 'texto') {
          setTextoPrintPasted(conteudo.texto);
          setImagemPrintPasted(null);
        }
      }
    } catch (e) {
      console.warn('Erro ao ler clipboard no clique do topo:', e);
    }
  };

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

  // Calcula os slots de 30 minutos do dia selecionado
  const slotsDoDia: SlotHorarioDia[] = useMemo(() => {
    return gerarSlotsDoDia(dataSelecionada, agendamentos, coletadorFiltroId);
  }, [dataSelecionada, agendamentos, coletadorFiltroId]);

  // Métricas do Topo
  const metricas = useMemo(() => {
    const lista = Array.isArray(agendamentos) ? agendamentos : [];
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
  }, [agendamentos, hojeYMD, anoMesAtual, coletadores]);

  // Handlers de Agendamento
  const handleAbrirNovoAgendamentoNoSlot = (horario: string) => {
    setAgendamentoEmEdicao(null);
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-gray-200 shadow-xs">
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
            Agenda de Coletas Domiciliares
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1 font-medium">
            Agendamento de rotas e horários com alarme sonoro 30 min antes e notificações no celular do coletador
          </p>
        </div>

        {/* Botões de Ação do Topo */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleColarPrintTopo}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-50 to-purple-50 hover:from-indigo-100 hover:to-purple-100 text-indigo-900 border border-indigo-200 rounded-2xl text-xs font-bold transition shadow-xs cursor-pointer group"
            title="Lê o print ou texto da área de transferência do computador e abre o agendamento"
          >
            <Camera className="w-4 h-4 text-indigo-600 group-hover:scale-110 transition" />
            <span>Colar Print Worklab (Ctrl+V)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAgendamentoEmEdicao(null);
              setSlotHorarioSelecionado('07:30');
              setModalAgendamentoAberto(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#2952F3] hover:bg-blue-700 text-white rounded-2xl text-xs font-black shadow-md transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Agendamento</span>
          </button>
        </div>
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

      {/* 3. Assistente IA de Agendamento Worklab estilo Chat do Antigravity (com suporte a envio e visualização de prints) */}
      <AgendaChatCopilot
        dataPadrao={dataSelecionada}
        coletadores={coletadores}
        onAgendamentoCriado={handleSalvarAgendamento}
        onAbrirModalEdicao={(dadosIniciais, imagem) => {
          if (dadosIniciais) {
            setAgendamentoEmEdicao({
              id: '',
              protocolo: '',
              data: dataSelecionada,
              horario: slotHorarioSelecionado,
              horarioFim: '08:00',
              tipoColeta: 'domiciliar',
              paciente: {
                nome: dadosIniciais.paciente?.nome || '',
                cpfOuRg: dadosIniciais.paciente?.cpfOuRg,
                dataNascimento: dadosIniciais.paciente?.dataNascimento,
                sexo: dadosIniciais.paciente?.sexo || 'F',
                celular: dadosIniciais.paciente?.celular || '',
                fichario: dadosIniciais.paciente?.fichario,
                convenio: dadosIniciais.paciente?.convenio || 'Particular',
              },
              endereco: {
                logradouro: dadosIniciais.endereco?.logradouro || '',
                numero: dadosIniciais.endereco?.numero || 'S/N',
                bairro: dadosIniciais.endereco?.bairro || '',
                cidade: dadosIniciais.endereco?.cidade || 'Patos',
                pontoReferencia: dadosIniciais.endereco?.pontoReferencia || '',
                linkGoogleMaps: dadosIniciais.endereco?.linkGoogleMaps || '',
                linkWaze: dadosIniciais.endereco?.linkWaze || '',
              },
              exames: dadosIniciais.exames || [],
              jejumObrigatorio: dadosIniciais.jejumObrigatorio || false,
              instrucoesPreparo: dadosIniciais.instrucoesPreparo || '',
              observacoesAcesso: dadosIniciais.observacoesAcesso || '',
              valorTaxaDeslocamento: dadosIniciais.valorTaxaDeslocamento || 15,
              valorTotalExames: dadosIniciais.valorTotalExames || 0,
              valorTotal: dadosIniciais.valorTotal || 0,
              coletadorResponsavel: coletadores[0],
              status: 'agendado',
              criadoPor: 'Copilot Chat IA',
              criadoEm: new Date().toISOString(),
              atualizadoEm: new Date().toISOString(),
            });
          }
          if (imagem) {
            setImagemPrintPasted(imagem);
          }
          setModalAgendamentoAberto(true);
        }}
        onEmitirComprovante={(ag) => setAgendamentoParaComprovante(ag)}
      />

      {/* 4. Layout Principal: Calendário (Esquerda) + Grade de 30 Minutos (Direita) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Coluna Esquerda: Cartela de Calendário Mensal */}
        <div className="lg:col-span-5 w-full">
          <AgendaCalendario
            dataSelecionada={dataSelecionada}
            onSelecionarData={setDataSelecionada}
            agendamentos={agendamentos}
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
        }}
        dataPadrao={dataSelecionada}
        horarioPadrao={slotHorarioSelecionado}
        coletadores={coletadores}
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
