import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Filter,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  FinanceiroCatalogos,
  FinanceiroDespesa,
  FinanceiroDespesaPayload,
  financeiroCriarDespesa,
  financeiroListarDespesas,
} from '../utils/financeiroApi';
import {
  DespesaImportadaItem,
  processarPlanilhaDespesas,
} from '../utils/planilhaDespesasParser';
import { normalizarTexto } from '../utils/planilhaFaturamentoParser';
import { normalizarNomeUnidade } from '../utils/unidadesOficiais';
import { formatarErro } from '../utils/formatarErro';

export interface LinhaPlanilhaImportavel extends DespesaImportadaItem {
  selecionada: boolean;
  possivelDuplicada: boolean;
  statusEnvio?: 'pendente' | 'salva' | 'erro';
  erroEnvio?: string;
}

interface ModalImportarPlanilhaDespesasProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: File | null;
  unidadesOptions: string[];
  catalogos: FinanceiroCatalogos;
  onImportSuccess: (info: {
    sucesso: number;
    erros: string[];
    totalValor: number;
  }) => void;
}

const ITEMS_PER_PAGE = 50;

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const gerarAssinaturaDespesa = (
  dataTransacao?: string | null,
  valor?: number | null,
  descricao?: string | null,
) => {
  const dataNorm = String(dataTransacao || '').slice(0, 10);
  const valorCentavos = Number.isFinite(Number(valor)) ? Math.round(Number(valor) * 100) : 0;
  const descNorm = normalizarTexto(String(descricao || ''));
  return `${dataNorm}|${valorCentavos}|${descNorm}`;
};

const toCompetenciaApi = (value?: string | null) => {
  const text = String(value || '').trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (/^\d{4}-\d{2}$/.test(text)) return `${text}-01`;
  return null;
};

const readFileAsArrayBuffer = async (file: File): Promise<ArrayBuffer> => {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error || new Error('Falha ao ler o arquivo.'));
    reader.readAsArrayBuffer(file);
  });
};

