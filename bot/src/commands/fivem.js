import { SlashCommandBuilder } from 'discord.js';
import { success, failure, forEdit, readModal, modal, label, textInput, card, COLORS } from '../lib/ui.js';
import { ts } from '../lib/util.js';
import {
  cfgOf, itemsOf, isLeader, isMember, canApproveFarm, canApproveRecruit, canWithdraw, canDeposit, canCreateAction, canOrder,
  farmModal, submitFarm, decideFarm, parseQty, metaView, rankingView, absenceModal, requestAbsence, decideAbsence,
  chestModal, moveStock, chestHistoryView, panelPayload, startShift, togglePause, endShift, pontoView, pontoRankingView,
  recruitModal, submitRecruit, decideRecruit, fichaView, giveAdv, removeAdv, createAction, actionJoin, actionLeave, actionFinish,
  actionPayload, actionOf, orderModal, createOrder, setOrderStatus, orderPayload, ordersView, closeNow, postPanel, fmtH, cardEmoji,
} from '../modules/fivem.js';
import { cityPayload, refreshCity, cityState, postCityPanel } from '../modules/cidade.js';

const off = (what) => failure(`${what} está desligado neste servidor (painel → FiveM).`);
const noItems = () => failure('Nenhum item cadastrado ainda. A liderança cadastra no painel do site → FiveM → Farm e metas.');
const leaderOnly = () => failure('Só a liderança da facção pode fazer isso.');
const reasonModal = (id, title, labelText, required = true) => modal(id, title, [label(labelText, textInput({ id: 'reason', paragraph: true, max: 300, required }))]);

