import { Router } from 'express';
import path from 'node:path';
import { PACK, EMOJI_DIR, emojiContext } from '../lib/emojis.js';
import { previewCard } from '../modules/tellonym.js';
import { searchIcons, iconCount } from '../lib/emojiart.js';
import { createCustomEmoji, deleteCustomEmoji, customList, EmojiError } from '../lib/customEmojis.js';
import { PermissionFlagsBits, ChannelType } from 'discord.js';
import { inviteUrl } from '../config.js';
import { followOwnerLang, langEvents } from '../lib/i18n.js';
import {
  getGuildConfig, setGuildSection, saveGuildConfig, commandUsage, infractionCounts, recentInfractions, leaderboard, allMembers, getMember, getState, setState,
  createAnnouncement, listAnnouncements, getAnnouncement, updateAnnouncement,
} from '../db/database.js';
import { DEFAULT_GUILD_CONFIG } from '../db/defaults.js';
import { publicCommandList, CATEGORIES } from '../lib/registry.js';
import { ownerFeatures, hasFeature } from '../lib/features.js';
import { guildDrafts, draftUrl } from '../modules/draft.js';
import { editBotProfile, botProfile } from '../lib/appearance.js';
import { computePoints } from '../lib/staff.js';
import { grantVip, revokeVip, isVipActive, tierOf, tierById } from '../lib/vip.js';
import {
  FamilyError, getFamily, listFamilies, createFamily, editFamily, setOwner, deleteFamily, addMember, removeMember, setCoOwner,
} from '../lib/family.js';
import { sendWelcome, welcomeCardFor, cleanWelcomeCard } from '../modules/welcome.js';
import { postRankPanel } from '../modules/ranking.js';
import { openTickets, closedTickets, postPanel as postTicketPanel, refreshTicketPanel, panelById, publishedPanels } from '../modules/tickets.js';
import { postShopPanel, refreshShopPanel, itemsOf, soldOf } from '../modules/shop.js';
import { goalProgress, currentPeriod, isAbsent } from '../modules/staffpro.js';
import { clearStories } from '../modules/instagram.js';
import {
  cfgOf as fivemCfg, currentPeriod as fivemPeriod, progress as fivemProgress, activeAdvs, shiftsOf, workedMs, stockOf, chestLog, pendingFarm, pendingRecruits,
  allOrders, publishedPanels as fivemPanels, panelChannelOf, postPanel as postFivemPanel, refreshAll as refreshFivem, moveStock, closeNow, PANEL_KINDS,
} from '../modules/fivem.js';
import { fetchStatus, cityState, cityPanelOf, postCityPanel, refreshCity } from '../modules/cidade.js';
import { postVerifyPanel, refreshVerifyPanel } from '../modules/verify.js';
import { cleanInfo, cleanNow, findRule, onCleanConfig, postNotices } from '../modules/autoclean.js';
import { sendLog } from '../lib/logger.js';
import { systemOfPath } from '../lib/systems.js';
import { planOf, planLimit, planAppearance, areaBlock, publicPlans, GATED, requiresPlan, blockedList, getPlanHint } from '../lib/plans.js';
import { isBotOwner } from '../lib/botowner.js';
import { redeemPlanKey } from '../modules/botadmin.js';
import { shopRoutes } from './pay.js';
import { messageRoutes } from './messages.js';
import { cityRoutes } from './rpcity.js';
import { refreshPanels as refreshCityPanels } from '../modules/rpcity.js';
import { shopReady } from '../lib/payments.js';
import { AREAS, accessOf, areaOfPath, canUseArea, listAccess, addAccess, updateAccess, removeAccess, areasText } from '../lib/dashaccess.js';
import {
  protectionStatus, quarantinedList, syncNativeAutomod, captchaPanel, postCaptchaPanel, refreshCaptchaPanel, lockGuild, unlockGuild, startRaid, endRaid, unquarantine,
} from '../modules/protection.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

const iconUrl = (id, icon) => (icon ? `https://cdn.discordapp.com/icons/${id}/${icon}.${icon.startsWith('a_') ? 'gif' : 'png'}?size=128` : null);
const DATA_URI = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;

