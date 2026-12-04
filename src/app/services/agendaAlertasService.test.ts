import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AgendamentoColetaDomiciliar } from '../types/agendaColeta';
import { setSession } from '../utils/session';
import {
  ALARMES_TOCADOS_STORAGE_KEY,
  dispararNotificacaoNativa,
  isUsuarioColetadorSelecionado,
  verificarDispararAlarmes30Min,
  iniciarMonitoramentoAlarmes,
  limparAlarmesTocados,
  limparAlarmesTocadosMemoria,
  resolverDestinatarioColetador,
  tocarSomAlarme,
} from './agendaAlertasService';

const criarAgendamento = (
  overrides: Partial<AgendamentoColetaDomiciliar> = {}
): AgendamentoColetaDomiciliar => ({
  id: 'ag_01',
  protocolo: 'CD-20261204-001',
  data: '2026-12-04',
  horario: '09:30',
  horarioFim: '10:00',
  tipoColeta: 'domiciliar',
  paciente: {
    nome: 'Rafael Soares',
    celular: '(83) 99999-0001',
  },
  endereco: {
    logradouro: 'Rua Peregrino Filho',
    numero: '215',
    bairro: 'Centro',
    cidade: 'Patos',
    pontoReferencia: 'nferreira',
  },
  exames: [{ nome: 'Hemograma Completo' }],
  jejumObrigatorio: false,
  valorTaxaDeslocamento: 15,
  valorTotalExames: 30,
  valorTotal: 45,
  coletadorResponsavel: {
    id: 'angelica@lab.com',
    nome: 'Angelica',
    email: 'angelica@lab.com',
    celular: '(83) 98888-0001',
    cargo: 'Técnico de Lab / Aux. Laboratório',
  },
  status: 'agendado',
  criadoPor: 'Recepção Matriz',
  criadoEm: '2026-12-04T08:00:00Z',
  atualizadoEm: '2026-12-04T08:00:00Z',
  ...overrides,
});