const farm = {
  category: 'fivem',
  module: 'fivem',
  isNew: true,
  usage: ['/farm registrar [membro]', '/farm meta [membro]', '/farm ranking', '/farm bau', '/farm ausencia', '/farm fechar'],
  details:
    'Farm da facção com meta por semana (ou quinzena/mês) e por cargo. A pessoa registra a entrega com print, a liderança aprova, o item entra no baú e o ranking se atualiza sozinho. No fechamento sai o relatório e quem não bateu a meta leva advertência.',
  data: new SlashCommandBuilder()
    .setName('farm')
    .setDescription('Farm, metas e baú da facção (FiveM).')
    .addSubcommand((s) => s.setName('registrar').setDescription('Registra uma entrega de farm').addUserOption((o) => o.setName('membro').setDescription('Liderança: lançar para outra pessoa (já aprovado)')))
    .addSubcommand((s) => s.setName('meta').setDescription('Mostra o progresso da meta').addUserOption((o) => o.setName('membro').setDescription('De quem (padrão: você)')))
    .addSubcommand((s) => s.setName('ranking').setDescription('Quem mais farmou no período'))
    .addSubcommand((s) => s.setName('bau').setDescription('Mostra o estoque do baú'))
    .addSubcommand((s) => s.setName('ausencia').setDescription('Justifica uma ausência (a meta diminui pelos dias fora)'))
    .addSubcommand((s) => s.setName('fechar').setDescription('Liderança: fecha o período agora e manda o relatório')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const g = interaction.guild;
    const c = cfgOf(g.id);
    if (sub === 'bau') {
      if (!c.chest.enabled) return interaction.reply(off('O baú'));
      const p = panelPayload(g, 'chest');
      return interaction.reply({ ...p, flags: p.flags | 64 });
    }
    if (sub === 'fechar') {
      if (!isLeader(interaction.member)) return interaction.reply(leaderOnly());
      await interaction.deferReply({ flags: 64 });
      const r = await closeNow(g, interaction.user);
      return interaction.editReply(forEdit(success(r?.empty ? 'Período fechado. Não tinha nada para relatar; um período novo começou agora.' : `Período fechado! Bateram a meta: **${r?.passed ?? 0}** • não bateram: **${r?.failed ?? 0}** • ausentes: **${r?.away ?? 0}**. O relatório foi para o canal escolhido no painel.`)));
    }
    if (!c.farm.enabled) return interaction.reply(off('O farm'));
    if (sub === 'meta') {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      const member = await g.members.fetch(user.id).catch(() => null);
      return interaction.reply(metaView(g, member, user));
    }
    if (sub === 'ranking') return interaction.reply(rankingView(g));
    if (sub === 'ausencia') {
      if (!c.farm.absence) return interaction.reply(off('A justificativa de ausência'));
      return interaction.showModal(absenceModal());
    }
    if (sub === 'registrar') {
      if (!itemsOf(g.id).length) return interaction.reply(noItems());
      const target = interaction.options.getUser('membro');
      if (target && target.id !== interaction.user.id) {
        if (!canApproveFarm(interaction.member)) return interaction.reply(failure('Só quem aprova o farm pode lançar para outra pessoa.'));
        return interaction.showModal(farmModal(g.id, target));
      }
      if (!isMember(interaction.member)) return interaction.reply(failure('Só membros da facção registram farm.'));
      return interaction.showModal(farmModal(g.id));
    }
  },

  async component(interaction, action, args) {
    const g = interaction.guild;
    const c = cfgOf(g.id);
    if (!c.enabled) return interaction.reply(off('A FiveM'));
    const m = interaction.member;
    switch (action) {
      case 'reg':
        if (!c.farm.enabled) return interaction.reply(off('O farm'));
        if (!itemsOf(g.id).length) return interaction.reply(noItems());
        if (!isMember(m)) return interaction.reply(failure('Só membros da facção registram farm.'));
        return interaction.showModal(farmModal(g.id));
      case 'meta':
        return interaction.reply(metaView(g, m));
      case 'aus':
        if (!c.farm.absence) return interaction.reply(off('A justificativa de ausência'));
        return interaction.showModal(absenceModal());
      case 'ok': {
        if (!canApproveFarm(m)) return interaction.reply(failure('Só a liderança aprova o farm.'));
        await interaction.deferReply({ flags: 64 });
        const r = await decideFarm(g, args[0], interaction.user, { ok: true });
        return interaction.editReply(forEdit(r.error ? failure(r.error) : success(`Farm #${args[0]} aprovado (${r.req.qty}).`)));
      }
      case 'adj':
        if (!canApproveFarm(m)) return interaction.reply(failure('Só a liderança aprova o farm.'));
        return interaction.showModal(modal(`farm:adjq:${args[0]}`, `Ajustar farm #${args[0]}`, [label('Quantidade certa', textInput({ id: 'qty', max: 9, placeholder: 'Ex.: 120' }))]));
      case 'no':
        if (!canApproveFarm(m)) return interaction.reply(failure('Só a liderança aprova o farm.'));
        return interaction.showModal(reasonModal(`farm:nowhy:${args[0]}`, `Recusar farm #${args[0]}`, 'Motivo (vai por DM)', false));
      case 'ausok':
      case 'ausno': {
        if (!canApproveFarm(m)) return interaction.reply(failure('Só a liderança decide as ausências.'));
        const ok = action === 'ausok';
        const r = await decideAbsence(g, args[0], interaction.user, ok);
        if (r.error) return interaction.reply(failure(r.error));
        return interaction.update(
          forEdit(card({ body: `${[cardEmoji(g.id, 'absence'), ok ? `**Ausência aprovada** — <@${args[0]}> por ${r.req.days} dia(s), até ${ts(r.until, 'D')}` : `**Ausência recusada** — <@${args[0]}>`].filter(Boolean).join(' ')}\n**Motivo:** ${r.req.reason || '—'}\n-# Decidido por ${interaction.user} ${ts(Date.now(), 'R')}`, color: ok ? COLORS.success : COLORS.danger })),
        );
      }
      case 'dep':
      case 'ret':
        if (!c.chest.enabled) return interaction.reply(off('O baú'));
        if (!itemsOf(g.id).length) return interaction.reply(noItems());
        if (action === 'dep' ? !canDeposit(m) : !canWithdraw(m)) return interaction.reply(failure(action === 'dep' ? 'Seu cargo não deposita no baú.' : 'Só a liderança (ou os cargos liberados) retira do baú.'));
        return interaction.showModal(chestModal(action, g.id));
      case 'hist':
        return interaction.reply(chestHistoryView(g));
      default:
        return null;
    }
  },

  async modal(interaction, action, args) {
    const g = interaction.guild;
    const v = readModal(interaction);
    if (action === 'send') {
      const forId = args[0] ?? null;
      let member = interaction.member;
      let by = null;
      if (forId) {
        if (!canApproveFarm(interaction.member)) return interaction.reply(failure('Só quem aprova o farm pode lançar para outra pessoa.'));
        member = await g.members.fetch(forId).catch(() => null);
        if (!member) return interaction.reply(failure('Essa pessoa não está mais no servidor.'));
        by = interaction.user;
      }
      await interaction.deferReply({ flags: 64 });
      const r = await submitFarm(g, member, { itemId: v.item?.[0], qty: parseQty(v.qty), note: String(v.note ?? '').trim(), proof: v.proof?.[0] ?? null }, by);
      if (r.error) return interaction.editReply(forEdit(failure(r.error)));
      return interaction.editReply(forEdit(success(r.approved ? `Farm #${r.req.id} registrado${by ? ` para ${member}` : ''}: **${r.req.qty}** já conta na meta.` : `Farm #${r.req.id} enviado! A liderança vai conferir em <#${r.channel.id}>. Você recebe ${cfgOf(g.id).farm.dm ? 'uma DM' : 'o resultado'} quando decidirem.`)));
    }
    if (action === 'adjq' || action === 'nowhy') {
      if (!canApproveFarm(interaction.member)) return interaction.reply(failure('Só a liderança aprova o farm.'));
      const qty = action === 'adjq' ? parseQty(v.qty) : null;
      if (action === 'adjq' && !qty) return interaction.reply(failure('Quantidade inválida.'));
      await interaction.deferReply({ flags: 64 });
      const r = await decideFarm(g, args[0], interaction.user, action === 'adjq' ? { ok: true, qty } : { ok: false, reason: String(v.reason ?? '').trim() });
      return interaction.editReply(forEdit(r.error ? failure(r.error) : success(action === 'adjq' ? `Farm #${args[0]} aprovado com **${qty}**.` : `Farm #${args[0]} recusado.`)));
    }
    if (action === 'ausreq') {
      await interaction.deferReply({ flags: 64 });
      const r = await requestAbsence(g, interaction.member, v.days, String(v.reason ?? '').trim());
      return interaction.editReply(forEdit(r.error ? failure(r.error) : success(`Pedido de ausência de **${r.days} dia(s)** enviado para a liderança.`)));
    }
    if (action === 'chest') {
      const kind = args[0];
      const qty = parseQty(v.qty);
      if (!qty) return interaction.reply(failure('Quantidade inválida.'));
      if (kind === 'ret' ? !canWithdraw(interaction.member) : !canDeposit(interaction.member)) return interaction.reply(failure('Você não pode mexer no baú.'));
      await interaction.deferReply({ flags: 64 });
      const r = await moveStock(g, { itemId: v.item?.[0], qty: kind === 'ret' ? -qty : qty, by: interaction.user, reason: String(v.reason ?? '').trim(), kind });
      return interaction.editReply(forEdit(r.error ? failure(r.error) : success(`${kind === 'ret' ? 'Retirado' : 'Depositado'}: **${qty} ${r.item.name}**. Agora tem **${r.after}** no baú.`)));
    }
  },
};

