import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eraser,
  Info,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import type {
  DimensaoGraficoFormula,
  FormatoFormulaPersonalizada,
  FormulaPersonalizadaItem,
  TipoGraficoFormula,
} from '../../types/financeiroDashboard';
import {
  VARIAVEIS_SISTEMA_FORMULA,
  avaliarFormulaPersonalizada,
  formatarValorFormula,
  formulaUsaVariavelPatrimonial,
  normChaveFormula,
  type ContextoAvaliacaoFormula,
} from '../../utils/financeiroFormulasEngine';

interface ModalConstrutorFormulaProps {
  aberto: boolean;
  onOpenChange: (aberto: boolean) => void;
  formulaEdicao: FormulaPersonalizadaItem | null;
  contextoAtual: ContextoAvaliacaoFormula;
  tiposDespesa: string[];
  fontesDisponiveis: string[];
  onSalvar: (formula: FormulaPersonalizadaItem) => Promise<void>;
}

const CORES_DISPONIVEIS = [
  { hex: '#2952F3', nome: 'Azul' },
  { hex: '#10B981', nome: 'Esmeralda' },
  { hex: '#7C3AED', nome: 'Violeta' },
  { hex: '#F59E0B', nome: 'Âmbar' },
  { hex: '#EF4444', nome: 'Vermelho' },
  { hex: '#0891B2', nome: 'Ciano' },
];

const MODELOS_PRONTOS: Array<{
  nome: string;
  descricao: string;
  expressao: string;
  formato: FormatoFormulaPersonalizada;
  tipoGrafico: TipoGraficoFormula;
}> = [
  {
    nome: 'Dependência de Convênios (%)',
    descricao: 'Participação de Prefeituras, Planos de Saúde e ONGs no faturamento total',
    expressao: 'SE(faturamento > 0; ((receita_prefeituras + receita_planos + receita_ongs) / faturamento) * 100; 0)',
    formato: 'percentual',
    tipoGrafico: 'area',
  },
  {
    nome: 'Margem Líquida pós-CapEx (%)',
    descricao: 'Quanto sobra do faturamento após despesas operacionais e investimentos',
    expressao: 'SE(faturamento > 0; ((lucro_liquido - investimentos_capex) / faturamento) * 100; 0)',
    formato: 'percentual',
    tipoGrafico: 'linha',
  },
  {
    nome: 'Peso dos Custos Fixos na Receita Líquida (%)',
    descricao: 'Proporção da receita líquida comprometida com estrutura fixa',
    expressao: 'SE(receita_liquida > 0; (custos_fixos / receita_liquida) * 100; 0)',
    formato: 'percentual',
    tipoGrafico: 'barra',
  },
];

const formatarPreviaVariavel = (chave: string, valor: number): string => {
  if (
    chave.startsWith('margem_') ||
    chave === 'roe' ||
    chave === 'rentabilidade' ||
    chave === 'roi_projetos'
  ) {
    return formatarValorFormula(valor, 'percentual');
  }
  if (chave === 'liquidez_corrente' || chave === 'giro_estoque') {
    return formatarValorFormula(valor, 'indice');
  }
  if (chave === 'qtd_vendas' || chave === 'qtd_pacientes') {
    return formatarValorFormula(valor, 'numero');
  }
  return formatarValorFormula(valor, 'moeda');
};

const buscarValorMapa = (mapa: Record<string, number> | undefined, nome: string): number => {
  if (!mapa) return 0;
  const alvo = normChaveFormula(nome);
  for (const [k, v] of Object.entries(mapa)) {
    if (normChaveFormula(k) === alvo) return Number(v) || 0;
  }
  return 0;
};

