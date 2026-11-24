import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';
import type {
  AgendamentoColetaDomiciliar,
  SlotHorarioDia,
  StatusAgendamentoColeta,
  ColetadorResponsavel,
} from '../types/agendaColeta';

const LOCAL_STORAGE_KEY = 'nf_agenda_coletas_domiciliares_v1';
const SUPABASE_REST_URL = `https://${projectId}.supabase.co/rest/v1/kv_store_6f68749b`;

/**
 * Escopo do tenant atual da matriz
 */
export const obterEscopoMatrizTenant = (): string => {
  const session = getSession();
  const sc = String(session?.matrizCodigo || session?.matrizSlug || '').trim();
  if (sc && sc !== 'matriz-padrao') return sc;
  return '8188';
};

/**
 * Retorna todos os escopos possíveis para replicação multi-tenant transparente
 */
export const obterTodosEscoposAgenda = (): string[] => {
  const session = getSession();
  const tenantPrincipal = obterEscopoMatrizTenant();
  return Array.from(
    new Set(
      [
        tenantPrincipal,
        session?.matrizCodigo,
        session?.matrizSlug,
        'matriz-padrao',
        '8188',
        'laboratorio-teste',
      ].filter(Boolean) as string[]
    )
  );
};

/**
 * Lista de coletadores e técnicos cadastrados como padrão caso a equipe não esteja disponível
 */
export const COLETADORES_PADRAO: ColetadorResponsavel[] = [
  {
    id: 'col_01',
    nome: 'Ana Paula Medeiros',
    celular: '(83) 98844-1234',
    cargo: 'Técnica de Enfermagem / Coleta',
    email: 'anapaula@lab.com',
  },
  {
    id: 'col_02',
    nome: 'Carlos Eduardo Silva',
    celular: '(83) 99122-5678',
    cargo: 'Biomédico Coletador',
    email: 'carloseduardo@lab.com',
  },
  {
    id: 'col_03',
    nome: 'Juliana Torres',
    celular: '(83) 98733-9012',
    cargo: 'Enfermeira Coletadora',
    email: 'juliana@lab.com',
  },
  {
    id: 'col_04',
    nome: 'Marcos Vinicius Lima',
    celular: '(83) 99655-4321',
    cargo: 'Técnico de Laboratório',
    email: 'marcos@lab.com',
  },
];

/**
 * Lista agendamentos do cache local
 */
export function listarAgendamentosLocal(): AgendamentoColetaDomiciliar[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Salva agendamentos no cache local
 */
export function salvarAgendamentosLocal(itens: AgendamentoColetaDomiciliar[]): void {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(itens));
    }
  } catch (err) {
    console.warn('Erro ao salvar agendamentos no localStorage:', err);
  }
}

/**
 * Carrega agendamentos diretamente do Banco de Dados Supabase (com reconciliação por timestamp)
 */
export async function carregarAgendamentos(
  dataInicio?: string,
  dataFim?: string
): Promise<AgendamentoColetaDomiciliar[]> {
  const escopos = obterTodosEscoposAgenda();
  const mapaAgendamentos = new Map<string, AgendamentoColetaDomiciliar>();
  let consultaSucesso = false;

  for (const tenant of escopos) {
    const prefix = `tenant:${tenant}:agenda:coletas_domiciliares:`;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const url = `${SUPABASE_REST_URL}?key=ilike.${encodeURIComponent(prefix)}%25&select=value&order=key.asc`;
      const res = await fetch(url, {
        headers: {
          apikey: publicAnonKey,
          Authorization: `Bearer ${publicAnonKey}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        consultaSucesso = true;
        const data = await res.json();
        if (Array.isArray(data)) {
          data.forEach((item: any) => {
            const val: AgendamentoColetaDomiciliar = item?.value;
            if (val && val.id) {
              const existente = mapaAgendamentos.get(val.id);
              if (!existente) {
                mapaAgendamentos.set(val.id, val);
              } else {
                const timeNovo = val.atualizadoEm ? new Date(val.atualizadoEm).getTime() : 0;
                const timeAntigo = existente.atualizadoEm ? new Date(existente.atualizadoEm).getTime() : 0;
                if (timeNovo >= timeAntigo) {
                  mapaAgendamentos.set(val.id, val);
                }
              }
            }
          });
        }
      }
    } catch (err) {
      console.warn(`Erro ao consultar agendamentos no escopo ${tenant}:`, err);
    }
  }

  if (consultaSucesso) {
    let lista = Array.from(mapaAgendamentos.values());

    if (lista.length > 0) {
      salvarAgendamentosLocal(lista);
    } else {
      lista = listarAgendamentosLocal();
    }

    // Filtra por período se informado
    if (dataInicio && dataFim) {
      lista = lista.filter((ag) => ag.data >= dataInicio && ag.data <= dataFim);
    }

    return lista;
  }

  // Fallback offline
  const listaLocal = listarAgendamentosLocal();
  if (dataInicio && dataFim) {
    return listaLocal.filter((ag) => ag.data >= dataInicio && ag.data <= dataFim);
  }
  return listaLocal;
}

/**
 * Salva ou atualiza um agendamento no Supabase (em todos os escopos) e no cache local
 */
export async function salvarAgendamento(
  agendamento: AgendamentoColetaDomiciliar
): Promise<AgendamentoColetaDomiciliar> {
  const escopos = obterTodosEscoposAgenda();
  const agora = new Date().toISOString();

  const agendamentoAtualizado: AgendamentoColetaDomiciliar = {
    ...agendamento,
    atualizadoEm: agora,
    criadoEm: agendamento.criadoEm || agora,
  };

  // 1. Persiste no Banco de Dados Supabase em paralelo
  try {
    await Promise.allSettled(
      escopos.map((esc) => {
        const chave = `tenant:${esc}:agenda:coletas_domiciliares:${agendamentoAtualizado.id}`;
        return fetch(SUPABASE_REST_URL, {
          method: 'POST',
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: chave,
            value: agendamentoAtualizado,
          }),
        });
      })
    );
  } catch (err) {
    console.error('Falha ao persistir agendamento no Supabase:', err);
  }

  // 2. Atualiza no cache local
  const listaLocal = listarAgendamentosLocal();
  const idx = listaLocal.findIndex((item) => item.id === agendamentoAtualizado.id);
  if (idx !== -1) {
    listaLocal[idx] = agendamentoAtualizado;
  } else {
    listaLocal.push(agendamentoAtualizado);
  }
  salvarAgendamentosLocal(listaLocal);

  return agendamentoAtualizado;
}

/**
 * Exclui um agendamento no Supabase e no cache local
 */
export async function excluirAgendamento(id: string): Promise<boolean> {
  const escopos = obterTodosEscoposAgenda();

  try {
    await Promise.allSettled(
      escopos.map((esc) => {
        const chave = `tenant:${esc}:agenda:coletas_domiciliares:${id}`;
        return fetch(`${SUPABASE_REST_URL}?key=eq.${encodeURIComponent(chave)}`, {
          method: 'DELETE',
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${publicAnonKey}`,
          },
        });
      })
    );
  } catch (err) {
    console.warn('Falha ao excluir agendamento no Supabase:', err);
  }

  const listaLocal = listarAgendamentosLocal().filter((item) => item.id !== id);
  salvarAgendamentosLocal(listaLocal);
  return true;
}

