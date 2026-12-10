// Draft de League of Legends. /draft pega os 10 da call (ou pede quem falta), sorteia dois times de 5
// (duplas escolhidas ficam sempre em times opostos) e abre um draft no site, como os sites de draft:
// link do Time 1, link do Time 2 e link de quem só assiste. Ordem de torneio: 6 banimentos, 6 escolhas,
// 4 banimentos e 4 escolhas, com tempo para cada ação. Série MD1, MD3 ou MD5: só quem começou o draft
// mexe nos times, diz quem venceu cada jogo e encerra.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getGuildConfig, getState, setState, deleteState, listState } from '../db/database.js';
import { config } from '../config.js';
import { container, text, sep, row, button, v2, card, Style, COLORS, accentFor } from '../lib/ui.js';
import { log } from '../lib/logger.js';
import { ts, isAdmin, hasAnyRole } from '../lib/util.js';
import { withGuild } from '../lib/emojis.js';
import { hasFeature } from '../lib/features.js';

const G = '0'; // os drafts são abertos pelo link (sem servidor no endereço): ficam no estado global
const KEY = (id) => `draft:${id}`;
export const FORMATS = { bo1: { label: 'MD1', need: 1 }, bo3: { label: 'MD3', need: 2 }, bo5: { label: 'MD5', need: 3 } };
export const TEAM_NAME = { a: 'Time 1', b: 'Time 2' };
const SIDE_ICON = { blue: '🔵', red: '🔴' };
export const TIMERS = [0, 20, 30, 45, 60, 90];
const STALE = 12 * 3_600_000; // draft parado há 12 h encerra sozinho
const KEEP = 7 * 86_400_000; // e some depois de 7 dias

/** Ordem de torneio (a mesma do cliente e dos sites de draft). */
export const SEQ = [
  ['blue', 'ban'], ['red', 'ban'], ['blue', 'ban'], ['red', 'ban'], ['blue', 'ban'], ['red', 'ban'],
  ['blue', 'pick'], ['red', 'pick'], ['red', 'pick'], ['blue', 'pick'], ['blue', 'pick'], ['red', 'pick'],
  ['red', 'ban'], ['blue', 'ban'], ['red', 'ban'], ['blue', 'ban'],
  ['red', 'pick'], ['blue', 'pick'], ['blue', 'pick'], ['red', 'pick'],
];

export const cfgOf = (g) => getGuildConfig(g).draft;
export const draftUrl = (d, token = null) => `${config.dashboardUrl}/draft/${d.id}${token ? `?t=${token}` : ''}`;
const rid = (n) => randomBytes(n).toString('base64url').replace(/[-_]/g, '').slice(0, n);
const other = (team) => (team === 'a' ? 'b' : 'a');
const flip = (sides) => ({ blue: sides.red, red: sides.blue });

// ───────────────────────── campeões (Data Dragon da Riot) ─────────────────────────
let champs = { version: null, list: [], byId: new Map(), at: 0 };
const cacheFile = () => path.join(path.dirname(config.databasePath), 'lol-champions.json');
function useChampions(version, list) {
  const clean = list.filter((c) => c?.id && c?.name).map((c) => ({ id: String(c.id), name: String(c.name), tags: Array.isArray(c.tags) ? c.tags.map(String) : [] }));
  clean.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  champs = { version, list: clean, byId: new Map(clean.map((c) => [c.id, c])), at: Date.now() };
}
/** Para testes (sem internet). */
export const setChampions = (version, list) => useChampions(version, list);
export const championsPayload = () => ({ version: champs.version, list: champs.list });
export const championName = (id) => champs.byId.get(id)?.name ?? id;
export const isChampion = (id) => champs.byId.has(id);

/** Baixa a lista de campeões da versão mais nova (e guarda uma cópia para quando a Riot não responder). */
export async function loadChampions({ force = false } = {}) {
  if (!force && champs.list.length && Date.now() - champs.at < 12 * 3_600_000) return champs;
  try {
    const get = async (url) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`${res.status} em ${url}`);
      return res.json();
    };
    const [version] = await get('https://ddragon.leagueoflegends.com/api/versions.json');
    const data = await get(`https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion.json`);
    useChampions(version, Object.values(data.data ?? {}));
    if (champs.list.length < 100) throw new Error(`só vieram ${champs.list.length} campeões`);
    fs.writeFileSync(cacheFile(), JSON.stringify({ version, list: champs.list }));
  } catch (err) {
    if (!champs.list.length) {
      try {
        const saved = JSON.parse(fs.readFileSync(cacheFile(), 'utf8'));
        useChampions(saved.version, saved.list);
      } catch {
        /* sem cópia */
      }
    }
    log.warn(`[draft] não consegui atualizar os campeões (${err.message}). ${champs.list.length ? `Usando a lista ${champs.version}.` : 'Sem lista ainda.'}`);
  }
  return champs;
}