export default function ModalConstrutorFormula({
  aberto,
  onOpenChange,
  formulaEdicao,
  contextoAtual,
  tiposDespesa,
  fontesDisponiveis,
  onSalvar,
}: ModalConstrutorFormulaProps) {
  const inputExprRef = useRef<HTMLTextAreaElement | null>(null);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [expressao, setExpressao] = useState('');
  const [formato, setFormato] = useState<FormatoFormulaPersonalizada>('moeda');
  const [tipoGrafico, setTipoGrafico] = useState<TipoGraficoFormula>('barra');
  const [dimensaoGrafico, setDimensaoGrafico] = useState<DimensaoGraficoFormula>('mensal');
  const [cor, setCor] = useState('#2952F3');
  const [metaValorStr, setMetaValorStr] = useState('');
  const [metaDirecao, setMetaDirecao] = useState<'maior_melhor' | 'menor_melhor'>('maior_melhor');
  const [incluirNaExportacao, setIncluirNaExportacao] = useState(true);
  const [abaCatalogo, setAbaCatalogo] = useState<'metricas' | 'despesas' | 'fontes'>('metricas');
  const [buscaCatalogo, setBuscaCatalogo] = useState('');
  const [mostrarFuncoesAvancadas, setMostrarFuncoesAvancadas] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    if (formulaEdicao) {
      setNome(formulaEdicao.nome);
      setDescricao(formulaEdicao.descricao || '');
      setExpressao(formulaEdicao.expressao);
      setFormato(formulaEdicao.formato);
      setTipoGrafico(formulaEdicao.tipoGrafico);
      setDimensaoGrafico(formulaEdicao.dimensaoGrafico || 'mensal');
      setCor(formulaEdicao.cor || '#2952F3');
      setMetaValorStr(formulaEdicao.metaValor != null ? String(formulaEdicao.metaValor) : '');
      setMetaDirecao(formulaEdicao.metaDirecao || 'maior_melhor');
      setIncluirNaExportacao(formulaEdicao.incluirNaExportacao !== false);
    } else {
      setNome('');
      setDescricao('');
      setExpressao('');
      setFormato('moeda');
      setTipoGrafico('barra');
      setDimensaoGrafico('mensal');
      setCor('#2952F3');
      setMetaValorStr('');
      setMetaDirecao('maior_melhor');
      setIncluirNaExportacao(true);
    }
    setBuscaCatalogo('');
    setAbaCatalogo('metricas');
    setMostrarFuncoesAvancadas(false);
  }, [aberto, formulaEdicao]);

  const previa = useMemo(
    () => avaliarFormulaPersonalizada(expressao, contextoAtual),
    [expressao, contextoAtual],
  );

  const usaPatrimonial = useMemo(
    () => formulaUsaVariavelPatrimonial(expressao),
    [expressao],
  );

  const inserirTrecho = (trecho: string) => {
    const el = inputExprRef.current;
    if (!el) {
      setExpressao((prev) => (prev ? `${prev} ${trecho}` : trecho));
      return;
    }
    const start = el.selectionStart ?? expressao.length;
    const end = el.selectionEnd ?? expressao.length;
    const antes = expressao.slice(0, start);
    const depois = expressao.slice(end);
    const espacoAntes = antes && !/[\s(;]$/.test(antes) && !/^[+\-*/);]/.test(trecho) ? ' ' : '';
    const espacoDepois = depois && !/^[\s);+\-*/]/.test(depois) ? ' ' : '';
    const novoTexto = `${antes}${espacoAntes}${trecho}${espacoDepois}${depois}`;
    setExpressao(novoTexto);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursor = start + espacoAntes.length + trecho.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const termoNorm = buscaCatalogo.trim().toLowerCase();

  const metricasFiltradas = useMemo(() => {
    if (!termoNorm) return VARIAVEIS_SISTEMA_FORMULA;
    return VARIAVEIS_SISTEMA_FORMULA.filter(
      (v) =>
        v.rotulo.toLowerCase().includes(termoNorm) ||
        v.chave.toLowerCase().includes(termoNorm) ||
        v.grupo.toLowerCase().includes(termoNorm),
    );
  }, [termoNorm]);

  const tiposDespesaOrdenados = useMemo(() => {
    const lista = [...tiposDespesa].map((t) => ({
      nome: t,
      valor: buscarValorMapa(contextoAtual.despesasPorTipo, t),
    }));
    const filtrada = termoNorm
      ? lista.filter((item) => item.nome.toLowerCase().includes(termoNorm))
      : lista;
    return filtrada.sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [tiposDespesa, contextoAtual.despesasPorTipo, termoNorm]);

  const fontesOrdenadas = useMemo(() => {
    const lista = [...fontesDisponiveis].map((f) => ({
      nome: f,
      entrada: buscarValorMapa(contextoAtual.fontesEntrada, f),
      saida: buscarValorMapa(contextoAtual.fontesSaida, f),
    }));
    const filtrada = termoNorm
      ? lista.filter((item) => item.nome.toLowerCase().includes(termoNorm))
      : lista;
    return filtrada.sort(
      (a, b) => (b.entrada + b.saida) - (a.entrada + a.saida) || a.nome.localeCompare(b.nome, 'pt-BR'),
    );
  }, [fontesDisponiveis, contextoAtual.fontesEntrada, contextoAtual.fontesSaida, termoNorm]);

  const podeSalvar = Boolean(nome.trim()) && Boolean(expressao.trim()) && (previa.ok || previa.divisaoPorZero);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podeSalvar) return;
    setSalvando(true);
    try {
      const now = new Date().toISOString();
      await onSalvar({
        id: formulaEdicao?.id || `fml-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nome: nome.trim(),
        descricao: descricao.trim() || undefined,
        expressao: expressao.trim(),
        formato,
        tipoGrafico,
        dimensaoGrafico,
        metaValor: metaValorStr === '' ? null : Number(metaValorStr),
        metaDirecao,
        cor,
        incluirNaExportacao,
        createdAt: formulaEdicao?.createdAt || now,
        updatedAt: now,
      });
      onOpenChange(false);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {formulaEdicao ? 'Editar Fórmula Personalizada' : 'Nova Fórmula Personalizada'}
          </DialogTitle>
          <DialogDescription>
            Siga os 3 passos abaixo para criar seu indicador e exibi-lo como gráfico no Dashboard.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* PASSO 1: IDENTIFICAÇÃO */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-full bg-[#2952F3] text-white text-[11px] font-bold flex items-center justify-center">
                  1
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  Nome e objetivo do indicador
                </h3>
              </div>

              {!formulaEdicao ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Modelos:</span>
                  {MODELOS_PRONTOS.map((m) => (
                    <button
                      key={m.nome}
                      type="button"
                      title={m.descricao}
                      onClick={() => {
                        setNome(m.nome);
                        setDescricao(m.descricao);
                        setExpressao(m.expressao);
                        setFormato(m.formato);
                        setTipoGrafico(m.tipoGrafico);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D0DEFF] bg-white px-2 py-1 text-[11px] font-medium text-[#2952F3] hover:bg-[#F0F4FF] cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      {m.nome}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="formula-nome" className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome do Indicador *
                </label>
                <input
                  id="formula-nome"
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Peso da Folha sobre o Faturamento"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="formula-descricao" className="block text-xs font-semibold text-slate-700 mb-1">
                  Descrição breve (opcional)
                </label>
                <input
                  id="formula-descricao"
                  type="text"
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Explique o que esse número mostra"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {/* PASSO 2: MONTAR FÓRMULA (CATÁLOGO À ESQUERDA + EDITOR & PRÉVIA À DIREITA) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="h-5 w-5 rounded-full bg-[#2952F3] text-white text-[11px] font-bold flex items-center justify-center">
                2
              </span>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  Monte sua fórmula clicando nos valores abaixo
                </h3>
                <p className="text-[11px] text-slate-500">
                  Escolha os valores à esquerda (já exibindo o saldo atual do período) e combine com as operações à direita.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Esquerda: Catálogo de valores reais */}
              <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {[
                      { id: 'metricas', label: `Métricas (${VARIAVEIS_SISTEMA_FORMULA.length})` },
                      { id: 'despesas', label: `Despesas (${tiposDespesa.length})` },
                      { id: 'fontes', label: `Bancos/Fontes (${fontesDisponiveis.length})` },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAbaCatalogo(tab.id as typeof abaCatalogo)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition ${
                          abaCatalogo === tab.id
                            ? 'bg-[#2952F3] text-white shadow-2xs'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative flex-1 min-w-[150px]">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={buscaCatalogo}
                      onChange={(e) => setBuscaCatalogo(e.target.value)}
                      placeholder="Buscar..."
                      className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 py-1 text-xs"
                    />
                  </div>
                </div>

                <div className="max-h-64 overflow-y-auto pr-1 space-y-3">
                  {abaCatalogo === 'metricas' ? (
                    (['Receitas', 'Custos e Despesas', 'Resultados', 'Caixa e Patrimônio'] as const).map((grupo) => {
                      const itens = metricasFiltradas.filter((m) => m.grupo === grupo);
                      if (itens.length === 0) return null;
                      return (
                        <div key={grupo} className="space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {grupo}
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {itens.map((m) => {
                              const valAtual = Number(contextoAtual.variaveis[m.chave] ?? 0);
                              return (
                                <Tooltip key={m.chave}>
                                  <TooltipTrigger asChild>
                                    <button
                                      type="button"
                                      onClick={() => inserirTrecho(m.chave)}
                                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:border-[#2952F3] hover:bg-[#F5F7FF] transition cursor-pointer flex items-center justify-between gap-2 w-full"
                                    >
                                      <span className="text-[11px] font-semibold text-slate-800 truncate">
                                        {m.rotulo}
                                      </span>
                                      <span className="text-[11px] font-bold text-[#2952F3] tabular-nums shrink-0">
                                        {formatarPreviaVariavel(m.chave, valAtual)}
                                      </span>
                                    </button>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" sideOffset={6} className="z-[70] max-w-[260px] text-[11px] leading-snug pointer-events-none">
                                    <p className="font-semibold">{m.rotulo}</p>
                                    <p className="opacity-90">{m.descricao}</p>
                                  </TooltipContent>
                                </Tooltip>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  ) : abaCatalogo === 'despesas' ? (
                    tiposDespesaOrdenados.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6 text-center">
                        Nenhum tipo de despesa encontrado.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {tiposDespesaOrdenados.map((item) => (
                          <Tooltip key={item.nome}>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                onClick={() => inserirTrecho(`Despesa["${item.nome}"]`)}
                                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:border-[#2952F3] hover:bg-[#F5F7FF] transition cursor-pointer flex items-center justify-between gap-2 w-full"
                              >
                                <span className="text-[11px] font-semibold text-slate-800 truncate">
                                  {item.nome}
                                </span>
                                <span className="text-[11px] font-bold text-rose-600 tabular-nums shrink-0">
                                  {formatarValorFormula(item.valor, 'moeda')}
                                </span>
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={6} className="z-[70] max-w-[260px] text-[11px] leading-snug pointer-events-none">
                              <p className="font-semibold">{item.nome}</p>
                              <p className="opacity-90">Total gasto neste tipo de despesa no período filtrado.</p>
                            </TooltipContent>
                          </Tooltip>
                        ))}
                      </div>
                    )
                  ) : fontesOrdenadas.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      Nenhuma fonte financeira encontrada.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {fontesOrdenadas.map((f) => (
                        <div
                          key={f.nome}
                          className="rounded-xl border border-slate-200 bg-white p-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold text-slate-800">{f.nome}</span>
                          <div className="flex flex-wrap gap-1.5">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={() => inserirTrecho(`FonteEntrada["${f.nome}"]`)}
                                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer tabular-nums"
                                >
                                  + Entradas ({formatarValorFormula(f.entrada, 'moeda')})
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" sideOffset={6} className="z-[70] max-w-[260px] text-[11px] leading-snug pointer-events-none">
                                <p className="font-semibold">Entradas — {f.nome}</p>
                                <p className="opacity-90">Total de recebimentos e faturamentos vinculados a esta fonte no período.</p>
                              </TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  onClick={() => inserirTrecho(`FonteSaida["${f.nome}"]`)}
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer tabular-nums"
                                >
                                  − Saídas ({formatarValorFormula(f.saida, 'moeda')})
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" sideOffset={6} className="z-[70] max-w-[260px] text-[11px] leading-snug pointer-events-none">
                                <p className="font-semibold">Saídas — {f.nome}</p>
                                <p className="opacity-90">Total de despesas e pagamentos registrados nesta fonte no período.</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Direita: Editor + Operadores + Prévia */}
              <div className="lg:col-span-5 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="formula-expressao" className="text-xs font-bold text-slate-800">
                      Expressão da Fórmula *
                    </label>
                    {expressao ? (
                      <button
                        type="button"
                        onClick={() => setExpressao('')}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Eraser className="h-3 w-3" />
                        Limpar
                      </button>
                    ) : null}
                  </div>

                  {/* Operadores básicos */}
                  <div className="grid grid-cols-6 gap-1">
                    {[
                      { ins: '+', label: '+ Somar' },
                      { ins: '-', label: '− Subtr.' },
                      { ins: '*', label: '× Multip.' },
                      { ins: '/', label: '÷ Divid.' },
                      { ins: '(', label: '(' },
                      { ins: ')', label: ')' },
                    ].map((op) => (
                      <button
                        key={op.ins}
                        type="button"
                        onClick={() => inserirTrecho(op.ins)}
                        className="rounded-lg border border-slate-300 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        {op.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    id="formula-expressao"
                    ref={inputExprRef}
                    rows={3}
                    required
                    value={expressao}
                    onChange={(e) => setExpressao(e.target.value)}
                    placeholder='Ex: (lucro_liquido / faturamento) * 100'
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-mono text-slate-900"
                  />

                  {/* Funções avançadas opcionais */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setMostrarFuncoesAvancadas((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#2952F3] cursor-pointer"
                    >
                      {mostrarFuncoesAvancadas ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      Funções avançadas (SE, Arredondar, Mínimo, Máximo)
                    </button>
                    {mostrarFuncoesAvancadas ? (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {[
                          { ins: 'SE( ; ; )', title: 'Condição: SE(a > b; valor_sim; valor_nao)' },
                          { ins: 'ROUND( ; 2)', title: 'Arredondar para 2 casas decimais' },
                          { ins: 'MIN( ; )', title: 'Menor valor entre dois ou mais números' },
                          { ins: 'MAX( ; )', title: 'Maior valor entre dois ou mais números' },
                          { ins: 'ABS( )', title: 'Valor absoluto (sem sinal negativo)' },
                        ].map((fn) => (
                          <button
                            key={fn.ins}
                            type="button"
                            title={fn.title}
                            onClick={() => inserirTrecho(fn.ins)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            {fn.ins}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Card de Resultado ao Vivo */}
                <div
                  className={`rounded-2xl border p-3.5 space-y-1 ${
                    !expressao.trim()
                      ? 'border-slate-200 bg-slate-50 text-slate-500'
                      : previa.ok
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                        : 'border-rose-200 bg-rose-50/70 text-rose-900'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                    {!expressao.trim() ? (
                      <>
                        <Info className="h-3.5 w-3.5 text-slate-400" />
                        <span>Resultado aparecerá aqui em tempo real</span>
                      </>
                    ) : previa.ok ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Prévia calculada no período atual:</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5 text-rose-600" />
                        <span>Ajuste na fórmula:</span>
                      </>
                    )}
                  </div>
                  {previa.ok ? (
                    <p className="text-2xl font-bold tabular-nums">
                      {formatarValorFormula(previa.valor, formato)}
                    </p>
                  ) : expressao.trim() ? (
                    <p className="text-xs font-medium">{previa.erro}</p>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      Dica: clique em <strong>Lucro Líquido</strong>, depois em <strong>÷ Divid.</strong>, depois em <strong>Faturamento Bruto</strong>, depois <strong>× Multip. 100</strong>.
                    </p>
                  )}
                </div>

                {usaPatrimonial && tipoGrafico !== 'nenhum' && dimensaoGrafico === 'mensal' ? (
                  <p className="text-[11px] text-amber-700 flex items-start gap-1">
                    <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>Esta fórmula usa saldo patrimonial atual, que permanece fixo ao longo dos meses no gráfico.</span>
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          {/* PASSO 3: EXIBIÇÃO NO DASHBOARD & META */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="h-5 w-5 rounded-full bg-[#2952F3] text-white text-[11px] font-bold flex items-center justify-center">
                3
              </span>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                Como exibir no Dashboard & Meta
              </h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="formula-formato" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Formato
                </label>
                <select
                  id="formula-formato"
                  value={formato}
                  onChange={(e) => setFormato(e.target.value as FormatoFormulaPersonalizada)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white"
                >
                  <option value="moeda">Moeda (R$)</option>
                  <option value="percentual">Percentual (%)</option>
                  <option value="indice">Índice (0,00)</option>
                  <option value="numero">Número</option>
                </select>
              </div>

              <div>
                <label htmlFor="formula-grafico" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Gráfico
                </label>
                <select
                  id="formula-grafico"
                  value={tipoGrafico}
                  onChange={(e) => setTipoGrafico(e.target.value as TipoGraficoFormula)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white"
                >
                  <option value="barra">Barras</option>
                  <option value="linha">Linha</option>
                  <option value="area">Área</option>
                  <option value="nenhum">Somente Card KPI</option>
                </select>
              </div>

              <div>
                <label htmlFor="formula-dimensao" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Agrupar Gráfico por
                </label>
                <select
                  id="formula-dimensao"
                  disabled={tipoGrafico === 'nenhum'}
                  value={dimensaoGrafico}
                  onChange={(e) => setDimensaoGrafico(e.target.value as DimensaoGraficoFormula)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white disabled:bg-slate-100"
                >
                  <option value="mensal">Evolução Mensal</option>
                  <option value="unidade">Por Unidade</option>
                </select>
              </div>

              <div>
                <span className="block text-[11px] font-semibold text-slate-600 mb-1">Cor</span>
                <div className="flex items-center gap-1.5 py-1.5">
                  {CORES_DISPONIVEIS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.nome}
                      onClick={() => setCor(c.hex)}
                      className={`h-6 w-6 rounded-full cursor-pointer transition ${
                        cor === c.hex ? 'ring-2 ring-offset-2 ring-slate-800 scale-110' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-1">
              <div>
                <label htmlFor="formula-meta" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Meta Opcional ({formato === 'percentual' ? '%' : formato === 'moeda' ? 'R$' : 'valor'})
                </label>
                <input
                  id="formula-meta"
                  type="number"
                  step="0.01"
                  value={metaValorStr}
                  onChange={(e) => setMetaValorStr(e.target.value)}
                  placeholder="Ex: 20"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label htmlFor="formula-meta-dir" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Critério da Meta
                </label>
                <select
                  id="formula-meta-dir"
                  value={metaDirecao}
                  onChange={(e) => setMetaDirecao(e.target.value as 'maior_melhor' | 'menor_melhor')}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="maior_melhor">Maior ou igual à meta</option>
                  <option value="menor_melhor">Menor ou igual à meta</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 pb-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={incluirNaExportacao}
                  onChange={(e) => setIncluirNaExportacao(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Incluir no CSV e PDF
              </label>
            </div>
          </div>

          <DialogFooter>
            <button
              type="submit"
              disabled={!podeSalvar || salvando}
              className="w-full sm:w-auto rounded-xl bg-[#2952F3] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40C8] disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {salvando ? 'Salvando...' : formulaEdicao ? 'Atualizar Fórmula' : 'Criar Fórmula no Dashboard'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
