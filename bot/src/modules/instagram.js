// Instagram e Stories.
// Quem manda foto/vídeo num canal do feed (ou do story) tem a mensagem trocada por um post no
// estilo do app, reenviado por WEBHOOK com o nome e a foto da pessoa: curtir, comentar, ver
// comentários, perfil e apagar. Stories somem sozinhos depois de X horas.
// Posts ficam em guild_state "ig:<id da mensagem>"; o perfil (seguidores, curtidas) fica no membro.
import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { getGuildConfig, getMember, updateMember, getState, setState, deleteState, listState, addTimer, removeTimer } from '../db/database.js';
import { container, text, section, thumb, row, button, v2, card, COLORS, Style, accentFor, modal, label, textInput } from '../lib/ui.js';
import { E, emojiText, emojiContext } from '../lib/emojis.js';
import { sendLog, log } from '../lib/logger.js';
import { hasAnyRole, isAdmin, num, ts, truncate } from '../lib/util.js';
import { vipPerm } from '../lib/vip.js';

import { planAllows } from '../lib/plans.js';
export const cfgOf = (g) => getGuildConfig(g).instagram;
const KEY = (msgId) => `ig:${msgId}`;
export const postOf = (g, msgId) => (msgId ? getState(g, KEY(msgId)) : null);
const savePost = (g, p) => setState(g, KEY(p.messageId), p);
const jump = (g, p) => `https://discord.com/channels/${g}/${p.channelId}/${p.messageId}`;

/** Mensagens que o próprio bot apagou (troca pelo post): não vão para o log de mensagens apagadas. */
export const quietDeletes = new Set();
const quietDelete = async (message) => {
  quietDeletes.add(message.id);
  setTimeout(() => quietDeletes.delete(message.id), 60_000).unref?.();
  await message.delete().catch(() => null);
};

// ── permissões ──
export const isMod = (member) => !!member && (isAdmin(member) || !!member.permissions?.has?.(P.ManageMessages));
/** Pode postar? Cargos escolhidos no painel, moderação, ou nível VIP com essa permissão (instaFeed/instaStories). */
export const canPost = (member, roles, vipKey = null) => !roles?.length || isMod(member) || hasAnyRole(member, roles) || (vipKey && !!vipPerm(member.guild.id, member.id, vipKey));
export const isVerified = (member) => !!member && (hasAnyRole(member, cfgOf(member.guild.id).verifiedRoles) || !!vipPerm(member.guild.id, member.id, 'instaVerified'));
export const uploadLimitMb = (guild) => [10, 10, 50, 100][guild.premiumTier ?? 0] ?? 10;
const rolesText = (roles) => roles.map((id) => `<@&${id}>`).join(', ');

export function activeStories(guildId, userId = null) {
  const now = Date.now();
  return listState(guildId, 'ig:')
    .map((r) => r.value)
    .filter((p) => p?.kind === 'story' && p.expiresAt > now && (!userId || p.authorId === userId))
    .sort((a, b) => a.at - b.at);
}

// ── webhook por canal ──
const hooks = new Map(); // id do canal → Webhook
const HOOK = (chId) => `igwh:${chId}`;
const canHook = (channel) => typeof channel?.createWebhook === 'function' && !channel.isThread?.();

async function hookFor(channel, fresh = false) {
  if (!canHook(channel)) return null;
  if (fresh) {
    hooks.delete(channel.id);
    deleteState(channel.guild.id, HOOK(channel.id));
  }
  if (hooks.has(channel.id)) return hooks.get(channel.id);
  const client = channel.client;
  const saved = getState(channel.guild.id, HOOK(channel.id));
  let wh = saved ? await client.fetchWebhook(saved.id, saved.token).catch(() => null) : null;
  if (!wh) {
    // reaproveita um webhook nosso que já esteja no canal (limite de 15 por canal)
    const list = await channel.fetchWebhooks().catch(() => null);
    wh = list?.find((w) => w.applicationId === client.application?.id && w.token) ?? null;
  }
  if (!wh)
    wh = await channel
      .createWebhook({ name: 'Baicon Instagram', avatar: client.user.displayAvatarURL({ extension: 'png', size: 256 }), reason: 'Instagram do Baicon (posts com o nome de quem postou)' })
      .catch((err) => (log.warn('instagram: não consegui criar o webhook —', err.message), null));
  if (wh) {
    hooks.set(channel.id, wh);
    setState(channel.guild.id, HOOK(channel.id), { id: wh.id, token: wh.token });
  }
  return wh;
}

