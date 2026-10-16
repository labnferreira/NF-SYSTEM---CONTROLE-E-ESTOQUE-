import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoBibliotecaPdfs from './CotacaoBibliotecaPdfs';
import type { CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import { atualizarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';

const navigateMock = vi.fn();
const mockItensBiblioteca: CotacaoPdfBibliotecaItem[] = [
  {
    id: 'pdf-teste-1',
    nome: 'Cotação de Materiais - Usuário A',
    subgrupo: {
      id: 'sub-1',
      nome: 'Subgrupo 1',
      grupos: [
        {
          id: 'grp-1',
          nome: 'Luva de Procedimento',
          estoqueMinimo: 10,
          totalAtual: 2,
          unidade: 'CX',
          itensRelacionados: 1,
          status: 'baixo',
        },
      ],
    },
    config: {
      titulo: 'Cotação',
      numeroCotacao: '001',
      rodapeEsquerdo: 'Matriz Teste',
      rodapeDireito: 'MAT-01',
      observacoes: '',
      nomeArquivoPrefixo: 'cotacao',
      mostrarDataGeracao: true,
      mostrarDescricao: true,
      mostrarEstoqueAtual: true,
      mostrarEstoqueMinimo: true,
      mostrarItensVinculados: true,
      mostrarObservacoes: true,
    },
    createdByName: 'Carlos Comprador',
    status: 'pendente',
    createdAt: '2026-09-04T08:00:00.000Z',
    updatedAt: '2026-09-04T08:30:00.000Z',
  },
];

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useLocation: () => ({ state: null }),
  };
});

vi.mock('../../utils/cotacaoPdfBiblioteca', () => ({
  COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT: 'cotacao-pdf-biblioteca-updated',
  listarCotacaoPdfBiblioteca: vi.fn(() => mockItensBiblioteca),
  sincronizarCotacaoPdfBibliotecaApi: vi.fn(async () => mockItensBiblioteca),
  cadastrarCotacaoPdfBiblioteca: vi.fn(),
  removerCotacaoPdfBiblioteca: vi.fn(() => []),
  confirmarPedidoRealizadoBiblioteca: vi.fn(),
  atualizarCotacaoPdfBiblioteca: vi.fn((id, updater) => {
    const item = mockItensBiblioteca.find((i) => i.id === id) || mockItensBiblioteca[0];
    return updater(item);
  }),
}));

vi.mock('../../utils/estoqueConfiguracoesApi', () => ({
  listarConfiguracoesEstoque: vi.fn(async () => ({
    configuracao: {
      grupos: [
        { id: 'grp-1', nome: 'Luva de Procedimento' },
        { id: 'grp-2', nome: 'Seringa Descartável' },
      ],
      itens: [
        { id: 'item-1', grupoId: 'grp-1', produto: 'Luva', estoqueMinimo: 10, estoqueAtual: 2, unidade: 'CX' },
        { id: 'item-2', grupoId: 'grp-2', produto: 'Seringa', estoqueMinimo: 20, estoqueAtual: 5, unidade: 'UN', categoria: 'Descartáveis' },
      ],
    },
  })),
}));

vi.mock('../../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(async () => ({ data: { produtos: [] } })),
}));

