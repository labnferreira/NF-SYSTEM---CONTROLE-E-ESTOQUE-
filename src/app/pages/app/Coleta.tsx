import { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Scan,
  CheckCircle2,
  AlertTriangle,
  Clock,
  FilterX,
  Eye,
  SlidersHorizontal,
} from 'lucide-react';
import { ColetaAtendimento, FiltrosColeta } from '../../types/coleta';
import {
  obterColetas,
  filtrarColetas,
  confirmarBipagemAmostra,
} from '../../services/coletaService';
import { getSession } from '../../utils/session';
import ModalNovaColeta from '../../components/ModalNovaColeta';
import ModalConfirmarColeta from '../../components/ModalConfirmarColeta';
import ModalDetalheColeta from '../../components/ModalDetalheColeta';

type OrdenacaoColuna = 'codigo' | 'data' | 'etiquetas' | 'unidade' | 'status' | 'coletadora';
type DirecaoOrdenacao = 'asc' | 'desc';

export default function Coleta() {
  const session = getSession();
  const usuarioNome = session?.nome || 'Coletadora';
  const unidadeSessao = session?.unidadeSlug || 'MTZ';

  const [coletas, setColetas] = useState<ColetaAtendimento[]>([]);
  const [filtros, setFiltros] = useState<FiltrosColeta>({
    codigo: '',
    data: '',
    etiquetas: '',
    unidade: '',
    status: '',
    coletadora: '',
  });

  const [ordenacao, setOrdenacao] = useState<{
    coluna: OrdenacaoColuna;
    direcao: DirecaoOrdenacao;
  }>({
    coluna: 'codigo',
    direcao: 'desc',
  });

  // Modais
  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [modalConferirAberto, setModalConferirAberto] = useState(false);
  const [coletaParaConferir, setColetaParaConferir] = useState<ColetaAtendimento | null>(null);
  const [modalDetalheAberto, setModalDetalheAberto] = useState(false);
  const [coletaParaDetalhe, setColetaParaDetalhe] = useState<ColetaAtendimento | null>(null);

  // Leitor Rápido Global (Barra superior)
  const [bipRapidoTexto, setBipRapidoTexto] = useState('');
  const [bipRapidoFeedback, setBipRapidoFeedback] = useState<{
    tipo: 'sucesso' | 'erro';
    mensagem: string;
  } | null>(null);

  const carregarDados = () => {
    const dados = obterColetas();
    setColetas(dados);
  };

  useEffect(() => {
    carregarDados();

    const handleAtualizacao = () => {
      carregarDados();
    };

    window.addEventListener('labstock:coletas-atualizadas', handleAtualizacao);
    return () => {
      window.removeEventListener('labstock:coletas-atualizadas', handleAtualizacao);
    };
  }, []);

  // Filtragem e ordenação
  const coletasFiltradasEOrdenadas = useMemo(() => {
    const filtradas = filtrarColetas(coletas, filtros);

    return [...filtradas].sort((a, b) => {
      let valA: string = '';
      let valB: string = '';

      switch (ordenacao.coluna) {
        case 'codigo':
          valA = a.codigo;
          valB = b.codigo;
          break;
        case 'data':
          valA = a.data;
          valB = b.data;
          break;
        case 'etiquetas':
          valA = `${a.amostrasConfirmadas}/${a.totalAmostras}`;
          valB = `${b.amostrasConfirmadas}/${b.totalAmostras}`;
          break;
        case 'unidade':
          valA = a.unidade;
          valB = b.unidade;
          break;
        case 'status':
          valA = a.status;
          valB = b.status;
          break;
        case 'coletadora':
          valA = a.coletadora;
          valB = b.coletadora;
          break;
      }

      const cmp = valA.localeCompare(valB, 'pt-BR', { numeric: true });
      return ordenacao.direcao === 'asc' ? cmp : -cmp;
    });
  }, [coletas, filtros, ordenacao]);

  // Contadores KPIs
  const kpis = useMemo(() => {
    const total = coletas.length;
    const confirmadas = coletas.filter((c) => c.status === 'confirmado').length;
    const faltantes = coletas.filter((c) => c.status === 'faltante').length;
    const pendentes = coletas.filter((c) => c.status === 'pendente').length;
    return { total, confirmadas, faltantes, pendentes };
  }, [coletas]);

  const handleMudarOrdenacao = (coluna: OrdenacaoColuna) => {
    setOrdenacao((prev) => {
      if (prev.coluna === coluna) {
        return {
          coluna,
          direcao: prev.direcao === 'asc' ? 'desc' : 'asc',
        };
      }
      return {
        coluna,
        direcao: 'asc',
      };
    });
  };

  const handleLimparFiltros = () => {
    setFiltros({
      codigo: '',
      data: '',
      etiquetas: '',
      unidade: '',
      status: '',
      coletadora: '',
    });
  };

  const temFiltroAtivo = Object.values(filtros).some((v) => v.trim() !== '');

  const handleBipRapidoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const barcode = bipRapidoTexto.trim();
    if (!barcode) return;

    const res = confirmarBipagemAmostra(barcode, usuarioNome);
    if (res.sucesso) {
      setBipRapidoFeedback({
        tipo: 'sucesso',
        mensagem: res.mensagem,
      });
      carregarDados();
    } else {
      setBipRapidoFeedback({
        tipo: 'erro',
        mensagem: res.mensagem,
      });
    }

    setBipRapidoTexto('');
    setTimeout(() => {
      setBipRapidoFeedback(null);
    }, 4500);
  };

  const handleAbrirConferencia = (c: ColetaAtendimento) => {
    setColetaParaConferir(c);
    setModalConferirAberto(true);
  };

  const handleAbrirDetalhe = (c: ColetaAtendimento) => {
    setColetaParaDetalhe(c);
    setModalDetalheAberto(true);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Cabeçalho da Página */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Coleta & Rastreabilidade</h1>
            <span className="bg-blue-100 text-blue-800 text-xs font-semibold px-2.5 py-0.5 rounded-full">
              Dupla Bipagem
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Bipagem das etiquetas da comanda (1º bip) e conferência física de recebimento (2º bip).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModalNovoAberto(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Nova Coleta (1º Bip)
          </button>
        </div>
      </div>

      {/* Cartões KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Total Comandas
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-slate-900">{kpis.total}</span>
            <span className="text-xs text-slate-400 font-medium">Cadastradas</span>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider block flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Confirmadas
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-emerald-800">{kpis.confirmadas}</span>
            <span className="text-xs text-emerald-600 font-medium">100% Etiquetas OK</span>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-red-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-red-600 uppercase tracking-wider block flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
            Faltantes
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-red-600">{kpis.faltantes}</span>
            <span className="text-xs text-red-500 font-bold">Em Alerta Vermelho</span>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider block flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Pendentes
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-amber-700">{kpis.pendentes}</span>
            <span className="text-xs text-amber-600 font-medium">Aguardando 2º Bip</span>
          </div>
        </div>
      </div>

      {/* Leitor Rápido Global (Barra de Bipagem Rápida) */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-xl p-4 shadow-md">
        <form
          onSubmit={handleBipRapidoSubmit}
          className="flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg shrink-0">
              <Scan className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block">
                Leitor Rápido - 2ª Bipagem (Recebimento / Conferência)
              </span>
              <p className="text-[11px] text-slate-300">
                Passe o leitor de código de barras nas etiquetas físicas dos tubos e frascos recebidos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full md:w-96">
            <input
              type="text"
              value={bipRapidoTexto}
              onChange={(e) => setBipRapidoTexto(e.target.value)}
              placeholder="Bipe a etiqueta física..."
              className="w-full px-3 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition shrink-0"
            >
              Bipar
            </button>
          </div>
        </form>

        {bipRapidoFeedback && (
          <div
            className={`mt-2.5 p-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
              bipRapidoFeedback.tipo === 'sucesso'
                ? 'bg-emerald-950/80 text-emerald-200 border border-emerald-800'
                : 'bg-red-950/80 text-red-200 border border-red-800'
            }`}
          >
            {bipRapidoFeedback.tipo === 'sucesso' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{bipRapidoFeedback.mensagem}</span>
          </div>
        )}
      </div>

      {/* Tabela de Coletas com Filtros Inline abaixo dos cabeçalhos (igual à foto) */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        {/* Barra de Ações da Tabela */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-600 font-medium">
            <SlidersHorizontal className="w-4 h-4 text-slate-500" />
            <span>
              Exibindo <strong>{coletasFiltradasEOrdenadas.length}</strong> de <strong>{coletas.length}</strong> comanda(s)
            </span>
            {temFiltroAtivo && (
              <span className="text-[11px] text-blue-600 font-semibold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                Filtros ativos
              </span>
            )}
          </div>

          {temFiltroAtivo && (
            <button
              type="button"
              onClick={handleLimparFiltros}
              className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 font-semibold hover:underline"
            >
              <FilterX className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          )}
        </div>

        {/* Tabela Principal */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              {/* Linha 1: Títulos das Colunas com Ícone de Ordenação ⇅ */}
              <tr className="bg-slate-100/80 text-slate-700 text-xs font-semibold border-b border-slate-200 select-none">
                <th
                  onClick={() => handleMudarOrdenacao('codigo')}
                  className="px-4 py-3 cursor-pointer hover:bg-slate-200/70 transition w-32"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Código</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('data')}
                  className="px-4 py-3 cursor-pointer hover:bg-slate-200/70 transition w-32"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Data</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('etiquetas')}
                  className="px-4 py-3 cursor-pointer hover:bg-slate-200/70 transition"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Etiquetas</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('unidade')}
                  className="px-4 py-3 cursor-pointer hover:bg-slate-200/70 transition w-28"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Unidade</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('status')}
                  className="px-4 py-3 cursor-pointer hover:bg-slate-200/70 transition w-36"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Status</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th
                  onClick={() => handleMudarOrdenacao('coletadora')}
                  className="px-4 py-3 cursor-pointer hover:bg-slate-200/70 transition w-56"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Coletadora</span>
                    <span className="text-slate-400 font-bold">⇅</span>
                  </div>
                </th>

                <th className="px-4 py-3 text-right w-28">
                  <span>Ações</span>
                </th>
              </tr>

              {/* Linha 2: Campos de Filtro Inline Logo Abaixo do Cabeçalho */}
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-4 py-2">
                  <input
                    aria-label="Filtrar por código"
                    type="text"
                    value={filtros.codigo}
                    onChange={(e) => setFiltros((prev) => ({ ...prev, codigo: e.target.value }))}
                    placeholder="Código"
                    className="w-full px-2.5 py-1.5 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-4 py-2">
                  <input
                    aria-label="Filtrar por data"
                    type="text"
                    value={filtros.data}
                    onChange={(e) => setFiltros((prev) => ({ ...prev, data: e.target.value }))}
                    placeholder="Data"
                    className="w-full px-2.5 py-1.5 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-4 py-2">
                  <input
                    aria-label="Filtrar por etiquetas"
                    type="text"
                    value={filtros.etiquetas}
                    onChange={(e) => setFiltros((prev) => ({ ...prev, etiquetas: e.target.value }))}
                    placeholder="Etiquetas / Código de barras"
                    className="w-full px-2.5 py-1.5 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-4 py-2">
                  <input
                    aria-label="Filtrar por unidade"
                    type="text"
                    value={filtros.unidade}
                    onChange={(e) => setFiltros((prev) => ({ ...prev, unidade: e.target.value }))}
                    placeholder="Unidade"
                    className="w-full px-2.5 py-1.5 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-4 py-2">
                  <input
                    aria-label="Filtrar por status"
                    type="text"
                    value={filtros.status}
                    onChange={(e) => setFiltros((prev) => ({ ...prev, status: e.target.value }))}
                    placeholder="Status"
                    className="w-full px-2.5 py-1.5 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-4 py-2">
                  <input
                    aria-label="Filtrar por coletadora"
                    type="text"
                    value={filtros.coletadora}
                    onChange={(e) => setFiltros((prev) => ({ ...prev, coletadora: e.target.value }))}
                    placeholder="Coletadora"
                    className="w-full px-2.5 py-1.5 text-xs font-normal bg-white border border-slate-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </th>

                <th className="px-4 py-2 text-right" />
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-xs">
              {coletasFiltradasEOrdenadas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    <Scan className="w-9 h-9 mx-auto text-slate-300 mb-2" />
                    <p className="font-semibold text-slate-600">Nenhum registro de coleta no momento.</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Clique no botão &quot;Nova Coleta (1º Bip)&quot; para registrar a comanda e bipar as etiquetas.
                    </p>
                  </td>
                </tr>
              ) : (
                coletasFiltradasEOrdenadas.map((item) => {
                  const isLinhaDestaqueVermelho = item.status === 'faltante';

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/80 transition ${
                        isLinhaDestaqueVermelho ? 'bg-red-50/40 text-red-600 font-bold' : 'text-slate-800'
                      }`}
                    >
                      {/* Código */}
                      <td className="px-4 py-3 whitespace-nowrap font-mono">
                        <span className={isLinhaDestaqueVermelho ? 'text-red-600 font-bold' : 'font-medium'}>
                          {item.codigo}
                        </span>
                      </td>

                      {/* Data */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={isLinhaDestaqueVermelho ? 'text-red-600 font-bold' : ''}>
                          {item.data}
                        </span>
                      </td>

                      {/* Etiquetas */}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={
                              isLinhaDestaqueVermelho
                                ? 'text-red-600 font-bold'
                                : 'font-semibold text-slate-800'
                            }
                          >
                            ({item.amostrasConfirmadas}/{item.totalAmostras} etiquetas)
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {item.amostras.map((a) => a.codigoBarrasEtiqueta).join(', ')}
                          </span>
                        </div>
                      </td>

                      {/* Unidade */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            isLinhaDestaqueVermelho ? 'text-red-600 font-bold' : 'text-slate-700'
                          }`}
                        >
                          {item.unidade}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                            item.status === 'confirmado'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'faltante'
                              ? 'bg-red-100 text-red-600 font-bold'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {item.status === 'confirmado'
                            ? 'Confirmado'
                            : item.status === 'faltante'
                            ? 'Faltante'
                            : 'Pendente'}
                        </span>
                      </td>

                      {/* Coletadora */}
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className={isLinhaDestaqueVermelho ? 'text-red-600 font-bold' : 'font-medium'}>
                            {item.coletadora || 'Não informado'}
                          </span>
                          {item.conferente && item.conferente !== item.coletadora && (
                            <span className="text-[10px] text-slate-400">
                              Conf.: {item.conferente}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleAbrirConferencia(item)}
                            title="2ª Bipagem / Conferir Amostras"
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold transition flex items-center gap-1 shadow-2xs"
                          >
                            <Scan className="w-3 h-3" />
                            Conferir
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAbrirDetalhe(item)}
                            title="Ver detalhes da comanda"
                            className="p-1 hover:bg-slate-200 text-slate-600 rounded transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modais */}
      <ModalNovaColeta
        aberto={modalNovoAberto}
        aoFechar={() => setModalNovoAberto(false)}
        aoSucesso={(cod) => {
          carregarDados();
          setBipRapidoFeedback({
            tipo: 'sucesso',
            mensagem: `Comanda ${cod} registrada com sucesso! Realize agora a 2ª confirmação física das etiquetas.`,
          });
        }}
        usuarioLogadoNome={usuarioNome}
        unidadePadrao={unidadeSessao}
      />

      <ModalConfirmarColeta
        aberto={modalConferirAberto}
        coletaInicial={coletaParaConferir}
        aoFechar={() => {
          setModalConferirAberto(false);
          setColetaParaConferir(null);
        }}
        aoAtualizar={() => {
          carregarDados();
        }}
        usuarioLogadoNome={usuarioNome}
      />

      <ModalDetalheColeta
        aberto={modalDetalheAberto}
        coleta={coletaParaDetalhe}
        aoFechar={() => {
          setModalDetalheAberto(false);
          setColetaParaDetalhe(null);
        }}
        aoAbrirConferencia={(c) => {
          setColetaParaConferir(c);
          setModalConferirAberto(true);
        }}
      />
    </div>
  );
}
