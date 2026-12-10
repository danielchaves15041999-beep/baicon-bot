// Cidade RP: duas partes.
//  1. /api/city/*  → quem chama é o servidor FiveM (recurso baicon), com a chave da cidade no cabeçalho
//                     Authorization. Fica antes da proteção CSRF (não é o navegador).
//  2. rotas do painel (/api/guilds/:id/cidade/*) → visão geral, chave, download do recurso, whitelist,
//                     banimentos, expulsões, avisos e manutenção. Usadas pelo painel real e pela demonstração.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { zip } from '../lib/zip.js';
import { hasFeature } from '../lib/features.js';
import { withGuild } from '../lib/emojis.js';
import { fetchStatus } from '../modules/cidade.js';
import {
  guildOfToken, cityOn, handleHello, handleBeat, handleEvent, checkConnect, overview, ensureToken, rotateToken, tokenInfo, postPanel, cityPanels,
  decideWhitelist, grantWhitelist, revokeWhitelist, addBan, removeBan, kickPlayer, announce, setMaintenance, cfgOf, refreshPublic, hasResource, markDirty,
} from '../modules/rpcity.js';

const RES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../resource/baicon');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

/** Arquivos do recurso, com o config.lua já preenchido (endereço + chave da cidade). */
export function resourceFiles(guild, token) {
  const read = (f) => ({ name: `baicon/${f}`, data: fs.readFileSync(path.join(RES_DIR, f)) });
  const name = String(guild.name ?? '').replace(/[\r\n]+/g, ' ').slice(0, 80);
  const cfg = [
    `-- Gerado pelo painel do Baicon para "${name}" em ${new Date().toISOString().slice(0, 10)}.`,
    '-- NÃO mande este arquivo para ninguém: a chave abaixo dá acesso à sua cidade no bot.',
    '-- Gerou uma chave nova no site? Baixe o recurso de novo (ou troque a chave aqui) e reinicie o recurso.',
    'Config = {}',
    `Config.Url = '${config.dashboardUrl}/api/city'`,
    `Config.Token = '${token}'`,
    'Config.Debug = false -- true mostra mais detalhes no console',
    "Config.CheckingText = 'Conferindo seu acesso à cidade…'",
    '',
  ].join('\n');
  return [read('fxmanifest.lua'), { name: 'baicon/config.lua', data: cfg }, read('server.lua'), read('client.lua'), read('LEIA-ME.txt')];
}

// limite por cidade e por rota (o recurso manda ~4 batimentos por minuto, mais entradas e logs)
const hits = new Map();
function limited(key, max) {
  const now = Date.now();
  let h = hits.get(key);
  if (!h || now - h.start > 60_000) hits.set(key, (h = { start: now, n: 0 }));
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > 60_000) hits.delete(k);
  h.n++;
  return h.n > max;
}
const LIMITS = { '/connect': 900, '/event': 900, '/beat': 60, '/hello': 30 };

/** Rotas chamadas pelo servidor FiveM. */
export function cityServerRouter(client) {
  const r = Router();
  r.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '');
    const g = m ? guildOfToken(m[1]) : null;
    if (!g) return res.status(401).json({ error: 'Chave inválida. Baixe o recurso de novo no painel do Baicon (Cidade RP → Conexão).' });
    const guild = client.guilds.cache.get(g);
    if (!guild) return res.status(404).json({ error: 'O bot não está mais no Discord desta cidade.' });
    if (!(req.path in LIMITS)) return res.status(404).json({ error: 'Rota não encontrada.' });
    if (limited(`${g}:${req.path}`, LIMITS[req.path])) return res.status(429).json({ error: 'Muitos pedidos de uma vez.' });
    req.cityGuild = guild;
    req.cityOff = !cityOn(g);
    req.cityBody = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    next();
  });
  const off = { ok: false, off: true, error: 'A Cidade RP está desligada neste servidor (painel do site do Baicon).' };
  const run = (req, fn) => withGuild(req.cityGuild.id, () => fn(req.cityGuild, req.cityBody), 'fivem');

  r.post('/hello', async (req, res) => res.json(req.cityOff ? off : await run(req, handleHello)));
  r.post('/beat', async (req, res) => res.json(req.cityOff ? { ...off, actions: [] } : await run(req, handleBeat)));
  // desligado: deixa todo mundo entrar (o dono desligou o sistema; não pode trancar a cidade)
  r.post('/connect', async (req, res) => res.json(req.cityOff ? { allow: true, off: true, groups: [] } : await run(req, checkConnect)));
  r.post('/event', async (req, res) => {
    if (req.cityOff) return res.json(off);
    const out = await run(req, handleEvent);
    res.status(out.error ? 400 : 200).json(out);
  });
  return r;
}

