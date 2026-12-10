import { SlashCommandBuilder } from 'discord.js';
import { getGuildConfig, getMember, updateMember } from '../db/database.js';
import { failure, success, container, text, sep, section, thumb, gallery, row, userSelect, stringSelect, v2, forEdit, COLORS } from '../lib/ui.js';
import { sendLog } from '../lib/logger.js';
import { vipPerm } from '../lib/vip.js';
import { fillTemplate, isUrl } from '../lib/util.js';

/** Limite de primeiras damas do membro (maior limite entre os cargos autorizados que ele tem). */
function limitFor(member) {
  const cfg = getGuildConfig(member.guild.id).firstLady;
  const byRole = cfg.allowedRoles.reduce((max, r) => (r.roleId && member.roles.cache.has(r.roleId) ? Math.max(max, r.limit || 1) : max), 0);
  // o nível VIP também pode dar vagas de primeira dama
  return Math.max(byRole, Number(vipPerm(member.guild.id, member.id, 'firstLadies')) || 0);
}

/**
 * Anúncio público no chat (o painel do /pd só aparece para quem usou o comando).
 * Vai para o canal escolhido no painel do site ou, se vazio, para o canal onde usou o /pd.
 * Retorna o canal onde saiu (ou null).
 */
async function announce(interaction, target, removed = false) {
  const cfg = getGuildConfig(interaction.guildId).firstLady;
  if (!cfg.announce || (removed && !cfg.announceRemove)) return null;
  const vars = {
    user: `<@${interaction.user.id}>`,
    dama: `<@${target.id}>`,
    username: interaction.member?.displayName ?? interaction.user.username,
    damaname: target.displayName ?? target.user?.username ?? 'dama',
    server: interaction.guild.name,
  };
  const body = fillTemplate(removed ? cfg.removeMessage : cfg.announceMessage, vars);
  const payload = v2(
    [
      container(
        [
          section([removed ? '## 👑 Primeira dama removida' : '## 👑 Nova primeira dama', body], thumb(target.displayAvatarURL?.({ size: 256 }) ?? target.user?.displayAvatarURL?.())),
          !removed && isUrl(cfg.announceImage) ? gallery(cfg.announceImage) : null,
        ],
        { accent: COLORS.gold },
      ),
    ],
    { mentions: [interaction.user.id, target.id] },
  );
  const channel = interaction.guild.channels.cache.get(cfg.announceChannelId) ?? interaction.channel;
  const sent = await channel?.send?.(payload).catch(() => null);
  if (sent) return channel;
  // sem permissão no canal: responde em público pela própria interação
  return (await interaction.followUp(payload).catch(() => null)) ? interaction.channel : null;
}

function view(interaction, notice) {
  const data = getMember(interaction.guildId, interaction.user.id);
  const limit = limitFor(interaction.member);
  const uid = interaction.user.id;
  const ladies = data.firstLadies;
  return v2(
    [
      container(
        [
          section(
            [`## 👑 Painel de Primeira Dama`, `Você pode ter até **${limit}** primeira(s) dama(s).\n**Atuais (${ladies.length}/${limit}):** ${ladies.map((id) => `<@${id}>`).join(' ') || '—'}`],
            thumb(interaction.user.displayAvatarURL()),
          ),
          notice ? text(notice) : null,
          sep(),
          ladies.length < limit ? row(userSelect({ id: `pd:add:${uid}`, placeholder: '➕ Adicionar primeira dama…' })) : text('-# Limite atingido — remova alguém para adicionar outra pessoa.'),
          ladies.length
            ? row(
                stringSelect({
                  id: `pd:remove:${uid}`,
                  placeholder: '➖ Remover primeira dama…',
                  options: ladies.map((id) => ({ label: interaction.guild.members.cache.get(id)?.displayName ?? id, value: id, emoji: '👑' })),
                }),
              )
            : null,
        ],
        { accent: COLORS.gold },
      ),
    ],
    { ephemeral: true },
  );
}

export default [
  {
    category: 'primeiradama',
    module: 'firstLady',
    usage: ['/pd'],
    details: 'Cargos autorizados e o limite de cada um são configurados na dashboard.',
    data: new SlashCommandBuilder().setName('pd').setDescription('Utilize para visualizar o painel de Primeira Dama.'),
    async execute(interaction) {
      const cfg = getGuildConfig(interaction.guildId).firstLady;
      if (!cfg.roleId) return interaction.reply(failure('O cargo de Primeira Dama ainda não foi configurado na dashboard.'));
      if (limitFor(interaction.member) < 1) return interaction.reply(failure('Você não tem um cargo autorizado a ter Primeira Dama.'));
      return interaction.reply(view(interaction));
    },
    async component(interaction, action, [ownerId]) {
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Este painel não é seu.'));
      const cfg = getGuildConfig(interaction.guildId).firstLady;
      const role = interaction.guild.roles.cache.get(cfg.roleId);
      if (!role) return interaction.reply(failure('Cargo de Primeira Dama não encontrado.'));
      const targetId = interaction.values[0];
      const data = getMember(interaction.guildId, ownerId);

      if (action === 'add') {
        const target = await interaction.guild.members.fetch(targetId).catch(() => null);
        if (!target || target.user.bot || target.id === ownerId) return interaction.update(forEdit(view(interaction, '❌ Membro inválido.')));
        if (data.firstLadies.length >= limitFor(interaction.member)) return interaction.update(forEdit(view(interaction, '❌ Limite atingido.')));
        const tData = getMember(interaction.guildId, targetId);
        if (tData.firstLadyOf && tData.firstLadyOf !== ownerId) return interaction.update(forEdit(view(interaction, `❌ ${target} já é primeira dama de <@${tData.firstLadyOf}>.`)));
        await target.roles.add(role, `Primeira dama de ${interaction.user.username}`).catch(() => null);
        updateMember(interaction.guildId, targetId, (d) => {
          d.firstLadyOf = ownerId;
        });
        updateMember(interaction.guildId, ownerId, (d) => {
          if (!d.firstLadies.includes(targetId)) d.firstLadies.push(targetId);
        });
        await sendLog(interaction.guild, 'staff', { title: '👑 Primeira dama adicionada', body: `${interaction.user} → ${target}`, color: COLORS.gold }, cfg.logChannelId);
        await interaction.update(forEdit(view(interaction, `✅ ${target} agora é sua primeira dama!`)));
        const where = await announce(interaction, target);
        if (where && where.id !== interaction.channelId) await interaction.followUp(success(`Anunciado em ${where}.`)).catch(() => null);
        return;
      }

      if (action === 'remove') {
        const target = await interaction.guild.members.fetch(targetId).catch(() => null);
        if (target) await target.roles.remove(role, `Removida por ${interaction.user.username}`).catch(() => null);
        updateMember(interaction.guildId, targetId, (d) => {
          if (d.firstLadyOf === ownerId) d.firstLadyOf = null;
        });
        updateMember(interaction.guildId, ownerId, (d) => {
          d.firstLadies = d.firstLadies.filter((id) => id !== targetId);
        });
        await sendLog(interaction.guild, 'staff', { title: '👑 Primeira dama removida', body: `${interaction.user} removeu <@${targetId}>`, color: COLORS.gold }, cfg.logChannelId);
        await interaction.update(forEdit(view(interaction, `✅ <@${targetId}> foi removida.`)));
        if (target) await announce(interaction, target, true);
        return;
      }
    },
  },
];
