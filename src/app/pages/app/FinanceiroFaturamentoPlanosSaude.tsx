import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Plus,
  RefreshCw,
  Search,
  AlertCircle,
  X,
  Edit2,
  Trash2,
  ChevronDown,
  ArrowUpDown,
  CreditCard,
  Building,
  Building2,
  Pencil,
  Check,
  HeartPulse,
  FileText,
  AlignLeft,
  Send,
} from 'lucide-react';
import {
  FaturamentoPlanoSaudeItem,
  listarFaturamentosPlanosSaude,
  criarFaturamentoPlanoSaude,
  atualizarFaturamentoPlanoSaude,
  atualizarStatusFaturamentoPlanoSaude,
  excluirFaturamentoPlanoSaude,
  obterPlanosSaudeCadastrados,
  obterPlanosSaudeCadastradosRemoto,
  adicionarPlanoSaude,
  editarPlanoSaude,
  excluirPlanoSaude,
  obterVinculosPlanosSaudeUnidades,
  obterVinculosPlanosSaudeUnidadesRemoto,
  vincularPlanoSaudeAUnidade,
  obterUnidadeVinculadaPlanoSaude,
  FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT,
  PLANOS_SAUDE_VINCULOS_UPDATED_EVENT,
} from '../../utils/planosSaudeFaturamentoApi';
import { listarUnidades, type UnidadeResumo } from '../../utils/unidadesApi';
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

const FORMAS_PAGAMENTO_PADRAO = ['TRANSFERÊNCIA', 'PIX', 'DINHEIRO', 'BOLETO', 'CHEQUE', 'DEPÓSITO'];
const FONTES_FINANCEIRAS_PADRAO = ['SICREDI', 'INTER', 'SANTANDER', 'BRADESCO', 'BANCO DO BRASIL', 'CAIXA', 'ITAÚ'];

