import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface CalendarioCompetenciaInputProps {
  /** Mês selecionado (1 a 12) ou null quando "Todos" está ativo */
  mes: number | null;
  /** Ano selecionado (ex: 2026) ou null quando "Todos" está ativo */
  ano: number | null;
  /** Callback disparado ao alterar mês/ano pelo calendário ou pelas setas */
  onChange: (mes: number, ano: number) => void;
  /** Exibe botão "Todos os meses" ao lado do seletor (ex.: Contas a Pagar/Receber) */
  permitirTodos?: boolean;
  /** Callback para limpar o filtro (ativar "Todos os meses") */
  onLimpar?: () => void;
  /** Rótulo do botão "Todos" (padrão: "Todos os meses") */
  labelTodos?: string;
  /** Rótulo de acessibilidade do input date */
  ariaLabel?: string;
  /** data-testid opcional para o input */
  testId?: string;
  /** Classes adicionais no container externo */
  className?: string;
}

const formatarIsoCompetencia = (ano: number | null, mes: number | null, diaPreferido: number): string => {
  if (!ano || !mes || mes < 1 || mes > 12) return '';
  const ultimoDiaMes = new Date(ano, mes, 0).getDate();
  const diaSeguro = Math.min(Math.max(1, diaPreferido), ultimoDiaMes);
  return `${ano}-${String(mes).padStart(2, '0')}-${String(diaSeguro).padStart(2, '0')}`;
};

/**
 * Seletor de competência mensal no padrão visual `< [ dd/mm/aaaa 📅 ] >`
 * (idêntico ao calendário da barra de filtros de Coleta), com navegação por mês.
 */
export const CalendarioCompetenciaInput: React.FC<CalendarioCompetenciaInputProps> = ({
  mes,
  ano,
  onChange,
  permitirTodos = false,
  onLimpar,
  labelTodos = 'Todos os meses',
  ariaLabel = 'Selecionar mês e ano no calendário',
  testId,
  className = '',
}) => {
  const [diaPreferido, setDiaPreferido] = useState<number>(() => new Date().getDate());

  const isoAtual = formatarIsoCompetencia(ano, mes, diaPreferido);
  const todosAtivo = permitirTodos && (mes === null || ano === null);

  const navegarMes = (delta: number) => {
    const hoje = new Date();
    const baseAno = ano ?? hoje.getFullYear();
    const baseMes = mes ?? hoje.getMonth() + 1;
    const alvo = new Date(baseAno, baseMes - 1 + delta, 1);
    onChange(alvo.getMonth() + 1, alvo.getFullYear());
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (!val) {
      if (permitirTodos && onLimpar) {
        onLimpar();
      } else {
        const hoje = new Date();
        setDiaPreferido(hoje.getDate());
        onChange(hoje.getMonth() + 1, hoje.getFullYear());
      }
      return;
    }

    const match = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return;
    const novoAno = Number(match[1]);
    const novoMes = Number(match[2]);
    const novoDia = Number(match[3]);
    if (novoMes >= 1 && novoMes <= 12 && novoAno > 0) {
      setDiaPreferido(novoDia);
      onChange(novoMes, novoAno);
    }
  };

  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <div className="inline-flex items-center bg-white border border-slate-200 rounded-md overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => navegarMes(-1)}
          title="Mês anterior"
          aria-label="Mês anterior"
          className="px-1.5 py-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition border-r border-slate-200 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <input
          type="date"
          aria-label={ariaLabel}
          data-testid={testId}
          value={isoAtual}
          onChange={handleDateChange}
          className="px-2 py-0.5 text-[11px] font-semibold bg-transparent text-slate-700 focus:outline-none cursor-pointer"
          title="Escolher uma data no calendário"
        />
        <button
          type="button"
          onClick={() => navegarMes(1)}
          title="Próximo mês"
          aria-label="Próximo mês"
          className="px-1.5 py-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition border-l border-slate-200 cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {permitirTodos && onLimpar && (
        <button
          type="button"
          onClick={onLimpar}
          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition border cursor-pointer ${
            todosAtivo
              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          {labelTodos}
        </button>
      )}
    </div>
  );
};
