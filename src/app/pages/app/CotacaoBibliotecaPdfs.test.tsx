import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoBibliotecaPdfs from './CotacaoBibliotecaPdfs';
import type { CotacaoPdfBibliotecaItem } from '../../types/cotacao';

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
  atualizarCotacaoPdfBiblioteca: vi.fn(),
}));

vi.mock('../../utils/estoqueConfiguracoesApi', () => ({
  listarConfiguracoesEstoque: vi.fn(async () => ({ configuracao: {} })),
}));

vi.mock('../../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(async () => ({ data: { produtos: [] } })),
}));

describe('CotacaoBibliotecaPdfs - Multi-user view', () => {
  beforeEach(() => {
    navigateMock.mockReset();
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
});
