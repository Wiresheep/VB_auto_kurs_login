import {Provider,Failure,dayOf,offered,identifier,dayRange} from './provider.js';
import {configured,configurationIssues,accountRow,decrypt,saveAccount,deleteAccount} from './store.js';
import {ensureSchema} from './schema.js';
import {publicSalt,userSession,personalSignIn,claimOwner,register,resetPassword,createInvitation,changePassword,issueSession,throttle} from './auth.js';
import {runDue} from './booking.js';

const messages={unauthorized:'E-Mail oder Passwort stimmt nicht. Bitte erneut anmelden.',forbidden:'Diese Funktion ist nur für den Betreiber verfügbar.',invite:'Der Einladungs- oder Rücksetzungslink ist ungültig, abgelaufen oder bereits verwendet.',claimed:'Der bisherige Zugang wurde bereits in ein persönliches Konto übernommen.',claim_first:'Bitte zuerst deinen bisherigen Zugang in ein persönliches Konto übernehmen.',setup:'Die Cloudflare-Einrichtung ist noch nicht abgeschlossen.',database_binding:'Die D1-Datenbank ist im laufenden Worker nicht als DB verbunden. Bitte in Cloudflare die Datenbank-Verknüpfung DB prüfen.',database_schema:'Die Datenbanktabellen fehlen noch. Bitte in Cloudflare unter Settings → Build den Deploy-Befehl npm run deploy verwenden und erneut bereitstellen.',input:'Bitte die Angaben prüfen.',network:'VeniceBeach ist gerade nicht erreichbar. Bitte erneut versuchen.',account:'Bitte VeniceBeach-Zugang und Kursberechtigung prüfen.',response:'Die Antwort des Kursplans konnte nicht gelesen werden.',course:'Der Kurs ist nicht mehr eindeutig buchbar. Bitte die Kurse neu laden.',rate:'Zu viele Anmeldeversuche. Bitte fünf Minuten warten.',conflict:'Diese Angaben sind bereits vergeben oder wurden gerade geändert. Bitte prüfen und erneut versuchen.',owner_delete:'Das Betreiberkonto kann hier nicht gelöscht werden.'};
function databaseFailure(error) {
  const visited=new Set(),tables=new Set(['credentials','plans','sessions','login_limits','meta','app_users','user_credentials','plan_owners','session_owners','invitations','app_settings']);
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
        await ensureSchema(env);
        if(method!=='GET'&&(request.headers.get('Origin')!==url.origin||request.headers.get('X-Kursfenster')!=='1')) throw new Failure('unauthorized');
        if(path==='/api/auth/config'&&method==='GET'){
          const owner=await env.DB.prepare("SELECT email FROM app_users WHERE id='owner'").first();
          const open=await env.DB.prepare("SELECT value FROM app_settings WHERE name='registration_open'").first();
          return reply({salt:await publicSalt(env),ownerClaimed:!!owner?.email,registrationOpen:open?.value==='1'});
        }
        if(method==='POST'&&['/api/session','/api/auth/claim','/api/auth/register','/api/auth/reset'].includes(path)){
          const input=await body(request),handlers={'/api/session':personalSignIn,'/api/auth/claim':claimOwner,'/api/auth/register':register,'/api/auth/reset':resetPassword};
          return reply({ok:true},200,{'Set-Cookie':await handlers[path](env,request,input,clock())});
        }
        const current=await userSession(env,request,clock());if(!current)throw new Failure('unauthorized');
        const uid=current.user_id,admin=current.role==='admin';
        if(path==='/api/session'&&method==='DELETE'){
          await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(current.token_hash).run();
          return reply({ok:true},200,{'Set-Cookie':'kf_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'});
        }
        if(path==='/api/state'&&method==='GET'){
          const row=await accountRow(env,uid),account=row?await decrypt(env,row.encrypted):null;
          const {results:plans}=await env.DB.prepare('SELECT p.id,p.studio_name,p.course_name,p.starts_at,p.opens_at,p.status,p.message,p.next_attempt FROM plans p JOIN plan_owners o ON o.plan_id=p.id WHERE o.user_id=? ORDER BY p.starts_at').bind(uid).all();
          const meta=await env.DB.prepare('SELECT last_checked FROM meta WHERE id=1').first();
          return reply({connected:!!account,email:account?.email??'',lastChecked:meta?.last_checked??null,plans,version:'0.2.0',user:{id:uid,email:current.email,role:current.role,needsClaim:uid==='owner'&&!current.email}});
        }
        if(path==='/api/user/password'&&method==='PUT'){
          await throttle(env,request,clock(),'password-change');
          const updated=await changePassword(env,current,await body(request));
          return reply({ok:true},200,{'Set-Cookie':await issueSession(env,updated,clock())});
        }
        if(path==='/api/user'&&method==='DELETE'){
          if(admin)throw new Failure('owner_delete');
          await env.DB.batch([
            env.DB.prepare('DELETE FROM plans WHERE id IN(SELECT plan_id FROM plan_owners WHERE user_id=?)').bind(uid),
            env.DB.prepare('DELETE FROM sessions WHERE token_hash IN(SELECT token_hash FROM session_owners WHERE user_id=?)').bind(uid),
            env.DB.prepare('DELETE FROM user_credentials WHERE user_id=?').bind(uid),
            env.DB.prepare('DELETE FROM invitations WHERE target_user_id=? OR used_by=?').bind(uid,uid),
            env.DB.prepare('DELETE FROM app_users WHERE id=?').bind(uid)
          ]);return reply({ok:true},200,{'Set-Cookie':'kf_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'});
        }
        if(path.startsWith('/api/admin/')){
          if(!admin)throw new Failure('forbidden');
          if(!current.email)throw new Failure('claim_first');
          if(path==='/api/admin/users'&&method==='GET'){
            const {results:users}=await env.DB.prepare('SELECT id,email,role,disabled_at,created_at FROM app_users ORDER BY created_at,id').all();
            const open=await env.DB.prepare("SELECT value FROM app_settings WHERE name='registration_open'").first();
            return reply({users,registrationOpen:open?.value==='1'});
          }
          if(path==='/api/admin/registration'&&method==='PUT'){
            const input=await body(request);if(typeof input.open!=='boolean')throw new Failure('input');
            await env.DB.prepare("UPDATE app_settings SET value=? WHERE name='registration_open'").bind(input.open?'1':'0').run();return reply({ok:true});
          }
          if(path==='/api/admin/invitations'&&method==='POST')return reply(await createInvitation(env,current,'invite',clock()),201);
          const target=/^\/api\/admin\/users\/([a-z0-9-]{1,40})(?:\/(reset))?$/.exec(path);
          if(target&&target[2]==='reset'&&method==='POST')return reply(await createInvitation(env,current,'reset',clock(),target[1]),201);
          if(target&&!target[2]&&method==='PUT'){
            const input=await body(request);if(target[1]==='owner'||typeof input.disabled!=='boolean')throw new Failure('input');
            await env.DB.batch([
              env.DB.prepare('UPDATE app_users SET disabled_at=?,auth_tag=? WHERE id=?').bind(input.disabled?clock():null,crypto.randomUUID(),target[1]),
              env.DB.prepare('DELETE FROM sessions WHERE token_hash IN(SELECT token_hash FROM session_owners WHERE user_id=?)').bind(target[1])
            ]);return reply({ok:true});
          }
          return reply({error:'Diese Funktion ist nicht verfügbar.'},404);
        }
        if(path==='/api/account'&&method==='PUT'){
          const {email,password}=await body(request);
          if(typeof email!=='string'||!email.trim()||email.length>200||typeof password!=='string'||!password||password.length>512)throw new Failure('input');
          const account={email:email.trim(),password};await client().login(account);await saveAccount(env,account,uid,current.auth_tag);return reply({ok:true});
        }
        if(path==='/api/account'&&method==='DELETE'){await deleteAccount(env,uid);return reply({ok:true});}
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
          const row=await accountRow(env,uid);if(!row) throw new Failure('account');
          const api=client(),studios=await api.studios(),location=studios.find(s=>s.id===studio);
          const matches=(await api.courses(day,studio)).filter(c=>c.id===id);
          if(!location||matches.length!==1||!offered(matches[0],studio,day,clock())) throw new Failure('course');
          const c=matches[0],uuid=crypto.randomUUID();
          const existing=await env.DB.prepare('SELECT COUNT(*) AS count FROM plan_owners WHERE user_id=?').bind(uid).first();if(existing.count>=100) throw new Failure('input');
          const results=await env.DB.batch([env.DB.prepare("INSERT INTO plans(id,account_id,occurrence_id,studio_id,studio_name,course_name,starts_at,opens_at,next_attempt) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM user_credentials c JOIN app_users u ON u.id=c.user_id WHERE c.user_id=? AND c.revision=? AND u.auth_tag=? AND u.disabled_at IS NULL) AND (SELECT COUNT(*) FROM plan_owners WHERE user_id=?)<100 ON CONFLICT(account_id,occurrence_id,studio_id) DO NOTHING")
            .bind(uuid,row.account_id,id,studio,location.name,c.name,c.startsAt,c.startsAt-86400000,c.startsAt-86400000,uid,row.revision,current.auth_tag,uid),
            env.DB.prepare('INSERT INTO plan_owners(plan_id,user_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM plans WHERE id=?)').bind(uuid,uid,uuid)]);
          if(results[0].meta.changes!==1) throw new Failure('conflict');
          return reply({ok:true,id:uuid},201);
        }
        const planRoute=/^\/api\/plans\/([a-f0-9-]{36})$/.exec(path);
        if(planRoute&&method==='DELETE') { await env.DB.prepare('DELETE FROM plans WHERE id=? AND id IN(SELECT plan_id FROM plan_owners WHERE user_id=?)').bind(planRoute[1],uid).run();return reply({ok:true}); }
        if(planRoute&&method==='PUT') {
          const p=await env.DB.prepare('SELECT * FROM plans WHERE id=? AND id IN(SELECT plan_id FROM plan_owners WHERE user_id=?)').bind(planRoute[1],uid).first();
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
        return reply({error:messages[code]??'Die Aktion konnte nicht abgeschlossen werden. Bitte erneut versuchen.'},code==='unauthorized'?401:code==='forbidden'?403:['setup','database_binding','database_schema'].includes(code)?503:code==='rate'?429:code==='internal'?500:400);
      }
    },
    async scheduled(_event,env,ctx) { ctx.waitUntil(runDue(env,{client,clock})); }
  };
}
export default createWorker();
