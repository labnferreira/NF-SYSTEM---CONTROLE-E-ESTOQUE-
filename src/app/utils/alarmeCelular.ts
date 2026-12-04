import { Capacitor, registerPlugin } from '@capacitor/core';

export interface AlarmeRelogioPlugin {
  criarAlarme(options: {
    hora: number;
    minuto: number;
    mensagem?: string;
    pularConfirmacao?: boolean;
  }): Promise<{ ok: boolean; fallbackRelogio?: boolean }>;
  abrirRelogio(): Promise<{ ok: boolean }>;
}

const AlarmeRelogioNative = registerPlugin<AlarmeRelogioPlugin>('AlarmeRelogio');

export function isAndroidNativoCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isDispositivoIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

export interface DadosAlarmeCelular {
  data?: string; // YYYY-MM-DD
  horario: string; // HH:mm
  paciente: string;
  endereco?: string;
  categoria?: string;
  antecedenciaMinutos?: number;
}

export interface HorarioCalculadoAlarme {
  hora: number;
  minuto: number;
  horarioFormatado: string;
}

/**
 * Calcula o horário do alarme subtraindo os minutos de antecedência (padrão: 0 = horário exato da coleta).
 */
export function calcularHorarioAlarme(
  horario: string,
  antecedenciaMinutos = 0
): HorarioCalculadoAlarme {
  const match = String(horario || '').trim().match(/^(\d{1,2}):(\d{2})/);
  const h = match ? Math.min(23, Math.max(0, Number(match[1]))) : 8;
  const m = match ? Math.min(59, Math.max(0, Number(match[2]))) : 0;

  let totalMin = h * 60 + m - Math.max(0, antecedenciaMinutos);
  while (totalMin < 0) {
    totalMin += 24 * 60;
  }
  totalMin = totalMin % (24 * 60);

  const hora = Math.floor(totalMin / 60);
  const minuto = totalMin % 60;
  const horarioFormatado = `${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;

  return { hora, minuto, horarioFormatado };
}

/**
 * Constrói o caminho interno (/app/agenda?criarAlarme=1&...) usado pela notificação Web Push
 * para abrir o assistente de criação de alarme no celular.
 */
export function construirUrlCriarAlarmeApp(dados: DadosAlarmeCelular): string {
  const params = new URLSearchParams();
  params.set('criarAlarme', '1');
  if (dados.data) params.set('data', dados.data);
  params.set('horario', dados.horario || '08:30');
  params.set('paciente', (dados.paciente || 'Coleta Agendada').slice(0, 120));
  if (dados.endereco) params.set('endereco', dados.endereco.slice(0, 180));
  if (dados.categoria) params.set('categoria', dados.categoria);
  if (typeof dados.antecedenciaMinutos === 'number') {
    params.set('antecedencia', String(dados.antecedenciaMinutos));
  }
  return `/app/agenda?${params.toString()}`;
}

/**
 * Extrai os parâmetros de criação de alarme a partir de uma query string (?criarAlarme=1&...).
 */
export function lerDadosAlarmeDaQuery(search: string): DadosAlarmeCelular | null {
  try {
    const params = new URLSearchParams(search || '');
    if (params.get('criarAlarme') !== '1') return null;

    const horario = params.get('horario') || '08:30';
    const paciente = params.get('paciente') || 'Coleta Agendada';
    const data = params.get('data') || undefined;
    const endereco = params.get('endereco') || undefined;
    const categoria = params.get('categoria') || undefined;
    const antParam = params.get('antecedencia');
    const antRaw = antParam !== null && antParam.trim() !== '' ? Number(antParam) : NaN;
    const antecedenciaMinutos = Number.isFinite(antRaw) && antRaw >= 0 ? antRaw : 0;

    return {
      data,
      horario,
      paciente,
      endereco,
      categoria,
      antecedenciaMinutos,
    };
  } catch {
    return null;
  }
}

/**
 * Gera URI Android Intent para abrir o app Relógio/Despertador nativo do celular
 * já preenchido com hora, minuto e título da coleta.
 */
export function construirIntentAlarmeAndroid(dados: DadosAlarmeCelular): string {
  const antecedencia = typeof dados.antecedenciaMinutos === 'number' ? dados.antecedenciaMinutos : 0;
  const { hora, minuto } = calcularHorarioAlarme(dados.horario, antecedencia);
  const rotuloBase =
    dados.categoria === 'citologia'
      ? 'Citologia'
      : dados.categoria === 'eletrocardiograma'
        ? 'ECG'
        : 'Coleta';
  const mensagem = `${rotuloBase} ${dados.horario} - ${dados.paciente}${
    dados.endereco ? ` (${dados.endereco})` : ''
  }`.slice(0, 120);

  return (
    `intent:#Intent;` +
    `action=android.intent.action.SET_ALARM;` +
    `i.android.intent.extra.alarm.HOUR=${hora};` +
    `i.android.intent.extra.alarm.MINUTES=${minuto};` +
    `S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(mensagem)};` +
    `B.android.intent.extra.alarm.SKIP_UI=false;` +
    `end`
  );
}

/**
 * Gera URL para o app Atalhos do iOS (Apple Shortcuts) criar o alarme diretamente
 * no app Relógio do iPhone já com o horário da coleta.
 */
export function construirUrlAtalhoRelogioIos(
  dados: DadosAlarmeCelular,
  nomeAtalho = 'Alarme Coleta'
): string {
  const antecedencia = typeof dados.antecedenciaMinutos === 'number' ? dados.antecedenciaMinutos : 0;
  const { horarioFormatado } = calcularHorarioAlarme(dados.horario, antecedencia);
  const params = new URLSearchParams({
    name: nomeAtalho,
    input: 'text',
    text: horarioFormatado,
  });
  return `shortcuts://run-shortcut?${params.toString()}`;
}