/** Nome do webhook: o Discord recusa "discord"/"clyde" e nomes vazios. */
const hookName = (member) =>
  (String(member.displayName ?? member.user?.username ?? 'Membro').replace(/discord/gi, 'dsc').replace(/clyde/gi, 'cl').trim() || member.user?.username || 'Membro').slice(0, 80);

/** Envia como a pessoa (webhook) ou como o bot se não der. */
async function publish(channel, member, payload, files, useWebhook) {
  if (useWebhook) {
    for (const fresh of [false, true]) {
      const wh = await hookFor(channel, fresh);
      if (!wh) break;
      try {
        const msg = await wh.send({ ...payload, files, username: hookName(member), avatarURL: member.displayAvatarURL({ extension: 'png', size: 256 }), withComponents: true });
        return { msg, via: 'webhook', webhookId: wh.id };
      } catch (err) {
        if (err.code !== 10015) {
          log.warn('instagram: webhook falhou, postando como o bot —', err.message);
          break;
        }
        // webhook apagado por alguém: cria outro e tenta mais uma vez
      }
    }
  }
  const msg = await channel.send({ ...payload, files });
  return { msg, via: 'bot', webhookId: null };
}

/** Edita o post já publicado (curtidas e comentários feitos fora do próprio post). */
export async function refreshPost(guild, p) {
  const channel = guild.channels.cache.get(p.channelId);
  if (!channel) return;
  const view = postView(guild.id, p);
  const body = { components: view.components, allowedMentions: view.allowedMentions };
  if (p.via === 'webhook') {
    const wh = await hookFor(channel);
    if (wh?.id === p.webhookId) await wh.editMessage(p.messageId, { ...body, withComponents: true }).catch(() => null);
  } else await channel.messages.edit(p.messageId, body).catch(() => null);
}

async function deleteMessageOf(guild, p) {
  const channel = guild.channels.cache.get(p.channelId);
  if (!channel) return;
  quietDeletes.add(p.messageId);
  if (p.via === 'webhook') {
    const wh = await hookFor(channel);
    if (wh?.id === p.webhookId && (await wh.deleteMessage(p.messageId).then(() => true).catch(() => false))) return;
  }
  await channel.messages.delete(p.messageId).catch(() => null);
}

// ── como o post aparece ──
const mediaGallery = (files) => ({
  type: 12,
  items: files.slice(0, 10).map((f) => ({ media: { url: `attachment://${f.name}` }, ...(f.spoiler ? { spoiler: true } : {}) })),
});

function postButtons(g, p) {
  const c = cfgOf(g);
  const story = p.kind === 'story';
  const likeEmoji = story ? c.stories.likeEmoji : c.likeEmoji;
  const btns = [button({ id: 'ig:like', label: num(p.likes.length), emoji: emojiText(likeEmoji) ? likeEmoji : 'bc:like' })];
  if (story) {
    if (c.stories.replies) btns.push(button({ id: 'ig:reply', label: 'Responder', emoji: emojiText(c.stories.replyEmoji) ? c.stories.replyEmoji : 'bc:reply' }));
  } else if (c.comments) {
    btns.push(button({ id: 'ig:comment', label: 'Comentar', emoji: emojiText(c.commentEmoji) ? c.commentEmoji : 'bc:chat' }));
    if (p.comments.length) btns.push(button({ id: 'ig:comments', label: `${num(p.comments.length)} ${p.comments.length === 1 ? 'comentário' : 'comentários'}` }));
  }
  btns.push(button({ id: `ig:profile:${p.authorId}`, label: 'Perfil', emoji: 'bc:profile' }));
  btns.push(button({ id: 'ig:del', emoji: 'bc:clear' }));
  return row(...btns.slice(0, 5));
}

