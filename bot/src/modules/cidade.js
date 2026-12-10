// Status da cidade (servidor FiveM): painel que se atualiza sozinho com online/offline, jogadores e
// botão de conectar, e aviso quando a cidade cai ou volta. Aceita o código do cfx.re (cfx.re/join/abc123)
// ou IP:porta. Endereços internos (localhost, rede privada) são recusados.
import dns from 'node:dns/promises';
import net from 'node:net';
import { getGuildConfig, getState, setState, deleteState } from '../db/database.js';
import { container, text, sep, row, gallery, v2, card, COLORS, accentFor } from '../lib/ui.js';
import { withGuild } from '../lib/emojis.js';
import { cardEmoji, cardColor, cardText, fvButton, fvEmoji, panelBox } from './fivem.js';
import { log } from '../lib/logger.js';
import { bar, num, ts, truncate } from '../lib/util.js';

import { planAllows } from '../lib/plans.js';
const cityCfg = (g) => getGuildConfig(g).fivem.city;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; BaiconBot/1.0; +https://baicon.pages.dev)', Accept: 'application/json' };

/** "cfx.re/join/abc123" | "abc123" → { kind: 'cfx', code } · "1.2.3.4:30120" | "play.cidade.com" → { kind: 'direct', host, port } */
export function parseAddress(raw) {
  const s = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!s) return null;
  const cfx = /^(?:https?:\/\/)?(?:www\.)?cfx\.re\/join\/([a-z0-9]{4,10})$/i.exec(s) ?? /^([a-z0-9]{4,10})$/i.exec(s);
  if (cfx && !/^\d+$/.test(cfx[1])) return { kind: 'cfx', code: cfx[1].toLowerCase() };
  const hp = /^(?:https?:\/\/)?(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::(\d{2,5}))?$/i.exec(s);
  if (hp && (hp[1].includes('.') || hp[1].startsWith('['))) {
    const port = Number(hp[2] ?? 30120);
    if (port < 1 || port > 65535) return null;
    return { kind: 'direct', host: hp[1].replace(/^\[|\]$/g, ''), port };
  }
  return null;
}

/** IP de rede interna, loopback, link-local, multicast…? */
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    const v4 = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (v4) return isPrivateIp(v4[1]);
    return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x);
  }
  return true;
}

/** Resolve o host uma vez e devolve um IP público (o pedido vai direto nesse IP: sem troca de DNS no meio). */
async function publicIp(host) {
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error('Não achei esse endereço.');
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error('Esse endereço é de rede interna e não pode ser usado.');
  return addrs[0].address;
}

const strip = (s) => String(s ?? '').replace(/\^\d/g, '').replace(/\s+/g, ' ').trim();
const getJson = async (url, ms = 7000) => {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms), redirect: 'error' });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
};

/** Consulta a cidade agora. { online, players, max, name, list, at, error } */
export async function fetchStatus(address) {
  const a = parseAddress(address);
  const at = Date.now();
  if (!a) return { online: false, players: 0, max: 0, name: '', list: [], at, error: 'Endereço inválido. Use o código do cfx.re (ex.: abc123) ou IP:porta.' };
  try {
    if (a.kind === 'cfx') {
      const j = await getJson(`https://servers-frontend.fivem.net/api/servers/single/${a.code}`);
      const d = j?.Data ?? j?.data ?? {};
      const list = (d.players ?? []).map((p) => strip(p.name)).filter(Boolean);
      return { online: true, players: Number(d.clients ?? list.length) || 0, max: Number(d.sv_maxclients ?? d.svMaxclients ?? d.vars?.sv_maxClients) || 0, name: strip(d.vars?.sv_projectName || d.hostname), list, at, connect: `https://cfx.re/join/${a.code}` };
    }
    const ip = await publicIp(a.host);
    const base = `http://${net.isIPv6(ip) ? `[${ip}]` : ip}:${a.port}`;
    const [dyn, players] = await Promise.all([getJson(`${base}/dynamic.json`), getJson(`${base}/players.json`).catch(() => [])]);
    const list = (Array.isArray(players) ? players : []).map((p) => strip(p.name)).filter(Boolean);
    return { online: true, players: Number(dyn.clients ?? list.length) || 0, max: Number(dyn.sv_maxclients) || 0, name: strip(dyn.hostname), list, at, connect: null, direct: `${a.host}:${a.port}` };
  } catch (err) {
    // 404 no cfx = servidor fora da lista (desligado); erro de rede/tempo = fora do ar
    const known = /rede interna|Não achei/.test(err.message);
    return { online: false, players: 0, max: 0, name: '', list: [], at, error: known ? err.message : err.status === 404 ? 'A cidade não está na lista do FiveM (desligada?).' : 'A cidade não respondeu.' };
  }
}

