import { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Search,
  Plus,
  Phone,
  Calendar,
  CreditCard,
  Edit2,
  Trash2,
  X,
  Check,
  User,
  ArrowRight,
  ShieldCheck,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { useIsMobile } from '../../components/ui/use-mobile';

export interface Paciente {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  email?: string;
  dataNascimento: string;
  sexo: 'M' | 'F' | 'Outro';
  convenio: string;
  numeroCarteirinha?: string;
  endereco?: string;
  observacoes?: string;
  criadoEm: string;
  ultimoAtendimento?: string;
}

const STORAGE_KEY = 'nfsystem-pacientes';

const PACIENTES_SEED: Paciente[] = [
  {
    id: 'pac-1',
    nome: 'Maria Eduarda Oliveira Santos',
    cpf: '123.456.789-01',
    telefone: '(11) 98765-4321',
    email: 'maria.santos@email.com',
    dataNascimento: '1988-05-14',
    sexo: 'F',
    convenio: 'Unimed',
    numeroCarteirinha: '0054-9821-3312',
    endereco: 'Rua das Flores, 120 - Centro',
    observacoes: 'Jejum prolongado recomendado.',
    criadoEm: '2026-01-10T09:00:00Z',
    ultimoAtendimento: '2026-03-24',
  },
  {
    id: 'pac-2',
    nome: 'Carlos Eduardo Ferreira da Silva',
    cpf: '234.567.890-12',
    telefone: '(11) 97654-3210',
    email: 'carlos.ferreira@email.com',
    dataNascimento: '1975-11-20',
    sexo: 'M',
    convenio: 'SUS',
    numeroCarteirinha: '7023-8812-4410',
    endereco: 'Av. Brasil, 450 - Jardim Paulista',
    observacoes: 'Hipertenso.',
    criadoEm: '2026-01-15T14:30:00Z',
    ultimoAtendimento: '2026-03-22',
  },
  {
    id: 'pac-3',
    nome: 'Ana Clara Albuquerque',
    cpf: '345.678.901-23',
    telefone: '(11) 96543-2109',
    email: 'anaclara@email.com',
    dataNascimento: '1995-02-08',
    sexo: 'F',
    convenio: 'Particular',
    endereco: 'Alameda Santos, 890 - Paraíso',
    observacoes: '',
    criadoEm: '2026-02-01T10:15:00Z',
    ultimoAtendimento: '2026-03-20',
  },
  {
    id: 'pac-4',
    nome: 'Roberto Mendes de Souza',
    cpf: '456.789.012-34',
    telefone: '(11) 95432-1098',
    email: 'roberto.mendes@email.com',
    dataNascimento: '1962-08-30',
    sexo: 'M',
    convenio: 'Bradesco Saúde',
    numeroCarteirinha: '8910-4421-1200',
    endereco: 'Rua Bela Cintra, 230 - Consolação',
    observacoes: 'Paciente idoso com dificuldade de locomoção.',
    criadoEm: '2026-02-12T16:00:00Z',
    ultimoAtendimento: '2026-03-18',
  },
  {
    id: 'pac-5',
    nome: 'Juliana Beatriz Costa Lima',
    cpf: '567.890.123-45',
    telefone: '(11) 94321-0987',
    email: 'juliana.costa@email.com',
    dataNascimento: '2001-04-12',
    sexo: 'F',
    convenio: 'SulAmérica',
    numeroCarteirinha: '3312-7789-0091',
    endereco: 'Rua Augusta, 1500 - Cerqueira César',
    observacoes: 'Alergia a iodo.',
    criadoEm: '2026-02-20T11:20:00Z',
    ultimoAtendimento: '2026-03-15',
  },
];

const CONVENIOS_DISPONIVEIS = [
  'Particular',
  'SUS',
  'Unimed',
  'Bradesco Saúde',
  'SulAmérica',
  'Amil',
  'NotreDame Intermédica',
  'Cassi',
  'Outro',
];

const formatarCPF = (valor: string) => {
  const v = valor.replace(/\D/g, '').slice(0, 11);
  if (v.length <= 3) return v;
  if (v.length <= 6) return `${v.slice(0, 3)}.${v.slice(3)}`;
  if (v.length <= 9) return `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6)}`;
  return `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9, 11)}`;
};

const formatarTelefone = (valor: string) => {
  const v = valor.replace(/\D/g, '').slice(0, 11);
  if (v.length <= 2) return v ? `(${v}` : '';
  if (v.length <= 6) return `(${v.slice(0, 2)}) ${v.slice(2)}`;
  if (v.length <= 10) return `(${v.slice(0, 2)}) ${v.slice(2, 6)}-${v.slice(6)}`;
  return `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7, 11)}`;
};

const calcularIdade = (dataNasc: string) => {
  if (!dataNasc) return '';
  const hoje = new Date();
  const nasc = new Date(dataNasc);
  let anos = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) {
    anos--;
  }
  return anos >= 0 ? `${anos} anos` : '';
};

