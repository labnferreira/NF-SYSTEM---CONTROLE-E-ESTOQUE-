import { describe, it, expect, beforeEach } from 'vitest';
import {
  isMesAtualOuFuturo,
  isUnidadeInativaNoCadastro,
  setUnidadeDesativadaLocal,
  getUnidadesDesativadasLocal,
  UnidadeResumo,
} from './unidadesApi';

describe('unidadesApi - Regras de Unidades Inativas e Períodos', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('isMesAtualOuFuturo', () => {
    const dataRef = new Date(2026, 8, 14); // 14 de Setembro de 2026 (mês 9)

    it('retorna true para o mês atual (Setembro/2026)', () => {
      expect(isMesAtualOuFuturo(2026, 9, dataRef)).toBe(true);
    });

    it('retorna true para meses futuros no mesmo ano (Outubro/2026)', () => {
      expect(isMesAtualOuFuturo(2026, 10, dataRef)).toBe(true);
      expect(isMesAtualOuFuturo(2026, 12, dataRef)).toBe(true);
    });

    it('retorna true para anos futuros (2027 em diante)', () => {
      expect(isMesAtualOuFuturo(2027, 1, dataRef)).toBe(true);
      expect(isMesAtualOuFuturo(2028, 5, dataRef)).toBe(true);
    });

    it('retorna false para meses passados no mesmo ano (Agosto/2026 para trás)', () => {
      expect(isMesAtualOuFuturo(2026, 8, dataRef)).toBe(false);
      expect(isMesAtualOuFuturo(2026, 1, dataRef)).toBe(false);
    });

    it('retorna false para anos anteriores (2025 para trás)', () => {
      expect(isMesAtualOuFuturo(2025, 12, dataRef)).toBe(false);
      expect(isMesAtualOuFuturo(2024, 9, dataRef)).toBe(false);
    });
  });

  describe('isUnidadeInativaNoCadastro', () => {
    const unidadesCadastradas: UnidadeResumo[] = [
      {
        id: 'u-1',
        slug: 'catingueira',
        nome: 'Catingueira',
        cidade: 'Catingueira',
        ativo: false, // Desativada no cadastro
      },
      {
        id: 'u-2',
        slug: 'posto-sul',
        nome: 'Posto Sul',
        cidade: 'Patos',
        ativo: true, // Ativa no cadastro
      },
    ];

    it('nunca considera a Matriz como inativa', () => {
      expect(isUnidadeInativaNoCadastro('Matriz', unidadesCadastradas)).toBe(false);
      expect(isUnidadeInativaNoCadastro('matriz', unidadesCadastradas)).toBe(false);
    });

    it('identifica como inativa uma unidade com ativo: false na lista cadastrada', () => {
      expect(isUnidadeInativaNoCadastro('Catingueira', unidadesCadastradas)).toBe(true);
      expect(isUnidadeInativaNoCadastro('Unidade Catingueira', unidadesCadastradas)).toBe(true);
      expect(isUnidadeInativaNoCadastro('catingueira', unidadesCadastradas)).toBe(true);
    });

    it('identifica como ativa uma unidade com ativo: true e sem bloqueio local', () => {
      expect(isUnidadeInativaNoCadastro('Posto Sul', unidadesCadastradas)).toBe(false);
      expect(isUnidadeInativaNoCadastro('posto-sul', unidadesCadastradas)).toBe(false);
    });

    it('identifica como inativa se estiver registrada nas desativadas do localStorage', () => {
      setUnidadeDesativadaLocal('posto-sul', true);
      expect(isUnidadeInativaNoCadastro('Posto Sul', unidadesCadastradas)).toBe(true);

      // Ao reativar, volta a ser ativa
      setUnidadeDesativadaLocal('posto-sul', false);
      expect(isUnidadeInativaNoCadastro('Posto Sul', unidadesCadastradas)).toBe(false);
    });
  });
});
