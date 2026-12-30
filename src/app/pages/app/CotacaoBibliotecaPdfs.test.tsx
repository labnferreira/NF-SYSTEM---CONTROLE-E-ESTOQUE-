import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoBibliotecaPdfs from './CotacaoBibliotecaPdfs';
import type { CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import {
  atualizarCotacaoPdfBiblioteca,
  confirmarPedidoComDivisaoDeItensBiblioteca,
} from '../../utils/cotacaoPdfBiblioteca';

const navigateMock = vi.fn();
const itemPadraoMock: CotacaoPdfBibliotecaItem = {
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
};

const mockItensBiblioteca: CotacaoPdfBibliotecaItem[] = [{ ...itemPadraoMock }];

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useLocation: () => ({ state: null }),
  };
});

vi.mock('../../utils/cotacaoPdfBiblioteca', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/cotacaoPdfBiblioteca')>();
  return {
    ...actual,
    COTACAO_PDF_BIBLIOTECA_UPDATED_EVENT: 'cotacao-pdf-biblioteca-updated',
    listarCotacaoPdfBiblioteca: vi.fn(() => mockItensBiblioteca),
  sincronizarCotacaoPdfBibliotecaApi: vi.fn(async () => mockItensBiblioteca),
  cadastrarCotacaoPdfBiblioteca: vi.fn(),
  removerCotacaoPdfBiblioteca: vi.fn(() => []),
  confirmarPedidoRealizadoBiblioteca: vi.fn(),
  marcarPedidoRecebidoBiblioteca: vi.fn((id, opcoes) => {
    const item = mockItensBiblioteca.find((i) => i.id === id);
    if (item) {
      item.status = opcoes?.desfazer ? 'pedido_realizado' : 'pedido_recebido';
    }
    return item;
  }),
  atualizarStatusCotacaoPdfBiblioteca: vi.fn((id, status) => {
    const item = mockItensBiblioteca.find((i) => i.id === id);
    if (item) {
      item.status = status;
    }
    return item;
  }),
  confirmarPedidoComDivisaoDeItensBiblioteca: vi.fn(async (id, itemIds, opcoes) => {
    const item = mockItensBiblioteca.find((i) => i.id === id) || mockItensBiblioteca[0];
    const todos = item.subgrupo?.grupos || [];
    const pedidos = todos.filter((g) => itemIds.includes(g.id));
    const pendentes = todos.filter((g) => !itemIds.includes(g.id));
    return {
      cotacaoAtualizada: { ...item, status: 'pedido_realizado', justificativasNaoCotados: opcoes?.justificativasPorItem },
      novaCotacaoCriada: pendentes.length > 0 ? { ...item, id: 'nova-id', nome: `${item.nome} (Itens pendentes)` } : null,
      totalItensPedidos: pedidos.length,
      totalItensPendentes: pendentes.length,
    };
  }),
    atualizarCotacaoPdfBiblioteca: vi.fn((id, updater) => {
      const item = mockItensBiblioteca.find((i) => i.id === id) || mockItensBiblioteca[0];
      return updater(item);
    }),
  };
});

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
    mockItensBiblioteca.splice(0, mockItensBiblioteca.length, { ...itemPadraoMock });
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

  it('abre modal de confirmação de itens cotados ao clicar em confirmar pedido feito e permite confirmar os itens', async () => {
    render(
      <MemoryRouter>
        <CotacaoBibliotecaPdfs />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Cotação de Materiais - Usuário A')).toBeInTheDocument();
    });

    // Clica no botão Confirmar Pedido Feito
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar que o pedido de Cotação de Materiais - Usuário A já foi feito/i });
    fireEvent.click(btnConfirmar);

    // O modal deve ser exibido com os itens cotados
    expect(await screen.findByRole('heading', { name: /Confirmar Pedido Realizado/i })).toBeInTheDocument();
    expect(screen.getByText('Luva de Procedimento')).toBeInTheDocument();
    expect(screen.getByText('1 cotado(s) com sucesso')).toBeInTheDocument();
    expect(screen.getByText(/Todos os itens foram cotados com sucesso e terão o pedido confirmado/i)).toBeInTheDocument();

    // Desmarca o item
    const itemCard = screen.getByText('Luva de Procedimento');
    fireEvent.click(itemCard);

    // Deve indicar que todos os itens estão marcados como pendentes
    expect(await screen.findByText(/Todos os itens marcados como pendentes/i)).toBeInTheDocument();

    // Clica em "Marcar todos"
    const btnMarcarTodos = screen.getByRole('button', { name: /^Marcar todos$/i });
    fireEvent.click(btnMarcarTodos);

    expect(await screen.findByText(/Todos os itens foram cotados com sucesso e terão o pedido confirmado/i)).toBeInTheDocument();

    // Clica no botão de confirmar pedido no modal
    const btnSalvarModal = screen.getByRole('button', { name: /Confirmar Pedido Realizado/i });
    fireEvent.click(btnSalvarModal);

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Confirmar Pedido Realizado/i })).not.toBeInTheDocument();
      expect(navigateMock).toHaveBeenCalledWith('/cotacao/grupos', expect.objectContaining({ state: expect.any(Object) }));
    });
  });

  it('não exibe cotações cujo pedido já foi realizado ou recebido na Pré-visualização', async () => {
    mockItensBiblioteca.splice(0, mockItensBiblioteca.length, {
      ...itemPadraoMock,
      id: 'cot-realizada-1',
      nome: 'Cotação Luvas Pedido Feito',
      status: 'pedido_realizado',
    });

    render(
      <MemoryRouter>
        <CotacaoBibliotecaPdfs />
      </MemoryRouter>,
    );

    // Na Pré-visualização, a cotação com pedido já realizado não deve aparecer
    expect(screen.queryByText('Cotação Luvas Pedido Feito')).not.toBeInTheDocument();
    expect(screen.getByText(/Todas as cotações pendentes já tiveram seu pedido confirmado e foram movidas para o Histórico!/i)).toBeInTheDocument();
  });

  it('exige justificativa ao desmarcar grupo e permite preencher via sugestão rápida ou texto livre', async () => {
    vi.clearAllMocks();
    mockItensBiblioteca.splice(0, mockItensBiblioteca.length, {
      ...itemPadraoMock,
      id: 'pdf-com-dois-itens',
      nome: 'Cotação Múltiplos Itens',
      subgrupo: {
        id: 'sub-mult',
        nome: 'Subgrupo Múltiplo',
        grupos: [
          {
            id: 'grp-1',
            nome: 'Ácido Acético',
            estoqueMinimo: 10,
            totalAtual: 2,
            unidade: 'CX',
            itensRelacionados: 1,
            status: 'baixo',
          },
          {
            id: 'grp-2',
            nome: 'Açúcar',
            estoqueMinimo: 5,
            totalAtual: 1,
            unidade: 'UN',
            itensRelacionados: 1,
            status: 'baixo',
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <CotacaoBibliotecaPdfs />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Cotação Múltiplos Itens')).toBeInTheDocument();
    });

    const btnConfirmar = screen.getByRole('button', {
      name: /Confirmar que o pedido de Cotação Múltiplos Itens já foi feito/i,
    });
    fireEvent.click(btnConfirmar);

    expect(await screen.findByRole('heading', { name: /Confirmar Pedido Realizado/i })).toBeInTheDocument();
    expect(screen.getByText('2 cotado(s) com sucesso')).toBeInTheDocument();

    // Desmarca o primeiro item (Ácido Acético)
    const cardAcido = screen.getByText('Ácido Acético');
    fireEvent.click(cardAcido);

    // Deve exibir o campo de justificativa para o item desmarcado
    expect(screen.getByText(/Motivo pelo qual não foi cotado com sucesso/i)).toBeInTheDocument();
    expect(screen.getByText('1 p/ nova cotação')).toBeInTheDocument();

    // Tenta confirmar sem preencher a justificativa
    const btnSalvarModal = screen.getByRole('button', {
      name: /Confirmar \(1\) e Criar Nova Cotação \(1\)/i,
    });
    fireEvent.click(btnSalvarModal);

    // Deve exibir mensagem de validação obrigatória
    expect(
      screen.getByText(/\* Por favor, informe uma justificativa para este item desmarcado/i),
    ).toBeInTheDocument();
    expect(confirmarPedidoComDivisaoDeItensBiblioteca).not.toHaveBeenCalled();

    // Clica na sugestão rápida "Sem estoque no fornecedor"
    const chipSemEstoque = screen.getByRole('button', { name: 'Sem estoque no fornecedor' });
    fireEvent.click(chipSemEstoque);

    // O input agora deve conter a justificativa
    const inputJust = screen.getByPlaceholderText(/Ou digite o motivo/i) as HTMLInputElement;
    expect(inputJust.value).toBe('Sem estoque no fornecedor');

    // Confirma com a justificativa preenchida
    fireEvent.click(btnSalvarModal);

    await waitFor(() => {
      expect(confirmarPedidoComDivisaoDeItensBiblioteca).toHaveBeenCalledWith(
        'pdf-com-dois-itens',
        ['grp-2'],
        expect.objectContaining({
          justificativasPorItem: expect.objectContaining({
            'grp-1': 'Sem estoque no fornecedor',
          }),
        }),
      );
      expect(navigateMock).toHaveBeenCalledWith('/cotacao/grupos', expect.any(Object));
    });
  });
});



