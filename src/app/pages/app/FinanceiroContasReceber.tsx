import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  FileText,
  Filter,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useIsMobile } from '../../components/ui/use-mobile';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  ContaReceberItem,
  ContaReceberStatus,
  FiltrosSessionContasReceber,
  SESSION_KEY_FILTROS_CONTAS_RECEBER,
} from '../../types/contasReceber';
import {
  carregarContasReceber,
  salvarContaReceber,
  excluirContaReceber,
  calcularMetricasContasReceber,
  avaliarStatusContaReceber,
  calcularStatusPorDataEmissao,
  calcularMesAnoReferencia,
  obterCompetenciaReferencia,
  calcularDataMesSubsequente,
  ordenarContasReceber,
  MESES_NOMES,
} from '../../services/contasReceberService';
import { listarUnidades, UnidadeResumo } from '../../utils/unidadesApi';
import { UNIDADES_OFICIAIS, deduplicarUnidades } from '../../utils/unidadesOficiais';
import { getSession } from '../../utils/session';

// Helper para formatar data YYYY-MM-DD para DD/MM/AAAA
const formatarData = (dataStr?: string): string => {
  if (!dataStr) return '-';
  const partes = dataStr.slice(0, 10).split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  return dataStr;
};

// Helper para calcular status temporal a partir da data de emissão
const calcularDiasEmissao = (
  dataEmissao?: string
): { dias: number; texto: string; tipo: 'pendente' | 'atrasado' } => {
  if (!dataEmissao) return { dias: 0, texto: '-', tipo: 'pendente' };
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const [ano, mes, dia] = dataEmissao.slice(0, 10).split('-').map(Number);
  const dataEm = new Date(ano, (mes || 1) - 1, dia || 1);
  dataEm.setHours(0, 0, 0, 0);

  const diffTime = hoje.getTime() - dataEm.getTime();
  const diffDias = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  // Se a data de emissão ainda não passou (hoje ou futura): Pendente
  if (diffDias < 0) {
    const dFuturos = Math.abs(diffDias);
    return {
      dias: diffDias,
      texto: dFuturos === 1 ? 'Emissão amanhã (Pendente)' : `Emissão em ${dFuturos} dias (Pendente)`,
      tipo: 'pendente',
    };
  }
  if (diffDias === 0) {
    return { dias: 0, texto: 'Emitido hoje (Pendente)', tipo: 'pendente' };
  }

  // Se a data de emissão já passou (ontem ou anterior): Atrasada
  return {
    dias: diffDias,
    texto: diffDias === 1 ? 'Passou há 1 dia (Atrasada)' : `Passou há ${diffDias} dias (Atrasada)`,
    tipo: 'atrasado',
  };
};

