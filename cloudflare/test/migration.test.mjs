import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture,NOW} from './helpers.mjs';

test('reapplying initial schema preserves credentials, submission markers, sessions and rate limits',async()=>{
  const f=await fixture(),db=f.env.DB.sqlite;
  db.prepare("UPDATE plans SET status='verify',run_token='test-run-token',lease_until=?,checks=2 WHERE id=?").run(NOW+60000,f.id);
  db.prepare('INSERT INTO sessions(token_hash,expires_at,owner_tag) VALUES(?,?,?)').run('test-session-hash',NOW+60000,'test-owner-tag');
  db.prepare('INSERT INTO login_limits(ip_hash,window_at,attempts) VALUES(?,?,?)').run('test-ip-hash',NOW,10);
  db.prepare('UPDATE meta SET last_checked=?').run(NOW);
  const tables=['credentials','plans','sessions','login_limits','meta'];
  const snapshot=()=>tables.map(table=>JSON.parse(JSON.stringify(db.prepare('SELECT * FROM '+table).all())));
  const before=snapshot(),schema=readFileSync(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8');
  db.exec(schema);db.exec(schema);assert.deepEqual(snapshot(),before);
});
