// Loja: cargos comprados com moedas. Painel fixo num canal (escolhido no painel do site) que se
// atualiza sozinho quando os itens mudam ou o estoque acaba. Itens podem ter estoque, prazo
// (cargo temporário), cargo exigido para comprar e desconto por nível VIP.
import { getGuildConfig, getMember, updateMember, getState, setState, deleteState, addTimer } from '../db/database.js';
import { container, text, sep, row, stringSelect, gallery, button, v2, card, COLORS, Style, accentFor } from '../lib/ui.js';
import { E, emojiText } from '../lib/emojis.js';
import { money } from '../lib/staff.js';
import { sendLog, log } from '../lib/logger.js';
import { canManageRole, num, ts, truncate } from '../lib/util.js';
import { activeTier, tierEmoji } from '../lib/vip.js';
import { layoutPanel } from '../lib/panelLayout.js';

const DAY = 86_400_000;
const SOLD = (id) => `shop:sold:${id}`;
const EXP = (userId, itemId) => `shop:exp:${userId}:${itemId}`;

export const storeCfg = (g) => getGuildConfig(g).economy;
export const itemsOf = (g) => storeCfg(g).store.filter((i) => i.id && i.name && i.roleId);
export const itemById = (g, id) => itemsOf(g).find((i) => i.id === id) ?? null;
export const soldOf = (g, id) => Number(getState(g, SOLD(id), 0)) || 0;
/** Quantos ainda dá para vender (Infinity = sem limite). */
export const leftOf = (g, item) => (item.limit > 0 ? Math.max(0, item.limit - soldOf(g, item.id)) : Infinity);

/** Preço para a pessoa, com o desconto do nível VIP. */
export function priceFor(g, userId, item) {
  const tier = activeTier(g, userId);
  const discount = tier?.storeDiscount > 0 ? Math.min(90, tier.storeDiscount) : 0;
  return { price: Math.max(0, Math.round((item.price * (100 - discount)) / 100)), discount, tier };
}

const days = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

function itemLine(g, i) {
  const left = leftOf(g, i);
  const bits = [`<@&${i.roleId}>`];
  bits.push(i.durationDays > 0 ? `${E.time} ${days(i.durationDays)}` : 'permanente');
  if (i.limit > 0) bits.push(left > 0 ? `restam **${num(left)}**` : '**esgotado**');
  if (i.requiredRoleId) bits.push(`só para <@&${i.requiredRoleId}>`);
  if (i.description) bits.push(i.description);
  return `${emojiText(i.emoji, E.store)} **${i.name}** — ${money(g, i.price)}\n-# ${bits.join(' • ')}`;
}

function buySelect(g, id) {
  const options = itemsOf(g)
    .filter((i) => leftOf(g, i) > 0)
    .slice(0, 25)
    .map((i) => ({ label: `${i.name} — ${num(i.price)}`, value: i.id, emoji: i.emoji || 'bc:store', description: truncate(i.description || (i.durationDays > 0 ? `Dura ${days(i.durationDays)}` : 'Permanente'), 100) }));
  return options.length ? row(stringSelect({ id, placeholder: 'Comprar item…', options })) : null;
}

