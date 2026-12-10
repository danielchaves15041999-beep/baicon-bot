// Emojis próprios do Baicon (emojis de APLICAÇÃO: ficam no bot e funcionam em qualquer servidor,
// sem gastar os espaços de emoji do servidor). Enviados automaticamente ao iniciar.
//   import { E } from './emojis.js';  `${E.ban} Banimento`  → <:bc_ban:123…> (ou 🔨 se ainda não carregou)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ROOT_DIR } from '../config.js';
import { getGuildConfig } from '../db/database.js';

/** Servidor da interação atual — permite trocar os emojis dos botões por servidor sem passar o id adiante. */
export const emojiContext = new AsyncLocalStorage();

// sem importar o logger para não criar dependência circular (logger → ui → emojis)
const log = { info: (...a) => console.log('[info]', ...a), warn: (...a) => console.warn('[aviso]', ...a) };

export const EMOJI_DIR = path.join(ROOT_DIR, 'dashboard', 'public', 'emojis');
const manifestFile = fileURLToPath(new URL('../data/emoji-pack.json', import.meta.url));

export const PACK = (() => {
  try {
    return JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  } catch {
    return [];
  }
})();

const fallback = new Map(PACK.map((p) => [p.key, p.fallback]));
const loaded = new Map(); // key → "<:bc_key:id>"

/**
 * E.ban, E.ok, E.coin… — o emoji que o servidor escolheu no painel (Emojis → Emojis do bot),
 * senão o emoji próprio do pacote, senão o unicode equivalente.
 */
export const E = new Proxy({}, { get: (_, key) => (typeof key === 'string' ? packEmoji(key) ?? '' : undefined) });

/** Troca feita no painel para um emoji do pacote (vale só no servidor da interação/evento atual). */
function overrideFor(key) {
  const guildId = emojiContext.getStore()?.guildId;
  if (!guildId) return null;
  const o = getGuildConfig(guildId).appearance.buttonEmojis?.[key];
  return o ? plainResolve(o) : null;
}
/** Emoji do pacote já com a troca do servidor. */
export function packEmoji(key) {
  return overrideFor(key) ?? loaded.get(key) ?? fallback.get(key) ?? null;
}
/**
 * Roda `fn` sabendo qual é o servidor (emojis e cores trocados no painel valem dentro dela).
 * `system` (ex.: 'vip', 'tickets') faz as mensagens usarem a cor que o servidor escolheu para esse sistema.
 */
export const withGuild = (guildId, fn, system = null) => (guildId ? emojiContext.run({ guildId, system }, fn) : fn());
/** Marca o sistema das mensagens de `fn` (mantém o servidor atual). */
export const withSystem = (system, fn) => {
  const s = emojiContext.getStore();
  return s && system ? emojiContext.run({ ...s, system }, fn) : fn();
};

export const emojiCount = () => loaded.size;

// emoji unicode no início de um título → emoji próprio equivalente
const SWAP = {
  '🔨': 'ban', '🔓': 'unlock', '🔑': 'unban', '👢': 'kick', '⏳': 'timeout', '🔇': 'mute', '🔊': 'unmute', '🎙️': 'voice',
  '📢': 'warn', '⚠️': 'alert', '🔒': 'lock', '💣': 'nuke', '💥': 'nuke', '🧹': 'clear', '🗑️': 'clear', '🎭': 'roles',
  '🛡️': 'shield', '🚨': 'raid', '☢️': 'antinuke', '🤖': 'automod', '☣️': 'quarantine', '🔎': 'scan', '🧒': 'alert',
  '✅': 'ok', '❌': 'error', 'ℹ️': 'info', '⏱️': 'time', '📡': 'ping', '🏓': 'ping', '💰': 'wallet', '🏦': 'bank',
  '🎁': 'daily', '💼': 'work', '🛒': 'store', '🏆': 'rank', '💸': 'transfer', '💎': 'vip', '👑': 'crown', '💌': 'heart',
  '⭐': 'rep', '👤': 'profile', '👨‍👩‍👧': 'family', '📸': 'camera', '🖼️': 'avatar', '📝': 'register', '📋': 'register',
  '🧲': 'recruit', '🚚': 'migrate', '📈': 'mov', '💬': 'chat', '📣': 'announce', '🤝': 'partner', '🗳️': 'poll',
  '🎨': 'palette', '⚙️': 'settings', '🔗': 'link', '🪙': 'coin', '🧽': 'ok', '🏷️': 'roles',
  '🧭': 'dashboard', '➕': 'plus', '🛟': 'support', '🏠': 'home', '🌐': 'globe', '🎏': 'banner', '✏️': 'edit',
  '⬅️': 'prev', '➡️': 'next', '📮': 'mailbox', '🚩': 'flag', '✖️': 'cancel', '🎵': 'music', '▶️': 'play',
  '🐦': 'at', '🎮': 'gamepad', '📌': 'info',
};

const CUSTOM_RE = /^<a?:\w{2,32}:(\d{17,20})>$/;
const UNICODE_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

