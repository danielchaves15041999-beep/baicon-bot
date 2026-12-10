import { SlashCommandBuilder, AttachmentBuilder } from 'discord.js';
import { getGuildConfig, getMember, updateMember, leaderboard, listStaffActions, resetMemberStat, getState, deleteState } from '../db/database.js';
import { E } from '../lib/emojis.js';
import { goalsView, goalProgress, isAbsent, requestAbsence, approveAbsence, endAbsence, moveRank, previousRecruit, choosableRoles, recruitPicker, finishRecruit } from '../modules/staffpro.js';
import {
  card, success, failure, container, text, sep, section, thumb, row, button, v2, forEdit, COLORS, Style, accentFor,
  modal, label, radioGroup, checkboxGroup, textInput, readModal,
} from '../lib/ui.js';
import { formatDuration, num, ts, canManageRole } from '../lib/util.js';
import { computePoints, recordStaffAction, STAT_LABELS, boostFor } from '../lib/staff.js';
import { sendLog } from '../lib/logger.js';
import { liveVoiceSeconds } from '../modules/voice.js';
import { rankPanelPayload, topListPayload, postRankPanel } from '../modules/ranking.js';
import { hasLevel, isVerifier } from '../lib/access.js';
import { approve, unverify, closeOpenRequestAsApproved, startRequest, submitRequest, answerApprove, answerReject, answerRemove, rejectModal } from '../modules/verify.js';

const userOpt = (o, required = true, desc = 'Membro') => o.setName('membro').setDescription(desc).setRequired(required);

/** Aplica cargos com segurança (ignora os que o bot não consegue gerenciar). */
async function giveRoles(member, roleIds, reason) {
  const me = member.guild.members.me;
  const roles = roleIds.map((id) => member.guild.roles.cache.get(id)).filter((r) => r && canManageRole(me, r) && !member.roles.cache.has(r.id));
  if (roles.length) await member.roles.add(roles, reason).catch(() => null);
  return roles;
}

function staffLog(guild, channelId, payload) {
  return sendLog(guild, 'staff', payload, channelId || null);
}

// ─────────────── registro ───────────────
export function buildRegisterModal(guildId, member) {
  const groups = getGuildConfig(guildId).staff.register.groups.filter((g) => g.options?.some((o) => o.roleId)).slice(0, 4);
  const comps = [{ type: 10, content: `📝 Registrando **${member.displayName}** — escolha as opções de cada grupo.` }];
  for (const [index, g] of groups.entries()) {
    const options = g.options.filter((o) => o.roleId).slice(0, 10).map((o) => ({ label: o.label || 'Opção', value: o.roleId }));
    const id = `g_${index}`;
    const comp =
      g.multiple || options.length < 2
        ? checkboxGroup({ id, options, min: g.required ? 1 : 0, required: !!g.required })
        : radioGroup({ id, options, required: !!g.required });
    comps.push(label(g.name || 'Grupo', comp, g.multiple ? 'Pode marcar mais de uma' : undefined));
  }
  return { groups, modal: modal(`register:submit:${member.id}`, 'Registro', comps) };
}

async function finishRegister(interaction, member, chosenRoleIds) {
  const cfg = getGuildConfig(interaction.guildId).staff.register;
  const reason = `Registrado por ${interaction.user.username}`;
  const added = await giveRoles(member, [...chosenRoleIds, cfg.registeredRoleId].filter(Boolean), reason);
  if (cfg.unregisteredRoleId && member.roles.cache.has(cfg.unregisteredRoleId)) await member.roles.remove(cfg.unregisteredRoleId, reason).catch(() => null);
  const total = recordStaffAction(interaction.guildId, interaction.user.id, member.id, 'register', { roles: added.map((r) => r.id) });
  await staffLog(interaction.guild, cfg.logChannelId, {
    title: '📝 Membro registrado',
    body: `**Membro:** ${member} (\`${member.id}\`)\n**Staff:** ${interaction.user}\n**Cargos:** ${added.map((r) => `<@&${r.id}>`).join(' ') || 'nenhum novo'}`,
    thumbnail: member.displayAvatarURL(),
    color: COLORS.success,
  });
  return card({
    title: '📝 Registro concluído',
    body: `${member} foi registrado(a) por ${interaction.user}!\n**Cargos:** ${added.map((r) => `<@&${r.id}>`).join(' ') || 'nenhum novo'}`,
    thumbnail: member.displayAvatarURL(),
    color: COLORS.success,
    footer: `${interaction.user.username} já fez ${num(total)} registros`,
  });
}

