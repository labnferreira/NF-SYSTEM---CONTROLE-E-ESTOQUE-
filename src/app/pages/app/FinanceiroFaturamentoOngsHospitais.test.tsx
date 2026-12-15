import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import FinanceiroFaturamentoOngsHospitais from './FinanceiroFaturamentoOngsHospitais';

vi.mock('../../utils/ongsFaturamentoApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/ongsFaturamentoApi')>();
  return {
    ...actual,
    listarFaturamentosOngs: vi.fn().mockResolvedValue([]),
    obterOngsCadastradasRemoto: vi.fn().mockResolvedValue(['Hospital Parceiro Exemplo']),
    obterOngsCadastradas: vi.fn().mockReturnValue(['Hospital Parceiro Exemplo']),
    obterVinculosOngsUnidadesRemoto: vi.fn().mockResolvedValue({}),
    obterVinculosOngsUnidades: vi.fn().mockReturnValue({}),
  };
});

describe('FinanceiroFaturamentoOngsHospitais', () => {
  it('renderiza a página de ONGs e Hospitais Parceiros com link de retorno ao Hub de Faturamento', async () => {
    render(
      <MemoryRouter>
        <FinanceiroFaturamentoOngsHospitais />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /ONGs e Hospitais Parceiros/i })).toBeInTheDocument();
    expect(screen.getByTitle('Voltar ao Hub de Faturamento')).toHaveAttribute(
      'href',
      '/app/financeiro?aba=faturamento',
    );
    expect(screen.getByRole('button', { name: /Gerenciar ONGs e Hospitais/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Novo Lançamento/i })).toBeInTheDocument();
  });
});
