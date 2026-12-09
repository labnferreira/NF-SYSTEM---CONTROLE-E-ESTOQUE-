import React from 'react';
import {
  AlarmClock,
  Clock,
  Plus,
  MapPin,
  Phone,
  Printer,
  Navigation,
  CheckCircle,
  AlertCircle,
  Share2,
  Trash2,
  Edit2,
  Send,
  User,
  UserCheck,
  FlaskConical,
  Building2,
} from 'lucide-react';
import type {
  AgendamentoColetaDomiciliar,
  SlotHorarioDia,
  StatusAgendamentoColeta,
  ColetadorResponsavel,
  CategoriaAgendamento,
} from '../../../types/agendaColeta';
import { enviarRoteiroVesperaWhatsApp } from '../../../services/agendaAlertasService';
import { isMesmoColetador } from '../../../services/agendaColetaService';

interface GradeHorariosDiaProps {
  dataSelecionada: string; // YYYY-MM-DD
  slots: SlotHorarioDia[];
  coletadores: ColetadorResponsavel[];
  coletadorFiltroId: string;
  categoriaFiltro?: 'todos' | CategoriaAgendamento;
  onAgendarNoSlot: (horario: string, categoriaForcada?: CategoriaAgendamento) => void;
  onVerComprovante: (agendamento: AgendamentoColetaDomiciliar) => void;
  onCriarAlarme?: (agendamento: AgendamentoColetaDomiciliar) => void;
  onEditarAgendamento: (agendamento: AgendamentoColetaDomiciliar) => void;
  onExcluirAgendamento: (id: string) => void;
  onAtualizarStatus: (id: string, novoStatus: StatusAgendamentoColeta) => void;
}

