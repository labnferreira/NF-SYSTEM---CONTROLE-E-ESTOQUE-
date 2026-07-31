const fs = require('fs');
const f = process.argv[2] || 'c:/Users/Usuário/Downloads/Sistema de transferência e rastreabilidade entre matriz e unidades/semantic_layer.cjs';
let c = fs.readFileSync(f, 'utf8');
const REGEX_BAD_LINE = /^const escapeForRegex = \(t\) => t\.replace\(\/.*\/g,\s*'.*'\);/m;
if (!REGEX_BAD_LINE.test(c)) { console.log('BAD regex nao bateu.'); process.exit(1); }
const GOOD = "const escapeForRegex = (t) => t.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');";
c = c.replace(REGEX_BAD_LINE, GOOD);
fs.writeFileSync(f, c, 'utf8');
console.log('fixed L51: ', fs.readFileSync(f, 'utf8').split(/\r?\n/)[50]);
// syntax check
try { new Function(c); console.log('syntax OK via new Function()'); } catch (e) { console.error('syntax FAIL:', e.message); process.exit(2); }