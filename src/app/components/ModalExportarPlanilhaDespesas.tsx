import React, { useState, useMemo, useEffect } from 'react';
import {
  Calendar,
  Building2,
  Tag,
  Download,
  ArrowRight,
  ArrowLeft,
  FileSpreadsheet,
  Search,
  CheckSquare,
  Square,
  Sparkles,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import type { FinanceiroDespesa } from '../utils/financeiroApi';
import { normalizarTexto, obterNomeCanonicoUnidade } from '../utils/planilhaFaturamentoParser';
import {
  baixarPlanilhaDespesasModelo,
  extrairDataDespesa,
  parseValorNumerico,
  normalizarChaveUnidade,
  normalizarChaveTipo,
  tiposSaoEquivalentes,
} from '../utils/geradorPlanilhaDespesasModelo';
import { listarUnidades } from '../utils/unidadesApi';
import { deduplicarUnidades } from '../utils/unidadesOficiais';

const DEFAULT_EMPTY_TIPOS: string[] = [];
const DEFAULT_EMPTY_UNIDADES: string[] = [];

export interface FiltrosAtivosExportacao {
  dataInicio?: string;
  dataFim?: string;
  tipo?: string;
  unidade?: string;
}

interface ModalExportarPlanilhaDespesasProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  despesas: FinanceiroDespesa[];
  tiposDisponiveis?: string[];
  unidadesDisponiveis?: string[];
  filtrosAtivos?: FiltrosAtivosExportacao;
  onSuccess?: (info: { totalExportado: number }) => void;
}

