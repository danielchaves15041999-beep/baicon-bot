// Boas-vindas e saída: mensagem (sorteada entre variações), imagem gerada com a foto de quem entrou,
// botões de link, botão "Dar boas-vindas" para os membros, DM, cargos automáticos e mensagem de saída.
// As mensagens podem ficar no chat ou sumir sozinhas depois de um tempo (e a de entrada some se a pessoa sair).
import { getGuildConfig, getState, setState, deleteState, listState } from '../db/database.js';
import { container, text, section, thumb, gallery, sep, v2, hexToInt, systemColor, row, button, info, failure, COLORS, card } from '../lib/ui.js';
import { fillTemplate, memberVars, isUrl, ts } from '../lib/util.js';
import { sendLog, log } from '../lib/logger.js';
import { isEmoji, withGuild } from '../lib/emojis.js';
import { DEFAULT_GUILD_CONFIG } from '../db/defaults.js';
import { renderWelcomeCard } from '../lib/welcomecard.js';
import { getClient } from '../lib/client.js';

const CARD_FILE = 'boas-vindas.png';
const GREET_ID = 7701; // id do bloco "Boas-vindas de…" (para editar só ele)
const MAX_DELETE = 7 * 86_400; // segundos
const DEL = (msgId) => `wdel:${msgId}`; // mensagem para apagar depois: { ch, at }
const MSG = (userId) => `wmsg:${userId}`; // bem-vindo de quem entrou: { ch, msg, at } (para apagar se sair)
const GREET = (msgId) => `wgreet:${msgId}`; // quem deu boas-vindas: { userId, by: [], count, at }

/** Configuração completa (servidores antigos não têm os campos novos). */
export const welcomeCfg = (g, override) => {
  const d = DEFAULT_GUILD_CONFIG.welcome;
  const w = override ?? getGuildConfig(g).welcome;
  return { ...d, ...w, card: { ...d.card, ...(w.card ?? {}) }, greet: { ...d.greet, ...(w.greet ?? {}) } };
};
const clampSecs = (n) => Math.max(0, Math.min(MAX_DELETE, Math.round(Number(n) || 0)));
const intToHex = (n) => `#${(Number(n) >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
const accentOf = (g) => systemColor(g, 'welcome') ?? hexToInt(getGuildConfig(g).appearance.accentColor);

/** Sorteia a mensagem entre a principal e as variações. */
export function pickMessage(w, rnd = Math.random) {
  const all = [w.message, ...(w.variants ?? []).map((v) => (typeof v === 'string' ? v : v?.text))].filter((s) => String(s ?? '').trim());
  return all.length ? all[Math.floor(rnd() * all.length) % all.length] : '';
}

/** Botões da mensagem: "Dar boas-vindas" (se ligado) e até 5 links (canal do servidor ou URL). */
export function welcomeButtons(guild, w, memberId) {
  const out = [];
  if (w.greet?.enabled && memberId)
    out.push(button({ id: `boasvindas:oi:${memberId}`, label: w.greet.label || 'Dar boas-vindas', emoji: isEmoji(w.greet.emoji) ? w.greet.emoji : undefined }));
  for (const b of w.buttons ?? []) {
    const url = b?.channelId && guild.channels?.cache?.has(b.channelId) ? `https://discord.com/channels/${guild.id}/${b.channelId}` : isUrl(b?.url) ? b.url : null;
    const emoji = isEmoji(b?.emoji) ? b.emoji : undefined;
    if (!url || !(b.label || emoji)) continue;
    out.push(button({ url, label: b.label || undefined, emoji }));
  }
  return out.slice(0, 5);
}

/** Linha "Boas-vindas de @a, @b e mais 3" (frases inteiras, para a tradução). */
export function greetLine(by, count = by.length) {
  const shown = by.slice(0, 5).map((id) => `<@${id}>`).join(', ');
  const more = count - Math.min(5, by.length);
  return more > 0 ? `-# 👋 Boas-vindas de ${shown} e mais ${more}` : `-# 👋 Boas-vindas de ${shown}`;
}

