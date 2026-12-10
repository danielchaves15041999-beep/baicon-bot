import { SlashCommandBuilder } from 'discord.js';
import { getGuildConfig, getMember, updateMember, allMembers } from '../db/database.js';
import {
  card, success, failure, container, text, sep, section, thumb, row, button, v2, forEdit, COLORS, Style,
  modal, label, textInput, fileUpload, readModal,
} from '../lib/ui.js';
import { ts, fetchImageAsDataUri } from '../lib/util.js';
import { grantVip, revokeVip, isVipActive, editVipTag, tierList, tierOf, tierById, tierLabel, tierPlainLabel, tierEmoji, tierColor, perksOf, permLines } from '../lib/vip.js';
import { setVoiceStatus } from '../lib/appearance.js';
import { sendLog } from '../lib/logger.js';

const memberOpt = (o, required = true) => o.setName('membro').setDescription('Membro').setRequired(required);

/** Garante que quem usa é VIP ativo; retorna os dados ou responde com erro. */
async function requireVip(interaction) {
  const data = getMember(interaction.guildId, interaction.user.id);
  if (!isVipActive(data)) {
    await interaction.reply(failure('Você precisa ser **VIP** para usar este comando. Veja os níveis em `/vips`.'));
    return null;
  }
  return data;
}

/** Autocomplete dos níveis (opção "nivel"). */
async function tierAutocomplete(interaction) {
  const q = String(interaction.options.getFocused() ?? '').toLowerCase();
  const list = tierList(interaction.guildId)
    .filter((t) => !q || t.name.toLowerCase().includes(q) || t.id.includes(q))
    .slice(0, 25)
    .map((t) => ({ name: `${tierPlainLabel(t)} — ${t.days} dias`.slice(0, 100), value: t.id }));
  return interaction.respond(list).catch(() => null);
}

function panel(interaction, data) {
  const v = data.vip;
  const g = interaction.guildId;
  const tier = tierOf(g, v);
  const uid = interaction.user.id;
  const perks = perksOf(tier);
  const extras = permLines(tier);
  const canTag = tier.tagRename || tier.tagColor || tier.tagIcon;
  const canChannel = tier.channelRename || tier.channelLimit || tier.channelStatus;
  const limits = [
    tier.createTag ? `🏷️ **Na sua tag (${v.tagMembers.length}/${tier.maxTagMembers}):** ${v.tagMembers.map((id) => `<@${id}>`).join(' ') || '—'}` : null,
    tier.createChannel ? `🔊 **No seu canal (${v.channelMembers.length}/${tier.maxChannelMembers}):** ${v.channelMembers.map((id) => `<@${id}>`).join(' ') || '—'}` : null,
  ].filter(Boolean);
  return v2(
    [
      container(
        [
          section(
            [
              `## ${tierEmoji(tier)} VIP ${tier.name}`,
              `**Expira:** ${ts(v.expiresAt, 'f')} (${ts(v.expiresAt)})\n**Tag:** ${v.roleId ? `<@&${v.roleId}>` : '—'} • **Canal:** ${v.channelId ? `<#${v.channelId}>` : '—'}`,
            ],
            thumb(interaction.user.displayAvatarURL()),
          ),
          perks.length || extras.length ? text(`**Seus benefícios**\n${[...perks, ...extras.filter((x) => !perks.some((p) => p.toLowerCase() === x.toLowerCase()))].map((p) => `› ${p}`).join('\n')}`) : null,
          limits.length ? sep() : null,
          limits.length ? text(limits.join('\n')) : null,
          tier.createTag || tier.createChannel
            ? row(
                tier.createTag ? button({ id: `vip:tag:${uid}`, label: 'Editar tag', emoji: 'bc:roles', style: Style.Primary, disabled: !v.roleId || !canTag }) : null,
                tier.createChannel ? button({ id: `vip:channel:${uid}`, label: 'Editar canal', emoji: 'bc:channel', disabled: !v.channelId || !canChannel }) : null,
              )
            : null,
          text(
            [
              tier.createTag ? '`/addvip` põe alguém na sua tag' : null,
              tier.createChannel ? '`/addvipc` libera seu canal' : null,
              tier.familyCreate ? '`/familia criar` cria a sua família' : null,
              '`/vips` mostra todos os níveis',
            ]
              .filter(Boolean)
              .map((s) => `-# ${s}`)
              .join('\n'),
          ),
        ],
        { accent: tierColor(tier) },
      ),
    ],
    { ephemeral: true },
  );
}

