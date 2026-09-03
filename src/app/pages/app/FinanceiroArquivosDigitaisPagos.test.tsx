import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroArquivosDigitaisPagos from './FinanceiroArquivosDigitaisPagos';
import { salvarContasPagar } from '../../utils/contasPagarOneDriveApi';
import * as supabaseService from '../../services/contasPagarSupabaseService';
import * as unidadesApi from '../../utils/unidadesApi';

const hoje = new Date();
const mesCompetencia = String(hoje.getMonth() + 1).padStart(2, '0');
const anoCompetencia = String(hoje.getFullYear());

const contaPagaMock = {
  id: 'cp-paga-teste',
  matrizId: 'matriz-padrao',
  unidadeId: 'u-patos',
  unidadeNome: 'UNIDADE PATOS',
  tipoConta: 'Internet',
  mesCompetencia,
  anoCompetencia,
  dataVencimento: hoje.toISOString().split('T')[0],
  dataEmissao: hoje.toISOString().split('T')[0],
  dataPagamento: hoje.toISOString().split('T')[0],
  valor: 120,
  valorPago: 120,
  status: 'PAGO' as const,
  arquivoConta: {
    nome: 'fatura_internet.pdf',
    url: '#',
    tamanhoBytes: 85000,
  },
  arquivoComprovante: {
    nome: 'comprovante_internet.pdf',
    url: '#',
    tamanhoBytes: 95000,
  },
  createdAt: hoje.toISOString(),
  updatedAt: hoje.toISOString(),
};

const contaPendenteMock = {
  id: 'cp-pendente-teste',
  matrizId: 'matriz-padrao',
  unidadeId: 'u-serra',
  unidadeNome: 'UNIDADE SERRA NEGRA',
  tipoConta: 'Energia Elétrica',
  mesCompetencia,
  anoCompetencia,
  dataVencimento: hoje.toISOString().split('T')[0],
  dataEmissao: hoje.toISOString().split('T')[0],
  valor: 450,
  status: 'PENDENTE' as const,
  arquivoConta: {
    nome: 'fatura_luz.pdf',
    url: '#',
    tamanhoBytes: 120000,
  },
  createdAt: hoje.toISOString(),
  updatedAt: hoje.toISOString(),
};

describe('FinanceiroArquivosDigitaisPagos', () => {
  beforeEach(() => {
    localStorage.clear();
    salvarContasPagar([{ ...contaPagaMock }, { ...contaPendenteMock }]);
    vi.spyOn(supabaseService, 'carregarContasPagarDoSupabase').mockResolvedValue([
      { ...contaPagaMock },
      { ...contaPendenteMock },
    ]);
    vi.spyOn(supabaseService, 'salvarContaPagarNoSupabase').mockImplementation(async (c: any) => c);
    vi.spyOn(supabaseService, 'excluirContaPagarDoSupabase').mockImplementation(async () => {
      salvarContasPagar([]);
    });
    vi.spyOn(unidadesApi, 'listarUnidades').mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renderiza o cabeçalho, status da Nuvem Supabase e apenas lançamentos PAGOS', async () => {
    render(
      <MemoryRouter>
        <FinanceiroArquivosDigitaisPagos />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: /Arquivos Digitais Pagos/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nuvem Supabase Ativa/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Backup dos Arquivos/i })).toBeInTheDocument();

    // Deve exibir a conta paga
    expect(await screen.findByText('comprovante_internet.pdf', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(await screen.findByText('fatura_internet.pdf', {}, { timeout: 3000 })).toBeInTheDocument();

    // NÃO deve exibir a conta pendente nesta rota dedicada
    expect(screen.queryByText('fatura_luz.pdf')).not.toBeInTheDocument();
  });

  it('permite abrir o modal de Nuvem Supabase & Backups Garantidos', async () => {
    render(
      <MemoryRouter>
        <FinanceiroArquivosDigitaisPagos />
      </MemoryRouter>
    );

    const btnNuvem = await screen.findByRole('button', { name: /Nuvem Supabase Ativa/i });
    fireEvent.click(btnNuvem);

    expect(await screen.findByText(/Nuvem Supabase & Backups Garantidos/i)).toBeInTheDocument();
    expect(screen.getByText(/Nuvem Supabase Operacional/i)).toBeInTheDocument();
  });

  it('permite abrir o modal de seleção de filtros e aplicar filtros com carregamento rápido', async () => {
    render(
      <MemoryRouter>
        <FinanceiroArquivosDigitaisPagos />
      </MemoryRouter>
    );

    const btnFiltro = await screen.findByRole('button', { name: /Filtrar Arquivos Pagos/i });
    fireEvent.click(btnFiltro);

    expect(await screen.findByText(/Filtrar Arquivos Digitais Pagos/i)).toBeInTheDocument();

    const btnAplicar = screen.getByRole('button', { name: /Aplicar Filtros e Carregar/i });
    fireEvent.click(btnAplicar);

    // Modal de carregamento abre
    expect(await screen.findByText(/Carregando Arquivos Digitais/i)).toBeInTheDocument();

    // Fecha após animação rápida
    await waitFor(() => {
      expect(screen.queryByText(/Carregando Arquivos Digitais/i)).not.toBeInTheDocument();
    });
  });

  it('permite abrir o modal de edição de quitação e comprovante', async () => {
    render(
      <MemoryRouter>
        <FinanceiroArquivosDigitaisPagos />
      </MemoryRouter>
    );

    await screen.findByText('comprovante_internet.pdf', {}, { timeout: 3000 });

    const btnEditar = screen.getByTitle(/Editar Dados da Conta/i);
    fireEvent.click(btnEditar);

    expect(await screen.findByText(/Editar Conta e Comprovante Quitado/i)).toBeInTheDocument();
  });
});
