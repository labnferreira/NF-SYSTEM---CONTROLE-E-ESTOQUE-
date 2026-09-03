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
});
