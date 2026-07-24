export interface Emitente {
  CNPJ?: string;
  CPF?: string;
  xNome?: string;
  xFant?: string;
  IE?: string;
  IEST?: string;
  IM?: string;
  CNAE?: string;
  CRT?: string;
  xLgr?: string;
  nro?: string;
  xCpl?: string;
  xBairro?: string;
  cMun?: string;
  xMun?: string;
  UF?: string;
  CEP?: string;
  cPais?: string;
  xPais?: string;
  fone?: string;
  email?: string;
}

export interface NFeProdutoDetalhes {
  // Dados Básicos
  cProd?: string;
  cEAN?: string;
  xProd?: string;
  NCM?: string;
  CEST?: string;
  CFOP?: string;
  uCom?: string;
  qCom?: number;
  vUnCom?: number;
  vProd?: number;
  
  // Tributação
  cEANTrib?: string;
  uTrib?: string;
  qTrib?: number;
  vUnTrib?: number;
  
  // Rastreabilidade
  nLote?: string;
  qLote?: number;
  dFab?: string;
  dVal?: string;
  cAgreg?: string;
  
  // Impostos
  vICMS?: number;
  vICMSST?: number;
  vIPI?: number;
  vPIS?: number;
  vCOFINS?: number;
  vSeg?: number;
  vFrete?: number;
  vDesc?: number;
  vOutro?: number;
}

export interface FichaRecebimentoInspecao {
  dataRecebimento?: string;
  notaFiscal?: string;
  fabricante?: string;
  cnpjFornecedor?: string;
  condicaoTransporte?: string;
  temperaturaChegada?: string;
  faixaTemperatura?: string;
  embalagemIntacta?: string;
  lacreIntegro?: string;
  aprovacaoUso?: string;
  responsavelRecebimento?: string;
  observacoesRecebimento?: string;
  acaoNc?: string;
}

export interface ProdutoLeitura extends NFeProdutoDetalhes, FichaRecebimentoInspecao {
  codigo: string;
  nome: string;
  unidade: string;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  valorUnitario?: number;
  lote?: string;
  validade?: string;
  quantidade?: number;
  valorTotal?: number;
  categoria?: string;
  classificacao?: string;
  grupoId?: string;
  fornecedor?: string;
  localizacao?: string;
  qtdMinima?: number;
}

export interface DocumentoEntrada {
  id: string;
  data: Date;
  produtos: ProdutoLeitura[];
  emitente?: Emitente;
  totalItensConsolidado: number;
  totalItensOrigem: string;
}