export function welcomePayload(member, cfgOverride, opts = {}) {
  const w = welcomeCfg(member.guild.id, cfgOverride);
  const vars = memberVars(member);
  const msg = opts.message ?? pickMessage(w);
  // título e texto em blocos separados: cada um é traduzido sozinho
  const head = [w.title ? `## ${fillTemplate(w.title, vars)}` : null, msg ? fillTemplate(msg, vars) : null].filter(Boolean);
  const cardImg = opts.cardFile ? gallery(`attachment://${opts.cardFile}`) : null;
  const blocks = [];
  if (cardImg && w.card.position !== 'bottom') blocks.push(cardImg);
  // foto de quem entrou (dá para desligar no painel → Boas-vindas)
  if (head.length) blocks.push(w.showAvatar === false ? head.map((h) => text(h)) : section(head, thumb(member.displayAvatarURL({ size: 256 }))));
  if (cardImg && w.card.position === 'bottom') blocks.push(cardImg);
  if (isUrl(w.imageUrl)) blocks.push(gallery(w.imageUrl));
  if (w.showFooter !== false) blocks.push(sep(), text(`-# ${member.user.username} • conta criada ${ts(member.user.createdTimestamp)}`));
  const btns = welcomeButtons(member.guild, w, member.id);
  if (btns.length) blocks.push(row(...btns));
  return v2([container(blocks, { accent: accentOf(member.guild.id) })], { mentions: [member.id] });
}

// ───────────────────────── apagar depois ─────────────────────────
const timers = new Map();

async function runDelete(guildId, messageId) {
  timers.delete(messageId);
  const st = getState(guildId, DEL(messageId));
  deleteState(guildId, DEL(messageId));
  deleteState(guildId, GREET(messageId));
  const ch = getClient()?.guilds?.cache?.get(guildId)?.channels?.cache?.get(st?.ch);
  await ch?.messages?.delete(messageId).catch(() => null);
}
function arm(guildId, messageId, at) {
  clearTimeout(timers.get(messageId));
  const t = setTimeout(() => withGuild(guildId, () => runDelete(guildId, messageId)).catch((e) => log.warn('boas-vindas', e.message)), Math.max(0, Math.min(at - Date.now(), 2 ** 31 - 1)));
  t.unref?.();
  timers.set(messageId, t);
}
/** Marca a mensagem para sumir daqui a X segundos (sobrevive a reinício do bot). */
export function scheduleDelete(guildId, channelId, messageId, seconds) {
  const secs = clampSecs(seconds);
  if (!secs) return null;
  const at = Date.now() + secs * 1000;
  setState(guildId, DEL(messageId), { ch: channelId, at });
  arm(guildId, messageId, at);
  return at;
}
export const pendingDeletes = (guildId) => listState(guildId, 'wdel:').map((r) => ({ messageId: r.key.slice(5), ...r.value }));

/** Volta a cuidar das mensagens marcadas para sumir e limpa registros velhos. */
export function startWelcome(client) {
  for (const guild of client.guilds.cache.values()) for (const { key, value } of listState(guild.id, 'wdel:')) arm(guild.id, key.slice(5), value?.at ?? 0);
  const prune = () => {
    for (const guild of client.guilds.cache.values()) {
      for (const { key, value } of listState(guild.id, 'wmsg:')) if (Date.now() - (value?.at ?? 0) > 7 * 86_400_000) deleteState(guild.id, key);
      for (const { key, value } of listState(guild.id, 'wgreet:')) if (Date.now() - (value?.at ?? 0) > 30 * 86_400_000) deleteState(guild.id, key);
    }
  };
  prune();
  setInterval(prune, 3_600_000).unref();
}

