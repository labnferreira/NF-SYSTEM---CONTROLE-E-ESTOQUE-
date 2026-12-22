import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  alternarStatusUnidade,
  atualizarUnidade,
  criarUnidade,
  excluirUnidade,
  isUnidadeAtiva,
  listarUnidades,
  UnidadeCadastro,
  UnidadeResumo,
} from '../utils/unidadesApi';
import { formatarErro } from '../utils/formatarErro';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { getSession } from '../utils/session';
import { hasModuleAccess } from '../utils/accessControl';
import ConfiguracoesAcessoRestrito from '../components/ConfiguracoesAcessoRestrito';

type EtapaExclusao = 0 | 1 | 2 | 3;

const FORM_INICIAL_UNIDADE: UnidadeCadastro = {
  nome: '',
  cidade: '',
  estado: '',
};

const normalizarEstado = (value: string) =>
  String(value || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 2);

const validarDadosUnidade = (form: UnidadeCadastro) => {
  if (!form.nome.trim()) return 'Informe o nome da unidade.';
  if (!form.cidade.trim()) return 'Informe a cidade da unidade.';
  if (!normalizarEstado(form.estado)) return 'Informe o estado da unidade.';
  if (normalizarEstado(form.estado).length !== 2) return 'Informe a UF com 2 letras.';
  return null;
};

