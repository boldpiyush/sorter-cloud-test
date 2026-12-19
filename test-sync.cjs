const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 let row=null,requests=[];
 const ctx=vm.createContext({TextEncoder,AbortSignal,Date,fetch:async(url,opts)=>{
  const u=new URL(url);requests.push({path:u.pathname,method:opts.method||'GET'});
  assert.ok(opts.headers.apikey.startsWith('sb_publishable_'));
  let data,status=200;
  if(u.pathname.endsWith('/token')){data={access_token:'user-token',refresh_token:'refresh-token',expires_in:3600,user:{id:'user-1',email:'test@example.com'}}}
  else{assert.equal(opts.headers.Authorization,'Bearer user-token');
   if(opts.method==='POST'){row=JSON.parse(opts.body);data=[{revision:row.revision}]}
   else if(opts.method==='PATCH'){if(u.searchParams.get('revision')!=='eq.'+row.revision)data=[];else{row=JSON.parse(opts.body);data=[{revision:row.revision}]}}
   else{assert.equal(u.searchParams.get('owner_id'),'eq.user-1');data=row?[row]:[]}
  }
  return {ok:status===200,status,text:async()=>JSON.stringify(data)}
 }});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'cloud.js'),'utf8')+'\nglobalThis.api=SorterCloud;',ctx);
 await ctx.api.login('test@example.com','not-a-real-password');assert.equal(await ctx.api.load(),null);
 let data={version:1,people:[],purchases:[],receivables:[],attendance:{},payroll:{}};
 assert.equal(await ctx.api.save(data,null),1);assert.equal((await ctx.api.load()).revision,1);
 data.purchases.push({id:'1',contact:'Sonu',personId:'',groupId:'abc',item:'Cement',date:'2026-12-19',price:2000,paid:400});
 assert.equal(await ctx.api.save(data,1),2);
 await assert.rejects(()=>ctx.api.save(data,1),err=>err.conflict===true);
 await assert.rejects(()=>ctx.api.save({...data,big:'x'.repeat(4*1024*1024)},2),/4 MB/);
 const mobileDOM={querySelector:()=>({addEventListener(){}}),addEventListener(){}};
 const mobile=vm.createContext({document:mobileDOM,window:{addEventListener(){}},setInterval(){},Intl,Date,queueMicrotask,console});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'mobile.js'),'utf8')+'\nglobalThis.test=(x)=>{state=x;return {groups:groups("materials"),details:history("c:abc","materials")}};',mobile);
 const res=mobile.test(data);assert.equal(res.groups[0].name,'Sonu');assert.match(res.details,/Cement/);assert.match(res.details,/1,600/);
 console.log('PASS: mocked login/authorization, insert, read, update, stale revision rejection, size limit, mobile grouped history and totals');
})().catch(e=>{console.error(e);process.exitCode=1});
