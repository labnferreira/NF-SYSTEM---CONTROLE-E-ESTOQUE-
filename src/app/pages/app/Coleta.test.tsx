import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import Coleta from './Coleta';
import {
  limparTodasColetas,
  salvarNovoAtendimento,
} from '../../services/coletaService';

vi.mock('../../utils/session', () => ({
  getSession: () => ({
    role: 'gestor',
    nome: 'Coletadora Juliana',
    matrizSlug: 'laboratorio-teste',
    unidadeSlug: 'MTZ',
  }),
}));

vi.mock('../../utils/equipeApi', () => ({
  listarUsuariosEquipe: vi.fn(async () => [
    {
      nome: 'Coletadora Juliana',
      email: 'juliana@lab.com',
      role: 'unidade',
      organizationalLevel: 'Técnico de Lab / Aux. Laboratório',
    },
    {
      nome: 'Dr. Carlos Mendes',
      email: 'carlos@lab.com',
      role: 'tecnico',
      organizationalLevel: 'Coordenador do Setor Técnico',
    },
    {
      nome: 'Dra. Fernanda Rocha',
      email: 'fernanda@lab.com',
      role: 'tecnico',
      organizationalLevel: 'Analista de Nível Superior',
    },
    {
      nome: 'Marcos Unidade',
      email: 'marcos@lab.com',
      role: 'unidade',
      organizationalLevel: 'Técnico de Unidade/Aux. Laboratório',
    },
    {
      nome: 'Roberto Financeiro',
      email: 'roberto@lab.com',
      role: 'auditoria',
      organizationalLevel: 'Tesoureiro',
    },
    {
      nome: 'Paula Recepção',
      email: 'paula@lab.com',
      role: 'recepcao',
      organizationalLevel: 'Recepcionista',
    },
  ]),
}));

