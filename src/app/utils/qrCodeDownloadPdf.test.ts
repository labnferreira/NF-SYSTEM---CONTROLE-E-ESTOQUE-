import { describe, expect, it } from 'vitest';
import {
  gerarTokenDownloadSeguro,
  validarTokenDownloadSeguro,
  montarUrlDownloadDiretoPdf,
  gerarQrCodeDownloadDataUrl,
  gerarQrCodeDownloadSvg,
} from './qrCodeDownloadPdf';

describe('Sistema de QR Code e Links de Download Direto de Fichas Técnicas (PDF)', () => {
  const patrimonio = '000001';
  const id = 'eq_123456';
  const criadoEm = '2026-10-14T10:00:00Z';

  it('gera token determinístico permanente para o patrimônio', () => {
    const token1 = gerarTokenDownloadSeguro(patrimonio, id, criadoEm);
    const token2 = gerarTokenDownloadSeguro(patrimonio, id, criadoEm);
    expect(token1).toBeDefined();
    expect(token1).toBe(token2);
    expect(token1.startsWith('sec_')).toBe(true);
  });

  it('valida token legítimo e rejeita tokens forjados ou nulos', () => {
    const tokenValido = gerarTokenDownloadSeguro(patrimonio, id, criadoEm);
    expect(validarTokenDownloadSeguro(patrimonio, tokenValido, id, criadoEm)).toBe(true);
    expect(validarTokenDownloadSeguro(patrimonio, 'token_invalido', id, criadoEm)).toBe(false);
    expect(validarTokenDownloadSeguro(patrimonio, null, id, criadoEm)).toBe(false);
    expect(validarTokenDownloadSeguro('OUTRO_PATRIMONIO', tokenValido, id, criadoEm)).toBe(false);
  });

  it('monta link dinâmico e seguro de download direto para o PDF da ficha técnica', () => {
    const token = gerarTokenDownloadSeguro(patrimonio, id, criadoEm);
    const url = montarUrlDownloadDiretoPdf(patrimonio, 'https://meu-laboratorio.com.br', token);

    expect(url).toBe(`https://meu-laboratorio.com.br/download-ficha-tecnica/000001?token=${token}`);
  });

  it('gera imagem PNG do QR Code em alta resolução (Data URL) codificando o link de download', async () => {
    const token = gerarTokenDownloadSeguro(patrimonio, id, criadoEm);
    const url = montarUrlDownloadDiretoPdf(patrimonio, 'http://localhost:5173', token);

    const dataUrl = await gerarQrCodeDownloadDataUrl(url, {
      largura: 512,
      margem: 2,
      nivelCorrecao: 'H',
    });

    expect(dataUrl).toBeDefined();
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(dataUrl.length).toBeGreaterThan(100);
  });

  it('gera imagem vetorial SVG do QR Code pronta para gráficas e impressão térmica', async () => {
    const token = gerarTokenDownloadSeguro(patrimonio, id, criadoEm);
    const url = montarUrlDownloadDiretoPdf(patrimonio, 'http://localhost:5173', token);

    const svg = await gerarQrCodeDownloadSvg(url, {
      largura: 400,
      margem: 2,
      nivelCorrecao: 'M',
    });

    expect(svg).toBeDefined();
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
  });
});
