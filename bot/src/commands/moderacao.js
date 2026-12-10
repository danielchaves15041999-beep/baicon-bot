import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getGuildConfig, getMember, updateMember, listInfractions, deactivateInfraction, addTimer, removeTimer } from '../db/database.js';
import { card, success, failure, container, text, row, button, roleSelect, v2, forEdit, COLORS, Style, accentFor } from '../lib/ui.js';
import { canModerate, botCanModerate, canManageRole, parseDuration, formatDuration, ts, isUrl, truncate, isAdmin } from '../lib/util.js';
import { getReason, notifyUser, modAction, ensureMuteRole, applyAdvertence, durationChoices, ACTION_META, dailyLimitError, durationLimitError } from '../lib/moderation.js';
import { NOTICE, rememberNotice, clearNotice, fadeNotice, replyMessage } from '../lib/notices.js';

async function target(interaction, opt = 'membro') {
  const user = interaction.options.getUser(opt, true);
  const member = interaction.options.getMember(opt) ?? (await interaction.guild.members.fetch(user.id).catch(() => null));
  return { user, member };
}

function hierarchyError(interaction, member) {
  if (!member) return null;
  if (member.id === interaction.user.id) return 'Você não pode usar isso em si mesmo.';
  if (member.id === interaction.client.user.id) return 'Não posso fazer isso comigo mesmo. 😅';
  if (!canModerate(interaction.member, member)) return 'Você não pode agir sobre alguém com cargo igual ou superior ao seu.';
  if (!botCanModerate(interaction.guild, member)) return 'Meu cargo precisa estar acima do cargo desse membro.';
  return null;
}

const actionCard = (interaction, action, { user, reason, duration, extra, image }) => {
  const meta = ACTION_META[action];
  const body = [
    `**Membro:** <@${user.id}> (\`${user.username}\`)`,
    `**Motivo:** ${reason}`,
    duration ? `**Duração:** ${formatDuration(duration)} • termina ${ts(Date.now() + duration)}` : null,
    extra,
  ]
    .filter(Boolean)
    .join('\n');
  return card({ title: `${meta.emoji} ${meta.label}`, body, color: meta.color, thumbnail: user.displayAvatarURL(), image, footer: `Por ${interaction.user.username}` });
};

const memberOpt = (o, desc = 'Membro') => o.setName('membro').setDescription(desc).setRequired(true);
const reasonOpt = (o) => o.setName('motivo').setDescription('Motivo').setMaxLength(500);
const durationOpt = (o, required = true) => o.setName('tempo').setDescription('Duração (ex.: 10m, 1h, 2d)').setRequired(required).setAutocomplete(true);
const durationAutocomplete = (interaction) => interaction.respond(durationChoices(interaction.options.getFocused()));

