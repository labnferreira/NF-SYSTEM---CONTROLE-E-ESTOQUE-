import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Send,
  Paperclip,
  Image as ImageIcon,
  X,
  Check,
  CheckCircle2,
  Calendar,
  Clock,
  User,
  MapPin,
  Phone,
  FileText,
  Printer,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertTriangle,
  Clipboard,
  ExternalLink,
  Navigation,
  DollarSign,
  Maximize2,
  Bot,
} from 'lucide-react';
import type {
  AgendamentoColetaDomiciliar,
  ColetadorResponsavel,
  ExameItemColeta,
} from '../../../types/agendaColeta';
import {
  extrairDadosWorklabPrint,
  extrairDadosTextoWorklab,
  lerClipboardDoNavegador,
  extrairArquivoOuTextoDoClipboard,
  gerarLinksGps,
} from '../../../services/agendaWorklabOcrService';
import { TelaCarregandoLeituraWorklab } from './TelaCarregandoLeituraWorklab';
import { isHorarioPassado, obterNomeUsuarioAgendamento } from '../../../services/agendaColetaService';

export interface AnexoPrintChat {
  id: string;
  nome: string;
  url: string;
  tamanhoKb: number;
  arquivo: File | Blob;
}

export interface MensagemChatCopilot {
  id: string;
  remetente: 'usuario' | 'ia';
  texto?: string;
  anexos?: AnexoPrintChat[];
  dadosExtraidos?: Partial<AgendamentoColetaDomiciliar>;
  camposIdentificados?: string[];
  agendamentoConfirmado?: AgendamentoColetaDomiciliar;
  horarioSugerido?: string;
  dataSugerida?: string;
  coletadorId?: string;
  carregando?: boolean;
  erro?: string;
  criadoEm: string;
}

interface AgendaChatCopilotProps {
  dataPadrao: string;
  coletadores: ColetadorResponsavel[];
  onAgendamentoCriado: (agendamento: AgendamentoColetaDomiciliar) => Promise<void>;
  onAbrirModalEdicao?: (dadosIniciais?: Partial<AgendamentoColetaDomiciliar>, imagem?: File | Blob) => void;
  onEmitirComprovante?: (agendamento: AgendamentoColetaDomiciliar) => void;
}

