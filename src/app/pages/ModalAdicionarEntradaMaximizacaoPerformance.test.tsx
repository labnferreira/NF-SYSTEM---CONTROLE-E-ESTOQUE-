import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ModalAdicionarEntrada from './ModalAdicionarEntrada';

describe('ModalAdicionarEntrada - Maximização e Performance', () => {
  const defaultProps = {
    modal: 'leitura-codigo',
    setModal: vi.fn(),
    produtos: [],
    produtosLeitura: [
      {
        codigo: 'PROD-001',
        cProd: 'PROD-001',
        nome: 'Agulha Descartável 25x7',
        xProd: 'Agulha Descartável 25x7',
        quantidade: 10,
        qtdPorApresentacao: 1,
        unidadesPorConteudo: 'UN',
        unidade: 'UN',
        lote: 'LOTE123',
        validade: '31/12/2027',
        valorUnitario: 0.5,
        valorTotal: 5.0,
      },
    ],
    setProdutosLeitura: vi.fn(),
    gruposPersonalizadosDisponiveis: [
      { id: 'gp-1', nome: 'Material Hospitalar', classificacao: 'Descartáveis' },
    ],
    canManageStock: true,
    BarcodeScanner: () => <div>Scanner Mock</div>,
  };

  it('inicia maximizado por padrão e permite alternar entre Restaurar e Maximizar', () => {
    render(
      <ModalAdicionarEntrada
        {...defaultProps}
        etapaModalAdicionarProduto={2}
        setEtapaModalAdicionarProduto={vi.fn()}
      />
    );

    // O modal deve iniciar com o badge ou botão indicando estado Maximizado
    const btnRestaurar = screen.getByRole('button', { name: /Restaurar/i });
    expect(btnRestaurar).toBeInTheDocument();
    expect(screen.getByText('Maximizado')).toBeInTheDocument();

    // Ao clicar em Restaurar, alterna para o botão Maximizar
    fireEvent.click(btnRestaurar);
    const btnMaximizar = screen.getByRole('button', { name: /Maximizar/i });
    expect(btnMaximizar).toBeInTheDocument();
    expect(screen.queryByText('Maximizado')).toBeNull();

    // Ao clicar novamente em Maximizar, volta a ficar Maximizado
    fireEvent.click(btnMaximizar);
    expect(screen.getByRole('button', { name: /Restaurar/i })).toBeInTheDocument();
  });

  it('permite digitação fluida nos campos da tabela e realiza commit imediato no blur', () => {
    const mockSetProdutos = vi.fn();

    render(
      <ModalAdicionarEntrada
        {...defaultProps}
        setProdutosLeitura={mockSetProdutos}
        etapaModalAdicionarProduto={2}
        setEtapaModalAdicionarProduto={vi.fn()}
      />
    );

    const inputNome = screen.getByDisplayValue('Agulha Descartável 25x7');
    expect(inputNome).toBeInTheDocument();

    // Usuário digita algo novo
    fireEvent.change(inputNome, { target: { value: 'Agulha Descartável 25x7 Premium' } });

    // O valor do input local é atualizado instantaneamente sem delay
    expect(inputNome).toHaveValue('Agulha Descartável 25x7 Premium');

    // Ao dar onBlur, comita imediatamente para o estado do pai
    fireEvent.blur(inputNome);
    expect(mockSetProdutos).toHaveBeenCalled();
  });
});

