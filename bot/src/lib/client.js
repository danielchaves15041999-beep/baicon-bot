// Referência ao client do Discord para módulos que só recebem IDs (ex.: contagem de call).
let ref = null;

export const setClient = (client) => {
  ref = client;
};

export const getClient = () => ref;

/** Membro que já está no cache (sem chamar a API). */
export const cachedMember = (guildId, userId) => ref?.guilds.cache.get(guildId)?.members.cache.get(userId) ?? null;
