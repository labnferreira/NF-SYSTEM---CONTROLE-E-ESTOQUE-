import React from 'react';
import {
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
  FlaskConical,
} from 'lucide-react';
import type {
  AgendamentoColetaDomiciliar,
  SlotHorarioDia,
  StatusAgendamentoColeta,
  ColetadorResponsavel,
} from '../../../types/agendaColeta';
import { enviarRoteiroVesperaWhatsApp } from '../../../services/agendaAlertasService';

interface GradeHorariosDiaProps {
  dataSelecionada: string; // YYYY-MM-DD
  slots: SlotHorarioDia[];
  coletadores: ColetadorResponsavel[];
  coletadorFiltroId: string;
  onAgendarNoSlot: (horario: string) => void;
  onVerComprovante: (agendamento: AgendamentoColetaDomiciliar) => void;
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
  onAgendarNoSlot,
  onVerComprovante,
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

  const totalSlots = slots.length;
  const slotsOcupados = slots.filter((s) => !s.disponivel).length;
  const slotsLivres = totalSlots - slotsOcupados;

  // Agendamentos deste dia
  const agendamentosDoDia = React.useMemo(() => {
    return slots
      .map((s) => s.agendamento)
      .filter((ag): agendamento is AgendamentoColetaDomiciliar => Boolean(ag));
  }, [slots]);

  // Handler para envio do roteiro D-1 via WhatsApp
  const handleDispararRoteiroVespera = () => {
    if (agendamentosDoDia.length === 0) {
      alert('Não há coletas agendadas para esta data.');
      return;
    }

    // Coletador selecionado ou o primeiro encontrado
    const coletadorAlvo =
      coletadores.find((c) => c.id === coletadorFiltroId) ||
      agendamentosDoDia[0]?.coletadorResponsavel ||
      coletadores[0];

    if (!coletadorAlvo?.celular) {
      alert('Celular do coletador não cadastrado.');
      return;
    }

    enviarRoteiroVesperaWhatsApp(
      coletadorAlvo.celular,
      dataSelecionada,
      coletadorAlvo.nome,
      agendamentosDoDia
    );
  };

