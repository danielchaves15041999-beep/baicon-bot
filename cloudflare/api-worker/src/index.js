// Worker privado: recebe as chamadas /api/* vindas do Pages (baicon.pages.dev) e as
// entrega ao bot nesta máquina pelo Cloudflare Tunnel (Workers VPC) — sem abrir portas.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });

    // o host/porta aqui só definem o cabeçalho Host; o destino real é o serviço VPC (127.0.0.1:3000)
    const target = new URL(url.pathname + url.search, 'http://127.0.0.1:3000');
    const headers = new Headers(request.headers);
    const ip = request.headers.get('cf-connecting-ip');
    if (ip) headers.set('x-forwarded-for', ip);
    headers.set('x-forwarded-proto', 'https');
    headers.set('x-forwarded-host', url.host);

    const init = { method: request.method, headers, redirect: 'manual' };
    if (!['GET', 'HEAD'].includes(request.method)) init.body = request.body;

    try {
      return await env.BOT.fetch(new Request(target, init));
    } catch {
      return Response.json({ error: 'O bot está offline no momento. Tente de novo em instantes.' }, { status: 502 });
    }
  },
};
