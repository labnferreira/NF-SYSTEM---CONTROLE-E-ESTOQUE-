import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { type CotacaoPdfBibliotecaItem } from '../../types/cotacao';
import { COTACAO_PDF_ITENS_POR_PAGINA, gerarPdfCotacaoSubgrupo } from '../../utils/cotacaoPdf';
import {
  atualizarCotacaoPdfBiblioteca,
  buildDefaultCotacaoPdfConfig,
  obterCotacaoPdfBibliotecaPorId,
  obterCotacaoPdfBibliotecaPorIdAsync,
} from '../../utils/cotacaoPdfBiblioteca';
import { formatarRotuloNumeroCotacao } from '../../utils/cotacaoNumero';
import { listarConfiguracoesEstoque } from '../../utils/estoqueConfiguracoesApi';
import { calcularResumoGrupos, type EstoqueGrupoResumo } from '../../utils/estoqueGrupos';
import { fetchSupabaseJson } from '../../utils/supabaseResilience';
import { buscarMinhaMatrizConfiguracao, obterLogoMatrizSalvaLocal } from '../../utils/matrizConfiguracoesApi';

type ProdutoCotacao = {
  id: string;
  codigo: string;
  nome: string;
  classificacao?: string;
  grupoId?: string;
  qtdDisponivel: number;
  qtdPorApresentacao?: number;
  unidadesPorConteudo?: string;
  nfeDetails?: {
    qtdPorApresentacao?: number;
    unidadesPorConteudo?: string;
    grupoId?: string;
  };
};

const normalizarTextoBusca = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const normalizarUnidadeParaUnOuCx = (unidade?: string): 'UN' | 'CX' => {
  const norm = String(unidade || '').trim().toUpperCase();
  if (norm === 'CX' || norm === 'CAIXA') return 'CX';
  return 'UN';
};