  return (
    <div className="bg-white rounded-3xl border border-gray-200 shadow-xs p-5 md:p-6 flex flex-col gap-5">
      {/* Cabeçalho do Dia */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-100 pb-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
            Horários de 30 minutos
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-gray-900 mt-1.5 flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#2952F3]" />
            {dataObj.diaSemana}, {dataObj.dia} de {dataObj.mesNome} de {dataObj.ano}
          </h2>
        </div>

        {/* Estatísticas e Ações Rápidas */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            {slotsLivres} Livres
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-800">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            {slotsOcupados} Ocupados
          </div>

          {agendamentosDoDia.length > 0 && (
            <button
              type="button"
              onClick={handleDispararRoteiroVespera}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer"
              title="Disparar Roteiro Completo para o WhatsApp do Coletador"
            >
              <Send className="w-3.5 h-3.5" />
              Enviar Roteiro (WhatsApp)
            </button>
          )}
        </div>
      </div>

      {/* Lista de Slots de 30 Minutos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[720px] overflow-y-auto pr-1">
        {slots.map((slot) => {
          const isLivre = slot.disponivel;
          const ag = slot.agendamento;

          if (isLivre) {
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
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-[#2952F3] text-gray-700 hover:text-white border border-gray-300 hover:border-[#2952F3] rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agendar
                </button>
              </div>
            );
          }

          if (!ag) return null;

          // Slot Ocupado
          const statusCores = {
            agendado: 'bg-blue-50 text-blue-700 border-blue-200',
            confirmado: 'bg-emerald-50 text-emerald-800 border-emerald-200',
            em_deslocamento: 'bg-amber-50 text-amber-800 border-amber-200',
            realizado: 'bg-purple-50 text-purple-700 border-purple-200',
            cancelado: 'bg-gray-100 text-gray-600 border-gray-300',
          };

          return (
            <div
              key={slot.horario}
              className="flex flex-col justify-between p-4 rounded-2xl border border-gray-200 bg-white hover:border-[#2952F3]/40 transition-all shadow-xs gap-3"
            >
              {/* Topo: Horário e Status */}
              <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-xl bg-gray-900 text-white font-black text-xs">
                    {slot.horario} - {slot.horarioFim}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                      statusCores[ag.status] || 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {ag.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="text-[11px] font-bold text-gray-500">
                  {ag.protocolo}
                </div>
              </div>

              {/* Dados do Paciente e Endereço */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-gray-900 truncate">
                    {ag.paciente.nome}
                  </h4>
                  {ag.valorTotal > 0 && (
                    <span className="text-xs font-black text-emerald-800">
                      R$ {ag.valorTotal.toFixed(2)}
                    </span>
                  )}
                </div>

                <div className="flex items-start gap-1.5 text-xs text-gray-600">
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  <span className="truncate">
                    {ag.endereco.logradouro}, {ag.endereco.numero} - {ag.endereco.bairro}
                  </span>
                </div>

                {ag.endereco.pontoReferencia && (
                  <div className="text-[11px] font-medium text-amber-800 bg-amber-50/70 px-2 py-1 rounded-lg border border-amber-200/60">
                    <span className="font-bold">Ref:</span> {ag.endereco.pontoReferencia}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 mt-1">
                  <span className="flex items-center gap-1 font-semibold text-gray-700">
                    <Phone className="w-3 h-3 text-[#2952F3]" />
                    {ag.paciente.celular}
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-semibold text-gray-700">
                    <FlaskConical className="w-3 h-3 text-purple-600" />
                    {ag.exames.length} {ag.exames.length === 1 ? 'exame' : 'exames'}
                  </span>
                  {ag.jejumObrigatorio && (
                    <span className="px-1.5 py-0.2 bg-rose-50 text-rose-700 rounded-sm font-bold border border-rose-200 text-[10px]">
                      Jejum
                    </span>
                  )}
                </div>

                {/* Coletador Atribuído */}
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700 bg-gray-50 px-2.5 py-1.5 rounded-xl border border-gray-200/80 mt-1">
                  <User className="w-3.5 h-3.5 text-[#2952F3]" />
                  <span>Coletador(a):</span>
                  <span className="text-[#2952F3]">{ag.coletadorResponsavel.nome}</span>
                </div>
              </div>

              {/* Botões de Ações */}
              <div className="flex items-center justify-between pt-2 border-t border-gray-100 mt-1">
                {/* Status Rápido */}
                <select
                  value={ag.status}
                  onChange={(e) =>
                    onAtualizarStatus(ag.id, e.target.value as StatusAgendamentoColeta)
                  }
                  className="text-[11px] font-bold text-gray-700 bg-gray-50 border border-gray-300 rounded-lg px-2 py-1 focus:outline-none cursor-pointer"
                >
                  <option value="agendado">Agendado</option>
                  <option value="confirmado">Confirmado</option>
                  <option value="em_deslocamento">Em Deslocamento</option>
                  <option value="realizado">Realizado</option>
                  <option value="cancelado">Cancelado</option>
                </select>

                <div className="flex items-center gap-1.5">
                  {/* GPS Direto */}
                  {ag.endereco.linkGoogleMaps && (
                    <a
                      href={ag.endereco.linkGoogleMaps}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 transition"
                      title="Abrir no Google Maps / Waze"
                    >
                      <Navigation className="w-4 h-4" />
                    </a>
                  )}

                  {/* Print / Comprovante */}
                  <button
                    type="button"
                    onClick={() => onVerComprovante(ag)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-[#2952F3] text-[#2952F3] hover:text-white border border-blue-200 rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
                    title="Emitir Print / Comprovante do Agendamento"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>

                  {/* Editar */}
                  <button
                    type="button"
                    onClick={() => onEditarAgendamento(ag)}
                    className="p-1.5 text-gray-600 hover:text-[#2952F3] hover:bg-gray-100 rounded-lg border border-gray-200 transition cursor-pointer"
                    title="Editar Agendamento"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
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
                    className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg border border-gray-200 transition cursor-pointer"
                    title="Excluir Agendamento"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
