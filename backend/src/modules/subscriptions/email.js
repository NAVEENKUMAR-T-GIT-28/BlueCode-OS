import {randomUUID} from 'node:crypto';
import {HttpError} from '../../core/errors/HttpError.js';

// Server-side adapter. Only provider evidence may settle an attempted dispatch.
export function emailAccounting(db,user,revisionId) {
  async function call(action,details,expected) {
    const {data,error}=await db.rpc('email_accounting',{
      sid:user.startupId,actor:user.id,revision_id:revisionId,action,details
    });
    if(error || typeof data!=='string') throw new HttpError(503,'Email accounting unavailable.');
    if(!expected.includes(data)) throw new HttpError(409,'Email operation unavailable.',undefined,
      ['NOT_APPROVED','SUBSCRIPTION_REQUIRED','ALLOWANCE_EXHAUSTED','SERVICE_LIMIT_REACHED','COST_BOUND_REQUIRED'].includes(data)?data:'EMAIL_BLOCKED');
    return data;
  }
  const settlement=['settled','duplicate','reconciled'];
  return Object.freeze({
    reserve:estimate=>call('reserve',{estimate},['reserved','duplicate']),
    cancel:()=>call('cancel',{},settlement),
    async claim(){
      const claim=randomUUID();
      await call('claim',{claim},['claimed']);
      return claim;
    },
    uncertain:claim=>call('uncertain',{claim},settlement),
    failed:(claim,proof,cost)=>call('failed',{claim,proof,cost},settlement),
    accepted:(claim,receipt,cost)=>call('confirmed',{claim,gmail_id:receipt.id,thread_id:receipt.threadId,cost},settlement)
  });
}
