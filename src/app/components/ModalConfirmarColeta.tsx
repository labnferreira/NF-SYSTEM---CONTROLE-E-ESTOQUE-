import { useState, useRef, useEffect, useId } from 'react';
import { X, CheckCircle2, Scan, AlertTriangle, AlertCircle, ArrowRight, UserCheck } from 'lucide-react';
import { ColetaAtendimento, ColetaAmostraItem } from '../types/coleta';
import {
  confirmarBipagemAmostra,
  marcarAmostraFaltante,
  reverterParaPendente,
  obterColetaPorId,
} from '../services/coletaService';

type Props = {
  aberto: boolean;
  coletaInicial?: ColetaAtendimento | null;
  aoFechar: () => void;
  aoAtualizar: () => void;
  usuarioLogadoNome?: string;
};

export default function ModalConfirmarColeta({
  aberto,
  coletaInicial,
  aoFechar,
  aoAtualizar,
  usuarioLogadoNome = 'Conferente',
}: Props) {
  const [conferenteNome, setConferenteNome] = useState(usuarioLogadoNome);
  const [coletaAtiva, setColetaAtiva] = useState<ColetaAtendimento | null>(coletaInicial || null);
  const [inputCodigoBarras, setInputCodigoBarras] = useState('');
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);
  const [modalMotivoFalta, setModalMotivoFalta] = useState<{
    amostraId: string;
    etiqueta: string;
  } | null>(null);
  const [motivoTexto, setMotivoTexto] = useState('');

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const baseId = useId();

  useEffect(() => {
    if (aberto && coletaInicial) {
      const recarregada = obterColetaPorId(coletaInicial.id);
      setColetaAtiva(recarregada || coletaInicial);
      setMensagemSucesso(null);
      setMensagemErro(null);
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 100);
    }
  }, [aberto, coletaInicial]);

  if (!aberto || !coletaAtiva) return null;

  const handleBiparCodigo = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setMensagemSucesso(null);
    setMensagemErro(null);

    const barcode = inputCodigoBarras.trim();
    if (!barcode) return;

    if (!conferenteNome.trim()) {
      setMensagemErro('Especifique o nome de quem está confirmando a coleta.');
      return;
    }

    const resultado = confirmarBipagemAmostra(barcode, conferenteNome.trim());

    if (!resultado.sucesso) {
      setMensagemErro(resultado.mensagem);
    } else {
      setMensagemSucesso(resultado.mensagem);
      if (resultado.coleta) {
        setColetaAtiva(resultado.coleta);
      }
      aoAtualizar();
    }

    setInputCodigoBarras('');
    barcodeInputRef.current?.focus();
  };

  const handleConfirmarManual = (amostra: ColetaAmostraItem) => {
    setMensagemSucesso(null);
    setMensagemErro(null);

    if (!conferenteNome.trim()) {
      setMensagemErro('Especifique o nome de quem está confirmando a coleta.');
      return;
    }

    const resultado = confirmarBipagemAmostra(amostra.codigoBarrasEtiqueta, conferenteNome.trim());
    if (resultado.sucesso && resultado.coleta) {
      setColetaAtiva(resultado.coleta);
      setMensagemSucesso(`Etiqueta "${amostra.codigoBarrasEtiqueta}" confirmada manualmente.`);
      aoAtualizar();
    } else {
      setMensagemErro(resultado.mensagem);
    }
  };

  const handleAbrirModalFalta = (amostra: ColetaAmostraItem) => {
    setModalMotivoFalta({
      amostraId: amostra.id,
      etiqueta: amostra.codigoBarrasEtiqueta,
    });
    setMotivoTexto('Amostra não recebida / tubo ou frasco não entregue');
  };

  const handleSalvarFalta = () => {
    if (!modalMotivoFalta || !coletaAtiva) return;
    const res = marcarAmostraFaltante(
      coletaAtiva.id,
      modalMotivoFalta.amostraId,
      motivoTexto.trim(),
      conferenteNome.trim() || 'Conferente'
    );
    if (res.sucesso && res.coleta) {
      setColetaAtiva(res.coleta);
      setMensagemSucesso(res.mensagem);
      aoAtualizar();
    }
    setModalMotivoFalta(null);
  };

  const handleReverterPendente = (amostraId: string) => {
    if (!coletaAtiva) return;
    const res = reverterParaPendente(coletaAtiva.id, amostraId);
    if (res.sucesso && res.coleta) {
      setColetaAtiva(res.coleta);
      setMensagemSucesso(res.mensagem);
      aoAtualizar();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-emerald-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 rounded-lg">
              <Scan className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">2ª Bipagem - Conferência e Recebimento</h2>
              <p className="text-xs text-emerald-100">
                Bipe novamente as etiquetas físicas para confirmar o recebimento
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="text-emerald-200 hover:text-white p-1 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Resumo da Comanda */}
        <div className="bg-slate-50 px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="text-slate-500 block uppercase font-bold text-[10px]">Comanda</span>
            <span className="font-mono font-bold text-slate-900 text-sm">{coletaAtiva.codigo}</span>
          </div>
          <div>
            <span className="text-slate-500 block uppercase font-bold text-[10px]">Data</span>
            <span className="font-semibold text-slate-800">{coletaAtiva.data}</span>
          </div>
          <div>
            <span className="text-slate-500 block uppercase font-bold text-[10px]">Coletadora</span>
            <span className="font-medium text-slate-700">{coletaAtiva.coletadora}</span>
          </div>
          <div>
            <span className="text-slate-500 block uppercase font-bold text-[10px]">Status Geral</span>
            <span
              className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] uppercase ${
                coletaAtiva.status === 'confirmado'
                  ? 'bg-emerald-100 text-emerald-800'
                  : coletaAtiva.status === 'faltante'
                  ? 'bg-red-100 text-red-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {coletaAtiva.status}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Identificação de quem está conferindo */}
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
              <label htmlFor={`${baseId}-conf`} className="text-xs font-bold text-blue-900">
                Responsável pela Confirmação:
              </label>
            </div>
            <div className="w-full sm:w-60">
              <input
                id={`${baseId}-conf`}
                type="text"
                value={conferenteNome}
                onChange={(e) => setConferenteNome(e.target.value)}
                placeholder="Nome do conferente"
                required
                className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-blue-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Campo de Bipagem Rápida */}
          <form onSubmit={handleBiparCodigo} className="space-y-1.5">
            <label htmlFor={`${baseId}-barcode`} className="block text-xs font-bold text-slate-800 uppercase tracking-wide">
              Bipar Etiqueta Física
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  id={`${baseId}-barcode`}
                  ref={barcodeInputRef}
                  type="text"
                  value={inputCodigoBarras}
                  onChange={(e) => setInputCodigoBarras(e.target.value)}
                  placeholder="Aponte o leitor para o tubo/frasco..."
                  className="w-full px-3.5 py-2 text-xs font-mono border-2 border-emerald-500 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:outline-none pr-9"
                />
                <Scan className="w-4 h-4 text-emerald-600 absolute right-3 top-2.5 animate-pulse" />
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition flex items-center gap-1 shrink-0"
              >
                <ArrowRight className="w-4 h-4" />
                Bipar
              </button>
            </div>
          </form>

          {/* Feedbacks */}
          {mensagemSucesso && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-lg text-xs font-medium text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{mensagemSucesso}</span>
            </div>
          )}

          {mensagemErro && (
            <div className="p-2.5 bg-red-50 border border-red-300 rounded-lg text-xs font-medium text-red-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{mensagemErro}</span>
            </div>
          )}

          {/* Lista das Etiquetas da Comanda */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold text-slate-800 uppercase">
                Etiquetas Desta Comanda ({coletaAtiva.amostrasConfirmadas} de {coletaAtiva.totalAmostras} recebidas)
              </h3>
              <span className="text-[11px] text-slate-500">
                Todas as etiquetas bipadas na coleta devem ser confirmadas
              </span>
            </div>

            <div className="space-y-2">
              {coletaAtiva.amostras.map((am, index) => {
                const isConfirmada = am.bipadoConfirmacao;
                const isFaltante = am.statusItem === 'faltante';

                return (
                  <div
                    key={am.id}
                    className={`p-3 rounded-lg border flex items-center justify-between gap-3 transition ${
                      isConfirmada
                        ? 'bg-emerald-50/60 border-emerald-300'
                        : isFaltante
                        ? 'bg-red-50/70 border-red-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-xs font-bold ${
                              isFaltante ? 'text-red-700' : 'text-slate-900'
                            }`}
                          >
                            Etiqueta: {am.codigoBarrasEtiqueta}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          {am.conferenteNome && (
                            <span>
                              Confirmado por: <strong className="text-slate-700">{am.conferenteNome}</strong>
                            </span>
                          )}
                          {isFaltante && am.motivoFalta && (
                            <span className="text-red-700 font-bold">FALTA: {am.motivoFalta}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isConfirmada ? (
                        <span className="flex items-center gap-1 bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Confirmado
                        </span>
                      ) : isFaltante ? (
                        <div className="flex items-center gap-1.5">
                          <span className="bg-red-100 text-red-800 px-2.5 py-1 rounded text-xs font-bold flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                            Faltante
                          </span>
                          <button
                            type="button"
                            onClick={() => handleReverterPendente(am.id)}
                            className="text-[11px] text-slate-500 hover:text-slate-800 underline ml-1"
                          >
                            Reverter
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleConfirmarManual(am)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold transition"
                          >
                            Confirmar Bip
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAbrirModalFalta(am)}
                            className="px-2.5 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded text-xs font-semibold transition"
                          >
                            Marcar Falta
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Modal de Justificativa de Falta */}
        {modalMotivoFalta && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-4 border border-slate-300">
              <h4 className="text-xs font-bold text-slate-900 mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                Marcar Etiqueta Faltante
              </h4>
              <p className="text-xs text-slate-600 mb-2 font-mono">
                Etiqueta: <strong>{modalMotivoFalta.etiqueta}</strong>
              </p>
              <textarea
                rows={2}
                value={motivoTexto}
                onChange={(e) => setMotivoTexto(e.target.value)}
                placeholder="Motivo da falta..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-red-500 focus:outline-none mb-3"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalMotivoFalta(null)}
                  className="px-3 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSalvarFalta}
                  className="px-3 py-1 text-xs bg-red-600 hover:bg-red-700 text-white font-bold rounded"
                >
                  Confirmar Falta
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            onClick={aoFechar}
            className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-lg transition"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
