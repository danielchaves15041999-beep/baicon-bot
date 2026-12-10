// Idioma do site. Na primeira visita o idioma vem do país do IP (/api/lang); depois fica o que a pessoa
// escolher no seletor. As telas continuam escritas em pt-BR: este módulo troca os textos já na página
// (e os atributos placeholder/title/aria-label/alt) usando o dicionário do idioma, antes de aparecerem.
// Para um trecho NÃO ser traduzido (nomes, texto digitado pelo dono), use translate="no" no elemento.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { BASE, LANGS, isLang, createTranslator } from '../../../i18n/core.js';

const STORE = 'baicon:lang'; // escolhido no seletor
const AUTO = 'baicon:lang-auto'; // detectado pelo IP (guardado para a próxima visita)
const LOADERS = {
  en: () => import('../../../i18n/locales/en.json'),
  es: () => import('../../../i18n/locales/es.json'),
  'pt-PT': () => import('../../../i18n/locales/pt-PT.json'),
};

let current = BASE;
let translator = null;
/** Idioma atual (o api.js manda no cabeçalho X-Lang). */
export const currentLang = () => current;
/** Traduz um texto solto (o que não vai para a tela: confirm(), título da aba…). */
export const t = (s) => (translator && typeof s === 'string' ? translator.t(s) : s);

const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* modo privado */
  }
};

// ── Troca dos textos na página ───────────────────────────────────────
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const NO_TEXT = 'script,style,textarea,code,pre,[translate="no"],[contenteditable]';
const texts = new WeakMap(); // nó de texto → { src, out }
const attrs = new WeakMap(); // elemento → { atributo: { src, out } }
let observer = null;

const tr = (s) => (translator && s && /[A-Za-zÀ-ÿ]/.test(s) ? translator.t(s) : s);
const srcOf = (node) => {
  const r = texts.get(node);
  return r && node.nodeValue === r.out ? r.src : node.nodeValue;
};

function setText(node, src, out) {
  if (out === src) {
    texts.delete(node);
    if (node.nodeValue !== src) node.nodeValue = src;
    return;
  }
  texts.set(node, { src, out });
  if (node.nodeValue !== out) node.nodeValue = out;
}

// Elemento só com texto e variáveis ("Você tem ", "3", " servidores"): traduz a frase inteira.
function group(el) {
  const kids = el.childNodes;
  if (kids.length < 2) return false;
  for (const k of kids) if (k.nodeType !== 3) return false;
  const srcs = Array.from(kids, srcOf);
  const full = srcs.join('');
  const out = tr(full);
  if (out !== full) Array.prototype.forEach.call(kids, (k, i) => setText(k, srcs[i], i === 0 ? out : ''));
  else Array.prototype.forEach.call(kids, (k, i) => setText(k, srcs[i], tr(srcs[i])));
  return true;
}

// seen: elemento → se ele foi traduzido como frase inteira (aí os outros textos dele já estão feitos).
// Elemento misturado (texto + ícones/tags): cada pedaço de texto é traduzido sozinho.
function text(node, seen) {
  const p = node.parentElement;
  if (!p || p.closest(NO_TEXT)) return;
  let grouped = seen?.get(p);
  if (grouped === undefined) {
    grouped = group(p);
    seen?.set(p, grouped);
  }
  if (grouped) return;
  const src = srcOf(node);
  setText(node, src, tr(src));
}

function attr(el, name) {
  const v = el.getAttribute(name);
  if (v == null) return;
  const recs = attrs.get(el) ?? {};
  const r = recs[name];
  const src = r && v === r.out ? r.src : v;
  const out = tr(src);
  if (out === src) {
    if (r) {
      delete recs[name];
      if (v !== src) el.setAttribute(name, src);
    }
    return;
  }
  recs[name] = { src, out };
  attrs.set(el, recs);
  if (v !== out) el.setAttribute(name, out);
}

function element(el) {
  if (el.closest('[translate="no"]')) return;
  for (const a of ATTRS) if (el.hasAttribute(a)) attr(el, a);
}

function walk(root, seen = new Map()) {
  if (root.nodeType === 3) return text(root, seen);
  if (root.nodeType !== 1) return;
  if (root.matches(NO_TEXT)) {
    if (!root.closest('[translate="no"]')) element(root);
    return;
  }
  element(root);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      if (n.nodeType === 1 && n.matches(NO_TEXT)) {
        if (!n.closest('[translate="no"]')) element(n);
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === 3) text(n, seen);
    else element(n);
  }
}

