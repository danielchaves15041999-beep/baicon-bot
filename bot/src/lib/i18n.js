// Idiomas do bot. Tudo o que o bot manda para o Discord passa por aqui antes de sair (um gancho no
// cliente REST do discord.js), então nenhum comando precisa saber de tradução:
//   • mensagens, embeds, Components V2, botões, menus, modais e respostas de autocomplete;
//   • nomes e descrições dos comandos (registrados em cada servidor, no idioma dele: lib/guildcommands.js);
//   • textos dentro das imagens geradas (trSvg).
// O idioma vem do servidor (painel → Visão geral → Idioma do bot). "Automático" segue o idioma do site
// de quem é dono do servidor (o do seletor; sem escolha, o do país do IP). Com "cada pessoa no idioma dela", o que
// só a pessoa vê (respostas efêmeras, modais) segue o idioma do Discord dela.
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { BASE, isLang, langFromDiscord, createTranslator } from '../../../i18n/core.js';
import { emojiContext } from './emojis.js';
import { slashCommands } from './registry.js';
import { getGuildConfig, updateGuildConfig } from '../db/database.js';

/** Avisa quando o idioma de um servidor muda ('change', guildId): os comandos são registrados de novo. */
export const langEvents = new EventEmitter();

const LOCALES = new URL('../../../i18n/locales/', import.meta.url);
const translators = new Map();

function translator(lang) {
  if (!isLang(lang) || lang === BASE) return null;
  if (!translators.has(lang)) {
    let dict = {};
    try {
      dict = JSON.parse(readFileSync(new URL(`${lang}.json`, LOCALES), 'utf8'));
    } catch {
      /* sem dicionário: fica em pt-BR */
    }
    translators.set(lang, createTranslator(dict));
  }
  return translators.get(lang);
}
export const reloadLocales = () => translators.clear();
/** Troca o dicionário de um idioma (testes). */
export const useDictionary = (lang, dict) => translators.set(lang, createTranslator(dict));

/** Idioma escolhido para o servidor (ou o detectado do dono, ou pt-BR). */
export function guildLang(guildId) {
  if (!guildId) return BASE;
  const l = getGuildConfig(guildId)?.language ?? {};
  if (isLang(l.lang)) return l.lang;
  if (isLang(l.detected)) return l.detected;
  return BASE;
}

/**
 * Idioma "automático": segue o idioma do site de quem é dono do servidor. Chamado quando o dono abre o
 * site ou troca o idioma no seletor. `guildIds`: só esses servidores (senão, todos os que a pessoa é dona).
 * Devolve quantos servidores mudaram.
 */
export function followOwnerLang(client, userId, lang, guildIds = null) {
  if (!isLang(lang) || !userId || !client?.guilds?.cache) return 0;
  let changed = 0;
  for (const g of guildIds ? guildIds.map((id) => client.guilds.cache.get(id)) : client.guilds.cache.values()) {
    if (!g || g.ownerId !== userId) continue;
    if (getGuildConfig(g.id).language?.detected === lang) continue;
    updateGuildConfig(g.id, (c) => (c.language = { ...(c.language ?? {}), detected: lang }));
    langEvents.emit('change', g.id);
    changed++;
  }
  return changed;
}

/**
 * Idioma agora. `personal`: o texto só aparece para a pessoa da interação (efêmero/modal) — aí, se o
 * servidor deixou "cada pessoa no idioma dela", vale o idioma do Discord da pessoa.
 */
export function currentLang({ personal = false, guildId } = {}) {
  const s = emojiContext.getStore();
  if (s?.lang && isLang(s.lang)) return s.lang;
  const gid = guildId ?? s?.guildId;
  if (personal && s?.locale) {
    const own = langFromDiscord(s.locale);
    if (own && (!gid || getGuildConfig(gid)?.language?.perUser)) return own;
  }
  return gid ? guildLang(gid) : BASE;
}

/** Roda `fn` com um idioma fixo (ex.: aviso no privado que não vem de um servidor). */
export const withLang = (lang, fn) => emojiContext.run({ ...(emojiContext.getStore() ?? {}), lang }, fn);

