import { describe, it, expect } from 'vitest';
import { classificarItemLocalmente } from './classificadorLocal';
import type { EstoqueGrupo } from './estoqueConfiguracoesApi';

describe('classificadorLocal — Casos de Grupos Compostos e Palavras que Vêm Depois', () => {
  const grupos: EstoqueGrupo[] = [
    {
      id: 'g-tgo',
      nome: 'TGO - GOT (ASAT) IFFC',
      descricao: 'Reagente de Bioquímica para Transaminase Oxalacética',
      classificacao: 'Bioquímica',
      palavrasChave: ['GOT', 'ASAT', 'TGO', 'AST', 'IFCC'],
    },
    {
      id: 'g-tgp',
      nome: 'TGP - GPT (ALAT) IFCC',
      descricao: 'Reagente de Bioquímica para Transaminase Pirúvica',
      classificacao: 'Bioquímica',
      palavrasChave: ['GPT', 'ALAT', 'TGP', 'ALT'],
    },
    {
      id: 'g-fosfatase',
      nome: 'Fosfatase Alcalina Liquicolor',
      classificacao: 'Bioquímica',
      palavrasChave: ['FOSFATASE', 'ALCALINA', 'LIQUICOLOR'],
    },
    {
      id: 'g-avl',
      nome: 'FLUID PACK AVL 9180',
      descricao: 'Solução para analisador de eletrólitos AVL',
      classificacao: 'Bioquímica',
      palavrasChave: ['AVL9180', 'AVL 9180', 'FLUID PACK'],
    },
  ];

  it('vincula com alta confiança quando a nota fiscal começa com a segunda parte do grupo (ex: GOT (ASAT)...)', () => {
    const item = {
      idx: 0,
      cProd: '12301I',
      xProd: 'GOT (ASAT) IFCC mod. C/ 100 ML - IN VITRO',
    };

    const res = classificarItemLocalmente(item, grupos);

    expect(res.grupoId).toBe('g-tgo');
    expect(res.confianca).toBeGreaterThanOrEqual(0.88);
    expect(res.faixa).toBe('auto');
    expect(res.nomeGrupo).toBe('TGO - GOT (ASAT) IFFC');
  });

  it('vincula com alta confiança o GPT (ALAT) mesmo que no grupo venha "TGP - GPT (ALAT) IFCC"', () => {
    const item = {
      idx: 1,
      cProd: '12402I',
      xProd: 'GPT (ALAT) IFCC mod. C/ 100 ML - IN VITRO',
    };

    const res = classificarItemLocalmente(item, grupos);

    expect(res.grupoId).toBe('g-tgp');
    expect(res.confianca).toBeGreaterThanOrEqual(0.88);
    expect(res.faixa).toBe('auto');
  });

  it('vincula FLUID PACK AVL9180 por correspondência de palavras-chave do grupo', () => {
    const item = {
      idx: 2,
      cProd: 'BP5186D',
      xProd: 'FLUID PACK AVL9180',
    };

    const res = classificarItemLocalmente(item, grupos);

    expect(res.grupoId).toBe('g-avl');
    expect(res.confianca).toBeGreaterThanOrEqual(0.88);
    expect(res.faixa).toBe('auto');
  });

  it('vincula Fosfatase Alcalina Liquicolor por bigrama ou nome exato', () => {
    const item = {
      idx: 3,
      cProd: '61100',
      xProd: 'FOSFATASE ALCALINA LIQUICOLOR - 100 ML',
    };

    const res = classificarItemLocalmente(item, grupos);

    expect(res.grupoId).toBe('g-fosfatase');
    expect(res.confianca).toBeGreaterThanOrEqual(0.90);
    expect(res.faixa).toBe('auto');
  });
});
