import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createHash, randomUUID } from 'node:crypto';
import { LEGAL_DOCUMENTS, LEGAL_VERSION } from '../src/legalDocuments.js';
import { draftEmail, classifyIntent } from './aiProvider.js';

const app = express();
const origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const origins = [origin, process.env.ADMIN_ORIGIN || 'http://localhost:5174'];
app.use(helmet());
app.use(cors({ origin: origins, credentials: true }));
app.use(express.json({ limit: '4mb' }));
app.use((req,res,next)=>{ if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('origin') && !origins.includes(req.get('origin'))) return res.status(403).json({error:'Origin not allowed'}); next(); });
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 60_000, limit: 100, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 25, standardHeaders: 'draft-7', legacyHeaders: false }));

const userSchema = new mongoose.Schema({ name: String, email: { type: String, unique: true, required: true }, passwordHash: { type: String, required: true }, legalConsents: [mongoose.Schema.Types.Mixed], role: {type:String,default:'founder'}, trialEndsAt: Date, lastLoginAt: Date }, { timestamps: true });
const User = mongoose.model('User', userSchema);
const workspaceSchema = new mongoose.Schema({ owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, required: true }, data: { type: mongoose.Schema.Types.Mixed, default: {} } }, { timestamps: true });
const Workspace = mongoose.model('Workspace', workspaceSchema);
const usageSchema = new mongoose.Schema({ owner: mongoose.Schema.Types.ObjectId, day: String, count: Number }, { timestamps: true });
usageSchema.index({ owner: 1, day: 1 }, { unique: true });
const plans = {Starter:{price:5000,prospects:200,leads:100},Growth:{price:10000,prospects:400,leads:200},Pro:{price:15000,prospects:800,leads:400}};
const Usage = mongoose.model('Usage', usageSchema);
const safe = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (res, status, error) => res.status(status).json({ error });
const cookieOpts = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 7 * 86400000 });
const auth = safe(async (req, res, next) => {
  const token = req.cookies.bluecode_session;
  if (!token) return fail(res, 401, 'Sign in required');
  try { const payload = jwt.verify(token, process.env.JWT_SECRET); req.userId = payload.sub; next(); }
  catch { return fail(res, 401, 'Session expired'); }
});
const publicUser = u => ({ id: String(u._id), name: u.name, email: u.email });
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.post('/api/auth/register', safe(async (req, res) => {
  const { name, password, legalConsents } = req.body;
  const email = String(req.body.email || '').trim().toLowerCase();
  if (typeof name !== 'string' || !name.trim() || !/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 8 || password.length > 128) return fail(res, 400, 'Valid name, email and password of at least 8 characters required');
  if (!Array.isArray(legalConsents) || !['terms', 'privacy', 'ai', 'email'].every(id => legalConsents.some(c => c.documentId === id && c.accepted === true && c.version === LEGAL_VERSION))) return fail(res, 400, 'All required agreements must be accepted');
  if (await User.exists({ email })) return fail(res, 409, 'Account already exists');
  const sessionId = randomUUID();
  const user = await User.create({ trialEndsAt:new Date(Date.now()+15*86400000),lastLoginAt:new Date(), name: name.trim().slice(0, 120), email, passwordHash: await bcrypt.hash(password, 12), legalConsents: LEGAL_DOCUMENTS.map(doc=>({documentId:doc.id,version:LEGAL_VERSION,sha256:createHash("sha256").update(JSON.stringify(doc)).digest("hex"),accepted:true,acceptedAt:new Date(),sessionId,method:"clickwrap",ip:req.ip,userAgent:req.get("user-agent"),emailVerified:false})) });
  await Workspace.create({ owner: user._id, data: { account: publicUser(user), startup: {}, prospects: [], outreach: [], activities: [], bookingUrl: '', accountCreated: true, setupComplete: false, icp: null, icpApproved: false } });
  res.cookie('bluecode_session', jwt.sign({ sub: String(user._id), jti:randomUUID() }, process.env.JWT_SECRET, { expiresIn: '7d' }), cookieOpts());
  res.status(201).json({ user: publicUser(user) });
}));
app.post('/api/auth/login', safe(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(String(req.body.password || ''), user.passwordHash))) return fail(res, 401, 'Invalid email or password');
  res.cookie('bluecode_session', jwt.sign({ sub: String(user._id), jti:randomUUID() }, process.env.JWT_SECRET, { expiresIn: '7d' }), cookieOpts());
  await User.updateOne({_id:user._id},{$set:{lastLoginAt:new Date()}});
  res.json({ user: publicUser(user) });
}));
app.get('/api/auth/me', auth, safe(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return fail(res, 401, 'Account not found');
  res.json({ user: publicUser(user) });
}));
app.post('/api/auth/logout', (_req, res) => { res.clearCookie('bluecode_session', {httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/'}); res.json({ ok: true }); });
const fresh = p => !p.retrievedAt || Date.now()-Date.parse(p.retrievedAt)<30*86400000;
function purge(data) { if (!data) return {}; const expired=new Set((data.prospects||[]).filter(p=>!fresh(p)).map(p=>String(p.id))); return {...data,prospects:(data.prospects||[]).filter(fresh).map(p=>p.contactRetrievedAt && Date.now()-Date.parse(p.contactRetrievedAt)>=30*86400000?{...p,email:'',person:'',role:'',contactConfidence:null}:p),outreach:(data.outreach||[]).filter(o=>!expired.has(String(o.prospectId)))}; }
const trial = safe(async(req,res,next)=>{const u=await User.findById(req.userId);if(!u?.trialEndsAt || u.trialEndsAt<=new Date())return fail(res,403,'Trial expired or not assigned; paid activation pending');next();});
app.get('/api/subscription',auth,safe(async(req,res)=>{const u=await User.findById(req.userId);res.json({plan:'Growth',status:u?.trialEndsAt>new Date()?'trialing':'expired',endsAt:u?.trialEndsAt,plans,checkoutEnabled:false});}));
app.post('/api/payment/checkout',auth,(_req,res)=>fail(res,503,'PayU activation pending merchant credentials, tax and billing approval'));
const admin = safe(async(req,res,next)=>{const u=await User.findById(req.userId);if(u?.role!=='admin')return fail(res,403,'Admin access required');next();});
app.get('/api/admin/overview',auth,admin,safe(async(req,res)=>{const users=await User.find({role:{$ne:'admin'}}).select('name email createdAt lastLoginAt trialEndsAt legalConsents').lean();const workspaces=await Workspace.find().select('owner data.startup.companyName data.prospects data.outreach updatedAt').lean();const rows=users.map(u=>{const w=workspaces.find(w=>String(w.owner)===String(u._id));return {id:String(u._id),startupId:w?String(w._id):null,name:u.name,email:u.email,company:w?.data?.startup?.companyName||'',createdAt:u.createdAt,lastLoginAt:u.lastLoginAt,trialEndsAt:u.trialEndsAt,prospects:(w?.data?.prospects||[]).filter(fresh).length,outreach:(w?.data?.outreach||[]).length,agreements:u.legalConsents||[]};});res.json({rows});}));
app.get('/api/workspace', auth, safe(async (req, res) => {
  const workspace = await Workspace.findOne({ owner: req.userId }).lean();
  const data=purge(workspace?.data); if(workspace && JSON.stringify(data)!==JSON.stringify(workspace.data)) await Workspace.updateOne({_id:workspace._id},{$set:{data}}); res.json({ data });
}));
app.put('/api/workspace', auth, safe(async (req, res) => {
  const incoming = req.body.data;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return fail(res, 400, 'Invalid workspace');
  const permitted = ['account', 'startup', 'icp', 'icpDraft', 'prospects', 'outreach', 'activities', 'bookingUrl', 'selectedPlan', 'accountCreated', 'selectedProspectId', 'setupComplete', 'icpApproved'];
  if (['prospects','outreach','activities'].some(k=>incoming[k]!==undefined&&!Array.isArray(incoming[k]))) return fail(res,400,'Invalid workspace arrays');
  if ((incoming.prospects||[]).length>400 || (incoming.outreach||[]).length>200) return fail(res,400,'Pilot workspace capacity exceeded');
  const data = purge(Object.fromEntries(permitted.filter(k => Object.hasOwn(incoming, k)).map(k => [k, incoming[k]])));
  const user = await User.findById(req.userId).select('name email');
  if (!user) return fail(res,401,'Account not found');
  data.account = { name: user.name, email: user.email };
  await Workspace.findOneAndUpdate({ owner: req.userId }, { $set: { data } }, { upsert: true, new: true });
  res.json({ ok: true });
}));
const requireHunter = (res) => { if (!process.env.HUNTER_API_KEY) { fail(res, 503, 'HUNTER_API_KEY is not configured'); return false; } return true; };
async function hunter(path, params) {
  const url = new URL(`https://api.hunter.io/v2/${path}`);
  Object.entries(params).forEach(([k,v]) => { if (v !== undefined && v !== '') url.searchParams.set(k, String(v)); });
  url.searchParams.set('api_key', process.env.HUNTER_API_KEY);
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(json.errors?.[0]?.details || `Hunter returned ${response.status}`), { status: response.status });
  return json.data;
}
async function checkQuota(req, res) {
  const day = new Date().toISOString().slice(0,10);
  const usage = await Usage.findOneAndUpdate({ owner: req.userId, day, count: { $lt: 20 } }, { $inc: { count: 1 } }, { new: true });
  if (usage) return true;
  const existing = await Usage.findOne({ owner: req.userId, day });
  if (existing) { fail(res, 429, 'Daily Hunter quota reached (20 requests)'); return false; }
  try { await Usage.create({ owner: req.userId, day, count: 1 }); return true; }
  catch { fail(res, 429, 'Please retry request'); return false; }
}
const scoreCompany = (company, icp) => {
  const criteria = icp?.discoveryCriteria || {};
  const industries = icp?.industries || criteria.industry || [];
  const countries = [icp?.geography, icp?.location, criteria.geography].filter(Boolean).flatMap(x => Array.isArray(x) ? x : String(x).split(','));
  let score = 0; const reasons = [];
  const norm = x => String(x || '').toLowerCase().trim();
  if (company.industry && industries.some(i => norm(i) && (norm(company.industry).includes(norm(i)) || norm(i).includes(norm(company.industry))))) { score += 45; reasons.push('Industry matches ICP'); }
  if (company.country && countries.some(c => norm(c) && norm(company.country).includes(norm(c)))) { score += 30; reasons.push('Geography matches ICP'); }
  const range = value => { const nums = String(value || '').replace(/,/g,'').match(/\d+/g)?.map(Number); return nums?.length ? [nums[0],nums[1] ?? (String(value).includes('+') ? Infinity : nums[0])] : null; };
  const target = range(icp?.size || criteria.employeeRange), actual = range(company.size);
  if (target && actual && actual[0]<=target[1] && target[0]<=actual[1]) { score += 25; reasons.push('Employee ranges overlap'); }
  return { score, scoreReasons: reasons.length ? reasons : ['No matching company attributes established; additional research needed'] };
};
function mapCompany(raw, icp, source) {
  const domain = String(raw.domain || '').toLowerCase();
  const industry = typeof raw.industry === 'string' ? raw.industry : '';
  const country = typeof raw.country === 'string' ? raw.country : '';
  const size = raw.headcount || raw.employee_count || raw.company_size || '';
  const scored = scoreCompany({domain, industry, country, size}, icp);
  return {id:`hunter-${domain}`,company:raw.organization || raw.name || domain,domain,website:`https://${domain}`,industry,country,size,location:[raw.city,country].filter(Boolean).join(', ') || 'Unknown',person:'',role:'',email:'',status:'Research needed',retrievedAt:new Date().toISOString(),source,...scored,priority:scored.score>=90?'Hot':scored.score>=70?'High':scored.score>=50?'Medium':'Low',fit:scored.scoreReasons};
}
app.post('/api/discover',  auth, trial, safe(async (req, res) => {
  const workspace = await Workspace.findOne({ owner: req.userId });
  const icp = workspace?.data?.icp;
  if (!icp || !workspace.data.icpApproved) return fail(res, 400, 'Create and approve an ICP first');
  const industry = (icp.industries || icp.discoveryCriteria?.industry || [])[0];
  const domain = String(req.body.domain || '').trim().toLowerCase();
  if (!domain) {
    if (!requireHunter(res) || !(await checkQuota(req,res))) return;
    // Hunter Discover accepts a natural-language query. Provider access must be tested.
    const response = await fetch('https://api.hunter.io/v2/discover', {method:'POST',headers:{'Content-Type':'application/json','X-API-KEY':process.env.HUNTER_API_KEY},body:JSON.stringify({query:[(icp.industries||[]).join(', '),icp.geography,icp.size].filter(Boolean).join(' | '),limit:20}),signal:AbortSignal.timeout(20000)});
    const json = await response.json().catch(()=>({}));
    if (!response.ok) return fail(res, response.status === 429 ? 429 : 400, `Hunter Discover unavailable (${response.status}); check plan and query support`);
    const rows = Array.isArray(json.data) ? json.data : json.data?.companies;
    if (!Array.isArray(rows)) return fail(res,502,'Unexpected Hunter Discover response');
    const unique = new Map(rows.slice(0,20).filter(r=>typeof r.domain==='string' && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(r.domain)).map(r=>[r.domain.toLowerCase(),mapCompany(r,icp,'Hunter Discover')]));
    return res.json({companies:[...unique.values()].sort((a,b)=>b.score-a.score).slice(0,10)});
  }
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return fail(res, 400, 'Enter a valid company domain');
  if (!requireHunter(res) || !(await checkQuota(req,res))) return;
  const raw = await hunter('domain-search', { domain, limit: 1 });
  // This endpoint is a single-domain company lookup, not broad ICP discovery.
  if (!raw?.domain) return res.json({ companies: [] });
  const company = mapCompany(raw, icp, 'Hunter domain search');
  res.json({ companies: [company] });
}));
app.post('/api/contacts/find', auth, trial, safe(async (req,res) => {
  const domain = String(req.body.domain || '').trim().toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return fail(res,400,'Enter a valid company domain');
  if (!requireHunter(res) || !(await checkQuota(req,res))) return;
  const result = await hunter('domain-search', { domain, limit: 1 });
  res.json({ contacts: (result.emails || []).slice(0,1).map(e => ({ name: [e.first_name,e.last_name].filter(Boolean).join(' '), email: e.value, position: e.position, confidence: e.confidence, source: 'Hunter domain search' })) });
}));
app.post('/api/ai/intent', auth, safe(async (req,res) => {
  const reply = String(req.body.reply || '').slice(0,6000);
  if (!reply.trim()) return fail(res,400,'Reply is required');
  res.json(await classifyIntent(reply));
}));
app.post('/api/ai/draft', auth, safe(async (req,res)=>{
  const workspace = await Workspace.findOne({owner:req.userId}).lean();
  const data = workspace?.data || {};
  const prospect = (data.prospects || []).find(p=>String(p.id)===String(req.body.prospectId));
  if (!prospect) return fail(res,404,'Save the prospect before generating a draft');
  const {companyName,product,problemSolved,website,portfolioUrl} = data.startup || {};
  res.json(await draftEmail({companyName,product,problemSolved,website,portfolioUrl,founder:data.account?.name,prospect:{company:prospect.company,person:prospect.person,role:prospect.role,score:prospect.score}}));
}));
// Mailbox integration intentionally disabled in this pre-cloud release.
app.use('/api/mail', auth, (_req,res)=>fail(res,503,'Live mailbox integration is pending provider approval'));
app.use((err,req,res,next) => { console.error(err.message); fail(res, err.status >= 400 && err.status < 500 ? err.status : 500, err.status === 429 ? 'Provider rate limit reached' : 'Request failed; check backend logs'); });
if (!process.env.MONGODB_URI || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) { console.error('Set MONGODB_URI and a JWT_SECRET of at least 32 characters in server/.env'); process.exit(1); }
await mongoose.connect(process.env.MONGODB_URI);
await Promise.all([User.init(), Workspace.init(), Usage.init()]);
if(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length>=12){const email=process.env.ADMIN_EMAIL.toLowerCase().trim(); const existing=await User.findOne({email}); if(!existing) await User.create({email,name:'Administrator',role:'admin',passwordHash:await bcrypt.hash(process.env.ADMIN_PASSWORD,12)}); else if(existing.role!=='admin') console.error('Admin email already belongs to a founder; choose another email');}
app.listen(Number(process.env.PORT || 4000), () => console.log(`BlueCode API running on port ${process.env.PORT || 4000}`));
