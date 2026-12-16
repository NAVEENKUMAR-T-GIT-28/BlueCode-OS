export const factLabels={industry:'Industry',location:'Country',company_size:'Employee band',company_type:'Legal company type',description:'Company description'};
export function citation(value){const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.href.length>2048)throw Error('Use a valid HTTPS source URL without credentials.');return url.href;}
export function evidenceForm(record){return Object.fromEntries([...Object.keys(factLabels),'sourceUrl'].map(k=>[k,(k==='sourceUrl'?record?.evidence?.sourceUrl:record?.evidence?.fields?.[k])??'']));}
export function evidencePayload(version,form){if(typeof version!=='string'||!version.length||version.length>80)throw Error('Reload evidence before saving.');const input={sourceUrl:citation(form.sourceUrl)};for(const k of Object.keys(factLabels)){const raw=form[k];if(raw==null)continue;if(typeof raw!=='string'||raw.includes('\0'))throw Error('Invalid '+factLabels[k]);const value=raw.trim();if(value.length>(k==='description'?1200:200))throw Error(factLabels[k]+' is too long.');if(value)input[k]=value;}if(Object.keys(input).length===1)throw Error('Enter at least one company fact.');return {version,input};}
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function recoveryPayload(row,profile,record){if(row?.status!=='insufficient_data'||row.mode!=='icp_fit_only'||!uuid(row.id)||!uuid(row.evaluation_id)||!uuid(row.icp_id)||profile?.id!==row.icp_id||!profile.is_approved||!profile.approved_at||profile.approved_at!==profile.updated_at||record?.evidence?.status!=='founder_supplied_unverified'||!record.evidence.suppliedAt?.endsWith('Z'))return null;return {icpId:row.icp_id,previousId:row.evaluation_id,suppliedAt:record.evidence.suppliedAt,revision:profile.approved_at};}

export function evaluationNotice(row,profile,record){
 const fit=record?.fit;
 if(fit?.uncertain)return 'AI execution uncertain. Reconciliation required. Do not retry.';
 const status=fit?.status??row.status;
 if(status==='fit_processing')return 'Evaluation processing. Reload saved evidence to check progress.';
 if(status==='qualified')return 'Qualified. Review the result in Leads.';
 if(status==='failed')return 'Evaluation failed. Review qualification history before proceeding.';
 if(status==='fit_failed'||status==='not_qualified')return 'Not qualified. Only insufficient-data results can be re-evaluated.';
 if(status!=='insufficient_data'||record?.fit===null)return 'No eligible insufficient-data evaluation. Refresh results.';
 if(fit&&fit.id!==row.evaluation_id)return 'Evaluation changed. Refresh results to view the latest evaluation.';
 if(!record?.evidence)return 'Save company evidence before evaluation.';
 if(fit?.owned===false)return 'Save your own evidence before evaluation.';
 if(!recoveryPayload(row,profile,record))return 'Check the approved ICP revision and saved evidence.';
 if(fit?.incomplete)return 'Complete all five company facts before evaluation.';
 if(fit?.unchanged&&fit.revision===profile.approved_at)return 'Insufficient evidence. The effective facts have not changed. Change the effective company facts; real provider observations take precedence.';
 return '';
}
