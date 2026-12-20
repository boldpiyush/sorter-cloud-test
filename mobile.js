'use strict';
// Read-only mobile viewer. No database writes, local record cache, or backup import.
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cents=n=>Math.round((Number(n)||0)*100);
const fmt=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
const signedFmt=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2,signDisplay:'exceptZero'});
const rupees=c=>fmt.format((c||0)/100),signed=c=>signedFmt.format((c||0)/100),tone=c=>c>0?'positive':c<0?'negative':'neutral';
const date=d=>d?String(d).split('-').reverse().join('/'):'—';
const istDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
const qty=n=>n==null?'—':new Intl.NumberFormat('en-IN',{maximumFractionDigits:12}).format(n);
const norm=s=>String(s||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-IN');
const count=n=>n+' '+(n===1?'entry':'entries');
const method=m=>({cash:'Cash',cheque:'Cheque',upi:'UPI'})[m]||'—';
const hasAmount=r=>typeof r.amount==='number'&&Number.isFinite(r.amount)&&r.amount>0;
const amountCents=r=>hasAmount(r)?cents(r.amount):0;
let groupCache=new Map(),groupCacheSource=null;
let data=null,tab='home',selected=null,query='',selectedMonth='',showTotals=false,limit=40,revision=null,busy=false,sessionEpoch=0;
const title={home:'Dashboard',people:'Employees',materials:'Material',parties:'Party'};
const person=id=>data.people.find(p=>p.id===id);
const ledgerKey=r=>r.personId?'e:'+r.personId:!norm(r.contact)?'u:'+r.id:r.groupId?'c:'+r.groupId:'n:'+norm(r.contact);
const ledgerName=r=>r.personId?person(r.personId)?.name||'Unknown person':r.contact?.trim()||'No name';
const records=k=>k==='materials'?data.purchases:data.receivables;
const rowDate=(r,k)=>k==='people'?(r.date||((r.legacyMonth||'')+'-01')):r.date;
const asc=(rows,k)=>[...rows].sort((a,b)=>rowDate(a,k).localeCompare(rowDate(b,k)));
const newest=(rows,k)=>asc(rows,k).reverse();
const salaryRows=id=>Object.hasOwn(data.salaryEntries,id)?data.salaryEntries[id]:[];
const salaryDelta=r=>cents(r.amount)-cents(r.base)-cents(r.extras);
const materialDelta=r=>cents(r.paid)-cents(r.price);
const total=(rows,fn)=>rows.reduce((a,r)=>a+fn(r),0);
const rowDelta=(row,k)=>k==='people'?salaryDelta(row):k==='materials'?materialDelta(row):amountCents(row);
function running(rows,k){const m=new Map();let balance=0;for(const r of asc(rows,k)){balance+=rowDelta(r,k);m.set(r.id,balance)}return m}
function salaryDefault(p,rows){return newest(rows,'people').find(r=>r.base>0)?.base??(p.mode!=='custom'?p.salary:0)}
function groups(k){
 if(groupCacheSource!==data){groupCacheSource=data;groupCache.clear()}
 if(groupCache.has(k))return groupCache.get(k);
 const m=new Map();for(const r of records(k)){const key=ledgerKey(r);if(!m.has(key))m.set(key,{key,name:ledgerName(r),rows:[]});m.get(key).rows.push(r)}
 const result=[...m.values()].map(g=>({...g,rows:newest(g.rows,k)})).sort((a,b)=>b.rows[0].date.localeCompare(a.rows[0].date)||a.name.localeCompare(b.name));groupCache.set(k,result);return result;
}
function groupLabel(g,k){const matches=[...new Map([...groups(k),...groups(k==='materials'?'parties':'materials')].filter(x=>norm(x.name)===norm(g.name)).map(x=>[x.key,x])).keys()].sort();return (g.key.startsWith('e:')?'Linked employee':g.key.startsWith('u:')?'Unassigned':'Custom contact')+(matches.length>1?' · Record set '+(matches.indexOf(g.key)+1):'')}
const head=(t,sub='')=>'<div class="heading"><h1>'+esc(t)+'</h1>'+(sub?'<p class="muted">'+esc(sub)+'</p>':'')+'</div>';
const empty=t=>'<div class="empty">'+esc(t)+'</div>';
const metric=(label,value,cls='')=>'<div class="metric"><span>'+esc(label)+'</span><strong class="'+cls+'">'+esc(value)+'</strong></div>';
const field=(label,value,wide=false)=>'<div class="field'+(wide?' wide':'')+'"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
const note=t=>t?'<p class="note">'+esc(t)+'</p>':'';
const balance=(label,n,isSigned=true)=>'<div class="balance-line"><span>'+esc(label)+'</span><b class="'+(isSigned?tone(n):'')+'">'+esc(isSigned?signed(n):rupees(n))+'</b></div>';
function accountRow(key,name,meta,right,label,cls=''){return '<button class="account-row" data-group="'+esc(key)+'"><div><div class="name">'+esc(name)+'</div><div class="meta">'+esc(meta)+'</div></div><div class="right"><strong class="'+cls+'">'+esc(right)+'</strong><small>'+esc(label)+'</small></div><span class="arrow" aria-hidden="true">›</span></button>'}
function listRows(){
 const q=norm(query);
 if(tab==='people')return data.people.filter(p=>norm(p.name+' '+(p.job||'')).includes(q)).sort((a,b)=>b.joined.localeCompare(a.joined)).map(p=>{const rows=salaryRows(p.id),hasSalary=p.mode!=='custom'||rows.length>0,b=total(rows,salaryDelta);return accountRow(p.id,p.name,(p.job||'Employee')+' · '+count(rows.length)+(p.archived?' · Archived':''),hasSalary?signed(b):'Custom',hasSalary?'Pending':'',hasSalary?tone(b):'')});
 return groups(tab).filter(g=>norm(g.name+' '+g.rows.map(r=>[r.item,r.partyName,r.notes,r.moneyMethod,r.moneyDetails].join(' ')).join(' ')).includes(q)).map(g=>{
  const value=total(g.rows,r=>rowDelta(r,tab)),isMaterial=tab==='materials';
  return accountRow(g.key,g.name,groupLabel(g,tab)+' · '+count(g.rows.length)+' · '+date(g.rows[0].date),isMaterial?signed(value):g.rows.some(hasAmount)?rupees(value):'—',isMaterial?'Pending':'Total amount',isMaterial?tone(value):'');
 });
}
function listHTML(){const rows=listRows();return (rows.slice(0,limit).join('')||empty('No matching records.'))+(rows.length>limit?'<button class="more" data-more="list">Show '+Math.min(40,rows.length-limit)+' more</button>':'')}
const months=rows=>[...new Set(rows.map(r=>rowDate(r,tab).slice(0,7)).filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))].sort().reverse();
const monthLabel=m=>new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
function monthSelect(rows){return '<select id="monthFilter" aria-label="Filter by month"><option value="">All months</option>'+months(rows).map(m=>'<option value="'+esc(m)+'" '+(selectedMonth===m?'selected':'')+'>'+esc(monthLabel(m))+'</option>').join('')+'</select>'}
function detailSummary(rows,p){
 if(tab==='people')return '<div class="metrics">'+metric('Salary / total',rupees(total(rows,r=>cents(r.base)+cents(r.extras))))+metric('Payment',rupees(total(rows,r=>cents(r.amount))))+metric('Pending',signed(total(rows,salaryDelta)),tone(total(rows,salaryDelta)))+metric('Last salary',rupees(cents(salaryDefault(p,rows))))+'</div>';
 if(tab==='materials')return '<div class="metrics">'+metric('Total balance',rupees(total(rows,r=>cents(r.price))))+metric('Give',rupees(total(rows,r=>cents(r.paid))))+metric('Pending',signed(total(rows,materialDelta)),tone(total(rows,materialDelta)))+metric('Entries',String(rows.length))+'</div>';
 return '<div class="metrics">'+metric('Total amount',rupees(total(rows,amountCents)))+metric('Entries',String(rows.length))+'</div>';
}
function entry(r,bal){
 if(tab==='people'){
  const d=r.date?date(r.date):r.legacyMonth?monthLabel(r.legacyMonth):'No date';
  return '<article class="entry"><div class="entry-top"><b>'+esc(d)+'</b><span class="date">'+(r.base?'Salary & payment':'Payment')+'</span></div><div class="field-grid">'+field('Salary / total',rupees(cents(r.base)+cents(r.extras)))+field('Payment',rupees(cents(r.amount)))+'</div>'+balance('Running pending',bal)+'</article>';
 }
 if(tab==='materials'){
  return '<article class="entry"><div class="entry-top"><b>'+esc(r.item||'Material entry')+'</b><span class="date">'+esc(date(r.date))+'</span></div><div class="field-grid">'+field('Quantity',qty(r.quantity))+field('Rate',r.rate==null?'—':rupees(cents(r.rate)))+field('Total balance',rupees(cents(r.price)))+field('Give',rupees(cents(r.paid)))+'</div>'+balance('Running pending',bal)+note(r.notes)+'</article>';
 }
 const receiptList=r.payments||[];
 const receipts=receiptList.length?'<details class="receipt-history"><summary>Received payments · '+receiptList.length+'</summary>'+newest(receiptList,'parties').map(p=>'<div class="receipt"><b>'+esc(rupees(cents(p.amount)))+'</b> · '+esc(date(p.date))+' · '+esc(method(p.method))+note(p.details)+'</div>').join('')+'</details>':'';
 return '<article class="entry"><div class="entry-top"><div><b>'+esc(r.partyName||'—')+'</b><div class="method">'+esc(method(r.moneyMethod))+'</div></div><span class="date">'+esc(date(r.date))+'</span></div><div class="field-grid">'+field('Amount',hasAmount(r)?rupees(cents(r.amount)):'—')+field('UPI ID',r.moneyMethod==='upi'?r.moneyDetails||'—':'—')+'</div>'+balance('Running total amount',bal,false)+note(r.notes)+receipts+'</article>';
}
function detail(){
 let rows,p,g,name,sub;
 if(tab==='people'){p=person(selected);if(!p)return gone();rows=salaryRows(p.id);name=p.name;sub=(p.job||'Employee')+' · Joined '+date(p.joined)+(p.archived?' · Archived':'')}
 else{g=groups(tab).find(x=>x.key===selected);if(!g)return gone();rows=g.rows; // preserve original storage order for same-day balances below
  rows=records(tab).filter(r=>ledgerKey(r)===selected);name=g.name;sub=groupLabel(g,tab)}
 if(selectedMonth&&!months(rows).includes(selectedMonth))selectedMonth='';
 const totals=running(rows,tab),visible=newest(rows,tab).filter(r=>!selectedMonth||rowDate(r,tab).slice(0,7)===selectedMonth);
 return '<button id="back" class="back">‹ Back to '+title[tab]+'</button><div class="detail-head"><h1>'+esc(name)+'</h1><p class="muted">'+esc(sub)+'</p>'+note(p?.notes)+'</div><div class="section-bar"><h2>'+({people:'Payments',materials:'Material history',parties:'Party history'})[tab]+'</h2>'+(tab!=='parties'?'<button class="small-button" id="toggleTotals">'+(showTotals?'Hide totals':'Show totals')+'</button>':'')+'</div>'+((showTotals||tab==='parties')?detailSummary(rows,p):'')+'<div class="detail-bar"><span class="muted">'+count(visible.length)+'</span>'+monthSelect(rows)+'</div><div class="entry-list">'+(visible.slice(0,limit).map(r=>entry(r,totals.get(r.id))).join('')||empty('No entries in this period.'))+'</div>'+(visible.length>limit?'<button class="more" data-more="detail">Show '+Math.min(40,visible.length-limit)+' more</button>':'');
}
function gone(){selected=null;selectedMonth='';return empty('This account no longer has records. Select a section below.')}
function overview(){
 const salaries=total(data.people,p=>Math.min(0,total(salaryRows(p.id),salaryDelta)));
 const material=total(data.purchases,materialDelta);
 const due=total(data.receivables,r=>amountCents(r)-total(r.payments||[],p=>cents(p.amount)));
 return head('Dashboard','Your saved company records')+'<div class="metrics">'+metric('Active people',String(data.people.filter(p=>!p.archived).length))+metric('Salary pending',signed(salaries),tone(salaries))+metric('Material pending',signed(material),tone(material))+metric('Money to receive',rupees(due))+'</div><h2 class="section-title">Browse accounts</h2><div class="record-list">'+['people','materials','parties'].map(k=>'<button class="account-row" data-go="'+k+'"><div><div class="name">'+title[k]+'</div><div class="meta">'+(k==='people'?data.people.length:groups(k).length)+' accounts</div></div><div></div><span class="arrow">›</span></button>').join('')+'</div>';
}
function render(){
 document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-current',b.dataset.tab===tab?'page':'false')});
 if(!data){$('#content').innerHTML=empty('No V28 records published yet. Connect the laptop in Settings, publish saved records, then refresh.');return}
 if(selected!==null){$('#content').innerHTML=detail();return}
 if(tab==='home'){$('#content').innerHTML=overview();return}
 $('#content').innerHTML=head(title[tab],'Tap an account to see its history')+'<input class="search" id="search" type="search" placeholder="Search '+title[tab].toLowerCase()+'" aria-label="Search accounts" value="'+esc(query)+'"><div id="list" class="record-list">'+listHTML()+'</div>';
}
function validate(data){
 if(data?.mobileProjection!=='sorter-v28'||data.version!==1)throw Error('Older cloud copy. Publish from the V28 laptop first.');
 if(!Array.isArray(data.people)||!Array.isArray(data.purchases)||!Array.isArray(data.receivables)||!data.salaryEntries||typeof data.salaryEntries!=='object')throw Error('Unsupported workspace format.');
 for(const rows of Object.values(data.salaryEntries))if(!Array.isArray(rows))throw Error('Invalid salary history.');
 return data;
}
function setStatus(message,warning=false){$('#status').textContent=message;$('.connection').classList.toggle('warning',warning)}
async function refresh(){
 if(busy||!SorterCloud.user())return;
 busy=true;const epoch=sessionEpoch;$('#refresh').disabled=true;
 try{
  const row=await SorterCloud.load();if(epoch!==sessionEpoch)return;
  if(row){if(row.revision!==revision){const next=validate(row.data);data=next;revision=row.revision;render()}
   const stamp=data?.publishedAt?new Date(data.publishedAt):null;
   setStatus(stamp&&!isNaN(stamp.getTime())?'Laptop updated '+istDate.format(stamp)+' IST':'Records loaded · time unavailable');
  }else{data=null;revision=null;render();setStatus('No records published yet',true)}
 }catch(e){if(epoch!==sessionEpoch)return;if(e.authExpired){showLogin(e.message);return}setStatus('Not refreshed · '+(e.message||'Cloud unavailable')+(data?' · showing last loaded data':''),true);if(!data)$('#content').innerHTML=empty(e.message||'Unable to load records. Tap Refresh to retry.')}
 finally{if(epoch===sessionEpoch){busy=false;$('#refresh').disabled=false}}
}
function showLogin(message=''){
 sessionEpoch++;busy=false;$('#refresh').disabled=false;data=null;revision=null;groupCache.clear();groupCacheSource=null;tab='home';selected=null;query='';selectedMonth='';showTotals=false;limit=40;
 $('#content').innerHTML='';$('#account').textContent='';$('#workspace').hidden=true;$('#gate').hidden=false;$('#error').textContent=message;
}
async function openSession(user){
 sessionEpoch++;$('#account').textContent=user.email||'';$('#gate').hidden=true;$('#workspace').hidden=false;
 setStatus('Loading saved records…');$('#content').innerHTML=empty('Loading saved records…');await refresh();
}
$('#login').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;$('#error').textContent='Signing in…';
 try{const user=await SorterCloud.login(f.elements.email.value.trim(),f.elements.password.value,true);f.elements.password.value='';await openSession(user)}catch(err){$('#error').textContent=err.message||'Sign-in failed'}finally{b.disabled=false}
});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const target=b.dataset.tab||b.dataset.go;
 if(target){tab=target;selected=null;query='';selectedMonth='';showTotals=false;limit=40;render();window.scrollTo(0,0)}
 else if(b.dataset.group!==undefined){selected=b.dataset.group;selectedMonth='';showTotals=false;limit=40;render();window.scrollTo(0,0)}
 else if(b.id==='back'){selected=null;selectedMonth='';limit=40;render();window.scrollTo(0,0)}
 else if(b.id==='toggleTotals'){showTotals=!showTotals;render()}
 else if(b.dataset.more){limit+=40;if(b.dataset.more==='list')$('#list').innerHTML=listHTML();else render()}
});
document.addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;limit=40;$('#list').innerHTML=listHTML()}});
document.addEventListener('change',e=>{if(e.target.id==='monthFilter'){selectedMonth=e.target.value;limit=40;render()}});
$('#refresh').onclick=refresh;$('#signout').onclick=()=>{
 // Clear the local session immediately; server logout is best-effort and scoped to this device.
 const logout=SorterCloud.signout(true);showLogin();logout.catch(()=>{});
};
window.addEventListener('storage',e=>{
 if(e.key!==SorterCloud.sessionKey)return;
 if(!e.newValue){SorterCloud.signout();showLogin();return}
 try{const next=JSON.parse(e.newValue);if(next.user?.id!==SorterCloud.user()?.id)location.reload()}catch{}
});
const remembered=SorterCloud.restore();if(remembered)openSession(remembered);
setInterval(()=>{if(SorterCloud.user()&&!document.hidden)refresh()},20000);
window.addEventListener('online',refresh);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
