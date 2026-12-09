import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FilePlus2,
  Landmark,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  BoletoFebrabanDecodificado,
  decodificarBoletoFebraban,
} from '../utils/boletoFebrabanParser';
import {
  baixarBoletoPdf,
  codificarBarrasItf,
  gerarArquivoPdfBoleto,
} from '../utils/boletoParaPdfGerador';

export interface DadosLancamentoBoletoGerado {
  arquivoPdf: File;
  boleto: BoletoFebrabanDecodificado;
  unidadeNome: string;
  tipoConta: string;
  dataVencimento: string;
  valor: number;
  beneficiario: string;
  observacoes: string;
}

export interface ModalBoletoParaPdfProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unidadesNomes: string[];
  tiposConta: string[];
  onLancarContaPagar?: (dados: DadosLancamentoBoletoGerado) => void | Promise<void>;
}

const formatarMoeda = (valor: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);

const formatarDataBr = (iso?: string): string => {
  if (!iso) return 'Não informada no código';
  const partes = String(iso).slice(0, 10).split('-');
  if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
  return iso;
};

/**
 * Prévia vetorial em SVG do código de barras ITF (44 dígitos FEBRABAN)
 */
const BarcodeItfPreview: React.FC<{ codigo44: string }> = ({ codigo44 }) => {
  const { rects, totalWidth } = useMemo(() => {
    const elementos = codificarBarrasItf(codigo44);
    const out: Array<{ x: number; w: number }> = [];
    let x = 0;
    for (const el of elementos) {
      if (el.barra) {
        out.push({ x, w: el.largura });
      }
      x += el.largura;
    }
    return { rects: out, totalWidth: x };
  }, [codigo44]);

  if (!totalWidth) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col items-center gap-1.5">
      <svg
        viewBox={`0 0 ${totalWidth} 44`}
        className="w-full max-w-[360px] h-11"
        preserveAspectRatio="none"
        aria-label={`Código de barras ${codigo44}`}
      >
        {rects.map((r, i) => (
          <rect key={i} x={r.x} y={0} width={r.w} height={44} fill="#0f172a" />
        ))}
      </svg>
      <span className="text-[10px] font-mono text-slate-500 tracking-wider break-all text-center">
        {codigo44}
      </span>
    </div>
  );
};

