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

describe('EstoqueCentral - Registrar Saída com Envio a Unidade', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([
      { id: 'u1', slug: 'jatoba', nome: 'Jatobá', cidade: 'Patos' },
      { id: 'u2', slug: 'vista-serrana', nome: 'Vista Serrana', cidade: 'Vista Serrana' },
    ]);

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-1',
                codigo: 'TUB-001',
                nome: 'Tubo de Coleta EDTA',
                categoria: 'Coleta e Laboratório',
                classificacao: 'Tubos',
                qtdDisponivel: 50,
                qtdReservada: 0,
                unidade: 'UN',
                lote: 'LOTE123',
                validade: '2027-12-31',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path === '/estoque-configuracoes') {
        return { data: { configuracao: { itens: [], grupos: [], classificacoes: [] }, permissions: { canManageStock: true } } };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      if (path === '/estoque-unidade/jatoba') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-1',
                codigo: 'TUB-001',
                nome: 'Tubo de Coleta EDTA',
                qtdDisponivel: 10,
                unidade: 'UN',
                lote: 'LOTE123',
                validade: '2027-12-31',
              },
            ],
          },
        };
      }
      if (path === '/produtos/lote' || path === '/estoque-unidade/jatoba/lote') {
        return { data: { ok: true } };
      }
      return { data: {} };
    });
  });

  it('exibe o motivo Envio a Unidade e permite selecionar a unidade de destino para creditar o estoque', async () => {
    render(
      <MemoryRouter>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    // Aguarda carregar produtos
    expect(await screen.findByText('Tubo de Coleta EDTA')).toBeInTheDocument();

    // Clica no botão Registrar Saída
    const btnAbrirSaida = screen.getByRole('button', { name: /Registrar Saída/i });
    fireEvent.click(btnAbrirSaida);

    // Modal deve estar visível
    expect(await screen.findByText('Registrar Saída / Baixa de Estoque')).toBeInTheDocument();

    // Deve exibir os motivos, incluindo "Envio a Unidade"
    const btnEnvioUnidade = screen.getByRole('button', { name: /Envio a Unidade/i });
    expect(btnEnvioUnidade).toBeInTheDocument();

    // Clica no motivo Envio a Unidade
    fireEvent.click(btnEnvioUnidade);

    // Deve exibir o campo de seleção da Unidade de Destino
    expect(screen.getByText(/Unidade de Destino/i)).toBeInTheDocument();
    const selectUnidade = screen.getByDisplayValue('Selecione a unidade que receberá o material...');
    expect(selectUnidade).toBeInTheDocument();

    // Botão Confirmar Saída deve estar desabilitado enquanto não seleciona a unidade
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Saída/i });
    expect(btnConfirmar).toBeDisabled();

    // Seleciona a unidade Jatobá
    fireEvent.change(selectUnidade, { target: { value: 'jatoba' } });
    expect(btnConfirmar).not.toBeDisabled();

    // Altera a quantidade para 5
    const inputQtd = screen.getByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '5' } });

    // Clica em Confirmar Saída
    fireEvent.click(btnConfirmar);

    // Aguarda chamada de baixa no estoque central e crédito no estoque da unidade
    await waitFor(() => {
      expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
        '/produtos/lote',
        expect.objectContaining({
          method: 'POST',
        }),
        expect.anything(),
      );

      expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
        '/estoque-unidade/jatoba/lote',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"qtdDisponivel":15'),
        }),
        expect.anything(),
      );
    });
  });

  it('permite alternar entre dar saída por Quantidade Disponível (CX) ou por Unidade de Apresentação (UN)', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-2',
                codigo: 'AGU-002',
                nome: 'Agulha Descartável 25x7',
                categoria: 'Coleta e Laboratório',
                classificacao: 'Agulhas',
                qtdDisponivel: 10,
                qtdReservada: 0,
                unidade: 'CX',
                qtdPorApresentacao: 100,
                unidadesPorConteudo: 'UN',
                lote: 'AG100',
                validade: '2028-01-01',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path === '/estoque-configuracoes') {
        return { data: { configuracao: { itens: [], grupos: [], classificacoes: [] }, permissions: { canManageStock: true } } };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      if (path === '/produtos/lote') {
        return { data: { ok: true } };
      }
      return { data: {} };
    });

    render(
      <MemoryRouter>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Agulha Descartável 25x7')).toBeInTheDocument();

    const btnAbrirSaida = screen.getByRole('button', { name: /Registrar Saída/i });
    fireEvent.click(btnAbrirSaida);

    expect(await screen.findByText('Registrar Saída / Baixa de Estoque')).toBeInTheDocument();

    // Deve exibir o seletor de modo de baixa: Qtd Disponível (CX) e Apresentação (UN)
    const btnModoDisponivel = screen.getByRole('button', { name: /Qtd Disponível \(CX\)/i });
    const btnModoApresentacao = screen.getByRole('button', { name: /Apresentação \(UN\)/i });
    expect(btnModoDisponivel).toBeInTheDocument();
    expect(btnModoApresentacao).toBeInTheDocument();

    // No modo padrão (disponível / embalagem), o limite é 10 CX
    expect(screen.getAllByText(/Disponível:/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/10 CX/i).length).toBeGreaterThan(0);

    // Muda para modo Apresentação (UN)
    fireEvent.click(btnModoApresentacao);
    expect(screen.getAllByText(/1000 UN/i).length).toBeGreaterThan(0);

    // Informa saída de 250 UN
    const inputQtd = screen.getByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '250' } });

    // Saldo restante deve ser 750 UN
    expect(screen.getByText('750')).toBeInTheDocument();

    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Saída/i });
    fireEvent.click(btnConfirmar);

    // Aguarda chamada de baixa no estoque central com novaQtdDisponivel = 7.5
    await waitFor(() => {
      expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
        '/produtos/lote',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"qtdDisponivel":7.5'),
        }),
        expect.anything(),
      );
    });
  });
});