describe('CotacaoBibliotecaPdfs - Multi-user view and add groups flow', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    vi.clearAllMocks();
  });

  it('exibe a cotação cadastrada por outro usuário na lista de pré-visualização', async () => {
    render(
      <MemoryRouter>
        <CotacaoBibliotecaPdfs />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Cotação de Materiais - Usuário A')).toBeInTheDocument();
    });

    expect(screen.getByText(/Cadastrado por Carlos Comprador/i)).toBeInTheDocument();
    expect(screen.getByText(/1 item\(ns\)/i)).toBeInTheDocument();
    expect(screen.getByText(/001/i)).toBeInTheDocument();
  });

  it('ao clicar no botão "+", abre o modal de seleção e em seguida abre o modal de Definir quantidade dos itens', async () => {
    render(
      <MemoryRouter>
        <CotacaoBibliotecaPdfs />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Cotação de Materiais - Usuário A')).toBeInTheDocument();
    });

    // Clica no botão "+" do PDF
    const botaoAdicionar = screen.getByRole('button', { name: /Adicionar grupos em Cotação de Materiais - Usuário A/i });
    fireEvent.click(botaoAdicionar);

    // Modal 1: Adicionar grupos na cotação
    expect(await screen.findByText('Adicionar grupos na cotação')).toBeInTheDocument();
    expect(await screen.findByText('Seringa Descartável')).toBeInTheDocument();

    // Seleciona o grupo
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);

    // Botão "Avançar para quantidades"
    const botaoAvancar = screen.getByRole('button', { name: /Avançar para quantidades/i });
    expect(botaoAvancar).not.toBeDisabled();
    fireEvent.click(botaoAvancar);

    // Modal 2: Definir quantidade dos itens
    expect(await screen.findByText('Definir quantidade dos itens')).toBeInTheDocument();
    expect(screen.getByText(/1 item\(ns\) selecionado\(s\) para adicionar/i)).toBeInTheDocument();

    // Aumenta a quantidade usando o botão "+"
    const botaoMais = screen.getByRole('button', { name: /Aumentar quantidade de Seringa Descartável/i });
    fireEvent.click(botaoMais);

    // Confirma e adiciona à cotação
    const botaoConfirmar = screen.getByRole('button', { name: /Adicionar à cotação/i });
    fireEvent.click(botaoConfirmar);

    await waitFor(() => {
      expect(atualizarCotacaoPdfBiblioteca).toHaveBeenCalledWith('pdf-teste-1', expect.any(Function));
    });

    // Feedback de sucesso exibido
    await waitFor(() => {
      expect(screen.getByText(/1 item\(ns\) adicionado\(s\) em "Cotação de Materiais - Usuário A"/i)).toBeInTheDocument();
    });
  });

  it('permite voltar do modal de quantidade para o modal de seleção mantendo o item marcado', async () => {
    render(
      <MemoryRouter>
        <CotacaoBibliotecaPdfs />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Cotação de Materiais - Usuário A')).toBeInTheDocument();
    });

    const botaoAdicionar = screen.getByRole('button', { name: /Adicionar grupos em Cotação de Materiais - Usuário A/i });
    fireEvent.click(botaoAdicionar);

    expect(await screen.findByText('Adicionar grupos na cotação')).toBeInTheDocument();
    expect(await screen.findByText('Seringa Descartável')).toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);

    const botaoAvancar = screen.getByRole('button', { name: /Avançar para quantidades/i });
    fireEvent.click(botaoAvancar);

    expect(await screen.findByText('Definir quantidade dos itens')).toBeInTheDocument();

    // Clica em "Voltar"
    const botaoVoltar = screen.getByRole('button', { name: /Voltar/i });
    fireEvent.click(botaoVoltar);

    // Retorna para o modal de seleção de grupos
    expect(await screen.findByText('Adicionar grupos na cotação')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('exibe botão de confirmar pedido feito e navega para /app ao clicar em voltar', async () => {
    render(
      <MemoryRouter>
        <CotacaoBibliotecaPdfs />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Cotação de Materiais - Usuário A')).toBeInTheDocument();
    });

    // Valida botão Voltar do header
    const btnVoltarApp = screen.getAllByRole('button', { name: /Voltar/i })[0];
    fireEvent.click(btnVoltarApp);
    expect(navigateMock).toHaveBeenCalledWith('/app');

    // Valida botão Confirmar Pedido Feito
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar que o pedido de Cotação de Materiais - Usuário A já foi feito/i });
    expect(btnConfirmar).toBeInTheDocument();
  });
});