// ───────────────────────── times ─────────────────────────
/** Duplas válidas (as duas pessoas na lista e diferentes). */
export function cleanPairs(pairs, ids) {
  const set = new Set(ids);
  const seen = new Set();
  const out = [];
  for (const p of pairs ?? []) {
    const [a, b] = Array.isArray(p) ? p : [p?.a, p?.b];
    if (!a || !b || a === b || !set.has(a) || !set.has(b)) continue;
    const k = [a, b].sort().join(':');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([a, b]);
  }
  return out;
}

/** Todas as divisões 5×5 que deixam cada dupla em times opostos; sorteia uma. null = impossível. */
export function splitTeams(ids, pairs = [], rand = Math.random) {
  if (ids.length !== 10) return null;
  const idx = new Map(ids.map((id, i) => [id, i]));
  const ps = cleanPairs(pairs, ids).map(([a, b]) => [idx.get(a), idx.get(b)]);
  const valid = [];
  for (let m = 0; m < 1024; m++) {
    if (!(m & 1)) continue; // o primeiro sempre no time "1" (evita contar cada divisão duas vezes)
    let bits = 0;
    for (let x = m; x; x &= x - 1) bits++;
    if (bits !== 5) continue;
    if (ps.every(([i, j]) => ((m >> i) & 1) !== ((m >> j) & 1))) valid.push(m);
  }
  if (!valid.length) return null;
  const m = valid[Math.floor(rand() * valid.length)];
  let a = ids.filter((_, i) => (m >> i) & 1);
  let b = ids.filter((_, i) => !((m >> i) & 1));
  if (rand() < 0.5) [a, b] = [b, a];
  const shuffle = (l) => l.map((v) => [rand(), v]).sort((x, y) => x[0] - y[0]).map(([, v]) => v);
  return { a: shuffle(a), b: shuffle(b) };
}

// ───────────────────────── estado ─────────────────────────
const cache = new Map();
const newGame = (n, sides) => ({ n, sides, phase: 'waiting', step: 0, ready: { blue: false, red: false }, hover: { blue: null, red: null }, bans: { blue: [], red: [] }, picks: { blue: [], red: [] }, deadline: null, startedAt: null, endedAt: null, winner: null });
export const gameOf = (d) => d.games.at(-1);
export const need = (d) => FORMATS[d.format]?.need ?? 1;
const validId = (id) => /^[A-Za-z0-9]{6,20}$/.test(String(id ?? ''));

export function getDraft(id) {
  if (!validId(id)) return null;
  if (cache.has(id)) return cache.get(id);
  const d = getState(G, KEY(id));
  if (d) cache.set(id, d);
  return d ?? null;
}

let onChange = null; // atualiza a mensagem no Discord (ligado em startDrafts)
export function saveDraft(d, { discord = false } = {}) {
  d.v = (d.v ?? 0) + 1;
  d.updatedAt = Date.now();
  setState(G, KEY(d.id), d);
  cache.set(d.id, d);
  if (discord) onChange?.(d);
  return d;
}

export const liveDrafts = () => listState(G, 'draft:').map((r) => r.value).filter((d) => d?.status === 'live');
export const guildDrafts = (guildId, limit = 15) =>
  listState(G, 'draft:')
    .map((r) => r.value)
    .filter((d) => d?.guildId === guildId)
    .sort((x, y) => y.createdAt - x.createdAt)
    .slice(0, limit);
/** Draft com capitães: só eles têm o link do time (e só eles banem e escolhem). */
export const hasCaptains = (d) => Array.isArray(d?.captains) && d.captains.length === 2;
/** Capitão de um time ('a' | 'b'), ou null. Os dois estão sempre em times opostos. */
export const captainOf = (d, team) => (hasCaptains(d) ? d.captains.find((id) => d.teams[team]?.includes(id)) ?? null : null);
/** Time de quem é capitão, ou null. */
export const captainTeam = (d, userId) => (captainOf(d, 'a') === userId ? 'a' : captainOf(d, 'b') === userId ? 'b' : null);
/**
 * Depois de mexer nos times: se os capitães trocaram de time, os links trocam junto
 * (cada capitão continua com o link que já tem, agora valendo para o time novo).
 */
