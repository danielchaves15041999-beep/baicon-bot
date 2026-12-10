import { SlashCommandBuilder, version as djsVersion, ChannelType } from 'discord.js';
import { commands, CATEGORIES, categoryById, slashCommands, visibleIn } from '../lib/registry.js';
import { config, inviteUrl } from '../config.js';
import { db, getGuildConfig } from '../db/database.js';
import { container, text, sep, section, thumb, row, button, stringSelect, v2, forEdit, accentFor, Style, card, failure, info, hexToInt, COLORS } from '../lib/ui.js';
import { formatDuration, num, ts, userAvatar, truncate } from '../lib/util.js';
import { planOf, planSettings, GATED, AREA_LABEL, LIMITS, PERIODS, requiresPlan } from '../lib/plans.js';
import { KeyError, normalizeCode } from '../lib/planKeys.js';
import { accessOf } from '../lib/dashaccess.js';
import { redeemPlanKey } from '../modules/botadmin.js';
import { isBotOwner } from '../lib/botowner.js';
import { shopReady, getOrder, confirmPaid, refuseOrder, money } from '../lib/payments.js';
import { cmdName, currentLang } from '../lib/i18n.js';

// sem plano grátis, "Adicionar" leva para o site (comprar o plano ou ativar a chave primeiro); com plano grátis, convite direto
const addBotButton = (label) =>
  !requiresPlan()
    ? button({ label, url: inviteUrl(), emoji: '➕' })
    : shopReady()
      ? button({ label: 'Comprar plano', url: `${config.dashboardUrl}/planos`, emoji: '🛒' })
      : button({ label: 'Ativar chave', url: `${config.dashboardUrl}/servidores`, emoji: '🔑' });

// ───────── /plano ─────────
const brl = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const priceText = (p) => (!p.price ? 'Grátis' : p.period === 'once' ? `R$ ${brl(p.price)} (único)` : `R$ ${brl(p.price)}/${PERIODS[p.period] ?? 'mês'}`);
const planUrl = (guildId) => `${config.dashboardUrl}/dashboard/${guildId}/plano`;

function planView(guild) {
  const p = planOf(guild.id);
  const s = planSettings();
  const when = p.none ? 'só a parte Geral e os comandos informativos funcionam' : p.assigned ? (p.until ? `vale até ${ts(p.until, 'f')} (${ts(p.until, 'R')})` : 'sem prazo') : 'plano padrão, sem prazo';
  const yes = (on) => (on ? '✅' : '➖');
  const note = p.paused
    ? `\n-# ⏸️ O plano **${p.paused.name}** deste servidor está pausado pela equipe do bot. Enquanto isso, ${p.none ? 'o servidor fica sem plano' : `vale o ${p.name}`}.`
    : p.active === false
      ? '\n-# Este plano foi desligado pela equipe do bot: continua valendo aqui, mas não dá para renovar.'
      : '';
  return v2([
    container(
      [
        text(`## 💎 ${p.none ? 'Este servidor ainda não tem plano' : `Plano ${p.name}`}\n${p.none ? '' : `**${priceText(p)}** • `}${when}${p.description ? `\n${p.description}` : ''}${note}`),
        sep(),
        text(
          [
            ...GATED.map((a) => `${yes(p.areas.includes(a))} ${AREA_LABEL[a]}`),
            `${yes(p.appearance)} Perfil do bot por servidor`,
            ...Object.entries(LIMITS).map(([k, l]) => `▫️ ${l.label}: **${p.limits?.[k] ?? l.def}**`),
          ].join('\n'),
        ),
        sep(),
        text(`-# ${shopReady() ? 'Compre pelo site (Pix ou cartão) ou ative uma chave com' : 'Tem uma chave de plano? Use'} \`/plano ativar\`.${s.contactText ? ` ${s.contactText}` : ''}`),
        row(
          shopReady() ? button({ label: p.assigned ? 'Renovar ou mudar' : 'Comprar plano', url: planUrl(guild.id), emoji: '🛒', style: Style.Primary }) : null,
          button({ label: 'Ver no painel', url: planUrl(guild.id), emoji: '🧭' }),
          button({ label: 'Todos os planos', url: `${config.dashboardUrl}/planos` }),
          s.contactUrl ? button({ label: 'Falar sobre o plano', url: s.contactUrl }) : null,
        ),
      ],
      { accent: hexToInt(p.color) },
    ),
  ]);
}

