import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { success, failure, forEdit, modal, label, textInput, fileUpload, readModal, card, COLORS, Style, row, button, v2, container, text } from '../lib/ui.js';
import {
  cfgOf, postOf, isMod, createPost, postView, refreshPost, toggleLike, addComment, removeComment, deletePost, toggleFollow,
  profileView, commentsView, commentModal, replyModal, feedChannelFor,
} from '../modules/instagram.js';
import { truncate } from '../lib/util.js';

const media = (files) => (files ?? []).map((a) => ({ url: a.url, name: a.filename, contentType: a.content_type, size: a.size, spoiler: false }));

const gone = () => failure('Este post não existe mais.');

/** Atualiza o próprio post de onde veio o clique. */
const updatePost = (interaction, p) => {
  const view = postView(interaction.guildId, p);
  return interaction.update({ components: view.components, allowedMentions: view.allowedMentions });
};

export default [
  {
    category: 'social',
    module: 'instagram',
    prefix: 'ig',
    usage: ['/instagram perfil (membro)', '/instagram postar', '/instagram story'],
    details:
      'Foto ou vídeo mandado num canal do feed vira um post no estilo do Instagram, reenviado por **webhook** com o nome e a foto de quem postou: curtir, comentar, ver comentários, perfil (seguidores, curtidas) e apagar. No canal de stories o post some sozinho depois de 24 h (ou o tempo do painel). Canais, cargos, selo de verificado e emojis ficam no painel.',
    data: new SlashCommandBuilder()
      .setName('instagram')
      .setDescription('Instagram do servidor: perfil, posts e stories.')
      .addSubcommand((s) =>
        s
          .setName('perfil')
          .setDescription('Mostra o perfil de Instagram (posts, seguidores, stories).')
          .addUserOption((o) => o.setName('membro').setDescription('De quem')),
      )
      .addSubcommand((s) => s.setName('postar').setDescription('Publica uma foto ou vídeo no feed.'))
      .addSubcommand((s) => s.setName('story').setDescription('Publica um story (some sozinho depois de algumas horas).')),

    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      const c = cfgOf(interaction.guildId);
      if (sub === 'perfil') {
        const user = interaction.options.getUser('membro') ?? interaction.user;
        if (user.bot) return interaction.reply(failure('Bots não têm perfil.'));
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        return interaction.reply(profileView(interaction.guild, user, member, interaction.user.id));
      }
      if (sub === 'postar') {
        if (!feedChannelFor(interaction.guild, interaction.channelId)) return interaction.reply(failure('Nenhum canal do feed foi escolhido no painel (Instagram).'));
        return interaction.showModal(
          modal('ig:postsave', 'Novo post', [
            label('Fotos ou vídeos', fileUpload({ id: 'files', min: 1, max: 4 }), 'Até 4 arquivos'),
            label('Legenda', textInput({ id: 'caption', paragraph: true, required: false, max: 1000, placeholder: 'Escreva uma legenda…' })),
          ]),
        );
      }
      // story
      if (!c.stories.enabled) return interaction.reply(failure('Os stories estão desligados neste servidor.'));
      if (!interaction.guild.channels.cache.get(c.stories.channelId)) return interaction.reply(failure('O canal de stories ainda não foi escolhido no painel (Instagram).'));
      return interaction.showModal(
        modal('ig:storysave', 'Novo story', [
          label('Foto ou vídeo', fileUpload({ id: 'files', min: 1, max: 1 }), `Some sozinho em ${c.stories.hours} h`),
          label('Texto (opcional)', textInput({ id: 'caption', paragraph: true, required: false, max: 300 })),
        ]),
      );
    },

    async component(interaction, action, args) {
      const g = interaction.guildId;
      const c = cfgOf(g);
      if (!c.enabled) return interaction.reply(failure('O Instagram está desligado neste servidor.'));

      if (action === 'profile' || action === 'follow') {
        const user = await interaction.client.users.fetch(args[0]).catch(() => null);
        if (!user) return interaction.reply(failure('Não encontrei essa pessoa.'));
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);
        if (action === 'profile') return interaction.reply(profileView(interaction.guild, user, member, interaction.user.id));
        if (user.id === interaction.user.id) return interaction.reply(failure('Você não pode seguir a si mesmo.'));
        toggleFollow(g, interaction.user.id, user.id);
        const view = profileView(interaction.guild, user, member, interaction.user.id);
        return interaction.update(forEdit(view));
      }

      if (action === 'uncomment') {
        const [msgId] = args;
        const p = postOf(g, msgId);
        if (!p) return interaction.update(forEdit(gone()));
        const cm = p.comments.find((x) => x.id === interaction.values[0]);
        if (!cm) return interaction.update(forEdit(commentsView(interaction.guild, p, interaction.member)));
        if (cm.u !== interaction.user.id && p.authorId !== interaction.user.id && !isMod(interaction.member)) return interaction.reply(failure('Você só pode apagar os seus comentários.'));
        const np = removeComment(g, msgId, cm.id);
        await refreshPost(interaction.guild, np);
        return interaction.update(forEdit(commentsView(interaction.guild, np, interaction.member)));
      }

      if (action === 'delyes' || action === 'delno') {
        if (action === 'delno') return interaction.update(forEdit(card({ body: 'Tudo certo, o post continua no ar.', color: COLORS.brand })));
        const p = postOf(g, args[0]);
        if (!p) return interaction.update(forEdit(gone()));
        if (p.authorId !== interaction.user.id && !isMod(interaction.member)) return interaction.update(forEdit(failure('Só quem postou ou a moderação pode apagar.')));
        await deletePost(interaction.guild, args[0], interaction.user.id);
        return interaction.update(forEdit(success(`${p.kind === 'story' ? 'Story' : 'Post'} apagado.`)));
      }

      // daqui para baixo o clique foi no próprio post
      const msgId = interaction.message?.id;
      const p = postOf(g, msgId);
      if (!p) return interaction.reply(gone());

      if (action === 'like') {
        const r = toggleLike(g, msgId, interaction.user.id);
        return updatePost(interaction, r.p);
      }
      if (action === 'comment') {
        if (!c.comments) return interaction.reply(failure('Os comentários estão desligados.'));
        return interaction.showModal(commentModal(msgId));
      }
      if (action === 'comments') return interaction.reply(commentsView(interaction.guild, p, interaction.member));
      if (action === 'reply') {
        if (!c.stories.replies) return interaction.reply(failure('As respostas de story estão desligadas.'));
        if (p.authorId === interaction.user.id) return interaction.reply(failure('Esse story é seu. 😅'));
        return interaction.showModal(replyModal(msgId));
      }
      if (action === 'del') {
        if (p.authorId !== interaction.user.id && !isMod(interaction.member)) return interaction.reply(failure('Só quem postou ou a moderação pode apagar.'));
        return interaction.reply(
          v2(
            [
              container([
                text(`Apagar este ${p.kind === 'story' ? 'story' : 'post'}? As curtidas e os comentários somem junto.`),
                row(button({ id: `ig:delyes:${msgId}`, label: 'Apagar', emoji: 'bc:clear', style: Style.Danger }), button({ id: `ig:delno:${msgId}`, label: 'Cancelar', emoji: 'bc:cancel' })),
              ]),
            ],
            { ephemeral: true },
          ),
        );
      }
    },

    async modal(interaction, action, [msgId]) {
      const g = interaction.guildId;
      const c = cfgOf(g);
      const v = readModal(interaction);

      if (action === 'postsave' || action === 'storysave') {
        const story = action === 'storysave';
        const channel = story ? interaction.guild.channels.cache.get(c.stories.channelId) : feedChannelFor(interaction.guild, interaction.channelId);
        if (!channel) return interaction.reply(failure('O canal não está configurado no painel (Instagram).'));
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const r = await createPost(interaction.guild, interaction.member, { kind: story ? 'story' : 'post', channel, media: media(v.files), caption: v.caption });
        if (r.error) return interaction.editReply(forEdit(failure(r.error)));
        return interaction.editReply(forEdit(success(`${story ? 'Story publicado' : 'Post publicado'}! [Ver](${r.url})`)));
      }

      const p = postOf(g, msgId);
      if (!p) return interaction.reply(gone());
      const content = String(v.text ?? '').trim();
      if (!content) return interaction.reply(failure('Escreva alguma coisa.'));

      if (action === 'commentsave') {
        const np = addComment(g, msgId, interaction.member, content);
        // veio do botão do post: atualiza o post na hora
        if (interaction.message?.id === msgId) await updatePost(interaction, np);
        else {
          await refreshPost(interaction.guild, np);
          await interaction.reply(success('Comentário enviado!'));
        }
        if (c.notifyComments && p.authorId !== interaction.user.id) {
          const author = await interaction.client.users.fetch(p.authorId).catch(() => null);
          await author
            ?.send(card({ title: '💬 Novo comentário', body: `**${interaction.member.displayName}** comentou no seu post em **${interaction.guild.name}**:\n> ${truncate(content, 300).replace(/\n/g, '\n> ')}\n[Ver post](https://discord.com/channels/${g}/${p.channelId}/${p.messageId})`, color: COLORS.pink }))
            .catch(() => null);
        }
        return;
      }

      if (action === 'replysave') {
        const author = await interaction.client.users.fetch(p.authorId).catch(() => null);
        const sent = await author
          ?.send(card({ title: '💬 Resposta ao seu story', body: `**${interaction.member.displayName}** (${interaction.user}) respondeu seu story em **${interaction.guild.name}**:\n> ${truncate(content, 300).replace(/\n/g, '\n> ')}\n[Ver story](https://discord.com/channels/${g}/${p.channelId}/${p.messageId})`, color: COLORS.pink }))
          .then(() => true)
          .catch(() => false);
        return interaction.reply(sent ? success('Resposta enviada por DM!') : failure('Não consegui entregar: a pessoa não aceita DMs do bot.'));
      }
    },
  },
];
