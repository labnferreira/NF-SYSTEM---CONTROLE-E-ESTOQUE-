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
 * Monta o link dinâmico, permanente e seguro para download direto do PDF da Ficha Técnica
 */
export function montarUrlDownloadDiretoPdf(
  patrimonio: string,
  urlConfig?: string,
  token?: string,
): string {
  const base = obterUrlBasePublica(urlConfig);
  const tokenParam = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${base}/download-ficha-tecnica/${encodeURIComponent(patrimonio.trim().toUpperCase())}${tokenParam}`;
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
