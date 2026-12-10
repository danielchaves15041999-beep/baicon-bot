import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, ContextMenuCommandBuilder, ApplicationCommandType } from 'discord.js';
import { getGuildConfig, updateGuildConfig, getState } from '../db/database.js';
import { NOTICE, rememberNotice, clearNotice, fadeNotice, replyMessage } from '../lib/notices.js';
import { card, success, failure, container, text, sep, row, button, stringSelect, v2, forEdit, COLORS, Style, accentFor } from '../lib/ui.js';
import { parseDuration, formatDuration, ts, canModerate, botCanModerate, num } from '../lib/util.js';
import { durationChoices } from '../lib/moderation.js';
import { sendLog } from '../lib/logger.js';
import {
  lockGuild, unlockGuild, lockdownState, startRaid, endRaid, raidState, quarantine, unquarantine, isQuarantined, quarantinedList,
  captchaPanel, postCaptchaPanel, captchaChallenge, captchaPick, syncNativeAutomod, protectionStatus, NEWCOMER_ACTIONS,
} from '../modules/protection.js';

const on = (v) => (v ? '🟢 Ligado' : '⚫ Desligado');

const TOGGLES = [
  { value: 'automod', label: 'Filtros de chat', path: ['automod', 'enabled'] },
  { value: 'antiRaid', label: 'Anti-raid', path: ['protection', 'antiRaid', 'enabled'] },
  { value: 'accountAge', label: 'Filtro de contas novas', path: ['protection', 'accountAge', 'enabled'] },
  { value: 'antiNuke', label: 'Anti-nuke', path: ['protection', 'antiNuke', 'enabled'] },
  { value: 'captcha', label: 'Captcha', path: ['protection', 'captcha', 'enabled'] },
];
const getPath = (obj, path) => path.reduce((o, k) => o?.[k], obj);

function statusView(interaction, notice) {
  const s = protectionStatus(interaction.guild);
  const cfg = getGuildConfig(interaction.guildId);
  return v2([
    container(
      [
        text(`## 🔒 Proteção de ${interaction.guild.name}`),
        notice ? text(notice) : null,
        sep(),
        text(
          [
            `**Filtros de chat:** ${on(s.filters)}`,
            `**Anti-raid:** ${on(s.antiRaid)}${s.raid ? ` — 🚨 **RAID ATIVO** até ${ts(s.raid.until, 't')}` : ''}`,
            `**Contas novas:** ${on(s.accountAge)}${s.accountAge ? ` (mín. ${cfg.protection.accountAge.minDays} dias)` : ''}`,
            `**Anti-nuke:** ${on(s.antiNuke)}`,
            `**Captcha:** ${on(s.captcha)}`,
            `**AutoMod nativo:** ${on(s.nativeAutomod)}`,
            `**Lockdown:** ${s.lockdown ? `🔒 ativo desde ${ts(s.lockdown.since)}` : '🔓 não'}`,
            `**Em quarentena:** ${s.quarantined}`,
          ].join('\n'),
        ),
        sep(),
        text('-# Ligue/desligue abaixo — os detalhes de cada proteção ficam na dashboard.'),
        row(
          stringSelect({
            id: `protecao:set:${interaction.user.id}`,
            placeholder: 'Proteções ligadas…',
            min: 0,
            max: TOGGLES.length,
            options: TOGGLES.map((t) => ({ label: t.label, value: t.value, default: !!getPath(cfg, t.path) })),
          }),
        ),
      ],
      { accent: accentFor(interaction.guildId) },
    ),
  ]);
}

