import https from 'https';

const BASE_URL = 'https://sqeeplhawcucvtyjrdew.supabase.co/functions/v1/server/financeiro';
const API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNxZWVwbGhhd2N1Y3Z0eWpyZGV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3ODc5MTIsImV4cCI6MjA5NzM2MzkxMn0.09TZdXm34ov0X-U9dex37nJ6VoqKChFzX7MKkiXA5Ro';
const MATRIZ_SLUG = 'laboratorio-teste';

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

// 20 Unidades Oficiais da Matriz
const UNIDADES_OFICIAIS = [
  'Brejinho',
  'Cacimba de Areia',
  'Catingueira',
  'Conceição',
  'Condado',
  'DETRAN',
  'Jatobá',
  'Matriz',
  'PM Areia de Baraúna',
  'PM Brejinho',
  'PM Salgadinho',
  'Rodoshoping',
  'S. José de Espinharas',
  'S. José do Sabugi',
  'Santa Terezinha',
  'São José do Egito',
  'Serra Negra',
  'Teixeira',
  'Tuparetama',
  'Vista Serrana',
];

function mapearParaUnidadeOficial(unidadeRaw, descricaoRaw) {
  const u = String(unidadeRaw || '').trim();
  const desc = String(descricaoRaw || '').toLowerCase();
  const lower = u.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (lower.includes('cacimba')) return 'Cacimba de Areia';
  if (lower.includes('catingueira')) return 'Catingueira';
  if (lower.includes('conceicao')) return 'Conceição';
  if (lower.includes('condado')) return 'Condado';
  if (lower.includes('detran')) return 'DETRAN';
  if (lower.includes('jatob')) return 'Jatobá';
  if (lower.includes('rodo')) return 'Rodoshoping';
  if (lower.includes('salgadinho')) return 'PM Salgadinho';
  if (lower.includes('espinharas')) return 'S. José de Espinharas';
  if (lower.includes('sabugi')) return 'S. José do Sabugi';
  if (lower.includes('egito')) return 'São José do Egito';
  if (lower.includes('terezinha') || lower.includes('teresinha')) return 'Santa Terezinha';
  if (lower.includes('serra negra')) return 'Serra Negra';
  if (lower.includes('vista serrana')) return 'Vista Serrana';
  if (lower.includes('pm brejinho')) return 'PM Brejinho';
  if (lower.includes('brejinho')) return 'Brejinho';
  if (lower.includes('barauna') || lower.includes('areia')) return 'PM Areia de Baraúna';
  if (lower.includes('teixeira') || lower.includes('desterro')) return 'Teixeira';
  if (lower.includes('tuparetama')) return 'Tuparetama';
  if (lower.includes('gertrudes')) return 'Matriz';
  if (
    lower.includes('matriz') ||
    lower.includes('patos') ||
    lower.includes('nferreira') ||
    lower.includes('multipel') ||
    lower.includes('casa')
  ) {
    return 'Matriz';
  }

  if (lower.includes('energisa')) {
    if (desc.includes('cacimba')) return 'Cacimba de Areia';
    if (desc.includes('catingueira')) return 'Catingueira';
    return 'Matriz';
  }

  if (desc.includes('condado')) return 'Condado';
  if (desc.includes('jatoba')) return 'Jatobá';
  if (desc.includes('detran')) return 'DETRAN';
  if (desc.includes('rodo')) return 'Rodoshoping';
  if (desc.includes('espinharas')) return 'S. José de Espinharas';
  if (desc.includes('sabugi')) return 'S. José do Sabugi';
  if (desc.includes('egito')) return 'São José do Egito';
  if (desc.includes('teixeira')) return 'Teixeira';
  if (desc.includes('terezinha')) return 'Santa Terezinha';
  if (desc.includes('cacimba')) return 'Cacimba de Areia';
  if (desc.includes('catingueira')) return 'Catingueira';
  if (desc.includes('conceicao')) return 'Conceição';
  if (desc.includes('brejinho')) return 'Brejinho';
  if (desc.includes('tuparetama')) return 'Tuparetama';
  if (desc.includes('salgadinho')) return 'PM Salgadinho';
  if (desc.includes('serra negra')) return 'Serra Negra';
  if (desc.includes('vista serrana')) return 'Vista Serrana';

  return 'Matriz';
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
  console.log('  PADRONIZAÇÃO RIGOROSA DAS 20 UNIDADES OFICIAIS');
  console.log('====================================================\n');

  // 1. Carregar despesas
  console.log('1. Buscando todas as despesas no banco de dados...');
  const allExpenses = await requestHttp('GET', `${BASE_URL}/expenses`);
  console.log(`-> Total de despesas: ${allExpenses.length}\n`);

  // 2. Mapear as que precisam de correção
  console.log('2. Mapeando despesas para padronização nas 20 unidades oficiais...');
  const paraAtualizar = [];
  for (const item of allExpenses) {
    const unidadeCorreta = mapearParaUnidadeOficial(item.unidade, item.descricao);
    if (unidadeCorreta !== item.unidade) {
      paraAtualizar.push({
        id: item.id,
        unidadeAtual: item.unidade,
        unidadeNova: unidadeCorreta,
      });
    }
  }

  console.log(`-> ${paraAtualizar.length} despesas identificadas para correção de unidade.\n`);

  // 3. Executar atualização no banco
  if (paraAtualizar.length > 0) {
    console.log(`3. Atualizando as ${paraAtualizar.length} despesas uma por uma no banco de dados...`);
    const start = Date.now();
    let atualizados = 0;
    let erros = 0;

    await mapConcurrent(paraAtualizar, 20, async (item) => {
      try {
        await requestHttp('PUT', `${BASE_URL}/expenses/${item.id}`, {
          unidade: item.unidadeNova,
        });
        atualizados++;
      } catch (err) {
        erros++;
      }

      const total = atualizados + erros;
      if (total % 100 === 0 || total === paraAtualizar.length) {
        const pct = ((total / paraAtualizar.length) * 100).toFixed(1);
        process.stdout.write(`   [Progresso] ${total}/${paraAtualizar.length} (${pct}%) | Corrigidas: ${atualizados} | Erros: ${erros}\r`);
      }
    });

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    console.log(`\n-> Atualização concluída com sucesso: ${atualizados} corrigidas em ${elapsed}s.\n`);
  }

  // 4. Atualizar o catálogo de unidades do financeiro para conter EXATAMENTE as 20 unidades oficiais
  console.log('4. Atualizando o catálogo de unidades do financeiro para as 20 oficiais...');
  try {
    const catalogosAtuais = await requestHttp('GET', `${BASE_URL}/catalogs`);
    const catalogosNovos = {
      ...catalogosAtuais,
      unidade: [...UNIDADES_OFICIAIS].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
    await requestHttp('PUT', `${BASE_URL}/catalogs`, catalogosNovos);
    console.log('-> Catálogo do financeiro atualizado com sucesso! Apenas as 20 oficiais constam na lista.\n');
  } catch (err) {
    console.error('Erro ao atualizar catálogo:', err.message);
  }

  // 5. Auditoria Final
  console.log('5. Executando auditoria final...');
  const finalExpenses = await requestHttp('GET', `${BASE_URL}/expenses`);
  const contagemFinal = {};
  const unidadesFora = new Set();
  const setOficiais = new Set(UNIDADES_OFICIAIS);

  for (const d of finalExpenses) {
    const u = d.unidade || '(vazio)';
    contagemFinal[u] = (contagemFinal[u] || 0) + 1;
    if (!setOficiais.has(u)) {
      unidadesFora.add(u);
    }
  }

  console.log('====================================================');
  console.log('  RESULTADO FINAL DA PADRONIZAÇÃO');
  console.log('====================================================');
  console.log(`- Total de despesas no sistema: ${finalExpenses.length}`);
  console.log(`- Unidades fora das 20 oficiais: ${unidadesFora.size === 0 ? 'NENHUMA (100% oficial)' : Array.from(unidadesFora)}`);
  console.log('\nDistribuição consolidada por unidade:');
  console.log(JSON.stringify(contagemFinal, null, 2));
  console.log('====================================================\n');
}

main().catch((err) => {
  console.error('Erro fatal:', err);
  process.exit(1);
});
