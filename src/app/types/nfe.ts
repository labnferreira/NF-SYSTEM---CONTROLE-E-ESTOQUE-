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

export interface DocumentoEndereco {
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

export interface NFeIdentificacaoBasica {
  chaveAcesso?: string;
  idNFe?: string;
  versao?: string;
  naturezaOperacao?: string;
  numeroNota?: string;
  serie?: string;
  modelo?: string;
  dataEmissao?: string;
  dataSaidaEntrada?: string;
  tipoOperacao?: string;
  idDestino?: string;
  codigoMunicipioFatoGerador?: string;
  baseCalculoICMS?: number;
  valorTotalICMS?: number;
  valorTotalICMSST?: number;
  valorTotalProdutos?: number;
  valorTotalFrete?: number;
  valorTotalSeguro?: number;
  valorTotalDesconto?: number;
  valorTotalOutros?: number;
  valorTotalNota?: number;
  valorTotalIPI?: number;
  valorTotalPIS?: number;
  valorTotalCOFINS?: number;
}

export interface NFeTransporteVolumes {
  qtdVolumes?: number;
  especie?: string;
  marca?: string;
  numeracao?: string;
  pesoLiquidoKg?: number;
  pesoBrutoKg?: number;
}

export interface NFeTransporte {
  modalidadeFrete?: string;
  transportadorCNPJ?: string;
  transportadorCPF?: string;
  transportadorNome?: string;
  transportadorIE?: string;
  transportadorEnderecoCompleto?: string;
  transportadorMunicipio?: string;
  transportadorUF?: string;
  veiculoPlaca?: string;
  veiculoUF?: string;
  veiculoRNTC?: string;
  volumes?: NFeTransporteVolumes;
  valorFrete?: number;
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
  serieNotaFiscal?: string;
  chaveAcesso?: string;
  dataEmissao?: string;
  dataSaidaEntrada?: string;
  numeroPedidoCompra?: string;
  naturezaOperacao?: string;
  modalidadeFrete?: string;
  qtdVolumes?: number;
  pesoBrutoKg?: number;
  pesoLiquidoKg?: number;
  valorTotalNota?: number;
  valorTotalProdutos?: number;
  valorTotalFrete?: number;
  valorTotalSeguro?: number;
  valorTotalDesconto?: number;
  valorTotalOutros?: number;
  valorTotalICMS?: number;
  valorTotalIPI?: number;
  valorTotalPIS?: number;
  valorTotalCOFINS?: number;
  fabricante?: string;
  fornecedor?: string;
  cnpjFornecedor?: string;
  enderecoFornecedor?: string;
  cidadeFornecedor?: string;
  estadoFornecedor?: string;
  cepFornecedor?: string;
  foneFornecedor?: string;
  emailFornecedor?: string;
  transportador?: string;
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
  identificacao?: NFeIdentificacaoBasica;
  transporte?: NFeTransporte;
  destinatario?: DocumentoEndereco & {
    CNPJ?: string;
    CPF?: string;
    xNome?: string;
    IE?: string;
  };
  totalItensConsolidado: number;
  totalItensOrigem: string;
}

