import { SlashCommandBuilder } from 'discord.js';
import { card, success, failure, row, userSelect, v2, container, text, forEdit, COLORS, modal, label, textInput, readModal, button, Style } from '../lib/ui.js';
import { hasLevel } from '../lib/access.js';
import {
  cfgOf, typeById, questionsOf, ticketOf, isTicketStaff, openProblem, createTicket, claimTicket, addToTicket, removeFromTicket,
  closeTicket, rateTicket, postPanel, panelsOf, panelTypes, pad, canUseCall, startTicketCall, endTicketCall, voiceCfg,
} from '../modules/tickets.js';

const notTicket = () => failure('Use isto dentro de um canal de ticket aberto.');

/** Botão/comando "Criar call": cria ou mostra a call que já está aberta. */
async function call(interaction, t) {
  if (!voiceCfg(interaction.guildId).enabled) return interaction.reply(failure('A call dos tickets está desligada. Ligue no painel do site → Tickets → Call do ticket.'));
  if (!canUseCall(interaction.member, t))
    return interaction.reply(failure(voiceCfg(interaction.guildId).who === 'both' ? 'Só a equipe ou quem abriu o ticket pode criar a call.' : 'Só a equipe de atendimento pode criar a call.'));
  await interaction.deferReply({ flags: 64 });
  try {
    const r = await startTicketCall(interaction.guild, interaction.channel, interaction.member);
    if (r.error) return interaction.editReply(forEdit(failure(r.error)));
    if (r.exists)
      return interaction.editReply(
        forEdit(
          success(`Este ticket já tem uma call aberta: <#${r.voice.id}>`, {
            buttons: [button({ url: `https://discord.com/channels/${interaction.guildId}/${r.voice.id}`, label: 'Entrar na call' }), button({ id: 'ticket:callend', label: 'Encerrar call', style: Style.Danger })],
          }),
        ),
      );
    return interaction.editReply(forEdit(success(`Call criada: <#${r.voice.id}>`)));
  } catch (err) {
    return interaction.editReply(forEdit(failure(`Não consegui criar a call (o bot tem permissão de criar canais e mover membros?): ${err.message}`)));
  }
}

async function endCall(interaction, t) {
  if (!canUseCall(interaction.member, t)) return interaction.reply(failure('Só a equipe de atendimento pode encerrar a call.'));
  const r = await endTicketCall(interaction.guild, interaction.channel, interaction.user);
  return interaction.reply(r.error ? failure(r.error) : success('Call encerrada.'));
}

async function open(interaction, typeId) {
  const type = typeById(interaction.guildId, typeId);
  const problem = openProblem(interaction.guild, interaction.user.id, type);
  if (problem) return interaction.reply(failure(problem));
  // "Pedir o motivo ao abrir" desligado no painel: abre direto, sem formulário
  const qs = cfgOf(interaction.guildId).askReason === false ? [] : questionsOf(type);
  if (qs.length)
    return interaction.showModal(
      modal(
        `ticket:form:${type.id}`,
        `${type.name}`.slice(0, 45),
        qs.map((q, i) => label(q.slice(0, 45), textInput({ id: `q${i}`, paragraph: true, max: 1000 }), q.length > 45 ? q.slice(0, 100) : undefined)),
      ),
    );
  return create(interaction, type, []);
}

async function create(interaction, type, answers) {
  await interaction.deferReply({ flags: 64 });
  try {
    const ch = await createTicket(interaction.guild, interaction.user, type, answers);
    return interaction.editReply(forEdit(success(`Seu ticket foi aberto: ${ch}`)));
  } catch (err) {
    return interaction.editReply(forEdit(failure(`Não consegui criar o ticket (o bot tem permissão de criar canais?): ${err.message}`)));
  }
}

const closeModal = () => modal('ticket:closewhy', 'Fechar ticket', [label('Motivo (opcional)', textInput({ id: 'reason', paragraph: true, required: false, max: 300, placeholder: 'Ex.: dúvida resolvida' }))]);

