// Registro central dos comandos (preenchido por commands/index.js).
export const commands = new Map();

import { PermissionsBitField } from 'discord.js';
import { E } from './emojis.js';
import { hasFeature } from './features.js';

// emoji lido na hora (getter): usa o emoji próprio do Baicon quando já carregou
const cat = (id, name, emojiKey, description) => ({ id, name, description, get emoji() { return E[emojiKey]; } });
export const CATEGORIES = [
  cat('aparencia', 'Aparência', 'palette', 'Personalize o perfil do bot neste servidor (avatar, banner, nome e bio).'),
  cat('economia', 'Economia', 'coin', 'Moedas, banco, empregos, loja de cargos e ranking.'),
  cat('familia', 'Família', 'family', 'Monte sua família no servidor: convide, aceite o convite e veja quem faz parte.'),
  cat('primeiradama', 'Primeira Dama', 'crown', 'Painel de Primeira Dama para cargos autorizados.'),
  cat('informativo', 'Informativo', 'info', 'Estatísticas e informações sobre o servidor, usuários e o bot.'),
  cat('moderacao', 'Moderação', 'ban', 'Potencialize a moderação do seu servidor.'),
  cat('protecao', 'Proteção', 'shield', 'Anti-raid, anti-nuke, captcha, lockdown, quarentena e AutoMod nativo.'),
  cat('social', 'Social', 'profile', 'Perfil, reputação, tellonym, influencers, Instagram e stories.'),
  cat('staff', 'Staff', 'register', 'Registro, recrutamento, migração, verificação, movimentação e ranking.'),
  cat('ticket', 'Ticket', 'support', 'Atendimento: painel, formulário, canal privado, transcrição e avaliação.'),
  cat('utilitarios', 'Utilitários', 'settings', 'Anúncios, limpeza, parcerias, enquetes e mais.'),
  cat('vip', 'Vip', 'vip', 'Tag pessoal e canal de voz VIP.'),
  cat('fivem', 'FiveM', 'gamepad', 'Facção de RP: farm com metas, baú, bate-ponto, alistamento, advertências, ações, encomendas e status da cidade.'),
  cat('contexto', 'Menu de contexto', 'link', 'Ações com o botão direito em usuários e mensagens.'),
];

export const categoryById = (id) => CATEGORIES.find((c) => c.id === id);

/** Comando de recurso extra (ownerFeature) só existe nos servidores onde o dono do bot liberou. */
export const visibleIn = (c, guildId) => !c.ownerFeature || (!!guildId && hasFeature(guildId, c.ownerFeature));

/** Comandos de barra. Com `guildId`, só os que existem naquele servidor; `all` traz todos. */
export function slashCommands(guildId = null, { all = false } = {}) {
  return [...commands.values()].filter((c) => c.category !== 'contexto' && (all || visibleIn(c, guildId)));
}

/** Lista pública (página de comandos do site; com `guildId`, a do painel daquele servidor). */
export function publicCommandList(guildId = null) {
  return [...commands.values()]
    .filter((c) => c.level !== 'owner') // comandos de desenvolvedor não aparecem no site nem no painel
    .filter((c) => visibleIn(c, guildId))
    .map((c) => ({
      name: c.data.name,
      description: c.data.description || c.description || '',
      category: c.category,
      usage: c.usage ?? [],
      level: c.level ?? 'everyone',
      perm: c.perm != null ? (new PermissionsBitField(c.perm).toArray()[0] ?? null) : null, // permissão do Discord que também libera (nível mod)
      isNew: !!c.isNew,
      context: c.category === 'contexto',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
