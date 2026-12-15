import {founderRoutes} from './reference-routes.js';
export function activeRoute(path){if(path==='/icp-review')return '/icp-builder';return founderRoutes.find(r=>!r.path.includes(':')&&(path===r.path||path?.startsWith(r.path+'/')))?.path??null;}
