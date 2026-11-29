import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {course} from '../src/provider.js';
import {saveAccount} from '../src/store.js';

// Execute production SQL against SQLite, including conditional updates and uniqueness constraints.
export class D1 {
  constructor({legacyOnly=false}={}){this.sqlite=new DatabaseSync(':memory:');for(const file of (legacyOnly?['0001_initial.sql']:['0001_initial.sql','0002_multi_user.sql']))this.sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));}
  prepare(sql){const db=this;let args=[];return {
    bind(...values){args=values;return this;},
    execute(kind){db.before?.(sql);const stmt=db.sqlite.prepare(sql);let result;
      if(kind==='first')result=stmt.get(...args)??null;
      if(kind==='all')result={results:stmt.all(...args)};
      if(kind==='run')result={meta:{changes:Number(stmt.run(...args).changes)}};
      db.after?.(sql,result);return result;
    },first(){return this.execute('first');},all(){return this.execute('all');},run(){return this.execute('run');}
  };}
  batch(statements){this.sqlite.exec('BEGIN');try{const results=[];for(const s of statements)results.push(s.run());this.sqlite.exec('COMMIT');return results;}catch(e){this.sqlite.exec('ROLLBACK');throw e;}}
}
export const NOW=Date.parse('2026-11-27T08:00:00Z');
export function sample(startsAt=NOW+23*3600000){return course({
  id:'9223372036854775806',studioId:74,name:'Pilates',start_at:startsAt/1000,joined:false,
  canceled_at:null,private:false,is_livestream:false,enableJoin:true,join_open_prior_start_seconds:86400,
  attendees_count:17,max_participants:30,joins_today:null,max_joins_per_day:null,joins_weekly:null,max_joins_per_week:null,
  links:[{rel:'joinWidgetOccurence',method:'POST',uri:'/widgets/v1/classes/occurences/9223372036854775806'}]
});}
export function environment(){return {DB:new D1(),APP_SECRET:'test-only-encryption-secret-0123456789',OWNER_PASSWORD:'test-only-private-access-code'};}
export async function fixture(c=sample()){
  const env=environment();await saveAccount(env,{email:'test@example.invalid',password:'test-only-provider-password'});
  const account=await env.DB.prepare('SELECT * FROM credentials').first(),id=crypto.randomUUID();
  await env.DB.prepare('INSERT INTO plans(id,account_id,occurrence_id,studio_id,studio_name,course_name,starts_at,opens_at,next_attempt) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(id,account.account_id,c.id,c.studioId,'VeniceBeach Grünstadt',c.name,c.startsAt,c.startsAt-86400000,c.startsAt-86400000).run();
  await env.DB.prepare('INSERT INTO plan_owners(plan_id,user_id) VALUES(?,?)').bind(id,'owner').run();
  return {env,id,c,plan:()=>env.DB.prepare('SELECT * FROM plans WHERE id=?').bind(id).first()};
}
export function fakeProvider(c=sample()){
  return {posts:0,reads:0,async login(){},async studios(){return [{id:74,name:'VeniceBeach Grünstadt'}];},
    async courses(){this.reads++;return [structuredClone(c)];},async join(){this.posts++;c.joined=true;}};
}