const ponto = {
  category: 'fivem',
  module: 'fivem',
  isNew: true,
  usage: ['/ponto iniciar', '/ponto pausar', '/ponto encerrar [membro]', '/ponto ver [membro]', '/ponto ranking'],
  details: 'Bate-ponto ao vivo: iniciar, pausar, retomar e encerrar, com cargo "Em serviço", ranking de horas por período e meta de horas. Pode exigir estar em call (sair pausa sozinho) e fecha sozinho quem esquecer aberto.',
  data: new SlashCommandBuilder()
    .setName('ponto')
    .setDescription('Bate-ponto da facção (FiveM).')
    .addSubcommand((s) => s.setName('iniciar').setDescription('Abre o seu ponto (entra em serviço)'))
    .addSubcommand((s) => s.setName('pausar').setDescription('Pausa ou retoma o seu ponto'))
    .addSubcommand((s) => s.setName('encerrar').setDescription('Fecha o ponto e soma as horas').addUserOption((o) => o.setName('membro').setDescription('Liderança: fechar o ponto de outra pessoa')))
    .addSubcommand((s) => s.setName('ver').setDescription('Horas no período e no total').addUserOption((o) => o.setName('membro').setDescription('De quem (padrão: você)')))
    .addSubcommand((s) => s.setName('ranking').setDescription('Quem mais bateu ponto no período')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const g = interaction.guild;
    if (!cfgOf(g.id).ponto.enabled) return interaction.reply(off('O bate-ponto'));
    if (sub === 'ver') {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      return interaction.reply(pontoView(g, user, await g.members.fetch(user.id).catch(() => null)));
    }
    if (sub === 'ranking') return interaction.reply(pontoRankingView(g));
    if (sub === 'iniciar') return reply(interaction, await startShift(g, interaction.member), 'Ponto aberto! Bom serviço. 🟢');
    if (sub === 'pausar') {
      const r = await togglePause(g, interaction.member);
      return reply(interaction, r, r.paused ? 'Ponto pausado. ⏸️' : 'Ponto retomado. ▶️');
    }
    if (sub === 'encerrar') {
      const target = interaction.options.getUser('membro');
      if (target && target.id !== interaction.user.id && !isLeader(interaction.member)) return interaction.reply(leaderOnly());
      const id = target?.id ?? interaction.user.id;
      const r = await endShift(g, id, target && target.id !== interaction.user.id ? { by: interaction.user, reason: 'fechado pela liderança' } : {});
      return reply(interaction, r, r.ok ? `Ponto encerrado${target ? ` de ${target}` : ''}: **${fmtH(r.secs)}**${r.capped ? ' (limite)' : ''}. No período: **${fmtH(r.week)}**.` : '');
    }
  },

  async component(interaction, action) {
    const g = interaction.guild;
    if (!cfgOf(g.id).enabled || !cfgOf(g.id).ponto.enabled) return interaction.reply(off('O bate-ponto'));
    const m = interaction.member;
    if (action === 'start') return reply(interaction, await startShift(g, m), 'Ponto aberto! Bom serviço. 🟢');
    if (action === 'pause') {
      const r = await togglePause(g, m);
      return reply(interaction, r, r.paused ? 'Ponto pausado. ⏸️ Clique de novo para retomar.' : 'Ponto retomado. ▶️');
    }
    if (action === 'end') {
      const r = await endShift(g, m.id);
      return reply(interaction, r, r.ok ? `Ponto encerrado: **${fmtH(r.secs)}**${r.capped ? ' (passou do limite)' : ''}. No período: **${fmtH(r.week)}**.` : '');
    }
    if (action === 'me') return interaction.reply(pontoView(g, interaction.user, m));
  },
};

