import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
export const ports=Object.freeze([4000,5172,54042]);
export function validateDocker(info,endpoint){
 if(info.trim()!=='linux'||endpoint.trim()!=='npipe:////./pipe/dockerDesktopLinuxEngine')throw Error('Expected local Docker Desktop Linux engine');
}
export function validateImages(images){
 for(const name of ['postgres:17','postgrest/postgrest:v12.2.12'])if(!/^sha256:[a-f0-9]{64}$/.test(images[name]??''))throw Error('Missing local image: '+name);
}
export async function checkPort(port){
 const server=createServer();
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({host:'127.0.0.1',port,exclusive:true},resolve);});
 await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
}
export async function preflight({docker,probe=checkPort}){
 validateDocker(docker(['--context','desktop-linux','info','--format','{{.OSType}}']),docker(['context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}']));
 const images={};for(const name of ['postgres:17','postgrest/postgrest:v12.2.12'])images[name]=docker(['--context','desktop-linux','image','inspect','--format','{{.Id}}',name]).trim();
 validateImages(images);
 for(const port of ports)await probe(port);
 return {ports,images,activation:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const result=await preflight({docker:args=>execFileSync('docker',args,{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']})});console.log(JSON.stringify(result,null,2));console.log('PREFLIGHT PASSED - NO SERVICES STARTED');}
 catch(error){console.error('Preflight blocked:',error.message);process.exitCode=1;}
}
