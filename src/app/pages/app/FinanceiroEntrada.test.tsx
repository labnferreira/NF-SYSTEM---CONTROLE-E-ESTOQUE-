import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import FinanceiroEntrada from './FinanceiroEntrada';
import {
  financeiroIngestArquivo,
  financeiroCriarDespesa,
  financeiroCriarRegraImportacao,
  financeiroListarCatalogos,
  financeiroListarDespesas,
  financeiroListarRegrasImportacao,
} from '../../utils/financeiroApi';
import { listarUnidades } from '../../utils/unidadesApi';
import {
  carregarContasPagarDoSupabase,
  gerarPayloadDespesaDeConta,
  salvarContaPagarNoSupabase,
} from '../../services/contasPagarSupabaseService';

vi.mock('../../utils/financeiroApi', () => ({
  financeiroListarCatalogos: vi.fn(),
  financeiroListarDespesas: vi.fn(),
  financeiroListarRegrasImportacao: vi.fn(),
  financeiroCriarDespesa: vi.fn(),
  financeiroCriarRegraImportacao: vi.fn(),
  financeiroIngestArquivo: vi.fn(),
  financeiroIngestTexto: vi.fn(),
}));

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: vi.fn(),
  isUnidadeAtiva: vi.fn((u) => {
    if (typeof u === 'string') return true;
    return u?.ativo !== false;
  }),
}));

