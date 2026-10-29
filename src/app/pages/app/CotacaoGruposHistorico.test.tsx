import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoGruposHistorico from './CotacaoGruposHistorico';
import type { CotacaoFinalPdfItem, CotacaoPdfBibliotecaItem } from '../../types/cotacao';

const navigateMock = vi.fn();

const itemPadraoMock: CotacaoPdfBibliotecaItem = {
  id: 'pdf-realizado-1',
  nome: 'Cotação Luvas Pedido Feito',
  subgrupo: {
    id: 'sub-1',
    nome: 'Subgrupo Cirúrgico',
    grupos: [
      {
        id: 'grp-1',
        nome: 'Luva de Procedimento Cirúrgica',
        estoqueMinimo: 10,
        totalAtual: 2,
        quantidadeSolicitada: 50,
        unidade: 'CX',
        itensRelacionados: 1,
        status: 'baixo',
      },
    ],
  },
  config: {
    titulo: 'Cotação',
    numeroCotacao: '042',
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
  status: 'pedido_realizado',
  pedidoRealizadoEm: '2026-09-04T10:00:00.000Z',
  pedidoRealizadoPor: 'Carlos Comprador',
  createdAt: '2026-09-04T08:00:00.000Z',
  updatedAt: '2026-09-04T10:00:00.000Z',
};

const mockItensBiblioteca: CotacaoPdfBibliotecaItem[] = [{ ...itemPadraoMock }];
const mockCotacoesFinais: CotacaoFinalPdfItem[] = [];

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useLocation: () => ({ state: null }),
  };
});

vi.mock('../../utils/cotacaoFinalPdfs', () => ({
  listarCotacaoFinalPdfs: vi.fn(() => mockCotacoesFinais),
  removerCotacaoFinalPdf: vi.fn(),
}));

vi.mock('../../utils/cotacaoPdfBiblioteca', () => ({
  listarCotacaoPdfBiblioteca: vi.fn(() => [...mockItensBiblioteca]),
  removerCotacaoPdfBiblioteca: vi.fn(),
  confirmarPedidoRealizadoBiblioteca: vi.fn((id, opcoes) => {
    const item = mockItensBiblioteca.find((i) => i.id === id);
    if (item && opcoes?.desfazer) {
      item.status = 'pendente';
    }
    return item;
  }),
  marcarPedidoRecebidoBiblioteca: vi.fn((id, opcoes) => {
    const item = mockItensBiblioteca.find((i) => i.id === id);
    if (item) {
      item.status = opcoes?.desfazer ? 'pedido_realizado' : 'pedido_recebido';
      if (!opcoes?.desfazer) {
        item.pedidoRecebidoEm = '2026-09-05T12:00:00.000Z';
        item.pedidoRecebidoPor = 'Estoquista João';
      }
    }
    return item;
  }),
}));

describe('CotacaoGruposHistorico - Abas de Pedidos Realizados e Recebidos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockItensBiblioteca.splice(0, mockItensBiblioteca.length, { ...itemPadraoMock });
  });

  it('exibe as abas de filtro e lista a cotação na aba Pedidos Realizados por padrão', async () => {
    render(
      <MemoryRouter>
        <CotacaoGruposHistorico />
      </MemoryRouter>,
    );

    // Deve exibir as abas
    expect(screen.getByRole('button', { name: /Pedidos Realizados/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pedidos Recebidos/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Todos/i })).toBeInTheDocument();

    // Não deve haver botão de expandir todas ou recolher todas
    expect(screen.queryByRole('button', { name: /expandir todas|recolher todas/i })).not.toBeInTheDocument();

    // Na aba padrão (Pedidos Realizados), a cotação aparece
    expect(screen.getByText('Cotação Luvas Pedido Feito')).toBeInTheDocument();

    // Cotação inicia recolhida por padrão (itens não visíveis inicialmente)
    expect(screen.queryByText('Luva de Procedimento Cirúrgica')).not.toBeInTheDocument();

    // Ao clicar em "Ver itens", os itens são expandidos
    const btnVerItens = screen.getByRole('button', { name: /Ver itens/i });
    fireEvent.click(btnVerItens);
    expect(screen.getAllByText('Luva de Procedimento Cirúrgica')[0]).toBeInTheDocument();

    // Botão de marcar pedido recebido está visível
    expect(screen.getByRole('button', { name: /como pedido recebido/i })).toBeInTheDocument();
  });

  it('permite alterar de Pedido Realizado para Pedido Recebido diretamente no Histórico', async () => {
    render(
      <MemoryRouter>
        <CotacaoGruposHistorico />
      </MemoryRouter>,
    );

    const btnMarcarRecebido = screen.getByRole('button', { name: /como pedido recebido/i });
    fireEvent.click(btnMarcarRecebido);

    // Feedback de sucesso
    expect(await screen.findByText(/marcado como Recebido com sucesso/i)).toBeInTheDocument();

    // Clica na aba Pedidos Recebidos
    const abaRecebidos = screen.getByRole('button', { name: /Pedidos Recebidos/i });
    fireEvent.click(abaRecebidos);

    // Agora deve aparecer na aba Pedidos Recebidos com o botão de reverter
    expect(await screen.findByText('Cotação Luvas Pedido Feito')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reverter para Pedido Realizado/i })).toBeInTheDocument();
  });

  it('permite desfazer o pedido para que retorne para a Pré-visualização', async () => {
    render(
      <MemoryRouter>
        <CotacaoGruposHistorico />
      </MemoryRouter>,
    );

    const btnDesfazer = screen.getByRole('button', { name: /Desfazer pedido/i });
    fireEvent.click(btnDesfazer);

    // Feedback informando que retornou para pendente na pré-visualização
    expect(await screen.findByText(/retornado para pendente na Pré-visualização/i)).toBeInTheDocument();
  });
});
