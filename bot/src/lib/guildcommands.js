// Comandos registrados em cada servidor, no idioma do servidor (painel → Visão geral → Idioma do bot).
// Comando global não tem como mudar de idioma por servidor, por isso cada servidor recebe a sua lista:
// o nome de verdade continua em pt-BR (é o que chega para o bot), e o Discord mostra o nome e a
// descrição traduzidos (lib/i18n.js → localizeCommandsFor).
//
// • ao ligar: registra nos servidores onde a lista mudou e apaga os comandos globais antigos;
// • ao entrar num servidor: registra nele;
// • quando o idioma do servidor muda (painel ou idioma do site do dono): registra de novo nele.
import { createHash } from 'node:crypto';
import { Routes } from 'discord.js';
import { commandPayload } from '../commands/index.js';
import { localizeCommandsFor, guildLang, langEvents } from './i18n.js';
import { getGuildConfig, getState, setState } from '../db/database.js';
import { log } from './logger.js';
import { featureEvents } from './features.js';

const STATE = 'commandsSig'; // assinatura da última lista registrada no servidor
const RETRY = 10 * 60_000;

/** Lista de comandos (formato da API) no idioma do servidor. */
export function guildCommandBody(guildId) {
  const l = getGuildConfig(guildId).language ?? {};
  return localizeCommandsFor(commandPayload(guildId), { lang: guildLang(guildId), perUser: !!l.perUser });
}

const sigOf = (body) => createHash('sha1').update(JSON.stringify(body)).digest('hex');

/** Registra os comandos num servidor. Sem `force`, só manda se mudou desde a última vez. */
export async function syncGuildCommands(rest, appId, guildId, { force = false } = {}) {
  const body = guildCommandBody(guildId);
  const sig = sigOf(body);
  if (!force && getState(guildId, STATE) === sig) return false;
  await rest.put(Routes.applicationGuildCommands(appId, guildId), { body });
  setState(guildId, STATE, sig);
  return true;
}

/** Apaga os comandos globais (de quando eram registrados para o Discord todo). */
export async function clearGlobalCommands(rest, appId) {
  const list = await rest.get(Routes.applicationCommands(appId));
  if (!Array.isArray(list) || !list.length) return 0;
  await rest.put(Routes.applicationCommands(appId), { body: [] });
  return list.length;
}

/** Registra em todos os servidores da lista (um de cada vez). Devolve { changed, failed }. */
export async function syncAll(rest, appId, guildIds, { force = false } = {}) {
  let changed = 0;
  const failed = [];
  for (const id of guildIds) {
    try {
      if (await syncGuildCommands(rest, appId, id, { force })) changed++;
    } catch (err) {
      failed.push(id);
      log.warn(`[comandos] não deu para registrar no servidor ${id}: ${err.message}`);
    }
  }
  return { changed, failed };
}

// ── Com o bot ligado ────────────────────────────────────────────────
let started = false;
let globalCleared = false;
const timers = new Map();
const failing = new Set(); // servidores que ainda não receberam a lista deles

// só apaga os globais quando todos os servidores já têm os seus (senão alguém ficaria sem comando)
async function clearGlobalWhenReady(client) {
  if (globalCleared || failing.size) return;
  globalCleared = true;
  const removed = await clearGlobalCommands(client.rest, client.application.id).catch((err) => {
    globalCleared = false;
    log.warn(`[comandos] não deu para apagar os comandos globais: ${err.message}`);
    return 0;
  });
  if (removed) log.info(`[comandos] ${removed} comandos globais antigos apagados.`);
}

function schedule(client, guildId, delay = 2000, force = false) {
  clearTimeout(timers.get(guildId));
  timers.set(
    guildId,
    setTimeout(() => {
      timers.delete(guildId);
      if (!client.guilds.cache.has(guildId)) return failing.delete(guildId);
      syncGuildCommands(client.rest, client.application.id, guildId, { force })
        .then((done) => {
          if (done) log.info(`[comandos] atualizados no servidor ${guildId} (${guildLang(guildId)}).`);
          failing.delete(guildId);
          return clearGlobalWhenReady(client);
        })
        .catch((err) => {
          failing.add(guildId);
          log.warn(`[comandos] falhou no servidor ${guildId}: ${err.message} (tento de novo em 10 min)`);
          schedule(client, guildId, RETRY, force);
        });
    }, delay),
  );
}

/** Ao entrar num servidor novo (o Discord pode ter guardado comandos antigos: manda sempre). */
export const onJoinCommands = (client, guildId) => schedule(client, guildId, 1000, true);

/** Chamar no ClientReady. */
export async function startGuildCommands(client) {
  if (started) return;
  started = true;
  langEvents.on('change', (guildId) => schedule(client, guildId));
  // o dono do bot liberou ou tirou um recurso extra (/draft…): o comando aparece ou some no servidor
  featureEvents.on('change', (guildId) => schedule(client, guildId, 500));
  const appId = client.application.id;
  const ids = [...client.guilds.cache.keys()];
  const { changed, failed } = await syncAll(client.rest, appId, ids);
  for (const id of failed) {
    failing.add(id);
    schedule(client, id, RETRY);
  }
  log.info(`${commandPayload().length} comandos em ${ids.length} servidores (${changed} atualizados agora, cada um no seu idioma).`);
  await clearGlobalWhenReady(client);
}