const NOMES_DIAS_SEMANA = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const NOMES_MESES = [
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

export const GradeHorariosDia: React.FC<GradeHorariosDiaProps> = ({
  dataSelecionada,
  slots,
  coletadores,
  coletadorFiltroId,
  categoriaFiltro = 'todos',
  onAgendarNoSlot,
  onVerComprovante,
  onCriarAlarme,
  onEditarAgendamento,
  onExcluirAgendamento,
  onAtualizarStatus,
}) => {
  // Formata título da data
  const dataObj = React.useMemo(() => {
    const [ano, mes, dia] = dataSelecionada.split('-').map(Number);
    const d = new Date(ano, mes - 1, dia);
    return {
      dia,
      mes,
      ano,
      diaSemana: NOMES_DIAS_SEMANA[d.getDay()],
      mesNome: NOMES_MESES[mes - 1],
    };
  }, [dataSelecionada]);

  const hoje = new Date();
  const hojeYMD = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const horaAtual = `${String(hoje.getHours()).padStart(2, '0')}:${String(hoje.getMinutes()).padStart(2, '0')}`;
  const isDataPassada = dataSelecionada < hojeYMD;
  const isHoje = dataSelecionada === hojeYMD;

  // Agendamentos deste dia (incluindo ativos e cancelados)
  const agendamentosDoDia = React.useMemo(() => {
    return slots
      .flatMap((s) =>
        s.agendamentos && s.agendamentos.length > 0
          ? s.agendamentos
          : s.agendamento
            ? [s.agendamento]
            : []
      )
      .filter((ag): agendamento is AgendamentoColetaDomiciliar => Boolean(ag));
  }, [slots]);

  const agendamentosAtivosDoDia = React.useMemo(() => {
    return agendamentosDoDia.filter((ag) => ag.status !== 'cancelado');
  }, [agendamentosDoDia]);

  const totalSlots = slots.length;
  const slotsOcupados = agendamentosAtivosDoDia.length;
  const totalCancelados = agendamentosDoDia.filter((ag) => ag.status === 'cancelado').length;
  const slotsLivres = slots.filter((s) => s.disponivel).length;

  // Handler para envio do roteiro D-1 via WhatsApp (apenas agendamentos ativos)
  const handleDispararRoteiroVespera = () => {
    if (agendamentosAtivosDoDia.length === 0) {
      alert('Não há coletas ativas agendadas para esta data.');
      return;
    }

    // Coletador selecionado ou do primeiro agendamento ativo (sempre buscando o cadastro mais recente da equipe)
    const coletadorDoAgendamento = agendamentosAtivosDoDia[0]?.coletadorResponsavel;
    const coletadorAtualizadoEquipe = coletadorFiltroId
      ? coletadores.find((c) => isMesmoColetador(c, coletadorFiltroId))
      : coletadorDoAgendamento
        ? coletadores.find((c) => isMesmoColetador(c, coletadorDoAgendamento))
        : coletadores[0];

    const coletadorAlvo = coletadorAtualizadoEquipe || coletadorDoAgendamento || coletadores[0];
    const celularDestino =
      String(coletadorAtualizadoEquipe?.celular || '').trim() ||
      String(coletadorDoAgendamento?.celular || '').trim();

    if (!celularDestino) {
      const nomeExibicao = coletadorAlvo?.nome ? ` (${coletadorAlvo.nome})` : '';
      alert(
        `Celular do coletador${nomeExibicao} não cadastrado. Cadastre o WhatsApp em Configurações > Equipe > Configurar.`
      );
      return;
    }

    enviarRoteiroVesperaWhatsApp(
      celularDestino,
      dataSelecionada,
      coletadorAlvo?.nome || 'Coletador',
      agendamentosAtivosDoDia
    );
  };

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs p-3.5 sm:p-5 flex flex-col gap-4 sm:gap-5 w-full min-w-0 overflow-hidden">
      {/* Cabeçalho do Dia */}
      <div className="flex flex-wrap items-start sm:items-center justify-between gap-3 border-b border-gray-100 pb-3.5 min-w-0">
        <div className="min-w-0">
          <span className="inline-block whitespace-nowrap text-[11px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
            Horários de 30 minutos
          </span>
          <h2 className="text-lg sm:text-xl font-black text-gray-900 mt-1.5 flex items-center gap-2 min-w-0">
            <Clock className="w-5 h-5 text-[#2952F3] shrink-0" />
            <span className="leading-snug">
              {dataObj.diaSemana}, {dataObj.dia} de {dataObj.mesNome} de {dataObj.ano}
            </span>
          </h2>
        </div>

        {/* Estatísticas e Ações Rápidas */}
        <div className="flex flex-wrap items-center gap-2">
          {isDataPassada ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 border border-gray-300 rounded-xl text-xs font-bold text-gray-500 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-gray-400" />
              Data Encerrada (Sem agendamentos)
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {slotsLivres} Livres
            </div>
          )}

          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-800">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            {slotsOcupados} Ativos
          </div>

          {totalCancelados > 0 && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 border border-slate-300 rounded-xl text-xs font-bold text-slate-700">
              <span className="w-2 h-2 rounded-full bg-slate-500" />
              {totalCancelados} Cancelado{totalCancelados > 1 ? 's' : ''}
            </div>
          )}

          {agendamentosAtivosDoDia.length > 0 && (
            <button
              type="button"
              onClick={handleDispararRoteiroVespera}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
              title="Disparar Roteiro Completo para o WhatsApp do Coletador"
            >
              <Send className="w-3.5 h-3.5" />
              Enviar Roteiro ({agendamentosAtivosDoDia.length})
            </button>
          )}
        </div>
      </div>

      {/* Alerta de Data Passada */}
      {isDataPassada && (
        <div className="flex items-center gap-2.5 p-3.5 bg-amber-50/90 border border-amber-300 rounded-2xl text-xs font-semibold text-amber-900 shadow-2xs">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <div className="flex-1">
            <strong className="font-bold">Data Encerrada:</strong> Esta data já passou ({String(dataObj.dia).padStart(2, '0')}/{String(dataObj.mes).padStart(2, '0')}/{dataObj.ano}). Novos agendamentos estão bloqueados para datas anteriores a hoje (apenas consulta de histórico).
          </div>
        </div>
      )}

      {/* Alerta de Horários Encerrados Hoje */}
      {isHoje && slotsLivres === 0 && (
        <div className="flex items-center gap-2.5 p-3.5 bg-gray-100 border border-gray-300 rounded-2xl text-xs font-semibold text-gray-700 shadow-2xs">
          <AlertCircle className="w-4 h-4 text-gray-500 shrink-0" />
          <div className="flex-1">
            <strong className="font-bold">Horários de Hoje Encerrados:</strong> Não há mais horários disponíveis para agendamento hoje (horários encerrados ou ocupados). Selecione uma data futura no calendário.
          </div>
        </div>
      )}

      {/* Lista de Slots de 30 Minutos */}
      <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3 max-h-[740px] overflow-y-auto pr-1 sm:pr-2 pb-2 min-w-0">
        {slots.map((slot) => {
          const agendamentosNoSlot =
            slot.agendamentos && slot.agendamentos.length > 0
              ? slot.agendamentos
              : slot.agendamento
                ? [slot.agendamento]
                : [];

          const temAgendamentos = agendamentosNoSlot.length > 0;
          const temAgendamentoAtivo = agendamentosNoSlot.some((a) => a.status !== 'cancelado');
          const isSlotPassado = slot.isPassado ?? (isDataPassada || (isHoje && slot.horario <= horaAtual));

          if (!temAgendamentos) {
            if (isSlotPassado) {
              return (
                <div
                  key={slot.horario}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 p-3 sm:p-3.5 rounded-2xl border border-gray-200 bg-gray-100/60 transition-all shadow-2xs opacity-60 min-w-0"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl bg-gray-200/80 border border-gray-300/80 flex items-center justify-center text-gray-400 shadow-2xs">
                      <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-gray-400" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-gray-500 block">
                        {slot.horario} às {slot.horarioFim}
                      </span>
                      <div className="text-[11px] font-semibold text-gray-500 flex items-center gap-1 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 shrink-0" />
                        <span className="truncate">
                          {isDataPassada ? 'Horário expirado (Data passada)' : 'Horário encerrado (Já passou)'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 bg-gray-200 text-gray-400 border border-gray-300/70 rounded-xl text-xs font-bold cursor-not-allowed shadow-2xs"
                    title={isDataPassada ? 'Não é possível realizar agendamentos em datas passadas' : 'Não é possível realizar agendamentos para horários que já passaram hoje'}
                  >
                    <Clock className="w-3.5 h-3.5 text-gray-400" />
                    Indisponível
                  </button>
                </div>
              );
            }

            return (
              <div
                key={slot.horario}
                className="group flex items-center justify-between p-3.5 rounded-2xl border border-dashed border-gray-200 bg-gray-50/60 hover:bg-emerald-50/40 hover:border-emerald-300 transition-all shadow-2xs"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-[#2952F3] shadow-2xs group-hover:border-emerald-300 group-hover:text-emerald-600 transition">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-sm font-black text-gray-800">
                      {slot.horario} às {slot.horarioFim}
                    </span>
                    <div className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Disponível para cadastro
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onAgendarNoSlot(slot.horario)}
                  className="inline-flex items-center gap-1 px-3 py-2 min-h-[44px] bg-white hover:bg-[#2952F3] text-gray-700 hover:text-white border border-gray-300 hover:border-[#2952F3] rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agendar
                </button>
              </div>
            );
          }

          // Slot com Agendamento(s) Ativo(s) ou Cancelado(s)
          const statusCores = {
            agendado: 'bg-blue-50 text-blue-700 border-blue-200',
            confirmado: 'bg-emerald-50 text-emerald-800 border-emerald-200',
            em_deslocamento: 'bg-amber-50 text-amber-800 border-amber-200',
            realizado: 'bg-purple-50 text-purple-700 border-purple-200',
            cancelado: 'bg-slate-200 text-slate-800 border-slate-300 font-extrabold',
          };

          return (
            <div key={slot.horario} className="flex flex-col gap-2">
              {agendamentosNoSlot.map((ag) => {
                const isCancelado = ag.status === 'cancelado';
                return (
                  <div
                    key={ag.id}
                    className={`flex flex-col justify-between p-4 sm:p-4.5 rounded-2xl border transition-all shadow-xs gap-3 ${isCancelado
                      ? 'bg-slate-50/90 border-slate-300 opacity-85 ring-1 ring-slate-200'
                      : 'bg-white border-gray-200 hover:border-[#2952F3]/40'
                      }`}
                  >
                    {/* Topo: Horário, Status e Valor */}
                    <div className="flex items-start justify-between gap-2 border-b border-gray-100 pb-2.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-white font-black text-xs tracking-wide shadow-xs">
                            {slot.horario} - {slot.horarioFim}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${statusCores[ag.status] || 'bg-gray-100 text-gray-700'
                              }`}
                          >
                            {ag.status.replace('_', ' ')}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${ag.categoria === 'citologia'
                              ? 'bg-purple-100 text-purple-800 border-purple-300'
                              : ag.categoria === 'eletrocardiograma'
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : 'bg-blue-100 text-blue-800 border-blue-300'
                              }`}
                          >
                            {ag.categoria === 'citologia'
                              ? '🔬 Citologia'
                              : ag.categoria === 'eletrocardiograma'
                                ? '🫀 ECG'
                                : '🩸 Coleta'}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-gray-400 block mt-1">
                          {ag.protocolo}
                        </span>
                      </div>

                      {ag.valorTotal > 0 && (
                        <div className="text-right shrink-0">
                          <span className="inline-block px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200/80 rounded-xl font-black text-xs shadow-2xs">
                            R$ {ag.valorTotal.toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Dados do Paciente e Endereço */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <h4
                          className={`text-sm sm:text-base font-black leading-snug break-words ${isCancelado ? 'text-gray-500 line-through' : 'text-gray-900'
                            }`}
                        >
                          {ag.paciente.nome}
                        </h4>
                        {isCancelado && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-black uppercase tracking-wider shrink-0">
                            Cancelado
                          </span>
                        )}
                      </div>

                      {ag.categoria === 'citologia' || ag.categoria === 'eletrocardiograma' ? (
                        <div className="flex items-start gap-2 text-xs text-purple-900 bg-purple-50/80 p-2.5 rounded-xl border border-purple-200/80">
                          <Building2 className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <span className="font-bold block leading-relaxed text-purple-950 text-xs">
                              Atendimento Presencial — Laboratório Matriz
                            </span>
                            <span className="text-[11px] text-purple-700 font-medium">
                              Realizado na sede ({ag.categoria === 'citologia' ? 'Citologia / Preventivo' : 'Eletrocardiograma / ECG'})
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-2 text-xs text-gray-700 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/60">
                          <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <span className="font-semibold block leading-relaxed text-gray-800 text-xs">
                              {ag.endereco.logradouro}
                              {ag.endereco.numero && ag.endereco.numero !== 'S/N' ? `, ${ag.endereco.numero}` : ''}
                              {ag.endereco.bairro ? ` - ${ag.endereco.bairro}` : ''}
                              {ag.endereco.cidade ? `, ${ag.endereco.cidade}` : ''}
                            </span>

                            {ag.endereco.pontoReferencia && (
                              <div className="text-[11px] font-medium text-amber-900 bg-amber-50 px-2 py-1 rounded-md border border-amber-200/80 mt-1.5 flex items-start gap-1">
                                <span className="font-bold text-amber-800 shrink-0">Ref:</span>
                                <span className="leading-tight">{ag.endereco.pontoReferencia}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Chips de Informações Rápidas */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {ag.paciente.celular && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50/70 text-[#2952F3] border border-blue-200/60 rounded-lg font-bold text-[11px]">
                            <Phone className="w-3 h-3 text-[#2952F3]" />
                            <span>{ag.paciente.celular}</span>
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-purple-50 text-purple-700 border border-purple-200/60 rounded-lg font-bold text-[11px]">
                          <FlaskConical className="w-3 h-3 text-purple-600" />
                          <span>
                            {ag.exames.length} {ag.exames.length === 1 ? 'exame' : 'exames'}
                          </span>
                        </span>

                        {ag.jejumObrigatorio && (
                          <span className="px-2 py-1 bg-rose-50 text-rose-700 rounded-lg font-black border border-rose-200 text-[10px] uppercase tracking-wide">
                            Jejum
                          </span>
                        )}
                      </div>

                      {/* Coletador Atribuído */}
                      <div className="flex items-center justify-between text-xs font-semibold text-gray-700 bg-gray-50/90 px-3 py-2 rounded-xl border border-gray-200">
                        <div className="flex items-center gap-2 truncate">
                          <div className="w-6 h-6 rounded-lg bg-blue-100 text-[#2952F3] flex items-center justify-center shrink-0">
                            <User className="w-3.5 h-3.5" />
                          </div>
                          <div className="truncate">
                            <span className="text-[10px] text-gray-400 font-bold uppercase block leading-none">
                              {ag.categoria === 'citologia'
                                ? 'Responsável'
                                : ag.categoria === 'eletrocardiograma'
                                  ? 'Responsável'
                                  : 'Coletador(a)'}
                            </span>
                            <span className="font-bold text-gray-900 text-xs truncate block mt-0.5">
                              {ag.coletadorResponsavel.nome}
                            </span>
                          </div>
                        </div>
                        {ag.coletadorResponsavel.cargo && (
                          <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200/60 shrink-0 hidden sm:inline-block">
                            {ag.coletadorResponsavel.cargo}
                          </span>
                        )}
                      </div>

                      {/* Pessoa que marcou a coleta */}
                      {ag.criadoPor?.trim() && (
                        <div
                          className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 px-1"
                          title={`Marcado por ${ag.criadoPor}`}
                        >
                          <UserCheck className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          <span className="truncate">
                            Marcado por:{' '}
                            <strong className="font-bold text-gray-700">{ag.criadoPor}</strong>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Barra de Ações Inferior com Espaçamento Adequado */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-gray-100 mt-1">
                      {/* Status Rápido */}
                      <div className="flex items-center gap-1.5">
                        <select
                          value={ag.status}
                          onChange={(e) =>
                            onAtualizarStatus(ag.id, e.target.value as StatusAgendamentoColeta)
                          }
                          className={`text-xs font-bold border rounded-xl px-2.5 py-2 min-h-[40px] focus:outline-none focus:ring-2 focus:ring-[#2952F3] cursor-pointer transition shadow-2xs ${isCancelado
                            ? 'bg-slate-200 text-slate-800 border-slate-400'
                            : 'bg-gray-50 hover:bg-gray-100 text-gray-800 border-gray-300'
                            }`}
                        >
                          <option value="agendado">Agendado</option>
                          <option value="confirmado">Confirmado</option>
                          <option value="em_deslocamento">Em Rota</option>
                          <option value="realizado">Realizado</option>
                          <option value="cancelado">Cancelado</option>
                        </select>
                      </div>

                      {/* Ações em Grupo */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* GPS Direto (Apenas Coletas Domiciliares com Link) */}
                        {ag.categoria === 'coleta_domiciliar' && ag.endereco.linkGoogleMaps && (
                          <a
                            href={ag.endereco.linkGoogleMaps}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] p-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700 rounded-xl border border-rose-200 transition shadow-2xs cursor-pointer"
                            title="Abrir no Google Maps / Waze"
                          >
                            <Navigation className="w-4 h-4" />
                          </a>
                        )}

                        {/* Criar Alarme no Celular */}
                        {!isCancelado && onCriarAlarme && (
                          <button
                            type="button"
                            onClick={() => onCriarAlarme(ag)}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-xl border border-amber-200 transition shadow-2xs cursor-pointer"
                            title="Criar Alarme no Relógio / Celular"
                            aria-label="Criar Alarme no Celular"
                          >
                            <AlarmClock className="w-4 h-4" />
                          </button>
                        )}

                        {/* Print / Comprovante */}
                        <button
                          type="button"
                          onClick={() => onVerComprovante(ag)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] bg-blue-50 hover:bg-[#2952F3] text-[#2952F3] hover:text-white border border-blue-200 rounded-xl text-xs font-bold transition shadow-2xs cursor-pointer"
                          title="Emitir Print / Comprovante do Agendamento"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>

                        {/* Editar */}
                        <button
                          type="button"
                          onClick={() => onEditarAgendamento(ag)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 text-gray-600 hover:text-[#2952F3] hover:bg-blue-50 rounded-xl border border-gray-200 hover:border-blue-200 transition shadow-2xs cursor-pointer"
                          title="Editar Agendamento"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        {/* Excluir */}
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              confirm(`Deseja excluir o agendamento de ${ag.paciente.nome}?`)
                            ) {
                              onExcluirAgendamento(ag.id);
                            }
                          }}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl border border-gray-200 hover:border-rose-200 transition shadow-2xs cursor-pointer"
                          title="Excluir Agendamento"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Botão para agendar outra coleta domiciliar no mesmo horário (exclusivo para Coleta Domiciliar; Citologia e ECG não entram) */}
              {temAgendamentoAtivo &&
                !isSlotPassado &&
                slot.disponivel &&
                (slot.vagasRestantes ?? 0) > 0 &&
                categoriaFiltro !== 'citologia' &&
                categoriaFiltro !== 'eletrocardiograma' &&
                agendamentosNoSlot.some(
                  (ag) =>
                    ag.status !== 'cancelado' &&
                    (!ag.categoria || ag.categoria === 'coleta_domiciliar')
                ) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-dashed border-blue-200 bg-blue-50/60 text-xs shadow-2xs">
                    <span className="text-[11px] font-bold text-blue-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                      {slot.vagasRestantes}{' '}
                      {slot.vagasRestantes === 1 ? 'coletador disponível' : 'coletadores disponíveis'} às{' '}
                      {slot.horario}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAgendarNoSlot(slot.horario, 'coleta_domiciliar')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] bg-white hover:bg-[#2952F3] text-[#2952F3] hover:text-white border border-blue-200 hover:border-[#2952F3] rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agendar outra coleta
                    </button>
                  </div>
                )}

              {/* Botão para agendar novo paciente se o horário ficou livre devido ao cancelamento e não expirou */}
              {!temAgendamentoAtivo && !isSlotPassado && (
                <div className="flex items-center justify-between p-2.5 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/70 text-xs shadow-2xs">
                  <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Horário liberado ({slot.horario}) por cancelamento
                  </span>
                  <button
                    type="button"
                    onClick={() => onAgendarNoSlot(slot.horario)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agendar novo
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
