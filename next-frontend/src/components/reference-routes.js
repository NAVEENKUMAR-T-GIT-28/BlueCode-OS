export const founderRoutes = Object.freeze([
  ['/dashboard','Dashboard'], ['/plans-pricing','Plans and Pricing'],
  ['/icp-builder','ICP Builder'], ['/icp-review','ICP Review'],
  ['/prospects','Prospects'], ['/prospects/:id','Prospect history'],
  ['/leads','Leads'], ['/decision-makers','Decision Makers'],
  ['/outreach','Outreach'], ['/follow-ups','Follow-ups'],
  ['/next-best-action','Next Best Action'], ['/pipeline','Pipeline & Analytics'],
  ['/reports','Reports'], ['/settings','Account settings'],
].map(([path,title])=>Object.freeze({path,title})));
