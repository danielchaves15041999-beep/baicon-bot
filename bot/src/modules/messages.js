// Mensagens V2 criadas no painel (página "Mensagens e embeds").
// Cada mensagem é uma lista de blocos na ordem que o dono quiser: texto, texto com imagem ou botão do lado,
// imagens (galeria), separador, linha de botões e menu de opções. Pode ficar dentro de uma caixa com barra
// colorida (ou solta), marcar um cargo ao enviar e sumir do chat depois de um tempo.
// Botões: link (site ou canal), cargo (dar/tirar), resposta só para quem clicou e "mostrar outra mensagem".
// Menu: escolher cargos ou ver respostas. As cópias enviadas ficam guardadas para editar/apagar pelo site.
import crypto from 'node:crypto';
import { getGuildConfig, getState, setState } from '../db/database.js';
import { T, text, sep, section, thumb, row, button, stringSelect, container, hexToInt, isHex, failure, success, info } from '../lib/ui.js';
import { inlineEmojis } from '../lib/panelLayout.js';
import { isEmoji } from '../lib/emojis.js';
import { isUrl } from '../lib/util.js';
import { scheduleDelete } from './welcome.js';
import { log, sendLog } from '../lib/logger.js';
import { MessageFlags } from 'discord.js';

const KEY = 'msgs';
export const MAX_MESSAGES = 50;
export const MAX_BLOCKS = 30;
export const MAX_COPIES = 25;
export const MAX_COMPONENTS = 40; // limite do Discord por mensagem (contando os de dentro)
export const MAX_TEXT = 4000; // soma de todos os textos da mensagem
const MAX_DELETE = 7 * 86_400;
export const BLOCK_TYPES = ['text', 'section', 'gallery', 'separator', 'buttons', 'menu'];
export const BUTTON_ACTIONS = ['link', 'role', 'reply', 'show'];
const STYLES = { primary: 1, secondary: 2, success: 3, danger: 4 };

// ───────────────────────── limpeza do que vem do site ─────────────────────────
const str = (v, max) => String(v ?? '').slice(0, max);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const snowflake = (v) => (/^\d{17,20}$/.test(String(v ?? '')) ? String(v) : null);
const newId = () => crypto.randomBytes(4).toString('hex');
const cleanId = (v) => (/^[a-z0-9]{4,16}$/.test(String(v ?? '')) ? String(v) : newId());
const clampSecs = (n) => Math.max(0, Math.min(MAX_DELETE, Math.round(Number(n) || 0)));
const urlOr = (v) => (isUrl(String(v ?? '').trim()) ? String(v).trim().slice(0, 1000) : '');

export function cleanButton(b = {}) {
  const action = BUTTON_ACTIONS.includes(b.action) ? b.action : 'link';
  return {
    id: cleanId(b.id),
    label: str(b.label, 80),
    emoji: str(b.emoji, 80),
    style: b.style in STYLES ? b.style : 'secondary',
    action,
    url: urlOr(b.url),
    channelId: snowflake(b.channelId),
    roleId: snowflake(b.roleId),
    roleMode: ['toggle', 'add', 'remove'].includes(b.roleMode) ? b.roleMode : 'toggle',
    reply: str(b.reply, 2000),
    showId: /^[a-z0-9]{4,16}$/.test(String(b.showId ?? '')) ? String(b.showId) : '',
  };
}

function cleanOption(o = {}) {
  return {
    id: cleanId(o.id),
    label: str(o.label, 100),
    description: str(o.description, 100),
    emoji: str(o.emoji, 80),
    roleId: snowflake(o.roleId),
    reply: str(o.reply, 2000),
  };
}

