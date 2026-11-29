import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../../infrastructure/database/supabase.js';
import { wrap, ok, parse, HttpError, findOwned, uuid } from '../../../shared/helpers.js';
import { mailConfig, requireGmail, authorization, verifyState, tokenRequest, checkGrant, gmail, seal } from '../../../infrastructure/providers/gmail/client.js';
import { send, syncThread } from '../services/delivery.js';

const r = Router();
r.get('/mailbox', wrap(async (req, res) => {
  const config = mailConfig();
  const connection = config.mode === 'GMAIL_API' && ok(await db.from('mailbox_connections').select('email,connected')
    .eq('startup_id', req.user.startupId).eq('provider','google').maybeSingle());
  res.json({ ...config, connected: Boolean(connection?.connected), email: connection?.email || null,
    trackingLocal: /^https?:\/\/(localhost|127\.0\.0\.1)(?:[:/]|$)/i.test(process.env.PUBLIC_TRACKING_URL || ''), trackingEnabled: Boolean(process.env.PUBLIC_TRACKING_URL) });
}));
r.delete('/mailbox', wrap(async (req, res) => {
  ok(await db.from('mailbox_connections').update({ connected: false, email: null, gmail_refresh_cipher: null, updated_at: new Date().toISOString() })
    .eq('startup_id', req.user.startupId).eq('provider', 'google'));
  res.sendStatus(204);
}));
const gmailReady = (_req, _res, next) => { requireGmail(); next(); };
r.get('/mailbox/oauth/start', gmailReady, (req, res) => res.set('Cache-Control','no-store').json(authorization(req.user)));
r.post('/mailbox/oauth/complete', gmailReady, wrap(async (req, res) => {
  const { state, code } = parse(z.object({ state: z.string().max(2000), code: z.string().min(1).max(2000) }), req.body);
  verifyState(state, req.user);
  const tokens = await tokenRequest({ code, redirect_uri: process.env.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' });
  checkGrant(tokens);
  const profile = await gmail(tokens.access_token, 'profile');
  const email = parse(z.string().email(), profile.emailAddress);
  ok(await db.from('mailbox_connections').upsert({ startup_id: req.user.startupId, provider: 'google', email,
    connected: true, gmail_refresh_cipher: seal(tokens.refresh_token, req.user.startupId), updated_at: new Date().toISOString() }));
  res.json({ connected: true, email });
}));
r.get('/messages', wrap(async (req, res) => {
  const page = parse(z.coerce.number().int().min(1).max(100000), req.query.page || 1);
  const rows = ok(await db.from('mail_messages')
    .select('id,outreach_id,sender,recipient,subject,submission,thread_id,created_at,mail_observations(event_key,kind,excerpt,observed_at)')
    .eq('startup_id', req.user.startupId).order('created_at', { ascending:false }).order('id').range((page-1)*25, page*25-1));
  res.json({ messages: rows, page });
}));
const sendFields = z.object({ to:z.string().email().max(254), subject:z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
  body:z.string().trim().min(1).max(10000), requestId:uuid.optional(), draftId:z.string().min(1).max(120).optional(), confirm:z.literal(true) });
r.post('/messages', gmailReady, wrap(async (req,res) => {
  if (req.body?.parentMessageId) return sendReply(req, res);
  const input = parse(sendFields, req.body);
  const sid = req.user.startupId;
  let key;
  if (input.draftId) {
    const query = () => db.from('outreach').select('id,subject,body,status,prospects(decision_makers(email,is_primary))').eq('startup_id',sid);
    let draft = ok(await query().eq('client_ref',input.draftId).maybeSingle());
    if (!draft && uuid.safeParse(input.draftId).success) draft = ok(await query().eq('id',input.draftId).maybeSingle());
    if (!draft) throw new HttpError(404, 'Outreach draft not found.');
    key = 'outreach:' + draft.id;
    const previous = ok(await db.from('mail_messages').select('id,submission')
      .eq('startup_id', sid).eq('request_key', key).maybeSingle());
    if (previous) return res.json(previous);
    const contacts = draft.prospects?.decision_makers || [];
    const contact = contacts.find(c => c.is_primary) || contacts[0];
    if (!/^approved\b/i.test(draft.status) || draft.subject !== input.subject || draft.body !== input.body ||
      contact?.email?.toLowerCase() !== input.to.toLowerCase()) throw new HttpError(409,'Save and approve the current draft and recipient before sending.');
    input.outreachId = draft.id;
  } else {
    key = 'compose:' + parse(uuid, input.requestId);
  }
  res.json(await send(sid, input, key, null, input.outreachId || null));
}));
r.post('/messages/:id/sync', gmailReady, wrap(async (req,res) => {
  const message = await findOwned('mail_messages',parse(uuid, req.params.id),req.user.startupId);
  await syncThread(req.user.startupId, message);
  const refreshed = await findOwned('mail_messages', message.id, req.user.startupId,
    'id,outreach_id,subject,recipient,submission,created_at,mail_observations(event_key,kind,excerpt,observed_at)');
  res.json({ synced: true, message: refreshed });
}));
async function sendReply(req, res) {
  const sid = req.user.startupId;
  const message = await findOwned('mail_messages',parse(uuid,req.body.parentMessageId),sid);
  const input = parse(z.object({ eventKey:z.string().min(1).max(200), body:z.string().trim().min(1).max(10000), confirm:z.literal(true), requestId:uuid }),req.body);
  const incoming = ok(await db.from('mail_observations').select('reply_header').eq('message_id',message.id)
    .eq('event_key',input.eventKey).eq('kind','REPLIED').maybeSingle());
  if (!incoming) throw new HttpError(404,'Reply not found.');
  const subject = /^re:/i.test(message.subject) ? message.subject : 'Re: ' + message.subject;
  res.json(await send(sid, { to:message.recipient, subject, body:input.body }, 'reply:' + input.requestId, { ...message, ...incoming }));
}

export default r;
