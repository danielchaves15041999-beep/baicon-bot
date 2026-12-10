// Recursos extras que só o dono do bot libera, servidor por servidor (painel /admin → Servidores).
// Ficam em guild_state, fora da configuração: o dono do servidor não consegue se liberar salvando o painel.
// Recurso não liberado: a página some do painel do servidor e o comando nem aparece no Discord.
import { EventEmitter } from 'node:events';
import { getState, setState } from '../db/database.js';

const KEY = 'owner:features';

export const OWNER_FEATURES = {
  draft: {
    label: 'Draft de LoL',
    description: '/draft sorteia os 10 da call em dois times e abre um draft de League of Legends no site (banimentos, escolhas e série MD1/MD3/MD5).',
  },
  cidade: {
    label: 'Cidade RP (FiveM)',
    description: 'Para donos de cidade: liga o servidor FiveM ao bot (recurso baicon), whitelist com perguntas, quem pode entrar, banimentos, status ao vivo, horas dos jogadores, logs do servidor e cargos que viram grupos no jogo.',
  },
};

/** Avisa quando o dono liga ou desliga um recurso (os comandos do servidor são registrados de novo). */
export const featureEvents = new EventEmitter();

/** { draft: true, … } só com os recursos conhecidos. */
export function ownerFeatures(guildId) {
  const saved = (guildId && getState(guildId, KEY)) || {};
  return Object.fromEntries(Object.keys(OWNER_FEATURES).map((k) => [k, saved[k] === true]));
}

/** Para o painel do dono: [{ id, label, description, on, at, by }]. */
export function featureList(guildId) {
  const saved = (guildId && getState(guildId, KEY)) || {};
  return Object.entries(OWNER_FEATURES).map(([id, f]) => ({ id, ...f, on: saved[id] === true, at: saved[`${id}At`] ?? null, by: saved[`${id}By`] ?? null }));
}

export const hasFeature =(guildId, feature) => !!guildId && ownerFeatures(guildId)[feature] === true;

/** Liga ou desliga um recurso no servidor. Devolve a lista nova. */
export function setFeature(guildId, feature, on, by = null) {
  if (!(feature in OWNER_FEATURES)) throw new Error('Esse recurso não existe.');
  const saved = getState(guildId, KEY) ?? {};
  const next = { ...saved, [feature]: !!on, [`${feature}By`]: by, [`${feature}At`]: Date.now() };
  setState(guildId, KEY, next);
  featureEvents.emit('change', guildId, feature, !!on);
  return ownerFeatures(guildId);
}
