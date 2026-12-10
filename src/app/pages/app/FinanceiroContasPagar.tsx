import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  Barcode,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck,
  FileText,
  Filter,
  FolderArchive,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  MoreVertical,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { useSidebar } from '../../components/ui/sidebar';
import { useIsMobile } from '../../components/ui/use-mobile';
import {
  ContaPagarItem,
  MESES_NOMES,
  TIPOS_CONTA_PADRAO,
} from '../../types/contasPagar';
import {
  cadastrarNovoTipoConta,
  excluirTipoConta,
  listarContasPagar,
  salvarContasPagar,
  listarTiposConta,
  registrarArquivoNoCacheMemoria,
  obterArquivoRealDoCacheMemoria,
  obterUrlPdfDoCacheMemoria,
  formatarNomeArquivoConta,
  formatarNomeArquivoComprovante,
  obterPathOneDriveArquivosDigitais,
  verificarELimparCacheReset,
} from '../../utils/contasPagarOneDriveApi';
import {
  carregarContasPagarDoSupabase,
  obterContaPagarDoSupabase,
  salvarContaPagarNoSupabase,
  salvarLoteContasPagarNoSupabase,
  possuiContasEmSincronizacao,
  obterUltimoStatusPersistenciaNuvem,
  liquidarContaPagarNoSupabase,
  excluirContaPagarDoSupabase,
  resetarContasPagarDoSistema,
  baixarBackupLocalContas,
  obterEscopoMatrizTenant,
  uploadArquivoParaSupabaseNuvem,
  sincronizarComprovanteComDespesas,
  sincronizarTodasContasPagasComDespesas,
  obterDoCofrePermanenteBd,
  listarCofrePermanenteBd,
  restaurarContasPagasDoCofrePermanente,
} from '../../services/contasPagarSupabaseService';
import {
  financeiroListarCatalogos,
  financeiroListarTiposCatalogo,
  financeiroAdicionarTipoCatalogo,
  financeiroExcluirTipoCatalogo,
  financeiroListarRegrasImportacao,
  financeiroObterRegrasImportacaoLocal,
  FinanceiroRegraImportacao,
} from '../../utils/financeiroApi';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import { UNIDADES_OFICIAIS, deduplicarUnidades, normalizarNomeUnidade } from '../../utils/unidadesOficiais';
import { extrairDadosDoNomeArquivoConta, resolverTipoContaDeRegra } from '../../utils/contasPagarNomeParser';
import { extrairCodigoBoletoDeArquivoPdf } from '../../utils/boletoLinhaDigitavel';
import { decodificarBoletoFebraban } from '../../utils/boletoFebrabanParser';
import { encontrarRegraAplicavel } from '../../utils/financeiroImportRulesDefaults';
import {
  salvarArquivoIndexedDb,
  obterArquivoIndexedDb,
  hidratarUrlsContasComIndexedDb,
} from '../../utils/contasPagarIndexedDb';
import { BoletoDigitalView } from '../../components/BoletoDigitalView';
import {
  ModalBoletoParaPdf,
  type DadosLancamentoBoletoGerado,
} from '../../components/ModalBoletoParaPdf';

// Hook com fallback seguro caso o componente seja montado fora de um SidebarProvider (ex: testes)
function useSafeSidebar() {
  try {
    return useSidebar();
  } catch {
    return {
      open: true,
      setOpen: () => { },
      toggleSidebar: () => { },
      state: 'expanded' as const,
      isMobile: false,
      openMobile: false,
      setOpenMobile: () => { },
    };
  }
}

// Estrutura para suporte a lote de arquivos no modal Nova Conta a Pagar
export interface ItemLoteNovaConta {
  id: string;
  file: File;
  nomeArquivo: string;
  unidadeNome: string;
  tipoConta: string;
  dataVencimento: string;
  dataEmissao: string;
  valor: string;
  observacoes: string;
  detectados: string[];
  regraAplicada?: string;
}

// Chave do sessionStorage para persistir filtros durante a sessão do navegador
export const SESSION_KEY_FILTROS_CONTAS_PAGAR = 'financeiro_contas_pagar_filtros';

// Chave do sessionStorage para persistir o cache de contas carregadas durante a sessão
export const SESSION_KEY_CACHE_CONTAS_PAGAR = 'financeiro_contas_pagar_sessao_cache';

export function obterContasSessaoCache(): ContaPagarItem[] {
  verificarELimparCacheReset();
  try {
    if (typeof window !== 'undefined') {
      const raw = sessionStorage.getItem(SESSION_KEY_CACHE_CONTAS_PAGAR);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    }
  } catch {
    // fallback seguro
  }
  try {
    return listarContasPagar();
  } catch {
    return [];
  }
}

export function salvarContasSessaoCache(contas: ContaPagarItem[]): void {
  try {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(SESSION_KEY_CACHE_CONTAS_PAGAR, JSON.stringify(contas));
    }
  } catch {
    // fallback seguro
  }
}

export interface FiltrosSessionContasPagar {
  filtroAno: string;
  filtroMes: string;
  filtroUnidade: string;
  filtroTipoConta: string;
  filtroStatus: string;
  termoBusca: string;
}

export function obterFiltrosSessionContasPagar(mesPadrao: string, anoPadrao: string): FiltrosSessionContasPagar {
  try {
    const raw = typeof window !== 'undefined' ? sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_PAGAR) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        filtroAno: typeof parsed.filtroAno === 'string' ? parsed.filtroAno : anoPadrao,
        filtroMes: typeof parsed.filtroMes === 'string' ? parsed.filtroMes : mesPadrao,
        filtroUnidade: typeof parsed.filtroUnidade === 'string' ? parsed.filtroUnidade : 'todas',
        filtroTipoConta: typeof parsed.filtroTipoConta === 'string' ? parsed.filtroTipoConta : 'todos',
        filtroStatus: typeof parsed.filtroStatus === 'string' ? parsed.filtroStatus : 'todos',
        termoBusca: typeof parsed.termoBusca === 'string' ? parsed.termoBusca : '',
      };
    }
  } catch {
    // fallback seguro
  }

  return {
    filtroAno: anoPadrao,
    filtroMes: mesPadrao,
    filtroUnidade: 'todas',
    filtroTipoConta: 'todos',
    filtroStatus: 'todos',
    termoBusca: '',
  };
}

export function salvarFiltrosSessionContasPagar(filtros: Partial<FiltrosSessionContasPagar>) {
  try {
    if (typeof window !== 'undefined') {
      const existenteRaw = sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_PAGAR);
      const existente = existenteRaw ? JSON.parse(existenteRaw) : {};
      sessionStorage.setItem(
        SESSION_KEY_FILTROS_CONTAS_PAGAR,
        JSON.stringify({ ...existente, ...filtros })
      );
    }
  } catch {
    // fallback seguro
  }
}

