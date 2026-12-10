// Status do bot (painel do dono → Status do bot): online/ausente/não perturbe/invisível, uma ou várias
// atividades que se revezam ("Jogando…", "Assistindo…", status personalizado…) e um aviso temporário
// (ex.: "🔧 Em manutenção" por 2 horas) que some sozinho. Vale para o bot inteiro (guild_state '0').
// O texto é do dono: não passa pela tradução (presença vai pelo gateway, não pela API REST).
import { ActivityType } from 'discord.js';
import { getState, setState, deleteState } from '../db/database.js';
import { config } from '../config.js';
import { commands } from './registry.js';

const G = '0';
const KEY = 'bot:presence';
const TEMP = 'bot:presence:temp';
export const STATUSES = ['online', 'idle', 'dnd', 'invisible'];
export const TYPES = { custom: ActivityType.Custom, playing: ActivityType.Playing, watching: ActivityType.Watching, listening: ActivityType.Listening, competing: ActivityType.Competing, streaming: ActivityType.Streaming };
export const MAX_ACTIVITIES = 10;
export const INTERVAL = { min: 20, max: 3600 };
const REFRESH = 10 * 60_000; // números ({servidores}, {membros}) atualizam de 10 em 10 minutos

export const DEFAULT_PRESENCE = Object.freeze({
  status: 'online',
  rotate: true,
  interval: 60,
  activities: [{ type: 'custom', text: '✨ /ajuda • {site}', url: '' }],
});

const isStreamUrl = (u) => /^https:\/\/(www\.)?(twitch\.tv|youtube\.com|youtu\.be)\/\S+$/i.test(String(u ?? '').trim());

function cleanActivity(a) {
  if (!a || typeof a !== 'object') return null;
  const type = a.type in TYPES ? a.type : 'custom';
  const text = String(a.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 128);
  if (!text) return null;
  return { type, text, url: type === 'streaming' && isStreamUrl(a.url) ? String(a.url).trim() : '' };
}

/** Configuração salva (sempre completa e válida). */
export function presenceSettings() {
  const raw = getState(G, KEY) ?? {};
  const activities = (Array.isArray(raw.activities) ? raw.activities : DEFAULT_PRESENCE.activities).map(cleanActivity).filter(Boolean).slice(0, MAX_ACTIVITIES);
  return {
    status: STATUSES.includes(raw.status) ? raw.status : DEFAULT_PRESENCE.status,
    rotate: raw.rotate ?? DEFAULT_PRESENCE.rotate,
    interval: Math.min(INTERVAL.max, Math.max(INTERVAL.min, Math.round(Number(raw.interval) || DEFAULT_PRESENCE.interval))),
    activities: Array.isArray(raw.activities) ? activities : DEFAULT_PRESENCE.activities.map((x) => ({ ...x })),
  };
}

/** Aviso temporário valendo agora (ou null). */
export function tempPresence() {
  const t = getState(G, TEMP);
  if (!t?.until || t.until <= Date.now()) return null;
  return t;
}

/** Variáveis do texto: {servidores} {membros} {comandos} {site} {nome}. */
export function presenceVars(client) {
  const guilds = client?.guilds?.cache;
  return {
    servidores: (guilds?.size ?? 0).toLocaleString('pt-BR'),
    membros: (guilds ? [...guilds.values()].reduce((a, g) => a + (g.memberCount ?? 0), 0) : 0).toLocaleString('pt-BR'),
    comandos: String(commands.size),
    site: config.dashboardUrl.replace(/^https?:\/\//, ''),
    nome: client?.user?.username ?? config.botName,
  };
}
export const fillPresence = (text, vars) => String(text ?? '').replace(/\{(servidores|membros|comandos|site|nome)\}/g, (_, k) => vars[k] ?? '').slice(0, 128);

/** Atividade salva → formato do discord.js. */
export function toActivity(a, vars) {
  const text = fillPresence(a.text, vars) || ' ';
  if (a.type === 'custom') return { name: 'custom', type: ActivityType.Custom, state: text };
  if (a.type === 'streaming' && !a.url) return { name: text, type: ActivityType.Playing }; // transmitindo precisa de link da Twitch/YouTube
  return { name: text, type: TYPES[a.type], ...(a.type === 'streaming' ? { url: a.url } : {}) };
}

// ───────────────────────── aplicar e revezar ─────────────────────────
let client = null;
let timer = null;
let index = 0;
let current = null;

/** O que está aparecendo agora: { status, type, text, temp, index } */
export const currentPresence = () => current;

function apply() {
  const s = presenceSettings();
  const temp = tempPresence();
  const list = temp ? [temp] : s.activities;
  const a = list.length ? list[index % list.length] : null;
  const vars = presenceVars(client);
  const status = temp?.status && STATUSES.includes(temp.status) ? temp.status : s.status;
  current = { status, type: a?.type ?? null, text: a ? fillPresence(a.text, vars) : '', temp: !!temp, index: temp ? 0 : list.length ? index % list.length : 0 };
  if (client?.user) client.user.setPresence({ status, activities: a ? [toActivity(a, vars)] : [] });
  return current;
}

function schedule() {
  clearTimeout(timer);
  apply();
  const s = presenceSettings();
  const temp = tempPresence();
  const rotating = !temp && s.rotate && s.activities.length > 1;
  let wait = rotating ? s.interval * 1000 : REFRESH;
  if (temp) wait = Math.min(wait, temp.until - Date.now() + 500); // o aviso acaba: volta ao normal
  timer = setTimeout(() => {
    if (rotating) index += 1;
    schedule();
  }, Math.max(1000, wait));
  timer.unref?.();
}

export function startPresence(c) {
  client = c;
  index = 0;
  schedule();
}

/** Salva e aplica na hora. */
export function savePresence(input) {
  const activities = (Array.isArray(input?.activities) ? input.activities : []).map(cleanActivity).filter(Boolean).slice(0, MAX_ACTIVITIES);
  setState(G, KEY, {
    status: STATUSES.includes(input?.status) ? input.status : 'online',
    rotate: input?.rotate !== false,
    interval: Math.min(INTERVAL.max, Math.max(INTERVAL.min, Math.round(Number(input?.interval) || 60))),
    activities,
  });
  index = 0;
  schedule();
  return presenceSettings();
}

/** Aviso temporário por algumas horas (depois volta ao normal sozinho). */
export function setTempPresence({ type, text, status, minutes }) {
  const a = cleanActivity({ type, text, url: '' });
  if (!a) throw new Error('Escreva o texto do aviso.');
  const mins = Math.round(Number(minutes));
  if (!Number.isFinite(mins) || mins < 5 || mins > 7 * 1440) throw new Error('Escolha um tempo entre 5 minutos e 7 dias.');
  setState(G, TEMP, { ...a, status: STATUSES.includes(status) ? status : null, since: Date.now(), until: Date.now() + mins * 60_000 });
  schedule();
  return tempPresence();
}
export function clearTempPresence() {
  deleteState(G, TEMP);
  schedule();
}

/** Tudo que a página do painel precisa. */
export function presencePayload() {
  if (!current) apply();
  return { settings: presenceSettings(), temp: tempPresence(), current, vars: presenceVars(client), limits: { maxActivities: MAX_ACTIVITIES, interval: INTERVAL }, defaults: DEFAULT_PRESENCE };
}
