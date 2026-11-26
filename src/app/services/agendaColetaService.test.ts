import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isCargoAptoColetaDomiciliar,
  normalizarCargoExibicao,
  isUsuarioDaMatriz,
  carregarColetadoresMatriz,
  COLETADORES_PADRAO,
} from './agendaColetaService';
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
});
