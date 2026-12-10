// Helpers para Components V2 (flag IS_COMPONENTS_V2) e modais novos (Label, File Upload,
// Radio Group, Checkbox Group, Checkbox). Montamos o JSON cru da API e embrulhamos em
// objetos "JSONEncodable" para o discord.js enviar exatamente o que escrevemos.
import { MessageFlags } from 'discord.js';
import { getGuildConfig } from '../db/database.js';
import { E, brand, brandHeading, resolveEmoji, canUseCustom, emojiContext } from './emojis.js';

export const T = {
  ActionRow: 1,
  Button: 2,
  StringSelect: 3,
  TextInput: 4,
  UserSelect: 5,
  RoleSelect: 6,
  MentionableSelect: 7,
  ChannelSelect: 8,
  Section: 9,
  TextDisplay: 10,
  Thumbnail: 11,
  MediaGallery: 12,
  File: 13,
  Separator: 14,
  Container: 17,
  Label: 18,
  FileUpload: 19,
  RadioGroup: 21,
  CheckboxGroup: 22,
  Checkbox: 23,
};

export const Style = { Primary: 1, Secondary: 2, Success: 3, Danger: 4, Link: 5 };

// ── cores (painel → Cores) ──
// Cores padrão. Cada servidor troca a principal (destaque), as dos avisos e a de cada sistema.
export const DEFAULT_COLORS = {
  brand: 0xd4ff3f, // destaque (limão Baicon) — o servidor troca em Cores
  success: 0x22c55e,
  danger: 0xef4444,
  warning: 0xf59e0b,
  info: 0x3b82f6,
  pink: 0xec4899, // Instagram e tellonym
  gold: 0xeab308, // primeira dama e avaliações
};
// cores de "identidade": viram a cor do sistema da mensagem quando o servidor escolheu uma
const IDENTITY = new Set(['brand', 'pink', 'gold']);
export const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

function guildColor(key) {
  const s = emojiContext.getStore();
  if (!s?.guildId) return null;
  const a = getGuildConfig(s.guildId).appearance;
  const c = a.colors ?? {};
  if (IDENTITY.has(key) && s.system) {
    const own = systemColor(s.guildId, s.system);
    if (own !== null) return own;
  }
  if (key === 'brand') return isHex(a.accentColor) ? hexToInt(a.accentColor) : null;
  return isHex(c[key]) ? hexToInt(c[key]) : null;
}

/**
 * COLORS.success, COLORS.gold… — lidas na hora, com as cores que o servidor da mensagem escolheu
 * (o sistema vem do comando/evento atual: primeira dama, VIP, tickets…).
 */
export const COLORS = new Proxy(DEFAULT_COLORS, {
  get: (t, key) => (typeof key === 'string' && key in t ? (guildColor(key) ?? t[key]) : t[key]),
});

const encodable = (json) => ({ toJSON: () => json });

export function hexToInt(hex, fallback = DEFAULT_COLORS.brand) {
  const n = parseInt(String(hex ?? '').replace('#', ''), 16);
  return Number.isFinite(n) ? n : fallback;
}

/** Cor escolhida para um sistema: '#hex' = própria, 'accent' = a principal, vazio = null (padrão do sistema). */
export function systemColor(guildId, system) {
  if (!guildId || !system) return null;
  const a = getGuildConfig(guildId).appearance;
  const v = a.colors?.systems?.[system];
  if (v === 'accent') return hexToInt(a.accentColor);
  return isHex(v) ? hexToInt(v) : null;
}

/** Cor da barra lateral dos cards: a do sistema atual, se o servidor escolheu, senão a de destaque. */
export const accentFor = (guildId) => {
  if (!guildId) return COLORS.brand;
  const s = emojiContext.getStore();
  const own = s?.guildId === guildId ? systemColor(guildId, s.system) : null;
  return own ?? hexToInt(getGuildConfig(guildId).appearance.accentColor);
};

const emojiObj = (input) => {
  if (!input) return undefined;
  if (typeof input === 'object') return input; // objeto cru = usa exatamente esse emoji (ex.: captcha)
  const emoji = resolveEmoji(input); // emoji próprio do pacote / troca feita no painel
  if (!emoji) return undefined;
  const custom = /^<(a?):(\w+):(\d+)>$/.exec(emoji);
  // emoji de um servidor onde o bot não está: o Discord recusaria a mensagem inteira
  if (custom) return canUseCustom(custom[3]) ? { animated: !!custom[1], name: custom[2], id: custom[3] } : undefined;
  // só aceita emoji unicode de verdade (texto comum faria o Discord rejeitar a mensagem)
  if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(emoji) || emoji.length > 16) return undefined;
  return { name: emoji };
};

