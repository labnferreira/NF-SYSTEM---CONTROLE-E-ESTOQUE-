export type StatusAgendamentoColeta =
  | 'agendado'        // Marcado na agenda
  | 'confirmado'      // Confirmado com o paciente na véspera
  | 'em_deslocamento' // Coletador em trânsito
  | 'realizado'       // Amostras coletadas
  | 'cancelado';      // Cancelado

export type TipoColeta = 'domiciliar' | 'empresarial' | 'hospitalar' | 'expressa';

export type CategoriaAgendamento =
  | 'coleta_domiciliar'
  | 'citologia'
  | 'eletrocardiograma'
  | 'medico'
  | (string & {});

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
  userId?: string;
  user_id?: string;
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
  categoria?: CategoriaAgendamento; // 'coleta_domiciliar' | 'citologia' | 'eletrocardiograma'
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
  alarme_30min_enviado?: boolean;
  notificacoes?: {
    vesperaEnviadaEm?: string;
    diaEnviadaEm?: string;
    alarmeConfirmadoEm?: string;
    alarme30MinEnviadoEm?: string;
  };
  criadoPor: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface SlotHorarioDia {
  horario: string; // "06:00", "06:30", "07:00"...
  horarioFim: string; // "06:30", "07:00", "07:30"...
  disponivel: boolean;
  motivoIndisponibilidade?: 'agendado' | 'bloqueado' | 'fora_expediente' | 'horario_passado';
  agendamento?: AgendamentoColetaDomiciliar;
  agendamentos?: AgendamentoColetaDomiciliar[];
  isPassado?: boolean;
  vagasRestantes?: number;
  totalColetadoresConsiderados?: number;
}

export interface LocalColetaExtraido {
  endereco: string;
  cidade: string;
  endereco_completo: string;
}

export interface ExamesSolicitadosExtraidos {
  quantidade: number;
  lista: string[];
}

export interface WorklabExtracaoPadronizada {
  nome_completo: string;
  celular_whatsapp: string;
  local_coleta: LocalColetaExtraido;
  exames_solicitados: ExamesSolicitadosExtraidos;
  fichario?: string;
  cpf?: string;
  data_nascimento?: string;
  sexo?: string;
  convenio?: string;
  ponto_referencia?: string;
  valor_total?: number;
  taxa_deslocamento?: number;
  confianca?: {
    nome: 'alta' | 'media' | 'baixa';
    celular: 'alta' | 'media' | 'baixa' | 'ausente';
    endereco: 'alta' | 'media' | 'baixa' | 'ausente';
    exames: 'alta' | 'media' | 'baixa';
  };
  campos_pendentes?: string[];
}

export interface WorklabPrintOcrResult {
  sucesso: boolean;
  dados?: Partial<AgendamentoColetaDomiciliar>;
  extracaoPadronizada?: WorklabExtracaoPadronizada;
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