export default function FinanceiroFaturamentoPlanosSaude() {
  const [faturamentos, setFaturamentos] = useState<FaturamentoPlanoSaudeItem[]>([]);
  const [planosList, setPlanosList] = useState<string[]>([]);
  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [sincronizandoNuvem, setSincronizandoNuvem] = useState<boolean>(false);
  const [alterandoStatusId, setAlterandoStatusId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Filtros em tempo real
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [filtroPlano, setFiltroPlano] = useState<string>('todas');
  const [filtroUnidade, setFiltroUnidade] = useState<string>('todas');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [filtroAno, setFiltroAno] = useState<string>('todos');
  const [modalPagamentoPeriodoAberto, setModalPagamentoPeriodoAberto] = useState(false);
  const [valorPagamentoPeriodo, setValorPagamentoPeriodo] = useState('');
  const [dataPagamentoPeriodo, setDataPagamentoPeriodo] = useState(() => new Date().toISOString().split('T')[0]);
  const [formaPagamentoPeriodo, setFormaPagamentoPeriodo] = useState('TRANSFERÊNCIA');
  const [fonteFinanceiraPeriodo, setFonteFinanceiraPeriodo] = useState(FONTES_FINANCEIRAS_PADRAO[0] || 'SICREDI');
  const [observacoesPeriodo, setObservacoesPeriodo] = useState('');
  const [salvandoPagamentoPeriodo, setSalvandoPagamentoPeriodo] = useState(false);
  const [filtroMes, setFiltroMes] = useState<string>('todos');
  const [filtroFonte, setFiltroFonte] = useState<string>('todas');

  // Verifica se o usuário selecionou qualquer filtro ou busca
  const temFiltroAtivo = useMemo(() => {
    return (
      Boolean(termoBusca.trim()) ||
      filtroPlano !== 'todas' ||
      filtroUnidade !== 'todas' ||
      filtroStatus !== 'todos' ||
      filtroAno !== 'todos' ||
      filtroFonte !== 'todas'
    );
  }, [termoBusca, filtroPlano, filtroUnidade, filtroStatus, filtroAno, filtroFonte]);

  const [ordenacao, setOrdenacao] = useState<{ campo: string; dir: 'asc' | 'desc' }>({
    campo: 'dataEmissao',
    dir: 'desc',
  });

  // Modal de Lançamento / Edição
  const [modalItemAberto, setModalItemAberto] = useState<boolean>(false);
  const [itemEditando, setItemEditando] = useState<FaturamentoPlanoSaudeItem | null>(null);
  const [formItem, setFormItem] = useState<{
    planoSaude: string;
    unidadeId: string;
    unidadeNome: string;
    periodoInicial: string;
    periodoFinal: string;
    numeroNotaFiscal: string;
    dataEmissao: string;
    dataEnvioLote: string;
    descricaoNota: string;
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
    planoSaude: '',
    unidadeId: '',
    unidadeNome: '',
    periodoInicial: '',
    periodoFinal: '',
    numeroNotaFiscal: '',
    dataEmissao: '',
    dataEnvioLote: '',
    descricaoNota: '',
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

  // Modal de Gerenciamento de Planos de Saúde (cadastro, edição, exclusão)
  const [modalGerenciarPlanos, setModalGerenciarPlanos] = useState<boolean>(false);
  const [novoNomePlano, setNovoNomePlano] = useState<string>('');
  const [novaPlanoUnidade, setNovaPlanoUnidade] = useState<string>('');
  const [vinculosPlanos, setVinculosPlanos] = useState<Record<string, string>>(() =>
    obterVinculosPlanosSaudeUnidades()
  );
  const [termoBuscaPlano, setTermoBuscaPlano] = useState<string>('');
  const [planoEditando, setPlanoEditando] = useState<string | null>(null);
  const [planoEditandoNome, setPlanoEditandoNome] = useState<string>('');
  const [planoParaExcluir, setPlanoParaExcluir] = useState<string | null>(null);
  const [salvandoPlano, setSalvandoPlano] = useState<boolean>(false);
  const [erroPlano, setErroPlano] = useState<string | null>(null);

  // Modal de Confirmação de Exclusão
  const [itemParaExcluir, setItemParaExcluir] = useState<FaturamentoPlanoSaudeItem | null>(null);

  const isMountedRef = useRef<boolean>(true);

  const carregarDados = async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    else setSincronizandoNuvem(true);
    try {
      const [itens, planos, listaUnidades, vinculosRemotos] = await Promise.all([
        listarFaturamentosPlanosSaude(),
        obterPlanosSaudeCadastradosRemoto(),
        listarUnidades().catch(() => [] as UnidadeResumo[]),
        obterVinculosPlanosSaudeUnidadesRemoto(),
      ]);
      if (isMountedRef.current) {
        setFaturamentos(itens);
        setPlanosList(planos);
        setUnidades(listaUnidades);
        setVinculosPlanos(vinculosRemotos);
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
        (e.key === 'labstock_faturamento_planos_saude_items' ||
          e.key === 'labstock_faturamento_planos_saude_lista' ||
          e.key === 'labstock_faturamento_planos_saude_vinculos_unidades')
      ) {
        if (e.key === 'labstock_faturamento_planos_saude_vinculos_unidades') {
          setVinculosPlanos(obterVinculosPlanosSaudeUnidades());
        }
        carregarDados(true);
      }
    };
    window.addEventListener('storage', handleStorage);

    // Sincroniza no evento customizado de atualização
    const handleCustomUpdated = () => {
      if (isMountedRef.current) carregarDados(true);
    };
    window.addEventListener(FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT, handleCustomUpdated);

    const handleVinculosUpdated = () => {
      if (isMountedRef.current) setVinculosPlanos(obterVinculosPlanosSaudeUnidades());
    };
    window.addEventListener(PLANOS_SAUDE_VINCULOS_UPDATED_EVENT, handleVinculosUpdated);

    // BroadcastChannel para sincronização instantânea entre abas
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel('faturamento_planos_saude_channel');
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
      window.removeEventListener(FATURAMENTO_PLANOS_SAUDE_UPDATED_EVENT, handleCustomUpdated);
      window.removeEventListener(PLANOS_SAUDE_VINCULOS_UPDATED_EVENT, handleVinculosUpdated);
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
      const atualizado = await atualizarStatusFaturamentoPlanoSaude(id, novoStatus);
      setFaturamentos((prev) => prev.map((it) => (it.id === id ? atualizado : it)));
      setFeedback(`Status da NF/Guia ${atualizado.numeroNotaFiscal || id} atualizado para "${novoStatus}" e sincronizado para todos os usuários.`);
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
          const matchPlano = item.planoSaude.toLowerCase().includes(t);
          const matchNF = item.numeroNotaFiscal.toLowerCase().includes(t);
          const matchFonte = (item.fonteFinanceira || '').toLowerCase().includes(t);
          const matchForma = (item.formaPagamento || '').toLowerCase().includes(t);
          const matchUnidade = (item.unidadeNome || item.unidade || '').toLowerCase().includes(t);
          const matchDesc = (item.descricaoNota || '').toLowerCase().includes(t);
          if (!matchPlano && !matchNF && !matchFonte && !matchForma && !matchUnidade && !matchDesc) return false;
        }

        // Filtro Plano de Saúde
        if (filtroPlano !== 'todas' && item.planoSaude !== filtroPlano) {
          return false;
        }

        // Filtro Unidade
        if (filtroUnidade !== 'todas') {
          const uNome = item.unidadeNome || item.unidade || '';
          if (uNome !== filtroUnidade && item.unidadeId !== filtroUnidade) {
            return false;
          }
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
  }, [faturamentos, termoBusca, filtroPlano, filtroUnidade, filtroStatus, filtroAno, filtroMes, filtroFonte, ordenacao]);

  // Cálculos do Somatório Geral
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

  // Opções de unidades para vínculo (usa unidades da API ou fallback oficial)
  const opcoesUnidadesVinculo = useMemo(() => {
    const nomes = unidades.map((u) => u.nome).filter(Boolean);
    return nomes.length > 0 ? nomes : [...UNIDADES_OFICIAIS];
  }, [unidades]);

  // Abre modal para novo lançamento
  const handleNovoLancamento = () => {
    setItemEditando(null);
    const hojeStr = new Date().toISOString().split('T')[0];
    const planoInicial = planosList[0] || 'UNIMED';
    const unidadeVinculada = obterUnidadeVinculadaPlanoSaude(planoInicial, vinculosPlanos) || '';
    const unidadeMatch = unidades.find((u) => u.nome === unidadeVinculada);
    setFormItem({
      planoSaude: planoInicial,
      unidadeId: unidadeMatch?.id || '',
      unidadeNome: unidadeVinculada,
      periodoInicial: hojeStr,
      periodoFinal: hojeStr,
      numeroNotaFiscal: '',
      dataEmissao: hojeStr,
      dataEnvioLote: '',
      descricaoNota: '',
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
  const handleEditarLancamento = (item: FaturamentoPlanoSaudeItem) => {
    setItemEditando(item);
    setFormItem({
      planoSaude: item.planoSaude,
      unidadeId: item.unidadeId || '',
      unidadeNome: item.unidadeNome || item.unidade || '',
      periodoInicial: item.periodoInicial || '',
      periodoFinal: item.periodoFinal || '',
      numeroNotaFiscal: item.numeroNotaFiscal || '',
      dataEmissao: item.dataEmissao || '',
      dataEnvioLote: item.dataEnvioLote || '',
      descricaoNota: item.descricaoNota || '',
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
    if (!formItem.planoSaude.trim()) {
      setErro('Selecione ou informe o plano de saúde.');
      return;
    }

    const valFat = Number(formItem.valorFaturamento.replace(',', '.')) || 0;
    if (valFat <= 0) {
      setErro('Informe o valor do faturamento (maior que zero).');
      return;
    }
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
        await atualizarFaturamentoPlanoSaude(itemEditando.id, {
          planoSaude: formItem.planoSaude.trim(),
          unidadeId: formItem.unidadeId || undefined,
          unidadeNome: formItem.unidadeNome.trim() || undefined,
          unidade: formItem.unidadeNome.trim() || undefined,
          periodoInicial: formItem.periodoInicial,
          periodoFinal: formItem.periodoFinal,
          numeroNotaFiscal: formItem.numeroNotaFiscal.trim(),
          dataEmissao: formItem.dataEmissao,
          dataEnvioLote: formItem.dataEnvioLote ? formItem.dataEnvioLote.trim() : undefined,
          descricaoNota: formItem.descricaoNota.trim(),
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
        setFeedback('Faturamento do plano de saúde atualizado com sucesso.');
      } else {
        await criarFaturamentoPlanoSaude({
          planoSaude: formItem.planoSaude.trim(),
          unidadeId: formItem.unidadeId || undefined,
          unidadeNome: formItem.unidadeNome.trim() || undefined,
          unidade: formItem.unidadeNome.trim() || undefined,
          periodoInicial: formItem.periodoInicial,
          periodoFinal: formItem.periodoFinal,
          numeroNotaFiscal: formItem.numeroNotaFiscal.trim(),
          dataEmissao: formItem.dataEmissao,
          dataEnvioLote: formItem.dataEnvioLote ? formItem.dataEnvioLote.trim() : undefined,
          descricaoNota: formItem.descricaoNota.trim(),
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
        setFeedback('Novo faturamento de plano de saúde cadastrado com sucesso.');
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
      await excluirFaturamentoPlanoSaude(itemParaExcluir.id);
      setFeedback('Lançamento excluído com sucesso.');
      setItemParaExcluir(null);
      await carregarDados();
    } catch (err) {
      setErro(formatarErro(err));
    } finally {
      setSalvando(false);
    }
  };

  // Cadastrar novo plano de saúde
  const handleSalvarNovoPlano = (e: React.FormEvent) => {
    e.preventDefault();
    const nome = novoNomePlano.trim();
    if (!nome) return;
    const lista = obterPlanosSaudeCadastrados();
    if (lista.some((p) => p.toLowerCase() === nome.toLowerCase())) {
      setErroPlano(`Plano de saúde "${nome}" já está cadastrado.`);
      return;
    }
    const listaAtualizada = adicionarPlanoSaude(nome);
    if (novaPlanoUnidade) {
      const atualizados = vincularPlanoSaudeAUnidade(nome, novaPlanoUnidade);
      setVinculosPlanos(atualizados);
    }
    setPlanosList(listaAtualizada);
    setNovoNomePlano('');
    setNovaPlanoUnidade('');
    setErroPlano(null);
    setFeedback(
      novaPlanoUnidade
        ? `Plano de saúde "${nome}" cadastrado e vinculado à unidade "${novaPlanoUnidade}".`
        : `Plano de saúde "${nome}" adicionado com sucesso.`
    );
  };

  // Alterar vínculo de plano de saúde com unidade
  const handleAlterarVinculoPlano = (plano: string, unidade: string) => {
    const atualizados = vincularPlanoSaudeAUnidade(plano, unidade || null);
    setVinculosPlanos(atualizados);
    setFeedback(
      unidade
        ? `Plano "${plano}" vinculado à unidade "${unidade}".`
        : `Vínculo do plano "${plano}" removido.`
    );
  };

  // Iniciar edição de plano
  const handleIniciarEdicaoPlano = (nome: string) => {
    setPlanoEditando(nome);
    setPlanoEditandoNome(nome);
    setErroPlano(null);
  };

  // Salvar edição de plano
  const handleSalvarEdicaoPlano = async () => {
    if (!planoEditando) return;
    const nomeNovo = planoEditandoNome.trim();
    if (!nomeNovo) { setErroPlano('O nome não pode ser vazio.'); return; }
    setSalvandoPlano(true);
    setErroPlano(null);
    try {
      const listaAtualizada = await editarPlanoSaude(planoEditando, nomeNovo);
      setPlanosList(listaAtualizada);
      if (formItem.planoSaude === planoEditando) {
        setFormItem((prev) => ({ ...prev, planoSaude: nomeNovo }));
      }
      setPlanoEditando(null);
      setPlanoEditandoNome('');
      setFeedback(`Plano de saúde renomeado para "${nomeNovo}" com sucesso.`);
      await carregarDados(true);
    } catch (err) {
      setErroPlano(formatarErro(err));
    } finally {
      setSalvandoPlano(false);
    }
  };

  // Excluir plano
  const handleConfirmarExclusaoPlano = (nome: string) => {
    const listaAtualizada = excluirPlanoSaude(nome);
    setPlanosList(listaAtualizada);
    setPlanoParaExcluir(null);
    setFeedback(`Plano de saúde "${nome}" excluído da lista.`);
  };

  // Exportar para CSV
  const handleExportarCsv = () => {
    const headers = [
      'Plano de Saúde',
      'Unidade Vinculada',
      'Período Inicial',
      'Período Final',
      'Nº Nota Fiscal',
      'Data de Envio do Lote',
      'Descrição da Nota',
      'Data Emissão',
      'Valor Faturamento (R$)',
      'Acréscimos / Parcelas (R$)',
      'Valor Total (R$)',
      'Valores Pagos (R$)',
      'Pendentes (R$)',
      'Vencimento',
      'Data Pagamento',
      'Status da Meta',
      'Forma Pagamento',
      'Banco / Fonte Financeira',
    ];

    const rows = itensFiltrados.map((i) => [
      `"${i.planoSaude || ''}"`,
      `"${i.unidadeNome || i.unidade || 'Geral'}"`,
      i.periodoInicial || '',
      i.periodoFinal || '',
      `"${i.numeroNotaFiscal || ''}"`,
      i.dataEnvioLote || '',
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
    link.setAttribute('download', `faturamento_planos_saude_${new Date().toISOString().split('T')[0]}.csv`);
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
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2952F3] border border-blue-200 text-[11px] font-bold uppercase tracking-wider">
                Convênios & Operadoras
              </span>
              <span className="text-xs text-gray-400">•</span>
              <span className="text-xs font-semibold text-gray-500">
                Esquemática Oficial de Planos de Saúde
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-1 flex items-center gap-2.5">
              <CreditCard className="w-7 h-7 text-[#2952F3]" />
              Faturamento dos Planos de Saúde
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
            onClick={() => { setModalGerenciarPlanos(true); setErroPlano(null); setNovoNomePlano(''); setNovaPlanoUnidade(''); setPlanoEditando(null); setTermoBuscaPlano(''); }}
            className="px-3.5 py-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
          >
            <HeartPulse className="w-4 h-4 text-blue-600" />
            <span>Gerenciar Planos de Saúde</span>
            {planosList.length > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-extrabold">{planosList.length}</span>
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

      {/* SOMATÓRIO GERAL - CARDS ESQUEMÁTICOS DE INDICADORES */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Valores Pagos / Recebidos */}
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
              <span>{somatorioGeral.qtdPagas} lotes/notas pagas</span>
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

        {/* Card 4: Débitos / Glosas Vencidas */}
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
              <span>Atraso de operadora</span>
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
              placeholder="Buscar por plano de saúde, nº da nota fiscal/lote, banco ou forma de pagamento..."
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
            {/* Plano de Saúde */}
            <select
              value={filtroPlano}
              onChange={(e) => setFiltroPlano(e.target.value)}
              className="px-3 py-2 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
            >
              <option value="todas">Selecione dentre os Planos ({planosList.length})</option>
              {planosList.map((p) => (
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

            {/* Mês / Período */}
            <select
              aria-label="Filtrar por Mês"
              value={filtroMes}
              onChange={(e) => setFiltroMes(e.target.value)}
              className="px-3 py-2 rounded-2xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
            >
              <option value="todos">Todos os Meses</option>
              <option value="01">Janeiro</option>
              <option value="02">Fevereiro</option>
              <option value="03">Março</option>
              <option value="04">Abril</option>
              <option value="05">Maio</option>
              <option value="06">Junho</option>
              <option value="07">Julho</option>
              <option value="08">Agosto</option>
              <option value="09">Setembro</option>
              <option value="10">Outubro</option>
              <option value="11">Novembro</option>
              <option value="12">Dezembro</option>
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

            {(termoBusca || filtroPlano !== 'todas' || filtroStatus !== 'todos' || filtroAno !== 'todos' || filtroMes !== 'todos' || filtroFonte !== 'todas') && (
              <button
                type="button"
                onClick={() => {
                  setTermoBusca('');
                  setFiltroPlano('todas');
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

        {/* Resumo da Contagem Filtrada */}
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

      {/* TABELA ESQUEMÁTICA COMPLETA DE FATURAMENTO DOS PLANOS DE SAÚDE */}
      {!temFiltroAtivo ? (
        <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2952F3] mx-auto mb-3">
            <Filter className="w-7 h-7" />
          </div>
          <h3 className="text-base font-extrabold text-gray-900">
            Selecione um plano de saúde ou filtro para visualizar a listagem
          </h3>
          <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
            Escolha uma operadora, status, período ou digite uma busca nos filtros acima para carregar automaticamente a listagem detalhada.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl border border-[#E5E8F0] bg-white overflow-hidden shadow-sm">
          <div className="overflow-x-auto xl:overflow-x-visible">
            <table className="w-full text-left text-[11px] leading-tight">
            <thead className="bg-[#F8FAFC] text-gray-700 font-bold border-b border-[#E5E8F0] select-none text-[11px]">
              <tr>
                <th
                  onClick={() => alternarOrdenacao('planoSaude')}
                  className="py-3 px-3 cursor-pointer hover:bg-gray-100 transition min-w-[130px]"
                >
                  <div className="flex items-center gap-1">
                    <span>Plano de Saúde</span>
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
                    <span>Nº NF / Lote</span>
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
                <th className="py-3 px-2 text-center min-w-[95px]">Status da Meta</th>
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
                      <span>Carregando dados dos planos de saúde...</span>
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
                      {/* Plano de Saúde e Unidade Vinculada */}
                      <td className="py-2.5 px-3 font-bold text-gray-900 truncate max-w-[170px]" title={item.planoSaude}>
                        <div className="flex items-center gap-1.5 truncate">
                          <CreditCard className="w-3.5 h-3.5 text-[#2952F3] shrink-0" />
                          <span className="truncate">{item.planoSaude}</span>
                        </div>
                        {Boolean(item.unidadeNome || item.unidade) && (
                          <div
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50/90 border border-blue-200/60 px-1.5 py-0.5 rounded-md mt-1 max-w-full truncate"
                            title={`Unidade vinculada: ${item.unidadeNome || item.unidade}`}
                          >
                            <Building2 className="w-2.5 h-2.5 text-blue-600 shrink-0" />
                            <span className="truncate">{item.unidadeNome || item.unidade}</span>
                          </div>
                        )}
                      </td>

                      {/* Período Inicial / Período Final */}
                      <td className="py-2.5 px-2 text-gray-700 whitespace-nowrap">
                        <span>{formatDate(item.periodoInicial)}</span>
                        <span className="text-gray-300 mx-1 font-normal">|</span>
                        <span>{formatDate(item.periodoFinal)}</span>
                      </td>

                      {/* NF/Lote & Emissão */}
                      <td className="py-2.5 px-2 font-semibold text-gray-900 whitespace-nowrap">
                        <div>{item.numeroNotaFiscal || '-'}</div>
                        {item.dataEnvioLote && (
                          <div
                            className="inline-flex items-center gap-1 text-[10px] text-blue-700 font-medium bg-blue-50/80 border border-blue-200/60 px-1.5 py-0.5 rounded mt-0.5"
                            title={`Data de Envio do Lote: ${formatDate(item.dataEnvioLote)}`}
                          >
                            <Send className="w-2.5 h-2.5 text-blue-600 shrink-0" />
                            <span>Envio: {formatDate(item.dataEnvioLote)}</span>
                          </div>
                        )}
                        {item.descricaoNota && (
                          <div
                            className="text-[10px] text-gray-500 truncate max-w-[160px] font-normal mt-0.5"
                            title={item.descricaoNota}
                          >
                            {item.descricaoNota}
                          </div>
                        )}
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

                      {/* Status com Seletor Rápido Interativo */}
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
                  <td colSpan={6} className="py-3 px-2 text-right">
                    {filtroPlano !== 'todas' && somatorioGeral.totalPendente > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setValorPagamentoPeriodo(somatorioGeral.totalPendente.toFixed(2).replace('.', ','));
                          setModalPagamentoPeriodoAberto(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2952F3] text-white text-[11px] font-bold hover:bg-[#1e40d8] transition cursor-pointer shadow-xs"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Lançar pagamento por período
                      </button>
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      )}

      {/* MODAL DE CRIAÇÃO / EDIÇÃO DE FATURAMENTO */}
      <Dialog open={modalItemAberto} onOpenChange={setModalItemAberto}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <CreditCard className="w-5 h-5 text-[#2952F3]" />
              {itemEditando ? 'Editar Faturamento de Plano de Saúde' : 'Novo Faturamento de Plano de Saúde'}
            </DialogTitle>
            <DialogDescription>
              Preencha os dados do faturamento conforme a nota fiscal/lote TISS, valores e status de pagamento.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarItem} className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Plano de Saúde */}
              <div className="sm:col-span-2">
                <label htmlFor="form-item-plano" className="block text-xs font-bold text-gray-700 mb-1">Plano de Saúde / Convênio *</label>
                <div className="flex gap-2">
                  <select
                    id="form-item-plano"
                    value={formItem.planoSaude}
                    onChange={(e) => {
                      const novoPlano = e.target.value;
                      const unidadeVinculada = obterUnidadeVinculadaPlanoSaude(novoPlano, vinculosPlanos);
                      const unidadeMatch = unidadeVinculada ? unidades.find((u) => u.nome === unidadeVinculada) : undefined;
                      setFormItem((prev) => ({
                        ...prev,
                        planoSaude: novoPlano,
                        unidadeNome: unidadeVinculada || prev.unidadeNome,
                        unidadeId: unidadeVinculada ? (unidadeMatch?.id || '') : prev.unidadeId,
                      }));
                    }}
                    className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                    required
                  >
                    <option value="">Selecione o plano de saúde</option>
                    {planosList.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => { setModalGerenciarPlanos(true); setErroPlano(null); setNovoNomePlano(''); setNovaPlanoUnidade(''); setPlanoEditando(null); setTermoBuscaPlano(''); }}
                    className="px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-blue-600 transition"
                  >
                    + Novo
                  </button>
                </div>
              </div>

              {/* Unidade Vinculada */}
              <div className="sm:col-span-2">
                <label htmlFor="form-item-unidade" className="block text-xs font-bold text-gray-700 mb-1 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#2952F3]" />
                  <span>Unidade Vinculada</span>
                  <span className="text-gray-400 font-normal text-[11px]">(Matriz ou Filial)</span>
                </label>
                <select
                  id="form-item-unidade"
                  value={formItem.unidadeNome}
                  onChange={(e) => {
                    const selNome = e.target.value;
                    const u = unidades.find((x) => x.nome === selNome);
                    setFormItem((prev) => ({
                      ...prev,
                      unidadeNome: selNome,
                      unidadeId: u?.id || '',
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3]"
                >
                  <option value="">Selecione uma unidade ou deixe em branco (Geral / Matriz)</option>
                  {unidades.map((u) => (
                    <option key={u.id || u.nome} value={u.nome}>
                      {u.nome} {u.cidade ? `(${u.cidade}${u.estado ? ` - ${u.estado}` : ''})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Descrição da Nota e Observações Complementares / Anotações Internas juntos logo abaixo de Unidade Vinculada */}
              <div className="sm:col-span-2 space-y-3.5 p-3.5 rounded-2xl bg-gray-50/90 border border-gray-200/90 shadow-2xs">
                {/* Descrição da Nota */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="form-item-descricao-nota" className="block text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <AlignLeft className="w-3.5 h-3.5 text-[#2952F3]" />
                      <span>Descrição da Nota</span>
                    </label>
                    <span className="text-[10px] text-gray-400 font-medium">
                      {formItem.descricaoNota.length} caracteres
                    </span>
                  </div>
                  <textarea
                    id="form-item-descricao-nota"
                    rows={3}
                    value={formItem.descricaoNota}
                    onChange={(e) => setFormItem((prev) => ({ ...prev, descricaoNota: e.target.value }))}
                    placeholder="Descreva aqui os serviços laboratoriais cobertos, procedimentos diagnósticos, lote TISS, autorizações ou resumo dos atendimentos do convênio..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#2952F3] transition leading-relaxed shadow-2xs"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] font-bold text-gray-500">Modelos rápidos:</span>
                    {[
                      'Prestação de serviços de análises clínicas e exames laboratoriais ambulatoriais',
                      'Faturamento referente a lote de guias TISS ambulatoriais autorizadas',
                      'Exames laboratoriais e procedimentos diagnósticos da competência',
                      'Coparticipação e procedimentos laboratoriais especializados',
                    ].map((modelo) => (
                      <button
                        key={modelo}
                        type="button"
                        onClick={() => {
                          setFormItem((prev) => {
                            const comp = prev.periodoInicial ? ` ref. ${formatDate(prev.periodoInicial).substring(3)}` : '';
                            const nf = prev.numeroNotaFiscal ? ` - Lote/NF ${prev.numeroNotaFiscal}` : '';
                            const novoTexto = `${modelo}${comp}${nf}`;
                            return {
                              ...prev,
                              descricaoNota: prev.descricaoNota ? `${prev.descricaoNota}\n${novoTexto}` : novoTexto,
                            };
                          });
                        }}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-white hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 border border-gray-200 text-gray-600 transition cursor-pointer"
                      >
                        + {modelo.length > 35 ? `${modelo.substring(0, 32)}...` : modelo}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Divisória sutil */}
                <div className="border-t border-gray-200/80" />

                {/* Observações Complementares / Anotações Internas */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="form-item-observacoes" className="block text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#2952F3]" />
                      <span>Observações Complementares / Anotações Internas</span>
                    </label>
                    <span className="text-[10px] text-gray-400 font-medium">
                      {formItem.observacoes.length} caracteres
                    </span>
                  </div>
                  <textarea
                    id="form-item-observacoes"
                    rows={2}
                    value={formItem.observacoes}
                    onChange={(e) => setFormItem((prev) => ({ ...prev, observacoes: e.target.value }))}
                    placeholder="Anotações internas, glosas a auditar, protocolo de entrega física ou digital do faturamento..."
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-[#2952F3] transition leading-relaxed shadow-2xs"
                  />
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

              {/* Número NF / Lote */}
              <div>
                <label htmlFor="form-item-numero-nf" className="block text-xs font-bold text-gray-700 mb-1">Nº Nota Fiscal / Lote</label>
                <input
                  id="form-item-numero-nf"
                  type="text"
                  value={formItem.numeroNotaFiscal}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, numeroNotaFiscal: e.target.value }))}
                  placeholder="Ex.: Lote 2026-08 / NF 1045"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 focus:outline-none focus:border-[#2952F3]"
                />
              </div>

              {/* Data de Envio do Lote */}
              <div>
                <label htmlFor="form-item-data-envio-lote" className="block text-xs font-bold text-gray-700 mb-1 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-[#2952F3]" />
                  <span>Data de Envio do Lote</span>
                </label>
                <input
                  id="form-item-data-envio-lote"
                  type="date"
                  value={formItem.dataEnvioLote}
                  onChange={(e) => setFormItem((prev) => ({ ...prev, dataEnvioLote: e.target.value }))}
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

              {/* Acréscimos, Parcelas ou Glosas */}
              <div>
                <label htmlFor="form-item-acrescimos" className="block text-xs font-bold text-gray-700 mb-1">Acréscimos / Parcelas / Glosas (R$)</label>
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

              {/* Aviso em destaque quando status for PAGO */}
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

            <DialogFooter className="pt-4 border-t border-gray-100 shrink-0">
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

      {/* MODAL DE GERENCIAMENTO DE PLANOS DE SAÚDE */}
      <Dialog open={modalGerenciarPlanos} onOpenChange={(open) => { setModalGerenciarPlanos(open); if (!open) { setPlanoEditando(null); setPlanoParaExcluir(null); setErroPlano(null); } }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2.5 text-gray-900 font-bold">
              <span className="p-2 rounded-xl bg-blue-50 text-[#2952F3]">
                <HeartPulse className="w-5 h-5" />
              </span>
              Gerenciar Planos de Saúde
            </DialogTitle>
            <DialogDescription>
              Cadastre, edite ou exclua as operadoras e convênios atendidos pelo laboratório.
            </DialogDescription>
          </DialogHeader>

          {/* FORMULÁRIO DE ADIÇÃO */}
          <form onSubmit={handleSalvarNovoPlano} className="shrink-0 pt-2 space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={novoNomePlano}
                  onChange={(e) => { setNovoNomePlano(e.target.value); setErroPlano(null); }}
                  placeholder="Nome do novo plano (ex.: Bradesco Saúde, Amil, Unimed)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/10 transition"
                  maxLength={80}
                />
              </div>
              <button
                type="submit"
                disabled={!novoNomePlano.trim()}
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
                value={novaPlanoUnidade}
                onChange={(e) => setNovaPlanoUnidade(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-800 focus:outline-none focus:border-[#2952F3] cursor-pointer"
              >
                <option value="">Sem vínculo (Nenhuma unidade)</option>
                {opcoesUnidadesVinculo.map((unid) => (
                  <option key={unid} value={unid}>
                    {unid}
                  </option>
                ))}
              </select>
            </div>

            {erroPlano && (
              <p className="mt-1.5 text-[11px] text-red-600 font-semibold flex items-center gap-1">
                <AlertCircle className="w-3 h-3 shrink-0" /> {erroPlano}
              </p>
            )}
          </form>

          {/* BUSCA NA LISTA */}
          {planosList.length > 3 && (
            <div className="shrink-0 relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              <input
                type="text"
                value={termoBuscaPlano}
                onChange={(e) => setTermoBuscaPlano(e.target.value)}
                placeholder="Filtrar operadoras de saúde..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-700 focus:outline-none focus:border-[#2952F3] transition"
              />
            </div>
          )}

          {/* LISTA DE PLANOS */}
          <div className="flex-1 overflow-y-auto mt-2 -mx-1 px-1 space-y-1.5 min-h-0">
            {planosList.length === 0 ? (
              <div className="py-10 flex flex-col items-center gap-3 text-gray-400">
                <HeartPulse className="w-10 h-10 opacity-20" />
                <p className="text-xs font-semibold text-center">Nenhum plano cadastrado ainda.<br />Use o campo acima para adicionar o primeiro.</p>
              </div>
            ) : (
              (() => {
                const listaFiltrada = planosList.filter((p) =>
                  !termoBuscaPlano.trim() || p.toLowerCase().includes(termoBuscaPlano.toLowerCase())
                );
                if (listaFiltrada.length === 0) {
                  return (
                    <div className="py-8 text-center text-xs text-gray-400 font-semibold">
                      Nenhum plano corresponde à busca.
                    </div>
                  );
                }
                return listaFiltrada.map((plano) => (
                  <div
                    key={plano}
                    className={`group flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition ${
                      planoEditando === plano
                        ? 'border-[#2952F3] bg-blue-50/70 shadow-sm'
                        : planoParaExcluir === plano
                        ? 'border-rose-300 bg-rose-50/70'
                        : 'border-gray-100 bg-white hover:border-gray-200 hover:bg-gray-50/60'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#2952F3]/30 shrink-0 group-hover:bg-[#2952F3]/50 transition" />

                    {planoEditando === plano ? (
                      /* Modo edição inline */
                      <>
                        <input
                          type="text"
                          value={planoEditandoNome}
                          onChange={(e) => { setPlanoEditandoNome(e.target.value); setErroPlano(null); }}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSalvarEdicaoPlano(); } if (e.key === 'Escape') { setPlanoEditando(null); setErroPlano(null); } }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#2952F3] bg-white text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#2952F3]/20"
                          autoFocus
                          maxLength={80}
                        />
                        <button
                          type="button"
                          onClick={handleSalvarEdicaoPlano}
                          disabled={salvandoPlano || !planoEditandoNome.trim()}
                          className="p-1.5 rounded-lg bg-[#2952F3] text-white hover:bg-[#1E40AF] transition disabled:opacity-40 cursor-pointer shrink-0"
                          title="Salvar"
                        >
                          {salvandoPlano ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setPlanoEditando(null); setErroPlano(null); }}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 transition cursor-pointer shrink-0"
                          title="Cancelar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : planoParaExcluir === plano ? (
                      /* Modo confirmação de exclusão */
                      <>
                        <span className="flex-1 min-w-0 text-xs font-bold text-rose-700 truncate">{plano}</span>
                        <span className="text-[10px] text-rose-600 font-semibold shrink-0">Confirmar exclusão?</span>
                        <button
                          type="button"
                          onClick={() => handleConfirmarExclusaoPlano(plano)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold transition cursor-pointer shrink-0"
                        >
                          Excluir
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlanoParaExcluir(null)}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-100 transition cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      /* Modo visualização normal */
                      <>
                        <span className="flex-1 min-w-0 text-xs font-semibold text-gray-800 truncate">{plano}</span>
                        <select
                          aria-label={`Unidade vinculada a ${plano}`}
                          value={vinculosPlanos[plano] || ''}
                          onChange={(e) => handleAlterarVinculoPlano(plano, e.target.value)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer shrink-0 max-w-[175px] ${
                            vinculosPlanos[plano]
                              ? 'border-blue-200 bg-blue-50 text-blue-800'
                              : 'border-gray-200 bg-gray-50 text-gray-500'
                          }`}
                          title="Selecione a unidade vinculada a este plano de saúde"
                        >
                          <option value="">Sem vínculo</option>
                          {opcoesUnidadesVinculo.map((unid) => (
                            <option key={unid} value={unid}>
                              {unid}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => handleIniciarEdicaoPlano(plano)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-[#2952F3] hover:bg-blue-50 transition cursor-pointer"
                            title="Editar nome"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setPlanoParaExcluir(plano); setPlanoEditando(null); }}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            title="Excluir plano"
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
              {planosList.length} {planosList.length === 1 ? 'plano cadastrado' : 'planos cadastrados'}
            </span>
            <button
              type="button"
              onClick={() => setModalGerenciarPlanos(false)}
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
              Tem certeza que deseja excluir o faturamento do plano <span className="font-bold text-gray-900">{itemParaExcluir?.planoSaude}</span> (NF/Lote: {itemParaExcluir?.numeroNotaFiscal || 'S/N'}, Valor: {formatMoney(itemParaExcluir?.valorTotal)})? Esta ação não pode ser desfeita.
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

      {/* MODAL DE LANÇAMENTO DE PAGAMENTO PROPORCIONAL POR PERÍODO */}
      <Dialog open={modalPagamentoPeriodoAberto} onOpenChange={setModalPagamentoPeriodoAberto}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2 text-gray-900 font-bold">
              <CreditCard className="w-5 h-5 text-[#2952F3]" />
              Lançar Pagamento Proporcional por Período
            </DialogTitle>
          </DialogHeader>

          {(() => {
            const valorTotalNum = Number(valorPagamentoPeriodo.replace(/\./g, '').replace(',', '.')) || 0;
            const itensComSaldo = itensFiltrados.filter((it) => {
              const pend = it.valorPendente ?? Math.max(0, (it.valorFaturamento || 0) - (it.valorPago || 0));
              return (it.valorFaturamento || 0) > 0 && pend > 0;
            });
            const baseFaturamento = itensComSaldo.reduce((acc, it) => acc + (it.valorFaturamento || 0), 0);

            let acumulado = 0;
            const rateio = itensComSaldo.map((it, idx) => {
              let parcela = 0;
              if (valorTotalNum > 0 && baseFaturamento > 0) {
                if (idx < itensComSaldo.length - 1) {
                  parcela = Math.round((valorTotalNum * ((it.valorFaturamento || 0) / baseFaturamento)) * 100) / 100;
                  acumulado += parcela;
                } else {
                  parcela = Math.round((valorTotalNum - acumulado) * 100) / 100;
                }
              }
              return { item: it, parcela };
            });

            return (
              <>
                <div className="space-y-4 overflow-y-auto pr-1 text-xs">
                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-gray-500">Plano:</span>{' '}
                      <span className="font-bold text-gray-900">{filtroPlano}</span>
                      {filtroMes !== 'todos' && (
                        <span className="ml-2 text-gray-600">
                          • Mês: <strong>{filtroMes}</strong>
                          {filtroAno !== 'todos' ? `/${filtroAno}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="text-gray-700">
                      <strong>{itensComSaldo.length}</strong> unidade(s) com saldo em aberto
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-gray-700 block mb-1">
                        Valores Pagos (R$) <span className="text-rose-600">* (Obrigatório)</span>
                      </label>
                      <input
                        type="text"
                        value={valorPagamentoPeriodo}
                        onChange={(e) => setValorPagamentoPeriodo(e.target.value)}
                        placeholder="0,00"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white font-bold text-gray-900"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-gray-700 block mb-1">
                        Data de Pagamento <span className="text-rose-600">* (Obrigatório)</span>
                      </label>
                      <input
                        type="date"
                        value={dataPagamentoPeriodo}
                        onChange={(e) => setDataPagamentoPeriodo(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-gray-700 block mb-1">
                        Forma de Pagamento <span className="text-rose-600">* (Obrigatório)</span>
                      </label>
                      <select
                        value={formaPagamentoPeriodo}
                        onChange={(e) => setFormaPagamentoPeriodo(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white font-medium text-gray-800"
                      >
                        <option value="TRANSFERÊNCIA">TRANSFERÊNCIA</option>
                        <option value="PIX">PIX</option>
                        <option value="BOLETO">BOLETO</option>
                        <option value="DEPÓSITO">DEPÓSITO</option>
                        <option value="CARTÃO">CARTÃO</option>
                        <option value="DINHEIRO">DINHEIRO</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-gray-700 block mb-1">
                        Fonte Financeira (Banco) <span className="text-rose-600">* (Obrigatório)</span>
                      </label>
                      <select
                        value={fonteFinanceiraPeriodo}
                        onChange={(e) => setFonteFinanceiraPeriodo(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white font-medium text-gray-800"
                      >
                        {FONTES_FINANCEIRAS_PADRAO.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-gray-700 block mb-1">
                        Observações
                      </label>
                      <textarea
                        rows={2}
                        value={observacoesPeriodo}
                        onChange={(e) => setObservacoesPeriodo(e.target.value)}
                        placeholder="Observações sobre o pagamento do período..."
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                      />
                    </div>
                  </div>

                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200">
                        <tr>
                          <th className="py-2 px-3">Unidade</th>
                          <th className="py-2 px-3 text-right">Faturado</th>
                          <th className="py-2 px-3 text-right">Pago Atual</th>
                          <th className="py-2 px-3 text-right text-[#2952F3]">Rateio Proporcional</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {rateio.map(({ item, parcela }) => (
                          <tr key={item.id}>
                            <td className="py-2 px-3 font-medium text-gray-800">
                              {item.unidadeNome || item.unidade || 'Unidade'}
                            </td>
                            <td className="py-2 px-3 text-right">{formatMoney(item.valorFaturamento || 0)}</td>
                            <td className="py-2 px-3 text-right text-emerald-700">{formatMoney(item.valorPago || 0)}</td>
                            <td className="py-2 px-3 text-right font-bold text-[#2952F3]">
                              + {formatMoney(parcela)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <DialogFooter className="pt-3 border-t shrink-0">
                  <button
                    type="button"
                    disabled={salvandoPagamentoPeriodo}
                    onClick={() => setModalPagamentoPeriodoAberto(false)}
                    className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={
                      salvandoPagamentoPeriodo ||
                      valorTotalNum <= 0 ||
                      !dataPagamentoPeriodo ||
                      !formaPagamentoPeriodo ||
                      !fonteFinanceiraPeriodo ||
                      itensComSaldo.length === 0
                    }
                    onClick={async () => {
                      try {
                        setSalvandoPagamentoPeriodo(true);
                        for (const { item, parcela } of rateio) {
                          if (parcela <= 0) continue;
                          const novoPago = Math.round(((item.valorPago || 0) + parcela) * 100) / 100;
                          const novoPendente = Math.max(0, Math.round(((item.valorFaturamento || 0) - novoPago) * 100) / 100);
                          await atualizarFaturamentoPlanoSaude(item.id, {
                            valorPago: novoPago,
                            valorPendente: novoPendente,
                            status: novoPendente <= 0.009 ? 'PAGO' : 'PENDENTE',
                            dataPagamento: dataPagamentoPeriodo,
                            formaPagamento: formaPagamentoPeriodo,
                            fonteFinanceira: fonteFinanceiraPeriodo,
                            ...(observacoesPeriodo.trim() ? { observacoes: observacoesPeriodo.trim() } : {}),
                          });
                        }
                        setModalPagamentoPeriodoAberto(false);
                        toast.success(`Pagamento proporcional de ${formatMoney(valorTotalNum)} lançado em ${rateio.length} unidade(s).`);
                        void carregarDados(true);
                      } catch (err) {
                        toast.error('Erro ao lançar pagamento proporcional.');
                      } finally {
                        setSalvandoPagamentoPeriodo(false);
                      }
                    }}
                    className="px-5 py-2 rounded-xl bg-[#2952F3] hover:bg-[#1e40d8] text-white text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {salvandoPagamentoPeriodo ? 'Lançando...' : 'Confirmar Rateio'}
                  </button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