/**
 * Aciona o plugin nativo AlarmeRelogio (Capacitor Android APK) para abrir o app Relógio
 * já preenchido com a hora, minuto e mensagem da coleta via AlarmClock.ACTION_SET_ALARM.
 */
export async function criarAlarmeNativoAndroid(
  dados: DadosAlarmeCelular
): Promise<{ ok: boolean; mensagemErro?: string }> {
  if (!isAndroidNativoCapacitor()) {
    return {
      ok: false,
      mensagemErro: 'Disponível apenas no aplicativo Android instalado (APK NFSystem).',
    };
  }

  const antecedencia = typeof dados.antecedenciaMinutos === 'number' ? dados.antecedenciaMinutos : 0;
  const { hora, minuto } = calcularHorarioAlarme(dados.horario, antecedencia);
  const rotuloBase =
    dados.categoria === 'citologia'
      ? 'Citologia'
      : dados.categoria === 'eletrocardiograma'
        ? 'ECG'
        : 'Coleta';
  const mensagem = `${rotuloBase} ${dados.horario} - ${dados.paciente}${
    dados.endereco ? ` (${dados.endereco})` : ''
  }`.slice(0, 120);

  try {
    const res = await AlarmeRelogioNative.criarAlarme({
      hora,
      minuto,
      mensagem,
      pularConfirmacao: false,
    });
    return { ok: Boolean(res?.ok !== false) };
  } catch (err: any) {
    return {
      ok: false,
      mensagemErro: String(err?.message || 'Não foi possível abrir o Relógio do Android.'),
    };
  }
}

const resolverDataYMD = (data?: string): string => {
  if (data && /^\d{4}-\d{2}-\d{2}$/.test(data)) return data;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
};

const formatarDataHoraCompacta = (dataYMD: string, horario: string, somarMinutos = 0): string => {
  const [ano, mes, dia] = dataYMD.split('-').map(Number);
  const [h, m] = (horario || '08:30').split(':').map(Number);
  const dt = new Date(ano, (mes || 1) - 1, dia || 1, h || 8, (m || 0) + somarMinutos, 0);
  return (
    `${dt.getFullYear()}` +
    `${String(dt.getMonth() + 1).padStart(2, '0')}` +
    `${String(dt.getDate()).padStart(2, '0')}T` +
    `${String(dt.getHours()).padStart(2, '0')}` +
    `${String(dt.getMinutes()).padStart(2, '0')}00`
  );
};

/**
 * Gera link do Google Agenda já preenchido com a coleta.
 */
export function construirUrlGoogleAgenda(dados: DadosAlarmeCelular): string {
  const dataYMD = resolverDataYMD(dados.data);
  const inicio = formatarDataHoraCompacta(dataYMD, dados.horario, 0);
  const fim = formatarDataHoraCompacta(dataYMD, dados.horario, 30);
  const titulo = `NFSystem • Coleta às ${dados.horario} - ${dados.paciente}`;
  const detalhes = `Coleta agendada no NFSystem para ${dados.paciente} às ${dados.horario}.${
    dados.endereco ? `\nEndereço: ${dados.endereco}` : ''
  }`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: titulo,
    dates: `${inicio}/${fim}`,
    details: detalhes,
    ...(dados.endereco ? { location: dados.endereco } : {}),
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const escaparTextoIcs = (valor: string): string =>
  String(valor || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');

/**
 * Gera arquivo .ics (RFC 5545) com VALARM nativo (compatível com iPhone, Android e Desktop).
 */
export function gerarConteudoIcsComAlarme(dados: DadosAlarmeCelular): string {
  const dataYMD = resolverDataYMD(dados.data);
  const antecedencia = typeof dados.antecedenciaMinutos === 'number' ? dados.antecedenciaMinutos : 0;
  const inicio = formatarDataHoraCompacta(dataYMD, dados.horario, 0);
  const fim = formatarDataHoraCompacta(dataYMD, dados.horario, 30);
  const nowUtc = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const uid = `nfsystem-alarme-${dataYMD}-${dados.horario.replace(':', '')}-${Date.now()}@nfsystem.local`;
  const titulo = escaparTextoIcs(`Coleta ${dados.horario} - ${dados.paciente}`);
  const descricao = escaparTextoIcs(
    `Coleta agendada no NFSystem para ${dados.paciente} às ${dados.horario}.${
      dados.endereco ? ` Endereço: ${dados.endereco}` : ''
    }`
  );
  const local = dados.endereco ? escaparTextoIcs(dados.endereco) : 'Laboratório Matriz';

  const triggerPrincipal = antecedencia > 0 ? `-PT${antecedencia}M` : 'PT0S';

  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NFSystem//Alarme Coleta//PT-BR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowUtc}`,
    `DTSTART:${inicio}`,
    `DTEND:${fim}`,
    `SUMMARY:${titulo}`,
    `DESCRIPTION:${descricao}`,
    `LOCATION:${local}`,
    'BEGIN:VALARM',
    `TRIGGER:${triggerPrincipal}`,
    'ACTION:DISPLAY',
    `DESCRIPTION:Alarme NFSystem: ${titulo}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:Faltam 10 minutos: ${titulo}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return linhas.join('\r\n');
}

/**
 * Dispara o download/abertura do arquivo .ics com alarme nativo no celular ou computador.
 */
export function baixarArquivoIcsAlarme(dados: DadosAlarmeCelular): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const conteudo = gerarConteudoIcsComAlarme(dados);
  const blob = new Blob([conteudo], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const nomeArquivo = `alarme-coleta-${(dados.horario || '0830').replace(':', 'h')}.ics`;
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
