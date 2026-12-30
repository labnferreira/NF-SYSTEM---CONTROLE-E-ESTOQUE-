import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoTabsNav from './CotacaoTabsNav';

const navigateMock = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

describe('CotacaoTabsNav', () => {
  beforeEach(() => {
    navigateMock.mockReset();
  });

  it('exibe os botões principais sem números de etapa e sem setas ">" entre eles', () => {
    const { container } = render(<CotacaoTabsNav value="lista" />);

    const btnCotacao = screen.getByRole('button', { name: 'Cotação' });
    const btnPreVisualizacao = screen.getByRole('button', { name: 'Pré-visualização' });
    const btnPedidos = screen.getByRole('button', { name: 'Pedidos' });

    expect(btnCotacao.textContent).toBe('Cotação');
    expect(btnPreVisualizacao.textContent).toBe('Pré-visualização');
    expect(btnPedidos.textContent).toBe('Pedidos');

    expect(screen.queryByText('1')).toBeNull();
    expect(screen.queryByText('2')).toBeNull();
    expect(screen.queryByText('3')).toBeNull();

    // Não deve haver separador ">" (M9 5l7 7-7 7) entre os botões principais
    const chevronPaths = container.querySelectorAll('path[d="M9 5l7 7-7 7"]');
    expect(chevronPaths.length).toBe(0);
  });

  it('navega corretamente ao clicar nos botões principais', () => {
    render(<CotacaoTabsNav value="final" />);

    fireEvent.click(screen.getByRole('button', { name: 'Cotação' }));
    expect(navigateMock).toHaveBeenCalledWith('/cotacao');

    fireEvent.click(screen.getByRole('button', { name: 'Pré-visualização' }));
    expect(navigateMock).toHaveBeenCalledWith('/cotacao/pdfs');

    fireEvent.click(screen.getByRole('button', { name: 'Pedidos' }));
    expect(navigateMock).toHaveBeenCalledWith('/cotacao/final');
  });
});
