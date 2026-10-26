import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { jsPDF } from 'jspdf';
import ControleCaixasDevidosView from './ControleCaixasDevidosView';
import { RelatorioCaixasDevidosGeral } from '../services/conciliacaoCaixaFaturamentoService';
import * as pdfGenerator from '../utils/relatorioCaixasDevidosPdf';

describe('ControleCaixasDevidosView', () => {
  const mockRelatorio: RelatorioCaixasDevidosGeral = {
    competencia: '2026-10',
    totalGeralCaixasDevendo: 3,
    totalGeralCaixasEnviados: 10,
    totalUnidadesComAtraso: 1,
    valorGeralRetidoSemEnvio: 4500,
    valorGeralDinheiroSemEnvio: 1200,
    unidadeMaiorAtraso: 'Petrolina',
    maiorAtrasoDiasGeral: 4,
    unidades: [
      {
        unidadeNome: 'Petrolina',
        unidadeCanonico: 'PETROLINA',
        totalDiasFaturados: 5,
        totalCaixasEnviados: 2,
        totalCaixasDevendo: 3,
        totalCaixasNoPrazo: 0,
        valorTotalFaturadoSemCaixa: 4500,
        valorTotalDinheiroSemCaixa: 1200,
        maiorAtrasoDias: 4,
        statusGeral: 'critico',
        diasDevidos: [
          {
            dataFaturamento: '2026-10-14',
            unidadeNome: 'Petrolina',
            unidadeCanonico: 'PETROLINA',
            valorFaturadoTotal: 1500,
            valorDinheiro: 400,
            valorPix: 600,
            valorDebito: 300,
            valorCredito: 200,
            valorOutros: 0,
            dataLimiteEnvio: '2026-10-15',
            diasEmAtraso: 4,
            status: 'em_atraso',
          },
        ],
        todosOsDias: [
          {
            dataFaturamento: '2026-10-14',
            unidadeNome: 'Petrolina',
            unidadeCanonico: 'PETROLINA',
            valorFaturadoTotal: 1500,
            valorDinheiro: 400,
            valorPix: 600,
            valorDebito: 300,
            valorCredito: 200,
            valorOutros: 0,
            dataLimiteEnvio: '2026-10-15',
            diasEmAtraso: 4,
            status: 'em_atraso',
          },
        ],
      },
      {
        unidadeNome: 'Juazeiro',
        unidadeCanonico: 'JUAZEIRO',
        totalDiasFaturados: 8,
        totalCaixasEnviados: 8,
        totalCaixasDevendo: 0,
        totalCaixasNoPrazo: 0,
        valorTotalFaturadoSemCaixa: 0,
        valorTotalDinheiroSemCaixa: 0,
        maiorAtrasoDias: 0,
        statusGeral: 'em_dia',
        diasDevidos: [],
        todosOsDias: [],
      },
    ],
  };

  it('renderiza os KPIs principais e tabela com as unidades', () => {
    render(
      <ControleCaixasDevidosView
        relatorio={mockRelatorio}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={vi.fn()}
      />
    );

    // KPI Total de Caixas Devendo
    expect(screen.getByText(/Caixas Não Enviados \(Atraso\)/i)).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();

    // KPI Unidades com Pendência
    expect(screen.getByText(/Unidades com Pendência/i)).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();

    // Tabela com unidades
    expect(screen.getByText('Petrolina')).toBeInTheDocument();
    expect(screen.getByText('Juazeiro')).toBeInTheDocument();
    expect(screen.getByText('3 caixas')).toBeInTheDocument();
    expect(screen.getAllByText('Em Dia').length).toBeGreaterThan(0);
  });

  it('permite filtrar por busca de nome da unidade', () => {
    render(
      <ControleCaixasDevidosView
        relatorio={mockRelatorio}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={vi.fn()}
      />
    );

    const inputBusca = screen.getByPlaceholderText(/Buscar por nome da unidade/i);
    fireEvent.change(inputBusca, { target: { value: 'Petrolina' } });

    expect(screen.getByText('Petrolina')).toBeInTheDocument();
    expect(screen.queryByText('Juazeiro')).not.toBeInTheDocument();
  });

  it('permite abrir o modal de detalhes e disparar ação de lançar caixa', () => {
    const onLancarCaixa = vi.fn();
    render(
      <ControleCaixasDevidosView
        relatorio={mockRelatorio}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={vi.fn()}
        onLancarCaixa={onLancarCaixa}
      />
    );

    // Clica no botão Ver Detalhes da unidade Petrolina
    const botoesDetalhes = screen.getAllByRole('button', { name: /Ver Detalhes/i });
    fireEvent.click(botoesDetalhes[0]);

    // Modal deve ser exibido com os dias
    expect(screen.getByText(/Histórico diário de conciliação/i)).toBeInTheDocument();
    expect(screen.getByText(/4 dias de atraso/i)).toBeInTheDocument();

    // Clica em Lançar este Caixa
    const btnLancar = screen.getByRole('button', { name: /Lançar este Caixa/i });
    expect(btnLancar).toBeInTheDocument();
    fireEvent.click(btnLancar);

    expect(onLancarCaixa).toHaveBeenCalledWith('Petrolina', '2026-10-14');
  });

  it('exibe badge de duplicidade e permite configurar qual divisão manda caixa para a matriz', async () => {
    const onSalvarRegras = vi.fn();
    const relatorioComDuplicidades: RelatorioCaixasDevidosGeral = {
      ...mockRelatorio,
      unidadesComDuplicidades: [
        {
          unidadeCanonico: 'Serra Negra',
          unidadeNome: 'Serra Negra',
          divisoes: [
            { id: 'div-1', nome: 'Geral / Base', faturamentoTotal: 500 },
            { id: 'div-2', nome: 'Atendente Letícia', faturamentoTotal: 300 },
          ],
          regraAtiva: {
            unidadeNome: 'Serra Negra',
            modoEnvio: 'apenas_divisao',
            divisaoId: 'div-1',
            divisaoNome: 'Geral / Base',
          },
        },
      ],
      unidades: [
        {
          ...mockRelatorio.unidades[0],
          unidadeNome: 'Serra Negra',
          unidadeCanonico: 'Serra Negra',
          temDuplicidades: true,
          duplicidadesIdentificadas: [
            { id: 'div-1', nome: 'Geral / Base', faturamentoTotal: 500 },
            { id: 'div-2', nome: 'Atendente Letícia', faturamentoTotal: 300 },
          ],
          duplicidadeConfigurada: {
            unidadeNome: 'Serra Negra',
            modoEnvio: 'apenas_divisao',
            divisaoId: 'div-1',
            divisaoNome: 'Geral / Base',
          },
        },
      ],
    };

    render(
      <ControleCaixasDevidosView
        relatorio={relatorioComDuplicidades}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={vi.fn()}
        onSalvarRegrasDuplicidades={onSalvarRegras}
      />
    );

    // 1. Deve exibir o botão de configuração no cabeçalho com o contador
    const btnHeaderConfig = screen.getByRole('button', { name: /Configurar Duplicidades/i });
    expect(btnHeaderConfig).toBeInTheDocument();

    // 2. Deve exibir badge na tabela indicando quem envia caixa
    expect(screen.getByText(/Envia caixa:/i)).toBeInTheDocument();
    expect(screen.getByText('Geral / Base')).toBeInTheDocument();

    // 3. Clica no botão Configurar Duplicidades para abrir o modal
    fireEvent.click(btnHeaderConfig);

    expect(screen.getByText(/Configuração de Duplicidades e Envio de Caixas/i)).toBeInTheDocument();
    expect(screen.getByText(/Apenas uma duplicidade\/divisão manda caixa para a matriz/i)).toBeInTheDocument();

    // 4. Seleciona Atendente Letícia
    const btnAtendente = screen.getByRole('button', { name: /Atendente Letícia/i });
    fireEvent.click(btnAtendente);

    // 5. Clica em Salvar Configurações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Configurações/i });
    fireEvent.click(btnSalvar);

    expect(onSalvarRegras).toHaveBeenCalledTimes(1);
    const regrasSalvas = onSalvarRegras.mock.calls[0][0];
    expect(regrasSalvas['serranegra']).toEqual({
      unidadeNome: 'Serra Negra',
      modoEnvio: 'apenas_divisao',
      divisaoId: 'div-2',
      divisaoNome: 'Atendente Letícia',
    });
  });

  it('permite alternar mês e ano através do seletor padrão do sistema', () => {
    const onMudarCompetencia = vi.fn();
    render(
      <ControleCaixasDevidosView
        relatorio={mockRelatorio}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={onMudarCompetencia}
      />
    );

    const selectMes = screen.getByLabelText(/Mês de competência/i) as HTMLSelectElement;
    const selectAno = screen.getByLabelText(/Ano de competência/i) as HTMLSelectElement;

    expect(selectMes.value).toBe('10');
    expect(selectAno.value).toBe('2026');

    // Troca para Novembro (mês 11)
    fireEvent.change(selectMes, { target: { value: '11' } });
    expect(onMudarCompetencia).toHaveBeenCalledWith('2026-11');

    // Troca para o ano 2025
    fireEvent.change(selectAno, { target: { value: '2025' } });
    expect(onMudarCompetencia).toHaveBeenCalledWith('2025-10');
  });

  it('permite abrir o modal de relatório PDF pelo cabeçalho, mostrando apenas unidades devendo caixa', () => {
    const saveMock = vi.fn();
    const spyGerar = vi
      .spyOn(pdfGenerator, 'gerarRelatorioCaixasDevidosPdf')
      .mockImplementation(() => {
        return { save: saveMock, getNumberOfPages: () => 1 } as any;
      });

    render(
      <ControleCaixasDevidosView
        relatorio={mockRelatorio}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={vi.fn()}
      />
    );

    // 1. Clica no botão "Relatório PDF" no cabeçalho
    const btnHeaderPdf = screen.getByRole('button', { name: /Relatório PDF/i });
    expect(btnHeaderPdf).toBeInTheDocument();
    fireEvent.click(btnHeaderPdf);

    // 2. Modal deve ser exibido com seleção de unidade e título
    expect(screen.getByRole('heading', { name: /Relatório de Caixas Não Enviados \(PDF\)/i })).toBeInTheDocument();
    const selectUnidade = screen.getByLabelText(/Selecione a Unidade para o Relatório/i) as HTMLSelectElement;
    expect(selectUnidade).toBeInTheDocument();

    // 3. Verifica que APENAS unidades com caixas devendo aparecem no select (Petrolina aparece, Juazeiro NÃO aparece)
    expect(screen.getByRole('option', { name: /Petrolina/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Juazeiro/i })).not.toBeInTheDocument();

    // 4. Seleciona Petrolina
    fireEvent.change(selectUnidade, { target: { value: 'Petrolina' } });
    expect(selectUnidade.value).toBe('Petrolina');

    // 5. Prévia deve mostrar Petrolina e os caixas pendentes
    expect(screen.getAllByText(/Petrolina/i).length).toBeGreaterThan(0);
    expect(screen.getByText('3 dia(s)')).toBeInTheDocument();

    // 6. Clica no botão "Baixar Relatório em PDF"
    const btnBaixar = screen.getByRole('button', { name: /Baixar Relatório em PDF/i });
    fireEvent.click(btnBaixar);

    expect(spyGerar).toHaveBeenCalledWith(
      expect.objectContaining({
        unidadeSelecionada: 'Petrolina',
        competencia: '2026-10',
      })
    );
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock.mock.calls[0][0]).toContain('Relatorio_Caixas_Nao_Enviados_petrolina_2026-10.pdf');
  });

  it('permite abrir o modal de relatório PDF diretamente pela linha da tabela com a unidade pré-selecionada', () => {
    const saveMock = vi.fn();
    const spyGerar = vi
      .spyOn(pdfGenerator, 'gerarRelatorioCaixasDevidosPdf')
      .mockImplementation(() => {
        return { save: saveMock, getNumberOfPages: () => 1 } as any;
      });

    render(
      <ControleCaixasDevidosView
        relatorio={mockRelatorio}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={vi.fn()}
      />
    );

    // Clica no botão PDF específico de Petrolina na tabela
    const btnPdfLinha = screen.getByTitle(/Gerar relatório PDF dos caixas não enviados de Petrolina/i);
    expect(btnPdfLinha).toBeInTheDocument();
    fireEvent.click(btnPdfLinha);

    // Modal deve abrir com Petrolina selecionada
    expect(screen.getByRole('heading', { name: /Relatório de Caixas Não Enviados \(PDF\)/i })).toBeInTheDocument();
    const selectUnidade = screen.getByLabelText(/Selecione a Unidade para o Relatório/i) as HTMLSelectElement;
    expect(selectUnidade.value).toBe('Petrolina');

    // Baixa o PDF
    const btnBaixar = screen.getByRole('button', { name: /Baixar Relatório em PDF/i });
    fireEvent.click(btnBaixar);
    expect(spyGerar).toHaveBeenCalled();
    expect(saveMock).toHaveBeenCalled();
  });

  it('permite acionar a impressão direta pelo botão Imprimir Direto dentro do modal de relatório PDF', () => {
    const spyImprimir = vi
      .spyOn(pdfGenerator, 'imprimirRelatorioCaixasDevidosPdf')
      .mockReturnValue(true);

    render(
      <ControleCaixasDevidosView
        relatorio={mockRelatorio}
        competenciaSelecionada="2026-10"
        onMudarCompetencia={vi.fn()}
      />
    );

    // Abre o modal de PDF
    const btnHeaderPdf = screen.getByRole('button', { name: /Relatório PDF/i });
    fireEvent.click(btnHeaderPdf);

    // O botão "Imprimir Direto" deve estar presente no modal
    const btnImprimirDireto = screen.getByRole('button', { name: /Imprimir Direto/i });
    expect(btnImprimirDireto).toBeInTheDocument();

    // Clica no botão "Imprimir Direto"
    fireEvent.click(btnImprimirDireto);

    // Deve ter disparado a função imprimirRelatorioCaixasDevidosPdf
    expect(spyImprimir).toHaveBeenCalledWith(
      expect.objectContaining({
        competencia: '2026-10',
        unidadeSelecionada: 'Petrolina',
        apenasCaixasDevidos: true,
      })
    );

    // Deve exibir feedback de sucesso para o usuário
    expect(screen.getByText(/Diálogo de impressão aberto/i)).toBeInTheDocument();
  });
});


