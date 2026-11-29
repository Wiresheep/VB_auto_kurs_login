import {Failure} from './provider.js';
import {b64,digest,constantEqual} from './store.js';
const bytes=new TextEncoder();
export const canonicalEmail=value=>String(value??'').trim().normalize('NFKC').toLowerCase();
export function emailInput(value){const email=canonicalEmail(value);if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email))throw new Failure('input');return email;}
export function proofInput(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(value))throw new Failure('input');return value;}
export async function mac(env,text){
  const key=await crypto.subtle.importKey('raw',bytes.encode(env.APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return b64(await crypto.subtle.sign('HMAC',key,bytes.encode(text)));
}
export const publicSalt=env=>mac(env,'kursfenster/auth-salt/v1');
const verifier=(env,id,proof)=>mac(env,'kursfenster/password/v1/'+id+'/'+proof);
export async function throttle(env,request,now=Date.now(),scope='login',maximum=10){
  const ip=await digest((scope==='login'?'':scope+':')+(request.headers.get('CF-Connecting-IP')??'local'));
  const limit=await env.DB.prepare('INSERT INTO login_limits(ip_hash,window_at,attempts) VALUES(?,?,1) ON CONFLICT(ip_hash) DO UPDATE SET attempts=CASE WHEN window_at<? THEN 1 ELSE attempts+1 END,window_at=CASE WHEN window_at<? THEN excluded.window_at ELSE window_at END RETURNING attempts')
    .bind(ip,now,now-300000,now-300000).first();
  if(limit.attempts>maximum)throw new Failure('rate');
}
export async function userSession(env,request,now=Date.now()){
  const token=request.headers.get('Cookie')?.match(/(?:^|;\s*)kf_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];if(!token)return null;
  const row=await env.DB.prepare('SELECT s.*,u.id AS user_id,u.email,u.role,u.password_hash,u.auth_tag FROM sessions s JOIN session_owners o ON o.token_hash=s.token_hash JOIN app_users u ON u.id=o.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.disabled_at IS NULL').bind(await digest(token),now).first();
  if(!row)return null;
  const expected=row.user_id==='owner'&&!row.password_hash?await digest(env.APP_SECRET+':owner:'+env.OWNER_PASSWORD):row.auth_tag;
  return await constantEqual(row.owner_tag,expected)?row:null;
}
export async function issueSession(env,user,now=Date.now()){
  const token=b64(crypto.getRandomValues(new Uint8Array(32))),hash=await digest(token);
  const tag=user.id==='owner'&&!user.password_hash?await digest(env.APP_SECRET+':owner:'+env.OWNER_PASSWORD):user.auth_tag;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),
    env.DB.prepare('DELETE FROM login_limits WHERE window_at<?').bind(now-86400000),
    env.DB.prepare('INSERT INTO sessions(token_hash,expires_at,owner_tag) VALUES(?,?,?)').bind(hash,now+604800000,tag),
    env.DB.prepare('INSERT INTO session_owners(token_hash,user_id) VALUES(?,?)').bind(hash,user.id)
  ]);
  return 'kf_session='+token+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800';
}
export async function personalSignIn(env,request,input,now){
  await throttle(env,request,now);
  let user;
  if(input.email){
    const email=emailInput(input.email),proof=proofInput(input.proof);
    user=await env.DB.prepare('SELECT * FROM app_users WHERE email=? AND disabled_at IS NULL').bind(email).first();
    const candidate=await verifier(env,user?.id??'unknown',proof);
    if(!user?.password_hash||!await constantEqual(candidate,user.password_hash))throw new Failure('unauthorized');
  }else{
    user=await env.DB.prepare("SELECT * FROM app_users WHERE id='owner' AND email IS NULL AND password_hash IS NULL").first();
    if(!user||!await constantEqual(String(input.password??''),env.OWNER_PASSWORD))throw new Failure('unauthorized');
  }
  return issueSession(env,user,now);
}
export async function claimOwner(env,request,input,now){
  await throttle(env,request,now,'claim');
  const email=emailInput(input.email),proof=proofInput(input.proof);
  if(!await constantEqual(String(input.ownerCode??''),env.OWNER_PASSWORD))throw new Failure('unauthorized');
  const hash=await verifier(env,'owner',proof),tag=crypto.randomUUID();
  let result;
  try{result=await env.DB.prepare("UPDATE app_users SET email=?,password_hash=?,auth_tag=? WHERE id='owner' AND email IS NULL AND password_hash IS NULL").bind(email,hash,tag).run();}
  catch(error){if(/UNIQUE constraint/i.test(String(error.message)))throw new Failure('conflict');throw error;}
  if(result.meta.changes!==1)throw new Failure('claimed');
  return issueSession(env,{id:'owner',password_hash:hash,auth_tag:tag},now);
}
export async function createInvitation(env,current,purpose,now,target=null){
  if(current.role!=='admin')throw new Failure('forbidden');
  if(!current.email)throw new Failure('claim_first');
  if(purpose==='reset'){
    const user=await env.DB.prepare('SELECT id FROM app_users WHERE id=? AND disabled_at IS NULL').bind(target).first();if(!user)throw new Failure('input');
  }
  const token=b64(crypto.getRandomValues(new Uint8Array(32))),expires=now+(purpose==='reset'?3600000:7*86400000);
  await env.DB.prepare('INSERT INTO invitations(token_hash,created_by,purpose,target_user_id,expires_at) VALUES(?,?,?,?,?)').bind(await digest(token),current.user_id,purpose,target,expires).run();
  return {token,expiresAt:expires};
}
export async function register(env,request,input,now){
  await throttle(env,request,now,'register');
  const email=emailInput(input.email),proof=proofInput(input.proof),id=crypto.randomUUID(),hash=await verifier(env,id,proof),tag=crypto.randomUUID();
  const token=typeof input.token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(input.token)?await digest(input.token):null;
  const open=await env.DB.prepare("SELECT value FROM app_settings WHERE name='registration_open'").first();
  if(!token&&open?.value!=='1')throw new Failure('invite');
  // A single D1 batch consumes the invitation and creates its user atomically.
  const add=token?env.DB.prepare("INSERT INTO app_users(id,email,password_hash,auth_tag,role,created_at) SELECT ?,?,?,?,'member',? WHERE EXISTS(SELECT 1 FROM invitations WHERE token_hash=? AND purpose='invite' AND used_at IS NULL AND expires_at>?) AND (SELECT COUNT(*) FROM app_users)<100").bind(id,email,hash,tag,now,token,now)
    :env.DB.prepare("INSERT INTO app_users(id,email,password_hash,auth_tag,role,created_at) SELECT ?,?,?,?,'member',? WHERE EXISTS(SELECT 1 FROM app_settings WHERE name='registration_open' AND value='1') AND (SELECT COUNT(*) FROM app_users)<100").bind(id,email,hash,tag,now);
  const statements=[add];
  if(token)statements.push(env.DB.prepare("UPDATE invitations SET used_by=?,used_at=? WHERE token_hash=? AND used_at IS NULL AND EXISTS(SELECT 1 FROM app_users WHERE id=?)").bind(id,now,token,id));
  let result;
  try{result=await env.DB.batch(statements);}catch(error){if(/UNIQUE constraint/i.test(String(error.message)))throw new Failure('conflict');throw error;}
  if(result[0].meta.changes!==1)throw new Failure('invite');
  return issueSession(env,{id,password_hash:hash,auth_tag:tag},now);
}
export async function resetPassword(env,request,input,now){
  await throttle(env,request,now,'reset');const email=emailInput(input.email),proof=proofInput(input.proof);
  if(typeof input.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(input.token))throw new Failure('invite');
  const token=await digest(input.token),invitation=await env.DB.prepare("SELECT i.*,u.id,u.email FROM invitations i JOIN app_users u ON u.id=i.target_user_id WHERE i.token_hash=? AND i.purpose='reset' AND i.used_at IS NULL AND i.expires_at>? AND u.email=? AND u.disabled_at IS NULL").bind(token,now,email).first();
  if(!invitation)throw new Failure('invite');const hash=await verifier(env,invitation.id,proof),tag=crypto.randomUUID();
  const results=await env.DB.batch([
    env.DB.prepare("UPDATE app_users SET password_hash=?,auth_tag=? WHERE id=? AND EXISTS(SELECT 1 FROM invitations WHERE token_hash=? AND used_at IS NULL AND expires_at>?)").bind(hash,tag,invitation.id,token,now),
    env.DB.prepare("UPDATE invitations SET used_at=?,used_by=? WHERE token_hash=? AND used_at IS NULL AND EXISTS(SELECT 1 FROM app_users WHERE id=? AND auth_tag=?)").bind(now,invitation.id,token,invitation.id,tag)
  ]);
  if(results[0].meta.changes!==1||results[1].meta.changes!==1)throw new Failure('invite');
  return issueSession(env,{id:invitation.id,password_hash:hash,auth_tag:tag},now);
}
export async function changePassword(env,current,input){
  if(!current.email)throw new Failure('claim_first');const old=proofInput(input.currentProof),proof=proofInput(input.proof);
  if(!await constantEqual(await verifier(env,current.user_id,old),current.password_hash))throw new Failure('unauthorized');
  const tag=crypto.randomUUID(),hash=await verifier(env,current.user_id,proof);
  const changed=await env.DB.prepare('UPDATE app_users SET password_hash=?,auth_tag=? WHERE id=? AND auth_tag=? AND disabled_at IS NULL').bind(hash,tag,current.user_id,current.auth_tag).run();
  if(changed.meta.changes!==1)throw new Failure('unauthorized');
  return {id:current.user_id,password_hash:hash,auth_tag:tag};
}
