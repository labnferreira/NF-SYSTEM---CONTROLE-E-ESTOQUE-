import type { FaturamentoDiarioUnidadeItem } from '../../services/faturamentoUnidadesService';

export interface UnidadeWorklabConfig {
  codigo: string;
  nomeWorklab: string;
  nomeNFSystem: string;
  divisaoId?: string;
  divisaoNome?: string;
  abreAosSabados: boolean;
  termoBusca?: string;
}

export interface StatusArquivoUnidade {
  codigo: string;
  nomeExibicao: string;
  divisaoExibicao?: string;
  arquivoRecebido: boolean;
  nomeArquivo?: string;
  dataDetectada?: string;
  diaDetectado?: number;
  valorTotal: number;
  valorDinheiro: number;
  valorPix: number;
  valorDebito: number;
  valorCredito: number;
  valorOutros: number;
  linhasQtd: number;
  erro?: string;
}

export interface ResultadoLoteWorklab {
  statusUnidades: Record<string, StatusArquivoUnidade>;
  totalArquivos: number;
  totalReconhecidos: number;
  totalGeral: number;
  totalDinheiro: number;
  totalPix: number;
  totalDebito: number;
  totalCredito: number;
  totalOutros: number;
  dataReferencia?: string;
  anoReferencia?: number;
  mesReferencia?: number;
  itensParaGravar: FaturamentoDiarioUnidadeItem[];
  erros: string[];
}