export default function ModalExportarPlanilhaDespesas({
  open,
  onOpenChange,
  despesas,
  tiposDisponiveis = DEFAULT_EMPTY_TIPOS,
  unidadesDisponiveis = DEFAULT_EMPTY_UNIDADES,
  filtrosAtivos,
  onSuccess,
}: ModalExportarPlanilhaDespesasProps) {
  // Etapa atual: 1 = Datas, 2 = Tipos, 3 = Unidades & Baixar
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);

  // Ano atual padrão
  const anoAtual = new Date().getFullYear();

  // Etapa 1: Intervalo de datas
  const [dataInicio, setDataInicio] = useState<string>(`${anoAtual}-01-01`);
  const [dataFim, setDataFim] = useState<string>(`${anoAtual}-12-31`);
  const [atalhoManual, setAtalhoManual] = useState<string | null>('ano_atual');

  // Lista de unidades do sistema
  const [todasUnidades, setTodasUnidades] = useState<string[]>(unidadesDisponiveis);

  useEffect(() => {
    if (unidadesDisponiveis.length > 0) {
      setTodasUnidades(unidadesDisponiveis);
    } else {
      try {
        const res = listarUnidades();
        if (res && typeof res.then === 'function') {
          res
            .then((list) => {
              const nomes = Array.isArray(list)
                ? list.map((u: any) => String(u?.nome || '')).filter(Boolean)
                : [];
              if (nomes.length > 0) setTodasUnidades(nomes);
            })
            .catch(() => {});
        }
      } catch {}
    }
  }, [unidadesDisponiveis]);

  // Lista consolidada de tipos
  const listaTiposGeral = useMemo(() => {
    const set = new Set<string>();
    tiposDisponiveis.forEach((t) => {
      if (t) set.add(t.trim().toUpperCase());
    });
    despesas.forEach((d) => {
      if (d.tipo) set.add(d.tipo.trim().toUpperCase());
    });

    // Padrões do modelo caso vazios
    const padroes = ['ALUGUEL', 'INTERNET', 'AGUA', 'ENERGIA', 'TELEFONE', 'CONTADOR DA EMPRESA', 'SISTEMA'];
    padroes.forEach((p) => set.add(p));

    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [tiposDisponiveis, despesas]);

  // Lista consolidada de todas as unidades
  const listaUnidadesGeral = useMemo(() => {
    return deduplicarUnidades([
      ...todasUnidades,
      ...despesas.map((d) => d.unidade),
    ]);
  }, [todasUnidades, despesas]);

  // Etapa 2: Tipos selecionados
  const [tiposSelecionados, setTiposSelecionados] = useState<string[]>([]);
  const [buscaTipo, setBuscaTipo] = useState<string>('');

  // Etapa 3: Unidades selecionadas
  const [unidadesSelecionadas, setUnidadesSelecionadas] = useState<string[]>([]);
  const [buscaUnidade, setBuscaUnidade] = useState<string>('');

  // Inicializa seleções quando o modal abre (respeitando filtros pré-aplicados na listagem se houver)
  useEffect(() => {
    if (open) {
      if (filtrosAtivos?.dataInicio) {
        setDataInicio(filtrosAtivos.dataInicio);
      } else {
        setDataInicio(`${anoAtual}-01-01`);
      }

      if (filtrosAtivos?.dataFim) {
        setDataFim(filtrosAtivos.dataFim);
      } else {
        setDataFim(`${anoAtual}-12-31`);
      }

      setAtalhoManual(null);

      // Pré-selecionar tipo ativo se houver
      if (filtrosAtivos?.tipo && filtrosAtivos.tipo.trim()) {
        const tipoFiltroNorm = normalizarTexto(filtrosAtivos.tipo);
        const correspondentes = listaTiposGeral.filter(
          (t) => normalizarTexto(t) === tipoFiltroNorm || tiposSaoEquivalentes(t, filtrosAtivos.tipo || '')
        );
        if (correspondentes.length > 0) {
          setTiposSelecionados(correspondentes);
        } else {
          setTiposSelecionados(listaTiposGeral);
        }
      } else {
        setTiposSelecionados(listaTiposGeral);
      }

      // Pré-selecionar unidade ativa se houver
      if (filtrosAtivos?.unidade && filtrosAtivos.unidade.trim()) {
        const uNorm = normalizarChaveUnidade(filtrosAtivos.unidade);
        const correspondentes = listaUnidadesGeral.filter(
          (u) => normalizarChaveUnidade(u) === uNorm
        );
        if (correspondentes.length > 0) {
          setUnidadesSelecionadas(correspondentes);
        } else {
          setUnidadesSelecionadas(listaUnidadesGeral);
        }
      } else {
        setUnidadesSelecionadas(listaUnidadesGeral);
      }
    }
  }, [open, filtrosAtivos, listaTiposGeral, listaUnidadesGeral, anoAtual]);

  // Resetar ao fechar
  const handleClose = () => {
    onOpenChange(false);
    setEtapa(1);
    setDataInicio(`${anoAtual}-01-01`);
    setDataFim(`${anoAtual}-12-31`);
    setAtalhoManual('ano_atual');
    setBuscaTipo('');
    setBuscaUnidade('');
  };

  // Identificação do atalho de data ativo
  const atalhoAtivo = useMemo(() => {
    if (atalhoManual !== undefined && atalhoManual !== null) return atalhoManual;
    if (dataInicio === `${anoAtual}-01-01` && dataFim === `${anoAtual}-12-31`) return 'ano_atual';
    if (dataInicio === `${anoAtual}-01-01` && dataFim === `${anoAtual}-06-30`) return 's1';
    if (dataInicio === `${anoAtual}-07-01` && dataFim === `${anoAtual}-12-31`) return 's2';
    if (dataInicio === `${anoAtual - 1}-01-01` && dataFim === `${anoAtual - 1}-12-31`) return 'ano_anterior';
    return null;
  }, [atalhoManual, dataInicio, dataFim, anoAtual]);

  // Atalhos rápidos de intervalo de datas
  const aplicarAtalhoDatas = (tipo: 'ano_atual' | 's1' | 's2' | 'ano_anterior') => {
    setAtalhoManual(tipo);
    if (tipo === 'ano_atual') {
      setDataInicio(`${anoAtual}-01-01`);
      setDataFim(`${anoAtual}-12-31`);
    } else if (tipo === 'ano_anterior') {
      setDataInicio(`${anoAtual - 1}-01-01`);
      setDataFim(`${anoAtual - 1}-12-31`);
    } else if (tipo === 's1') {
      setDataInicio(`${anoAtual}-01-01`);
      setDataFim(`${anoAtual}-06-30`);
    } else if (tipo === 's2') {
      setDataInicio(`${anoAtual}-07-01`);
      setDataFim(`${anoAtual}-12-31`);
    }
  };

  // Despesas filtradas por datas (Etapa 1)
  const despesasAposEtapa1 = useMemo(() => {
    return despesas.filter((d) => {
      const { dataIso } = extrairDataDespesa(d);
      if (!dataIso) return true;
      if (dataInicio && dataIso < dataInicio) return false;
      if (dataFim && dataIso > dataFim) return false;
      return true;
    });
  }, [despesas, dataInicio, dataFim]);

  // Despesas filtradas por datas e tipos (Etapa 2)
  const despesasAposEtapa2 = useMemo(() => {
    const tiposNorm = tiposSelecionados.map((t) => normalizarChaveTipo(t));
    return despesasAposEtapa1.filter((d) => {
      if (tiposNorm.length === 0) return false;
      const tNorm = normalizarChaveTipo(d.tipo || '');
      return tiposNorm.some((tn) => tn === tNorm || tiposSaoEquivalentes(tn, tNorm));
    });
  }, [despesasAposEtapa1, tiposSelecionados]);

  // Despesas finais (Etapa 3)
  const despesasFinais = useMemo(() => {
    const unidadesNorm = unidadesSelecionadas.map((u) => normalizarChaveUnidade(u));
    return despesasAposEtapa2.filter((d) => {
      if (unidadesNorm.length === 0) return false;
      const uNorm = normalizarChaveUnidade(d.unidade || 'MATRIZ');
      return unidadesNorm.includes(uNorm);
    });
  }, [despesasAposEtapa2, unidadesSelecionadas]);

  // Contagem e total de valor por Tipo (Etapa 2)
  const contagemPorTipo = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    despesasAposEtapa1.forEach((d) => {
      const t = (d.tipo || 'SEM CATEGORIA').trim().toUpperCase();
      const current = map.get(t) || { count: 0, total: 0 };
      const val = parseValorNumerico(d.valor);
      map.set(t, {
        count: current.count + 1,
        total: Math.round((current.total + val) * 100) / 100,
      });
    });
    return map;
  }, [despesasAposEtapa1]);

  // Contagem de despesas por Unidade (Etapa 3)
  const contagemPorUnidade = useMemo(() => {
    const map = new Map<string, number>();
    despesasAposEtapa2.forEach((d) => {
      const u = obterNomeCanonicoUnidade(d.unidade || '') || (d.unidade || 'Matriz').trim();
      map.set(u, (map.get(u) || 0) + 1);
    });
    return map;
  }, [despesasAposEtapa2]);

  // Valor total consolidado
  const valorTotalFinal = useMemo(() => {
    return despesasFinais.reduce((acc, d) => acc + parseValorNumerico(d.valor), 0);
  }, [despesasFinais]);

  // Validações
  const podeAvancarEtapa1 = Boolean(dataInicio && dataFim && dataInicio <= dataFim);
  const podeAvancarEtapa2 = tiposSelecionados.length > 0;
  const podeBaixarEtapa3 = unidadesSelecionadas.length > 0;

  // Handlers Tipos
  const toggleTipo = (tipo: string) => {
    setTiposSelecionados((prev) =>
      prev.includes(tipo) ? prev.filter((t) => t !== tipo) : [...prev, tipo],
    );
  };
  const selecionarTodosTipos = () => {
    if (buscaTipo.trim()) {
      setTiposSelecionados((prev) => Array.from(new Set([...prev, ...tiposFiltrados])));
    } else {
      setTiposSelecionados(listaTiposGeral);
    }
  };
  const desmarcarTodosTipos = () => {
    if (buscaTipo.trim()) {
      setTiposSelecionados((prev) => prev.filter((t) => !tiposFiltrados.includes(t)));
    } else {
      setTiposSelecionados([]);
    }
  };

  // Filtro de busca textual de tipos
  const tiposFiltrados = useMemo(() => {
    if (!buscaTipo.trim()) return listaTiposGeral;
    const term = normalizarTexto(buscaTipo);
    return listaTiposGeral.filter((t) => normalizarTexto(t).includes(term));
  }, [listaTiposGeral, buscaTipo]);

  // Handlers Unidades
  const toggleUnidade = (unidade: string) => {
    setUnidadesSelecionadas((prev) =>
      prev.includes(unidade) ? prev.filter((u) => u !== unidade) : [...prev, unidade],
    );
  };
  const selecionarTodasUnidades = () => {
    if (buscaUnidade.trim()) {
      setUnidadesSelecionadas((prev) => Array.from(new Set([...prev, ...unidadesFiltradas])));
    } else {
      setUnidadesSelecionadas(listaUnidadesGeral);
    }
  };
  const desmarcarTodasUnidades = () => {
    if (buscaUnidade.trim()) {
      setUnidadesSelecionadas((prev) => prev.filter((u) => !unidadesFiltradas.includes(u)));
    } else {
      setUnidadesSelecionadas([]);
    }
  };

  // Filtro de busca textual de unidades
  const unidadesFiltradas = useMemo(() => {
    if (!buscaUnidade.trim()) return listaUnidadesGeral;
    const term = normalizarTexto(buscaUnidade);
    return listaUnidadesGeral.filter((u) => normalizarTexto(u).includes(term));
  }, [listaUnidadesGeral, buscaUnidade]);

  // Executar Geração e Download da Planilha
  const handleGerarEBaixar = () => {
    const anoRef = dataInicio ? dataInicio.slice(0, 4) : anoAtual;

    if (onSuccess) {
      onSuccess({ totalExportado: despesasFinais.length });
    }
    handleClose();

    void baixarPlanilhaDespesasModelo({
      despesas,
      dataInicio,
      dataFim,
      tiposSelecionados,
      unidadesSelecionadas,
      nomeArquivo: `CONTROLE_DE_DESPESAS_${anoRef}.xlsx`,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(val) => !val && handleClose()}>
      <DialogContent className="max-w-2xl sm:max-w-3xl rounded-3xl p-6 sm:p-8 bg-white border border-[#E5E8F0] shadow-2xl">
        <DialogHeader className="space-y-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2952F3]/10 text-[#2952F3]">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <DialogTitle className="text-xl font-bold text-gray-900">
                Exportar Planilha de Despesas
              </DialogTitle>
            </div>
          </div>
          <DialogDescription className="text-sm text-gray-500">
            O sistema irá gerar automaticamente a planilha Excel no padrão oficial de Controle de Despesas.
          </DialogDescription>
        </DialogHeader>

        {/* Stepper: 1. Intervalo -> 2. Tipos -> 3. Unidades */}
        <div className="my-2 border-y border-gray-100 py-3">
          <div className="flex items-center justify-between">
            <div className={`flex items-center gap-2 text-sm font-semibold ${etapa === 1 ? 'text-[#2952F3]' : etapa > 1 ? 'text-emerald-600' : 'text-gray-400'}`}>
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${etapa === 1 ? 'bg-[#2952F3] text-white shadow-xs' : etapa > 1 ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                {etapa > 1 ? '✓' : '1'}
              </span>
              <span>1. Intervalo de Datas</span>
            </div>

            <div className="h-0.5 flex-1 mx-3 bg-gray-200" />

            <div className={`flex items-center gap-2 text-sm font-semibold ${etapa === 2 ? 'text-[#2952F3]' : etapa > 2 ? 'text-emerald-600' : 'text-gray-400'}`}>
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${etapa === 2 ? 'bg-[#2952F3] text-white shadow-xs' : etapa > 2 ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                {etapa > 2 ? '✓' : '2'}
              </span>
              <span>2. Tipos de Despesa</span>
            </div>

            <div className="h-0.5 flex-1 mx-3 bg-gray-200" />

            <div className={`flex items-center gap-2 text-sm font-semibold ${etapa === 3 ? 'text-[#2952F3]' : 'text-gray-400'}`}>
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${etapa === 3 ? 'bg-[#2952F3] text-white shadow-xs' : 'bg-gray-100 text-gray-500'}`}>
                3
              </span>
              <span>3. Unidades & Gerar</span>
            </div>
          </div>
        </div>

        {/* ========================================================
            ETAPA 1: Intervalo de Tempo
            ======================================================== */}
        {etapa === 1 && (
          <div className="space-y-5 py-2">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-semibold text-gray-800">
                  Período dos registros para geração da planilha
                </label>
                <div className="flex items-center gap-1.5 text-xs text-[#2952F3]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="font-semibold">Atalhos rápidos:</span>
                </div>
              </div>

              {/* Botões de Atalhos rápidos */}
              <div className="flex flex-wrap gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => aplicarAtalhoDatas('ano_atual')}
                  className={`px-3 py-1.5 rounded-xl border text-xs transition cursor-pointer ${
                    atalhoAtivo === 'ano_atual'
                      ? 'border-[#2952F3] bg-[#2952F3] text-white font-bold shadow-xs'
                      : 'border-gray-200 bg-gray-50 text-gray-700 font-semibold hover:bg-gray-100 hover:border-gray-300'
                  }`}
                >
                  Ano Todo ({anoAtual})
                </button>
                <button
                  type="button"
                  onClick={() => aplicarAtalhoDatas('s1')}
                  className={`px-3 py-1.5 rounded-xl border text-xs transition cursor-pointer ${
                    atalhoAtivo === 's1'
                      ? 'border-[#2952F3] bg-[#2952F3] text-white font-bold shadow-xs'
                      : 'border-gray-200 bg-gray-50 text-gray-700 font-semibold hover:bg-gray-100 hover:border-gray-300'
                  }`}
                >
                  1º Semestre (Jan - Jun)
                </button>
                <button
                  type="button"
                  onClick={() => aplicarAtalhoDatas('s2')}
                  className={`px-3 py-1.5 rounded-xl border text-xs transition cursor-pointer ${
                    atalhoAtivo === 's2'
                      ? 'border-[#2952F3] bg-[#2952F3] text-white font-bold shadow-xs'
                      : 'border-gray-200 bg-gray-50 text-gray-700 font-semibold hover:bg-gray-100 hover:border-gray-300'
                  }`}
                >
                  2º Semestre (Jul - Dez)
                </button>
                <button
                  type="button"
                  onClick={() => aplicarAtalhoDatas('ano_anterior')}
                  className={`px-3 py-1.5 rounded-xl border text-xs transition cursor-pointer ${
                    atalhoAtivo === 'ano_anterior'
                      ? 'border-[#2952F3] bg-[#2952F3] text-white font-bold shadow-xs'
                      : 'border-gray-200 bg-gray-50 text-gray-700 font-semibold hover:bg-gray-100 hover:border-gray-300'
                  }`}
                >
                  Ano Anterior ({anoAtual - 1})
                </button>
              </div>

              {/* Campos Data Inicial e Data Final */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5 flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-[#2952F3]" />
                    Data Inicial
                  </label>
                  <input
                    type="date"
                    aria-label="Data Inicial Exportação"
                    value={dataInicio}
                    onChange={(e) => {
                      setDataInicio(e.target.value);
                      setAtalhoManual(null);
                    }}
                    className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/20"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-1.5 flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-[#2952F3]" />
                    Data Final
                  </label>
                  <input
                    type="date"
                    aria-label="Data Final Exportação"
                    value={dataFim}
                    onChange={(e) => {
                      setDataFim(e.target.value);
                      setAtalhoManual(null);
                    }}
                    className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/20"
                  />
                </div>
              </div>
            </div>

            {/* Prévia de registros disponíveis no período */}
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 flex items-center justify-between text-xs text-blue-950">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-[#2952F3]">{despesasAposEtapa1.length}</span> despesas encontradas no sistema para o intervalo selecionado.
              </div>
              <span className="text-blue-700 text-[11px]">
                Estrutura oficial: Modelo com semestres e meses
              </span>
            </div>

            {/* Ações da Etapa 1 */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2.5 rounded-xl border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => setEtapa(2)}
                disabled={!podeAvancarEtapa1}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2952F3] px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#1F46DE] transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Próximo: Selecionar Tipos</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* ========================================================
            ETAPA 2: Seleção de Tipos de Despesa
            ======================================================== */}
        {etapa === 2 && (
          <div className="space-y-4 py-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                  <Tag className="h-4 w-4 text-[#2952F3]" />
                  Quais tipos de despesa deseja incluir na planilha?
                </h4>
                <p className="text-xs text-gray-500">
                  {tiposSelecionados.length} de {listaTiposGeral.length} tipos selecionados ({despesasAposEtapa2.length} despesas encontradas)
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selecionarTodosTipos}
                  className="px-2.5 py-1 text-xs font-semibold text-[#2952F3] hover:bg-blue-50 rounded-lg transition cursor-pointer"
                >
                  Selecionar Todos
                </button>
                <span className="text-gray-300">•</span>
                <button
                  type="button"
                  onClick={desmarcarTodosTipos}
                  className="px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg transition cursor-pointer"
                >
                  Desmarcar Todos
                </button>
              </div>
            </div>

            {/* Busca rápida de tipo de despesa */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Pesquisar tipo de despesa (ex: Aluguel, Energia, Água...)..."
                value={buscaTipo}
                onChange={(e) => setBuscaTipo(e.target.value)}
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 outline-none focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3]"
              />
              {buscaTipo ? (
                <button
                  type="button"
                  onClick={() => setBuscaTipo('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-600 transition cursor-pointer"
                  title="Limpar pesquisa"
                >
                  ✕
                </button>
              ) : null}
            </div>

            {/* Grade de checkboxes de tipos */}
            <div className="max-h-56 overflow-y-auto rounded-2xl border border-gray-200 bg-gray-50/50 p-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {tiposFiltrados.length === 0 ? (
                <div className="col-span-1 sm:col-span-2 py-8 text-center text-xs text-gray-500">
                  Nenhum tipo de despesa encontrado para "{buscaTipo}".
                </div>
              ) : (
                tiposFiltrados.map((tipo) => {
                  const checked = tiposSelecionados.includes(tipo);
                  const info = contagemPorTipo.get(tipo) || { count: 0, total: 0 };
                  return (
                    <button
                      type="button"
                      key={tipo}
                      onClick={() => toggleTipo(tipo)}
                      className={`flex items-center justify-between p-3 rounded-xl border text-left transition cursor-pointer ${
                        checked
                          ? 'border-[#2952F3] bg-blue-50/70 text-gray-900 shadow-2xs'
                          : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {checked ? (
                          <CheckSquare className="h-4 w-4 text-[#2952F3] shrink-0" />
                        ) : (
                          <Square className="h-4 w-4 text-gray-400 shrink-0" />
                        )}
                        <span className="text-xs font-bold truncate">{tipo}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                          checked ? 'bg-[#2952F3]/10 text-[#2952F3]' : 'bg-gray-100 text-gray-500'
                        }`}>
                          {info.count} reg. • {info.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Ações da Etapa 2 */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setEtapa(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Voltar</span>
              </button>

              <button
                type="button"
                onClick={() => setEtapa(3)}
                disabled={!podeAvancarEtapa2}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2952F3] px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#1F46DE] transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Próximo: Selecionar Unidades</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* ========================================================
            ETAPA 3: Seleção de Unidades (TODAS AS UNIDADES) & Gerar
            ======================================================== */}
        {etapa === 3 && (
          <div className="space-y-4 py-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-[#2952F3]" />
                  Quais unidades devem ser incluídas no relatório?
                </h4>
                <p className="text-xs text-gray-500">
                  {unidadesSelecionadas.length} de {listaUnidadesGeral.length} unidades selecionadas ({despesasFinais.length} despesas prontas)
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selecionarTodasUnidades}
                  className="px-2.5 py-1 text-xs font-semibold text-[#2952F3] hover:bg-blue-50 rounded-lg transition cursor-pointer"
                >
                  Selecionar Todas
                </button>
                <span className="text-gray-300">•</span>
                <button
                  type="button"
                  onClick={desmarcarTodasUnidades}
                  className="px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg transition cursor-pointer"
                >
                  Desmarcar Todas
                </button>
              </div>
            </div>

            {/* Busca rápida de unidade */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Filtrar unidade..."
                value={buscaUnidade}
                onChange={(e) => setBuscaUnidade(e.target.value)}
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 outline-none focus:border-[#2952F3] focus:ring-1 focus:ring-[#2952F3]"
              />
              {buscaUnidade ? (
                <button
                  type="button"
                  onClick={() => setBuscaUnidade('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-600 transition cursor-pointer"
                  title="Limpar pesquisa"
                >
                  ✕
                </button>
              ) : null}
            </div>

            {/* Grade com TODAS as unidades */}
            <div className="max-h-48 overflow-y-auto rounded-2xl border border-gray-200 bg-gray-50/50 p-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {unidadesFiltradas.length === 0 ? (
                <div className="col-span-1 sm:col-span-2 py-8 text-center text-xs text-gray-500">
                  Nenhuma unidade encontrada para "{buscaUnidade}".
                </div>
              ) : (
                unidadesFiltradas.map((unidade) => {
                const checked = unidadesSelecionadas.includes(unidade);
                const qtd = contagemPorUnidade.get(unidade) || 0;
                return (
                  <button
                    type="button"
                    key={unidade}
                    onClick={() => toggleUnidade(unidade)}
                    className={`flex items-center justify-between p-3 rounded-xl border text-left transition cursor-pointer ${
                      checked
                        ? 'border-[#2952F3] bg-blue-50/70 text-gray-900 shadow-2xs'
                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {checked ? (
                        <CheckSquare className="h-4 w-4 text-[#2952F3] shrink-0" />
                      ) : (
                        <Square className="h-4 w-4 text-gray-400 shrink-0" />
                      )}
                      <span className="text-xs font-bold truncate">{unidade}</span>
                    </div>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold shrink-0 ${
                      checked
                        ? qtd > 0 ? 'bg-[#2952F3]/10 text-[#2952F3]' : 'bg-gray-200 text-gray-600'
                        : 'bg-gray-100 text-gray-400'
                    }`}>
                      {qtd} despesa(s)
                    </span>
                  </button>
                );
              })
            )}
          </div>

            {/* Card Consolidado de Resumo */}
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 to-teal-50/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                  Resumo da Planilha Gerada
                </span>
                <span className="text-xs text-emerald-800 font-medium">
                  {dataInicio} até {dataFim}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-100">
                  <span className="text-[11px] text-gray-500 block">Total de Despesas</span>
                  <span className="text-base font-extrabold text-gray-900">{despesasFinais.length}</span>
                </div>
                <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-100">
                  <span className="text-[11px] text-gray-500 block">Valor Consolidado</span>
                  <span className="text-base font-extrabold text-emerald-700">
                    {valorTotalFinal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </span>
                </div>
                <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-100 col-span-2 sm:col-span-1">
                  <span className="text-[11px] text-gray-500 block">Filtros Selecionados</span>
                  <span className="text-xs font-bold text-gray-800">
                    {tiposSelecionados.length} tipos • {unidadesSelecionadas.length} unid.
                  </span>
                </div>
              </div>
            </div>

            {/* Ações da Etapa 3 */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setEtapa(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Voltar</span>
              </button>

              <button
                type="button"
                onClick={handleGerarEBaixar}
                disabled={!podeBaixarEtapa3}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-emerald-700 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Gerar e Baixar Planilha Excel</span>
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
