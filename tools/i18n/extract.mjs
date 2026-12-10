// Junta todos os textos em português do bot e do site num catálogo (tools/i18n/catalog.json).
// Uso: node tools/i18n/extract.mjs   (rode de novo quando criar textos novos; depois traduza os que faltam)
//
// Cada texto vira uma "chave" igual ao texto em pt-BR. Partes variáveis de template (`Olá ${nome}`)
// viram {0}, {1}… e o tradutor em tempo de execução casa o texto pronto com esse molde.
import { parseAst } from 'rolldown/parseAst';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SOURCES = [
  { dir: 'bot/src', side: 'bot' },
  { dir: 'dashboard/src', side: 'web' },
];
// painel /admin (só o dono do bot vê), modo demonstração e mensagens internas ficam em pt-BR
const SKIP_FILES = /[\\/](i18n)[\\/]|\.test\.|pages[\\/]admin[\\/]|api[\\/](admin|demo|demoAdmin)\.js$|[\\/](check|config|deploy-commands)\.js$|db[\\/]database\.js$|lib[\\/]logger\.js$/;

// propriedades/atributos que nunca são texto para pessoas
const SKIP_KEYS = new Set([
  'className', 'class', 'id', 'key', 'to', 'href', 'src', 'path', 'type', 'name', 'value', 'method', 'mode',
  'customId', 'custom_id', 'style', 'variant', 'icon', 'as', 'rel', 'target', 'role', 'htmlFor', 'autoComplete',
  'inputMode', 'pattern', 'accept', 'url', 'emoji', 'color', 'format', 'locale', 'event', 'area', 'kind',
  'transition', 'initial', 'animate', 'exit', 'layout', 'layoutId', 'whileHover', 'whileTap', 'ease', 'origin',
  'd', 'viewBox', 'fill', 'stroke', 'strokeWidth', 'xmlns', 'cx', 'cy', 'r', 'x', 'y', 'width', 'height',
  'font', 'fontFamily', 'dateStyle', 'timeStyle', 'currency', 'unit', 'timeZone', 'tz', 'sort', 'field', 'route',
]);
const SKIP_CALLS = new Set([
  'require', 'import', 'querySelector', 'querySelectorAll', 'getElementById', 'addEventListener', 'removeEventListener',
  'fetch', 'api', 'get', 'post', 'put', 'patch', 'del', 'delete', 'prepare', 'exec', 'run', 'all', 'setCustomId',
  'startsWith', 'endsWith', 'includes', 'split', 'join', 'replace', 'replaceAll', 'match', 'test', 'indexOf',
  'getItem', 'setItem', 'removeItem', 'on', 'once', 'off', 'emit', 'createHash', 'createHmac', 'digest', 'update',
  'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'Intl', 'NumberFormat', 'DateTimeFormat', 'log',
  'debug', 'getState', 'setState', 'state', 'cfgGet', 'cfgSet', 'useParams', 'navigate', 'Error', 'Set', 'Map',
  'getString', 'getInteger', 'getNumber', 'getBoolean', 'getUser', 'getMember', 'getChannel', 'getRole',
  'getSubcommand', 'getSubcommandGroup', 'getAttachment', 'getFocused', 'getTextInputValue', 'getField',
  'setName', 'setURL', 'setStyle', 'setColor', 'setCustomId', 'setEmoji', 'setTimestamp', 'setImage', 'setThumbnail',
  'setURLs', 'localeCompare', 'padStart', 'padEnd', 'normalize', 'charCodeAt', 'endsWith', 'at', 'cmd', 'has',
  'getRoleByName', 'cache', 'resolve', 'fetchWebhook', 'setTimeout', 'setInterval', 'parse', 'stringify', 'encodeURIComponent',
]);
// logs internos (console/logger) ficam em português
const LOG_OBJECTS = new Set(['console', 'log', 'logger']);

const LETTER = /[A-Za-zÀ-ÿ]/;
const PT_HINT = /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]|\b(de|da|do|das|dos|que|não|para|com|uma|um|em|no|na|os|as|por|seu|sua|você|ao|à|é|e|ou|se|mais|sem|tem|já|só|este|esta|isso|aqui)\b/i;

