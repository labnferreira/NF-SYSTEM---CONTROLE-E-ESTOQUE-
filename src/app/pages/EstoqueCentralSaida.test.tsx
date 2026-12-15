import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  afterEach(() => {
    cleanup();
  });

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

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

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

    // Botão Verificar e Conferir Lista deve estar desabilitado enquanto não seleciona a unidade
    const btnVerificar = screen.getByRole('button', { name: /Verificar e Conferir/i });
    expect(btnVerificar).toBeDisabled();

    // Seleciona a unidade Jatobá
    fireEvent.change(selectUnidade, { target: { value: 'jatoba' } });
    expect(btnVerificar).not.toBeDisabled();

    // Altera a quantidade para 5
    const inputQtd = screen.getByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '5' } });

    // Clica em Verificar e Conferir no primeiro momento
    fireEvent.click(btnVerificar);

    // Na conferência, clica em Confirmar Saída
    const btnConfirmar = await screen.findByRole('button', { name: /Confirmar Saída/i });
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

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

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

    // Clica em Verificar e Conferir no primeiro momento
    const btnVerificar = screen.getByRole('button', { name: /Verificar e Conferir/i });
    fireEvent.click(btnVerificar);

    // Na conferência, clica em Confirmar Saída
    const btnConfirmar = await screen.findByRole('button', { name: /Confirmar Saída/i });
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

  it('permite selecionar múltiplos produtos, ajustar quantidades, conferir na etapa de revisão e dar saída em tudo de uma vez', async () => {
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
              {
                id: 'prod-2',
                codigo: 'ALC-002',
                nome: 'Álcool 70% 1L',
                categoria: 'Desinfecção',
                classificacao: 'Antissépticos',
                qtdDisponivel: 20,
                qtdReservada: 0,
                unidade: 'FR',
                lote: 'ALC777',
                validade: '2028-06-30',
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

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // Aguarda carregar ambos os produtos na tabela
    expect(await screen.findByText('Tubo de Coleta EDTA')).toBeInTheDocument();
    expect(await screen.findByText('Álcool 70% 1L')).toBeInTheDocument();

    // Abre o modal Registrar Saída
    const btnAbrirSaida = screen.getByRole('button', { name: /Registrar Saída/i });
    fireEvent.click(btnAbrirSaida);

    expect(await screen.findByText('Registrar Saída / Baixa de Estoque')).toBeInTheDocument();

    // 1. O produto selecionado por ordem alfabética é Álcool 70% 1L (Saldo: 20 FR)
    // Configura quantidade 5 para o Álcool e adiciona à lista
    const inputQtd = screen.getByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '5' } });

    const btnAdicionarLista = screen.getByRole('button', { name: /\+ Adicionar à Lista/i });
    fireEvent.click(btnAdicionarLista);

    // Deve exibir na lista de produtos adicionados
    expect(await screen.findByText('Produtos Selecionados para Saída')).toBeInTheDocument();
    expect(screen.getByText(/Saldo: 20/i)).toBeInTheDocument();

    // 2. Pesquisa e seleciona o segundo produto (Tubo de Coleta EDTA)
    const inputPesquisa = screen.getByPlaceholderText(/Digite o nome, código ou lote para pesquisar produto.../i);
    fireEvent.focus(inputPesquisa);
    fireEvent.change(inputPesquisa, { target: { value: 'Tubo' } });

    // Clica no produto no dropdown
    const opcaoTubo = await screen.findByText('TUB-001');
    fireEvent.click(opcaoTubo);

    // Define quantidade 10 para o Tubo
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Adicionar à Lista/i }));

    // Agora a lista deve conter ambos os produtos
    expect(screen.getByText(/Saldo: 50/i)).toBeInTheDocument();
    expect(screen.getByText(/Total: 15 unidades/i)).toBeInTheDocument();

    // 3. Clica para verificar e conferir a lista no rodapé
    const btnConferir = screen.getByRole('button', { name: /Verificar e Conferir Lista/i });
    fireEvent.click(btnConferir);

    // Deve abrir a etapa de conferência
    expect(screen.getByText(/Conferência de Saída \(2 produtos\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Verifique os produtos e os saldos resultantes/i)).toBeInTheDocument();
    expect(screen.getByText(/Lista de Itens a Baixar \(2\)/i)).toBeInTheDocument();

    // 4. Confirma a saída de todos os itens de uma vez
    const btnConfirmarTudo = screen.getByRole('button', { name: /Confirmar Saída/i });
    fireEvent.click(btnConfirmarTudo);

    // Aguarda requisição única em lote ao endpoint /produtos/lote contendo ambos os produtos atualizados
    await waitFor(() => {
      expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
        '/produtos/lote',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"qtdDisponivel":40'), // 50 - 10 = 40
        }),
        expect.anything(),
      );
      expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
        '/produtos/lote',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"qtdDisponivel":15'), // 20 - 5 = 15
        }),
        expect.anything(),
      );
    });

    // 5. Comprovante consolidado de saída deve ser exibido com os 2 itens
    expect(await screen.findByText('Saída Registrada com Sucesso!')).toBeInTheDocument();
    expect(screen.getByText(/Itens Baixados nesta operação \(2\)/i)).toBeInTheDocument();
  });

  it('ao enviar para unidade, envia apenas os itens creditados sanitizados sem incluir itens legados inválidos da unidade', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: 'prod-1',
                codigo: 'VP4081',
                nome: 'VACUTUBE EDTA K3 - 4ML C/100 (PLASTICO) - BIOCON',
                categoria: 'Coleta e Laboratório',
                classificacao: 'Tubos',
                qtdDisponivel: 134,
                qtdReservada: 0,
                qtdMinima: -1,
                qtdPorApresentacao: '100 UN',
                unidade: 'UN',
                lote: '74668',
                validade: '2028-04-30',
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
                id: 'legado-invalido',
                codigo: 'OLD-1',
                nome: 'Item Legado Negativo',
                qtdDisponivel: -5,
                unidade: 'UN',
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

    render(
      <MemoryRouter>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));
    expect(await screen.findByText(/VACUTUBE EDTA K3/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Registrar Saída/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Envio a Unidade/i }));

    const selectUnidade = screen.getByDisplayValue('Selecione a unidade que receberá o material...');
    fireEvent.change(selectUnidade, { target: { value: 'jatoba' } });

    const inputQtd = screen.getByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '50' } });

    fireEvent.click(screen.getByRole('button', { name: /Verificar e Conferir/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirmar Saída/i }));

    await waitFor(() => {
      const loteCall = vi
        .mocked(supabaseResilience.fetchSupabaseJson)
        .mock.calls.find(([p]) => p === '/estoque-unidade/jatoba/lote');
      expect(loteCall).toBeDefined();
      const parsedBody = JSON.parse(String((loteCall![1] as any)?.body || '{}'));
      expect(parsedBody.produtos).toHaveLength(1);
      expect(parsedBody.produtos[0].id).toBe('prod-1');
      expect(parsedBody.produtos[0].qtdDisponivel).toBe(50);
      expect(parsedBody.produtos[0].qtdMinima).toBeUndefined();
      expect(parsedBody.produtos[0].qtdPorApresentacao).toBeUndefined();
    });

    expect(await screen.findByText('Saída Registrada com Sucesso!')).toBeInTheDocument();
  });
});


