import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cloud,
  Columns,
  Copy,
  Download,
  Eye,
  FileCheck,
  FileText,
  Filter,
  FolderArchive,
  FolderOpen,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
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
import { useSidebar } from '../../components/ui/sidebar';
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
} from '../../utils/contasPagarOneDriveApi';
import {
  carregarContasPagarDoSupabase,
  obterContaPagarDoSupabase,
  salvarContaPagarNoSupabase,
  liquidarContaPagarNoSupabase,
  excluirContaPagarDoSupabase,
  baixarBackupLocalContas,
  obterEscopoMatrizTenant,
  uploadArquivoParaSupabaseNuvem,
  sincronizarComprovanteComDespesas,
  sincronizarTodasContasPagasComDespesas,
} from '../../services/contasPagarSupabaseService';
import {
  financeiroListarCatalogos,
  financeiroListarTiposCatalogo,
  financeiroAdicionarTipoCatalogo,
  financeiroExcluirTipoCatalogo,
} from '../../utils/financeiroApi';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import { deduplicarUnidades } from '../../utils/unidadesOficiais';
import { extrairDadosDoNomeArquivoConta } from '../../utils/contasPagarNomeParser';

// Hook com fallback seguro caso o componente seja montado fora de um SidebarProvider (ex: testes)
function useSafeSidebar() {
  try {
    return useSidebar();
  } catch {
    return {
      open: true,
      setOpen: () => {},
      toggleSidebar: () => {},
      state: 'expanded' as const,
      isMobile: false,
      openMobile: false,
      setOpenMobile: () => {},
    };
  }
}

// Chave do sessionStorage para persistir filtros durante a sessão do navegador
export const SESSION_KEY_FILTROS_CONTAS_PAGAR = 'financeiro_contas_pagar_filtros';

// Chave do sessionStorage para persistir o cache de contas carregadas durante a sessão
export const SESSION_KEY_CACHE_CONTAS_PAGAR = 'financeiro_contas_pagar_sessao_cache';

