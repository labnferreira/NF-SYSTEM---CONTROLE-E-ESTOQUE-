import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, CheckCircle2, FlaskConical, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  confirmarCienciaAlertaEtiquetas,
  type AlertaEtiquetasPendentesUnidade,
} from '../services/conferenciaPdfTriagemService';

interface ModalAlertaEtiquetasPendentesUnidadeProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  alertas: AlertaEtiquetasPendentesUnidade[];
  onAlertasAtualizados: (restantes: AlertaEtiquetasPendentesUnidade[]) => void;
}

const formatarDataBr = (iso: string): string => {
  const s = String(iso || '').trim();
  const intervalo = s.match(/^(\d{4}-\d{2}-\d{2})\s+a\s+(\d{4}-\d{2}-\d{2})$/);
  if (intervalo) {
    return `${formatarDataBr(intervalo[1])} a ${formatarDataBr(intervalo[2])}`;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
};

export default function ModalAlertaEtiquetasPendentesUnidade({
  open,
  onOpenChange,
  alertas,
  onAlertasAtualizados,
}: ModalAlertaEtiquetasPendentesUnidadeProps) {
  const navigate = useNavigate();
  const [confirmando, setConfirmando] = useState(false);

  if (alertas.length === 0) return null;

  const totalEtiquetas = alertas.reduce((acc, a) => acc + (a.total_pendentes || 0), 0);
  const totalTubos = alertas.reduce((acc, a) => acc + (a.total_tubos_pendentes || 0), 0);
  const unidadeNome = alertas[0]?.unidade_nome || alertas[0]?.unidade_sigla || 'Unidade';

  const handleConfirmarCienciaTodos = async () => {
    setConfirmando(true);
    try {
      await Promise.all(alertas.map((a) => confirmarCienciaAlertaEtiquetas(a.id)));
      onAlertasAtualizados([]);
      onOpenChange(false);
    } finally {
      setConfirmando(false);
    }
  };

  const handleIrParaAmostras = () => {
    onOpenChange(false);
    navigate('/app/amostras');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-0 shadow-2xl rounded-2xl bg-white">
        {/* Topo de alerta em destaque */}
        <div className="relative bg-gradient-to-r from-rose-600 via-red-600 to-amber-600 px-6 py-5 text-white shrink-0">
          <div className="flex items-start gap-4 pr-6">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md border border-white/30">
              <AlertTriangle className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider border border-white/20 mb-1.5">
                <span>Alerta da Triagem</span>
                <span className="opacity-60">•</span>
                <span>{unidadeNome}</span>
              </div>
              <DialogHeader className="text-left space-y-1">
                <DialogTitle className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  Etiquetas Impressas no WorkLab Sem Cadastro em Amostras
                </DialogTitle>
                <DialogDescription className="text-rose-50 text-xs sm:text-sm leading-relaxed">
                  A conferência diária da Triagem identificou etiquetas impressas pela sua unidade que ainda não foram cadastradas no módulo de Amostras. Verifique os pacientes abaixo imediatamente.
                </DialogDescription>
              </DialogHeader>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-white/20">
            <div className="bg-white/10 rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-100">
                Etiquetas Pendentes
              </div>
              <div className="text-xl font-black text-white">{totalEtiquetas}</div>
            </div>
            <div className="bg-white/10 rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-100">
                Tubos Faltantes
              </div>
              <div className="text-xl font-black text-white">{totalTubos}</div>
            </div>
            <div className="bg-white/10 rounded-xl px-3 py-2 border border-white/15">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-100">
                Conferências Pendentes
              </div>
              <div className="text-xl font-black text-white">{alertas.length}</div>
            </div>
          </div>
        </div>

        {/* Lista detalhada dos alertas e pacientes */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-slate-50">
          {alertas.map((alerta) => (
            <div
              key={alerta.id}
              className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden"
            >
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-mono text-xs font-bold border border-rose-200">
                    {alerta.unidade_sigla}
                  </span>
                  <span className="text-xs font-bold text-slate-800">
                    Conferência de {formatarDataBr(alerta.data_referencia)}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  Enviado por <strong>{alerta.criado_por_nome}</strong>
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50/70 border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2 px-4">Etiqueta / Atend.</th>
                      <th className="py-2 px-4">Paciente</th>
                      <th className="py-2 px-4">Material</th>
                      <th className="py-2 px-4">Exames</th>
                      <th className="py-2 px-4 text-center">Tubos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {alerta.etiquetas_pendentes.map((et) => (
                      <tr key={et.codigo_etiqueta} className="hover:bg-rose-50/40">
                        <td className="py-2.5 px-4 align-top">
                          <div className="font-mono font-bold text-slate-900">
                            {et.codigo_etiqueta}
                          </div>
                          {et.atendimento_id && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              Atend: {et.atendimento_id}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 align-top">
                          <div className="font-semibold text-slate-900">
                            {et.paciente || '—'}
                          </div>
                          {et.data_nascimento && (
                            <div className="text-[10px] text-slate-500">
                              Nasc: {et.data_nascimento}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 align-top text-slate-700">
                          {et.material || '—'}
                        </td>
                        <td className="py-2.5 px-4 align-top">
                          <div className="flex flex-wrap gap-1">
                            {et.exames && et.exames.length > 0 ? (
                              et.exames.map((ex) => (
                                <span
                                  key={ex}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-semibold"
                                >
                                  {ex}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 align-top text-center">
                          <span className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[11px]">
                            {et.quantidade_tubos || 1}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>

        {/* Rodapé com ações únicas (sem duplicidade) */}
        <DialogFooter className="px-6 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 sm:justify-between">
          <button
            type="button"
            disabled={confirmando}
            onClick={() => void handleConfirmarCienciaTodos()}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {confirmando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            )}
            Confirmar Ciência
          </button>

          <button
            type="button"
            onClick={handleIrParaAmostras}
            className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <FlaskConical className="w-4 h-4" />
            Ir para Amostras
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
