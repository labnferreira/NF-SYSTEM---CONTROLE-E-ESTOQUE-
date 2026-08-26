import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EstoqueConfiguracoesTab from './EstoqueConfiguracoesTab';

const listarConfiguracoesEstoqueMock = vi.fn();
const salvarConfiguracoesEstoqueMock = vi.fn();

vi.mock('../utils/estoqueConfiguracoesApi', () => ({
  listarConfiguracoesEstoque: () => listarConfiguracoesEstoqueMock(),
  salvarConfiguracoesEstoque: (...args: unknown[]) => salvarConfiguracoesEstoqueMock(...args),
}));

vi.mock('../utils/supabaseResilience', () => ({
  reportDebug: vi.fn(),
}));

describe('EstoqueConfiguracoesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exibe a quantidade de itens vinculados a cada grupo personalizado', async () => {
    listarConfiguracoesEstoqueMock.mockResolvedValue({
      configuracao: {
        matrizSlug: 'matriz-teste',
        classificacoes: ['Tubos', 'Reagentes'],
        grupos: [
          {
            id: 'grupo-tubos',
            nome: 'Tubos Citrato 3.2%',
            classificacao: 'Tubos',
            estoqueMinimo: 10,
          },
          {
            id: 'grupo-luvas',
            nome: 'Luvas de Procedimento',
            classificacao: 'Descartáveis',
            estoqueMinimo: 5,
          },
          {
            id: 'grupo-vazio',
            nome: 'Grupo Sem Itens',
            classificacao: 'Geral',
            estoqueMinimo: 0,
          },
        ],
        itens: [
          {
            id: 'item-1',
            codigo: 'TUB-001',
            produto: 'Tubo Citrato Azul',
            classificacao: 'Tubos',
            grupoId: 'grupo-tubos',
          },
        ],
      },
      permissions: {
        canManageStock: true,
      },
    });

    const produtosBase = [
      {
        codigo: 'TUB-001',
        nome: 'Tubo Citrato Azul 3.2%',
        classificacao: 'Tubos',
        unidade: 'CX',
        categoria: 'Coleta',
        fornecedor: 'Fornecedor A',
        localizacao: 'A1',
        qtdDisponivel: 50,
      },
      {
        codigo: 'LUV-001',
        nome: 'Luva Latex M',
        classificacao: 'Descartáveis',
        unidade: 'CX',
        categoria: 'EPI',
        fornecedor: 'Fornecedor B',
        localizacao: 'B2',
        qtdDisponivel: 20,
        grupoId: 'grupo-luvas',
      },
      {
        codigo: 'LUV-002',
        nome: 'Luva Latex G',
        classificacao: 'Descartáveis',
        unidade: 'CX',
        categoria: 'EPI',
        fornecedor: 'Fornecedor B',
        localizacao: 'B2',
        qtdDisponivel: 15,
        nfeDetails: {
          grupoId: 'grupo-luvas',
        },
      },
    ];

    render(
      <EstoqueConfiguracoesTab
        produtosBase={produtosBase as any}
        canManageStock={true}
      />,
    );

    expect(await screen.findByText('Tubos Citrato 3.2%')).toBeInTheDocument();
    expect(screen.getByText('Luvas de Procedimento')).toBeInTheDocument();
    expect(screen.getByText('Grupo Sem Itens')).toBeInTheDocument();

    // Tubos: 1 item vinculado
    expect(screen.getByText('1 item vinculado')).toBeInTheDocument();

    // Luvas: 2 itens vinculados
    expect(screen.getByText('2 itens vinculados')).toBeInTheDocument();

    // Grupo vazio: 0 itens vinculados
    expect(screen.getByText('0 itens vinculados')).toBeInTheDocument();
  });
});
