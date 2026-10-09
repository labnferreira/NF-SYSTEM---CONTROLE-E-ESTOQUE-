import { describe, expect, it } from 'vitest';
import {
  estoqueCatalogoKey,
  estoqueConfiguracaoKey,
  normalizeEstoqueClassificacao,
  normalizeEstoqueConfigItem,
  normalizeEstoqueGrupo,
  normalizePalavrasChave,
  validateEstoqueClassificacoes,
  validateEstoqueConfigItems,
  validateEstoqueGrupos,
} from './estoque_config';

describe('estoque_config', () => {
  it('gera chaves isoladas por unidade', () => {
    expect(estoqueConfiguracaoKey('unidade-a')).not.toBe(estoqueConfiguracaoKey('unidade-b'));
  });

  it('gera chaves isoladas por matriz no catalogo central', () => {
    expect(estoqueCatalogoKey('matriz-a')).not.toBe(estoqueCatalogoKey('matriz-b'));
  });

  it('normaliza campos configuraveis do item', () => {
    const item = normalizeEstoqueConfigItem({
      produto: '  Tubo Fluoreto  ',
      qtd: '10',
      qtdPorApresentacao: '2,5',
      unidadesPorConteudo: 'ML',
    });

    expect(item.produto).toBe('Tubo Fluoreto');
    expect(item.qtd).toBe(10);
    expect(item.qtdPorApresentacao).toBe(2.5);
    expect(item.unidadesPorConteudo).toBe('ML');
    expect(item.id).toBeTruthy();
  });

  it('valida itens invalidos e evita ids duplicados', () => {
    expect(
      validateEstoqueConfigItems([
        { id: '1', produto: 'A', qtd: 1, qtdPorApresentacao: 1, unidadesPorConteudo: 'UN' },
      ]),
    ).toContain('produto');

    expect(
      validateEstoqueConfigItems([
        { id: '1', produto: 'Tubo Azul', qtd: 1, qtdPorApresentacao: 0, unidadesPorConteudo: 'UN' },
      ]),
    ).toContain('apresentação');

    expect(
      validateEstoqueConfigItems([
        { id: '1', produto: 'Tubo Azul', qtd: 1, qtdPorApresentacao: 1, unidadesPorConteudo: 'UN' },
        { id: '1', produto: 'Tubo Roxo', qtd: 2, qtdPorApresentacao: 1, unidadesPorConteudo: 'UN' },
      ]),
    ).toContain('duplicados');
  });

  it('aceita uma configuracao valida', () => {
    expect(
      validateEstoqueConfigItems([
        { produto: 'Tubo Azul', qtd: 10, qtdPorApresentacao: 1, unidadesPorConteudo: 'UN' },
        { produto: 'Seringa 20ml', qtd: 5, qtdPorApresentacao: 20, unidadesPorConteudo: 'ML' },
      ]),
    ).toBe('');
  });

  it('normaliza e valida grupos de catalogacao', () => {
    const grupo = normalizeEstoqueGrupo({
      nome: '  Seringas 5ml  ',
      descricao: 'Agrupa itens equivalentes',
      classificacao: 'Coleta',
      padraoReferencia: 'Seringa 5 ml',
      estoqueMinimo: '10',
    });

    expect(grupo.nome).toBe('Seringas 5ml');
    expect(grupo.classificacao).toBe('Coleta');
    expect(grupo.padraoReferencia).toBe('Seringa 5 ml');
    expect(grupo.estoqueMinimo).toBe(10);
    expect(grupo.palavrasChave).toEqual([]);

    expect(
      validateEstoqueGrupos([
        { id: 'g1', nome: 'Seringas 5ml', estoqueMinimo: 10 },
        { id: 'g2', nome: 'Agulhas 25x7', estoqueMinimo: 5 },
      ]),
    ).toBe('');
  });

  it('preserva e normaliza palavrasChave cadastradas no grupo', () => {
    const grupoArray = normalizeEstoqueGrupo({
      nome: 'Tubos de Coleta',
      palavrasChave: ['citrato', 'coagulação', 'EDTA', 'citrato'],
    });
    expect(grupoArray.palavrasChave).toEqual(['citrato', 'coagulação', 'EDTA']);

    const grupoString = normalizeEstoqueGrupo({
      nome: 'Tubos de Coleta',
      palavrasChave: 'luva nitrílica, luva cirúrgica; procedimento\nlátex',
    });
    expect(grupoString.palavrasChave).toEqual([
      'luva nitrílica',
      'luva cirúrgica',
      'procedimento',
      'látex',
    ]);

    expect(normalizePalavrasChave(null)).toEqual([]);
    expect(normalizePalavrasChave(undefined)).toEqual([]);

    const palavraLonga = 'palavra-chave-com-muitos-caracteres-que-ultrapassa-oitenta-caracteres-para-validar-que-nao-ha-limitador-de-tamanho-configurado-no-grupo';
    expect(palavraLonga.length).toBeGreaterThan(80);
    const grupoComPalavraLonga = normalizeEstoqueGrupo({
      nome: 'Grupo Longo',
      palavrasChave: [palavraLonga],
    });
    expect(grupoComPalavraLonga.palavrasChave).toEqual([palavraLonga]);
  });

  it('rejeita grupos duplicados', () => {
    expect(
      validateEstoqueGrupos([
        { id: 'g1', nome: 'Seringas 5ml', estoqueMinimo: 10 },
        { id: 'g1', nome: 'Seringas 5ml', estoqueMinimo: 5 },
      ]),
    ).toContain('duplicados');
  });

  it('permite cadastrar até 500 grupos', () => {
    const grupos250 = Array.from({ length: 250 }, (_, i) => ({
      id: `grupo-${i + 1}`,
      nome: `Grupo Teste ${i + 1}`,
      estoqueMinimo: 1,
    }));
    expect(validateEstoqueGrupos(grupos250)).toBe('');

    const grupos500 = Array.from({ length: 500 }, (_, i) => ({
      id: `grupo-${i + 1}`,
      nome: `Grupo Teste ${i + 1}`,
      estoqueMinimo: 1,
    }));
    expect(validateEstoqueGrupos(grupos500)).toBe('');
  });

  it('rejeita mais de 500 grupos com erro de limite', () => {
    const grupos501 = Array.from({ length: 501 }, (_, i) => ({
      id: `grupo-${i + 1}`,
      nome: `Grupo Teste ${i + 1}`,
      estoqueMinimo: 1,
    }));
    expect(validateEstoqueGrupos(grupos501)).toBe('Limite de 500 grupos excedido.');
  });

  it('normaliza e valida classificacoes', () => {
    expect(normalizeEstoqueClassificacao('  Coleta  ')).toBe('Coleta');
    expect(validateEstoqueClassificacoes(['Coleta', 'Laboratório'])).toBe('');
  });

  it('rejeita classificacoes duplicadas', () => {
    expect(validateEstoqueClassificacoes(['Coleta', 'coleta'])).toContain('duplicadas');
  });
});
