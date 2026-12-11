import { Router } from 'express';
import { z } from 'zod';
import { wrap, parse, uuid } from '../../../shared/helpers.js';
import { requireGmail } from '../../../infrastructure/providers/gmail/client.js';
import { processMessage } from '../services/delivery.js';

const r = Router();
const body = z.string().trim().min(1).max(10000);
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('sync') }).strict(),
  z.object({ action: z.literal('send'), confirm: z.literal(true), to: z.string().email().max(254),
    subject: z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/), body }).strict(),
  z.object({ action: z.literal('reply'), confirm: z.literal(true), eventKey: z.string().min(1).max(200),
    requestId: uuid, body }).strict(),
]);

r.post('/messages/:id/sync', wrap(async (req, res) => {
  requireGmail();
  const input = parse(action, { action: 'sync', ...req.body });
  res.json(await processMessage(req.user.startupId, parse(uuid, req.params.id), input));
}));

export default r;
