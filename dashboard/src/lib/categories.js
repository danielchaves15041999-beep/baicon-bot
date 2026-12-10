import { Palette, Coins, Crown, Info, Shield, ShieldCheck, MessageCircle, Users, UsersRound, Wrench, Gem, MousePointerClick, LifeBuoy, Gamepad2 } from 'lucide-react';

export const CATEGORY_META = {
  aparencia: { icon: Palette, color: '#f472b6' },
  economia: { icon: Coins, color: '#facc15' },
  familia: { icon: UsersRound, color: '#fb7185' },
  primeiradama: { icon: Crown, color: '#fbbf24' },
  informativo: { icon: Info, color: '#60a5fa' },
  moderacao: { icon: Shield, color: '#f87171' },
  protecao: { icon: ShieldCheck, color: '#d4ff3f' },
  social: { icon: MessageCircle, color: '#34d399' },
  staff: { icon: Users, color: '#a78bfa' },
  ticket: { icon: LifeBuoy, color: '#5aa9ff' },
  utilitarios: { icon: Wrench, color: '#94a3b8' },
  vip: { icon: Gem, color: '#e879f9' },
  fivem: { icon: Gamepad2, color: '#fb923c' },
  contexto: { icon: MousePointerClick, color: '#22d3ee' },
};

export const LEVEL_LABEL = {
  everyone: 'Todos',
  staff: 'Staff',
  mod: 'Moderação',
  admin: 'Administração',
  vip: 'Gerente de VIP',
  partnership: 'Parcerias',
  announcer: 'Anunciante',
  verifier: 'Verificador',
  owner: 'Desenvolvedor',
};
