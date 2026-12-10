import { ScrollText, Gavel, MessageSquare, UserPlus, Mic, Users, Coins, Gem } from 'lucide-react';
import { motion } from 'motion/react';
import { useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker } from '../../components/pickers.jsx';
import { PageHeader, spring } from '../../components/ui.jsx';

const TYPES = [
  { key: 'moderation', label: 'Moderação', hint: 'Bans, castigos, advertências, denúncias e alterações pela dashboard', icon: Gavel },
  { key: 'messages', label: 'Mensagens', hint: 'Mensagens apagadas/editadas, limpezas e tellonym anônimo', icon: MessageSquare },
  { key: 'members', label: 'Entradas e saídas', hint: 'Quem entrou e saiu do servidor', icon: UserPlus },
  { key: 'voice', label: 'Voz', hint: 'Entradas, saídas e trocas de canal de voz', icon: Mic },
  { key: 'staff', label: 'Staff', hint: 'Registros, recrutamentos, migrações, verificações e pontos', icon: Users },
  { key: 'economy', label: 'Economia', hint: 'Transferências, compras na loja e ajustes de moedas', icon: Coins },
  { key: 'vip', label: 'VIP', hint: 'VIPs concedidos, expirados e tags editadas', icon: Gem },
];

export default function Logs() {
  const s = useSection('logs');
  return (
    <div>
      <PageHeader icon={ScrollText} title="Logs" description="Escolha um canal para cada tipo de registro. Sem canal = desligado." />
      <div className="grid gap-4 md:grid-cols-2">
        {TYPES.map((t, i) => (
          <motion.div key={t.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.04 }} className="rounded-2xl border border-line bg-surface/70 p-5">
            <div className="mb-3 flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-md border border-line-2 text-brand">
                <t.icon className="size-5" />
              </div>
              <div>
                <p className="font-bold">{t.label}</p>
                <p className="text-xs text-muted">{t.hint}</p>
              </div>
              <span className={`ml-auto mt-1 size-2.5 shrink-0 rounded-full ${s.draft[t.key] ? 'bg-ok shadow-[0_0_10px] shadow-ok' : 'bg-line-2'}`} />
            </div>
            <ChannelPicker value={s.draft[t.key]} onChange={(v) => s.set(t.key, v)} placeholder="Desligado" />
          </motion.div>
        ))}
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
