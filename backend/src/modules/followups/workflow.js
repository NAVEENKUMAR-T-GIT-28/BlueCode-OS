import { config } from './config.js';

export async function advance(sequence, io, now = Date.now) {
  const { stage, status } = sequence;
  if (!['new','waiting','due'].includes(status)) return;
  if (![1,2,3].includes(stage)) throw new Error('Invalid follow-up stage');
  const schedule = (at, delay) => new Date(Date.parse(at) + delay * 1000).toISOString();
  if (status === 'new') {
    return io.save({ status:'waiting', next_at:schedule(sequence.original_sent_at, config.delays[0]) });
  }
  const due = Date.parse(sequence.next_at);
  if (!Number.isFinite(due)) throw new Error('Invalid follow-up schedule');
  if (due > now()) return;
  const inspection = await io.inspect();
  if (inspection.stop) return io.save({ status:inspection.stop, next_at:null });
  if(stage===3)return io.save({status:'completed_no_reply',next_at:null});
  if(!sequence.approved||!sequence.send_revision||sequence.send_revision!==sequence.revision_id){
    return io.save({status:'due',next_at:schedule(new Date(now()).toISOString(),config.delays[1]),review_until:null});
  }
  const submittedAt=await io.deliver(inspection);
  return io.save({stage:stage+1,status:'waiting',approved:false,send_revision:null,revision_id:null,
    [stage===1?'first_sent_at':'second_sent_at']:submittedAt,review_until:null,
    next_at:schedule(submittedAt,config.delays[1])});
}
