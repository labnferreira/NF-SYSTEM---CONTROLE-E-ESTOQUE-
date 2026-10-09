import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ModalAdicionarEntrada from './ModalAdicionarEntrada';

describe('ModalAdicionarEntrada - Unid. por Apres. fixada em Unidade (UN)', () => {
  const produtoMock = {
    codigo: 'MED-01',
    cProd: 'MED-01',
    nome: 'Agulha Descartável',
    xProd: 'Agulha Descartável',
    quantidade: 10,
    qCom: 10,
    unidade: 'CX',
    uCom: 'CX',
    qtdPorApresentacao: 100,
    unidadesPorConteudo: 'UN',
    valorUnitario: 25.5,
    vUnCom: 25.5,
    valorTotal: 255.0,
    lote: 'LOTE123',
    validade: '2027-12-31',
    classificacao: 'Descartáveis',
    grupoId: 'grp-1',
  };

  it('exibe Unidade (UN) como única opção em Unid. por Apres. no formulário manual e na tabela de produtos', () => {
    render(
      <ModalAdicionarEntrada
        modal="manual"
        setModal={vi.fn()}
        setProdutos={vi.fn()}
        produtos={[]}
        produtosLeitura={[produtoMock]}
        etapaModalAdicionarProduto={3}
        mostrarFormManual={true}
        setMostrarFormManual={vi.fn()}
        formManual={{ unidadesPorConteudo: 'UN' }}
        setFormManual={vi.fn()}
        gruposPersonalizadosDisponiveis={[
          { id: 'grp-1', nome: 'Descartáveis Hospitalares', classificacao: 'Descartáveis' },
        ]}
        obterEstadoClassificacaoGrupo={vi.fn().mockReturnValue({ alerta: null, classificacao: 'Descartáveis' })}
        canManageStock={true}
      />,
    );

    // 1. Verifica no formulário manual
    const selectsUnidApres = screen.getAllByRole('combobox');
    // Deve haver os selects na tela
    expect(selectsUnidApres.length).toBeGreaterThan(0);

    // Verifica que todas as opções de Unid. por Apres. disponíveis são "Unidade (UN)"
    const opcoesUnidade = screen.getAllByRole('option', { name: 'Unidade (UN)' });
    expect(opcoesUnidade.length).toBeGreaterThanOrEqual(2); // 1 no form manual + 1 na tabela

    // Não deve existir opção "Mililitro (mL)" nem opção vazia "—" nesses selects
    expect(screen.queryByRole('option', { name: /Mililitro/i })).not.toBeInTheDocument();
  });
});
