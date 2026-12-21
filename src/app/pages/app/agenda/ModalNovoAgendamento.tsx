import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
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
  RefreshCw,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
  Clipboard,
  Building2,
  ChevronDown,
} from 'lucide-react';
import type {
  AgendamentoColetaDomiciliar,
  ColetadorResponsavel,
  ExameItemColeta,
  TipoColeta,
  CategoriaAgendamento,
  CorrelacaoPacienteResultado,
  WorklabExtracaoPadronizada,
} from '../../../types/agendaColeta';
import {
  gerarSlotsDoDia,
  isHorarioPassado,
  carregarColetadoresMatriz,
  encontrarConflitoHorarioColetador,
  obterAgendamentosAtivosNoHorario,
  obterNomeUsuarioAgendamento,
  permiteMultiplosNoMesmoHorario,
  validarConflitoAgendamento,
} from '../../../services/agendaColetaService';
import { dispararNotificacaoCentralizada } from '../../../services/notificacoesService';
import { resolverDestinatarioColetador } from '../../../services/agendaAlertasService';
import { listarUsuariosEquipe, type UsuarioEquipe } from '../../../utils/equipeApi';
import { construirUrlCriarAlarmeApp } from '../../../utils/alarmeCelular';

import {
  extrairDadosWorklabPrint,
  lerClipboardDoNavegador,
  extrairArquivoOuTextoDoClipboard,
  extrairDadosTextoWorklab,
  correlacionarPacienteComBase,
} from '../../../services/agendaWorklabOcrService';
import { TelaCarregandoLeituraWorklab } from './TelaCarregandoLeituraWorklab';

interface ModalNovoAgendamentoProps {
  aberto: boolean;
  onFechar: () => void;
  dataPadrao: string;
  horarioPadrao?: string;
  categoriaPadrao?: CategoriaAgendamento;
  coletadorPadraoId?: string;
  coletadores?: ColetadorResponsavel[];
  agendamentosExistentes?: AgendamentoColetaDomiciliar[];
  agendamentoEdicao?: AgendamentoColetaDomiciliar | null;
  imagemInicial?: File | Blob | null;
  textoInicial?: string | null;
  onSalvar: (agendamento: AgendamentoColetaDomiciliar) => Promise<void>;
}

