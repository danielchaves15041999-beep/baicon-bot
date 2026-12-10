// Emojis criados pelo painel: no estilo Baicon (símbolo + cor) ou a partir de uma imagem enviada.
// Destino "bot" = emoji de aplicação (não gasta espaço do servidor); "server" = emoji do servidor.
import { getState, setState } from '../db/database.js';
import { tileSvg, renderPng, squarePng, isHex, isIconName } from './emojiart.js';
import { trackAppEmoji } from './emojis.js';
import { planLimit } from './plans.js';

const MAX_BYTES = 256 * 1024; // limite do Discord para emojis
const MAX_PER_GUILD = 50;
const DATA_URI = /^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/;

export class EmojiError extends Error {}

export function cleanName(name) {
  const n = String(name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  if (n.length < 2) throw new EmojiError('Dê um nome com pelo menos 2 letras (a-z, 0-9, _).');
  return n;
}

const prefixFor = (guildId) => `g${guildId.slice(-5)}`;
export const customList = (guildId) => getState(guildId, 'customEmojis', []);

/** Gera o PNG do emoji a partir do pedido do painel. */
export function buildImage({ mode, icon, color, fill, image, frame }) {
  if (mode === 'style') {
    if (!isIconName(icon)) throw new EmojiError('Escolha um símbolo.');
    if (!isHex(color)) throw new EmojiError('Cor inválida.');
    return { buffer: renderPng(tileSvg({ icon, color, fill: !!fill })), animated: false };
  }
  const m = DATA_URI.exec(image ?? '');
  if (!m) throw new EmojiError('Envie uma imagem PNG, JPG, GIF ou WEBP.');
  const raw = Buffer.from(m[2], 'base64');
  if (frame) {
    if (!isHex(color)) throw new EmojiError('Cor inválida.');
    return { buffer: renderPng(tileSvg({ icon: { image }, color })), animated: false };
  }
  // GIF pequeno continua animado; o resto vira PNG quadrado de 128px
  if (m[1] === 'gif' && raw.length <= MAX_BYTES) return { buffer: raw, animated: true };
  const png = squarePng(image);
  if (png.length > MAX_BYTES) throw new EmojiError('Imagem grande demais mesmo depois de reduzir.');
  return { buffer: png, animated: false };
}

export async function createCustomEmoji(guild, body, byId) {
  const name = cleanName(body.name);
  const { buffer } = buildImage(body);
  if (body.target === 'server') {
    try {
      const e = await guild.emojis.create({ attachment: buffer, name, reason: 'Criado pelo painel' });
      return { id: e.id, name: e.name, animated: e.animated, where: 'server', code: e.toString() };
    } catch (err) {
      throw new EmojiError(err.code === 30008 ? 'O servidor não tem mais espaço de emoji.' : `O Discord recusou: ${err.message}`);
    }
  }
  const list = customList(guild.id);
  const max = planLimit(guild.id, 'emojis');
  if (list.length >= max) throw new EmojiError(`O plano deste servidor deixa criar até ${max} emojis próprios.`);
  const appName = `${prefixFor(guild.id)}_${name}`.slice(0, 32);
  if (list.some((e) => e.name === appName)) throw new EmojiError('Já existe um emoji com esse nome.');
  let e;
  try {
    e = await guild.client.application.emojis.create({ attachment: buffer, name: appName });
  } catch (err) {
    throw new EmojiError(`O Discord recusou: ${err.message}`);
  }
  trackAppEmoji(e.id);
  const item = { id: e.id, name: e.name, label: name, animated: !!e.animated, createdAt: Date.now(), by: byId };
  setState(guild.id, 'customEmojis', [...list, item]);
  return { ...item, where: 'bot', code: `<${item.animated ? 'a' : ''}:${item.name}:${item.id}>` };
}

export async function deleteCustomEmoji(guild, id) {
  const list = customList(guild.id);
  const item = list.find((e) => e.id === id);
  if (!item) throw new EmojiError('Emoji não encontrado.');
  await guild.client.application.emojis.delete(id).catch(() => null);
  trackAppEmoji(id, false);
  setState(guild.id, 'customEmojis', list.filter((e) => e.id !== id));
  return item;
}

export { MAX_PER_GUILD };
