/*
  Extrator LLM (OpenAI GPT) de PDFs de cotação / nota fiscal.

  Pipeline:
   1. pdf-parse extrai o texto bruto.
   2. Mandamos o texto COMPLETO + um prompt estruturado para a API chat/completions
      do GPT, pedindo JSON puro com array de 6 campos.
   3. Fazemos parse + várias validações e retentativas (1x retry se JSON quebrado).
   4. Devolve [] em caso de falha (chamador cai no regex como fallback).

  Variáveis de ambiente lidas:
    - OPENAI_API_KEY     (obrigatória)
    - OPENAI_BASE_URL    (opcional, ex: OpenRouter / proxy compatível)
    - OPENAI_MODEL       (opcional, padrão = gpt-4o-mini-2024-07-18, ~ barato)
    - OPENAI_TEMPERATURE (opcional, padrão 0 — extração factual, não criativa)
    - LLM_PDF_MAX_CHARS  (opcional, padrão 12000 — chunk para não estourar janela)
*/

const pdfParse = require('pdf-parse');
const { OpenAI } = require('openai');

const NOME_CAMPOS = ['nomeProduto', 'fabricante', 'un', 'qtd', 'vlUnit', 'vlTot'];
const LABELS_PT = {
  nomeProduto: 'Nome do Produto',
  fabricante: 'Fabricante / Fornecedor / Marca',
  un: 'UN (Unidade de medida, ex: UN, PCT, CX, RL, FR, KG, MG, ML, KT, PT, KIT, FA, FD, JD)',
  qtd: 'Qtd (quantidade; STRING com o número tal como está no PDF, sem parseFloat)',
  vlUnit: 'Vl. Unit (valor unitário; STRING, aceitando 1.250,00 (BR) e 1250.00 (US))',
  vlTot: 'Vl. Tot (valor total do item; STRING, aceitando BR/US)',
};

const construirPrompt = (textoPdf) => `Você é um extrator perito em tabelas de PDFs de cotação/pré-venda de fornecedores brasileiros (CDH, Lab Bio, fornecedores clínicos).

Dado o TEXTO EXTRAÍDO DO PDF ABAIXO (texto é o output do pdf-parse, então tabelas podem estar coladas, quebradas, campos sem espaço — recupere o sentido humano):

====================== TEXTO PDF COMEÇA AQUI ======================
${textoPdf}
====================== TEXTO PDF TERMINA AQUI ======================

TAREFA OBRIGATÓRIA:
Extraia TODOS os itens de produto da tabela do PDF e me devolva EXCLUSIVAMENTE um JSON válido, sem nenhum texto antes/depois, sem blocos \`\`\`json, sem explicações.

FORMATO EXATO DO JSON (Array de objetos com 6 campos — todos do tipo STRING):
[
  {
    "nomeProduto": "String com nome completo do produto SEM códigos de referência/lote no início, SEM 'Lote(s): XYZ', SEM datas de validade",
    "fabricante": "String com a marca / fabricante / fornecedor (ex: CRALPLAST, NEVOA, IN VITRO DIAGNOSTICA LTDA, REVISA, NEWPROV, DIVERSOS, VYTTRA, SILAB, CRAL). Se vier código + fabricante colados (ex 30001CRAL, 10014IN VITRO DIAGNOSTICA LTDA), descarte o CÓDIGO e deixe só o nome do fabricante.",
    "un": "String com a UNIDADE de medida isolada. Apenas 1 sigla: UN / PCT / CX / RL / FR / KG / MG / ML / KT / PT / KIT / FA / FD / JD",
    "qtd": "String com a QUANTIDADE numérica tal como no PDF (ex: '50', '1', '15', '24'). NÃO use Number()/parseFloat.",
    "vlUnit": "String com VALOR UNITÁRIO no formato original BR ou US (ex: '1,4600', '19,5800', '139,6300', '230,0000'). NÃO converta para número.",
    "vlTot": "String com VALOR TOTAL do item (ex: '73,00', '19,58', '460,00'). NÃO converta para número."
  }
]

REGRAS CRÍTICAS:
1) Cada item da tabela do PDF deve virar 1 objeto. Não pule nenhum produto. Se você olhar no texto e existem 14 produtos, retorne 14 objetos no array.
2) Ignore TOTAL DA NOTA, Sub-total, Frete, Descontos globais — esses NÃO entram no array. Apenas produtos de linhas individuais da tabela.
3) NÃO invente valores. Se um campo estiver realmente faltando para um item, use string vazia '' no lugar — mas SEMPRE qtd/un/vlUnit/vlTot existem na tabela, leia corretamente.
4) qtd, vlUnit, vlTot = sempre STRING. Nunca tipo number.
5) Se houver duas referências para o mesmo fabricante (ex: nome 'ESPECULO... - CRALPLAST' e no final '30001CRAL'), use a versão por extenso do nome do fabricante, não a códig+fabrica colada.
6) Ignore '(N)' em parênteses (são qtd de embalagens, não a quantidade da coluna Qtd — a Qtd real é a que está colada na coluna Qtd da tabela, antes da unidade).
7) Campos 'nomeProduto' e 'fabricante' LIMPOS, sem lote/código/data.

Retorne APENAS o JSON.`;

