// Arte dos emojis no estilo Baicon (placa preta + símbolo + "sombra dura" colorida).
// Usado pelo gerador do pacote (tools/emojis) e pelo criador de emojis do painel.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import resvg from '@resvg/resvg-js';

const { Resvg } = resvg;
const require = createRequire(import.meta.url);
const LUCIDE = path.dirname(require.resolve('lucide-static/package.json'));
const ICON_DIR = path.join(LUCIDE, 'icons');

export const PALETTE = {
  lime: '#d4ff3f',
  red: '#ff5a4e',
  amber: '#ffc53d',
  green: '#5ee08b',
  pink: '#ff7ab6',
  cream: '#efe9dc',
  blue: '#5aa9ff',
  violet: '#b18cff',
};
export const TILE = '#121211';
const B_PATH =
  'M20 14h16c7 0 11 4 11 9.5 0 3.6-2 6.2-5 7.4 3.8 1.1 6.4 4.1 6.4 8.4C48.4 45.6 44 50 36.6 50H20zm9 14h6c2.6 0 4-1.2 4-3.3s-1.4-3.2-4-3.2h-6zm0 14.6h7c2.8 0 4.3-1.3 4.3-3.6s-1.5-3.6-4.3-3.6h-7z';

export const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c ?? '');
export const isIconName = (n) => /^[a-z0-9-]{1,60}$/.test(n ?? '') && fs.existsSync(path.join(ICON_DIR, `${n}.svg`));

const innerCache = new Map();
export function iconInner(name) {
  if (!isIconName(name)) throw new Error('Símbolo não encontrado.');
  if (!innerCache.has(name)) innerCache.set(name, /<svg[^>]*>([\s\S]*)<\/svg>/.exec(fs.readFileSync(path.join(ICON_DIR, `${name}.svg`), 'utf8'))[1].trim());
  return innerCache.get(name);
}

/** SVG 128×128 do emoji. icon: nome do símbolo, 'custom:logo', 'custom:coin' ou { image: dataUri }. */
export function tileSvg({ icon, color, fill = false }) {
  const c = isHex(color) ? color : PALETTE.lime;
  let glyph;
  if (icon === 'custom:logo') glyph = `<g transform="translate(-0.5 3) scale(1.75)"><path d="${B_PATH}" fill="${c}"/></g>`;
  else if (icon === 'custom:coin')
    glyph = `<circle cx="59" cy="59" r="35" fill="${c}"/><circle cx="59" cy="59" r="27" fill="none" stroke="${TILE}" stroke-width="4"/><g transform="translate(28.4 30.2) scale(0.9)"><path d="${B_PATH}" fill="${TILE}"/></g>`;
  else if (icon?.image)
    glyph = `<clipPath id="pic"><rect x="14" y="14" width="90" height="90" rx="17"/></clipPath><image href="${icon.image}" x="14" y="14" width="90" height="90" preserveAspectRatio="xMidYMid slice" clip-path="url(#pic)"/>`;
  else {
    const f = fill ? `fill="${c}" fill-opacity="0.2"` : 'fill="none"';
    glyph = `<g transform="translate(23 23) scale(3)" color="${c}" ${f} stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${iconInner(icon)}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect x="14" y="14" width="110" height="110" rx="26" fill="${c}"/><rect x="5.5" y="5.5" width="107" height="107" rx="24.5" fill="${TILE}" stroke="${c}" stroke-width="3"/>${glyph}</svg>`;
}

export const renderPng = (svg, width = 128) => new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: true } }).render().asPng();

