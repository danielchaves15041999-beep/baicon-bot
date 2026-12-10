import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { LayoutDashboard, Users, Gem, MessageSquare, Mic, CircleCheck, Circle, ArrowRight, Trophy, Coins, Gavel, Languages } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { useToast } from '../../lib/context.jsx';
import { LANGS } from '../../../../i18n/core.js';
import { canOpen, navItemOf } from './DashboardLayout.jsx';
import { api } from '../../lib/api.js';
import { plainEmoji } from '../../components/EmojiPicker.jsx';
import { UsageChart, HBars } from '../../components/charts.jsx';
import { planLine, inPlan } from '../../components/plans.jsx';
import { Card, Counter, PageHeader, Spinner, Empty, Select, Toggle, spring } from '../../components/ui.jsx';

const ACTION_LABEL = {
  ban: 'Banimentos', kick: 'Expulsões', timeout: 'Castigos', mute: 'Mutes', mutecall: 'Mutes em call', advertence: 'Advertências', warn: 'Alertas', automod: 'Proteção automática',
};

function StatTile({ icon: Icon, label, value, delay }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay }} className="rounded-2xl border border-line bg-surface/80 p-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted">
        <Icon className="size-4" /> {label}
      </div>
      <Counter value={value} className="mt-2 block text-2xl font-extrabold tabular-nums" />
    </motion.div>
  );
}

