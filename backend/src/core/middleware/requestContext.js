import { randomUUID } from 'node:crypto';

export function requestContext(req, res, next) {
  req.id = randomUUID();
  res.setHeader('x-request-id', req.id);
  res.setHeader('Cache-Control', 'no-store');
  next();
}