export function cleanBlock(b = {}) {
  const type = BLOCK_TYPES.includes(b.type) ? b.type : 'text';
  const base = { id: cleanId(b.id), type };
  switch (type) {
    case 'section': {
      const acc = b.accessory ?? {};
      const kind = acc.kind === 'button' ? 'button' : 'image';
      return { ...base, content: str(b.content, MAX_TEXT), accessory: kind === 'button' ? { kind, button: cleanButton(acc.button) } : { kind, url: urlOr(acc.url), description: str(acc.description, 200) } };
    }
    case 'gallery':
      return {
        ...base,
        items: (Array.isArray(b.items) ? b.items : []).slice(0, 10).map((i) => ({ url: urlOr(i?.url), description: str(i?.description, 200), spoiler: bool(i?.spoiler, false) })),
      };
    case 'separator':
      return { ...base, divider: bool(b.divider, true), large: bool(b.large, false) };
    case 'buttons':
      return { ...base, buttons: (Array.isArray(b.buttons) ? b.buttons : []).slice(0, 5).map(cleanButton) };
    case 'menu': {
      const options = (Array.isArray(b.options) ? b.options : []).slice(0, 25).map(cleanOption);
      const mode = b.mode === 'reply' ? 'reply' : 'roles';
      return { ...base, mode, placeholder: str(b.placeholder, 150), max: Math.max(1, Math.min(25, Math.round(Number(b.max) || 1))), options };
    }
    default:
      return { ...base, content: str(b.content, MAX_TEXT) };
  }
}

/** Mensagem vinda do site → só os campos conhecidos, com limites. */
export function cleanMessage(input = {}, old = null) {
  const c = input.container ?? {};
  const ping = String(input.ping ?? '');
  const blocks = (Array.isArray(input.blocks) ? input.blocks : []).slice(0, MAX_BLOCKS).map(cleanBlock);
  // ids repetidos (bloco duplicado) fariam dois botões com o mesmo código: o Discord recusa
  const seen = new Set();
  const uniq = (x) => {
    while (seen.has(x.id)) x.id = newId();
    seen.add(x.id);
  };
  for (const b of blocks) {
    uniq(b);
    if (b.type === 'buttons') b.buttons.forEach(uniq);
    if (b.type === 'section' && b.accessory.kind === 'button') uniq(b.accessory.button);
    if (b.type === 'menu') b.options.forEach(uniq);
  }
  return {
    id: old?.id ?? cleanId(input.id),
    name: str(input.name, 60).trim() || 'Mensagem sem nome',
    channelId: snowflake(input.channelId),
    container: { enabled: bool(c.enabled, true), accent: c.accent === 'none' || isHex(c.accent) ? c.accent : '', spoiler: bool(c.spoiler, false) },
    ping: ping === 'everyone' || ping === 'here' ? ping : (snowflake(ping) ?? ''),
    deleteAfter: clampSecs(input.deleteAfter),
    autoUpdate: bool(input.autoUpdate, true),
    blocks,
    sent: old?.sent ?? [],
    createdAt: old?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };
}

// ───────────────────────── guardar ─────────────────────────
export const listMessages = (guildId) => (getState(guildId, KEY) ?? []).filter((m) => m?.id);
export const messageById = (guildId, id) => listMessages(guildId).find((m) => m.id === id) ?? null;
const saveAll = (guildId, list) => setState(guildId, KEY, list);

export class MessageError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

/** Cria ou troca uma mensagem (mantém as cópias enviadas). */
export function saveMessage(guildId, input) {
  const list = listMessages(guildId);
  const i = input?.id ? list.findIndex((m) => m.id === input.id) : -1;
  if (i === -1 && list.length >= MAX_MESSAGES) throw new MessageError(`Cada servidor guarda até ${MAX_MESSAGES} mensagens. Apague uma antes de criar outra.`);
  const m = cleanMessage(input, i === -1 ? null : list[i]);
  if (i === -1) list.push(m);
  else list[i] = m;
  saveAll(guildId, list);
  return m;
}

export function deleteMessage(guildId, id) {
  const list = listMessages(guildId);
  const next = list.filter((m) => m.id !== id);
  if (next.length === list.length) throw new MessageError('Essa mensagem não existe mais.', 404);
  saveAll(guildId, next);
}