const reply = (interaction, r, okText) => interaction.reply(r.error ? failure(r.error) : success(okText));

const RESULT_TEXT = { win: 'Vitória registrada! ✅', loss: 'Derrota registrada. ❌', cancel: 'Ação cancelada.' };

const rp = {
  category: 'fivem',
  module: 'fivem',
  isNew: true,
  usage: ['/rp ficha [membro]', '/rp adv (membro) (motivo)', '/rp tiraradv (membro)', '/rp acao (titulo) [vagas] [horario] [radio]', '/rp encomenda', '/rp encomendas', '/rp cidade', '/rp painel (qual)'],
  details:
    'Ficha de cada membro (alistamento, farm, horas, ações e advertências), advertências em escada (ADV 1, 2, 3…) com punição automática, ações com vagas e reserva, encomendas com baixa no baú, status da cidade e os painéis fixos (farm, baú, ponto, alistamento e cidade).',
  data: new SlashCommandBuilder()
    .setName('rp')
    .setDescription('Facção e cidade (FiveM): ficha, advertências, ações, encomendas e painéis.')
    .addSubcommand((s) => s.setName('ficha').setDescription('Ficha da pessoa na facção').addUserOption((o) => o.setName('membro').setDescription('De quem (padrão: você)')))
    .addSubcommand((s) =>
      s
        .setName('adv')
        .setDescription('Liderança: dá uma advertência')
        .addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setRequired(true).setMaxLength(300)),
    )
    .addSubcommand((s) =>
      s
        .setName('tiraradv')
        .setDescription('Liderança: tira a última advertência')
        .addUserOption((o) => o.setName('membro').setDescription('Membro').setRequired(true))
        .addStringOption((o) => o.setName('motivo').setDescription('Motivo').setMaxLength(300)),
    )
    .addSubcommand((s) =>
      s
        .setName('acao')
        .setDescription('Abre uma lista de escalação para uma ação')
        .addStringOption((o) => o.setName('titulo').setDescription('Ex.: Assalto ao banco').setRequired(true).setMaxLength(80))
        .addIntegerOption((o) => o.setName('vagas').setDescription('Quantas pessoas').setMinValue(1).setMaxValue(50))
        .addStringOption((o) => o.setName('horario').setDescription('Ex.: hoje 21h').setMaxLength(40))
        .addStringOption((o) => o.setName('radio').setDescription('Frequência do rádio').setMaxLength(20)),
    )
    .addSubcommand((s) => s.setName('encomenda').setDescription('Registra uma encomenda / venda'))
    .addSubcommand((s) => s.setName('encomendas').setDescription('Encomendas em aberto'))
    .addSubcommand((s) => s.setName('cidade').setDescription('Status da cidade (servidor FiveM)'))
    .addSubcommand((s) =>
      s
        .setName('painel')
        .setDescription('Liderança: publica um painel fixo neste canal')
        .addStringOption((o) =>
          o
            .setName('qual')
            .setDescription('Qual painel')
            .setRequired(true)
            .addChoices({ name: 'Farm e metas', value: 'farm' }, { name: 'Baú', value: 'chest' }, { name: 'Bate-ponto', value: 'ponto' }, { name: 'Alistamento', value: 'recruit' }, { name: 'Status da cidade', value: 'city' }),
        ),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const g = interaction.guild;
    const c = cfgOf(g.id);
    const me = interaction.member;
    if (sub === 'ficha') {
      const user = interaction.options.getUser('membro') ?? interaction.user;
      return interaction.reply(fichaView(g, user, await g.members.fetch(user.id).catch(() => null), isLeader(me)));
    }
    if (sub === 'adv' || sub === 'tiraradv') {
      if (!isLeader(me)) return interaction.reply(leaderOnly());
      const user = interaction.options.getUser('membro', true);
      const member = await g.members.fetch(user.id).catch(() => null);
      if (!member) return interaction.reply(failure('Essa pessoa não está no servidor.'));
      await interaction.deferReply({ flags: 64 });
      if (sub === 'adv') {
        const r = await giveAdv(g, member, interaction.options.getString('motivo', true), interaction.user);
        return interaction.editReply(forEdit(success(`${member} agora tem **${r.n}** advertência(s).${r.punished ? `\n${r.punished}` : ''}`)));
      }
      const r = await removeAdv(g, user.id, interaction.user, interaction.options.getString('motivo') ?? '');
      return interaction.editReply(forEdit(r.error ? failure(r.error) : success(`Advertência retirada. ${member} agora tem **${r.left}**.`)));
    }
    if (sub === 'acao') {
      if (!c.actions.enabled) return interaction.reply(off('As ações'));
      if (!canCreateAction(me)) return interaction.reply(failure('Só a liderança (ou os cargos liberados) cria ações.'));
      await interaction.deferReply({ flags: 64 });
      try {
        const r = await createAction(g, interaction.channel, interaction.user, { title: interaction.options.getString('titulo', true), slots: interaction.options.getInteger('vagas'), time: interaction.options.getString('horario'), radio: interaction.options.getString('radio') });
        return interaction.editReply(forEdit(success(`Ação aberta em <#${r.channel.id}>!`)));
      } catch (err) {
        return interaction.editReply(forEdit(failure(`Não consegui mandar a ação: ${err.message}`)));
      }
    }
    if (sub === 'encomenda') {
      if (!c.orders.enabled) return interaction.reply(off('As encomendas'));
      if (!canOrder(me)) return interaction.reply(failure('Só a liderança (ou os cargos liberados) registra encomendas.'));
      return interaction.showModal(orderModal());
    }
    if (sub === 'encomendas') {
      if (!c.orders.enabled) return interaction.reply(off('As encomendas'));
      return interaction.reply(ordersView(g));
    }
    if (sub === 'cidade') {
      if (!c.city.address) return interaction.reply(failure('A liderança ainda não colocou o endereço da cidade (painel → FiveM → Status da cidade).'));
      await interaction.deferReply({ flags: 64 });
      const st = (await refreshCity(g).catch(() => null)) ?? cityState(g.id);
      return interaction.editReply(forEdit({ ...cityPayload(g, st) }));
    }
    if (sub === 'painel') {
      if (!isLeader(me)) return interaction.reply(leaderOnly());
      const kind = interaction.options.getString('qual', true);
      await interaction.deferReply({ flags: 64 });
      try {
        if (kind === 'city') {
          if (!c.city.address) return interaction.editReply(forEdit(failure('Coloque o endereço da cidade no painel do site antes.')));
          await postCityPanel(g, interaction.channel);
        } else await postPanel(g, kind, interaction.channel);
      } catch (err) {
        return interaction.editReply(forEdit(failure(`Não consegui publicar aqui: ${err.message}`)));
      }
      return interaction.editReply(forEdit(success('Painel publicado! Ele se atualiza sozinho. Publicar de novo em outro canal troca a mensagem.')));
    }
  },

  async component(interaction, action, args) {
    const g = interaction.guild;
    const c = cfgOf(g.id);
    if (!c.enabled) return interaction.reply(off('A FiveM'));
    const me = interaction.member;
    switch (action) {
      case 'set':
        if (!c.recruit.enabled) return interaction.reply(off('O alistamento'));
        return interaction.showModal(recruitModal(g.id));
      case 'setok': {
        if (!canApproveRecruit(me)) return interaction.reply(failure('Só a liderança aprova alistamentos.'));
        await interaction.deferReply({ flags: 64 });
        const r = await decideRecruit(g, args[0], interaction.user, { ok: true });
        return interaction.editReply(forEdit(r.error ? failure(r.error) : success(`Alistamento de <@${args[0]}> aprovado.${r.notes.length ? `\n-# ${r.notes.join(' ')}` : ''}`)));
      }
      case 'setno':
        if (!canApproveRecruit(me)) return interaction.reply(failure('Só a liderança decide alistamentos.'));
        return interaction.showModal(reasonModal(`rp:setnowhy:${args[0]}`, 'Recusar alistamento', 'Motivo (vai por DM)', false));
      case 'adv':
        if (!isLeader(me)) return interaction.reply(leaderOnly());
        return interaction.showModal(reasonModal(`rp:advwhy:${args[0]}`, 'Dar advertência', 'Motivo'));
      case 'unadv': {
        if (!isLeader(me)) return interaction.reply(leaderOnly());
        await interaction.deferReply({ flags: 64 });
        const r = await removeAdv(g, args[0], interaction.user);
        return interaction.editReply(forEdit(r.error ? failure(r.error) : success(`Advertência retirada. <@${args[0]}> agora tem **${r.left}**.`)));
      }
      case 'aj':
      case 'al': {
        if (action === 'aj' && !isMember(me)) return interaction.reply(failure('Só membros da facção entram nas ações.'));
        const r = action === 'aj' ? actionJoin(g.id, interaction.message.id, me.id) : actionLeave(g.id, interaction.message.id, me.id);
        if (r.error) return interaction.reply(failure(r.error));
        return interaction.update({ components: actionPayload(g.id, r.a).components, allowedMentions: { parse: [] } });
      }
      case 'af': {
        const a = actionOf(g.id, interaction.message.id);
        if (!a) return interaction.reply(failure('Essa ação não existe mais.'));
        if (!isLeader(me) && a.by !== me.id) return interaction.reply(failure('Só quem criou a ação ou a liderança encerra.'));
        const r = await actionFinish(g, interaction.message.id, interaction.user, args[0]);
        if (r.error) return interaction.reply(failure(r.error));
        await interaction.update({ components: actionPayload(g.id, r.a).components, allowedMentions: { parse: [] } });
        return interaction.followUp(success(RESULT_TEXT[args[0]] ?? 'Ação encerrada.'));
      }
      case 'eo': {
        const [n, status] = args;
        if (!canOrder(me)) return interaction.reply(failure('Só a liderança (ou os cargos liberados) mexe nas encomendas.'));
        const r = await setOrderStatus(g, Number(n), interaction.user, status);
        if (r.error) return interaction.reply(failure(r.error));
        return interaction.update({ components: orderPayload(g.id, r.o).components, allowedMentions: { parse: [] } });
      }
      case 'cidade': {
        await interaction.deferUpdate();
        await refreshCity(g, { force: true }).catch(() => null);
        // painel publicado: o refresh já editou; mensagem avulsa (/rp cidade): edita esta
        const st = cityState(g.id);
        if (st) await interaction.editReply({ components: cityPayload(g, st).components }).catch(() => null);
        return null;
      }
      default:
        return null;
    }
  },

  async modal(interaction, action, args) {
    const g = interaction.guild;
    const v = readModal(interaction);
    if (action === 'setform') {
      await interaction.deferReply({ flags: 64 });
      const r = await submitRecruit(g, interaction.member, v);
      return interaction.editReply(forEdit(r.error ? failure(r.error) : success('Alistamento enviado! A liderança vai analisar e você recebe a resposta por DM.')));
    }
    if (action === 'setnowhy') {
      if (!canApproveRecruit(interaction.member)) return interaction.reply(failure('Só a liderança decide alistamentos.'));
      await interaction.deferReply({ flags: 64 });
      const r = await decideRecruit(g, args[0], interaction.user, { ok: false, reason: String(v.reason ?? '').trim() });
      return interaction.editReply(forEdit(r.error ? failure(r.error) : success(`Alistamento de <@${args[0]}> recusado.`)));
    }
    if (action === 'advwhy') {
      if (!isLeader(interaction.member)) return interaction.reply(leaderOnly());
      const member = await g.members.fetch(args[0]).catch(() => null);
      if (!member) return interaction.reply(failure('Essa pessoa não está no servidor.'));
      await interaction.deferReply({ flags: 64 });
      const r = await giveAdv(g, member, String(v.reason ?? '').trim(), interaction.user);
      return interaction.editReply(forEdit(success(`${member} agora tem **${r.n}** advertência(s).${r.punished ? `\n${r.punished}` : ''}`)));
    }
    if (action === 'enc') {
      if (!canOrder(interaction.member)) return interaction.reply(failure('Você não pode registrar encomendas.'));
      await interaction.deferReply({ flags: 64 });
      const r = await createOrder(g, interaction.channel, interaction.user, v);
      if (r.error) return interaction.editReply(forEdit(failure(r.error)));
      return interaction.editReply(forEdit(success(`Encomenda **#${String(r.o.num).padStart(3, '0')}** registrada em <#${r.channel.id}>.${r.o.loose.length ? `\n-# ${r.o.loose.length} linha(s) não bateram com os itens do baú e não vão dar baixa: ${r.o.loose.join(', ')}` : ''}`)));
    }
  },
};

export default [farm, ponto, rp];
