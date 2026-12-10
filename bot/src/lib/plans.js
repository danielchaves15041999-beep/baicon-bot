// Planos do bot. O dono do bot cria os planos no painel /admin e escolhe o plano de cada servidor
// (com prazo ou sem). Servidor sem plano escolhido (ou com o prazo vencido) fica no plano padrão.
// O plano diz quais áreas do painel e comandos o servidor usa, se pode mudar o perfil do bot e alguns limites.
// Tudo fica em guild_state: o global com guild_id '0' e a assinatura de cada servidor no próprio servidor.
import { getState, setState, deleteState } from '../db/database.js';
import { AREAS } from './dashaccess.js';

const G = '0'; // estado global do bot (não pertence a nenhum servidor)
const DAY = 86_400_000;

/** Áreas que um plano pode liberar ou não. "Geral" (visão geral, cores, comandos, emojis) é sempre liberada. */
export const GATED = Object.keys(AREAS).filter((a) => a !== 'geral');
export const AREA_LABEL = Object.fromEntries(GATED.map((a) => [a, AREAS[a].split(' (')[0]]));
export const PERIODS = { month: 'mês', year: 'ano', once: 'pagamento único' };
export const LIMITS = {
  access: { label: 'Pessoas no painel', hint: 'Quantas pessoas o dono do servidor pode liberar no painel.', max: 100, def: 25 },
  emojis: { label: 'Emojis próprios', hint: 'Emojis criados no criador de emojis do painel.', max: 200, def: 50 },
};

const BETA = {
  id: 'beta',
  name: 'Beta',
  color: '#d4ff3f',
  price: 0,
  period: 'month',
  description: 'Tudo liberado, de graça e sem prazo.',
  features: ['Todos os comandos', 'Painel completo', 'Proteção completa', 'Aparência por servidor', 'Servidores ilimitados'],
  areas: [...GATED],
  appearance: true,
  limits: { access: 25, emojis: 50 },
  public: true,
  highlight: false,
};

const SETTINGS = {
  defaultPlan: 'beta',
  contactUrl: '',
  contactText: 'Para mudar de plano, fale com a gente.',
  warnDays: 3,
  warnOwner: true,
  notifyJoin: true,
  notifyKeys: true,
  faq: [
    { q: 'Como funciona o plano?', a: 'O plano vale por servidor. Quando ele é ativado no seu servidor, aparece no painel em "Plano", com o que está liberado e até quando.' },
    { q: 'Preciso configurar por comando?', a: 'Não. Cargos, canais, limites, proteções, loja e VIP são definidos no painel e valem na hora.' },
    { q: 'Meus dados somem se o plano acabar?', a: 'Não. Configuração e progresso ficam salvos. Se o plano acabar, só as partes que ele liberava ficam travadas até renovar.' },
    { q: 'O plano Beta expira?', a: 'Não. Ele é gratuito e não tem data de validade.' },
  ],
};

