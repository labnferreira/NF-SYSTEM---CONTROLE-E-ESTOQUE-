export type ContaPagarStatus = 'PENDENTE' | 'PAGO' | 'VENCIDO' | 'CANCELADO';

export type ContaPagarArquivo = {
  nome: string;
  url: string;
  pathOneDrive?: string;
  oneDriveItemId?: string; // ID único do item no Microsoft Graph
  webUrl?: string; // Link direto do OneDrive para visualização/edição no Microsoft 365
  tamanhoBytes?: number;
  tipoMime?: string;
};

export type ContaPagarItem = {
  id: string;
  matrizId: string;
  matrizCodigo?: string;
  unidadeId: string;
  unidadeNome: string;
  tipoConta: string; // Ex: 'Energia', 'Água', 'Internet', 'Aluguel', 'Fornecedores', 'Sistema'
  mesCompetencia: string; // '01' a '12'
  anoCompetencia: string; // '2026'
  dataVencimento: string; // 'YYYY-MM-DD'
  dataEmissao?: string; // 'YYYY-MM-DD'
  dataPagamento?: string; // 'YYYY-MM-DD'
  valor: number;
  valorPago?: number;
  formaPagamento?: string; // 'PIX', 'TRANSFERÊNCIA', 'BOLETO', 'CARTÃO', 'DÉBITO AUTOMÁTICO'
  status: ContaPagarStatus;
  arquivoConta: ContaPagarArquivo;
  arquivoComprovante?: ContaPagarArquivo | null;
  despesaId?: number | string; // ID da despesa vinculada no módulo /app/financeiro/despesas
  contaReceberVinculadaId?: string; // ID da despesa prevista vinculada em /app/financeiro/contas-a-receber
  linhaDigitavel?: string; // Linha digitável (47/48 dígitos) ou PIX Copia e Cola extraído do boleto
  observacoes?: string;
  createdAt: string;
  updatedAt: string;
};

export type MatrizOneDriveConfig = {
  conectado: boolean;
  contaEmail?: string;
  nomeUsuario?: string;
  pastaRaizDeposito: string; // 'Depósito para pagamento'
  pastaRaizArquivosDigitais: string; // 'Arquivos Digitais'
  ultimaSincronizacao?: string;
  // Credenciais e Tokens OAuth 2.0 PKCE do Microsoft Graph
  clientId?: string;
  tenantId?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenExpiraEm?: number; // timestamp ms
  driveId?: string;
  espacoTotalBytes?: number;
  espacoUsadoBytes?: number;
  modoAutenticacao?: 'microsoft_real' | 'simulado';
};

export const MESES_NOMES: Record<string, string> = {
  '01': '01 - Janeiro',
  '02': '02 - Fevereiro',
  '03': '03 - Março',
  '04': '04 - Abril',
  '05': '05 - Maio',
  '06': '06 - Junho',
  '07': '07 - Julho',
  '08': '08 - Agosto',
  '09': '09 - Setembro',
  '10': '10 - Outubro',
  '11': '11 - Novembro',
  '12': '12 - Dezembro',
};

export const TIPOS_CONTA_PADRAO = [
  'Energia',
  'Água',
  'Internet / Telefonia',
  'Aluguel',
  'Software / Sistemas',
  'Contabilidade',
  'Laboratório de Apoio',
  'Fornecedores / Insumos',
  'Manutenção',
  'Impostos / Taxas',
  'Folha / Pró-labore',
];
