// /draft — draft de League of Legends com os 10 da call. Só existe nos servidores onde o dono do bot
// liberou (ownerFeature) e só usa quem tem um dos cargos escolhidos no painel (Draft LoL).
import { SlashCommandBuilder } from 'discord.js';
import { card, success, failure, row, userSelect, stringSelect, v2, container, text, sep, forEdit, button, Style, COLORS } from '../lib/ui.js';
import { log } from '../lib/logger.js';
import {
  FORMATS, TEAM_NAME, cfgOf, canStart, createDraft, getDraft, saveDraft, draftMessage, draftUrl, runHost, liveDraftOf, loadChampions, gameOf,
  hasCaptains, captainOf, captainTeam,
} from '../modules/draft.js';

const EPH = 64;
const pending = new Map(); // seleção de quem falta (some depois de 15 min)
const PENDING_TTL = 15 * 60_000;
const rid = () => Math.random().toString(36).slice(2, 10);

const playerOf = (member, user) => ({
  id: user?.id ?? member?.id,
  name: member?.displayName ?? member?.nick ?? user?.globalName ?? user?.username ?? 'jogador',
  avatar: member?.displayAvatarURL?.({ extension: 'png', size: 64 }) ?? user?.displayAvatarURL?.({ extension: 'png', size: 64 }) ?? null,
});

/** Quem está na call de quem usou o comando (sem bots). */
function voicePlayers(member) {
  const ch = member?.voice?.channel;
  if (!ch) return { channel: null, list: [] };
  return { channel: ch, list: [...ch.members.values()].filter((m) => !m.user.bot).map((m) => playerOf(m, m.user)) };
}

const mentions = (list) => list.map((p) => `<@${p.id}>`).join(' ');

/** Mensagem de "faltam pessoas": quem já está e um menu para escolher o resto. */
function pickMessage(p) {
  const missing = 10 - p.base.length;
  const head = p.reason === 'none'
    ? `## ⚔️ Draft de LoL\nVocê não está numa call. Selecione as **10 pessoas** do draft.`
    : p.reason === 'many'
      ? `## ⚔️ Draft de LoL\nSua call tem **${p.voiceCount} pessoas**, mais que 10. Selecione as **10 pessoas** que vão jogar.`
      : `## ⚔️ Draft de LoL\nSua call tem só **${p.base.length} de 10 pessoas**. Selecione ${missing === 1 ? '**a pessoa que falta**' : `as **${missing} pessoas que faltam**`}.`;
  const blocks = [text(head)];
  if (p.base.length) blocks.push(text(`**Já estão:** ${mentions(p.base)}`));
  if (p.error) blocks.push(text(`❌ ${p.error}`));
  blocks.push(
    row(userSelect({ id: `draft:pick:${p.id}`, placeholder: missing === 1 ? 'Quem falta…' : `Escolha ${missing} pessoas…`, min: missing, max: missing })),
    row(button({ id: `draft:cancel:${p.id}`, label: 'Cancelar', style: Style.Secondary })),
  );
  return v2([container(blocks, { accent: COLORS.warning })], { ephemeral: true, mentions: [] });
}

/** Resposta só para quem organizou: links e o que dá para fazer. */
function hostReply(d) {
  const caps = hasCaptains(d);
  const team = caps ? null : d.teams.a.includes(d.hostId) ? 'a' : d.teams.b.includes(d.hostId) ? 'b' : null;
  const capTeam = caps ? captainTeam(d, d.hostId) : null;
  const body = [
    `Draft criado: ${TEAM_NAME.a} × ${TEAM_NAME.b}, ${FORMATS[d.format].label}${d.fearless ? ', fearless' : ''}.`,
    capTeam
      ? `Seu link de organizador (você é capitão do ${TEAM_NAME[capTeam]}) deixa banir e escolher pelo seu time, mudar os times, dizer quem venceu e encerrar. **Não mande para ninguém.**`
      : `Seu link de organizador${team ? ` (você joga no ${TEAM_NAME[team]})` : ''} deixa mudar os times, dizer quem venceu e encerrar, também pelo site. **Não mande para ninguém.**`,
    caps
      ? `⭐ Capitães: <@${captainOf(d, 'a')}> no ${TEAM_NAME.a} e <@${captainOf(d, 'b')}> no ${TEAM_NAME.b}. Só eles abrem os botões **Link do Time 1** e **Link do Time 2** da mensagem e fazem os banimentos e as escolhas.`
      : 'Cada jogador pega o link do time dele no botão **Meu link** da mensagem do draft.',
  ].join('\n');
  return card({ title: '⚔️ Seu draft', body, color: COLORS.success, ephemeral: true, buttons: [button({ url: draftUrl(d, d.tokens.host), label: 'Abrir como organizador', emoji: '🛠️' })] });
}

