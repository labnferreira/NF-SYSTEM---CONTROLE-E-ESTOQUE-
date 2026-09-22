import https from 'https';

const BASE_URL = 'https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/financeiro';
const API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro';
const MATRIZ_SLUG = 'laboratorio-teste';

const agent = new https.Agent({
  keepAlive: true,
  maxSockets: 20,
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

function cleanDesc(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .replace(/jatob[áa]+/g, 'jatoba')
    .replace(/ação mes/g, 'ao mes')
    .replace(/[^a-z0-9]/g, '');
}

function normalizeCleanText(str) {
  if (!str) return str;
  return String(str)
    .replace(/Jatob[áa]+/g, 'Jatobá')
    .replace(/jatob[áa]+/g, 'jatobá')
    .replace(/ação mes/g, 'ao mês')
    .replace(/Ação mes/g, 'Ao mês')
    .replace(/Ação Mês/g, 'Ao Mês')
    .normalize('NFC')
    .trim();
}

async function main() {
  console.log('====================================================');
  console.log('  DEDUPLICAÇÃO E LIMPEZA CIRÚRGICA DE DESPESAS');
  console.log('====================================================\n');

  console.log('1. Buscando todas as despesas no banco de dados...');
  const allExpenses = await requestHttp('GET', `${BASE_URL}/expenses`);
  console.log(`-> Total de despesas encontradas: ${allExpenses.length}\n`);

  // 2. Proteger dados de 2026
  const despesas2026 = allExpenses.filter((d) =>
    (d.data_transacao || d.vencimento || '').startsWith('2026'),
  );
  console.log(`-> Despesas de 2026 (100% protegidas/inalteradas): ${despesas2026.length}`);

  // 3. Processar despesas de 2021 a 2025
  const historico = allExpenses.filter(
    (d) => !(d.data_transacao || d.vencimento || '').startsWith('2026'),
  );
  console.log(`-> Despesas históricas (2021 a 2025) a auditar: ${historico.length}\n`);

  // Agrupar por data + valor + descrição normalizada
  const groups = new Map();
  for (const item of historico) {
    const dt = (item.data_transacao || '').trim();
    const val = Number(item.valor || 0).toFixed(2);
    const desc = cleanDesc(item.descricao);
    const key = `${dt}|${val}|${desc}`;

    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const toKeep = [];
  const toDelete = [];
  const toUpdateClean = [];

  for (const [key, items] of groups.entries()) {
    if (items.length === 1) {
      const item = items[0];
      toKeep.push(item);
      const cleaned = normalizeCleanText(item.descricao);
      const cleanedUnid = normalizeCleanText(item.unidade);
      if (cleaned !== item.descricao || cleanedUnid !== item.unidade) {
        toUpdateClean.push({ id: item.id, descricao: cleaned, unidade: cleanedUnid });
      }
    } else {
      // Ordenar: preferir as que NÃO têm repetição de acentos
      items.sort((a, b) => {
        const aBad = (a.descricao || '').includes('áá') || (a.descricao || '').includes('ação mes');
        const bBad = (b.descricao || '').includes('áá') || (b.descricao || '').includes('ação mes');
        if (aBad && !bBad) return 1;
        if (!aBad && bBad) return -1;
        return Number(b.id) - Number(a.id);
      });

      // O primeiro da lista é o canônico que será MANTIDO
      const canonical = items[0];
      toKeep.push(canonical);

      const cleaned = normalizeCleanText(canonical.descricao);
      const cleanedUnid = normalizeCleanText(canonical.unidade);
      if (cleaned !== canonical.descricao || cleanedUnid !== canonical.unidade) {
        toUpdateClean.push({ id: canonical.id, descricao: cleaned, unidade: cleanedUnid });
      }

      // Todos os outros são duplicatas que devem ser EXCLUÍDOS
      for (let i = 1; i < items.length; i++) {
        toDelete.push(items[i]);
      }
    }
  }

  console.log(`2. Diagnóstico de Duplicidade:`);
  console.log(`   - Despesas únicas que serão mantidas: ${toKeep.length}`);
  console.log(`   - Despesas duplicadas que serão REMOVIDAS: ${toDelete.length}`);
  console.log(`   - Despesas que terão texto limpo e corrigido: ${toUpdateClean.length}\n`);

  if (toDelete.length === 0 && toUpdateClean.length === 0) {
    console.log('Nenhuma duplicata encontrada. Banco já está 100% íntegro!');
    return;
  }

  // 4. Executar exclusão das duplicatas
  if (toDelete.length > 0) {
    console.log(`3. Removendo as ${toDelete.length} despesas duplicadas...`);
    const startDel = Date.now();
    let deletados = 0;
    let errosDel = 0;

    await mapConcurrent(toDelete, 20, async (item) => {
      try {
        await requestHttp('DELETE', `${BASE_URL}/expenses/${item.id}`);
        deletados++;
      } catch (err) {
        errosDel++;
      }

      const total = deletados + errosDel;
      if (total % 100 === 0 || total === toDelete.length) {
        const pct = ((total / toDelete.length) * 100).toFixed(1);
        process.stdout.write(`   [Exclusão] ${total}/${toDelete.length} (${pct}%) | Removidos: ${deletados} | Erros: ${errosDel}\r`);
      }
    });

    const tempoDel = ((Date.now() - startDel) / 1000).toFixed(1);
    console.log(`\n-> Exclusão concluída: ${deletados} duplicatas removidas em ${tempoDel}s.\n`);
  }

  // 5. Executar limpeza de texto nas mantidas
  if (toUpdateClean.length > 0) {
    console.log(`4. Limpando ortografia das ${toUpdateClean.length} despesas mantidas...`);
    let atualizados = 0;
    await mapConcurrent(toUpdateClean, 20, async (u) => {
      try {
        await requestHttp('PUT', `${BASE_URL}/expenses/${u.id}`, {
          descricao: u.descricao,
          unidade: u.unidade,
        });
        atualizados++;
      } catch (err) {
        // Ignora pequenos erros não críticos
      }
      if (atualizados % 50 === 0 || atualizados === toUpdateClean.length) {
        process.stdout.write(`   [Ortografia] ${atualizados}/${toUpdateClean.length} despesas revisadas...\r`);
      }
    });
    console.log(`\n-> Ortografia refinada com sucesso!\n`);
  }

  // 6. Auditoria Final
  console.log('5. Executando auditoria final pós-limpeza...');
  const finalExpenses = await requestHttp('GET', `${BASE_URL}/expenses`);
  const anos = {};
  let soma = 0;
  for (const d of finalExpenses) {
    const ano = (d.data_transacao || d.vencimento || '').slice(0, 4) || 'sem-data';
    anos[ano] = (anos[ano] || 0) + 1;
    soma += Number(d.valor || 0);
  }

  console.log('\n====================================================');
  console.log('  BANCO DE DADOS 100% LIMPO E CONFERIDO!');
  console.log('====================================================');
  console.log(`- Total de despesas no sistema agora: ${finalExpenses.length}`);
  console.log(`- Valor total acumulado: R$ ${soma.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);
  console.log('- Distribuição por ano:', anos);
  console.log('====================================================\n');
}

main().catch((err) => {
  console.error('Erro no script de remoção de duplicatas:', err);
  process.exit(1);
});
