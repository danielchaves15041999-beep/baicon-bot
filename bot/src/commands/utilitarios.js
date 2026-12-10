import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { getGuildConfig, updateGuildConfig, createAnnouncement, listAnnouncements, getAnnouncement, updateAnnouncement } from '../db/database.js';
import {
  card, success, failure, container, text, sep, row, button, v2, forEdit, COLORS, Style, accentFor,
  modal, label, textInput, roleSelect, userSelect, checkbox, readModal,
} from '../lib/ui.js';
import { num, ts, chunk, truncate, fillTemplate, bar } from '../lib/util.js';
import { recordStaffAction } from '../lib/staff.js';
import { sendLog } from '../lib/logger.js';
import { modLimit } from '../lib/moderation.js';

const STATUS = { queued: '🕒 Na fila', running: '📤 Enviando', done: '✅ Concluído', cancelled: '⛔ Cancelado', failed: '❌ Falhou' };

export function announcementLine(a) {
  const done = a.sent + a.failed;
  return `**#${a.id}** ${STATUS[a.status] ?? a.status} — ${truncate(a.title || a.content, 40)}\n-# ${bar(done, a.total || 1, 10)} ${done}/${a.total} • ✅ ${a.sent} • ❌ ${a.failed} • ${ts(a.created_at)}`;
}

