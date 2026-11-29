import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {sample} from '../helpers.mjs';

// Use Workers' real fetch/Request implementation. Only outbound responses are simulated.
const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('../../',import.meta.url)),contents:`
  import {Provider} from './src/provider.js';
  export default {async fetch(request){
    const api=new Provider();
    try{
      const path=new URL(request.url).pathname;
      if(path==='/studios')return Response.json({studios:await api.studios()});
      await api.login({email:'runtime@example.invalid',password:'runtime-test-password'});
      if(path==='/join'){
        const [course]=await api.courses('2026-11-28',74);await api.join(course);
        const [confirmed]=await api.courses('2026-11-28',74);
        return Response.json({id:confirmed.id,joined:confirmed.joined});
      }
      return Response.json({connected:true});
    }catch(error){return Response.json({error:error.code??'internal'},{status:500});}
  }};
`},bundle:true,format:'esm',write:false,logLevel:'silent'});
function runtime(t,outboundService){
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-11-27',outboundService}));
  t.after(()=>mf.dispose());return mf;
}
test('Workers runtime sends the studio request with supported fetch options',async t=>{
  let requests=0;const mf=runtime(t,async request=>{
    requests++;const url=new URL(request.url);assert.equal(url.origin,'https://widget.actinate.com');assert.equal(url.pathname,'/widgets/v1/classes/tenantInfo');assert.equal(request.method,'GET');
    return Response.json({tenant:'venicebeach',studios:{data:[{id:74,name:'VeniceBeach Grünstadt',enableCourses:true,enableCourseJoin:true}]}});
  });
  const response=await mf.dispatchFetch('https://test.invalid/studios');assert.equal(response.status,200);assert.deepEqual((await response.json()).studios,[{id:74,name:'VeniceBeach Grünstadt'}]);assert.equal(requests,1);
});
test('Workers runtime supports login, membership, course read and one simulated booking',async t=>{
  const c=sample(),requests=[];let joined=false;
  const mf=runtime(t,async request=>{
    const url=new URL(request.url);assert.equal(url.origin,'https://widget.actinate.com');requests.push([request.method,url.pathname]);
    if(url.pathname==='/oauth/v6/oauth/token'){
      const form=new URLSearchParams(await request.text());assert.equal(form.get('username'),'runtime@example.invalid');assert.equal(form.get('password'),'runtime-test-password');assert.equal(form.get('grant_type'),'password');
      return Response.json({access_token:'runtime-test-token'});
    }
    assert.equal(request.headers.get('Authorization'),'Bearer runtime-test-token');
    if(url.pathname==='/widgets/v1/users/me')return Response.json({user:{accessTypeSettings:{attendStudioClasses:true}}});
    if(request.method==='POST'){assert.equal(url.pathname,'/widgets/v1/classes/occurences/'+c.id);joined=true;return new Response(null,{status:204});}
    assert.equal(url.searchParams.get('timzoneForDayBuckets'),'+01:00');
    return Response.json({days:{data:[{occurences:[{...c,joined}]}]}});
  });
  const response=await mf.dispatchFetch('https://test.invalid/join');assert.equal(response.status,200);assert.deepEqual(await response.json(),{id:c.id,joined:true});
  assert.equal(requests.length,5);assert.equal(requests.filter(([method,path])=>method==='POST'&&path.includes('/occurences/')).length,1);
});
test('Workers runtime never follows OAuth or authenticated redirects',async t=>{
  let stage='oauth',status=302,requests=[];
  const mf=runtime(t,async request=>{
    const url=new URL(request.url);requests.push(url.href);assert.equal(url.origin,'https://widget.actinate.com');
    if(stage==='profile'&&url.pathname==='/oauth/v6/oauth/token')return Response.json({access_token:'runtime-test-token'});
    return new Response(null,{status,headers:{Location:'https://never-request.invalid/credentials-must-stay-private'}});
  });
  for(stage of ['oauth','profile'])for(status of [301,302,303,307,308]){
    requests=[];const response=await mf.dispatchFetch('https://test.invalid/login');assert.equal(response.status,500);assert.deepEqual(await response.json(),{error:'response'});assert.equal(requests.length,stage==='oauth'?1:2);
  }
});
