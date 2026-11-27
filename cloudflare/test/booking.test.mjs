import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDue} from '../src/booking.js';
import {Failure} from '../src/provider.js';
import {saveAccount} from '../src/store.js';
import {NOW,sample,fixture,fakeProvider} from './helpers.mjs';

test('future opening sends nothing; confirmed booking persists a marker before the only POST',async()=>{
  const f=await fixture(sample(NOW+25*3600000)),api=fakeProvider(f.c);let now=NOW;
  const original=api.join;api.join=async c=>{assert.equal((await f.plan()).status,'verify');return original.call(api,c);};
  await runDue(f.env,{client:()=>api,clock:()=>now});assert.equal(api.posts,0);assert.equal((await f.plan()).status,'planned');
  now+=3600000;await runDue(f.env,{client:()=>api,clock:()=>now});assert.equal(api.posts,1);assert.equal((await f.plan()).status,'booked');
  await runDue(f.env,{client:()=>api,clock:()=>now+60000});assert.equal(api.posts,1);
});
test('already joined is confirmed without POST',async()=>{
  const f=await fixture(),api=fakeProvider({...f.c,joined:true});await runDue(f.env,{client:()=>api,clock:()=>NOW});assert.equal(api.posts,0);assert.equal((await f.plan()).status,'booked');
});
test('lost POST response and restart remain read-only, including manual verification',async()=>{
  const f=await fixture(),api=fakeProvider(f.c);let now=NOW;
  api.join=async()=>{api.posts++;throw new Failure('network');};
  for(let n=0;n<5;n++){await runDue(f.env,{client:()=>api,clock:()=>now});now+=300000;}
  assert.equal(api.posts,1);assert.equal((await f.plan()).status,'verify');assert.equal((await f.plan()).next_attempt,null);
  await f.env.DB.prepare('UPDATE plans SET next_attempt=?,checks=0 WHERE id=?').bind(now,f.id).run();
  await runDue(f.env,{client:()=>api,clock:()=>now});assert.equal(api.posts,1);
  f.c.joined=true;now+=300000;await runDue(f.env,{client:()=>api,clock:()=>now});assert.equal((await f.plan()).status,'booked');assert.equal(api.posts,1);
});
test('lost D1 response after marker commit cannot turn into a second POST',async()=>{
  const f=await fixture(),api=fakeProvider(f.c);
  f.env.DB.after=sql=>{if(sql.startsWith("UPDATE plans SET status='verify'")){f.env.DB.after=null;throw new Error('commit response lost');}};
  await runDue(f.env,{client:()=>api,clock:()=>NOW});assert.equal(api.posts,0);assert.equal((await f.plan()).status,'verify');
  await runDue(f.env,{client:()=>api,clock:()=>NOW+300000});assert.equal(api.posts,0);assert.equal((await f.plan()).status,'verify');
});
test('failed durable marker prevents any POST',async()=>{
  const f=await fixture(),api=fakeProvider(f.c);
  f.env.DB.before=sql=>{if(sql.startsWith("UPDATE plans SET status='verify'"))throw new Error('D1 unavailable');};
  await runDue(f.env,{client:()=>api,clock:()=>NOW});assert.equal(api.posts,0);assert.equal((await f.plan()).status,'action');
});
test('concurrent Cron executions claim only one booking',async()=>{
  const f=await fixture(),api=fakeProvider(f.c);await Promise.all([runDue(f.env,{client:()=>api,clock:()=>NOW}),runDue(f.env,{client:()=>api,clock:()=>NOW})]);assert.equal(api.posts,1);assert.equal((await f.plan()).status,'booked');
});
test('an expired worker lease prevents its POST and can be safely reclaimed',async()=>{
  const f=await fixture(),api=fakeProvider(f.c);let now=NOW;api.login=async()=>{now+=46000;};
  await runDue(f.env,{client:()=>api,clock:()=>now});assert.equal(api.posts,0);
  api.login=async()=>{};await runDue(f.env,{client:()=>api,clock:()=>now});assert.equal(api.posts,1);
});
test('credential change or plan removal during preparation prevents submission',async()=>{
  for(const mutate of [async f=>saveAccount(f.env,{email:'other@example.invalid',password:'other-test-password'}),async f=>f.env.DB.prepare('DELETE FROM credentials').run(),async f=>f.env.DB.prepare('DELETE FROM plans').run()]){
    const f=await fixture(),api=fakeProvider(f.c);api.login=()=>mutate(f);
    await runDue(f.env,{client:()=>api,clock:()=>NOW});assert.equal(api.posts,0);
  }
});
test('start reached during login, changed identity, cancellation and full courses send nothing',async()=>{
  for(const change of [{name:'Yoga'},{studioId:75},{startsAt:NOW+1000},{canceled_at:1},{attendees_count:30},{joined:null}]){
    const f=await fixture(),api=fakeProvider({...f.c,...change});await runDue(f.env,{client:()=>api,clock:()=>NOW});assert.equal(api.posts,0);assert.equal((await f.plan()).status,'action');
  }
  const f=await fixture(),api=fakeProvider(f.c);let now=NOW;api.login=async()=>{now=f.c.startsAt;};await runDue(f.env,{client:()=>api,clock:()=>now});assert.equal(api.posts,0);
});
test('pre-submission connection failures retry later without marking a booking',async()=>{
  const f=await fixture(),api=fakeProvider(f.c);api.login=async()=>{throw new Failure('network');};
  await runDue(f.env,{client:()=>api,clock:()=>NOW});const p=await f.plan();assert.equal(p.status,'retry');assert.equal(p.next_attempt,NOW+300000);assert.equal(api.posts,0);
});
