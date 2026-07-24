import { describe, expect, it } from 'vitest';
import {
  obterEstadoClassificacaoGrupo,
  sincronizarClassificacaoComGrupo,
} from './estoqueGrupoClassificacao';
import type { EstoqueGrupo } from './estoqueConfiguracoesApi';

const gruposBase: EstoqueGrupo[] = [
  {
    id: 'grupo-1',
    nome: 'Açúcar',
    classificacao: 'Bioquímica',
    estoqueMinimo: 0,
  },
  {
    id: 'grupo-2',
    nome: 'Algodão',
    classificacao: 'Higiene',
    estoqueMinimo: 0,
  },
  {
    id: 'grupo-3',
    nome: 'Avulsos',
    classificacao: '',
    estoqueMinimo: 0,
  },
];

describe('obterEstadoClassificacaoGrupo', () => {
  it('retorna a classificação do primeiro grupo selecionado', () => {
    const estado = obterEstadoClassificacaoGrupo(gruposBase, 'grupo-1');

    expect(estado.classificacao).toBe('Bioquímica');
    expect(estado.alerta).toBeNull();
  });

  it('retorna alerta quando o grupo não possui classificação', () => {
    const estado = obterEstadoClassificacaoGrupo(gruposBase, 'grupo-3');

    expect(estado.classificacao).toBeUndefined();
    expect(estado.alerta).toContain('não possui classificação vinculada');
  });
});

describe('sincronizarClassificacaoComGrupo', () => {
  it('troca a classificação ao alterar o grupo', () => {
    const inicial = {
      grupoId: 'grupo-1',
      classificacao: 'Bioquímica',
    };

    const { registro } = sincronizarClassificacaoComGrupo(
      { ...inicial, grupoId: 'grupo-2' },
      gruposBase,
      { limparQuandoSemGrupo: true },
    );

    expect(registro.grupoId).toBe('grupo-2');
    expect(registro.classificacao).toBe('Higiene');
  });

  it('limpa a classificação quando o grupo selecionado não possui vínculo', () => {
    const { registro, estado } = sincronizarClassificacaoComGrupo(
      {
        grupoId: 'grupo-3',
        classificacao: 'Classificação antiga',
      },
      gruposBase,
      { limparQuandoSemGrupo: true },
    );

    expect(registro.classificacao).toBeUndefined();
    expect(estado.alerta).toContain('não possui classificação vinculada');
  });

  it('limpa grupo e classificação quando o vínculo é removido manualmente', () => {
    const { registro, estado } = sincronizarClassificacaoComGrupo(
      {
        grupoId: '',
        classificacao: 'Bioquímica',
      },
      gruposBase,
      { limparQuandoSemGrupo: true },
    );

    expect(registro.grupoId).toBeUndefined();
    expect(registro.classificacao).toBeUndefined();
    expect(estado.alerta).toBeNull();
  });
});
