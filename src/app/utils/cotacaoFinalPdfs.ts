import {
  COTACAO_FINAL_PDFS_STORAGE_KEY,
  type CotacaoFinalItemPreco,
  type CotacaoFinalPdfItem,
  type CotacaoFinalStatus,
} from '../types/cotacao';
import { getSession } from './session';

const getCotacaoFinalStorageKey = () => {
  const session = getSession();
  const scope = String(session?.matrizSlug || session?.matrizCodigo || 'default').trim() || 'default';
  return `${COTACAO_FINAL_PDFS_STORAGE_KEY}:${scope}`;
};

const normalizarItemCotado = (item: any): CotacaoFinalItemPreco => ({
  id: String(item?.id || crypto.randomUUID()),
  nomeProduto: String(item?.nomeProduto || item?.nome || ''),
  grupo: String(item?.grupo || item?.grupoNome || ''),
  fabricante: String(item?.fabricante || ''),
  quantidade: String(item?.quantidade || ''),
  unidade: String(item?.unidade || item?.un || ''),
  unidadeConteudo: String(item?.unidadeConteudo || item?.qtdPorApresentacao || ''),
  valorUnitario: String(item?.valorUnitario || item?.preco || ''),
  desconto: String(item?.desconto || ''),
  valorTotal: String(item?.valorTotal || ''),
  selecionado: Boolean(item?.selecionado ?? true),
});

const normalizarStatusFinal = (status: unknown): CotacaoFinalStatus => (status === 'finalizada' ? 'finalizada' : 'finalizada');

const parseNumeroBrasileiro = (value: string) => {
  const normalized = String(value || '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatarMoedaBrasileira = (value: number) =>
  value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const calcularValorTotalSelecionadoCotacaoFinal = (itens: CotacaoFinalItemPreco[]) =>
  formatarMoedaBrasileira(
    itens.reduce((acc, item) => {
      const valorTotal = parseNumeroBrasileiro(item.valorTotal);
      if (valorTotal > 0) return acc + valorTotal;
      const valorUnitario = parseNumeroBrasileiro(item.valorUnitario);
      const quantidade = parseNumeroBrasileiro(item.quantidade);
      return valorUnitario > 0 && quantidade > 0 ? acc + valorUnitario * quantidade : acc;
    }, 0),
  );

const normalizarCotacaoFinalPdf = (item: any): CotacaoFinalPdfItem => {
  const itensCotados = Array.isArray(item?.itensCotados) ? item.itensCotados.map((current: any) => normalizarItemCotado(current)) : [];
  const itensSelecionados = Array.isArray(item?.itensSelecionados)
    ? item.itensSelecionados.map((current: any) => normalizarItemCotado(current))
    : itensCotados.filter((current) => current.selecionado);

  return {
    ...item,
    fornecedorId: String(item?.fornecedorId || ''),
    fornecedorNome: String(item?.fornecedorNome || item?.fornecedor || 'Fornecedor não informado'),
    cotacaoPdfId: String(item?.cotacaoPdfId || ''),
    cotacaoPdfNome: String(item?.cotacaoPdfNome || ''),
    origemPdfSlotId: Number(item?.origemPdfSlotId || 0),
    origemPdfSlotNome: String(item?.origemPdfSlotNome || ''),
    itensCotados,
    itensSelecionados,
    status: normalizarStatusFinal(item?.status),
    valorTotalSelecionado: String(item?.valorTotalSelecionado || calcularValorTotalSelecionadoCotacaoFinal(itensSelecionados)),
    pdfCompiladoNomeArquivo: String(item?.pdfCompiladoNomeArquivo || item?.pdfNomeArquivo || ''),
    pdfCompiladoDataUrl: String(item?.pdfCompiladoDataUrl || ''),
    pdfCompiladoTamanhoBytes: Number(item?.pdfCompiladoTamanhoBytes || 0),
  };
};

export const listarCotacaoFinalPdfs = (): CotacaoFinalPdfItem[] => {
  try {
    const raw = localStorage.getItem(getCotacaoFinalStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((item) => normalizarCotacaoFinalPdf(item)) : [];
  } catch {
    return [];
  }
};

export const salvarCotacaoFinalPdfs = (items: CotacaoFinalPdfItem[]) => {
  localStorage.setItem(getCotacaoFinalStorageKey(), JSON.stringify(items));
};

export const criarCotacaoFinalPdf = (
  payload: Omit<CotacaoFinalPdfItem, 'id' | 'createdAt' | 'updatedAt'>,
): { created: CotacaoFinalPdfItem; items: CotacaoFinalPdfItem[] } => {
  const atuais = listarCotacaoFinalPdfs();
  const now = new Date().toISOString();
  const novo: CotacaoFinalPdfItem = {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    ...payload,
  };
  const next = [novo, ...atuais];
  salvarCotacaoFinalPdfs(next);
  return {
    created: novo,
    items: next,
  };
};

export const salvarOuAtualizarCotacaoFinalPdf = (
  payload: Omit<CotacaoFinalPdfItem, 'id' | 'createdAt' | 'updatedAt'>,
): { saved: CotacaoFinalPdfItem; items: CotacaoFinalPdfItem[]; created: boolean } => {
  const atuais = listarCotacaoFinalPdfs();
  const now = new Date().toISOString();
  const existenteIndex = atuais.findIndex(
    (item) => item.cotacaoPdfId === payload.cotacaoPdfId && item.origemPdfSlotId === payload.origemPdfSlotId,
  );

  if (existenteIndex >= 0) {
    const existente = atuais[existenteIndex];
    const atualizado: CotacaoFinalPdfItem = {
      ...existente,
      ...payload,
      id: existente.id,
      createdAt: existente.createdAt,
      updatedAt: now,
    };
    const restantes = atuais.filter((_, index) => index !== existenteIndex);
    const next = [atualizado, ...restantes];
    salvarCotacaoFinalPdfs(next);
    return {
      saved: atualizado,
      items: next,
      created: false,
    };
  }

  const novo: CotacaoFinalPdfItem = {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    ...payload,
  };
  const next = [novo, ...atuais];
  salvarCotacaoFinalPdfs(next);
  return {
    saved: novo,
    items: next,
    created: true,
  };
};

export const removerCotacaoFinalPdf = (id: string) => {
  const atuais = listarCotacaoFinalPdfs();
  const next = atuais.filter((item) => item.id !== id);
  salvarCotacaoFinalPdfs(next);
  return next;
};

export const limparCotacaoFinalPdfs = () => {
  salvarCotacaoFinalPdfs([]);
  return [];
};
