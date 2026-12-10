import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Search, Upload, Sparkles, Trash2, Bot, Server } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { Button, Input, Tabs, Toggle, Empty, cx, ease, spring } from '../../components/ui.jsx';
import { api, fileToDataUri } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

const PALETTE = ['#d4ff3f', '#ff5a4e', '#ffc53d', '#5ee08b', '#ff7ab6', '#efe9dc', '#5aa9ff', '#b18cff'];
const TILE = '#121211';

/** Mesmo desenho do servidor (bot/src/lib/emojiart.js), para a prévia ficar idêntica. */
export function tileSvg({ inner, image, color, fill }) {
  const glyph = image
    ? `<clipPath id="pic"><rect x="14" y="14" width="90" height="90" rx="17"/></clipPath><image href="${image}" x="14" y="14" width="90" height="90" preserveAspectRatio="xMidYMid slice" clip-path="url(#pic)"/>`
    : `<g transform="translate(23 23) scale(3)" color="${color}" fill="${fill ? color : 'none'}" fill-opacity="${fill ? 0.2 : 1}" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner ?? ''}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect x="14" y="14" width="110" height="110" rx="26" fill="${color}"/><rect x="5.5" y="5.5" width="107" height="107" rx="24.5" fill="${TILE}" stroke="${color}" stroke-width="3"/>${glyph}</svg>`;
}
const svgUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const cleanName = (n) =>
  String(n ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);

function Swatches({ value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PALETTE.map((c) => (
        <motion.button key={c} type="button" whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.9 }} onClick={() => onChange(c)} className={cx('size-8 rounded-md border-2', value === c ? 'border-paper' : 'border-transparent')} style={{ background: c }} aria-label={c} />
      ))}
      <label className="relative size-8 cursor-pointer overflow-hidden rounded-md border-2 border-dashed border-line-2" title="Outra cor">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        <span className="grid size-full place-items-center text-xs text-muted">+</span>
      </label>
    </div>
  );
}

