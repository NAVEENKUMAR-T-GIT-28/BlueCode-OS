import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifyProspect} from '../src/ai/runtime/qualification.js';
const input={criteria:{industry:['IT'],geography:['India'],size:['11-50'],type:['B2B']},company:{industry:'IT',geography:'India',size:'11-50',type:'B2B',description:null},offering:'Web services',exclusions:{industry:[],geography:[],size:[],type:[]}};
const base={user:{id:'actor',startupId:'tenant'},prospectId:'p',icpId:'i',revision:'2026-01-01',requestKey:'r',input,env:{},engine:{execute:()=>{throw Error('unexpected dispatch')}}};
test('missing evidence persisted without inference',async()=>{const calls=[];const r=await qualifyProspect({...base,db:{rpc:async(n,a)=>{calls.push([n,a]);return {data:calls.length===1?'eid':'insufficient_data'};}}});assert.equal(r.status,'insufficient_data');assert.equal(calls[1][1].result.fitScore,null);assert.equal(calls[0][1].sid,'tenant');});
test('duplicate reservation prevents execution',async()=>{await assert.rejects(qualifyProspect({...base,db:{rpc:async()=>({error:{message:'duplicate'}})}}),/EVALUATION_RPC_REJECTED/);});
test('lost persistence response never retries',async()=>{let n=0;await assert.rejects(qualifyProspect({...base,db:{rpc:async()=>{if(++n===1)return {data:'eid'};throw Error('lost');}}}),/EVALUATION_RPC_UNCERTAIN/);assert.equal(n,2);});