describe('agendaAlertasService - restrição do alarme ao coletador selecionado', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 4, 9, 0, 0)); // 09:00 (30 min antes de 09:30)
    limparAlarmesTocados();
    setSession(null);
  });

  afterEach(() => {
    setSession(null);
    limparAlarmesTocados();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('isUsuarioColetadorSelecionado', () => {
    it('retorna true quando o e-mail da sessão coincide com o do coletador selecionado', () => {
      const ag = criarAgendamento();
      expect(
        isUsuarioColetadorSelecionado(ag, {
          email: 'ANGELICA@LAB.COM',
          nome: 'Angelica',
        })
      ).toBe(true);
    });

    it('retorna false quando os e-mails são diferentes mesmo se os nomes forem iguais', () => {
      const ag = criarAgendamento();
      expect(
        isUsuarioColetadorSelecionado(ag, {
          email: 'outra.angelica@lab.com',
          nome: 'Angelica',
        })
      ).toBe(false);
    });

    it('retorna true em agendamentos legados sem e-mail quando o nome normalizado coincide', () => {
      const ag = criarAgendamento({
        coletadorResponsavel: {
          id: 'col_angelica',
          nome: 'Angélica',
          celular: '(83) 98888-0001',
        },
      });
      expect(
        isUsuarioColetadorSelecionado(ag, {
          email: 'angelica@lab.com',
          nome: 'Angelica',
        })
      ).toBe(true);
    });

    it('retorna false quando não há usuário autenticado', () => {
      const ag = criarAgendamento();
      expect(isUsuarioColetadorSelecionado(ag, null)).toBe(false);
    });
  });

  describe('verificarDispararAlarmes30Min', () => {
    it('dispara o alarme apenas quando o usuário logado é o coletador selecionado', () => {
      const ag = criarAgendamento();
      const onAlarme = vi.fn();

      // Outro usuário (admin) não deve receber
      setSession({
        role: 'admin',
        nome: 'Admin Matriz',
        email: 'admin@lab.com',
      });
      verificarDispararAlarmes30Min([ag], onAlarme);
      expect(onAlarme).not.toHaveBeenCalled();

      // Outro coletador (Wellyson) não deve receber
      setSession({
        role: 'tecnico',
        nome: 'Wellyson',
        email: 'wellyson@lab.com',
      });
      verificarDispararAlarmes30Min([ag], onAlarme);
      expect(onAlarme).not.toHaveBeenCalled();

      // Coletador selecionado (Angelica) deve receber normalmente mesmo após outros usuários terem aberto a agenda
      setSession({
        role: 'tecnico',
        nome: 'Angelica',
        email: 'angelica@lab.com',
      });
      verificarDispararAlarmes30Min([ag], onAlarme);
      expect(onAlarme).toHaveBeenCalledTimes(1);
      expect(onAlarme).toHaveBeenCalledWith(ag);
    });

    it('não dispara o alarme quando não existe sessão ativa', () => {
      const ag = criarAgendamento();
      const onAlarme = vi.fn();

      setSession(null);
      verificarDispararAlarmes30Min([ag], onAlarme);
      expect(onAlarme).not.toHaveBeenCalled();
    });

    it('dispara apenas para o agendamento atribuído ao coletador logado quando há vários no mesmo horário', () => {
      const agAngelica = criarAgendamento({ id: 'ag_angelica' });
      const agWellyson = criarAgendamento({
        id: 'ag_wellyson',
        paciente: { nome: 'Maria Costa', celular: '(83) 99999-0002' },
        coletadorResponsavel: {
          id: 'wellyson@lab.com',
          nome: 'Wellyson',
          email: 'wellyson@lab.com',
          celular: '(83) 98888-0002',
        },
      });
      const onAlarme = vi.fn();

      setSession({
        role: 'tecnico',
        nome: 'Wellyson',
        email: 'wellyson@lab.com',
      });

      verificarDispararAlarmes30Min([agAngelica, agWellyson], onAlarme);

      expect(onAlarme).toHaveBeenCalledTimes(1);
      expect(onAlarme).toHaveBeenCalledWith(agWellyson);
    });
  });

  describe('iniciarMonitoramentoAlarmes', () => {
    it('monitora e dispara alarme exclusivamente para o coletador selecionado', () => {
      const ag = criarAgendamento();
      const onAlarme = vi.fn();

      const pararOutro = iniciarMonitoramentoAlarmes(
        () => [ag],
        onAlarme,
        () => ({ email: 'recepcao@lab.com', nome: 'Recepção' })
      );
      expect(onAlarme).not.toHaveBeenCalled();
      pararOutro();

      const pararSelecionado = iniciarMonitoramentoAlarmes(
        () => [ag],
        onAlarme,
        () => ({ email: 'angelica@lab.com', nome: 'Angelica' })
      );
      expect(onAlarme).toHaveBeenCalledTimes(1);
      expect(onAlarme).toHaveBeenCalledWith(ag);
      pararSelecionado();
    });
  });

  describe('persistência no localStorage (proteção contra F5 e limpeza de dias anteriores)', () => {
    it('não dispara alarme duplicado após simular recarregamento (F5) dentro da janela de 25-32 min', () => {
      const ag = criarAgendamento();
      const onAlarme = vi.fn();

      setSession({
        role: 'tecnico',
        nome: 'Angelica',
        email: 'angelica@lab.com',
      });

      verificarDispararAlarmes30Min([ag], onAlarme);
      expect(onAlarme).toHaveBeenCalledTimes(1);

      // Simula F5 limpando apenas a memória (localStorage permanece)
      limparAlarmesTocadosMemoria();

      verificarDispararAlarmes30Min([ag], onAlarme);
      expect(onAlarme).toHaveBeenCalledTimes(1);
    });

    it('remove automaticamente chaves de dias anteriores do localStorage', () => {
      localStorage.setItem(
        ALARMES_TOCADOS_STORAGE_KEY,
        JSON.stringify({
          '2026-12-03': ['ag_antigo_2026-12-03_570_angelica@lab.com'],
        })
      );

      const ag = criarAgendamento();
      const onAlarme = vi.fn();
      setSession({
        role: 'tecnico',
        nome: 'Angelica',
        email: 'angelica@lab.com',
      });

      verificarDispararAlarmes30Min([ag], onAlarme);

      const salvo = JSON.parse(localStorage.getItem(ALARMES_TOCADOS_STORAGE_KEY) || '{}');
      expect(salvo['2026-12-03']).toBeUndefined();
      expect(Array.isArray(salvo['2026-12-04'])).toBe(true);
      expect(salvo['2026-12-04'].length).toBe(1);
    });
  });

  describe('notificação nativa (Android PWA Service Worker + fallback) e áudio seguro', () => {
    it('usa navigator.serviceWorker.ready -> reg.showNotification quando disponível', async () => {
      const showNotification = vi.fn().mockResolvedValue(undefined);
      const NotificationMock = vi.fn() as any;
      NotificationMock.permission = 'granted';
      (globalThis as any).Notification = NotificationMock;

      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          ready: Promise.resolve({ showNotification }),
        },
      });

      await dispararNotificacaoNativa('🚨 Coleta em 30 min', { body: 'Teste PWA' });

      expect(showNotification).toHaveBeenCalledTimes(1);
      expect(showNotification).toHaveBeenCalledWith(
        '🚨 Coleta em 30 min',
        expect.objectContaining({ body: 'Teste PWA' })
      );
      expect(NotificationMock).not.toHaveBeenCalled();
    });

    it('usa new Notification como fallback quando Service Worker não está disponível', async () => {
      const NotificationMock = vi.fn() as any;
      NotificationMock.permission = 'granted';
      (globalThis as any).Notification = NotificationMock;

      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: undefined,
      });

      await dispararNotificacaoNativa('🚨 Coleta Fallback', { body: 'Sem SW' });

      expect(NotificationMock).toHaveBeenCalledTimes(1);
      expect(NotificationMock).toHaveBeenCalledWith(
        '🚨 Coleta Fallback',
        expect.objectContaining({ body: 'Sem SW' })
      );
    });

    it('trata NotAllowedError no áudio sem interromper a abertura do modal', () => {
      const originalAudioContext = window.AudioContext;
      const notAllowedErr = new Error('Autoplay bloqueado');
      notAllowedErr.name = 'NotAllowedError';

      (window as any).AudioContext = vi.fn().mockImplementation(() => {
        throw notAllowedErr;
      });

      expect(() => tocarSomAlarme(2)).not.toThrow();

      const ag = criarAgendamento();
      const onAlarme = vi.fn();
      setSession({
        role: 'tecnico',
        nome: 'Angelica',
        email: 'angelica@lab.com',
      });

      verificarDispararAlarmes30Min([ag], onAlarme);
      expect(onAlarme).toHaveBeenCalledTimes(1);

      window.AudioContext = originalAudioContext;
    });
  });

  describe('resolverDestinatarioColetador (padronização UUID -> e-mail)', () => {
    it('prioriza user_id UUID quando presente e usa e-mail como fallback', () => {
      const uuid = '123e4567-e89b-12d3-a456-426614174000';
      expect(
        resolverDestinatarioColetador({
          id: 'angelica@lab.com',
          user_id: uuid.toUpperCase(),
          email: 'angelica@lab.com',
          nome: 'Angelica',
        })
      ).toBe(uuid);

      expect(
        resolverDestinatarioColetador({
          id: 'col_angelica',
          email: 'Angelica@Lab.com',
          nome: 'Angelica',
        })
      ).toBe('angelica@lab.com');
    });
  });
});
