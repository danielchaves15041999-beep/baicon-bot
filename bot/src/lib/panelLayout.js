// Visual comum dos painéis V2 fixos (tickets e a mensagem de dentro do ticket, verificação por foto,
// captcha, loja, painéis da FiveM e cidade). No site o dono escolhe, em cada painel:
//   imagePos   onde vai a imagem: 'top' (banner em cima), 'afterText', 'end' (embaixo) ou 'thumb' (pequena ao lado do título)
//   buttonPos  onde vão os botões: 'top', 'beside' (ao lado do título, quando é um botão só), 'afterText',
//              'beforeFooter' (embaixo, antes do rodapé) ou 'bottom' (bem no fim, depois do rodapé)
//   separators linhas entre as partes (false = só um espaço)
//   accent     barra do lado: '' = cor padrão · 'none' = sem barra · '#hex' = cor própria
//   footer     rodapé em letra pequena (aceita cargos <@&id>, que aparecem sem marcar ninguém)
//   hideNote   esconde o aviso padrão do bot (ex.: "Um canal privado é criado só para você e a equipe.")
import { container, text, sep, section, thumb, gallery, hexToInt, isHex, T } from './ui.js';
import { emojiText } from './emojis.js';

/** Emojis do pacote no meio do texto: o site grava "{bc:chave}" (o Discord não conhece esse formato). */
export const inlineEmojis = (s) => String(s ?? '').replace(/\{bc:([\w-]{1,40})\}/g, (_, k) => emojiText(`bc:${k}`, ''));

export const LAYOUT_DEFAULT = Object.freeze({ imagePos: 'afterText', buttonPos: 'beforeFooter', separators: true, accent: '', footer: '', hideNote: false });
export const IMAGE_POS = ['top', 'afterText', 'end', 'thumb'];
export const BUTTON_POS = ['top', 'beside', 'afterText', 'beforeFooter', 'bottom'];

const isUrl = (u) => typeof u === 'string' && /^https?:\/\/\S+$/.test(u.trim());

/** Layout salvo (pode faltar campo em painéis antigos) → layout completo e válido. */
export function layoutOf(raw, defaults = LAYOUT_DEFAULT) {
  const l = { ...LAYOUT_DEFAULT, ...defaults, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!IMAGE_POS.includes(l.imagePos)) l.imagePos = defaults.imagePos ?? LAYOUT_DEFAULT.imagePos;
  if (!BUTTON_POS.includes(l.buttonPos)) l.buttonPos = defaults.buttonPos ?? LAYOUT_DEFAULT.buttonPos;
  l.footer = typeof l.footer === 'string' ? l.footer : '';
  return l;
}

/** Letra pequena: '-# ' em cada linha que ainda não tem. */
export const small = (s) =>
  String(s ?? '')
    .split('\n')
    .map((line) => (line.trim() && !/^\s*-#\s/.test(line) ? `-# ${line}` : line))
    .join('\n');

/** Cor da barra: 'none' = sem barra (null), '#hex' = a escolhida, senão a padrão do painel. */
export const layoutAccent = (l, fallback) => (l.accent === 'none' ? null : isHex(l.accent) ? hexToInt(l.accent) : fallback);

/**
 * Monta o container do painel na ordem escolhida.
 * @param {object} rawLayout layout salvo no painel
 * @param {object} parts
 *   head    texto do topo (## título + texto): string ou blocos de texto
 *   image   link da imagem
 *   body    blocos do meio (lista de itens, ranking…)
 *   actions linhas de botões/menus (row(...))
 *   note    aviso padrão em letra pequena (some com hideNote)
 *   accent  cor padrão da barra
 *   defaults layout padrão deste painel (ex.: a cidade começa com a imagem embaixo)
 */
export function layoutPanel(rawLayout, { head, image, body = [], actions = [], note = '', accent, defaults } = {}) {
  const l = layoutOf(rawLayout, defaults);
  const img = isUrl(image) ? image.trim() : null;
  const rows = [actions].flat().filter((r) => r?.components?.length);
  const headBlocks = [head]
    .flat()
    .filter(Boolean)
    .map((h) => (typeof h === 'string' ? text(inlineEmojis(h)) : h.type === T.TextDisplay ? { ...h, content: inlineEmojis(h.content) } : h));
  // a "seção" do Discord (texto + algo do lado) aceita de 1 a 3 textos
  const canSide = headBlocks.length >= 1 && headBlocks.length <= 3 && headBlocks.every((b) => b.type === T.TextDisplay);
  const only = rows.length === 1 && rows[0].components.length === 1 && rows[0].components[0].type === T.Button ? rows[0].components[0] : null;

  let buttonPos = l.buttonPos;
  if (buttonPos === 'beside' && !(only && canSide)) buttonPos = 'afterText'; // mais de um botão (ou menu): fica logo abaixo do texto
  let imagePos = img ? l.imagePos : null;
  if (imagePos === 'thumb' && (buttonPos === 'beside' || !canSide)) imagePos = 'afterText'; // do lado do título só cabe uma coisa

  const line = () => sep(l.separators !== false);
  const out = [];
  if (imagePos === 'top') out.push(gallery(img));
  if (buttonPos === 'top') out.push(...rows);
  if (buttonPos === 'beside') out.push(section(headBlocks, only));
  else if (imagePos === 'thumb') out.push(section(headBlocks, thumb(img)));
  else out.push(...headBlocks);
  if (imagePos === 'afterText') out.push(gallery(img));
  if (buttonPos === 'afterText') out.push(...rows);

  const mid = [body].flat().filter(Boolean);
  if (mid.length) out.push(line(), ...mid);

  // rodapé do dono e aviso do bot em blocos separados: o aviso é traduzido sozinho (o texto do dono fica como está)
  const foot = [l.footer.trim() ? small(inlineEmojis(l.footer.trim())) : null, !l.hideNote && String(note ?? '').trim() ? small(String(note).trim()) : null].filter(Boolean);
  const tail = [];
  if (imagePos === 'end') tail.push(gallery(img));
  if (buttonPos === 'beforeFooter') tail.push(...rows);
  for (const f of foot) tail.push(text(f));
  if (buttonPos === 'bottom') tail.push(...rows);
  if (tail.length) out.push(line(), ...tail);

  return container(out, { accent: layoutAccent(l, accent) });
}

/** Estilo de botão salvo ('success'…) → número do Discord. */
export const STYLE_OF = { primary: 1, secondary: 2, success: 3, danger: 4 };
