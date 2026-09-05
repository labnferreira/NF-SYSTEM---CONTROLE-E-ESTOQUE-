import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CotacaoConfiguracoes from './CotacaoConfiguracoes';
import type { CotacaoPdfBibliotecaItem } from '../../types/cotacao';

const mockPdfItem: CotacaoPdfBibliotecaItem = {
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
};

vi.mock('../../utils/cotacaoPdfBiblioteca', () => ({
  obterCotacaoPdfBibliotecaPorId: vi.fn(() => mockPdfItem),
  obterCotacaoPdfBibliotecaPorIdAsync: vi.fn(async () => mockPdfItem),
  atualizarCotacaoPdfBiblioteca: vi.fn(),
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

describe('CotacaoConfiguracoes (Ajustes da cotação)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza a tela de ajustes da cotação com sucesso sem erros', async () => {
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
    expect(screen.getByRole('button', { name: /Exportar PDF/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Adicionar mais itens à cotação/i })).toBeInTheDocument();
  });
});
