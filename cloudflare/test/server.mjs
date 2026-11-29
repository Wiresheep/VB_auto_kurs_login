// Local UI test server. Provider traffic is simulated; production never imports this file.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createWorker} from '../src/worker.js';
import {runDue} from '../src/booking.js';
import {NOW,environment,fakeProvider} from './helpers.mjs';
let env,provider;
function reset(){env=environment();provider=fakeProvider();
provider.login=async account=>{if(account.password!=='test-only-provider-password')throw new Error('test account rejected');};
env.ASSETS={async fetch(request){
  const path=new URL(request.url).pathname;
  if(!/^\/[a-z0-9.\/-]*$/i.test(path)||path.includes('..'))return new Response(null,{status:404});
  try{const body=await readFile(new URL('../public'+(path==='/'?'/index.html':path),import.meta.url));
    const ext=path.split('.').at(-1),types={js:'application/javascript',css:'text/css',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json'};
    return new Response(body,{headers:{'Content-Type':types[ext]??'text/html'}});
  }catch{return new Response(null,{status:404});}
}};}
reset();
const worker=createWorker({client:()=>provider,clock:()=>NOW});
let running=false;
const timer=setInterval(async()=>{if(running)return;running=true;try{await runDue(env,{client:()=>provider,clock:()=>NOW});}finally{running=false;}},1000);
const server=createServer(async(req,res)=>{
  try{
    if(req.url==='/__reset'&&req.method==='POST'){reset();res.writeHead(204);res.end();return;}
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const response=await worker.fetch(new Request('http://localhost:3000'+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}),env);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end('Local test server error');}
});
server.listen(3000,'127.0.0.1');
process.on('SIGTERM',()=>{clearInterval(timer);server.close();});
