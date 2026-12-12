import { config } from './config.js';

export async function advance(sequence, io, now = Date.now) {
  const { stage, status } = sequence;
  if (!['new','waiting','due'].includes(status)) return;
  const schedule = (at, delay) => new Date(Date.parse(at) + delay * 1000).toISOString();
  if (status === 'new') {
    return io.save({ status:'waiting', next_at:schedule(sequence.original_sent_at, config.delays[0]) });
  }
  if (Date.parse(sequence.next_at) > now()) return;
  const inspection = await io.inspect();
  if (inspection.stop) return io.save({ status:inspection.stop, next_at:null });
  if (stage >= 2 || (sequence.review_until && Date.parse(sequence.review_until) <= now())) {
    return io.save({status:'completed_no_reply', next_at:null});
  }
  if (!sequence.approved) {
    const deadline = schedule(new Date(now()).toISOString(), config.delays[1]);
    return io.save({status:'due', parent_message_header:inspection.previous?.reply_header, review_until:deadline, next_at:deadline});
  }
  const submittedAt = await io.deliver(inspection);
  return io.save({stage:2, status:'waiting', first_sent_at:submittedAt, review_until:null,
    next_at:schedule(submittedAt, config.delays[1])});
}
