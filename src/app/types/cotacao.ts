import type { EstoqueGrupoResumo } from '../utils/estoqueGrupos';

export const COTACAO_GRUPOS_STORAGE_KEY = 'cotacao-grupos-selecionados';
export const COTACAO_SUBGRUPOS_STORAGE_KEY = 'cotacao-subgrupos-selecionados';
export const COTACAO_FORNECEDORES_STORAGE_KEY = 'cotacao-grupos-fornecedores';
export const COTACAO_PDF_CONFIG_STORAGE_KEY = 'cotacao-pdf-config';
export const COTACAO_PDF_BIBLIOTECA_STORAGE_KEY = 'cotacao-pdf-biblioteca';
export const COTACAO_FINAL_PDFS_STORAGE_KEY = 'cotacao-final-pdfs';

export type CotacaoSubgrupo = {
  id: string;
  nome: string;
  grupos: EstoqueGrupoResumo[];
  createdAt?: string;
  updatedAt?: string;
};

export type CotacaoPdfConfig = {
  titulo: string;
  numeroCotacao: string;
  rodapeEsquerdo: string;
  rodapeDireito: string;
  observacoes: string;
  nomeArquivoPrefixo: string;
  mostrarDataGeracao: boolean;
  mostrarDescricao: boolean;
  mostrarEstoqueAtual: boolean;
  mostrarEstoqueMinimo: boolean;
  mostrarItensVinculados: boolean;
  mostrarObservacoes: boolean;
};

export type CotacaoPdfBibliotecaItem = {
  id: string;
  nome: string;
  subgrupo: CotacaoSubgrupo;
  config: CotacaoPdfConfig;
  createdByName?: string;
  status?: CotacaoPdfBibliotecaStatus;
  pedidoRealizadoEm?: string;
  pedidoRealizadoPor?: string;
  pedidoRecebidoEm?: string;
  pedidoRecebidoPor?: string;
  cotacaoFinalVinculada?: CotacaoPdfBibliotecaVinculoFinal | null;
  justificativasNaoCotados?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
};

export type CotacaoFinalStatus = 'finalizada';

export type CotacaoPdfBibliotecaVinculoFinal = {
  finalPdfId: string;
  nome: string;
  pdfNomeArquivo: string;
  pdfDataUrl: string;
  createdAt: string;
  valorTotal: string;
  status: CotacaoFinalStatus;
};

export type CotacaoFinalPdfItem = {
  id: string;
  nome: string;
  fornecedorId: string;
  fornecedorNome: string;
  cotacaoPdfId: string;
  cotacaoPdfNome: string;
  origemPdfSlotId: number;
  origemPdfSlotNome: string;
  itensCotados: CotacaoFinalItemPreco[];
  itensSelecionados: CotacaoFinalItemPreco[];
  observacoes: string;
  status: CotacaoFinalStatus;
  valorTotalSelecionado: string;
  pdfNomeArquivo: string;
  pdfDataUrl: string;
  pdfTamanhoBytes: number;
  pdfCompiladoNomeArquivo: string;
  pdfCompiladoDataUrl: string;
  pdfCompiladoTamanhoBytes: number;
  createdAt: string;
  updatedAt: string;
};

export type CotacaoFinalItemPreco = {
  id: string;
  codigo?: string;
  nomeProduto: string;
  grupo: string;
  fabricante: string;
  quantidade: string;
  unidade: string;
  unidadeConteudo?: string;
  valorUnitario: string;
  desconto: string;
  valorTotal: string;
  lote?: string;
  validade?: string;
  selecionado: boolean;
  origemExtracao?: string;
};

export type CotacaoPdfBibliotecaStatus = 'pendente' | 'retorno_recebido' | 'pedido_realizado' | 'pedido_recebido';

export const COTACAO_PDF_BIBLIOTECA_STATUS_LABEL: Record<CotacaoPdfBibliotecaStatus, string> = {
  pendente: 'Pendente',
  retorno_recebido: 'Cotação recebida',
  pedido_realizado: 'Pedido realizado',
  pedido_recebido: 'Pedido recebido',
};

export const COTACAO_PDF_BIBLIOTECA_STATUS_OPTIONS: CotacaoPdfBibliotecaStatus[] = [
  'pendente',
  'retorno_recebido',
  'pedido_realizado',
  'pedido_recebido',
];

export const COTACAO_FINAL_STATUS_LABEL: Record<CotacaoFinalStatus, string> = {
  finalizada: 'Finalizada',
};

export const defaultCotacaoPdfConfig: CotacaoPdfConfig = {
  titulo: 'Cotação',
  numeroCotacao: '001',
  rodapeEsquerdo: 'NOME DA MATRIZ',
  rodapeDireito: 'NUMERO DA MATRIZ',
  observacoes: '',
  nomeArquivoPrefixo: 'cotacao',
  mostrarDataGeracao: false,
  mostrarDescricao: true,
  mostrarEstoqueAtual: false,
  mostrarEstoqueMinimo: false,
  mostrarItensVinculados: false,
  mostrarObservacoes: false,
};

export const formatarNomeSubgrupo = (numero: number) => (numero <= 1 ? 'Subgrupo' : `Subgrupo ${numero}`);

export const normalizarNomeSubgrupo = (nome: string) => {
  const value = String(nome || '').trim();
  return /^subgrupo\s+1$/i.test(value) ? 'Subgrupo' : value;
};
