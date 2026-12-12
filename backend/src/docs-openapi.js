import {legalConsentsContract} from './modules/auth/currentAgreements.js';
import {adminRows} from './modules/admin/admin-openapi-schemas.js';

const protectedOp = (summary, tags, responses = {}) => ({
  summary, tags, security: [{ bearerAuth: [] }],
  responses: { '200': { description: 'Successful response' }, '400': { description: 'Validation error' }, '401': { description: 'Authentication required' }, '403': { description: 'Insufficient permissions' }, '500': { description: 'Server error' }, ...responses },
});
const adminOp = (summary, responses = {}) => ({
  summary, tags: ['Admin'], security: [{ adminBearer: [] }],
  responses: { '200': { description: 'Successful response' }, '401': { description: 'Super Admin authentication required' }, '403': { description: 'Super Admin access required' }, '500': { description: 'Server error' }, ...responses },
});
const publicOp = (summary, tags, responses = {}) => ({ ...protectedOp(summary, tags, responses), security: [] });
const jsonBody = (schema = { type: 'object', additionalProperties: true }) => ({ required: true, content: { 'application/json': { schema } } });

export const openApiSpec = {
  openapi: '3.0.3',
  info: { title: 'BlueCode OS Internal API', version: '1.0.0', description: 'Internal MVP API for BlueCode OS. Protected routes require a Bearer JWT. Tenant scope is derived from the authenticated token.' },
  servers: [
    // Keep Scalar's Try it URL aligned with the same PORT used by server.js.
    { url: `http://localhost:${process.env.PORT || 4000}`, description: 'Local development' },
    ...(process.env.STAGING_API_URL ? [{ url: process.env.STAGING_API_URL, description: 'Staging' }] : []),
    ...(process.env.PRODUCTION_API_URL ? [{ url: process.env.PRODUCTION_API_URL, description: 'Production' }] : []),
  ],
  tags: ['Health','Authentication','Workspace','Startup','ICP','Prospects','Outreach','Dashboard','Follow-ups','Usage','Integrations','Admin'].map(name => ({ name })),
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Founder session token.' },
      adminBearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Dedicated Super Admin token from POST /api/admin/auth/login.' },
    },
    schemas: {
      Error: { type: 'object', required: ['success', 'error', 'code', 'requestId'], properties: { success: { type: 'boolean', example: false }, error: { type: 'string', example: 'Request validation failed' }, code: { type: 'string', example: 'VALIDATION_ERROR' }, details: { type: 'object' }, requestId: { type: 'string' } } },
      Credentials: { type: 'object', required: ['email','password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8, maxLength: 128 } } },
    },
  },
  paths: {
    '/reference': { get: publicOp('Browse the API reference', ['Documentation']) },
    '/openapi.json': { get: publicOp('Download the OpenAPI description', ['Documentation']) },
    '/favicon.ico': { get: { summary:'Browser icon', responses:{204:{description:'No content'}} } },
    ...Object.fromEntries(['hunter','email','payments'].map(prefix => [
      '/api/' + prefix + '/{remainingPath}', {
        parameters:[{name:'remainingPath',in:'path',required:true,schema:{type:'string'},description:'Remaining legacy provider path'}],
        ...Object.fromEntries(['get','post','put','patch','delete','head','options','trace'].map(method => [method,{
          summary:'Disabled legacy ' + prefix + ' integration', tags:['Integrations'],security:[{bearerAuth:[]}],
          responses:{401:{description:'Authentication required'},501:{description:'Integration disabled'}},
        }]))
      }
    ])),
    '/api/health': { get: publicOp('Liveness check', ['Health']) },
    '/api/ready': { get: publicOp('Readiness check including Supabase connectivity', ['Health'], { '503': { description: 'Dependency unavailable' } }) },
    '/api/auth/register': { post: { ...publicOp('Register user, startup workspace, trial and four current legal agreements', ['Authentication'], { '201': { description: 'Account created' }, '409': { description: 'Email already registered' } }), requestBody: jsonBody({ type: 'object', required: ['name','email','password','legalConsents'], properties: { name: { type: 'string', maxLength: 100 }, email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8, maxLength: 128 }, legalConsents: legalConsentsContract } }) } },
    '/api/auth/logout': { post: publicOp('Clear the client-held access token (stateless logout)', ['Authentication']) },
    '/api/auth/login': { post: { ...publicOp('Authenticate and issue JWT', ['Authentication'], { '401': { description: 'Invalid credentials' } }), requestBody: jsonBody({ $ref: '#/components/schemas/Credentials' }) } },
    '/api/auth/me': { get: protectedOp('Get current authenticated user', ['Authentication']) },
    '/api/workspace': { get: { ...protectedOp('Load UI-compatible workspace from normalized database records', ['Workspace']), parameters: [{ in: 'query', name: 'includeProspects', schema: { type: 'boolean', enum: [true] }, description: 'Add includeProspects=true to include the saved prospect list.' }] }, put: { ...protectedOp('Persist UI-compatible workspace snapshot', ['Workspace']), requestBody: jsonBody({ type: 'object', required: ['data'], properties: { data: { type: 'object' } } }) } },
    '/api/startup': { get: protectedOp('Get startup and subscription', ['Startup']), patch: { ...protectedOp('Update startup profile', ['Startup']), requestBody: jsonBody() } },
    '/api/icp': { get: protectedOp('Get current ICP', ['ICP']), put: { ...protectedOp('Create or update ICP', ['ICP']), requestBody: jsonBody() } },
    '/api/icp/approve': { post: protectedOp('Approve current ICP', ['ICP']) },
    '/api/prospects': { get: { ...protectedOp('List prospects with filters and pagination', ['Prospects']), parameters: [{ in: 'query', name: 'view', schema: { type: 'string', enum: ['ui'] }, description: 'Return founder UI fields including signals and primary contact. Omit for database field names.' }, { in: 'query', name: 'page', schema: { type: 'integer', minimum: 1, default: 1 } }, { in: 'query', name: 'limit', schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 } }] }, post: { ...protectedOp('Create prospects', ['Prospects']), requestBody: jsonBody() } },
    '/api/prospects/{id}': { get: protectedOp('Get prospect detail', ['Prospects']), patch: { ...protectedOp('Update prospect', ['Prospects']), requestBody: jsonBody() }, delete: protectedOp('Delete prospect', ['Prospects']) },
    '/api/prospects/{id}/signals': { put: { ...protectedOp('Replace prospect signals', ['Prospects']), requestBody: jsonBody() } },
    '/api/prospects/{id}/decision-makers': { get: protectedOp('List decision makers', ['Prospects']), post: { ...protectedOp('Add decision maker', ['Prospects']), requestBody: jsonBody() } },
    '/api/prospects/{id}/decision-makers/{dmId}': { patch: { ...protectedOp('Update decision maker', ['Prospects']), requestBody: jsonBody() }, delete: protectedOp('Delete decision maker', ['Prospects']) },
    '/api/outreach': { get: { ...protectedOp('Page through outreach summaries (id, company, subject, status)', ['Outreach']), parameters: [{name:'limit',in:'query',schema:{type:'integer',minimum:1,maximum:100,default:25}},{name:'offset',in:'query',schema:{type:'integer',minimum:0,default:0}}] }, post: { ...protectedOp('Create outreach draft', ['Outreach']), requestBody: jsonBody() } },
    '/api/outreach/{id}': { get: protectedOp('Read conversation, messages, replies and tracking history', ['Outreach']), patch: { ...protectedOp('Edit draft content or approve with status=approved', ['Outreach']), requestBody: jsonBody() } },
    '/api/outreach/ai/generate/{id}': { post: protectedOp('Generate and save an editable outreach draft', ['Outreach']) },
    '/api/follow-ups': { get: { ...protectedOp('List stage history or drafts due for review', ['Follow-ups']), parameters: [
      { in:'query', name:'stage', schema:{type:'integer',enum:[1,2]} },
      { in:'query', name:'view', schema:{type:'string',enum:['due','all']}, description:'Use all for stage history, including earlier sends.' },
      { in:'query', name:'limit', schema:{type:'integer', minimum:1, maximum:100} },
      { in:'query', name:'offset', schema:{type:'integer',minimum:0} }
    ] } },
    '/api/follow-ups/automation/status': { get: protectedOp('Read reply-check deadlines and sequence counts', ['Follow-ups']) },
    '/api/follow-ups/{id}': { get: protectedOp('Read follow-up sequence, messages, replies and transition history', ['Follow-ups']), patch: { ...protectedOp('Update follow-up', ['Follow-ups']), requestBody: jsonBody() }, delete: protectedOp('Delete follow-up', ['Follow-ups']) },
    '/api/dashboard': { get: protectedOp('Get dashboard counters and recent activity', ['Dashboard']) },
    '/api/activities': { get: protectedOp('Get activity feed', ['Dashboard']) },
    '/api/usage': { get: protectedOp('Get usage and subscription summary', ['Usage']) },
    '/api/integrations/status': { get: protectedOp('Get external integration configuration status', ['Integrations']) },
    '/api/discover': { post: { ...protectedOp('Discover Hunter companies for the approved ICP', ['Prospects']), requestBody: jsonBody({ type: 'object', properties: { domain: { type: 'string', maxLength: 253 }, filters: { type: 'object', description: 'Hunter Discover structured filters or a query description', example: { industry: { include: ['Software Development'] }, headquarters_location: { include: [{country:'IN'}] } } }, limit: { type: 'integer', minimum: 1, maximum: 20 }, offset: { type: 'integer', minimum: 0, maximum: 10000 } } }) } },
    '/api/contacts/find': { post: { ...protectedOp('Find one ICP role match for a qualified Hunter lead', ['Prospects']), requestBody: jsonBody({ type: 'object', required: ['domain'], properties: { domain: { type: 'string' } } }) } },
    '/api/mail/auth/connect': { post: protectedOp('Start Gmail consent for the signed-in founder', ['Mail auth']) },
    '/api/mail/auth/callback': { get: { ...publicOp('Complete browser-bound Gmail authorization', ['Mail auth']),
      parameters: ['state', 'code', 'error'].map(name => ({ name, in:'query', required:name === 'state', schema:{ type:'string' } })),
      responses: { '303': { description:'Connected. Return to Outreach.' }, '200': { description:'Connected through the authenticated frontend callback.' }, '400': { description:'Invalid state or denied consent.' } } } },
    '/api/mail/auth/disconnect': { post: { ...protectedOp('Remove Gmail credentials for this workspace', ['Mail auth']), responses: { '204': { description:'Disconnected' } } } },
    '/api/outreach/messages/{id}/sync': { post: { ...protectedOp('Check thread history, send an approved draft, or reply', ['Outreach']),
      description:'Use the outreach ID for send and the stored mail message ID for sync or reply. An empty object checks tracking.',
      requestBody: jsonBody({type:'object', properties:{action:{type:'string',enum:['sync','send','reply']}, confirm:{type:'boolean'}, to:{type:'string',format:'email'}, subject:{type:'string'}, body:{type:'string'}, eventKey:{type:'string'}, requestId:{type:'string',format:'uuid'}}}) } },
    '/api/mail/track/open/{token}.gif': { get: publicOp('Record a unique image request', ['Mail tracking']) },
    '/api/outreach/track/open/{token}.gif': { get: publicOp('Record a unique image request', ['Mail tracking']) },
    '/api/mail/track/click/{token}/{link}': { get: publicOp('Record a unique tracked link request and redirect', ['Mail tracking']) },
    '/api/outreach/track/click/{token}/{link}': { get: publicOp('Record a unique tracked link request and redirect', ['Mail tracking']) },
    '/api/admin/auth/login': { post: { ...publicOp('Sign in a dedicated Super Admin account', ['Admin'], { '401': { description: 'Invalid administrator credentials' } }), requestBody: jsonBody({ type: 'object', required: ['email','password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } } }) } },
    '/api/admin/auth/me': { get: adminOp('Get current Super Admin session') },
    '/api/admin/auth/logout': { post: adminOp('Revoke the current Super Admin session') },
    '/api/admin/overview': { get: adminOp('Get global startup, activity, usage, subscription, and audit overview') },
    '/api/admin/dashboard': { get: adminOp('Get global platform dashboard metrics') },
    '/api/admin/startups': { get: adminOp('List all startups and aggregate workspace activity') },
    '/api/admin/startups/{id}/status': { patch: { ...adminOp('Activate or suspend a startup'), requestBody: jsonBody({ type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['active','suspended'] } } }) } },
    '/api/admin/subscriptions': { get: adminOp('List all startup subscriptions') },
    '/api/admin/subscriptions/{id}': { patch: { ...adminOp('Update a startup subscription'), requestBody: jsonBody() } },
    '/api/admin/usage': { get: adminOp('View global AI, workflow, and API usage') },
    '/api/admin/prospect-activity': { get: adminOp('View prospect research activity across startups') },
    '/api/admin/email-activity': { get: adminOp('View aggregate email workflow activity across startups') },
    '/api/admin/audit-events': { get: adminOp('View founder and administrator audit events') },
  },
};
const founderPageParameters = [
  {in:'query',name:'page',schema:{type:'integer',minimum:1,maximum:100000,default:1}},
  {in:'query',name:'limit',schema:{type:'integer',minimum:1,maximum:100,default:25}},
  {in:'query',name:'q',schema:{type:'string',maxLength:200}}
];
const founderFilterParameters = [
  {in:'query',name:'priority',description:'Comma-separated Hot, High, Medium, Low or Unscored values.',schema:{type:'string'}},
  {in:'query',name:'order',schema:{type:'string',enum:['asc','desc']}}
];
const founderView = {in:'query',name:'view',description:'Use founder for the page projection.',schema:{type:'string',enum:['founder']}};
const detailId = {in:'path',name:'id',required:true,schema:{type:'string',format:'uuid'}};
function founderRead(path, summary, fields, parameters=[]) {
  const operation = protectedOp(summary, ['Founder']);
  operation.parameters=parameters;
  operation.responses['200'].content={'application/json':{schema:{type:'object',required:fields}}};
  openApiSpec.paths['/api/'+path]={...openApiSpec.paths['/api/'+path],get:operation};
}
founderRead('leads','Rank tenant prospects with score summaries',['data','pagination','summary'],[...founderPageParameters,...founderFilterParameters]);
founderRead('pipeline','Read filtered stages and tenant totals',['data','pagination','summary'],[...founderPageParameters,{in:'query',name:'filter',schema:{type:'string',enum:['all','positive','booking','booked','contacted','followup']}}]);
founderRead('decision-makers','Search tenant contacts',['data','pagination','summary'],founderPageParameters);
founderRead('prospect-reference','Resolve an owned UUID or legacy reference',['id'],[{in:'query',name:'ref',required:true,schema:{type:'string',maxLength:200}}]);
founderRead('next-best-action','Read persisted recommendation evidence',['eligible','priority','approvalAvailable','featured']);
founderRead('plans','Read catalog and current plan',['plans','selectedPlan']);
founderRead('reports','Read report eligibility and period evidence',['eligibility','reportType','period','summary','quota','usage'],[{in:'query',name:'type',schema:{type:'string',enum:['pilot','monthly']}},{in:'query',name:'period',schema:{type:'integer',minimum:1,maximum:90}}]);
founderRead('outreach/approval-status','Founder sample approval workflow availability',['approvalsAvailable','reason']);
founderRead('settings','Read account, company and preferences',['startup','account','bookingUrl','notificationPreferences','subscription']);
founderRead('documents','Read attachment metadata',['documents'],[{in:'query',name:'view',schema:{type:'string',enum:['outreach']}}]);
founderRead('documents/{id}','Read owned attachment content',['document'],[detailId]);
const documentBody={type:'object',required:['id','name','type','category','size','dataUrl'],properties:{
  id:{type:'string',maxLength:120},name:{type:'string',maxLength:200},type:{type:'string',maxLength:150},category:{type:'string',enum:['Company Profile','Portfolio','Case Study','Other Supporting Document']},size:{type:'integer',minimum:0,maximum:1048576},dataUrl:{type:'string',maxLength:1500000}
}};
for (const [method,path,status] of [['post','documents',201],['put','documents/{id}',200],['delete','documents/{id}',204]]) {
  const operation=protectedOp('Persist an owned attachment',['Founder']);
  delete operation.responses['200'];
  operation.responses[status]={description:status===204?'Removed':'Persisted attachment identifiers'};
  if(path.endsWith('}')) operation.parameters=[detailId];
  if(method!=='delete') operation.requestBody=jsonBody(documentBody);
  openApiSpec.paths['/api/'+path][method]=operation;
}
openApiSpec.paths['/api/settings'].patch={...protectedOp('Atomically update changed account, company, preferences and attachments',['Founder']),requestBody:jsonBody({type:'object',additionalProperties:false,properties:{account:{type:'object'},startup:{type:'object'},notificationPreferences:{type:'object'},documentChanges:{type:'array',maxItems:20,items:{type:'object'}}}})};
for(const path of ['auth/me','startup','icp','dashboard','prospects','prospects/{id}']){
  const op=openApiSpec.paths['/api/'+path].get;
  op.parameters=[...(op.parameters||[]).filter(p=>p.name!=='view'),{...founderView,schema:{type:'string'},description:'Set founder for the page-specific response. Omit to retain the legacy contract.'}];
}


for (const path of ['sample-drafts','batches']) {
  const operation=protectedOp('Unavailable Founder campaign projection',['Founder']);
  delete operation.responses['200'];
  operation.responses['501']={description:'Founder sample approvals and scheduled batches are unavailable.'};
  openApiSpec.paths['/api/outreach/'+path]={get:operation};
}
openApiSpec.paths['/api/prospects'].get.parameters.push(...founderFilterParameters,
  {in:'query',name:'q',schema:{type:'string',maxLength:200}});
openApiSpec.paths['/api/startup'].patch.parameters=[founderView];
openApiSpec.paths['/api/startup'].patch.description='With view=founder, submit account and startup atomically. Completing Startup Setup requires account.name, startup.companyName, product, problemSolved and setupComplete=true. Send customIndustry when industry is Other. Contact email is independent of login. Mobile number includes the dialing prefix. Booking uses a separate startup.bookingUrl HTTPS patch after ICP approval. Sender configuration and uploads are deferred during onboarding.';
const criterion={type:'string',minLength:1};
const selections={type:'array',minItems:1,maxItems:30,items:{...criterion,maxLength:100}};
openApiSpec.paths['/api/icp'].put.requestBody=jsonBody({type:'object',additionalProperties:false,
  required:['name','industries','roles','company_size','geography','pain_points'],
  properties:{name:criterion,industries:selections,roles:selections,company_size:criterion,geography:criterion,
    pain_points:criterion,target_company_types:{type:'string'},exclusions:{type:'string'},
    objective:{type:'string',description:'Fixed to Book qualified discovery conversations; case-insensitive on input.'}}});
openApiSpec.paths['/api/icp/approve'].post.requestBody={...jsonBody({type:'object',additionalProperties:false,
  properties:{updated_at:{type:'string',format:'date-time',description:'Version displayed on the review page. Stale review returns 409.'}}}),required:false};
for(const [path,description] of Object.entries({
  'auth/me':'Founder view returns user and persisted navigation state including setupComplete, icpApproved, bookingUrl and onboardingComplete.',
  startup:'Founder view returns account, startup, bookingUrl, setupComplete and documents.',
  dashboard:'Founder view returns the current subscription, counts, priorityProspects (up to three) and activities (up to four).',
  prospects:'Founder view returns data and pagination with page, limit and total.',
  'prospects/{id}':'Founder view returns prospect, signals and decisionMakers.',
  icp:'Founder view returns the persisted criteria, objective, approval and update timestamps, startup context and an empty documents array during onboarding.'
})) openApiSpec.paths['/api/'+path].get.description=description;

const adminDirectoryPaths=["users","startups","workspaces","plans","subscriptions","activity","prospect-activity","ai-usage","email-activity","email-campaigns","followups","audit-events","dashboard/recent-activity","providers/hunter/usage","reports/startups","users/{id}/activity","users/{id}/usage","startups/{id}/users","startups/{id}/usage","startups/{id}/subscriptions","email-campaigns/{id}/deliveries"];
adminDirectoryPaths.push('exports/{dataset}','founder-audit','document-acceptance-logs');
const adminDetailPaths=["users/{id}","startups/{id}","workspaces/{id}","plans/{code}","subscriptions/{id}","email-campaigns/{id}","audit-events/{id}","system/status"];
adminDetailPaths.push('audit-events/{id}/changes');
const adminMetricPaths=["dashboard","dashboard/trends","dashboard/feature-usage","activity/summary","activity/features","prospect-activity/summary","prospect-activity/{startupId}","ai-usage/summary","providers","providers/{provider}/summary","email-activity/summary","followups/summary","reports/summary","reports/usage","reports/email","reports/providers","startups/{id}/report"];
const adminTables={users:'admin_user_directory',startups:'admin_workspace_directory',workspaces:'admin_workspace_directory',plans:'plans',subscriptions:'subscriptions',activity:'activities','prospect-activity':'prospects','ai-usage':'usage_events','email-activity':'mail_messages','email-campaigns':'campaign_templates',deliveries:'campaign_deliveries',followups:'followup_sequences','founder-audit':'audit_events','audit-events':'admin_audit_events'};
Object.assign(openApiSpec.components.schemas ||= {},adminRows);
function rowFor(path){
 if(path==='document-acceptance-logs')return 'DocumentAcceptance';
 const parts=path.split('/');
 if(path==='dashboard/recent-activity')return 'activities';
 if(path==='providers/hunter/usage')return 'hunter_requests';
 if(path.endsWith('/usage'))return 'usage_events';
 return adminTables[parts.at(-1)]||adminTables[parts[0]];
}
const adminPage={type:'object',required:['page','pageSize','total'],properties:{page:{type:'integer'},pageSize:{type:'integer',maximum:100},total:{type:'integer'}}};
openApiSpec.components.schemas.DocumentAcceptance={type:'object',properties:{
  id:{type:'string',format:'uuid'},startup_id:{type:'string',format:'uuid'},user_id:{type:'string',format:'uuid'},
  document_id:{type:'string'},document_title:{type:'string'},document_version:{type:'string'},
  accepted_at:{type:'string',format:'date-time'}}};
for(const [kind,paths] of [['directory',adminDirectoryPaths],['detail',adminDetailPaths],['metric',adminMetricPaths]]){
 for(const path of paths){
  const url='/api/admin/'+path;
  const operation=adminOp('Read '+path.replaceAll('/',' '));
  const names=kind==='directory'?['page','pageSize','search','sort','order','status','startupId','planCode','range','dateFrom','dateTo']:kind==='metric'?['startupId','range','dateFrom','dateTo']:[];
  operation.parameters=names.map(name=>({name,in:'query',description:'Subject to availability on this projection',schema:['page','pageSize'].includes(name)?{type:'integer',minimum:1,...(name==='pageSize'&&{maximum:100})}:{type:'string'}}));
  const properties={data:kind==='directory'?{type:'array',items:{type:'object'}}:{type:'object'}};
  const row=rowFor(path);
  if(row&&kind==='directory')properties.data.items={$ref:'#/components/schemas/'+row};
  if(row&&kind==='detail')properties.data={allOf:[{$ref:'#/components/schemas/'+row}]};
  if(kind==='directory')properties.pagination=adminPage;
  if(kind==='metric')properties.period={type:'object',properties:{since_at:{type:'string',format:'date-time'},until_at:{type:'string',format:'date-time'}}};
  operation.responses['200'].content={'application/json':{schema:{type:'object',required:['data'],properties}}};
  (openApiSpec.paths[url]||={}).get=operation;
 }
}
const workspaceCounts = ['registered_workspaces','active_workspaces','suspended_workspaces'];
for (const [path,fields] of Object.entries({
 'users/summary':['registered_founders','active_workspaces','suspended_workspaces','recorded_trials'],
 'workspaces/summary':workspaceCounts, 'startups/summary':workspaceCounts,
 'subscriptions/summary':['subscription_status_counts'],
 'reports/cards':['registered_workspaces','initial_submissions','recorded_cost_inr']
})) {
 const op = adminOp('Read '+path.replace('/',' ')+' totals');
 const properties = Object.fromEntries(fields.map(field=>[field,field==='subscription_status_counts'
  ? {type:'object',additionalProperties:{type:'integer',minimum:0}}
  : (field==='recorded_cost_inr'?{type:'number',nullable:true}:{type:'integer'})]));
 const schema = {type:'object',required:['data'],properties:{data:{type:'object',required:fields,properties}}};
 if(path==='reports/cards'){
  const template=openApiSpec.paths['/api/admin/reports/summary'].get;
  op.parameters=template.parameters.filter(p=>p.name!=='startupId');
  schema.properties.period=template.responses['200'].content['application/json'].schema.properties.period;
  schema.required.push('period');
 }
 op.responses['200'].content={'application/json':{schema}};
 openApiSpec.paths['/api/admin/'+path]={get:op};
}
openApiSpec.paths['/api/admin/auth/sessions']={get:adminOp('List up to 100 sessions owned by the current operator')};
openApiSpec.paths['/api/admin/auth/sessions/{id}']={delete:adminOp('Revoke an owned session',{'204':{description:'Revoked'}})};

// A templated segment must have a required parameter at path or operation level.
for (const [path,item] of Object.entries(openApiSpec.paths)) {
  for (const [,name] of path.matchAll(/\{([^}]+)\}/g)) {
    if (item.parameters?.some(parameter=>parameter.in==='path' && parameter.name===name)) continue;
    item.parameters=[...(item.parameters||[]),{in:'path',name,required:true,schema:{type:'string'}}];
  }
}

openApiSpec.paths['/api/reports'].get.description='Eligible reports include workspace usage, public plan allowances and the report period. Locked reports return null summary and usage. Hunter charges use cycle start, mail uses submitted reservations, team size is current.';