export function postView(g, p) {
  const badge = p.verified ? ` ${E.verify}` : '';
  const story = p.kind === 'story';
  const blocks = [];
  // sem webhook o autor não aparece no topo da mensagem: mostra nome e foto dentro do post
  if (p.via === 'bot') blocks.push(section([`**${p.name}**${badge}`, `-# @${p.username}${story ? ' · story' : ''}`], thumb(p.avatar)));
  if (story) blocks.push(text(`-# ${E.camera} **Story** · some ${ts(p.expiresAt, 'R')}`));
  blocks.push(mediaGallery(p.files));
  const lines = [];
  if (p.caption) lines.push(story ? p.caption : `**${p.name}**${badge} ${p.caption}`);
  for (const cm of p.comments.slice(-2)) lines.push(`-# ${E.chat} **${cm.n}** ${truncate(cm.t.replace(/\n+/g, ' '), 120)}`);
  if (p.comments.length > 2) lines.push(`-# Ver todos os ${num(p.comments.length)} comentários no botão abaixo`);
  if (!story) lines.push(`-# ${ts(p.at, 'R')}`);
  if (lines.length) blocks.push(text(lines.join('\n')));
  blocks.push(postButtons(g, p));
  return v2([container(blocks, { accent: accentFor(g) })]);
}

// ── criar post/story ──
const EXT = (name, type) => {
  const e = String(name ?? '').split('.').pop().toLowerCase();
  return /^[a-z0-9]{2,5}$/.test(e) ? e : type.startsWith('video/') ? 'mp4' : 'png';
};

/**
 * Cria um post (kind 'post') ou story (kind 'story') a partir de anexos.
 * media: [{ url, name, contentType, size, spoiler }]. Retorna { post } ou { error }.
 */
