// Coisas do dono do bot: avisa quando o bot entra ou sai de um servidor, sai sozinho de servidores
// bloqueados e cuida do prazo dos planos (avisa o dono do servidor antes de acabar e quando acaba).
import { config, inviteUrl } from '../config.js';
import { card, button, COLORS, Style } from '../lib/ui.js';
import { log } from '../lib/logger.js';
import { num, ts } from '../lib/util.js';
import { botOwnerIds, loadBotOwners, isBotOwner } from '../lib/botowner.js';
import { clearPlan, isBlocked, isPaused, markWarned, planOf, planSettings, pushEvent, subOf, listPlans, requiresPlan } from '../lib/plans.js';
import { redeemKey } from '../lib/planKeys.js';
import { payEvents, paySettings, startPayments, money, METHOD_LABEL, shopReady } from '../lib/payments.js';
import { withLang, guildLang } from '../lib/i18n.js';
import { BASE } from '../../../i18n/core.js';

const info = (guild) => ({ guildId: guild.id, name: guild.name, ownerId: guild.ownerId, members: guild.memberCount ?? 0, icon: guild.iconURL?.({ size: 64 }) ?? null });

// avisos para o dono do bot ficam sempre em pt-BR
const notifyOwners = (client, payload) =>
  withLang(BASE, async () => {
    for (const id of botOwnerIds()) {
      const user = await client.users.fetch(id).catch(() => null);
      await user?.send(payload).catch(() => null);
    }
  });

const contactButtons = () => {
  const s = planSettings();
  return s.contactUrl ? [button({ label: 'Falar sobre o plano', url: s.contactUrl })] : [];
};

// no idioma do servidor
const dmGuildOwner = (guild, payload) =>
  withLang(guildLang(guild.id), async () => {
    const owner = await guild.fetchOwner().catch(() => null);
    return owner ? owner.send(payload).then(() => true).catch(() => false) : false;
  });

// servidores de onde o bot está saindo por conta própria (não avisa a saída de novo)
const leaving = new Set();
async function leaveOnPurpose(guild) {
  leaving.add(guild.id);
  await guild.leave().catch(() => leaving.delete(guild.id));
}

export async function onGuildJoin(guild) {
  if (isBlocked(guild)) {
    pushEvent({ type: 'blocked', ...info(guild) });
    log.warn(`Servidor bloqueado: saí de ${guild.name} (${guild.id}).`);
    await leaveOnPurpose(guild);
    return;
  }
  // sem plano grátis: só fica quem ativou um plano antes (chave no site ou o dono do bot ativou)
  if (requiresPlan() && !planOf(guild.id).assigned && !isBotOwner(guild.ownerId)) {
    pushEvent({ type: 'noplan', ...info(guild) });
    log.info(`Adicionado sem plano: saí de ${guild.name} (${guild.id}).`);
    await dmGuildOwner(
      guild,
      card({
        title: '🔑 Precisa de um plano',
        body: `Para usar o **${guild.client.user?.username ?? config.botName}** em **${guild.name}**, ative um plano no site antes de adicionar o bot.\n1. Entre no site e abra **Servidores**.\n2. No seu servidor, clique em ${shopReady() ? '**Comprar plano** (Pix ou cartão) ou em **Tenho uma chave**' : '**Ativar chave**'}.\n3. Depois clique em **Adicionar bot**.${planSettings().contactText ? `\n-# ${planSettings().contactText}` : ''}`,
        color: COLORS.warning,
        buttons: [button({ label: shopReady() ? 'Comprar plano' : 'Ativar chave', url: `${config.dashboardUrl}/servidores` }), button({ label: 'Ver planos', url: `${config.dashboardUrl}/planos` }), ...contactButtons()],
      }),
    );
    await leaveOnPurpose(guild);
    if (planSettings().notifyJoin)
      await notifyOwners(guild.client, card({ title: '🔒 Saí de um servidor sem plano', body: `**${guild.name}** \`${guild.id}\` • ${num(guild.memberCount ?? 0)} membros\nAdicionaram o bot sem ativar um plano. Avisei o dono no privado.`, color: COLORS.warning }));
    return;
  }
  pushEvent({ type: 'join', ...info(guild) });
  if (!planSettings().notifyJoin) return;
  const owner = await guild.client.users.fetch(guild.ownerId).catch(() => null);
  await notifyOwners(
    guild.client,
    card({
      title: '➕ Entrei em um servidor',
      body: `**${guild.name}** \`${guild.id}\`\nDono: ${owner ? `${owner.globalName ?? owner.username} (\`${owner.id}\`)` : `\`${guild.ownerId}\``}\nMembros: **${num(guild.memberCount ?? 0)}** • Plano: **${planOf(guild.id).name}**`,
      color: COLORS.success,
      buttons: [button({ label: 'Abrir no painel do dono', url: `${config.dashboardUrl}/admin/servidores/${guild.id}` })],
    }),
  );
}

export async function onGuildLeave(guild) {
  if (!guild.available) return; // queda do Discord, não saída
  if (leaving.delete(guild.id)) return; // o próprio bot saiu (bloqueado ou sem plano): já avisou
  pushEvent({ type: 'leave', ...info(guild) });
  if (!planSettings().notifyJoin) return;
  await notifyOwners(guild.client, card({ title: '➖ Saí de um servidor', body: `**${guild.name}** \`${guild.id}\` • ${num(guild.memberCount ?? 0)} membros`, color: COLORS.danger }));
}

