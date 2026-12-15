// Fixture reads and isolated mock reads do not grant provider permissions.
export function discoveryReadState(query,path,mockEnabled=false){
 const enabled=!!path&&(query.enabled===true||(mockEnabled&&query.enabled!==false));
 return {enabled,data:enabled?query.data:undefined,error:enabled?query.error:null,loading:enabled&&!!query.isPending,retry:async()=>{
  if(!enabled)return;
  try{return await query.refetch();}catch{return undefined;}
 }};
}
