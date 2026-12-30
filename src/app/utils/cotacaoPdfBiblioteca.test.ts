import { beforeEach, describe, expect, it } from 'vitest';
import type { CotacaoSubgrupo } from '../types/cotacao';
import { criarCotacaoFinalPdf, limparCotacaoFinalPdfs, listarCotacaoFinalPdfs, salvarOuAtualizarCotacaoFinalPdf } from './cotacaoFinalPdfs';
import {
  atualizarStatusCotacaoPdfBiblioteca,
  cadastrarCotacaoPdfBiblioteca,
  confirmarPedidoComDivisaoDeItensBiblioteca,
  confirmarPedidoRealizadoBiblioteca,
  isCotacaoEmPreVisualizacao,
  limparVinculosCotacaoFinalBiblioteca,
  listarCotacaoPdfBiblioteca,
  listarCotacoesEmPreVisualizacao,
  marcarPedidoRecebidoBiblioteca,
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

  describe('confirmarPedidoComDivisaoDeItensBiblioteca', () => {
    it('confirma pedido para todos os itens sem criar nova cotacao quando todos estao marcados', async () => {
      const subgrupoCom2Itens: CotacaoSubgrupo = {
        id: 'subgrupo-2-itens',
        nome: 'Materiais Gerais',
        grupos: [
          {
            id: 'grp-1',
            nome: 'Agulha 25x7',
            estoqueMinimo: 50,
            totalAtual: 10,
            unidade: 'CX',
            itensRelacionados: 1,
            status: 'baixo',
          },
          {
            id: 'grp-2',
            nome: 'Seringa 20ml',
            estoqueMinimo: 100,
            totalAtual: 20,
            unidade: 'UN',
            itensRelacionados: 2,
            status: 'baixo',
          },
        ],
      };

      const [preview] = await cadastrarCotacaoPdfBiblioteca([subgrupoCom2Itens], {
        reservarNumeros: async () => ['010'],
      });

      const resultado = await confirmarPedidoComDivisaoDeItensBiblioteca(preview.id, ['grp-1', 'grp-2']);

      expect(resultado.cotacaoAtualizada?.status).toBe('pedido_realizado');
      expect(resultado.cotacaoAtualizada?.subgrupo.grupos).toHaveLength(2);
      expect(resultado.novaCotacaoCriada).toBeNull();
      expect(resultado.totalItensPedidos).toBe(2);
      expect(resultado.totalItensPendentes).toBe(0);

      const biblioteca = listarCotacaoPdfBiblioteca();
      expect(biblioteca).toHaveLength(1);
      expect(biblioteca[0].status).toBe('pedido_realizado');
    });

    it('confirma os itens marcados e cria automaticamente nova cotacao com os itens nao marcados', async () => {
      const subgrupoCom2Itens: CotacaoSubgrupo = {
        id: 'subgrupo-parcial',
        nome: 'Descartaveis Hospitalares',
        grupos: [
          {
            id: 'grp-1',
            nome: 'Luva Cirurgica 7.5',
            estoqueMinimo: 40,
            totalAtual: 5,
            unidade: 'PAR',
            itensRelacionados: 1,
            status: 'baixo',
          },
          {
            id: 'grp-2',
            nome: 'Gaze Estéril',
            estoqueMinimo: 200,
            totalAtual: 15,
            unidade: 'PCT',
            itensRelacionados: 1,
            status: 'baixo',
          },
        ],
      };

      const [preview] = await cadastrarCotacaoPdfBiblioteca([subgrupoCom2Itens], {
        reservarNumeros: async () => ['011'],
      });

      // Apenas grp-1 foi feito o pedido; grp-2 ficou pendente
      const resultado = await confirmarPedidoComDivisaoDeItensBiblioteca(preview.id, ['grp-1']);

      expect(resultado.cotacaoAtualizada?.status).toBe('pedido_realizado');
      // Cotacao original fica apenas com o item que teve pedido feito
      expect(resultado.cotacaoAtualizada?.subgrupo.grupos).toHaveLength(1);
      expect(resultado.cotacaoAtualizada?.subgrupo.grupos[0].id).toBe('grp-1');

      // Nova cotacao criada com o item que nao teve pedido feito
      expect(resultado.novaCotacaoCriada).not.toBeNull();
      expect(resultado.novaCotacaoCriada?.status).toBe('pendente');
      expect(resultado.novaCotacaoCriada?.nome).toContain('Descartaveis Hospitalares (Itens pendentes)');
      expect(resultado.novaCotacaoCriada?.subgrupo.grupos).toHaveLength(1);
      expect(resultado.novaCotacaoCriada?.subgrupo.grupos[0].id).toBe('grp-2');

      expect(resultado.totalItensPedidos).toBe(1);
      expect(resultado.totalItensPendentes).toBe(1);

      // Biblioteca agora contem 2 cotacoes: a original realizada e a nova pendente
      const biblioteca = listarCotacaoPdfBiblioteca();
      expect(biblioteca).toHaveLength(2);
      const original = biblioteca.find((item) => item.id === preview.id);
      const nova = biblioteca.find((item) => item.id === resultado.novaCotacaoCriada?.id);

      expect(original?.status).toBe('pedido_realizado');
      expect(original?.subgrupo.grupos).toHaveLength(1);
      expect(nova?.status).toBe('pendente');
      expect(nova?.subgrupo.grupos).toHaveLength(1);
    });

    it('permite alterar o status para pedido_recebido e reverter para pedido_realizado', async () => {
      setSession({
        userId: 'usr-1',
        nome: 'Almoxarife Teste',
        email: 'almoxarife@teste.com',
      } as any);

      const [preview] = await cadastrarCotacaoPdfBiblioteca([criarSubgrupo()], {
        reservarNumeros: async () => ['099'],
      });

      // 1. Confirma pedido realizado
      confirmarPedidoRealizadoBiblioteca(preview.id);
      let itens = listarCotacaoPdfBiblioteca();
      expect(itens[0].status).toBe('pedido_realizado');
      expect(itens[0].pedidoRealizadoPor).toBe('Almoxarife Teste');

      // 2. Altera para pedido_recebido
      marcarPedidoRecebidoBiblioteca(preview.id);
      itens = listarCotacaoPdfBiblioteca();
      expect(itens[0].status).toBe('pedido_recebido');
      expect(itens[0].pedidoRecebidoPor).toBe('Almoxarife Teste');
      expect(itens[0].pedidoRecebidoEm).toBeDefined();

      // 3. Reverte para pedido_realizado se necessário
      marcarPedidoRecebidoBiblioteca(preview.id, { desfazer: true });
      itens = listarCotacaoPdfBiblioteca();
      expect(itens[0].status).toBe('pedido_realizado');

      // 4. Teste com atualizarStatusCotacaoPdfBiblioteca
      atualizarStatusCotacaoPdfBiblioteca(preview.id, 'pedido_recebido');
      itens = listarCotacaoPdfBiblioteca();
      expect(itens[0].status).toBe('pedido_recebido');
    });
  });

  describe('listarCotacoesEmPreVisualizacao', () => {
    it('retorna apenas cotacoes pendentes na pre-visualizacao, excluindo realizadas, recebidas e vinculadas', async () => {
      const subPendente: CotacaoSubgrupo = {
        ...criarSubgrupo(),
        id: 'sub-pendente',
        nome: 'Cotação Pendente',
      };
      const subRealizado: CotacaoSubgrupo = {
        ...criarSubgrupo(),
        id: 'sub-realizado',
        nome: 'Pedido Realizado',
      };
      const subRecebido: CotacaoSubgrupo = {
        ...criarSubgrupo(),
        id: 'sub-recebido',
        nome: 'Pedido Recebido',
      };
      const subVinculado: CotacaoSubgrupo = {
        ...criarSubgrupo(),
        id: 'sub-vinculado',
        nome: 'Pedido Finalizado Vinculado',
      };

      const criadas = await cadastrarCotacaoPdfBiblioteca(
        [subPendente, subRealizado, subRecebido, subVinculado],
        { reservarNumeros: async () => ['001', '002', '003', '004'] },
      );

      const [cotaPendente, cotaRealizada, cotaRecebida, cotaVinculada] = criadas;

      confirmarPedidoRealizadoBiblioteca(cotaRealizada.id);
      atualizarStatusCotacaoPdfBiblioteca(cotaRecebida.id, 'pedido_recebido');
      vincularCotacaoFinalNaBiblioteca(cotaVinculada.id, {
        finalPdfId: 'final-1',
        nome: 'Pedido Final 1',
        pdfNomeArquivo: 'final.pdf',
        pdfDataUrl: 'data:application/pdf;base64,abc',
        createdAt: new Date().toISOString(),
        valorTotal: '100,00',
        status: 'finalizada',
      });

      const apenasPreVisualizacao = listarCotacoesEmPreVisualizacao();
      expect(apenasPreVisualizacao.map((c) => c.id)).toEqual([cotaPendente.id]);
      expect(isCotacaoEmPreVisualizacao(cotaPendente)).toBe(true);
      expect(isCotacaoEmPreVisualizacao(listarCotacaoPdfBiblioteca().find((c) => c.id === cotaRealizada.id)!)).toBe(false);
      expect(isCotacaoEmPreVisualizacao(listarCotacaoPdfBiblioteca().find((c) => c.id === cotaRecebida.id)!)).toBe(false);
      expect(isCotacaoEmPreVisualizacao(listarCotacaoPdfBiblioteca().find((c) => c.id === cotaVinculada.id)!)).toBe(false);
    });
  });
});
