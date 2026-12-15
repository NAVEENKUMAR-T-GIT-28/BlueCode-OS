"use client";
import {useState} from 'react';
import {useFounderRead} from '../../shared/hooks/useFounderRead.js';
import {liveApiEnabled} from '../../config/passive.js';
import {RequestState} from '../dashboard/RequestState.jsx';
export function useFounderList(path,filters,limit=10){
 const query=new URLSearchParams(filters),key=query.toString();
 const [cursor,setCursor]=useState({key,page:1});
 const page=cursor.key===key?cursor.page:1;
 query.set('page',page);query.set('limit',limit);
 const request=useFounderRead(path+'?'+query);
 return {...request,page,limit,setPage:n=>setCursor({key,page:n}),rows:Array.isArray(request.data?.data)?request.data.data:[],total:request.data?.pagination?.total??null};
}
export function ListControls({list}){
 if(!list.enabled&&!liveApiEnabled)return null;
 if(list.isPending||list.error||!list.data)return <RequestState request={list} scope="results"/>;
 if(!Number.isSafeInteger(list.total)||list.total<0)return <p>Result count unavailable.</p>;
 return <nav aria-label="Result pages"><button disabled={list.page===1} onClick={()=>list.setPage(list.page-1)}>Previous</button><span> Page {list.page} </span><button disabled={list.page*list.limit>=list.total} onClick={()=>list.setPage(list.page+1)}>Next</button></nav>;
}
