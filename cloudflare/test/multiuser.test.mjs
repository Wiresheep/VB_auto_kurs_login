import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootstrapStatements} from '../src/schema.generated.js';
import {readFileSync} from 'node:fs';
import {createWorker} from '../src/worker.js';
import {runDue} from '../src/booking.js';
import {b64,digest,encrypt} from '../src/store.js';
import {passwordProof,canonicalEmail} from '../public/auth.js';
import {D1,NOW,environment,fakeProvider,sample} from './helpers.mjs';
let nextIP=1;
const proof=label=>b64(new TextEncoder().encode(label.padEnd(32,'x').slice(0,32)));
function system(env=environment(),provider=fakeProvider()){
  let now=NOW;const worker=createWorker({client:()=>provider,clock:()=>now});
  return {env,provider,setTime:value=>now=value,browser(){let cookie='';const ip='192.0.2.'+nextIP++;
    return {setCookie(value){cookie=value;},cookie:()=>cookie,async call(path,method='GET',data){
      const r=await worker.fetch(new Request('https://kursfenster.example/api/'+path,{method,headers:{Origin:'https://kursfenster.example','Content-Type':'application/json','X-Kursfenster':'1','CF-Connecting-IP':ip,Cookie:cookie},...(data===undefined?{}:{body:JSON.stringify(data)})}),env);
      if(r.headers.has('Set-Cookie'))cookie=r.headers.get('Set-Cookie').split(';')[0];return r;
    }};
  }};
}
async function owner(s){const a=s.browser();assert.equal((await a.call('auth/claim','POST',{email:'owner@example.invalid',ownerCode:s.env.OWNER_PASSWORD,proof:proof('owner-password-proof')})).status,200);return a;}
async function member(s,admin,email){const invite=await(await admin.call('admin/invitations','POST',{})).json(),a=s.browser();assert.equal((await a.call('auth/register','POST',{email,proof:proof(email),token:invite.token,role:'admin'})).status,200);return a;}
async function connect(a,email){assert.equal((await a.call('account','PUT',{email,password:'test-provider-password'})).status,200);}
async function plan(a){const r=await a.call('plans','POST',{occurrenceId:sample().id,studioId:74,day:'2026-11-28',user_id:'owner'});assert.equal(r.status,201);return(await r.json()).id;}
test('legacy owner data, uncertain markers and sessions migrate without assigning them to new users',async()=>{
  const env={...environment(),DB:new D1({legacyOnly:true})},c=sample(),id=crypto.randomUUID(),token=b64(crypto.getRandomValues(new Uint8Array(32)));
  const encrypted=await encrypt(env,{email:'legacy@example.invalid',password:'legacy-provider-password'}),account=await digest(env.APP_SECRET+':account:legacy@example.invalid');
  env.DB.sqlite.prepare('INSERT INTO credentials VALUES(1,?,?,?)').run(account,'legacy-revision',encrypted);
  env.DB.sqlite.prepare("INSERT INTO plans(id,account_id,occurrence_id,studio_id,studio_name,course_name,starts_at,opens_at,status,run_token,lease_until,checks) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(id,account,c.id,74,'Grünstadt',c.name,c.startsAt,c.startsAt-86400000,'verify','legacy-run',NOW+45000,2);
  env.DB.sqlite.prepare('INSERT INTO sessions VALUES(?,?,?)').run(await digest(token),NOW+600000,await digest(env.APP_SECRET+':owner:'+env.OWNER_PASSWORD));
  const before=env.DB.sqlite.prepare('SELECT * FROM plans').get(),s=system(env),a=s.browser();a.setCookie('kf_session='+token);
  const state=await(await a.call('state')).json();assert.equal(state.user.id,'owner');assert.equal(state.user.needsClaim,true);assert.equal(state.email,'legacy@example.invalid');assert.equal(state.plans[0].id,id);
  assert.deepEqual(env.DB.sqlite.prepare('SELECT * FROM plans').get(),before);assert.equal(env.DB.sqlite.prepare('SELECT encrypted FROM user_credentials').get().encrypted,encrypted);
  assert.equal((await a.call('auth/claim','POST',{email:'owner@example.invalid',proof:proof('owner-new'),ownerCode:env.OWNER_PASSWORD})).status,200);
  const memberUser=await member(s,a,'new@example.invalid');assert.equal((await(await memberUser.call('state')).json()).plans.length,0);
  assert.equal((await a.call('auth/claim','POST',{email:'attacker@example.invalid',proof:proof('other'),ownerCode:env.OWNER_PASSWORD})).status,400);
  const old=s.browser();old.setCookie('kf_session='+token);assert.equal((await old.call('state')).status,401);assert.equal((await old.call('session','POST',{password:env.OWNER_PASSWORD})).status,401);
});
test('new users need a valid single-use invitation and cannot select an administrator role',async()=>{
  const s=system(),a=await owner(s),b=s.browser();
  assert.equal((await b.call('auth/register','POST',{email:'no-invite@example.invalid',proof:proof('noinvite')})).status,400);
  const {token}=await(await a.call('admin/invitations','POST',{})).json();
  const c=s.browser(),responses=await Promise.all([b.call('auth/register','POST',{email:'a@example.invalid',proof:proof('a'),token,role:'admin'}),c.call('auth/register','POST',{email:'b@example.invalid',proof:proof('b'),token,role:'admin'})]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,400]);const users=s.env.DB.sqlite.prepare("SELECT * FROM app_users WHERE id!='owner'").all();assert.equal(users.length,1);assert.equal(users[0].role,'member');assert.notEqual(users[0].password_hash,proof('a'));assert.notEqual(users[0].password_hash,proof('b'));
  const logged=responses[0].status===200?b:c;assert.equal((await logged.call('admin/users')).status,403);
});
test('credentials and every plan read, resume and delete stay within the signed-in user',async()=>{
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid'),b=await member(s,admin,'b@example.invalid');await connect(a,'vb-a@example.invalid');await connect(b,'vb-b@example.invalid');
  const idA=await plan(a),idB=await plan(b),stateA=await(await a.call('state')).json(),stateB=await(await b.call('state')).json();
  assert.deepEqual(stateA.plans.map(p=>p.id),[idA]);assert.deepEqual(stateB.plans.map(p=>p.id),[idB]);assert.equal(stateA.email,'vb-a@example.invalid');assert.equal(stateB.email,'vb-b@example.invalid');
  s.env.DB.sqlite.prepare("UPDATE plans SET status='verify' WHERE id=?").run(idA);
  assert.equal((await b.call('plans/'+idA,'PUT',{})).status,400);await b.call('plans/'+idA,'DELETE');assert.ok(s.env.DB.sqlite.prepare('SELECT id FROM plans WHERE id=?').get(idA));
  await b.call('account','DELETE');assert.equal((await(await a.call('state')).json()).connected,true);assert.equal((await(await b.call('state')).json()).connected,false);
  const text=JSON.stringify(stateB);assert.ok(!text.includes('vb-a@example.invalid'));assert.ok(!text.includes('encrypted'));assert.ok(!text.includes('password_hash'));assert.ok(!text.includes(idA));
});
test('Cron authenticates each plan with its own user credentials',async()=>{
  const joined=new Map(),posts=[];let current;
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid'),b=await member(s,admin,'b@example.invalid');await connect(a,'vb-a@example.invalid');await connect(b,'vb-b@example.invalid');await plan(a);await plan(b);
  await runDue(s.env,{clock:()=>NOW,client:()=>{let email;return {async login(account){email=account.email;current=email;},async courses(){return [{...sample(),joined:joined.get(email)??false}];},async join(){posts.push(email);joined.set(email,true);}};}});
  assert.deepEqual(posts.sort(),['vb-a@example.invalid','vb-b@example.invalid']);assert.ok(current);assert.equal((await(await a.call('state')).json()).plans[0].status,'booked');assert.equal((await(await b.call('state')).json()).plans[0].status,'booked');
});
test('disabling a user during preparation blocks the POST and leaves other users active',async()=>{
  const s=system(),admin=await owner(s),b=await member(s,admin,'b@example.invalid');await connect(b,'vb-b@example.invalid');await plan(b);const uid=(await(await b.call('state')).json()).user.id;
  let posts=0;await runDue(s.env,{clock:()=>NOW,client:()=>({async login(){await admin.call('admin/users/'+uid,'PUT',{disabled:true});},async courses(){return [sample()];},async join(){posts++;}})});
  assert.equal(posts,0);assert.equal((await b.call('state')).status,401);assert.equal((await admin.call('state')).status,200);assert.equal((await admin.call('admin/users/owner','PUT',{disabled:true})).status,400);
});
test('reset links are bound to their user, single-use and revoke old sessions',async()=>{
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid'),b=await member(s,admin,'b@example.invalid'),uid=(await(await a.call('state')).json()).user.id;
  const {token}=await(await admin.call('admin/users/'+uid+'/reset','POST',{})).json(),reset=s.browser();
  assert.equal((await reset.call('auth/reset','POST',{email:'b@example.invalid',proof:proof('new'),token})).status,400);
  assert.equal((await reset.call('auth/reset','POST',{email:'a@example.invalid',proof:proof('new'),token})).status,200);assert.equal((await a.call('state')).status,401);assert.equal((await b.call('state')).status,200);
  assert.equal((await reset.call('auth/reset','POST',{email:'a@example.invalid',proof:proof('another'),token})).status,400);
  assert.equal((await s.browser().call('session','POST',{email:'a@example.invalid',proof:proof('new')})).status,200);
});
test('password changes revoke other sessions and preserve provider connection and plans',async()=>{
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid'),other=s.browser();await connect(a,'vb-a@example.invalid');const id=await plan(a);
  assert.equal((await other.call('session','POST',{email:'a@example.invalid',proof:proof('a@example.invalid')})).status,200);
  assert.equal((await a.call('user/password','PUT',{currentProof:proof('a@example.invalid'),proof:proof('new-password')})).status,200);assert.equal((await other.call('state')).status,401);
  const state=await(await a.call('state')).json();assert.equal(state.connected,true);assert.equal(state.plans[0].id,id);
});
test('account deletion removes only its own data and does not cancel provider bookings',async()=>{
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid'),b=await member(s,admin,'b@example.invalid');await connect(a,'vb-a@example.invalid');await connect(b,'vb-b@example.invalid');await plan(a);const idB=await plan(b);
  assert.equal((await a.call('user','DELETE')).status,200);assert.equal((await a.call('state')).status,401);const state=await(await b.call('state')).json();assert.equal(state.plans[0].id,idB);assert.equal(state.connected,true);assert.equal(s.provider.posts,0);assert.equal((await admin.call('user','DELETE')).status,400);
});
test('public registration is an explicit administrator setting and link expiry is enforced',async()=>{
  const s=system(),admin=await owner(s),invite=await(await admin.call('admin/invitations','POST',{})).json();s.setTime(NOW+8*86400000);
  assert.equal((await s.browser().call('auth/register','POST',{email:'expired@example.invalid',proof:proof('expired'),token:invite.token})).status,400);
  s.setTime(NOW);assert.equal((await admin.call('admin/registration','PUT',{open:true})).status,200);
  assert.equal((await s.browser().call('auth/register','POST',{email:'open@example.invalid',proof:proof('open')})).status,200);
});
test('browser password stretching is stable, email-normalized and instance-specific',async()=>{
  const p=await passwordProof('a-test-password-with-15-plus-characters',' User@Example.invalid ','instance-a');
  assert.equal(p,await passwordProof('a-test-password-with-15-plus-characters',canonicalEmail('User@Example.invalid'),'instance-a'));
  assert.notEqual(p,await passwordProof('a-test-password-with-15-plus-characters','user@example.invalid','instance-b'));
  assert.equal(p.length,43);
});
test('generated runtime bootstrap matches both versioned SQL migrations',()=>{
  const files=['0001_initial.sql','0002_multi_user.sql'];const sql=files.map(f=>readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8')).join(';');
  assert.deepEqual(bootstrapStatements,files.flatMap(f=>readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8').split(';').map(s=>s.trim()).filter(Boolean)));
  const db=new D1({legacyOnly:true});db.sqlite.exec(sql);assert.equal(db.sqlite.prepare("SELECT value FROM app_settings WHERE name='schema_version'").get().value,'2');
});
test('concurrent password resets consume the same link once and keep the winning password',async()=>{
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid'),uid=(await(await a.call('state')).json()).user.id;
  const {token}=await(await admin.call('admin/users/'+uid+'/reset','POST',{})).json();
  const results=await Promise.all(['first','second'].map(async value=>({value,response:await s.browser().call('auth/reset','POST',{email:'a@example.invalid',proof:proof(value),token})})));
  assert.deepEqual(results.map(r=>r.response.status).sort(),[200,400]);
  const winner=results.find(r=>r.response.status===200).value,loser=results.find(r=>r.response.status===400).value;
  assert.equal((await s.browser().call('session','POST',{email:'a@example.invalid',proof:proof(winner)})).status,200);
  assert.equal((await s.browser().call('session','POST',{email:'a@example.invalid',proof:proof(loser)})).status,401);
});
test('failed registration leaves an invitation usable and reapplying migration preserves member ownership',async()=>{
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid');await connect(a,'vb-a@example.invalid');const id=await plan(a),before=await(await a.call('state')).json();
  const {token}=await(await admin.call('admin/invitations','POST',{})).json();
  assert.equal((await s.browser().call('auth/register','POST',{email:'a@example.invalid',proof:proof('duplicate'),token})).status,400);
  assert.equal((await s.browser().call('auth/register','POST',{email:'b@example.invalid',proof:proof('new'),token})).status,200);
  s.env.DB.sqlite.exec(readFileSync(new URL('../migrations/0002_multi_user.sql',import.meta.url),'utf8'));
  const after=await(await a.call('state')).json();assert.equal(after.plans[0].id,id);assert.equal(after.email,before.email);assert.equal(after.user.id,before.user.id);
  assert.deepEqual((await(await admin.call('state')).json()).plans,[]);
});
test('deleting a member during preparation prevents submission and preserves another member',async()=>{
  const s=system(),admin=await owner(s),a=await member(s,admin,'a@example.invalid'),b=await member(s,admin,'b@example.invalid');await connect(a,'vb-a@example.invalid');await connect(b,'vb-b@example.invalid');await plan(a);
  let posts=0;await runDue(s.env,{clock:()=>NOW,client:()=>({async login(){assert.equal((await a.call('user','DELETE')).status,200);},async courses(){return [sample()];},async join(){posts++;}})});
  assert.equal(posts,0);assert.equal((await a.call('state')).status,401);assert.equal((await(await b.call('state')).json()).connected,true);
});
test('authentication and admin operations keep the same-origin boundary and limit guesses',async()=>{
  const s=system(),a=await owner(s),worker=createWorker({clock:()=>NOW});
  for(const path of ['session','auth/claim','auth/register','auth/reset','admin/invitations']){
    const r=await worker.fetch(new Request('https://kursfenster.example/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Kursfenster':'1',Origin:'https://elsewhere.invalid',Cookie:a.cookie()},body:'{}'}),s.env);assert.equal(r.status,401);
  }
  const attacker=s.browser();for(let i=0;i<10;i++)assert.equal((await attacker.call('session','POST',{email:'owner@example.invalid',proof:proof('wrong')})).status,401);
  assert.equal((await attacker.call('session','POST',{email:'owner@example.invalid',proof:proof('owner-password-proof')})).status,429);
  assert.equal((await a.call('state')).status,200);
});
