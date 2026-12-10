// Imagem de boas-vindas no estilo Baicon: fundo liso (ou a imagem que o servidor escolheu, escurecida),
// foto com "sombra dura" na cor escolhida, título largo em caixa alta e rótulos em fonte mono.
// Sem degradê e sem brilho.
import resvg from '@resvg/resvg-js';
import { pieces, widthOf, line, avatarData } from './tellcard.js';
import { tr } from './i18n.js';

const { Resvg } = resvg;
const C = { bg: '#0d0d0c', line: '#2b2b27', paper: '#efe9dc', muted: '#8d897e', soft: '#cfc9bb', ghost: '#2b2b27', ghostFg: '#5c5a53' };
export const CARD_W = 1000;
export const CARD_H = 360;

/** Corta com "…" até caber em `max` pixels. */
function fit(str, size, weight, max) {
  let s = tr(String(str ?? ''));
  while (s.length > 1 && widthOf(pieces(s, size, weight)) > max) s = `${s.slice(0, -2)}…`;
  return s;
}
const txt = (str, x, y, size, weight, fill, max) => line(fit(str, size, weight, max), x, y, size, weight, fill).svg;
/** Texto grande: diminui a letra até caber (só corta se nem no menor tamanho couber). */
function bigText(str, x, y, sizes, weight, color, max) {
  const s = tr(String(str ?? ''));
  const size = sizes.find((z) => widthOf(pieces(s, z, weight)) <= max) ?? sizes.at(-1);
  return txt(s, x, y, size, weight, color, max);
}
const isHexColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const fill = (s, vars) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/**
 * @param {object} o
 * @param {string} o.avatar URL da foto
 * @param {string} o.name nome que aparece (apelido no servidor)
 * @param {string} o.server nome do servidor
 * @param {object} o.card welcome.card { title, subtitle, background, color, shape }
 * @param {object} o.vars variáveis do texto ({username} {displayname} {server} {count} {id})
 * @param {string} o.accent cor padrão (#hex) quando o card não tem cor própria
 */
export async function renderWelcomeCard(o) {
  const W = CARD_W;
  const H = CARD_H;
  const card = o.card ?? {};
  const acc = isHexColor(card.color) ? card.color : isHexColor(o.accent) ? o.accent : '#d4ff3f';
  const [img, bg] = await Promise.all([avatarData(o.avatar), /^https?:\/\//.test(card.background ?? '') ? avatarData(card.background) : null]);
  const parts = [
    `<clipPath id="card"><rect width="${W}" height="${H}" rx="22"/></clipPath>`,
    `<g clip-path="url(#card)">`,
    `<rect width="${W}" height="${H}" fill="${C.bg}"/>`,
  ];
  if (bg) parts.push(`<image href="${bg}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`, `<rect width="${W}" height="${H}" fill="${C.bg}" fill-opacity="0.62"/>`);
  else for (let x = 40; x < W; x += 40) parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#151514" stroke-width="1"/>`); // grade bem leve no fundo liso
  parts.push('</g>', `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="21" fill="none" stroke="${C.line}" stroke-width="2"/>`);

  // foto com sombra dura
  const s = 196;
  const ax = 64;
  const ay = (H - s) / 2;
  const round = card.shape !== 'square';
  const shape = (x, y, extra = '') => (round ? `<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s / 2}" ${extra}/>` : `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="26" ${extra}/>`);
  parts.push(shape(ax + 10, ay + 10, `fill="${acc}"`));
  if (img) parts.push(`<clipPath id="av">${shape(ax, ay)}</clipPath>`, `<image href="${img}" x="${ax}" y="${ay}" width="${s}" height="${s}" clip-path="url(#av)" preserveAspectRatio="xMidYMid slice"/>`);
  else {
    const cx = ax + s / 2;
    parts.push(shape(ax, ay, `fill="${C.ghost}"`), `<circle cx="${cx}" cy="${ay + s * 0.4}" r="${s * 0.18}" fill="${C.ghostFg}"/>`, `<path d="M${cx - s * 0.3} ${ay + s * 0.86}a${s * 0.3} ${s * 0.24} 0 0 1 ${s * 0.6} 0z" fill="${C.ghostFg}"/>`);
  }
  parts.push(shape(ax, ay, `fill="none" stroke="${C.bg}" stroke-width="5"`));

  // textos
  const x = ax + s + 64;
  const max = W - x - 56;
  const vars = o.vars ?? {};
  parts.push(`<rect x="${x}" y="88" width="10" height="10" fill="${acc}"/>`);
  parts.push(txt(String(o.server ?? '').toUpperCase(), x + 20, 98, 15, 'monobold', C.muted, max - 20));
  parts.push(bigText(fill(card.title || 'BEM-VINDO(A)', vars).toUpperCase(), x - 2, 172, [58, 50, 44, 38], 'black', C.paper, max));
  parts.push(bigText(o.name, x, 226, [34, 30, 26], 'bold', acc, max));
  parts.push(`<line x1="${x}" y1="252" x2="${W - 56}" y2="252" stroke="${C.line}" stroke-width="2"/>`);
  const sub = fill(card.subtitle ?? '', vars).trim();
  if (sub) parts.push(txt(sub, x, 286, 19, 'mono', C.soft, max));

  return new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`, { fitTo: { mode: 'width', value: W } }).render().asPng();
}
