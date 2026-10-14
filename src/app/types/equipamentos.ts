export type StatusEquipamento =
  | 'em_uso'
  | 'estoque'
  | 'manutencao'
  | 'inoperante'
  | 'baixado'
  | 'descartado'
  | 'emprestado'
  | 'extraviado';

export type CategoriaEquipamentoDef = {
  id: string;
  nome: string;
  campos: string[];
  padrao?: boolean;
};

export type EquipamentosConfig = {
  prefixo: string;
  digitos: number;
  logoDataUrl?: string;
  nomeEmpresa?: string;
  urlBasePublica?: string;
  tamanhoEtiqueta: '50x25' | '60x30' | '70x30';
  estiloEtiqueta: 'barcode' | 'qrcode';
  categoriasPersonalizadas: CategoriaEquipamentoDef[];
  vidaUtilAnos: number;
};

export type DadosBaixaEquipamento = {
  motivo: string;
  motivoCategoria?: string;
  dataBaixa: string;
  responsavel: string;
  laudoTecnico: string;
  equipamentoAvaliadoEmManutencao?: boolean;
};

export type DadosDescarteEquipamento = {
  destinatario: string;
  dataDescarte: string;
  responsavel: string;
  certificadoDestinacao?: string;
  checklistConformidade: string[];
  observacoes?: string;
};

export type Equipamento = {
  id: string;
  patrimonio: string;
  sequencial: number;
  categoria: string;
  descricao: string;
  marca?: string;
  modelo?: string;
  numeroSerie?: string;
  especificacoes: Record<string, string>;
  localTipo: 'matriz' | 'unidade';
  unidadeSlug?: string;
  unidadeNome?: string;
  setor?: string;
  responsavelNome?: string;
  status: StatusEquipamento;
  dataAquisicao?: string;
  valorAquisicao?: number;
  notaFiscal?: string;
  fornecedor?: string;
  garantiaAte?: string;
  observacoes?: string;
  etiquetaImpressaEm?: string;
  dadosBaixa?: DadosBaixaEquipamento;
  dadosDescarte?: DadosDescarteEquipamento;
  fichaTecnicaPdfPath?: string;
  urlDownloadPdf?: string;
  downloadToken?: string;
  qrCodeDownloadUrl?: string;
  criadoEm: string;
  atualizadoEm: string;
  criadoPor?: string;
};

export type TipoEventoEquipamento =
  | 'cadastro'
  | 'edicao'
  | 'transferencia'
  | 'manutencao'
  | 'status'
  | 'baixa'
  | 'descarte'
  | 'etiqueta';

export type EventoEquipamento = {
  id: string;
  equipamentoId: string;
  tipo: TipoEventoEquipamento;
  descricao: string;
  de?: string;
  para?: string;
  custo?: number;
  usuario?: string;
  detalhes?: Record<string, any>;
  criadoEm: string;
};

export type MetricasEquipamentos = {
  totalEquipamentos: number;
  totalAtivos: number;
  totalBaixados: number;
  valorPatrimonialTotal: number;
  etiquetasPendentes: number;
  porTipo: Record<string, number>;
  porStatus: Record<string, number>;
  porLocal: Record<string, number>;
  garantias: {
    vencendo30Dias: number;
    vencendo60Dias: number;
    vencendo90Dias: number;
    vencidas: number;
  };
};

export type EquipamentoPublico = {
  patrimonio: string;
  descricao: string;
  categoria: string;
  marca?: string;
  modelo?: string;
  numeroSerie?: string;
  especificacoes: Record<string, string>;
  local: string;
  setor?: string;
  responsavelNome?: string;
  status: StatusEquipamento;
  garantiaAte?: string;
  dataAquisicao?: string;
  valorAquisicao?: number;
  fornecedor?: string;
  notaFiscal?: string;
  observacoes?: string;
  criadoEm?: string;
  dadosBaixa?: DadosBaixaEquipamento;
  dadosDescarte?: DadosDescarteEquipamento;
  empresaNome?: string;
  logoUrl?: string;
  id?: string;
  urlDownloadPdf?: string;
  qrCodeDownloadUrl?: string;
  fichaTecnicaPdfPath?: string;
};

