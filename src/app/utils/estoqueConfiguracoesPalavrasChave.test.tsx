import { describe, expect, it } from 'vitest';
import {
  formatarPalavrasChaveString,
  matchGrupoComPalavrasChave,
  normalizarPalavrasChave,
  quebrarFraseEmPalavrasChave,
  EstoqueGrupo,
} from './estoqueConfiguracoesApi';

describe('Palavras-chave de Grupos - Utilidades e Busca', () => {
  it('normaliza strings separadas por vírgula ou arrays em array de tags limpas', () => {
    expect(normalizarPalavrasChave('luva, cirurgica, descartavel, luva')).toEqual([
      'luva',
      'cirurgica',
      'descartavel',
    ]);

    expect(normalizarPalavrasChave([' álcool 70% ', 'higienização', 'Álcool 70%'])).toEqual([
      'álcool 70%',
      'higienização',
    ]);

    expect(normalizarPalavrasChave(undefined)).toEqual([]);
    expect(normalizarPalavrasChave('')).toEqual([]);
  });

  it('formata palavras-chave em string amigável para exibição', () => {
    expect(formatarPalavrasChaveString(['luva', 'cirúrgica'])).toBe('luva, cirúrgica');
    expect(formatarPalavrasChaveString('tubo, ensaio')).toBe('tubo, ensaio');
    expect(formatarPalavrasChaveString([])).toBe('');
    expect(formatarPalavrasChaveString(undefined)).toBe('');
  });

  it('localiza o grupo pelo nome ou por qualquer de suas palavras-chave ignorando maiúsculas e acentos', () => {
    const grupo: EstoqueGrupo = {
      id: 'grp-1',
      nome: 'EPI Descartável',
      classificacao: 'Descartáveis',
      estoqueMinimo: 0,
      palavrasChave: ['luva nitrílica', 'máscara pff2', 'antisséptico'],
    };

    // Busca pelo nome do grupo
    expect(matchGrupoComPalavrasChave(grupo, 'epi')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, 'descartavel')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, 'EPI DESCARTÁVEL')).toBe(true);

    // Busca pelas palavras-chave (insensível a acentos e maiúsculas)
    expect(matchGrupoComPalavrasChave(grupo, 'nitrilica')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, 'LUVA')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, 'mascara')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, 'pff2')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, 'antisseptico')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, 'ANTISSÉPTICO')).toBe(true);

    // Termo inexistente
    expect(matchGrupoComPalavrasChave(grupo, 'seringa')).toBe(false);
  });

  it('retorna true se o termo estiver em branco', () => {
    const grupo: EstoqueGrupo = {
      id: 'grp-2',
      nome: 'Tubos Vacutainer',
      estoqueMinimo: 0,
      palavrasChave: ['coleta', 'sangue'],
    };
    expect(matchGrupoComPalavrasChave(grupo, '')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupo, '   ')).toBe(true);
  });

  it('permite palavras-chave com qualquer quantidade de caracteres sem truncar', () => {
    const palavraSuperLonga = 'palavra-chave-com-muitos-caracteres-sem-nenhum-limitador-de-tamanho-para-grupos-personalizados-do-estoque-central';
    expect(palavraSuperLonga.length).toBeGreaterThan(100);

    const normalizadas = normalizarPalavrasChave([palavraSuperLonga]);
    expect(normalizadas[0]).toBe(palavraSuperLonga);
    expect(normalizadas[0].length).toBe(palavraSuperLonga.length);

    const grupo: EstoqueGrupo = {
      id: 'grp-longo',
      nome: 'Grupo Teste',
      estoqueMinimo: 0,
      palavrasChave: [palavraSuperLonga],
    };

    expect(matchGrupoComPalavrasChave(grupo, 'nenhum-limitador')).toBe(true);
  });

  it('quebra frases completas em palavras-chave limpas ignorando stopwords', () => {
    const frase = 'frasco para coleta de urina e fezes descartável';
    const palavras = quebrarFraseEmPalavrasChave(frase);
    expect(palavras).toEqual(['frasco', 'coleta', 'urina', 'fezes', 'descartável']);

    const comPontuacao = 'agulha 25x7; estéril / descartável (procedimento)';
    const palavrasPont = quebrarFraseEmPalavrasChave(comPontuacao);
    expect(palavrasPont).toContain('agulha');
    expect(palavrasPont).toContain('25x7');
    expect(palavrasPont).toContain('estéril');
    expect(palavrasPont).toContain('descartável');
    expect(palavrasPont).toContain('procedimento');
  });

  it('permite buscar grupos cadastrados com frases completas por qualquer uma de suas palavras', () => {
    const grupoComFrase: EstoqueGrupo = {
      id: 'grp-frase',
      nome: 'Frascos Coletores',
      estoqueMinimo: 0,
      palavrasChave: ['frasco para coleta de urina e fezes estéril'],
    };

    // Palavras individuais da frase
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'urina')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'coleta')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'fezes')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'esteril')).toBe(true);

    // Combinações de termos não-contíguos
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'frasco urina')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'coleta fezes')).toBe(true);
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'urina esteril')).toBe(true);

    // Produto com nome da nota
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'FRASCO COLETOR URINA 80ML')).toBe(true);

    // Termo inexistente
    expect(matchGrupoComPalavrasChave(grupoComFrase, 'algodao')).toBe(false);
  });
});
