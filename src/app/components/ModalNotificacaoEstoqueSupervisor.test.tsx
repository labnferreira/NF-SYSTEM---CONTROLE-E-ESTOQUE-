import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router';
import ModalNotificacaoEstoqueSupervisor from './ModalNotificacaoEstoqueSupervisor';
import { RelatorioEstoqueSupervisor, foiNotificacaoSupervisorVista } from '../utils/supervisorEstoqueAlerta';

const navigateMock = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

describe('ModalNotificacaoEstoqueSupervisor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  const relatorioMock: RelatorioEstoqueSupervisor = {
    totalGruposAbaixoDoMinimo: 2,
    temGruposParaComprar: true,
    gruposPorClassificacao: [
      {
        classificacao: 'Tubos de Coleta',
        totalNecessarioCompra: 15,
        grupos: [
          {
            id: 'grp-1',
            nome: 'Tubos EDTA 4ml',
            totalAtual: 5,
            estoqueMinimo: 20,
            unidade: 'CX',
            itensRelacionados: 2,
            status: 'baixo',
            categoria: 'Tubos de Coleta',
            classificacao: 'Tubos de Coleta',
            categorias: ['Tubos de Coleta'],
            qtdNecessariaCompra: 15,
          },
        ],
      },
      {
        classificacao: 'Agulhas e Seringas',
        totalNecessarioCompra: 10,
        grupos: [
          {
            id: 'grp-2',
            nome: 'Agulhas Descartáveis 25x7',
            totalAtual: 0,
            estoqueMinimo: 10,
            unidade: 'PCT',
            itensRelacionados: 1,
            status: 'zerado',
            categoria: 'Agulhas e Seringas',
            classificacao: 'Agulhas e Seringas',
            categorias: ['Agulhas e Seringas'],
            qtdNecessariaCompra: 10,
          },
        ],
      },
    ],
  };

  it('renderiza o modal com as classificações, grupos e detalhes de compra', () => {
    render(
      <MemoryRouter>
        <ModalNotificacaoEstoqueSupervisor
          open={true}
          onOpenChange={() => {}}
          relatorio={relatorioMock}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Grupos Abaixo do Mínimo em Cotação')).toBeInTheDocument();
    expect(screen.getByText('Supervisor de Vendas')).toBeInTheDocument();

    // Classificações exibidas
    expect(screen.getByText('Tubos de Coleta')).toBeInTheDocument();
    expect(screen.getByText('Agulhas e Seringas')).toBeInTheDocument();

    // Grupos exibidos
    expect(screen.getByText('Tubos EDTA 4ml')).toBeInTheDocument();
    expect(screen.getByText('Agulhas Descartáveis 25x7')).toBeInTheDocument();

    // Tags de status
    expect(screen.getByText('Abaixo do Mínimo')).toBeInTheDocument();
    expect(screen.getByText('Sem Estoque')).toBeInTheDocument();

    // Quantidades e Unidades
    expect(screen.getByText('5 CX')).toBeInTheDocument();
    expect(screen.getByText('20 CX')).toBeInTheDocument();
    expect(screen.getByText('+15 CX')).toBeInTheDocument();

    expect(screen.getByText('0 PCT')).toBeInTheDocument();
    expect(screen.getByText('10 PCT')).toBeInTheDocument();
    expect(screen.getByText('+10 PCT')).toBeInTheDocument();
  });

  it('navega para /cotacao e marca notificação como vista ao clicar em "Ir para Cotação"', () => {
    const onOpenChangeMock = vi.fn();
    render(
      <MemoryRouter>
        <ModalNotificacaoEstoqueSupervisor
          open={true}
          onOpenChange={onOpenChangeMock}
          relatorio={relatorioMock}
        />
      </MemoryRouter>,
    );

    const botaoIrCotacao = screen.getByRole('button', { name: /Ir para Cotação/i });
    fireEvent.click(botaoIrCotacao);

    expect(navigateMock).toHaveBeenCalledWith('/cotacao');
    expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    expect(foiNotificacaoSupervisorVista()).toBe(true);
  });

  it('fecha o modal e marca como vista ao clicar em "Fechar"', () => {
    const onOpenChangeMock = vi.fn();
    render(
      <MemoryRouter>
        <ModalNotificacaoEstoqueSupervisor
          open={true}
          onOpenChange={onOpenChangeMock}
          relatorio={relatorioMock}
        />
      </MemoryRouter>,
    );

    const botaoFechar = screen.getByRole('button', { name: 'Fechar' });
    fireEvent.click(botaoFechar);

    expect(onOpenChangeMock).toHaveBeenCalledWith(false);
    expect(foiNotificacaoSupervisorVista()).toBe(true);
  });
});
