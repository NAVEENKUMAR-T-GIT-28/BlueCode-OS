import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../infrastructure/database/supabase.js';
import { requireAuth } from '../../core/middleware/auth.js';
import { wrap, parse, ok, uuid, findOwned } from '../../shared/helpers.js';
import { mountReads } from './reads.js';
import { profile, saveProfile, documents } from './profile.js';

const r=Router();
// Existing endpoints retain their contracts unless the caller opts into the Founder view.
const projection=(req,res,next)=>req.query.view==='founder'?next():next('route');
for(const path of ['/startup','/settings']){
  const middleware=path==='/startup'?[projection,requireAuth]:[requireAuth];
  r.get(path,...middleware,wrap(async(req,res)=>res.json(await profile(req.user,path==='/settings'))));
  r.patch(path,...middleware,wrap(async(req,res)=>res.json(await saveProfile(req.user,req.body))));
}
r.get('/documents',requireAuth,wrap(async(req,res)=>{
  const sid=req.user.startupId;
  const [docs,startup]=await Promise.all([documents(sid),req.query.view==='outreach'
    ? db.from('startups').select('portfolioUrl:portfolio_url,portfolioLinkName:portfolio_link_name').eq('id',sid).single().then(ok) : null]);
  res.json({documents:docs,...(startup&&{startup})});
}));
r.get('/icp',projection,requireAuth,wrap(async(req,res)=>{
  const sid=req.user.startupId;
  const [icp,startup,docs]=await Promise.all([
    db.from('icps').select('id,name,industries,company_size,geography,roles,pain_points,exclusions,target_company_types,is_approved')
      .eq('startup_id',sid).order('created_at',{ascending:false}).order('id').limit(1).maybeSingle().then(ok),
    db.from('startups').select('product,website,geography,problemSolved:problem_solved').eq('id',sid).single().then(ok),
    db.from('documents').select('id,name').eq('startup_id',sid).order('uploaded_at').order('id').then(ok)
  ]);
  res.json({icp,startup,documents:docs});
}));
r.get('/documents/:id',requireAuth,wrap(async(req,res)=>{
  const id=parse(uuid,req.params.id);
  res.json({document:await findOwned('documents',id,req.user.startupId,'id,name,type:mime_type,dataUrl:content_data')});
}));
for(const [method,path,op] of [['post','/documents','add'],['put','/documents/:id','replace'],['delete','/documents/:id','remove']]){
  r[method](path,requireAuth,wrap(async(req,res)=>{
    const change={op,...(req.params.id&&{id:parse(uuid,req.params.id)}),...(op!=='remove'&&{document:req.body})};
    await saveProfile(req.user,{documentChanges:[change]});
    if(op==='remove') return res.status(204).end();
    let q=db.from('documents').select('id,clientRef:client_ref').eq('startup_id',req.user.startupId);
    q=op==='add'?q.eq('client_ref',req.body.id):q.eq('id',req.params.id);
    res.status(op==='add'?201:200).json({document:ok(await q.single())});
  }));
}
// Sample approval quotas and scheduled batches have no live Founder contract.
for (const path of ['/outreach/sample-drafts','/outreach/batches']) {
  r.get(path,requireAuth,(_req,res)=>res.status(501).json({
    approvalsAvailable:false,code:'FOUNDER_CAMPAIGN_UNAVAILABLE',
    error:'Founder sample approvals and batch scheduling are unavailable.'
  }));
}
mountReads(r,projection);
export default r;
