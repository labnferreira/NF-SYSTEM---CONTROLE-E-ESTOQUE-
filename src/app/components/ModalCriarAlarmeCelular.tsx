import React, { useEffect, useMemo, useState } from 'react';
import { AlarmClock, Calendar, Clock, Download, Info, MapPin, X } from 'lucide-react';
import {
  baixarArquivoIcsAlarme,
  calcularHorarioAlarme,
  construirIntentAlarmeAndroid,
  construirUrlAtalhoRelogioIos,
  construirUrlGoogleAgenda,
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
  const [mostrarAjudaIos, setMostrarAjudaIos] = useState<boolean>(false);

  useEffect(() => {
    if (dados) {
      setAntecedencia(dados.antecedenciaMinutos ?? 0);
      setMostrarAjudaIos(false);
    }
  }, [dados]);

  const plataforma = useMemo(() => {
    if (typeof navigator === 'undefined') return 'desktop' as const;
    const ua = navigator.userAgent || '';
    if (/android/i.test(ua)) return 'android' as const;
    if (/iphone|ipad|ipod/i.test(ua)) return 'ios' as const;
    return 'desktop' as const;
  }, []);

  if (!dados) return null;

  const dadosComAntecedencia: DadosAlarmeCelular = {
    ...dados,
    antecedenciaMinutos: antecedencia,
  };

  const { horarioFormatado } = calcularHorarioAlarme(dados.horario, antecedencia);
  const intentAndroidUrl = construirIntentAlarmeAndroid(dadosComAntecedencia);
  const iosShortcutUrl = construirUrlAtalhoRelogioIos(dadosComAntecedencia);
  const googleAgendaUrl = construirUrlGoogleAgenda(dadosComAntecedencia);

  const dataFormatada = dados.data
    ? dados.data.split('-').reverse().join('/')
    : 'Hoje';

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
                Relógio do Celular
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

          {/* Seletor de horário do despertador */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-700">Horário do alarme:</span>
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2952F3] border border-blue-200 text-xs font-black">
                Despertador às {horarioFormatado}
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

          {/* Ações nativas para abrir o Relógio do celular */}
          <div className="flex flex-col gap-2.5 pt-1">
            {plataforma === 'ios' ? (
              <>
                <a
                  href={iosShortcutUrl}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#2952F3] hover:bg-blue-700 text-white font-black text-sm shadow-md transition cursor-pointer"
                >
                  <AlarmClock className="w-5 h-5" />
                  <span>Abrir Relógio do iPhone ({horarioFormatado})</span>
                </a>
                <button
                  type="button"
                  onClick={() => setMostrarAjudaIos((v) => !v)}
                  className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-[#2952F3] hover:underline cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Primeira vez no iPhone? Veja como ativar em 10s</span>
                </button>
                {mostrarAjudaIos && (
                  <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-[11px] text-slate-700 leading-relaxed">
                    A Apple exige um Atalho de 1 passo para sites criarem alarme direto no app <strong>Relógio</strong>:
                    <ol className="list-decimal pl-4 mt-1 space-y-0.5">
                      <li>Abra o app <strong>Atalhos</strong> no iPhone e toque em <strong>+</strong>.</li>
                      <li>Adicione a ação <strong>Criar Alarme</strong> e defina o horário como <strong>Entrada do Atalho</strong>.</li>
                      <li>Renomeie o atalho para <strong>Alarme Coleta</strong>.</li>
                    </ol>
                  </div>
                )}
              </>
            ) : (
              <a
                href={intentAndroidUrl}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#2952F3] hover:bg-blue-700 text-white font-black text-sm shadow-md transition cursor-pointer"
              >
                <AlarmClock className="w-5 h-5" />
                <span>Abrir Relógio do Celular ({horarioFormatado})</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => baixarArquivoIcsAlarme(dadosComAntecedencia)}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Salvar Alarme no Calendário (.ics • iPhone / Android)</span>
            </button>

            <a
              href={googleAgendaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-[#2952F3]" />
              <span>Adicionar no Google Agenda</span>
            </a>

            {plataforma === 'desktop' && (
              <p className="text-[11px] text-slate-500 text-center leading-relaxed px-1">
                No <strong>Android</strong>, o botão azul abre direto o app <strong>Relógio</strong> com o horário <strong>{horarioFormatado}</strong>. No <strong>iPhone</strong>, usa o Atalho do Relógio ou o botão verde (<strong>.ics</strong>).
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
