import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router';
import {
  Bell,
  BellRing,
  Check,
  ExternalLink,
  CheckCheck,
  AlertCircle,
  Truck,
  DollarSign,
  ShieldAlert,
  Wrench,
  Package,
  Calendar,
  Sparkles,
} from 'lucide-react';
import {
  buscarMinhasNotificacoes,
  marcarNotificacaoLida,
  marcarTodasNotificacoesLidas,
  dispararNotificacaoCentralizada,
  NotificacaoItem,
} from '../services/notificacoesService';
import { getSession } from '../utils/session';
import { construirUrlCriarAlarmeApp } from '../utils/alarmeCelular';
import {
  isWebPushSupported,
  obterPermissaoNotificacao,
  solicitarPermissaoEInscreverPush,
  sincronizarInscricaoSePermitido,
} from '../services/webPushService';


/**
 * Formata timestamps para tempo relativo legível (ex: "há 5 min")
 */
function formatarTempoRelativo(isoString: string): string {
  try {
    const data = new Date(isoString);
    const agora = new Date();
    const diffMs = agora.getTime() - data.getTime();
    const diffMin = Math.floor(diffMs / 60000);

    if (diffMin < 1) return 'Agora mesmo';
    if (diffMin < 60) return `Há ${diffMin} min`;
    const diffHoras = Math.floor(diffMin / 60);
    if (diffHoras < 24) return `Há ${diffHoras}h`;
    const diffDias = Math.floor(diffHoras / 24);
    if (diffDias === 1) return 'Ontem';
    if (diffDias < 7) return `Há ${diffDias} dias`;

    return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

/**
 * Retorna ícone visual conforme o tipo de evento da notificação
 */
function getIconeEvento(tipoEvento: string) {
  switch (tipoEvento) {
    case 'coleta_alarme_30min':
      return <BellRing className="w-4 h-4 text-rose-600" />;
    case 'coleta_escalada':
    case 'coleta_alterada':
    case 'coleta_cancelada':
      return <Truck className="w-4 h-4 text-emerald-600" />;
    case 'financeiro_conta_vencendo':
    case 'financeiro_nova_despesa':
    case 'faturamento_prefeitura_novo':
    case 'faturamento_plano_saude_novo':
      return <DollarSign className="w-4 h-4 text-amber-600" />;
    case 'divergencia_triagem':
    case 'lote_vencendo':
    case 'estoque_minimo_tecnico':
      return <ShieldAlert className="w-4 h-4 text-red-600" />;
    case 'equipamento_manutencao_vencida':
    case 'equipamento_baixa':
    case 'alerta_sistema_ti':
      return <Wrench className="w-4 h-4 text-blue-600" />;
    case 'cotacao_finalizada':
      return <Package className="w-4 h-4 text-indigo-600" />;
    case 'lembrete_confirmacao_coleta':
      return <Calendar className="w-4 h-4 text-cyan-600" />;
    default:
      return <Sparkles className="w-4 h-4 text-gray-600" />;
  }
}

export default function CentralNotificacoesSininho() {
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [notificacoes, setNotificacoes] = useState<NotificacaoItem[]>([]);
  const [totalNaoLidas, setTotalNaoLidas] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [permissaoPush, setPermissaoPush] = useState<NotificationPermission>('default');
  const [ativandoPush, setAtivandoPush] = useState(false);
  const [enviandoTeste, setEnviandoTeste] = useState(false);
  const [feedbackTeste, setFeedbackTeste] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Carrega permissão inicial de Web Push e garante sincronização da assinatura
  useEffect(() => {
    const perm = obterPermissaoNotificacao();
    setPermissaoPush(perm);

    // Se já tiver permissão no dispositivo, garante sincronização da inscrição push com o usuário atual da sessão
    if (perm === 'granted') {
      sincronizarInscricaoSePermitido().catch((err) => {
        console.warn('[CentralNotificacoes] Sincronização em background falhou:', err);
      });
    }
  }, []);

  // Busca notificações no servidor
  const carregarNotificacoes = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await buscarMinhasNotificacoes();
      if (res.ok) {
        setNotificacoes(res.notificacoes);
        setTotalNaoLidas(res.totalNaoLidas);
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  // Polling leve a cada 30 segundos e ao focar a aba
  useEffect(() => {
    carregarNotificacoes();

    const interval = setInterval(() => {
      carregarNotificacoes();
    }, 30000);

    const onFocus = () => carregarNotificacoes();
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [carregarNotificacoes]);

  // Fecha o dropdown ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setAberto(false);
      }
    }
    if (aberto) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [aberto]);

  // Clique no botão "Ativar Notificações"
  const handleAtivarPush = async () => {
    setAtivandoPush(true);
    try {
      const resultado = await solicitarPermissaoEInscreverPush();
      setPermissaoPush(resultado.permissao);
      if (resultado.sucesso) {
        // Notificação de boas-vindas sutil
        carregarNotificacoes();
      }
    } finally {
      setAtivandoPush(false);
    }
  };

  // Ao clicar para ler a mensagem, remove imediatamente do painel e apaga no servidor
  const handleItemClick = async (notif: NotificacaoItem) => {
    setNotificacoes((prev) => prev.filter((item) => item.id !== notif.id));
    setTotalNaoLidas((prev) => Math.max(0, prev - 1));
    void marcarNotificacaoLida(notif.id);
  };

  // Abre o link de destino e já apaga a notificação como lida
  const handleAbrirDestino = (e: React.MouseEvent, notif: NotificacaoItem) => {
    e.stopPropagation();
    setNotificacoes((prev) => prev.filter((item) => item.id !== notif.id));
    setTotalNaoLidas((prev) => Math.max(0, prev - 1));
    void marcarNotificacaoLida(notif.id);
    setAberto(false);

    if (notif.url_destino) {
      if (notif.url_destino.startsWith('http://') || notif.url_destino.startsWith('https://')) {
        window.open(notif.url_destino, '_blank', 'noopener,noreferrer');
      } else {
        navigate(notif.url_destino);
      }
    }
  };

  // Limpar / apagar todas as notificações
  const handleMarcarTodasLidas = async () => {
    setNotificacoes([]);
    setTotalNaoLidas(0);
    await marcarTodasNotificacoesLidas();
  };

  // Envia notificação de teste push para o dispositivo atual
  const handleEnviarTeste = async () => {
    setEnviandoTeste(true);
    setFeedbackTeste(null);
    try {
      // 1. Garante que o aparelho está inscrito com a chave VAPID ativa no servidor
      const subRes = await solicitarPermissaoEInscreverPush();
      setPermissaoPush(subRes.permissao);

      if (!subRes.sucesso) {
        setFeedbackTeste(`⚠️ ${subRes.motivo || 'Não foi possível inscrever este aparelho.'}`);
        return;
      }

      const session = getSession();
      const destinatarioId = session?.userId || session?.id || session?.email || 'admin@lab.com';
      const meuNome = session?.nome || 'Você';

      const urlAlarmeTeste = construirUrlCriarAlarmeApp({
        horario: '08:30',
        paciente: 'Coleta Domiciliar (Teste)',
        endereco: 'Centro',
        categoria: 'coleta_domiciliar',
      });

      // 2. Dispara notificação de teste diretamente para o usuário com botões de ação nativos
      const res = await dispararNotificacaoCentralizada({
        tipo_evento: 'coleta_escalada',
        titulo: 'NFSystem • Coleta Domiciliar',
        mensagem: `${meuNome}, nova coleta agendada para às 08:30 no Centro. Toque abaixo para ver a rota ou criar alarme.`,
        url_destino: 'https://maps.google.com',
        url_rota: 'https://maps.google.com',
        url_app: '/app/agenda',
        url_alarme: urlAlarmeTeste,
        actions: [
          { action: 'rota', title: 'VER ROTA' },
          { action: 'alarme', title: '⏰ CRIAR ALARME' },
        ],
        userId: destinatarioId,
      });

      if (res.ok) {
        if (res.pushEnviadosCount && res.pushEnviadosCount > 0) {
          setFeedbackTeste(`✅ Push enviado para ${res.pushEnviadosCount} aparelho(s)! Feche o navegador para testar.`);
        } else if (res.pushErros && res.pushErros.length > 0) {
          const erro0 = res.pushErros[0];
          setFeedbackTeste(
            `⚠️ Erro no provedor Push (HTTP ${erro0.statusCode || '?'}): ${erro0.message}`
          );
        } else {
          setFeedbackTeste('⚠️ Aviso salvo, mas este aparelho ainda não recebeu o push nativo. Verifique se o botão Ativar Notificações foi aceito.');
        }
        carregarNotificacoes();
        setTimeout(() => setFeedbackTeste(null), 10000);
      } else {
        setFeedbackTeste('⚠️ Falha ao disparar. Verifique a conexão.');
      }
    } catch (err: any) {
      setFeedbackTeste(`Erro: ${err?.message || 'Falha de envio'}`);
    } finally {
      setEnviandoTeste(false);
    }
  };

  return (
    <div className="relative flex items-center gap-1.5 sm:gap-2" ref={dropdownRef}>
      {/* Botão Discreto: Ativar Notificações (visível se permissão for 'default' e suportado) */}
      {isWebPushSupported() && permissaoPush === 'default' && (
        <button
          type="button"
          onClick={handleAtivarPush}
          disabled={ativandoPush}
          className="relative inline-flex items-center gap-1.5 rounded-full border border-blue-300 bg-blue-50/90 hover:bg-blue-100 text-[#1F3C88] px-2.5 py-1 text-[11px] font-semibold transition shadow-xs cursor-pointer disabled:opacity-50"
          title="Receba avisos de coletas escaladas e alertas operacionais"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-600" />
          </span>
          <span className="hidden sm:inline">
            {ativandoPush ? 'Ativando...' : 'Ativar Notificações'}
          </span>
          <span className="sm:hidden">{ativandoPush ? '...' : 'Notificações'}</span>
        </button>
      )}

      {/* Ícone do Sininho */}
      <button
        type="button"
        onClick={() => {
          setAberto(!aberto);
          if (!aberto) carregarNotificacoes();
        }}
        className="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-[#E5E8F0] bg-white text-gray-700 hover:bg-[#F5F7FB] transition shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3558C8]/20"
        title="Central de Notificações"
        aria-label="Central de Notificações"
      >
        <Bell className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-gray-700" />
        {totalNaoLidas > 0 && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-red-600 rounded-full border-2 border-white shadow-xs animate-in zoom-in-50">
            {totalNaoLidas > 99 ? '99+' : totalNaoLidas}
          </span>
        )}
      </button>

      {/* Dropdown / Painel Flutuante de Notificações */}
      {aberto && (
        <div className="absolute right-0 top-full mt-2 w-[320px] sm:w-[380px] max-w-[calc(100vw-24px)] rounded-2xl border border-[#E5E8F0] bg-white shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Cabeçalho do Painel */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#F0F2F7] bg-gradient-to-r from-gray-50/70 to-white">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-gray-900">Notificações</span>
              {totalNaoLidas > 0 && (
                <span className="rounded-full bg-blue-100 text-blue-700 px-2 py-0.5 text-[10px] font-bold">
                  {totalNaoLidas} nova{totalNaoLidas > 1 ? 's' : ''}
                </span>
              )}
            </div>
            {notificacoes.length > 0 && (
              <button
                type="button"
                onClick={handleMarcarTodasLidas}
                className="flex items-center gap-1 text-[11px] font-medium text-[#3558C8] hover:text-[#1F3C88] transition cursor-pointer"
                title="Marcar todas como lidas e apagar"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Limpar todas</span>
              </button>
            )}
          </div>

          {/* Lista de Notificações */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#F0F2F7]">
            {carregando && notificacoes.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-400">
                Carregando avisos...
              </div>
            ) : notificacoes.length === 0 ? (
              <div className="p-8 text-center">
                <Bell className="w-8 h-8 text-gray-300 mx-auto mb-2 opacity-50" />
                <p className="text-xs font-medium text-gray-500">Nenhuma notificação no momento.</p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Novos avisos da sua rotina operacional aparecerão aqui.
                </p>
              </div>
            ) : (
              notificacoes.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className={`group relative flex items-start gap-3 p-3.5 hover:bg-[#F8FAFF] transition cursor-pointer ${!item.lida ? 'bg-blue-50/30' : ''
                    }`}
                >
                  {/* Ícone Contextual */}
                  <div
                    className={`shrink-0 w-8 h-8 rounded-xl flex items-center justify-center border ${!item.lida
                        ? 'bg-white border-blue-200 shadow-xs'
                        : 'bg-gray-50 border-gray-200'
                      }`}
                  >
                    {getIconeEvento(item.tipo_evento)}
                  </div>

                  {/* Conteúdo */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <p
                        className={`text-xs leading-snug line-clamp-1 ${!item.lida ? 'font-semibold text-gray-900' : 'font-medium text-gray-700'
                          }`}
                      >
                        {item.titulo}
                      </p>
                      {!item.lida && (
                        <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-[11px] text-gray-600 line-clamp-2 mt-0.5 leading-relaxed">
                      {item.mensagem}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 text-[10px] text-gray-400">
                      <span>{formatarTempoRelativo(item.created_at)}</span>
                      {item.url_destino && (
                        <button
                          type="button"
                          onClick={(e) => handleAbrirDestino(e, item)}
                          className="flex items-center gap-0.5 text-blue-600 font-medium hover:underline cursor-pointer"
                        >
                          Abrir <ExternalLink className="w-2.5 h-2.5" />
                        </button>
                      )}
                      <span className="ml-auto text-[10px] text-gray-400 opacity-0 group-hover:opacity-100 transition">
                        Clique para ler e apagar
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Rodapé com Botão de Teste Imediato */}
          <div className="p-3 bg-gray-50/80 border-t border-[#F0F2F7]">
            {permissaoPush === 'denied' ? (
              <p className="text-[11px] text-red-600 font-medium text-center">
                ⚠️ Notificações bloqueadas neste navegador. Toque no cadeado da barra de endereço para permitir.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={handleEnviarTeste}
                  disabled={enviandoTeste}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-white border border-[#DCE5FF] text-[#1F3C88] hover:bg-blue-50 text-xs font-semibold shadow-2xs transition cursor-pointer disabled:opacity-50"
                  title="Dispara uma notificação para você testar como chega na tela de bloqueio"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>{enviandoTeste ? 'Enviando teste...' : 'Testar Notificação neste Celular'}</span>
                </button>
                {feedbackTeste && (
                  <p className="text-[11px] text-emerald-700 text-center font-medium animate-in fade-in">
                    {feedbackTeste}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