// Emojis próprios só funcionam se o bot tiver acesso: os da aplicação (pacote + criados no painel)
// e os dos servidores onde ele está. Um código colado de outro servidor faria o Discord recusar a mensagem.
let clientRef = null;
const appEmojiIds = new Set();
export const trackAppEmoji = (id, on = true) => void (on ? appEmojiIds.add(id) : appEmojiIds.delete(id));
export const canUseCustom = (id) => !clientRef || appEmojiIds.has(id) || clientRef.emojis.cache.has(id);

/**
 * Valor de emoji salvo no painel → texto para mensagem.
 *   'bc:coin' → emoji do pacote · '<:nome:id>' → emoji do servidor/bot · '💖' → como está.
 * Qualquer coisa inválida ou inacessível vira `fallbackText`.
 */
export function emojiText(value, fallbackText = '') {
  const v = String(value ?? '').trim();
  if (v.startsWith('bc:')) return packEmoji(v.slice(3)) ?? fallbackText;
  return plainResolve(v) ?? fallbackText;
}

/** Igual ao emojiText, mas sem aplicar as trocas do servidor (usado para resolver a própria troca). */
function plainResolve(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  if (v.startsWith('bc:')) return loaded.get(v.slice(3)) ?? fallback.get(v.slice(3)) ?? null;
  const m = CUSTOM_RE.exec(v);
  if (m) return canUseCustom(m[1]) ? v : null;
  return UNICODE_RE.test(v) && v.length <= 16 ? v : null;
}

/** Só emoji comum — para nomes de cargo/canal e listas do Discord, que não mostram emoji próprio. */
export function emojiPlain(value, fallbackText = '') {
  const v = String(value ?? '').trim();
  if (v.startsWith('bc:')) return fallback.get(v.slice(3)) ?? fallbackText;
  return !CUSTOM_RE.test(v) && UNICODE_RE.test(v) && v.length <= 16 ? v : fallbackText;
}

/** O valor é um emoji que dá para usar? */
export const isEmoji = (value) => !!emojiText(value, '');

/**
 * Texto digitado no Discord (modal/comando) → valor de emoji salvo.
 * Num campo de texto o emoji do servidor chega como ":nome:" — aqui ele vira "<:nome:id>".
 */
export function normalizeEmoji(guild, input) {
  const v = String(input ?? '').trim();
  if (!v || v.startsWith('bc:') || CUSTOM_RE.test(v)) return v;
  const m = /^:?(\w{2,32})(?:~\d+)?:?$/.exec(v);
  if (!m) return v;
  const name = m[1];
  const own = guild?.emojis?.cache?.find((e) => e.name === name);
  if (own) return own.toString();
  const key = [...loaded.keys()].find((k) => k === name || `bc_${k}` === name);
  return key ? `bc:${key}` : '';
}

/**
 * Resolve o emoji de um botão/menu:
 *   'bc:reply' → emoji do pacote · '💬' → equivalente do pacote · '<:x:id>' → como está.
 * Se o servidor trocou esse emoji no painel (Emojis → botões), usa a troca.
 */
export function resolveEmoji(input) {
  if (!input || typeof input !== 'string') return input;
  const key = input.startsWith('bc:') ? input.slice(3) : SWAP[input];
  if (!key) return input;
  return overrideFor(key) ?? loaded.get(key) ?? (input.startsWith('bc:') ? fallback.get(key) : input);
}

/** Emoji que substitui o unicode do começo de um título (troca do servidor ou pacote). */
const swapFor = (glyph) => {
  const key = SWAP[glyph];
  return key ? (overrideFor(key) ?? loaded.get(key) ?? null) : null;
};

/** Troca o emoji unicode do começo do texto pelo emoji próprio (ou pelo escolhido no painel). */
export function brand(str) {
  if (!str) return str;
  const first = String(str).split(' ', 1)[0];
  const rep = swapFor(first);
  return rep ? rep + String(str).slice(first.length) : str;
}

/** Igual ao brand(), mas para textos que começam com título markdown (## / ###). */
export function brandHeading(content) {
  const m = /^(#{1,3} )(\S+)/.exec(content ?? '');
  if (!m) return content;
  const rep = swapFor(m[2]);
  return rep ? m[1] + rep + content.slice(m[0].length) : content;
}

export async function syncAppEmojis(client) {
  clientRef = client;
  if (!PACK.length) return;
  try {
    const existing = await client.application.emojis.fetch();
    for (const e of existing.values()) appEmojiIds.add(e.id);
    const byName = new Map(existing.map((e) => [e.name, e]));
    let created = 0;
    for (const p of PACK) {
      let emoji = byName.get(p.name);
      if (!emoji) {
        const file = path.join(EMOJI_DIR, `${p.name}.png`);
        if (!fs.existsSync(file)) continue;
        emoji = await client.application.emojis.create({ attachment: file, name: p.name }).catch((err) => {
          log.warn(`emoji ${p.name}:`, err.message);
          return null;
        });
        if (emoji) created++;
      }
      if (emoji) {
        appEmojiIds.add(emoji.id);
        loaded.set(p.key, `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`);
      }
    }
    log.info(`Emojis próprios: ${loaded.size}/${PACK.length} prontos${created ? ` (${created} enviados agora)` : ''}.`);
  } catch (err) {
    log.warn('Não consegui sincronizar os emojis próprios:', err.message);
  }
}
