import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinanceiroConfiguracoes from './FinanceiroConfiguracoes';
import * as financeiroApi from '../../utils/financeiroApi';

vi.mock('../../utils/financeiroApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/financeiroApi')>();
  return {
    ...actual,
    financeiroListarCatalogos: vi.fn(),
    financeiroListarRegrasImportacao: vi.fn(),
    financeiroSalvarCatalogos: vi.fn(),
    financeiroRenomearOpcaoCatalogo: vi.fn(),
  };
});

vi.mock('../../utils/unidadesApi', () => ({
  listarUnidades: vi.fn().mockResolvedValue([
    { id: '1', nome: 'Matriz' },
    { id: '2', nome: 'Filial Centro' },
  ]),
}));

describe('FinanceiroConfiguracoes - Renomeação e Transferência em Cascata', () => {
  const mockCatalogos: financeiroApi.FinanceiroCatalogos = {
    custo: ['Energia', 'Energisa', 'Material de Escritorio'],
    fonte_financeira: ['Banco do Brasil', 'Caixa'],
    unidade: ['Matriz'],
    tipo: ['Fixo', 'Variavel'],
    forma_pagamento: ['Boleto', 'PIX'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(financeiroApi.financeiroListarCatalogos).mockResolvedValue(mockCatalogos);
    vi.mocked(financeiroApi.financeiroListarRegrasImportacao).mockResolvedValue([]);
  });

  it('renderiza os catálogos e permite abrir o modal de edição de opção com abas', async () => {
    render(
      <MemoryRouter>
        <FinanceiroConfiguracoes />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Energisa')).toBeInTheDocument();

    const editBtns = screen.getAllByRole('button', { name: /^Editar$/i });
    fireEvent.click(editBtns[1]); // Energisa

    // Modal aberto
    expect(screen.getByText('Editar ou transferir opção')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Renomear \(Novo nome\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Transferir para existente/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Energisa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salvar e migrar/i })).toBeInTheDocument();
  });

  it('permite transferir diretamente para uma opção já cadastrada usando o botão Transferir', async () => {
    vi.mocked(financeiroApi.financeiroRenomearOpcaoCatalogo).mockResolvedValue({
      ok: true,
      despesasAtualizadas: 100,
      regrasAtualizadas: 3,
      catalogos: {
        ...mockCatalogos,
        custo: ['Energia', 'Material de Escritorio'],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroConfiguracoes />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Energisa')).toBeInTheDocument();

    // Clica no botão "Transferir" de Energisa
    const transferBtns = screen.getAllByRole('button', { name: /Transferir/i });
    fireEvent.click(transferBtns[1]);

    // Modal abre direto no modo transferir
    expect(screen.getByText('Transferir opções e despesas')).toBeInTheDocument();
    expect(screen.getByText('Opção de Origem (atual)')).toBeInTheDocument();

    // Seleciona "Energia" como destino
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'Energia' } });

    // Verifica aviso de confirmação da transferência
    expect(screen.getByText(/Confirmação da transferência:/i)).toBeInTheDocument();

    // Clica em "Transferir e unificar"
    const btnConfirmar = screen.getByRole('button', { name: /Transferir e unificar/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(financeiroApi.financeiroRenomearOpcaoCatalogo).toHaveBeenCalledWith({
        key: 'custo',
        oldValue: 'Energisa',
        newValue: 'Energia',
      });
    });

    // Mensagem de sucesso
    expect(
      await screen.findByText(
        /"Energisa" transferido para "Energia" com sucesso e 100 despesa\(s\) vinculada\(s\) foram transferidas e 3 regra\(s\) de importação atualizada\(s\)\./i,
      ),
    ).toBeInTheDocument();
  });

  it('renomeia a opção para um novo nome inédito', async () => {
    vi.mocked(financeiroApi.financeiroRenomearOpcaoCatalogo).mockResolvedValue({
      ok: true,
      despesasAtualizadas: 15,
      regrasAtualizadas: 1,
      catalogos: {
        ...mockCatalogos,
        custo: ['Energia Solar', 'Energisa', 'Material de Escritorio'],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroConfiguracoes />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Energisa')).toBeInTheDocument();

    const editBtns = screen.getAllByRole('button', { name: /^Editar$/i });
    fireEvent.click(editBtns[1]);

    const input = screen.getByDisplayValue('Energisa');
    fireEvent.change(input, { target: { value: 'Energia Solar' } });

    const btnSalvar = screen.getByRole('button', { name: /Salvar e migrar/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(financeiroApi.financeiroRenomearOpcaoCatalogo).toHaveBeenCalledWith({
        key: 'custo',
        oldValue: 'Energisa',
        newValue: 'Energia Solar',
      });
    });

    expect(
      await screen.findByText(
        /"Energisa" alterado para "Energia Solar" com sucesso e 15 despesa\(s\) vinculada\(s\) foram transferidas e 1 regra\(s\) de importação atualizada\(s\)\./i,
      ),
    ).toBeInTheDocument();
  });

  it('detecta quando o usuário digita no input um nome que já existe e muda o botão para Transferir e unificar', async () => {
    vi.mocked(financeiroApi.financeiroRenomearOpcaoCatalogo).mockResolvedValue({
      ok: true,
      despesasAtualizadas: 80,
      regrasAtualizadas: 2,
      catalogos: {
        ...mockCatalogos,
        custo: ['Energia', 'Material de Escritorio'],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroConfiguracoes />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Energisa')).toBeInTheDocument();

    const editBtns = screen.getAllByRole('button', { name: /^Editar$/i });
    fireEvent.click(editBtns[1]);

    // O usuário digita "Energia" (que já existe no catálogo)
    const input = screen.getByDisplayValue('Energisa');
    fireEvent.change(input, { target: { value: 'Energia' } });

    // Exibe aviso de que já existe e unificará
    expect(screen.getByText(/Opção já cadastrada:/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Transferir e unificar/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Transferir e unificar/i }));

    await waitFor(() => {
      expect(financeiroApi.financeiroRenomearOpcaoCatalogo).toHaveBeenCalledWith({
        key: 'custo',
        oldValue: 'Energisa',
        newValue: 'Energia',
      });
    });

    expect(
      await screen.findByText(
        /"Energisa" transferido para "Energia" com sucesso e 80 despesa\(s\) vinculada\(s\) foram transferidas e 2 regra\(s\) de importação atualizada\(s\)\./i,
      ),
    ).toBeInTheDocument();
  });

  it('permite alternar para Forma de Pagamento e transferir opções entre si', async () => {
    vi.mocked(financeiroApi.financeiroRenomearOpcaoCatalogo).mockResolvedValue({
      ok: true,
      despesasAtualizadas: 25,
      regrasAtualizadas: 0,
      catalogos: {
        ...mockCatalogos,
        forma_pagamento: ['PIX'],
      },
    });

    render(
      <MemoryRouter>
        <FinanceiroConfiguracoes />
      </MemoryRouter>,
    );

    const abaPagamento = await screen.findByRole('button', { name: /Forma de Pagamento/i });
    fireEvent.click(abaPagamento);

    expect(await screen.findByText('Boleto')).toBeInTheDocument();

    const transferBtns = screen.getAllByRole('button', { name: /Transferir/i });
    fireEvent.click(transferBtns[0]); // Boleto

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'PIX' } });

    const btnSalvar = screen.getByRole('button', { name: /Transferir e unificar/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(financeiroApi.financeiroRenomearOpcaoCatalogo).toHaveBeenCalledWith({
        key: 'forma_pagamento',
        oldValue: 'Boleto',
        newValue: 'PIX',
      });
    });

    expect(
      await screen.findByText(
        /"Boleto" transferido para "PIX" com sucesso e 25 despesa\(s\) vinculada\(s\) foram transferidas\./i,
      ),
    ).toBeInTheDocument();
  });

  it('permite pesquisar e filtrar regras de importação por palavra-chave', async () => {
    vi.mocked(financeiroApi.financeiroListarRegrasImportacao).mockResolvedValue([
      {
        id: '1',
        palavra_chave: 'ENEL DISTRIBUICAO',
        custo: 'Energia',
        unidade: 'Matriz',
        tipo: 'Fixo',
        forma_pagamento: 'Boleto',
        ativo: true,
      },
      {
        id: '2',
        palavra_chave: 'KALUNGA PAPELARIA',
        custo: 'Material de Escritorio',
        unidade: 'Filial Centro',
        tipo: 'Variavel',
        forma_pagamento: 'PIX',
        ativo: true,
      },
    ]);

    render(
      <MemoryRouter>
        <FinanceiroConfiguracoes />
      </MemoryRouter>,
    );

    // Navega para a aba de Regras de Importação
    const btnAbaRegras = await screen.findByRole('button', { name: /Regras de Importação/i });
    fireEvent.click(btnAbaRegras);

    // Ambas as regras devem estar visíveis
    expect(await screen.findByText('ENEL DISTRIBUICAO')).toBeInTheDocument();
    expect(screen.getByText('KALUNGA PAPELARIA')).toBeInTheDocument();

    // Filtra pelo termo 'ENEL'
    const inputPesquisa = screen.getByPlaceholderText(/Pesquisar por palavra-chave/i);
    fireEvent.change(inputPesquisa, { target: { value: 'ENEL' } });

    // Apenas ENEL deve estar visível
    expect(screen.getByText('ENEL DISTRIBUICAO')).toBeInTheDocument();
    expect(screen.queryByText('KALUNGA PAPELARIA')).not.toBeInTheDocument();

    // Limpa a busca
    const btnLimpar = screen.getByTitle('Limpar pesquisa');
    fireEvent.click(btnLimpar);

    // Ambas voltam a aparecer
    expect(screen.getByText('ENEL DISTRIBUICAO')).toBeInTheDocument();
    expect(screen.getByText('KALUNGA PAPELARIA')).toBeInTheDocument();
  });
});

