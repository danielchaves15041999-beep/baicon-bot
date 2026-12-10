// Rotas da página "Atualizações" do painel do dono (bot de verdade e demonstração).
// `ops` faz a parte do Discord: listar servidores/canais/cargos, postar, editar e apagar posts.
import {
  updateSettings, saveUpdateSettings, listUpdates, updateById, saveUpdate, deleteUpdate, lastUpdateError, syncFromFile, UpdateError,
  KINDS, MAX_UPDATES, MAX_ITEMS, MAX_ITEM, MAX_TITLE, MAX_INTRO,
} from '../modules/updates.js';

/**
 * @param {import('express').Router} r
 * @param {object} ops guilds() / channels(id) / roles(id) / post(id) / edit(u) / removeCopy(id, messageId)
 * @param {object} [o]
 * @param {boolean} [o.syncOnRead] lê o updates.json ao abrir a página (demonstração, que não tem "bot ligou")
 */
export function updateRoutes(r, ops, { syncOnRead = false } = {}) {
  const withInfo = (u) => ({
    ...u,
    sent: (u.sent ?? []).map((s) => {
      const ch = ops.channels(s.guildId).find((c) => c.id === s.channelId);
      return { ...s, channelName: ch?.name ?? null, guildName: ops.guilds().find((g) => g.id === s.guildId)?.name ?? null, url: `https://discord.com/channels/${s.guildId}/${s.channelId}/${s.messageId}` };
    }),
  });
  const payload = () => {
    const settings = updateSettings();
    return {
      settings,
      updates: listUpdates().map(withInfo),
      guilds: ops.guilds(),
      channels: settings.guildId ? ops.channels(settings.guildId) : [],
      roles: settings.guildId ? ops.roles(settings.guildId) : [],
      error: lastUpdateError(),
      kinds: KINDS,
      limits: { updates: MAX_UPDATES, items: MAX_ITEMS, item: MAX_ITEM, title: MAX_TITLE, intro: MAX_INTRO },
    };
  };

  r.get('/updates', (req, res) => {
    if (syncOnRead) syncFromFile();
    res.json(payload());
  });

  // canais e cargos de um servidor (ao trocar o servidor no seletor)
  r.get('/updates/guild/:id', (req, res) => {
    if (!ops.guilds().some((g) => g.id === req.params.id)) throw new UpdateError('O bot não está nesse servidor.', 404);
    res.json({ channels: ops.channels(req.params.id), roles: ops.roles(req.params.id) });
  });

  r.put('/updates/settings', (req, res) => {
    const b = req.body ?? {};
    if (b.guildId) {
      if (!ops.guilds().some((g) => g.id === b.guildId)) throw new UpdateError('O bot não está nesse servidor.');
      const ch = b.channelId ? ops.channels(b.guildId).find((c) => c.id === b.channelId) : null;
      if (b.channelId && !ch) throw new UpdateError('Esse canal não existe mais. Escolha outro.');
      if (ch && !ch.canSend) throw new UpdateError(`Não tenho permissão para mandar mensagens em #${ch.name}.`);
      if (b.roleId && b.roleId !== 'everyone' && b.roleId !== 'here' && !ops.roles(b.guildId).some((x) => x.id === b.roleId)) throw new UpdateError('Esse cargo não existe mais.');
    }
    saveUpdateSettings(b);
    res.json(payload());
  });

  // salvar (cria ou edita). Já enviada? O post no Discord é atualizado junto.
  r.post('/updates', async (req, res) => {
    const u = saveUpdate(req.body?.update ?? {});
    let updated = null;
    if (u.sent?.length && req.body?.updateSent !== false) {
      try {
        updated = await ops.edit(u);
      } catch (e) {
        updated = { updated: 0, gone: 0, failed: [e.message] };
      }
    }
    res.json({ ...payload(), saved: u.id, updated });
  });

  r.delete('/updates/:id', (req, res) => {
    deleteUpdate(req.params.id);
    res.json(payload());
  });

  r.post('/updates/:id/send', async (req, res) => {
    if (!updateById(req.params.id)) throw new UpdateError('Essa atualização não existe mais. Recarregue a página.', 404);
    await ops.post(req.params.id);
    res.json(payload());
  });

  r.delete('/updates/:id/copies/:messageId', async (req, res) => {
    await ops.removeCopy(req.params.id, req.params.messageId);
    res.json(payload());
  });
}
