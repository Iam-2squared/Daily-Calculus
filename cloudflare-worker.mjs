import { createServer } from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import { createAppWithStore } from './server/app-core.ts';
import { configuredCloudStore } from './server/store-cloud.ts';
let app;
const server=createServer((req,res)=>{
 try{app??=createAppWithStore(configuredCloudStore(),{secureCookies:true});app(req,res);}
 catch{if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'SERVICE_UNAVAILABLE'}));}else res.destroy();}
});
server.listen(8080);
export default {async fetch(request,env){const path=new URL(request.url).pathname;if(path==='/api'||path.startsWith('/api/'))return handleAsNodeRequest(8080,request);return env.ASSETS.fetch(request);}};
