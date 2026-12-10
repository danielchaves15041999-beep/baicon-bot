import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { spring } from './ui.jsx';

/** Barras verticais de uma série (comandos por dia) com tooltip ao passar o mouse. */
export function UsageChart({ perDay, days: count = 14, unit = 'comandos', label = 'Comandos usados por dia' }) {
  const days = useMemo(() => {
    const map = Object.fromEntries(perDay.map((d) => [d.day, d.total]));
    return Array.from({ length: count }, (_, i) => {
      const date = new Date(Date.now() - (count - 1 - i) * 86_400_000);
      const key = date.toISOString().slice(0, 10);
      return { key, label: date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), total: map[key] ?? 0 };
    });
  }, [perDay, count]);
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...days.map((d) => d.total));
  const ticks = [0, Math.round(max / 2), max];
  const W = 640;
  const H = 200;
  const padL = 32;
  const padB = 24;
  const bw = (W - padL) / days.length;
  const every = Math.ceil(days.length / 7);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H + padB}`} className="w-full" role="img" aria-label={`${label} nos últimos ${count} dias`}>
        {ticks.map((t) => {
          const y = H - (t / max) * (H - 10);
          return (
            <g key={t}>
              <line x1={padL} x2={W} y1={y} y2={y} stroke="var(--color-line)" strokeWidth="1" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
                {t}
              </text>
            </g>
          );
        })}
        {days.map((d, i) => {
          const h = Math.max(d.total ? 4 : 0, (d.total / max) * (H - 10));
          const x = padL + i * bw + 1;
          const w = Math.max(2, bw - 2);
          return (
            <g key={d.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={padL + i * bw} y={0} width={bw} height={H} fill="transparent" />
              <motion.path
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ ...spring, delay: i * (0.4 / days.length) }}
                style={{ originY: 1 }}
                d={h ? `M${x},${H} V${H - h + 4} q0,-4 4,-4 h${Math.max(0, w - 8)} q4,0 4,4 V${H} Z` : ''}
                fill="var(--color-brand)"
                opacity={hover === null || hover === i ? 1 : 0.45}
              />
              {i % every === 0 && (
                <text x={padL + i * bw + bw / 2} y={H + 16} textAnchor="middle" fontSize="10" fill="var(--color-muted)">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <AnimatePresence>
        {hover !== null && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute top-0 rounded-md border border-line-2 bg-surface-2 px-3 py-2 text-xs"
            style={{ left: `calc(${((padL + hover * bw + bw / 2) / W) * 100}% - 48px)` }}
          >
            <p className="text-muted">{days[hover].label}</p>
            <p className="font-bold tabular-nums">
              {days[hover].total.toLocaleString('pt-BR')} {unit}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Barras horizontais com rótulo e valor (ranking). */
export function HBars({ rows, unit }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2.5">
      {rows.map((r, i) => (
        <div key={r.label}>
          <div className="mb-1 flex justify-between gap-3 text-sm">
            <span className="truncate text-soft">{r.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">
              {r.value.toLocaleString('pt-BR')} {unit}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-3">
            <motion.div initial={{ width: 0 }} animate={{ width: `${(r.value / max) * 100}%` }} transition={{ ...spring, delay: i * 0.05 }} className="h-full rounded-full" style={{ background: r.color ?? 'var(--color-brand)' }} />
          </div>
        </div>
      ))}
    </div>
  );
}
