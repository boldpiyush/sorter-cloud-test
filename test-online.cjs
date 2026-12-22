'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const readFile=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
function mockDOM(){
 const elements=new Map(),events={};
 function el(){return {open:false,inert:false,hidden:false,textContent:'',innerHTML:'',dataset:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},querySelector(){return null},querySelectorAll(){return []},focus(){},append(){},setAttribute(){},showModal(){this.open=true},close(){this.open=false}}}
 return {querySelector(s){if(!elements.has(s))elements.set(s,el());return elements.get(s)},querySelectorAll(){return []},addEventListener(k,f){(events[k]??=[]).push(f)},createElement:el,body:el(),events};
}
(async()=>{
 const requests=[];let remote=null;
 const cloud=vm.createContext({TextEncoder,AbortSignal,Date,fetch:async(url,opts)=>{
  const u=new URL(url);requests.push({method:opts.method||'GET',path:u.pathname});
  assert.ok(opts.headers.apikey.startsWith('sb_publishable_'));
  let result;
  if(u.pathname.endsWith('/token'))result={access_token:'test-only',refresh_token:'test-refresh',expires_in:3600,user:{id:'test-user',email:'test@example.com'}};
  else{assert.equal(opts.headers.Authorization,'Bearer test-only');
   if(opts.method==='POST'){assert.equal(remote,null);remote=JSON.parse(opts.body);result=[{revision:remote.revision}]}
   else if(opts.method==='PATCH'){assert.equal(u.searchParams.get('owner_id'),'eq.test-user');if(u.searchParams.get('revision')!=='eq.'+remote.revision)result=[];else{remote=JSON.parse(opts.body);result=[{revision:remote.revision}]}}
   else{assert.equal(u.searchParams.get('owner_id'),'eq.test-user');result=remote?[remote]:[]}
  }
  return {ok:true,status:200,text:async()=>JSON.stringify(result)};
 }});
 vm.runInContext(readFile('cloud.js')+'\nglobalThis.api=SorterCloud;',cloud);
 await cloud.api.login('test@example.com','mock-password');assert.equal(await cloud.api.load(),null);
 assert.equal(await cloud.api.save({version:1},null),1);
 assert.equal(await cloud.api.save({version:1},1),2);
 await assert.rejects(()=>cloud.api.save({version:1},1),e=>e.conflict===true);
 assert.equal((await cloud.api.load()).revision,2);
 await assert.rejects(()=>cloud.api.save({large:'x'.repeat(4*1024*1024)},2),/4 MB/);
 cloud.api.signout();await assert.rejects(()=>cloud.api.load(),/Sign in first/);console.log('PASS: mock login, owner filter, revision conflict, size cap and signout');

 // Simulate independent page loads using the same browser's localStorage.
 const storage=new Map(),localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 let passwordRequests=0,renewals=0,revocations=0,failRefresh=0;
 const storedContext=()=>{
  const ctx=vm.createContext({TextEncoder,AbortSignal,Date,localStorage,location:{pathname:'/sorter/mobile.html'},fetch:async(url,opts)=>{
   const u=new URL(url);let status=200,result;
   if(u.pathname.endsWith('/token')){
    if(u.searchParams.get('grant_type')==='password')passwordRequests++;
    else{renewals++;if(failRefresh){status=failRefresh;result={message:'Mock refresh failure'}}}
    result??={access_token:'access-'+renewals,refresh_token:'refresh-'+renewals,expires_in:3600,user:{id:'viewer-test',email:'viewer@example.com'}};
   }else if(u.pathname.endsWith('/logout')){assert.equal(u.searchParams.get('scope'),'local');revocations++;result={}}
   else{assert.equal(u.searchParams.get('owner_id'),'eq.viewer-test');result=[]}
   return {ok:status===200,status,text:async()=>JSON.stringify(result)};
  }});
  vm.runInContext(readFile('cloud.js')+'\nglobalThis.api=SorterCloud;',ctx);return ctx.api;
 };
 let remembered=storedContext();await remembered.login('viewer@example.com','never-store-this-password',true);
 assert.equal(storage.size,1);assert(![...storage.values()][0].includes('never-store-this-password'));
 assert.equal(remembered.user().id,'viewer-test');
 remembered=storedContext();assert.equal(remembered.restore().id,'viewer-test');assert.equal(await remembered.load(),null);assert.equal(passwordRequests,1);
 const expireSaved=()=>{const k=remembered.sessionKey,s=JSON.parse(storage.get(k));s.expires=0;storage.set(k,JSON.stringify(s))};
 expireSaved();remembered=storedContext();remembered.restore();await remembered.load();assert.equal(renewals,1);assert.equal(JSON.parse(storage.get(remembered.sessionKey)).refresh_token,'refresh-1');
 expireSaved();remembered=storedContext();remembered.restore();failRefresh=503;await assert.rejects(()=>remembered.load(),/Mock refresh failure/);assert.equal(storage.size,1);failRefresh=0;await remembered.load();
 expireSaved();remembered=storedContext();remembered.restore();failRefresh=400;await assert.rejects(()=>remembered.load(),e=>e.authExpired===true);assert.equal(storage.size,0);assert.equal(remembered.user(),null);
 failRefresh=0;await remembered.login('viewer@example.com','mock',true);await remembered.signout(true);assert.equal(storage.size,0);assert.equal(revocations,1);
 remembered=storedContext();assert.equal(remembered.restore(),null);await remembered.login('viewer@example.com','mock');assert.equal(storage.size,0);
 console.log('PASS: remembered mobile session across page loads, token renewal, transient network errors, revoked session, scoped signout, password not persisted and desktop memory-only');

 const dom=mockDOM(),desktop=vm.createContext({console,structuredClone,Date,Intl,Map,Set,crypto:require('crypto').webcrypto,document:dom,window:{addEventListener(){}},setInterval(){},setTimeout(){},clearTimeout(){},confirm(){return true},SorterCloud:{user:()=>null}});
 vm.runInContext(readFile('app.js').split('(async()=>{try{db=await openDB();')[0],desktop);
 vm.runInContext(readFile('cloud-desktop.js'),desktop);
 const snapshot=vm.runInContext(`state=fresh();
 state.people=[{id:'p1',name:'Akash',job:'Worker',joined:'2026-01-01',mode:'salary',salary:10000,notes:'Note',docs:[{data:'confidential attachment'}],photo:'private-photo'},{id:'p2',name:'Other',job:'',joined:'2026-01-01',mode:'salary',salary:0,docs:[]}];
 state.salaryEntries={p1:[{id:'s1',date:'2026-11-26',base:10000,extras:0,amount:14000},{id:'s2',date:'2026-12-20',base:10000,extras:0,amount:10000}]};
 state.payroll={'p2|2026-11':{base:1000,extras:0,paid:1200,notes:'legacy'}};
 state.purchases=[{id:'m1',date:'2026-11-26',personId:'',contact:'Ram',groupId:'a',item:'Cement',qty1:300,rate:80,price:24000,paid:30000,notes:''},{id:'m2',date:'2026-12-20',personId:'',contact:'Ram',groupId:'a',item:'Bricks',qty1:1000,rate:12,price:12000,paid:30000,notes:''},{id:'m3',date:'2026-12-20',personId:'',contact:'Ram',groupId:'b',item:'Other',qty1:null,rate:null,price:1,paid:0,notes:''}];
 state.receivables=[{id:'r1',date:'2026-11-26',personId:'',contact:'Ram',groupId:'a',partyName:'Ramu',moneyMethod:'upi',moneyDetails:'',amount:13000,notes:'',payments:[]},{id:'r2',date:'2026-12-20',personId:'',contact:'Ram',groupId:'a',partyName:'Ramu',moneyMethod:'cash',moneyDetails:'',amount:5000,notes:'',payments:[]}];
 const projected=window.SorterDesktopCloud.projection(state);
 JSON.stringify(projected)`,desktop);
 const data=JSON.parse(snapshot);
 assert.equal(data.mobileProjection,'sorter-v28');assert(!snapshot.includes('confidential attachment'));assert(!snapshot.includes('private-photo'));
 assert.equal(data.salaryEntries.p2[0].base,1000);
 assert.equal(data.purchases[0].quantity,300);
 assert.equal(data.receivables[0].moneyDetails,'');assert.equal(vm.runInContext('state.people[0].docs.length',desktop),1);
 assert.match(vm.runInContext('window.SorterDesktopCloud.settingsHTML()',desktop),/Connect mobile view/);
 console.log('PASS: V28 projection, legacy payroll, quantity, blank UPI, private files excluded, laptop state unchanged');
 const zeroChecks=vm.runInContext(`
  (()=>{
   const profile=employeeEntryFields(null,null,0);
   sheet={kind:'salary',id:'p1',drafts:[],query:''};
   const row=sheetDraftRow(makeSheetDraft());
   const paymentOnly=readSalaryRow({recordId:''},{date:'2026-12-21',base:'',payment:'2000'}).at(-1);
   const salaryOnly=readSalaryRow({recordId:''},{date:'2026-12-21',base:'10000',payment:''}).at(-1);
   const opening=readEmployeeBalance({get:k=>({total:'10000',advance:'',pending:'-10000'})[k]},false);
   const settled=calculateOpeningBalance({total:'10000',advance:'10000',pending:''},'advance',['total','advance']);
   const field={name:'pending',value:'',getAttribute(){return null},setCustomValidity(){}};
   setNumberField(field,0);
   const zeroManual=materialEntryAmounts({qty1:'300',rate:'80',totalBalance:'0',manualTotal:true,give:''});
   return {profile,row,paymentOnly,salaryOnly,opening,settled,display:field.value,zeroManual,amountStrict:Number.isNaN(balancePaise('')),positive:formatIndianInput('123000')}
  })()
 `,desktop);
 for(const name of ['total','advance','pending'])assert.match(zeroChecks.profile,new RegExp('name="'+name+'"[^>]*value=""'));
 assert.match(zeroChecks.row,/name="payment"[^>]*value=""/);
 assert.match(zeroChecks.row,/name="base"[^>]*value="10,000"/);
 assert.equal(zeroChecks.paymentOnly.base,0);assert.equal(zeroChecks.paymentOnly.amount,2000);
 assert.equal(zeroChecks.salaryOnly.amount,0);assert.equal(zeroChecks.opening.paid,0);
 assert.equal(zeroChecks.settled.values.pending,0);assert.equal(zeroChecks.display,'');
 assert.equal(zeroChecks.zeroManual.price,0);assert.equal(zeroChecks.zeroManual.manualTotal,true);
 assert.equal(zeroChecks.amountStrict,true);assert.equal(zeroChecks.positive,'1,23,000');
 console.log('PASS: blank zero defaults, salary/payment-only rows, opening balance, explicit material zero, required receipt amount and Indian formatting');
 const printChecks=vm.runInContext(`
  (()=>{
   const employees=statementAccount(state,'salary','p1'),material=statementAccount(state,'material',null,'c:a'),party=statementAccount(state,'receivables',null,'c:a');
   const printAll=statementFilter(employees.records,'salary','all',new Set(),'2026-12-20');
   const december=statementFilter(employees.records,'salary','month',new Set(),'2026-12-20');
   const custom=statementFilter(material.records,'material','custom',new Set(['2026-11']),'2026-12-20');
   const week=statementFilter([{date:'2026-12-13'},{date:'2026-12-14'},{date:'2026-12-20'},{date:'2026-12-21'},{date:'',legacyMonth:'2026-12'}],'salary','week',new Set(),'2026-12-20');
   const legacy=statementAccount(state,'salary','p2');
   const employeeHTML=statementHTML(employees,'salary',december,'December, 2026'),materialHTML=statementHTML(material,'material',custom,'November, 2026');
   const partyHTML=statementHTML(party,'receivables',party.records,'All entries');
   return {all:printAll.length,december:december.length,week:week.map(r=>r.date),yearCrossing:statementWeek('2027-01-01'),custom:custom.map(r=>r.id),employeeHTML,materialHTML,partyHTML,legacyMonthCount:statementFilter(legacy.records,'salary','custom',new Set(['2026-11'])).length,escaped:statementHTML({...employees,name:'<script>bad</script>'},'salary',december,'December, 2026'),stateCount:state.purchases.length};
  })()
 `,desktop);
 assert.equal(printChecks.all,2);assert.equal(printChecks.december,1);
 assert.deepEqual(Array.from(printChecks.week),['2026-12-14','2026-12-20']);
 assert.deepEqual(Array.from(printChecks.yearCrossing),['2026-12-28','2027-01-03']);
 assert.deepEqual(Array.from(printChecks.custom),['m1']);
 assert.match(printChecks.employeeHTML,/Akash/);assert.match(printChecks.employeeHTML,/20\/12\/2026/);assert(!printChecks.employeeHTML.includes('26/11/2026'));assert(!/closing balance|total salary|total payment/i.test(printChecks.employeeHTML));
 assert.match(printChecks.employeeHTML,/4,000/);assert.match(printChecks.materialHTML,/Cement/);assert(!printChecks.materialHTML.includes('Other'));assert.match(printChecks.materialHTML,/A4 landscape/);
 assert.match(printChecks.partyHTML,/Ramu/);assert.match(printChecks.partyHTML,/18,000/);
 assert.equal(printChecks.legacyMonthCount,1);assert(!printChecks.escaped.includes('<script>bad'));assert.equal(printChecks.stateCount,3);
 console.log('PASS: desktop statements, account scoping, all/month/week/custom, cross-year week, legacy months, escaped HTML, no summary, unchanged records');

 const mobileDOM=mockDOM(),mobile=vm.createContext({document:mobileDOM,window:{addEventListener(){},scrollTo(){}},setInterval(){},Intl,Date,console,location:{reload(){}},SorterCloud:{restore:()=>null,user:()=>null}});
 vm.runInContext(readFile('mobile.js')+'\nglobalThis.test={load:x=>{data=validate(x)},select:(t,id)=>{tab=t;selected=id;selectedMonth="";showTotals=true;return detail()},run:(k,rows)=>[...running(rows,k)],groups,overview};',mobile);
 mobile.test.load(data);
 assert.match(mobile.test.select('people','p1'),/\+₹4,000\.00/);
 assert.equal(mobile.test.run('people',data.salaryEntries.p1)[1][1],400000);
 assert.equal(mobile.test.run('materials',data.purchases.slice(0,2))[1][1],2400000);
 assert.match(mobile.test.select('materials','c:a'),/\+₹24,000\.00/);
 assert.equal(mobile.test.groups('materials').length,2);
 assert.match(mobile.test.select('parties','c:a'),/₹18,000\.00/);
 assert.match(mobile.test.select('parties','c:a'),/Ramu/);
 assert.match(mobile.test.select('parties','c:a'),/November 2026/);
 assert.throws(()=>mobile.test.load({...data,mobileProjection:'old'}),/Older cloud copy/);
 assert.match(mobile.test.overview(),/Active people/);
 console.log('PASS: mobile rendered salary +4,000, material +24,000, Party 18,000, same-name isolation and month filters');
 console.log('All tests are mocked; no real accounts, cloud endpoint or client records accessed.');
})().catch(e=>{console.error(e);process.exitCode=1});