export async function createPost(guild, member, { kind, channel, media, caption = '' }) {
  const c = cfgOf(guild.id);
  const story = kind === 'story';
  if (!c.enabled) return { error: 'O Instagram está desligado neste servidor.' };
  if (story && !c.stories.enabled) return { error: 'Os stories estão desligados neste servidor.' };
  const roles = story ? c.stories.roles : c.roles;
  if (!canPost(member, roles, story ? 'instaStories' : 'instaFeed')) return { error: `Só quem tem ${rolesText(roles)} pode postar ${story ? 'stories' : 'aqui'}.` };

  const files = media.filter((m) => /^(image|video)\//.test(m.contentType ?? '')).slice(0, story ? 1 : 4);
  if (!files.length) return { error: 'Mande uma foto ou um vídeo.' };
  const limit = uploadLimitMb(guild);
  const big = files.find((f) => (f.size ?? 0) > limit * 1024 * 1024);
  if (big) return { error: `**${big.name ?? 'Arquivo'}** passa de ${limit} MB, o limite deste servidor.` };

  const data = getMember(guild.id, member.id).insta;
  if (!story && c.cooldownMinutes > 0 && Date.now() - (data.lastAt ?? 0) < c.cooldownMinutes * 60_000)
    return { error: `Espere ${ts((data.lastAt ?? 0) + c.cooldownMinutes * 60_000, 'R')} para postar de novo.` };
  if (story && activeStories(guild.id, member.id).length >= Math.max(1, c.stories.maxActive))
    return { error: c.stories.maxActive <= 1 ? 'Você já tem um story no ar. Espere ele sumir ou apague para postar outro.' : `Você já tem ${c.stories.maxActive} stories no ar. Espere um sumir ou apague um.` };

  // baixa antes de apagar a mensagem original (o link do Discord morre junto com ela)
  let buffers;
  try {
    buffers = await Promise.all(
      files.map(async (f, i) => {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error(`download ${res.status}`);
        const name = `${f.spoiler ? 'SPOILER_' : ''}${story ? 'story' : 'post'}${i + 1}.${EXT(f.name, f.contentType)}`;
        return { attachment: Buffer.from(await res.arrayBuffer()), name, spoiler: !!f.spoiler };
      }),
    );
  } catch (err) {
    log.warn('instagram: download', err.message);
    return { error: 'Não consegui baixar o arquivo. Tente de novo.' };
  }

  const now = Date.now();
  const p = {
    kind: story ? 'story' : 'post',
    authorId: member.id,
    name: member.displayName ?? member.user.username,
    username: member.user.username,
    avatar: member.displayAvatarURL({ extension: 'png', size: 256 }),
    verified: isVerified(member),
    channelId: channel.id,
    caption: truncate(String(caption ?? '').trim(), story ? 300 : 1000),
    files: buffers.map((b) => ({ name: b.name, spoiler: b.spoiler })),
    likes: [],
    comments: [],
    at: now,
    // modo 'clear': some na próxima limpeza do canal · modo 'each': X horas depois de postado
    expiresAt: story ? (c.stories.mode === 'each' ? now + Math.max(1, Math.min(168, c.stories.hours)) * 3_600_000 : nextClear(guild.id, now)) : null,
  };
  const useWebhook = story ? c.stories.webhook : c.webhook;
  let sent;
  try {
    sent = await emojiContext.run({ guildId: guild.id, system: 'instagram' }, () => publish(channel, member, postView(guild.id, { ...p, via: useWebhook && canHook(channel) ? 'webhook' : 'bot' }), buffers.map(({ attachment, name }) => ({ attachment, name })), useWebhook));
  } catch (err) {
    log.warn('instagram: publicar', err.message);
    return { error: `Não consegui publicar: ${err.message}` };
  }
  // se caiu para "como o bot", o cabeçalho com nome e foto precisa aparecer: edita na hora
  Object.assign(p, { messageId: sent.msg.id, via: sent.via, webhookId: sent.webhookId });
  if (sent.via === 'bot' && useWebhook) await sent.msg.edit({ components: postView(guild.id, p).components }).catch(() => null);
  savePost(guild.id, p);

  updateMember(guild.id, member.id, (d) => {
    if (story) return;
    d.insta.postCount += 1;
    d.insta.lastAt = now;
    d.insta.posts = [...d.insta.posts, { id: p.messageId, ch: channel.id, at: now }].slice(-20);
  });
  if (story && c.stories.mode === 'each') addTimer({ guildId: guild.id, userId: p.messageId, type: 'story-expire', runAt: p.expiresAt, data: { messageId: p.messageId } });
  return { post: p, url: jump(guild.id, p) };
}

/** Aviso rápido no canal (some sozinho) — usado quando a mensagem original é recusada. */
async function notice(channel, userId, body) {
  const m = await channel.send(card({ body: `<@${userId}> ${body}`, color: COLORS.warning, mentions: [userId] })).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => null), 9_000).unref?.();
}

const warned = new Set();

