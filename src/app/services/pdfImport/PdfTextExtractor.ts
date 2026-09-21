import * as pdfjsLib from 'pdfjs-dist';

const DEFAULT_WORKER_SRC =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.7.284/build/pdf.worker.min.mjs';

export type PdfLinhaExtraida = {
  pagina: number;
  texto: string;
};

export type PdfExtracaoTextoResultado = {
  sucesso: boolean;
  linhas: PdfLinhaExtraida[];
  textoBruto: string;
  totalPaginas: number;
  qtdLinhas: number;
  qtdCaracteres: number;
  ehPdfImagem: boolean;
  motivoFalha?: string;
  paginasComFalha: number[];
  avisos: string[];
};

type PdfItemTexto = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  y: number;
};

const configurarWorker = (): void => {
  try {
    if (typeof (pdfjsLib as any).GlobalWorkerOptions === 'undefined') return;
    if ((pdfjsLib as any).GlobalWorkerOptions.workerSrc) return;
    (pdfjsLib as any).GlobalWorkerOptions.workerSrc = DEFAULT_WORKER_SRC;
  } catch {
    /* workerSrc fallback: o CDN padrão tenta carregar automaticamente via import */
  }
};

const carregarDocumento = async (data: ArrayBuffer | Uint8Array): Promise<any> => {
  configurarWorker();
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    enableXfa: false,
    disableFontFace: false,
  } as any);
  return loadingTask.promise;
};

// ------------------------------------------------------------------
// Algoritmo EXATO extraído de pdf-para-tabela-editavel.html:
// - Agrupa itens por Y (tolerancia=3) para reconstruir LINHAS VISUAIS
// - Dentro de cada linha, ordena por X e insere espaço baseado no gap
// - NÃO separa colunas, NÃO reorganiza conteúdo, NÃO interpreta campos
// ------------------------------------------------------------------

const agruparPorLinha = (items: any[]): PdfItemTexto[][] => {
  const TOLERANCIA_Y = 8;
  const comY: PdfItemTexto[] = items
    .filter((item) => typeof item?.str === 'string')
    .map((item) => ({
      str: item.str,
      transform: Array.isArray(item.transform) ? item.transform : [0, 0, 0, 0, 0, 0],
      width: Number(item.width ?? 0),
      height: Number(item.height ?? 0),
      y: Number(item.transform?.[5] ?? 0),
    }))
    .sort((a, b) => b.y - a.y);

  const grupos: PdfItemTexto[][] = [];
  let grupoAtual: PdfItemTexto[] | null = null;
  let yAtual: number | null = null;

  for (const item of comY) {
    if (grupoAtual === null || yAtual === null || Math.abs(item.y - yAtual) > TOLERANCIA_Y) {
      grupoAtual = [];
      yAtual = item.y;
      grupos.push(grupoAtual);
    }
    grupoAtual.push(item);
  }

  return grupos;
};

const textoDaLinha = (itens: PdfItemTexto[]): string => {
  const ordenados = itens.slice().sort((a, b) => a.transform[4] - b.transform[4]);
  let texto = '';
  let finalAnterior: number | null = null;
  const alturaMedia =
    ordenados.reduce((acc, it) => acc + (it.height > 0 ? it.height : 0), 0) /
    Math.max(1, ordenados.filter((it) => it.height > 0).length);
  const minGap = Math.max(1, alturaMedia * 0.18);
  // Gap grande = separação de coluna de tabela (usar 2 espaços para preservar informação)
  const gapColuna = Math.max(6, alturaMedia * 1.5);

  for (const item of ordenados) {
    const inicio = item.transform[4];
    if (finalAnterior !== null && !/^\s/.test(item.str) && !/\s$/.test(texto)) {
      const gap = inicio - finalAnterior;
      if (gap > gapColuna) {
        // Gap de coluna: usar dois espaços para indicar separação de coluna
        texto += '  ';
      } else if (gap > minGap) {
        texto += ' ';
      }
    }
    texto += item.str;
    finalAnterior = inicio + item.width;
  }

  return texto.trim();
};

