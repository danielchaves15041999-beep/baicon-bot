// Tellonym: cartão em imagem (estilo do app), banner opcional, responder em tópico, denunciar.
import { MessageFlags } from 'discord.js';
import { getGuildConfig, getState, setState } from '../db/database.js';
import { text, gallery, row, button, v2, forEdit, card, COLORS, Style, modal, label, textInput, checkbox, userSelect } from '../lib/ui.js';
import { renderTellCard, timeLabel } from '../lib/tellcard.js';
import { sendLog } from '../lib/logger.js';
import { truncate, isUrl } from '../lib/util.js';

const avatarUrl = (user) => user.displayAvatarURL({ extension: 'png', size: 64, forceStatic: true });

/** Modal para escrever um tellonym. Sem alvo → inclui um seletor de membro. */
export function tellModal(guildId, target) {
  const cfg = getGuildConfig(guildId).social.tellonym;
  const fields = [];
  if (target) fields.push({ type: 10, content: `Escrevendo para **${target.username}**. Seja gentil — mensagens ofensivas podem ser punidas.` });
  else fields.push(label('Para quem', userSelect({ id: 'to', placeholder: 'Escolha o membro', min: 1, max: 1 })));
  fields.push(label('Mensagem', textInput({ id: 'msg', paragraph: true, max: 1000, min: 2, placeholder: 'Escreva sua mensagem…' })));
  if (cfg.allowAnonymous) fields.push(label('Enviar anonimamente', checkbox({ id: 'anon', checked: true }), 'Seu nome não aparece no cartão.'));
  return modal(target ? `tellonym:send:${target.id}` : 'tellonym:send', 'Tellonym', fields);
}

/** Publica o tellonym no canal configurado. Retorna a mensagem enviada. */
export async function postTell(guild, { author, target, msg, anonymous }) {
  const cfg = getGuildConfig(guild.id).social.tellonym;
  const channel = guild.channels.cache.get(cfg.channelId);
  if (!channel?.isTextBased()) throw new Error('Canal de tellonym não encontrado. Configure no painel.');
  const authorMember = await guild.members.fetch(author.id).catch(() => null);

  const png = await renderTellCard({
    text: msg,
    authorName: anonymous ? 'Anônimo' : authorMember?.displayName ?? author.username,
    authorAvatar: anonymous ? null : avatarUrl(author),
    tagLabel: 'Marcados',
    tagName: target.username,
    tagAvatar: avatarUrl(target),
    theme: cfg.theme,
  });

  const blocks = [];
  if (isUrl(cfg.bannerUrl)) blocks.push(gallery(cfg.bannerUrl));
  blocks.push(text(`> **Para:** <@${target.id}>`));
  blocks.push(gallery('attachment://tellonym.png'));
  blocks.push(
    row(
      cfg.allowReplies ? button({ id: 'tellonym:view', label: 'Ver comentários', emoji: 'bc:chat' }) : null,
      cfg.allowReplies ? button({ id: 'tellonym:reply', label: 'Responder', emoji: 'bc:reply', style: Style.Primary }) : null,
      button({ id: 'tellonym:report', emoji: 'bc:flag' }),
    ),
  );

  const sent = await channel.send({ ...v2(blocks, { mentions: cfg.mentionTarget ? [target.id] : [] }), files: [{ attachment: png, name: 'tellonym.png' }] });
  setState(guild.id, `tell:${sent.id}`, { authorId: author.id, targetId: target.id, anonymous, text: truncate(msg, 1000), at: Date.now(), comments: [] });
  if (cfg.reactions) await sent.react('❤️').catch(() => null);
  if (anonymous)
    await sendLog(guild, 'messages', { title: '💌 Tellonym anônimo', body: `**Autor real:** <@${author.id}>\n**Para:** <@${target.id}>\n[Ver mensagem](${sent.url})\n>>> ${truncate(msg, 900)}` }, cfg.logChannelId);
  return sent;
}

/** Cartão de exemplo para a prévia do painel. */
export function previewCard(theme, anonymous = true) {
  return renderTellCard({
    text: 'Que servidor incrível, sério! Vocês são demais 💚✨ continua assim que tá lindo 😍',
    authorName: anonymous ? 'Anônimo' : 'luna',
    authorAvatar: anonymous ? null : 'https://cdn.discordapp.com/embed/avatars/3.png',
    tagLabel: 'Marcados',
    tagName: 'usuario_marcado',
    tagAvatar: 'https://cdn.discordapp.com/embed/avatars/1.png',
    theme: theme === 'escuro' ? 'escuro' : 'claro',
  });
}

const MAX_COMMENTS = 50;
const canReply = (cfg, st, userId) => cfg.replyMode === 'everyone' || userId === st.targetId;