/** Manda o draft no canal (se o bot não puder mandar ali, responde na própria conversa). */
async function postDraft(interaction, d) {
  const payload = draftMessage(d);
  payload.allowedMentions = { users: [...d.teams.a, ...d.teams.b], parse: [] };
  let msg = await interaction.channel?.send(payload).catch(() => null);
  if (!msg) msg = await interaction.followUp({ ...payload, flags: payload.flags }).catch((e) => log.warn(`[draft] não consegui mandar o draft: ${e.message}`));
  if (msg) {
    d.messageId = msg.id;
    d.channelId = msg.channelId ?? interaction.channelId;
    saveDraft(d);
  }
}

async function create(interaction, p, players) {
  await loadChampions();
  let d;
  try {
    d = createDraft({
      guildId: interaction.guildId,
      guildName: interaction.guild?.name ?? '',
      channelId: interaction.channelId,
      host: { id: interaction.user.id, name: interaction.member?.displayName ?? interaction.user.username },
      players,
      pairs: p.pairs,
      captains: p.captains,
      format: p.format,
      fearless: p.fearless,
    });
  } catch (err) {
    return { error: err.message };
  }
  await postDraft(interaction, d);
  return { draft: d };
}

/** Interação de quem não é o organizador. */
const notHost = (interaction) => interaction.reply(failure('Só quem começou o draft pode fazer isso.'));

function loadFor(interaction, id) {
  const d = getDraft(id);
  if (!d || d.guildId !== interaction.guildId) return null;
  return d;
}

/** Painel de edição (só o organizador vê). */
function editPanel(d, note = null) {
  const g = gameOf(d);
  const name = (id) => d.players[id]?.name ?? id;
  const opts = (team) => d.teams[team].map((id) => ({ label: name(id), value: id, description: TEAM_NAME[team] }));
  const blocks = [
    text(`## ✏️ Editar draft\n${TEAM_NAME.a}: ${d.teams.a.map(name).join(', ')}\n${TEAM_NAME.b}: ${d.teams.b.map(name).join(', ')}\nPlacar **${d.score.a} × ${d.score.b}** · ${FORMATS[d.format].label} · jogo ${g.n}`),
  ];
  if (note) blocks.push(text(note));
  blocks.push(
    sep(),
    row(stringSelect({ id: `draft:swap:${d.id}`, placeholder: 'Trocar duas pessoas de time (uma de cada)…', min: 2, max: 2, options: [...opts('a'), ...opts('b')] })),
    row(stringSelect({ id: `draft:out:${d.id}`, placeholder: 'Substituir alguém (quem sai)…', options: [...opts('a'), ...opts('b')] })),
    row(stringSelect({ id: `draft:format:${d.id}`, placeholder: 'Formato da série', options: Object.entries(FORMATS).map(([k, f]) => ({ label: `Série ${f.label}`, value: k, default: k === d.format })) })),
    row(
      button({ id: `draft:reshuffle:${d.id}`, label: 'Sortear times de novo', emoji: '🎲', disabled: !!(d.score.a || d.score.b) }),
      button({ id: `draft:reset:${d.id}`, label: `Recomeçar draft do jogo ${g.n}`, emoji: '🔄' }),
      button({ id: `draft:undo:${d.id}`, label: 'Desfazer resultado', emoji: '↩️', disabled: !d.games.some((x) => x.winner) }),
    ),
    row(button({ url: draftUrl(d, d.tokens.host), label: 'Abrir como organizador', emoji: '🛠️' })),
  );
  return v2([container(blocks, { accent: COLORS.info })], { ephemeral: true, mentions: [] });
}

