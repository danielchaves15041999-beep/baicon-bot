import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { getGuildConfig, getMember, updateMember, getState, setState } from '../db/database.js';
import {
  card, success, failure, container, text, sep, section, thumb, gallery, row, button, v2, forEdit, COLORS, Style, accentFor,
  modal, label, textInput, fileUpload, checkbox, stringSelect, readModal,
} from '../lib/ui.js';
import { formatDuration, num, ts, truncate, isAdmin } from '../lib/util.js';
import { money, computePoints } from '../lib/staff.js';
import { tellModal, postTell, startReply, postReply, reportTell, viewComments } from '../modules/tellonym.js';
import { isVipActive, tierOf, tierEmoji, activeTier } from '../lib/vip.js';
import { familyLine } from '../lib/family.js';
import { E, emojiText } from '../lib/emojis.js';
import { SOCIALS, socialEntries, socialsModal, readSocials } from '../lib/socials.js';


export async function avatarView(interaction, user, mode) {
  const full = await interaction.client.users.fetch(user.id, { force: true }).catch(() => user);
  const member = interaction.guild ? await interaction.guild.members.fetch(user.id).catch(() => null) : null;
  const urls = {
    global: full.displayAvatarURL({ size: 4096 }),
    server: member?.avatar ? member.displayAvatarURL({ size: 4096 }) : null,
    banner: full.bannerURL({ size: 4096 }) ?? null,
  };
  const current = urls[mode] ?? urls.global;
  const btn = (m, lbl, emoji) =>
    button({ id: `avatar:${m}:${interaction.user.id}:${user.id}`, label: lbl, emoji, style: m === mode ? Style.Primary : Style.Secondary, disabled: !urls[m] });
  // frase inteira (não "Avatar" + " de nome") para o tradutor reconhecer
  const title = mode === 'banner' ? `Banner de ${user.username}` : `Avatar de ${user.username}`;
  return v2([
    container(
      [
        text(`## 🖼️ ${title}`),
        gallery(current),
        row(btn('global', 'Avatar global', '🌐'), btn('server', 'Avatar do servidor', '🏠'), btn('banner', 'Banner', '🎏'), button({ label: 'Abrir original', url: current })),
      ],
      { accent: full.accentColor ?? accentFor(interaction.guildId) },
    ),
  ]);
}

