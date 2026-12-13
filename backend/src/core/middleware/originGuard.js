import { HttpError } from '../errors/HttpError.js';

// Browser mutation boundary. Cookie/session CSRF tokens are added in BC-01.
export function originGuard(origins) {
  const allowed = new Set(origins);
  return (req,res,next) => {
    const origin = req.get('origin');
    if ((origin && !allowed.has(origin)) || (!['GET','HEAD','OPTIONS'].includes(req.method) && !origin)) {
      return next(new HttpError(403, 'Request origin denied', undefined, 'CORS_ORIGIN_DENIED'));
    }
    next();
  };
}
