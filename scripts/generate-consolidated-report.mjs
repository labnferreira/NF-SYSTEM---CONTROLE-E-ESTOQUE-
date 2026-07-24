import fs from 'node:fs/promises';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';

const parseArgs = () => {
  const out = new Map();
  for (let i = 2; i < process.argv.length; i += 1) {
    const a = process.argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = process.argv[i + 1];
    if (!next || next.startsWith('--')) {
      out.set(key, 'true');
      continue;
    }
    out.set(key, next);
    i += 1;
  }
  return out;
};

const exists = async (p) => {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
};

const toArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);

const flattenJUnit = (root) => {
  const suites = [];
  if (root?.testsuites) suites.push(...toArray(root.testsuites.testsuite));
  if (root?.testsuite) suites.push(...toArray(root.testsuite));

  const testcases = [];
  for (const s of suites) {
    for (const tc of toArray(s.testcase)) {
      const failure = tc.failure ? (Array.isArray(tc.failure) ? tc.failure[0] : tc.failure) : null;
      testcases.push({
        classname: String(tc?.classname || ''),
        name: String(tc?.name || ''),
        time: Number(tc?.time || 0) || 0,
        failed: !!failure,
        failureMessage: failure ? String(failure?.message || '') : '',
      });
    }
  }
  return testcases;
};

const parseJUnit = async (junitPath) => {
  if (!(await exists(junitPath))) return null;
  const xml = await fs.readFile(junitPath, 'utf8');
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
  const root = parser.parse(xml);
  const testcases = flattenJUnit(root);
  const total = testcases.length;
  const failed = testcases.filter((t) => t.failed).length;
  const passed = total - failed;
  const totalTimeSec = testcases.reduce((acc, t) => acc + (t.time || 0), 0);
  const avgTimeSec = total ? totalTimeSec / total : 0;
  return { total, passed, failed, totalTimeSec, avgTimeSec, testcases };
};

const normalizeRisk = (risk) => {
  const r = String(risk || '').toLowerCase();
  if (r.includes('critical')) return 'Crítico';
  if (r.includes('high')) return 'Alto';
  if (r.includes('medium')) return 'Médio';
  if (r.includes('low')) return 'Baixo';
  if (r.includes('informational') || r.includes('info')) return 'Informativo';
  return String(risk || '').trim() || 'Desconhecido';
};

const parseZapJson = async (zapJsonPath) => {
  if (!(await exists(zapJsonPath))) return null;
  const raw = await fs.readFile(zapJsonPath, 'utf8');
  const data = JSON.parse(raw);
  const sites = toArray(data?.site);
  const alerts = [];
  for (const s of sites) {
    for (const a of toArray(s?.alerts)) {
      const instances = toArray(a?.instances).flatMap((x) => toArray(x?.instance));
      alerts.push({
        name: String(a?.name || ''),
        risk: normalizeRisk(a?.riskdesc || a?.risk || ''),
        confidence: String(a?.confidence || ''),
        desc: String(a?.desc || ''),
        solution: String(a?.solution || ''),
        reference: String(a?.reference || ''),
        instances: instances.map((i) => ({
          uri: String(i?.uri || ''),
          method: String(i?.method || ''),
          param: String(i?.param || ''),
          evidence: String(i?.evidence || ''),
        })),
      });
    }
  }

  const byRisk = alerts.reduce((acc, a) => {
    acc[a.risk] = acc[a.risk] || [];
    acc[a.risk].push(a);
    return acc;
  }, {});

  return { total: alerts.length, byRisk, alerts };
};

const pct = (n) => `${(Math.round(n * 10000) / 100).toFixed(2)}%`;

const main = async () => {
  const args = parseArgs();
  const junitPath = args.get('junit') || 'playwright-report/junit.xml';
  const zapJsonPath = args.get('zap') || 'zap/zap-report.json';
  const outPath = args.get('out') || 'reports/security-consolidated.md';

  const e2e = await parseJUnit(junitPath);
  const zap = await parseZapJson(zapJsonPath);

  const lines = [];
  lines.push(`# Relatório Consolidado (E2E + OWASP ZAP)`);
  lines.push('');
  lines.push(`Gerado em: ${new Date().toLocaleString('pt-BR')}`);
  lines.push('');

  lines.push(`## E2E (Playwright)`);
  if (!e2e) {
    lines.push('');
    lines.push(`- Resultado: não encontrado (${junitPath})`);
  } else {
    const successRate = e2e.total ? e2e.passed / e2e.total : 0;
    lines.push('');
    lines.push(`- Cenários: ${e2e.total}`);
    lines.push(`- Sucesso: ${e2e.passed}/${e2e.total} (${pct(successRate)})`);
    lines.push(`- Falhas: ${e2e.failed}`);
    lines.push(`- Tempo total (s): ${e2e.totalTimeSec.toFixed(2)}`);
    lines.push(`- Tempo médio por cenário (s): ${e2e.avgTimeSec.toFixed(2)}`);

    const failed = e2e.testcases.filter((t) => t.failed);
    if (failed.length) {
      lines.push('');
      lines.push(`### Falhas`);
      for (const f of failed) {
        lines.push(`- ${f.name}${f.classname ? ` (${f.classname})` : ''}${f.failureMessage ? ` — ${f.failureMessage}` : ''}`);
      }
    }

    const slowest = [...e2e.testcases].sort((a, b) => b.time - a.time).slice(0, 10);
    if (slowest.length) {
      lines.push('');
      lines.push(`### Top 10 mais lentos`);
      for (const t of slowest) {
        lines.push(`- ${t.time.toFixed(2)}s — ${t.name}`);
      }
    }
  }

  lines.push('');
  lines.push(`## OWASP ZAP (Baseline)`);
  if (!zap) {
    lines.push('');
    lines.push(`- Resultado: não encontrado (${zapJsonPath})`);
  } else {
    const order = ['Crítico', 'Alto', 'Médio', 'Baixo', 'Informativo', 'Desconhecido'];
    lines.push('');
    lines.push(`- Alertas: ${zap.total}`);
    for (const risk of order) {
      const n = (zap.byRisk?.[risk] || []).length;
      if (n) lines.push(`- ${risk}: ${n}`);
    }

    for (const risk of order) {
      const list = zap.byRisk?.[risk] || [];
      if (!list.length) continue;
      lines.push('');
      lines.push(`### ${risk}`);
      for (const a of list) {
        const loc = a.instances?.[0]?.uri ? a.instances[0].uri : '';
        lines.push(`- ${a.name}${loc ? ` — ${loc}` : ''}`);
      }
    }

    const urgentes = [...(zap.byRisk?.['Crítico'] || []), ...(zap.byRisk?.['Alto'] || [])];
    if (urgentes.length) {
      lines.push('');
      lines.push(`## Análise de Risco (Crítico/Alto)`);
      for (const a of urgentes) {
        const loc = a.instances?.[0]?.uri ? a.instances[0].uri : '';
        lines.push('');
        lines.push(`### ${a.name}`);
        lines.push(`- Risco: ${a.risk}`);
        if (loc) lines.push(`- Localização: ${loc}`);
        if (a.desc) lines.push(`- Descrição: ${a.desc.replace(/\s+/g, ' ').trim()}`);
        if (a.solution) lines.push(`- Recomendação: ${a.solution.replace(/\s+/g, ' ').trim()}`);
      }
    }
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, lines.join('\n'), 'utf8');
  process.stdout.write(`${outPath}\n`);
};

main().catch((e) => {
  process.stderr.write(String(e?.stack || e) + '\n');
  process.exit(1);
});

