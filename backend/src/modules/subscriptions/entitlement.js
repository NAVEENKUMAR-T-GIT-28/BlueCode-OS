import {db} from '../../infrastructure/database/supabase.js';
import {ok,HttpError,wrap} from '../../shared/helpers.js';
const identity=user=>({sid:user.startupId,actor:user.id});
export const usage=async user=>ok(await db.rpc('founder_allowance_usage',identity(user)));
export const requireEntitlement=wrap(async(req,res,next)=>{if(!(await usage(req.user)).active)throw new HttpError(403,'Active subscription required',undefined,'SUBSCRIPTION_REQUIRED');next();});
export async function reserve(user,{operationKey,category,units,estimatedCost}){
 const state=ok(await db.rpc('reserve_allowance',{...identity(user),op:operationKey,category,amount:units,estimate:estimatedCost}));
 if(state==='reserved')return true;
 if(state==='duplicate')return false;
 if(['SUBSCRIPTION_REQUIRED','ALLOWANCE_EXHAUSTED','SERVICE_LIMIT_REACHED'].includes(state))throw new HttpError(403,'Operation unavailable under current entitlement',undefined,state);
 throw new HttpError(503,'Reservation unavailable');
}
export const settle=async(user,{operationKey,state,units,actualCost})=>ok(await db.rpc('settle_allowance',{...identity(user),op:operationKey,final_state:state,consumed:units,actual:actualCost}));
