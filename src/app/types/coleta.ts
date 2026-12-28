export type StatusColeta = 'confirmado' | 'pendente' | 'faltante';

export type StatusAmostraItem = 'pendente' | 'coletado' | 'faltante' | 'nao_coletado';

export type TipoOrigemEtiquetaColeta = 'local' | 'terceirizado' | 'outro';

export interface RegraEtiquetaColeta {
  id: string;
  nome: string;
  tipoOrigem: Exclude<TipoOrigemEtiquetaColeta, 'outro'>;
  ativo: boolean;
  quantidadeCaracteres: number;
  prefixosPermitidos: string[];
  apenasNumeros: boolean;
  extrairComandaAutomatica?: boolean;
}

export interface ConfiguracaoColetaParametros {
  versao: number;
  regras: RegraEtiquetaColeta[];
  atualizadoEm?: string;
  atualizadoPor?: string;
}

export type SituacaoColetaOrigem = 'coletado' | 'nao_coletado';

export type DecisaoNaoColetadoRecebimento = 'alicotar' | 'descarte';

export interface ColetaAmostraItem {
  id: string;
  coletaId: string;
  codigoBarrasEtiqueta: string;
  tipoOrigem?: TipoOrigemEtiquetaColeta;
  codigoTipoExame?: string; // 2 últimos dígitos quando etiqueta local de 8 dígitos (ex: '01' em '13901201')
  situacaoColeta?: SituacaoColetaOrigem; // Definido na confirmação de /coleta: 'coletado' | 'nao_coletado'
  decisaoNaoColetado?: DecisaoNaoColetadoRecebimento; // Definido na 2ª bipagem caso um item 'nao_coletado' seja bipado: 'alicotar' | 'descarte'
  dataHoraDecisaoNaoColetado?: string;
  bipadoRegistro: boolean;
  dataHoraRegistro?: string;
  bipadoConfirmacao: boolean;
  dataHoraConfirmacao?: string;
  conferenteNome?: string;
  statusItem: StatusAmostraItem;
  motivoFalta?: string;
  quantidadeTubos?: number;
  bipsConfirmados?: number;
}

export interface ColetaAtendimento {
  id: string;
  codigo: string; // Número da comanda
  data: string; // DD/MM/AAAA ou YYYY-MM-DD
  pacienteNome?: string;
  unidade: string;
  coletadora: string; // Responsável pela coleta
  conferente?: string; // Responsável pela confirmação/recebimento
  status: StatusColeta;
  amostras: ColetaAmostraItem[];
  totalAmostras: number;
  amostrasConfirmadas: number;
  criadoEm: string;
  atualizadoEm: string;
}

export interface FiltrosColeta {
  codigo: string;
  data: string;
  etiquetas: string;
  unidade: string;
  status: string;
  coletadora: string;
}

export interface NovoAtendimentoColetaInput {
  codigo: string; // Número da comanda
  data: string; // Data
  coletadora: string; // Responsável pela coleta
  unidade?: string;
  codigosBarras: string[]; // Lista das etiquetas bipadas na coleta
  statusColetaPorCodigo?: Record<string, SituacaoColetaOrigem>; // Status individual confirmado em /coleta ('coletado' | 'nao_coletado')
  quantidadeTubosPorCodigo?: Record<string, number>; // Quantidade de tubos por etiqueta informada em /coleta
}

export interface ConfirmacaoAmostraInput {
  coletaId: string;
  codigoBarrasEtiqueta: string;
  conferenteNome: string;
  motivoFalta?: string;
  marcarComoFaltante?: boolean;
}
