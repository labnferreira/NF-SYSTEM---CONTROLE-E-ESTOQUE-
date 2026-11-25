export type StatusAgendamentoColeta =
  | 'agendado'        // Marcado na agenda
  | 'confirmado'      // Confirmado com o paciente na véspera
  | 'em_deslocamento' // Coletador em trânsito
  | 'realizado'       // Amostras coletadas
  | 'cancelado';      // Cancelado

export type TipoColeta = 'domiciliar' | 'empresarial' | 'hospitalar' | 'expressa';

export interface ExameItemColeta {
  codigo?: string;
  nome: string;
  preparo?: string;
  preco?: number;
}

export interface PacienteColeta {
  nome: string;
  cpfOuRg?: string;
  dataNascimento?: string;
  sexo?: 'M' | 'F' | 'Outro';
  celular: string;
  fichario?: string;
  convenio?: string;
}

export interface EnderecoColeta {
  cep?: string;
  logradouro: string;
  numero: string;
  complemento?: string;
  bairro: string;
  cidade: string;
  pontoReferencia?: string;
  linkGoogleMaps?: string;
  linkWaze?: string;
}

export interface ColetadorResponsavel {
  id: string;
  nome: string;
  celular: string;
  email?: string;
  cargo?: string;
  unidadeSlug?: string;
}

export interface AgendamentoColetaDomiciliar {
  id: string;
  protocolo: string; // Ex: CD-20261124-001
  data: string; // YYYY-MM-DD
  horario: string; // HH:mm (ex: "07:30")
  horarioFim: string; // HH:mm (ex: "08:00")
  tipoColeta: TipoColeta;
  paciente: PacienteColeta;
  endereco: EnderecoColeta;
  exames: ExameItemColeta[];
  jejumObrigatorio: boolean;
  instrucoesPreparo?: string;
  observacoesAcesso?: string;
  valorTaxaDeslocamento: number;
  valorTotalExames: number;
  valorTotal: number;
  coletadorResponsavel: ColetadorResponsavel;
  status: StatusAgendamentoColeta;
  notificacoes?: {
    vesperaEnviadaEm?: string;
    diaEnviadaEm?: string;
    alarmeConfirmadoEm?: string;
  };
  criadoPor: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface SlotHorarioDia {
  horario: string; // "06:00", "06:30", "07:00"...
  horarioFim: string; // "06:30", "07:00", "07:30"...
  disponivel: boolean;
  motivoIndisponibilidade?: 'agendado' | 'bloqueado' | 'fora_expediente';
  agendamento?: AgendamentoColetaDomiciliar;
}

export interface WorklabPrintOcrResult {
  sucesso: boolean;
  dados?: Partial<AgendamentoColetaDomiciliar>;
  camposIdentificados?: string[];
  mensagem?: string;
  multiplosPacientes?: Partial<AgendamentoColetaDomiciliar>[];
  confiancaCampos?: {
    nome: 'alta' | 'media' | 'baixa';
    cpf: 'alta' | 'media' | 'baixa' | 'ausente';
    celular: 'alta' | 'media' | 'baixa' | 'ausente';
    endereco: 'alta' | 'media' | 'baixa' | 'ausente';
    exames: 'alta' | 'media' | 'baixa';
  };
  camposIncompletos?: string[];
  alertas?: string[];
}

export interface CorrelacaoPacienteResultado {
  statusPaciente: 'novo' | 'existente';
  pacienteExistente?: PacienteColeta;
  historicoColetasCount: number;
  ultimoAgendamento?: AgendamentoColetaDomiciliar;
  duplicidadeDetectada: boolean;
  mensagemDuplicidade?: string;
  confiancaCampos: {
    nome: 'alta' | 'media' | 'baixa';
    cpf: 'alta' | 'media' | 'baixa' | 'ausente';
    celular: 'alta' | 'media' | 'baixa' | 'ausente';
    endereco: 'alta' | 'media' | 'baixa' | 'ausente';
    exames: 'alta' | 'media' | 'baixa';
  };
  camposIncompletos: string[];
  dadosSugeridos?: Partial<AgendamentoColetaDomiciliar>;
}