export function guildRouter(client) {
  const r = Router();

  const userInfo = (id) => {
    const u = client.users.cache.get(id);
    return { id, name: u ? (u.globalName ?? u.username) : `Usuário ${id.slice(-4)}`, avatar: u?.displayAvatarURL({ size: 64 }) ?? null };
  };

  // Lista de servidores: os que a pessoa é dona e os que o dono liberou para ela (painel → Acesso ao painel)
  r.get('/', (req, res) => {
    const uid = req.session.user.id;
    const list = req.session.guilds
      .filter((g) => {
        const live = client.guilds.cache.get(g.id);
        if (live) return live.ownerId === uid || !!accessOf(live, uid);
        return g.owner; // bot ainda não está lá: só o dono pode adicionar
      })
      .map((g) => {
        const live = client.guilds.cache.get(g.id);
        const plan = planOf(g.id);
        // sem plano grátis: precisa ativar uma chave antes de colocar o bot
        const needsKey = requiresPlan() && !plan.assigned && !isBotOwner(uid);
        // quem pode comprar/ativar o plano: o dono, ou quem tem acesso a tudo no painel (igual ao buyer abaixo)
        const acc = live ? accessOf(live, uid) : null;
        const canBuy = live ? !!acc && (acc.role === 'owner' || !acc.areas.length) : !!g.owner;
        return {
          id: g.id, name: g.name, icon: iconUrl(g.id, g.icon), botIn: !!live, role: live && live.ownerId !== uid ? 'member' : 'owner', canBuy,
          invite: needsKey && !live ? null : inviteUrl(g.id),
          needsKey,
          plan: { id: plan.id, name: plan.name, color: plan.color, until: plan.until, assigned: plan.assigned, none: !!plan.none },
        };
      })
      .sort((a, b) => Number(b.botIn) - Number(a.botIn) || a.name.localeCompare(b.name));
    res.json({ guilds: list, requirePlan: requiresPlan(), shop: shopReady() });
  });

  // ── comprar plano pelo site (Pix / Mercado Pago). Vale antes de adicionar o bot também. ──
  // Com o bot lá: dono ou quem tem acesso a tudo no painel. Sem o bot: só o dono (segundo o Discord, no login).
  const buyer = async (req, id) => {
    const u = req.session.user;
    const b = blockedList();
    if (b.guilds.some((x) => x.id === id) || b.users.some((x) => x.id === u.id)) throw new HttpError(403, 'Este servidor não pode usar o bot.');
    const live = client.guilds.cache.get(id);
    if (live) {
      const member = await live.members.fetch(u.id).catch(() => null);
      const access = member ? accessOf(live, member.id) : null;
      if (!access || (access.role !== 'owner' && access.areas.length)) throw new HttpError(403, 'Só o dono do servidor (ou quem tem acesso a tudo no painel) compra o plano.');
      return { guildName: live.name, botIn: true };
    }
    const g = req.session.guilds?.find((x) => x.id === id);
    if (!g?.owner) throw new HttpError(403, 'Só o dono do servidor compra o plano antes de adicionar o bot.');
    return { guildName: g.name, botIn: false };
  };
  shopRoutes(r, { buyer, invite: (id) => inviteUrl(id) });

  // Ativar uma chave num servidor em que o bot ainda não está (para poder adicionar o bot depois).
  // Só o dono do servidor (segundo o Discord, no login). Com o bot já lá, usa /:guildId/plan/redeem.
  r.post('/:guildId/activate-key', (req, res) => {
    const id = req.params.guildId;
    if (client.guilds.cache.has(id)) throw new HttpError(400, 'O bot já está nesse servidor. Ative a chave na página Plano do painel dele.');
    const g = req.session.guilds?.find((x) => x.id === id);
    if (!g?.owner) throw new HttpError(403, 'Só o dono do servidor ativa a chave antes de adicionar o bot.');
    const b = blockedList();
    if (b.guilds.some((x) => x.id === id) || b.users.some((x) => x.id === req.session.user.id)) throw new HttpError(403, 'Este servidor não pode usar o bot.');
    const u = req.session.user;
    try {
      const out = redeemPlanKey({ id, name: g.name, client }, { id: u.id, username: u.username, globalName: u.globalName }, req.body?.key, req.body?.confirm === true);
      res.json({ ...out, invite: inviteUrl(id) });
    } catch (err) {
      throw new HttpError(err.status ?? 400, err.message);
    }
  });

  // Middleware: o bot precisa estar no servidor e a pessoa precisa ser a dona ou ter sido liberada por ela
  // (checado ao vivo a cada pedido). Quem foi liberado só para algumas áreas só mexe nelas.
  r.use('/:guildId', async (req, res, next) => {
    const guild = client.guilds.cache.get(req.params.guildId);
    if (!guild) return next(new HttpError(404, 'O bot não está neste servidor.'));
    const member = await guild.members.fetch(req.session.user.id).catch(() => null);
    if (!member) return next(new HttpError(403, 'Você não está neste servidor.'));
    const access = accessOf(guild, member.id);
    if (!access) return next(new HttpError(403, 'Só o dono do servidor e as pessoas que ele liberar podem abrir o painel.'));
    const area = areaOfPath(req.path);
    if (!canUseArea(access, area)) return next(new HttpError(403, area === 'owner' ? 'Só o dono do servidor pode fazer isso.' : 'O dono não liberou essa parte do painel para você.'));
    // sem plano: o painel só abre a página Plano (dados básicos do servidor + ativar chave)
    if (planOf(guild.id).none && !(req.method === 'GET' && req.path === '/') && !req.path.startsWith('/plan/'))
      return next(new HttpError(403, `Este servidor ainda não tem plano. ${getPlanHint()} na página Plano para usar o painel.`));
    // o plano do servidor também precisa incluir a área (e o perfil do bot, que é à parte)
    const notInPlan = areaBlock(guild.id, area) ?? (req.path.startsWith('/appearance') && req.method !== 'GET' && !planAppearance(guild.id) ? `Mudar o perfil do bot não está no plano ${planOf(guild.id).name} deste servidor.` : null);
    if (notInPlan) return next(new HttpError(403, notInPlan));
    req.guild = guild;
    req.member = member;
    req.access = access;
    // idioma "automático": o bot segue o idioma do site do dono (muda junto quando ele troca no seletor)
    if (access.role === 'owner') followOwnerLang(client, member.id, req.get('x-lang'), [guild.id]);
    // painéis publicados pelo site usam a cor do sistema deles (painel → Cores)
    emojiContext.run({ guildId: guild.id, system: systemOfPath(req.path) }, next);
  });

  r.get('/:guildId', (req, res) => {
    const g = req.guild;
    const channels = g.channels.cache
      .filter((c) => !c.isThread())
      .map((c) => ({ id: c.id, name: c.name, type: c.type, parentId: c.parentId, position: c.rawPosition ?? c.position ?? 0 }))
      .sort((a, b) => a.position - b.position);
    const roles = g.roles.cache
      .filter((x) => x.id !== g.id)
      .map((x) => ({ id: x.id, name: x.name, color: x.hexColor, position: x.position, managed: x.managed, assignable: !x.managed && g.members.me && g.members.me.roles.highest.comparePositionTo(x) > 0, perms: x.permissions.toArray() }))
      .sort((a, b) => b.position - a.position);
    res.json({
      guild: {
        id: g.id,
        name: g.name,
        icon: g.iconURL({ size: 128 }),
        banner: g.bannerURL({ size: 1024 }),
        memberCount: g.memberCount,
        premiumTier: g.premiumTier,
        features: g.features,
        ownerId: g.ownerId,
      },
      channels,
      roles,
      channelTypes: { text: [ChannelType.GuildText, ChannelType.GuildAnnouncement], voice: [ChannelType.GuildVoice, ChannelType.GuildStageVoice], category: [ChannelType.GuildCategory] },
      config: getGuildConfig(g.id),
      defaults: DEFAULT_GUILD_CONFIG,
      bot: botProfile(g),
      commands: publicCommandList(g.id),
      categories: CATEGORIES,
      features: ownerFeatures(g.id), // recursos extras que o dono do bot liberou (Draft LoL…)
      access: req.access, // { role: 'owner' | 'member', areas } — o painel esconde o que a pessoa não pode mexer
      areas: AREAS,
      plan: planOf(g.id), // plano que vale agora (o painel trava o que ele não inclui)
      planInfo: { ...publicPlans(), gated: GATED },
    });
  });

  // ── ativar plano com uma chave (o dono ou quem tem acesso a tudo) ──
  r.post('/:guildId/plan/redeem', (req, res) => {
    if (req.access.role !== 'owner' && req.access.areas.length) throw new HttpError(403, 'Só o dono do servidor ou quem tem acesso a tudo no painel ativa chaves.');
    try {
      res.json(redeemPlanKey(req.guild, req.member.user, req.body?.key, req.body?.confirm === true));
    } catch (err) {
      throw new HttpError(err.status ?? 400, err.message);
    }
  });

  // ── acesso ao painel (só o dono) ──
  const accessJson =(a) => ({ ...a, user: userInfo(a.userId), addedByUser: a.addedBy ? userInfo(a.addedBy) : null });
  r.get('/:guildId/access', async (req, res) => {
    const list = listAccess(req.guild.id);
    const missing = list.map((a) => a.userId).filter((id) => !client.users.cache.has(id));
    if (missing.length) await Promise.all(missing.map((id) => client.users.fetch(id).catch(() => null)));
    res.json({ users: list.map(accessJson), owner: userInfo(req.guild.ownerId), max: planLimit(req.guild.id, 'access') });
  });
  r.post('/:guildId/access', async (req, res) => {
    const userId = String(req.body?.userId ?? '').replace(/\D/g, '');
    const member = userId ? await req.guild.members.fetch(userId).catch(() => null) : null;
    if (!member) throw new HttpError(400, 'Essa pessoa não está no servidor.');
    if (member.user.bot) throw new HttpError(400, 'Bots não usam o painel.');
    if (member.id === req.guild.ownerId) throw new HttpError(400, 'O dono já tem acesso a tudo.');
    try {
      addAccess(req.guild.id, member.id, req.body?.areas, req.member.id, planLimit(req.guild.id, 'access'));
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    const entry = listAccess(req.guild.id).find((a) => a.userId === member.id);
    await sendLog(req.guild, 'moderation', { title: '🔑 Acesso ao painel', body: `<@${req.member.id}> liberou o painel para <@${member.id}> (${areasText(entry.areas)}).` });
    res.json({ users: listAccess(req.guild.id).map(accessJson) });
  });
  r.patch('/:guildId/access/:userId', async (req, res) => {
    try {
      const entry = updateAccess(req.guild.id, req.params.userId, req.body?.areas);
      await sendLog(req.guild, 'moderation', { title: '🔑 Acesso ao painel', body: `<@${req.member.id}> mudou o acesso de <@${entry.userId}> para: ${areasText(entry.areas)}.` });
    } catch (err) {
      throw new HttpError(404, err.message);
    }
    res.json({ users: listAccess(req.guild.id).map(accessJson) });
  });
  r.delete('/:guildId/access/:userId', async (req, res) => {
    if (removeAccess(req.guild.id, req.params.userId))
      await sendLog(req.guild, 'moderation', { title: '🔑 Acesso ao painel', body: `<@${req.member.id}> tirou o acesso ao painel de <@${req.params.userId}>.` });
    res.json({ users: listAccess(req.guild.id).map(accessJson) });
  });

  r.put('/:guildId/config/:section', async (req, res) => {
    const { section } = req.params;
    if (!(section in DEFAULT_GUILD_CONFIG) || section === 'plan') throw new HttpError(400, 'Seção inválida.');
    if (section === 'draft' && !hasFeature(req.guild.id, 'draft')) throw new HttpError(403, 'O Draft de LoL não está liberado neste servidor.');
    if (section === 'cidade' && !hasFeature(req.guild.id, 'cidade')) throw new HttpError(403, 'A Cidade RP não está liberada neste servidor.');
    const cfg = setGuildSection(req.guild.id, section, req.body ?? {});
    // idioma do bot: os comandos do servidor são registrados de novo (nomes e descrições no idioma novo)
    if (section === 'language') langEvents.emit('change', req.guild.id);
    // painéis fixos se atualizam sozinhos com a configuração nova
    if (section === 'economy') refreshShopPanel(req.guild).catch(() => null);
    if (section === 'tickets') refreshTicketPanel(req.guild).catch(() => null);
    if (section === 'staff') refreshVerifyPanel(req.guild).catch(() => null);
    if (section === 'protection') refreshCaptchaPanel(req.guild).catch(() => null);
    if (section === 'autoclean') onCleanConfig(req.guild).catch(() => null);
    if (section === 'cidade') refreshCityPanels(req.guild).catch(() => null);
    if (section === 'fivem') {
      refreshFivem(req.guild).catch(() => null);
      if (cfg.fivem.city.address) refreshCity(req.guild, { force: true }).catch(() => null);
    }
    await sendLog(req.guild, 'moderation', { title: '🧭 Dashboard', body: `<@${req.member.id}> alterou a seção **${section}** pela dashboard.` });
    res.json({ config: cfg });
  });

  r.post('/:guildId/config/:section/reset', (req, res) => {
    const { section } = req.params;
    if (!(section in DEFAULT_GUILD_CONFIG) || section === 'plan') throw new HttpError(400, 'Seção inválida.');
    const cfg = structuredClone(getGuildConfig(req.guild.id));
    cfg[section] = structuredClone(DEFAULT_GUILD_CONFIG[section]);
    const saved = saveGuildConfig(req.guild.id, cfg);
    if (section === 'language') langEvents.emit('change', req.guild.id);
    res.json({ config: saved });
  });

  // ── Cidade RP (recurso extra): conexão com o servidor FiveM, whitelist, banimentos, avisos… ──
  cityRoutes(r, {
    guild: (req) => req.guild,
    userInfo,
    fetchUsers: async (ids) => {
      const missing = ids.filter((id) => !client.users.cache.has(id)).slice(0, 60);
      if (missing.length) await Promise.all(missing.map((id) => client.users.fetch(id).catch(() => null)));
    },
  });

  // ── draft de LoL: os últimos do servidor (só com o recurso liberado pelo dono do bot) ──
  r.get('/:guildId/draft', (req, res) => {
    if (!hasFeature(req.guild.id, 'draft')) throw new HttpError(403, 'O Draft de LoL não está liberado neste servidor.');
    const list = guildDrafts(req.guild.id).map((d) => ({
      id: d.id,
      url: draftUrl(d),
      status: d.status,
      format: d.format,
      score: d.score,
      winner: d.winner,
      host: d.players[d.hostId]?.name ?? d.hostName,
      hostId: d.hostId,
      teams: { a: d.teams.a.map((id) => d.players[id]?.name ?? id), b: d.teams.b.map((id) => d.players[id]?.name ?? id) },
      games: d.games.length,
      createdAt: d.createdAt,
      endedAt: d.endedAt ?? null,
    }));
    res.json({ drafts: list });
  });

  r.get('/:guildId/stats', (req, res) => {
    const g = req.guild;
    const members = allMembers(g.id);
    const usage = commandUsage(g.id, 14);
    res.json({
      members: g.memberCount,
      channels: g.channels.cache.size,
      roles: g.roles.cache.size,
      boosts: g.premiumSubscriptionCount ?? 0,
      tracked: members.length,
      activeVips: members.filter((m) => isVipActive(m.data)).length,
      totalMessages: members.reduce((a, m) => a + m.data.stats.messages, 0),
      totalVoiceHours: Math.round(members.reduce((a, m) => a + m.data.stats.voiceSeconds, 0) / 3600),
      usage,
      infractions: infractionCounts(g.id),
      recent: recentInfractions(g.id, 8).map((i) => ({ ...i, user: userInfo(i.user_id), moderator: i.moderator_id ? userInfo(i.moderator_id) : null })),
      topCoins: leaderboard(g.id, (d) => d.wallet + d.bank, 5).map((x) => ({ ...userInfo(x.userId), score: x.score })),
      topStaff: leaderboard(g.id, (d) => (d.stats.movStartedAt ? computePoints(g.id, d) : 0), 5).map((x) => ({ ...userInfo(x.userId), score: x.score })),
    });
  });

  r.post('/:guildId/appearance', async (req, res) => {
    const { nick, bio, avatar, banner } = req.body ?? {};
    const changes = {};
    if (nick !== undefined) changes.nick = nick ? String(nick).slice(0, 32) : null;
    if (bio !== undefined) changes.bio = bio ? String(bio).slice(0, 190) : null;
    for (const [key, val] of Object.entries({ avatar, banner })) {
      if (val === undefined) continue;
      if (val !== null && !DATA_URI.test(val)) throw new HttpError(400, `Imagem de ${key} inválida.`);
      changes[key] = val;
    }
    try {
      await editBotProfile(req.guild, changes);
    } catch (err) {
      throw new HttpError(400, `O Discord recusou a alteração: ${err.message}`);
    }
    // espera o gateway atualizar o cache do membro
    await new Promise((r2) => setTimeout(r2, 800));
    res.json({ bot: botProfile(req.guild) });
  });

  r.post('/:guildId/welcome/test', async (req, res) => {
    const cfg = getGuildConfig(req.guild.id).welcome;
    const ch = req.guild.channels.cache.get(cfg.channelId);
    if (!ch?.isTextBased()) throw new HttpError(400, 'Escolha um canal de boas-vindas válido e salve antes de testar.');
    try {
      await sendWelcome(req.member, ch, { test: true });
    } catch (err) {
      throw new HttpError(400, `Não consegui mandar no canal: ${err.message}`);
    }
    res.json({ ok: true });
  });
  // prévia da imagem de boas-vindas com a sua foto (usa o que está no painel, mesmo sem salvar)
  r.post('/:guildId/welcome/card', async (req, res) => {
    const png = await welcomeCardFor(req.member, cleanWelcomeCard(req.body?.card));
    res.json({ image: `data:image/png;base64,${png.toString('base64')}` });
  });

  // ── mensagens e embeds V2 (criar, enviar, editar as enviadas) ──
  messageRoutes(r);

  // ── tickets ──
  r.get('/:guildId/tickets', (req, res) => {
    const g = req.guild.id;
    const open = openTickets(g).map((t) => ({ ...t, owner: userInfo(t.ownerId), claimer: t.claimedBy ? userInfo(t.claimedBy) : null, channelName: req.guild.channels.cache.get(t.channelId)?.name ?? null }));
    const history = closedTickets(g, 40).map((t) => ({ ...t, answers: undefined, owner: userInfo(t.ownerId), claimer: t.claimedBy ? userInfo(t.claimedBy) : null }));
    const week = history.filter((t) => t.closedAt > Date.now() - 7 * 86_400_000);
    const rated = history.filter((t) => t.rating);
    res.json({
      open: open.sort((a, b) => b.openedAt - a.openedAt),
      history,
      stats: { open: open.length, closedWeek: week.length, avgRating: rated.length ? rated.reduce((a, t) => a + t.rating, 0) / rated.length : null, rated: rated.length },
      panels: publishedPanels(g), // { [painel]: { channelId, messageId } }
    });
  });

  // publica um painel (body.panelId) no canal escolhido para ele
  r.post('/:guildId/tickets/panel', async (req, res) => {
    const panel = panelById(req.guild.id, req.body?.panelId ?? null);
    if (!panel) throw new HttpError(404, 'Esse painel não existe mais. Salve e tente de novo.');
    const ch = req.guild.channels.cache.get(panel.channelId);
    if (!ch?.isTextBased?.()) throw new HttpError(400, 'Escolha o canal deste painel e salve antes.');
    try {
      await postTicketPanel(req.guild, ch, panel.id);
    } catch (err) {
      throw new HttpError(400, `Não consegui publicar no canal: ${err.message}`);
    }
    res.json({ ok: true, panels: publishedPanels(req.guild.id) });
  });

  // ── verificação por foto: painel "Pedir verificação" ──
  r.post('/:guildId/staff/verify-panel', async (req, res) => {
    try {
      await postVerifyPanel(req.guild);
    } catch (err) {
      throw new HttpError(400, err.message.startsWith('Escolha') ? err.message : `Não consegui enviar no canal: ${err.message}`);
    }
    res.json({ ok: true });
  });

  // ── ranking da staff (painel automático) ──
  r.post('/:guildId/ranking/post', async (req, res) => {
    const ch = req.guild.channels.cache.get(getGuildConfig(req.guild.id).staff.ranking.channelId);
    if (!ch?.isTextBased?.()) throw new HttpError(400, 'Escolha o canal do ranking e salve antes.');
    try {
      await postRankPanel(req.guild, ch);
    } catch (err) {
      throw new HttpError(400, `Não consegui publicar no canal: ${err.message}`);
    }
    res.json({ ok: true });
  });

  // ── loja (painel fixo) ──
  r.get('/:guildId/shop', (req, res) => {
    const g = req.guild.id;
    res.json({ sold: Object.fromEntries(itemsOf(g).map((i) => [i.id, soldOf(g, i.id)])), panel: getState(g, 'shop:panel') });
  });
  r.post('/:guildId/shop/panel', async (req, res) => {
    const ch = req.guild.channels.cache.get(getGuildConfig(req.guild.id).economy.storePanel.channelId);
    if (!ch?.isTextBased?.()) throw new HttpError(400, 'Escolha o canal da loja e salve antes.');
    try {
      await postShopPanel(req.guild, ch);
    } catch (err) {
      throw new HttpError(400, `Não consegui publicar no canal: ${err.message}`);
    }
    res.json({ ok: true });
  });

  // ── metas da staff (tabela do painel) ──
  r.get('/:guildId/staff/goals', async (req, res) => {
    const g = req.guild;
    const s = getGuildConfig(g.id).staff;
    const roles = [...new Set([...s.staffRoles, ...s.adminRoles, ...getGuildConfig(g.id).moderation.modRoles])];
    if (roles.length) await g.members.fetch().catch(() => null);
    const people = roles.length ? [...g.members.cache.values()].filter((m) => !m.user.bot && roles.some((id) => m.roles.cache.has(id))) : [];
    const rows = people.slice(0, 200).map((m) => {
      const p = goalProgress(g.id, m.id);
      return { ...userInfo(m.id), areas: p.areas, overall: p.overall, pass: p.pass, absent: p.absent, exempt: s.goals.exemptRoles.some((id) => m.roles.cache.has(id)) };
    });
    res.json({ period: currentPeriod(g.id), rows: rows.sort((a, b) => b.overall - a.overall) });
  });

  // ── FiveM: números do período, baú, ponto, pendências e painéis ──
  r.get('/:guildId/fivem', async (req, res) => {
    const g = req.guild;
    const c = fivemCfg(g.id);
    const per = fivemPeriod(g.id);
    const datas = new Map(allMembers(g.id).map((x) => [x.userId, x.data]));
    if (c.memberRoles.length) await g.members.fetch().catch(() => null);
    const ids = new Set(c.memberRoles.length ? [...g.members.cache.values()].filter((m) => !m.user.bot && c.memberRoles.some((id) => m.roles.cache.has(id))).map((m) => m.id) : []);
    for (const [id, d] of datas) if (d.rp?.week?.start === per.start || activeAdvs(d).length) ids.add(id);
    const shifts = shiftsOf(g.id);
    for (const id of Object.keys(shifts)) ids.add(id);
    const list = [...ids].slice(0, 300);
    const missing = list.filter((id) => !client.users.cache.has(id)).slice(0, 80);
    if (missing.length) await Promise.all(missing.map((id) => client.users.fetch(id).catch(() => null)));
    const now = Date.now();
    const rows = list.map((id) => {
      const m = g.members.cache.get(id) ?? null;
      const d = datas.get(id) ?? getMember(g.id, id);
      const p = fivemProgress(g.id, id, m, d, per);
      const s = shifts[id];
      return {
        ...userInfo(id),
        member: !!m,
        farm: p.w.farm,
        total: p.total,
        ponto: p.w.ponto + (s ? Math.floor(workedMs(s, now) / 1000) : 0),
        actions: p.w.actions,
        goal: p.rows,
        hours: p.hours,
        pass: p.pass,
        hasGoal: p.hasGoal,
        away: p.away,
        exempt: p.exempt,
        advs: activeAdvs(d).length,
        rpName: d.rp?.name || null,
        passport: d.rp?.passport || null,
        onDuty: s ? { start: s.start, paused: !!s.pausedAt } : null,
      };
    });
    const sales = getState(g.id, 'fv:sales');
    const panels = { ...fivemPanels(g.id) };
    const city = cityPanelOf(g.id);
    if (city) panels.city = city;
    res.json({
      period: per,
      rows: rows.sort((a, b) => b.total - a.total || b.ponto - a.ponto),
      stock: stockOf(g.id),
      chestLog: chestLog(g.id).slice(0, 40).map((x) => ({ ...x, user: x.by ? userInfo(x.by) : null })),
      pending: { farm: pendingFarm(g.id).length, recruits: pendingRecruits(g.id).length },
      history: getState(g.id, 'fv:hist', []) ?? [],
      orders: allOrders(g.id).slice(0, 30).map((o) => ({ ...o, byUser: userInfo(o.by) })),
      sales: sales?.start === per.start ? sales : null,
      panels,
      city: cityState(g.id),
    });
  });

  // publica um painel fixo (farm, chest, ponto, recruit, city) no canal escolhido para ele
  r.post('/:guildId/fivem/panel', async (req, res) => {
    const kind = String(req.body?.kind ?? '');
    const g = req.guild;
    const c = fivemCfg(g.id);
    if (kind !== 'city' && !(kind in PANEL_KINDS)) throw new HttpError(400, 'Painel inválido.');
    const chId = kind === 'city' ? c.city.channelId : panelChannelOf(g.id, kind);
    const ch = g.channels.cache.get(chId);
    if (!ch?.isTextBased?.()) throw new HttpError(400, 'Escolha o canal deste painel e salve antes.');
    if (kind === 'city' && !c.city.address) throw new HttpError(400, 'Coloque o endereço da cidade e salve antes.');
    try {
      if (kind === 'city') await postCityPanel(g, ch);
      else await postFivemPanel(g, kind, ch);
    } catch (err) {
      throw new HttpError(400, `Não consegui publicar no canal: ${err.message}`);
    }
    const panels = { ...fivemPanels(g.id) };
    if (cityPanelOf(g.id)) panels.city = cityPanelOf(g.id);
    res.json({ ok: true, panels });
  });

  // ajusta o estoque do baú (valor exato)
  r.post('/:guildId/fivem/stock', async (req, res) => {
    const qty = Math.floor(Number(req.body?.qty));
    if (!Number.isFinite(qty) || qty < 0 || qty > 1e9) throw new HttpError(400, 'Quantidade inválida.');
    const r2 = await moveStock(req.guild, { itemId: String(req.body?.itemId ?? ''), qty, by: req.member.id, reason: 'Ajuste pelo painel do site', kind: 'set' });
    if (r2.error) throw new HttpError(400, r2.error);
    res.json({ stock: stockOf(req.guild.id), chestLog: chestLog(req.guild.id).slice(0, 40).map((x) => ({ ...x, user: x.by ? userInfo(x.by) : null })) });
  });

  // fecha o período agora (relatório + advertências) e começa outro
  r.post('/:guildId/fivem/close', async (req, res) => {
    const result = await closeNow(req.guild, req.member);
    res.json({ ok: true, result, period: fivemPeriod(req.guild.id) });
  });

  // testa o endereço da cidade sem salvar
  r.post('/:guildId/fivem/city/test', async (req, res) => {
    const address = String(req.body?.address ?? fivemCfg(req.guild.id).city.address ?? '').slice(0, 120);
    const st = await fetchStatus(address);
    res.json({ status: { ...st, list: st.list.slice(0, 40) } });
  });

  // ── stories: limpar o canal agora ──
  r.post('/:guildId/instagram/stories/clear', async (req, res) => {
    const n = await clearStories(req.guild);
    setState(req.guild.id, 'stories:lastClear', Date.now());
    res.json({ removed: n });
  });

  // ── limpeza automática ──
  r.get('/:guildId/autoclean', async (req, res) => res.json(await cleanInfo(req.guild)));
  r.post('/:guildId/autoclean/run', async (req, res) => {
    const rule = findRule(req.guild.id, String(req.body?.ruleId ?? ''));
    if (!rule) throw new HttpError(404, 'Essa regra não existe mais. Salve e tente de novo.');
    const r = await cleanNow(req.guild, rule, { by: req.member.id });
    if (!r.channels) throw new HttpError(400, 'Nenhum canal desta regra pode ser limpo. Veja os canais e as permissões do bot.');
    res.json({ ...r, info: await cleanInfo(req.guild) });
  });
  r.post('/:guildId/autoclean/notice', async (req, res) => {
    try {
      const sent = await postNotices(req.guild, String(req.body?.ruleId ?? ''));
      res.json({ sent, info: await cleanInfo(req.guild) });
    } catch (err) {
      throw new HttpError(400, err.message);
    }
  });

  // ── busca de membros (dono de família, VIP…) ──
  r.get('/:guildId/members/search', async (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 32);
    if (!q) return res.json({ members: [] });
    let found = [];
    if (/^\d{17,20}$/.test(q)) {
      const m = await req.guild.members.fetch(q).catch(() => null);
      if (m) found = [m];
    } else {
      found = [...(await req.guild.members.search({ query: q, limit: 10 }).catch(() => new Map())).values()];
    }
    res.json({ members: found.filter((m) => !m.user.bot).map((m) => ({ id: m.id, name: m.displayName, username: m.user.username, avatar: m.displayAvatarURL({ size: 64 }) })) });
  });

  // ── VIPs ──
  const vipJson = (guildId, m) => ({
    ...userInfo(m.userId),
    expiresAt: m.data.vip.expiresAt,
    since: m.data.vip.since ?? null,
    active: isVipActive(m.data),
    tierId: tierOf(guildId, m.data.vip)?.id ?? null,
    roleId: m.data.vip.roleId ?? null,
    channelId: m.data.vip.channelId ?? null,
  });
  r.get('/:guildId/vips', (req, res) => {
    const list = allMembers(req.guild.id)
      .filter((m) => m.data.vip)
      .map((m) => vipJson(req.guild.id, m))
      .sort((a, b) => Number(b.active) - Number(a.active) || b.expiresAt - a.expiresAt);
    res.json({ vips: list });
  });

  const vipMember = async (req, raw) => {
    const userId = String(raw ?? '').replace(/\D/g, '');
    const member = userId ? await req.guild.members.fetch(userId).catch(() => null) : null;
    if (!member || member.user.bot) throw new HttpError(400, 'Membro não encontrado neste servidor.');
    return member;
  };
  const tierParam = (req, id) => {
    if (id == null || id === '') return null;
    if (!tierById(req.guild.id, String(id))) throw new HttpError(400, 'Esse nível não existe (salve os níveis antes).');
    return String(id);
  };

  r.post('/:guildId/vips', async (req, res) => {
    const member = await vipMember(req, req.body?.userId);
    const days = req.body?.days == null || req.body.days === '' ? null : Math.min(3650, Math.max(1, Number(req.body.days) || 30));
    const vip = await grantVip(req.guild, member, { days, tierId: tierParam(req, req.body?.tierId), staff: req.member.user });
    res.json({ vip: { ...vip, tier: undefined, previousTier: undefined } });
  });

  // muda o nível e/ou soma dias
  r.patch('/:guildId/vips/:userId', async (req, res) => {
    const member = await vipMember(req, req.params.userId);
    if (!isVipActive(getMember(req.guild.id, member.id))) throw new HttpError(400, 'Este membro não é VIP ativo.');
    const addDays = Math.min(3650, Math.max(0, Number(req.body?.addDays) || 0));
    const vip = await grantVip(req.guild, member, { days: addDays, tierId: tierParam(req, req.body?.tierId), staff: req.member.user });
    res.json({ vip: { ...vip, tier: undefined, previousTier: undefined } });
  });

  r.delete('/:guildId/vips/:userId', async (req, res) => {
    await revokeVip(req.guild, req.params.userId, `Removido pela dashboard (${req.member.user.username})`);
    res.json({ ok: true });
  });

  // ── Famílias ──
  const famJson = (f) => ({ ...f, owner: userInfo(f.ownerId), people: f.members.map(userInfo) });
  const famRoute = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof FamilyError) throw new HttpError(400, err.message.replace(/<@(\d+)>/g, (_, id) => userInfo(id).name).replace(/\*\*/g, ''));
      throw err;
    }
  };
  const famOr404 = (req) => getFamily(req.guild.id, req.params.famId) ?? (() => { throw new HttpError(404, 'Família não encontrada.'); })();

  r.get('/:guildId/families', async (req, res) => {
    const families = listFamilies(req.guild.id);
    const missing = [...new Set(families.flatMap((f) => [f.ownerId, ...f.members]))].filter((id) => !client.users.cache.has(id));
    if (missing.length) await req.guild.members.fetch({ user: missing.slice(0, 100) }).catch(() => null);
    res.json({ families: families.map(famJson) });
  });

  r.post(
    '/:guildId/families',
    famRoute(async (req, res) => {
      const { name, ownerId, emoji, color, max, description } = req.body ?? {};
      const owner = await vipMember(req, ownerId);
      const f = await createFamily(req.guild, { name, ownerId: owner.id, emoji, color, max, description, createdBy: req.member.id });
      res.json({ family: famJson(f) });
    }),
  );

  r.patch(
    '/:guildId/families/:famId',
    famRoute(async (req, res) => {
      let f = famOr404(req);
      const { name, emoji, color, max, description, ownerId } = req.body ?? {};
      f = await editFamily(req.guild, f, { name, emoji, color, max, description });
      if (ownerId && ownerId !== f.ownerId) {
        const owner = await vipMember(req, ownerId);
        f = await setOwner(req.guild, f, owner.id, req.member.id);
      }
      res.json({ family: famJson(f) });
    }),
  );

  r.delete(
    '/:guildId/families/:famId',
    famRoute(async (req, res) => {
      await deleteFamily(req.guild, famOr404(req), req.member.id);
      res.json({ ok: true });
    }),
  );

  r.post(
    '/:guildId/families/:famId/members',
    famRoute(async (req, res) => {
      const m = await vipMember(req, req.body?.userId);
      res.json({ family: famJson(await addMember(req.guild, famOr404(req), m.id, req.member.id)) });
    }),
  );

  r.delete(
    '/:guildId/families/:famId/members/:userId',
    famRoute(async (req, res) => {
      res.json({ family: famJson(await removeMember(req.guild, famOr404(req), req.params.userId, `<@${req.member.id}> tirou <@${req.params.userId}> pela dashboard.`)) });
    }),
  );

  r.post(
    '/:guildId/families/:famId/co/:userId',
    famRoute(async (req, res) => {
      const f = famOr404(req);
      res.json({ family: famJson(await setCoOwner(req.guild, f, req.params.userId, !f.coOwners.includes(req.params.userId))) });
    }),
  );

  // ── Anúncios por DM ──
  r.get('/:guildId/announcements', (req, res) => {
    res.json({ announcements: listAnnouncements(req.guild.id, 20) });
  });

  r.post('/:guildId/announcements', async (req, res) => {
    const { title, content, roleId, confirm } = req.body ?? {};
    if (!confirm) throw new HttpError(400, 'Confirme que os membros aceitaram receber anúncios.');
    if (!content || String(content).trim().length < 3) throw new HttpError(400, 'Escreva a mensagem do anúncio.');
    const role = req.guild.roles.cache.get(roleId);
    if (!role || role.id === req.guild.id) throw new HttpError(400, 'Escolha um cargo específico.');
    const id = createAnnouncement({ guildId: req.guild.id, authorId: req.member.id, title: String(title ?? '').slice(0, 100), content: String(content).slice(0, 2000), roleId: role.id });
    res.json({ id });
  });

  r.post('/:guildId/announcements/:id/cancel', (req, res) => {
    const a = getAnnouncement(Number(req.params.id));
    if (!a || a.guild_id !== req.guild.id) throw new HttpError(404, 'Anúncio não encontrado.');
    if (['queued', 'running'].includes(a.status)) updateAnnouncement(a.id, { status: 'cancelled', finished_at: Date.now() });
    res.json({ ok: true });
  });

  // ── Proteção ──
  r.get('/:guildId/protection', (req, res) => {
    res.json({
      status: protectionStatus(req.guild),
      quarantined: quarantinedList(req.guild.id).map((q) => ({ ...q, user: userInfo(q.userId) })),
    });
  });

  r.post('/:guildId/protection/automod-sync', async (req, res) => {
    try {
      res.json({ results: await syncNativeAutomod(req.guild) });
    } catch (err) {
      throw new HttpError(400, `O Discord recusou: ${err.message}`);
    }
  });

  r.post('/:guildId/protection/captcha-panel', async (req, res) => {
    const c = getGuildConfig(req.guild.id).protection.captcha;
    const ch = c.channelId ? req.guild.channels.cache.get(c.channelId) : null;
    if (!ch?.isTextBased()) throw new HttpError(400, 'Escolha e salve o canal de verificação antes.');
    await postCaptchaPanel(req.guild, ch);
    res.json({ ok: true });
  });

  r.post('/:guildId/protection/lockdown', async (req, res) => {
    const result = req.body?.active
      ? await lockGuild(req.guild, 'Lockdown pela dashboard', req.member.id, Number(req.body?.minutes) || 0)
      : await unlockGuild(req.guild, req.member.id);
    res.json({ result, status: protectionStatus(req.guild) });
  });

  r.post('/:guildId/protection/raid', async (req, res) => {
    if (req.body?.active) await startRaid(req.guild, { minutes: Number(req.body?.minutes) || undefined, byId: req.member.id, manual: true });
    else await endRaid(req.guild, req.member.id);
    res.json({ status: protectionStatus(req.guild) });
  });

  r.post('/:guildId/protection/unquarantine/:userId', async (req, res) => {
    const member = await req.guild.members.fetch(req.params.userId).catch(() => null);
    if (!member) throw new HttpError(404, 'Membro não está mais no servidor.');
    res.json(await unquarantine(member));
  });

  // ── Prévia do cartão de tellonym ──
  r.get('/:guildId/tellonym/preview', async (req, res) => {
    const png = await previewCard(String(req.query.theme ?? 'claro'), req.query.anon !== '0');
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }).send(png);
  });

  // ── Emojis próprios → servidor ──
  const EMOJI_SLOTS = [50, 100, 150, 250];
  const emojiInfo = (guild) => {
    const statics = guild.emojis.cache.filter((e) => !e.animated);
    return {
      installed: PACK.filter((p) => guild.emojis.cache.some((e) => e.name === p.name)).map((p) => p.name),
      used: statics.size,
      limit: EMOJI_SLOTS[guild.premiumTier] ?? 50,
      custom: customList(guild.id),
      maxCustom: planLimit(guild.id, 'emojis'),
      server: guild.emojis.cache.first(200).map((e) => ({ id: e.id, name: e.name, animated: e.animated })),
    };
  };

  r.get('/:guildId/emojis', (req, res) => res.json(emojiInfo(req.guild)));

  r.post('/:guildId/emojis', async (req, res) => {
    const wanted = new Set(Array.isArray(req.body?.names) ? req.body.names : []);
    const results = [];
    for (const p of PACK.filter((x) => wanted.has(x.name))) {
      if (req.guild.emojis.cache.some((e) => e.name === p.name)) {
        results.push({ name: p.name, status: 'já existe' });
        continue;
      }
      try {
        await req.guild.emojis.create({ attachment: path.join(EMOJI_DIR, `${p.name}.png`), name: p.name, reason: `Pacote Baicon por ${req.member.user.username}` });
        results.push({ name: p.name, status: 'adicionado' });
      } catch (err) {
        results.push({ name: p.name, status: 'erro', error: err.code === 30008 ? 'sem espaço de emoji no servidor' : err.message });
        if (err.code === 30008) break;
      }
    }
    res.json({ results, ...emojiInfo(req.guild) });
  });

  // ── Criador de emojis ──
  r.get('/:guildId/emoji-icons', (req, res) => res.json({ icons: searchIcons(String(req.query.q ?? '')), total: iconCount() }));

  r.post('/:guildId/emojis/custom', async (req, res) => {
    try {
      const created = await createCustomEmoji(req.guild, req.body ?? {}, req.member.id);
      await sendLog(req.guild, 'moderation', { title: '😀 Emoji criado', body: `<@${req.member.id}> criou ${created.code} \`:${created.name}:\` (${created.where === 'bot' ? 'no bot' : 'no servidor'}) pelo painel.` });
      res.json({ created, ...emojiInfo(req.guild) });
    } catch (err) {
      if (err instanceof EmojiError) throw new HttpError(400, err.message);
      throw err;
    }
  });

  r.delete('/:guildId/emojis/custom/:emojiId', async (req, res) => {
    try {
      await deleteCustomEmoji(req.guild, req.params.emojiId);
      res.json(emojiInfo(req.guild));
    } catch (err) {
      if (err instanceof EmojiError) throw new HttpError(404, err.message);
      throw err;
    }
  });

  // Resolve nomes de usuários (ex.: blacklist)
  r.post('/:guildId/users', async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 50).map((x) => String(x).replace(/\D/g, '')).filter(Boolean);
    const users = await Promise.all(ids.map((id) => client.users.fetch(id).then((u) => ({ id, name: u.globalName ?? u.username, avatar: u.displayAvatarURL({ size: 64 }) })).catch(() => ({ id, name: null, avatar: null }))));
    res.json({ users });
  });

  return r;
}