/** messageCreate: troca fotos/vídeos dos canais do Instagram por posts. Retorna true se tratou. */
export async function onInstagramMessage(message) {
  const c = cfgOf(message.guildId);
  if (!c.enabled) return false;
  const isStory = c.stories.enabled && c.stories.channelId === message.channelId;
  const isFeed = !isStory && c.channels.includes(message.channelId);
  if (!isFeed && !isStory) return false;
  const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!member) return false;
  // sem poder apagar a mensagem original o post ficaria duplicado: avisa uma vez no console e não mexe
  const perms = message.channel.permissionsFor?.(message.guild.members.me);
  if (perms && !perms.has(P.ManageMessages)) {
    if (!warned.has(message.channelId)) log.warn(`instagram: sem "Gerenciar mensagens" em #${message.channel.name} — não dá para trocar as fotos por posts.`);
    warned.add(message.channelId);
    return false;
  }
  const media = [...message.attachments.values()].filter((a) => /^(image|video)\//.test(a.contentType ?? ''));
  if (!media.length) {
    // conversa da staff fica; o resto some (o canal é só de posts)
    if (isMod(member) || (isFeed && !c.onlyMedia)) return false;
    await quietDelete(message);
    await notice(message.channel, member.id, isStory ? 'aqui é só para stories: mande uma **foto ou vídeo** (o texto vira a legenda).' : 'aqui é só para posts: mande uma **foto ou vídeo** — o texto da mensagem vira a legenda.');
    return true;
  }
  // stories sem repostar: a foto fica como a pessoa mandou (só confere o cargo); o canal é limpo no horário
  if (isStory && !c.stories.repost) {
    if (canPost(member, c.stories.roles, 'instaStories')) return false;
    await quietDelete(message);
    await notice(message.channel, member.id, `Só quem tem ${rolesText(c.stories.roles)} pode postar stories.`);
    return true;
  }
  const r = await createPost(message.guild, member, {
    kind: isStory ? 'story' : 'post',
    channel: message.channel,
    media: media.map((a) => ({ url: a.url, name: a.name, contentType: a.contentType, size: a.size, spoiler: a.spoiler })),
    caption: message.content,
  });
  await quietDelete(message);
  if (r.error) await notice(message.channel, member.id, r.error);
  return true;
}

// ── ações nos posts ──
export function toggleLike(guildId, msgId, userId) {
  const p = postOf(guildId, msgId);
  if (!p) return null;
  const liked = p.likes.includes(userId);
  p.likes = liked ? p.likes.filter((id) => id !== userId) : [...p.likes, userId];
  savePost(guildId, p);
  if (userId !== p.authorId) updateMember(guildId, p.authorId, (d) => void (d.insta.likesReceived = Math.max(0, d.insta.likesReceived + (liked ? -1 : 1))));
  return { p, liked: !liked };
}

export function addComment(guildId, msgId, member, content) {
  const p = postOf(guildId, msgId);
  if (!p) return null;
  p.comments.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, u: member.id, n: member.displayName ?? member.user?.username, t: truncate(content.trim(), 300), at: Date.now() });
  p.comments = p.comments.slice(-200);
  savePost(guildId, p);
  return p;
}

export function removeComment(guildId, msgId, commentId) {
  const p = postOf(guildId, msgId);
  if (!p) return null;
  p.comments = p.comments.filter((c) => c.id !== commentId);
  savePost(guildId, p);
  return p;
}

/** Apaga o post (autor, moderação ou expiração do story). */
export async function deletePost(guild, msgId, by = null) {
  const p = postOf(guild.id, msgId);
  if (!p) return null;
  deleteState(guild.id, KEY(msgId));
  if (p.kind === 'story') removeTimer(guild.id, msgId, 'story-expire');
  else
    updateMember(guild.id, p.authorId, (d) => {
      d.insta.postCount = Math.max(0, d.insta.postCount - 1);
      d.insta.likesReceived = Math.max(0, d.insta.likesReceived - p.likes.filter((id) => id !== p.authorId).length);
      d.insta.posts = d.insta.posts.filter((x) => x.id !== msgId);
    });
  await deleteMessageOf(guild, p);
  if (by && by !== p.authorId)
    await sendLog(guild, 'messages', { title: `🗑️ ${p.kind === 'story' ? 'Story' : 'Post'} apagado`, body: `**Autor:** <@${p.authorId}>\n**Por:** <@${by}>\n**Canal:** <#${p.channelId}>${p.caption ? `\n>>> ${truncate(p.caption, 500)}` : ''}`, color: COLORS.danger }, cfgOf(guild.id).logChannelId);
  return p;
}

/** Mensagem do post apagada à mão: esquece o post. */
export function forgetPost(guildId, msgId) {
  const p = postOf(guildId, msgId);
  if (!p || quietDeletes.has(msgId)) return;
  deleteState(guildId, KEY(msgId));
  if (p.kind === 'story') removeTimer(guildId, msgId, 'story-expire');
  else updateMember(guildId, p.authorId, (d) => void (d.insta.posts = d.insta.posts.filter((x) => x.id !== msgId)));
}

