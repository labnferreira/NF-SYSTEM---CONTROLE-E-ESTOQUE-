import React, { useState, useEffect } from 'react';
import {
  X,
  Upload,
  Sparkles,
  Camera,
  Check,
  AlertCircle,
  Plus,
  Trash2,
  Clock,
  Calendar,
  User,
  MapPin,
  FileText,
  Phone,
  DollarSign,
  Loader2,
} from 'lucide-react';
import type {
  AgendamentoColetaDomiciliar,
  ColetadorResponsavel,
  ExameItemColeta,
  TipoColeta,
} from '../../../types/agendaColeta';
import { extrairDadosWorklabPrint } from '../../../services/agendaWorklabOcrService';

interface ModalNovoAgendamentoProps {
  aberto: boolean;
  onFechar: () => void;
  dataPadrao: string;
  horarioPadrao?: string;
  coletadores: ColetadorResponsavel[];
  agendamentoEdicao?: AgendamentoColetaDomiciliar | null;
  onSalvar: (agendamento: AgendamentoColetaDomiciliar) => Promise<void>;
}

export const ModalNovoAgendamento: React.FC<ModalNovoAgendamentoProps> = ({
  aberto,
  onFechar,
  dataPadrao,
  horarioPadrao = '07:30',
  coletadores,
  agendamentoEdicao,
  onSalvar,
}) => {
  // Estados do formulário
  const [data, setData] = useState(dataPadrao);
  const [horario, setHorario] = useState(horarioPadrao);
  const [tipoColeta, setTipoColeta] = useState<TipoColeta>('domiciliar');

  // Paciente
  const [pacienteNome, setPacienteNome] = useState('');
  const [pacienteCpf, setPacienteCpf] = useState('');
  const [pacienteNasc, setPacienteNasc] = useState('');
  const [pacienteSexo, setPacienteSexo] = useState<'M' | 'F' | 'Outro'>('F');
  const [pacienteCelular, setPacienteCelular] = useState('');
  const [pacienteFichario, setPacienteFichario] = useState('');
  const [pacienteConvenio, setPacienteConvenio] = useState('Particular');

  // Endereço
  const [logradouro, setLogradouro] = useState('');
  const [numero, setNumero] = useState('');
  const [complemento, setComplemento] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('Patos');
  const [pontoReferencia, setPontoReferencia] = useState('');

  // Exames & Preparo
  const [exames, setExames] = useState<ExameItemColeta[]>([]);
  const [novoExameNome, setNovoExameNome] = useState('');
  const [jejumObrigatorio, setJejumObrigatorio] = useState(false);
  const [instrucoesPreparo, setInstrucoesPreparo] = useState('Jejum não obrigatório.');
  const [observacoesAcesso, setObservacoesAcesso] = useState('');

  // Valores
  const [valorTaxa, setValorTaxa] = useState(15.0);
  const [valorTotal, setValorTotal] = useState(0.0);

  // Coletador Responsável
  const [coletadorId, setColetadorId] = useState(coletadores[0]?.id || '');

  // Estado OCR / IA
  const [carregandoOcr, setCarregandoOcr] = useState(false);
  const [feedbackOcr, setFeedbackOcr] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Inicializa dados se for edição ou nova
  useEffect(() => {
    if (agendamentoEdicao) {
      setData(agendamentoEdicao.data);
      setHorario(agendamentoEdicao.horario);
      setTipoColeta(agendamentoEdicao.tipoColeta);
      setPacienteNome(agendamentoEdicao.paciente.nome);
      setPacienteCpf(agendamentoEdicao.paciente.cpfOuRg || '');
      setPacienteNasc(agendamentoEdicao.paciente.dataNascimento || '');
      setPacienteSexo(agendamentoEdicao.paciente.sexo || 'F');
      setPacienteCelular(agendamentoEdicao.paciente.celular);
      setPacienteFichario(agendamentoEdicao.paciente.fichario || '');
      setPacienteConvenio(agendamentoEdicao.paciente.convenio || 'Particular');

      setLogradouro(agendamentoEdicao.endereco.logradouro);
      setNumero(agendamentoEdicao.endereco.numero);
      setComplemento(agendamentoEdicao.endereco.complemento || '');
      setBairro(agendamentoEdicao.endereco.bairro);
      setCidade(agendamentoEdicao.endereco.cidade);
      setPontoReferencia(agendamentoEdicao.endereco.pontoReferencia || '');

      setExames(agendamentoEdicao.exames || []);
      setJejumObrigatorio(agendamentoEdicao.jejumObrigatorio);
      setInstrucoesPreparo(agendamentoEdicao.instrucoesPreparo || '');
      setObservacoesAcesso(agendamentoEdicao.observacoesAcesso || '');
      setValorTaxa(agendamentoEdicao.valorTaxaDeslocamento || 0);
      setValorTotal(agendamentoEdicao.valorTotal || 0);

      setColetadorId(agendamentoEdicao.coletadorResponsavel.id);
    } else {
      setData(dataPadrao);
      setHorario(horarioPadrao);
      setColetadorId(coletadores[0]?.id || '');
    }
  }, [agendamentoEdicao, dataPadrao, horarioPadrao, coletadores]);

  // Handler para processar imagem do print
  const processarArquivoImagem = async (file: File | Blob) => {
    setCarregandoOcr(true);
    setFeedbackOcr(null);

    const resultado = await extrairDadosWorklabPrint(file);
    setCarregandoOcr(false);

    if (resultado.sucesso && resultado.dados) {
      const d = resultado.dados;
      if (d.paciente) {
        if (d.paciente.nome) setPacienteNome(d.paciente.nome);
        if (d.paciente.cpfOuRg) setPacienteCpf(d.paciente.cpfOuRg);
        if (d.paciente.dataNascimento) setPacienteNasc(d.paciente.dataNascimento);
        if (d.paciente.sexo) setPacienteSexo(d.paciente.sexo);
        if (d.paciente.celular) setPacienteCelular(d.paciente.celular);
        if (d.paciente.fichario) setPacienteFichario(d.paciente.fichario);
        if (d.paciente.convenio) setPacienteConvenio(d.paciente.convenio);
      }

      if (d.endereco) {
        if (d.endereco.logradouro) setLogradouro(d.endereco.logradouro);
        if (d.endereco.numero) setNumero(d.endereco.numero);
        if (d.endereco.bairro) setBairro(d.endereco.bairro);
        if (d.endereco.cidade) setCidade(d.endereco.cidade);
        if (d.endereco.pontoReferencia) setPontoReferencia(d.endereco.pontoReferencia);
      }

      if (d.exames && d.exames.length > 0) {
        setExames(d.exames);
      }

      if (d.jejumObrigatorio !== undefined) {
        setJejumObrigatorio(d.jejumObrigatorio);
        setInstrucoesPreparo(
          d.jejumObrigatorio
            ? 'Jejum obrigatório de 8 a 12 horas. Água permitida com moderação.'
            : 'Jejum não obrigatório.'
        );
      }

      if (d.valorTaxaDeslocamento) setValorTaxa(d.valorTaxaDeslocamento);
      if (d.valorTotal) setValorTotal(d.valorTotal);

      setFeedbackOcr(resultado.mensagem || 'Dados extraídos com sucesso do print!');
    } else {
      setFeedbackOcr(resultado.mensagem || 'Falha ao interpretar a imagem do print.');
    }
  };

  // Suporte a colar com Ctrl+V diretamente na janela
  useEffect(() => {
    if (!aberto) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const blob = items[i].getAsFile();
          if (blob) {
            processarArquivoImagem(blob);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [aberto]);

  if (!aberto) return null;

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pacienteNome.trim()) {
      alert('Informe o nome do paciente.');
      return;
    }
    if (!pacienteCelular.trim()) {
      alert('Informe o celular/WhatsApp do paciente para contato.');
      return;
    }
    if (!logradouro.trim()) {
      alert('Informe o endereço da coleta.');
      return;
    }

    const coletadorEscolhido =
      coletadores.find((c) => c.id === coletadorId) || coletadores[0];

    const partesEndereco = [logradouro, numero, bairro, cidade, 'PB'].filter(Boolean);
    const queryGps = partesEndereco.join(', ');
    const linkGoogleMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      queryGps
    )}`;
    const linkWaze = `https://waze.com/ul?q=${encodeURIComponent(queryGps)}&navigate=yes`;

    // Calcula horário fim (30 minutos depois)
    const [h, m] = horario.split(':').map(Number);
    const totalMin = h * 60 + m + 30;
    const hFim = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mFim = String(totalMin % 60).padStart(2, '0');
    const horarioFim = `${hFim}:${mFim}`;

    const novoAgendamento: AgendamentoColetaDomiciliar = {
      id: agendamentoEdicao?.id || `ag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      protocolo:
        agendamentoEdicao?.protocolo ||
        `CD-${data.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      data,
      horario,
      horarioFim,
      tipoColeta,
      paciente: {
        nome: pacienteNome.trim(),
        cpfOuRg: pacienteCpf.trim() || undefined,
        dataNascimento: pacienteNasc || undefined,
        sexo: pacienteSexo,
        celular: pacienteCelular.trim(),
        fichario: pacienteFichario.trim() || undefined,
        convenio: pacienteConvenio.trim() || 'Particular',
      },
      endereco: {
        logradouro: logradouro.trim(),
        numero: numero.trim() || 'S/N',
        complemento: complemento.trim() || undefined,
        bairro: bairro.trim(),
        cidade: cidade.trim() || 'Patos',
        pontoReferencia: pontoReferencia.trim() || undefined,
        linkGoogleMaps,
        linkWaze,
      },
      exames,
      jejumObrigatorio,
      instrucoesPreparo,
      observacoesAcesso: observacoesAcesso.trim() || undefined,
      valorTaxaDeslocamento: valorTaxa,
      valorTotalExames: exames.reduce((acc, it) => acc + (it.preco || 0), 0),
      valorTotal: valorTotal || valorTaxa + exames.reduce((acc, it) => acc + (it.preco || 0), 0),
      coletadorResponsavel: coletadorEscolhido,
      status: agendamentoEdicao?.status || 'agendado',
      criadoPor: agendamentoEdicao?.criadoPor || 'Recepção Matriz',
      criadoEm: agendamentoEdicao?.criadoEm || new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
    };

    setSalvando(true);
    try {
      await onSalvar(novoAgendamento);
      onFechar();
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar agendamento.');
    } finally {
      setSalvando(false);
    }
  };

  const adicionarExame = () => {
    if (!novoExameNome.trim()) return;
    setExames([...exames, { nome: novoExameNome.trim() }]);
    setNovoExameNome('');
  };

  const removerExame = (index: number) => {
    setExames(exames.filter((_, idx) => idx !== index));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl border border-gray-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Topo do Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#2952F3] text-white flex items-center justify-center shadow-xs">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">
                {agendamentoEdicao ? 'Editar Coleta Domiciliar' : 'Novo Agendamento de Coleta'}
              </h3>
              <p className="text-xs text-gray-500 font-medium">
                {data} às {horario} (Slots de 30 min)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-200 rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo com Scroll */}
        <div className="p-6 overflow-y-auto flex flex-col gap-6">
          {/* BANNER IA: Extração por Print do Worklab com suporte a Ctrl+V */}
          <div className="bg-gradient-to-r from-blue-50/90 via-indigo-50/80 to-purple-50/90 border-2 border-dashed border-[#2952F3]/40 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 relative overflow-hidden">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-black uppercase text-[#2952F3]">
                <Sparkles className="w-4 h-4 text-indigo-600 animate-pulse" />
                <span>Preenchimento Inteligente via Print do Worklab</span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white text-indigo-600 border border-indigo-200 shadow-2xs">
                Ctrl + V Suportado
              </span>
            </div>

            <p className="text-xs text-gray-600 font-medium">
              Tire um print da tela de atendimento/orçamento do Worklab e{' '}
              <strong className="text-gray-900">pressione Ctrl + V</strong> aqui, ou clique no
              botão para anexar a imagem. A IA lerá o nome do paciente, endereço, telefone, exames e
              valores automaticamente.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-indigo-50/50 text-[#2952F3] border border-blue-300 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer">
                <Camera className="w-4 h-4 text-[#2952F3]" />
                <span>Carregar Imagem / Print</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) processarArquivoImagem(file);
                  }}
                />
              </label>

              {carregandoOcr && (
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 bg-white px-3 py-1.5 rounded-xl border border-indigo-200 shadow-2xs">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2952F3]" />
                  <span>Extraindo dados do print com IA...</span>
                </div>
              )}

              {feedbackOcr && !carregandoOcr && (
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200 shadow-2xs">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{feedbackOcr}</span>
                </div>
              )}
            </div>
          </div>

          <form id="form-agendamento" onSubmit={handleSalvar} className="flex flex-col gap-5">
            {/* 1. Data, Horário e Coletador Responsável */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Data da Coleta *
                </label>
                <input
                  type="date"
                  required
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  className="w-full text-xs font-semibold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Horário (Início) *
                </label>
                <input
                  type="time"
                  required
                  step="1800"
                  value={horario}
                  onChange={(e) => setHorario(e.target.value)}
                  className="w-full text-xs font-semibold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Coletador(a) Responsável *
                </label>
                <select
                  value={coletadorId}
                  onChange={(e) => setColetadorId(e.target.value)}
                  className="w-full text-xs font-bold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3] focus:bg-white"
                >
                  {coletadores.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} ({c.cargo || 'Coletador'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Dados do Paciente */}
            <div className="border border-gray-200 rounded-2xl p-4 flex flex-col gap-3 bg-gray-50/50">
              <span className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5 uppercase tracking-wide">
                <User className="w-4 h-4 text-[#2952F3]" />
                Dados do Paciente
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={pacienteNome}
                    onChange={(e) => setPacienteNome(e.target.value)}
                    placeholder="Ex: Valquiria Alves Duarte"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Celular / WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    value={pacienteCelular}
                    onChange={(e) => setPacienteCelular(e.target.value)}
                    placeholder="Ex: (83) 99108-4105"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">CPF</label>
                  <input
                    type="text"
                    value={pacienteCpf}
                    onChange={(e) => setPacienteCpf(e.target.value)}
                    placeholder="000.000.000-00"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-1.5"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Data de Nasc.
                  </label>
                  <input
                    type="date"
                    value={pacienteNasc}
                    onChange={(e) => setPacienteNasc(e.target.value)}
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-1.5"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Fichário</label>
                  <input
                    type="text"
                    value={pacienteFichario}
                    onChange={(e) => setPacienteFichario(e.target.value)}
                    placeholder="Ex: 20124"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-1.5"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Convênio</label>
                  <input
                    type="text"
                    value={pacienteConvenio}
                    onChange={(e) => setPacienteConvenio(e.target.value)}
                    placeholder="Particular, Cupom..."
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-1.5"
                  />
                </div>
              </div>
            </div>

            {/* 3. Endereço e Ponto de Referência */}
            <div className="border border-gray-200 rounded-2xl p-4 flex flex-col gap-3 bg-gray-50/50">
              <span className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5 uppercase tracking-wide">
                <MapPin className="w-4 h-4 text-rose-500" />
                Local da Coleta Domiciliar
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Rua / Avenida *
                  </label>
                  <input
                    type="text"
                    required
                    value={logradouro}
                    onChange={(e) => setLogradouro(e.target.value)}
                    placeholder="Ex: Rua Jose Araujo Sobrinho"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Número</label>
                  <input
                    type="text"
                    value={numero}
                    onChange={(e) => setNumero(e.target.value)}
                    placeholder="Ex: 298 ou S/N"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Bairro</label>
                  <input
                    type="text"
                    value={bairro}
                    onChange={(e) => setBairro(e.target.value)}
                    placeholder="Ex: Novo Hof / Centro"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Cidade</label>
                  <input
                    type="text"
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value)}
                    placeholder="Ex: Patos"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Complemento
                  </label>
                  <input
                    type="text"
                    value={complemento}
                    onChange={(e) => setComplemento(e.target.value)}
                    placeholder="Apto 102, Bloco B..."
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-amber-800 mb-1">
                  Ponto de Referência (Crucial para o Coletador no GPS)
                </label>
                <input
                  type="text"
                  value={pontoReferencia}
                  onChange={(e) => setPontoReferencia(e.target.value)}
                  placeholder="Ex: na rua por trás do Arizona Hall subindo a esquerda."
                  className="w-full text-xs font-bold text-gray-900 bg-amber-50/60 border border-amber-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* 4. Exames & Jejum */}
            <div className="border border-gray-200 rounded-2xl p-4 flex flex-col gap-3 bg-gray-50/50">
              <span className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5 uppercase tracking-wide">
                <FileText className="w-4 h-4 text-purple-600" />
                Exames Solicitados ({exames.length})
              </span>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={novoExameNome}
                  onChange={(e) => setNovoExameNome(e.target.value)}
                  placeholder="Adicionar exame (ex: Hemograma Completo, Glicemia)"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      adicionarExame();
                    }
                  }}
                  className="flex-1 text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2"
                />
                <button
                  type="button"
                  onClick={adicionarExame}
                  className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Incluir
                </button>
              </div>

              {/* Lista dos exames adicionados */}
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {exames.map((ex, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 bg-white text-gray-800 rounded-lg border border-gray-200 shadow-2xs"
                  >
                    {ex.codigo && (
                      <span className="text-[#2952F3] font-black">{ex.codigo}:</span>
                    )}
                    {ex.nome}
                    <button
                      type="button"
                      onClick={() => removerExame(idx)}
                      className="text-gray-400 hover:text-rose-600 ml-1"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-200">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="chk-jejum"
                    checked={jejumObrigatorio}
                    onChange={(e) => {
                      setJejumObrigatorio(e.target.checked);
                      setInstrucoesPreparo(
                        e.target.checked
                          ? 'Jejum obrigatório de 8 a 12 horas. Água permitida com moderação.'
                          : 'Jejum não obrigatório.'
                      );
                    }}
                    className="w-4 h-4 text-[#2952F3] rounded-md border-gray-300 focus:ring-[#2952F3]"
                  />
                  <label
                    htmlFor="chk-jejum"
                    className="text-xs font-bold text-gray-800 cursor-pointer"
                  >
                    Exige Jejum Obrigatório?
                  </label>
                </div>

                <div>
                  <input
                    type="text"
                    value={instrucoesPreparo}
                    onChange={(e) => setInstrucoesPreparo(e.target.value)}
                    placeholder="Instruções de preparo clínico"
                    className="w-full text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-xl px-3 py-1.5"
                  />
                </div>
              </div>
            </div>

            {/* 5. Valores */}
            <div className="grid grid-cols-2 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Taxa de Deslocamento (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={valorTaxa}
                  onChange={(e) => setValorTaxa(Number(e.target.value) || 0)}
                  className="w-full text-xs font-bold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Valor Total Geral (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={valorTotal}
                  onChange={(e) => setValorTotal(Number(e.target.value) || 0)}
                  className="w-full text-xs font-black text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2"
                />
              </div>
            </div>
          </form>
        </div>

        {/* Rodapé do Modal */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50/80">
          <button
            type="button"
            onClick={onFechar}
            disabled={salvando}
            className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 hover:bg-gray-200 rounded-xl transition cursor-pointer"
          >
            Cancelar
          </button>

          <button
            type="submit"
            form="form-agendamento"
            disabled={salvando}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#2952F3] hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md transition cursor-pointer"
          >
            {salvando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            Salvar e Confirmar Agendamento
          </button>
        </div>
      </div>
    </div>
  );
};