export async function startRegister(interaction, member) {
  if (!member) return interaction.reply(failure('Membro não encontrado no servidor.'));
  if (member.user.bot) return interaction.reply(failure('Bots não precisam de registro.'));
  const { groups, modal: m } = buildRegisterModal(interaction.guildId, member);
  if (!groups.length) {
    await interaction.deferReply();
    return interaction.editReply(forEdit(await finishRegister(interaction, member, [])));
  }
  return interaction.showModal(m);
}

// ─────────────── helpers de visualização ───────────────
function statCard(interaction, user, stat, extra = '') {
  const m = getMember(interaction.guildId, user.id);
  const meta = STAT_LABELS[stat];
  return card({
    title: `${meta.emoji} ${meta.of(user.username)}`,
    body: `**Total:** ${num(m.stats[stat])}${extra}`,
    thumbnail: user.displayAvatarURL(),
    guildId: interaction.guildId,
  });
}

function historyLines(guildId, type, staffId) {
  return listStaffActions(guildId, type, { staffId, limit: 5 })
    .map((a) => `• <@${a.target_id}> ${ts(a.created_at)}${a.data?.origin ? ` — de *${a.data.origin}*` : ''}`)
    .join('\n');
}

function countCommand({ name, description, stat, type, usage }) {
  return {
    category: 'staff',
    level: 'staff',
    usage,
    data: new SlashCommandBuilder()
      .setName(name)
      .setDescription(description)
      .addUserOption((o) => userOpt(o, false, 'Staff (padrão: você)')),
    async execute(interaction) {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      const hist = historyLines(interaction.guildId, type, user.id);
      return interaction.reply(statCard(interaction, user, stat, hist ? `\n\n**Recentes:**\n${hist}` : ''));
    },
  };
}

const RESETS = [
  { name: 'resetmigs', description: 'Utilize para resetar os dados de migrações de todos os membros.', paths: ['stats.migrations'], label: 'migrações' },
  { name: 'resetmovchat', description: 'Utilize para resetar os dados de Mov. Chat de todos os membros.', paths: ['stats.messages'], label: 'mensagens (Mov. Chat)' },
  {
    name: 'resetmovs',
    description: 'Utilize para resetar as movimentações de todos os membros.',
    paths: ['stats.messages', 'stats.voiceSeconds', 'stats.registers', 'stats.recruits', 'stats.migrations', 'stats.verifications', 'stats.partnerships', 'stats.bonusPoints', 'stats.movStartedAt'],
    label: 'movimentações (tudo)',
  },
  { name: 'resetrecs', description: 'Utilize para resetar os dados de recrutamentos de todos os membros.', paths: ['stats.recruits'], label: 'recrutamentos' },
  { name: 'resetregisters', description: 'Utilize para resetar os dados de registro de todos os membros.', paths: ['stats.registers'], label: 'registros' },
  { name: 'resettime', description: 'Utilize para resetar o tempo em call de todos os membros.', paths: ['stats.voiceSeconds'], label: 'tempo em call' },
  { name: 'resetverificacoes', description: 'Utilize para resetar os dados de verificação de todos os staffs.', paths: ['stats.verifications'], label: 'verificações' },
];

