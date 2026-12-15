// An epoch invalidates outstanding reads and all cached identity-specific data.
export function createSession() {
  let epoch=0;
  const listeners=new Set();
  return Object.freeze({snapshot:()=>epoch, subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},clear(){epoch++;for(const listener of listeners) listener();}});
}
export const session=createSession();
