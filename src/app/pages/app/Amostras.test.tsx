import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Amostras from './Amostras';
import {
  definirConfiguracaoColetaLocal,
  limparConfiguracaoColetaLocal,
  obterColetas,
} from '../../services/coletaService';

const navigateMock = vi.fn();
const setSessionMock = vi.fn();
const getSessionMock = vi.fn();
const amostrasMeMock = vi.fn();
const amostrasListUnitsMock = vi.fn();
const amostrasListEventsMock = vi.fn();
const amostrasListSendDatesMock = vi.fn();
const amostrasListDiscrepanciesMock = vi.fn();
const amostrasCreateBatchMock = vi.fn();
const resolverCapacidadesAmostrasMock = vi.fn();
const pdfSaveMock = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useLocation: () => ({ pathname: '/app/amostras', search: '' }),
  };
});

vi.mock('../../components/AmostrasShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../utils/amostrasApi', () => ({
  amostrasMe: (...args: unknown[]) => amostrasMeMock(...args),
  amostrasListUnits: (...args: unknown[]) => amostrasListUnitsMock(...args),
  amostrasListEvents: (...args: unknown[]) => amostrasListEventsMock(...args),
  amostrasListSendDates: (...args: unknown[]) => amostrasListSendDatesMock(...args),
  amostrasListDiscrepancies: (...args: unknown[]) => amostrasListDiscrepanciesMock(...args),
  amostrasCreateBatch: (...args: unknown[]) => amostrasCreateBatchMock(...args),
}));

vi.mock('../../utils/session', () => ({
  getSession: () => getSessionMock(),
  setSession: (...args: unknown[]) => setSessionMock(...args),
}));

