import { commands, visibleIn } from '../lib/registry.js';
import draft from './draft.js';
import informativo from './informativo.js';
import moderacao from './moderacao.js';
import economia from './economia.js';
import social from './social.js';
import staff from './staff.js';
import utilitarios from './utilitarios.js';
import vip from './vip.js';
import familia from './familia.js';
import ticket from './ticket.js';
import instagram from './instagram.js';
import primeiradama from './primeiradama.js';
import aparencia from './aparencia.js';
import contexto from './contexto.js';
import protecao from './protecao.js';
import fivem from './fivem.js';
import cidade from './cidade.js';
import { cleanButtons } from '../modules/autoclean.js';
import { welcomeButtonsHandler } from '../modules/welcome.js';
import { messageButtonsHandler } from '../modules/messages.js';

/** prefixo do custom_id → comando (botões, selects e modais) */
export const handlers = new Map();

const all = [...informativo, ...moderacao, ...protecao, ...economia, ...social, ...instagram, ...staff, ...utilitarios, ...vip, ...familia, ...ticket, ...primeiradama, ...fivem, ...cidade, ...draft, ...aparencia, ...contexto];

for (const cmd of all) {
  const name = cmd.data.name;
  if (commands.has(name)) throw new Error(`Comando duplicado: ${name}`);
  commands.set(name, cmd);
  handlers.set(cmd.prefix ?? name, cmd);
}
// botões que não são de um comando: aviso da limpeza automática (Limpar agora / Apagar minhas mensagens)
handlers.set('limpeza', cleanButtons);
// botão "Dar boas-vindas" da mensagem de entrada
handlers.set('boasvindas', welcomeButtonsHandler);
// botões e menus das mensagens criadas no painel (Mensagens e embeds)
if (handlers.has('embed')) throw new Error('Prefixo "embed" já usado por um comando');
handlers.set('embed', messageButtonsHandler);
export { commands };

/** JSON para registrar no Discord. Com `guildId`, só os comandos que existem naquele servidor. */
export function commandPayload(guildId = undefined) {
  return [...commands.values()].filter((c) => guildId === undefined || visibleIn(c, guildId)).map((c) => {
    const json = c.data.toJSON();
    // instalável apenas em servidores (contexts: GUILD)
    json.contexts = [0];
    json.integration_types = [0];
    return json;
  });
}