export const ModalNovoAgendamento: React.FC<ModalNovoAgendamentoProps> = ({
  aberto,
  onFechar,
  dataPadrao,
  horarioPadrao = '07:30',
  categoriaPadrao = 'coleta_domiciliar',
  coletadorPadraoId = '',
  coletadores = [],
  agendamentosExistentes = [],
  agendamentoEdicao,
  imagemInicial,
  textoInicial,
  onSalvar,
}) => {
  // Estados do formulário
  const hoje = new Date();
  const hojeYMD = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const [data, setData] = useState(!agendamentoEdicao && dataPadrao < hojeYMD ? hojeYMD : dataPadrao);
  const [horario, setHorario] = useState(horarioPadrao);
  const [tipoColeta, setTipoColeta] = useState<TipoColeta>('domiciliar');
  const [categoria, setCategoria] = useState<CategoriaAgendamento>(categoriaPadrao || 'coleta_domiciliar');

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
  const [usuariosMatriz, setUsuariosMatriz] = useState<UsuarioEquipe[]>([]);
  const [buscaProfissional, setBuscaProfissional] = useState('');
  const [dropdownProfissionalAberto, setDropdownProfissionalAberto] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    let ativo = true;
    listarUsuariosEquipe()
      .then((lista) => {
        if (!ativo) return;
        const daMatriz = (lista || []).filter(
          (u) => !u.unidade || u.unidade.toLowerCase().includes('matriz')
        );
        setUsuariosMatriz(daMatriz.length > 0 ? daMatriz : lista || []);
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [aberto]);
  const [valorTotal, setValorTotal] = useState(0.0);

  // Coletador Responsável (usuários reais do Supabase filtrados exclusivamente pelos cargos permitidos)
  const [listaColetadores, setListaColetadores] = useState<ColetadorResponsavel[]>(
    Array.isArray(coletadores) && coletadores.length > 0 ? coletadores : []
  );
  const [carregandoColetadores, setCarregandoColetadores] = useState(false);
  const [coletadorId, setColetadorId] = useState(coletadores?.[0]?.id || '');

  // Estado OCR / IA
  const [carregandoOcr, setCarregandoOcr] = useState(false);
  const [feedbackOcr, setFeedbackOcr] = useState<string | null>(null);
  const [erroOcr, setErroOcr] = useState<string | null>(null);
  const [camposIdentificados, setCamposIdentificados] = useState<string[]>([]);
  const [imagemPreviewUrl, setImagemPreviewUrl] = useState<string | null>(null);
  const [arquivoAtual, setArquivoAtual] = useState<File | Blob | null>(null);
  const [arrastandoSobre, setArrastandoSobre] = useState(false);
  const [mostrarAreaTexto, setMostrarAreaTexto] = useState(false);
  const [textoColadoManual, setTextoColadoManual] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [correlacaoPaciente, setCorrelacaoPaciente] = useState<CorrelacaoPacienteResultado | null>(null);
  const [extracaoPadronizada, setExtracaoPadronizada] = useState<WorklabExtracaoPadronizada | null>(null);

  const coletadoresAtivosLista = useMemo(
    () => (listaColetadores.length > 0 ? listaColetadores : coletadores),
    [listaColetadores, coletadores]
  );

  // Calcula os slots de horários de 30 minutos disponíveis na data selecionada.
  // Apenas Coleta Domiciliar permite múltiplos agendamentos no mesmo horário (com coletadores diferentes).
  // Citologia e Eletrocardiograma (ECG) permitem no máximo 1 agendamento da modalidade por horário.
  const slotsDisponiveis = useMemo(() => {
    const agendamentosConsiderados = agendamentoEdicao?.id
      ? agendamentosExistentes.filter((ag) => ag.id !== agendamentoEdicao.id)
      : agendamentosExistentes;
    const totalEquipe = coletadoresAtivosLista.length;
    const todosSlots = gerarSlotsDoDia(
      data,
      agendamentosConsiderados,
      undefined,
      undefined,
      totalEquipe,
      categoria
    );
    return todosSlots.filter((slot) => {
      if (
        agendamentoEdicao &&
        agendamentoEdicao.data === data &&
        slot.horario === agendamentoEdicao.horario?.slice(0, 5)
      ) {
        return true;
      }

      if (!permiteMultiplosNoMesmoHorario(categoria)) {
        if (slot.isPassado) return false;
        const ativosNoSlot = (slot.agendamentos || []).filter((ag) => ag.status !== 'cancelado');
        const jaTemMesmaModalidade = ativosNoSlot.some(
          (ag) => (ag.categoria || 'coleta_domiciliar') === categoria
        );
        if (jaTemMesmaModalidade) return false;
        const temProfissionalLivre =
          totalEquipe === 0 ||
          coletadoresAtivosLista.some(
            (c) =>
              !encontrarConflitoHorarioColetador(data, slot.horario, c, agendamentosConsiderados)
          );
        return temProfissionalLivre;
      }

      return slot.disponivel;
    });
  }, [data, categoria, agendamentosExistentes, agendamentoEdicao, coletadoresAtivosLista]);

  // Agendamentos ativos de outros coletadores no horário atualmente selecionado
  const agendamentosNoHorarioSelecionado = useMemo(
    () =>
      obterAgendamentosAtivosNoHorario(
        data,
        horario,
        agendamentosExistentes,
        agendamentoEdicao?.id
      ),
    [data, horario, agendamentosExistentes, agendamentoEdicao?.id]
  );

  // Limpa todos os campos do formulário para valores padrão limpos
  const resetarFormulario = useCallback(() => {
    const dataInicial = !agendamentoEdicao && dataPadrao < hojeYMD ? hojeYMD : dataPadrao;
    const catInicial = categoriaPadrao || 'coleta_domiciliar';
    const equipeAtual = listaColetadores.length > 0 ? listaColetadores : coletadores;
    const todosSlots = gerarSlotsDoDia(
      dataInicial,
      agendamentosExistentes,
      undefined,
      undefined,
      equipeAtual.length,
      catInicial
    );
    const livres = todosSlots.filter((s) => s.disponivel);
    const padraoLivre = livres.some((s) => s.horario === horarioPadrao);
    const horarioInicial = padraoLivre ? horarioPadrao : (livres[0]?.horario || '');

    setData(dataInicial);
    setHorario(horarioInicial);
    setTipoColeta('domiciliar');
    setCategoria(catInicial);
    setPacienteNome('');
    setPacienteCpf('');
    setPacienteNasc('');
    setPacienteSexo('F');
    setPacienteCelular('');
    setPacienteFichario('');
    setPacienteConvenio('Particular');
    setLogradouro('');
    setNumero('');
    setComplemento('');
    setBairro('');
    setCidade('Patos');
    setPontoReferencia('');
    if (catInicial === 'citologia') {
      setValorTaxa(0);
      setExames([{ codigo: 'CITO', nome: 'Citologia Oncótica Cérvico-Vaginal (Preventivo)' }]);
      setInstrucoesPreparo(
        'Evitar relações sexuais e duchas/cremes vaginais 48h antes do exame. Não estar no período menstrual.'
      );
      setJejumObrigatorio(false);
    } else if (catInicial === 'eletrocardiograma') {
      setValorTaxa(0);
      setExames([{ codigo: 'ECG', nome: 'Eletrocardiograma Convencional (12 derivações) com Laudo' }]);
      setInstrucoesPreparo(
        'Usar roupas confortáveis de duas peças. Não utilizar cremes, hidratantes ou pomadas no tórax antes do exame.'
      );
      setJejumObrigatorio(false);
    } else if (catInicial === 'medico') {
      setValorTaxa(0);
      setJejumObrigatorio(false);
      setInstrucoesPreparo('');
      setExames([{ codigo: 'MED', nome: 'Visita Comercial / Médico' }]);
    } else {
      setValorTaxa(15.0);
      setExames([]);
      setInstrucoesPreparo('Jejum não obrigatório.');
      setJejumObrigatorio(false);
    }
    setNovoExameNome('');
    setObservacoesAcesso('');
    setValorTotal(0.0);

    // Seleciona automaticamente o coletador filtrado (se livre) ou o primeiro coletador livre no horário escolhido
    const coletadorPreferido =
      coletadorPadraoId
        ? equipeAtual.find(
          (c) =>
            c.id === coletadorPadraoId &&
            !encontrarConflitoHorarioColetador(dataInicial, horarioInicial, c, agendamentosExistentes)
        )
        : undefined;
    const primeiroLivre = equipeAtual.find(
      (c) => !encontrarConflitoHorarioColetador(dataInicial, horarioInicial, c, agendamentosExistentes)
    );
    setColetadorId(coletadorPreferido?.id || primeiroLivre?.id || equipeAtual[0]?.id || '');
    setCarregandoOcr(false);
    setFeedbackOcr(null);
    setErroOcr(null);
    setCamposIdentificados([]);
    setImagemPreviewUrl(null);
    setArquivoAtual(null);
    setArrastandoSobre(false);
    setMostrarAreaTexto(false);
    setTextoColadoManual('');
    setSalvando(false);
    setCorrelacaoPaciente(null);
    setExtracaoPadronizada(null);
  }, [dataPadrao, horarioPadrao, categoriaPadrao, coletadorPadraoId, coletadores, listaColetadores, agendamentosExistentes]);

  // Carrega lista de profissionais coletadores reais diretamente do Supabase
  useEffect(() => {
    if (!aberto) return;

    if (Array.isArray(coletadores) && coletadores.length > 0) {
      setListaColetadores(coletadores);
      if (!coletadorId) {
        setColetadorId(coletadores[0].id);
      }
      return;
    }

    let cancelado = false;
    setCarregandoColetadores(true);
    carregarColetadoresMatriz()
      .then((resultado) => {
        if (cancelado) return;
        const validos = Array.isArray(resultado) ? resultado : [];
        setListaColetadores(validos);
        if (validos.length > 0) {
          setColetadorId((prev) => {
            const existe = validos.some((c) => c.id === prev);
            return existe ? prev : validos[0].id;
          });
        }
      })
      .catch((err) => {
        console.warn('Erro ao carregar profissionais coletadores:', err);
        if (!cancelado) setListaColetadores([]);
      })
      .finally(() => {
        if (!cancelado) setCarregandoColetadores(false);
      });

    return () => {
      cancelado = true;
    };
  }, [aberto, coletadores]);

  // Garante que o horário selecionado seja sempre um dos horários livres válidos
  useEffect(() => {
    if (!aberto) return;
    if (slotsDisponiveis.length === 0) {
      setHorario('');
      return;
    }
    const horarioValido = slotsDisponiveis.some((s) => s.horario === horario);
    if (!horarioValido) {
      const padraoDisponivel = slotsDisponiveis.some((s) => s.horario === horarioPadrao);
      setHorario(padraoDisponivel && horarioPadrao ? horarioPadrao : slotsDisponiveis[0].horario);
    }
  }, [aberto, slotsDisponiveis, horario, horarioPadrao]);

  // Se o coletador selecionado estiver ocupado no horário atual, muda automaticamente para o primeiro coletador livre
  useEffect(() => {
    if (!aberto || !data || !horario || coletadoresAtivosLista.length === 0) return;

    const atual = coletadoresAtivosLista.find((c) => c.id === coletadorId);
    const atualOcupado =
      !atual ||
      Boolean(
        encontrarConflitoHorarioColetador(
          data,
          horario,
          atual,
          agendamentosExistentes,
          agendamentoEdicao?.id
        )
      );

    if (atualOcupado) {
      const primeiroLivre = coletadoresAtivosLista.find(
        (c) =>
          !encontrarConflitoHorarioColetador(
            data,
            horario,
            c,
            agendamentosExistentes,
            agendamentoEdicao?.id
          )
      );
      if (primeiroLivre && primeiroLivre.id !== coletadorId) {
        setColetadorId(primeiroLivre.id);
      }
    }
  }, [aberto, data, horario, coletadorId, coletadoresAtivosLista, agendamentosExistentes, agendamentoEdicao?.id]);

  const resetarFormularioRef = useRef(resetarFormulario);
  resetarFormularioRef.current = resetarFormulario;

  // Inicializa dados se for edição ou reseta para novo agendamento ao abrir/fechar
  useEffect(() => {
    if (!aberto) {
      resetarFormularioRef.current();
      return;
    }

    if (agendamentoEdicao) {
      setData(agendamentoEdicao.data);
      setHorario(agendamentoEdicao.horario);
      setTipoColeta(agendamentoEdicao.tipoColeta);
      setCategoria(agendamentoEdicao.categoria || 'coleta_domiciliar');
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

      if (agendamentoEdicao.coletadorResponsavel) {
        const resp = agendamentoEdicao.coletadorResponsavel;
        setColetadorId(resp.id);
        setListaColetadores((prev) => {
          const existe = prev.some((c) => c.id === resp.id);
          return existe ? prev : [resp, ...prev];
        });
      }
      setFeedbackOcr(null);
      setErroOcr(null);
      setCamposIdentificados([]);
    } else {
      resetarFormularioRef.current();
      if (imagemInicial) {
        processarArquivoImagem(imagemInicial);
      } else if (textoInicial) {
        processarTextoWorklab(textoInicial);
      }
    }
  }, [aberto, agendamentoEdicao, imagemInicial, textoInicial]);

  // Altera categoria do agendamento e ajusta exames/orientações padrão inteligentemente
  const handleTrocarCategoria = (nova: CategoriaAgendamento) => {
    setCategoria(nova);
    if (nova === 'citologia') {
      setValorTaxa(0);
      setJejumObrigatorio(false);
      setInstrucoesPreparo(
        'Evitar relações sexuais e duchas/cremes vaginais 48h antes do exame. Não estar no período menstrual.'
      );
      if (
        exames.length === 0 ||
        exames.some((e) => e.nome.includes('Eletrocardiograma') || e.nome.includes('Hemograma'))
      ) {
        setExames([{ codigo: 'CITO', nome: 'Citologia Oncótica Cérvico-Vaginal (Preventivo)' }]);
      }
    } else if (nova === 'eletrocardiograma') {
      setValorTaxa(0);
      setJejumObrigatorio(false);
      setInstrucoesPreparo(
        'Usar roupas confortáveis de duas peças. Não utilizar cremes, hidratantes ou pomadas no tórax antes do exame.'
      );
      if (
        exames.length === 0 ||
        exames.some((e) => e.nome.includes('Citologia') || e.nome.includes('Hemograma'))
      ) {
        setExames([{ codigo: 'ECG', nome: 'Eletrocardiograma Convencional (12 derivações) com Laudo' }]);
      }
    } else if (nova === 'medico') {
      setValorTaxa(0);
      setJejumObrigatorio(false);
      setInstrucoesPreparo('');
      setColetadorId('');
      setBuscaProfissional('');
      setExames([{ codigo: 'MED', nome: 'Visita Comercial / Médico' }]);
    } else {
      setValorTaxa(15.0);
      setJejumObrigatorio(false);
      setInstrucoesPreparo('Jejum não obrigatório.');
      if (
        exames.some((e) => e.nome.includes('Citologia') || e.nome.includes('Eletrocardiograma'))
      ) {
        setExames([]);
      }
    }
  };

  // Limpa campos antes de preencher os novos dados extraídos do Worklab
  const limparCamposFormularioWorklab = () => {
    setPacienteNome('');
    setPacienteCpf('');
    setPacienteNasc('');
    setPacienteSexo('F');
    setPacienteCelular('');
    setPacienteFichario('');
    setPacienteConvenio('Particular');
    setLogradouro('');
    setNumero('');
    setComplemento('');
    setBairro('');
    setCidade('Patos');
    setPontoReferencia('');
    setExames([]);
    setJejumObrigatorio(false);
    setInstrucoesPreparo('Jejum não obrigatório.');
    setCorrelacaoPaciente(null);
    setExtracaoPadronizada(null);
    setFeedbackOcr(null);
    setErroOcr(null);
  };

  // Handler para processar imagem do print
  const processarArquivoImagem = async (file: File | Blob) => {
    limparCamposFormularioWorklab();
    setCarregandoOcr(true);
    setFeedbackOcr(null);
    setErroOcr(null);
    setArquivoAtual(file);

    try {
      const url = URL.createObjectURL(file);
      setImagemPreviewUrl(url);
    } catch {
      // Ignora erro de createObjectURL em ambientes sem DOM
    }

    const resultado = await extrairDadosWorklabPrint(file);
    setCarregandoOcr(false);

    if (resultado?.sucesso && resultado.dados) {
      aplicarDadosExtraidos(
        resultado.dados,
        resultado.camposIdentificados || [],
        resultado.mensagem,
        resultado.extracaoPadronizada
      );
    } else if (nova === 'medico') {
      setValorTaxa(0);
      setJejumObrigatorio(false);
      setInstrucoesPreparo('');
      setColetadorId('');
      setBuscaProfissional('');
      setExames([{ codigo: 'MED', nome: 'Visita Comercial / Médico' }]);
    } else {
      setErroOcr(resultado?.mensagem || 'Não foi possível ler os dados do print.');
    }
  };

  // Handler para processar texto copiado do Worklab
  const processarTextoWorklab = (texto: string) => {
    limparCamposFormularioWorklab();
    setCarregandoOcr(false);
    setErroOcr(null);

    const resultado = extrairDadosTextoWorklab(texto);
    if (resultado.sucesso && resultado.dados) {
      aplicarDadosExtraidos(
        resultado.dados,
        resultado.camposIdentificados || [],
        resultado.mensagem,
        resultado.extracaoPadronizada
      );
    } else if (nova === 'medico') {
      setValorTaxa(0);
      setJejumObrigatorio(false);
      setInstrucoesPreparo('');
      setColetadorId('');
      setBuscaProfissional('');
      setExames([{ codigo: 'MED', nome: 'Visita Comercial / Médico' }]);
    } else {
      setErroOcr(resultado.mensagem || 'Texto não reconhecido como dados do Worklab.');
    }
  };

  // Aplica dados parciais extraídos (seja de imagem ou de texto) no formulário
  const aplicarDadosExtraidos = (
    d: Partial<AgendamentoColetaDomiciliar>,
    campos: string[],
    mensagem?: string,
    padronizada?: WorklabExtracaoPadronizada
  ) => {
    if (padronizada) {
      setExtracaoPadronizada(padronizada);
      if (padronizada.nome_completo) setPacienteNome(padronizada.nome_completo);
      if (padronizada.celular_whatsapp) setPacienteCelular(padronizada.celular_whatsapp);
      if (padronizada.local_coleta?.endereco) setLogradouro(padronizada.local_coleta.endereco);
      if (padronizada.local_coleta?.cidade) setCidade(padronizada.local_coleta.cidade);
      if (padronizada.exames_solicitados?.lista && padronizada.exames_solicitados.lista.length > 0) {
        setExames(padronizada.exames_solicitados.lista.map((nome) => ({ nome })));
      }
    }

    if (d.data) {
      if (!agendamentoEdicao && d.data < hojeYMD) {
        setData(hojeYMD);
      } else if (nova === 'medico') {
        setValorTaxa(0);
        setJejumObrigatorio(false);
        setInstrucoesPreparo('');
        setExames([{ codigo: 'MED', nome: 'Visita Comercial / Médico' }]);
      } else {
        setData(d.data);
      }
    }
    if (d.horario) setHorario(d.horario);

    if (d.paciente) {
      if (d.paciente.nome) setPacienteNome(d.paciente.nome);
      if (d.paciente.cpfOuRg) setPacienteCpf(d.paciente.cpfOuRg);
      if (d.paciente.dataNascimento) setPacienteNasc(d.paciente.dataNascimento);
      if (d.paciente.sexo === 'M' || d.paciente.sexo === 'F' || d.paciente.sexo === 'Outro') {
        setPacienteSexo(d.paciente.sexo);
      }
      if (d.paciente.celular) setPacienteCelular(d.paciente.celular);
      if (d.paciente.fichario) setPacienteFichario(d.paciente.fichario);
      if (d.paciente.convenio) setPacienteConvenio(d.paciente.convenio);
    }

    if (d.endereco) {
      if (d.endereco.logradouro) setLogradouro(d.endereco.logradouro);
      if (d.endereco.numero) setNumero(d.endereco.numero);
      if (d.endereco.complemento) setComplemento(d.endereco.complemento);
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

    if (typeof d.valorTaxaDeslocamento === 'number') setValorTaxa(d.valorTaxaDeslocamento);
    if (typeof d.valorTotal === 'number' && d.valorTotal > 0) {
      setValorTotal(d.valorTotal);
    }

    setCamposIdentificados(campos);
    setFeedbackOcr(mensagem || 'Dados do Worklab identificados com sucesso!');

    const corr = correlacionarPacienteComBase(d, agendamentosExistentes);
    setCorrelacaoPaciente(corr);

    // Se o paciente já existia e algum dado estava ausente no print, aproveita a sugestão sem sobrescrever dados válidos
    if (corr.statusPaciente === 'existente' && corr.dadosSugeridos) {
      if (!d.paciente?.celular && corr.dadosSugeridos.paciente?.celular) {
        setPacienteCelular(corr.dadosSugeridos.paciente.celular);
      }
      if (!d.endereco?.logradouro && corr.dadosSugeridos.endereco?.logradouro) {
        setLogradouro(corr.dadosSugeridos.endereco.logradouro);
        if (corr.dadosSugeridos.endereco.numero) setNumero(corr.dadosSugeridos.endereco.numero);
        if (corr.dadosSugeridos.endereco.bairro) setBairro(corr.dadosSugeridos.endereco.bairro);
        if (corr.dadosSugeridos.endereco.cidade) setCidade(corr.dadosSugeridos.endereco.cidade);
      }
    }
  };

  // Monitora correlação do paciente e duplicidade em tempo real conforme digitação
  useEffect(() => {
    if (!aberto || !pacienteNome.trim()) {
      return;
    }
    const dadosAtuais: Partial<AgendamentoColetaDomiciliar> = {
      data,
      paciente: {
        nome: pacienteNome,
        cpfOuRg: pacienteCpf,
        fichario: pacienteFichario,
        celular: pacienteCelular,
        sexo: pacienteSexo,
        convenio: pacienteConvenio,
      },
      endereco: {
        logradouro,
        numero,
        bairro,
        cidade,
      },
      exames,
    };
    const corr = correlacionarPacienteComBase(dadosAtuais, agendamentosExistentes);
    setCorrelacaoPaciente(corr);
  }, [aberto, pacienteNome, pacienteCpf, pacienteFichario, pacienteCelular, data, agendamentosExistentes]);

  // Botão direto para colar da Área de Transferência (Clipboard API)
  const handleColarDoClipboardClick = async () => {
    setCarregandoOcr(true);
    setFeedbackOcr(null);
    setErroOcr(null);

    const conteudo = await lerClipboardDoNavegador();
    if (!conteudo) {
      setCarregandoOcr(false);
      setErroOcr(
        'Nenhum print ou texto encontrado no clipboard. Use Win+Shift+S ou Ctrl+C no Worklab e tente novamente.'
      );
      return;
    }

    if (conteudo.tipo === 'imagem') {
      await processarArquivoImagem(conteudo.blob);
    } else if (conteudo.tipo === 'texto') {
      processarTextoWorklab(conteudo.texto);
    }
  };

  // Suporte global a colar com Ctrl+V diretamente na janela e no modal
  useEffect(() => {
    if (!aberto) return;

    const handlePaste = (e: ClipboardEvent) => {
      const conteudo = extrairArquivoOuTextoDoClipboard(e);
      if (!conteudo) return;

      const target = e.target as HTMLElement;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      // Se for imagem, intercepta SEMPRE mesmo se um input estiver focado!
      if (conteudo.tipo === 'imagem') {
        e.preventDefault();
        e.stopPropagation();
        processarArquivoImagem(conteudo.blob);
        return;
      }

      // Se for texto com termos do Worklab ou fora de input
      if (conteudo.tipo === 'texto') {
        const t = conteudo.texto.toUpperCase();
        if (!isInput || t.includes('PACIENTE') || t.includes('FICHÁRIO') || t.includes('ENDEREÇO') || t.includes('DIAGNÓSTICO')) {
          e.preventDefault();
          e.stopPropagation();
          processarTextoWorklab(conteudo.texto);
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    document.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('paste', handlePaste);
      document.removeEventListener('paste', handlePaste);
    };
  }, [aberto]);

  if (!aberto) return null;

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agendamentoEdicao && data < hojeYMD) {
      alert('Não é possível criar agendamentos para datas que já passaram. Por favor, escolha a data de hoje ou uma data futura.');
      return;
    }
    if (!agendamentoEdicao && isHorarioPassado(data, horario)) {
      alert('Não é possível realizar agendamentos para horários que já passaram hoje. Por favor, selecione um horário futuro.');
      return;
    }
    if (!pacienteNome.trim()) {
      alert('Informe o nome do paciente.');
      return;
    }
    if (!pacienteCelular.trim()) {
      alert('Informe o celular/WhatsApp do paciente para contato.');
      return;
    }
    if (categoria === 'coleta_domiciliar' && !logradouro.trim()) {
      alert('Informe o endereço da coleta.');
      return;
    }

    const coletadorEscolhido =
      listaColetadores.find((c) => c.id === coletadorId) ||
      coletadores.find((c) => c.id === coletadorId) ||
      (listaColetadores.length > 0 ? listaColetadores[0] : null);

    if (!coletadorEscolhido) {
      alert('Selecione um profissional responsável cadastrado com o perfil exigido.');
      return;
    }

    const validacaoConflito = validarConflitoAgendamento(
      data,
      horario,
      categoria,
      coletadorEscolhido,
      agendamentosExistentes,
      agendamentoEdicao?.id
    );
    if (validacaoConflito.conflito) {
      alert(
        validacaoConflito.mensagem ||
        'Conflito de horário detectado. Escolha outro horário ou outro coletador disponível.'
      );
      return;
    }

    const partesEndereco = [logradouro, numero, bairro, cidade, 'PB'].filter(Boolean);
    const queryGps = partesEndereco.join(', ');
    const linkGoogleMaps =
      categoria === 'coleta_domiciliar' && queryGps
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryGps)}`
        : '';
    const linkWaze =
      categoria === 'coleta_domiciliar' && queryGps
        ? `https://waze.com/ul?q=${encodeURIComponent(queryGps)}&navigate=yes`
        : '';

    // Calcula horário fim (30 minutos depois)
    const [h, m] = horario.split(':').map(Number);
    const totalMin = h * 60 + m + 30;
    const hFim = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mFim = String(totalMin % 60).padStart(2, '0');
    const horarioFim = `${hFim}:${mFim}`;

    // Prefixo dinâmico do protocolo de acordo com a categoria
    const prefixo =
      categoria === 'citologia'
        ? 'CIT'
        : categoria === 'eletrocardiograma'
          ? 'ECG'
          : categoria === 'medico'
            ? 'MED'
            : 'CD';

    const novoAgendamento: AgendamentoColetaDomiciliar = {
      id: agendamentoEdicao?.id || `ag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      protocolo:
        agendamentoEdicao?.protocolo ||
        `${prefixo}-${data.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      data,
      horario,
      horarioFim,
      tipoColeta,
      categoria,
      paciente: {
        nome: pacienteNome.trim(),
        cpfOuRg: pacienteCpf.trim() || undefined,
        dataNascimento: pacienteNasc || undefined,
        sexo: pacienteSexo,
        celular: pacienteCelular.trim(),
        fichario: pacienteFichario.trim() || undefined,
        convenio: pacienteConvenio.trim() || 'Particular',
      },
      endereco:
        categoria === 'coleta_domiciliar'
          ? {
            logradouro: logradouro.trim(),
            numero: numero.trim() || 'S/N',
            complemento: complemento.trim() || undefined,
            bairro: bairro.trim(),
            cidade: cidade.trim() || 'Patos',
            pontoReferencia: pontoReferencia.trim() || undefined,
            linkGoogleMaps,
            linkWaze,
          }
          : {
            logradouro: 'Laboratório Matriz',
            numero: 'Sede',
            complemento: undefined,
            bairro: 'Centro',
            cidade: 'Patos',
            pontoReferencia: 'Atendimento presencial na Matriz',
            linkGoogleMaps: '',
            linkWaze: '',
          },
      exames,
      jejumObrigatorio,
      instrucoesPreparo,
      observacoesAcesso: observacoesAcesso.trim() || undefined,
      valorTaxaDeslocamento: categoria === 'coleta_domiciliar' ? valorTaxa : 0,
      valorTotalExames: exames.reduce((acc, it) => acc + (it.preco || 0), 0),
      valorTotal:
        valorTotal ||
        (categoria === 'coleta_domiciliar' ? valorTaxa : 0) +
        exames.reduce((acc, it) => acc + (it.preco || 0), 0),
      coletadorResponsavel: coletadorEscolhido,
      status: agendamentoEdicao?.status || 'agendado',
      criadoPor: String(agendamentoEdicao?.criadoPor || '').trim() || obterNomeUsuarioAgendamento(),
      criadoEm: agendamentoEdicao?.criadoEm || new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
    };

    setSalvando(true);
    try {
      await onSalvar(novoAgendamento);

      // Dispara notificação Web Push e interna para o profissional escalado
      if (coletadorEscolhido?.id) {
        const enderecoFormatado =
          categoria === 'coleta_domiciliar'
            ? `${logradouro.trim()}, ${numero.trim() || 'S/N'}, ${bairro.trim()} - ${cidade.trim() || 'Patos'}`
            : 'Laboratório Matriz';
        const linkRotaMaps =
          linkGoogleMaps ||
          (categoria === 'coleta_domiciliar'
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${logradouro.trim()}, ${numero.trim() || 'S/N'}, ${bairro.trim()}, ${cidade.trim() || 'Patos'}`
            )}`
            : '/app/agenda');

        const urlAlarme = construirUrlCriarAlarmeApp({
          data,
          horario,
          paciente: pacienteNome.trim(),
          endereco: enderecoFormatado,
          categoria,
        });

        // Personaliza título, mensagem e ações conforme a categoria do agendamento
        let tituloNotif = 'Coleta Domiciliar Escalada';
        let mensagemNotif = `${coletadorEscolhido.nome}, coleta agendada para às ${horario} na residência de ${pacienteNome.trim()} (${enderecoFormatado}).`;
        let actionsNotif = [
          { action: 'rota', title: 'VER ROTA' },
          { action: 'alarme', title: '⏰ CRIAR ALARME' },
        ];

        if (categoria === 'citologia') {
          tituloNotif = 'NFSystem • Citologia Agendada (Matriz)';
          mensagemNotif = `${coletadorEscolhido.nome}, exame citológico preventivo agendado para às ${horario} na Matriz (Paciente: ${pacienteNome.trim()}).`;
          actionsNotif = [
            { action: 'alarme', title: '⏰ CRIAR ALARME' },
            { action: 'abrir', title: 'VER AGENDA' },
          ];
        } else if (categoria === 'eletrocardiograma') {
          tituloNotif = 'NFSystem • Eletrocardiograma (ECG) Agendado';
          mensagemNotif = `${coletadorEscolhido.nome}, eletrocardiograma (ECG) agendado para às ${horario} na Matriz (Paciente: ${pacienteNome.trim()}).`;
          actionsNotif = [
            { action: 'alarme', title: '⏰ CRIAR ALARME' },
            { action: 'abrir', title: 'VER AGENDA' },
          ];
        }

        // Padronização de destinatário: prioriza user_id UUID e usa e-mail como fallback
        const destinatarioUserId = resolverDestinatarioColetador(coletadorEscolhido);

        dispararNotificacaoCentralizada({
          tipo_evento: 'coleta_escalada',
          titulo: tituloNotif,
          mensagem: mensagemNotif,
          url_destino: linkRotaMaps || '/app/agenda',
          url_rota: categoria === 'coleta_domiciliar' ? linkRotaMaps : undefined,
          url_app: '/app/agenda',
          url_alarme: urlAlarme,
          actions: actionsNotif,
          userId: destinatarioUserId,
        }).catch((err) => {
          console.warn('[ModalNovoAgendamento] Erro ao disparar notificação de agendamento escalado:', err);
        });

        // Notifica também todos os Gestores sobre qualquer novo agendamento
        const gestores = usuariosMatriz.filter(
          (u) =>
            u.role?.toLowerCase() === 'gestor' ||
            u.cargo?.toLowerCase().includes('gestor')
        );
        gestores.forEach((gestor) => {
          const gestorDest = gestor.id || gestor.email;
          if (!gestorDest || gestorDest === destinatarioUserId) return;
          dispararNotificacaoCentralizada({
            tipo_evento: 'coleta_escalada',
            titulo: tituloNotif,
            mensagem: mensagemNotif,
            url_destino: linkRotaMaps || '/app/agenda',
            url_rota: categoria === 'coleta_domiciliar' ? linkRotaMaps : undefined,
            url_app: '/app/agenda',
            url_alarme: urlAlarme,
            actions: actionsNotif,
            userId: gestorDest,
          }).catch(() => {});
        });
      }

      resetarFormulario();
      onFechar();
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar agendamento.');
    } finally {
      setSalvando(false);
    }
  };

  const handleFechar = () => {
    resetarFormulario();
    onFechar();
  };

  const adicionarExame = () => {
    if (!novoExameNome.trim()) return;
    setExames([...exames, { nome: novoExameNome.trim() }]);
    setNovoExameNome('');
  };

  const removerExame = (index: number) => {
    setExames(exames.filter((_, idx) => idx !== index));
  };

  const limparPrint = () => {
    setImagemPreviewUrl(null);
    setArquivoAtual(null);
    setFeedbackOcr(null);
    setErroOcr(null);
    setCamposIdentificados([]);
    setExtracaoPadronizada(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-gray-200 shadow-2xl w-full max-w-3xl overflow-hidden my-0 sm:my-auto flex flex-col h-[95dvh] sm:h-auto sm:max-h-[92vh]">
        {/* Topo do Modal */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-100 bg-gray-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#2952F3] text-white flex items-center justify-center shadow-xs">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">
                {agendamentoEdicao
                  ? `Editar ${categoria === 'citologia' ? 'Citologia' : categoria === 'eletrocardiograma' ? 'Eletrocardiograma' : categoria === 'medico' ? 'Médico' : 'Coleta Domiciliar'}`
                  : `Novo Agendamento: ${categoria === 'citologia' ? 'Citologia (Preventivo)' : categoria === 'eletrocardiograma' ? 'Eletrocardiograma (ECG)' : categoria === 'medico' ? 'Médicos' : 'Coleta Domiciliar'}`}
              </h3>
              <p className="text-xs text-gray-500 font-medium">
                {data} às {horario} (Slots de 30 min)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleFechar}
            aria-label="Fechar"
            title="Fechar"
            className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-200 rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo com Scroll */}
        <div className="flex-1 min-h-0 p-6 overflow-y-auto flex flex-col gap-6">
          {/* SELETOR DE MODALIDADE DO AGENDAMENTO (Coleta Domiciliar, Citologia, Eletrocardiograma) */}
          <div className="shrink-0 bg-slate-100 p-1.5 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 border border-slate-200 shadow-2xs">
            <button
              type="button"
              onClick={() => handleTrocarCategoria('coleta_domiciliar')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-all cursor-pointer ${categoria === 'coleta_domiciliar'
                ? 'bg-[#2952F3] text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900 hover:bg-white/70'
                }`}
            >
              <span className="text-sm">🩸</span>
              <span>Coleta Domiciliar</span>
            </button>
            <button
              type="button"
              onClick={() => handleTrocarCategoria('citologia')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-all cursor-pointer ${categoria === 'citologia'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900 hover:bg-white/70'
                }`}
            >
              <span className="text-sm">🔬</span>
              <span>Citologia (Preventivo)</span>
            </button>
            <button
              type="button"
              onClick={() => handleTrocarCategoria('eletrocardiograma')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-all cursor-pointer ${categoria === 'eletrocardiograma'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900 hover:bg-white/70'
                }`}
            >
              <span className="text-sm">🫀</span>
              <span>Eletrocardiograma (ECG)</span>
            </button>
            <button
              type="button"
              onClick={() => handleTrocarCategoria('medico')}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition-all cursor-pointer ${categoria === 'medico'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900 hover:bg-white/70'
                }`}
            >
              <span className="text-sm">🩺</span>
              <span>Médicos</span>
            </button>
          </div>

          {/* BANNER IA & DROPZONE: Extração por Print do Worklab com suporte a Ctrl+V e Drag & Drop */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setArrastandoSobre(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setArrastandoSobre(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setArrastandoSobre(false);
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith('image/')) {
                processarArquivoImagem(file);
              }
            }}
            className={`shrink-0 border-2 border-dashed rounded-2xl p-5 sm:p-6 flex flex-col gap-3.5 transition relative ${arrastandoSobre
              ? 'bg-blue-100/80 border-[#2952F3] ring-4 ring-blue-300'
              : feedbackOcr
                ? 'bg-gradient-to-r from-emerald-50/90 to-teal-50/90 border-emerald-300'
                : erroOcr
                  ? 'bg-gradient-to-r from-rose-50/90 to-amber-50/90 border-rose-300'
                  : 'bg-gradient-to-r from-blue-50/90 via-indigo-50/80 to-purple-50/90 border-[#2952F3]/40'
              }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#2952F3]">
                <Sparkles className="w-4 h-4 text-indigo-600 animate-pulse shrink-0" />
                <span>Preenchimento Inteligente via Print do Worklab</span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200 shadow-2xs shrink-0">
                Ctrl + V Suportado
              </span>
            </div>

            <p className="text-xs text-gray-600 font-medium leading-relaxed">
              Tire um print da tela de atendimento/orçamento do Worklab e{' '}
              <strong className="text-gray-900 font-bold">pressione Ctrl + V</strong> aqui, ou solte o print
              nesta área. A IA lê nome, CPF, endereço, ponto de referência, telefone, exames e valores
              automaticamente.
            </p>

            {/* Preview da Imagem + Ações */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Botão de Colar direto do Clipboard */}
                <button
                  type="button"
                  onClick={handleColarDoClipboardClick}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#2952F3] hover:bg-blue-700 active:scale-95 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
                  title="Colar print ou texto da Área de Transferência do Windows (Ctrl+V)"
                >
                  <Clipboard className="w-4 h-4" />
                  <span>Colar do Clipboard (Ctrl+V)</span>
                </button>

                <label className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white hover:bg-indigo-50/50 text-[#2952F3] border border-blue-300 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer">
                  <Camera className="w-4 h-4 text-[#2952F3]" />
                  <span>{imagemPreviewUrl ? 'Trocar Print' : 'Carregar Imagem'}</span>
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

                <button
                  type="button"
                  onClick={() => setMostrarAreaTexto(!mostrarAreaTexto)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 rounded-xl text-xs font-semibold transition shadow-xs cursor-pointer"
                  title="Colar texto copiado do Worklab diretamente"
                >
                  <FileText className="w-3.5 h-3.5 text-gray-500" />
                  <span>{mostrarAreaTexto ? 'Ocultar Caixa Texto' : 'Colar Texto'}</span>
                </button>

                {imagemPreviewUrl && (
                  <button
                    type="button"
                    onClick={limparPrint}
                    className="text-xs text-gray-500 hover:text-rose-600 font-bold px-2 py-1.5 rounded-lg hover:bg-white/80 transition cursor-pointer"
                  >
                    Remover Print
                  </button>
                )}

                {carregandoOcr && (
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 bg-white px-3 py-1.5 rounded-xl border border-indigo-200 shadow-2xs">
                    <Loader2 className="w-4 h-4 animate-spin text-[#2952F3]" />
                    <span>Lendo dados com IA...</span>
                  </div>
                )}
              </div>

              {/* Miniatura do print anexado */}
              {imagemPreviewUrl && (
                <div className="flex items-center gap-2.5 bg-white/95 p-1.5 rounded-xl border border-gray-200 shadow-xs shrink-0">
                  <img
                    src={imagemPreviewUrl}
                    alt="Print do Worklab"
                    className="w-12 h-12 object-cover rounded-lg border border-gray-200"
                  />
                  <div className="text-[11px] leading-tight pr-2">
                    <span className="font-bold text-gray-900 block">Print Anexado</span>
                    <span className="text-[10px] text-gray-500 block">Worklab Atendimento</span>
                  </div>
                </div>
              )}
            </div>

            {/* Caixa de Texto Manual Opcional */}
            {mostrarAreaTexto && (
              <div className="p-3.5 bg-white rounded-xl border border-blue-200 space-y-2 mt-1 shadow-2xs">
                <label className="block text-[11px] font-bold text-gray-700">
                  Cole o texto copiado da tela do Worklab (Ctrl+V ou clique direito &gt; Colar):
                </label>
                <textarea
                  rows={3}
                  value={textoColadoManual}
                  onChange={(e) => setTextoColadoManual(e.target.value)}
                  placeholder="Cole aqui o texto copiado do Worklab..."
                  className="w-full text-xs font-mono p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#2952F3] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (textoColadoManual.trim()) {
                        processarTextoWorklab(textoColadoManual.trim());
                      }
                    }}
                    className="px-3 py-1.5 bg-[#2952F3] hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
                  >
                    Preencher Dados do Texto
                  </button>
                </div>
              </div>
            )}

            {/* Sucesso: Badges de Campos Detectados e Resumo Padronizado */}
            {feedbackOcr && !carregandoOcr && (
              <div className="space-y-2.5 mt-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100/80 px-3 py-1.5 rounded-xl border border-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{feedbackOcr}</span>
                </div>

                {extracaoPadronizada && (
                  <div className="p-3 bg-white/90 rounded-xl border border-emerald-200 text-xs text-gray-800 shadow-2xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-gray-900 border-b border-gray-100 pb-1.5">
                      <span>👤 {extracaoPadronizada.nome_completo || 'Paciente identificado'}</span>
                      <span className="text-emerald-700 font-mono text-[11px]">
                        📱 {extracaoPadronizada.celular_whatsapp || 'Sem celular'}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-600 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                      <span>{extracaoPadronizada.local_coleta.endereco_completo || extracaoPadronizada.local_coleta.endereco}</span>
                    </div>
                    <div className="text-[11px] font-semibold text-indigo-700 flex items-center justify-between pt-0.5">
                      <span>🧪 {extracaoPadronizada.exames_solicitados.quantidade} exames identificados na tabela</span>
                      <span className="text-[10px] text-gray-500 font-normal">Preenchimento automático</span>
                    </div>
                  </div>
                )}

                {camposIdentificados.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {camposIdentificados.map((campo, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-white text-emerald-800 border border-emerald-200 shadow-2xs"
                      >
                        <Check className="w-3 h-3 text-emerald-600" />
                        {campo}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Erro: Alerta e Botão de Retry */}
            {erroOcr && !carregandoOcr && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs font-semibold text-rose-800 bg-rose-50 px-3.5 py-2.5 rounded-xl border border-rose-300 shadow-2xs">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{erroOcr}</span>
                </div>
                {arquivoAtual && (
                  <button
                    type="button"
                    onClick={() => processarArquivoImagem(arquivoAtual)}
                    className="inline-flex items-center gap-1 px-3 py-1 bg-white hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-lg text-xs font-bold transition shadow-xs cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Tentar Novamente
                  </button>
                )}
              </div>
            )}
          </div>

          <form id="form-agendamento" onSubmit={handleSalvar} className="shrink-0 flex flex-col gap-6">
            {/* 1. Data, Horário e Coletador Responsável */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Data ({categoria === 'citologia' ? 'Citologia' : categoria === 'eletrocardiograma' ? 'ECG' : 'Coleta'}) *
                </label>
                <input
                  type="date"
                  required
                  min={agendamentoEdicao ? undefined : hojeYMD}
                  value={data}
                  onChange={(e) => {
                    if (!agendamentoEdicao && e.target.value < hojeYMD) {
                      alert('Não é possível selecionar uma data passada para novo agendamento.');
                      setData(hojeYMD);
                      return;
                    }
                    setData(e.target.value);
                  }}
                  className="w-full text-xs font-semibold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Horário (Início) *
                </label>
                <select
                  required
                  value={horario}
                  onChange={(e) => setHorario(e.target.value)}
                  className="w-full text-xs font-bold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-[#2952F3] focus:bg-white cursor-pointer"
                >
                  {slotsDisponiveis.length === 0 ? (
                    <option value="" disabled>
                      Nenhum horário livre nesta data
                    </option>
                  ) : (
                    slotsDisponiveis.map((slot) => {
                      const ocupados = (slot.agendamentos || []).filter(
                        (ag) =>
                          ag.status !== 'cancelado' &&
                          (!agendamentoEdicao || ag.id !== agendamentoEdicao.id)
                      ).length;
                      const vagas = slot.vagasRestantes ?? 1;
                      const rotuloDisponibilidade =
                        ocupados === 0 || !permiteMultiplosNoMesmoHorario(categoria)
                          ? '(Livre)'
                          : `(${ocupados} agendado${ocupados > 1 ? 's' : ''} • ${vagas} coletador${vagas > 1 ? 'es' : ''} livre${vagas > 1 ? 's' : ''})`;
                      return (
                        <option key={slot.horario} value={slot.horario}>
                          {slot.horario} às {slot.horarioFim} {rotuloDisponibilidade}
                        </option>
                      );
                    })
                  )}
                </select>
                {slotsDisponiveis.length === 0 && (
                  <p className="text-[10px] text-rose-600 font-bold mt-1">
                    Não há horários disponíveis para agendamento nesta data (todos os coletadores ocupados ou horários encerrados). Escolha outra data.
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-gray-700">
                    Profissional Responsável *
                  </label>
                  {categoria === 'medico' && (
                    <span className="text-[11px] font-semibold text-[#2952F3]">
                      {usuariosMatriz.length} usuário(s) em matriz
                    </span>
                  )}
                </div>
                {categoria === 'medico' ? (
                  <div className="relative">
                    <div className="relative flex items-center">
                      <User className="w-4 h-4 text-gray-400 absolute left-3 pointer-events-none" />
                      <input
                        type="text"
                        value={buscaProfissional}
                        onFocus={() => setDropdownProfissionalAberto(true)}
                        onChange={(e) => {
                          setBuscaProfissional(e.target.value);
                          setColetadorId(e.target.value);
                          setDropdownProfissionalAberto(true);
                        }}
                        placeholder="Digite ou selecione o responsável"
                        className="w-full text-xs font-bold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl pl-9 pr-8 py-2 focus:ring-2 focus:ring-[#2952F3] focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setDropdownProfissionalAberto((p) => !p)}
                        className="absolute right-2.5 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                    {dropdownProfissionalAberto && (
                      <div className="absolute z-50 mt-1.5 w-full bg-white border border-gray-200 rounded-2xl shadow-xl overflow-hidden">
                        <div className="flex items-center justify-between px-3.5 py-2 border-b border-gray-100 bg-gray-50/70">
                          <span className="text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">
                            Usuários de Matriz
                          </span>
                          <button
                            type="button"
                            onClick={() => setDropdownProfissionalAberto(false)}
                            className="text-gray-400 hover:text-gray-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="max-h-52 overflow-y-auto divide-y divide-gray-50">
                          {(usuariosMatriz.length > 0 ? usuariosMatriz : coletadoresAtivosLista)
                            .filter((u) => {
                              const q = buscaProfissional.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                u.nome.toLowerCase().includes(q) ||
                                (u.email || '').toLowerCase().includes(q) ||
                                (u.cargo || '').toLowerCase().includes(q)
                              );
                            })
                            .map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => {
                                  setColetadorId(u.id);
                                  setBuscaProfissional(u.nome);
                                  setDropdownProfissionalAberto(false);
                                }}
                                className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 hover:bg-blue-50/60 text-left transition cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-7 h-7 rounded-full bg-blue-100 text-[#2952F3] text-xs font-black flex items-center justify-center shrink-0">
                                    {u.nome.charAt(0).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-gray-900 truncate">
                                      {u.nome}
                                    </p>
                                    {u.email && (
                                      <p className="text-[10px] text-gray-400 truncate">
                                        {u.email}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <span className="shrink-0 px-2 py-0.5 rounded-full bg-gray-100 text-[10px] font-bold text-gray-600 uppercase">
                                  {u.cargo || 'Matriz'}
                                </span>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                <select
                  value={coletadorId}
                  onChange={(e) => setColetadorId(e.target.value)}
                  disabled={carregandoColetadores || coletadoresAtivosLista.length === 0}
                  className="w-full text-xs font-bold text-gray-900 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3] focus:bg-white disabled:bg-gray-100 disabled:text-gray-400"
                >
                  {carregandoColetadores ? (
                    <option value="" disabled>
                      Carregando profissionais...
                    </option>
                  ) : coletadoresAtivosLista.length === 0 ? (
                    <option value="" disabled>
                      Nenhum profissional cadastrado com esse perfil
                    </option>
                  ) : (
                    coletadoresAtivosLista.map((c) => {
                      const conflito = encontrarConflitoHorarioColetador(
                        data,
                        horario,
                        c,
                        agendamentosExistentes,
                        agendamentoEdicao?.id
                      );
                      return (
                        <option key={c.id} value={c.id} disabled={Boolean(conflito)}>
                          {c.nome} ({c.cargo || 'Coletador'})
                          {conflito ? ' — Ocupado neste horário' : ''}
                        </option>
                      );
                    })
                  )}
                </select>
                )}
                {agendamentosNoHorarioSelecionado.length > 0 && (
                  <p className="text-[10px] text-blue-700 font-semibold mt-1 leading-snug">
                    Horário já ocupado por{' '}
                    {agendamentosNoHorarioSelecionado
                      .map((a) => a.coletadorResponsavel?.nome)
                      .filter(Boolean)
                      .join(', ')}
                    . Você pode agendar no mesmo horário escolhendo outro coletador livre.
                  </p>
                )}
                {!carregandoColetadores && coletadoresAtivosLista.length === 0 && (
                  <p className="text-[10px] text-amber-600 font-bold mt-1">
                    Nenhum profissional cadastrado com o perfil Técnico de Lab / Aux. Laboratório ou Analista de Nível Superior.
                  </p>
                )}
              </div>
            </div>

            {/* 2. Dados do Paciente */}
            <div className="border border-gray-200 rounded-2xl p-4 flex flex-col gap-3 bg-gray-50/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5 uppercase tracking-wide">
                  <User className="w-4 h-4 text-[#2952F3]" />
                  Dados do Paciente
                </span>

                {correlacaoPaciente && pacienteNome.trim() && (
                  <div className="flex items-center gap-2">
                    {correlacaoPaciente.statusPaciente === 'novo' ? (
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shadow-2xs">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        Novo Paciente (Reconhecido)
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 shadow-2xs">
                        <Check className="w-3 h-3 text-blue-600" />
                        Paciente Já Cadastrado ({correlacaoPaciente.historicoColetasCount} {correlacaoPaciente.historicoColetasCount === 1 ? 'coleta' : 'coletas'} no histórico)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Alerta de Duplicidade */}
              {correlacaoPaciente?.duplicidadeDetectada && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-xs font-semibold flex items-start gap-2.5 shadow-2xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-bold text-amber-950">Aviso de Possível Agendamento Duplicado:</strong>
                    <span>{correlacaoPaciente.mensagemDuplicidade}</span>
                  </div>
                </div>
              )}

              {/* Alerta de Campos Incompletos / Baixa Confiança */}
              {correlacaoPaciente && correlacaoPaciente.camposIncompletos.length > 0 && pacienteNome.trim() && (
                <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl text-blue-800 text-[11px] font-medium flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>
                    Campos recomendados para conferir ou preencher: <strong>{correlacaoPaciente.camposIncompletos.join(', ')}</strong>
                  </span>
                </div>
              )}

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
                    placeholder="Ex: Nome Completo do Paciente"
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
                    placeholder="Ex: (83) 99999-9999"
                    className="w-full text-xs font-semibold text-gray-900 bg-white border border-gray-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-[#2952F3]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    {categoria === 'medico' ? 'CRM' : 'CPF'}
                  </label>
                  <input
                    type="text"
                    value={pacienteCpf}
                    onChange={(e) => setPacienteCpf(e.target.value)}
                    placeholder={categoria === 'medico' ? 'Ex: CRM/UF 12345' : '000.000.000-00'}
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

            {/* 3. Endereço / Local do Atendimento */}
            {categoria === 'coleta_domiciliar' ? (
              <div className="border border-gray-200 rounded-2xl p-4 flex flex-col gap-3 bg-gray-50/50">
                <span className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5 uppercase tracking-wide">
                  <MapPin className="w-4 h-4 text-rose-500" />
                  Local do Atendimento / Coleta Domiciliar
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
            ) : (
              <div className="border border-purple-200 bg-purple-50/80 rounded-2xl p-4 flex items-center gap-3.5 shadow-2xs">
                <div className="w-10 h-10 rounded-xl bg-purple-100 border border-purple-200 flex items-center justify-center text-purple-700 shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <span className="text-xs font-extrabold text-purple-950 flex items-center gap-1.5">
                    Realização na Matriz (Atendimento Presencial)
                  </span>
                  <p className="text-[11px] font-medium text-purple-800 mt-0.5 leading-relaxed">
                    Exames de {categoria === 'citologia' ? 'Citologia (Preventivo)' : 'Eletrocardiograma (ECG)'} são realizados exclusivamente na sede do laboratório (Matriz). Não é necessário preencher endereço residencial e não há taxa de deslocamento.
                  </p>
                </div>
              </div>
            )}

            {/* 4. Exames & Jejum */}
            {categoria !== 'medico' && (
              <div className="border border-gray-200 rounded-2xl p-4 flex flex-col gap-3 bg-gray-50/50">
                <span className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5 uppercase tracking-wide">
                  <FileText className="w-4 h-4 text-purple-600" />
                  {categoria === 'citologia'
                    ? 'Procedimento / Citologia'
                    : categoria === 'eletrocardiograma'
                      ? 'Procedimento / Eletrocardiograma (ECG)'
                      : 'Exames Solicitados'}{' '}
                  ({exames.length})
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
            )}

            {/* 5. Valores */}
            {categoria !== 'medico' && (
              <div className={categoria === 'coleta_domiciliar' ? 'grid grid-cols-2 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
                {categoria === 'coleta_domiciliar' && (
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
                )}

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    {categoria === 'coleta_domiciliar' ? 'Valor Total Geral (R$)' : 'Valor do Procedimento (R$)'}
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
            )}
          </form>
        </div>

        {/* Rodapé do Modal */}
        <div className="flex items-center justify-end px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-100 bg-gray-50/80 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-4">
          <button
            type="submit"
            form="form-agendamento"
            disabled={salvando}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-6 py-3 min-h-[44px] bg-[#2952F3] hover:bg-blue-700 active:scale-98 text-white rounded-xl text-sm sm:text-xs font-black shadow-md transition cursor-pointer"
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

      {/* Tela de Carregamento Scanner IA para Leitura de Print colado via Ctrl+V */}
      <TelaCarregandoLeituraWorklab
        visivel={carregandoOcr}
        imagemPreviewUrl={imagemPreviewUrl}
        nomeArquivo={arquivoAtual instanceof File ? arquivoAtual.name : 'print_worklab_ctrl_v.png'}
      />
    </div>
  );
};
