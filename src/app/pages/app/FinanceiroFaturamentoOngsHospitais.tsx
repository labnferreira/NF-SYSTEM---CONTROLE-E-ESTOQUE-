import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  HeartHandshake,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  AlertCircle,
  X,
  Edit2,
  Trash2,
  DollarSign,
  ChevronDown,
  ArrowUpDown,
  CreditCard,
  Building,
  Pencil,
  Check,
} from 'lucide-react';
import {
  FaturamentoOngItem,
  listarFaturamentosOngs,
  criarFaturamentoOng,
  atualizarFaturamentoOng,
  atualizarStatusFaturamentoOng,
  excluirFaturamentoOng,
  obterOngsCadastradas,
  obterOngsCadastradasRemoto,
  adicionarOng,
  editarOng,
  excluirOng,
  obterVinculosOngsUnidades,
  obterVinculosOngsUnidadesRemoto,
  vincularOngAUnidade,
  obterUnidadeVinculadaOng,
  FATURAMENTO_ONGS_UPDATED_EVENT,
  ONGS_VINCULOS_UPDATED_EVENT,
} from '../../utils/ongsFaturamentoApi';
import { UNIDADES_OFICIAIS } from '../../utils/unidadesOficiais';
import { formatarErro } from '../../utils/formatarErro';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';

