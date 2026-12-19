'use strict';
const $=s=>document.querySelector(s),escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n||0);
const cents=n=>Math.round((Number(n)||0)*100),sum=(a,f)=>a.reduce((x,r)=>x+f(r),0)/100;
const date=d=>String(d||'').split('-').reverse().join('/');
const month=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(new Date()).filter(x=>x.type==='year'||x.type==='month').map(x=>x.value).join('-');
let state=null,tab='home',selected=null,query='',revision=null,busy=false;
const records=k=>k==='materials'?state.purchases:state.receivables;
const person=id=>state.people.find(p=>p.id===id);
const norm=s=>String(s||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-IN');
const key=r=>r.personId?'e:'+r.personId:!norm(r.contact)?'u:'+r.id:r.groupId?'c:'+r.groupId:'n:'+norm(r.contact);
const name=r=>r.personId?person(r.personId)?.name||'Unknown employee':r.contact||'No name';
const paid=r=>sum(r.payments||[],p=>cents(p.amount));
const totals=(a,k)=>{const debit=sum(a,r=>cents(k==='materials'?r.price:r.amount)),credit=sum(a,r=>k==='materials'?cents(r.paid):cents(paid(r)));return {debit,credit,pending:(cents(debit)-cents(credit))/100}};
function groups(k){const map=new Map();for(const r of records(k)){const id=key(r);if(!map.has(id))map.set(id,{id,name:name(r),list:[]});map.get(id).list.push(r)}return [...map.values()].map(g=>({...g,list:g.list.sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))})).sort((a,b)=>b.list[0].date.localeCompare(a.list[0].date))}
function groupLabel(g,k){const other=k==='materials'?'parties':'materials';const all=[...groups(k),...groups(other)];const unique=[...new Map(all.filter(x=>norm(x.name)===norm(g.name)).map(x=>[x.id,x])).keys()].sort();return (g.id.startsWith('e:')?'Employee':'Custom contact')+(unique.length>1?' · Record set '+(unique.indexOf(g.id)+1):'')}
function pay(p,m){return state.payroll[p.id+'|'+m]||{base:p.mode!=='custom'&&(!p.joined||p.joined.slice(0,7)<=m)&&(!p.archivedDate||p.archivedDate.slice(0,7)>=m)?p.salary:0,extras:0,paid:0,notes:''}}
const salaryDue=r=>(cents(r.base)+cents(r.extras)-cents(r.paid))/100;
const metric=(label,val)=>'<div class="metric"><small>'+label+'</small><strong>'+escape(val)+'</strong></div>';
const pair=(label,value)=>'<div><span>'+label+'</span><strong>'+escape(value)+'</strong></div>';
const empty=t=>'<div class="empty">'+escape(t)+'</div>';
const note=t=>t?'<p class="notes">'+escape(t)+'</p>':'';
const heading=(title,description)=>'<h1>'+escape(title)+'</h1><div class="muted">'+escape(description)+'</div>';
function list(){const q=norm(query);if(tab==='people')return state.people.filter(p=>norm(p.name+' '+(p.job||'')).includes(q)).map(p=>'<button class="record" data-group="'+escape('e:'+p.id)+'"><div class="line"><b>'+escape(p.name)+'</b><span class="amount">'+(p.mode==='custom'?'Custom':money(salaryDue(pay(p,month()))))+'</span></div><small>'+escape(p.job||'Employee')+(p.archived?' · Archived':'')+'</small></button>').join('')||empty('No matching employees.');
 return groups(tab).filter(g=>norm(g.name+' '+g.list.map(r=>[r.item,r.notes,r.moneyMethod,r.moneyDetails].join(' ')).join(' ')).includes(q)).map(g=>'<button class="record" data-group="'+escape(g.id)+'"><div class="line"><b>'+escape(g.name)+'</b><span class="amount">'+money(totals(g.list,tab).pending)+'</span></div><small>'+escape(groupLabel(g,tab))+' · '+g.list.length+' entries · '+date(g.list[0].date)+'</small></button>').join('')||empty('No matching records.')}
