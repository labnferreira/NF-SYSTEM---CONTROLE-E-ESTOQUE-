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

const salvarConfiguracoesEstoqueMock = vi.fn();

vi.mock('../../utils/estoqueConfiguracoesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/estoqueConfiguracoesApi')>();
  return {
    ...actual,
    listarConfiguracoesEstoque: (...args: unknown[]) => listarConfiguracoesEstoqueMock(...args),
    salvarConfiguracoesEstoque: (...args: unknown[]) => salvarConfiguracoesEstoqueMock(...args),
  };
});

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
    salvarConfiguracoesEstoqueMock.mockReset();
    salvarConfiguracoesEstoqueMock.mockImplementation(async (itens, grupos, classificacoes) => ({
      configuracao: {
        matrizSlug: 'matriz-teste',
        itens,
        grupos,
        classificacoes,
      },
      permissions: { canManageStock: true },
    }));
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

  it('não permite vazamento de grupos entre categorias quando produtos vinculados têm classificações divergentes', async () => {
    listarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        grupos: [
          { id: 'g1', nome: 'Agulhas Hipodérmicas', descricao: 'Agulhas descartáveis', classificacao: 'Coleta e Laboratório', estoqueMinimo: 10, unidade: 'cx' },
          { id: 'g2', nome: 'Detergente Enzimático', descricao: 'Limpeza hospitalar', classificacao: 'Higiene e Limpeza', estoqueMinimo: 5, unidade: 'fr' },
        ],
      },
    });

    // Produto de Agulhas possui erroneamente classificacao "Higiene e Limpeza"
    fetchSupabaseJsonMock.mockResolvedValue({
      data: {
        produtos: [
          { id: 'p1', codigo: '101', nome: 'Agulha 25x7', grupoId: 'g1', qtdDisponivel: 2, classificacao: 'Higiene e Limpeza' },
          { id: 'p2', codigo: '202', nome: 'Detergente 1L', grupoId: 'g2', qtdDisponivel: 1, classificacao: 'Higiene e Limpeza' },
        ],
      },
    });

    renderPage();

    expect(await screen.findByText('Agulhas Hipodérmicas')).toBeInTheDocument();
    expect(screen.getByText('Detergente Enzimático')).toBeInTheDocument();

    // Ao filtrar por "Higiene e Limpeza", APENAS Detergente Enzimático deve aparecer; Agulhas não deve vazar
    const selectCategoria = screen.getByRole('combobox', { name: /Filtrar por Categoria/i });
    fireEvent.change(selectCategoria, { target: { value: 'Higiene e Limpeza' } });

    expect(screen.getByText('Detergente Enzimático')).toBeInTheDocument();
    expect(screen.queryByText('Agulhas Hipodérmicas')).not.toBeInTheDocument();

    // Ao filtrar por "Coleta e Laboratório", APENAS Agulhas Hipodérmicas deve aparecer
    fireEvent.change(selectCategoria, { target: { value: 'Coleta e Laboratório' } });
    expect(screen.getByText('Agulhas Hipodérmicas')).toBeInTheDocument();
    expect(screen.queryByText('Detergente Enzimático')).not.toBeInTheDocument();
  });

  it('abre o modal de editar grupo diretamente na tela de cotação e salva alterações', async () => {
    renderPage();

    expect(await screen.findByText('Luvas')).toBeInTheDocument();

    // Clica no botão "Editar grupo" da linha de Luvas
    const btnEditarLuvas = screen.getByTitle('Editar dados do grupo Luvas');
    expect(btnEditarLuvas).toBeInTheDocument();
    fireEvent.click(btnEditarLuvas);

    // O modal abre com os dados do grupo
    const inputNome = await screen.findByDisplayValue('Luvas');
    expect(inputNome).toBeInTheDocument();

    // Altera o nome e o estoque mínimo
    fireEvent.change(inputNome, { target: { value: 'Luvas de Procedimento' } });
    const inputMinimo = screen.getByDisplayValue('10');
    fireEvent.change(inputMinimo, { target: { value: '25' } });

    // Altera a unidade de medida para PCT
    const selectUnidade = screen.getByRole('combobox', { name: /Unidade de medida do estoque mínimo/i });
    fireEvent.change(selectUnidade, { target: { value: 'PCT' } });

    // Clica em Salvar alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar alterações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(salvarConfiguracoesEstoqueMock).toHaveBeenCalledWith(
        expect.any(Array),
        expect.arrayContaining([
          expect.objectContaining({
            id: 'g1',
            nome: 'Luvas de Procedimento',
            estoqueMinimo: 25,
            unidade: 'PCT',
          }),
        ]),
        expect.any(Array),
      );
    });

    // Mensagem de sucesso deve ser exibida
    expect(await screen.findByText(/Grupo "Luvas de Procedimento" atualizado com sucesso!/i)).toBeInTheDocument();

    // A unidade do grupo deve ter mudado para PCT na tabela
    expect(await screen.findByText('25 PCT')).toBeInTheDocument();
  });

  it('permite tirar um item selecionado da cotação diretamente no modal de quantidades', async () => {
    renderPage();

    expect(await screen.findByText('Luvas')).toBeInTheDocument();

    // Seleciona Luvas
    fireEvent.click(screen.getByRole('button', { name: /luvas/i }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Cadastrar nova cotação' })[0]);

    // Modal 1: Definir quantidade dos itens aberto
    expect(await screen.findByText('Definir quantidade dos itens')).toBeInTheDocument();
    expect(screen.getByText('1 item(ns) selecionado(s) para esta cotação.')).toBeInTheDocument();

    // Encontra o botão de tirar Luvas da cotação
    const btnTirar = screen.getByRole('button', { name: /Tirar Luvas da cotação/i });
    expect(btnTirar).toBeInTheDocument();
    fireEvent.click(btnTirar);

    // O item é removido do modal e da contagem
    expect(screen.getByText('0 item(ns) selecionado(s) para esta cotação.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum item selecionado para a cotação.')).toBeInTheDocument();

    // Botão de avançar deve estar desabilitado
    const btnAvancar = screen.getByRole('button', { name: /Avançar para cotação/i });
    expect(btnAvancar).toBeDisabled();

    // Fecha o modal pelo botão Voltar
    const botoesVoltar = screen.getAllByRole('button', { name: /voltar/i });
    fireEvent.click(botoesVoltar[botoesVoltar.length - 1]);

    // Na tela principal, o resumo de itens selecionados não deve mais estar com o grupo Luvas
    expect(screen.queryByText('1 grupo(s) pronto(s) para seguir')).not.toBeInTheDocument();
  });

  it('exibe botão para apagar grupo em Editar grupo e exige confirmação antes de excluir', async () => {
    renderPage();

    expect(await screen.findByText('Luvas')).toBeInTheDocument();

    // Clica no botão "Editar grupo" da linha de Luvas
    const btnEditarLuvas = screen.getByTitle('Editar dados do grupo Luvas');
    expect(btnEditarLuvas).toBeInTheDocument();
    fireEvent.click(btnEditarLuvas);

    // O modal abre com os dados do grupo e o botão Excluir grupo visível
    expect(await screen.findByDisplayValue('Luvas')).toBeInTheDocument();
    const btnExcluirGrupo = screen.getByRole('button', { name: /Excluir grupo/i });
    expect(btnExcluirGrupo).toBeInTheDocument();

    // Clica no botão Excluir grupo
    fireEvent.click(btnExcluirGrupo);

    // Entra na primeira sessão de confirmação de exclusão
    expect(await screen.findByText('Confirmar exclusão de grupo')).toBeInTheDocument();
    expect(screen.getByText(/Deseja realmente apagar o grupo "Luvas"\?/i)).toBeInTheDocument();
    expect(screen.getByText('Exclusão Definitiva')).toBeInTheDocument();

    // Testa o cancelamento: ao clicar em Cancelar, deve voltar para o formulário de edição
    const btnCancelarConfirmacao = screen.getByRole('button', { name: 'Cancelar' });
    fireEvent.click(btnCancelarConfirmacao);

    // Voltou para a tela de edição do grupo
    expect(await screen.findByDisplayValue('Luvas')).toBeInTheDocument();
    expect(screen.queryByText(/Deseja realmente apagar o grupo "Luvas"\?/i)).not.toBeInTheDocument();

    // Clica novamente em Excluir grupo
    fireEvent.click(screen.getByRole('button', { name: /Excluir grupo/i }));

    // Confirma a exclusão definitiva
    const btnConfirmarExclusao = await screen.findByRole('button', { name: /Sim, excluir grupo/i });
    fireEvent.click(btnConfirmarExclusao);

    // Verifica que salvarConfiguracoesEstoque foi chamado sem o grupo 'g1'
    await waitFor(() => {
      expect(salvarConfiguracoesEstoqueMock).toHaveBeenCalledWith(
        expect.any(Array),
        expect.not.arrayContaining([
          expect.objectContaining({ id: 'g1' }),
        ]),
        expect.any(Array),
      );
    });

    // Mensagem de sucesso da exclusão deve ser exibida
    expect(await screen.findByText(/Grupo "Luvas" excluído com sucesso!/i)).toBeInTheDocument();

    // O grupo Luvas não deve mais estar na listagem
    expect(screen.queryByText('Luvas')).not.toBeInTheDocument();
  });

  it('navega para /app ao clicar em Voltar no cabeçalho da tela 1 de Cotação', async () => {
    renderPage();

    expect(await screen.findByText('Luvas')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Voltar/i }));
    expect(navigateMock).toHaveBeenCalledWith('/app');
  });
});


