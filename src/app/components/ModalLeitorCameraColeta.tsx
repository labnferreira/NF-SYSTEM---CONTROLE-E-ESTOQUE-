import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, AlertCircle, RefreshCw, CheckCircle2, Zap } from 'lucide-react';

interface ModalLeitorCameraColetaProps {
  aberto: boolean;
  onFechar: () => void;
  onDetectarCodigo: (codigo: string) => void;
}

export const ModalLeitorCameraColeta: React.FC<ModalLeitorCameraColetaProps> = ({
  aberto,
  onFechar,
  onDetectarCodigo,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [erroCamera, setErroCamera] = useState<string | null>(null);
  const [detectando, setDetectando] = useState(false);
  const [codigoSucesso, setCodigoSucesso] = useState<string | null>(null);
  const [temBarcodeDetector, setTemBarcodeDetector] = useState(false);

  // Inicia a câmera ao abrir o modal
  useEffect(() => {
    if (!aberto) {
      pararCamera();
      setCodigoSucesso(null);
      setErroCamera(null);
      return;
    }

    const suportaBarcodeDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window;
    setTemBarcodeDetector(suportaBarcodeDetector);

    iniciarCamera();

    return () => {
      pararCamera();
    };
  }, [aberto]);

  const pararCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const iniciarCamera = async () => {
    setErroCamera(null);
    setCodigoSucesso(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErroCamera('Seu navegador não suporta acesso direto à câmera. Use o leitor óptico ou o upload de imagem.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('playsinline', 'true');
        await videoRef.current.play();
        iniciarVarredura();
      }
    } catch (err: any) {
      console.warn('[Camera] Erro ao obter stream:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setErroCamera('Permissão de acesso à câmera negada. Habilite a câmera nas configurações do navegador.');
      } else {
        setErroCamera('Não foi possível iniciar a câmera traseira do dispositivo.');
      }
    }
  };

  const iniciarVarredura = () => {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
      return;
    }

    const formats = ['code_128', 'code_39', 'ean_13', 'ean_8', 'qr_code', 'itf'];
    // @ts-ignore
    const detector = new window.BarcodeDetector({ formats });

    let ativo = true;
    setDetectando(true);

    const escanearFrame = async () => {
      if (!ativo || !videoRef.current || videoRef.current.readyState < 2) {
        if (ativo) requestAnimationFrame(escanearFrame);
        return;
      }

      try {
        const barcodes = await detector.detect(videoRef.current);
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
          const valor = String(barcodes[0].rawValue).trim();
          if (valor) {
            ativo = false;
            setCodigoSucesso(valor);
            if (navigator.vibrate) {
              navigator.vibrate([60, 40, 60]);
            }
            setTimeout(() => {
              onDetectarCodigo(valor);
              onFechar();
            }, 600);
            return;
          }
        }
      } catch (e) {
        // Silencioso em caso de frame ilegível
      }

      if (ativo) {
        setTimeout(() => requestAnimationFrame(escanearFrame), 120);
      }
    };

    requestAnimationFrame(escanearFrame);
  };

  // Fallback: Leitura via foto tirada pela câmera nativa
  const handleFotoFallback = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      const img = new Image();
      img.onload = async () => {
        try {
          // @ts-ignore
          const detector = new window.BarcodeDetector();
          const barcodes = await detector.detect(img);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            const cod = String(barcodes[0].rawValue).trim();
            onDetectarCodigo(cod);
            onFechar();
          } else {
            alert('Nenhum código de barras identificado na foto. Tente aproximar da etiqueta.');
          }
        } catch {
          alert('Erro ao processar imagem da câmera.');
        }
      };
      img.src = URL.createObjectURL(file);
    } else {
      alert('Seu dispositivo não possui detector nativo de código de barras. Digite o código no campo de bipagem.');
    }
  };

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-black uppercase text-white tracking-wider block">
                Câmera / Bipagem Rápida
              </span>
              <span className="text-[10px] text-slate-400 block">
                Aponte para o código de barras da etiqueta
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Fechar câmera"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewfinder da Câmera */}
        <div className="relative flex-1 bg-black min-h-[300px] sm:min-h-[360px] flex items-center justify-center overflow-hidden">
          {erroCamera ? (
            <div className="p-6 text-center text-rose-300 space-y-3">
              <AlertCircle className="w-10 h-10 mx-auto text-rose-400" />
              <p className="text-xs font-semibold leading-relaxed">{erroCamera}</p>
              <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl cursor-pointer shadow-md">
                <Camera className="w-4 h-4" />
                <span>Tirar Foto da Etiqueta</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleFotoFallback}
                />
              </label>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                muted
                autoPlay
                playsInline
              />

              {/* Mira visual de bipagem de alto contraste */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
                <div
                  className={`relative w-64 h-36 rounded-2xl border-2 transition-all ${
                    codigoSucesso
                      ? 'border-emerald-400 bg-emerald-500/20 scale-105'
                      : 'border-indigo-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]'
                  }`}
                >
                  {/* Linha Laser Animada */}
                  {!codigoSucesso && (
                    <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-0.5 bg-rose-500 shadow-[0_0_8px_#ef4444] animate-pulse" />
                  )}

                  {/* Cantoneiras de foco */}
                  <div className="absolute -top-1 -left-1 w-4 h-4 border-t-3 border-l-3 border-white rounded-tl-sm" />
                  <div className="absolute -top-1 -right-1 w-4 h-4 border-t-3 border-r-3 border-white rounded-tr-sm" />
                  <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-3 border-l-3 border-white rounded-bl-sm" />
                  <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-3 border-r-3 border-white rounded-br-sm" />
                </div>
              </div>

              {codigoSucesso && (
                <div className="absolute bottom-4 inset-x-4 bg-emerald-600 text-white px-4 py-2.5 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold shadow-xl animate-fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                  <span>Código detectado: {codigoSucesso}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Rodapé do Modal */}
        <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5 text-[11px]">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>Foco contínuo e leitura automática</span>
          </div>

          <label className="text-indigo-400 hover:text-indigo-300 font-bold text-[11px] cursor-pointer flex items-center gap-1">
            <Camera className="w-3.5 h-3.5" />
            <span>Capturar foto</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleFotoFallback}
            />
          </label>
        </div>
      </div>
    </div>
  );
};

export default ModalLeitorCameraColeta;