function entry(r,k){const t=totals([r],k);const ref=k==='parties'&&r.amount===null;return '<article class="record"><div class="entry-title"><b>'+escape(k==='materials'?r.item||'Material':r.moneyMethod?String(r.moneyMethod).toUpperCase():'Party payment')+'</b><small>'+escape(date(r.date))+'</small></div>'+note(r.notes)+note(k==='parties'?r.moneyDetails:'')+(ref?'<p class="muted">UPI reference only</p>':'<div class="split">'+pair(k==='materials'?'Debit':'Amount',money(t.debit))+pair(k==='materials'?'Credit':'Received',money(t.credit))+pair('Pending',money(t.pending))+(k==='materials'?pair('Quantity',r.qty1==null||r.qty2==null?'—':r.qty1*r.qty2):'')+'</div>')+(k==='parties'?(r.payments||[]).map(p=>'<div class="receipt"><b>'+money(p.amount)+'</b> · '+escape(date(p.date))+' · '+escape(p.method||'')+note(p.details)+'</div>').join(''):'')+'</article>'}
function history(id,k){const arr=records(k).filter(r=>key(r)===id).sort((a,b)=>b.date.localeCompare(a.date));const t=totals(arr,k);return '<h2 class="section">'+(k==='materials'?'Material':'Party')+' history · '+arr.length+' entries</h2>'+(arr.length?'<div class="metrics">'+metric(k==='materials'?'Debit':'Amount',money(t.debit))+metric(k==='materials'?'Credit':'Received',money(t.credit))+metric('Pending',money(t.pending))+'</div><div class="history">'+arr.map(r=>entry(r,k)).join('')+'</div>':empty('No entries in this section.'))}
function details(){const p=selected.startsWith('e:')?person(selected.slice(2)):null;
 const g=[...groups('materials'),...groups('parties')].find(g=>g.id===selected);if(!p&&!g){selected=null;queueMicrotask(render);return empty('Record no longer available.')}
 let html='<button class="back" id="back">‹ Back</button>'+heading(p?.name||g.name,p?.job||'Transaction history');
 if(tab==='people'&&p){const m=month();html+='<div class="metrics">'+metric('Salary this month',money(pay(p,m).base+pay(p,m).extras))+metric('Salary pending',money(salaryDue(pay(p,m))))+'</div>'+note(p.notes)+note(p.details);
 const months=Object.keys(state.payroll).filter(x=>x.startsWith(p.id+'|')).map(x=>x.split('|')[1]).sort().reverse();
 html+='<h2>Salary history</h2>'+ (months.length?months.map(m=>{const r=pay(p,m);return '<div class="record"><b>'+escape(m)+'</b><div class="split">'+pair('Total',money(r.base+r.extras))+pair('Paid',money(r.paid))+pair('Pending',money(salaryDue(r)))+'</div>'+note(r.notes)+'</div>'}).join(''):empty('No saved monthly records.'))}
 html+=history(selected,'materials')+history(selected,'parties');return html}
function render(){if(!state){$('#content').innerHTML=empty('No cloud records yet. Add a test record in Sorter Desktop and refresh.');return}
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 if(selected){$('#content').innerHTML=details();return}
 if(tab==='home'){
 const m=month(),t=totals(state.purchases,'materials'),p=totals(state.receivables,'parties');
 $('#content').innerHTML=heading('Overview','Your business at a glance')+'<div class="metrics">'+metric('Active employees',state.people.filter(p=>!p.archived).length)+metric('Salary pending',money(state.people.reduce((s,p)=>s+Math.max(0,salaryDue(pay(p,m))),0)))+metric('Material pending',money(t.pending))+metric('Money to receive',money(p.pending))+'</div><h2>Browse records</h2>'+['people','materials','parties'].map((k,i)=>'<button class="record" data-go="'+k+'"><div class="line"><b>'+['Employees','Material','Party'][i]+'</b><span>›</span></div><small>'+ (k==='people'?state.people.length:groups(k).length)+' records</small></button>').join('');return
 }
 $('#content').innerHTML=heading({people:'Employees',materials:'Material',parties:'Party'}[tab],'Tap a person to see their full history')+'<input id="search" class="search" type="search" placeholder="Search records" aria-label="Search records" value="'+escape(query)+'"><div id="list">'+list()+'</div>';
}
async function refresh(){if(busy)return;busy=true;$('#refresh').disabled=true;try{const row=await SorterCloud.load();if(row){const d=row.data;if(d?.version!==1||!Array.isArray(d.people)||!Array.isArray(d.purchases)||!Array.isArray(d.receivables)||!d.payroll)throw Error('Unsupported workspace format');if(row.revision!==revision){state=d;revision=row.revision;render()}}else{state=null;revision=null;render()}$('#status').textContent='Last checked '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});}
 catch(e){$('#status').textContent='Cloud unavailable · '+e.message;if(!state)$('#content').innerHTML=empty('Unable to load data. Tap Refresh to retry.')}
 finally{busy=false;$('#refresh').disabled=false}}
$('#login').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;$('#error').textContent='Signing in…';try{const user=await SorterCloud.login(f.elements.email.value.trim(),f.elements.password.value);f.elements.password.value='';$('#account').textContent=user.email;$('#gate').hidden=true;$('#workspace').hidden=false;await refresh()}catch(err){$('#error').textContent=err.message}finally{b.disabled=false}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const target=b.dataset.tab||b.dataset.go;if(target){tab=target;selected=null;query='';render();window.scrollTo(0,0)}else if(b.dataset.group){selected=b.dataset.group;render();window.scrollTo(0,0)}else if(b.id==='back'){selected=null;render()}});
document.addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;$('#list').innerHTML=list()}});
$('#refresh').onclick=refresh;$('#signout').onclick=()=>location.reload();setInterval(()=>{if(SorterCloud.user()&&!document.hidden)refresh()},10000);
window.addEventListener('online',()=>{if(SorterCloud.user())refresh()});
