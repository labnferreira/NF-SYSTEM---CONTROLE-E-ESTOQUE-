import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroFaturamentoPrefeituras from './FinanceiroFaturamentoPrefeituras';

describe('FinanceiroFaturamentoPrefeituras', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it(
    'renderiza o cabeçalho, os 4 cards de KPIs (Valores Pagos, Pendentes, a Vencer, Débitos Vencidos) e solicita seleção de filtro para a tabela',
    async () => {
      render(
        <MemoryRouter>
          <FinanceiroFaturamentoPrefeituras />
        </MemoryRouter>
      );

      expect(await screen.findByText(/Faturamento das Prefeituras/i)).toBeInTheDocument();
      // Os 4 KPIs do topo estão sempre presentes
      expect(screen.getByText(/Valores Pagos/i)).toBeInTheDocument();
      expect(screen.getByText(/Valores Pendentes/i)).toBeInTheDocument();
      expect(screen.getByText(/Valores a Vencer/i)).toBeInTheDocument();
      expect(screen.getByText(/Débitos Vencidos/i)).toBeInTheDocument();

      // Inicialmente solicita a seleção de um filtro para listar
      expect(screen.getByText(/Selecione uma prefeitura ou filtro para visualizar a listagem/i)).toBeInTheDocument();

      // Verifica a presença de botões principais
      expect(screen.getByRole('button', { name: /Cadastrar Prefeitura/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Novo Lançamento/i })).toBeInTheDocument();
    },
    15000
  );

  it('exibe a tabela automaticamente ao selecionar um filtro ou buscar prefeitura', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por prefeitura, nº da nota fiscal/i);
    fireEvent.change(inputBusca, { target: { value: 'Nova Olinda' } });

    // A tabela e os itens compatíveis aparecem automaticamente
    expect(await screen.findAllByText(/PM Nova Olinda/i)).toBeDefined();
    expect(screen.getByText(/TOTAL DO FILTRO/i)).toBeInTheDocument();
  }, 15000);

  it('ao mudar o status para PAGO na tabela, abre o modal de Editar Faturamento mostrando o que precisa ser colocado', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por prefeitura, nº da nota fiscal/i);
    fireEvent.change(inputBusca, { target: { value: 'Sabuji' } });

    expect(await screen.findAllByText(/PM Sabuji/i)).toBeDefined();

    // Localiza o select de status do item (que está PENDENTE)
    const selectsStatus = screen.getAllByRole('combobox', { name: /Alterar status da NF/i });
    expect(selectsStatus.length).toBeGreaterThan(0);
    expect(selectsStatus[0].value).not.toBe('PAGO');

    // Altera o status do item para PAGO na tabela
    fireEvent.change(selectsStatus[0], { target: { value: 'PAGO' } });

    // Em vez de erro, deve abrir o modal de Editar Faturamento de Prefeitura
    expect(await screen.findByText(/Editar Faturamento de Prefeitura/i)).toBeInTheDocument();

    // Deve exibir o aviso destacando o que precisa ser preenchido
    expect(
      screen.getByText(/Informações obrigatórias para confirmação do pagamento \(PAGO\):/i)
    ).toBeInTheDocument();

    // E os campos obrigatórios devem estar com indicador de obrigatório
    expect(screen.getByLabelText(/Valores Pagos/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Data de Pagamento/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Forma de Pagamento/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Fonte Financeira/i)).toBeInTheDocument();

    // Ao clicar em Salvar Alterações com todos os dados preenchidos, salva com sucesso
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(screen.getByText(/atualizado com sucesso/i)).toBeInTheDocument();
    });
  }, 15000);

  it('no modal Editar Faturamento exige obrigatoriamente todas as informações de pagamento para marcar como PAGO', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoPrefeituras />
      </MemoryRouter>
    );

    const inputBusca = await screen.findByPlaceholderText(/Buscar por prefeitura, nº da nota fiscal/i);
    fireEvent.change(inputBusca, { target: { value: 'Sabuji' } });

    expect(await screen.findAllByText(/PM Sabuji/i)).toBeDefined();

    // Clica no botão de editar lançamento
    const botoesEditar = screen.getAllByTitle(/Editar lançamento/i);
    fireEvent.click(botoesEditar[0]);

    // O modal deve estar aberto
    expect(await screen.findByText(/Editar Faturamento de Prefeitura/i)).toBeInTheDocument();

    // Seleciona status PAGO
    const selectStatus = screen.getByLabelText(/Status de Pagamento \*/i);
    fireEvent.change(selectStatus, { target: { value: 'PAGO' } });

    // Apaga a data de pagamento
    const inputDataPgto = screen.getByLabelText(/Data de Pagamento/i);
    fireEvent.change(inputDataPgto, { target: { value: '' } });

    // Tenta salvar alterações
    const btnSalvar = screen.getByRole('button', { name: /Salvar Alterações/i });
    fireEvent.click(btnSalvar);

    // Deve exibir o erro de obrigatoriedade
    await waitFor(() => {
      expect(screen.getByText(/é obrigatório informar a Data de Pagamento/i)).toBeInTheDocument();
    });
  }, 15000);
});
