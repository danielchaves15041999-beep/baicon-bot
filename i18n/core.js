// Tradução compartilhada pelo bot e pelo site.
//
// O texto original (pt-BR) é a própria chave: o dicionário de cada idioma diz como fica cada texto.
// Textos com partes que mudam (`Você tem ${n} servidores`) ficam no dicionário como molde:
//   "Você tem {0} servidores" → "You have {0} servers"
// e o tradutor casa o texto pronto ("Você tem 3 servidores") com o molde. Nomes como {user} e {server}
// (os que o dono escreve nas mensagens do painel) também valem como parte variável.
// Texto que não está no dicionário (o que o dono do servidor escreveu, nomes, números) passa igual.

export const BASE = 'pt-BR';

export const LANGS = [
  { id: 'pt-BR', name: 'Português (Brasil)', short: 'PT-BR' },
  { id: 'pt-PT', name: 'Português (Portugal)', short: 'PT-PT' },
  { id: 'es', name: 'Español', short: 'ES' },
  { id: 'en', name: 'English', short: 'EN' },
];
const IDS = new Set(LANGS.map((l) => l.id));
export const isLang = (l) => IDS.has(l);

// ── Descobrir o idioma ───────────────────────────────────────────────
const PT_PT = new Set(['PT', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL', 'MO']);
const ES = new Set(['ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'GT', 'CU', 'BO', 'DO', 'HN', 'PY', 'SV', 'NI', 'CR', 'PA', 'UY', 'PR', 'GQ', 'AD']);

/** País do IP (código de 2 letras, como o Cloudflare manda) → idioma. Desconhecido → null. */
export function langFromCountry(country) {
  const c = String(country ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c) || c === 'XX' || c === 'T1') return null;
  if (c === 'BR') return 'pt-BR';
  if (PT_PT.has(c)) return 'pt-PT';
  if (ES.has(c)) return 'es';
  return 'en';
}

/** Cabeçalho Accept-Language do navegador → idioma (só quando não dá para saber pelo IP). */
export function langFromAccept(header) {
  for (const part of String(header ?? '').split(',')) {
    const tag = part.split(';')[0].trim().toLowerCase();
    if (!tag || tag === '*') continue;
    if (tag === 'pt-br' || tag === 'pt') return 'pt-BR';
    if (tag.startsWith('pt-')) return 'pt-PT';
    if (tag.startsWith('es')) return 'es';
    if (tag.startsWith('en')) return 'en';
  }
  return null;
}

/** Idioma do Discord da pessoa (interaction.locale) → idioma. Os outros idiomas do Discord → null. */
export function langFromDiscord(locale) {
  const l = String(locale ?? '');
  if (l === 'pt-BR') return 'pt-BR';
  if (l.startsWith('es')) return 'es';
  if (l.startsWith('en')) return 'en';
  return null;
}

// ── Tradutor ─────────────────────────────────────────────────────────
const PH = /\{(\d{1,2}|[a-zA-Z][a-zA-Z0-9_]*)\}/g;
const LETTER = /[A-Za-zÀ-ÿ]/;
const LETTERS = /[A-Za-zÀ-ÿ]/g;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// enfeites em volta do texto: markdown, emojis, marcadores e pontuação no fim
const DECO = /^((?:\s|[*_~`>#|•·\-]|<a?:\w+:\d+>|\p{Extended_Pictographic}|\p{Regional_Indicator}|️|‍|⃣)*)([\s\S]*?)((?:\s|[*_~`|:.!?…,;])*)$/u;
const SEPS = [' • ', ' · ', ' — '];

function compile(key, value) {
  const parts = [];
  const names = [];
  let last = 0;
  PH.lastIndex = 0;
  for (let m; (m = PH.exec(key)); ) {
    parts.push(key.slice(last, m.index));
    names.push(m[1]);
    last = m.index + m[0].length;
  }
  if (!names.length) return null;
  parts.push(key.slice(last));
  const letters = (parts.join('').match(LETTERS) ?? []).length;
  // "{0} de {1}" casaria com qualquer coisa; com começo fixo ("R$ {0}/{1}", "Em **{0}**: {1}") pode
  if (letters < 3 && parts[0].trim().length < 2) return false;
  const longest = parts.reduce((a, b) => (b.length > a.length ? b : a), '');
  return {
    re: new RegExp(`^${parts.map(esc).join('([\\s\\S]*?)')}$`),
    names,
    value,
    first: parts[0],
    last: parts[parts.length - 1],
    longest,
    // mais letras fixas ganha; empate: o molde com mais texto fixo (pontuação, espaços) é o mais específico
    score: letters + parts.join('').length / 1000,
  };
}

/**
 * dict: { "texto pt-BR": "tradução" }. Devolve { t(texto), has(texto), size }.
 * t() nunca quebra: o que não conhece volta igual.
 */
export function createTranslator(dict, { maxCache = 6000 } = {}) {
  const exact = new Map();
  const pre = new Map();
  const suf = new Map();
  const mid = [];
  const push = (map, k, c) => (map.get(k) ?? map.set(k, []).get(k)).push(c);

  for (const [k, v] of Object.entries(dict ?? {})) {
    if (typeof v !== 'string' || !v || k.startsWith('//')) continue;
    // molde igual nos dois idiomas ("R$ {0}/{1}") continua valendo: as partes de dentro são traduzidas
    const c = compile(k, v);
    if (c === null) {
      if (v !== k) exact.set(k, v);
    }
    else if (c) {
      if (c.first.length >= 2) push(pre, c.first.slice(0, 2), c);
      else if (c.last.length >= 2) push(suf, c.last.slice(-2), c);
      else mid.push(c);
    }
  }

  const cache = new Map();

  function pattern(s, depth) {
    const list = [...(pre.get(s.slice(0, 2)) ?? []), ...(suf.get(s.slice(-2)) ?? []), ...mid];
    let best = null;
    let caps = null;
    for (const c of list) {
      if (best && c.score <= best.score) continue;
      if (!s.startsWith(c.first) || !s.endsWith(c.last) || !s.includes(c.longest)) continue;
      const m = c.re.exec(s);
      if (m) {
        best = c;
        caps = m.slice(1);
      }
    }
    if (!best) return null;
    const done = caps.map((x) => (depth < 2 && LETTER.test(x) ? t(x, depth + 1) : x));
    PH.lastIndex = 0;
    return best.value.replace(PH, (whole, n) => {
      const i = best.names.indexOf(n);
      return i >= 0 ? done[i] : whole;
    });
  }

  // títulos em CAIXA ALTA ("RANKING DA STAFF") casam com o texto normal do dicionário
  let upper = null;
  const caps = (s) => {
    if (s.length < 3 || s !== s.toUpperCase() || s === s.toLowerCase()) return undefined;
    if (!upper) {
      upper = new Map();
      for (const [k, v] of exact) if (!upper.has(k.toUpperCase())) upper.set(k.toUpperCase(), v.toUpperCase());
    }
    return upper.get(s);
  };
  const exactOf = (s) => exact.get(s) ?? caps(s);

  // tira os enfeites em volta e tenta de novo. Primeiro mantém a pontuação do fim
  // ("✅ Membro adicionado." → "Membro adicionado."), porque muitas frases do dicionário têm ponto.
  function deco(s, fn) {
    const m = DECO.exec(s);
    if (!m || !m[2] || (!m[1] && !m[3])) return null;
    const punct = /^[:.!?…,;]*/.exec(m[3])[0];
    if (m[1] && punct) {
      const r = fn(m[2] + punct);
      if (r != null) return m[1] + r + m[3].slice(punct.length);
    }
    const r = fn(m[2]);
    return r == null ? null : m[1] + r + m[3];
  }

  // frase exata (com ou sem enfeites) sempre ganha de molde com partes variáveis
  const one = (s, depth) => {
    const pat = (x) => pattern(x, depth);
    return exactOf(s) ?? deco(s, exactOf) ?? pat(s) ?? deco(s, pat);
  };

  function piece(s, depth, splitLines) {
    const ws = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    const body = ws[2];
    if (!body || !LETTER.test(body)) return s;
    let r = one(body, depth);
    if (r == null && splitLines && body.includes('\n')) {
      const lines = body.split('\n');
      const out = lines.map((l) => piece(l, depth, false));
      if (out.some((x, i) => x !== lines[i])) r = out.join('\n');
    }
    if (r == null && !body.includes('\n')) {
      for (const sep of SEPS) {
        if (!body.includes(sep)) continue;
        const parts = body.split(sep);
        const out = parts.map((p) => one(p.trim(), depth) ?? p);
        if (out.some((x, i) => x !== parts[i])) {
          r = out.map((x, i) => (x === parts[i] ? x : parts[i].match(/^\s*/)[0] + x + parts[i].match(/\s*$/)[0])).join(sep);
          break;
        }
      }
    }
    return r == null ? s : ws[1] + r + ws[3];
  }

  function t(s, depth = 0) {
    if (typeof s !== 'string' || !s || s.length > 8000 || !LETTER.test(s)) return s;
    if (depth === 0) {
      const hit = cache.get(s);
      if (hit !== undefined) return hit;
    }
    const r = piece(s, depth, true);
    if (depth === 0) {
      if (cache.size >= maxCache) cache.clear();
      cache.set(s, r);
    }
    return r;
  }

  return { t, has: (s) => exact.has(s), size: exact.size + mid.length + [...pre.values(), ...suf.values()].reduce((n, l) => n + l.length, 0) };
}