// ── Nomes dos comandos (i18n/command-names.json) ─────────────────────
let NAMES = null;
function namesOf(lang) {
  if (!NAMES) {
    try {
      NAMES = JSON.parse(readFileSync(new URL('command-names.json', new URL('../../../i18n/', import.meta.url)), 'utf8'));
    } catch {
      NAMES = {};
    }
  }
  return NAMES[lang] ?? {};
}
const SLASH_NAME = /^[-_'\p{L}\p{N}]{1,32}$/u;
/** Nome de comando/subcomando/opção no idioma (o Discord só aceita minúsculas, sem espaço). */
export function cmdName(name, lang) {
  const v = namesOf(lang)[name];
  return typeof v === 'string' && SLASH_NAME.test(v) && v === v.toLowerCase() ? v : name;
}

// Comandos citados no texto ("Use `/sobremim`", "`/familia criar nome:`", "use /quarentena") com os
// nomes que o servidor vê.
let TOP = null;
const topNames = () => {
  if (!TOP) {
    const s = new Set(slashCommands(null, { all: true }).map((c) => c.data.name));
    if (!s.size) return s;
    TOP = s;
  }
  return TOP;
};
export function cmdMentions(s, lang) {
  if (typeof s !== 'string' || !s.includes('/') || !Object.keys(namesOf(lang)).length) return s;
  const top = topNames();
  return s
    .replace(/`\/([a-z0-9_]+)((?: [^`\s]+)*)`/g, (whole, cmd, rest) => {
      if (!top.has(cmd)) return whole;
      const parts = rest.split(' ').slice(1).map((p, i) => {
        const m = /^([a-z0-9_]+)(:.*)?$/.exec(p);
        if (!m) return p;
        if (m[2] !== undefined) return cmdName(m[1], lang) + m[2]; // opção: "nome:valor"
        return i < 2 ? cmdName(m[1], lang) : p; // subcomando
      });
      return `\`/${[cmdName(cmd, lang), ...parts].join(' ')}\``;
    })
    .replace(/(^|[\s(])\/([a-z0-9_]+)(?![\w/])/g, (whole, pre, cmd) => (top.has(cmd) ? `${pre}/${cmdName(cmd, lang)}` : whole));
}

/** Tradutor de textos soltos de um idioma (com os comandos citados), ou null se for pt-BR. */
function textFn(lang) {
  const tl = translator(lang);
  return tl ? (s) => cmdMentions(tl.t(s), lang) : null;
}

/** Traduz um texto para o idioma atual (ou o pedido). */
export const tr = (text, lang = currentLang()) => textFn(lang)?.(text) ?? text;

