import { beforeEach, describe, expect, it } from 'vitest';
import { filtrarLinhasPdfPorCotacaoReferencia } from './FiltroPorPalavraChaveCotacao';
import { salvarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';
import { setSession } from '../../utils/session';
import type { CotacaoPdfBibliotecaItem } from '../../types/cotacao';

describe('FiltroPorPalavraChaveCotacao', () => {
  const cotacaoMock: CotacaoPdfBibliotecaItem = {
    id: 'cot-test-1',
    nome: 'Cotação Reagentes Bioquímica e Hematologia',
    subgrupo: {
      id: 'sub-1',
      nome: 'Bioquímica e Hematologia',
      grupos: [
        {
          id: 'grp-acido-urico',
          nome: 'Ácido Úrico',
          descricao: 'Reagente para dosagem de ácido úrico',
          estoqueMinimo: 5,
          totalAtual: 10,
          unidade: 'FR',
          itensRelacionados: 1,
          status: 'ok',
        },
        {
          id: 'grp-ckmb',
          nome: 'CK-MB',
          descricao: 'Reagente cinético CK-MB',
          estoqueMinimo: 3,
          totalAtual: 5,
          unidade: 'KIT',
          itensRelacionados: 1,
          status: 'ok',
        },
        {
          id: 'grp-diluente',
          nome: 'Diluente Hematológico',
          descricao: 'Diluente para contador hematológico 20L',
          estoqueMinimo: 2,
          totalAtual: 2,
          unidade: 'GL',
          itensRelacionados: 1,
          status: 'ok',
        },
      ],
    },
    config: {
      titulo: 'Cotação Teste',
      numeroCotacao: '001',
      rodapeEsquerdo: '',
      rodapeDireito: '',
      observacoes: '',
      nomeArquivoPrefixo: 'cot',
      mostrarDataGeracao: true,
      mostrarDescricao: true,
      mostrarEstoqueAtual: true,
      mostrarEstoqueMinimo: true,
      mostrarItensVinculados: true,
      mostrarObservacoes: true,
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setSession({
      role: 'gestor',
      nome: 'Usuário Teste',
      matrizSlug: 'matriz-teste',
      matrizCodigo: 'MAT-01',
      matrizNome: 'Matriz Teste',
    });
    salvarCotacaoPdfBiblioteca([cotacaoMock]);
  });

  it('deve manter linhas que contêm o nome do analito / produto com precisão', () => {
    const linhas = [
      { id: '1', pagina: 1, texto: '01 ACIDO URICO LIQUICOLOR 250ML 10 FR R$ 15,00 R$ 150,00' },
      { id: '2', pagina: 1, texto: '02 REAGENTE CK-MB LIQUIFORM 100 TESTES 5 KIT R$ 120,00 R$ 600,00' },
      { id: '3', pagina: 1, texto: '03 DILUENTE HEMATOLOGICO HMG86 20L 2 GL R$ 180,00 R$ 360,00' },
    ];

    const res = filtrarLinhasPdfPorCotacaoReferencia({
      cotacaoPdfId: 'cot-test-1',
      linhas,
    });

    expect(res.linhasMantidas.length).toBe(3);
    expect(res.linhasDescartadas.length).toBe(0);
    expect(res.linhasMantidas[0].correspondeProduto?.grupo).toBe('Ácido Úrico');
    expect(res.linhasMantidas[1].correspondeProduto?.grupo).toBe('CK-MB');
    expect(res.linhasMantidas[2].correspondeProduto?.grupo).toBe('Diluente Hematológico');
  });

  it('deve descartar ruídos de proposta comercial, cabeçalho e dados bancários', () => {
    const linhas = [
      { id: '1', pagina: 1, texto: 'PROPOSTA COMERCIAL Nº 2026/08 VALIDADE 15 DIAS' },
      { id: '2', pagina: 1, texto: 'CNPJ: 12.345.678/0001-90 BANCO DO BRASIL AGENCIA 1234 CONTA 56789-0' },
      { id: '3', pagina: 1, texto: 'CONDICOES DE PAGAMENTO: 30 DIAS BOLETO BANCARIO' },
      { id: '4', pagina: 1, texto: 'TOTAL GERAL DA PROPOSTA: R$ 1.110,00' },
    ];

    const res = filtrarLinhasPdfPorCotacaoReferencia({
      cotacaoPdfId: 'cot-test-1',
      linhas,
    });

    expect(res.linhasMantidas.length).toBe(0);
    expect(res.linhasDescartadas.length).toBe(4);
  });

  it('deve descartar produtos não relacionados ou apenas com palavras genéricas (ex: apenas kit ou caixa)', () => {
    const linhas = [
      { id: '1', pagina: 1, texto: 'PAPEL GRAU CIRURGICO 100M CX 1 UN R$ 85,00' },
      { id: '2', pagina: 1, texto: 'AGULHA HIPODERMICA 25X7 DESCARPACK CX 100 UN R$ 25,00' },
      { id: '3', pagina: 1, texto: 'REAGENTE GENERICO TESTE FRASCO 100ML UN R$ 10,00' },
    ];

    const res = filtrarLinhasPdfPorCotacaoReferencia({
      cotacaoPdfId: 'cot-test-1',
      linhas,
    });

    expect(res.linhasMantidas.length).toBe(0);
    expect(res.linhasDescartadas.length).toBe(3);
  });
});
