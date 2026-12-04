import type { AgendamentoColetaDomiciliar, ColetadorResponsavel } from '../types/agendaColeta';
import { getSession } from '../utils/session';
import { construirUrlCriarAlarmeApp } from '../utils/alarmeCelular';

export interface UsuarioAlarmeIdentidade {
  id?: string | null;
  userId?: string | null;
  user_id?: string | null;
  email?: string | null;
  nome?: string | null;
}

export const ALARMES_TOCADOS_STORAGE_KEY = 'nf_agenda_alarmes_tocados_v1';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let audioContext: AudioContext | null = null;
let alarmeIntervalId: any = null;
const alarmesTocadosIds = new Set<string>();

const normalizarTextoComparacao = (valor?: string | null): string =>
  String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const normalizarEmail = (valor?: string | null): string =>
  String(valor || '').trim().toLowerCase();

const pareceEmail = (valor?: string | null): boolean => {
  const email = normalizarEmail(valor);
  return Boolean(email && email.includes('@'));
};

const extrairUuidValido = (valor?: string | null): string => {
  const s = normalizarEmail(valor);
  return UUID_REGEX.test(s) ? s : '';
};

/**
 * Resolve o identificador padronizado de destinatário para um coletador,
 * priorizando UUID (`user_id` / `userId` / `id` UUID) e mantendo e-mail como fallback.
 */
export function resolverDestinatarioColetador(
  coletador?: Partial<ColetadorResponsavel> | null
): string {
  if (!coletador) return '';
  const uuid =
    extrairUuidValido(coletador.user_id) ||
    extrairUuidValido(coletador.userId) ||
    extrairUuidValido(coletador.id);
  if (uuid) return uuid;

  const email = normalizarEmail(
    coletador.email || (pareceEmail(coletador.id) ? coletador.id : '')
  );
  if (email) return email;

  return normalizarEmail(coletador.id);
}

const lerMapaAlarmesStorage = (): Record<string, string[]> => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(ALARMES_TOCADOS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string[]>;
  } catch {
    return {};
  }
};

const salvarMapaAlarmesStorage = (hojeYMD: string, idsDoDia: Set<string>): void => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: Record<string, string[]> = {
      [hojeYMD]: Array.from(idsDoDia),
    };
    window.localStorage.setItem(ALARMES_TOCADOS_STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('[AgendaAlertas] Não foi possível persistir alarmes tocados no localStorage:', err);
  }
};

const carregarAlarmesTocadosDoDia = (hojeYMD: string): Set<string> => {
  const mapa = lerMapaAlarmesStorage();
  const chavesDatas = Object.keys(mapa);
  const tinhaDiasAnteriores = chavesDatas.some((data) => data !== hojeYMD);
  const listaHoje = Array.isArray(mapa[hojeYMD]) ? mapa[hojeYMD] : [];

  const conjunto = new Set<string>(listaHoje);
  alarmesTocadosIds.forEach((chave) => {
    if (chave.includes(`_${hojeYMD}_`)) {
      conjunto.add(chave);
    }
  });

  if (tinhaDiasAnteriores) {
    salvarMapaAlarmesStorage(hojeYMD, conjunto);
  }

  return conjunto;
};

const registrarAlarmeTocado = (hojeYMD: string, chaveAlarme: string): void => {
  alarmesTocadosIds.add(chaveAlarme);
  const conjuntoAtual = carregarAlarmesTocadosDoDia(hojeYMD);
  conjuntoAtual.add(chaveAlarme);
  salvarMapaAlarmesStorage(hojeYMD, conjuntoAtual);
};

/**
 * Limpa apenas o cache em memória (simula F5 / recarregamento de página em testes)
 */
export function limparAlarmesTocadosMemoria(): void {
  alarmesTocadosIds.clear();
}

/**
 * Limpa o registro de alarmes já disparados em memória e localStorage (útil para testes)
 */
export function limparAlarmesTocados(): void {
  alarmesTocadosIds.clear();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(ALARMES_TOCADOS_STORAGE_KEY);
    }
  } catch {
    // ignora
  }
}

/**
 * Verifica se o usuário autenticado corresponde ao coletador responsável
 * selecionado no agendamento.
 */