// ───────── limpeza do que vem do painel ─────────
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const num = (v, min, max, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const HEX = /^#[0-9a-f]{6}$/i;
const okUrl = (u) => /^https:\/\/[^\s<>"]{3,300}$/i.test(u);

function cleanPlan(p, i = 0) {
  return {
    id: str(p?.id, 24).toLowerCase().replace(/[^a-z0-9-]/g, '') || `plano-${i + 1}`,
    name: str(p?.name, 32) || `Plano ${i + 1}`,
    color: HEX.test(p?.color ?? '') ? p.color.toLowerCase() : '#d4ff3f',
    price: Math.round(num(p?.price, 0, 100_000, 0) * 100) / 100,
    period: p?.period in PERIODS ? p.period : 'month',
    description: str(p?.description, 200),
    features: (Array.isArray(p?.features) ? p.features : []).map((f) => str(f, 80)).filter(Boolean).slice(0, 12),
    areas: [...new Set((Array.isArray(p?.areas) ? p.areas : []).filter((a) => GATED.includes(a)))],
    appearance: p?.appearance !== false,
    limits: Object.fromEntries(Object.entries(LIMITS).map(([k, l]) => [k, Math.floor(num(p?.limits?.[k], 0, l.max, l.def))])),
    public: p?.public !== false,
    highlight: !!p?.highlight,
    // desligado: some do site, não ativa (nem por chave) e não renova.
    // offMode 'keep' = quem já tem continua até o prazo; 'stop' = fica pausado e vale o plano padrão.
    active: p?.active !== false,
    offMode: p?.offMode === 'stop' ? 'stop' : 'keep',
    offAt: p?.active === false && Number.isFinite(p?.offAt) ? p.offAt : null,
    sale: cleanSale(p?.sale, p),
  };
}

// venda pelo site: formas de pagamento aceitas e as opções (dias + preço). days null = sem prazo.
export const SALE_METHODS = ['syncpay', 'mercadopago', 'pix'];
const PERIOD_DAYS = { month: 30, year: 365, once: null };
function cleanSale(s, p) {
  const options = [];
  for (const [i, o] of (Array.isArray(s?.options) ? s.options : []).slice(0, 6).entries()) {
    let id = str(o?.id, 12).replace(/[^a-z0-9]/gi, '') || `o${i + 1}`;
    while (options.some((x) => x.id === id)) id = `${id}x`;
    const days = o?.days == null || o?.days === '' ? null : Math.floor(num(o.days, 1, 3650, 30));
    options.push({ id, days, price: Math.round(num(o?.price, 1, 100_000, 1) * 100) / 100 });
  }
  // ligou a venda sem opções: usa o preço e a cobrança do plano
  if (s?.on && !options.length && num(p?.price, 0, 100_000, 0) >= 1) options.push({ id: 'o1', days: p?.period in PERIOD_DAYS ? PERIOD_DAYS[p.period] : 30, price: Math.round(num(p.price, 1, 100_000, 1) * 100) / 100 });
  const methods = [...new Set((Array.isArray(s?.methods) ? s.methods : SALE_METHODS).filter((m) => SALE_METHODS.includes(m)))];
  return { on: !!s?.on && options.length > 0, methods, options };
}

/** Plano desligado no modo "volta para o padrão agora" (os servidores com ele ficam no padrão). */
export const isPaused = (p) => !!p && p.active === false && p.offMode === 'stop';

function cleanPlans(list) {
  const out = [];
  for (const [i, raw] of (Array.isArray(list) ? list : []).slice(0, 12).entries()) {
    const p = cleanPlan(raw, i);
    let id = p.id;
    for (let n = 2; out.some((x) => x.id === id); n += 1) id = `${p.id}-${n}`;
    out.push({ ...p, id });
  }
  return out;
}

function cleanSettings(s, plans) {
  const faq = (Array.isArray(s?.faq) ? s.faq : SETTINGS.faq)
    .map((x) => ({ q: str(x?.q, 120), a: str(x?.a, 600) }))
    .filter((x) => x.q && x.a)
    .slice(0, 12);
  const url = str(s?.contactUrl, 300);
  return {
    defaultPlan: plans.some((p) => p.id === s?.defaultPlan) ? s.defaultPlan : plans[0].id,
    contactUrl: okUrl(url) ? url : '',
    contactText: str(s?.contactText ?? SETTINGS.contactText, 200),
    warnDays: Math.floor(num(s?.warnDays, 0, 30, SETTINGS.warnDays)),
    warnOwner: s?.warnOwner !== false,
    notifyJoin: s?.notifyJoin !== false,
    notifyKeys: s?.notifyKeys !== false,
    faq,
  };
}

// ───────── leitura (com cache: roda a cada mensagem e comando) ─────────
let cache = null;
const subs = new Map();

function load() {
  if (cache) return cache;
  const stored = getState(G, 'plans:list');
  const plans = cleanPlans(Array.isArray(stored) && stored.length ? stored : [BETA]);
  const settings = cleanSettings({ ...SETTINGS, ...(getState(G, 'plans:settings') ?? {}) }, plans);
  cache = { plans, settings };
  return cache;
}

export const listPlans = () => load().plans;
export const planSettings = () => load().settings;
export const defaultPlan = () => {
  const { plans, settings } = load();
  return plans.find((p) => p.id === settings.defaultPlan) ?? plans[0];
};

// Plano padrão desligado: servidor sem plano ativado fica "sem plano" (só a parte Geral e os comandos informativos)
// até ativar uma chave ou o dono do bot ativar um plano.
export const NONE_ID = '_none';
const NONE = Object.freeze({
  id: NONE_ID, name: 'Sem plano', color: '#8a8a8a', price: 0, period: 'month', description: 'Precisa de um plano para liberar o bot.', features: [],
  areas: [], appearance: false, limits: { access: 0, emojis: 0 }, public: false, highlight: false, active: true, offMode: 'keep', offAt: null,
});
/**
 * Sem plano grátis (plano padrão desligado): para colocar o bot e usar o painel, o servidor precisa de um plano
 * ativado (chave ou pelo dono do bot). O bot sai sozinho de servidor adicionado sem plano.
 */
export const requiresPlan = () => defaultPlan().active === false;

// Tem plano à venda pelo site? Quem liga é o payments.js (fica assim para não ter import circular).
let sellingNow = () => false;
export const setSellingCheck = (fn) => {
  sellingNow = fn;
};
/** "Compre um plano ou ative uma chave" (com loja) ou "Ative uma chave" — começo das mensagens de sem plano. */
export const getPlanHint = () => (sellingNow() ? 'Compre um plano ou ative uma chave' : 'Ative uma chave');
/** O que vale para servidor sem plano ativado: o plano padrão, ou "sem plano" se ele estiver desligado. */
export const fallbackPlan = () => {
  const d = defaultPlan();
  return d.active !== false ? d : NONE;
};

/** Salva todos os planos e as configurações de uma vez (painel do dono do bot). */
export function savePlans({ plans, settings }) {
  const list = cleanPlans(plans);
  if (!list.length) throw new Error('Deixe pelo menos um plano.');
  const s = cleanSettings({ ...planSettings(), ...(settings ?? {}) }, list);
  // guarda quando cada plano foi desligado
  const before = new Map(listPlans().map((p) => [p.id, p]));
  for (const p of list) if (!p.active) p.offAt = before.get(p.id)?.active === false ? (before.get(p.id).offAt ?? Date.now()) : Date.now();
  setState(G, 'plans:list', list);
  setState(G, 'plans:settings', s);
  cache = null;
  return load();
}

/** Assinatura do servidor: { planId, until, at, by, note, warned } ou null. */
export function subOf(guildId) {
  if (!subs.has(guildId)) subs.set(guildId, getState(guildId, 'plan:sub'));
  return subs.get(guildId);
}

/** Plano que vale agora no servidor (o escolhido, se ainda estiver no prazo, ou o padrão). */
export function planOf(guildId, now = Date.now()) {
  const sub = guildId ? subOf(guildId) : null;
  const def = defaultPlan();
  const chosen = sub && (!sub.until || sub.until > now) ? listPlans().find((p) => p.id === sub.planId) : null;
  if (chosen && !isPaused(chosen)) return { ...chosen, until: sub.until ?? null, since: sub.at ?? null, assigned: true, isDefault: chosen.id === def.id };
  // plano pausado: vale o padrão, mas a assinatura fica guardada (volta se o plano for ligado de novo)
  const paused = chosen ? { id: chosen.id, name: chosen.name, color: chosen.color, until: sub.until ?? null } : null;
  const base = fallbackPlan();
  return { ...base, until: null, since: null, assigned: false, isDefault: base.id === def.id, none: base.id === NONE_ID, paused };
}

export const planAllows = (guildId, area) => !guildId || !area || !GATED.includes(area) || planOf(guildId).areas.includes(area);
export const planLimit = (guildId, key) => planOf(guildId).limits?.[key] ?? LIMITS[key]?.def ?? 0;
export const planAppearance = (guildId) => planOf(guildId).appearance !== false;

const contactLine = () => {
  const s = planSettings();
  return s.contactUrl ? `\n-# ${s.contactText || 'Para mudar de plano'}: ${s.contactUrl}` : s.contactText ? `\n-# ${s.contactText}` : '';
};

// categoria do comando → área do plano
const AREA_OF_CATEGORY = {
  moderacao: 'moderacao', protecao: 'protecao', social: 'comunidade', ticket: 'comunidade', familia: 'comunidade',
  staff: 'staff', economia: 'recompensas', vip: 'recompensas', primeiradama: 'recompensas', fivem: 'fivem',
};
export const areaOfCategory = (category) => AREA_OF_CATEGORY[category] ?? null;

/** Mensagem de bloqueio se o plano do servidor não inclui o comando (ou null se pode usar). */
export function commandBlock(guildId, cmd) {
  if (!guildId || !cmd) return null;
  const p = planOf(guildId);
  // sem plano: só os comandos informativos (/plano, /ajuda, /botinfo…) funcionam
  const blocked = p.none ? cmd.category !== 'informativo' : cmd.category === 'aparencia' ? p.appearance === false : !planAllows(guildId, areaOfCategory(cmd.category));
  if (!blocked) return null;
  if (p.none) return `Este servidor ainda não tem plano. ${sellingNow() ? 'Compre um plano pelo site (`/plano ver`) ou ative uma chave com `/plano ativar`' : 'Ative uma chave com `/plano ativar`'}.${contactLine()}`;
  if (cmd.category === 'aparencia') return `Mudar o perfil do bot não está no plano **${p.name}** deste servidor.${contactLine()}`;
  return `**${AREA_LABEL[areaOfCategory(cmd.category)]}** não está no plano **${p.name}** deste servidor.${contactLine()}`;
}

/** Mensagem de bloqueio para uma área do painel (ou null). */
export function areaBlock(guildId, area) {
  if (planAllows(guildId, area)) return null;
  if (planOf(guildId).none) return `Este servidor ainda não tem plano. ${getPlanHint()} na página Plano para liberar ${AREA_LABEL[area]}.`;
  return `O plano ${planOf(guildId).name} deste servidor não inclui ${AREA_LABEL[area]}.`;
}

// ───────── trocar o plano de um servidor ─────────
const pushHist = (guildId, entry) => setState(guildId, 'plan:hist', [entry, ...(getState(guildId, 'plan:hist') ?? [])].slice(0, 30));
export const planHistory = (guildId) => getState(guildId, 'plan:hist') ?? [];

/**
 * Ativa um plano no servidor. days = null → sem prazo. extend = soma os dias ao prazo atual
 * quando o plano é o mesmo e ainda está valendo.
 */
export function assignPlan(guildId, planId, { days = null, extend = false, note = '', by = null, key = null, order = null, force = false } = {}) {
  const plan = listPlans().find((p) => p.id === planId);
  if (!plan) throw new Error('Esse plano não existe.');
  // force: compra já paga (vale mesmo se o plano foi desligado depois do pagamento)
  if (!plan.active && !force) throw new Error(`O plano ${plan.name} está desligado. Ligue ele em Planos antes de ativar.`);
  const now = Date.now();
  const prev = subOf(guildId);
  const d = days == null || days === '' ? null : Math.floor(num(days, 1, 3650, 30));
  const base = extend && prev?.planId === planId && prev.until && prev.until > now ? prev.until : now;
  const sub = { planId, until: d ? base + d * DAY : null, at: now, by, note: str(note, 200), ...(key ? { key } : {}), ...(order ? { order } : {}) };
  setState(guildId, 'plan:sub', sub);
  subs.set(guildId, sub);
  pushHist(guildId, { action: extend && base !== now ? 'extend' : 'set', planId, planName: plan.name, until: sub.until, days: d, by, at: now, note: sub.note, ...(key ? { key } : {}), ...(order ? { order } : {}) });
  return planOf(guildId);
}

/** Volta o servidor para o plano padrão. reason: 'removed' (pelo painel) ou 'expired'. */
export function clearPlan(guildId, { by = null, reason = 'removed' } = {}) {
  const prev = subOf(guildId);
  deleteState(guildId, 'plan:sub');
  subs.set(guildId, null);
  if (prev) pushHist(guildId, { action: reason, planId: prev.planId, planName: listPlans().find((p) => p.id === prev.planId)?.name ?? prev.planId, by, at: Date.now() });
  return planOf(guildId);
}

export function markWarned(guildId) {
  const sub = subOf(guildId);
  if (!sub) return;
  const next = { ...sub, warned: true };
  setState(guildId, 'plan:sub', next);
  subs.set(guildId, next);
}

// ───────── bloqueios e eventos (entrou/saiu de servidor) ─────────
export const blockedList = () => ({ guilds: [], users: [], ...(getState(G, 'admin:blocked') ?? {}) });
export function addBlock(type, id, { reason = '', name = '', by = null } = {}) {
  const key = type === 'user' ? 'users' : 'guilds';
  const list = blockedList();
  const clean = String(id ?? '').replace(/\D/g, '');
  if (!/^\d{17,20}$/.test(clean)) throw new Error('ID inválido.');
  list[key] = [{ id: clean, name: str(name, 100), reason: str(reason, 200), by, at: Date.now() }, ...list[key].filter((x) => x.id !== clean)].slice(0, 500);
  setState(G, 'admin:blocked', list);
  return list;
}
export function removeBlock(type, id) {
  const key = type === 'user' ? 'users' : 'guilds';
  const list = blockedList();
  list[key] = list[key].filter((x) => x.id !== id);
  setState(G, 'admin:blocked', list);
  return list;
}
export function isBlocked(guild) {
  const b = blockedList();
  return b.guilds.some((x) => x.id === guild.id) || b.users.some((x) => x.id === guild.ownerId);
}

export const listEvents = () => getState(G, 'admin:events') ?? [];
export const pushEvent = (e) => setState(G, 'admin:events', [{ ...e, at: Date.now() }, ...listEvents()].slice(0, 100));

/** Plano pronto para mandar ao site (sem nada interno). */
export const publicPlan = (p) => ({
  id: p.id, name: p.name, color: p.color, price: p.price, period: p.period, description: p.description, features: p.features,
  areas: p.areas, appearance: p.appearance, limits: p.limits, highlight: p.highlight,
});
export function publicPlans() {
  const { plans, settings } = load();
  return {
    plans: plans.filter((p) => p.active && (p.public || p.id === settings.defaultPlan)).map(publicPlan),
    defaultPlan: defaultPlan().active !== false ? settings.defaultPlan : null, // null = não tem plano grátis: só com chave
    contactUrl: settings.contactUrl,
    contactText: settings.contactText,
    faq: settings.faq,
    areas: AREA_LABEL,
    limits: Object.fromEntries(Object.entries(LIMITS).map(([k, l]) => [k, l.label])),
    periods: PERIODS,
  };
}
