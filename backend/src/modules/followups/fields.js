export const queueFields = [
  'id,outreach_id,original_sent_at,stage,revision_id,send_revision,status,approved,first_body,final_body',
  'first_sent_at,second_sent_at,next_at,last_error',
  'original:mail_messages!followup_sequences_original_id_fkey(subject,recipient,thread_id)',
  'outreach(id,subject,status,prospect_id,prospects(company,domain,decision_makers(name,email,position)))',
].join(',');

export const inspectionFields = 'lease_id,original:mail_messages!followup_sequences_original_id_fkey(recipient),outreach(status,prospects(domain,pipeline_status,ui,decision_makers(email)))';