export function isUsuarioColetadorSelecionado(
  agendamento: AgendamentoColetaDomiciliar | null | undefined,
  usuarioAtual?: UsuarioAlarmeIdentidade | null
): boolean {
  const coletador = agendamento?.coletadorResponsavel;
  if (!coletador || !usuarioAtual) return false;

  // 1. Quando ambos possuem UUID, compara estritamente pelo UUID
  const uuidColetador =
    extrairUuidValido(coletador.user_id) ||
    extrairUuidValido(coletador.userId) ||
    extrairUuidValido(coletador.id);
  const uuidUsuario =
    extrairUuidValido(usuarioAtual.user_id) ||
    extrairUuidValido(usuarioAtual.userId) ||
    extrairUuidValido(usuarioAtual.id);
  if (uuidColetador && uuidUsuario) {
    return uuidColetador === uuidUsuario;
  }

  // 2. Quando ambos possuem e-mail, compara estritamente pelo e-mail
  const emailColetador = normalizarEmail(
    coletador.email || (pareceEmail(coletador.id) ? coletador.id : '')
  );
  const emailUsuario = normalizarEmail(
    usuarioAtual.email || (pareceEmail(usuarioAtual.id) ? usuarioAtual.id : '')
  );
  if (emailColetador && emailUsuario) {
    return emailColetador === emailUsuario;
  }

  // 3. Quando ambos possuem ID explícito, compara pelo ID
  const idColetador = normalizarEmail(coletador.id);
  const idUsuario = normalizarEmail(usuarioAtual.id || usuarioAtual.userId || usuarioAtual.user_id);
  if (idColetador && idUsuario) {
    return idColetador === idUsuario;
  }

  // 4. Fallback para agendamentos legados sem e-mail/UUID salvo no coletador
  const nomeColetador = normalizarTextoComparacao(coletador.nome);
  const nomeUsuario = normalizarTextoComparacao(usuarioAtual.nome);
  if (nomeColetador && nomeUsuario) {
    return nomeColetador === nomeUsuario;
  }

  return false;
}

/**
 * Toca sinal sonoro sintetizado de alarme médico (bips de alerta)
 * com proteção contra NotAllowedError de autoplay bloqueado no mobile.
 */
export function tocarSomAlarme(repeticoes = 4): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioContext) {
      audioContext = new AudioContextClass();
    }

    if (audioContext.state === 'suspended' && typeof audioContext.resume === 'function') {
      const resumeResult = audioContext.resume();
      if (resumeResult && typeof (resumeResult as Promise<void>).catch === 'function') {
        (resumeResult as Promise<void>).catch((err: any) => {
          if (err?.name === 'NotAllowedError') {
            console.info('[AgendaAlertas] Autoplay de áudio bloqueado pelo navegador (NotAllowedError).');
          } else {
            console.warn('[AgendaAlertas] Falha ao retomar AudioContext:', err);
          }
        });
      }
    }

    const agora = audioContext.currentTime;

    for (let i = 0; i < repeticoes; i++) {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();

      osc.type = 'triangle';
      // Frequência do bipe: 880Hz (A5) alternando com 1046Hz (C6)
      osc.frequency.setValueAtTime(i % 2 === 0 ? 880 : 1046, agora + i * 0.25);

      gain.gain.setValueAtTime(0, agora + i * 0.25);
      gain.gain.linearRampToValueAtTime(0.4, agora + i * 0.25 + 0.05);
      gain.gain.linearRampToValueAtTime(0, agora + i * 0.25 + 0.2);

      osc.connect(gain);
      gain.connect(audioContext.destination);

      osc.start(agora + i * 0.25);
      osc.stop(agora + i * 0.25 + 0.2);
    }

    // Vibração tátil no celular se suportado
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([300, 150, 300, 150, 600]);
      } catch {
        // ignora bloqueio de vibração sem interação prévia
      }
    }
  } catch (err: any) {
    if (err?.name === 'NotAllowedError') {
      console.info('[AgendaAlertas] Áudio bloqueado por política de autoplay (NotAllowedError).');
      return;
    }
    console.warn('Não foi possível emitir sinal sonoro:', err);
  }
}

/**
 * Solicita permissão para notificações do navegador
 */