const UNITS = new Set(['ano', 'anos', 'dia', 'dias', 'hora', 'horas', 'semana', 'semanas', 'meses', 'minuto', 'minutos', 'segundo', 'segundos', 'quinzena', 'dono']);
function looksText(s) {
  const t = s.trim();
  if (!t || !LETTER.test(t)) return false;
  if (UNITS.has(t)) return true; // "R$ 199/ano", "3 dias": palavras de tempo que aparecem sozinhas
  if (/^[a-z0-9_.:\-/#?&=%@]+$/i.test(t) && !/\s/.test(t)) {
    // palavra única: só conta se tiver acento ou começar maiúscula (rótulos como "Salvar", "Geral")
    if (!/[À-ÿ]/.test(t) && !/^[A-ZÀ-Ý][a-zà-ÿ]+(-[a-zà-ÿ]+)*$/.test(t)) return false; // "Salvar", "Boas-vindas"
    if (/^[A-Z][a-z]+[A-Z]/.test(t)) return false; // camelCase / PascalCase
  }
  if (/^(https?:|\/|\.\/|#|mailto:|data:)/.test(t)) return false;
  if (/^[\w-]+(\s[\w-]+)*$/.test(t) && /(^|\s)(flex|grid|px-|py-|text-|bg-|border|rounded|w-|h-|items-|justify-|gap-|mt-|mb-|p-|m-|hover:|md:|sm:|lg:)/.test(t)) return false;
  if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|PRAGMA)\b/.test(t)) return false;
  if (/^[A-Z_]{3,}$/.test(t)) return false;
  if (/^</.test(t) || /<\/?(svg|div|span|a|p|td|tr|th|style|g|rect|text|path|html|body|head|tspan|image)\b|\bclass="/.test(t)) return false; // HTML/SVG
  if (!/\s/.test(t) && /[:_]/.test(t) && !/[À-ÿ]/.test(t)) return false; // ids (botao:acao:{0})
  if (!/\s/.test(t) && /[{.=[]|var\(/.test(t)) return false; // caminhos (look.cards.{0}), arquivos, css
  if (/url\(|rgba?\(|#[0-9a-f]{3,8}\b|\b\d+px\b/i.test(t) && !/\s[a-zà-ÿ]{4,}\s/i.test(t)) return false; // CSS
  return true;
}

const entries = new Map(); // key -> { files:Set, side:Set, kind }

function add(key, file, side, kind) {
  key = key.replace(/\r\n/g, '\n');
  if (!looksText(key)) return;
  const only = key.replace(/\{\d+\}/g, '').trim();
  if (!only || !LETTER.test(only)) return;
  let e = entries.get(key);
  if (!e) entries.set(key, (e = { files: new Set(), side: new Set(), kind }));
  e.files.add(file);
  e.side.add(side);
}

function templateKey(node) {
  let out = '';
  node.quasis.forEach((q, i) => {
    out += q.value.cooked ?? q.value.raw;
    if (i < node.expressions.length) out += `{${i}}`;
  });
  return out;
}

function calleeName(c) {
  if (!c) return '';
  if (c.type === 'Identifier') return c.name;
  if (c.type === 'MemberExpression') return c.property?.name ?? '';
  return '';
}
function calleeObject(c) {
  if (c?.type !== 'MemberExpression') return '';
  const o = c.object;
  if (o.type === 'Identifier') return o.name;
  if (o.type === 'MemberExpression') return o.property?.name ?? '';
  return '';
}

function walk(node, parents, file, side) {
  if (!node || typeof node.type !== 'string') return;
  const parent = parents[parents.length - 1];

  const skipped = () => {
    for (let i = parents.length - 1; i >= 0; i--) {
      const p = parents[i];
      const child = i === parents.length - 1 ? node : parents[i + 1];
      if (p.type === 'ImportDeclaration' || p.type === 'ExportAllDeclaration' || p.type === 'ImportExpression') return true;
      if (p.type === 'Property' && p.key === child && !p.computed) return true;
      if (p.type === 'Property' && p.value === child) {
        const k = p.key?.name ?? p.key?.value;
        if (SKIP_KEYS.has(k)) return true;
      }
      if (p.type === 'JSXAttribute') {
        const k = p.name?.name;
        if (SKIP_KEYS.has(k) || /^on[A-Z]/.test(k) || /^data-|^aria-(?!label)/.test(k)) return true;
        if (k === 'className') return true;
        break;
      }
      if (p.type === 'CallExpression' || p.type === 'NewExpression') {
        const n = calleeName(p.callee);
        const o = calleeObject(p.callee);
        if (LOG_OBJECTS.has(o) || (o === 'log' && /^(info|warn|error|debug)$/.test(n))) return true;
        // nome de menu de contexto (botão direito) é uma frase que aparece traduzida: new ContextMenuCommandBuilder().setName('Ver perfil')
        if (n === 'setName' && p.callee?.object?.type === 'NewExpression' && p.callee.object.callee?.name === 'ContextMenuCommandBuilder') return false;
        if (SKIP_CALLS.has(n) && p.arguments?.[0] === child) return true;
        if (n === 'cls' || n === 'clsx' || n === 'cn') return true;
        // Error(...) dentro do bot: texto pode aparecer para a pessoa (vira resposta) → mantém
        if (n === 'Error' || n === 'TypeError') return false;
        break;
      }
      if (p.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(p.operator)) return true;
      if (p.type === 'SwitchCase' && p.test === child) return true;
      if (p.type === 'MemberExpression' && p.property === child) return true;
      if (p.type === 'TaggedTemplateExpression') return true;
      if (p.type === 'ExpressionStatement' && p.directive) return true;
      if (p.type === 'JSXExpressionContainer' || p.type === 'ArrayExpression' || p.type === 'ConditionalExpression' ||
          p.type === 'LogicalExpression' || p.type === 'TemplateLiteral' || p.type === 'ReturnStatement' ||
          p.type === 'VariableDeclarator' || p.type === 'AssignmentExpression' || p.type === 'BinaryExpression' ||
          p.type === 'ArrowFunctionExpression' || p.type === 'ObjectExpression' || p.type === 'SpreadElement' ||
          p.type === 'AssignmentPattern' || p.type === 'ChainExpression' || p.type === 'ParenthesizedExpression' ||
          p.type === 'SequenceExpression' || p.type === 'AwaitExpression') continue;
      break;
    }
    return false;
  };

  if (node.type === 'Literal' && typeof node.value === 'string') {
    if (!skipped()) add(node.value, file, side, 'str');
    return;
  }
  if (node.type === 'TemplateLiteral') {
    if (parent?.type !== 'TaggedTemplateExpression' && !skipped()) add(templateKey(node), file, side, 'tpl');
  }
  if (node.type === 'JSXText') {
    const t = node.value.replace(/\s+/g, ' ').trim();
    if (t) add(t, file, side, 'jsx');
    return;
  }
  // títulos em várias linhas (<MaskText lines={['Escolha um', 'servidor.']} />): a frase inteira também
  // vira chave ("Escolha um\nservidor."), para a tradução escolher onde quebrar as linhas
  if (node.type === 'JSXAttribute' && node.name?.name === 'lines' && node.value?.type === 'JSXExpressionContainer') {
    const e = node.value.expression;
    for (const arr of e?.type === 'ConditionalExpression' ? [e.consequent, e.alternate] : [e]) {
      const els = arr?.type === 'ArrayExpression' ? arr.elements : [];
      if (els.length > 1 && els.every((x) => x?.type === 'Literal' && typeof x.value === 'string')) add(els.map((x) => x.value).join('\n'), file, side, 'lines');
    }
  }
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
    // frase inteira de um elemento que só tem texto + {variáveis}: vira um molde
    const kids = node.children.filter((c) => !(c.type === 'JSXText' && !c.value.trim()));
    const simple = kids.length > 1 && kids.every((c) => c.type === 'JSXText' || (c.type === 'JSXExpressionContainer' && c.expression.type !== 'JSXEmptyExpression'));
    if (simple && kids.some((c) => c.type === 'JSXText' && LETTER.test(c.value))) {
      let i = 0;
      const key = node.children.map((c) => (c.type === 'JSXText' ? c.value : c.type === 'JSXExpressionContainer' && c.expression.type !== 'JSXEmptyExpression' ? `{${i++}}` : ''))
        .join('').replace(/\s+/g, ' ').trim();
      add(key, file, side, 'jsx-tpl');
    }
  }

  parents.push(node);
  for (const k of Object.keys(node)) {
    if (k === 'type' || k === 'start' || k === 'end' || k === 'loc' || k === 'range') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c === 'object' && walk(c, parents, file, side));
    else if (v && typeof v === 'object' && typeof v.type === 'string') walk(v, parents, file, side);
  }
  parents.pop();
}

function files(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (['.js', '.jsx', '.mjs'].includes(extname(n)) && !SKIP_FILES.test(p)) out.push(p);
  }
  return out;
}

for (const { dir, side } of SOURCES) {
  for (const f of files(join(ROOT, dir))) {
    const code = readFileSync(f, 'utf8');
    let ast;
    try {
      ast = parseAst(code, { lang: extname(f) === '.jsx' ? 'jsx' : 'js' });
    } catch (e) {
      try { ast = parseAst(code, { lang: 'jsx' }); } catch { console.error('não deu para ler', f, e.message); continue; }
    }
    walk(ast, [], relative(ROOT, f).replace(/\\/g, '/'), side);
  }
}

const list = [...entries.entries()]
  .map(([k, e]) => ({ k, side: [...e.side].sort().join('+'), files: [...e.files].sort() }))
  .sort((a, b) => a.k.localeCompare(b.k, 'pt-BR'));

if (process.argv.includes('--stats')) {
  const by = {};
  for (const e of list) by[e.side] = (by[e.side] ?? 0) + 1;
  const chars = list.reduce((n, e) => n + e.k.length, 0);
  console.log({ total: list.length, by, chars });
  if (process.argv.includes('--sample')) for (const e of list.filter((_, i) => i % 40 === 0)) console.log(JSON.stringify(e.k), e.files[0]);
} else {
  writeFileSync(join(ROOT, 'tools/i18n/catalog.json'), JSON.stringify(list, null, 1) + '\n');
  console.log(`${list.length} textos → tools/i18n/catalog.json`);
}
