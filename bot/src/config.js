import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(here, '..', '..');
export const BOT_DIR = path.resolve(here, '..');

const envFile = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envFile)) {
  try {
    process.loadEnvFile(envFile);
  } catch (err) {
    console.warn('[config] Não foi possível ler o .env:', err.message);
  }
}

const list = (v) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export const config = {
  token: (process.env.DISCORD_TOKEN ?? '').trim(),
  clientId: process.env.DISCORD_CLIENT_ID ?? '',
  clientSecret: process.env.DISCORD_CLIENT_SECRET ?? '',
  ownerIds: list(process.env.OWNER_IDS),
  devGuildId: process.env.DEV_GUILD_ID || null,
  botName: process.env.BOT_NAME || 'Nexa',
  supportUrl: process.env.SUPPORT_URL || null,
  port: Number(process.env.PORT || 3000),
  // 127.0.0.1 = só acessível pela própria máquina (ideal com Cloudflare Tunnel)
  host: process.env.HOST || undefined,
  dashboardUrl: (process.env.DASHBOARD_URL || 'http://localhost:5173').replace(/\/$/, ''),
  redirectUri: process.env.OAUTH_REDIRECT_URI || 'http://localhost:5173/api/auth/callback',
  databasePath: path.resolve(ROOT_DIR, process.env.DATABASE_PATH || './data/bot.db'),
  dashboardDist: path.join(ROOT_DIR, 'dashboard', 'dist'),
  version: '1.0.0-beta',
  plan: { id: 'beta', name: 'Beta', price: 0, unlimited: true },
};

export const isOwner = (id) => config.ownerIds.includes(id);

export function inviteUrl(guildId) {
  const params = new URLSearchParams({
    client_id: config.clientId,
    scope: 'bot applications.commands',
    permissions: '8',
  });
  if (guildId) {
    params.set('guild_id', guildId);
    params.set('disable_guild_select', 'true');
  }
  return `https://discord.com/oauth2/authorize?${params}`;
}
