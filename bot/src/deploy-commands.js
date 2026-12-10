// Registra os comandos no Discord: em cada servidor, no idioma dele (lib/guildcommands.js).
// O bot já faz isso sozinho ao ligar e quando o idioma muda; à mão (manda tudo de novo): npm run deploy
import { pathToFileURL } from 'node:url';
import { REST, Routes } from 'discord.js';
import { config } from './config.js';
import { log } from './lib/logger.js';
import { syncAll, clearGlobalCommands } from './lib/guildcommands.js';

export async function deployCommands() {
  if (!config.token || !config.clientId) throw new Error('Defina DISCORD_TOKEN e DISCORD_CLIENT_ID no .env');
  const rest = new REST().setToken(config.token);
  const guilds = await rest.get(Routes.userGuilds());
  const { changed, failed } = await syncAll(rest, config.clientId, guilds.map((g) => g.id), { force: true });
  log.info(`Comandos registrados em ${changed} de ${guilds.length} servidores, cada um no seu idioma.`);
  if (!failed.length) {
    const removed = await clearGlobalCommands(rest, config.clientId);
    if (removed) log.info(`${removed} comandos globais antigos apagados.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  deployCommands().catch((err) => {
    log.error(err);
    process.exit(1);
  });
}