/** Confere o prazo dos planos: avisa antes de acabar e volta para o plano padrão quando acaba. */
async function checkPlans(client) {
  const s = planSettings();
  const now = Date.now();
  for (const guild of client.guilds.cache.values()) {
    const sub = subOf(guild.id);
    if (!sub?.until) continue;
    const plan = listPlans().find((p) => p.id === sub.planId);
    const name = plan?.name ?? sub.planId;
    const paused = !plan || isPaused(plan); // plano apagado ou pausado: o servidor já está no padrão, sem aviso
    if (sub.until <= now) {
      clearPlan(guild.id, { reason: 'expired' });
      pushEvent({ type: 'expired', ...info(guild), plan: name });
      if (s.warnOwner && !paused)
        await dmGuildOwner(guild, card({ title: '⌛ Seu plano acabou', body: `O plano **${name}** de **${guild.name}** acabou. ${planOf(guild.id).none ? 'O servidor ficou sem plano até ativar outra chave (\`/plano ativar\`).' : `O servidor voltou para o plano **${planOf(guild.id).name}**.`}\nNada foi apagado: o que o plano liberava fica travado até renovar.${s.contactText ? `\n-# ${s.contactText}` : ''}`, color: COLORS.warning, buttons: contactButtons() }));
    } else if (!paused && s.warnDays && !sub.warned && sub.until - now <= s.warnDays * 86_400_000) {
      markWarned(guild.id);
      if (s.warnOwner)
        await dmGuildOwner(guild, card({ title: '⏳ Seu plano está acabando', body: `O plano **${name}** de **${guild.name}** acaba ${ts(sub.until, 'R')} (${ts(sub.until, 'f')}).${s.contactText ? `\n-# ${s.contactText}` : ''}`, color: COLORS.warning, buttons: contactButtons() }));
    }
  }
}

/**
 * Ativa uma chave de plano (painel do servidor ou /plano ativar) e avisa o dono do bot no privado.
 * Devolve o mesmo que redeemKey: { ok, plan, … } ou { needConfirm, … }. Erros vêm como KeyError.
 */
export function redeemPlanKey(guild, user, code, confirm = false) {
  const res = redeemKey({ code, guildId: guild.id, guildName: guild.name, userId: user.id, userName: user.globalName ?? user.username ?? '', confirm });
  if (res.ok && planSettings().notifyKeys) {
    const until = res.plan.until ? `até ${ts(res.plan.until, 'f')}` : 'sem prazo';
    notifyOwners(
      guild.client,
      card({
        title: '🔑 Chave ativada',
        body: `**${guild.name}** \`${guild.id}\`\nPlano **${res.plan.name}** ${res.extended ? `renovado, agora ${until}` : until}\nQuem ativou: ${user.globalName ?? user.username} (\`${user.id}\`)\n-# Chave \`${res.code}\``,
        color: COLORS.success,
        buttons: [button({ label: 'Abrir no painel do dono', url: `${config.dashboardUrl}/admin/servidores/${guild.id}` })],
      }),
    ).catch(() => null);
  }
  return res;
}

// ───────── pagamentos de plano (site) ─────────
const daysText = (d) => (d ? `${d} dia${d === 1 ? '' : 's'}` : 'sem prazo');
const orderLine = (o) => `**${o.guildName}** \`${o.guildId}\`\nPlano **${o.planName}** • ${daysText(o.days)} • **${money(o.price)}** • ${METHOD_LABEL[o.method]}\nQuem comprou: ${o.userName || 'alguém'} (\`${o.userId}\`)\n-# Pedido \`${o.id}\``;
// quem comprou recebe no idioma do site em que comprou (ou no do servidor)
const dmUser = (client, id, payload, o) =>
  withLang(o?.lang || guildLang(o?.guildId), () => client.users.fetch(id).then((u) => u.send(payload)).catch(() => null));

/** Botões do dono do bot para conferir um Pix direto (o handler fica em /plano: plano:payok / plano:payno). */
export const reviewButtons = (o) => [
  button({ id: `plano:payok:${o.id}`, label: 'Caiu na conta: liberar plano', style: Style.Success }),
  button({ id: `plano:payno:${o.id}`, label: 'Não caiu', style: Style.Danger }),
  button({ label: 'Pagamentos', url: `${config.dashboardUrl}/admin/pagamentos` }),
];

function watchPayments(client) {
  payEvents.on('paid', async (o) => {
    const s = paySettings();
    const guild = client.guilds.cache.get(o.guildId);
    const p = planOf(o.guildId);
    if (s.notify)
      await notifyOwners(client, card({ title: '💰 Pagamento aprovado', body: `${orderLine(o)}\nPlano ativo ${p.until ? `até ${ts(p.until, 'f')}` : 'sem prazo'}${guild ? '' : ' • o bot ainda não está no servidor'}.`, color: COLORS.success })).catch(() => null);
    if (s.dmBuyer)
      await dmUser(
        client,
        o.userId,
        card({
          title: '✅ Pagamento confirmado',
          body: `Plano **${o.planName}** ativo em **${o.guildName}** ${p.until ? `até ${ts(p.until, 'f')}` : 'sem prazo'}.${guild ? '' : '\nAgora é só adicionar o bot no servidor.'}\n-# Pedido \`${o.id}\` • ${money(o.price)}`,
          color: COLORS.success,
          buttons: [guild ? button({ label: 'Abrir painel', url: `${config.dashboardUrl}/dashboard/${o.guildId}` }) : button({ label: 'Adicionar bot', url: inviteUrl(o.guildId) })],
        }),
        o,
      );
  });
  payEvents.on('review', (o) =>
    notifyOwners(client, card({ title: '🧾 Pix para conferir', body: `${orderLine(o)}\nA pessoa disse que pagou pelo Pix direto. Veja se **${money(o.price)}** caiu na sua conta (identificador \`${o.id}\`) e libere.`, color: COLORS.warning, buttons: reviewButtons(o) })).catch(() => null),
  );
  payEvents.on('refused', (o) =>
    dmUser(client, o.userId, card({ title: '❌ Pagamento não encontrado', body: `A equipe do bot não encontrou o Pix de **${money(o.price)}** do plano **${o.planName}** (**${o.guildName}**). Se você pagou, fale com a equipe e mande o comprovante.\n-# Pedido \`${o.id}\``, color: COLORS.danger, buttons: contactButtons() }), o),
  );
  payEvents.on('error', (o) => notifyOwners(client, card({ title: '⚠️ Pagamento com problema', body: `${orderLine(o)}\n${o.error}`, color: COLORS.danger })).catch(() => null));
  // SyncPay: pagamento devolvido ou contestado depois de liberado (o plano não sai sozinho)
  const REFUND = { refunded: 'foi devolvido (reembolso)', refunding: 'está sendo devolvido', chargeback: 'foi contestado (chargeback)', med: 'entrou em MED (contestação do Pix)' };
  payEvents.on('refund', (o) =>
    notifyOwners(
      client,
      card({
        title: '↩️ Pagamento devolvido',
        body: `${orderLine(o)}\nNa SyncPay, esse pagamento ${REFUND[o.refund] ?? `mudou para ${o.refund}`}. O plano continua ativo: se quiser tirar, abra o servidor em /admin.`,
        color: COLORS.danger,
        buttons: [button({ label: 'Abrir pagamentos', url: `${config.dashboardUrl}/admin/pagamentos` })],
      }),
    ).catch(() => null),
  );
}

export function startBotAdmin(client) {
  loadBotOwners(client);
  watchPayments(client);
  startPayments();
  const tick = () => checkPlans(client).catch((e) => log.warn('planos', e.message));
  setInterval(tick, 15 * 60_000).unref();
  setTimeout(tick, 45_000).unref?.();
}

export { dmGuildOwner, notifyOwners };
