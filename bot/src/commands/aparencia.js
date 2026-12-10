import { SlashCommandBuilder } from 'discord.js';
import { success, failure, card, forEdit } from '../lib/ui.js';
import { fetchImageAsDataUri, isUrl } from '../lib/util.js';
import { editBotProfile } from '../lib/appearance.js';

const imageOptions = (b) =>
  b
    .addAttachmentOption((o) => o.setName('imagem').setDescription('Envie a imagem'))
    .addStringOption((o) => o.setName('url').setDescription('…ou um link direto da imagem'))
    .addBooleanOption((o) => o.setName('remover').setDescription('Voltar ao padrão'));

async function imageCommand(interaction, field, label) {
  await interaction.deferReply({ flags: 64 });
  try {
    if (interaction.options.getBoolean('remover')) {
      await editBotProfile(interaction.guild, { [field]: null });
      return interaction.editReply(forEdit(success(`${label} deste servidor voltou ao padrão.`)));
    }
    const att = interaction.options.getAttachment('imagem');
    const url = att?.url ?? interaction.options.getString('url');
    if (!url || !isUrl(url)) return interaction.editReply(forEdit(failure('Envie uma imagem ou um link válido.')));
    const data = await fetchImageAsDataUri(url);
    await editBotProfile(interaction.guild, { [field]: data });
    return interaction.editReply(forEdit(card({ body: `✅ ${label} atualizado neste servidor!`, image: url })));
  } catch (err) {
    return interaction.editReply(forEdit(failure(`Não consegui alterar: ${err.message}`)));
  }
}

export default [
  {
    category: 'aparencia',
    level: 'admin',
    usage: ['/setavatar (imagem)', '/setavatar (url)', '/setavatar remover:true'],
    details: 'Altera o avatar do bot **apenas neste servidor** (perfil por servidor). Grátis no plano Beta.',
    data: imageOptions(new SlashCommandBuilder().setName('setavatar').setDescription('Utilize para alterar a foto de perfil do bot.')),
    execute: (i) => imageCommand(i, 'avatar', 'Avatar'),
  },
  {
    category: 'aparencia',
    level: 'admin',
    usage: ['/setbanner (imagem)', '/setbanner (url)', '/setbanner remover:true'],
    details: 'Altera o banner do bot **apenas neste servidor**. Grátis no plano Beta.',
    data: imageOptions(new SlashCommandBuilder().setName('setbanner').setDescription('Utilize para alterar o banner de perfil do bot.')),
    execute: (i) => imageCommand(i, 'banner', 'Banner'),
  },
  {
    category: 'aparencia',
    level: 'admin',
    usage: ['/setusername (nome)', '/setusername'],
    details: 'Define o nome exibido do bot neste servidor. Sem nome = volta ao padrão.',
    data: new SlashCommandBuilder()
      .setName('setusername')
      .setDescription('Utilize para alterar o nome do bot.')
      .addStringOption((o) => o.setName('nome').setDescription('Novo nome (vazio = padrão)').setMaxLength(32)),
    async execute(interaction) {
      const name = interaction.options.getString('nome');
      try {
        await editBotProfile(interaction.guild, { nick: name || null });
        return interaction.reply(success(name ? `Agora eu me chamo **${name}** aqui!` : 'Voltei ao meu nome padrão.'));
      } catch (err) {
        return interaction.reply(failure(`Não consegui alterar: ${err.message}`));
      }
    },
  },
  {
    category: 'aparencia',
    level: 'admin',
    isNew: true,
    usage: ['/setbio (texto)'],
    details: 'Define o "sobre mim" do bot apenas neste servidor.',
    data: new SlashCommandBuilder()
      .setName('setbio')
      .setDescription('Altera a bio ("sobre mim") do bot neste servidor.')
      .addStringOption((o) => o.setName('texto').setDescription('Bio (vazio = padrão)').setMaxLength(190)),
    async execute(interaction) {
      const bio = interaction.options.getString('texto');
      try {
        await editBotProfile(interaction.guild, { bio: bio || null });
        return interaction.reply(success(bio ? 'Bio atualizada neste servidor!' : 'Bio removida.'));
      } catch (err) {
        return interaction.reply(failure(`Não consegui alterar: ${err.message}`));
      }
    },
  },
];
