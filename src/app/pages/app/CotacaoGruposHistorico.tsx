import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { COTACAO_FINAL_STATUS_LABEL, type CotacaoFinalPdfItem, type CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import { listarCotacaoFinalPdfs, removerCotacaoFinalPdf } from '../../utils/cotacaoFinalPdfs';
import { listarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';
import { listarCotacoesFinaisPorGrupo } from '../../utils/cotacaoGruposHistorico';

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
  const [gruposMinimizados, setGruposMinimizados] = useState<string[]>([]);
  const [detalheAberto, setDetalheAberto] = useState(false);
  const [cotacaoDetalhe, setCotacaoDetalhe] = useState<CotacaoFinalPdfItem | null>(null);
  const [confirmandoRemocaoId, setConfirmandoRemocaoId] = useState<string | null>(null);
  const [confirmandoRemocaoModal, setConfirmandoRemocaoModal] = useState(false);

  const removerCotacao = (id: string) => {
    removerCotacaoFinalPdf(id);
    setCotacoesFinais(listarCotacaoFinalPdfs());
    setConfirmandoRemocaoId(null);
    if (cotacaoDetalhe?.id === id) {
      setDetalheAberto(false);
      setCotacaoDetalhe(null);
    }
    setConfirmandoRemocaoModal(false);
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

  const grupos = useMemo(() => {
    const gruposBase = listarCotacoesFinaisPorGrupo(preVisualizacoes, cotacoesFinais);
    if (!fornecedorEmFoco) return gruposBase;

    return gruposBase
      .map((grupo) => ({
        ...grupo,
        cotacoes: grupo.cotacoes.filter(
          (cotacao) => String(cotacao.fornecedorNome || '').trim().toLowerCase() === fornecedorEmFoco.toLowerCase(),
        ),
      }))
      .filter((grupo) => grupo.cotacoes.length > 0);
  }, [cotacoesFinais, fornecedorEmFoco, preVisualizacoes]);

  const gruposFiltrados = useMemo(() => {
    const termo = termoPesquisa.trim().toLowerCase();
    if (!termo) return grupos;

    return grupos.filter((grupo) => {
      const grupoMatch =
        grupo.grupoNome.toLowerCase().includes(termo) ||
        grupo.subgrupoNome.toLowerCase().includes(termo);

      if (grupoMatch) return true;

      return grupo.cotacoes.some(
        (cotacao) =>
          cotacao.nome.toLowerCase().includes(termo) ||
          cotacao.fornecedorNome.toLowerCase().includes(termo),
      );
    });
  }, [grupos, termoPesquisa]);

  const totalCotacoes = useMemo(() => gruposFiltrados.reduce((acc, grupo) => acc + grupo.cotacoes.length, 0), [gruposFiltrados]);

  const todosGruposMinimizados = gruposFiltrados.length > 0 && gruposFiltrados.every((grupo) => gruposMinimizados.includes(grupo.grupoId));

  const toggleGrupoMinimizado = (grupoId: string) => {
    setGruposMinimizados((current) =>
      current.includes(grupoId) ? current.filter((id) => id !== grupoId) : [...current, grupoId],
    );
  };

  const handleAlternarTodosGrupos = () => {
    if (todosGruposMinimizados) {
      setGruposMinimizados((current) => current.filter((id) => !gruposFiltrados.some((grupo) => grupo.grupoId === id)));
      return;
    }

    setGruposMinimizados((current) => Array.from(new Set([...current, ...gruposFiltrados.map((grupo) => grupo.grupoId)])));
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => navigate('/cotacao/final')}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar
          </button>
          <div className="h-4 w-px bg-[#E5E8F0]" />
          <div>
            <h1 className="text-gray-900 text-lg font-semibold">Histórico</h1>
            <p className="text-sm text-gray-500 mt-1">
              Consulte todos os grupos cadastrados com o histórico das cotações finalizadas e já associadas.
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
              className="rounded-xl border border-[#C7D2FE] bg-white px-4 py-2 text-sm font-medium text-[#3558C8] transition hover:bg-[#EEF2FF]"
            >
              Limpar filtro
            </button>
          </section>
        ) : null}

        <section className="flex flex-col gap-3 rounded-xl border border-[#E5E8F0] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex-1">
            <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-gray-500">Pesquisar</label>
            <input
              type="text"
              value={termoPesquisa}
              onChange={(event) => setTermoPesquisa(event.target.value)}
              placeholder="Pesquisar por grupo, subgrupo, cotação ou fornecedor"
              className="w-full rounded-xl border border-[#D7DCEC] bg-white px-4 py-3 text-sm text-gray-700 outline-none transition focus:border-[#4169E1] focus:ring-2 focus:ring-[#DCE6FF]"
            />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              onClick={handleAlternarTodosGrupos}
              disabled={gruposFiltrados.length === 0}
              className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-3 text-sm font-medium text-[#3558C8] transition hover:bg-[#E0E7FF] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {todosGruposMinimizados ? 'Ampliar grupos' : 'Minimizar grupos'}
            </button>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Grupos com histórico</p>
            <p className="text-2xl font-bold mt-1 text-[#4169E1]">{gruposFiltrados.length}</p>
          </div>
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Cotações finalizadas</p>
            <p className="text-2xl font-bold mt-1 text-emerald-600">{totalCotacoes}</p>
          </div>
          <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Navegação</p>
            <p className="text-sm font-medium mt-2 text-gray-700">Abra os detalhes de cada cotação direto pela lista.</p>
          </div>
        </section>

        {gruposFiltrados.length === 0 ? (
          <section className="rounded-xl border border-[#E5E8F0] bg-white p-8 text-sm text-gray-500">
            Nenhum grupo encontrado com os filtros atuais.
          </section>
        ) : (
          <section className="grid grid-cols-1 gap-4">
            {gruposFiltrados.map((grupo) => {
              const grupoMinimizado = gruposMinimizados.includes(grupo.grupoId);

              return (
              <article key={grupo.grupoId} className="overflow-hidden rounded-2xl border border-[#E5E8F0] bg-white">
                <div className="border-b border-[#E5E8F0] px-6 py-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-gray-900">{grupo.grupoNome}</h2>
                      <p className="mt-1 text-sm text-gray-500">
                        {grupo.cotacoes.length} cotação(ões) finalizada(s) no {grupo.subgrupoNome}.
                      </p>
                    </div>
                    <span className="inline-flex items-center rounded-full border border-[#D9E2FF] bg-[#F8FAFF] px-3 py-1 text-xs font-medium text-[#3558C8]">
                      Grupo cadastrado
                    </span>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => toggleGrupoMinimizado(grupo.grupoId)}
                      className="rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-[#F8FAFC]"
                    >
                      {grupoMinimizado ? 'Ampliar grupo' : 'Minimizar grupo'}
                    </button>
                  </div>
                </div>

                {!grupoMinimizado ? (
                <div className="divide-y divide-[#F1F3F9]">
                  {grupo.cotacoes.map((cotacao) => (
                    <div key={cotacao.id} className="px-6 py-4">
                      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                        <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Cotação</p>
                            <p className="mt-1 text-sm font-semibold text-gray-900">{cotacao.nome}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Fornecedor</p>
                            <p className="mt-1 text-sm text-gray-700">{cotacao.fornecedorNome}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Criada em</p>
                            <p className="mt-1 text-sm text-gray-700">{formatarData(cotacao.createdAt)}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Valor total</p>
                            <p className="mt-1 text-sm font-semibold text-[#3558C8]">R$ {cotacao.valorTotal}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Status</p>
                            <p className="mt-1 text-sm font-semibold text-emerald-700">
                              {COTACAO_FINAL_STATUS_LABEL[cotacao.status as keyof typeof COTACAO_FINAL_STATUS_LABEL] || cotacao.status}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCotacaoDetalhe(cotacao);
                              setDetalheAberto(true);
                              setConfirmandoRemocaoModal(false);
                            }}
                            className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2 text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] transition"
                          >
                            Ver detalhes
                          </button>
                          {confirmandoRemocaoId === cotacao.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => removerCotacao(cotacao.id)}
                                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition"
                              >
                                Confirmar remoção
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmandoRemocaoId(null)}
                                className="rounded-xl border border-[#D7DCEC] bg-white px-4 py-2 text-sm font-medium text-gray-600 hover:bg-[#F8FAFC] transition"
                              >
                                Cancelar
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmandoRemocaoId(cotacao.id)}
                              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100 transition"
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="mt-4 overflow-hidden rounded-xl border border-[#E5E8F0]">
                        <div className="grid grid-cols-[minmax(220px,2fr)_minmax(110px,1fr)_minmax(130px,1fr)_minmax(130px,1fr)] gap-px bg-[#E5E8F0]">
                          <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Item</div>
                          <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl. Unit</div>
                          <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Valor por Unidade</div>
                          <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl. Tot</div>
                        </div>
                        <div className="divide-y divide-[#F1F3F9] bg-white">
                          {cotacao.itens.map((item) => (
                            <div
                              key={item.id}
                              className="grid grid-cols-[minmax(220px,2fr)_minmax(110px,1fr)_minmax(130px,1fr)_minmax(130px,1fr)] gap-0"
                            >
                              <div className="px-4 py-3">
                                <p className="text-sm font-medium text-gray-900">{item.nomeProduto || '-'}</p>
                                <p className="mt-1 text-xs text-gray-500">
                                  {item.quantidade || '-'} {item.unidade || ''}
                                </p>
                              </div>
                              <div className="px-4 py-3 text-sm font-medium text-[#3558C8]">{item.valorUnitario || '-'}</div>
                              <div className="px-4 py-3 text-sm font-medium text-[#3558C8]">{item.valorPorUnidade || '-'}</div>
                              <div className="px-4 py-3 text-sm font-semibold text-gray-900">{item.valorTotal || '-'}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                ) : null}
              </article>
            )})}
          </section>
        )}

        <Dialog
          open={detalheAberto}
          onOpenChange={(open) => {
            setDetalheAberto(open);
            if (!open) setCotacaoDetalhe(null);
          }}
        >
          <DialogContent className="sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>{cotacaoDetalhe?.nome || 'Detalhes da cotação'}</DialogTitle>
              <DialogDescription>
                {cotacaoDetalhe?.fornecedorNome ? `Fornecedor: ${cotacaoDetalhe.fornecedorNome}` : null}
              </DialogDescription>
            </DialogHeader>

            {cotacaoDetalhe ? (
              <div className="space-y-4">
                {(() => {
                  const itensDetalhe = Array.isArray(cotacaoDetalhe.itensSelecionados) && cotacaoDetalhe.itensSelecionados.length
                    ? cotacaoDetalhe.itensSelecionados
                    : Array.isArray(cotacaoDetalhe.itensCotados)
                      ? cotacaoDetalhe.itensCotados
                      : [];

                  return (
                    <>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Criada em</p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">{formatarData(cotacaoDetalhe.createdAt)}</p>
                  </div>
                  <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Status</p>
                    <p className="mt-1 text-sm font-semibold text-emerald-700">
                      {COTACAO_FINAL_STATUS_LABEL[cotacaoDetalhe.status as keyof typeof COTACAO_FINAL_STATUS_LABEL] || cotacaoDetalhe.status}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Valor total</p>
                    <p className="mt-1 text-sm font-semibold text-[#3558C8]">R$ {cotacaoDetalhe.valorTotalSelecionado || cotacaoDetalhe.valorTotal}</p>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-[#E5E8F0]">
                  <div className="grid grid-cols-[minmax(220px,2fr)_minmax(110px,1fr)_minmax(130px,1fr)_minmax(130px,1fr)] gap-px bg-[#E5E8F0]">
                    <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Item</div>
                    <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl. Unit</div>
                    <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Valor por Unidade</div>
                    <div className="bg-[#F8FAFF] px-4 py-3 text-xs font-medium uppercase tracking-wider text-gray-500">Vl. Tot</div>
                  </div>
                  <div className="divide-y divide-[#F1F3F9] bg-white">
                    {itensDetalhe.length ? itensDetalhe.map((item) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-[minmax(220px,2fr)_minmax(110px,1fr)_minmax(130px,1fr)_minmax(130px,1fr)] gap-0"
                      >
                        <div className="px-4 py-3">
                          <p className="text-sm font-medium text-gray-900">{item.nomeProduto || '-'}</p>
                          <p className="mt-1 text-xs text-gray-500">
                            {item.quantidade || '-'} {item.unidade || ''}
                          </p>
                        </div>
                        <div className="px-4 py-3 text-sm font-medium text-[#3558C8]">{item.valorUnitario || '-'}</div>
                        <div className="px-4 py-3 text-sm font-medium text-[#3558C8]">{(item as any).valorPorUnidade || '-'}</div>
                        <div className="px-4 py-3 text-sm font-semibold text-gray-900">{item.valorTotal || '-'}</div>
                      </div>
                    )) : (
                      <div className="px-4 py-6 text-sm text-gray-500">
                        Nenhum item disponível para esta cotação.
                      </div>
                    )}
                  </div>
                </div>
                    </>
                  );
                })()}
              </div>
            ) : null}

            <DialogFooter>
              <button
                type="button"
                onClick={() => {
                  setDetalheAberto(false);
                  setConfirmandoRemocaoModal(false);
                }}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Fechar
              </button>
              {cotacaoDetalhe ? (
                <>
                  {confirmandoRemocaoModal ? (
                    <>
                      <button
                        type="button"
                        onClick={() => cotacaoDetalhe && removerCotacao(cotacaoDetalhe.id)}
                        className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 transition"
                      >
                        Confirmar remoção
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmandoRemocaoModal(false)}
                        className="rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-[#F8FAFC] transition"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmandoRemocaoModal(true)}
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-100 transition"
                    >
                      Remover cotação
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/cotacao/final', { state: { pdfSelecionadoId: cotacaoDetalhe.id } })}
                    className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#3558C8] transition"
                  >
                    Abrir em Pedidos
                  </button>
                </>
              ) : null}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
