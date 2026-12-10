// Escolhas pequenas usadas em várias páginas: botões-pílula, cartões de escolha e "fica no chat ou apaga".
import { useState } from 'react';
import { motion } from 'motion/react';
import { NumberInput, cx, spring } from './ui.jsx';

export const TIMES = [
  [10, '10 s'],
  [30, '30 s'],
  [60, '1 min'],
  [300, '5 min'],
  [1800, '30 min'],
  [3600, '1 h'],
  [86400, '1 dia'],
];
export const fmtTime = (s) => (s % 86400 === 0 ? `${s / 86400} dia${s > 86400 ? 's' : ''}` : s % 3600 === 0 ? `${s / 3600} h` : s % 60 === 0 ? `${s / 60} min` : `${s} s`);

export function Chip({ on, onClick, children, title }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cx('inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-bold transition-colors', on ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
    >
      {children}
    </button>
  );
}

/** Escolha em cartões. options: [[valor, título, dica?]] */
export function Choice({ value, onChange, options, id, cols = 2 }) {
  return (
    <div className={cx('grid gap-2', cols === 3 ? 'grid-cols-2 sm:grid-cols-3' : cols === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
      {options.map(([v, title, hint]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)} className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', value === v ? 'border-brand' : 'border-line-2 hover:border-paper')}>
          {value === v && <motion.span layoutId={id} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
          <span className="relative block text-sm font-bold">{title}</span>
          {hint && <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>}
        </button>
      ))}
    </div>
  );
}

/** Fica no chat ou some depois de um tempo. */
export function StayOrDelete({ value, onChange, id, what }) {
  const secs = Number(value) || 0;
  const [mins, setMins] = useState(secs && secs % 60 === 0 ? secs / 60 : 0);
  return (
    <div className="space-y-3">
      <Choice
        id={id}
        value={secs > 0}
        onChange={(del) => onChange(del ? secs || 300 : 0)}
        options={[
          [false, 'Fica no chat', `${what} continua lá`],
          [true, 'Apaga sozinha', 'some depois do tempo que você escolher'],
        ]}
      />
      {secs > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-muted">Apagar depois de</span>
          {TIMES.map(([s, label]) => (
            <Chip key={s} on={secs === s} onClick={() => onChange(s)}>
              {label}
            </Chip>
          ))}
          <span className="ml-1 inline-flex items-center gap-2">
            <span className="w-20">
              <NumberInput
                className="!py-1.5"
                min={1}
                max={10080}
                value={mins}
                aria-label="Minutos"
                onChange={(v) => {
                  setMins(v);
                  if (v > 0) onChange(Math.min(10080, v) * 60);
                }}
              />
            </span>
            <span className="text-xs text-muted">minutos</span>
          </span>
        </div>
      )}
    </div>
  );
}