export default [
  {
    category: 'protecao',
    level: 'admin',
    isNew: true,
    usage: ['/protecao'],
    data: new SlashCommandBuilder().setName('protecao').setDescription('Painel com o status de todas as proteções (liga/desliga rápido).'),
    async execute(interaction) {
      const view = statusView(interaction);
      return interaction.reply({ ...view, flags: view.flags | 64 });
    },
    async component(interaction, action, [ownerId]) {
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Use `/protecao` para abrir o seu painel.'));
      const chosen = new Set(interaction.values);
      updateGuildConfig(interaction.guildId, (c) => {
        for (const t of TOGGLES) {
          let node = c;
          for (const k of t.path.slice(0, -1)) node = node[k];
          node[t.path.at(-1)] = chosen.has(t.value);
        }
      });
      await sendLog(interaction.guild, 'moderation', { title: '🔒 Proteções alteradas', body: `${interaction.user} ligou: ${[...chosen].join(', ') || 'nenhuma'}` });
      return interaction.update(forEdit(statusView(interaction, '✅ Proteções atualizadas.')));
    },
  },
  {
    category: 'protecao',
    level: 'admin',
    isNew: true,
    usage: ['/lockdown ativar [motivo] [tempo]', '/lockdown desativar'],
    details: 'Tranca todos os canais de texto para @everyone e guarda as permissões para restaurar exatamente como estavam.',
    data: new SlashCommandBuilder()
      .setName('lockdown')
      .setDescription('Tranca ou destranca todos os canais do servidor de uma vez.')
      .addSubcommand((s) =>
        s
          .setName('ativar')
          .setDescription('Tranca o servidor')
          .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(200))
          .addStringOption((o) => o.setName('tempo').setDescription('Destrancar sozinho após (ex.: 30m)').setAutocomplete(true)),
      )
      .addSubcommand((s) => s.setName('desativar').setDescription('Destranca o servidor')),
    autocomplete: (i) => i.respond(durationChoices(i.options.getFocused())),
    async execute(interaction) {
      // erros só para quem usou (antes de responder em público, para não ficar nada no chat)
      if (interaction.options.getSubcommand() === 'desativar') {
        if (!lockdownState(interaction.guildId)) return interaction.reply(failure('O servidor não está trancado.'));
        await interaction.deferReply();
        const r = await unlockGuild(interaction.guild, interaction.user.id); // apaga o aviso "Servidor trancado"
        const msg = await interaction.editReply(forEdit(success(`Servidor destrancado — **${r.count ?? 0}** canais liberados.`, { ephemeral: false })));
        fadeNotice(msg);
        return msg;
      }
      if (lockdownState(interaction.guildId)) return interaction.reply(failure('O servidor já está trancado. Use `/lockdown desativar`.'));
      const raw = interaction.options.getString('tempo');
      const ms = raw ? parseDuration(raw) : 0;
      if (raw && !ms) return interaction.reply(failure('Tempo inválido.'));
      await interaction.deferReply();
      const r = await lockGuild(interaction.guild, interaction.options.getString('motivo') ?? 'Lockdown manual', interaction.user.id, ms ? Math.ceil(ms / 60000) : 0);
      if (r.already) {
        await interaction.deleteReply().catch(() => null);
        return interaction.followUp(failure('O servidor já está trancado. Use `/lockdown desativar`.'));
      }
      const msg = await interaction.editReply(forEdit(card({ title: '🔒 Servidor trancado', body: `**${r.count}** canais trancados para @everyone.${ms ? `\nDestranca ${ts(Date.now() + ms)}.` : ''}`, color: COLORS.warning })));
      rememberNotice(interaction.guildId, NOTICE.lockdown, msg);
      return msg;
    },
  },
  {
    category: 'protecao',
    level: 'admin',
    isNew: true,
    usage: ['/raid status', '/raid ativar [minutos]', '/raid desativar'],
    details: 'O anti-raid liga sozinho quando muita gente entra de uma vez (configurável na dashboard), mas você também pode ligar na mão.',
    data: new SlashCommandBuilder()
      .setName('raid')
      .setDescription('Controle do modo anti-raid.')
      .addSubcommand((s) => s.setName('status').setDescription('Mostra se há um raid em andamento'))
      .addSubcommand((s) =>
        s
          .setName('ativar')
          .setDescription('Ativa o modo anti-raid agora')
          .addIntegerOption((o) => o.setName('minutos').setDescription('Duração').setMinValue(1).setMaxValue(1440)),
      )
      .addSubcommand((s) => s.setName('desativar').setDescription('Encerra o modo anti-raid')),
    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      const cfg = getGuildConfig(interaction.guildId).protection.antiRaid;
      if (sub === 'status') {
        const st = raidState(interaction.guildId);
        return interaction.reply(
          card({
            title: st ? '🚨 Raid em andamento' : '✅ Sem raid',
            body: st
              ? `Desde ${ts(st.since)} • termina ${ts(st.until)}\n**Barrados:** ${st.caught}\n**Ação:** ${NEWCOMER_ACTIONS[st.action]}`
              : `Detecção automática: ${on(cfg.enabled)} (${cfg.joins} entradas em ${cfg.seconds}s → ${NEWCOMER_ACTIONS[cfg.action]})`,
            color: st ? COLORS.danger : COLORS.success,
            ephemeral: true,
          }),
        );
      }
      if (sub === 'desativar') {
        if (!getState(interaction.guildId, 'raid')) return interaction.reply(failure('Não há raid ativo.'));
        await interaction.deferReply();
        const st = await endRaid(interaction.guild, interaction.user.id); // apaga o aviso "Modo anti-raid ativado"
        const msg = await interaction.editReply(forEdit(success(`Modo anti-raid encerrado (${st?.caught ?? 0} barrados).`, { ephemeral: false })));
        fadeNotice(msg);
        return msg;
      }
      await interaction.deferReply();
      await clearNotice(interaction.guild, NOTICE.raid); // ligou de novo: só fica o aviso novo
      const st = await startRaid(interaction.guild, { minutes: interaction.options.getInteger('minutos') ?? cfg.durationMinutes, byId: interaction.user.id, manual: true });
      const msg = await interaction.editReply(forEdit(card({ title: '🚨 Modo anti-raid ativado', body: `Termina ${ts(st.until)}.\n**Novos membros:** ${NEWCOMER_ACTIONS[st.action]}`, color: COLORS.danger })));
      rememberNotice(interaction.guildId, NOTICE.raid, msg);
      return msg;
    },
  },
  {
    category: 'protecao',
    level: 'admin',
    perm: PermissionFlagsBits.BanMembers,
    isNew: true,
    usage: ['/limparraid (minutos)', '/limparraid (minutos) [acao]'],
    details: 'Remove de uma vez todos que entraram nos últimos X minutos (sem cargos além dos automáticos). Pede confirmação.',
    data: new SlashCommandBuilder()
      .setName('limparraid')
      .setDescription('Expulsa ou bane todos que entraram nos últimos minutos.')
      .addIntegerOption((o) => o.setName('minutos').setDescription('Janela de tempo').setRequired(true).setMinValue(1).setMaxValue(120))
      .addStringOption((o) => o.setName('acao').setDescription('O que fazer').addChoices({ name: 'Expulsar', value: 'kick' }, { name: 'Banir', value: 'ban' })),
    async execute(interaction) {
      const minutes = interaction.options.getInteger('minutos', true);
      const action = interaction.options.getString('acao') ?? 'kick';
      await interaction.deferReply({ flags: 64 });
      await interaction.guild.members.fetch().catch(() => null);
      const since = Date.now() - minutes * 60_000;
      const list = interaction.guild.members.cache.filter((m) => !m.user.bot && m.joinedTimestamp >= since && canModerate(interaction.member, m) && botCanModerate(interaction.guild, m));
      if (!list.size) return interaction.editReply(forEdit(failure(`Ninguém entrou nos últimos ${minutes} minutos.`)));
      return interaction.editReply(
        forEdit(
          card({
            title: `⚠️ ${action === 'ban' ? 'Banir' : 'Expulsar'} ${list.size} membro(s)?`,
            body: list.first(30).map((m) => `• ${m} — entrou ${ts(m.joinedTimestamp)}`).join('\n') + (list.size > 30 ? `\n… e mais ${list.size - 30}` : ''),
            color: COLORS.danger,
            buttons: [
              button({ id: `limparraid:go:${interaction.user.id}:${minutes}:${action}`, label: 'Confirmar', emoji: 'bc:ok', style: Style.Danger }),
              button({ id: `limparraid:no:${interaction.user.id}`, label: 'Cancelar', emoji: 'bc:cancel' }),
            ],
          }),
        ),
      );
    },
    async component(interaction, act, [ownerId, minutes, action]) {
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Apenas quem usou o comando pode confirmar.'));
      if (act === 'no') return interaction.update(forEdit(card({ body: 'Cancelado.', color: COLORS.danger })));
      await interaction.update(forEdit(card({ body: '⏳ Limpando…', color: COLORS.warning })));
      const since = Date.now() - Number(minutes) * 60_000;
      const list = interaction.guild.members.cache.filter((m) => !m.user.bot && m.joinedTimestamp >= since && canModerate(interaction.member, m) && botCanModerate(interaction.guild, m));
      let done = 0;
      for (const m of list.values()) {
        const ok = action === 'ban' ? await m.ban({ reason: `Limpeza de raid por ${interaction.user.username}` }).then(() => true, () => false) : await m.kick(`Limpeza de raid por ${interaction.user.username}`).then(() => true, () => false);
        if (ok) done++;
      }
      await sendLog(interaction.guild, 'moderation', { title: '🧹 Limpeza de raid', body: `${interaction.user} ${action === 'ban' ? 'baniu' : 'expulsou'} **${done}** membros que entraram nos últimos ${minutes} min.`, color: COLORS.danger });
      return interaction.editReply(forEdit(success(`${done} membro(s) ${action === 'ban' ? 'banidos' : 'expulsos'}.`)));
    },
  },
  {
    category: 'protecao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    isNew: true,
    usage: ['/scan', '/scan [horas]'],
    details: 'Lista quem entrou recentemente com sinais de conta suspeita: conta nova, sem avatar, nome com muitos números.',
    data: new SlashCommandBuilder()
      .setName('scan')
      .setDescription('Procura contas suspeitas entre os membros que entraram recentemente.')
      .addIntegerOption((o) => o.setName('horas').setDescription('Últimas X horas (padrão 24)').setMinValue(1).setMaxValue(168)),
    async execute(interaction) {
      const hours = interaction.options.getInteger('horas') ?? 24;
      await interaction.deferReply({ flags: 64 });
      await interaction.guild.members.fetch().catch(() => null);
      const since = Date.now() - hours * 3_600_000;
      const rows = interaction.guild.members.cache
        .filter((m) => !m.user.bot && m.joinedTimestamp >= since)
        .map((m) => {
          const flags = [];
          const age = (Date.now() - m.user.createdTimestamp) / 86_400_000;
          if (age < 7) flags.push(`conta de ${Math.floor(age)}d`);
          if (!m.user.avatar) flags.push('sem avatar');
          if (/\d{4,}/.test(m.user.username)) flags.push('nome com números');
          if (m.roles.cache.size <= 1) flags.push('sem cargos');
          return { m, flags };
        })
        .filter((r) => r.flags.length >= 2)
        .sort((a, b) => b.flags.length - a.flags.length);
      return interaction.editReply(
        forEdit(
          card({
            title: `🔎 Scan — últimas ${hours}h`,
            body: rows.length ? rows.slice(0, 25).map(({ m, flags }) => `${flags.length >= 3 ? '🔴' : '🟡'} ${m} — ${flags.join(', ')}`).join('\n') : 'Nenhuma conta suspeita encontrada. ✅',
            footer: `${num(rows.length)} suspeita(s) • use /quarentena ou /limparraid`,
            guildId: interaction.guildId,
          }),
        ),
      );
    },
  },
  {
    category: 'protecao',
    level: 'mod',
    perm: PermissionFlagsBits.ManageChannels,
    isNew: true,
    usage: ['/slowmode (tempo)', '/slowmode 0', '/slowmode (tempo) [canal]'],
    data: new SlashCommandBuilder()
      .setName('slowmode')
      .setDescription('Define o modo lento de um canal (0 desliga).')
      .addStringOption((o) => o.setName('tempo').setDescription('Ex.: 5s, 30s, 2m (máx. 6h) ou 0').setRequired(true))
      .addChannelOption((o) => o.setName('canal').setDescription('Canal (padrão: este)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum)),
    async execute(interaction) {
      const raw = interaction.options.getString('tempo', true).trim();
      const ms = raw === '0' ? 0 : parseDuration(/^\d+$/.test(raw) ? `${raw}s` : raw);
      if (ms === null || ms > 6 * 3_600_000) return interaction.reply(failure('Tempo inválido (de 0 a 6h).'));
      const channel = interaction.options.getChannel('canal') ?? interaction.channel;
      await channel.setRateLimitPerUser(Math.round(ms / 1000), `Slowmode por ${interaction.user.username}`);
      // o aviso anterior deste canal sai; o de "desligado" some sozinho
      await clearNotice(interaction.guild, NOTICE.slowmode(channel.id));
      await interaction.reply(success(ms ? `Modo lento de ${channel} definido para **${formatDuration(ms)}**.` : `Modo lento de ${channel} desligado.`, { ephemeral: false }));
      const msg = await replyMessage(interaction);
      if (ms) rememberNotice(interaction.guildId, NOTICE.slowmode(channel.id), msg);
      else fadeNotice(msg);
      return msg;
    },
  },
  {
    category: 'protecao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    isNew: true,
    usage: ['/quarentena (membro)', '/quarentena (membro) [motivo]'],
    details: 'Tira todos os cargos do membro (guardando para devolver) e aplica o cargo de quarentena, que não fala em nenhum canal.',
    data: new SlashCommandBuilder()
      .setName('quarentena')
      .setDescription('Isola um membro suspeito (tira os cargos e bloqueia o chat).')
      .addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true))
      .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)),
    async execute(interaction) {
      const member = interaction.options.getMember('membro');
      if (!member || member.id === interaction.user.id || !canModerate(interaction.member, member) || !botCanModerate(interaction.guild, member))
        return interaction.reply(failure('Não é possível colocar esse membro em quarentena (hierarquia de cargos).'));
      if (isQuarantined(interaction.guildId, member.id)) return interaction.reply(failure(`${member} já está em quarentena.`));
      await interaction.deferReply();
      const reason = interaction.options.getString('motivo') ?? 'Sem motivo informado';
      const r = await quarantine(member, reason, interaction.user.id);
      if (r.already) {
        await interaction.deleteReply().catch(() => null);
        return interaction.followUp(failure(`${member} já está em quarentena.`));
      }
      await sendLog(interaction.guild, 'moderation', { title: '☣️ Quarentena', body: `**Membro:** ${member}\n**Por:** ${interaction.user}\n**Motivo:** ${reason}\n**Cargos guardados:** ${r.removed}`, color: COLORS.warning });
      const msg = await interaction.editReply(forEdit(card({ title: '☣️ Membro em quarentena', body: `${member} foi isolado(a). ${r.removed} cargo(s) guardado(s) para devolver depois.\n**Motivo:** ${reason}`, color: COLORS.warning })));
      rememberNotice(interaction.guildId, NOTICE.quarantine(member.id), msg);
      return msg;
    },
  },
  {
    category: 'protecao',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    isNew: true,
    usage: ['/removequarentena (membro)', '/removequarentena lista'],
    data: new SlashCommandBuilder()
      .setName('removequarentena')
      .setDescription('Tira um membro da quarentena e devolve os cargos.')
      .addUserOption((o) => o.setName('membro').setDescription('Membro (vazio = ver lista)')),
    async execute(interaction) {
      const member = interaction.options.getMember('membro');
      if (!member) {
        const list = quarantinedList(interaction.guildId);
        return interaction.reply(card({ title: '☣️ Em quarentena', body: list.map((q) => `• <@${q.userId}> — ${q.reason} (${ts(q.since)})`).join('\n') || 'Ninguém em quarentena.', ephemeral: true, guildId: interaction.guildId }));
      }
      if (!isQuarantined(interaction.guildId, member.id)) return interaction.reply(failure(`${member} não está em quarentena.`));
      await interaction.deferReply();
      const r = await unquarantine(member); // apaga o aviso "Membro em quarentena"
      const msg = await interaction.editReply(forEdit(success(`${member} saiu da quarentena — ${r.restored ?? 0} cargo(s) devolvido(s).`, { ephemeral: false })));
      fadeNotice(msg);
      return msg;
    },
  },
  {
    category: 'protecao',
    level: 'admin',
    isNew: true,
    usage: ['/automod sincronizar', '/automod status'],
    details: 'Cria/atualiza regras do AutoMod NATIVO do Discord (bloqueiam a mensagem antes de aparecer): palavrões, spam, menções em massa e palavras da dashboard.',
    data: new SlashCommandBuilder()
      .setName('automod')
      .setDescription('Sincroniza as regras do AutoMod nativo do Discord com a dashboard.')
      .addSubcommand((s) => s.setName('sincronizar').setDescription('Aplica as regras configuradas na dashboard'))
      .addSubcommand((s) => s.setName('status').setDescription('Lista as regras de AutoMod do servidor')),
    async execute(interaction) {
      await interaction.deferReply({ flags: 64 });
      if (interaction.options.getSubcommand() === 'status') {
        const rules = await interaction.guild.autoModerationRules.fetch();
        return interaction.editReply(forEdit(card({ title: '🤖 AutoMod nativo', body: rules.map((r) => `${r.enabled ? '🟢' : '⚫'} **${r.name}**`).join('\n') || 'Nenhuma regra criada.', guildId: interaction.guildId })));
      }
      const results = await syncNativeAutomod(interaction.guild);
      const icon = { criada: '✨', atualizada: '🔄', desativada: '⚫', desligada: '⚫', erro: '❌' };
      return interaction.editReply(
        forEdit(card({ title: '🤖 AutoMod sincronizado', body: results.map((r) => `${icon[r.status]} **${r.rule}** — ${r.status}${r.error ? ` (${r.error})` : ''}`).join('\n'), guildId: interaction.guildId })),
      );
    },
  },
  {
    category: 'protecao',
    level: 'admin',
    isNew: true,
    usage: ['/captcha painel', '/captcha painel [canal]'],
    details: 'Envia o painel de verificação. Quem entra recebe o cargo "não verificado" e precisa clicar no emoji certo para liberar o servidor.',
    data: new SlashCommandBuilder()
      .setName('captcha')
      .setDescription('Envia o painel de verificação por captcha.')
      .addSubcommand((s) =>
        s
          .setName('painel')
          .setDescription('Envia o painel em um canal')
          .addChannelOption((o) => o.setName('canal').setDescription('Canal (padrão: o configurado ou este)').addChannelTypes(ChannelType.GuildText)),
      ),
    async execute(interaction) {
      const cfg = getGuildConfig(interaction.guildId).protection.captcha;
      const channel = interaction.options.getChannel('canal') ?? (cfg.channelId && interaction.guild.channels.cache.get(cfg.channelId)) ?? interaction.channel;
      await postCaptchaPanel(interaction.guild, channel);
      if (!cfg.enabled || !cfg.unverifiedRoleId) return interaction.reply(success(`Painel enviado em ${channel}. ⚠️ Lembre de **ligar o captcha** e escolher o cargo de "não verificado" na dashboard.`));
      return interaction.reply(success(`Painel enviado em ${channel}.`));
    },
    async component(interaction, action, args) {
      const cfg = getGuildConfig(interaction.guildId).protection.captcha;
      if (!cfg.enabled) return interaction.reply(failure('A verificação está desligada neste servidor.'));
      if (action === 'start') {
        if (cfg.unverifiedRoleId && !interaction.member.roles.cache.has(cfg.unverifiedRoleId) && (!cfg.verifiedRoleId || interaction.member.roles.cache.has(cfg.verifiedRoleId)))
          return interaction.reply(success('Você já está verificado(a)!'));
        return interaction.reply(captchaChallenge(interaction.guildId, interaction.user.id));
      }
      if (action === 'pick') {
        const [userId, index] = args;
        if (interaction.user.id !== userId) return interaction.reply(failure('Este desafio não é seu.'));
        return captchaPick(interaction, index);
      }
    },
  },
  {
    category: 'contexto',
    level: 'mod',
    perm: PermissionFlagsBits.ModerateMembers,
    description: 'Coloca o membro em quarentena na hora.',
    data: new ContextMenuCommandBuilder().setName('Quarentena').setType(ApplicationCommandType.User),
    async execute(interaction) {
      const member = interaction.targetMember;
      if (!member || !canModerate(interaction.member, member) || !botCanModerate(interaction.guild, member)) return interaction.reply(failure('Não é possível isolar esse membro.'));
      await interaction.deferReply({ flags: 64 });
      const r = await quarantine(member, `Menu de contexto por ${interaction.user.username}`, interaction.user.id);
      return interaction.editReply(forEdit(r.already ? failure('Já está em quarentena.') : success(`${member} em quarentena. Use \`/removequarentena\` para liberar.`)));
    },
  },
];
