import { Router } from 'express';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { createSession, getSession, deleteSession } from '../db/database.js';
import { isDemo, demoSession } from './demo.js';
import { isBotOwner } from '../lib/botowner.js';
import { followOwnerLang } from '../lib/i18n.js';

const API = 'https://discord.com/api/v10';
const SESSION_TTL = 7 * 86_400_000;
const secure = config.dashboardUrl.startsWith('https://');
const cookieOpts = (maxAge) => ({ httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge });

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function requireAuth(req, res, next) {
  if (isDemo) {
    req.session = demoSession;
    return next();
  }
  const sid = parseCookies(req).sid;
  const session = sid ? getSession(sid) : null;
  if (!session) return res.status(401).json({ error: 'Faça login com o Discord.' });
  req.session = session;
  next();
}

const safeRedirect = (r) => (typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') ? r.slice(0, 200) : '/servidores');

// limite simples de tentativas de login por IP
const hits = new Map();
const rateLimited = (ip) => {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 20;
};

async function discord(pathname, token) {
  const res = await fetch(`${API}${pathname}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Discord respondeu ${res.status} em ${pathname}`);
  return res.json();
}

export function authRouter(client) {
  const r = Router();

  r.get('/login', (req, res) => {
    if (!config.clientId || !config.clientSecret)
      return res.status(500).type('text').send('Configure DISCORD_CLIENT_ID e DISCORD_CLIENT_SECRET no arquivo .env para ativar o login.');
    if (rateLimited(req.ip)) return res.status(429).type('text').send('Muitas tentativas. Aguarde um minuto.');
    const state = crypto.randomBytes(16).toString('hex');
    res.cookie('oauth_state', `${state}|${safeRedirect(req.query.redirect)}`, cookieOpts(10 * 60_000));
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'identify guilds',
      state,
      prompt: 'none',
    });
    res.redirect(`https://discord.com/oauth2/authorize?${params}`);
  });

  r.get('/callback', async (req, res) => {
    const { code, state } = req.query;
    const [expected, redirect] = (parseCookies(req).oauth_state ?? '').split('|');
    res.clearCookie('oauth_state', { path: '/' });
    if (!code || !state || !expected || state !== expected) return res.redirect(`${config.dashboardUrl}/?erro=login`);
    try {
      const tokenRes = await fetch(`${API}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'authorization_code',
          code: String(code),
          redirect_uri: config.redirectUri,
        }),
      });
      if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`);
      const token = await tokenRes.json();
      const [user, guilds] = await Promise.all([discord('/users/@me', token.access_token), discord('/users/@me/guilds', token.access_token)]);
      const sid = crypto.randomBytes(32).toString('hex');
      createSession(
        sid,
        { id: user.id, username: user.username, globalName: user.global_name, avatar: user.avatar },
        guilds.map((g) => ({ id: g.id, name: g.name, icon: g.icon, owner: g.owner, permissions: g.permissions })),
        SESSION_TTL,
      );
      res.cookie('sid', sid, cookieOpts(SESSION_TTL));
      res.redirect(`${config.dashboardUrl}${safeRedirect(redirect)}`);
    } catch (err) {
      console.error('[oauth]', err.message);
      res.redirect(`${config.dashboardUrl}/?erro=login`);
    }
  });

  r.get('/me', (req, res) => {
    const sid = parseCookies(req).sid;
    const session = isDemo ? demoSession : sid ? getSession(sid) : null;
    if (!session) return res.status(401).json({ error: 'Não autenticado.' });
    const u = session.user;
    // o idioma "automático" do bot nos servidores dessa pessoa segue o idioma do site dela
    if (!isDemo) followOwnerLang(client, u.id, req.get('x-lang'));
    res.json({
      user: {
        ...u,
        avatarUrl: u.avatar
          ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${u.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
          : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(u.id) >> 22n) % 6}.png`,
        botOwner: isDemo || isBotOwner(u.id), // mostra o link do painel do dono do bot
      },
    });
  });

  // trocou o idioma no seletor do site: o bot passa a falar nele nos servidores onde a pessoa é dona
  // (os que estão no "Automático"; quem escolheu um idioma fixo no painel continua com ele)
  r.post('/lang', (req, res) => {
    const sid = parseCookies(req).sid;
    const session = isDemo ? null : sid ? getSession(sid) : null;
    if (!session) return res.json({ ok: true, changed: 0 });
    res.json({ ok: true, changed: followOwnerLang(client, session.user.id, req.body?.lang) });
  });

  r.post('/logout', (req, res) => {
    const sid = parseCookies(req).sid;
    if (sid) deleteSession(sid);
    res.clearCookie('sid', { path: '/' });
    res.json({ ok: true });
  });

  return r;
}
