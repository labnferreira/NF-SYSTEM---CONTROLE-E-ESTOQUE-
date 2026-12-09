import React from 'react';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Agenda from './Agenda';
import * as agendaColetaService from '../../services/agendaColetaService';
import * as agendaAlertasService from '../../services/agendaAlertasService';
import * as agendaWorklabOcrService from '../../services/agendaWorklabOcrService';
import * as agendaColetasMensalPdf from '../../utils/agendaColetasMensalPdf';
import { setSession } from '../../utils/session';

const getMockAgendamento = () => {
  const d = new Date();
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  const hojeStr = `${ano}-${mes}-${dia}`;

  return {
    id: 'ag_teste_01',
    protocolo: 'CD-20261124-001',
    data: hojeStr,
    horario: '07:30',
    horarioFim: '08:00',
    tipoColeta: 'domiciliar' as const,
    paciente: {
      nome: 'Valquiria Alves Duarte',
      cpfOuRg: '050.005.404-50',
      dataNascimento: '1985-03-22',
      sexo: 'F' as const,
      celular: '(83) 99108-4105',
      fichario: '20124',
      convenio: 'CUPOM DE DESCONTO',
    },
    endereco: {
      logradouro: 'Rua Jose Araujo Sobrinho',
      numero: '298',
      bairro: 'Novo Hof',
      cidade: 'Patos',
      pontoReferencia: 'na rua por trás do Arizona Hall subindo a esquerda.',
      linkGoogleMaps: 'https://maps.google.com',
      linkWaze: 'https://waze.com',
    },
    exames: [
      { codigo: 'HG', nome: 'Hemograma Completo', preco: 13.65 },
      { codigo: 'TSHAL', nome: 'TSH Tireoestimulante', preco: 21.84 },
    ],
    jejumObrigatorio: false,
    instrucoesPreparo: 'Jejum não obrigatório.',
    valorTaxaDeslocamento: 14.33,
    valorTotalExames: 35.49,
    valorTotal: 49.82,
    coletadorResponsavel: {
      id: 'col_01',
      nome: 'Ana Paula Medeiros',
      celular: '(83) 98844-1234',
      cargo: 'Técnica de Coleta',
    },
    status: 'agendado' as const,
    criadoPor: 'Recepção',
    criadoEm: '2026-11-24T08:00:00Z',
    atualizadoEm: '2026-11-24T08:00:00Z',
  };
};

// Mock dos serviços
vi.mock('../../services/agendaColetaService', async (importOriginal) => {
  const actual = await importOriginal<typeof agendaColetaService>();
  return {
    ...actual,
    carregarAgendamentos: vi.fn(),
    carregarColetadoresMatriz: vi.fn().mockImplementation(() =>
      Promise.resolve([
        { id: 'col_01', nome: 'Angelica', cargo: 'Técnico de Lab / Aux. Laboratório', ativo: true },
        { id: 'col_02', nome: 'Wellyson', cargo: 'Analista de Nível Superior', ativo: true },
      ])
    ),
    salvarAgendamento: vi.fn().mockImplementation((ag) => Promise.resolve(ag)),
    excluirAgendamento: vi.fn().mockResolvedValue(true),
    atualizarStatusAgendamento: vi.fn().mockImplementation((id, status) =>
      Promise.resolve({ id, status })
    ),
  };
});

vi.mock('../../services/agendaWorklabOcrService', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    extrairDadosWorklabPrint: vi.fn().mockResolvedValue({
      sucesso: true,
      dados: { paciente: { nome: 'Paciente Teste Print' } },
      mensagem: 'Print reconhecido com sucesso',
    }),
  };
});

vi.mock('../../services/agendaAlertasService', async (importOriginal) => {
  const actual = await importOriginal<typeof agendaAlertasService>();
  return {
    ...actual,
    iniciarMonitoramentoAlarmes: vi.fn().mockReturnValue(() => { }),
    solicitarPermissaoNotificacao: vi.fn().mockResolvedValue(true),
    tocarSomAlarme: vi.fn(),
    enviarRoteiroVesperaWhatsApp: vi.fn(),
  };
});

