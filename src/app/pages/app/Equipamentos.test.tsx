import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Equipamentos from './Equipamentos';
import * as equipamentosApi from '../../utils/equipamentosApi';
import {
  obterUrlConsultaPublica,
  montarTextoQrCodeProduto,
  obterUrlDownloadPdf,
} from '../../utils/etiquetaPatrimonioImpressao';
import { criarFichaTecnicaEquipamentoPdf } from '../../utils/fichaTecnicaEquipamentoPdf';

const listarEquipamentosMock = vi.fn();
const obterMetricasEquipamentosMock = vi.fn();
const obterConfigEquipamentosMock = vi.fn();
const listarUnidadesMock = vi.fn();
const buscarMinhaMatrizConfiguracaoMock = vi.fn();
const obterLogoMatrizSalvaLocalMock = vi.fn();
const criarEquipamentoMock = vi.fn();
const excluirEquipamentoMock = vi.fn();

vi.mock('../../utils/equipamentosApi', () => ({
  formatarPatrimonio: (seq: number, prefixo?: string, digitos = 6) =>
    `${prefixo && prefixo.trim() ? `${prefixo.trim().toUpperCase()}-` : ''}${String(seq).padStart(digitos, '0')}`,
  CONFIG_PADRAO: {
    prefixo: '',
    digitos: 6,
    tamanhoEtiqueta: '50x25',
    estiloEtiqueta: 'qrcode',
    categoriasPersonalizadas: [],
    vidaUtilAnos: 5,
  },
  listarEquipamentos: (...args: unknown[]) => listarEquipamentosMock(...args),
  obterMetricasEquipamentos: (...args: unknown[]) => obterMetricasEquipamentosMock(...args),
  obterConfigEquipamentos: (...args: unknown[]) => obterConfigEquipamentosMock(...args),
  salvarConfigEquipamentos: vi.fn(),
  criarEquipamento: (...args: unknown[]) => criarEquipamentoMock(...args),
  atualizarEquipamento: vi.fn(),
  transferirEquipamento: vi.fn(),
  registrarManutencaoEquipamento: vi.fn(),
  darBaixaEquipamento: vi.fn(),
  descartarEquipamento: vi.fn(),
  obterEspecificacoesDescarte: vi.fn(() => ({
    classificacaoResiduo: 'REEE Classe II A - Resíduo Eletroeletrônico',
    normasAplicaveis: ['Lei 12.305/2010 (PNRS)', 'ABNT NBR 16156', 'LGPD Art. 16'],
    cuidadosCriticos: [
      'Destruição física ou desmagnetização irrecuperável de unidades de armazenamento (HD/SSD).',
      'Remoção de baterias de lítio antes da trituração.',
    ],
    passoAPassoDescarte: [
      {
        titulo: 'Sanitização de Dados (LGPD)',
        descricao: 'Executar wipe criptográfico com padrão NIST 800-88 ou destruição física do HD/SSD.',
      },
      {
        titulo: 'Remoção de Periféricos e Baterias',
        descricao: 'Segregar baterias e cabos de força.',
      },
      {
        titulo: 'Encaminhamento para Logística Reversa',
        descricao: 'Entregar o equipamento a um operador ambiental certificado.',
      },
    ],
    destinacaoRecomendada: 'Centro de reciclagem de eletrônicos especializado.',
  })),
  marcarEtiquetaImpressa: vi.fn(),
  excluirEquipamento: (...args: unknown[]) => excluirEquipamentoMock(...args),
  obterEquipamentoDetalhes: vi.fn(),
}));

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: (...args: unknown[]) => listarUnidadesMock(...args),
}));

vi.mock('../../utils/matrizConfiguracoesApi', () => ({
  buscarMinhaMatrizConfiguracao: (...args: unknown[]) => buscarMinhaMatrizConfiguracaoMock(...args),
  obterLogoMatrizSalvaLocal: (...args: unknown[]) => obterLogoMatrizSalvaLocalMock(...args),
}));