export default [
  {
    category: 'ticket',
    module: 'tickets',
    isNew: true,
    usage: ['/ticket painel [qual]', '/ticket fechar (motivo)', '/ticket assumir', '/ticket adicionar (membro)', '/ticket remover (membro)', '/ticket renomear (nome)', '/ticket call'],
    details:
      'Painel com tipos (menu ou botões) → formulário com até 5 perguntas (ou direto, sem formulário, se desligar o motivo no painel) → canal privado. A equipe assume, adiciona pessoas, cria uma call de voz só para o ticket e fecha; o bot gera a transcrição em HTML no log e na DM e pede nota de 1 a 5. Tudo configurado no painel do site.',
    data: new SlashCommandBuilder()
      .setName('ticket')
      .setDescription('Sistema de tickets (atendimento).')
      .addSubcommand((s) =>
        s
          .setName('painel')
          .setDescription('Admin: publica aqui um painel de tickets')
          .addStringOption((o) => o.setName('qual').setDescription('Qual painel (padrão: o primeiro)').setAutocomplete(true)),
      )
      .addSubcommand((s) => s.setName('fechar').setDescription('Fecha o ticket deste canal').addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)))
      .addSubcommand((s) => s.setName('assumir').setDescription('Assume o atendimento deste ticket'))
      .addSubcommand((s) => s.setName('adicionar').setDescription('Coloca alguém neste ticket').addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)))
      .addSubcommand((s) => s.setName('remover').setDescription('Tira alguém deste ticket').addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true)))
      .addSubcommand((s) => s.setName('renomear').setDescription('Renomeia o canal do ticket').addStringOption((o) => o.setName('nome').setDescription('Novo nome').setRequired(true).setMaxLength(90)))
      .addSubcommand((s) => s.setName('call').setDescription('Cria uma call de voz só para este ticket')),
    async autocomplete(interaction) {
      const q = String(interaction.options.getFocused() ?? '').toLowerCase();
      return interaction.respond(
        panelsOf(interaction.guildId)
          .filter((p) => !q || `${p.name} ${p.title}`.toLowerCase().includes(q))
          .slice(0, 25)
          .map((p) => ({ name: `${p.name || p.title} · ${panelTypes(interaction.guildId, p).length} tipo(s)`.slice(0, 100), value: p.id })),
      );
    },
    async execute(interaction) {
      const sub = interaction.options.getSubcommand();
      const g = interaction.guild;
      if (sub === 'painel') {
        if (!hasLevel(interaction.member, 'admin')) return interaction.reply(failure('Só a administração pode publicar o painel.'));
        await interaction.deferReply({ flags: 64 });
        let panel;
        try {
          ({ panel } = await postPanel(g, interaction.channel, interaction.options.getString('qual')));
        } catch (err) {
          return interaction.editReply(forEdit(failure(`Não consegui publicar aqui: ${err.message}`)));
        }
        return interaction.editReply(forEdit(success(`Painel **${panel.name || panel.title}** publicado com ${panelTypes(g.id, panel).length} tipo(s). Publicar este mesmo painel em outro canal troca a mensagem; os outros painéis continuam.`)));
      }
      const t = ticketOf(g.id, interaction.channelId);
      if (!t) return interaction.reply(notTicket());
      const staff = isTicketStaff(interaction.member, t);
      if (sub === 'fechar') {
        if (!staff && interaction.user.id !== t.ownerId) return interaction.reply(failure('Só a equipe ou quem abriu pode fechar.'));
        await interaction.reply(success('Fechando o ticket…', { ephemeral: true }));
        return closeTicket(g, interaction.channel, interaction.user, interaction.options.getString('motivo') ?? '');
      }
      if (sub === 'call') return call(interaction, t);
      if (!staff) return interaction.reply(failure('Só a equipe de atendimento pode fazer isso.'));
      if (sub === 'assumir') {
        const r = await claimTicket(g, interaction.channel, interaction.member);
        if (r.error) return interaction.reply(failure(r.error));
        return interaction.reply(card({ body: `📌 ${interaction.user} assumiu este ticket e vai te atender, <@${t.ownerId}>.`, color: COLORS.brand, mentions: [t.ownerId] }));
      }
      if (sub === 'adicionar') {
        const user = interaction.options.getUser('membro', true);
        const r = await addToTicket(g, interaction.channel, user.id, interaction.user.id);
        return interaction.reply(r.error ? failure(r.error) : success('Pronto!'));
      }
      if (sub === 'remover') {
        const user = interaction.options.getUser('membro', true);
        const r = await removeFromTicket(g, interaction.channel, user.id);
        return interaction.reply(r.error ? failure(r.error) : success(`${user} saiu do ticket.`, { ephemeral: false }));
      }
      if (sub === 'renomear') {
        await interaction.channel.setName(interaction.options.getString('nome', true)).catch(() => null);
        return interaction.reply(success('Canal renomeado.'));
      }
    },

    async component(interaction, action, args) {
      // avaliação (chega por DM)
      if (action === 'rate') {
        const [guildId, num, stars] = args;
        const r = await rateTicket(interaction.client, guildId, num, stars);
        if (r.error) return interaction.reply(failure(r.error));
        return interaction.update(v2([container([text(`## ⭐ Obrigado pela nota!\nVocê deu **${r.h.rating}/5** para o ticket #${pad(r.h.num)}.\n${'⭐'.repeat(r.h.rating)}`)], { accent: COLORS.gold })]));
      }
      if (!cfgOf(interaction.guildId).enabled) return interaction.reply(failure('Os tickets estão desativados neste servidor.'));
      if (action === 'open') return open(interaction, args[0] ?? interaction.values?.[0]);

      const t = ticketOf(interaction.guildId, interaction.channelId);
      if (!t) return interaction.reply(notTicket());
      const staff = isTicketStaff(interaction.member, t);
      if (action === 'close') {
        if (!staff && interaction.user.id !== t.ownerId) return interaction.reply(failure('Só a equipe ou quem abriu pode fechar.'));
        return interaction.showModal(closeModal());
      }
      if (action === 'call') return call(interaction, t);
      if (action === 'callend') return endCall(interaction, t);
      if (!staff) return interaction.reply(failure('Só a equipe de atendimento pode fazer isso.'));
      if (action === 'claim') {
        const r = await claimTicket(interaction.guild, interaction.channel, interaction.member);
        if (r.error) return interaction.reply(failure(r.error));
        return interaction.reply(card({ body: `📌 ${interaction.user} assumiu este ticket e vai te atender, <@${t.ownerId}>.`, color: COLORS.brand, mentions: [t.ownerId] }));
      }
      if (action === 'add') return interaction.reply(v2([container([text('Quem você quer colocar no ticket?'), row(userSelect({ id: 'ticket:adduser', placeholder: 'Escolha um membro…' }))])], { ephemeral: true }));
      if (action === 'adduser') {
        const r = await addToTicket(interaction.guild, interaction.channel, interaction.values[0], interaction.user.id);
        return interaction.update(forEdit(r.error ? failure(r.error) : success(`<@${interaction.values[0]}> foi adicionado(a).`)));
      }
    },

    async modal(interaction, action, args) {
      if (action === 'form') {
        const type = typeById(interaction.guildId, args[0]);
        const problem = openProblem(interaction.guild, interaction.user.id, type);
        if (problem) return interaction.reply(failure(problem));
        const v = readModal(interaction);
        const answers = questionsOf(type).map((q, i) => [q, String(v[`q${i}`] ?? '').trim() || '—']);
        return create(interaction, type, answers);
      }
      if (action === 'closewhy') {
        const t = ticketOf(interaction.guildId, interaction.channelId);
        if (!t) return interaction.reply(notTicket());
        await interaction.reply(success('Fechando o ticket…'));
        return closeTicket(interaction.guild, interaction.channel, interaction.user, String(readModal(interaction).reason ?? '').trim());
      }
    },
  },
];