export default function SelecionarUnidade({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const session = getSession();
  const [busca, setBusca] = useState('');
  const [unidades, setUnidades] = useState<UnidadeResumo[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [form, setForm] = useState<UnidadeCadastro>(FORM_INICIAL_UNIDADE);
  const [modalEditarAberto, setModalEditarAberto] = useState(false);
  const [unidadeEditando, setUnidadeEditando] = useState<UnidadeResumo | null>(null);
  const [editForm, setEditForm] = useState<UnidadeCadastro>(FORM_INICIAL_UNIDADE);
  const [modalErro, setModalErro] = useState<string | null>(null);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [excluindoSlug, setExcluindoSlug] = useState('');
  const [etapaExclusao, setEtapaExclusao] = useState<EtapaExclusao>(0);
  const [confirmacaoExclusao, setConfirmacaoExclusao] = useState('');
  const [alternandoStatusSlug, setAlternandoStatusSlug] = useState<string | null>(null);

  const handleVoltar = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/app');
    }
  };

  const carregar = async () => {
    try {
      setLoading(true);
      setErro(null);
      const data = await listarUnidades();
      setUnidades(data);
    } catch (e) {
      setErro(formatarErro(e));
      setUnidades([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregar();
  }, []);

  const limparModalEdicao = () => {
    setModalEditarAberto(false);
    setUnidadeEditando(null);
    setEditForm(FORM_INICIAL_UNIDADE);
    setModalErro(null);
    setEtapaExclusao(0);
    setConfirmacaoExclusao('');
  };

  const abrirModalEdicao = (unidade: UnidadeResumo) => {
    setUnidadeEditando(unidade);
    setEditForm({
      nome: unidade.nome || '',
      cidade: unidade.cidade || '',
      estado: unidade.estado || '',
    });
    setModalErro(null);
    setEtapaExclusao(0);
    setConfirmacaoExclusao('');
    setModalEditarAberto(true);
  };

  const unidadesFiltradas = useMemo(
    () =>
      unidades.filter((u) => {
        const termo = busca.toLowerCase();
        return (
          u.nome.toLowerCase().includes(termo) ||
          u.cidade.toLowerCase().includes(termo) ||
          String(u.estado || '')
            .toLowerCase()
            .includes(termo) ||
          u.slug.toLowerCase().includes(termo)
        );
      }),
    [busca, unidades],
  );

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;

    try {
      const mensagemErro = validarDadosUnidade(form);
      if (mensagemErro) {
        setErro(mensagemErro);
        return;
      }

      setSalvando(true);
      setErro(null);
      setFeedback(null);
      await criarUnidade({
        nome: form.nome.trim(),
        cidade: form.cidade.trim(),
        estado: normalizarEstado(form.estado),
      });
      setForm(FORM_INICIAL_UNIDADE);
      setFeedback('Unidade cadastrada com sucesso.');
      await carregar();
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setSalvando(false);
    }
  };

  const onSalvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unidadeEditando || salvandoEdicao || excluindoSlug) return;

    try {
      const mensagemErro = validarDadosUnidade(editForm);
      if (mensagemErro) {
        setModalErro(mensagemErro);
        return;
      }

      setSalvandoEdicao(true);
      setModalErro(null);
      setErro(null);
      setFeedback(null);

      await atualizarUnidade(unidadeEditando.slug, {
        nome: editForm.nome.trim(),
        cidade: editForm.cidade.trim(),
        estado: normalizarEstado(editForm.estado),
      });

      limparModalEdicao();
      setFeedback('Unidade atualizada com sucesso.');
      await carregar();
    } catch (e) {
      setModalErro(formatarErro(e));
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const onExcluirUnidade = async () => {
    if (!unidadeEditando || excluindoSlug) return;

    try {
      setExcluindoSlug(unidadeEditando.slug);
      setModalErro(null);
      setErro(null);
      setFeedback(null);

      await excluirUnidade(unidadeEditando.slug);

      limparModalEdicao();
      setFeedback('Unidade excluída com sucesso.');
      await carregar();
    } catch (e) {
      setModalErro(formatarErro(e));
    } finally {
      setExcluindoSlug('');
    }
  };

  const onAlternarStatus = async (unidade: UnidadeResumo) => {
    const statusAtual = isUnidadeAtiva(unidade);
    const novoStatus = !statusAtual;
    try {
      setAlternandoStatusSlug(unidade.slug);
      setErro(null);
      setFeedback(null);
      await alternarStatusUnidade(unidade, novoStatus);
      setFeedback(
        novoStatus
          ? `Unidade "${unidade.nome}" reativada com sucesso. Os usuários desta unidade agora têm acesso.`
          : `Unidade "${unidade.nome}" desativada com sucesso. Os usuários vinculados foram bloqueados temporariamente.`,
      );
      await carregar();
    } catch (e) {
      setErro(formatarErro(e));
    } finally {
      setAlternandoStatusSlug(null);
    }
  };

  const slugConfirmado =
    confirmacaoExclusao.trim().toLowerCase() === String(unidadeEditando?.slug || '').trim().toLowerCase();

  if (!hasModuleAccess(session, 'configuracoes', 'read')) {
    return (
      <ConfiguracoesAcessoRestrito descricao="O seu perfil atual não possui permissão para cadastrar, editar e organizar as unidades vinculadas à matriz." />
    );
  }

  return (
    <>
      <div className={embedded ? '' : 'min-h-screen bg-[#F5F7FB]'}>
        {!embedded ? (
          <header className="bg-white border-b border-[#E5E8F0]">
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={handleVoltar}
                  className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 transition"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                  </svg>
                  Voltar
                </button>
                <div className="h-5 w-px bg-[#E5E8F0]" />
                <div className="w-9 h-9 bg-[#4169E1] rounded-lg flex items-center justify-center">
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-2 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <div>
                  <h1 className="text-gray-900 font-semibold">Unidades</h1>
                  <p className="text-xs text-gray-400">{unidades.length} {unidades.length === 1 ? 'unidade cadastrada' : 'unidades cadastradas'}</p>
                </div>
              </div>
            </div>
          </header>
        ) : null}

        <div className={embedded ? '' : 'p-6 max-w-6xl mx-auto'}>
          <div className="grid grid-cols-1 xl:grid-cols-[1.3fr_0.9fr] gap-5">
            <div>
              {erro && (
                <div className="mb-5 px-5 py-3 rounded-lg text-sm font-medium bg-red-50 text-red-700 border border-red-200">
                  {erro}
                </div>
              )}

              {feedback && (
                <div className="mb-5 px-5 py-3 rounded-lg text-sm font-medium bg-green-50 text-green-700 border border-green-200">
                  {feedback}
                </div>
              )}

              <div className="bg-white rounded-xl border border-[#E5E8F0] px-5 py-4 mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="relative w-full sm:max-w-md">
                  <svg className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <input
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar unidade, cidade, estado ou slug..."
                    className="w-full pl-10 pr-4 py-2.5 border border-[#E5E8F0] rounded-lg focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none bg-[#F5F7FB] text-sm transition"
                    autoFocus
                  />
                </div>
                <div className="inline-flex items-center gap-2 rounded-lg border border-[#E5E8F0] bg-[#F5F7FB] px-3.5 py-2 text-xs font-medium text-gray-600 shrink-0">
                  <span>Total de unidades:</span>
                  <span className="text-sm font-bold text-gray-900">{unidades.length}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {loading ? (
                  <div className="col-span-full py-14 text-center text-gray-400">Carregando unidades...</div>
                ) : (
                  unidadesFiltradas.map((unidade) => {
                    const ativa = isUnidadeAtiva(unidade);
                    const alternando = alternandoStatusSlug === unidade.slug;

                    return (
                      <div
                        key={unidade.slug}
                        className={`bg-white border rounded-xl p-5 transition flex flex-col justify-between ${
                          ativa
                            ? 'border-[#E5E8F0] hover:border-[#4169E1]/30 hover:shadow-sm'
                            : 'border-zinc-300 bg-zinc-50/70 opacity-90'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                  ativa ? 'bg-[#EEF2FF] text-[#4169E1]' : 'bg-zinc-200 text-zinc-500'
                                }`}
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-2 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                                  />
                                </svg>
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-gray-900 leading-tight truncate">{unidade.nome}</p>
                                <p className="text-xs text-gray-400 mt-0.5 truncate">
                                  {unidade.estado ? `${unidade.cidade} - ${unidade.estado}` : unidade.cidade}
                                </p>
                              </div>
                            </div>

                            {/* Badge de Status Ativa/Desativada */}
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                                ativa
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${ativa ? 'bg-emerald-500' : 'bg-rose-500'}`}
                              />
                              {ativa ? 'Ativa' : 'Desativada'}
                            </span>
                          </div>

                          <p className="text-[11px] text-[#4169E1] font-mono truncate mb-4">slug: {unidade.slug}</p>
                        </div>

                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={() => navigate(`/dashboard-unidade/${unidade.slug}`)}
                              className="flex items-center justify-center gap-1.5 px-3 py-2 border border-[#E5E8F0] hover:border-[#4169E1]/30 hover:bg-[#F5F7FB] text-gray-700 rounded-lg text-xs font-medium transition"
                            >
                              Dashboard
                            </button>
                            <button
                              onClick={() => navigate(`/estoque-unidade/${unidade.slug}`)}
                              className="flex items-center justify-center gap-1.5 px-3 py-2 bg-[#4169E1] hover:bg-[#3558C8] text-white rounded-lg text-xs font-medium transition"
                            >
                              Abrir estoque
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => abrirModalEdicao(unidade)}
                              className="px-2.5 py-1.5 border border-[#D9E2FF] text-[#4169E1] hover:bg-[#EEF2FF] rounded-lg text-xs font-medium transition text-center truncate"
                            >
                              Editar
                            </button>

                            {/* Botão de Ativar / Desativar Unidade */}
                            <button
                              type="button"
                              disabled={alternando}
                              onClick={() => onAlternarStatus(unidade)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition text-center truncate border disabled:opacity-50 ${
                                ativa
                                  ? 'border-rose-200 text-rose-700 bg-rose-50/50 hover:bg-rose-100/70'
                                  : 'border-emerald-200 text-emerald-700 bg-emerald-50/50 hover:bg-emerald-100/70'
                              }`}
                              title={
                                ativa
                                  ? 'Desativar unidade e suspender acessos dos usuários vinculados'
                                  : 'Reativar unidade e liberar acessos'
                              }
                            >
                              {alternando ? 'Atualizando...' : ativa ? 'Desativar' : 'Reativar'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {!loading && unidadesFiltradas.length === 0 && (
                  <div className="col-span-full py-14 text-center">
                    <p className="text-gray-400">Nenhuma unidade encontrada para "{busca}"</p>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#E5E8F0] p-5 h-fit">
              <div className="mb-4">
                <h2 className="text-gray-900 font-semibold">Cadastrar unidade</h2>
                <p className="text-xs text-gray-500 mt-1">
                  Informe o nome da unidade, a cidade e o estado. O slug é gerado automaticamente.
                </p>
              </div>

              <form onSubmit={onSubmit} className="space-y-3">
                <div>
                  <label className="block text-sm text-gray-600 mb-1.5">Nome da unidade</label>
                  <input
                    type="text"
                    value={form.nome}
                    onChange={(e) => setForm((prev) => ({ ...prev, nome: e.target.value }))}
                    className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                    placeholder="Ex.: Jatobá"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm text-gray-600 mb-1.5">Cidade</label>
                  <input
                    type="text"
                    value={form.cidade}
                    onChange={(e) => setForm((prev) => ({ ...prev, cidade: e.target.value }))}
                    className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                    placeholder="Ex.: Patos"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm text-gray-600 mb-1.5">Estado</label>
                  <input
                    type="text"
                    value={form.estado}
                    onChange={(e) => setForm((prev) => ({ ...prev, estado: normalizarEstado(e.target.value) }))}
                    className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none uppercase"
                    placeholder="Ex.: PB"
                    maxLength={2}
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={salvando}
                  className="w-full px-4 py-3 bg-[#4169E1] hover:bg-[#3558C8] disabled:opacity-70 text-white rounded-lg text-sm font-medium transition"
                >
                  {salvando ? 'Cadastrando unidade...' : 'Cadastrar unidade'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>

      <Dialog
        open={modalEditarAberto}
        onOpenChange={(open) => {
          if (!open && !salvandoEdicao && !excluindoSlug) {
            limparModalEdicao();
            return;
          }
          if (open) setModalEditarAberto(true);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Editar unidade</DialogTitle>
            <DialogDescription>
              Atualize os dados da unidade. O slug <span className="font-medium text-gray-700">{unidadeEditando?.slug}</span> será mantido.
            </DialogDescription>
          </DialogHeader>

          {modalErro && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{modalErro}</div>
          )}

          <form onSubmit={onSalvarEdicao} className="space-y-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1.5">Nome da unidade</label>
              <input
                type="text"
                value={editForm.nome}
                onChange={(e) => setEditForm((prev) => ({ ...prev, nome: e.target.value }))}
                className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                placeholder="Ex.: Jatobá"
                required
              />
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1.5">Cidade</label>
              <input
                type="text"
                value={editForm.cidade}
                onChange={(e) => setEditForm((prev) => ({ ...prev, cidade: e.target.value }))}
                className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
                placeholder="Ex.: Patos"
                required
              />
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1.5">Estado</label>
              <input
                type="text"
                value={editForm.estado}
                onChange={(e) => setEditForm((prev) => ({ ...prev, estado: normalizarEstado(e.target.value) }))}
                className="w-full px-4 py-3 border border-[#E5E8F0] rounded-lg bg-[#F5F7FB] focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none uppercase"
                placeholder="Ex.: PB"
                maxLength={2}
                required
              />
            </div>

            <DialogFooter>
              <button
                type="button"
                onClick={limparModalEdicao}
                disabled={salvandoEdicao || Boolean(excluindoSlug)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvandoEdicao || Boolean(excluindoSlug)}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition disabled:opacity-60"
              >
                {salvandoEdicao ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </DialogFooter>
          </form>

          <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-red-700">Excluir unidade</h3>
                <p className="mt-1 text-xs text-red-600">
                  Use esta opção apenas quando tiver certeza. A exclusão só é permitida se não houver vínculos ativos.
                </p>
              </div>
              {etapaExclusao === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setModalErro(null);
                    setEtapaExclusao(1);
                  }}
                  disabled={salvandoEdicao || Boolean(excluindoSlug)}
                  className="shrink-0 rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 transition disabled:opacity-60"
                >
                  Iniciar exclusão
                </button>
              )}
            </div>

            {etapaExclusao > 0 && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  {[1, 2, 3].map((step) => {
                    const ativo = step === etapaExclusao;
                    const concluido = step < etapaExclusao;
                    return (
                      <div
                        key={step}
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold shadow-sm ${
                          ativo || concluido ? 'bg-red-600 text-white' : 'bg-white text-red-400 border border-red-200'
                        }`}
                      >
                        {step}
                      </div>
                    );
                  })}
                </div>

                {etapaExclusao === 1 && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-sm text-gray-700">
                      Etapa 1 de 3: confirme que deseja prosseguir para a exclusão da unidade{' '}
                      <span className="font-semibold">{unidadeEditando?.nome}</span>.
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEtapaExclusao(0)}
                        className="flex-1 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-100 transition"
                      >
                        Cancelar exclusão
                      </button>
                      <button
                        type="button"
                        onClick={() => setEtapaExclusao(2)}
                        className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 transition"
                      >
                        Continuar
                      </button>
                    </div>
                  </div>
                )}

                {etapaExclusao === 2 && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-sm text-gray-700">
                      Etapa 2 de 3: digite o slug <span className="font-semibold">{unidadeEditando?.slug}</span> para liberar a última confirmação.
                    </div>
                    <input
                      type="text"
                      value={confirmacaoExclusao}
                      onChange={(e) => setConfirmacaoExclusao(e.target.value)}
                      placeholder="Digite o slug da unidade"
                      className="w-full rounded-lg border border-red-200 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-red-200"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEtapaExclusao(1)}
                        className="flex-1 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-100 transition"
                      >
                        Voltar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEtapaExclusao(3)}
                        disabled={!slugConfirmado}
                        className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 transition disabled:cursor-not-allowed disabled:bg-red-300 disabled:text-white"
                      >
                        Ir para etapa final
                      </button>
                    </div>
                  </div>
                )}

                {etapaExclusao === 3 && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-red-200 bg-white px-4 py-3 text-sm text-gray-700">
                      Etapa 3 de 3: exclusão final da unidade <span className="font-semibold">{unidadeEditando?.nome}</span>. Esta ação é irreversível.
                    </div>
                    <div className="grid grid-cols-1 gap-2 rounded-lg border border-red-100 bg-white px-4 py-3 text-xs text-gray-600">
                      <p>
                        <span className="font-medium text-gray-900">Slug:</span> {unidadeEditando?.slug}
                      </p>
                      <p>
                        <span className="font-medium text-gray-900">Cidade:</span> {unidadeEditando?.cidade}
                        {unidadeEditando?.estado ? ` - ${unidadeEditando.estado}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEtapaExclusao(2)}
                        disabled={Boolean(excluindoSlug)}
                        className="flex-1 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-100 transition disabled:opacity-60"
                      >
                        Voltar
                      </button>
                      <button
                        type="button"
                        onClick={onExcluirUnidade}
                        disabled={Boolean(excluindoSlug)}
                        className="flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 transition disabled:opacity-60"
                      >
                        {excluindoSlug ? 'Excluindo...' : 'Excluir definitivamente'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