const extrairLinhasDeUmaPagina = async (page: any, numeroPagina: number): Promise<PdfLinhaExtraida[]> => {
  let ultimoErro: unknown = null;
  for (let tentativa = 0; tentativa < 2; tentativa += 1) {
    try {
      const textContent = await page.getTextContent({
        disableNormalization: false,
        normalizeWhitespace: true,
      } as any);
      const items = Array.isArray(textContent?.items) ? textContent.items : [];
      if (items.length === 0 && tentativa === 0) continue;
      const grupos = agruparPorLinha(items);
      const linhas: PdfLinhaExtraida[] = [];
      for (const grupo of grupos) {
        const texto = textoDaLinha(grupo);
        if (texto) linhas.push({ pagina: numeroPagina, texto });
      }
      return linhas;
    } catch (err) {
      ultimoErro = err;
      await new Promise((r) => setTimeout(r, 40 + tentativa * 40));
    }
  }
  try {
    if (typeof console !== 'undefined' && typeof console.warn === 'function' && ultimoErro) {
      console.warn(`[PdfTextExtractor] Falha ao extrair página ${numeroPagina}:`, ultimoErro);
    }
  } catch {
    /* ignore */
  }
  return [];
};

const detectarSeEhPdfImagem = (
  linhasPorPagina: number[],
  totalPaginas: number,
): boolean => {
  if (totalPaginas === 0) return true;
  const paginasComTexto = linhasPorPagina.filter((qtd) => qtd >= 1).length;
  return paginasComTexto < Math.max(1, Math.ceil(totalPaginas * 0.25));
};

