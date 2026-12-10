// Redes sociais de cada membro (Instagram, TikTok…): aparecem no /perfil, no perfil do Instagram e nos posts.
import { button, modal, label, textInput } from './ui.js';

export const SOCIALS = {
  instagram: { name: 'Instagram', emoji: '📸', brand: 'bc:instagram', url: (h) => `https://instagram.com/${h}` },
  tiktok: { name: 'TikTok', emoji: '🎵', brand: 'bc:tiktok', url: (h) => `https://tiktok.com/@${h}` },
  x: { name: 'X / Twitter', emoji: '🐦', brand: 'bc:xtwitter', url: (h) => `https://x.com/${h}` },
  youtube: { name: 'YouTube', emoji: '▶️', brand: 'bc:youtube', url: (h) => `https://youtube.com/@${h}` },
  twitch: { name: 'Twitch', emoji: '🎮', brand: 'bc:twitch', url: (h) => `https://twitch.tv/${h}` },
};

export const cleanHandle = (h) => String(h ?? '').trim().replace(/^@/, '').replace(/^https?:\/\/\S+\/@?/, '').slice(0, 40);

/** [[rede, @]] só das que a pessoa preencheu. */
export const socialEntries = (socials) => Object.entries(socials ?? {}).filter(([k, v]) => v && SOCIALS[k]);

/** Botões de link com o logo de cada rede (no máximo 5, o limite de uma linha). */
export const socialButtons = (socials, max = 5) =>
  socialEntries(socials)
    .slice(0, max)
    .map(([k, v]) => button({ label: SOCIALS[k].name.replace(' / Twitter', ''), emoji: SOCIALS[k].brand, url: SOCIALS[k].url(v) }));

/** Formulário para preencher as redes. */
export const socialsModal = (customId, current = {}) =>
  modal(customId, 'Minhas redes sociais', [
    label('Instagram (@)', textInput({ id: 'instagram', required: false, max: 40, value: current.instagram })),
    label('TikTok (@)', textInput({ id: 'tiktok', required: false, max: 40, value: current.tiktok })),
    label('X / Twitter (@)', textInput({ id: 'x', required: false, max: 40, value: current.x })),
    label('YouTube (@)', textInput({ id: 'youtube', required: false, max: 40, value: current.youtube })),
    label('Twitch', textInput({ id: 'twitch', required: false, max: 40, value: current.twitch })),
  ]);

/** Lê o formulário e devolve o objeto salvo em member.socials. */
export const readSocials = (values) => Object.fromEntries(Object.keys(SOCIALS).map((k) => [k, cleanHandle(values[k]) || null]));
