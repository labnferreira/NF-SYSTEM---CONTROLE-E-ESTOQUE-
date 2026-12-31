import { useState } from 'react';
import { X, CheckCircle2, Clock, Printer, Trash2, Loader2 } from 'lucide-react';
import { ColetaAtendimento } from '../types/coleta';
import { obterInfoEtiquetaAmostra } from '../services/coletaService';

type Props = {
  aberto: boolean;
  coleta: ColetaAtendimento | null;
  aoFechar: () => void;
  aoAbrirConferencia: (coleta: ColetaAtendimento) => void;
  aoExcluir?: (coleta: ColetaAtendimento) => Promise<void> | void;
};

export default function ModalDetalheColeta({
  aberto,
  coleta,
  aoFechar,
  aoAbrirConferencia,
  aoExcluir,
}: Props) {
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  if (!aberto || !coleta) return null;

  const handleImprimir = () => {
    window.print();
  };

  const handleConfirmarExclusao = async () => {
    if (!aoExcluir || excluindo) return;
    setExcluindo(true);
    try {
      await aoExcluir(coleta);
      setConfirmandoExclusao(false);
    } finally {
      setExcluindo(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <span className="text-[10px] text-blue-400 font-bold uppercase tracking-wider">
              Rastreabilidade de Comanda
            </span>
            <h2 className="text-base font-bold font-mono">Comanda #{coleta.codigo}</h2>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs text-slate-700">
          {/* Card Resumo */}
          <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Comanda</span>
              <span className="font-mono font-bold text-slate-900 text-sm">{coleta.codigo}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Data Coleta</span>
              <span className="font-semibold text-slate-800">{coleta.data}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Status Geral</span>
              <span
                className={`inline-block px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                  coleta.status === 'confirmado'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {coleta.status === 'confirmado' ? 'confirmado' : 'pendente'}
              </span>
            </div>
          </div>

          {/* Responsáveis */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 bg-white border border-slate-200 rounded-lg">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">1ª Bipagem (Coleta)</span>
              <span className="font-semibold text-slate-800 block text-xs">{coleta.coletadora}</span>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 mt-1">
                <Clock className="w-3 h-3 text-slate-400" />
                {new Date(coleta.criadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <div className="p-3 bg-white border border-slate-200 rounded-lg">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">2ª Bipagem (Recebimento)</span>
              <span className="font-semibold text-slate-800 block text-xs">
                {coleta.conferente || 'Pendente'}
              </span>
              <span className="text-[10px] text-slate-500 flex items-center gap-1 mt-1">
                <Clock className="w-3 h-3 text-slate-400" />
                {coleta.conferente
                  ? new Date(coleta.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                  : '-'}
              </span>
            </div>
          </div>

          {/* Etiquetas */}
          <div>
            <h3 className="font-bold text-slate-800 uppercase text-[11px] tracking-wide mb-2">
              Etiquetas Vinculadas ({coleta.amostrasConfirmadas}/{coleta.totalAmostras} recebidas)
            </h3>
            <div className="space-y-1.5">
              {coleta.amostras.map((am, idx) => {
                const info = obterInfoEtiquetaAmostra(am);
                const naoColetadoOrigem =
                  am.situacaoColeta === 'nao_coletado' || am.statusItem === 'nao_coletado';
                const isAlicotar = am.decisaoNaoColetado === 'alicotar';
                const isDescarte = am.decisaoNaoColetado === 'descarte';
                return (
                <div
                  key={am.id}
                  className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                    isAlicotar || am.bipadoConfirmacao
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : naoColetadoOrigem || isDescarte
                      ? 'bg-red-50/70 border-red-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-400 text-[10px]">#{idx + 1}</span>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        !isAlicotar && (naoColetadoOrigem || isDescarte)
                          ? 'text-red-700 font-bold'
                          : 'text-slate-800'
                      }`}
                    >
                      {am.codigoBarrasEtiqueta}
                    </span>
                    {info.tipoOrigem === 'local' && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                        Local • Exame {info.codigoTipoExame}
                      </span>
                    )}
                    {info.tipoOrigem === 'terceirizado' && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
                        Terceirizado
                      </span>
                    )}
                    {isAlicotar ? (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                        Alicotar
                      </span>
                    ) : isDescarte ? (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-700 text-white">
                        Descarte
                      </span>
                    ) : naoColetadoOrigem ? (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white">
                        Não coletado
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        Coletado
                      </span>
                    )}
                  </div>

                  <div>
                    {isAlicotar ? (
                      <span className="text-emerald-800 bg-emerald-100 font-bold px-2 py-0.5 rounded text-[10px] flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        Alicotar
                      </span>
                    ) : isDescarte ? (
                      <span className="text-red-800 bg-red-100 font-bold px-2 py-0.5 rounded text-[10px]">
                        Descarte
                      </span>
                    ) : am.bipadoConfirmacao ? (
                      <span className="text-emerald-700 bg-emerald-100 font-bold px-2 py-0.5 rounded text-[10px] flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        Confirmada
                      </span>
                    ) : naoColetadoOrigem ? (
                      <span className="text-red-700 bg-red-100 font-bold px-2 py-0.5 rounded text-[10px]">
                        Não coletado
                      </span>
                    ) : (
                      <span className="text-amber-800 bg-amber-100 font-bold px-2 py-0.5 rounded text-[10px]">
                        Pendente
                      </span>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleImprimir}
              className="px-3 py-1.5 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded text-xs font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir
            </button>

            {aoExcluir && !confirmandoExclusao && (
              <button
                type="button"
                onClick={() => setConfirmandoExclusao(true)}
                className="px-3 py-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 rounded text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                title="Excluir esta comanda e suas etiquetas da Triagem"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir Comanda
              </button>
            )}

            {aoExcluir && confirmandoExclusao && (
              <div className="flex items-center gap-1.5 bg-red-50 border border-red-300 rounded-lg px-2.5 py-1">
                <span className="text-[11px] font-bold text-red-800">Excluir comanda?</span>
                <button
                  type="button"
                  disabled={excluindo}
                  onClick={() => void handleConfirmarExclusao()}
                  className="px-2 py-0.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  {excluindo && <Loader2 className="w-3 h-3 animate-spin" />}
                  Confirmar
                </button>
                <button
                  type="button"
                  disabled={excluindo}
                  onClick={() => setConfirmandoExclusao(false)}
                  className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded text-[11px] font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmandoExclusao(false);
                aoFechar();
              }}
              className="px-4 py-1.5 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg text-xs font-medium transition cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmandoExclusao(false);
                aoFechar();
                aoAbrirConferencia(coleta);
              }}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
            >
              Conferir Bipagem
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
