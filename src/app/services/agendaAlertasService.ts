import type { AgendamentoColetaDomiciliar } from '../types/agendaColeta';

let audioContext: AudioContext | null = null;
let alarmeIntervalId: any = null;
const alarmesTocadosIds = new Set<string>();

/**
 * Toca sinal sonoro sintetizado de alarme médico (bips de alerta)
 */
export function tocarSomAlarme(repeticoes = 4): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioContext) {
      audioContext = new AudioContextClass();
    }

    if (audioContext.state === 'suspended') {
      audioContext.resume();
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
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([300, 150, 300, 150, 600]);
    }
  } catch (err) {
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

/**
 * Dispara uma notificação nativa no celular ou navegador
 */
export function dispararNotificacaoNativa(
  titulo: string,
  opcoes?: NotificationOptions
): void {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(titulo, {
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        vibrate: [300, 150, 300, 150, 600],
        ...opcoes,
      });
    }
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
 * Dispara alarme e notificação 30 minutos antes para o coletador
 */
export function verificarDispararAlarmes30Min(
  agendamentos: AgendamentoColetaDomiciliar[],
  onAlarmeDisparado?: (agendamento: AgendamentoColetaDomiciliar) => void
): void {
  if (typeof window === 'undefined') return;

  const agora = new Date();
  const hojeYMD = agora.toISOString().slice(0, 10);
  const minutosAtuais = agora.getHours() * 60 + agora.getMinutes();

  agendamentos.forEach((ag) => {
    if (ag.data !== hojeYMD) return;
    if (ag.status === 'cancelado' || ag.status === 'realizado') return;

    const [h, m] = ag.horario.split(':').map(Number);
    const minutosAgendamento = h * 60 + m;
    const diferencaMinutos = minutosAgendamento - minutosAtuais;

    // Alarme dispara quando faltam entre 25 e 32 minutos para a coleta (faixa dos 30 minutos)
    // e também quando faltam menos de 5 minutos
    const chaveAlarme = `${ag.id}_${hojeYMD}_${minutosAgendamento}`;

    if (diferencaMinutos >= 25 && diferencaMinutos <= 32 && !alarmesTocadosIds.has(chaveAlarme)) {
      alarmesTocadosIds.add(chaveAlarme);

      // 1. Toca som e vibra
      tocarSomAlarme(6);

      // 2. Dispara notificação nativa
      dispararNotificacaoNativa(
        `🚨 Coleta em 30 min: ${ag.paciente.nome}`,
        {
          body: `Horário: ${ag.horario} | ${ag.endereco.bairro} (${ag.endereco.logradouro}, ${ag.endereco.numero})\nColetador(a): ${ag.coletadorResponsavel.nome}`,
          tag: chaveAlarme,
          requireInteraction: true,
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
 */
export function iniciarMonitoramentoAlarmes(
  obterAgendamentos: () => AgendamentoColetaDomiciliar[],
  onAlarmeDisparado: (agendamento: AgendamentoColetaDomiciliar) => void
): () => void {
  if (alarmeIntervalId) {
    clearInterval(alarmeIntervalId);
  }

  // Tenta pedir permissão na inicialização
  solicitarPermissaoNotificacao();

  alarmeIntervalId = setInterval(() => {
    const lista = obterAgendamentos();
    verificarDispararAlarmes30Min(lista, onAlarmeDisparado);
  }, 30000);

  // Executa checagem imediata
  verificarDispararAlarmes30Min(obterAgendamentos(), onAlarmeDisparado);

  return () => {
    if (alarmeIntervalId) {
      clearInterval(alarmeIntervalId);
      alarmeIntervalId = null;
    }
  };
}
