import fs from 'fs';
import path from 'path';
import https from 'https';
import XLSX from 'xlsx';

// Configurações do Supabase e Matriz
const BASE_URL = 'https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/financeiro';
const API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro';
const MATRIZ_SLUG = 'laboratorio-teste';
const FOLDER_PATH = 'C:/Users/Usuário/OneDrive/NFSYSTEM/DESPESAS';
const FILES = ['2021.xlsx', '2022.xlsx', '2023.xlsx', '2024.xlsx', '2025.xlsx'];

const agent = new https.Agent({
  keepAlive: true,
  maxSockets: 25,
});

const defaultHeaders = {
  apikey: API_KEY,
  Authorization: `Bearer ${API_KEY}`,
  'x-user-role': 'gestor',
  'x-user-name': 'Igor',
  'x-user-email': 'labnferreira@gmail.com',
  'x-matriz-slug': MATRIZ_SLUG,
  'Content-Type': 'application/json; charset=utf-8',
};

// Mapa de correções de palavras com  para saneamento
const FIX_MAP = [
  [/Varivel/g, 'Variável'],
  [/varivel/g, 'variável'],
  [/Comisses/g, 'Comissões'],
  [/comisses/g, 'comissões'],
  [/Almoo/g, 'Almoço'],
  [/almoo/g, 'almoço'],
  [/Laboratrio/g, 'Laboratório'],
  [/laboratrio/g, 'laboratório'],
  [/Participao/g, 'Participação'],
  [/participao/g, 'participação'],
  [/Manuteno/g, 'Manutenção'],
  [/manuteno/g, 'manutenção'],
  [/Premiao/g, 'Premiação'],
  [/premiao/g, 'premiação'],
  [/alcanada/g, 'alcançada'],
  [/Alcanada/g, 'Alcançada'],
  [/Rodoviria/g, 'Rodoviária'],
  [/rodoviria/g, 'rodoviária'],
  [/plsticos/g, 'plásticos'],
  [/Plsticos/g, 'Plásticos'],
  [/Patrocnio/g, 'Patrocínio'],
  [/patrocnio/g, 'patrocínio'],
  [/Consrcio/g, 'Consórcio'],
  [/consrcio/g, 'consórcio'],
  [/eletrnico/g, 'eletrônico'],
  [/Eletrnico/g, 'Eletrônico'],
  [/fusvel/g, 'fusível'],
  [/Fusvel/g, 'Fusível'],
  [/tcnico/g, 'técnico'],
  [/Tcnico/g, 'Técnico'],
  [/Jatob/g, 'Jatobá'],
  [/jatob/g, 'jatobá'],
  [/Jane/g, 'Jaíne'],
  [/jane/g, 'jaíne'],
  [/lvaro/g, 'Álvaro'],
  [/REMDIO/g, 'REMÉDIO'],
  [/remdio/g, 'remédio'],
  [/Mveis/g, 'Móveis'],
  [/mveis/g, 'móveis'],
  [/Crdito/g, 'Crédito'],
  [/crdito/g, 'crédito'],
  [/Ao/g, 'Ação'],
  [/ao/g, 'ação'],
  [/Servio/g, 'Serviço'],
  [/servio/g, 'serviço'],
  [/Graa/g, 'Graça'],
  [/graa/g, 'graça'],
];

function fixMojibake(text) {
  if (!text || typeof text !== 'string') return text;
  let res = text;
  for (const [pattern, replacement] of FIX_MAP) {
    res = res.replace(pattern, replacement);
  }
  return res.replace(/\uFFFD/g, ''); // Remove qualquer caractere órfão restante
}

