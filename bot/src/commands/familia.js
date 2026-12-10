import { SlashCommandBuilder } from 'discord.js';
import {
  card, success, failure, container, text, sep, section, thumb, row, button, userSelect, stringSelect, v2, forEdit, COLORS, Style,
  modal, label, textInput, readModal,
} from '../lib/ui.js';
import {
  FamilyError, famCfg, famColor, famLabel, famPlainLabel, getFamily, listFamilies, familyOf, findFamily, roleIn, ROLE_LABEL, canManage,
  isFamilyStaff, selfCreateRule, createFamily, addMember, removeMember, setCoOwner, setOwner, editFamily, deleteFamily,
} from '../lib/family.js';

// Família: módulo próprio. A staff cria a família e escolhe a dona; a dona (e as sub-donas)
// convidam; a pessoa aceita. Regras em painel → Família.

const INVITE_TTL = 24 * 3_600_000;
const mentionList = (ids, max = 25) => (ids.length ? ids.slice(0, max).map((id) => `<@${id}>`).join(' ') + (ids.length > max ? ` e mais ${ids.length - max}` : '') : '—');
const nameOf = (guild, id) => guild.members.cache.get(id)?.displayName ?? `Membro ${id.slice(-4)}`;
const avatarOf = (guild, id) => guild.members.cache.get(id)?.displayAvatarURL() ?? null;

/** Executa uma ação e transforma FamilyError em mensagem de erro. */
async function guard(interaction, fn) {
  try {
    return await fn();
  } catch (err) {
    if (!(err instanceof FamilyError)) throw err;
    const payload = failure(err.message);
    return interaction.replied || interaction.deferred ? interaction.followUp(payload) : interaction.reply(payload);
  }
}

/** Cabeçalho com as informações da família. */
function infoBlocks(guild, f) {
  const head = [
    `## ${famLabel(f)}`,
    f.description ? `> ${f.description.replace(/\n/g, '\n> ')}` : null,
    `👑 **Dona:** <@${f.ownerId}>${f.coOwners.length ? `\n⭐ **Sub-donas:** ${mentionList(f.coOwners)}` : ''}`,
    `👥 **Membros (${f.members.length}/${f.max}):** ${mentionList(f.members)}`,
    [f.roleId ? `🏷️ <@&${f.roleId}>` : null, f.channelId ? `🔊 <#${f.channelId}>` : null].filter(Boolean).join(' • ') || null,
  ]
    .filter(Boolean)
    .join('\n');
  const av = avatarOf(guild, f.ownerId);
  return [av ? section(head, thumb(av)) : text(head)];
}

/** Painel do /familia painel (muda conforme quem abre). */
function panelView(interaction, f, notice) {
  const uid = interaction.user.id;
  const role = roleIn(f, uid);
  const blocks = [...infoBlocks(interaction.guild, f), notice ? text(notice) : null, sep()];
  if (role === 'owner' || role === 'co') {
    if (f.members.length < f.max)
      blocks.push(row(userSelect({ id: `familia:invite:${f.id}`, placeholder: famCfg(interaction.guildId).requireAccept ? '➕ Convidar alguém…' : '➕ Colocar alguém na família…' })));
    else blocks.push(text('-# Família cheia: tire alguém para chamar outra pessoa.'));
    const removable = f.members.filter((id) => role === 'owner' || !f.coOwners.includes(id));
    if (removable.length)
      blocks.push(row(stringSelect({ id: `familia:remove:${f.id}`, placeholder: '➖ Tirar alguém da família…', options: removable.map((id) => ({ label: nameOf(interaction.guild, id), value: id, emoji: '👤' })) })));
  }
  if (role === 'owner' && f.members.length) {
    blocks.push(
      row(
        stringSelect({
          id: `familia:co:${f.id}`,
          placeholder: '⭐ Dar ou tirar sub-dona…',
          options: f.members.map((id) => ({ label: nameOf(interaction.guild, id), value: id, emoji: f.coOwners.includes(id) ? '⭐' : '👤', description: f.coOwners.includes(id) ? 'É sub-dona — escolha para tirar' : 'Escolha para virar sub-dona' })),
        }),
      ),
      row(stringSelect({ id: `familia:transfer:${f.id}`, placeholder: '👑 Passar a família para…', options: f.members.map((id) => ({ label: nameOf(interaction.guild, id), value: id, emoji: '👑' })) })),
    );
  }
  blocks.push(
    row(
      role === 'owner' ? button({ id: `familia:edit:${f.id}`, label: 'Editar família', emoji: 'bc:edit', style: Style.Primary }) : null,
      role === 'owner' ? button({ id: `familia:del:${f.id}`, label: 'Apagar', emoji: 'bc:clear', style: Style.Danger }) : null,
      role !== 'owner' ? button({ id: `familia:leave:${f.id}`, label: 'Sair da família', emoji: 'bc:kick', style: Style.Danger }) : null,
    ),
    text(
      role === 'member'
        ? `-# Você é membro da ${f.name}.`
        : `-# Você é ${ROLE_LABEL[role].toLowerCase()} • ${famCfg(interaction.guildId).requireAccept ? 'quem você chama recebe um convite e precisa aceitar' : 'quem você escolhe entra na hora'}.`,
    ),
  );
  return v2([container(blocks, { accent: famColor(f) })], { ephemeral: true });
}

