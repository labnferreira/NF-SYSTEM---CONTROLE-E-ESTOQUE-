export type DadosEtiquetaLote = {
  unidadeNome: string;
  dataEnvio: string; // DD/MM/AAAA ou YYYY-MM-DD
  horaEnvio?: string; // HH:MM
  qtdAmostras: number;
  boxStatusEnvio: 'sent' | 'not_sent' | string;
  boxQuantity?: number;
  boxRefDates?: string[];
  loteId?: string;
  usuarioNome?: string;
  temperaturaEnvio?: string | null;
};

export const formatarDataEtiqueta = (isoOuBr: string): string => {
  const s = String(isoOuBr || '').trim();
  if (!s) {
    const hoje = new Date();
    return hoje.toLocaleDateString('pt-BR');
  }
  const matchIso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchIso) {
    return `${matchIso[3]}/${matchIso[2]}/${matchIso[1]}`;
  }
  return s;
};

export const formatarHoraEtiqueta = (hora?: string): string => {
  if (hora && hora.trim()) {
    const limpo = hora.trim();
    if (limpo.includes('T')) {
      const d = new Date(limpo);
      if (!isNaN(d.getTime())) {
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      }
    }
    return limpo.slice(0, 5);
  }
  const agora = new Date();
  const h = String(agora.getHours()).padStart(2, '0');
  const m = String(agora.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
};

const escapeHtml = (text: string): string => {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

export const gerarHtmlEtiquetaLote50x25 = (dados: DadosEtiquetaLote): string => {
  const unidade = escapeHtml((dados.unidadeNome || 'UNIDADE').toUpperCase());
  const dataFormatada = escapeHtml(formatarDataEtiqueta(dados.dataEnvio));
  const horaFormatada = escapeHtml(formatarHoraEtiqueta(dados.horaEnvio));
  const qtdAmostras = Math.max(0, Number(dados.qtdAmostras) || 0);
  const loteId = escapeHtml(dados.loteId || `LOTE-${dados.dataEnvio.replace(/\D/g, '')}`);

  const isEnviado = dados.boxStatusEnvio === 'sent';
  const qtdCaixas = Math.max(1, Number(dados.boxQuantity) || 1);

  let statusCaixaTexto = 'CAIXA: NÃO ENVIADO';
  let datasRefTexto = '';

  if (isEnviado) {
    statusCaixaTexto = `CAIXA: ENVIADO (${qtdCaixas} cx)`;
    if (Array.isArray(dados.boxRefDates) && dados.boxRefDates.length > 0) {
      const datasRef = dados.boxRefDates.map((d) => {
        const formatada = formatarDataEtiqueta(d);
        // Exibe no formato compacto DD/MM
        const partes = formatada.split('/');
        return partes.length >= 2 ? `${partes[0]}/${partes[1]}` : formatada;
      });
      datasRefTexto = `Ref: ${datasRef.join(', ')}`;
    }
  }

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Etiqueta 50x25 - Envio de Lote</title>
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
    .etiqueta-50x25 {
      width: 50mm;
      height: 25mm;
      padding: 1mm 1.8mm 0.8mm 1.8mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border: 1px dashed #b0b0b0;
      background: #ffffff;
      box-sizing: border-box;
    }
    @media print {
      body {
        margin: 0;
        padding: 0;
      }
      .etiqueta-50x25 {
        border: none;
      }
    }
    .linha-topo {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 0.5px solid #000000;
      padding-bottom: 0.4mm;
      gap: 1.5mm;
    }
    .unidade-nome {
      font-size: 6.2pt;
      font-weight: 800;
      text-transform: uppercase;
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      letter-spacing: -0.1px;
    }
    .data-envio {
      font-size: 5.8pt;
      font-weight: 700;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .linha-amostras {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 0.5mm;
    }
    .amostras-label {
      font-size: 6.8pt;
      font-weight: 800;
      letter-spacing: -0.1px;
    }
    .hora-envio {
      font-size: 6pt;
      font-weight: 700;
      color: #000000;
    }
    .linha-caixa {
      margin-top: 0.4mm;
    }
    .caixa-status {
      font-size: 6.2pt;
      font-weight: 800;
      display: flex;
      align-items: center;
      gap: 1mm;
      letter-spacing: -0.1px;
    }
    .caixa-status.enviado {
      color: #000000;
    }
    .caixa-status.nao-enviado {
      color: #000000;
    }
    .caixa-datas-ref {
      font-size: 5.5pt;
      font-weight: 600;
      display: block;
      margin-top: 0.2mm;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 46mm;
    }
    .linha-rodape {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 0.5px solid #000000;
      padding-top: 0.3mm;
      margin-top: auto;
      font-size: 4.8pt;
      font-weight: 700;
    }
    .lote-id {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 33mm;
      font-family: monospace;
      font-size: 4.8pt;
    }
  </style>
</head>
<body>
  <div class="etiqueta-50x25" id="etiqueta-conteudo">
    <div class="linha-topo">
      <span class="unidade-nome">${unidade}</span>
      <span class="data-envio">${dataFormatada}</span>
    </div>
    <div class="linha-amostras">
      <span class="amostras-label">AMOSTRAS: ${qtdAmostras} UN</span>
      <span class="hora-envio">${horaFormatada}</span>
    </div>
    <div class="linha-caixa">
      <div class="caixa-status ${isEnviado ? 'enviado' : 'nao-enviado'}">
        ${escapeHtml(statusCaixaTexto)}
      </div>
      ${datasRefTexto ? `<span class="caixa-datas-ref">${escapeHtml(datasRefTexto)}</span>` : ''}
    </div>
    <div class="linha-rodape">
      <span class="lote-id">${loteId}</span>
      <span>ENVIO DE LOTE</span>
    </div>
  </div>
</body>
</html>`;
};

export const imprimirEtiquetaLote50x25 = (dados: DadosEtiquetaLote): boolean => {
  if (typeof window === 'undefined') return false;

  const html = gerarHtmlEtiquetaLote50x25(dados);

  try {
    const iframeId = '__iframe_impressao_etiqueta_50x25__';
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
      const popup = window.open('', '_blank', 'width=320,height=240');
      if (popup) {
        popup.document.write(html);
        popup.document.close();
        popup.focus();
        setTimeout(() => {
          popup.print();
        }, 150);
        return true;
      }
      return false;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const win = iframe.contentWindow;
    if (win) {
      // Em ambiente de teste automatizado (jsdom), evita warning do jsdom
      if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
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
            // Ignora se não suportado
          }
        }
      }, 100);
      return true;
    }
  } catch (err) {
    console.warn('Erro ao disparar impressão térmica via iframe:', err);
    try {
      window.print();
      return true;
    } catch {
      return false;
    }
  }

  return false;
};
