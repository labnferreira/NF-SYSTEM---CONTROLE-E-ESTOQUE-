import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinanceiroEntrada from './FinanceiroEntrada';
import {
  financeiroIngestArquivo,
  financeiroCriarDespesa,
  financeiroCriarRegraImportacao,
  financeiroListarCatalogos,
  financeiroListarRegrasImportacao,
} from '../../utils/financeiroApi';
import { listarUnidades } from '../../utils/unidadesApi';

vi.mock('../../utils/financeiroApi', () => ({
  financeiroListarCatalogos: vi.fn(),
  financeiroListarRegrasImportacao: vi.fn(),
  financeiroCriarDespesa: vi.fn(),
  financeiroCriarRegraImportacao: vi.fn(),
  financeiroIngestArquivo: vi.fn(),
  financeiroIngestTexto: vi.fn(),
}));

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: vi.fn(),
}));

vi.mock('../../services/contasPagarSupabaseService', () => ({
  sincronizarTodasContasPagasComDespesas: vi.fn().mockResolvedValue({ sincronizadas: 0 }),
}));

describe('FinanceiroEntrada', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(financeiroListarCatalogos).mockResolvedValue({
      custo: ['Operacional', 'Material'],
      fonte_financeira: ['Matriz', 'Caixa'],
      unidade: ['Matriz'],
      tipo: ['Despesa Fixa', 'Despesa Variável'],
      forma_pagamento: ['PIX', 'Boleto'],
    });
    vi.mocked(financeiroListarRegrasImportacao).mockResolvedValue([
      {
        id: '1',
        palavra_chave: 'comprovante_01',
        custo: 'Operacional',
        fonte_financeira: 'Matriz',
        unidade: 'Matriz',
        tipo: 'Despesa Fixa',
        forma_pagamento: 'PIX',
      } as any,
    ]);
    vi.mocked(listarUnidades).mockResolvedValue([]);
    vi.mocked(financeiroCriarDespesa).mockResolvedValue({} as any);
    vi.mocked(financeiroCriarRegraImportacao).mockResolvedValue({
      id: 'regra-default',
      palavra_chave: 'default',
    } as any);
  });

  it('exibe botão de voltar com seta para /app/financeiro e não exibe o botão Início nas abas', async () => {
    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    // Botão voltar com seta
    const voltarBtn = screen.getByTitle('Voltar ao Painel Financeiro');
    expect(voltarBtn).toBeInTheDocument();
    expect(voltarBtn).toHaveAttribute('href', '/app/financeiro');

    // Não deve conter a aba "Início" nem o botão "Ver listagem"
    expect(screen.queryByRole('link', { name: 'Início' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver listagem' })).not.toBeInTheDocument();

    // Título principal deve ser Despesas
    expect(screen.getByRole('heading', { level: 1, name: 'Despesas' })).toBeInTheDocument();

    // Não deve conter o card de integração com Contas a Pagar
    expect(screen.queryByText(/Integração com Contas a Pagar/i)).not.toBeInTheDocument();

    // Não deve conter a função de "ou colar texto" nem o botão "Analisar texto"
    expect(screen.queryByText(/ou colar texto/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Analisar texto/i })).not.toBeInTheDocument();

    // Deve conter as abas Nova despesa, Dados Detalhados, Configurações
    expect(screen.getByRole('link', { name: 'Nova despesa' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dados Detalhados' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Configurações' })).toBeInTheDocument();
  });

  it('permite seleção múltipla de arquivos e processa sequencialmente em fila', async () => {
    const file1 = new File(['conteudo 1'], 'comprovante_01.pdf', { type: 'application/pdf' });
    const file2 = new File(['conteudo 2'], 'comprovante_02.pdf', { type: 'application/pdf' });

    vi.mocked(financeiroIngestArquivo)
      .mockResolvedValueOnce({
        descricao: 'Comprovante Luz',
        valor: 150.5,
      })
      .mockResolvedValueOnce({
        descricao: 'Comprovante Internet',
        valor: 200,
      });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    // Aguarda carregar dados iniciais da tela
    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
      expect(financeiroListarRegrasImportacao).toHaveBeenCalled();
    });

    // O input de arquivo deve possuir o atributo multiple
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('multiple');

    // Simula a seleção de 2 arquivos de uma vez
    fireEvent.change(input, {
      target: { files: [file1, file2] },
    });

    // Deve exibir o cabeçalho da fila sequencial
    expect(await screen.findByText(/Fila de Leitura Sequencial/i)).toBeInTheDocument();

    // Verifica se os arquivos foram listados na fila
    expect(screen.getAllByText('comprovante_01.pdf').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('comprovante_02.pdf')).toBeInTheDocument();

    // Deve chamar o primeiro arquivo e carregar os dados sugeridos na tela
    await waitFor(() => {
      expect(financeiroIngestArquivo).toHaveBeenCalledWith(file1);
    });

    // Deve chamar o segundo arquivo na sequência
    await waitFor(() => {
      expect(financeiroIngestArquivo).toHaveBeenCalledWith(file2);
    });

    // O formulário deve estar com os dados do primeiro arquivo ativo (descrição é sempre o nome do arquivo)
    const descInput = screen.getByLabelText(/Descrição/i) as HTMLInputElement;
    expect(descInput.value).toBe('comprovante_01');

    // Botão de salvar deve indicar o próximo arquivo da fila
    const salvarBtn = await screen.findByRole('button', {
      name: /(Salvar despesa|Criar regra) e ir para o próximo \(1\/2\)/i,
    });
    expect(salvarBtn).toBeInTheDocument();

    // Ao clicar em salvar o 1º arquivo
    fireEvent.click(salvarBtn);

    await waitFor(() => {
      expect(financeiroCriarDespesa).toHaveBeenCalledTimes(1);
      expect(financeiroCriarDespesa).toHaveBeenCalledWith(
        expect.objectContaining({
          descricao: 'comprovante_01',
        }),
      );
    });

    // Após salvar o 1º, a tela deve avançar automaticamente para o 2º arquivo da fila
    await waitFor(() => {
      expect(screen.getAllByText(/comprovante_02\.pdf/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('button', { name: /(Salvar despesa|Criar regra)/i })).toBeInTheDocument();
    });

    // Como tem mais de uma despesa, a conferência NÃO é feita no 1º arquivo (sem modal intermediário)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // A descrição do 2º arquivo deve ter sido carregada
    const descInput2 = screen.getByLabelText(/Descrição/i) as HTMLInputElement;
    expect(descInput2.value).toBe('comprovante_02');

    // Botão de salvar o 2º arquivo (último da fila)
    const salvarBtn2 = screen.getByRole('button', {
      name: /(Salvar despesa|Criar regra e salvar despesa)/i,
    });
    fireEvent.click(salvarBtn2);

    await waitFor(() => {
      expect(financeiroCriarDespesa).toHaveBeenCalledTimes(2);
      expect(financeiroCriarDespesa).toHaveBeenLastCalledWith(
        expect.objectContaining({
          descricao: 'comprovante_02',
        }),
      );
    });

    // Na última despesa, a conferência é exibida no modal
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Conferência de Despesas Lançadas')).toBeInTheDocument();
    expect(screen.getByText(/Lote de 2 despesas finalizado/i)).toBeInTheDocument();
    expect(screen.getByText('comprovante_01')).toBeInTheDocument();
    expect(screen.getByText('comprovante_02')).toBeInTheDocument();

    // E quando der a conferência, a fila é limpa!
    expect(screen.queryByText(/Fila de Leitura Sequencial/i)).not.toBeInTheDocument();

    // Fecha o modal pelo botão "OK, Entendido"
    const okBtn = screen.getByRole('button', { name: /OK, Entendido/i });
    fireEvent.click(okBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('exibe modal de confirmação de sucesso com detalhes ao salvar despesa avulsa', async () => {
    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    // Preenche descrição e valor
    const descInput = screen.getByLabelText(/^Descrição$/i);
    fireEvent.change(descInput, { target: { value: 'Compra de Suprimentos TI' } });

    const valorInput = screen.getByLabelText(/^Valor$/i);
    fireEvent.change(valorInput, { target: { value: '450,00' } });

    const salvarBtn = screen.getByRole('button', { name: /^Salvar despesa$/i });
    fireEvent.click(salvarBtn);

    // O modal deve ser exibido
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Despesa Lançada com Sucesso!')).toBeInTheDocument();
    expect(screen.getByText('Compra de Suprimentos TI')).toBeInTheDocument();
    expect(screen.getByText('R$ 450,00')).toBeInTheDocument();

    // Link para Dados Detalhados
    const linkDetalhes = screen.getByRole('link', { name: /Ver Dados Detalhados/i });
    expect(linkDetalhes).toHaveAttribute('href', '/app/financeiro/listagem');

    // Botão de fechar modal
    const okBtn = screen.getByRole('button', { name: /OK, Entendido/i });
    fireEvent.click(okBtn);

    // Modal deve ter sido fechado
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('permite adicionar mais arquivos à fila sem perder os arquivos anteriores', async () => {
    const file1 = new File(['conteudo 1'], 'comprovante_01.pdf', { type: 'application/pdf' });
    const file2 = new File(['conteudo 2'], 'comprovante_02.pdf', { type: 'application/pdf' });
    const file3 = new File(['conteudo 3'], 'comprovante_03.pdf', { type: 'application/pdf' });

    vi.mocked(financeiroIngestArquivo).mockResolvedValue({
      descricao: 'comprovante',
      valor: 100,
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    const inputInicial = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(inputInicial, {
      target: { files: [file1, file2] },
    });

    expect(await screen.findByText(/Fila de Leitura Sequencial/i)).toBeInTheDocument();
    expect(screen.getAllByText('comprovante_01.pdf').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('comprovante_02.pdf')).toBeInTheDocument();

    // Localiza o botão "Adicionar mais comprovantes ou notas"
    const inputAdicionarMais = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement;
    fireEvent.change(inputAdicionarMais, {
      target: { files: [file3] },
    });

    // A fila DEVE conter todos os 3 arquivos, sem perder os 2 anteriores!
    await waitFor(() => {
      expect(screen.getByText(/0 de 3 despesas salvas/i)).toBeInTheDocument();
      expect(screen.getAllByText('comprovante_01.pdf').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('comprovante_02.pdf')).toBeInTheDocument();
      expect(screen.getByText('comprovante_03.pdf')).toBeInTheDocument();
    });
  });

  it('mantém arquivos já salvos na fila ao adicionar novos arquivos', async () => {
    const file1 = new File(['conteudo 1'], 'despesa_01.pdf', { type: 'application/pdf' });
    const file2 = new File(['conteudo 2'], 'despesa_02.pdf', { type: 'application/pdf' });
    const file3 = new File(['conteudo 3'], 'despesa_03.pdf', { type: 'application/pdf' });

    vi.mocked(financeiroIngestArquivo).mockResolvedValue({
      descricao: 'despesa',
      valor: 80,
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    // Seleciona 2 arquivos iniciais
    const inputInicial = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(inputInicial, {
      target: { files: [file1, file2] },
    });

    expect(await screen.findByText(/Fila de Leitura Sequencial/i)).toBeInTheDocument();

    // Salva o primeiro arquivo
    const salvarBtn = await screen.findByRole('button', {
      name: /(Salvar despesa|Criar regra) e ir para o próximo \(1\/2\)/i,
    });
    fireEvent.click(salvarBtn);

    await waitFor(() => {
      expect(financeiroCriarDespesa).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/1 de 2 despesas salvas/i)).toBeInTheDocument();
    });

    // Adiciona o terceiro arquivo
    const inputAdicionarMais = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(inputAdicionarMais, {
      target: { files: [file3] },
    });

    // O total deve somar para 3 (com 1 já salvo mantido intacto!)
    await waitFor(() => {
      expect(container.querySelector('h3')?.textContent).toContain('1 de 3 despesas salvas');
      expect(screen.getAllByText('despesa_01.pdf').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('despesa_02.pdf').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('despesa_03.pdf').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('permite digitar diretamente nos campos de seleção (Unidade, Tipo, Custo, Fonte, Forma)', async () => {
    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    const unidadeInput = screen.getByLabelText(/Unidade/i);
    fireEvent.change(unidadeInput, { target: { value: 'Unidade Centro' } });
    expect(unidadeInput).toHaveValue('Unidade Centro');

    const tipoInput = screen.getByLabelText(/Tipo/i);
    fireEvent.change(tipoInput, { target: { value: 'Despesa Extraordinária' } });
    expect(tipoInput).toHaveValue('Despesa Extraordinária');

    const custoInput = screen.getByLabelText(/Custo/i);
    fireEvent.change(custoInput, { target: { value: 'TI e Sistemas' } });
    expect(custoInput).toHaveValue('TI e Sistemas');

    const fonteInput = screen.getByLabelText(/Fonte financeira/i);
    fireEvent.change(fonteInput, { target: { value: 'Banco Inter Digital' } });
    expect(fonteInput).toHaveValue('Banco Inter Digital');

    const formaInput = screen.getByLabelText(/Forma de pagamento/i);
    fireEvent.change(formaInput, { target: { value: 'Transferência TED' } });
    expect(formaInput).toHaveValue('Transferência TED');
  });

  it('sugere palavra-chave limpa sem data e sem valor ao detectar novo comprovante e permite edição no banner', async () => {
    const file = new File(['fake content'], '01.05 - 1.000,00 - Aluguel Jatobá.jpeg', { type: 'image/jpeg' });

    vi.mocked(financeiroIngestArquivo).mockResolvedValue({
      descricao: '01.05 - 1.000,00 - Aluguel Jatobá',
      valor: 1000,
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('Nova regra de importação detectada')).toBeInTheDocument();

    const keywordInput = screen.getByPlaceholderText('Ex: Aluguel Jatobá') as HTMLInputElement;
    expect(keywordInput).toBeInTheDocument();
    expect(keywordInput.value).toBe('Aluguel Jatobá');

    fireEvent.change(keywordInput, { target: { value: 'Jatobá Imóveis' } });
    expect(keywordInput.value).toBe('Jatobá Imóveis');
  });

  it('permite navegar pelos itens da fila com os botões Anterior e Próximo e exibe botões de rolagem do carrinho', async () => {
    const file1 = new File(['fake 1'], 'comprovante1.pdf', { type: 'application/pdf' });
    const file2 = new File(['fake 2'], 'comprovante2.pdf', { type: 'application/pdf' });

    vi.mocked(financeiroIngestArquivo).mockResolvedValue({
      descricao: 'Despesa Teste',
      valor: 150,
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file1, file2] } });

    expect(await screen.findByText(/Fila de Leitura Sequencial/i)).toBeInTheDocument();

    // Verifica botões de navegação no card do item ativo
    const btnAnterior = screen.getByTitle('Voltar ao arquivo anterior');
    const btnProximo = screen.getByTitle('Avançar para o próximo arquivo');

    expect(btnAnterior).toBeDisabled(); // Primeiro item ativo
    expect(btnProximo).not.toBeDisabled();

    // Avança para o próximo item com o botão Próximo
    fireEvent.click(btnProximo);

    expect(btnAnterior).not.toBeDisabled();
    expect(btnProximo).toBeDisabled(); // Segundo (e último) item ativo

    // Volta com o botão Anterior
    fireEvent.click(btnAnterior);
    expect(btnAnterior).toBeDisabled();

    // Verifica que as pílulas da fila possuem o data-queue-id para acompanhamento
    const queuePills = container.querySelectorAll('[data-queue-id]');
    expect(queuePills.length).toBe(2);

    // Verifica que os botões de rolagem do carrinho estão presentes
    const scrollRightBtn = screen.getByTitle('Rolar carrinho para a direita');
    expect(scrollRightBtn).toBeInTheDocument();
    fireEvent.click(scrollRightBtn);
  });
});