// zerar contadores também zera o ponto de partida das metas (goalBase)
const resetCommands = RESETS.map((r) => ({
  category: 'staff',
  level: 'admin',
  usage: [`/${r.name}`],
  data: new SlashCommandBuilder().setName(r.name).setDescription(r.description),
  async execute(interaction) {
    return interaction.reply(
      card({
        title: '⚠️ Confirmar reset',
        body: `Isso vai zerar **${r.label}** de **todos** os membros. Não dá para desfazer.`,
        color: COLORS.warning,
        buttons: [
          button({ id: `${r.name}:go:${interaction.user.id}`, label: 'Resetar', style: Style.Danger, emoji: '🗑️' }),
          button({ id: `${r.name}:no:${interaction.user.id}`, label: 'Cancelar', emoji: 'bc:cancel' }),
        ],
      }),
    );
  },
  async component(interaction, action, [ownerId]) {
    if (interaction.user.id !== ownerId) return interaction.reply(failure('Apenas quem usou o comando pode confirmar.'));
    if (action === 'no') return interaction.update(forEdit(card({ body: 'Reset cancelado.', color: COLORS.danger })));
    const n = resetMemberStat(interaction.guildId, [...r.paths, 'goalBase']);
    await sendLog(interaction.guild, 'staff', { title: '🗑️ Reset de dados', body: `${interaction.user} resetou **${r.label}** (${n} membros).`, color: COLORS.danger });
    return interaction.update(forEdit(card({ title: '✅ Reset concluído', body: `**${r.label}** zerado para ${num(n)} membros.`, color: COLORS.success })));
  },
}));