export function obterContasSessaoCache(): ContaPagarItem[] {
  try {
    if (typeof window !== 'undefined') {
      const raw = sessionStorage.getItem(SESSION_KEY_CACHE_CONTAS_PAGAR);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    }
  } catch {
    // fallback seguro
  }
  return [];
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
  const [loading, setLoading] = useState<boolean>(contasIniciaisSessao.length === 0);
  const [sincronizandoNuvem, setSincronizandoNuvem] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Sincroniza o cache da sessão sempre que contas forem atualizadas
  useEffect(() => {
    if (contas.length > 0) {
      salvarContasSessaoCache(contas);
    }
  }, [contas]);

  // Modal de Backup e Segurança da Nuvem
  const [modalBackupAberto, setModalBackupAberto] = useState(false);

  // Modal Novo Tipo de Conta
  const [modalNovoTipoAberto, setModalNovoTipoAberto] = useState(false);
  const [novoTipoNome, setNovoTipoNome] = useState('');
  const [erroNovoTipo, setErroNovoTipo] = useState<string | null>(null);

  // Modal de Filtros
  const [modalFiltrosAberto, setModalFiltrosAberto] = useState(false);

  // Modal de Carregamento & Sincronização
  const [modalCarregandoAberto, setModalCarregandoAberto] = useState(false);
  const [textoCarregamento, setTextoCarregamento] = useState('Carregando lançamentos...');
  const [subtextoCarregamento, setSubtextoCarregamento] = useState<string | null>(null);

  // Filtros Ativos
  const hoje = new Date();
  const mesAtualStr = String(hoje.getMonth() + 1).padStart(2, '0');
  const anoAtualStr = String(hoje.getFullYear());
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

  // Filtros Pendentes para o Modal de Seleção e Barra de Filtros
  const [tempFiltroAno, setTempFiltroAno] = useState<string>(() => filtrosIniciais.filtroAno);
  const [tempFiltroMes, setTempFiltroMes] = useState<string>(() => filtrosIniciais.filtroMes);
  const [tempFiltroUnidade, setTempFiltroUnidade] = useState<string>(() => filtrosIniciais.filtroUnidade);
  const [tempFiltroTipoConta, setTempFiltroTipoConta] = useState<string>(() => filtrosIniciais.filtroTipoConta);
  const [tempFiltroStatus, setTempFiltroStatus] = useState<string>(() => filtrosIniciais.filtroStatus);
  const [tempTermoBusca, setTempTermoBusca] = useState<string>(() => filtrosIniciais.termoBusca);

  // Modo Tela Dividida (Otimizado para Meia-Tela ao lado do WhatsApp Web)
  const [modoTelaDividida, setModoTelaDividida] = useState<boolean>(() => {
    try {
      return localStorage.getItem('modo_tela_dividida_contas_pagar') === 'true';
    } catch {
      return false;
    }
  });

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
      unidadeNome: 'UNIDADE PATOS',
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

  // Lista de tipos de conta filtrados pela pesquisa em tempo real
  const tiposFiltradosNovaConta = useMemo(() => {
    if (!buscaTipoNovaConta.trim()) return tiposConta;
    const termo = buscaTipoNovaConta.toLowerCase().trim();
    return tiposConta.filter((t) => t.toLowerCase().includes(termo));
  }, [tiposConta, buscaTipoNovaConta]);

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

  // Alternar Modo Tela Dividida e recolher/abrir a Sidebar automaticamente
  const toggleModoTelaDividida = () => {
    setModoTelaDividida((prev) => {
      const proximo = !prev;
      try {
        localStorage.setItem('modo_tela_dividida_contas_pagar', String(proximo));
      } catch {}
      if (proximo) {
        sidebar.setOpen(false);
      } else {
        sidebar.setOpen(true);
      }
      return proximo;
    });
  };

  // Se o usuário entrou com o modo de tela dividida ativo, fecha a sidebar automaticamente
  useEffect(() => {
    if (modoTelaDividida) {
      sidebar.setOpen(false);
    }
  }, [modoTelaDividida]);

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
    const dadosExtraidos = extrairDadosDoNomeArquivoConta(
      fileParaUsar.name,
      unidadesNomes,
      tiposConta,
      Number(anoAtualStr)
    );

    setCamposDetectadosArquivo(dadosExtraidos.detectados);

    setFormNovaConta((prev) => {
      let novaData = prev.dataVencimento;
      if (dadosExtraidos.dataVencimento) {
        novaData = dadosExtraidos.dataVencimento < dataMinimaPermitida
          ? dataMinimaPermitida
          : dadosExtraidos.dataVencimento;
      }

      return {
        ...prev,
        arquivoNome: fileParaUsar.name,
        dataVencimento: novaData,
        unidadeNome: dadosExtraidos.unidadeNome || prev.unidadeNome,
        tipoConta: dadosExtraidos.tipoConta || prev.tipoConta,
        valor: dadosExtraidos.valor || prev.valor,
      };
    });

    if (dadosExtraidos.detectados.length > 0) {
      setFeedback(`Arquivo "${fileParaUsar.name}" anexado! Identificado no nome: ${dadosExtraidos.detectados.join(', ')}.`);
    } else {
      setFeedback(`Arquivo "${fileParaUsar.name}" anexado com sucesso!`);
    }

    setTimeout(() => {
      setFeedback((prev) => (prev?.includes('anexado') ? null : prev));
    }, 3500);
  };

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
      // Se o modal de Nova Conta estiver aberto, captura imagem ou arquivo colado
      if (modalNovaContaAberto) {
        const items = e.clipboardData?.items;
        if (!items) return;

        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.indexOf('image') !== -1 || item.kind === 'file') {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              processarArquivoConta(file);
              return;
            }
          }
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
  }, [modalNovaContaAberto, modalBaixaAberto, modoDivididoBoletoBaixa, contaSelecionadaBaixa, arquivoVisualizando, formNovaConta.tipoConta]);

  // Sincroniza tipos de conta com o catálogo oficial em /app/financeiro/configuracoes (chave "tipo")
  const sincronizarTiposCatalogoOficial = useCallback(async () => {
    try {
      let listaTipos: string[] = [];
      try {
        const catalogos = await financeiroListarCatalogos();
        if (Array.isArray(catalogos?.tipo) && catalogos.tipo.length > 0) {
          listaTipos = catalogos.tipo;
        }
      } catch {}

      if (listaTipos.length === 0) {
        try {
          const tiposDiretos = await financeiroListarTiposCatalogo();
          if (Array.isArray(tiposDiretos) && tiposDiretos.length > 0) {
            listaTipos = tiposDiretos;
          }
        } catch {}
      }

      if (listaTipos.length > 0) {
        const tiposFormatados = Array.from(
          new Set(listaTipos.map((t) => String(t || '').trim()).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        if (tiposFormatados.length > 0) {
          setTiposConta(tiposFormatados);
          setFormNovaConta((prev) => {
            if (!prev.tipoConta || !tiposFormatados.includes(prev.tipoConta)) {
              return { ...prev, tipoConta: tiposFormatados[0] || '' };
            }
            return prev;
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
        const [resultadoContas, resultadoUnidades] = await Promise.allSettled([
          carregarContasPagarDoSupabase(),
          listarUnidades(),
        ]);

        if (!ativo) return;

        if (resultadoContas.status === 'fulfilled' && Array.isArray(resultadoContas.value)) {
          if (resultadoContas.value.length > 0 || contasIniciaisSessao.length === 0) {
            setContas(resultadoContas.value);
            salvarContasSessaoCache(resultadoContas.value);
          }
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
    return deduplicarUnidades([
      ...unidades.map((u) => u.nome),
      ...contas.map((c) => c.unidadeNome),
    ]);
  }, [unidades, contas]);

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

  // Lista filtrada para a aba "Depósito para Pagamento" e "Arquivos Digitais Pagos"
  // Regra: as contas e comprovantes só aparecem se o usuário selecionar algum filtro
  const contasDepositoFiltradas = useMemo(() => {
    if (!temFiltroAtivo) {
      return [];
    }

    return contas
      .filter((c) => {
        // Na aba Depósito, listamos contas com status PENDENTE ou VENCIDO (ou todas se selecionado)
        if (abaAtiva === 'deposito' && c.status === 'PAGO') return false;
        if (abaAtiva === 'arquivos_digitais' && c.status !== 'PAGO') return false;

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
  }, [contas, abaAtiva, filtroAno, filtroMes, filtroUnidade, filtroTipoConta, filtroStatus, termoBusca, temFiltroAtivo]);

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
    const dataHojeIso = hoje.toISOString().split('T')[0];
    const dataVencPadrao = dataHojeIso < dataMinimaPermitida ? dataMinimaPermitida : dataHojeIso;
    setFormNovaConta((prev) => ({
      ...prev,
      dataVencimento: prev.dataVencimento < dataMinimaPermitida ? dataVencPadrao : prev.dataVencimento,
    }));
    void sincronizarTiposCatalogoOficial();
    setModalNovaContaAberto(true);
  };

  // Cadastrar nova conta com Salvamento Otimista Instantâneo (Zero espera)
  const handleCadastrarConta = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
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

      const novaContaId = `cp-${crypto.randomUUID()}`;
      const nova: ContaPagarItem = {
        id: novaContaId,
        matrizId: obterEscopoMatrizTenant(),
        unidadeId: `u-${formNovaConta.unidadeNome.toLowerCase().replace(/\s+/g, '-')}`,
        unidadeNome: formNovaConta.unidadeNome,
        tipoConta: formNovaConta.tipoConta,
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
      const dataHojeIso = hoje.toISOString().split('T')[0];
      const dataVencPadrao = dataHojeIso < dataMinimaPermitida ? dataMinimaPermitida : dataHojeIso;
      setFormNovaConta({
        unidadeNome: unidadesNomes[0] || '',
        tipoConta: TIPOS_CONTA_PADRAO[0],
        dataVencimento: dataVencPadrao,
        dataEmissao: dataHojeIso,
        valor: '',
        observacoes: '',
        arquivoNome: '',
      });

      // Feedback imediato
      setFeedback(`Conta de ${nova.tipoConta} (${nova.unidadeNome}) cadastrada com sucesso!`);

      // 2. SINCRONIZAÇÃO EM SEGUNDO PLANO (Background upload seguro para a nuvem)
      salvarContaPagarNoSupabase(nova, arquivoParaUpload || undefined)
        .then((contaSalvaNaNuvem) => {
          setContas(listarContasPagar());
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
        } catch {}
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

      // Sincronizar com /app/financeiro/despesas se for conta paga
      if (contaAtualizada.status === 'PAGO' && contaAtualizada.arquivoComprovante) {
        try {
          await sincronizarComprovanteComDespesas(contaAtualizada);
        } catch (despErr) {
          console.warn('Falha ao sincronizar despesa na edição:', despErr);
        }
      }

      setContas(listarContasPagar());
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

  // Abrir Modal de Seleção de Filtros
  const handleAbrirModalFiltros = () => {
    setTempFiltroAno(filtroAno);
    setTempFiltroMes(filtroMes);
    setTempFiltroUnidade(filtroUnidade);
    setTempFiltroTipoConta(filtroTipoConta);
    setTempFiltroStatus(filtroStatus);
    setTempTermoBusca(termoBusca);
    setModalFiltrosAberto(true);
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

    // Fecha o modal de filtros se estiver aberto
    setModalFiltrosAberto(false);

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

  // Excluir Conta
  const handleExcluir = async (contaId: string) => {
    if (confirm('Deseja realmente remover este lançamento de conta a pagar?')) {
      await excluirContaPagarDoSupabase(contaId);
      setContas(listarContasPagar());
      setFeedback('Lançamento removido com sucesso da nuvem e do dispositivo.');
      setTimeout(() => {
        setFeedback((prev) => (prev === 'Lançamento removido com sucesso da nuvem e do dispositivo.' ? null : prev));
      }, 1500);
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
    contaObj?: ContaPagarItem
  ) => {
    setModoDivididoBoletoBaixa(false);

    const isUrlValida = (u?: string) =>
      Boolean(u && u !== '#' && !u.startsWith('#') && (u.startsWith('blob:') || u.startsWith('data:') || u.startsWith('http') || u.length > 15));

    // 1. Se a URL já for válida com o arquivo completo (blob, dataURL ou nuvem)
    if (isUrlValida(url)) {
      setArquivoVisualizando({ titulo, nome, pathOneDrive, url, webUrl, conta: contaObj });
      setModalVisualizarArquivoAberto(true);
      return;
    }

    // 2. Se a URL fornecida for '#' ou ausente, busca do cache em memória local antes de ir à rede
    const tipo = ehComprovante ? 'comprovante' : 'conta';
    const urlCache = contaId ? obterUrlPdfDoCacheMemoria(contaId, tipo) : undefined;
    if (isUrlValida(urlCache)) {
      setArquivoVisualizando({ titulo, nome, pathOneDrive, url: urlCache, webUrl, conta: contaObj });
      setModalVisualizarArquivoAberto(true);
      return;
    }

    const arqReal =
      (contaId ? obterArquivoRealDoCacheMemoria(contaId, tipo) : undefined) ||
      obterArquivoRealDoCacheMemoria(nome);
    if (arqReal) {
      try {
        const novaUrlBlob = URL.createObjectURL(arqReal);
        if (contaId) {
          registrarArquivoNoCacheMemoria(contaId, tipo, novaUrlBlob, arqReal);
        }
        setArquivoVisualizando({ titulo, nome, pathOneDrive, url: novaUrlBlob, webUrl, conta: contaObj });
        setModalVisualizarArquivoAberto(true);
        return;
      } catch {}
    }

    // 3. Se a URL for '#' e não estiver na memória, abre o modal e busca na nuvem Supabase
    setArquivoVisualizando({ titulo, nome, pathOneDrive, url: undefined, webUrl, conta: contaObj });
    setModalVisualizarArquivoAberto(true);
    setCarregandoPdfVisualizacao(true);

    try {
      if (contaId) {
        const contaCompleta = await obterContaPagarDoSupabase(contaId);
        const urlEncontrada = ehComprovante
          ? contaCompleta?.arquivoComprovante?.url
          : contaCompleta?.arquivoConta?.url;

        if (isUrlValida(urlEncontrada)) {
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
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar PDF do Supabase:', e);
    } finally {
      setCarregandoPdfVisualizacao(false);
    }
  };

  // Abrir documento em nova aba com compatibilidade total para Chromium/Brave/Firefox (evita tela cinza de dataURL)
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

        const novaAba = window.open('', '_blank');
        if (novaAba) {
          novaAba.document.write(`
            <!DOCTYPE html>
            <html lang="pt-BR">
              <head>
                <meta charset="utf-8">
                <title>${nomeArquivo || 'Visualização do Documento'}</title>
                <style>
                  * { margin: 0; padding: 0; box-sizing: border-box; }
                  html, body { width: 100%; height: 100%; background: #323639; overflow: hidden; }
                  iframe { width: 100%; height: 100%; border: none; display: block; }
                </style>
              </head>
              <body>
                <iframe src="${blobUrl}" title="${nomeArquivo || 'Documento'}"></iframe>
              </body>
            </html>
          `);
          novaAba.document.close();
          return;
        }

        // Fallback caso pop-up direto seja barrado
        const a = document.createElement('a');
        a.href = blobUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('Erro ao abrir documento em nova aba:', err);
      window.open(url, '_blank');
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
  const renderAreaUploadComprovante = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-bold text-gray-700">
          Arquivo do Comprovante de Pagamento *
        </label>
        <span className="text-[10px] font-semibold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-full flex items-center gap-1 border border-emerald-200">
          <Sparkles className="w-3 h-3 text-emerald-600" />
          Ctrl + V direto do WhatsApp
        </span>
      </div>

      {arquivoComprovanteFile ? (
        <div className="p-3 rounded-2xl border border-emerald-300 bg-emerald-50/90 flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2.5 overflow-hidden">
            {previewComprovanteUrl ? (
              <img
                src={previewComprovanteUrl}
                alt="Prévia do comprovante"
                className="w-12 h-12 rounded-xl object-cover border border-emerald-300 bg-white shrink-0 shadow-xs"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0">
                <FileCheck className="w-5 h-5 text-emerald-700" />
              </div>
            )}
            <div className="truncate">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold text-emerald-950 truncate">{arquivoComprovanteFile.name}</p>
                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-200 text-emerald-900 shrink-0">
                  Capturado
                </span>
              </div>
              <p className="text-[10px] text-emerald-700">
                {(arquivoComprovanteFile.size / 1024).toFixed(1)} KB • Pronto para upload e arquivamento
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
            className="text-gray-400 hover:text-red-600 p-1.5 rounded-xl hover:bg-white/80 transition cursor-pointer shrink-0"
            title="Remover arquivo"
          >
            <X className="w-4 h-4" />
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
          className={`flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-2xl cursor-pointer transition text-center ${
            isDraggingComprovante
              ? 'border-emerald-500 bg-emerald-100/70 scale-[1.01]'
              : 'border-emerald-300/80 bg-emerald-50/40 hover:bg-emerald-50/80 hover:border-emerald-500'
          }`}
        >
          <div className="p-2.5 rounded-2xl bg-emerald-100 text-emerald-700 mb-2 shadow-2xs">
            <Upload className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-gray-900">
            Copie no WhatsApp e aperte <kbd className="px-1.5 py-0.5 rounded-md bg-white border border-gray-300 text-gray-800 text-[10px] font-mono shadow-2xs">Ctrl + V</kbd>
          </span>
          <span className="text-[11px] text-emerald-800 font-semibold mt-0.5">
            ou arraste o arquivo do comprovante para cá
          </span>
          <span className="text-[10px] text-gray-500 mt-1">
            Aceita imagem ou PDF sem precisar salvar no PC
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

  // Renderização do Visualizador do Documento (Boleto/Comprovante)
  const renderVisualizadorDocumento = () => {
    if (carregandoPdfVisualizacao) {
      return (
        <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-8 flex flex-col items-center justify-center flex-1 min-h-[350px] space-y-3">
          <RefreshCw className="w-8 h-8 text-[#2952F3] animate-spin" />
          <p className="text-sm font-bold text-gray-900">Carregando arquivo da Nuvem Supabase...</p>
          <p className="text-xs text-gray-500">Recuperando documento em alta resolução...</p>
        </div>
      );
    }

    if (arquivoVisualizando?.url && arquivoVisualizando.url !== '#') {
      return (
        <div className="rounded-2xl border border-gray-200 overflow-hidden bg-gray-900/5 p-1 sm:p-2 flex flex-col items-center justify-center flex-1 min-h-[350px]">
          {arquivoVisualizando.url.startsWith('data:image/') || /\.(png|jpg|jpeg|webp)$/i.test(arquivoVisualizando.nome) ? (
            <img
              src={arquivoVisualizando.url}
              alt={arquivoVisualizando.nome}
              className="max-h-[60vh] w-auto rounded-xl object-contain shadow-xs"
            />
          ) : (
            <iframe
              src={arquivoVisualizando.url}
              title={arquivoVisualizando.nome}
              className="w-full h-[58vh] min-h-[350px] rounded-xl border border-gray-200 bg-white"
            />
          )}
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 flex flex-col items-center justify-center flex-1 min-h-[280px] text-center space-y-3">
        <FileText className="w-10 h-10 text-amber-600" />
        <p className="text-sm font-bold text-gray-900">Documento em Processamento na Nuvem</p>
        <p className="text-xs text-gray-600 max-w-md">
          O arquivo <strong>{arquivoVisualizando?.nome}</strong> está registrado na nuvem da matriz.
        </p>
        <button
          type="button"
          onClick={() => handleSincronizarNuvem()}
          className="px-4 py-2 rounded-xl bg-[#2952F3] text-white text-xs font-bold shadow-xs hover:bg-blue-700 transition flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Sincronizar Nuvem Agora</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* CABEÇALHO */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/app/financeiro?visao=contas')}
            className="p-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 transition cursor-pointer shadow-2xs"
            title="Voltar ao Hub de Arquivos Digitais"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                Contas a Pagar & Arquivos Digitais
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-[#2952F3]">
                Multi-Matriz
              </span>
            </div>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Gestão automatizada de boletos, depósitos de pagamentos e arquivamento seguro na nuvem Supabase.
            </p>
          </div>
        </div>

        {/* STATUS DA NUVEM & BACKUP */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* BOTÃO MODO TELA DIVIDIDA (WHATSAPP) */}
          <button
            type="button"
            onClick={toggleModoTelaDividida}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl border text-xs font-bold transition shadow-2xs cursor-pointer ${
              modoTelaDividida
                ? 'border-[#2952F3] bg-[#2952F3] text-white shadow-blue-500/20'
                : 'border-blue-200 bg-blue-50/80 text-[#2952F3] hover:bg-blue-100'
            }`}
            title={
              modoTelaDividida
                ? 'Voltar ao modo padrão (expandido)'
                : 'Ativar Modo Tela Dividida (otimizado para usar lado a lado com WhatsApp Web, recolhe a barra lateral e compacta visual)'
            }
          >
            <Columns className="w-4 h-4" />
            <span>{modoTelaDividida ? 'Modo Dividido: Ativo' : 'Modo Tela Dividida (WhatsApp)'}</span>
            {modoTelaDividida && <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />}
          </button>

          <button
            type="button"
            onClick={() => setModalBackupAberto(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition shadow-2xs cursor-pointer"
            title="Ver status da nuvem Supabase e gerenciar backups"
          >
            <Cloud className="w-4 h-4 text-emerald-600" />
            <span>Nuvem Supabase Ativa</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </button>

          <button
            type="button"
            onClick={handleSincronizarNuvem}
            disabled={sincronizandoNuvem}
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl border border-blue-200 bg-blue-50/90 hover:bg-blue-100 text-xs font-bold text-[#2952F3] transition shadow-2xs cursor-pointer disabled:opacity-60"
            title="Recarregar e sincronizar todas as contas da nuvem Supabase"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoNuvem ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{sincronizandoNuvem ? 'Sincronizando...' : 'Sincronizar'}</span>
          </button>

          <button
            type="button"
            onClick={handleBaixarBackup}
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 transition shadow-2xs cursor-pointer"
            title="Fazer download imediato de segurança dos registros"
          >
            <Download className="w-4 h-4 text-[#2952F3]" />
            <span className="hidden sm:inline">Backup dos Arquivos</span>
          </button>

          <button
            type="button"
            onClick={handleAbrirModalFiltros}
            className="flex items-center gap-2 px-3.5 py-2 rounded-2xl border border-blue-200 bg-white hover:bg-blue-50/80 text-xs font-bold text-[#2952F3] transition shadow-2xs cursor-pointer"
            title="Selecionar filtros de competência, unidade e tipo de conta"
          >
            <Filter className="w-4 h-4" />
            <span>Filtrar Contas</span>
          </button>

          <button
            type="button"
            onClick={handleAbrirNovaConta}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#2952F3] to-[#1D4ED8] text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nova Conta a Pagar
          </button>
        </div>
      </div>

      {/* FEEDBACK / ALERTA */}
      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-xs font-bold text-emerald-900 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {erro && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-900 flex items-center justify-between shadow-xs">
          <span>{erro}</span>
          <button type="button" onClick={() => setErro(null)} className="text-red-700 hover:text-red-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* CARDS DE KPIS - MODO DIVIDIDO COMPACTO vs MODO NORMAL EXPANDIDO */}
      {modoTelaDividida ? (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-blue-200 bg-white shadow-xs text-xs overflow-x-auto">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
            <span className="font-semibold text-gray-500 text-[11px] uppercase">A Pagar (Pendentes):</span>
            <strong className="text-amber-950 font-extrabold">{formatMoney(kpis.totalPendente)}</strong>
            <span className="text-[10px] text-gray-500">({kpis.qtdPendentes} contas)</span>
          </div>

          <div className="h-4 w-px bg-gray-200 shrink-0" />

          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="font-semibold text-gray-500 text-[11px] uppercase">Quitadas:</span>
            <strong className="text-emerald-950 font-extrabold">{formatMoney(kpis.totalPago)}</strong>
            <span className="text-[10px] text-gray-500">({kpis.qtdPagas} contas)</span>
          </div>

          <div className="h-4 w-px bg-gray-200 shrink-0" />

          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2952F3] shrink-0" />
            <span className="font-semibold text-gray-500 text-[11px] uppercase">Total Período:</span>
            <strong className="text-blue-950 font-extrabold">{formatMoney(kpis.totalGeralMes)}</strong>
          </div>

          <button
            type="button"
            onClick={toggleModoTelaDividida}
            className="ml-auto text-[11px] font-bold text-[#2952F3] hover:underline shrink-0"
          >
            Modo Normal ↗
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-3xl border border-amber-200 bg-linear-to-br from-amber-50/90 via-white to-yellow-50/40 p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                Depósito para Pagamento (Pendentes)
              </span>
              <span className="p-2.5 rounded-2xl bg-amber-100 text-amber-700">
                <Clock className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-3">
              <h3 className="text-2xl font-extrabold text-amber-950">
                {formatMoney(kpis.totalPendente)}
              </h3>
              <p className="text-xs text-amber-700 font-semibold mt-1">
                {kpis.qtdPendentes} conta(s) aguardando quitação
              </p>
            </div>
          </div>

          <div className="rounded-3xl border border-emerald-200 bg-linear-to-br from-emerald-50/90 via-white to-green-50/40 p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                Arquivos Digitais (Pagas & Quitado)
              </span>
              <span className="p-2.5 rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-3">
              <h3 className="text-2xl font-extrabold text-emerald-950">
                {formatMoney(kpis.totalPago)}
              </h3>
              <p className="text-xs text-emerald-700 font-semibold mt-1">
                {kpis.qtdPagas} conta(s) com comprovante arquivado
              </p>
            </div>
          </div>

          <div className="rounded-3xl border border-blue-200 bg-linear-to-br from-blue-50/90 via-white to-indigo-50/40 p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-900">
                {filtroMes !== 'todos'
                  ? `Total do Mês (${MESES_NOMES[filtroMes] || filtroMes})`
                  : 'Total do Período (Todos os Meses)'}
              </span>
              <span className="p-2.5 rounded-2xl bg-blue-100 text-[#2952F3]">
                <Receipt className="w-5 h-5" />
              </span>
            </div>
            <div className="mt-3">
              <h3 className="text-2xl font-extrabold text-blue-950">
                {formatMoney(kpis.totalGeralMes)}
              </h3>
              <p className="text-xs text-blue-700 font-semibold mt-1">
                {filtroMes !== 'todos'
                  ? `Competência ${filtroMes}/${filtroAno !== 'todos' ? filtroAno : 'Todos'}`
                  : `Lançamentos cadastrados: ${contas.length} no total`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ABAS: DEPÓSITO PARA PAGAMENTO vs ARQUIVOS DIGITAIS */}
      <div className="rounded-3xl border border-[#E5E8F0] bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2 p-1 rounded-2xl bg-gray-100/80 border border-gray-200 max-w-fit">
            <button
              type="button"
              onClick={() => alternarAba('deposito')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                abaAtiva === 'deposito'
                  ? 'bg-white text-[#2952F3] shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <FolderOpen className="w-4 h-4" />
              <span>Depósito para Pagamento</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-800 font-extrabold">
                {kpis.qtdPendentes}
              </span>
            </button>

            <button
              type="button"
              onClick={() => alternarAba('arquivos_digitais')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                abaAtiva === 'arquivos_digitais'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-gray-600 hover:text-emerald-700 hover:bg-white/60'
              }`}
              title="Acessar acervo de Arquivos Digitais Pagos"
            >
              <FolderArchive className="w-4 h-4 text-emerald-600" />
              <span>Arquivos Digitais Pagos</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-extrabold">
                {kpis.qtdPagas}
              </span>
            </button>
          </div>

          <div className="text-xs text-gray-500 font-medium">
            {abaAtiva === 'deposito' ? (
              <span>Pastas na Nuvem: <strong className="text-gray-800">Depósito para pagamento / [Mês]</strong></span>
            ) : (
              <span>Pastas na Nuvem: <strong className="text-gray-800">Arquivos Digitais [ANO] / [Mês] / [Unidade] / [Tipo Conta]</strong></span>
            )}
          </div>
        </div>

        {/* BARRA DE FILTROS COM BOTÃO DE AÇÃO E MODAL */}
        <div className="space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-end gap-3">
            {/* BOTÃO PRINCIPAL DE ABERTURA DO MODAL DE FILTROS */}
            <div className="shrink-0">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Painel Completo</label>
              <button
                type="button"
                onClick={handleAbrirModalFiltros}
                className="w-full lg:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2952F3] to-[#1D4ED8] text-white text-xs font-bold shadow-md shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer"
              >
                <Filter className="w-4 h-4" />
                <span>Selecionar Filtros</span>
              </button>
            </div>

            {/* SELETORES RÁPIDOS NA BARRA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 flex-1">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Ano</label>
                <select
                  value={tempFiltroAno}
                  onChange={(e) => setTempFiltroAno(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todos">Todos os Anos</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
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

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Busca Rápida</label>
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
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-medium text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  />
                </div>
              </div>
            </div>

            {/* BOTÃO DE AÇÃO APLICAR FILTROS QUE ABRE O MODAL DE CARREGAMENTO */}
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => handleAplicarFiltrosComCarregamento()}
                className="w-full lg:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                title="Aplicar filtros selecionados e carregar registros"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Aplicar Filtros</span>
              </button>
            </div>
          </div>
        </div>

        {/* INDICADOR DE FILTROS ATIVOS */}
        {temFiltroAtivo && (
          <div className="flex items-center justify-between p-2.5 rounded-2xl bg-blue-50/70 border border-blue-100 text-xs">
            <span className="text-blue-900 font-semibold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
              Filtro ativo: exibindo {contasDepositoFiltradas.length} registro(s) encontrados
            </span>
            <button
              type="button"
              onClick={() => {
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
              }}
              className="inline-flex items-center gap-1 text-[#2952F3] hover:text-blue-800 font-bold hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpar Filtros</span>
            </button>
          </div>
        )}

        {/* TABELA DE CONTAS */}
        <div className="rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden shadow-2xs">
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
                    <td colSpan={abaAtiva === 'arquivos_digitais' ? 9 : 7} className="text-center py-10 text-gray-400">
                      Nenhum lançamento encontrado para os filtros selecionados.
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
                        {conta.dataVencimento.split('-').reverse().join('/')}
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
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            PAGO
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                            PENDENTE
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 min-w-[200px] max-w-[260px]">
                        <div className="flex flex-col gap-1.5">
                          {/* Boleto / Conta */}
                          <div className="flex items-center justify-between gap-1 p-1.5 rounded-xl border border-blue-100 bg-blue-50/50 hover:bg-blue-100/60 transition group">
                            <button
                              type="button"
                              onClick={() => handleVisualizarArquivo('Boleto / Fatura', conta.arquivoConta.nome, conta.arquivoConta.pathOneDrive, conta.arquivoConta.url, conta.arquivoConta.webUrl, conta.id, false, conta)}
                              className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-900 truncate hover:underline text-left flex-1 cursor-pointer"
                              title={`Visualizar ${conta.arquivoConta.nome}`}
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                              <span className="truncate">{conta.arquivoConta.nome}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVisualizarArquivo('Boleto / Fatura', conta.arquivoConta.nome, conta.arquivoConta.pathOneDrive, conta.arquivoConta.url, conta.arquivoConta.webUrl, conta.id, false, conta)}
                              className="p-1 rounded-lg text-blue-600 hover:bg-blue-200/60 transition shrink-0 cursor-pointer"
                              title="Visualizar Arquivo do Boleto"
                            >
                              <Eye className="w-3.5 h-3.5" />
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
                          {conta.status === 'PENDENTE' && (
                            <button
                              type="button"
                              onClick={() => handleAbrirBaixa(conta)}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition flex items-center gap-1 shadow-2xs cursor-pointer"
                              title="Dar Baixa e Anexar Comprovante"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Pagar</span>
                            </button>
                          )}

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
      </div>

      {/* MODAL 1: CADASTRAR NOVA CONTA (DEPÓSITO PARA PAGAMENTO) */}
      <Dialog
        open={modalNovaContaAberto}
        onOpenChange={(aberto) => {
          setModalNovaContaAberto(aberto);
          if (!aberto) setIsDraggingConta(false);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <Receipt className="w-5 h-5 text-[#2952F3]" />
              Nova Conta a Pagar
            </DialogTitle>
            <DialogDescription>
              Lance o boleto/fatura. O arquivo é protegido e arquivado com segurança na nuvem Supabase em 'Depósito para pagamento'.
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

            {camposDetectadosArquivo.length > 0 && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5 shadow-2xs">
                <Sparkles className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-950">Preenchimento Automático pelo Nome do Arquivo</span>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Unidade *</label>
                <select
                  value={formNovaConta.unidadeNome}
                  onChange={(e) => setFormNovaConta((prev) => ({ ...prev, unidadeNome: e.target.value }))}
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
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-gray-700">Tipo de Conta *</label>
                  <div className="flex items-center gap-2">
                    <Link
                      to="/app/financeiro/configuracoes"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-semibold text-gray-500 hover:text-[#2952F3] hover:underline"
                      title="Gerenciar tipos no catálogo oficial de Configurações (/app/financeiro/configuracoes)"
                    >
                      Configurações
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setErroNovoTipo(null);
                        setNovoTipoNome('');
                        setModalNovoTipoAberto(true);
                      }}
                      className="text-[10px] font-bold text-[#2952F3] hover:underline cursor-pointer"
                    >
                      + Novo tipo
                    </button>
                  </div>
                </div>

                {/* Filtro de Pesquisa em Tempo Real */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    data-testid="input-filtro-tipo-conta"
                    placeholder="Pesquisar tipo de conta..."
                    value={buscaTipoNovaConta}
                    onChange={(e) => setBuscaTipoNovaConta(e.target.value)}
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
                    onChange={(e) => setFormNovaConta((prev) => ({ ...prev, tipoConta: e.target.value }))}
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
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        processarArquivoConta(file);
                      }
                    }}
                    className={`flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-2xl cursor-pointer transition text-center ${
                      isDraggingConta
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
                      PDF, PNG, JPG (Será enviado ao OneDrive da Matriz) • Suporta <kbd className="px-1.5 py-0.5 rounded-md bg-white border border-gray-300 text-gray-800 text-[10px] font-mono shadow-2xs">Ctrl + V</kbd>
                    </span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          processarArquivoConta(file);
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
                  onChange={(e) => setFormNovaConta((prev) => ({ ...prev, observacoes: e.target.value }))}
                  placeholder="Observações complementares..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalNovaContaAberto(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoConta}
                className="px-5 py-2 rounded-xl bg-[#2952F3] text-xs font-bold text-white hover:bg-blue-700 shadow-sm disabled:opacity-70 flex items-center gap-1.5"
              >
                {salvandoConta ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando na nuvem Supabase...</span>
                  </>
                ) : (
                  <span>Cadastrar e Salvar na Nuvem</span>
                )}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: EDITAR CONTA A PAGAR */}
      <Dialog open={modalEditarContaAberto} onOpenChange={setModalEditarContaAberto}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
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
                    className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-3 cursor-pointer transition ${
                      isDraggingEdicaoConta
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
                        className={`flex items-center justify-center gap-2 border border-dashed rounded-xl p-2 cursor-pointer transition text-[11px] text-emerald-800 font-bold ${
                          isDraggingEdicaoComprovante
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
        <DialogContent className="sm:max-w-md">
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
        <DialogContent className="sm:max-w-md">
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

      {/* MODAL 3: VISUALIZAR ARQUIVO & MODO LADO A LADO: BOLETO + BAIXA */}
      <Dialog
        open={modalVisualizarArquivoAberto}
        onOpenChange={(open) => {
          setModalVisualizarArquivoAberto(open);
          if (!open) setModoDivididoBoletoBaixa(false);
        }}
      >
        <DialogContent
          className={`${
            modoDivididoBoletoBaixa
              ? 'max-w-7xl sm:max-w-7xl w-[98vw] max-h-[96vh]'
              : 'max-w-4xl sm:max-w-5xl w-[96vw] max-h-[92vh]'
          } flex flex-col p-4 sm:p-6 overflow-hidden transition-all duration-200`}
        >
          <DialogHeader className="shrink-0 pb-1">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-[#2952F3]" />
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-gray-900">
                    {arquivoVisualizando?.titulo || 'Visualização do Arquivo'}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500">
                    {modoDivididoBoletoBaixa
                      ? 'Escaneie o código de barras no celular e anexe o comprovante à direita.'
                      : 'Visualização ampliada do documento, detalhes e caminho de arquivamento.'}
                  </DialogDescription>
                </div>
              </div>

              {/* BOTÃO MODO LADO A LADO SE FOR CONTA PENDENTE */}
              {arquivoVisualizando?.conta && arquivoVisualizando.conta.status === 'PENDENTE' && (
                <button
                  type="button"
                  onClick={() => {
                    if (!modoDivididoBoletoBaixa && arquivoVisualizando.conta) {
                      handlePrepararBaixaParaConta(arquivoVisualizando.conta);
                      setModoDivididoBoletoBaixa(true);
                    } else {
                      setModoDivididoBoletoBaixa(false);
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition shadow-sm cursor-pointer ${
                    modoDivididoBoletoBaixa
                      ? 'bg-emerald-800 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white animate-pulse'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {modoDivididoBoletoBaixa
                      ? 'Ocultar Baixa (Ver Apenas Boleto)'
                      : 'Pagar & Escanear (Lado a Lado)'}
                  </span>
                </button>
              )}
            </div>
          </DialogHeader>

          {arquivoVisualizando && (
            <div className="flex-1 overflow-y-auto py-2 pr-1">
              {modoDivididoBoletoBaixa ? (
                /* MODO LADO A LADO: BOLETO NA ESQUERDA (7 cols) + FORMULÁRIO NA DIREITA (5 cols) */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-[500px]">
                  {/* ESQUERDA: BOLETO */}
                  <div className="lg:col-span-7 flex flex-col gap-2 rounded-2xl border border-gray-200 bg-gray-50/50 p-3">
                    <div className="flex items-center justify-between text-xs pb-1 border-b border-gray-200">
                      <span className="font-bold text-gray-800 truncate" title={arquivoVisualizando.nome}>
                        📄 {arquivoVisualizando.nome}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                        <Smartphone className="w-3 h-3 text-emerald-700" />
                        Pronto para o Celular Escanear
                      </span>
                    </div>

                    {renderVisualizadorDocumento()}

                    <div className="flex items-center gap-2 pt-1">
                      {arquivoVisualizando.url && arquivoVisualizando.url !== '#' && (
                        <button
                          type="button"
                          onClick={() => handleAbrirEmNovaAba(arquivoVisualizando.url, arquivoVisualizando.nome)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-blue-200 bg-white text-[#2952F3] text-xs font-bold hover:bg-blue-50 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Abrir em Nova Aba</span>
                        </button>
                      )}
                      {arquivoVisualizando.url && arquivoVisualizando.url !== '#' && (
                        <button
                          type="button"
                          onClick={() => handleBaixarArquivoVisualizando(arquivoVisualizando.url, arquivoVisualizando.nome)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Baixar Arquivo</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* DIREITA: FORMULÁRIO DE BAIXA */}
                  <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
                    <div>
                      <div className="flex items-center gap-2 pb-2.5 border-b border-gray-100">
                        <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-gray-900">Dar Baixa & Arquivar Comprovante</h4>
                          <p className="text-[10px] text-gray-500">Cole com Ctrl+V ou arraste o comprovante recebido</p>
                        </div>
                      </div>

                      {contaSelecionadaBaixa && (
                        <div className="mt-3 p-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-gray-500">Unidade:</span>
                            <strong className="text-gray-800">{contaSelecionadaBaixa.unidadeNome}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-500">Conta:</span>
                            <strong className="text-gray-800">{contaSelecionadaBaixa.tipoConta}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-500">Valor Original:</span>
                            <strong className="text-blue-900">{formatMoney(contaSelecionadaBaixa.valor)}</strong>
                          </div>
                        </div>
                      )}

                      <form id="form-baixa-lado-a-lado" onSubmit={handleConfirmarBaixa} className="space-y-3 mt-3">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">Data Pagamento *</label>
                            <input
                              type="date"
                              value={formBaixa.dataPagamento}
                              onChange={(e) => setFormBaixa((prev) => ({ ...prev, dataPagamento: e.target.value }))}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-emerald-500"
                              required
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">Valor Pago (R$) *</label>
                            <input
                              type="number"
                              step="0.01"
                              value={formBaixa.valorPago}
                              onChange={(e) => setFormBaixa((prev) => ({ ...prev, valorPago: e.target.value }))}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:border-emerald-500"
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">Forma de Pagamento</label>
                          <select
                            value={formBaixa.formaPagamento}
                            onChange={(e) => setFormBaixa((prev) => ({ ...prev, formaPagamento: e.target.value }))}
                            className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-500"
                          >
                            <option value="PIX">PIX</option>
                            <option value="TRANSFERÊNCIA">Transferência Bancária</option>
                            <option value="BOLETO">Boleto Pago</option>
                            <option value="CARTÃO">Cartão Corporativo</option>
                            <option value="DÉBITO AUTOMÁTICO">Débito Automático</option>
                          </select>
                        </div>

                        {renderAreaUploadComprovante()}
                      </form>
                    </div>

                    <div className="pt-3 border-t border-gray-100 flex items-center gap-2 mt-3">
                      <button
                        type="button"
                        onClick={() => setModoDivididoBoletoBaixa(false)}
                        className="flex-1 py-2 px-3 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition"
                      >
                        Voltar
                      </button>
                      <button
                        type="submit"
                        form="form-baixa-lado-a-lado"
                        disabled={salvandoBaixa}
                        className="flex-2 py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white transition shadow-sm disabled:opacity-70 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{salvandoBaixa ? 'Arquivando...' : 'Confirmar Pagamento'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* MODO NORMAL DO MODAL DE VISUALIZAÇÃO */
                <div className="flex-1 flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs shrink-0">
                    <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 space-y-0.5">
                      <p className="font-bold text-blue-950 text-[11px]">Nome do Arquivo:</p>
                      <p className="text-blue-900 font-mono text-[11px] truncate" title={arquivoVisualizando.nome}>{arquivoVisualizando.nome}</p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 space-y-0.5">
                      <p className="font-bold text-gray-900 text-[11px]">Estrutura de Pastas na Nuvem:</p>
                      <p className="text-gray-700 font-mono text-[11px] truncate" title={arquivoVisualizando.pathOneDrive}>{arquivoVisualizando.pathOneDrive || 'Raiz do Sistema'}</p>
                    </div>
                  </div>

                  {renderVisualizadorDocumento()}

                  <div className="flex items-center gap-2 pt-1 shrink-0">
                    {arquivoVisualizando.url && arquivoVisualizando.url !== '#' && (
                      <button
                        type="button"
                        onClick={() => handleBaixarArquivoVisualizando(arquivoVisualizando.url, arquivoVisualizando.nome)}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 transition shadow-sm cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>Baixar Documento</span>
                      </button>
                    )}
                    {arquivoVisualizando.url && arquivoVisualizando.url !== '#' && (
                      <button
                        type="button"
                        onClick={() => handleAbrirEmNovaAba(arquivoVisualizando.url, arquivoVisualizando.nome)}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-blue-200 bg-blue-50 text-[#2952F3] text-xs font-bold hover:bg-blue-100 transition shadow-sm cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Abrir em Nova Aba ↗</span>
                      </button>
                    )}
                    {arquivoVisualizando.webUrl && (
                      <a
                        href={arquivoVisualizando.webUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2952F3] text-xs font-bold text-white hover:bg-blue-700 transition shadow-sm cursor-pointer"
                      >
                        <Cloud className="w-4 h-4" />
                        <span>Abrir na Nuvem ↗</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => {
                setModalVisualizarArquivoAberto(false);
                setModoDivididoBoletoBaixa(false);
              }}
              className="w-full px-4 py-2 rounded-xl bg-gray-900 text-xs font-bold text-white hover:bg-gray-800 transition cursor-pointer"
            >
              Fechar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: ARMAZENAMENTO EM NUVEM E BACKUPS SEGUROS (SUPABASE) */}
      <Dialog open={modalBackupAberto} onOpenChange={setModalBackupAberto}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-950 font-bold">
              <Cloud className="w-5 h-5 text-emerald-600" />
              Nuvem Supabase & Backups Garantidos
            </DialogTitle>
            <DialogDescription>
              Seus boletos, faturas e comprovantes são salvos de forma protegida e redundante na nuvem da matriz.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* CARD STATUS SEGURO */}
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-emerald-950 text-sm">Armazenamento em Nuvem Ativo</p>
                  <p className="text-emerald-850 font-medium">Infraestrutura Segura Supabase (AWS S3 + PostgreSQL)</p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-200 text-emerald-900 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                  Protegido
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-200/70 text-emerald-950">
                <div className="p-2 rounded-xl bg-white/70 border border-emerald-100">
                  <p className="text-[10px] text-gray-500 uppercase font-semibold">Contas Registradas</p>
                  <p className="text-base font-bold text-gray-900">{contas.length} contas</p>
                </div>
                <div className="p-2 rounded-xl bg-white/70 border border-emerald-100">
                  <p className="text-[10px] text-gray-500 uppercase font-semibold">Garantia de Backup</p>
                  <p className="text-base font-bold text-emerald-700">100% Retido</p>
                </div>
              </div>
            </div>

            {/* ORGANIZAÇÃO DE PASTAS */}
            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-2 text-gray-700">
              <p className="font-bold text-gray-900 text-xs">Estrutura Automática de Organização:</p>
              <p>📂 <strong>Entrada de Boletos:</strong> <code>Depósito para pagamento / [Mês]</code></p>
              <p>📂 <strong>Após o Pagamento:</strong> <code>Arquivos Digitais [ANO] / [Mês] / [Unidade] / [Tipo Conta]</code></p>
              <p className="text-[11px] text-gray-500">
                Ao dar baixa em uma conta e anexar o comprovante, o sistema move o boleto automaticamente para a pasta final de arquivos digitais.
              </p>
            </div>

            {/* AÇÕES DE BACKUP E SINCRONIZAÇÃO */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleBaixarBackup}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white font-bold text-xs shadow-md hover:scale-[1.01] active:scale-[0.99] transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Baixar Cópia de Segurança Completa (Backup JSON)</span>
              </button>

              <button
                type="button"
                onClick={handleSincronizarNuvem}
                disabled={sincronizandoNuvem}
                className="w-full py-2 px-3 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#2952F3] font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sincronizandoNuvem ? 'animate-spin' : ''}`} />
                <span>{sincronizandoNuvem ? 'Sincronizando com a Nuvem...' : 'Sincronizar Agora com o Banco em Nuvem'}</span>
              </button>
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setModalBackupAberto(false)}
              className="w-full px-4 py-2 rounded-xl bg-gray-900 text-xs font-bold text-white hover:bg-gray-800 transition"
            >
              Fechar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE CARREGAMENTO & PROCESSAMENTO DE FILTROS */}
      <Dialog open={modalCarregandoAberto} onOpenChange={() => {}}>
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

      {/* MODAL DE SELEÇÃO DE FILTROS */}
      <Dialog open={modalFiltrosAberto} onOpenChange={setModalFiltrosAberto}>
        <DialogContent className="max-w-lg w-full p-6 rounded-3xl border border-gray-100 bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
                <Filter className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-gray-900">
                  Filtrar Contas a Pagar & Arquivos
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500">
                  Selecione os critérios desejados e clique no botão para carregar os registros.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {/* ANO */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1.5">
                Ano de Competência
              </label>
              <div className="grid grid-cols-3 gap-2">
                {['todos', '2026', '2025'].map((anoOp) => (
                  <button
                    key={anoOp}
                    type="button"
                    onClick={() => setTempFiltroAno(anoOp)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition border cursor-pointer ${
                      tempFiltroAno === anoOp
                        ? 'bg-[#2952F3] text-white border-[#2952F3] shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {anoOp === 'todos' ? 'Todos os Anos' : anoOp}
                  </button>
                ))}
              </div>
            </div>

            {/* MÊS DE COMPETÊNCIA */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600">
                  Mês de Competência
                </label>
                <button
                  type="button"
                  onClick={() => setTempFiltroMes('todos')}
                  className="text-[10px] font-bold text-[#2952F3] hover:underline cursor-pointer"
                >
                  Selecionar Todos
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {Object.entries(MESES_NOMES).map(([cod, nome]) => {
                  const isAtivo = tempFiltroMes === cod;
                  return (
                    <button
                      key={cod}
                      type="button"
                      onClick={() => setTempFiltroMes(cod)}
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition border truncate cursor-pointer ${
                        isAtivo
                          ? 'bg-[#2952F3] text-white border-[#2952F3] shadow-xs'
                          : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                      }`}
                      title={nome}
                    >
                      {nome.split(' - ')[1] || nome}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* UNIDADE & TIPO DE CONTA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Unidade
                </label>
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
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Tipo de Conta
                </label>
                <select
                  value={tempFiltroTipoConta}
                  onChange={(e) => setTempFiltroTipoConta(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todos">Todos os Tipos</option>
                  {tiposConta.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* STATUS & BUSCA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Status
                </label>
                <select
                  value={tempFiltroStatus}
                  onChange={(e) => setTempFiltroStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="todos">Todos os Status</option>
                  <option value="PENDENTE">Pendentes (Depósito)</option>
                  <option value="PAGO">Pagas (Quitado)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Busca Rápida
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={tempTermoBusca}
                    onChange={(e) => setTempTermoBusca(e.target.value)}
                    placeholder="Nome do arquivo, tipo..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-medium text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setTempFiltroAno('todos');
                setTempFiltroMes('todos');
                setTempFiltroUnidade('todas');
                setTempFiltroTipoConta('todos');
                setTempFiltroStatus('todos');
                setTempTermoBusca('');
              }}
              className="w-full sm:w-auto px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 transition cursor-pointer"
            >
              Limpar Campos
            </button>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setModalFiltrosAberto(false)}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleAplicarFiltrosComCarregamento()}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2952F3] to-[#1D4ED8] text-xs font-bold text-white shadow-md shadow-blue-500/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Aplicar Filtros e Carregar</span>
              </button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
