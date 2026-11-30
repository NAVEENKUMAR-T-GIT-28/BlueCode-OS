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
    '/api/auth/register': { post: { ...publicOp('Register user, startup workspace, trial and accepted demo agreements', ['Authentication'], { '201': { description: 'Account created' }, '409': { description: 'Email already registered' } }), requestBody: jsonBody({ type: 'object', required: ['name','email','password','legalConsents'], properties: { name: { type: 'string', maxLength: 100 }, email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8, maxLength: 128 }, legalConsents: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'object', required: ['documentId','documentTitle','version','accepted','acceptedAt'], properties: { documentId: { type: 'string', enum: ['terms','privacy','ai','email'] }, documentTitle: { type: 'string' }, version: { type: 'string', example: 'demo-2026-11-06' }, accepted: { type: 'boolean', enum: [true] }, acceptedAt: { type: 'string', format: 'date-time' }, openedAt: { type: 'string', format: 'date-time', nullable: true }, readAt: { type: 'string', format: 'date-time', nullable: true } } } } } }) } },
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
    '/api/outreach/ai/generate/{id}': { post: protectedOp('Generate and save a mock email for a draft', ['Outreach']) },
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
