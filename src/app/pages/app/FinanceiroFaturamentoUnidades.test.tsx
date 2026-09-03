import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FinanceiroFaturamentoUnidades from './FinanceiroFaturamentoUnidades';
import * as financeiroApi from '../../utils/financeiroApi';

describe('FinanceiroFaturamentoUnidades', () => {
  it('renderiza o cabeçalho, KPIs e o quadro esquemático de metas das unidades', async () => {
    const agora = new Date();
    const ano = agora.getFullYear();
    const mes = String(agora.getMonth() + 1).padStart(2, '0');

    vi.spyOn(financeiroApi, 'financeiroListarCaixasDiarios').mockResolvedValue({
      items: [
        {
          id: 'cx-1',
          unidadeNome: 'Cacimba de Areia',
          dataCaixa: `${ano}-${mes}-15`,
          dataRecebimento: `${ano}-${mes}-15`,
          valorDinheiro: 500,
          valorPix: 300,
          valorDebito: 200,
          valorCredito: 0,
          valorOutros: 0,
          valorTotal: 1000,
          status: 'conferido',
          responsavel: 'Igor',
        },
        {
          id: 'cx-2',
          unidadeNome: 'Matriz',
          dataCaixa: `${ano}-${mes}-20`,
          dataRecebimento: `${ano}-${mes}-20`,
          valorDinheiro: 2000,
          valorPix: 1000,
          valorDebito: 500,
          valorCredito: 500,
          valorOutros: 0,
          valorTotal: 4000,
          status: 'conferido',
          responsavel: 'Igor',
        },
      ],
      excluidos: [],
    });

    render(
      <MemoryRouter>
        <FinanceiroFaturamentoUnidades />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Faturamento das Unidades & Metas/i)).toBeInTheDocument();
    expect(screen.getByText(/Faturamento Consolidado/i)).toBeInTheDocument();
    expect(screen.getByText(/Meta Total do Mês/i)).toBeInTheDocument();
    expect(screen.getByText(/Quadro Esquemático de Metas e Faturamento Mensal/i)).toBeInTheDocument();

    // Permite alternar para o modo de cards detalhados
    const btnDetalhado = screen.getByRole('button', { name: /Cards Detalhados/i });
    fireEvent.click(btnDetalhado);
    expect(screen.getByText(/Selecione ou busque uma unidade para visualizar os Cards Detalhados/i)).toBeInTheDocument();

    // Ao digitar no campo de busca/seleção, as informações aparecem
    const inputBusca = screen.getByPlaceholderText(/Digite para buscar ou selecione a unidade/i);
    fireEvent.change(inputBusca, { target: { value: 'Matriz' } });
    expect(await screen.findAllByText('Matriz')).toBeDefined();
    expect(await screen.findByText(/Progresso da Meta/i)).toBeInTheDocument();

    // Permite alternar para o modo de metas diárias
    const btnDiario = screen.getByRole('button', { name: /^Metas Diárias$/i });
    fireEvent.click(btnDiario);
    expect(await screen.findByText(/Dia 01/i)).toBeInTheDocument();
  }, 15000);
});
