// Rotas da página "Mensagens e embeds" (mensagens V2 criadas no painel).
// O mesmo código serve o bot de verdade e a demonstração: a demonstração troca só o envio (ops).
import { PermissionFlagsBits } from 'discord.js';
import {
  listMessages, messageById, saveMessage, deleteMessage, buildMessage, sendMessage, updateCopies, deleteCopy, logSend, MessageError, MAX_MESSAGES,
} from '../modules/messages.js';

const notFound = () => new MessageError('Essa mensagem não existe mais. Recarregue a página.', 404);

/** Canal de texto onde o bot consegue mandar mensagem. */
function sendableChannel(guild, id) {
  const ch = guild.channels.cache.get(id);
  if (!ch?.isTextBased?.() || ch.isVoiceBased?.()) throw new MessageError('Escolha um canal de texto para enviar.');
  const me = guild.members.me;
  const perms = me ? ch.permissionsFor(me) : null;
  if (perms && !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) throw new MessageError(`Não tenho permissão para mandar mensagens em #${ch.name}.`);
  return ch;
}

const real = {
  async send(req, m, channelId) {
    const ch = sendableChannel(req.guild, channelId);
    try {
      await sendMessage(req.guild, m, ch);
    } catch (e) {
      if (e instanceof MessageError) throw e;
      throw new MessageError(`O Discord recusou a mensagem: ${e.message}`);
    }
    logSend(req.guild, req.member.user, m, ch);
  },
  update: (req, m) => updateCopies(req.guild, m),
  removeCopy: (req, m, messageId) => deleteCopy(req.guild, m, messageId),
};

/**
 * @param {import('express').Router} r
 * @param {object} [o]
 * @param {(req) => object} [o.guild] servidor (do discord.js, ou de mentira na demonstração)
 * @param {object} [o.ops] send / update / removeCopy (a demonstração finge)
 */
export function messageRoutes(r, { guild = (req) => req.guild, ops = real } = {}) {
  const withInfo = (g, m) => ({
    ...m,
    sent: (m.sent ?? []).map((s) => ({ ...s, channelName: g.channels?.cache?.get(s.channelId)?.name ?? null, url: `https://discord.com/channels/${g.id}/${s.channelId}/${s.messageId}` })),
  });
  const find = (req) => {
    const m = messageById(guild(req).id, req.params.id);
    if (!m) throw notFound();
    return m;
  };

  r.get('/:guildId/messages', (req, res) => {
    const g = guild(req);
    res.json({ messages: listMessages(g.id).map((m) => withInfo(g, m)), max: MAX_MESSAGES });
  });

  // salvar (cria ou troca). Com "atualizar ao salvar" ligado, edita na hora as que já foram enviadas.
  r.post('/:guildId/messages', async (req, res) => {
    const g = guild(req);
    const input = req.body?.message ?? {};
    if (input.id && !messageById(g.id, input.id)) throw notFound();
    const m = saveMessage(g.id, input);
    let updated = null;
    if (m.autoUpdate && m.sent.length) {
      try {
        buildMessage(g, m); // não edita com uma mensagem que o Discord recusaria
        updated = await ops.update(req, m);
      } catch (e) {
        updated = { updated: 0, gone: 0, failed: [e.message] };
      }
    }
    res.json({ message: withInfo(g, messageById(g.id, m.id) ?? m), updated });
  });

  r.delete('/:guildId/messages/:id', (req, res) => {
    deleteMessage(guild(req).id, req.params.id);
    res.json({ ok: true });
  });

  r.post('/:guildId/messages/:id/send', async (req, res) => {
    const g = guild(req);
    const m = find(req);
    const channelId = req.body?.channelId ?? m.channelId;
    if (!channelId) throw new MessageError('Escolha o canal antes de enviar.');
    buildMessage(g, m); // erros de montagem (vazia, longa demais…) antes de tentar
    await ops.send(req, m, channelId);
    res.json({ message: withInfo(g, messageById(g.id, m.id)) });
  });

  r.post('/:guildId/messages/:id/update', async (req, res) => {
    const g = guild(req);
    const m = find(req);
    buildMessage(g, m);
    const out = await ops.update(req, m);
    res.json({ ...out, message: withInfo(g, messageById(g.id, m.id)) });
  });

  r.delete('/:guildId/messages/:id/copies/:messageId', async (req, res) => {
    const g = guild(req);
    const m = find(req);
    await ops.removeCopy(req, m, req.params.messageId);
    res.json({ message: withInfo(g, messageById(g.id, m.id)) });
  });
}