/** /vips: níveis com benefícios e quem é VIP em cada um. */
function vipsView(interaction) {
  const g = interaction.guildId;
  const active = allMembers(g).filter((m) => isVipActive(m.data));
  const blocks = [text(`## 💎 VIPs de ${interaction.guild.name}\n${active.length} VIP(s) ativo(s). Cada nível tem benefícios próprios.`)];
  for (const t of tierList(g)) {
    const members = active.filter((m) => tierOf(g, m.data.vip).id === t.id);
    const perks = [...perksOf(t), ...permLines(t).filter((x) => !perksOf(t).some((p) => p.toLowerCase() === x.toLowerCase()))];
    blocks.push(
      sep(),
      text(
        [
          `### ${tierLabel(t)} · ${members.length}`,
          t.roleId ? `Cargo: <@&${t.roleId}>` : null,
          perks.length ? perks.map((p) => `› ${p}`).join('\n') : null,
          members.length ? `**Quem tem:** ${members.slice(0, 20).map((m) => `<@${m.userId}>`).join(' ')}${members.length > 20 ? ` e mais ${members.length - 20}` : ''}` : '-# Ninguém neste nível ainda.',
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    );
  }
  return v2([container(blocks, { accent: COLORS.pink })]);
}

function listCommand({ name, description, field, max, apply, usage, need }) {
  // field: 'tagMembers' | 'channelMembers'
  const adding = name.startsWith('add');
  return {
    category: 'vip',
    module: 'vip',
    usage,
    data: new SlashCommandBuilder().setName(name).setDescription(description).addUserOption((o) => memberOpt(o)),
    async execute(interaction) {
      const data = await requireVip(interaction);
      if (!data) return;
      const tier = tierOf(interaction.guildId, data.vip);
      if (!tier[need]) return interaction.reply(failure(`O VIP **${tier.name}** não inclui ${need === 'createTag' ? 'tag pessoal' : 'canal de voz'}.`));
      const target = interaction.options.getMember('membro');
      if (!target || target.user.bot || target.id === interaction.user.id) return interaction.reply(failure('Membro inválido.'));
      const list = data.vip[field];
      const limit = tier[max];
      if (adding && list.includes(target.id)) return interaction.reply(failure(`${target} já está na lista.`));
      if (adding && list.length >= limit) return interaction.reply(failure(`Limite do VIP ${tier.name} atingido (${limit}).`));
      if (!adding && !list.includes(target.id)) return interaction.reply(failure(`${target} não está na lista.`));
      const ok = await apply(interaction, data.vip, target, adding).catch(() => false);
      if (ok === false) return interaction.reply(failure('Não consegui aplicar a alteração (sua tag/canal ainda existe?).'));
      updateMember(interaction.guildId, interaction.user.id, (d) => {
        d.vip[field] = adding ? [...d.vip[field], target.id] : d.vip[field].filter((id) => id !== target.id);
      });
      return interaction.reply(success(adding ? `${target} foi adicionado(a)!` : `${target} foi removido(a).`, { ephemeral: false, mentions: [target.id] }));
    },
  };
}

const applyTag = async (interaction, vip, target, adding) => {
  const role = interaction.guild.roles.cache.get(vip.roleId);
  if (!role) return false;
  if (adding) await target.roles.add(role, `Tag VIP de ${interaction.user.username}`);
  else await target.roles.remove(role, `Tag VIP de ${interaction.user.username}`);
  return true;
};

const applyChannel = async (interaction, vip, target, adding) => {
  const channel = interaction.guild.channels.cache.get(vip.channelId);
  if (!channel) return false;
  if (adding) await channel.permissionOverwrites.edit(target.id, { ViewChannel: true, Connect: true, Speak: true, Stream: true });
  else {
    await channel.permissionOverwrites.delete(target.id);
    if (target.voice.channelId === channel.id) await target.voice.disconnect().catch(() => null);
  }
  return true;
};

export default [
  {
    category: 'vip',
    module: 'vip',
    level: 'vip',
    usage: ['/setvip (membro) (dias) (nivel)', '/setvip (membro) nivel:Ouro  → muda o nível', '/setvip (membro) 0  → remove o VIP'],
    details: 'Dá, estende ou muda o nível do VIP. Os níveis (Bronze, Premium…) são criados no painel, cada um com cargo, limites e benefícios. Expira sozinho e avisa antes.',
    data: new SlashCommandBuilder()
      .setName('setvip')
      .setDescription('Utilize para setar vip em algum membro.')
      .addUserOption((o) => memberOpt(o))
      .addIntegerOption((o) => o.setName('dias').setDescription('Dias para somar (0 = remover o VIP)').setMinValue(0).setMaxValue(3650))
      .addStringOption((o) => o.setName('nivel').setDescription('Nível do VIP (Bronze, Premium…)').setAutocomplete(true)),
    autocomplete: tierAutocomplete,
    async execute(interaction) {
      const member = interaction.options.getMember('membro');
      if (!member || member.user.bot) return interaction.reply(failure('Membro inválido.'));
      const g = interaction.guildId;
      const days = interaction.options.getInteger('dias');
      const tierId = interaction.options.getString('nivel');
      if (tierId && !tierById(g, tierId)) return interaction.reply(failure('Esse nível não existe. Escolha um da lista (crie mais no painel → VIP).'));
      await interaction.deferReply();
      if (days === 0) {
        const removed = await revokeVip(interaction.guild, member.id, `Removido por ${interaction.user.username}`);
        return interaction.editReply(forEdit(removed ? success(`VIP de ${member} removido.`, { ephemeral: false }) : failure(`${member} não é VIP.`)));
      }
      const wasVip = isVipActive(getMember(g, member.id));
      // já é VIP e só mudou o nível → não soma dias
      const vip = await grantVip(interaction.guild, member, { days: wasVip && tierId && days == null ? 0 : days, tierId, staff: interaction.user });
      const t = vip.tier;
      const head =
        vip.action === 'new'
          ? `${member} agora é **VIP ${t.name}** até ${ts(vip.expiresAt, 'f')}.`
          : vip.action === 'tier'
            ? `${member} passou de **${tierLabel(vip.previousTier)}** para **${tierLabel(t)}**.\nExpira ${ts(vip.expiresAt, 'f')}.`
            : `VIP ${t.name} de ${member} estendido até ${ts(vip.expiresAt, 'f')}.`;
      const perks = perksOf(t);
      return interaction.editReply(
        forEdit(
          card({
            title: `${tierEmoji(t)} VIP ${t.name}`,
            body: `${head}\n${vip.roleId ? `🏷️ Tag: <@&${vip.roleId}>\n` : ''}${vip.channelId ? `🔊 Canal: <#${vip.channelId}>\n` : ''}${perks.length ? `\n${perks.map((p) => `› ${p}`).join('\n')}\n` : ''}\nUse \`/vip\` para personalizar.`,
            color: tierColor(t),
            thumbnail: member.displayAvatarURL(),
            mentions: [member.id],
          }),
        ),
      );
    },
  },
  {
    category: 'vip',
    module: 'vip',
    isNew: true,
    usage: ['/vip'],
    details: 'Painel VIP: mostra o nível, os benefícios e os limites; edite nome, cor (gradiente nos níveis que permitem) e ícone da tag, além do canal.',
    data: new SlashCommandBuilder().setName('vip').setDescription('Abre o seu painel VIP.'),
    async execute(interaction) {
      const data = await requireVip(interaction);
      if (!data) return;
      return interaction.reply(panel(interaction, data));
    },
    async component(interaction, action, [ownerId]) {
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Este painel não é seu.'));
      const data = getMember(interaction.guildId, ownerId);
      if (!isVipActive(data)) return interaction.reply(failure('Seu VIP expirou.'));
      const tier = tierOf(interaction.guildId, data.vip);
      if (action === 'tag') {
        const role = interaction.guild.roles.cache.get(data.vip.roleId);
        // cada nível define o que dá para mudar na tag (painel → VIP → Permissões)
        const fields = [];
        if (tier.tagRename) fields.push(label('Nome da tag', textInput({ id: 'name', max: 90, value: role?.name })));
        if (tier.tagColor) fields.push(label('Cor (hex)', textInput({ id: 'color', max: 7, required: false, placeholder: tier.color, value: role?.hexColor !== '#000000' ? role?.hexColor : undefined })));
        if (tier.tagColor && tier.allowGradient && interaction.guild.features.includes('ENHANCED_ROLE_COLORS'))
          fields.push(label('Segunda cor — gradiente (hex)', textInput({ id: 'color2', max: 7, required: false, placeholder: '#ec4899' })));
        if (tier.tagIcon && interaction.guild.features.includes('ROLE_ICONS')) fields.push(label('Ícone da tag', fileUpload({ id: 'icon', min: 0, max: 1, required: false, fileTypes: ['image'] }), 'PNG/JPG até 256 KB'));
        if (!fields.length) return interaction.reply(failure(`O VIP **${tier.name}** não permite editar a tag.`));
        return interaction.showModal(modal('vip:tagsave', 'Editar tag VIP', fields));
      }
      if (action === 'channel') {
        const ch = interaction.guild.channels.cache.get(data.vip.channelId);
        const fields = [];
        if (tier.channelRename) fields.push(label('Nome do canal', textInput({ id: 'name', max: 90, value: ch?.name })));
        if (tier.channelLimit) fields.push(label('Limite de pessoas (0 = sem limite)', textInput({ id: 'limit', max: 2, required: false, value: String(ch?.userLimit ?? 0) })));
        if (tier.channelStatus) fields.push(label('Status do canal', textInput({ id: 'status', max: 100, required: false, placeholder: 'Ex.: 🎮 jogando com a família' })));
        if (!fields.length) return interaction.reply(failure(`O VIP **${tier.name}** não permite editar o canal.`));
        return interaction.showModal(modal('vip:chsave', 'Editar canal VIP', fields));
      }
    },
    async modal(interaction, action) {
      const data = getMember(interaction.guildId, interaction.user.id);
      if (!isVipActive(data)) return interaction.reply(failure('Seu VIP expirou.'));
      const tier = tierOf(interaction.guildId, data.vip);
      const v = readModal(interaction);
      const hex = (s) => (/^#?[0-9a-f]{6}$/i.test(s?.trim() ?? '') ? parseInt(s.trim().replace('#', ''), 16) : null);
      try {
        if (action === 'tagsave') {
          const icon = v.icon?.[0]?.url ? await fetchImageAsDataUri(v.icon[0].url, 256 * 1024) : null;
          await editVipTag(interaction.guild, data.vip.roleId, {
            name: tier.tagRename ? v.name?.trim() : undefined,
            color: tier.tagColor ? hex(v.color) : null,
            secondary: tier.tagColor && tier.allowGradient ? hex(v.color2) : null,
            iconDataUri: tier.tagIcon ? icon : null,
          });
          await sendLog(interaction.guild, 'vip', { title: '🏷️ Tag VIP editada', body: `${interaction.user} editou <@&${data.vip.roleId}>` });
        } else if (action === 'chsave') {
          const ch = interaction.guild.channels.cache.get(data.vip.channelId);
          if (!ch) return interaction.reply(failure('Seu canal não existe mais.'));
          const edit = {};
          if (tier.channelRename && v.name?.trim()) edit.name = v.name.trim();
          if (tier.channelLimit) edit.userLimit = Math.min(99, Math.max(0, parseInt(v.limit || '0', 10) || 0));
          if (Object.keys(edit).length) await ch.edit(edit);
          if (tier.channelStatus && v.status?.trim()) await setVoiceStatus(ch, v.status.trim());
        }
      } catch (err) {
        return interaction.reply(failure(`Não consegui salvar: ${err.message}`));
      }
      return interaction.reply(success('Alterações salvas! ✨'));
    },
  },
  {
    category: 'vip',
    module: 'vip',
    isNew: true,
    usage: ['/vips'],
    details: 'Mostra os níveis VIP do servidor com os benefícios de cada um e quem está em cada nível.',
    data: new SlashCommandBuilder().setName('vips').setDescription('Mostra os níveis VIP, os benefícios e quem é VIP.'),
    async execute(interaction) {
      return interaction.reply(vipsView(interaction));
    },
  },
  listCommand({ name: 'addvip', description: 'Utilize para dar tag vip para algum membro.', field: 'tagMembers', max: 'maxTagMembers', need: 'createTag', apply: applyTag, usage: ['/addvip (membro)'] }),
  listCommand({ name: 'removevip', description: 'Utilize para remover sua tag vip para algum membro.', field: 'tagMembers', max: 'maxTagMembers', need: 'createTag', apply: applyTag, usage: ['/removevip (membro)'] }),
  listCommand({ name: 'addvipc', description: 'Utilize para dar permissão a um canal vip para algum membro.', field: 'channelMembers', max: 'maxChannelMembers', need: 'createChannel', apply: applyChannel, usage: ['/addvipc (membro)'] }),
  listCommand({ name: 'removevipc', description: 'Utilize para remover permissão a um canal vip.', field: 'channelMembers', max: 'maxChannelMembers', need: 'createChannel', apply: applyChannel, usage: ['/removevipc (membro)'] }),
];
