import { SlashCommandBuilder } from 'discord.js';
import { getGuildConfig, getMember, updateMember, leaderboard } from '../db/database.js';
import { card, success, failure, container, text, sep, section, thumb, row, button, stringSelect, v2, forEdit, COLORS, Style, accentFor } from '../lib/ui.js';
import { randInt, formatDuration, ts, num, canManageRole } from '../lib/util.js';
import { money, computePoints } from '../lib/staff.js';
import { sendLog } from '../lib/logger.js';
import { vipDailyBonus, tierEmoji, activeTier } from '../lib/vip.js';
import { emojiText } from '../lib/emojis.js';
import { personalPayload, confirmPayload, buyItem, itemById } from '../modules/shop.js';

const DAY = 86_400_000;

function parseAmount(input, available) {
  const s = String(input).trim().toLowerCase();
  if (['tudo', 'all', 'max', 'total'].includes(s)) return available;
  if (s.endsWith('%')) return Math.floor((available * Math.min(100, parseFloat(s))) / 100);
  const n = parseInt(s.replace(/[.\s]/g, '').replace(/k$/, '000'), 10);
  return Number.isFinite(n) ? n : NaN;
}

const WORK_LINES = [
  'Você fez hora extra e o chefe ficou impressionado.',
  'Fechou um contrato importante hoje!',
  'Trabalhou duro e terminou tudo antes do prazo.',
  'Ajudou um colega e ganhou uma gorjeta.',
  'Seu projeto foi elogiado na reunião.',
];