export async function solicitarPermissaoNotificacao(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission !== 'denied') {
      const perm = await Notification.requestPermission();
      return perm === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

export type NotificacaoNativaOpcoes = NotificationOptions & {
  vibrate?: number[];
  renotify?: boolean;
  data?: Record<string, unknown>;
};

/**
 * Dispara uma notificação nativa compatível com Android PWA via ServiceWorkerRegistration.showNotification,
 * mantendo new Notification(...) apenas como fallback quando o Service Worker não está disponível.
 */
export async function dispararNotificacaoNativa(
  titulo: string,
  opcoes?: NotificacaoNativaOpcoes
): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const opcoesCompletas: NotificacaoNativaOpcoes = {
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      vibrate: [300, 150, 300, 150, 600],
      ...opcoes,
    };

    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      navigator.serviceWorker?.ready
    ) {
      try {
        const registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
        if (registration && typeof registration.showNotification === 'function') {
          await registration.showNotification(titulo, opcoesCompletas as NotificationOptions);
          return;
        }
      } catch (swErr) {
        console.warn(
          '[AgendaAlertas] Falha em ServiceWorkerRegistration.showNotification, tentando fallback:',
          swErr
        );
      }
    }

    const { vibrate: _vibrate, renotify: _renotify, ...fallbackOptions } = opcoesCompletas;
    new Notification(titulo, fallbackOptions);
  } catch (err) {
    console.warn('Erro ao disparar notificação nativa:', err);
  }
}

/**
 * Gera texto formatado para envio no WhatsApp do coletador com o resumo do dia seguinte (D-1)
 */
export function gerarRoteiroVesperaWhatsApp(
  dataAmanha: string,
  coletadorNome: string,
  coletas: AgendamentoColetaDomiciliar[]
): string {
  const coletasOrdenadas = [...coletas].sort((a, b) => a.horario.localeCompare(b.horario));
  const [ano, mes, dia] = dataAmanha.split('-');
  const dataFormatada = `${dia}/${mes}/${ano}`;

  let texto = `📋 *ROTEIRO DE COLETAS DOMICILIARES - ${dataFormatada}*\n`;
  texto += `👩‍⚕️ *Coletador(a):* ${coletadorNome}\n`;
  texto += `📍 *Total de Agendamentos:* ${coletasOrdenadas.length}\n`;
  texto += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

  coletasOrdenadas.forEach((coleta, idx) => {
    texto += `*${idx + 1}º - ${coleta.horario}* | *${coleta.paciente.nome}*\n`;
    texto += `📍 ${coleta.endereco.logradouro}, ${coleta.endereco.numero} - ${coleta.endereco.bairro}\n`;
    if (coleta.endereco.pontoReferencia) {
      texto += `📌 *Ref:* ${coleta.endereco.pontoReferencia}\n`;
    }
    texto += `📞 Tel: ${coleta.paciente.celular}\n`;
    texto += `🧪 ${coleta.exames.length} exames ${coleta.jejumObrigatorio ? '⚠️ *Jejum*' : '✓ Sem jejum'}\n`;
    if (coleta.endereco.linkGoogleMaps) {
      texto += `🗺️ GPS: ${coleta.endereco.linkGoogleMaps}\n`;
    }
    texto += `\n`;
  });

  texto += `━━━━━━━━━━━━━━━━━━━━━\n`;
  texto += `⚠️ *Lembre-se:* alarmes automáticos serão acionados 30 minutos antes de cada coleta no sistema!`;

  return texto;
}

/**
 * Abre o WhatsApp com o roteiro do dia seguinte
 */
export function enviarRoteiroVesperaWhatsApp(
  telefoneColetador: string,
  dataAmanha: string,
  coletadorNome: string,
  coletas: AgendamentoColetaDomiciliar[]
): void {
  const texto = gerarRoteiroVesperaWhatsApp(dataAmanha, coletadorNome, coletas);
  const foneLimpo = telefoneColetador.replace(/\D/g, '');
  const foneComPais = foneLimpo.startsWith('55') ? foneLimpo : `55${foneLimpo}`;
  const url = `https://api.whatsapp.com/send?phone=${foneComPais}&text=${encodeURIComponent(texto)}`;
  window.open(url, '_blank');
}

/**
 * Dispara alarme e notificação 30 minutos antes apenas para o coletador selecionado
 */
