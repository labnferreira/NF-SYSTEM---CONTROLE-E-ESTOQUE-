export type ContaReceberStatus = 'CADASTRADO' | 'PENDENTE' | 'ATRASADO';

export type ContaReceberArquivo = {
  nome: string;
  url: string;
  tamanhoBytes?: number;
  tipoMime?: string;
};

export type ContaReceberItem = {
  id: string;
  matrizId: string;
  matrizCodigo?: string;
  unidadeId: string;
  unidadeNome: string;
  descricao: string; // Descrição do recebível para conferência e acompanhamento
  clienteDevedor?: string; // Mantido para retrocompatibilidade
  origem?: string; // Campo digitável livre
  linhaDigitavel?: string; // Linha digitável do boleto / código de barras / documento
  status: ContaReceberStatus; // As 3 dependências: CADASTRADO (Verde), PENDENTE (Amarelo), ATRASADO (Vermelho)
  dataCadastro?: string; // 'YYYY-MM-DD'
  dataEmissao?: string; // 'YYYY-MM-DD'
  dataVencimentoPrevista?: string; // 'YYYY-MM-DD' (opcional)
  dataRecebimentoEfetivo?: string; // 'YYYY-MM-DD'
  valorPrevisto?: number; // Opcional
  valorRecebido?: number;
  formaRecebimento?: string;
  numeroDocumento?: string;
  mesCompetencia?: string;
  arquivoFatura?: ContaReceberArquivo | null;
  arquivoComprovante?: ContaReceberArquivo | null;
  contaPagarVinculadaId?: string;
  observacoes?: string;
  serieId?: string; // ID da série recorrente mensal
  dataEmissaoOriginal?: string; // Data da emissão inicial cadastrada
  createdAt: string;
  updatedAt: string;
};

export interface FiltrosSessionContasReceber {
  filtroUnidade: string;
  filtroOrigem: string;
  filtroStatus: string;
  termoBusca: string;
  filtroMes?: string;
  filtroAno?: string;
}

export const SESSION_KEY_FILTROS_CONTAS_RECEBER = 'financeiro_contas_receber_filtros';