// ───────────────────────── enviar ─────────────────────────
/** Monta (com a imagem, se ligada) e envia a mensagem de boas-vindas no canal. */
export async function sendWelcome(member, ch, { test = false } = {}) {
  const g = member.guild.id;
  const w = welcomeCfg(g);
  const files = [];
  let cardFile = null;
  if (w.card.enabled) {
    try {
      files.push({ attachment: await welcomeCardFor(member, w.card), name: CARD_FILE });
      cardFile = CARD_FILE;
    } catch (e) {
      log.warn('boas-vindas', `imagem não gerada: ${e.message}`);
    }
  }
  const msg = await ch.send({ ...welcomePayload(member, w, { cardFile, test }), files });
  scheduleDelete(g, ch.id, msg.id, w.deleteAfter);
  if (!test && w.deleteOnLeave) setState(g, MSG(member.id), { ch: ch.id, msg: msg.id, at: Date.now() });
  if (!test && w.greet.enabled) setState(g, GREET(msg.id), { userId: member.id, by: [], count: 0, at: Date.now() });
  return msg;
}

/** Dados da imagem vindos do painel (prévia sem salvar): só o que a imagem usa, com limites. */
export function cleanWelcomeCard(input) {
  const d = DEFAULT_GUILD_CONFIG.welcome.card;
  const c = input && typeof input === 'object' ? input : {};
  const str = (v, max, def) => (typeof v === 'string' ? v.slice(0, max) : def);
  return {
    ...d,
    title: str(c.title, 60, d.title),
    subtitle: str(c.subtitle, 120, d.subtitle),
    background: /^https?:\/\//.test(c.background ?? '') ? String(c.background).slice(0, 500) : '',
    color: /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color : '',
    shape: c.shape === 'square' ? 'square' : 'round',
  };
}

/** Imagem de boas-vindas de um membro. */
export function welcomeCardFor(member, cardCfg) {
  const vars = memberVars(member);
  return renderWelcomeCard({
    avatar: member.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true }),
    name: member.displayName ?? member.user?.username,
    server: member.guild.name,
    card: cardCfg,
    vars: { ...vars, user: vars.displayname },
    accent: intToHex(accentOf(member.guild.id)),
  });
}

export async function onMemberJoin(member) {
  const cfg = getGuildConfig(member.guild.id);
  const w = welcomeCfg(member.guild.id);

  // blacklist: bane de novo quem estiver na lista
  if (cfg.moderation.blacklist.includes(member.id)) {
    await member.ban({ reason: 'Usuário na blacklist do servidor' }).catch(() => null);
    return;
  }

  const roles = [...w.autoRoles];
  if (cfg.staff.register.unregisteredRoleId) roles.push(cfg.staff.register.unregisteredRoleId);
  if (cfg.staff.verify.removeRoleId) roles.push(cfg.staff.verify.removeRoleId);
  const valid = [...new Set(roles)].filter((id) => member.guild.roles.cache.has(id));
  if (valid.length && !member.user.bot) await member.roles.add(valid, 'Cargos automáticos').catch(() => null);

  const skipBot = member.user.bot && w.ignoreBots;
  if (w.enabled && w.channelId && !skipBot) {
    const ch = member.guild.channels.cache.get(w.channelId);
    if (ch?.isTextBased()) await sendWelcome(member, ch).catch((e) => log.warn('boas-vindas', e.message));
  }
  if (w.dmEnabled && !member.user.bot) {
    await member.send(card({ body: fillTemplate(w.dmMessage, memberVars(member)), thumbnail: w.dmIcon === false ? undefined : (member.guild.iconURL() ?? undefined) })).catch(() => null);
  }

  await sendLog(member.guild, 'members', {
    title: '📥 Membro entrou',
    body: `${member} (\`${member.user.username}\`)\n**Conta criada:** ${ts(member.user.createdTimestamp, 'D')} (${ts(member.user.createdTimestamp)})\n**Membros:** ${member.guild.memberCount}`,
    color: COLORS.success,
    thumbnail: member.displayAvatarURL(),
  });
}