export default [
  // ─── registro ───
  {
    category: 'staff',
    level: 'staff',
    usage: ['/register (membro)'],
    details: 'Abre um modal com os grupos de cargos configurados na dashboard (radio/checkbox nativos do Discord).',
    data: new SlashCommandBuilder()
      .setName('register')
      .setDescription('Utilize para registrar um membro.')
      .addUserOption((o) => userOpt(o)),
    async execute(interaction) {
      const member = interaction.options.getMember('membro');
      return startRegister(interaction, member);
    },
    async modal(interaction, action, [memberId]) {
      const member = await interaction.guild.members.fetch(memberId).catch(() => null);
      if (!member) return interaction.reply(failure('O membro saiu do servidor.'));
      const values = readModal(interaction);
      const roleIds = Object.entries(values)
        .filter(([k]) => k.startsWith('g_'))
        .flatMap(([, v]) => [v].flat())
        .filter((v) => typeof v === 'string' && /^\d+$/.test(v));
      await interaction.deferReply();
      return interaction.editReply(forEdit(await finishRegister(interaction, member, roleIds)));
    },
  },
  countCommand({ name: 'registers', description: 'Utilize para visualizar os seus registros ou de algum membro.', stat: 'registers', type: 'register', usage: ['/registers', '/registers [membro]'] }),

  // ─── recrutamento ───
  {
    category: 'staff',
    level: 'staff',
    usage: ['/recrutar (membro)'],
    data: new SlashCommandBuilder()
      .setName('recrutar')
      .setDescription('Utilize para recrutar um membro para o servidor.')
      .addUserOption((o) => userOpt(o)),
    async execute(interaction) {
      const member = interaction.options.getMember('membro');
      if (!member || member.user.bot) return interaction.reply(failure('Membro inválido.'));
      if (member.id === interaction.user.id) return interaction.reply(failure('Você não pode recrutar a si mesmo.'));
      const prev = previousRecruit(interaction.guildId, member.id);
      if (prev) return interaction.reply(failure(`${member} já foi recrutado(a) por <@${prev.staff_id}> ${ts(prev.created_at)}. Cada pessoa conta um recrutamento só.`));
      // com cargos para escolher: o staff escolhe quais a pessoa recebe
      if (choosableRoles(interaction.guild).length) return interaction.reply(recruitPicker(interaction.guild, member, interaction.user.id));
      await interaction.deferReply();
      return interaction.editReply(forEdit(await finishRecruit(interaction.guild, interaction.user, member)));
    },
    async component(interaction, action, [memberId, staffId]) {
      if (interaction.user.id !== staffId) return interaction.reply(failure('Só quem usou o /recrutar pode escolher.'));
      if (action === 'no') return interaction.update(forEdit(card({ body: 'Recrutamento cancelado.', color: COLORS.danger })));
      const member = await interaction.guild.members.fetch(memberId).catch(() => null);
      if (!member) return interaction.update(forEdit(failure('A pessoa saiu do servidor.')));
      const prev = previousRecruit(interaction.guildId, member.id);
      if (prev) return interaction.update(forEdit(failure(`${member} já foi recrutado(a) por <@${prev.staff_id}>.`)));
      const chosen = action === 'roles' ? interaction.values ?? [] : [];
      const done = await finishRecruit(interaction.guild, interaction.user, member, chosen);
      await interaction.update(forEdit(success(`Recrutamento de ${member} registrado.`)));
      return interaction.followUp(done);
    },
  },
  countCommand({ name: 'recrutamentos', description: 'Utilize para visualizar a quantidade de recrutamentos de algum staff.', stat: 'recruits', type: 'recruit', usage: ['/recrutamentos', '/recrutamentos [membro]'] }),

  // ─── migração ───
  {
    category: 'staff',
    level: 'staff',
    usage: ['/migrar (membro)', '/migrar (membro) [origem]'],
    data: new SlashCommandBuilder()
      .setName('migrar')
      .setDescription('Utilize para migrar um membro para o servidor.')
      .addUserOption((o) => userOpt(o))
      .addStringOption((o) => o.setName('origem').setDescription('Servidor de origem').setMaxLength(80)),
    async execute(interaction) {
      const member = interaction.options.getMember('membro');
      if (!member || member.user.bot) return interaction.reply(failure('Membro inválido.'));
      const origin = interaction.options.getString('origem');
      const cfg = getGuildConfig(interaction.guildId).staff.migrate;
      await giveRoles(member, cfg.roles, `Migrado por ${interaction.user.username}`);
      const total = recordStaffAction(interaction.guildId, interaction.user.id, member.id, 'migrate', { origin });
      await staffLog(interaction.guild, cfg.logChannelId, { title: '🚚 Migração', body: `**Membro:** ${member}\n**Por:** ${interaction.user}${origin ? `\n**Origem:** ${origin}` : ''}`, thumbnail: member.displayAvatarURL() });
      return interaction.reply(card({ title: '🚚 Migração registrada', body: `${member} foi migrado(a) por ${interaction.user}${origin ? ` vindo de **${origin}**` : ''}!`, color: COLORS.success, footer: `${num(total)} migrações` }));
    },
  },
  countCommand({ name: 'migracoes', description: 'Utilize para visualizar a quantidade de migrações de algum staff.', stat: 'migrations', type: 'migrate', usage: ['/migracoes', '/migracoes [membro]'] }),

  // ─── verificação ───
  {
    category: 'staff',
    level: 'verifier',
    usage: ['/verificar (membro)', '/verificar (membro) (anexo)', '/verificar (membro) tirar:True'],
    details: 'Dá o cargo de verificado (ex.: para poder postar foto). Quem pode verificar é escolhido em Staff → Verificação por foto, onde também ficam o painel "Pedir verificação" (a pessoa manda a foto e um verificador aprova ou recusa) e os canais em que só verificado posta foto.',
    data: new SlashCommandBuilder()
      .setName('verificar')
      .setDescription('Utilize para verificar um membro.')
      .addUserOption((o) => userOpt(o))
      .addAttachmentOption((o) => o.setName('anexo').setDescription('Comprovante (imagem)'))
      .addBooleanOption((o) => o.setName('tirar').setDescription('Tira a verificação em vez de dar')),
    async execute(interaction) {
      const member = interaction.options.getMember('membro');
      if (!member || member.user.bot) return interaction.reply(failure('Membro inválido.'));
      const cfg = getGuildConfig(interaction.guildId).staff.verify;
      if (interaction.options.getBoolean('tirar')) {
        await interaction.deferReply();
        const res = await unverify(interaction.guild, member.id, interaction.user);
        if (res.error) return interaction.editReply(forEdit(failure(res.error)));
        await staffLog(interaction.guild, cfg.logChannelId, { title: '🚫 Verificação tirada', body: `**Membro:** ${member} (\`${member.id}\`)\n**Por:** ${interaction.user}`, thumbnail: member.displayAvatarURL(), color: COLORS.danger });
        return interaction.editReply(forEdit(card({ title: '🚫 Verificação tirada', body: `${member} não está mais verificado(a).`, color: COLORS.danger })));
      }
      const att = interaction.options.getAttachment('anexo');
      if (cfg.requireAttachment && !att) return interaction.reply(failure('Este servidor exige um comprovante (anexo) para verificar.'));
      if (!cfg.roleId) return interaction.reply(failure('O cargo de verificado não foi configurado na dashboard.'));
      if (member.roles.cache.has(cfg.roleId)) return interaction.reply(failure(`${member} já está verificado(a).`));
      await interaction.deferReply();
      const res = await approve(interaction.guild, member.id, interaction.user);
      if (res.error) return interaction.editReply(forEdit(failure(res.error)));
      await closeOpenRequestAsApproved(interaction.guild, member.id, interaction.user);
      const total = res.total ?? 0;
      const logId = cfg.logChannelId || getGuildConfig(interaction.guildId).logs.staff;
      const logCh = logId ? interaction.guild.channels.cache.get(logId) : null;
      if (logCh) {
        const files = att ? [new AttachmentBuilder(att.url, { name: `comprovante.${(att.name ?? 'png').split('.').pop()}` })] : [];
        await logCh
          .send({
            ...card({
              title: '✅ Membro verificado',
              body: `**Membro:** ${member} (\`${member.id}\`)\n**Staff:** ${interaction.user}`,
              image: files.length ? `attachment://${files[0].name}` : undefined,
              thumbnail: member.displayAvatarURL(),
              color: COLORS.success,
              footer: ts(Date.now(), 'f'),
            }),
            files,
          })
          .catch(() => null);
      }
      return interaction.editReply(forEdit(card({ title: '✅ Verificado', body: `${member} foi verificado(a) por ${interaction.user}!`, color: COLORS.success, footer: `${num(total)} verificações` })));
    },
    // painel "Pedir verificação" e os botões dos pedidos (verificar:pedir · ok · no · tirar)
    async component(interaction, action, [userId]) {
      if (action === 'pedir') return startRequest(interaction);
      if (!isVerifier(interaction.member)) return interaction.reply(failure('Só os verificadores podem responder pedidos de verificação.'));
      if (action === 'ok') return answerApprove(interaction, userId);
      if (action === 'tirar') return answerRemove(interaction, userId);
      if (action === 'no') {
        if (userId === interaction.user.id) return interaction.reply(failure('Você não pode responder o seu próprio pedido.'));
        return interaction.showModal(rejectModal(userId));
      }
    },
    async modal(interaction, action, [userId]) {
      if (action === 'enviar') return submitRequest(interaction);
      if (action === 'motivo') {
        if (!isVerifier(interaction.member)) return interaction.reply(failure('Só os verificadores podem responder pedidos de verificação.'));
        return answerReject(interaction, userId);
      }
    },
  },

  // ─── tempo e mensagens ───
  {
    category: 'staff',
    usage: ['/tempo', '/tempo [membro]'],
    data: new SlashCommandBuilder()
      .setName('tempo')
      .setDescription('Utilize para visualizar o seu tempo em call ou de algum membro.')
      .addUserOption((o) => userOpt(o, false)),
    async execute(interaction) {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      const m = getMember(interaction.guildId, user.id);
      const live = liveVoiceSeconds(interaction.guildId, user.id);
      return interaction.reply(
        card({
          title: `🎙️ Tempo em call de ${user.username}`,
          body: `**Total:** ${formatDuration((m.stats.voiceSeconds + live) * 1000)}${live ? `\n🟢 Em call agora há ${formatDuration(live * 1000)}` : ''}`,
          thumbnail: user.displayAvatarURL(),
          guildId: interaction.guildId,
        }),
      );
    },
  },
  {
    category: 'staff',
    usage: ['/movchat', '/movchat [membro]'],
    data: new SlashCommandBuilder()
      .setName('movchat')
      .setDescription('Utilize para visualizar a quantidade de mensagens de algum staff.')
      .addUserOption((o) => userOpt(o, false)),
    async execute(interaction) {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      return interaction.reply(statCard(interaction, user, 'messages'));
    },
  },

  // ─── movimentação ───
  {
    category: 'staff',
    level: 'staff',
    usage: ['/mov', '/mov iniciar', '/mov info [membro]', '/mov ranking', '/mov pontos', '/mov metas [membro]', '/mov ausencia (dias) (motivo)', '/mov upar (membro)', '/mov rebaixar (membro)', '/mov painel  → painel que se atualiza sozinho (admin)'],
    details: 'Pontos por mensagem, minuto em call, registro, recrutamento, migração, verificação e parceria são definidos na dashboard. O ranking sai em imagem (Top Chat, Top Call, Top Rec/Mig) com botões para o Top 10 de cada área.',
    data: new SlashCommandBuilder()
      .setName('mov')
      .setDescription('Utilize para iniciar ou verificar sua movimentação.')
      .addSubcommand((s) => s.setName('iniciar').setDescription('Começa a contar sua movimentação'))
      .addSubcommand((s) => s.setName('info').setDescription('Mostra a movimentação').addUserOption((o) => userOpt(o, false)))
      .addSubcommand((s) => s.setName('ranking').setDescription('Ranking da staff em imagem (chat, call e rec/mig)'))
      .addSubcommand((s) => s.setName('pontos').setDescription('Ranking por pontos de movimentação'))
      .addSubcommand((s) => s.setName('painel').setDescription('Admin: publica aqui o ranking que se atualiza sozinho'))
      .addSubcommand((s) => s.setName('metas').setDescription('Mostra o progresso nas metas do período (em %)').addUserOption((o) => userOpt(o, false)))
      .addSubcommand((s) =>
        s
          .setName('ausencia')
          .setDescription('Pede ausência (fica fora das metas) ou mostra a sua')
          .addIntegerOption((o) => o.setName('dias').setDescription('Quantos dias').setMinValue(1).setMaxValue(365))
          .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)),
      )
      .addSubcommand((s) => s.setName('upar').setDescription('Admin: sobe o staff um cargo na hierarquia').addUserOption((o) => userOpt(o)).addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('rebaixar').setDescription('Admin: desce o staff um cargo na hierarquia').addUserOption((o) => userOpt(o)).addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300))),
    async component(interaction, action, [key, extra]) {
      const g = interaction.guildId;
      if (action === 'absok' || action === 'absno') {
        if (!hasLevel(interaction.member, 'admin')) return interaction.reply(failure('Só a administração aprova ausências.'));
        if (action === 'absno') {
          deleteState(g, `abs:req:${key}`);
          const u = await interaction.client.users.fetch(key).catch(() => null);
          await u?.send(card({ body: `Seu pedido de ausência em **${interaction.guild.name}** foi recusado.`, color: COLORS.danger })).catch(() => null);
          return interaction.update(forEdit(card({ title: '🌴 Ausência recusada', body: `Pedido de <@${key}> recusado por ${interaction.user}.`, color: COLORS.danger })));
        }
        const until = await approveAbsence(interaction.guild, key, Number(extra) || 1, interaction.user);
        return interaction.update(forEdit(card({ title: '🌴 Ausência aprovada', body: `<@${key}> está ausente até ${ts(until, 'f')}.\n**Aprovada por:** ${interaction.user}`, color: COLORS.success })));
      }
      if (action === 'absend') {
        if (interaction.user.id !== key && !hasLevel(interaction.member, 'admin')) return interaction.reply(failure('Só a própria pessoa ou a administração.'));
        await endAbsence(interaction.guild, key, true);
        return interaction.update(forEdit(success('Ausência encerrada. Bem-vindo(a) de volta!')));
      }
      if (action !== 'top') return;
      await interaction.deferReply({ flags: 64 });
      const payload = await topListPayload(interaction.guild, key);
      return interaction.editReply(payload ? forEdit(payload) : forEdit(failure('Área desconhecida.')));
    },
    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      const g = interaction.guildId;
      if (sub === 'metas') {
        const user = interaction.options.getUser('membro') ?? interaction.user;
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        return interaction.reply(goalsView(interaction.guild, user, member));
      }
      if (sub === 'ausencia') {
        const data = getMember(g, interaction.user.id);
        const days = interaction.options.getInteger('dias');
        if (isAbsent(data))
          return interaction.reply(
            card({ title: '🌴 Você está ausente', body: `Até ${ts(data.absence.until, 'f')} (${ts(data.absence.until)}).${data.absence.reason ? `\n**Motivo:** ${data.absence.reason}` : ''}`, color: COLORS.warning, ephemeral: true, buttons: [button({ id: `mov:absend:${interaction.user.id}`, label: 'Voltar agora', emoji: 'bc:ok' })] }),
          );
        if (!days) return interaction.reply(failure('Diga quantos dias: `/mov ausencia dias:7 motivo:viagem`.'));
        if (getState(g, `abs:req:${interaction.user.id}`)) return interaction.reply(failure('Você já tem um pedido esperando aprovação.'));
        const r = await requestAbsence(interaction.guild, interaction.member, days, interaction.options.getString('motivo') ?? '');
        return interaction.reply(r.error ? failure(r.error) : success(`Pedido de **${r.days} dia(s)** enviado em ${r.channel}. A administração aprova ou recusa por lá.`));
      }
      if (sub === 'upar' || sub === 'rebaixar') {
        if (!hasLevel(interaction.member, 'admin')) return interaction.reply(failure('Só a administração pode promover ou rebaixar.'));
        const member = interaction.options.getMember('membro');
        if (!member || member.user.bot) return interaction.reply(failure('Membro inválido.'));
        await interaction.deferReply();
        const r = await moveRank(interaction.guild, member, sub === 'upar' ? 1 : -1, interaction.user, interaction.options.getString('motivo') ?? '');
        if (r.error) return interaction.editReply(forEdit(failure(r.error)));
        return interaction.editReply(forEdit(card({ title: r.title, body: r.body, color: sub === 'upar' ? COLORS.success : COLORS.warning, thumbnail: member.displayAvatarURL(), mentions: [member.id] })));
      }
      if (sub === 'ranking') {
        await interaction.deferReply();
        return interaction.editReply(forEdit(await rankPanelPayload(interaction.guild)));
      }
      if (sub === 'painel') {
        if (!hasLevel(interaction.member, 'admin')) return interaction.reply(failure('Só a administração pode publicar o painel automático.'));
        if (!interaction.channel?.isTextBased?.()) return interaction.reply(failure('Use num canal de texto.'));
        await interaction.deferReply({ flags: 64 });
        try {
          await postRankPanel(interaction.guild, interaction.channel);
        } catch (err) {
          return interaction.editReply(forEdit(failure(`Não consegui publicar aqui: ${err.message}`)));
        }
        return interaction.editReply(forEdit(success(`Painel publicado! Ele se atualiza a cada ${getGuildConfig(g).staff.ranking.intervalMinutes} min (mude no painel do site → Staff).`)));
      }
      if (sub === 'iniciar') {
        const m = getMember(g, interaction.user.id);
        if (m.stats.movStartedAt) return interaction.reply(failure(`Sua movimentação já está ativa desde ${ts(m.stats.movStartedAt, 'f')}.`));
        updateMember(g, interaction.user.id, (d) => {
          d.stats.movStartedAt = Date.now();
        });
        return interaction.reply(success('Movimentação iniciada! Suas mensagens, tempo em call e ações de staff agora contam pontos. 🚀', { ephemeral: false }));
      }
      if (sub === 'pontos') {
        const onlyStarted = getGuildConfig(g).staff.movement.onlyStarted;
        const top = leaderboard(g, (d) => (onlyStarted && !d.stats.movStartedAt ? 0 : computePoints(g, d)), 15);
        const medals = ['🥇', '🥈', '🥉'];
        return interaction.reply(
          card({
            title: '🏆 Ranking de movimentação',
            body: top.map((t, i) => `${medals[i] ?? `\`#${i + 1}\``} <@${t.userId}> — **${num(t.score)}** pts`).join('\n') || 'Ninguém pontuou ainda.',
            guildId: g,
          }),
        );
      }
      const user = interaction.options.getUser('membro') ?? interaction.user;
      const m = getMember(g, user.id);
      const p = getGuildConfig(g).staff.movement.points;
      const s = m.stats;
      const voice = s.voiceSeconds + liveVoiceSeconds(g, user.id);
      const who = interaction.options.getMember('membro') ?? (user.id === interaction.user.id ? interaction.member : null);
      const bz = (area) => {
        const pct = boostFor(g, user.id, area, who);
        return pct !== 100 ? ` · bônus **${pct}%**` : '';
      };
      return interaction.reply(
        v2([
          container(
            [
              section(
                [`## 📈 Movimentação de ${user.username}`, s.movStartedAt ? `Ativa desde ${ts(s.movStartedAt, 'f')}` : '⚠️ Ainda não iniciou — use `/mov iniciar`.'],
                thumb(user.displayAvatarURL()),
              ),
              sep(),
              text(
                [
                  `${E.chat} Mensagens: **${num(s.messages)}** × ${p.message}${bz('chat')}`,
                  `${E.voice} Call: **${formatDuration(voice * 1000, { short: true })}** × ${p.voiceMinute}/min${bz('call')}`,
                  `${E.register} Registros: **${num(s.registers)}** × ${p.register}`,
                  `${E.recruit} Recrutamentos: **${num(s.recruits)}** × ${p.recruit}${bz('recruit')}`,
                  `${E.migrate} Migrações: **${num(s.migrations)}** × ${p.migrate}${bz('migrate')}`,
                  `${E.verify} Verificações: **${num(s.verifications)}** × ${p.verify}`,
                  `${E.partner} Parcerias: **${num(s.partnerships)}** × ${p.partnership}`,
                  `${E.points} Pontos extras: **${num(s.bonusPoints)}**`,
                ].join('\n'),
              ),
              sep(),
              text(`### 🏆 Total: ${num(computePoints(g, m))} pontos${getGuildConfig(g).staff.goals.enabled ? `\n-# Metas do período: **${goalProgress(g, user.id).overall}%** — veja em \`/mov metas\`` : ''}${isAbsent(m) ? `\n-# ${E.time} Ausente até ${ts(m.absence.until, 'D')}` : ''}`),
            ],
            { accent: accentFor(g) },
          ),
        ]),
      );
    },
  },
  {
    category: 'staff',
    level: 'admin',
    usage: ['/movpoints adicionar (membro) (pontos)', '/movpoints remover (membro) (pontos)', '/movpoints definir (membro) (pontos)'],
    data: new SlashCommandBuilder()
      .setName('movpoints')
      .setDescription('Utilize para gerenciar pontos de movimentação.')
      .addStringOption((o) =>
        o.setName('acao').setDescription('Ação').setRequired(true).addChoices({ name: 'Adicionar', value: 'add' }, { name: 'Remover', value: 'remove' }, { name: 'Definir extras', value: 'set' }),
      )
      .addUserOption((o) => userOpt(o))
      .addIntegerOption((o) => o.setName('pontos').setDescription('Pontos').setRequired(true).setMinValue(0)),
    async execute(interaction) {
      const act = interaction.options.getString('acao', true);
      const user = interaction.options.getUser('membro', true);
      const pts = interaction.options.getInteger('pontos', true);
      const after = updateMember(interaction.guildId, user.id, (d) => {
        if (act === 'add') d.stats.bonusPoints += pts;
        else if (act === 'remove') d.stats.bonusPoints -= pts;
        else d.stats.bonusPoints = pts;
        return d;
      });
      await sendLog(interaction.guild, 'staff', { title: '⭐ Pontos alterados', body: `${interaction.user} → ${user}: **${act}** ${pts}\nExtras agora: ${after.stats.bonusPoints}` });
      return interaction.reply(success(`${user} agora tem **${num(computePoints(interaction.guildId, after))}** pontos (extras: ${after.stats.bonusPoints}).`, { ephemeral: false }));
    },
  },
  ...resetCommands,
];