function patchMessage(guildId, id, fn) {
  const list = listMessages(guildId);
  const m = list.find((x) => x.id === id);
  if (!m) return null;
  fn(m);
  saveAll(guildId, list);
  return m;
}

// ───────────────────────── montar ─────────────────────────
const vars = (guild, user) => ({
  server: guild?.name ?? '',
  members: guild?.memberCount ?? 0,
  user: user ? `<@${user.id}>` : '',
  username: user?.username ?? '',
});
const fill = (s, v) => inlineEmojis(String(s ?? '').replace(/\{(server|members|user|username)\}/g, (_, k) => String(v[k] ?? '')));

/** Link de um botão: o site digitado ou o canal escolhido. */
export function linkOf(guild, b) {
  if (b.channelId && (!guild?.channels?.cache || guild.channels.cache.has(b.channelId))) return `https://discord.com/channels/${guild?.id}/${b.channelId}`;
  return isUrl(b.url) ? b.url : null;
}

/** Botão salvo → botão do Discord (ou null se faltar algo). */
export function makeButton(guild, msgId, b) {
  const emoji = isEmoji(b.emoji) ? b.emoji : undefined;
  if (!b.label && !emoji) return null;
  if (b.action === 'link') {
    const url = linkOf(guild, b);
    return url ? button({ url, label: b.label || undefined, emoji }) : null;
  }
  if (b.action === 'role' && !b.roleId) return null;
  if (b.action === 'show' && !b.showId) return null;
  return button({ id: `embed:b:${msgId}:${b.id}`, label: b.label || undefined, emoji, style: STYLES[b.style] ?? 2 });
}

function makeMenu(msgId, block) {
  const options = block.options.filter((o) => o.label && (block.mode === 'reply' ? o.reply.trim() : o.roleId));
  if (!options.length) return null;
  const roles = block.mode === 'roles';
  return stringSelect({
    id: `embed:m:${msgId}:${block.id}`,
    placeholder: block.placeholder || (roles ? 'Escolha seus cargos' : 'Escolha uma opção'),
    options: options.map((o) => ({ label: o.label, value: o.id, description: o.description || undefined, emoji: isEmoji(o.emoji) ? o.emoji : undefined })),
    min: roles ? 0 : 1,
    max: roles ? Math.min(block.max, options.length) : 1,
  });
}

/** Conta os componentes (o Discord aceita até 40, contando os de dentro). */
export function countComponents(list) {
  let n = 0;
  const walk = (c) => {
    if (!c) return;
    n += 1;
    if (Array.isArray(c.components)) c.components.forEach(walk);
    if (c.accessory) walk(c.accessory);
  };
  list.forEach(walk);
  return n;
}

/**
 * Mensagem salva → payload V2 do Discord.
 * opts.user: quem clicou (variável {user}) · opts.ephemeral · opts.ping: marca o cargo/everyone escolhido
 */
