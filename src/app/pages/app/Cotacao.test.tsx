import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Cotacao from './Cotacao';

const navigateMock = vi.fn();
const listarCotacaoFornecedoresMock = vi.fn();
const listarCotacaoPdfBibliotecaMock = vi.fn();
const sincronizarCotacaoPdfBibliotecaApiMock = vi.fn();
const listarConfiguracoesEstoqueMock = vi.fn();
const fetchSupabaseJsonMock = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../../components/CotacaoTabsNav', () => ({
  default: () => <div>Cotacao Tabs Mock</div>,
}));

vi.mock('../../components/ui/dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../utils/cotacaoFornecedoresApi', () => ({
  listarCotacaoFornecedores: (...args: unknown[]) => listarCotacaoFornecedoresMock(...args),
}));

vi.mock('../../utils/cotacaoPdfBiblioteca', () => ({
  COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT: 'cotacao-pdf-biblioteca-updated',
  listarCotacaoPdfBiblioteca: (...args: unknown[]) => listarCotacaoPdfBibliotecaMock(...args),
  sincronizarCotacaoPdfBibliotecaApi: (...args: unknown[]) => sincronizarCotacaoPdfBibliotecaApiMock(...args),
}));

vi.mock('../../utils/estoqueConfiguracoesApi', () => ({
  listarConfiguracoesEstoque: (...args: unknown[]) => listarConfiguracoesEstoqueMock(...args),
}));

vi.mock('../../utils/supabaseResilience', () => ({
  fetchSupabaseJson: (...args: unknown[]) => fetchSupabaseJsonMock(...args),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <Cotacao />
    </MemoryRouter>,
  );

describe('Cotacao', () => {
  beforeEach(() => {
    sessionStorage.clear();
    navigateMock.mockReset();
    listarCotacaoFornecedoresMock.mockReset();
    listarCotacaoPdfBibliotecaMock.mockReset();
    sincronizarCotacaoPdfBibliotecaApiMock.mockReset();
    sincronizarCotacaoPdfBibliotecaApiMock.mockResolvedValue([]);
    listarConfiguracoesEstoqueMock.mockReset();
    fetchSupabaseJsonMock.mockReset();

    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-cotacao' });

    listarCotacaoFornecedoresMock.mockResolvedValue({
      fornecedores: [{ id: 'f1', nome: 'Fornecedor 1' }],
    });
    listarCotacaoPdfBibliotecaMock.mockReturnValue([
      {
        id: 'pdf-1',
        nome: 'Cotação pendente',
        status: 'pendente',
        subgrupo: {
          id: 'sub-1',
          nome: 'Seleção atual',
          grupos: [{ id: 'g1', nome: 'Luvas' }],
        },
      },
    ]);
    listarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        grupos: [
          { id: 'g1', nome: 'Luvas', descricao: 'Luvas estéreis', classificacao: 'EPI e Segurança', estoqueMinimo: 10, unidade: 'cx' },
          { id: 'g2', nome: 'Seringas', descricao: 'Seringas 10ml', classificacao: 'Coleta e Laboratório', estoqueMinimo: 8, unidade: 'un' },
        ],
      },
    });
    fetchSupabaseJsonMock.mockResolvedValue({
      data: {
        produtos: [
          { id: 'p1', codigo: '1', nome: 'Luva A', grupoId: 'g1', qtdDisponivel: 2, classificacao: 'EPI e Segurança' },
          { id: 'p2', codigo: '2', nome: 'Seringa B', grupoId: 'g2', qtdDisponivel: 12, classificacao: 'Coleta e Laboratório' },
        ],
      },
    });
  });

  it('carrega grupos, filtra pesquisa e navega para cadastro de fornecedores', async () => {
    renderPage();

    expect(await screen.findByText('Luvas')).toBeInTheDocument();
    expect(screen.getByText('Seringas')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Digite o nome/i), {
      target: { value: 'luvas' },
    });

    expect(screen.getByText('Luvas')).toBeInTheDocument();
    expect(screen.queryByText('Seringas')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Cadastrar fornecedores'));
    expect(navigateMock).toHaveBeenCalledWith('/cotacao/fornecedores');
  });

  it('filtra grupos por categoria usando o select e os chips de categoria', async () => {
    renderPage();

    expect(await screen.findByText('Luvas')).toBeInTheDocument();
    expect(screen.getByText('Seringas')).toBeInTheDocument();

    // Filtra pela categoria "EPI e Segurança" pelo select
    const selectCategoria = screen.getByRole('combobox', { name: /Filtrar por Categoria/i });
    fireEvent.change(selectCategoria, { target: { value: 'EPI e Segurança' } });

    expect(screen.getByText('Luvas')).toBeInTheDocument();
    expect(screen.queryByText('Seringas')).not.toBeInTheDocument();

    // Clica no botão Limpar Filtros
    const btnLimpar = screen.getByRole('button', { name: /Limpar Filtros/i });
    fireEvent.click(btnLimpar);

    expect(screen.getByText('Luvas')).toBeInTheDocument();
    expect(screen.getByText('Seringas')).toBeInTheDocument();

    // Filtra pela categoria "Coleta e Laboratório" clicando no chip rápido
    const chipColeta = screen.getByRole('button', { name: /^Coleta e Laboratório/i });
    fireEvent.click(chipColeta);

    expect(screen.queryByText('Luvas')).not.toBeInTheDocument();
    expect(screen.getByText('Seringas')).toBeInTheDocument();
  });

  it('abre o modal de quantidades, avança para o modal de nome da cotação e envia a seleção com quantidade para a pré-visualização', async () => {
    renderPage();

    expect(await screen.findByText('Luvas')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /luvas/i }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Cadastrar nova cotação' })[0]);

    // Modal 1: Definir quantidade dos itens
    expect(await screen.findByText('Definir quantidade dos itens')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Avançar para cotação/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Avançar para cotação/i }));

    // Modal 2: Nome da cotação
    expect(await screen.findByPlaceholderText('Ex.: Cotação mensal de reposição')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Cadastrar nova cotação' }).at(-1) as HTMLElement);
    await waitFor(() => {
      expect(screen.getByText('Informe um nome para a nova cotação.')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('Ex.: Cotação mensal de reposição'), {
      target: { value: 'Cotação mensal de reposição' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Cadastrar nova cotação' }).at(-1) as HTMLElement);

    await waitFor(() => {
      expect(JSON.parse(sessionStorage.getItem('cotacao-subgrupos-selecionados') || '[]')).toEqual([
        {
          id: 'cotacao-selecao-direta-uuid-cotacao',
          nome: 'Cotação mensal de reposição',
          grupos: [
            expect.objectContaining({
              id: 'g1',
              nome: 'Luvas',
              quantidadeSolicitada: expect.any(Number),
            }),
          ],
        },
      ]);
      expect(navigateMock).toHaveBeenCalledWith('/cotacao/pdfs', {
        state: {
          cadastrarAtuais: true,
          fluxoDireto: true,
        },
      });
    });
  });
});
