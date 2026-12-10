import { Router } from 'express';
import { config, inviteUrl } from '../config.js';
import { publicCommandList, CATEGORIES } from '../lib/registry.js';
import { totalCommandUsage } from '../db/database.js';
import { defaultPlan, publicPlan, publicPlans, requiresPlan, listPlans } from '../lib/plans.js';
import { buyInfo, shopReady } from '../lib/payments.js';

export function publicRouter(client) {
  const r = Router();

  r.get('/info', (req, res) => {
    const pub = publicPlans();
    res.json({
      name: config.botName,
      avatar: client.user?.displayAvatarURL({ size: 256 }) ?? null,
      online: client.isReady(),
      guilds: client.guilds.cache.size,
      users: client.guilds.cache.reduce((a, g) => a + (g.memberCount || 0), 0),
      commandsRun: totalCommandUsage(),
      commands: publicCommandList().filter((c) => !c.context).length, // comandos de barra (sem os de menu de contexto)
      uptime: client.uptime ?? 0,
      // sem plano grátis o convite direto some do site: primeiro ativa a chave em /servidores, depois adiciona o bot
      invite: config.clientId && !requiresPlan() ? inviteUrl() : null,
      support: config.supportUrl,
      version: config.version,
      // plano padrão (o que todo servidor ganha). Padrão desligado = não tem plano grátis: mostra o plano em destaque.
      plan: defaultPlan().active !== false ? publicPlan(defaultPlan()) : (pub.plans.find((p) => p.highlight) ?? pub.plans[0] ?? null),
      noFree: defaultPlan().active === false,
      plansCount: pub.plans.length,
      shop: shopReady(), // dá para comprar plano pelo site (Pix / cartão)
    });
  });

  // planos que aparecem no site (página Planos)
  r.get('/plans', (req, res) => {
    const pub = publicPlans();
    const all = new Map(listPlans().map((p) => [p.id, p]));
    res.json({ ...pub, plans: pub.plans.map((p) => ({ ...p, buy: buyInfo(all.get(p.id)) })) });
  });

  r.get('/commands', (req, res) => {
    res.json({ categories: CATEGORIES, commands: publicCommandList() });
  });

  return r;
}
