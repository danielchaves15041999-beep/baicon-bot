// API pública do draft de LoL (a página /draft/:id do site). Sem login: quem é quem vem do link
// (?t= do Time 1, do Time 2 ou de quem organizou; sem t = só assiste).
import { Router } from 'express';
import { getDraft, saveDraft, tick, roleOf, teamAction, runHost, publicView, championsPayload, loadChampions, gameOf } from '../modules/draft.js';

const HOST_ACTIONS = new Set(['start', 'reset', 'winner', 'undo', 'format', 'reshuffle', 'swap', 'end']);
const TEAM_ACTIONS = new Set(['ready', 'hover', 'lock', 'swap']);

/** Tempo da ação acabou enquanto ninguém olhava: anda o draft antes de responder. */
function fresh(d) {
  const before = gameOf(d).phase;
  if (tick(d)) saveDraft(d, { discord: gameOf(d).phase !== before });
  return d;
}

export function draftRouter() {
  const r = Router();

  r.get('/champions', async (req, res) => {
    await loadChampions();
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(championsPayload());
  });

  r.get('/:id', (req, res) => {
    const d = getDraft(req.params.id);
    if (!d) return res.status(404).json({ error: 'Esse draft não existe (ou já foi apagado).' });
    fresh(d);
    const role = roleOf(d, req.query.t);
    res.set('Cache-Control', 'no-store');
    if (req.query.v && Number(req.query.v) === d.v) return res.json({ same: true, v: d.v, now: Date.now() });
    res.json(publicView(d, role));
  });

  r.post('/:id/team', (req, res) => {
    const d = getDraft(req.params.id);
    if (!d) return res.status(404).json({ error: 'Esse draft não existe.' });
    const { t, action, ...body } = req.body ?? {};
    if (!TEAM_ACTIONS.has(action)) return res.status(400).json({ error: 'Ação desconhecida.' });
    const role = roleOf(d, t);
    if (!role.team) return res.status(403).json({ error: 'Este link é só para assistir.' });
    fresh(d);
    const out = teamAction(d, role, action, body);
    if (out.error) return res.status(400).json({ error: out.error });
    saveDraft(d, { discord: !!out.discord });
    res.json(publicView(d, role));
  });

  r.post('/:id/host', (req, res) => {
    const d = getDraft(req.params.id);
    if (!d) return res.status(404).json({ error: 'Esse draft não existe.' });
    const { t, action, ...body } = req.body ?? {};
    if (!HOST_ACTIONS.has(action)) return res.status(400).json({ error: 'Ação desconhecida.' });
    const role = roleOf(d, t);
    if (!role.host) return res.status(403).json({ error: 'Só quem começou o draft pode fazer isso.' });
    fresh(d);
    const out = runHost(d, action, body);
    if (out.error) return res.status(400).json({ error: out.error });
    res.json({ ...publicView(d, role), msg: out.msg ?? null });
  });

  return r;
}
