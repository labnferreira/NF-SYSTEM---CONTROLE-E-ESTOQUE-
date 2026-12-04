import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isCargoAptoColetaDomiciliar,
  normalizarCargoExibicao,
  isUsuarioDaMatriz,
  carregarColetadoresMatriz,
  COLETADORES_PADRAO,
  encontrarConflitoHorarioColetador,
  gerarSlotsDoDia,
  validarConflitoAgendamento,
} from './agendaColetaService';
import type { AgendamentoColetaDomiciliar } from '../types/agendaColeta';
import * as equipeApi from '../utils/equipeApi';

describe('Serviço de Coletadores da Matriz (agendaColetaService)', () => {
  describe('isCargoAptoColetaDomiciliar', () => {
    it('deve aceitar variações de Técnico de Lab / Aux. Laboratório', () => {
      expect(isCargoAptoColetaDomiciliar('Técnico de Lab / Aux. Laboratório')).toBe(true);
      expect(isCargoAptoColetaDomiciliar('Técnico de Laboratório')).toBe(true);
      expect(isCargoAptoColetaDomiciliar('Aux. Laboratório')).toBe(true);
      expect(isCargoAptoColetaDomiciliar('Auxiliar de Laboratório')).toBe(true);
      expect(isCargoAptoColetaDomiciliar('Técnico de Análises Clínicas')).toBe(true);
    });

    it('deve aceitar variações de Analista de Nível Superior', () => {
      expect(isCargoAptoColetaDomiciliar('Analista de Nível Superior')).toBe(true);
      expect(isCargoAptoColetaDomiciliar('Analista Nível Superior')).toBe(true);
      expect(isCargoAptoColetaDomiciliar('Biomédico')).toBe(true);
      expect(isCargoAptoColetaDomiciliar('Bioquímico')).toBe(true);
    });

    it('deve rejeitar outros cargos como Técnico de Unidade, Recepcionista, Tesoureiro, Motorista', () => {
      expect(isCargoAptoColetaDomiciliar('Técnico de Unidade')).toBe(false);
      expect(isCargoAptoColetaDomiciliar('Técnico de Unidade/Aux. Laboratório')).toBe(false);
      expect(isCargoAptoColetaDomiciliar('Recepcionista')).toBe(false);
      expect(isCargoAptoColetaDomiciliar('Tesoureiro')).toBe(false);
      expect(isCargoAptoColetaDomiciliar('Motorista')).toBe(false);
      expect(isCargoAptoColetaDomiciliar('')).toBe(false);
      expect(isCargoAptoColetaDomiciliar(null)).toBe(false);
    });
  });

  describe('isUsuarioDaMatriz', () => {
    it('deve reconhecer usuários pertencentes à Matriz', () => {
      expect(isUsuarioDaMatriz('__matriz__')).toBe(true);
      expect(isUsuarioDaMatriz('matriz')).toBe(true);
      expect(isUsuarioDaMatriz('matriz-padrao')).toBe(true);
      expect(isUsuarioDaMatriz(undefined, 'admin')).toBe(true);
      expect(isUsuarioDaMatriz('', 'matriz')).toBe(true);
    });

    it('deve rejeitar unidades filiais terceirizadas', () => {
      expect(isUsuarioDaMatriz('unidade-filial-sul', 'operador')).toBe(false);
      expect(isUsuarioDaMatriz('unidade-cajazeiras', 'user')).toBe(false);
    });
  });

  describe('normalizarCargoExibicao', () => {
    it('deve padronizar os nomes para os dois grupos solicitados', () => {
      expect(normalizarCargoExibicao('Biomédico')).toBe('Analista de Nível Superior');
      expect(normalizarCargoExibicao('Analista de Nível Superior')).toBe('Analista de Nível Superior');
      expect(normalizarCargoExibicao('Técnico de Laboratório')).toBe('Técnico de Lab / Aux. Laboratório');
      expect(normalizarCargoExibicao('Aux. Laboratório')).toBe('Técnico de Lab / Aux. Laboratório');
    });
  });

  describe('carregarColetadoresMatriz', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('deve filtrar apenas usuários da Matriz com os 2 perfis solicitados', async () => {
      vi.spyOn(equipeApi, 'listarUsuariosEquipe').mockResolvedValueOnce([
        {
          nome: 'Juliana Silva',
          email: 'juliana@matriz.com',
          role: 'operador',
          unidadeSlug: '__matriz__',
          organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
        },
        {
          nome: 'Dr. Roberto Mendes',
          email: 'roberto@matriz.com',
          role: 'operador',
          unidadeSlug: '__matriz__',
          organizationalLevel: 'Analista de Nível Superior',
        },
        {
          nome: 'Fernanda Recepcao',
          email: 'fernanda@matriz.com',
          role: 'operador',
          unidadeSlug: '__matriz__',
          organizationalLevel: 'Recepcionista',
        },
        {
          nome: 'Carlos Filial',
          email: 'carlos@filial.com',
          role: 'operador',
          unidadeSlug: 'unidade-filial-01',
          organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
        },
      ]);

      const resultado = await carregarColetadoresMatriz();

      expect(resultado).toHaveLength(2);
      expect(resultado[0].nome).toBe('Dr. Roberto Mendes');
      expect(resultado[0].cargo).toBe('Analista de Nível Superior');
      expect(resultado[1].nome).toBe('Juliana Silva');
      expect(resultado[1].cargo).toBe('Técnico de Lab / Aux. Laboratório');
    });

    it('deve retornar array vazio se a API ou banco não retornar usuários válidos', async () => {
      vi.spyOn(equipeApi, 'listarUsuariosEquipe').mockRejectedValueOnce(new Error('Falha'));
      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockRejectedValue(new Error('Falha de rede'));

      const resultado = await carregarColetadoresMatriz();

      expect(resultado).toBeDefined();
      expect(resultado).toEqual([]);
      global.fetch = originalFetch;
    });
  });

  describe('Agendamentos simultâneos por coletadores diferentes', () => {
    const criarAgendamentoMock = (
      id: string,
      coletadorId: string,
      coletadorNome: string,
      status: AgendamentoColetaDomiciliar['status'] = 'agendado'
    ): AgendamentoColetaDomiciliar => ({
      id,
      protocolo: `CD-20991201-${id}`,
      data: '2099-12-01',
      horario: '07:30',
      horarioFim: '08:00',
      tipoColeta: 'domiciliar',
      categoria: 'coleta_domiciliar',
      paciente: { nome: `Paciente ${id}`, celular: '(83) 99999-0000' },
      endereco: { logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Patos' },
      exames: [],
      jejumObrigatorio: false,
      valorTaxaDeslocamento: 15,
      valorTotalExames: 0,
      valorTotal: 15,
      coletadorResponsavel: {
        id: coletadorId,
        nome: coletadorNome,
        celular: '(83) 98888-0000',
      },
      status,
      criadoPor: 'Recepção',
      criadoEm: '2099-11-30T10:00:00Z',
      atualizadoEm: '2099-11-30T10:00:00Z',
    });

    it('permite agendar no mesmo horário quando o coletador é diferente e bloqueia quando é o mesmo', () => {
      const lista = [criarAgendamentoMock('ag1', 'col_1', 'Ana Paula')];

      expect(
        encontrarConflitoHorarioColetador('2099-12-01', '07:30', { id: 'col_1', nome: 'Ana Paula' }, lista)
      ).not.toBeNull();

      expect(
        encontrarConflitoHorarioColetador('2099-12-01', '07:30', { id: 'col_2', nome: 'Wellyson' }, lista)
      ).toBeNull();

      // Ignora o próprio agendamento em modo edição
      expect(
        encontrarConflitoHorarioColetador(
          '2099-12-01',
          '07:30',
          { id: 'col_1', nome: 'Ana Paula' },
          lista,
          'ag1'
        )
      ).toBeNull();
    });

    it('mantém o horário disponível em gerarSlotsDoDia enquanto houver coletadores livres', () => {
      const lista = [criarAgendamentoMock('ag1', 'col_1', 'Ana Paula')];

      const slotsCom3Coletadores = gerarSlotsDoDia('2099-12-01', lista, undefined, '05:00', 3);
      const slot0730 = slotsCom3Coletadores.find((s) => s.horario === '07:30');
      expect(slot0730?.disponivel).toBe(true);
      expect(slot0730?.vagasRestantes).toBe(2);

      // Filtrado pelo coletador já ocupado -> indisponível
      const slotsFiltradoCol1 = gerarSlotsDoDia('2099-12-01', lista, 'col_1', '05:00', 3);
      const slot0730Col1 = slotsFiltradoCol1.find((s) => s.horario === '07:30');
      expect(slot0730Col1?.disponivel).toBe(false);
      expect(slot0730Col1?.vagasRestantes).toBe(0);

      // Todos os coletadores ocupados no mesmo horário -> indisponível
      const listaLotada = [
        criarAgendamentoMock('ag1', 'col_1', 'Ana Paula'),
        criarAgendamentoMock('ag2', 'col_2', 'Wellyson'),
      ];
      const slotsLotados = gerarSlotsDoDia('2099-12-01', listaLotada, undefined, '05:00', 2);
      const slot0730Lotado = slotsLotados.find((s) => s.horario === '07:30');
      expect(slot0730Lotado?.disponivel).toBe(false);
      expect(slot0730Lotado?.vagasRestantes).toBe(0);
    });

    it('bloqueia sobreposição no mesmo horário para Citologia e Eletrocardiograma mesmo com profissionais diferentes', () => {
      const citologiaExistente: AgendamentoColetaDomiciliar = {
        ...criarAgendamentoMock('cit1', 'col_1', 'Ana Paula'),
        categoria: 'citologia',
      };
      const ecgExistente: AgendamentoColetaDomiciliar = {
        ...criarAgendamentoMock('ecg1', 'col_1', 'Ana Paula'),
        horario: '08:00',
        horarioFim: '08:30',
        categoria: 'eletrocardiograma',
      };

      const conflitoCitologia = validarConflitoAgendamento(
        '2099-12-01',
        '07:30',
        'citologia',
        { id: 'col_2', nome: 'Wellyson' },
        [citologiaExistente]
      );
      expect(conflitoCitologia.conflito).toBe(true);
      expect(conflitoCitologia.tipo).toBe('modalidade_exclusiva');

      const conflitoEcg = validarConflitoAgendamento(
        '2099-12-01',
        '08:00',
        'eletrocardiograma',
        { id: 'col_2', nome: 'Wellyson' },
        [ecgExistente]
      );
      expect(conflitoEcg.conflito).toBe(true);
      expect(conflitoEcg.tipo).toBe('modalidade_exclusiva');

      const slotsCitologia = gerarSlotsDoDia(
        '2099-12-01',
        [citologiaExistente],
        undefined,
        '05:00',
        6,
        'citologia'
      );
      expect(slotsCitologia.find((s) => s.horario === '07:30')?.disponivel).toBe(false);

      const slotsEcg = gerarSlotsDoDia(
        '2099-12-01',
        [ecgExistente],
        undefined,
        '05:00',
        6,
        'eletrocardiograma'
      );
      expect(slotsEcg.find((s) => s.horario === '08:00')?.disponivel).toBe(false);
    });
  });
});