// ── blocos ──
export const text = (content) => ({ type: T.TextDisplay, content: brandHeading(String(content)).slice(0, 4000) });
export const sep = (divider = true, large = false) => ({ type: T.Separator, divider, spacing: large ? 2 : 1 });
export const thumb = (url, description) => ({ type: T.Thumbnail, media: { url }, ...(description ? { description } : {}) });
export const gallery = (...items) => ({
  type: T.MediaGallery,
  items: items.flat().filter(Boolean).map((i) => (typeof i === 'string' ? { media: { url: i } } : { media: { url: i.url }, description: i.description })),
});
/**
 * Arquivo anexado (ex.: transcrição .html). Nas mensagens Components V2 o Discord só mostra
 * o anexo que algum componente aponta — sem isto o arquivo é enviado mas fica invisível.
 */
export const fileBlock = (name, spoiler = false) => ({ type: T.File, file: { url: `attachment://${name}` }, ...(spoiler ? { spoiler: true } : {}) });
export const section = (texts, accessory) => ({
  type: T.Section,
  components: [texts].flat().filter(Boolean).map((t) => (typeof t === 'string' ? text(t) : t)),
  accessory,
});
export const row = (...components) => ({ type: T.ActionRow, components: components.flat().filter(Boolean) });

export function button({ id, label, style = Style.Secondary, emoji, url, disabled = false }) {
  const b = { type: T.Button, style: url ? Style.Link : style, disabled };
  if (label) b.label = String(label).slice(0, 80);
  if (emoji) b.emoji = emojiObj(emoji);
  if (url) b.url = url;
  else b.custom_id = id;
  return b;
}

export function stringSelect({ id, placeholder, options, min = 1, max = 1, disabled = false, required }) {
  const s = {
    type: T.StringSelect,
    custom_id: id,
    placeholder,
    min_values: min,
    max_values: Math.min(max, options.length || 1),
    disabled,
    options: options.slice(0, 25).map((o) => ({
      label: String(o.label).slice(0, 100),
      value: String(o.value).slice(0, 100),
      ...(o.description ? { description: String(o.description).slice(0, 100) } : {}),
      ...(o.emoji ? { emoji: emojiObj(o.emoji) } : {}),
      ...(o.default ? { default: true } : {}),
    })),
  };
  if (required !== undefined) s.required = required;
  return s;
}

const entitySelect = (type, kind) => ({ id, placeholder, min = 1, max = 1, defaults = [], channelTypes, disabled = false, required }) => {
  const s = { type, custom_id: id, placeholder, min_values: min, max_values: max, disabled };
  if (defaults.length) s.default_values = defaults.slice(0, max).map((d) => ({ id: d, type: kind }));
  if (channelTypes) s.channel_types = channelTypes;
  if (required !== undefined) s.required = required;
  return s;
};
export const userSelect = entitySelect(T.UserSelect, 'user');
export const roleSelect = entitySelect(T.RoleSelect, 'role');
export const channelSelect = entitySelect(T.ChannelSelect, 'channel');

export function container(components, { accent = COLORS.brand, spoiler = false } = {}) {
  return { type: T.Container, accent_color: accent, spoiler, components: components.flat().filter(Boolean) };
}

/**
 * Monta um payload de mensagem Components V2.
 * @param {object[]} components blocos de nível superior (normalmente um container + rows)
 */
export function v2(components, { ephemeral = false, mentions = [] } = {}) {
  let flags = MessageFlags.IsComponentsV2;
  if (ephemeral) flags |= MessageFlags.Ephemeral;
  return {
    components: [components].flat().filter(Boolean).map(encodable),
    flags,
    allowedMentions: { users: mentions, parse: [] },
  };
}

/** Remove a flag de efêmero (edições de mensagem não aceitam essa flag). */
export const forEdit = (payload) => ({ ...payload, flags: payload.flags & ~MessageFlags.Ephemeral });

/** Atalho: um card simples com título, corpo e rodapé. */
export function card({ title, body, footer, color, thumbnail, image, files, buttons, guildId, ephemeral, mentions }) {
  const accent = color ?? accentFor(guildId);
  const head = [title ? `## ${brand(title)}` : null, body ? brand(body) : null].filter(Boolean).join('\n');
  const blocks = [];
  if (thumbnail) blocks.push(section(head, thumb(thumbnail)));
  else if (head) blocks.push(text(head));
  if (image) blocks.push(gallery(image));
  // nomes dos anexos enviados junto (files: [...] no send) — precisam aparecer como componente
  for (const name of files ?? []) if (name) blocks.push(fileBlock(name));
  if (footer) blocks.push(sep(), text(`-# ${footer}`));
  if (buttons?.length) blocks.push(row(...buttons));
  return v2([container(blocks, { accent })], { ephemeral, mentions });
}