export default function ModalImportarPlanilhaDespesas({
  open,
  onOpenChange,
  file,
  unidadesOptions,
  catalogos,
  onImportSuccess,
}: ModalImportarPlanilhaDespesasProps) {
  const [linhas, setLinhas] = useState<LinhaPlanilhaImportavel[]>([]);
  const [lendoArquivo, setLendoArquivo] = useState(false);
  const [erroLeitura, setErroLeitura] = useState<string | null>(null);
  const [formatoDetectado, setFormatoDetectado] = useState<'matriz_semestral' | 'tabela_padrao' | null>(null);

  const [busca, setBusca] = useState('');
  const [filtroCompetencia, setFiltroCompetencia] = useState('');
  const [filtroUnidade, setFiltroUnidade] = useState('');
  const [filtroPagamento, setFiltroPagamento] = useState<'todos' | 'pagas' | 'em_aberto'>('todos');
  const [pagina, setPagina] = useState(1);

  const [salvando, setSalvando] = useState(false);
  const [progresso, setProgresso] = useState<{ atual: number; total: number }>({ atual: 0, total: 0 });
  const [resumoResultado, setResumoResultado] = useState<{
    sucesso: number;
    erros: string[];
  } | null>(null);

  useEffect(() => {
    if (!open || !file) {
      return;
    }

    let cancelado = false;

    const carregarPlanilha = async () => {
      setLendoArquivo(true);
      setErroLeitura(null);
      setResumoResultado(null);
      setBusca('');
      setFiltroCompetencia('');
      setFiltroUnidade('');
      setFiltroPagamento('todos');
      setPagina(1);

      try {
        const buffer = await readFileAsArrayBuffer(file);
        const resultado = processarPlanilhaDespesas(buffer, unidadesOptions);

        let assinaturasExistentes = new Set<string>();
        try {
          if (typeof financeiroListarDespesas === 'function') {
            const existentes: FinanceiroDespesa[] = await financeiroListarDespesas();
            if (Array.isArray(existentes)) {
              assinaturasExistentes = new Set(
                existentes.map((d) =>
                  gerarAssinaturaDespesa(d.data_transacao, d.valor, d.descricao),
                ),
              );
            }
          }
        } catch {
          // Segue sem bloquear caso não seja possível consultar duplicidades
        }

        if (cancelado) return;

        const linhasMapeadas: LinhaPlanilhaImportavel[] = resultado.todasDespesas.map((item) => {
          const assinatura = gerarAssinaturaDespesa(
            item.data_transacao,
            item.valor,
            item.descricao,
          );
          const possivelDuplicada = assinaturasExistentes.has(assinatura);
          return {
            ...item,
            selecionada: !possivelDuplicada,
            possivelDuplicada,
            statusEnvio: 'pendente',
          };
        });

        setFormatoDetectado(resultado.formatoDetectado);
        setLinhas(linhasMapeadas);

        if (linhasMapeadas.length === 0) {
          setErroLeitura(
            'Nenhuma linha de despesa com valor positivo foi identificada nessa planilha. Verifique se há colunas como Data de transação e Valor.',
          );
        }
      } catch (err) {
        if (!cancelado) {
          setErroLeitura(formatarErro(err));
          setLinhas([]);
        }
      } finally {
        if (!cancelado) {
          setLendoArquivo(false);
        }
      }
    };

    void carregarPlanilha();

    return () => {
      cancelado = true;
    };
  }, [open, file, unidadesOptions]);

  const competenciasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    linhas.forEach((l) => {
      if (l.competencia) set.add(String(l.competencia).slice(0, 7));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [linhas]);

  const unidadesNaPlanilha = useMemo(() => {
    const set = new Set<string>();
    linhas.forEach((l) => {
      if (l.unidade) set.add(l.unidade);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [linhas]);

  const linhasFiltradas = useMemo(() => {
    const termo = normalizarTexto(busca);
    return linhas.filter((item) => {
      if (filtroCompetencia && String(item.competencia || '').slice(0, 7) !== filtroCompetencia) {
        return false;
      }
      if (filtroUnidade && normalizarTexto(item.unidade) !== normalizarTexto(filtroUnidade)) {
        return false;
      }
      if (filtroPagamento === 'pagas' && !String(item.data_pagamento || '').trim()) {
        return false;
      }
      if (filtroPagamento === 'em_aberto' && String(item.data_pagamento || '').trim()) {
        return false;
      }
      if (termo) {
        const alvo = normalizarTexto(
          `${item.linhaPlanilha || ''} ${item.descricao} ${item.tipo} ${item.custo || ''} ${item.fonte_financeira || ''} ${item.forma_pagamento || ''} ${item.unidade}`,
        );
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });
  }, [linhas, busca, filtroCompetencia, filtroUnidade, filtroPagamento]);

  const totalPaginas = Math.max(1, Math.ceil(linhasFiltradas.length / ITEMS_PER_PAGE));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const linhasPaginadas = useMemo(() => {
    const inicio = (paginaSegura - 1) * ITEMS_PER_PAGE;
    return linhasFiltradas.slice(inicio, inicio + ITEMS_PER_PAGE);
  }, [linhasFiltradas, paginaSegura]);

  const linhasSelecionadas = useMemo(
    () => linhas.filter((l) => l.selecionada && l.statusEnvio !== 'salva'),
    [linhas],
  );

  const valorTotalSelecionado = useMemo(
    () => linhasSelecionadas.reduce((acc, item) => acc + (Number(item.valor) || 0), 0),
    [linhasSelecionadas],
  );

  const totalDuplicadas = useMemo(
    () => linhas.filter((l) => l.possivelDuplicada).length,
    [linhas],
  );

  const todasFiltradasSelecionadas =
    linhasFiltradas.length > 0 &&
    linhasFiltradas.every((l) => l.selecionada || l.statusEnvio === 'salva');

  const alternarSelecaoLinha = (idTemporario: string) => {
    setLinhas((prev) =>
      prev.map((item) =>
        item.idTemporario === idTemporario && item.statusEnvio !== 'salva'
          ? { ...item, selecionada: !item.selecionada }
          : item,
      ),
    );
  };

  const alternarSelecaoFiltradas = () => {
    const idsFiltrados = new Set(linhasFiltradas.map((l) => l.idTemporario));
    const marcar = !todasFiltradasSelecionadas;
    setLinhas((prev) =>
      prev.map((item) =>
        idsFiltrados.has(item.idTemporario) && item.statusEnvio !== 'salva'
          ? { ...item, selecionada: marcar }
          : item,
      ),
    );
  };

  const desmarcarDuplicadas = () => {
    setLinhas((prev) =>
      prev.map((item) =>
        item.possivelDuplicada && item.statusEnvio !== 'salva'
          ? { ...item, selecionada: false }
          : item,
      ),
    );
  };

  const atualizarCampoLinha = (
    idTemporario: string,
    campo: keyof DespesaImportadaItem,
    valor: string | number,
  ) => {
    setLinhas((prev) =>
      prev.map((item) =>
        item.idTemporario === idTemporario ? { ...item, [campo]: valor } : item,
      ),
    );
  };

  const cadastrarMarcadas = async () => {
    const pendentes = linhas.filter((l) => l.selecionada && l.statusEnvio !== 'salva');
    if (pendentes.length === 0 || salvando) return;

    setSalvando(true);
    setResumoResultado(null);
    setProgresso({ atual: 0, total: pendentes.length });

    let sucesso = 0;
    let valorSalvo = 0;
    const erros: string[] = [];
    const resultadosPorId = new Map<string, { status: 'salva' | 'erro'; erro?: string }>();

    const chunkSize = 3;
    for (let i = 0; i < pendentes.length; i += chunkSize) {
      const chunk = pendentes.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (item) => {
          const payload: FinanceiroDespesaPayload = {
            data_transacao: item.data_transacao || null,
            custo: item.custo?.trim() || null,
            fonte_financeira: item.fonte_financeira?.trim() || null,
            unidade: item.unidade?.trim()
              ? normalizarNomeUnidade(
                  item.unidade,
                  item.descricao,
                  item.unidade,
                  unidadesOptions,
                )
              : null,
            tipo: item.tipo?.trim() || null,
            descricao: item.descricao?.trim() || null,
            valor: Number.isFinite(Number(item.valor)) ? Number(item.valor) : null,
            competencia: toCompetenciaApi(item.competencia),
            vencimento: item.vencimento?.trim() || null,
            data_pagamento: item.data_pagamento?.trim() || null,
            forma_pagamento: item.forma_pagamento?.trim() || null,
          };

          try {
            await financeiroCriarDespesa(payload);
            sucesso += 1;
            valorSalvo += Number(item.valor) || 0;
            resultadosPorId.set(item.idTemporario, { status: 'salva' });
          } catch (err) {
            const msg = formatarErro(err);
            erros.push(
              `Linha ${item.linhaPlanilha || item.idTemporario} (${item.descricao}): ${msg}`,
            );
            resultadosPorId.set(item.idTemporario, { status: 'erro', erro: msg });
          }
        }),
      );
      setProgresso({ atual: Math.min(i + chunkSize, pendentes.length), total: pendentes.length });
    }

    setLinhas((prev) =>
      prev.map((item) => {
        const res = resultadosPorId.get(item.idTemporario);
        if (!res) return item;
        if (res.status === 'salva') {
          return {
            ...item,
            selecionada: false,
            statusEnvio: 'salva',
            erroEnvio: undefined,
          };
        }
        return {
          ...item,
          statusEnvio: 'erro',
          erroEnvio: res.erro,
        };
      }),
    );

    setResumoResultado({ sucesso, erros });
    setSalvando(false);

    if (sucesso > 0) {
      onImportSuccess({ sucesso, erros, totalValor: valorSalvo });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (salvando && !nextOpen) return;
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-[95vw] w-full max-w-7xl max-h-[92vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-zinc-200 bg-zinc-50/70">
          <div className="flex items-start gap-3 pr-8">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-lg font-bold text-zinc-900">
                Importar Despesas da Planilha
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500 mt-0.5 truncate">
                {file ? `${file.name} • ` : ''}
                {formatoDetectado === 'tabela_padrao'
                  ? 'Formato tabular completo detectado (leitura linha a linha)'
                  : formatoDetectado === 'matriz_semestral'
                    ? 'Formato matriz semestral detectado'
                    : 'Lendo estrutura da planilha...'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {lendoArquivo ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-500">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
              <p className="text-sm font-medium">Lendo linhas e colunas da planilha...</p>
            </div>
          ) : erroLeitura ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {erroLeitura}
            </div>
          ) : (
            <>
              {/* Barra de resumo e resultado */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
                  <div className="text-[11px] font-medium text-zinc-500">Linhas lidas</div>
                  <div className="text-lg font-bold text-zinc-900">{linhas.length}</div>
                  {totalDuplicadas > 0 && (
                    <div className="text-[11px] text-amber-700 mt-0.5">
                      {totalDuplicadas} já encontrada(s) no sistema
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
                  <div className="text-[11px] font-medium text-indigo-700">Marcadas para cadastrar</div>
                  <div className="text-lg font-bold text-indigo-950">{linhasSelecionadas.length}</div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                  <div className="text-[11px] font-medium text-emerald-700">Total das marcadas</div>
                  <div className="text-lg font-bold text-emerald-900">
                    R$ {currencyFormatter.format(valorTotalSelecionado)}
                  </div>
                </div>
              </div>

              {resumoResultado && (
                <div
                  className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                    resumoResultado.erros.length > 0
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    {resumoResultado.erros.length > 0 ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>
                      {resumoResultado.sucesso} despesa(s) cadastrada(s) com sucesso
                      {resumoResultado.erros.length > 0
                        ? ` • ${resumoResultado.erros.length} falha(s)`
                        : '.'}
                    </span>
                  </div>
                  {resumoResultado.erros.length > 0 && (
                    <ul className="list-disc pl-5 space-y-0.5 max-h-24 overflow-y-auto">
                      {resumoResultado.erros.slice(0, 10).map((errMsg, idx) => (
                        <li key={idx}>{errMsg}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Filtros rápidos */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={busca}
                      onChange={(e) => {
                        setBusca(e.target.value);
                        setPagina(1);
                      }}
                      placeholder="Buscar por descrição, tipo, forma de pagamento, linha..."
                      className="w-full rounded-lg border border-zinc-300 bg-white pl-9 pr-3 py-1.5 text-xs text-zinc-900"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-zinc-500" />
                    <select
                      aria-label="Filtrar por competência"
                      value={filtroCompetencia}
                      onChange={(e) => {
                        setFiltroCompetencia(e.target.value);
                        setPagina(1);
                      }}
                      className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800"
                    >
                      <option value="">Todas competências</option>
                      {competenciasDisponiveis.map((comp) => (
                        <option key={comp} value={comp}>
                          {comp.split('-').reverse().join('/')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <select
                    aria-label="Filtrar por unidade"
                    value={filtroUnidade}
                    onChange={(e) => {
                      setFiltroUnidade(e.target.value);
                      setPagina(1);
                    }}
                    className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800"
                  >
                    <option value="">Todas unidades</option>
                    {unidadesNaPlanilha.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar por status de pagamento"
                    value={filtroPagamento}
                    onChange={(e) => {
                      setFiltroPagamento(e.target.value as 'todos' | 'pagas' | 'em_aberto');
                      setPagina(1);
                    }}
                    className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800"
                  >
                    <option value="todos">Todos os pagamentos</option>
                    <option value="pagas">Somente pagas</option>
                    <option value="em_aberto">Sem data de pagamento</option>
                  </select>

                  {totalDuplicadas > 0 && (
                    <button
                      type="button"
                      onClick={desmarcarDuplicadas}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Desmarcar já cadastradas ({totalDuplicadas})</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>
                    Exibindo {linhasPaginadas.length} de {linhasFiltradas.length} linha(s) filtrada(s)
                  </span>
                  {totalPaginas > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={paginaSegura <= 1}
                        onClick={() => setPagina((p) => Math.max(1, p - 1))}
                        className="p-1 rounded border border-zinc-300 bg-white disabled:opacity-40 cursor-pointer"
                        aria-label="Página anterior"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-semibold text-zinc-700">
                        Página {paginaSegura} de {totalPaginas}
                      </span>
                      <button
                        type="button"
                        disabled={paginaSegura >= totalPaginas}
                        onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                        className="p-1 rounded border border-zinc-300 bg-white disabled:opacity-40 cursor-pointer"
                        aria-label="Próxima página"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Datalists compartilhados para edição rápida */}
              <datalist id="planilha-unidades-list">
                {unidadesOptions.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              <datalist id="planilha-tipos-list">
                {(catalogos?.tipo || []).map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
              <datalist id="planilha-custos-list">
                {(catalogos?.custo || []).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <datalist id="planilha-fontes-list">
                {(catalogos?.fonte_financeira || []).map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
              <datalist id="planilha-formas-list">
                {(catalogos?.forma_pagamento || []).map((fp) => (
                  <option key={fp} value={fp} />
                ))}
              </datalist>

              {/* Tabela linha a linha editável */}
              <div className="rounded-xl border border-zinc-200 overflow-x-auto bg-white">
                <table className="w-full text-xs text-left border-collapse min-w-[1180px]">
                  <thead className="bg-zinc-100 text-zinc-700 border-b border-zinc-200">
                    <tr>
                      <th className="p-2.5 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={todasFiltradasSelecionadas}
                          onChange={alternarSelecaoFiltradas}
                          aria-label="Selecionar todas as linhas filtradas"
                          className="h-4 w-4 rounded border-zinc-300 text-indigo-600 cursor-pointer"
                        />
                      </th>
                      <th className="p-2.5 font-semibold w-16">Linha</th>
                      <th className="p-2.5 font-semibold w-32">Data</th>
                      <th className="p-2.5 font-semibold w-28">Competência</th>
                      <th className="p-2.5 font-semibold w-32">Unidade</th>
                      <th className="p-2.5 font-semibold w-36">Tipo</th>
                      <th className="p-2.5 font-semibold w-28">Custo</th>
                      <th className="p-2.5 font-semibold w-28">Fonte</th>
                      <th className="p-2.5 font-semibold w-32">Forma Pgto</th>
                      <th className="p-2.5 font-semibold min-w-[220px]">Descrição</th>
                      <th className="p-2.5 font-semibold w-28">Valor (R$)</th>
                      <th className="p-2.5 font-semibold w-32">Vencimento</th>
                      <th className="p-2.5 font-semibold w-32">Pagamento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {linhasPaginadas.map((item) => {
                      const isSalva = item.statusEnvio === 'salva';
                      const isErro = item.statusEnvio === 'erro';
                      return (
                        <tr
                          key={item.idTemporario}
                          className={
                            isSalva
                              ? 'bg-emerald-50/70'
                              : isErro
                                ? 'bg-red-50/70'
                                : item.selecionada
                                  ? 'bg-indigo-50/30 hover:bg-indigo-50/60'
                                  : 'bg-white hover:bg-zinc-50 opacity-75'
                          }
                        >
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={item.selecionada}
                              disabled={isSalva || salvando}
                              onChange={() => alternarSelecaoLinha(item.idTemporario)}
                              aria-label={`Selecionar linha ${item.linhaPlanilha || item.idTemporario}`}
                              className="h-4 w-4 rounded border-zinc-300 text-indigo-600 cursor-pointer"
                            />
                          </td>
                          <td className="p-2 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                            <div>L.{item.linhaPlanilha || '-'}</div>
                            {isSalva && (
                              <span className="inline-block text-[10px] font-sans font-semibold text-emerald-700">
                                Salva
                              </span>
                            )}
                            {!isSalva && item.possivelDuplicada && (
                              <span
                                className="inline-block text-[10px] font-sans font-semibold text-amber-700"
                                title="Já existe despesa semelhante cadastrada no sistema"
                              >
                                Já lançada
                              </span>
                            )}
                            {isErro && (
                              <span
                                className="inline-block text-[10px] font-sans font-semibold text-red-700"
                                title={item.erroEnvio}
                              >
                                Erro
                              </span>
                            )}
                          </td>
                          <td className="p-1.5">
                            <input
                              type="date"
                              disabled={isSalva || salvando}
                              value={item.data_transacao || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'data_transacao', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="month"
                              disabled={isSalva || salvando}
                              value={String(item.competencia || '').slice(0, 7)}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'competencia', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              list="planilha-unidades-list"
                              disabled={isSalva || salvando}
                              value={item.unidade || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'unidade', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              list="planilha-tipos-list"
                              disabled={isSalva || salvando}
                              value={item.tipo || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'tipo', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              list="planilha-custos-list"
                              disabled={isSalva || salvando}
                              value={item.custo || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'custo', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              list="planilha-fontes-list"
                              disabled={isSalva || salvando}
                              value={item.fonte_financeira || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'fonte_financeira', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              list="planilha-formas-list"
                              disabled={isSalva || salvando}
                              value={item.forma_pagamento || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'forma_pagamento', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              disabled={isSalva || salvando}
                              value={item.descricao || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'descricao', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-2 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              disabled={isSalva || salvando}
                              value={Number.isFinite(Number(item.valor)) ? item.valor : ''}
                              onChange={(e) =>
                                atualizarCampoLinha(
                                  item.idTemporario,
                                  'valor',
                                  parseFloat(e.target.value) || 0,
                                )
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px] font-semibold text-right"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="date"
                              disabled={isSalva || salvando}
                              value={item.vencimento || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'vencimento', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="date"
                              disabled={isSalva || salvando}
                              value={item.data_pagamento || ''}
                              onChange={(e) =>
                                atualizarCampoLinha(item.idTemporario, 'data_pagamento', e.target.value)
                              }
                              className="w-full rounded border border-zinc-200 bg-white px-1.5 py-1 text-[11px]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {linhasPaginadas.length === 0 && (
                      <tr>
                        <td colSpan={13} className="p-8 text-center text-zinc-400">
                          Nenhuma linha encontrada com os filtros atuais.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Rodapé com barra de progresso e botão único de confirmação */}
        <div className="px-6 py-4 border-t border-zinc-200 bg-zinc-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-zinc-600 flex-1">
            {salvando ? (
              <div className="space-y-1.5">
                <div className="font-semibold text-indigo-700">
                  Cadastrando despesas: {progresso.atual} de {progresso.total}...
                </div>
                <div className="w-full max-w-md bg-zinc-200 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-indigo-600 h-2 transition-all duration-200"
                    style={{
                      width: `${progresso.total > 0 ? Math.round((progresso.atual / progresso.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <span>
                Revise ou desmarque linhas antes de confirmar. Cada linha marcada será salva como uma despesa individual.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={salvando || lendoArquivo || linhasSelecionadas.length === 0}
            onClick={cadastrarMarcadas}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition shadow-xs cursor-pointer shrink-0"
          >
            {salvando ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Cadastrando...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Cadastrar {linhasSelecionadas.length} despesa(s) marcada(s)</span>
              </>
            )}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
