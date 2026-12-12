import {z} from 'zod';

const text=max=>z.string().trim().min(1).max(max);
const list=z.array(text(100)).min(1).max(30).transform(items=>[...new Set(items.map(v=>v.replace(/\s+/g,' ')))]);
export const objective='Book qualified discovery conversations';
export const icpSchema=z.object({
  name:text(100),industries:list,roles:list,geography:text(200),company_size:text(100),pain_points:text(2000),
  target_company_types:z.string().trim().max(2000).optional(),
  objective:z.string().trim().refine(v=>v.toLowerCase()===objective.toLowerCase()).transform(()=>objective).default(objective),
  exclusions:z.string().trim().max(2000).optional()
}).strict();
