import QRCode from 'qrcode';
import type { Equipamento, EquipamentosConfig } from '../types/equipamentos';

export type DadosEtiquetaPatrimonio = {
  patrimonio: string;
  descricao?: string;
  categoria?: string;
  logoDataUrl?: string;
  nomeEmpresa?: string;
  urlQrCode?: string;
};

const escapeHtml = (text: string): string =>
  String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

/**
 * Gera um Data URL PNG contendo o QR Code do link público de consulta do equipamento
 */
export const gerarQrCodeDataUrl = async (texto: string): Promise<string> => {
  try {
    return await QRCode.toDataURL(texto, {
      margin: 1,
      width: 160,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    });
  } catch (err) {
    console.error('Erro ao gerar QR Code:', err);
    return '';
  }
};

/**
 * Obtém a URL base pública (Vercel / Produção) para os links de QR Code das etiquetas
 */
export const obterUrlBasePublica = (urlConfig?: string): string => {
  // 1. Se informada explicitamente nas configurações do sistema
  if (urlConfig && urlConfig.trim()) {
    const limpa = urlConfig.trim().replace(/\/+$/, '');
    return limpa.startsWith('http') ? limpa : `https://${limpa}`;
  }

  // 2. Se informada via variável de ambiente (Vite / Vercel)
  const envUrl = (
    import.meta.env.VITE_PUBLIC_APP_URL ||
    import.meta.env.VITE_VERCEL_URL ||
    ''
  ).trim();
  if (envUrl) {
    const limpa = envUrl.replace(/\/+$/, '');
    return limpa.startsWith('http') ? limpa : `https://${limpa}`;
  }

  // 3. Se estiver rodando no navegador em domínio de produção (Vercel ou domínio próprio)
  if (typeof window !== 'undefined') {
    const { hostname, origin } = window.location;
    const isLocal =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.local');
    if (!isLocal && origin && origin !== 'null') {
      return origin.replace(/\/+$/, '');
    }
  }

  // 4. Fallback padrão quando rodando em ambiente local de desenvolvimento
  return 'https://trae-drp9pmul.vercel.app';
};

/**
 * Monta a URL de consulta pública para o QR Code (direcionando para a Vercel)
 */
export const obterUrlConsultaPublica = (patrimonio: string, urlConfig?: string): string => {
  const base = obterUrlBasePublica(urlConfig);
  return `${base}/consulta-equipamento/${encodeURIComponent(patrimonio)}`;
};

/**
 * Gera o documento HTML para impressão térmica da etiqueta 50x25 mm
 * Layout idêntico ao modelo fornecido:
 * - Lado esquerdo: Logo da matriz ou nome estilizado
 * - Lado direito: Rótulo "Patrimônio", imagem do QR Code centralizada e número do patrimônio
 */
export const gerarHtmlEtiquetaPatrimonio50x25 = (
  dados: DadosEtiquetaPatrimonio,
  qrCodeDataUrl: string,
): string => {
  const numPatrimonio = escapeHtml(dados.patrimonio || '000001');
  const nomeEmpresa = escapeHtml(dados.nomeEmpresa || 'SUA LOGO');

  const logoHtml = dados.logoDataUrl
    ? `<img src="${dados.logoDataUrl}" alt="Logo" class="logo-img" />`
    : `<div class="logo-placeholder">
        <div class="logo-icone">▶</div>
        <div class="logo-texto">${nomeEmpresa}</div>
       </div>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Etiqueta Patrimônio ${numPatrimonio}</title>
  <style>
    @page {
      size: 50mm 25mm;
      margin: 0;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      width: 50mm;
      height: 25mm;
      max-width: 50mm;
      max-height: 25mm;
      background: #ffffff;
      color: #000000;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      overflow: hidden;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .etiqueta-container {
      width: 50mm;
      height: 25mm;
      padding: 1.5mm 2.5mm;
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      border: 1px dashed #d4d4d8;
      background: #ffffff;
      border-radius: 2mm;
      box-sizing: border-box;
    }
    @media print {
      body {
        margin: 0;
        padding: 0;
      }
      .etiqueta-container {
        border: none;
        border-radius: 0;
      }
    }
    /* Coluna esquerda: Logo */
    .col-esquerda {
      width: 24mm;
      height: 21mm;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      padding-right: 1.5mm;
    }
    .logo-img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      filter: grayscale(100%) contrast(150%);
    }
    .logo-placeholder {
      display: flex;
      align-items: center;
      gap: 1.5mm;
    }
    .logo-icone {
      font-size: 14pt;
      font-weight: 900;
      color: #000000;
    }
    .logo-texto {
      font-size: 7.5pt;
      font-weight: 800;
      line-height: 1.1;
      text-transform: uppercase;
      letter-spacing: -0.2px;
      color: #000000;
      max-width: 18mm;
      word-break: break-word;
    }
    /* Coluna direita: Patrimônio + QR + Número */
    .col-direita {
      width: 20mm;
      height: 22mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      text-align: center;
    }
    .titulo-patrimonio {
      font-size: 6.8pt;
      font-weight: 700;
      letter-spacing: -0.1px;
      color: #000000;
      line-height: 1;
    }
    .qr-box {
      width: 14mm;
      height: 14mm;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-box img {
      width: 100%;
      height: 100%;
      image-rendering: pixelated;
    }
    .codigo-patrimonio {
      font-size: 7.5pt;
      font-weight: 800;
      letter-spacing: 0.5px;
      color: #000000;
      line-height: 1;
      font-family: monospace, Arial, sans-serif;
    }
  </style>
</head>
<body>
  <div class="etiqueta-container">
    <div class="col-esquerda">
      ${logoHtml}
    </div>
    <div class="col-direita">
      <div class="titulo-patrimonio">Patrimônio</div>
      <div class="qr-box">
        <img src="${qrCodeDataUrl}" alt="QR Code" />
      </div>
      <div class="codigo-patrimonio">${numPatrimonio}</div>
    </div>
  </div>
</body>
</html>`;
};

