import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EstoqueGrupoItensModal from './EstoqueGrupoItensModal';
import * as supabaseResilience from '../utils/supabaseResilience';

vi.mock('../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(),
  isTransientSupabaseError: vi.fn(() => false),
  pingSupabaseHealth: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('../utils/estoqueConfiguracoesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/estoqueConfiguracoesApi')>();
  return {
    ...actual,
    salvarConfiguracoesEstoque: vi.fn(() => Promise.resolve({ configuracao: { itens: [] } })),
    listarConfiguracoesEstoque: vi.fn(() => Promise.resolve({ configuracao: { itens: [] } })),
  };
});

describe('EstoqueGrupoItensModal', () => {
  const grupoMock = {
    id: 'g-luvas',
    nome: 'Luvas de Procedimento',
    classificacao: 'EPI e Segurança',
    estoqueMinimo: 10,
    unidade: 'CX',
  };

  const produtosMock = [
    {
      id: 'prod-1',
      codigo: 'LUV-001',
      nome: 'Luva Nitrílica Sem Pó Tamanho M',
      classificacao: 'EPI e Segurança',
      grupoId: 'g-luvas',
      qtdDisponivel: 15,
      qtdReservada: 2,
      unidade: 'CX',
      lote: 'LT2024',
      validade: '2028-12-31',
      localizacao: 'Prateleira A1',
      fornecedor: 'Cirúrgica Brasil',
    },
    {
      id: 'prod-2',
      codigo: 'SER-002',
      nome: 'Seringa Descartável 10ml',
      classificacao: 'Coleta',
      grupoId: 'g-seringas',
      qtdDisponivel: 40,
      unidade: 'UN',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockImplementation(async (path, init) => {
      if (path === '/produtos/movimentar' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        const operacao = body.operacao;
        const mov = body.movimentos?.[0] || {};
        const saldoAnt = Number(body?.audit?.quantidadeAnterior ?? 0) || 0;
        const qtdMov = Number(mov.quantidade ?? 0) || 0;
        const saldoAtual =
          operacao === 'entrada'
            ? Number((saldoAnt + qtdMov).toFixed(4))
            : operacao === 'saida'
              ? Number(Math.max(0, saldoAnt - qtdMov).toFixed(4))
              : qtdMov;
        const prodPatch = mov.produtoPatch && typeof mov.produtoPatch === 'object' ? mov.produtoPatch : {};
        return {
          data: {
            ok: true,
            verificado: true,
            resultados: [
              {
                id: mov.id,
                saldoAnterior: saldoAnt,
                saldoAtual,
                saldoConfirmado: saldoAtual,
                verificado: true,
                produto: {
                  ...prodPatch,
                  id: mov.id,
                  qtdDisponivel: saldoAtual,
                },
              },
            ],
          },
        } as any;
      }
      return { data: { ok: true } } as any;
    });
  });

  it('exibe todos os itens vinculados ao grupo com seus saldos e unidades corretas', () => {
    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoMock}
        produtos={produtosMock}
        canManageStock={true}
      />,
    );

    // Deve exibir o cabeçalho com o nome do grupo e dados
    expect(screen.getByText('📁 Luvas de Procedimento')).toBeInTheDocument();
    expect(screen.getByText(/Estoque Mínimo: 10 CX/i)).toBeInTheDocument();

    // Deve exibir o item vinculado ao grupo g-luvas
    expect(screen.getByText('Luva Nitrílica Sem Pó Tamanho M')).toBeInTheDocument();
    expect(screen.getByText('LUV-001')).toBeInTheDocument();
    const badges15Cx = screen.getAllByText('15 CX');
    expect(badges15Cx.length).toBeGreaterThanOrEqual(1);

    // NÃO deve exibir o item de outro grupo (g-seringas)
    expect(screen.queryByText('Seringa Descartável 10ml')).not.toBeInTheDocument();
  });

  it('permite registrar entrada de estoque para um item do grupo', async () => {
    const onProdutosAtualizadosMock = vi.fn();

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoMock}
        produtos={produtosMock}
        canManageStock={true}
        onProdutosAtualizados={onProdutosAtualizadosMock}
      />,
    );

    // Clica no botão de Entrada do item
    const btnEntrada = screen.getByTitle('Registrar entrada de estoque deste item');
    fireEvent.click(btnEntrada);

    // Modal de entrada aberto
    expect(await screen.findByRole('heading', { name: /Registrar Entrada no Estoque/i })).toBeInTheDocument();

    // Adiciona +10 unidades
    const btnMais10 = screen.getByRole('button', { name: '+10' });
    fireEvent.click(btnMais10);

    // Confirma entrada
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Entrada/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      // Saldo passou de 15 para 25
      expect(onProdutosAtualizadosMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'prod-1',
            qtdDisponivel: 25,
          }),
        ]),
      );
    });

    // Feedback de sucesso exibido
    expect(await screen.findByText(/Entrada de 10 CX de "Luva Nitrílica Sem Pó Tamanho M" registrada com sucesso!/i)).toBeInTheDocument();
  });

  it('permite registrar saída de estoque para um item do grupo respeitando o saldo disponível', async () => {
    const onProdutosAtualizadosMock = vi.fn();

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoMock}
        produtos={produtosMock}
        canManageStock={true}
        onProdutosAtualizados={onProdutosAtualizadosMock}
      />,
    );

    // Clica no botão de Saída do item
    const btnSaida = screen.getByRole('button', { name: /Saída/i });
    fireEvent.click(btnSaida);

    // Modal de saída aberto
    expect(await screen.findByRole('heading', { name: /Registrar Saída do Estoque/i })).toBeInTheDocument();

    // Clica no atalho de baixar 5 unidades (-5)
    const btnMenos5 = screen.getByRole('button', { name: '-5' });
    fireEvent.click(btnMenos5);

    // Confirma saída
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Saída/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      // Saldo passou de 15 para 10
      expect(onProdutosAtualizadosMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'prod-1',
            qtdDisponivel: 10,
          }),
        ]),
      );
    });

    // Feedback de sucesso exibido
    expect(await screen.findByText(/Saída de 5 CX de "Luva Nitrílica Sem Pó Tamanho M" registrada com sucesso!/i)).toBeInTheDocument();
  });

  it('permite alterar o cadastro do item (nome, código, grupo ou classificação)', async () => {
    const onProdutosAtualizadosMock = vi.fn();

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoMock}
        produtos={produtosMock}
        gruposDisponiveis={[grupoMock, { id: 'g-outros', nome: 'Outros Materiais', estoqueMinimo: 5 }]}
        classificacoesDisponiveis={['EPI e Segurança', 'Descartáveis']}
        canManageStock={true}
        onProdutosAtualizados={onProdutosAtualizadosMock}
      />,
    );

    // Clica em Editar Cadastro
    const btnEditar = screen.getByRole('button', { name: /Editar Cadastro/i });
    fireEvent.click(btnEditar);

    // Modal de alteração cadastral abre
    expect(await screen.findByRole('heading', { name: /Alterar Cadastro do Item/i })).toBeInTheDocument();

    // Altera o nome do item
    const inputNome = screen.getByDisplayValue('Luva Nitrílica Sem Pó Tamanho M');
    fireEvent.change(inputNome, { target: { value: 'Luva Nitrílica Premium Azul M' } });

    // Salva alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(onProdutosAtualizadosMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'prod-1',
            nome: 'Luva Nitrílica Premium Azul M',
          }),
        ]),
      );
    });

    // Feedback de sucesso exibido
    expect(await screen.findByText(/Cadastro do item "Luva Nitrílica Premium Azul M" atualizado com sucesso!/i)).toBeInTheDocument();
  });

  it('exibe mensagem quando não há itens vinculados com botão Dar entrada ao centro e sem botões manuais', async () => {
    const grupoVazio = {
      id: 'g-acido',
      nome: 'Ácido Acético',
      classificacao: 'Laboratório',
      estoqueMinimo: 1,
      unidade: 'UN',
    };

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoVazio}
        produtos={[]}
        canManageStock={true}
      />,
    );

    // Mensagem esperada
    expect(screen.getByText('Nenhum item vinculado a este grupo')).toBeInTheDocument();
    expect(
      screen.getByText(/Os produtos podem ser vinculados a este grupo na entrada da NF-e, por palavras-chave ou editando o cadastro do produto/i),
    ).toBeInTheDocument();

    // Quadro de Saldo Total Disponível NÃO deve existir
    expect(screen.queryByText(/Saldo Total Disponível/i)).not.toBeInTheDocument();

    // Botão "+ Entrada" ao lado da busca NÃO deve existir
    expect(screen.queryByText('+ Entrada')).not.toBeInTheDocument();

    // Botões manuais NÃO devem existir
    expect(screen.queryByText(/adicionar item manualmente no estoque/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+ Adicionar Manualmente/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Adicionar Manual/i)).not.toBeInTheDocument();

    // Botão Fechar do rodapé NÃO deve existir
    expect(screen.queryByRole('button', { name: 'Fechar' })).not.toBeInTheDocument();

    // Botão Dar entrada presente ao centro
    const btnDarEntradaCentral = screen.getByRole('button', { name: /Dar entrada/i });
    expect(btnDarEntradaCentral).toBeInTheDocument();

    // Clicar em Dar entrada abre o modal de Registrar Entrada
    fireEvent.click(btnDarEntradaCentral);
    expect(await screen.findByRole('heading', { name: /Registrar Entrada no Estoque/i })).toBeInTheDocument();
  });

  it('não conta itens com saldo zerado como itens disponíveis e permite Dar entrada diretamente', async () => {
    const grupoComZerado = {
      id: 'g-ferro',
      nome: 'IBC Capacidade de Ligação do Ferro',
      classificacao: 'Bioquímica',
      estoqueMinimo: 2,
      unidade: 'UN',
    };

    const produtoZerado = [
      {
        id: 'prod-zerado-1',
        codigo: 'MANUAL_ibc_ferro',
        nome: 'IBC Capacidade de Ligação do Ferro',
        classificacao: 'Bioquímica',
        grupoId: 'g-ferro',
        qtdDisponivel: 0,
        unidade: 'UN',
        lote: '7307/26',
        validade: '2027-09-30',
        fornecedor: 'DESTAK NUTRI',
      },
    ];

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoComZerado}
        produtos={produtoZerado}
        canManageStock={true}
      />,
    );

    // Quadro de Saldo Total Disponível NÃO deve existir
    expect(screen.queryByText(/Saldo Total Disponível/i)).not.toBeInTheDocument();
    expect(screen.queryByText('1 item vinculado')).not.toBeInTheDocument();

    // O item com saldo zerado NÃO deve aparecer na lista ativa com o card normal
    expect(screen.getByText('Nenhum item com saldo disponível para este grupo')).toBeInTheDocument();

    // Botão Dar entrada presente ao centro
    const btnDarEntradaCentral = screen.getByRole('button', { name: /Dar entrada/i });
    expect(btnDarEntradaCentral).toBeInTheDocument();

    // Clicar em Dar entrada abre o modal para adicionar saldo
    fireEvent.click(btnDarEntradaCentral);
    expect(await screen.findByRole('heading', { name: /Registrar Entrada no Estoque/i })).toBeInTheDocument();
  });

  it('permite alterar a unidade de medida e adicionar quantidade por apresentação na entrada de estoque', async () => {
    const onProdutosAtualizadosMock = vi.fn();
    const grupo = {
      id: 'g-tubos',
      nome: 'Tubos de Ensaio',
      classificacao: 'Coleta',
      estoqueMinimo: 5,
      unidade: 'UN',
    };

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupo}
        produtos={[]}
        canManageStock={true}
        onProdutosAtualizados={onProdutosAtualizadosMock}
      />,
    );

    // Clica em Dar entrada
    const btnsDarEntrada = screen.getAllByRole('button', { name: /Dar entrada/i });
    fireEvent.click(btnsDarEntrada[0]);

    // Modal de entrada aberto
    expect(await screen.findByRole('heading', { name: /Registrar Entrada no Estoque/i })).toBeInTheDocument();

    // Altera a unidade de medida para CX
    const selectUnidade = screen.getByLabelText(/Unidade de medida do produto/i);
    fireEvent.change(selectUnidade, { target: { value: 'CX' } });

    // Preenche quantidade por apresentação para 100
    const inputApresentacao = screen.getByPlaceholderText(/Ex: 1 para UN avulsa, 100 para CX com 100/i);
    fireEvent.change(inputApresentacao, { target: { value: '100' } });

    // Exibe o total consolidado
    expect(screen.getByText(/Total: 1 CX × 100 = 100 unidades básicas/i)).toBeInTheDocument();

    // Confirma entrada
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Entrada/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(onProdutosAtualizadosMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            unidade: 'CX',
            qtdPorApresentacao: 100,
            qtdDisponivel: 1,
          }),
        ]),
      );
    });

    // Feedback de sucesso
    expect(await screen.findByText(/Entrada de 1 CX de "Tubos de Ensaio" registrada com sucesso!/i)).toBeInTheDocument();
  });

  it('registra entrada no estoque com sucesso mesmo se o localStorage atingir o limite de cota (QuotaExceededError)', async () => {
    // Espiona e simula erro de quota no localStorage.setItem
    const originalSetItem = window.localStorage.setItem;
    const setItemSpy = vi.spyOn(window.localStorage.__proto__, 'setItem').mockImplementation((key: string) => {
      if (key === 'estoque-matriz-produtos') {
        const error = new DOMException(
          "Failed to execute 'setItem' on 'Storage': Setting the value of 'estoque-matriz-produtos' exceeded the quota.",
          'QuotaExceededError',
        );
        throw error;
      }
    });

    try {
      const onProdutosAtualizadosMock = vi.fn();
      const grupo = {
        id: 'g-luvas',
        nome: 'Luvas Nitrílicas',
        classificacao: 'EPI',
        estoqueMinimo: 10,
        unidade: 'CX',
      };

      render(
        <EstoqueGrupoItensModal
          open={true}
          onOpenChange={() => {}}
          grupo={grupo}
          produtos={[]}
          canManageStock={true}
          onProdutosAtualizados={onProdutosAtualizadosMock}
        />,
      );

      // Clica em Dar entrada
      const btnsDarEntrada = screen.getAllByRole('button', { name: /Dar entrada/i });
      fireEvent.click(btnsDarEntrada[0]);

      // Confirma entrada de estoque
      const btnConfirmar = await screen.findByRole('button', { name: /Confirmar Entrada/i });
      fireEvent.click(btnConfirmar);

      // A operação NÃO quebra e é concluída com sucesso
      await waitFor(() => {
        expect(onProdutosAtualizadosMock).toHaveBeenCalled();
      });

      // Feedback de sucesso exibido sem erro de quota
      expect(await screen.findByText(/Entrada de 1 CX de "Luvas Nitrílicas" registrada com sucesso!/i)).toBeInTheDocument();
      expect(screen.queryByText(/exceeded the quota/i)).not.toBeInTheDocument();
    } finally {
      setItemSpy.mockRestore();
      window.localStorage.setItem = originalSetItem;
    }
  });

  it('exibe corretamente unidades como KT e campos de apresentação no card e no modal Alterar Cadastro', async () => {
    const grupoHdl = {
      id: 'g-hdl',
      nome: 'HDL DIRETO LIQUICOLOR',
      classificacao: 'Bioquímica',
      estoqueMinimo: 2,
      unidade: 'UN',
    };

    const produtoHdl = {
      id: 'prod-hdl',
      codigo: '10084SC-240',
      nome: 'HDL DIRETO LIQUICOLOR SC - 240 ML',
      classificacao: 'Bioquímica',
      grupoId: 'g-hdl',
      lote: '7352/26B',
      validade: '2028-01-04',
      qtdDisponivel: 1,
      unidade: 'KT',
      qtdPorApresentacao: 240,
      unidadesPorConteudo: 'ML',
      fornecedor: 'CDH CENTRO DE DIAGNOSTICO',
    };

    const onProdutosAtualizadosMock = vi.fn();

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoHdl}
        produtos={[produtoHdl]}
        canManageStock={true}
        onProdutosAtualizados={onProdutosAtualizadosMock}
      />,
    );

    // Deve exibir 1 KT tanto no badge quanto no rodapé
    const badgesKt = screen.getAllByText('1 KT');
    expect(badgesKt.length).toBeGreaterThanOrEqual(1);

    // Deve exibir a apresentação no card do item
    expect(screen.getByText(/Apresentação:/i)).toBeInTheDocument();
    expect(screen.getByText('240 ML')).toBeInTheDocument();

    // Rodapé deve exibir 1 KT disponíveis (e não 1 UN)
    expect(screen.getByText(/disponíveis/i)).toBeInTheDocument();

    // Clica em Editar Cadastro
    const btnEditar = screen.getByRole('button', { name: /Editar Cadastro/i });
    fireEvent.click(btnEditar);

    // Modal de alteração cadastral abre
    expect(await screen.findByRole('heading', { name: /Alterar Cadastro do Item/i })).toBeInTheDocument();

    // A unidade de medida deve estar KT (e NÃO UN)
    const selectUnidade = screen.getByRole('combobox', { name: /Unidade de Medida \(Embalagem\)/i });
    expect(selectUnidade).toHaveValue('KT');

    // Os campos de apresentação devem estar preenchidos
    const inputQtdApres = screen.getByDisplayValue('240');
    expect(inputQtdApres).toBeInTheDocument();

    const inputUnidApres = screen.getByDisplayValue('ML');
    expect(inputUnidApres).toBeInTheDocument();

    // Altera a quantidade por apresentação para 250
    fireEvent.change(inputQtdApres, { target: { value: '250' } });

    // Salva alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(onProdutosAtualizadosMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'prod-hdl',
            unidade: 'KT',
            qtdPorApresentacao: 250,
            unidadesPorConteudo: 'ML',
          }),
        ]),
      );
    });

    expect(await screen.findByText(/Cadastro do item "HDL DIRETO LIQUICOLOR SC - 240 ML" atualizado com sucesso!/i)).toBeInTheDocument();
  });

  it('abate saldo do lote exato (por id) quando existem dois lotes com o mesmo código e envia apenas o item alterado', async () => {
    const onProdutosAtualizadosMock = vi.fn();
    const grupoCoag = {
      id: 'g-ttpa',
      nome: 'TTPA',
      classificacao: 'Coagulação',
      estoqueMinimo: 2,
      unidade: 'CX',
    };
    const produtosMesmoCodigo = [
      {
        id: '304_0024__08688d0522__30_06_2027',
        codigo: '304.0024',
        nome: 'TTPA - Lote Antigo Zerado',
        classificacao: 'Coagulação',
        grupoId: 'g-ttpa',
        qtdDisponivel: 0,
        unidade: 'CX',
        lote: '08688D0522',
        validade: '30/06/2027',
      },
      {
        id: '304_0024__08929b0813__31_10_2027',
        codigo: '304.0024',
        nome: 'TTPA - Lote Atual',
        classificacao: 'Coagulação',
        grupoId: 'g-ttpa',
        qtdDisponivel: 5,
        unidade: 'CX',
        lote: '08929B0813',
        validade: '31/10/2027',
      },
    ];

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoCoag}
        produtos={produtosMesmoCodigo}
        canManageStock={true}
        onProdutosAtualizados={onProdutosAtualizadosMock}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Saída/i }));
    const inputQtd = screen.getByRole('spinbutton');
    fireEvent.change(inputQtd, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar Saída/i }));

    await waitFor(() => {
      const movCall = vi
        .mocked(supabaseResilience.fetchSupabaseJson)
        .mock.calls.find(([path, init]) => path === '/produtos/movimentar' && init?.method === 'POST');
      expect(movCall).toBeDefined();
      const body = JSON.parse(String(movCall?.[1]?.body || '{}'));
      expect(body.operacao).toBe('saida');
      expect(body.movimentos).toEqual([
        {
          id: '304_0024__08929b0813__31_10_2027',
          quantidade: 2,
        },
      ]);
    });

    expect(onProdutosAtualizadosMock).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ id: '304_0024__08929b0813__31_10_2027', qtdDisponivel: 3 }),
      ]),
    );
  });

  it('exibe erro explícito e não finge sucesso quando o Supabase recusa a gravação da saída', async () => {
    const onProdutosAtualizadosMock = vi.fn();
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockRejectedValueOnce(
      new Error('Permissão negada ao atualizar estoque no Supabase'),
    );

    render(
      <EstoqueGrupoItensModal
        open={true}
        onOpenChange={() => {}}
        grupo={grupoMock}
        produtos={produtosMock}
        canManageStock={true}
        onProdutosAtualizados={onProdutosAtualizadosMock}
      />,
    );

    const btnsSaida = screen.getAllByRole('button', { name: /Saída/i });
    fireEvent.click(btnsSaida[0]);
    fireEvent.click(screen.getByRole('button', { name: /Confirmar Saída/i }));

    expect(await screen.findByText(/Permissão negada ao atualizar estoque no Supabase/i)).toBeInTheDocument();
    expect(screen.queryByText(/registrada com sucesso/i)).not.toBeInTheDocument();
    expect(onProdutosAtualizadosMock).not.toHaveBeenCalled();
  });
});

