import { projectId, publicAnonKey } from '../../../utils/supabase/info';
import { getSession } from '../utils/session';
import { listarUsuariosEquipe } from '../utils/equipeApi';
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

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const extrairUuidValido = (valor?: unknown): string => {
  const s = String(valor || '').trim().toLowerCase();
  return UUID_REGEX.test(s) ? s : '';
};

export const AGENDA_COLETAS_UPDATED_EVENT = 'nf_agenda_coletas_updated';

/**
 * Normaliza string removendo acentuação e espaços extras
 */
const normalizarTexto = (valor: string) =>
  String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/**
 * Valida se o cargo é elegível para Coleta Domiciliar na Matriz.
 * Regra estrita: apenas usuários dos perfis:
 * 1. "Técnico de Lab / Aux. Laboratório"
 * 2. "Analista de Nível Superior"
 */
export const isCargoAptoColetaDomiciliar = (cargoOuNivel?: string | null): boolean => {
  const c = normalizarTexto(cargoOuNivel || '');
  if (!c) return false;

  // Técnico de Unidade nunca entra na coleta domiciliar
  if (c.includes('tecnico de unidade')) return false;

  const isTecnicoLabOuAux =
    c.includes('tecnico de lab') ||
    c.includes('tecnico de analises clinicas') ||
    c.includes('aux. laboratorio') ||
    c.includes('aux. de laboratorio') ||
    c.includes('auxiliar de laboratorio') ||
    c.includes('tecnico de laboratorio');

  const isAnalistaSuperior =
    c.includes('analista de nivel superior') ||
    c.includes('analista nivel superior') ||
    c.includes('biomedico') ||
    c.includes('bioquimico') ||
    c.includes('farmaceutico bioquimico');

  return isTecnicoLabOuAux || isAnalistaSuperior;
};

/**
 * Normaliza o cargo para exibição padronizada
 */
export const normalizarCargoExibicao = (cargoOuNivel?: string | null): string => {
  const c = normalizarTexto(cargoOuNivel || '');
  if (
    c.includes('analista de nivel superior') ||
    c.includes('analista nivel superior') ||
    c.includes('biomedico') ||
    c.includes('bioquimico')
  ) {
    return 'Analista de Nível Superior';
  }
  return 'Técnico de Lab / Aux. Laboratório';
};

/**
 * Valida se o usuário pertence à Matriz
 */
export const isUsuarioDaMatriz = (unidadeSlug?: string | null, role?: string | null): boolean => {
  if (
    !unidadeSlug ||
    unidadeSlug === '__matriz__' ||
    unidadeSlug === 'matriz' ||
    unidadeSlug === 'matriz-padrao' ||
    unidadeSlug === 'matriz-principal'
  ) {
    return true;
  }
  const u = normalizarTexto(unidadeSlug);
  if (u.includes('matriz')) return true;
  const r = normalizarTexto(role || '');
  if (r === 'admin' || r === 'matriz') return true;
  return false;
};

/**
 * Lista de coletadores padrão (mantida vazia para garantir que nenhum mock fictício seja exibido)
 */
export const COLETADORES_PADRAO: ColetadorResponsavel[] = [];

/**
 * Carrega a lista de coletadores diretamente dos usuários cadastrados no Supabase,
 * filtrando exclusivamente perfis reais de:
 * - "Técnico de Lab / Aux. Laboratório"
 * - "Analista de Nível Superior"
 * Nunca utiliza nomes fictícios ou mock de fallback.
 */
