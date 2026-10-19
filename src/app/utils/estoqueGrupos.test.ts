import { describe, expect, it } from 'vitest';
import { calcularResumoGrupos } from './estoqueGrupos';

describe('calcularResumoGrupos', () => {
  it('mantém grupos visíveis mesmo sem itens configurados', () => {
    const grupos = calcularResumoGrupos(
      {
        matrizSlug: 'matriz-teste',
        itens: [],
        grupos: [
          {
            id: 'grupo-1',
            nome: 'Tubos',
            descricao: 'Materiais de coleta',
            estoqueMinimo: 10,
          },
        ],
        classificacoes: [],
      },
      [],
    );

    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({
      id: 'grupo-1',
      nome: 'Tubos',
      descricao: 'Materiais de coleta',
      estoqueMinimo: 10,
      totalAtual: 0,
      itensRelacionados: 0,
      status: 'zerado',
    });
  });

  it('soma a quantidade disponivel em itens ml dentro do grupo', () => {
    const grupos = calcularResumoGrupos(
      {
        matrizSlug: 'matriz-teste',
        itens: [
          {
            id: 'item-1',
            codigo: 'SORO-500',
            produto: 'Soro fisiológico',
            classificacao: 'Soluções',
            grupoId: 'grupo-ml',
            qtdPorApresentacao: 500,
            unidadesPorConteudo: 'ML',
          } as any,
        ],
        grupos: [
          {
            id: 'grupo-ml',
            nome: 'Soluções',
            descricao: 'Frascos e bolsas',
            estoqueMinimo: 900,
          },
        ],
        classificacoes: [],
      },
      [
        {
          codigo: 'SORO-500',
          nome: 'Soro fisiológico',
          classificacao: 'Soluções',
          qtdDisponivel: 3,
        },
      ],
    );

    expect(grupos[0]).toMatchObject({
      id: 'grupo-ml',
      totalAtual: 1500,
      unidade: 'ML',
      itensRelacionados: 1,
      status: 'ok',
    });
  });

  it('preserva a classificação oficial do grupo e não é contaminado por itens de outras classificações', () => {
    const grupos = calcularResumoGrupos(
      {
        matrizSlug: 'matriz-teste',
        itens: [
          {
            id: 'item-1',
            codigo: 'TUBO-1',
            produto: 'Tubo de Coleta',
            classificacao: 'Medicamentos Legado',
            grupoId: 'grupo-coleta',
          } as any,
        ],
        grupos: [
          {
            id: 'grupo-coleta',
            nome: 'Tubos e Coleta',
            classificacao: 'Coleta e Laboratório',
            estoqueMinimo: 50,
          },
        ],
        classificacoes: [],
      },
      [
        {
          codigo: 'TUBO-1',
          nome: 'Tubo de Coleta',
          classificacao: 'Limpeza e Desinfecção',
          grupoId: 'grupo-coleta',
          qtdDisponivel: 10,
        },
      ],
    );

    expect(grupos).toHaveLength(1);
    expect(grupos[0].classificacao).toBe('Coleta e Laboratório');
    expect(grupos[0].categoria).toBe('Coleta e Laboratório');
    expect(grupos[0].categorias).toEqual(['Coleta e Laboratório']);
    expect(grupos[0].categorias).not.toContain('Medicamentos Legado');
    expect(grupos[0].categorias).not.toContain('Limpeza e Desinfecção');
  });

  it('respeita a unidade de medida configurada no grupo como CX, PCT ou UN', () => {
    const grupos = calcularResumoGrupos(
      {
        matrizSlug: 'matriz-teste',
        itens: [],
        grupos: [
          {
            id: 'grupo-cx',
            nome: 'Luvas de Procedimento',
            classificacao: 'EPI e Segurança',
            estoqueMinimo: 20,
            unidade: 'CX',
          },
          {
            id: 'grupo-pct',
            nome: 'Gaze Estéril',
            classificacao: 'Curativos',
            estoqueMinimo: 50,
            unidade: 'PCT',
          },
        ],
        classificacoes: [],
      },
      [],
    );

    expect(grupos).toHaveLength(2);
    expect(grupos[0].unidade).toBe('CX');
    expect(grupos[0].estoqueMinimo).toBe(20);
    expect(grupos[1].unidade).toBe('PCT');
    expect(grupos[1].estoqueMinimo).toBe(50);
  });
});