function noFamilyView(interaction) {
  const rule = selfCreateRule(interaction.member);
  const staff = isFamilyStaff(interaction.member);
  const how = staff
    ? 'Como staff, você cria famílias com `/familia criar nome: dona:` (ou no painel do site) e escolhe quem é a dona.'
    : rule.ok
      ? `Você pode criar a sua: \`/familia criar nome:\` (até ${rule.max} membros).`
      : rule.why;
  return card({ title: '🏠 Família', body: `Você ainda não está em nenhuma família.\n\n${how}\n\n-# Quando a dona de uma família te convidar, é só aceitar o convite.`, color: COLORS.pink, ephemeral: true });
}

/** Convite público com Aceitar / Recusar (ou entrada direta, se o servidor não pede aceite). */
async function invite(interaction, f, targetId) {
  const g = interaction.guild;
  if (!famCfg(g.id).requireAccept) {
    await addMember(g, f, targetId, interaction.user.id);
    return { direct: true, payload: card({ title: famLabel(f), body: `<@${targetId}> agora faz parte da família **${f.name}**! 💜`, color: famColor(f), mentions: [targetId] }) };
  }
  const cur = familyOf(g.id, targetId);
  if (cur) throw new FamilyError(`<@${targetId}> já está na família **${famLabel(cur)}**.`);
  if (f.members.length >= f.max) throw new FamilyError(`A família está cheia (${f.max}).`);
  const args = `${f.id}:${targetId}:${Date.now()}`;
  return {
    direct: false,
    payload: v2(
      [
        container(
          [
            text(`## 💌 Convite de família\n<@${interaction.user.id}> convidou <@${targetId}> para a família **${famLabel(f)}**.`),
            text(`-# Dona: <@${f.ownerId}> • ${f.members.length}/${f.max} membros • Só quem foi convidado responde. Vale por 24 horas.`),
            row(
              button({ id: `familia:accept:${args}`, label: 'Aceitar', emoji: 'bc:ok', style: Style.Success }),
              button({ id: `familia:decline:${args}`, label: 'Recusar', emoji: 'bc:cancel' }),
            ),
          ],
          { accent: famColor(f) },
        ),
      ],
      { mentions: [targetId] },
    ),
  };
}

const closedInvite = (f, body) => v2([container([text(`## 💌 Convite de família\n${body}`)], { accent: f ? famColor(f) : COLORS.pink })], { mentions: [] });

function familyAutocomplete(interaction) {
  const q = String(interaction.options.getFocused() ?? '').toLowerCase();
  const list = listFamilies(interaction.guildId)
    .filter((f) => !q || f.name.toLowerCase().includes(q))
    .slice(0, 25)
    .map((f) => ({ name: `${famPlainLabel(f)} — dona ${nameOf(interaction.guild, f.ownerId)}`.slice(0, 100), value: f.id }));
  return interaction.respond(list).catch(() => null);
}