export const AgendaChatCopilot: React.FC<AgendaChatCopilotProps> = ({
  dataPadrao,
  coletadores,
  onAgendamentoCriado,
  onAbrirModalEdicao,
  onEmitirComprovante,
}) => {
  const [mensagens, setMensagens] = useState<MensagemChatCopilot[]>([
    {
      id: 'msg-welcome',
      remetente: 'ia',
      texto:
        '👋 Olá! Sou o **Assistente de Coletas do Worklab**. Cole o print do atendimento (com Ctrl+V) ou clique no clipe para anexar. Mostrarei a imagem aqui igual no chat do Antigravity e agendarei a coleta com 1 clique!',
      criadoEm: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [anexosPendentes, setAnexosPendentes] = useState<AnexoPrintChat[]>([]);
  const [textoPrompt, setTextoPrompt] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [recolhido, setRecolhido] = useState(false);
  const [imagemAmpliadaUrl, setImagemAmpliadaUrl] = useState<string | null>(null);
  const [imagemProcessando, setImagemProcessando] = useState<{ url: string; nome: string } | null>(null);
  const [arrastandoSobre, setArrastandoSobre] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fimChatRef = useRef<HTMLDivElement>(null);

  // Rola até o fim do chat ao receber nova mensagem
  useEffect(() => {
    if (!recolhido) {
      if (typeof fimChatRef.current?.scrollIntoView === 'function') {
        fimChatRef.current.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [mensagens, recolhido]);

  // Função para adicionar anexo (suporta File ou Blob)
  const adicionarAnexo = (file: File | Blob, nomeCustom?: string) => {
    const id = `anexo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const url = URL.createObjectURL(file);
    const tamanhoKb = Math.round(file.size / 1024) || 150;
    const nome =
      nomeCustom ||
      (file instanceof File && file.name ? file.name : `print_worklab_${Date.now().toString().slice(-4)}.png`);

    setAnexosPendentes((prev) => [...prev, { id, nome, url, tamanhoKb, arquivo: file }]);
  };

  // Remover anexo pendente
  const removerAnexo = (id: string) => {
    setAnexosPendentes((prev) => prev.filter((a) => a.id !== id));
  };

  // Captura de Ctrl+V na área do chat
  const handlePaste = (e: React.ClipboardEvent) => {
    const conteudo = extrairArquivoOuTextoDoClipboard(e.nativeEvent);
    if (!conteudo) return;

    if (conteudo.tipo === 'imagem') {
      e.preventDefault();
      adicionarAnexo(conteudo.blob, conteudo.nome);
    } else if (conteudo.tipo === 'texto') {
      const t = conteudo.texto.toUpperCase();
      if (t.includes('PACIENTE') || t.includes('ENDEREÇO') || t.includes('FICHÁRIO') || t.includes('CPF')) {
        e.preventDefault();
        setTextoPrompt((prev) => (prev ? `${prev}\n${conteudo.texto}` : conteudo.texto));
      }
    }
  };

  // Botão "Colar do Clipboard" direto
  const handleColarClipboardDireto = async () => {
    const conteudo = await lerClipboardDoNavegador();
    if (!conteudo) {
      alert('Nenhum print ou texto encontrado no clipboard do computador. Copie com Win+Shift+S e tente novamente.');
      return;
    }

    if (conteudo.tipo === 'imagem') {
      adicionarAnexo(conteudo.blob, conteudo.nome);
    } else if (conteudo.tipo === 'texto') {
      setTextoPrompt((prev) => (prev ? `${prev}\n${conteudo.texto}` : conteudo.texto));
    }
  };

  // Enviar / Processar mensagem e prints
  const handleEnviar = async () => {
    if (anexosPendentes.length === 0 && !textoPrompt.trim()) return;

    const anexosParaEnviar = [...anexosPendentes];
    const textoParaEnviar = textoPrompt.trim();
    const horaAtual = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    // 1. Mensagem do Usuário com os anexos mostrados como cartões
    const msgUsuario: MensagemChatCopilot = {
      id: `user_${Date.now()}`,
      remetente: 'usuario',
      texto: textoParaEnviar || (anexosParaEnviar.length > 0 ? 'Analise este print do Worklab para agendamento:' : ''),
      anexos: anexosParaEnviar,
      criadoEm: horaAtual,
    };

    // 2. Mensagem da IA em carregamento
    const msgIaId = `ia_${Date.now()}`;
    const msgIaCarregando: MensagemChatCopilot = {
      id: msgIaId,
      remetente: 'ia',
      carregando: true,
      criadoEm: horaAtual,
    };

    setMensagens((prev) => [...prev, msgUsuario, msgIaCarregando]);
    if (anexosParaEnviar.length > 0) {
      setImagemProcessando({ url: anexosParaEnviar[0].url, nome: anexosParaEnviar[0].nome });
    } else {
      setImagemProcessando(null);
    }
    setAnexosPendentes([]);
    setTextoPrompt('');
    setEnviando(true);

    try {
      let resultadoOcr;

      // Prioridade 1: se houver imagem anexada, usa Gemini Vision
      if (anexosParaEnviar.length > 0) {
        resultadoOcr = await extrairDadosWorklabPrint(anexosParaEnviar[0].arquivo);
      } else if (textoParaEnviar) {
        // Se houver apenas texto, usa parser de texto
        resultadoOcr = extrairDadosTextoWorklab(textoParaEnviar);
      }

      if (resultadoOcr && resultadoOcr.sucesso && resultadoOcr.dados) {
        setMensagens((prev) =>
          prev.map((m) =>
            m.id === msgIaId
              ? {
                ...m,
                carregando: false,
                dadosExtraidos: resultadoOcr.dados,
                camposIdentificados: resultadoOcr.camposIdentificados,
                horarioSugerido: '07:30',
                dataSugerida: dataPadrao,
                coletadorId: coletadores[0]?.id || '',
              }
              : m
          )
        );
      } else {
        setMensagens((prev) =>
          prev.map((m) =>
            m.id === msgIaId
              ? {
                ...m,
                carregando: false,
                erro: resultadoOcr?.mensagem || 'Não foi possível extrair dados do print.',
              }
              : m
          )
        );
      }
    } catch (err: any) {
      setMensagens((prev) =>
        prev.map((m) =>
          m.id === msgIaId
            ? {
              ...m,
              carregando: false,
              erro: `Erro no processamento: ${err.message}`,
            }
            : m
        )
      );
    } finally {
      setEnviando(false);
      setImagemProcessando(null);
    }
  };

  // Confirmar agendamento a partir do card de resposta da IA
  const handleConfirmarAgendamentoCard = async (msg: MensagemChatCopilot) => {
    if (!msg.dadosExtraidos) return;

    const d = msg.dadosExtraidos;
    const dataAg = msg.dataSugerida || dataPadrao;
    const horarioAg = msg.horarioSugerido || '07:30';

    if (isHorarioPassado(dataAg, horarioAg)) {
      alert('Não é possível criar agendamento para um horário que já passou hoje. Por favor, ajuste o horário ou a data.');
      return;
    }
    const coletadorEscolhido =
      coletadores.find((c) => c.id === msg.coletadorId) || coletadores[0];

    // Calcula horário fim (30 min)
    const [h, m] = horarioAg.split(':').map(Number);
    const totalMin = h * 60 + m + 30;
    const hFim = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mFim = String(totalMin % 60).padStart(2, '0');
    const horarioFim = `${hFim}:${mFim}`;

    const enderecoFinal = {
      logradouro: d.endereco?.logradouro || 'Endereço a confirmar',
      numero: d.endereco?.numero || 'S/N',
      bairro: d.endereco?.bairro || 'Centro',
      cidade: d.endereco?.cidade || 'Patos',
      pontoReferencia: d.endereco?.pontoReferencia || '',
      linkGoogleMaps: d.endereco?.linkGoogleMaps || '',
      linkWaze: d.endereco?.linkWaze || '',
    };

    if (!enderecoFinal.linkGoogleMaps) {
      const gps = gerarLinksGps(enderecoFinal);
      enderecoFinal.linkGoogleMaps = gps.linkGoogleMaps;
      enderecoFinal.linkWaze = gps.linkWaze;
    }

    const examesLista = d.exames || [];
    const valorTaxa = d.valorTaxaDeslocamento || 15.0;
    const valorExames = examesLista.reduce((acc, it) => acc + (it.preco || 0), 0);
    const valorTotalFinal = d.valorTotal || valorTaxa + valorExames;

    const novoAg: AgendamentoColetaDomiciliar = {
      id: `ag_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      protocolo: `CD-${dataAg.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      data: dataAg,
      horario: horarioAg,
      horarioFim,
      tipoColeta: 'domiciliar',
      paciente: {
        nome: d.paciente?.nome || 'Paciente sem nome',
        cpfOuRg: d.paciente?.cpfOuRg,
        dataNascimento: d.paciente?.dataNascimento,
        sexo: d.paciente?.sexo || 'F',
        celular: d.paciente?.celular || '',
        fichario: d.paciente?.fichario,
        convenio: d.paciente?.convenio || 'Particular',
      },
      endereco: enderecoFinal,
      exames: examesLista,
      jejumObrigatorio: d.jejumObrigatorio || false,
      instrucoesPreparo: d.instrucoesPreparo || 'Jejum padrão conforme prescrição.',
      observacoesAcesso: d.observacoesAcesso || enderecoFinal.pontoReferencia,
      valorTaxaDeslocamento: valorTaxa,
      valorTotalExames: valorExames,
      valorTotal: valorTotalFinal,
      coletadorResponsavel: coletadorEscolhido,
      status: 'agendado',
      criadoPor: obterNomeUsuarioAgendamento('Copilot Chat IA'),
      criadoEm: new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
    };

    try {
      await onAgendamentoCriado(novoAg);

      // Marca mensagem como confirmada
      setMensagens((prev) =>
        prev.map((item) =>
          item.id === msg.id
            ? { ...item, agendamentoConfirmado: novoAg }
            : item
        )
      );
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar agendamento.');
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-gray-200 shadow-md overflow-hidden flex flex-col transition">
      {/* Topo do Copilot com status e botão de recolher */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 px-5 py-3.5 flex items-center justify-between text-white">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center shadow-sm">
            <Sparkles className="w-5 h-5 text-white animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black tracking-wide text-white">
                Assistente de Agendamento Worklab
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                OCR com Suporte a Prints
              </span>
            </div>
            <p className="text-[11px] text-blue-200">
              Cole prints da tela de atendimento do Worklab com Ctrl+V como no chat do Antigravity
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRecolhido(!recolhido)}
            className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title={recolhido ? 'Expandir chat' : 'Recolher chat'}
          >
            {recolhido ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!recolhido && (
        <div className="flex flex-col">
          {/* Feed de Mensagens do Chat */}
          <div className="p-4 sm:p-5 max-h-[460px] overflow-y-auto space-y-4 bg-slate-50/60">
            {mensagens.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.remetente === 'usuario' ? 'justify-end' : 'justify-start'
                  }`}
              >
                {/* Avatar da IA */}
                {msg.remetente === 'ia' && (
                  <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-2xl rounded-2xl p-4 transition shadow-xs ${msg.remetente === 'usuario'
                    ? 'bg-[#2952F3] text-white rounded-br-xs'
                    : 'bg-white text-gray-800 border border-gray-200 rounded-bl-xs'
                    }`}
                >
                  {/* Texto da Mensagem */}
                  {msg.texto && (
                    <div className="text-xs leading-relaxed whitespace-pre-wrap font-medium">
                      {msg.texto}
                    </div>
                  )}

                  {/* Anexos de Prints enviados pelo Usuário (Estilo Antigravity Cards) */}
                  {msg.anexos && msg.anexos.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2.5">
                      {msg.anexos.map((anexo) => (
                        <div
                          key={anexo.id}
                          onClick={() => setImagemAmpliadaUrl(anexo.url)}
                          className="group relative flex items-center gap-2.5 p-2 bg-black/20 hover:bg-black/30 backdrop-blur-xs rounded-xl border border-white/20 cursor-pointer transition"
                        >
                          <img
                            src={anexo.url}
                            alt={anexo.nome}
                            className="w-14 h-14 object-cover rounded-lg border border-white/30 group-hover:scale-105 transition"
                          />
                          <div className="pr-2 text-left">
                            <span className="text-[11px] font-bold block max-w-[140px] truncate text-white">
                              {anexo.nome}
                            </span>
                            <span className="text-[10px] text-blue-200 block">
                              {anexo.tamanhoKb} KB • Clique para ampliar
                            </span>
                          </div>
                          <Maximize2 className="w-3.5 h-3.5 text-white/70 group-hover:text-white shrink-0 ml-1" />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Spinner de Processamento da IA */}
                  {msg.carregando && (
                    <div className="flex items-center gap-2.5 text-xs text-indigo-700 py-2">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                      <span className="font-bold">
                        Analisando print do Worklab com Inteligência Artificial...
                      </span>
                    </div>
                  )}

                  {/* Alerta de Erro */}
                  {msg.erro && (
                    <div className="mt-2 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{msg.erro}</span>
                    </div>
                  )}

                  {/* Card de Dados Extraídos com Sucesso pela IA */}
                  {msg.dadosExtraidos && !msg.carregando && (
                    <div className="mt-3 bg-gradient-to-r from-blue-50/80 to-indigo-50/80 border border-blue-200 rounded-2xl p-4 space-y-3.5 text-gray-900">
                      <div className="flex items-center justify-between border-b border-blue-200/80 pb-2">
                        <span className="text-xs font-black text-[#2952F3] flex items-center gap-1.5 uppercase tracking-wide">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          Prontuário Worklab Identificado
                        </span>
                        <span className="text-[11px] font-extrabold text-indigo-900 bg-white px-2.5 py-0.5 rounded-full border border-blue-200">
                          {msg.dadosExtraidos.exames?.length || 0} Exames
                        </span>
                      </div>

                      {/* Dados do Paciente e Endereço */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="bg-white p-2.5 rounded-xl border border-gray-200 space-y-1">
                          <span className="text-[10px] font-bold text-gray-400 uppercase block">
                            Paciente
                          </span>
                          <span className="font-bold text-gray-900 block text-xs">
                            {msg.dadosExtraidos.paciente?.nome || 'Nome não identificado'}
                          </span>
                          <div className="flex flex-wrap gap-2 text-[11px] text-gray-600 pt-0.5">
                            {msg.dadosExtraidos.paciente?.cpfOuRg && (
                              <span>CPF: {msg.dadosExtraidos.paciente.cpfOuRg}</span>
                            )}
                            {msg.dadosExtraidos.paciente?.celular && (
                              <span className="font-semibold text-emerald-700">
                                📞 {msg.dadosExtraidos.paciente.celular}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="bg-white p-2.5 rounded-xl border border-gray-200 space-y-1">
                          <span className="text-[10px] font-bold text-gray-400 uppercase block">
                            Endereço da Coleta
                          </span>
                          <span className="font-bold text-gray-900 block text-xs">
                            {msg.dadosExtraidos.endereco?.logradouro}{' '}
                            {msg.dadosExtraidos.endereco?.numero !== 'S/N' &&
                              msg.dadosExtraidos.endereco?.numero}
                            {msg.dadosExtraidos.endereco?.bairro &&
                              ` - ${msg.dadosExtraidos.endereco.bairro}`}
                            , {msg.dadosExtraidos.endereco?.cidade || 'Patos'}
                          </span>
                          {msg.dadosExtraidos.endereco?.pontoReferencia && (
                            <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded block">
                              Ref: {msg.dadosExtraidos.endereco.pontoReferencia}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Lista de Exames */}
                      {msg.dadosExtraidos.exames && msg.dadosExtraidos.exames.length > 0 && (
                        <div className="bg-white p-2.5 rounded-xl border border-gray-200">
                          <span className="text-[10px] font-bold text-gray-400 uppercase block mb-1">
                            Exames Solicitados:
                          </span>
                          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                            {msg.dadosExtraidos.exames.map((ex, idx) => (
                              <span
                                key={idx}
                                className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200"
                              >
                                {ex.codigo && (
                                  <span className="text-[#2952F3] mr-1">{ex.codigo}</span>
                                )}
                                {ex.nome}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Valores */}
                      <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-gray-200 text-xs">
                        <span className="font-bold text-gray-600">
                          Taxa Deslocamento: R${' '}
                          {(msg.dadosExtraidos.valorTaxaDeslocamento || 15).toFixed(2)}
                        </span>
                        <span className="font-black text-emerald-700 text-sm">
                          Total Geral: R$ {(msg.dadosExtraidos.valorTotal || 0).toFixed(2)}
                        </span>
                      </div>

                      {/* Seletor de Coletador e Horário para Confirmação Rápida */}
                      {!msg.agendamentoConfirmado && (
                        <div className="pt-2 border-t border-blue-200 space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                Data:
                              </label>
                              <input
                                type="date"
                                value={msg.dataSugerida || dataPadrao}
                                onChange={(e) =>
                                  setMensagens((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, dataSugerida: e.target.value } : m
                                    )
                                  )
                                }
                                className="w-full text-xs font-bold p-1.5 bg-white border border-gray-300 rounded-lg"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                Horário:
                              </label>
                              <input
                                type="time"
                                step="1800"
                                value={msg.horarioSugerido || '07:30'}
                                onChange={(e) =>
                                  setMensagens((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, horarioSugerido: e.target.value } : m
                                    )
                                  )
                                }
                                className="w-full text-xs font-bold p-1.5 bg-white border border-gray-300 rounded-lg"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                                Coletador(a):
                              </label>
                              <select
                                value={msg.coletadorId || coletadores[0]?.id}
                                onChange={(e) =>
                                  setMensagens((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id ? { ...m, coletadorId: e.target.value } : m
                                    )
                                  )
                                }
                                className="w-full text-xs font-bold p-1.5 bg-white border border-gray-300 rounded-lg"
                              >
                                {coletadores.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.nome} ({c.cargo})
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* Botões de Ação */}
                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                            {onAbrirModalEdicao && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAbrirModalEdicao(
                                    msg.dadosExtraidos,
                                    msg.anexos?.[0]?.arquivo
                                  )
                                }
                                className="px-3 py-2 bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 rounded-xl text-xs font-bold transition cursor-pointer"
                              >
                                Editar no Formulário
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleConfirmarAgendamentoCard(msg)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2952F3] hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md transition cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                              <span>Confirmar Agendamento na Grade</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Agendamento Confirmado com Sucesso */}
                      {msg.agendamentoConfirmado && (
                        <div className="p-3 bg-emerald-100/90 border border-emerald-300 rounded-xl flex items-center justify-between gap-3 text-emerald-950 font-bold text-xs">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                            <div>
                              <span>
                                Coleta Agendada com Sucesso para{' '}
                                {msg.agendamentoConfirmado.paciente.nome}!
                              </span>
                              <span className="text-[10px] text-emerald-800 block">
                                Protocolo: {msg.agendamentoConfirmado.protocolo} • Alarme ativo 30
                                min antes.
                              </span>
                            </div>
                          </div>

                          {onEmitirComprovante && (
                            <button
                              type="button"
                              onClick={() => onEmitirComprovante(msg.agendamentoConfirmado!)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer shrink-0"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Comprovante</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <span className="text-[9px] text-gray-400 block text-right mt-1.5">
                    {msg.criadoEm}
                  </span>
                </div>
              </div>
            ))}
            <div ref={fimChatRef} />
          </div>

          {/* BARRA DE ENTRADA ESTILO ANTIGRAVITY CHAT COM BANDEJA DE ANEXOS */}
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
              const files = e.dataTransfer.files;
              if (files && files.length > 0) {
                for (let i = 0; i < files.length; i++) {
                  if (files[i].type.startsWith('image/')) {
                    adicionarAnexo(files[i]);
                  }
                }
              }
            }}
            className={`p-3 sm:p-4 bg-white border-t border-gray-200 transition ${arrastandoSobre ? 'bg-blue-50 ring-2 ring-indigo-400' : ''
              }`}
          >
            {/* Bandeja de Anexos Pendentes (Cartões com Miniatura e Botão X) */}
            {anexosPendentes.length > 0 && (
              <div className="flex flex-wrap gap-2.5 mb-3 p-2.5 bg-slate-100/90 rounded-2xl border border-slate-200">
                <span className="w-full text-[10px] font-black uppercase text-indigo-900 tracking-wider flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                  Prints anexados prontos para envio ({anexosPendentes.length}):
                </span>

                {anexosPendentes.map((anexo) => (
                  <div
                    key={anexo.id}
                    className="relative flex items-center gap-2 p-1.5 pr-2 bg-white rounded-xl border border-gray-300 shadow-xs group"
                  >
                    <img
                      src={anexo.url}
                      alt={anexo.nome}
                      onClick={() => setImagemAmpliadaUrl(anexo.url)}
                      className="w-12 h-12 object-cover rounded-lg border border-gray-200 cursor-pointer hover:opacity-90 transition"
                      title="Clique para ampliar"
                    />
                    <div className="text-left text-xs max-w-[120px]">
                      <span className="font-bold text-gray-900 block truncate text-[11px]">
                        {anexo.nome}
                      </span>
                      <span className="text-[10px] text-gray-500 block">
                        {anexo.tamanhoKb} KB
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => removerAnexo(anexo.id)}
                      className="p-1 rounded-full text-gray-400 hover:text-rose-600 hover:bg-gray-100 transition cursor-pointer"
                      title="Remover print"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Input e Barra de Ações Integrada */}
            <div className="flex flex-col gap-2 bg-slate-50 border border-slate-300 focus-within:border-[#2952F3] focus-within:bg-white rounded-2xl p-2.5 transition shadow-inner">
              <textarea
                ref={textareaRef}
                rows={2}
                value={textoPrompt}
                onChange={(e) => setTextoPrompt(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleEnviar();
                  }
                }}
                placeholder="Cole o print do Worklab com Ctrl+V aqui, arraste uma imagem ou digite instruções..."
                className="w-full bg-transparent text-xs text-gray-900 placeholder-gray-400 resize-none focus:outline-none leading-relaxed"
              />

              <div className="flex items-center justify-between border-t border-slate-200/80 pt-2">
                <div className="flex items-center gap-1.5">
                  {/* Botão de Anexo (Upload de Arquivo) */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-gray-600 hover:text-indigo-600 hover:bg-white transition cursor-pointer border border-transparent hover:border-gray-200"
                    title="Anexar print do computador"
                  >
                    <Paperclip className="w-4 h-4" />
                    <span className="hidden sm:inline">Anexar Print</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = e.target.files;
                      if (files && files.length > 0) {
                        for (let i = 0; i < files.length; i++) {
                          adicionarAnexo(files[i]);
                        }
                      }
                    }}
                  />

                  {/* Botão Colar do Clipboard */}
                  <button
                    type="button"
                    onClick={handleColarClipboardDireto}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-indigo-700 hover:bg-indigo-50 transition cursor-pointer border border-indigo-200 bg-white"
                    title="Lê a área de transferência do Windows (Ctrl+V)"
                  >
                    <Clipboard className="w-4 h-4 text-indigo-600" />
                    <span>Colar (Ctrl+V)</span>
                  </button>
                </div>

                {/* Botão Enviar / Processar */}
                <button
                  type="button"
                  onClick={handleEnviar}
                  disabled={enviando || (anexosPendentes.length === 0 && !textoPrompt.trim())}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2952F3] hover:bg-blue-700 disabled:opacity-40 text-white rounded-xl text-xs font-black transition shadow-sm cursor-pointer"
                >
                  {enviando ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>{enviando ? 'Processando...' : 'Enviar Print'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Lightbox para Ampliar Print Anexado */}
      {imagemAmpliadaUrl && (
        <div
          onClick={() => setImagemAmpliadaUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={imagemAmpliadaUrl}
              alt="Print Ampliado"
              className="max-w-full max-h-[85vh] object-contain rounded-2xl border border-white/20 shadow-2xl"
            />
            <button
              type="button"
              onClick={() => setImagemAmpliadaUrl(null)}
              className="absolute -top-3 -right-3 p-2 bg-gray-900 text-white rounded-full hover:bg-rose-600 transition shadow-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Tela de Carregamento Scanner IA para Leitura de Print */}
      <TelaCarregandoLeituraWorklab
        visivel={enviando}
        imagemPreviewUrl={imagemProcessando?.url || null}
        nomeArquivo={imagemProcessando?.nome || 'print_worklab.png'}
      />
    </div>
  );
};