const validarItem = (x) => {
  if (!x || typeof x !== 'object') return null;
  const out = {};
  for (const k of NOME_CAMPOS) {
    out[k] = x[k] === null || x[k] === undefined ? '' : String(x[k]);
  }
  if (!out.nomeProduto || out.nomeProduto.trim().length < 3) return null;
  if (!/^\d/.test(out.qtd || '')) return null;
  if (!/^[A-Za-z]{2,8}$/.test(out.un || '')) return null;
  if (!/^\d/.test(out.vlUnit || '')) return null;
  if (!/^\d/.test(out.vlTot || '')) return null;
  return out;
};

const extrairJsonDaResposta = (textoResposta) => {
  let t = String(textoResposta || '').trim();
  // caso mais comum: chat respondeu com ```json ... ```
  const mFence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (mFence) t = mFence[1].trim();
  // tenta achar primeiro [
  const idxAbre = t.indexOf('[');
  const idxFecha = t.lastIndexOf(']');
  if (idxAbre >= 0 && idxFecha > idxAbre) {
    t = t.slice(idxAbre, idxFecha + 1);
  }
  return JSON.parse(t);
};

const processarPdfComLlm = async (caminhoPdf, opts = {}) => {
  const apiKey = opts.apiKey || process.env.OPENAI_API_KEY || '';
  if (!apiKey) {
    console.warn('[LLM] OPENAI_API_KEY não configurada — retornando [] para cair no fallback regex.');
    return [];
  }

  const buffer = require('fs').readFileSync(caminhoPdf);
  const info = await pdfParse(buffer);
  const textoBruto = String(info.text || '').replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  const maxChars = Number(opts.maxChars || process.env.LLM_PDF_MAX_CHARS || 12000);
  const textoJanela = textoBruto.length > maxChars
    ? (textoBruto.slice(0, maxChars) + '\n...[TRUNCADO PARA CABER NA JANELA LLM]...')
    : textoBruto;

  const client = new OpenAI({
    apiKey,
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });

  const model = opts.model || process.env.OPENAI_MODEL || 'gpt-4o-mini-2024-07-18';
  const temperature = Number(opts.temperature ?? (process.env.OPENAI_TEMPERATURE ?? 0));

  let lastErr = null;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const resp = await client.chat.completions.create({
        model,
        temperature,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'Você é um extrator de dados de PDFs de cotação. Resposta SEMPRE com JSON. Nunca texto conversacional.',
          },
          { role: 'user', content: construirPrompt(textoJanela) },
        ],
      });
      const raw = (resp?.choices?.[0]?.message?.content || '').trim();
      if (!raw) { lastErr = new Error('Resposta LLM vazia'); continue; }
      const parsed = extrairJsonDaResposta(raw);
      const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.itens) ? parsed.itens : parsed?.items);
      if (!Array.isArray(arr)) { lastErr = new Error('LLM não retornou array'); continue; }
      const validos = arr.map(validarItem).filter(Boolean);
      if (validos.length === 0 && arr.length > 0) {
        console.warn('[LLM] Nenhum item passou na validação (tentativa %d). raw head=%s', tentativa + 1, raw.slice(0, 200));
        lastErr = new Error('Nenhum item passou na validação de campos');
        continue;
      }
      console.log('[LLM] Extraídos %d item(s) válidos (model=%s, tentativa=%d, promptChars=%d)',
        validos.length, model, tentativa + 1, textoJanela.length);
      return validos;
    } catch (e) {
      console.warn('[LLM] Erro na chamada (tentativa %d): %s', tentativa + 1, e?.message || String(e));
      lastErr = e;
    }
  }
  console.error('[LLM] Todas as tentativas falharam — retornando [] para fallback regex. Erro: %s', lastErr?.message || lastErr);
  return [];
};

const processarBufferComLlm = async (bufferPdf, opts = {}) => {
  const apiKey = opts.apiKey || process.env.OPENAI_API_KEY || '';
  if (!apiKey) return [];
  const tmpDir = require('os').tmpdir();
  const fs = require('fs');
  const path = require('path');
  const caminhoTmp = path.join(tmpDir, `llm-pdf-${Date.now()}-${Math.random().toString(36).slice(2,8)}.pdf`);
  fs.writeFileSync(caminhoTmp, bufferPdf);
  try {
    return await processarPdfComLlm(caminhoTmp, opts);
  } finally {
    try { fs.unlinkSync(caminhoTmp); } catch {}
  }
};

if (require.main === module) {
  (async () => {
    const caminho = process.argv[2];
    if (!caminho) { console.error('Uso: node extract-llm.js caminho/arquivo.pdf'); process.exit(1); }
    try { require('dotenv').config(); } catch {} // dotenv opcional; não precisamos instalar se não existir
    const arr = await processarPdfComLlm(caminho);
    console.log(JSON.stringify({ totalItens: arr.length, itens: arr }, null, 2));
  })().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = {
  LABELS_PT,
  validarItem,
  extrairJsonDaResposta,
  processarPdfComLlm,
  processarBufferComLlm,
};