export async function onMemberLeave(member) {
  const g = member.guild.id;
  const w = welcomeCfg(g);
  // o bem-vindo de quem saiu some do chat
  const rec = getState(g, MSG(member.id));
  if (rec) {
    deleteState(g, MSG(member.id));
    if (w.deleteOnLeave) {
      clearTimeout(timers.get(rec.msg));
      timers.delete(rec.msg);
      deleteState(g, DEL(rec.msg));
      deleteState(g, GREET(rec.msg));
      await member.guild.channels.cache.get(rec.ch)?.messages?.delete(rec.msg).catch(() => null);
    }
  }
  if (w.leaveEnabled && w.leaveChannelId && !(member.user?.bot && w.ignoreBots)) {
    const ch = member.guild.channels.cache.get(w.leaveChannelId);
    if (ch?.isTextBased()) {
      const msg = await ch
        .send(card({ body: fillTemplate(w.leaveMessage, memberVars(member)), color: systemColor(g, 'leave') ?? COLORS.danger, thumbnail: w.leaveAvatar === false ? undefined : member.displayAvatarURL() }))
        .catch(() => null);
      if (msg) scheduleDelete(g, ch.id, msg.id, w.leaveDeleteAfter);
    }
  }
  await sendLog(member.guild, 'members', {
    title: '📤 Membro saiu',
    body: `<@${member.id}> (\`${member.user?.username}\`)\n**Entrou:** ${member.joinedTimestamp ? ts(member.joinedTimestamp) : '—'}`,
    color: COLORS.danger,
    thumbnail: member.displayAvatarURL(),
  });
}

// ───────────────────────── botão "Dar boas-vindas" ─────────────────────────
/** Coloca (ou troca) o bloco "Boas-vindas de…" dentro da mensagem. */
export function setGreetBlock(components, content) {
  const walk = (list) => {
    for (const c of list ?? []) {
      if (c.id === GREET_ID && c.type === 10) {
        c.content = content;
        return true;
      }
      if (walk(c.components)) return true;
    }
    return false;
  };
  if (walk(components)) return components;
  const box = components.find((c) => c.type === 17);
  (box?.components ?? components).push({ type: 10, id: GREET_ID, content });
  return components;
}

/** As imagens anexadas voltam a apontar para o anexo (o Discord devolve o link do CDN). */
export function relinkAttachments(components, names) {
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (o.media?.url) {
      const file = names.find((n) => new RegExp(`/${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?|$)`).test(o.media.url));
      if (file) o.media = { url: `attachment://${file}` };
    }
    for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v);
  };
  components.forEach(walk);
  return components;
}

export const welcomeButtonsHandler = {
  data: { name: 'boasvindas' },
  category: 'social',
  async component(interaction, action, args) {
    if (action !== 'oi') return;
    const [userId] = args;
    const g = interaction.guildId;
    if (interaction.user.id === userId) return interaction.reply(info('👋 Essa é a sua mensagem de boas-vindas! Os outros membros usam este botão para te dar oi.', { ephemeral: true }));
    const st = getState(g, GREET(interaction.message.id)) ?? { userId, by: [], count: 0, at: interaction.message.createdTimestamp ?? Date.now() };
    if (st.by.includes(interaction.user.id)) return interaction.reply(failure(`Você já deu boas-vindas para <@${userId}>.`));
    st.by.push(interaction.user.id);
    st.by = st.by.slice(-200);
    st.count = (st.count ?? 0) + 1;
    setState(g, GREET(interaction.message.id), st);
    const line = greetLine(st.by, st.count);
    const base = interaction.message.components.map((c) => (c.toJSON ? c.toJSON() : c));
    const names = [...(interaction.message.attachments?.values?.() ?? [])].map((a) => a.name);
    const tries = [relinkAttachments(structuredClone(base), names), structuredClone(base)];
    for (const comps of tries) {
      try {
        await interaction.update({ components: setGreetBlock(comps, line), allowedMentions: { parse: [] } });
        return;
      } catch (e) {
        log.warn('boas-vindas', `não consegui atualizar a mensagem: ${e.message}`);
      }
    }
    return interaction.reply(info(`👋 Você deu boas-vindas para <@${userId}>!`, { ephemeral: true }));
  },
};

export { CARD_FILE, GREET_ID };
