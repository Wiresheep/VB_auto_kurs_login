import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Provider,Failure,identifier,dayRange,dayOf,course,joinPath,bookable} from '../src/provider.js';
import {NOW,sample} from './helpers.mjs';

test('Berlin dates include the full 23/25-hour DST day and reject normalized invalid dates',()=>{
  for(const [day,hours]of [['2026-03-29',23],['2026-10-25',25],['2026-11-27',24]]){
    const r=dayRange(day);assert.equal(r.end-r.start+1,hours*3600);assert.equal(dayOf(r.start*1000),day);assert.equal(dayOf(r.end*1000),day);assert.notEqual(dayOf((r.end+1)*1000),day);
  }
  assert.throws(()=>dayRange('2026-02-30'));assert.throws(()=>dayRange('27.11.2026'));
});
test('provider contract preserves 64-bit identifiers and encodes the positive timezone offset',async()=>{
  const fixture=readFileSync(new URL('./fixtures/gruenstadt.json',import.meta.url),'utf8').replaceAll('8400000084641347','9223372036854775806');
  let request;const api=new Provider(async(url,options)=>{request={url,options};return new Response(fixture);});
  const [c]=await api.courses('2026-11-06',74);
  assert.equal(c.id,'9223372036854775806');assert.equal(request.url.searchParams.get('timzoneForDayBuckets'),'+01:00');assert.match(request.url.href,/%2B01%3A00/);
  assert.equal(request.url.searchParams.get('studioIds[]'),'74');assert.equal(request.url.hostname,'widget.actinate.com');assert.equal(request.options.redirect,'manual');
  assert.equal(joinPath(c),'/widgets/v1/classes/occurences/9223372036854775806');
  assert.throws(()=>identifier(Number('9223372036854775806')));assert.throws(()=>identifier('9223372036854775808'));assert.throws(()=>course({...c,start_at:9e15}));
});
test('only a unique exact POST link is allowed; no provider-supplied host or cancellation',async()=>{
  const c=sample();for(const link of [{...c.links[0],method:'DELETE'},{...c.links[0],uri:'https://other.invalid/book'},{...c.links[0],uri:c.links[0].uri+'?tenant=other'}])assert.throws(()=>joinPath({...c,links:[link]}));
  assert.throws(()=>joinPath({...c,links:[...c.links,...c.links]}));
  let sent;const api=new Provider(async(url,options)=>{sent={url,options};return new Response(null,{status:204});});await api.join(c);
  assert.equal(sent.options.method,'POST');assert.equal(sent.url.searchParams.get('tenant'),'venicebeach');
});
test('fresh membership is mandatory and failed bodies never appear in errors',async()=>{
  const sent=[];const api=new Provider(async(url,options)=>{sent.push({url,options});return Response.json(sent.length===1?{access_token:'test-bearer'}:{user:{accessTypeSettings:{attendStudioClasses:false}}});});
  await assert.rejects(api.login({email:'test@example.invalid',password:'private-test-password'}),{code:'account'});
  assert.equal(sent[1].options.headers.Authorization,'Bearer test-bearer');assert.match(sent[0].options.body,/grant_type=password/);
  const failed=new Provider(async()=>new Response('private-provider-response',{status:503}));await assert.rejects(failed.studios(),e=>e.code==='network'&&!e.message.includes('private-provider-response'));
});
test('provider redirects fail closed without another request or exposing the destination',async()=>{
  for(const status of [301,302,303,307,308]){
    let requests=0;const api=new Provider(async()=>{requests++;return new Response(null,{status,headers:{Location:'https://never-request.invalid/private-destination'}});});
    await assert.rejects(api.login({email:'test@example.invalid',password:'test-only-provider-password'}),e=>e.code==='response'&&!e.message.includes('private-destination'));
    assert.equal(requests,1);
  }
});
test('stream failures are retryable, oversized and malformed provider replies fail closed',async()=>{
  const stream=new ReadableStream({start(controller){controller.error(new Error('disconnected'));}});
  await assert.rejects(new Provider(async()=>new Response(stream)).studios(),{code:'network'});
  for(const body of ['x'.repeat(2097153),'not json','{"__proto__":{"unsafe":true}}'])await assert.rejects(new Provider(async()=>new Response(body)).studios(),{code:'response'});
});
test('booking waits for the exact opening and rejects full, canceled or non-studio courses',()=>{
  assert.doesNotThrow(()=>bookable(sample(),NOW));
  assert.throws(()=>bookable(sample(NOW+86400001),NOW));
  for(const change of [{attendees_count:30},{private:true},{is_livestream:true},{canceled_at:1},{enableJoin:false},{joined:true},{max_participants:-1},{joins_today:1,max_joins_per_day:1}])assert.throws(()=>bookable({...sample(),...change},NOW),Failure);
});
