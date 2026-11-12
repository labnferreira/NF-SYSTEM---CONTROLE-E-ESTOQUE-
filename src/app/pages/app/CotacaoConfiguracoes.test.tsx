import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoConfiguracoes from './CotacaoConfiguracoes';
import type { CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import { atualizarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';
import * as estoqueGruposModule from '../../utils/estoqueGrupos';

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

  it('permite modificar quantidades e adicionar novos itens do estoque no mesmo módulo unificado sem fechar o modal', async () => {
    vi.spyOn(estoqueGruposModule, 'calcularResumoGrupos').mockReturnValue([
      {
        id: 'grp-1',
        nome: 'Luva de Procedimento Cirúrgico',
        estoqueMinimo: 10,
        totalAtual: 2,
        unidade: 'CX',
        quantidadeSolicitada: 5,
      },
      {
        id: 'grp-2',
        nome: 'Seringa Descartável 10ml',
        estoqueMinimo: 20,
        totalAtual: 5,
        unidade: 'UN',
        quantidadeSolicitada: 15,
      },
      {
        id: 'grp-3',
        nome: 'Agulha Descartável 25x7',
        estoqueMinimo: 30,
        totalAtual: 5,
        unidade: 'CX',
        quantidadeSolicitada: 25,
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Prévia do PDF')).toBeInTheDocument();

    // Clica no botão unificado para abrir o módulo
    const botaoUnificado = screen.getByRole('button', { name: /Modificar e adicionar itens à cotação/i });
    expect(botaoUnificado).toBeInTheDocument();
    fireEvent.click(botaoUnificado);

    // Modal unificado aberto
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // 1. Modifica a quantidade da Luva de 5 para 7 dentro da aba de itens
    const botaoAumentarLuva = within(dialog).getByRole('button', {
      name: /Aumentar quantidade de Luva de Procedimento Cirúrgico/i,
    });
    fireEvent.click(botaoAumentarLuva);
    fireEvent.click(botaoAumentarLuva);

    // 2. Sem fechar o modal, clica na aba "+ Adicionar do estoque"
    const abaAdicionar = within(dialog).getByRole('button', { name: /\+ Adicionar do estoque/i });
    fireEvent.click(abaAdicionar);

    // Encontra o item disponível "Agulha Descartável 25x7"
    expect(await within(dialog).findByText('Agulha Descartável 25x7')).toBeInTheDocument();

    // Clica em "+ Adicionar" da Agulha
    const botaoAdicionarAgulha = within(dialog).getByRole('button', { name: /\+ Adicionar$/i });
    fireEvent.click(botaoAdicionarAgulha);

    // O sistema adiciona e volta automaticamente para a lista de itens na cotação
    expect(await within(dialog).findByText(/3 item\(ns\) na cotação/i)).toBeInTheDocument();
    expect(within(dialog).getByText('Agulha Descartável 25x7')).toBeInTheDocument();

    // 3. Ajusta a quantidade da nova agulha adicionada para 30 sem sair do modal
    const inputQtdAgulha = within(dialog).getByRole('spinbutton', {
      name: /Quantidade de Agulha Descartável 25x7/i,
    });
    fireEvent.change(inputQtdAgulha, { target: { value: '30' } });

    // 4. Salva tudo em uma única ação
    const botaoSalvar = within(dialog).getByRole('button', { name: /Salvar alterações/i });
    fireEvent.click(botaoSalvar);

    await waitFor(() => {
      expect(atualizarCotacaoPdfBiblioteca).toHaveBeenCalledWith('pdf-teste-1', expect.any(Function));
    });

    // 5. Na prévia do PDF, ambos os itens (o modificado e o adicionado) estão presentes
    await waitFor(() => {
      expect(screen.getByText(/7 CX - Luva de Procedimento Cirúrgico/i)).toBeInTheDocument();
      expect(screen.getByText(/30 CX - Agulha Descartável 25x7/i)).toBeInTheDocument();
    });
  });

  it('permite identificar itens que estão na cotação através do filtro de pesquisa da prévia do PDF', async () => {
    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    // Aguarda carregar a prévia com os itens iniciais
    expect(await screen.findByText(/5 CX - Luva de Procedimento Cirúrgico/i)).toBeInTheDocument();
    expect(screen.getByText(/15 UN - Seringa Descartável 10ml/i)).toBeInTheDocument();

    const campoPesquisaPrevia = screen.getByPlaceholderText(/Pesquisar itens nesta cotação/i);
    expect(campoPesquisaPrevia).toBeInTheDocument();

    // 1. Pesquisa por item que ESTÁ na cotação: "Luva"
    fireEvent.change(campoPesquisaPrevia, { target: { value: 'Luva' } });

    // Deve exibir o contador de 1 item encontrado
    expect(screen.getByText(/1 item\(ns\) encontrado\(s\) na cotação/i)).toBeInTheDocument();
    // Deve exibir o badge "Na cotação"
    expect(screen.getByText('Na cotação')).toBeInTheDocument();

    // 2. Pesquisa por item que NÃO ESTÁ na cotação: "Cateter"
    fireEvent.change(campoPesquisaPrevia, { target: { value: 'Cateter' } });

    // Deve indicar que não está na cotação e oferecer botão de adicionar
    expect(screen.getByText(/Não está na cotação/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\+ Adicionar$/i })).toBeInTheDocument();
  });

  it('permite filtrar os itens na cotação dentro do modal de modificação de itens', async () => {
    render(
      <MemoryRouter initialEntries={['/cotacao/pdfs/pdf-teste-1']}>
        <Routes>
          <Route path="/cotacao/pdfs/:pdfId" element={<CotacaoConfiguracoes />} />
        </Routes>
      </MemoryRouter>,
    );

    const botaoModificar = await screen.findByRole('button', {
      name: /Modificar e adicionar itens à cotação/i,
    });
    fireEvent.click(botaoModificar);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // Deve conter ambos os itens inicialmente
    expect(within(dialog).getByText('Luva de Procedimento Cirúrgico')).toBeInTheDocument();
    expect(within(dialog).getByText('Seringa Descartável 10ml')).toBeInTheDocument();

    // Campo de filtro dentro do modal
    const campoFiltroModal = within(dialog).getByPlaceholderText(
      /Pesquisar nos itens que estão na cotação/i,
    );
    expect(campoFiltroModal).toBeInTheDocument();

    // Filtra por "Seringa"
    fireEvent.change(campoFiltroModal, { target: { value: 'Seringa' } });

    // Agora exibe apenas Seringa e oculta Luva
    expect(within(dialog).getByText('Seringa Descartável 10ml')).toBeInTheDocument();
    expect(within(dialog).queryByText('Luva de Procedimento Cirúrgico')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/1 de 2 item\(ns\)/i)).toBeInTheDocument();

    // Limpa o filtro
    const botaoLimpar = within(dialog).getByTitle('Limpar pesquisa');
    fireEvent.click(botaoLimpar);

    // Ambos os itens voltam a aparecer
    expect(within(dialog).getByText('Luva de Procedimento Cirúrgico')).toBeInTheDocument();
    expect(within(dialog).getByText('Seringa Descartável 10ml')).toBeInTheDocument();
  });
});


