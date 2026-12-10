// /cidade — Cidade RP (recurso extra liberado pelo dono do bot): status do servidor FiveM, quem está online,
// horas, whitelist com perguntas, banimentos, expulsões, avisos dentro do jogo e manutenção.
// Botões e modais: cidade:refresh · cidade:players · cidade:wl · cidade:wlnext · cidade:wlme · cidade:wlok:<id> · cidade:wlno:<id>
import { SlashCommandBuilder, ChannelType } from 'discord.js';
import { success, failure, forEdit, modal, label, textInput, card, COLORS, readModal } from '../lib/ui.js';
import { ts } from '../lib/util.js';
import {
  cfgOf, isCityStaff, canReview, statusPayload, playersPayload, playerPayload, rankingPayload, hasResource, refreshPublic, markDirty, onlinePlayers,
  openWhitelist, submitWhitelistPage, myWhitelist, decideWhitelist, grantWhitelist, revokeWhitelist, reviewPayload, wlOf, addBan, removeBan, kickPlayer,
  announce, setMaintenance, postPanel, cButton, cEmoji,
} from '../modules/rpcity.js';

const EPH = 64;
const staffOnly = () => failure('Só a equipe da cidade pode fazer isso (cargos da equipe no site → Cidade RP).');
const LICENSE = /^(?:license2?:)?([a-f0-9]{16,64})$/i;
const eph = (p) => ({ ...p, flags: p.flags | EPH });

