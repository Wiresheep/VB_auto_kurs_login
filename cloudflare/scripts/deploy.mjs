import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const config=JSON.parse(await readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
if(config.d1_databases[0].database_id==='00000000-0000-0000-0000-000000000000'){
  console.error('Zuerst eine Cloudflare-D1-Datenbank anlegen und ihre database_id in wrangler.jsonc eintragen. Anleitung: cloudflare/README.md');process.exit(1);
}
const executable=process.platform==='win32'?'npx.cmd':'npx';
const result=spawnSync(executable,['wrangler','deploy'],{stdio:'inherit',shell:false});process.exit(result.status??1);
