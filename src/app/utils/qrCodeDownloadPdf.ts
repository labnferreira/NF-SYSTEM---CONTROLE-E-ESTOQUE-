import QRCode from 'qrcode';
import type { Equipamento, EquipamentosConfig } from '../types/equipamentos';
import { obterUrlBasePublica } from './etiquetaPatrimonioImpressao';

/**
 * Segredo estático padrão para assinatura de integridade dos links permanentes de download
 */
const SEGREDO_ASSINATURA = 'LAB_PATRIMONIO_SECURE_TOKEN_2026';

/**
 * Gera um hash determinístico e permanente para autorização de download do PDF da ficha técnica
 */
export function gerarTokenDownloadSeguro(patrimonio: string, id?: string, criadoEm?: string): string {
  const seed = `${patrimonio.trim().toUpperCase()}:${id || 'item'}:${criadoEm || '2026'}:${SEGREDO_ASSINATURA}`;
  let hash = 0x811c9dc5; // FNV-1a 32-bit offset basis
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  const part2 = seed.length.toString(16).padStart(4, '0');
  return `sec_${hex}${part2}`;
}

/**
 * Valida se um token de download é legítimo para o patrimônio
 */
export function validarTokenDownloadSeguro(
  patrimonio: string,
  tokenRecebido?: string | null,
  id?: string,
  criadoEm?: string,
): boolean {
  if (!tokenRecebido) return false;
  const esperado = gerarTokenDownloadSeguro(patrimonio, id, criadoEm);
  return tokenRecebido === esperado;
}

/**
 * Converte string UTF-8 para Base64 segura para URL
 */
function utf8ToBase64Url(str: string): string {
  try {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  } catch {
    return '';
  }
}

/**
 * Converte Base64 URL segura de volta para string UTF-8
 */
