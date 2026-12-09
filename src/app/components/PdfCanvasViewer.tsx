import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, Loader2, AlertCircle } from 'lucide-react';

// Configura o worker oficial do PDF.js
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

interface PdfCanvasViewerProps {
  url: string;
  rotacao?: number;
  zoom?: number;
  className?: string;
  onPageCount?: (total: number) => void;
  onDocumentLoaded?: (pdfDoc: any) => void;
}

export function PdfCanvasViewer({
  url,
  rotacao = 0,
  zoom = 100,
  className = '',
  onPageCount,
  onDocumentLoaded,
}: PdfCanvasViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [erro, setErro] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState<number>(1);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [hasRendered, setHasRendered] = useState<boolean>(false);
  const baseSizeRef = useRef<{ width: number; height: number } | null>(null);
  const currentRenderTaskRef = useRef<any>(null);

  // 1. CARREGAMENTO DO DOCUMENTO PDF
  useEffect(() => {
    let cancelado = false;

    async function carregarPdf() {
      if (!url || url === '#' || url.startsWith('#')) {
        setErro('URL de arquivo inválida');
        setLoading(false);
        return;
      }

      setLoading(true);
      setErro(null);

      try {
        const loadingTask = pdfjsLib.getDocument(url);
        const doc = await loadingTask.promise;
        if (cancelado) return;

        setPdfDoc(doc);
        setNumPages(doc.numPages);
        if (onPageCount) onPageCount(doc.numPages);
        if (onDocumentLoaded) onDocumentLoaded(doc);
        setPageNumber(1);
      } catch (err: any) {
        if (cancelado) return;
        console.warn('Erro ao carregar PDF via pdfjs-dist:', err);
        setErro(err?.message || 'Falha ao processar PDF');
        setLoading(false);
      }
    }

    void carregarPdf();

    return () => {
      cancelado = true;
    };
  }, [url]);

  // 2. RENDERIZAÇÃO DA PÁGINA (GARANTE ATUALIZAÇÃO SEM BLOQUEIO E COM ALTA DEFINIÇÃO)
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    let ativo = true;

    async function renderizarPagina() {
      // Se houver renderização anterior em curso, cancela com segurança
      if (currentRenderTaskRef.current) {
        try {
          currentRenderTaskRef.current.cancel();
        } catch {}
      }

      try {
        setLoading(true);
        const page = await pdfDoc.getPage(pageNumber);
        if (!ativo) return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Respeita a rotação original do documento somada à rotação manual do usuário
        const anguloTotal = ((page.rotate || 0) + (rotacao || 0)) % 360;

        // Renderiza no canvas com escala nítida (2.0 * dpr) para nitidez fotográfica mesmo com zoom
        const dpr = window.devicePixelRatio || 1;
        const scale = 2.0;
        const viewport = page.getViewport({ scale: scale * dpr, rotation: anguloTotal });

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        const renderTask = page.render({
          canvasContext: ctx,
          viewport: viewport,
        });
        currentRenderTaskRef.current = renderTask;

        await renderTask.promise;
        currentRenderTaskRef.current = null;

        if (ativo) {
          setHasRendered(true);
          setLoading(false);
        }
      } catch (err: any) {
        if (!ativo) return;
        if (err?.name === 'RenderingCancelledException') {
          // Render cancelado para dar lugar à nova rotação/página - normal
          return;
        }
        console.warn('Erro na renderização da página:', err);
        setLoading(false);
      }
    }

    void renderizarPagina();

    return () => {
      ativo = false;
      if (currentRenderTaskRef.current) {
        try {
          currentRenderTaskRef.current.cancel();
        } catch {}
      }
    };
  }, [pdfDoc, pageNumber, rotacao]);

  if (erro) {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center text-gray-500 space-y-2">
        <AlertCircle className="w-8 h-8 text-amber-500" />
        <p className="text-sm font-semibold">Não foi possível carregar a prévia gráfica</p>
        <p className="text-xs text-gray-400">Use o botão "Abrir em Nova Aba" ou "Baixar" acima para ver o arquivo.</p>
      </div>
    );
  }

  const fatorZoom = (zoom || 100) / 100;

  return (
    <div className={`flex flex-col items-center justify-center relative w-full ${className}`}>
      {loading && !hasRendered && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-50/80 backdrop-blur-2xs rounded-lg z-10 min-h-[300px]">
          <div className="flex flex-col items-center gap-2 p-4 rounded-xl bg-white shadow-lg border border-gray-100">
            <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
            <span className="text-xs font-bold text-gray-700">Carregando folha do documento...</span>
          </div>
        </div>
      )}

      {/* CANVAS DO PDF: A 100% CABE PERFEITAMENTE NA TELA; QUANDO > 100% AMPLIA SUAVEMENTE */}
      <div
        className="transition-transform duration-150 inline-flex items-center justify-center m-auto"
        style={{
          transform: zoom !== 100 ? `scale(${fatorZoom})` : 'none',
          transformOrigin: 'top center',
          width: zoom > 100 ? `${zoom}%` : 'auto',
        }}
      >
        <canvas
          ref={canvasRef}
          className={`rounded shadow-md bg-white transition-opacity duration-150 block ${
            hasRendered ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            maxWidth: '100%',
            maxHeight: 'calc(94vh - 220px)',
            width: 'auto',
            height: 'auto',
            objectFit: 'contain',
          }}
        />
      </div>

      {/* NAVEGAÇÃO DE PÁGINAS SE O PDF TIVER MÚLTIPLAS PÁGINAS */}
      {numPages > 1 && (
        <div className="flex items-center gap-2 mt-2 px-3 py-1 bg-white/95 rounded-full border border-gray-200 shadow-xs text-xs font-semibold z-10">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(p - 1, 1))}
            className="p-1 rounded hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
            title="Página Anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span>
            Página {pageNumber} de {numPages}
          </span>
          <button
            type="button"
            disabled={pageNumber >= numPages}
            onClick={() => setPageNumber((p) => Math.min(p + 1, numPages))}
            className="p-1 rounded hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
            title="Próxima Página"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default PdfCanvasViewer;
