import { describe, expect, it } from 'vitest';
import {
  gerarTokenDownloadSeguro,
  validarTokenDownloadSeguro,
  montarUrlDownloadDiretoPdf,
  gerarQrCodeDownloadDataUrl,
  gerarQrCodeDownloadSvg,
  compactarDadosEquipamento,
  descompactarDadosEquipamento,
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

  it('compacta e descompacta payload autónomo do equipamento com integridade total', () => {
    const original = {
      patrimonio: 'NF-000001',
      descricao: 'Impressora Epson L3250',
      categoria: 'impressora',
      marca: 'Epson',
      modelo: 'EcoTank L3250',
      numeroSerie: 'EPSON998877',
      responsavelNome: 'Dra. Ana Silva',
      localTipo: 'matriz' as const,
      setor: 'Atendimento',
      status: 'em_uso' as const,
      especificacoes: {
        Tipo: 'Tanque de Tinta',
        Conectividade: 'Wi-Fi / USB',
      },
    };

    const payload = compactarDadosEquipamento(original, 'Laboratório Central');
    expect(payload).toBeDefined();
    expect(payload.length).toBeGreaterThan(20);

    const restaurado = descompactarDadosEquipamento(payload);
    expect(restaurado).toBeDefined();
    expect(restaurado?.patrimonio).toBe('NF-000001');
    expect(restaurado?.descricao).toBe('Impressora Epson L3250');
    expect(restaurado?.marca).toBe('Epson');
    expect(restaurado?.modelo).toBe('EcoTank L3250');
    expect(restaurado?.responsavelNome).toBe('Dra. Ana Silva');
    expect(restaurado?.local).toBe('Laboratório Central');
    expect(restaurado?.especificacoes?.Tipo).toBe('Tanque de Tinta');
  });

  it('monta URL completa com payload autónomo para funcionamento infalível na Vercel e mobile', () => {
    const original = {
      patrimonio: 'NF-000001',
      descricao: 'Impressora Epson',
    };
    const token = gerarTokenDownloadSeguro('NF-000001', id, criadoEm);
    const url = montarUrlDownloadDiretoPdf(
      'NF-000001',
      'https://nf-system-controle-e-estoque-git.vercel.app',
      token,
      original,
      'Matriz Lab',
    );

    expect(url).toContain('https://nf-system-controle-e-estoque-git.vercel.app/download-ficha-tecnica/NF-000001');
    expect(url).toContain('token=sec_');
    expect(url).toContain('d=');
  });
});
