import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { AlertCircle, CheckCircle2, Package } from 'lucide-react';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { COTACAO_FINAL_STATUS_LABEL, COTACAO_PDF_BIBLIOTECA_STATUS_LABEL, type CotacaoFinalPdfItem, type CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import { listarCotacaoFinalPdfs, removerCotacaoFinalPdf } from '../../utils/cotacaoFinalPdfs';
import {
  confirmarPedidoRealizadoBiblioteca,
  listarCotacaoPdfBiblioteca,
  marcarPedidoRecebidoBiblioteca,
  removerCotacaoPdfBiblioteca,
} from '../../utils/cotacaoPdfBiblioteca';
import { listarCotacoesHistorico, type CotacaoHistoricoItem } from '../../utils/cotacaoGruposHistorico';

const formatarData = (value: string) => {
  try {
    return new Date(value).toLocaleString('pt-BR');
  } catch {
    return value;
  }
};

export default function CotacaoGruposHistorico() {
  const navigate = useNavigate();
  const location = useLocation();
  const [preVisualizacoes, setPreVisualizacoes] = useState<CotacaoPdfBibliotecaItem[]>([]);
  const [cotacoesFinais, setCotacoesFinais] = useState<CotacaoFinalPdfItem[]>([]);
  const [fornecedorEmFoco, setFornecedorEmFoco] = useState('');
  const [mensagemFluxo, setMensagemFluxo] = useState('');
  const [termoPesquisa, setTermoPesquisa] = useState('');
  const [filtroAba, setFiltroAba] = useState<'realizados' | 'recebidos' | 'todos'>('realizados');
  const [cotacoesExpandidas, setCotacoesExpandidas] = useState<string[]>([]);
  const [detalheAberto, setDetalheAberto] = useState(false);
  const [cotacaoDetalhe, setCotacaoDetalhe] = useState<CotacaoHistoricoItem | null>(null);
  const [confirmandoRemocaoId, setConfirmandoRemocaoId] = useState<string | null>(null);
  const [confirmandoRemocaoModal, setConfirmandoRemocaoModal] = useState(false);

  const removerCotacao = (id: string, cotacaoPdfId?: string) => {
    removerCotacaoFinalPdf(id);
    const idLimpo = id.split('-')[0] || id;
    removerCotacaoPdfBiblioteca(id);
    removerCotacaoPdfBiblioteca(idLimpo);
    if (cotacaoPdfId) {
      removerCotacaoFinalPdf(cotacaoPdfId);
      removerCotacaoPdfBiblioteca(cotacaoPdfId);
    }
    setCotacoesFinais(listarCotacaoFinalPdfs());
    setPreVisualizacoes(listarCotacaoPdfBiblioteca());
    setConfirmandoRemocaoId(null);
    if (cotacaoDetalhe?.id === id) {
      setDetalheAberto(false);
      setCotacaoDetalhe(null);
    }
    setConfirmandoRemocaoModal(false);
  };

  const handleMarcarRecebido = (cotacao: CotacaoHistoricoItem, desfazer = false) => {
    const idAlvo = cotacao.cotacaoPdfId || cotacao.id;
    marcarPedidoRecebidoBiblioteca(idAlvo, { desfazer });
    setPreVisualizacoes([...listarCotacaoPdfBiblioteca()]);
    setMensagemFluxo(
      desfazer
        ? `Status de "${cotacao.nome}" revertido para Pedido Realizado.`
        : `Pedido de "${cotacao.nome}" marcado como Recebido com sucesso!`,
    );
  };

  const handleDesfazerPedido = (cotacao: CotacaoHistoricoItem) => {
    const idAlvo = cotacao.cotacaoPdfId || cotacao.id;
    confirmarPedidoRealizadoBiblioteca(idAlvo, { desfazer: true });
    setPreVisualizacoes([...listarCotacaoPdfBiblioteca()]);
    setMensagemFluxo(`Pedido de "${cotacao.nome}" cancelado e retornado para pendente na Pré-visualização.`);
  };

  useEffect(() => {
    setPreVisualizacoes(listarCotacaoPdfBiblioteca());
    setCotacoesFinais(listarCotacaoFinalPdfs());
  }, []);

  useEffect(() => {
    const state = (location.state as { fornecedorNome?: string; mensagemFluxo?: string } | null) || null;
    setFornecedorEmFoco(String(state?.fornecedorNome || '').trim());
    setMensagemFluxo(String(state?.mensagemFluxo || '').trim());
  }, [location.state]);

  const cotacoesHistoricas = useMemo(() => {
    const base = listarCotacoesHistorico(preVisualizacoes, cotacoesFinais);
    if (!fornecedorEmFoco) return base;

    return base.filter(
      (cotacao) =>
        String(cotacao.fornecedorNome || '').trim().toLowerCase() === fornecedorEmFoco.toLowerCase() ||
        String(cotacao.responsavelNome || '').trim().toLowerCase() === fornecedorEmFoco.toLowerCase(),
    );
  }, [cotacoesFinais, fornecedorEmFoco, preVisualizacoes]);

  const totalRealizados = useMemo(
    () => cotacoesHistoricas.filter((c) => c.status === 'pedido_realizado').length,
    [cotacoesHistoricas],
  );
  const totalRecebidos = useMemo(
    () => cotacoesHistoricas.filter((c) => c.status === 'pedido_recebido').length,
    [cotacoesHistoricas],
  );
  const totalTodos = cotacoesHistoricas.length;

  const cotacoesPorAba = useMemo(() => {
    if (filtroAba === 'realizados') {
      return cotacoesHistoricas.filter((c) => c.status === 'pedido_realizado');
    }
    if (filtroAba === 'recebidos') {
      return cotacoesHistoricas.filter((c) => c.status === 'pedido_recebido');
    }
    return cotacoesHistoricas;
  }, [cotacoesHistoricas, filtroAba]);

  const cotacoesFiltradas = useMemo(() => {
    const termo = termoPesquisa.trim().toLowerCase();
    if (!termo) return cotacoesPorAba;

    return cotacoesPorAba.filter((cotacao) => {
      const matchCabecalho =
        cotacao.nome.toLowerCase().includes(termo) ||
        cotacao.numeroCotacao.toLowerCase().includes(termo) ||
        cotacao.fornecedorNome.toLowerCase().includes(termo) ||
        cotacao.responsavelNome.toLowerCase().includes(termo) ||
        cotacao.subgrupoNome.toLowerCase().includes(termo);

      if (matchCabecalho) return true;

      return cotacao.itens.some(
        (item) =>
          item.nomeProduto.toLowerCase().includes(termo) ||
          (item.fabricante && item.fabricante.toLowerCase().includes(termo)) ||
          (item.grupo && item.grupo.toLowerCase().includes(termo)),
      );
    });
  }, [cotacoesPorAba, termoPesquisa]);

  const totalItensPedidos = useMemo(
    () => cotacoesFiltradas.reduce((acc, cotacao) => acc + cotacao.totalItens, 0),
    [cotacoesFiltradas],
  );

  const totalFornecedoresDistintos = useMemo(() => {
    const nomes = new Set(
      cotacoesFiltradas.map((c) => c.fornecedorNome || c.responsavelNome).filter(Boolean),
    );
    return nomes.size;
  }, [cotacoesFiltradas]);

  const toggleCotacaoExpandida = (id: string) => {
    setCotacoesExpandidas((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => navigate('/cotacao/pdfs')}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar
          </button>
          <div className="h-4 w-px bg-[#E5E8F0]" />
          <div>
            <h1 className="text-gray-900 text-lg font-semibold">Histórico de Cotações</h1>
            <p className="text-sm text-gray-500 mt-1">
              Consulte todas as cotações finalizadas e pedidos realizados com a relação completa de itens de cada cotação.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="grupos" />

        {mensagemFluxo ? (
          <section className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
            {mensagemFluxo}
          </section>
        ) : null}

        {fornecedorEmFoco ? (
          <section className="flex flex-col gap-3 rounded-xl border border-[#D9E2FF] bg-[#F8FAFF] p-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#3558C8]">Fornecedor em foco</p>
              <p className="mt-1 text-sm font-semibold text-gray-900">{fornecedorEmFoco}</p>
            </div>
            <button
              type="button"
              onClick={() => setFornecedorEmFoco('')}
              className="rounded-xl border border-[#C7D2FE] bg-white px-4 py-2 text-sm font-medium text-[#3558C8] transition hover:bg-[#EEF2FF] cursor-pointer"
            >
              Limpar filtro
            </button>
          </section>
        ) : null}

        {/* Métricas do Histórico */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5 shadow-xs">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Cotações no histórico</p>
            <p className="text-2xl font-bold mt-1 text-[#4169E1]">{cotacoesFiltradas.length}</p>
            <p className="text-xs text-gray-400 mt-1">Cotações com pedidos realizados / finalizadas</p>
          </div>
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5 shadow-xs">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Total de itens pedidos</p>
            <p className="text-2xl font-bold mt-1 text-emerald-600">{totalItensPedidos}</p>
            <p className="text-xs text-gray-400 mt-1">Itens consolidados nas cotações</p>
          </div>
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5 shadow-xs">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Fornecedores / Responsáveis</p>
            <p className="text-2xl font-bold mt-1 text-indigo-600">{totalFornecedoresDistintos}</p>
            <p className="text-xs text-gray-400 mt-1">Contatos vinculados aos pedidos</p>
          </div>
        </section>

        {/* Abas de Filtro de Status no Histórico */}
        <section className="bg-white border border-[#E5E8F0] rounded-xl p-2.5 flex flex-wrap items-center gap-2 shadow-xs">
          <button
            type="button"
            onClick={() => setFiltroAba('realizados')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              filtroAba === 'realizados'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Pedidos Realizados</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                filtroAba === 'realizados' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {totalRealizados}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFiltroAba('recebidos')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              filtroAba === 'recebidos'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Pedidos Recebidos</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                filtroAba === 'recebidos' ? 'bg-white/20 text-white' : 'bg-sky-50 text-sky-700'
              }`}
            >
              {totalRecebidos}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFiltroAba('todos')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              filtroAba === 'todos'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <span>Todos</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                filtroAba === 'todos' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {totalTodos}
            </span>
          </button>
        </section>

        {/* Barra de Pesquisa */}
        <section className="rounded-xl border border-[#E5E8F0] bg-white p-4 shadow-xs">
          <div>
            <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-gray-500">
              Pesquisar cotação ou item
            </label>
            <input
              type="text"
              value={termoPesquisa}
              onChange={(event) => setTermoPesquisa(event.target.value)}
              placeholder="Pesquisar por nome da cotação, número, fornecedor, responsável ou produto..."
              className="w-full rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
            />
          </div>
        </section>

        {/* Lista de Cotações */}
        {cotacoesFiltradas.length === 0 ? (
          <section className="rounded-xl border border-[#E5E8F0] bg-white p-12 text-center text-sm text-gray-500 shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-400 mb-3">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <p className="font-semibold text-gray-700">
              {filtroAba === 'realizados'
                ? 'Nenhum pedido realizado no histórico no momento'
                : filtroAba === 'recebidos'
                  ? 'Nenhum pedido recebido registrado ainda'
                  : 'Nenhuma cotação no histórico'}
            </p>
            <p className="mt-1 text-gray-500">
              {filtroAba === 'realizados'
                ? 'Quando você confirmar o pedido de uma cotação na Pré-visualização, ela aparecerá aqui para você marcar quando for recebida.'
                : filtroAba === 'recebidos'
                  ? 'Pedidos com mercadorias recebidas no estoque aparecerão nesta aba.'
                  : 'Quando você confirmar o pedido de uma cotação em Pré-visualização ou finalizar em Pedidos, a cotação aparecerá aqui.'}
            </p>
          </section>
        ) : (
          <section className="space-y-4">
            {cotacoesFiltradas.map((cotacao) => {
              const expandida = cotacoesExpandidas.includes(cotacao.id);
              const isPedidoRecebido = cotacao.status === 'pedido_recebido';
              const isPedidoRealizado = cotacao.status === 'pedido_realizado';

              return (
                <article
                  key={cotacao.id}
                  className="overflow-hidden rounded-2xl border border-[#E5E8F0] bg-white shadow-xs transition hover:border-[#C7D2FE]"
                >
                  {/* Cabeçalho da Cotação */}
                  <div className="border-b border-[#E5E8F0] bg-gradient-to-r from-white to-[#F8FAFC] px-6 py-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {cotacao.numeroCotacao ? (
                          <span className="inline-flex items-center rounded-lg bg-[#EEF2FF] px-2.5 py-1 text-xs font-bold text-[#3558C8] border border-[#C7D2FE]">
                            #{cotacao.numeroCotacao}
                          </span>
                        ) : null}
                        <h2 className="text-base font-semibold text-gray-900">{cotacao.nome}</h2>
                        {cotacao.subgrupoNome && cotacao.subgrupoNome !== cotacao.nome ? (
                          <span className="text-xs text-gray-500 bg-gray-100 rounded-md px-2 py-0.5">
                            {cotacao.subgrupoNome}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border ${
                            isPedidoRecebido
                              ? 'border-sky-300 bg-sky-50 text-sky-800'
                              : isPedidoRealizado
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {isPedidoRecebido ? (
                            <Package className="w-3.5 h-3.5 text-sky-600" />
                          ) : isPedidoRealizado ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          ) : null}
                          {COTACAO_PDF_BIBLIOTECA_STATUS_LABEL[
                            cotacao.status as keyof typeof COTACAO_PDF_BIBLIOTECA_STATUS_LABEL
                          ] ||
                            COTACAO_FINAL_STATUS_LABEL[
                              cotacao.status as keyof typeof COTACAO_FINAL_STATUS_LABEL
                            ] ||
                            cotacao.status}
                        </span>
                      </div>
                    </div>

                    {/* Resumo de Campos Chave */}
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-3 border-t border-[#F1F3F9]">
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Fornecedor / Responsável</p>
                        <p className="mt-0.5 text-sm font-semibold text-gray-800">
                          {cotacao.fornecedorNome || cotacao.responsavelNome || 'Não informado'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Data do pedido</p>
                        <p className="mt-0.5 text-sm text-gray-700">
                          {formatarData(cotacao.pedidoRealizadoEm || cotacao.createdAt)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Itens pedidos</p>
                        <p className="mt-0.5 text-sm font-semibold text-emerald-700">
                          {cotacao.totalItens} {cotacao.totalItens === 1 ? 'item' : 'itens'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Valor total</p>
                        <p className="mt-0.5 text-sm font-semibold text-[#3558C8]">
                          {cotacao.valorTotal && cotacao.valorTotal !== '-' && cotacao.valorTotal !== '0,00'
                            ? `R$ ${cotacao.valorTotal}`
                            : '-'}
                        </p>
                      </div>
                    </div>

                    {/* Barra de Ações do Card */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#F1F3F9]">
                      <button
                        type="button"
                        onClick={() => toggleCotacaoExpandida(cotacao.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D7DCEC] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-[#F8FAFC] cursor-pointer"
                      >
                        <svg
                          className={`w-3.5 h-3.5 text-gray-500 transition-transform ${expandida ? 'rotate-180' : ''}`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                        {expandida ? 'Ocultar itens' : `Ver itens (${cotacao.totalItens})`}
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        {isPedidoRecebido ? (
                          <button
                            type="button"
                            onClick={() => handleMarcarRecebido(cotacao, true)}
                            className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                            title="Reverter status para Pedido Realizado"
                          >
                            Reverter para Pedido Realizado
                          </button>
                        ) : isPedidoRealizado ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleMarcarRecebido(cotacao)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-sky-700 transition cursor-pointer"
                              aria-label={`Marcar ${cotacao.nome} como pedido recebido`}
                              title="Alterar status para Pedido Recebido"
                            >
                              <Package className="h-3.5 w-3.5" />
                              <span>Marcar Pedido Recebido</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDesfazerPedido(cotacao)}
                              className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                              title="Voltar status para pendente na Pré-visualização caso o pedido ainda não tenha sido emitido"
                            >
                              Desfazer pedido
                            </button>
                          </>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => {
                            setCotacaoDetalhe(cotacao);
                            setDetalheAberto(true);
                            setConfirmandoRemocaoModal(false);
                          }}
                          className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-3.5 py-1.5 text-xs font-semibold text-[#3558C8] transition hover:bg-[#E0E7FF] cursor-pointer"
                        >
                          Ver detalhes
                        </button>

                        {confirmandoRemocaoId === cotacao.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => removerCotacao(cotacao.id, cotacao.cotacaoPdfId)}
                              className="rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 cursor-pointer"
                            >
                              Confirmar remoção
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmandoRemocaoId(null)}
                              className="rounded-xl border border-[#D7DCEC] bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-600 transition hover:bg-[#F8FAFC] cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmandoRemocaoId(cotacao.id)}
                            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-100 cursor-pointer"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Tabela de Itens da Cotação (quando expandida) */}
                  {expandida ? (
                    <div className="p-4 sm:p-6 bg-white">
                      <div className="overflow-hidden rounded-xl border border-[#E5E8F0]">
                        <div className="grid grid-cols-[minmax(220px,2fr)_minmax(120px,1fr)_minmax(110px,1fr)_minmax(120px,1fr)_minmax(120px,1fr)] gap-px bg-[#E5E8F0]">
                          <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                            Item / Produto
                          </div>
                          <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                            Grupo / Marca
                          </div>
                          <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                            Qtd. Solicitada
                          </div>
                          <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                            Vl. Unitário
                          </div>
                          <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                            Vl. Total
                          </div>
                        </div>

                        <div className="divide-y divide-[#F1F3F9] bg-white">
                          {cotacao.itens.length > 0 ? (
                            cotacao.itens.map((item) => (
                              <div
                                key={item.id}
                                className="grid grid-cols-[minmax(220px,2fr)_minmax(120px,1fr)_minmax(110px,1fr)_minmax(120px,1fr)_minmax(120px,1fr)] gap-0 hover:bg-[#FBFBFF] transition"
                              >
                                <div className="px-4 py-3">
                                  <p className="text-sm font-semibold text-gray-900">{item.nomeProduto || '-'}</p>
                                </div>
                                <div className="px-4 py-3 text-xs text-gray-600">
                                  {item.grupo || item.fabricante || '-'}
                                </div>
                                <div className="px-4 py-3 text-sm text-gray-700">
                                  <span className="font-medium text-gray-900">{item.quantidade || '-'}</span>{' '}
                                  <span className="text-xs text-gray-500">{item.unidade || ''}</span>
                                </div>
                                <div className="px-4 py-3 text-sm font-medium text-[#3558C8]">
                                  {item.valorUnitario && item.valorUnitario !== '-'
                                    ? `R$ ${item.valorUnitario}`
                                    : '-'}
                                </div>
                                <div className="px-4 py-3 text-sm font-semibold text-gray-900">
                                  {item.valorTotal && item.valorTotal !== '-' ? `R$ ${item.valorTotal}` : '-'}
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className="px-4 py-6 text-center text-sm text-gray-500">
                              Nenhum item vinculado a esta cotação.
                            </div>
                          )}
                        </div>
                      </div>

                      {cotacao.justificativasNaoCotados && Object.keys(cotacao.justificativasNaoCotados).length > 0 && (
                        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                          <p className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                            <AlertCircle className="w-4 h-4 text-amber-600" />
                            Justificativas de itens desmarcados nesta cotação:
                          </p>
                          <div className="mt-2 space-y-1.5">
                            {Object.entries(cotacao.justificativasNaoCotados).map(([chave, motivo]) => (
                              <div key={chave} className="text-xs text-amber-950 flex items-start gap-2">
                                <span className="font-semibold">•</span>
                                <span>{motivo}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </section>
        )}

        {/* Modal de Detalhes da Cotação */}
        <Dialog
          open={detalheAberto}
          onOpenChange={(open) => {
            setDetalheAberto(open);
            if (!open) setCotacaoDetalhe(null);
          }}
        >
          <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center gap-2">
                {cotacaoDetalhe?.numeroCotacao ? (
                  <span className="inline-flex items-center rounded-lg bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-bold text-[#3558C8] border border-[#C7D2FE]">
                    #{cotacaoDetalhe.numeroCotacao}
                  </span>
                ) : null}
                <DialogTitle>{cotacaoDetalhe?.nome || 'Detalhes da cotação'}</DialogTitle>
              </div>
              <DialogDescription>
                {cotacaoDetalhe?.fornecedorNome
                  ? `Fornecedor / Responsável: ${cotacaoDetalhe.fornecedorNome}`
                  : 'Consulta detalhada da cotação e seus itens cotados.'}
              </DialogDescription>
            </DialogHeader>

            {cotacaoDetalhe ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                  <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Data do pedido</p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">
                      {formatarData(cotacaoDetalhe.pedidoRealizadoEm || cotacaoDetalhe.createdAt)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Status</p>
                    <p className="mt-1 text-sm font-semibold text-emerald-700">
                      {COTACAO_PDF_BIBLIOTECA_STATUS_LABEL[
                        cotacaoDetalhe.status as keyof typeof COTACAO_PDF_BIBLIOTECA_STATUS_LABEL
                      ] ||
                        COTACAO_FINAL_STATUS_LABEL[
                          cotacaoDetalhe.status as keyof typeof COTACAO_FINAL_STATUS_LABEL
                        ] ||
                        cotacaoDetalhe.status}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Itens pedidos</p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">{cotacaoDetalhe.totalItens} itens</p>
                  </div>
                  <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Valor total</p>
                    <p className="mt-1 text-sm font-semibold text-[#3558C8]">
                      {cotacaoDetalhe.valorTotal &&
                      cotacaoDetalhe.valorTotal !== '-' &&
                      cotacaoDetalhe.valorTotal !== '0,00'
                        ? `R$ ${cotacaoDetalhe.valorTotal}`
                        : '-'}
                    </p>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-[#E5E8F0]">
                  <div className="grid grid-cols-[minmax(200px,2fr)_minmax(120px,1fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(120px,1fr)] gap-px bg-[#E5E8F0]">
                    <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                      Item / Produto
                    </div>
                    <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                      Grupo / Marca
                    </div>
                    <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                      Qtd.
                    </div>
                    <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                      Vl. Unitário
                    </div>
                    <div className="bg-[#F8FAFF] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                      Vl. Total
                    </div>
                  </div>
                  <div className="divide-y divide-[#F1F3F9] bg-white">
                    {cotacaoDetalhe.itens.length > 0 ? (
                      cotacaoDetalhe.itens.map((item) => (
                        <div
                          key={item.id}
                          className="grid grid-cols-[minmax(200px,2fr)_minmax(120px,1fr)_minmax(100px,1fr)_minmax(120px,1fr)_minmax(120px,1fr)] gap-0"
                        >
                          <div className="px-4 py-3">
                            <p className="text-sm font-semibold text-gray-900">{item.nomeProduto || '-'}</p>
                          </div>
                          <div className="px-4 py-3 text-xs text-gray-600">
                            {item.grupo || item.fabricante || '-'}
                          </div>
                          <div className="px-4 py-3 text-sm text-gray-700">
                            {item.quantidade || '-'} {item.unidade || ''}
                          </div>
                          <div className="px-4 py-3 text-sm font-medium text-[#3558C8]">
                            {item.valorUnitario && item.valorUnitario !== '-' ? `R$ ${item.valorUnitario}` : '-'}
                          </div>
                          <div className="px-4 py-3 text-sm font-semibold text-gray-900">
                            {item.valorTotal && item.valorTotal !== '-' ? `R$ ${item.valorTotal}` : '-'}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="px-4 py-6 text-center text-sm text-gray-500">
                        Nenhum item disponível para esta cotação.
                      </div>
                    )}
                  </div>
                </div>

                {cotacaoDetalhe.justificativasNaoCotados && Object.keys(cotacaoDetalhe.justificativasNaoCotados).length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                    <p className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                      Justificativas de itens desmarcados nesta cotação:
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {Object.entries(cotacaoDetalhe.justificativasNaoCotados).map(([chave, motivo]) => (
                        <div key={chave} className="text-xs text-amber-950 flex items-start gap-2">
                          <span className="font-semibold">•</span>
                          <span>{motivo}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setDetalheAberto(false);
                  setConfirmandoRemocaoModal(false);
                }}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition cursor-pointer"
              >
                Fechar
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {cotacaoDetalhe ? (
                  <>
                    {confirmandoRemocaoModal ? (
                      <>
                        <button
                          type="button"
                          onClick={() => cotacaoDetalhe && removerCotacao(cotacaoDetalhe.id, cotacaoDetalhe.cotacaoPdfId)}
                          className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition cursor-pointer"
                        >
                          Confirmar remoção
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmandoRemocaoModal(false)}
                          className="rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-600 hover:bg-[#F8FAFC] transition cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmandoRemocaoModal(true)}
                        className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100 transition cursor-pointer"
                      >
                        Remover cotação
                      </button>
                    )}
                  </>
                ) : null}
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