import { obterLogoMatrizSalvaLocal } from './matrizConfiguracoesApi';
import { getSession } from './session';

/**
 * Dispara a impressão térmica de 1 etiqueta via iframe invisível
 */
export const imprimirEtiquetaPatrimonio50x25 = async (
  equipamento: Pick<Equipamento, 'patrimonio' | 'descricao' | 'categoria'>,
  config?: EquipamentosConfig,
  matrizInfo?: { nome?: string; logoUrl?: string },
): Promise<boolean> => {
  if (typeof window === 'undefined') return false;

  const urlConsulta = obterUrlConsultaPublica(equipamento.patrimonio, config?.urlBasePublica);
  const qrCodeDataUrl = await gerarQrCodeDataUrl(urlConsulta);

  // Prioridade da Identificação Visual (herdada de /app/configuracoes):
  // 1. MatrizInfo (carregado diretamente de /app/configuracoes)
  // 2. Logo e nome da sessão (session.matrizLogoUrl, session.matrizNome)
  // 3. Logo salva localmente em /app/configuracoes (obterLogoMatrizSalvaLocal)
  // 4. Logo e nome em config
  const session = getSession();
  const logoEfetiva =
    matrizInfo?.logoUrl ||
    session?.matrizLogoUrl ||
    obterLogoMatrizSalvaLocal() ||
    config?.logoDataUrl ||
    '';

  const nomeEfetivo =
    matrizInfo?.nome ||
    session?.matrizNome ||
    config?.nomeEmpresa ||
    'MATRIZ';

  const dados: DadosEtiquetaPatrimonio = {
    patrimonio: equipamento.patrimonio,
    descricao: equipamento.descricao,
    categoria: equipamento.categoria,
    logoDataUrl: logoEfetiva,
    nomeEmpresa: nomeEfetivo,
    urlQrCode: urlConsulta,
  };

  const html = gerarHtmlEtiquetaPatrimonio50x25(dados, qrCodeDataUrl);

  try {
    const iframeId = '__iframe_impressao_etiqueta_patrimonio_50x25__';
    let iframe = document.getElementById(iframeId) as HTMLIFrameElement | null;

    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = iframeId;
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
      document.body.appendChild(iframe);
    }

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc) {
      const popup = window.open('', '_blank', 'width=360,height=260');
      if (popup) {
        popup.document.write(html);
        popup.document.close();
        popup.focus();
        setTimeout(() => popup.print(), 150);
        return true;
      }
      return false;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const win = iframe.contentWindow;
    if (win) {
      if (typeof process !== 'undefined' && (process as any).env?.NODE_ENV === 'test') {
        return true;
      }

      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          try {
            window.print();
          } catch {
            // Ignora erro de print
          }
        }
      }, 100);
      return true;
    }
  } catch (err) {
    console.warn('Falha na impressão via iframe:', err);
    try {
      window.print();
      return true;
    } catch {
      return false;
    }
  }

  return false;
};
