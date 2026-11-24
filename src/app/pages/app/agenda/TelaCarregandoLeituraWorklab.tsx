import React, { useState, useEffect } from 'react';
import { Sparkles, Camera, CheckCircle2, Loader2, MapPin, FileText, User } from 'lucide-react';

interface TelaCarregandoLeituraWorklabProps {
  visivel: boolean;
  imagemPreviewUrl?: string | null;
  nomeArquivo?: string;
  etapaTexto?: string;
  onConcluir?: () => void;
}

/**
 * Overlay de Tela de Carregamento com Scanner IA
 * Disparado imediatamente quando o usuário aperta Ctrl+V ou cola um print do Worklab
 */
export const TelaCarregandoLeituraWorklab: React.FC<TelaCarregandoLeituraWorklabProps> = ({
  visivel,
  imagemPreviewUrl,
  nomeArquivo = 'print_worklab.png',
  etapaTexto,
}) => {
  const [etapaAtual, setEtapaAtual] = useState(1);
  const [progresso, setProgresso] = useState(25);

  useEffect(() => {
    if (!visivel) {
      setEtapaAtual(1);
      setProgresso(25);
      return;
    }

    let montado = true;
    // Simula etapas dinâmicas de feedback visual em tempo real para o operador
    const timer1 = setTimeout(() => {
      if (montado && typeof window !== 'undefined') {
        setEtapaAtual(2);
        setProgresso(60);
      }
    }, 600);

    const timer2 = setTimeout(() => {
      if (montado && typeof window !== 'undefined') {
        setEtapaAtual(3);
        setProgresso(90);
      }
    }, 1400);

    return () => {
      montado = false;
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [visivel]);

  if (!visivel) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md transition-all animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-blue-200/60 overflow-hidden text-center flex flex-col p-6 sm:p-8">
        {/* Barra superior de progresso animada */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 transition-all duration-500 ease-out"
            style={{ width: `${progresso}%` }}
          />
        </div>

        {/* Ícone e Header com Efeito Glow */}
        <div className="flex flex-col items-center">
          <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#2952F3] to-purple-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/30 mb-4 animate-bounce">
            <Sparkles className="w-8 h-8 text-white animate-pulse" />
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-400 border-2 border-white animate-ping" />
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-blue-50 text-[#2952F3] border border-blue-200 mb-2">
            <Camera className="w-3.5 h-3.5 text-[#2952F3]" />
            Ctrl + V Detectado com Sucesso
          </span>

          <h3 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight">
            Lendo Dados do Worklab via IA
          </h3>
          <p className="text-xs text-gray-500 mt-1 max-w-sm font-medium">
            {etapaTexto || 'Nossa Inteligência Artificial está analisando o print do atendimento para preencher tudo automaticamente.'}
          </p>
        </div>

        {/* Área Visual com Miniatura do Print e Linha de Scanner Laser */}
        {imagemPreviewUrl && (
          <div className="mt-5 relative w-full h-36 bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-inner flex items-center justify-center group">
            <img
              src={imagemPreviewUrl}
              alt="Print Worklab em Análise"
              className="w-full h-full object-cover opacity-70 filter brightness-95"
            />

            {/* Feixe do Laser de Scanner */}
            <div className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_15px_#22d3ee] animate-pulse top-1/2 -translate-y-1/2" />

            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between px-2.5 py-1 bg-black/60 backdrop-blur-xs rounded-lg text-[10px] text-white font-mono">
              <span className="truncate max-w-[200px]">{nomeArquivo}</span>
              <span className="text-cyan-300 font-bold flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Escaneando...
              </span>
            </div>
          </div>
        )}

        {/* Checklist Visual de Etapas */}
        <div className="mt-6 space-y-2.5 text-left bg-slate-50 p-4 rounded-2xl border border-slate-200/80 text-xs">
          {/* Etapa 1 */}
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold text-gray-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              1. Captura do print do computador
            </span>
            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              Concluído
            </span>
          </div>

          {/* Etapa 2 */}
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold text-gray-800">
              {etapaAtual >= 2 ? (
                <Loader2 className="w-4 h-4 text-[#2952F3] animate-spin shrink-0" />
              ) : (
                <div className="w-4 h-4 rounded-full border border-gray-300 shrink-0" />
              )}
              2. Extração de Paciente, Fichário, CPF e Exames
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                etapaAtual >= 2
                  ? 'text-blue-700 bg-blue-50 border-blue-200'
                  : 'text-gray-400 bg-gray-100 border-gray-200'
              }`}
            >
              {etapaAtual >= 2 ? 'Lendo...' : 'Aguardando'}
            </span>
          </div>

          {/* Etapa 3 */}
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold text-gray-800">
              {etapaAtual >= 3 ? (
                <Loader2 className="w-4 h-4 text-purple-600 animate-spin shrink-0" />
              ) : (
                <div className="w-4 h-4 rounded-full border border-gray-300 shrink-0" />
              )}
              3. Mapeamento de Endereço e Rotas GPS (Waze/Maps)
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                etapaAtual >= 3
                  ? 'text-purple-700 bg-purple-50 border-purple-200'
                  : 'text-gray-400 bg-gray-100 border-gray-200'
              }`}
            >
              {etapaAtual >= 3 ? 'Calculando...' : 'Aguardando'}
            </span>
          </div>
        </div>

        {/* Rodapé informativo */}
        <div className="mt-5 text-[11px] text-gray-400 font-medium">
          Aguarde alguns instantes, você não precisará digitar nada.
        </div>
      </div>
    </div>
  );
};
