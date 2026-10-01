import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroFaturamentoUnidades from './FinanceiroFaturamentoUnidades';
import * as financeiroApi from '../../utils/financeiroApi';
import * as unidadesApi from '../../utils/unidadesApi';
import * as faturamentoService from '../../services/faturamentoUnidadesService';
import * as planilhaParser from '../../utils/planilhaFaturamentoParser';
import * as comissoesService from '../../services/comissoesService';
import * as prefeiturasApi from '../../utils/prefeiturasFaturamentoApi';

describe('FinanceiroFaturamentoUnidades', () => {
  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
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

  it('calcula Dias Rest. com base no mês e dia atual (ex: dia 25 de mês com 30 dias tem 6 dias restantes)', async () => {
    // Simula a data atual como 25 de Setembro de 2026 (Setembro possui 30 dias)
    // 30 - 25 + 1 = 6 dias restantes contando com hoje!
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 8, 25, 10, 0, 0));

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz' } as any,
    ]);

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue(null);

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // Em Setembro/2026 no dia 25 (mês com 30 dias), deve exibir 6d
    expect(await screen.findByText('6d')).toBeInTheDocument();

    vi.useRealTimers();
  }, 15000);

  it('ao clicar em Visualizar Meios de Pagamento, exibe a soma dos meios de pagamento de Metas Diárias e a discriminação por dia', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;
    const mesStr = String(mes).padStart(2, '0');

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz' } as any,
    ]);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue(null);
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
          unidadeId: 'u1',
          unidadeNome: 'Matriz',
          valorTotal: 1500,
          valorDinheiro: 500,
          valorPix: 600,
          valorDebito: 200,
          valorCredito: 100,
          valorOutros: 100,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `diario_${ano}_${mesStr}_02_matriz`,
          ano,
          mes,
          dia: 2,
          data: `${ano}-${mesStr}-02`,
          unidadeId: 'u1',
          unidadeNome: 'Matriz',
          valorTotal: 2500,
          valorDinheiro: 1000,
          valorPix: 800,
          valorDebito: 300,
          valorCredito: 200,
          valorOutros: 200,
          importadoEm: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Aguarda o carregamento das metas diárias na página
    expect(await screen.findByText(/2d em Metas Diárias/i)).toBeInTheDocument();

    const linhaMatriz = (await screen.findByText(/^Matriz$/i)).closest('tr')!;
    const btnVisualizar = within(linhaMatriz).getByTitle(/Visualizar meios de pagamento da unidade/i);
    fireEvent.click(btnVisualizar);

    // Modal aberto com o título "Visualizar Meios de Pagamento"
    expect(await screen.findByRole('heading', { name: /Visualizar Meios de Pagamento/i })).toBeInTheDocument();

    // Total Faturado deve ser R$ 4.000,00 (1500 + 2500)
    const totais = await screen.findAllByText(/4\.000,00/);
    expect(totais.length).toBeGreaterThan(0);

    // Dinheiro deve ser 500 + 1000 = 1.500,00
    const dinheiros = await screen.findAllByText(/1\.500,00/);
    expect(dinheiros.length).toBeGreaterThan(0);

    // Pix deve ser 600 + 800 = 1.400,00
    const pixs = await screen.findAllByText(/1\.400,00/);
    expect(pixs.length).toBeGreaterThan(0);

    // Deve exibir o badge "Soma de Metas Diárias (2d)"
    expect(screen.getByText(/Soma de Metas Diárias \(2d\)/i)).toBeInTheDocument();

    // Deve discriminar os dias na tabela de Metas Diárias
    expect(screen.getByText(/Dia 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Dia 2/i)).toBeInTheDocument();
  });

  it('ao voltar uma unidade para 1 divisão única, a tabela de quadro esquemático não deixa resíduo Geral e atualiza com a soma total', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    // Envelope mensal tem 2 itens residuais (div-1 Geral R$ 5.000 e div-2 Atendente R$ 3.000)
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_sn_div1`,
          ano,
          mes,
          unidadeNome: 'Serra Negra',
          divisaoId: 'div-1',
          divisaoNome: 'Geral',
          divisaoIndex: 1,
          valorTotal: 5000,
          valorDinheiro: 2000,
          valorPix: 3000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `fat_${ano}_${mes}_sn_div2`,
          ano,
          mes,
          unidadeNome: 'Serra Negra',
          divisaoId: 'div-2',
          divisaoNome: 'Atendente',
          divisaoIndex: 2,
          valorTotal: 3000,
          valorDinheiro: 1000,
          valorPix: 2000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    // Unidade configurada com qtdDivisoes = 1 (voltou a ser unidade única)
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({
      serranegra: {
        unidadeNome: 'Serra Negra',
        qtdDivisoes: 1,
        divisoes: [],
        temFaturamento: true,
        temMeta: true,
        visivelNoFaturamento: true,
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Aguarda carregar
    expect(await screen.findByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // Localiza a linha de Serra Negra
    const linhaSN = (await screen.findByText(/^Serra Negra$/i)).closest('tr')!;

    // Não deve conter badge "Geral" nem "Atendente" na coluna de unidade
    expect(within(linhaSN).queryByText(/^Geral$/i)).toBeNull();
    expect(within(linhaSN).queryByText(/^Atendente$/i)).toBeNull();

    // O faturamento da linha deve ser a soma total de ambas as divisões (5000 + 3000 = R$ 8.000,00)
    expect(within(linhaSN).getAllByText(/8\.000,00/).length).toBeGreaterThanOrEqual(1);
  });

  it('em Apuração de Comissões, permite separar unidades por colaboradores exibindo linhas individuais com comissões independentes', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    // Configura colaboradores para Matriz
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({
      matriz: {
        unidadeNome: 'Matriz',
        separarPorColaboradores: true,
        colaboradores: [
          {
            id: 'colab_maria',
            nome: 'Maria Silva',
            cargo: 'Atendente',
            ativo: true,
          },
          {
            id: 'colab_joao',
            nome: 'João Santos',
            cargo: 'Gerente',
            ativo: true,
          },
        ],
      },
    });

    // Envelope mensal com faturamento na Matriz
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 50000,
          valorDinheiro: 20000,
          valorPix: 30000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 40000,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    // Regras de comissão distintas para cada colaborador
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({
      matriz__colab_colab_maria: {
        unidadeNome: 'Matriz',
        colaboradorId: 'colab_maria',
        nomeColaborador: 'Maria Silva',
        cargoColaborador: 'Atendente',
        salarioBase: 2000,
        comissaoHojePercentual: 1.5,
        portoSeguro: 2500,
        ajudaCusto: 200,
      },
      matriz__colab_colab_joao: {
        unidadeNome: 'Matriz',
        colaboradorId: 'colab_joao',
        nomeColaborador: 'João Santos',
        cargoColaborador: 'Gerente',
        salarioBase: 3500,
        comissaoHojePercentual: 3.0,
        portoSeguro: 4000,
        ajudaCusto: 500,
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Deve exibir o cabeçalho de Apuração de Comissões
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Deve exibir os badges dos dois colaboradores na tabela
    expect(await screen.findByText('Maria Silva')).toBeInTheDocument();
    expect(await screen.findByText('João Santos')).toBeInTheDocument();

    // Maria Silva tem comissão de 1,5%
    expect(screen.getByText('1,5%')).toBeInTheDocument();

    // João Santos tem comissão de 3%
    expect(screen.getByText('3%')).toBeInTheDocument();

    // O botão "Separar por Colaboradores" está visível
    expect(screen.getByRole('button', { name: /Separar por Colaboradores/i })).toBeInTheDocument();
  });

  it('no modal Configuração de Colaboradores em Comissões, o botão Fazer Divisão ativa a separação e permite adicionar novos colaboradores', async () => {
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    const spySalvarColab = vi.spyOn(comissoesService, 'salvarConfiguracaoColaboradoresComissao').mockImplementation(async (cfg) => cfg);

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Clica no botão Separar por Colaboradores
    const btnSeparar = await screen.findByRole('button', { name: /Separar por Colaboradores/i });
    fireEvent.click(btnSeparar);

    // O modal deve estar aberto com o título "Configuração de Colaboradores em Comissões"
    expect(await screen.findByRole('heading', { name: /Configuração de Colaboradores em Comissões/i })).toBeInTheDocument();

    // Encontra o botão "Fazer Divisão" da primeira unidade disponível
    const botoesFazerDivisao = await screen.findAllByRole('button', { name: /Fazer Divisão/i });
    expect(botoesFazerDivisao.length).toBeGreaterThan(0);
    fireEvent.click(botoesFazerDivisao[0]);

    // Ao clicar em Fazer Divisão, o badge muda para "Divisão Ativa" e a lista de colaboradores aparece
    expect(await screen.findByText(/Divisão Ativa/i)).toBeInTheDocument();
    expect(screen.getByText(/Colaboradores Cadastrados nesta Unidade:/i)).toBeInTheDocument();

    // Botão Adicionar Colaborador deve estar presente e funcional
    const btnAdd = screen.getByRole('button', { name: /Adicionar Colaborador/i });
    fireEvent.click(btnAdd);

    // Agora devem existir 3 colaboradores (2 iniciais + 1 adicionado)
    expect(screen.getByDisplayValue('Colaborador 3')).toBeInTheDocument();

    // Clica em Salvar Colaboradores
    const btnSalvar = screen.getByRole('button', { name: /Salvar Colaboradores/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(spySalvarColab).toHaveBeenCalled();
      expect(screen.queryByRole('heading', { name: /Configuração de Colaboradores em Comissões/i })).toBeNull();
    });
  });

  it('ao salvar as Regras de Remuneração e Comissões, os novos valores atualizam imediatamente a tabela de Apuração de Comissões & Bonificações', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'salvarRegrasComissaoMes').mockImplementation(async (a, m, regras) => regras);

    // Faturamento e meta para Matriz
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 50000,
          valorDinheiro: 20000,
          valorPix: 30000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 40000,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar a tabela de Apuração de Comissões & Bonificações
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Localiza a linha da Matriz na tabela de comissões
    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    // Modal aberto com o título "Regras de Remuneração e Comissões"
    expect(await screen.findByText(/^Regras de Remuneração e Comissões$/i)).toBeInTheDocument();

    // Navega para a aba "1. Porto Seguro & Ajuda"
    const tabPortoSeguro = screen.getByRole('button', { name: /1\. Porto Seguro & Ajuda/i });
    fireEvent.click(tabPortoSeguro);

    // Altera o valor da Ajuda de Custo para R$ 350,00
    const inputAjuda = screen.getByLabelText(/Ajuda de Custo Fixa/i);
    fireEvent.change(inputAjuda, { target: { value: '350' } });

    // No novo fluxo sequencial, o botão Salvar aparece exclusivamente no módulo final (Aba 5)
    const tabFinal = screen.getByRole('button', { name: /5\. Especiais/i });
    fireEvent.click(tabFinal);

    // Clica em Salvar Regras da Unidade
    const btnSalvar = screen.getByRole('button', { name: /Salvar Regras da Unidade/i });
    fireEvent.click(btnSalvar);

    // O modal deve ser fechado e a linha da Matriz na tabela de comissões deve exibir o novo valor de Ajuda de Custo (R$ 350,00)
    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    const todasLinhasMatrizFim = await screen.findAllByText(/^Matriz$/i);
    const linhaAtualizada = todasLinhasMatrizFim[todasLinhasMatrizFim.length - 1].closest('tr')!;
    expect(within(linhaAtualizada).getByText(/350,00/)).toBeInTheDocument();
  });

  it('em Regras de Remuneração e Comissões, Salário Base e Porto Seguro são a mesma coisa e atualizam sincronizadamente', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'salvarRegrasComissaoMes').mockImplementation(async (a, m, regras) => regras);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz_ps`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 10000,
          valorDinheiro: 5000,
          valorPix: 5000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 20000, // não bateu meta, aciona piso/porto seguro
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar a tabela de Apuração de Comissões & Bonificações
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Localiza a linha da Matriz na tabela de comissões e abre o modal
    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    // Confirma que a Aba 1 se chama "1. Porto Seguro & Ajuda"
    const tabPortoAjuda = await screen.findByRole('button', { name: /1\. Porto Seguro & Ajuda/i });
    expect(tabPortoAjuda).toBeInTheDocument();

    // Na Aba 1, localiza o input Salário Base / Porto Seguro e digita 2800
    const inputPiso = screen.getByLabelText(/Salário Base \/ Porto Seguro/i);
    fireEvent.change(inputPiso, { target: { value: '2800' } });

    // Testa a navegação sequencial: clica no botão do rodapé para avançar para a Aba 2
    const btnAvancarAba2 = screen.getByRole('button', { name: /Avançar para 2\. Desconto Toxicológico/i });
    expect(btnAvancarAba2).toBeInTheDocument();
    fireEvent.click(btnAvancarAba2);

    // Confirma que agora estamos na Aba 2
    expect(await screen.findByText(/2\. Desconto de Exames Toxicológicos na Base de Comissões/i)).toBeInTheDocument();

    // Navega para o módulo final (Aba 5) onde o botão de Salvar está disponível
    const tabFinal = screen.getByRole('button', { name: /5\. Especiais/i });
    fireEvent.click(tabFinal);

    // Clica em Salvar Regras da Unidade (visível exclusivamente no módulo final)
    const btnSalvar = screen.getByRole('button', { name: /Salvar Regras da Unidade/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    // A linha da Matriz deve refletir o Porto Seguro / Salário Base de R$ 2.800,00 (na coluna Porto Seg. e no Salário Total)
    await waitFor(() => {
      const todasLinhasMatrizFim = screen.getAllByText(/^Matriz$/i);
      const linhaAtualizada = todasLinhasMatrizFim[todasLinhasMatrizFim.length - 1].closest('tr')!;
      const elementos2800 = within(linhaAtualizada).getAllByText(/2\.800,00/);
      expect(elementos2800.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('permite configurar e ativar Desconto Toxicológico deduzindo do faturamento para formar a base ("Hoje") da comissão', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'salvarRegrasComissaoMes').mockImplementation(async (a, m, regras) => regras);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz_tox`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 40000,
          valorDinheiro: 20000,
          valorPix: 20000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 50000,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar a tabela de Apuração de Comissões & Bonificações
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Abre o modal de Regras de Remuneração e Comissões da Matriz
    const todasLinhasMatrizInicio = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatrizInicio[todasLinhasMatrizInicio.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    // Confirma presença da Aba 2 "2. Desconto Toxicológico"
    const tabTox = await screen.findByRole('button', { name: /^2\. Desconto Toxicológico$/i });
    expect(tabTox).toBeInTheDocument();
    fireEvent.click(tabTox);

    // Ativa o desconto toxicológico
    const checkboxAtivar = screen.getByRole('checkbox', { name: /Ativo|Desativado/i });
    if (!checkboxAtivar.hasAttribute('checked')) {
      fireEvent.click(checkboxAtivar);
    }

    // Preenche preço e quantidade
    const inputPreco = screen.getByLabelText(/Preço do Toxicológico/i);
    fireEvent.change(inputPreco, { target: { value: '13000' } }); // R$ 130,00 com máscara

    const inputQtd = screen.getByLabelText(/Quantidade Feita no Mês/i);
    fireEvent.change(inputQtd, { target: { value: '10' } });

    // Verifica que o demonstrativo calculou 10 * 130 = R$ 1.300,00 de desconto
    const elementos1300 = screen.getAllByText(/- R\$\s*1\.300,00/i);
    expect(elementos1300.length).toBeGreaterThanOrEqual(1);

    // Testa navegação sequencial pelo rodapé: avançar para 3. Com. Faturamento
    const btnAvancarAba3 = screen.getByRole('button', { name: /Avançar para 3\. Com\. Faturamento|Avançar para 3\. Base/i });
    expect(btnAvancarAba3).toBeInTheDocument();
    fireEvent.click(btnAvancarAba3);

    // Na Aba 3, o banner informa o Desconto Toxicológico da Aba 2
    expect(await screen.findByText(/Desconto Toxicológico Ativo \(Aba 2\)/i)).toBeInTheDocument();

    // Navega para o módulo final (Aba 5) onde o botão de Salvar está disponível
    const tabFinal = screen.getByRole('button', { name: /5\. Especiais/i });
    fireEvent.click(tabFinal);

    // Salva as regras da unidade
    const btnSalvar = screen.getByRole('button', { name: /Salvar Regras da Unidade/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    // Confirma que a tabela de comissões exibe o badge do desconto toxicológico na linha da Matriz
    await waitFor(async () => {
      const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
      const linhaComissaoMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
      expect(within(linhaComissaoMatriz).getByText(/1\.300,00/i)).toBeInTheDocument();
    });
  }, 15000);

  it('permite adicionar e remover comissões especiais corporativas com base em planos de saúde, prefeituras, ONGs e hospitais parceiros', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    const spySalvar = vi.spyOn(comissoesService, 'salvarRegrasComissaoMes').mockImplementation(async (a, m, regras) => regras);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz_esp`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 50000,
          valorDinheiro: 25000,
          valorPix: 25000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 50000,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar a tabela
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Abre o modal de Regras da Matriz
    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    // Confirma que o modal de Regras abriu
    expect(await screen.findByText(/^Regras de Remuneração e Comissões$/i)).toBeInTheDocument();

    // Navega para a Aba 5 (Especiais)
    const tabFinal = await screen.findByRole('button', { name: /5\. Especiais/i });
    fireEvent.click(tabFinal);

    // Confirma que o botão de adicionar comissão está presente na Aba 5
    const btnAdicionar = await screen.findByRole('button', { name: /^Adicionar Comissão$/i });
    expect(btnAdicionar).toBeInTheDocument();

    // Localiza e clica no botão "Adicionar Comissão"
    fireEvent.click(btnAdicionar);

    // Deve ter adicionado um card com dropdown de planos de saúde padrão
    expect(screen.getByDisplayValue('UNIMED')).toBeInTheDocument();

    // Localiza os botões de remover contrato especial
    const btnsRemover = screen.getAllByTitle(/Remover esta comissão especial/i);
    const qtdInicial = btnsRemover.length;
    expect(qtdInicial).toBeGreaterThan(0);

    // Remove um dos contratos clicando no botão da lixeira
    fireEvent.click(btnsRemover[0]);

    // O número de contratos reduziu
    const btnsRemoverApos = screen.getAllByTitle(/Remover esta comissão especial/i);
    expect(btnsRemoverApos.length).toBe(qtdInicial - 1);

    // Salva as regras da unidade no módulo final
    const btnSalvar = screen.getByRole('button', { name: /Salvar Regras da Unidade/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    expect(spySalvar).toHaveBeenCalled();
  }, 30000);

  it('aplica automaticamente pagamentos de prefeituras vinculadas na comissão da unidade no mês correspondente', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;
    const mesStr = String(mes).padStart(2, '0');

    // Mock das prefeituras com pagamento pago no mês atual
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([
      {
        id: 'pref-fat-cacimba-1',
        prefeitura: 'Prefeitura de Cacimba',
        periodoInicial: `${ano}-${mesStr}-01`,
        periodoFinal: `${ano}-${mesStr}-30`,
        numeroNotaFiscal: 'NF-9988',
        dataEmissao: `${ano}-${mesStr}-05`,
        valorFaturamento: 20000,
        acrescimosOuParcelas: 0,
        valorTotal: 20000,
        valorPago: 20000,
        valorPendente: 0,
        vencimento: `${ano}-${mesStr}-20`,
        dataPagamento: `${ano}-${mesStr}-10`,
        status: 'PAGO',
        formaPagamento: 'Transferência Bancária',
        fonteFinanceira: 'FPM',
        observacoes: 'PGTO mês integral',
      },
    ]);

    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({
      'Prefeitura de Cacimba': 'Matriz',
    });

    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({
      'Prefeitura de Cacimba': 'Matriz',
    });

    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    const spySalvar = vi.spyOn(comissoesService, 'salvarRegrasComissaoMes').mockImplementation(async (a, m, regras) => regras);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz_pref`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 50000,
          valorDinheiro: 25000,
          valorPix: 25000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 50000,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar a apuração de comissões
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Localiza a linha da unidade Matriz
    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    expect(linhaMatriz).toBeInTheDocument();

    // Abre o modal de Regras da Matriz
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    // Confirma que o modal de Regras abriu
    expect(await screen.findByText(/^Regras de Remuneração e Comissões$/i)).toBeInTheDocument();

    // Vai para a Aba 5 (Especiais)
    const tabEspeciais = await screen.findByRole('button', { name: /5\. Especiais/i });
    fireEvent.click(tabEspeciais);

    // Deve exibir o banner de pagamentos de prefeituras vinculadas no mês com o valor de R$ 20.000,00
    expect(await screen.findByText(/Pagamentos de Prefeituras Vinculadas/i)).toBeInTheDocument();
    expect(screen.getByText(/Prefeitura de Cacimba/i)).toBeInTheDocument();
    expect(screen.getByText(/Total Pago: R\$ 20\.000,00/i)).toBeInTheDocument();

    // Confirma que o botão de salvar no módulo final está presente e funcional
    const btnSalvar = screen.getByRole('button', { name: /Salvar Regras da Unidade/i });
    expect(btnSalvar).toBeInTheDocument();
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    expect(spySalvar).toHaveBeenCalled();
  }, 30000);

  it('na aba 6. Supervisor de Vendas, calcula comissões sobre filiais excluindo a matriz, com porcentagens mutáveis para meta batida ou não', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz', ativo: true } as any,
      { id: 'u2', nome: 'Cacimba de Areia', slug: 'cacimba-de-areia', ativo: true } as any,
      { id: 'u3', nome: 'Serra Negra', slug: 'serra-negra', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);

    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({});
    const spySalvarRegras = vi.spyOn(comissoesService, 'salvarRegrasComissaoMes').mockImplementation(async (a, m, regras) => regras);

    // Faturamento com Matriz e 2 Filiais
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 50000,
          valorDinheiro: 25000,
          valorPix: 25000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 40000,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `fat_${ano}_${mes}_filial1`,
          ano,
          mes,
          unidadeNome: 'Cacimba de Areia',
          valorTotal: 20000, // bateu meta (20k >= 15k)
          valorDinheiro: 10000,
          valorPix: 10000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 15000,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `fat_${ano}_${mes}_filial2`,
          ano,
          mes,
          unidadeNome: 'Serra Negra',
          valorTotal: 10000, // não bateu meta (10k < 20k)
          valorDinheiro: 5000,
          valorPix: 5000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 20000,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar a apuração de comissões
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Localiza a linha da Matriz para editar as regras
    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    // Confirma abertura do modal
    const modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed')!;
    expect(modalRegras).toBeInTheDocument();

    // Clica na aba "6. Supervisor de Vendas"
    const tabSupervisor = await within(modalRegras).findByRole('button', { name: /6\. Supervisor de Vendas/i });
    fireEvent.click(tabSupervisor);

    // Verifica cabeçalho da aba
    expect(await within(modalRegras).findByText(/Comissão de Supervisor de Vendas/i)).toBeInTheDocument();
    expect(within(modalRegras).getByText(/Todas as Filiais \(Menos Matriz\)/i)).toBeInTheDocument();

    // Ativa o switch de Supervisor de Vendas pelo label acessível
    const switchAtivar = within(modalRegras).getByLabelText(/Ativar Regra de Supervisor de Vendas/i);
    fireEvent.click(switchAtivar);

    // Deve exibir o demonstrativo das filiais (Cacimba de Areia e Serra Negra)
    expect(await within(modalRegras).findByText(/Demonstrativo por Unidade Filial/i)).toBeInTheDocument();
    expect(within(modalRegras).getByText('Cacimba de Areia')).toBeInTheDocument();
    expect(within(modalRegras).getByText('Serra Negra')).toBeInTheDocument();

    // Altera a % de quem bate a meta para 2.0%
    const inputBateu = within(modalRegras).getByPlaceholderText('1.0');
    fireEvent.change(inputBateu, { target: { value: '2.0' } });

    // Altera a % de quem não bate a meta para 1.0%
    const inputNaoBateu = within(modalRegras).getByPlaceholderText('0.5');
    fireEvent.change(inputNaoBateu, { target: { value: '1.0' } });

    // Cacimba de Areia: 20.000 * 2% = 400
    // Serra Negra: 10.000 * 1% = 100
    // Total supervisor = 500
    expect(await within(modalRegras).findAllByText(/500,00/)).toBeDefined();

    // Clica em Salvar Regras da Unidade diretamente na aba 6
    const btnSalvar = within(modalRegras).getByRole('button', { name: /Salvar Regras da Unidade/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    expect(spySalvarRegras).toHaveBeenCalledWith(
      ano,
      mes,
      expect.objectContaining({
        matriz: expect.objectContaining({
          supervisorVendasAtivo: true,
          supervisorPercentualBateuMeta: 2,
          supervisorPercentualNaoBateuMeta: 1,
        }),
      })
    );
  }, 30000);

  it('na aba 4. Bônus Meta & Faixas, suporta operador "se tiver abaixo de R$" e exibe cálculo do bônus padrão sobre a meta estabelecida', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);

    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({});
    const spySalvarRegras = vi.spyOn(comissoesService, 'salvarRegrasComissaoMes').mockImplementation(async (a, m, regras) => regras);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_mtz_bonus`,
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 50000,
          valorDinheiro: 25000,
          valorPix: 25000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 40000, // meta 40k, faturamento 50k (bateu meta)
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
      importadoPor: 'Gestor',
      nomeArquivoOrigem: 'Planilha Teste',
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    const modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed')!;
    expect(modalRegras).toBeInTheDocument();

    // Clica na aba 4. Bônus
    const tabBonus = await within(modalRegras).findByRole('button', { name: /4\. Bônus/i });
    fireEvent.click(tabBonus);

    // Verifica que informa sobre o cálculo sobre a meta estabelecida
    expect(await within(modalRegras).findByText(/Bônus de Meta Batida \(Meta Estabelecida & Faixas\)/i)).toBeInTheDocument();
    expect(within(modalRegras).getByText(/Bônus de Meta Padrão \(% sobre a meta estabelecida ao bater a meta\)/i)).toBeInTheDocument();

    // Clica em "Adicionar Faixa Condicional"
    const btnAddFaixa = within(modalRegras).getByRole('button', { name: /Adicionar Faixa Condicional/i });
    fireEvent.click(btnAddFaixa);

    // Verifica presença do select de operador com a opção "Se tiver abaixo de R$"
    const selectOperador = within(modalRegras).getByDisplayValue(/Se passar de R\$/i);
    expect(selectOperador).toBeInTheDocument();
    expect(within(modalRegras).getByRole('option', { name: /Se tiver abaixo de R\$/i })).toBeInTheDocument();

    // Altera o operador para 'menor' (Se tiver abaixo de R$)
    fireEvent.change(selectOperador, { target: { value: 'menor' } });

    // Avança para a Aba 5 e salva
    const btnAvancar = within(modalRegras).getByRole('button', { name: /Avançar para 5\. Especiais/i });
    fireEvent.click(btnAvancar);

    const btnSalvar = within(modalRegras).getByRole('button', { name: /Salvar Regras da Unidade/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    expect(spySalvarRegras).toHaveBeenCalledWith(
      ano,
      mes,
      expect.objectContaining({
        matriz: expect.objectContaining({
          bonusMetaFaixas: expect.arrayContaining([
            expect.objectContaining({
              operador: 'menor',
            }),
          ]),
        }),
      })
    );
  }, 30000);

  it('em Configuração de Colaboradores em Comissões, permite vincular cada colaborador à divisão de meta correta quando a unidade tiver múltiplas divisões', async () => {
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    const spySalvarColab = vi
      .spyOn(comissoesService, 'salvarConfiguracaoColaboradoresComissao')
      .mockImplementation(async (cfg) => cfg);

    // Catingueira configurada com 2 divisões de meta
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({
      catingueira: {
        unidadeNome: 'Catingueira',
        temFaturamento: true,
        temMeta: true,
        visivelNoFaturamento: true,
        qtdDivisoes: 2,
        divisoes: [
          { id: 'div_1', nome: 'Recepção', temMeta: true, temFaturamento: true },
          { id: 'div_2', nome: 'Coleta', temMeta: true, temFaturamento: true },
        ],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Clica na aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Clica no botão Separar por Colaboradores
    const btnSeparar = await screen.findByRole('button', { name: /Separar por Colaboradores/i });
    fireEvent.click(btnSeparar);

    // O modal deve estar aberto com o título "Configuração de Colaboradores em Comissões"
    expect(await screen.findByRole('heading', { name: /Configuração de Colaboradores em Comissões/i })).toBeInTheDocument();

    // Localiza o card de Catingueira no modal
    const cardUnidade = (await screen.findByText(/^Catingueira$/i)).closest('div[class*="rounded-2xl border"]')!;
    expect(within(cardUnidade).getByText(/2 Metas Divididas/i)).toBeInTheDocument();

    // Clica no botão "Fazer Divisão"
    const btnFazerDivisao = within(cardUnidade).getByRole('button', { name: /Fazer Divisão/i });
    fireEvent.click(btnFazerDivisao);

    // Confirma que os selects de meta foram renderizados para os colaboradores
    await waitFor(() => {
      const selectsMeta = within(cardUnidade).getAllByRole('combobox');
      expect(selectsMeta.length).toBeGreaterThanOrEqual(2);
    });

    // Salva a configuração de colaboradores
    const btnSalvar = screen.getByRole('button', { name: /Salvar Colaboradores/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Configuração de Colaboradores em Comissões/i })).toBeNull();
    });

    expect(spySalvarColab).toHaveBeenCalled();

    // Na tabela de comissões, verifica que as duas divisões de Catingueira aparecem desmembradas
    await waitFor(() => {
      const linhasUnidade = screen.getAllByText(/^Catingueira$/i);
      expect(linhasUnidade.length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/Recepção/i)).toBeInTheDocument();
      expect(screen.getByText(/Coleta/i)).toBeInTheDocument();
    });
  }, 30000);
});



