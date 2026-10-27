import { describe, it, expect } from 'vitest';
import {
  UNIDADES_OFICIAIS,
  normalizarNomeUnidade,
  deduplicarUnidades,
} from './unidadesOficiais';

describe('unidadesOficiais', () => {
  it('contém exatamente as 20 unidades oficiais da matriz', () => {
    expect(UNIDADES_OFICIAIS).toHaveLength(20);
    expect(UNIDADES_OFICIAIS).toEqual([
      'Brejinho',
      'Cacimba de Areia',
      'Catingueira',
      'Conceição',
      'Condado',
      'DETRAN',
      'Jatobá',
      'Matriz',
      'PM Areia de Baraúna',
      'PM Brejinho',
      'PM Salgadinho',
      'Rodoshoping',
      'S. José de Espinharas',
      'S. José do Sabugi',
      'Santa Terezinha',
      'São José do Egito',
      'Serra Negra',
      'Teixeira',
      'Tuparetama',
      'Vista Serrana',
    ]);
  });

  it('normaliza variações e erros de digitação para a unidade oficial única', () => {
    // Cacimba de Areia
    expect(normalizarNomeUnidade('Cacimba de Areia')).toBe('Cacimba de Areia');
    expect(normalizarNomeUnidade('CACImba de Areia')).toBe('Cacimba de Areia');
    expect(normalizarNomeUnidade('CACIMBA DE AREIA')).toBe('Cacimba de Areia');
    expect(normalizarNomeUnidade('UNIDADE CACIMBA DE AREIA')).toBe('Cacimba de Areia');

    // Jatobá
    expect(normalizarNomeUnidade('Jatobá')).toBe('Jatobá');
    expect(normalizarNomeUnidade('Jatobáá')).toBe('Jatobá');
    expect(normalizarNomeUnidade('Jatobááá')).toBe('Jatobá');
    expect(normalizarNomeUnidade('Jatobáááá')).toBe('Jatobá');
    expect(normalizarNomeUnidade('Jatob')).toBe('Jatobá');
    expect(normalizarNomeUnidade('Jatoba')).toBe('Jatobá');

    // Santa Terezinha
    expect(normalizarNomeUnidade('sta Terezinha')).toBe('Santa Terezinha');
    expect(normalizarNomeUnidade('Sta Terezinha')).toBe('Santa Terezinha');
    expect(normalizarNomeUnidade('Santa Teresinha')).toBe('Santa Terezinha');

    // Vista Serrana
    expect(normalizarNomeUnidade('Vista serrana')).toBe('Vista Serrana');
    expect(normalizarNomeUnidade('Vista Serrana')).toBe('Vista Serrana');
    expect(normalizarNomeUnidade('VISTA SERRANA')).toBe('Vista Serrana');

    // Matriz
    expect(normalizarNomeUnidade('Matriz')).toBe('Matriz');
    expect(normalizarNomeUnidade('MATRIZ')).toBe('Matriz');
    expect(normalizarNomeUnidade('Casa')).toBe('Matriz');
    expect(normalizarNomeUnidade('UNIDADE MATRIZ')).toBe('Matriz');
    expect(normalizarNomeUnidade('UNIDADE PATOS')).toBe('Matriz');
    expect(normalizarNomeUnidade('Sta Gertrudes')).toBe('Matriz');

    // Outras variações
    expect(normalizarNomeUnidade('Detran')).toBe('DETRAN');
    expect(normalizarNomeUnidade('DETRAN')).toBe('DETRAN');
    expect(normalizarNomeUnidade('Rodoshopping')).toBe('Rodoshoping');
    expect(normalizarNomeUnidade('SJ Sabugi')).toBe('S. José do Sabugi');
    expect(normalizarNomeUnidade('SJ Espinharas')).toBe('S. José de Espinharas');
    expect(normalizarNomeUnidade('SJ Egito')).toBe('São José do Egito');
    expect(normalizarNomeUnidade('Salgadinho')).toBe('PM Salgadinho');
    expect(normalizarNomeUnidade('Desterro')).toBe('Teixeira');
  });

  it('deduplica listas mantendo estritamente apenas 1 ocorrência por unidade oficial', () => {
    const listaComDuplicatas = [
      'Cacimba de Areia',
      'CACImba de Areia',
      'CACIMBA DE AREIA',
      'Jatobá',
      'Jatobáá',
      'Jatobááá',
      'Jatobáááá',
      'Jatob',
      'Matriz',
      'MATRIZ',
      'sta Terezinha',
      'Sta Terezinha',
      'Vista serrana',
      'Vista Serrana',
    ];

    const deduplicadas = deduplicarUnidades(listaComDuplicatas);

    // Deve conter exatamente as 5 unidades únicas correspondentes
    expect(deduplicadas).toEqual([
      'Cacimba de Areia',
      'Jatobá',
      'Matriz',
      'Santa Terezinha',
      'Vista Serrana',
    ]);
  });

  it('preserva unidades novas cadastradas em configuração sem transformá-las em Matriz', () => {
    // Unidades novas que não existiam no rol legado de 20
    expect(normalizarNomeUnidade('Unidade Sousa')).toBe('Unidade Sousa');
    expect(normalizarNomeUnidade('Posto Guarabira')).toBe('Posto Guarabira');
    expect(normalizarNomeUnidade('Filial Campina Grande')).toBe('Filial Campina Grande');

    const listaComNovas = [
      'Jatobááá',
      'Unidade Sousa',
      'Filial Campina Grande',
      'MATRIZ',
      'Posto Guarabira',
      'Unidade Sousa', // duplicata
    ];

    const resultado = deduplicarUnidades(listaComNovas);
    expect(resultado).toEqual([
      'Filial Campina Grande',
      'Jatobá',
      'Matriz',
      'Posto Guarabira',
      'Unidade Sousa',
    ]);
  });

  it('detecta unidades por varredura no nome da despesa ignorando acentos e maiúsculas/minúsculas', async () => {
    const { detectarUnidadeDeTexto } = await import('./unidadesOficiais');

    // Matriz
    expect(detectarUnidadeDeTexto('Internet BrisaNet Matriz')).toBe('Matriz');
    expect(detectarUnidadeDeTexto('internet brisanet matriz')).toBe('Matriz');
    expect(detectarUnidadeDeTexto('MATRIZ - CONTA DE TELEFONE')).toBe('Matriz');
    expect(detectarUnidadeDeTexto('TIM Matriz Ago 26')).toBe('Matriz');

    // Jatobá (com e sem acento)
    expect(detectarUnidadeDeTexto('Aluguel Jatobá')).toBe('Jatobá');
    expect(detectarUnidadeDeTexto('aluguel jatoba')).toBe('Jatobá');
    expect(detectarUnidadeDeTexto('JATOBA - AGUA')).toBe('Jatobá');

    // Conceição (com e sem acento e c cedilha)
    expect(detectarUnidadeDeTexto('Energia Conceição')).toBe('Conceição');
    expect(detectarUnidadeDeTexto('energia conceicao')).toBe('Conceição');

    // São José do Egito / Sabugi / Espinharas
    expect(detectarUnidadeDeTexto('Internet Sao Jose do Egito')).toBe('São José do Egito');
    expect(detectarUnidadeDeTexto('Despesa S. José do Sabugi')).toBe('S. José do Sabugi');
    expect(detectarUnidadeDeTexto('despesa sabugi')).toBe('S. José do Sabugi');
    expect(detectarUnidadeDeTexto('Agua Espinharas')).toBe('S. José de Espinharas');

    // PM Brejinho vs Brejinho (mais específico primeiro)
    expect(detectarUnidadeDeTexto('Serviços PM Brejinho')).toBe('PM Brejinho');
    expect(detectarUnidadeDeTexto('Serviços Brejinho')).toBe('Brejinho');

    // PM Areia de Baraúna
    expect(detectarUnidadeDeTexto('Agua Areia de Barauna')).toBe('PM Areia de Baraúna');
    expect(detectarUnidadeDeTexto('Agua Barauna')).toBe('PM Areia de Baraúna');

    // Unidades dinâmicas cadastradas em Configuração
    const unidadesCadastradas = ['Guarabira', 'Filial Pombal', 'Matriz', 'Jatobá'];
    expect(detectarUnidadeDeTexto('Energia Eletrica Guarabira', unidadesCadastradas)).toBe('Guarabira');
    expect(detectarUnidadeDeTexto('energia eletrica guarabira', unidadesCadastradas)).toBe('Guarabira');
    expect(detectarUnidadeDeTexto('Conta Pombal', unidadesCadastradas)).toBe('Filial Pombal');

    // Quando não tem unidade
    expect(detectarUnidadeDeTexto('CDH Reagentes')).toBeNull();
    expect(detectarUnidadeDeTexto('Compra de Material de Escritorio')).toBeNull();
  });
});
