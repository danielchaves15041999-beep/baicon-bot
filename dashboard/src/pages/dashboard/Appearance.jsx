import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { Palette, Upload, Trash2, Save, Sparkles } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { api, fileToDataUri } from '../../lib/api.js';
import { useToast, useApp } from '../../lib/context.jsx';
import { Button, Field, Input, PageHeader, Section, Textarea, Badge } from '../../components/ui.jsx';

function ImageDrop({ label, current, onPick, onRemove, wide }) {
  const ref = useRef(null);
  return (
    <Field label={label}>
      <div className="flex items-center gap-3">
        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => ref.current?.click()}
          className={`relative grid shrink-0 place-items-center overflow-hidden border-2 border-dashed border-line-2 bg-surface-2 text-muted hover:border-brand ${wide ? 'h-24 w-56 rounded-2xl' : 'size-24 rounded-full'}`}
        >
          {current ? <img src={current} alt="" className="size-full object-cover" /> : <Upload className="size-6" />}
        </motion.button>
        <div className="flex flex-col gap-2">
          <Button size="sm" variant="secondary" icon={Upload} onClick={() => ref.current?.click()}>
            Enviar imagem
          </Button>
          <Button size="sm" variant="ghost" icon={Trash2} onClick={onRemove}>
            Usar padrão
          </Button>
        </div>
        <input
          ref={ref}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) onPick(await fileToDataUri(f), f);
            e.target.value = '';
          }}
        />
      </div>
    </Field>
  );
}

export default function Appearance() {
  const { guild, bot, setBot, plan } = useGuild();
  const profileOk = plan?.appearance !== false; // o plano do servidor inclui mudar o perfil do bot?
  const { info } = useApp();
  const toast = useToast();
  const s = useSection('appearance');
  const [profile, setProfile] = useState({ nick: bot.nick ?? '', bio: '', avatar: undefined, banner: undefined });
  const [saving, setSaving] = useState(false);

  const preview = {
    avatar: profile.avatar === null ? bot.defaultAvatar : profile.avatar ?? bot.avatar ?? bot.defaultAvatar,
    banner: profile.banner === null ? null : profile.banner ?? bot.banner,
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const body = { nick: profile.nick || null };
      if (profile.bio) body.bio = profile.bio;
      if (profile.avatar !== undefined) body.avatar = profile.avatar;
      if (profile.banner !== undefined) body.banner = profile.banner;
      const res = await api(`/guilds/${guild.id}/appearance`, { method: 'POST', body });
      setBot(res.bot);
      setProfile((p) => ({ ...p, avatar: undefined, banner: undefined }));
      toast.ok('Perfil do bot atualizado neste servidor!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const tooBig = (f) => f.size > 8 * 1024 * 1024 && (toast.error('Imagem muito grande (máx. 8 MB).'), true);

  return (
    <div className="space-y-5">
      <PageHeader icon={Palette} title="Aparência" description="Perfil do bot exclusivo deste servidor e a cor das mensagens.">
        <Badge tone={profileOk ? 'brand' : 'warn'}>
          <Sparkles className="size-3" /> {profileOk ? `Incluído no plano ${plan?.name ?? ''}` : `Perfil fora do plano ${plan?.name ?? ''}`}
        </Badge>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Section title="Perfil do bot neste servidor" description="Usa o recurso novo do Discord de perfil por servidor: avatar, banner, nome e bio só aqui.">
          <Field label="Nome no servidor" hint="Deixe vazio para usar o nome padrão.">
            <Input value={profile.nick} maxLength={32} placeholder={bot.username} onChange={(e) => setProfile({ ...profile, nick: e.target.value })} />
          </Field>
          <Field label="Bio (sobre mim)" hint="Até 190 caracteres. Vazio mantém a atual.">
            <Textarea rows={3} maxLength={190} value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} placeholder="Bot oficial do servidor ✨" />
          </Field>
          <ImageDrop label="Avatar" current={preview.avatar} onPick={(d, f) => !tooBig(f) && setProfile({ ...profile, avatar: d })} onRemove={() => setProfile({ ...profile, avatar: null })} />
          <ImageDrop wide label="Banner" current={preview.banner} onPick={(d, f) => !tooBig(f) && setProfile({ ...profile, banner: d })} onRemove={() => setProfile({ ...profile, banner: null })} />
          {!profileOk && (
            <p className="rounded-md border border-warn/50 px-3 py-2 text-sm text-warn">
              Mudar o perfil do bot não está no plano deste servidor. <Link to={`/dashboard/${guild.id}/plano`} className="font-bold underline">Ver planos</Link>
            </p>
          )}
          <Button icon={Save} loading={saving} onClick={saveProfile} disabled={!profileOk}>
            Aplicar no Discord
          </Button>
        </Section>

        <div className="space-y-5">
          <Section title="Pré-visualização">
            <div className="overflow-hidden rounded-2xl border border-line bg-[#111214]">
              <div className="h-24" style={{ background: preview.banner ? `center/cover url(${preview.banner})` : s.draft.accentColor }} />
              <div className="px-4 pb-4">
                <img src={preview.avatar} alt="" className="-mt-10 size-20 rounded-full border-[6px] border-[#111214] object-cover" />
                <p className="mt-2 text-lg font-bold">{profile.nick || bot.nick || info?.name || bot.username}</p>
                <p className="text-sm text-muted">{bot.username}</p>
                {profile.bio && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-sm text-soft">{profile.bio}</p>}
              </div>
            </div>
          </Section>
          <Section title="Cores das mensagens" description="A cor principal, a dos avisos e a de cada sistema ficam numa página só.">
            <div className="flex items-center gap-3 rounded-md border border-line bg-[#2b2d31] p-3" style={{ borderLeft: `4px solid ${s.draft.accentColor}` }}>
              <p className="flex-1 text-sm text-soft">Cor principal agora: <b className="font-mono text-paper">{s.draft.accentColor}</b></p>
              <Button as={Link} to="../cores" size="sm" variant="secondary">
                Abrir Cores
              </Button>
            </div>
          </Section>
        </div>
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