function shopBlocks(guild, head) {
  const g = guild.id;
  const c = storeCfg(g);
  const items = itemsOf(g);
  const blocks = [text(head)];
  if (/^https?:\/\//.test(c.storePanel.image)) blocks.push(gallery(c.storePanel.image));
  blocks.push(sep());
  blocks.push(text(items.length ? items.map((i) => itemLine(g, i)).join('\n') : 'A loja está vazia. A administração cadastra os itens no painel do site.'));
  if (items.length && !items.some((i) => leftOf(g, i) > 0)) blocks.push(text('-# Tudo esgotado por enquanto.'));
  return blocks;
}

const title = (guild) => storeCfg(guild.id).storePanel.title || `Loja de ${guild.name}`;

/** Painel fixo do canal (igual para todo mundo; a carteira aparece ao escolher um item). */
export function panelPayload(guild) {
  const g = guild.id;
  const c = storeCfg(g);
  const items = itemsOf(g);
  return v2([
    layoutPanel(c.storePanel.layout, {
      head: [`## ${E.store} ${title(guild)}`, c.storePanel.description?.trim() ? c.storePanel.description : null],
      image: c.storePanel.image,
      body: [
        text(items.length ? items.map((i) => itemLine(g, i)).join('\n') : 'A loja está vazia. A administração cadastra os itens no painel do site.'),
        items.length && !items.some((i) => leftOf(g, i) > 0) ? text('-# Tudo esgotado por enquanto.') : null,
      ],
      actions: [buySelect(g, 'loja:pick')],
      note: '-# Ao escolher um item você vê o preço, a sua carteira e confirma a compra.',
      accent: accentFor(g),
    }),
  ]);
}

/** /loja: mesma loja, com a carteira de quem usou. */
export function personalPayload(guild, userId, notice = null) {
  const m = getMember(guild.id, userId);
  const blocks = shopBlocks(guild, `## ${E.store} ${title(guild)}\nSua carteira: ${money(guild.id, m.wallet)}`);
  if (notice) blocks.splice(1, 0, text(notice));
  blocks.push(buySelect(guild.id, 'loja:pick'));
  return v2([container(blocks, { accent: accentFor(guild.id) })]);
}

/** Confirmação (só para quem escolheu): preço com desconto, carteira antes e depois. */
export function confirmPayload(guild, userId, item) {
  const g = guild.id;
  const { price, discount, tier } = priceFor(g, userId, item);
  const wallet = getMember(g, userId).wallet;
  const enough = wallet >= price;
  const lines = [
    `## ${emojiText(item.emoji, E.store)} Comprar ${item.name}?`,
    `**Preço:** ${money(g, price)}${discount ? ` ~~${num(item.price)}~~ • ${tierEmoji(tier)} −${discount}% do VIP ${tier.name}` : ''}`,
    `**Sua carteira:** ${money(g, wallet)}${enough ? ` → fica ${money(g, wallet - price)}` : ''}`,
    `**Você recebe:** <@&${item.roleId}> ${item.durationDays > 0 ? `por ${days(item.durationDays)}` : 'para sempre'}`,
  ];
  if (!enough) lines.push(`\n${E.error} Faltam ${money(g, price - wallet)}. Ganhe com \`/daily\` e \`/trabalhar\`.`);
  return v2(
    [
      container(
        [
          text(lines.join('\n')),
          row(
            button({ id: `loja:confirm:${item.id}`, label: 'Confirmar compra', emoji: 'bc:ok', style: Style.Success, disabled: !enough }),
            button({ id: 'loja:cancel', label: 'Cancelar', emoji: 'bc:cancel' }),
          ),
        ],
        { accent: accentFor(g) },
      ),
    ],
    { ephemeral: true },
  );
}

/** Faz a compra. Retorna { item, price, expiresAt } ou { error }. */
export async function buyItem(guild, member, itemId) {
  const g = guild.id;
  const item = itemById(g, itemId);
  if (!item) return { error: 'Esse item não existe mais.' };
  const role = guild.roles.cache.get(item.roleId);
  if (!role) return { error: 'O cargo deste item não existe mais. Avise a administração.' };
  if (item.requiredRoleId && !member.roles.cache.has(item.requiredRoleId)) return { error: `Só quem tem <@&${item.requiredRoleId}> pode comprar este item.` };
  if (leftOf(g, item) <= 0) return { error: 'Esgotado! Alguém comprou o último.' };
  const temporary = item.durationDays > 0;
  if (member.roles.cache.has(role.id) && !temporary) return { error: 'Você já tem esse item.' };
  if (!canManageRole(guild.members.me, role)) return { error: 'Não tenho permissão para entregar esse cargo (ele está acima do meu).' };
  const { price, discount } = priceFor(g, member.id, item);
  const paid = updateMember(g, member.id, (d) => {
    if (d.wallet < price) return false;
    d.wallet -= price;
    return true;
  });
  if (paid !== true) return { error: `Você precisa de ${money(g, price)} na carteira.` };
  await member.roles.add(role, `Compra na loja: ${item.name}`).catch(() => null);
  if (item.limit > 0) setState(g, SOLD(item.id), soldOf(g, item.id) + 1);
  let expiresAt = null;
  if (temporary) {
    // comprar de novo soma o prazo
    const cur = Number(getState(g, EXP(member.id, item.id), 0)) || 0;
    expiresAt = Math.max(cur, Date.now()) + item.durationDays * DAY;
    setState(g, EXP(member.id, item.id), expiresAt);
    addTimer({ guildId: g, userId: `${member.id}:${item.id}`, type: 'shop-expire', runAt: expiresAt, data: { userId: member.id, itemId: item.id, roleId: role.id, name: item.name } });
  }
  await sendLog(guild, 'economy', {
    title: '🛒 Compra na loja',
    body: `<@${member.id}> comprou **${item.name}** (${role}) por ${money(g, price)}${discount ? ` (−${discount}% VIP)` : ''}${expiresAt ? `\n**Até:** ${ts(expiresAt, 'f')}` : ''}${item.limit > 0 ? `\n**Estoque:** ${leftOf(g, item)} restante(s)` : ''}`,
  });
  if (item.limit > 0) await refreshShopPanel(guild).catch(() => null);
  return { item, price, expiresAt };
}

/** Item temporário acabou: tira o cargo e avisa. */
export async function expireItem(guild, { userId, itemId, roleId, name }) {
  const g = guild.id;
  const until = Number(getState(g, EXP(userId, itemId), 0)) || 0;
  if (until > Date.now() + 60_000) return; // foi renovado depois
  deleteState(g, EXP(userId, itemId));
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return;
  if (member.roles.cache.has(roleId)) await member.roles.remove(roleId, `Item da loja acabou: ${name}`).catch(() => null);
  await member.send(card({ title: '🛒 Seu item acabou', body: `O item **${name}** que você comprou em **${guild.name}** chegou ao fim. Compre de novo com \`/loja\`.`, color: COLORS.warning })).catch(() => null);
}

// ── painel fixo ──
export async function postShopPanel(guild, channel) {
  const old = getState(guild.id, 'shop:panel');
  if (old?.messageId) await guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => null);
  const msg = await channel.send(panelPayload(guild));
  setState(guild.id, 'shop:panel', { channelId: channel.id, messageId: msg.id });
  return msg;
}

export async function refreshShopPanel(guild) {
  const st = getState(guild.id, 'shop:panel');
  if (!st) return;
  const ch = guild.channels.cache.get(st.channelId);
  const msg = ch ? await ch.messages.fetch(st.messageId).catch(() => null) : null;
  if (!msg) return deleteState(guild.id, 'shop:panel'); // apagaram o painel
  await msg.edit({ components: panelPayload(guild).components }).catch((err) => log.warn('loja', err.message));
}