function membersRoleView(interaction, role, page) {
  const members = [...role.members.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  const pages = chunk(members, 20);
  const total = Math.max(pages.length, 1);
  page = Math.min(Math.max(page, 0), total - 1);
  const list = (pages[page] ?? []).map((m, i) => `\`${page * 20 + i + 1}.\` ${m} — ${m.user.username}`).join('\n');
  return v2([
    container(
      [
        text(`## 👥 Membros com ${role.name}\n**Total:** ${num(members.length)}`),
        sep(),
        text(list || 'Ninguém tem esse cargo.'),
        total > 1
          ? row(
              button({ id: `membersrole:page:${role.id}:${page - 1}:${interaction.user.id}`, emoji: '⬅️', disabled: page === 0 }),
              button({ id: `membersrole:noop:${role.id}:0`, label: `${page + 1}/${total}`, disabled: true }),
              button({ id: `membersrole:page:${role.id}:${page + 1}:${interaction.user.id}`, emoji: '➡️', disabled: page >= total - 1 }),
            )
          : null,
      ],
      { accent: role.color || accentFor(interaction.guildId) },
    ),
  ]);
}

export default [
  {
    category: 'utilitarios',
    level: 'announcer',
    usage: ['/anunciar criar', '/anunciar status', '/anunciar cancelar (id)'],
    details: 'Envia o anúncio por DM aos membros de um cargo, com fila e progresso em tempo real (também pela dashboard). Use um cargo opt-in para evitar spam.',
    data: new SlashCommandBuilder()
      .setName('anunciar')
      .setDescription('Configure e acompanhe anúncios por DM.')
      .addSubcommand((s) => s.setName('criar').setDescription('Cria um anúncio por DM'))
      .addSubcommand((s) => s.setName('status').setDescription('Mostra o andamento dos anúncios'))
      .addSubcommand((s) =>
        s
          .setName('cancelar')
          .setDescription('Cancela um anúncio na fila')
          .addIntegerOption((o) => o.setName('id').setDescription('ID do anúncio').setRequired(true)),
      ),
    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'criar') {
        return interaction.showModal(
          modal('anunciar:create', 'Novo anúncio por DM', [
            label('Título', textInput({ id: 'title', max: 100, placeholder: 'Ex.: Evento hoje às 20h!' })),
            label('Mensagem', textInput({ id: 'content', paragraph: true, max: 2000, placeholder: 'Escreva o anúncio (markdown permitido)…' })),
            label('Enviar para o cargo', roleSelect({ id: 'role', placeholder: 'Escolha o cargo que receberá', min: 1, max: 1 }), 'Recomendado: um cargo de quem aceitou receber avisos'),
            label('Confirmo que os membros aceitaram receber', checkbox({ id: 'confirm' }), 'Anúncios em massa sem consentimento podem ser considerados spam'),
          ]),
        );
      }
      if (sub === 'cancelar') {
        const a = getAnnouncement(interaction.options.getInteger('id', true));
        if (!a || a.guild_id !== interaction.guildId) return interaction.reply(failure('Anúncio não encontrado.'));
        if (!['queued', 'running'].includes(a.status)) return interaction.reply(failure('Esse anúncio já terminou.'));
        updateAnnouncement(a.id, { status: 'cancelled', finished_at: Date.now() });
        return interaction.reply(success(`Anúncio #${a.id} cancelado.`));
      }
      const list = listAnnouncements(interaction.guildId, 8);
      return interaction.reply(card({ title: '📣 Anúncios por DM', body: list.map(announcementLine).join('\n') || 'Nenhum anúncio ainda.', guildId: interaction.guildId, ephemeral: true }));
    },
    async modal(interaction) {
      const v = readModal(interaction);
      if (!v.confirm) return interaction.reply(failure('Você precisa confirmar que os membros aceitaram receber anúncios.'));
      const roleId = v.role?.[0];
      const role = roleId ? interaction.guild.roles.cache.get(roleId) : null;
      if (!role || role.id === interaction.guild.id) return interaction.reply(failure('Escolha um cargo específico (não @everyone).'));
      const id = createAnnouncement({ guildId: interaction.guildId, authorId: interaction.user.id, title: v.title, content: v.content, roleId: role.id });
      await sendLog(interaction.guild, 'moderation', { title: '📣 Anúncio criado', body: `**#${id}** por ${interaction.user} para ${role}\n**${v.title}**` });
      return interaction.reply(success(`Anúncio **#${id}** entrou na fila para ${role}. Acompanhe com \`/anunciar status\` ou pela dashboard.`));
    },
  },
  {
    category: 'utilitarios',
    usage: ['/cl', '/cl [quantidade]'],
    data: new SlashCommandBuilder()
      .setName('cl')
      .setDescription('Limpe as suas mensagens em um canal.')
      .addIntegerOption((o) => o.setName('quantidade').setDescription('Quantas mensagens suas (padrão 50)').setMinValue(1).setMaxValue(100)),
    async execute(interaction) {
      const amount = interaction.options.getInteger('quantidade') ?? 50;
      await interaction.deferReply({ flags: 64 });
      const msgs = await interaction.channel.messages.fetch({ limit: 100 });
      const mine = msgs.filter((m) => m.author.id === interaction.user.id).first(amount);
      const deleted = await interaction.channel.bulkDelete(mine, true).catch(() => null);
      return interaction.editReply(forEdit(success(`🧹 ${deleted?.size ?? 0} mensagens suas foram apagadas.`)));
    },
  },
  {
    category: 'utilitarios',
    level: 'mod',
    perm: PermissionFlagsBits.ManageMessages,
    usage: ['/clear (quantidade)', '/clear (quantidade) [membro]', '/clear (quantidade) [filtro]', '/clear (quantidade) [contem]'],
    data: new SlashCommandBuilder()
      .setName('clear')
      .setDescription('Limpe as mensagens de um canal.')
      .addIntegerOption((o) => o.setName('quantidade').setDescription('Quantidade (até 1000)').setRequired(true).setMinValue(1).setMaxValue(1000))
      .addUserOption((o) => o.setName('membro').setDescription('Apenas deste membro'))
      .addStringOption((o) =>
        o
          .setName('filtro')
          .setDescription('Filtro')
          .addChoices({ name: 'Bots', value: 'bots' }, { name: 'Humanos', value: 'humans' }, { name: 'Com links', value: 'links' }, { name: 'Com anexos', value: 'files' }, { name: 'Fixadas não', value: 'unpinned' }),
      )
      .addStringOption((o) => o.setName('contem').setDescription('Apenas mensagens que contenham este texto')),
    async execute(interaction) {
      const amount = interaction.options.getInteger('quantidade', true);
      const user = interaction.options.getUser('membro');
      const filter = interaction.options.getString('filtro');
      const contains = interaction.options.getString('contem')?.toLowerCase();
      const max = modLimit(interaction.member, 'clear', 'maxClear');
      if (max && amount > max) return interaction.reply(failure(`Seu cargo pode apagar até **${max}** mensagens por vez.`));
      await interaction.deferReply({ flags: 64 });
      const limit = Date.now() - 14 * 86_400_000 + 60_000;
      let deleted = 0;
      let before;
      for (let i = 0; i < 20 && deleted < amount; i++) {
        const batch = await interaction.channel.messages.fetch({ limit: 100, before }).catch(() => null);
        if (!batch?.size) break;
        before = batch.lastKey();
        const targets = batch
          .filter((m) => m.createdTimestamp > limit && !m.pinned)
          .filter((m) => !user || m.author.id === user.id)
          .filter((m) => filter !== 'bots' || m.author.bot)
          .filter((m) => filter !== 'humans' || !m.author.bot)
          .filter((m) => filter !== 'links' || /https?:\/\//i.test(m.content))
          .filter((m) => filter !== 'files' || m.attachments.size > 0)
          .filter((m) => !contains || m.content.toLowerCase().includes(contains))
          .first(amount - deleted);
        if (targets.length) {
          const res = await interaction.channel.bulkDelete(targets, true).catch(() => null);
          deleted += res?.size ?? 0;
        }
        if (batch.last().createdTimestamp < limit) break;
      }
      await sendLog(interaction.guild, 'messages', { title: '🧹 Limpeza de chat', body: `${interaction.user} apagou **${deleted}** mensagens em ${interaction.channel}.` });
      return interaction.editReply(forEdit(success(`🧹 **${deleted}** mensagens apagadas.${deleted < amount ? '\n-# Mensagens com mais de 14 dias não podem ser apagadas em massa.' : ''}`)));
    },
  },
  {
    category: 'utilitarios',
    level: 'owner',
    usage: ['/featureflag listar', '/featureflag ativar (nome)', '/featureflag desativar (nome)'],
    data: new SlashCommandBuilder()
      .setName('featureflag')
      .setDescription('Gerencie as feature flags deste servidor (apenas desenvolvedores).')
      .addSubcommand((s) => s.setName('listar').setDescription('Lista as flags'))
      .addSubcommand((s) => s.setName('ativar').setDescription('Ativa uma flag').addStringOption((o) => o.setName('nome').setDescription('Nome').setRequired(true).setMaxLength(64)))
      .addSubcommand((s) => s.setName('desativar').setDescription('Desativa uma flag').addStringOption((o) => o.setName('nome').setDescription('Nome').setRequired(true).setMaxLength(64))),
    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'listar') {
        const flags = getGuildConfig(interaction.guildId).featureFlags;
        const lines = Object.entries(flags).map(([k, v]) => `${v ? '🟢' : '🔴'} \`${k}\``);
        return interaction.reply(info(lines.join('\n') || 'Nenhuma flag definida.'));
      }
      const name = interaction.options.getString('nome', true).replace(/[^\w-]/g, '').slice(0, 64);
      updateGuildConfig(interaction.guildId, (c) => {
        c.featureFlags[name] = sub === 'ativar';
      });
      return interaction.reply(success(`Flag \`${name}\` ${sub === 'ativar' ? 'ativada' : 'desativada'}.`));
    },
  },
  {
    category: 'utilitarios',
    usage: ['/membersrole (cargo)'],
    data: new SlashCommandBuilder()
      .setName('membersrole')
      .setDescription('Veja a lista de membros de um cargo.')
      .addRoleOption((o) => o.setName('cargo').setDescription('Cargo').setRequired(true)),
    async execute(interaction) {
      const role = interaction.options.getRole('cargo', true);
      await interaction.deferReply();
      if (interaction.guild.members.cache.size < interaction.guild.memberCount) await interaction.guild.members.fetch().catch(() => null);
      return interaction.editReply(forEdit(membersRoleView(interaction, interaction.guild.roles.cache.get(role.id), 0)));
    },
    async component(interaction, action, [roleId, page, ownerId]) {
      if (action !== 'page') return interaction.deferUpdate();
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Use `/membersrole` para navegar.'));
      const role = interaction.guild.roles.cache.get(roleId);
      if (!role) return interaction.reply(failure('Cargo não existe mais.'));
      return interaction.update(forEdit(membersRoleView(interaction, role, Number(page))));
    },
  },
  {
    category: 'utilitarios',
    module: 'partnership',
    level: 'partnership',
    usage: ['/parceria'],
    details: 'Abre um formulário (modal) com nome, convite, representante (seletor de usuário) e descrição. O modelo da mensagem é editável na dashboard.',
    data: new SlashCommandBuilder().setName('parceria').setDescription('Gerencie parcerias de servidores.'),
    async execute(interaction) {
      const cfg = getGuildConfig(interaction.guildId).partnership;
      if (!cfg.channelId) return interaction.reply(failure('O canal de parcerias não foi configurado na dashboard.'));
      return interaction.showModal(
        modal('parceria:create', 'Nova parceria', [
          label('Nome do servidor', textInput({ id: 'server', max: 80 })),
          label('Convite', textInput({ id: 'invite', max: 120, placeholder: 'https://discord.gg/…' })),
          label('Representante', userSelect({ id: 'rep', placeholder: 'Quem representa o servidor parceiro', min: 1, max: 1 })),
          label('Descrição', textInput({ id: 'desc', paragraph: true, required: false, max: 1500 })),
        ]),
      );
    },
    async modal(interaction) {
      const cfg = getGuildConfig(interaction.guildId).partnership;
      const v = readModal(interaction);
      const invite = v.invite?.trim();
      if (!/^(https?:\/\/)?(www\.)?(discord\.gg|discord\.com\/invite)\/[\w-]+$/i.test(invite ?? '')) return interaction.reply(failure('Convite inválido. Use um link discord.gg/…'));
      const channel = interaction.guild.channels.cache.get(cfg.channelId);
      if (!channel) return interaction.reply(failure('Canal de parcerias não encontrado.'));
      const repId = v.rep?.[0];
      const content = fillTemplate(cfg.template, {
        server: v.server,
        invite: invite.startsWith('http') ? invite : `https://${invite}`,
        representative: repId ? `<@${repId}>` : '—',
        description: v.desc ?? '',
        staff: `<@${interaction.user.id}>`,
      });
      await channel.send({
        ...v2([container([text(content), sep(), text(`-# Parceria fechada por ${interaction.user} • ${ts(Date.now(), 'D')}`)], { accent: accentFor(interaction.guildId) })]),
        allowedMentions: { users: repId ? [repId] : [], roles: cfg.pingRoleId ? [cfg.pingRoleId] : [] },
      });
      if (cfg.pingRoleId) await channel.send({ content: `<@&${cfg.pingRoleId}>`, allowedMentions: { roles: [cfg.pingRoleId] } }).catch(() => null);
      const total = recordStaffAction(interaction.guildId, interaction.user.id, repId, 'partnership', { server: v.server, invite });
      return interaction.reply(success(`Parceria com **${v.server}** publicada em ${channel}! Você já fechou **${num(total)}** parcerias.`));
    },
  },
  {
    category: 'utilitarios',
    isNew: true,
    usage: ['/enquete (pergunta) (opcoes)', '/enquete (pergunta) (opcoes) [duracao] [multipla]'],
    details: 'Cria uma enquete nativa do Discord. Separe as opções com `|` (até 10).',
    data: new SlashCommandBuilder()
      .setName('enquete')
      .setDescription('Cria uma enquete nativa do Discord.')
      .addStringOption((o) => o.setName('pergunta').setDescription('Pergunta').setRequired(true).setMaxLength(300))
      .addStringOption((o) => o.setName('opcoes').setDescription('Opções separadas por | (ex.: Sim | Não | Talvez)').setRequired(true))
      .addIntegerOption((o) => o.setName('duracao').setDescription('Duração em horas (padrão 24)').setMinValue(1).setMaxValue(768))
      .addBooleanOption((o) => o.setName('multipla').setDescription('Permitir várias respostas?')),
    async execute(interaction) {
      const answers = interaction.options
        .getString('opcoes', true)
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);
      if (answers.length < 2) return interaction.reply(failure('Informe pelo menos 2 opções separadas por `|`.'));
      return interaction.reply({
        poll: {
          question: { text: interaction.options.getString('pergunta', true) },
          answers: answers.map((a) => ({ text: a.slice(0, 55) })),
          duration: interaction.options.getInteger('duracao') ?? 24,
          allowMultiselect: interaction.options.getBoolean('multipla') ?? false,
        },
      });
    },
  },
];

function info(body) {
  return card({ body, ephemeral: true });
}

export { STATUS };
