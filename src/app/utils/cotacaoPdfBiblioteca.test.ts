import { beforeEach, describe, expect, it } from 'vitest';
import type { CotacaoSubgrupo } from '../types/cotacao';
import { criarCotacaoFinalPdf, limparCotacaoFinalPdfs, listarCotacaoFinalPdfs, salvarOuAtualizarCotacaoFinalPdf } from './cotacaoFinalPdfs';
import {
  cadastrarCotacaoPdfBiblioteca,
  limparVinculosCotacaoFinalBiblioteca,
  listarCotacaoPdfBiblioteca,
  vincularCotacaoFinalNaBiblioteca,
} from './cotacaoPdfBiblioteca';
import { reservarNumerosCotacao } from './cotacaoPdfNumeracaoApi';
import { setSession } from './session';

const criarSubgrupo = (): CotacaoSubgrupo => ({
  id: 'subgrupo-1',
  nome: 'Subgrupo 1',
  grupos: [
    {
      id: 'grupo-1',
      nome: 'Grupo Seringas',
      descricao: 'Materiais de aplicacao',
      estoqueMinimo: 10,
      totalAtual: 4,
      unidade: 'UN',
      itensRelacionados: 2,
      status: 'baixo',
    },
  ],
});

const itensSelecionados = [
  {
    id: 'item-1',
    nomeProduto: 'Seringa descartavel 10ml',
    grupo: 'Grupo Seringas',
    fabricante: 'Fornecedor A',
    quantidade: '10',
    unidade: 'UN',
    valorUnitario: '4,00',
    desconto: '0',
    valorTotal: '40,00',
    selecionado: true,
  },
];

