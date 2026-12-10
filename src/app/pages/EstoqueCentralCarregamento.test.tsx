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

  it('abre imediatamente com cache local sem travar no spinner enquanto o servidor demora', () => {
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
          unidade: 'CX',
        },
      ]),
    );

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(() => new Promise(() => {}));

    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    // Tela já aparece instantaneamente com o produto em cache e badge discreta de atualização
    expect(screen.getByText('Estoque Central')).toBeInTheDocument();
    expect(screen.getByText(/Tubo EDTA 4ml/i)).toBeInTheDocument();
    expect(screen.getByText(/Atualizando\.\.\./i)).toBeInTheDocument();
  });

  it('sai do spinner e mostra banner de instabilidade quando /produtos falha por timeout', async () => {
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

    expect(await screen.findByText(/Conexão instável com o Supabase\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tentar novamente/i })).toBeInTheDocument();
  });

  it('permite abrir o estoque imediatamente mesmo sem cache enquanto a rede ainda responde', () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(() => new Promise(() => {}));

    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    const btnAbrirAgora = screen.getByRole('button', { name: /Abrir estoque agora/i });
    fireEvent.click(btnAbrirAgora);

    expect(screen.getByText('Estoque Central')).toBeInTheDocument();
  });
});