function Leaders({ title, icon: Icon, rows, fmt }) {
  return (
    <Card>
      <p className="mb-3 flex items-center gap-2 font-bold">
        <Icon className="size-4 text-brand" /> {title}
      </p>
      {rows.length ? (
        <ol className="space-y-2">
          {rows.map((r, i) => (
            <li key={r.id} className="flex items-center gap-3 text-sm">
              <span className="w-5 text-center font-bold text-muted">{i + 1}</span>
              {r.avatar ? <img src={r.avatar} alt="" className="size-7 rounded-full" /> : <span className="size-7 rounded-full bg-surface-3" />}
              <span className="flex-1 truncate">{r.name}</span>
              <span className="font-semibold tabular-nums">{fmt(r.score)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">Sem dados ainda.</p>
      )}
    </Card>
  );
}

/** Idioma das mensagens do bot neste servidor (vale na hora, sem barra de salvar). */
function BotLanguage() {
  const { guild, config, setConfig } = useGuild();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const cur = { lang: 'auto', detected: '', perUser: false, ...(config.language ?? {}) };
  const auto = LANGS.find((l) => l.id === (cur.detected || 'pt-BR'));
  const save = async (patch) => {
    setSaving(true);
    try {
      const res = await api(`/guilds/${guild.id}/config/language`, { method: 'PUT', body: { ...cur, ...patch } });
      setConfig(res.config);
      toast.ok('Idioma do bot salvo. Vale para as próximas mensagens.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card className="mb-5">
      <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-bold">
            <Languages className="size-4 text-brand" /> Idioma do bot
          </p>
          <p className="mt-1 text-xs text-muted">Comandos, mensagens, botões, menus e imagens do bot neste servidor. No automático, segue o idioma do site de quem é dono do servidor. Textos que você escreveu no painel saem como você escreveu.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Select
            value={cur.lang}
            disabled={saving}
            onChange={(v) => save({ lang: v })}
            className="w-64"
            options={[{ value: 'auto', label: `Automático (${auto?.name ?? 'Português (Brasil)'})` }, ...LANGS.map((l) => ({ value: l.id, label: l.name }))]}
          />
          <label className="flex items-center gap-2.5 text-sm">
            <Toggle checked={!!cur.perUser} disabled={saving} onChange={(v) => save({ perUser: v })} label="Cada pessoa no idioma do Discord dela" />
            <span>
              Cada pessoa no idioma do Discord dela
              <span className="block text-xs text-muted">Só no que só ela vê (lista de comandos, respostas escondidas e formulários).</span>
            </span>
          </label>
        </div>
      </div>
    </Card>
  );
}

export default function Overview() {
  const { guild, config, access, plan } = useGuild();
  const [stats, setStats] = useState(null);

  useEffect(() => {
    api(`/guilds/${guild.id}/stats`).then(setStats).catch(() => setStats(false));
  }, [guild.id]);

  const checklist = [
    { done: !!(config.logs.moderation || config.logs.members), label: 'Defina canais de logs', to: 'logs' },
    { done: config.welcome.enabled && !!config.welcome.channelId, label: 'Ative as boas-vindas', to: 'boas-vindas' },
    { done: config.staff.staffRoles.length > 0, label: 'Escolha os cargos da staff', to: 'staff' },
    { done: config.moderation.modRoles.length > 0 || (config.moderation.roleRules ?? []).length > 0, label: 'Escolha o que cada cargo pode moderar', to: 'moderacao' },
    { done: config.staff.register.groups.length > 0, label: 'Monte os grupos de registro', to: 'registro' },
    { done: !!config.vip.vipRoleId || config.vip.tiers.some((t) => t.roleId), label: 'Dê um cargo aos níveis VIP', to: 'vip' },
    { done: (config.tickets.panels ?? []).some((p) => p.channelId) && config.tickets.staffRoles.length > 0, label: 'Monte o atendimento por ticket', to: 'tickets' },
    { done: config.instagram.channels.length > 0 || !!config.instagram.stories.channelId, label: 'Escolha os canais do Instagram', to: 'instagram' },
    { done: config.automod.enabled, label: 'Ligue os filtros de chat', to: 'protecao' },
    { done: config.protection.antiRaid.enabled, label: 'Ative o anti-raid', to: 'anti-raid' },
    { done: config.protection.antiNuke.enabled, label: 'Ative o anti-nuke', to: 'anti-nuke' },
  ].filter((c) => {
    // quem foi liberado só para algumas áreas vê só os passos delas
    const { item, area } = navItemOf(c.to);
    return canOpen(access, item, area) && inPlan(plan, area);
  });
  const progress = checklist.filter((c) => c.done).length;

  return (
    <div>
      <PageHeader icon={LayoutDashboard} title="Visão geral" description={`Resumo de ${guild.name} — ${planLine(plan)}.`} />
      <BotLanguage />

      {stats === null && (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      )}
      {stats === false && <Empty title="Não foi possível carregar as estatísticas" />}
      {stats && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatTile icon={Users} label="Membros" value={stats.members} delay={0} />
            <StatTile icon={Users} label="Com atividade" value={stats.tracked} delay={0.04} />
            <StatTile icon={Gem} label="VIPs ativos" value={stats.activeVips} delay={0.08} />
            <StatTile icon={MessageSquare} label="Mensagens contadas" value={stats.totalMessages} delay={0.12} />
            <StatTile icon={Mic} label="Horas em call" value={stats.totalVoiceHours} delay={0.16} />
          </div>

          <div className="grid gap-5 xl:grid-cols-[2fr_1fr]">
            <Card>
              <p className="font-bold">Comandos usados por dia</p>
              <p className="mb-4 text-xs text-muted">Últimos 14 dias</p>
              <UsageChart perDay={stats.usage.perDay} />
            </Card>
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <p className="font-bold">Configuração rápida</p>
                <span className="text-xs font-semibold text-muted">
                  {progress}/{checklist.length}
                </span>
              </div>
              <div className="mb-4 h-2 overflow-hidden rounded-full bg-surface-3">
                <motion.div initial={{ width: 0 }} animate={{ width: `${checklist.length ? (progress / checklist.length) * 100 : 100}%` }} transition={spring} className="h-full bg-brand" />
              </div>
              <div className="space-y-1">
                {checklist.map((c) => (
                  <Link key={c.label} to={c.to} className="group flex items-center gap-2.5 rounded-xl px-2 py-2 text-sm hover:bg-surface-2">
                    {c.done ? <CircleCheck className="size-4.5 text-ok" /> : <Circle className="size-4.5 text-muted" />}
                    <span className={c.done ? 'text-muted line-through' : 'text-soft'}>{c.label}</span>
                    <ArrowRight className="ml-auto size-4 text-muted opacity-0 transition group-hover:opacity-100" />
                  </Link>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            <Card className="md:col-span-1 xl:col-span-2">
              <p className="mb-4 font-bold">Comandos mais usados</p>
              {stats.usage.top.length ? <HBars rows={stats.usage.top.map((t) => ({ label: `/${t.command}`, value: t.total }))} unit="usos" /> : <p className="text-sm text-muted">Ninguém usou comandos ainda.</p>}
            </Card>
            <Card className="xl:col-span-2">
              <p className="mb-4 flex items-center gap-2 font-bold">
                <Gavel className="size-4 text-brand" /> Punições registradas
              </p>
              {stats.infractions.length ? <HBars rows={stats.infractions.map((t) => ({ label: ACTION_LABEL[t.type] ?? t.type, value: t.total }))} unit="" /> : <p className="text-sm text-muted">Nenhuma punição registrada.</p>}
            </Card>
            <Leaders title="Mais ricos" icon={Coins} rows={stats.topCoins} fmt={(v) => `${v.toLocaleString('pt-BR')} ${plainEmoji(config.appearance.buttonEmojis?.coin) || config.economy.currencyName}`} />
            <Leaders title="Movimentação" icon={Trophy} rows={stats.topStaff} fmt={(v) => `${v.toLocaleString('pt-BR')} pts`} />
            <Card className="md:col-span-2">
              <p className="mb-3 font-bold">Últimas ações de moderação</p>
              {stats.recent.length ? (
                <ul className="divide-y divide-line">
                  {stats.recent.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="rounded-md bg-surface-3 px-2 py-0.5 text-xs font-semibold">#{r.id}</span>
                      <span className="font-semibold">{ACTION_LABEL[r.type] ?? r.type}</span>
                      <span className="truncate text-muted">
                        {r.user.name} • {r.reason}
                      </span>
                      <span className="ml-auto shrink-0 text-xs text-muted">{new Date(r.created_at).toLocaleDateString('pt-BR')}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">Nada por aqui ainda.</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