const formatMoney = (val: number | undefined | null) => {
  const num = Number(val) || 0;
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

const formatDate = (val: string | undefined | null) => {
  if (!val) return '-';
  const clean = val.split('T')[0];
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return val;
};

const FORMAS_PAGAMENTO_PADRAO = ['TRANSFERÊNCIA', 'PIX', 'DINHEIRO', 'BOLETO', 'CHEQUE'];
const FONTES_FINANCEIRAS_PADRAO = ['SICREDI', 'INTER', 'SANTANDER', 'BRADESCO', 'BANCO DO BRASIL', 'CAIXA'];

export default function FinanceiroFaturamentoOngsHospitais() {
  const [faturamentos, setFaturamentos] = useState<FaturamentoOngItem[]>([]);
  const [ongsList, setOngsList] = useState<string[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [sincronizandoNuvem, setSincronizandoNuvem] = useState<boolean>(false);
  const [alterandoStatusId, setAlterandoStatusId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Filtros em tempo real
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [filtroOng, setFiltroOng] = useState<string>('todas');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [filtroAno, setFiltroAno] = useState<string>('todos');
  const [filtroMes, setFiltroMes] = useState<string>('todos');
  const [filtroFonte, setFiltroFonte] = useState<string>('todas');

  // Verifica se o usuário selecionou qualquer filtro ou busca
  const temFiltroAtivo = useMemo(() => {
    return (
      Boolean(termoBusca.trim()) ||
      filtroOng !== 'todas' ||
      filtroStatus !== 'todos' ||
      filtroAno !== 'todos' ||
      filtroFonte !== 'todas'
    );
  }, [termoBusca, filtroOng, filtroStatus, filtroAno, filtroFonte]);

  const [ordenacao, setOrdenacao] = useState<{ campo: string; dir: 'asc' | 'desc' }>({
    campo: 'dataEmissao',
    dir: 'desc',
  });

  // Modal de Lançamento / Edição
  const [modalItemAberto, setModalItemAberto] = useState<boolean>(false);
  const [itemEditando, setItemEditando] = useState<FaturamentoOngItem | null>(null);
  const [formItem, setFormItem] = useState<{
    ong: string;
    periodoInicial: string;
    periodoFinal: string;
    numeroNotaFiscal: string;
    descricaoNota: string;
    dataEmissao: string;
    valorFaturamento: string;
    acrescimosOuParcelas: string;
    valorTotal: string;
    valorPago: string;
    valorPendente: string;
    vencimento: string;
    dataPagamento: string;
    status: string;
    formaPagamento: string;
    fonteFinanceira: string;
    observacoes: string;
  }>({
    ong: '',
    periodoInicial: '',
    periodoFinal: '',
    numeroNotaFiscal: '',
    descricaoNota: '',
    dataEmissao: '',
    valorFaturamento: '',
    acrescimosOuParcelas: '0',
    valorTotal: '',
    valorPago: '',
    valorPendente: '',
    vencimento: '',
    dataPagamento: '',
    status: 'PENDENTE',
    formaPagamento: 'TRANSFERÊNCIA',
    fonteFinanceira: 'SICREDI',
    observacoes: '',
  });

  // Modal de Gerenciamento de Ongs (cadastro, edição, exclusão)
  const [modalGerenciarOngs, setModalGerenciarOngs] = useState<boolean>(false);
  const [novoNomeOng, setNovoNomeOng] = useState<string>('');
  const [novaOngUnidade, setNovaOngUnidade] = useState<string>('');
  const [vinculosOngs, setVinculosOngs] = useState<Record<string, string>>(() =>
    obterVinculosOngsUnidades()
  );
  const [termoBuscaOng, setTermoBuscaOng] = useState<string>('');
  const [ongEditando, setOngEditando] = useState<string | null>(null);
  const [ongEditandoNome, setOngEditandoNome] = useState<string>('');
  const [ongParaExcluir, setOngParaExcluir] = useState<string | null>(null);
  const [salvandoOng, setSalvandoOng] = useState<boolean>(false);
  const [erroOng, setErroOng] = useState<string | null>(null);

  // Modal de Confirmação de Exclusão
  const [itemParaExcluir, setItemParaExcluir] = useState<FaturamentoOngItem | null>(null);

  const isMountedRef = useRef<boolean>(true);

  const carregarDados = async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    else setSincronizandoNuvem(true);
    try {
      const [itens, prefs, vincs] = await Promise.all([
        listarFaturamentosOngs(),
        obterOngsCadastradasRemoto(),
        obterVinculosOngsUnidadesRemoto(),
      ]);
      if (isMountedRef.current) {
        setFaturamentos(itens);
        setOngsList(prefs);
        setVinculosOngs(vincs);
      }
    } catch (e) {
      if (!silencioso && isMountedRef.current) setErro(formatarErro(e));
    } finally {
      if (isMountedRef.current) {
        if (!silencioso) setCarregando(false);
        setSincronizandoNuvem(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    carregarDados();

    // Sincroniza quando a aba ganha foco novamente
    const handleFocus = () => {
      if (isMountedRef.current) carregarDados(true);
    };
    window.addEventListener('focus', handleFocus);

    // Sincroniza se outra aba no mesmo navegador salvar
    const handleStorage = (e: StorageEvent) => {
      if (
        isMountedRef.current &&
        (e.key === 'labstock_faturamento_ongs_items' ||
          e.key === 'labstock_faturamento_ongs_lista' ||
          e.key === 'labstock_faturamento_ongs_vinculos_unidades')
      ) {
        carregarDados(true);
      }
    };
    window.addEventListener('storage', handleStorage);

    // Sincroniza no evento customizado de atualização
    const handleCustomUpdated = () => {
      if (isMountedRef.current) carregarDados(true);
    };
    window.addEventListener(FATURAMENTO_ONGS_UPDATED_EVENT, handleCustomUpdated);
    window.addEventListener(ONGS_VINCULOS_UPDATED_EVENT, handleCustomUpdated);

    // BroadcastChannel para sincronização instantânea entre abas
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel('faturamento_ongs_channel');
        bc.onmessage = () => {
          if (isMountedRef.current) carregarDados(true);
        };
      } catch {
        // ignora se indisponível
      }
    }

    // Polling periódico em background a cada 15s para capturar alterações de outros usuários
    const intervalId = setInterval(() => {
      if (isMountedRef.current && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        carregarDados(true);
      }
    }, 15000);

    return () => {
      isMountedRef.current = false;
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(FATURAMENTO_ONGS_UPDATED_EVENT, handleCustomUpdated);
      if (bc) bc.close();
      clearInterval(intervalId);
    };
  }, []);

  // Altera status de lançamento com 1 clique diretamente na tabela
  const handleMudarStatusRapido = async (id: string, novoStatus: string) => {
    const item = faturamentos.find((x) => x.id === id);
    if (!item) return;

    if (novoStatus === 'PAGO') {
      const temTodasInformacoes =
        Number(item.valorPago) > 0 &&
        Boolean(item.dataPagamento && item.dataPagamento.trim()) &&
        Boolean(item.formaPagamento && item.formaPagamento.trim()) &&
        Boolean(item.fonteFinanceira && item.fonteFinanceira.trim());

      // Se não possui todas as informações de pagamento completas, abre o modal de edição para preenchimento obrigatório
      if (!temTodasInformacoes) {
        const valTot = Number(item.valorTotal) || Number(item.valorFaturamento) || 0;
        handleEditarLancamento({
          ...item,
          status: 'PAGO',
          valorPago: item.valorPago > 0 ? item.valorPago : valTot,
          dataPagamento: item.dataPagamento || new Date().toISOString().split('T')[0],
          formaPagamento: item.formaPagamento || 'TRANSFERÊNCIA',
          fonteFinanceira: item.fonteFinanceira || 'SICREDI',
        });
        setErro('Para mudar o status para PAGO, é obrigatório preencher e confirmar todas as informações de pagamento.');
        return;
      }
    }

    try {
      setAlterandoStatusId(id);
      setErro(null);
      const atualizado = await atualizarStatusFaturamentoOng(id, novoStatus);
      setFaturamentos((prev) => prev.map((it) => (it.id === id ? atualizado : it)));
      setFeedback(`Status da NF ${atualizado.numeroNotaFiscal || id} atualizado para "${novoStatus}" e sincronizado para todos os usuários.`);
    } catch (err) {
      setErro(formatarErro(err));
    } finally {
      setAlterandoStatusId(null);
    }
  };

  // Lista de anos disponíveis para filtro
  const anosDisponiveis = useMemo(() => {
    const setAnos = new Set<string>();
    faturamentos.forEach((item) => {
      if (item.dataEmissao) {
        const ano = item.dataEmissao.split('-')[0];
        if (ano && ano.length === 4) setAnos.add(ano);
      }
      if (item.periodoInicial) {
        const ano = item.periodoInicial.split('-')[0];
        if (ano && ano.length === 4) setAnos.add(ano);
      }
    });
    return Array.from(setAnos).sort((a, b) => b.localeCompare(a));
  }, [faturamentos]);

  // Itens filtrados e ordenados em tempo real
  const itensFiltrados = useMemo(() => {
    return faturamentos
      .filter((item) => {
        // Busca textual
        if (termoBusca.trim()) {
          const t = termoBusca.toLowerCase();
          const matchPref = item.ong.toLowerCase().includes(t);
          const matchNF = item.numeroNotaFiscal.toLowerCase().includes(t);
          const matchDesc = (item.descricaoNota || '').toLowerCase().includes(t);
          const matchFonte = (item.fonteFinanceira || '').toLowerCase().includes(t);
          const matchForma = (item.formaPagamento || '').toLowerCase().includes(t);
          if (!matchPref && !matchNF && !matchDesc && !matchFonte && !matchForma) return false;
        }

        // Filtro Ong
        if (filtroOng !== 'todas' && item.ong !== filtroOng) {
          return false;
        }

        // Filtro Status
        if (filtroStatus !== 'todos') {
          const st = (item.status || '').toUpperCase();
          if (filtroStatus === 'PAGO' && st !== 'PAGO') return false;
          if (filtroStatus === 'PENDENTE' && st !== 'PENDENTE') return false;
          if (filtroStatus === 'VENCIDO' && st !== 'VENCIDO') return false;
        }

        // Filtro Ano
        if (filtroAno !== 'todos') {
          const anoRef = (item.dataEmissao || item.periodoInicial || '').split('-')[0];
          if (anoRef !== filtroAno) return false;
        }

        // Filtro Mês
        if (filtroMes !== 'todos') {
          const mesRef = (item.dataEmissao || item.periodoInicial || '').split('-')[1];
          if (mesRef !== filtroMes) return false;
        }

        // Filtro Fonte
        if (filtroFonte !== 'todas' && (item.fonteFinanceira || '').toUpperCase() !== filtroFonte.toUpperCase()) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        const { campo, dir } = ordenacao;
        let vA: any = (a as any)[campo] || '';
        let vB: any = (b as any)[campo] || '';

        if (campo === 'valorTotal' || campo === 'valorPago' || campo === 'valorPendente' || campo === 'valorFaturamento') {
          vA = Number(vA) || 0;
          vB = Number(vB) || 0;
        }

        if (vA < vB) return dir === 'asc' ? -1 : 1;
        if (vA > vB) return dir === 'asc' ? 1 : -1;
        return 0;
      });
  }, [faturamentos, termoBusca, filtroOng, filtroStatus, filtroAno, filtroMes, filtroFonte, ordenacao]);

  // Cálculos do Somatório Geral (Totais Esquemáticos da Planilha)
  const somatorioGeral = useMemo(() => {
    const hojeStr = new Date().toISOString().split('T')[0];

    const totalFaturamento = itensFiltrados.reduce((acc, item) => acc + (Number(item.valorTotal) || Number(item.valorFaturamento) || 0), 0);
    const totalPago = itensFiltrados.reduce((acc, item) => acc + (Number(item.valorPago) || 0), 0);
    const totalPendente = itensFiltrados.reduce((acc, item) => acc + (Number(item.valorPendente) || 0), 0);

    // Débitos vencidos: pendentes onde vencimento < hoje ou status === 'VENCIDO'
    const totalDebitosVencidos = itensFiltrados
      .filter((item) => {
        const pendente = Number(item.valorPendente) || 0;
        if (pendente <= 0) return false;
        const st = (item.status || '').toUpperCase();
        if (st === 'VENCIDO') return true;
        if (item.vencimento && item.vencimento < hojeStr) return true;
        return false;
      })
      .reduce((acc, item) => acc + (Number(item.valorPendente) || 0), 0);

    // Valores a vencer: pendentes no prazo
    const totalAVencer = Math.max(0, totalPendente - totalDebitosVencidos);

    const qtdNotas = itensFiltrados.length;
    const qtdPagas = itensFiltrados.filter((x) => (x.status || '').toUpperCase() === 'PAGO' || (x.valorPago > 0 && x.valorPendente === 0)).length;
    const qtdPendentes = itensFiltrados.filter((x) => Number(x.valorPendente) > 0).length;

    return {
      totalFaturamento,
      totalPago,
      totalPendente,
      totalDebitosVencidos,
      totalAVencer,
      qtdNotas,
      qtdPagas,
      qtdPendentes,
      taxaLiquidacao: totalFaturamento > 0 ? (totalPago / totalFaturamento) * 100 : 0,
    };
  }, [itensFiltrados]);

  // Abre modal para novo lançamento
  const handleNovoLancamento = () => {
    setItemEditando(null);
    const hojeStr = new Date().toISOString().split('T')[0];
    setFormItem({
      ong: ongsList[0] || '',
      periodoInicial: hojeStr,
      periodoFinal: hojeStr,
      numeroNotaFiscal: '',
      descricaoNota: '',
      dataEmissao: hojeStr,
      valorFaturamento: '',
      acrescimosOuParcelas: '0',
      valorTotal: '',
      valorPago: '',
      valorPendente: '',
      vencimento: '',
      dataPagamento: '',
      status: 'PENDENTE',
      formaPagamento: 'TRANSFERÊNCIA',
      fonteFinanceira: 'SICREDI',
      observacoes: '',
    });
    setModalItemAberto(true);
  };

  // Abre modal para editar lançamento
  const handleEditarLancamento = (item: FaturamentoOngItem) => {
    setItemEditando(item);
    setFormItem({
      ong: item.ong,
      periodoInicial: item.periodoInicial || '',
      periodoFinal: item.periodoFinal || '',
      numeroNotaFiscal: item.numeroNotaFiscal || '',
      descricaoNota: item.descricaoNota || '',
      dataEmissao: item.dataEmissao || '',
      valorFaturamento: item.valorFaturamento ? String(item.valorFaturamento) : '',
      acrescimosOuParcelas: item.acrescimosOuParcelas ? String(item.acrescimosOuParcelas) : '0',
      valorTotal: item.valorTotal ? String(item.valorTotal) : '',
      valorPago: item.valorPago ? String(item.valorPago) : '',
      valorPendente: item.valorPendente ? String(item.valorPendente) : '',
      vencimento: item.vencimento || '',
      dataPagamento: item.dataPagamento || '',
      status: item.status || 'PENDENTE',
      formaPagamento: item.formaPagamento || 'TRANSFERÊNCIA',
      fonteFinanceira: item.fonteFinanceira || 'SICREDI',
      observacoes: item.observacoes || '',
    });
    setModalItemAberto(true);
  };

  // Salvar lançamento (criar ou editar)
  const handleSalvarItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formItem.ong.trim()) {
      setErro('Selecione ou informe a ong.');
      return;
    }

    const valFat = Number(formItem.valorFaturamento.replace(',', '.')) || 0;
    const acresc = Number(formItem.acrescimosOuParcelas.replace(',', '.')) || 0;
    const valTotal = Math.round((valFat + acresc) * 100) / 100;
    let valPago = Number(formItem.valorPago.replace(',', '.')) || 0;
    let valPendente = Math.max(0, Math.round((valTotal - valPago) * 100) / 100);

    let status = formItem.status;
    if (status === 'PAGO') {
      // Validação estrita: exige obrigatoriamente todas as informações de pagamento
      if (valPago <= 0) {
        setErro('Para alterar o status para PAGO, é obrigatório informar o Valor Pago (maior que zero).');
        return;
      }
      if (!formItem.dataPagamento || !formItem.dataPagamento.trim()) {
        setErro('Para alterar o status para PAGO, é obrigatório informar a Data de Pagamento.');
        return;
      }
      if (!formItem.formaPagamento || !formItem.formaPagamento.trim()) {
        setErro('Para alterar o status para PAGO, é obrigatório selecionar a Forma de Pagamento.');
        return;
      }
      if (!formItem.fonteFinanceira || !formItem.fonteFinanceira.trim()) {
        setErro('Para alterar o status para PAGO, é obrigatório selecionar a Fonte Financeira (Banco).');
        return;
      }
    } else if (valPago >= valTotal && valTotal > 0) {
      status = 'PAGO';
    } else if (status === 'PENDENTE' && formItem.vencimento) {
      const hoje = new Date().toISOString().split('T')[0];
      if (formItem.vencimento < hoje && valPendente > 0) {
        status = 'VENCIDO';
      }
    }

    try {
      setSalvando(true);
      setErro(null);
      if (itemEditando) {
        await atualizarFaturamentoOng(itemEditando.id, {
          ong: formItem.ong.trim(),
          periodoInicial: formItem.periodoInicial,
          periodoFinal: formItem.periodoFinal,
          numeroNotaFiscal: formItem.numeroNotaFiscal.trim(),
          descricaoNota: formItem.descricaoNota.trim(),
          dataEmissao: formItem.dataEmissao,
          valorFaturamento: valFat,
          acrescimosOuParcelas: acresc,
          valorTotal: valTotal,
          valorPago: valPago,
          valorPendente: valPendente,
          vencimento: formItem.vencimento,
          dataPagamento: formItem.dataPagamento,
          status,
          formaPagamento: formItem.formaPagamento.trim(),
          fonteFinanceira: formItem.fonteFinanceira.trim(),
          observacoes: formItem.observacoes.trim(),
        });
        setFeedback('Faturamento da ong atualizado com sucesso.');
      } else {
        await criarFaturamentoOng({
          ong: formItem.ong.trim(),
          periodoInicial: formItem.periodoInicial,
          periodoFinal: formItem.periodoFinal,
          numeroNotaFiscal: formItem.numeroNotaFiscal.trim(),
          descricaoNota: formItem.descricaoNota.trim(),
          dataEmissao: formItem.dataEmissao,
          valorFaturamento: valFat,
          acrescimosOuParcelas: acresc,
          valorTotal: valTotal,
          valorPago: valPago,
          valorPendente: valPendente,
          vencimento: formItem.vencimento,
          dataPagamento: formItem.dataPagamento,
          status,
          formaPagamento: formItem.formaPagamento.trim(),
          fonteFinanceira: formItem.fonteFinanceira.trim(),
          observacoes: formItem.observacoes.trim(),
        });
        setFeedback('Novo faturamento de ong cadastrado com sucesso.');
      }
      setModalItemAberto(false);
      await carregarDados();
    } catch (err) {
      setErro(formatarErro(err));
    } finally {
      setSalvando(false);
    }
  };

  // Excluir lançamento
  const handleConfirmarExclusao = async () => {
    if (!itemParaExcluir) return;
    try {
      setSalvando(true);
      await excluirFaturamentoOng(itemParaExcluir.id);
      setFeedback('Lançamento excluído com sucesso.');
      setItemParaExcluir(null);
      await carregarDados();
    } catch (err) {
      setErro(formatarErro(err));
    } finally {
      setSalvando(false);
    }
  };

  // Cadastrar nova ong (dentro do painel de gerenciamento)
  const handleSalvarNovaOng = (e: React.FormEvent) => {
    e.preventDefault();
    const nome = novoNomeOng.trim();
    if (!nome) return;
    const lista = obterOngsCadastradas();
    if (lista.some((p) => p.toLowerCase() === nome.toLowerCase())) {
      setErroOng(`Ong "${nome}" já está cadastrada.`);
      return;
    }
    const listaAtualizada = adicionarOng(nome);
    if (novaOngUnidade) {
      const novosVincs = vincularOngAUnidade(nome, novaOngUnidade);
      setVinculosOngs(novosVincs);
    }
    setOngsList(listaAtualizada);
    setNovoNomeOng('');
    setNovaOngUnidade('');
    setErroOng(null);
    setFeedback(
      novaOngUnidade
        ? `Instituição "${nome}" cadastrada e vinculada à unidade "${novaOngUnidade}".`
        : `Instituição "${nome}" adicionada com sucesso.`
    );
  };

  // Alterar vínculo de ong com unidade
  const handleAlterarVinculoOng = (pref: string, unidade: string) => {
    const atualizados = vincularOngAUnidade(pref, unidade || null);
    setVinculosOngs(atualizados);
    setFeedback(
      unidade
        ? `Ong "${pref}" vinculada à unidade "${unidade}". Os pagamentos deste mês incidirão na Comissão Ong desta unidade.`
        : `Vínculo da Ong "${pref}" removido.`
    );
  };

  // Iniciar edição de ong
  const handleIniciarEdicaoOng = (nome: string) => {
    setOngEditando(nome);
    setOngEditandoNome(nome);
    setErroOng(null);
  };

  // Salvar edição de ong
  const handleSalvarEdicaoOng = async () => {
    if (!ongEditando) return;
    const nomeNovo = ongEditandoNome.trim();
    if (!nomeNovo) { setErroOng('O nome não pode ser vazio.'); return; }
    setSalvandoOng(true);
    setErroOng(null);
    try {
      const listaAtualizada = await editarOng(ongEditando, nomeNovo);
      setOngsList(listaAtualizada);
      // Atualiza o select do form se estava selecionada
      if (formItem.ong === ongEditando) {
        setFormItem((prev) => ({ ...prev, ong: nomeNovo }));
      }
      setOngEditando(null);
      setOngEditandoNome('');
      setFeedback(`Ong renomeada para "${nomeNovo}" com sucesso.`);
    } catch (err: any) {
      setErroOng(err?.message || 'Erro ao renomear ong.');
    } finally {
      setSalvandoOng(false);
    }
  };

  // Confirmar exclusão de ong
  const handleConfirmarExclusaoOng = () => {
    if (!ongParaExcluir) return;
    const listaAtualizada = excluirOng(ongParaExcluir);
    setOngsList(listaAtualizada);
    if (formItem.ong === ongParaExcluir) {
      setFormItem((prev) => ({ ...prev, ong: listaAtualizada[0] || '' }));
    }
    setFeedback(`Ong "${ongParaExcluir}" removida da lista.`);
    setOngParaExcluir(null);
    setErroOng(null);
  };

  // Exportar para CSV/Excel simples
  const handleExportarCsv = () => {
    const headers = [
      'ONG / Hospital Parceiro',
      'Periodo Inicial',
      'Periodo Final',
      'Numero NF',
      'Descricao da Nota',
      'Data Emissao',
      'Valor Faturamento',
      'Acrescimos/Parcelas',
      'Valor Total',
      'Valores Pagos',
      'Valores Pendentes',
      'Vencimento',
      'Data Pagamento',
      'Status',
      'Forma Pagamento',
      'Fonte Financeira',
    ];

    const rows = itensFiltrados.map((i) => [
      `"${i.ong}"`,
      i.periodoInicial || '',
      i.periodoFinal || '',
      `"${i.numeroNotaFiscal || ''}"`,
      `"${(i.descricaoNota || '').replace(/"/g, '""')}"`,
      i.dataEmissao || '',
      i.valorFaturamento.toFixed(2),
      i.acrescimosOuParcelas.toFixed(2),
      i.valorTotal.toFixed(2),
      i.valorPago.toFixed(2),
      i.valorPendente.toFixed(2),
      i.vencimento || '',
      i.dataPagamento || '',
      `"${i.status || ''}"`,
      `"${i.formaPagamento || ''}"`,
      `"${i.fonteFinanceira || ''}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `faturamento_ongs_hospitais_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const alternarOrdenacao = (campo: string) => {
    setOrdenacao((prev) => ({
      campo,
      dir: prev.campo === campo && prev.dir === 'desc' ? 'asc' : 'desc',
    }));
  };

  return (
    <div className="space-y-6">
      {/* CABEÇALHO COM BOTÃO VOLTAR E AÇÕES */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#E5E8F0] shadow-xs">
        <div className="flex items-center gap-4">
          <Link
            to="/app/financeiro?aba=faturamento"
            className="p-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-gray-600 hover:bg-[#2952F3] hover:text-white hover:border-[#2952F3] transition shadow-xs cursor-pointer group"
            title="Voltar ao Hub de Faturamento"
          >
            <ArrowLeft className="w-5 h-5 transition-transform group-hover:-translate-x-0.5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold uppercase tracking-wider">
                Terceiro Setor & Parceiros
              </span>
              <span className="text-xs text-gray-400">•</span>
              <span className="text-xs font-semibold text-gray-500">
                Parcerias & Instituições
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-1 flex items-center gap-2.5">
              <HeartHandshake className="w-7 h-7 text-[#2952F3]" />
              ONGs e Hospitais Parceiros
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => carregarDados(false)}
            disabled={carregando}
            className="px-3.5 py-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
            title="Sincronizar lançamentos com a nuvem e outros usuários"
          >
            <RefreshCw className={`w-4 h-4 text-blue-600 ${carregando || sincronizandoNuvem ? 'animate-spin' : ''}`} />
            <span>{carregando || sincronizandoNuvem ? 'Sincronizando...' : 'Sincronizar'}</span>
          </button>

          <button
            type="button"
            onClick={() => { setModalGerenciarOngs(true); setErroOng(null); setNovoNomeOng(''); setOngEditando(null); setTermoBuscaOng(''); }}
            className="px-3.5 py-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
          >
            <Building className="w-4 h-4 text-blue-600" />
            <span>Gerenciar ONGs e Hospitais</span>
            {ongsList.length > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-extrabold">{ongsList.length}</span>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportarCsv}
            className="px-3.5 py-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
            title="Exportar dados filtrados para CSV"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span className="hidden sm:inline">Exportar Planilha</span>
          </button>

          <button
            type="button"
            onClick={handleNovoLancamento}
            className="px-4 py-2.5 rounded-2xl bg-[#2952F3] hover:bg-[#1E40AF] text-white text-xs font-bold transition shadow-md shadow-blue-500/25 cursor-pointer flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Lançamento</span>
          </button>
        </div>
      </div>

      {/* FEEDBACK & ERRO ALERTS */}
      {feedback && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between shadow-xs">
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
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{erro}</span>
          </div>
          <button type="button" onClick={() => setErro(null)} className="text-red-700 hover:text-red-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SOMATÓRIO GERAL - CARDS ESQUEMÁTICOS DE INDICADORES (SINCRONIZADO EM TEMPO REAL) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Valores Pagos */}
        <div className="rounded-3xl border border-emerald-200 bg-linear-to-br from-emerald-50/90 via-white to-green-50/40 p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
              Valores Pagos
            </span>
            <span className="p-2.5 rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-emerald-950 tracking-tight">
              {formatMoney(somatorioGeral.totalPago)}
            </h3>
            <div className="flex items-center justify-between text-xs text-emerald-700 font-semibold mt-2">
              <span>{somatorioGeral.qtdPagas} notas liquidadas</span>
              <span>{somatorioGeral.taxaLiquidacao.toFixed(1)}% liquidado</span>
            </div>
          </div>
        </div>

        {/* Card 2: Valores Pendentes */}
        <div className="rounded-3xl border border-amber-200 bg-linear-to-br from-amber-50/90 via-white to-yellow-50/40 p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
              Valores Pendentes
            </span>
            <span className="p-2.5 rounded-2xl bg-amber-100 text-amber-700">
              <Clock className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-amber-950 tracking-tight">
              {formatMoney(somatorioGeral.totalPendente)}
            </h3>
            <div className="flex items-center justify-between text-xs text-amber-800 font-semibold mt-2">
              <span>{somatorioGeral.qtdPendentes} notas em aberto</span>
              <span>Total a receber</span>
            </div>
          </div>
        </div>

        {/* Card 3: Valores a Vencer */}
        <div className="rounded-3xl border border-blue-200 bg-linear-to-br from-blue-50/90 via-white to-indigo-50/40 p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-900">
              Valores a Vencer
            </span>
            <span className="p-2.5 rounded-2xl bg-blue-100 text-blue-700">
              <Calendar className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-blue-950 tracking-tight">
              {formatMoney(somatorioGeral.totalAVencer)}
            </h3>
            <div className="flex items-center justify-between text-xs text-blue-800 font-semibold mt-2">
              <span>Dentro do prazo</span>
              <span>Aguardando repasse</span>
            </div>
          </div>
        </div>

        {/* Card 4: Débitos Vencidos */}
        <div className="rounded-3xl border border-rose-200 bg-linear-to-br from-rose-50/90 via-white to-red-50/40 p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-rose-900">
              Débitos Vencidos
            </span>
            <span className="p-2.5 rounded-2xl bg-rose-100 text-rose-700">
              <AlertCircle className="w-5 h-5" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-rose-950 tracking-tight">
              {formatMoney(somatorioGeral.totalDebitosVencidos)}
            </h3>
            <div className="flex items-center justify-between text-xs text-rose-800 font-semibold mt-2">
              <span>Atraso de repasse</span>
              <span className="font-bold text-rose-700">Atenção</span>
            </div>
          </div>
        </div>
      </div>

      {/* BARRA DE FILTROS DINÂMICOS E INTERATIVOS */}
      <div className="bg-white p-5 rounded-3xl border border-[#E5E8F0] shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          {/* Campo de Busca Rápida */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              placeholder="Buscar por ONG/hospital, nº da nota fiscal, banco ou forma de pagamento..."
              className="w-full pl-10 pr-9 py-2.5 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20 focus:border-[#2952F3]"
            />
            {termoBusca && (
              <button
                type="button"
                onClick={() => setTermoBusca('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Seletores de Filtro */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Ong */}
            <select
              value={filtroOng}
              onChange={(e) => setFiltroOng(e.target.value)}
              className="px-3 py-2 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
            >
              <option value="todas">Todas as ONGs e Hospitais ({ongsList.length})</option>
              {ongsList.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            {/* Status */}
            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              className="px-3 py-2 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
            >
              <option value="todos">Selecione o Status</option>
              <option value="PAGO">Pago</option>
              <option value="PENDENTE">Pendente</option>
              <option value="VENCIDO">Vencido</option>
            </select>

            {/* Ano */}
            <select
              value={filtroAno}
              onChange={(e) => setFiltroAno(e.target.value)}
              className="px-3 py-2 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
            >
              <option value="todos">Selecione o Ano</option>
              {anosDisponiveis.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            {/* Banco / Fonte */}
            <select
              value={filtroFonte}
              onChange={(e) => setFiltroFonte(e.target.value)}
              className="px-3 py-2 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
            >
              <option value="todas">Selecione a Fonte</option>
              {FONTES_FINANCEIRAS_PADRAO.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>

            {(termoBusca || filtroOng !== 'todas' || filtroStatus !== 'todos' || filtroAno !== 'todos' || filtroFonte !== 'todas') && (
              <button
                type="button"
                onClick={() => {
                  setTermoBusca('');
                  setFiltroOng('todas');
                  setFiltroStatus('todos');
                  setFiltroAno('todos');
                  setFiltroMes('todos');
                  setFiltroFonte('todas');
                }}
                className="px-3 py-2 rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold transition cursor-pointer"
              >
                Limpar Filtros
              </button>
            )}
          </div>
        </div>

        {/* Resumo da Contagem Filtrada (exibido quando filtrado) */}
        {temFiltroAtivo && (
          <div className="flex items-center justify-between text-xs text-gray-500 pt-2 border-t border-gray-100">
            <div>
              Exibindo <span className="font-bold text-gray-900">{itensFiltrados.length}</span> de <span className="font-bold text-gray-900">{faturamentos.length}</span> lançamentos
            </div>
            <div className="font-semibold text-gray-700">
              Total Faturado no Filtro: <span className="font-bold text-blue-700">{formatMoney(somatorioGeral.totalFaturamento)}</span>
            </div>
          </div>
        )}
      </div>

      {/* TABELA ESQUEMÁTICA COMPLETA DE FATURAMENTO DAS PREFEITURAS (SOMENTE APÓS FILTRO ATIVO) */}
      {!temFiltroAtivo ? (
        <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2952F3] mx-auto mb-3">
            <Filter className="w-7 h-7" />
          </div>
          <h3 className="text-base font-extrabold text-gray-900">
            Selecione uma ong ou filtro para visualizar a listagem
          </h3>
          <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
            Escolha uma ong, status, período ou digite uma busca nos filtros acima para carregar automaticamente a listagem detalhada.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl border border-[#E5E8F0] bg-white overflow-hidden shadow-sm">
          <div className="overflow-x-auto xl:overflow-x-visible">
            <table className="w-full text-left text-[11px] leading-tight">
            <thead className="bg-[#F8FAFC] text-gray-700 font-bold border-b border-[#E5E8F0] select-none text-[11px]">
              <tr>
                <th
                  onClick={() => alternarOrdenacao('ong')}
                  className="py-3 px-3 cursor-pointer hover:bg-gray-100 transition min-w-[130px]"
                >
                  <div className="flex items-center gap-1">
                    <span>ONG / Hospital</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-gray-400" />
                  </div>
                </th>
                <th
                  onClick={() => alternarOrdenacao('periodoInicial')}
                  className="py-3 px-2 cursor-pointer hover:bg-gray-100 transition min-w-[135px]"
                >
                  <div className="flex items-center gap-1">
                    <span>Período Ini / Fim</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-gray-400" />
                  </div>
                </th>
                <th
                  onClick={() => alternarOrdenacao('numeroNotaFiscal')}
                  className="py-3 px-2 cursor-pointer hover:bg-gray-100 transition min-w-[65px]"
                >
                  <div className="flex items-center gap-1">
                    <span>Nº NF</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-gray-400" />
                  </div>
                </th>
                <th
                  onClick={() => alternarOrdenacao('dataEmissao')}
                  className="py-3 px-2 cursor-pointer hover:bg-gray-100 transition min-w-[75px]"
                >
                  <div className="flex items-center gap-1">
                    <span>Emissão</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-gray-400" />
                  </div>
                </th>
                <th
                  onClick={() => alternarOrdenacao('valorTotal')}
                  className="py-3 px-2 text-right cursor-pointer hover:bg-gray-100 transition font-extrabold text-gray-900 min-w-[85px]"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Valor Total</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-gray-400" />
                  </div>
                </th>
                <th
                  onClick={() => alternarOrdenacao('valorPago')}
                  className="py-3 px-2 text-right text-emerald-700 cursor-pointer hover:bg-gray-100 transition min-w-[85px]"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Valores Pagos</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-emerald-600" />
                  </div>
                </th>
                <th
                  onClick={() => alternarOrdenacao('valorPendente')}
                  className="py-3 px-2 text-right text-amber-700 cursor-pointer hover:bg-gray-100 transition min-w-[85px]"
                >
                  <div className="flex items-center justify-end gap-1">
                    <span>Pendentes</span>
                    <ArrowUpDown className="w-2.5 h-2.5 text-amber-600" />
                  </div>
                </th>
                <th className="py-3 px-2 text-center min-w-[80px]">Vencimento</th>
                <th className="py-3 px-2 text-center min-w-[80px]">Data Pgto</th>
                <th className="py-3 px-2 text-center min-w-[75px]">Status</th>
                <th className="py-3 px-2 min-w-[80px]">Forma</th>
                <th className="py-3 px-2 min-w-[70px]">Banco</th>
                <th className="py-3 px-2 text-center min-w-[50px]">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8F0]">
              {carregando ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-5 h-5 animate-spin text-[#2952F3]" />
                      <span>Carregando dados de ONGs e hospitais parceiros...</span>
                    </div>
                  </td>
                </tr>
              ) : itensFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-gray-400">
                    <p className="font-semibold text-gray-600">Nenhum faturamento encontrado</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">Tente ajustar os termos de busca ou filtros aplicados.</p>
                  </td>
                </tr>
              ) : (
                itensFiltrados.map((item) => {
                  const statusUp = (item.status || '').toUpperCase();
                  const isPago = statusUp === 'PAGO' || (item.valorPago > 0 && item.valorPendente === 0);
                  const isVencido = statusUp === 'VENCIDO';

                  return (
                    <tr key={item.id} className="hover:bg-[#F9FBFF] transition group">
                      {/* Ong */}
                      <td className="py-2.5 px-3 font-bold text-gray-900 max-w-[170px]" title={item.ong}>
                        <div className="flex items-center gap-1.5 truncate">
                          <HeartHandshake className="w-3.5 h-3.5 text-[#2952F3] shrink-0" />
                          <span className="truncate">{item.ong}</span>
                        </div>
                        {(() => {
                          const unidVinculada =
                            vinculosOngs[item.ong] ||
                            obterUnidadeVinculadaOng(item.ong, vinculosOngs);
                          if (!unidVinculada) return null;
                          return (
                            <div className="mt-0.5">
                              <span
                                className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200"
                                title={`Pagamentos desta ong incidem na comissão da unidade ${unidVinculada}`}
                              >
                                <Building2 className="w-2.5 h-2.5 text-blue-600" />
                                {unidVinculada}
                              </span>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Período Inicial / Período Final */}
                      <td className="py-2.5 px-2 text-gray-700 whitespace-nowrap">
                        <span>{formatDate(item.periodoInicial)}</span>
                        <span className="text-gray-300 mx-1 font-normal">|</span>
                        <span>{formatDate(item.periodoFinal)}</span>
                      </td>

                      {/* NF & Emissão */}
                      <td className="py-2.5 px-2 font-semibold text-gray-900 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span>{item.numeroNotaFiscal || '-'}</span>
                          {item.descricaoNota && (
                            <span
                              className="text-[10px] text-gray-500 font-normal truncate max-w-[150px]"
                              title={item.descricaoNota}
                            >
                              {item.descricaoNota}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-gray-600 whitespace-nowrap">{formatDate(item.dataEmissao)}</td>

                      {/* Valores */}
                      <td className="py-2.5 px-2 text-right font-bold text-gray-900 whitespace-nowrap">{formatMoney(item.valorTotal)}</td>
                      <td className="py-2.5 px-2 text-right font-semibold text-emerald-700 bg-emerald-50/20 whitespace-nowrap">
                        {item.valorPago ? formatMoney(item.valorPago) : '-'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-semibold text-amber-800 bg-amber-50/20 whitespace-nowrap">
                        {item.valorPendente ? formatMoney(item.valorPendente) : '-'}
                      </td>

                      {/* Datas & Status */}
                      <td className="py-2.5 px-2 text-center text-gray-600 whitespace-nowrap">{formatDate(item.vencimento)}</td>
                      <td className="py-2.5 px-2 text-center text-emerald-800 whitespace-nowrap">{formatDate(item.dataPagamento)}</td>

                      {/* Status com Seletor Rápido Interativo (Sincronização em tempo real) */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <div className="relative inline-flex items-center justify-center">
                          <select
                            value={statusUp}
                            disabled={alterandoStatusId === item.id}
                            onChange={(e) => handleMudarStatusRapido(item.id, e.target.value)}
                            aria-label={`Alterar status da NF ${item.numeroNotaFiscal || item.id}`}
                            className={`appearance-none cursor-pointer text-[9px] font-extrabold tracking-wider uppercase pl-2.5 pr-5 py-1 rounded-full border shadow-2xs transition-all focus:outline-none focus:ring-2 focus:ring-offset-1 ${
                              isPago
                                ? 'bg-emerald-100/90 text-emerald-800 border-emerald-300 hover:bg-emerald-200 focus:ring-emerald-400'
                                : isVencido
                                ? 'bg-rose-100/90 text-rose-800 border-rose-300 hover:bg-rose-200 focus:ring-rose-400'
                                : 'bg-amber-100/90 text-amber-800 border-amber-300 hover:bg-amber-200 focus:ring-amber-400'
                            } ${alterandoStatusId === item.id ? 'opacity-50 cursor-wait' : ''}`}
                            title="Clique para alterar status e sincronizar com todos os usuários"
                          >
                            <option value="PENDENTE">PENDENTE</option>
                            <option value="PAGO">PAGO</option>
                            <option value="VENCIDO">VENCIDO</option>
                          </select>
                          {alterandoStatusId === item.id ? (
                            <RefreshCw className="w-2.5 h-2.5 absolute right-1.5 top-1/2 -translate-y-1/2 animate-spin text-gray-600 pointer-events-none" />
                          ) : (
                            <ChevronDown className="w-2.5 h-2.5 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none text-current opacity-70" />
                          )}
                        </div>
                      </td>

                      {/* Forma & Fonte */}
                      <td className="py-2.5 px-2 text-gray-600 truncate max-w-[90px]" title={item.formaPagamento}>{item.formaPagamento || '-'}</td>
                      <td className="py-2.5 px-2 text-gray-700 font-bold truncate max-w-[80px]" title={item.fonteFinanceira}>{item.fonteFinanceira || '-'}</td>

                      {/* Ações */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditarLancamento(item)}
                            className="p-1 rounded-md text-gray-500 hover:text-[#2952F3] hover:bg-blue-50 transition cursor-pointer"
                            title="Editar lançamento"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setItemParaExcluir(item)}
                            className="p-1 rounded-md text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            title="Excluir lançamento"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {itensFiltrados.length > 0 && (
              <tfoot>
                <tr className="bg-gray-100/95 font-extrabold text-[11px] text-gray-900 border-t-2 border-gray-300">
                  <td className="py-3 px-3 uppercase tracking-wider">TOTAL DO FILTRO</td>
                  <td colSpan={3} className="py-3 px-2 text-gray-500">
                    {itensFiltrados.length} registros contabilizados
                  </td>
                  <td className="py-3 px-2 text-right text-gray-900 font-extrabold whitespace-nowrap">
                    {formatMoney(somatorioGeral.totalFaturamento)}
                  </td>
                  <td className="py-3 px-2 text-right text-emerald-800 whitespace-nowrap">
                    {formatMoney(somatorioGeral.totalPago)}
                  </td>
                  <td className="py-3 px-2 text-right text-amber-900 whitespace-nowrap">
                    {formatMoney(somatorioGeral.totalPendente)}
                  </td>
                  <td colSpan={6} className="py-3 px-2"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      )}

      {/* MODAL DE CRIAÇÃO / EDIÇÃO DE FATURAMENTO */}
      <Dialog open={modalItemAberto} onOpenChange={setModalItemAberto}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <HeartHandshake className="w-5 h-5 text-[#2952F3]" />
              {itemEditando ? 'Editar Faturamento — ONG / Hospital' : 'Novo Faturamento — ONG / Hospital'}
            </DialogTitle>
            <DialogDescription>
              Preencha os dados do faturamento conforme a nota fiscal, valores e status de pagamento.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarItem} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Ong */}
              {/* Ong */}
              <div className="sm:col-span-2">
                <label htmlFor="form-item-ong" className="block text-xs font-bold text-gray-700 mb-1">ONG / Hospital Parceiro *</label>
                <div className="flex gap-2">
                  <select
                    id="form-item-ong"
                    value={formItem.ong}
                    onChange={(e) => setFormItem((prev) => ({ ...prev, ong: e.target.value }))}
                    className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                    required
                  >
                    <option value="">Selecione a ONG ou Hospital</option>
                    {ongsList.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => { setModalGerenciarOngs(true); setErroOng(null); setNovoNomeOng(''); setOngEditando(null); setTermoBuscaOng(''); }}
                    className="px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-blue-600 transition"
                  >
                    + Nova
                  </button>
                </div>
              </div>

              {/* Período Inicial */}
              <div>
                <label htmlFor="form-item-periodo-inicial" className="block text-xs font-bold text-gray-700 mb-1">Período Inicial</label>
                <input
                  id="form-item-periodo-inicial"
                  type="date"
                  value={formItem.periodoInicial}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, periodoInicial: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Período Final */}
              <div>
                <label htmlFor="form-item-periodo-final" className="block text-xs font-bold text-gray-700 mb-1">Período Final</label>
                <input
                  id="form-item-periodo-final"
                  type="date"
                  value={formItem.periodoFinal}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, periodoFinal: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Número NF */}
              <div>
                <label htmlFor="form-item-numero-nf" className="block text-xs font-bold text-gray-700 mb-1">Nº Nota Fiscal</label>
                <input
                  id="form-item-numero-nf"
                  type="text"
                  value={formItem.numeroNotaFiscal}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, numeroNotaFiscal: e.target.value }))}
                  placeholder="Ex.: 1066"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Data Emissão */}
              <div>
                <label htmlFor="form-item-data-emissao" className="block text-xs font-bold text-gray-700 mb-1">Data de Emissão da NF</label>
                <input
                  id="form-item-data-emissao"
                  type="date"
                  value={formItem.dataEmissao}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, dataEmissao: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Descrição da Nota */}
              <div className="sm:col-span-2">
                <label htmlFor="form-item-descricao-nota" className="block text-xs font-bold text-gray-700 mb-1">
                  Descrição da Nota
                </label>
                <input
                  id="form-item-descricao-nota"
                  type="text"
                  value={formItem.descricaoNota}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, descricaoNota: e.target.value }))}
                  placeholder="Ex.: Prestação de serviços de análises clínicas ambulatoriais ref. ao mês 08/2026"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Valor do Faturamento */}
              <div>
                <label htmlFor="form-item-valor-faturamento" className="block text-xs font-bold text-gray-700 mb-1">Valor do Faturamento (R$) *</label>
                <input
                  id="form-item-valor-faturamento"
                  type="number"
                  step="0.01"
                  value={formItem.valorFaturamento}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, valorFaturamento: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                  required
                />
              </div>

              {/* Acréscimos ou Parcelas */}
              <div>
                <label htmlFor="form-item-acrescimos" className="block text-xs font-bold text-gray-700 mb-1">Acréscimos ou Parcelas (R$)</label>
                <input
                  id="form-item-acrescimos"
                  type="number"
                  step="0.01"
                  value={formItem.acrescimosOuParcelas}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, acrescimosOuParcelas: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Status */}
              <div>
                <label htmlFor="form-item-status" className="block text-xs font-bold text-gray-700 mb-1">Status de Pagamento *</label>
                <select
                  id="form-item-status"
                  value={formItem.status}
                  onChange={(e) => {
                    const novoSt = e.target.value;
                    setFormItem((prev) => {
                      const updated = { ...prev, status: novoSt };
                      if (novoSt === 'PAGO') {
                        if (!updated.dataPagamento) {
                          updated.dataPagamento = new Date().toISOString().split('T')[0];
                        }
                        if (!updated.valorPago || Number(updated.valorPago.replace(',', '.')) <= 0) {
                          const valF = Number(updated.valorFaturamento.replace(',', '.')) || 0;
                          const acr = Number(updated.acrescimosOuParcelas.replace(',', '.')) || 0;
                          const vTot = Math.round((valF + acr) * 100) / 100;
                          updated.valorPago = vTot > 0 ? String(vTot) : '';
                          updated.valorPendente = '0';
                        }
                      }
                      return updated;
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="PENDENTE">PENDENTE</option>
                  <option value="PAGO">PAGO</option>
                  <option value="VENCIDO">VENCIDO</option>
                </select>
              </div>

              {/* Aviso em destaque quando status for PAGO mostrando o que precisa ser colocado */}
              {formItem.status === 'PAGO' && (
                <div className="sm:col-span-2 p-3.5 rounded-2xl bg-emerald-50 border-2 border-emerald-300 text-emerald-950 text-xs shadow-xs space-y-1 animate-in fade-in">
                  <div className="flex items-center gap-2 font-bold text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Informações obrigatórias para confirmação do pagamento (PAGO):</span>
                  </div>
                  <p className="text-[11px] text-emerald-800 pl-6">
                    Preencha ou confirme os 4 campos abaixo destacados: <strong>Valores Pagos</strong>, <strong>Data de Pagamento</strong>, <strong>Forma de Pagamento</strong> e <strong>Banco / Fonte Financeira</strong>.
                  </p>
                </div>
              )}

              {/* Valores Pagos */}
              <div className={formItem.status === 'PAGO' ? 'p-2.5 rounded-2xl bg-emerald-50/60 border border-emerald-300' : ''}>
                <label htmlFor="form-item-valor-pago" className="block text-xs font-bold text-emerald-800 mb-1">
                  Valores Pagos (R$) {formItem.status === 'PAGO' && <span className="text-red-500 font-extrabold">* (Obrigatório)</span>}
                </label>
                <input
                  id="form-item-valor-pago"
                  type="number"
                  step="0.01"
                  value={formItem.valorPago}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, valorPago: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white text-xs font-bold text-emerald-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Data Pagamento */}
              <div className={formItem.status === 'PAGO' ? 'p-2.5 rounded-2xl bg-emerald-50/60 border border-emerald-300' : ''}>
                <label htmlFor="form-item-data-pagamento" className="block text-xs font-bold text-gray-700 mb-1">
                  Data de Pagamento {formItem.status === 'PAGO' && <span className="text-red-500 font-extrabold">* (Obrigatório)</span>}
                </label>
                <input
                  id="form-item-data-pagamento"
                  type="date"
                  value={formItem.dataPagamento}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, dataPagamento: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Forma de Pagamento */}
              <div className={formItem.status === 'PAGO' ? 'p-2.5 rounded-2xl bg-emerald-50/60 border border-emerald-300' : ''}>
                <label htmlFor="form-item-forma-pagamento" className="block text-xs font-bold text-gray-700 mb-1">
                  Forma de Pagamento {formItem.status === 'PAGO' && <span className="text-red-500 font-extrabold">* (Obrigatório)</span>}
                </label>
                <select
                  id="form-item-forma-pagamento"
                  value={formItem.formaPagamento}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, formaPagamento: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  {FORMAS_PAGAMENTO_PADRAO.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              {/* Fonte Financeira */}
              <div className={formItem.status === 'PAGO' ? 'p-2.5 rounded-2xl bg-emerald-50/60 border border-emerald-300' : ''}>
                <label htmlFor="form-item-fonte-financeira" className="block text-xs font-bold text-gray-700 mb-1">
                  Fonte Financeira (Banco) {formItem.status === 'PAGO' && <span className="text-red-500 font-extrabold">* (Obrigatório)</span>}
                </label>
                <select
                  id="form-item-fonte-financeira"
                  value={formItem.fonteFinanceira}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, fonteFinanceira: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  {FONTES_FINANCEIRAS_PADRAO.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              {/* Vencimento */}
              <div>
                <label htmlFor="form-item-vencimento" className="block text-xs font-bold text-gray-700 mb-1">Data de Vencimento</label>
                <input
                  id="form-item-vencimento"
                  type="date"
                  value={formItem.vencimento}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, vencimento: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>
            </div>

            <DialogFooter className="pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setModalItemAberto(false)}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="px-5 py-2.5 rounded-xl bg-[#2952F3] hover:bg-[#1E40AF] text-white text-xs font-bold transition shadow-md shadow-blue-500/25 cursor-pointer disabled:opacity-50"
              >
                {salvando ? 'Salvando...' : itemEditando ? 'Salvar Alterações' : 'Cadastrar Faturamento'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL DE GERENCIAMENTO DE PREFEITURAS */}
      <Dialog open={modalGerenciarOngs} onOpenChange={(open) => { setModalGerenciarOngs(open); if (!open) { setOngEditando(null); setOngParaExcluir(null); setErroOng(null); } }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2.5 text-gray-900 font-bold">
              <span className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
                <Building className="w-5 h-5" />
              </span>
              Gerenciar ONGs e Hospitais
            </DialogTitle>
            <DialogDescription>
              Cadastre, edite ou exclua os órgãos municipais atendidos pelo laboratório.
            </DialogDescription>
          </DialogHeader>

          {/* FORMULÁRIO DE ADIÇÃO COM VÍNCULO DE UNIDADE */}
          <form onSubmit={handleSalvarNovaOng} className="shrink-0 pt-2 space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={novoNomeOng}
                  onChange={(e) => { setNovoNomeOng(e.target.value); setErroOng(null); }}
                  placeholder="Nome da ONG ou Hospital (ex.: Hospital São Lucas)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/10 transition"
                  maxLength={80}
                />
              </div>
              <button
                type="submit"
                disabled={!novoNomeOng.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#2952F3] hover:bg-[#1E40AF] text-white text-xs font-bold transition shadow-md shadow-blue-500/20 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </button>
            </div>

            {/* Vínculo de Unidade na Criação */}
            <div className="flex items-center gap-2 px-1">
              <span className="text-[11px] font-bold text-gray-600 shrink-0 flex items-center gap-1">
                <Building2 className="w-3 h-3 text-[#2952F3]" />
                Vincular à Unidade:
              </span>
              <select
                aria-label="Vincular à Unidade"
                value={novaOngUnidade}
                onChange={(e) => setNovaOngUnidade(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
              >
                <option value="">Sem vínculo (Nenhuma unidade)</option>
                {UNIDADES_OFICIAIS.map((unid) => (
                  <option key={unid} value={unid}>
                    {unid}
                  </option>
                ))}
              </select>
            </div>

            {erroOng && (
              <p className="mt-1.5 text-[11px] text-red-600 font-semibold flex items-center gap-1">
                <AlertCircle className="w-3 h-3 shrink-0" /> {erroOng}
              </p>
            )}
          </form>

          {/* BUSCA NA LISTA */}
          {ongsList.length > 3 && (
            <div className="shrink-0 relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              <input
                type="text"
                value={termoBuscaOng}
                onChange={(e) => setTermoBuscaOng(e.target.value)}
                placeholder="Filtrar ONGs e hospitais..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-700 focus:outline-none focus:border-[#2952F3] transition"
              />
            </div>
          )}

          {/* LISTA DE PREFEITURAS */}
          <div className="flex-1 overflow-y-auto mt-2 -mx-1 px-1 space-y-1.5 min-h-0">
            {ongsList.length === 0 ? (
              <div className="py-10 flex flex-col items-center gap-3 text-gray-400">
                <Building className="w-10 h-10 opacity-20" />
                <p className="text-xs font-semibold text-center">Nenhuma ONG ou hospital cadastrado ainda.<br />Use o campo acima para adicionar o primeiro.</p>
              </div>
            ) : (
              (() => {
                const listaFiltrada = ongsList.filter((p) =>
                  !termoBuscaOng.trim() || p.toLowerCase().includes(termoBuscaOng.toLowerCase())
                );
                if (listaFiltrada.length === 0) {
                  return (
                    <div className="py-8 text-center text-xs text-gray-400 font-semibold">
                      Nenhuma ong corresponde à busca.
                    </div>
                  );
                }
                return listaFiltrada.map((pref) => (
                  <div
                    key={pref}
                    className={`group flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition ${
                      ongEditando === pref
                        ? 'border-[#2952F3] bg-blue-50/70 shadow-sm'
                        : ongParaExcluir === pref
                        ? 'border-rose-300 bg-rose-50/70'
                        : 'border-gray-100 bg-white hover:border-gray-200 hover:bg-gray-50/60'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#2952F3]/30 shrink-0 group-hover:bg-[#2952F3]/50 transition" />

                    {ongEditando === pref ? (
                      /* Modo edição inline */
                      <>
                        <input
                          type="text"
                          value={ongEditandoNome}
                          onChange={(e) => { setOngEditandoNome(e.target.value); setErroOng(null); }}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSalvarEdicaoOng(); } if (e.key === 'Escape') { setOngEditando(null); setErroOng(null); } }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#2952F3] bg-white text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20"
                          autoFocus
                          maxLength={80}
                        />
                        <button
                          type="button"
                          onClick={handleSalvarEdicaoOng}
                          disabled={salvandoOng || !ongEditandoNome.trim()}
                          className="p-1.5 rounded-lg bg-[#2952F3] text-white hover:bg-[#1E40AF] transition disabled:opacity-40 cursor-pointer shrink-0"
                          title="Salvar"
                        >
                          {salvandoOng ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setOngEditando(null); setErroOng(null); }}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 transition cursor-pointer shrink-0"
                          title="Cancelar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : ongParaExcluir === pref ? (
                      /* Modo confirmação de exclusão */
                      <>
                        <span className="flex-1 min-w-0 text-xs font-bold text-rose-700 truncate">{pref}</span>
                        <span className="text-[10px] text-rose-600 font-semibold shrink-0">Confirmar exclusão?</span>
                        <button
                          type="button"
                          onClick={handleConfirmarExclusaoOng}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold transition cursor-pointer shrink-0"
                        >
                          Excluir
                        </button>
                        <button
                          type="button"
                          onClick={() => setOngParaExcluir(null)}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 transition cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      /* Modo visualização normal */
                      <>
                        <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-gray-800 truncate">{pref}</span>

                          {/* Seletor rápido de Unidade Vinculada */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label className="text-[10px] text-gray-500 font-bold hidden sm:inline">Unidade:</label>
                            <select
                              aria-label={`Vincular unidade à ong ${pref}`}
                              value={vinculosOngs[pref] || ''}
                              onChange={(e) => handleAlterarVinculoOng(pref, e.target.value)}
                              className={`text-[11px] font-bold px-2 py-1 rounded-lg border transition cursor-pointer outline-none ${
                                vinculosOngs[pref]
                                  ? 'border-blue-300 bg-blue-50 text-blue-900 font-black'
                                  : 'border-gray-200 bg-gray-50 text-gray-500 hover:border-gray-300'
                              }`}
                              title="Selecione a unidade que receberá a comissão sobre os pagamentos desta ong"
                            >
                              <option value="">Sem vínculo</option>
                              {UNIDADES_OFICIAIS.map((unid) => (
                                <option key={unid} value={unid}>
                                  {unid}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => handleIniciarEdicaoOng(pref)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-[#2952F3] hover:bg-blue-50 transition cursor-pointer"
                            title="Editar nome"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setOngParaExcluir(pref); setOngEditando(null); }}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            title="Excluir instituição"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ));
              })()
            )}
          </div>

          {/* RODAPÉ COM CONTADOR */}
          <div className="shrink-0 pt-3 mt-1 border-t border-gray-100 flex items-center justify-between">
            <span className="text-[11px] text-gray-400 font-semibold">
              {ongsList.length} {ongsList.length === 1 ? 'instituição cadastrada' : 'instituições cadastradas'}
            </span>
            <button
              type="button"
              onClick={() => setModalGerenciarOngs(false)}
              className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO */}
      <Dialog open={Boolean(itemParaExcluir)} onOpenChange={(open) => !open && setItemParaExcluir(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700 font-bold">
              <Trash2 className="w-5 h-5" />
              Excluir Lançamento
            </DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir o faturamento de <span className="font-bold text-gray-900">{itemParaExcluir?.ong}</span> (NF: {itemParaExcluir?.numeroNotaFiscal || 'S/N'}, Valor: {formatMoney(itemParaExcluir?.valorTotal)})? Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setItemParaExcluir(null)}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={salvando}
              onClick={handleConfirmarExclusao}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shadow-md shadow-rose-500/25 cursor-pointer disabled:opacity-50"
            >
              {salvando ? 'Excluindo...' : 'Confirmar Exclusão'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