/**
 * Atualiza rapidamente o status de um agendamento
 */
export async function atualizarStatusAgendamento(
  id: string,
  novoStatus: StatusAgendamentoColeta
): Promise<AgendamentoColetaDomiciliar | null> {
  const listaLocal = listarAgendamentosLocal();
  const agendamento = listaLocal.find((item) => item.id === id);
  if (!agendamento) return null;

  const atualizado: AgendamentoColetaDomiciliar = {
    ...agendamento,
    status: novoStatus,
    atualizadoEm: new Date().toISOString(),
  };

  return salvarAgendamento(atualizado);
}

/**
 * Calcula os slots de 30 minutos das 06:00 às 18:00 para uma data específica
 */
export function gerarSlotsDoDia(
  data: string,
  agendamentos: AgendamentoColetaDomiciliar[] = [],
  coletadorFiltroId?: string
): SlotHorarioDia[] {
  const listaAgendamentos = Array.isArray(agendamentos) ? agendamentos : [];

  // Lista de horários de 30 em 30 minutos das 06:00 até 18:00
  const horarios: Array<{ inicio: string; fim: string }> = [
    { inicio: '06:00', fim: '06:30' },
    { inicio: '06:30', fim: '07:00' },
    { inicio: '07:00', fim: '07:30' },
    { inicio: '07:30', fim: '08:00' },
    { inicio: '08:00', fim: '08:30' },
    { inicio: '08:30', fim: '09:00' },
    { inicio: '09:00', fim: '09:30' },
    { inicio: '09:30', fim: '10:00' },
    { inicio: '10:00', fim: '10:30' },
    { inicio: '10:30', fim: '11:00' },
    { inicio: '11:00', fim: '11:30' },
    { inicio: '11:30', fim: '12:00' },
    { inicio: '12:00', fim: '12:30' },
    { inicio: '12:30', fim: '13:00' },
    { inicio: '13:00', fim: '13:30' },
    { inicio: '13:30', fim: '14:00' },
    { inicio: '14:00', fim: '14:30' },
    { inicio: '14:30', fim: '15:00' },
    { inicio: '15:00', fim: '15:30' },
    { inicio: '15:30', fim: '16:00' },
    { inicio: '16:00', fim: '16:30' },
    { inicio: '16:30', fim: '17:00' },
    { inicio: '17:00', fim: '17:30' },
    { inicio: '17:30', fim: '18:00' },
  ];

  // Filtra agendamentos do dia selecionado
  const agendamentosDoDia = listaAgendamentos.filter((ag) => {
    if (!ag || ag.data !== data) return false;
    if (ag.status === 'cancelado') return false;
    if (coletadorFiltroId && ag.coletadorResponsavel?.id !== coletadorFiltroId) return false;
    return true;
  });

  return horarios.map(({ inicio, fim }) => {
    // Procura agendamento que colida com esse horário
    const agendado = agendamentosDoDia.find((ag) => {
      // Normaliza strings de horário
      const agInicio = ag.horario.slice(0, 5);
      return agInicio === inicio;
    });

    return {
      horario: inicio,
      horarioFim: fim,
      disponivel: !agendado,
      motivoIndisponibilidade: agendado ? 'agendado' : undefined,
      agendamento: agendado,
    };
  });
}
