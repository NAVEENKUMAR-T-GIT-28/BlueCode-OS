import {spawn} from 'node:child_process';
import {PREVIEW_PORT} from '../src/config/ports.js';
// Explicit --port makes Next fail on EADDRINUSE instead of selecting another port.
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port',String(PREVIEW_PORT)],{stdio:'inherit'});
child.on('error',e=>{console.error(e.message);process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??1;});