/** Ativa a chave e devolve a resposta pronta (sucesso, pedido de confirmação ou erro). */
function activate(interaction, code, confirm) {
  const { guild, user } = interaction;
  const access = accessOf(guild, user.id);
  if (!access || (access.role !== 'owner' && access.areas.length))
    return failure('Só o dono do servidor (ou quem tem acesso a tudo no painel) ativa chaves de plano.');
  let res;
  try {
    res = redeemPlanKey(guild, user, code, confirm);
  } catch (err) {
    if (err instanceof KeyError) return failure(err.message);
    throw err;
  }
  if (res.needConfirm) {
    const { current: cur, next } = res;
    return card({
      title: '⚠️ Trocar de plano?',
      body: `Este servidor está no plano **${cur.name}** ${cur.until ? `até ${ts(cur.until, 'f')}` : 'sem prazo'}.\nEssa chave ativa o plano **${next.name}** ${next.days ? `por **${next.days} dias**` : '**sem prazo**'} e o plano ${cur.name} acaba na hora. Os dias que faltam dele não passam para o novo.`,
      color: COLORS.warning,
      ephemeral: true,
      buttons: [
        button({ id: `plano:troca:${user.id}:${normalizeCode(code)}`, label: `Trocar para ${next.name}`, style: Style.Primary }),
        button({ id: `plano:cancela:${user.id}`, label: 'Cancelar' }),
      ],
    });
  }
  const p = res.plan;
  return card({
    title: `🔑 Plano ${p.name} ativado`,
    body: p.until
      ? `${res.extended ? `Os **${res.days} dias** da chave foram somados ao plano.` : `Vale por **${res.days} dias**.`}\nAgora vai até ${ts(p.until, 'f')} (${ts(p.until, 'R')}).`
      : 'Vale **sem prazo**.',
    color: hexToInt(p.color),
    ephemeral: true,
    buttons: [button({ label: 'Ver o plano', url: planUrl(guild.id), emoji: '🧭' })],
  });
}

function helpHome(interaction) {
  const accent = accentFor(interaction.guildId);
  const client = interaction.client;
  const total = slashCommands(interaction.guildId).length;
  const disabled = interaction.guildId ? getGuildConfig(interaction.guildId).commands.disabled.length : 0;
  return [
    container(
      [
        section(
          [
            `## Olá, eu sou ${config.botName}! 👋`,
            `Tenho **${total} comandos** para moderação, staff, VIP, economia e muito mais.\nTudo é configurável pela **dashboard**. ${planOf(interaction.guildId).none ? 'Este servidor ainda **não tem plano**' : `Este servidor está no plano **${planOf(interaction.guildId).name}**`} (\`/plano ver\`).`,
          ],
          thumb(client.user.displayAvatarURL({ size: 256 })),
        ),
        sep(),
        text(
          CATEGORIES.filter((c) => c.id !== 'contexto')
            .map((c) => `${c.emoji} **${c.name}** — ${slashCommands(interaction.guildId).filter((x) => x.category === c.id).length} comandos`)
            .join('\n'),
        ),
        sep(),
        text(`-# Escolha uma categoria abaixo • Use \`/ajuda comando:<nome>\` para detalhes${disabled ? ` • ${disabled} desativado(s) aqui` : ''}`),
        row(categorySelect(interaction.user.id)),
      ],
      { accent },
    ),
    row(
      button({ label: 'Dashboard', url: config.dashboardUrl, emoji: '🧭' }),
      addBotButton('Adicionar bot'),
      config.supportUrl ? button({ label: 'Suporte', url: config.supportUrl, emoji: '🛟' }) : null,
    ),
  ];
}

const categorySelect = (userId, current) =>
  stringSelect({
    id: `ajuda:cat:${userId}`,
    placeholder: 'Selecione uma categoria…',
    options: [
      { label: 'Início', value: 'home', emoji: '🏠', default: !current },
      ...CATEGORIES.map((c) => ({ label: c.name, value: c.id, emoji: c.emoji, description: truncate(c.description, 100), default: current === c.id })),
    ],
  });

