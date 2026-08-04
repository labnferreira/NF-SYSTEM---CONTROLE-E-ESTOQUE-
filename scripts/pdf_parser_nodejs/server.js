/*
  Servidor LOCAL (apenas para uso em conjunto com npm run dev do Vite)
  - Escuta em http://127.0.0.1:5001
  - GET  /health     => { ok:true, service:"pdf-parser-nodejs" }
  - POST /pdf/parse  => multipart/form-data, campo "pdf" = arquivo binário
                         resposta JSON { ok:true, provider:"pdf-parse+docx",
                                           itens:[{nomeProduto,fabricante,qtd,un,vlUnit,vlTot}] }

  NÃO USAR EM PRODUÇÃO: a whitelist de CORS abaixo aceita qualquer origem
  localhost (5173..5180) e o hostname de rede local — é só para a sua
  máquina / rede de testes.
*/

const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { IncomingForm } = require('formidable');
const { processarPdf } = require('./extract.js');
const { processarPdfComLlm, processarBufferComLlm } = require('./extract-llm.js');

const PORTA = Number(process.env.PORT || 5001);
const HOST = '0.0.0.0';

const origensPermitidas = [
  /^http:\/\/localhost:\d+$/,
  /^http:\/\/127\.0\.0\.1:\d+$/,
  /^http:\/\/0\.0\.0\.0:\d+$/,
  /\.local(:\d+)?$/,
];

const origemPermitida = (origin = '') => {
  if (!origin) return true;
  return origensPermitidas.some((rx) => rx.test(origin));
};

const responderJson = (res, status, payload) => {
  const body = JSON.stringify(payload);
  const origin = res.req.headers.origin || '';
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
  };
  if (origemPermitida(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept, Origin, X-Requested-With';
  }
  res.writeHead(status, headers);
  res.end(body);
};

const responderTexto = (res, status, texto) => {
  const body = String(texto);
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Access-Control-Allow-Origin': res.req.headers.origin || '*',
  });
  res.end(body);
};