function base64UrlToUtf8(base64Url: string): string {
  try {
    let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

export type PayloadCompactoEquipamento = {
  p: string; // patrimonio
  d: string; // descricao
  c?: string; // categoria
  m?: string; // marca
  o?: string; // modelo
  s?: string; // numeroSerie
  r?: string; // responsavelNome
  l?: string; // local
  u?: string; // setor
  st?: string; // status
  e?: Record<string, string>; // especificacoes
  emp?: string; // empresaNome
  g?: string; // garantiaAte
  aq?: string; // dataAquisicao
};

/**
 * Compacta os dados essenciais de um equipamento para embutir diretamente na URL do QR Code
 */
export function compactarDadosEquipamento(
  eq?: Partial<Equipamento> | null,
  empresaNome?: string,
): string {
  if (!eq || !eq.patrimonio) return '';

  const local =
    eq.localTipo === 'unidade'
      ? eq.unidadeNome || 'Unidade'
      : (empresaNome || (eq as any).empresaNome || 'Matriz');

  const obj: PayloadCompactoEquipamento = {
    p: eq.patrimonio.trim().toUpperCase(),
    d: eq.descricao || 'Equipamento',
  };

  if (eq.categoria) obj.c = eq.categoria;
  if (eq.marca) obj.m = eq.marca;
  if (eq.modelo) obj.o = eq.modelo;
  if (eq.numeroSerie) obj.s = eq.numeroSerie;
  if (eq.responsavelNome) obj.r = eq.responsavelNome;
  if (local) obj.l = local;
  if (eq.setor) obj.u = eq.setor;
  if (eq.status) obj.st = eq.status;
  if (eq.especificacoes && Object.keys(eq.especificacoes).length > 0) {
    obj.e = eq.especificacoes;
  }
  if (empresaNome || (eq as any).empresaNome) {
    obj.emp = empresaNome || (eq as any).empresaNome;
  }
  if (eq.garantiaAte) obj.g = eq.garantiaAte;
  if (eq.dataAquisicao) obj.aq = eq.dataAquisicao;

  return utf8ToBase64Url(JSON.stringify(obj));
}

/**
 * Descompacta o payload embutido na URL do QR Code de volta para o objeto do equipamento
 */
export function descompactarDadosEquipamento(payload?: string | null): any | null {
  if (!payload || !payload.trim()) return null;
  try {
    const jsonStr = base64UrlToUtf8(payload.trim());
    if (!jsonStr) return null;
    const raw = JSON.parse(jsonStr) as PayloadCompactoEquipamento;
    if (!raw || !raw.p) return null;

    return {
      patrimonio: raw.p,
      descricao: raw.d || 'Equipamento',
      categoria: raw.c || 'outro',
      marca: raw.m,
      modelo: raw.o,
      numeroSerie: raw.s,
      responsavelNome: raw.r,
      local: raw.l || 'Matriz',
      setor: raw.u,
      status: raw.st || 'em_uso',
      especificacoes: raw.e || {},
      empresaNome: raw.emp || 'Laboratório / Matriz',
      garantiaAte: raw.g,
      dataAquisicao: raw.aq,
    };
  } catch (err) {
    console.warn('Erro ao descompactar payload do equipamento da URL:', err);
    return null;
  }
}

/**
 * Monta o link dinâmico, permanente e seguro para download direto do PDF da Ficha Técnica.
 * Se dados forem passados, embute o payload autónomo no parâmetro 'd' para funcionamento 100% garantido na Vercel e celular sem depender do banco.
 */
export function montarUrlDownloadDiretoPdf(
  patrimonio: string,
  urlConfig?: string,
  token?: string,
  dadosEquipamento?: Partial<Equipamento> | null,
  empresaNome?: string,
): string {
  const base = obterUrlBasePublica(urlConfig);
  const params = new URLSearchParams();
  if (token) params.set('token', token);

  const payloadCompacto = compactarDadosEquipamento(dadosEquipamento, empresaNome);
  if (payloadCompacto) {
    params.set('d', payloadCompacto);
  }

  const queryStr = params.toString() ? `?${params.toString()}` : '';
  return `${base}/download-ficha-tecnica/${encodeURIComponent(patrimonio.trim().toUpperCase())}${queryStr}`;
}

export type OpcoesQrCodeAltaResolucao = {
  largura?: number;
  margem?: number;
  nivelCorrecao?: 'L' | 'M' | 'Q' | 'H';
  corEscura?: string;
  corClara?: string;
};

/**
 * Gera o QR Code em formato Data URL PNG (alta resolução para download e impressão)
 */
export async function gerarQrCodeDownloadDataUrl(
  urlDownload: string,
  opcoes?: OpcoesQrCodeAltaResolucao,
): Promise<string> {
  try {
    return await QRCode.toDataURL(urlDownload, {
      margin: opcoes?.margem ?? 2,
      width: opcoes?.largura ?? 360,
      color: {
        dark: opcoes?.corEscura ?? '#000000',
        light: opcoes?.corClara ?? '#ffffff',
      },
      errorCorrectionLevel: opcoes?.nivelCorrecao ?? 'M',
    });
  } catch (err) {
    console.error('Erro ao gerar QR Code de download:', err);
    return '';
  }
}

/**
 * Gera o QR Code em formato string SVG vetorial pura (escala infinita para gráficas e carimbos)
 */
export async function gerarQrCodeDownloadSvg(
  urlDownload: string,
  opcoes?: OpcoesQrCodeAltaResolucao,
): Promise<string> {
  try {
    return await QRCode.toString(urlDownload, {
      type: 'svg',
      margin: opcoes?.margem ?? 2,
      width: opcoes?.largura ?? 400,
      color: {
        dark: opcoes?.corEscura ?? '#000000',
        light: opcoes?.corClara ?? '#ffffff',
      },
      errorCorrectionLevel: opcoes?.nivelCorrecao ?? 'M',
    });
  } catch (err) {
    console.error('Erro ao gerar SVG do QR Code:', err);
    return '';
  }
}

/**
 * Dispara o download da imagem do QR Code em alta resolução (PNG 1024x1024) para o computador
 */
export async function baixarImagemQrCodeAltaResolucao(
  patrimonio: string,
  urlDownload: string,
  formato: 'png' | 'svg' = 'png',
): Promise<void> {
  const nomeArquivo = `QRCode_Download_Ficha_${patrimonio.toUpperCase()}.${formato}`;

  if (formato === 'svg') {
    const svgStr = await gerarQrCodeDownloadSvg(urlDownload, { largura: 1024, nivelCorrecao: 'H' });
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const dataUrl = await gerarQrCodeDownloadDataUrl(urlDownload, {
    largura: 1024,
    margem: 3,
    nivelCorrecao: 'H',
  });
  if (!dataUrl) return;

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
