import React from 'react';
import {
  BellRing,
  Navigation,
  Phone,
  VolumeX,
  Clock,
  MapPin,
  User,
  X,
  CheckCircle,
} from 'lucide-react';
import type { AgendamentoColetaDomiciliar } from '../../../types/agendaColeta';

interface ModalAlarmeColetaProps {
  agendamento: AgendamentoColetaDomiciliar | null;
  onFechar: () => void;
  onAdiar: () => void;
}

export const ModalAlarmeColeta: React.FC<ModalAlarmeColetaProps> = ({
  agendamento,
  onFechar,
  onAdiar,
}) => {
  if (!agendamento) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-3xl border-2 border-rose-500 shadow-2xl w-full max-w-md overflow-hidden animate-bounce-short">
        {/* Topo com Alerta Pulsante */}
        <div className="bg-rose-600 text-white p-6 flex flex-col items-center text-center gap-2">
          <div className="w-16 h-16 rounded-full bg-white/20 border-2 border-white flex items-center justify-center shadow-lg animate-pulse">
            <BellRing className="w-9 h-9 text-white animate-wiggle" />
          </div>

          <span className="text-[11px] font-black uppercase tracking-widest bg-rose-800 px-3 py-1 rounded-full border border-rose-400 mt-2">
            🚨 Alarme: Coleta em 30 Minutos!
          </span>

          <h3 className="text-xl font-black mt-1">
            {agendamento.paciente.nome}
          </h3>

          <div className="flex items-center gap-1.5 text-rose-100 font-bold text-sm">
            <Clock className="w-4 h-4" />
            <span>Horário Marcado: {agendamento.horario}</span>
          </div>
        </div>

        {/* Detalhes Rápidos de Deslocamento */}
        <div className="p-6 flex flex-col gap-4 text-xs">
          <div className="bg-gray-50 p-3.5 rounded-2xl border border-gray-200 flex flex-col gap-2">
            <div className="flex items-start gap-2 text-gray-800">
              <MapPin className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-sm block">
                  {agendamento.endereco.logradouro}, Nº {agendamento.endereco.numero}
                </span>
                <span className="text-gray-600">
                  {agendamento.endereco.bairro} - {agendamento.endereco.cidade}
                </span>
              </div>
            </div>

            {agendamento.endereco.pontoReferencia && (
              <div className="bg-amber-50 p-2 rounded-xl border border-amber-300 text-amber-900 font-bold">
                <span className="text-[10px] text-amber-700 block uppercase">
                  Ponto de Referência:
                </span>
                {agendamento.endereco.pontoReferencia}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-gray-700 font-semibold px-1">
            <span>Coletador Responsável:</span>
            <span className="font-black text-[#2952F3]">
              {agendamento.coletadorResponsavel.nome}
            </span>
          </div>

          {/* Botões de Ação Imediata */}
          <div className="flex flex-col gap-2.5 pt-2">
            {agendamento.endereco.linkGoogleMaps && (
              <a
                href={agendamento.endereco.linkGoogleMaps}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onFechar}
                className="w-full flex items-center justify-center gap-2 py-3 bg-[#2952F3] hover:bg-blue-700 text-white rounded-2xl font-black text-sm shadow-md transition cursor-pointer"
              >
                <Navigation className="w-5 h-5" />
                Iniciar Rota no GPS (Waze / Maps)
              </a>
            )}

            <a
              href={`tel:${agendamento.paciente.celular.replace(/\D/g, '')}`}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold text-xs shadow-xs transition cursor-pointer"
            >
              <Phone className="w-4 h-4" />
              Ligar para o Paciente ({agendamento.paciente.celular})
            </a>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={onAdiar}
                className="py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl font-bold text-xs transition cursor-pointer"
              >
                Adiar 5 minutos
              </button>

              <button
                type="button"
                onClick={onFechar}
                className="flex items-center justify-center gap-1.5 py-2.5 bg-gray-900 hover:bg-black text-white rounded-xl font-bold text-xs transition cursor-pointer"
              >
                <VolumeX className="w-4 h-4" />
                Parar Alarme
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
