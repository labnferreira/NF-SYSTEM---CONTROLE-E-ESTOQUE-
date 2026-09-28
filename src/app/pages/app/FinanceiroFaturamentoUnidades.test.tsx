import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroFaturamentoUnidades from './FinanceiroFaturamentoUnidades';
import * as financeiroApi from '../../utils/financeiroApi';
import * as unidadesApi from '../../utils/unidadesApi';
import * as faturamentoService from '../../services/faturamentoUnidadesService';
import * as planilhaParser from '../../utils/planilhaFaturamentoParser';

describe('FinanceiroFaturamentoUnidades', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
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
          valorDinheiro: 0,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          valorTotal: 5000,
          status: 'conferido',
          responsavel: 'Operador',
        },
        {
          id: 'cx-2',
          unidadeNome: 'UNIDADE MATRIZ',
          dataCaixa: '2025-01-12',
          dataRecebimento: '2025-01-12',
          valorDinheiro: 0,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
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

    // Mock de lançamentos diários nos dias 01 e 02 somando R$ 15.000,00 para a Matriz em Agosto/2026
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
      // Badge ou aviso com o número de dias lançados
      expect(screen.getAllByText(/2 dia\(s\)/i).length).toBeGreaterThan(0);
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

    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);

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
    }, { timeout: 10000 });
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
    }, { timeout: 10000 });

    // Agora REATIVA a unidade Catingueira e volta para o mês atual (Setembro/2026)
    catingueiraAtiva = true;
    fireEvent.change(selects[0], { target: { value: '9' } });

    // Dispara evento de reativação de unidade
    window.dispatchEvent(new CustomEvent('unidades_status_updated', { detail: { slug: 'catingueira', desativada: false } }));

    // Ao reativar, Catingueira DEVE voltar a aparecer no mês atual
    await waitFor(() => {
      expect(screen.getByText('Catingueira')).toBeInTheDocument();
    }, { timeout: 10000 });
  }, 25000);

  it('no modal Ajustar Faturamento, o campo OUTROS está disponível, o Valor Total Faturado é readOnly e reflete a soma exata dos 5 meios', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos', ativo: true },
    ]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    const mockSalvar = vi.spyOn(faturamentoService, 'salvarFaturamentoUnidadesMes').mockResolvedValue({} as any);

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Seleciona Agosto de 2026 (novo modelo)
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '8' } });

    await waitFor(() => {
      expect(screen.getByText(/Fechamento Mensal Independente/i)).toBeInTheDocument();
    }, { timeout: 10000 });

    // Aguarda o primeiro botão de edição na tabela de faturamento
    const botoesEditar = await screen.findAllByTitle(/Editar faturamento e formas de pagamento da unidade/i, {}, { timeout: 10000 });
    expect(botoesEditar.length).toBeGreaterThan(0);
    fireEvent.click(botoesEditar[0]);

    // Modal aberto
    expect(await screen.findByText(/Ajustar Faturamento/i)).toBeInTheDocument();
    expect(screen.getByText(/^Valor Total Faturado \(R\$\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/Outros \(Convênios, Cheques, Outras Maneiras\)/i)).toBeInTheDocument();

    // Campo de Valor Total deve ter atributo readOnly (não mutável diretamente)
    const inputTotal = screen.getByTitle(/O valor total é a soma dos 5 meios de faturamento abaixo/i) as HTMLInputElement;
    expect(inputTotal).toHaveAttribute('readonly');

    // Identifica os campos de entrada das formas de pagamento dentro do modal
    const modalAjuste = screen.getByRole('heading', { name: /^Ajustar Faturamento$/i }).closest('.fixed')!;
    const labels = [
      within(modalAjuste).getByText(/^Dinheiro \(Espécie\)$/i),
      within(modalAjuste).getByText(/^Pix$/i),
      within(modalAjuste).getByText(/^Cartão de Débito$/i),
      within(modalAjuste).getByText(/^Cartão de Crédito$/i),
      within(modalAjuste).getByText(/Outros \(Convênios, Cheques, Outras Maneiras\)/i),
    ];
    expect(labels).toHaveLength(5);

    // Altera valores nos campos
    const inputs = screen.getAllByPlaceholderText('0,00');
    // inputs[0] é o total (readOnly)
    // inputs[1] = Dinheiro
    // inputs[2] = Pix
    // inputs[3] = Débito
    // inputs[4] = Crédito
    // inputs[5] = Outros

    fireEvent.change(inputs[1], { target: { value: '100000' } }); // R$ 1.000,00
    fireEvent.change(inputs[2], { target: { value: '50000' } });  // R$ 500,00
    fireEvent.change(inputs[5], { target: { value: '250000' } }); // R$ 2.500,00

    // O total faturado deve refletir a soma exata dos 5 meios: 1000 + 500 + 2500 = 4000
    expect(inputTotal.value).toBe('4.000,00');

    // Clica no botão Salvar Faturamento
    const btnSalvar = screen.getByRole('button', { name: /Salvar Faturamento/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(mockSalvar).toHaveBeenCalledWith(
        2026,
        8,
        expect.arrayContaining([
          expect.objectContaining({
            unidadeNome: expect.any(String),
            valorTotal: 4000,
            valorDinheiro: 1000,
            valorPix: 500,
            valorDebito: 0,
            valorCredito: 0,
            valorOutros: 2500,
          }),
        ]),
        expect.any(String)
      );
    });
  }, 20000);

  it('ao importar planilha diária da Matriz para o dia 16, salva exclusivamente no faturamento diário sem chamar financeiroSalvarCaixaDiario e alimenta o calendário de metas diárias', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockImplementation(async () => [
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);

    const spySalvarCaixa = vi.spyOn(financeiroApi, 'financeiroSalvarCaixaDiario').mockResolvedValue({} as any);
    const spySalvarDiario = vi.spyOn(faturamentoService, 'salvarFaturamentoDiarioUnidadesMes');

    vi.spyOn(planilhaParser, 'processarPlanilhaFaturamentoDiario').mockResolvedValue({
      linhas: [
        {
          data: '2026-09-16',
          dia: 16,
          unidadeOriginal: 'Matriz',
          unidadeIdentificada: 'Matriz',
          unidadeReconhecida: true,
          valorTotal: 2500,
          valorDinheiro: 1000,
          valorPix: 1000,
          valorDebito: 300,
          valorCredito: 200,
          valorOutros: 0,
        },
      ],
      totalGeral: 2500,
      totalDinheiro: 1000,
      totalPix: 1000,
      totalDebito: 300,
      totalCredito: 200,
      totalOutros: 0,
      qtdDiasDetectados: 1,
      qtdUnidades: 1,
      diasIdentificados: ['2026-09-16'],
      tipoLayoutDetectado: 'relatorio_movimento_diario',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Seleciona Setembro de 2026
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '9' } });

    // Alterna para modo 'Metas Diárias' da Matriz
    const inputBusca = screen.getByPlaceholderText(/Digite para buscar ou selecione a unidade/i);
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });

    const btnModoDiario = screen.getByRole('button', { name: /^Metas Diárias$/i });
    fireEvent.click(btnModoDiario);

    await waitFor(() => {
      expect(screen.getByText(/Dia 16/i)).toBeInTheDocument();
    });

    // Clica diretamente no card do Dia 16 para abrir a importação rápida daquele dia
    const cardDia16 = screen.getByTitle(/Clique para importar o movimento do Dia 16/i);
    fireEvent.click(cardDia16);

    // O modal deve estar aberto com a data do dia 16 selecionada
    expect(await screen.findByText(/16\/09\/2026/i)).toBeInTheDocument();

    // Simula upload do arquivo diário
    const inputArquivo = document.querySelector('input[type="file"]') as HTMLInputElement;
    const fakeFile = new File(['fake content'], 'movimento_dia_16_matriz.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    fireEvent.change(inputArquivo, { target: { files: [fakeFile] } });

    // Aguarda prévia carregar com o botão de confirmar habilitado
    const btnConfirmar = await screen.findByRole('button', { name: /Confirmar e Gravar Faturamento Diário/i });
    await waitFor(() => {
      expect(btnConfirmar).not.toBeDisabled();
    });
    fireEvent.click(btnConfirmar);

    // Deve ter gravado exclusivamente no faturamento diário sem acoplar com caixas de receita
    await waitFor(() => {
      expect(spySalvarDiario).toHaveBeenCalledWith(
        2026,
        9,
        expect.arrayContaining([
          expect.objectContaining({
            unidadeNome: 'Matriz',
            data: '2026-09-16',
            valorTotal: 2500,
          }),
        ]),
        expect.any(String)
      );
      // NUNCA deve gravar em financeiroSalvarCaixaDiario
      expect(spySalvarCaixa).not.toHaveBeenCalled();
    });
  }, 20000);

  it('ao clicar em Limpar Todos os Dias, chama limparFaturamentoDiarioMes e limpa os lançamentos imediatamente', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const spyLimpar = vi.spyOn(faturamentoService, 'limparFaturamentoDiarioMes').mockResolvedValue();

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue({
      ano: 2026,
      mes: 9,
      itens: [
        {
          id: 'fatdia-16',
          ano: 2026,
          mes: 9,
          dia: 16,
          data: '2026-09-16',
          unidadeNome: 'Matriz',
          valorTotal: 2500,
          valorDinheiro: 1000,
          valorPix: 1500,
          valorDebito: 0,
          valorCredito: 0,
        },
      ],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Seleciona Setembro de 2026
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '9' } });

    // Clica no botão para gerenciar os lançamentos diários do mês
    const btnGerenciar = await screen.findByRole('button', { name: /^Ver$/i });
    fireEvent.click(btnGerenciar);

    // O modal abre mostrando o dia 16
    expect(await screen.findByText(/Dia 16 \(16\/09\/2026\)/i)).toBeInTheDocument();

    // Clica em "Limpar Todos os Dias"
    const btnLimpar = screen.getByRole('button', { name: /Limpar Todos os Dias/i });
    fireEvent.click(btnLimpar);

    // Deve ter chamado a rotina de limpeza definitiva
    await waitFor(() => {
      expect(spyLimpar).toHaveBeenCalledWith(2026, 9);
    });
  }, 20000);

  it('não duplica nem soma valores de caixas avulsos ao salvar ajuste de faturamento da unidade em Agosto/2026', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Cacimba de Areia', slug: 'cacimba-de-areia', cidade: 'Cacimba de Areia' },
    ]);

    let envelopeArmazenado: any = {
      ano: 2026,
      mes: 8,
      nomeArquivoOrigem: 'Ajuste',
      importadoEm: new Date().toISOString(),
      itens: [],
    };

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockImplementation(async () => envelopeArmazenado);
    vi.spyOn(faturamentoService, 'salvarFaturamentoUnidadesMes').mockImplementation(async (a, m, itens, arq) => {
      envelopeArmazenado = {
        ano: a,
        mes: m,
        nomeArquivoOrigem: arq,
        importadoEm: new Date().toISOString(),
        itens,
      };
      return envelopeArmazenado;
    });

    // Simula caixas avulsos existentes da unidade em Agosto/2026 que totalizam R$ 8.744,00
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-1',
          unidadeNome: 'Cacimba de Areia',
          dataCaixa: '2026-08-10',
          dataRecebimento: '2026-08-10',
          valorDinheiro: 5133,
          valorPix: 1735,
          valorDebito: 294,
          valorCredito: 1582,
          valorOutros: 0,
          valorTotal: 8744,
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

    // Seleciona Agosto de 2026 (novo modelo)
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '8' } });

    await waitFor(() => {
      expect(screen.getByText('Cacimba de Areia')).toBeInTheDocument();
    });

    // Clica no botão de Ajustar Faturamento (ícone de edição do novo modelo na linha de Cacimba de Areia)
    const linhaCacimba = screen.getByText('Cacimba de Areia').closest('tr')!;
    const btnEditar = within(linhaCacimba).getByTitle(/Editar faturamento e formas de pagamento da unidade/i);
    fireEvent.click(btnEditar);

    expect(await screen.findByText(/Ajustar Faturamento/i)).toBeInTheDocument();

    // Preenche os valores exatos da Foto 1:
    // Dinheiro: 5.477,00 | Pix: 2.734,00 | Débito: 294,00 | Crédito: 1.582,00 | Outros: 0,00
    // Total esperado: 10.087,00
    const inputsEditaveis = screen.getAllByPlaceholderText('0,00').filter((inp) => !inp.hasAttribute('readonly'));
    // inputsEditaveis: 0: Dinheiro, 1: Pix, 2: Débito, 3: Crédito, 4: Outros
    fireEvent.change(inputsEditaveis[0], { target: { value: '547700' } }); // Dinheiro: 5.477,00
    fireEvent.change(inputsEditaveis[1], { target: { value: '273400' } }); // Pix: 2.734,00
    fireEvent.change(inputsEditaveis[2], { target: { value: '29400' } });  // Débito: 294,00
    fireEvent.change(inputsEditaveis[3], { target: { value: '158200' } }); // Crédito: 1.582,00
    fireEvent.change(inputsEditaveis[4], { target: { value: '0' } });      // Outros: 0,00

    // O total faturado deve ser 10.087,00 (5477 + 2734 + 294 + 1582)
    const inputTotal = screen.getByDisplayValue('10.087,00');
    expect(inputTotal).toBeInTheDocument();

    // Clica em Salvar Faturamento
    const btnSalvar = screen.getByRole('button', { name: /Salvar Faturamento/i });
    fireEvent.click(btnSalvar);

    // Após salvar, o modal se fecha e a tabela deve refletir exatamente R$ 10.087,00 (NÃO 18.831,00!)
    await waitFor(() => {
      expect(screen.queryByText(/Ajustar Faturamento/i)).not.toBeInTheDocument();
    });

    // Verifica que o faturamento da unidade na tabela reflete exatamente R$ 10.087,00 (NÃO 18.831,00)
    await waitFor(() => {
      const linhaCacimbaAtualizada = screen.getByText('Cacimba de Areia').closest('tr')!;
      expect(within(linhaCacimbaAtualizada).getAllByText(/10\.087,00/).length).toBeGreaterThanOrEqual(1);
      expect(within(linhaCacimbaAtualizada).getByText(/Déb:\s*R\$\s*294,00/i)).toBeInTheDocument();
      expect(within(linhaCacimbaAtualizada).getByText(/Créd:\s*R\$\s*1\.582,00/i)).toBeInTheDocument();
      expect(within(linhaCacimbaAtualizada).getByText(/Din:\s*R\$\s*5\.477,00/i)).toBeInTheDocument();
      expect(within(linhaCacimbaAtualizada).getByText(/Pix:\s*R\$\s*2\.734,00/i)).toBeInTheDocument();
    });

    // Garante que os valores duplicados da Foto 2 (18.831, 588, 3.164) NÃO existem na tela
    expect(screen.queryByText(/18\.831,00/)).not.toBeInTheDocument();
    expect(screen.queryByText(/588,00/)).not.toBeInTheDocument();
    expect(screen.queryByText(/3\.164,00/)).not.toBeInTheDocument();
  }, 20000);

  it('no modal de importação diária, exibe a unidade reconhecida e layout idêntico ao mensal mesmo quando o arquivo tem nome diferente (ex: SJ Espinharas.xls)', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockImplementation(async () => [
      { id: 'u-1', nome: 'São José do Egito', slug: 'sao-jose-do-egito', cidade: 'São José do Egito', ativo: true },
    ]);

    vi.spyOn(planilhaParser, 'processarPlanilhaFaturamentoDiario').mockResolvedValue({
      linhas: [
        {
          data: '2026-09-16',
          dia: 16,
          unidadeOriginal: 'São José do Egito',
          unidadeIdentificada: 'São José do Egito',
          unidadeNome: 'São José do Egito',
          unidadeReconhecida: true,
          valorTotal: 92,
          valorDinheiro: 92,
          valorPix: 0,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
        },
      ],
      totalGeral: 92,
      totalDinheiro: 92,
      totalPix: 0,
      totalDebito: 0,
      totalCredito: 0,
      totalOutros: 0,
      qtdDiasDetectados: 1,
      qtdUnidades: 1,
      diasIdentificados: ['2026-09-16'],
      tipoLayoutDetectado: 'relatorio_movimento_diario',
      periodoDetectado: '16/09/2026 a 16/09/2026',
      totalBrutoNominal: 42.37,
      totalAPagar: 8.99,
      qtdReconhecidas: 1,
      qtdNaoReconhecidas: 0,
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Abre o modal de Importação Diária
    const btnAbrirModal = screen.getByRole('button', { name: /Importar Diário/i });
    fireEvent.click(btnAbrirModal);

    expect(await screen.findByText(/Importação de Faturamento Diário \(Dia a Dia\)/i)).toBeInTheDocument();

    // Simula upload do arquivo SJ Espinharas.xls
    const inputArquivo = document.querySelector('input[type="file"]') as HTMLInputElement;
    const fakeFile = new File(['fake content'], 'SJ Espinharas.xls', {
      type: 'application/vnd.ms-excel',
    });
    fireEvent.change(inputArquivo, { target: { files: [fakeFile] } });

    // Deve exibir o banner de Movimento Diário Detalhado com Período e Totais Nominais
    expect(await screen.findByText(/Movimento Diário Detalhado/i)).toBeInTheDocument();
    expect(screen.getByText(/16\/09\/2026 a 16\/09\/2026/i)).toBeInTheDocument();
    expect(screen.getByText(/Total Nominal:/i)).toBeInTheDocument();
    expect(screen.getByText(/A Pagar \(Convênios\):/i)).toBeInTheDocument();

    // Deve exibir na prévia a Unidade Reconhecida "São José do Egito", e NÃO o nome do arquivo "SJ Espinharas"
    expect(screen.getByText('São José do Egito')).toBeInTheDocument();
    expect(screen.getByText(/Prévia das Unidades \(1 de 1 reconhecidas\)/i)).toBeInTheDocument();

    // Status OK visível
    expect(screen.getByText('OK')).toBeInTheDocument();
  });

  it('exibe no Quadro Esquemático de Metas e Faturamento Mensal o valor resultante da soma dos valores dos dias em Metas Diárias', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;
    const mesStr = String(mes).padStart(2, '0');

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz' } as any,
    ]);

    // Lançamentos diários nas Metas Diárias para a Matriz:
    // Dia 1: 1500,00 | Dia 2: 2500,00 -> Total = 4000,00
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `diario_${ano}_${mesStr}_01_matriz`,
          ano,
          mes,
          dia: 1,
          data: `${ano}-${mesStr}-01`,
          unidadeNome: 'Matriz',
          valorTotal: 1500,
          valorDinheiro: 500,
          valorPix: 1000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `diario_${ano}_${mesStr}_02_matriz`,
          ano,
          mes,
          dia: 2,
          data: `${ano}-${mesStr}-02`,
          unidadeNome: 'Matriz',
          valorTotal: 2500,
          valorDinheiro: 1000,
          valorPix: 1500,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          importadoEm: new Date().toISOString(),
        },
      ],
    });

    // Se houvesse envelope mensal legado com outro valor (ex: 50.000), o diário deve prevalecer
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mesStr}_matriz`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 50000,
          valorDinheiro: 10000,
          valorPix: 40000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          importadoEm: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // O Quadro Esquemático deve exibir exatamente R$ 4.000,00 (soma dos dias 1 e 2 das Metas Diárias)
    expect(await screen.findByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();
    const valoresFaturados = await screen.findAllByText(/4\.000,00/);
    expect(valoresFaturados.length).toBeGreaterThan(0);
    expect(screen.getByText(/2d em Metas Diárias/i)).toBeInTheDocument();
  });
});


