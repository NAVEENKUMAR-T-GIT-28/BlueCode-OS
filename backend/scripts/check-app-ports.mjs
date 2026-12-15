import {checkPort} from './dev-ports.mjs';
const groups={founder:[5173,4000],preview:[5172],mock:[4199]};
const group=process.argv[2]??'founder';
if(!Object.hasOwn(groups,group))throw Error('Expected founder, preview or mock');
for(const port of groups[group]){
  try{await checkPort(port);}
  catch(error){console.error(error.message);process.exitCode=1;}
}
