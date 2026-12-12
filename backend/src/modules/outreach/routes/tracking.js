import { Router } from 'express';
import { db } from '../../../infrastructure/database/supabase.js';
import { wrap, ok, parse, HttpError, uuid } from '../../../shared/helpers.js';

const r = Router();
const gif = Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64');
r.get(['/open/:token.gif', '/click/:token/:link'], wrap(async (req, res) => {
  const token = parse(uuid, req.params.token);
  const click = req.params.link !== undefined;
  const message = ok(await db.from('mail_messages').select('id,links').eq('tracking_token', token).maybeSingle());
  const destination = click && /^\d{1,4}$/.test(req.params.link) && message?.links[Number(req.params.link)];
  if (click && !/^https?:\/\//i.test(destination || '')) throw new HttpError(404, 'Unknown tracked link.');
  if (message) ok(await db.from('mail_observations').upsert({ message_id: message.id,
    event_key: click ? 'click:' + req.params.link : 'open', kind: click ? 'CLICKED' : 'OPENED', excerpt: click ? new URL(destination).hostname : null },
    { onConflict: 'message_id,event_key', ignoreDuplicates: true }));
  res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer');
  if (click) return res.redirect(302, destination);
  res.type('image/gif').send(gif);
}));

export default r;