const connectUrlOf = (c, st) => (/^https?:\/\//i.test(c.connectUrl) ? c.connectUrl : (st?.connect ?? null));

export function cityPayload(guild, st) {
  const g = guild.id;
  const c = cityCfg(g);
  const name = truncate(c.title || st?.name || 'Cidade', 100);
  const title = `## ${[cardEmoji(g, 'city'), name].filter(Boolean).join(' ')}`;
  const tag = (key, str) => [fvEmoji(g, key), str].filter(Boolean).join(' ');
  const head = [];
  const body = [];
  if (!st) head.push(text(`${title}\n-# Consultando…`), cardText(g, 'city'));
  else {
    const status = st.online ? `${tag('online', '**Online**')} — **${num(st.players)}**${st.max ? `/${num(st.max)}` : ''} jogadores${st.max ? `\n${bar(st.players, st.max, 14)}` : ''}` : `${tag('offline', '**Offline**')}${st.error ? `\n-# ${st.error}` : ''}`;
    head.push(text(`${title}\n${status}`), cardText(g, 'city'));
    if (c.showPlayers && st.online && st.list.length) body.push(text(`**Na cidade agora**\n${truncate(st.list.slice(0, 60).join(' · '), 1500)}${st.list.length > 60 ? `\n-# … e mais ${st.list.length - 60}` : ''}`));
    if (!connectUrlOf(c, st) && st.direct) body.push(text(`-# Para entrar: aperte F8 no FiveM e digite \`connect ${st.direct}\``));
  }
  const url = connectUrlOf(c, st);
  return v2([
    panelBox(g, 'city', {
      head,
      body,
      image: c.image,
      actions: [row(url ? fvButton(g, 'cityConnect', null, { url }) : null, fvButton(g, 'cityRefresh', 'rp:cidade'))],
      note: `-# Atualizado ${ts(st?.at ?? Date.now(), 'R')} • a cada ${Math.max(1, c.intervalMinutes)} min`,
      // cor vazia = verde/vermelho conforme a cidade; escolhida = fixa
      accent: cardColor(g, 'city', st ? (st.online ? COLORS.success : COLORS.danger) : accentFor(g)),
    }),
  ]);
}

export const cityState = (g) => getState(g, 'fv:city');
const PANEL = 'fv:panel:city';
export const cityPanelOf = (g) => getState(g, PANEL);

/** Consulta, guarda e avisa se a cidade caiu/voltou (cai só depois de 2 falhas seguidas). */
export async function refreshCity(guild, { force = false } = {}) {
  const g = guild.id;
  const c = cityCfg(g);
  if (!c.address) return null;
  const prev = cityState(g);
  if (!force && prev?.at && Date.now() - prev.at < Math.max(1, c.intervalMinutes) * 60_000 - 5000) return prev;
  if (force && prev?.at && Date.now() - prev.at < 15_000) return prev; // botão apertado várias vezes
  const st = await fetchStatus(c.address);
  const fails = st.online ? 0 : (prev?.fails ?? 0) + 1;
  const wasOnline = prev?.shown ?? null; // último estado anunciado
  const shown = st.online ? true : fails >= 2 ? false : (wasOnline ?? false);
  setState(g, 'fv:city', { ...st, fails, shown, since: shown !== wasOnline ? Date.now() : (prev?.since ?? Date.now()) });
  if (wasOnline !== null && shown !== wasOnline && c.notifyChannelId) {
    const ch = guild.channels.cache.get(c.notifyChannelId);
    const ping = c.pingRoleId && guild.roles.cache.has(c.pingRoleId) ? c.pingRoleId : null;
    if (ch?.isTextBased?.()) {
      const payload = card({ title: [fvEmoji(g, shown ? 'online' : 'offline'), shown ? 'A cidade voltou!' : 'A cidade caiu'].filter(Boolean).join(' '), body: `${shown ? `**${num(st.players)}** jogadores online agora.` : 'O servidor parou de responder. Avisamos quando voltar.'}${ping ? `\n<@&${ping}>` : ''}`, color: shown ? COLORS.success : COLORS.danger });
      payload.allowedMentions = { users: [], roles: ping ? [ping] : [], parse: [] };
      await ch.send(payload).catch(() => null);
    }
  }
  const panel = cityPanelOf(g);
  if (panel) {
    const ch = guild.channels.cache.get(panel.channelId);
    const msg = ch ? await ch.messages.fetch(panel.messageId).catch(() => null) : null;
    if (!msg) deleteState(g, PANEL);
    else await msg.edit({ components: cityPayload(guild, cityState(g)).components }).catch((e) => log.warn('cidade', e.message));
  }
  return cityState(g);
}

export async function postCityPanel(guild, channel) {
  const old = cityPanelOf(guild.id);
  if (old?.messageId) await guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => null);
  const st = (await refreshCity(guild, { force: true }).catch(() => null)) ?? cityState(guild.id);
  const msg = await channel.send(cityPayload(guild, st));
  setState(guild.id, PANEL, { channelId: channel.id, messageId: msg.id });
  return msg;
}

export function startCity(client) {
  const tick = async () => {
    for (const guild of client.guilds.cache.values()) {
      if (!planAllows(guild.id, 'fivem')) continue; // plano do servidor não inclui
      const f = getGuildConfig(guild.id).fivem;
      if (!f.enabled || !f.city.enabled || !f.city.address) continue;
      await withGuild(guild.id, () => refreshCity(guild), 'fivem').catch((err) => log.warn('cidade', guild.id, err.message));
    }
  };
  setInterval(tick, 60_000).unref();
  setTimeout(tick, 30_000).unref?.();
}