describe('vincularCotacaoFinalNaBiblioteca', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setSession({
      role: 'gestor',
      nome: 'Igor Nobrega',
      matrizSlug: 'matriz-teste',
      matrizCodigo: 'MAT-01',
      matrizNome: 'Matriz Teste',
    });
  });

  it('persiste o vinculo do PDF final na cotacao pendente correspondente', async () => {
    const [preview] = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo()], {
      reservarNumeros: async () => ['001'],
    });
    const { created } = criarCotacaoFinalPdf({
      nome: 'Cotacao final - fornecedor A',
      fornecedorId: 'for-1',
      fornecedorNome: 'Fornecedor A',
      cotacaoPdfId: preview.id,
      cotacaoPdfNome: preview.nome,
      origemPdfSlotId: 1,
      origemPdfSlotNome: 'PDF 1',
      itensCotados: itensSelecionados,
      itensSelecionados,
      observacoes: '',
      status: 'finalizada',
      valorTotalSelecionado: '40,00',
      pdfNomeArquivo: 'retorno-original.pdf',
      pdfDataUrl: 'data:application/pdf;base64,original',
      pdfTamanhoBytes: 1024,
      pdfCompiladoNomeArquivo: 'cotacao-final.pdf',
      pdfCompiladoDataUrl: 'data:application/pdf;base64,compilado',
      pdfCompiladoTamanhoBytes: 2048,
    });

    const atualizado = vincularCotacaoFinalNaBiblioteca(preview.id, {
      finalPdfId: created.id,
      nome: created.nome,
      pdfNomeArquivo: created.pdfCompiladoNomeArquivo,
      pdfDataUrl: created.pdfCompiladoDataUrl,
      createdAt: created.createdAt,
      valorTotal: created.valorTotalSelecionado,
      status: created.status,
    });

    expect(atualizado?.status).toBe('retorno_recebido');
    expect(atualizado?.cotacaoFinalVinculada?.finalPdfId).toBe(created.id);
    expect(atualizado?.cotacaoFinalVinculada?.pdfNomeArquivo).toBe('cotacao-final.pdf');

    const biblioteca = listarCotacaoPdfBiblioteca();
    const cotacoesFinais = listarCotacaoFinalPdfs();

    expect(preview.createdByName).toBe('Igor Nobrega');
    expect(biblioteca[0]?.cotacaoFinalVinculada?.valorTotal).toBe('40,00');
    expect(biblioteca[0]?.createdByName).toBe('Igor Nobrega');
    expect(cotacoesFinais[0]?.cotacaoPdfId).toBe(preview.id);
  });

  it('atribui numero sequencial unico ao criar novas pre-visualizacoes', async () => {
    const subgrupo2 = { ...criarSubgrupo(), id: 'subgrupo-2', nome: 'Subgrupo 2' };
    const criados = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo(), subgrupo2], {
      reservarNumeros: async () => ['001', '002'],
    });

    expect(criados.map((item) => item.config.numeroCotacao)).toEqual(['001', '002']);
  });

  it('usa fallback local quando a reserva remota de numeracao retorna 404', async () => {
    globalThis.fetch = async () => new Response('404 Not Found', { status: 404 });

    await expect(reservarNumerosCotacao(2)).resolves.toEqual(['001', '002']);
    await expect(reservarNumerosCotacao(1)).resolves.toEqual(['003']);
  });

  it('atualiza a mesma cotacao final vinculada sem duplicar o registro da cotacao inicial', async () => {
    const [preview] = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo()], {
      reservarNumeros: async () => ['001'],
    });

    const primeiro = salvarOuAtualizarCotacaoFinalPdf({
      nome: 'Cotacao final - fornecedor A',
      fornecedorId: 'for-1',
      fornecedorNome: 'Fornecedor A',
      cotacaoPdfId: preview.id,
      cotacaoPdfNome: preview.nome,
      origemPdfSlotId: 1,
      origemPdfSlotNome: 'PDF 1',
      itensCotados: itensSelecionados,
      itensSelecionados,
      observacoes: '',
      status: 'finalizada',
      valorTotalSelecionado: '40,00',
      pdfNomeArquivo: 'retorno-a.pdf',
      pdfDataUrl: 'data:application/pdf;base64,original-a',
      pdfTamanhoBytes: 1000,
      pdfCompiladoNomeArquivo: 'cotacao-final-a.pdf',
      pdfCompiladoDataUrl: 'data:application/pdf;base64,compilado-a',
      pdfCompiladoTamanhoBytes: 2000,
    });

    const segundo = salvarOuAtualizarCotacaoFinalPdf({
      nome: 'Cotacao final - fornecedor A atualizado',
      fornecedorId: 'for-1',
      fornecedorNome: 'Fornecedor A',
      cotacaoPdfId: preview.id,
      cotacaoPdfNome: preview.nome,
      origemPdfSlotId: 1,
      origemPdfSlotNome: 'PDF 1',
      itensCotados: itensSelecionados,
      itensSelecionados,
      observacoes: 'Versão atualizada',
      status: 'finalizada',
      valorTotalSelecionado: '42,00',
      pdfNomeArquivo: 'retorno-a-v2.pdf',
      pdfDataUrl: 'data:application/pdf;base64,original-b',
      pdfTamanhoBytes: 1200,
      pdfCompiladoNomeArquivo: 'cotacao-final-a-v2.pdf',
      pdfCompiladoDataUrl: 'data:application/pdf;base64,compilado-b',
      pdfCompiladoTamanhoBytes: 2200,
    });

    const cotacoesFinais = listarCotacaoFinalPdfs();

    expect(primeiro.created).toBe(true);
    expect(segundo.created).toBe(false);
    expect(cotacoesFinais).toHaveLength(1);
    expect(cotacoesFinais[0]?.nome).toBe('Cotacao final - fornecedor A atualizado');
    expect(cotacoesFinais[0]?.valorTotalSelecionado).toBe('42,00');
    expect(cotacoesFinais[0]?.pdfCompiladoNomeArquivo).toBe('cotacao-final-a-v2.pdf');
    expect(cotacoesFinais[0]?.origemPdfSlotNome).toBe('PDF 1');
  });

  it('mantem uma cotacao final separada para cada PDF de comparacao da mesma cotacao inicial', async () => {
    const [preview] = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo()], {
      reservarNumeros: async () => ['001'],
    });

    salvarOuAtualizarCotacaoFinalPdf({
      nome: 'Cotacao final - PDF 1',
      fornecedorId: 'for-1',
      fornecedorNome: 'Fornecedor A',
      cotacaoPdfId: preview.id,
      cotacaoPdfNome: preview.nome,
      origemPdfSlotId: 1,
      origemPdfSlotNome: 'PDF 1',
      itensCotados: itensSelecionados,
      itensSelecionados,
      observacoes: '',
      status: 'finalizada',
      valorTotalSelecionado: '40,00',
      pdfNomeArquivo: 'retorno-a.pdf',
      pdfDataUrl: 'data:application/pdf;base64,original-a',
      pdfTamanhoBytes: 1000,
      pdfCompiladoNomeArquivo: 'cotacao-final-a.pdf',
      pdfCompiladoDataUrl: 'data:application/pdf;base64,compilado-a',
      pdfCompiladoTamanhoBytes: 2000,
    });

    salvarOuAtualizarCotacaoFinalPdf({
      nome: 'Cotacao final - PDF 2',
      fornecedorId: 'for-2',
      fornecedorNome: 'Fornecedor B',
      cotacaoPdfId: preview.id,
      cotacaoPdfNome: preview.nome,
      origemPdfSlotId: 2,
      origemPdfSlotNome: 'PDF 2',
      itensCotados: itensSelecionados,
      itensSelecionados,
      observacoes: '',
      status: 'finalizada',
      valorTotalSelecionado: '41,00',
      pdfNomeArquivo: 'retorno-b.pdf',
      pdfDataUrl: 'data:application/pdf;base64,original-b',
      pdfTamanhoBytes: 1100,
      pdfCompiladoNomeArquivo: 'cotacao-final-b.pdf',
      pdfCompiladoDataUrl: 'data:application/pdf;base64,compilado-b',
      pdfCompiladoTamanhoBytes: 2100,
    });

    const cotacoesFinais = listarCotacaoFinalPdfs();

    expect(cotacoesFinais).toHaveLength(2);
    expect(cotacoesFinais.map((item) => item.origemPdfSlotNome)).toEqual(['PDF 2', 'PDF 1']);
    expect(cotacoesFinais.map((item) => item.cotacaoPdfId)).toEqual([preview.id, preview.id]);
  });

  it('limpa o historico final e reseta os vinculos da biblioteca', async () => {
    const [preview] = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo()], {
      reservarNumeros: async () => ['001'],
    });

    const { created } = criarCotacaoFinalPdf({
      nome: 'Cotacao final - fornecedor A',
      fornecedorId: 'for-1',
      fornecedorNome: 'Fornecedor A',
      cotacaoPdfId: preview.id,
      cotacaoPdfNome: preview.nome,
      origemPdfSlotId: 1,
      origemPdfSlotNome: 'PDF 1',
      itensCotados: itensSelecionados,
      itensSelecionados,
      observacoes: '',
      status: 'finalizada',
      valorTotalSelecionado: '40,00',
      pdfNomeArquivo: 'retorno-original.pdf',
      pdfDataUrl: 'data:application/pdf;base64,original',
      pdfTamanhoBytes: 1024,
      pdfCompiladoNomeArquivo: 'cotacao-final.pdf',
      pdfCompiladoDataUrl: 'data:application/pdf;base64,compilado',
      pdfCompiladoTamanhoBytes: 2048,
    });

    vincularCotacaoFinalNaBiblioteca(preview.id, {
      finalPdfId: created.id,
      nome: created.nome,
      pdfNomeArquivo: created.pdfCompiladoNomeArquivo,
      pdfDataUrl: created.pdfCompiladoDataUrl,
      createdAt: created.createdAt,
      valorTotal: created.valorTotalSelecionado,
      status: created.status,
    });

    limparCotacaoFinalPdfs();
    limparVinculosCotacaoFinalBiblioteca();

    expect(listarCotacaoFinalPdfs()).toEqual([]);
    expect(listarCotacaoPdfBiblioteca()[0]?.status).toBe('pendente');
    expect(listarCotacaoPdfBiblioteca()[0]?.cotacaoFinalVinculada).toBeNull();
  });
});
