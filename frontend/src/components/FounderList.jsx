import {useState} from 'react';
import {useFounderRead,RequestState,live} from '../context/FounderContext';

export function useFounderList(path,filters,limit=25){
  const query=new URLSearchParams(filters);
  const key=query.toString();
  const [cursor,setCursor]=useState({key,page:1});
  const page=cursor.key===key?cursor.page:1;
  query.set('page',page);query.set('limit',limit);
  const request=useFounderRead(path+'?'+query);
  return {...request,page,setPage:n=>setCursor({key,page:n}),rows:request.data?.data??[],total:request.data?.pagination.total??0,limit};
}
export function ListControls({list}){
  if(!live)return null;
  if(list.loading||list.error)return <RequestState request={list}/>;
  if(list.total<=list.limit&&list.page===1)return null;
  return <nav aria-label="Result pages"><button className="button button-secondary" disabled={list.page===1} onClick={()=>list.setPage(list.page-1)}>Previous</button>
    <span> Page {list.page} of {Math.max(1,Math.ceil(list.total/list.limit))} </span>
    <button className="button button-secondary" disabled={list.page*list.limit>=list.total} onClick={()=>list.setPage(list.page+1)}>Next</button></nav>;
}
