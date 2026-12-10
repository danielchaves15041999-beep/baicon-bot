// pt-BR → pt-PT por regras (vocabulário, acentos e gerúndio). Usado pelo build.mjs para gerar
// i18n/locales/pt-PT.json a partir do catálogo. Casos que as regras erram vão em pt-PT.overrides.json.

const VOCAB = {
  // tela / arquivo / usuário
  'usuário': 'utilizador', 'usuários': 'utilizadores', 'usuária': 'utilizadora', 'usuárias': 'utilizadoras',
  'tela': 'ecrã', 'telas': 'ecrãs',
  'arquivo': 'ficheiro', 'arquivos': 'ficheiros',
  'celular': 'telemóvel', 'celulares': 'telemóveis',
  'aplicativo': 'aplicação', 'aplicativos': 'aplicações',
  'senha': 'palavra-passe', 'senhas': 'palavras-passe',
  'planilha': 'folha de cálculo',
  'câmera': 'câmara', 'câmeras': 'câmaras',
  'equipe': 'equipa', 'equipes': 'equipas',
  'apelido': 'alcunha', 'apelidos': 'alcunhas',
  'configurações': 'definições',
  'esporte': 'desporto', 'esportes': 'desportos',
  'ônibus': 'autocarro',
  'oi': 'olá',
  // salvar → guardar
  'salvar': 'guardar', 'salve': 'guarde', 'salvem': 'guardem', 'salvo': 'guardado', 'salva': 'guardada',
  'salvos': 'guardados', 'salvas': 'guardadas', 'salvou': 'guardou', 'salvei': 'guardei', 'salvamos': 'guardámos',
  'salvá-lo': 'guardá-lo', 'salvá-la': 'guardá-la',
  // registrar / cadastrar → registar
  'registrar': 'registar', 'registre': 'registe', 'registrem': 'registem', 'registrado': 'registado',
  'registrada': 'registada', 'registrados': 'registados', 'registradas': 'registadas', 'registrou': 'registou',
  'registro': 'registo', 'registros': 'registos', 'registra': 'regista', 'registram': 'registam',
  'cadastrar': 'registar', 'cadastre': 'registe', 'cadastrado': 'registado', 'cadastrada': 'registada',
  'cadastrados': 'registados', 'cadastradas': 'registadas', 'cadastrou': 'registou', 'cadastro': 'registo',
  'cadastros': 'registos', 'cadastra': 'regista', 'cadastram': 'registam',
  // excluir / deletar → eliminar
  'excluir': 'eliminar', 'exclua': 'elimine', 'excluído': 'eliminado', 'excluída': 'eliminada',
  'excluídos': 'eliminados', 'excluídas': 'eliminadas', 'excluiu': 'eliminou', 'exclusão': 'eliminação',
  'deletar': 'eliminar', 'deletado': 'eliminado', 'deletada': 'eliminada', 'deletados': 'eliminados', 'deletadas': 'eliminadas',
  // gerenciar → gerir
  'gerenciar': 'gerir', 'gerencie': 'gira', 'gerenciam': 'gerem', 'gerencia': 'gere', 'gerenciado': 'gerido',
  'gerenciada': 'gerida', 'gerenciamento': 'gestão',
  // grafia
  'contato': 'contacto', 'contatos': 'contactos', 'fato': 'facto', 'fatos': 'factos',
  'seção': 'secção', 'seções': 'secções', 'recepção': 'receção', 'aspecto': 'aspeto', 'aspectos': 'aspetos',
  'dezesseis': 'dezasseis', 'dezessete': 'dezassete', 'dezenove': 'dezanove',
  'time': 'equipa', 'times': 'equipas',
};

