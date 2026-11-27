import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const config=JSON.parse(await readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
const database=config.d1_databases?.find(binding=>binding.binding==='DB');
if(!database?.database_id||database.database_id==='00000000-0000-0000-0000-000000000000'){
  console.error('Zuerst die D1-Datenbank im Cloudflare-Einrichtungsdialog anlegen lassen oder ihre database_id in wrangler.jsonc eintragen. Anleitung: README.md');process.exit(1);
}
const executable=process.platform==='win32'?'npx.cmd':'npx';
// Cloudflare's template flow provisions DB and writes its real ID before this command runs.
// Never publish code that expects a migration which failed to apply.
const migration=spawnSync(executable,['wrangler','d1','migrations','apply','DB','--remote'],{stdio:'inherit',shell:false});
if(migration.status!==0)process.exit(migration.status??1);
const result=spawnSync(executable,['wrangler','deploy'],{stdio:'inherit',shell:false});process.exit(result.status??1);
