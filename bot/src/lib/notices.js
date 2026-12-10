// Avisos de "estado" no chat: servidor trancado (/lockdown), canal trancado (/lock), modo anti-raid,
// modo lento e quarentena. Quando o estado acaba (pelo comando, pelo tempo ou pelo site), o aviso de
// começo é apagado e o aviso de fim fica só alguns segundos — o chat volta a ficar limpo.
// O registro completo continua no canal de logs/alertas.
import { getState, setState, deleteState } from '../db/database.js';
import { scheduleDelete } from '../modules/welcome.js';

export const END_NOTICE_SECONDS = 20;
const KEY = (k) => `notice:${k}`;

/** Chaves dos avisos (uma por estado). */
export const NOTICE = {
  lockdown: 'lockdown',
  raid: 'raid',
  lock: (channelId, roleId) => `lock:${channelId}:${roleId}`,
  slowmode: (channelId) => `slow:${channelId}`,
  quarantine: (userId) => `q:${userId}`,
};

/** Guarda onde ficou o aviso de começo (para apagar quando o estado acabar). */
export function rememberNotice(guildId, key, msg) {
  if (!guildId || !msg?.id || !msg.channelId) return;
  setState(guildId, KEY(key), { ch: msg.channelId, msg: msg.id, at: Date.now() });
}

/** Apaga o aviso de começo guardado. Retorna true se tinha um. */
export async function clearNotice(guild, key) {
  const st = getState(guild.id, KEY(key));
  if (!st) return false;
  deleteState(guild.id, KEY(key));
  await guild.channels?.cache?.get(st.ch)?.messages?.delete(st.msg).catch(() => null);
  return true;
}

/** Aviso de fim: some sozinho depois de alguns segundos (sobrevive a reinício do bot). */
export function fadeNotice(msg, seconds = END_NOTICE_SECONDS) {
  const guildId = msg?.guildId ?? msg?.guild?.id;
  if (!guildId || !msg?.id || !msg.channelId) return null;
  return scheduleDelete(guildId, msg.channelId, msg.id, seconds);
}

/** Mensagem da resposta do comando (depois do reply). */
export const replyMessage = (interaction) => interaction.fetchReply().catch(() => null);
