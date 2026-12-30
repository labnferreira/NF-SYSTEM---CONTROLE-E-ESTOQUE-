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

describe('EstoqueCentral - Referência de Entrada a partir do Histórico', () => {
  const produtoMock1 = {
    id: 'prod-tubo-001',
    codigo: 'TUB-001',
    nome: 'Tubo de Coleta EDTA 4ml',
    categoria: 'Coleta e Laboratório',
    classificacao: 'Tubos',
    qtdDisponivel: 150,
    qtdReservada: 0,
    unidade: 'UN',
    lote: 'LT-2026-A',
    validade: '2028-12-31',
    fornecedor: 'BioMed Distribuidora',
  };

  const produtoMock2 = {
    id: 'prod-seringa-002',
    codigo: 'SER-002',
    nome: 'Seringa Descartável 5ml',
    categoria: 'Coleta e Laboratório',
    classificacao: 'Seringas',
    qtdDisponivel: 80,
    qtdReservada: 0,
    unidade: 'UN',
    lote: 'LT-SRG-05',
    validade: '2029-05-20',
    fornecedor: 'Hospitalar Suprimentos',
  };

  const eventoEntradaMock = {
    id: 'audit-entrada-123',
    type: 'estoque_entrada_registrada',
    at: new Date('2026-11-28T14:30:00Z').toISOString(),
    scope: 'matriz',
    fornecedor: 'BioMed Distribuidora',
    totalProdutos: 1,
    totalItensConsolidado: 150,
    itens: [
      {
        id: 'prod-tubo-001',
        codigo: 'TUB-001',
        nome: 'Tubo de Coleta EDTA 4ml',
        classificacao: 'Tubos',
        quantidade: 150,
        unidade: 'UN',
        lote: 'LT-2026-A',
        validade: '2028-12-31',
      },
    ],
    actor: {
      name: 'Gestor Teste',
      email: 'gestor@lab.com',
      role: 'gestor',
    },
  };

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    vi.mocked(unidadesApi.listarUnidades).mockResolvedValue([]);

    let produtosServer = [produtoMock1, produtoMock2];

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: produtosServer.map((p) => ({ ...p })),
            permissions: { canManageStock: true },
          },
        };
      }
      if (path === '/estoque-configuracoes') {
        return {
          data: {
            configuracao: {
              grupos: [],
              itens: [],
              classificacoes: ['Tubos', 'Seringas'],
            },
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return {
          data: {
            eventos: [eventoEntradaMock],
          },
        };
      }
      if (path === '/produtos/movimentar' && init?.method === 'POST') {
        const parsed = init.body ? JSON.parse(String(init.body)) : {};
        const operacao = String(parsed.operacao || '');
        const resultados = (parsed.movimentos || []).map((m: any) => {
          const idx = produtosServer.findIndex((p) => p.id === m.id);
          const saldoAnterior = idx >= 0 ? Number(produtosServer[idx].qtdDisponivel) : 0;
          const saldoAtual =
            operacao === 'saida'
              ? Number(Math.max(0, saldoAnterior - Number(m.quantidade)).toFixed(4))
              : Number((saldoAnterior + Number(m.quantidade)).toFixed(4));
          if (idx >= 0) produtosServer[idx] = { ...produtosServer[idx], qtdDisponivel: saldoAtual };
          return {
            id: m.id,
            saldoAnterior,
            saldoAtual,
            saldoConfirmado: saldoAtual,
            verificado: true,
            produto: produtosServer[idx] || { id: m.id, qtdDisponivel: saldoAtual },
          };
        });
        return { data: { ok: true, verificado: true, resultados } };
      }
      if (path === '/produtos/lote') {
        return { data: { ok: true } };
      }
      return { data: {} };
    });
  });

  it('abre o estoque com referência exata ao clicar no botão "Lista do estoque" de uma ação de entrada no histórico', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central?aba=historico']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    // Antes de clicar em Buscar, os colaboradores já aparecem no filtro, mas os eventos não são exibidos
    expect(await screen.findByText('Ações Registradas')).toBeInTheDocument();
    expect(await screen.findByText(/Todos os colaboradores \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Os eventos do histórico ainda não foram carregados\./i)).toBeInTheDocument();
    expect(screen.queryByText('BioMed Distribuidora')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // 1. Deve carregar a aba de histórico e exibir o evento de entrada
    expect(await screen.findByText('BioMed Distribuidora')).toBeInTheDocument();

    // 2. Localiza o botão "Lista do estoque" do card da entrada
    const btnListaEstoque = screen.getByRole('button', { name: /Lista do estoque/i });
    expect(btnListaEstoque).toBeInTheDocument();

    // 3. Clica no botão "Lista do estoque"
    fireEvent.click(btnListaEstoque);

    // 4. Como há exatamente 1 produto correspondente, deve navegar para estoque e abrir os detalhes diretamente
    await waitFor(() => {
      expect(screen.getByText('Detalhes do Produto')).toBeInTheDocument();
      expect(screen.getByText(/Referência Atual no Estoque Central/i)).toBeInTheDocument();
      expect(screen.getAllByText('Tubo de Coleta EDTA 4ml').length).toBeGreaterThan(0);
    });

    // Fecha o modal de detalhe para inspecionar a tabela e o banner de referência
    const btnFecharModal = screen.getByRole('button', { name: /Fechar detalhes/i });
    fireEvent.click(btnFecharModal);

    await waitFor(() => {
      expect(screen.getByText(/Referência do Estoque:/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/BioMed Distribuidora/i)).toBeInTheDocument();
    expect(screen.getByText(/Referência da Entrada/i)).toBeInTheDocument();

    // O produto da entrada deve estar visível e em destaque
    expect(screen.getByText('Tubo de Coleta EDTA 4ml')).toBeInTheDocument();
    expect(screen.getByText(/TUB-001/i)).toBeInTheDocument();

    // Botão de limpar filtro de referência deve estar presente
    const btnLimpar = screen.getByRole('button', { name: /Limpar filtro \/ Ver estoque completo/i });
    expect(btnLimpar).toBeInTheDocument();
  });

  it('permite abrir item específico no estoque a partir do modal "Ver produtos" do histórico', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central?aba=historico']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // 1. Clica em "Ver produtos" no card do histórico
    const btnVerProdutos = await screen.findByRole('button', { name: /Ver produtos/i });
    fireEvent.click(btnVerProdutos);

    // 2. Modal deve se abrir exibindo a tabela dos produtos da ação
    expect(await screen.findByText('Produtos da ação')).toBeInTheDocument();
    expect(screen.getByText('TUB-001')).toBeInTheDocument();

    // 3. Clica no botão "Ver no estoque" da linha do produto
    const btnVerNoEstoqueLinha = screen.getByRole('button', { name: /Ver no estoque/i });
    fireEvent.click(btnVerNoEstoqueLinha);

    // 4. Deve ir para a aba estoque e abrir os detalhes com a referência
    await waitFor(() => {
      expect(screen.getByText('Detalhes do Produto')).toBeInTheDocument();
      expect(screen.getByText(/Referência Atual no Estoque Central/i)).toBeInTheDocument();
      expect(screen.getAllByText('Tubo de Coleta EDTA 4ml').length).toBeGreaterThan(0);
    });
  });

  it('salva alterações de lote com replace: true para garantir sincronia correta do estoque', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    expect(await screen.findByText('Tubo de Coleta EDTA 4ml')).toBeInTheDocument();

    // Abre a modal de saída
    const btnAbrirSaida = screen.getByRole('button', { name: /Registrar Saída/i });
    fireEvent.click(btnAbrirSaida);

    expect(await screen.findByText('Registrar Saída / Baixa de Estoque')).toBeInTheDocument();

    // Altera quantidade para 10
    const inputQtd = screen.getByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '10' } });

    // Clica em Verificar e Conferir
    const btnVerificar = screen.getByRole('button', { name: /Verificar e Conferir/i });
    fireEvent.click(btnVerificar);

    // Confirma saída
    const btnConfirmar = await screen.findByRole('button', { name: /Confirmar Saída/i });
    fireEvent.click(btnConfirmar);

    // Deve enviar requisição atômica para /produtos/movimentar e reafirmar o saldo
    await waitFor(() => {
      expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
        '/produtos/movimentar',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"operacao":"saida"'),
        }),
        expect.anything(),
      );
    });

    // Deve exibir tela de comprovante sem tela branca ou reload súbito e com indicador de reafirmação imediata
    expect(await screen.findByText('Saída Registrada com Sucesso!')).toBeInTheDocument();
    expect(screen.getByText('Quantidades baixadas e reafirmadas no estoque')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Concluir e Ver Estoque/i })).toBeInTheDocument();
  });

  it('integra dados no sistema imediatamente sem exigir o clique em Concluir e Ver Estoque', async () => {
    render(
      <MemoryRouter initialEntries={['/estoque-central']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    // Abre a modal de saída a partir do estoque ou cabeçalho
    const btnAbrirSaida = await screen.findByRole('button', { name: /Registrar Saída/i });
    fireEvent.click(btnAbrirSaida);

    expect(await screen.findByText('Registrar Saída / Baixa de Estoque')).toBeInTheDocument();

    const inputQtd = await screen.findByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '5' } });

    const btnVerificar = screen.getByRole('button', { name: /Verificar e Conferir/i });
    fireEvent.click(btnVerificar);

    const btnConfirmar = await screen.findByRole('button', { name: /Confirmar Saída/i });
    fireEvent.click(btnConfirmar);

    // Modal de confirmação abre indicando que os dados já foram integrados e reafirmados no sistema
    expect(await screen.findByText('Quantidades baixadas e reafirmadas no estoque', {}, { timeout: 4000 })).toBeInTheDocument();

    // Fecha clicando no X (SEM clicar no botão "Concluir e Ver Estoque")
    const btnFechar = screen.getByTitle('Fechar');
    fireEvent.click(btnFechar);

    // Verifica que o modal fechou e a tela de estoque está ativa com os dados refletidos
    await waitFor(() => {
      expect(screen.queryByText('Saída Registrada com Sucesso!')).not.toBeInTheDocument();
      expect(screen.getByText('Tubo de Coleta EDTA 4ml')).toBeInTheDocument();
    });
  }, 15000);

  it('não exibe itens curtos não relacionados ("tr") nem lotes antigos zerados na referência de entrada do histórico', async () => {
    const produtosReais = [
      {
        id: '304_0023__08837g0805__30_09_2027',
        codigo: '304.0023',
        nome: 'TP - TEMPO DE PROTOMBINA 10X5,0ML - Lote:08837G0805',
        categoria: 'Coagulação',
        classificacao: 'Coagulação',
        qtdDisponivel: 3,
        qtdReservada: 0,
        unidade: 'CX',
        lote: '08837G0805',
        validade: '30/09/2027',
      },
      {
        id: 'manual_tr',
        codigo: 'MANUAL_tr',
        nome: 'tr',
        categoria: 'Copa e Alimentação',
        classificacao: 'Copa e Alimentação',
        qtdDisponivel: 0,
        qtdReservada: 0,
        unidade: 'UN',
        lote: '',
        validade: '',
      },
      {
        id: '304_0024__08688d0522__30_06_2027',
        codigo: '304.0024',
        nome: 'TTPA - TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA - Lote:08688D0522',
        categoria: 'Coagulação',
        classificacao: 'Coagulação',
        qtdDisponivel: 0,
        qtdReservada: 0,
        unidade: 'CX',
        lote: '08688D0522',
        validade: '30/06/2027',
      },
      {
        id: '304_0024__08929b0813__31_10_2027',
        codigo: '304.0024',
        nome: 'TTPA - TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA - Lote:08929B0813',
        categoria: 'Coagulação',
        classificacao: 'Coagulação',
        qtdDisponivel: 1,
        qtdReservada: 0,
        unidade: 'CX',
        lote: '08929B0813',
        validade: '31/10/2027',
      },
    ];

    const eventoEntradaCoag = {
      id: 'audit-coag-1',
      type: 'estoque_entrada_registrada',
      at: new Date('2026-12-10T12:57:00Z').toISOString(),
      scope: 'matriz',
      totalProdutos: 2,
      totalItensConsolidado: 4,
      itens: [
        {
          codigo: '304.0023',
          nome: 'TP - TEMPO DE PROTOMBINA',
          quantidade: 3,
          unidade: 'CX',
          lote: '08837G0805',
          validade: '30/09/2027',
        },
        {
          codigo: '304.0024',
          nome: 'TTPA - TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA',
          quantidade: 1,
          unidade: 'CX',
          lote: '08929B0813',
          validade: '31/10/2027',
        },
      ],
      actor: { name: 'Rafael', role: 'tecnico' },
    };

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string) => {
      if (path === '/produtos') {
        return { data: { produtos: produtosReais, permissions: { canManageStock: true } } };
      }
      if (path === '/estoque-configuracoes') {
        return { data: { configuracao: { grupos: [], itens: [], classificacoes: ['Coagulação'] }, permissions: { canManageStock: true } } };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { eventos: [eventoEntradaCoag] } };
      }
      return { data: { ok: true } };
    });

    render(
      <MemoryRouter initialEntries={['/estoque-central?aba=historico']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    const btnListaEstoque = await screen.findByRole('button', { name: /Lista do estoque/i });
    fireEvent.click(btnListaEstoque);

    expect(await screen.findByText(/2 produto\(s\) localizado\(s\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Lote:08837G0805/i)).toBeInTheDocument();
    expect(screen.getByText(/Lote:08929B0813/i)).toBeInTheDocument();
    expect(screen.queryByText('MANUAL_tr')).not.toBeInTheDocument();
    expect(screen.queryByText(/Lote:08688D0522/i)).not.toBeInTheDocument();
  });

  it('destaca divergência no card do histórico e permite reaplicar entrada via /produtos/movimentar com auditoria', async () => {
    let saldoTp = 0;
    const eventosDinamicos: any[] = [
      {
        id: 'audit-coag-reconciliar',
        type: 'estoque_entrada_registrada',
        at: '2026-12-10T12:57:00.000Z',
        scope: 'matriz',
        totalProdutos: 2,
        totalItensConsolidado: 4,
        itens: [
          {
            codigo: '304.0023',
            nome: 'TP - TEMPO DE PROTOMBINA',
            quantidade: 3,
            unidade: 'CX',
            lote: '08837G0805',
            validade: '30/09/2027',
          },
          {
            codigo: '304.0024',
            nome: 'TTPA - TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA',
            quantidade: 1,
            unidade: 'CX',
            lote: '08929B0813',
            validade: '31/10/2027',
          },
        ],
        actor: { name: 'Rafael', role: 'tecnico' },
      },
    ];

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/produtos') {
        return {
          data: {
            produtos: [
              {
                id: '304_0023__08837g0805__30_09_2027',
                codigo: '304.0023',
                nome: 'TP - TEMPO DE PROTOMBINA 10X5,0ML - Lote:08837G0805',
                categoria: 'Coagulação',
                classificacao: 'Coagulação',
                qtdDisponivel: saldoTp,
                qtdReservada: 0,
                unidade: 'CX',
                lote: '08837G0805',
                validade: '30/09/2027',
              },
              {
                id: '304_0024__08929b0813__31_10_2027',
                codigo: '304.0024',
                nome: 'TTPA - TEMPO DE TROMBOPLASTINA PARCIAL ATIVADA - Lote:08929B0813',
                categoria: 'Coagulação',
                classificacao: 'Coagulação',
                qtdDisponivel: 1,
                qtdReservada: 0,
                unidade: 'CX',
                lote: '08929B0813',
                validade: '31/10/2027',
              },
            ],
            permissions: { canManageStock: true },
          },
        };
      }
      if (path === '/produtos/movimentar' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        saldoTp += Number(body.movimentos?.[0]?.quantidade || 0);
        eventosDinamicos.unshift({
          id: 'audit-reconciliado-1',
          type: 'estoque_movimentacao_registrada',
          movimento: body.audit?.movimento || 'entrada',
          at: '2026-12-10T13:15:00.000Z',
          justificativa: body.audit?.justificativa,
          itens: body.audit?.itens || [],
          actor: { name: 'Gestor Teste', role: 'gestor' },
        });
        return {
          data: {
            ok: true,
            resultados: [{ id: '304_0023__08837g0805__30_09_2027', saldoAnterior: 0, saldoAtual: saldoTp }],
          },
        };
      }
      if (path === '/estoque-configuracoes') {
        return {
          data: {
            configuracao: { grupos: [], itens: [], classificacoes: ['Coagulação'] },
            permissions: { canManageStock: true },
          },
        };
      }
      if (path.startsWith('/estoque-historico')) {
        return { data: { eventos: [...eventosDinamicos] } };
      }
      return { data: { ok: true } };
    });

    render(
      <MemoryRouter initialEntries={['/estoque-central?aba=historico']}>
        <EstoqueCentral />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Buscar$/i }));

    // Card do histórico exibe alerta de 1 divergência no saldo
    expect(await screen.findByText(/1 divergência no saldo/i)).toBeInTheDocument();

    // Abre o modal "Produtos da ação"
    fireEvent.click(screen.getByRole('button', { name: /Ver produtos \(2\)/i }));

    expect(await screen.findByText(/1 item com saldo divergente/i)).toBeInTheDocument();
    const btnReaplicar = screen.getByRole('button', { name: /Reaplicar \(\+3\)/i });
    fireEvent.click(btnReaplicar);

    // Deve chamar endpoint atômico /produtos/movimentar
    await waitFor(() => {
      const movCall = vi
        .mocked(supabaseResilience.fetchSupabaseJson)
        .mock.calls.find(([path, init]) => path === '/produtos/movimentar' && init?.method === 'POST');
      expect(movCall).toBeDefined();
      const body = JSON.parse(String(movCall?.[1]?.body || '{}'));
      expect(body.operacao).toBe('entrada');
      expect(body.movimentos[0]).toEqual(
        expect.objectContaining({
          id: '304_0023__08837g0805__30_09_2027',
          quantidade: 3,
        }),
      );
      expect(String(body.audit?.justificativa || '')).toContain('[RECONCILIACAO:audit-coag-reconciliar:');
    });

    expect(await screen.findByText(/reconciliado com sucesso: 0 → 3 CX/i)).toBeInTheDocument();
    expect(await screen.findByText('Reconciliado')).toBeInTheDocument();
  });
});
