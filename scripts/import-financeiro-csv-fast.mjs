import { execFileSync } from 'node:child_process';

const DEFAULT_PROJECT_ID = 'sqeeplhawcucvtyjrdew';
const DEFAULT_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro';

const getArg = (name, fallback = '') => {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1 || index === process.argv.length - 1) return fallback;
  return process.argv[index + 1];
};

const csvPath = getArg('csv');
const matrizSlug = getArg('matriz-slug');
const matrizCodigo = getArg('matriz-codigo');
const projectId = getArg('project-id', DEFAULT_PROJECT_ID);
const anonKey = getArg('anon-key', DEFAULT_ANON_KEY);
const concurrency = Number(getArg('concurrency', '12')) || 12;

if (!csvPath || !matrizSlug || !matrizCodigo) {
  console.error('Uso: node scripts/import-financeiro-csv-fast.mjs --csv <arquivo> --matriz-slug <slug> --matriz-codigo <codigo> [--concurrency 12]');
  process.exit(1);
}

const baseUrl = `https://${projectId}.supabase.co/functions/v1/make-server-6f68749b/financeiro`;
const headers = {
  Authorization: `Bearer ${anonKey}`,
  'x-user-role': 'gestor',
  'x-matriz-slug': matrizSlug,
  'x-matriz-codigo': matrizCodigo,
};

const normalizeIsoDate = (value) => {
  const text = String(value || '').trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)) {
    const [day, month, year] = text.split('/');
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}$/.test(text)) return `${text}-01`;
  return null;
};

const normalizeCompetencia = (value, fallbackDate) => {
  const text = String(value || '').trim();
  if (!text) return fallbackDate?.slice(0, 7) ? `${fallbackDate.slice(0, 7)}-01` : null;
  if (/^\d{4}-\d{2}(?:-\d{2})?$/.test(text)) return `${text.slice(0, 7)}-01`;

  const monthMap = {
    jan: '01',
    fev: '02',
    mar: '03',
    abr: '04',
    mai: '05',
    jun: '06',
    jul: '07',
    ago: '08',
    set: '09',
    out: '10',
    nov: '11',
    dez: '12',
  };
  const match = text.match(/^([A-Za-z]{3})\/(\d{2})$/);
  if (match) {
    const month = monthMap[match[1].toLowerCase()];
    if (month) return `20${match[2]}-${month}-01`;
  }
  return null;
};

const normalizeNumber = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  let normalized = raw;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replaceAll('.', '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  }
  const number = Number(normalized);
  if (Number.isNaN(number)) {
    throw new Error(`Valor numerico invalido: ${value}`);
  }
  return number;
};

const normalizeText = (value) => {
  const text = String(value || '').trim();
  return text || null;
};

const readCsvRows = () => {
  const command =
    "$rows = Import-Csv -LiteralPath '" +
    csvPath.replace(/'/g, "''") +
    "'; $rows | ConvertTo-Json -Depth 4 -Compress";
  const stdout = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
    { encoding: 'utf8', maxBuffer: 1024 * 1024 * 32 },
  );
  const parsed = JSON.parse(stdout);
  return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
};

const request = async (method, path, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${method} ${path} -> ${response.status}: ${text}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
};

const runWithConcurrency = async (items, limit, worker) => {
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length || 1) }, async () => {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) return;
      await worker(items[current], current);
    }
  });
  await Promise.all(workers);
};

const main = async () => {
  const rows = readCsvRows();
  if (!rows.length) {
    throw new Error('Nenhuma linha encontrada no CSV.');
  }

  const existing = await request('GET', '/expenses');
  const existingItems = Array.isArray(existing) ? existing : [];
  console.log(`Removendo ${existingItems.length} despesa(s) atual(is) da matriz ${matrizCodigo}...`);

  let deleted = 0;
  await runWithConcurrency(existingItems, concurrency, async (item) => {
    await request('DELETE', `/expenses/${item.id}`);
    deleted += 1;
    if (deleted % 100 === 0 || deleted === existingItems.length) {
      console.log(`Excluidas ${deleted}/${existingItems.length}`);
    }
  });

  console.log(`Importando ${rows.length} despesa(s) com concorrencia ${concurrency}...`);
  let imported = 0;
  const errors = [];

  await runWithConcurrency(rows, concurrency, async (row, index) => {
    try {
      const dataTransacao = normalizeIsoDate(row.data_transacao);
      const payload = {
        data_transacao: dataTransacao,
        custo: normalizeText(row.custo),
        fonte_financeira: normalizeText(row.fonte_financeira),
        unidade: normalizeText(row.unidade),
        tipo: normalizeText(row.tipo),
        descricao: normalizeText(row.descricao),
        valor: normalizeNumber(row.valor),
        competencia: normalizeCompetencia(row.competencia, dataTransacao),
        vencimento: normalizeIsoDate(row.vencimento),
        data_pagamento: normalizeIsoDate(row.data_pagamento),
        forma_pagamento: normalizeText(row.forma_pagamento),
      };
      await request('POST', '/expenses', payload);
      imported += 1;
      if (imported % 100 === 0 || imported === rows.length) {
        console.log(`Importadas ${imported}/${rows.length}`);
      }
    } catch (error) {
      errors.push(`Linha ${index + 2} (id origem ${row.id}): ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  if (errors.length) {
    console.error(`Importacao finalizada com ${errors.length} erro(s).`);
    errors.slice(0, 20).forEach((message) => console.error(message));
    process.exit(1);
  }

  const finalItems = await request('GET', '/expenses');
  const finalCount = Array.isArray(finalItems) ? finalItems.length : 0;
  console.log(`Importacao concluida. Total final na matriz ${matrizCodigo}: ${finalCount}`);
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
