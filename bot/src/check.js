// Verificação rápida sem conectar ao Discord: carrega todos os módulos e valida os comandos.
// Uso: npm run check -w bot
import { commandPayload, commands } from './commands/index.js';
import { CATEGORIES } from './lib/registry.js';
import './api/server.js';
import './events/index.js';

const payload = commandPayload();
const slash = payload.filter((c) => !c.type || c.type === 1);
const ctx = payload.filter((c) => c.type === 2 || c.type === 3);
const problems = [];

for (const c of slash) {
  if (!/^[\p{Ll}\p{N}_-]{1,32}$/u.test(c.name)) problems.push(`nome inválido: ${c.name}`);
  if (!c.description || c.description.length > 100) problems.push(`descrição inválida em /${c.name} (${c.description?.length})`);
  for (const o of c.options ?? []) if (o.description?.length > 100) problems.push(`opção longa em /${c.name}.${o.name}`);
}
if (slash.length > 100) problems.push(`mais de 100 comandos de barra (${slash.length})`);
if (ctx.filter((c) => c.type === 2).length > 15 || ctx.filter((c) => c.type === 3).length > 15) problems.push('mais de 15 menus de contexto por tipo');
for (const cmd of commands.values()) if (!CATEGORIES.some((cat) => cat.id === cmd.category)) problems.push(`categoria desconhecida em ${cmd.data.name}`);

const byCat = Object.fromEntries(CATEGORIES.map((c) => [c.name, [...commands.values()].filter((x) => x.category === c.id).length]));
console.log(`✔ ${slash.length} comandos de barra + ${ctx.length} menus de contexto`);
console.table(byCat);
if (problems.length) {
  console.error('✖ Problemas encontrados:\n' + problems.map((p) => ' - ' + p).join('\n'));
  process.exit(1);
}
console.log('✔ Tudo certo.');
process.exit(0);
