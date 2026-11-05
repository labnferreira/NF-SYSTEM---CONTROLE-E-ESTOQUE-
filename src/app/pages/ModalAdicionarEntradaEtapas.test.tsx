import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ModalAdicionarEntrada from './ModalAdicionarEntrada';

describe('ModalAdicionarEntrada - Estrutura de 4 Sessões', () => {
  const defaultProps = {
    modal: 'leitura-codigo',
    setModal: vi.fn(),
    produtos: [],
    produtosLeitura: [],
    setProdutosLeitura: vi.fn(),
    gruposPersonalizadosDisponiveis: [
      { id: 'gp-1', nome: 'Material Hospitalar', classificacao: 'Descartáveis' },
    ],
    canManageStock: true,
    BarcodeScanner: () => <div data-testid="barcode-scanner-mock">Scanner Mock</div>,
  };

  it('exibe exatamente 4 etapas no stepper e não exibe a sessão de Pedido Vinculado', () => {
    let etapaAtual = 1;
    const setEtapa = vi.fn((nova) => {
      if (typeof nova === 'function') {
        etapaAtual = nova(etapaAtual);
      } else {
        etapaAtual = nova;
      }
    });

    const { rerender } = render(
      <ModalAdicionarEntrada
        {...defaultProps}
        etapaModalAdicionarProduto={1}
        setEtapaModalAdicionarProduto={setEtapa}
      />
    );

    // 1. Não deve haver "Pedido Vinculado" nem a etapa de seleção de pedidos
    expect(screen.queryByText(/1\. Pedido Vinculado/i)).toBeNull();
    expect(screen.queryByText(/Selecione o pedido para vincular esta entrada/i)).toBeNull();
    expect(screen.queryByText(/Conferir automaticamente/i)).toBeNull();

    // 2. Os 4 passos devem estar presentes no cabeçalho/stepper
    expect(screen.getByText('XML')).toBeInTheDocument();
    expect(screen.getByText('Importar arquivo')).toBeInTheDocument();

    expect(screen.getByText('Produtos')).toBeInTheDocument();
    expect(screen.getByText('Conferir itens')).toBeInTheDocument();

    expect(screen.getByText('Conferência')).toBeInTheDocument();
    expect(screen.getByText('Validar e ajustar')).toBeInTheDocument();

    expect(screen.getByText('Finalizar')).toBeInTheDocument();
    expect(screen.getByText('Concluir entrada')).toBeInTheDocument();

    // O step "Pedido" não deve existir no stepper
    expect(screen.queryByText('Vincular pedido')).toBeNull();

    // 3. Na etapa 1 (XML), exibe "1. Importação da NF-e (XML)"
    expect(screen.getByText(/1\. Importação da NF-e \(XML\)/i)).toBeInTheDocument();

    // 4. Botão de avanço da etapa 1 deve ser "Continuar para Produtos"
    expect(screen.getByRole('button', { name: /Continuar para Produtos/i })).toBeInTheDocument();

    // 5. Testando etapa 2 (Produtos)
    rerender(
      <ModalAdicionarEntrada
        {...defaultProps}
        etapaModalAdicionarProduto={2}
        setEtapaModalAdicionarProduto={setEtapa}
      />
    );
    expect(screen.getByRole('button', { name: /Continuar para Conferência/i })).toBeInTheDocument();

    // 6. Testando etapa 3 (Conferência)
    rerender(
      <ModalAdicionarEntrada
        {...defaultProps}
        etapaModalAdicionarProduto={3}
        setEtapaModalAdicionarProduto={setEtapa}
      />
    );
    expect(screen.getByText(/3\. Resumo da conferência/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continuar para Finalizar/i })).toBeInTheDocument();

    // 7. Testando etapa 4 (Finalizar)
    rerender(
      <ModalAdicionarEntrada
        {...defaultProps}
        etapaModalAdicionarProduto={4}
        setEtapaModalAdicionarProduto={setEtapa}
      />
    );
    expect(screen.getByText(/4\. Resumo simplificado da entrada/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Concluir Entrada no Estoque/i })).toBeInTheDocument();
  });
});

