import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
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
  ContaPagarItem,
  MESES_NOMES,
  TIPOS_CONTA_PADRAO,
} from '../../types/contasPagar';
import {
  cadastrarNovoTipoConta,
  excluirTipoConta,
  listarContasPagar,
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
  obterDoCofrePermanenteBd,
} from '../../services/contasPagarSupabaseService';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import { deduplicarUnidades } from '../../utils/unidadesOficiais';

export default function FinanceiroArquivosDigitaisPagos() {
  const navigate = useNavigate();

  // Estados principais
  const [contas, setContas] = useState<ContaPagarItem[]>(listarContasPagar());
  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [tiposConta, setTiposConta] = useState<string[]>(listarTiposConta());
  const [loading, setLoading] = useState<boolean>(false);
  const [sincronizandoNuvem, setSincronizandoNuvem] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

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
  const [textoCarregamento, setTextoCarregamento] = useState('Carregando arquivos digitais...');
  const [subtextoCarregamento, setSubtextoCarregamento] = useState<string | null>(null);

  // Filtros Ativos Exclusivos de Arquivos Digitais Pagos
  const hoje = new Date();
  const mesAtualStr = String(hoje.getMonth() + 1).padStart(2, '0');
  const anoAtualStr = String(hoje.getFullYear());

  const [filtroAno, setFiltroAno] = useState<string>(anoAtualStr);
  const [filtroMes, setFiltroMes] = useState<string>(mesAtualStr);
  const [filtroUnidade, setFiltroUnidade] = useState<string>('todas');
  const [filtroTipoConta, setFiltroTipoConta] = useState<string>('todos');
  const [termoBusca, setTermoBusca] = useState<string>('');

  // Filtros Pendentes para o Modal de Seleção
  const [tempFiltroAno, setTempFiltroAno] = useState<string>(anoAtualStr);
  const [tempFiltroMes, setTempFiltroMes] = useState<string>(mesAtualStr);
  const [tempFiltroUnidade, setTempFiltroUnidade] = useState<string>('todas');
  const [tempFiltroTipoConta, setTempFiltroTipoConta] = useState<string>('todos');
  const [tempTermoBusca, setTempTermoBusca] = useState<string>('');

  // Modais de Operação
  const [modalVisualizarArquivoAberto, setModalVisualizarArquivoAberto] = useState(false);
  const [arquivoVisualizando, setArquivoVisualizando] = useState<{
    titulo: string;
    nome: string;
    pathOneDrive?: string;
    url?: string;
    webUrl?: string;
  } | null>(null);
  const [carregandoPdfVisualizacao, setCarregandoPdfVisualizacao] = useState(false);

  // Modal de Edição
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

  // Carregar e sincronizar dados com o Supabase
  useEffect(() => {
    const carregar = async () => {
      try {
        setLoading(true);
        const listaContas = await carregarContasPagarDoSupabase();
        setContas(listaContas);

        try {
          const listaUnidades = await listarUnidades();
          setUnidades(listaUnidades);
        } catch {
          // fallback se API de unidades falhar
        }
      } catch (e: any) {
        setErro(e?.message || 'Erro ao carregar arquivos digitais.');
      } finally {
        setLoading(false);
      }
    };

    carregar();
  }, []);

  // Limpar automaticamente mensagens de feedback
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

  // Lista de unidades disponíveis estritamente deduplicadas
  const unidadesNomes = useMemo(() => {
    return deduplicarUnidades([
      ...unidades.map((u) => u.nome),
      ...contas.map((c) => c.unidadeNome),
    ]);
  }, [unidades, contas]);

  // Verifica se o usuário selecionou algum dos filtros
  const temFiltroAtivo = useMemo(() => {
    return (
      filtroAno !== 'todos' ||
      filtroMes !== 'todos' ||
      filtroUnidade !== 'todas' ||
      filtroTipoConta !== 'todos' ||
      termoBusca.trim().length > 0
    );
  }, [filtroAno, filtroMes, filtroUnidade, filtroTipoConta, termoBusca]);

  // Lista filtrada estritamente para contas pagas / arquivos digitais
  const contasPagasFiltradas = useMemo(() => {
    if (!temFiltroAtivo) {
      return [];
    }

    return contas
      .filter((c) => {
        // Exclusivo para contas pagas
        if (c.status !== 'PAGO') return false;

        if (filtroAno !== 'todos' && c.anoCompetencia !== filtroAno) return false;
        if (filtroMes !== 'todos' && c.mesCompetencia !== filtroMes) return false;
        if (filtroUnidade !== 'todas' && c.unidadeNome !== filtroUnidade) return false;
        if (filtroTipoConta !== 'todos' && c.tipoConta !== filtroTipoConta) return false;

        if (termoBusca.trim()) {
          const t = termoBusca.toLowerCase();
          const matchUnidade = c.unidadeNome.toLowerCase().includes(t);
          const matchTipo = c.tipoConta.toLowerCase().includes(t);
          const matchArquivo = c.arquivoConta.nome.toLowerCase().includes(t);
          const matchComprovante = c.arquivoComprovante?.nome.toLowerCase().includes(t);
          if (!matchUnidade && !matchTipo && !matchArquivo && !matchComprovante) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Ordenação cronológica crescente pela data de pagamento (ou vencimento)
        const dataA = a.dataPagamento || a.dataVencimento;
        const dataB = b.dataPagamento || b.dataVencimento;
        const comp = dataA.localeCompare(dataB);
        if (comp !== 0) return comp;
        return (a.valorPago || a.valor) - (b.valorPago || b.valor);
      });
  }, [contas, filtroAno, filtroMes, filtroUnidade, filtroTipoConta, termoBusca, temFiltroAtivo]);

  // KPIs
  const kpis = useMemo(() => {
    const pagas = contas.filter((c) => c.status === 'PAGO');
    const totalPago = pagas.reduce((acc, c) => acc + (c.valorPago || c.valor), 0);
    const comComprovante = pagas.filter((c) => c.arquivoComprovante && c.arquivoComprovante.url).length;

    return {
      quantidadePagas: pagas.length,
      totalPago,
      comComprovante,
    };
  }, [contas]);

  // Formatação monetária
  const formatMoney = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
  };

  // Abrir Modal de Edição
  const handleAbrirEdicao = (conta: ContaPagarItem) => {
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
        unidadeNome: formEdicao.unidadeNome,
        tipoConta: formEdicao.tipoConta,
        dataVencimento: formEdicao.dataVencimento,
        dataEmissao: formEdicao.dataEmissao,
        valor: valorNum,
        observacoes: formEdicao.observacoes,
        mesCompetencia: mesComp,
        anoCompetencia: anoComp,
        updatedAt: new Date().toISOString(),
      };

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

      // Se houver substituição do arquivo de boleto ou renomeação do boleto existente
      if (arquivoEdicaoContaFile) {
        const nomeArq = novoNomeBoleto || arquivoEdicaoContaFile.name;
        const uploadRes = await uploadArquivoParaSupabaseNuvem(
          `contas_pagar/deposito/${mesComp}/${nomeArq}`,
          arquivoEdicaoContaFile
        );
        const pathBoleto = `${obterPathOneDriveArquivosDigitais({ ano: anoComp, mes: mesComp, unidadeNome: contaAtualizada.unidadeNome, tipoConta: contaAtualizada.tipoConta })}/${nomeArq}`;
        contaAtualizada.arquivoConta = {
          nome: nomeArq,
          url: uploadRes.url,
          pathOneDrive: pathBoleto,
          tamanhoBytes: uploadRes.tamanhoBytes,
        };
        registrarArquivoNoCacheMemoria(contaAtualizada.id, 'conta', uploadRes.url, arquivoEdicaoContaFile);
        registrarArquivoNoCacheMemoria(nomeArq, 'conta', uploadRes.url, arquivoEdicaoContaFile);
      } else if (contaAtualizada.arquivoConta && novoNomeBoleto) {
        const urlExistente = contaAtualizada.arquivoConta.url;
        const blobExistente =
          obterArquivoRealDoCacheMemoria(contaEmEdicao.id, 'conta') ||
          obterArquivoRealDoCacheMemoria(contaEmEdicao.arquivoConta.nome);

        const pathBoleto = `${obterPathOneDriveArquivosDigitais({ ano: anoComp, mes: mesComp, unidadeNome: contaAtualizada.unidadeNome, tipoConta: contaAtualizada.tipoConta })}/${novoNomeBoleto}`;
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

      // Se houver substituição do comprovante ou renomeação do comprovante existente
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

      await salvarContaPagarNoSupabase(contaAtualizada);
      setContas(listarContasPagar());
      setFeedback(`Lançamento de ${contaAtualizada.tipoConta} (${contaAtualizada.unidadeNome}) atualizado com sucesso!`);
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
    setTempTermoBusca(termoBusca);
    setModalFiltrosAberto(true);
  };

  // Aplicar Filtros com Abertura do Modal de Carregamento Ultra Rápido (180ms)
  const handleAplicarFiltrosComCarregamento = async (opcoes?: {
    ano?: string;
    mes?: string;
    unidade?: string;
    tipoConta?: string;
    busca?: string;
  }) => {
    const fAno = opcoes?.ano ?? tempFiltroAno;
    const fMes = opcoes?.mes ?? tempFiltroMes;
    const fUnidade = opcoes?.unidade ?? tempFiltroUnidade;
    const fTipo = opcoes?.tipoConta ?? tempFiltroTipoConta;
    const fBusca = opcoes?.busca ?? tempTermoBusca;

    setModalFiltrosAberto(false);

    const mesNome = fMes !== 'todos' ? (MESES_NOMES[fMes] || `Mês ${fMes}`) : 'Todos os Meses';
    const anoNome = fAno !== 'todos' ? fAno : 'Todos os Anos';
    setTextoCarregamento(`Filtrando arquivos de ${mesNome} / ${anoNome}`);
    setSubtextoCarregamento(
      fUnidade !== 'todas'
        ? `Unidade: ${fUnidade}`
        : 'Aplicando filtros nos arquivos quitados...'
    );
    setModalCarregandoAberto(true);

    try {
      if (contas.length === 0) {
        const listaAtualizada = await carregarContasPagarDoSupabase();
        setContas(listaAtualizada);
      }

      setFiltroAno(fAno);
      setFiltroMes(fMes);
      setFiltroUnidade(fUnidade);
      setFiltroTipoConta(fTipo);
      setTermoBusca(fBusca);

      setTempFiltroAno(fAno);
      setTempFiltroMes(fMes);
      setTempFiltroUnidade(fUnidade);
      setTempFiltroTipoConta(fTipo);
      setTempTermoBusca(fBusca);

      await new Promise((resolve) => setTimeout(resolve, 180));
    } catch (err: any) {
      setErro(err?.message || 'Erro ao carregar e filtrar arquivos.');
    } finally {
      setModalCarregandoAberto(false);
    }
  };

  // Sincronizar com Supabase
  const handleSincronizarNuvem = async () => {
    try {
      setSincronizandoNuvem(true);
      setTextoCarregamento('Sincronizando Arquivos com a Nuvem Supabase');
      setSubtextoCarregamento('Atualizando registros e arquivos digitais...');
      setModalCarregandoAberto(true);
      const lista = await carregarContasPagarDoSupabase();
      setContas(lista);
      setFeedback(`Sincronização concluída! ${lista.length} registros atualizados da nuvem Supabase.`);
      setTimeout(() => setFeedback(null), 2500);
      await new Promise((resolve) => setTimeout(resolve, 600));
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
    if (confirm('Deseja realmente remover este lançamento dos arquivos digitais?')) {
      await excluirContaPagarDoSupabase(contaId);
      setContas(listarContasPagar());
      setFeedback('Lançamento removido com sucesso da nuvem e do dispositivo.');
      setTimeout(() => {
        setFeedback((prev) => (prev === 'Lançamento removido com sucesso da nuvem e do dispositivo.' ? null : prev));
      }, 1500);
    }
  };

  // Visualizar Arquivo com busca sob demanda no Supabase
  const handleVisualizarArquivo = async (
    titulo: string,
    nome: string,
    pathOneDrive?: string,
    url?: string,
    webUrl?: string,
    contaId?: string,
    ehComprovante?: boolean
  ) => {
    const isUrlValida = (u?: string) =>
      Boolean(u && u !== '#' && !u.startsWith('#') && (u.startsWith('blob:') || u.startsWith('data:') || u.startsWith('http') || u.length > 15));

    // 1. Se a URL já for válida (blob, dataURL ou nuvem)
    if (isUrlValida(url)) {
      setArquivoVisualizando({ titulo, nome, pathOneDrive, url, webUrl });
      setModalVisualizarArquivoAberto(true);
      return;
    }

    // 2. Se a URL fornecida for '#' ou ausente, busca do cache em memória local
    const tipo = ehComprovante ? 'comprovante' : 'conta';
    const urlCache = contaId ? obterUrlPdfDoCacheMemoria(contaId, tipo) : undefined;
    if (isUrlValida(urlCache)) {
      setArquivoVisualizando({ titulo, nome, pathOneDrive, url: urlCache, webUrl });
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
        setArquivoVisualizando({ titulo, nome, pathOneDrive, url: novaUrlBlob, webUrl });
        setModalVisualizarArquivoAberto(true);
        return;
      } catch {}
    }

    // 3. Se a URL for '#' e não estiver na memória, busca no Cofre Permanente no BD e na nuvem
    setArquivoVisualizando({ titulo, nome, pathOneDrive, url: undefined, webUrl });
    setModalVisualizarArquivoAberto(true);
    setCarregandoPdfVisualizacao(true);

    try {
      if (contaId) {
        // Tenta primeiro o Cofre Permanente no Banco de Dados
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

        if (isUrlValida(urlEncontrada)) {
          setArquivoVisualizando((prev) => (prev ? { ...prev, url: urlEncontrada } : null));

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

  // Abrir documento em nova aba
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

      const novaAba = window.open(url, '_blank');
      if (!novaAba) {
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch {
      window.open(url, '_blank');
    }
  };

  // Baixar documento visualizado
  const handleBaixarArquivoVisualizando = (url?: string, nomeArquivo?: string) => {
    if (!url || url === '#') return;
    const a = document.createElement('a');
    a.href = url;
    a.download = nomeArquivo || 'documento.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Novo Tipo de Conta
  const handleCadastrarNovoTipoConta = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoTipoNome.trim()) {
      setErroNovoTipo('Informe o nome do novo tipo de conta.');
      return;
    }

    const res = cadastrarNovoTipoConta(novoTipoNome);
    if (!res.sucesso) {
      setErroNovoTipo(res.erro || 'Falha ao cadastrar tipo.');
      return;
    }

    setTiposConta(listarTiposConta());
    setModalNovoTipoAberto(false);
    setNovoTipoNome('');
    setErroNovoTipo(null);
    setFeedback(`Novo tipo de conta "${res.tipo}" cadastrado com sucesso!`);
  };

  const handleExcluirTipoConta = (tipo: string) => {
    if (confirm(`Deseja realmente excluir o tipo de conta "${tipo}"?`)) {
      const res = excluirTipoConta(tipo);
      if (!res.sucesso) {
        setErroNovoTipo(res.erro || 'Não foi possível excluir.');
        return;
      }
      setTiposConta(listarTiposConta());
      setFeedback(`Tipo de conta "${tipo}" removido com sucesso.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* CABEÇALHO */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/app/financeiro')}
            className="p-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 transition cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                Arquivos Digitais Pagos
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                Acervo Quitado
              </span>
            </div>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Acervo digital permanente de contas liquidadas e comprovantes arquivados com isolamento multi-matriz.
            </p>
          </div>
        </div>

        {/* AÇÕES DE CABEÇALHO */}
        <div className="flex items-center gap-2.5 flex-wrap">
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
            title="Recarregar e sincronizar todos os arquivos da nuvem Supabase"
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
            title="Selecionar filtros de competência e unidade para os arquivos pagos"
          >
            <Filter className="w-4 h-4" />
            <span>Filtrar Arquivos</span>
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
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700 hover:text-emerald-950">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {erro && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-900 flex items-center justify-between shadow-xs">
          <span>{erro}</span>
          <button type="button" onClick={() => setErro(null)} className="text-red-600 hover:text-red-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPIS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/50 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">Total Liquidado</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-gray-950">{formatMoney(kpis.totalPago)}</span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-emerald-800">
            {kpis.quantidadePagas} contas com quitação confirmada
          </p>
        </div>

        <div className="rounded-3xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-indigo-50/50 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-800">Comprovantes Anexados</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#2952F3] text-white shadow-xs">
              <FileCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-gray-950">{kpis.comComprovante}</span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-blue-800">
            Comprovantes bancários disponíveis para visualização
          </p>
        </div>

        <div className="rounded-3xl border border-purple-200/80 bg-gradient-to-br from-purple-50/80 via-white to-fuchsia-50/50 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-800">Armazenamento</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-purple-600 text-white shadow-xs">
              <FolderArchive className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-gray-950">Arquivos Digitais</span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-purple-800">
            Pastas automáticas por Ano / Mês / Unidade / Categoria
          </p>
        </div>
      </div>

      {/* NAVEGAÇÃO DE ROTAS (SEPARADA ENTRE CONTAS A PAGAR E ARQUIVOS DIGITAIS PAGOS) */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/app/financeiro/contas-a-pagar')}
            className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition text-gray-600 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
          >
            <Clock className="w-4 h-4 text-amber-600" />
            <span>Depósito para Pagamento (Boletos Pendentes)</span>
          </button>

          <button
            type="button"
            className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition bg-emerald-600 text-white shadow-md shadow-emerald-600/25 cursor-default"
          >
            <FolderArchive className="w-4 h-4" />
            <span>Arquivos Digitais Pagos ({contasPagasFiltradas.length})</span>
          </button>
        </div>

        <div className="text-xs font-semibold text-gray-500">
          <span>Pastas na Nuvem: <strong className="text-gray-800">Arquivos Digitais [ANO] / [Mês] / [Unidade] / [Tipo Conta]</strong></span>
        </div>
      </div>

      {/* BARRA DE FILTROS EXCLUSIVOS DE ARQUIVOS DIGITAIS PAGOS */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-end gap-3">
          <div className="shrink-0">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Painel Completo</label>
            <button
              type="button"
              onClick={handleAbrirModalFiltros}
              className="w-full lg:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white text-xs font-bold shadow-md shadow-emerald-500/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer"
            >
              <Filter className="w-4 h-4" />
              <span>Filtrar Arquivos Pagos</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 flex-1">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">Ano</label>
              <select
                value={tempFiltroAno}
                onChange={(e) => setTempFiltroAno(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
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
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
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
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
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
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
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
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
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
                  className="px-2 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 transition cursor-pointer shrink-0"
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
                  placeholder="Buscar comprovante, unidade..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-medium text-gray-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => handleAplicarFiltrosComCarregamento()}
              className="w-full lg:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold shadow-xs transition cursor-pointer"
              title="Aplicar filtros selecionados nos arquivos pagos"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Aplicar Filtros</span>
            </button>
          </div>
        </div>
      </div>

      {/* INDICADOR DE FILTROS ATIVOS */}
      {temFiltroAtivo && (
        <div className="flex items-center justify-between p-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-100 text-xs">
          <span className="text-emerald-900 font-semibold flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
            Filtro ativo: exibindo {contasPagasFiltradas.length} arquivo(s) quitado(s) encontrados
          </span>
          <button
            type="button"
            onClick={() => {
              setFiltroAno('todos');
              setFiltroMes('todos');
              setFiltroUnidade('todas');
              setFiltroTipoConta('todos');
              setTermoBusca('');
              setTempFiltroAno('todos');
              setTempFiltroMes('todos');
              setTempFiltroUnidade('todas');
              setTempFiltroTipoConta('todos');
              setTempTermoBusca('');
            }}
            className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-950 font-bold hover:underline cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Limpar Filtros</span>
          </button>
        </div>
      )}

      {/* TABELA DE ARQUIVOS DIGITAIS PAGOS */}
      <div className="rounded-2xl border border-[#E5E8F0] bg-white overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs leading-tight">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50/80 font-bold text-gray-600 uppercase text-[10px] tracking-wider">
                <th className="py-3 px-3">Competência</th>
                <th className="py-3 px-3">Unidade</th>
                <th className="py-3 px-3">Tipo de Conta</th>
                <th className="py-3 px-3">Vencimento</th>
                <th className="py-3 px-3">Data Pagamento</th>
                <th className="py-3 px-3 text-right">Valor Pago</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Arquivos</th>
                <th className="py-3 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
                      <span>Carregando acervo digital seguro...</span>
                    </div>
                  </td>
                </tr>
              ) : !temFiltroAtivo ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                      <Filter className="w-8 h-8 text-emerald-500 stroke-[1.5]" />
                      <h4 className="text-sm font-bold text-gray-900">Selecione algum dos filtros para exibir os arquivos digitais pagos</h4>
                      <p className="text-xs text-gray-500">
                        Escolha um mês, ano, unidade ou pesquise por palavra-chave para consultar o arquivo.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : contasPagasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                      <FolderArchive className="w-8 h-8 text-gray-300" />
                      <p className="text-sm font-semibold text-gray-700">Nenhum arquivo digital pago encontrado</p>
                      <p className="text-xs text-gray-400">
                        Nenhuma conta com pagamento liquidado coincide com os filtros selecionados.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                contasPagasFiltradas.map((conta) => (
                  <tr key={conta.id} className="hover:bg-emerald-50/30 transition-colors">
                    <td className="py-3 px-3 whitespace-nowrap font-semibold text-gray-900">
                      {MESES_NOMES[conta.mesCompetencia] || conta.mesCompetencia} / {conta.anoCompetencia}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap font-medium text-gray-900">
                      {conta.unidadeNome}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-800">
                        {conta.tipoConta}
                      </span>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap text-gray-600">
                      {conta.dataVencimento ? conta.dataVencimento.split('-').reverse().join('/') : '-'}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap font-bold text-emerald-800">
                      {conta.dataPagamento ? conta.dataPagamento.split('-').reverse().join('/') : '-'}
                    </td>

                    <td className="py-3 px-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                      {formatMoney(conta.valorPago || conta.valor)}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        PAGO
                      </span>
                    </td>

                    <td className="py-3 px-3 min-w-[220px] max-w-[280px]">
                      <div className="flex flex-col gap-1.5">
                        {/* Comprovante */}
                        {conta.arquivoComprovante ? (
                          <div className="flex items-center justify-between gap-1 p-1.5 rounded-xl border border-emerald-100 bg-emerald-50/70 hover:bg-emerald-100 transition group">
                            <button
                              type="button"
                              onClick={() => handleVisualizarArquivo('Comprovante de Pagamento', conta.arquivoComprovante!.nome, conta.arquivoComprovante!.pathOneDrive, conta.arquivoComprovante!.url, conta.arquivoComprovante!.webUrl, conta.id, true)}
                              className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-900 truncate hover:underline text-left flex-1 cursor-pointer"
                              title={`Visualizar ${conta.arquivoComprovante.nome}`}
                            >
                              <FileCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                              <span className="truncate">{conta.arquivoComprovante.nome}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVisualizarArquivo('Comprovante de Pagamento', conta.arquivoComprovante!.nome, conta.arquivoComprovante!.pathOneDrive, conta.arquivoComprovante!.url, conta.arquivoComprovante!.webUrl, conta.id, true)}
                              className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-200/60 transition shrink-0 cursor-pointer"
                              title="Visualizar Comprovante"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-gray-400 italic px-1">Sem comprovante anexado</span>
                        )}

                        {/* Boleto / Conta Quitado */}
                        <div className="flex items-center justify-between gap-1 p-1.5 rounded-xl border border-blue-100 bg-blue-50/50 hover:bg-blue-100/60 transition group">
                          <button
                            type="button"
                            onClick={() => handleVisualizarArquivo('Boleto / Fatura Liquidada', conta.arquivoConta.nome, conta.arquivoConta.pathOneDrive, conta.arquivoConta.url, conta.arquivoConta.webUrl, conta.id, false)}
                            className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-900 truncate hover:underline text-left flex-1 cursor-pointer"
                            title={`Visualizar ${conta.arquivoConta.nome}`}
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                            <span className="truncate">{conta.arquivoConta.nome}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVisualizarArquivo('Boleto / Fatura Liquidada', conta.arquivoConta.nome, conta.arquivoConta.pathOneDrive, conta.arquivoConta.url, conta.arquivoConta.webUrl, conta.id, false)}
                            className="p-1 rounded-lg text-blue-600 hover:bg-blue-200/60 transition shrink-0 cursor-pointer"
                            title="Visualizar Arquivo"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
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
                          title="Remover Lançamento"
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

      {/* MODAL 1: EDITAR CONTA / QUITAÇÃO */}
      <Dialog open={modalEditarContaAberto} onOpenChange={setModalEditarContaAberto}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <Pencil className="w-5 h-5 text-blue-600" />
              Editar Conta e Comprovante Quitado
            </DialogTitle>
            <DialogDescription>
              Atualize as informações de pagamento ou substitua o arquivo do comprovante.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEdicao} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Unidade *</label>
                <select
                  value={formEdicao.unidadeNome}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, unidadeNome: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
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
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
                  required
                >
                  {tiposConta.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Data do Pagamento *</label>
                <input
                  type="date"
                  value={formEdicao.dataPagamento}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, dataPagamento: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-emerald-600"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Valor Pago (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={formEdicao.valorPago}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, valorPago: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:border-emerald-600"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">Forma de Pagamento</label>
                <select
                  value={formEdicao.formaPagamento}
                  onChange={(e) => setFormEdicao((prev) => ({ ...prev, formaPagamento: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
                >
                  <option value="PIX">PIX</option>
                  <option value="TRANSFERÊNCIA">Transferência Bancária</option>
                  <option value="BOLETO">Boleto Pago</option>
                  <option value="CARTÃO">Cartão Corporativo</option>
                  <option value="DÉBITO AUTOMÁTICO">Débito Automático</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-2">
                <label className="block text-xs font-bold text-gray-700">Comprovante de Pagamento</label>
                {contaEmEdicao?.arquivoComprovante && (
                  <div className="p-2 rounded-xl border border-emerald-200 bg-emerald-50/50 text-xs text-emerald-950 flex items-center justify-between">
                    <div className="flex items-center gap-2 truncate">
                      <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate text-[11px] font-medium">
                        {nomesArquivosEdicaoPreview.nomeComprovante || contaEmEdicao.arquivoComprovante.nome}
                      </span>
                    </div>
                    <span className="text-[10px] text-emerald-700 font-bold shrink-0">Salvo na Nuvem</span>
                  </div>
                )}
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-gray-600">Substituir Comprovante (Opcional)</label>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => setArquivoEdicaoComprovanteFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalEditarContaAberto(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEdicao}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-70 flex items-center gap-1.5"
              >
                {salvandoEdicao ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Salvar Alterações</span>
                )}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: VISUALIZAR ARQUIVO */}
      <Dialog open={modalVisualizarArquivoAberto} onOpenChange={setModalVisualizarArquivoAberto}>
        <DialogContent className="max-w-4xl sm:max-w-5xl w-[96vw] max-h-[92vh] flex flex-col p-4 sm:p-6 overflow-hidden">
          <DialogHeader className="shrink-0 pb-1">
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold text-base sm:text-lg">
              <Eye className="w-5 h-5 text-emerald-600" />
              {arquivoVisualizando?.titulo || 'Visualização do Arquivo Quitado'}
            </DialogTitle>
            <DialogDescription>
              Visualização ampliada do documento, detalhes e caminho de arquivamento na nuvem da matriz.
            </DialogDescription>
          </DialogHeader>

          {arquivoVisualizando && (
            <div className="flex-1 flex flex-col gap-3 overflow-y-auto py-1 pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs shrink-0">
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 space-y-0.5">
                  <p className="font-bold text-emerald-950 text-[11px]">Nome do Arquivo:</p>
                  <p className="text-emerald-900 font-mono text-[11px] truncate" title={arquivoVisualizando.nome}>{arquivoVisualizando.nome}</p>
                </div>

                <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 space-y-0.5">
                  <p className="font-bold text-gray-900 text-[11px]">Estrutura de Pastas na Nuvem:</p>
                  <p className="text-gray-700 font-mono text-[11px] truncate" title={arquivoVisualizando.pathOneDrive}>{arquivoVisualizando.pathOneDrive || 'Raiz do Sistema'}</p>
                </div>
              </div>

              {/* PRÉVIA VISUAL DO DOCUMENTO */}
              {carregandoPdfVisualizacao ? (
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-8 flex flex-col items-center justify-center flex-1 min-h-[380px] sm:min-h-[480px] space-y-3">
                  <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin" />
                  <p className="text-sm font-bold text-gray-900">Carregando arquivo da Nuvem Supabase...</p>
                  <p className="text-xs text-gray-500">Recuperando documento em alta resolução...</p>
                </div>
              ) : arquivoVisualizando.url && arquivoVisualizando.url !== '#' ? (
                <div className="rounded-2xl border border-gray-200 overflow-hidden bg-gray-900/5 p-1 sm:p-2 flex flex-col items-center justify-center flex-1 min-h-[380px] sm:min-h-[480px]">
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
                      className="w-full h-[58vh] min-h-[380px] rounded-xl border border-gray-200 bg-white"
                    />
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-8 flex flex-col items-center justify-center flex-1 min-h-[300px] text-center space-y-3">
                  <FileText className="w-10 h-10 text-amber-600" />
                  <p className="text-sm font-bold text-gray-900">Documento em Processamento na Nuvem</p>
                  <p className="text-xs text-gray-600 max-w-md">
                    O arquivo <strong>{arquivoVisualizando.nome}</strong> está registrado na nuvem da matriz.
                    Você pode clicar em Sincronizar para recarregar ou abrir o backup.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleSincronizarNuvem()}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-xs hover:bg-emerald-700 transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Sincronizar Nuvem Agora</span>
                  </button>
                </div>
              )}

              {/* AÇÕES DE DOWNLOAD E NOVA ABA */}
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
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-bold hover:bg-emerald-100 transition shadow-sm cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Abrir em Nova Aba ↗</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <button
              type="button"
              onClick={() => setModalVisualizarArquivoAberto(false)}
              className="w-full px-4 py-2.5 rounded-xl bg-gray-900 text-xs font-bold text-white hover:bg-gray-800 transition"
            >
              Fechar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: NOVO TIPO DE CONTA */}
      <Dialog open={modalNovoTipoAberto} onOpenChange={setModalNovoTipoAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <Plus className="w-5 h-5 text-emerald-600" />
              Novo Tipo de Conta
            </DialogTitle>
            <DialogDescription>
              Cadastre uma nova categoria/tipo de conta para a sua matriz.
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
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
                autoFocus
                required
              />
            </div>

            {erroNovoTipo && (
              <p className="text-xs text-red-600 font-semibold">{erroNovoTipo}</p>
            )}

            <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-100 text-[11px] text-emerald-950">
              <div className="flex items-center justify-between mb-2">
                <p className="font-bold text-emerald-950">Tipos existentes ({tiposConta.length}):</p>
                <span className="text-[10px] text-emerald-700 font-medium">Clique no X para excluir</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                {tiposConta.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-900 text-[11px] font-semibold shadow-2xs hover:border-red-300 transition-colors"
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
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm"
              >
                Salvar Tipo de Conta
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: BACKUP E STATUS DA NUVEM */}
      <Dialog open={modalBackupAberto} onOpenChange={setModalBackupAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <Cloud className="w-5 h-5 text-emerald-600" />
              Nuvem Supabase & Backups Garantidos
            </DialogTitle>
            <DialogDescription>
              Os dados e comprovantes são armazenados em nuvem com isolamento multi-tenant seguro.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-1.5 text-emerald-950">
              <div className="flex items-center gap-2 font-bold text-emerald-900">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Nuvem Supabase Operacional</span>
              </div>
              <p className="text-[11px] text-emerald-800">
                Escopo ativo: <strong>{obterEscopoMatrizTenant()}</strong>. Arquivos salvos e protegidos por replicação em tempo real.
              </p>
            </div>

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
                className="w-full py-2 px-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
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

      {/* MODAL 5: CARREGAMENTO & PROCESSAMENTO ULTRA RÁPIDO */}
      <Dialog open={modalCarregandoAberto} onOpenChange={() => {}}>
        <DialogContent
          aria-describedby="dialog-carregamento-pago-desc"
          className="max-w-sm w-full p-6 sm:p-8 rounded-3xl border border-emerald-100 bg-white/95 backdrop-blur-xl shadow-2xl text-center flex flex-col items-center justify-center space-y-4 [&>button]:hidden"
        >
          <div className="relative flex items-center justify-center w-20 h-20">
            <div className="absolute inset-0 rounded-full bg-emerald-100/70 animate-ping opacity-60" />
            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-400 opacity-20 blur-md" />
            <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-500/25">
              <RefreshCw className="w-7 h-7 text-white animate-spin" />
            </div>
          </div>

          <div className="space-y-1.5 w-full">
            <DialogTitle className="text-base sm:text-lg font-extrabold text-gray-900 tracking-tight">
              Carregando Arquivos Digitais
            </DialogTitle>
            <DialogDescription id="dialog-carregamento-pago-desc" className="text-xs font-semibold text-emerald-700">
              {textoCarregamento}
            </DialogDescription>
            {subtextoCarregamento && (
              <p className="text-[11px] text-gray-500 pt-0.5">
                {subtextoCarregamento}
              </p>
            )}
          </div>

          <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden relative">
            <div className="h-full bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-400 rounded-full animate-pulse w-full" />
          </div>

          <div className="flex items-center gap-1.5 text-[10px] text-gray-400 font-medium">
            <Cloud className="w-3.5 h-3.5 text-emerald-500" />
            <span>Nuvem Supabase • Acervo Digital Quitado</span>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: SELEÇÃO DE FILTROS EXCLUSIVOS DOS ARQUIVOS PAGOS */}
      <Dialog open={modalFiltrosAberto} onOpenChange={setModalFiltrosAberto}>
        <DialogContent className="max-w-lg w-full p-6 rounded-3xl border border-gray-100 bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                <Filter className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-gray-900">
                  Filtrar Arquivos Digitais Pagos
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500">
                  Filtros independentes para consulta de contas quitadas e comprovantes bancários.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-3">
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
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {anoOp === 'todos' ? 'Todos os Anos' : anoOp}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600">
                  Mês de Competência
                </label>
                <button
                  type="button"
                  onClick={() => setTempFiltroMes('todos')}
                  className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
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
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Unidade
                </label>
                <select
                  value={tempFiltroUnidade}
                  onChange={(e) => setTempFiltroUnidade(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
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
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-emerald-600"
                >
                  <option value="todos">Todos os Tipos</option>
                  {tiposConta.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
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
                  placeholder="Nome do arquivo, comprovante, unidade..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-medium text-gray-900 focus:outline-none focus:border-emerald-600"
                />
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
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-xs font-bold text-white shadow-md shadow-emerald-500/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer"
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
