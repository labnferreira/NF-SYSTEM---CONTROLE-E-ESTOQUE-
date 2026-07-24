import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import CotacaoFlowGuide from '../../components/CotacaoFlowGuide';
import CotacaoTabsNav from '../../components/CotacaoTabsNav';
import {
  atualizarCotacaoFornecedor,
  criarCotacaoFornecedor,
  excluirCotacaoFornecedor,
  listarCotacaoFornecedores,
  type CotacaoFornecedor,
} from '../../utils/cotacaoFornecedoresApi';
import { listarCotacaoFinalPdfs } from '../../utils/cotacaoFinalPdfs';
import { listarCotacaoPdfBiblioteca } from '../../utils/cotacaoPdfBiblioteca';

type FormState = {
  nome: string;
  cnpj: string;
  responsavel: string;
  telefone: string;
  email: string;
  observacoes: string;
};

const emptyForm: FormState = {
  nome: '',
  cnpj: '',
  responsavel: '',
  telefone: '',
  email: '',
  observacoes: '',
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
  const [form, setForm] = useState<FormState>(emptyForm);
  const [fornecedores, setFornecedores] = useState<CotacaoFornecedor[]>([]);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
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

  const fornecedoresOrdenados = useMemo(
    () => [...fornecedores].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [fornecedores],
  );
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
            <h1 className="text-gray-900 text-lg font-semibold">Fornecedores de reposição</h1>
            <p className="text-sm text-gray-500 mt-1">
              Cadastre as empresas e volte para a cotação final sem perder o fluxo principal.
            </p>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6">
        <CotacaoTabsNav value="fornecedores" />

        <CotacaoFlowGuide
          title="Cadastre os fornecedores sem sair do fluxo principal"
          description="Use esta tela como apoio: cadastre ou ajuste a empresa e depois volte direto para a cotação final para vincular o PDF recebido."
          nextStep={proximaAcaoFornecedores}
          metrics={[
            {
              label: 'Fornecedores',
              value: loading ? '-' : fornecedores.length,
              helper: 'Empresas disponíveis para uso.',
              tone: fornecedores.length > 0 ? 'blue' : 'slate',
            },
            {
              label: 'Pré-visualizações',
              value: quantidadePreVisualizacoes,
              helper: 'PDFs prontos para serem cotados.',
              tone: quantidadePreVisualizacoes > 0 ? 'amber' : 'slate',
            },
            {
              label: 'Retornos salvos',
              value: quantidadeRetornos,
              helper: 'PDFs já processados na etapa final.',
              tone: quantidadeRetornos > 0 ? 'green' : 'slate',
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
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{feedback}</div>
        ) : null}
        {!canManageStock ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
            Seu perfil pode visualizar os fornecedores, mas não possui permissão para alterar este cadastro.
          </div>
        ) : null}

        <div className="grid grid-cols-1 xl:grid-cols-[1.1fr_0.9fr] gap-6 items-start">
          <section className="bg-white border border-[#E5E8F0] rounded-xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-gray-900">
                  {editandoId ? 'Editar fornecedor' : 'Novo fornecedor'}
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  Cadastre os dados da empresa para usar nas futuras cotações de reposição.
                </p>
              </div>
              {editandoId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition"
                >
                  Cancelar edição
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Nome da empresa</label>
                <input
                  type="text"
                  value={form.nome}
                  onChange={(e) => setForm((current) => ({ ...current, nome: e.target.value }))}
                  disabled={!canManageStock}
                  placeholder="Ex.: Distribuidora Alfa"
                  className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] disabled:bg-gray-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">CNPJ</label>
                <input
                  type="text"
                  value={form.cnpj}
                  onChange={(e) => setForm((current) => ({ ...current, cnpj: formatarCnpj(e.target.value) }))}
                  disabled={!canManageStock}
                  placeholder="xx.xxx.xxx/xxxx-xx"
                  className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] disabled:bg-gray-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Responsável comercial</label>
                <input
                  type="text"
                  value={form.responsavel}
                  onChange={(e) => setForm((current) => ({ ...current, responsavel: e.target.value }))}
                  disabled={!canManageStock}
                  placeholder="Nome do contato"
                  className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] disabled:bg-gray-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Telefone</label>
                <input
                  type="text"
                  value={form.telefone}
                  onChange={(e) => setForm((current) => ({ ...current, telefone: formatarTelefone(e.target.value) }))}
                  disabled={!canManageStock}
                  placeholder="(xx)x xxxx-xxxx"
                  className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] disabled:bg-gray-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">E-mail</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))}
                  disabled={!canManageStock}
                  placeholder="contato@empresa.com"
                  className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] disabled:bg-gray-100"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Observações</label>
                <textarea
                  rows={4}
                  value={form.observacoes}
                  onChange={(e) => setForm((current) => ({ ...current, observacoes: e.target.value }))}
                  disabled={!canManageStock}
                  placeholder="Informações úteis sobre prazo, atendimento, especialidade ou região..."
                  className="w-full rounded-xl border border-[#E5E8F0] bg-[#F8FAFC] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] disabled:bg-gray-100"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!canManageStock || salvando}
                className="rounded-xl bg-[#4169E1] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3558C8] transition disabled:cursor-not-allowed disabled:bg-[#B9C4D6]"
              >
                {salvando ? 'Salvando...' : editandoId ? 'Salvar alterações' : 'Salvar empresa'}
              </button>
              <button
                type="button"
                onClick={resetForm}
                disabled={salvando}
                className="rounded-xl border border-[#E5E8F0] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-[#F8FAFC] transition disabled:cursor-not-allowed disabled:opacity-60"
              >
                Limpar
              </button>
            </div>
          </section>

          <aside className="space-y-4">
            <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Resumo</p>
              <p className="text-2xl font-bold mt-2 text-[#4169E1]">{fornecedores.length}</p>
              <p className="text-sm text-gray-600 mt-1">empresa(s) cadastrada(s) para futuras cotações.</p>
            </div>
            <div className="bg-white border border-[#E5E8F0] rounded-xl p-5">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Preparação do vínculo</p>
              <p className="text-sm text-gray-700 mt-2">
                Esta tela concentra o cadastro base das empresas para uso nas próximas etapas do fluxo de cotação.
              </p>
            </div>
          </aside>
        </div>

        <section className="bg-white border border-[#E5E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8F0]">
            <h2 className="text-base font-semibold text-gray-900">Empresas cadastradas</h2>
            <p className="text-sm text-gray-500 mt-1">Lista de fornecedores já salvos para reposição e cotação.</p>
          </div>

          {loading ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">Carregando fornecedores...</div>
          ) : fornecedoresOrdenados.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-gray-500">Nenhuma empresa cadastrada até o momento.</div>
          ) : (
            <div className="divide-y divide-[#F1F3F9]">
              {fornecedoresOrdenados.map((fornecedor) => (
                <div key={fornecedor.id} className="px-6 py-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-3">
                      <div>
                        <h3 className="text-sm font-semibold text-gray-900">{fornecedor.nome}</h3>
                        <p className="text-sm text-gray-500 mt-1">
                          {fornecedor.cnpj ? formatarCnpj(fornecedor.cnpj) : 'CNPJ não informado'} {fornecedor.responsavel ? `• ${fornecedor.responsavel}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 text-xs text-gray-600">
                        {fornecedor.telefone ? <span className="rounded-full bg-[#F2F4F7] px-3 py-1">{formatarTelefone(fornecedor.telefone)}</span> : null}
                        {fornecedor.email ? <span className="rounded-full bg-[#F2F4F7] px-3 py-1">{fornecedor.email}</span> : null}
                        <span className="rounded-full bg-[#F2F4F7] px-3 py-1">
                          Atualizado em {formatarData(fornecedor.updatedAt)}
                        </span>
                      </div>
                      {fornecedor.observacoes ? <p className="text-sm text-gray-600">{fornecedor.observacoes}</p> : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleEditar(fornecedor)}
                        disabled={!canManageStock}
                        className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-2 text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] transition disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExcluir(fornecedor)}
                        disabled={!canManageStock || excluindoId === fornecedor.id}
                        className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100 transition disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {excluindoId === fornecedor.id ? 'Excluindo...' : 'Excluir'}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