vi.mock('../../components/ui/tabs', () => ({
  Tabs: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children, value, className, ...props }: any) => (
    <button type="button" role="tab" data-value={value} className={className} {...props}>
      {children}
    </button>
  ),
  TabsContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('Equipamentos Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listarUnidadesMock.mockResolvedValue([
      { id: '1', slug: 'unidade-centro', nome: 'Unidade Centro' },
    ]);
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório Matriz Central',
      logoUrl: 'data:image/png;base64,mockLogo',
      cidade: 'São Paulo',
      cnpj: '12.345.678/0001-90',
      gestorNome: 'Dra. Ana Silva',
    });
    obterLogoMatrizSalvaLocalMock.mockReturnValue('data:image/png;base64,mockLogo');
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza o título da página e as abas principais', async () => {
    listarEquipamentosMock.mockResolvedValue([
      {
        id: '1',
        patrimonio: '000001',
        sequencial: 1,
        categoria: 'computador',
        descricao: 'Dell Optiplex 7090',
        especificacoes: {},
        localTipo: 'matriz',
        status: 'em_uso',
        criadoEm: '2026-10-13',
        atualizadoEm: '2026-10-13',
      },
    ]);

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 4500,
      etiquetasPendentes: 1,
      porTipo: { computador: 1 },
      porStatus: { em_uso: 1 },
      porLocal: { Matriz: 1 },
      garantias: {
        vencendo30Dias: 0,
        vencendo60Dias: 0,
        vencendo90Dias: 0,
        vencidas: 0,
      },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    expect(screen.getByText('Equipamentos & Patrimônio')).toBeInTheDocument();
    expect(screen.getByText(/Inventário/)).toBeInTheDocument();
    expect(screen.getByText(/Métricas & Painel/)).toBeInTheDocument();
    expect(screen.getByText(/Etiquetas Pendentes/)).toBeInTheDocument();
    expect(screen.getByText(/Configurações & Tipos/)).toBeInTheDocument();
    expect(screen.getByText(/Selecione um tipo, local ou status para visualizar os equipamentos/i)).toBeInTheDocument();

    const inputBusca = screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i);
    fireEvent.change(inputBusca, { target: { value: 'Dell' } });

    await waitFor(() => {
      expect(screen.getAllByText('000001').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Dell Optiplex 7090').length).toBeGreaterThan(0);
    });
  });

  it('exibe a identificação visual e o nome da matriz herdados de /app/configuracoes', async () => {
    listarEquipamentosMock.mockResolvedValue([]);
    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 0,
      totalAtivos: 0,
      totalBaixados: 0,
      valorPatrimonialTotal: 0,
      etiquetasPendentes: 0,
      porTipo: {},
      porStatus: {},
      porLocal: {},
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });
    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });
    buscarMinhaMatrizConfiguracaoMock.mockResolvedValue({
      nome: 'Laboratório Matriz Central',
      logoUrl: 'data:image/png;base64,mockLogo',
      cidade: 'São Paulo',
      cnpj: '12.345.678/0001-90',
      gestorNome: 'Dra. Ana Silva',
    });
    obterLogoMatrizSalvaLocalMock.mockReturnValue('data:image/png;base64,mockLogo');

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    // Clica / aciona a aba Configurações & Tipos via click
    const abaConfig = screen.getByRole('tab', { name: /Configurações & Tipos/ });
    fireEvent.click(abaConfig);

    await waitFor(() => {
      expect(screen.getByText(/Identificação Visual e Dados da Matriz/i)).toBeInTheDocument();
      expect(screen.queryByText(/Sincronizado de \/app\/configuracoes/i)).not.toBeInTheDocument();
      expect(screen.getByText('Laboratório Matriz Central')).toBeInTheDocument();
      expect(screen.getByText('São Paulo')).toBeInTheDocument();
      expect(screen.getByText('12.345.678/0001-90')).toBeInTheDocument();
      expect(screen.queryByText(/Central de Prontuários & Fichas Técnicas \(PDF\)/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Ao vivo: Sincronizado e salvo na nuvem/i)).not.toBeInTheDocument();
    });
  });

  it('monta link seguro de download direto codificado no QR Code', () => {
    const urlDownload = obterUrlDownloadPdf('000001', 'https://meu-laboratorio.com.br', 'sec_teste123');
    expect(urlDownload).toBe('https://meu-laboratorio.com.br/download-ficha-tecnica/000001?token=sec_teste123');
  });

  it('monta dados em texto puro para gravação direta no QR Code quando necessário', () => {
    const textoQr = montarTextoQrCodeProduto({
      patrimonio: '000001',
      descricao: 'Notebook Dell Latitude 5420',
      responsavelNome: 'Dra. Ana Silva',
      localTipo: 'matriz',
      setor: 'TI',
      marca: 'Dell',
      modelo: 'Latitude 5420',
      numeroSerie: 'BRG123456X',
      status: 'em_uso',
    }, 'Laboratório Central');

    expect(textoQr).toContain('PATRIMÔNIO: 000001');
    expect(textoQr).toContain('PRODUTO: Notebook Dell Latitude 5420');
    expect(textoQr).toContain('RESPONSÁVEL: Dra. Ana Silva');
    expect(textoQr).toContain('LOCAL: Laboratório Central - TI');
    expect(textoQr).toContain('MARCA/MOD: Dell Latitude 5420');
    expect(textoQr).toContain('SÉRIE: BRG123456X');
    expect(textoQr).toContain('STATUS: EM_USO');
  });

  it('gera documento PDF da ficha técnica do produto com informações completas e campos do responsável', async () => {
    const pdf = await criarFichaTecnicaEquipamentoPdf({
      patrimonio: '000001',
      descricao: 'Notebook Dell Latitude 5420',
      categoria: 'notebook',
      marca: 'Dell',
      modelo: 'Latitude 5420',
      numeroSerie: 'BRG123456X',
      responsavelNome: 'Dra. Ana Silva',
      local: 'Matriz - TI',
      setor: 'TI',
      status: 'em_uso',
      especificacoes: {
        Processador: 'Intel Core i7 11ª Gen',
        'Memória RAM': '16 GB DDR4',
      },
    }, { incluirQrCode: false });

    expect(pdf).toBeDefined();
    expect(pdf.internal.pages.length).toBeGreaterThanOrEqual(1);
  });

  it('atualiza o código de patrimônio no inventário quando há prefixo configurado', async () => {
    listarEquipamentosMock.mockResolvedValue([
      {
        id: '1',
        patrimonio: '000001',
        sequencial: 1,
        categoria: 'computador',
        descricao: 'Notebook ThinkPad T14',
        especificacoes: {},
        localTipo: 'matriz',
        status: 'em_uso',
        criadoEm: '2026-10-13',
        atualizadoEm: '2026-10-13',
      },
    ]);

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 6500,
      etiquetasPendentes: 0,
      porTipo: { computador: 1 },
      porStatus: { em_uso: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: 'PAT',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'ThinkPad' } });

    await waitFor(() => {
      expect(screen.getAllByText('PAT-000001').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Notebook ThinkPad T14').length).toBeGreaterThan(0);
    });
  });

  it('abre o modal com os 3 passos de baixa patrimonial e valida os campos obrigatórios', async () => {
    listarEquipamentosMock.mockResolvedValue([
      {
        id: 'eq-1',
        patrimonio: '000001',
        sequencial: 1,
        categoria: 'computador',
        descricao: 'Servidor Dell PowerEdge',
        especificacoes: {},
        localTipo: 'matriz',
        status: 'manutencao',
        criadoEm: '2026-10-13',
        atualizadoEm: '2026-10-13',
      },
    ]);

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 12000,
      etiquetasPendentes: 0,
      porTipo: { computador: 1 },
      porStatus: { manutencao: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'Servidor' } });

    await waitFor(() => {
      expect(screen.getAllByText('Servidor Dell PowerEdge').length).toBeGreaterThan(0);
    });

    // Clica no botão de baixa (ação Baixa Patrimonial disponível no card mobile e na tabela desktop)
    const btnBaixa = screen.getAllByRole('button', { name: /Baixa Patrimonial/i })[0];
    fireEvent.click(btnBaixa);

    // Modal deve abrir exibindo os 3 passos oficiais
    expect(screen.getByText('Processo de Baixa Patrimonial')).toBeInTheDocument();
    expect(screen.getByText('1. Equipamento quebra')).toBeInTheDocument();
    expect(screen.getAllByText('Em manutenção').length).toBeGreaterThan(0);
    expect(screen.getByText('2. Decisão de dar baixa')).toBeInTheDocument();
    expect(screen.getByText('3. Baixa concluída')).toBeInTheDocument();
    expect(screen.getByText(/Registre o motivo, a data, o responsável e, se possível, o laudo técnico/i)).toBeInTheDocument();

    // Verifica que os campos obrigatórios estão presentes
    expect(screen.getByLabelText(/Data da Baixa \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Responsável pela Decisão da Baixa \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Motivo e Justificativa Detalhada \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Laudo Técnico \/ Parecer que Justifica a Retirada \*/i)).toBeInTheDocument();
  }, 15000);

  it('exibe botão de descarte para equipamento baixado e abre modal com especificações ambientais e formulário', async () => {
    listarEquipamentosMock.mockResolvedValue([
      {
        id: 'eq-baixado-1',
        patrimonio: '000002',
        sequencial: 2,
        categoria: 'computador',
        descricao: 'Desktop Dell OptiPlex Antigo',
        especificacoes: {},
        localTipo: 'matriz',
        status: 'baixado',
        dadosBaixa: {
          motivo: 'Inviabilidade técnica de reparo',
          dataBaixa: '2026-10-14',
          responsavel: 'Carlos Silva',
          laudoTecnico: 'Placa-mãe queimada sem reposição.',
        },
        criadoEm: '2026-10-14',
        atualizadoEm: '2026-10-14',
      },
    ]);

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 0,
      totalBaixados: 1,
      valorPatrimonialTotal: 0,
      etiquetasPendentes: 0,
      porTipo: { computador: 1 },
      porStatus: { baixado: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'Desktop' } });

    await waitFor(() => {
      expect(screen.getAllByText('Desktop Dell OptiPlex Antigo').length).toBeGreaterThan(0);
    });

    // Para equipamento baixado, o botão de Descarte deve estar visível
    const btnDescarte = screen.getAllByRole('button', { name: /Descarte técnico e ambiental/i })[0];
    expect(btnDescarte).toBeInTheDocument();
    fireEvent.click(btnDescarte);

    // Modal de Descarte deve abrir
    expect(screen.getByText('Descarte Técnico & Ambiental')).toBeInTheDocument();
    expect(screen.getByText('Especificações de Descarte')).toBeInTheDocument();
    expect(screen.getByText(/Classificação Oficial do Resíduo/i)).toBeInTheDocument();
    expect(screen.getByText(/REEE Classe II A/i)).toBeInTheDocument();
    expect(screen.getByText(/Cuidados Críticos de Segurança e Meio Ambiente/i)).toBeInTheDocument();
    expect(screen.getByText(/Procedimento Operacional Padrão \(Passo a Passo\)/i)).toBeInTheDocument();

    // Avança para aba de registro
    const btnAbaRegistro = screen.getAllByRole('button', { name: /Registrar Destinação Final/i })[0];
    fireEvent.click(btnAbaRegistro);

    expect(screen.getByLabelText(/Empresa Coletora \/ Destinatário Ambiental \*/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Responsável Interno \*/i)).toBeInTheDocument();
  });

  it('abre a aba de configurações em ações para alterar descrição e nome do responsável pelo aparelho', async () => {
    const atualizarEquipamentoMock = vi.spyOn(equipamentosApi, 'atualizarEquipamento').mockResolvedValue({} as any);

    listarEquipamentosMock.mockResolvedValue([
      {
        id: 'eq-cfg-1',
        patrimonio: '000045',
        sequencial: 45,
        categoria: 'computador',
        descricao: 'Notebook Lenovo ThinkPad',
        marca: 'Lenovo',
        modelo: 'ThinkPad T14',
        numeroSerie: 'PF123456',
        localTipo: 'matriz',
        setor: 'TI',
        responsavelNome: 'Mariana Costa',
        status: 'em_uso',
        criadoEm: '2026-10-14',
        atualizadoEm: '2026-10-14',
      },
    ]);

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 5000,
      etiquetasPendentes: 0,
      porTipo: { computador: 1 },
      porStatus: { em_uso: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'ThinkPad' } });

    await waitFor(() => {
      expect(screen.getAllByText('Notebook Lenovo ThinkPad').length).toBeGreaterThan(0);
    });

    // O responsável deve estar visível na listagem
    expect(screen.getAllByText('Mariana Costa').length).toBeGreaterThan(0);

    // Clica no botão de Configurações em Ações
    const btnConfigurar = screen.getAllByRole('button', { name: /Configurar e alterar dados do equipamento/i })[0];
    expect(btnConfigurar).toBeInTheDocument();
    fireEvent.click(btnConfigurar);

    // Modal de Configurações deve estar aberto com título e abas
    expect(screen.getByText(/Configurações do Equipamento/i)).toBeInTheDocument();
    expect(screen.getByText('Geral & Responsável')).toBeInTheDocument();
    expect(screen.getByText('Config. Técnicas')).toBeInTheDocument();
    expect(screen.getByText('Aquisição & NF')).toBeInTheDocument();

    // Campos de Descrição e Responsável pré-carregados
    const inputDesc = screen.getByLabelText(/Descrição \/ Nome do Equipamento/i);
    expect(inputDesc).toHaveValue('Notebook Lenovo ThinkPad');

    const inputResp = screen.getByLabelText(/Nome do Responsável pelo Aparelho/i);
    expect(inputResp).toHaveValue('Mariana Costa');

    // Modifica a descrição e o responsável
    fireEvent.change(inputDesc, { target: { value: 'Notebook Lenovo ThinkPad Atualizado' } });
    fireEvent.change(inputResp, { target: { value: 'Carlos Silva - Suporte TI' } });

    // Salva as alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Configurações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(atualizarEquipamentoMock).toHaveBeenCalledWith(
        'eq-cfg-1',
        expect.objectContaining({
          descricao: 'Notebook Lenovo ThinkPad Atualizado',
          responsavelNome: 'Carlos Silva - Suporte TI',
        }),
      );
    });
  }, 30000);

  it('ao cadastrar novo equipamento, salva com sucesso, dá feedback visual e insere imediatamente na listagem sem precisar recarregar', async () => {
    const novoEquipamentoCriado: equipamentosApi.Equipamento = {
      id: 'eq-novo-99',
      patrimonio: '000099',
      sequencial: 99,
      categoria: 'computador',
      descricao: 'Workstation Dell Precision',
      marca: 'Dell',
      modelo: 'Precision 3660',
      numeroSerie: 'SN-DELL-99',
      localTipo: 'matriz',
      setor: 'Laboratório Central',
      responsavelNome: 'Dr. Roberto Mendes',
      status: 'em_uso',
      criadoEm: '2026-10-14T10:00:00Z',
      atualizadoEm: '2026-10-14T10:00:00Z',
    };

    criarEquipamentoMock.mockResolvedValue(novoEquipamentoCriado);

    listarEquipamentosMock.mockResolvedValue([
      {
        id: 'eq-1',
        patrimonio: '000001',
        sequencial: 1,
        categoria: 'computador',
        descricao: 'PC Antigo Matriz',
        localTipo: 'matriz',
        status: 'em_uso',
        criadoEm: '2026-10-01',
        atualizadoEm: '2026-10-01',
      },
    ]);

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 2500,
      etiquetasPendentes: 0,
      porTipo: { computador: 1 },
      porStatus: { em_uso: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'PC' } });

    // Espera carregar a tela
    await waitFor(() => {
      expect(screen.getAllByText('PC Antigo Matriz').length).toBeGreaterThan(0);
    });

    // Clica no botão "+ Novo Equipamento"
    const btnNovo = screen.getByRole('button', { name: /Novo Equipamento/i });
    expect(btnNovo).toBeInTheDocument();
    fireEvent.click(btnNovo);

    // Modal de Novo Equipamento deve estar aberto
    expect(screen.getByText('Cadastrar Novo Equipamento')).toBeInTheDocument();

    // Preenche a descrição
    const inputDesc = screen.getByLabelText(/Descrição \/ Nome do Equipamento/i);
    fireEvent.change(inputDesc, { target: { value: 'Workstation Dell Precision' } });

    // Preenche a marca, modelo, série e o responsável
    const inputMarca = screen.getByLabelText(/^Marca/i);
    fireEvent.change(inputMarca, { target: { value: 'Dell' } });

    const inputModelo = screen.getByLabelText(/^Modelo/i);
    fireEvent.change(inputModelo, { target: { value: 'Precision 3660' } });

    const inputSerie = screen.getByLabelText(/Nº de Série \/ Service Tag/i);
    fireEvent.change(inputSerie, { target: { value: 'SN-DELL-99' } });

    const inputResp = screen.getByLabelText(/Nome do Responsável pelo Aparelho/i);
    fireEvent.change(inputResp, { target: { value: 'Dr. Roberto Mendes' } });

    // Clica no botão "Salvar Equipamento"
    const btnSalvar = screen.getByRole('button', { name: /Salvar Equipamento/i });
    fireEvent.click(btnSalvar);

    // Verifica que criarEquipamento foi acionado com o payload
    await waitFor(() => {
      expect(criarEquipamentoMock).toHaveBeenCalledWith(
        expect.objectContaining({
          descricao: 'Workstation Dell Precision',
          marca: 'Dell',
          responsavelNome: 'Dr. Roberto Mendes',
        }),
      );
    });

    // Verifica que o novo equipamento APARECE IMEDIATAMENTE NA LISTAGEM SEM PRECISAR DE RECARREGAR A PÁGINA
    await waitFor(() => {
      expect(screen.getAllByText('Workstation Dell Precision').length).toBeGreaterThan(0);
      expect(screen.getAllByText('000099').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Dr. Roberto Mendes').length).toBeGreaterThan(0);
    });

    // Verifica que o badge de destaque "NOVO" está visível
    expect(screen.getAllByText(/NOVO/i).length).toBeGreaterThan(0);
  }, 15000);

  it('unifica o botão de imprimir etiqueta com o Código QR de download do PDF em uma única ação integrada', async () => {
    listarEquipamentosMock.mockResolvedValue([
      {
        id: 'eq-unif-1',
        patrimonio: '000123',
        sequencial: 123,
        categoria: 'computador',
        descricao: 'Servidor Dell PowerEdge R750',
        marca: 'Dell',
        localTipo: 'matriz',
        setor: 'Datacenter',
        responsavelNome: 'Equipe de Infraestrutura',
        status: 'em_uso',
        criadoEm: '2026-10-14',
      },
    ]);

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 15000,
      etiquetasPendentes: 0,
      porTipo: { computador: 1 },
      porStatus: { em_uso: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'Servidor' } });

    await waitFor(() => {
      expect(screen.getAllByText('Servidor Dell PowerEdge R750').length).toBeGreaterThan(0);
    });

    // Encontra o botão unificado de Etiqueta & QR Code
    const btnUnificado = screen.getAllByRole('button', {
      name: /Imprimir etiqueta e QR Code de download do PDF/i,
    })[0];
    expect(btnUnificado).toBeInTheDocument();
    fireEvent.click(btnUnificado);

    // O modal unificado deve abrir com o título oficial
    await waitFor(() => {
      expect(screen.getByText('Etiqueta & Código QR de Download do PDF')).toBeInTheDocument();
      expect(screen.getByText('Imprimir Etiqueta Térmica (50x25 mm com QR Code)')).toBeInTheDocument();
      expect(screen.getByText('QR Code (PNG)')).toBeInTheDocument();
      expect(screen.getByText('QR Code (SVG)')).toBeInTheDocument();
      expect(screen.getByText('Ficha (PDF)')).toBeInTheDocument();
    });
  }, 15000);

  it('fecha o menu e abre o modal rápido de confirmação ao salvar em Cadastrar Novo Equipamento e em Configurações do Equipamento', async () => {
    const itemExistente: equipamentosApi.Equipamento = {
      id: 'eq-confirm-1',
      patrimonio: '000050',
      sequencial: 50,
      categoria: 'computador',
      descricao: 'Desktop Dell Vostro 3020',
      marca: 'Dell',
      responsavelNome: 'Lucas Santos',
      localTipo: 'matriz',
      status: 'em_uso',
      criadoEm: '2026-10-14',
    };

    const itemNovoCriado: equipamentosApi.Equipamento = {
      id: 'eq-confirm-novo',
      patrimonio: '000051',
      sequencial: 51,
      categoria: 'impressora',
      descricao: 'Impressora Laser HP Matriz',
      marca: 'HP',
      responsavelNome: 'Aline Oliveira',
      localTipo: 'matriz',
      status: 'em_uso',
      criadoEm: '2026-10-15',
    };

    listarEquipamentosMock.mockResolvedValue([itemExistente]);
    criarEquipamentoMock.mockResolvedValue(itemNovoCriado);
    const atualizarEquipamentoMock = vi.spyOn(equipamentosApi, 'atualizarEquipamento').mockResolvedValue({
      ...itemExistente,
      descricao: 'Desktop Dell Vostro 3020 Atualizado',
    });

    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 2500,
      etiquetasPendentes: 0,
      porTipo: { computador: 1 },
      porStatus: { em_uso: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });

    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'Desktop' } });

    await waitFor(() => {
      expect(screen.getAllByText('Desktop Dell Vostro 3020').length).toBeGreaterThan(0);
    });

    // 1. TESTE DO NOVO EQUIPAMENTO: Fechar menu e abrir modal rápido de confirmação
    const btnNovo = screen.getByRole('button', { name: /Novo Equipamento/i });
    fireEvent.click(btnNovo);

    // Menu "Cadastrar Novo Equipamento" aberto
    expect(screen.getByText('Cadastrar Novo Equipamento')).toBeInTheDocument();

    const inputDesc = screen.getByLabelText(/Descrição \/ Nome do Equipamento/i);
    fireEvent.change(inputDesc, { target: { value: 'Impressora Laser HP Matriz' } });

    const inputResp = screen.getByLabelText(/Nome do Responsável pelo Aparelho/i);
    fireEvent.change(inputResp, { target: { value: 'Carlos TI' } });

    const inputMarca = screen.getByLabelText(/^Marca/i);
    fireEvent.change(inputMarca, { target: { value: 'HP' } });

    const inputModelo = screen.getByLabelText(/^Modelo/i);
    fireEvent.change(inputModelo, { target: { value: 'LaserJet 107a' } });

    const inputSerie = screen.getByLabelText(/Nº de Série \/ Service Tag/i);
    fireEvent.change(inputSerie, { target: { value: 'BR123456' } });

    const btnSalvarNovo = screen.getByRole('button', { name: /Salvar Equipamento/i });
    fireEvent.click(btnSalvarNovo);

    // O menu de cadastro deve ter fechado e o ModalConfirmacaoSalvo deve estar aberto
    await waitFor(() => {
      expect(screen.queryByText('Cadastrar Novo Equipamento')).not.toBeInTheDocument();
      expect(screen.getByText('Equipamento Cadastrado com Sucesso!')).toBeInTheDocument();
      expect(screen.getAllByText('000051').length).toBeGreaterThan(0);
      expect(screen.getByText('Novo Cadastro')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Concluir & Ver no Inventário/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Etiqueta & QR/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Ficha \(PDF\)/i })).toBeInTheDocument();
    });

    // Clica em "Concluir & Ver no Inventário" para fechar a confirmação
    fireEvent.click(screen.getByRole('button', { name: /Concluir & Ver no Inventário/i }));
    await waitFor(() => {
      expect(screen.queryByText('Equipamento Cadastrado com Sucesso!')).not.toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'Desktop' } });
    await waitFor(() => {
      expect(screen.getAllByText('Desktop Dell Vostro 3020').length).toBeGreaterThan(0);
    });

    // 2. TESTE DE CONFIGURAÇÕES DO EQUIPAMENTO: Fechar menu e abrir modal rápido de confirmação
    const btnConfigurar = screen.getAllByRole('button', { name: /Configurar e alterar dados do equipamento/i })[0];
    fireEvent.click(btnConfigurar);

    // Menu "Configurações do Equipamento" aberto
    expect(screen.getByText(/Configurações do Equipamento/i)).toBeInTheDocument();

    const btnSalvarConfig = screen.getByRole('button', { name: /Salvar Configurações/i });
    fireEvent.click(btnSalvarConfig);

    // O menu de configurações deve ter fechado e o ModalConfirmacaoSalvo deve abrir com "Configurações Salvas com Sucesso!"
    await waitFor(() => {
      expect(screen.queryByText(/Altere a descrição, nome do responsável pelo aparelho/i)).not.toBeInTheDocument();
      expect(screen.getByText('Configurações Salvas com Sucesso!')).toBeInTheDocument();
      expect(screen.getByText('Atualizado')).toBeInTheDocument();
    });

    // Fecha o modal de confirmação
    const btnFechar = screen.getByRole('button', { name: /Fechar confirmação/i });
    fireEvent.click(btnFechar);
    await waitFor(() => {
      expect(screen.queryByText('Configurações Salvas com Sucesso!')).not.toBeInTheDocument();
    });
  }, 30000);

  it('em Cadastrar Novo Equipamento, o cadastro só pode ser realizado se Nome do Responsável, Marca, Modelo e Nº de Série forem preenchidos', async () => {
    listarEquipamentosMock.mockResolvedValue([]);
    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 0,
      totalAtivos: 0,
      totalBaixados: 0,
      valorPatrimonialTotal: 0,
      etiquetasPendentes: 0,
      porTipo: {},
      porStatus: {},
      porLocal: {},
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });
    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: '',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    // Abre o modal de Novo Equipamento
    const btnNovo = screen.getByRole('button', { name: /Novo Equipamento/i });
    fireEvent.click(btnNovo);
    expect(screen.getByText('Cadastrar Novo Equipamento')).toBeInTheDocument();

    const inputDesc = screen.getByLabelText(/Descrição \/ Nome do Equipamento/i);
    const inputResp = screen.getByLabelText(/Nome do Responsável pelo Aparelho/i);
    const inputMarca = screen.getByLabelText(/^Marca/i);
    const inputModelo = screen.getByLabelText(/^Modelo/i);
    const inputSerie = screen.getByLabelText(/Nº de Série \/ Service Tag/i);
    const btnSalvar = screen.getByRole('button', { name: /Salvar Equipamento/i });

    // 1. Tenta salvar apenas com Descrição preenchida (sem Responsável)
    fireEvent.change(inputDesc, { target: { value: 'Notebook Teste' } });
    fireEvent.click(btnSalvar);
    expect(criarEquipamentoMock).not.toHaveBeenCalled();
    expect(screen.getByText('Cadastrar Novo Equipamento')).toBeInTheDocument();

    // 2. Preenche Responsável, mas deixa Marca vazia
    fireEvent.change(inputResp, { target: { value: 'Dra. Ana Paula' } });
    fireEvent.click(btnSalvar);
    expect(criarEquipamentoMock).not.toHaveBeenCalled();

    // 3. Preenche Marca, mas deixa Modelo vazio
    fireEvent.change(inputMarca, { target: { value: 'Dell' } });
    fireEvent.click(btnSalvar);
    expect(criarEquipamentoMock).not.toHaveBeenCalled();

    // 4. Preenche Modelo, mas deixa Nº de Série vazio
    fireEvent.change(inputModelo, { target: { value: 'Inspiron 15' } });
    fireEvent.click(btnSalvar);
    expect(criarEquipamentoMock).not.toHaveBeenCalled();

    // 5. Preenche Nº de Série / Service Tag -> agora deve permitir salvar!
    fireEvent.change(inputSerie, { target: { value: 'TAG-123456' } });
    criarEquipamentoMock.mockResolvedValue({
      id: 'eq-novo-valido',
      patrimonio: '000001',
      sequencial: 1,
      categoria: 'notebook',
      descricao: 'Notebook Teste',
      marca: 'Dell',
      modelo: 'Inspiron 15',
      numeroSerie: 'TAG-123456',
      responsavelNome: 'Dra. Ana Paula',
      localTipo: 'matriz',
      status: 'em_uso',
      criadoEm: '2026-10-15',
      atualizadoEm: '2026-10-15',
    });

    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(criarEquipamentoMock).toHaveBeenCalledWith(
        expect.objectContaining({
          descricao: 'Notebook Teste',
          responsavelNome: 'Dra. Ana Paula',
          marca: 'Dell',
          modelo: 'Inspiron 15',
          numeroSerie: 'TAG-123456',
        }),
      );
    });
  }, 15000);

  it('abre modal de confirmação ao clicar em excluir e só remove após confirmação', async () => {
    const itemParaExcluir = {
      id: 'eq-del-1',
      patrimonio: 'NF-000004',
      sequencial: 4,
      categoria: 'computador',
      descricao: 'teste',
      marca: 'Dell',
      modelo: 'Vostro',
      responsavelNome: 'Roberto Santos',
      localTipo: 'matriz' as const,
      status: 'em_uso' as const,
      etiquetaImpressaEm: null,
      criadoEm: '2026-10-15',
    };

    listarEquipamentosMock.mockResolvedValue([itemParaExcluir]);
    obterMetricasEquipamentosMock.mockResolvedValue({
      totalEquipamentos: 1,
      totalAtivos: 1,
      totalBaixados: 0,
      valorPatrimonialTotal: 1000,
      etiquetasPendentes: 1,
      porTipo: { computador: 1 },
      porStatus: { em_uso: 1 },
      porLocal: { Matriz: 1 },
      garantias: { vencendo30Dias: 0, vencendo60Dias: 0, vencendo90Dias: 0, vencidas: 0 },
    });
    obterConfigEquipamentosMock.mockResolvedValue({
      prefixo: 'NF',
      digitos: 6,
      tamanhoEtiqueta: '50x25',
      estiloEtiqueta: 'qrcode',
      categoriasPersonalizadas: [],
      vidaUtilAnos: 5,
    });
    excluirEquipamentoMock.mockResolvedValue({ sucesso: true });

    render(
      <MemoryRouter>
        <Equipamentos />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText(/Buscar patrimônio, modelo, série/i), { target: { value: 'teste' } });

    await waitFor(() => {
      expect(screen.getAllByText('teste').length).toBeGreaterThan(0);
    });

    // Clica no botão de excluir (lixeira)
    const btnExcluir = screen.getAllByRole('button', { name: /Excluir Cadastro/i })[0];
    fireEvent.click(btnExcluir);

    // Modal de confirmação deve abrir exibindo a pergunta com código de patrimônio e descrição
    expect(screen.getByText('Confirmar Exclusão de Cadastro')).toBeInTheDocument();
    expect(screen.getByText(/Deseja excluir definitivamente o cadastro do equipamento/i)).toBeInTheDocument();
    expect(screen.getAllByText('NF-000004').length).toBeGreaterThan(0);
    expect(screen.getAllByText('(teste)').length).toBeGreaterThan(0);

    // Testa cancelamento primeiro
    const btnCancelar = screen.getByRole('button', { name: /^Cancelar$/i });
    fireEvent.click(btnCancelar);

    await waitFor(() => {
      expect(screen.queryByText('Confirmar Exclusão de Cadastro')).not.toBeInTheDocument();
    });
    expect(excluirEquipamentoMock).not.toHaveBeenCalled();

    // Abre novamente e confirma exclusão definitiva
    fireEvent.click(screen.getAllByRole('button', { name: /Excluir Cadastro/i })[0]);
    expect(screen.getByText('Confirmar Exclusão de Cadastro')).toBeInTheDocument();

    const btnConfirmar = screen.getByRole('button', { name: /Sim, Excluir Definitivamente/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(excluirEquipamentoMock).toHaveBeenCalledWith('eq-del-1');
    });
  }, 15000);
});