export const extrairTextoBrutoDoPdf = async (
  fileOrBuffer: File | ArrayBuffer | Uint8Array,
): Promise<PdfExtracaoTextoResultado> => {
  const paginasComFalha: number[] = [];
  const avisos: string[] = [];
  try {
    let buffer: ArrayBuffer | Uint8Array;
    if (fileOrBuffer instanceof File) {
      buffer = await fileOrBuffer.arrayBuffer();
    } else {
      buffer = fileOrBuffer;
    }
    if (!buffer || (ArrayBuffer.isView(buffer) && buffer.byteLength === 0) || (buffer instanceof ArrayBuffer && buffer.byteLength === 0)) {
      return {
        sucesso: false,
        linhas: [],
        textoBruto: '',
        totalPaginas: 0,
        qtdLinhas: 0,
        qtdCaracteres: 0,
        ehPdfImagem: false,
        motivoFalha: 'Arquivo PDF vazio ou ilegível.',
        paginasComFalha,
        avisos: ['Arquivo PDF vazio.'],
      };
    }
    let doc: any = null;
    try {
      doc = await carregarDocumento(buffer);
    } catch (errCarregar) {
      return {
        sucesso: false,
        linhas: [],
        textoBruto: '',
        totalPaginas: 0,
        qtdLinhas: 0,
        qtdCaracteres: 0,
        ehPdfImagem: false,
        motivoFalha:
          errCarregar instanceof Error
            ? `Não foi possível abrir o PDF: ${errCarregar.message}`
            : 'Não foi possível abrir o PDF (arquivo corrompido ou protegido por senha).',
        paginasComFalha,
        avisos: [
          'Falha ao carregar documento. Verifique se o arquivo é um PDF válido e não está protegido/corrompido.',
        ],
      };
    }
    const totalPaginas: number = Number(doc?._pdfInfo?.numPages ?? doc?.numPages ?? 0) || 0;
    if (totalPaginas <= 0) {
      try { if (typeof doc?.destroy === 'function') doc.destroy(); } catch { /* ignore */ }
      return {
        sucesso: false,
        linhas: [],
        textoBruto: '',
        totalPaginas: 0,
        qtdLinhas: 0,
        qtdCaracteres: 0,
        ehPdfImagem: false,
        motivoFalha: 'PDF não possui páginas ou não pode ser decodificado.',
        paginasComFalha,
        avisos: ['PDF com zero páginas. Verifique se o arquivo foi baixado corretamente.'],
      };
    }
    const linhas: PdfLinhaExtraida[] = [];
    const contagemPorPagina: number[] = [];

    for (let i = 1; i <= totalPaginas; i += 1) {
      let page: any = null;
      try {
        page = await doc.getPage(i);
      } catch (errPagina) {
        paginasComFalha.push(i);
        contagemPorPagina.push(0);
        avisos.push(`Página ${i}: não foi possível carregar o conteúdo (${errPagina instanceof Error ? errPagina.message : 'erro desconhecido'}).`);
        continue;
      }
      try {
        const linhasPagina = await extrairLinhasDeUmaPagina(page, i);
        contagemPorPagina.push(linhasPagina.length);
        if (linhasPagina.length === 0) {
          avisos.push(`Página ${i}: sem texto extraído (pode ser escaneada ou vazia).`);
        }
        for (const linha of linhasPagina) linhas.push(linha);
      } catch (errExtracao) {
        paginasComFalha.push(i);
        contagemPorPagina.push(0);
        avisos.push(`Página ${i}: falha ao extrair texto da página (${errExtracao instanceof Error ? errExtracao.message : 'erro desconhecido'}).`);
      }
    }
    const textoBruto = linhas.map((l) => l.texto).join('\n');
    const ehPdfImagem = detectarSeEhPdfImagem(contagemPorPagina, totalPaginas);
    if (paginasComFalha.length > 0 && !ehPdfImagem) {
      avisos.push(
        `${paginasComFalha.length} de ${totalPaginas} página(s) não foram extraídas completamente — os itens dessas páginas não entrarão no matching. Verifique a integridade do arquivo.`,
      );
    }

    try {
      if (typeof doc?.destroy === 'function') doc.destroy();
    } catch {
      /* ignore */
    }

    return {
      sucesso: true,
      linhas,
      textoBruto,
      totalPaginas,
      qtdLinhas: linhas.length,
      qtdCaracteres: textoBruto.length,
      ehPdfImagem,
      paginasComFalha,
      avisos,
    };
  } catch (error) {
    return {
      sucesso: false,
      linhas: [],
      textoBruto: '',
      totalPaginas: 0,
      qtdLinhas: 0,
      qtdCaracteres: 0,
      ehPdfImagem: false,
      motivoFalha: error instanceof Error ? error.message : 'Falha desconhecida ao abrir PDF.',
      paginasComFalha,
      avisos: [
        error instanceof Error ? error.message : 'Falha desconhecida durante extração.',
      ],
    };
  }
};

export const extrairTextoDePdf = extrairTextoBrutoDoPdf;

export const renderizarPaginaPdfParaImagem = async (
  fileOrBuffer: File | ArrayBuffer | Uint8Array,
  numeroPagina = 1,
): Promise<File | null> => {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  try {
    let buffer: ArrayBuffer | Uint8Array;
    if (fileOrBuffer instanceof File) {
      buffer = await fileOrBuffer.arrayBuffer();
    } else {
      buffer = fileOrBuffer;
    }
    const doc = await carregarDocumento(buffer);
    const totalPaginas = Number(doc?._pdfInfo?.numPages ?? doc?.numPages ?? 0) || 0;
    if (totalPaginas <= 0) return null;
    const pageIndex = Math.max(1, Math.min(numeroPagina, totalPaginas));
    const page = await doc.getPage(pageIndex);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    await page.render({ canvasContext: ctx, viewport } as any).promise;
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) return resolve(null);
        const fileName = fileOrBuffer instanceof File ? fileOrBuffer.name.replace(/\.[^.]+$/, '') : 'pagina';
        const imageFile = new File([blob], `${fileName}.png`, { type: 'image/png' });
        resolve(imageFile);
      }, 'image/png');
    });
  } catch (err) {
    console.warn('[PdfTextExtractor] Falha ao renderizar PDF para imagem:', err);
    return null;
  }
};
