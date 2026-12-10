// Sistemas do bot para as cores (painel → Cores): cada comando, botão, painel e aviso automático
// sabe de qual sistema é, e usa a cor que o servidor escolheu para ele.

/** Sistemas com cor própria. `base` = cor padrão quando o servidor não escolheu (senão o destaque). */
export const SYSTEMS = {
  firstLady: { label: 'Primeira dama', base: 'gold' },
  vip: { label: 'VIP' },
  family: { label: 'Família' },
  moderation: { label: 'Moderação' },
  protection: { label: 'Proteção' },
  tickets: { label: 'Tickets' },
  instagram: { label: 'Instagram e influencer', base: 'pink' },
  tellonym: { label: 'Tellonym', base: 'pink' },
  social: { label: 'Perfil e reputação' },
  economy: { label: 'Economia e loja' },
  staff: { label: 'Staff e ranking' },
  welcome: { label: 'Boas-vindas' },
  leave: { label: 'Saída de membro', base: 'danger' },
  fivem: { label: 'FiveM (facção e cidade)' },
};

// comando → sistema (primeiro pelo nome, depois pela categoria)
const BY_NAME = { instagram: 'instagram', influencer: 'instagram', tellonym: 'tellonym', pd: 'firstLady', clear: 'moderation', cl: null, boasvindas: 'welcome' };
const BY_CATEGORY = {
  primeiradama: 'firstLady', vip: 'vip', familia: 'family', moderacao: 'moderation', protecao: 'protection',
  ticket: 'tickets', economia: 'economy', staff: 'staff', social: 'social', fivem: 'fivem',
};
export const systemOfCommand = (cmd) => {
  if (!cmd) return null;
  const name = cmd.data?.name;
  if (name && name in BY_NAME) return BY_NAME[name];
  return BY_CATEGORY[cmd.category] ?? null;
};

// rota da API do painel (caminho depois de /guilds/:id) → sistema (painéis publicados pelo site)
const BY_ROUTE = {
  shop: 'economy', ranking: 'staff', staff: 'staff', tickets: 'tickets', instagram: 'instagram', welcome: 'welcome',
  protection: 'protection', vips: 'vip', families: 'family', tellonym: 'tellonym', fivem: 'fivem', autoclean: 'moderation',
};
const BY_SECTION = { autoclean: 'moderation', economy: 'economy', tickets: 'tickets', staff: 'staff', vip: 'vip', family: 'family', firstLady: 'firstLady', instagram: 'instagram', welcome: 'welcome', protection: 'protection', moderation: 'moderation', fivem: 'fivem' };
export const systemOfPath = (path) => {
  const [, first = '', second = ''] = String(path).split('/');
  if (first === 'config') return BY_SECTION[second] ?? null;
  return BY_ROUTE[first] ?? null;
};

// avisos agendados → sistema
const BY_TIMER = {
  unmute: 'moderation', unmutecall: 'moderation', 'vip-expire': 'vip', 'vip-warn': 'vip', 'shop-expire': 'economy',
  'absence-end': 'staff', 'story-expire': 'instagram', 'raid-end': 'protection', 'lockdown-end': 'protection', 'captcha-timeout': 'protection',
};
export const systemOfTimer = (type) => BY_TIMER[type] ?? null;
