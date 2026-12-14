import { Router } from 'express';
import { db } from '../../../infrastructure/database/supabase.js';
import { wrap, ok, parse, HttpError, uuid } from '../../../shared/helpers.js';

import { trackedDestination, recordObservation } from '../services/tracking.js';

const okResult = async query => ok(await query);
const r = Router();
const gif = Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64');
r.get(['/open/:token.gif', '/click/:token/:link'], wrap(async (req, res) => {
  const token = parse(uuid, req.params.token);
  const click = req.params.link !== undefined;
  const message = ok(await db.from('mail_messages').select('id,links').eq('tracking_token', token).eq('submission','SUBMITTED').maybeSingle());
  const destination = click ? trackedDestination(message?.links, req.params.link) : null;
  if (click && !destination) throw new HttpError(404, 'Unknown tracked link.');
  if (message) await recordObservation(message, click ? req.params.link : null, destination,
    row => okResult(db.from('mail_observations').upsert(row,
      { onConflict: 'message_id,event_key', ignoreDuplicates: true })));
  res.set('Cache-Control','no-store').set('Referrer-Policy','no-referrer').set('Cross-Origin-Resource-Policy','cross-origin');
  if (click) return res.redirect(302, destination);
  res.type('image/gif').send(gif);
}));

export default r;