vi.mock('../../services/contasPagarSupabaseService', () => ({
  sincronizarTodasContasPagasComDespesas: vi.fn().mockResolvedValue({ sincronizadas: 0 }),
  carregarContasPagarDoSupabase: vi.fn().mockResolvedValue([]),
  obterContasPagasPendentesConferencia: vi.fn().mockReturnValue([]),
  salvarContaPagarNoSupabase: vi.fn().mockResolvedValue({}),
  gerarPayloadDespesaDeConta: vi.fn().mockReturnValue({
    data_transacao: '2026-11-18',
    data_pagamento: '2026-11-18',
    vencimento: '2026-11-18',
    competencia: '2026-11-01',
    unidade: 'Matriz',
    tipo: 'Energia',
    custo: 'Utilidades / Energia',
    fonte_financeira: 'Conta Corrente',
    forma_pagamento: 'PIX',
    valor: 450,
    descricao: '[Contas a Pagar #c1] Energia - Matriz',
  }),
  obterDoCofrePermanenteBd: vi.fn().mockResolvedValue(null),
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

    // O formulário deve estar com os dados do primeiro arquivo ativo (priorizando a descrição extraída do documento)
    const descInput = screen.getByLabelText(/Descrição/i) as HTMLInputElement;
    expect(descInput.value).toBe('Comprovante Luz');

    // Botão de salvar deve indicar o próximo arquivo da fila
    const salvarBtn = await screen.findByRole('button', {
      name: /(Salvar despesa|Criar regra) e ir para o próximo \(1\/2\)/i,
    });
    expect(salvarBtn).toBeInTheDocument();

    // Ao clicar em salvar o 1º arquivo
    fireEvent.click(salvarBtn);

    // O 1º arquivo NÃO deve ser gravado no backend imediatamente (espera confirmação no final)
    expect(financeiroCriarDespesa).not.toHaveBeenCalled();

    // Após avançar o 1º, a tela deve avançar automaticamente para o 2º arquivo da fila
    await waitFor(() => {
      expect(screen.getAllByText(/comprovante_02\.pdf/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole('button', { name: /(Salvar despesa|Criar regra)/i })).toBeInTheDocument();
    });

    // Como tem mais de uma despesa, a conferência NÃO é exibida no 1º arquivo (sem modal intermediário)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // A descrição do 2º arquivo deve ter sido carregada do documento
    const descInput2 = screen.getByLabelText(/Descrição/i) as HTMLInputElement;
    expect(descInput2.value).toBe('Comprovante Internet');

    // Botão de salvar o 2º arquivo (último da fila)
    const salvarBtn2 = screen.getByRole('button', {
      name: /(Salvar despesa|Criar regra e salvar despesa)/i,
    });
    fireEvent.click(salvarBtn2);

    // Ao clicar no último arquivo, abre a conferência prévia, MAS ainda NÃO grava no backend!
    expect(financeiroCriarDespesa).not.toHaveBeenCalled();

    // Na última despesa, a conferência prévia é exibida no modal
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Conferência de Despesas Lançadas')).toBeInTheDocument();
    expect(screen.getByText(/Lote de 2 despesas pronto para salvar/i)).toBeInTheDocument();
    expect(screen.getByText('Comprovante Luz')).toBeInTheDocument();
    expect(screen.getByText('Comprovante Internet')).toBeInTheDocument();

    // Deve conter os botões de confirmação e voltar
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar e Salvar no Sistema/i });
    expect(btnConfirmar).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Voltar e Corrigir/i })).toBeInTheDocument();

    // Apenas ao clicar em 'Confirmar e Salvar no Sistema', grava tudo no backend!
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(financeiroCriarDespesa).toHaveBeenCalledTimes(2);
      expect(financeiroCriarDespesa).toHaveBeenCalledWith(
        expect.objectContaining({
          descricao: 'Comprovante Luz',
        }),
      );
      expect(financeiroCriarDespesa).toHaveBeenLastCalledWith(
        expect.objectContaining({
          descricao: 'Comprovante Internet',
        }),
      );
    });

    // Modal avança para a etapa de sucesso
    expect(await screen.findByText(/Lote de 2 despesas salvo com sucesso/i)).toBeInTheDocument();

    // E quando der a conferência, a fila é limpa!
    expect(screen.queryByText(/Fila de Leitura Sequencial/i)).not.toBeInTheDocument();

    // Fecha o modal pelo botão "OK, Entendido"
    const okBtn = screen.getByRole('button', { name: /OK, Entendido/i });
    fireEvent.click(okBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('exibe modal de conferência prévia e só salva despesa avulsa após confirmação explícita', async () => {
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

    // O modal de conferência prévia deve ser exibido, mas o backend AINDA NÃO deve ter sido chamado
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Conferência da Despesa')).toBeInTheDocument();
    expect(screen.getByText('Compra de Suprimentos TI')).toBeInTheDocument();
    expect(screen.getByText('R$ 450,00')).toBeInTheDocument();
    expect(financeiroCriarDespesa).not.toHaveBeenCalled();

    // Botões de ação do modal
    const btnVoltar = screen.getByRole('button', { name: /Voltar e Corrigir/i });
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar e Salvar no Sistema/i });
    expect(btnVoltar).toBeInTheDocument();
    expect(btnConfirmar).toBeInTheDocument();

    // Clica em confirmar e salvar no sistema
    fireEvent.click(btnConfirmar);

    // Agora sim a API deve ter sido chamada com os dados
    await waitFor(() => {
      expect(financeiroCriarDespesa).toHaveBeenCalledTimes(1);
      expect(financeiroCriarDespesa).toHaveBeenCalledWith(
        expect.objectContaining({
          descricao: 'Compra de Suprimentos TI',
          valor: 450,
        }),
      );
    });

    // O modal transiciona para etapa de sucesso
    expect(await screen.findByText('Despesa Lançada com Sucesso!')).toBeInTheDocument();

    // Link para Dados Detalhados
    const linkDetalhes = screen.getByRole('link', { name: /Ver Dados Detalhados/i });
    expect(linkDetalhes).toHaveAttribute('href', '/app/financeiro/listagem');

    // Botão de fechar modal
    const okBtn = screen.getByRole('button', { name: /OK, Entendido/i });
    fireEvent.click(okBtn);

    // Modal deve ter sido fechado
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('permite cancelar pelo botão Voltar e Corrigir sem salvar nada no sistema', async () => {
    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    const descInput = screen.getByLabelText(/^Descrição$/i);
    fireEvent.change(descInput, { target: { value: 'Despesa para Cancelar' } });

    const valorInput = screen.getByLabelText(/^Valor$/i);
    fireEvent.change(valorInput, { target: { value: '120,00' } });

    const salvarBtn = screen.getByRole('button', { name: /^Salvar despesa$/i });
    fireEvent.click(salvarBtn);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(financeiroCriarDespesa).not.toHaveBeenCalled();

    // Clica em Voltar e Corrigir
    const btnVoltar = screen.getByRole('button', { name: /Voltar e Corrigir/i });
    fireEvent.click(btnVoltar);

    // Modal fechou
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Nada foi enviado ao backend
    expect(financeiroCriarDespesa).not.toHaveBeenCalled();
    // O formulário continua com os valores intactos para o usuário poder alterar
    expect(descInput).toHaveValue('Despesa para Cancelar');
    expect(valorInput).toHaveValue('120,00');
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

    // Salva o primeiro arquivo na esteira para ir ao próximo
    const salvarBtn = await screen.findByRole('button', {
      name: /(Salvar despesa|Criar regra) e ir para o próximo \(1\/2\)/i,
    });
    fireEvent.click(salvarBtn);

    await waitFor(() => {
      expect(screen.getByText(/1 de 2 despesas salvas/i)).toBeInTheDocument();
    });
    // Não gravou no backend ainda (aguarda fim da esteira e confirmação)
    expect(financeiroCriarDespesa).not.toHaveBeenCalled();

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

  it('utiliza a descrição do documento "Internet BrisaNet Matriz" e não o nome do arquivo "sicredi_1790188185" nem palavra-chave "sicredi"', async () => {
    const file = new File(['fake content'], 'sicredi_1790188185.pdf', { type: 'application/pdf' });

    vi.mocked(financeiroIngestArquivo).mockResolvedValue({
      descricao: 'Internet BrisaNet Matriz',
      valor: 99.9,
      data_transacao: '2026-09-23',
      vencimento: '2026-09-25',
      forma_pagamento: 'Boleto',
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

    // A descrição no formulário DEVE ser Internet BrisaNet Matriz
    const descInput = (await screen.findByLabelText(/^Descrição$/i)) as HTMLInputElement;
    expect(descInput.value).toBe('Internet BrisaNet Matriz');

    // A palavra-chave da regra sugerida DEVE ser baseada na descrição (e JAMAIS 'sicredi')
    const keywordInput = screen.getByPlaceholderText('Ex: Aluguel Jatobá') as HTMLInputElement;
    expect(keywordInput.value).toBe('Internet BrisaNet Matriz');
    expect(keywordInput.value).not.toBe('sicredi');
  });

  it('acompanha a fila através de pílulas identificadas e botão de pular arquivo sem botões manuais redundantes', async () => {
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

    // Garante que NÃO existem botões manuais 'Voltar ao arquivo anterior' ou 'Avançar para o próximo arquivo'
    expect(screen.queryByTitle('Voltar ao arquivo anterior')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Avançar para o próximo arquivo')).not.toBeInTheDocument();

    // Botão de pular arquivo deve existir normalmente
    const btnPular = screen.getByTitle('Pular este arquivo e ir para o próximo');
    expect(btnPular).toBeInTheDocument();

    // Verifica que as pílulas da fila possuem o data-queue-id para acompanhamento automático do carrinho
    const queuePills = container.querySelectorAll('[data-queue-id]');
    expect(queuePills.length).toBe(2);

    // Clicar na segunda pílula ativa o segundo arquivo na fila
    fireEvent.click(queuePills[1]);
    expect(screen.getAllByText(/comprovante2\.pdf/i).length).toBeGreaterThan(0);
  });

  it('exibe na seleção de unidades as novas unidades cadastradas em configuração e oculta inativas', async () => {
    vi.mocked(listarUnidades).mockResolvedValueOnce([
      { id: '1', slug: 'brejinho', nome: 'Brejinho', cidade: 'Brejinho', ativo: true },
      { id: '2', slug: 'unidade-sousa', nome: 'Unidade Sousa', cidade: 'Sousa', ativo: true },
      { id: '3', slug: 'posto-central', nome: 'Posto Central', cidade: 'Patos', ativo: true },
      { id: '4', slug: 'unidade-inativa', nome: 'Unidade Inativa', cidade: 'Pombal', ativo: false },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(listarUnidades).toHaveBeenCalled();
    });

    const unidadeSelect = screen.getByLabelText(/^Unidade$/i);
    expect(unidadeSelect).toBeInTheDocument();

    // Dispara focus no seletor digitável para abrir as opções
    fireEvent.focus(unidadeSelect);

    // As novas unidades cadastradas devem estar disponíveis nas opções
    expect(await screen.findByText('Unidade Sousa')).toBeInTheDocument();
    expect(screen.getByText('Posto Central')).toBeInTheDocument();
    expect(screen.getByText('Brejinho')).toBeInTheDocument();

    // A unidade inativa não deve aparecer nas opções
    expect(screen.queryByText('Unidade Inativa')).not.toBeInTheDocument();
  });

  it('seleciona automaticamente a unidade ao digitar na descrição o nome de alguma unidade sem considerar acentos', async () => {
    vi.mocked(listarUnidades).mockResolvedValueOnce([
      { id: '1', slug: 'matriz', nome: 'Matriz', cidade: 'Patos', ativo: true },
      { id: '2', slug: 'jatoba', nome: 'Jatobá', cidade: 'Patos', ativo: true },
      { id: '3', slug: 'conceicao', nome: 'Conceição', cidade: 'Conceição', ativo: true },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(listarUnidades).toHaveBeenCalled();
    });

    const descInput = screen.getByLabelText(/^Descrição$/i);
    const unidadeInput = screen.getByLabelText(/^Unidade$/i);

    // Inicialmente sem unidade
    expect(unidadeInput).toHaveValue('');

    // Digita "Internet BrisaNet Matriz" -> Deve selecionar automaticamente "Matriz"
    fireEvent.change(descInput, { target: { value: 'Internet BrisaNet Matriz' } });
    expect(unidadeInput).toHaveValue('Matriz');

    // Digita "Aluguel Jatoba" (sem acento) -> Deve selecionar automaticamente "Jatobá"
    fireEvent.change(descInput, { target: { value: 'Aluguel Jatoba' } });
    expect(unidadeInput).toHaveValue('Jatobá');

    // Digita "Energia Conceicao" (sem acento) -> Deve selecionar automaticamente "Conceição"
    fireEvent.change(descInput, { target: { value: 'Energia Conceicao' } });
    expect(unidadeInput).toHaveValue('Conceição');
  });

  it('seleciona automaticamente a unidade e sugere regra com a unidade ao ingerir comprovante com unidade na descrição', async () => {
    const file = new File(['conteudo'], 'sicredi_1790188185.pdf', { type: 'application/pdf' });
    vi.mocked(financeiroIngestArquivo).mockResolvedValueOnce({
      descricao: 'Internet BrisaNet Matriz',
      valor: 99.9,
      forma_pagamento: 'Boleto',
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      const unidadeInput = screen.getByLabelText(/^Unidade$/i);
      expect(unidadeInput).toHaveValue('Matriz');
    });

    // O banner de sugestão de regra e o campo de descrição devem conter "Internet BrisaNet Matriz"
    expect(screen.getByText(/Palavra-chave da regra:/i)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue('Internet BrisaNet Matriz').length).toBe(2);
    expect(screen.getByText(/Unidade:/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Matriz/i).length).toBeGreaterThanOrEqual(1);
  });

  it('permite ao usuário descartar a criação da regra pelo botão "Não criar regra" no banner', async () => {
    const file = new File(['conteudo'], 'Transporte_Amostras.pdf', { type: 'application/pdf' });
    vi.mocked(financeiroIngestArquivo).mockResolvedValueOnce({
      descricao: 'Transporte de amostras',
      valor: 200,
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Banner de nova regra detectada deve aparecer
    expect(await screen.findByText(/Nova regra de importação detectada/i)).toBeInTheDocument();

    // Botão "Dispensar regra" está presente no banner
    const btnDispensar = screen.getByRole('button', { name: /Dispensar regra/i });
    expect(btnDispensar).toBeInTheDocument();

    // Clica em "Dispensar regra"
    fireEvent.click(btnDispensar);

    // O banner amarelo deve sumir
    await waitFor(() => {
      expect(screen.queryByText(/Nova regra de importação detectada/i)).not.toBeInTheDocument();
    });

    // O botão principal não deve mais conter "Criar regra" e passa a ser "Salvar despesa"
    expect(screen.queryByRole('button', { name: /Criar regra/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salvar despesa/i })).toBeInTheDocument();
  });

  it('permite salvar despesa sem criar regra usando o botão "Salvar sem regra"', async () => {
    const file = new File(['conteudo'], 'Transporte_Amostras.pdf', { type: 'application/pdf' });
    vi.mocked(financeiroIngestArquivo).mockResolvedValueOnce({
      descricao: 'Transporte de amostras',
      valor: 200,
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText(/Nova regra de importação detectada/i)).toBeInTheDocument();

    // O botão "Salvar sem regra e ir para o próximo" (ou sem criar regra) deve estar disponível
    const btnSalvarSemRegra = screen.getByRole('button', { name: /Salvar sem regra/i });
    expect(btnSalvarSemRegra).toBeInTheDocument();

    fireEvent.click(btnSalvarSemRegra);

    // Abre o modal de conferência
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Conferência da Despesa/i)).toBeInTheDocument();

    // Clica em Confirmar e Salvar no Sistema
    const btnConfirmar = screen.getByRole('button', { name: /Confirmar e Salvar no Sistema/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      // A despesa foi criada, mas NENHUMA regra foi criada!
      expect(financeiroCriarDespesa).toHaveBeenCalled();
      expect(financeiroCriarRegraImportacao).not.toHaveBeenCalled();
    });
  });

  it('ao criar uma regra na primeira despesa do lote, propaga a regra para as demais despesas do lote sem pedir para recriar', async () => {
    const file1 = new File(['conteudo 1'], 'Internet_Brisanet_01.pdf', { type: 'application/pdf' });
    const file2 = new File(['conteudo 2'], 'Internet_Brisanet_02.pdf', { type: 'application/pdf' });

    vi.mocked(financeiroIngestArquivo)
      .mockResolvedValueOnce({
        descricao: 'Internet BrisaNet Matriz 01',
        valor: 150,
      })
      .mockResolvedValueOnce({
        descricao: 'Internet BrisaNet Matriz 02',
        valor: 150,
      });

    vi.mocked(financeiroCriarRegraImportacao).mockResolvedValueOnce({
      id: 'regra-brisanet',
      palavra_chave: 'Internet BrisaNet Matriz',
      custo: 'Operacional',
      fonte_financeira: 'Matriz',
      unidade: 'Matriz',
      tipo: 'Despesa Fixa',
      forma_pagamento: 'Boleto',
      ativo: true,
    } as any);

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file1, file2] } });

    // 1. Na primeira despesa, deve detectar a regra pendente
    expect(await screen.findByText(/Nova regra de importação detectada/i)).toBeInTheDocument();

    // O botão principal deve conter "Criar regra e ir para o próximo"
    const btnCriarRegraEAvancar = screen.getByRole('button', { name: /Criar regra e ir para o próximo/i });
    expect(btnCriarRegraEAvancar).toBeInTheDocument();

    // 2. Clica em criar regra e avançar
    fireEvent.click(btnCriarRegraEAvancar);

    // 3. Verifica que a regra foi criada
    await waitFor(() => {
      expect(financeiroCriarRegraImportacao).toHaveBeenCalled();
    });

    // 4. Aguarda a transição para a segunda despesa
    await waitFor(() => {
      expect(screen.getByDisplayValue(/Internet BrisaNet Matriz 02/i)).toBeInTheDocument();
    });

    // 5. NA SEGUNDA DESPESA DO LOTE:
    // A regra NÃO deve aparecer para ser criada uma segunda vez!
    expect(screen.queryByText(/Nova regra de importação detectada/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Criar regra e ir para o próximo/i })).not.toBeInTheDocument();

    // O botão principal agora deve ser diretamente de salvar despesa
    expect(screen.getByRole('button', { name: /Salvar despesa/i })).toBeInTheDocument();
  });

  it('exibe seção de contas pagas pendentes de conferência e permite selecionar uma conta para conferir e cadastrar', async () => {
    const contaPendenteMock = {
      id: 'conta-pend-1',
      matrizId: '8188',
      unidadeId: 'u1',
      unidadeNome: 'Matriz',
      tipoConta: 'Energia',
      mesCompetencia: '11',
      anoCompetencia: '2026',
      dataVencimento: '2026-11-20',
      dataPagamento: '2026-11-18',
      valor: 350,
      valorPago: 350,
      status: 'PAGO' as const,
      arquivoConta: { nome: 'fatura_energia.pdf', url: '#' },
      arquivoComprovante: { nome: 'comprovante_energia.pdf', url: '#' },
      createdAt: '2026-11-18',
      updatedAt: '2026-11-18',
    };

    vi.mocked(carregarContasPagarDoSupabase).mockResolvedValue([contaPendenteMock]);
    vi.mocked(gerarPayloadDespesaDeConta).mockReturnValue({
      data_transacao: '2026-11-18',
      data_pagamento: '2026-11-18',
      vencimento: '2026-11-20',
      competencia: '2026-11-01',
      unidade: 'Matriz',
      tipo: 'Energia',
      custo: 'Utilidades / Energia',
      fonte_financeira: 'Conta Corrente',
      forma_pagamento: 'PIX',
      valor: 350,
      descricao: '[Contas a Pagar #conta-pend-1] Energia - Matriz',
    });

    render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    // Deve exibir o card de pendência de conferência
    expect(await screen.findByText(/Contas Pagas Pendentes de Conferência \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('comprovante_energia.pdf')).toBeInTheDocument();

    // Clica no botão "Conferir e Cadastrar"
    const btnConferir = screen.getByRole('button', { name: /Conferir e Cadastrar/i });
    fireEvent.click(btnConferir);

    // Deve abrir a visualização em split com o banner de conferência ativa e o botão "Confirmar e Cadastrar Despesa"
    expect(await screen.findByText(/Conferência de Conta Paga:/i)).toBeInTheDocument();
    const btnConfirmarDespesa = screen.getByRole('button', { name: /Confirmar e Cadastrar Despesa/i });
    expect(btnConfirmarDespesa).toBeInTheDocument();

    // Clica em confirmar e cadastrar despesa
    fireEvent.click(btnConfirmarDespesa);

    // Deve abrir o modal de conferência
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Conferência de Conta Paga/i })).toBeInTheDocument();

    // No modal, clica em "Confirmar e Salvar no Sistema"
    vi.mocked(financeiroCriarDespesa).mockResolvedValue({ id: 999 } as any);
    const btnSalvarModal = screen.getByRole('button', { name: /Confirmar e Salvar no Sistema/i });
    fireEvent.click(btnSalvarModal);

    await waitFor(() => {
      expect(financeiroCriarDespesa).toHaveBeenCalledWith(
        expect.objectContaining({
          valor: 350,
          unidade: 'Matriz',
          tipo: 'Energia',
        }),
      );
    });
  });

  it('permite anexar uma planilha .xlsx, selecionar linhas e cadastrar linha a linha', async () => {
    vi.mocked(financeiroListarDespesas).mockResolvedValue([]);

    const aoa = [
      [
        'Data de transação',
        'Custo',
        'Fonte financeira',
        'Unidade',
        'Tipo',
        'Palavra Chave',
        'Parcela',
        'Valor',
        'Competência',
        'Vencimento',
        'Data de pagamento',
        'Forma de pagamento',
      ],
      [
        '11/09/2026',
        'Variável',
        'Sicredi',
        'Matriz',
        'Material de laboratório',
        'JK Artes Gráficas - Pastas de Exames 1 de 10',
        '1 de 10',
        674,
        '09/2026',
        '10/10/2026',
        '13/10/2026',
        'Inter PJ Card',
      ],
      [
        '11/09/2026',
        'Variável',
        'Sicredi',
        'Matriz',
        'Material de laboratório',
        'JK Artes Gráficas - Pastas de Exames 3 de 10',
        '3 de 10',
        674,
        '09/2026',
        '10/12/2026',
        '',
        'Inter PJ Card',
      ],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Planilha1');
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const spreadsheetFile = new File([buffer], 'fatura-inter.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const { container } = render(
      <MemoryRouter>
        <FinanceiroEntrada />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(financeiroListarCatalogos).toHaveBeenCalled();
    });

    const inputs = container.querySelectorAll('input[type="file"]');
    expect(inputs.length).toBeGreaterThanOrEqual(2);
    const planilhaInput = inputs[1] as HTMLInputElement;

    fireEvent.change(planilhaInput, { target: { files: [spreadsheetFile] } });

    expect(await screen.findByText(/Importar Despesas da Planilha/i)).toBeInTheDocument();
    expect(await screen.findByDisplayValue('JK Artes Gráficas - Pastas de Exames 1 de 10')).toBeInTheDocument();
    expect(screen.getByDisplayValue('JK Artes Gráficas - Pastas de Exames 3 de 10')).toBeInTheDocument();

    // Desmarca a 1ª linha (L.2) para cadastrar apenas a 2ª linha marcada (L.3)
    const checkboxLinha1 = screen.getByLabelText('Selecionar linha 2');
    fireEvent.click(checkboxLinha1);

    const btnCadastrar = await screen.findByRole('button', { name: /Cadastrar 1 despesa\(s\) marcada\(s\)/i });
    fireEvent.click(btnCadastrar);

    await waitFor(() => {
      expect(financeiroCriarDespesa).toHaveBeenCalledTimes(1);
      expect(financeiroCriarDespesa).toHaveBeenCalledWith({
        data_transacao: '2026-09-11',
        custo: 'Variável',
        fonte_financeira: 'Sicredi',
        unidade: 'Matriz',
        tipo: 'Material de laboratório',
        descricao: 'JK Artes Gráficas - Pastas de Exames 3 de 10',
        valor: 674,
        competencia: '2026-09-01',
        vencimento: '2026-12-10',
        data_pagamento: null,
        forma_pagamento: 'Inter PJ Card',
      });
    });

    expect(await screen.findByText(/1 despesa\(s\) cadastrada\(s\) com sucesso\./i)).toBeInTheDocument();
  });
});



