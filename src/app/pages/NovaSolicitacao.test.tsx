import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NovaSolicitacao from './NovaSolicitacao';
import * as estoqueConfigApi from '../utils/estoqueConfiguracoesApi';
import * as unidadesApi from '../utils/unidadesApi';

vi.mock('../components/UnidadeOperacionalShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));

describe('NovaSolicitacao', () => {
  const mockGrupos = [
    { id: '1', nome: 'Agulhas e Seringas' },
    { id: '2', nome: 'Bioquímica e Reagentes' },
    { id: '3', nome: 'Curativos e Bandagens' },
    { id: '4', nome: 'EPIs e Luvas' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(unidadesApi, 'buscarUnidadePorSlug').mockResolvedValue({
      id: 'u1',
      nome: 'Unidade Vista Serrana',
      slug: 'vista-serrana',
      codigo: 'vs',
    } as any);

    vi.spyOn(estoqueConfigApi, 'listarConfiguracoesEstoque').mockResolvedValue({
      configuracao: {
        grupos: mockGrupos,
      },
    } as any);

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, id: 'sol-12345' }),
    } as Response);
  });

  const renderComponent = (slug = 'vista-serrana') =>
    render(
      <MemoryRouter initialEntries={[`/nova-solicitacao/${slug}`]}>
        <Routes>
          <Route path="/nova-solicitacao/:slug" element={<NovaSolicitacao />} />
          <Route path="/nova-solicitacao" element={<NovaSolicitacao />} />
        </Routes>
      </MemoryRouter>
    );

  it('carrega e exibe os grupos disponíveis em cards maximizados', async () => {
    renderComponent();

    expect(await screen.findByText('Agulhas e Seringas')).toBeInTheDocument();
    expect(screen.getByText('Bioquímica e Reagentes')).toBeInTheDocument();
    expect(screen.getByText('Curativos e Bandagens')).toBeInTheDocument();
    expect(screen.getByText('EPIs e Luvas')).toBeInTheDocument();
    expect(screen.getByText('Grupos no Catálogo')).toBeInTheDocument();
  });

  it('permite filtrar grupos por busca textual', async () => {
    renderComponent();

    await screen.findByText('Agulhas e Seringas');

    const inputBusca = screen.getByPlaceholderText(/Pesquisar grupos por nome/i);
    fireEvent.change(inputBusca, { target: { value: 'Curativo' } });

    expect(screen.getByText('Curativos e Bandagens')).toBeInTheDocument();
    expect(screen.queryByText('Agulhas e Seringas')).not.toBeInTheDocument();
  });

  it('permite alternar entre modo cards e modo tabela', async () => {
    renderComponent();

    await screen.findByText('Agulhas e Seringas');

    // Clica no botão Tabela
    const btnTabela = screen.getByRole('button', { name: /Tabela/i });
    fireEvent.click(btnTabela);

    expect(screen.getByText('Nome do Grupo')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();

    // Volta para Cards
    const btnCards = screen.getByRole('button', { name: /Cards/i });
    fireEvent.click(btnCards);

    expect(screen.queryByText('Nome do Grupo')).not.toBeInTheDocument();
  });

  it('permite selecionar grupo clicando no card e adicioná-lo ao painel de solicitação', async () => {
    renderComponent();

    await screen.findByText('Agulhas e Seringas');

    // Clica no card de Agulhas e Seringas
    const cardAgulhas = screen.getByText('Agulhas e Seringas').closest('div');
    expect(cardAgulhas).toBeDefined();
    fireEvent.click(cardAgulhas!);

    // O contador de selecionados deve ser 1
    await waitFor(() => {
      expect(screen.getByText('Finalizar Solicitação (1 grupo)')).toBeInTheDocument();
    });

    // Tenta finalizar sem informar estoque -> deve bloquear e exibir alerta
    const btnEnviar = screen.getByRole('button', { name: /Finalizar Solicitação/i });
    fireEvent.click(btnEnviar);
    expect(
      await screen.findByText('Informe a quantidade em estoque de todos os grupos para finalizar a solicitação.')
    ).toBeInTheDocument();

    // Informa o estoque na unidade, mas mantém quantidade solicitada vazia -> deve bloquear
    const inputEstoque = screen.getByLabelText('Estoque na unidade de Agulhas e Seringas');
    fireEvent.change(inputEstoque, { target: { value: '5' } });

    const inputQuantidade = screen.getByLabelText('Quantidade de Agulhas e Seringas') as HTMLInputElement;
    expect(inputQuantidade.value).toBe('');

    fireEvent.click(btnEnviar);
    expect(
      await screen.findByText(
        'Informe a quantidade solicitada (maior que zero) de todos os grupos para finalizar a solicitação.'
      )
    ).toBeInTheDocument();

    // Informa a quantidade solicitada
    fireEvent.change(inputQuantidade, { target: { value: '3' } });

    // Clica em Finalizar Solicitação
    fireEvent.click(btnEnviar);

    // Deve chamar fetch com POST
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/solicitacoes/vista-serrana'),
        expect.objectContaining({
          method: 'POST',
        })
      );
    });

    // Deve exibir tela de sucesso
    expect(await screen.findByText('Pedido Enviado para a Matriz!')).toBeInTheDocument();
  });

  it('permite usar o botão Selecionar Todos os grupos visíveis', async () => {
    renderComponent();

    await screen.findByText('Agulhas e Seringas');

    const btnSelecionarTodos = screen.getByRole('button', { name: /Selecionar Todos/i });
    fireEvent.click(btnSelecionarTodos);

    await waitFor(() => {
      expect(screen.getByText('Finalizar Solicitação (4 grupos)')).toBeInTheDocument();
    });
  });
});
