// Quem é dono do bot: quem está em OWNER_IDS no .env e o dono da aplicação no portal do Discord
// (ou os membros do time, se a aplicação for de um time). Só essas pessoas abrem o painel /admin.
import { config } from '../config.js';
import { log } from './logger.js';

const appOwners = new Set();

export async function loadBotOwners(client) {
  try {
    const app = await client.application.fetch();
    const owner = app.owner;
    appOwners.clear();
    if (owner?.members) for (const m of owner.members.values()) appOwners.add(m.id);
    else if (owner?.id) appOwners.add(owner.id);
  } catch (err) {
    log.warn('dono do bot', err.message);
  }
}

export const botOwnerIds = () => [...new Set([...config.ownerIds, ...appOwners])];
export const isBotOwner = (id) => !!id && (config.ownerIds.includes(id) || appOwners.has(id));
