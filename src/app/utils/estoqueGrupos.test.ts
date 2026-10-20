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

  it('calcula a quantidade física total e detalha a quantidade por apresentação no resumo do grupo', () => {
    const grupos = calcularResumoGrupos(
      {
        matrizSlug: 'matriz-teste',
        itens: [
          {
            id: 'item-10',
            codigo: 'QUIMI-01',
            produto: 'QUIMICLORO',
            classificacao: 'Bioquímica',
            grupoId: 'grupo-quimicloro',
            qtdPorApresentacao: 1,
            unidadesPorConteudo: 'UN',
            unidade: 'UN',
          } as any,
        ],
        grupos: [
          {
            id: 'grupo-quimicloro',
            nome: 'QUIMICLORO',
            classificacao: 'Bioquímica',
            estoqueMinimo: 1,
            unidade: 'UN',
          },
        ],
        classificacoes: [],
      },
      [
        {
          codigo: 'QUIMI-01',
          nome: 'QUIMICLORO',
          classificacao: 'Bioquímica',
          qtdDisponivel: 7,
          qtdPorApresentacao: 1,
          unidadesPorConteudo: 'UN',
        },
      ],
    );

    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({
      id: 'grupo-quimicloro',
      nome: 'QUIMICLORO',
      quantidadeTotal: 7,
      totalAtual: 7,
      qtdPorApresentacao: 1,
      qtdPorApresentacaoFormatada: '1 UN',
      unidade: 'UN',
      estoqueMinimo: 1,
      status: 'ok',
    });
  });

  it('quando a quantidade for 0 a quantidade por apresentação também é 0', () => {
    // Caso 1: Grupo sem produtos
    const gruposSemProduto = calcularResumoGrupos(
      {
        matrizSlug: 'matriz-teste',
        itens: [],
        grupos: [
          {
            id: 'grupo-zerado-1',
            nome: 'Agulhas Descartáveis',
            estoqueMinimo: 10,
            unidade: 'UN',
          },
        ],
        classificacoes: [],
      },
      [],
    );

    expect(gruposSemProduto[0]).toMatchObject({
      totalAtual: 0,
      quantidadeTotal: 0,
      qtdPorApresentacao: 0,
      qtdPorApresentacaoFormatada: '0 UN',
    });

    // Caso 2: Grupo com produto vinculado porém com saldo 0
    const gruposComSaldoZero = calcularResumoGrupos(
      {
        matrizSlug: 'matriz-teste',
        itens: [
          {
            id: 'item-cx',
            codigo: 'LUVA-01',
            produto: 'Luva Cirúrgica',
            grupoId: 'grupo-luvas',
            qtdPorApresentacao: 100,
            unidadesPorConteudo: 'UN',
            unidade: 'CX',
          } as any,
        ],
        grupos: [
          {
            id: 'grupo-luvas',
            nome: 'Luvas Cirúrgicas',
            estoqueMinimo: 5,
            unidade: 'CX',
          },
        ],
        classificacoes: [],
      },
      [
        {
          codigo: 'LUVA-01',
          nome: 'Luva Cirúrgica',
          qtdDisponivel: 0,
        },
      ],
    );

    expect(gruposComSaldoZero[0]).toMatchObject({
      totalAtual: 0,
      quantidadeTotal: 0,
      qtdPorApresentacao: 0,
      qtdPorApresentacaoFormatada: '0 UN/CX',
    });
  });
});