export function buildMessage(guild, m, { user = null, ephemeral = false, ping = true } = {}) {
  const v = vars(guild, user);
  const parts = [];
  let chars = 0;
  const txt = (s) => {
    const content = fill(s, v).trim();
    if (!content) return null;
    chars += content.length;
    return { type: T.TextDisplay, content };
  };
  for (const b of m.blocks ?? []) {
    if (b.type === 'text') {
      const t = txt(b.content);
      if (t) parts.push(t);
    } else if (b.type === 'section') {
      const t = txt(b.content);
      if (!t) continue;
      const acc = b.accessory?.kind === 'button' ? makeButton(guild, m.id, b.accessory.button) : isUrl(b.accessory?.url) ? thumb(b.accessory.url, b.accessory.description || undefined) : null;
      parts.push(acc ? section([t], acc) : t);
    } else if (b.type === 'gallery') {
      const items = b.items.filter((i) => isUrl(i.url)).map((i) => ({ media: { url: i.url }, ...(i.description ? { description: i.description } : {}), ...(i.spoiler ? { spoiler: true } : {}) }));
      if (items.length) parts.push({ type: T.MediaGallery, items });
    } else if (b.type === 'separator') {
      parts.push(sep(b.divider !== false, !!b.large));
    } else if (b.type === 'buttons') {
      const btns = b.buttons.map((x) => makeButton(guild, m.id, x)).filter(Boolean);
      if (btns.length) parts.push(row(...btns));
    } else if (b.type === 'menu') {
      const menu = makeMenu(m.id, b);
      if (menu) parts.push(row(menu));
    }
  }
  // separador sozinho no começo/fim não faz sentido (e o Discord recusa mensagem só com separador)
  while (parts[0]?.type === T.Separator) parts.shift();
  while (parts.at(-1)?.type === T.Separator) parts.pop();
  if (!parts.length) throw new MessageError('A mensagem está vazia: escreva um texto ou coloque uma imagem.');
  if (chars > MAX_TEXT) throw new MessageError(`O Discord aceita até ${MAX_TEXT} letras somando todos os textos (essa tem ${chars}).`);

  const c = m.container ?? {};
  const accent = c.accent === 'none' ? null : isHex(c.accent) ? hexToInt(c.accent) : hexToInt(getGuildConfig(guild.id).appearance.accentColor);
  const top = [];
  const allowedMentions = { parse: [], users: [], roles: [] };
  if (ping && m.ping) {
    if (m.ping === 'everyone' || m.ping === 'here') {
      top.push({ type: T.TextDisplay, content: `@${m.ping}` });
      allowedMentions.parse = ['everyone'];
    } else if (guild.roles?.cache?.has?.(m.ping) ?? true) {
      top.push({ type: T.TextDisplay, content: `<@&${m.ping}>` });
      allowedMentions.roles = [m.ping];
    }
  }
  if (c.enabled !== false) top.push(container(parts, { accent, spoiler: !!c.spoiler }));
  else top.push(...parts);
  const total = countComponents(top);
  if (total > MAX_COMPONENTS) throw new MessageError(`O Discord aceita até ${MAX_COMPONENTS} peças por mensagem (essa tem ${total}). Tire alguns blocos ou botões.`);

  let flags = MessageFlags.IsComponentsV2;
  if (ephemeral) flags |= MessageFlags.Ephemeral;
  return { components: top.map((x) => ({ toJSON: () => x })), flags, allowedMentions };
}

// ───────────────────────── enviar, atualizar, apagar ─────────────────────────
const GONE = new Set([10003, 10008, 50001]); // canal ou mensagem não existe mais / sem acesso

/** Envia no canal e guarda a cópia (para editar depois). Pode sumir sozinha depois de um tempo. */
export async function sendMessage(guild, m, channel) {
  const msg = await channel.send(buildMessage(guild, m));
  const at = scheduleDelete(guild.id, channel.id, msg.id, m.deleteAfter);
  patchMessage(guild.id, m.id, (x) => {
    x.sent = [...(x.sent ?? []), { channelId: channel.id, messageId: msg.id, at: Date.now(), ...(at ? { deleteAt: at } : {}) }].slice(-MAX_COPIES);
  });
  return msg;
}

