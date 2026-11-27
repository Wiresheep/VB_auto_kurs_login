import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,delimiter} from 'node:path';
import {spawnSync} from 'node:child_process';

async function deployment(t,{databaseId='test-database-id',migrationExit=0}={}){
  const directory=await mkdtemp(join(tmpdir(),'kursfenster-deploy-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  await mkdir(join(directory,'scripts'));await mkdir(join(directory,'bin'));
  await copyFile(new URL('../scripts/deploy.mjs',import.meta.url),join(directory,'scripts/deploy.mjs'));
  await writeFile(join(directory,'wrangler.jsonc'),JSON.stringify({d1_databases:[{binding:'DB',database_name:'custom-template-name',...(databaseId?{database_id:databaseId}:{})}]}));
  const calls=join(directory,'calls.jsonl');
  await writeFile(join(directory,'bin/npx'),"#!/usr/bin/env node\nconst fs=require('node:fs');fs.appendFileSync(process.env.DEPLOY_TEST_CALLS,JSON.stringify(process.argv.slice(2))+'\\n');if(process.argv.includes('migrations'))process.exit(Number(process.env.DEPLOY_TEST_MIGRATION_EXIT));\n",{mode:0o700});
  const result=spawnSync(process.execPath,[join(directory,'scripts/deploy.mjs')],{cwd:directory,encoding:'utf8',env:{...process.env,PATH:join(directory,'bin')+delimiter+process.env.PATH,DEPLOY_TEST_CALLS:calls,DEPLOY_TEST_MIGRATION_EXIT:String(migrationExit)}});
  let commands=[];try{commands=(await readFile(calls,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);}catch(error){if(error.code!=='ENOENT')throw error;}
  return {result,commands};
}
test('deployment stops before publishing when database setup or migration fails',{skip:process.platform==='win32'},async t=>{
  for(const databaseId of [null,'00000000-0000-0000-0000-000000000000']){
    const {result,commands}=await deployment(t,{databaseId});assert.equal(result.status,1);assert.deepEqual(commands,[]);
  }
  const {result,commands}=await deployment(t,{migrationExit:9});assert.equal(result.status,9);assert.equal(commands.length,1);assert.ok(commands[0].includes('migrations'));
});
test('template deployment migrates the DB binding before publishing a customized database',{skip:process.platform==='win32'},async t=>{
  const {result,commands}=await deployment(t);assert.equal(result.status,0,result.stderr);
  assert.deepEqual(commands,[['wrangler','d1','migrations','apply','DB','--remote'],['wrangler','deploy']]);
});