function followCaptains(d, before) {
  if (hasCaptains(d) && before && captainOf(d, 'a') === before.b) [d.tokens.a, d.tokens.b] = [d.tokens.b, d.tokens.a];
}

export const liveDraftOf = (guildId, hostId) => liveDrafts().find((d) => d.guildId === guildId && d.hostId === hostId) ?? null;

/** Quem pode usar /draft: a administração e os cargos escolhidos (nenhum cargo = todo mundo). */
export function canStart(member) {
  if (!member) return false;
  const roles = cfgOf(member.guild.id).roles ?? [];
  return isAdmin(member) || !roles.length || hasAnyRole(member, roles);
}

/**
 * Cria o draft. players: [{ id, name, avatar }] (10). Devolve o draft ou lança erro com a explicação.
 */
export function createDraft({ guildId, guildName = '', channelId, host, players, pairs = [], captains = null, format, fearless, timer, swapSides, rand = Math.random }) {
  const c = cfgOf(guildId);
  const list = [...new Map(players.filter((p) => p?.id).map((p) => [p.id, p])).values()];
  if (list.length !== 10) throw new Error(`O draft precisa de 10 pessoas (tem ${list.length}).`);
  const ids = list.map((p) => p.id);
  // capitães (oposto1 e oposto2 do /draft): ficam em times opostos e só os dois recebem o link do time
  const caps = cleanPairs(captains ? [captains] : [], ids)[0] ?? null;
  if (captains && !caps) throw new Error('Os dois capitães (oposto1 e oposto2) precisam ser pessoas diferentes e estar entre os 10.');
  const ps = cleanPairs([...(caps ? [caps] : []), ...(c.pairs ?? []), ...pairs], ids);
  const teams = splitTeams(ids, ps, rand);
  if (!teams) throw new Error('Não dá para montar os times com essas duplas em times opostos (alguém ficou preso entre duplas demais). Tire uma dupla e tente de novo.');
  let id;
  do id = rid(10);
  while (getState(G, KEY(id)));
  const sides = rand() < 0.5 ? { blue: 'a', red: 'b' } : { blue: 'b', red: 'a' };
  const d = {
    id,
    guildId,
    guildName,
    channelId,
    messageId: null,
    hostId: host.id,
    hostName: host.name,
    createdAt: Date.now(),
    format: FORMATS[format] ? format : FORMATS[c.format] ? c.format : 'bo1',
    fearless: fearless ?? !!c.fearless,
    timer: TIMERS.includes(Number(timer ?? c.timer)) ? Number(timer ?? c.timer) : 30,
    swapSides: swapSides ?? c.swapSides !== false,
    players: Object.fromEntries(list.map((p) => [p.id, { id: p.id, name: String(p.name ?? p.id).slice(0, 40), avatar: p.avatar ?? null }])),
    teams,
    pairs: ps,
    captains: caps,
    tokens: { host: rid(18), a: rid(18), b: rid(18) },
    score: { a: 0, b: 0 },
    games: [newGame(1, sides)],
    status: 'live',
    winner: null,
  };
  return saveDraft(d);
}

// ───────────────────────── draft (banimentos e escolhas) ─────────────────────────
/** Campeões que não podem mais ser usados neste jogo (banidos, escolhidos e, no fearless, os da série). */
export function takenSet(d, g = gameOf(d)) {
  const out = new Set();
  for (const s of ['blue', 'red']) for (const c of [...g.bans[s], ...g.picks[s]]) if (c) out.add(c);
  if (d.fearless) for (const old of d.games) if (old !== g) for (const s of ['blue', 'red']) for (const c of old.picks[s]) if (c) out.add(c);
  return out;
}
export const fearlessSet = (d) => {
  const out = new Set();
  if (d.fearless) for (const old of d.games.slice(0, -1)) for (const s of ['blue', 'red']) for (const c of old.picks[s]) if (c) out.add(c);
  return out;
};
const turnOf = (g) => (g.phase === 'drafting' ? { side: SEQ[g.step][0], type: SEQ[g.step][1] } : null);
export const sideOfTeam = (g, team) => (g.sides.blue === team ? 'blue' : g.sides.red === team ? 'red' : null);

function startGame(d, g, now = Date.now()) {
  g.phase = 'drafting';
  g.step = 0;
  g.startedAt = now;
  g.deadline = d.timer ? now + d.timer * 1000 : null;
}

