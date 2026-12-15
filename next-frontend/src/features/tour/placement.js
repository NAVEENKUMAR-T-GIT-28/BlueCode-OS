export function placeTour(r,w,h,vw,vh){
 const gap=16,pad=12;
 const clamp=(n,max)=>Math.max(pad,Math.min(n,Math.max(pad,max-pad)));
 const x=r.left+r.width/2,y=r.top+r.height/2;
 const options=[['right',r.left+r.width+gap,y-h/2,vw-r.left-r.width],['left',r.left-w-gap,y-h/2,r.left],['bottom',x-w/2,r.top+r.height+gap,vh-r.top-r.height],['top',x-w/2,r.top-h-gap,r.top]];
 const fit=options.find(([side,,,space])=>space>=gap+pad+(['right','left'].includes(side)?w:h));
 if(!fit)return {left:clamp(x-w/2,vw-w),top:clamp(y<vh/2?vh-h-pad:pad,vh-h),side:'none',arrow:0};
 const [side,l,t]=fit,left=clamp(l,vw-w),top=clamp(t,vh-h);
 return {left,top,side,arrow:Math.max(16,Math.min(['right','left'].includes(side)?h-16:w-16,['right','left'].includes(side)?y-top:x-left))};
}