export default function FinanceiroContasReceber() {
  const dataAtual = new Date();
  const dataHojeStr = dataAtual.toISOString().slice(0, 10);
  const mesAtualPadrao = String(dataAtual.getMonth() + 1).padStart(2, '0');
  const anoAtualPadrao = String(dataAtual.getFullYear());
  const isMobile = useIsMobile();
  const [filtrosAbertosMobile, setFiltrosAbertosMobile] = useState(false);

  // Filtros de busca (Tabela de conferência e acompanhamento)
  const [filtroUnidade, setFiltroUnidade] = useState<string>(() => {
    try {
      const s = sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_RECEBER);
      if (s) return JSON.parse(s).filtroUnidade || 'todas';
    } catch {}
    return 'todas';
  });

  const [filtroOrigem, setFiltroOrigem] = useState<string>(() => {
    try {
      const s = sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_RECEBER);
      if (s) return JSON.parse(s).filtroOrigem || 'todas';
    } catch {}
    return 'todas';
  });

  const [filtroStatus, setFiltroStatus] = useState<string>(() => {
    try {
      const s = sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_RECEBER);
      if (s) return JSON.parse(s).filtroStatus || 'todos';
    } catch {}
    return 'todos';
  });

  // Mês de filtragem padrão baseado no calendário atual (ex: 10 de 2026)
  const [filtroMes, setFiltroMes] = useState<string>(() => {
    try {
      const s = sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_RECEBER);
      if (s) {
        const parsed = JSON.parse(s);
        if (typeof parsed.filtroMes === 'string' && parsed.filtroMes) {
          return parsed.filtroMes;
        }
      }
    } catch {}
    return mesAtualPadrao;
  });

  // Ano de filtragem padrão baseado no calendário atual
  const [filtroAno, setFiltroAno] = useState<string>(() => {
    try {
      const s = sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_RECEBER);
      if (s) {
        const parsed = JSON.parse(s);
        if (typeof parsed.filtroAno === 'string' && parsed.filtroAno) {
          return parsed.filtroAno;
        }
      }
    } catch {}
    return anoAtualPadrao;
  });

  const [termoBusca, setTermoBusca] = useState<string>(() => {
    try {
      const s = sessionStorage.getItem(SESSION_KEY_FILTROS_CONTAS_RECEBER);
      if (s) return JSON.parse(s).termoBusca || '';
    } catch {}
    return '';
  });

  // Salvar filtros na sessão
  useEffect(() => {
    try {
      const filtros: FiltrosSessionContasReceber = {
        filtroUnidade,
        filtroOrigem,
        filtroStatus,
        filtroMes,
        filtroAno,
        termoBusca,
      };
      sessionStorage.setItem(SESSION_KEY_FILTROS_CONTAS_RECEBER, JSON.stringify(filtros));
    } catch {}
  }, [filtroUnidade, filtroOrigem, filtroStatus, filtroMes, filtroAno, termoBusca]);

  // Lista de contas e unidades
  const [contas, setContas] = useState<ContaReceberItem[]>([]);
  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);

  // Estados dos Modais
  const [modalCadastroAberto, setModalCadastroAberto] = useState(false);
  const [modalDetalhesAberto, setModalDetalhesAberto] = useState(false);
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false);

  const [contaSelecionada, setContaSelecionada] = useState<ContaReceberItem | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Formulário de Cadastro / Edição
  const [formId, setFormId] = useState<string>('');
  const [formSerieId, setFormSerieId] = useState<string>('');
  const [formUnidadeId, setFormUnidadeId] = useState<string>('');
  const [formUnidadeNome, setFormUnidadeNome] = useState<string>('');
  const [formDescricao, setFormDescricao] = useState<string>('');
  const [formOrigem, setFormOrigem] = useState<string>('');
  const [formDataEmissao, setFormDataEmissao] = useState<string>(dataHojeStr);
  const [formStatus, setFormStatus] = useState<ContaReceberStatus>('PENDENTE');
  const [formObservacoes, setFormObservacoes] = useState<string>('');

  // Ao alterar a Data de Emissão, atualiza o Status Inicial automaticamente
  const handleDataEmissaoChange = (novaData: string) => {
    setFormDataEmissao(novaData);
    if (formStatus !== 'CADASTRADO') {
      const statusCalculado = calcularStatusPorDataEmissao(novaData);
      setFormStatus(statusCalculado);
    }
  };

  // Carregar dados garantindo todas as unidades cadastradas em /app/configuracoes/unidades e a Matriz
  const carregarDados = useCallback(async () => {
    setCarregando(true);
    try {
      const pUnidades =
        typeof listarUnidades === 'function'
          ? Promise.resolve(listarUnidades()).catch(() => [])
          : Promise.resolve([]);

      const [listaContasBrutas, listaUnidadesBrutas] = await Promise.all([
        carregarContasReceber(),
        pUnidades,
      ]);

      const listaContas = Array.isArray(listaContasBrutas) ? listaContasBrutas : [];

      const session = getSession();
      const nomeMatrizSessao = session?.matrizNome?.trim() || 'Matriz Central';
      const idMatriz = session?.matrizId || 'uni-matriz';
      const slugMatriz = session?.matrizSlug || 'matriz';
      const nomeMatrizFormatado = nomeMatrizSessao.toLowerCase().includes('matriz')
        ? nomeMatrizSessao
        : `Matriz (${nomeMatrizSessao})`;

      const mapUnidades = new Map<string, UnidadeResumo>();

      // 1. Sempre registra a Matriz como prioritária
      mapUnidades.set(idMatriz, {
        id: idMatriz,
        slug: slugMatriz,
        nome: nomeMatrizFormatado,
        cidade: '',
        ativo: true,
      });

      // 2. Registra todas as unidades vindas de /app/configuracoes/unidades (listarUnidades)
      if (Array.isArray(listaUnidadesBrutas)) {
        for (const item of listaUnidadesBrutas) {
          if (!item) continue;
          const uId = String(item.id || item.slug || item.nome || '').trim();
          const uNome = String(item.nome || item.slug || '').trim();
          if (!uId || !uNome) continue;

          // Se for a própria matriz com outro nome/slug, mescla com os dados da matriz
          if (
            uNome.toLowerCase().includes('matriz') ||
            item.slug === 'matriz' ||
            uId === idMatriz
          ) {
            mapUnidades.set(idMatriz, {
              id: idMatriz,
              slug: slugMatriz,
              nome: uNome || nomeMatrizFormatado,
              cidade: item.cidade || '',
              ativo: true,
            });
          } else {
            mapUnidades.set(uId, {
              id: uId,
              slug: item.slug || uId,
              nome: uNome,
              cidade: item.cidade || '',
              ativo: item.ativo !== undefined ? item.ativo : true,
            });
          }
        }
      }

      // 3. Complementa com as 20 unidades oficiais caso não tenham vindo na API
      for (const nomeOficial of UNIDADES_OFICIAIS) {
        const jaExiste = Array.from(mapUnidades.values()).some(
          (u) => u.nome.trim().toLowerCase() === nomeOficial.toLowerCase()
        );
        if (!jaExiste) {
          const slugOficial = nomeOficial
            .toLowerCase()
            .replace(/\s+/g, '-')
            .replace(/[^a-z0-9-]/g, '');
          mapUnidades.set(`uni-oficial-${slugOficial}`, {
            id: `uni-oficial-${slugOficial}`,
            slug: slugOficial,
            nome: nomeOficial,
            cidade: '',
            ativo: true,
          });
        }
      }

      // 4. Ordena colocando Matriz em primeiro e demais em ordem alfabética
      const listaComMatriz: UnidadeResumo[] = Array.from(mapUnidades.values()).sort((a, b) => {
        const aIsMatriz = a.id === idMatriz || a.nome.toLowerCase().includes('matriz');
        const bIsMatriz = b.id === idMatriz || b.nome.toLowerCase().includes('matriz');
        if (aIsMatriz && !bIsMatriz) return -1;
        if (!aIsMatriz && bIsMatriz) return 1;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });

      setContas(Array.isArray(listaContas) ? listaContas : []);
      setUnidades(listaComMatriz);
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  // Lista de meses oficiais para o filtro
  const listaMeses = [
    { valor: '01', nome: MESES_NOMES['01'] },
    { valor: '02', nome: MESES_NOMES['02'] },
    { valor: '03', nome: MESES_NOMES['03'] },
    { valor: '04', nome: MESES_NOMES['04'] },
    { valor: '05', nome: MESES_NOMES['05'] },
    { valor: '06', nome: MESES_NOMES['06'] },
    { valor: '07', nome: MESES_NOMES['07'] },
    { valor: '08', nome: MESES_NOMES['08'] },
    { valor: '09', nome: MESES_NOMES['09'] },
    { valor: '10', nome: MESES_NOMES['10'] },
    { valor: '11', nome: MESES_NOMES['11'] },
    { valor: '12', nome: MESES_NOMES['12'] },
  ];

  // Lista dinâmica de anos baseada nas contas e no ano corrente
  const anosDisponiveis = useMemo(() => {
    const setAnos = new Set<string>();
    const anoAtual = new Date().getFullYear();
    setAnos.add(String(anoAtual));
    setAnos.add(String(anoAtual + 1));
    contas.forEach((c) => {
      const comp = obterCompetenciaReferencia(c);
      if (comp.ano) setAnos.add(comp.ano);
    });
    return Array.from(setAnos).sort((a, b) => b.localeCompare(a));
  }, [contas]);

  // Lista dinâmica de origens existentes para o filtro
  const origensDisponiveis = useMemo(() => {
    const setOrigens = new Set<string>();
    contas.forEach((c) => {
      if (c.origem && c.origem.trim()) {
        setOrigens.add(c.origem.trim());
      }
    });
    return Array.from(setOrigens).sort();
  }, [contas]);

  // Lista filtrada e ordenada para conferência e acompanhamento
  // Aplica a regra de negócio da tabela:
  // - Atrasados para cima (1º)
  // - Seguidos pelos pendentes (2º em ordem de data)
  // - Registrados / Cadastrados para o final da tabela (3º)
  const contasFiltradas = useMemo(() => {
    const filtradas = contas.filter((item) => {
      // Competência calculada automaticamente (Mês N -> Mês N + 1)
      const comp = obterCompetenciaReferencia(item);

      // Filtro Mês de Referência / Competência
      if (filtroMes !== 'todos' && comp.mes !== filtroMes) return false;

      // Filtro Ano de Referência / Competência
      if (filtroAno !== 'todos' && comp.ano !== filtroAno) return false;

      // Filtro Unidade (inclui Matriz e filiais)
      if (filtroUnidade !== 'todas' && item.unidadeId !== filtroUnidade) return false;

      // Filtro Origem
      if (filtroOrigem !== 'todas' && item.origem?.trim() !== filtroOrigem) return false;

      // Filtro Status (Avaliado dinamicamente)
      const statusAtual = avaliarStatusContaReceber(item);
      if (filtroStatus !== 'todos' && statusAtual !== filtroStatus) return false;

      // Termo Busca
      if (termoBusca.trim()) {
        const termo = termoBusca.toLowerCase();
        const desc = (item.descricao || item.clienteDevedor || '').toLowerCase();
        const orig = (item.origem || '').toLowerCase();
        const unid = (item.unidadeNome || '').toLowerCase();
        const obs = (item.observacoes || '').toLowerCase();
        const rotuloComp = (comp.rotulo || '').toLowerCase();
        const mesComp = (comp.nomeMes || '').toLowerCase();
        const textoCompleto = `${desc} ${orig} ${unid} ${obs} ${rotuloComp} ${mesComp}`;
        if (!textoCompleto.includes(termo)) return false;
      }
      return true;
    });

    return ordenarContasReceber(filtradas);
  }, [contas, filtroMes, filtroAno, filtroUnidade, filtroOrigem, filtroStatus, termoBusca]);

  // Métricas do painel para acompanhamento
  const metricas = useMemo(() => {
    return calcularMetricasContasReceber(contasFiltradas);
  }, [contasFiltradas]);

  // Abrir Modal de Cadastro para Novo Item
  const handleNovoCadastro = () => {
    setFormId('');
    setFormSerieId('');
    const primeiraUnidade = unidades[0] || { id: 'uni-matriz', nome: 'Matriz Central Lab' };
    setFormUnidadeId(primeiraUnidade.id);
    setFormUnidadeNome(primeiraUnidade.nome);
    setFormDescricao('');
    setFormOrigem('');
    const dataInicial = new Date().toISOString().slice(0, 10);
    setFormDataEmissao(dataInicial);
    setFormStatus(calcularStatusPorDataEmissao(dataInicial));
    setFormObservacoes('');
    setModalCadastroAberto(true);
  };

  // Abrir Modal de Edição
  const handleEditar = (item: ContaReceberItem) => {
    setFormId(item.id);
    setFormSerieId(item.serieId || '');
    setFormUnidadeId(item.unidadeId);
    setFormUnidadeNome(item.unidadeNome);
    setFormDescricao(item.descricao || item.clienteDevedor || '');
    setFormOrigem(item.origem || '');
    const dataEm = item.dataEmissao || new Date().toISOString().slice(0, 10);
    setFormDataEmissao(dataEm);
    setFormStatus(avaliarStatusContaReceber(item));
    setFormObservacoes(item.observacoes || '');
    setModalCadastroAberto(true);
  };

  // Modificação de Status: Alterna se a conta está cadastrada em Contas a Pagar via quadrado de seleção
  const handleToggleCadastrado = async (item: ContaReceberItem) => {
    try {
      const estaCadastrado = avaliarStatusContaReceber(item) === 'CADASTRADO';
      // Se já estava cadastrado, ao desmarcar o status passa a ser avaliado pela data de emissão
      const novoStatus: ContaReceberStatus = estaCadastrado
        ? calcularStatusPorDataEmissao(item.dataEmissao)
        : 'CADASTRADO';

      const atualizado: ContaReceberItem = {
        ...item,
        status: novoStatus,
        updatedAt: new Date().toISOString(),
      };

      // Atualização otimista instantânea na tabela
      setContas((prev) => prev.map((c) => (c.id === item.id ? atualizado : c)));

      await salvarContaReceber(atualizado);
      if (contaSelecionada && contaSelecionada.id === item.id) {
        setContaSelecionada(atualizado);
      }
    } catch (err) {
      console.error('Erro ao alternar status de cadastrado:', err);
    }
  };

  // Salvar Cadastro / Edição
  const handleSalvarConta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDescricao.trim()) {
      alert('Informe a descrição da despesa prevista.');
      return;
    }

    const unidadeNomeLimpo = formUnidadeNome.trim() || 'Matriz';
    const unidadeEncontrada = unidades.find(
      (u) =>
        u.nome.toLowerCase() === unidadeNomeLimpo.toLowerCase() ||
        u.id === formUnidadeId
    );
    const finalUnidadeId = unidadeEncontrada ? unidadeEncontrada.id : formUnidadeId || `uni-${Date.now()}`;
    const finalUnidadeNome = unidadeEncontrada ? unidadeEncontrada.nome : unidadeNomeLimpo;

    const statusFinal: ContaReceberStatus =
      formStatus === 'CADASTRADO'
        ? 'CADASTRADO'
        : calcularStatusPorDataEmissao(formDataEmissao);

    const itemSalvar: ContaReceberItem = {
      id: formId || '',
      serieId: formSerieId || undefined,
      matrizId: 'matriz-padrao',
      unidadeId: finalUnidadeId,
      unidadeNome: finalUnidadeNome,
      descricao: formDescricao.trim(),
      clienteDevedor: formDescricao.trim(),
      origem: formOrigem.trim() || 'Geral',
      dataEmissao: formDataEmissao,
      dataEmissaoOriginal: formDataEmissao,
      status: statusFinal,
      contaPagarVinculadaId: undefined,
      observacoes: formObservacoes.trim() || undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setSalvando(true);
    try {
      await salvarContaReceber(itemSalvar);
      await carregarDados();
      setModalCadastroAberto(false);
    } catch (err) {
      console.error('Erro ao salvar despesa prevista:', err);
      alert('Ocorreu um erro ao salvar o registro.');
    } finally {
      setSalvando(false);
    }
  };

  // Excluir Conta
  const handleConfirmarExclusao = async () => {
    if (!contaSelecionada) return;
    setSalvando(true);
    try {
      await excluirContaReceber(contaSelecionada.id);
      await carregarDados();
      setModalExcluirAberto(false);
      setContaSelecionada(null);
    } catch (err) {
      console.error('Erro ao excluir:', err);
    } finally {
      setSalvando(false);
    }
  };

  // Limpar Filtros (Restaura o mês e ano do calendário atual como padrão)
  const handleLimparFiltros = () => {
    setFiltroUnidade('todas');
    setFiltroOrigem('todas');
    setFiltroStatus('todos');
    setFiltroMes(mesAtualPadrao);
    setFiltroAno(anoAtualPadrao);
    setTermoBusca('');
  };

  // Render do Status com Quadrado de Seleção para marcar se está cadastrado
  const renderBadgeStatus = (item: ContaReceberItem) => {
    const status = avaliarStatusContaReceber(item);
    const estaCadastrado = status === 'CADASTRADO';

    return (
      <div className="flex items-center gap-2.5">
        {/* Quadrado de Seleção para Marcar se está Cadastrado */}
        <label
          className="inline-flex items-center gap-1.5 cursor-pointer select-none"
          title={
            estaCadastrado
              ? 'Conta cadastrada (clique para desmarcar)'
              : 'Marcar como cadastrada'
          }
        >
          <input
            type="checkbox"
            data-testid={`checkbox-status-${item.id}`}
            aria-label={`Marcar se ${item.descricao || 'conta'} está cadastrada`}
            checked={estaCadastrado}
            onChange={() => handleToggleCadastrado(item)}
            className="w-4 h-4 rounded-md border-gray-300 text-emerald-600 focus:ring-2 focus:ring-emerald-500 cursor-pointer accent-emerald-600 transition"
          />
        </label>

        {/* Badge visual das 3 Dependências */}
        {status === 'CADASTRADO' && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Cadastrado
          </span>
        )}

        {status === 'PENDENTE' && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Pendente
          </span>
        )}

        {status === 'ATRASADO' && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
            Atrasada
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {/* 1. CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-3">
          <Link
            to="/app/financeiro?visao=contas"
            className="p-2.5 rounded-2xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 transition cursor-pointer shadow-2xs"
            title="Voltar ao Hub de Arquivos Digitais"
          >
            <ArrowLeft className="w-5 h-5 text-gray-700" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
              Despesas Previstas
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Tabela de acompanhamento de despesas previstas de todas as unidades e matriz.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleNovoCadastro}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2952F3] hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Despesa Prevista</span>
          </button>
        </div>
      </div>

      {/* 2. CARDS DE KPIS / ACOMPANHAMENTO DAS 3 DEPENDÊNCIAS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total de Despesas Previstas em Acompanhamento */}
        <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50/60 to-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-blue-900/70 uppercase tracking-wider">
              Total Previsto
            </span>
            <div className="p-2 rounded-xl bg-blue-100/80 text-blue-700">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-black text-gray-900 tracking-tight block">
              {metricas.totalQtd}
            </span>
            <span className="text-xs text-gray-500 font-medium mt-1 block">
              {metricas.totalQtd === 1 ? 'despesa em acompanhamento' : 'despesas em acompanhamento'}
            </span>
          </div>
        </div>

        {/* 🟢 Cadastrado (Verde) */}
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/50 to-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Cadastrado
            </span>
            <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-black text-emerald-800 tracking-tight block">
              {metricas.qtdCadastrado}
            </span>
            <span className="text-xs text-emerald-700 font-medium mt-1 block">
              {metricas.qtdCadastrado === 1 ? 'despesa cadastrada' : 'despesas cadastradas'}
            </span>
          </div>
        </div>

        {/* 🟡 Pendente (Amarelo) */}
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/50 to-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Pendente (Data Não Passou)
            </span>
            <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-black text-amber-800 tracking-tight block">
              {metricas.qtdPendente}
            </span>
            <span className="text-xs text-amber-700 font-medium mt-1 block">
              {metricas.qtdPendente === 1 ? 'despesa pendente (no prazo)' : 'despesas pendentes (no prazo)'}
            </span>
          </div>
        </div>

        {/* 🔴 Atrasada (Vermelho) */}
        <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50/50 to-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-800 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              Atrasada (Data Já Passou)
            </span>
            <div className="p-2 rounded-xl bg-rose-100 text-rose-700">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-black text-rose-800 tracking-tight block">
              {metricas.qtdAtrasado}
            </span>
            <span className="text-xs text-rose-700 font-medium mt-1 block">
              {metricas.qtdAtrasado === 1 ? 'despesa com data passada' : 'despesas com data passada'}
            </span>
          </div>
        </div>
      </div>

      {/* 3. BARRA DE FILTROS */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-2xs space-y-3">
        {/* Toggle para mobile */}
        <div className="flex sm:hidden items-center justify-between">
          <button
            type="button"
            onClick={() => setFiltrosAbertosMobile((prev) => !prev)}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 font-semibold text-xs flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-blue-600" />
              <span>Filtros ({filtroStatus !== 'todos' || filtroUnidade !== 'todas' || filtroMes !== mesAtualPadrao ? 'Ativos' : 'Padrão'})</span>
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${filtrosAbertosMobile ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <div className={`space-y-3 ${filtrosAbertosMobile ? 'block' : 'hidden sm:block'}`}>
          <div className="flex flex-wrap items-center gap-3">
          {/* Unidade (Todas as unidades vinculadas, incluindo a matriz) */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-gray-500">Unidade:</label>
            <select
              value={filtroUnidade}
              onChange={(e) => setFiltroUnidade(e.target.value)}
              className="text-xs font-semibold bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500 cursor-pointer max-w-[240px] sm:max-w-[280px] truncate"
            >
              <option value="todas">Todas as Unidades</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </select>
          </div>


          {/* Mês de Referência / Competência (com a regra mês N -> mês N+1) */}
          <div className="flex items-center gap-2">
            <label htmlFor="filtro-mes" className="text-xs font-bold text-gray-500 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              Mês:
            </label>
            <select
              id="filtro-mes"
              data-testid="filtro-mes"
              value={filtroMes}
              onChange={(e) => setFiltroMes(e.target.value)}
              className="text-xs font-semibold bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500 cursor-pointer min-w-[165px]"
            >
              <option value="todos">Todos os Meses</option>
              {listaMeses.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.valor} - {m.nome}
                </option>
              ))}
            </select>
          </div>

          {/* Ano de Referência / Competência */}
          <div className="flex items-center gap-2">
            <label htmlFor="filtro-ano" className="text-xs font-bold text-gray-500">
              Ano:
            </label>
            <select
              id="filtro-ano"
              data-testid="filtro-ano"
              value={filtroAno}
              onChange={(e) => setFiltroAno(e.target.value)}
              className="text-xs font-semibold bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500 cursor-pointer min-w-[145px]"
            >
              <option value="todos">Todos os Anos</option>
              {anosDisponiveis.map((ano) => (
                <option key={ano} value={ano}>
                  {ano}
                </option>
              ))}
            </select>
          </div>

          {/* Status Pills */}
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={() => setFiltroStatus('todos')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                filtroStatus === 'todos'
                  ? 'bg-gray-900 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              data-testid="filtro-status-cadastrado"
              aria-label="Filtrar por Cadastrado"
              onClick={() => setFiltroStatus('CADASTRADO')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                filtroStatus === 'CADASTRADO'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Cadastrado
            </button>
            <button
              type="button"
              data-testid="filtro-status-pendente"
              aria-label="Filtrar por Pendente"
              onClick={() => setFiltroStatus('PENDENTE')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                filtroStatus === 'PENDENTE'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Pendente
            </button>
            <button
              type="button"
              data-testid="filtro-status-atrasado"
              aria-label="Filtrar por Atrasada"
              onClick={() => setFiltroStatus('ATRASADO')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                filtroStatus === 'ATRASADO'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              Atrasada
            </button>
          </div>
        </div>

        {/* Linha de Busca e Reset */}
        <div className="flex flex-col sm:flex-row items-center gap-3 pt-2 border-t border-gray-100">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              placeholder="Buscar por descrição, unidade ou observações..."
              className="w-full pl-10 pr-4 py-2 rounded-xl text-xs bg-gray-50 border border-gray-200 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition text-gray-900"
            />
            {termoBusca && (
              <button
                type="button"
                onClick={() => setTermoBusca('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {(filtroMes !== mesAtualPadrao || filtroAno !== anoAtualPadrao) && (
              <button
                type="button"
                onClick={() => {
                  setFiltroMes(mesAtualPadrao);
                  setFiltroAno(anoAtualPadrao);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold transition cursor-pointer border border-blue-200"
                title="Voltar para o mês corrente do calendário"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Mês Atual ({mesAtualPadrao}/{anoAtualPadrao})
              </button>
            )}
            <button
              type="button"
              onClick={handleLimparFiltros}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-semibold transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Limpar Filtros
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* 4. TABELA DE CONFERÊNCIA E ACOMPANHAMENTO */}
      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-2xs">
        {carregando ? (
          <div className="p-12 text-center text-gray-500 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600" />
            <p className="text-sm font-semibold">Carregando despesas previstas...</p>
          </div>
        ) : contasFiltradas.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-center mx-auto text-gray-400">
              <Wallet className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-800">Nenhuma despesa prevista encontrada</h3>
              <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                Não há despesas cadastradas com os filtros atuais ou ainda não foram adicionadas despesas previstas.
              </p>
            </div>
            <button
              type="button"
              onClick={handleNovoCadastro}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2952F3] text-white text-xs font-semibold hover:bg-blue-700 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Cadastrar Primeira Despesa Prevista
            </button>
          </div>
        ) : isMobile ? (
          /* Modo Mobile: Cards Estruturados Touch-Friendly */
          <div className="divide-y divide-gray-100 p-3 space-y-2">
            {contasFiltradas.map((item) => {
              const infoEmissao = calcularDiasEmissao(item.dataEmissao);
              const textoDescricao = item.descricao || item.clienteDevedor || 'Sem descrição';
              return (
                <div key={item.id} className="bg-white border border-gray-100 rounded-xl p-3.5 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    {renderBadgeStatus(item)}
                    <span className="text-[10px] text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200">
                      Ref: {obterCompetenciaReferencia(item).rotulo}
                    </span>
                  </div>

                  <div>
                    <div className="font-bold text-gray-900 text-sm leading-snug line-clamp-1">{textoDescricao}</div>
                    <div className="text-xs text-gray-500 flex items-center gap-2 mt-0.5">
                      <span>{item.unidadeNome}</span>
                      {item.origem && <span className="bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded text-[10px]">{item.origem}</span>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-gray-600 bg-slate-50/70 p-2 rounded-lg border border-gray-100">
                    <span>Emissão: <strong>{formatarData(item.dataEmissao)}</strong></span>
                    {item.arquivoFatura?.url && item.arquivoFatura.url !== '#' ? (
                      <a href={item.arquivoFatura.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 font-semibold inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" /> Anexo
                      </a>
                    ) : (
                      <span className="text-gray-400 text-[11px]">Sem anexo</span>
                    )}
                  </div>

                  {/* Ações Mobile touch-friendly (>= 44px) */}
                  <div className="pt-1 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => { setContaSelecionada(item); setModalDetalhesAberto(true); }}
                      className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center gap-1 text-xs font-semibold transition cursor-pointer"
                      title="Ver Detalhes"
                    >
                      <Eye className="w-4 h-4" /> Detalhes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditar(item)}
                      className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center justify-center gap-1 text-xs font-semibold transition cursor-pointer"
                      title="Editar"
                    >
                      <Pencil className="w-4 h-4" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => { setContaSelecionada(item); setModalExcluirAberto(true); }}
                      className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-100 flex items-center justify-center text-xs font-semibold transition cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50/75 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-bold">
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Data da Emissão</th>
                  <th className="py-3.5 px-4">Descrição</th>
                  <th className="py-3.5 px-4">Unidade</th>
                  <th className="py-3.5 px-4 text-center">Anexo</th>
                  <th className="py-3.5 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium text-gray-700">
                {contasFiltradas.map((item) => {
                  const infoEmissao = calcularDiasEmissao(item.dataEmissao);
                  const textoDescricao = item.descricao || item.clienteDevedor || 'Sem descrição';

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-blue-50/30 transition-colors duration-150"
                    >
                      {/* Status */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {renderBadgeStatus(item)}
                      </td>

                      {/* Data da Emissão & Mês de Referência */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-gray-900">
                          {formatarData(item.dataEmissao)}
                        </div>
                        <div
                          className="text-[10px] text-blue-700 font-bold flex items-center gap-1 mt-0.5"
                          title="Conta alocada automaticamente para o mês seguinte (Mês N -> Mês N+1)"
                        >
                          <Calendar className="w-3 h-3 text-blue-500 shrink-0" />
                          <span>Ref: {obterCompetenciaReferencia(item).rotulo} ({obterCompetenciaReferencia(item).nomeMes})</span>
                        </div>
                        {avaliarStatusContaReceber(item) === 'CADASTRADO' ? (
                          <span
                            className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1 mt-0.5"
                          >
                            <Check className="w-3 h-3 text-emerald-600" />
                            Cadastrado
                          </span>
                        ) : (
                          <span
                            className={`text-[10px] font-semibold block mt-0.5 ${
                              infoEmissao.tipo === 'atrasado'
                                ? 'text-rose-600 font-bold'
                                : 'text-amber-600 font-bold'
                            }`}
                          >
                            {infoEmissao.texto}
                          </span>
                        )}
                      </td>

                      {/* Descrição & Origem */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-gray-900 line-clamp-1">
                          {textoDescricao}
                        </div>
                        {item.origem && (
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-gray-100 text-gray-600">
                            {item.origem}
                          </span>
                        )}
                      </td>

                      {/* Unidade */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-gray-600">
                        {item.unidadeNome}
                      </td>

                      {/* Arquivo / Anexo */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-center">
                        {item.arquivoFatura?.url && item.arquivoFatura.url !== '#' ? (
                          <a
                            href={item.arquivoFatura.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 inline-flex items-center transition"
                            title="Ver Anexo"
                          >
                            <FileText className="w-4 h-4" />
                          </a>
                        ) : (
                          <span className="text-gray-300">-</span>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-center">
                        <div className="inline-flex items-center gap-1">
                          {/* Botão Ver Detalhes */}
                          <button
                            type="button"
                            onClick={() => {
                              setContaSelecionada(item);
                              setModalDetalhesAberto(true);
                            }}
                            title="Ver Detalhes"
                            className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Botão Editar */}
                          <button
                            type="button"
                            onClick={() => handleEditar(item)}
                            title="Editar Conta"
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          {/* Botão Excluir */}
                          <button
                            type="button"
                            onClick={() => {
                              setContaSelecionada(item);
                              setModalExcluirAberto(true);
                            }}
                            title="Excluir Conta"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. MODAL DE CADASTRO / EDIÇÃO */}
      <Dialog open={modalCadastroAberto} onOpenChange={setModalCadastroAberto}>
        <DialogContent className="max-w-lg p-5 sm:p-6 bg-white rounded-t-3xl sm:rounded-3xl max-h-[92dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-gray-900">
              {formId ? 'Editar Despesa Prevista' : 'Nova Despesa Prevista'}
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-500">
              Preencha os dados da despesa prevista para conferência e acompanhamento.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarConta} className="space-y-4 pt-2">
            {/* 1. Unidade */}
            <div>
              <label htmlFor="form-unidade-input" className="text-xs font-bold text-gray-700 block mb-1">
                Unidade *
              </label>
              <div className="relative">
                <input
                  id="form-unidade-input"
                  type="text"
                  list="lista-unidades-cadastradas"
                  value={formUnidadeNome}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormUnidadeNome(val);
                    const match = unidades.find(
                      (u) =>
                        u.nome.toLowerCase() === val.trim().toLowerCase() ||
                        u.id === val.trim()
                    );
                    if (match) {
                      setFormUnidadeId(match.id);
                    } else {
                      setFormUnidadeId(val);
                    }
                  }}
                  placeholder="Digite ou selecione a unidade cadastrada..."
                  required
                  className="w-full text-xs bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
                <datalist id="lista-unidades-cadastradas">
                  {unidades.map((u) => (
                    <option key={u.id} value={u.nome}>
                      {u.cidade ? `${u.nome} (${u.cidade})` : u.nome}
                    </option>
                  ))}
                </datalist>
              </div>
            </div>

            {/* 2. Descrição */}
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                Descrição *
              </label>
              <input
                type="text"
                value={formDescricao}
                onChange={(e) => setFormDescricao(e.target.value)}
                placeholder="Ex: Fatura Unimed, Repasse SUS, Exames Particulares, etc."
                required
                className="w-full text-xs bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* 3. Origem do Recebível (Campo Digitável) */}
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                Origem do Recebível
              </label>
              <input
                type="text"
                value={formOrigem}
                onChange={(e) => setFormOrigem(e.target.value)}
                placeholder="Ex: Convênio, Particular, Prefeitura, SUS, Repasse, etc."
                className="w-full text-xs bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* 4. Data da Emissão (determina o Status e Competência Automática Mês N -> Mês N+1) */}
            <div>
              <label htmlFor="form-data-emissao" className="text-xs font-bold text-gray-700 block mb-1">
                Data da Emissão *
              </label>
              <input
                id="form-data-emissao"
                type="date"
                value={formDataEmissao}
                onChange={(e) => handleDataEmissaoChange(e.target.value)}
                required
                className="w-full text-xs bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
              {formDataEmissao && (
                <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-blue-700 bg-blue-50/80 px-2.5 py-2 rounded-lg border border-blue-100">
                  <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">
                      Recorrência Mensal Automática:
                    </span>
                    <span>
                      A conta será lançada neste mês (<strong>{formatarData(formDataEmissao)}</strong>) e uma cópia irá para cada um dos meses seguintes (<strong>{formatarData(calcularDataMesSubsequente(formDataEmissao, 1))}</strong>, etc.) mantendo o mesmo dia (sempre para frente, nunca para trás).
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 5. Quadrado de seleção para marcar se está cadastrado */}
            <div>
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/70 hover:bg-gray-100/70 cursor-pointer transition select-none">
                <input
                  type="checkbox"
                  data-testid="modal-checkbox-cadastrado"
                  checked={formStatus === 'CADASTRADO'}
                  onChange={(e) => {
                    const marcado = e.target.checked;
                    setFormStatus(
                      marcado ? 'CADASTRADO' : calcularStatusPorDataEmissao(formDataEmissao)
                    );
                  }}
                  className="w-4 h-4 rounded-md border-gray-300 text-emerald-600 focus:ring-2 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                />
                <div>
                  <span className="text-xs font-bold text-gray-800 block">
                    Marcar como cadastrada
                  </span>
                  <span className="text-[11px] text-gray-500 block">
                    Se desmarcado: Pendente (se no prazo) ou Atrasada (se a data já passou).
                  </span>
                </div>
              </label>
            </div>

            {/* 6. Observações */}
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                Observações
              </label>
              <textarea
                rows={2}
                value={formObservacoes}
                onChange={(e) => setFormObservacoes(e.target.value)}
                placeholder="Detalhes ou anotações para conferência..."
                className="w-full text-xs bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <DialogFooter className="pt-2">
              <button
                type="button"
                onClick={() => setModalCadastroAberto(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#2952F3] hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                {salvando ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Salvar Despesa Prevista</span>
                )}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 6. MODAL DE DETALHES DA CONTA */}
      <Dialog open={modalDetalhesAberto} onOpenChange={setModalDetalhesAberto}>
        <DialogContent className="max-w-md p-5 sm:p-6 bg-white rounded-t-3xl sm:rounded-3xl max-h-[92dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-gray-900">
              Detalhes da Despesa Prevista
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-500">
              Informações do título para conferência e acompanhamento.
            </DialogDescription>
          </DialogHeader>

          {contaSelecionada && (
            <div className="space-y-4 pt-2 text-xs">
              <div className="flex items-center justify-between p-3 rounded-2xl bg-gray-50 border border-gray-200">
                <span className="font-semibold text-gray-600">Status do Recebível:</span>
                {renderBadgeStatus(contaSelecionada)}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-gray-100 bg-gray-50/50">
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Descrição</span>
                  <span className="font-bold text-gray-900 block mt-1">
                    {contaSelecionada.descricao || contaSelecionada.clienteDevedor}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-gray-100 bg-gray-50/50">
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Origem</span>
                  <span className="font-semibold text-gray-700 block mt-1">
                    {contaSelecionada.origem || 'Geral'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-gray-100 bg-gray-50/50">
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Unidade</span>
                  <span className="font-semibold text-gray-800 block mt-1">{contaSelecionada.unidadeNome}</span>
                </div>
                <div className="p-3 rounded-xl border border-gray-100 bg-gray-50/50">
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Data de Emissão</span>
                  <span className="font-semibold text-gray-800 block mt-1">
                    {formatarData(contaSelecionada.dataEmissao)}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl border border-blue-100 bg-blue-50/40">
                <span className="text-blue-500 block text-[10px] font-bold uppercase flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-blue-600" />
                  Mês / Competência de Referência
                </span>
                <span className="font-bold text-blue-900 block mt-1">
                  {obterCompetenciaReferencia(contaSelecionada).rotulo} ({obterCompetenciaReferencia(contaSelecionada).nomeMes})
                </span>
                <span className="text-[10px] text-blue-600 block mt-0.5">
                  Regra automática: conta emitida no mês anterior entra para apuração neste mês.
                </span>
              </div>

              {contaSelecionada.observacoes && (
                <div className="p-3 rounded-xl border border-gray-100 bg-gray-50/50">
                  <span className="text-gray-400 block text-[10px] font-bold uppercase">Observações</span>
                  <p className="text-gray-700 mt-1 leading-relaxed">{contaSelecionada.observacoes}</p>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setModalDetalhesAberto(false)}
              className="w-full px-4 py-2.5 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800 transition cursor-pointer"
            >
              Fechar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 7. MODAL DE CONFIRMAÇÃO DE EXCLUSÃO */}
      <Dialog open={modalExcluirAberto} onOpenChange={setModalExcluirAberto}>
        <DialogContent className="max-w-sm p-5 sm:p-6 bg-white rounded-t-3xl sm:rounded-3xl max-h-[92dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-gray-900">
              Excluir Despesa Prevista?
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-500 space-y-2">
              <span className="block">
                Tem certeza que deseja excluir a despesa prevista de{' '}
                <strong className="text-gray-800">
                  {contaSelecionada?.descricao || contaSelecionada?.clienteDevedor}
                </strong>
                {contaSelecionada?.dataEmissao && (
                  <> referente ao mês <strong>{formatarData(contaSelecionada.dataEmissao)}</strong></>
                )}?
              </span>
              {contaSelecionada?.serieId && (
                <span className="block text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200 text-[11px] leading-relaxed">
                  <strong>Regra de Exclusão da Sequência:</strong> Este mês e todos os meses seguintes serão apagados. Os meses anteriores serão mantidos.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-4 flex gap-2">
            <button
              type="button"
              onClick={() => setModalExcluirAberto(false)}
              className="flex-1 px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmarExclusao}
              disabled={salvando}
              className="flex-1 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              {salvando ? 'Excluindo...' : 'Sim, Excluir'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