function lockStep(d, g, champ, now) {
  const t = turnOf(g);
  (t.type === 'ban' ? g.bans : g.picks)[t.side].push(champ || null);
  g.hover[t.side] = null;
  g.step += 1;
  if (g.step >= SEQ.length) {
    g.phase = 'done';
    g.deadline = null;
    g.endedAt = now;
    return 'done';
  }
  // o tempo da próxima ação conta a partir desta (quando o tempo acaba, `now` é o prazo que venceu)
  g.deadline = d.timer ? now + d.timer * 1000 : null;
  return 'next';
}

/** Tempo acabou: trava o que estava marcado; sem nada, o banimento passa em branco e a escolha é sorteada. */
export function tick(d, now = Date.now(), rand = Math.random) {
  const g = gameOf(d);
  if (d.status !== 'live' || g.phase !== 'drafting' || !g.deadline || now < g.deadline) return false;
  let changed = false;
  let guard = 0;
  while (g.phase === 'drafting' && g.deadline && now >= g.deadline && guard++ < SEQ.length) {
    const t = turnOf(g);
    const taken = takenSet(d, g);
    let champ = g.hover[t.side] && !taken.has(g.hover[t.side]) ? g.hover[t.side] : null;
    if (!champ && t.type === 'pick') {
      const free = champs.list.filter((c) => !taken.has(c.id));
      champ = free.length ? free[Math.floor(rand() * free.length)].id : null;
    }
    lockStep(d, g, champ, g.deadline);
    changed = true;
  }
  return changed;
}

/** Quem é quem pelo link: { team: 'a'|'b'|null, host: bool }. */
export function roleOf(d, token) {
  const t = String(token ?? '');
  const eq = (x) => {
    if (!x || x.length !== t.length) return false;
    return timingSafeEqual(Buffer.from(x), Buffer.from(t));
  };
  if (eq(d.tokens.host)) {
    // com capitães, quem organiza só joga pelo time se for um dos capitães
    const team = hasCaptains(d) ? captainTeam(d, d.hostId) : d.teams.a.includes(d.hostId) ? 'a' : d.teams.b.includes(d.hostId) ? 'b' : null;
    return { team, host: true };
  }
  if (eq(d.tokens.a)) return { team: 'a', host: false };
  if (eq(d.tokens.b)) return { team: 'b', host: false };
  return { team: null, host: false };
}

const fail = (msg) => ({ error: msg });

/** Ações dos times pelo site. */
export function teamAction(d, role, action, body = {}, now = Date.now()) {
  if (d.status !== 'live') return fail('Este draft já foi encerrado.');
  if (!role.team) return fail('Este link é só para assistir.');
  tick(d, now);
  const g = gameOf(d);
  const side = sideOfTeam(g, role.team);
  if (action === 'ready') {
    if (g.phase !== 'waiting') return fail('O draft deste jogo já começou.');
    g.ready[side] = !g.ready[side];
    if (g.ready.blue && g.ready.red) startGame(d, g, now);
    return { ok: true, discord: g.phase === 'drafting' };
  }
  if (action === 'hover' || action === 'lock') {
    const t = turnOf(g);
    if (!t) return fail(g.phase === 'waiting' ? 'O draft ainda não começou.' : 'O draft deste jogo já terminou.');
    if (t.side !== side) return fail('Não é a vez do seu time.');
    const champ = body.champ ? String(body.champ) : null;
    if (champ && !isChampion(champ)) return fail('Campeão desconhecido.');
    if (champ && takenSet(d, g).has(champ)) return fail(fearlessSet(d).has(champ) ? 'Esse campeão já foi usado na série (fearless).' : 'Esse campeão já foi banido ou escolhido.');
    if (action === 'hover') {
      g.hover[side] = champ;
      return { ok: true };
    }
    if (!champ && t.type === 'pick') return fail('Escolha um campeão.');
    const r = lockStep(d, g, champ, now);
    return { ok: true, discord: r === 'done' };
  }
  if (action === 'swap') {
    // depois do draft o time arruma quem fica com qual campeão (como a troca no cliente)
    if (g.phase !== 'done') return fail('Dá para trocar os campeões de lugar quando o draft terminar.');
    const i = Number(body.i);
    const j = Number(body.j);
    const list = g.picks[side];
    if (![i, j].every((x) => Number.isInteger(x) && x >= 0 && x < list.length) || i === j) return fail('Escolha duas posições do seu time.');
    [list[i], list[j]] = [list[j], list[i]];
    return { ok: true, discord: true };
  }
  return fail('Ação desconhecida.');
}

