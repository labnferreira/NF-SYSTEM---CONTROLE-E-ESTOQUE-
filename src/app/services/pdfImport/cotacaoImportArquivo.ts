import type { CotacaoFinalItemPreco } from '../../types/cotacao';
import type { PdfLinhaExtraida } from './PdfTextExtractor';
import { extrairTextoBrutoDoPdf, type PdfExtracaoTextoResultado } from './PdfTextExtractor';
import { extrairValidadeELoteDoTexto } from '../../utils/validade';

export type PdfImportStage =
  | 'inicial'
  | 'abrindo_pdf'
  | 'extraindo_texto'
  | 'detectando_imagem'
  | 'linhas_extraidas'
  | 'concluido'
  | 'erro';

export type LinhaTabelaEditavel = {
  id: string;
  pagina: number;
  texto: string;
};

export type ImportarCotacaoPdfResultado = {
  sucesso: boolean;
  stage: PdfImportStage;
  linhas: LinhaTabelaEditavel[];
  extracao: PdfExtracaoTextoResultado | null;
  mensagem: string;
  necessitaDeOCR?: boolean;
  avisos: string[];
};

const MENSAGEM_PDF_IMAGEM =
  'Este PDF parece ser escaneado (só imagem). Não há camada de texto para extrair — é preciso OCR antes. Cadastre os itens manualmente abaixo.';

const MENSAGEM_ZERO_LINHAS =
  'Nenhuma linha de texto foi encontrada neste PDF. Cadastre os itens manualmente abaixo.';

const MENSAGEM_FALHA_GERAL =
  'Não foi possível abrir este PDF. Verifique se o arquivo não está corrompido ou protegido por senha, ou cadastre os itens manualmente.';

const criarIdLinha = (): string =>
  String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `linha-${Date.now()}-${Math.random()}`);

const validarArquivo = (file: File): string | null => {
  if (!file) return 'Nenhum arquivo selecionado.';
  if (typeof file.type === 'string' && file.type.length > 0 && file.type !== 'application/pdf') {
    return `Arquivo inválido: esperado PDF, recebido ${file.type}.`;
  }
  const nome = String(file.name || '').toLowerCase();
  if (!nome.endsWith('.pdf')) return 'Arquivo inválido: selecione um PDF (.pdf).';
  if ((file.size ?? 0) <= 0) return 'Arquivo PDF vazio.';
  if ((file.size ?? 0) > 40 * 1024 * 1024) return 'Arquivo muito grande: limite de 40 MB por PDF.';
  return null;
};

const converterPdfLinhasParaEditaveis = (linhas: PdfLinhaExtraida[]): LinhaTabelaEditavel[] =>
  linhas.map((l) => ({
    id: criarIdLinha(),
    pagina: Number.isFinite(l.pagina) ? l.pagina : 0,
    texto: String(l.texto || ''),
  }));

export const importarLinhasEditaveisDoPdfArquivo = async (
  file: File,
): Promise<ImportarCotacaoPdfResultado> => {
  const erroInicial = validarArquivo(file);
  if (erroInicial) {
    return {
      sucesso: false,
      stage: 'erro',
      linhas: [],
      extracao: null,
      mensagem: erroInicial,
      avisos: [erroInicial],
    };
  }

  try {
    const extracao = await extrairTextoBrutoDoPdf(file);
    const avisos = Array.isArray(extracao.avisos) ? [...extracao.avisos] : [];
    if (!extracao.sucesso) {
      return {
        sucesso: false,
        stage: 'erro',
        linhas: [],
        extracao,
        mensagem: extracao.motivoFalha || MENSAGEM_FALHA_GERAL,
        avisos,
      };
    }
    if (extracao.ehPdfImagem) {
      return {
        sucesso: false,
        stage: 'detectando_imagem',
        linhas: [],
        extracao,
        mensagem: MENSAGEM_PDF_IMAGEM,
        necessitaDeOCR: true,
        avisos,
      };
    }
    if (extracao.linhas.length === 0) {
      return {
        sucesso: false,
        stage: 'concluido',
        linhas: [],
        extracao,
        mensagem: extracao.paginasComFalha?.length
          ? `${MENSAGEM_ZERO_LINHAS} (${extracao.paginasComFalha.length} página(s) não puderam ser lidas)`
          : MENSAGEM_ZERO_LINHAS,
        avisos,
      };
    }

    const linhas = converterPdfLinhasParaEditaveis(extracao.linhas);
    let mensagem = `${linhas.length} linha(s) extraída(s) de ${extracao.totalPaginas} página(s). Edite o texto se precisar e depois confirme para virar itens do pedido.`;
    if (extracao.paginasComFalha?.length) {
      avisos.push(
        `Aviso: ${extracao.paginasComFalha.length} página(s) não foram totalmente extraídas. Você pode cadastrar os itens restantes manualmente.`,
      );
    }
    return {
      sucesso: true,
      stage: 'linhas_extraidas',
      linhas,
      extracao,
      mensagem,
      avisos,
    };
  } catch (error) {
    return {
      sucesso: false,
      stage: 'erro',
      linhas: [],
      extracao: null,
      mensagem: error instanceof Error ? error.message : MENSAGEM_FALHA_GERAL,
      avisos: [error instanceof Error ? error.message : MENSAGEM_FALHA_GERAL],
    };
  }
};

export const criarItemVazioDaLinha = (linha: LinhaTabelaEditavel): CotacaoFinalItemPreco => {
  const extracao = extrairValidadeELoteDoTexto(String(linha.texto || ''));
  return {
    id: String(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `item-${Date.now()}-${Math.random()}`),
    codigo: '',
    nomeProduto: String(linha.texto || '').trim(),
    grupo: '',
    fabricante: '',
    quantidade: '',
    unidade: 'UN',
    unidadeConteudo: '',
    valorUnitario: '',
    desconto: '',
    valorTotal: '',
    lote: extracao.lote || '',
    validade: extracao.validade || '',
    selecionado: true,
    origemExtracao: 'linha_texto_pdf',
  };
};
