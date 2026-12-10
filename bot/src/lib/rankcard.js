// Imagens do ranking da staff no estilo Baicon: fundo preto, contorno fino, "sombra dura"
// na cor de cada área, títulos largos em caixa alta e rótulos em fonte mono. Sem brilho e sem degradê.
import resvg from '@resvg/resvg-js';
import { pieces, widthOf, line, avatarData, timeLabel } from './tellcard.js';
import { tr } from './i18n.js';

const { Resvg } = resvg;
const C = { bg: '#0d0d0c', box: '#141413', line: '#2b2b27', paper: '#efe9dc', muted: '#8d897e', ghost: '#2b2b27', ghostFg: '#5c5a53' };
export const AREA_COLORS = { chat: '#d4ff3f', call: '#ff7ab6', recmig: '#ffc53d', fam: '#5aa9ff', meta: '#b18cff' };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Corta o texto com "…" até caber em `max`. */
function fit(str, size, weight, max) {
  let s = String(str ?? '');
  while (s.length > 1 && widthOf(pieces(s, size, weight)) > max) s = `${s.slice(0, -2)}…`;
  return s;
}
// traduz antes de cortar, para o corte valer para o texto que aparece
const t = (str, x, y, size, weight, fill, anchor, max) => {
  const s = tr(String(str ?? ''));
  return line(max ? fit(s, size, weight, max) : s, x, y, size, weight, fill, anchor).svg;
};