export default [
  // ───────────── cargos ─────────────
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ManageRoles,
    usage: ['/addrole (membro) (cargo)', '/addrole (membro) (cargo) [motivo]'],
    data: new SlashCommandBuilder()
      .setName('addrole')
      .setDescription('Use para adicionar cargo a um membro.')
      .addUserOption((o) => memberOpt(o))
      .addRoleOption((o) => o.setName('cargo').setDescription('Cargo').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(interaction) {
      const { member } = await target(interaction);
      const role = interaction.options.getRole('cargo', true);
      if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
      if (!canManageRole(interaction.member, role)) return interaction.reply(failure('Você ou eu não temos hierarquia para gerenciar esse cargo.'));
      if (member.roles.cache.has(role.id)) return interaction.reply(failure(`${member} já possui ${role}.`));
      const reason = interaction.options.getString('motivo') ?? `Adicionado por ${interaction.user.username}`;
      await member.roles.add(role, reason);
      return interaction.reply(success(`Cargo ${role} adicionado a ${member}.`, { ephemeral: false }));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ManageRoles,
    usage: ['/removerole (membro) (cargo)'],
    data: new SlashCommandBuilder()
      .setName('removerole')
      .setDescription('Use para remover cargo de um membro.')
      .addUserOption((o) => memberOpt(o))
      .addRoleOption((o) => o.setName('cargo').setDescription('Cargo').setRequired(true))
      .addStringOption(reasonOpt),
    async execute(interaction) {
      const { member } = await target(interaction);
      const role = interaction.options.getRole('cargo', true);
      if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
      if (!canManageRole(interaction.member, role)) return interaction.reply(failure('Você ou eu não temos hierarquia para gerenciar esse cargo.'));
      if (!member.roles.cache.has(role.id)) return interaction.reply(failure(`${member} não possui ${role}.`));
      await member.roles.remove(role, interaction.options.getString('motivo') ?? `Removido por ${interaction.user.username}`);
      return interaction.reply(success(`Cargo ${role} removido de ${member}.`, { ephemeral: false }));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ManageRoles,
    usage: ['/grole (membro)'],
    details: 'Abre um seletor de cargos já marcado com os cargos atuais — marque/desmarque e salve tudo de uma vez.',
    data: new SlashCommandBuilder()
      .setName('grole')
      .setDescription('Gerencie cargos de um membro.')
      .addUserOption((o) => memberOpt(o)),
    async execute(interaction) {
      const { member } = await target(interaction);
      if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
      const manageable = member.roles.cache.filter((r) => canManageRole(interaction.member, r)).map((r) => r.id);
      return interaction.reply(
        v2(
          [
            container(
              [
                text(`## 🎭 Cargos de ${member.displayName}\nMarque os cargos que o membro deve ter. Cargos acima da sua hierarquia (ou da minha) são ignorados.`),
                row(
                  roleSelect({
                    id: `grole:set:${interaction.user.id}:${member.id}`,
                    placeholder: 'Selecione os cargos',
                    min: 0,
                    max: 25,
                    defaults: manageable.slice(0, 25),
                  }),
                ),
              ],
              { accent: accentFor(interaction.guildId) },
            ),
          ],
          { ephemeral: true },
        ),
      );
    },
    async component(interaction, action, [modId, memberId]) {
      if (interaction.user.id !== modId) return interaction.reply(failure('Este painel não é seu.'));
      const member = await interaction.guild.members.fetch(memberId).catch(() => null);
      if (!member) return interaction.reply(failure('Membro saiu do servidor.'));
      const wanted = new Set(interaction.values);
      const canTouch = (role) => role && canManageRole(interaction.member, role);
      const toAdd = [...wanted].map((id) => interaction.guild.roles.cache.get(id)).filter((r) => canTouch(r) && !member.roles.cache.has(r.id));
      const toRemove = member.roles.cache.filter((r) => canTouch(r) && !wanted.has(r.id)).map((r) => r);
      if (toAdd.length) await member.roles.add(toAdd, `grole por ${interaction.user.username}`).catch(() => null);
      if (toRemove.length) await member.roles.remove(toRemove, `grole por ${interaction.user.username}`).catch(() => null);
      return interaction.update(
        forEdit(
          v2([
            container(
              [
                text(
                  `## ✅ Cargos atualizados — ${member.displayName}\n` +
                    (toAdd.length ? `**Adicionados:** ${toAdd.map((r) => `<@&${r.id}>`).join(' ')}\n` : '') +
                    (toRemove.length ? `**Removidos:** ${toRemove.map((r) => `<@&${r.id}>`).join(' ')}` : '') +
                    (!toAdd.length && !toRemove.length ? 'Nenhuma alteração.' : ''),
                ),
              ],
              { accent: COLORS.success },
            ),
          ]),
        ),
      );
    },
  },

  // ───────────── advertências ─────────────
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    usage: ['/advertence (membro) (motivo)'],
    details: 'Cargos por nível e punição automática ao atingir o limite são configurados na dashboard.',
    data: new SlashCommandBuilder()
      .setName('advertence')
      .setDescription('Advertir um membro.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption((o) => reasonOpt(o).setRequired(true)),
    async execute(interaction) {
      const { member } = await target(interaction);
      if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
      const err = hierarchyError(interaction, member);
      if (err) return interaction.reply(failure(err));
      const reason = interaction.options.getString('motivo', true);
      await interaction.deferReply();
      await notifyUser(member.user, interaction.guild, 'advertence', { reason, moderator: interaction.user });
      const res = await applyAdvertence(interaction.guild, member, interaction.user, reason);
      return interaction.editReply(
        forEdit(
          actionCard(interaction, 'advertence', {
            user: member.user,
            reason,
            extra: `**Advertências:** ${res.count}${res.max ? `/${res.max}` : ''}${res.consequence ? `\n🚨 Limite atingido — membro **${res.consequence}**.` : ''}`,
          }),
        ),
      );
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    usage: ['/removeadvertence (membro)', '/removeadvertence (membro) [caso]'],
    data: new SlashCommandBuilder()
      .setName('removeadvertence')
      .setDescription('Remover advertência de um membro.')
      .addUserOption((o) => memberOpt(o))
      .addIntegerOption((o) => o.setName('caso').setDescription('Número do caso (padrão: a mais recente)')),
    async execute(interaction) {
      const { user, member } = await target(interaction);
      const list = listInfractions(interaction.guildId, user.id, 'advertence', true);
      if (!list.length) return interaction.reply(failure(`${user} não tem advertências ativas.`));
      const caseId = interaction.options.getInteger('caso');
      const inf = caseId ? list.find((i) => i.id === caseId) : list[0];
      if (!inf) return interaction.reply(failure('Caso não encontrado entre as advertências ativas.'));
      deactivateInfraction(inf.id);
      const remaining = list.length - 1;
      const roles = getGuildConfig(interaction.guildId).moderation.advertence.roles.filter((id) => interaction.guild.roles.cache.has(id));
      if (member && roles.length) {
        await member.roles.remove(roles.filter((r) => member.roles.cache.has(r))).catch(() => null);
        if (remaining > 0) await member.roles.add(roles[Math.min(remaining, roles.length) - 1]).catch(() => null);
      }
      await modAction(interaction.guild, { action: 'unadvertence', user, moderator: interaction.user, reason: `Caso #${inf.id} removido`, record: false });
      return interaction.reply(success(`Advertência **#${inf.id}** removida de ${user}. Restam **${remaining}**.`, { ephemeral: false }));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    isNew: true,
    usage: ['/advertencias (membro)'],
    data: new SlashCommandBuilder()
      .setName('advertencias')
      .setDescription('Veja o histórico de punições de um membro.')
      .addUserOption((o) => memberOpt(o)),
    async execute(interaction) {
      const user = interaction.options.getUser('membro', true);
      const all = listInfractions(interaction.guildId, user.id);
      const lines = all.slice(0, 15).map((i) => {
        const m = ACTION_META[i.type] ?? { emoji: '📌', label: i.type };
        return `${m.emoji} **#${i.id}** ${m.label}${i.type === 'advertence' && !i.active ? ' ~~(removida)~~' : ''} — ${ts(i.created_at)}\n-# ${truncate(i.reason ?? '', 120)} • por <@${i.moderator_id}>`;
      });
      const active = all.filter((i) => i.type === 'advertence' && i.active).length;
      return interaction.reply(
        card({
          title: `📋 Histórico de ${user.username}`,
          body: `**Advertências ativas:** ${active}\n**Total de registros:** ${all.length}\n\n${lines.join('\n') || 'Nenhum registro.'}`,
          thumbnail: user.displayAvatarURL(),
          guildId: interaction.guildId,
          ephemeral: true,
        }),
      );
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    usage: ['/warn (membro) (motivo)'],
    data: new SlashCommandBuilder()
      .setName('warn')
      .setDescription('Alerta um membro.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption((o) => reasonOpt(o).setRequired(true)),
    async execute(interaction) {
      const { user, member } = await target(interaction);
      const err = hierarchyError(interaction, member);
      if (err) return interaction.reply(failure(err));
      const reason = interaction.options.getString('motivo', true);
      const dm = await notifyUser(user, interaction.guild, 'warn', { reason, moderator: interaction.user });
      await modAction(interaction.guild, { action: 'warn', user, moderator: interaction.user, reason });
      return interaction.reply(actionCard(interaction, 'warn', { user, reason, extra: dm ? '📬 Alerta enviado por DM.' : '📭 Não consegui enviar DM (privado fechado).' }));
    },
  },

  // ───────────── ban / kick ─────────────
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.BanMembers,
    usage: ['/ban (membro)', '/ban (membro) [motivo]', '/ban (membro) [motivo] [apagar_mensagens]'],
    data: new SlashCommandBuilder()
      .setName('ban')
      .setDescription('Bane um membro.')
      .addUserOption((o) => memberOpt(o, 'Membro ou ID'))
      .addStringOption(reasonOpt)
      .addIntegerOption((o) =>
        o
          .setName('apagar_mensagens')
          .setDescription('Apagar mensagens recentes')
          .addChoices({ name: 'Não apagar', value: 0 }, { name: 'Última hora', value: 3600 }, { name: 'Últimas 24h', value: 86400 }, { name: 'Últimos 7 dias', value: 604800 }),
      ),
    async execute(interaction) {
      const { user, member } = await target(interaction);
      const err = hierarchyError(interaction, member) ?? dailyLimitError(interaction.member, 'ban');
      if (err) return interaction.reply(failure(err));
      const { reason, error } = getReason(interaction);
      if (error) return interaction.reply(failure(error));
      await interaction.deferReply();
      if (member) await notifyUser(user, interaction.guild, 'ban', { reason, moderator: interaction.user });
      try {
        await interaction.guild.members.ban(user, { reason: `${reason} — por ${interaction.user.username}`, deleteMessageSeconds: interaction.options.getInteger('apagar_mensagens') ?? 0 });
      } catch {
        return interaction.editReply(forEdit(failure('Não consegui banir esse usuário. Verifique minhas permissões.')));
      }
      await modAction(interaction.guild, { action: 'ban', user, moderator: interaction.user, reason });
      const gif = getMember(interaction.guildId, interaction.user.id).banGif;
      return interaction.editReply(forEdit(actionCard(interaction, 'ban', { user, reason, image: gif || undefined })));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.BanMembers,
    usage: ['/unban (usuario)', '/unban (usuario) [motivo]'],
    data: new SlashCommandBuilder()
      .setName('unban')
      .setDescription('Desbane um membro.')
      .addStringOption((o) => o.setName('usuario').setDescription('ID ou nome (lista de banidos)').setRequired(true).setAutocomplete(true))
      .addStringOption(reasonOpt),
    async autocomplete(interaction) {
      const q = interaction.options.getFocused().toLowerCase();
      const bans = await interaction.guild.bans.fetch({ limit: 100 }).catch(() => null);
      if (!bans) return interaction.respond([]);
      return interaction.respond(
        bans
          .filter((b) => !q || b.user.username.toLowerCase().includes(q) || b.user.id.includes(q))
          .first(25)
          .map((b) => ({ name: `${b.user.username} (${b.user.id})`, value: b.user.id })),
      );
    },
    async execute(interaction) {
      const id = interaction.options.getString('usuario', true).replace(/\D/g, '');
      const reason = interaction.options.getString('motivo') ?? 'Sem motivo informado';
      const ban = await interaction.guild.bans.fetch(id).catch(() => null);
      if (!ban) return interaction.reply(failure('Esse usuário não está banido.'));
      if (getGuildConfig(interaction.guildId).moderation.blacklist.includes(id) && !isAdmin(interaction.member))
        return interaction.reply(failure('Esse usuário está na **blacklist** do servidor. Só administradores podem desbanir.'));
      await interaction.guild.members.unban(id, `${reason} — por ${interaction.user.username}`);
      await modAction(interaction.guild, { action: 'unban', user: ban.user, moderator: interaction.user, reason });
      return interaction.reply(actionCard(interaction, 'unban', { user: ban.user, reason }));
    },
  },
  {
    category: 'moderacao',
    level: 'admin',
    usage: ['/unbanall', '/unbanall [motivo]'],
    details: 'Usuários na blacklist (configurada na dashboard) não são desbanidos.',
    data: new SlashCommandBuilder()
      .setName('unbanall')
      .setDescription('Desbanir todos os membros do servidor. (Exceto blacklist)')
      .addStringOption(reasonOpt),
    async execute(interaction) {
      const reason = interaction.options.getString('motivo') ?? 'Desbanimento em massa';
      return interaction.reply(
        card({
          title: '⚠️ Confirmar desbanimento em massa',
          body: `Isso vai desbanir **todos** os usuários banidos, exceto os da blacklist.\n**Motivo:** ${reason}`,
          color: COLORS.warning,
          buttons: [
            button({ id: `unbanall:go:${interaction.user.id}`, label: 'Confirmar', style: Style.Danger, emoji: '🔓' }),
            button({ id: `unbanall:cancel:${interaction.user.id}`, label: 'Cancelar', emoji: 'bc:cancel', style: Style.Secondary }),
          ],
        }),
      );
    },
    async component(interaction, action, [ownerId]) {
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Apenas quem usou o comando pode confirmar.'));
      if (action === 'cancel') return interaction.update(forEdit(card({ body: 'Operação cancelada.', color: COLORS.danger })));
      await interaction.update(forEdit(card({ body: '⏳ Desbanindo… isso pode levar alguns minutos.', color: COLORS.warning })));
      const blacklist = new Set(getGuildConfig(interaction.guildId).moderation.blacklist);
      let after;
      let done = 0;
      let skipped = 0;
      for (;;) {
        const page = await interaction.guild.bans.fetch({ limit: 1000, after }).catch(() => null);
        if (!page?.size) break;
        for (const ban of page.values()) {
          if (blacklist.has(ban.user.id)) {
            skipped++;
            continue;
          }
          await interaction.guild.members.unban(ban.user.id, `unbanall por ${interaction.user.username}`).catch(() => null);
          done++;
        }
        after = page.lastKey();
        if (page.size < 1000) break;
      }
      await modAction(interaction.guild, { action: 'unban', user: interaction.user, moderator: interaction.user, reason: `Desbanimento em massa: ${done} usuários`, record: false });
      return interaction.editReply(forEdit(card({ title: '🔓 Desbanimento concluído', body: `**Desbanidos:** ${done}\n**Ignorados (blacklist):** ${skipped}`, color: COLORS.success })));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.BanMembers,
    usage: ['/bangif definir (url)', '/bangif ver', '/bangif remover'],
    data: new SlashCommandBuilder()
      .setName('bangif')
      .setDescription('Configure uma imagem para seus banimentos.')
      .addSubcommand((s) =>
        s
          .setName('definir')
          .setDescription('Define o GIF/imagem exibido nos seus banimentos')
          .addStringOption((o) => o.setName('url').setDescription('Link direto do GIF/imagem').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('ver').setDescription('Mostra seu GIF atual'))
      .addSubcommand((s) => s.setName('remover').setDescription('Remove seu GIF')),
    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'definir') {
        const url = interaction.options.getString('url', true).trim();
        if (!isUrl(url)) return interaction.reply(failure('Envie um link válido (https://…).'));
        updateMember(interaction.guildId, interaction.user.id, (m) => {
          m.banGif = url;
        });
        return interaction.reply(card({ body: '✅ GIF de banimento definido! Pré-visualização:', image: url, color: COLORS.success, ephemeral: true }));
      }
      if (sub === 'remover') {
        updateMember(interaction.guildId, interaction.user.id, (m) => {
          m.banGif = null;
        });
        return interaction.reply(success('GIF de banimento removido.'));
      }
      const gif = getMember(interaction.guildId, interaction.user.id).banGif;
      if (!gif) return interaction.reply(failure('Você ainda não definiu um GIF. Use `/bangif definir`.'));
      return interaction.reply(card({ title: 'Seu GIF de banimento', image: gif, ephemeral: true, guildId: interaction.guildId }));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.KickMembers,
    usage: ['/kick (membro)', '/kick (membro) [motivo]'],
    data: new SlashCommandBuilder()
      .setName('kick')
      .setDescription('Expulse um membro no servidor.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption(reasonOpt),
    async execute(interaction) {
      const { user, member } = await target(interaction);
      if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
      const err = hierarchyError(interaction, member) ?? dailyLimitError(interaction.member, 'kick');
      if (err) return interaction.reply(failure(err));
      const { reason, error } = getReason(interaction);
      if (error) return interaction.reply(failure(error));
      await notifyUser(user, interaction.guild, 'kick', { reason, moderator: interaction.user });
      await member.kick(`${reason} — por ${interaction.user.username}`);
      await modAction(interaction.guild, { action: 'kick', user, moderator: interaction.user, reason });
      return interaction.reply(actionCard(interaction, 'kick', { user, reason }));
    },
  },

  // ───────────── castigo (timeout nativo) ─────────────
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    usage: ['/castigar (membro) (tempo)', '/castigar (membro) (tempo) [motivo]'],
    data: new SlashCommandBuilder()
      .setName('castigar')
      .setDescription('Castigar um membro.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption((o) => durationOpt(o))
      .addStringOption(reasonOpt),
    autocomplete: durationAutocomplete,
    async execute(interaction) {
      const { user, member } = await target(interaction);
      if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
      const err = hierarchyError(interaction, member);
      if (err) return interaction.reply(failure(err));
      const duration = parseDuration(interaction.options.getString('tempo', true));
      if (!duration || duration < 5000 || duration > 28 * 86_400_000) return interaction.reply(failure('Tempo inválido. Use entre 5s e 28d (ex.: `10m`, `2h`, `1d`).'));
      const limit = durationLimitError(interaction.member, 'castigar', duration);
      if (limit) return interaction.reply(failure(limit));
      const { reason, error } = getReason(interaction);
      if (error) return interaction.reply(failure(error));
      await member.timeout(duration, `${reason} — por ${interaction.user.username}`);
      await notifyUser(user, interaction.guild, 'timeout', { reason, moderator: interaction.user, duration });
      await modAction(interaction.guild, { action: 'timeout', user, moderator: interaction.user, reason, duration, expiresAt: Date.now() + duration });
      return interaction.reply(actionCard(interaction, 'timeout', { user, reason, duration }));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    usage: ['/removecastigo (membro)', '/removecastigo (membro) [motivo]'],
    data: new SlashCommandBuilder()
      .setName('removecastigo')
      .setDescription('Remover o castigo de um membro no servidor.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption(reasonOpt),
    async execute(interaction) {
      const { user, member } = await target(interaction);
      if (!member?.isCommunicationDisabled()) return interaction.reply(failure('Esse membro não está de castigo.'));
      const reason = interaction.options.getString('motivo') ?? 'Sem motivo informado';
      await member.timeout(null, `${reason} — por ${interaction.user.username}`);
      await modAction(interaction.guild, { action: 'untimeout', user, moderator: interaction.user, reason, record: false });
      return interaction.reply(actionCard(interaction, 'untimeout', { user, reason }));
    },
  },

  // ───────────── mute por cargo ─────────────
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    usage: ['/mute (membro)', '/mute (membro) [tempo] [motivo]'],
    details: 'Usa um cargo "Mutado" (criado automaticamente ou escolhido na dashboard). Sem tempo = permanente.',
    data: new SlashCommandBuilder()
      .setName('mute')
      .setDescription('Mute um membro no servidor.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption((o) => durationOpt(o, false))
      .addStringOption(reasonOpt),
    autocomplete: durationAutocomplete,
    async execute(interaction) {
      const { user, member } = await target(interaction);
      if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
      const err = hierarchyError(interaction, member);
      if (err) return interaction.reply(failure(err));
      const raw = interaction.options.getString('tempo');
      const duration = raw ? parseDuration(raw) : null;
      if (raw && !duration) return interaction.reply(failure('Tempo inválido (ex.: `10m`, `2h`, `1d`).'));
      const limit = durationLimitError(interaction.member, 'mute', duration);
      if (limit) return interaction.reply(failure(limit));
      const { reason, error } = getReason(interaction);
      if (error) return interaction.reply(failure(error));
      await interaction.deferReply();
      const role = await ensureMuteRole(interaction.guild).catch(() => null);
      if (!role) return interaction.editReply(forEdit(failure('Não consegui criar/achar o cargo de mute.')));
      await member.roles.add(role, `${reason} — por ${interaction.user.username}`);
      if (duration) addTimer({ guildId: interaction.guildId, userId: member.id, type: 'unmute', runAt: Date.now() + duration });
      else removeTimer(interaction.guildId, member.id, 'unmute');
      await notifyUser(user, interaction.guild, 'mute', { reason, moderator: interaction.user, duration });
      await modAction(interaction.guild, { action: 'mute', user, moderator: interaction.user, reason, duration, expiresAt: duration ? Date.now() + duration : null });
      return interaction.editReply(forEdit(actionCard(interaction, 'mute', { user, reason, duration })));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    usage: ['/unmute (membro)'],
    data: new SlashCommandBuilder()
      .setName('unmute')
      .setDescription('Desmute um membro no servidor.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption(reasonOpt),
    async execute(interaction) {
      const { user, member } = await target(interaction);
      const roleId = getGuildConfig(interaction.guildId).moderation.muteRoleId;
      if (!member || !roleId || !member.roles.cache.has(roleId)) return interaction.reply(failure('Esse membro não está mutado.'));
      const reason = interaction.options.getString('motivo') ?? 'Sem motivo informado';
      await member.roles.remove(roleId, `${reason} — por ${interaction.user.username}`);
      removeTimer(interaction.guildId, member.id, 'unmute');
      await modAction(interaction.guild, { action: 'unmute', user, moderator: interaction.user, reason, record: false });
      return interaction.reply(actionCard(interaction, 'unmute', { user, reason }));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.MuteMembers,
    usage: ['/mutecall (membro)', '/mutecall (membro) [tempo] [motivo]'],
    data: new SlashCommandBuilder()
      .setName('mutecall')
      .setDescription('Mute um membro em canais de voz no servidor.')
      .addUserOption((o) => memberOpt(o))
      .addStringOption((o) => durationOpt(o, false))
      .addStringOption(reasonOpt),
    autocomplete: durationAutocomplete,
    async execute(interaction) {
      const { user, member } = await target(interaction);
      if (!member?.voice?.channelId) return interaction.reply(failure('O membro precisa estar em um canal de voz.'));
      const err = hierarchyError(interaction, member);
      if (err) return interaction.reply(failure(err));
      const raw = interaction.options.getString('tempo');
      const duration = raw ? parseDuration(raw) : null;
      if (raw && !duration) return interaction.reply(failure('Tempo inválido.'));
      const limit = durationLimitError(interaction.member, 'mutecall', duration);
      if (limit) return interaction.reply(failure(limit));
      const { reason, error } = getReason(interaction);
      if (error) return interaction.reply(failure(error));
      await member.voice.setMute(true, `${reason} — por ${interaction.user.username}`);
      if (duration) addTimer({ guildId: interaction.guildId, userId: member.id, type: 'unmutecall', runAt: Date.now() + duration });
      await modAction(interaction.guild, { action: 'mutecall', user, moderator: interaction.user, reason, duration });
      return interaction.reply(actionCard(interaction, 'mutecall', { user, reason, duration }));
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.MuteMembers,
    usage: ['/unmutecall (membro)'],
    data: new SlashCommandBuilder()
      .setName('unmutecall')
      .setDescription('Desmute um membro em canais de voz no servidor.')
      .addUserOption((o) => memberOpt(o)),
    async execute(interaction) {
      const { user, member } = await target(interaction);
      if (!member?.voice?.channelId) return interaction.reply(failure('O membro precisa estar em um canal de voz.'));
      await member.voice.setMute(false, `Desmutado por ${interaction.user.username}`);
      removeTimer(interaction.guildId, member.id, 'unmutecall');
      await modAction(interaction.guild, { action: 'unmutecall', user, moderator: interaction.user, reason: 'Desmute manual', record: false });
      return interaction.reply(actionCard(interaction, 'unmutecall', { user, reason: 'Desmute manual' }));
    },
  },

  // ───────────── canais ─────────────
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ManageChannels,
    usage: ['/lock', '/lock [cargo]', '/lock [cargo] [canal]'],
    data: new SlashCommandBuilder()
      .setName('lock')
      .setDescription('Impeça que os usuários falem no canal de texto onde o comando foi executado.')
      .addRoleOption((o) => o.setName('cargo').setDescription('Cargo a bloquear (padrão: @everyone)'))
      .addChannelOption((o) => o.setName('canal').setDescription('Canal (padrão: este)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
    async execute(interaction) {
      const channel = interaction.options.getChannel('canal') ?? interaction.channel;
      const role = interaction.options.getRole('cargo') ?? interaction.guild.roles.everyone;
      await channel.permissionOverwrites.edit(role, { SendMessages: false, SendMessagesInThreads: false, CreatePublicThreads: false, AddReactions: false }, { reason: `Lock por ${interaction.user.username}` });
      await clearNotice(interaction.guild, NOTICE.lock(channel.id, role.id)); // trancou de novo: só fica o aviso novo
      await interaction.reply(card({ title: '🔒 Canal trancado', body: `${channel} foi trancado para ${role}.`, color: COLORS.warning, footer: `Por ${interaction.user.username}` }));
      const msg = await replyMessage(interaction);
      rememberNotice(interaction.guildId, NOTICE.lock(channel.id, role.id), msg); // sai quando usar /unlock
      return msg;
    },
  },
  {
    category: 'moderacao',
    level: 'mod',
    perm: PermissionFlagsBits.ManageChannels,
    usage: ['/unlock', '/unlock [cargo]', '/unlock [cargo] [canal]'],
    data: new SlashCommandBuilder()
      .setName('unlock')
      .setDescription('Permita que os usuários falem no canal de texto onde o comando foi executado.')
      .addRoleOption((o) => o.setName('cargo').setDescription('Cargo a liberar (padrão: @everyone)'))
      .addChannelOption((o) => o.setName('canal').setDescription('Canal (padrão: este)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
    async execute(interaction) {
      const channel = interaction.options.getChannel('canal') ?? interaction.channel;
      const role = interaction.options.getRole('cargo') ?? interaction.guild.roles.everyone;
      await channel.permissionOverwrites.edit(role, { SendMessages: null, SendMessagesInThreads: null, CreatePublicThreads: null, AddReactions: null }, { reason: `Unlock por ${interaction.user.username}` });
      await clearNotice(interaction.guild, NOTICE.lock(channel.id, role.id)); // apaga o aviso "Canal trancado"
      await interaction.reply(card({ title: '🔓 Canal destrancado', body: `${channel} foi liberado para ${role}.`, color: COLORS.success, footer: `Por ${interaction.user.username}` }));
      const msg = await replyMessage(interaction);
      fadeNotice(msg); // some sozinho depois de alguns segundos
      return msg;
    },
  },
  {
    category: 'moderacao',
    level: 'admin',
    perm: PermissionFlagsBits.ManageChannels,
    usage: ['/nuke', '/nuke [canal]'],
    details: 'Clona o canal (mesmas permissões e posição) e apaga o original — limpando todo o histórico.',
    data: new SlashCommandBuilder()
      .setName('nuke')
      .setDescription('Recrie um chat.')
      .addChannelOption((o) => o.setName('canal').setDescription('Canal (padrão: este)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
    async execute(interaction) {
      const channel = interaction.options.getChannel('canal') ?? interaction.channel;
      return interaction.reply(
        card({
          title: '💣 Recriar canal?',
          body: `Todas as mensagens de ${channel} serão apagadas permanentemente.`,
          color: COLORS.danger,
          ephemeral: true,
          buttons: [
            button({ id: `nuke:go:${interaction.user.id}:${channel.id}`, label: 'Recriar', style: Style.Danger, emoji: '💣' }),
            button({ id: `nuke:cancel:${interaction.user.id}`, label: 'Cancelar', emoji: 'bc:cancel' }),
          ],
        }),
      );
    },
    async component(interaction, action, [ownerId, channelId]) {
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Este botão não é seu.'));
      if (action === 'cancel') return interaction.update(forEdit(card({ body: 'Cancelado.', color: COLORS.danger })));
      const channel = interaction.guild.channels.cache.get(channelId);
      if (!channel) return interaction.update(forEdit(failure('Canal não encontrado.')));
      await interaction.update(forEdit(card({ body: '💣 Recriando…', color: COLORS.warning })));
      const position = channel.position;
      const clone = await channel.clone({ reason: `Nuke por ${interaction.user.username}` });
      await clone.setPosition(position).catch(() => null);
      await channel.delete(`Nuke por ${interaction.user.username}`).catch(() => null);
      await clone.send(card({ title: '💥 Chat recriado', body: `Canal recriado por ${interaction.user}.`, guildId: interaction.guildId }));
    },
  },
];