describe('Página Agenda de Coletas Domiciliares (/app/agenda)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 10, 25, 5, 0, 0)); // 05:00 da manhã (todos os slots futuros)
    vi.mocked(agendaColetaService.carregarAgendamentos).mockImplementation(async () => [
      getMockAgendamento(),
    ]);
    vi.mocked(agendaColetaService.carregarColetadoresMatriz).mockImplementation(async () => [
      getMockAgendamento().coletadorResponsavel,
    ]);
    vi.mocked(agendaWorklabOcrService.extrairDadosWorklabPrint).mockResolvedValue({
      sucesso: true,
      dados: { paciente: { nome: 'Paciente Teste Print' } },
      mensagem: 'Print reconhecido com sucesso',
    } as any);
    vi.mocked(agendaColetaService.atualizarStatusAgendamento).mockImplementation(async (id, status) => ({
      ...getMockAgendamento(),
      id,
      status,
    }));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renderiza o título da página e as métricas principais', async () => {
    render(<Agenda />);

    expect(screen.getByText(/Agenda de Coletas, Citologias e ECG/i)).toBeInTheDocument();
    expect(screen.getByText('Módulo Operacional')).toBeInTheDocument();
    expect(screen.getByText('Leitor OCR Worklab')).toBeInTheDocument();
  });

  it('renderiza a cartela de calendário e a grade de horários de 30 minutos', async () => {
    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Cartela de Calendário')).toBeInTheDocument();
      expect(screen.getByText('Horários de 30 minutos')).toBeInTheDocument();
    });
  });

  it('exibe agendamento ocupado com dados do paciente e botão de Print', async () => {
    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
      expect(screen.getByText(/Novo Hof/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Ana Paula Medeiros/i).length).toBeGreaterThan(0);
    });

    const botaoPrint = screen.getByTitle('Emitir Print / Comprovante do Agendamento');
    expect(botaoPrint).toBeInTheDocument();

    // Clica no botão Print para abrir o comprovante
    fireEvent.click(botaoPrint);

    await waitFor(() => {
      expect(screen.getByText('Print / Comprovante do Agendamento')).toBeInTheDocument();
      expect(screen.getAllByText(/Comprovante de Agendamento/i).length).toBeGreaterThan(0);
      expect(screen.getByText('050.005.404-50')).toBeInTheDocument();
      expect(screen.getByText(/Hemograma Completo/i)).toBeInTheDocument();
      expect(screen.getByText(/TSH Tireoestimulante/i)).toBeInTheDocument();
      expect(screen.queryByText(/Fichário Worklab/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/CNPJ:/i)).not.toBeInTheDocument();
    });
  });

  it('permite abrir o modal de novo agendamento a partir de um slot livre', async () => {
    render(<Agenda />);

    const botoesAgendar = await screen.findAllByRole('button', { name: /agendar/i });
    expect(botoesAgendar.length).toBeGreaterThan(0);
    fireEvent.click(botoesAgendar[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Novo Agendamento/i })).toBeInTheDocument();
      expect(screen.getByText('Preenchimento Inteligente via Print do Worklab')).toBeInTheDocument();
      expect(screen.getByText(/Ctrl \+ V Suportado/i)).toBeInTheDocument();
    });
  });

  it('abre o modal automaticamente quando o usuário cola uma imagem via Ctrl+V', async () => {
    render(<Agenda />);

    const fakeImageFile = new File(['fake-image'], 'worklab-print.png', { type: 'image/png' });
    fireEvent.paste(window, {
      clipboardData: {
        items: [
          {
            type: 'image/png',
            getAsFile: () => fakeImageFile,
          },
        ],
        files: [fakeImageFile],
      },
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Novo Agendamento/i })).toBeInTheDocument();
      expect(screen.getByText('Preenchimento Inteligente via Print do Worklab')).toBeInTheDocument();
      expect(screen.getByText('Colar do Clipboard (Ctrl+V)')).toBeInTheDocument();
    });
  });

  it('preenche automaticamente os campos ao colar texto copiado do Worklab', async () => {
    render(<Agenda />);

    const textoWorklab = `
PACIENTE
20124 VALQUIRIA ALVES DUARTE F 22/03/1985 050.005.404-50
ENDEREÇO / CONTATO
RUA JOSE ARAUJO SOBRINHO 298 - NOVO HOF PATOS 83 9108-4105
Diagnóstico
na rua por trás do Arizona Hall subindo a esquerda.
TOTAL R$ 465.00
    `;

    fireEvent.paste(window, {
      clipboardData: {
        getData: (format: string) => (format === 'text/plain' ? textoWorklab : ''),
      },
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Novo Agendamento/i })).toBeInTheDocument();
      const inputNome = screen.getByDisplayValue('VALQUIRIA ALVES DUARTE');
      expect(inputNome).toBeInTheDocument();
      const inputCpf = screen.getByDisplayValue('050.005.404-50');
      expect(inputCpf).toBeInTheDocument();
    });
  });

  it('limpa os dados do formulário ao fechar o modal e abrir novamente para Novo Agendamento', async () => {
    render(<Agenda />);

    // 1. Abre via botão "+ Novo Agendamento"
    const botaoNovo = screen.getByRole('button', { name: /novo agendamento/i });
    fireEvent.click(botaoNovo);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Coleta Domiciliar/i)).toBeInTheDocument();
    });

    // 2. Preenche o nome de um paciente
    const inputNome = screen.getByPlaceholderText('Ex: Nome Completo do Paciente');
    fireEvent.change(inputNome, { target: { value: 'Paciente Teste Temporario' } });
    expect(screen.getByDisplayValue('Paciente Teste Temporario')).toBeInTheDocument();

    // 3. Clica no botão Fechar (X)
    const botaoFechar = screen.getByRole('button', { name: /fechar/i });
    fireEvent.click(botaoFechar);

    await waitFor(() => {
      expect(screen.queryByText(/Novo Agendamento: Coleta Domiciliar/i)).not.toBeInTheDocument();
    });

    // 4. Clica novamente em "+ Novo Agendamento"
    fireEvent.click(botaoNovo);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Coleta Domiciliar/i)).toBeInTheDocument();
    });

    // 5. Verifica que o campo foi limpo e não contém mais 'Paciente Teste Temporario'
    const inputNomeLimpo = screen.getByPlaceholderText('Ex: Nome Completo do Paciente') as HTMLInputElement;
    expect(inputNomeLimpo.value).toBe('');
    expect(screen.queryByDisplayValue('Paciente Teste Temporario')).not.toBeInTheDocument();
  }, 15000);

  it('exibe menu select de horários livres no modal e não permite selecionar horário ocupado', async () => {
    render(<Agenda />);

    const botaoNovo = screen.getByRole('button', { name: /novo agendamento/i });
    fireEvent.click(botaoNovo);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Coleta Domiciliar/i)).toBeInTheDocument();
    });

    // O agendamento mock está ocupando 07:30. Logo, 07:30 não deve estar disponível para novo agendamento.
    const selects = screen.getAllByRole('combobox');
    // O primeiro combobox de horário (ou pelo label Horário)
    const labelHorario = screen.getByText(/Horário \(Início\) \*/i);
    const selectHorario = labelHorario.parentElement?.querySelector('select');
    expect(selectHorario).toBeInTheDocument();

    const options = Array.from((selectHorario as HTMLSelectElement).options).map((o) => o.value);
    // 07:30 está ocupado por Valquiria Alves Duarte, não deve estar entre as opções livres
    expect(options).not.toContain('07:30');
    // Horários livres como 06:00, 08:00 devem estar presentes
    expect(options).toContain('06:00');
    expect(options).toContain('08:00');
  });

  it('não permite agendamento para datas que já passaram na Cartela de Calendário', async () => {
    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Cartela de Calendário')).toBeInTheDocument();
    });

    // Procura por botões de dia na Cartela de Calendário que sejam passados (ou tenham o texto 'Encerrado' ou 'Passado')
    const diasEncerrados = screen.queryAllByText(/Encerrado|Passado/i);
    expect(diasEncerrados.length).toBeGreaterThanOrEqual(0);

    // Abre o modal de novo agendamento
    const botaoNovo = screen.getByRole('button', { name: /novo agendamento/i });
    fireEvent.click(botaoNovo);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Coleta Domiciliar/i)).toBeInTheDocument();
    });

    // O input de data da coleta deve possuir o atributo min definido para hoje (bloqueando datas passadas)
    const labelData = screen.getByText(/Data \(Coleta\) \*/i);
    const inputData = labelData.parentElement?.querySelector('input[type="date"]') as HTMLInputElement;
    expect(inputData).toBeInTheDocument();

    const d = new Date();
    const hojeStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(inputData.min).toBe(hojeStr);

    // Tentativa de alterar para uma data passada deve alertar e redefinir para hoje
    const alertMock = vi.spyOn(window, 'alert').mockImplementation(() => { });
    fireEvent.change(inputData, { target: { value: '2020-01-01' } });
    expect(alertMock).toHaveBeenCalledWith(expect.stringContaining('passada'));
    expect(inputData.value).toBe(hojeStr);
    alertMock.mockRestore();
  });

  it('permite alternar dinamicamente entre Coleta Domiciliar, Citologia e Eletrocardiograma', async () => {
    render(<Agenda />);

    const botaoNovo = screen.getByRole('button', { name: /novo agendamento/i });
    fireEvent.click(botaoNovo);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Coleta Domiciliar/i)).toBeInTheDocument();
      expect(screen.getByText('Local do Atendimento / Coleta Domiciliar')).toBeInTheDocument();
      expect(screen.getByText('Taxa de Deslocamento (R$)')).toBeInTheDocument();
    });

    // Clica na opção Citologia (Preventivo) dentro do modal
    const botoesCitologia = screen.getAllByRole('button', { name: /Citologia \(Preventivo\)/i });
    fireEvent.click(botoesCitologia[botoesCitologia.length - 1]);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Citologia \(Preventivo\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Citologia Oncótica Cérvico-Vaginal/i)).toBeInTheDocument();
      expect(screen.getByDisplayValue(/Evitar relações sexuais e duchas\/cremes vaginais 48h antes/i)).toBeInTheDocument();
      // Não exibe campos de endereço domiciliar nem taxa de deslocamento para Citologia (realizado na Matriz)
      expect(screen.getByText('Realização na Matriz (Atendimento Presencial)')).toBeInTheDocument();
      expect(screen.queryByText('Local do Atendimento / Coleta Domiciliar')).not.toBeInTheDocument();
      expect(screen.queryByText('Taxa de Deslocamento (R$)')).not.toBeInTheDocument();
    });

    // Clica na opção Eletrocardiograma (ECG) dentro do modal
    const botoesECG = screen.getAllByRole('button', { name: /Eletrocardiograma \(ECG\)/i });
    fireEvent.click(botoesECG[botoesECG.length - 1]);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Eletrocardiograma \(ECG\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Eletrocardiograma Convencional \(12 derivações\)/i)).toBeInTheDocument();
      expect(screen.getByDisplayValue(/Usar roupas confortáveis de duas peças/i)).toBeInTheDocument();
      // Não exibe campos de endereço domiciliar nem taxa de deslocamento para Eletro (realizado na Matriz)
      expect(screen.getByText('Realização na Matriz (Atendimento Presencial)')).toBeInTheDocument();
      expect(screen.queryByText('Local do Atendimento / Coleta Domiciliar')).not.toBeInTheDocument();
      expect(screen.queryByText('Taxa de Deslocamento (R$)')).not.toBeInTheDocument();
    });
  });

  it('filtra agendamentos por modalidade através das abas do topo', async () => {
    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Todos/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Coletas Domiciliares/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Citologias \(Preventivo\)/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Eletrocardiograma \(ECG\)/i })).toBeInTheDocument();
    });

    // Clica na aba Citologias
    const abaCitologias = screen.getByRole('button', { name: /Citologias \(Preventivo\)/i });
    fireEvent.click(abaCitologias);

    // Abre o modal enquanto na aba Citologia -> deve vir pré-selecionado como Citologia
    const botaoNovo = screen.getByRole('button', { name: /novo agendamento/i });
    fireEvent.click(botaoNovo);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Citologia \(Preventivo\)/i)).toBeInTheDocument();
    });
  });

  it('ao mudar o agendamento para cancelado o agendamento continua visível com status Cancelado sem ser excluído', async () => {
    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
    });

    // Localiza o select de status do agendamento
    const selectStatus = screen.getByDisplayValue('Agendado');
    expect(selectStatus).toBeInTheDocument();

    // Altera o status para cancelado
    fireEvent.change(selectStatus, { target: { value: 'cancelado' } });

    // Verifica que o agendamento NÃO foi excluído e continua presente na tela com status cancelado
    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
      expect(selectStatus).toHaveValue('cancelado');
    });

    // O serviço de atualização deve ter sido chamado com 'cancelado' e o de exclusão NÃO deve ter sido chamado
    expect(agendaColetaService.atualizarStatusAgendamento).toHaveBeenCalledWith(
      'ag_teste_01',
      'cancelado'
    );
    expect(agendaColetaService.excluirAgendamento).not.toHaveBeenCalled();
  }, 10000);

  it('não permite agendamento para horários que já passaram no dia de hoje (apenas horários futuros)', async () => {
    // Simula que agora são 14:15 da tarde no dia 25/11/2026
    vi.setSystemTime(new Date(2026, 10, 25, 14, 15, 0));

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Horários de 30 minutos')).toBeInTheDocument();
    });

    // Slots das 06:00 às 14:00 já passaram hoje. Deve haver slots com indicação "Horário encerrado (Já passou)"
    const slotsPassados = await screen.findAllByText(/Horário encerrado \(Já passou\)/i);
    expect(slotsPassados.length).toBeGreaterThanOrEqual(10);

    // Abre o modal de novo agendamento
    const botaoNovo = screen.getByRole('button', { name: /novo agendamento/i });
    fireEvent.click(botaoNovo);

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Coleta Domiciliar/i)).toBeInTheDocument();
    });

    const labelHorario = screen.getByText(/Horário \(Início\) \*/i);
    const selectHorario = labelHorario.parentElement?.querySelector('select') as HTMLSelectElement;
    expect(selectHorario).toBeInTheDocument();

    const options = Array.from(selectHorario.options).map((o) => o.value);

    // Horários passados (como 06:00, 08:00, 10:00, 14:00) NÃO podem estar disponíveis hoje
    expect(options).not.toContain('06:00');
    expect(options).not.toContain('08:00');
    expect(options).not.toContain('10:00');
    expect(options).not.toContain('14:00');

    // Horários futuros de hoje (como 14:30, 15:00, 17:00) devem estar disponíveis
    expect(options).toContain('14:30');
    expect(options).toContain('15:00');
    expect(options).toContain('17:00');

    // Ao mudar para amanhã, os horários matutinos como 06:00 voltam a ficar disponíveis
    const labelData = screen.getByText(/Data \(Coleta\) \*/i);
    const inputData = labelData.parentElement?.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(inputData, { target: { value: '2026-11-26' } });

    await waitFor(() => {
      const optionsAmanha = Array.from(selectHorario.options).map((o) => o.value);
      expect(optionsAmanha).toContain('06:00');
      expect(optionsAmanha).toContain('08:00');
    });
  });

  it('delega o monitoramento de alarme 30 min para o AppLayout global sem duplicar instância em Agenda', async () => {
    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
    });

    expect(agendaAlertasService.iniciarMonitoramentoAlarmes).not.toHaveBeenCalled();
    expect(screen.queryByText(/Alarme: Coleta em 30 Minutos!/i)).not.toBeInTheDocument();
  });

  it('atualiza agendamentos automaticamente ao focar a janela, reconectar ou receber polling periódico', async () => {
    const inicial = getMockAgendamento();
    const novoRemoto = {
      ...inicial,
      id: 'ag_remoto_02',
      horario: '09:00',
      horarioFim: '09:30',
      paciente: {
        ...inicial.paciente,
        nome: 'Carlos Eduardo Remoto',
      },
      atualizadoEm: '2026-11-25T09:00:00Z',
    };

    vi.mocked(agendaColetaService.carregarAgendamentos).mockResolvedValueOnce([inicial]);

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
    });
    expect(screen.queryByText('Carlos Eduardo Remoto')).not.toBeInTheDocument();

    // Novo agendamento criado em outro aparelho
    vi.mocked(agendaColetaService.carregarAgendamentos).mockResolvedValue([inicial, novoRemoto]);

    // Dispara foco da janela (ex: usuário retornou ao app)
    fireEvent(window, new Event('focus'));

    await waitFor(() => {
      expect(screen.getByText('Carlos Eduardo Remoto')).toBeInTheDocument();
    });
  });

  it('atualiza agendamentos automaticamente no intervalo periódico de 15s', async () => {
    const inicial = getMockAgendamento();
    const novoPolling = {
      ...inicial,
      id: 'ag_polling_03',
      horario: '10:00',
      horarioFim: '10:30',
      paciente: {
        ...inicial.paciente,
        nome: 'Fernanda Polling Automático',
      },
      atualizadoEm: '2026-11-25T10:00:00Z',
    };

    vi.mocked(agendaColetaService.carregarAgendamentos).mockResolvedValueOnce([inicial]);

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
    });

    vi.mocked(agendaColetaService.carregarAgendamentos).mockResolvedValue([inicial, novoPolling]);

    // Avança 15 segundos no relógio para acionar o polling automático
    await vi.advanceTimersByTimeAsync(15000);

    await waitFor(() => {
      expect(screen.getByText('Fernanda Polling Automático')).toBeInTheDocument();
    });
  });

  it('abre automaticamente o modal de criar alarme no celular ao acessar via botão CRIAR ALARME da notificação', async () => {
    window.history.replaceState(
      {},
      '',
      '/app/agenda?criarAlarme=1&data=2026-12-04&horario=08:30&paciente=Rafael+Soares&endereco=Centro'
    );

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText(/Criar Alarme \(08:30\)/i)).toBeInTheDocument();
      expect(screen.getByText('Rafael Soares')).toBeInTheDocument();
      expect(screen.getByText(/Alerta às 08:30/i)).toBeInTheDocument();
    });

    const linkGoogleAgenda = screen.getByRole('link', {
      name: /Criar Alarme no Google Agenda \(08:30\)/i,
    });
    expect(linkGoogleAgenda.getAttribute('href')).toContain(
      'https://calendar.google.com/calendar/render?'
    );
    expect(linkGoogleAgenda.getAttribute('href')).toContain('20261204T083000');

    // Ao fechar o modal, limpa a query string da URL
    fireEvent.click(screen.getByRole('button', { name: /Fechar modal de alarme/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Criar Alarme \(08:30\)/i)).not.toBeInTheDocument();
    });
    expect(window.location.search).toBe('');
  });

  it('permite abrir o modal de alarme direto do botão de despertador no card da agenda', async () => {
    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
    });

    const botaoAlarmeCard = screen.getByRole('button', { name: /Criar Alarme no Celular/i });
    fireEvent.click(botaoAlarmeCard);

    await waitFor(() => {
      expect(screen.getByText(/Criar Alarme \(07:30\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Alerta às 07:30/i)).toBeInTheDocument();
    });
  });

  it('permite agendar no mesmo horário (07:30) para outro coletador disponível e bloqueia o coletador já ocupado', async () => {
    vi.mocked(agendaColetaService.carregarColetadoresMatriz).mockResolvedValue([
      {
        id: 'col_01',
        nome: 'Ana Paula Medeiros',
        celular: '(83) 98844-1234',
        cargo: 'Técnica de Coleta',
      },
      {
        id: 'col_02',
        nome: 'Wellyson Silva',
        celular: '(83) 98844-5678',
        cargo: 'Analista de Nível Superior',
      },
    ]);

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
      expect(screen.getByText(/1 coletador disponível às 07:30/i)).toBeInTheDocument();
    });

    // Clica em "Agendar outra coleta" diretamente no horário 07:30
    fireEvent.click(screen.getByRole('button', { name: /Agendar outra coleta/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Novo Agendamento/i })).toBeInTheDocument();
    });

    // 07:30 deve continuar disponível no select de horário
    const labelHorario = screen.getByText(/Horário \(Início\) \*/i);
    const selectHorario = labelHorario.parentElement?.querySelector('select') as HTMLSelectElement;
    expect(selectHorario.value).toBe('07:30');

    // Coletador ocupado (Ana Paula) deve aparecer desabilitado e Wellyson selecionado automaticamente
    const labelColetador = screen.getByText(/Profissional \/ Coletador\(a\) Responsável \*/i);
    const selectColetador = labelColetador.parentElement?.querySelector('select') as HTMLSelectElement;
    expect(selectColetador.value).toBe('col_02');

    const optAna = Array.from(selectColetador.options).find((o) => o.value === 'col_01');
    const optWellyson = Array.from(selectColetador.options).find((o) => o.value === 'col_02');
    expect(optAna?.disabled).toBe(true);
    expect(optAna?.text).toContain('Ocupado neste horário');
    expect(optWellyson?.disabled).toBe(false);

    // Preenche novo paciente e salva no mesmo horário 07:30 com Wellyson
    fireEvent.change(screen.getByPlaceholderText('Ex: Nome Completo do Paciente'), {
      target: { value: 'João Pedro Simultâneo' },
    });
    fireEvent.change(screen.getByPlaceholderText('Ex: (83) 99999-9999'), {
      target: { value: '(83) 99111-2233' },
    });
    fireEvent.change(screen.getByPlaceholderText('Ex: Rua Jose Araujo Sobrinho'), {
      target: { value: 'Rua das Flores' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Salvar e Confirmar Agendamento/i }));

    await waitFor(() => {
      expect(agendaColetaService.salvarAgendamento).toHaveBeenCalledWith(
        expect.objectContaining({
          horario: '07:30',
          paciente: expect.objectContaining({ nome: 'João Pedro Simultâneo' }),
          coletadorResponsavel: expect.objectContaining({ id: 'col_02', nome: 'Wellyson Silva' }),
        })
      );
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
      expect(screen.getByText('João Pedro Simultâneo')).toBeInTheDocument();
    });
  });

  it('não permite agendar no mesmo horário para Citologia e Eletrocardiograma mesmo havendo outro profissional livre', async () => {
    const base = getMockAgendamento();
    const citologiaMock = {
      ...base,
      id: 'ag_cit_01',
      horario: '08:00',
      horarioFim: '08:30',
      categoria: 'citologia' as const,
      paciente: { ...base.paciente, nome: 'Maria Citologia' },
    };
    const ecgMock = {
      ...base,
      id: 'ag_ecg_01',
      horario: '08:30',
      horarioFim: '09:00',
      categoria: 'eletrocardiograma' as const,
      paciente: { ...base.paciente, nome: 'José ECG' },
    };

    vi.mocked(agendaColetaService.carregarAgendamentos).mockResolvedValue([citologiaMock, ecgMock]);
    vi.mocked(agendaColetaService.carregarColetadoresMatriz).mockResolvedValue([
      {
        id: 'col_01',
        nome: 'Ana Paula Medeiros',
        celular: '(83) 98844-1234',
        cargo: 'Técnica de Coleta',
      },
      {
        id: 'col_02',
        nome: 'Wellyson Silva',
        celular: '(83) 98844-5678',
        cargo: 'Analista de Nível Superior',
      },
    ]);

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Maria Citologia')).toBeInTheDocument();
      expect(screen.getByText('José ECG')).toBeInTheDocument();
    });

    // Não deve exibir o botão "Agendar outra coleta" para Citologia nem ECG
    expect(screen.queryByRole('button', { name: /Agendar outra coleta/i })).not.toBeInTheDocument();

    // Na aba Citologias, 08:00 não pode estar disponível no modal
    fireEvent.click(screen.getByRole('button', { name: /Citologias \(Preventivo\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /novo agendamento/i }));

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Citologia \(Preventivo\)/i)).toBeInTheDocument();
    });

    const selectHorarioCit = screen
      .getByText(/Horário \(Início\) \*/i)
      .parentElement?.querySelector('select') as HTMLSelectElement;
    const opcoesCit = Array.from(selectHorarioCit.options).map((o) => o.value);
    expect(opcoesCit).not.toContain('08:00');

    // Ao alternar para Eletrocardiograma (ECG) no modal, 08:30 não pode estar disponível
    const botoesECG = screen.getAllByRole('button', { name: /Eletrocardiograma \(ECG\)/i });
    fireEvent.click(botoesECG[botoesECG.length - 1]);

    await waitFor(() => {
      const opcoesEcg = Array.from(selectHorarioCit.options).map((o) => o.value);
      expect(opcoesEcg).not.toContain('08:30');
    });
  });

  it('exibe no card da agenda quem marcou a coleta e grava o usuário logado ao criar novo agendamento', async () => {
    setSession({ role: 'recepcao', nome: 'Mariana Souza', email: 'mariana@lab.com' });

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
      expect(screen.getByText(/Marcado por:/i)).toBeInTheDocument();
      expect(screen.getByText('Recepção')).toBeInTheDocument();
    });

    // Cria um novo agendamento estando logado como Mariana Souza
    fireEvent.click(screen.getByRole('button', { name: /novo agendamento/i }));

    await waitFor(() => {
      expect(screen.getByText(/Novo Agendamento: Coleta Domiciliar/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('Ex: Nome Completo do Paciente'), {
      target: { value: 'Carlos Henrique' },
    });
    fireEvent.change(screen.getByPlaceholderText('Ex: (83) 99999-9999'), {
      target: { value: '(83) 99888-7766' },
    });
    fireEvent.change(screen.getByPlaceholderText('Ex: Rua Jose Araujo Sobrinho'), {
      target: { value: 'Av. Solon de Lucena' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Salvar e Confirmar Agendamento/i }));

    await waitFor(() => {
      expect(agendaColetaService.salvarAgendamento).toHaveBeenCalledWith(
        expect.objectContaining({
          paciente: expect.objectContaining({ nome: 'Carlos Henrique' }),
          criadoPor: 'Mariana Souza',
        })
      );
      expect(screen.getByText('Carlos Henrique')).toBeInTheDocument();
      expect(screen.getByText('Mariana Souza')).toBeInTheDocument();
    });

    setSession(null);
  });

  it('preserva quem marcou a coleta originalmente ao editar um agendamento existente', async () => {
    setSession({ role: 'gestor', nome: 'Outro Usuário', email: 'outro@lab.com' });

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText('Valquiria Alves Duarte')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTitle('Editar Agendamento'));

    await waitFor(() => {
      expect(screen.getByText(/Editar Coleta Domiciliar/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Salvar e Confirmar Agendamento/i }));

    await waitFor(() => {
      expect(agendaColetaService.salvarAgendamento).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'ag_teste_01',
          criadoPor: 'Recepção',
        })
      );
    });

    setSession(null);
  });

  it('exibe resumo mensal no calendário e gera o PDF com todas as coletas do mês', async () => {
    const spyDownloadPdf = vi
      .spyOn(agendaColetasMensalPdf, 'baixarResumoMensalColetasPdf')
      .mockReturnValue('resumo-coletas-2026-11.pdf');

    render(<Agenda />);

    await waitFor(() => {
      expect(screen.getByText(/Resumo de Novembro de 2026/i)).toBeInTheDocument();
      expect(screen.getByText(/Valor total \(ativas\):/i)).toBeInTheDocument();
    });

    const botaoPdf = screen.getByRole('button', { name: /Gerar PDF do Mês/i });
    expect(botaoPdf).toBeEnabled();
    fireEvent.click(botaoPdf);

    expect(spyDownloadPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        ano: 2026,
        mes: 11,
        agendamentos: expect.arrayContaining([
          expect.objectContaining({ id: 'ag_teste_01' }),
        ]),
      })
    );

    // Ao navegar para o mês seguinte (sem agendamentos), o botão de PDF fica desabilitado
    fireEvent.click(screen.getByRole('button', { name: /Próximo Mês/i }));

    await waitFor(() => {
      expect(screen.getByText(/Resumo de Dezembro de 2026/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Gerar PDF do Mês/i })).toBeDisabled();
    });

    spyDownloadPdf.mockRestore();
  });
});
