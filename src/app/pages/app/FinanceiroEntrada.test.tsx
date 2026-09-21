import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinanceiroEntrada from './FinanceiroEntrada';

vi.mock('../../utils/financeiroApi', () => ({
  financeiroListarCatalogos: vi.fn().mockResolvedValue({
    custo: [],
    fonte_financeira: [],
    unidade: [],
    tipo: [],
    forma_pagamento: [],
  }),
  financeiroListarRegrasImportacao: vi.fn().mockResolvedValue([]),
  financeiroCriarDespesa: vi.fn().mockResolvedValue({}),
  financeiroCriarRegraImportacao: vi.fn().mockResolvedValue({}),
  financeiroIngestArquivo: vi.fn().mockResolvedValue({}),
  financeiroIngestTexto: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../services/contasPagarSupabaseService', () => ({
  sincronizarTodasContasPagasComDespesas: vi.fn().mockResolvedValue({ sincronizadas: 0 }),
}));

describe('FinanceiroEntrada', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exibe botão de voltar com seta para /app/financeiro e não exibe o botão Início nas abas', async () => {
    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    // Botão voltar com seta
    const voltarBtn = screen.getByTitle('Voltar ao Painel Financeiro');
    expect(voltarBtn).toBeInTheDocument();
    expect(voltarBtn).toHaveAttribute('href', '/app/financeiro');

    // Não deve conter a aba "Início" nem o botão "Ver listagem"
    expect(screen.queryByRole('link', { name: 'Início' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver listagem' })).not.toBeInTheDocument();

    // Deve conter as abas Nova despesa, Listagem, Configurações
    expect(screen.getByRole('link', { name: 'Nova despesa' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Listagem' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Configurações' })).toBeInTheDocument();
  });
});