// ───────────────────────── organizador ─────────────────────────
/** Ações de quem começou o draft (pelo Discord ou pelo site). */
export function hostAction(d, action, body = {}, now = Date.now(), rand = Math.random) {
  if (d.status !== 'live' && action !== 'undo') return fail('Este draft já foi encerrado.');
  tick(d, now, rand);
  const g = gameOf(d);
  switch (action) {
    case 'start': {
      if (g.phase !== 'waiting') return fail('O draft deste jogo já começou.');
      startGame(d, g, now);
      return { ok: true };
    }
    case 'reset': {
      d.games[d.games.length - 1] = newGame(g.n, g.sides);
      return { ok: true, msg: `Draft do jogo ${g.n} recomeçado.` };
    }
    case 'winner': {
      const team = body.team === 'a' || body.team === 'b' ? body.team : null;
      if (!team) return fail('Diga qual time venceu.');
      g.winner = team;
      g.endedAt ??= now;
      if (g.phase !== 'done') g.deadline = null;
      d.score[team] += 1;
      if (d.score[team] >= need(d)) {
        d.status = 'finished';
        d.winner = team;
        d.endedAt = now;
        return { ok: true, finished: true, msg: `${TEAM_NAME[team]} venceu a série por ${d.score[team]} × ${d.score[other(team)]}.` };
      }
      d.games.push(newGame(g.n + 1, d.swapSides ? flip(g.sides) : { ...g.sides }));
      return { ok: true, msg: `${TEAM_NAME[team]} venceu o jogo ${g.n}. Placar: ${d.score.a} × ${d.score.b}.` };
    }
    case 'undo': {
      // desfaz o último resultado (o jogo seguinte ainda não pode ter começado)
      const last = d.status === 'finished' ? g : d.games.at(-2);
      if (!last?.winner) return fail('Ainda não tem resultado para desfazer.');
      if (d.status !== 'finished') {
        if (g.phase !== 'waiting') return fail(`O jogo ${g.n} já começou o draft. Recomece o draft dele antes de desfazer.`);
        d.games.pop();
      }
      d.score[last.winner] -= 1;
      last.winner = null;
      d.status = 'live';
      d.winner = null;
      d.endedAt = null;
      return { ok: true, msg: `Resultado do jogo ${last.n} desfeito.` };
    }
    case 'format': {
      const f = String(body.format ?? '');
      if (!FORMATS[f]) return fail('Formato inválido.');
      const lead = Math.max(d.score.a, d.score.b);
      if (lead >= FORMATS[f].need) return fail(`Com o placar ${d.score.a} × ${d.score.b} a série já acabaria em ${FORMATS[f].label}.`);
      d.format = f;
      return { ok: true, msg: `Série agora é ${FORMATS[f].label}.` };
    }
    case 'reshuffle': {
      if (d.score.a || d.score.b) return fail('Só dá para sortear de novo antes do primeiro resultado.');
      const teams = splitTeams([...d.teams.a, ...d.teams.b], d.pairs, rand);
      if (!teams) return fail('Não dá para montar os times com as duplas em times opostos.');
      const before = { a: captainOf(d, 'a'), b: captainOf(d, 'b') };
      d.teams = teams;
      followCaptains(d, before);
      d.games[d.games.length - 1] = newGame(g.n, g.sides);
      return { ok: true, msg: 'Times sorteados de novo.' };
    }
    case 'swap': {
      const [x, y] = [String(body.x ?? ''), String(body.y ?? '')];
      const tx = d.teams.a.includes(x) ? 'a' : d.teams.b.includes(x) ? 'b' : null;
      const ty = d.teams.a.includes(y) ? 'a' : d.teams.b.includes(y) ? 'b' : null;
      if (!tx || !ty) return fail('Escolha duas pessoas do draft.');
      if (tx === ty) return fail('Escolha uma pessoa de cada time.');
      const after = (id) => (id === x ? ty : id === y ? tx : d.teams.a.includes(id) ? 'a' : 'b');
      const bad = d.pairs.find(([p, q]) => after(p) === after(q));
      if (bad) return fail(`Assim ${d.players[bad[0]]?.name ?? 'alguém'} e ${d.players[bad[1]]?.name ?? 'alguém'} ficariam no mesmo time (eles estão nas duplas de times opostos).`);
      const before = { a: captainOf(d, 'a'), b: captainOf(d, 'b') };
      d.teams[tx] = d.teams[tx].map((id) => (id === x ? y : id));
      d.teams[ty] = d.teams[ty].map((id) => (id === y ? x : id));
      followCaptains(d, before);
      return { ok: true, msg: `${d.players[x].name} e ${d.players[y].name} trocaram de time.` };
    }
    case 'replace': {
      const out = String(body.out ?? '');
      const p = body.player;
      const team = d.teams.a.includes(out) ? 'a' : d.teams.b.includes(out) ? 'b' : null;
      if (!team) return fail('Essa pessoa não está no draft.');
      if (!p?.id) return fail('Escolha quem entra.');
      if (d.players[p.id]) return fail(`${d.players[p.id].name} já está no draft.`);
      d.players[p.id] = { id: p.id, name: String(p.name ?? p.id).slice(0, 40), avatar: p.avatar ?? null };
      d.teams[team] = d.teams[team].map((id) => (id === out ? p.id : id));
      const wasCaptain = hasCaptains(d) && d.captains.includes(out);
      const swapIn = (list) => list.map((id) => (id === out ? p.id : id));
      // quem entra no lugar do capitão vira o capitão; o link antigo do time para de valer
      d.pairs = d.pairs.filter((pair) => !pair.includes(out) || (wasCaptain && pair.every((id) => d.captains.includes(id)))).map((pair) => (wasCaptain ? swapIn(pair) : pair));
      if (wasCaptain) {
        d.captains = swapIn(d.captains);
        d.tokens[team] = rid(18);
      }
      const gone = d.players[out]?.name ?? 'alguém';
      delete d.players[out]; // quem organiza continua organizando mesmo saindo do time
      if (wasCaptain) return { ok: true, msg: `${p.name} entrou no lugar de ${gone} e agora é capitão do ${TEAM_NAME[team]}. O link antigo do time parou de valer: o novo capitão pega o dele na mensagem do draft.` };
      return { ok: true, msg: `${p.name} entrou no lugar de ${gone}.` };
    }
    case 'end': {
      d.status = 'cancelled';
      d.endedAt = now;
      if (g.phase === 'drafting') g.deadline = null;
      return { ok: true, finished: true, msg: 'Draft encerrado.' };
    }
    default:
      return fail('Ação desconhecida.');
  }
}

