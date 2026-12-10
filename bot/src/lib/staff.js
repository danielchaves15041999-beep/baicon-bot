import { getGuildConfig, getMember, updateMember, addStaffAction } from '../db/database.js';
import { num } from './util.js';
import { E, emojiText } from './emojis.js';
import { cachedMember } from './client.js';

// of(nome): o título com o nome da pessoa, como frase inteira (o tradutor precisa dela assim)
const stat = (label, key, of) => ({ label, of, get emoji() { return E[key]; } });
export const STAT_LABELS = {
  messages: stat('Mensagens', 'chat', (n) => `Mensagens de ${n}`),
  voiceSeconds: stat('Tempo em call', 'voice', (n) => `Tempo em call de ${n}`),
  registers: stat('Registros', 'register', (n) => `Registros de ${n}`),
  recruits: stat('Recrutamentos', 'recruit', (n) => `Recrutamentos de ${n}`),
  migrations: stat('Migrações', 'migrate', (n) => `Migrações de ${n}`),
  verifications: stat('Verificações', 'verify', (n) => `Verificações de ${n}`),
  partnerships: stat('Parcerias', 'partner', (n) => `Parcerias de ${n}`),
  bonusPoints: stat('Pontos extras', 'points', (n) => `Pontos extras de ${n}`),
};

/** Pontos de movimentação calculados a partir dos valores configurados na dashboard. */
export function computePoints(guildId, data) {
  const p = getGuildConfig(guildId).staff.movement.points;
  const s = data.stats;
  return Math.round(
    s.messages * p.message +
      Math.floor(s.voiceSeconds / 60) * p.voiceMinute +
      s.registers * p.register +
      s.recruits * p.recruit +
      s.migrations * p.migrate +
      s.verifications * p.verify +
      s.partnerships * p.partnership +
      s.bonusPoints,
  );
}

// ── bônus em % por área (Staff → Bônus da movimentação) ──
export const BOOST_AREAS = { call: 'voiceSeconds', chat: 'messages', recruit: 'recruits', migrate: 'migrations' };

/** % da área para o membro: o valor geral ou o maior entre os cargos dele (100 = normal, 200 = dobro). */
export function boostFor(guildId, userId, area, member = cachedMember(guildId, userId)) {
  const b = getGuildConfig(guildId).staff.movement.boost;
  let pct = Number(b?.[area] ?? 100);
  for (const r of b?.roles ?? []) if (r.roleId && member?.roles?.cache?.has(r.roleId)) pct = Math.max(pct, Number(r[area] ?? 100));
  return Math.max(0, Math.min(1000, Number.isFinite(pct) ? pct : 100));
}

/** Os bônus diferentes de 100% que valem para o membro agora. */
export function activeBoosts(guildId, userId, member) {
  return Object.keys(BOOST_AREAS)
    .map((area) => [area, boostFor(guildId, userId, area, member)])
    .filter(([, pct]) => pct !== 100);
}

/** Soma com o bônus; a fração que sobra fica guardada para a próxima (150% conta 1, 2, 1, 2…). */
export function addBoosted(m, stat, amount, pct) {
  m.boostCarry ??= {};
  const total = (amount * pct) / 100 + (m.boostCarry[stat] ?? 0);
  const whole = Math.floor(total + 1e-9);
  m.boostCarry[stat] = Math.max(0, total - whole);
  m.stats[stat] += whole;
  return whole;
}

const STAT_BY_TYPE = {
  register: 'registers',
  recruit: 'recruits',
  migrate: 'migrations',
  verify: 'verifications',
  partnership: 'partnerships',
};

/** Registra uma ação de staff (contador + histórico). Recrutamento e migração usam o bônus %. */
export function recordStaffAction(guildId, staffId, targetId, type, data = {}) {
  const stat = STAT_BY_TYPE[type];
  const boosted = type === 'recruit' || type === 'migrate';
  updateMember(guildId, staffId, (m) => {
    if (!stat) return;
    if (boosted) addBoosted(m, stat, 1, boostFor(guildId, staffId, type));
    else m.stats[stat] += 1;
  });
  addStaffAction({ guildId, staffId, targetId, type, data });
  return getMember(guildId, staffId).stats[stat] ?? 0;
}

export const money = (guildId, n) => {
  const cfg = getGuildConfig(guildId);
  // o emoji da moeda é o "Moeda" de Emojis → Emojis do bot (lido pelo servidor, mesmo fora do contexto)
  const own = cfg.appearance.buttonEmojis?.coin;
  const icon = own ? emojiText(own, E.coin) : E.coin;
  return `${icon} **${num(n)}** ${cfg.economy.currencyName}`;
};