export function profileView(interaction, user) {
  const g = interaction.guildId;
  const m = getMember(g, user.id);
  const vipTier = isVipActive(m) ? tierOf(g, m.vip) : null;
  const vip = vipTier ? `${tierEmoji(vipTier)} VIP ${vipTier.name} até ${ts(m.vip.expiresAt, 'D')}` : null;
  const lady = m.firstLadyOf ? `${E.crown} Primeira dama de <@${m.firstLadyOf}>` : null;
  const job = getGuildConfig(g).economy.jobs.find((j) => j.id === m.jobId);
  const socials = socialEntries(m.socials)
    .map(([k, v]) => `[${SOCIALS[k].emoji} ${SOCIALS[k].name}](${SOCIALS[k].url(v)})`)
    .join(' • ');
  const blocks = [
    section(
      [
        `## ${user.globalName ?? user.username}`,
        m.about ? `> ${truncate(m.about, 300).replace(/\n/g, '\n> ')}` : '-# Sem "sobre mim" — use `/sobremim`.',
        [vip, lady].filter(Boolean).join('\n') || null,
      ].filter(Boolean),
      thumb(user.displayAvatarURL({ size: 256 })),
    ),
    sep(),
    text(
      [
        // emojis do pacote (E.*): o servidor troca qualquer um no painel → Emojis
        `${money(g, m.wallet + m.bank)}${job ? ` • ${emojiText(job.emoji)} ${job.name}` : ''}`,
        `${E.rep} **${num(m.rep)}** reputações`,
        `${E.voice} **${formatDuration(m.stats.voiceSeconds * 1000, { short: true })}** em call • ${E.chat} **${num(m.stats.messages)}** mensagens`,
        familyLine(g, user.id),
        m.stats.movStartedAt ? `${E.points} **${num(computePoints(g, m))}** pontos de movimentação` : null,
        socials ? `${E.link} ${socials}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
    ),
  ];
  const own = interaction.user.id === user.id;
  blocks.push(
    row(
      button({ id: `perfil:rep:${user.id}`, label: 'Dar reputação', emoji: 'bc:rep', disabled: own }),
      button({ id: `perfil:avatar:${user.id}`, label: 'Avatar', emoji: 'bc:avatar' }),
      own ? button({ id: `sobremim:edit:${user.id}`, label: 'Editar sobre mim', emoji: 'bc:edit' }) : null,
    ),
  );
  return v2([container(blocks, { accent: accentFor(g) })]);
}

function giveRep(interaction, targetId) {
  const g = interaction.guildId;
  if (targetId === interaction.user.id) return failure('Você não pode dar reputação para si mesmo.');
  // nível VIP pode ter uma espera menor (repCooldownHours > 0)
  const vipHours = Number(activeTier(g, interaction.user.id)?.repCooldownHours) || 0;
  const cd = (vipHours > 0 ? vipHours : getGuildConfig(g).social.repCooldownHours) * 3_600_000;
  const me = getMember(g, interaction.user.id);
  if (Date.now() - me.lastRep < cd) return failure(`Você poderá dar outra reputação ${ts(me.lastRep + cd)}.`);
  updateMember(g, interaction.user.id, (d) => {
    d.lastRep = Date.now();
  });
  const total = updateMember(g, targetId, (d) => {
    d.rep += 1;
    return d.rep;
  });
  return card({ title: '⭐ Reputação enviada', body: `${interaction.user} deu uma reputação para <@${targetId}>!\nAgora tem **${num(total)}** reps.`, color: COLORS.gold, mentions: [targetId] });
}

const aboutModal = (current) =>
  modal('sobremim:save', 'Sobre mim', [
    { type: 10, content: 'Conte um pouco sobre você. Isso aparece no seu `/perfil`.' },
    label('Sobre mim', textInput({ id: 'about', paragraph: true, max: 300, value: current ?? undefined, placeholder: 'Gosto de jogos, música…', required: false })),
  ]);

export default [
  {
    category: 'social',
    usage: ['/avatar', '/avatar (membro)'],
    data: new SlashCommandBuilder()
      .setName('avatar')
      .setDescription('Utilize para visualizar o avatar de um membro.')
      .addUserOption((o) => o.setName('membro').setDescription('Membro')),
    async execute(interaction) {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      return interaction.reply(await avatarView(interaction, user, 'global'));
    },
    async component(interaction, mode, [ownerId, userId]) {
      const user = await interaction.client.users.fetch(userId);
      const view = await avatarView(interaction, user, mode);
      // quem não abriu o painel recebe uma cópia só para si
      if (interaction.user.id !== ownerId) return interaction.reply({ ...view, flags: view.flags | MessageFlags.Ephemeral });
      return interaction.update(forEdit(view));
    },
  },
  {
    category: 'social',
    usage: ['/perfil', '/perfil (membro)'],
    data: new SlashCommandBuilder()
      .setName('perfil')
      .setDescription('Utilize para visualizar o seu perfil ou de algum membro.')
      .addUserOption((o) => o.setName('membro').setDescription('Membro')),
    async execute(interaction) {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      if (user.bot) return interaction.reply(failure('Bots não têm perfil.'));
      return interaction.reply(profileView(interaction, user));
    },
    async component(interaction, action, [userId]) {
      if (action === 'rep') return interaction.reply(giveRep(interaction, userId));
      if (action === 'avatar') {
        const user = await interaction.client.users.fetch(userId);
        const view = await avatarView(interaction, user, 'global');
        return interaction.reply({ ...view, flags: view.flags | MessageFlags.Ephemeral });
      }
    },
  },
  {
    category: 'social',
    usage: ['/rep (membro)'],
    data: new SlashCommandBuilder()
      .setName('rep')
      .setDescription('Utilize para dar reputação a algum membro.')
      .addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)),
    async execute(interaction) {
      const user = interaction.options.getUser('membro', true);
      if (user.bot) return interaction.reply(failure('Bots não recebem reputação.'));
      return interaction.reply(giveRep(interaction, user.id));
    },
  },
  {
    category: 'social',
    usage: ['/sobremim'],
    details: 'Abre um modal para escrever o seu "sobre mim" (até 300 caracteres).',
    data: new SlashCommandBuilder().setName('sobremim').setDescription('Defina o texto "sobre mim" do seu perfil.'),
    async execute(interaction) {
      return interaction.showModal(aboutModal(getMember(interaction.guildId, interaction.user.id).about));
    },
    async component(interaction, action, [userId]) {
      if (interaction.user.id !== userId) return interaction.reply(failure('Você só pode editar o seu próprio perfil.'));
      return interaction.showModal(aboutModal(getMember(interaction.guildId, interaction.user.id).about));
    },
    async modal(interaction) {
      const { about } = readModal(interaction);
      updateMember(interaction.guildId, interaction.user.id, (d) => {
        d.about = about?.trim() ? about.trim().slice(0, 300) : null;
      });
      return interaction.reply(success(about?.trim() ? 'Seu "sobre mim" foi atualizado! Veja em `/perfil`.' : 'Seu "sobre mim" foi removido.'));
    },
  },
  {
    category: 'social',
    module: 'social.tellonym',
    usage: ['/tellonym', '/tellonym (membro)'],
    details: 'Publica um cartão no estilo do app Tellonym (imagem), com banner opcional, botões Ver comentários e Responder (as respostas viram cartões que cada um vê só para si, sem tópico) e denúncia para a moderação. Tema, banner, canal e quem pode responder ficam no painel.',
    data: new SlashCommandBuilder()
      .setName('tellonym')
      .setDescription('Envie uma mensagem (anônima ou não) no canal de tellonym.')
      .addUserOption((o) => o.setName('membro').setDescription('Para quem é a mensagem')),
    async execute(interaction) {
      const cfg = getGuildConfig(interaction.guildId).social.tellonym;
      if (!cfg.channelId) return interaction.reply(failure('O canal de tellonym ainda não foi configurado no painel.'));
      const user = interaction.options.getUser('membro');
      if (user?.bot) return interaction.reply(failure('Escolha um membro de verdade.'));
      if (user?.id === interaction.user.id) return interaction.reply(failure('Mandar tellonym para você mesmo não vale. 😅'));
      return interaction.showModal(tellModal(interaction.guildId, user));
    },
    async component(interaction, action) {
      const cfg = getGuildConfig(interaction.guildId).social.tellonym;
      if (!cfg.enabled) return interaction.reply(failure('O tellonym está desligado neste servidor.'));
      if (action === 'new') return interaction.showModal(tellModal(interaction.guildId, null)); // posts antigos
      if (action === 'view') return viewComments(interaction);
      if (action === 'reply') return startReply(interaction);
      if (action === 'report') return reportTell(interaction);
    },
    async modal(interaction, action, [arg]) {
      const cfg = getGuildConfig(interaction.guildId).social.tellonym;
      const v = readModal(interaction);
      const msg = String(v.msg ?? '').trim();
      if (!msg) return interaction.reply(failure('Escreva alguma coisa.'));
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        if (action === 'replysend') {
          const total = await postReply(interaction, arg, msg);
          return interaction.editReply(forEdit(success(`Resposta enviada! Ela aparece em **Ver comentários** (${total} no total).`)));
        }
        const targetId = arg ?? v.to?.[0];
        const target = targetId ? await interaction.client.users.fetch(targetId).catch(() => null) : null;
        if (!target || target.bot) return interaction.editReply(forEdit(failure('Escolha um membro de verdade.')));
        if (target.id === interaction.user.id) return interaction.editReply(forEdit(failure('Mandar tellonym para você mesmo não vale. 😅')));
        const sent = await postTell(interaction.guild, { author: interaction.user, target, msg, anonymous: cfg.allowAnonymous && v.anon !== false });
        return interaction.editReply(forEdit(success(`Tellonym enviado! [Ver mensagem](${sent.url})`)));
      } catch (err) {
        return interaction.editReply(forEdit(failure(err.message)));
      }
    },
  },
  {
    category: 'social',
    module: 'instagram.influencer', // configurado no painel → Instagram (seção Influencer)
    usage: ['/influencer postar', '/influencer redes'],
    details: 'Postar abre um modal com **upload de imagem** (novo componente File Upload do Discord) e legenda; as redes sociais viram botões na postagem. Canal e cargo ficam no painel → Instagram.',
    data: new SlashCommandBuilder()
      .setName('influencer')
      .setDescription('Utilize para gerenciar postagens de fotos vinculadas a redes sociais.')
      .addSubcommand((s) => s.setName('postar').setDescription('Publica uma foto no canal de influencers'))
      .addSubcommand((s) => s.setName('redes').setDescription('Configura suas redes sociais (aparecem no perfil e nas postagens)')),
    async execute(interaction) {
      const cfg = getGuildConfig(interaction.guildId).instagram.influencer;
      const sub = interaction.options.getSubcommand();
      if (sub === 'redes') return interaction.showModal(socialsModal('influencer:socials', getMember(interaction.guildId, interaction.user.id).socials ?? {}));
      if (!cfg.channelId) return interaction.reply(failure('O canal de influencers não foi configurado no painel (Instagram → Influencer).'));
      if (cfg.roleId && !interaction.member.roles.cache.has(cfg.roleId) && !isAdmin(interaction.member))
        return interaction.reply(failure(`Apenas membros com <@&${cfg.roleId}> podem postar.`));
      return interaction.showModal(
        modal('influencer:post', 'Nova postagem', [
          label('Foto ou vídeo', fileUpload({ id: 'photo', min: 1, max: 4 }), 'Até 4 arquivos (fotos ou vídeos)'),
          label('Legenda', textInput({ id: 'caption', paragraph: true, required: false, max: 500, placeholder: 'Escreva uma legenda…' })),
          label(
            'Rede em destaque',
            stringSelect({
              id: 'network',
              placeholder: 'Opcional',
              min: 0,
              max: 1,
              required: false,
              options: Object.entries(SOCIALS).map(([k, v]) => ({ label: v.name, value: k, emoji: v.emoji })),
            }),
          ),
        ]),
      );
    },
    async modal(interaction, action) {
      const values = readModal(interaction);
      if (action === 'socials') {
        updateMember(interaction.guildId, interaction.user.id, (d) => {
          d.socials = readSocials(values);
        });
        return interaction.reply(success('Redes sociais salvas! Elas aparecem no seu `/perfil` e nas postagens.'));
      }
      const cfg = getGuildConfig(interaction.guildId).instagram.influencer;
      const channel = interaction.guild.channels.cache.get(cfg.channelId);
      const media = (values.photo ?? []).filter((a) => /^(image|video)\//.test(a.content_type ?? ''));
      if (!channel || !media.length) return interaction.reply(failure('Envie ao menos uma foto ou um vídeo.'));
      // limite de envio do bot conforme o nível de impulso do servidor
      const limitMb = [10, 10, 50, 100][interaction.guild.premiumTier ?? 0] ?? 10;
      const big = media.find((a) => (a.size ?? 0) > limitMb * 1024 * 1024);
      if (big) return interaction.reply(failure(`**${big.filename ?? 'Arquivo'}** passa de ${limitMb} MB, o limite deste servidor. Envie um arquivo menor.`));
      await interaction.deferReply({ flags: 64 });
      // reenvia os arquivos para que as URLs não expirem
      const files = media.map((p, i) => ({ attachment: p.url, name: `${p.content_type.startsWith('video/') ? 'video' : 'foto'}${i + 1}.${(p.filename ?? 'arquivo.png').split('.').pop().toLowerCase()}` }));
      const socials = getMember(interaction.guildId, interaction.user.id).socials ?? {};
      const featured = values.network?.[0];
      const st = {
        authorId: interaction.user.id,
        caption: values.caption ? truncate(values.caption.trim(), 500) : '',
        files: files.map((f) => f.name),
        links: socialEntries(socials)
          .sort(([a], [b]) => (a === featured ? -1 : b === featured ? 1 : 0))
          .slice(0, 5),
        likes: [],
        at: Date.now(),
      };
      let msg;
      try {
        msg = await channel.send({ ...v2(influencerPost(interaction.guildId, st)), files });
      } catch (err) {
        return interaction.editReply(forEdit(failure(`Não consegui publicar: ${err.message}`)));
      }
      setState(interaction.guildId, `inf:${msg.id}`, st);
      return interaction.editReply(forEdit(success(`Postagem publicada em ${channel}!`)));
    },
    async component(interaction, action) {
      if (action !== 'like') return;
      const key = `inf:${interaction.message.id}`;
      const st = getState(interaction.guildId, key);
      if (!st) return interaction.reply(failure('Esta postagem é antiga e não tem curtidas pelo botão.'));
      const uid = interaction.user.id;
      st.likes = st.likes.includes(uid) ? st.likes.filter((id) => id !== uid) : [...st.likes, uid];
      setState(interaction.guildId, key, st);
      const p = v2(influencerPost(interaction.guildId, st));
      return interaction.update({ components: p.components, allowedMentions: p.allowedMentions });
    },
  },
];

/** Postagem do influencer: mídia, curtidas e botões de link com o logo de cada rede. */
function influencerPost(guildId, st) {
  const btns = [
    button({ id: 'influencer:like', label: num(st.likes.length), emoji: 'bc:like' }),
    button({ label: 'Discord', emoji: 'bc:discord', url: `https://discord.com/users/${st.authorId}` }),
    ...st.links.filter(([k]) => SOCIALS[k]).map(([k, v]) => button({ label: SOCIALS[k].name.replace(' / Twitter', ''), emoji: SOCIALS[k].brand, url: SOCIALS[k].url(v) })),
  ];
  return [
    container(
      [
        text(`**Influencer:** <@${st.authorId}>${st.caption ? `\n${st.caption}` : ''}`),
        gallery(st.files.map((n) => `attachment://${n}`)),
        row(...btns.slice(0, 5)),
        btns.length > 5 ? row(...btns.slice(5)) : null,
      ],
      { accent: accentFor(guildId) },
    ),
  ];
}

export { SOCIALS };
