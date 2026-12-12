import {createEngine} from '../../../ai/engine.js';
import {createAiUsage} from '../../../ai/usage.js';
import {aiError} from '../../../ai/errors.js';
import {HttpError} from '../../../core/errors/HttpError.js';

export const draftStatuses=['draft','drafted','DRAFTED','needs review'];

export async function generateDraft(db,user,id,config,signal) {
  const {accounting,actor}=await createAiUsage({db,userId:user.id});
  if (user.startupId!==actor.startupId) throw aiError('AI_ACCESS_DENIED');
  const {data:draft,error}=await db.from('outreach')
    .select('id,updated_at,status,prospects!inner(company),startup_id')
    .eq('id',id).eq('startup_id',actor.startupId).eq('prospects.startup_id',actor.startupId).maybeSingle();
  if (error) throw aiError('AI_USAGE_RECORD_FAILED');
  if (!draft) throw new HttpError(404,'Draft not found');
  if (!draftStatuses.includes(draft.status)) throw aiError('AI_DRAFT_CHANGED');
  const profile=await db.from('startups').select('product').eq('id',actor.startupId).single();
  if (profile.error) throw aiError('AI_USAGE_RECORD_FAILED');
  const baseKey='outreach.generate:'+draft.id;
  const previous=await db.from('usage_events').select('id,outcome,operation_key')
    .eq('startup_id',actor.startupId).eq('user_id',actor.userId)
    .like('operation_key',baseKey+'%').order('id',{ascending:false}).limit(1).maybeSingle();
  if (previous.error) throw aiError('AI_USAGE_RECORD_FAILED');
  if (previous.data && previous.data.outcome!=='failed') throw aiError('AI_DUPLICATE_RUN');
  // All requests observing the same terminal failure compete for one successor.
  const operationKey=previous.data?baseKey+':after:'+previous.data.id:baseKey;
  let saved;
  const engine=createEngine({config,accounting,authorize:()=>draft.startup_id===actor.startupId,
    async persist({provider,model,output}) {
      try {
        const result=await db.from('outreach').update({...output,draft_provider:provider,
          draft_model:model,draft_generated_at:new Date().toISOString()})
          .eq('id',id).eq('startup_id',actor.startupId).eq('updated_at',draft.updated_at)
          .in('status',draftStatuses).select().maybeSingle();
        if (result.error) throw aiError('AI_DRAFT_SAVE_UNCERTAIN');
        saved=result.data;
      } catch { throw aiError('AI_DRAFT_SAVE_UNCERTAIN'); }
      if (!saved) throw aiError('AI_DRAFT_CHANGED');
    }});
  await engine.execute({workflow:'outreach.generate',actor,operationKey,signal,
    input:{company:draft.prospects.company.slice(0,300),product:(profile.data.product??'').slice(0,300),tone:'professional'}});
  return saved;
}
