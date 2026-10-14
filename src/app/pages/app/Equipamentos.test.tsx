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
  criarEquipamento: vi.fn(),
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
  excluirEquipamento: vi.fn(),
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
      expect(screen.getByText(/Sincronizado de \/app\/configuracoes/i)).toBeInTheDocument();
      expect(screen.getByText('Laboratório Matriz Central')).toBeInTheDocument();
      expect(screen.getByText('São Paulo')).toBeInTheDocument();
      expect(screen.getByText('12.345.678/0001-90')).toBeInTheDocument();
      expect(screen.getByText(/Central de Prontuários & Fichas Técnicas \(PDF\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Códigos QR com Link de Download Direto da Ficha Técnica \(PDF\)/i)).toBeInTheDocument();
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
  });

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
  });
});

