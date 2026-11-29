import {Failure} from './provider.js';
import {personalSignIn,userSession} from './auth.js';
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
export async function constantEqual(a,b){
  const [left,right]=await Promise.all([crypto.subtle.digest('SHA-256',encode.encode(String(a))),crypto.subtle.digest('SHA-256',encode.encode(String(b)))]);
  let difference=0;new Uint8Array(left).forEach((n,i)=>{difference|=n^new Uint8Array(right)[i];});return difference===0;
}
export const accountRow=(env,userId='owner')=>env.DB.prepare('SELECT * FROM user_credentials WHERE user_id=?').bind(userId).first();
export async function saveAccount(env,account,userId='owner',authTag=null) {
  const accountID=await digest(env.APP_SECRET+':account:'+account.email.toLowerCase()),revision=crypto.randomUUID(),encrypted=await encrypt(env,account);
  const statements=[env.DB.prepare('INSERT INTO user_credentials(user_id,account_id,revision,encrypted) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM app_users WHERE id=? AND disabled_at IS NULL AND (? IS NULL OR auth_tag=?)) ON CONFLICT(user_id) DO UPDATE SET account_id=excluded.account_id,revision=excluded.revision,encrypted=excluded.encrypted').bind(userId,accountID,revision,encrypted,userId,authTag,authTag)];
  // Mirror the legacy owner row so any already-running old Cron aborts after a credential change.
  if(userId==='owner')statements.push(env.DB.prepare('INSERT INTO credentials(id,account_id,revision,encrypted) SELECT 1,?,?,? WHERE EXISTS(SELECT 1 FROM app_users WHERE id=? AND disabled_at IS NULL AND (? IS NULL OR auth_tag=?)) ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id,revision=excluded.revision,encrypted=excluded.encrypted').bind(accountID,revision,encrypted,userId,authTag,authTag));
  const result=await env.DB.batch(statements);
  if(result[0].meta.changes!==1)throw new Failure('unauthorized');
}
export async function deleteAccount(env,userId){
  const statements=[env.DB.prepare('DELETE FROM user_credentials WHERE user_id=?').bind(userId)];
  if(userId==='owner')statements.push(env.DB.prepare('DELETE FROM credentials WHERE id=1'));
  await env.DB.batch(statements);
}
export const session=userSession;
export const signIn=(env,request,password,now=Date.now())=>personalSignIn(env,request,{password},now);
