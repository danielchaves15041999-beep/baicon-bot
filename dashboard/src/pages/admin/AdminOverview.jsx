import { Link } from 'react-router';
import { motion } from 'motion/react';
import { LayoutDashboard, Server, Users, Command, BadgePercent, Activity, LogIn, LogOut, Ban, Hourglass, ArrowUpRight, KeyRound, Lock, Wallet } from 'lucide-react';
import { Card, Counter, PageHeader, spring } from '../../components/ui.jsx';
import { UsageChart, HBars } from '../../components/charts.jsx';
import { PlanBadge, fmtDate, daysLeft } from '../../components/plans.jsx';
import { useAdminData, Loading, LoadError, Avatar, num, ago, duration } from './AdminLayout.jsx';

function Stat({ icon: Icon, label, value, delay, format }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay }} className="rounded-lg border border-line bg-surface p-4">
      <p className="label flex items-center gap-2 text-muted">
        <Icon className="size-3.5" /> {label}
      </p>
      <Counter value={value} format={format} className="display mt-3 block text-3xl" />
    </motion.div>
  );
}

const EVENT = {
  join: { icon: LogIn, label: 'Entrou', tone: 'text-ok' },
  leave: { icon: LogOut, label: 'Saiu', tone: 'text-bad' },
  blocked: { icon: Ban, label: 'Bloqueado (saiu sozinho)', tone: 'text-bad' },
  expired: { icon: Hourglass, label: 'Plano acabou', tone: 'text-warn' },
  key: { icon: KeyRound, label: 'Chave ativada', tone: 'text-brand' },
  noplan: { icon: Lock, label: 'Sem plano (saiu)', tone: 'text-warn' },
  paid: { icon: Wallet, label: 'Pagou', tone: 'text-ok' },
};

function GuildLine({ g, right }) {
  return (
    <Link to={`servidores/${g.id}`} className="group flex items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-2">
      <Avatar src={g.icon} name={g.name} size={30} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold group-hover:text-brand">{g.name}</span>
        <span className="block truncate text-xs text-muted">{g.owner?.name}</span>
      </span>
      {right}
    </Link>
  );
}

export default function AdminOverview() {
  const { data, error, reload } = useAdminData('/overview');
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { bot, totals } = data;

  return (
    <div className="space-y-5">
      <PageHeader icon={LayoutDashboard} index="Painel do dono do bot" title="Visão geral" description="Todos os servidores que usam o bot, juntos." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={Server} label="Servidores" value={totals.guilds} delay={0} />
        <Stat icon={Users} label="Membros somados" value={totals.members} delay={0.04} />
        <Stat icon={Users} label="Donos" value={totals.owners} delay={0.08} />
        <Stat icon={Command} label="Comandos (30 dias)" value={totals.commands30} delay={0.12} />
        <Stat icon={BadgePercent} label="Com plano ativado" value={totals.paid} delay={0.16} />
        <Link to="pagamentos" className="contents">
          <Stat icon={Wallet} label="Recebido (30 dias)" value={data.revenue?.last30 ?? 0} delay={0.2} format={(n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} />
        </Link>
      </div>

      <div className="grid gap-5 xl:grid-cols-[2fr_1fr]">
        <Card>
          <p className="font-bold">Comandos usados por dia</p>
          <p className="mb-4 text-xs text-muted">Todos os servidores • últimos 30 dias • {num(totals.commands)} desde o começo</p>
          <UsageChart perDay={data.usage.perDay} days={30} />
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <Avatar src={bot.avatar} name={bot.name} size={44} />
            <div className="min-w-0">
              <p className="truncate font-extrabold">{bot.tag ?? bot.name}</p>
              <p className="font-mono text-xs text-muted">v{bot.version}</p>
            </div>
          </div>
          <dl className="mt-4 divide-y divide-line text-sm">
            {[
              ['Ligado há', duration(bot.uptime)],
              ['Ping', `${bot.ping} ms`],
              ['Memória', `${bot.memory} MB`],
              ['Node', bot.node],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="font-mono">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="label mb-3 mt-5 flex items-center gap-2 text-muted">
            <Activity className="size-3.5" /> Servidores por plano
          </p>
          <HBars rows={data.plans.map((p) => ({ label: p.active === false ? `${p.name} (desligado)` : p.name, value: p.count, color: p.color }))} unit="" />
          <Link to="planos" className="label mt-4 flex items-center gap-1 font-bold text-brand hover:underline">
            Mexer nos planos <ArrowUpRight className="size-3.5" />
          </Link>
        </Card>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <p className="mb-3 flex items-center gap-2 font-bold">
            <Hourglass className="size-4 text-warn" /> Planos acabando (7 dias)
          </p>
          {data.expiring.length ? (
            data.expiring.map((g) => {
              const left = daysLeft(g.plan.until);
              return <GuildLine key={g.id} g={g} right={<span className="text-right text-xs"><PlanBadge plan={g.plan} /><span className="mt-1 block text-warn">{left === 0 ? 'hoje' : `${left} dia${left === 1 ? '' : 's'}`}</span></span>} />;
            })
          ) : (
            <p className="text-sm text-muted">Nenhum plano acaba nos próximos 7 dias.</p>
          )}
        </Card>
        <Card>
          <p className="mb-3 font-bold">Mais ativos (30 dias)</p>
          {data.top.map((g) => (
            <GuildLine key={g.id} g={g} right={<span className="font-mono text-xs">{num(g.usage)}</span>} />
          ))}
        </Card>
        <Card>
          <p className="mb-3 font-bold">Chegaram por último</p>
          {data.newest.map((g) => (
            <GuildLine key={g.id} g={g} right={<span className="text-xs text-muted">{ago(g.joinedAt)}</span>} />
          ))}
        </Card>
        <Card className="md:col-span-2">
          <p className="mb-3 font-bold">Entradas, saídas e planos</p>
          {data.events.length ? (
            <ul className="divide-y divide-line">
              {data.events.map((e, i) => {
                const ev = EVENT[e.type] ?? EVENT.join;
                return (
                  <li key={`${e.at}-${i}`} className="flex items-center gap-3 py-2 text-sm">
                    <ev.icon className={`size-4 shrink-0 ${ev.tone}`} />
                    <span className="w-40 shrink-0 font-bold">{ev.label}{e.plan ? ` (${e.plan})` : ''}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {e.name} <span className="font-mono text-xs text-muted">{e.guildId}</span>
                    </span>
                    <span className="hidden shrink-0 text-xs text-muted sm:block">{e.type === 'key' ? `por ${e.userName || e.userId}` : e.type === 'paid' ? `${(e.price ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} · ${e.userName || e.userId}` : `${num(e.members)} membros`}</span>
                    <span className="w-24 shrink-0 text-right text-xs text-muted" title={fmtDate(e.at)}>
                      {ago(e.at)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Ainda nada. Aparece aqui quando o bot entrar ou sair de um servidor.</p>
          )}
        </Card>
        <Card>
          <p className="mb-4 font-bold">Comandos mais usados</p>
          {data.usage.top.length ? <HBars rows={data.usage.top.map((t) => ({ label: `/${t.command}`, value: t.total }))} unit="" /> : <p className="text-sm text-muted">Ninguém usou comandos ainda.</p>}
        </Card>
      </div>
    </div>
  );
}
