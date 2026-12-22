import { describe, it, expect } from 'vitest';
import { resolverItensSolicitacaoComGrupos } from './solicitacaoGrupoResolver';
import type { EstoqueGrupo } from './estoqueConfiguracoesApi';

describe('solicitacaoGrupoResolver', () => {
  it('ajusta item de solicitação quando o grupo antigo foi unificado via gruposUnificadosOrigem (ex: Folha de ofício -> Papel A4)', () => {
    const grupos: EstoqueGrupo[] = [
      {
        id: 'grp-papel-a4',
        nome: 'Papel A4',
        estoqueMinimo: 10,
        unidade: 'PCT',
        palavrasChave: ['papel a4', 'folha a4', 'folha de oficio'],
        gruposUnificadosOrigem: [
          { id: 'grp-folha-oficio', nome: 'Folha de ofício', unificadoEm: '2026-12-22T11:00:00.000Z' },
        ],
      },
    ];

    const itens = [
      {
        id: 'it-1',
        produto: 'Folha de ofício',
        codigo: 'grupo:grp-folha-oficio',
        unidade: 'UN',
        quantidade: 5,
      },
    ];

    const resolvidos = resolverItensSolicitacaoComGrupos(itens, grupos);

    expect(resolvidos[0].produto).toBe('Papel A4');
    expect(resolvidos[0].codigo).toBe('grupo:grp-papel-a4');
    expect(resolvidos[0].unidade).toBe('PCT');
    expect(resolvidos[0].grupoOriginalNome).toBe('Folha de ofício');
  });

  it('ajusta item via palavras-chave quando a unificação ocorreu antes do histórico explícito', () => {
    const grupos: EstoqueGrupo[] = [
      {
        id: 'grp-papel-a4',
        nome: 'Papel A4',
        estoqueMinimo: 10,
        unidade: 'PCT',
        palavrasChave: ['folha de oficio', 'papel sulfite'],
      },
    ];

    const itens = [
      {
        id: 'it-1',
        produto: 'Folha de Ofício',
        codigo: 'grupo:grp-antigo-inexistente',
        unidade: 'UN',
        quantidade: 3,
      },
    ];

    const resolvidos = resolverItensSolicitacaoComGrupos(itens, grupos);

    expect(resolvidos[0].produto).toBe('Papel A4');
    expect(resolvidos[0].codigo).toBe('grupo:grp-papel-a4');
    expect(resolvidos[0].grupoOriginalNome).toBe('Folha de Ofício');
  });

  it('ajusta item via produtosCentral quando o produto do nome antigo agora pertence a outro grupo ativo', () => {
    const grupos: EstoqueGrupo[] = [
      {
        id: 'grp-papel-a4',
        nome: 'Papel A4',
        estoqueMinimo: 10,
        unidade: 'PCT',
        palavrasChave: ['papel a4'],
      },
    ];

    const produtosCentral = [
      { nome: 'Folha de ofício A4 500fls', grupoId: 'grp-papel-a4' },
    ];

    const itens = [
      {
        id: 'it-1',
        produto: 'Folha de ofício',
        codigo: 'grupo:grp-excluido',
        unidade: 'UN',
        quantidade: 2,
      },
    ];

    const resolvidos = resolverItensSolicitacaoComGrupos(itens, grupos, produtosCentral);

    expect(resolvidos[0].produto).toBe('Papel A4');
    expect(resolvidos[0].codigo).toBe('grupo:grp-papel-a4');
    expect(resolvidos[0].grupoOriginalNome).toBe('Folha de ofício');
  });

  it('não altera item cujo grupo ainda existe normalmente', () => {
    const grupos: EstoqueGrupo[] = [
      {
        id: 'grp-luva',
        nome: 'Luva de Procedimento',
        estoqueMinimo: 20,
        unidade: 'CX',
        palavrasChave: ['luva'],
      },
    ];

    const itens = [
      {
        id: 'it-2',
        produto: 'Luva de Procedimento',
        codigo: 'grupo:grp-luva',
        unidade: 'CX',
        quantidade: 4,
      },
    ];

    const resolvidos = resolverItensSolicitacaoComGrupos(itens, grupos);

    expect(resolvidos[0].produto).toBe('Luva de Procedimento');
    expect(resolvidos[0].codigo).toBe('grupo:grp-luva');
    expect(resolvidos[0].grupoOriginalNome).toBeUndefined();
  });
});