export default function Pacientes() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroConvenio, setFiltroConvenio] = useState<string>('todos');
  const [modalAberto, setModalAberto] = useState(false);
  const [pacienteEmEdicao, setPacienteEmEdicao] = useState<Paciente | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form State
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [sexo, setSexo] = useState<'M' | 'F' | 'Outro'>('F');
  const [convenio, setConvenio] = useState('Particular');
  const [numeroCarteirinha, setNumeroCarteirinha] = useState('');
  const [endereco, setEndereco] = useState('');
  const [observacoes, setObservacoes] = useState('');

  // Carregar dados
  useEffect(() => {
    try {
      const salvo = localStorage.getItem(STORAGE_KEY);
      if (salvo) {
        const dados = JSON.parse(salvo);
        if (Array.isArray(dados) && dados.length > 0) {
          setPacientes(dados);
          return;
        }
      }
      setPacientes(PACIENTES_SEED);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(PACIENTES_SEED));
    } catch {
      setPacientes(PACIENTES_SEED);
    }
  }, []);

  // Salvar alterações
  const persistirPacientes = (lista: Paciente[]) => {
    setPacientes(lista);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lista));
    } catch {
      // Ignorar quota
    }
  };

  const abrirModalNovo = () => {
    setPacienteEmEdicao(null);
    setNome('');
    setCpf('');
    setTelefone('');
    setEmail('');
    setDataNascimento('');
    setSexo('F');
    setConvenio('Particular');
    setNumeroCarteirinha('');
    setEndereco('');
    setObservacoes('');
    setModalAberto(true);
  };

  const abrirModalEditar = (paciente: Paciente) => {
    setPacienteEmEdicao(paciente);
    setNome(paciente.nome);
    setCpf(paciente.cpf);
    setTelefone(paciente.telefone);
    setEmail(paciente.email || '');
    setDataNascimento(paciente.dataNascimento || '');
    setSexo(paciente.sexo);
    setConvenio(paciente.convenio);
    setNumeroCarteirinha(paciente.numeroCarteirinha || '');
    setEndereco(paciente.endereco || '');
    setObservacoes(paciente.observacoes || '');
    setModalAberto(true);
  };

  const fecharModal = () => {
    setModalAberto(false);
    setPacienteEmEdicao(null);
  };

  const salvarPaciente = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;

    if (pacienteEmEdicao) {
      const atualizados = pacientes.map((p) =>
        p.id === pacienteEmEdicao.id
          ? {
              ...p,
              nome: nome.trim(),
              cpf: cpf.trim(),
              telefone: telefone.trim(),
              email: email.trim(),
              dataNascimento,
              sexo,
              convenio,
              numeroCarteirinha: numeroCarteirinha.trim(),
              endereco: endereco.trim(),
              observacoes: observacoes.trim(),
            }
          : p,
      );
      persistirPacientes(atualizados);
      setFeedback('Paciente atualizado com sucesso.');
    } else {
      const novo: Paciente = {
        id: `pac-${Date.now()}`,
        nome: nome.trim(),
        cpf: cpf.trim(),
        telefone: telefone.trim(),
        email: email.trim(),
        dataNascimento,
        sexo,
        convenio,
        numeroCarteirinha: numeroCarteirinha.trim(),
        endereco: endereco.trim(),
        observacoes: observacoes.trim(),
        criadoEm: new Date().toISOString(),
        ultimoAtendimento: new Date().toISOString().split('T')[0],
      };
      persistirPacientes([novo, ...pacientes]);
      setFeedback('Paciente cadastrado com sucesso.');
    }

    fecharModal();
    setTimeout(() => setFeedback(null), 3500);
  };

  const removerPaciente = (id: string, nomePaciente: string) => {
    if (confirm(`Deseja realmente remover o cadastro de ${nomePaciente}?`)) {
      const filtrados = pacientes.filter((p) => p.id !== id);
      persistirPacientes(filtrados);
      setFeedback('Paciente removido com sucesso.');
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  const agendarParaPaciente = (paciente: Paciente) => {
    navigate(`/app/agenda?pacienteNome=${encodeURIComponent(paciente.nome)}&telefone=${encodeURIComponent(paciente.telefone)}`);
  };

  // Filtragem
  const pacientesFiltrados = useMemo(() => {
    return pacientes.filter((p) => {
      const termo = busca.toLowerCase().trim();
      const bateuBusca =
        !termo ||
        p.nome.toLowerCase().includes(termo) ||
        p.cpf.includes(termo) ||
        p.telefone.includes(termo);

      if (!bateuBusca) return false;

      if (filtroConvenio === 'particular') return p.convenio === 'Particular';
      if (filtroConvenio === 'sus') return p.convenio === 'SUS';
      if (filtroConvenio === 'convenio') return p.convenio !== 'Particular' && p.convenio !== 'SUS';

      return true;
    });
  }, [pacientes, busca, filtroConvenio]);

  // Métricas
  const metricas = useMemo(() => {
    const total = pacientes.length;
    const particular = pacientes.filter((p) => p.convenio === 'Particular').length;
    const sus = pacientes.filter((p) => p.convenio === 'SUS').length;
    const convenios = total - particular - sus;
    return { total, particular, sus, convenios };
  }, [pacientes]);

  return (
    <div className="space-y-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {/* Cabeçalho */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <Users className="h-5 w-5" />
            </div>
            <h1 className="text-gray-900 text-lg sm:text-xl font-bold">Pacientes</h1>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Cadastro completo, busca por CPF e histórico de atendimentos laboratoriais.
          </p>
        </div>

        <button
          type="button"
          onClick={abrirModalNovo}
          className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Novo Paciente</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-600 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700 p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Cards de Métricas */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5E8F0] rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Total de Pacientes</div>
          <div className="mt-1 text-2xl font-bold text-gray-900">{metricas.total}</div>
        </div>
        <div className="bg-white border border-emerald-100 bg-emerald-50/30 rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-emerald-700">Particular</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">{metricas.particular}</div>
        </div>
        <div className="bg-white border border-blue-100 bg-blue-50/30 rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-blue-700">SUS</div>
          <div className="mt-1 text-2xl font-bold text-blue-700">{metricas.sus}</div>
        </div>
        <div className="bg-white border border-purple-100 bg-purple-50/30 rounded-xl p-4 shadow-xs">
          <div className="text-xs font-medium text-purple-700">Convênios</div>
          <div className="mt-1 text-2xl font-bold text-purple-700">{metricas.convenios}</div>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="bg-white border border-[#E5E8F0] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por nome, CPF ou telefone..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full pl-10 pr-9 min-h-[44px] text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca('')}
              className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 p-1"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filtros rápidos em pills horizontais */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider mr-1 shrink-0">
            Filtro:
          </span>
          {[
            { id: 'todos', label: 'Todos' },
            { id: 'particular', label: 'Particular' },
            { id: 'sus', label: 'SUS' },
            { id: 'convenio', label: 'Outros Convênios' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroConvenio(f.id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                filtroConvenio === f.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {f.label}
            </button>
          ))}
          <span className="text-xs text-gray-400 ml-auto shrink-0">
            {pacientesFiltrados.length} {pacientesFiltrados.length === 1 ? 'encontrado' : 'encontrados'}
          </span>
        </div>
      </div>

      {/* Listagem de Pacientes */}
      {isMobile ? (
        /* Modo Mobile: Cards verticais touch-friendly */
        <div className="space-y-3">
          {pacientesFiltrados.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-2xl border border-gray-200 text-gray-400 text-sm">
              Nenhum paciente encontrado com os filtros aplicados.
            </div>
          ) : (
            pacientesFiltrados.map((p) => {
              const idade = calcularIdade(p.dataNascimento);
              return (
                <div
                  key={p.id}
                  className="bg-white border border-[#E5E8F0] rounded-2xl p-4 shadow-xs space-y-3.5"
                >
                  {/* Topo do Card */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-11 rounded-full bg-gradient-to-tr from-indigo-600 to-indigo-400 text-white font-bold flex items-center justify-center text-sm shadow-xs shrink-0">
                        {p.nome.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-bold text-gray-900 text-sm leading-snug line-clamp-1">
                          {p.nome}
                        </div>
                        <div className="text-xs text-gray-500 font-mono mt-0.5">
                          CPF: {p.cpf || 'Não informado'}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 border ${
                        p.convenio === 'Particular'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : p.convenio === 'SUS'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-purple-50 text-purple-700 border-purple-200'
                      }`}
                    >
                      {p.convenio}
                    </span>
                  </div>

                  {/* Informações detalhadas em grade */}
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/80 p-2.5 rounded-xl border border-gray-100">
                    <a
                      href={`tel:${p.telefone.replace(/\D/g, '')}`}
                      className="flex items-center gap-1.5 text-indigo-700 font-medium hover:underline truncate"
                    >
                      <Phone className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">{p.telefone || 'Sem telefone'}</span>
                    </a>

                    <div className="flex items-center gap-1.5 text-gray-600 truncate">
                      <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                      <span className="truncate">{idade || 'Idade n/d'}</span>
                    </div>

                    {p.ultimoAtendimento && (
                      <div className="col-span-2 flex items-center gap-1.5 text-gray-500 text-[11px] pt-1 border-t border-gray-200/50">
                        <Clock className="h-3 w-3 text-gray-400 shrink-0" />
                        <span>Último atendimento: {p.ultimoAtendimento}</span>
                      </div>
                    )}
                  </div>

                  {/* Ações Mobile touch-friendly (>= 44px) */}
                  <div className="pt-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => agendarParaPaciente(p)}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition border border-indigo-200"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Agendar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => abrirModalEditar(p)}
                      className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-xs flex items-center justify-center gap-1 transition"
                      title="Editar cadastro"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => removerPaciente(p.id, p.nome)}
                      className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 font-semibold text-xs flex items-center justify-center transition border border-red-100"
                      title="Excluir paciente"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Modo Desktop: Tabela clássica completa */
        <div className="bg-white border border-[#E5E8F0] rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm divide-y divide-gray-200">
              <thead className="bg-gray-50/80 text-gray-500 text-xs font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3.5">Paciente</th>
                  <th className="px-6 py-3.5">CPF</th>
                  <th className="px-6 py-3.5">Contato</th>
                  <th className="px-6 py-3.5">Convênio</th>
                  <th className="px-6 py-3.5">Idade / Nasc.</th>
                  <th className="px-6 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {pacientesFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-gray-400">
                      Nenhum paciente encontrado com os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  pacientesFiltrados.map((p) => {
                    const idade = calcularIdade(p.dataNascimento);
                    return (
                      <tr key={p.id} className="hover:bg-gray-50/60 transition">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-xs shrink-0">
                              {p.nome.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-semibold text-gray-900 leading-snug">{p.nome}</div>
                              {p.email && <div className="text-xs text-gray-400">{p.email}</div>}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-xs font-mono text-gray-600">{p.cpf}</td>
                        <td className="px-6 py-4 text-xs text-gray-700">{p.telefone}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                              p.convenio === 'Particular'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : p.convenio === 'SUS'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-purple-50 text-purple-700 border-purple-200'
                            }`}
                          >
                            {p.convenio}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-xs text-gray-600">
                          {p.dataNascimento ? `${p.dataNascimento} (${idade})` : '—'}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => agendarParaPaciente(p)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition"
                            >
                              Agendar
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirModalEditar(p)}
                              className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-gray-100 rounded-lg transition"
                              title="Editar"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removerPaciente(p.id, p.nome)}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                              title="Remover"
                            >
                              <Trash2 className="h-4 w-4" />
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
      )}

      {/* Modal / Drawer de Cadastro e Edição */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-gray-200 shadow-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 my-0 sm:my-auto max-h-[92dvh] flex flex-col pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6">
            {/* Cabeçalho do Modal */}
            <div className="flex items-center justify-between border-b pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <User className="h-4 w-4" />
                </div>
                <h2 className="text-base font-bold text-gray-900">
                  {pacienteEmEdicao ? 'Editar Paciente' : 'Novo Paciente'}
                </h2>
              </div>
              <button
                type="button"
                onClick={fecharModal}
                className="text-gray-400 hover:text-gray-600 p-2 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Conteúdo do Formulário */}
            <form onSubmit={salvarPaciente} className="space-y-4 overflow-y-auto pr-1 flex-1">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Maria Eduarda Oliveira"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    CPF
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="000.000.000-00"
                    value={cpf}
                    onChange={(e) => setCpf(formatarCPF(e.target.value))}
                    className="w-full min-h-[44px] px-3 text-sm font-mono rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Telefone / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    placeholder="(00) 00000-0000"
                    value={telefone}
                    onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
                    className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Data de Nascimento
                  </label>
                  <input
                    type="date"
                    value={dataNascimento}
                    onChange={(e) => setDataNascimento(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Sexo
                  </label>
                  <select
                    value={sexo}
                    onChange={(e) => setSexo(e.target.value as 'M' | 'F' | 'Outro')}
                    className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 bg-white"
                  >
                    <option value="F">Feminino</option>
                    <option value="M">Masculino</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Convênio
                  </label>
                  <select
                    value={convenio}
                    onChange={(e) => setConvenio(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 bg-white"
                  >
                    {CONVENIOS_DISPONIVEIS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Nº da Carteirinha
                  </label>
                  <input
                    type="text"
                    placeholder="Opcional"
                    value={numeroCarteirinha}
                    onChange={(e) => setNumeroCarteirinha(e.target.value)}
                    className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Endereço
                </label>
                <input
                  type="text"
                  placeholder="Rua, número, bairro..."
                  value={endereco}
                  onChange={(e) => setEndereco(e.target.value)}
                  className="w-full min-h-[44px] px-3 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Observações Clínicas
                </label>
                <textarea
                  rows={2}
                  placeholder="Alergias, recomendações especiais..."
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
              </div>

              {/* Botões do Rodapé */}
              <div className="pt-3 border-t border-gray-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={fecharModal}
                  className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-100 transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition shadow-xs flex items-center gap-2"
                >
                  <Check className="h-4 w-4" />
                  <span>{pacienteEmEdicao ? 'Salvar Alterações' : 'Cadastrar Paciente'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
