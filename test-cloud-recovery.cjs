'use strict';
// Offline integration test: real app, gzip/sha256 codec, auth/Storage HTTP client,
// desktop coordinator; mock IndexedDB transaction, DOM and Supabase endpoints.
const vm=require('vm'),fs=require('fs'),assert=require('node:assert/strict'),zlib=require('zlib'),{webcrypto}=require('crypto');
const file=p=>fs.readFileSync(__dirname+'/'+p,'utf8');
const OWNER='a5555555-5555-4555-8555-555555555555',OTHER='b5555555-5555-4555-8555-555555555555',accounts=new Map();
const get=u=>{if(!accounts.has(u))accounts.set(u,{head:null,viewer:null,objects:new Map(),retired:new Map()});return accounts.get(u)};
let failUpload=false,loseCommit=false,loseRead=false,corrupt=false;const requests=[];
async function fetchMock(url,opt){
 const u=new URL(url),p=u.pathname,m=opt.method||'GET',owner=opt.headers.Authorization==='Bearer '+OTHER?OTHER:OWNER,a=get(owner),reply=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'Content-Type':'application/json'}});
 requests.push([m,p,owner]);assert(opt.headers.apikey.startsWith('sb_publishable_'));
 if(p==='/auth/v1/token'){const email=JSON.parse(opt.body).email||'test@example.com',id=email.startsWith('other')?OTHER:OWNER;return reply({access_token:id,refresh_token:'refresh-token',expires_in:3600,user:{id,email}})}
 if(p.endsWith('/sorter_workspaces')){
  if(m==='GET'){assert.equal(u.searchParams.get('owner_id'),'eq.'+owner);return reply(a.viewer?[a.viewer]:[])}
  const body=JSON.parse(opt.body);if(m==='PATCH'&&u.searchParams.get('revision')!=='eq.'+a.viewer?.revision)return reply([]);if(m==='POST'&&a.viewer)return reply({message:'Conflict'},409);a.viewer=body;return reply([{revision:body.revision}])
 }
 if(p.endsWith('/sorter_backup_heads')){assert.equal(u.searchParams.get('owner_id'),'eq.'+owner);if(loseRead){loseRead=false;throw Error('Lost read')}return reply(a.head?[a.head]:[])}
 if(p.endsWith('/sorter_backup_retired')){
  assert.equal(u.searchParams.get('owner_id'),'eq.'+owner);
  if(m==='GET')return reply([...a.retired].filter(([,v])=>!v).map(([object_path])=>({object_path})));
  a.retired.set(u.searchParams.get('object_path').slice(3),true);return new Response(null,{status:204})
 }
 if(p.endsWith('/rpc/sorter_commit_backup')){
  const b=JSON.parse(opt.body);
  if((a.head?.latest.id??null)!==b.p_expected)return reply({message:'Conflict'},409);
  const key=owner+'/'+b.p_id+'.sorter.gz';assert(a.objects.has(key));assert.equal(a.objects.get(key).length,b.p_size);assert(!a.retired.has(key));
  if(a.head?.previous)a.retired.set(owner+'/'+a.head.previous.id+'.sorter.gz',false);
  a.head={latest:{id:b.p_id,hash:b.p_hash,size:b.p_size,rawSize:b.p_raw_size,savedAt:new Date().toISOString()},previous:a.head?.latest??null};
  if(loseCommit){loseCommit=false;loseRead=true;throw Error('Lost commit reply')}
  return reply(a.head)
 }
 if(p.endsWith('/rpc/sorter_discard_stage')){
  const id=JSON.parse(opt.body).p_id;if([a.head?.latest.id,a.head?.previous?.id].includes(id))return reply(false);a.retired.set(owner+'/'+id+'.sorter.gz',false);return reply(true)
 }
 if(p==='/storage/v1/object/sorter-recovery-v1'&&m==='DELETE'){
  const keys=JSON.parse(opt.body).prefixes;for(const key of keys){assert(a.retired.has(key));assert(![a.head?.latest.id,a.head?.previous?.id].some(id=>key.endsWith(id+'.sorter.gz')));a.objects.delete(key)}return reply(keys.map(name=>({name})))
 }
 if(p.startsWith('/storage/v1/object/')){
  const key=p.split('/sorter-recovery-v1/')[1];assert(key.startsWith(owner+'/'));
  if(m==='POST'){assert.equal(opt.headers['x-upsert'],'false');if(failUpload)return reply({message:'Simulated upload outage'},503);if(a.objects.has(key))return reply({message:'Duplicate'},409);a.objects.set(key,Buffer.from(await opt.body.arrayBuffer()));return reply({Key:key})}
  if(m==='GET'){let b=a.objects.get(key);if(!b)return reply({message:'Missing'},404);if(corrupt){b=Buffer.from(b);b[b.length-10]^=255}return new Response(b,{headers:{'content-type':'application/gzip'}})}
 }
 throw Error('Unexpected request '+m+' '+p)
}
function makeDB(map){
 return {transaction(){
  const tx={error:null,objectStore(){return {put(v,k){map.set(k,structuredClone(v));queueMicrotask(()=>tx.oncomplete?.())},get(k){const req={result:structuredClone(map.get(k))};queueMicrotask(()=>req.onsuccess?.());return req}}}};
  return tx
 }}
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,desc){for(let i=0;i<300;i++){if(fn())return;await sleep(10)}throw Error('Timed out: '+desc)}
function setup(map=new Map(),sessions=new Map(),remembered=false){
 const events={},wevents={},elements=new Map();
 function el(){return {textContent:'',innerHTML:'',open:false,inert:false,hidden:false,disabled:false,dataset:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},querySelector(){return null},querySelectorAll(){return []},focus(){},append(e){if(e.id)elements.set('#'+e.id,e)},setAttribute(){},showModal(){this.open=true},close(){this.open=false}}}
 const document={querySelector(s){if(s==='#cloudConnectForm')return null;if(!elements.has(s))elements.set(s,el());return elements.get(s)},querySelectorAll(){return []},addEventListener(k,f){(events[k]??=[]).push(f)},createElement:el,body:el()};
 const window={SorterLocalReady:false,addEventListener(k,f){(wevents[k]??=[]).push(f)}};
 const ctx=vm.createContext({console,document,window,localStorage:{getItem:k=>sessions.get(k)??null,setItem:(k,v)=>sessions.set(k,v),removeItem:k=>sessions.delete(k)},location:{pathname:'/index.html'},crypto:webcrypto,structuredClone,TextEncoder,TextDecoder,Blob,Response,CompressionStream,DecompressionStream,AbortSignal,Date,Intl,Map,Set,fetch:fetchMock,confirm:()=>true,setInterval(){},setTimeout:(f,ms)=>setTimeout(f,Math.min(ms,40)),clearTimeout,dbMock:makeDB(map)});
 vm.runInContext(file('cloud.js'),ctx);
 vm.runInContext(file('app.js').split('(async()=>{try{db=await openDB();')[0],ctx);
 vm.runInContext("db=dbMock;settings=()=>{};render=()=>{};toast=()=>{};download=()=>{};",ctx);
 if(map.has('main'))vm.runInContext("state=dbMock.transaction().objectStore('workspace').get('main').result",ctx);
 vm.runInContext(file('cloud-desktop.js'),ctx);
 const evaluate=s=>vm.runInContext(s,ctx),status=()=>elements.get('#cloudBackupStatus').textContent,viewer=()=>elements.get('#cloudViewStatus').textContent;
 const action=name=>{const e={target:{closest:()=>({dataset:{cloudAction:name},disabled:false})}};for(const f of events.click)f(e)};
 const connect=(email='test@example.com',remember=false)=>{const error=el(),button=el();const form={id:'cloudConnectForm',isConnected:true,elements:{email:{value:email},password:{value:'password'},remember:{checked:remember}},querySelector:s=>s==='button'?button:error};for(const f of events.submit)f({target:form,preventDefault(){}});return error};
 if(remembered){window.SorterLocalReady=true;for(const f of wevents['sorter-local-ready'])f()}
 return {evaluate,status,viewer,action,connect,map,sessions,ready:()=>until(()=>status().includes('Saved')&&viewer().includes('Up to date'),status()+' | '+viewer())}
}
const seed=(d,name)=>d.evaluate(`state=fresh();state.people.push({id:'p1',name:${JSON.stringify(name)},tag:'Worker',job:'Staff',notes:'repeat me '.repeat(500),details:'',mode:'salary',salary:10000,joined:'2026-12-01',docs:[{id:'d1',name:'test.txt',size:5,data:'data:text/plain;base64,aGVsbG8='}]});persist()`);
const rename=(d,name)=>d.evaluate(`state.people[0].name=${JSON.stringify(name)};persist()`);
const snapshot=(a,which='latest')=>JSON.parse(zlib.gunzipSync(a.objects.get(OWNER+'/'+a.head[which].id+'.sorter.gz')).toString()).data;
(async()=>{
 const a=get(OWNER),A=setup();await seed(A,'First');A.connect('test@example.com',true);await A.ready();
 const first=a.head.latest.id;assert.equal(snapshot(a).people[0].name,'First');assert.equal(snapshot(a).people[0].docs[0].data,'data:text/plain;base64,aGVsbG8=');assert(a.head.latest.size<a.head.latest.rawSize);assert.equal(a.objects.size,1);
 A.action('publish');await A.ready();assert.equal(a.head.latest.id,first);
 await rename(A,'Second');await A.ready();assert.equal(a.head.previous.id,first);const second=a.head.latest.id;
 await rename(A,'Third');await A.ready();assert.equal(a.head.previous.id,second);assert.equal(a.objects.size,2);assert.equal(snapshot(a).people[0].name,'Third');assert.equal(snapshot(a,'previous').people[0].name,'Second');
 console.log('PASS: full gzip records and attachments, automatic backup, unchanged sync, exactly two versions, older versions cleaned');
 const third=a.head.latest.id,AR=setup(A.map,A.sessions,true);await AR.ready();assert.equal(a.head.latest.id,third);console.log('PASS: opt-in remembered desktop sign-in reconnects');
 const B=setup();B.connect();await until(()=>B.status().includes('protected'),B.status());assert.equal(snapshot(a).people[0].name,'Third');B.action('publish');await sleep(60);assert.equal(a.head.latest.id,third);
 B.action('restore-latest');await until(()=>B.status().includes('Restored'),B.status());assert.equal(B.evaluate('state.people[0].name'),'Third');assert.equal(B.evaluate('state.people[0].docs.length'),1);
 corrupt=true;B.action('restore-previous');await until(()=>B.status().includes('Restore failed'),B.status());assert.equal(B.evaluate('state.people[0].name'),'Third');corrupt=false;
 B.action('restore-previous');await until(()=>B.status().includes('Restored'),B.status());assert.equal(B.evaluate('state.people[0].name'),'Second');assert.equal(B.map.get('preCloudRestore').data.people[0].name,'Third');assert.equal(snapshot(a).people[0].name,'Third');
 B.action('publish');await B.ready();assert.equal(snapshot(a).people[0].name,'Second');assert.equal(snapshot(a,'previous').people[0].name,'Third');
 console.log('PASS: empty new laptop protected, latest and previous restore, corruption rejected, previous promoted only on sync, pre-restore safety copy');
 await rename(AR,'Stale edit');await until(()=>AR.status().includes('changed'),AR.status());assert.equal(snapshot(a).people[0].name,'Second');assert.equal(AR.map.get('main').people[0].name,'Stale edit');console.log('PASS: stale laptop cannot overwrite newer cloud backup');
 failUpload=true;await rename(B,'Outage');await until(()=>B.status().includes('Upload pending'),B.status());assert.equal(snapshot(a).people[0].name,'Second');assert.equal(B.map.get('main').people[0].name,'Outage');failUpload=false;B.action('publish');await B.ready();assert.equal(snapshot(a).people[0].name,'Outage');
 loseCommit=true;await rename(B,'Uncertain commit');await until(()=>B.status().includes('Upload pending'),B.status());B.action('publish');await B.ready();assert.equal(snapshot(a).people[0].name,'Uncertain commit');assert.equal(a.objects.size,2);console.log('PASS: upload outage preserves local data; retry works; uncertain commit recovered without duplicate versions');
 const old={format:'Sorter backup',data:snapshot(a,'previous')};B.evaluate('globalThis.testOld='+JSON.stringify(old));await B.evaluate("restore({text:async()=>JSON.stringify(testOld)})");assert.equal(B.map.get('cloudCheckpoint'),null);B.connect();await until(()=>B.status().includes('protected'),B.status());assert.equal(snapshot(a).people[0].name,'Uncertain commit');console.log('PASS: older local file restore disconnects and cannot silently replace newer cloud copy');
 const C=setup();await seed(C,'Other company');C.connect('other@example.com');await C.ready();assert.equal(snapshot(a).people[0].name,'Uncertain commit');assert.equal(get(OTHER).objects.size,1);console.log('PASS: owner-filtered metadata and owner-specific storage paths for two mock accounts');
 await C.evaluate("state.people[0].notes='x'.repeat(4*1024*1024+100);persist()");await until(()=>C.status().includes('Saved')&&C.viewer().includes('Viewer not updated'),C.status()+' '+C.viewer());assert(get(OTHER).head.latest.rawSize>4*1024*1024);assert(get(OTHER).head.latest.size<100000);console.log('PASS: compressed recovery backup exceeds old 4 MB JSON body cap while viewer independently reports its limit');
 console.log('All checks used mock Supabase and IndexedDB; no live client accounts accessed.');
})().catch(e=>{console.error(e);process.exitCode=1});
