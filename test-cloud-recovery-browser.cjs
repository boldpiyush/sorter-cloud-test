'use strict';
// Real Chromium, local static server, MOCK Supabase routes. No production calls.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const OWNER='a5555555-5555-4555-8555-555555555555', OTHER='b5555555-5555-4555-8555-555555555555';
const accounts=new Map();
const get=u=>{if(!accounts.has(u))accounts.set(u,{head:null,viewer:null,objects:new Map(),retired:new Map()});return accounts.get(u)};
const server=http.createServer((req,res)=>{const p=path.join(__dirname,new URL(req.url,'http://localhost').pathname==='/'?'index.html':new URL(req.url,'http://localhost').pathname);if(!p.startsWith(__dirname)||!fs.existsSync(p)){res.writeHead(404);res.end();return}const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml'};res.setHeader('Content-Type',types[path.extname(p)]||'application/octet-stream');res.end(fs.readFileSync(p))});
let failCommit=false,failUpload=false,loseCommit=false,loseRead=false,corrupt=false;const uploadCounts={count:0};
async function mocked(route){
 const req=route.request(),u=new URL(req.url()),m=req.method(),p=u.pathname,h=req.headers(),owner=h.authorization==='Bearer '+OTHER?OTHER:OWNER,a=get(owner),cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, PATCH, DELETE, OPTIONS','access-control-allow-headers':'*'};
 const reply=(body,status=200)=>route.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(body)});
 if(m==='OPTIONS')return route.fulfill({status:204,headers:cors});
 if(p==='/auth/v1/token'){const email=req.postDataJSON().email||'test@example.com',id=email.startsWith('other')?OTHER:OWNER;return reply({access_token:id,refresh_token:'refresh',expires_in:3600,user:{id,email}})}
 if(p.endsWith('/sorter_workspaces')){
  if(m==='GET')return reply(a.viewer?[a.viewer]:[]);
  const body=req.postDataJSON();
  if(m==='PATCH'&&u.searchParams.get('revision')!=='eq.'+a.viewer?.revision)return reply([]);
  if(m==='POST'&&a.viewer)return reply({message:'Conflict'},409);
  a.viewer=body;return reply([{revision:body.revision}]);
 }
 if(p.endsWith('/sorter_backup_heads')){if(loseRead){loseRead=false;return route.abort()}return reply(a.head?[a.head]:[])}
 if(p.endsWith('/sorter_backup_retired')){
  if(m==='GET')return reply([...a.retired].filter(([,v])=>!v).map(([object_path])=>({object_path})));
  a.retired.set(u.searchParams.get('object_path').slice(3),true);return route.fulfill({status:204,headers:cors});
 }
 if(p.endsWith('/rpc/sorter_commit_backup')){
  if(failCommit)return reply({message:'Simulated server error'},503);
  const b=req.postDataJSON();
  if((a.head?.latest.id??null)!==b.p_expected)return reply({message:'Conflict'},409);
  const key=owner+'/'+b.p_id+'.sorter.gz';
  if(!a.objects.has(key)||a.objects.get(key).length!==b.p_size||a.retired.has(key))return reply({message:'Missing object'},400);
  if(a.head?.previous)a.retired.set(owner+'/'+a.head.previous.id+'.sorter.gz',false);
  a.head={latest:{id:b.p_id,hash:b.p_hash,size:b.p_size,rawSize:b.p_raw_size,savedAt:new Date().toISOString()},previous:a.head?.latest??null};
  if(loseCommit){loseCommit=false;loseRead=true;return route.abort()}
  return reply(a.head);
 }
 if(p.endsWith('/rpc/sorter_discard_stage')){
  const id=req.postDataJSON().p_id;if([a.head?.latest.id,a.head?.previous?.id].includes(id))return reply(false);a.retired.set(owner+'/'+id+'.sorter.gz',false);return reply(true);
 }
 if(p==='/storage/v1/object/sorter-recovery-v1'&&m==='DELETE'){
  const keys=req.postDataJSON().prefixes;for(const key of keys){assert(a.retired.has(key));assert(![a.head?.latest.id,a.head?.previous?.id].some(id=>key.endsWith(id+'.sorter.gz')));a.objects.delete(key)}return reply(keys.map(name=>({name})));
 }
 if(p.startsWith('/storage/v1/object/')){
  const key=p.split('/sorter-recovery-v1/')[1];assert(key.startsWith(owner+'/'));
  if(m==='POST'){if(failUpload)return reply({message:'Simulated upload outage'},503);if(a.objects.has(key))return reply({message:'Duplicate'},409);a.objects.set(key,req.postDataBuffer());uploadCounts.count++;return reply({Key:key})}
  if(m==='GET'){let b=a.objects.get(key);if(!b)return reply({message:'Missing'},404);if(corrupt){b=Buffer.from(b);b[10]^=255}return route.fulfill({status:200,headers:cors,contentType:'application/gzip',body:b})}
 }
 throw Error('Unexpected mocked request '+m+' '+p);
}
const wait=(p,expr)=>p.waitForFunction(expr,{},{timeout:15000});
async function open(browser){
 const ctx=await browser.newContext({serviceWorkers:'block'});await ctx.route('**/*',route=>{const url=route.request().url();return url.includes('supabase.co')?mocked(route):url.startsWith('http://localhost:')?route.continue():route.abort()});
 const p=await ctx.newPage();p.on('dialog',d=>d.accept());p.on('pageerror',e=>console.error('PAGE ERROR',e.message));await p.goto('http://localhost:'+server.address().port);await wait(p,()=>window.SorterLocalReady===true);return {ctx,p};
}
async function seed(p,name){
 await p.evaluate(async n=>{state=fresh();state.people.push({id:'p1',name:n,tag:'Worker',job:'Staff',notes:'repeat me '.repeat(500),details:'',mode:'salary',salary:10000,joined:'2026-12-01',docs:[{id:'d1',name:'test.txt',size:5,data:'data:text/plain;base64,aGVsbG8='}]});await persist();render()},name);
}
async function rename(p,name){await p.evaluate(async n=>{state.people[0].name=n;await persist();render()},name)}
async function settings(p){if(!(await p.locator('#modal').evaluate(el=>el.open)))await p.locator('#settings').click()}
async function connect(p,email='test@example.com',remember=false){await settings(p);await p.locator('#cloudConnectForm input[name=email]').fill(email);await p.locator('#cloudConnectForm input[name=password]').fill('fake-pass');if(remember)await p.locator('#cloudConnectForm input[name=remember]').check();await p.locator('#cloudConnectForm button').click();await p.waitForFunction(()=>!!document.querySelector('[data-cloud-action="disconnect"]'))}
const backupReady=p=>wait(p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('Backup: Saved')&&document.querySelector('#cloudViewStatus').textContent.includes('Up to date'));
function snapshot(a,which='latest'){const p=ownerPath(a.head[which].id);return JSON.parse(zlib.gunzipSync(a.objects.get(p)).toString()).data}
const ownerPath=id=>OWNER+'/'+id+'.sorter.gz';
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
  const a=get(OWNER),A=await open(browser);await seed(A.p,'First');await connect(A.p,'test@example.com',true);await backupReady(A.p);
  const first=a.head.latest.id;assert.equal(snapshot(a).people[0].name,'First');assert.equal(snapshot(a).people[0].docs[0].data,'data:text/plain;base64,aGVsbG8=');assert(a.head.latest.size<a.head.latest.rawSize);assert.equal(a.objects.size,1);
  await A.p.locator('[data-cloud-action=publish]').click();await backupReady(A.p);assert.equal(a.head.latest.id,first);
  await rename(A.p,'Second');await backupReady(A.p);assert.equal(a.head.previous.id,first);const second=a.head.latest.id;
  await rename(A.p,'Third');await backupReady(A.p);assert.equal(a.head.previous.id,second);assert.equal(a.objects.size,2);assert.equal(snapshot(a).people[0].name,'Third');assert.equal(snapshot(a,'previous').people[0].name,'Second');
  console.log('PASS: gzip full records and attachments, auto-save, unchanged sync, retain exactly two committed files and clean older version');
  const third=a.head.latest.id;await A.p.reload();await backupReady(A.p);assert.equal(a.head.latest.id,third);assert.equal(a.objects.size,2);console.log('PASS: optional remembered connection reopens without losing data');
  const B=await open(browser);await connect(B.p);await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('protected'));assert.equal(snapshot(a).people[0].name,'Third');
  assert(await B.p.locator('[data-cloud-action=publish]').isDisabled());
  await B.p.locator('[data-cloud-action=restore-latest]').click();await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('Restored'));
  assert.equal(await B.p.evaluate(()=>state.people[0].name),'Third');assert.equal(await B.p.evaluate(()=>state.people[0].docs.length),1);
  await settings(B.p);corrupt=true;await B.p.locator('[data-cloud-action=restore-previous]').click();await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('Restore failed'));assert.equal(await B.p.evaluate(()=>state.people[0].name),'Third');corrupt=false;
  await B.p.locator('[data-cloud-action=restore-previous]').click();await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('Restored'));
  assert.equal(await B.p.evaluate(()=>state.people[0].name),'Second');assert.equal(await B.p.evaluate(async()=> (await readWorkspaceMeta('preCloudRestore')).data.people[0].name),'Third');assert.equal(snapshot(a).people[0].name,'Third');
  await settings(B.p);await B.p.locator('[data-cloud-action=publish]').click();await backupReady(B.p);assert.equal(snapshot(a).people[0].name,'Second');assert.equal(snapshot(a,'previous').people[0].name,'Third');
  console.log('PASS: empty new laptop blocked, latest and previous restore, integrity failure preserves laptop, previous promoted only on explicit sync, safety copy');
  await rename(A.p,'Stale edit');await wait(A.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('changed'));assert.equal(snapshot(a).people[0].name,'Second');assert.equal(await A.p.evaluate(()=>state.people[0].name),'Stale edit');console.log('PASS: stale laptop cannot overwrite newer cloud version');
  failUpload=true;await rename(B.p,'Outage');await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('Upload pending'));assert.equal(snapshot(a).people[0].name,'Second');assert.equal(await B.p.evaluate(()=>state.people[0].name),'Outage');failUpload=false;await B.p.locator('[data-cloud-action=publish]').click();await backupReady(B.p);assert.equal(snapshot(a).people[0].name,'Outage');
  loseCommit=true;await rename(B.p,'Uncertain commit');await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('Upload pending'));await B.p.locator('[data-cloud-action=publish]').click();await backupReady(B.p);assert.equal(snapshot(a).people[0].name,'Uncertain commit');assert.equal(a.objects.size,2);
  console.log('PASS: upload outage keeps local save, manual retry succeeds, uncertain commit recovers without overwriting or duplicate versions');
  // Prior offline file import clears lineage and requires deliberate recovery on reconnect.
  const oldFile={format:'Sorter backup',data:snapshot(a,'previous')};
  await B.p.locator('#restoreFile').setInputFiles({name:'old.sorter',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(oldFile))});
  await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('Not connected'));
  await connect(B.p);await wait(B.p,()=>document.querySelector('#cloudBackupStatus').textContent.includes('protected'));assert.equal(snapshot(a).people[0].name,'Uncertain commit');console.log('PASS: importing older offline backup clears lineage, prevents silent rollback');
  const C=await open(browser);await seed(C.p,'Other company');await connect(C.p,'other@example.com');await backupReady(C.p);assert.equal(snapshot(a).people[0].name,'Uncertain commit');assert.equal(get(OTHER).objects.size,1);console.log('PASS: owner-scoped mocked requests for different accounts');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