const server = http.createServer(async (req, res) => {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    const origin = req.headers.origin || '';
    if (origemPermitida(origin)) {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': origin,
        'Vary': 'Origin',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept, Origin, X-Requested-With',
        'Access-Control-Max-Age': '86400',
      });
      return res.end();
    }
    return responderJson(res, 403, { ok: false, error: 'CORS bloqueado para origem não-local' });
  }

  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return responderJson(res, 200, {
      ok: true,
      service: 'pdf-parser-nodejs',
      uptimeMs: process.uptime() * 1000 | 0,
      porta: PORTA,
    });
  }

  if (req.method === 'POST' && url.pathname === '/pdf/parse') {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-parser-'));

    const form = new IncomingForm({
      uploadDir: tmpDir,
      keepExtensions: true,
      maxFileSize: 100 * 1024 * 1024, // 100 MB
      allowEmptyFiles: false,
    });

    let arquivosRecebidos = [];
    try {
      const [_fields, files] = await form.parse(req);
      const lista = Array.isArray(files.pdf) ? files.pdf : [files.pdf].filter(Boolean);
      if (lista.length === 0) {
        return responderJson(res, 400, {
          ok: false,
          error: 'Nenhum arquivo enviado. Envie o PDF via campo multipart "pdf".',
        });
      }
      arquivosRecebidos = lista.map((f) => ({
        caminho: f.filepath,
        nomeOriginal: f.originalFilename || 'arquivo.pdf',
      }));
    } catch (errParsing) {
      console.error('[SERVER /pdf/parse] Erro ao receber upload:', errParsing);
      return responderJson(res, 400, {
        ok: false,
        error: 'Erro no upload multipart/form-data: ' + errParsing.message,
      });
    }

    const { caminho, nomeOriginal } = arquivosRecebidos[0];
    try {
      console.log(`\n[SERVER /pdf/parse] Processando: ${nomeOriginal} (${caminho})`);

      // Orquestração: tenta LLM PRIMEIRO (se chave configurada e modo=llm).
      // Se o query param ?fallback=regex ou LLM retornar [], cai no parser de regex.
      const querLlm = String(url.searchParams.get('engine') || url.searchParams.get('modo') || 'auto').toLowerCase();
      const usarLlm = (querLlm === 'llm' || querLlm === 'auto' || querLlm === 'gpt' || querLlm === 'ia' || querLlm === 'ai')
        && Boolean(process.env.OPENAI_API_KEY || '').trim();
      let itens = [];
      let provider = '';

      if (usarLlm) {
        itens = await processarPdfComLlm(caminho);
        provider = `openai-gpt (${process.env.OPENAI_MODEL || 'gpt-4o-mini'}) + pdf-parse`;
      }
      if (itens.length === 0) {
        console.log('[SERVER] LLM vazio/indisponível → fallback para regex trás→frente.');
        itens = await processarPdf(caminho);
        provider = `pdf-parse+docx (regex de trás pra frente)${usarLlm ? ' [após fallback do LLM]' : ''}`;
      }

      return responderJson(res, 200, {
        ok: true,
        provider,
        arquivo: nomeOriginal,
        totalItens: itens.length,
        itens,
      });
    } catch (errProcessamento) {
      console.error('[SERVER /pdf/parse] Falha no processamento:', errProcessamento);
      return responderJson(res, 500, {
        ok: false,
        error: String(errProcessamento && errProcessamento.message ? errProcessamento.message : errProcessamento),
        stack: process.env.NODE_ENV === 'development' ? String(errProcessamento.stack || '') : undefined,
      });
    } finally {
      for (const a of arquivosRecebidos) {
        try { if (fs.existsSync(a.caminho)) fs.unlinkSync(a.caminho); } catch {}
      }
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }

  if (req.method === 'POST' && url.pathname === '/pdf/parse-llm') {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-parser-llm-'));
    const form = new IncomingForm({
      uploadDir: tmpDir, keepExtensions: true, maxFileSize: 100 * 1024 * 1024, allowEmptyFiles: false,
    });
    let arquivosRecebidos = [];
    try {
      const [_fields, files] = await form.parse(req);
      const lista = Array.isArray(files.pdf) ? files.pdf : [files.pdf].filter(Boolean);
      if (lista.length === 0) {
        return responderJson(res, 400, {
          ok: false, error: 'Nenhum arquivo enviado. Envie o PDF via campo multipart "pdf".',
        });
      }
      arquivosRecebidos = lista.map((f) => ({
        caminho: f.filepath,
        nomeOriginal: f.originalFilename || 'arquivo.pdf',
      }));
    } catch (e) {
      return responderJson(res, 400, { ok: false, error: 'Erro multipart: ' + e.message });
    }
    const { caminho, nomeOriginal } = arquivosRecebidos[0];
    try {
      console.log(`\n[SERVER /pdf/parse-llm] Processando: ${nomeOriginal}`);
      const itens = await processarPdfComLlm(caminho);
      return responderJson(res, 200, {
        ok: true,
        provider: `openai-gpt (${process.env.OPENAI_MODEL || 'gpt-4o-mini'}) + pdf-parse`,
        arquivo: nomeOriginal,
        totalItens: itens.length,
        itens,
      });
    } catch (e) {
      return responderJson(res, 500, { ok: false, error: String(e.message || e) });
    } finally {
      for (const a of arquivosRecebidos) try { fs.unlinkSync(a.caminho); } catch {}
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }

  // Qualquer outra rota
  responderTexto(res, 404, [
    'pdf-parser-nodejs — rotas disponíveis:',
    '  GET  /health',
    '  POST /pdf/parse   multipart/form-data, campo "pdf"',
    '',
  ].join('\n'));
});

server.on('clientError', (err, socket) => {
  try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch {}
});

server.listen(PORTA, HOST, () => {
  console.log(`\n🎉 pdf-parser-nodejs ouvindo em http://127.0.0.1:${PORTA} (host=${HOST})`);
  console.log(`   - GET  http://127.0.0.1:${PORTA}/health`);
  console.log(`   - POST http://127.0.0.1:${PORTA}/pdf/parse  (multipart campo=pdf)`);
  console.log(`   (use Ctrl+C para parar)\n`);
});