/** Converte qualquer imagem (data URI) para PNG quadrado de 128px (recorta o centro). */
export function squarePng(dataUri) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><image href="${dataUri}" x="0" y="0" width="128" height="128" preserveAspectRatio="xMidYMid slice"/></svg>`;
  return renderPng(svg, 128);
}

// ───────── busca de símbolos (nome + palavras-chave, aceita português) ─────────
const TAGS = JSON.parse(fs.readFileSync(path.join(LUCIDE, 'tags.json'), 'utf8'));
const ALL = fs.readdirSync(ICON_DIR).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort();
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const PT = {
  coracao: 'heart', amor: 'heart', estrela: 'star', fogo: 'flame', coroa: 'crown', espada: 'sword', escudo: 'shield', martelo: 'hammer',
  chave: 'key', cadeado: 'lock', sino: 'bell', musica: 'music', nota: 'music', jogo: 'gamepad', controle: 'gamepad', foto: 'camera',
  imagem: 'image', video: 'video', filme: 'film', livro: 'book', casa: 'house', carro: 'car', aviao: 'plane', foguete: 'rocket',
  lua: 'moon', sol: 'sun', nuvem: 'cloud', chuva: 'rain', raio: 'zap', flor: 'flower', arvore: 'tree', folha: 'leaf', gato: 'cat',
  cachorro: 'dog', cao: 'dog', peixe: 'fish', passaro: 'bird', presente: 'gift', bolo: 'cake', cafe: 'coffee', comida: 'utensils',
  dinheiro: 'dollar', moeda: 'coins', banco: 'landmark', trofeu: 'trophy', medalha: 'medal', bandeira: 'flag', alvo: 'target',
  relogio: 'clock', tempo: 'clock', calendario: 'calendar', mensagem: 'message', conversa: 'message', email: 'mail', carta: 'mail',
  telefone: 'phone', celular: 'smartphone', usuario: 'user', pessoa: 'user', pessoas: 'users', grupo: 'users', familia: 'users',
  olho: 'eye', mao: 'hand', joinha: 'thumbs-up', curtir: 'thumbs-up', certo: 'check', ok: 'check', errado: 'x', fechar: 'x', mais: 'plus',
  menos: 'minus', seta: 'arrow', lixo: 'trash', lapis: 'pencil', editar: 'pencil', engrenagem: 'settings', config: 'settings',
  busca: 'search', lupa: 'search', mapa: 'map', globo: 'globe', mundo: 'globe', robo: 'bot', fantasma: 'ghost', caveira: 'skull',
  bomba: 'bomb', diamante: 'gem', joia: 'gem', sorriso: 'smile', feliz: 'smile', triste: 'frown', raiva: 'angry', microfone: 'mic',
  fone: 'headphones', computador: 'monitor', bateria: 'battery', anexo: 'paperclip', pasta: 'folder', arquivo: 'file', aviso: 'alert',
  alerta: 'alert', ajuda: 'help', pergunta: 'help', festa: 'party', brilho: 'sparkle', magia: 'wand', coelho: 'rabbit', tartaruga: 'turtle',
  inseto: 'bug', ferramenta: 'wrench', luz: 'lightbulb', ideia: 'lightbulb', escola: 'school', saude: 'heart-pulse', remedio: 'pill',
  dado: 'dice', cartas: 'club', xadrez: 'chess', bola: 'volleyball', futebol: 'goal', copa: 'trophy', montanha: 'mountain',
  praia: 'palmtree', neve: 'snowflake', natal: 'tree-pine', fogos: 'party', planeta: 'orbit', ancora: 'anchor', navio: 'ship',
  bicicleta: 'bike', trem: 'train', onibus: 'bus', loja: 'store', sacola: 'shopping-bag', carrinho: 'shopping-cart', etiqueta: 'tag',
  cracha: 'badge', escudos: 'shield', policia: 'siren', sirene: 'siren', radio: 'radio', tv: 'tv', pincel: 'brush', tinta: 'paint',
  cor: 'palette', paleta: 'palette', camisa: 'shirt', oculos: 'glasses', chapeu: 'hat', anel: 'gem', beijo: 'heart', abraco: 'heart-handshake',
};

/** Busca símbolos por nome/palavra-chave (pt ou en). Sem termo = sugestões. */
export function searchIcons(q, limit = 60) {
  const raw = norm(q);
  const SUGGEST = ['heart', 'star', 'flame', 'crown', 'sword', 'shield', 'gem', 'rocket', 'ghost', 'skull', 'cat', 'dog', 'music', 'gamepad-2', 'zap', 'moon', 'sun', 'gift', 'trophy', 'party-popper', 'sparkles', 'smile', 'thumbs-up', 'coffee'];
  let names;
  if (!raw) names = SUGGEST.filter((n) => ALL.includes(n));
  else {
    const terms = [...new Set([raw, PT[raw], ...raw.split(/\s+/).map((w) => PT[w])].filter(Boolean))];
    const score = (n) => {
      const parts = n.split('-');
      const tags = (TAGS[n] ?? []).map(norm);
      let best = 0;
      for (const t of terms) {
        if (n === t) best = Math.max(best, 100);
        else if (parts[0] === t) best = Math.max(best, 90);
        else if (parts.includes(t)) best = Math.max(best, 75);
        else if (parts.some((p) => p.startsWith(t)) && t.length >= 3) best = Math.max(best, 60);
        else if (tags.includes(t)) best = Math.max(best, 50);
        else if (t.length >= 4 && tags.some((g) => g.split(/\s+/).includes(t))) best = Math.max(best, 35);
      }
      return best;
    };
    names = ALL.map((n) => [n, score(n)])
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)
      .map(([n]) => n);
  }
  return names.slice(0, limit).map((name) => ({ name, inner: iconInner(name) }));
}

export const iconCount = () => ALL.length;
