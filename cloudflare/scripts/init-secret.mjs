import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
if(!process.stdin.isTTY){console.error('Bitte interaktiv im Terminal starten.');process.exit(1);}
const prompt=createInterface({input:process.stdin,output:process.stdout});
const answer=await prompt.question('Nur bei der Ersteinrichtung ausführen! Ein neuer Schlüssel macht vorhandene Webzugangsdaten unlesbar. Fortfahren? [ja/Nein] ');prompt.close();
if(answer.trim().toLowerCase()!=='ja')process.exit(1);
const result=spawnSync(process.platform==='win32'?'npx.cmd':'npx',['wrangler','secret','put','APP_SECRET'],{
  input:randomBytes(32).toString('hex')+'\n',stdio:['pipe','inherit','inherit'],shell:false
});process.exit(result.status??1);
