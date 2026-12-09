import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Barcode,
  Copy,
  Check,
  Download,
  FileText,
  Loader2,
  RotateCw,
  Share2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ContaPagarItem } from '../types/contasPagar';
import { PdfCanvasViewer } from './PdfCanvasViewer';
import {
  CodigoBoletoExtraido,
  extrairCodigoBoletoDePdfDoc,
  extrairCodigoSalvoDaConta,
} from '../utils/boletoLinhaDigitavel';

export interface BoletoDigitalViewProps {
  conta?: ContaPagarItem | null;
  nomeArquivo: string;
  urlOriginal?: string;
  onReanexar?: (file: File) => void;
  onSalvarLinhaDigitavel?: (contaId: string, linha: string, silencioso?: boolean) => void | Promise<void>;
  modoDividido?: boolean;
}

const inferirMimeType = (nomeArquivo: string, blobType?: string): string => {
  const tipoLimpo = String(blobType || '').split(';')[0].trim().toLowerCase();
  if (tipoLimpo && tipoLimpo !== 'application/octet-stream') {
    return tipoLimpo;
  }
  const nomeLower = String(nomeArquivo || '').toLowerCase();
  if (nomeLower.endsWith('.png')) return 'image/png';
  if (nomeLower.endsWith('.jpg') || nomeLower.endsWith('.jpeg')) return 'image/jpeg';
  if (nomeLower.endsWith('.webp')) return 'image/webp';
  if (nomeLower.endsWith('.gif')) return 'image/gif';
  return 'application/pdf';
};

const garantirExtensaoNomeArquivo = (nomeArquivo: string, mimeType: string): string => {
  const limpo = String(nomeArquivo || '').trim();
  const extPorMime: Record<string, string> = {
    'application/pdf': '.pdf',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  const extEsperada = extPorMime[mimeType] || '.pdf';
  if (!limpo) return `boleto${extEsperada}`;
  if (/\.[a-z0-9]{2,5}$/i.test(limpo)) return limpo;
  return `${limpo}${extEsperada}`;
};

const copiarTextoParaAreaTransferencia = async (texto: string): Promise<boolean> => {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // cai no fallback
  }

  try {
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = texto;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    }
  } catch {
    // ignora
  }
  return false;
};

