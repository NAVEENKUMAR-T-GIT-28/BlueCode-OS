import {createServer} from 'node:net';
import {execFileSync} from 'node:child_process';

export function portConflict(port){
  const options={encoding:'utf8',windowsHide:true,timeout:5000,stdio:['ignore','pipe','ignore']};
  let owner='process unavailable';
  try{
    if(process.platform==='win32'){
      const lines=execFileSync('netstat.exe',['-ano'],options).split(/\r?\n/);
      const row=lines.map(line=>line.trim().split(/\s+/)).find(fields=>
        fields[0]==='TCP' && fields[1]?.endsWith(':'+port) && fields[2]?.endsWith(':0') && /^\d+$/.test(fields[4]));
      if(row){
        owner='PID '+row[4];
        const name=execFileSync('tasklist.exe',['/FI','PID eq '+row[4],'/FO','CSV','/NH'],options).match(/^"([^"]+)"/m);
        if(name)owner+=' ('+name[1]+')';
      }
    }else{
      owner=execFileSync('lsof',['-nP','-iTCP:'+port,'-sTCP:LISTEN','-Fpc'],options).trim()||owner;
    }
  }catch{/* Owner details may be restricted. Never terminate another process. */}
  return 'Port '+port+' is occupied by '+owner+'. Stop the conflicting service manually.';
}

export async function checkPort(port){
  for(const host of ['127.0.0.1','::1']){
    const probe=createServer();
    await new Promise((resolve,reject)=>{
      probe.once('error',error=>{
        if(host==='::1' && ['EADDRNOTAVAIL','EAFNOSUPPORT'].includes(error.code))return resolve();
        reject(error.code==='EADDRINUSE'?new Error(portConflict(port)):error);
      });
      probe.listen({host,port,exclusive:true},()=>probe.close(resolve));
    });
  }
}

export function fixedFrontend(){
  return {
    name:'bluecode-fixed-frontend',
    apply:'serve',
    async configResolved(config){
      const options=config.isPreview?config.preview:config.server;
      if(config.env?.VITE_API_URL && config.env.VITE_API_URL.replace(/\/$/,'')!=='http://127.0.0.1:4000/api')
        throw Error('Development VITE_API_URL must be http://127.0.0.1:4000/api');
      if(options.port!==5173 || !options.strictPort)throw Error('Development frontend requires strict port 5173');
      await checkPort(5173);
    }
  };
}
