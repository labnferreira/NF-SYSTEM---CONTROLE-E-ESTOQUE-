import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import EstoqueCentral from './EstoqueCentral';
import * as supabaseResilience from '../utils/supabaseResilience';
import * as unidadesApi from '../utils/unidadesApi';

vi.mock('../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(),
  isTransientSupabaseError: vi.fn((err: unknown) => Boolean((err as { transient?: boolean })?.transient)),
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
    matrizSlug: 'laboratorio-teste',
  }),
}));

describe('EstoqueCentral - Resiliência contra carregamento infinito', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([]);
  });

  it('não carrega os itens automaticamente no /estoque-central e abre imediatamente com cache ao clicar em Buscar', () => {
    localStorage.setItem(
      'estoque-central-produtos:laboratorio-teste',
      JSON.stringify([
        {
          id: 'prod-1',
          codigo: 'COD-001',
          nome: 'Tubo EDTA 4ml',
          categoria: 'Coleta',
          lote: 'L123',
          localizacao: 'Prateleira A',
          qtdDisponivel: 42,
          qtdReservada: 0,
          validade: '2027-12-31',
          fornecedor: 'Fornecedor X',
          unidade: 'UN',
        },
      ]),
    );

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(() => new Promise(() => {}));

    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    // Antes de clicar em Buscar, os itens não são exibidos na lista, mas os totais já são computados
    expect(screen.getByText('Estoque Central')).toBeInTheDocument();
    expect(screen.queryByText(/Tubo EDTA 4ml/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Os itens do estoque ainda não foram carregados\./i)).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // Após clicar em Buscar, aparece instantaneamente com o produto em cache e badge de atualização
    expect(screen.getByText(/Tubo EDTA 4ml/i)).toBeInTheDocument();
    expect(screen.getByText(/Atualizando\.\.\./i)).toBeInTheDocument();
  });

  it('mostra banner de instabilidade quando /produtos falha por timeout após clicar em Buscar', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        throw Object.assign(new Error('Tempo limite esgotado'), { status: 408, transient: true });
      }
      return { data: {} };
    });

    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    expect(await screen.findByText(/Conexão instável com o Supabase\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tentar novamente/i })).toBeInTheDocument();
  });

  it('permite digitar filtros de classificação e grupos e arredonda o Total de Itens', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-1',
                codigo: 'COD-001',
                nome: 'Álcool 70%',
                classificacao: 'Higiene e Antissépticos',
                qtdDisponivel: 108279.93,
                qtdReservada: 0,
                unidade: 'UN',
                validade: '2028-12-31',
              },
              {
                id: 'prod-2',
                codigo: 'COD-002',
                nome: 'Luva Nitrílica',
                classificacao: 'EPI e Segurança',
                qtdDisponivel: 5,
                qtdReservada: 0,
                unidade: 'CX',
                validade: '2028-12-31',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      return { data: {} };
    });

    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    const inputClassificacao = screen.getByLabelText(/Selecionar classificação/i);
    const inputGrupos = screen.getByLabelText(/Selecionar grupos/i);
    expect(inputClassificacao.tagName).toBe('INPUT');
    expect(inputGrupos.tagName).toBe('INPUT');

    fireEvent.change(inputClassificacao, { target: { value: 'Higiene' } });
    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    expect(await screen.findByText('Álcool 70%')).toBeInTheDocument();
    expect(screen.getByText('108280')).toBeInTheDocument();

    // Apagar o texto do filtro sem clicar em Buscar não deve exibir o estoque inteiro
    fireEvent.change(inputClassificacao, { target: { value: '' } });
    expect(screen.getByText('Álcool 70%')).toBeInTheDocument();
    expect(screen.queryByText('Luva Nitrílica')).not.toBeInTheDocument();

    // Clicar em Limpar filtros limpa o campo e retorna ao estado inicial sem exibir a lista
    fireEvent.click(screen.getByRole('button', { name: /Limpar filtros/i }));
    expect(screen.queryByText('Álcool 70%')).not.toBeInTheDocument();
    expect(screen.getByText(/Os itens do estoque ainda não foram carregados\./i)).toBeInTheDocument();
  });
});