export function verificarDispararAlarmes30Min(
  agendamentos: AgendamentoColetaDomiciliar[],
  onAlarmeDisparado?: (agendamento: AgendamentoColetaDomiciliar) => void,
  usuarioAtual?: UsuarioAlarmeIdentidade | null
): void {
  if (typeof window === 'undefined') return;

  const usuarioResolvido: UsuarioAlarmeIdentidade | null =
    usuarioAtual === undefined ? getSession() : usuarioAtual;
  if (!usuarioResolvido) return;

  const agora = new Date();
  const hojeYMD = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(
    agora.getDate()
  ).padStart(2, '0')}`;
  const minutosAtuais = agora.getHours() * 60 + agora.getMinutes();
  const chaveUsuario =
    normalizarEmail(
      usuarioResolvido.user_id ||
        usuarioResolvido.userId ||
        usuarioResolvido.email ||
        usuarioResolvido.id
    ) || normalizarTextoComparacao(usuarioResolvido.nome);

  const alarmesTocadosHoje = carregarAlarmesTocadosDoDia(hojeYMD);

  agendamentos.forEach((ag) => {
    if (!ag || ag.data !== hojeYMD) return;
    if (ag.status === 'cancelado' || ag.status === 'realizado') return;
    if (!isUsuarioColetadorSelecionado(ag, usuarioResolvido)) return;

    const [h, m] = ag.horario.split(':').map(Number);
    const minutosAgendamento = h * 60 + m;
    const diferencaMinutos = minutosAgendamento - minutosAtuais;

    // Alarme dispara quando faltam entre 25 e 32 minutos para a coleta (faixa dos 30 minutos)
    const chaveAlarme = `${ag.id}_${hojeYMD}_${minutosAgendamento}_${chaveUsuario}`;

    if (
      diferencaMinutos >= 25 &&
      diferencaMinutos <= 32 &&
      !alarmesTocadosHoje.has(chaveAlarme) &&
      !alarmesTocadosIds.has(chaveAlarme)
    ) {
      alarmesTocadosHoje.add(chaveAlarme);
      registrarAlarmeTocado(hojeYMD, chaveAlarme);

      // 1. Toca som e vibra (protegido contra NotAllowedError para nunca interromper modal/notificação)
      try {
        tocarSomAlarme(6);
      } catch (audioErr) {
        console.warn('[AgendaAlertas] Falha ao reproduzir áudio do alarme:', audioErr);
      }

      // 2. Dispara notificação nativa (Service Worker com fallback para Notification)
      const urlAlarme = construirUrlCriarAlarmeApp({
        data: ag.data,
        horario: ag.horario,
        paciente: ag.paciente.nome,
        endereco: `${ag.endereco.logradouro}, ${ag.endereco.numero} - ${ag.endereco.bairro}`,
        categoria: ag.categoria,
      });

      void dispararNotificacaoNativa(
        `🚨 Coleta em 30 min: ${ag.paciente.nome}`,
        {
          body: `Horário: ${ag.horario} | ${ag.endereco.bairro} (${ag.endereco.logradouro}, ${ag.endereco.numero})\nColetador(a): ${ag.coletadorResponsavel.nome}`,
          tag: chaveAlarme,
          requireInteraction: true,
          data: {
            url: ag.endereco.linkGoogleMaps || '/app/agenda',
            url_destino: ag.endereco.linkGoogleMaps || '/app/agenda',
            url_rota: ag.endereco.linkGoogleMaps || undefined,
            url_app: '/app/agenda',
            url_alarme: urlAlarme,
          },
        }
      );

      // 3. Callback para abrir modal de alarme visual
      if (onAlarmeDisparado) {
        onAlarmeDisparado(ag);
      }
    }
  });
}

/**
 * Inicia monitoramento contínuo em segundo plano (roda a cada 30 segundos)
 * filtrando exclusivamente os agendamentos do coletador selecionado autenticado.
 */
export function iniciarMonitoramentoAlarmes(
  obterAgendamentos: () => AgendamentoColetaDomiciliar[],
  onAlarmeDisparado: (agendamento: AgendamentoColetaDomiciliar) => void,
  obterUsuarioAtual?: () => UsuarioAlarmeIdentidade | null
): () => void {
  if (alarmeIntervalId) {
    clearInterval(alarmeIntervalId);
  }

  const resolverUsuario = () => (obterUsuarioAtual ? obterUsuarioAtual() : getSession());

  const usuarioInicial = resolverUsuario();
  const listaInicial = obterAgendamentos();
  const temAgendamentoDoUsuario = Boolean(
    usuarioInicial &&
      listaInicial.some(
        (ag) =>
          ag &&
          ag.status !== 'cancelado' &&
          ag.status !== 'realizado' &&
          isUsuarioColetadorSelecionado(ag, usuarioInicial)
      )
  );

  // Solicita permissão de notificação apenas se o usuário autenticado for coletador de algum agendamento ativo
  if (temAgendamentoDoUsuario) {
    solicitarPermissaoNotificacao();
  }

  alarmeIntervalId = setInterval(() => {
    const lista = obterAgendamentos();
    verificarDispararAlarmes30Min(lista, onAlarmeDisparado, resolverUsuario());
  }, 30000);

  // Executa checagem imediata
  verificarDispararAlarmes30Min(listaInicial, onAlarmeDisparado, usuarioInicial);

  return () => {
    if (alarmeIntervalId) {
      clearInterval(alarmeIntervalId);
      alarmeIntervalId = null;
    }
  };
}
