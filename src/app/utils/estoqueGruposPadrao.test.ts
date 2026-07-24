import { describe, expect, it } from 'vitest';
import { mergeGruposPadrao } from './estoqueGruposPadrao';

describe('mergeGruposPadrao', () => {
  it('inclui grupos padrão ausentes com ids estáveis', () => {
    const grupos = mergeGruposPadrao([]);
    const tuboEdta = grupos.find((grupo) => grupo.nome === 'Tubo EDTA');

    expect(grupos.length).toBeGreaterThan(0);
    expect(tuboEdta).toMatchObject({
      nome: 'Tubo EDTA',
      padraoReferencia: 'Tubo EDTA',
      id: 'grupo-padrao-tubo-edta',
    });
  });

  it('preserva o grupo salvo quando ele já existe na configuração', () => {
    const grupos = mergeGruposPadrao([
      {
        id: 'grupo-real',
        nome: 'Tubo EDTA',
        padraoReferencia: 'Tubo EDTA',
        descricao: 'Configurado pela matriz',
        classificacao: 'Tubos',
        estoqueMinimo: 12,
      },
    ]);

    const tuboEdta = grupos.find((grupo) => grupo.nome === 'Tubo EDTA');
    expect(tuboEdta).toMatchObject({
      id: 'grupo-real',
      descricao: 'Configurado pela matriz',
      classificacao: 'Tubos',
      estoqueMinimo: 12,
    });
  });
});
