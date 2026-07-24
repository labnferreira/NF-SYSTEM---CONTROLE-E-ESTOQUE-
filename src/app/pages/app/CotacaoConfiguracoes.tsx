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
import { formatarRotuloNumeroCotacao } from '../../utils/cotacaoNumero';
import { atualizarCotacaoPdfBiblioteca, obterCotacaoPdfBibliotecaPorId } from '../../utils/cotacaoPdfBiblioteca';
import { listarConfiguracoesEstoque } from '../../utils/estoqueConfiguracoesApi';
import { calcularResumoGrupos, type EstoqueGrupoResumo } from '../../utils/estoqueGrupos';
import { fetchSupabaseJson } from '../../utils/supabaseResilience';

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

export default function CotacaoConfiguracoes() {
  const navigate = useNavigate();
  const { pdfId } = useParams();
  const [pdfItem, setPdfItem] = useState<CotacaoPdfBibliotecaItem | null>(null);
  const [modalAdicionarGruposAberto, setModalAdicionarGruposAberto] = useState(false);
  const [gruposDisponiveis, setGruposDisponiveis] = useState<EstoqueGrupoResumo[]>([]);
  const [loadingGruposDisponiveis, setLoadingGruposDisponiveis] = useState(false);
  const [erroGruposDisponiveis, setErroGruposDisponiveis] = useState<string | null>(null);
  const [grupoIdsAdicionar, setGrupoIdsAdicionar] = useState<string[]>([]);
  const [termoPesquisaGrupo, setTermoPesquisaGrupo] = useState('');

  const subgrupoPreview = useMemo(() => pdfItem?.subgrupo || null, [pdfItem]);
  const config = pdfItem?.config || null;

  const linhasPreview = useMemo(() => {
    const grupos = subgrupoPreview?.grupos || [];
    const linhas = grupos.slice(0, COTACAO_PDF_ITENS_POR_PAGINA).map((grupo, index) => ({
      numero: String(index + 1).padStart(2, '0'),
      descricao: String(grupo.nome || 'Descrição do serviço ou item.').trim() || 'Descrição do serviço ou item.',
    }));

    while (linhas.length < COTACAO_PDF_ITENS_POR_PAGINA) {
      linhas.push({
        numero: '',
        descricao: '',
      });
    }

    return linhas;
  }, [subgrupoPreview]);

  const paginasPreview = useMemo(() => {
    const grupos = subgrupoPreview?.grupos || [];
    if (grupos.length === 0) return [linhasPreview];

    const paginas: typeof linhasPreview[] = [];
    for (let i = 0; i < grupos.length; i += COTACAO_PDF_ITENS_POR_PAGINA) {
      const slice = grupos.slice(i, i + COTACAO_PDF_ITENS_POR_PAGINA);
      const linhasPagina = slice.map((grupo, index) => ({
        numero: String(i + index + 1).padStart(2, '0'),
        descricao: String(grupo.nome || 'Descrição do serviço ou item.').trim() || 'Descrição do serviço ou item.',
      }));

      while (linhasPagina.length < COTACAO_PDF_ITENS_POR_PAGINA) {
        linhasPagina.push({
          numero: '',
          descricao: '',
        });
      }

      paginas.push(linhasPagina);
    }

    return paginas;
  }, [linhasPreview, subgrupoPreview]);

  useEffect(() => {
    if (!pdfId) return;
    setPdfItem(obterCotacaoPdfBibliotecaPorId(pdfId));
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

  const confirmarAdicionarGrupos = () => {
    if (!pdfId || !pdfItem) return;

    const selecionados = gruposDisponiveis.filter((grupo) => grupoIdsAdicionar.includes(grupo.id));
    if (selecionados.length === 0) return;

    const atualizado = atualizarCotacaoPdfBiblioteca(pdfId, (item) => {
      const byId = new Map<string, EstoqueGrupoResumo>();
      for (const grupo of item.subgrupo.grupos) byId.set(grupo.id, grupo);
      for (const grupo of selecionados) byId.set(grupo.id, grupo);
      return {
        ...item,
        subgrupo: {
          ...item.subgrupo,
          grupos: Array.from(byId.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        },
      };
    });

    setPdfItem(atualizado);
    fecharModalAdicionarGrupos();
  };

  const exportarPdf = () => {
    if (!pdfItem || !config) return;
    gerarPdfCotacaoSubgrupo(pdfItem.subgrupo, config);
  };

  if (!pdfItem || !config) {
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

  const idsJaNoPdf = new Set(pdfItem.subgrupo.grupos.map((grupo) => grupo.id));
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
            className="inline-flex items-center gap-2 rounded-xl border border-[#D7DCEC] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar
          </button>
        </div>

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
                className="mx-auto w-full max-w-[560px] overflow-hidden rounded-[24px] border border-[#D7DCEC] bg-white shadow-[0_20px_50px_rgba(31,41,55,0.08)] sm:max-w-[620px] lg:max-w-[720px]"
              >
                <div className="relative h-[220px] bg-[#4A5FAF] px-6 pt-8 text-white sm:h-[250px] sm:px-8 sm:pt-10 lg:h-[290px] lg:px-10 lg:pt-12">
                  <div className="relative z-10">
                    <p className="text-[24px] font-semibold leading-none tracking-[-0.03em] sm:text-[32px] lg:text-[42px]">
                      {(config.titulo || 'Cotação').trim()}
                    </p>
                    <p className="mt-4 text-[16px] font-medium sm:text-[20px] lg:text-[24px]">
                      {formatarRotuloNumeroCotacao(config.numeroCotacao)}
                    </p>
                    <p className="mt-3 text-xs text-white/80 sm:text-sm lg:text-base">
                      Página {paginaIndex + 1} de {paginasPreview.length}
                    </p>
                  </div>
                </div>

                <div className="relative -mt-12 px-5 pb-8 sm:px-8 sm:pb-12 lg:-mt-14 lg:px-10 lg:pb-14">
                  <div className="rounded-[22px] bg-[#DEDEDE] px-4 pb-4 pt-5 sm:px-5 sm:pb-5 lg:px-6 lg:pb-6 lg:pt-6">
                    <div className="mb-4 rounded-[16px] bg-white px-4 py-3 text-[13px] text-[#4B5B99] sm:text-[14px] lg:px-5 lg:py-4 lg:text-[15px]">
                      <p className="font-semibold">Pré-visualização</p>
                      <p className="mt-1 text-[11px] text-[#6677B2] sm:text-[12px] lg:text-[13px]">
                        Esta cotação foi emitida para solicitação de proposta comercial junto aos fornecedores.
                      </p>
                      <p className="mt-2 text-[11px] text-[#6677B2] sm:text-[12px] lg:text-[13px]">
                        Solicitamos o envio dos valores e demais condições comerciais referentes aos itens abaixo.
                      </p>
                    </div>
                    <div className="rounded-[16px] bg-white px-4 py-3 text-[13px] font-semibold text-[#4B5B99] sm:text-[14px] lg:px-5 lg:py-4 lg:text-[15px]">
                      <div className="grid grid-cols-[40px_1fr] items-center gap-2 sm:grid-cols-[44px_1fr] lg:grid-cols-[56px_1fr]">
                        <span>Nº</span>
                        <span>Descrição</span>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2.5">
                      {pagina.map((linha, index) => (
                        <div
                          key={`${paginaIndex + 1}-${linha.numero || 'vazio'}-${index}`}
                          className="rounded-[16px] bg-white px-4 py-3 text-[13px] text-[#596AA8] sm:text-[14px] lg:px-5 lg:py-4 lg:text-[15px]"
                        >
                          <div className="grid grid-cols-[40px_1fr] items-center gap-2 sm:grid-cols-[44px_1fr] lg:grid-cols-[56px_1fr]">
                            <span>{linha.numero}</span>
                            <span className="truncate">{linha.descricao}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={abrirModalAdicionarGrupos}
              className="rounded-xl bg-[#4169E1] px-5 py-3 text-sm font-medium text-white hover:bg-[#3558C8] transition"
            >
              Adicionar mais itens à cotação
            </button>
          </div>
        </div>
      </div>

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
