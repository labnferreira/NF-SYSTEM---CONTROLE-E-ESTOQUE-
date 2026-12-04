import React, { useEffect, useMemo, useState } from 'react';
import { AlarmClock, Calendar, Check, Clock, Copy, Download, Info, MapPin, X } from 'lucide-react';
import {
  baixarArquivoIcsAlarme,
  calcularHorarioAlarme,
  construirUrlAtalhoRelogioIos,
  construirUrlGoogleAgenda,
  criarAlarmeNativoAndroid,
  isAndroidNativoCapacitor,
  isDispositivoIos,
  type DadosAlarmeCelular,
} from '../utils/alarmeCelular';

interface ModalCriarAlarmeCelularProps {
  dados: DadosAlarmeCelular | null;
  onFechar: () => void;
}

const OPCOES_ANTECEDENCIA = [
  { minutos: 0, label: 'Na hora' },
  { minutos: 15, label: '15 min antes' },
  { minutos: 30, label: '30 min antes' },
  { minutos: 60, label: '1h antes' },
];

export const ModalCriarAlarmeCelular: React.FC<ModalCriarAlarmeCelularProps> = ({
  dados,
  onFechar,
}) => {
  const [antecedencia, setAntecedencia] = useState<number>(dados?.antecedenciaMinutos ?? 0);
  const [copiado, setCopiado] = useState<boolean>(false);
  const [abrindoRelogio, setAbrindoRelogio] = useState<boolean>(false);
  const [feedbackRelogio, setFeedbackRelogio] = useState<string | null>(null);
  const [mostrarAjudaIos, setMostrarAjudaIos] = useState<boolean>(false);

  useEffect(() => {
    if (dados) {
      setAntecedencia(dados.antecedenciaMinutos ?? 0);
      setCopiado(false);
      setFeedbackRelogio(null);
      setMostrarAjudaIos(false);
    }
  }, [dados]);

  const isAndroidApk = useMemo(() => isAndroidNativoCapacitor(), []);
  const isIos = useMemo(() => isDispositivoIos(), []);

  if (!dados) return null;

  const dadosComAntecedencia: DadosAlarmeCelular = {
    ...dados,
    antecedenciaMinutos: antecedencia,
  };

  const { horarioFormatado } = calcularHorarioAlarme(dados.horario, antecedencia);
  const googleAgendaUrl = construirUrlGoogleAgenda(dadosComAntecedencia);
  const iosShortcutUrl = construirUrlAtalhoRelogioIos(dadosComAntecedencia);

  const dataFormatada = dados.data
    ? dados.data.split('-').reverse().join('/')
    : 'Hoje';

  const handleAbrirRelogioAndroidNativo = async () => {
    setAbrindoRelogio(true);
    setFeedbackRelogio(null);
    try {
      const res = await criarAlarmeNativoAndroid(dadosComAntecedencia);
      if (res.ok) {
        setFeedbackRelogio(`✅ Relógio aberto para ${horarioFormatado}!`);
      } else {
        setFeedbackRelogio(`⚠️ ${res.mensagemErro || 'Não foi possível abrir o Relógio.'}`);
      }
    } finally {
      setAbrindoRelogio(false);
    }
  };

  const handleCopiarResumo = async () => {
    const texto = `Alarme ${horarioFormatado} — Coleta ${dados.horario}: ${dados.paciente}${
      dados.endereco ? ` (${dados.endereco})` : ''
    }`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 3000);
    } catch {
      // fallback silencioso
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl border border-blue-200 shadow-2xl w-full max-w-md overflow-hidden">
        {/* Cabeçalho */}
        <div className="bg-gradient-to-r from-[#1F3C88] to-[#2952F3] text-white p-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <AlarmClock className="w-6 h-6 text-white" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-blue-100 block">
                {isAndroidApk
                  ? 'Relógio Nativo (Android)'
                  : isIos
                    ? 'Relógio do iPhone (iOS)'
                    : 'Lembrete / Alarme no Celular'}
              </span>
              <h3 className="text-lg font-black leading-tight mt-0.5">
                Criar Alarme ({horarioFormatado})
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar modal de alarme"
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-5 flex flex-col gap-4">
          {/* Resumo da Coleta */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col gap-1.5 text-xs">
            <div className="font-black text-sm text-slate-900">{dados.paciente}</div>
            <div className="flex items-center gap-1.5 text-slate-600 font-semibold">
              <Clock className="w-3.5 h-3.5 text-[#2952F3]" />
              <span>
                Coleta marcada: {dataFormatada} às {dados.horario}
              </span>
            </div>
            {dados.endereco && (
              <div className="flex items-start gap-1.5 text-slate-600">
                <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                <span>{dados.endereco}</span>
              </div>
            )}
          </div>

          {/* Seletor de horário do alarme */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-700">Horário do alarme:</span>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2952F3] border border-blue-200 text-xs font-black">
                Alerta às {horarioFormatado}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {OPCOES_ANTECEDENCIA.map((opc) => (
                <button
                  key={opc.minutos}
                  type="button"
                  onClick={() => setAntecedencia(opc.minutos)}
                  className={`py-2 px-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                    antecedencia === opc.minutos
                      ? 'bg-[#2952F3] text-white border-[#2952F3] shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opc.label}
                </button>
              ))}
            </div>
          </div>

          {/* Ações nativas conforme plataforma (APK Android / iOS Atalhos / Web) */}
          <div className="flex flex-col gap-2.5 pt-1">
            {isAndroidApk && (
              <>
                <button
                  type="button"
                  onClick={handleAbrirRelogioAndroidNativo}
                  disabled={abrindoRelogio}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#2952F3] hover:bg-blue-700 text-white font-black text-sm shadow-md transition cursor-pointer disabled:opacity-60"
                >
                  <AlarmClock className="w-5 h-5" />
                  <span>
                    {abrindoRelogio
                      ? 'Abrindo Relógio...'
                      : `Abrir Relógio do Celular (${horarioFormatado})`}
                  </span>
                </button>
                {feedbackRelogio && (
                  <p className="text-[11px] text-center font-semibold text-slate-700">
                    {feedbackRelogio}
                  </p>
                )}
              </>
            )}

            {isIos && (
              <>
                <a
                  href={iosShortcutUrl}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#2952F3] hover:bg-blue-700 text-white font-black text-sm shadow-md transition cursor-pointer"
                >
                  <AlarmClock className="w-5 h-5" />
                  <span>Criar no Relógio do iPhone ({horarioFormatado})</span>
                </a>
                <button
                  type="button"
                  onClick={() => setMostrarAjudaIos((v) => !v)}
                  className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-[#2952F3] hover:underline cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Primeira vez no iPhone? Configure o Atalho em 10s</span>
                </button>
                {mostrarAjudaIos && (
                  <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-[11px] text-slate-700 leading-relaxed">
                    Faça 1 única vez no app <strong>Atalhos</strong> do iPhone:
                    <ol className="list-decimal pl-4 mt-1 space-y-0.5">
                      <li>Abra o app <strong>Atalhos</strong> e toque em <strong>+</strong>.</li>
                      <li>Adicione a ação <strong>Criar Alarme</strong> e toque no horário para escolher <strong>Entrada do Atalho</strong>.</li>
                      <li>Renomeie o atalho exatamente para <strong>Alarme Coleta</strong>.</li>
                    </ol>
                  </div>
                )}
              </>
            )}

            <a
              href={googleAgendaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl font-bold transition cursor-pointer ${
                isAndroidApk || isIos
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs'
                  : 'bg-[#2952F3] hover:bg-blue-700 text-white font-black text-sm shadow-md'
              }`}
            >
              <Calendar className={isAndroidApk || isIos ? 'w-4 h-4 text-[#2952F3]' : 'w-5 h-5'} />
              <span>Criar Alarme no Google Agenda ({horarioFormatado})</span>
            </a>

            <button
              type="button"
              onClick={() => baixarArquivoIcsAlarme(dadosComAntecedencia)}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Salvar Alarme no Calendário (.ics • iPhone / Android)</span>
            </button>

            <button
              type="button"
              onClick={handleCopiarResumo}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition cursor-pointer"
            >
              {copiado ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">Horário e paciente copiados!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-600" />
                  <span>Copiar horário ({horarioFormatado}) e paciente</span>
                </>
              )}
            </button>

            {!isAndroidApk && !isIos && (
              <p className="text-[11px] text-slate-500 text-center leading-relaxed px-1">
                No <strong>APK Android do NFSystem</strong> o botão abre direto o app <strong>Relógio</strong>. No navegador, use <strong>Google Agenda</strong> ou <strong>.ics</strong>.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
