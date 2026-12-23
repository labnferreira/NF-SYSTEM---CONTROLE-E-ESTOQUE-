import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import Separacao from './Separacao';

vi.mock('../components/ui/use-mobile', () => ({
  useIsMobile: () => false,
}));

vi.mock('../utils/session', () => ({
  getSession: () => ({ nome: 'Gestor', email: 'gestor@lab.com', role: 'gestor' }),
}));

vi.mock('../utils/requestAuth', () => ({
  buildAuthHeaders: () => ({ 'x-test-auth': '1' }),
}));

describe('Separacao - Seleção de múltiplos produtos/lotes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('permite selecionar múltiplos produtos/lotes para atingir o total solicitado e exibe o total consolidado', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/solicitacoes/sol-1') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          json: async () => ({
            solicitacao: {
              id: 'sol-1',
              unidadeSlug: 'jatoba',
              unidadeNome: 'Jatobá',
              criadaEm: '2026-12-22T08:00:00.000Z',
              status: 'Aprovada',
              itens: [
                {
                  id: 'it-1',
                  produto: 'Tubo Urina com ácido bórico',
                  codigo: 'grupo:grp-urina',
                  unidade: 'UN',
                  quantidade: 30,
                },
              ],
            },
          }),
        } as Response;
      }

      if (url.includes('/produtos')) {
        return {
          ok: true,
          json: async () => ({
            produtos: [
              {
                id: 'p-1',
                codigo: '1001',
                nome: 'Tubo Urina com ácido bórico',
                categoria: 'Coleta',
                grupoId: 'grp-urina',
                lote: '5259706',
                localizacao: 'A1',
                qtdDisponivel: 2,
                qtdReservada: 0,
                qtdMinima: 0,
                validade: '31/03/2027',
                fornecedor: 'F1',
                unidade: 'UN',
              },
              {
                id: 'p-2',
                codigo: '1002',
                nome: 'Tubo Urina com ácido bórico',
                categoria: 'Coleta',
                grupoId: 'grp-urina',
                lote: '5289989',
                localizacao: 'A1',
                qtdDisponivel: 2,
                qtdReservada: 0,
                qtdMinima: 0,
                validade: '30/04/2027',
                fornecedor: 'F1',
                unidade: 'UN',
              },
              {
                id: 'p-3',
                codigo: '1003',
                nome: 'Tubo Urina com ácido bórico',
                categoria: 'Coleta',
                grupoId: 'grp-urina',
                lote: '5315334',
                localizacao: 'A1',
                qtdDisponivel: 6,
                qtdReservada: 0,
                qtdMinima: 0,
                validade: '31/05/2027',
                fornecedor: 'F1',
                unidade: 'UN',
              },
              {
                id: 'p-4',
                codigo: '1004',
                nome: 'TUBO UROCULTURA 4ML',
                categoria: 'Coleta',
                grupoId: 'grp-urina',
                lote: '5315334',
                localizacao: 'A1',
                qtdDisponivel: 20,
                qtdReservada: 0,
                qtdMinima: 0,
                validade: '31/05/2027',
                fornecedor: 'F1',
                unidade: 'UN',
              },
            ],
          }),
        } as Response;
      }

      if (url.includes('/solicitacoes/sol-1/enviar') && init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ ok: true }),
        } as Response;
      }

      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/app/solicitacoes/sol-1']}>
        <Routes>
          <Route path="/app/solicitacoes/:id" element={<Separacao />} />
          <Route path="/app/solicitacoes" element={<div>Lista de Solicitações</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Tubo Urina com ácido bórico')).toBeInTheDocument();
    expect(screen.getByText(/Estoque total do grupo:/i)).toBeInTheDocument();

    // Seleciona 1º lote (Disp 20 -> ajusta quantidade automaticamente para 20)
    fireEvent.change(screen.getByLabelText('Selecionar estoque 1 para Tubo Urina com ácido bórico'), {
      target: { value: 'p-4' },
    });
    expect(screen.getByText('Total: 20 / 30')).toBeInTheDocument();

    // Adiciona 2º lote (Disp 6 -> ajusta quantidade automaticamente para 6)
    fireEvent.click(screen.getByRole('button', { name: /\+ Adicionar outro produto\/lote/i }));
    fireEvent.change(screen.getByLabelText('Selecionar estoque 2 para Tubo Urina com ácido bórico'), {
      target: { value: 'p-3' },
    });
    expect(screen.getByText('Total: 26 / 30')).toBeInTheDocument();

    // Adiciona 3º e 4º lotes (Disp 2 + Disp 2 -> total 30 / 30)
    fireEvent.click(screen.getByRole('button', { name: /\+ Adicionar outro produto\/lote/i }));
    fireEvent.change(screen.getByLabelText('Selecionar estoque 3 para Tubo Urina com ácido bórico'), {
      target: { value: 'p-2' },
    });
    fireEvent.click(screen.getByRole('button', { name: /\+ Adicionar outro produto\/lote/i }));
    fireEvent.change(screen.getByLabelText('Selecionar estoque 4 para Tubo Urina com ácido bórico'), {
      target: { value: 'p-1' },
    });

    expect(screen.getByText('Total: 30 / 30')).toBeInTheDocument();

    // Envia os itens
    fireEvent.click(screen.getByRole('button', { name: /Enviar Itens/i }));

    await waitFor(() => {
      const chamadaEnviar = fetchMock.mock.calls.find(([url]) =>
        String(url).includes('/solicitacoes/sol-1/enviar')
      );
      expect(chamadaEnviar).toBeDefined();
      const body = JSON.parse(String(chamadaEnviar![1]?.body || '{}'));
      expect(body.selecoes['it-1']).toEqual([
        expect.objectContaining({ produtoId: 'p-4', quantidade: 20, modoUnidade: 'disponivel' }),
        expect.objectContaining({ produtoId: 'p-3', quantidade: 6, modoUnidade: 'disponivel' }),
        expect.objectContaining({ produtoId: 'p-2', quantidade: 2, modoUnidade: 'disponivel' }),
        expect.objectContaining({ produtoId: 'p-1', quantidade: 2, modoUnidade: 'disponivel' }),
      ]);
    });
  });

  it('permite escolher entre Qtd (embalagem) e Apresentação (conteúdo) ao dar saída via solicitação', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/solicitacoes/sol-2') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          json: async () => ({
            solicitacao: {
              id: 'sol-2',
              unidadeSlug: 'jatoba',
              unidadeNome: 'Jatobá',
              criadaEm: '2026-12-23T08:00:00.000Z',
              status: 'Aprovada',
              itens: [
                {
                  id: 'it-saco',
                  produto: 'Sacola de lixo hospitalar',
                  codigo: 'grupo:grp-saco',
                  unidade: 'UN',
                  quantidade: 50,
                },
              ],
            },
          }),
        } as Response;
      }

      if (url.includes('/produtos')) {
        return {
          ok: true,
          json: async () => ({
            produtos: [
              {
                id: 'p-saco',
                codigo: '2001',
                nome: 'sacola de lixo hospitalar',
                categoria: 'Descartáveis',
                grupoId: 'grp-saco',
                lote: '1',
                localizacao: 'B1',
                qtdDisponivel: 5.6,
                qtdReservada: 0,
                qtdMinima: 0,
                validade: '-',
                fornecedor: 'F1',
                unidade: 'pct',
                qtdPorApresentacao: 100,
                unidadesPorConteudo: 'UN',
              },
            ],
          }),
        } as Response;
      }

      if (url.includes('/solicitacoes/sol-2/enviar') && init?.method === 'POST') {
        return { ok: true, json: async () => ({ ok: true }) } as Response;
      }

      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/app/solicitacoes/sol-2']}>
        <Routes>
          <Route path="/app/solicitacoes/:id" element={<Separacao />} />
          <Route path="/app/solicitacoes" element={<div>Lista de Solicitações</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('Sacola de lixo hospitalar')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Selecionar estoque 1 para Sacola de lixo hospitalar'), {
      target: { value: 'p-saco' },
    });

    // Alterna para Apresentação (UN) -> disponível 560 UN, quantidade solicitada 50 UN (= 0.5 pct)
    const btnApresentacao = await screen.findByRole('button', { name: /Apresentação \(UN\) · 560/i });
    fireEvent.click(btnApresentacao);

    expect(screen.getByText('560 UN')).toBeInTheDocument();
    expect(screen.getByText('Total: 50 / 50')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Enviar Itens/i }));

    await waitFor(() => {
      const chamadaEnviar = fetchMock.mock.calls.find(([url]) =>
        String(url).includes('/solicitacoes/sol-2/enviar')
      );
      expect(chamadaEnviar).toBeDefined();
      const body = JSON.parse(String(chamadaEnviar![1]?.body || '{}'));
      expect(body.selecoes['it-saco']).toEqual({
        produtoId: 'p-saco',
        quantidade: 0.5,
        modoUnidade: 'apresentacao',
        quantidadeInformada: 50,
      });
    });
  });
});
