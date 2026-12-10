import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { log } from '../lib/logger.js';
import { authRouter, requireAuth } from './auth.js';
import { publicRouter } from './public.js';
import { guildRouter } from './guilds.js';
import { demoRouter, isDemo } from './demo.js';
import { adminRouter } from './admin.js';
import { demoAdminRouter } from './demoAdmin.js';
import { payHookRouter } from './pay.js';
import { draftRouter } from './draft.js';
import { cityServerRouter } from './rpcity.js';
import { langFromCountry, langFromAccept } from '../../../i18n/core.js';

export function startApi(client) {
  const app = express();
  app.disable('x-powered-by');
  // Atrás do Cloudflare Tunnel as requisições chegam pelo cloudflared local: confia no
  // X-Forwarded-For vindo do loopback para obter o IP real (usado no limite de logins).
  app.set('trust proxy', 'loopback');
  app.use(
    express.json({
      limit: '12mb',
      // avisos de pagamento: guarda o corpo cru para conferir a assinatura (SyncPay assina os bytes exatos)
      verify: (req, res, buf) => {
        if (req.originalUrl.startsWith('/api/pay/')) req.rawBody = buf;
      },
    }),
  );

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
    });
    next();
  });

  // avisos de pagamento (SyncPay e Mercado Pago): vêm do servidor deles, sem o cabeçalho do painel
  // (SyncPay: assinatura conferida; Mercado Pago: o bot confere tudo na API deles)
  app.use('/api/pay', payHookRouter());
  // Cidade RP: o servidor FiveM (recurso baicon) fala com o bot usando a chave da cidade, sem o cabeçalho do painel
  app.use('/api/city', cityServerRouter(client));

  // Proteção CSRF: toda requisição que altera dados precisa do cabeçalho enviado pela dashboard
  // (um formulário de outro site não consegue enviar cabeçalhos personalizados).
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('x-requested-with') !== 'dashboard')
      return res.status(403).json({ error: 'Requisição bloqueada (CSRF).' });
    next();
  });

  // Idioma do site pelo país do IP. No site publicado quem responde é a Pages Function (na borda, mais
  // rápido); esta rota vale quando o painel é aberto direto no bot (localhost, demonstração).
  app.get('/api/lang', (req, res) => {
    const country = req.get('x-country') ?? req.get('cf-ipcountry') ?? '';
    res.set('Cache-Control', 'private, no-store');
    res.json({ country, lang: langFromCountry(country) ?? langFromAccept(req.get('accept-language')) ?? 'pt-BR' });
  });
  app.use('/api/public', publicRouter(client));
  app.use('/api/draft', draftRouter()); // draft de LoL: aberto pelo link, sem login
  app.use('/api/auth', authRouter(client));
  if (isDemo) {
    log.warn('Modo demonstração ativo: dashboard aberta sem login, com um servidor fictício.');
    app.use('/api/guilds', requireAuth, demoRouter());
  } else app.use('/api/guilds', requireAuth, guildRouter(client));
  // painel do dono do bot (servidores, donos, planos, bloqueios)
  app.use('/api/admin', requireAuth, isDemo ? demoAdminRouter() : adminRouter(client));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  if (fs.existsSync(path.join(config.dashboardDist, 'index.html'))) {
    app.use(express.static(config.dashboardDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(config.dashboardDist, 'index.html')) : next()));
  } else {
    app.get('/', (req, res) =>
      res.type('text').send('Dashboard ainda não compilada. Em desenvolvimento use "npm run dev" e abra http://localhost:5173 — ou rode "npm run build".'),
    );
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    log.error('API:', err);
    res.status(err.status ?? 500).json({ error: err.expose ? err.message : 'Erro interno no servidor.' });
  });

  app.listen(config.port, config.host, () =>
    log.info(`API + dashboard em http://localhost:${config.port}${config.dashboardUrl.startsWith('https://') ? ` • público em ${config.dashboardUrl}` : ''}`),
  );
  return app;
}
