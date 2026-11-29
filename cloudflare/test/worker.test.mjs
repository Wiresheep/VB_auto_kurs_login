import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from '../src/worker.js';
import {encrypt,decrypt} from '../src/store.js';
import {NOW,environment,fakeProvider} from './helpers.mjs';

function browser(env=environment()){
  let cookie='',now=NOW;const provider=fakeProvider(),worker=createWorker({client:()=>provider,clock:()=>now});
  return {env,provider,setTime:value=>now=value,async call(path,method='GET',data,headers={}){
    const r=await worker.fetch(new Request('https://kursfenster.example/api/'+path,{method,headers:{Origin:'https://kursfenster.example','X-Kursfenster':'1','Content-Type':'application/json',Cookie:cookie,...headers},...(data===undefined?{}:{body:JSON.stringify(data)})}),env);
    if(r.headers.has('Set-Cookie'))cookie=r.headers.get('Set-Cookie').split(';')[0];return r;
  }};
}
test('private API requires a session, same-origin mutations and configured secrets',async()=>{
  const b=browser();assert.equal((await b.call('state')).status,401);
  assert.equal((await b.call('session','POST',{password:b.env.OWNER_PASSWORD},{Origin:'https://untrusted.invalid'})).status,401);
  const login=await b.call('session','POST',{password:b.env.OWNER_PASSWORD});assert.equal(login.status,200);assert.match(login.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);
  const response=await b.call('state');assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal((await response.json()).connected,false);
  b.setTime(NOW+604800001);assert.equal((await b.call('state')).status,401);
  assert.equal((await browser({...environment(),APP_SECRET:''}).call('state')).status,503);
});
test('setup errors identify missing or short runtime keys without disclosing values or touching D1',async()=>{
  const cases=[
    [{APP_SECRET:undefined},/APP_SECRET fehlt im laufenden Worker/],
    [{OWNER_PASSWORD:''},/OWNER_PASSWORD fehlt im laufenden Worker/],
    [{APP_SECRET:'private-short-key'},/APP_SECRET ist zu kurz \(mindestens 32 Zeichen\)/],
    [{OWNER_PASSWORD:'private-short-code'},/OWNER_PASSWORD ist zu kurz \(mindestens 20 Zeichen\)/],
    [{APP_SECRET:{private:'not-a-string'}},/APP_SECRET fehlt im laufenden Worker/]
  ];
  for(const [change,expected] of cases){
    const env={...environment(),...change};env.DB.before=()=>assert.fail('Setup must not access D1');const b=browser(env);
    for(const path of ['state','session']){
      const response=await b.call(path,path==='session'?'POST':'GET',path==='session'?{password:'submitted-private-code'}:undefined);
      assert.equal(response.status,503);assert.equal(response.headers.get('Cache-Control'),'no-store');const text=await response.text();assert.match(text,expected);
      for(const value of [env.APP_SECRET,env.OWNER_PASSWORD,'submitted-private-code','not-a-string'])if(typeof value==='string'&&value)assert.ok(!text.includes(value),'Secret values must not appear in diagnostics');
    }
    assert.equal(b.provider.posts,0);
  }
});
test('minimum setup lengths preserve the private session boundary',async()=>{
  for(const [key,length] of [['APP_SECRET',32],['OWNER_PASSWORD',20]]){
    const env={...environment(),[key]:'x'.repeat(length-1)};assert.equal((await browser(env).call('state')).status,503);
    env[key]='x'.repeat(length);assert.equal((await browser(env).call('state')).status,401);
  }
  const b=browser({...environment(),APP_SECRET:'x'.repeat(32),OWNER_PASSWORD:'y'.repeat(20)});
  assert.equal((await b.call('session','POST',{password:'y'.repeat(20)})).status,200);
});
test('missing D1 binding is actionable and never discloses login input',async()=>{
  for(const DB of [undefined,{}]){
    const b=browser({...environment(),DB});const response=await b.call('session','POST',{password:'private-submitted-login-code'});
    assert.equal(response.status,503);const text=await response.text();assert.match(text,/nicht als DB verbunden/);assert.ok(!text.includes('private-submitted-login-code'));
  }
});
test('missing application tables are distinguished from unrelated database failures',async()=>{
  for(const table of ['user_credentials','plans','sessions','login_limits','meta']){
    const b=browser();assert.equal((await b.call('session','POST',{password:b.env.OWNER_PASSWORD})).status,200);
    b.env.DB.sqlite.exec('DROP TABLE '+table);
    const response=table==='login_limits'?await b.call('session','POST',{password:b.env.OWNER_PASSWORD}):await b.call('state');
    assert.equal(response.status,503);const text=await response.text();assert.match(text,/Datenbanktabellen fehlen/);assert.match(text,/npm run deploy/);assert.ok(!text.includes(b.env.OWNER_PASSWORD));assert.equal(b.provider.posts,0);
  }
  const b=browser();b.env.DB.before=()=>{throw new Error('private-unrelated-database-details');};
  const response=await b.call('session','POST',{password:b.env.OWNER_PASSWORD});assert.equal(response.status,500);assert.ok(!(await response.text()).includes('private-unrelated-database-details'));
});
test('complete account / authoritative planning / duplicate / deletion flow preserves IDs and encrypts secrets',async()=>{
  const b=browser();await b.call('session','POST',{password:b.env.OWNER_PASSWORD});
  assert.equal((await b.call('account','PUT',{email:'test@example.invalid',password:'private-test-password'})).status,200);
  const raw=await b.env.DB.prepare('SELECT * FROM credentials').first();assert.ok(!raw.encrypted.includes('private-test-password'));assert.ok(!raw.encrypted.includes('test@example.invalid'));
  const list=await(await b.call('courses?day=2026-11-28&studio=74')).json();assert.equal(list.courses[0].id,'9223372036854775806');
  const input={occurrenceId:list.courses[0].id,studioId:74,day:'2026-11-28',name:'Untrusted',startsAt:0};
  const created=await b.call('plans','POST',input);assert.equal(created.status,201);const {id}=await created.json();
  const row=await b.env.DB.prepare('SELECT * FROM plans').first();assert.equal(row.course_name,'Pilates');assert.equal(row.starts_at,b.provider?NOW+23*3600000:0);assert.equal(row.occurrence_id,input.occurrenceId);assert.equal(b.provider.posts,0);
  assert.equal((await b.call('plans','POST',input)).status,400);assert.equal((await b.call('plans/'+id,'PUT',{})).status,400);
  await b.call('plans/'+id,'DELETE');assert.equal((await(await b.call('state')).json()).plans.length,0);assert.equal(b.provider.posts,0);
  await b.call('account','DELETE');assert.equal((await(await b.call('state')).json()).connected,false);
  await b.call('session','DELETE');assert.equal((await b.call('state')).status,401);
});
test('manual resume cannot reset an uncertain submission into a fresh booking',async()=>{
  const b=browser();await b.call('session','POST',{password:b.env.OWNER_PASSWORD});await b.call('account','PUT',{email:'test@example.invalid',password:'private-test-password'});
  const {id}=await(await b.call('plans','POST',{occurrenceId:'9223372036854775806',studioId:74,day:'2026-11-28'})).json();
  await b.env.DB.prepare("UPDATE plans SET status='verify',checks=3,next_attempt=NULL WHERE id=?").bind(id).run();
  assert.equal((await b.call('plans/'+id,'PUT',{})).status,200);const p=await b.env.DB.prepare('SELECT * FROM plans').first();assert.equal(p.status,'verify');assert.equal(p.checks,0);assert.equal(p.next_attempt,NOW);
});
test('login attempts are limited and oversized bodies fail before password processing',async()=>{
  const b=browser();assert.equal((await b.call('session','POST',{password:'a'.repeat(9000)})).status,400);
  for(let n=0;n<10;n++)assert.equal((await b.call('session','POST',{password:'wrong'})).status,401);
  assert.equal((await b.call('session','POST',{password:b.env.OWNER_PASSWORD})).status,429);
  b.setTime(NOW+300001);assert.equal((await b.call('session','POST',{password:b.env.OWNER_PASSWORD})).status,200);
});
test('AES-GCM uses fresh IVs, detects alteration and cannot decrypt with another application key',async()=>{
  const env=environment(),account={email:'test@example.invalid',password:'test-password'};
  const a=await encrypt(env,account),b=await encrypt(env,account);assert.notEqual(a,b);assert.deepEqual(await decrypt(env,a),account);
  const [iv,cipher]=a.split('.');await assert.rejects(decrypt(env,iv+'.'+(cipher[0]==='A'?'B':'A')+cipher.slice(1)),{code:'account'});
  await assert.rejects(decrypt({...env,APP_SECRET:'other-test-key'},a),{code:'account'});
});
