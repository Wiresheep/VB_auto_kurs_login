import {Provider,Failure,dayOf,bookable} from './provider.js';
import {accountRow,decrypt,configured} from './store.js';
import {ensureSchema} from './schema.js';

function match(plan,courses) {
  const found=courses.filter(c=>c.id===plan.occurrence_id);
  if(found.length!==1||found[0].studioId!==plan.studio_id||found[0].name!==plan.course_name||found[0].startsAt!==plan.starts_at) throw new Failure('course');
  return found[0];
}
export async function runDue(env,{client=()=>new Provider(),clock=()=>Date.now()}={}) {
  if(!configured(env)) return;
  await ensureSchema(env);
  const now=clock();
  const {results}=await env.DB.prepare("SELECT p.*,o.user_id FROM plans p JOIN plan_owners o ON o.plan_id=p.id JOIN app_users u ON u.id=o.user_id WHERE u.disabled_at IS NULL AND opens_at<=? AND lease_until<=? AND ((status IN ('planned','retry','processing') AND COALESCE(next_attempt,opens_at)<=?) OR (status='verify' AND next_attempt IS NOT NULL AND next_attempt<=?)) ORDER BY opens_at,p.id LIMIT 3")
    .bind(now,now,now,now).all();
  for(const plan of results) {
    const token=crypto.randomUUID(),verify=plan.status==='verify';
    const claim=await env.DB.prepare("UPDATE plans SET status=?,run_token=?,lease_until=? WHERE id=? AND status=? AND lease_until<=?")
      .bind(verify?'verify':'processing',token,clock()+45000,plan.id,plan.status,clock()).run();
    if(claim.meta.changes!==1) continue;
    const finish=async(status,message,next=null,checks=plan.checks)=>env.DB.prepare('UPDATE plans SET status=?,message=?,next_attempt=?,lease_until=0,run_token=NULL,attempts=attempts+1,checks=? WHERE id=? AND run_token=?')
      .bind(status,message,next,checks,plan.id,token).run();
    let submitted=verify;
    const unconfirmed=()=>finish('verify','Teilnahme noch nicht bestätigt. Es wird keine zweite Buchung gesendet.',plan.checks+1<3&&clock()<plan.starts_at+86400000?clock()+300000:null,plan.checks+1);
    try {
      if(!verify&&plan.starts_at<=clock()) { await finish('expired','Der Kurs hat begonnen. Es wurde nichts gebucht.');continue; }
      const row=await accountRow(env,plan.user_id);
      if(!row||row.account_id!==plan.account_id) throw new Failure('account');
      const api=client();await api.login(await decrypt(env,row.encrypted));
      const c=match(plan,await api.courses(dayOf(plan.starts_at),plan.studio_id));
      if(c.joined===true) { await finish('booked','VeniceBeach bestätigt deine Teilnahme.');continue; }
      if(verify) { await unconfirmed();continue; }
      bookable(c,clock());
      // Atomic commit boundary. An expired lease, deletion or changed account prevents the POST.
      const marker=await env.DB.prepare("UPDATE plans SET status='verify',message='Buchung wird übertragen.',next_attempt=?,checks=0 WHERE id=? AND status='processing' AND run_token=? AND lease_until>? AND EXISTS(SELECT 1 FROM user_credentials c JOIN app_users u ON u.id=c.user_id WHERE c.user_id=? AND c.revision=? AND c.account_id=? AND u.disabled_at IS NULL)")
        .bind(clock()+300000,plan.id,token,clock(),plan.user_id,row.revision,plan.account_id).run();
      if(marker.meta.changes!==1) continue;
      submitted=true;
      try { await api.join(c); } catch { /* A timed-out POST can already have been accepted. Never repeat it. */ }
      const confirmed=match(plan,await api.courses(dayOf(plan.starts_at),plan.studio_id));
      if(confirmed.joined===true) await finish('booked','VeniceBeach bestätigt deine Teilnahme.');
      else await unconfirmed();
    } catch(error) {
      // A D1 write can have committed even if its response was lost.
      const durable=await env.DB.prepare('SELECT status FROM plans WHERE id=? AND run_token=?').bind(plan.id,token).first();
      if(!durable) continue;
      if(submitted||durable.status==='verify') { await unconfirmed();continue; }
      if(error instanceof Failure&&error.code==='network') {
        const delay=[300000,900000,1800000,3600000][Math.min(plan.attempts,3)];
        await finish('retry','Noch nichts gesendet. Die Verbindung wird später erneut geprüft.',Math.min(clock()+delay,plan.starts_at));
      } else await finish('action','Vor dem Absenden angehalten. Bitte Webzugang, Mitgliedschaft oder Kursdaten prüfen.');
    }
  }
  await env.DB.prepare('UPDATE meta SET last_checked=? WHERE id=1').bind(clock()).run();
}