export async function expireStory(guild, msgId) {
  const p = postOf(guild.id, msgId);
  if (p?.kind !== 'story') return;
  await deletePost(guild, msgId);
}

export function toggleFollow(guildId, viewerId, targetId) {
  const following = getMember(guildId, viewerId).insta.following.includes(targetId);
  updateMember(guildId, viewerId, (d) => void (d.insta.following = following ? d.insta.following.filter((id) => id !== targetId) : [...d.insta.following, targetId]));
  updateMember(guildId, targetId, (d) => void (d.insta.followers = following ? d.insta.followers.filter((id) => id !== viewerId) : [...new Set([...d.insta.followers, viewerId])]));
  return !following;
}

// ── perfil ──
export function profileView(guild, user, member, viewerId) {
  const g = guild.id;
  const c = cfgOf(g);
  const m = getMember(g, user.id);
  const d = m.insta;
  const badge = isVerified(member) ? ` ${E.verify}` : '';
  const posts = d.posts.filter((x) => postOf(g, x.id)).slice(-5).reverse();
  const stories = activeStories(g, user.id);
  const name = member?.displayName ?? user.globalName ?? user.username;
  const blocks = [
    section(
      [`## ${name}${badge}`, `-# @${user.username}`, m.about ? `> ${truncate(m.about, 200).replace(/\n/g, '\n> ')}` : null].filter(Boolean),
      thumb(user.displayAvatarURL({ size: 256 })),
    ),
    text(`**${num(d.postCount)}** posts  ·  **${num(d.followers.length)}** seguidores  ·  **${num(d.following.length)}** seguindo\n${emojiText(c.likeEmoji, E.like)} **${num(d.likesReceived)}** curtidas recebidas`),
  ];
  const list = [];
  if (stories.length) list.push(`${E.camera} **${stories.length} ${stories.length === 1 ? 'story' : 'stories'} no ar:** ${stories.map((s, i) => `[${i + 1}](${jump(g, s)})`).join(' · ')}`);
  if (posts.length) list.push(`**Últimos posts:**\n${posts.map((x) => `- [Post de ${ts(x.at, 'd')}](https://discord.com/channels/${g}/${x.ch}/${x.id})`).join('\n')}`);
  if (!list.length) list.push('-# Ainda não postou nada.');
  blocks.push(text(list.join('\n')));
  const own = viewerId === user.id;
  const follows = getMember(g, viewerId).insta.following.includes(user.id);
  if (!own) blocks.push(row(button({ id: `ig:follow:${user.id}`, label: follows ? 'Seguindo' : 'Seguir', emoji: follows ? 'bc:ok' : 'bc:plus', style: follows ? Style.Secondary : Style.Primary })));
  return v2([container(blocks, { accent: accentFor(g) })], { ephemeral: true });
}

/** Lista de comentários (só para quem clicou), com opção de apagar os que a pessoa pode. */
export function commentsView(guild, p, viewer) {
  const canAll = viewer.id === p.authorId || isMod(viewer);
  const list = p.comments.slice(-15);
  const blocks = [
    text(`### ${E.chat} Comentários · ${num(p.comments.length)}`),
    text(list.length ? list.map((c) => `**${c.n}** ${ts(c.at, 'R')}\n${c.t}`).join('\n\n').slice(0, 3800) : '-# Ninguém comentou ainda.'),
  ];
  const removable = list.filter((c) => canAll || c.u === viewer.id).reverse();
  const out = [container(blocks, { accent: accentFor(guild.id) })];
  if (removable.length)
    out.push(
      row({
        type: 3,
        custom_id: `ig:uncomment:${p.messageId}`,
        placeholder: 'Apagar um comentário…',
        options: removable.slice(0, 25).map((c) => ({ label: truncate(`${c.n}: ${c.t.replace(/\n+/g, ' ')}`, 100), value: c.id })),
      }),
    );
  return v2(out, { ephemeral: true });
}

export const commentModal = (msgId) =>
  modal(`ig:commentsave:${msgId}`, 'Comentar', [label('Comentário', textInput({ id: 'text', paragraph: true, max: 300, placeholder: 'Escreva um comentário…' }))]);

export const replyModal = (msgId) =>
  modal(`ig:replysave:${msgId}`, 'Responder story', [label('Mensagem', textInput({ id: 'text', paragraph: true, max: 300, placeholder: 'Ela chega por DM para quem postou' }))]);

/** Escolhe o canal de um post feito pelo comando: o atual se for do feed, senão o primeiro do feed. */
export function feedChannelFor(guild, currentId) {
  const c = cfgOf(guild.id);
  const ids = c.channels.includes(currentId) ? [currentId, ...c.channels] : c.channels;
  return ids.map((id) => guild.channels.cache.get(id)).find((ch) => ch?.isTextBased?.() && ch.type !== ChannelType.GuildCategory) ?? null;
}

// ── limpeza diária do canal de stories (modo 'clear') ──
const BRT = -3 * 3_600_000;
const DAY = 86_400_000;
/** Última limpeza programada até agora (hora escolhida, horário de Brasília). */
function lastScheduledClear(g, now = Date.now()) {
  const hour = Math.min(23, Math.max(0, Number(cfgOf(g).stories.clearHour) || 0));
  const local = new Date(now + BRT);
  local.setUTCHours(hour, 0, 0, 0);
  let at = local.getTime() - BRT;
  if (at > now) at -= DAY;
  return at;
}
export const nextClear = (g, now = Date.now()) => lastScheduledClear(g, now) + DAY;

/** Apaga tudo do canal de stories (e esquece os stories). Retorna quantas mensagens saíram. */
export async function clearStories(guild) {
  const c = cfgOf(guild.id).stories;
  const ch = guild.channels.cache.get(c.channelId);
  if (!ch?.isTextBased?.()) return 0;
  let removed = 0;
  for (let round = 0; round < 50; round++) {
    const batch = await ch.messages.fetch({ limit: 100 }).catch(() => null);
    if (!batch?.size) break;
    for (const id of batch.keys()) quietDeletes.add(id);
    const recent = batch.filter((m) => Date.now() - m.createdTimestamp < 13.5 * DAY);
    if (recent.size > 1) removed += (await ch.bulkDelete(recent, true).catch(() => null))?.size ?? 0;
    else if (recent.size === 1) removed += (await recent.first().delete().then(() => 1).catch(() => 0)) ?? 0;
    // mensagens com mais de 14 dias não entram no bulkDelete: uma por uma
    for (const m of batch.filter((x) => !recent.has(x.id)).values()) removed += await m.delete().then(() => 1).catch(() => 0);
    if (batch.size < 100) break;
  }
  for (const r of listState(guild.id, 'ig:')) if (r.value?.kind === 'story' && r.value.channelId === ch.id) {
    deleteState(guild.id, r.key);
    removeTimer(guild.id, r.value.messageId, 'story-expire');
  }
  setTimeout(() => quietDeletes.clear(), 60_000).unref?.();
  return removed;
}

export function startStoryCleaner(client) {
  const tick = async () => {
    for (const guild of client.guilds.cache.values()) {
      if (!planAllows(guild.id, 'comunidade')) continue; // plano do servidor não inclui
      const c = cfgOf(guild.id);
      if (!c.enabled || !c.stories.enabled || !c.stories.channelId || c.stories.mode === 'each') continue;
      const last = getState(guild.id, 'stories:lastClear');
      const due = lastScheduledClear(guild.id);
      if (!last) {
        setState(guild.id, 'stories:lastClear', Date.now()); // primeira vez: só começa a contar
        continue;
      }
      if (last >= due) continue;
      setState(guild.id, 'stories:lastClear', Date.now());
      const n = await clearStories(guild).catch((err) => (log.warn('stories', err.message), 0));
      if (n) log.info(`stories: canal limpo em ${guild.name} (${n} mensagens).`);
    }
  };
  setInterval(tick, 60_000).unref();
}