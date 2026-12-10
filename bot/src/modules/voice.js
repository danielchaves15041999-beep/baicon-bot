// Contabiliza tempo em call (usado por /tempo, /perfil, /rank e pontos de movimentação).
// O bônus % da call (Staff → Bônus) multiplica o tempo: 200% = 1h em call conta 2h.
import { updateMember } from '../db/database.js';
import { addBoosted, boostFor } from '../lib/staff.js';

const sessions = new Map(); // "guildId:userId" → início da contagem

const keyOf = (guildId, userId) => `${guildId}:${userId}`;

export function isCounting(state) {
  if (!state?.channelId || state.member?.user?.bot) return false;
  if (state.channelId === state.guild.afkChannelId) return false;
  if (state.selfDeaf || state.serverDeaf) return false;
  return true;
}

function flushKey(key, keep) {
  const start = sessions.get(key);
  if (!start) return;
  const secs = Math.floor((Date.now() - start) / 1000);
  const [guildId, userId] = key.split(':');
  if (secs > 0) {
    const pct = boostFor(guildId, userId, 'call');
    updateMember(guildId, userId, (m) => {
      addBoosted(m, 'voiceSeconds', secs, pct);
    });
  }
  if (keep) sessions.set(key, Date.now());
  else sessions.delete(key);
}

export function handleVoiceUpdate(oldState, newState) {
  const key = keyOf(newState.guild.id, newState.id);
  const was = sessions.has(key);
  const now = isCounting(newState);
  if (was && !now) flushKey(key, false);
  else if (!was && now) sessions.set(key, Date.now());
}

export function liveVoiceSeconds(guildId, userId) {
  const start = sessions.get(keyOf(guildId, userId));
  return start ? Math.max(0, Math.floor(((Date.now() - start) / 1000) * (boostFor(guildId, userId, 'call') / 100))) : 0;
}

export function flushAllVoice() {
  for (const key of [...sessions.keys()]) flushKey(key, true);
}

export function initVoice(client) {
  for (const guild of client.guilds.cache.values()) {
    for (const state of guild.voiceStates.cache.values()) {
      if (isCounting(state)) sessions.set(keyOf(guild.id, state.id), Date.now());
    }
  }
  setInterval(flushAllVoice, 5 * 60_000).unref();
}
