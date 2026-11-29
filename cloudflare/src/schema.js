import {bootstrapStatements} from './schema.generated.js';
const ready=new WeakSet();
export async function ensureSchema(env){
  if(ready.has(env.DB))return;
  let version;
  try{version=await env.DB.prepare("SELECT value FROM app_settings WHERE name='schema_version'").first();}
  catch(error){if(!/no such table:\s*app_settings\b/i.test(String(error.message)))throw error;}
  if(version?.value==='2'){ready.add(env.DB);return;}
  if(version)throw new Error('Unsupported schema version');
  // D1 batch is atomic. Existing plans, leases and submission markers stay in their original table.
  await env.DB.batch(bootstrapStatements.map(sql=>env.DB.prepare(sql)));
  ready.add(env.DB);
}