const ID = /^\d{15,22}$/;
const LICENSE = /^(?:license2?:)?([a-f0-9]{16,64})$/i;

/**
 * Rotas do painel. opts.guild(req) → servidor (real ou o de mentira da demonstração);
 * opts.userInfo(id) → { id, name, avatar }; opts.member(req) → quem está usando o painel.
 */
export function cityRoutes(r, { guild: guildOf, userInfo, fetchUsers = async () => null, beforeRead = null }) {
  const need = (req) => {
    const g = guildOf(req);
    if (!hasFeature(g.id, 'cidade')) throw new HttpError(403, 'A Cidade RP não está liberada neste servidor.');
    return g;
  };
  const byId = (req) => req.member?.id ?? req.session?.user?.id ?? null;
  // só o dono do servidor ou quem tem acesso a tudo vê e troca a chave
  const fullAccess = (req) => !req.access || req.access.role === 'owner' || !req.access.areas?.length;

  r.get('/:guildId/cidade', async (req, res) => {
    const g = need(req);
    if (beforeRead) await beforeRead(g);
    const o = overview(g);
    const ids = new Set([...o.status.list.map((p) => p.discord), ...o.pending.map((x) => x.userId), ...o.recent.map((x) => x.userId), ...o.recent.map((x) => x.by), ...o.bans.map((b) => b.discord), ...o.bans.map((b) => b.by), ...o.ranking.map((x) => x.userId), ...o.rankingTotal.map((x) => x.userId)].filter((x) => x && ID.test(x)));
    await fetchUsers([...ids].slice(0, 120));
    const users = Object.fromEntries([...ids].map((id) => [id, userInfo(id)]));
    res.json({ ...o, users, canToken: fullAccess(req), endpoint: `${config.dashboardUrl}/api/city`, beatSeconds: 15 });
  });

  // mostra a chave inteira (para colar no config.lua) ou gera uma nova
  r.get('/:guildId/cidade/token', (req, res) => {
    const g = need(req);
    if (!fullAccess(req)) throw new HttpError(403, 'Só o dono do servidor ou quem tem acesso a tudo no painel vê a chave.');
    res.json({ token: ensureToken(g.id), info: tokenInfo(g.id) });
  });
  r.post('/:guildId/cidade/token', (req, res) => {
    const g = need(req);
    if (!fullAccess(req)) throw new HttpError(403, 'Só o dono do servidor ou quem tem acesso a tudo no painel troca a chave.');
    const token = rotateToken(g.id);
    res.json({ token, info: tokenInfo(g.id) });
  });

  // recurso pronto para o servidor (.zip com a pasta baicon e a chave)
  r.get('/:guildId/cidade/resource.zip', (req, res) => {
    const g = need(req);
    if (!fullAccess(req)) throw new HttpError(403, 'Só o dono do servidor ou quem tem acesso a tudo no painel baixa o recurso (ele tem a chave da cidade).');
    const buf = zip(resourceFiles(g, ensureToken(g.id)));
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="baicon.zip"', 'Cache-Control': 'no-store' });
    res.send(buf);
  });

  r.post('/:guildId/cidade/panel', async (req, res) => {
    const g = need(req);
    const kind = req.body?.kind === 'whitelist' ? 'whitelist' : 'status';
    const c = cfgOf(g.id);
    const chId = kind === 'status' ? c.status.channelId : c.whitelist.panelChannelId;
    const ch = g.channels.cache.get(chId);
    if (!ch?.isTextBased?.()) throw new HttpError(400, 'Escolha o canal deste painel e salve antes.');
    try {
      await postPanel(g, kind, ch);
    } catch (err) {
      throw new HttpError(400, `Não consegui publicar no canal: ${err.message}`);
    }
    res.json({ ok: true, panels: cityPanels(g.id) });
  });

  // testa o endereço da cidade (lista pública do FiveM) sem salvar
  r.post('/:guildId/cidade/test', async (req, res) => {
    const g = need(req);
    const address = String(req.body?.address ?? cfgOf(g.id).address ?? '').slice(0, 120);
    const st = await fetchStatus(address);
    if (!hasResource(g.id) && address === cfgOf(g.id).address) await refreshPublic(g, { force: true }).catch(() => null);
    res.json({ status: { ...st, list: st.list.slice(0, 60) } });
  });

  r.post('/:guildId/cidade/whitelist/:userId', async (req, res) => {
    const g = need(req);
    const uid = String(req.params.userId);
    if (!ID.test(uid)) throw new HttpError(400, 'Pessoa inválida.');
    const action = String(req.body?.action ?? '');
    const reason = String(req.body?.reason ?? '').slice(0, 500);
    let out;
    if (action === 'approve' || action === 'refuse') out = await decideWhitelist(g, uid, { ok: action === 'approve', by: byId(req), reason });
    else if (action === 'grant') {
      const user = await g.client?.users.fetch(uid).catch(() => null) ?? { id: uid, username: userInfo(uid).name, globalName: userInfo(uid).name };
      out = await grantWhitelist(g, user, byId(req));
    } else if (action === 'remove') out = await revokeWhitelist(g, uid, byId(req), reason);
    else throw new HttpError(400, 'Ação inválida.');
    if (out?.error) throw new HttpError(400, out.error);
    res.json({ ok: true, warn: out?.warn ?? [], ...overview(g) });
  });

  r.post('/:guildId/cidade/ban', async (req, res) => {
    const g = need(req);
    const b = req.body ?? {};
    const userId = b.userId ? String(b.userId) : null;
    if (userId && !ID.test(userId)) throw new HttpError(400, 'Pessoa inválida.');
    const lic = b.license ? LICENSE.exec(String(b.license).trim())?.[1] ?? null : null;
    if (b.license && !lic) throw new HttpError(400, 'Licença inválida. Use o código depois de license: (letras e números).');
    const days = Math.max(0, Math.min(3650, Math.floor(Number(b.days) || 0)));
    const out = await addBan(g, { discord: userId, license: lic, name: String(b.name ?? ''), reason: String(b.reason ?? ''), days, by: byId(req) });
    if (out.error) throw new HttpError(400, out.error);
    res.json({ ok: true, kicked: out.kicked, ...overview(g) });
  });
  r.delete('/:guildId/cidade/ban/:id', (req, res) => {
    const g = need(req);
    const out = removeBan(g, String(req.params.id), byId(req));
    if (out.error) throw new HttpError(404, out.error);
    res.json({ ok: true, ...overview(g) });
  });

  r.post('/:guildId/cidade/kick', (req, res) => {
    const g = need(req);
    const src = Math.floor(Number(req.body?.src)) || null;
    const userId = req.body?.userId && ID.test(String(req.body.userId)) ? String(req.body.userId) : null;
    const out = kickPlayer(g, { src, discord: userId, reason: String(req.body?.reason ?? ''), by: byId(req) });
    if (out.error) throw new HttpError(400, out.error);
    res.json({ ok: true, kicked: out.players.length });
  });

  r.post('/:guildId/cidade/announce', async (req, res) => {
    const g = need(req);
    const b = req.body ?? {};
    const out = await announce(g, { title: String(b.title ?? ''), message: String(b.text ?? ''), channelId: b.channelId ? String(b.channelId) : null, game: b.game !== false, by: byId(req) });
    if (out.error) throw new HttpError(400, out.error);
    res.json({ ok: true, ...out });
  });

  r.post('/:guildId/cidade/maintenance', async (req, res) => {
    const g = need(req);
    const out = await setMaintenance(g, !!req.body?.on, { reason: String(req.body?.reason ?? ''), kick: !!req.body?.kick, by: byId(req) });
    markDirty(g.id);
    res.json({ ok: true, ...out, config: cfgOf(g.id) });
  });
}
