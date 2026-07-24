import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import CotacaoFlowGuide from '../../components/CotacaoFlowGuide';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { formatarRotuloNumeroCotacao } from '../../utils/cotacaoNumero';
import {
  COTACAO_SUBGRUPOS_STORAGE_KEY,
  type CotacaoPdfBibliotecaItem,
  type CotacaoSubgrupo,
} from '../../types/cotacao';
import {
  atualizarCotacaoPdfBiblioteca,
  cadastrarCotacaoPdfBiblioteca,
  listarCotacaoPdfBiblioteca,
  removerCotacaoPdfBiblioteca,
} from '../../utils/cotacaoPdfBiblioteca';
import { listarConfiguracoesEstoque } from '../../utils/estoqueConfiguracoesApi';
import { calcularResumoGrupos, type EstoqueGrupoResumo } from '../../utils/estoqueGrupos';
import { fetchSupabaseJson } from '../../utils/supabaseResilience';
import { gerarBackupCotacao, importarBackupCotacao, resumirBackupCotacao, type CotacaoBackupPayload } from '../../utils/cotacaoBackup';

const lerSubgruposSalvos = (): CotacaoSubgrupo[] => {
  try {
    const raw = sessionStorage.getItem(COTACAO_SUBGRUPOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const formatarData = (value: string) => {
  try {
    return new Date(value).toLocaleString('pt-BR');
  } catch {
    return value;
  }
};

const normalizarTextoBusca = (value: string) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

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

export default function CotacaoBibliotecaPdfs() {
  const navigate = useNavigate();
  const location = useLocation();
  const [pdfs, setPdfs] = useState<CotacaoPdfBibliotecaItem[]>(() => listarCotacaoPdfBiblioteca());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [subgruposDisponiveis, setSubgruposDisponiveis] = useState<CotacaoSubgrupo[]>(() => lerSubgruposSalvos());
  const [pdfPendenteRemocao, setPdfPendenteRemocao] = useState<CotacaoPdfBibliotecaItem | null>(null);
  const [loadingCriacao, setLoadingCriacao] = useState(false);
  const [modalAdicionarGruposAberto, setModalAdicionarGruposAberto] = useState(false);
  const [pdfPendenteAdicionarGrupos, setPdfPendenteAdicionarGrupos] = useState<CotacaoPdfBibliotecaItem | null>(null);
  const [gruposDisponiveis, setGruposDisponiveis] = useState<EstoqueGrupoResumo[]>([]);
  const [loadingGruposDisponiveis, setLoadingGruposDisponiveis] = useState(false);
  const [erroGruposDisponiveis, setErroGruposDisponiveis] = useState<string | null>(null);
  const [grupoIdsAdicionar, setGrupoIdsAdicionar] = useState<string[]>([]);
  const [termoPesquisaGrupo, setTermoPesquisaGrupo] = useState('');
  const [backupAberto, setBackupAberto] = useState(false);
  const [backupResumo, setBackupResumo] = useState<ReturnType<typeof resumirBackupCotacao> | null>(null);
  const [backupErro, setBackupErro] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfsPendentes = pdfs.filter((pdf) => (pdf.status || 'pendente') === 'pendente').length;
  const pdfsVisiveis = pdfs.filter((pdf) => !pdf.cotacaoFinalVinculada && (pdf.status || 'pendente') === 'pendente');
  const proximaAcaoBiblioteca =
    pdfs.length === 0
      ? 'Voltar para a seleção de grupos e enviar uma nova pré-visualização antes de seguir.'
      : pdfsPendentes > 0
        ? 'Visualizar as COTAÇÕES pendentes para revisar os detalhes e a seguir enviar para os fornecedores.'
        : 'Todos os PDFs já têm retorno recebido. Você pode seguir direto para a cotação final.';

  useEffect(() => {
    setPdfs(listarCotacaoPdfBiblioteca());
    setSubgruposDisponiveis(lerSubgruposSalvos());
  }, []);

  useEffect(() => {
    if (!backupAberto) return;
    try {
      const payload = gerarBackupCotacao();
      setBackupResumo(resumirBackupCotacao(payload));
      setBackupErro(null);
    } catch (error) {
      setBackupResumo(null);
      setBackupErro(error instanceof Error ? error.message : 'Não foi possível preparar o resumo do backup.');
    }
  }, [backupAberto]);

  useEffect(() => {
    const state = (location.state as { cadastrarAtuais?: boolean } | null) || null;
    if (!state?.cadastrarAtuais) return;
    const criar = async () => {
      const subgrupos = lerSubgruposSalvos();
      if (subgrupos.length === 0) return;
      try {
        setLoadingCriacao(true);
        const novos = await cadastrarCotacaoPdfBiblioteca(subgrupos);
        setPdfs(listarCotacaoPdfBiblioteca());
        setSubgruposDisponiveis(subgrupos);
        setFeedback(`${novos.length} PDF(s) criado(s) ou atualizado(s) na pré-visualização.`);
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : 'Não foi possível gerar a pré-visualização agora.');
      } finally {
        setLoadingCriacao(false);
        navigate('/cotacao/pdfs', { replace: true });
      }
    };
    void criar();
  }, [location.state, navigate]);

  const confirmarRemocao = () => {
    if (!pdfPendenteRemocao) return;
    setPdfs(removerCotacaoPdfBiblioteca(pdfPendenteRemocao.id));
    setFeedback(`PDF "${pdfPendenteRemocao.nome}" removido da pré-visualização.`);
    setPdfPendenteRemocao(null);
  };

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

  const abrirModalAdicionarGrupos = (pdf: CotacaoPdfBibliotecaItem) => {
    setPdfPendenteAdicionarGrupos(pdf);
    setGrupoIdsAdicionar([]);
    setErroGruposDisponiveis(null);
    setTermoPesquisaGrupo('');
    setModalAdicionarGruposAberto(true);
  };

  const fecharModalAdicionarGrupos = () => {
    setModalAdicionarGruposAberto(false);
    setPdfPendenteAdicionarGrupos(null);
    setGrupoIdsAdicionar([]);
    setErroGruposDisponiveis(null);
    setTermoPesquisaGrupo('');
  };

  const confirmarAdicionarGrupos = () => {
    if (!pdfPendenteAdicionarGrupos) return;

    const selecionados = gruposDisponiveis.filter((grupo) => grupoIdsAdicionar.includes(grupo.id));
    if (selecionados.length === 0) {
      setFeedback('Selecione ao menos um grupo para adicionar.');
      return;
    }

    const atualizado = atualizarCotacaoPdfBiblioteca(pdfPendenteAdicionarGrupos.id, (item) => {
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

    setPdfs(listarCotacaoPdfBiblioteca());
    if (atualizado) {
      setFeedback(`${selecionados.length} item(ns) adicionado(s) em "${atualizado.nome}".`);
    }
    fecharModalAdicionarGrupos();
  };

  const baixarBackup = () => {
    try {
      const payload = gerarBackupCotacao();
      const summary = resumirBackupCotacao(payload);
      const stamp = String(summary.createdAt || new Date().toISOString())
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .replace('Z', '');
      const fileName = `cotacao-backup-${summary.scope}-${stamp}.json`;
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback('Backup exportado com sucesso.');
      setBackupErro(null);
    } catch (error) {
      setBackupErro(error instanceof Error ? error.message : 'Não foi possível exportar o backup agora.');
    }
  };

  const handleImportarBackup = async (file: File) => {
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as CotacaoBackupPayload;
      if (!parsed || parsed.version !== 1 || typeof parsed.scope !== 'string') {
        throw new Error('Arquivo de backup inválido ou versão incompatível.');
      }
      const result = importarBackupCotacao(parsed, { merge: true, restoreSession: false });
      if (!result.ok) {
        throw new Error(result.error);
      }
      setPdfs(listarCotacaoPdfBiblioteca());
      setFeedback('Backup importado com sucesso.');
      setBackupErro(null);
    } catch (error) {
      setBackupErro(error instanceof Error ? error.message : 'Não foi possível importar este backup.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      <header className="bg-white border-b border-[#E5E8F0]">
        <div className="px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => navigate('/cotacao')}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Voltar
          </button>
          <div className="h-4 w-px bg-[#E5E8F0]" />
          <div>
            <h1 className="text-gray-900 text-lg font-semibold">Pré-visualização</h1>
            <p className="text-sm text-gray-500 mt-1">
              Todos os PDFs das cotações ficam armazenados aqui para abrir, revisar e configurar depois.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="biblioteca" />

        <CotacaoFlowGuide
          title="Revise rapidamente o que já entrou na pré-visualização"
          description="Aqui ficam os PDFs gerados a partir dos subgrupos. Você pode ajustar o status, abrir cada PDF para revisão e decidir quando seguir para o retorno dos fornecedores."
          nextStep={proximaAcaoBiblioteca}
          metrics={[]}
          checkpoints={[
            { label: 'PDFs cadastrados', done: pdfs.length > 0 },
            { label: 'PDFs revisados', done: pdfs.length > 0 && pdfsPendentes < pdfs.length },
            { label: 'Pronto para cotação final', done: pdfs.length > 0 },
          ]}
          actions={[
            {
              label: pdfs.length > 0 ? 'Ir para cotação final' : 'Voltar para seleção',
              onClick: () => navigate(pdfs.length > 0 ? '/cotacao/final' : '/cotacao'),
            },
            {
              label: 'Cadastrar fornecedores',
              onClick: () => navigate('/cotacao/fornecedores'),
              variant: 'secondary',
            },
          ]}
        />

        {feedback ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{feedback}</div>
        ) : null}

        <section className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0]">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <h2 className="text-base font-semibold text-gray-900">Pré-visualização</h2>
                <p className="text-sm text-gray-500 mt-1">
                  Cada COTAÇÃO cadastrada fica salvo aqui com acesso rápido para abrir, revisar e gerar novamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBackupAberto(true)}
                className="self-start rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2 text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] transition"
              >
                Backup do /cotacao
              </button>
            </div>
          </div>

          {loadingCriacao ? (
            <div className="px-6 py-10 text-sm text-gray-500">Gerando numeração automática e preparando a pré-visualização...</div>
          ) : pdfs.length === 0 ? (
            <div className="px-6 py-10 text-sm text-gray-500">
              Nenhum PDF foi cadastrado ainda. Vá em `/cotacao`, selecione os grupos e envie direto para a pré-visualização.
            </div>
          ) : pdfsVisiveis.length === 0 ? (
            <div className="px-6 py-10 text-sm text-gray-500">
              Todas as pré-visualizações desta etapa já foram cotadas. As cotações finalizadas seguem disponíveis em Histórico.
            </div>
          ) : (
            <div className="divide-y divide-[#F1F3F9]">
              {pdfsVisiveis.map((pdf) => (
                <div key={pdf.id} className="px-6 py-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{pdf.nome}</p>
                    <p className="text-sm text-gray-500 mt-1">{formatarRotuloNumeroCotacao(pdf.config.numeroCotacao)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-500">
                      <span>{pdf.subgrupo.grupos.length} item(ns)</span>
                      <button
                        type="button"
                        onClick={() => abrirModalAdicionarGrupos(pdf)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#D9E2FF] bg-[#F8FAFF] text-[#3558C8] hover:bg-[#EEF3FF] transition"
                        aria-label={`Adicionar grupos em ${pdf.nome}`}
                      >
                        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                          <path
                            fillRule="evenodd"
                            d="M10 4.25a.75.75 0 01.75.75v4.25H15a.75.75 0 010 1.5h-4.25V15a.75.75 0 01-1.5 0v-4.25H5a.75.75 0 010-1.5h4.25V5a.75.75 0 01.75-.75z"
                            clipRule="evenodd"
                          />
                        </svg>
                      </button>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      Criado em {formatarData(pdf.createdAt)} | Atualizado em {formatarData(pdf.updatedAt)}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      Cadastrado por {String(pdf.createdByName || '').trim() || 'Usuário não identificado'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPdfPendenteRemocao(pdf)}
                      className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100 transition"
                    >
                      Remover
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/cotacao/pdfs/${encodeURIComponent(pdf.id)}`)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#3558C8] transition"
                      aria-label={`Abrir ${pdf.nome}`}
                    >
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0zm6.938 0C20.716 7.939 16.892 5 12 5S3.284 7.939 2.062 12C3.284 16.061 7.108 19 12 19s8.716-2.939 9.938-7z"
                        />
                      </svg>
                      <span>Ajustes da cotação</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <Dialog open={Boolean(pdfPendenteRemocao)} onOpenChange={(open) => (!open ? setPdfPendenteRemocao(null) : undefined)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Remover PDF da pré-visualização?</DialogTitle>
              <DialogDescription>
                {pdfPendenteRemocao
                  ? `O PDF "${pdfPendenteRemocao.nome}" será removido da pré-visualização.`
                  : 'Confirme a remoção deste PDF.'}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setPdfPendenteRemocao(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarRemocao}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 transition"
              >
                Confirmar remoção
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
              <DialogTitle>Adicionar grupos na cotação</DialogTitle>
              <DialogDescription>
                Selecione os grupos que deseja incluir no PDF de pré-visualização.
              </DialogDescription>
            </DialogHeader>

            {erroGruposDisponiveis ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erroGruposDisponiveis}</div>
            ) : null}

            {loadingGruposDisponiveis ? (
              <div className="text-sm text-gray-500">Carregando grupos...</div>
            ) : !pdfPendenteAdicionarGrupos ? (
              <div className="text-sm text-gray-500">Nenhum PDF selecionado.</div>
            ) : (
              <div className="space-y-3">
                {(() => {
                  if (gruposDisponiveis.length === 0) {
                    return <div className="text-sm text-gray-500">Nenhum grupo disponível para adicionar agora.</div>;
                  }
                  const idsJaNoPdf = new Set(pdfPendenteAdicionarGrupos.subgrupo.grupos.map((grupo) => grupo.id));
                  const gruposParaAdicionar = gruposDisponiveis
                    .filter((grupo) => !idsJaNoPdf.has(grupo.id))
                    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
                  const termo = normalizarTextoBusca(termoPesquisaGrupo);
                  const gruposFiltrados = !termo
                    ? gruposParaAdicionar
                    : gruposParaAdicionar.filter((grupo) => {
                        const nome = normalizarTextoBusca(grupo.nome);
                        const descricao = normalizarTextoBusca(grupo.descricao || '');
                        return nome.includes(termo) || descricao.includes(termo);
                      });

                  if (gruposParaAdicionar.length === 0) {
                    return <div className="text-sm text-gray-500">Todos os grupos já estão incluídos neste PDF.</div>;
                  }

                  return (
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
                  );
                })()}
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
                disabled={loadingGruposDisponiveis || !pdfPendenteAdicionarGrupos || grupoIdsAdicionar.length === 0}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#3558C8] transition disabled:opacity-60 disabled:hover:bg-[#4169E1]"
              >
                Adicionar
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={backupAberto} onOpenChange={setBackupAberto}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Backup do /cotacao</DialogTitle>
              <DialogDescription>
                Exporta e importa os dados locais desta matriz (pré-visualização, histórico/pedidos e numeradores locais). Não altera o Supabase.
              </DialogDescription>
            </DialogHeader>

            {backupErro ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{backupErro}</div>
            ) : null}

            {backupResumo ? (
              <div className="rounded-xl border border-[#E5E8F0] bg-[#F8FAFF] p-4 text-sm text-gray-700">
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Escopo</p>
                    <p className="mt-1 font-semibold text-gray-900">{backupResumo.scope}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Chaves locais</p>
                    <p className="mt-1 font-semibold text-gray-900">{backupResumo.localKeys}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Tamanho</p>
                    <p className="mt-1 font-semibold text-gray-900">{(backupResumo.bytes / 1024).toFixed(1)} KB</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-sm text-gray-500">Preparando resumo do backup...</div>
            )}

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Se o navegador for limpo/reinstalado, esses dados podem sumir. O backup garante restauração rápida.
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportarBackup(file);
              }}
            />

            <DialogFooter>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
              >
                Importar backup
              </button>
              <button
                type="button"
                onClick={baixarBackup}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#3558C8] transition"
              >
                Exportar backup
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
