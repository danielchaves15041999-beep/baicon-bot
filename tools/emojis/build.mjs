// Gera o pacote de emojis: SVG + PNG 128px em dashboard/public/emojis, manifesto e folha de prévia.
// Uso: node tools/emojis/build.mjs
// A arte vem de bot/src/lib/emojiart.js — o mesmo código do criador de emojis do painel.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PACK, COLORS } from './pack.mjs';
import { tileSvg as artTile, renderPng, iconInner } from '../../bot/src/lib/emojiart.js';
import * as simpleIcons from 'simple-icons';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const out = path.join(root, 'dashboard', 'public', 'emojis');
fs.mkdirSync(out, { recursive: true });

const WHITE = '#ffffff';
const plainSvg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">${inner}</svg>`;
export function tileSvg(item) {
  // logo de rede: glifo branco, sem placa (fica bonito dentro de botão cinza)
  if (item.icon.startsWith('brand:')) {
    const icon = simpleIcons[item.icon.slice(6)];
    if (!icon) throw new Error(`logo ${item.icon} não existe no simple-icons`);
    return plainSvg(`<g transform="translate(10 10) scale(4.5)"><path d="${icon.path}" fill="${WHITE}"/></g>`);
  }
  // símbolo do Lucide sem placa (contorno, ou preenchido na cor)
  if (item.icon.startsWith('plain')) {
    const filled = item.icon.startsWith('plain-fill:');
    const c = filled ? COLORS[item.color] : WHITE;
    return plainSvg(`<g transform="translate(10 10) scale(4.5)" fill="${filled ? c : 'none'}" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${iconInner(item.icon.split(':')[1])}</g>`);
  }
  return artTile({ icon: item.icon, color: COLORS[item.color], fill: item.fill });
}

const manifest = [];
for (const item of PACK) {
  const svg = tileSvg(item);
  fs.writeFileSync(path.join(out, `${item.name}.svg`), svg);
  const png = renderPng(svg, 128);
  if (png.length > 256 * 1024) throw new Error(`${item.name} passou de 256 KB`);
  fs.writeFileSync(path.join(out, `${item.name}.png`), png);
  manifest.push({ key: item.key, name: item.name, label: item.label, category: item.category, color: COLORS[item.color], fallback: item.fallback });
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
fs.writeFileSync(path.join(root, 'bot', 'src', 'data', 'emoji-pack.json'), JSON.stringify(manifest, null, 2));

// folha de prévia: fundo escuro e claro (como no Discord), tamanho normal e grande
const cols = 10;
const cell = 92;
const rows = Math.ceil(PACK.length / cols);
const pad = 40;
const sheetW = cols * cell + pad * 2;
const block = rows * cell + 70;
const sheet = [`<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${block * 2 + pad}" viewBox="0 0 ${sheetW} ${block * 2 + pad}">`];
for (const [bi, bg, fg, title] of [
  [0, '#313338', '#dbdee1', 'TEMA ESCURO DO DISCORD'],
  [1, '#ffffff', '#2e3338', 'TEMA CLARO DO DISCORD'],
]) {
  const y0 = bi * block + (bi ? pad : 0);
  sheet.push(`<rect x="0" y="${y0}" width="${sheetW}" height="${block}" fill="${bg}"/>`);
  sheet.push(`<text x="${pad}" y="${y0 + 42}" font-family="Consolas, monospace" font-size="16" letter-spacing="2" fill="${fg}">BAICON • ${PACK.length} EMOJIS • ${title}</text>`);
  PACK.forEach((item, i) => {
    const x = pad + (i % cols) * cell;
    const y = y0 + 64 + Math.floor(i / cols) * cell;
    const data = Buffer.from(tileSvg(item)).toString('base64');
    sheet.push(`<image x="${x + 6}" y="${y}" width="56" height="56" href="data:image/svg+xml;base64,${data}"/>`);
    sheet.push(`<image x="${x + 66}" y="${y + 34}" width="22" height="22" href="data:image/svg+xml;base64,${data}"/>`);
    sheet.push(`<text x="${x + 6}" y="${y + 74}" font-family="Consolas, monospace" font-size="10" fill="${fg}" opacity="0.75">${item.key}</text>`);
  });
}
sheet.push('</svg>');
const preview = path.join(here, 'preview.png');
fs.writeFileSync(preview, renderPng(sheet.join('\n'), sheetW * 2));
console.log(`✔ ${PACK.length} emojis gerados em ${path.relative(root, out)}`);
console.log(`✔ prévia: ${path.relative(root, preview)}`);
