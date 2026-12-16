import {normalizeObservedBand} from '../../../infrastructure/providers/hunter/criteria.js';
import { HttpError } from '../../../core/errors/HttpError.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const text = value => typeof value === 'string' && value.isWellFormed() && !value.includes('\0') && value.trim() ? value.trim() : null;

// Pure contract: callers must obtain remaining allowance from authoritative accounting.
// Schema 46 starts at 25. A v8 request UUID marks an explicitly smaller
// page across worker restarts without changing the reserved allowance bucket.
export function demoDiscoveryRequest(input){
 if(input?.requestedCount===undefined)return parseDiscoveryRequest(input);
 if(Object.hasOwn(input,'batchSize'))throw new HttpError(400,'Ambiguous quantity');
 const {requestedCount,...rest}=input;
 const result=parseDiscoveryRequest({...rest,batchSize:requestedCount===10?25:requestedCount});
 if((result.idempotencyKey[14]==='8')!==(requestedCount===10))throw new HttpError(400,'Refresh the search request.');
 return result;
}
export function pageLimit(job,limit){
 return job.requested_count===25&&job.request_key?.[14]==='8'?Math.min(limit,10):limit;
}
export function parseDiscoveryRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => !['icpId', 'batchSize', 'idempotencyKey'].includes(k)) ||
      typeof input.icpId !== 'string' || !uuid.test(input.icpId) ||
      typeof input.idempotencyKey !== 'string' || !uuid.test(input.idempotencyKey) ||
      ![25, 50, 100].includes(input.batchSize)) {
    throw new HttpError(400, 'Invalid discovery request', undefined, 'VALIDATION_ERROR');
  }
  return {icpId:input.icpId.toLowerCase(),idempotencyKey:input.idempotencyKey.toLowerCase(),requestedCount:input.batchSize};
}

export function discoveryRequest(input, remaining) {
  const request=parseDiscoveryRequest(input);
  if (!Number.isSafeInteger(remaining) || remaining < 0) {
    throw new HttpError(503, 'Discovery allowance unavailable', undefined, 'DISCOVERY_ALLOWANCE_UNKNOWN');
  }
  if (!remaining) throw new HttpError(429, 'Discovery allowance exhausted', undefined, 'DISCOVERY_ALLOWANCE_EXHAUSTED');
  return {...request,effectiveCount:Math.min(request.requestedCount,remaining)};
}

// Do not infer missing company names, type, expiry, or scores from a domain.
// Only fields already observed in the existing Hunter integration are mapped here.
export function normalizeDiscoveryCandidate(raw) {
  const domain = text(raw?.domain)?.toLowerCase();
  const company = text(raw?.organization);
  if (!domain || !domainPattern.test(domain) || !company) return null;
  return { domain, company, industry: text(raw.industry), location: text(raw.country),
    company_size: normalizeObservedBand(text(raw.headcount) ?? text(raw.company_size)), source: 'Hunter' };
}

export function rejectLegacyDiscovery() {
  throw new HttpError(503, 'Discovery is unavailable until durable jobs and provider accounting are integrated.',
    undefined, 'DISCOVERY_INTEGRATION_PENDING');
}