export function BoletoDigitalView({
  conta,
  nomeArquivo,
  urlOriginal,
  onReanexar,
  onSalvarLinhaDigitavel,
}: BoletoDigitalViewProps) {
  const [rotacao, setRotacao] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [copiado, setCopiado] = useState(false);
  const [valorCopiado, setValorCopiado] = useState(false);
  const [compartilhando, setCompartilhando] = useState(false);
  const [avisoCompartilhamento, setAvisoCompartilhamento] = useState<string | null>(null);
  const [codigoBoleto, setCodigoBoleto] = useState<CodigoBoletoExtraido | null>(() =>
    extrairCodigoSalvoDaConta(conta)
  );
  const [extraindoCodigo, setExtraindoCodigo] = useState(false);
  const containerFolhaRef = useRef<HTMLDivElement>(null);
  const ultimoCodigoSalvoRef = useRef<string | null>(
    extrairCodigoSalvoDaConta(conta)?.codigoLimpo || null
  );

  // Atualiza código salvo quando trocar a conta ou o arquivo visualizado
  useEffect(() => {
    const salvo = extrairCodigoSalvoDaConta(conta);
    setCodigoBoleto(salvo);
    ultimoCodigoSalvoRef.current = salvo?.codigoLimpo || null;
  }, [conta?.id, conta?.linhaDigitavel, conta?.observacoes, urlOriginal]);

  // INTERCEPTA ZOOM DO SCROLL (Ctrl + Wheel ou pinch no touchpad) DENTRO DA ÁREA DO DOCUMENTO
  // Impede que a tela do navegador dê zoom e amplia ESTRITAMENTE a foto/PDF da conta
  useEffect(() => {
    const el = containerFolhaRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 15 : -15;
        setZoom((prev) => Math.min(Math.max(prev + delta, 50), 300));
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const valorPuro = (conta?.valorPago || conta?.valor || 0).toFixed(2);
  const valorFormatado = (conta?.valorPago || conta?.valor || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
  const dataVenc = conta?.dataVencimento
    ? conta.dataVencimento.split('-').reverse().join('/')
    : '-';

  const hoje = new Date();
  const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const estaAtrasada = Boolean(conta?.status !== 'PAGO' && conta?.dataVencimento && conta.dataVencimento < hojeIso);
  const venceHoje = Boolean(conta?.status !== 'PAGO' && conta?.dataVencimento && conta.dataVencimento === hojeIso);

  const temUrlValida = Boolean(urlOriginal && urlOriginal !== '#');

  const ehImagem = Boolean(
    urlOriginal &&
      (urlOriginal.startsWith('data:image/') || /\.(png|jpg|jpeg|webp)$/i.test(nomeArquivo))
  );

  // Extrai automaticamente a linha digitável / PIX assim que o PdfCanvasViewer carrega o PDF
  const handlePdfDocumentLoaded = useCallback(
    async (pdfDoc: any) => {
      if (!pdfDoc) return;
      setExtraindoCodigo(true);
      try {
        const extraido = await extrairCodigoBoletoDePdfDoc(pdfDoc);
        if (extraido) {
          setCodigoBoleto(extraido);
          if (
            conta?.id &&
            onSalvarLinhaDigitavel &&
            ultimoCodigoSalvoRef.current !== extraido.codigoLimpo
          ) {
            ultimoCodigoSalvoRef.current = extraido.codigoLimpo;
            void onSalvarLinhaDigitavel(conta.id, extraido.codigoLimpo, true);
          }
        }
      } catch {
        // silencioso — mantém fallback para copiar valor
      } finally {
        setExtraindoCodigo(false);
      }
    },
    [conta?.id, onSalvarLinhaDigitavel]
  );

  const mostrarAvisoTemporario = (mensagem: string) => {
    setAvisoCompartilhamento(mensagem);
    setTimeout(() => {
      setAvisoCompartilhamento((atual) => (atual === mensagem ? null : atual));
    }, 4000);
  };

  const handleCopiarPrincipal = async () => {
    const textoAlvo = codigoBoleto ? codigoBoleto.codigoLimpo : valorPuro;
    await copiarTextoParaAreaTransferencia(textoAlvo);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const handleCopiarValorSecundario = async () => {
    await copiarTextoParaAreaTransferencia(valorPuro);
    setValorCopiado(true);
    setTimeout(() => setValorCopiado(false), 2000);
  };

  const handleGirar = () => {
    setRotacao((r) => (r + 90) % 360);
  };

  const handleZoomIn = () => {
    setZoom((z) => Math.min(z + 25, 300));
  };

  const handleZoomOut = () => {
    setZoom((z) => Math.max(z - 25, 50));
  };

  const handleZoomReset = () => {
    setZoom(100);
  };

  const handleBaixar = (blobOverride?: Blob, nomeOverride?: string) => {
    const nomeDownload = nomeOverride || nomeArquivo || 'documento.pdf';

    if (blobOverride && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blobUrl = URL.createObjectURL(blobOverride);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = nomeDownload;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      return;
    }

    if (!urlOriginal || urlOriginal === '#') return;
    const a = document.createElement('a');
    a.href = urlOriginal;
    a.download = nomeDownload;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCompartilhar = async () => {
    if (!temUrlValida || !urlOriginal || compartilhando) {
      if (!temUrlValida) {
        mostrarAvisoTemporario('Nenhum arquivo anexado para compartilhar.');
      }
      return;
    }

    setCompartilhando(true);
    setAvisoCompartilhamento(null);

    try {
      const response = await fetch(urlOriginal);
      if (!response.ok) {
        throw new Error(`Falha ao baixar arquivo (${response.status})`);
      }

      const blob = await response.blob();
      const mimeType = inferirMimeType(nomeArquivo, blob.type);
      const nomeFinal = garantirExtensaoNomeArquivo(nomeArquivo, mimeType);
      const file = new File([blob], nomeFinal, { type: mimeType });
      const tituloConta = conta?.tipoConta || nomeFinal || 'Fatura';

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        typeof navigator.share === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `Boleto - ${tituloConta}`,
          files: [file],
        });
        return;
      }

      // Fallback quando o navegador não suporta Web Share API com arquivos (ex.: desktop)
      handleBaixar(blob, nomeFinal);
      mostrarAvisoTemporario(
        'Compartilhamento direto indisponível neste navegador. O arquivo foi baixado para envio ao banco.'
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return;
      }
      console.error('Erro ao compartilhar boleto:', err);
      mostrarAvisoTemporario(
        'Não foi possível compartilhar o boleto automaticamente. Use o botão Baixar.'
      );
    } finally {
      setCompartilhando(false);
    }
  };

  const rotuloBotaoCopiar = copiado
    ? codigoBoleto
      ? codigoBoleto.tipo === 'pix'
        ? '✓ PIX copiado!'
        : '✓ Código copiado!'
      : '✓ Copiado!'
    : codigoBoleto
      ? codigoBoleto.tipo === 'pix'
        ? 'Copiar PIX'
        : 'Copiar Código'
      : extraindoCodigo
        ? 'Lendo código...'
        : `Copiar ${valorFormatado}`;

  return (
    <div className="flex flex-col w-full h-full bg-white rounded-xl border border-gray-200 overflow-hidden">
      {/* BARRA SUPERIOR: DADOS BÁSICOS + AÇÕES RÁPIDAS + CONTROLES DE ZOOM ACESSÍVEIS */}
      <div className="px-3 sm:px-4 py-2.5 bg-gray-50 border-b border-gray-200 flex flex-col gap-2 shrink-0">
        {/* LINHA 1: IDENTIFICAÇÃO DA CONTA (SEM APERTO NEM CORTES) */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-blue-100 text-blue-700 rounded-xl shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-extrabold text-gray-900 text-sm sm:text-base">{conta?.tipoConta || 'Boleto / Fatura'}</span>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200">
                  {conta?.unidadeNome || 'Matriz'}
                </span>
                <span className="text-xs text-gray-600 font-semibold inline-flex items-center gap-1.5">
                  Vencimento: <strong className={estaAtrasada ? 'text-red-700 font-extrabold' : 'text-gray-900'}>{dataVenc}</strong>
                  {estaAtrasada && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-red-100 text-red-800 border border-red-200 uppercase">
                      Atrasada
                    </span>
                  )}
                  {venceHoje && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                      Vence Hoje
                    </span>
                  )}
                </span>
              </div>
              <p className="text-xs text-gray-500 font-mono truncate max-w-sm sm:max-w-md mt-0.5" title={nomeArquivo}>
                {nomeArquivo}
              </p>
            </div>
          </div>
        </div>

        {/* LINHA 2: AÇÕES PRINCIPAIS (COPIAR CÓDIGO DO BOLETO + COMPARTILHAR PARA APP DO BANCO) + CONTROLES */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-gray-200/70">
          {/* LINHA DE 2 COLUNAS: COPIAR CÓDIGO (com fallback para valor) + COMPARTILHAR */}
          <div className="grid grid-cols-2 gap-2.5 w-full md:w-auto">
            <button
              type="button"
              onClick={() => void handleCopiarPrincipal()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-full py-2.5 px-4 flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition text-xs sm:text-sm cursor-pointer min-w-0"
              title={
                codigoBoleto
                  ? `Copiar código do boleto para colar no aplicativo do banco (${codigoBoleto.codigoFormatado})`
                  : 'Copiar valor exato para o aplicativo do seu banco'
              }
            >
              {copiado ? (
                <Check className="w-4 h-4 text-white shrink-0" />
              ) : extraindoCodigo && !codigoBoleto ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : codigoBoleto ? (
                <Barcode className="w-4 h-4 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{rotuloBotaoCopiar}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCompartilhar()}
              disabled={compartilhando || !temUrlValida}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold rounded-full py-2.5 px-4 flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition text-xs sm:text-sm cursor-pointer min-w-0"
              title="Enviar arquivo do boleto diretamente para o aplicativo do banco"
            >
              {compartilhando ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span className="truncate">Abrindo...</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">Compartilhar</span>
                </>
              )}
            </button>
          </div>

          {/* CONTROLES DE ZOOM E VISUALIZAÇÃO */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* CONTROLES DE ZOOM DEDICADOS DA FOLHA */}
            <div className="flex items-center bg-white border border-gray-300 rounded-xl overflow-hidden shadow-2xs">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= 50}
                className="p-1.5 text-gray-700 hover:bg-gray-100 disabled:opacity-30 cursor-pointer transition border-r border-gray-200"
                title="Diminuir Zoom (-)"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleZoomReset}
                className="px-2.5 py-1 text-xs font-extrabold text-gray-800 hover:bg-gray-100 cursor-pointer transition"
                title="Clique para voltar ao enquadramento padrão (100% Ajustar à tela)"
              >
                {zoom}%
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= 300}
                className="p-1.5 text-gray-700 hover:bg-gray-100 disabled:opacity-30 cursor-pointer transition border-l border-gray-200"
                title="Aumentar Zoom (+)"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            {/* GIRAR FOLHA */}
            <button
              type="button"
              onClick={handleGirar}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-gray-300 text-gray-800 hover:bg-gray-100 font-bold text-xs transition cursor-pointer shadow-2xs"
              title="Girar folha 90 graus"
            >
              <RotateCw className="w-4 h-4 text-gray-700" />
              <span>Girar{rotacao > 0 ? ` (${rotacao}°)` : ''}</span>
            </button>

            {/* BAIXAR */}
            {temUrlValida && (
              <button
                type="button"
                onClick={() => handleBaixar()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-gray-300 text-gray-800 hover:bg-gray-100 font-bold text-xs transition cursor-pointer shadow-2xs"
                title="Baixar arquivo original no computador"
              >
                <Download className="w-4 h-4 text-gray-700" />
                <span>Baixar</span>
              </button>
            )}

            {/* REANEXAR */}
            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-gray-300 text-gray-800 hover:bg-gray-100 font-bold text-xs transition cursor-pointer shadow-2xs">
              <Upload className="w-4 h-4 text-gray-700" />
              <span>Reanexar</span>
              <input
                type="file"
                accept=".pdf,image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && onReanexar) onReanexar(file);
                }}
              />
            </label>
          </div>
        </div>

        {/* FAIXA DISCRETA COM O CÓDIGO DETECTADO + ATALHO OPCIONAL PARA COPIAR VALOR */}
        {codigoBoleto && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-[11px]">
            <button
              type="button"
              onClick={() => void handleCopiarPrincipal()}
              className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-emerald-950 font-mono font-semibold hover:underline cursor-pointer"
              title="Clique para copiar o código"
            >
              <Barcode className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="truncate">{codigoBoleto.codigoFormatado}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopiarValorSecundario()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100 font-bold text-[10px] shrink-0 cursor-pointer transition"
              title="Copiar apenas o valor numérico"
            >
              {valorCopiado ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{valorCopiado ? 'Valor copiado' : valorFormatado}</span>
            </button>
          </div>
        )}

        {avisoCompartilhamento && (
          <p className="text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-xl px-3 py-1.5">
            {avisoCompartilhamento}
          </p>
        )}
      </div>

      {/* ÁREA DA FOLHA ESCANEADA COM ENQUADRAMENTO PERFEITO A 100% E ZOOM LOCAL */}
      <div
        ref={containerFolhaRef}
        className="flex-1 min-h-0 w-full h-full bg-slate-100/90 overflow-auto flex items-center justify-center p-2 sm:p-3 relative"
        title="Dica: use a roda do mouse com Ctrl ou os botões [-] e [+] para aproximar o código de barras ou o PIX"
      >
        {temUrlValida ? (
          ehImagem ? (
            <div
              className="m-auto transition-transform duration-150 flex items-center justify-center"
              style={{
                transform: `rotate(${rotacao}deg) ${zoom !== 100 ? `scale(${zoom / 100})` : ''}`,
                transformOrigin: 'top center',
              }}
            >
              <img
                src={urlOriginal}
                alt={nomeArquivo}
                style={{
                  maxWidth: '100%',
                  maxHeight: 'calc(94vh - 220px)',
                  objectFit: 'contain',
                }}
                className="rounded shadow-md object-contain bg-white"
              />
            </div>
          ) : (
            <div className="w-full flex items-center justify-center p-1 m-auto">
              <PdfCanvasViewer
                url={urlOriginal!}
                rotacao={rotacao}
                zoom={zoom}
                className="w-full"
                onDocumentLoaded={handlePdfDocumentLoaded}
              />
            </div>
          )
        ) : (
          <div className="text-center p-8 text-gray-500 space-y-2">
            <FileText className="w-10 h-10 mx-auto text-gray-400" />
            <p className="font-bold text-sm text-gray-700">Nenhum arquivo anexado a esta conta</p>
            <p className="text-xs">Utilize o botão "Reanexar" acima para adicionar a folha escaneada.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default BoletoDigitalView;