function onMutations(list) {
  const seen = new Map();
  for (const m of list) {
    if (m.type === 'characterData') text(m.target, seen);
    else if (m.type === 'attributes') {
      if (ATTRS.includes(m.attributeName) && !m.target.closest('[translate="no"]')) attr(m.target, m.attributeName);
    } else {
      for (const n of m.addedNodes) walk(n, seen);
      // tiraram um pedaço de uma frase montada: refaz a frase do elemento
      if (m.removedNodes.length && m.target.nodeType === 1 && !seen.has(m.target) && !m.target.closest(NO_TEXT)) {
        seen.set(m.target, group(m.target));
      }
    }
  }
}

function startObserver() {
  if (observer) return;
  observer = new MutationObserver(onMutations);
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

let dialogsPatched = false;
function patchDialogs() {
  if (dialogsPatched) return;
  dialogsPatched = true;
  for (const k of ['alert', 'confirm', 'prompt']) {
    const orig = window[k].bind(window);
    window[k] = (msg, ...rest) => orig(t(String(msg ?? '')), ...rest);
  }
}

async function apply(lang) {
  current = lang;
  document.documentElement.lang = lang;
  if (lang === BASE) {
    translator = null;
    walk(document.documentElement); // volta os textos já trocados
    return;
  }
  const mod = await LOADERS[lang]();
  if (current !== lang) return; // trocou de novo enquanto carregava
  translator = createTranslator(mod.default ?? mod);
  patchDialogs();
  startObserver();
  walk(document.documentElement);
}

async function detect() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const r = await fetch('/api/lang', { signal: ctrl.signal, credentials: 'same-origin' });
    const d = await r.json();
    return isLang(d?.lang) ? d.lang : BASE;
  } catch {
    return BASE;
  } finally {
    clearTimeout(timer);
  }
}

// ── React ────────────────────────────────────────────────────────────
const LangCtx = createContext({ lang: BASE, setLang: () => {}, t });
export const useLang = () => useContext(LangCtx);

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    const chosen = read(STORE);
    if (isLang(chosen)) return chosen;
    const auto = read(AUTO);
    return isLang(auto) ? auto : null;
  });
  const [ready, setReady] = useState(false);
  const [ver, setVer] = useState(0); // muda quando o dicionário novo termina de carregar

  useEffect(() => {
    if (lang) return;
    let alive = true;
    detect().then((l) => {
      if (!alive) return;
      write(AUTO, l);
      setLangState(l);
    });
    return () => {
      alive = false;
    };
  }, [lang]);

  useEffect(() => {
    if (!lang) return;
    let alive = true;
    apply(lang)
      .catch(() => apply(BASE))
      .finally(() => {
        if (!alive) return;
        setReady(true);
        setVer((v) => v + 1);
      });
    return () => {
      alive = false;
    };
  }, [lang]);

  const setLang = useCallback((l) => {
    if (!isLang(l)) return;
    write(STORE, l);
    setLangState(l);
    // avisa o bot: nos servidores de quem é dono, o idioma "automático" do bot segue o do site
    fetch('/api/auth/lang', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'dashboard', 'X-Lang': l },
      body: JSON.stringify({ lang: l }),
    }).catch(() => {});
  }, []);

  // até saber o idioma a página fica vazia (só na primeira visita, uma fração de segundo)
  if (!ready) return null;
  return <LangCtx.Provider value={{ lang, setLang, t, ver }}>{children}</LangCtx.Provider>;
}

/** Seletor de idioma (os nomes dos idiomas nunca são traduzidos). */
export function LangPicker({ className = '', up = false }) {
  const { lang, setLang } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const cur = LANGS.find((l) => l.id === lang) ?? LANGS[0];
  return (
    <div ref={ref} className={`relative ${className}`} translate="no">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Idioma / Language"
        className="label flex h-9 items-center gap-1.5 rounded-md border border-line-2 px-2.5 font-bold text-muted transition-colors hover:border-paper hover:text-paper"
      >
        <Languages size={14} />
        {cur.short}
        <ChevronDown size={13} className={`transition ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            initial={{ opacity: 0, y: up ? 6 : -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: up ? 6 : -6 }}
            transition={{ duration: 0.14 }}
            className={`absolute right-0 z-50 w-56 rounded-md border border-line-2 bg-surface p-1 shadow-hard ${up ? 'bottom-full mb-2' : 'top-full mt-2'}`}
          >
            {LANGS.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={l.id === lang}
                  onClick={() => {
                    setLang(l.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm hover:bg-surface-3 ${l.id === lang ? 'text-brand' : 'text-paper'}`}
                >
                  <span className="label w-12 !text-[10px] text-muted">{l.short}</span>
                  <span className="flex-1">{l.name}</span>
                  {l.id === lang && <Check size={14} />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