export default [
  {
    category: 'utilitarios',
    module: 'draft',
    ownerFeature: 'draft',
    isNew: true,
    usage: ['/draft', '/draft formato:MD3', '/draft oposto1:@ana oposto2:@bia', '/draft formato:MD5 fearless:true'],
    details:
      'Entre na call com as 10 pessoas e use **/draft**: o bot sorteia dois times de 5 e manda o link do draft (banimentos e escolhas como no LoL). Faltou gente? Ele avisa e pede para você escolher quem falta. **oposto1** e **oposto2** viram capitães: ficam em times diferentes e só os dois abrem o link do time para banir e escolher. Só quem começou o draft diz quem venceu, edita os times e encerra.',
    data: new SlashCommandBuilder()
      .setName('draft')
      .setDescription('Sorteia os 10 da sua call em dois times e abre um draft de League of Legends.')
      .addStringOption((o) =>
        o
          .setName('formato')
          .setDescription('Quantos jogos a série tem')
          .addChoices({ name: 'MD1 (1 jogo)', value: 'bo1' }, { name: 'MD3 (quem ganhar 2)', value: 'bo3' }, { name: 'MD5 (quem ganhar 3)', value: 'bo5' }),
      )
      .addUserOption((o) => o.setName('oposto1').setDescription('Capitão de um time: fica contra o oposto2 e só ele bane e escolhe'))
      .addUserOption((o) => o.setName('oposto2').setDescription('Capitão do outro time: fica contra o oposto1 e só ele bane e escolhe'))
      .addBooleanOption((o) => o.setName('fearless').setDescription('Campeão escolhido num jogo não pode ser usado de novo na série')),

    async execute(interaction) {
      if (!canStart(interaction.member)) return interaction.reply(failure('Você não tem um dos cargos que podem usar /draft (painel do site → Draft LoL).'));
      const live = liveDraftOf(interaction.guildId, interaction.user.id);
      if (live)
        return interaction.reply(
          failure('Você já tem um draft rolando. Encerre ele antes de começar outro.', {
            buttons: [button({ url: draftUrl(live, live.tokens.host), label: 'Abrir meu draft', emoji: '🛠️' }), button({ id: `draft:end:${live.id}`, label: 'Encerrar', emoji: '⛔', style: Style.Danger })],
          }),
        );
      const o1 = interaction.options.getUser('oposto1');
      const o2 = interaction.options.getUser('oposto2');
      if (!!o1 !== !!o2) return interaction.reply(failure('Para deixar duas pessoas em times opostos, escolha as duas: **oposto1** e **oposto2**.'));
      if (o1 && o1.id === o2.id) return interaction.reply(failure('**oposto1** e **oposto2** precisam ser pessoas diferentes.'));
      if (o1?.bot || o2?.bot) return interaction.reply(failure('Bots não jogam o draft.'));
      const c = cfgOf(interaction.guildId);
      const p = {
        id: rid(),
        guildId: interaction.guildId,
        hostId: interaction.user.id,
        format: interaction.options.getString('formato') ?? c.format,
        fearless: interaction.options.getBoolean('fearless') ?? !!c.fearless,
        pairs: o1 ? [[o1.id, o2.id]] : [],
        captains: o1 ? [o1.id, o2.id] : null, // oposto1 e oposto2 viram os capitães
        base: [],
        at: Date.now(),
      };
      const { channel, list } = voicePlayers(interaction.member);
      if (channel && list.length === 10) {
        // a call tem exatamente 10: já sorteia
        const need = p.pairs.flat().filter((id) => !list.some((x) => x.id === id));
        if (need.length) return interaction.reply(failure(`Fora da sua call: ${need.map((id) => `<@${id}>`).join(' ')}. Escolha para **oposto1** e **oposto2** pessoas que vão jogar.`));
        await interaction.deferReply({ flags: EPH });
        const r = await create(interaction, p, list);
        return interaction.editReply(forEdit(r.error ? failure(r.error) : hostReply(r.draft)));
      }
      p.reason = !channel ? 'none' : list.length > 10 ? 'many' : 'few';
      p.voiceCount = list.length;
      p.base = p.reason === 'few' ? list : [];
      pending.set(p.id, p);
      setTimeout(() => pending.delete(p.id), PENDING_TTL).unref?.();
      return interaction.reply(pickMessage(p));
    },

    async component(interaction, action, [id, extra]) {
      // ── escolha de quem falta (antes do draft existir) ──
      if (action === 'pick' || action === 'cancel') {
        const p = pending.get(id);
        if (!p) return interaction.update(forEdit(failure('Essa seleção expirou. Use /draft de novo.')));
        if (p.hostId !== interaction.user.id) return interaction.reply(failure('Só quem usou o /draft escolhe as pessoas.'));
        if (action === 'cancel') {
          pending.delete(id);
          return interaction.update(forEdit(success('Draft cancelado.')));
        }
        const chosen = interaction.values.map((uid) => playerOf(interaction.members?.get(uid), interaction.users?.get(uid)));
        const bots = interaction.values.filter((uid) => interaction.users?.get(uid)?.bot);
        const dup = chosen.filter((x) => p.base.some((b) => b.id === x.id));
        if (bots.length || dup.length) {
          p.error = bots.length ? 'Bots não jogam o draft. Escolha só pessoas.' : `Já na lista: ${mentions(dup)}. Escolha quem ainda não está.`;
          return interaction.update(forEdit(pickMessage(p)));
        }
        const players = [...p.base, ...chosen];
        const outside = p.pairs.flat().filter((uid) => !players.some((x) => x.id === uid));
        if (outside.length) {
          p.error = `Quem você escolheu em oposto1/oposto2 precisa estar entre os 10. Faltou: ${outside.map((uid) => `<@${uid}>`).join(' ')}`;
          return interaction.update(forEdit(pickMessage(p)));
        }
        await interaction.deferUpdate();
        const r = await create(interaction, p, players);
        if (r.error) {
          p.error = r.error;
          return interaction.editReply(forEdit(pickMessage(p)));
        }
        pending.delete(id);
        return interaction.editReply(forEdit(hostReply(r.draft)));
      }

      const d = loadFor(interaction, id);
      if (!d) return interaction.reply(failure('Esse draft não existe mais.'));

      // ── draft com capitães: cada botão de link só abre para o capitão daquele time ──
      if ((action === 'cap' || action === 'link') && hasCaptains(d)) {
        const uid = interaction.user.id;
        const mine = captainTeam(d, uid);
        const want = action === 'cap' ? (extra === 'a' || extra === 'b' ? extra : null) : mine;
        if (d.status !== 'live') return interaction.reply(failure('Este draft já foi encerrado.'));
        if (want && mine === want) {
          const body = `Você é capitão do **${TEAM_NAME[want]}**. Só você tem este link: abra para dar Pronto, banir e escolher os campeões quando for a vez do seu time. Combine as escolhas com o time na call.`;
          return interaction.reply(card({ title: '⭐ Link do capitão', body, ephemeral: true, buttons: [button({ url: draftUrl(d, d.tokens[want]), label: `Abrir como ${TEAM_NAME[want]}`, emoji: '🎮' })] }));
        }
        const who = want ? `Só <@${captainOf(d, want)}> (capitão do ${TEAM_NAME[want]}) pode abrir este link.` : `Neste draft só os capitães escolhem: <@${captainOf(d, 'a')}> no ${TEAM_NAME.a} e <@${captainOf(d, 'b')}> no ${TEAM_NAME.b}.`;
        if (uid === d.hostId) {
          // quem organiza (sem ser o capitão daquele time) recebe o link de organizador
          return interaction.reply(card({ title: '🛠️ Seu link do draft', body: `${who}\nVocê organiza: use o seu link de organizador para acompanhar, dizer quem venceu e mexer nos times.`, ephemeral: true, buttons: [button({ url: draftUrl(d, d.tokens.host), label: 'Abrir como organizador', emoji: '🛠️' })] }));
        }
        return interaction.reply(failure(`${who}\nDá para assistir pelo botão **Abrir draft**.`));
      }

      // ── qualquer jogador: pegar o link do próprio time ──
      if (action === 'link' || action === 'cap') {
        const team = d.teams.a.includes(interaction.user.id) ? 'a' : d.teams.b.includes(interaction.user.id) ? 'b' : null;
        const isHost = interaction.user.id === d.hostId;
        if (!team && !isHost) return interaction.reply(failure('Você não está neste draft. Dá para assistir pelo botão **Abrir draft**.'));
        const buttons = [];
        if (isHost) buttons.push(button({ url: draftUrl(d, d.tokens.host), label: 'Abrir como organizador', emoji: '🛠️' }));
        else buttons.push(button({ url: draftUrl(d, d.tokens[team]), label: `Abrir como ${TEAM_NAME[team]}`, emoji: '🎮' }));
        const body = team
          ? `Você está no **${TEAM_NAME[team]}**. Abra o link para dar Pronto, banir e escolher os campeões quando for a vez do seu time. Qualquer um do time pode fazer as escolhas, então combinem na call.`
          : 'Você é quem organiza este draft (sem jogar).';
        return interaction.reply(card({ title: '🎮 Seu link do draft', body, ephemeral: true, buttons }));
      }

      // ── daqui pra baixo, só quem começou o draft ──
      if (interaction.user.id !== d.hostId) return notHost(interaction);

      const reply = (r, { panel = false } = {}) => {
        if (r.error) return interaction.reply(failure(r.error));
        if (panel) return interaction.update(forEdit(editPanel(d, `✅ ${r.msg}`)));
        return interaction.reply(success(r.msg ?? 'Pronto.'));
      };

      switch (action) {
        case 'win': {
          const r = runHost(d, 'winner', { team: extra });
          if (r.error) return interaction.reply(failure(r.error));
          return interaction.reply(success(r.msg, { buttons: [button({ id: `draft:undo:${d.id}`, label: 'Desfazer (cliquei errado)', emoji: '↩️' })] }));
        }
        case 'undo':
          return reply(runHost(d, 'undo'));
        case 'edit':
          if (d.status !== 'live') return interaction.reply(failure('Este draft já foi encerrado.'));
          return interaction.reply(editPanel(d));
        case 'end':
          if (d.status !== 'live') return interaction.reply(failure('Este draft já foi encerrado.'));
          return interaction.reply(
            card({
              body: `Encerrar o draft agora? O placar fica **${d.score.a} × ${d.score.b}** e ninguém mais mexe nele.`,
              color: COLORS.danger,
              ephemeral: true,
              buttons: [button({ id: `draft:endok:${d.id}`, label: 'Encerrar draft', emoji: '⛔', style: Style.Danger })],
            }),
          );
        case 'endok': {
          const r = runHost(d, 'end');
          if (r.error) return interaction.update(forEdit(failure(r.error)));
          return interaction.update(forEdit(success('Draft encerrado.')));
        }
        case 'reshuffle':
        case 'reset':
          return reply(runHost(d, action), { panel: true });
        case 'format':
          return reply(runHost(d, 'format', { format: interaction.values[0] }), { panel: true });
        case 'swap': {
          const [x, y] = interaction.values;
          return reply(runHost(d, 'swap', { x, y }), { panel: true });
        }
        case 'out': {
          const out = interaction.values[0];
          return interaction.update(
            forEdit(
              v2(
                [
                  container(
                    [
                      text(`## 🔁 Substituir ${d.players[out]?.name ?? 'jogador'}\nEscolha quem entra no lugar (fica no mesmo time).`),
                      row(userSelect({ id: `draft:in:${d.id}:${out}`, placeholder: 'Quem entra…' })),
                      row(button({ id: `draft:back:${d.id}`, label: 'Voltar' })),
                    ],
                    { accent: COLORS.info },
                  ),
                ],
                { ephemeral: true },
              ),
            ),
          );
        }
        case 'in': {
          const uid = interaction.values[0];
          const u = interaction.users?.get(uid);
          if (u?.bot) return interaction.reply(failure('Bots não jogam o draft.'));
          return reply(runHost(d, 'replace', { out: extra, player: playerOf(interaction.members?.get(uid), u) }), { panel: true });
        }
        case 'back':
          return interaction.update(forEdit(editPanel(d)));
        default:
          return interaction.reply(failure('Ação desconhecida.'));
      }
    },
  },
];
