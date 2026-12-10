import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, animate } from 'motion/react';
import { LoaderCircle, X } from 'lucide-react';
import { t, useLang } from '../lib/i18n.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

export const spring = { type: 'spring', stiffness: 420, damping: 32 };
export const ease = [0.22, 1, 0.36, 1];

const motionCache = new Map();
function getMotion(As) {
  if (typeof As === 'string') return motion[As];
  if (!motionCache.has(As)) motionCache.set(As, motion.create(As));
  return motionCache.get(As);
}

/** Botão com sombra "dura" que aparece ao passar o mouse. */
export function Button({ as: As = 'button', variant = 'primary', size = 'md', loading, className, children, icon: Icon, ...props }) {
  const base = 'relative inline-flex select-none items-center justify-center gap-2 rounded-md font-bold uppercase tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-40';
  const sizes = { sm: 'h-9 px-3 text-[11px]', md: 'h-11 px-5 text-xs', lg: 'h-14 px-7 text-sm' };
  const variants = {
    primary: 'bg-brand text-ink',
    secondary: 'border border-line-2 bg-surface text-paper hover:border-paper',
    ghost: 'text-muted hover:text-paper',
    danger: 'border border-bad/60 bg-bad/10 text-bad hover:bg-bad/20',
    blurple: 'bg-blurple text-white',
    paper: 'bg-paper text-ink',
  };
  const hard = variant === 'primary' || variant === 'paper' || variant === 'blurple';
  const MotionAs = getMotion(As);
  return (
    <MotionAs
      whileHover={hard && !props.disabled ? { x: -2, y: -2, boxShadow: `4px 4px 0 0 ${variant === 'paper' ? 'var(--color-brand)' : 'var(--color-paper)'}` } : undefined}
      whileTap={{ x: 0, y: 0, boxShadow: '0 0 0 0 transparent', scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      className={cx(base, sizes[size], variants[variant], className)}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : Icon ? <Icon className="size-4" strokeWidth={2.4} /> : null}
      {children}
    </MotionAs>
  );
}

export function Card({ className, children, hover = false, ...props }) {
  return (
    <motion.div
      whileHover={hover ? { x: -3, y: -3, boxShadow: '4px 4px 0 0 var(--color-brand)' } : undefined}
      transition={spring}
      className={cx('rounded-lg border border-line bg-surface p-5', hover && 'hover:border-paper', className)}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export function Badge({ children, tone = 'brand', className }) {
  const tones = {
    brand: 'border-brand/50 text-brand',
    ok: 'border-ok/50 text-ok',
    warn: 'border-warn/50 text-warn',
    bad: 'border-bad/50 text-bad',
    muted: 'border-line-2 text-muted',
    solid: 'border-brand bg-brand text-ink',
  };
  return <span className={cx('label inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 !text-[10px] font-bold', tones[tone], className)}>{children}</span>;
}

/** Interruptor retangular com "trinco" deslizante. */
export function Toggle({ checked, onChange, disabled, label: labelText }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={labelText}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative inline-flex h-7 w-13 shrink-0 items-center rounded-md border-2 p-0.5 transition-colors', checked ? 'justify-end border-brand bg-brand' : 'justify-start border-line-2 bg-bg', disabled && 'opacity-40')}
    >
      <motion.span layout transition={{ type: 'spring', stiffness: 700, damping: 36 }} className={cx('flex h-full w-5 items-center justify-center rounded-sm', checked ? 'bg-ink' : 'bg-muted')}>
        <span className={cx('h-2.5 w-px', checked ? 'bg-brand' : 'bg-bg')} />
      </motion.span>
    </button>
  );
}

export function Field({ label, hint, children, className, inline = false }) {
  if (inline)
    return (
      <div className={cx('flex items-center justify-between gap-4 rounded-md border border-line bg-bg/60 px-4 py-3', className)}>
        <div className="min-w-0">
          <p className="text-sm font-bold">{label}</p>
          {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
        </div>
        {children}
      </div>
    );
  return (
    <label className={cx('block', className)}>
      {label && <span className="label mb-2 block text-muted">{label}</span>}
      {children}
      {hint && <span className="mt-1.5 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-md border border-line-2 bg-bg px-3.5 py-2.5 text-sm text-paper outline-none transition placeholder:text-muted/60 focus:border-brand focus:shadow-[3px_3px_0_0_var(--color-brand)]';
export const Input = (props) => <input {...props} className={cx(inputCls, props.className)} />;
export const Textarea = (props) => <textarea rows={4} {...props} className={cx(inputCls, 'resize-y', props.className)} />;
export function NumberInput({ value, onChange, min, max, step = 1, ...props }) {
  return <Input type="number" value={value ?? 0} min={min} max={max} step={step} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} {...props} className={cx('font-mono', props.className)} />;
}
export function Select({ value, onChange, options, ...props }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...props} className={cx(inputCls, 'appearance-none', props.className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-surface-2">
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function ColorInput({ value, onChange }) {
  return (
    <div className="flex items-center gap-3">
      <input type="color" value={value || '#d4ff3f'} onChange={(e) => onChange(e.target.value)} className="size-11 cursor-pointer" />
      <Input value={value || ''} onChange={(e) => onChange(e.target.value)} maxLength={7} className="w-32 font-mono" />
    </div>
  );
}

/** Lista de palavras/domínios digitáveis (Enter adiciona). */
export function TagInput({ value, onChange, placeholder, lower = true }) {
  const [v, setV] = useState('');
  const add = () => {
    const t = lower ? v.trim().toLowerCase() : v.trim();
    if (t && !value.includes(t)) onChange([...value, t]);
    setV('');
  };
  return (
    <div className="space-y-2">
      <Input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ',') && (e.preventDefault(), add())} onBlur={add} placeholder={placeholder} />
      <div className="flex flex-wrap gap-1.5">
        <AnimatePresence initial={false}>
          {value.map((t) => (
            <motion.span key={t} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} className="inline-flex items-center gap-1 rounded-sm border border-line-2 bg-surface-2 px-2 py-1 font-mono text-xs">
              {t}
              <X className="size-3.5 cursor-pointer text-muted hover:text-paper" onClick={() => onChange(value.filter((x) => x !== t))} />
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function Spinner({ className }) {
  return <LoaderCircle className={cx('size-6 animate-spin text-brand', className)} />;
}

/** Cabeçalho de página: índice mono + título largo com revelação por máscara. */
export function PageHeader({ icon: Icon, title, description, children, index }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
      <div className="min-w-0">
        <motion.p initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease }} className="label mb-3 flex items-center gap-2 text-muted">
          {Icon && <Icon className="size-3.5 text-brand" strokeWidth={2.5} />}
          {index ?? 'Painel de controle'}
        </motion.p>
        {/* folga em cima: a máscara não corta acentos de maiúsculas (Í, Ê, Ã) */}
        <div className="-mt-2 overflow-hidden pt-2">
          <motion.h1 initial={{ y: '110%' }} animate={{ y: 0 }} transition={{ duration: 0.55, ease }} className="display text-3xl sm:text-4xl">
            {title}
          </motion.h1>
        </div>
        {description && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="mt-3 max-w-2xl text-sm text-muted">
            {description}
          </motion.p>
        )}
      </div>
      {children}
    </div>
  );
}

export function Section({ title, description, children, className, action }) {
  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease, delay: 0.05 }} className={cx('rounded-lg border border-line bg-surface', className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            {title && <h2 className="text-[15px] font-extrabold uppercase tracking-wide">{title}</h2>}
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="space-y-4 p-5 sm:p-6">{children}</div>
    </motion.section>
  );
}

export function Reveal({ children, delay = 0, className, y = 28 }) {
  return (
    <motion.div initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.6, ease, delay }} className={className}>
      {children}
    </motion.div>
  );
}

/** Texto que sobe de dentro de uma máscara, linha por linha. */
export function MaskText({ lines, className, lineClassName, delay = 0, inView = false }) {
  // a frase é traduzida inteira (o dicionário diz onde quebrar as linhas); sem tradução da frase,
  // cada linha é traduzida sozinha pela página
  useLang();
  const joined = lines.join('\n');
  const done = t(joined);
  const own = done !== joined;
  const shown = own ? done.split('\n') : lines;
  // o gatilho fica no bloco externo (as linhas escondidas na máscara nunca "aparecem" para o observer)
  return (
    <motion.span
      className={cx('block', className)}
      translate={own ? 'no' : undefined}
      initial="hidden"
      {...(inView ? { whileInView: 'show', viewport: { once: true, margin: '-40px' } } : { animate: 'show' })}
    >
      {shown.map((line, i) => (
        <span key={i} className="block overflow-hidden pb-[0.06em]">
          <motion.span
            className={cx('block', lineClassName?.(i))}
            variants={{ hidden: { y: '105%' }, show: { y: 0, transition: { duration: 0.8, ease, delay: delay + i * 0.09 } } }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </motion.span>
  );
}

export function Counter({ value = 0, className, format = (n) => Math.round(n).toLocaleString('pt-BR') }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const [display, setDisplay] = useState(format(0));
  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, { duration: 1.6, ease, onUpdate: (v) => setDisplay(format(v)) });
    return () => controls.stop();
  }, [inView, value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span ref={ref} className={cx('tabular-nums', className)}>
      {display}
    </span>
  );
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-line-2 px-6 py-10 text-center">
      {Icon && <Icon className="mb-3 size-7 text-muted" />}
      <p className="font-bold">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

/** Abas com sublinhado verde que desliza. */
export function Tabs({ tabs, value, onChange, id = 'tabs' }) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)} className={cx('label relative whitespace-nowrap px-3 pb-3 pt-1 font-bold transition-colors', value === t.value ? 'text-paper' : 'text-muted hover:text-soft')}>
          <span className="relative flex items-center gap-2">
            {t.icon}
            {t.label}
          </span>
          {value === t.value && <motion.span layoutId={`${id}-bar`} transition={spring} className="absolute inset-x-0 -bottom-px h-[3px] bg-brand" />}
        </button>
      ))}
    </div>
  );
}

/** Indicador de status com pulso. */
export function StatusDot({ on, className }) {
  return (
    <span className={cx('relative inline-flex size-2.5', className)}>
      {on && <motion.span className="absolute inset-0 rounded-full bg-brand" animate={{ scale: [1, 2.2], opacity: [0.6, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />}
      <span className={cx('relative size-2.5 rounded-full', on ? 'bg-brand' : 'bg-line-2')} />
    </span>
  );
}
