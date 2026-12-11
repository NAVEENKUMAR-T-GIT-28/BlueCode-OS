export const money=v=>v==null?'Unavailable':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(v);
export const pretty=v=>v==null?'Unavailable':String(v).replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
export const date=v=>v?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(v)):'Unavailable';