export function ModalBoletoParaPdf({
  open,
  onOpenChange,
  unidadesNomes,
  tiposConta,
  onLancarContaPagar,
}: ModalBoletoParaPdfProps) {
  const hojeIso = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [codigoEntrada, setCodigoEntrada] = useState('');
  const [beneficiario, setBeneficiario] = useState('');
  const [unidadeNome, setUnidadeNome] = useState(unidadesNomes[0] || 'Matriz');
  const [tipoConta, setTipoConta] = useState(tiposConta[0] || 'Fornecedores / Insumos');
  const [dataVencimentoManual, setDataVencimentoManual] = useState('');
  const [valorManual, setValorManual] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [compartilhando, setCompartilhando] = useState(false);
  const [lancando, setLancando] = useState(false);
  const [mensagemStatus, setMensagemStatus] = useState<string | null>(null);

  const decodificado = useMemo(
    () => decodificarBoletoFebraban(codigoEntrada),
    [codigoEntrada]
  );

  // Sincroniza sugestões automáticas ao colar um código válido
  useEffect(() => {
    if (!decodificado.valido) return;
    if (decodificado.tipoContaSugerido) {
      const matchCatalogo = tiposConta.find(
        (t) => t.toLowerCase() === decodificado.tipoContaSugerido!.toLowerCase()
      );
      if (matchCatalogo) {
        setTipoConta(matchCatalogo);
      }
    }
    if (decodificado.dataVencimento) {
      setDataVencimentoManual(decodificado.dataVencimento);
    } else if (!dataVencimentoManual) {
      setDataVencimentoManual(hojeIso);
    }
    if (decodificado.valor && decodificado.valor > 0) {
      setValorManual(decodificado.valor.toFixed(2));
    }
  }, [decodificado.valido, decodificado.linhaDigitavelLimpa]);

  // Limpa feedback ao fechar
  useEffect(() => {
    if (!open) {
      setMensagemStatus(null);
    }
  }, [open]);

  const digitosContados = codigoEntrada.replace(/\D/g, '').length;
  const valorNumericoFinal = useMemo(() => {
    const parsed = Number(String(valorManual || '').replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    return decodificado.valor || 0;
  }, [valorManual, decodificado.valor]);

  const dataVencimentoFinal = dataVencimentoManual || decodificado.dataVencimento || hojeIso;

  const montarOpcoesPdf = () => ({
    boleto: decodificado,
    beneficiario: beneficiario.trim() || undefined,
    unidadeNome: unidadeNome || 'Matriz',
    tipoConta: tipoConta || decodificado.tipoContaSugerido || 'Boleto Bancário',
    dataVencimentoOverride: dataVencimentoFinal,
    valorOverride: valorNumericoFinal > 0 ? valorNumericoFinal : undefined,
    observacoes: observacoes.trim() || undefined,
  });

  const handleColarClipboard = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const texto = await navigator.clipboard.readText();
        if (texto && texto.trim()) {
          setCodigoEntrada(texto.trim());
          setMensagemStatus(null);
        }
      }
    } catch {
      setMensagemStatus('Permita acesso à área de transferência ou cole manualmente com Ctrl+V.');
    }
  };

  const handleBaixarPdf = () => {
    if (!decodificado.valido) return;
    try {
      const nome = baixarBoletoPdf(montarOpcoesPdf());
      setMensagemStatus(`PDF gerado e baixado: ${nome}`);
    } catch (err: any) {
      setMensagemStatus(err?.message || 'Não foi possível gerar o PDF.');
    }
  };

  const handleCompartilharPdf = async () => {
    if (!decodificado.valido || compartilhando) return;
    setCompartilhando(true);
    setMensagemStatus(null);

    try {
      const file = gerarArquivoPdfBoleto(montarOpcoesPdf());
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        typeof navigator.share === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `Boleto - ${tipoConta || decodificado.bancoNome || 'Pagamento'}`,
          files: [file],
        });
        return;
      }

      baixarBoletoPdf(montarOpcoesPdf());
      setMensagemStatus(
        'Compartilhamento nativo indisponível neste navegador — PDF baixado para envio ao banco.'
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setMensagemStatus('Não foi possível compartilhar. Use o botão Baixar PDF.');
    } finally {
      setCompartilhando(false);
    }
  };

  const handleLancarEmContasPagar = async () => {
    if (!decodificado.valido || !onLancarContaPagar || lancando) return;
    setLancando(true);
    setMensagemStatus(null);
    try {
      const arquivoPdf = gerarArquivoPdfBoleto(montarOpcoesPdf());
      await onLancarContaPagar({
        arquivoPdf,
        boleto: decodificado,
        unidadeNome: unidadeNome || 'Matriz',
        tipoConta: tipoConta || decodificado.tipoContaSugerido || 'Fornecedores / Insumos',
        dataVencimento: dataVencimentoFinal,
        valor: valorNumericoFinal,
        beneficiario: beneficiario.trim(),
        observacoes: observacoes.trim(),
      });
      setCodigoEntrada('');
      setBeneficiario('');
      setObservacoes('');
      setValorManual('');
      setDataVencimentoManual('');
      onOpenChange(false);
    } catch (err: any) {
      setMensagemStatus(err?.message || 'Não foi possível lançar a conta.');
    } finally {
      setLancando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] sm:max-w-2xl max-h-[92vh] overflow-y-auto p-4 sm:p-6 rounded-3xl">
        <DialogHeader className="pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-100 text-[#2952F3] shrink-0">
              <Barcode className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                Gerar PDF de Boleto (FEBRABAN)
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Cole a linha digitável (47 ou 48 dígitos) ou código de barras (44 dígitos) para gerar o boleto em PDF e lançar no sistema.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* ENTRADA DO CÓDIGO */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="input-codigo-boleto-pdf"
                className="text-xs font-bold text-slate-700"
              >
                Linha Digitável ou Código de Barras *
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400">
                  {digitosContados} dígito(s)
                </span>
                <button
                  type="button"
                  onClick={() => void handleColarClipboard()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#2952F3] text-[11px] font-bold transition cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Colar</span>
                </button>
                {codigoEntrada && (
                  <button
                    type="button"
                    onClick={() => {
                      setCodigoEntrada('');
                      setMensagemStatus(null);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition cursor-pointer"
                    aria-label="Limpar código"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="input-codigo-boleto-pdf"
              rows={2}
              value={codigoEntrada}
              onChange={(e) => {
                setCodigoEntrada(e.target.value);
                setMensagemStatus(null);
              }}
              placeholder="Ex.: 23793.38128 60000.000003 00000.000400 1 84340000010000"
              className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 bg-slate-50 font-mono text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-[#2952F3] focus:bg-white transition resize-none"
            />
          </div>

          {/* STATUS DE VALIDAÇÃO */}
          {digitosContados > 0 && !decodificado.valido && (
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{decodificado.erro}</span>
            </div>
          )}

          {/* RESUMO DECODIFICADO + PRÉVIA DO CÓDIGO DE BARRAS */}
          {decodificado.valido && decodificado.codigoBarras44 && (
            <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {decodificado.tipo === 'boleto_bancario'
                      ? 'Boleto Bancário Válido (FEBRABAN)'
                      : 'Concessionária / Tributo Válido (FEBRABAN)'}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800">
                  {decodificado.tipo === 'boleto_bancario'
                    ? `${decodificado.bancoCodigo}-${decodificado.bancoDigito}`
                    : `Segmento ${decodificado.segmentoCodigo}`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="bg-white rounded-xl border border-slate-200/80 p-2.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Landmark className="w-3 h-3" />
                    {decodificado.tipo === 'boleto_bancario' ? 'Banco Emissor' : 'Segmento'}
                  </span>
                  <span className="block text-xs font-bold text-slate-900 mt-0.5">
                    {decodificado.bancoNome || decodificado.segmentoNome}
                  </span>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 p-2.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    Vencimento
                  </span>
                  <span className="block text-xs font-bold text-slate-900 mt-0.5">
                    {formatarDataBr(decodificado.dataVencimento)}
                  </span>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 p-2.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Valor Decodificado
                  </span>
                  <span className="block text-sm font-extrabold text-emerald-700 mt-0.5">
                    {decodificado.valor && decodificado.valor > 0
                      ? formatarMoeda(decodificado.valor)
                      : 'Valor aberto'}
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200/80 px-3 py-2">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Linha Digitável Formatada
                </span>
                <span className="font-mono text-xs font-bold text-slate-900 break-all">
                  {decodificado.linhaDigitavelFormatada}
                </span>
              </div>

              <BarcodeItfPreview codigo44={decodificado.codigoBarras44} />

              {/* DADOS COMPLEMENTARES PARA O PDF E LANÇAMENTO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Beneficiário / Fornecedor (opcional)
                  </label>
                  <input
                    type="text"
                    value={beneficiario}
                    onChange={(e) => setBeneficiario(e.target.value)}
                    placeholder="Ex.: Energisa, Brisanet, Fornecedor X"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-[#2952F3]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Unidade (Pagador)
                  </label>
                  <div className="relative">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      value={unidadeNome}
                      onChange={(e) => setUnidadeNome(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                    >
                      {unidadesNomes.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tipo de Conta
                  </label>
                  <select
                    value={tipoConta}
                    onChange={(e) => setTipoConta(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                  >
                    {tiposConta.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Vencimento
                    </label>
                    <input
                      type="date"
                      value={dataVencimentoManual}
                      onChange={(e) => setDataVencimentoManual(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Valor (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={valorManual}
                      onChange={(e) => setValorManual(e.target.value)}
                      placeholder="0,00"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#2952F3]"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Observações no boleto (opcional)
                  </label>
                  <input
                    type="text"
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Ex.: Fatura referente à competência atual"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-[#2952F3]"
                  />
                </div>
              </div>
            </div>
          )}

          {mensagemStatus && (
            <p className="text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
              {mensagemStatus}
            </p>
          )}
        </div>

        <DialogFooter className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            disabled={!decodificado.valido}
            onClick={handleBaixarPdf}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold text-slate-800 transition cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#2952F3]" />
            <span>Baixar PDF</span>
          </button>

          <button
            type="button"
            disabled={!decodificado.valido || compartilhando}
            onClick={() => void handleCompartilharPdf()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            {compartilhando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Share2 className="w-4 h-4" />
            )}
            <span>{compartilhando ? 'Abrindo...' : 'Compartilhar PDF'}</span>
          </button>

          {onLancarContaPagar && (
            <button
              type="button"
              disabled={!decodificado.valido || lancando}
              onClick={() => void handleLancarEmContasPagar()}
              className="w-full sm:w-auto sm:ml-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold text-white shadow-sm transition cursor-pointer"
            >
              {lancando ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FilePlus2 className="w-4 h-4" />
              )}
              <span>{lancando ? 'Lançando...' : 'Lançar em Contas a Pagar'}</span>
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default ModalBoletoParaPdf;
