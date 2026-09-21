import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ModalExportarPlanilhaDespesas from './ModalExportarPlanilhaDespesas';
import * as geradorModulo from '../utils/geradorPlanilhaDespesasModelo';
import type { FinanceiroDespesa } from '../utils/financeiroApi';

vi.mock('./ui/dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../utils/unidadesApi', () => ({
  listarUnidades: vi.fn().mockResolvedValue([
    { id: '1', nome: 'Matriz' },
    { id: '2', nome: 'Cacimba de Areia' },
    { id: '3', nome: 'Condado' },
    { id: '4', nome: 'Catingueira' },
  ]),
}));

describe('ModalExportarPlanilhaDespesas', () => {
  const mockDespesas: FinanceiroDespesa[] = [
    {
      id: 1,
      tipo: 'ALUGUEL',
      unidade: 'Matriz',
      valor: 1500,
      data_transacao: '2026-03-10',
      competencia: '2026-03-01',
      descricao: 'Aluguel Matriz Março',
    },
    {
      id: 2,
      tipo: 'ENERGIA',
      unidade: 'Cacimba de Areia',
      valor: 350.5,
      data_transacao: '2026-04-15',
      competencia: '2026-04-01',
      descricao: 'Conta de Energia',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza Etapa 1 e permite navegar pelas 3 etapas até gerar a planilha', async () => {
    const spyBaixar = vi.spyOn(geradorModulo, 'baixarPlanilhaDespesasModelo').mockImplementation(() => {});
    const handleSuccess = vi.fn();
    const handleOpenChange = vi.fn();

    render(
      <ModalExportarPlanilhaDespesas
        open={true}
        onOpenChange={handleOpenChange}
        despesas={mockDespesas}
        tiposDisponiveis={['ALUGUEL', 'ENERGIA', 'INTERNET']}
        unidadesDisponiveis={['Matriz', 'Cacimba de Areia', 'Condado', 'Catingueira']}
        onSuccess={handleSuccess}
      />
    );

    // ==========================================
    // ETAPA 1: Datas
    // ==========================================
    expect(screen.getByText('Exportar Planilha de Despesas')).toBeInTheDocument();
    expect(screen.getByText('1. Intervalo de Datas')).toBeInTheDocument();
    expect(screen.getByLabelText('Data Inicial Exportação')).toBeInTheDocument();
    expect(screen.getByLabelText('Data Final Exportação')).toBeInTheDocument();

    // Clica em "Próximo: Selecionar Tipos"
    const btnProxTipos = screen.getByRole('button', { name: /Próximo: Selecionar Tipos/i });
    fireEvent.click(btnProxTipos);

    // ==========================================
    // ETAPA 2: Tipos
    // ==========================================
    expect(screen.getByText('Quais tipos de despesa deseja incluir na planilha?')).toBeInTheDocument();
    expect(screen.getByText('ALUGUEL')).toBeInTheDocument();
    expect(screen.getByText('ENERGIA')).toBeInTheDocument();

    // Clica em "Próximo: Selecionar Unidades"
    const btnProxUnidades = screen.getByRole('button', { name: /Próximo: Selecionar Unidades/i });
    fireEvent.click(btnProxUnidades);

    // ==========================================
    // ETAPA 3: Unidades (mostrando todas as unidades) e Gerar
    // ==========================================
    expect(screen.getByText('Quais unidades devem ser incluídas no relatório?')).toBeInTheDocument();
    expect(screen.getByText('Matriz')).toBeInTheDocument();
    expect(screen.getByText('Cacimba de Areia')).toBeInTheDocument();
    expect(screen.getByText('Condado')).toBeInTheDocument();
    expect(screen.getByText('Catingueira')).toBeInTheDocument();

    // Resumo da planilha
    expect(screen.getByText('Resumo da Planilha Gerada')).toBeInTheDocument();

    // Botão Gerar e Baixar Planilha Excel
    const btnGerar = screen.getByRole('button', { name: /Gerar e Baixar Planilha Excel/i });
    expect(btnGerar).toBeInTheDocument();
    fireEvent.click(btnGerar);

    expect(spyBaixar).toHaveBeenCalledTimes(1);
    expect(handleSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        totalExportado: expect.any(Number),
      })
    );
  });

  it('permite usar atalhos rápidos de datas na Etapa 1', async () => {
    render(
      <ModalExportarPlanilhaDespesas
        open={true}
        onOpenChange={vi.fn()}
        despesas={mockDespesas}
      />
    );

    const btnAno = screen.getByRole('button', { name: /Ano Todo/i });
    const btnS1 = screen.getByRole('button', { name: /1º Semestre/i });

    // Inicialmente o Ano Todo está ativo (azul)
    expect(btnAno.className).toContain('bg-[#2952F3]');
    expect(btnAno.className).toContain('text-white');

    // Ao clicar em 1º Semestre, ele deve ficar azul
    fireEvent.click(btnS1);

    expect(btnS1.className).toContain('bg-[#2952F3]');
    expect(btnS1.className).toContain('text-white');
    expect(btnAno.className).not.toContain('bg-[#2952F3]');

    const inputInicio = screen.getByLabelText('Data Inicial Exportação') as HTMLInputElement;
    const inputFim = screen.getByLabelText('Data Final Exportação') as HTMLInputElement;

    expect(inputInicio.value).toContain('-01-01');
    expect(inputFim.value).toContain('-06-30');
  });

  it('permite filtrar busca de tipos de despesa na Etapa 2', async () => {
    render(
      <ModalExportarPlanilhaDespesas
        open={true}
        onOpenChange={vi.fn()}
        despesas={mockDespesas}
        tiposDisponiveis={['ALUGUEL', 'ENERGIA', 'INTERNET', 'ÁGUA']}
      />
    );

    // Avança para etapa 2
    fireEvent.click(screen.getByRole('button', { name: /Próximo: Selecionar Tipos/i }));

    const searchInput = screen.getByPlaceholderText(/Pesquisar tipo de despesa/i);
    expect(searchInput).toBeInTheDocument();

    // Filtra por "Energia"
    fireEvent.change(searchInput, { target: { value: 'energia' } });
    expect(screen.getByText('ENERGIA')).toBeInTheDocument();
    expect(screen.queryByText('ALUGUEL')).not.toBeInTheDocument();

    // Limpa a pesquisa clicando no botão X
    const clearBtn = screen.getByTitle('Limpar pesquisa');
    fireEvent.click(clearBtn);
    expect(screen.getByText('ALUGUEL')).toBeInTheDocument();
    expect(screen.getByText('ENERGIA')).toBeInTheDocument();
  });

  it('permite filtrar busca de unidades na Etapa 3', async () => {
    render(
      <ModalExportarPlanilhaDespesas
        open={true}
        onOpenChange={vi.fn()}
        despesas={mockDespesas}
        unidadesDisponiveis={['Matriz', 'Cacimba de Areia', 'Condado']}
      />
    );

    // Avança para etapa 2 e depois para etapa 3
    fireEvent.click(screen.getByRole('button', { name: /Próximo: Selecionar Tipos/i }));
    fireEvent.click(screen.getByRole('button', { name: /Próximo: Selecionar Unidades/i }));

    const searchInput = screen.getByPlaceholderText('Filtrar unidade...');
    fireEvent.change(searchInput, { target: { value: 'Cacimba' } });

    expect(screen.getByText('Cacimba de Areia')).toBeInTheDocument();
    expect(screen.queryByText('Condado')).not.toBeInTheDocument();
  });
});