/** Edita todas as cópias já enviadas com o conteúdo novo. Tira da lista as que foram apagadas no Discord. */
export async function updateCopies(guild, m) {
  const payload = buildMessage(guild, m, { ping: true });
  // edição não marca ninguém de novo
  const edit = { components: payload.components, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
  let updated = 0;
  const gone = [];
  const failed = [];
  for (const s of m.sent ?? []) {
    if (s.deleteAt && s.deleteAt <= Date.now()) {
      gone.push(s.messageId);
      continue;
    }
    const ch = guild.channels.cache.get(s.channelId);
    if (!ch?.messages) {
      gone.push(s.messageId);
      continue;
    }
    try {
      await ch.messages.edit(s.messageId, edit);
      updated += 1;
    } catch (e) {
      if (GONE.has(e.code)) gone.push(s.messageId);
      else failed.push(e.message);
    }
  }
  if (gone.length) patchMessage(guild.id, m.id, (x) => (x.sent = (x.sent ?? []).filter((s) => !gone.includes(s.messageId))));
  return { updated, gone: gone.length, failed };
}

/** Apaga uma cópia enviada (no Discord e da lista). */
export async function deleteCopy(guild, m, messageId) {
  const s = (m.sent ?? []).find((x) => x.messageId === messageId);
  if (!s) throw new MessageError('Essa cópia não está mais na lista.', 404);
  const ch = guild.channels.cache.get(s.channelId);
  await ch?.messages?.delete(messageId).catch((e) => {
    if (!GONE.has(e.code)) throw new MessageError(`O Discord não deixou apagar: ${e.message}`);
  });
  patchMessage(guild.id, m.id, (x) => (x.sent = (x.sent ?? []).filter((c) => c.messageId !== messageId)));
}

// ───────────────────────── cliques ─────────────────────────
/** Procura o botão em qualquer bloco (linha de botões ou botão ao lado do texto). */
export function findButton(m, buttonId) {
  for (const b of m?.blocks ?? []) {
    if (b.type === 'buttons') {
      const x = b.buttons.find((y) => y.id === buttonId);
      if (x) return x;
    }
    if (b.type === 'section' && b.accessory?.kind === 'button' && b.accessory.button?.id === buttonId) return b.accessory.button;
  }
  return null;
}

/** Cor da barra da mensagem (para as respostas combinarem com ela). */
const accentOfMessage = (guild, m) => {
  const a = m?.container?.accent;
  return a === 'none' ? null : isHex(a) ? hexToInt(a) : hexToInt(getGuildConfig(guild.id).appearance.accentColor);
};

/** Resposta só para quem clicou, no mesmo estilo da mensagem. */
function replyCard(guild, m, body, user) {
  const content = fill(body, vars(guild, user)).trim().slice(0, MAX_TEXT);
  return {
    components: [{ toJSON: () => container([text(content)], { accent: accentOfMessage(guild, m) }) }],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  };
}

/** O bot consegue dar/tirar esse cargo? */
function roleProblem(guild, role) {
  if (!role) return 'Esse cargo não existe mais. Avise a equipe do servidor.';
  const me = guild.members.me;
  if (role.managed || role.id === guild.id) return `O cargo ${role} é controlado pelo Discord e não pode ser dado por botão.`;
  if (me && me.roles.highest.comparePositionTo(role) <= 0) return `Não consigo mexer no cargo ${role}: ele está acima do meu. Avise a equipe do servidor.`;
  return null;
}

async function clickButton(interaction, m, b) {
  const guild = interaction.guild;
  if (b.action === 'reply') {
    if (!b.reply.trim()) return interaction.reply(failure('Esse botão ainda não tem resposta.'));
    return interaction.reply(replyCard(guild, m, b.reply, interaction.user));
  }
  if (b.action === 'show') {
    const other = messageById(guild.id, b.showId);
    if (!other) return interaction.reply(failure('A mensagem desse botão foi apagada no painel.'));
    try {
      return await interaction.reply(buildMessage(guild, other, { user: interaction.user, ephemeral: true, ping: false }));
    } catch (e) {
      return interaction.reply(failure(e instanceof MessageError ? e.message : 'Não consegui mostrar essa mensagem.'));
    }
  }
  if (b.action === 'role') {
    const role = guild.roles.cache.get(b.roleId);
    const problem = roleProblem(guild, role);
    if (problem) return interaction.reply(failure(problem));
    const member = interaction.member;
    const has = member.roles.cache.has(role.id);
    const give = b.roleMode === 'add' ? true : b.roleMode === 'remove' ? false : !has;
    if (give && has) return interaction.reply(info(`Você já tem o cargo ${role}.`, { ephemeral: true }));
    if (!give && !has) return interaction.reply(info(`Você não tem o cargo ${role}.`, { ephemeral: true }));
    try {
      if (give) await member.roles.add(role, 'Botão de uma mensagem do painel');
      else await member.roles.remove(role, 'Botão de uma mensagem do painel');
    } catch (e) {
      log.warn('mensagens', `cargo pelo botão: ${e.message}`);
      return interaction.reply(failure('Não consegui mexer no seu cargo. Avise a equipe do servidor.'));
    }
    return interaction.reply(success(give ? `Você recebeu o cargo ${role}.` : `O cargo ${role} foi tirado de você.`));
  }
  return interaction.reply(failure('Esse botão não faz nada.'));
}

async function pickMenu(interaction, m, block) {
  const guild = interaction.guild;
  const chosen = new Set(interaction.values ?? []);
  if (block.mode === 'reply') {
    const opt = block.options.find((o) => chosen.has(o.id));
    if (!opt?.reply.trim()) return interaction.reply(failure('Essa opção não tem resposta.'));
    return interaction.reply(replyCard(guild, m, opt.reply, interaction.user));
  }
  // cargos: os escolhidos entram, os do menu que ficaram de fora saem
  const member = interaction.member;
  const added = [];
  const removed = [];
  const problems = [];
  for (const o of block.options) {
    if (!o.roleId) continue;
    const role = guild.roles.cache.get(o.roleId);
    const want = chosen.has(o.id);
    const has = member.roles.cache.has(o.roleId);
    if (want === has) continue;
    const problem = roleProblem(guild, role);
    if (problem) {
      problems.push(problem);
      continue;
    }
    try {
      if (want) {
        await member.roles.add(role, 'Menu de uma mensagem do painel');
        added.push(`${role}`);
      } else {
        await member.roles.remove(role, 'Menu de uma mensagem do painel');
        removed.push(`${role}`);
      }
    } catch (e) {
      problems.push('Não consegui mexer em um dos cargos. Avise a equipe do servidor.');
      log.warn('mensagens', `cargo pelo menu: ${e.message}`);
    }
  }
  const lines = [];
  if (added.length) lines.push(`Cargos que você recebeu: ${added.join(', ')}`);
  if (removed.length) lines.push(`Cargos tirados: ${removed.join(', ')}`);
  if (!added.length && !removed.length && !problems.length) lines.push('Nada mudou: você já estava com esses cargos.');
  lines.push(...[...new Set(problems)]);
  const ok = !problems.length;
  return interaction.reply(ok ? success(lines.join('\n')) : failure(lines.join('\n')));
}

export const messageButtonsHandler = {
  data: { name: 'embed' },
  category: 'social',
  async component(interaction, action, args) {
    const [msgId, itemId] = args;
    const m = messageById(interaction.guildId, msgId);
    if (!m) return interaction.reply(failure('Essa mensagem foi apagada no painel e os botões dela não funcionam mais.'));
    if (action === 'b') {
      const b = findButton(m, itemId);
      if (!b) return interaction.reply(failure('Esse botão foi tirado da mensagem no painel.'));
      return clickButton(interaction, m, b);
    }
    if (action === 'm') {
      const block = m.blocks.find((x) => x.id === itemId && x.type === 'menu');
      if (!block) return interaction.reply(failure('Esse menu foi tirado da mensagem no painel.'));
      return pickMenu(interaction, m, block);
    }
  },
};

/** Registro no canal de logs quando alguém envia pelo site. */
export const logSend = (guild, user, m, channel) =>
  sendLog(guild, 'moderation', { title: '📨 Mensagem enviada pelo painel', body: `**${m.name}** em ${channel} por <@${user.id}>` }).catch(() => null);
