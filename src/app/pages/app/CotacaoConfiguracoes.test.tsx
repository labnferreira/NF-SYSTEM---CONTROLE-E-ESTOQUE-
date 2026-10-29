import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoConfiguracoes from './CotacaoConfiguracoes';
import type { CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import { atualizarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';

const navigateMock = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

const createMockPdfItem = (): CotacaoPdfBibliotecaItem => ({
  id: 'pdf-teste-1',
  nome: 'Cotação de Materiais',
  subgrupo: {
    id: 'sub-1',
    nome: 'Subgrupo Luvas',
    grupos: [
      {
        id: 'grp-1',
        nome: 'Luva de Procedimento Cirúrgico',
        estoqueMinimo: 10,
        totalAtual: 2,
        unidade: 'CX',
        quantidadeSolicitada: 5,
        itensRelacionados: 1,
        status: 'baixo',
      },
      {
        id: 'grp-2',
        nome: 'Seringa Descartável 10ml',
        estoqueMinimo: 20,
        totalAtual: 5,
        unidade: 'UN',
        quantidadeSolicitada: 15,
        itensRelacionados: 1,
        status: 'baixo',
      },
    ],
  },
  config: {
    titulo: 'Cotação Geral',
    numeroCotacao: '042',
    rodapeEsquerdo: 'Matriz Teste',
    rodapeDireito: 'MAT-01',
    observacoes: '',
    nomeArquivoPrefixo: 'cotacao',
    mostrarDataGeracao: true,
    mostrarDescricao: true,
    mostrarEstoqueAtual: true,
    mostrarEstoqueMinimo: true,
    mostrarItensVinculados: true,
    mostrarObservacoes: true,
  },
  createdByName: 'Carlos Comprador',
  status: 'pendente',
  createdAt: '2026-09-04T08:00:00.000Z',
  updatedAt: '2026-09-04T08:30:00.000Z',
});

let currentMockPdfItem = createMockPdfItem();

vi.mock('../../utils/cotacaoPdfBiblioteca', () => ({
  obterCotacaoPdfBibliotecaPorId: vi.fn(() => currentMockPdfItem),
  obterCotacaoPdfBibliotecaPorIdAsync: vi.fn(async () => currentMockPdfItem),
  atualizarCotacaoPdfBiblioteca: vi.fn((id, updater) => {
    currentMockPdfItem = updater(currentMockPdfItem);
    return currentMockPdfItem;
  }),
  buildDefaultCotacaoPdfConfig: () => ({
    titulo: 'Cotação',
    numeroCotacao: '001',
    rodapeEsquerdo: 'Matriz',
    rodapeDireito: 'MAT',
    observacoes: '',
    nomeArquivoPrefixo: 'cotacao',
    mostrarDataGeracao: true,
    mostrarDescricao: true,
    mostrarEstoqueAtual: true,
    mostrarEstoqueMinimo: true,
    mostrarItensVinculados: true,
    mostrarObservacoes: true,
  }),
}));

vi.mock('../../utils/matrizConfiguracoesApi', () => ({
  buscarMinhaMatrizConfiguracao: vi.fn(async () => ({
    nome: 'Matriz Central',
    cidade: 'Patos - PB',
    cnpj: '00.000.000/0001-00',
    logoUrl: '',
  })),
  obterLogoMatrizSalvaLocal: () => '',
}));

vi.mock('../../utils/estoqueConfiguracoesApi', () => ({
  listarConfiguracoesEstoque: vi.fn(async () => ({ configuracao: {} })),
}));

vi.mock('../../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(async () => ({ data: { produtos: [] } })),
}));

