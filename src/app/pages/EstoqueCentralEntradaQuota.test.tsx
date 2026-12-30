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
    matrizSlug: 'laboratorio-teste',
  }),
}));

describe('EstoqueCentral - Entrada de produtos com localStorage cheio (QuotaExceededError)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([]);

    let produtosNoServidor: any[] = [];

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: produtosNoServidor,
            permissions: { canManageStock: true },
          },
        };
      }
      if (path === '/produtos/movimentar' && init?.method === 'POST') {
        const parsed = init.body ? JSON.parse(String(init.body)) : {};
        const movimentos = Array.isArray(parsed.movimentos) ? parsed.movimentos : [];
        const resultados = movimentos.map((m: any) => {
          const existenteIdx = produtosNoServidor.findIndex((p) => p.id === m.id);
          const saldoAnterior = existenteIdx >= 0 ? Number(produtosNoServidor[existenteIdx].qtdDisponivel || 0) : 0;
          const saldoAtual = Number((saldoAnterior + Number(m.quantidade || 0)).toFixed(4));
          const atualizado = {
            ...(existenteIdx >= 0 ? produtosNoServidor[existenteIdx] : {}),
            ...(m.produtoPatch || {}),
            id: m.id,
            qtdDisponivel: saldoAtual,
          };
          if (existenteIdx >= 0) produtosNoServidor[existenteIdx] = atualizado;
          else produtosNoServidor.push(atualizado);
          return {
            id: m.id,
            saldoAnterior,
            saldoAtual,
            saldoConfirmado: saldoAtual,
            verificado: true,
            produto: atualizado,
          };
        });
        return { data: { ok: true, verificado: true, resultados } };
      }
      if (path === '/estoque-configuracoes') {
        return {
          data: {
            configuracao: {
              itens: [],
              grupos: [
                {
                  id: 'grp-luvas',
                  nome: 'Luvas',
                  classificacao: 'EPI',
                  estoqueMinimo: 5,
                  unidade: 'CX',
                  palavrasChave: ['luva'],
                },
              ],
              classificacoes: ['EPI'],
            },
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { historico: [] } };
      }
      return { data: {} };
    });
  });

  it('conclui a entrada no servidor mesmo quando localStorage.setItem lança QuotaExceededError', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string) => {
      if (
        key === 'estoque-central-produtos:laboratorio-teste' ||
        key === 'labstock.estoque.pending-sync.v1'
      ) {
        throw new DOMException(
          `Failed to execute 'setItem' on 'Storage': Setting the value of '${key}' exceeded the quota.`,
          'QuotaExceededError',
        );
      }
    });

    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    const btnAdicionarProduto = await screen.findByRole('button', { name: /Adicionar Produto/i });
    fireEvent.click(btnAdicionarProduto);

    // Etapa 1 -> Etapa 2
    fireEvent.click(await screen.findByRole('button', { name: /Continuar para Produtos/i }));

    // Abre formulário manual
    fireEvent.click(await screen.findByRole('button', { name: /Abrir Formulário/i }));

    // Preenche item manual
    fireEvent.change(screen.getByPlaceholderText('Ex: Álcool 70%'), {
      target: { value: 'Luva Nitrílica M' },
    });
    fireEvent.change(screen.getByPlaceholderText('Código interno / GTIN'), {
      target: { value: 'LUV-001' },
    });

    // Seleciona grupo "Luvas"
    const inputGrupo = screen.getByPlaceholderText('Pesquisar grupo ou palavras-chave...');
    fireEvent.focus(inputGrupo);
    fireEvent.click(await screen.findByText('Luvas'));

    fireEvent.change(screen.getByPlaceholderText('Ex: UN, CX, PCT, KG, mL'), {
      target: { value: 'CX' },
    });
    fireEvent.change(screen.getByPlaceholderText('1'), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByPlaceholderText('Ex: 10'), {
      target: { value: '100' },
    });
    fireEvent.change(screen.getByPlaceholderText('0,0000'), {
      target: { value: '25,5000' },
    });
    fireEvent.change(screen.getByPlaceholderText('Nº do lote (opcional)'), {
      target: { value: 'LOTE-2026' },
    });
    fireEvent.change(screen.getByPlaceholderText('DD·MM·AAAA (opcional)'), {
      target: { value: '31122027' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Adicionar à Lista/i }));

    // Etapa 2 -> Etapa 3 -> Etapa 4
    fireEvent.click(screen.getByRole('button', { name: /Continuar para Conferência/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Continuar para Finalizar/i }));

    // Concluir entrada
    const btnConcluir = await screen.findByRole('button', { name: /Concluir Entrada no Estoque/i });
    fireEvent.click(btnConcluir);

    // Deve persistir no backend via endpoint atômico (/produtos/movimentar) sem falhar por cota do localStorage
    await waitFor(
      () => {
        const movCall = vi
          .mocked(supabaseResilience.fetchSupabaseJson)
          .mock.calls.find(([path, init]) => path === '/produtos/movimentar' && init?.method === 'POST');
        expect(movCall).toBeDefined();
        const payload = JSON.parse(String(movCall?.[1]?.body || '{}'));
        expect(payload.operacao).toBe('entrada');
        expect(payload.movimentos).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              quantidade: 2,
              produtoPatch: expect.objectContaining({
                codigo: 'LUV-001',
                nome: 'Luva Nitrílica M',
              }),
            }),
          ]),
        );
      },
      { timeout: 5000 },
    );

    // Tela de confirmação aparece com saldos reafirmados e nenhum alert de erro é disparado
    expect(await screen.findByText(/Itens incluídos nesta entrada \(1\)/i, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/Quantidades reafirmadas no estoque/i)).toBeInTheDocument();
    expect(alertSpy).not.toHaveBeenCalled();

    setItemSpy.mockRestore();
  }, 15000);
});