export default function FinanceiroContasPagar() {
  const navigate = useNavigate();
  const sidebar = useSafeSidebar();
  const isMobile = useIsMobile();
  const [sheetFiltrosAberto, setSheetFiltrosAberto] = useState(false);

  // Estados principais e alternância entre Depósito (Pagamento) e Arquivos Digitais Pagos
  const [searchParams, setSearchParams] = useSearchParams();
  const abaInicial = searchParams.get('aba') === 'arquivos_digitais' ? 'arquivos_digitais' : 'deposito';
  const [abaAtiva, setAbaAtiva] = useState<'deposito' | 'arquivos_digitais'>(abaInicial);

  const alternarAba = (novaAba: 'deposito' | 'arquivos_digitais') => {
    setAbaAtiva(novaAba);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (novaAba === 'arquivos_digitais') {
          next.set('aba', 'arquivos_digitais');
        } else {
          next.delete('aba');
        }
        return next;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    const abaParam = searchParams.get('aba');
    if (abaParam === 'arquivos_digitais' && abaAtiva !== 'arquivos_digitais') {
      setAbaAtiva('arquivos_digitais');
    } else if (!abaParam && abaAtiva !== 'deposito') {
      setAbaAtiva('deposito');
    }
  }, [searchParams]);

  // Recupera contas salvas na sessão para retenção instantânea entre navegações
  const contasIniciaisSessao = useMemo(() => obterContasSessaoCache(), []);
  const [contas, setContas] = useState<ContaPagarItem[]>(contasIniciaisSessao);
  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [tiposConta, setTiposConta] = useState<string[]>(listarTiposConta());
  const [regrasImportacao, setRegrasImportacao] = useState<FinanceiroRegraImportacao[]>(() =>
    financeiroObterRegrasImportacaoLocal()
  );
  const [loading, setLoading] = useState<boolean>(contasIniciaisSessao.length === 0);
  const [sincronizandoNuvem, setSincronizandoNuvem] = useState(false);
  const [sincronizandoFundo, setSincronizandoFundo] = useState(false);
  const [sincronizandoLoteNuvem, setSincronizandoLoteNuvem] = useState(false);
  const [loteFalhasNuvem, setLoteFalhasNuvem] = useState<Array<{ conta: ContaPagarItem; file?: File | Blob; erro: string }>>([]);
  const [ultimaSincronizacao, setUltimaSincronizacao] = useState<Date>(new Date());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Notifica outras abas abertas no mesmo navegador para sincronização instantânea em 0ms
  const notificarOutrasAbas = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const canal = new BroadcastChannel('labstock_contas_pagar_sync');
        canal.postMessage({ tipo: 'ATUALIZAR_CONTAS_PAGAR', ts: Date.now() });
        canal.close();
      }
    } catch { }
  }, []);

  // Sincroniza o cache da sessão sempre que contas forem atualizadas
  useEffect(() => {
    salvarContasSessaoCache(contas);
  }, [contas]);

  // Modal Novo Tipo de Conta
  const [modalNovoTipoAberto, setModalNovoTipoAberto] = useState(false);
  const [novoTipoNome, setNovoTipoNome] = useState('');
  const [erroNovoTipo, setErroNovoTipo] = useState<string | null>(null);

  // Modal de Carregamento & Sincronização
  const [modalCarregandoAberto, setModalCarregandoAberto] = useState(false);
  const [textoCarregamento, setTextoCarregamento] = useState('Carregando lançamentos...');
  const [subtextoCarregamento, setSubtextoCarregamento] = useState<string | null>(null);

  // Filtros Ativos
  const hoje = new Date();
  const mesAtualStr = String(hoje.getMonth() + 1).padStart(2, '0');
  const anoAtualStr = String(hoje.getFullYear());
  const hojeIso = hoje.toISOString().split('T')[0];
  // Data mínima permitida para novas contas ou alterações: 1º dia do mês atual
  const dataMinimaPermitida = `${anoAtualStr}-${mesAtualStr}-01`;
  const nomeMesAtual = MESES_NOMES[mesAtualStr] || `Mês ${mesAtualStr}`;

  // Recupera filtros ativos salvos no sessionStorage (mantém ao navegar para /app/financeiro e só reseta se a página/site for fechada)
  const filtrosIniciais = useMemo(() => {
    return obterFiltrosSessionContasPagar(mesAtualStr, anoAtualStr);
  }, []);

  const [filtroAno, setFiltroAno] = useState<string>(() => filtrosIniciais.filtroAno);
  const [filtroMes, setFiltroMes] = useState<string>(() => filtrosIniciais.filtroMes);
  const [filtroUnidade, setFiltroUnidade] = useState<string>(() => filtrosIniciais.filtroUnidade);
  const [filtroTipoConta, setFiltroTipoConta] = useState<string>(() => filtrosIniciais.filtroTipoConta);
  const [filtroStatus, setFiltroStatus] = useState<string>(() => filtrosIniciais.filtroStatus);
  const [termoBusca, setTermoBusca] = useState<string>(() => filtrosIniciais.termoBusca);
  // Escopo de Vencimento: 'hoje_atrasadas' (padrão) para exibir apenas hoje e atrasadas, ou 'todas_mes'
  const [filtroEscopoVencimento, setFiltroEscopoVencimento] = useState<'hoje_atrasadas' | 'todas_mes'>('hoje_atrasadas');

  // Filtros Pendentes para o Modal de Seleção e Barra de Filtros
  const [tempFiltroAno, setTempFiltroAno] = useState<string>(() => filtrosIniciais.filtroAno);
  const [tempFiltroMes, setTempFiltroMes] = useState<string>(() => filtrosIniciais.filtroMes);
  const [tempFiltroUnidade, setTempFiltroUnidade] = useState<string>(() => filtrosIniciais.filtroUnidade);
  const [tempFiltroTipoConta, setTempFiltroTipoConta] = useState<string>(() => filtrosIniciais.filtroTipoConta);
  const [tempFiltroStatus, setTempFiltroStatus] = useState<string>(() => filtrosIniciais.filtroStatus);
  const [tempTermoBusca, setTempTermoBusca] = useState<string>(() => filtrosIniciais.termoBusca);

  // Modal Gerar PDF de Boleto (substitui o antigo Modo Dividido)
  const [modalBoletoPdfAberto, setModalBoletoPdfAberto] = useState(false);

  // Modais de Operação
  const [modalNovaContaAberto, setModalNovaContaAberto] = useState(false);
  const [modalBaixaAberto, setModalBaixaAberto] = useState(false);
  const [modalVisualizarArquivoAberto, setModalVisualizarArquivoAberto] = useState(false);
  const [modoDivididoBoletoBaixa, setModoDivididoBoletoBaixa] = useState(false);
  const [arquivoVisualizando, setArquivoVisualizando] = useState<{
    titulo: string;
    nome: string;
    pathOneDrive?: string;
    url?: string;
    webUrl?: string;
    conta?: ContaPagarItem;
  } | null>(null);

  const [contaSelecionadaBaixa, setContaSelecionadaBaixa] = useState<ContaPagarItem | null>(null);

  // Estados de Upload Real e Drag & Drop
  const [arquivoContaFile, setArquivoContaFile] = useState<File | null>(null);
  const [arquivosLote, setArquivosLote] = useState<ItemLoteNovaConta[]>([]);
  const [arquivoComprovanteFile, setArquivoComprovanteFile] = useState<File | null>(null);
  const [previewComprovanteUrl, setPreviewComprovanteUrl] = useState<string | null>(null);
  const [camposDetectadosArquivo, setCamposDetectadosArquivo] = useState<string[]>([]);
  const [isDraggingConta, setIsDraggingConta] = useState(false);
  const [isDraggingComprovante, setIsDraggingComprovante] = useState(false);
  const [isDraggingEdicaoConta, setIsDraggingEdicaoConta] = useState(false);
  const [isDraggingEdicaoComprovante, setIsDraggingEdicaoComprovante] = useState(false);
  const [salvandoConta, setSalvandoConta] = useState(false);
  const [salvandoBaixa, setSalvandoBaixa] = useState(false);

  // Formulário Nova Conta
  const [formNovaConta, setFormNovaConta] = useState(() => {
    const dataHojeIso = hoje.toISOString().split('T')[0];
    const dataMin = `${anoAtualStr}-${mesAtualStr}-01`;
    return {
      unidadeNome: 'Matriz',
      tipoConta: TIPOS_CONTA_PADRAO[0],
      dataVencimento: dataHojeIso < dataMin ? dataMin : dataHojeIso,
      dataEmissao: dataHojeIso,
      valor: '',
      observacoes: '',
      arquivoNome: '',
    };
  });

  // Estados para filtro pesquisável do Tipo de Conta no modal Nova Conta
  const [buscaTipoNovaConta, setBuscaTipoNovaConta] = useState('');
  const [dropdownTipoAberto, setDropdownTipoAberto] = useState(false);
  const [unidadeManualModificada, setUnidadeManualModificada] = useState(false);
  const [tipoManualModificado, setTipoManualModificado] = useState(false);

  // Lista de tipos de conta filtrados pela pesquisa em tempo real,
  // integrando busca por nome e pelas palavras-chave das Regras de Importação de /app/financeiro/configuracoes
  const tiposFiltradosNovaConta = useMemo(() => {
    if (!buscaTipoNovaConta.trim()) return tiposConta;
    const termo = buscaTipoNovaConta.toLowerCase().trim();

    const porNome = tiposConta.filter((t) => t.toLowerCase().includes(termo));
    const porRegra: string[] = [];

    for (const regra of regrasImportacao) {
      if (!regra.palavra_chave) continue;
      const kw = regra.palavra_chave.toLowerCase();
      if (kw.includes(termo) || termo.includes(kw)) {
        const tipoResolvido = resolverTipoContaDeRegra(regra, tiposConta);
        if (tipoResolvido && !porNome.includes(tipoResolvido) && !porRegra.includes(tipoResolvido)) {
          porRegra.push(tipoResolvido);
        }
      }
    }

    return [...porNome, ...porRegra];
  }, [tiposConta, buscaTipoNovaConta, regrasImportacao]);

  // Formulário Baixa / Comprovante
  const [formBaixa, setFormBaixa] = useState({
    dataPagamento: hoje.toISOString().split('T')[0],
    valorPago: '',
    formaPagamento: 'PIX',
    comprovanteNome: '',
    observacoes: '',
  });

  // Modal de Edição de Conta
  const [modalEditarContaAberto, setModalEditarContaAberto] = useState(false);
  const [contaEmEdicao, setContaEmEdicao] = useState<ContaPagarItem | null>(null);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [formEdicao, setFormEdicao] = useState({
    unidadeNome: '',
    tipoConta: '',
    dataVencimento: '',
    dataEmissao: '',
    valor: '',
    observacoes: '',
    dataPagamento: '',
    valorPago: '',
    formaPagamento: 'PIX',
  });
  const [arquivoEdicaoContaFile, setArquivoEdicaoContaFile] = useState<File | null>(null);
  const [arquivoEdicaoComprovanteFile, setArquivoEdicaoComprovanteFile] = useState<File | null>(null);

  // Nomes padronizados calculados dinamicamente em tempo real para prévia e salvamento
  const nomesArquivosEdicaoPreview = useMemo(() => {
    if (!contaEmEdicao) {
      return { nomeBoleto: '', nomeComprovante: '' };
    }

    const valorTexto = String(formEdicao.valor || '0').replace(/r\$\s*/gi, '').trim();
    const valorNum = parseFloat(valorTexto.replace(',', '.')) || contaEmEdicao.valor || 0;

    const valorPagoTexto = String(formEdicao.valorPago || formEdicao.valor || '0').replace(/r\$\s*/gi, '').trim();
    const valorPagoNum = parseFloat(valorPagoTexto.replace(',', '.')) || valorNum;

    const tipoConta = (formEdicao.tipoConta || contaEmEdicao.tipoConta || 'CONTA').trim();
    const unidadeNome = (formEdicao.unidadeNome || contaEmEdicao.unidadeNome || 'MATRIZ').trim();
    const dataVenc = formEdicao.dataVencimento || contaEmEdicao.dataVencimento || hoje.toISOString().split('T')[0];
    const dataPag = formEdicao.dataPagamento || contaEmEdicao.dataPagamento || dataVenc;

    const extBoleto = (
      arquivoEdicaoContaFile?.name ||
      contaEmEdicao.arquivoConta?.nome ||
      'fatura.pdf'
    ).split('.').pop() || 'pdf';

    const extComprovante = (
      arquivoEdicaoComprovanteFile?.name ||
      contaEmEdicao.arquivoComprovante?.nome ||
      'comprovante.pdf'
    ).split('.').pop() || 'pdf';

    const nomeBoleto = formatarNomeArquivoConta({
      dataVencimento: dataVenc,
      tipoConta,
      unidadeNome,
      valor: valorNum,
      extensao: extBoleto,
    });

    const nomeComprovante = formatarNomeArquivoComprovante({
      dataPagamento: dataPag,
      tipoConta,
      unidadeNome,
      valor: valorPagoNum,
      extensao: extComprovante,
    });

    return { nomeBoleto, nomeComprovante };
  }, [
    contaEmEdicao,
    formEdicao.tipoConta,
    formEdicao.unidadeNome,
    formEdicao.dataVencimento,
    formEdicao.valor,
    formEdicao.dataPagamento,
    formEdicao.valorPago,
    arquivoEdicaoContaFile,
    arquivoEdicaoComprovanteFile,
    hoje,
  ]);

  // Lança uma conta diretamente a partir do modal Gerar PDF de Boleto (FEBRABAN)
  const handleLancarBoletoPdfGerado = useCallback(
    async (dados: DadosLancamentoBoletoGerado) => {
      const { arquivoPdf, boleto, unidadeNome: unidadeRaw, tipoConta: tipoRaw, dataVencimento, valor, beneficiario, observacoes } = dados;
      const unidadeFinal = unidadeRaw.toUpperCase().includes('PATOS') ? 'Matriz' : (unidadeRaw.trim() || 'Matriz');
      const tipoFinal = tipoRaw.trim() || boleto.tipoContaSugerido || 'Fornecedores / Insumos';
      const dataVencFinal = dataVencimento || hojeIso;
      const [anoComp, mesComp] = dataVencFinal.split('-');
      const novaContaId = `cp-${crypto.randomUUID()}`;

      let urlLocalTemp = '#';
      try {
        urlLocalTemp = URL.createObjectURL(arquivoPdf);
      } catch {
        urlLocalTemp = '#';
      }

      try {
        registrarArquivoNoCacheMemoria(arquivoPdf.name, arquivoPdf);
        await salvarArquivoIndexedDb(novaContaId, 'conta', arquivoPdf);
      } catch {
        // ignora falha de cache local
      }

      const partesObs = [
        beneficiario ? `Beneficiário: ${beneficiario}` : '',
        observacoes,
        boleto.linhaDigitavelLimpa ? `LINHA: ${boleto.linhaDigitavelLimpa}` : '',
      ].filter(Boolean);

      const nova: ContaPagarItem = {
        id: novaContaId,
        matrizId: obterEscopoMatrizTenant(),
        unidadeId: `u-${unidadeFinal.toLowerCase().replace(/\s+/g, '-')}`,
        unidadeNome: unidadeFinal,
        tipoConta: tipoFinal,
        mesCompetencia: mesComp || mesAtualStr,
        anoCompetencia: anoComp || anoAtualStr,
        dataVencimento: dataVencFinal,
        dataEmissao: hojeIso,
        valor: Number(valor) || 0,
        status: 'PENDENTE',
        linhaDigitavel: boleto.linhaDigitavelLimpa,
        arquivoConta: {
          nome: arquivoPdf.name,
          url: urlLocalTemp,
          pathOneDrive: `Depósito para pagamento/${MESES_NOMES[mesComp || mesAtualStr] || mesAtualStr}/${arquivoPdf.name}`,
          tamanhoBytes: arquivoPdf.size,
          tipoMime: 'application/pdf',
        },
        observacoes: partesObs.join(' • '),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const listaLocal = listarContasPagar();
      listaLocal.unshift(nova);
      salvarContasPagar(listaLocal);
      setContas([...listaLocal]);
      notificarOutrasAbas();

      setFeedback(`Boleto em PDF de ${nova.tipoConta} (${nova.unidadeNome}) lançado em Contas a Pagar!`);
      setTimeout(() => setFeedback(null), 3500);

      void salvarContaPagarNoSupabase(nova, arquivoPdf).catch((err) => {
        console.warn('Falha ao sincronizar boleto gerado com a nuvem:', err);
      });
    },
    [anoAtualStr, hojeIso, mesAtualStr, notificarOutrasAbas]
  );

  // Limpeza de memory leak do URL blob do preview do comprovante
  useEffect(() => {
    return () => {
      if (previewComprovanteUrl && previewComprovanteUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewComprovanteUrl);
      }
    };
  }, [previewComprovanteUrl]);

  // Processar arquivo da conta/boleto vindo de upload, drag&drop ou Ctrl+V
  const processarArquivoConta = (file: File) => {
    if (!file) return;

    let fileParaUsar = file;
    if (file.name === 'image.png' || !file.name) {
      const tipoFormatado = (formNovaConta.tipoConta || 'conta').toLowerCase().replace(/[^a-z0-9]/g, '_');
      const dataStr = hoje.toISOString().split('T')[0];
      const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'application/pdf' ? 'pdf' : 'png';
      fileParaUsar = new File([file], `conta_${tipoFormatado}_${dataStr}.${ext}`, { type: file.type });
    }

    setArquivoContaFile(fileParaUsar);

    // Extração automática de Data, Unidade, Valor e Tipo a partir do nome do arquivo
    // aplicando a sistemática de palavras-chave das Regras de Importação de /app/financeiro/configuracoes
    const dadosExtraidos = extrairDadosDoNomeArquivoConta(
      fileParaUsar.name,
      unidadesNomes,
      tiposConta,
      Number(anoAtualStr),
      regrasImportacao,
      Number(mesAtualStr)
    );

    // Enriquecimento assíncrono via leitura da linha digitável FEBRABAN do próprio PDF (garante ano/vencimento oficial ex.: 2027)
    if (fileParaUsar.type === 'application/pdf' || fileParaUsar.name.toLowerCase().endsWith('.pdf')) {
      void extrairCodigoBoletoDeArquivoPdf(fileParaUsar)
        .then((extraidoPdf) => {
          if (!extraidoPdf?.codigoLimpo) return;
          const decod = decodificarBoletoFebraban(extraidoPdf.codigoLimpo);
          if (decod.valido && decod.dataVencimento && decod.dataVencimento >= dataMinimaPermitida) {
            setFormNovaConta((prev) =>
              prev.arquivoNome === fileParaUsar.name
                ? { ...prev, dataVencimento: decod.dataVencimento! }
                : prev
            );
          }
        })
        .catch(() => {});
    }

    // Se o tipo extraído for novo e ainda não constar na lista local, adiciona e sincroniza
    if (dadosExtraidos.tipoConta && !tiposConta.includes(dadosExtraidos.tipoConta)) {
      setTiposConta((prev) => [...prev, dadosExtraidos.tipoConta!]);
      cadastrarNovoTipoConta(dadosExtraidos.tipoConta);
    }

    // Se o usuário JÁ escolheu manualmente a Unidade, respeita a escolha do usuário e não sobrescreve
    const devePreencherUnidade = !unidadeManualModificada && Boolean(dadosExtraidos.unidadeNome);
    // Se o usuário JÁ escolheu manualmente o Tipo de Conta, respeita a escolha do usuário e não sobrescreve
    const devePreencherTipo = !tipoManualModificado && Boolean(dadosExtraidos.tipoConta);

    const labelTipoDetectado = dadosExtraidos.regraAplicada
      ? `Tipo de Conta (Regra: "${dadosExtraidos.regraAplicada}")`
      : 'Tipo de Conta';

    const camposPreenchidos = [
      ...(dadosExtraidos.dataVencimento ? ['Data de Vencimento'] : []),
      ...(dadosExtraidos.valor ? ['Valor'] : []),
      ...(devePreencherUnidade ? ['Unidade'] : []),
      ...(devePreencherTipo ? [labelTipoDetectado] : []),
    ];

    setCamposDetectadosArquivo(camposPreenchidos.length > 0 ? camposPreenchidos : dadosExtraidos.detectados);

    setFormNovaConta((prev) => {
      let unidNova = prev.unidadeNome;
      if (devePreencherUnidade && dadosExtraidos.unidadeNome) {
        unidNova = dadosExtraidos.unidadeNome.toUpperCase().includes('PATOS') ? 'Matriz' : dadosExtraidos.unidadeNome;
      }
      return {
        ...prev,
        arquivoNome: fileParaUsar.name,
        dataVencimento: dadosExtraidos.dataVencimento || prev.dataVencimento,
        unidadeNome: unidNova,
        tipoConta: devePreencherTipo ? (dadosExtraidos.tipoConta || prev.tipoConta) : prev.tipoConta,
        valor: dadosExtraidos.valor || prev.valor,
      };
    });

    if (dadosExtraidos.regraAplicada && devePreencherTipo) {
      setFeedback(
        `Arquivo "${fileParaUsar.name}" anexado! Tipo "${dadosExtraidos.tipoConta}" puxado automaticamente pela palavra-chave "${dadosExtraidos.regraAplicada}" de Regras de Importação.`
      );
    } else if (dadosExtraidos.detectados.length > 0) {
      setFeedback(`Arquivo "${fileParaUsar.name}" anexado! Identificado no nome: ${dadosExtraidos.detectados.join(', ')}.`);
    } else {
      setFeedback(`Arquivo "${fileParaUsar.name}" anexado com sucesso!`);
    }

    setTimeout(() => {
      setFeedback((prev) => (prev?.includes('anexado') ? null : prev));
    }, 3500);
  };

  // Processar múltiplos arquivos da conta/boleto (Upload em lote, Drag & Drop ou Ctrl+V)
  const processarArquivosConta = (files: File[]) => {
    if (!files || files.length === 0) return;

    const dataHojeIso = hoje.toISOString().split('T')[0];
    const dataVencPadrao = dataHojeIso < dataMinimaPermitida ? dataMinimaPermitida : dataHojeIso;

    // Se é exatamente 1 arquivo e atualmente não há nenhum arquivo nem lote carregado:
    if (files.length === 1 && arquivosLote.length === 0 && !arquivoContaFile) {
      processarArquivoConta(files[0]);
      return;
    }

    const listaInicial: ItemLoteNovaConta[] = [...arquivosLote];

    // Se havia 1 arquivo carregado no formulário unitário, converte para o primeiro item do lote
    if (arquivoContaFile && listaInicial.length === 0) {
      listaInicial.push({
        id: `lote-${Date.now()}-prev`,
        file: arquivoContaFile,
        nomeArquivo: arquivoContaFile.name,
        unidadeNome: formNovaConta.unidadeNome || 'Matriz',
        tipoConta: formNovaConta.tipoConta || tiposConta[0] || 'Energia',
        dataVencimento: formNovaConta.dataVencimento || dataVencPadrao,
        dataEmissao: formNovaConta.dataEmissao || dataHojeIso,
        valor: formNovaConta.valor || '',
        observacoes: formNovaConta.observacoes || '',
        detectados: [...camposDetectadosArquivo],
      });
      setArquivoContaFile(null);
    }

    // Processa os novos arquivos recebidos
    const novosItens: ItemLoteNovaConta[] = [];
    files.forEach((file, idx) => {
      let fileParaUsar = file;
      if (file.name === 'image.png' || !file.name) {
        const tipoFormatado = (formNovaConta.tipoConta || 'conta').toLowerCase().replace(/[^a-z0-9]/g, '_');
        const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'application/pdf' ? 'pdf' : 'png';
        fileParaUsar = new File([file], `conta_${tipoFormatado}_${dataHojeIso}_${Date.now()}_${idx + 1}.${ext}`, { type: file.type });
      }

      const dadosExtraidos = extrairDadosDoNomeArquivoConta(
        fileParaUsar.name,
        unidadesNomes,
        tiposConta,
        Number(anoAtualStr),
        regrasImportacao,
        Number(mesAtualStr)
      );

      if (dadosExtraidos.tipoConta && !tiposConta.includes(dadosExtraidos.tipoConta)) {
        setTiposConta((prev) => [...prev, dadosExtraidos.tipoConta!]);
        cadastrarNovoTipoConta(dadosExtraidos.tipoConta);
      }

      let unid = dadosExtraidos.unidadeNome || formNovaConta.unidadeNome || 'Matriz';
      if (unid.toUpperCase().includes('PATOS')) unid = 'Matriz';

      const tipo = dadosExtraidos.tipoConta || formNovaConta.tipoConta || tiposConta[0] || 'Energia';
      const venc = dadosExtraidos.dataVencimento || dataVencPadrao;
      const val = dadosExtraidos.valor || '';

      novosItens.push({
        id: `lote-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        file: fileParaUsar,
        nomeArquivo: fileParaUsar.name,
        unidadeNome: unid,
        tipoConta: tipo,
        dataVencimento: venc,
        dataEmissao: dataHojeIso,
        valor: val,
        observacoes: '',
        detectados: dadosExtraidos.detectados || [],
        regraAplicada: dadosExtraidos.regraAplicada,
      });
    });

    const loteCompleto = [...listaInicial, ...novosItens];
    setArquivosLote(loteCompleto);
    setArquivoContaFile(null);
    setCamposDetectadosArquivo([]);

    // Enriquecimento assíncrono dos boletos PDF do lote com o vencimento real do código de barras FEBRABAN (ex.: 2027)
    novosItens.forEach((itemLote) => {
      if (
        itemLote.file.type === 'application/pdf' ||
        itemLote.nomeArquivo.toLowerCase().endsWith('.pdf')
      ) {
        void extrairCodigoBoletoDeArquivoPdf(itemLote.file)
          .then((extraidoPdf) => {
            if (!extraidoPdf?.codigoLimpo) return;
            const decod = decodificarBoletoFebraban(extraidoPdf.codigoLimpo);
            if (decod.valido && decod.dataVencimento && decod.dataVencimento >= dataMinimaPermitida) {
              setArquivosLote((prev) =>
                prev.map((it) =>
                  it.id === itemLote.id ? { ...it, dataVencimento: decod.dataVencimento! } : it
                )
              );
            }
          })
          .catch(() => {});
      }
    });
    setFeedback(`Lote com ${loteCompleto.length} contas pronto! Confira os dados antes de cadastrar.`);
    setTimeout(() => {
      setFeedback((prev) => (prev?.includes('Lote') ? null : prev));
    }, 4000);
  };

  const atualizarItemLote = (id: string, campo: keyof ItemLoteNovaConta, valor: string) => {
    setArquivosLote((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        return { ...item, [campo]: valor };
      })
    );
  };

  const handleRemoverItemLote = (id: string) => {
    setArquivosLote((prev) => prev.filter((it) => it.id !== id));
  };

  const handleLimparLote = () => {
    setArquivosLote([]);
    setArquivoContaFile(null);
    setCamposDetectadosArquivo([]);
  };

  const totalLote = useMemo(() => {
    return arquivosLote.reduce((acc, item) => {
      let valorTexto = String(item.valor || '').replace(/r\$\s*/gi, '').trim();
      if (valorTexto.includes(',') && valorTexto.includes('.')) {
        valorTexto = valorTexto.replace(/\./g, '').replace(',', '.');
      } else if (valorTexto.includes(',')) {
        valorTexto = valorTexto.replace(',', '.');
      }
      const num = parseFloat(valorTexto);
      return acc + (isNaN(num) ? 0 : num);
    }, 0);
  }, [arquivosLote]);

  // Processar arquivo de comprovante vindo de upload, drag&drop ou Ctrl+V
  const processarArquivoComprovante = (file: File) => {
    if (!file) return;

    // Se o arquivo tiver nome genérico ("image.png"), dá nome amigável com base na conta
    let fileParaUsar = file;
    if (file.name === 'image.png' || !file.name) {
      const contaRef = contaSelecionadaBaixa || arquivoVisualizando?.conta;
      const tipoFormatado = (contaRef?.tipoConta || 'pagamento').toLowerCase().replace(/[^a-z0-9]/g, '_');
      const dataStr = hoje.toISOString().split('T')[0];
      const ext = file.type === 'image/jpeg' ? 'jpg' : file.type === 'application/pdf' ? 'pdf' : 'png';
      fileParaUsar = new File([file], `comprovante_${tipoFormatado}_${dataStr}.${ext}`, { type: file.type });
    }

    setArquivoComprovanteFile(fileParaUsar);
    setFormBaixa((prev) => ({ ...prev, comprovanteNome: fileParaUsar.name }));

    // Gera preview visual e URL blob imediata para imagem e documento
    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(fileParaUsar);
      setPreviewComprovanteUrl(previewUrl);

      // Registra no cache de memória global
      const idRef = contaSelecionadaBaixa?.id || arquivoVisualizando?.conta?.id;
      if (idRef) {
        registrarArquivoNoCacheMemoria(idRef, 'comprovante', previewUrl, fileParaUsar);
      }
      registrarArquivoNoCacheMemoria(fileParaUsar.name, 'comprovante', previewUrl, fileParaUsar);
    } catch {
      // continua
    }

    setFeedback(`Comprovante "${fileParaUsar.name}" anexado com sucesso!`);
    setTimeout(() => {
      setFeedback((prev) => (prev?.includes('anexado com sucesso') ? null : prev));
    }, 2500);
  };

  // Escuta global de Paste (Ctrl + V) para capturar print/imagem copiada no WhatsApp Web
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      // Se o modal de Nova Conta estiver aberto, captura imagem ou arquivo colado (inclusive múltiplos)
      if (modalNovaContaAberto) {
        const items = e.clipboardData?.items;
        if (!items) return;

        const filesColados: File[] = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.indexOf('image') !== -1 || item.kind === 'file') {
            const file = item.getAsFile();
            if (file) {
              filesColados.push(file);
            }
          }
        }
        if (filesColados.length > 0) {
          e.preventDefault();
          processarArquivosConta(filesColados);
        }
        return;
      }

      // Processa se o modal de baixa OU o modo lado a lado estiverem abertos
      if (!modalBaixaAberto && !modoDivididoBoletoBaixa) return;

      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.indexOf('image') !== -1 || item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            processarArquivoComprovante(file);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [modalNovaContaAberto, modalBaixaAberto, modoDivididoBoletoBaixa, contaSelecionadaBaixa, arquivoVisualizando, formNovaConta.tipoConta, arquivosLote]);

  // Sincroniza tipos de conta com o catálogo oficial em /app/financeiro/configuracoes (chave "tipo")
  const sincronizarTiposCatalogoOficial = useCallback(async () => {
    try {
      let listaTipos: string[] = [];
      try {
        const catalogos = await financeiroListarCatalogos();
        if (Array.isArray(catalogos?.tipo) && catalogos.tipo.length > 0) {
          listaTipos = catalogos.tipo;
        }
      } catch { }

      if (listaTipos.length === 0) {
        try {
          const tiposDiretos = await financeiroListarTiposCatalogo();
          if (Array.isArray(tiposDiretos) && tiposDiretos.length > 0) {
            listaTipos = tiposDiretos;
          }
        } catch { }
      }

      if (listaTipos.length > 0) {
        const tiposFormatados = Array.from(
          new Set(listaTipos.map((t) => String(t || '').trim()).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        if (tiposFormatados.length > 0) {
          setTiposConta(tiposFormatados);
          setFormNovaConta((prev) => {
            // Se já houver um tipo de conta selecionado no formulário, preserva a escolha do usuário
            if (prev.tipoConta && prev.tipoConta.trim().length > 0) {
              return prev;
            }
            return { ...prev, tipoConta: tiposFormatados[0] || '' };
          });
        }
      }
    } catch {
      // mantém os tipos carregados previamente
    }
  }, []);

  // Sincroniza catálogo de tipos imediatamente ao montar
  useEffect(() => {
    void sincronizarTiposCatalogoOficial();
  }, [sincronizarTiposCatalogoOficial]);

  // Carregar e sincronizar dados com o Supabase de forma paralela e fluida
  useEffect(() => {
    let ativo = true;

    const carregar = async () => {
      try {
        const [resultadoContas, resultadoUnidades, resultadoRegras] = await Promise.allSettled([
          carregarContasPagarDoSupabase(),
          listarUnidades(),
          financeiroListarRegrasImportacao(),
        ]);

        if (!ativo) return;

        if (resultadoRegras.status === 'fulfilled' && Array.isArray(resultadoRegras.value)) {
          setRegrasImportacao(resultadoRegras.value);
        }

        if (resultadoContas.status === 'fulfilled' && Array.isArray(resultadoContas.value)) {
          const contasHidratadas = await hidratarUrlsContasComIndexedDb(resultadoContas.value);
          setContas(contasHidratadas);
          salvarContasSessaoCache(contasHidratadas);
        }

        if (resultadoUnidades.status === 'fulfilled' && Array.isArray(resultadoUnidades.value)) {
          const listaUnidades = resultadoUnidades.value;
          setUnidades(listaUnidades);
          if (listaUnidades.length > 0 && !formNovaConta.unidadeNome) {
            setFormNovaConta((prev) => ({ ...prev, unidadeNome: listaUnidades[0].nome }));
          }
        }

        // Sincroniza tipos de conta com o catálogo oficial
        await sincronizarTiposCatalogoOficial();
      } catch (e: any) {
        setErro(e?.message || 'Erro ao carregar contas a pagar.');
      } finally {
        if (ativo) {
          setLoading(false);
        }
      }
    };

    void carregar();

    return () => {
      ativo = false;
    };
  }, []);

  // Ao abrir o modal Nova Conta a Pagar, recarrega as regras de importação de /app/financeiro/configuracoes
  useEffect(() => {
    if (modalNovaContaAberto) {
      void financeiroListarRegrasImportacao()
        .then((regras) => {
          if (Array.isArray(regras)) {
            setRegrasImportacao(regras);
          }
        })
        .catch(() => { });
    }
  }, [modalNovaContaAberto]);

  // Sincronização silenciosa em segundo plano com a nuvem Supabase
  const sincronizarSilenciosoComNuvem = useCallback(async () => {
    // Não interfere se o usuário estiver ativamente com modais de preenchimento abertos
    // ou enquanto um lote/conta estiver sendo enviado para a nuvem (evita sobrescrever contas em upload)
    if (
      modalNovaContaAberto ||
      modalEditarContaAberto ||
      modalBaixaAberto ||
      sincronizandoLoteNuvem ||
      possuiContasEmSincronizacao()
    ) {
      return;
    }

    try {
      setSincronizandoFundo(true);
      const resultado = await carregarContasPagarDoSupabase();
      if (Array.isArray(resultado)) {
        if (resultado.length === 0) {
          setContas((prevContas) => {
            if (prevContas.length > 0) {
              salvarContasSessaoCache([]);
              return [];
            }
            return prevContas;
          });
        } else {
          const hid = await hidratarUrlsContasComIndexedDb(resultado);
          setContas((prevContas) => {
            const mudouQuantidade = prevContas.length !== hid.length;
            let mudouConteudo = false;
            if (!mudouQuantidade) {
              const mapNovo = new Map(hid.map((r) => [r.id, r]));
              for (const c of prevContas) {
                const novo = mapNovo.get(c.id);
                if (
                  !novo ||
                  novo.status !== c.status ||
                  novo.updatedAt !== c.updatedAt ||
                  novo.valorPago !== c.valorPago ||
                  novo.dataPagamento !== c.dataPagamento ||
                  novo.arquivoComprovante?.nome !== c.arquivoComprovante?.nome ||
                  novo.arquivoConta?.nome !== c.arquivoConta?.nome
                ) {
                  mudouConteudo = true;
                  break;
                }
              }
            }

            if (mudouQuantidade || mudouConteudo) {
              salvarContasSessaoCache(hid);
              return hid;
            }
            return prevContas;
          });
        }
        setUltimaSincronizacao(new Date());
      }
    } catch {
      // background sync silencioso
    } finally {
      setSincronizandoFundo(false);
    }
  }, [modalNovaContaAberto, modalEditarContaAberto, modalBaixaAberto, sincronizandoLoteNuvem]);

  // Loop de auto-atualização periódica (a cada 5 segundos), no foco da janela e cross-tab via BroadcastChannel
  useEffect(() => {
    let ativo = true;

    // 1. Polling contínuo a cada 5 segundos
    const timer = setInterval(() => {
      if (ativo && typeof document !== 'undefined' && !document.hidden) {
        void sincronizarSilenciosoComNuvem();
      }
    }, 5000);

    // 2. Atualização imediata ao focar na janela ou alternar para a aba
    const handleFocusOuVisivel = () => {
      if (ativo && typeof document !== 'undefined' && !document.hidden) {
        void sincronizarSilenciosoComNuvem();
      }
    };

    window.addEventListener('focus', handleFocusOuVisivel);
    document.addEventListener('visibilitychange', handleFocusOuVisivel);

    // 3. BroadcastChannel para sincronização instantânea entre abas no mesmo PC
    let canal: BroadcastChannel | null = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        canal = new BroadcastChannel('labstock_contas_pagar_sync');
        canal.onmessage = (event) => {
          if (event.data?.tipo === 'ATUALIZAR_CONTAS_PAGAR' && ativo) {
            void sincronizarSilenciosoComNuvem();
          }
        };
      }
    } catch { }

    return () => {
      ativo = false;
      clearInterval(timer);
      window.removeEventListener('focus', handleFocusOuVisivel);
      document.removeEventListener('visibilitychange', handleFocusOuVisivel);
      try {
        canal?.close();
      } catch { }
    };
  }, [sincronizarSilenciosoComNuvem]);

  // Limpar automaticamente mensagens de feedback rápidas após 1,5 segundos (exclusão, backup, novo tipo de conta)
  useEffect(() => {
    if (
      feedback === 'Lançamento removido com sucesso da nuvem e do dispositivo.' ||
      feedback?.startsWith('Backup gerado com sucesso!') ||
      feedback?.startsWith('Novo tipo de conta "') ||
      feedback?.startsWith('Tipo de conta "')
    ) {
      const timer = setTimeout(() => {
        setFeedback(null);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

  const unidadesNomes = useMemo(() => {
    const nomes = new Set<string>();
    // 1. Unidades oficiais da rede (20 unidades oficiais estritas)
    UNIDADES_OFICIAIS.forEach((u) => nomes.add(u));
    // 2. Unidades cadastradas no sistema
    unidades.forEach((u) => {
      const norm = normalizarNomeUnidade(u.nome);
      if (norm) nomes.add(norm);
      else if (u.nome?.trim()) nomes.add(u.nome.trim());
    });
    // 3. Unidades presentes nos lançamentos já existentes
    contas.forEach((c) => {
      const norm = normalizarNomeUnidade(c.unidadeNome);
      if (norm) nomes.add(norm);
      else if (c.unidadeNome?.trim()) nomes.add(c.unidadeNome.trim());
    });
    // 4. Preserva seleção atual do formulário (normalizada)
    if (formNovaConta.unidadeNome?.trim()) {
      const norm = normalizarNomeUnidade(formNovaConta.unidadeNome);
      nomes.add(norm || formNovaConta.unidadeNome.trim());
    }
    if (formEdicao.unidadeNome?.trim()) {
      const norm = normalizarNomeUnidade(formEdicao.unidadeNome);
      nomes.add(norm || formEdicao.unidadeNome.trim());
    }

    // Unidade Patos não existe: qualquer referência a Patos é a Matriz
    Array.from(nomes).forEach((n) => {
      if (n.toUpperCase().includes('PATOS')) {
        nomes.delete(n);
      }
    });
    nomes.add('Matriz');

    return Array.from(nomes).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [unidades, contas, formNovaConta.unidadeNome, formEdicao.unidadeNome]);

  // Persistir filtros no sessionStorage sempre que forem alterados
  useEffect(() => {
    salvarFiltrosSessionContasPagar({
      filtroAno,
      filtroMes,
      filtroUnidade,
      filtroTipoConta,
      filtroStatus,
      termoBusca,
    });
  }, [filtroAno, filtroMes, filtroUnidade, filtroTipoConta, filtroStatus, termoBusca]);

  // Verifica se o usuário selecionou algum dos filtros
  const temFiltroAtivo = useMemo(() => {
    return (
      filtroAno !== 'todos' ||
      filtroMes !== 'todos' ||
      filtroUnidade !== 'todas' ||
      filtroTipoConta !== 'todos' ||
      filtroStatus !== 'todos' ||
      termoBusca.trim().length > 0
    );
  }, [filtroAno, filtroMes, filtroUnidade, filtroTipoConta, filtroStatus, termoBusca]);

  // Contagem para o alternador "Pagar Hoje & Atrasadas" vs "Todas do Mês"
  const contagemVencimentos = useMemo(() => {
    const hojeIso = hoje.toISOString().split('T')[0];
    const contasPendentesBase = contas.filter((c) => {
      if (c.status === 'PAGO') return false;
      if (filtroAno !== 'todos' && c.anoCompetencia !== filtroAno) return false;
      if (filtroMes !== 'todos' && c.mesCompetencia !== filtroMes) return false;
      if (filtroUnidade !== 'todas' && c.unidadeNome !== filtroUnidade) return false;
      if (filtroTipoConta !== 'todos' && c.tipoConta !== filtroTipoConta) return false;
      return true;
    });

    const hojeEAtrasadas = contasPendentesBase.filter((c) => c.dataVencimento <= hojeIso).length;
    const futuras = contasPendentesBase.filter((c) => c.dataVencimento > hojeIso).length;

    return {
      hojeEAtrasadas,
      futuras,
      total: contasPendentesBase.length,
    };
  }, [contas, filtroAno, filtroMes, filtroUnidade, filtroTipoConta, hoje]);

  // Lista filtrada para a aba "Depósito para Pagamento" e "Arquivos Digitais Pagos"
  // Regra: as contas e comprovantes só aparecem se o usuário selecionar algum filtro
  const contasDepositoFiltradas = useMemo(() => {
    if (!temFiltroAtivo) {
      try {
        return listarContasPagar();
      } catch {
        return [];
      }
    }

    const hojeIso = hoje.toISOString().split('T')[0];

    return contas
      .filter((c) => {
        // Na aba Depósito, listamos contas com status PENDENTE ou VENCIDO (ou todas se selecionado)
        if (abaAtiva === 'deposito' && c.status === 'PAGO') return false;
        if (abaAtiva === 'arquivos_digitais' && c.status !== 'PAGO') return false;

        // REGRA DE VISUALIZAÇÃO:
        // Na aba Depósito, exibe apenas contas para pagar hoje ou atrasadas por padrão.
        // Se o usuário selecionar 'todas_mes', exibe todas do mês.
        if (abaAtiva === 'deposito' && filtroEscopoVencimento === 'hoje_atrasadas') {
          if (c.dataVencimento > hojeIso) return false;
        }

        if (filtroAno !== 'todos' && c.anoCompetencia !== filtroAno) return false;
        if (filtroMes !== 'todos' && c.mesCompetencia !== filtroMes) return false;
        if (filtroUnidade !== 'todas' && c.unidadeNome !== filtroUnidade) return false;
        if (filtroTipoConta !== 'todos' && c.tipoConta !== filtroTipoConta) return false;
        if (abaAtiva === 'deposito' && filtroStatus !== 'todos' && c.status !== filtroStatus) return false;

        if (termoBusca.trim()) {
          const t = termoBusca.toLowerCase();
          const matchUnidade = c.unidadeNome.toLowerCase().includes(t);
          const matchTipo = c.tipoConta.toLowerCase().includes(t);
          const matchArquivo = c.arquivoConta.nome.toLowerCase().includes(t);
          if (!matchUnidade && !matchTipo && !matchArquivo) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Organização rigorosa da menor data para a maior data
        const dataA = (abaAtiva === 'arquivos_digitais' && a.dataPagamento) ? a.dataPagamento : a.dataVencimento;
        const dataB = (abaAtiva === 'arquivos_digitais' && b.dataPagamento) ? b.dataPagamento : b.dataVencimento;
        const comp = dataA.localeCompare(dataB);
        if (comp !== 0) return comp;
        return a.valor - b.valor;
      });
  }, [contas, abaAtiva, filtroAno, filtroMes, filtroUnidade, filtroTipoConta, filtroStatus, termoBusca, temFiltroAtivo, filtroEscopoVencimento, hoje]);

  // KPIs
  const kpis = useMemo(() => {
    const totalPendente = contas
      .filter((c) => c.status === 'PENDENTE')
      .reduce((acc, c) => acc + c.valor, 0);

    const totalPago = contas
      .filter((c) => c.status === 'PAGO')
      .reduce((acc, c) => acc + (c.valorPago || c.valor), 0);

    const totalGeralMes = contas
      .filter((c) => (filtroMes === 'todos' || c.mesCompetencia === filtroMes) && (filtroAno === 'todos' || c.anoCompetencia === filtroAno))
      .reduce((acc, c) => acc + c.valor, 0);

    const qtdPendentes = contas.filter((c) => c.status === 'PENDENTE').length;
    const qtdPagas = contas.filter((c) => c.status === 'PAGO').length;

    return { totalPendente, totalPago, totalGeralMes, qtdPendentes, qtdPagas };
  }, [contas, filtroMes, filtroAno]);

  // Formatar Moeda
  const formatMoney = (val?: number) => {
    return (val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  // Abrir Modal de Cadastro de Nova Conta com validação de data inicial
  const handleAbrirNovaConta = () => {
    setErro(null);
    setIsDraggingConta(false);
    setCamposDetectadosArquivo([]);
    setBuscaTipoNovaConta('');
    setDropdownTipoAberto(false);
    setUnidadeManualModificada(false);
    setTipoManualModificado(false);
    setArquivosLote([]);
    setArquivoContaFile(null);
    const dataHojeIso = hoje.toISOString().split('T')[0];
    const dataVencPadrao = dataHojeIso < dataMinimaPermitida ? dataMinimaPermitida : dataHojeIso;
    setFormNovaConta((prev) => {
      const uNome = (!prev.unidadeNome || prev.unidadeNome.toUpperCase().includes('PATOS')) ? 'Matriz' : prev.unidadeNome;
      return {
        ...prev,
        unidadeNome: uNome,
        dataVencimento: prev.dataVencimento < dataMinimaPermitida ? dataVencPadrao : prev.dataVencimento,
      };
    });
    void sincronizarTiposCatalogoOficial();
    setModalNovaContaAberto(true);
  };

  // Cadastrar nova conta (Individual ou Lote com múltiplos PDFs) com Salvamento Otimista Instantâneo
  const handleCadastrarConta = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // CENÁRIO 1: CADASTRO EM LOTE (Múltiplos PDFs)
      if (arquivosLote.length > 0) {
        // Validação completa de cada boleto do lote
        for (const item of arquivosLote) {
          if (!item.unidadeNome) {
            setErro(`Selecione a unidade da conta para o arquivo "${item.nomeArquivo}".`);
            return;
          }
          if (!item.dataVencimento) {
            setErro(`Informe a data de vencimento para o arquivo "${item.nomeArquivo}".`);
            return;
          }
          if (item.dataVencimento < dataMinimaPermitida) {
            const partes = item.dataVencimento.split('-');
            const mesVenc = partes[1] || '01';
            const anoVenc = partes[0] || anoAtualStr;
            const nomeMesVenc = MESES_NOMES[mesVenc] || `Mês ${mesVenc}`;
            setErro(
              `O arquivo "${item.nomeArquivo}" está com vencimento anterior ao permitido (${nomeMesVenc}/${anoVenc}). Só é permitido lançar contas do mês atual (${nomeMesAtual}/${anoAtualStr}) em diante.`
            );
            return;
          }
          let valorTexto = String(item.valor || '').replace(/r\$\s*/gi, '').trim();
          if (valorTexto.includes(',') && valorTexto.includes('.')) {
            valorTexto = valorTexto.replace(/\./g, '').replace(',', '.');
          } else if (valorTexto.includes(',')) {
            valorTexto = valorTexto.replace(',', '.');
          }
          const valorNum = parseFloat(valorTexto);
          if (isNaN(valorNum) || valorNum <= 0) {
            setErro(`Informe um valor numérico válido para o arquivo "${item.nomeArquivo}".`);
            return;
          }
        }

        const loteParaSalvar = arquivosLote.map((item) => {
          let valorTexto = String(item.valor || '').replace(/r\$\s*/gi, '').trim();
          if (valorTexto.includes(',') && valorTexto.includes('.')) {
            valorTexto = valorTexto.replace(/\./g, '').replace(',', '.');
          } else if (valorTexto.includes(',')) {
            valorTexto = valorTexto.replace(',', '.');
          }
          const valorNum = parseFloat(valorTexto) || 0;

          let urlLocalTemp = '#';
          if (item.file && typeof window !== 'undefined' && window.URL?.createObjectURL) {
            try {
              urlLocalTemp = URL.createObjectURL(item.file);
            } catch {
              urlLocalTemp = '#';
            }
          }

          const rawUnidade = item.unidadeNome.trim();
          const unidadeFinal = rawUnidade.toUpperCase().includes('PATOS') ? 'Matriz' : (rawUnidade || 'Matriz');
          const tipoFinal = item.tipoConta.trim();
          const mesComp = item.dataVencimento.split('-')[1] || '01';
          const anoComp = item.dataVencimento.split('-')[0] || anoAtualStr;
          const nomeMesVenc = MESES_NOMES[mesComp] || mesComp;

          const novaId = `cp-${crypto.randomUUID()}`;
          const novaConta: ContaPagarItem = {
            id: novaId,
            matrizId: obterEscopoMatrizTenant(),
            unidadeId: `u-${unidadeFinal.toLowerCase().replace(/\s+/g, '-')}`,
            unidadeNome: unidadeFinal,
            tipoConta: tipoFinal,
            mesCompetencia: mesComp,
            anoCompetencia: anoComp,
            dataVencimento: item.dataVencimento,
            dataEmissao: item.dataEmissao || hoje.toISOString().split('T')[0],
            valor: valorNum,
            status: 'PENDENTE',
            arquivoConta: {
              nome: item.nomeArquivo,
              url: urlLocalTemp,
              pathOneDrive: `Depósito para pagamento/${nomeMesVenc}/${item.nomeArquivo}`,
              tamanhoBytes: item.file.size,
            },
            observacoes: item.observacoes,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

          return { conta: novaConta, file: item.file };
        });

        // 1. SALVAMENTO OTIMISTA IMEDIATO NO LOCALSTORAGE: Zero espera
        const listaLocal = listarContasPagar();
        listaLocal.unshift(...loteParaSalvar.map((x) => x.conta));
        salvarContasPagar(listaLocal);
        setContas([...listaLocal]);

        const qtdLote = loteParaSalvar.length;
        setModalNovaContaAberto(false);
        setArquivosLote([]);
        setArquivoContaFile(null);
        setFeedback(`Lote de ${qtdLote} contas cadastradas com sucesso no Depósito para Pagamento!`);
        notificarOutrasAbas();

        // 2. SINCRONIZAÇÃO CONTROLADA EM FILA (2 por vez) COM O SUPABASE — evita sobrecarga/522 e race condition
        setSincronizandoLoteNuvem(true);
        setLoteFalhasNuvem([]);
        void salvarLoteContasPagarNoSupabase(loteParaSalvar, {
          concorrencia: 2,
          salvarItemFn: (c, f) => salvarContaPagarNoSupabase(c, f),
          onProgresso: ({ concluidas, total }) => {
            if (concluidas < total) {
              setFeedback(`Enviando lote para a nuvem Supabase: ${concluidas} de ${total} conta(s)...`);
            }
          },
        })
          .then((resultado) => {
            setContas(listarContasPagar());
            notificarOutrasAbas();
            if (resultado.falhas.length === 0) {
              setFeedback(`${resultado.salvasNuvem} de ${qtdLote} contas salvas com segurança na nuvem Supabase!`);
            } else {
              setLoteFalhasNuvem(resultado.falhas);
              setErro(
                `${resultado.falhas.length} de ${resultado.total} conta(s) não confirmaram salvamento na nuvem (${resultado.salvasNuvem} salvas). Elas seguem salvas localmente — clique em "Reenviar pendentes".`
              );
            }
          })
          .catch((syncErr) => {
            console.warn('Sincronização em lote no Supabase falhou, mantida localmente:', syncErr);
            setErro('Falha ao enviar o lote para a nuvem Supabase. As contas foram mantidas localmente.');
          })
          .finally(() => {
            setSincronizandoLoteNuvem(false);
          });

        return;
      }

      // CENÁRIO 2: CADASTRO INDIVIDUAL (1 CONTA)
      if (!formNovaConta.unidadeNome) {
        setErro('Selecione a unidade da conta.');
        return;
      }
      if (!formNovaConta.dataVencimento) {
        setErro('Informe a data de vencimento da conta.');
        return;
      }
      // Regra: Só pode colocar conta do mês atual em diante
      if (formNovaConta.dataVencimento < dataMinimaPermitida) {
        const partes = formNovaConta.dataVencimento.split('-');
        const mesVenc = partes[1] || '01';
        const anoVenc = partes[0] || anoAtualStr;
        const nomeMesVenc = MESES_NOMES[mesVenc] || `Mês ${mesVenc}`;
        setErro(
          `Não é permitido cadastrar contas de meses anteriores (${nomeMesVenc}/${anoVenc}). Só é permitido cadastrar contas do mês atual (${nomeMesAtual}/${anoAtualStr}) em diante.`
        );
        return;
      }
      let valorTexto = String(formNovaConta.valor || '').replace(/r\$\s*/gi, '').trim();
      if (valorTexto.includes(',') && valorTexto.includes('.')) {
        valorTexto = valorTexto.replace(/\./g, '').replace(',', '.');
      } else if (valorTexto.includes(',')) {
        valorTexto = valorTexto.replace(',', '.');
      }
      const valorNum = parseFloat(valorTexto);
      if (isNaN(valorNum) || valorNum <= 0) {
        setErro('Informe um valor válido para a conta.');
        return;
      }

      const nomeArq = arquivoContaFile?.name || formNovaConta.arquivoNome.trim() || 'fatura_documento.pdf';
      const arquivoParaUpload = arquivoContaFile;

      // URL local temporária para permitir visualização imediata sem esperar upload
      let urlLocalTemp = '#';
      if (arquivoParaUpload && typeof window !== 'undefined' && window.URL?.createObjectURL) {
        try {
          urlLocalTemp = URL.createObjectURL(arquivoParaUpload);
        } catch {
          urlLocalTemp = '#';
        }
      }

      const rawUnidade = formNovaConta.unidadeNome.trim();
      const unidadeFinal = rawUnidade.toUpperCase().includes('PATOS') ? 'Matriz' : (rawUnidade || 'Matriz');
      const tipoFinal = formNovaConta.tipoConta.trim();

      const novaContaId = `cp-${crypto.randomUUID()}`;
      const nova: ContaPagarItem = {
        id: novaContaId,
        matrizId: obterEscopoMatrizTenant(),
        unidadeId: `u-${unidadeFinal.toLowerCase().replace(/\s+/g, '-')}`,
        unidadeNome: unidadeFinal,
        tipoConta: tipoFinal,
        mesCompetencia: formNovaConta.dataVencimento.split('-')[1] || '01',
        anoCompetencia: formNovaConta.dataVencimento.split('-')[0] || '2026',
        dataVencimento: formNovaConta.dataVencimento,
        dataEmissao: formNovaConta.dataEmissao,
        valor: valorNum,
        status: 'PENDENTE',
        arquivoConta: {
          nome: nomeArq,
          url: urlLocalTemp,
          pathOneDrive: `Depósito para pagamento/${MESES_NOMES[formNovaConta.dataVencimento.split('-')[1] || '01'] || '01'}/${nomeArq}`,
          tamanhoBytes: arquivoParaUpload?.size || 154200,
        },
        observacoes: formNovaConta.observacoes,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // 1. SALVAMENTO OTIMISTA IMEDIATO: Zero tempo de espera na interface
      const listaLocal = listarContasPagar();
      listaLocal.unshift(nova);
      salvarContasPagar(listaLocal);
      setContas([...listaLocal]);

      // Fecha modal e limpa form IMEDIATAMENTE
      setModalNovaContaAberto(false);
      setArquivoContaFile(null);
      setUnidadeManualModificada(false);
      setTipoManualModificado(false);
      const dataHojeIso = hoje.toISOString().split('T')[0];
      const dataVencPadrao = dataHojeIso < dataMinimaPermitida ? dataMinimaPermitida : dataHojeIso;
      setFormNovaConta({
        unidadeNome: 'Matriz',
        tipoConta: tiposConta[0] || TIPOS_CONTA_PADRAO[0],
        dataVencimento: dataVencPadrao,
        dataEmissao: dataHojeIso,
        valor: '',
        observacoes: '',
        arquivoNome: '',
      });

      // Feedback imediato
      setFeedback(`Conta de ${nova.tipoConta} (${nova.unidadeNome}) cadastrada com sucesso!`);
      notificarOutrasAbas();

      // 2. SINCRONIZAÇÃO EM SEGUNDO PLANO (Background upload seguro para a nuvem)
      salvarContaPagarNoSupabase(nova, arquivoParaUpload || undefined)
        .then((contaSalvaNaNuvem) => {
          setContas(listarContasPagar());
          notificarOutrasAbas();
          const statusReal = obterUltimoStatusPersistenciaNuvem(contaSalvaNaNuvem.id);
          if (statusReal && !statusReal.salvoNaNuvem) {
            setLoteFalhasNuvem((prev) => [
              ...prev.filter((x) => x.conta.id !== contaSalvaNaNuvem.id),
              {
                conta: contaSalvaNaNuvem,
                file: arquivoParaUpload || undefined,
                erro: statusReal.erroNuvem || 'Falha na nuvem',
              },
            ]);
            setErro(
              `Conta de ${contaSalvaNaNuvem.tipoConta} salva localmente, mas a nuvem Supabase retornou erro (${statusReal.erroNuvem || 'timeout'}). Clique em "Reenviar pendentes".`
            );
            return;
          }
          setFeedback(`Conta de ${contaSalvaNaNuvem.tipoConta} (${contaSalvaNaNuvem.unidadeNome}) salva na nuvem Supabase com segurança!`);
        })
        .catch((syncErr) => {
          console.warn('Sincronização em segundo plano da conta falhou, mantida localmente:', syncErr);
        });
    } catch (err: any) {
      setErro(err?.message || 'Erro ao cadastrar conta.');
    }
  };

  // Cadastrar Novo Tipo de Conta (sincronizado com /app/financeiro/configuracoes)
  const handleCadastrarNovoTipoConta = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroNovoTipo(null);
    const nomeLimpo = novoTipoNome.trim();
    if (!nomeLimpo) {
      setErroNovoTipo('Informe o nome do novo tipo de conta.');
      return;
    }

    try {
      const listaAtualizada = await financeiroAdicionarTipoCatalogo(nomeLimpo);
      setTiposConta(listaAtualizada);
      setFiltroTipoConta(nomeLimpo);
      setTipoManualModificado(true);
      setFormNovaConta((prev) => ({ ...prev, tipoConta: nomeLimpo }));
      setFeedback(`Novo tipo de conta "${nomeLimpo}" cadastrado com sucesso!`);
      setTimeout(() => {
        setFeedback((prev) => (prev?.includes(nomeLimpo) ? null : prev));
      }, 1500);
      setNovoTipoNome('');
      setModalNovoTipoAberto(false);
    } catch {
      const listaAtualizada = cadastrarNovoTipoConta(nomeLimpo);
      setTiposConta(listaAtualizada);
      setFiltroTipoConta(nomeLimpo);
      setTipoManualModificado(true);
      setFormNovaConta((prev) => ({ ...prev, tipoConta: nomeLimpo }));
      setFeedback(`Novo tipo de conta "${nomeLimpo}" cadastrado com sucesso!`);
      setTimeout(() => {
        setFeedback((prev) => (prev?.includes(nomeLimpo) ? null : prev));
      }, 1500);
      setNovoTipoNome('');
      setModalNovoTipoAberto(false);
    }
  };

  // Excluir Tipo de Conta (sincronizado com /app/financeiro/configuracoes)
  const handleExcluirTipoConta = async (tipo: string) => {
    const ok = window.confirm(`Deseja realmente excluir o tipo de conta "${tipo}"?`);
    if (!ok) return;

    try {
      const listaAtualizada = await financeiroExcluirTipoCatalogo(tipo);
      setTiposConta(listaAtualizada);
      if (filtroTipoConta.toLowerCase() === tipo.toLowerCase()) {
        setFiltroTipoConta('TODOS');
      }
      if (formNovaConta.tipoConta.toLowerCase() === tipo.toLowerCase()) {
        setFormNovaConta((prev) => ({ ...prev, tipoConta: listaAtualizada[0] || '' }));
      }
      setFeedback(`Tipo de conta "${tipo}" removido com sucesso!`);
      setTimeout(() => {
        setFeedback((prev) => (prev?.includes(tipo) ? null : prev));
      }, 1500);
    } catch {
      const listaAtualizada = excluirTipoConta(tipo);
      setTiposConta(listaAtualizada);
      if (filtroTipoConta.toLowerCase() === tipo.toLowerCase()) {
        setFiltroTipoConta('TODOS');
      }
      if (formNovaConta.tipoConta.toLowerCase() === tipo.toLowerCase()) {
        setFormNovaConta((prev) => ({ ...prev, tipoConta: listaAtualizada[0] || '' }));
      }
      setFeedback(`Tipo de conta "${tipo}" removido com sucesso!`);
      setTimeout(() => {
        setFeedback((prev) => (prev?.includes(tipo) ? null : prev));
      }, 1500);
    }
  };

  // Preparar dados de baixa para uma conta selecionada
  const handlePrepararBaixaParaConta = (conta: ContaPagarItem) => {
    setContaSelecionadaBaixa(conta);
    setArquivoComprovanteFile(null);
    if (previewComprovanteUrl && previewComprovanteUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewComprovanteUrl);
    }
    setPreviewComprovanteUrl(null);
    setFormBaixa({
      dataPagamento: hoje.toISOString().split('T')[0],
      valorPago: String(conta.valor),
      formaPagamento: 'PIX',
      comprovanteNome: `comprovante_${conta.tipoConta.toLowerCase().replace(/[^a-z0-9]/g, '_')}.pdf`,
      observacoes: '',
    });
  };

  // Abrir Modal de Baixa tradicional
  const handleAbrirBaixa = (conta: ContaPagarItem) => {
    handlePrepararBaixaParaConta(conta);
    setModalBaixaAberto(true);
  };

  // Confirmar Liquidação / Enviar para Arquivos Digitais
  const handleConfirmarBaixa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contaSelecionadaBaixa) return;

    try {
      const valorPagoNum = parseFloat(formBaixa.valorPago.replace(',', '.'));
      if (isNaN(valorPagoNum) || valorPagoNum <= 0) {
        setErro('Informe um valor pago válido.');
        return;
      }

      const contaRef = contaSelecionadaBaixa;
      const fileComprovante = arquivoComprovanteFile;
      const nomeComprovante = fileComprovante?.name || formBaixa.comprovanteNome || 'comprovante_pagamento.pdf';

      // 1. Gera URL de acesso imediata e confiável para o comprovante
      let urlComprovanteImediata = previewComprovanteUrl || '#';
      if (fileComprovante && (!urlComprovanteImediata || urlComprovanteImediata === '#')) {
        try {
          urlComprovanteImediata = URL.createObjectURL(fileComprovante);
        } catch { }
      }

      // Registra o comprovante no cache em memória imediatamente indexado
      if (fileComprovante) {
        registrarArquivoNoCacheMemoria(contaRef.id, 'comprovante', urlComprovanteImediata, fileComprovante);
        registrarArquivoNoCacheMemoria(nomeComprovante, 'comprovante', urlComprovanteImediata, fileComprovante);
      }

      // 2. Monta o item liquidado de forma otimista imediata (0ms)
      const agora = new Date().toISOString();
      const mesPag = formBaixa.dataPagamento.split('-')[1] || contaRef.mesCompetencia;
      const anoPag = formBaixa.dataPagamento.split('-')[0] || contaRef.anoCompetencia;
      const pathDestino = `Arquivos Digitais ${anoPag}/${MESES_NOMES[mesPag] || mesPag}/${contaRef.unidadeNome.toUpperCase()}/${contaRef.tipoConta.toUpperCase()}`;

      const contaLiquidadaOtimista: ContaPagarItem = {
        ...contaRef,
        status: 'PAGO',
        dataPagamento: formBaixa.dataPagamento,
        valorPago: valorPagoNum,
        formaPagamento: formBaixa.formaPagamento,
        observacoes: formBaixa.observacoes || contaRef.observacoes,
        arquivoConta: {
          ...contaRef.arquivoConta,
          pathOneDrive: `${pathDestino}/${contaRef.arquivoConta.nome}`,
        },
        arquivoComprovante: {
          nome: nomeComprovante,
          url: urlComprovanteImediata,
          pathOneDrive: `${pathDestino}/${nomeComprovante}`,
          tamanhoBytes: fileComprovante?.size || 98000,
          tipoMime: fileComprovante?.type || 'application/pdf',
        },
        updatedAt: agora,
      };

      // Salva localmente de forma instantânea
      const listaAtual = listarContasPagar();
      const idxLocal = listaAtual.findIndex((c) => c.id === contaLiquidadaOtimista.id);
      if (idxLocal !== -1) {
        listaAtual[idxLocal] = contaLiquidadaOtimista;
      } else {
        listaAtual.unshift(contaLiquidadaOtimista);
      }
      salvarContasPagar(listaAtual);
      setContas(listarContasPagar());

      // 3. Fecha os modais e dá feedback na mesma hora
      setFeedback(`Baixa confirmada! Comprovante arquivado com sucesso.`);
      notificarOutrasAbas();
      setModalBaixaAberto(false);
      setModalVisualizarArquivoAberto(false);
      setModoDivididoBoletoBaixa(false);
      setContaSelecionadaBaixa(null);
      setArquivoComprovanteFile(null);
      setPreviewComprovanteUrl(null);

      // 4. Sincroniza em segundo plano na nuvem Supabase sem travar a UI
      liquidarContaPagarNoSupabase(
        {
          contaId: contaRef.id,
          dataPagamento: formBaixa.dataPagamento,
          valorPago: valorPagoNum,
          formaPagamento: formBaixa.formaPagamento,
          comprovanteNome: nomeComprovante,
          observacoes: formBaixa.observacoes,
        },
        fileComprovante || undefined
      )
        .then(() => {
          setContas(listarContasPagar());
          notificarOutrasAbas();
        })
        .catch((cloudErr) => {
          console.warn('Persistência em nuvem rodando com backup local ativo:', cloudErr);
        });
    } catch (err: any) {
      setErro(err?.message || 'Erro ao liquidar conta.');
    }
  };

  // Abrir Modal de Edição
  const handleAbrirEdicao = (conta: ContaPagarItem) => {
    setErro(null);
    setContaEmEdicao(conta);
    setArquivoEdicaoContaFile(null);
    setArquivoEdicaoComprovanteFile(null);
    setFormEdicao({
      unidadeNome: conta.unidadeNome,
      tipoConta: conta.tipoConta,
      dataVencimento: conta.dataVencimento,
      dataEmissao: conta.dataEmissao || conta.dataVencimento,
      valor: String(conta.valor),
      observacoes: conta.observacoes || '',
      dataPagamento: conta.dataPagamento || hoje.toISOString().split('T')[0],
      valorPago: conta.valorPago ? String(conta.valorPago) : String(conta.valor),
      formaPagamento: conta.formaPagamento || 'PIX',
    });
    setModalEditarContaAberto(true);
  };

  // Salvar Edição da Conta
  const handleSalvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contaEmEdicao) return;

    try {
      if (!formEdicao.unidadeNome) {
        setErro('Selecione a unidade da conta.');
        return;
      }
      if (!formEdicao.dataVencimento) {
        setErro('Informe a data de vencimento da conta.');
        return;
      }
      // Regra: Não pode colocar/alterar data de vencimento para meses anteriores
      if (formEdicao.dataVencimento < dataMinimaPermitida) {
        const partes = formEdicao.dataVencimento.split('-');
        const mesVenc = partes[1] || '01';
        const anoVenc = partes[0] || anoAtualStr;
        const nomeMesVenc = MESES_NOMES[mesVenc] || `Mês ${mesVenc}`;
        setErro(
          `Não é permitido colocar contas com vencimento em meses anteriores (${nomeMesVenc}/${anoVenc}). Só é permitido alterar para datas do mês atual (${nomeMesAtual}/${anoAtualStr}) em diante.`
        );
        return;
      }
      const valorNum = parseFloat(formEdicao.valor.replace(',', '.'));
      if (isNaN(valorNum) || valorNum <= 0) {
        setErro('Informe um valor válido para a conta.');
        return;
      }

      setSalvandoEdicao(true);

      const mesComp = formEdicao.dataVencimento.split('-')[1] || contaEmEdicao.mesCompetencia;
      const anoComp = formEdicao.dataVencimento.split('-')[0] || contaEmEdicao.anoCompetencia;
      const mesCompNome = MESES_NOMES[mesComp] || mesComp;

      const novoNomeBoleto = nomesArquivosEdicaoPreview.nomeBoleto || (contaEmEdicao.arquivoConta?.nome ?? '');
      const novoNomeComprovante = nomesArquivosEdicaoPreview.nomeComprovante || (contaEmEdicao.arquivoComprovante?.nome ?? '');

      const contaAtualizada: ContaPagarItem = {
        ...contaEmEdicao,
        unidadeId: `u-${formEdicao.unidadeNome.toLowerCase().replace(/\s+/g, '-')}`,
        unidadeNome: formEdicao.unidadeNome,
        tipoConta: formEdicao.tipoConta,
        mesCompetencia: mesComp,
        anoCompetencia: anoComp,
        dataVencimento: formEdicao.dataVencimento,
        dataEmissao: formEdicao.dataEmissao,
        valor: valorNum,
        observacoes: formEdicao.observacoes,
        updatedAt: new Date().toISOString(),
      };

      // Se houver substituição do arquivo de boleto ou renomeação do boleto existente
      if (arquivoEdicaoContaFile) {
        const nomeArq = novoNomeBoleto || arquivoEdicaoContaFile.name;
        const uploadRes = await uploadArquivoParaSupabaseNuvem(
          `contas_pagar/deposito/${mesComp}/${nomeArq}`,
          arquivoEdicaoContaFile
        );
        const pathBoleto = contaAtualizada.status === 'PAGO'
          ? `${obterPathOneDriveArquivosDigitais({ ano: anoComp, mes: mesComp, unidadeNome: contaAtualizada.unidadeNome, tipoConta: contaAtualizada.tipoConta })}/${nomeArq}`
          : `Depósito para pagamento/${mesCompNome}/${nomeArq}`;

        contaAtualizada.arquivoConta = {
          nome: nomeArq,
          url: uploadRes.url,
          pathOneDrive: pathBoleto,
          tamanhoBytes: uploadRes.tamanhoBytes,
        };
        registrarArquivoNoCacheMemoria(contaAtualizada.id, 'conta', uploadRes.url, arquivoEdicaoContaFile);
        registrarArquivoNoCacheMemoria(nomeArq, 'conta', uploadRes.url, arquivoEdicaoContaFile);
      } else if (contaAtualizada.arquivoConta && novoNomeBoleto) {
        // Mantém o boleto existente, mas renomeia e reclassifica pasta para o novo tipo/unidade/dados
        const urlExistente = contaAtualizada.arquivoConta.url;
        const blobExistente =
          obterArquivoRealDoCacheMemoria(contaEmEdicao.id, 'conta') ||
          obterArquivoRealDoCacheMemoria(contaEmEdicao.arquivoConta.nome);

        const pathBoleto = contaAtualizada.status === 'PAGO'
          ? `${obterPathOneDriveArquivosDigitais({ ano: anoComp, mes: mesComp, unidadeNome: contaAtualizada.unidadeNome, tipoConta: contaAtualizada.tipoConta })}/${novoNomeBoleto}`
          : `Depósito para pagamento/${mesCompNome}/${novoNomeBoleto}`;

        contaAtualizada.arquivoConta = {
          ...contaAtualizada.arquivoConta,
          nome: novoNomeBoleto,
          pathOneDrive: pathBoleto,
        };

        if (urlExistente) {
          registrarArquivoNoCacheMemoria(contaAtualizada.id, 'conta', urlExistente, blobExistente);
          registrarArquivoNoCacheMemoria(novoNomeBoleto, 'conta', urlExistente, blobExistente);
        }
      }

      // Se a conta já estiver paga e usuário alterou quitação ou tipo de conta
      if (contaAtualizada.status === 'PAGO') {
        const valorPagoNum = parseFloat(formEdicao.valorPago.replace(',', '.'));
        if (!isNaN(valorPagoNum) && valorPagoNum > 0) {
          contaAtualizada.valorPago = valorPagoNum;
        }
        if (formEdicao.dataPagamento) {
          contaAtualizada.dataPagamento = formEdicao.dataPagamento;
        }
        if (formEdicao.formaPagamento) {
          contaAtualizada.formaPagamento = formEdicao.formaPagamento;
        }

        // Se substituiu o comprovante ou renomeia o comprovante existente para a nova categoria
        if (arquivoEdicaoComprovanteFile) {
          const nomeComp = novoNomeComprovante || arquivoEdicaoComprovanteFile.name;
          const uploadComp = await uploadArquivoParaSupabaseNuvem(
            `contas_pagar/arquivos_digitais/${anoComp}/${mesComp}/${nomeComp}`,
            arquivoEdicaoComprovanteFile
          );
          const pathOneDriveComp = `${obterPathOneDriveArquivosDigitais({ ano: anoComp, mes: mesComp, unidadeNome: contaAtualizada.unidadeNome, tipoConta: contaAtualizada.tipoConta })}/${nomeComp}`;
          contaAtualizada.arquivoComprovante = {
            nome: nomeComp,
            url: uploadComp.url,
            pathOneDrive: pathOneDriveComp,
            tamanhoBytes: uploadComp.tamanhoBytes,
          };
          registrarArquivoNoCacheMemoria(contaAtualizada.id, 'comprovante', uploadComp.url, arquivoEdicaoComprovanteFile);
          registrarArquivoNoCacheMemoria(nomeComp, 'comprovante', uploadComp.url, arquivoEdicaoComprovanteFile);
        } else if (contaAtualizada.arquivoComprovante && novoNomeComprovante) {
          // Mantém o comprovante existente, mas renomeia e reclassifica caminho para o novo tipo/unidade/dados
          const urlCompExistente = contaAtualizada.arquivoComprovante.url;
          const blobCompExistente =
            obterArquivoRealDoCacheMemoria(contaEmEdicao.id, 'comprovante') ||
            obterArquivoRealDoCacheMemoria(contaEmEdicao.arquivoComprovante.nome);

          const pathOneDriveComp = `${obterPathOneDriveArquivosDigitais({ ano: anoComp, mes: mesComp, unidadeNome: contaAtualizada.unidadeNome, tipoConta: contaAtualizada.tipoConta })}/${novoNomeComprovante}`;

          contaAtualizada.arquivoComprovante = {
            ...contaAtualizada.arquivoComprovante,
            nome: novoNomeComprovante,
            pathOneDrive: pathOneDriveComp,
          };

          if (urlCompExistente) {
            registrarArquivoNoCacheMemoria(contaAtualizada.id, 'comprovante', urlCompExistente, blobCompExistente);
            registrarArquivoNoCacheMemoria(novoNomeComprovante, 'comprovante', urlCompExistente, blobCompExistente);
          }
        }
      }

      await salvarContaPagarNoSupabase(contaAtualizada);

      // Sincronizar com /app/financeiro/despesas apenas se a despesa já foi conferida e cadastrada (despesaId)
      if (contaAtualizada.status === 'PAGO' && contaAtualizada.arquivoComprovante && contaAtualizada.despesaId) {
        try {
          await sincronizarComprovanteComDespesas(contaAtualizada);
        } catch (despErr) {
          console.warn('Falha ao atualizar despesa na edição:', despErr);
        }
      }

      setContas(listarContasPagar());
      notificarOutrasAbas();
      setFeedback(`Conta de ${contaAtualizada.tipoConta} (${contaAtualizada.unidadeNome}) atualizada com sucesso na nuvem!`);
      setModalEditarContaAberto(false);
      setContaEmEdicao(null);
      setArquivoEdicaoContaFile(null);
      setArquivoEdicaoComprovanteFile(null);
    } catch (err: any) {
      setErro(err?.message || 'Erro ao atualizar conta.');
    } finally {
      setSalvandoEdicao(false);
    }
  };

  // Aplicar Filtros com Abertura do Modal de Carregamento Ultra Rápido
  const handleAplicarFiltrosComCarregamento = async (opcoes?: {
    ano?: string;
    mes?: string;
    unidade?: string;
    tipoConta?: string;
    status?: string;
    busca?: string;
  }) => {
    const fAno = opcoes?.ano ?? tempFiltroAno;
    const fMes = opcoes?.mes ?? tempFiltroMes;
    const fUnidade = opcoes?.unidade ?? tempFiltroUnidade;
    const fTipo = opcoes?.tipoConta ?? tempFiltroTipoConta;
    const fStatus = opcoes?.status ?? tempFiltroStatus;
    const fBusca = opcoes?.busca ?? tempTermoBusca;

    // Prepara e abre o modal de carregamento
    const mesNome = fMes !== 'todos' ? (MESES_NOMES[fMes] || `Mês ${fMes}`) : 'Todos os Meses';
    const anoNome = fAno !== 'todos' ? fAno : 'Todos os Anos';
    setTextoCarregamento(`Filtrando por ${mesNome} / ${anoNome}`);
    setSubtextoCarregamento(
      fUnidade !== 'todas'
        ? `Unidade: ${fUnidade}`
        : 'Aplicando filtros selecionados...'
    );
    setModalCarregandoAberto(true);

    try {
      // Se não houver contas na memória, aproveita o cache local ou busca da nuvem
      if (contas.length === 0) {
        const contasLocais = listarContasPagar();
        if (contasLocais.length > 0) {
          setContas(contasLocais);
        } else {
          const listaAtualizada = await carregarContasPagarDoSupabase();
          setContas(listaAtualizada);
        }
      }

      // Aplica os filtros ativos
      setFiltroAno(fAno);
      setFiltroMes(fMes);
      setFiltroUnidade(fUnidade);
      setFiltroTipoConta(fTipo);
      setFiltroStatus(fStatus);
      setTermoBusca(fBusca);

      // Sincroniza também os estados temporários
      setTempFiltroAno(fAno);
      setTempFiltroMes(fMes);
      setTempFiltroUnidade(fUnidade);
      setTempFiltroTipoConta(fTipo);
      setTempFiltroStatus(fStatus);
      setTempTermoBusca(fBusca);

      // Salva imediatamente no sessionStorage para garantir integridade
      salvarFiltrosSessionContasPagar({
        filtroAno: fAno,
        filtroMes: fMes,
        filtroUnidade: fUnidade,
        filtroTipoConta: fTipo,
        filtroStatus: fStatus,
        termoBusca: fBusca,
      });

      // Transição visual ultra rápida e fluida de apenas 60ms
      await new Promise((resolve) => setTimeout(resolve, 60));
    } catch (err: any) {
      setErro(err?.message || 'Erro ao carregar e filtrar contas.');
    } finally {
      setModalCarregandoAberto(false);
    }
  };

  // Sincronizar com Supabase
  const handleSincronizarNuvem = async () => {
    try {
      setSincronizandoNuvem(true);
      setTextoCarregamento('Sincronizando com a Nuvem Supabase');
      setSubtextoCarregamento('Atualizando contas e arquivos digitais...');
      setModalCarregandoAberto(true);
      const lista = await carregarContasPagarDoSupabase();
      setContas(lista);
      setFeedback(`Sincronização concluída! ${lista.length} registros atualizados da nuvem Supabase.`);
      setTimeout(() => setFeedback(null), 2500);
      await new Promise((resolve) => setTimeout(resolve, 150));
    } catch (err: any) {
      setErro(err?.message || 'Falha ao sincronizar com a nuvem.');
    } finally {
      setSincronizandoNuvem(false);
      setModalCarregandoAberto(false);
    }
  };

  // Baixar Backup Local Completo
  const handleBaixarBackup = () => {
    baixarBackupLocalContas(contas);
    const msg = `Backup gerado com sucesso! Cópia de segurança com ${contas.length} contas exportada para o seu computador.`;
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 1500);
  };

  // Resetar Contas a Pagar do Módulo
  const handleResetarContas = async () => {
    if (confirm('ATENÇÃO: Deseja realmente resetar todas as contas a pagar, PDFs e fotos deste módulo? Essa ação limpará os registros da nuvem e dos computadores para você recadastrar do zero.')) {
      setLoading(true);
      await resetarContasPagarDoSistema();
      setContas([]);
      salvarContasSessaoCache([]);
      notificarOutrasAbas();
      setLoading(false);
      setFeedback('Módulo de Contas a Pagar resetado com sucesso! Pronto para novos cadastros sincronizados.');
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  // Restaurar Contas Pagas e Comprovantes do Cofre Permanente do BD
  const handleRestaurarDoCofre = async () => {
    try {
      setTextoCarregamento('Consultando Cofre Permanente no BD');
      setSubtextoCarregamento('Recuperando arquivos e comprovantes garantidos...');
      setModalCarregandoAberto(true);
      const res = await restaurarContasPagasDoCofrePermanente();
      setContas(listarContasPagar());
      notificarOutrasAbas();
      setFeedback(`Cofre Permanente no BD: ${res.totalRestauradas} conta(s) pagas e comprovantes sincronizados!`);
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setErro(err?.message || 'Falha ao consultar cofre permanente no BD.');
    } finally {
      setModalCarregandoAberto(false);
    }
  };

  // Excluir Conta
  const handleExcluir = async (contaId: string) => {
    if (confirm('Deseja realmente remover este lançamento de conta a pagar?')) {
      await excluirContaPagarDoSupabase(contaId);
      const listaAtualizada = listarContasPagar();
      setContas(listaAtualizada);
      salvarContasSessaoCache(listaAtualizada);
      notificarOutrasAbas();
      setFeedback('Lançamento removido com sucesso da nuvem e do dispositivo.');
      setTimeout(() => {
        setFeedback((prev) => (prev === 'Lançamento removido com sucesso da nuvem e do dispositivo.' ? null : prev));
      }, 1500);
    }
  };

  // Sincronizar Despesa Individual com /app/financeiro/despesas
  const handleSincronizarDespesaIndividual = async (conta: ContaPagarItem) => {
    try {
      setFeedback(`Sincronizando conta de ${conta.tipoConta} com /app/financeiro/despesas...`);
      const res = await sincronizarComprovanteComDespesas(conta);
      if (res.ok) {
        setContas(listarContasPagar());
        setFeedback(`Despesa #${res.despesaId} sincronizada com sucesso em /app/financeiro/despesas!`);
      } else {
        setErro(res.motivo || 'Não foi possível sincronizar com despesas.');
      }
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setErro(err?.message || 'Erro ao sincronizar despesa.');
    }
  };

  // Sincronizar Todas as Contas Pagas com /app/financeiro/despesas em Lote
  const [sincronizandoDespesasLote, setSincronizandoDespesasLote] = useState(false);
  const handleSincronizarTodasComDespesas = async () => {
    try {
      setSincronizandoDespesasLote(true);
      setFeedback('Sincronizando todas as contas pagas com /app/financeiro/despesas...');
      const res = await sincronizarTodasContasPagasComDespesas();
      setContas(listarContasPagar());
      setFeedback(`Sincronização concluída! ${res.sincronizadas} de ${res.totalPagas} comprovante(s) integrados em Despesas.`);
      setTimeout(() => setFeedback(null), 3500);
    } catch (err: any) {
      setErro(err?.message || 'Falha ao sincronizar contas com despesas.');
    } finally {
      setSincronizandoDespesasLote(false);
    }
  };

  // Visualizar Arquivo com busca sob demanda do Supabase caso a URL não esteja local
  const [carregandoPdfVisualizacao, setCarregandoPdfVisualizacao] = useState(false);

  const handleVisualizarArquivo = async (
    titulo: string,
    nome: string,
    pathOneDrive?: string,
    url?: string,
    webUrl?: string,
    contaId?: string,
    ehComprovante?: boolean,
    contaObj?: ContaPagarItem,
    abrirModoLadoALado?: boolean
  ) => {
    const deveAbrirLadoALado = Boolean(
      abrirModoLadoALado || (contaObj && contaObj.status === 'PENDENTE' && !ehComprovante)
    );

    if (deveAbrirLadoALado && contaObj) {
      handlePrepararBaixaParaConta(contaObj);
      setModoDivididoBoletoBaixa(true);
    } else {
      setModoDivididoBoletoBaixa(false);
    }

    const tipo = ehComprovante ? 'comprovante' : 'conta';

    // 1. Tenta PRIMEIRO o IndexedDB permanente (solução definitiva para retenção após F5 sem limite de 5MB)
    if (contaId) {
      try {
        const arqDb = await obterArquivoIndexedDb(contaId, tipo);
        if (arqDb?.blob) {
          const urlFresco = URL.createObjectURL(arqDb.blob);
          registrarArquivoNoCacheMemoria(contaId, tipo, urlFresco, arqDb.blob);
          setArquivoVisualizando({ titulo, nome, pathOneDrive, url: urlFresco, webUrl, conta: contaObj });
          setModalVisualizarArquivoAberto(true);
          return;
        }
      } catch (errDb) {
        console.warn('Erro ao consultar IndexedDB:', errDb);
      }
    }

    // 2. Tenta o arquivo real mantido no cache de memória da sessão
    const arqReal =
      (contaId ? obterArquivoRealDoCacheMemoria(contaId, tipo) : undefined) ||
      obterArquivoRealDoCacheMemoria(nome);
    if (arqReal) {
      try {
        const novaUrlBlob = URL.createObjectURL(arqReal);
        if (contaId) {
          registrarArquivoNoCacheMemoria(contaId, tipo, novaUrlBlob, arqReal);
          void salvarArquivoIndexedDb(contaId, tipo, arqReal, nome).catch(() => { });
        }
        setArquivoVisualizando({ titulo, nome, pathOneDrive, url: novaUrlBlob, webUrl, conta: contaObj });
        setModalVisualizarArquivoAberto(true);
        return;
      } catch { }
    }

    // 3. Se a URL for um link HTTP da nuvem (Supabase Storage / CDN) ou DataURL
    const isUrlRemotaOuData = (u?: string) =>
      Boolean(u && u !== '#' && !u.startsWith('#') && (u.startsWith('http://') || u.startsWith('https://') || u.startsWith('data:')));

    if (isUrlRemotaOuData(url)) {
      setArquivoVisualizando({ titulo, nome, pathOneDrive, url, webUrl, conta: contaObj });
      setModalVisualizarArquivoAberto(true);
      return;
    }

    // 4. Se a URL for blob: e NÃO temos o arquivo no IndexedDB, testa se o blob ainda existe nesta sessão
    if (url && url.startsWith('blob:')) {
      try {
        const checkRes = await fetch(url).catch(() => null);
        if (checkRes && checkRes.ok) {
          setArquivoVisualizando({ titulo, nome, pathOneDrive, url, webUrl, conta: contaObj });
          setModalVisualizarArquivoAberto(true);
          return;
        }
      } catch { }
    }

    // 5. Se o arquivo não está localmente, busca no Cofre Permanente no Banco de Dados Supabase
    setArquivoVisualizando({ titulo, nome, pathOneDrive, url: undefined, webUrl, conta: contaObj });
    setModalVisualizarArquivoAberto(true);
    setCarregandoPdfVisualizacao(true);

    try {
      if (contaId) {
        // Tenta primeiro no Cofre Permanente no BD (garantido e imutável para todos os PCs)
        const docCofre = await obterDoCofrePermanenteBd(contaId, tipo);
        if (docCofre?.conteudoDataUrl) {
          setArquivoVisualizando((prev) => (prev ? { ...prev, url: docCofre.conteudoDataUrl } : null));
          setCarregandoPdfVisualizacao(false);
          return;
        }

        const contaCompleta = await obterContaPagarDoSupabase(contaId);
        const urlEncontrada = ehComprovante
          ? contaCompleta?.arquivoComprovante?.url
          : contaCompleta?.arquivoConta?.url;

        if (isUrlRemotaOuData(urlEncontrada)) {
          setArquivoVisualizando((prev) => (prev ? { ...prev, url: urlEncontrada } : null));

          // Atualiza em memória para os próximos cliques serem instantâneos
          setContas((prevList) =>
            prevList.map((c) => {
              if (c.id !== contaId) return c;
              if (ehComprovante && c.arquivoComprovante) {
                return {
                  ...c,
                  arquivoComprovante: { ...c.arquivoComprovante, url: urlEncontrada },
                };
              }
              return {
                ...c,
                arquivoConta: { ...c.arquivoConta, url: urlEncontrada },
              };
            })
          );
          return;
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar documento do Cofre Permanente do BD:', e);
    } finally {
      setCarregandoPdfVisualizacao(false);
    }
  };

  // Abrir documento em nova aba com compatibilidade total para Chromium/Brave/Firefox (renderização instantânea sem depender de F5)
  const handleAbrirEmNovaAba = (url?: string, nomeArquivo?: string) => {
    if (!url || url === '#') return;

    try {
      if (url.startsWith('data:')) {
        const partes = url.split(',');
        const mimeMatch = partes[0].match(/:(.*?);/);
        const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
        const bstr = atob(partes[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const blob = new Blob([u8arr], { type: mime });
        const blobUrl = URL.createObjectURL(blob);

        const novaAba = window.open(blobUrl, '_blank');
        if (!novaAba) {
          const a = document.createElement('a');
          a.href = blobUrl;
          a.target = '_blank';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
        return;
      }

      // Para URLs blob: ou HTTP, abre diretamente sem noopener/noreferrer para o navegador exibir o PDF/imagem instantaneamente
      const novaAba = window.open(url, '_blank');
      if (!novaAba) {
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (err) {
      console.error('Erro ao abrir documento em nova aba:', err);
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  // Baixar documento em arquivo real
  const handleBaixarArquivoVisualizando = (url?: string, nomeArquivo?: string) => {
    if (!url || url === '#') return;

    try {
      if (url.startsWith('data:')) {
        const partes = url.split(',');
        const mimeMatch = partes[0].match(/:(.*?);/);
        const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
        const bstr = atob(partes[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const blob = new Blob([u8arr], { type: mime });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = nomeArquivo || 'documento.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
        return;
      }

      const a = document.createElement('a');
      a.href = url;
      a.download = nomeArquivo || 'documento.pdf';
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error('Erro ao baixar documento:', err);
    }
  };

  // Renderização da Dropzone e Pastezone de Comprovante (reutilizada no Modal 2 e no Modal 3)
  // Otimizado para máxima legibilidade, clareza e acessibilidade (Persona: 60 anos estudado)
  const renderAreaUploadComprovante = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-1 flex-wrap">
        <label className="block text-xs sm:text-sm font-bold text-gray-800">
          Arquivo do Comprovante de Pagamento *
        </label>
        <span className="text-[11px] font-semibold text-emerald-900 bg-emerald-100 px-2.5 py-1 rounded-full flex items-center gap-1.5 border border-emerald-300 shadow-2xs shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
          Ctrl + V direto do WhatsApp
        </span>
      </div>

      {arquivoComprovanteFile ? (
        <div className="p-3.5 rounded-2xl border-2 border-emerald-400 bg-emerald-50 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 overflow-hidden">
            {previewComprovanteUrl ? (
              <img
                src={previewComprovanteUrl}
                alt="Prévia do comprovante"
                className="w-14 h-14 rounded-xl object-cover border-2 border-emerald-300 bg-white shrink-0 shadow-xs"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                <FileCheck className="w-6 h-6" />
              </div>
            )}
            <div className="truncate">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-emerald-950 truncate">{arquivoComprovanteFile.name}</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-600 text-white shrink-0 shadow-2xs">
                  ✓ Anexado
                </span>
              </div>
              <p className="text-xs text-emerald-800 font-medium mt-0.5">
                {(arquivoComprovanteFile.size / 1024).toFixed(1)} KB • Pronto para confirmar e arquivar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setArquivoComprovanteFile(null);
              if (previewComprovanteUrl && previewComprovanteUrl.startsWith('blob:')) {
                URL.revokeObjectURL(previewComprovanteUrl);
              }
              setPreviewComprovanteUrl(null);
            }}
            className="text-gray-500 hover:text-red-700 p-2 rounded-xl hover:bg-red-50 border border-transparent hover:border-red-200 transition cursor-pointer shrink-0"
            title="Trocar ou remover este arquivo"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      ) : (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingComprovante(true);
          }}
          onDragLeave={() => setIsDraggingComprovante(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingComprovante(false);
            const file = e.dataTransfer.files?.[0];
            if (file) processarArquivoComprovante(file);
          }}
          className={`flex flex-col items-center justify-center p-5 border-2 border-dashed rounded-2xl cursor-pointer transition text-center ${isDraggingComprovante
            ? 'border-emerald-600 bg-emerald-100 scale-[1.01]'
            : 'border-emerald-400 bg-emerald-50/60 hover:bg-emerald-100/50 hover:border-emerald-600'
            }`}
        >
          <div className="p-3 rounded-2xl bg-emerald-600 text-white mb-2 shadow-xs">
            <Upload className="w-6 h-6" />
          </div>
          <span className="text-sm font-extrabold text-gray-900">
            Clique aqui para escolher o arquivo no computador
          </span>
          <span className="text-xs text-emerald-800 font-semibold mt-1">
            Copie no WhatsApp e aperte <kbd className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-950 text-xs font-mono font-bold shadow-2xs">Ctrl + V</kbd>
          </span>
          <span className="text-[11px] text-gray-600 mt-0.5">
            ou arraste o arquivo do comprovante para cá (PDF ou Foto)
          </span>
          <input
            type="file"
            accept=".pdf,image/*"
            data-testid="input-comprovante-baixa"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) processarArquivoComprovante(file);
            }}
            className="hidden"
          />
        </label>
      )}
    </div>
  );

  // Reanexar e persistir arquivo diretamente pelo modal de visualização (garantindo retenção no IndexedDB + Nuvem)
  const handleReanexarArquivoVisualizando = async (file: File) => {
    if (!arquivoVisualizando?.conta || !file) return;
    const conta = arquivoVisualizando.conta;
    const ehComprovante = arquivoVisualizando.titulo.toLowerCase().includes('comprovante');
    const tipo = ehComprovante ? 'comprovante' : 'conta';

    try {
      setCarregandoPdfVisualizacao(true);
      const novaUrl = URL.createObjectURL(file);

      // 1. Salva no IndexedDB imediatamente
      await salvarArquivoIndexedDb(conta.id, tipo, file, file.name);
      registrarArquivoNoCacheMemoria(conta.id, tipo, novaUrl, file);

      // 2. Atualiza a conta
      const contaAtualizada: ContaPagarItem = { ...conta };
      if (ehComprovante) {
        contaAtualizada.arquivoComprovante = {
          nome: file.name,
          url: novaUrl,
          pathOneDrive: conta.arquivoComprovante?.pathOneDrive || `Arquivos Digitais/${file.name}`,
          tamanhoBytes: file.size,
          tipoMime: file.type || 'application/pdf',
        };
      } else {
        contaAtualizada.arquivoConta = {
          nome: file.name,
          url: novaUrl,
          pathOneDrive: conta.arquivoConta?.pathOneDrive || `Depósito para pagamento/${file.name}`,
          tamanhoBytes: file.size,
          tipoMime: file.type || 'application/pdf',
        };
      }

      await salvarContaPagarNoSupabase(contaAtualizada, file);
      setContas(listarContasPagar());
      notificarOutrasAbas();

      // 3. Atualiza a visualização atual
      setArquivoVisualizando((prev) => prev ? { ...prev, url: novaUrl, nome: file.name, conta: contaAtualizada } : null);
      setFeedback(`Arquivo "${file.name}" anexado e salvo com sucesso permanente no IndexedDB e na Nuvem!`);
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setErro(err?.message || 'Falha ao salvar o novo arquivo.');
    } finally {
      setCarregandoPdfVisualizacao(false);
    }
  };

  const handleSalvarLinhaDigitavel = async (
    contaId: string,
    linha: string,
    silencioso = false
  ) => {
    try {
      const contaAlvo = contas.find((c) => c.id === contaId) || arquivoVisualizando?.conta;
      if (!contaAlvo) return;
      if (contaAlvo.linhaDigitavel === linha) return;
      const obsAtual = contaAlvo.observacoes || '';
      const novaObs = obsAtual.includes('LINHA:')
        ? obsAtual.replace(/LINHA:\s*[0-9\s.-]+/, `LINHA: ${linha}`)
        : `${obsAtual} LINHA: ${linha}`.trim();
      const contaAtualizada: ContaPagarItem = {
        ...contaAlvo,
        linhaDigitavel: linha,
        observacoes: novaObs,
      };
      await salvarContaPagarNoSupabase(contaAtualizada);
      setContas(listarContasPagar());
      notificarOutrasAbas();
      setArquivoVisualizando((prev) => (prev ? { ...prev, conta: contaAtualizada } : null));
      if (!silencioso) {
        setFeedback('Linha digitável real salva com sucesso!');
        setTimeout(() => setFeedback(null), 2500);
      }
    } catch (e) {
      console.warn('Erro ao salvar linha digitável:', e);
    }
  };

  // Renderização do Visualizador do Documento (Boleto/Comprovante) - Garantia Total contra Tela em Branco
  const renderVisualizadorDocumento = () => {
    if (carregandoPdfVisualizacao) {
      return (
        <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-8 flex flex-col items-center justify-center flex-1 min-h-[350px] space-y-3">
          <RefreshCw className="w-8 h-8 text-[#2952F3] animate-spin" />
          <p className="text-sm font-bold text-gray-900">Carregando arquivo da Nuvem e IndexedDB...</p>
          <p className="text-xs text-gray-500">Recuperando documento em alta resolução com garantia de persistência...</p>
        </div>
      );
    }

    if (!arquivoVisualizando) return null;

    const ehImagem =
      (arquivoVisualizando.url && arquivoVisualizando.url.startsWith('data:image/')) ||
      /\.(png|jpg|jpeg|webp)$/i.test(arquivoVisualizando.nome);

    // Se for estritamente uma imagem de comprovante/recibo com URL válida e sem ser fatura/boleto
    if (
      ehImagem &&
      arquivoVisualizando.url &&
      arquivoVisualizando.url !== '#' &&
      arquivoVisualizando.titulo?.toLowerCase().includes('comprovante')
    ) {
      return (
        <div className="rounded-2xl border border-gray-200 overflow-hidden bg-gray-900/5 p-1 sm:p-2 flex flex-col items-center justify-center flex-1 min-h-[350px] w-full">
          <img
            src={arquivoVisualizando.url}
            alt={arquivoVisualizando.nome}
            className="max-h-[60vh] w-auto rounded-xl object-contain shadow-xs"
          />
        </div>
      );
    }

    // Para Boletos, Faturas e Documentos PDF: SEMPRE renderiza BoletoDigitalView
    // Garante 100% de visibilidade da FOLHA ESCANEADA com ferramentas de giro, zoom, alto contraste e focar código de barras
    return (
      <BoletoDigitalView
        conta={arquivoVisualizando.conta}
        nomeArquivo={arquivoVisualizando.nome || 'documento.pdf'}
        urlOriginal={arquivoVisualizando.url}
        onReanexar={(file) => void handleReanexarArquivoVisualizando(file)}
        onSalvarLinhaDigitavel={handleSalvarLinhaDigitavel}
        modoDividido={modoDivididoBoletoBaixa}
      />
    );
  };

  const anosDisponiveis = useMemo(() => {
    const anoBase = Number(anoAtualStr) || new Date().getFullYear();
    const setAnos = new Set<string>([
      String(anoBase + 1),
      String(anoBase),
      String(anoBase - 1),
    ]);
    contas.forEach((c) => {
      if (c?.anoCompetencia && /^\d{4}$/.test(c.anoCompetencia)) {
        setAnos.add(c.anoCompetencia);
      }
    });
    if (filtroAno !== 'todos' && /^\d{4}$/.test(filtroAno)) setAnos.add(filtroAno);
    if (tempFiltroAno !== 'todos' && /^\d{4}$/.test(tempFiltroAno)) setAnos.add(tempFiltroAno);
    return Array.from(setAnos).sort((a, b) => Number(b) - Number(a));
  }, [anoAtualStr, contas, filtroAno, tempFiltroAno]);

  const qtdFiltrosAtivos = useMemo(() => {
    let count = 0;
    if (filtroAno !== 'todos') count += 1;
    if (filtroMes !== 'todos') count += 1;
    if (filtroUnidade !== 'todas') count += 1;
    if (filtroTipoConta !== 'todos') count += 1;
    if (abaAtiva === 'deposito' && filtroStatus !== 'todos') count += 1;
    return count;
  }, [filtroAno, filtroMes, filtroUnidade, filtroTipoConta, filtroStatus, abaAtiva]);

  const caminhoPastaNuvem =
    abaAtiva === 'deposito'
      ? 'Depósito para pagamento / [Mês]'
      : 'Arquivos Digitais [ANO] / [Mês] / [Unidade] / [Tipo Conta]';

  const handleLimparFiltros = useCallback(() => {
    setFiltroAno('todos');
    setFiltroMes('todos');
    setFiltroUnidade('todas');
    setFiltroTipoConta('todos');
    setFiltroStatus('todos');
    setTermoBusca('');
    setTempFiltroAno('todos');
    setTempFiltroMes('todos');
    setTempFiltroUnidade('todas');
    setTempFiltroTipoConta('todos');
    setTempFiltroStatus('todos');
    setTempTermoBusca('');
    salvarFiltrosSessionContasPagar({
      filtroAno: 'todos',
      filtroMes: 'todos',
      filtroUnidade: 'todas',
      filtroTipoConta: 'todos',
      filtroStatus: 'todos',
      termoBusca: '',
    });
  }, []);

  return (
    <div className="space-y-4 sm:space-y-5 pb-24">
      {/* CABEÇALHO COMPACTO E AÇÕES PRINCIPAIS */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/app/financeiro?visao=contas')}
            className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 transition cursor-pointer shadow-2xs shrink-0"
            title="Voltar ao Hub de Arquivos Digitais"
          >
            <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-bold text-gray-900 tracking-tight leading-tight">
                Contas a Pagar & Arquivos Digitais
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-blue-100 text-[#2952F3] shrink-0">
                Multi-Matriz
              </span>
            </div>
            <p className="hidden sm:block text-xs sm:text-sm text-gray-500 mt-0.5">
              Gestão automatizada de boletos, depósitos de pagamentos e arquivamento seguro na nuvem Supabase.
            </p>
          </div>
        </div>

        {/* AÇÕES PRINCIPAIS */}
        <div className="flex items-center gap-2 w-full md:w-auto md:flex-wrap">
          {/* INDICADOR DE AUTO-ATUALIZAÇÃO / SINCRONIZAÇÃO EM TEMPO REAL MULTI-PC */}
          <div
            onClick={() => void sincronizarSilenciosoComNuvem()}
            title={`Sincronização em tempo real ativa. Última atualização: ${ultimaSincronizacao.toLocaleTimeString('pt-BR')}. Clique para forçar verificação agora.`}
            className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-2xl border border-gray-200/80 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition shadow-2xs cursor-pointer select-none shrink-0"
          >
            {sincronizandoFundo ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                <span className="text-blue-600 font-bold">Atualizando...</span>
              </>
            ) : (
              <>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span className="text-gray-600 font-medium hidden md:inline">Ao vivo</span>
              </>
            )}
          </div>

          {/* BOTÃO GERAR PDF DE BOLETO (NO LUGAR DO MODO DIVIDIDO) */}
          <button
            type="button"
            onClick={() => setModalBoletoPdfAberto(true)}
            className="hidden md:inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl border border-blue-200 bg-blue-50/80 text-[#2952F3] hover:bg-blue-100 active:scale-[0.98] text-xs font-bold transition shadow-2xs cursor-pointer shrink-0"
            title="Converter linha digitável ou código de barras em boleto PDF (padrão FEBRABAN)"
          >
            <Barcode className="w-4 h-4" />
            <span>Gerar PDF de Boleto</span>
          </button>

          {/* BOTÃO PRINCIPAL EM DESTAQUE */}
          <button
            type="button"
            onClick={handleAbrirNovaConta}
            className="w-full md:w-auto flex-1 md:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-2xl bg-gradient-to-r from-[#2952F3] to-[#1D4ED8] text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:scale-[1.01] active:scale-[0.98] transition cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nova Conta a Pagar</span>
          </button>

          {/* MENU DROPDOWN DE 3 PONTINHOS (...) PARA AÇÕES SECUNDÁRIAS */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="p-2.5 min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-gray-900 transition cursor-pointer shadow-2xs shrink-0"
                title="Mais opções e utilitários"
                aria-label="Mais opções"
              >
                <MoreHorizontal className="w-4 h-4 md:hidden" />
                <MoreVertical className="w-4 h-4 hidden md:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 p-1.5 rounded-2xl shadow-xl border border-gray-100">
              <DropdownMenuItem
                onClick={() => setModalBoletoPdfAberto(true)}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-[#2952F3] hover:text-blue-800 hover:bg-blue-50 rounded-xl cursor-pointer md:hidden"
              >
                <Barcode className="w-4 h-4 text-[#2952F3]" />
                <span>Gerar PDF de Boleto</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleSincronizarTodasComDespesas}
                disabled={sincronizandoDespesasLote}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-[#2952F3] hover:text-blue-800 hover:bg-blue-50 rounded-xl cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 text-[#2952F3] ${sincronizandoDespesasLote ? 'animate-spin' : ''}`} />
                <span>Sincronizar com Despesas</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleBaixarBackup}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-gray-700 hover:text-[#2952F3] hover:bg-blue-50 rounded-xl cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#2952F3]" />
                <span>Backup dos Arquivos (JSON)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleRestaurarDoCofre}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 rounded-xl cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Restaurar do Cofre no BD</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleResetarContas}
                className="flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 rounded-xl cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-red-500" />
                <span>Resetar Contas a Pagar</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* FEEDBACK / ALERTA */}
      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-xs font-bold text-emerald-900 flex items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="leading-snug">{feedback}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {erro && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold text-red-900 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <span className="leading-snug flex-1 min-w-0">{erro}</span>
          <div className="flex items-center gap-2 shrink-0">
            {loteFalhasNuvem.length > 0 && (
              <button
                type="button"
                disabled={sincronizandoLoteNuvem}
                onClick={() => {
                  const pendentes = [...loteFalhasNuvem];
                  setErro(null);
                  setSincronizandoLoteNuvem(true);
                  setLoteFalhasNuvem([]);
                  void salvarLoteContasPagarNoSupabase(
                    pendentes.map((p) => ({ conta: p.conta, file: p.file })),
                    {
                      concorrencia: 2,
                      salvarItemFn: (c, f) => salvarContaPagarNoSupabase(c, f),
                      onProgresso: ({ concluidas, total }) => {
                        setFeedback(`Reenviando pendentes para a nuvem: ${concluidas} de ${total}...`);
                      },
                    }
                  )
                    .then((res) => {
                      setContas(listarContasPagar());
                      notificarOutrasAbas();
                      if (res.falhas.length === 0) {
                        setFeedback(`${res.salvasNuvem} conta(s) reenviadas e salvas na nuvem Supabase!`);
                        setTimeout(() => setFeedback(null), 4000);
                      } else {
                        setLoteFalhasNuvem(res.falhas);
                        setErro(
                          `${res.falhas.length} conta(s) ainda não puderam ser enviadas à nuvem (${res.falhas[0]?.erro || 'erro de rede'}). Tente novamente em instantes.`
                        );
                      }
                    })
                    .finally(() => {
                      setSincronizandoLoteNuvem(false);
                    });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoLoteNuvem ? 'animate-spin' : ''}`} />
                <span>Reenviar pendentes ({loteFalhasNuvem.length})</span>
              </button>
            )}
            <button type="button" onClick={() => setErro(null)} className="text-red-700 hover:text-red-900 cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* CARDS DE KPIS - CARROSSEL SNAP MOBILE / GRID DESKTOP */}
      <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-3 md:overflow-visible">
          <div className="min-w-[235px] md:min-w-0 snap-start shrink-0 md:shrink p-3.5 md:p-4 rounded-2xl border border-amber-200 bg-linear-to-br from-amber-50/90 via-white to-yellow-50/40 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-amber-900 leading-tight">
                Depósito para Pagamento (Pendentes)
              </span>
              <span className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2">
              <h3 className="text-xl font-bold text-amber-950 leading-tight">
                {formatMoney(kpis.totalPendente)}
              </h3>
              <p className="text-[11px] text-amber-700 font-semibold mt-0.5">
                {kpis.qtdPendentes} conta(s) aguardando quitação
              </p>
            </div>
          </div>

          <div className="min-w-[235px] md:min-w-0 snap-start shrink-0 md:shrink p-3.5 md:p-4 rounded-2xl border border-emerald-200 bg-linear-to-br from-emerald-50/90 via-white to-green-50/40 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-900 leading-tight">
                Arquivos Digitais (Pagas & Quitado)
              </span>
              <span className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2">
              <h3 className="text-xl font-bold text-emerald-950 leading-tight">
                {formatMoney(kpis.totalPago)}
              </h3>
              <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                {kpis.qtdPagas} conta(s) com comprovante arquivado
              </p>
            </div>
          </div>

          <div className="min-w-[235px] md:min-w-0 snap-start shrink-0 md:shrink p-3.5 md:p-4 rounded-2xl border border-blue-200 bg-linear-to-br from-blue-50/90 via-white to-indigo-50/40 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-blue-900 leading-tight">
                {filtroMes !== 'todos'
                  ? `Total do Mês (${MESES_NOMES[filtroMes] || filtroMes})`
                  : 'Total do Mês (Todos os Meses)'}
              </span>
              <span className="p-2 rounded-xl bg-blue-100 text-[#2952F3] shrink-0">
                <Receipt className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2">
              <h3 className="text-xl font-bold text-blue-950 leading-tight">
                {formatMoney(kpis.totalGeralMes)}
              </h3>
              <p className="text-[11px] text-blue-700 font-semibold mt-0.5">
                {filtroMes !== 'todos'
                  ? `Competência ${filtroMes}/${filtroAno !== 'todos' ? filtroAno : 'Todos'}`
                  : `Lançamentos cadastrados: ${contas.length} no total`}
              </p>
            </div>
          </div>
        </div>

      {/* CONTAINER PRINCIPAL: ABAS, FILTROS E LISTAGEM */}
      <div className="rounded-2xl sm:rounded-3xl border border-[#E5E8F0] bg-white p-3.5 sm:p-5 shadow-sm space-y-3.5 sm:space-y-4">
        {/* ABAS SEGMENTADAS + SUB-ABAS PILLS + TOOLTIP NUVEM */}
        <div className="flex flex-col gap-2.5 border-b border-gray-100 pb-3.5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            {/* Abas Principais Segmentadas (grid-cols-2) */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-gray-100/90 border border-gray-200/80 w-full md:w-auto">
              <button
                type="button"
                onClick={() => alternarAba('deposito')}
                className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer min-w-0 ${abaAtiva === 'deposito'
                  ? 'bg-white text-[#2952F3] shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
                  }`}
              >
                <FolderOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">
                  Depósito<span className="hidden sm:inline"> para Pagamento</span>
                </span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-800 font-extrabold shrink-0">
                  {kpis.qtdPendentes}
                </span>
              </button>

              <button
                type="button"
                onClick={() => alternarAba('arquivos_digitais')}
                className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer min-w-0 ${abaAtiva === 'arquivos_digitais'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-gray-600 hover:text-emerald-700 hover:bg-white/60'
                  }`}
                title="Acessar acervo de Arquivos Digitais Pagos"
              >
                <FolderArchive className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
                <span className="truncate">
                  Arquivos<span className="hidden sm:inline"> Digitais</span> Pagos
                </span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-extrabold shrink-0">
                  {kpis.qtdPagas}
                </span>
              </button>
            </div>

            {/* Ação desktop Sincronizar + Tooltip discreto do caminho da nuvem */}
            <div className="hidden md:flex items-center gap-2 shrink-0">
              {abaAtiva === 'arquivos_digitais' && (
                <button
                  type="button"
                  onClick={handleSincronizarTodasComDespesas}
                  disabled={sincronizandoDespesasLote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-[#2952F3] text-xs font-bold hover:bg-blue-100 transition shadow-2xs cursor-pointer disabled:opacity-50"
                  title="Garante que todas as contas pagas estejam refletidas em /app/financeiro/despesas"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoDespesasLote ? 'animate-spin' : ''}`} />
                  <span>Sincronizar com Despesas</span>
                </button>
              )}
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-500 cursor-help"
                title={`Pastas na Nuvem: ${caminhoPastaNuvem}`}
              >
                <Cloud className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="hidden xl:inline max-w-[260px] truncate">{caminhoPastaNuvem}</span>
                <span className="xl:hidden">Nuvem</span>
              </span>
            </div>
          </div>

          {/* Sub-abas compactas em pills (Pagar Hoje & Atrasadas | Todas do Mês) */}
          {abaAtiva === 'deposito' && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setFiltroEscopoVencimento('hoje_atrasadas')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer shrink-0 border ${filtroEscopoVencimento === 'hoje_atrasadas'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                title="Exibe apenas contas que vencem hoje ou estão atrasadas"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Pagar Hoje & Atrasadas ({contagemVencimentos.hojeEAtrasadas})</span>
              </button>

              <button
                type="button"
                onClick={() => setFiltroEscopoVencimento('todas_mes')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer shrink-0 border ${filtroEscopoVencimento === 'todas_mes'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                title="Exibe todas as contas do mês"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Todas do Mês ({contagemVencimentos.total})</span>
              </button>
            </div>
          )}
        </div>

        {/* BARRA DE FILTROS: MOBILE (Busca + Botão Filtros) / DESKTOP (Grade completa) */}
        <div className="space-y-2.5">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-end gap-2.5">
            {/* Seletores diretos visíveis apenas no Desktop */}
            <div className="hidden md:grid md:grid-cols-4 gap-2.5 flex-1">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Ano</label>
                <select
                  value={tempFiltroAno}
                  onChange={(e) => setTempFiltroAno(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todos">Todos os Anos</option>
                  {anosDisponiveis.map((anoOpt) => (
                    <option key={anoOpt} value={anoOpt}>{anoOpt}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Mês</label>
                <select
                  value={tempFiltroMes}
                  onChange={(e) => setTempFiltroMes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todos">Todos os Meses</option>
                  {Object.entries(MESES_NOMES).map(([cod, nome]) => (
                    <option key={cod} value={cod}>{nome}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Unidade</label>
                <select
                  value={tempFiltroUnidade}
                  onChange={(e) => setTempFiltroUnidade(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todas">Todas as Unidades</option>
                  {unidadesNomes.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">Tipo de Conta</label>
                  <button
                    type="button"
                    onClick={() => {
                      setErroNovoTipo(null);
                      setNovoTipoNome('');
                      setModalNovoTipoAberto(true);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-[#2952F3] hover:text-blue-800 hover:underline cursor-pointer"
                    title="Cadastrar novo Tipo de Conta"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Novo</span>
                  </button>
                </div>
                <div className="flex gap-1">
                  <select
                    value={tempFiltroTipoConta}
                    onChange={(e) => setTempFiltroTipoConta(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  >
                    <option value="todos">Todos os Tipos</option>
                    {tiposConta.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setErroNovoTipo(null);
                      setNovoTipoNome('');
                      setModalNovoTipoAberto(true);
                    }}
                    className="px-2 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#2952F3] transition cursor-pointer shrink-0"
                    title="Cadastrar Tipo de Conta"
                    aria-label="Cadastrar novo Tipo de Conta"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Busca Rápida (sempre visível) + Botão Filtros (Mobile) + Aplicar Filtros (Desktop) */}
            <div className="flex items-end gap-2 w-full lg:w-auto">
              <div className="flex-1 lg:w-56">
                <label className="hidden md:block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  Busca Rápida
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={tempTermoBusca}
                    onChange={(e) => {
                      const v = e.target.value;
                      setTempTermoBusca(v);
                      setTermoBusca(v);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAplicarFiltrosComCarregamento();
                      }
                    }}
                    placeholder="Buscar por unidade, tipo..."
                    className="w-full pl-8 pr-3 py-2.5 md:py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-medium text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  />
                </div>
              </div>

              {/* Botão Filtros com Badge (Mobile) */}
              <button
                type="button"
                onClick={() => setSheetFiltrosAberto(true)}
                className={`md:hidden inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition active:scale-[0.98] cursor-pointer shrink-0 ${qtdFiltrosAtivos > 0
                  ? 'border-blue-200 bg-blue-50 text-[#2952F3]'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                  }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filtros</span>
                {qtdFiltrosAtivos > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#2952F3] text-white text-[10px] font-extrabold leading-4">
                    ({qtdFiltrosAtivos})
                  </span>
                )}
              </button>

              {/* Botão Aplicar Filtros (Desktop) */}
              <button
                type="button"
                onClick={() => handleAplicarFiltrosComCarregamento()}
                className="hidden md:inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
                title="Aplicar filtros selecionados e carregar registros"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Aplicar Filtros</span>
              </button>
            </div>
          </div>
        </div>

        {/* LINHA DISCRETA DE RESUMO DOS FILTROS ATIVOS */}
        {temFiltroAtivo && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/90 border border-slate-200/70 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2952F3] shrink-0" />
              <span className="text-slate-600 font-medium">
                Filtro ativo: exibindo <strong className="text-slate-900">{contasDepositoFiltradas.length}</strong> conta(s)
                {abaAtiva === 'deposito' && filtroEscopoVencimento === 'hoje_atrasadas' && (
                  <span className="text-rose-700 font-semibold ml-1 hidden sm:inline">(apenas vencendo hoje ou atrasadas)</span>
                )}
                {abaAtiva === 'deposito' && filtroEscopoVencimento === 'todas_mes' && (
                  <span className="text-blue-700 font-semibold ml-1 hidden sm:inline">(todas as contas do mês)</span>
                )}
              </span>

              {abaAtiva === 'deposito' && filtroEscopoVencimento === 'hoje_atrasadas' && contagemVencimentos.futuras > 0 && (
                <button
                  type="button"
                  onClick={() => setFiltroEscopoVencimento('todas_mes')}
                  className="px-2 py-0.5 rounded-md bg-white border border-blue-200 text-[#2952F3] hover:bg-blue-50 font-bold text-[11px] transition cursor-pointer"
                >
                  +{contagemVencimentos.futuras} futura(s) ↗
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleLimparFiltros}
              className="inline-flex items-center gap-1 text-[#2952F3] hover:text-blue-800 font-bold hover:underline cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpar Filtros</span>
            </button>
          </div>
        )}

        {/* LISTAGEM: CARDS VERTICAIS NO MOBILE / TABELA COMPLETA NO DESKTOP */}
        {isMobile ? (
          <div className="md:hidden">
            {!temFiltroAtivo ? (
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 py-10 px-4 text-center flex flex-col items-center justify-center space-y-2.5">
                <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-200 text-[#2952F3] flex items-center justify-center">
                  <Filter className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-bold text-slate-900">
                  Selecione algum dos filtros para exibir {abaAtiva === 'deposito' ? 'as contas a pagar' : 'os comprovantes'}
                </h4>
                <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
                  Use a busca rápida acima ou abra os filtros para escolher ano, mês, unidade ou tipo.
                </p>
                <button
                  type="button"
                  onClick={() => setSheetFiltrosAberto(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2952F3] text-white text-xs font-bold shadow-xs active:scale-[0.98] transition cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Abrir Filtros</span>
                </button>
              </div>
            ) : contasDepositoFiltradas.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 py-10 px-4 text-center flex flex-col items-center justify-center space-y-2.5">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center">
                  <Receipt className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">
                  Nenhum lançamento encontrado
                </h4>
                <p className="text-xs text-slate-500 max-w-xs">
                  Não há contas correspondentes aos filtros aplicados no momento.
                </p>
                <button
                  type="button"
                  onClick={handleLimparFiltros}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold shadow-2xs active:scale-[0.98] transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Limpar filtros</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {contasDepositoFiltradas.map((conta) => {
                  const isPaga = conta.status === 'PAGO';
                  const isAtrasada = !isPaga && conta.dataVencimento < hojeIso;
                  const isVenceHoje = !isPaga && conta.dataVencimento === hojeIso;
                  const dataVencFormatada = conta.dataVencimento.split('-').reverse().join('/');
                  const mesLabel = MESES_NOMES[conta.mesCompetencia] || conta.mesCompetencia;

                  const statusBadge = isPaga
                    ? { label: 'PAGA', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
                    : isAtrasada
                      ? { label: 'ATRASADA', cls: 'bg-red-100 text-red-800 border-red-200' }
                      : isVenceHoje
                        ? { label: 'VENCE HOJE', cls: 'bg-amber-100 text-amber-950 border-amber-300' }
                        : { label: 'A VENCER', cls: 'bg-blue-50 text-blue-700 border-blue-200' };

                  return (
                    <div
                      key={conta.id}
                      className="bg-white border border-slate-200/90 rounded-2xl p-3.5 shadow-xs space-y-2.5"
                    >
                      {/* Topo: Tipo da Conta + Badge de status/vencimento */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-slate-900 leading-snug truncate">
                            {conta.tipoConta}
                          </h3>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                      </div>

                      {/* Meio: Unidade • Competência • Data de vencimento */}
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500 font-medium leading-snug">
                          <span className="font-semibold text-slate-700">{conta.unidadeNome}</span>
                          {' • '}
                          <span>{mesLabel}/{conta.anoCompetencia}</span>
                          {' • '}
                          <span className={isAtrasada ? 'text-red-700 font-bold' : isVenceHoje ? 'text-amber-900 font-bold' : 'text-slate-600'}>
                            Venc. {dataVencFormatada}
                          </span>
                        </p>
                        {isPaga && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {conta.dataPagamento && (
                              <span className="text-emerald-700 font-semibold">
                                Pago em {conta.dataPagamento.split('-').reverse().join('/')}
                              </span>
                            )}
                            {conta.despesaId ? (
                              <Link
                                to="/app/financeiro/listagem?tab=despesas"
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-[#2952F3] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded-md"
                              >
                                <span>Despesa #{conta.despesaId}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </Link>
                            ) : (
                              <Link
                                to={`/app/financeiro/despesas?contaId=${conta.id}`}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-1.5 py-0.5 rounded-md"
                              >
                                <Clock className="w-2.5 h-2.5 text-amber-600" />
                                <span>Pendente Conferência</span>
                              </Link>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Base: Valor em destaque à esquerda + ações rápidas à direita */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <span
                          className={`text-base font-extrabold tracking-tight ${isPaga ? 'text-emerald-700' : 'text-slate-900'}`}
                        >
                          {formatMoney(isPaga ? (conta.valorPago || conta.valor) : conta.valor)}
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isPaga ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleVisualizarArquivo(
                                    'Boleto / Fatura',
                                    conta.arquivoConta.nome,
                                    conta.arquivoConta.pathOneDrive,
                                    conta.arquivoConta.url,
                                    conta.arquivoConta.webUrl,
                                    conta.id,
                                    false,
                                    conta,
                                    false
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold active:scale-[0.98] transition cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Boleto</span>
                              </button>
                              {conta.arquivoComprovante && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleVisualizarArquivo(
                                      'Comprovante de Pagamento',
                                      conta.arquivoComprovante!.nome,
                                      conta.arquivoComprovante!.pathOneDrive,
                                      conta.arquivoComprovante!.url,
                                      conta.arquivoComprovante!.webUrl,
                                      conta.id,
                                      true,
                                      conta
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-2xs active:scale-[0.98] transition cursor-pointer"
                                >
                                  <FileCheck className="w-3.5 h-3.5" />
                                  <span>Comprovante</span>
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleVisualizarArquivo(
                                    'Boleto / Fatura',
                                    conta.arquivoConta.nome,
                                    conta.arquivoConta.pathOneDrive,
                                    conta.arquivoConta.url,
                                    conta.arquivoConta.webUrl,
                                    conta.id,
                                    false,
                                    conta,
                                    false
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold active:scale-[0.98] transition cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Boleto</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleVisualizarArquivo(
                                    'Boleto / Fatura',
                                    conta.arquivoConta.nome,
                                    conta.arquivoConta.pathOneDrive,
                                    conta.arquivoConta.url,
                                    conta.arquivoConta.webUrl,
                                    conta.id,
                                    false,
                                    conta,
                                    true
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-2xs active:scale-[0.98] transition cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Pagar</span>
                              </button>
                            </>
                          )}

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`Ações de ${conta.tipoConta}`}
                                className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-slate-700 cursor-pointer"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44 p-1 rounded-xl shadow-lg border border-gray-100">
                              <DropdownMenuItem
                                onClick={() => handleAbrirEdicao(conta)}
                                className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold text-blue-700 rounded-lg cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Editar Conta</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleExcluir(conta.id)}
                                className="flex items-center gap-2 px-2.5 py-2 text-xs font-semibold text-red-600 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remover Conta</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* TABELA COMPLETA DE CONTAS (DESKTOP) */
          <div className="hidden md:block rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs leading-tight">
                <thead className="bg-[#F8FAFC] text-gray-700 font-bold border-b border-[#E5E8F0]">
                  <tr>
                    <th className="py-3 px-3">Competência</th>
                    <th className="py-3 px-3">Unidade</th>
                    <th className="py-3 px-3">Tipo da Conta</th>
                    <th className="py-3 px-3">Vencimento</th>
                    <th className="py-3 px-3 text-right">Valor</th>
                    {abaAtiva === 'arquivos_digitais' && (
                      <>
                        <th className="py-3 px-3">Data Pagamento</th>
                        <th className="py-3 px-3 text-right">Valor Pago</th>
                      </>
                    )}
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Arquivos</th>
                    <th className="py-3 px-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-medium text-gray-700">
                  {!temFiltroAtivo ? (
                    <tr>
                      <td colSpan={abaAtiva === 'arquivos_digitais' ? 9 : 7} className="text-center py-14 px-4">
                        <div className="flex flex-col items-center justify-center max-w-md mx-auto space-y-2.5">
                          <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 text-[#2952F3] flex items-center justify-center shadow-2xs">
                            <Filter className="w-6 h-6" />
                          </div>
                          <h4 className="text-sm font-bold text-gray-900">
                            Selecione algum dos filtros para exibir {abaAtiva === 'deposito' ? 'as contas a pagar' : 'os comprovantes'}
                          </h4>
                          <p className="text-xs text-gray-500 leading-relaxed">
                            Escolha um <strong>Ano</strong>, <strong>Mês</strong>, <strong>Unidade</strong>, <strong>Tipo de Conta</strong> ou utilize a <strong>Busca Rápida</strong> para carregar os registros.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : contasDepositoFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={abaAtiva === 'arquivos_digitais' ? 9 : 7} className="text-center py-12 px-4">
                        <div className="flex flex-col items-center justify-center max-w-sm mx-auto space-y-2.5">
                          <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center">
                            <Receipt className="w-5 h-5" />
                          </div>
                          <h4 className="text-sm font-bold text-slate-800">
                            Nenhum lançamento encontrado
                          </h4>
                          <p className="text-xs text-slate-500">
                            Nenhum lançamento encontrado para os filtros selecionados.
                          </p>
                          <button
                            type="button"
                            onClick={handleLimparFiltros}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold transition cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Limpar filtros</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    contasDepositoFiltradas.map((conta) => (
                      <tr key={conta.id} className="hover:bg-blue-50/30 transition">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="font-semibold text-gray-900">{MESES_NOMES[conta.mesCompetencia] || conta.mesCompetencia}</span>
                          <span className="text-[10px] text-gray-500 block">{conta.anoCompetencia}</span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-bold text-gray-900">
                          {conta.unidadeNome}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 font-semibold text-[11px]">
                            {conta.tipoConta}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={
                              conta.status !== 'PAGO' && conta.dataVencimento < hojeIso
                                ? 'text-red-700 font-bold'
                                : conta.status !== 'PAGO' && conta.dataVencimento === hojeIso
                                  ? 'text-amber-900 font-bold'
                                  : 'text-gray-900 font-medium'
                            }
                          >
                            {conta.dataVencimento.split('-').reverse().join('/')}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-gray-900 whitespace-nowrap">
                          {formatMoney(conta.valor)}
                        </td>

                        {abaAtiva === 'arquivos_digitais' && (
                          <>
                            <td className="py-3 px-3 whitespace-nowrap text-emerald-800 font-semibold">
                              {conta.dataPagamento ? conta.dataPagamento.split('-').reverse().join('/') : '-'}
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                              {formatMoney(conta.valorPago || conta.valor)}
                            </td>
                          </>
                        )}

                        <td className="py-3 px-3 whitespace-nowrap">
                          {conta.status === 'PAGO' ? (
                            <div className="flex flex-col gap-1 items-start">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                PAGO
                              </span>
                              {conta.despesaId ? (
                                <Link
                                  to="/app/financeiro/listagem?tab=despesas"
                                  className="inline-flex items-center gap-1 text-[9px] font-bold text-[#2952F3] bg-blue-50 hover:bg-blue-100 border border-blue-200 px-1.5 py-0.5 rounded-md transition"
                                  title="Lançamento automático refletido em /app/financeiro/despesas"
                                >
                                  <span>Despesa #{conta.despesaId}</span>
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </Link>
                              ) : (
                                <Link
                                  to={`/app/financeiro/despesas?contaId=${conta.id}`}
                                  className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded-md transition"
                                  title="Pendente de conferência em /app/financeiro/despesas para você confirmar e cadastrar"
                                >
                                  <Clock className="w-2.5 h-2.5 text-amber-600" />
                                  <span>Pendente Conferência</span>
                                </Link>
                              )}
                            </div>
                          ) : conta.dataVencimento < hojeIso ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-red-100 text-red-800 border border-red-200 inline-flex items-center gap-1 shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
                              ATRASADA
                            </span>
                          ) : conta.dataVencimento === hojeIso ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-950 border border-amber-300 inline-flex items-center gap-1 shadow-2xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
                              VENCE HOJE
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                              PENDENTE
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 min-w-[210px] max-w-[270px]">
                          <div className="flex flex-col gap-1.5">
                            {/* Boleto / Conta com Botão Verde Otimizado: Pagar & Escanear Direto */}
                            <div className="flex items-center justify-between gap-1.5 p-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 transition group shadow-2xs">
                              <button
                                type="button"
                                onClick={() => handleVisualizarArquivo('Boleto / Fatura', conta.arquivoConta.nome, conta.arquivoConta.pathOneDrive, conta.arquivoConta.url, conta.arquivoConta.webUrl, conta.id, false, conta, true)}
                                className="flex items-center gap-2 text-xs font-bold text-emerald-950 truncate hover:underline text-left flex-1 cursor-pointer"
                                title={`Pagar & Escanear ${conta.arquivoConta.nome}`}
                              >
                                <FileText className="w-4 h-4 shrink-0 text-emerald-700" />
                                <span className="truncate">{conta.arquivoConta.nome}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVisualizarArquivo('Boleto / Fatura', conta.arquivoConta.nome, conta.arquivoConta.pathOneDrive, conta.arquivoConta.url, conta.arquivoConta.webUrl, conta.id, false, conta, true)}
                                className="p-1 rounded-lg text-emerald-800 hover:bg-emerald-200 transition shrink-0 cursor-pointer"
                                title="Pagar & Escanear (Lado a Lado)"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Comprovante */}
                            {conta.arquivoComprovante ? (
                              <div className="flex items-center justify-between gap-1 p-1.5 rounded-xl border border-emerald-100 bg-emerald-50/50 hover:bg-emerald-100/60 transition group">
                                <button
                                  type="button"
                                  onClick={() => handleVisualizarArquivo('Comprovante de Pagamento', conta.arquivoComprovante!.nome, conta.arquivoComprovante!.pathOneDrive, conta.arquivoComprovante!.url, conta.arquivoComprovante!.webUrl, conta.id, true, conta)}
                                  className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-900 truncate hover:underline text-left flex-1 cursor-pointer"
                                  title={`Visualizar ${conta.arquivoComprovante.nome}`}
                                >
                                  <FileCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                                  <span className="truncate">{conta.arquivoComprovante.nome}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleVisualizarArquivo('Comprovante de Pagamento', conta.arquivoComprovante!.nome, conta.arquivoComprovante!.pathOneDrive, conta.arquivoComprovante!.url, conta.arquivoComprovante!.webUrl, conta.id, true, conta)}
                                  className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-200/60 transition shrink-0 cursor-pointer"
                                  title="Visualizar Comprovante"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              abaAtiva === 'arquivos_digitais' && (
                                <span className="text-[10px] text-gray-400 italic px-1">Sem comprovante anexado</span>
                              )
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleAbrirEdicao(conta)}
                              className="p-1.5 rounded-lg text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition cursor-pointer"
                              title="Editar Dados da Conta"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleExcluir(conta.id)}
                              className="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 transition cursor-pointer"
                              title="Remover Conta"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* RODAPÉ DISCRETO (DESKTOP) PARA BACKUP DOS ARQUIVOS */}
        <div className="hidden md:flex pt-3 border-t border-gray-100 items-center justify-between gap-3 text-xs text-gray-400">
          <span className="inline-flex items-center gap-1.5" title={`Pastas na Nuvem: ${caminhoPastaNuvem}`}>
            <Cloud className="w-3.5 h-3.5 text-gray-400" />
            <span>Gestão Financeira & Arquivos Digitais</span>
          </span>
          <button
            type="button"
            onClick={handleBaixarBackup}
            className="flex items-center gap-1.5 text-gray-400 hover:text-gray-600 transition text-[11px] font-medium hover:underline cursor-pointer"
            title="Download de segurança em JSON"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup dos Arquivos</span>
          </button>
        </div>
      </div>

      {/* BOTTOM SHEET DE FILTROS (MOBILE) */}
      {sheetFiltrosAberto && (
        <div
          className="fixed inset-0 z-50 md:hidden flex items-end bg-slate-900/50 backdrop-blur-[1px]"
          onClick={() => setSheetFiltrosAberto(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Filtros de Contas a Pagar"
        >
          <div
            className="w-full bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 max-h-[85dvh] overflow-y-auto animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto" />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#2952F3]" />
                <h3 className="text-base font-bold text-slate-900">Filtros</h3>
              </div>
              <button
                type="button"
                onClick={() => setSheetFiltrosAberto(false)}
                aria-label="Fechar filtros"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Ano
                  </label>
                  <select
                    value={tempFiltroAno}
                    onChange={(e) => setTempFiltroAno(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                  >
                    <option value="todos">Todos os Anos</option>
                    {anosDisponiveis.map((anoOpt) => (
                      <option key={anoOpt} value={anoOpt}>{anoOpt}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Mês
                  </label>
                  <select
                    value={tempFiltroMes}
                    onChange={(e) => setTempFiltroMes(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                  >
                    <option value="todos">Todos os Meses</option>
                    {Object.entries(MESES_NOMES).map(([cod, nome]) => (
                      <option key={cod} value={cod}>{nome}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Unidade
                </label>
                <select
                  value={tempFiltroUnidade}
                  onChange={(e) => setTempFiltroUnidade(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todas">Todas as Unidades</option>
                  {unidadesNomes.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Tipo de Conta
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSheetFiltrosAberto(false);
                      setErroNovoTipo(null);
                      setNovoTipoNome('');
                      setModalNovoTipoAberto(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#2952F3] hover:text-blue-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Novo</span>
                  </button>
                </div>
                <select
                  value={tempFiltroTipoConta}
                  onChange={(e) => setTempFiltroTipoConta(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todos">Todos os Tipos</option>
                  {tiposConta.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  handleLimparFiltros();
                  setSheetFiltrosAberto(false);
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 active:scale-[0.98] transition cursor-pointer"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetFiltrosAberto(false);
                  handleAplicarFiltrosComCarregamento();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[#2952F3] hover:bg-blue-700 text-white text-xs font-bold shadow-sm active:scale-[0.98] transition cursor-pointer"
              >
                Aplicar Filtros
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: CADASTRAR NOVA CONTA (DEPÓSITO PARA PAGAMENTO / SUPORTE A MÚLTIPLOS PDFS EM LOTE) */}
      <Dialog
        open={modalNovaContaAberto}
        onOpenChange={(aberto) => {
          setModalNovaContaAberto(aberto);
          if (!aberto) {
            setIsDraggingConta(false);
            setArquivosLote([]);
          }
        }}
      >
        <DialogContent className={arquivosLote.length > 1 ? "sm:max-w-3xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6" : "sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6"}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <Receipt className="w-5 h-5 text-[#2952F3]" />
              {arquivosLote.length > 1 ? `Nova Conta a Pagar - Lote com ${arquivosLote.length} Boletos` : 'Nova Conta a Pagar'}
            </DialogTitle>
            <DialogDescription>
              {arquivosLote.length > 1
                ? 'Confira os dados extraídos automaticamente de cada boleto antes de salvar em lote no Supabase e no Depósito para Pagamento.'
                : "Lance o boleto/fatura ou selecione múltiplos PDFs para cadastro em lote. Arquivos protegidos e salvos na nuvem em 'Depósito para pagamento'."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCadastrarConta} className="space-y-4 py-2">
            {erro && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center justify-between">
                <span>{erro}</span>
                <button type="button" onClick={() => setErro(null)} className="text-red-500 hover:text-red-700 ml-2 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {camposDetectadosArquivo.length > 0 && arquivosLote.length <= 1 && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5 shadow-2xs">
                <Sparkles className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-950">Preenchimento Automático pelo Nome do Arquivo & Palavras-Chave</span>
                    <button
                      type="button"
                      onClick={() => setCamposDetectadosArquivo([])}
                      className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
                      title="Fechar aviso"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-emerald-800 mt-0.5">
                    Campos identificados: <strong>{camposDetectadosArquivo.join(', ')}</strong>. Confira os valores antes de salvar.
                  </p>
                </div>
              </div>
            )}

            {arquivosLote.length > 1 ? (
              /* MODO LOTE COM MÚLTIPLOS PDFS */
              <div className="space-y-4">
                {/* BARRA SUPERIOR DO LOTE */}
                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-blue-50 via-indigo-50/60 to-white border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#2952F3] text-white text-[10px] font-extrabold uppercase tracking-wider">
                        Modo Lote
                      </span>
                      <h4 className="text-xs font-bold text-blue-950">
                        {arquivosLote.length} contas identificadas automaticamente
                      </h4>
                    </div>
                    <p className="text-[11px] text-blue-700 mt-0.5">
                      Unidade, tipo, vencimento e valor preenchidos automaticamente. Revise ou ajuste qualquer dado.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-300 bg-white text-xs font-bold text-[#2952F3] hover:bg-blue-50 transition cursor-pointer shadow-2xs">
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Mais PDFs</span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,image/*"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          if (files.length > 0) {
                            processarArquivosConta(files);
                          }
                        }}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={handleLimparLote}
                      className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                      title="Limpar lote e voltar ao formulário individual"
                    >
                      Limpar Lote
                    </button>
                  </div>
                </div>

                {/* LISTAGEM DOS CARDS DE CONTAS DO LOTE */}
                <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
                  {arquivosLote.map((item, index) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl border border-gray-200 bg-white hover:border-blue-300 transition shadow-2xs space-y-3"
                    >
                      {/* CABEÇALHO DO CARD */}
                      <div className="flex items-start justify-between gap-2 border-b border-gray-100 pb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-6 h-6 rounded-lg bg-blue-100/80 text-[#2952F3] flex items-center justify-center font-bold text-xs shrink-0">
                            {index + 1}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <FileText className="w-4 h-4 text-[#2952F3] shrink-0" />
                              <p className="text-xs font-bold text-gray-900 truncate" title={item.nomeArquivo}>
                                {item.nomeArquivo}
                              </p>
                              <span className="text-[10px] text-gray-400 shrink-0">
                                ({(item.file.size / 1024).toFixed(1)} KB)
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              {item.regraAplicada && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                                  <Sparkles className="w-3 h-3 text-emerald-600" />
                                  Regra: "{item.regraAplicada}"
                                </span>
                              )}
                              {item.detectados.length > 0 && (
                                <span className="text-[10px] text-gray-500">
                                  Detectados: {item.detectados.join(', ')}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoverItemLote(item.id)}
                          className="p-1 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer shrink-0"
                          title="Remover este arquivo do lote"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* CAMPOS EDITÁVEIS INLINE */}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        {/* Unidade */}
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-0.5">Unidade *</label>
                          <select
                            value={item.unidadeNome}
                            onChange={(e) => atualizarItemLote(item.id, 'unidadeNome', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                            required
                          >
                            <option value="">Selecione</option>
                            {unidadesNomes.map((u) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </div>

                        {/* Tipo de Conta */}
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-0.5">Tipo de Conta *</label>
                          <select
                            value={item.tipoConta}
                            onChange={(e) => atualizarItemLote(item.id, 'tipoConta', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                            required
                          >
                            {tiposConta.map((t) => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                        </div>

                        {/* Vencimento */}
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-0.5">Vencimento *</label>
                          <input
                            type="date"
                            min={dataMinimaPermitida}
                            value={item.dataVencimento}
                            onChange={(e) => atualizarItemLote(item.id, 'dataVencimento', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                            required
                          />
                        </div>

                        {/* Valor */}
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-0.5">Valor (R$) *</label>
                          <div className="relative flex items-center rounded-xl border border-gray-200 bg-gray-50 focus-within:border-[#2952F3] focus-within:bg-white transition">
                            <span className="pl-2.5 pr-1 text-[11px] font-bold text-gray-500">R$</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0,00"
                              value={item.valor}
                              onChange={(e) => atualizarItemLote(item.id, 'valor', e.target.value)}
                              className="w-full pr-2 py-1.5 bg-transparent text-xs font-bold text-gray-900 focus:outline-none"
                              required
                            />
                          </div>
                        </div>
                      </div>

                      {/* Observações */}
                      <div>
                        <input
                          type="text"
                          placeholder="Observações complementares (opcional)..."
                          value={item.observacoes}
                          onChange={(e) => atualizarItemLote(item.id, 'observacoes', e.target.value)}
                          className="w-full px-2.5 py-1 rounded-lg border border-gray-200 bg-gray-50 text-[11px] text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-[#2952F3]"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* RESUMO DO LOTE */}
                <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between text-xs">
                  <span className="font-semibold text-gray-600">
                    Total: <strong>{arquivosLote.length} contas</strong>
                  </span>
                  <span className="font-bold text-blue-950">
                    Soma Total Estimada: <span className="text-[#2952F3] text-sm font-extrabold">{formatMoney(totalLote)}</span>
                  </span>
                </div>
              </div>
            ) : (
              /* FORMULÁRIO INDIVIDUAL PADRÃO */
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Unidade *</label>
                  <select
                    value={formNovaConta.unidadeNome}
                    onChange={(e) => {
                      setUnidadeManualModificada(true);
                      setFormNovaConta((prev) => ({ ...prev, unidadeNome: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                    required
                  >
                    <option value="">Selecione a Unidade</option>
                    {unidadesNomes.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-700">Tipo de Conta *</label>

                  {/* Filtro de Pesquisa em Tempo Real por Tipo ou Palavra-Chave das Regras */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      data-testid="input-filtro-tipo-conta"
                      placeholder="Pesquisar tipo ou palavra-chave (ex: Energisa, Cagepa, BrisaNet)..."
                      value={buscaTipoNovaConta}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBuscaTipoNovaConta(val);
                        if (val.trim()) {
                          const termo = val.toLowerCase().trim();
                          // 1. Tenta identificar por regra de importação com palavra-chave
                          const regraMatch = encontrarRegraAplicavel({ descricao: termo }, termo, regrasImportacao);
                          const tipoPelaRegra = regraMatch ? resolverTipoContaDeRegra(regraMatch, tiposConta) : null;

                          if (tipoPelaRegra) {
                            if (!tiposConta.includes(tipoPelaRegra)) {
                              setTiposConta((prev) => [...prev, tipoPelaRegra]);
                              cadastrarNovoTipoConta(tipoPelaRegra);
                            }
                            setFormNovaConta((prev) => ({ ...prev, tipoConta: tipoPelaRegra }));
                            setTipoManualModificado(true);
                          } else {
                            const filtrados = tiposConta.filter((t) => t.toLowerCase().includes(termo));
                            if (filtrados.length > 0 && !filtrados.includes(formNovaConta.tipoConta)) {
                              setFormNovaConta((prev) => ({ ...prev, tipoConta: filtrados[0] }));
                              setTipoManualModificado(true);
                            }
                          }
                        }
                      }}
                      className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-medium text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#2952F3] focus:bg-white transition"
                    />
                    {buscaTipoNovaConta && (
                      <button
                        type="button"
                        onClick={() => setBuscaTipoNovaConta('')}
                        className="absolute right-2 top-2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                        title="Limpar pesquisa"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Select com opções filtradas pela pesquisa */}
                  <div className="flex gap-1.5">
                    <select
                      value={formNovaConta.tipoConta}
                      onChange={(e) => {
                        setTipoManualModificado(true);
                        setFormNovaConta((prev) => ({ ...prev, tipoConta: e.target.value }));
                      }}
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                      required
                    >
                      {tiposFiltradosNovaConta.length > 0 ? (
                        tiposFiltradosNovaConta.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))
                      ) : (
                        <option value="" disabled>Nenhum tipo encontrado para "{buscaTipoNovaConta}"</option>
                      )}
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setErroNovoTipo(null);
                        setNovoTipoNome(buscaTipoNovaConta.trim());
                        setModalNovoTipoAberto(true);
                      }}
                      className="px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#2952F3] transition cursor-pointer"
                      title={buscaTipoNovaConta ? `Cadastrar "${buscaTipoNovaConta}"` : 'Adicionar Novo Tipo'}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {buscaTipoNovaConta && tiposFiltradosNovaConta.length === 0 && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-xl border border-amber-200 flex items-center justify-between">
                      <span>Nenhum tipo encontrado.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setErroNovoTipo(null);
                          setNovoTipoNome(buscaTipoNovaConta.trim());
                          setModalNovoTipoAberto(true);
                        }}
                        className="font-bold underline text-amber-900 cursor-pointer ml-1"
                      >
                        Cadastrar "{buscaTipoNovaConta.trim()}"?
                      </button>
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-gray-700">Data de Vencimento *</label>
                    <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-md">
                      A partir de {mesAtualStr}/{anoAtualStr}
                    </span>
                  </div>
                  <input
                    type="date"
                    min={dataMinimaPermitida}
                    data-testid="input-vencimento-nova-conta"
                    value={formNovaConta.dataVencimento}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormNovaConta((prev) => ({ ...prev, dataVencimento: val }));
                      if (val && val < dataMinimaPermitida) {
                        const partes = val.split('-');
                        const mesVenc = partes[1] || '01';
                        const anoVenc = partes[0] || anoAtualStr;
                        const nomeMesVenc = MESES_NOMES[mesVenc] || `Mês ${mesVenc}`;
                        setErro(
                          `Não é permitido cadastrar contas de meses anteriores (${nomeMesVenc}/${anoVenc}). Só é permitido lançar contas do mês atual (${nomeMesAtual}/${anoAtualStr}) em diante.`
                        );
                      } else if (erro?.includes('meses anteriores')) {
                        setErro(null);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                    required
                  />
                  <p className="text-[10px] text-gray-500 mt-1">
                    Permitido apenas contas do mês atual ({nomeMesAtual} de {anoAtualStr}) em diante.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Valor da Conta (R$) *</label>
                  <div className="relative flex items-center rounded-xl border border-gray-200 bg-gray-50 focus-within:border-[#2952F3] focus-within:ring-2 focus-within:ring-[#2952F3]/10 focus-within:bg-white transition shadow-2xs">
                    <span className="pl-3.5 pr-1.5 py-2 text-xs font-extrabold text-gray-500 select-none">
                      R$
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={formNovaConta.valor}
                      onChange={(e) => setFormNovaConta((prev) => ({ ...prev, valor: e.target.value }))}
                      className="w-full pr-3 py-2 bg-transparent text-xs font-bold text-gray-900 focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-xs font-bold text-gray-700">
                    Arquivo da Conta / Boleto (PDF ou Imagem)
                  </label>

                  {arquivoContaFile ? (
                    <div className="p-3 rounded-2xl border border-blue-200 bg-blue-50/60 flex items-center justify-between">
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        <FileText className="w-5 h-5 text-[#2952F3] shrink-0" />
                        <div className="truncate">
                          <p className="text-xs font-bold text-blue-950 truncate">{arquivoContaFile.name}</p>
                          <p className="text-[10px] text-blue-700">
                            {(arquivoContaFile.size / 1024).toFixed(1)} KB • Pronto para upload no OneDrive
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2952F3] hover:underline cursor-pointer bg-white/70 px-2.5 py-1 rounded-lg border border-blue-200">
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ Mais PDFs</span>
                          <input
                            type="file"
                            multiple
                            accept=".pdf,image/*"
                            onChange={(e) => {
                              const files = Array.from(e.target.files || []);
                              if (files.length > 0) {
                                processarArquivosConta(files);
                              }
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setArquivoContaFile(null);
                            setCamposDetectadosArquivo([]);
                            setFormNovaConta((prev) => ({ ...prev, arquivoNome: '' }));
                          }}
                          className="text-gray-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-white/80 transition cursor-pointer"
                          title="Remover arquivo"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingConta(true);
                      }}
                      onDragEnter={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingConta(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingConta(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDraggingConta(false);
                        const files = Array.from(e.dataTransfer.files || []);
                        if (files.length > 0) {
                          processarArquivosConta(files);
                        }
                      }}
                      className={`flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-2xl cursor-pointer transition text-center ${isDraggingConta
                        ? 'border-[#2952F3] bg-blue-100/70 scale-[1.01] shadow-2xs'
                        : 'border-blue-200/80 bg-blue-50/30 hover:bg-blue-50/70 hover:border-[#2952F3]/60'
                        }`}
                    >
                      <div className="p-2 rounded-xl bg-blue-100/80 text-[#2952F3] mb-1.5 shadow-2xs">
                        <Cloud className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-bold text-gray-800">
                        Arraste o arquivo da conta ou clique para selecionar
                      </span>
                      <span className="text-[10px] text-gray-500 mt-0.5">
                        PDF, PNG, JPG • Selecione um ou vários arquivos de uma vez para lote inteligente • Suporta <kbd className="px-1.5 py-0.5 rounded-md bg-white border border-gray-300 text-gray-800 text-[10px] font-mono shadow-2xs">Ctrl + V</kbd>
                      </span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,image/*"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          if (files.length > 0) {
                            processarArquivosConta(files);
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                  )}

                  <p className="text-[10px] text-gray-500 mt-1">
                    O sistema renomeará automaticamente para: <strong>{formNovaConta.dataVencimento.split('-')[1] || 'MM'}.{formNovaConta.dataVencimento.split('-')[2] || 'DD'} - {formNovaConta.tipoConta.toUpperCase()} - {formNovaConta.unidadeNome.toUpperCase() || 'UNIDADE'} - R$ {formNovaConta.valor || '0,00'}.pdf</strong>
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1">Observações</label>
                  <textarea
                    rows={2}
                    value={formNovaConta.observacoes}
                    onChange={(e) => {
                      const text = e.target.value;
                      setFormNovaConta((prev) => ({ ...prev, observacoes: text }));
                      if (!tipoManualModificado && text.trim()) {
                        const regraMatch = encontrarRegraAplicavel({ observacoes: text }, text, regrasImportacao);
                        if (regraMatch) {
                          const tipoPelaRegra = resolverTipoContaDeRegra(regraMatch, tiposConta);
                          if (tipoPelaRegra) {
                            if (!tiposConta.includes(tipoPelaRegra)) {
                              setTiposConta((prev) => [...prev, tipoPelaRegra]);
                              cadastrarNovoTipoConta(tipoPelaRegra);
                            }
                            setFormNovaConta((prev) => ({ ...prev, tipoConta: tipoPelaRegra }));
                            setCamposDetectadosArquivo((prev) => {
                              const semTipo = prev.filter((p) => !p.startsWith('Tipo de Conta'));
                              return [...semTipo, `Tipo de Conta (Regra: "${regraMatch.palavra_chave}")`];
                            });
                          }
                        }
                      }
                    }}
                    placeholder="Observações complementares..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  />
                </div>
              </div>
            )}

            <DialogFooter className="pt-2 border-t border-gray-100 flex items-center justify-between sm:justify-between w-full">
              <span className="text-xs text-gray-500 font-medium">
                {arquivosLote.length > 1 ? `${arquivosLote.length} contas prontas para cadastro` : ''}
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    setModalNovaContaAberto(false);
                    setArquivosLote([]);
                  }}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoConta}
                  className="px-5 py-2 rounded-xl bg-[#2952F3] text-xs font-bold text-white hover:bg-blue-700 shadow-sm disabled:opacity-70 flex items-center gap-1.5 cursor-pointer"
                >
                  {salvandoConta ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Salvando na nuvem Supabase...</span>
                    </>
                  ) : arquivosLote.length > 1 ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Cadastrar {arquivosLote.length} Contas na Nuvem</span>
                    </>
                  ) : (
                    <span>Cadastrar e Salvar na Nuvem</span>
                  )}
                </button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: EDITAR CONTA A PAGAR */}
      <Dialog open={modalEditarContaAberto} onOpenChange={setModalEditarContaAberto}>
        <DialogContent className="sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <Pencil className="w-5 h-5 text-[#2952F3]" />
              Editar Conta a Pagar
            </DialogTitle>
            <DialogDescription>
              Altere os dados da conta. As atualizações serão salvas de forma imediata e segura na nuvem Supabase.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEdicao} className="space-y-4 py-2">
            {erro && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center justify-between">
                <span>{erro}</span>
                <button type="button" onClick={() => setErro(null)} className="text-red-500 hover:text-red-700 ml-2 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Unidade *</label>
                <select
                  value={formEdicao.unidadeNome}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, unidadeNome: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  required
                >
                  <option value="">Selecione a Unidade</option>
                  {unidadesNomes.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Tipo de Conta *</label>
                <select
                  value={formEdicao.tipoConta}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, tipoConta: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  required
                >
                  {tiposConta.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-gray-700">Data de Vencimento *</label>
                  <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-md">
                    A partir de {mesAtualStr}/{anoAtualStr}
                  </span>
                </div>
                <input
                  type="date"
                  min={dataMinimaPermitida}
                  data-testid="input-vencimento-edicao"
                  value={formEdicao.dataVencimento}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormEdicao((prev) => ({ ...prev, dataVencimento: val }));
                    if (val && val < dataMinimaPermitida) {
                      const partes = val.split('-');
                      const mesVenc = partes[1] || '01';
                      const anoVenc = partes[0] || anoAtualStr;
                      const nomeMesVenc = MESES_NOMES[mesVenc] || `Mês ${mesVenc}`;
                      setErro(
                        `Não é permitido colocar contas com vencimento em meses anteriores (${nomeMesVenc}/${anoVenc}). Só é permitido alterar para datas do mês atual (${nomeMesAtual}/${anoAtualStr}) em diante.`
                      );
                    } else if (erro?.includes('meses anteriores')) {
                      setErro(null);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  required
                />
                <p className="text-[10px] text-gray-500 mt-1">
                  Permitido apenas contas do mês atual ({nomeMesAtual} de {anoAtualStr}) em diante.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Data de Emissão</label>
                <input
                  type="date"
                  value={formEdicao.dataEmissao}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, dataEmissao: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">Valor da Conta (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={formEdicao.valor}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, valor: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  required
                />
              </div>

              {/* ARQUIVO DO BOLETO ATUAL E SUBSTITUIÇÃO */}
              <div className="sm:col-span-2 space-y-2">
                <label className="block text-xs font-bold text-gray-700">
                  Arquivo do Boleto / Fatura
                </label>

                {contaEmEdicao?.arquivoConta && (
                  <div className="p-2.5 rounded-xl border border-blue-100 bg-blue-50/70 text-xs text-blue-900 flex items-center justify-between">
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="truncate font-medium">
                        {nomesArquivosEdicaoPreview.nomeBoleto || contaEmEdicao.arquivoConta.nome}
                      </span>
                    </div>
                    <span className="text-[10px] text-blue-600 uppercase font-bold shrink-0">Atual na Nuvem</span>
                  </div>
                )}

                {arquivoEdicaoContaFile ? (
                  <div className="flex items-center justify-between p-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate font-semibold text-emerald-950">{arquivoEdicaoContaFile.name}</span>
                      <span className="text-[10px] text-emerald-600">
                        ({(arquivoEdicaoContaFile.size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setArquivoEdicaoContaFile(null)}
                      className="p-1 rounded-lg text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      title="Desfazer substituição"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingEdicaoConta(true);
                    }}
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingEdicaoConta(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingEdicaoConta(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingEdicaoConta(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) setArquivoEdicaoContaFile(file);
                    }}
                    className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-3 cursor-pointer transition ${isDraggingEdicaoConta
                      ? 'border-[#2952F3] bg-blue-100/70 scale-[1.01]'
                      : 'border-gray-200 hover:border-[#2952F3] bg-gray-50/50 hover:bg-blue-50/20'
                      }`}
                  >
                    <Upload className="w-5 h-5 text-gray-400 mb-1" />
                    <span className="text-[11px] font-bold text-gray-700">Substituir arquivo do boleto (arraste ou clique)</span>
                    <span className="text-[10px] text-gray-400">PDF, JPG ou PNG até 25MB</span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setArquivoEdicaoContaFile(file);
                      }}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* DADOS DE QUITAÇÃO (SE A CONTA ESTIVER PAGA) */}
              {contaEmEdicao?.status === 'PAGO' && (
                <div className="sm:col-span-2 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-950 font-bold text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Informações de Quitação / Pagamento Realizado</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-emerald-900 mb-1">Data Pagamento</label>
                      <input
                        type="date"
                        value={formEdicao.dataPagamento}
                        onChange={(e) => setFormEdicao((prev) => ({ ...prev, dataPagamento: e.target.value }))}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-white text-xs text-gray-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-emerald-900 mb-1">Valor Pago (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={formEdicao.valorPago}
                        onChange={(e) => setFormEdicao((prev) => ({ ...prev, valorPago: e.target.value }))}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-white text-xs font-bold text-gray-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-emerald-900 mb-1">Forma</label>
                      <select
                        value={formEdicao.formaPagamento}
                        onChange={(e) => setFormEdicao((prev) => ({ ...prev, formaPagamento: e.target.value }))}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-white text-xs text-gray-900 focus:outline-none"
                      >
                        <option value="PIX">PIX</option>
                        <option value="BOLETO">Boleto Bancário</option>
                        <option value="TED">Transferência TED</option>
                        <option value="CARTAO_DEBITO">Cartão de Débito</option>
                        <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                        <option value="DINHEIRO">Dinheiro</option>
                      </select>
                    </div>
                  </div>

                  {/* COMPROVANTE ATUAL E SUBSTITUIÇÃO */}
                  <div className="space-y-1.5 pt-1 border-t border-emerald-200/60">
                    <label className="block text-[11px] font-bold text-emerald-900">
                      Comprovante de Pagamento
                    </label>

                    {contaEmEdicao?.arquivoComprovante && (
                      <div className="p-2 rounded-xl border border-emerald-200 bg-white text-xs text-emerald-950 flex items-center justify-between">
                        <div className="flex items-center gap-2 truncate">
                          <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate text-[11px] font-medium">
                            {nomesArquivosEdicaoPreview.nomeComprovante || contaEmEdicao.arquivoComprovante.nome}
                          </span>
                        </div>
                        <span className="text-[10px] text-emerald-700 font-bold shrink-0">Salvo na Nuvem</span>
                      </div>
                    )}

                    {arquivoEdicaoComprovanteFile ? (
                      <div className="flex items-center justify-between p-2 rounded-xl border border-emerald-300 bg-emerald-100 text-xs">
                        <span className="truncate font-semibold text-emerald-950">{arquivoEdicaoComprovanteFile.name}</span>
                        <button
                          type="button"
                          onClick={() => setArquivoEdicaoComprovanteFile(null)}
                          className="p-1 text-emerald-800 hover:bg-emerald-200 rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingEdicaoComprovante(true);
                        }}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingEdicaoComprovante(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingEdicaoComprovante(false);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingEdicaoComprovante(false);
                          const file = e.dataTransfer.files?.[0];
                          if (file) setArquivoEdicaoComprovanteFile(file);
                        }}
                        className={`flex items-center justify-center gap-2 border border-dashed rounded-xl p-2 cursor-pointer transition text-[11px] text-emerald-800 font-bold ${isDraggingEdicaoComprovante
                          ? 'border-emerald-500 bg-emerald-100/80 scale-[1.01]'
                          : 'border-emerald-300 hover:border-emerald-500 bg-white/60 hover:bg-white'
                          }`}
                      >
                        <Upload className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Substituir Comprovante (arraste ou clique)</span>
                        <input
                          type="file"
                          accept=".pdf,image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) setArquivoEdicaoComprovanteFile(file);
                          }}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={formEdicao.observacoes}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, observacoes: e.target.value }))}
                  placeholder="Observações complementares..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalEditarContaAberto(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEdicao}
                className="px-5 py-2 rounded-xl bg-[#2952F3] text-xs font-bold text-white hover:bg-blue-700 shadow-sm disabled:opacity-70 flex items-center gap-1.5 cursor-pointer"
              >
                {salvandoEdicao ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando Alterações...</span>
                  </>
                ) : (
                  <span>Salvar Alterações</span>
                )}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: CADASTRAR NOVO TIPO DE CONTA */}
      <Dialog open={modalNovoTipoAberto} onOpenChange={setModalNovoTipoAberto}>
        <DialogContent className="sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[92dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <Plus className="w-5 h-5 text-[#2952F3]" />
              Novo Tipo de Conta
            </DialogTitle>
            <DialogDescription>
              Cadastre uma nova categoria/tipo de conta para a sua matriz. Esta lista é sincronizada automaticamente com o catálogo oficial em Configurações do Financeiro.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCadastrarNovoTipoConta} className="space-y-4 py-2">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Nome do Tipo de Conta *</label>
              <input
                type="text"
                value={novoTipoNome}
                onChange={(e) => {
                  setNovoTipoNome(e.target.value);
                  if (erroNovoTipo) setErroNovoTipo(null);
                }}
                placeholder="Ex.: Segurança Patrimonial"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                autoFocus
                required
              />
            </div>

            {erroNovoTipo && (
              <p className="text-xs text-red-600 font-semibold">{erroNovoTipo}</p>
            )}

            <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100 text-[11px] text-blue-900">
              <div className="flex items-center justify-between mb-2">
                <p className="font-bold text-blue-950">Tipos existentes ({tiposConta.length}):</p>
                <span className="text-[10px] text-blue-600 font-medium">Clique no X para excluir</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                {tiposConta.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-900 text-[11px] font-semibold shadow-2xs hover:border-red-300 transition-colors"
                  >
                    <span>{t}</span>
                    <button
                      type="button"
                      onClick={() => handleExcluirTipoConta(t)}
                      title={`Excluir tipo "${t}"`}
                      className="flex h-4 w-4 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalNovoTipoAberto(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#2952F3] text-xs font-bold text-white hover:bg-blue-700 shadow-sm cursor-pointer"
              >
                Salvar Tipo de Conta
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: DAR BAIXA / ANEXAR COMPROVANTE */}
      <Dialog open={modalBaixaAberto} onOpenChange={setModalBaixaAberto}>
        <DialogContent className="sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[92dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-800 font-bold">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Dar Baixa & Arquivar Comprovante
            </DialogTitle>
            <DialogDescription>
              Confirme o pagamento. O boleto e o comprovante serão movidos para a pasta 'Arquivos Digitais' no OneDrive.
            </DialogDescription>
          </DialogHeader>

          {contaSelecionadaBaixa && (
            <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200 text-xs space-y-1">
              <p><strong>Unidade:</strong> {contaSelecionadaBaixa.unidadeNome}</p>
              <p><strong>Conta:</strong> {contaSelecionadaBaixa.tipoConta}</p>
              <p><strong>Valor Original:</strong> {formatMoney(contaSelecionadaBaixa.valor)}</p>
            </div>
          )}

          <form onSubmit={handleConfirmarBaixa} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Data do Pagamento *</label>
                <input
                  type="date"
                  value={formBaixa.dataPagamento}
                  onChange={(e) => setFormBaixa((prev) => ({ ...prev, dataPagamento: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Valor Pago (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={formBaixa.valorPago}
                  onChange={(e) => setFormBaixa((prev) => ({ ...prev, valorPago: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">Forma de Pagamento</label>
                <select
                  value={formBaixa.formaPagamento}
                  onChange={(e) => setFormBaixa((prev) => ({ ...prev, formaPagamento: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="PIX">PIX</option>
                  <option value="TRANSFERÊNCIA">Transferência Bancária</option>
                  <option value="BOLETO">Boleto Pago</option>
                  <option value="CARTÃO">Cartão Corporativo</option>
                  <option value="DÉBITO AUTOMÁTICO">Débito Automático</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                {renderAreaUploadComprovante()}
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalBaixaAberto(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoBaixa}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm disabled:opacity-70 flex items-center gap-1.5"
              >
                {salvandoBaixa ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Arquivando na nuvem Supabase...</span>
                  </>
                ) : (
                  <span>Confirmar Pagamento & Arquivar</span>
                )}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: VISUALIZAR ARQUIVO & MODO LADO A LADO: BOLETO + BAIXA (TOTALMENTE RESPONSIVO) */}
      <Dialog
        open={modalVisualizarArquivoAberto}
        onOpenChange={(open) => {
          setModalVisualizarArquivoAberto(open);
          if (!open) setModoDivididoBoletoBaixa(false);
        }}
      >
        <DialogContent
          className={`${modoDivididoBoletoBaixa
            ? 'w-[98vw] sm:max-w-none lg:max-w-[1480px] xl:max-w-[1600px] h-[94vh] max-h-[96vh]'
            : 'w-[96vw] sm:max-w-none md:max-w-4xl lg:max-w-5xl h-[92vh] max-h-[94vh]'
            } flex flex-col p-3 sm:p-4 overflow-hidden transition-all duration-150`}
        >
          <DialogHeader className="shrink-0 pb-2 border-b border-gray-100">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-[#2952F3] shrink-0" />
                <div>
                  <DialogTitle className="text-sm sm:text-base font-bold text-gray-900">
                    {arquivoVisualizando?.titulo || 'Visualização do Arquivo'}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500">
                    {modoDivididoBoletoBaixa ? (
                      <>
                        <span className="md:hidden">
                          Escaneie o código de barras no celular e anexe o comprovante abaixo.
                        </span>
                        <span className="hidden md:inline">
                          Escaneie o código de barras no celular e anexe o comprovante à direita.
                        </span>
                      </>
                    ) : (
                      'Visualização ampliada do documento, detalhes e caminho de arquivamento.'
                    )}
                  </DialogDescription>
                </div>
              </div>
            </div>
          </DialogHeader>

          {arquivoVisualizando && (
            <div className="flex-1 min-h-0 overflow-hidden py-1">
              {modoDivididoBoletoBaixa ? (
                /* MODO LADO A LADO: BOLETO NA ESQUERDA (7 cols) + FORMULÁRIO NA DIREITA (5 cols) */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 h-full min-h-0 overflow-y-auto lg:overflow-hidden">
                  {/* ESQUERDA: BOLETO DIRETO E COMPLETO */}
                  <div className="lg:col-span-7 min-w-0 min-h-[380px] lg:min-h-0 lg:h-full flex flex-col overflow-hidden">
                    {renderVisualizadorDocumento()}
                  </div>

                  {/* DIREITA: FORMULÁRIO DE BAIXA (RESPONSIVO E COM BOTÃO SEMPRE ACESSÍVEL) */}
                  <div className="lg:col-span-5 min-w-0 lg:h-full flex flex-col justify-between rounded-2xl border-2 border-emerald-300 bg-white p-3 sm:p-4 shadow-sm overflow-hidden">
                    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-1 space-y-2.5">
                      <div className="flex items-center gap-2.5 pb-2 border-b border-gray-100">
                        <div className="p-2 rounded-xl bg-emerald-600 text-white shadow-2xs shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs sm:text-sm font-extrabold text-gray-900">Quitação & Arquivamento</h4>
                          <p className="text-[11px] text-gray-500">Confira o valor e anexe o comprovante após pagar no banco</p>
                        </div>
                      </div>

                      {contaSelecionadaBaixa && (
                        <div className="p-2.5 sm:p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-950">
                              {contaSelecionadaBaixa.tipoConta}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-900 font-bold text-[10px]">
                              {contaSelecionadaBaixa.unidadeNome}
                            </span>
                          </div>

                          <div className="flex items-baseline justify-between pt-1 border-t border-emerald-100">
                            <span className="text-xs font-bold text-gray-700">Valor a Pagar:</span>
                            <span className="text-xl sm:text-2xl font-black text-emerald-800">
                              {formatMoney(contaSelecionadaBaixa.valor)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-xs text-gray-600">
                            <span>Vencimento Oficial:</span>
                            <span className="font-bold text-gray-900">
                              {contaSelecionadaBaixa.dataVencimento.split('-').reverse().join('/')}
                              {contaSelecionadaBaixa.dataVencimento < hojeIso && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-red-100 text-red-800 border border-red-200">
                                  ATRASADA
                                </span>
                              )}
                            </span>
                          </div>
                        </div>
                      )}

                      <form id="form-baixa-lado-a-lado" onSubmit={handleConfirmarBaixa} className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-bold text-gray-800 mb-1">Data do Pagamento *</label>
                            <input
                              type="date"
                              value={formBaixa.dataPagamento}
                              onChange={(e) => setFormBaixa((prev) => ({ ...prev, dataPagamento: e.target.value }))}
                              className="w-full px-2.5 py-2 rounded-xl border border-gray-300 bg-white text-xs sm:text-sm font-semibold text-gray-900 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                              required
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-gray-800 mb-1">Valor Pago (R$) *</label>
                            <input
                              type="number"
                              step="0.01"
                              value={formBaixa.valorPago}
                              onChange={(e) => setFormBaixa((prev) => ({ ...prev, valorPago: e.target.value }))}
                              className="w-full px-2.5 py-2 rounded-xl border border-gray-300 bg-white text-xs sm:text-sm font-extrabold text-gray-900 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-gray-800 mb-1">Forma de Pagamento Utilizada</label>
                          <select
                            value={formBaixa.formaPagamento}
                            onChange={(e) => setFormBaixa((prev) => ({ ...prev, formaPagamento: e.target.value }))}
                            className="w-full px-2.5 py-2 rounded-xl border border-gray-300 bg-white text-xs sm:text-sm font-bold text-gray-900 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                          >
                            <option value="PIX">PIX (Chave ou QR Code)</option>
                            <option value="BOLETO">Boleto Bancário Pago</option>
                            <option value="TRANSFERÊNCIA">Transferência Bancária (TED/DOC)</option>
                            <option value="CARTÃO">Cartão Corporativo</option>
                            <option value="DÉBITO AUTOMÁTICO">Débito Automático em Conta</option>
                          </select>
                        </div>

                        {renderAreaUploadComprovante()}
                      </form>
                    </div>

                    <div className="shrink-0 pt-2.5 border-t border-gray-200 flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => setModoDivididoBoletoBaixa(false)}
                        className="py-2.5 px-3.5 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 bg-gray-50 hover:bg-gray-100 transition cursor-pointer shrink-0"
                      >
                        Voltar
                      </button>
                      <button
                        type="submit"
                        form="form-baixa-lado-a-lado"
                        disabled={salvandoBaixa}
                        className="flex-1 min-w-0 py-2.5 px-3 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-xs sm:text-sm font-extrabold text-white transition shadow-md disabled:opacity-70 flex items-center justify-center gap-1.5 cursor-pointer text-center"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span className="truncate">{salvandoBaixa ? 'Salvando...' : 'Confirmar Pagamento & Concluir'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* MODO NORMAL DO MODAL DE VISUALIZAÇÃO: DIRETO E SEM POLUIÇÃO */
                <div className="flex-1 h-full min-h-0 flex flex-col">
                  {renderVisualizadorDocumento()}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => handleAbrirEmNovaAba(arquivoVisualizando?.url, arquivoVisualizando?.nome)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs sm:text-sm font-extrabold text-white transition shadow-sm cursor-pointer"
              title="Abrir folha em tela cheia numa nova aba do navegador"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Tela Cheia</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* MODAL DE CARREGAMENTO & PROCESSAMENTO DE FILTROS */}
      <Dialog open={modalCarregandoAberto} onOpenChange={() => { }}>
        <DialogContent
          aria-describedby="dialog-carregamento-desc"
          className="max-w-sm w-full p-6 sm:p-8 rounded-3xl border border-blue-100 bg-white/95 backdrop-blur-xl shadow-2xl text-center flex flex-col items-center justify-center space-y-4 [&>button]:hidden"
        >
          <div className="relative flex items-center justify-center w-20 h-20">
            <div className="absolute inset-0 rounded-full bg-blue-100/70 animate-ping opacity-60" />
            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#2952F3] to-blue-400 opacity-20 blur-md" />
            <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#2952F3] to-blue-700 flex items-center justify-center shadow-lg shadow-blue-500/25">
              <RefreshCw className="w-8 h-8 text-white animate-spin" />
            </div>
          </div>

          <div className="space-y-1.5 w-full">
            <DialogTitle className="text-base sm:text-lg font-extrabold text-gray-900 tracking-tight">
              Carregando Contas a Pagar
            </DialogTitle>
            <DialogDescription id="dialog-carregamento-desc" className="text-xs font-semibold text-[#2952F3]">
              {textoCarregamento}
            </DialogDescription>
            {subtextoCarregamento && (
              <p className="text-[11px] text-gray-500 pt-0.5">
                {subtextoCarregamento}
              </p>
            )}
          </div>

          <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden relative">
            <div className="h-full bg-gradient-to-r from-[#2952F3] via-blue-500 to-indigo-600 rounded-full animate-pulse w-full" />
          </div>

          <div className="flex items-center gap-1.5 text-[10px] text-gray-400 font-medium">
            <Cloud className="w-3.5 h-3.5 text-emerald-500" />
            <span>Nuvem Supabase • Multi-Matriz Ativo</span>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL GERAR PDF DE BOLETO (FEBRABAN) */}
      <ModalBoletoParaPdf
        open={modalBoletoPdfAberto}
        onOpenChange={setModalBoletoPdfAberto}
        unidadesNomes={unidadesNomes}
        tiposConta={tiposConta}
        onLancarContaPagar={handleLancarBoletoPdfGerado}
      />

    </div>
  );
}
