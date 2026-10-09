import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ModalAdicionarEntrada from './ModalAdicionarEntrada';

describe('ModalAdicionarEntrada - Busca de Grupo por Palavras-Chave', () => {
  const gruposMock = [
    {
      id: 'grp-1',
      nome: 'Álcool e Antissépticos',
      classificacao: 'Higiene',
      palavrasChave: ['antisséptico', 'higienização', 'desinfecção'],
    },
    {
      id: 'grp-2',
      nome: 'Tubos Vacutainer',
      classificacao: 'Tubos',
      palavrasChave: ['citrato', 'coagulação', 'edta'],
    },
  ];

  it('permite filtrar e localizar grupos no cadastro manual de produto usando palavras-chave', () => {
    const setModalMock = vi.fn();
    const setProdutosMock = vi.fn();
    const setEntradaMock = vi.fn();
    const atualizarGrupoFormManualMock = vi.fn();

    render(
      <ModalAdicionarEntrada
        modal="manual"
        setModal={setModalMock}
        setProdutos={setProdutosMock}
        produtos={[]}
        produtosLeitura={[]}
        etapaModalAdicionarProduto={3}
        mostrarFormManual={true}
        setMostrarFormManual={vi.fn()}
        formManual={{}}
        setFormManual={vi.fn()}
        atualizarGrupoFormManual={atualizarGrupoFormManualMock}
        gruposPersonalizadosDisponiveis={gruposMock}
        classificacoesDisponiveis={['Higiene', 'Tubos']}
        setEntrada={setEntradaMock}
        canManageStock={true}
      />,
    );

    // Encontra o input de pesquisa de grupo do formulário manual
    const inputBuscaGrupo = screen.getByPlaceholderText('Pesquisar grupo ou palavras-chave...');

    // Clica / foca no input para abrir o dropdown
    fireEvent.focus(inputBuscaGrupo);

    // Digita a palavra-chave "coagulação" (não faz parte do nome do grupo "Tubos Vacutainer")
    fireEvent.change(inputBuscaGrupo, { target: { value: 'coagulação' } });

    // O grupo "Tubos Vacutainer" deve estar visível com suas tags
    expect(screen.getByText('Tubos Vacutainer')).toBeInTheDocument();
    expect(screen.getByText(/citrato, coagulação, edta/i)).toBeInTheDocument();

    // O outro grupo não deve estar visível
    expect(screen.queryByText('Álcool e Antissépticos')).not.toBeInTheDocument();
  });
});