export const success = (body, opts = {}) => card({ body: `${E.ok} ${body}`, color: COLORS.success, ephemeral: true, ...opts });
export const failure = (body, opts = {}) => card({ body: `${E.error} ${body}`, color: COLORS.danger, ephemeral: true, ...opts });
export const info = (body, opts = {}) => card({ body, ephemeral: true, ...opts });

// ── modais (JSON cru: Label, Text Display, File Upload, Radio/Checkbox) ──
export const label = (labelText, component, description) => ({
  type: T.Label,
  label: String(labelText).slice(0, 45),
  ...(description ? { description: String(description).slice(0, 100) } : {}),
  component,
});

export const textInput = ({ id, paragraph = false, placeholder, value, min, max = 4000, required = true }) => ({
  type: T.TextInput,
  custom_id: id,
  style: paragraph ? 2 : 1,
  required,
  ...(placeholder ? { placeholder: String(placeholder).slice(0, 100) } : {}),
  ...(value ? { value: String(value).slice(0, max) } : {}),
  ...(min !== undefined ? { min_length: min } : {}),
  max_length: max,
});

export const fileUpload = ({ id, min = 1, max = 1, required = true, fileTypes }) => ({
  type: T.FileUpload,
  custom_id: id,
  min_values: min,
  max_values: max,
  required,
  ...(fileTypes ? { file_types: fileTypes } : {}),
});

export const radioGroup = ({ id, options, required = true }) => ({
  type: T.RadioGroup,
  custom_id: id,
  required,
  options: options.slice(0, 10).map((o) => ({
    value: String(o.value).slice(0, 100),
    label: String(o.label).slice(0, 100),
    ...(o.description ? { description: String(o.description).slice(0, 100) } : {}),
    ...(o.default ? { default: true } : {}),
  })),
});

export const checkboxGroup = ({ id, options, min = 0, max, required = false }) => ({
  type: T.CheckboxGroup,
  custom_id: id,
  required,
  min_values: min,
  max_values: Math.max(1, Math.min(max ?? options.length, options.length)),
  options: options.slice(0, 10).map((o) => ({
    value: String(o.value).slice(0, 100),
    label: String(o.label).slice(0, 100),
    ...(o.description ? { description: String(o.description).slice(0, 100) } : {}),
    ...(o.default ? { default: true } : {}),
  })),
});

export const checkbox = ({ id, checked = false }) => ({ type: T.Checkbox, custom_id: id, default: checked });

export function modal(id, title, components) {
  return encodable({ custom_id: id, title: String(title).slice(0, 45), components: components.slice(0, 5) });
}

// ── leitura de modais (a partir do pacote cru do gateway) ──
export const rawModalData = new Map();

export function registerRawCapture(client) {
  client.on('raw', (packet) => {
    if (packet?.t !== 'INTERACTION_CREATE' || packet.d?.type !== 5) return;
    rawModalData.set(packet.d.id, packet.d.data);
    setTimeout(() => rawModalData.delete(packet.d.id), 60_000).unref?.();
  });
}

/**
 * Retorna { custom_id: valor } de um modal enviado.
 * Text Input → string · File Upload → anexos[] · Radio → string|null · Checkbox Group/Selects → string[] · Checkbox → boolean
 */
export function readModal(interaction) {
  const data = rawModalData.get(interaction.id);
  const out = {};
  const resolved = data?.resolved ?? {};
  const walk = (components) => {
    for (const c of components ?? []) {
      if (!c) continue;
      if (c.type === T.ActionRow) walk(c.components);
      else if (c.type === T.Label) walk([c.component]);
      else if (c.custom_id) {
        switch (c.type) {
          case T.TextInput:
            out[c.custom_id] = c.value ?? '';
            break;
          case T.FileUpload:
            out[c.custom_id] = (c.values ?? []).map((id) => resolved.attachments?.[id]).filter(Boolean);
            break;
          case T.RadioGroup:
            out[c.custom_id] = c.value ?? null;
            break;
          case T.Checkbox:
            out[c.custom_id] = c.value === true;
            break;
          default:
            out[c.custom_id] = c.values ?? [];
        }
      }
    }
  };
  if (data) walk(data.components);
  else if (interaction.fields?.fields) {
    // fallback: discord.js já processou os campos
    for (const [key, field] of interaction.fields.fields) out[key] = field.value ?? field.values ?? '';
  }
  return out;
}
