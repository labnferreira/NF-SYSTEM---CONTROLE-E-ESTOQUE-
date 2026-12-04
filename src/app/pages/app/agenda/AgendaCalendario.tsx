import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Filter,
  CheckCircle2,
  Clock,
  UserCheck,
} from 'lucide-react';
import type {
  AgendamentoColetaDomiciliar,
  CategoriaAgendamento,
  ColetadorResponsavel,
} from '../../../types/agendaColeta';
import { isMesmoColetador } from '../../../services/agendaColetaService';

interface AgendaCalendarioProps {
  dataSelecionada: string; // YYYY-MM-DD
  onSelecionarData: (data: string) => void;
  agendamentos: AgendamentoColetaDomiciliar[];
  coletadores: ColetadorResponsavel[];
  coletadorFiltroId: string;
  categoriaFiltro?: 'todos' | CategoriaAgendamento;
  onMudarColetadorFiltro: (id: string) => void;
  anoMesAtual: { ano: number; mes: number }; // mes: 1-12
  onNavegarMes: (delta: number) => void;
  onIrParaHoje: () => void;
}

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

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const AgendaCalendario: React.FC<AgendaCalendarioProps> = ({
  dataSelecionada,
  onSelecionarData,
  agendamentos,
  coletadores,
  coletadorFiltroId,
  categoriaFiltro = 'todos',
  onMudarColetadorFiltro,
  anoMesAtual,
  onNavegarMes,
  onIrParaHoje,
}) => {
  const { ano, mes } = anoMesAtual;
  const hoje = new Date();
  const hojeAno = hoje.getFullYear();
  const hojeMes = String(hoje.getMonth() + 1).padStart(2, '0');
  const hojeDia = String(hoje.getDate()).padStart(2, '0');
  const hojeYMD = `${hojeAno}-${hojeMes}-${hojeDia}`;

  // Calcula dias do mês
  const primeiroDiaSemana = new Date(ano, mes - 1, 1).getDay(); // 0 = Domingo
  const totalDiasMes = new Date(ano, mes, 0).getDate();
  const totalDiasMesAnterior = new Date(ano, mes - 1, 0).getDate();

  // Mapeia coletas por data
  const contagemPorData = React.useMemo(() => {
    const mapa = new Map<string, number>();
    const lista = Array.isArray(agendamentos) ? agendamentos : [];
    lista.forEach((ag) => {
      if (!ag || ag.status === 'cancelado') return;
      if (coletadorFiltroId && !isMesmoColetador(ag.coletadorResponsavel, coletadorFiltroId)) return;
      mapa.set(ag.data, (mapa.get(ag.data) || 0) + 1);
    });
    return mapa;
  }, [agendamentos, coletadorFiltroId]);

  // Cria a grade de células (42 células - 6 semanas)
  const celulas = React.useMemo(() => {
    const lista: Array<{
      dia: number;
      mes: number;
      ano: number;
      isoDate: string;
      mesAtual: boolean;
      totalColetas: number;
    }> = [];

    // Dias do mês anterior
    for (let i = primeiroDiaSemana - 1; i >= 0; i--) {
      const d = totalDiasMesAnterior - i;
      const m = mes === 1 ? 12 : mes - 1;
      const a = mes === 1 ? ano - 1 : ano;
      const iso = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      lista.push({
        dia: d,
        mes: m,
        ano: a,
        isoDate: iso,
        mesAtual: false,
        totalColetas: contagemPorData.get(iso) || 0,
      });
    }

    // Dias do mês atual
    for (let d = 1; d <= totalDiasMes; d++) {
      const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      lista.push({
        dia: d,
        mes,
        ano,
        isoDate: iso,
        mesAtual: true,
        totalColetas: contagemPorData.get(iso) || 0,
      });
    }

    // Dias do mês seguinte
    const restantes = 42 - lista.length;
    for (let d = 1; d <= restantes; d++) {
      const m = mes === 12 ? 1 : mes + 1;
      const a = mes === 12 ? ano + 1 : ano;
      const iso = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      lista.push({
        dia: d,
        mes: m,
        ano: a,
        isoDate: iso,
        mesAtual: false,
        totalColetas: contagemPorData.get(iso) || 0,
      });
    }

    return lista;
  }, [ano, mes, primeiroDiaSemana, totalDiasMes, totalDiasMesAnterior, contagemPorData]);

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200 shadow-xs p-3.5 sm:p-5 flex flex-col gap-4 w-full min-w-0 overflow-hidden">
      {/* Barra de Título e Navegação */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3.5 min-w-0">
        <div className="min-w-0">
          <span className="inline-block whitespace-nowrap text-[11px] font-bold uppercase tracking-wider text-[#2952F3] bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200">
            Cartela de Calendário
          </span>
          <h2 className="text-lg sm:text-xl font-black text-gray-900 mt-1.5 flex items-center gap-2 min-w-0">
            <CalendarIcon className="w-5 h-5 text-[#2952F3] shrink-0" />
            <span className="truncate">
              {NOMES_MESES[mes - 1]} de {ano}
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onIrParaHoje}
            className="px-3 py-2 min-h-[38px] text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer shadow-xs"
          >
            Hoje
          </button>
          <div className="flex items-center bg-gray-50 border border-gray-200 rounded-2xl p-0.5">
            <button
              type="button"
              onClick={() => onNavegarMes(-1)}
              className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center text-gray-600 hover:text-gray-900 hover:bg-white rounded-xl transition cursor-pointer"
              title="Mês Anterior"
              aria-label="Mês Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavegarMes(1)}
              className="p-2 min-w-[38px] min-h-[38px] flex items-center justify-center text-gray-600 hover:text-gray-900 hover:bg-white rounded-xl transition cursor-pointer"
              title="Próximo Mês"
              aria-label="Próximo Mês"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Seletor de Coletador Responsável (Filtro) */}
      <div className="flex flex-col gap-2 bg-gray-50/80 p-3 rounded-2xl border border-gray-200/70 w-full min-w-0">
        <div className="flex items-center gap-2 text-xs font-bold text-gray-600 min-w-0">
          <Filter className="w-4 h-4 text-[#2952F3] shrink-0" />
          <span className="truncate">Filtrar Agenda por Coletador:</span>
        </div>
        <select
          value={coletadorFiltroId}
          onChange={(e) => onMudarColetadorFiltro(e.target.value)}
          className="w-full min-w-0 max-w-full truncate text-xs font-semibold text-gray-800 bg-white border border-gray-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#2952F3] shadow-xs cursor-pointer"
        >
          <option value="">Todos os Coletadores (Visão Geral)</option>
          {coletadores.map((col) => (
            <option key={col.id} value={col.id}>
              {col.nome} - {col.cargo || 'Coletador'}
            </option>
          ))}
        </select>
      </div>

      {/* Cabeçalho dos Dias da Semana */}
      <div className="grid grid-cols-7 gap-1 text-center font-bold text-[11px] sm:text-xs text-gray-500 uppercase tracking-wider">
        {DIAS_SEMANA.map((diaNome, idx) => (
          <div
            key={diaNome}
            className={`py-1 min-w-0 truncate ${idx === 0 || idx === 6 ? 'text-amber-600/80' : ''}`}
          >
            {diaNome}
          </div>
        ))}
      </div>

      {/* Grade dos Dias */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 w-full min-w-0">
        {celulas.map((c) => {
          const isSelecionado = c.isoDate === dataSelecionada;
          const isHoje = c.isoDate === hojeYMD;
          const isPassado = c.isoDate < hojeYMD;
          const temColetas = c.totalColetas > 0;

          // Capacidade (24 slots/dia para Citologia/ECG ou coletador filtrado; x equipe apenas para Coleta Domiciliar)
          const isExclusivoPorHorario =
            categoriaFiltro === 'citologia' || categoriaFiltro === 'eletrocardiograma';
          const multiplicadorEquipe =
            isExclusivoPorHorario || coletadorFiltroId ? 1 : Math.max(1, coletadores.length);
          const capacidadeDia = 24 * multiplicadorEquipe;
          const lotado = c.totalColetas >= Math.round(capacidadeDia * 0.85);
          const parcial = c.totalColetas >= Math.max(5, Math.round(capacidadeDia * 0.2)) && !lotado;

          return (
            <button
              key={c.isoDate}
              type="button"
              onClick={() => onSelecionarData(c.isoDate)}
              title={
                isPassado
                  ? temColetas
                    ? `${c.totalColetas} coletas no histórico (data passada)`
                    : 'Data passada — novos agendamentos indisponíveis'
                  : isHoje
                  ? 'Hoje — clique para ver horários'
                  : 'Clique para ver ou agendar horários'
              }
              className={`
                relative flex flex-col items-center justify-between p-1 sm:p-1.5 min-h-[56px] sm:min-h-[70px] w-full min-w-0 overflow-hidden rounded-xl sm:rounded-2xl transition-all cursor-pointer text-left
                ${
                  isSelecionado
                    ? 'bg-[#2952F3] text-white ring-2 ring-blue-300 shadow-md'
                    : isHoje
                    ? 'bg-blue-50/70 border-2 border-[#2952F3] text-gray-900'
                    : isPassado
                    ? c.mesAtual
                      ? 'bg-slate-100/70 text-slate-500 border border-slate-200/60 opacity-80 hover:opacity-100 hover:bg-slate-200/60'
                      : 'bg-gray-100/30 text-gray-400 border border-dashed border-gray-200/40 opacity-50'
                    : c.mesAtual
                    ? 'bg-gray-50/80 hover:bg-gray-100/90 text-gray-800 border border-gray-200/60'
                    : 'bg-white/40 text-gray-400 border border-dashed border-gray-200/50'
                }
              `}
            >
              {/* Número do Dia */}
              <div className="w-full flex items-center justify-between gap-0.5 min-w-0">
                <span
                  className={`text-xs sm:text-sm font-extrabold leading-none ${
                    isSelecionado
                      ? 'text-white'
                      : isHoje
                      ? 'text-[#2952F3]'
                      : isPassado
                      ? 'text-gray-500'
                      : ''
                  }`}
                >
                  {c.dia}
                </span>

                {isHoje && !isSelecionado && (
                  <span className="hidden sm:inline-block text-[8px] font-black uppercase text-[#2952F3] bg-white px-1 rounded-sm shadow-2xs shrink-0">
                    Hoje
                  </span>
                )}
              </div>

              {/* Indicador de Coletas Agendadas */}
              <div className="w-full min-w-0 flex items-center justify-center mt-1">
                {temColetas ? (
                  <span
                    className={`
                      inline-flex items-center justify-center max-w-full truncate text-[9px] sm:text-[10px] font-black px-1 sm:px-1.5 py-0.5 rounded-full shadow-xs leading-tight
                      ${
                        isSelecionado
                          ? 'bg-white text-[#2952F3]'
                          : isPassado
                          ? 'bg-gray-200 text-gray-700 border border-gray-300'
                          : lotado
                          ? 'bg-rose-100 text-rose-800 border border-rose-300'
                          : parcial
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      }
                    `}
                  >
                    {c.totalColetas}
                    <span className="hidden min-[440px]:inline ml-0.5">
                      {c.totalColetas === 1 ? 'col.' : 'cols.'}
                    </span>
                  </span>
                ) : isPassado ? (
                  <span
                    className={`block max-w-full truncate text-[9px] sm:text-[10px] font-medium leading-tight ${
                      isSelecionado ? 'text-blue-100' : 'text-gray-400 italic'
                    }`}
                  >
                    Encerrado
                  </span>
                ) : (
                  <span
                    className={`block max-w-full truncate text-[9px] sm:text-[10px] font-semibold leading-tight ${
                      isSelecionado ? 'text-blue-100' : 'text-gray-400'
                    }`}
                  >
                    Livre
                  </span>
                )}
              </div>

              {/* Bolinhas de Status de Ocupação */}
              <div className="w-full flex items-center justify-center gap-1 mt-1">
                {temColetas && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSelecionado
                        ? 'bg-white'
                        : isPassado
                        ? 'bg-gray-400'
                        : lotado
                        ? 'bg-rose-500'
                        : parcial
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Legenda de Ocupação */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500 pt-3 border-t border-gray-100">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Vagas Abertas
          </span>
          <span className="flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Parcialmente Ocupado
          </span>
          <span className="flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            Dia Lotado
          </span>
          <span className="flex items-center gap-1.5 font-medium text-gray-400">
            <span className="w-2.5 h-2.5 rounded-full bg-gray-400" />
            Data Passada (Bloqueado)
          </span>
        </div>
        <div className="text-[11px] text-gray-400 italic">
          * Horários com intervalo de 30 minutos (06:00 às 18:00)
        </div>
      </div>
    </div>
  );
};
