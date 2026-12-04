import React, { useEffect, useRef, useState } from 'react';
import type { AgendamentoColetaDomiciliar } from '../types/agendaColeta';
import {
  AGENDA_COLETAS_UPDATED_EVENT,
  carregarAgendamentos,
  listarAgendamentosLocal,
} from '../services/agendaColetaService';
import {
  iniciarMonitoramentoAlarmes,
  isUsuarioColetadorSelecionado,
  tocarSomAlarme,
  verificarDispararAlarmes30Min,
} from '../services/agendaAlertasService';
import { getSession } from '../utils/session';
import { ModalAlarmeColeta } from '../pages/app/agenda/ModalAlarmeColeta';

// Garante instância única global do monitor e do modal de alarme na árvore React
let instanciaMonitorAtiva: symbol | null = null;

const INTERVALO_SINCRONIZACAO_MS = 180000; // Rebusca agendamentos a cada 3 minutos

export const MonitorAlarmeColetaGlobal: React.FC = () => {
  const [ehInstanciaPrincipal, setEhInstanciaPrincipal] = useState<boolean>(false);
  const [agendamentoAlarmeAtivo, setAgendamentoAlarmeAtivo] =
    useState<AgendamentoColetaDomiciliar | null>(null);

  const agendamentosRef = useRef<AgendamentoColetaDomiciliar[]>(listarAgendamentosLocal());
  const adiarAlarmeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const meuToken = Symbol('monitor_alarme_coleta_global');
    if (instanciaMonitorAtiva !== null) {
      setEhInstanciaPrincipal(false);
      return;
    }

    instanciaMonitorAtiva = meuToken;
    setEhInstanciaPrincipal(true);

    let montado = true;

    const abrirAlarmeSeColetador = (ag: AgendamentoColetaDomiciliar) => {
      if (!montado) return;
      if (!isUsuarioColetadorSelecionado(ag, getSession())) return;
      setAgendamentoAlarmeAtivo(ag);
    };

    const sincronizarAgendamentos = async () => {
      const sessao = getSession();
      if (!sessao) return;
      try {
        const lista = await carregarAgendamentos();
        if (montado && Array.isArray(lista)) {
          agendamentosRef.current = lista;
          verificarDispararAlarmes30Min(lista, abrirAlarmeSeColetador, getSession());
        }
      } catch (err) {
        console.warn('[MonitorAlarmeColetaGlobal] Falha ao sincronizar agendamentos:', err);
      }
    };

    const handleAgendaAtualizada = (event: Event) => {
      const detail = (event as CustomEvent<AgendamentoColetaDomiciliar[]>)?.detail;
      if (Array.isArray(detail)) {
        agendamentosRef.current = detail;
      } else {
        agendamentosRef.current = listarAgendamentosLocal();
      }
      verificarDispararAlarmes30Min(agendamentosRef.current, abrirAlarmeSeColetador, getSession());
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === 'nf_agenda_coletas_domiciliares_v1') {
        agendamentosRef.current = listarAgendamentosLocal();
        verificarDispararAlarmes30Min(agendamentosRef.current, abrirAlarmeSeColetador, getSession());
      }
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'AGENDA_PUSH_RECEIVED') {
        void sincronizarAgendamentos();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(AGENDA_COLETAS_UPDATED_EVENT, handleAgendaAtualizada);
      window.addEventListener('storage', handleStorageChange);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker) {
        navigator.serviceWorker.addEventListener('message', handleSwMessage);
      }
    }

    void sincronizarAgendamentos();
    const syncIntervalId = setInterval(() => {
      void sincronizarAgendamentos();
    }, INTERVALO_SINCRONIZACAO_MS);

    const cancelarMonitoramento = iniciarMonitoramentoAlarmes(
      () => agendamentosRef.current,
      abrirAlarmeSeColetador,
      () => getSession()
    );

    return () => {
      montado = false;
      clearInterval(syncIntervalId);
      if (typeof cancelarMonitoramento === 'function') {
        cancelarMonitoramento();
      }
      if (adiarAlarmeTimeoutRef.current) {
        clearTimeout(adiarAlarmeTimeoutRef.current);
        adiarAlarmeTimeoutRef.current = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener(AGENDA_COLETAS_UPDATED_EVENT, handleAgendaAtualizada);
        window.removeEventListener('storage', handleStorageChange);
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker) {
          navigator.serviceWorker.removeEventListener('message', handleSwMessage);
        }
      }
      if (instanciaMonitorAtiva === meuToken) {
        instanciaMonitorAtiva = null;
      }
    };
  }, []);

  if (!ehInstanciaPrincipal) {
    return null;
  }

  return (
    <ModalAlarmeColeta
      agendamento={agendamentoAlarmeAtivo}
      onFechar={() => {
        if (adiarAlarmeTimeoutRef.current) {
          clearTimeout(adiarAlarmeTimeoutRef.current);
          adiarAlarmeTimeoutRef.current = null;
        }
        setAgendamentoAlarmeAtivo(null);
      }}
      onAdiar={() => {
        const agAdiado = agendamentoAlarmeAtivo;
        setAgendamentoAlarmeAtivo(null);
        if (!agAdiado) return;
        if (adiarAlarmeTimeoutRef.current) {
          clearTimeout(adiarAlarmeTimeoutRef.current);
        }
        adiarAlarmeTimeoutRef.current = setTimeout(() => {
          adiarAlarmeTimeoutRef.current = null;
          if (!isUsuarioColetadorSelecionado(agAdiado, getSession())) return;
          try {
            tocarSomAlarme(4);
          } catch {
            // Nunca interrompe a reabertura do modal
          }
          setAgendamentoAlarmeAtivo(agAdiado);
        }, 300000);
      }}
    />
  );
};