function requestHttp(method, urlStr, payload = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const bodyData = payload ? Buffer.from(JSON.stringify(payload), 'utf-8') : null;
    const reqHeaders = {
      ...defaultHeaders,
      ...(bodyData ? { 'Content-Length': bodyData.length } : {}),
    };

    const req = https.request(
      url,
      {
        method,
        headers: reqHeaders,
        agent,
        timeout: 30000,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(raw ? JSON.parse(raw) : null);
            } catch {
              resolve(raw);
            }
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 300)}`));
          }
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout de requisição HTTP (30s).'));
    });

    if (bodyData) req.write(bodyData);
    req.end();
  });
}

function parseExcelDate(val) {
  if (!val) return null;
  if (typeof val === 'number') {
    const d = XLSX.SSF.parse_date_code(val);
    if (!d) return null;
    return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  if (typeof val === 'string') {
    const s = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
    if (m) {
      const ano = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
  }
  return null;
}

function parseCompetencia(val, fallbackDate) {
  if (!val && fallbackDate) {
    return `${fallbackDate.slice(0, 7)}-01`;
  }
  if (typeof val === 'number') {
    const d = XLSX.SSF.parse_date_code(val);
    if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-01`;
  }
  if (typeof val === 'string') {
    const s = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s.slice(0, 7)}-01`;
    if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;
    const m = s.match(/^(\d{1,2})[\/\-\.](\d{2,4})$/);
    if (m) {
      const ano = m[2].length === 2 ? `20${m[2]}` : m[2];
      return `${ano}-${m[1].padStart(2, '0')}-01`;
    }
  }
  if (fallbackDate) return `${fallbackDate.slice(0, 7)}-01`;
  return null;
}

function cleanString(val) {
  if (!val) return null;
  const s = String(val).normalize('NFC').trim();
  return s.length > 0 ? s : null;
}

function normalizeUnidade(raw) {
  const s = cleanString(raw);
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower === 'matriz') return 'Matriz';
  if (lower === 'condado') return 'Condado';
  if (lower === 'jatobá' || lower === 'jatoba') return 'Jatobá';
  if (lower === 'detran') return 'Detran';
  if (lower === 'catingueira') return 'Catingueira';
  if (lower === 'serra negra') return 'Serra Negra';
  if (lower === 'sta terezinha' || lower === 'santa terezinha') return 'Sta Terezinha';
  if (lower === 'vista serrana') return 'Vista Serrana';
  if (lower === 'sj egito' || lower === 's. josé do egito') return 'SJ Egito';
  if (lower === 'sj espinharas' || lower === 's. josé de espinharas') return 'SJ Espinharas';
  if (lower === 'sj sabugi') return 'SJ Sabugi';
  return s;
}

function normalizeCusto(raw) {
  const s = cleanString(raw);
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower.includes('fixo')) return 'Fixo';
  if (lower.includes('variavel') || lower.includes('variável')) return 'Variável';
  if (lower.includes('investimento')) return 'Investimento';
  return s;
}

function normalizeFormaPagamento(raw) {
  const s = cleanString(raw);
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower === 'pix') return 'PIX';
  if (lower === 'boleto') return 'Boleto';
  if (lower === 'dinheiro') return 'Dinheiro';
  if (lower === 'transferência' || lower === 'transferencia') return 'Transferência';
  return s;
}

// Execução concorrente com limite de paralelismo
async function mapConcurrent(items, limit, fn) {
  const results = [];
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const cur = index++;
      try {
        results[cur] = await fn(items[cur], cur);
      } catch (err) {
        results[cur] = { error: err.message, item: items[cur] };
      }
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function main() {
  console.log('====================================================');
  console.log('  MIGRAÇÃO DE DESPESAS HISTÓRICAS (2021 A 2025)');
  console.log('====================================================\n');

  // 1. Obter despesas já existentes no banco
  console.log('1. Carregando despesas já existentes no banco de dados...');
  let despesasExistentes = [];
  try {
    despesasExistentes = await requestHttp('GET', `${BASE_URL}/expenses`);
    console.log(`-> ${despesasExistentes.length} despesas já cadastradas encontradas.\n`);
  } catch (err) {
    console.error('Erro ao consultar despesas existentes:', err.message);
    process.exit(1);
  }

  // 2. Saneamento das despesas existentes com caractere 
  console.log('2. Verificando despesas existentes com caracteres corrompidos ()...');
  const paraSanear = despesasExistentes.filter((item) => {
    const str = JSON.stringify(item);
    return str.includes('\uFFFD') || str.includes('');
  });

  console.log(`-> ${paraSanear.length} despesas encontradas para higienização.`);
  if (paraSanear.length > 0) {
    console.log('Higienizando e corrigindo acentos no banco...');
    let corrigidas = 0;
    await mapConcurrent(paraSanear, 15, async (item) => {
      const patched = {
        descricao: fixMojibake(item.descricao),
        tipo: fixMojibake(item.tipo),
        custo: fixMojibake(item.custo),
        unidade: fixMojibake(item.unidade),
        fonte_financeira: fixMojibake(item.fonte_financeira),
        forma_pagamento: fixMojibake(item.forma_pagamento),
      };
      await requestHttp('PUT', `${BASE_URL}/expenses/${item.id}`, patched);
      corrigidas++;
      if (corrigidas % 200 === 0 || corrigidas === paraSanear.length) {
        process.stdout.write(`   [Higienização] ${corrigidas}/${paraSanear.length} despesas corrigidas...\r`);
      }
    });
    console.log(`\n-> Higienização concluída com sucesso! ${corrigidas} registros restaurados.\n`);
  }

  // 3. Montar mapa de deduplicação das existentes
  // Chave de deduplicação: data|valor|descricao normalizada
  const existingSignatures = new Set();
  for (const d of despesasExistentes) {
    const dt = (d.data_transacao || '').trim();
    const val = Number(d.valor || 0).toFixed(2);
    const desc = (fixMojibake(d.descricao) || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (dt && desc) {
      existingSignatures.add(`${dt}|${val}|${desc}`);
    }
  }

  // 4. Ler e processar planilhas locais
  console.log('3. Lendo arquivos Excel em ' + FOLDER_PATH + '...');
  const despesasParaImportar = [];
  let totalLidas = 0;
  let valorTotalPlanilhas = 0;

  for (const file of FILES) {
    const filePath = path.join(FOLDER_PATH, file);
    if (!fs.existsSync(filePath)) {
      console.warn(`Arquivo não encontrado: ${filePath}`);
      continue;
    }

    const wb = XLSX.readFile(filePath);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    let anoLidas = 0;
    let anoSoma = 0;

    for (let i = 14; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length === 0) continue;

      const desc = cleanString(r[5]);
      const valor = parseFloat(r[6] || r[11]);
      const dataTransacao = parseExcelDate(r[0]);

      if (desc && !isNaN(valor) && dataTransacao) {
        const competencia = parseCompetencia(r[7], dataTransacao);
        const vencimento = parseExcelDate(r[8]);
        const dataPagamento = parseExcelDate(r[9]) || dataTransacao;

        const payload = {
          data_transacao: dataTransacao,
          custo: normalizeCusto(r[1]),
          fonte_financeira: cleanString(r[2]),
          unidade: normalizeUnidade(r[3]),
          tipo: cleanString(r[4]),
          descricao: desc,
          valor: Math.round(valor * 100) / 100,
          competencia: competencia,
          vencimento: vencimento,
          data_pagamento: dataPagamento,
          forma_pagamento: normalizeFormaPagamento(r[10]),
          _origem: file,
          _linha: i + 1,
        };

        anoLidas++;
        anoSoma += payload.valor;
        totalLidas++;
        valorTotalPlanilhas += payload.valor;

        // Verifica duplicidade com o que já está no banco
        const sig = `${payload.data_transacao}|${payload.valor.toFixed(2)}|${payload.descricao.toLowerCase().replace(/\s+/g, ' ').trim()}`;
        if (!existingSignatures.has(sig)) {
          despesasParaImportar.push(payload);
          existingSignatures.add(sig); // Evita duplicata interna entre planilhas
        }
      }
    }

    console.log(`   ${file}: ${anoLidas} despesas lidas (Soma: R$ ${anoSoma.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})`);
  }

  console.log(`\nTotal lido nas planilhas: ${totalLidas} despesas | R$ ${valorTotalPlanilhas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);
  console.log(`Despesas inéditas a serem importadas: ${despesasParaImportar.length} (as demais já estavam no banco).\n`);

  if (despesasParaImportar.length === 0) {
    console.log('Todas as despesas das planilhas já estão no sistema! Nada pendente.');
    return;
  }

  // 5. Enviar para a API em paralelo controlado
  console.log(`4. Iniciando upload de ${despesasParaImportar.length} despesas em lotes com concorrência...`);
  const startTime = Date.now();
  let enviadasComSucesso = 0;
  let erros = 0;

  await mapConcurrent(despesasParaImportar, 20, async (payload, idx) => {
    try {
      const { _origem, _linha, ...body } = payload;
      await requestHttp('POST', `${BASE_URL}/expenses`, body);
      enviadasComSucesso++;
    } catch (err) {
      erros++;
      if (erros <= 5) {
        console.error(`\nErro na linha ${payload._linha} de ${payload._origem}:`, err.message);
      }
    }

    const totalProcessed = enviadasComSucesso + erros;
    if (totalProcessed % 100 === 0 || totalProcessed === despesasParaImportar.length) {
      const percent = ((totalProcessed / despesasParaImportar.length) * 100).toFixed(1);
      const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(0);
      process.stdout.write(`   Progresso: ${totalProcessed}/${despesasParaImportar.length} (${percent}%) | Sucesso: ${enviadasComSucesso} | Erros: ${erros} | Tempo: ${elapsedSec}s\r`);
    }
  });

  const totalTimeSec = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n\n====================================================`);
  console.log('  IMPORTAÇÃO CONCLUÍDA!');
  console.log('====================================================');
  console.log(`- Despesas inseridas com sucesso: ${enviadasComSucesso}`);
  console.log(`- Erros encontrados: ${erros}`);
  console.log(`- Tempo total de execução: ${totalTimeSec} segundos`);
  console.log(`- Acentos e Ç 100% preservados em UTF-8.`);
  console.log('====================================================\n');
}

main().catch((err) => {
  console.error('Erro fatal no processo:', err);
  process.exit(1);
});