describe('CotacaoConfiguracoes (Ajustes da cotação e modificação de itens)', () => {
  beforeEach(() => {
    currentMockPdfItem = createMockPdfItem();
    vi.clearAllMocks();
  });

  it('renderiza a tela de ajustes da cotação com sucesso e botões de ação', async () => {
    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Prévia do PDF')).toBeInTheDocument();
    expect(screen.getByText('Cotação Geral')).toBeInTheDocument();
    expect(screen.getByText(/Cotação nº 042/i)).toBeInTheDocument();
    expect(screen.getByText(/5 CX - Luva de Procedimento Cirúrgico/i)).toBeInTheDocument();
    expect(screen.getByText(/15 UN - Seringa Descartável 10ml/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar PDF/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Modificar itens$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Modificar itens da cotação/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Adicionar mais itens à cotação/i })).toBeInTheDocument();
  });

  it('abre o modal de modificar itens, altera a quantidade e salva as alterações', async () => {
    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Prévia do PDF')).toBeInTheDocument();

    // Clica no botão para abrir o modal de modificar itens
    const botaoModificar = screen.getByRole('button', { name: /Modificar itens$/i });
    fireEvent.click(botaoModificar);

    // Modal aberto dentro de dialog
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: /Modificar itens da cotação/i })).toBeInTheDocument();
    expect(within(dialog).getByText(/2 item\(ns\) na cotação/i)).toBeInTheDocument();

    // Incrementa a quantidade de "Luva de Procedimento Cirúrgico" de 5 para 6
    const botaoAumentarLuva = within(dialog).getByRole('button', { name: /Aumentar quantidade de Luva de Procedimento Cirúrgico/i });
    fireEvent.click(botaoAumentarLuva);

    // Clica em "Salvar alterações"
    const botaoSalvar = within(dialog).getByRole('button', { name: /Salvar alterações/i });
    fireEvent.click(botaoSalvar);

    await waitFor(() => {
      expect(atualizarCotacaoPdfBiblioteca).toHaveBeenCalledWith('pdf-teste-1', expect.any(Function));
    });

    // Feedback de sucesso exibido
    await waitFor(() => {
      expect(screen.getByText(/Itens da cotação atualizados com sucesso/i)).toBeInTheDocument();
    });

    // A prévia agora exibe a nova quantidade 6 CX
    expect(screen.getByText(/6 CX - Luva de Procedimento Cirúrgico/i)).toBeInTheDocument();
  });

  it('permite excluir um item da cotação e salvar a lista atualizada', async () => {
    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Prévia do PDF')).toBeInTheDocument();

    const botaoModificar = screen.getByRole('button', { name: /Modificar itens da cotação/i });
    fireEvent.click(botaoModificar);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // Exclui o item "Seringa Descartável 10ml"
    const botaoExcluirSeringa = within(dialog).getByRole('button', { name: /Excluir Seringa Descartável 10ml da cotação/i });
    fireEvent.click(botaoExcluirSeringa);

    // Agora deve restar apenas 1 item
    expect(within(dialog).getByText(/1 item\(ns\) na cotação/i)).toBeInTheDocument();
    expect(within(dialog).queryByText('Seringa Descartável 10ml')).not.toBeInTheDocument();

    // Salva alterações
    const botaoSalvar = within(dialog).getByRole('button', { name: /Salvar alterações/i });
    fireEvent.click(botaoSalvar);

    await waitFor(() => {
      expect(atualizarCotacaoPdfBiblioteca).toHaveBeenCalledWith('pdf-teste-1', expect.any(Function));
    });

    // A prévia não deve mais conter a seringa
    await waitFor(() => {
      expect(screen.queryByText(/Seringa Descartável 10ml/i)).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Luva de Procedimento Cirúrgico/i)).toBeInTheDocument();
  });

  it('permite alternar a unidade de medida entre UN e CX na solicitação de cada item', async () => {
    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Prévia do PDF')).toBeInTheDocument();

    // Abre o modal de modificar itens
    const botaoModificar = screen.getByRole('button', { name: /Modificar itens da cotação/i });
    fireEvent.click(botaoModificar);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // Verifica que o select de unidade da Seringa (inicialmente UN) está presente
    const selectUnidadeSeringa = within(dialog).getByRole('combobox', {
      name: /Unidade de medida de Seringa Descartável 10ml/i,
    });
    expect(selectUnidadeSeringa).toHaveValue('UN');

    // Altera a unidade da Seringa para CX
    fireEvent.change(selectUnidadeSeringa, { target: { value: 'CX' } });
    expect(selectUnidadeSeringa).toHaveValue('CX');

    // Verifica o select da Luva (inicialmente CX) e altera para UN
    const selectUnidadeLuva = within(dialog).getByRole('combobox', {
      name: /Unidade de medida de Luva de Procedimento Cirúrgico/i,
    });
    expect(selectUnidadeLuva).toHaveValue('CX');
    fireEvent.change(selectUnidadeLuva, { target: { value: 'UN' } });
    expect(selectUnidadeLuva).toHaveValue('UN');

    // Salva as alterações
    const botaoSalvar = within(dialog).getByRole('button', { name: /Salvar alterações/i });
    fireEvent.click(botaoSalvar);

    await waitFor(() => {
      expect(atualizarCotacaoPdfBiblioteca).toHaveBeenCalledWith('pdf-teste-1', expect.any(Function));
    });

    // A prévia deve refletir as novas unidades de medida escolhidas
    await waitFor(() => {
      expect(screen.getByText(/15 CX - Seringa Descartável 10ml/i)).toBeInTheDocument();
      expect(screen.getByText(/5 UN - Luva de Procedimento Cirúrgico/i)).toBeInTheDocument();
    });
  });

  it('navega para /cotacao/pdfs ao clicar no botão Voltar', async () => {
    navigateMock.mockClear();

    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Prévia do PDF')).toBeInTheDocument();

    const botaoVoltar = screen.getByRole('button', { name: /^Voltar$/i });
    expect(botaoVoltar).toBeInTheDocument();

    fireEvent.click(botaoVoltar);

    expect(navigateMock).toHaveBeenCalledWith('/cotacao/pdfs');
  });
});


