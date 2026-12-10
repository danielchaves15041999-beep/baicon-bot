// Quem abre o painel do site: só o dono do servidor e as pessoas que ele adicionar
// (cada uma com acesso a tudo ou só a algumas áreas). Guardado em guild_state, fora da
// configuração — assim ninguém se dá acesso salvando uma página do painel.
import { getState, setState } from '../db/database.js';

const KEY = 'dash:access';
export const MAX_USERS = 25;

// mesmas áreas (grupos) do menu lateral do painel
export const AREAS = {
  geral: 'Geral (aparência, emojis, comandos)',
  moderacao: 'Moderação, limpeza e logs',
  protecao: 'Proteção',
  comunidade: 'Comunidade (boas-vindas, Instagram, tickets…)',
  staff: 'Staff e registro',
  recompensas: 'Economia, VIP e primeira dama',
  fivem: 'FiveM (farm, baú, ponto, alistamento, cidade)',
};

const AREA_OF_SECTION = {
  appearance: 'geral', commands: 'geral', featureFlags: 'geral',
  moderation: 'moderacao', logs: 'moderacao', autoclean: 'moderacao',
  automod: 'protecao', protection: 'protecao',
  welcome: 'comunidade', social: 'comunidade', instagram: 'comunidade', family: 'comunidade', tickets: 'comunidade', partnership: 'comunidade', announcements: 'comunidade', draft: 'comunidade',
  staff: 'staff',
  economy: 'recompensas', vip: 'recompensas', firstLady: 'recompensas',
  fivem: 'fivem', cidade: 'fivem',
};
const AREA_OF_ROUTE = {
  appearance: 'geral', emojis: 'geral', 'emoji-icons': 'geral',
  protection: 'protecao', autoclean: 'moderacao',
  welcome: 'comunidade', tickets: 'comunidade', instagram: 'comunidade', families: 'comunidade', announcements: 'comunidade', tellonym: 'comunidade', messages: 'comunidade', draft: 'comunidade',
  ranking: 'staff', staff: 'staff',
  shop: 'recompensas', vips: 'recompensas',
  fivem: 'fivem', cidade: 'fivem',
};
// rotas que só o dono usa
const OWNER_ONLY = new Set(['access']);

/**
 * Área de uma rota da API (caminho depois de /guilds/:id). null = livre para quem entra
 * (dados do servidor, estatísticas, busca de membros); 'owner' = só o dono.
 */
export function areaOfPath(path) {
  const [, first = '', second = ''] = String(path).split('/');
  if (OWNER_ONLY.has(first)) return 'owner';
  if (first === 'config') return AREA_OF_SECTION[second] ?? 'geral';
  return AREA_OF_ROUTE[first] ?? null;
}

const cleanAreas = (areas) => [...new Set((Array.isArray(areas) ? areas : []).filter((a) => a in AREAS))];

export const listAccess = (guildId) => (getState(guildId, KEY) ?? []).filter((a) => a?.userId);

/** { role: 'owner' } · { role: 'member', areas } (areas vazio = tudo) · null (sem acesso) */
export function accessOf(guild, userId) {
  if (!guild || !userId) return null;
  if (guild.ownerId === userId) return { role: 'owner', areas: [] };
  const entry = listAccess(guild.id).find((a) => a.userId === userId);
  return entry ? { role: 'member', areas: entry.areas ?? [] } : null;
}

export const canUseArea = (access, area) => {
  if (!access) return false;
  if (access.role === 'owner' || area === null) return true;
  if (area === 'owner') return false;
  return !access.areas.length || access.areas.includes(area);
};

export function addAccess(guildId, userId, areas, by, max = MAX_USERS) {
  const list = listAccess(guildId);
  if (list.some((a) => a.userId === userId)) throw new Error('Essa pessoa já tem acesso.');
  if (list.length >= max) throw new Error(max ? `O plano deste servidor deixa liberar até ${max} pessoas.` : 'O plano deste servidor não deixa liberar outras pessoas no painel.');
  const entry = { userId, areas: cleanAreas(areas), addedBy: by, addedAt: Date.now() };
  setState(guildId, KEY, [...list, entry]);
  return entry;
}

export function updateAccess(guildId, userId, areas) {
  const list = listAccess(guildId);
  const entry = list.find((a) => a.userId === userId);
  if (!entry) throw new Error('Essa pessoa não tem acesso.');
  entry.areas = cleanAreas(areas);
  setState(guildId, KEY, list);
  return entry;
}

export function removeAccess(guildId, userId) {
  const list = listAccess(guildId);
  setState(guildId, KEY, list.filter((a) => a.userId !== userId));
  return list.length !== listAccess(guildId).length;
}

export const areasText = (areas) => (areas?.length ? areas.map((a) => AREAS[a]?.split(' (')[0] ?? a).join(', ') : 'tudo');
