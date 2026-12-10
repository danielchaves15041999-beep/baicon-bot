import { PermissionFlagsBits } from 'discord.js';

const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
const UNIT_ALIASES = {
  s: 's', seg: 's', segundo: 's', segundos: 's',
  m: 'm', min: 'm', minuto: 'm', minutos: 'm',
  h: 'h', hr: 'h', hora: 'h', horas: 'h',
  d: 'd', dia: 'd', dias: 'd',
  w: 'w', sem: 'w', semana: 'w', semanas: 'w',
};

/** "1h30m", "2d", "15 min" → ms. Retorna null se inválido. */
export function parseDuration(input) {
  if (!input) return null;
  const str = String(input).toLowerCase().replace(/\s+/g, '');
  const re = /(\d+(?:[.,]\d+)?)([a-z]+)/g;
  let total = 0;
  let matched = '';
  for (const m of str.matchAll(re)) {
    const unit = UNIT_ALIASES[m[2]];
    if (!unit) return null;
    total += parseFloat(m[1].replace(',', '.')) * UNITS[unit];
    matched += m[0];
  }
  if (!matched || matched !== str) {
    if (/^\d+$/.test(str)) return Number(str) * UNITS.m; // número puro = minutos
    return null;
  }
  return Math.round(total);
}

export function formatDuration(ms, { short = false } = {}) {
  ms = Math.max(0, Math.floor(ms));
  const parts = [];
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  if (short) {
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}h`);
    if (m) parts.push(`${m}m`);
    if (!parts.length) parts.push(`${s}s`);
    return parts.join(' ');
  }
  if (d) parts.push(`${d} dia${d > 1 ? 's' : ''}`);
  if (h) parts.push(`${h} hora${h > 1 ? 's' : ''}`);
  if (m) parts.push(`${m} minuto${m > 1 ? 's' : ''}`);
  if (!parts.length) parts.push(`${s} segundo${s !== 1 ? 's' : ''}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : parts[0];
}

export const num = (n) => Number(n || 0).toLocaleString('pt-BR');
export const ts = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
export const randInt = (min, max) => Math.floor(Math.random() * (Math.max(min, max) - Math.min(min, max) + 1)) + Math.min(min, max);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const truncate = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s ?? '');
export const chunk = (arr, size) => Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, i * size + size));

/** Substitui variáveis de template: {user} {username} {server} {count} etc. */
export function fillTemplate(template, vars) {
  return String(template ?? '').replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
}

export function memberVars(member) {
  return {
    user: `<@${member.id}>`,
    username: member.user?.username ?? 'usuário',
    displayname: member.displayName ?? member.user?.username,
    id: member.id,
    server: member.guild?.name ?? '',
    count: member.guild?.memberCount ?? 0,
  };
}

/** O executor pode agir sobre o alvo? (hierarquia de cargos) */
export function canModerate(executor, target) {
  if (!target || !executor) return false;
  if (target.id === executor.guild.ownerId) return false;
  if (executor.id === executor.guild.ownerId) return true;
  return executor.roles.highest.comparePositionTo(target.roles.highest) > 0;
}

export function botCanModerate(guild, target) {
  const me = guild.members.me;
  if (!me || !target) return false;
  if (target.id === guild.ownerId) return false;
  return me.roles.highest.comparePositionTo(target.roles.highest) > 0;
}

export function canManageRole(member, role) {
  if (!role || role.managed || role.id === role.guild.id) return false;
  const me = role.guild.members.me;
  if (me.roles.highest.comparePositionTo(role) <= 0) return false;
  if (member.id === member.guild.ownerId) return true;
  return member.roles.highest.comparePositionTo(role) > 0;
}

export const isAdmin = (member) => member?.permissions?.has(PermissionFlagsBits.Administrator) ?? false;

export const hasAnyRole = (member, roleIds = []) => roleIds.some((id) => member?.roles?.cache?.has(id));

export const userAvatar = (user, size = 512) => user.displayAvatarURL({ size, extension: 'png', forceStatic: false });

export const bar = (value, max, size = 12) => {
  const filled = max > 0 ? Math.round(clamp(value / max, 0, 1) * size) : 0;
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
};

export const isUrl = (s) => /^https?:\/\/\S+$/i.test(s ?? '');

export async function fetchImageAsDataUri(url, maxBytes = 10 * 1024 * 1024) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao baixar imagem (${res.status})`);
  const type = res.headers.get('content-type') || 'image/png';
  if (!type.startsWith('image/')) throw new Error('O arquivo precisa ser uma imagem.');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error('Imagem muito grande (máx. 10 MB).');
  return `data:${type};base64,${buf.toString('base64')}`;
}