export async function carregarColetadoresMatriz(): Promise<ColetadorResponsavel[]> {
  // 1. Tenta buscar direto da tabela kv_store_6f68749b via REST com anonKey (funciona para qualquer perfil)
  try {
    const url = `${SUPABASE_REST_URL}?key=ilike.usuario:%25&select=value&order=key.asc`;
    const options: RequestInit = {
      headers: {
        apikey: publicAnonKey,
        Authorization: `Bearer ${publicAnonKey}`,
      },
    };
    if (typeof AbortController !== 'undefined') {
      try {
        const controller = new AbortController();
        setTimeout(() => {
          try {
            controller.abort();
          } catch { }
        }, 4000);
        options.signal = controller.signal;
      } catch { }
    }

    const res = await fetch(url, options);

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const coletadoresEncontrados: ColetadorResponsavel[] = [];
        for (const item of data) {
          const u = item?.value;
          if (!u || !u.nome) continue;
          if (!isUsuarioDaMatriz(u.unidadeSlug, u.role)) continue;
          if (!isCargoAptoColetaDomiciliar(u.organizationalLevel)) continue;

          const uuidUsuario = extrairUuidValido(u.user_id || u.userId || u.id);
          coletadoresEncontrados.push({
            id: uuidUsuario || u.email || `col_${normalizarTexto(u.nome).replace(/\s+/g, '_')}`,
            ...(uuidUsuario ? { userId: uuidUsuario, user_id: uuidUsuario } : {}),
            nome: u.nome,
            cargo: normalizarCargoExibicao(u.organizationalLevel),
            celular: u.celular || u.telefone || '',
            email: u.email || '',
          });
        }

        if (coletadoresEncontrados.length > 0) {
          coletadoresEncontrados.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
          return coletadoresEncontrados;
        }
      }
    }
  } catch (err) {
    console.warn('Erro ao consultar usuários no Supabase REST:', err);
  }

  // 2. Fallback para a API de equipe caso o gestor esteja logado
  try {
    const usuarios = await listarUsuariosEquipe().catch(() => []);
    if (Array.isArray(usuarios) && usuarios.length > 0) {
      const filtrados = usuarios
        .filter(
          (u) =>
            isUsuarioDaMatriz(u.unidadeSlug, u.role) &&
            isCargoAptoColetaDomiciliar(u.organizationalLevel)
        )
        .map((u, idx) => {
          const uuidUsuario = extrairUuidValido((u as any).user_id || (u as any).userId || (u as any).id);
          return {
            id: uuidUsuario || u.email || `col_matriz_${idx}`,
            ...(uuidUsuario ? { userId: uuidUsuario, user_id: uuidUsuario } : {}),
            nome: u.nome,
            cargo: normalizarCargoExibicao(u.organizationalLevel),
            celular: (u as any).celular || (u as any).telefone || '',
            email: u.email,
          };
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      if (filtrados.length > 0) return filtrados;
    }
  } catch {
    // ignora
  }

  // Se nenhum usuário for retornado do banco, retorna array vazio (NUNCA lista mock)
  return [];
}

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
      window.dispatchEvent(new CustomEvent(AGENDA_COLETAS_UPDATED_EVENT, { detail: itens }));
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
 * Retorna a data (YYYY-MM-DD) e hora (HH:mm) locais atuais
 */
export function obterDataEHoraAtual(): { hojeYMD: string; horaAtual: string } {
  const agora = new Date();
  const hojeYMD = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  const horaAtual = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  return { hojeYMD, horaAtual };
}

/**
 * Valida se uma combinação de data e horário já expirou (está no passado)
 */
export function isHorarioPassado(data: string, horario: string, horaReferencia?: string): boolean {
  if (!data || !horario) return false;
  const { hojeYMD, horaAtual } = obterDataEHoraAtual();
  const horaCorte = horaReferencia || horaAtual;

  if (data < hojeYMD) return true;
  if (data === hojeYMD) {
    const h = horario.slice(0, 5);
    return h <= horaCorte;
  }
  return false;
}

/**
 * Calcula os slots de 30 minutos das 06:00 às 18:00 para uma data específica,
 * identificando agendamentos existentes e bloqueando horários passados no dia de hoje.
 */
export function gerarSlotsDoDia(
  data: string,
  agendamentos: AgendamentoColetaDomiciliar[] = [],
  coletadorFiltroId?: string,
  horaReferencia?: string
): SlotHorarioDia[] {
  const listaAgendamentos = Array.isArray(agendamentos) ? agendamentos : [];
  const { hojeYMD, horaAtual } = obterDataEHoraAtual();
  const horaCorte = horaReferencia || horaAtual;
  const isDataPassada = data < hojeYMD;
  const isHoje = data === hojeYMD;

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
    // NÃO descarta cancelados: o agendamento cancelado deve continuar visível como cancelado sem ser excluído
    if (coletadorFiltroId && ag.coletadorResponsavel?.id !== coletadorFiltroId) return false;
    return true;
  });

  return horarios.map(({ inicio, fim }) => {
    // Todos os agendamentos que colidem com esse horário
    const agendadosNesseHorario = agendamentosDoDia.filter((ag) => {
      const agInicio = ag.horario.slice(0, 5);
      return agInicio === inicio;
    });

    const agendadoAtivo = agendadosNesseHorario.find((ag) => ag.status !== 'cancelado');
    const primeiroAgendamento = agendadosNesseHorario[0];

    // O horário só é considerado indisponível para novos agendamentos se houver agendamento ATIVO ou se já passou
    const estaOcupadoAtivo = Boolean(agendadoAtivo);
    const jaPassou = isDataPassada || (isHoje && inicio <= horaCorte);

    let motivo: SlotHorarioDia['motivoIndisponibilidade'];
    if (estaOcupadoAtivo) {
      motivo = 'agendado';
    } else if (jaPassou) {
      motivo = 'horario_passado';
    }

    const disponivel = !estaOcupadoAtivo && !jaPassou;

    return {
      horario: inicio,
      horarioFim: fim,
      disponivel,
      motivoIndisponibilidade: motivo,
      agendamento: agendadoAtivo || primeiroAgendamento,
      agendamentos: agendadosNesseHorario,
      isPassado: jaPassou,
    };
  });
}
