// Gera a imagem do cartão de Tellonym (PNG) — estilo do app: cartão branco, "Anônimo",
// selo "Marcados" com nome + foto, mensagem e rodapé. Tema escuro opcional (Baicon).
// O texto é desenhado direto dos contornos da fonte (medida exata) e os emojis usam o
// Twemoji — o mesmo visual de emoji do Discord.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import opentype from 'opentype.js';
import resvg from '@resvg/resvg-js';
import { tr } from './i18n.js';

const { Resvg } = resvg;
const require = createRequire(import.meta.url);
const TWEMOJI_DIR = path.dirname(require.resolve('@twemoji/svg/package.json'));

const W = 560; // largura em unidades de design (a imagem sai em 2×)
const PAD = 24;

export const THEMES = {
  claro: { bg: '#ffffff', text: '#111111', muted: '#8a8a8a', line: '#e7e7e7', pill: '#2b2b2b', pillText: '#ffffff', ghost: '#dcdcdc', ghostFg: '#ffffff' },
  escuro: { bg: '#141413', text: '#efe9dc', muted: '#8d897e', line: '#2b2b27', pill: '#d4ff3f', pillText: '#0d0d0c', ghost: '#2b2b27', ghostFg: '#8d897e' },
};

// ───────── fontes (Windows: Segoe UI; Linux: DejaVu) ─────────
const FONT_FILES = {
  regular: ['C:/Windows/Fonts/segoeui.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
  bold: ['C:/Windows/Fonts/segoeuib.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
  black: ['C:/Windows/Fonts/seguibl.ttf', 'C:/Windows/Fonts/segoeuib.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
  mono: ['C:/Windows/Fonts/consola.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'],
  monobold: ['C:/Windows/Fonts/consolab.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'],
  fallback: ['C:/Windows/Fonts/seguisym.ttf', 'C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
};
const fontCache = new Map();
function loadFont(file) {
  if (fontCache.has(file)) return fontCache.get(file);
  let font = null;
  try {
    const b = fs.readFileSync(file);
    font = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  } catch {
    font = null;
  }
  fontCache.set(file, font);
  return font;
}
const fontsFor = (weight) => [...FONT_FILES[weight], ...FONT_FILES.fallback].map(loadFont).filter(Boolean);

// ───────── emojis (Twemoji) ─────────
const segmenter = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
const isEmoji = (g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(g);
const emojiCache = new Map();
function emojiData(g) {
  if (emojiCache.has(g)) return emojiCache.get(g);
  const cps = [...g].map((c) => c.codePointAt(0).toString(16));
  const candidates = [cps.includes('200d') ? cps : cps.filter((c) => c !== 'fe0f'), cps, cps.filter((c) => c !== 'fe0f')].map((a) => a.join('-'));
  let data = null;
  for (const name of candidates) {
    const file = path.join(TWEMOJI_DIR, `${name}.svg`);
    if (fs.existsSync(file)) {
      data = `data:image/svg+xml;base64,${fs.readFileSync(file).toString('base64')}`;
      break;
    }
  }
  emojiCache.set(g, data);
  return data;
}

const EMOJI_SCALE = 1.18;

/** Quebra o texto em pedaços (texto por fonte, emoji ou espaço) com largura exata. */
export function pieces(str, size, weight) {
  const fonts = fontsFor(weight);
  const out = [];
  for (const { segment: g } of segmenter.segment(String(str ?? ''))) {
    if (g === '\n') {
      out.push({ type: 'br' });
      continue;
    }
    if (isEmoji(g) && emojiData(g)) {
      out.push({ type: 'emoji', g, width: size * EMOJI_SCALE + 2 });
      continue;
    }
    const font = fonts.find((f) => [...g].every((c) => /\p{M}|\u200d|\ufe0f/u.test(c) || f.charToGlyphIndex(c) > 0)) ?? fonts[0];
    out.push({ type: /\s/.test(g) ? 'space' : 'text', g, font, width: font ? font.getAdvanceWidth(g, size, { kerning: false }) : size * 0.5 });
  }
  return out;
}
export const widthOf = (ps) => ps.reduce((a, p) => a + (p.width ?? 0), 0);

/** Desenha uma sequência de pedaços a partir de (x, y) — y é a linha de base. */
function drawPieces(ps, x, y, size, fill) {
  const svg = [];
  let cx = x;
  let run = null;
  const flush = () => {
    if (run?.str && run.font) svg.push(`<path d="${run.font.getPath(run.str, run.x, y, size, { kerning: false }).toPathData(2)}" fill="${fill}"/>`);
    run = null;
  };
  for (const p of ps) {
    if (p.type === 'emoji') {
      flush();
      const s = size * EMOJI_SCALE;
      svg.push(`<image href="${emojiData(p.g)}" x="${(cx + 1).toFixed(2)}" y="${(y - s * 0.84).toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}"/>`);
    } else if (p.type === 'text' || p.type === 'space') {
      if (!run || run.font !== p.font) {
        flush();
        run = { font: p.font, str: '', x: cx };
      }
      run.str += p.g;
    }
    cx += p.width ?? 0;
  }
  flush();
  return svg.join('');
}

/** Texto em uma linha, alinhado à esquerda ou à direita. */
export function line(str, x, y, size, weight, fill, anchor = 'start') {
  const ps = pieces(tr(String(str ?? '')), size, weight);
  const w = widthOf(ps);
  return { svg: drawPieces(ps, anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x, y, size, fill), width: w };
}

/** Quebra o texto em linhas que cabem em `max`. */
function wrap(str, size, max, maxLines = 16) {
  const all = pieces(tr(String(str ?? '')), size, 'regular');
  const lines = [];
  let cur = [];
  let word = [];
  const curW = () => widthOf(cur);
  const pushWord = () => {
    if (!word.length) return;
    if (curW() + widthOf(word) <= max || !cur.some((p) => p.type !== 'space')) {
      cur.push(...word);
    } else {
      while (cur.length && cur.at(-1).type === 'space') cur.pop();
      lines.push(cur);
      cur = word.filter((p, i) => !(i === 0 && p.type === 'space'));
    }
    // palavra maior que a linha: quebra por caractere
    while (widthOf(cur) > max && cur.length > 1) {
      const head = [];
      while (cur.length && widthOf([...head, cur[0]]) <= max) head.push(cur.shift());
      if (!head.length) head.push(cur.shift());
      lines.push(head);
    }
    word = [];
  };
  for (const p of all) {
    if (p.type === 'br') {
      pushWord();
      lines.push(cur);
      cur = [];
    } else if (p.type === 'space') {
      pushWord();
      word = [p];
    } else word.push(p);
  }
  pushWord();
  lines.push(cur);
  while (lines.length > 1 && !lines.at(-1).length) lines.pop();
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = [...lines[maxLines - 1].slice(0, -2), ...pieces('…', size, 'regular')];
  }
  return lines;
}

export async function avatarData(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || 'image/png';
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch {
    return null;
  }
}

function avatar(cx, cy, r, data, t, id) {
  if (data)
    return `<clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><image href="${data}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" clip-path="url(#${id})" preserveAspectRatio="xMidYMid slice"/>`;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${t.ghost}"/><circle cx="${cx}" cy="${cy - r * 0.22}" r="${r * 0.34}" fill="${t.ghostFg}"/><path d="M${cx - r * 0.62} ${cy + r * 0.72}a${r * 0.62} ${r * 0.5} 0 0 1 ${r * 1.24} 0z" fill="${t.ghostFg}"/>`;
}

export function timeLabel(date = new Date()) {
  const fmt = (o) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(date);
  return `${fmt({ day: '2-digit', month: '2-digit' })} às ${fmt({ hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * @param {object} o
 * @param {string} o.text            mensagem
 * @param {string} o.authorName      "Anônimo" ou nome de quem enviou/respondeu
 * @param {string} [o.authorAvatar]  URL (vazio = silhueta anônima)
 * @param {string} [o.tagLabel]      "Marcados" / "Respondendo"
 * @param {string} [o.tagName]       nome no selo
 * @param {string} [o.tagAvatar]     URL da foto no selo
 * @param {'claro'|'escuro'} [o.theme]
 * @param {string} [o.footer]        texto do rodapé (padrão: data e hora)
 */
export async function renderTellCard(o) {
  const t = THEMES[o.theme] ?? THEMES.claro;
  const [authorImg, tagImg] = await Promise.all([avatarData(o.authorAvatar), avatarData(o.tagAvatar)]);
  const size = 17;
  const lh = 25;
  const lines = wrap(o.text, size, W - PAD * 2);
  const top = 92;
  const lastBase = top + (lines.length - 1) * lh;
  const divider = lastBase + 24;
  const H = divider + 46;
  const right = W - PAD;

  const parts = [`<rect width="${W}" height="${H}" rx="14" fill="${t.bg}"/>`];
  parts.push(avatar(PAD + 16, 40, 16, authorImg, t, 'a1'));
  const maxName = o.tagName ? 230 : W - PAD * 2 - 50;
  let author = String(o.authorName ?? 'Anônimo');
  while (author.length > 3 && widthOf(pieces(author, 16.5, 'bold')) > maxName) author = `${author.slice(0, -2)}…`;
  parts.push(line(author, PAD + 42, 46, 16.5, 'bold', t.text).svg);

  if (o.tagName) {
    parts.push(line(o.tagLabel ?? 'Marcados', right, 25, 11, 'bold', t.text, 'end').svg);
    let name = String(o.tagName);
    while (name.length > 3 && widthOf(pieces(name, 11, 'bold')) > 200) name = `${name.slice(0, -2)}…`;
    const avR = 11;
    const pillRight = right - avR * 2 - 5;
    const label = line(name, pillRight - 6, 47, 11, 'bold', t.pillText, 'end');
    parts.push(`<rect x="${(pillRight - label.width - 12).toFixed(2)}" y="33" width="${(label.width + 12).toFixed(2)}" height="20" rx="4" fill="${t.pill}"/>`);
    parts.push(label.svg);
    parts.push(avatar(right - avR, 43, avR, tagImg, t, 'a2'));
  }

  lines.forEach((ps, i) => parts.push(drawPieces(ps, PAD, top + i * lh, size, t.text)));

  parts.push(`<line x1="${PAD}" y1="${divider}" x2="${right}" y2="${divider}" stroke="${t.line}" stroke-width="1.2"/>`);
  parts.push(
    `<g transform="translate(${PAD} ${divider + 14}) scale(0.78)" fill="none" stroke="${t.text}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/><path d="M7 11h10"/><path d="M7 15h6"/><path d="M7 7h8"/></g>`,
  );
  parts.push(line(o.footer ?? timeLabel(), right, divider + 29, 12, 'regular', t.muted, 'end').svg);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
  return new Resvg(svg, { fitTo: { mode: 'width', value: W * 2 } }).render().asPng();
}