const confirmDelete = (f) =>
  v2(
    [
      container(
        [
          text(`## 🗑️ Apagar ${famLabel(f)}?\nTodos os ${f.members.length + 1} integrantes saem da família${f.roleId ? ', o cargo é apagado' : ''}${f.channelId ? ' e o canal também' : ''}. Não dá para desfazer.`),
          row(button({ id: `familia:delyes:${f.id}`, label: 'Apagar família', emoji: 'bc:clear', style: Style.Danger }), button({ id: `familia:delno:${f.id}`, label: 'Cancelar', emoji: 'bc:cancel' })),
        ],
        { accent: COLORS.danger },
      ),
    ],
    { ephemeral: true },
  );

export default [
  {
    category: 'familia',
    module: 'family',
    isNew: true,
    usage: [
      '/familia painel — sua família: convidar, tirar, sub-donas, passar a dona',
      '/familia ver (membro) — a família de alguém',
      '/familia lista — todas as famílias do servidor',
      '/familia criar (nome) (dona) — cria uma família',
      '/familia dona (família) (membro) — staff: define a dona',
      '/familia apagar (família)',
      '/familia sair',
    ],
    details: 'A staff cria famílias e escolhe a dona. A dona convida (a pessoa aceita), escolhe sub-donas, edita nome/emoji/cor e pode passar a família. Cada família pode ter cargo e canal de voz próprios.',
    data: new SlashCommandBuilder()
      .setName('familia')
      .setDescription('Famílias do servidor: painel, criar, ver e mais.')
      .addSubcommand((s) => s.setName('painel').setDescription('Abre o painel da sua família.'))
      .addSubcommand((s) => s.setName('ver').setDescription('Mostra a família de alguém.').addUserOption((o) => o.setName('membro').setDescription('Membro (vazio = você)')))
      .addSubcommand((s) => s.setName('lista').setDescription('Lista as famílias do servidor.'))
      .addSubcommand((s) =>
        s
          .setName('criar')
          .setDescription('Cria uma família (a staff escolhe a dona).')
          .addStringOption((o) => o.setName('nome').setDescription('Nome da família').setRequired(true).setMinLength(2).setMaxLength(40))
          .addUserOption((o) => o.setName('dona').setDescription('Quem vai ser a dona (staff). Vazio = você'))
          .addStringOption((o) => o.setName('emoji').setDescription('Emoji da família: 🦋 ou um emoji do servidor').setMaxLength(64))
          .addStringOption((o) => o.setName('cor').setDescription('Cor em hexadecimal (ex.: #ec4899)').setMaxLength(7)),
      )
      .addSubcommand((s) =>
        s
          .setName('dona')
          .setDescription('Staff: define quem é a dona de uma família.')
          .addStringOption((o) => o.setName('familia').setDescription('Família').setRequired(true).setAutocomplete(true))
          .addUserOption((o) => o.setName('membro').setDescription('Nova dona').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('apagar').setDescription('Apaga uma família (a sua, ou qualquer uma se for staff).').addStringOption((o) => o.setName('familia').setDescription('Família (staff)').setAutocomplete(true)))
      .addSubcommand((s) => s.setName('sair').setDescription('Sai da sua família.')),
    autocomplete: familyAutocomplete,
    async execute(interaction) {
      const g = interaction.guild;
      const sub = interaction.options.getSubcommand();
      const uid = interaction.user.id;
      const staff = isFamilyStaff(interaction.member);

      if (sub === 'painel') {
        const f = familyOf(g.id, uid);
        return interaction.reply(f ? panelView(interaction, f) : noFamilyView(interaction));
      }

      if (sub === 'ver') {
        const user = interaction.options.getUser('membro') ?? interaction.user;
        const f = familyOf(g.id, user.id);
        if (!f) return interaction.reply(failure(user.id === uid ? 'Você não está em nenhuma família.' : `${user} não está em nenhuma família.`));
        const r = roleIn(f, user.id);
        return interaction.reply(
          v2([container([...infoBlocks(g, f), text(`-# ${user.username} é ${ROLE_LABEL[r].toLowerCase()} desta família.`)], { accent: famColor(f) })]),
        );
      }

      if (sub === 'lista') {
        const all = listFamilies(g.id);
        if (!all.length) return interaction.reply(card({ title: '🏠 Famílias', body: 'Ainda não há nenhuma família neste servidor.', color: COLORS.pink }));
        const lines = all.slice(0, 30).map((f, i) => `\`${String(i + 1).padStart(2, '0')}\` **${famLabel(f)}** — dona <@${f.ownerId}> · ${f.members.length + 1} pessoa(s)`);
        return interaction.reply(card({ title: `🏠 Famílias de ${g.name}`, body: lines.join('\n'), footer: `${all.length} família(s)${all.length > 30 ? ' • mostrando 30' : ''}`, color: COLORS.pink }));
      }

      if (sub === 'criar') {
        const dona = interaction.options.getUser('dona');
        let ownerId = dona?.id ?? uid;
        let max = null;
        if (!staff) {
          if (dona && dona.id !== uid) return interaction.reply(failure('Só a staff pode criar uma família para outra pessoa.'));
          const rule = selfCreateRule(interaction.member);
          if (!rule.ok) return interaction.reply(failure(rule.why));
          max = rule.max;
          ownerId = uid;
        }
        if (dona?.bot) return interaction.reply(failure('Um bot não pode ser dona de família.'));
        return guard(interaction, async () => {
          const f = await createFamily(g, {
            name: interaction.options.getString('nome', true),
            ownerId,
            emoji: interaction.options.getString('emoji') ?? '',
            color: interaction.options.getString('cor'),
            max,
            createdBy: uid,
          });
          return interaction.reply(
            card({
              title: `${famLabel(f)} foi criada!`,
              body: `👑 **Dona:** <@${f.ownerId}>\n👥 Até **${f.max}** membros${f.roleId ? `\n🏷️ Cargo: <@&${f.roleId}>` : ''}${f.channelId ? `\n🔊 Canal: <#${f.channelId}>` : ''}\n\nA dona usa \`/familia painel\` para convidar as pessoas.`,
              color: famColor(f),
              thumbnail: avatarOf(g, f.ownerId) ?? undefined,
              mentions: [f.ownerId],
            }),
          );
        });
      }

      if (sub === 'dona') {
        if (!staff) return interaction.reply(failure('Só a staff de famílias pode definir a dona. A própria dona passa a família pelo `/familia painel`.'));
        const f = findFamily(g.id, interaction.options.getString('familia', true));
        if (!f) return interaction.reply(failure('Família não encontrada. Escolha uma da lista.'));
        const user = interaction.options.getUser('membro', true);
        if (user.bot) return interaction.reply(failure('Um bot não pode ser dona de família.'));
        return guard(interaction, async () => {
          const nf = await setOwner(g, f, user.id, uid);
          return interaction.reply(card({ title: `👑 ${famLabel(nf)}`, body: `${user} agora é a **dona** da família.${nf.members.includes(f.ownerId) ? `\n<@${f.ownerId}> continua como membro.` : ''}`, color: famColor(nf), mentions: [user.id] }));
        });
      }

      if (sub === 'apagar') {
        const q = interaction.options.getString('familia');
        const f = q ? findFamily(g.id, q) : familyOf(g.id, uid);
        if (!f) return interaction.reply(failure(q ? 'Família não encontrada.' : 'Você não está em nenhuma família.'));
        if (!staff && f.ownerId !== uid) return interaction.reply(failure('Só a dona (ou a staff) pode apagar esta família.'));
        return interaction.reply(confirmDelete(f));
      }

      if (sub === 'sair') {
        const f = familyOf(g.id, uid);
        if (!f) return interaction.reply(failure('Você não está em nenhuma família.'));
        return guard(interaction, async () => {
          await removeMember(g, f, uid, `${interaction.user} saiu de **${famLabel(f)}**.`);
          return interaction.reply(success(`Você saiu da família **${famLabel(f)}**.`, { ephemeral: false }));
        });
      }
    },

    async component(interaction, action, args) {
      if (!famCfg(interaction.guildId).enabled) return interaction.reply(failure('A família está desativada neste servidor (painel → Família).'));
      const g = interaction.guild;
      const uid = interaction.user.id;
      const [famId] = args;
      const f = getFamily(g.id, famId);

      // convite: aceitar / recusar
      if (action === 'accept' || action === 'decline') {
        const [, targetId, at] = args;
        if (!f) return interaction.update(closedInvite(null, 'Essa família não existe mais.'));
        const manager = canManage(f, uid);
        if (uid !== targetId && !(action === 'decline' && manager)) return interaction.reply(failure('Só quem foi convidado pode responder este convite.'));
        if (Date.now() - Number(at) > INVITE_TTL) return interaction.update(closedInvite(f, `O convite para <@${targetId}> entrar em **${famLabel(f)}** expirou.`));
        if (action === 'decline')
          return interaction.update(closedInvite(f, uid === targetId ? `<@${targetId}> recusou o convite para **${famLabel(f)}**.` : `<@${uid}> cancelou o convite de <@${targetId}>.`));
        return guard(interaction, async () => {
          const nf = await addMember(g, f, targetId);
          return interaction.update(closedInvite(nf, `✅ <@${targetId}> aceitou e agora faz parte de **${famLabel(nf)}** 💜\n-# ${nf.members.length}/${nf.max} membros • dona <@${nf.ownerId}>`));
        });
      }

      if (!f) return interaction.reply(failure('Essa família não existe mais.'));
      const role = roleIn(f, uid);

      if (action === 'leave') {
        if (role === 'owner') return interaction.reply(failure('A dona não pode sair. Passe a família para alguém ou apague.'));
        return guard(interaction, async () => {
          await removeMember(g, f, uid, `${interaction.user} saiu de **${famLabel(f)}**.`);
          return interaction.update(forEdit(card({ title: famLabel(f), body: 'Você saiu da família.', color: famColor(f) })));
        });
      }

      if (action === 'del' || action === 'delyes' || action === 'delno') {
        if (role !== 'owner' && !isFamilyStaff(interaction.member)) return interaction.reply(failure('Só a dona (ou a staff) pode apagar.'));
        if (action === 'del') return interaction.reply(confirmDelete(f));
        if (action === 'delno') return interaction.update(forEdit(card({ body: 'Tudo certo, nada foi apagado.', color: COLORS.pink })));
        await deleteFamily(g, f, uid);
        return interaction.update(forEdit(success(`A família **${famLabel(f)}** foi apagada.`)));
      }

      if (!canManage(f, uid)) return interaction.reply(failure('Só a dona e as sub-donas mexem nesta família.'));
      const refresh = (nf, notice) => interaction.update(forEdit(panelView(interaction, nf, notice)));

      if (action === 'invite') {
        const targetId = interaction.values[0];
        const target = await interaction.client.users.fetch(targetId).catch(() => null);
        if (!target || target.bot || targetId === uid) return refresh(f, '❌ Membro inválido.');
        try {
          const res = await invite(interaction, f, targetId);
          const sent = await interaction.channel?.send(res.payload).catch(() => null);
          if (!sent && !res.direct) return refresh(f, '❌ Não consegui enviar o convite neste canal.');
          return refresh(getFamily(g.id, f.id), res.direct ? `✅ <@${targetId}> entrou na família!` : `💌 Convite enviado para <@${targetId}>. Agora é só a pessoa aceitar.`);
        } catch (err) {
          if (err instanceof FamilyError) return refresh(f, `❌ ${err.message}`);
          throw err;
        }
      }

      if (action === 'remove') {
        const targetId = interaction.values[0];
        if (role === 'co' && f.coOwners.includes(targetId)) return refresh(f, '❌ Sub-donas só podem ser tiradas pela dona.');
        try {
          const nf = await removeMember(g, f, targetId, `<@${uid}> tirou <@${targetId}> de **${famLabel(f)}**.`);
          return refresh(nf, `✅ <@${targetId}> saiu da família.`);
        } catch (err) {
          if (err instanceof FamilyError) return refresh(f, `❌ ${err.message}`);
          throw err;
        }
      }

      if (role !== 'owner') return interaction.reply(failure('Só a dona pode fazer isso.'));

      if (action === 'co') {
        const targetId = interaction.values[0];
        const on = !f.coOwners.includes(targetId);
        const nf = await setCoOwner(g, f, targetId, on);
        return refresh(nf, on ? `⭐ <@${targetId}> agora é sub-dona: pode convidar e tirar membros.` : `<@${targetId}> não é mais sub-dona.`);
      }

      if (action === 'transfer') {
        const targetId = interaction.values[0];
        try {
          const nf = await setOwner(g, f, targetId, uid);
          return interaction.update(forEdit(card({ title: `👑 ${famLabel(nf)}`, body: `<@${targetId}> agora é a dona da família.${nf.members.includes(uid) ? ' Você continua como membro.' : ''}`, color: famColor(nf) })));
        } catch (err) {
          if (err instanceof FamilyError) return refresh(f, `❌ ${err.message}`);
          throw err;
        }
      }

      if (action === 'edit') {
        return interaction.showModal(
          modal(`familia:editsave:${f.id}`, 'Editar família', [
            label('Nome', textInput({ id: 'name', min: 2, max: 40, value: f.name })),
            label('Emoji', textInput({ id: 'emoji', max: 64, required: false, value: f.emoji, placeholder: '🦋 ou :emoji_do_servidor:' }), 'Emoji comum ou o nome de um emoji do servidor'),
            label('Cor (hex)', textInput({ id: 'color', max: 7, required: false, value: f.color, placeholder: '#ec4899' })),
            label('Descrição', textInput({ id: 'desc', paragraph: true, max: 200, required: false, value: f.description || undefined, placeholder: 'Uma frase sobre a família' })),
          ]),
        );
      }
    },

    async modal(interaction, action, [famId]) {
      if (action !== 'editsave') return;
      const f = getFamily(interaction.guildId, famId);
      if (!f) return interaction.reply(failure('Essa família não existe mais.'));
      if (roleIn(f, interaction.user.id) !== 'owner') return interaction.reply(failure('Só a dona pode editar a família.'));
      const v = readModal(interaction);
      return guard(interaction, async () => {
        const nf = await editFamily(interaction.guild, f, { name: v.name, emoji: v.emoji, color: v.color, description: v.desc ?? '' });
        return interaction.reply(panelView(interaction, nf, '✅ Família atualizada.'));
      });
    },
  },
  {
    category: 'familia',
    module: 'family',
    usage: ['/addfamily (membro)'],
    details: 'Atalho: a dona ou uma sub-dona convida alguém para a família (a pessoa aceita o convite).',
    data: new SlashCommandBuilder().setName('addfamily').setDescription('Convida um membro para a sua família.').addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)),
    async execute(interaction) {
      const f = familyOf(interaction.guildId, interaction.user.id);
      if (!f) return interaction.reply(noFamilyView(interaction));
      if (!canManage(f, interaction.user.id)) return interaction.reply(failure('Só a dona e as sub-donas podem convidar.'));
      const target = interaction.options.getUser('membro', true);
      if (target.bot || target.id === interaction.user.id) return interaction.reply(failure('Membro inválido.'));
      return guard(interaction, async () => {
        const res = await invite(interaction, f, target.id);
        return interaction.reply(res.payload);
      });
    },
  },
  {
    category: 'familia',
    module: 'family',
    usage: ['/removefamily (membro)'],
    details: 'Atalho: a dona ou uma sub-dona tira alguém da família.',
    data: new SlashCommandBuilder().setName('removefamily').setDescription('Tira um membro da sua família.').addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)),
    async execute(interaction) {
      const f = familyOf(interaction.guildId, interaction.user.id);
      if (!f) return interaction.reply(failure('Você não está em nenhuma família.'));
      const role = roleIn(f, interaction.user.id);
      if (!canManage(f, interaction.user.id)) return interaction.reply(failure('Só a dona e as sub-donas podem tirar membros.'));
      const target = interaction.options.getUser('membro', true);
      if (role === 'co' && f.coOwners.includes(target.id)) return interaction.reply(failure('Sub-donas só podem ser tiradas pela dona.'));
      return guard(interaction, async () => {
        await removeMember(interaction.guild, f, target.id, `${interaction.user} tirou ${target} de **${famLabel(f)}**.`);
        return interaction.reply(success(`${target} saiu da família **${famLabel(f)}**.`, { ephemeral: false }));
      });
    },
  },
];
