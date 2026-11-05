export type StatusColeta = 'confirmado' | 'pendente' | 'faltante';

export type StatusAmostraItem = 'pendente' | 'coletado' | 'faltante';

export interface ColetaAmostraItem {
  id: string;
  coletaId: string;
  codigoBarrasEtiqueta: string;
  bipadoRegistro: boolean;
  dataHoraRegistro?: string;
  bipadoConfirmacao: boolean;
  dataHoraConfirmacao?: string;
  conferenteNome?: string;
  statusItem: StatusAmostraItem;
  motivoFalta?: string;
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
}

export interface ConfirmacaoAmostraInput {
  coletaId: string;
  codigoBarrasEtiqueta: string;
  conferenteNome: string;
  motivoFalta?: string;
  marcarComoFaltante?: boolean;
}