// trocas que mudam o gênero da palavra (a tela → o ecrã, o aplicativo → a aplicação)
const PHRASES = {
  'a tela muda sozinha': 'o ecrã muda sozinho',
  'a tela': 'o ecrã', 'na tela': 'no ecrã', 'da tela': 'do ecrã', 'pela tela': 'pelo ecrã', 'uma tela': 'um ecrã',
  'esta tela': 'este ecrã', 'nesta tela': 'neste ecrã', 'dessa tela': 'desse ecrã', 'essa tela': 'esse ecrã', 'nessa tela': 'nesse ecrã',
  'o aplicativo': 'a aplicação', 'no aplicativo': 'na aplicação', 'do aplicativo': 'da aplicação', 'pelo aplicativo': 'pela aplicação',
  'um aplicativo': 'uma aplicação',
  // time → equipa (feminino): artigos e possessivos mudam junto
  'do seu time': 'da sua equipa', 'no seu time': 'na sua equipa', 'pelo seu time': 'pela sua equipa', 'ao seu time': 'à sua equipa', 'o seu time': 'a sua equipa', 'seu time': 'sua equipa',
  'do outro time': 'da outra equipa', 'no outro time': 'na outra equipa', 'outro time': 'outra equipa', 'de um time': 'de uma equipa', 'um time': 'uma equipa',
  'no mesmo time': 'na mesma equipa', 'do mesmo time': 'da mesma equipa', 'mesmo time': 'mesma equipa',
  'os dois times': 'as duas equipas', 'dois times': 'duas equipas', 'dos times': 'das equipas', 'nos times': 'nas equipas', 'os times': 'as equipas',
  'no time oposto': 'na equipa oposta', 'do time oposto': 'da equipa oposta', 'o time oposto': 'a equipa oposta',
  'em times opostos': 'em equipas opostas', 'times opostos': 'equipas opostas', 'time oposto': 'equipa oposta', 'times diferentes': 'equipas diferentes',
  'o time': 'a equipa', 'do time': 'da equipa', 'no time': 'na equipa', 'pelo time': 'pela equipa', 'ao time': 'à equipa',
  'a pessoa salva': 'a pessoa guarda', 'quem salva': 'quem guarda', 'ele salva': 'ele guarda', 'ela salva': 'ela guarda',
};

const L = '\\p{L}';
const RULES = [...Object.entries(PHRASES), ...Object.entries(VOCAB)].map(([br, pt]) => [new RegExp(`(?<![${L}-])${br.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![${L}-])`, 'giu'), pt]);

function keepCase(found, to) {
  if (found === found.toUpperCase() && found.length > 1) return to.toUpperCase();
  if (found[0] === found[0].toUpperCase()) return to[0].toUpperCase() + to.slice(1);
  return to;
}

const GER_AUX = '(est(?:á|ão|ou|ava|avam|ive|eja|ejam|ar|ará|arão)|fic(?:a|am|ar|ou|ará)|continu(?:a|am|ar|ou)|anda|andam|vai|vão|segue|seguem)';
const gerundToInf = (w) => w.replace(/ndo$/i, 'r').replace(/^(p)or$/i, '$1ôr');
// palavras terminadas em -ndo que não são gerúndio
const NOT_GERUND = new Set(['quando', 'mundo', 'segundo', 'fundo', 'profundo', 'redondo', 'lindo', 'vindo', 'comando', 'mando', 'ando', 'brando', 'entendo', 'aprendo', 'rendo', 'demando', 'comprendo']);
const isGerund = (w) => !NOT_GERUND.has(w.toLowerCase());

export function toPortugal(s) {
  if (typeof s !== 'string' || !s) return s;
  let out = s;
  // gerúndio com verbo auxiliar: "está carregando" → "está a carregar"
  out = out.replace(new RegExp(`(?<![${L}])${GER_AUX}\\s+([${L}]+?[aeiou]ndo)(?![${L}-])`, 'giu'), (m, aux, g) => (isGerund(g) ? `${aux} a ${gerundToInf(g)}` : m));
  // gerúndio abrindo o texto ou a linha: "Carregando…" → "A carregar…"
  out = out.replace(new RegExp(`(^|\\n|[•·—]\\s)(\\p{Lu}[${L}]*?[aeiou]ndo)(?![${L}-])`, 'gu'), (m, pre, g) => (isGerund(g) ? `${pre}A ${gerundToInf(g).toLowerCase()}` : m));
  // vocabulário
  for (const [re, pt] of RULES) out = out.replace(re, (m) => keepCase(m, pt));
  // acento: ê/ô antes de m/n + vogal → é/ó (gênero → género, bônus → bónus, econômico → económico)
  out = out.replace(/([êôÊÔ])([mn][aeiouáéíóúãõ])/g, (_, v, rest) => ({ ê: 'é', ô: 'ó', Ê: 'É', Ô: 'Ó' })[v] + rest);
  return out;
}
