import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EstoqueConfiguracoesTab from './EstoqueConfiguracoesTab';

const listarConfiguracoesEstoqueMock = vi.fn();
const salvarConfiguracoesEstoqueMock = vi.fn();

vi.mock('../utils/estoqueConfiguracoesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/estoqueConfiguracoesApi')>();
  return {
    ...actual,
    listarConfiguracoesEstoque: () => listarConfiguracoesEstoqueMock(),
    salvarConfiguracoesEstoque: (...args: unknown[]) => salvarConfiguracoesEstoqueMock(...args),
  };
});

vi.mock('../utils/supabaseResilience', () => ({
  reportDebug: vi.fn(),
}));

describe('EstoqueConfiguracoesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exibe a quantidade de itens vinculados a cada grupo personalizado', async () => {
    listarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        classificacoes: ['Tubos', 'Reagentes'],
        grupos: [
          {
            id: 'grupo-tubos',
            nome: 'Tubos Citrato 3.2%',
            classificacao: 'Tubos',
            estoqueMinimo: 10,
          },
          {
            id: 'grupo-luvas',
            nome: 'Luvas de Procedimento',
            classificacao: 'Descartáveis',
            estoqueMinimo: 5,
          },
          {
            id: 'grupo-vazio',
            nome: 'Grupo Sem Itens',
            classificacao: 'Geral',
            estoqueMinimo: 0,
          },
        ],
        itens: [
          {
            id: 'item-1',
            codigo: 'TUB-001',
            produto: 'Tubo Citrato Azul',
            classificacao: 'Tubos',
            grupoId: 'grupo-tubos',
          },
        ],
      },
      permissions: {
        canManageStock: true,
      },
    });

    const produtosBase = [
      {
        codigo: 'TUB-001',
        nome: 'Tubo Citrato Azul 3.2%',
        classificacao: 'Tubos',
        unidade: 'CX',
        categoria: 'Coleta',
        fornecedor: 'Fornecedor A',
        localizacao: 'A1',
        qtdDisponivel: 50,
      },
      {
        codigo: 'LUV-001',
        nome: 'Luva Latex M',
        classificacao: 'Descartáveis',
        unidade: 'CX',
        categoria: 'EPI',
        fornecedor: 'Fornecedor B',
        localizacao: 'B2',
        qtdDisponivel: 20,
        grupoId: 'grupo-luvas',
      },
      {
        codigo: 'LUV-002',
        nome: 'Luva Latex G',
        classificacao: 'Descartáveis',
        unidade: 'CX',
        categoria: 'EPI',
        fornecedor: 'Fornecedor B',
        localizacao: 'B2',
        qtdDisponivel: 15,
        nfeDetails: {
          grupoId: 'grupo-luvas',
        },
      },
    ];

    render(
      <EstoqueConfiguracoesTab
        produtosBase={produtosBase as any}
        canManageStock={true}
      />,
    );

    expect(await screen.findByText('Tubos Citrato 3.2%')).toBeInTheDocument();
    expect(screen.getByText('Luvas de Procedimento')).toBeInTheDocument();
    expect(screen.getByText('Grupo Sem Itens')).toBeInTheDocument();

    // Tubos: 1 item vinculado
    expect(screen.getByText('1 item vinculado')).toBeInTheDocument();

    // Luvas: 2 itens vinculados
    expect(screen.getByText('2 itens vinculados')).toBeInTheDocument();

    // Grupo vazio: 0 itens vinculados
    expect(screen.getAllByText('0 itens vinculados').length).toBeGreaterThan(0);
  });

  it('exclui um grupo personalizado e persiste a remoção no backend', async () => {
    window.confirm = vi.fn().mockReturnValue(true);

    listarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        updatedAt: '2026-08-26T10:00:00Z',
        classificacoes: ['Tubos'],
        grupos: [
          {
            id: 'grupo-excluir',
            nome: 'Grupo Para Deletar',
            classificacao: 'Tubos',
            estoqueMinimo: 10,
          },
          {
            id: 'grupo-manter',
            nome: 'Grupo Que Fica',
            classificacao: 'Tubos',
            estoqueMinimo: 5,
          },
        ],
        itens: [],
      },
      permissions: {
        canManageStock: true,
      },
    });

    salvarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        updatedAt: '2026-08-26T10:05:00Z',
        classificacoes: ['Tubos'],
        grupos: [
          {
            id: 'grupo-manter',
            nome: 'Grupo Que Fica',
            classificacao: 'Tubos',
            estoqueMinimo: 5,
          },
        ],
        itens: [],
      },
      permissions: {
        canManageStock: true,
      },
    });

    render(
      <EstoqueConfiguracoesTab
        produtosBase={[]}
        canManageStock={true}
      />,
    );

    expect(await screen.findByText('Grupo Para Deletar')).toBeInTheDocument();
    expect(screen.getByText('Grupo Que Fica')).toBeInTheDocument();

    const grupoParaDeletarEl = screen.getByText('Grupo Para Deletar').closest('.rounded-2xl') as HTMLElement;
    const deleteButton = within(grupoParaDeletarEl).getByRole('button', { name: 'Excluir' });
    fireEvent.click(deleteButton);

    await waitFor(() => {
      expect(salvarConfiguracoesEstoqueMock).toHaveBeenCalledWith(
        [],
        [expect.objectContaining({ id: 'grupo-manter', nome: 'Grupo Que Fica' })],
        expect.arrayContaining(['Tubos']),
      );
    });

    expect(screen.queryByText('Grupo Para Deletar')).not.toBeInTheDocument();
    expect(screen.getByText('Grupo Que Fica')).toBeInTheDocument();
  });

  it('abre modal para editar classificação e persiste a renomeação com propagação global', async () => {
    const onClassificacaoRenomeadaMock = vi.fn();
    listarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        updatedAt: '2026-08-26T10:00:00Z',
        classificacoes: ['Bioquímica', 'Hematologia'],
        grupos: [
          {
            id: 'grupo-bio',
            nome: 'Reagentes Bio',
            classificacao: 'Bioquímica',
            estoqueMinimo: 10,
          },
        ],
        itens: [
          {
            id: 'item-bio',
            codigo: 'BIO-01',
            produto: 'Reagente Glicose',
            classificacao: 'Bioquímica',
            apresentacao: 'FR',
            qtdPorApresentacao: 1,
            unidadesPorConteudo: 'UN',
            qtd: 10,
          },
        ],
      },
      permissions: {
        canManageStock: true,
      },
    });

    salvarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        updatedAt: '2026-08-26T10:05:00Z',
        classificacoes: ['Bioquímica & Sorologia', 'Hematologia'],
        grupos: [
          {
            id: 'grupo-bio',
            nome: 'Reagentes Bio',
            classificacao: 'Bioquímica & Sorologia',
            estoqueMinimo: 10,
          },
        ],
        itens: [
          {
            id: 'item-bio',
            codigo: 'BIO-01',
            produto: 'Reagente Glicose',
            classificacao: 'Bioquímica & Sorologia',
            apresentacao: 'FR',
            qtdPorApresentacao: 1,
            unidadesPorConteudo: 'UN',
            qtd: 10,
          },
        ],
      },
      permissions: {
        canManageStock: true,
      },
    });

    render(
      <EstoqueConfiguracoesTab
        produtosBase={[
          {
            codigo: 'BIO-01',
            nome: 'Reagente Glicose',
            classificacao: 'Bioquímica',
            unidade: 'FR',
            categoria: 'Coleta',
            fornecedor: 'Fornecedor A',
            localizacao: 'A1',
            qtdDisponivel: 10,
          } as any,
        ]}
        canManageStock={true}
        onClassificacaoRenomeada={onClassificacaoRenomeadaMock}
      />,
    );

    // Aguarda carregar
    const headingBio = await screen.findByRole('heading', { name: 'Bioquímica' });
    expect(headingBio).toBeInTheDocument();

    // Localiza o card da classificação "Bioquímica"
    const cardBioquimica = headingBio.closest('.rounded-2xl') as HTMLElement;
    expect(cardBioquimica).toBeInTheDocument();

    // Deve possuir o botão Editar
    const btnEditar = within(cardBioquimica).getByRole('button', { name: 'Editar' });
    fireEvent.click(btnEditar);

    // O modal deve ser aberto
    expect(await screen.findByRole('heading', { name: 'Editar classificação' })).toBeInTheDocument();
    expect(screen.getByText(/item\(ns\) serão atualizados automaticamente com o novo nome/)).toBeInTheDocument();

    // Altera o nome no input do modal
    const inputNome = screen.getByDisplayValue('Bioquímica');
    fireEvent.change(inputNome, { target: { value: 'Bioquímica & Sorologia' } });

    // Clica em Salvar alterações
    const btnSalvar = screen.getByRole('button', { name: 'Salvar alterações' });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      // salvarConfiguracoesEstoque deve ser chamado com grupos e itens renomeados
      expect(salvarConfiguracoesEstoqueMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 'item-bio', classificacao: 'Bioquímica & Sorologia' }),
        ]),
        expect.arrayContaining([
          expect.objectContaining({ id: 'grupo-bio', classificacao: 'Bioquímica & Sorologia' }),
        ]),
        expect.arrayContaining(['Bioquímica & Sorologia', 'Hematologia']),
      );

      // onClassificacaoRenomeada deve ser invocado para atualizar produtos existentes
      expect(onClassificacaoRenomeadaMock).toHaveBeenCalledWith(
        'Bioquímica',
        'Bioquímica & Sorologia',
      );
    });
  });

  it('permite unificar um grupo com outro pelo botão Unificar, movendo itens, mesclando palavras-chave e excluindo o grupo antigo', async () => {
    const onGrupoUnificadoMock = vi.fn();

    listarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        updatedAt: '2026-08-26T10:00:00Z',
        classificacoes: ['Descartáveis'],
        grupos: [
          {
            id: 'grp-origem',
            nome: 'Agulhas Avulsas',
            classificacao: 'Descartáveis',
            estoqueMinimo: 10,
            palavrasChave: ['agulha'],
          },
          {
            id: 'grp-destino',
            nome: 'Seringas e Agulhas',
            classificacao: 'Descartáveis',
            estoqueMinimo: 20,
            palavrasChave: ['seringa'],
          },
        ],
        itens: [
          {
            id: 'item-1',
            codigo: 'AG-10',
            produto: 'Agulha 25x7',
            classificacao: 'Descartáveis',
            grupoId: 'grp-origem',
          },
        ],
      },
      permissions: { canManageStock: true },
    });

    salvarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        updatedAt: '2026-08-26T10:05:00Z',
        classificacoes: ['Descartáveis'],
        grupos: [
          {
            id: 'grp-destino',
            nome: 'Seringas e Agulhas',
            classificacao: 'Descartáveis',
            estoqueMinimo: 20,
            palavrasChave: ['seringa', 'agulha'],
          },
        ],
        itens: [
          {
            id: 'item-1',
            codigo: 'AG-10',
            produto: 'Agulha 25x7',
            classificacao: 'Descartáveis',
            grupoId: 'grp-destino',
          },
        ],
      },
      permissions: { canManageStock: true },
    });

    render(
      <EstoqueConfiguracoesTab
        produtosBase={[]}
        canManageStock={true}
        onGrupoUnificado={onGrupoUnificadoMock}
      />,
    );

    expect(await screen.findByText('Agulhas Avulsas')).toBeInTheDocument();
    expect(screen.getByText('Seringas e Agulhas')).toBeInTheDocument();

    const cardOrigem = screen.getByText('Agulhas Avulsas').closest('.rounded-2xl') as HTMLElement;
    const btnUnificar = within(cardOrigem).getByRole('button', { name: /Unificar/i });
    fireEvent.click(btnUnificar);

    // Modal de unificação aberto
    expect(await screen.findByRole('heading', { name: 'Unificar grupo' })).toBeInTheDocument();

    // Seleciona o grupo destino
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'grp-destino' } });

    // Clica em Confirmar unificação
    const btnConfirmar = screen.getByRole('button', { name: 'Confirmar unificação' });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(salvarConfiguracoesEstoqueMock).toHaveBeenCalledWith(
        [expect.objectContaining({ id: 'item-1', grupoId: 'grp-destino' })],
        [
          expect.objectContaining({
            id: 'grp-destino',
            palavrasChave: expect.arrayContaining(['seringa', 'agulha']),
          }),
        ],
        expect.arrayContaining(['Descartáveis']),
      );

      expect(onGrupoUnificadoMock).toHaveBeenCalledWith('grp-origem', 'grp-destino');
    });

    // O grupo de origem não deve mais estar na tela
    expect(screen.queryByText('Agulhas Avulsas')).not.toBeInTheDocument();
    expect(screen.getByText('Seringas e Agulhas')).toBeInTheDocument();
  });
});
