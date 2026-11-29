import {Provider,Failure,dayOf,offered,identifier,dayRange} from './provider.js';
import {configured,configurationIssues,accountRow,decrypt,saveAccount,session,signIn} from './store.js';
import {runDue} from './booking.js';

const messages={unauthorized:'Bitte mit deinem Kursfenster-Zugangscode anmelden.',setup:'Die Cloudflare-Einrichtung ist noch nicht abgeschlossen.',database_binding:'Die D1-Datenbank ist im laufenden Worker nicht als DB verbunden. Bitte in Cloudflare die Datenbank-Verknüpfung DB prüfen.',database_schema:'Die Datenbanktabellen fehlen noch. Bitte in Cloudflare unter Settings → Build den Deploy-Befehl npm run deploy verwenden und erneut bereitstellen.',input:'Bitte die Angaben prüfen.',network:'VeniceBeach ist gerade nicht erreichbar. Bitte erneut versuchen.',account:'Bitte VeniceBeach-Zugang und Kursberechtigung prüfen.',response:'Die Antwort des Kursplans konnte nicht gelesen werden.',course:'Der Kurs ist nicht mehr eindeutig buchbar. Bitte die Kurse neu laden.',rate:'Zu viele Anmeldeversuche. Bitte fünf Minuten warten.',conflict:'Der Kurs ist bereits geplant oder die Zugangsdaten wurden gerade geändert.'};
function databaseFailure(error) {
  const visited=new Set(),tables=new Set(['credentials','plans','sessions','login_limits','meta']);
  for(let current=error;current&&typeof current==='object'&&!visited.has(current)&&visited.size<5;current=current.cause) {
    visited.add(current);
    const table=typeof current.message==='string'?/\bno such table:\s*(?:main\.)?["'`]?([a-z_][a-z0-9_]*)\b/i.exec(current.message)?.[1]:null;
    if(table&&tables.has(table.toLowerCase())) return 'database_schema';
  }
  return 'internal';
}
const security={
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
};
const reply=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{...security,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}});
async function body(request) {
  if(!request.headers.get('Content-Type')?.startsWith('application/json')) throw new Failure('input');
  if(Number(request.headers.get('Content-Length'))>8192||!request.body) throw new Failure('input');
  const reader=request.body.getReader(),chunks=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();throw new Failure('input');}chunks.push(value);}
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
  const text=new TextDecoder().decode(bytes);
  try { const value=JSON.parse(text);if(!value||Array.isArray(value)||typeof value!=='object') throw 0;return value; } catch { throw new Failure('input'); }
}
export function createWorker({client=()=>new Provider(),clock=()=>Date.now()}={}) {
  return {
    async fetch(request,env) {
      const url=new URL(request.url),path=url.pathname,method=request.method;
      if(!path.startsWith('/api/')) {
        const asset=await env.ASSETS.fetch(request);
        const response=new Response(asset.body,asset);for(const [k,v] of Object.entries(security)) response.headers.set(k,v);
        return response;
      }
      try {
        if(!configured(env)) throw new Failure('setup');
        if(typeof env.DB?.prepare!=='function') throw new Failure('database_binding');
        if(method!=='GET'&&(request.headers.get('Origin')!==url.origin||request.headers.get('X-Kursfenster')!=='1')) throw new Failure('unauthorized');
        if(path==='/api/session'&&method==='POST') {
          const input=await body(request);
          const cookie=await signIn(env,request,input.password,clock());
          return reply({ok:true},200,{'Set-Cookie':cookie});
        }
        const current=await session(env,request,clock());if(!current) throw new Failure('unauthorized');
        if(path==='/api/session'&&method==='DELETE') {
          await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(current.token_hash).run();
          return reply({ok:true},200,{'Set-Cookie':'kf_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'});
        }
        if(path==='/api/state'&&method==='GET') {
          const row=await accountRow(env),account=row?await decrypt(env,row.encrypted):null;
          const {results:plans}=await env.DB.prepare('SELECT id,studio_name,course_name,starts_at,opens_at,status,message,next_attempt FROM plans ORDER BY starts_at').all();
          const meta=await env.DB.prepare('SELECT last_checked FROM meta WHERE id=1').first();
          return reply({connected:!!account,email:account?.email??'',lastChecked:meta?.last_checked??null,plans,version:'0.1.2'});
        }
        if(path==='/api/account'&&method==='PUT') {
          const {email,password}=await body(request);
          if(typeof email!=='string'||!email.trim()||email.length>200||typeof password!=='string'||!password||password.length>512) throw new Failure('input');
          const account={email:email.trim(),password};await client().login(account);await saveAccount(env,account);
          return reply({ok:true});
        }
        if(path==='/api/account'&&method==='DELETE') { await env.DB.prepare('DELETE FROM credentials WHERE id=1').run();return reply({ok:true}); }
        if(path==='/api/studios'&&method==='GET') return reply({studios:await client().studios()});
        if(path==='/api/courses'&&method==='GET') {
          const day=url.searchParams.get('day'),studio=Number(url.searchParams.get('studio'));dayRange(day??'');
          if(day<dayOf(clock())||day>dayOf(clock()+21*86400000)) throw new Failure('input');
          const courses=await client().courses(day,studio);
          return reply({courses:courses.filter(c=>offered(c,studio,day,clock())).map(c=>({id:c.id,name:c.name,studioId:c.studioId,startsAt:c.startsAt,opensAt:c.startsAt-86400000}))});
        }
        if(path==='/api/plans'&&method==='POST') {
          const input=await body(request),id=identifier(input.occurrenceId),studio=Number(input.studioId),day=String(input.day??'');dayRange(day);
          if(day<dayOf(clock())||day>dayOf(clock()+21*86400000)) throw new Failure('input');
          const row=await accountRow(env);if(!row) throw new Failure('account');
          const api=client(),studios=await api.studios(),location=studios.find(s=>s.id===studio);
          const matches=(await api.courses(day,studio)).filter(c=>c.id===id);
          if(!location||matches.length!==1||!offered(matches[0],studio,day,clock())) throw new Failure('course');
          const c=matches[0],uuid=crypto.randomUUID();
          const existing=await env.DB.prepare('SELECT COUNT(*) AS count FROM plans').first();if(existing.count>=100) throw new Failure('input');
          const result=await env.DB.prepare("INSERT INTO plans(id,account_id,occurrence_id,studio_id,studio_name,course_name,starts_at,opens_at,next_attempt) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM credentials WHERE revision=?) ON CONFLICT(account_id,occurrence_id,studio_id) DO NOTHING")
            .bind(uuid,row.account_id,id,studio,location.name,c.name,c.startsAt,c.startsAt-86400000,c.startsAt-86400000,row.revision).run();
          if(result.meta.changes!==1) throw new Failure('conflict');
          return reply({ok:true,id:uuid},201);
        }
        const planRoute=/^\/api\/plans\/([a-f0-9-]{36})$/.exec(path);
        if(planRoute&&method==='DELETE') { await env.DB.prepare('DELETE FROM plans WHERE id=?').bind(planRoute[1]).run();return reply({ok:true}); }
        if(planRoute&&method==='PUT') {
          const p=await env.DB.prepare('SELECT * FROM plans WHERE id=?').bind(planRoute[1]).first();
          if(!p||!['action','verify','retry'].includes(p.status)) throw new Failure('input');
          if(p.status!=='verify'&&p.starts_at<=clock()) throw new Failure('course');
          await env.DB.prepare("UPDATE plans SET status=CASE WHEN status='verify' THEN 'verify' ELSE 'planned' END,next_attempt=?,checks=0 WHERE id=? AND status IN ('action','verify','retry')")
            .bind(clock(),p.id).run();return reply({ok:true});
        }
        return reply({error:'Diese Funktion ist nicht verfügbar.'},404);
      } catch(error) {
        const code=error instanceof Failure?error.code:databaseFailure(error);
        if(code==='setup') {
          // Only fixed variable names and validation reasons leave the Worker, never their values.
          return reply({error:messages.setup+' '+configurationIssues(env).join(' ')+' Bitte in Cloudflare unter Settings → Variables and Secrets speichern und bereitstellen.'},503);
        }
        return reply({error:messages[code]??'Die Aktion konnte nicht abgeschlossen werden. Bitte erneut versuchen.'},code==='unauthorized'?401:['setup','database_binding','database_schema'].includes(code)?503:code==='rate'?429:code==='internal'?500:400);
      }
    },
    async scheduled(_event,env,ctx) { ctx.waitUntil(runDue(env,{client,clock})); }
  };
}
export default createWorker();