describe('Módulo de Coleta e Rastreabilidade (Modo Zerado e Bipagem Direta)', () => {
  beforeEach(() => {
    localStorage.clear();
    limparTodasColetas();
  });

  it('inicia tudo completamente zerado com contadores em 0 e estado vazio', () => {
    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    // Título e KPIs
    expect(screen.getByText('Coleta & Rastreabilidade')).toBeInTheDocument();
    expect(screen.getByText('Total Comandas')).toBeInTheDocument();

    // Colunas e filtros da tabela (sem Nome / Nome Social)
    expect(screen.getByText('Código')).toBeInTheDocument();
    expect(screen.getByText('Data')).toBeInTheDocument();
    expect(screen.getByText('Etiquetas')).toBeInTheDocument();
    expect(screen.getByText('Unidade')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
    expect(screen.getByText('Coletadora')).toBeInTheDocument();
    expect(screen.queryByText('Nome / Nome Social')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Etiquetas / Código de barras')).toBeInTheDocument();

    // Contadores em 0
    const zeros = screen.getAllByText('0');
    expect(zeros.length).toBeGreaterThanOrEqual(4);

    // Mensagem de tabela vazia
    expect(screen.getByText('Nenhum registro de coleta no momento.')).toBeInTheDocument();
  });

  it('exibe como seleção de Responsável pela Coleta apenas os cargos permitidos (Técnico de Lab / Aux. Laboratório, Coordenador do Setor Técnico e Analista de Nível Superior)', async () => {
    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    const btnNovaColeta = screen.getByRole('button', { name: /nova coleta/i });
    fireEvent.click(btnNovaColeta);

    expect(screen.getByText('Novo Atendimento / Coleta')).toBeInTheDocument();
    expect(screen.getByLabelText(/número da comanda/i)).toBeInTheDocument();

    const campoData = screen.getByLabelText('Data da Coleta') as HTMLInputElement;
    expect(campoData).toBeInTheDocument();
    expect(campoData).toBeDisabled();
    expect(campoData.value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);

    const selectResponsavel = screen.getByLabelText(/responsável pela coleta/i) as HTMLSelectElement;
    expect(selectResponsavel.tagName).toBe('SELECT');

    await waitFor(() => {
      expect(
        screen.getByRole('option', {
          name: /Coletadora Juliana \(Técnico de Lab \/ Aux\. Laboratório\)/i,
        })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('option', {
          name: /Dr\. Carlos Mendes \(Coordenador do Setor Técnico\)/i,
        })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('option', {
          name: /Dra\. Fernanda Rocha \(Analista de Nível Superior\)/i,
        })
      ).toBeInTheDocument();
    });

    // Cargos fora da regra (Técnico de Unidade, Tesoureiro, Recepcionista) NÃO devem aparecer na seleção
    expect(screen.queryByRole('option', { name: /Marcos Unidade/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Roberto Financeiro/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Paula Recepção/i })).not.toBeInTheDocument();

    // NÃO deve ter nome do paciente nem observações
    expect(screen.queryByLabelText(/nome \/ nome social/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/observações/i)).not.toBeInTheDocument();
  });

  it('permite registrar uma comanda selecionando o responsável e bipando etiquetas com a data de hoje automática', async () => {
    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /nova coleta/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('option', { name: /Dra\. Fernanda Rocha/i })
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/número da comanda/i), {
      target: { value: '0138940' },
    });
    fireEvent.change(screen.getByLabelText(/responsável pela coleta/i), {
      target: { value: 'Dra. Fernanda Rocha' },
    });

    // Bipar as etiquetas (método similar ao /app/amostras, uma por linha)
    fireEvent.change(screen.getByLabelText(/bipar etiquetas dos tubos e frascos/i), {
      target: { value: '0138940-1\n0138940-2\n0138940-3' },
    });

    fireEvent.click(screen.getByRole('button', { name: /salvar coleta/i }));

    await waitFor(() => {
      expect(screen.getByText('0138940')).toBeInTheDocument();
      expect(screen.getByText('Dra. Fernanda Rocha')).toBeInTheDocument();
      expect(screen.getByText('Pendente')).toBeInTheDocument();
      expect(screen.getByText('(0/3 etiquetas)')).toBeInTheDocument();
    });
  });

  it('realiza a 2ª bipagem e confirma todas as etiquetas da comanda', async () => {
    // Cadastrar comanda prévia
    salvarNovoAtendimento({
      codigo: '0138941',
      data: '05/08/2026',
      coletadora: 'Mariana Almeida',
      codigosBarras: ['0138941-1', '0138941-2'],
    });

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    expect(screen.getByText('0138941')).toBeInTheDocument();
    expect(screen.getByText('Pendente')).toBeInTheDocument();

    // 2ª Bipagem via leitor rápido
    const barcodeInput = screen.getByPlaceholderText('Bipe a etiqueta física...');
    const btnBipar = screen.getByRole('button', { name: /^bipar$/i });

    // Bipa a 1ª etiqueta
    fireEvent.change(barcodeInput, { target: { value: '0138941-1' } });
    fireEvent.click(btnBipar);

    await waitFor(() => {
      expect(screen.getByText('(1/2 etiquetas)')).toBeInTheDocument();
    });

    // Bipa a 2ª etiqueta
    fireEvent.change(barcodeInput, { target: { value: '0138941-2' } });
    fireEvent.click(btnBipar);

    await waitFor(() => {
      expect(screen.getByText('(2/2 etiquetas)')).toBeInTheDocument();
      expect(screen.getByText('Confirmado')).toBeInTheDocument();
    });
  });

  it('destaca a linha em vermelho forte quando houver etiqueta faltante', async () => {
    salvarNovoAtendimento({
      codigo: '0138930',
      data: '05/08/2026',
      coletadora: 'Não informado',
      codigosBarras: ['0138930-1', '0138930-2'],
    });

    render(
      <MemoryRouter>
        <Coleta />
      </MemoryRouter>
    );

    // Abrir conferência
    fireEvent.click(screen.getByTitle('2ª Bipagem / Conferir Amostras'));

    // Clicar em "Marcar Falta" na primeira amostra
    const btnsMarcarFalta = screen.getAllByRole('button', { name: /marcar falta/i });
    fireEvent.click(btnsMarcarFalta[0]);

    // Confirmar falta
    fireEvent.click(screen.getByRole('button', { name: /confirmar falta/i }));

    // Fechar modal
    fireEvent.click(screen.getByRole('button', { name: /concluir/i }));

    await waitFor(() => {
      const codItem = screen.getByText('0138930');
      expect(codItem.className).toContain('text-red-600');
      expect(codItem.className).toContain('font-bold');

      const statusFaltante = screen.getByText('Faltante');
      expect(statusFaltante).toBeInTheDocument();
    });
  });
});