// ───────────────────────── o que o site recebe ─────────────────────────
export function publicView(d, role, now = Date.now()) {
  // com capitães, o capitão aparece primeiro e marcado
  const team = (k) => {
    const cap = captainOf(d, k);
    const ids = cap ? [cap, ...d.teams[k].filter((id) => id !== cap)] : d.teams[k];
    return { name: TEAM_NAME[k], players: ids.map((id) => (d.players[id] ? { ...d.players[id], captain: id === cap } : null)).filter(Boolean) };
  };
  const games = d.games.map((g) => {
    const mine = role.team ? sideOfTeam(g, role.team) : null;
    // marcado (sem travar) só aparece para o próprio time
    const hover = { blue: mine === 'blue' ? g.hover.blue : null, red: mine === 'red' ? g.hover.red : null };
    return { n: g.n, sides: g.sides, phase: g.phase, step: g.step, ready: g.ready, hover, bans: g.bans, picks: g.picks, deadline: g.deadline, startedAt: g.startedAt, endedAt: g.endedAt, winner: g.winner };
  });
  return {
    id: d.id,
    v: d.v,
    now,
    status: d.status,
    format: d.format,
    formatLabel: FORMATS[d.format]?.label ?? 'MD1',
    need: need(d),
    fearless: d.fearless,
    timer: d.timer,
    swapSides: d.swapSides,
    guild: d.guildName,
    host: d.players[d.hostId]?.name ?? d.hostName,
    createdAt: d.createdAt,
    teams: { a: team('a'), b: team('b') },
    captains: hasCaptains(d) ? { a: captainOf(d, 'a'), b: captainOf(d, 'b') } : null,
    score: d.score,
    winner: d.winner,
    games,
    fearlessLocked: [...fearlessSet(d)],
    seq: SEQ,
    role,
    version: champs.version,
  };
}