vi.mock('../../utils/amostrasPermissoes', () => ({
  resolverCapacidadesAmostras: (...args: unknown[]) => resolverCapacidadesAmostrasMock(...args),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <Amostras />
    </MemoryRouter>,
  );

describe('Amostras', () => {
  beforeEach(() => {
    localStorage.clear();
    limparConfiguracaoColetaLocal();
    navigateMock.mockReset();
    setSessionMock.mockReset();
    getSessionMock.mockReset();
    amostrasMeMock.mockReset();
    amostrasListUnitsMock.mockReset();
    amostrasListEventsMock.mockReset();
    amostrasListDiscrepanciesMock.mockReset();
    amostrasListSendDatesMock.mockReset();
    resolverCapacidadesAmostrasMock.mockReset();
    pdfSaveMock.mockReset();

    const hoje = new Date().toISOString().slice(0, 10);
    const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    getSessionMock.mockReturnValue({ role: 'gestor', email: 'gestor@lab.com' });
    amostrasMeMock.mockResolvedValue({
      id: 'u1',
      username: 'angelica',
      full_name: 'Angelica',
      role: 'gestor',
      unit_id: null,
    });
    amostrasListUnitsMock.mockResolvedValue([
      { id: 'm1', name: 'Matriz' },
      { id: 'u2', name: 'Vista Serrana' },
    ]);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e1',
        unit_id: 'm1',
        unit_name: 'Matriz',
        barcode: '13760411',
        event_type: 'received',
        user_name: 'angelica',
        event_timestamp: '2026-07-27T08:12:54Z',
      },
    ]);
    amostrasListSendDatesMock.mockResolvedValue([
      { send_date: hoje, count: 358 },
      { send_date: ontem, count: 399 },
    ]);
    amostrasListDiscrepanciesMock.mockResolvedValue([
      { unit_id: 'm1', barcode: '13760411', sent_count: 2, received_count: 1, pending: 1 },
    ]);
    resolverCapacidadesAmostrasMock.mockReturnValue({
      podeSelecionarOutraUnidade: true,
      podeControlarRecebimento: true,
      podeExportarDiscrepancias: true,
    });
  });

  it('carrega registros e realiza novo envio de amostras com caixas e datas de referência', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    amostrasCreateBatchMock.mockResolvedValue({ ok: true });

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();
    expect(await screen.findByText('Últimos registros')).toBeInTheDocument();
    expect(screen.getByText('13760411')).toBeInTheDocument();
    expect(screen.getAllByText('Recebido').length).toBeGreaterThan(0);

    // Os selects de Unidade e Status Envio (Mês e Ano agora usam input[type="date"])
    const selects = screen.getAllByRole('combobox');
    // selects[0] = Unidade, selects[1] = Status Envio
    fireEvent.change(selects[0], { target: { value: 'u2' } });
    fireEvent.change(selects[1], { target: { value: 'sent' } });

    // Quando seleciona "Caixa enviado", aparecem os campos de detalhes
    expect(screen.getByText('Detalhes do Envio')).toBeInTheDocument();
    expect(screen.getByText('Quantas caixas?')).toBeInTheDocument();
    expect(screen.getByText('De quais dias são referentes?')).toBeInTheDocument();
    expect(screen.getByText(/Nenhum dia selecionado/i)).toBeInTheDocument();

    // Com 1 caixa: adiciona a primeira data
    fireEvent.click(screen.getByText('+ Adicionar'));
    expect(screen.getByText(/Limite de 1 dia atingido/i)).toBeInTheDocument();
    expect(screen.getByText('+ Adicionar')).toBeDisabled();

    // Aumenta para 2 caixas: botão volta a ficar disponível e adiciona a segunda data (ontem)
    fireEvent.click(screen.getByLabelText('Aumentar quantidade de caixas'));
    expect(screen.getByText('2 caixas')).toBeInTheDocument();

    const dataOntemObj = new Date();
    dataOntemObj.setDate(dataOntemObj.getDate() - 1);
    const dataOntemIso = dataOntemObj.toISOString().slice(0, 10);

    const inputDataRef = screen.getByLabelText(/De quais dias são referentes\?/i).closest('.space-y-1')?.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(inputDataRef, { target: { value: dataOntemIso } });
    fireEvent.click(screen.getByText('+ Adicionar'));

    fireEvent.change(screen.getByPlaceholderText('Escaneie ou digite os códigos aqui...'), {
      target: { value: '13901201\n13901202' },
    });
    fireEvent.click(screen.getByText('Registrar Envios'));

    // Modal de confirmação é exibido
    expect(await screen.findByText('Confirmar Registro de Envios')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirmar e Registrar Envio/i }));

    await waitFor(() => {
      expect(amostrasCreateBatchMock).toHaveBeenCalledWith(
        expect.objectContaining({
          unit_id: 'u2',
          event_type: 'sent',
          barcodes: ['13901201', '13901202'],
          box_status: `sent|boxes:2|ref:${hoje},${dataOntemIso}`,
          send_date: hoje,
        })
      );
    });

    // Valida integração automática: o lote de amostras cadastrado cai automaticamente na Triagem de Coletas (/app/coleta)
    await waitFor(() => {
      const coletas = obterColetas();
      expect(coletas.some((c) => c.amostras.some((a) => a.codigoBarrasEtiqueta === '13901201'))).toBe(true);
      expect(coletas.some((c) => c.amostras.some((a) => a.codigoBarrasEtiqueta === '13901202'))).toBe(true);
    });

    // Tela de impressão da etiqueta térmica 50x25mm é exibida após clicar em Confirmar e Registrar Envio
    expect(await screen.findByText('Impressão da Etiqueta do Lote')).toBeInTheDocument();
    expect(screen.getByText('Etiqueta Térmica 50x25mm')).toBeInTheDocument();
    expect(screen.getByText('AMOSTRAS: 2 UN')).toBeInTheDocument();
    expect(screen.getByText(/CAIXA: ENVIADO \(2 cx\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Imprimir Etiqueta \(50x25\)/i })).toBeInTheDocument();

    // Fecha a tela de impressão
    fireEvent.click(screen.getByRole('button', { name: /Concluir/i }));
    expect(screen.queryByText('Impressão da Etiqueta do Lote')).not.toBeInTheDocument();
  });

  it('renderiza os botões dos dias do mês e navega para o histórico com a data clicada', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();
    expect(screen.getByText('358 itens')).toBeInTheDocument();

    const botaoDia = screen.getByText('358 itens').closest('button');
    expect(botaoDia).toBeTruthy();
    fireEvent.click(botaoDia!);

    expect(navigateMock).toHaveBeenCalledWith(`/app/coleta?data=${encodeURIComponent(hoje)}`);
  });

  it('impede que uma unidade envie mais de um lote no mesmo dia', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e-hoje',
        unit_id: 'u2',
        unit_name: 'Vista Serrana',
        barcode: '111',
        event_type: 'sent',
        send_date: hoje,
        event_timestamp: `${hoje}T08:00:00Z`,
        box_status: 'sent|boxes:1',
      },
    ]);

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } });

    // Deve exibir aviso de que a unidade já enviou o lote do dia e desabilitar o botão
    expect(await screen.findByText(/Esta unidade já enviou o lote do dia de hoje. Não é permitido enviar mais de um lote por dia/i)).toBeInTheDocument();
    const btnRegistrar = screen.getByRole('button', { name: /Registrar Envios/i });
    expect(btnRegistrar).toBeDisabled();
  });

  it('impede que uma unidade selecione ou envie caixas com data futura', async () => {
    const dataAmanha = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } });
    fireEvent.change(selects[1], { target: { value: 'sent' } });

    const inputData = screen.getByLabelText(/De quais dias são referentes\?/i).closest('.space-y-1')?.querySelector('input[type="date"]');
    expect(inputData).toBeTruthy();
    expect(inputData).toHaveAttribute('max', new Date().toISOString().slice(0, 10));

    // Seleciona data futura
    fireEvent.change(inputData!, { target: { value: dataAmanha } });

    // Botão + Adicionar deve ficar desabilitado e aviso exibido
    expect(screen.getByText(/Não é permitido selecionar datas futuras/i)).toBeInTheDocument();
    const btnAdicionar = screen.getByText('+ Adicionar');
    expect(btnAdicionar).toBeDisabled();
  });

  it('bloqueia envio de caixa do mesmo dia quando o colaborador não possui a permissão canSendSameDayBox', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    getSessionMock.mockReturnValue({ role: 'unidade', email: 'tecnico@lab.com' });
    amostrasMeMock.mockResolvedValue({
      id: 'u-tec',
      username: 'tecnico',
      full_name: 'Técnico Unidade',
      role: 'unidade',
      unit_id: 'u2',
      permissions: {
        canSendSameDayBox: false,
      },
    });

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    // seleciona status enviado
    fireEvent.change(selects[1], { target: { value: 'sent' } });

    const inputData = screen.getByLabelText(/De quais dias são referentes\?/i).closest('.space-y-1')?.querySelector('input[type="date"]');
    expect(inputData).toBeTruthy();
    // Limite máximo deve ser ontem
    expect(inputData).toHaveAttribute('max', ontem);
    expect(screen.getByText(/Permissão do usuário: envio restrito a caixas de dias anteriores/i)).toBeInTheDocument();

    // Tenta selecionar hoje
    fireEvent.change(inputData!, { target: { value: hoje } });

    expect(screen.getByText(/O seu usuário não possui permissão para enviar caixa referente ao mesmo dia/i)).toBeInTheDocument();
    const btnAdicionar = screen.getByText('+ Adicionar');
    expect(btnAdicionar).toBeDisabled();
  });

  it('permite envio de caixa do mesmo dia quando o colaborador possui a permissão canSendSameDayBox', async () => {
    const hoje = new Date().toISOString().slice(0, 10);

    getSessionMock.mockReturnValue({ role: 'unidade', email: 'tecnico@lab.com' });
    amostrasMeMock.mockResolvedValue({
      id: 'u-tec',
      username: 'tecnico',
      full_name: 'Técnico Unidade',
      role: 'unidade',
      unit_id: 'u2',
      permissions: {
        canSendSameDayBox: true,
      },
    });

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: 'sent' } });

    const inputData = screen.getByLabelText(/De quais dias são referentes\?/i).closest('.space-y-1')?.querySelector('input[type="date"]');
    expect(inputData).toBeTruthy();
    // Limite máximo deve ser hoje
    expect(inputData).toHaveAttribute('max', hoje);

    fireEvent.change(inputData!, { target: { value: hoje } });
    const btnAdicionar = screen.getByText('+ Adicionar');
    expect(btnAdicionar).not.toBeDisabled();
  });

  it('impede selecionar ou adicionar um caixa referente a uma data já enviada anteriormente em outro lote', async () => {
    const dataJaEnviada = '2026-08-20';
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e-passado',
        unit_id: 'u2',
        unit_name: 'Vista Serrana',
        barcode: '111',
        event_type: 'sent',
        send_date: '2026-08-21',
        event_timestamp: '2026-08-21T08:00:00Z',
        box_status: `sent|boxes:1|ref:${dataJaEnviada}`,
      },
    ]);

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } });
    fireEvent.change(selects[1], { target: { value: 'sent' } });

    const inputData = screen.getByLabelText(/De quais dias são referentes\?/i).closest('.space-y-1')?.querySelector('input[type="date"]');
    expect(inputData).toBeTruthy();

    // Seleciona a data que já foi enviada no lote anterior
    fireEvent.change(inputData!, { target: { value: dataJaEnviada } });

    // Deve exibir o aviso informando que o caixa já foi enviado anteriormente e desabilitar o botão + Adicionar
    expect(
      screen.getByText(/já foi enviado em um lote anterior por esta unidade. Não é permitido enviar o mesmo caixa duas vezes/i)
    ).toBeInTheDocument();

    const btnAdicionar = screen.getByText('+ Adicionar');
    expect(btnAdicionar).toBeDisabled();
  });

  it('permite registrar envio normalmente para unidade que não enviou lote hoje, mesmo se existirem eventos passados ou de outras unidades', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    // Eventos: unidade u1 enviou hoje, unidade u2 enviou apenas ontem
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'e-u1-hoje',
        unit_id: 'u1',
        unit_name: 'Brejinho',
        barcode: '111',
        event_type: 'sent',
        send_date: hoje,
        event_timestamp: `${hoje}T08:00:00Z`,
        box_status: 'sent|boxes:1',
      },
      {
        id: 'e-u2-passado',
        unit_id: 'u2',
        unit_name: 'Vista Serrana',
        barcode: '222',
        event_type: 'sent',
        send_date: ontem,
        event_timestamp: `${hoje}T07:00:00Z`, // timestamp de sincronização hoje, mas send_date ontem
        box_status: 'sent|boxes:1',
      },
    ]);

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    // Seleciona a unidade u2 (Vista Serrana)
    fireEvent.change(selects[0], { target: { value: 'u2' } });

    // NÃO deve exibir o aviso de lote já enviado hoje para a unidade u2
    expect(screen.queryByText(/Esta unidade já enviou o lote do dia de hoje/i)).not.toBeInTheDocument();

    // O botão deve estar habilitado para registrar amostras/caixas
    fireEvent.change(selects[1], { target: { value: 'sent' } });
    const btnRegistrar = screen.getByRole('button', { name: /Registrar Envios/i });
    expect(btnRegistrar).not.toBeDisabled();
  });

  it('exibe modal de confirmação com resumo do lote e permite cancelar sem enviar', async () => {
    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } });
    fireEvent.change(selects[1], { target: { value: 'sent' } });

    fireEvent.change(screen.getByPlaceholderText('Escaneie ou digite os códigos aqui...'), {
      target: { value: '13901201\n13901202' },
    });

    const btnRegistrar = screen.getByRole('button', { name: /Registrar Envios/i });
    fireEvent.click(btnRegistrar);

    // Modal de confirmação deve ser exibido com os dados
    const modal = await screen.findByRole('dialog');
    expect(modal).toBeInTheDocument();
    expect(within(modal).getByText('Confirmar Registro de Envios')).toBeInTheDocument();
    expect(within(modal).getByText('Vista Serrana')).toBeInTheDocument();
    expect(within(modal).getByText('2 códigos')).toBeInTheDocument();
    expect(within(modal).getByText('13901201')).toBeInTheDocument();
    expect(within(modal).getByText('13901202')).toBeInTheDocument();

    // Clica em "Voltar e Editar" para fechar o modal
    const btnVoltar = within(modal).getByRole('button', { name: /Voltar e Editar/i });
    fireEvent.click(btnVoltar);

    expect(screen.queryByText('Confirmar Registro de Envios')).not.toBeInTheDocument();
    expect(amostrasCreateBatchMock).not.toHaveBeenCalled();
  });

  it('impede que o usuário envie o mesmo caixa duas vezes na mesma unidade em /app/amostras', async () => {
    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'evt-anterior-1',
        unit_id: 'u2',
        unit_name: 'Vista Serrana',
        send_date: '2026-08-25',
        event_type: 'sent',
        box_status: 'sent|boxes:1|ref:2026-08-25',
        event_timestamp: '2026-08-25T14:00:00Z',
        barcode: '__BOX__',
      },
    ]);

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } }); // Vista Serrana
    fireEvent.change(selects[1], { target: { value: 'sent' } }); // Caixa enviado

    // Define a data referente como a data que já foi enviada anteriormente (2026-08-25)
    const inputDate = screen.getByLabelText(/De quais dias são referentes\?/i);
    fireEvent.change(inputDate, { target: { value: '2026-08-25' } });

    // Deve exibir o aviso informando que o caixa já foi enviado anteriormente e não pode ser reenviado
    expect(
      await screen.findByText(/O caixa referente à data 25\/08\/2026 já foi enviado em um lote anterior por esta unidade/i)
    ).toBeInTheDocument();

    // Botão Registrar Envios e botão + Adicionar devem estar desabilitados
    const btnAdicionar = screen.getByRole('button', { name: /\+ Adicionar/i });
    expect(btnAdicionar).toBeDisabled();

    const btnRegistrar = screen.getByRole('button', { name: /Registrar Envios/i });
    expect(btnRegistrar).toBeDisabled();

    // Ao mudar para uma data nova que ainda não foi enviada (2026-08-26)
    fireEvent.change(inputDate, { target: { value: '2026-08-26' } });
    expect(
      screen.queryByText(/O caixa referente à data 25\/08\/2026 já foi enviado em um lote anterior/i)
    ).not.toBeInTheDocument();

    expect(btnAdicionar).not.toBeDisabled();
    expect(btnRegistrar).not.toBeDisabled();
  });

  it('permite enviar o caixa de uma data anterior quando o lote daquela data foi enviado sem caixa (not_sent)', async () => {
    resolverCapacidadesAmostrasMock.mockReturnValue({
      podeSelecionarOutraUnidade: true,
      podeControlarRecebimento: true,
      podeExportarDiscrepancias: true,
    });

    amostrasListEventsMock.mockResolvedValue([
      {
        id: 'ev-sem-caixa',
        unit_id: 'u2',
        unit_name: 'Vista Serrana',
        barcode: '15755001',
        event_type: 'sent',
        send_date: '2026-08-24',
        event_timestamp: '2026-08-24T09:00:00Z',
        box_status: 'not_sent',
      },
    ]);

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } }); // Vista Serrana
    fireEvent.change(selects[1], { target: { value: 'sent' } }); // Caixa enviado

    const inputDate = screen.getByLabelText(/De quais dias são referentes\?/i);
    fireEvent.change(inputDate, { target: { value: '2026-08-24' } });

    expect(
      screen.queryByText(/já foi enviado em um lote anterior por esta unidade/i)
    ).not.toBeInTheDocument();

    const btnAdicionar = screen.getByRole('button', { name: /\+ Adicionar/i });
    expect(btnAdicionar).not.toBeDisabled();
  });

  it('exibe modal de erro quando o usuário seleciona mais caixas do que datas referentes informadas', async () => {
    resolverCapacidadesAmostrasMock.mockReturnValue({
      podeSelecionarOutraUnidade: true,
      podeControlarRecebimento: true,
      podeExportarDiscrepancias: true,
    });

    renderPage();

    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'm1' } }); // Matriz
    fireEvent.change(selects[1], { target: { value: 'sent' } }); // Caixa enviado

    // Adiciona 1 data referente
    const btnAdicionar = screen.getByRole('button', { name: /\+ Adicionar/i });
    fireEvent.click(btnAdicionar);

    // Aumenta a quantidade para 2 caixas (agora temos 2 caixas e apenas 1 data)
    const btnAumentar = screen.getByLabelText('Aumentar quantidade de caixas');
    fireEvent.click(btnAumentar);
    expect(screen.getByText('2 caixas')).toBeInTheDocument();

    // Clica em Registrar Envios para submeter o lote
    const btnRegistrar = screen.getByRole('button', { name: /Registrar Envios/i });
    fireEvent.click(btnRegistrar);

    // Deve exibir o modal de alerta específico
    const modalErro = screen.getByTestId('modal-erro-datas-caixas');
    expect(modalErro).toBeInTheDocument();
    expect(within(modalErro).getByText(/Datas referentes incompletas/i)).toBeInTheDocument();
    expect(within(modalErro).getByText(/2 caixas/i)).toBeInTheDocument();
    expect(within(modalErro).getByText(/1 data\(s\) referente\(s\)/i)).toBeInTheDocument();
    expect(
      within(modalErro).getByText(/Selecione uma data diferente para cada caixa antes de confirmar o envio do lote/i)
    ).toBeInTheDocument();

    // Fecha o modal pelo botão "Entendido"
    const btnEntendido = within(modalErro).getByRole('button', { name: /Entendido/i });
    fireEvent.click(btnEntendido);
    expect(screen.queryByTestId('modal-erro-datas-caixas')).not.toBeInTheDocument();
  });

  it('bloqueia o envio em /app/amostras quando os códigos não respeitam a configuração de coleta (tamanho ou prefixo inicial)', async () => {
    amostrasCreateBatchMock.mockReset();
    definirConfiguracaoColetaLocal({
      versao: 1,
      regras: [
        {
          id: 'local',
          nome: 'Exame Local',
          tipoOrigem: 'local',
          ativo: true,
          quantidadeCaracteres: 8,
          prefixosPermitidos: ['13'],
          apenasNumeros: true,
          extrairComandaAutomatica: true,
        },
        {
          id: 'terceirizado',
          nome: 'Exame Terceirizado',
          tipoOrigem: 'terceirizado',
          ativo: true,
          quantidadeCaracteres: 12,
          prefixosPermitidos: ['789', '500'],
          apenasNumeros: true,
          extrairComandaAutomatica: false,
        },
      ],
    });

    renderPage();
    expect(await screen.findByText('Histórico de Envios')).toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'u2' } });
    fireEvent.change(selects[1], { target: { value: 'not_sent' } });

    // Código de 8 dígitos com início '12' (não permitido, pois exige início '13')
    fireEvent.change(screen.getByPlaceholderText('Escaneie ou digite os códigos aqui...'), {
      target: { value: '12901201' },
    });

    expect(screen.getByText(/Código fora do padrão .*início: 13/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Registrar Envios/i }));

    expect(screen.queryByText('Confirmar Registro de Envios')).not.toBeInTheDocument();
    expect(amostrasCreateBatchMock).not.toHaveBeenCalled();

    // Agora informa códigos que respeitam os prefixos configurados ('13' p/ 8 dígitos e '500' p/ 12 dígitos)
    fireEvent.change(screen.getByPlaceholderText('Escaneie ou digite os códigos aqui...'), {
      target: { value: '13901201\n500123456789' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Registrar Envios/i }));
    expect(await screen.findByText('Confirmar Registro de Envios')).toBeInTheDocument();
  });
});