let clipSeq = 0;
/** Foto quadrada de cantos arredondados (ou silhueta). */
function pic(x, y, s, data, rx = 10) {
  const id = `c${++clipSeq}`;
  if (data)
    return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${rx}"/></clipPath><image href="${data}" x="${x}" y="${y}" width="${s}" height="${s}" clip-path="url(#${id})" preserveAspectRatio="xMidYMid slice"/>`;
  const cx = x + s / 2;
  const cy = y + s / 2;
  return `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${rx}" fill="${C.ghost}"/><circle cx="${cx}" cy="${cy - s * 0.1}" r="${s * 0.18}" fill="${C.ghostFg}"/><path d="M${cx - s * 0.3} ${y + s * 0.86}a${s * 0.3} ${s * 0.24} 0 0 1 ${s * 0.6} 0z" fill="${C.ghostFg}"/>`;
}

const render = (W, H, parts, scale = 2) =>
  new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`, { fitTo: { mode: 'width', value: W * scale } }).render().asPng();

/** Cabeçalho comum: rótulo mono, título largo e data à direita. */
function header(W, { kicker, title, right, accent }) {
  return [
    `<rect x="40" y="33" width="8" height="8" fill="${accent}"/>`,
    t(kicker, 56, 41, 11.5, 'monobold', C.muted),
    t(title, 38, 84, 34, 'black', C.paper),
    right ? t(right, W - 40, 41, 11.5, 'mono', C.muted, 'end', 300) : '',
    t(timeLabel(), W - 40, 84, 14, 'bold', C.paper, 'end'),
    `<line x1="40" y1="106" x2="${W - 40}" y2="106" stroke="${C.line}" stroke-width="1.5"/>`,
  ];
}

/**
 * Painel com as 3 áreas (top 3 de cada).
 * @param {{ guildName: string, areas: { key: string, title: string, unit: string, rows: { name: string, avatar?: string, value: string }[] }[] }} o
 */
export async function renderRankPanel(o) {
  const W = 900;
  const H = 520;
  const colW = 260;
  const gap = 20;
  const top = 132;
  const colH = 318;
  const imgs = await Promise.all(o.areas.map((a) => Promise.all(a.rows.slice(0, 3).map((r) => avatarData(r.avatar)))));
  const parts = [`<rect width="${W}" height="${H}" rx="18" fill="${C.bg}"/>`, ...header(W, { kicker: 'STAFF · AO VIVO · ATUALIZA A CADA 5 MIN', title: 'RANKING DA STAFF', right: o.guildName.toUpperCase(), accent: AREA_COLORS.chat })];

  o.areas.forEach((a, i) => {
    const x = 40 + i * (colW + gap);
    const acc = AREA_COLORS[a.key] ?? AREA_COLORS.chat;
    const [first, second, third] = a.rows;
    const cx = x + colW / 2;
    // sombra dura + caixa
    parts.push(`<rect x="${x + 6}" y="${top + 6}" width="${colW}" height="${colH}" rx="10" fill="${acc}"/>`);
    parts.push(`<rect x="${x}" y="${top}" width="${colW}" height="${colH}" rx="10" fill="${C.box}" stroke="${C.line}" stroke-width="2"/>`);
    // título da área
    parts.push(t(String(i + 1).padStart(2, '0'), x + 18, top + 30, 12, 'monobold', acc));
    parts.push(t(a.title.toUpperCase(), x + 44, top + 31, 16, 'black', C.paper, 'start', colW - 60));
    parts.push(`<line x1="${x + 18}" y1="${top + 46}" x2="${x + colW - 18}" y2="${top + 46}" stroke="${C.line}" stroke-width="1.5"/>`);
    // 1º lugar
    const s = 84;
    const py = top + 62;
    parts.push(`<rect x="${cx - s / 2 + 4}" y="${py + 4}" width="${s}" height="${s}" rx="12" fill="${acc}"/>`);
    parts.push(pic(cx - s / 2, py, s, imgs[i][0], 12));
    parts.push(`<rect x="${cx - s / 2}" y="${py}" width="${s}" height="${s}" rx="12" fill="none" stroke="${C.bg}" stroke-width="2"/>`);
    parts.push(`<rect x="${cx + s / 2 - 22}" y="${py - 8}" width="30" height="20" rx="4" fill="${acc}"/>`);
    parts.push(t('#1', cx + s / 2 - 7, py + 6.5, 12, 'monobold', C.bg, 'middle'));
    parts.push(t(first?.name ?? 'Ninguém ainda', cx, py + s + 30, 18, 'bold', first ? C.paper : C.muted, 'middle', colW - 36));
    parts.push(t(first?.value ?? '—', cx, py + s + 64, 28, 'black', acc, 'middle', colW - 36));
    parts.push(t(a.unit.toUpperCase(), cx, py + s + 82, 10.5, 'mono', C.muted, 'middle', colW - 36));
    // 2º e 3º
    const ry = top + colH - 66;
    parts.push(`<line x1="${x + 18}" y1="${ry - 14}" x2="${x + colW - 18}" y2="${ry - 14}" stroke="${C.line}" stroke-width="1.5"/>`);
    [second, third].forEach((r, j) => {
      const yy = ry + j * 30;
      parts.push(t(`0${j + 2}`, x + 18, yy + 4, 11, 'monobold', C.muted));
      parts.push(pic(x + 42, yy - 11, 22, imgs[i][j + 1], 5));
      parts.push(t(r?.name ?? '—', x + 72, yy + 5, 13.5, 'bold', r ? C.paper : C.muted, 'start', colW - 160));
      if (r) parts.push(t(r.value, x + colW - 18, yy + 5, 12, 'monobold', C.paper, 'end', 80));
    });
  });

  parts.push(t('USE OS BOTÕES PARA VER O TOP 10 DE CADA ÁREA', 40, H - 30, 11, 'mono', C.muted));
  parts.push(t('BAICON', W - 40, H - 29, 13, 'black', AREA_COLORS.chat, 'end'));
  return render(W, H, parts);
}

/**
 * Lista Top N de uma área.
 * @param {{ key: string, title: string, unit: string, guildName: string, rows: { name: string, avatar?: string, value: string, sub?: string }[] }} o
 */
export async function renderTopList(o) {
  const W = 640;
  const rowH = 54;
  const top = 128;
  const rows = o.rows.slice(0, 10);
  const H = top + Math.max(1, rows.length) * rowH + 56;
  const acc = AREA_COLORS[o.key] ?? AREA_COLORS.chat;
  const imgs = await Promise.all(rows.map((r) => avatarData(r.avatar)));
  const parts = [`<rect width="${W}" height="${H}" rx="18" fill="${C.bg}"/>`, ...header(W, { kicker: `TOP ${rows.length || 10} · ${o.unit.toUpperCase()}`, title: o.title.toUpperCase(), right: o.guildName.toUpperCase(), accent: acc })];
  if (!rows.length) parts.push(t('Ninguém pontuou nesta área ainda.', 40, top + 32, 15, 'regular', C.muted));
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    const podium = i < 3;
    if (podium) parts.push(`<rect x="44" y="${y + 3}" width="${W - 80}" height="${rowH - 8}" rx="8" fill="${acc}"/>`);
    parts.push(`<rect x="40" y="${y}" width="${W - 80}" height="${rowH - 8}" rx="8" fill="${C.box}" stroke="${podium ? acc : C.line}" stroke-width="1.5"/>`);
    parts.push(t(String(i + 1).padStart(2, '0'), 58, y + 29, 14, 'monobold', podium ? acc : C.muted));
    parts.push(pic(92, y + 7, 32, imgs[i], 7));
    parts.push(t(r.name, 136, y + (r.sub ? 22 : 29), 15.5, 'bold', C.paper, 'start', 280));
    if (r.sub) parts.push(t(r.sub, 136, y + 38, 11, 'mono', C.muted, 'start', 280));
    parts.push(t(r.value, W - 58, y + 29, 16, 'black', podium ? acc : C.paper, 'end', 170));
  });
  parts.push(t('BAICON', W - 40, H - 22, 12, 'black', acc, 'end'));
  return render(W, H, parts);
}

export { esc };
