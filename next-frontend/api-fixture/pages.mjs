// Synthetic empty workspace; unknown metrics are deliberately omitted.
export function pageFixture(path,user,state){
 const u=new URL(path,'http://127.0.0.1:4199');
 switch(u.pathname){
 case '/api/dashboard': return u.searchParams.get('view')==='founder'?{counts:{total:0,highFit:0,qualified:0,followUpsDue:0,contactedStage:0},priorityProspects:[],activities:[]}:undefined;
 case '/api/pipeline': return {data:[],pagination:{total:0,page:1,limit:10},summary:{positiveReplies:0,bookingLinksSent:0,followUpsNeeded:0,stages:{'Ready to contact':0,Contacted:0,Interested:0,'Booking link sent':0,'Not interested':0}}};
 case '/api/reports': return {eligibility:{pilotReportReady:false,monthlyReportReady:false}};
 case '/api/outreach': case '/api/follow-ups': return {data:[],total:0};
 case '/api/follow-ups/automation/status': return {enabled:false,delays:[3,7]};
 case '/api/mail/auth/status': return {connected:false};
 case '/api/icp/profiles': return {items:[],discovery:{}};
 case '/api/icp': return u.searchParams.get('view')==='founder'?{icp:null,startup:state?.startup??{companyName:'Synthetic Workspace'}}:undefined;
 case '/api/prospects': case '/api/leads': case '/api/decision-makers': return {items:[],total:0,page:1,limit:25};
 case '/api/subscriptions/history': return {items:[],page:1,hasMore:false};
 case '/api/subscriptions/usage': return {active:false,categories:[]};
 case '/api/subscriptions/plans': return {plans:[]};
 case '/api/settings': return state?? {account:{name:user.name,contactEmail:user.email},startup:{companyName:'Synthetic Workspace'},bookingUrl:'',notificationPreferences:{campaignCompletion:false,subscriptionReminders:false}};
 default:return undefined;
 }
}
