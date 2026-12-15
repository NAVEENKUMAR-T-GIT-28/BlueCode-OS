'use client';
import {useEffect,useRef,useState} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {CircleHelp} from 'lucide-react';
import {tourKey,tourSteps} from './steps.js';
import './tour.css';
import {placeTour} from './placement.js';
export default function WorkspaceTour(){
 const path=usePathname(),router=useRouter();
 const [index,setIndex]=useState(null),[rect,setRect]=useState(null);
 const [placement,setPlacement]=useState(null);
 const card=useRef(null);
 const [hand,setHand]=useState(null),[moving,setMoving]=useState(false);
 const transition=useRef(null),locked=useRef(false);
 const dialog=useRef(null),trigger=useRef(null),seen=useRef(false);
 const step=index===null?null:tourSteps[index];
 const heading=useRef(null);
 useEffect(()=>{if(step&&dialog.current?.open)heading.current?.focus({preventScroll:true});},[step,path]);
 useEffect(()=>{if(path!=='/dashboard'||seen.current)return;seen.current=true;try{if(!localStorage.getItem(tourKey)){const saved=Number(localStorage.getItem(tourKey+'.progress'));const i=Number.isInteger(saved)&&saved>=0&&saved<tourSteps.length?saved:0;setIndex(i);if(tourSteps[i].path!==path)router.push(tourSteps[i].path);}}catch{/* manual tour remains available */}},[path,router]);
 useEffect(()=>{const d=dialog.current;if(index!==null&&!d.open)d.showModal();if(index===null&&d.open)d.close();},[index]);
 useEffect(()=>{
  if(!step||path!==step.path){setRect(null);setPlacement(null);return;}
  let target,frame;
  const measure=()=>{
   const nav=document.querySelector(`.bc-desktop a[href="${step.path==='/icp-review'?'/icp-builder':step.path}"]`);
   const section=document.querySelector(`#workspace-content ${step.target}`);
   const next=section?.getClientRects().length?section:nav?.getClientRects().length?nav:document.querySelector('.bc-top-left');
   if(next!==target){target=next;target?.scrollIntoView({block:'center',inline:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
   const r=target?.getBoundingClientRect(),c=card.current?.getBoundingClientRect();
   if(!r?.width||!r.height||!c?.width){setRect(null);setPlacement(null);return;}
   const left=Math.max(0,r.left),top=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
   if(right<=left||bottom<=top){setRect(null);setPlacement(null);return;}
   const box={left,top,width:right-left,height:bottom-top};
   setRect(box);setPlacement({...placeTour(box,c.width,c.height,innerWidth,innerHeight),width:c.width,height:c.height});
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
  const observer=new ResizeObserver(schedule);if(card.current)observer.observe(card.current);
  const content=document.getElementById('workspace-content');
  const changes=new MutationObserver(schedule);if(content)changes.observe(content,{childList:true,subtree:true});
  schedule();window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();changes.disconnect();window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);};
 },[step,path]);
 function finish(){clearTimeout(transition.current);locked.current=false;setMoving(false);setHand(null);try{localStorage.setItem(tourKey,'seen');localStorage.removeItem(tourKey+'.progress');}catch{}dialog.current?.close();setIndex(null);trigger.current?.focus();}
 useEffect(()=>()=>clearTimeout(transition.current),[]);
 function go(i){
  if(locked.current)return;
  const destination=tourSteps[i].path;
  const advance=()=>{locked.current=false;setMoving(false);setHand(null);try{localStorage.setItem(tourKey+'.progress',String(i));}catch{}setIndex(i);if(path!==destination)router.push(destination);};
  const nav=document.querySelector(`.bc-desktop a[href="${destination==='/icp-review'?'/icp-builder':destination}"]`);
  const r=nav?.getBoundingClientRect();
  if(path===destination||index===null||!r?.width||!r.height||r.top<0||r.bottom>innerHeight||window.matchMedia('(prefers-reduced-motion: reduce)').matches){advance();return;}
  locked.current=true;setMoving(true);
  const from=rect||card.current?.getBoundingClientRect();
  setHand({x:from?from.left+from.width/2:innerWidth/2,y:from?from.top+from.height/2:innerHeight/2,dx:r.left+r.width/2,dy:r.top+r.height/2});
  transition.current=setTimeout(advance,950);
 }

 return <><button ref={trigger} className="bc-tour-launch" type="button" onClick={()=>{seen.current=true;go(0);}}><CircleHelp size={18}/> <span>Workspace tour</span></button><dialog ref={dialog} className="bc-tour-dialog" aria-labelledby="bc-tour-title" aria-describedby="bc-tour-description" onCancel={e=>{e.preventDefault();finish();}}>{step&&<>{hand&&<div aria-hidden="true" className="bc-tour-hand" style={{left:hand.x,top:hand.y,'--hand-x':`${hand.dx-hand.x}px`,'--hand-y':`${hand.dy-hand.y}px`}}><svg width="32" height="38" viewBox="0 0 30 36"><path d="M10 19V5C10 1 15 1 15 5V16L19 13L23 16L27 20V26L22 34H12L4 22C1 18 5 15 8 18Z" fill="white" stroke="#172033" strokeWidth="1.6" strokeLinejoin="round"/></svg></div>}{rect&&<div aria-hidden="true" className="bc-tour-spot" style={rect}/>}<section ref={card} className="bc-tour-card" data-side={placement?.side} style={placement?{left:placement.left,top:placement.top,right:'auto',bottom:'auto','--tour-arrow':`${placement.arrow}px`}:undefined}><div className="bc-tour-kicker">WORKSPACE TOUR · {index+1} OF {tourSteps.length}</div><h2 ref={heading} tabIndex={-1} id="bc-tour-title">{step.title}</h2><p id="bc-tour-description">{step.description}</p>{moving&&<p role="status">Moving to the next page…</p>}{path!==step.path&&<p role="status">Opening page… <button type="button" onClick={()=>router.push(step.path)}>Retry navigation</button></p>}<progress max={tourSteps.length} value={index+1} aria-label="Tour progress"/><div className="bc-tour-actions"><button type="button" onClick={finish}>Skip tour</button><button type="button" disabled={moving||index===0} onClick={()=>go(index-1)}>Previous</button><button type="button" className="bc-tour-next" disabled={moving} onClick={()=>index===tourSteps.length-1?finish():go(index+1)}>{index===tourSteps.length-1?'Finish':'Next →'}</button></div></section>{placement&&placement.side!=='none'&&<div aria-hidden="true" className="bc-tour-arrow" data-side={placement.side} style={{left:placement.left,top:placement.top,width:placement.width,height:placement.height,'--tour-arrow':`${placement.arrow}px`}}/>}</>}</dialog></>;
}
