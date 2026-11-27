import {Failure} from './provider.js';
const encode=new TextEncoder();
export const b64=data=>btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unb64=text=>Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
export const digest=async text=>b64(await crypto.subtle.digest('SHA-256',encode.encode(text)));
export function configurationIssues(env) {
  const issues=[];
  for(const [name,minimum] of [['APP_SECRET',32],['OWNER_PASSWORD',20]]) {
    const value=env[name];
    if(typeof value!=='string'||!value.length) issues.push(name+' fehlt im laufenden Worker.');
    else if(value.length<minimum) issues.push(name+' ist zu kurz (mindestens '+minimum+' Zeichen).');
  }
  return issues;
}
export function configured(env) { return configurationIssues(env).length===0; }
export async function encrypt(env,account) {
  const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encode.encode('credentials:'+env.APP_SECRET)),'AES-GCM',false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode.encode('kursfenster:v1')},key,encode.encode(JSON.stringify(account)));
  return b64(iv)+'.'+b64(cipher);
}
export async function decrypt(env,text) {
  try {
    const [iv,cipher]=text.split('.');
    const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encode.encode('credentials:'+env.APP_SECRET)),'AES-GCM',false,['decrypt']);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encode.encode('kursfenster:v1')},key,unb64(cipher))));
  } catch { throw new Failure('account'); }
}
export const accountRow=env=>env.DB.prepare('SELECT * FROM credentials WHERE id=1').first();
export async function saveAccount(env,account) {
  const accountID=await digest(env.APP_SECRET+':account:'+account.email.toLowerCase());
  const revision=crypto.randomUUID();
  await env.DB.prepare('INSERT INTO credentials(id,account_id,revision,encrypted) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id,revision=excluded.revision,encrypted=excluded.encrypted')
    .bind(accountID,revision,await encrypt(env,account)).run();
}
export async function session(env,request,now=Date.now()) {
  const token=request.headers.get('Cookie')?.match(/(?:^|;\s*)kf_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if(!token) return null;
  const row=await env.DB.prepare('SELECT * FROM sessions WHERE token_hash=? AND expires_at>?').bind(await digest(token),now).first();
  return row&&row.owner_tag===await digest(env.APP_SECRET+':owner:'+env.OWNER_PASSWORD)?row:null;
}
export async function signIn(env,request,password,now=Date.now()) {
  const ip=await digest(request.headers.get('CF-Connecting-IP')??'local');
  const limit=await env.DB.prepare('INSERT INTO login_limits(ip_hash,window_at,attempts) VALUES(?,?,1) ON CONFLICT(ip_hash) DO UPDATE SET attempts=CASE WHEN window_at<? THEN 1 ELSE attempts+1 END,window_at=CASE WHEN window_at<? THEN excluded.window_at ELSE window_at END RETURNING attempts')
    .bind(ip,now,now-300000,now-300000).first();
  if(limit.attempts>10) throw new Failure('rate');
  const a=await crypto.subtle.digest('SHA-256',encode.encode(String(password))),b=await crypto.subtle.digest('SHA-256',encode.encode(env.OWNER_PASSWORD));
  let difference=0;new Uint8Array(a).forEach((n,i)=>{difference|=n^new Uint8Array(b)[i];});
  if(difference!==0) throw new Failure('unauthorized');
  const token=b64(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),
    env.DB.prepare('DELETE FROM login_limits WHERE window_at<?').bind(now-86400000),
    env.DB.prepare('INSERT INTO sessions(token_hash,expires_at,owner_tag) VALUES(?,?,?)').bind(await digest(token),now+604800000,await digest(env.APP_SECRET+':owner:'+env.OWNER_PASSWORD))
  ]);
  return 'kf_session='+token+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800';
}
