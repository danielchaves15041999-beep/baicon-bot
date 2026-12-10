// Pages Function: tudo em /api/* vai para o Worker privado "baicon-api" (service binding),
// que alcança o bot pelo túnel. Para o navegador é um site só (cookies e login funcionam).
// /api/lang responde aqui mesmo: o idioma do site pelo país do IP (o Cloudflare já sabe o país).
import { langFromCountry, langFromAccept } from '../../../../i18n/core.js';

export const onRequest = ({ request, env }) => {
  const url = new URL(request.url);
  if (url.pathname === '/api/lang') {
    const country = request.cf?.country ?? request.headers.get('cf-ipcountry') ?? '';
    const lang = langFromCountry(country) ?? langFromAccept(request.headers.get('accept-language')) ?? 'pt-BR';
    return Response.json({ country, lang }, { headers: { 'cache-control': 'private, no-store' } });
  }
  return env.API.fetch(request);
};