export default [
  {
    category: 'economia',
    module: 'economy',
    usage: ['/carteira', '/carteira (membro)'],
    data: new SlashCommandBuilder()
      .setName('carteira')
      .setDescription('Utilize para visualizar o total de coins de um usuário.')
      .addUserOption((o) => o.setName('membro').setDescription('Membro')),
    async execute(interaction) {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      const m = getMember(interaction.guildId, user.id);
      const board = leaderboard(interaction.guildId, (d) => d.wallet + d.bank, 1000);
      const pos = board.findIndex((b) => b.userId === user.id) + 1;
      return interaction.reply(
        v2([
          container(
            [
              section(
                [
                  `## 💰 Carteira de ${user.username}`,
                  `**Carteira:** ${money(interaction.guildId, m.wallet)}\n**Banco:** ${money(interaction.guildId, m.bank)}\n**Total:** ${money(interaction.guildId, m.wallet + m.bank)}`,
                ],
                thumb(user.displayAvatarURL({ size: 256 })),
              ),
              sep(),
              text(`-# ${pos ? `#${pos} no ranking do servidor` : 'Fora do ranking'} • Sequência diária: ${m.dailyStreak} 🔥`),
            ],
            { accent: accentFor(interaction.guildId) },
          ),
        ]),
      );
    },
  },
  {
    category: 'economia',
    module: 'economy',
    usage: ['/daily'],
    details: 'Bônus de sequência: cada dia seguido aumenta o prêmio (configurável na dashboard).',
    data: new SlashCommandBuilder().setName('daily').setDescription('Utilize para resgatar seu prêmio diário.'),
    async execute(interaction) {
      const e = getGuildConfig(interaction.guildId).economy;
      const m = getMember(interaction.guildId, interaction.user.id);
      const now = Date.now();
      if (now - m.lastDaily < DAY) return interaction.reply(failure(`Você já resgatou hoje! Volte ${ts(m.lastDaily + DAY)}.`));
      const streak = now - m.lastDaily < 2 * DAY ? m.dailyStreak + 1 : 1;
      const base = randInt(e.dailyMin, e.dailyMax);
      const bonus = Math.floor((base * Math.min(streak - 1, 10) * e.dailyStreakBonus) / 100);
      const vb = vipDailyBonus(interaction.guildId, m);
      const vipExtra = vb ? Math.floor((base * vb.pct) / 100) : 0;
      updateMember(interaction.guildId, interaction.user.id, (d) => {
        d.wallet += base + bonus + vipExtra;
        d.lastDaily = now;
        d.dailyStreak = streak;
      });
      return interaction.reply(
        card({
          title: '🎁 Prêmio diário',
          body:
            `Você ganhou ${money(interaction.guildId, base)}${bonus ? ` + ${money(interaction.guildId, bonus)} de bônus` : ''}!` +
            `${vipExtra ? `\n${tierEmoji(vb.tier)} +${money(interaction.guildId, vipExtra)} do **VIP ${vb.tier.name}** (+${vb.pct}%)` : ''}\n🔥 Sequência: **${streak}** dia(s)`,
          color: COLORS.gold,
          thumbnail: interaction.user.displayAvatarURL(),
        }),
      );
    },
  },
  {
    category: 'economia',
    module: 'economy',
    usage: ['/depositar (quantia)', '/depositar tudo'],
    data: new SlashCommandBuilder()
      .setName('depositar')
      .setDescription('Utilize para depositar seus coins no banco.')
      .addStringOption((o) => o.setName('quantia').setDescription('Quantia, "tudo" ou porcentagem (ex.: 50%)').setRequired(true)),
    async execute(interaction) {
      const m = getMember(interaction.guildId, interaction.user.id);
      const amount = parseAmount(interaction.options.getString('quantia', true), m.wallet);
      if (!amount || amount <= 0) return interaction.reply(failure('Quantia inválida.'));
      if (amount > m.wallet) return interaction.reply(failure(`Você só tem ${money(interaction.guildId, m.wallet)} na carteira.`));
      updateMember(interaction.guildId, interaction.user.id, (d) => {
        d.wallet -= amount;
        d.bank += amount;
      });
      return interaction.reply(success(`Você depositou ${money(interaction.guildId, amount)} no banco. 🏦`, { ephemeral: false }));
    },
  },
  {
    category: 'economia',
    module: 'economy',
    isNew: true,
    usage: ['/sacar (quantia)', '/sacar tudo'],
    data: new SlashCommandBuilder()
      .setName('sacar')
      .setDescription('Saque coins do banco para a carteira.')
      .addStringOption((o) => o.setName('quantia').setDescription('Quantia, "tudo" ou porcentagem').setRequired(true)),
    async execute(interaction) {
      const m = getMember(interaction.guildId, interaction.user.id);
      const amount = parseAmount(interaction.options.getString('quantia', true), m.bank);
      if (!amount || amount <= 0) return interaction.reply(failure('Quantia inválida.'));
      if (amount > m.bank) return interaction.reply(failure(`Você só tem ${money(interaction.guildId, m.bank)} no banco.`));
      updateMember(interaction.guildId, interaction.user.id, (d) => {
        d.bank -= amount;
        d.wallet += amount;
      });
      return interaction.reply(success(`Você sacou ${money(interaction.guildId, amount)}. 💸`, { ephemeral: false }));
    },
  },
  {
    category: 'economia',
    module: 'economy',
    isNew: true,
    usage: ['/transferir (membro) (quantia)'],
    data: new SlashCommandBuilder()
      .setName('transferir')
      .setDescription('Transfira coins da sua carteira para outro membro.')
      .addUserOption((o) => o.setName('membro').setDescription('Quem vai receber').setRequired(true))
      .addIntegerOption((o) => o.setName('quantia').setDescription('Quantia').setRequired(true).setMinValue(1)),
    async execute(interaction) {
      const to = interaction.options.getUser('membro', true);
      const amount = interaction.options.getInteger('quantia', true);
      if (to.bot || to.id === interaction.user.id) return interaction.reply(failure('Destinatário inválido.'));
      const m = getMember(interaction.guildId, interaction.user.id);
      if (amount > m.wallet) return interaction.reply(failure(`Você só tem ${money(interaction.guildId, m.wallet)} na carteira.`));
      return interaction.reply(
        card({
          title: '💸 Confirmar transferência',
          body: `Enviar ${money(interaction.guildId, amount)} para ${to}?`,
          guildId: interaction.guildId,
          buttons: [
            button({ id: `transferir:ok:${interaction.user.id}:${to.id}:${amount}`, label: 'Confirmar', style: Style.Success, emoji: '✅' }),
            button({ id: `transferir:no:${interaction.user.id}`, label: 'Cancelar', emoji: 'bc:cancel', style: Style.Secondary }),
          ],
        }),
      );
    },
    async component(interaction, action, [fromId, toId, amountStr]) {
      if (interaction.user.id !== fromId) return interaction.reply(failure('Apenas quem enviou pode confirmar.'));
      if (action === 'no') return interaction.update(forEdit(card({ body: 'Transferência cancelada.', color: COLORS.danger })));
      const amount = Number(amountStr);
      const ok = updateMember(interaction.guildId, fromId, (d) => {
        if (d.wallet < amount) return false;
        d.wallet -= amount;
        return true;
      });
      if (ok !== true) return interaction.update(forEdit(failure('Saldo insuficiente.')));
      updateMember(interaction.guildId, toId, (d) => {
        d.wallet += amount;
      });
      await sendLog(interaction.guild, 'economy', { title: '💸 Transferência', body: `<@${fromId}> → <@${toId}>: ${money(interaction.guildId, amount)}` });
      return interaction.update(forEdit(card({ title: '✅ Transferência concluída', body: `<@${fromId}> enviou ${money(interaction.guildId, amount)} para <@${toId}>.`, color: COLORS.success, mentions: [toId] })));
    },
  },
  {
    category: 'economia',
    module: 'economy',
    usage: ['/empregos'],
    data: new SlashCommandBuilder().setName('empregos').setDescription('Utilize para visualizar os empregos.'),
    async execute(interaction) {
      return interaction.reply(v2(jobsView(interaction), { ephemeral: false }));
    },
    async component(interaction, action, [ownerId]) {
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Use `/empregos` para escolher o seu emprego.'));
      const e = getGuildConfig(interaction.guildId).economy;
      const job = e.jobs.find((j) => j.id === interaction.values[0]);
      const m = getMember(interaction.guildId, interaction.user.id);
      if (!job) return interaction.reply(failure('Emprego não encontrado.'));
      if (m.works < job.requiredWorks) return interaction.reply(failure(`Você precisa de **${job.requiredWorks}** trabalhos concluídos (tem ${m.works}).`));
      updateMember(interaction.guildId, interaction.user.id, (d) => {
        d.jobId = job.id;
      });
      return interaction.update(forEdit(v2(jobsView(interaction, `✅ Agora você trabalha como **${emojiText(job.emoji)} ${job.name}**! Use \`/trabalhar\`.`))));
    },
  },
  {
    category: 'economia',
    module: 'economy',
    usage: ['/trabalhar'],
    data: new SlashCommandBuilder().setName('trabalhar').setDescription('Utilize para trabalhar e ganhar coins.'),
    async execute(interaction) {
      const e = getGuildConfig(interaction.guildId).economy;
      const m = getMember(interaction.guildId, interaction.user.id);
      const job = e.jobs.find((j) => j.id === m.jobId);
      if (!job) return interaction.reply(failure('Você não tem um emprego! Escolha um em `/empregos`.'));
      const cd = e.workCooldownMinutes * 60_000;
      if (Date.now() - m.lastWork < cd) return interaction.reply(failure(`Você está cansado. Volte a trabalhar ${ts(m.lastWork + cd)}.`));
      const base = randInt(job.salaryMin, job.salaryMax);
      const vt = activeTier(interaction.guildId, interaction.user.id);
      const bonus = vt?.workBonus > 0 ? Math.round((base * vt.workBonus) / 100) : 0;
      const pay = base + bonus;
      updateMember(interaction.guildId, interaction.user.id, (d) => {
        d.wallet += pay;
        d.works += 1;
        d.lastWork = Date.now();
      });
      const next = e.jobs.filter((j) => j.requiredWorks > m.works + 1).sort((a, b) => a.requiredWorks - b.requiredWorks)[0];
      return interaction.reply(
        card({
          title: `${emojiText(job.emoji)} ${job.name}`,
          body: `${WORK_LINES[randInt(0, WORK_LINES.length - 1)]}\nVocê recebeu ${money(interaction.guildId, pay)}.${bonus ? `\n${tierEmoji(vt)} +${money(interaction.guildId, bonus)} do **VIP ${vt.name}** (+${vt.workBonus}%)` : ''}`,
          footer: `Trabalhos: ${m.works + 1}${next ? ` • Próximo emprego: ${next.name} em ${next.requiredWorks - m.works - 1} trabalhos` : ''} • Pausa: ${formatDuration(cd)}`,
          color: COLORS.success,
        }),
      );
    },
  },
  {
    category: 'economia',
    module: 'economy',
    level: 'admin',
    usage: ['/storecoins adicionar (membro) (quantia)', '/storecoins remover (membro) (quantia)', '/storecoins definir (membro) (quantia)'],
    data: new SlashCommandBuilder()
      .setName('storecoins')
      .setDescription('Utilize para gerenciar moedas da loja.')
      .addSubcommand((s) =>
        s.setName('adicionar').setDescription('Adiciona moedas').addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)).addIntegerOption((o) => o.setName('quantia').setDescription('Quantia').setRequired(true).setMinValue(1)),
      )
      .addSubcommand((s) =>
        s.setName('remover').setDescription('Remove moedas').addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)).addIntegerOption((o) => o.setName('quantia').setDescription('Quantia').setRequired(true).setMinValue(1)),
      )
      .addSubcommand((s) =>
        s.setName('definir').setDescription('Define o saldo da carteira').addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)).addIntegerOption((o) => o.setName('quantia').setDescription('Quantia').setRequired(true).setMinValue(0)),
      ),
    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      const user = interaction.options.getUser('membro', true);
      const amount = interaction.options.getInteger('quantia', true);
      const after = updateMember(interaction.guildId, user.id, (d) => {
        if (sub === 'adicionar') d.wallet += amount;
        else if (sub === 'remover') d.wallet = Math.max(0, d.wallet - amount);
        else d.wallet = amount;
        return d.wallet;
      });
      await sendLog(interaction.guild, 'economy', { title: '🏦 Moedas alteradas', body: `<@${interaction.user.id}> usou **${sub}** em <@${user.id}>: ${money(interaction.guildId, amount)}\nNovo saldo: ${money(interaction.guildId, after)}` });
      return interaction.reply(success(`Saldo de ${user} agora é ${money(interaction.guildId, after)}.`, { ephemeral: false }));
    },
  },
  {
    category: 'economia',
    module: 'economy',
    isNew: true,
    usage: ['/loja'],
    details: 'Os itens (cargos à venda) são cadastrados no painel do site, com estoque, prazo, cargo exigido e desconto VIP. A loja também pode ficar fixa num canal e se atualizar sozinha.',
    data: new SlashCommandBuilder().setName('loja').setDescription('Compre cargos e itens com suas moedas.'),
    async execute(interaction) {
      return interaction.reply(personalPayload(interaction.guild, interaction.user.id));
    },
    async component(interaction, action, args) {
      const g = interaction.guildId;
      if (action === 'cancel') return interaction.update(forEdit(card({ body: 'Compra cancelada.', color: COLORS.danger })));
      // 'pick' = menu da loja (painel fixo ou /loja) · 'buy' = mensagens antigas
      if (action === 'pick' || action === 'buy') {
        const item = itemById(g, interaction.values?.[0]);
        if (!item) return interaction.reply(failure('Esse item não existe mais.'));
        return interaction.reply(confirmPayload(interaction.guild, interaction.user.id, item));
      }
      if (action === 'confirm') {
        const r = await buyItem(interaction.guild, interaction.member, args[0]);
        if (r.error) return interaction.update(forEdit(failure(r.error)));
        const wallet = getMember(g, interaction.user.id).wallet;
        return interaction.update(
          forEdit(
            card({
              title: `${emojiText(r.item.emoji, '🛍️')} ${r.item.name}`,
              body: `Compra feita! Você recebeu <@&${r.item.roleId}>${r.expiresAt ? ` até ${ts(r.expiresAt, 'f')}` : ''}.\n**Pago:** ${money(g, r.price)} • **Carteira:** ${money(g, wallet)}`,
              color: COLORS.success,
            }),
          ),
        );
      }
    },
  },  {
    category: 'economia',
    isNew: true,
    usage: ['/rank', '/rank [tipo]'],
    data: new SlashCommandBuilder()
      .setName('rank')
      .setDescription('Veja os rankings do servidor.')
      .addStringOption((o) =>
        o
          .setName('tipo')
          .setDescription('Tipo de ranking')
          .addChoices(
            { name: 'Moedas', value: 'coins' },
            { name: 'Reputação', value: 'rep' },
            { name: 'Tempo em call', value: 'voice' },
            { name: 'Mensagens', value: 'messages' },
            { name: 'Pontos de movimentação', value: 'points' },
          ),
      ),
    async execute(interaction) {
      const type = interaction.options.getString('tipo') ?? 'coins';
      const g = interaction.guildId;
      const scorers = {
        coins: { title: '💰 Mais ricos', fn: (d) => d.wallet + d.bank, fmt: (v) => money(g, v) },
        rep: { title: '⭐ Mais reputação', fn: (d) => d.rep, fmt: (v) => `**${num(v)}** reps` },
        voice: { title: '🎙️ Mais tempo em call', fn: (d) => d.stats.voiceSeconds, fmt: (v) => `**${formatDuration(v * 1000, { short: true })}**` },
        messages: { title: '💬 Mais mensagens', fn: (d) => d.stats.messages, fmt: (v) => `**${num(v)}** msgs` },
        points: { title: '🏆 Movimentação', fn: (d) => computePoints(g, d), fmt: (v) => `**${num(v)}** pts` },
      };
      const s = scorers[type];
      const top = leaderboard(g, s.fn, 10);
      const medals = ['🥇', '🥈', '🥉'];
      const lines = top.map((t, i) => `${medals[i] ?? `\`#${i + 1}\``} <@${t.userId}> — ${s.fmt(t.score)}`);
      return interaction.reply(card({ title: s.title, body: lines.join('\n') || 'Ninguém no ranking ainda.', guildId: g, footer: interaction.guild.name }));
    },
  },
];

function jobsView(interaction, notice) {
  const e = getGuildConfig(interaction.guildId).economy;
  const m = getMember(interaction.guildId, interaction.user.id);
  const lines = e.jobs.map((j) => {
    const unlocked = m.works >= j.requiredWorks;
    const current = m.jobId === j.id ? ' • **atual**' : '';
    return `${unlocked ? emojiText(j.emoji, '💼') : '🔒'} **${j.name}**${current}\n-# ${money(interaction.guildId, j.salaryMin)} a ${money(interaction.guildId, j.salaryMax)} • requer ${j.requiredWorks} trabalhos`;
  });
  return [
    container(
      [
        text(`## 💼 Empregos\nVocê tem **${m.works}** trabalhos concluídos.`),
        notice ? text(notice) : null,
        sep(),
        text(lines.join('\n') || 'Nenhum emprego configurado na dashboard.'),
        e.jobs.length
          ? row(
              stringSelect({
                id: `empregos:pick:${interaction.user.id}`,
                placeholder: 'Escolher emprego…',
                options: e.jobs.map((j) => ({ label: j.name, value: j.id, emoji: j.emoji || undefined, description: `Requer ${j.requiredWorks} trabalhos`, default: m.jobId === j.id })),
              }),
            )
          : null,
      ],
      { accent: accentFor(interaction.guildId) },
    ),
  ];
}
