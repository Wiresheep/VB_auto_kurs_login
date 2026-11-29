import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {passwordProof} from '../../public/auth.js';

const bundle=await build({entryPoints:[fileURLToPath(new URL('../../src/worker.js',import.meta.url))],bundle:true,format:'esm',write:false,logLevel:'silent'});
test('real Workers D1 bootstraps an empty database and isolates personal sessions',async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-11-27',
    d1Databases:{DB:'runtime-auth-db'},bindings:{APP_SECRET:'runtime-only-encryption-secret-0123456789',OWNER_PASSWORD:'runtime-only-owner-overview-code'},
    outboundService:()=>{throw new Error('Authentication must not contact the provider');}}));
  t.after(()=>mf.dispose());
  function browser(){let cookie='';return {async call(path,method='GET',body){
    const r=await mf.dispatchFetch('https://runtime.example/api/'+path,{method,headers:{Cookie:cookie,Origin:'https://runtime.example','X-Kursfenster':'1','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    if(r.headers.has('Set-Cookie'))cookie=r.headers.get('Set-Cookie').split(';')[0];return r;
  }};}
  const owner=browser(),config=await(await owner.call('auth/config')).json();assert.equal(config.ownerClaimed,false);assert.equal(config.registrationOpen,false);
  const ownerProof=await passwordProof('runtime-only-owner-password','owner@example.invalid',config.salt);
  const claimed=await owner.call('auth/claim','POST',{email:'Owner@example.invalid',proof:ownerProof,ownerCode:'runtime-only-owner-overview-code'});
  assert.equal(claimed.status,200);assert.match(claimed.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);
  const invite=await(await owner.call('admin/invitations','POST',{})).json(),member=browser();
  const proof=await passwordProof('runtime-only-member-password','member@example.invalid',config.salt);
  assert.equal((await member.call('auth/register','POST',{email:'member@example.invalid',proof,token:invite.token})).status,200);
  const state=await(await member.call('state')).json();assert.equal(state.user.email,'member@example.invalid');assert.equal(state.user.role,'member');assert.deepEqual(state.plans,[]);
  assert.equal((await member.call('admin/users')).status,403);assert.equal((await owner.call('admin/users')).status,200);
  assert.equal((await browser().call('auth/register','POST',{email:'replay@example.invalid',proof,token:invite.token})).status,400);
  assert.equal((await member.call('session','DELETE')).status,200);assert.equal((await member.call('state')).status,401);
  assert.equal((await member.call('session','POST',{email:'member@example.invalid',proof})).status,200);
  assert.equal((await browser().call('session','POST',{password:'runtime-only-owner-overview-code'})).status,401);
  const db=await mf.getD1Database('DB');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM app_users').first()).n,2);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM sessions s LEFT JOIN session_owners o ON o.token_hash=s.token_hash WHERE o.token_hash IS NULL').first()).n,0);
  assert.notEqual((await db.prepare('SELECT password_hash FROM app_users WHERE email=?').bind('member@example.invalid').first()).password_hash,proof);
});
