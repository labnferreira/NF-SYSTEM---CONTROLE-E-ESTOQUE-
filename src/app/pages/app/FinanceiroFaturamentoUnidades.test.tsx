import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { jsPDF } from 'jspdf';
import FinanceiroFaturamentoUnidades from './FinanceiroFaturamentoUnidades';
import * as financeiroApi from '../../utils/financeiroApi';
import * as unidadesApi from '../../utils/unidadesApi';
import * as faturamentoService from '../../services/faturamentoUnidadesService';
import * as planilhaParser from '../../utils/planilhaFaturamentoParser';
import fs from 'node:fs';
import * as comissoesService from '../../services/comissoesService';
import * as prefeiturasApi from '../../utils/prefeiturasFaturamentoApi';
import * as planosSaudeApi from '../../utils/planosSaudeFaturamentoApi';

describe('FinanceiroFaturamentoUnidades', () => {
  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    try {
      const arquivos = fs.readdirSync('.');
      arquivos.forEach((arq) => {
        if (arq.startsWith('Quadro_Esquematico_') && arq.endsWith('.pdf')) {
          fs.unlinkSync(arq);
        }
      });
    } catch {}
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

    // Permite alternar para o modo de comissões e garante que os cards consolidados de faturamento e formas de pagamento não apareçam
    const btnComissoes = screen.getByRole('button', { name: /^Comissões$/i });
    fireEvent.click(btnComissoes);
    expect(screen.queryByText(/Faturamento Consolidado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Meta Total do Mês/i)).not.toBeInTheDocument();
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
      expect(screen.getByText(/Matriz/i)).toBeInTheDocument();
    });

    // Alterna para o modo diário
    const inputBusca = screen.getByPlaceholderText(/Digite para buscar ou selecione a unidade/i);
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });

    const btnModoDiario = screen.getByRole('button', { name: /^Metas Diárias$/i });
    fireEvent.click(btnModoDiario);

    // O aviso de faturamento diário ativo na unidade deve ser exibido
    expect(await screen.findByText(/Faturamento Diário Ativo \(2 dia\(s\) registrado\(s\) no mês\)/i, {}, { timeout: 10000 })).toBeInTheDocument();

    // Os valores dos dias 01 (8000) e 02 (7000) devem estar visíveis no calendário diário
    expect(screen.getByText(/R\$ 8\.000,00/i)).toBeInTheDocument();
    expect(screen.getByText(/R\$ 7\.000,00/i)).toBeInTheDocument();
  }, 15000);

  it('oculta unidades inativas em /app/configuracoes/unidades no mês atual e futuros, preserva em meses anteriores e reexibe ao reativar', async () => {
    vi.setSystemTime(new Date(2026, 8, 15, 10, 0, 0)); // Setembro/2026
    try {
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
    } finally {
      vi.useRealTimers();
    }
  }, 25000);

  it('no modal Visualizar Meios de Pagamento, exibe a apuração dos meios e permite Lançar Caixa do Dia em Metas Diárias com soma exata dos 5 meios', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos', ativo: true },
    ]);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
      excluidos: [],
    });
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    const mockSalvarDiario = vi.spyOn(faturamentoService, 'salvarFaturamentoDiarioUnidadesMes').mockResolvedValue({} as any);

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

    // Aguarda o botão de Visualizar Meios de Pagamento na tabela de faturamento
    const botoesMeios = await screen.findAllByTitle(/Visualizar meios de pagamento da unidade/i, {}, { timeout: 10000 });
    expect(botoesMeios.length).toBeGreaterThan(0);
    fireEvent.click(botoesMeios[0]);

    // Modal de Visualizar Meios de Pagamento aberto
    expect(await screen.findByRole('heading', { name: /Visualizar Meios de Pagamento/i })).toBeInTheDocument();
    expect(screen.getByText(/Valor Total Faturado \(Soma dos Meios\)/i)).toBeInTheDocument();

    // Clica no botão "+ Lançar Caixa do Dia" para registrar metas diárias
    const btnLancarCaixa = screen.getByRole('button', { name: /\+ Lançar Caixa do Dia/i });
    fireEvent.click(btnLancarCaixa);

    // Modal de Lançamento em Metas Diárias aberto
    expect(await screen.findByRole('heading', { name: /Lançamento em Metas Diárias/i })).toBeInTheDocument();
    const modalLancamento = screen.getByRole('heading', { name: /Lançamento em Metas Diárias/i }).closest('.fixed')!;

    // Identifica os 5 meios de pagamento
    expect(within(modalLancamento).getByText(/^Dinheiro \(Espécie\)$/i)).toBeInTheDocument();
    expect(within(modalLancamento).getByText(/^Pix$/i)).toBeInTheDocument();
    expect(within(modalLancamento).getByText(/^Cartão de Débito$/i)).toBeInTheDocument();
    expect(within(modalLancamento).getByText(/^Cartão de Crédito$/i)).toBeInTheDocument();
    expect(within(modalLancamento).getByText(/Outros \(Convênios, Cheques, Outras Maneiras\)/i)).toBeInTheDocument();

    // Inputs das formas de pagamento
    const inputDinheiro = within(modalLancamento).getByLabelText(/^Dinheiro \(Espécie\)$/i);
    const inputPix = within(modalLancamento).getByLabelText(/^Pix$/i);
    const inputOutros = within(modalLancamento).getByLabelText(/Outros \(Convênios, Cheques, Outras Maneiras\)/i);

    fireEvent.change(inputDinheiro, { target: { value: '100000' } }); // R$ 1.000,00
    fireEvent.change(inputPix, { target: { value: '50000' } });       // R$ 500,00
    fireEvent.change(inputOutros, { target: { value: '250000' } });   // R$ 2.500,00

    // O total faturado do dia reflete a soma exata: 1000 + 500 + 2500 = 4000
    expect(within(modalLancamento).getByText(/R\$ 4\.000,00/i)).toBeInTheDocument();

    // Clica no botão Salvar Caixa do Dia
    const btnSalvar = within(modalLancamento).getByRole('button', { name: /Salvar Caixa do Dia/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(mockSalvarDiario).toHaveBeenCalledWith(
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
        'Lançamento Metas Diárias'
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
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue(null);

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
    const btnGerenciar = await screen.findByRole('button', { name: /Ver Lançamentos/i }, { timeout: 10000 });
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

  it('modal de meios de pagamento é somente visualização — sem inputs editáveis e sem botão Salvar Faturamento', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Cacimba de Areia', slug: 'cacimba-de-areia', cidade: 'Cacimba de Areia' },
    ]);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano: 2026,
      mes: 8,
      nomeArquivoOrigem: 'Ajuste',
      importadoEm: new Date().toISOString(),
      itens: [],
    });

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [],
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

    // Clica no botão de Visualizar Meios de Pagamento
    const linhaCacimba = screen.getByText('Cacimba de Areia').closest('tr')!;
    const btnVisualizar = within(linhaCacimba).getByTitle(/Visualizar meios de pagamento/i);
    fireEvent.click(btnVisualizar);

    // O modal deve abrir com o título de visualização
    expect(await screen.findByText(/Visualizar Meios de Pagamento/i)).toBeInTheDocument();

    // Verifica que o aviso de "exclusivamente Metas Diárias" está presente
    expect(screen.getByText(/calculados exclusivamente a partir dos lançamentos em/i)).toBeInTheDocument();

    // Não deve haver botão "Salvar Faturamento"
    expect(screen.queryByRole('button', { name: /Salvar Faturamento/i })).not.toBeInTheDocument();

    // Não deve haver inputs editáveis de formas de pagamento (os inputs placeholder '0,00' que não são readonly)
    const inputsEditaveis = screen.queryAllByPlaceholderText('0,00').filter((inp) => !inp.hasAttribute('readonly'));
    expect(inputsEditaveis.length).toBe(0);

    // Deve haver botão "Fechar" e "Ir para Metas Diárias"
    expect(screen.getByRole('button', { name: /Fechar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ir para Metas Diárias/i })).toBeInTheDocument();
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

  it('não exibe a coluna Dias Rest. no Quadro Esquemático e mantém o cálculo dos dias restantes no ritmo da Meta Diária', async () => {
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

    // A coluna Dias Rest. não deve estar presente no cabeçalho
    expect(screen.queryByRole('columnheader', { name: /Dias Rest\./i })).not.toBeInTheDocument();

    // O cálculo de 6 dias restantes em Setembro no dia 25 continua ativo no tooltip de ritmo diário
    expect(screen.getByTitle(/em 6 dias restantes/i)).toBeInTheDocument();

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

    // As colunas de Meta e % Base foram removidas a pedido do usuário
    expect(screen.queryByText('% Base')).not.toBeInTheDocument();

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
    const tabPortoSeguro = screen.getByRole('button', { name: /^Porto Seguro & Ajuda$/i });
    fireEvent.click(tabPortoSeguro);

    // Altera o valor da Ajuda de Custo para R$ 350,00
    const inputAjuda = screen.getByLabelText(/Ajuda de Custo Fixa/i);
    fireEvent.change(inputAjuda, { target: { value: '350' } });

    // No novo fluxo sequencial, o botão Salvar aparece exclusivamente no módulo final (Aba 5)
    const tabFinal = screen.getByRole('button', { name: /^Especiais$/i });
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
    const tabPortoAjuda = await screen.findByRole('button', { name: /^Porto Seguro & Ajuda$/i });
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
    const tabFinal = screen.getByRole('button', { name: /^Especiais$/i });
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
  }, 15000);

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
    const tabTox = await screen.findByRole('button', { name: /^Desconto Toxicológico$/i });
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
    const tabFinal = screen.getByRole('button', { name: /^Especiais$/i });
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
    const tabFinal = await screen.findByRole('button', { name: /^Especiais$/i });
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

  it('garante que comissões especiais e bases de prefeituras vinculadas são restritas ao mês de referência e não vazam para meses sem pagamentos', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});

    // Matriz está vinculada a 'Prefeitura de Patos'
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({
      'Prefeitura de Patos': 'Matriz',
    });
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({
      'Prefeitura de Patos': 'Matriz',
    });

    // Nenhum pagamento de prefeitura registrado no mês atual
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);

    // Simula que a regra herdada/salva de outro mês possuía uma base de prefeitura residual de R$ 10.000,00
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({
      [comissoesService.obterChaveComissao('Matriz')]: {
        unidadeNome: 'Matriz',
        comissaoPrefeituraPercentual: 5,
        comissaoPrefeituraBase: 10000,
        comissoesEspeciais: [
          {
            id: 'esp_pref_auto_Matriz',
            categoria: 'prefeitura',
            nome: 'Prefeitura de Patos',
            percentual: 5,
            base: 10000,
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;

    // Abre o modal de Regras da Matriz
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    const modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed')!;
    const tabEspeciais = await within(modalRegras).findByRole('button', { name: /^Especiais$/i });
    fireEvent.click(tabEspeciais);

    // O banner deve alertar que não há pagamentos registrados no mês atual
    expect(await within(modalRegras).findByText(/Nenhum pagamento registrado com data no mês de/i)).toBeInTheDocument();

    // A base da prefeitura deve estar zerada (0,00) e a previsão de comissões especiais R$ 0,00
    expect(within(modalRegras).getByDisplayValue('0,00')).toBeInTheDocument();
    expect(within(modalRegras).getByText(/Previsão Comissões Especiais:/i)).toBeInTheDocument();
    expect(within(modalRegras).getAllByText(/R\$\s*0,00/i).length).toBeGreaterThan(0);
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
    const tabEspeciais = await screen.findByRole('button', { name: /^Especiais$/i });
    fireEvent.click(tabEspeciais);

    // Deve exibir o banner de pagamentos de prefeituras vinculadas no mês com o valor de R$ 20.000,00
    expect(await screen.findByText(/Pagamentos de Prefeituras Vinculadas/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Prefeitura de Cacimba/i).length).toBeGreaterThan(0);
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
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz' } as any,
      { id: 'u-2', nome: 'Serra Negra', slug: 'serra-negra' } as any,
      { id: 'u-3', nome: 'Teixeira', slug: 'teixeira' } as any,
    ]);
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
    const tabSupervisor = await within(modalRegras).findByRole('button', { name: /^Supervisor de Vendas$/i });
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
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz' } as any,
      { id: 'u-2', nome: 'Serra Negra', slug: 'serra-negra' } as any,
      { id: 'u-3', nome: 'Teixeira', slug: 'teixeira' } as any,
    ]);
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
    const tabBonus = await within(modalRegras).findByRole('button', { name: /^Bônus Meta & Faixas$/i });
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
    let configColabMemoria: any = {};
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockImplementation(async () => configColabMemoria);
    const spySalvarColab = vi
      .spyOn(comissoesService, 'salvarConfiguracaoColaboradoresComissao')
      .mockImplementation(async (cfg) => {
        configColabMemoria = cfg;
        return cfg;
      });

    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    // Catingueira ativa e configurada com 2 divisões de meta
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Catingueira', slug: 'catingueira', ativo: true } as any,
    ]);
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz' } as any,
      { id: 'u-2', nome: 'Serra Negra', slug: 'serra-negra' } as any,
      { id: 'u-3', nome: 'Teixeira', slug: 'teixeira' } as any,
    ]);
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({});

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: 'cat-1',
          ano,
          mes,
          unidadeNome: 'Catingueira',
          divisaoId: 'div_1',
          divisaoNome: 'Recepção',
          valorTotal: 5000,
          valorDinheiro: 2000,
          valorPix: 2000,
          valorDebito: 1000,
          valorCredito: 0,
        },
        {
          id: 'cat-2',
          ano,
          mes,
          unidadeNome: 'Catingueira',
          divisaoId: 'div_2',
          divisaoNome: 'Coleta',
          valorTotal: 3000,
          valorDinheiro: 1000,
          valorPix: 1000,
          valorDebito: 1000,
          valorCredito: 0,
        },
      ],
    });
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
    const headingModal = await screen.findByRole('heading', { name: /Configuração de Colaboradores em Comissões/i });
    expect(headingModal).toBeInTheDocument();
    const modalColab = (headingModal.closest('div.fixed') as HTMLElement)!;

    // Localiza o card de Catingueira no modal
    const cardUnidade = ((await within(modalColab).findByText(/^Catingueira$/i)).closest('div[class*="rounded-2xl border"]') as HTMLElement)!;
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
      const linhasUnidade = screen.getAllByText(/Catingueira/i);
      expect(linhasUnidade.length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText(/Recepção/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Coleta/i).length).toBeGreaterThanOrEqual(1);
    });
  }, 30000);

  it('garante que a meta da Matriz permaneça estável e fixa ao lançar metas diárias, sem modificar nem aumentar sozinha', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;
    const mesStr = String(mes).padStart(2, '0');

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);

    // Configura envelope diário com lançamentos na Matriz somando R$ 10.000
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: 'fatdia-1',
          ano,
          mes,
          dia: 1,
          data: `${ano}-${mesStr}-01`,
          unidadeNome: 'Matriz',
          valorTotal: 5000,
          valorDinheiro: 2000,
          valorPix: 3000,
          valorDebito: 0,
          valorCredito: 0,
        },
        {
          id: 'fatdia-2',
          ano,
          mes,
          dia: 2,
          data: `${ano}-${mesStr}-02`,
          unidadeNome: 'Matriz',
          valorTotal: 5000,
          valorDinheiro: 2000,
          valorPix: 3000,
          valorDebito: 0,
          valorCredito: 0,
        },
      ],
    });

    const configMetasMock = {
      [`Matriz_${ano}_${mes}`]: {
        unidadeNome: 'Matriz',
        ano,
        mes,
        metaManual: 30000,
        diasUteisManual: 20,
        pctAumentoManual: 0,
      },
    };

    // Preenche localStorage e mock do serviço
    localStorage.setItem('financeiro_faturamento_metas_config', JSON.stringify(configMetasMock));
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue(configMetasMock);

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Aguarda carregar dados assíncronos e verificar que a meta mensal é exatamente R$ 30.000,00
    await waitFor(() => {
      const elMatriz = screen.getByText(/^Matriz$/i);
      const trMatriz = elMatriz.closest('tr')!;
      expect(within(trMatriz).getByText(/R\$\s*30\.000,00/i)).toBeInTheDocument();
      // A coluna de Meta Diária deve exibir a Meta Diária Planejada fixa (30.000 / 20 = R$ 1.500,00/d)
      expect(within(trMatriz).getByText(/R\$\s*1\.500,00/i)).toBeInTheDocument();
    }, { timeout: 10000 });
  });

  it('no modal de Configurar Meta, utiliza exclusivamente a Fórmula Corporativa (sem Meta Fixa) e permite ajustar Meta Mensal Resultante e Dias Úteis', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);
    const spySalvarMetas = vi.spyOn(faturamentoService, 'salvarMetasConfigUnidades').mockResolvedValue({});

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Faturamento das Unidades & Metas/i)).toBeInTheDocument();

    // Abre o modal de meta da Matriz
    const botoesMeta = await screen.findAllByRole('button', { name: /^Meta$/i });
    fireEvent.click(botoesMeta[0]);

    // O modal deve abrir com o título "Configurar Meta da Unidade"
    expect(await screen.findByText(/Configurar Meta da Unidade/i)).toBeInTheDocument();

    // NÃO deve possuir o campo "Meta Diária Planejada (R$/dia)" nem opção "Meta Fixa Mensal"
    expect(screen.queryByLabelText(/Meta Diária Planejada/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Meta Fixa Mensal/i })).not.toBeInTheDocument();

    // Deve possuir o campo "Meta Mensal Resultante (R$)" da Fórmula Corporativa
    const inputMetaMensal = screen.getByLabelText(/Meta Mensal Resultante/i);
    expect(inputMetaMensal).toBeInTheDocument();

    // Ao digitar R$ 42.000,00 na meta mensal
    fireEvent.change(inputMetaMensal, { target: { value: '4200000' } });

    // Salva a configuração
    const btnSalvar = screen.getByRole('button', { name: /Salvar Configuração/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/Configurar Meta da Unidade/i)).toBeNull();
    });

    expect(spySalvarMetas).toHaveBeenCalled();
  });

  it('ao mudar o que foi faturado no passado em Metas Diárias, atualiza automaticamente os Faturamentos Históricos de Referência nos meses para a frente', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-sn', nome: 'Serra Negra', slug: 'serra-negra', cidade: 'Serra Negra do Norte', ativo: true },
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});

    // Simula que em Novembro/2026 (M-1 de Dezembro/2026), Serra Negra faturou R$ 37.829,65 em Metas Diárias
    const faturamentoNovembroItens = [
      {
        id: 'fatdia-nov-1',
        ano: 2026,
        mes: 11,
        dia: 10,
        data: '2026-11-10',
        unidadeNome: 'Serra Negra',
        valorTotal: 37829.65,
        valorDinheiro: 11322,
        valorPix: 23988.65,
        valorDebito: 32,
        valorCredito: 2487,
      },
    ];

    const spyDiario = vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockImplementation(async (ano, mes) => {
      if (ano === 2026 && mes === 11) {
        return { ano: 2026, mes: 11, itens: [...faturamentoNovembroItens] };
      }
      return null;
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Seleciona Dezembro de 2026
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '12' } });

    // Aguarda carregar Dezembro e Serra Negra aparecer na tabela
    await waitFor(() => {
      expect(screen.getAllByText(/Dezembro de 2026/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Serra Negra/i)).toBeInTheDocument();
    }, { timeout: 10000 });

    // Localiza a linha de Serra Negra na tabela e abre o modal de meta
    const trSerraNegra = (await screen.findByText(/Serra Negra/i, {}, { timeout: 10000 })).closest('tr')!;
    const btnMeta = within(trSerraNegra).getByRole('button', { name: /^Meta$/i });
    fireEvent.click(btnMeta);

    // Aguarda o modal abrir e exibir no campo Mês Anterior (Nov) o valor de R$ 37.829,65 apurado em Metas Diárias
    expect(await screen.findByRole('heading', { name: /Configurar Meta da Unidade/i }, { timeout: 10000 })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('37.829,65', {}, { timeout: 10000 })).toBeInTheDocument();

    // Fecha o modal
    const btnCancelar = screen.getByRole('button', { name: /Cancelar/i });
    fireEvent.click(btnCancelar);
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Configurar Meta da Unidade/i })).not.toBeInTheDocument();
    }, { timeout: 10000 });

    // Agora simula que o faturamento de Novembro foi alterado (adicionando mais R$ 2.000,00 -> totalizando R$ 39.829,65)
    faturamentoNovembroItens.push({
      id: 'fatdia-nov-2',
      ano: 2026,
      mes: 11,
      dia: 15,
      data: '2026-11-15',
      unidadeNome: 'Serra Negra',
      valorTotal: 2000,
      valorDinheiro: 1000,
      valorPix: 1000,
      valorDebito: 0,
      valorCredito: 0,
    });

    const chamadasIniciais = spyDiario.mock.calls.length;

    // Dispara evento de sincronização
    window.dispatchEvent(new Event('faturamento_remoto_atualizado'));

    // Aguarda o recarregamento refletir na tela (o Card do Mês Anterior atualiza para R$ 39.829,65)
    await waitFor(() => {
      expect(screen.getByText(/39\.829,65/i)).toBeInTheDocument();
    }, { timeout: 10000 });

    // Localiza a unidade e clica para abrir o modal de meta novamente
    const trAtualizado = (await screen.findByText(/Serra Negra/i, {}, { timeout: 10000 })).closest('tr')!;
    const btnMetaAtualizado = within(trAtualizado).getByRole('button', { name: /^Meta$/i });
    fireEvent.click(btnMetaAtualizado);

    // O modal deve refletir os R$ 39.829,65 atualizados automaticamente
    expect(await screen.findByRole('heading', { name: /Configurar Meta da Unidade/i }, { timeout: 10000 })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('39.829,65', {}, { timeout: 10000 })).toBeInTheDocument();
  }, 20000);

  it('sincroniza alterações de % e metas feitas em outro computador via nuvem e atualiza a tela automaticamente', async () => {
    sessionStorage.setItem('labstock.session', JSON.stringify({ role: 'gestor', matrizSlug: 'matriz-teste' }));

    const agora = new Date();
    const anoAtual = agora.getFullYear();
    const mesAtual = agora.getMonth() + 1;
    const chave = `Serra Negra_${anoAtual}_${mesAtual}`;

    let metasNuvem: Record<string, any> = {
      [chave]: {
        unidadeNome: 'Serra Negra',
        ano: anoAtual,
        mes: mesAtual,
        pctAumentoManual: 0.1,
        metaManual: 35000,
      },
    };

    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockImplementation(async () => metasNuvem);
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockImplementation(async () => ({
      ano: anoAtual,
      mes: mesAtual,
      itens: [
        {
          id: 'fat-sn-1',
          unidade: 'Serra Negra',
          faturamento: 30000,
          meta: metasNuvem[chave]?.metaManual || 35000,
          pctAumento: metasNuvem[chave]?.pctAumentoManual || 0.1,
          faturamentoMesAnt: 32000,
          faturamentoAnoAnt: 28000,
          faturamentoMes2: 31000,
          faturamentoMes3: 29000,
          mediaBase: 30000,
          formasPagamento: { dinheiro: 10000, pix: 15000, debito: 2500, credito: 2500, outros: 0 },
        },
      ],
      metasCustomizadas: metasNuvem,
    }));
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({
      'serra negra': {
        unidadeNome: 'Serra Negra',
        temFaturamento: true,
        temMeta: true,
        visivelNoFaturamento: true,
      },
    });

    render(
      <MemoryRouter initialEntries={['/app/financeiro/faturamento/unidades']}>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Aguarda carregar e exibir a tabela esquemática
    expect(await screen.findByText(/Serra Negra/i, {}, { timeout: 10000 })).toBeInTheDocument();
    expect(screen.getAllByText(/35\.000,00/i).length).toBeGreaterThan(0);

    // Simula que outro computador alterou a % para 25% e a meta para R$ 45.000,00 na nuvem
    metasNuvem = {
      [chave]: {
        unidadeNome: 'Serra Negra',
        ano: anoAtual,
        mes: mesAtual,
        pctAumentoManual: 0.25,
        metaManual: 45000,
      },
    };

    // Dispara a sincronização simulando a notificação da nuvem / visibilitychange / foco
    window.dispatchEvent(new Event('faturamento_remoto_atualizado'));

    // Verifica se na tabela já reflete a meta de R$ 45.000,00 e o percentual de +25,0%
    await waitFor(() => {
      expect(screen.getAllByText(/45\.000,00/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/\+25,0%/i)).toBeInTheDocument();
    }, { timeout: 10000 });

    // Abre o modal de meta e verifica se a nova meta e % refletem no formulário
    const tr = (await screen.findByText(/Serra Negra/i, {}, { timeout: 10000 })).closest('tr')!;
    const btnMeta = within(tr).getByRole('button', { name: /^Meta$/i });
    fireEvent.click(btnMeta);

    expect(await screen.findByRole('heading', { name: /Configurar Meta da Unidade/i }, { timeout: 10000 })).toBeInTheDocument();
    // Exibe diretamente a Fórmula Corporativa (sem botão/aba de Meta Fixa Mensal)
    expect(screen.queryByRole('button', { name: /Meta Fixa Mensal/i })).not.toBeInTheDocument();
    expect(await screen.findByDisplayValue('45.000,00', {}, { timeout: 10000 })).toBeInTheDocument();
    const els25 = await screen.findAllByDisplayValue('25', {}, { timeout: 10000 }); expect(els25.length).toBeGreaterThan(0);
  }, 20000);

  it('exibe botão de Salvar Dados no Supabase, persiste os dados na nuvem ao clicar e ativa salvamento automático', async () => {
    sessionStorage.setItem('labstock.session', JSON.stringify({ role: 'gestor', matrizSlug: 'matriz-teste' }));

    const spySalvarMetas = vi.spyOn(faturamentoService, 'salvarMetasConfigUnidades').mockResolvedValue({});
    const spySalvarConfig = vi.spyOn(faturamentoService, 'salvarConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});

    render(
      <MemoryRouter initialEntries={['/app/financeiro/faturamento/unidades']}>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // O botão de salvar no Supabase deve estar visível
    const btnSalvar = await screen.findByRole('button', { name: /Salvar Dados no Supabase/i }, { timeout: 10000 });
    expect(btnSalvar).toBeInTheDocument();

    // Clica para salvar
    fireEvent.click(btnSalvar);

    // Deve chamar as funções de persistência no Supabase
    await waitFor(() => {
      expect(spySalvarMetas).toHaveBeenCalled();
      expect(spySalvarConfig).toHaveBeenCalled();
    });

    expect(await screen.findByText(/Salvo na Nuvem/i, {}, { timeout: 10000 })).toBeInTheDocument();
    expect(localStorage.getItem('financeiro_faturamento_auto_sync_ativo')).toBe('true');
  }, 20000);

  it('ao abrir o modal de meta, os Faturamentos Históricos de Referência exibem exatamente os valores reais apurados e são bloqueados para edição', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-sn', nome: 'Serra Negra', slug: 'serra-negra', cidade: 'Serra Negra do Norte', ativo: true },
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});

    // Simula que em Novembro/2026 (M-1 de Dezembro/2026), Serra Negra faturou R$ 30.000,00 no sistema real
    const faturamentoNovembroItens = [
      {
        id: 'fatdia-nov-1',
        ano: 2026,
        mes: 11,
        dia: 10,
        data: '2026-11-10',
        unidadeNome: 'Serra Negra',
        valorTotal: 30000,
        valorDinheiro: 10000,
        valorPix: 20000,
        valorDebito: 0,
        valorCredito: 0,
      },
    ];

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockImplementation(async (ano, mes) => {
      if (ano === 2026 && mes === 11) {
        return { ano: 2026, mes: 11, itens: [...faturamentoNovembroItens] };
      }
      return null;
    });

    const spySalvarMetas = vi.spyOn(faturamentoService, 'salvarMetasConfigUnidades').mockImplementation(async (mapa) => {
      return mapa;
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Seleciona Dezembro de 2026
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '12' } });

    // Localiza a linha de Serra Negra na tabela e abre o modal de meta
    const trSerraNegra = (await screen.findByText(/Serra Negra/i, {}, { timeout: 10000 })).closest('tr')!;
    const btnMeta = within(trSerraNegra).getByRole('button', { name: /^Meta$/i });
    fireEvent.click(btnMeta);

    // O modal deve exibir no campo Mês Anterior o valor apurado do sistema (30.000,00)
    expect(await screen.findByRole('heading', { name: /Configurar Meta da Unidade/i }, { timeout: 10000 })).toBeInTheDocument();
    const inputMesAnt = await screen.findByDisplayValue('30.000,00', {}, { timeout: 10000 });
    expect(inputMesAnt).toBeInTheDocument();

    // Deve possuir o atributo readOnly, impedindo alteração manual
    expect(inputMesAnt).toHaveAttribute('readOnly');

    // Deve exibir o badge indicativo de valores reais apurados e não modificáveis
    expect(screen.getByText(/Real Apurado \(Não modificável\)/i)).toBeInTheDocument();

    // Clica em Salvar Configuração
    const btnSalvar = screen.getByRole('button', { name: /Salvar Configuração/i });
    fireEvent.click(btnSalvar);

    // Aguarda o modal fechar
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Configurar Meta da Unidade/i })).not.toBeInTheDocument();
    });

    expect(spySalvarMetas).toHaveBeenCalled();
  }, 20000);

  it('no botão de ajustar faturamento nos meses anteriores, modifica totalmente o faturamento e não soma no valor existente', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-sn', nome: 'Serra Negra', slug: 'serra-negra', cidade: 'Serra Negra do Norte', ativo: true },
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});

    // Simula que em Novembro/2026 Serra Negra tinha R$ 20.000,00 registrado
    let itensNov = [
      {
        id: 'fatdia-nov-1',
        ano: 2026,
        mes: 11,
        dia: 5,
        data: '2026-11-05',
        unidadeNome: 'Serra Negra',
        valorTotal: 20000,
        valorDinheiro: 5000,
        valorPix: 15000,
        valorDebito: 0,
        valorCredito: 0,
      },
    ];

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockImplementation(async (ano, mes) => {
      if (ano === 2026 && mes === 11) {
        return { ano: 2026, mes: 11, itens: [...itensNov] };
      }
      return null;
    });

    vi.spyOn(faturamentoService, 'ajustarFaturamentoTotalUnidadeMes').mockImplementation(
      async (ano, mes, unidadeNome, novoValorTotal, divisaoId, divisaoNome, formas) => {
        const itemDiarioAjustado = {
          id: `ajuste-test-${Date.now()}`,
          ano,
          mes,
          dia: 1,
          data: `${ano}-${String(mes).padStart(2, '0')}-01`,
          unidadeNome,
          divisaoId,
          divisaoNome,
          valorTotal: novoValorTotal,
          valorDinheiro: formas?.dinheiro || 0,
          valorPix: formas?.pix || 0,
          valorDebito: formas?.debito || 0,
          valorCredito: formas?.credito || 0,
          valorOutros: formas?.outros !== undefined ? formas.outros : (formas ? 0 : novoValorTotal),
          nomeArquivoOrigem: 'Ajuste Manual de Faturamento',
          importadoEm: new Date().toISOString(),
          importadoPor: 'Gestor',
        };
        // Modifica totalmente o faturamento e não soma no valor existente
        itensNov = [itemDiarioAjustado];
        const diarioEnvelope = { ano, mes, itens: itensNov };
        const mensalEnvelope = {
          ano,
          mes,
          itens: [
            {
              id: 'ajuste-mensal-1',
              ano,
              mes,
              unidadeNome,
              divisaoId,
              divisaoNome,
              valorTotal: novoValorTotal,
              valorDinheiro: formas?.dinheiro || 0,
              valorPix: formas?.pix || 0,
              valorDebito: formas?.debito || 0,
              valorCredito: formas?.credito || 0,
            },
          ],
        };
        return { diarioEnvelope, mensalEnvelope };
      }
    );

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // Seleciona Novembro de 2026 (um mês anterior)
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: '2026' } });
    fireEvent.change(selects[0], { target: { value: '11' } });

    // Localiza a linha de Serra Negra na tabela
    const trSerraNegra = (await screen.findByText(/Serra Negra/i, {}, { timeout: 10000 })).closest('tr')!;

    // O faturamento atual exibido deve ser R$ 20.000,00
    expect(within(trSerraNegra).getByText(/20\.000,00/i)).toBeInTheDocument();

    // Clica no botão Ajustar Fat.
    const btnAjustarFat = within(trSerraNegra).getByRole('button', { name: /Ajustar Fat\./i });
    fireEvent.click(btnAjustarFat);

    // O modal abre com o faturamento atual registrado (R$ 20.000,00)
    expect(await screen.findByRole('heading', { name: /Ajustar Faturamento/i }, { timeout: 10000 })).toBeInTheDocument();
    expect(screen.getByText(/Substituição Total de Faturamento/i)).toBeInTheDocument();

    // O usuário altera para R$ 35.000,00
    const inputNovoValor = screen.getByPlaceholderText('0,00');
    fireEvent.change(inputNovoValor, { target: { value: '3500000' } });
    expect(screen.getByDisplayValue('35.000,00')).toBeInTheDocument();

    // Clica em Salvar Faturamento
    const btnSalvar = screen.getByRole('button', { name: /Salvar Faturamento/i });
    fireEvent.click(btnSalvar);

    // Aguarda o modal fechar
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Ajustar Faturamento/i })).not.toBeInTheDocument();
    });

    // O faturamento de Serra Negra agora deve ser R$ 35.000,00 (NÃO soma para 55.000,00!)
    const trAposAjuste = (await screen.findByText(/Serra Negra/i, {}, { timeout: 10000 })).closest('tr')!;
    expect(within(trAposAjuste).getAllByText(/35\.000,00/i).length).toBeGreaterThanOrEqual(1);
    expect(within(trAposAjuste).queryByText(/55\.000,00/i)).not.toBeInTheDocument();
    expect(within(trAposAjuste).queryByText(/20\.000,00/i)).not.toBeInTheDocument();
  }, 20000);

  it('ao colocar mais de um caixa do mesmo dia, o mais novo substitui o mais antigo no Faturamento Diário e não se soma', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;
    const mesStr = String(mes).padStart(2, '0');

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});

    // Simula 2 caixas no mesmo dia (dia 10): um mais antigo de R$ 350 e outro mais novo de R$ 900
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockImplementation(async (a, m) => {
      if (a === ano && m === mes) {
        return {
          ano,
          mes,
          itens: [
            {
              id: 'fatdia-cx-antigo-dia-10',
              ano,
              mes,
              dia: 10,
              data: `${ano}-${mesStr}-10`,
              unidadeNome: 'Matriz',
              valorTotal: 350,
              valorDinheiro: 150,
              valorPix: 200,
              valorDebito: 0,
              valorCredito: 0,
              importadoEm: `${ano}-${mesStr}-10T10:00:00Z`,
            },
            {
              id: 'fatdia-cx-novo-dia-10',
              ano,
              mes,
              dia: 10,
              data: `${ano}-${mesStr}-10`,
              unidadeNome: 'Matriz',
              valorTotal: 900,
              valorDinheiro: 300,
              valorPix: 600,
              valorDebito: 0,
              valorCredito: 0,
              importadoEm: `${ano}-${mesStr}-10T15:00:00Z`,
            },
          ],
        };
      }
      return null;
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    // O faturamento diário consolidado da Matriz deve ser R$ 900,00 (substituindo o antigo de R$ 350,00, NÃO somando para R$ 1.250,00)
    await waitFor(() => {
      const elMatriz = screen.getByText(/^Matriz$/i);
      const trMatriz = elMatriz.closest('tr')!;
      expect(within(trMatriz).getByText(/900,00/i)).toBeInTheDocument();
      expect(within(trMatriz).queryByText(/1\.250,00/i)).not.toBeInTheDocument();
      expect(within(trMatriz).queryByText(/350,00/i)).not.toBeInTheDocument();
    });
  }, 20000);

  it('ao modificar o % de Aumento no modal, preserva o percentual na tabela e sincroniza com a meta resultante sem voltar a 0', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);
    const spySalvarMetas = vi.spyOn(faturamentoService, 'salvarMetasConfigUnidades').mockResolvedValue({});

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Faturamento das Unidades & Metas/i)).toBeInTheDocument();

    const botoesMeta = await screen.findAllByRole('button', { name: /^Meta$/i });
    fireEvent.click(botoesMeta[0]);

    expect(await screen.findByText(/Configurar Meta da Unidade/i)).toBeInTheDocument();

    // Modifica o % de Aumento para 15
    const inputPct = screen.getByPlaceholderText(/Ex: 5 para \+5%/i);
    fireEvent.change(inputPct, { target: { value: '15' } });

    // Salva a configuração
    const btnSalvar = screen.getByRole('button', { name: /Salvar Configuração/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.queryByText(/Configurar Meta da Unidade/i)).toBeNull();
    });

    expect(spySalvarMetas).toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining([expect.stringContaining('Matriz')])
    );

    // O percentual salvo na chamada deve ser 0.15 (15%) e não 0
    const chamadaMetas = spySalvarMetas.mock.calls[0][0];
    const chaveMatriz = Object.keys(chamadaMetas).find((k) => k.startsWith('Matriz'));
    expect(chaveMatriz).toBeDefined();
    expect(chamadaMetas[chaveMatriz!].pctAumentoManual).toBe(0.15);
  });

  it('exibe o Status como Alcançada (verde) e Não Alcançado (amarelo) no quadro esquemático', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
      { id: 'u-2', nome: 'Cacimba de Areia', slug: 'cacimbadeareia', cidade: 'Cacimba' },
    ]);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: '1',
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 10000,
          metaPlanilha: 5000,
          valorDinheiro: 5000,
          valorPix: 5000,
          valorDebito: 0,
          valorCredito: 0,
        },
        {
          id: '2',
          ano,
          mes,
          unidadeNome: 'Cacimba de Areia',
          valorTotal: 1000,
          metaPlanilha: 10000,
          valorDinheiro: 1000,
          valorPix: 0,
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

    // Verifica que o quadro esquemático possui as badges "Alcançada" e "Não Alcançado"
    expect(await screen.findByText('Alcançada')).toBeInTheDocument();
    expect(await screen.findByText('Não Alcançado')).toBeInTheDocument();
  });

  it('ao clicar em Salvar Configuração pela primeira vez, o símbolo e botão de Meta passa de cinza para verde', async () => {
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', cidade: 'Patos' },
    ]);
    vi.spyOn(faturamentoService, 'salvarMetasConfigUnidades').mockResolvedValue({});

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Faturamento das Unidades & Metas/i)).toBeInTheDocument();

    // Localiza o botão Meta na linha da Matriz (inicialmente cinza)
    const btnMeta = await screen.findByRole('button', { name: /^Meta$/i });
    expect(btnMeta).toBeInTheDocument();
    expect(btnMeta.className).toContain('bg-gray-100');
    expect(btnMeta.className).not.toContain('bg-emerald-100');

    // Clica no botão Meta para abrir o modal de configuração
    fireEvent.click(btnMeta);
    expect(await screen.findByRole('heading', { name: /Configurar Meta da Unidade/i })).toBeInTheDocument();

    // Clica em Salvar Configuração
    const btnSalvar = screen.getByRole('button', { name: /Salvar Configuração/i });
    fireEvent.click(btnSalvar);

    // Aguarda o modal fechar
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Configurar Meta da Unidade/i })).toBeNull();
    });

    // O botão e símbolo de Meta da Matriz agora deve estar VERDE (bg-emerald-100)
    await waitFor(() => {
      expect(btnMeta.className).toContain('bg-emerald-100');
      expect(btnMeta.className).toContain('text-emerald-800');
      expect(btnMeta.className).not.toContain('bg-gray-100');
    });
  });

  it('inicia por padrão com sincronização Always-On ativa e exibe o badge Salvo na Nuvem (Automático)', async () => {
    localStorage.clear();
    sessionStorage.setItem('labstock.session', JSON.stringify({ role: 'gestor', matrizSlug: 'matriz-padrao' }));

    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);

    render(
      <MemoryRouter initialEntries={['/app/financeiro/faturamento/unidades']}>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Salvo na Nuvem \(Automático\)/i)).toBeInTheDocument();
    expect(localStorage.getItem('financeiro_faturamento_auto_sync_ativo')).toBe('true');
  });

  it('no Quadro Esquemático de Metas e Faturamento Mensal, abre o modal de exportação em PDF e permite selecionar unidades ou todas', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = String(agora.getMonth() + 1).padStart(2, '0');

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-1',
          unidadeNome: 'Matriz',
          dataCaixa: `${ano}-${mes}-10`,
          dataRecebimento: `${ano}-${mes}-10`,
          valorTotal: 5000,
          valorDinheiro: 2000,
          valorPix: 3000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          status: 'conferido',
          responsavel: 'Igor',
        },
        {
          id: 'cx-2',
          unidadeNome: 'Cacimba de Areia',
          dataCaixa: `${ano}-${mes}-11`,
          dataRecebimento: `${ano}-${mes}-11`,
          valorTotal: 2000,
          valorDinheiro: 1000,
          valorPix: 1000,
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

    expect(await screen.findByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // Mock de save para o ambiente de testes em Node
    (jsPDF.prototype as any).save = function () {
      return this;
    };

    // Localiza e clica no botão "Exportar PDF"
    const btnExportarPdf = screen.getByRole('button', { name: /Exportar PDF/i });
    expect(btnExportarPdf).toBeInTheDocument();
    fireEvent.click(btnExportarPdf);

    // Modal de Exportação em PDF é exibido
    expect(await screen.findByRole('heading', { name: /Exportar Quadro Esquemático em PDF/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Todas as Unidades/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Selecionar Unidades/i })).toBeInTheDocument();
    expect(screen.getByText(/Resumo do Relatório a Ser Gerado/i)).toBeInTheDocument();

    // Alterna para o modo "Selecionar Unidades"
    const btnModoSelecionar = screen.getByRole('button', { name: /Selecionar Unidades/i });
    fireEvent.click(btnModoSelecionar);

    // Controles de seleção são exibidos
    expect(screen.getByPlaceholderText(/Buscar unidade na lista/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Selecionar Todas/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Limpar Seleção/i })).toBeInTheDocument();

    // Clica em "Limpar Seleção"
    const btnLimpar = screen.getByRole('button', { name: /Limpar Seleção/i });
    fireEvent.click(btnLimpar);

    // O botão de download fica desabilitado quando nenhuma unidade está selecionada no modo manual
    const btnDownload = screen.getByRole('button', { name: /Baixar Relatório em PDF/i });
    expect(btnDownload).toBeDisabled();

    // Clica em "Selecionar Todas"
    const btnSelecionarTodas = screen.getByRole('button', { name: /Selecionar Todas/i });
    fireEvent.click(btnSelecionarTodas);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Baixar Relatório em PDF/i })).not.toBeDisabled();
    });

    // Clica em Baixar Relatório em PDF
    fireEvent.click(screen.getByRole('button', { name: /Baixar Relatório em PDF/i }));

    // Deve exibir feedback de sucesso e fechar o modal
    expect(await screen.findByText(/PDF do Quadro Esquemático exportado com sucesso!/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Exportar Quadro Esquemático em PDF/i })).toBeNull();
    });
  }, 20000);

  it('unidades inativas em Quadro Esquemático de Metas e Faturamento Mensal também são inativas em Apuração de Comissões & Bonificações', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz' } as any,
      { id: 'u-2', nome: 'Serra Negra', slug: 'serra-negra' } as any,
      { id: 'u-3', nome: 'Teixeira', slug: 'teixeira' } as any,
    ]);

    // Teixeira está configurada como inativa no faturamento (visivelNoFaturamento = false)
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({
      'matriz': { unidadeNome: 'Matriz', temFaturamento: true, temMeta: true, visivelNoFaturamento: true },
      'serra negra': { unidadeNome: 'Serra Negra', temFaturamento: true, temMeta: true, visivelNoFaturamento: true },
      'teixeira': { unidadeNome: 'Teixeira', temFaturamento: true, temMeta: true, visivelNoFaturamento: false },
    });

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
          metaPlanilha: 40000,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `fat_${ano}_${mes}_sn`,
          ano,
          mes,
          unidadeNome: 'Serra Negra',
          valorTotal: 30000,
          valorDinheiro: 10000,
          valorPix: 20000,
          metaPlanilha: 25000,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `fat_${ano}_${mes}_tx`,
          ano,
          mes,
          unidadeNome: 'Teixeira',
          valorTotal: 15000,
          valorDinheiro: 5000,
          valorPix: 10000,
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

    // Navega para a aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar Apuração de Comissões & Bonificações
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Na tabela de comissões, Matriz e Serra Negra aparecem, mas Teixeira NÃO aparece por padrão
    expect(await screen.findByText(/^Serra Negra$/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Teixeira$/i)).toBeNull();

    // O botão "Todas" deve contabilizar apenas as 2 unidades ativas (Matriz e Serra Negra)
    expect(screen.getByRole('button', { name: /^Todas \(2\)$/i })).toBeInTheDocument();

    // Botão "Mostrar Inativas" deve estar disponível na barra de comissões
    const btnMostrarInativas = screen.getByRole('button', { name: /Mostrar Inativas/i });
    expect(btnMostrarInativas).toBeInTheDocument();

    // Clica em "Mostrar Inativas"
    fireEvent.click(btnMostrarInativas);

    // Agora Teixeira passa a ser exibida na tabela de comissões
    const itemTeixeira = await screen.findByText(/^Teixeira$/i);
    expect(itemTeixeira).toBeInTheDocument();

    // A linha de Teixeira deve ter opacidade reduzida e badge "Inativa"
    const trTeixeira = itemTeixeira.closest('tr')!;
    expect(trTeixeira.className).toContain('opacity-50');
    expect(within(trTeixeira).getByText(/^Inativa$/i)).toBeInTheDocument();
    expect(within(trTeixeira).getByText(/^Unidade Inativa$/i)).toBeInTheDocument();

    // O botão deve ter mudado para "Ocultar Inativas"
    const btnOcultarInativas = screen.getByRole('button', { name: /Ocultar Inativas/i });
    expect(btnOcultarInativas).toBeInTheDocument();

    // Clica em "Ocultar Inativas"
    fireEvent.click(btnOcultarInativas);

    // Teixeira volta a ser ocultada
    await waitFor(() => {
      expect(screen.queryByText(/^Teixeira$/i)).toBeNull();
    });
  }, 20000);

  it('reseta os valores de Base Faturamento em Comissões Especiais Corporativas nos meses seguintes para não repetir valores do mês anterior', async () => {
    localStorage.clear();
    const agora = new Date();
    const anoAtual = agora.getFullYear();
    const mesAtual = agora.getMonth() + 1;
    const mesAnterior = mesAtual === 1 ? 12 : mesAtual - 1;
    const anoMesAnterior = mesAtual === 1 ? anoAtual - 1 : anoAtual;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);

    // Salva no mês anterior uma regra com valores preenchidos em Comissões Especiais Corporativas (PASC e Médico Parceiro)
    const chaveMatriz = comissoesService.obterChaveComissao('Matriz');
    const competenciaMesAnt = `${anoMesAnterior}-${String(mesAnterior).padStart(2, '0')}`;
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({
      [chaveMatriz]: {
        unidadeNome: 'Matriz',
        salarioBase: 1068,
        competenciaBaseEspeciais: competenciaMesAnt,
        comissaoPascPercentual: 5,
        comissaoPascBase: 3500,
        comissaoMedicoPercentual: 5,
        comissaoMedicoBase: 1800,
        comissoesEspeciais: [
          {
            id: 'esp_pasc',
            categoria: 'plano_saude',
            nome: 'PASC',
            percentual: 5,
            base: 3500,
            competenciaBase: competenciaMesAnt,
          },
          {
            id: 'esp_medico',
            categoria: 'medico',
            nome: 'Médico Parceiro',
            percentual: 5,
            base: 1800,
            competenciaBase: competenciaMesAnt,
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    const abaComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(abaComissoes);

    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    const modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed')!;
    const abaEspeciais = await within(modalRegras).findByRole('button', { name: /^Especiais$/i });
    fireEvent.click(abaEspeciais);

    expect(await within(modalRegras).findByText(/Comissões Especiais Corporativas/i)).toBeInTheDocument();
    expect(within(modalRegras).getByText(/Total em bases corporativas:/i).parentElement?.textContent).toMatch(/R\$\s*0,00/);
    expect(within(modalRegras).getAllByDisplayValue('0,00').length).toBeGreaterThanOrEqual(2);
  }, 20000);
  it('na aba de Comissões, exibe layout aprimorado com Visão Essencial por padrão, diretrizes retráteis e permite alternar para Visão Detalhada', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz' } as any,
      { id: 'u-2', nome: 'Serra Negra', slug: 'serra-negra' } as any,
      { id: 'u-3', nome: 'Teixeira', slug: 'teixeira' } as any,
    ]);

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

    // Navega para a aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda o cabeçalho
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // 1. As Diretrizes iniciam recolhidas: o botão "Ver critérios e regras" está presente
    const btnDiretrizes = screen.getByRole('button', { name: /Ver critérios e regras/i });
    expect(btnDiretrizes).toBeInTheDocument();

    // Ao clicar, expande exibindo os cards explicativos
    fireEvent.click(btnDiretrizes);
    expect(await screen.findByText(/^Comissão Variável$/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Porto Seguro$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Bônus por Meta$/i })).toBeInTheDocument();
    expect(screen.getByText(/^Incentivos & Convênios$/i)).toBeInTheDocument();

    // Ao clicar novamente, recolhe
    const btnRecolher = screen.getByRole('button', { name: /Recolher critérios/i });
    fireEvent.click(btnRecolher);
    expect(screen.queryByText(/Percentual sobre as vendas do período, configurado por unidade ou colaborador/i)).toBeNull();

    // 2. Visão Essencial é o padrão: exibe as colunas consolidadas
    expect(screen.getByText('Unidade / Colaborador')).toBeInTheDocument();
    expect(screen.getByText('Faturamento & Meta')).toBeInTheDocument();
    expect(screen.getByText('Comissões & Bônus')).toBeInTheDocument();
    expect(screen.getByText('Incentivos & Extras')).toBeInTheDocument();

    // Não deve poluir a tela com colunas secundárias desnecessárias na visão essencial
    expect(screen.queryByText('Operac.')).toBeNull();
    expect(screen.queryByText('Bônus Padrão')).toBeNull();
    expect(screen.queryByText('Bônus Faixa')).toBeNull();

    // 3. Alterna para Visão Detalhada
    const btnVisaoDetalhada = screen.getByRole('button', { name: /Visão Detalhada/i });
    fireEvent.click(btnVisaoDetalhada);

    // Na visão detalhada, as 13 colunas estão disponíveis para auditoria minuciosa
    expect(await screen.findByText('Operac.')).toBeInTheDocument();
    expect(screen.getByText('Bônus Padrão')).toBeInTheDocument();
    expect(screen.getByText('Bônus Faixa')).toBeInTheDocument();
    expect(screen.getByText('Aj. Custo')).toBeInTheDocument();

    // 4. Retorna para Visão Essencial com 1 clique
    const btnVisaoEssencial = screen.getByRole('button', { name: /Visão Essencial/i });
    fireEvent.click(btnVisaoEssencial);

    expect(screen.queryByText('Operac.')).toBeNull();
    expect(screen.getByText('Comissões & Bônus')).toBeInTheDocument();
  }, 15000);
  it('em Apuração de Comissões, exibe a linha de Comissão prevista simulando o cenário de meta batida', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz' } as any,
    ]);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: 'fat_mtz_prev',
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 30000,
          valorDinheiro: 10000,
          valorPix: 20000,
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

    // Navega para a aba de Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);

    // Aguarda carregar Apuração de Comissões & Bonificações
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    // Deve exibir a linha da unidade Matriz na Visão Essencial sem duplicar linha de previsão
    expect(await screen.findByText(/^Matriz$/i)).toBeInTheDocument();
    expect(screen.queryByText('Comissão prevista')).toBeNull();
    expect(screen.queryByText(/TOTAL PREVISTO \(/i)).toBeNull();

    // Alterna no seletor segmentado para visualizar apenas as Comissões Previstas pelas unidades
    const btnComissaoPrevista = screen.getByRole('button', { name: /Comissão Prevista/i });
    fireEvent.click(btnComissaoPrevista);

    // Deve exibir apenas a visão de Comissão prevista simulando 100% da meta
    expect(await screen.findByText(/^Matriz$/i)).toBeInTheDocument();
    expect(await screen.findByText('Comissão prevista')).toBeInTheDocument();
    expect(screen.getByText(/TOTAL PREVISTO \(/i)).toBeInTheDocument();
  }, 15000);

  it('em Configuração das Unidades, ao dividir uma unidade em 2 ou mais, ela aparece dividida na aba Comissão de Supervisor de Vendas (Aba de Correção) com controle individual', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', ativo: true } as any,
      { id: 'u-2', nome: 'Serra Negra', slug: 'serra-negra', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({});
    const spySalvarConfig = vi
      .spyOn(faturamentoService, 'salvarConfiguracaoUnidades')
      .mockImplementation(async (mapa) => mapa);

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
          id: `fat_${ano}_${mes}_sn`,
          ano,
          mes,
          unidadeNome: 'Serra Negra',
          valorTotal: 30000,
          valorDinheiro: 15000,
          valorPix: 15000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 25000,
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

    // Abre o modal "Configuração das Unidades (Faturamento e Metas)"
    const btnConfigUnidades = await screen.findByRole('button', { name: /Configurar Unidades/i });
    fireEvent.click(btnConfigUnidades);

    const tituloModal = await screen.findByText(/Configuração das Unidades \(Faturamento e Metas\)/i);
    const modal = tituloModal.closest('.fixed') as HTMLElement;
    expect(modal).toBeInTheDocument();

    // Na Aba 1, expande a divisão de metas da unidade Serra Negra
    const textoSerraNegra = within(modal).getByText('Serra Negra');
    const linhaSerraNegra = textoSerraNegra.closest('tr')!;
    const btnDivisao = within(linhaSerraNegra).getByRole('button', { name: /1x \(Única\)/i });
    fireEvent.click(btnDivisao);

    // Divide Serra Negra em 3x
    const btn3x = await within(modal).findByRole('button', { name: /^3x$/i });
    fireEvent.click(btn3x);

    // Muda para a Aba 2: "2. Comissão de Supervisor de Vendas (Aba de Correção)"
    const abaSupervisor = within(modal).getByRole('button', {
      name: /2\. Comissão de Supervisor de Vendas \(Aba de Correção\)/i,
    });
    fireEvent.click(abaSupervisor);

    // Verifica que Serra Negra aparece dividida em 3 linhas com seus nomes de divisão
    expect(await within(modal).findByText('Geral')).toBeInTheDocument();
    expect(within(modal).getByText('Atendente')).toBeInTheDocument();
    expect(within(modal).getByText('Atendente 2')).toBeInTheDocument();

    const linhasSerraNegraSup = within(modal).getAllByText('Serra Negra');
    expect(linhasSerraNegraSup).toHaveLength(3);

    // Desmarca apenas a segunda divisão ("Atendente") do Supervisor de Vendas
    const linhaAtendente = within(modal).getByText('Atendente').closest('tr')!;
    const btnToggleAtendente = within(linhaAtendente).getByRole('button', { name: /SIM \(Participa\)/i });
    fireEvent.click(btnToggleAtendente);

    expect(within(linhaAtendente).getByRole('button', { name: /NÃO \(Não Participa\)/i })).toBeInTheDocument();

    // As outras duas divisões continuam participando
    const linhaGeral = within(modal).getByText('Geral').closest('tr')!;
    const linhaAtendente2 = within(modal).getByText('Atendente 2').closest('tr')!;
    expect(within(linhaGeral).getByRole('button', { name: /SIM \(Participa\)/i })).toBeInTheDocument();
    expect(within(linhaAtendente2).getByRole('button', { name: /SIM \(Participa\)/i })).toBeInTheDocument();

    // Salva as configurações e verifica persistência do participaSupervisorVendas por divisão
    const btnSalvar = within(modal).getByRole('button', { name: /Salvar Configurações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(spySalvarConfig).toHaveBeenCalled();
    });

    const mapaSalvo = spySalvarConfig.mock.calls[0][0];
    const cfgSerra = mapaSalvo['serranegra'];
    expect(cfgSerra).toBeDefined();
    expect(cfgSerra.qtdDivisoes).toBe(3);
    expect(cfgSerra.divisoes).toHaveLength(3);
    expect(cfgSerra.divisoes?.[1].participaSupervisorVendas).toBe(false);
    expect(cfgSerra.divisoes?.[0].participaSupervisorVendas).not.toBe(false);
    expect(cfgSerra.divisoes?.[2].participaSupervisorVendas).not.toBe(false);
  }, 30000);

  it('quando uma unidade está dividida com participação individual no Supervisor de Vendas, a aba 6. Supervisor de Vendas apura e exibe apenas as divisões habilitadas', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Matriz', slug: 'matriz', ativo: true } as any,
      { id: 'u-2', nome: 'Serra Negra', slug: 'serra-negra', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({
      serranegra: {
        unidadeNome: 'Serra Negra',
        temFaturamento: true,
        temMeta: true,
        visivelNoFaturamento: true,
        qtdDivisoes: 2,
        divisoes: [
          { id: 'div_1', nome: 'Geral', ordem: 1, temMeta: true, temFaturamento: true, participaSupervisorVendas: true },
          { id: 'div_2', nome: 'Atendente', ordem: 2, temMeta: true, temFaturamento: true, participaSupervisorVendas: false },
        ],
      },
    });
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({});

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
          id: `fat_${ano}_${mes}_sn_1`,
          ano,
          mes,
          unidadeNome: 'Serra Negra',
          divisaoId: 'div_1',
          divisaoNome: 'Geral',
          divisaoIndex: 0,
          valorTotal: 20000, // bateu meta (20k >= 15k) -> 1% = 200
          valorDinheiro: 10000,
          valorPix: 10000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 15000,
          importadoEm: new Date().toISOString(),
        },
        {
          id: `fat_${ano}_${mes}_sn_2`,
          ano,
          mes,
          unidadeNome: 'Serra Negra',
          divisaoId: 'div_2',
          divisaoNome: 'Atendente',
          divisaoIndex: 1,
          valorTotal: 10000, // desmarcada na aba de correção!
          valorDinheiro: 5000,
          valorPix: 5000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 8000,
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

    // Abre aba de Comissões e modal de regras da Matriz
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    const todasLinhasMatriz = await screen.findAllByText(/^Matriz$/i);
    const linhaMatriz = todasLinhasMatriz[todasLinhasMatriz.length - 1].closest('tr')!;
    const btnEditar = within(linhaMatriz).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    const modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed') as HTMLElement;
    const tabSupervisor = await within(modalRegras).findByRole('button', { name: /^Supervisor de Vendas$/i });
    fireEvent.click(tabSupervisor);

    const switchAtivar = within(modalRegras).getByLabelText(/Ativar Regra de Supervisor de Vendas/i);
    fireEvent.click(switchAtivar);

    // Deve exibir apenas a divisão "Geral" no demonstrativo (Atendente foi desmarcada)
    expect(await within(modalRegras).findByText(/Demonstrativo por Unidade Filial/i)).toBeInTheDocument();
    expect(within(modalRegras).getByText('Geral')).toBeInTheDocument();
    expect(within(modalRegras).queryByText('Atendente')).not.toBeInTheDocument();

    // Comissão esperada: 1% sobre 20.000 = R$ 200,00 (apenas a divisão Geral)
    expect(within(modalRegras).getAllByText(/200,00/).length).toBeGreaterThan(0);
  }, 30000);

  it('na aba 5 de Regras de Remuneração e Comissões, exibe exatamente os planos de saúde cadastrados em /app/financeiro/faturamento-planos-saude', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    const planosOficiais = ['FUSEX', 'PASC', 'SAÚDE CAIXA'];
    localStorage.setItem(planosSaudeApi.STORAGE_KEY_PLANOS_SAUDE, JSON.stringify(planosOficiais));

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u-1', nome: 'Cacimba de Areia', slug: 'cacimba-de-areia', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({});
    vi.spyOn(comissoesService, 'obterRegrasComissaoMes').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({});
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({});
    vi.spyOn(planosSaudeApi, 'obterPlanosSaudeCadastradosRemoto').mockResolvedValue(planosOficiais);

    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: `fat_${ano}_${mes}_cacimba`,
          ano,
          mes,
          unidadeNome: 'Cacimba de Areia',
          valorTotal: 15000,
          valorDinheiro: 10000,
          valorPix: 5000,
          valorDebito: 0,
          valorCredito: 0,
          valorOutros: 0,
          metaPlanilha: 12000,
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

    // Navega para a aba de Comissões e abre o modal Regras de Remuneração e Comissões
    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    const linhasCacimba = await screen.findAllByText(/^Cacimba de Areia$/i);
    const linhaCacimba = linhasCacimba[linhasCacimba.length - 1].closest('tr')!;
    const btnEditar = within(linhaCacimba).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i);
    fireEvent.click(btnEditar);

    const modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed') as HTMLElement;
    // Em unidade filial (não-Matriz), a aba Supervisor de Vendas NÃO deve aparecer
    expect(within(modalRegras).queryByRole('button', { name: /Supervisor de Vendas/i })).not.toBeInTheDocument();
    const tabEspeciais = await within(modalRegras).findByRole('button', { name: /^Especiais$/i });
    fireEvent.click(tabEspeciais);

    // Label deve exibir a quantidade exata de planos cadastrados (3 opções)
    expect(await within(modalRegras).findByText(/Plano de Saúde \(3 opções\)/i)).toBeInTheDocument();

    // O select de plano de saúde deve conter exatamente ['FUSEX', 'PASC', 'SAÚDE CAIXA']
    const selectPlano = within(modalRegras).getByDisplayValue('PASC') as HTMLSelectElement;
    const opcoes = Array.from(selectPlano.options).map((o) => o.value);
    expect(opcoes).toEqual(planosOficiais);
    expect(within(modalRegras).queryByText(/Outro plano de saúde/i)).not.toBeInTheDocument();
    expect(within(modalRegras).queryByText('BRADESCO SAÚDE')).not.toBeInTheDocument();

    // Ao adicionar mais uma comissão especial, usa o próximo plano da lista oficial (FUSEX)
    const btnAddMais = within(modalRegras).getByRole('button', { name: /Adicionar Mais Uma Comissão Especial/i });
    fireEvent.click(btnAddMais);

    expect(await within(modalRegras).findByDisplayValue('FUSEX')).toBeInTheDocument();
  }, 30000);

  it('persiste modificações de valores e remoção de Comissões Especiais Corporativas (inclusive com prefeitura vinculada sem pagamento e para colaboradores)', async () => {
    localStorage.clear();
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = agora.getMonth() + 1;

    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([
      { id: 'u1', nome: 'Matriz', slug: 'matriz', ativo: true } as any,
    ]);
    vi.spyOn(unidadesApi, 'isUnidadeInativaNoCadastro').mockReturnValue(false);
    vi.spyOn(faturamentoService, 'obterConfiguracaoUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterMetasConfigUnidades').mockResolvedValue({});
    vi.spyOn(faturamentoService, 'obterFaturamentoDiarioUnidadesMes').mockResolvedValue(null);
    vi.spyOn(faturamentoService, 'obterFaturamentoUnidadesMes').mockResolvedValue({
      ano,
      mes,
      itens: [
        {
          id: 'fat_matriz_danilo',
          ano,
          mes,
          unidadeNome: 'Matriz',
          valorTotal: 17840.79,
          valorDinheiro: 10000,
          valorPix: 7840.79,
          valorDebito: 0,
          valorCredito: 0,
          metaPlanilha: 38500.86,
          importadoEm: new Date().toISOString(),
        },
      ],
      importadoEm: new Date().toISOString(),
    });

    // Matriz vinculada a HSF sem pagamento no mês
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidadesRemoto').mockResolvedValue({
      HSF: 'Matriz',
    });
    vi.spyOn(prefeiturasApi, 'obterVinculosPrefeiturasUnidades').mockReturnValue({
      HSF: 'Matriz',
    });
    vi.spyOn(prefeiturasApi, 'listarFaturamentosPrefeituras').mockResolvedValue([]);

    vi.spyOn(comissoesService, 'obterConfiguracaoColaboradoresComissao').mockResolvedValue({
      matriz: {
        unidadeNome: 'Matriz',
        separarPorColaboradores: true,
        colaboradores: [
          {
            id: 'colab_2',
            nome: 'Colaborador 2',
            cargo: 'Danilo',
            ativo: true,
            tipoFuncao: 'supervisor',
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    const tabComissoes = await screen.findByRole('button', { name: /^Comissões$/i });
    fireEvent.click(tabComissoes);
    expect(await screen.findByText(/Apuração de Comissões & Bonificações/i)).toBeInTheDocument();

    const elColab = await screen.findByText('Colaborador 2');
    const linhaDanilo = elColab.closest('tr')!;
    fireEvent.click(within(linhaDanilo).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i));

    let modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed') as HTMLElement;
    fireEvent.click(await within(modalRegras).findByRole('button', { name: /^Especiais$/i }));

    // Inicialmente há 3 contratos padrão (PASC, Médico Parceiro, HSF)
    let btnsRemover = within(modalRegras).getAllByTitle(/Remover esta comissão especial/i);
    expect(btnsRemover).toHaveLength(3);

    // Remove o 2º contrato (Médico Parceiro)
    fireEvent.click(btnsRemover[1]);
    btnsRemover = within(modalRegras).getAllByTitle(/Remover esta comissão especial/i);
    expect(btnsRemover).toHaveLength(2);

    // Altera as bases de PASC (R$ 10.000,00) e de HSF (R$ 50.000,00 — maior que 2.5x o faturamento atual!)
    const inputsBase = within(modalRegras).getAllByPlaceholderText('0,00');
    fireEvent.change(inputsBase[0], { target: { value: '1000000' } }); // 10.000,00
    fireEvent.change(inputsBase[1], { target: { value: '5000000' } }); // 50.000,00

    fireEvent.click(within(modalRegras).getByRole('button', { name: /Salvar Regras da Unidade/i }));
    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    // Reabre o modal de Danilo e confirma que os valores e a remoção foram salvos!
    const elColabReabrir = await screen.findByText('Colaborador 2');
    fireEvent.click(
      within(elColabReabrir.closest('tr')!).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i)
    );

    modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed') as HTMLElement;
    fireEvent.click(await within(modalRegras).findByRole('button', { name: /^Especiais$/i }));

    btnsRemover = within(modalRegras).getAllByTitle(/Remover esta comissão especial/i);
    expect(btnsRemover).toHaveLength(2);
    expect(within(modalRegras).queryByDisplayValue('Médico Parceiro')).toBeNull();
    expect(within(modalRegras).getByDisplayValue('10.000,00')).toBeInTheDocument();
    expect(within(modalRegras).getByDisplayValue('50.000,00')).toBeInTheDocument();

    // Agora remove TODAS as comissões restantes e salva
    fireEvent.click(btnsRemover[1]);
    fireEvent.click(within(modalRegras).getAllByTitle(/Remover esta comissão especial/i)[0]);
    fireEvent.click(within(modalRegras).getByRole('button', { name: /Salvar Regras da Unidade/i }));
    await waitFor(() => {
      expect(screen.queryByText(/^Regras de Remuneração e Comissões$/i)).toBeNull();
    });

    // Reabre novamente: deve continuar com 0 contratos (sem recriar os 3 contratos padrão!)
    const elColabVazio = await screen.findByText('Colaborador 2');
    fireEvent.click(
      within(elColabVazio.closest('tr')!).getByTitle(/Editar regras de comissão, colaborador e valores desta unidade/i)
    );
    modalRegras = (await screen.findByText(/^Regras de Remuneração e Comissões$/i)).closest('.fixed') as HTMLElement;
    fireEvent.click(await within(modalRegras).findByRole('button', { name: /^Especiais$/i }));

    expect(
      await within(modalRegras).findByText(/Nenhuma comissão especial corporativa configurada/i)
    ).toBeInTheDocument();
  }, 30000);
});