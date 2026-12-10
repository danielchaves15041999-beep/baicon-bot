// Comandos de menu de contexto (botão direito). O Discord agora permite até 15 por tipo.
import { ContextMenuCommandBuilder, ApplicationCommandType, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { success, failure, modal, label, textInput, readModal, COLORS } from '../lib/ui.js';
import { profileView, avatarView } from './social.js';
import { startRegister } from './staff.js';
import { applyAdvertence, notifyUser } from '../lib/moderation.js';
import { sendLog } from '../lib/logger.js';
import { canModerate, truncate } from '../lib/util.js';

const ephemeral = (p) => ({ ...p, flags: p.flags | MessageFlags.Ephemeral });

export default [
  {
    category: 'contexto',
    description: 'Abre o perfil do membro.',
    data: new ContextMenuCommandBuilder().setName('Ver perfil').setType(ApplicationCommandType.User),
    async execute(interaction) {
      if (interaction.targetUser.bot) return interaction.reply(failure('Bots não têm perfil.'));
      return interaction.reply(ephemeral(profileView(interaction, interaction.targetUser)));
    },
  },
  {
    category: 'contexto',
    description: 'Mostra o avatar do membro.',
    data: new ContextMenuCommandBuilder().setName('Ver avatar').setType(ApplicationCommandType.User),
    async execute(interaction) {
      return interaction.reply(ephemeral(await avatarView(interaction, interaction.targetUser, 'global')));
    },
  },
  {
    category: 'contexto',
    level: 'staff',
    description: 'Registra o membro (mesmo fluxo do /register).',
    data: new ContextMenuCommandBuilder().setName('Registrar membro').setType(ApplicationCommandType.User),
    async execute(interaction) {
      return startRegister(interaction, interaction.targetMember);
    },
  },
  {
    category: 'contexto',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    prefix: 'ctxadv',
    description: 'Aplica uma advertência com motivo.',
    data: new ContextMenuCommandBuilder().setName('Advertir membro').setType(ApplicationCommandType.User),
    async execute(interaction) {
      const target = interaction.targetMember;
      if (!target || !canModerate(interaction.member, target)) return interaction.reply(failure('Você não pode advertir esse membro.'));
      return interaction.showModal(modal(`ctxadv:submit:${target.id}`, 'Advertir membro', [label('Motivo', textInput({ id: 'reason', paragraph: true, max: 500 }))]));
    },
    async modal(interaction, action, [targetId]) {
      const member = await interaction.guild.members.fetch(targetId).catch(() => null);
      if (!member) return interaction.reply(failure('Membro não encontrado.'));
      const { reason } = readModal(interaction);
      await notifyUser(member.user, interaction.guild, 'advertence', { reason, moderator: interaction.user });
      const res = await applyAdvertence(interaction.guild, member, interaction.user, reason);
      return interaction.reply(success(`${member} advertido(a). Total: **${res.count}**${res.consequence ? ` — ${res.consequence}` : ''}.`, { ephemeral: false }));
    },
  },
  {
    category: 'contexto',
    prefix: 'ctxreport',
    description: 'Envia a mensagem para a moderação analisar.',
    data: new ContextMenuCommandBuilder().setName('Denunciar mensagem').setType(ApplicationCommandType.Message),
    async execute(interaction) {
      const msg = interaction.targetMessage;
      return interaction.showModal(
        modal(`ctxreport:submit:${msg.channelId}:${msg.id}`, 'Denunciar mensagem', [
          { type: 10, content: `Mensagem de **${msg.author.username}**:\n>>> ${truncate(msg.content || '(sem texto)', 300)}` },
          label('O que há de errado?', textInput({ id: 'reason', paragraph: true, max: 500 })),
        ]),
      );
    },
    async modal(interaction, action, [channelId, messageId]) {
      const { reason } = readModal(interaction);
      const channel = interaction.guild.channels.cache.get(channelId);
      const msg = await channel?.messages.fetch(messageId).catch(() => null);
      await sendLog(interaction.guild, 'moderation', {
        title: '🚩 Denúncia de mensagem',
        body: `**Denunciante:** ${interaction.user}\n**Autor:** ${msg ? `<@${msg.author.id}>` : 'desconhecido'}\n**Canal:** <#${channelId}>\n**Motivo:** ${reason}\n**Conteúdo:**\n>>> ${truncate(msg?.content || '(sem texto)', 800)}\n\n[Ir para a mensagem](https://discord.com/channels/${interaction.guildId}/${channelId}/${messageId})`,
        color: COLORS.danger,
      });
      return interaction.reply(success('Denúncia enviada à moderação. Obrigado! 🙏'));
    },
  },
];