function helpCategory(interaction, catId) {
  const cat = categoryById(catId);
  const list = [...commands.values()].filter((c) => c.category === catId && visibleIn(c, interaction.guildId)).sort((a, b) => a.data.name.localeCompare(b.data.name));
  const disabled = interaction.guildId ? getGuildConfig(interaction.guildId).commands.disabled : [];
  const lines = list.map((c) => {
    const name = c.category === 'contexto' ? `🖱️ ${c.data.name}` : `\`/${c.data.name}\``;
    const off = disabled.includes(c.data.name) ? ' ~~desativado~~' : '';
    return `${name}${c.isNew ? ' `NOVO`' : ''}${off}\n-# ${c.description ?? c.data.description}`;
  });
  const pages = [];
  let buf = '';
  for (const l of lines) {
    if ((buf + l).length > 3500) {
      pages.push(buf);
      buf = '';
    }
    buf += l + '\n';
  }
  if (buf) pages.push(buf);
  return [
    container(
      [
        text(`## ${cat.emoji} ${cat.name}\n${cat.description}`),
        sep(),
        ...pages.map((p) => text(p)),
        sep(),
        row(categorySelect(interaction.user.id, catId)),
      ],
      { accent: accentFor(interaction.guildId) },
    ),
  ];
}

function helpCommand(interaction, cmd) {
  const cat = categoryById(cmd.category);
  return [
    container(
      [
        text(`## \`/${cmd.data.name}\`${cmd.isNew ? ' `NOVO`' : ''}\n${cmd.data.description}`),
        sep(),
        text(`**Categoria:** ${cat?.emoji} ${cat?.name}\n**Acesso:** ${cmd.level ?? 'everyone'}`),
        cmd.usage?.length ? text(`**Exemplos:**\n${cmd.usage.map((u) => `\`${u}\``).join('\n')}`) : null,
        cmd.details ? text(cmd.details) : null,
      ],
      { accent: accentFor(interaction.guildId) },
    ),
  ];
}

export default [
  {
    category: 'informativo',
    usage: ['/ajuda', '/ajuda [comando]'],
    data: new SlashCommandBuilder()
      .setName('ajuda')
      .setDescription('Utilize para visualizar as informações referente aos meus comandos.')
      .addStringOption((o) => o.setName('comando').setDescription('Nome de um comando').setAutocomplete(true)),
    async execute(interaction) {
      const name = interaction.options.getString('comando');
      if (name) {
        // aceita o nome original ou o nome no idioma do servidor ("aboutme" → sobremim)
        const typed = name.replace(/^\//, '').trim().toLowerCase();
        const lang = currentLang({ personal: true });
        const found = commands.get(typed) ?? slashCommands(interaction.guildId).find((c) => cmdName(c.data.name, lang) === typed);
        const cmd = found && visibleIn(found, interaction.guildId) ? found : null;
        if (!cmd) return interaction.reply(v2([container([text(`❌ Comando \`${name}\` não encontrado.`)])], { ephemeral: true }));
        return interaction.reply(v2(helpCommand(interaction, cmd), { ephemeral: true }));
      }
      return interaction.reply(v2(helpHome(interaction)));
    },
    async autocomplete(interaction) {
      const q = interaction.options.getFocused().replace(/^\//, '').toLowerCase();
      const lang = currentLang({ personal: true });
      const list = slashCommands(interaction.guildId)
        .filter((c) => c.data.name.includes(q) || cmdName(c.data.name, lang).includes(q))
        .slice(0, 25)
        .map((c) => ({ name: `/${c.data.name} — ${truncate(c.data.description, 80)}`, value: c.data.name }));
      return interaction.respond(list);
    },
    async component(interaction, action, [ownerId]) {
      if (action !== 'cat') return;
      if (interaction.user.id !== ownerId)
        return interaction.reply(v2([container([text('Use `/ajuda` para abrir o seu próprio menu.')])], { ephemeral: true }));
      const value = interaction.values[0];
      const comps = value === 'home' ? helpHome(interaction) : helpCategory(interaction, value);
      return interaction.update(forEdit(v2(comps)));
    },
  },
  {
    category: 'informativo',
    isNew: true,
    usage: ['/plano ver', '/plano ativar <chave>'],
    description: 'Mostra o plano do servidor e ativa chaves de plano.',
    data: new SlashCommandBuilder()
      .setName('plano')
      .setDescription('Veja o plano deste servidor ou ative uma chave de plano.')
      .addSubcommand((s) => s.setName('ver').setDescription('Mostra o plano do servidor, até quando vale e o que ele libera.'))
      .addSubcommand((s) =>
        s
          .setName('ativar')
          .setDescription('Ativa uma chave de plano neste servidor.')
          .addStringOption((o) => o.setName('chave').setDescription('A chave, no formato XXXX-XXXX-XXXX-XXXX').setRequired(true).setMinLength(16).setMaxLength(24)),
      ),
    async execute(interaction) {
      if (interaction.options.getSubcommand() === 'ver') return interaction.reply(planView(interaction.guild));
      return interaction.reply(activate(interaction, interaction.options.getString('chave', true), false));
    },
    async component(interaction, action, [ownerId, code]) {
      // Pix direto: o dono do bot confere no banco e libera (ou recusa) pelo privado
      if (action === 'payok' || action === 'payno') {
        if (!isBotOwner(interaction.user.id)) return interaction.reply(failure('Só o dono do bot confirma pagamentos.'));
        const o = getOrder(ownerId);
        if (!o) return interaction.reply(failure('Pedido não encontrado.'));
        if (!['pending', 'review', 'expired'].includes(o.status))
          return interaction.update(forEdit(info(`Esse pedido já foi resolvido (${{ paid: 'pago', canceled: 'cancelado', refused: 'recusado', error: 'com problema' }[o.status] ?? o.status}).`)));
        if (action === 'payno') {
          refuseOrder(o.id, interaction.user.id);
          return interaction.update(forEdit(card({ title: '❌ Pix recusado', body: `Pedido \`${o.id}\` de **${o.guildName}** (${money(o.price)}). Avisei a pessoa no privado.`, color: COLORS.danger })));
        }
        const done = confirmPaid(o.id, { by: interaction.user.id });
        if (done.status !== 'paid') return interaction.update(forEdit(failure(done.error ?? 'Não deu para liberar o plano.')));
        const p = planOf(o.guildId);
        return interaction.update(forEdit(card({ title: '✅ Plano liberado', body: `**${o.planName}** em **${o.guildName}** ${p.until ? `até ${ts(p.until, 'f')}` : 'sem prazo'}.\n-# Pedido \`${o.id}\` • ${money(o.price)}`, color: COLORS.success })));
      }
      if (interaction.user.id !== ownerId) return interaction.reply(failure('Esse botão não é seu.'));
      if (action === 'cancela') return interaction.update(forEdit(info('Nada mudou. A chave não foi usada.')));
      if (action === 'troca') return interaction.update(forEdit(activate(interaction, code, true)));
    },
  },
  {
    category: 'informativo',
    usage: ['/botinfo'],
    data: new SlashCommandBuilder().setName('botinfo').setDescription('Utilize para visualizar as informações do bot.'),
    async execute(interaction) {
      const c = interaction.client;
      const users = c.guilds.cache.reduce((a, g) => a + (g.memberCount || 0), 0);
      const mem = process.memoryUsage().rss / 1024 / 1024;
      return interaction.reply(
        v2([
          container(
            [
              section(
                [`## ${config.botName}`, `Versão **${config.version}** • Plano deste servidor: **${planOf(interaction.guildId).none ? 'nenhum' : planOf(interaction.guildId).name}**`],
                thumb(c.user.displayAvatarURL({ size: 256 })),
              ),
              sep(),
              text(
                [
                  `🖥️ **Servidores:** ${num(c.guilds.cache.size)}`,
                  `👥 **Usuários:** ${num(users)}`,
                  `⌨️ **Comandos:** ${commands.size}`,
                  `📡 **Latência:** ${c.ws.ping} ms`,
                  `⏱️ **Online há:** ${formatDuration(c.uptime)}`,
                  `🧠 **Memória:** ${mem.toFixed(1)} MB`,
                  `🧩 **Node.js:** ${process.version} • **discord.js:** v${djsVersion}`,
                ].join('\n'),
              ),
              sep(),
              text('-# Feito com Components V2, modais com upload/checkbox e status de canal de voz.'),
            ],
            { accent: accentFor(interaction.guildId) },
          ),
          row(button({ label: 'Dashboard', url: config.dashboardUrl, emoji: '🧭' }), addBotButton('Adicionar')),
        ]),
      );
    },
  },
  {
    category: 'informativo',
    usage: ['/ping'],
    data: new SlashCommandBuilder().setName('ping').setDescription('Utilize para visualizar a latência do bot.'),
    async execute(interaction) {
      const t0 = performance.now();
      db.prepare('SELECT 1').get();
      const dbMs = (performance.now() - t0).toFixed(2);
      const api = Math.max(0, Date.now() - interaction.createdTimestamp);
      return interaction.reply(
        v2([
          container(
            [text(`## 🏓 Pong!\n📡 **Gateway:** ${interaction.client.ws.ping} ms\n⚡ **Resposta:** ${api} ms\n🗄️ **Banco de dados:** ${dbMs} ms`)],
            { accent: accentFor(interaction.guildId) },
          ),
        ]),
      );
    },
  },
  {
    category: 'informativo',
    isNew: true,
    usage: ['/serverinfo'],
    data: new SlashCommandBuilder().setName('serverinfo').setDescription('Mostra informações sobre este servidor.'),
    async execute(interaction) {
      const g = interaction.guild;
      const channels = g.channels.cache;
      const text_ = channels.filter((c) => c.type === ChannelType.GuildText).size;
      const voice = channels.filter((c) => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice).size;
      return interaction.reply(
        v2([
          container(
            [
              section(
                [`## ${g.name}`, `🆔 \`${g.id}\`\n👑 **Dono:** <@${g.ownerId}>\n📅 **Criado:** ${ts(g.createdTimestamp, 'D')} (${ts(g.createdTimestamp)})`],
                thumb(g.iconURL({ size: 256 }) ?? interaction.client.user.displayAvatarURL()),
              ),
              sep(),
              text(
                `👥 **Membros:** ${num(g.memberCount)}\n💬 **Canais:** ${text_} texto • ${voice} voz\n🏷️ **Cargos:** ${g.roles.cache.size}\n🚀 **Boosts:** ${g.premiumSubscriptionCount ?? 0} (nível ${g.premiumTier})\n😀 **Emojis:** ${g.emojis.cache.size}`,
              ),
              g.bannerURL() ? { type: 12, items: [{ media: { url: g.bannerURL({ size: 1024 }) } }] } : null,
            ],
            { accent: accentFor(g.id) },
          ),
        ]),
      );
    },
  },
  {
    category: 'informativo',
    isNew: true,
    usage: ['/userinfo', '/userinfo [membro]'],
    data: new SlashCommandBuilder()
      .setName('userinfo')
      .setDescription('Mostra informações sobre um usuário.')
      .addUserOption((o) => o.setName('membro').setDescription('Membro')),
    async execute(interaction) {
      const user = await (interaction.options.getUser('membro') ?? interaction.user).fetch(true).catch(() => interaction.user);
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      const roles = member?.roles.cache.filter((r) => r.id !== interaction.guild.id).sort((a, b) => b.position - a.position);
      const tag = user.primaryGuild?.tag ? `\n🏷️ **Tag de servidor:** \`${user.primaryGuild.tag}\`` : '';
      return interaction.reply(
        v2([
          container(
            [
              section(
                [
                  `## ${user.globalName ?? user.username}`,
                  `@${user.username} • \`${user.id}\`${user.bot ? ' • 🤖 Bot' : ''}${tag}\n📅 **Conta criada:** ${ts(user.createdTimestamp, 'D')} (${ts(user.createdTimestamp)})` +
                    (member ? `\n📥 **Entrou:** ${ts(member.joinedTimestamp, 'D')} (${ts(member.joinedTimestamp)})` : ''),
                ],
                thumb(userAvatar(user)),
              ),
              roles?.size ? sep() : null,
              roles?.size ? text(`**Cargos (${roles.size}):** ${truncate(roles.map((r) => `<@&${r.id}>`).join(' '), 3000)}`) : null,
            ],
            { accent: user.accentColor ?? accentFor(interaction.guildId) },
          ),
        ]),
      );
    },
  },
];
