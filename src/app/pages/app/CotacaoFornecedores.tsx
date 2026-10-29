import { useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate } from 'react-router';
import CotacaoFlowGuide from '../../components/CotacaoFlowGuide';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import {
  atualizarCotacaoFornecedor,
  criarCotacaoFornecedor,
  excluirCotacaoFornecedor,
  listarCotacaoFornecedores,
  type CotacaoFornecedor,
  type CotacaoFornecedorPdfLayout,
  type PadraoFabricanteLayout,
} from '../../utils/cotacaoFornecedoresApi';
import { listarCotacaoFinalPdfs } from '../../utils/cotacaoFinalPdfs';
import { listarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';
import { extrairTextoDePdf } from '../../services/pdfImport/PdfTextExtractor';
import {
  treinarLayoutPdfFornecedor,
  type PreviaTreinamentoFornecedor,
} from '../../services/pdfImport/FornecedorPdfLayoutTrainer';

type FormState = {
  nome: string;
  cnpj: string;
  responsavel: string;
  telefone: string;
  email: string;
  observacoes: string;
  layoutPdfConfig?: CotacaoFornecedorPdfLayout | null;
};

const emptyForm: FormState = {
  nome: '',
  cnpj: '',
  responsavel: '',
  telefone: '',
  email: '',
  observacoes: '',
  layoutPdfConfig: null,
};

const formatarData = (value?: string) => {
  if (!value) return '-';
  try {
    return new Date(value).toLocaleString('pt-BR');
  } catch {
    return value;
  }
};

const formatarCnpj = (value: string) => {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
};

const formatarTelefone = (value: string) => {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : '';
  if (digits.length <= 3) return `(${digits.slice(0, 2)})${digits.slice(2)}`;
  if (digits.length <= 7) return `(${digits.slice(0, 2)})${digits.slice(2, 3)} ${digits.slice(3)}`;
  return `(${digits.slice(0, 2)})${digits.slice(2, 3)} ${digits.slice(3, 7)}-${digits.slice(7)}`;
};

export default function CotacaoFornecedores() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [fornecedores, setFornecedores] = useState<CotacaoFornecedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [analisandoPdf, setAnalisandoPdf] = useState(false);
  const [previaModal, setPreviaModal] = useState<PreviaTreinamentoFornecedor | null>(null);
  const [layoutEditavel, setLayoutEditavel] = useState<CotacaoFornecedorPdfLayout | null>(null);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [canManageStock, setCanManageStock] = useState(false);

  useEffect(() => {
    const carregar = async () => {
      try {
        setLoading(true);
        setErro(null);
        const fornecedoresData = await listarCotacaoFornecedores();

        setFornecedores(fornecedoresData.fornecedores);
        setCanManageStock(Boolean(fornecedoresData.permissions.canManageStock));
      } catch (error) {
        setErro(error instanceof Error ? error.message : 'Não foi possível carregar os fornecedores.');
      } finally {
        setLoading(false);
      }
    };

    void carregar();
  }, []);

  const [termoBusca, setTermoBusca] = useState('');

  const fornecedoresOrdenados = useMemo(
    () => [...fornecedores].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [fornecedores],
  );

  const fornecedoresFiltrados = useMemo(() => {
    if (!termoBusca.trim()) return fornecedoresOrdenados;
    const termo = termoBusca.toLowerCase().trim();
    return fornecedoresOrdenados.filter((f) => {
      const nome = (f.nome || '').toLowerCase();
      const cnpj = (f.cnpj || '').toLowerCase();
      const responsavel = (f.responsavel || '').toLowerCase();
      const email = (f.email || '').toLowerCase();
      return nome.includes(termo) || cnpj.includes(termo) || responsavel.includes(termo) || email.includes(termo);
    });
  }, [fornecedoresOrdenados, termoBusca]);

  const quantidadePreVisualizacoes = useMemo(() => listarCotacaoPdfBiblioteca().length, []);
  const quantidadeRetornos = useMemo(() => listarCotacaoFinalPdfs().length, []);
  const proximaAcaoFornecedores =
    fornecedores.length === 0
      ? 'Cadastrar pelo menos um fornecedor para facilitar o preenchimento da cotação final.'
      : 'Com os fornecedores prontos, siga para a cotação final e vincule cada retorno ao PDF correto.';

  const resetForm = () => {
    setForm(emptyForm);
    setEditandoId(null);
  };

  const handleSelecionarPdfModelo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setAnalisandoPdf(true);
      setErro(null);
      const arrayBuffer = await file.arrayBuffer();
      const extracao = await extrairTextoDePdf(arrayBuffer);

      if (!extracao.sucesso || extracao.linhas.length === 0) {
        throw new Error(extracao.motivoFalha || 'Não foi possível extrair linhas de texto do PDF selecionado.');
      }

      const treinamento = treinarLayoutPdfFornecedor(extracao.linhas, file.name);
      setPreviaModal(treinamento);
      setLayoutEditavel({ ...treinamento.layout });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao processar PDF modelo.');
    } finally {
      setAnalisandoPdf(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmarCalibracao = () => {
    if (!layoutEditavel) return;
    setForm((current) => ({
      ...current,
      layoutPdfConfig: layoutEditavel,
    }));
    setPreviaModal(null);
    setLayoutEditavel(null);
    setFeedback('Modelo de PDF calibrado com sucesso! Clique em salvar o fornecedor para gravar.');
  };

  const handleRemoverCalibracao = () => {
    setForm((current) => ({
      ...current,
      layoutPdfConfig: null,
    }));
  };

  const handleSubmit = async () => {
    try {
      setSalvando(true);
      setErro(null);
      setFeedback(null);

      const payload = {
        nome: form.nome,
        cnpj: form.cnpj,
        responsavel: form.responsavel,
        telefone: form.telefone,
        email: form.email,
        observacoes: form.observacoes,
        grupoIds: [],
        layoutPdfConfig: form.layoutPdfConfig || null,
      };

      const result = editandoId
        ? await atualizarCotacaoFornecedor(editandoId, payload)
        : await criarCotacaoFornecedor(payload);

      setFornecedores(result.fornecedores);
      setCanManageStock(Boolean(result.permissions.canManageStock));
      setFeedback(editandoId ? 'Fornecedor atualizado com sucesso.' : 'Fornecedor cadastrado com sucesso.');
      resetForm();
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível salvar o fornecedor.');
    } finally {
      setSalvando(false);
    }
  };

  const handleEditar = (fornecedor: CotacaoFornecedor) => {
    setErro(null);
    setFeedback(null);
    setEditandoId(fornecedor.id);
    setForm({
      nome: fornecedor.nome || '',
      cnpj: formatarCnpj(fornecedor.cnpj || ''),
      responsavel: fornecedor.responsavel || '',
      telefone: formatarTelefone(fornecedor.telefone || ''),
      email: fornecedor.email || '',
      observacoes: fornecedor.observacoes || '',
      layoutPdfConfig: fornecedor.layoutPdfConfig || null,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExcluir = async (fornecedor: CotacaoFornecedor) => {
    if (!window.confirm(`Deseja excluir a empresa "${fornecedor.nome}"?`)) return;
    try {
      setExcluindoId(fornecedor.id);
      setErro(null);
      setFeedback(null);
      const result = await excluirCotacaoFornecedor(fornecedor.id);
      setFornecedores(result.fornecedores);
      setCanManageStock(Boolean(result.permissions.canManageStock));
      if (editandoId === fornecedor.id) resetForm();
      setFeedback('Fornecedor excluído com sucesso.');
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível excluir o fornecedor.');
    } finally {
      setExcluindoId(null);
    }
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
            <h1 className="text-gray-900 text-lg font-semibold">Fornecedores de reposição</h1>
            <p className="text-sm text-gray-500 mt-1">
              Cadastre as empresas e seus modelos de PDF para calibração inteligente.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="fornecedores" />

        <CotacaoFlowGuide
          title="Cadastre os fornecedores sem sair do fluxo principal"
          description="Use esta tela como apoio: cadastre ou ajuste a empresa, anexe um PDF modelo para o sistema aprender as colunas e depois volte direto para a cotação final."
          nextStep={proximaAcaoFornecedores}
          metrics={[
            {
              label: 'Fornecedores',
              value: loading ? '-' : fornecedores.length,
              helper: 'Empresas disponíveis para uso.',
              tone: fornecedores.length > 0 ? 'blue' : 'slate',
            },
            {
              label: 'PDFs Calibrados',
              value: fornecedores.filter((f) => Boolean(f.layoutPdfConfig)).length,
              helper: 'Modelos de leitura aprendidos.',
              tone: 'green',
            },
            {
              label: 'Pré-visualizações',
              value: quantidadePreVisualizacoes,
              helper: 'PDFs prontos para serem cotados.',
              tone: quantidadePreVisualizacoes > 0 ? 'amber' : 'slate',
            },
            {
              label: 'Permissão',
              value: canManageStock ? 'Liberada' : 'Consulta',
              helper: canManageStock ? 'Seu perfil pode alterar cadastros.' : 'Seu perfil só pode visualizar.',
              tone: canManageStock ? 'green' : 'amber',
            },
          ]}
          checkpoints={[
            { label: 'Ao menos um fornecedor', done: fornecedores.length > 0 },
            { label: 'Cadastro pronto para uso', done: fornecedores.length > 0 },
            { label: 'Seguir para cotação final', done: fornecedores.length > 0 && quantidadePreVisualizacoes > 0 },
          ]}
          actions={[
            {
              label: 'Ir para cotação final',
              onClick: () => navigate('/cotacao/final'),
            },
            {
              label: 'Abrir pré-visualização',
              onClick: () => navigate('/cotacao/pdfs'),
              variant: 'secondary',
            },
          ]}
        />

        {erro ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{erro}</div> : null}
        {feedback ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 flex items-center justify-between">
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
        {!canManageStock ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
            Seu perfil pode visualizar os fornecedores, mas não possui permissão para alterar este cadastro.
          </div>
        ) : null}

        <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_0.85fr] gap-6 items-start">
          <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#3558C8]">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                      />
                    </svg>
                  </span>
                  <h2 className="text-base font-bold text-gray-900">
                    {editandoId ? 'Editar fornecedor' : 'Cadastrar novo fornecedor'}
                  </h2>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Preencha os dados de contato e vincule um PDF modelo para leitura automática na cotação.
                </p>
              </div>
              {editandoId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancelar edição
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
                  Nome da empresa / Razão Social *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={form.nome}
                    onChange={(e) => setForm((current) => ({ ...current, nome: e.target.value }))}
                    disabled={!canManageStock}
                    placeholder="Ex.: Distribuidora Cirúrgica Alfa Ltda"
                    className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20 disabled:bg-gray-50 disabled:text-gray-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">CNPJ</label>
                <input
                  type="text"
                  value={form.cnpj}
                  onChange={(e) => setForm((current) => ({ ...current, cnpj: formatarCnpj(e.target.value) }))}
                  disabled={!canManageStock}
                  placeholder="00.000.000/0000-00"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20 disabled:bg-gray-50 disabled:text-gray-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
                  Responsável comercial
                </label>
                <input
                  type="text"
                  value={form.responsavel}
                  onChange={(e) => setForm((current) => ({ ...current, responsavel: e.target.value }))}
                  disabled={!canManageStock}
                  placeholder="Nome do representante ou vendedor"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20 disabled:bg-gray-50 disabled:text-gray-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">Telefone / WhatsApp</label>
                <input
                  type="text"
                  value={form.telefone}
                  onChange={(e) => setForm((current) => ({ ...current, telefone: formatarTelefone(e.target.value) }))}
                  disabled={!canManageStock}
                  placeholder="(00) 00000-0000"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20 disabled:bg-gray-50 disabled:text-gray-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">E-mail para cotações</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))}
                  disabled={!canManageStock}
                  placeholder="vendas@fornecedor.com.br"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20 disabled:bg-gray-50 disabled:text-gray-500"
                />
              </div>

              {/* Seção Modelo de PDF do Fornecedor */}
              <div className="md:col-span-2 rounded-xl border border-slate-200/90 bg-[#F8FAFC] p-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </span>
                    <div>
                      <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider">
                        Calibração de Leitura (PDF Modelo)
                      </label>
                      <p className="text-[11px] text-gray-500">
                        O sistema aprende a extrair colunas de orçamento automaticamente deste fornecedor.
                      </p>
                    </div>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => void handleSelecionarPdfModelo(e)}
                    className="hidden"
                    disabled={!canManageStock || analisandoPdf}
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!canManageStock || analisandoPdf}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#3558C8] bg-white px-3.5 py-2 text-xs font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition cursor-pointer disabled:opacity-60"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    {analisandoPdf ? 'Analisando PDF...' : form.layoutPdfConfig ? 'Substituir PDF Modelo' : 'Anexar PDF Modelo'}
                  </button>
                </div>

                {form.layoutPdfConfig ? (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="font-semibold flex items-center gap-1.5">
                        <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                        PDF Modelo Ativo: {form.layoutPdfConfig.amostraNomeArquivo || 'Arquivo calibrado'}
                      </div>
                      <div className="mt-1 text-emerald-800 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-medium">
                          Fabricante: <b>{form.layoutPdfConfig.padraoFabricante || 'Automático'}</b>
                        </span>
                        <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-medium">
                          Delimitador: <b>{form.layoutPdfConfig.delimitador || 'Automático'}</b>
                        </span>
                        {form.layoutPdfConfig.formatoQtdUnitario && form.layoutPdfConfig.formatoQtdUnitario !== 'auto' ? (
                          <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-medium">
                            Embalagem: <b>{form.layoutPdfConfig.formatoQtdUnitario}</b>
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoverCalibracao}
                      disabled={!canManageStock}
                      className="text-red-700 hover:text-red-900 text-xs font-semibold px-2.5 py-1.5 hover:bg-red-100/80 rounded-lg transition cursor-pointer self-start sm:self-center"
                    >
                      Remover calibração
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 rounded-xl border border-dashed border-slate-300 bg-white p-3 text-center text-xs text-gray-500">
                    Nenhum PDF modelo cadastrado. O sistema usará o algoritmo heurístico geral na leitura dos orçamentos deste fornecedor.
                  </div>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">Observações gerais</label>
                <textarea
                  rows={2}
                  value={form.observacoes}
                  onChange={(e) => setForm((current) => ({ ...current, observacoes: e.target.value }))}
                  disabled={!canManageStock}
                  placeholder="Informações úteis sobre prazo de entrega, condições de frete, pagamento ou especialidades..."
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#3558C8] focus:ring-2 focus:ring-[#3558C8]/20 disabled:bg-gray-50 disabled:text-gray-500"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!canManageStock || salvando}
                className="inline-flex items-center gap-2 rounded-xl bg-[#3558C8] px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#2848AF] transition cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span>{salvando ? 'Salvando...' : editandoId ? 'Salvar alterações' : 'Salvar fornecedor'}</span>
              </button>
              <button
                type="button"
                onClick={resetForm}
                disabled={salvando}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer disabled:opacity-60"
              >
                Limpar formulário
              </button>
            </div>
          </section>

          <aside className="space-y-4">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-gray-600 uppercase tracking-wider">Total de Empresas</p>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EEF2FF] text-[#3558C8]">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                    />
                  </svg>
                </span>
              </div>
              <p className="text-3xl font-extrabold mt-2 text-[#3558C8]">{fornecedores.length}</p>
              <p className="text-xs text-gray-500 mt-1">
                {fornecedores.filter((f) => Boolean(f.layoutPdfConfig)).length} com modelo de PDF calibrado para extração rápida.
              </p>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-[#3558C8]">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </span>
                <p className="text-xs font-bold text-gray-700 uppercase tracking-wider">Como funciona o Aprendizado de PDF?</p>
              </div>
              <p className="text-xs text-gray-600 mt-2.5 leading-relaxed">
                Ao anexar uma proposta de exemplo do fornecedor, o sistema identifica se o fabricante fica na coluna ou no final da descrição com hífen, mapeia as quantidades de embalagem (ex: C/100) e garante leitura automática perfeita na etapa de <b>Pedidos</b>.
              </p>
            </div>
          </aside>
        </div>

        <section className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-gray-900">Empresas cadastradas</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                  {fornecedoresFiltrados.length} {fornecedoresFiltrados.length === 1 ? 'empresa' : 'empresas'}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Lista de fornecedores salvos para consultas, cotações e reposição.
              </p>
            </div>

            {/* Busca Instantânea */}
            <div className="relative w-full sm:w-80">
              <input
                type="text"
                value={termoBusca}
                onChange={(e) => setTermoBusca(e.target.value)}
                placeholder="Pesquisar por nome, CNPJ, contato..."
                className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] py-2 pl-9 pr-8 text-xs text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-[#3558C8] focus:bg-white focus:ring-2 focus:ring-[#3558C8]/20"
              />
              <svg className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {termoBusca ? (
                <button
                  type="button"
                  onClick={() => setTermoBusca('')}
                  className="absolute right-2.5 top-2 text-xs font-semibold text-gray-400 hover:text-gray-700 cursor-pointer"
                  title="Limpar busca"
                >
                  ✕
                </button>
              ) : null}
            </div>
          </div>

          {loading ? (
            <div className="px-6 py-12 text-center text-sm text-gray-500">
              <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-solid border-[#3558C8] border-r-transparent mb-2" />
              <p>Carregando fornecedores...</p>
            </div>
          ) : fornecedores.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 mb-3">
                <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h3 className="text-sm font-semibold text-gray-900">Nenhuma empresa cadastrada ainda</h3>
              <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                Cadastre seus primeiros fornecedores acima para automatizar a leitura de PDFs e acelerar as cotações.
              </p>
            </div>
          ) : fornecedoresFiltrados.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">
              Nenhuma empresa encontrada para o termo <strong className="text-gray-900">"{termoBusca}"</strong>.
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => setTermoBusca('')}
                  className="text-xs font-semibold text-[#3558C8] hover:underline cursor-pointer"
                >
                  Limpar filtro de busca
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F3F9]">
              {fornecedoresFiltrados.map((fornecedor) => {
                const partes = (fornecedor.nome || 'E').trim().split(/\s+/);
                const iniciais = partes.length === 1
                  ? partes[0].slice(0, 2).toUpperCase()
                  : (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();

                return (
                  <div key={fornecedor.id} className="px-6 py-5 hover:bg-slate-50/60 transition">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      {/* Avatar e Informações da Empresa */}
                      <div className="flex items-start gap-4">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#3558C8] to-[#1E3A8A] text-white font-bold text-sm shadow-xs">
                          {iniciais}
                        </div>

                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-gray-900">{fornecedor.nome}</h3>
                            {fornecedor.layoutPdfConfig ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <svg className="w-3 h-3 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                                </svg>
                                PDF Calibrado
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                                Leitura Padrão
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                            {fornecedor.cnpj ? (
                              <span className="font-mono text-slate-700">CNPJ: {formatarCnpj(fornecedor.cnpj)}</span>
                            ) : (
                              <span className="text-slate-400">CNPJ não informado</span>
                            )}
                            {fornecedor.responsavel ? (
                              <>
                                <span>•</span>
                                <span className="text-slate-700 font-medium">Contato: {fornecedor.responsavel}</span>
                              </>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {fornecedor.telefone ? (
                              <a
                                href={`tel:${fornecedor.telefone.replace(/\D/g, '')}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-[#EEF2FF] hover:text-[#3558C8] px-2.5 py-1 text-xs text-slate-700 transition"
                                title="Ligar para o fornecedor"
                              >
                                <svg className="w-3 h-3 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                                </svg>
                                <span>{formatarTelefone(fornecedor.telefone)}</span>
                              </a>
                            ) : null}

                            {fornecedor.email ? (
                              <a
                                href={`mailto:${fornecedor.email}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-[#EEF2FF] hover:text-[#3558C8] px-2.5 py-1 text-xs text-slate-700 transition"
                                title="Enviar e-mail para o fornecedor"
                              >
                                <svg className="w-3 h-3 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                </svg>
                                <span>{fornecedor.email}</span>
                              </a>
                            ) : null}

                            <span className="text-[11px] text-gray-400 pl-1">
                              Atualizado em {formatarData(fornecedor.updatedAt)}
                            </span>
                          </div>

                          {fornecedor.observacoes ? (
                            <p className="text-xs text-gray-600 bg-slate-50/80 rounded-lg p-2 border border-slate-100 mt-1 max-w-2xl">
                              <span className="font-semibold text-slate-700">Obs:</span> {fornecedor.observacoes}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {/* Botões de Ação */}
                      <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditar(fornecedor)}
                          disabled={!canManageStock}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#3558C8] bg-white px-3.5 py-2 text-xs font-semibold text-[#3558C8] hover:bg-[#EEF2FF] transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExcluir(fornecedor)}
                          disabled={!canManageStock || excluindoId === fornecedor.id}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          <span>{excluindoId === fornecedor.id ? 'Excluindo...' : 'Excluir'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Modal de Calibração e Prévia do PDF Modelo */}
      {previaModal && layoutEditavel ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-[#F8FAFC] border-b border-[#E5E8F0] flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-gray-900">
                  Calibração de Leitura: {layoutEditavel.amostraNomeArquivo}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Revise o padrão detectado para este fornecedor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviaModal(null)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div>
                <h4 className="text-xs font-semibold uppercase text-gray-500 tracking-wider mb-2">
                  Regras Detectadas Automaticamente
                </h4>
                <div className="space-y-1.5">
                  {previaModal.diagnostico.map((diag, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs text-gray-700 bg-[#EEF2FF] border border-[#C7D2FE] px-3 py-1.5 rounded-lg">
                      <span className="text-[#3558C8] font-bold">✓</span>
                      <span>{diag}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Padrão de Fabricante</label>
                  <select
                    value={layoutEditavel.padraoFabricante || 'auto'}
                    onChange={(e) =>
                      setLayoutEditavel((prev) =>
                        prev ? { ...prev, padraoFabricante: e.target.value as PadraoFabricanteLayout } : null,
                      )
                    }
                    className="w-full rounded-xl border border-[#E5E8F0] bg-white px-3 py-2 text-xs font-medium text-gray-800"
                  >
                    <option value="auto">Automático (Detectado)</option>
                    <option value="sufixo_hifen">No final da descrição com hífen (PRODUTO - MARCA)</option>
                    <option value="coluna_isolada">Coluna isolada (Tabular)</option>
                    <option value="rotulo_explicito">Rótulo explícito (MARCA: / FAB:)</option>
                    <option value="parenteses">Entre parênteses (MARCA)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Delimitador de Colunas</label>
                  <select
                    value={layoutEditavel.delimitador || 'auto'}
                    onChange={(e) =>
                      setLayoutEditavel((prev) =>
                        prev ? { ...prev, delimitador: e.target.value as any } : null,
                      )
                    }
                    className="w-full rounded-xl border border-[#E5E8F0] bg-white px-3 py-2 text-xs font-medium text-gray-800"
                  >
                    <option value="auto">Automático (Detectado)</option>
                    <option value="espaco_duplo">Espaços múltiplos (PDF Tabular)</option>
                    <option value="hifen">Hífen (-)</option>
                    <option value="barra">Barra (/)</option>
                    <option value="pipe">Pipe (|)</option>
                  </select>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase text-gray-500 tracking-wider mb-2">
                  Prévia da Leitura dos Itens de Exemplo
                </h4>
                {previaModal.itensExemplo.length === 0 ? (
                  <p className="text-xs text-gray-500">Nenhum item detectado na amostra.</p>
                ) : (
                  <div className="border border-[#E5E8F0] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8FAFC] border-b border-[#E5E8F0] text-gray-600 font-semibold">
                        <tr>
                          <th className="px-3 py-2">Produto</th>
                          <th className="px-3 py-2">Fabricante</th>
                          <th className="px-3 py-2">Embalagem</th>
                          <th className="px-3 py-2">Preço Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F3F9] text-gray-800">
                        {previaModal.itensExemplo.map((item, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 font-medium">{item.nomeProduto || '-'}</td>
                            <td className="px-3 py-2 text-[#3558C8] font-semibold">{item.fabricante || '-'}</td>
                            <td className="px-3 py-2">{item.unidadeConteudo || '-'}</td>
                            <td className="px-3 py-2 font-mono">{item.valorUnitario || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E5E8F0] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPreviaModal(null)}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-[#F1F3F9]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarCalibracao}
                className="rounded-xl bg-[#4169E1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3558C8]"
              >
                Confirmar e Vincular Modelo
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