// ───────────────────────── mensagem no Discord ─────────────────────────
const names = (list) => list.map((c) => (c ? championName(c) : '—')).join(', ');
function gameLine(d, g) {
  const sideTeam = (s) => `${SIDE_ICON[s]} ${TEAM_NAME[g.sides[s]]}`;
  if (g.winner) return `**Jogo ${g.n}** · 🏆 ${TEAM_NAME[g.winner]}`;
  if (g.phase === 'waiting') return `**Jogo ${g.n}** · ${sideTeam('blue')} × ${sideTeam('red')} · esperando os dois times clicarem em Pronto no site`;
  if (g.phase === 'drafting') {
    const [s, type] = SEQ[g.step];
    const team = TEAM_NAME[g.sides[s]];
    return type === 'ban' ? `**Jogo ${g.n}** · draft rolando: banimento do ${team} (${g.step + 1}/20)` : `**Jogo ${g.n}** · draft rolando: escolha do ${team} (${g.step + 1}/20)`;
  }
  return `**Jogo ${g.n}** · draft pronto\n${sideTeam('blue')}: ${names(g.picks.blue)}\n${sideTeam('red')}: ${names(g.picks.red)}`;
}

export function draftMessage(d) {
  const g = gameOf(d);
  const fmt = FORMATS[d.format]?.label ?? 'MD1';
  const live = d.status === 'live';
  const teamBlock = (k) => {
    const side = live ? sideOfTeam(g, k) : null;
    const tag = side ? `${SIDE_ICON[side]} ` : '';
    const lead = d.winner === k ? ' 🏆' : '';
    const cap = captainOf(d, k);
    const ids = cap ? [cap, ...d.teams[k].filter((id) => id !== cap)] : d.teams[k];
    return `### ${tag}${TEAM_NAME[k]} · ${d.score[k]}${lead}\n${ids.map((id) => (id === cap ? `⭐ <@${id}>` : `<@${id}>`)).join(' ')}`;
  };
  const caps = hasCaptains(d);
  const status = d.status === 'finished'
    ? `## 🏆 ${TEAM_NAME[d.winner]} venceu a série\nPlacar final: **${d.score[d.winner]} × ${d.score[other(d.winner)]}** (${fmt})`
    : d.status === 'cancelled'
      ? `## ⚔️ Draft de LoL · ${fmt}\nEncerrado por quem organizou. Placar: **${d.score.a} × ${d.score.b}**`
      : d.status === 'expired'
        ? `## ⚔️ Draft de LoL · ${fmt}\nEncerrado sozinho (parado por muito tempo). Placar: **${d.score.a} × ${d.score.b}**`
        : `## ⚔️ Draft de LoL · ${fmt}\nOrganizado por <@${d.hostId}> · ${d.fearless ? 'fearless · ' : ''}${d.timer ? `${d.timer}s por ação` : 'sem tempo'}`;
  const history = d.games.filter((x) => x.winner).map((x) => gameLine(d, x));
  const blocks = [text(status), sep(), text(teamBlock('a')), text(teamBlock('b'))];
  const lines = [...history, ...(live ? [gameLine(d, g)] : [])];
  if (lines.length) blocks.push(sep(), text(lines.join('\n')));
  // com capitães: dois botões de link, um por time, que só o capitão daquele time consegue abrir
  const linkButtons = !live
    ? []
    : caps
      ? [
          button({ id: `draft:cap:${d.id}:a`, label: 'Link do Time 1', emoji: '⭐', style: Style.Primary }),
          button({ id: `draft:cap:${d.id}:b`, label: 'Link do Time 2', emoji: '⭐', style: Style.Primary }),
        ]
      : [button({ id: `draft:link:${d.id}`, label: 'Meu link', emoji: '🎮', style: Style.Primary })];
  blocks.push(sep(), row(button({ url: draftUrl(d), label: live ? 'Abrir draft' : 'Ver draft', emoji: '🔗' }), ...linkButtons));
  if (live)
    blocks.push(
      row(
        button({ id: `draft:win:${d.id}:a`, label: `${TEAM_NAME.a} venceu`, emoji: '🏆', style: Style.Success }),
        button({ id: `draft:win:${d.id}:b`, label: `${TEAM_NAME.b} venceu`, emoji: '🏆', style: Style.Success }),
        button({ id: `draft:edit:${d.id}`, label: 'Editar', emoji: '✏️' }),
        button({ id: `draft:end:${d.id}`, label: 'Encerrar', emoji: '⛔', style: Style.Danger }),
      ),
      text(
        caps
          ? '-# Só quem começou o draft diz quem venceu, edita e encerra. Os links dos times são só dos capitães (⭐): só eles banem e escolhem.'
          : '-# Só quem começou o draft diz quem venceu, edita e encerra. Cada jogador pega o link do time em “Meu link”.',
      ),
    );
  const accent = d.status === 'finished' ? COLORS.gold : d.status === 'live' ? accentFor(d.guildId) : 0x4e5058;
  return v2([container(blocks, { accent })], { mentions: [] });
}

