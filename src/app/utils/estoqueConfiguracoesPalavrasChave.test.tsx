import { describe, expect, it } from 'vitest';
import {
  formatarPalavrasChaveString,
  matchGrupoComPalavrasChave,
  normalizarPalavrasChave,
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
});
