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
});
