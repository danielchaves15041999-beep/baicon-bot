// Monta os dicionários em i18n/locales a partir do catálogo.
//   node tools/i18n/build.mjs todo [tamanho]  → lista em tools/i18n/work/todo-NN.txt o que falta traduzir (en/es)
//   node tools/i18n/build.mjs merge           → junta tools/i18n/work/done-*.tsv, gera en/es/pt-PT.json e mostra o que falta
//
// done-NN.tsv: uma linha por texto, "id¦inglês¦espanhol" (ou com TAB; quebra de linha escrita como \n).
// No dicionário final as chaves ficam sem espaços/quebras nas pontas (o tradutor também ignora as pontas),
// e textos de várias linhas também viram pares linha a linha (para frases montadas em partes).
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toPortugal } from './ptpt.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WORK = join(ROOT, 'tools/i18n/work');
const LOC = join(ROOT, 'i18n/locales');
mkdirSync(WORK, { recursive: true });
mkdirSync(LOC, { recursive: true });

const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d);
const catalog = readJson(join(ROOT, 'tools/i18n/catalog.json'), []);
const keys = catalog.map((e) => e.k);
// fonte das traduções: tools/i18n/source-*.json (chaves exatas do catálogo); o i18n/locales é gerado
const en = readJson(join(ROOT, 'tools/i18n/source-en.json'), {});
const es = readJson(join(ROOT, 'tools/i18n/source-es.json'), {});

const escape = (s) => s.replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n');
const unescape = (s) => s.replace(/\\(\\|t|n)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'));
const PH = /\{(\d{1,2}|[a-zA-Z][a-zA-Z0-9_]*)\}/g;
const phs = (s) => (s.match(PH) ?? []).slice().sort().join(',');

const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, 'pt-BR')));
const save = (name, obj) => writeFileSync(join(LOC, name), JSON.stringify(sortObj(obj), null, 1) + '\n');

const cmd = process.argv[2] ?? 'merge';

if (cmd === 'todo') {
  const size = Number(process.argv[3] ?? 250);
  const missing = keys.filter((k) => !(k in en) || !(k in es));
  const todo = {};
  missing.forEach((k, i) => (todo[i + 1] = k));
  writeFileSync(join(WORK, 'todo.json'), JSON.stringify(todo));
  for (const f of readdirSync(WORK)) if (/^todo-\d+\.txt$/.test(f)) writeFileSync(join(WORK, f), '');
  for (let i = 0; i < missing.length; i += size) {
    const n = String(i / size + 1).padStart(2, '0');
    const lines = missing.slice(i, i + size).map((k, j) => `${i + j + 1}\t${escape(k)}`);
    writeFileSync(join(WORK, `todo-${n}.txt`), lines.join('\n') + '\n');
  }
  console.log(`${missing.length} textos para traduzir em ${Math.ceil(missing.length / size)} partes (tools/i18n/work/todo-NN.txt)`);
  process.exit(0);
}

// merge
const todo = readJson(join(WORK, 'todo.json'), {});
let added = 0;
const problems = [];
for (const f of readdirSync(WORK).filter((x) => /^done-.*\.tsv$/.test(x)).sort()) {
  for (const line of readFileSync(join(WORK, f), 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [id, e, s] = line.split(/\t|¦/);
    const key = todo[id];
    if (!key) { problems.push(`${f}: id ${id} não existe no todo.json`); continue; }
    for (const [lang, dict, raw] of [['en', en, e], ['es', es, s]]) {
      if (raw === undefined || raw === '') { problems.push(`${f}: ${id} sem ${lang}`); continue; }
      const v = unescape(raw);
      if (phs(v) !== phs(key)) { problems.push(`${f}: ${id} ${lang} partes variáveis diferentes: ${JSON.stringify(key)} → ${JSON.stringify(v)}`); continue; }
      if (dict[key] !== v) { dict[key] = v; added++; }
    }
  }
}

// pt-PT: regras + exceções escritas à mão
const overrides = readJson(join(ROOT, 'tools/i18n/pt-PT.overrides.json'), {});
const pt = {};
for (const k of keys) {
  const v = overrides[k] ?? toPortugal(k);
  if (v !== k) pt[k] = v;
}

// só o que ainda existe no código; pontas aparadas; pares linha a linha
const keep = new Set(keys);
const HAS_LETTER = /[A-Za-zÀ-ÿ]/;
function finalDict(o) {
  const out = {};
  const derived = {};
  for (const [k, v] of Object.entries(o)) {
    if (!keep.has(k)) continue;
    const kt = k.trim();
    const vt = v.trim();
    // igual nos dois idiomas só fica se tiver partes variáveis (o tradutor traduz o que vai dentro)
    if (!kt || !HAS_LETTER.test(kt) || (kt === vt && !/\{(\d{1,2}|[a-zA-Z]\w*)\}/.test(kt))) continue;
    out[kt] = vt;
    if (kt.includes('\n')) {
      const kl = kt.split('\n');
      const vl = vt.split('\n');
      if (kl.length === vl.length)
        kl.forEach((l, i) => {
          const a = l.trim();
          const b = vl[i].trim();
          if (a && b && a !== b && HAS_LETTER.test(a) && phs(a) === phs(b)) derived[a] ??= b;
        });
    }
  }
  for (const [k, v] of Object.entries(derived)) if (!(k in out)) out[k] = v;
  return out;
}
save('en.json', finalDict(en));
save('es.json', finalDict(es));
save('pt-PT.json', finalDict(pt));
// as traduções originais (com as pontas) ficam guardadas para o próximo merge
writeFileSync(join(ROOT, 'tools/i18n/source-en.json'), JSON.stringify(prune(en), null, 1));
writeFileSync(join(ROOT, 'tools/i18n/source-es.json'), JSON.stringify(prune(es), null, 1));
function prune(o) {
  return Object.fromEntries(Object.entries(o).filter(([k]) => keep.has(k)));
}

const missEn = keys.filter((k) => !(k in en)).length;
const missEs = keys.filter((k) => !(k in es)).length;
console.log(`catálogo ${keys.length} · en ${Object.keys(prune(en)).length} (faltam ${missEn}) · es ${Object.keys(prune(es)).length} (faltam ${missEs}) · pt-PT ${Object.keys(pt).length} mudados · ${added} novos`);
if (problems.length) {
  console.log(`${problems.length} problema(s):`);
  for (const p of problems.slice(0, 60)) console.log('  ' + p);
}
