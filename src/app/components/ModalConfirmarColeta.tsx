import { useState, useRef, useEffect, useId } from 'react';
import { X, CheckCircle2, Scan, AlertCircle, ArrowRight, UserCheck, FlaskConical, Trash2, Lock, Loader2 } from 'lucide-react';
import { ColetaAtendimento, ColetaAmostraItem, DecisaoNaoColetadoRecebimento } from '../types/coleta';
import {
  confirmarBipagemAmostra,
  confirmarBipagemLote,
  aplicarDecisaoAmostrasNaoColetadas,
  obterColetaPorId,
  obterInfoEtiquetaAmostra,
} from '../services/coletaService';
import { getSession } from '../utils/session';

type Props = {
  aberto: boolean;
  coletaInicial?: ColetaAtendimento | null;
  aoFechar: () => void;
  aoAtualizar: () => void;
  aoExcluir?: (coleta: ColetaAtendimento) => Promise<void> | void;
  usuarioLogadoNome?: string;
};

export default function ModalConfirmarColeta({
  aberto,
  coletaInicial,
  aoFechar,
  aoAtualizar,
  aoExcluir,
  usuarioLogadoNome = 'Conferente',
}: Props) {
  const session = getSession();
  const conferenteNome = String(session?.nome || usuarioLogadoNome || 'Conferente').trim();
  const [coletaAtiva, setColetaAtiva] = useState<ColetaAtendimento | null>(coletaInicial || null);
  const [inputCodigoBarras, setInputCodigoBarras] = useState('');
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const baseId = useId();

  useEffect(() => {
    if (aberto && coletaInicial) {
      const recarregada = obterColetaPorId(coletaInicial.id);
      setColetaAtiva(recarregada || coletaInicial);
      setMensagemSucesso(null);
      setMensagemErro(null);
      setConfirmandoExclusao(false);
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

    const texto = inputCodigoBarras.trim();
    if (!texto) return;

    if (!conferenteNome.trim()) {
      setMensagemErro('Especifique o nome de quem está confirmando a coleta.');
      return;
    }

    const lote = confirmarBipagemLote(texto, conferenteNome.trim());
    const recarregada = obterColetaPorId(coletaAtiva.id);
    if (recarregada) {
      setColetaAtiva(recarregada);
    }
    aoAtualizar();

    if (!lote.sucesso) {
      setMensagemErro(lote.mensagem);
    } else if (lote.naoColetadosBipados.length > 0) {
      setMensagemErro(
        `${lote.mensagem}. Utilize os botões Alicotar (verde) ou Descarte (vermelho) na etiqueta correspondente abaixo.`
      );
    } else {
      setMensagemSucesso(lote.mensagem);
    }

    setInputCodigoBarras('');
    barcodeInputRef.current?.focus();
  };

  const handleDecisaoNaoColetadoModal = (
    amostra: ColetaAmostraItem,
    decisao: DecisaoNaoColetadoRecebimento
  ) => {
    setMensagemSucesso(null);
    setMensagemErro(null);
    if (!conferenteNome.trim()) {
      setMensagemErro('Especifique o nome de quem está confirmando a coleta.');
      return;
    }
    const res = aplicarDecisaoAmostrasNaoColetadas(
      [{ coletaId: coletaAtiva.id, amostraId: amostra.id, decisao }],
      conferenteNome.trim()
    );
    const recarregada = obterColetaPorId(coletaAtiva.id);
    if (recarregada) {
      setColetaAtiva(recarregada);
    }
    if (res.sucesso) {
      setMensagemSucesso(res.mensagem);
      aoAtualizar();
    }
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

  const handleConfirmarLoteCompleto = () => {
    setMensagemSucesso(null);
    setMensagemErro(null);

    if (!conferenteNome.trim()) {
      setMensagemErro('Especifique o nome de quem está confirmando o lote.');
      return;
    }

    const codigosPendentes = coletaAtiva.amostras
      .filter((a) => !a.bipadoConfirmacao && a.situacaoColeta !== 'nao_coletado')
      .flatMap((a) => {
        const totalTubos = Math.max(1, Number(a.quantidadeTubos || 1));
        const bipsJaDados = Math.max(0, Number(a.bipsConfirmados || 0));
        const restantes = Math.max(1, totalTubos - bipsJaDados);
        return Array.from({ length: restantes }, () => a.codigoBarrasEtiqueta);
      });

    if (codigosPendentes.length === 0) {
      setMensagemErro('Todas as amostras deste lote já foram confirmadas.');
      return;
    }

    const lote = confirmarBipagemLote(codigosPendentes, conferenteNome.trim());
    const recarregada = obterColetaPorId(coletaAtiva.id);
    if (recarregada) {
      setColetaAtiva(recarregada);
    }
    aoAtualizar();

    if (lote.sucesso) {
      setMensagemSucesso(`Lote confirmado com sucesso! ${codigosPendentes.length} amostra(s) recebida(s).`);
    } else {
      setMensagemErro(lote.mensagem);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="2ª Bipagem - Conferência e Recebimento"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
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
            aria-label="Fechar"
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
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] uppercase ${
                  coletaAtiva.status === 'confirmado'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {coletaAtiva.status === 'confirmado' ? 'Confirmado' : 'Pendente de confirmação'}
              </span>
              {coletaAtiva.status === 'pendente' && (
                <button
                  type="button"
                  onClick={handleConfirmarLoteCompleto}
                  className="px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-[11px] transition shadow-2xs flex items-center gap-1 cursor-pointer"
                  title="Confirmar todas as amostras pendentes do lote"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Confirmar Lote Completo
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Identificação fixa e bloqueada ao usuário logado */}
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-xs font-bold text-blue-900">
                Responsável pela Confirmação:
              </span>
            </div>
            <div
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-100/80 text-blue-950 border border-blue-300 rounded-md select-none"
              title="Vinculado ao usuário logado (não editável)"
            >
              <Lock className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span data-testid="conferente-logado-nome">{conferenteNome}</span>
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
                const naoColetadoOrigem =
                  am.situacaoColeta === 'nao_coletado' || am.statusItem === 'nao_coletado';
                const isAlicotar = am.decisaoNaoColetado === 'alicotar';
                const isDescarte = am.decisaoNaoColetado === 'descarte';
                const info = obterInfoEtiquetaAmostra(am);

                return (
                  <div
                    key={am.id}
                    className={`p-3 rounded-lg border flex items-center justify-between gap-3 transition ${
                      isAlicotar || isConfirmada
                        ? 'bg-emerald-50/60 border-emerald-300'
                        : naoColetadoOrigem || isDescarte
                        ? 'bg-red-50/70 border-red-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono text-xs font-bold ${
                              !isAlicotar && (naoColetadoOrigem || isDescarte)
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            Etiqueta: {am.codigoBarrasEtiqueta}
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
                          {(am.quantidadeTubos ?? 1) > 1 && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                isConfirmada
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-indigo-100 text-indigo-700 border-indigo-200'
                              }`}
                            >
                              {am.bipsConfirmados ?? 0}/{am.quantidadeTubos} tubos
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
                              Não coletado na coleta
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                              Coletado na coleta
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          {am.conferenteNome && (
                            <span>
                              Confirmado por: <strong className="text-slate-700">{am.conferenteNome}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {naoColetadoOrigem ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDecisaoNaoColetadoModal(am, 'alicotar')}
                            className={`px-2.5 py-1 rounded text-xs border transition flex items-center gap-1 ${
                              isAlicotar
                                ? 'bg-emerald-600 text-white border-emerald-700 font-bold ring-2 ring-emerald-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300 font-semibold'
                            }`}
                          >
                            <FlaskConical className="w-3 h-3" />
                            Alicotar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecisaoNaoColetadoModal(am, 'descarte')}
                            className={`px-2.5 py-1 rounded text-xs border transition flex items-center gap-1 ${
                              isDescarte
                                ? 'bg-red-600 text-white border-red-700 font-bold ring-2 ring-red-200'
                                : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-300 font-semibold'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            Descarte
                          </button>
                        </div>
                      ) : isConfirmada ? (
                        <span className="flex items-center gap-1 bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Confirmado
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                            Pendente de confirmação
                          </span>
                          <button
                            type="button"
                            onClick={() => handleConfirmarManual(am)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold transition cursor-pointer"
                          >
                            Confirmar Bip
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

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            {aoExcluir && !confirmandoExclusao && (
              <button
                type="button"
                onClick={() => setConfirmandoExclusao(true)}
                className="px-3 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold rounded-lg transition flex items-center gap-1.5 cursor-pointer"
                title="Excluir esta comanda de etiquetas da Triagem"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir Comanda
              </button>
            )}

            {aoExcluir && confirmandoExclusao && (
              <div className="flex items-center gap-1.5 bg-red-50 border border-red-300 rounded-lg px-2.5 py-1.5">
                <span className="text-[11px] font-bold text-red-800">Excluir esta comanda?</span>
                <button
                  type="button"
                  disabled={excluindo}
                  onClick={async () => {
                    if (!coletaAtiva || excluindo) return;
                    setExcluindo(true);
                    try {
                      await aoExcluir(coletaAtiva);
                      setConfirmandoExclusao(false);
                    } finally {
                      setExcluindo(false);
                    }
                  }}
                  className="px-2.5 py-0.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer"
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

          <button
            type="button"
            onClick={() => {
              setConfirmandoExclusao(false);
              aoFechar();
            }}
            className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-lg transition cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