export default function CotacaoConfiguracoes() {
  const navigate = useNavigate();
  const { pdfId } = useParams();
  const [pdfItem, setPdfItem] = useState<CotacaoPdfBibliotecaItem | null>(null);
  const [modalAdicionarGruposAberto, setModalAdicionarGruposAberto] = useState(false);
  const [modalModificarItensAberto, setModalModificarItensAberto] = useState(false);
  const [itensEdicao, setItensEdicao] = useState<EstoqueGrupoResumo[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [gruposDisponiveis, setGruposDisponiveis] = useState<EstoqueGrupoResumo[]>([]);
  const [loadingGruposDisponiveis, setLoadingGruposDisponiveis] = useState(false);
  const [erroGruposDisponiveis, setErroGruposDisponiveis] = useState<string | null>(null);
  const [grupoIdsAdicionar, setGrupoIdsAdicionar] = useState<string[]>([]);
  const [termoPesquisaGrupo, setTermoPesquisaGrupo] = useState('');
  const [matrizInfo, setMatrizInfo] = useState<{
    nome: string;
    cidade: string;
    cnpj: string;
    logoUrl: string;
  }>({
    nome: '',
    cidade: '',
    cnpj: '',
    logoUrl: obterLogoMatrizSalvaLocal(),
  });

  useEffect(() => {
    const carregarMatriz = async () => {
      try {
        const matriz = await buscarMinhaMatrizConfiguracao();
        setMatrizInfo({
          nome: matriz.nome || '',
          cidade: matriz.cidade || '',
          cnpj: matriz.cnpj || '',
          logoUrl: matriz.logoUrl || obterLogoMatrizSalvaLocal() || '',
        });
      } catch {
        const logoLocal = obterLogoMatrizSalvaLocal();
        if (logoLocal) {
          setMatrizInfo((prev) => ({ ...prev, logoUrl: logoLocal }));
        }
      }
    };
    void carregarMatriz();
  }, []);

  const subgrupoPreview = useMemo(() => pdfItem?.subgrupo || null, [pdfItem]);
  const config = pdfItem?.config || buildDefaultCotacaoPdfConfig();

  const linhasPreview = useMemo(() => {
    const grupos = subgrupoPreview?.grupos || [];
    const linhas = grupos.slice(0, COTACAO_PDF_ITENS_POR_PAGINA).map((grupo, index) => {
      const qtdPrefixo = grupo.quantidadeSolicitada ? `${grupo.quantidadeSolicitada} ${grupo.unidade || 'UN'} - ` : '';
      return {
        numero: String(index + 1).padStart(2, '0'),
        descricao: `${qtdPrefixo}${String(grupo.nome || 'Descrição do serviço ou item.').trim() || 'Descrição do serviço ou item.'}`,
      };
    });

    return linhas;
  }, [subgrupoPreview]);

  const paginasPreview = useMemo(() => {
    const grupos = subgrupoPreview?.grupos || [];
    if (grupos.length === 0) return [[]];

    const paginas: typeof linhasPreview[] = [];
    for (let i = 0; i < grupos.length; i += COTACAO_PDF_ITENS_POR_PAGINA) {
      const slice = grupos.slice(i, i + COTACAO_PDF_ITENS_POR_PAGINA);
      const linhasPagina = slice.map((grupo, index) => {
        const qtdPrefixo = grupo.quantidadeSolicitada ? `${grupo.quantidadeSolicitada} ${grupo.unidade || 'UN'} - ` : '';
        return {
          numero: String(i + index + 1).padStart(2, '0'),
          descricao: `${qtdPrefixo}${String(grupo.nome || 'Descrição do serviço ou item.').trim() || 'Descrição do serviço ou item.'}`,
        };
      });

      paginas.push(linhasPagina);
    }

    return paginas;
  }, [linhasPreview, subgrupoPreview]);

  useEffect(() => {
    if (!pdfId) return;
    const local = obterCotacaoPdfBibliotecaPorId(pdfId);
    if (local) {
      setPdfItem(local);
      return;
    }
    let active = true;
    void obterCotacaoPdfBibliotecaPorIdAsync(pdfId).then((remoto) => {
      if (active && remoto) {
        setPdfItem(remoto);
      }
    });
    return () => {
      active = false;
    };
  }, [pdfId]);

  useEffect(() => {
    if (!modalAdicionarGruposAberto) return;
    if (loadingGruposDisponiveis) return;
    if (gruposDisponiveis.length > 0) return;

    const carregar = async () => {
      try {
        setErroGruposDisponiveis(null);
        setLoadingGruposDisponiveis(true);
        const [{ configuracao }, { data }] = await Promise.all([
          listarConfiguracoesEstoque(),
          fetchSupabaseJson<{ produtos?: ProdutoCotacao[] }>('/produtos', undefined, { retries: 2 }),
        ]);
        const produtos = Array.isArray(data?.produtos) ? data.produtos : [];
        const resumo = calcularResumoGrupos(configuracao, produtos).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        setGruposDisponiveis(resumo);
      } catch (error) {
        setErroGruposDisponiveis(error instanceof Error ? error.message : 'Não foi possível carregar os grupos agora.');
        setGruposDisponiveis([]);
      } finally {
        setLoadingGruposDisponiveis(false);
      }
    };

    void carregar();
  }, [gruposDisponiveis.length, loadingGruposDisponiveis, modalAdicionarGruposAberto]);

  const abrirModalAdicionarGrupos = () => {
    setGrupoIdsAdicionar([]);
    setErroGruposDisponiveis(null);
    setTermoPesquisaGrupo('');
    setModalAdicionarGruposAberto(true);
  };

  const fecharModalAdicionarGrupos = () => {
    setModalAdicionarGruposAberto(false);
    setGrupoIdsAdicionar([]);
    setErroGruposDisponiveis(null);
    setTermoPesquisaGrupo('');
  };

  const abrirModalModificarItens = () => {
    if (!pdfItem?.subgrupo?.grupos) return;
    setItensEdicao(
      pdfItem.subgrupo.grupos.map((g) => ({
        ...g,
        quantidadeSolicitada: g.quantidadeSolicitada ?? 1,
        unidade: normalizarUnidadeParaUnOuCx(g.unidade),
      })),
    );
    setModalModificarItensAberto(true);
  };

  const fecharModalModificarItens = () => {
    setModalModificarItensAberto(false);
    setItensEdicao([]);
  };

  const alterarQuantidadeItem = (grupoId: string, novaQtd: number) => {
    const val = Math.max(1, novaQtd || 1);
    setItensEdicao((prev) =>
      prev.map((item) => (item.id === grupoId ? { ...item, quantidadeSolicitada: val } : item)),
    );
  };

  const alterarUnidadeItem = (grupoId: string, novaUnidade: string) => {
    const unidNormalizada = normalizarUnidadeParaUnOuCx(novaUnidade);
    setItensEdicao((prev) =>
      prev.map((item) => (item.id === grupoId ? { ...item, unidade: unidNormalizada } : item)),
    );
  };

  const removerItemEdicao = (grupoId: string) => {
    setItensEdicao((prev) => prev.filter((item) => item.id !== grupoId));
  };

  const salvarModificacoesItens = () => {
    if (!pdfId || !pdfItem) return;
    if (itensEdicao.length === 0) return;

    const atualizado = atualizarCotacaoPdfBiblioteca(pdfId, (item) => ({
      ...item,
      subgrupo: {
        ...item.subgrupo,
        grupos: itensEdicao,
      },
    }));

    setPdfItem(atualizado);
    setFeedback('Itens da cotação atualizados com sucesso.');
    fecharModalModificarItens();
  };

  const confirmarAdicionarGrupos = () => {
    if (!pdfId || !pdfItem) return;

    const selecionados = gruposDisponiveis.filter((grupo) => grupoIdsAdicionar.includes(grupo.id));
    if (selecionados.length === 0) return;

    const selecionadosComQuantidade = selecionados.map((g) => ({
      ...g,
      quantidadeSolicitada:
        g.quantidadeSolicitada ?? (Math.max(0, (g.estoqueMinimo || 0) - (g.totalAtual || 0)) || 1),
    }));

    const atualizado = atualizarCotacaoPdfBiblioteca(pdfId, (item) => {
      const byId = new Map<string, EstoqueGrupoResumo>();
      for (const grupo of item.subgrupo.grupos) byId.set(grupo.id, grupo);
      for (const grupo of selecionadosComQuantidade) byId.set(grupo.id, grupo);
      return {
        ...item,
        subgrupo: {
          ...item.subgrupo,
          grupos: Array.from(byId.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        },
      };
    });

    setPdfItem(atualizado);
    setFeedback(`${selecionadosComQuantidade.length} item(ns) adicionado(s) à cotação.`);
    fecharModalAdicionarGrupos();
  };

  const exportarPdf = () => {
    if (!pdfItem || !config) return;
    gerarPdfCotacaoSubgrupo(pdfItem.subgrupo, config, matrizInfo);
  };

  if (!pdfItem) {
    return (
      <div className="min-h-screen bg-[#F5F7FB]">
        <div className="p-6">
          <div className="rounded-xl border border-[#E5E8F0] bg-white p-8 text-center">
            <p className="text-base font-medium text-gray-900">Cotação não encontrada na pré-visualização.</p>
            <button
              type="button"
              onClick={() => navigate('/cotacao/pdfs')}
              className="mt-4 rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition"
            >
              Voltar para pré-visualização
            </button>
          </div>
        </div>
      </div>
    );
  }

  const idsJaNoPdf = new Set((pdfItem.subgrupo?.grupos || []).map((grupo) => grupo.id));
  const gruposParaAdicionar = gruposDisponiveis
    .filter((grupo) => !idsJaNoPdf.has(grupo.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const termoPesquisa = normalizarTextoBusca(termoPesquisaGrupo);
  const gruposFiltrados = !termoPesquisa
    ? gruposParaAdicionar
    : gruposParaAdicionar.filter((grupo) => {
        const nome = normalizarTextoBusca(grupo.nome);
        const descricao = normalizarTextoBusca(grupo.descricao || '');
        return nome.includes(termoPesquisa) || descricao.includes(termoPesquisa);
      });

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 sm:py-6">
        <div className="mb-4 flex items-center">
          <button
            type="button"
            onClick={() => navigate('/cotacao/pdfs')}
            className="inline-flex items-center gap-2 rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition cursor-pointer"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar
          </button>
        </div>

        {feedback ? (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 flex items-center justify-between">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
        ) : null}

        <div className="rounded-[28px] border border-[#E5E8F0] bg-white p-4 md:p-6 lg:p-8">
          <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <h2 className="text-base font-semibold text-gray-900">Prévia do PDF</h2>
              <p className="text-sm text-gray-500 mt-1">
                Quando houver mais de 6 grupos, a cotação continua automaticamente nas páginas seguintes.
              </p>
            </div>
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={abrirModalModificarItens}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D7DCEC] bg-white px-4 py-3 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition shadow-xs"
              >
                <svg className="h-4 w-4 text-[#4169E1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                  />
                </svg>
                <span>Modificar itens</span>
              </button>
              <button
                type="button"
                onClick={exportarPdf}
                className="rounded-xl bg-[#4169E1] px-4 py-3 text-sm font-medium text-white hover:bg-[#3558C8] transition"
              >
                Exportar PDF
              </button>
              <div className="rounded-xl border border-[#D7DCEC] bg-[#F8FAFF] px-4 py-3 text-sm text-gray-600">
                {subgrupoPreview
                  ? `${subgrupoPreview.grupos.length} item(ns) distribuído(s) em ${paginasPreview.length} página(s)`
                  : 'Nenhum subgrupo selecionado para prévia'}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center gap-6 lg:gap-8">
            {paginasPreview.map((pagina, paginaIndex) => (
              <div
                key={`preview-page-${paginaIndex + 1}`}
                className="mx-auto flex min-h-[640px] w-full max-w-[560px] flex-col justify-between overflow-hidden rounded-[24px] border border-[#D7DCEC] bg-white shadow-[0_20px_50px_rgba(31,41,55,0.08)] sm:max-w-[620px] sm:min-h-[700px] lg:max-w-[720px] lg:min-h-[760px]"
              >
                <div className="relative flex-none bg-[#3A509B] px-5 py-5 text-white sm:px-7 sm:py-6">
                  <div>
                    <p className="text-[22px] font-bold leading-tight tracking-tight sm:text-[28px]">
                      {(config?.titulo || 'Cotação').trim()}
                    </p>
                    <p className="mt-1 text-[12px] text-white/70 sm:text-[13px]">
                      {formatarRotuloNumeroCotacao(config?.numeroCotacao)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-white/60">
                      Página {paginaIndex + 1} de {paginasPreview.length}
                    </p>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between px-4 pb-3 pt-4 sm:px-5">
                  <div className="flex flex-1 flex-col justify-between rounded-[14px] bg-[#E1E5F0] px-3 pb-3 pt-3 sm:px-4">
                    <div>
                      {/* Cabeçalho Nº / Descrição */}
                      <div className="mb-2 rounded-[10px] bg-white px-3 py-1.5 text-[11px] font-bold text-[#3A509B] sm:text-[12px]">
                        <div className="grid grid-cols-[36px_1fr] gap-2">
                          <span>Nº</span>
                          <span>Descrição</span>
                        </div>
                      </div>

                      {/* Linhas de itens compactas */}
                      <div className="space-y-1">
                        {pagina.length > 0 ? (
                          pagina.map((linha, index) => (
                            <div
                              key={`${paginaIndex + 1}-${linha.numero || 'vazio'}-${index}`}
                              className="rounded-[10px] bg-white border border-[#3A509B]/15 px-3 py-1.5 text-[11px] text-[#3A509B] shadow-sm sm:text-[12px]"
                            >
                              <div className="grid grid-cols-[36px_1fr] gap-2">
                                <span className="font-bold">{linha.numero}</span>
                                <span className="truncate font-medium">{linha.descricao}</span>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="rounded-[10px] bg-white border border-dashed border-[#3A509B]/30 px-3 py-4 text-center text-[12px] font-medium text-[#3A509B]">
                            Nenhum item adicionado a este grupo de cotação.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Barra Total */}
                    <div className="mt-3 rounded-[10px] bg-[#3A509B] px-3 py-2 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-white sm:text-[12px]">Total:</span>
                      <span className="text-[11px] text-white/90 sm:text-[12px]">
                        {pagina.filter((l) => l.numero).length} item(s)
                      </span>
                    </div>
                  </div>

                  {/* Rodapé com Informações da Matriz (Fixado na parte inferior) */}
                  <div className="mt-4 flex-none rounded-[12px] bg-[#DCE4F7] px-4 py-3">
                    <p className="text-[12px] font-medium text-[#3A509B] leading-relaxed sm:text-[13.5px]">
                      Solicitamos o encaminhamento do orçamento comercial para os itens acima, contemplando os respectivos
                      valores, quantidades para aquisição, prazos de entrega e condições de pagamento.
                    </p>

                    {(matrizInfo.nome || matrizInfo.cnpj || matrizInfo.cidade || matrizInfo.logoUrl) && (
                      <div className="mt-3 flex items-center gap-4 border-t border-[#3A509B]/15 pt-3">
                        {matrizInfo.logoUrl && (
                          <div className="flex shrink-0 items-center justify-center">
                            <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-[#3A509B]/20 bg-white shadow-sm ring-2 ring-[#3A509B]/10">
                              <img
                                src={matrizInfo.logoUrl}
                                alt="Logo Matriz"
                                className="h-full w-full rounded-full object-cover object-center"
                              />
                            </div>
                          </div>
                        )}
                        <div className="min-w-0 text-left text-[11px] text-[#3A509B] leading-snug sm:text-[12px]">
                          {matrizInfo.nome && <p className="font-bold truncate text-[12px] sm:text-[13px]">{matrizInfo.nome}</p>}
                          <div className="flex flex-wrap items-center gap-x-2 text-[10px] opacity-80 sm:text-[11px]">
                            {matrizInfo.cidade && <span>{matrizInfo.cidade}</span>}
                            {matrizInfo.cidade && matrizInfo.cnpj && <span>•</span>}
                            {matrizInfo.cnpj && <span className="font-mono">CNPJ: {matrizInfo.cnpj}</span>}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={abrirModalModificarItens}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D7DCEC] bg-white px-5 py-3 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition shadow-xs"
              >
                <svg className="h-4 w-4 text-[#4169E1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                  />
                </svg>
                <span>Modificar itens da cotação</span>
              </button>
              <button
                type="button"
                onClick={abrirModalAdicionarGrupos}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4169E1] px-5 py-3 text-sm font-medium text-white hover:bg-[#3558C8] transition shadow-xs"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                <span>Adicionar mais itens à cotação</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL PARA MODIFICAR QUANTIDADES E EXCLUIR ITENS DA COTAÇÃO */}
      <Dialog
        open={modalModificarItensAberto}
        onOpenChange={(open) => {
          if (!open) fecharModalModificarItens();
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-[#E5E8F0]">
            <DialogTitle className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
              Modificar itens da cotação
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-gray-500">
              Ajuste as quantidades solicitadas ou exclua itens desta cotação.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-6 space-y-3">
            <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs text-blue-800 flex items-center justify-between">
              <span>{itensEdicao.length} item(ns) na cotação.</span>
              <span className="font-semibold text-blue-900">
                Total de unidades: {itensEdicao.reduce((a, b) => a + (Number(b.quantidadeSolicitada) || 1), 0)}
              </span>
            </div>

            {itensEdicao.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-sm text-amber-800">
                Todos os itens foram removidos. Mantenha ao menos 1 item para salvar a cotação.
              </div>
            ) : (
              <div className="space-y-2">
                {itensEdicao.map((grupo, idx) => {
                  const qtdAtual = grupo.quantidadeSolicitada ?? 1;
                  return (
                    <div
                      key={grupo.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border border-gray-200 bg-white hover:border-[#2952F3]/40 transition shadow-2xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-gray-100 text-[10px] font-bold text-gray-600">
                            {idx + 1}
                          </span>
                          <h4 className="text-sm font-bold text-gray-900 truncate">{grupo.nome}</h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-gray-500">
                          {grupo.categoria && (
                            <span className="bg-gray-100 px-2 py-0.5 rounded-md font-medium text-gray-700">
                              {grupo.categoria}
                            </span>
                          )}
                          <span>
                            Estoque Atual: <strong className="text-gray-800">{grupo.totalAtual} {grupo.unidade || 'UN'}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Mínimo: <strong className="text-gray-800">{grupo.estoqueMinimo} {grupo.unidade || 'UN'}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-semibold text-gray-600">Qtd:</label>
                          <div className="flex items-center rounded-xl border border-gray-200 bg-[#F8FAFC] overflow-hidden focus-within:border-[#2952F3] focus-within:ring-2 focus-within:ring-[#2952F3]/20">
                            <button
                              type="button"
                              aria-label={`Diminuir quantidade de ${grupo.nome}`}
                              onClick={() => alterarQuantidadeItem(grupo.id, qtdAtual - 1)}
                              className="px-2.5 py-1.5 text-xs font-bold text-gray-600 hover:bg-gray-200 transition cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={qtdAtual}
                              aria-label={`Quantidade de ${grupo.nome}`}
                              onChange={(e) => alterarQuantidadeItem(grupo.id, parseInt(e.target.value, 10))}
                              className="w-14 text-center text-xs font-bold text-gray-900 bg-transparent outline-none py-1.5"
                            />
                            <button
                              type="button"
                              aria-label={`Aumentar quantidade de ${grupo.nome}`}
                              onClick={() => alterarQuantidadeItem(grupo.id, qtdAtual + 1)}
                              className="px-2.5 py-1.5 text-xs font-bold text-gray-600 hover:bg-gray-200 transition cursor-pointer"
                            >
                              +
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <label htmlFor={`unidade-select-${grupo.id}`} className="text-xs font-semibold text-gray-600">
                              Unid:
                            </label>
                            <select
                              id={`unidade-select-${grupo.id}`}
                              aria-label={`Unidade de medida de ${grupo.nome}`}
                              value={normalizarUnidadeParaUnOuCx(grupo.unidade)}
                              onChange={(e) => alterarUnidadeItem(grupo.id, e.target.value)}
                              className="rounded-xl border border-gray-200 bg-[#F8FAFC] px-2 py-1.5 text-xs font-bold text-gray-900 hover:bg-gray-100 focus:border-[#2952F3] focus:ring-2 focus:ring-[#2952F3]/20 outline-none cursor-pointer transition shadow-2xs"
                            >
                              <option value="UN">UN</option>
                              <option value="CX">CX</option>
                            </select>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removerItemEdicao(grupo.id)}
                          aria-label={`Excluir ${grupo.nome} da cotação`}
                          className="inline-flex items-center justify-center p-2 rounded-xl text-red-500 hover:bg-red-50 hover:text-red-700 transition cursor-pointer"
                          title="Excluir item da cotação"
                        >
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="p-4 sm:p-6 border-t border-[#E5E8F0] bg-gray-50 flex flex-row items-center justify-between">
            <button
              type="button"
              onClick={fecharModalModificarItens}
              className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-medium text-gray-700 hover:bg-gray-100 transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvarModificacoesItens}
              disabled={itensEdicao.length === 0}
              className="rounded-xl bg-[#4169E1] px-5 py-2.5 text-xs sm:text-sm font-medium text-white hover:bg-[#3558C8] transition flex items-center gap-1.5 shadow-sm disabled:opacity-60 disabled:hover:bg-[#4169E1]"
            >
              <span>Salvar alterações</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={modalAdicionarGruposAberto}
        onOpenChange={(open) => {
          if (!open) fecharModalAdicionarGrupos();
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Adicionar itens à cotação</DialogTitle>
            <DialogDescription>
              Selecione os grupos que deseja incluir nesta cotação.
            </DialogDescription>
          </DialogHeader>

          {erroGruposDisponiveis ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erroGruposDisponiveis}</div>
          ) : null}

          {loadingGruposDisponiveis ? (
            <div className="text-sm text-gray-500">Carregando grupos...</div>
          ) : gruposParaAdicionar.length === 0 ? (
            <div className="text-sm text-gray-500">Todos os grupos já estão incluídos nesta cotação.</div>
          ) : (
            <div className="space-y-3">
              <div>
                <input
                  type="text"
                  value={termoPesquisaGrupo}
                  onChange={(event) => setTermoPesquisaGrupo(event.target.value)}
                  placeholder="Pesquisar grupo"
                  className="w-full rounded-xl border border-[#D9E2FF] bg-white px-3 py-2 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-[#4169E1]"
                />
              </div>

              {gruposFiltrados.length === 0 ? (
                <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] p-4 text-sm text-gray-500">
                  Nenhum grupo encontrado para a pesquisa informada.
                </div>
              ) : (
                <div className="max-h-72 space-y-2 overflow-auto rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] p-3">
                  {gruposFiltrados.map((grupo) => {
                    const checked = grupoIdsAdicionar.includes(grupo.id);
                    return (
                      <label
                        key={grupo.id}
                        className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E5E8F0] bg-white px-3 py-2 hover:bg-[#F8FAFC] transition"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setGrupoIdsAdicionar((current) =>
                              current.includes(grupo.id)
                                ? current.filter((id) => id !== grupo.id)
                                : [...current, grupo.id],
                            )
                          }
                          className="mt-1 h-4 w-4 rounded border-[#C7D2FE] text-[#4169E1] focus:ring-[#4169E1]/30"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-gray-900">{grupo.nome}</span>
                          {grupo.descricao ? <span className="mt-0.5 block text-xs text-gray-500">{grupo.descricao}</span> : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <button
              type="button"
              onClick={fecharModalAdicionarGrupos}
              className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={confirmarAdicionarGrupos}
              disabled={loadingGruposDisponiveis || grupoIdsAdicionar.length === 0}
              className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#3558C8] transition disabled:opacity-60 disabled:hover:bg-[#4169E1]"
            >
              Adicionar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
