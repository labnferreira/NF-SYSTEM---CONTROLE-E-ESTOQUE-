import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  FileText,
  RotateCw,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ContaPagarItem } from '../types/contasPagar';
import { PdfCanvasViewer } from './PdfCanvasViewer';

export interface BoletoDigitalViewProps {
  conta?: ContaPagarItem | null;
  nomeArquivo: string;
  urlOriginal?: string;
  onReanexar?: (file: File) => void;
  modoDividido?: boolean;
}

export function BoletoDigitalView({
  conta,
  nomeArquivo,
  urlOriginal,
  onReanexar,
}: BoletoDigitalViewProps) {
  const [rotacao, setRotacao] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [copiado, setCopiado] = useState(false);
  const containerFolhaRef = useRef<HTMLDivElement>(null);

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

  const ehImagem = Boolean(
    urlOriginal &&
      (urlOriginal.startsWith('data:image/') || /\.(png|jpg|jpeg|webp)$/i.test(nomeArquivo))
  );

  const handleCopiarValor = () => {
    try {
      navigator.clipboard.writeText(valorPuro);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {}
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

  const handleAbrirNovaAba = () => {
    if (!urlOriginal || urlOriginal === '#') return;
    window.open(urlOriginal, '_blank');
  };

  const handleBaixar = () => {
    if (!urlOriginal || urlOriginal === '#') return;
    const a = document.createElement('a');
    a.href = urlOriginal;
    a.download = nomeArquivo || 'documento.pdf';
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="flex flex-col w-full h-full bg-white rounded-xl border border-gray-200 overflow-hidden">
      {/* BARRA SUPERIOR: DADOS BÁSICOS + AÇÕES RÁPIDAS + CONTROLES DE ZOOM ACESSÍVEIS */}
      <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 flex flex-col gap-2 shrink-0">
        {/* LINHA 1: IDENTIFICAÇÃO DA CONTA (SEM APERTO NEM CORTES) */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-100 text-blue-700 rounded-xl shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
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

        {/* LINHA 2: BARRA DE FERRAMENTAS ESPAÇOSA E CONFORTÁVEL */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-gray-200/70">
          {/* COPIAR VALOR (DESTAQUE MÁXIMO) */}
          <button
            type="button"
            onClick={handleCopiarValor}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm transition cursor-pointer shadow-sm shrink-0"
            title="Copiar valor exato para o aplicativo do seu banco"
          >
            {copiado ? <Check className="w-4 h-4 text-white" /> : <Copy className="w-4 h-4" />}
            <span>{copiado ? '✓ Copiado!' : `Copiar ${valorFormatado}`}</span>
          </button>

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
            {urlOriginal && urlOriginal !== '#' && (
              <button
                type="button"
                onClick={handleBaixar}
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
      </div>


      {/* ÁREA DA FOLHA ESCANEADA COM ENQUADRAMENTO PERFEITO A 100% E ZOOM LOCAL */}
      <div
        ref={containerFolhaRef}
        className="flex-1 min-h-0 w-full h-full bg-slate-100/90 overflow-auto flex items-center justify-center p-2 sm:p-3 relative"
        title="Dica: use a roda do mouse com Ctrl ou os botões [-] e [+] para aproximar o código de barras ou o PIX"
      >
        {urlOriginal && urlOriginal !== '#' ? (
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
                url={urlOriginal}
                rotacao={rotacao}
                zoom={zoom}
                className="w-full"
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