// ── Textos dentro de SVG (cartões de ranking, perfil…) ────────────────
const XML_IN = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };
const xmlOut = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function trSvg(svg, lang = currentLang()) {
  const t = translator(lang);
  if (!t || typeof svg !== 'string') return svg;
  return svg.replace(/>([^<>]*[A-Za-zÀ-ÿ][^<>]*)</g, (whole, txt) => {
    const raw = txt.replace(/&(amp|lt|gt|quot|#39|apos);/g, (e) => XML_IN[e]);
    const out = t.t(raw);
    return out === raw ? whole : `>${xmlOut(out)}<`;
  });
}

// ── Mensagens (formato da API do Discord) ────────────────────────────
const cut = (s, n) => (typeof s === 'string' && s.length > n ? `${s.slice(0, n - 1)}…` : s);

function embed(e, t) {
  if (!e || typeof e !== 'object') return;
  if (e.title) e.title = cut(t(e.title), 256);
  if (e.description) e.description = cut(t(e.description), 4096);
  if (e.footer?.text) e.footer.text = cut(t(e.footer.text), 2048);
  if (e.author?.name) e.author.name = cut(t(e.author.name), 256);
  for (const f of e.fields ?? []) {
    if (f.name) f.name = cut(t(f.name), 256);
    if (f.value) f.value = cut(t(f.value), 1024);
  }
}

function options(list, t) {
  for (const o of list ?? []) {
    if (o?.label) o.label = cut(t(o.label), 100);
    if (o?.description) o.description = cut(t(o.description), 100);
  }
}

function component(c, t) {
  if (!c || typeof c !== 'object') return;
  switch (c.type) {
    case 2: // botão
      if (c.label) c.label = cut(t(c.label), 80);
      break;
    case 3: case 5: case 6: case 7: case 8: // menus
      if (c.placeholder) c.placeholder = cut(t(c.placeholder), 150);
      options(c.options, t);
      break;
    case 4: // caixa de texto do modal
      if (c.label) c.label = cut(t(c.label), 45);
      if (c.placeholder) c.placeholder = cut(t(c.placeholder), 100);
      break;
    case 10: // texto (Components V2)
      if (c.content) c.content = cut(t(c.content), 4000);
      break;
    case 11: // miniatura
      if (c.description) c.description = cut(t(c.description), 1024);
      break;
    case 12: // galeria
      for (const i of c.items ?? []) if (i?.description) i.description = cut(t(i.description), 1024);
      break;
    case 18: // rótulo do modal
      if (c.label) c.label = cut(t(c.label), 45);
      if (c.description) c.description = cut(t(c.description), 100);
      component(c.component, t);
      break;
    default: // grupos de opções (rádio, caixas de seleção)
      if (Array.isArray(c.options)) options(c.options, t);
      if (c.label && c.type > 18) c.label = cut(t(c.label), 45);
  }
  if (Array.isArray(c.components)) for (const k of c.components) component(k, t);
  if (c.accessory) component(c.accessory, t);
}

function message(b, t) {
  if (!b || typeof b !== 'object') return;
  if (typeof b.content === 'string' && b.content) b.content = cut(t(b.content), 2000);
  for (const e of b.embeds ?? []) embed(e, t);
  for (const c of b.components ?? []) component(c, t);
  if (b.poll) {
    if (b.poll.question?.text) b.poll.question.text = cut(t(b.poll.question.text), 300);
    for (const a of b.poll.answers ?? []) if (a?.poll_media?.text) a.poll_media.text = cut(t(a.poll_media.text), 55);
  }
}

/** Traduz uma mensagem no formato da API (cópia; o original não muda). */
export function translateMessage(body, lang = currentLang()) {
  const t = textFn(lang);
  if (!t || !body) return body;
  const copy = structuredClone(body);
  message(copy, t);
  return copy;
}

// ── Comandos: nomes e descrições no idioma do servidor ───────────────
// Os comandos são registrados em cada servidor (não globais). O nome de verdade continua em pt-BR
// (o bot recebe sempre esse), e as "localizações" do Discord mostram o idioma do servidor para todo
// mundo, seja qual for o idioma do Discord da pessoa. Com "cada pessoa no idioma dela", quem usa o
// Discord em inglês/espanhol/português vê no idioma dele e os outros no idioma do servidor.
const DISCORD_LOCALES = ['id', 'da', 'de', 'en-GB', 'en-US', 'es-ES', 'es-419', 'fr', 'hr', 'it', 'lt', 'hu', 'nl', 'no', 'pl', 'pt-BR', 'ro', 'fi', 'sv-SE', 'vi', 'tr', 'cs', 'el', 'bg', 'ru', 'uk', 'hi', 'th', 'zh-CN', 'ja', 'zh-TW', 'ko'];

// dois itens no mesmo nível não podem aparecer com o mesmo nome: quem bater volta para o original
function dedupeNames(items) {
  for (let round = 0; round < 4; round++) {
    let changed = false;
    const locales = new Set(items.flatMap((i) => Object.keys(i.name_localizations ?? {})));
    for (const locale of locales) {
      const shown = new Map();
      for (const i of items) {
        const n = (i.name_localizations?.[locale] ?? i.name).toLowerCase();
        (shown.get(n) ?? shown.set(n, []).get(n)).push(i);
      }
      for (const same of shown.values())
        if (same.length > 1)
          for (const i of same)
            if (i.name_localizations?.[locale]) {
              delete i.name_localizations[locale];
              changed = true;
            }
    }
    if (!changed) break;
  }
  for (const i of items) if (i.name_localizations && !Object.keys(i.name_localizations).length) i.name_localizations = null;
}

/** Prepara a lista de comandos (formato da API) para um servidor no idioma `lang`. Muda a lista e devolve ela. */
export function localizeCommandsFor(list, { lang = BASE, perUser = false } = {}) {
  const groups = new Map(); // idioma → códigos do Discord que vão vê-lo
  for (const code of DISCORD_LOCALES) {
    const l = perUser ? (langFromDiscord(code) ?? lang) : lang;
    if (isLang(l) && l !== BASE) (groups.get(l) ?? groups.set(l, []).get(l)).push(code);
  }
  const loc = (base, fn) => {
    const out = {};
    for (const [l, codes] of groups) {
      const v = fn(l);
      if (v && v !== base) for (const c of codes) out[c] = v;
    }
    return Object.keys(out).length ? out : null;
  };
  const text = (s, max) => (l) => {
    const v = translator(l)?.t(s)?.trim();
    return v && v.length <= max ? v : null;
  };
  const walk = (o, top) => {
    const menu = top && (o.type === 2 || o.type === 3); // botão direito: o nome é uma frase
    o.name_localizations = loc(o.name, menu ? text(o.name, 32) : (l) => cmdName(o.name, l));
    if (menu) delete o.description_localizations;
    else o.description_localizations = o.description ? loc(o.description, text(o.description, 100)) : null;
    for (const ch of o.choices ?? []) ch.name_localizations = loc(ch.name, text(ch.name, 100));
    for (const op of o.options ?? []) walk(op, false);
    if (o.options?.length) dedupeNames(o.options);
  };
  for (const c of list ?? []) walk(c, true);
  for (const type of [1, 2, 3]) dedupeNames((list ?? []).filter((c) => (c.type ?? 1) === type));
  return list;
}

// ── Gancho no REST do discord.js ─────────────────────────────────────
const tokenEphemeral = new Map(); // token da interação → a resposta foi efêmera?
const rememberToken = (token, eph) => {
  if (tokenEphemeral.size > 4000) tokenEphemeral.clear();
  tokenEphemeral.set(token, eph);
};
const EPHEMERAL = 1 << 6;

function localizeRequest(req, appId, client) {
  const { fullRoute: route, method, body } = req;
  if (!body || typeof body !== 'object' || !['POST', 'PATCH', 'PUT'].includes(method)) return req;
  let m;
  // respostas de interação (reply, update, deferReply, modal, autocomplete)
  if ((m = /^\/interactions\/\d+\/([^/]+)\/callback$/.exec(route))) {
    const s = emojiContext.getStore();
    const type = body.type;
    if (type === 4 || type === 5) rememberToken(m[1], !!(body.data?.flags & EPHEMERAL));
    if (type === 6) rememberToken(m[1], !!s?.ephemeralMsg);
    const personal = type === 9 || type === 8 || ((type === 4 || type === 5) && !!(body.data?.flags & EPHEMERAL)) || (type === 7 && !!s?.ephemeralMsg);
    const t = textFn(currentLang({ personal }));
    if (!t) return req;
    const b = structuredClone(body);
    if (type === 4 || type === 7) message(b.data, t);
    else if (type === 9 && b.data) {
      if (b.data.title) b.data.title = cut(t(b.data.title), 45);
      for (const c of b.data.components ?? []) component(c, t);
    } else if (type === 8) for (const c of b.data?.choices ?? []) if (c?.name) c.name = cut(t(c.name), 100);
    return { ...req, body: b };
  }
  // continuação de interação (editReply, followUp) e webhooks comuns
  if ((m = /^\/webhooks\/(\d+)\/([^/]+)(?:\/messages\/([^/]+))?$/.exec(route))) {
    let personal = false;
    if (m[1] === appId) personal = method === 'POST' ? !!(body.flags & EPHEMERAL) : !!tokenEphemeral.get(m[2]);
    const t = textFn(currentLang({ personal }));
    if (!t) return req;
    const b = structuredClone(body);
    message(b, t);
    return { ...req, body: b };
  }
  // mensagens em canais (inclui privado) e posts de fórum
  if ((m = /^\/channels\/(\d+)\/(messages(?:\/\d+)?|threads)$/.exec(route))) {
    const ch = client.channels.cache.get(m[1]);
    const t = textFn(currentLang({ guildId: ch?.guildId ?? undefined }));
    if (!t) return req;
    const b = structuredClone(body);
    if (m[2] === 'threads') message(b.message, t);
    else message(b, t);
    return { ...req, body: b };
  }
  // registro de comandos: já vem pronto de localizeCommandsFor (lib/guildcommands.js)
  return req;
}

/** Liga a tradução em tudo o que o cliente manda para o Discord. Chamar logo depois de criar o Client. */
export function installI18n(client) {
  const rest = client.rest;
  if (rest.__i18n) return;
  const original = rest.request.bind(rest);
  rest.request = (req) => {
    let out = req;
    try {
      out = localizeRequest(req, client.application?.id ?? client.user?.id ?? '', client);
    } catch (err) {
      console.warn('[aviso] tradução falhou, mandando em pt-BR:', err?.message);
    }
    return original(out);
  };
  rest.__i18n = true;
}