/** Prévia: grande + dentro de uma mensagem do Discord (escuro e claro). */
function Preview({ src, name }) {
  return (
    <div className="space-y-3">
      <div className="grid place-items-center rounded-md border border-line bg-bg/60 py-6">
        <AnimatePresence mode="wait">
          <motion.img key={src} src={src} alt="" initial={{ scale: 0.7, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} transition={spring} className="size-28" />
        </AnimatePresence>
      </div>
      {[
        ['#313338', '#dbdee1', '#4e5058'],
        ['#ffffff', '#2e3338', '#ebedef'],
      ].map(([bg, fg, chip]) => (
        <div key={bg} className="rounded-md px-3 py-2.5 text-sm" style={{ background: bg, color: fg }}>
          <span className="font-semibold">você</span> <span className="opacity-60">hoje</span>
          <p className="mt-0.5 flex flex-wrap items-center gap-1">
            olha esse emoji <img src={src} alt="" className="inline size-[22px]" /> ficou lindo
            <span className="ml-2 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5" style={{ background: chip }}>
              <img src={src} alt="" className="size-4" /> 3
            </span>
          </p>
        </div>
      ))}
      <p className="text-center font-mono text-xs text-muted">:{name || 'nome'}:</p>
    </div>
  );
}

export function EmojiCreator({ info, onChange }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [mode, setMode] = useState('style');
  const [q, setQ] = useState('');
  const [icons, setIcons] = useState([]);
  const [icon, setIcon] = useState(null);
  const [color, setColor] = useState(PALETTE[0]);
  const [fill, setFill] = useState(false);
  const [image, setImage] = useState(null);
  const [frame, setFrame] = useState(false);
  const [name, setName] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [target, setTarget] = useState('bot');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  // busca de símbolos (com pequeno atraso enquanto digita)
  useEffect(() => {
    const t = setTimeout(() => {
      api(`/guilds/${guild.id}/emoji-icons?q=${encodeURIComponent(q)}`)
        .then((r) => {
          setIcons(r.icons);
          // se o símbolo escolhido não está nos resultados, seleciona o primeiro
          setIcon((cur) => (cur && r.icons.some((i) => i.name === cur.name) ? cur : r.icons[0] ?? cur));
        })
        .catch(() => setIcons([]));
    }, 220);
    return () => clearTimeout(t);
  }, [q, guild.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!nameTouched && mode === 'style' && icon) setName(cleanName(icon.name));
  }, [icon, mode, nameTouched]);

  const src = useMemo(() => {
    if (mode === 'style') return svgUrl(tileSvg({ inner: icon?.inner, color, fill }));
    if (!image) return svgUrl(tileSvg({ inner: '', color }));
    return frame ? svgUrl(tileSvg({ image, color })) : image;
  }, [mode, icon, color, fill, image, frame]);

  const pickFile = async (file) => {
    if (!file) return;
    if (!/image\/(png|jpe?g|gif|webp)/.test(file.type)) return toast.error('Use PNG, JPG, GIF ou WEBP.');
    if (file.size > 4 * 1024 * 1024) return toast.error('Imagem até 4 MB.');
    setImage(await fileToDataUri(file));
    if (!nameTouched) setName(cleanName(file.name.replace(/\.[^.]+$/, '')));
  };

  const create = async () => {
    setBusy(true);
    try {
      const body = mode === 'style' ? { mode, icon: icon?.name, color, fill, name, target } : { mode, image, frame, color, name, target };
      const r = await api(`/guilds/${guild.id}/emojis/custom`, { method: 'POST', body });
      toast.ok(`Emoji :${r.created.name}: criado ${r.created.where === 'bot' ? 'no bot' : 'no servidor'}!`);
      onChange(r);
      setNameTouched(false);
      if (mode === 'upload') setImage(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      onChange(await api(`/guilds/${guild.id}/emojis/custom/${id}`, { method: 'DELETE' }));
      toast.ok('Emoji apagado.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const valid = cleanName(name).length >= 2 && (mode === 'style' ? !!icon : !!image);
  const free = info ? info.limit - info.used : 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <Tabs
            id="creator-mode"
            value={mode}
            onChange={setMode}
            tabs={[
              { value: 'style', label: 'Estilo Baicon', icon: <Sparkles className="size-3.5" /> },
              { value: 'upload', label: 'Enviar imagem', icon: <Upload className="size-3.5" /> },
            ]}
          />
          <AnimatePresence mode="wait">
            {mode === 'style' ? (
              <motion.div key="style" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease }} className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
                  <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar entre ${info?.iconTotal ?? '2.400+'} símbolos — ex.: coração, espada, gato…`} className="pl-10" />
                </div>
                <div className="grid max-h-64 grid-cols-6 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-10">
                  {icons.map((ic) => (
                    <motion.button
                      key={ic.name}
                      type="button"
                      title={ic.name}
                      whileHover={{ scale: 1.1 }}
                      onClick={() => setIcon(ic)}
                      className={cx('grid aspect-square place-items-center rounded-md border', icon?.name === ic.name ? 'border-brand bg-brand/10' : 'border-transparent hover:border-line-2')}
                    >
                      <img src={svgUrl(tileSvg({ inner: ic.inner, color, fill }))} alt={ic.name} className="size-9" />
                    </motion.button>
                  ))}
                  {!icons.length && <p className="col-span-full py-6 text-center text-sm text-muted">Nada encontrado — tente outra palavra.</p>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <Swatches value={color} onChange={setColor} />
                  <label className="flex items-center gap-2 text-sm text-soft">
                    <Toggle checked={fill} onChange={setFill} label="Preenchimento" /> Preenchimento leve
                  </label>
                </div>
              </motion.div>
            ) : (
              <motion.div key="upload" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease }} className="space-y-4">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    pickFile(e.dataTransfer.files?.[0]);
                  }}
                  className="flex w-full flex-col items-center gap-2 rounded-md border-2 border-dashed border-line-2 px-4 py-10 text-center transition-colors hover:border-brand"
                >
                  <Upload className="size-6 text-muted" />
                  <span className="text-sm font-bold">{image ? 'Trocar imagem' : 'Clique ou arraste uma imagem'}</span>
                  <span className="text-xs text-muted">PNG, JPG, WEBP ou GIF (GIF até 256 KB continua animado). Imagens grandes são reduzidas para 128 px.</span>
                </button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                <label className="flex items-center gap-2 text-sm text-soft">
                  <Toggle checked={frame} onChange={setFrame} label="Moldura Baicon" /> Colocar na moldura Baicon (placa + sombra colorida)
                </label>
                {frame && <Swatches value={color} onChange={setColor} />}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label mb-2 block text-muted">Nome do emoji</span>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameTouched(true);
                }}
                onBlur={() => setName(cleanName(name))}
                maxLength={24}
                placeholder="ex.: espada_rosa"
                className="font-mono"
              />
            </label>
            <div>
              <span className="label mb-2 block text-muted">Onde salvar</span>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['bot', 'No bot', 'não ocupa espaço', Bot],
                  ['server', 'No servidor', `${free} espaço(s) livre(s)`, Server],
                ].map(([v, t, h, Icon]) => (
                  <button key={v} type="button" onClick={() => setTarget(v)} className={cx('relative rounded-md border px-3 py-2 text-left', target === v ? 'border-brand' : 'border-line-2 hover:border-paper')}>
                    {target === v && <motion.span layoutId="emoji-target" transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                    <span className="relative flex items-center gap-1.5 text-sm font-bold">
                      <Icon className="size-3.5" /> {t}
                    </span>
                    <span className="relative block text-xs text-muted">{h}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <Button icon={Sparkles} loading={busy} disabled={!valid} onClick={create}>
            Criar emoji
          </Button>
        </div>
        <Preview src={src} name={cleanName(name)} />
      </div>

      <div>
        <p className="label mb-3 text-muted">
          Meus emojis no bot ({info?.custom?.length ?? 0}/{info?.maxCustom ?? 50})
        </p>
        {!info?.custom?.length ? (
          <Empty icon={Sparkles} title="Nenhum emoji criado ainda">Os que você criar aparecem aqui e no seletor dos botões.</Empty>
        ) : (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
            <AnimatePresence initial={false}>
              {info.custom.map((e) => (
                <motion.div key={e.id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="group relative flex flex-col items-center gap-1.5 rounded-md border border-line bg-bg/60 p-3">
                  <img src={`https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? 'gif' : 'png'}?size=64`} alt="" className="size-11" />
                  <span className="w-full truncate text-center font-mono text-[10px] text-muted">:{e.label}:</span>
                  <button onClick={() => remove(e.id)} className="absolute right-1 top-1 rounded-sm p-1 text-muted opacity-0 transition hover:text-bad group-hover:opacity-100" aria-label="Apagar">
                    <Trash2 className="size-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
