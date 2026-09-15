import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroFaturamentoUnidades from './FinanceiroFaturamentoUnidades';
import * as financeiroApi from '../../utils/financeiroApi';
import * as unidadesApi from '../../utils/unidadesApi';
import * as faturamentoService from '../../services/faturamentoUnidadesService';

describe('FinanceiroFaturamentoUnidades', () => {
  it('renderiza o cabeçalho, KPIs e o quadro esquemático de metas das unidades', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = String(agora.getMonth() + 1).padStart(2, '0');

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-1',
          unidadeNome: 'Cacimba de Areia',
          dataCaixa: `${ano}-${mes}-15`,
          dataRecebimento: `${ano}-${mes}-15`,
          valorDinheiro: 500,
          valorPix: 300,
          valorDebito: 200,
          valorCredito: 0,
          valorOutros: 0,
          valorTotal: 1000,
          status: 'conferido',
          responsavel: 'Igor',
        },
        {
          id: 'cx-2',
          unidadeNome: 'Matriz',
          dataCaixa: `${ano}-${mes}-20`,
          dataRecebimento: `${ano}-${mes}-20`,
          valorDinheiro: 2000,
          valorPix: 1000,
          valorDebito: 500,
          valorCredito: 500,
          valorOutros: 0,
          valorTotal: 4000,
          status: 'conferido',
          responsavel: 'Igor',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Faturamento das Unidades & Metas/i)).toBeInTheDocument();
    expect(screen.getByText(/Faturamento Consolidado/i)).toBeInTheDocument();
    expect(screen.getByText(/Meta Total do Mês/i)).toBeInTheDocument();
    expect(screen.getByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // Permite alternar para o modo de cards detalhados
    const btnDetalhado = screen.getByRole('button', { name: /Cards Detalhados/i });
    fireEvent.click(btnDetalhado);
    expect(screen.getByText(/Selecione ou busque uma unidade para visualizar os Cards Detalhados/i)).toBeInTheDocument();

    // Ao digitar no campo de busca/seleção, as informações aparecem
    const inputBusca = screen.getByPlaceholderText(/Digite para buscar ou selecione a unidade/i);
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });
    expect(await screen.findAllByText('Matriz')).toBeDefined();
    expect(await screen.findByText(/Progresso da Meta/i)).toBeInTheDocument();

    // Permite alternar para o modo de metas diárias
    const btnDiario = screen.getByRole('button', { name: /^Metas Diárias$/i });
    fireEvent.click(btnDiario);
    expect(await screen.findByText(/Dia 01/i)).toBeInTheDocument();
  }, 15000);

  it('no mês de Agosto/2026 ou posterior, ativa modelo independente e exibe botões de importação', async () => {
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-julho',
          unidadeNome: 'Matriz',
          dataCaixa: '2026-07-20',
          dataRecebimento: '2026-07-20',
          valorTotal: 5000,
          valorDinheiro: 2000,
          valorPix: 2000,
          valorDebito: 500,
          valorCredito: 500,
          valorOutros: 0,
          status: 'conferido',
          responsavel: 'Igor',
        },
        {
          id: 'cx-agosto-antigo',
          unidadeNome: 'Matriz',
          dataCaixa: '2026-08-10',
          dataRecebimento: '2026-08-10',
          valorTotal: 999999, // Caixa diário de receita que deve ser CORTADO no novo modelo
          valorDinheiro: 999999,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          status: 'conferido',
          responsavel: 'Igor',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Altera para Agosto de 2026
    const selects = screen.getAllByRole('combobox');
    const selectMesEl = selects[0]; // mes
    const selectAnoEl = selects[1]; // ano

    fireEvent.change(selectAnoEl, { target: { value: '2026' } });
    fireEvent.change(selectMesEl, { target: { value: '8' } }); // Agosto

    await waitFor(() => {
      expect(screen.getByText(/Fechamento Mensal Independente/i)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /Importar Planilha/i })[0]).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /Baixar Modelo/i })[0]).toBeInTheDocument();
    });

    // O valor do caixa diário de 999999 foi desvinculado
    expect(screen.queryByText(/R\$ 999\.999,00/i)).not.toBeInTheDocument();

    // Alterna para o modo diário para checar o aviso de hiato
    const inputBusca = screen.getByPlaceholderText(/Digite para buscar ou selecione a unidade/i);
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });

    const btnDiario = screen.getByRole('button', { name: /^Metas Diárias$/i });
    fireEvent.click(btnDiario);

    expect(await screen.findByText(/Metas Diárias em Hiato Operacional/i)).toBeInTheDocument();
  }, 15000);

  it('não exibe o botão de expandir nem a fórmula na tabela, mantendo períodos anteriores via modal dedicado', async () => {
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-teste',
          unidadeNome: 'Matriz',
          dataCaixa: '2026-06-15',
          dataRecebimento: '2026-06-15',
          valorTotal: 3000,
          valorDinheiro: 1000,
          valorPix: 2000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          status: 'conferido',
          responsavel: 'Operador',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // 1. Os cabeçalhos de Mês Anterior, Mês 2, Mês 3 e Ano Anterior NÃO devem estar presentes na tabela
    expect(screen.queryByRole('columnheader', { name: /Mês Anterior/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Mês 2/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Mês 3/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Ano Anterior/i })).not.toBeInTheDocument();

    // 2. O botão "Expandir Colunas na Tabela" e o badge da fórmula NÃO devem existir
    expect(screen.queryByRole('button', { name: /Expandir Colunas na Tabela/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Fórmula: =MÉDIA/i)).not.toBeInTheDocument();

    // 3. O botão "Ver Períodos Anteriores" existe e abre o modal dedicado de histórico
    const btnVerPeriodos = screen.getByRole('button', { name: /Ver Períodos Anteriores/i });
    expect(btnVerPeriodos).toBeInTheDocument();

    fireEvent.click(btnVerPeriodos);
    expect(await screen.findByText(/Faturamentos Históricos de Referência/i)).toBeInTheDocument();
    expect(screen.getByText(/4 Meses de Referência/i)).toBeInTheDocument();

    // Fecha o modal pelo botão Fechar
    const btnFecharModal = screen.getByRole('button', { name: /^Fechar$/i });
    fireEvent.click(btnFecharModal);
    expect(screen.queryByText(/Faturamentos Históricos de Referência/i)).not.toBeInTheDocument();
  }, 15000);

  it('unifica e não duplica unidades com variações de prefixo, caixa alta ou grafia', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'UNIDADE MATRIZ', slug: 'matriz', cidade: 'Patos' },
      { id: 'u-2', nome: 'Catingueira', slug: 'catingueira', cidade: 'Catingueira' },
      { id: 'u-3', nome: 'Santa Gertrudes', slug: 'sta-gertrudes', cidade: 'Santa Gertrudes' },
      { id: 'u-4', nome: 'São José do Sabugi', slug: 'sj-sabugi', cidade: 'São José do Sabugi' },
    ]);

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-1',
          unidadeNome: 'Matriz',
          dataCaixa: '2025-01-10',
          dataRecebimento: '2025-01-10',
          valorTotal: 5000,
          status: 'conferido',
          responsavel: 'Operador',
        },
        {
          id: 'cx-2',
          unidadeNome: 'UNIDADE MATRIZ',
          dataCaixa: '2025-01-12',
          dataRecebimento: '2025-01-12',
          valorTotal: 3000,
          status: 'conferido',
          responsavel: 'Operador',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Altera para Janeiro de 2025 (onde a planilha modelo possui CATINGUEIRA e STA GERTRUDES em caixa alta)
    const selects = screen.getAllByRole('combobox');
    const selectMesEl = selects[0];
    const selectAnoEl = selects[1];

    fireEvent.change(selectAnoEl, { target: { value: '2025' } });
    fireEvent.change(selectMesEl, { target: { value: '1' } }); // Janeiro

    expect(await screen.findByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // Verifica que "Catingueira" e "CATINGUEIRA" aparecem em exatamente uma linha da tabela
    const catingueiraRows = screen.queryAllByRole('row').filter((row) =>
      row.textContent?.toLowerCase().includes('catingueira')
    );
    expect(catingueiraRows).toHaveLength(1);

    // Verifica que "Santa Gertrudes" e "STA GERTRUDES" foram unificados em uma linha
    const staGertrudesRows = screen.queryAllByRole('row').filter((row) =>
      row.textContent?.toLowerCase().includes('gertrudes')
    );
    expect(staGertrudesRows).toHaveLength(1);

    // Verifica que "São José do Sabugi" e "SJ Sabugi" foram unificados em uma linha
    const sabugiRows = screen.queryAllByRole('row').filter((row) =>
      row.textContent?.toLowerCase().includes('sabugi')
    );
    expect(sabugiRows).toHaveLength(1);

    // Verifica que "UNIDADE MATRIZ" e "Matriz" foram unificados em uma linha
    const matrizRows = screen.queryAllByRole('row').filter((row) =>
      row.textContent?.toLowerCase().includes('matriz')
    );
    expect(matrizRows).toHaveLength(1);
  }, 15000);

  it('permite abrir o modal de configuração de unidades, ajustar metas e faturamento e refletir na tabela', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
      { id: 'u-2', nome: 'Cacimba de Areia', slug: 'cacimba', cidade: 'Cacimba' },
    ]);

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-1',
          unidadeNome: 'Matriz',
          dataCaixa: '2026-08-10',
          dataRecebimento: '2026-08-10',
          valorTotal: 5000,
          status: 'conferido',
          responsavel: 'Igor',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // 1. Clica no botão "Configurar Unidades"
    const btnConfig = screen.getAllByRole('button', { name: /Configurar Unidades/i })[0];
    expect(btnConfig).toBeInTheDocument();
    fireEvent.click(btnConfig);

    // 2. Modal abre com o título e listagem
    expect(await screen.findByText(/Configuração das Unidades \(Faturamento e Metas\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Ajuste quais unidades operam com faturamento comercial/i)).toBeInTheDocument();

    // 3. Verifica filtros rápidos e ações em lote
    expect(screen.getByRole('button', { name: /Todas com Meta/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Todas sem Meta/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Restaurar Padrão/i })).toBeInTheDocument();

    // 4. Fecha o modal pelo botão Cancelar
    const btnCancelar = screen.getByRole('button', { name: /Cancelar/i });
    fireEvent.click(btnCancelar);
    expect(screen.queryByText(/Configuração das Unidades \(Faturamento e Metas\)/i)).not.toBeInTheDocument();
  }, 15000);

  it('exibe simultaneamente os botões de Importar Planilha e Importar Diário e permite abrir o modal de importação diária', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Altera para Agosto de 2026 (novo modelo ativo)
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '8' } });

    // Ambos os botões devem estar presentes
    expect(await screen.findByRole('button', { name: /Importar Planilha/i })).toBeInTheDocument();
    const btnDiario = screen.getByRole('button', { name: /Importar Diário/i });
    expect(btnDiario).toBeInTheDocument();

    // Clica em "Importar Diário" e o modal dedicado deve se abrir
    fireEvent.click(btnDiario);
    expect(await screen.findByText(/Importação de Faturamento Diário \(Dia a Dia\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Data de Referência do Movimento/i)).toBeInTheDocument();

    // Fecha o modal de importação diária
    const btnCancelar = screen.getByRole('button', { name: /Cancelar/i });
    fireEvent.click(btnCancelar);
    expect(screen.queryByText(/Importação de Faturamento Diário \(Dia a Dia\)/i)).not.toBeInTheDocument();
  }, 15000);

  it('soma o faturamento diário lançado dia a dia para concluir a meta de cada unidade e exibe no modo diário', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });

    // Mock de lançamentos diários nos dias 01 e 02 somando R$ 15.000,00 para a Matriz
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue({
      ano: 2026,
      mes: 8,
      itens: [
        {
          id: 'fatdia_2026-08-01_matriz',
          ano: 2026,
          mes: 8,
          dia: 1,
          data: '2026-08-01',
          unidadeNome: 'Matriz',
          valorTotal: 8000,
          valorPix: 5000,
          valorDinheiro: 3000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
        },
        {
          id: 'fatdia_2026-08-02_matriz',
          ano: 2026,
          mes: 8,
          dia: 2,
          data: '2026-08-02',
          unidadeNome: 'Matriz',
          valorTotal: 7000,
          valorPix: 4000,
          valorDinheiro: 3000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
        },
      ],
      nomeArquivoOrigem: 'movimento_01_02.xlsx',
      importadoEm: '2026-08-02T18:00:00.000Z',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Altera para Agosto de 2026 (novo modelo ativo)
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '8' } });

    // O total diário de 15.000 (8000 + 7000) deve ser somado no Faturamento Atual da Matriz
    await waitFor(() => {
      // Badge com o número de dias lançados
      expect(screen.getByText(/2 dia\(s\)/i)).toBeInTheDocument();
    });

    // Alterna para o modo diário
    const inputBusca = screen.getByPlaceholderText(/Digite para buscar ou selecione a unidade/i);
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });

    const btnModoDiario = screen.getByRole('button', { name: /^Metas Diárias$/i });
    fireEvent.click(btnModoDiario);

    // O aviso de faturamento diário ativo na unidade deve ser exibido
    expect(await screen.findByText(/Faturamento Diário Ativo \(2 dia\(s\) registrado\(s\) no mês\)/i)).toBeInTheDocument();

    // Os valores dos dias 01 (8000) e 02 (7000) devem estar visíveis no calendário diário
    expect(screen.getByText(/R\$ 8\.000,00/i)).toBeInTheDocument();
    expect(screen.getByText(/R\$ 7\.000,00/i)).toBeInTheDocument();
  }, 15000);

  it('oculta unidades inativas em /app/configuracoes/unidades no mês atual e futuros, preserva em meses anteriores e reexibe ao reativar', async () => {
    // Mock de unidades onde Catingueira está inativa e Teixeira está ativa
    let catingueiraAtiva = false;
    vi.spyOn(unidadesApi, 'listarUnidades').mockImplementation(async () => [
      {
        id: 'u-1',
        slug: 'catingueira',
        nome: 'Catingueira',
        cidade: 'Catingueira',
        ativo: catingueiraAtiva,
      },
      {
        id: 'u-2',
        slug: 'teixeira',
        nome: 'Teixeira',
        cidade: 'Teixeira',
        ativo: true,
      },
      {
        id: 'u-3',
        slug: 'matriz',
        nome: 'Matriz',
        cidade: 'Patos',
        ativo: true,
      },
    ]);

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-catingueira-passado',
          unidadeNome: 'Catingueira',
          dataCaixa: '2026-08-10',
          dataRecebimento: '2026-08-10',
          valorTotal: 3500,
          status: 'conferido',
          responsavel: 'Admin',
        },
        {
          id: 'cx-teixeira-atual',
          unidadeNome: 'Teixeira',
          dataCaixa: '2026-09-10',
          dataRecebimento: '2026-09-10',
          valorTotal: 4200,
          status: 'conferido',
          responsavel: 'Admin',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Seleciona Setembro de 2026 (mês atual)
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '9' } });

    // No mês atual, Teixeira deve aparecer, mas Catingueira (inativa) NÃO deve aparecer
    await waitFor(() => {
      expect(screen.getByText('Teixeira')).toBeInTheDocument();
    });
    expect(screen.queryByText('Catingueira')).not.toBeInTheDocument();

    // No modal de Configuração das Unidades, Catingueira também não deve aparecer no mês atual
    const btnAbrirConfig = screen.getAllByRole('button', { name: /Configurar Unidades/i })[0];
    fireEvent.click(btnAbrirConfig);
    expect(await screen.findByText(/Configuração das Unidades \(Faturamento e Metas\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Unidades desativadas em/i)).toBeInTheDocument();
    expect(screen.queryByText('Catingueira')).not.toBeInTheDocument();

    // Fecha o modal
    const btnCancelarConfig = screen.getByRole('button', { name: /Cancelar/i });
    fireEvent.click(btnCancelarConfig);

    // Agora navega para um MÊS ANTERIOR: Agosto de 2026
    fireEvent.change(selects[0], { target: { value: '8' } });

    // Em mês anterior, o histórico é preservado: Catingueira DEVE aparecer na tabela com badge 'Desativada no Cadastro'
    await waitFor(() => {
      expect(screen.getByText('Catingueira')).toBeInTheDocument();
      expect(screen.getByText(/Desativada no Cadastro/i)).toBeInTheDocument();
    });

    // Agora REATIVA a unidade Catingueira e volta para o mês atual (Setembro/2026)
    catingueiraAtiva = true;
    fireEvent.change(selects[0], { target: { value: '9' } });

    // Dispara evento de reativação de unidade
    window.dispatchEvent(new CustomEvent('unidades_status_updated', { detail: { slug: 'catingueira', desativada: false } }));

    // Ao reativar, Catingueira DEVE voltar a aparecer no mês atual
    await waitFor(() => {
      expect(screen.getByText('Catingueira')).toBeInTheDocument();
    });
  }, 15000);
});