export default [
  {
    category: 'fivem',
    module: 'cidade',
    ownerFeature: 'cidade',
    isNew: true,
    usage: ['/cidade status', '/cidade online', '/cidade jogador @pessoa', '/cidade whitelist liberar @pessoa', '/cidade banir id:12 motivo:RDM dias:7', '/cidade anunciar texto:Reinício em 10 minutos', '/cidade manutencao ligar:true'],
    details:
      'Liga o servidor FiveM ao Discord pelo recurso **baicon** (baixado no site → Cidade RP). O bot decide quem entra (whitelist, cargos, banimentos, manutenção), mostra o status ao vivo, conta as horas de cada pessoa e dá os grupos do jogo pelos cargos. A equipe aprova whitelist, bane, expulsa e manda avisos dentro do jogo daqui do Discord.',
    data: new SlashCommandBuilder()
      .setName('cidade')
      .setDescription('Cidade RP: status, whitelist, jogadores, banimentos e avisos do servidor FiveM.')
      .addSubcommand((s) => s.setName('status').setDescription('Status da cidade agora'))
      .addSubcommand((s) => s.setName('online').setDescription('Quem está na cidade agora'))
      .addSubcommand((s) =>
        s
          .setName('jogador')
          .setDescription('Horas, whitelist e banimento de alguém')
          .addUserOption((o) => o.setName('usuario').setDescription('Quem (padrão: você; de outra pessoa só a equipe vê)')),
      )
      .addSubcommand((s) =>
        s
          .setName('ranking')
          .setDescription('Quem mais jogou na cidade')
          .addStringOption((o) => o.setName('periodo').setDescription('Desta semana ou desde o começo').addChoices({ name: 'Esta semana', value: 'week' }, { name: 'Desde o começo', value: 'total' })),
      )
      .addSubcommandGroup((gr) =>
        gr
          .setName('whitelist')
          .setDescription('Whitelist da cidade')
          .addSubcommand((s) =>
            s
              .setName('liberar')
              .setDescription('Equipe: libera a whitelist sem as perguntas')
              .addUserOption((o) => o.setName('usuario').setDescription('Quem').setRequired(true)),
          )
          .addSubcommand((s) =>
            s
              .setName('remover')
              .setDescription('Equipe: tira a whitelist de alguém')
              .addUserOption((o) => o.setName('usuario').setDescription('Quem').setRequired(true))
              .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)),
          )
          .addSubcommand((s) =>
            s
              .setName('ver')
              .setDescription('Equipe: mostra as respostas da whitelist de alguém')
              .addUserOption((o) => o.setName('usuario').setDescription('Quem').setRequired(true)),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName('banir')
          .setDescription('Equipe: bane da cidade (pelo Discord, pelo ID na cidade ou pela licença)')
          .addUserOption((o) => o.setName('usuario').setDescription('Pessoa do Discord'))
          .addIntegerOption((o) => o.setName('id').setDescription('ID de quem está na cidade agora').setMinValue(1).setMaxValue(65535))
          .addStringOption((o) => o.setName('licenca').setDescription('Licença do FiveM (license:…)').setMaxLength(80))
          .addStringOption((o) => o.setName('motivo').setDescription('Motivo (aparece para a pessoa)').setMaxLength(300))
          .addIntegerOption((o) => o.setName('dias').setDescription('Por quantos dias (vazio = para sempre)').setMinValue(1).setMaxValue(3650)),
      )
      .addSubcommand((s) =>
        s
          .setName('desbanir')
          .setDescription('Equipe: tira o banimento da cidade')
          .addUserOption((o) => o.setName('usuario').setDescription('Pessoa do Discord'))
          .addStringOption((o) => o.setName('licenca').setDescription('Licença do FiveM (license:…)').setMaxLength(80)),
      )
      .addSubcommand((s) =>
        s
          .setName('expulsar')
          .setDescription('Equipe: tira alguém da cidade agora')
          .addUserOption((o) => o.setName('usuario').setDescription('Pessoa do Discord'))
          .addIntegerOption((o) => o.setName('id').setDescription('ID de quem está na cidade').setMinValue(1).setMaxValue(65535))
          .addStringOption((o) => o.setName('motivo').setDescription('Motivo (aparece para a pessoa)').setMaxLength(300)),
      )
      .addSubcommand((s) =>
        s
          .setName('anunciar')
          .setDescription('Equipe: aviso dentro do jogo (chat e notificação)')
          .addStringOption((o) => o.setName('texto').setDescription('O aviso').setRequired(true).setMaxLength(500))
          .addStringOption((o) => o.setName('titulo').setDescription('Título do aviso').setMaxLength(80))
          .addChannelOption((o) => o.setName('canal').setDescription('Manda também neste canal do Discord').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
      )
      .addSubcommand((s) =>
        s
          .setName('manutencao')
          .setDescription('Equipe: liga ou desliga a manutenção (só a equipe entra)')
          .addBooleanOption((o) => o.setName('ligar').setDescription('Ligar ou desligar').setRequired(true))
          .addStringOption((o) => o.setName('motivo').setDescription('Texto para quem tentar entrar').setMaxLength(300))
          .addBooleanOption((o) => o.setName('expulsar').setDescription('Tira da cidade agora quem não é da equipe')),
      )
      .addSubcommand((s) =>
        s
          .setName('painel')
          .setDescription('Equipe: publica neste canal o painel de status ou de whitelist')
          .addStringOption((o) => o.setName('qual').setDescription('Qual painel').setRequired(true).addChoices({ name: 'Status da cidade', value: 'status' }, { name: 'Whitelist', value: 'whitelist' })),
      ),

    async execute(interaction) {
      const g = interaction.guild;
      const m = interaction.member;
      const group = interaction.options.getSubcommandGroup(false);
      const sub = interaction.options.getSubcommand();
      const opt = interaction.options;

      if (!group) {
        if (sub === 'status') {
          if (!hasResource(g.id) && cfgOf(g.id).address) await refreshPublic(g, { force: true }).catch(() => null);
          return interaction.reply(statusPayload(g));
        }
        if (sub === 'online') return interaction.reply(playersPayload(g));
        if (sub === 'ranking') return interaction.reply(rankingPayload(g, opt.getString('periodo') ?? 'week'));
        if (sub === 'jogador') {
          const user = opt.getUser('usuario') ?? interaction.user;
          if (user.id !== interaction.user.id && !isCityStaff(m)) return interaction.reply(failure('Só a equipe da cidade vê a ficha de outras pessoas.'));
          return interaction.reply(eph(playerPayload(g, user)));
        }
      }
      if (!isCityStaff(m)) return interaction.reply(staffOnly());

      if (group === 'whitelist') {
        const user = opt.getUser('usuario');
        if (user.bot) return interaction.reply(failure('Bots não entram na cidade.'));
        if (sub === 'ver') {
          if (!wlOf(g.id, user.id)) return interaction.reply(failure(`<@${user.id}> ainda não fez a whitelist.`));
          return interaction.reply(eph(reviewPayload(g, user.id)));
        }
        await interaction.deferReply({ flags: EPH });
        const r = sub === 'liberar' ? await grantWhitelist(g, user, interaction.user.id) : await revokeWhitelist(g, user.id, interaction.user.id, opt.getString('motivo') ?? '');
        if (r.error) return interaction.editReply(forEdit(failure(r.error)));
        const warn = r.warn?.length ? `\n-# ${r.warn.join(' ')}` : '';
        return interaction.editReply(forEdit(success(sub === 'liberar' ? `Whitelist de <@${user.id}> liberada.${warn}` : `Whitelist de <@${user.id}> removida.`)));
      }

      switch (sub) {
        case 'banir': {
          const user = opt.getUser('usuario');
          const src = opt.getInteger('id');
          const licRaw = opt.getString('licenca');
          let discord = user?.id ?? null;
          let license = null;
          if (licRaw) {
            const mm = LICENSE.exec(licRaw.trim());
            if (!mm) return interaction.reply(failure('Licença inválida. Use o código depois de **license:** (letras e números).'));
            license = mm[1];
          }
          if (src) {
            const p = onlinePlayers(g.id).find((x) => x.src === src);
            if (!p) return interaction.reply(failure(`Ninguém com o ID **${src}** na cidade agora.`));
            discord ??= p.discord;
            license ??= p.license;
          }
          if (!discord && !license) return interaction.reply(failure('Diga quem banir: **usuario**, **id** (de quem está na cidade) ou **licenca**.'));
          if (discord === interaction.user.id) return interaction.reply(failure('Você não pode banir você mesmo.'));
          if (user?.bot) return interaction.reply(failure('Bots não entram na cidade.'));
          const days = opt.getInteger('dias') ?? 0;
          const r = await addBan(g, { discord, license, reason: opt.getString('motivo') ?? '', days, by: interaction.user.id });
          if (r.error) return interaction.reply(failure(r.error));
          const whom = discord ? `<@${discord}>` : `a licença \`${license.slice(0, 10)}…\``;
          return interaction.reply(success(`${whom} foi banido da cidade ${days ? `por ${days} dia(s), até ${ts(r.ban.until, 'f')}` : 'para sempre'}.${r.kicked ? ' Estava na cidade e foi expulso.' : ''}`));
        }
        case 'desbanir': {
          const user = opt.getUser('usuario');
          const lic = opt.getString('licenca') ? LICENSE.exec(opt.getString('licenca').trim())?.[1] : null;
          const key = user?.id ?? lic;
          if (!key) return interaction.reply(failure('Diga quem desbanir: **usuario** ou **licenca**.'));
          const r = removeBan(g, key, interaction.user.id);
          if (r.error) return interaction.reply(failure(r.error));
          return interaction.reply(success(`Banimento tirado${r.ban.discord ? ` de <@${r.ban.discord}>` : ''}.`));
        }
        case 'expulsar': {
          const user = opt.getUser('usuario');
          const src = opt.getInteger('id');
          if (!user && !src) return interaction.reply(failure('Diga quem expulsar: **usuario** ou **id** (de quem está na cidade).'));
          const r = kickPlayer(g, { src, discord: user?.id ?? null, reason: opt.getString('motivo') ?? '', by: interaction.user.id });
          if (r.error) return interaction.reply(failure(r.error));
          return interaction.reply(success(`Expulsão enviada para a cidade: ${r.players.map((p) => `**${p.name}** (ID ${p.src})`).join(', ')}. Sai em até 15 segundos.`));
        }
        case 'anunciar': {
          const ch = opt.getChannel('canal');
          const r = await announce(g, { title: opt.getString('titulo') ?? '', message: opt.getString('texto'), channelId: ch?.id ?? null, game: true, by: interaction.user.id });
          if (r.error) return interaction.reply(failure(r.error));
          return interaction.reply(success(`${r.inGame ? 'Aviso enviado para a cidade (aparece em até 15 segundos)' : 'A cidade não está conectada agora: o aviso não foi para o jogo'}${r.posted ? ` e postado em <#${ch.id}>` : ''}.`));
        }
        case 'manutencao': {
          const on = opt.getBoolean('ligar');
          const r = await setMaintenance(g, on, { reason: opt.getString('motivo') ?? '', kick: !!opt.getBoolean('expulsar'), by: interaction.user.id });
          return interaction.reply(success(on ? `Manutenção **ligada**: só a equipe entra na cidade.${r.kicked ? ` ${r.kicked} pessoa(s) saindo agora.` : ''}` : 'Manutenção **desligada**: a cidade está aberta de novo.'));
        }
        case 'painel': {
          const kind = opt.getString('qual');
          const ch = interaction.channel;
          if (!ch?.isTextBased?.()) return interaction.reply(failure('Use este comando num canal de texto.'));
          await interaction.deferReply({ flags: EPH });
          try {
            await postPanel(g, kind, ch);
          } catch (err) {
            return interaction.editReply(forEdit(failure(`Não consegui publicar aqui: ${err.message}`)));
          }
          return interaction.editReply(forEdit(success(kind === 'status' ? 'Painel de status publicado. Ele se atualiza sozinho.' : 'Painel de whitelist publicado.')));
        }
        default:
          return interaction.reply(failure('Opção desconhecida.'));
      }
    },

    async component(interaction, action, args) {
      const g = interaction.guild;
      const m = interaction.member;
      switch (action) {
        case 'refresh': {
          if (!hasResource(g.id) && cfgOf(g.id).address) await refreshPublic(g, { force: true }).catch(() => null);
          markDirty(g.id);
          return interaction.update({ components: statusPayload(g).components });
        }
        case 'players':
          return interaction.reply(playersPayload(g));
        case 'wl':
        case 'wlnext': {
          const r = openWhitelist(m, { next: action === 'wlnext' });
          if (r.error) return interaction.reply(failure(r.error));
          return interaction.showModal(r.modal);
        }
        case 'wlme':
          return interaction.reply(myWhitelist(m));
        case 'wlok': {
          if (!canReview(m)) return interaction.reply(failure('Só a equipe da cidade decide as whitelists.'));
          await interaction.deferReply({ flags: EPH });
          const r = await decideWhitelist(g, args[0], { ok: true, by: interaction.user.id });
          if (r.error) return interaction.editReply(forEdit(failure(r.error)));
          return interaction.editReply(forEdit(success(`Whitelist de <@${args[0]}> aprovada.${r.warn?.length ? `\n-# ${r.warn.join(' ')}` : ''}`)));
        }
        case 'wlno':
          if (!canReview(m)) return interaction.reply(failure('Só a equipe da cidade decide as whitelists.'));
          return interaction.showModal(modal(`cidade:wlnowhy:${args[0]}`, 'Recusar whitelist', [label('Motivo (vai por DM)', textInput({ id: 'reason', paragraph: true, max: 500, required: false, placeholder: 'Ex.: história muito curta' }))]));
        default:
          return null;
      }
    },

    async modal(interaction, action, args) {
      const g = interaction.guild;
      if (action === 'wl') {
        await interaction.deferReply({ flags: EPH });
        const r = await submitWhitelistPage(interaction, Number(args[0]) || 0);
        if (r.reply?.error) return interaction.editReply(forEdit(failure(r.reply.error)));
        if (r.next) {
          return interaction.editReply(
            forEdit(card({ body: `${cEmoji(g.id, 'correct')} Parte **${r.next.page} de ${r.next.total}** enviada. Clique em **Continuar** para responder o resto.`, color: COLORS.info, buttons: [cButton(g.id, 'wlNext', 'cidade:wlnext')] })),
          );
        }
        const d = r.done;
        const c = cfgOf(g.id).whitelist;
        if (d.status === 'approved') return interaction.editReply(forEdit(success(`Whitelist **aprovada**${d.score ? ` (${d.score.pct}% de acertos)` : ''}! Já pode entrar na cidade.`)));
        if (d.status === 'refused') return interaction.editReply(forEdit(failure(`Whitelist **recusada**. ${d.reason}${c.cooldownHours > 0 ? `\nVocê pode tentar de novo ${ts(Date.now() + c.cooldownHours * 3_600_000, 'R')}.` : ''}`)));
        return interaction.editReply(forEdit(success(`Whitelist **enviada**! A equipe vai analisar ${c.dm ? 'e você recebe a resposta por DM' : 'em breve'}. Veja como está em **Minha whitelist**.`)));
      }
      if (action === 'wlnowhy') {
        if (!canReview(interaction.member)) return interaction.reply(failure('Só a equipe da cidade decide as whitelists.'));
        const reason = String(readModal(interaction).reason ?? '').trim();
        await interaction.deferReply({ flags: EPH });
        const r = await decideWhitelist(g, args[0], { ok: false, by: interaction.user.id, reason });
        if (r.error) return interaction.editReply(forEdit(failure(r.error)));
        return interaction.editReply(forEdit(success(`Whitelist de <@${args[0]}> recusada.`)));
      }
      return null;
    },
  },
];

