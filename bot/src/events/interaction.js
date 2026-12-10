import { commands, handlers } from '../commands/index.js';
import { checkCommandAccess } from '../lib/access.js';
import { getGuildConfig, trackCommand } from '../db/database.js';
import { failure, forEdit } from '../lib/ui.js';
import { log } from '../lib/logger.js';
import { emojiContext, withSystem } from '../lib/emojis.js';
import { systemOfCommand } from '../lib/systems.js';
import { commandBlock } from '../lib/plans.js';
import { hasFeature } from '../lib/features.js';

function moduleDisabled(guildId, modulePath) {
  if (!guildId || !modulePath) return false;
  let node = getGuildConfig(guildId);
  for (const key of modulePath.split('.')) node = node?.[key];
  return node?.enabled === false;
}

export function onInteraction(interaction) {
  // tudo que roda dentro desta interação sabe qual é o servidor (emojis dos botões personalizados)
  // e o idioma do Discord da pessoa (respostas que só ela vê, se o servidor deixar)
  const store = { guildId: interaction.guildId, locale: interaction.locale, ephemeralMsg: !!interaction.message?.flags?.has?.(64) };
  return emojiContext.run(store, () => handleInteraction(interaction));
}

async function handleInteraction(interaction) {
  try {
    if (interaction.isAutocomplete()) {
      const cmd = commands.get(interaction.commandName);
      if (cmd?.autocomplete) await cmd.autocomplete(interaction);
      return;
    }

    if (interaction.isChatInputCommand() || interaction.isContextMenuCommand()) {
      const cmd = commands.get(interaction.commandName);
      if (!cmd) return;
      if (cmd.ownerFeature && !hasFeature(interaction.guildId, cmd.ownerFeature))
        return interaction.reply(failure('Este recurso não está liberado neste servidor.'));
      const denied = checkCommandAccess(interaction, cmd);
      if (denied) return interaction.reply(failure(denied));
      if (moduleDisabled(interaction.guildId, cmd.module)) return interaction.reply(failure('Este módulo está desativado neste servidor (dashboard).'));
      const notInPlan = commandBlock(interaction.guildId, cmd);
      if (notInPlan) return interaction.reply(failure(notInPlan));
      trackCommand(interaction.guildId, interaction.commandName);
      // as mensagens do comando usam a cor do sistema dele (painel → Cores)
      await withSystem(systemOfCommand(cmd), () => cmd.execute(interaction));
      return;
    }

    if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
      const [prefix, action, ...args] = interaction.customId.split(':');
      const cmd = handlers.get(prefix);
      if (!cmd) return;
      if (cmd.ownerFeature && !hasFeature(interaction.guildId, cmd.ownerFeature))
        return interaction.reply(failure('Este recurso não está liberado neste servidor.'));
      if (interaction.guildId && getGuildConfig(interaction.guildId).commands.disabled.includes(cmd.data.name))
        return interaction.reply(failure('Este comando foi desativado neste servidor.'));
      const notInPlan = commandBlock(interaction.guildId, cmd);
      if (notInPlan) return interaction.reply(failure(notInPlan));
      const fn = interaction.isModalSubmit() ? cmd.modal : cmd.component;
      if (fn) await withSystem(systemOfCommand(cmd), () => fn.call(cmd, interaction, action, args));
    }
  } catch (err) {
    log.error(`Interação ${interaction.commandName ?? interaction.customId}:`, err);
    if (interaction.isAutocomplete()) return;
    const payload = failure('Algo deu errado ao executar isso. Tente novamente em instantes.');
    try {
      if (interaction.deferred) await interaction.editReply(forEdit(payload));
      else if (interaction.replied) await interaction.followUp(payload);
      else await interaction.reply(payload);
    } catch {
      /* ignore */
    }
  }
}