/** Botão "Responder": abre o formulário (sem tópico — a resposta vai para "Ver comentários"). */
export async function startReply(interaction) {
  const cfg = getGuildConfig(interaction.guildId).social.tellonym;
  const st = getState(interaction.guildId, `tell:${interaction.message.id}`);
  if (!st) return interaction.reply(card({ body: '❌ Esse tellonym é antigo demais para responder.', color: COLORS.danger, ephemeral: true }));
  if (!canReply(cfg, st, interaction.user.id))
    return interaction.reply(card({ body: `❌ Só <@${st.targetId}> pode responder este tellonym.\nVocê pode ler as respostas em **Ver comentários**.`, color: COLORS.danger, ephemeral: true }));
  if ((st.comments?.length ?? 0) >= MAX_COMMENTS) return interaction.reply(card({ body: '❌ Este tellonym já tem comentários demais.', color: COLORS.danger, ephemeral: true }));
  const isTarget = interaction.user.id === st.targetId;
  return interaction.showModal(
    modal(`tellonym:replysend:${interaction.message.id}`, isTarget ? 'Responder tellonym' : 'Comentar', [
      { type: 10, content: `>>> ${truncate(st.text, 300)}` },
      label(isTarget ? 'Sua resposta' : 'Seu comentário', textInput({ id: 'msg', paragraph: true, max: 1000, min: 1, placeholder: 'Escreva aqui…' })),
    ]),
  );
}

/** Guarda a resposta (sem tópico) e avisa quem enviou o tellonym por DM. Retorna o total. */
export async function postReply(interaction, messageId, msg) {
  const cfg = getGuildConfig(interaction.guildId).social.tellonym;
  const st = getState(interaction.guildId, `tell:${messageId}`);
  if (!st || !canReply(cfg, st, interaction.user.id)) throw new Error('Você não pode responder este tellonym.');
  const comments = [...(st.comments ?? []), { userId: interaction.user.id, text: truncate(msg, 1000), at: Date.now() }].slice(-MAX_COMMENTS);
  setState(interaction.guildId, `tell:${messageId}`, { ...st, comments });

  // a pessoa marcada respondeu → manda a resposta por DM para quem enviou (mesmo se foi anônimo)
  if (interaction.user.id === st.targetId && st.authorId !== st.targetId) {
    const author = await interaction.client.users.fetch(st.authorId).catch(() => null);
    if (author) {
      const png = await commentCard(interaction.guild, cfg, st, comments.at(-1));
      const link = `https://discord.com/channels/${interaction.guildId}/${cfg.channelId}/${messageId}`;
      await author
        .send({ ...v2([text(`## 💌 Responderam seu tellonym em ${interaction.guild.name}`), gallery('attachment://resposta.png'), text(`-# [Ver o tellonym](${link})`)]), files: [{ attachment: png, name: 'resposta.png' }] })
        .catch(() => null);
    }
  }
  return comments.length;
}

/** Cartão de um comentário/resposta. */
async function commentCard(guild, cfg, st, c) {
  const who = await guild.members.fetch(c.userId).catch(() => null);
  const user = who?.user ?? (await guild.client.users.fetch(c.userId).catch(() => null));
  const isTarget = c.userId === st.targetId;
  const author = !st.anonymous ? await guild.client.users.fetch(st.authorId).catch(() => null) : null;
  return renderTellCard({
    text: c.text,
    authorName: who?.displayName ?? user?.username ?? 'Membro',
    authorAvatar: user ? avatarUrl(user) : null,
    tagLabel: isTarget ? 'Respondendo' : 'Comentando',
    tagName: author ? author.username : 'Anônimo',
    tagAvatar: author ? avatarUrl(author) : null,
    theme: cfg.theme,
    footer: `${isTarget ? 'resposta' : 'comentário'} • ${timeLabel(new Date(c.at))}`,
  });
}

/** Botão "Ver comentários": mostra as respostas só para quem clicou (cartões em imagem). */
export async function viewComments(interaction) {
  const cfg = getGuildConfig(interaction.guildId).social.tellonym;
  const st = getState(interaction.guildId, `tell:${interaction.message.id}`);
  const comments = st?.comments ?? [];
  if (!comments.length) {
    const who = st && canReply(cfg, st, interaction.user.id) ? 'Seja o primeiro: clique em **Responder**.' : st ? `Ainda não tem comentários — só <@${st.targetId}> pode responder.` : '';
    return interaction.reply(card({ body: `💬 Nenhum comentário ainda. ${who}`, color: COLORS.info, ephemeral: true }));
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const shown = comments.slice(-8); // os mais recentes
  const files = [];
  for (const [i, c] of shown.entries()) files.push({ attachment: await commentCard(interaction.guild, cfg, st, c), name: `comentario${i + 1}.png` });
  const blocks = [text(`### 💬 ${comments.length} comentário(s)${comments.length > shown.length ? ` — mostrando os ${shown.length} mais recentes` : ''}`)];
  for (const f of files) blocks.push(gallery(`attachment://${f.name}`));
  return interaction.editReply({ ...forEdit(v2(blocks)), files });
}

/** Botão 🚩: manda para a moderação com o autor real. */
export async function reportTell(interaction) {
  const cfg = getGuildConfig(interaction.guildId).social.tellonym;
  const st = getState(interaction.guildId, `tell:${interaction.message.id}`);
  await sendLog(
    interaction.guild,
    'moderation',
    {
      title: '🚩 Tellonym denunciado',
      body: `**Denunciado por:** ${interaction.user}\n**Autor real:** ${st ? `<@${st.authorId}>` : 'desconhecido'}\n**Para:** ${st ? `<@${st.targetId}>` : '—'}\n[Ver mensagem](${interaction.message.url})\n>>> ${truncate(st?.text ?? '(sem texto salvo)', 900)}`,
      color: COLORS.danger,
    },
    cfg.logChannelId,
  );
  return interaction.reply(card({ body: '✅ Denúncia enviada à moderação. Obrigado!', color: COLORS.success, ephemeral: true }));
}
