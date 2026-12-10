import { Client, GatewayIntentBits, Partials } from 'discord.js';
import { config } from './config.js';
import { registerEvents } from './events/index.js';
import { registerRawCapture } from './lib/ui.js';
import { startApi } from './api/server.js';
import { flushAllVoice } from './modules/voice.js';
import { commands } from './commands/index.js';
import { log } from './lib/logger.js';
import { installI18n } from './lib/i18n.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers, // privilegiado — ative em "Bot > Privileged Gateway Intents"
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // privilegiado — necessário para proteção automática e logs
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildExpressions, // mantém a lista de emojis do servidor atualizada (seletor de emoji)
  ],
  // Message: avisa quando apagam uma mensagem fora do cache (posts antigos do Instagram)
  partials: [Partials.GuildMember, Partials.Message],
});

installI18n(client); // traduz o que sai para o Discord conforme o idioma do servidor
registerRawCapture(client);
registerEvents(client);

// A API/dashboard sobe mesmo sem token, para você conseguir ver o site enquanto configura.
startApi(client);

process.on('unhandledRejection', (err) => log.error('unhandledRejection', err));
const shutdown = () => {
  flushAllVoice();
  client.destroy().finally(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

log.info(`${commands.size} comandos carregados.`);

if (!config.token) {
  log.warn('DISCORD_TOKEN não definido no .env — o bot não vai conectar (a dashboard continua disponível).');
} else {
  // os comandos são registrados servidor por servidor quando o bot conecta (lib/guildcommands.js)
  client.login(config.token).catch((err) => log.error('Falha no login:', err.message));
}
