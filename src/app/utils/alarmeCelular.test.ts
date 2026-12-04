import { describe, it, expect } from 'vitest';
import {
  calcularHorarioAlarme,
  construirIntentAlarmeAndroid,
  construirUrlAtalhoRelogioIos,
  construirUrlCriarAlarmeApp,
  construirUrlGoogleAgenda,
  gerarConteudoIcsComAlarme,
  lerDadosAlarmeDaQuery,
} from './alarmeCelular';

describe('alarmeCelular', () => {
  it('calcula corretamente o horário do alarme subtraindo a antecedência', () => {
    expect(calcularHorarioAlarme('08:30', 30)).toEqual({
      hora: 8,
      minuto: 0,
      horarioFormatado: '08:00',
    });

    expect(calcularHorarioAlarme('07:15', 30)).toEqual({
      hora: 6,
      minuto: 45,
      horarioFormatado: '06:45',
    });

    // Virada de meia-noite
    expect(calcularHorarioAlarme('00:15', 30)).toEqual({
      hora: 23,
      minuto: 45,
      horarioFormatado: '23:45',
    });
  });

  it('constrói e lê corretamente a URL interna /app/agenda?criarAlarme=1', () => {
    const url = construirUrlCriarAlarmeApp({
      data: '2026-12-04',
      horario: '09:30',
      paciente: 'Rafael Soares',
      endereco: 'Rua Peregrino Filho, 215 - Centro',
      categoria: 'coleta_domiciliar',
      antecedenciaMinutos: 30,
    });

    expect(url.startsWith('/app/agenda?')).toBe(true);
    const query = url.slice('/app/agenda'.length);
    const lido = lerDadosAlarmeDaQuery(query);

    expect(lido).toEqual({
      data: '2026-12-04',
      horario: '09:30',
      paciente: 'Rafael Soares',
      endereco: 'Rua Peregrino Filho, 215 - Centro',
      categoria: 'coleta_domiciliar',
      antecedenciaMinutos: 30,
    });
  });

  it('gera Android Intent URI válido para SET_ALARM e URL do Atalho iOS com o horário exato da coleta por padrão', () => {
    const intent = construirIntentAlarmeAndroid({
      horario: '08:30',
      paciente: 'Rafael Soares',
      endereco: 'Centro',
    });

    expect(intent).toContain('intent:#Intent;action=android.intent.action.SET_ALARM;');
    expect(intent).toContain('i.android.intent.extra.alarm.HOUR=8;');
    expect(intent).toContain('i.android.intent.extra.alarm.MINUTES=30;');
    expect(intent).toContain('S.android.intent.extra.alarm.MESSAGE=');
    expect(intent.endsWith(';end')).toBe(true);

    const iosUrl = construirUrlAtalhoRelogioIos({
      horario: '08:30',
      paciente: 'Rafael Soares',
    });
    expect(iosUrl).toBe('shortcuts://run-shortcut?name=Alarme+Coleta&input=text&text=08%3A30');
  });

  it('gera link do Google Agenda e arquivo .ics com VALARM de 30 min e 10 min', () => {
    const gcal = construirUrlGoogleAgenda({
      data: '2026-12-04',
      horario: '08:30',
      paciente: 'Rafael Soares',
      endereco: 'Centro - Patos',
    });
    expect(gcal).toContain('https://calendar.google.com/calendar/render?');
    expect(gcal).toContain('20261204T083000%2F20261204T090000');

    const ics = gerarConteudoIcsComAlarme({
      data: '2026-12-04',
      horario: '08:30',
      paciente: 'Rafael Soares',
      endereco: 'Centro - Patos',
      antecedenciaMinutos: 30,
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART:20261204T083000');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT30M');
    expect(ics).toContain('TRIGGER:-PT10M');
    expect(ics).toContain('END:VCALENDAR');
  });
});
