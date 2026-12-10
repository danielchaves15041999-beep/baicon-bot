// Fila de anúncios por DM — um envio por vez, com intervalo configurável e progresso salvo.
import { nextQueuedAnnouncement, updateAnnouncement, getAnnouncement, getGuildConfig } from '../db/database.js';
import { container, text, sep, v2, hexToInt } from '../lib/ui.js';
import { log } from '../lib/logger.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;

async function runAnnouncement(client, a) {
  const guild = client.guilds.cache.get(a.guild_id);
  if (!guild) return updateAnnouncement(a.id, { status: 'failed', finished_at: Date.now() });
  await guild.members.fetch().catch(() => null);
  const role = guild.roles.cache.get(a.role_id);
  if (!role) return updateAnnouncement(a.id, { status: 'failed', finished_at: Date.now() });
  const targets = [...role.members.values()].filter((m) => !m.user.bot).sort((x, y) => (x.id < y.id ? -1 : 1));
  let sent = a.sent;
  let failed = a.failed;
  updateAnnouncement(a.id, { status: 'running', total: targets.length });

  const cfg = getGuildConfig(guild.id);
  const payload = v2([
    container(
      [
        a.title ? text(`## 📣 ${a.title}`) : null,
        text(a.content),
        sep(),
        text(`-# Enviado por **${guild.name}** • você recebeu porque tem o cargo **${role.name}**`),
      ],
      { accent: hexToInt(cfg.appearance.accentColor) },
    ),
  ]);

  for (const member of targets.slice(sent + failed)) {
    const current = getAnnouncement(a.id);
    if (current?.status === 'cancelled') return;
    try {
      await member.send(payload);
      sent++;
    } catch {
      failed++;
    }
    updateAnnouncement(a.id, { sent, failed });
    await sleep(Math.max(1, getGuildConfig(guild.id).announcements.delaySeconds) * 1000);
  }
  updateAnnouncement(a.id, { status: 'done', finished_at: Date.now() });
}

export function startAnnouncements(client) {
  setInterval(async () => {
    if (running) return;
    const next = nextQueuedAnnouncement();
    if (!next) return;
    running = true;
    try {
      await runAnnouncement(client, next);
    } catch (err) {
      log.error('anúncio', err);
      updateAnnouncement(next.id, { status: 'failed', finished_at: Date.now() });
    } finally {
      running = false;
    }
  }, 5000).unref();
}
