import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import EstoqueCentral from './EstoqueCentral';
import * as supabaseResilience from '../utils/supabaseResilience';
import * as unidadesApi from '../utils/unidadesApi';

vi.mock('../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(),
  isTransientSupabaseError: vi.fn(() => false),
  pingSupabaseHealth: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('../utils/unidadesApi', () => ({
  listarUnidades: vi.fn(),
}));

vi.mock('../utils/session', () => ({
  getSession: () => ({
    token: 'fake-token',
    role: 'gestor',
    name: 'Gestor Teste',
    email: 'gestor@lab.com',
  }),
}));

describe('EstoqueCentral - Localização de Produtos por Palavras-Chave de Grupos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([
      { id: 'u1', slug: 'jatoba', nome: 'Jatobá', cidade: 'Patos' },
    ]);

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-alcool',
                codigo: 'ALC-70',
                nome: 'Solução Hidroalcoólica',
                categoria: 'Geral',
                classificacao: 'Higiene',
                grupoId: 'grp-antisseptico',
                qtdDisponivel: 30,
                qtdReservada: 0,
                unidade: 'FRASCO',
                lote: 'LT-01',
                validade: '2028-12-31',
              },
              {
                id: 'prod-luva',
                codigo: 'LUV-01',
                nome: 'Item de Borracha',
                categoria: 'Geral',
                classificacao: 'Descartáveis',
                grupoId: 'grp-luvas',
                qtdDisponivel: 100,
                qtdReservada: 0,
                unidade: 'CX',
                lote: 'LT-02',
                validade: '2028-12-31',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      if (path === '/estoque-configuracoes') {
        return {
          data: {
            configuracao: {
              grupos: [
                {
                  id: 'grp-antisseptico',
                  nome: 'Álcool e Antissépticos',
                  classificacao: 'Higiene',
                  palavrasChave: ['antisséptico', 'higienização', 'desinfecção'],
                },
                {
                  id: 'grp-luvas',
                  nome: 'EPIs de Proteção',
                  classificacao: 'Descartáveis',
                  palavrasChave: ['nitrílica', 'látex', 'procedimento'],
                },
              ],
              itens: [
                {
                  itemKey: 'ALC-70__solucao-hidroalcoolica',
                  codigo: 'ALC-70',
                  nome: 'Solução Hidroalcoólica',
                  grupoId: 'grp-antisseptico',
                },
                {
                  itemKey: 'LUV-01__item-de-borracha',
                  codigo: 'LUV-01',
                  nome: 'Item de Borracha',
                  grupoId: 'grp-luvas',
                },
              ],
              classificacoes: ['Higiene', 'Descartáveis'],
            },
            permissions: { canManageStock: true },
          },
        };
      }
      return { data: {} };
    });
  });

  it('localiza o produto na listagem geral de estoque pela palavra-chave do grupo', async () => {
    render(
      <MemoryRouter>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // Espera os produtos serem renderizados
    await waitFor(() => {
      expect(screen.getByText('Solução Hidroalcoólica')).toBeInTheDocument();
      expect(screen.getByText('Item de Borracha')).toBeInTheDocument();
    });

    // Encontra o input de busca da tabela de estoque
    const inputsBusca = screen.getAllByPlaceholderText(/Buscar por nome, código ou palavras-chave|Buscar por nome ou código/i);
    const inputBusca = inputsBusca[0];

    // Pesquisa pela palavra-chave "antisséptico" e clica em Buscar
    fireEvent.change(inputBusca, { target: { value: 'antisséptico' } });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // "Solução Hidroalcoólica" deve permanecer visível
    expect(await screen.findByText('Solução Hidroalcoólica')).toBeInTheDocument();

    // "Item de Borracha" deve ter sido filtrado e não aparecer
    expect(screen.queryByText('Item de Borracha')).not.toBeInTheDocument();

    // Pesquisa pela palavra-chave "nitrilica" (sem acento, grupo de luvas) e clica em Buscar
    fireEvent.change(inputBusca, { target: { value: 'nitrilica' } });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    expect(await screen.findByText('Item de Borracha')).toBeInTheDocument();
    expect(screen.queryByText('Solução Hidroalcoólica')).not.toBeInTheDocument();
  });

  it('localiza o produto no modal de Registrar Saída pela palavra-chave do grupo', async () => {
    render(
      <MemoryRouter>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    expect(await screen.findByText('Solução Hidroalcoólica')).toBeInTheDocument();

    const botaoSaida = screen.getByRole('button', { name: /Registrar Saída/i });
    fireEvent.click(botaoSaida);

    expect(await screen.findByText('Registrar Saída / Baixa de Estoque')).toBeInTheDocument();

    const inputProdutoSaida = screen.getByPlaceholderText(/Digite o nome, código ou lote para pesquisar produto.../i);

    fireEvent.focus(inputProdutoSaida);
    fireEvent.change(inputProdutoSaida, { target: { value: 'desinfecção' } });

    await waitFor(() => {
      const prods = screen.getAllByText('Solução Hidroalcoólica');
      expect(prods.length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText(/Álcool e Antissépticos/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('localiza o produto cujo nome coincide com o grupo mesmo sem grupoId explícito ao buscar pela palavra-chave', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-acetico',
                codigo: 'ACET-01',
                nome: 'Ácido Acético',
                categoria: 'Reagentes',
                classificacao: 'Bioquímica',
                // sem grupoId explícito!
                qtdDisponivel: 15,
                qtdReservada: 0,
                unidade: 'FRASCO',
                lote: 'LT-ACET',
                validade: '2028-12-31',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      if (path === '/estoque-configuracoes') {
        return {
          data: {
            configuracao: {
              grupos: [
                {
                  id: 'grp-acetico',
                  nome: 'Ácido Acético',
                  classificacao: 'Bioquímica',
                  estoqueMinimo: 1,
                  palavrasChave: ['abacate'],
                },
              ],
            },
          },
        };
      }
      return { data: {} };
    });

    render(
      <MemoryRouter>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    expect(await screen.findByText('Ácido Acético')).toBeInTheDocument();

    const inputsBusca = screen.getAllByPlaceholderText(/Buscar por nome, código ou palavras-chave|Buscar por nome ou código/i);
    const inputBusca = inputsBusca[0];
    fireEvent.change(inputBusca, { target: { value: 'abacate' } });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    await waitFor(() => {
      expect(screen.getByText('Ácido Acético')).toBeInTheDocument();
    });
  });
});