let bot = null;
const pending = new Map(); // atualizações de mensagem em espera (junta várias mudanças seguidas)
/** Atualiza a mensagem do draft no Discord (no máximo uma vez a cada 1,5 s). */
export function refreshMessage(d) {
  if (!bot || !d.messageId) return;
  if (pending.has(d.id)) return;
  pending.set(
    d.id,
    setTimeout(() => {
      pending.delete(d.id);
      const cur = getDraft(d.id);
      const guild = bot.guilds.cache.get(cur?.guildId);
      const ch = guild?.channels.cache.get(cur.channelId);
      if (!ch) return;
      withGuild(guild.id, async () => {
        const msg = await ch.messages.fetch(cur.messageId).catch(() => null);
        if (msg) await msg.edit({ components: draftMessage(cur).components }).catch((e) => log.warn(`[draft] não consegui atualizar a mensagem: ${e.message}`));
      }).catch(() => null);
    }, 1500),
  );
}

/** Resultado da série no canal de resultados (se escolhido no painel). */
export async function postResult(d) {
  const guild = bot?.guilds.cache.get(d.guildId);
  const id = cfgOf(d.guildId).logChannelId;
  const ch = id ? guild?.channels.cache.get(id) : null;
  if (!ch?.isTextBased?.() || d.status !== 'finished') return;
  const games = d.games.filter((g) => g.winner).map((g) => `Jogo ${g.n}: 🏆 ${TEAM_NAME[g.winner]}${g.picks.blue.length ? ` · ${names(g.picks[sideOfTeam(g, g.winner)])}` : ''}`);
  const body = `**${TEAM_NAME[d.winner]}** venceu por **${d.score[d.winner]} × ${d.score[other(d.winner)]}** (${FORMATS[d.format].label})\n${TEAM_NAME[d.winner]}: ${d.teams[d.winner].map((x) => `<@${x}>`).join(' ')}\n${games.join('\n')}`;
  await withGuild(guild.id, () => ch.send(card({ title: '🏆 Resultado do draft', body, color: COLORS.gold, buttons: [button({ url: draftUrl(d), label: 'Ver draft' })] })).catch(() => null)).catch(() => null);
}

/** Faz a ação do organizador, salva, atualiza a mensagem e, se a série acabou, manda o resultado. */
export function runHost(d, action, body = {}) {
  const r = hostAction(d, action, body);
  if (r.error) return r;
  saveDraft(d, { discord: true });
  if (r.finished && d.status === 'finished') postResult(d).catch(() => null);
  return r;
}

/** Liga os relógios (tempo de cada ação, mensagem no Discord, limpeza) e baixa os campeões. */
export function startDrafts(client) {
  bot = client;
  onChange = refreshMessage;
  loadChampions().catch(() => null);
  setInterval(() => loadChampions().catch(() => null), 12 * 3_600_000).unref();
  // tempo de cada ação acaba mesmo sem ninguém com o site aberto
  setInterval(() => {
    const now = Date.now();
    for (const d of cache.values()) {
      if (d.status !== 'live') continue;
      const before = gameOf(d).phase;
      if (tick(d, now)) saveDraft(d, { discord: gameOf(d).phase !== before });
    }
  }, 1000).unref();
  // drafts parados encerram sozinhos; os antigos somem
  const sweep = () => {
    const now = Date.now();
    for (const { key, value: d } of listState(G, 'draft:')) {
      if (!d) continue;
      // (o draft de exemplo do site não encerra sozinho)
      if (d.status === 'live' && !d.example && now - (d.updatedAt ?? d.createdAt) > STALE) {
        d.status = 'expired';
        d.endedAt = now;
        saveDraft(d, { discord: true });
      } else if (d.status !== 'live' && now - (d.endedAt ?? d.updatedAt ?? d.createdAt) > KEEP) {
        deleteState(G, key);
        cache.delete(d.id);
      } else if (d.status === 'live') cache.set(d.id, d);
    }
  };
  sweep();
  setInterval(sweep, 10 * 60_000).unref();
}

/** O draft só existe se o dono do bot liberou e o servidor deixou ligado. */
export const draftAllowed = (guildId) => hasFeature(guildId, 'draft') && cfgOf(guildId).enabled !== false;
