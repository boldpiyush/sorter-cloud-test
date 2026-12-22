'use strict';
const $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const indiaDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
const today=(now=new Date())=>{const parts=Object.fromEntries(indiaDate.formatToParts(now).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}`};
// Calendar dates are civil dates, not local or UTC instants. UTC arithmetic avoids DST shifts.
const civil=d=>new Date(d+'T00:00:00Z');
const civilKey=d=>d.toISOString().slice(0,10);
const monthEnd=m=>{let d=civil(m+'-01');d.setUTCMonth(d.getUTCMonth()+1,0);return civilKey(d)};
let lastIndiaDay=today();
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n||0);
const dateLabel=d=>d?d.split('-').reverse().join('/'):'—';
// The native date input's visible format follows the browser's locale. Keep the
// visible editor in DD/MM/YYYY, and store validated ISO civil dates internally.
function parseDateInput(value){
 const raw=String(value??'').trim();
 if(civilValid(raw))return raw;
 const m=raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)||raw.match(/^(\d{2})(\d{2})(\d{4})$/);
 if(!m)return '';
 const iso=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
 return civilValid(iso)?iso:'';
}
function dateEditor(n,v,extra=''){
 const iso=parseDateInput(v),display=iso?dateLabel(iso):String(v??'');
 return `<div class="date-field"><input name="${esc(n)}" type="text" data-date inputmode="numeric" maxlength="10" autocomplete="off" placeholder="DD/MM/YYYY" title="DD/MM/YYYY" value="${esc(display)}" ${extra}><button type="button" class="calendar-button" data-action="open-date-picker" aria-label="Choose date from calendar" title="Open calendar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="15" rx="1"/><path d="M8 3v6M16 3v6M4 11h16"/></svg></button><input type="date" data-date-native class="date-native-picker" tabindex="-1" aria-hidden="true" value="${esc(iso)}"></div>`;
}
function validateDateField(el,normalize=false){
 const raw=el.value.trim(),iso=parseDateInput(raw);
 el.setCustomValidity(el.disabled||iso||!el.required&&!raw?'':'Enter a valid date in DD/MM/YYYY format.');
 if(iso&&normalize)el.value=dateLabel(iso);
 const picker=el.closest?.('.date-field')?.querySelector('[data-date-native]');
 if(picker&&picker.value!==iso)picker.value=iso;
 return !!iso||!el.required&&!raw;
}
function openDatePicker(button){
 const wrap=button.closest('.date-field'),picker=wrap?.querySelector('[data-date-native]'),visible=wrap?.querySelector('[data-date]');
 if(!picker||!visible)return;
 picker.value=parseDateInput(visible.value);
 try{if(typeof picker.showPicker==='function'){picker.showPicker();return}}catch{}
 // On browsers without showPicker, expose the native clickable picker target;
 // manual DD/MM/YYYY entry always remains available.
 picker.classList.add('date-native-fallback');picker.focus();picker.click();
}
function onDateEditorEvent(e){
 const t=e.target;
 if(t.matches?.('[data-date-native]')){
  const visible=t.closest('.date-field')?.querySelector('[data-date]');
  if(visible){visible.value=civilValid(t.value)?dateLabel(t.value):'';validateDateField(visible);visible.dispatchEvent(new Event('input',{bubbles:true}));}
 }else if(t.matches?.('[data-date]'))validateDateField(t,e.type==='change'||/^\d{8}$/.test(t.value.trim()));
}

const ungroup=v=>typeof v==='string'?v.replace(/,/g,'').trim():v;
const numericValue=v=>Number(ungroup(v));
function formatIndianInput(value){
 if(value===null||value===undefined||value==='')return '';
 let raw=String(ungroup(value));
 // Expand scientific notation on stored numeric quantities, without rounding them.
 if(typeof value==='number'&&/[eE]/.test(raw)){
  const parts=raw.match(/^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/);
  if(parts){const [,sign,whole,frac='',exponent]=parts,digits=whole+frac,pos=whole.length+Number(exponent);
   raw=sign+(pos<=0?'0.'+'0'.repeat(-pos)+digits:pos>=digits.length?digits+'0'.repeat(pos-digits.length):digits.slice(0,pos)+'.'+digits.slice(pos));}
 }
 if(!/^[+-]?\d*(?:\.\d*)?$/.test(raw))return String(value);
 const sign=/^[+-]/.test(raw)?raw[0]:'',body=sign?raw.slice(1):raw,dot=body.indexOf('.'),whole=dot<0?body:body.slice(0,dot),fraction=dot<0?'':body.slice(dot);
 const grouped=whole.length>3?whole.slice(0,-3).replace(/\B(?=(\d{2})+(?!\d))/g,',')+','+whole.slice(-3):whole;
 return sign+grouped+fraction;
}
function validateNumberField(el){
 if(el.disabled||el.readOnly){el.setCustomValidity('');return true}
 const raw=ungroup(el.value),get=k=>el.getAttribute?.(k),n=numericValue(raw),min=get('min'),max=get('max'),step=get('step');
 let error='';
 if(raw===''){if(el.required)error='Enter an amount.'}
 else if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)||!Number.isFinite(n))error='Enter a valid number.';
 else if(min!==null&&min!==undefined&&n<Number(min))error='Enter a number of at least '+formatIndianInput(min)+'.';
 else if(max!==null&&max!==undefined&&n>Number(max))error='Enter a number no greater than '+formatIndianInput(max)+'.';
 else if(step==='0.01'&&((raw.split('.')[1]||'').replace(/0+$/,'').length>2))error='Use up to two decimal places.';
 el.setCustomValidity(error);return !error;
}
function formatNumberField(el){
 const before=el.value,caret=el.selectionStart,after=formatIndianInput(before);
 if(before!==after){
  const logical=caret===null||caret===undefined?null:String(ungroup(before.slice(0,caret))).length;
  el.value=after;
  if(logical!==null&&el.setSelectionRange){let pos=0,seen=0;while(pos<after.length&&seen<logical){if(after[pos]!==',')seen++;pos++}el.setSelectionRange(pos,pos)}
 }
 validateNumberField(el);
}
// Show zero defaults as empty in money fields where blank has the same meaning.
const zeroBlankFields=new Set(['total','advance','pending','base','payment','give']);
function numberEditorValue(n,value){
 return zeroBlankFields.has(n)&&value!==null&&value!==undefined&&numericValue(value)===0?'':formatIndianInput(value);
}
function setNumberField(el,value){el.value=numberEditorValue(el.name,el.name==='pending'&&numericValue(value)>0?'+'+ungroup(value):value);validateNumberField(el)}
const amt=n=>Math.round((numericValue(n)||0)*100)/100;
const fresh=()=>({version:1,people:[],purchases:[],attendance:{},payroll:{},salaryEntries:{},receivables:[]});
let state=fresh(),db,route='dashboard',day=today(),month=today().slice(0,7),year=today().slice(0,4),period='month',search='',expanded=new Set(),selectedPerson=null,toastTimer,writeQueue=Promise.resolve(),writing=false;
const pages={dashboard:'Dashboard',employees:'Employees',material:'Material',receivables:'Party'};
const icons={save:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 3h13l4 4v14H3V3z"/><path d="M7 3v7h10V3M7 21v-7h10v7"/></svg>',plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3v18M3 12h18"/></svg>'};
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3200)}
function openDB(){return new Promise((res,rej)=>{let r=indexedDB.open('sorter-local-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('workspace');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function read(){return new Promise((res,rej)=>{let r=db.transaction('workspace').objectStore('workspace').get('main');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function readWorkspaceMeta(key){return new Promise((res,rej)=>{let r=db.transaction('workspace').objectStore('workspace').get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function writeWorkspaceMeta(key,value){writeQueue=writeQueue.catch(()=>{}).then(()=>new Promise((res,rej)=>{let tx=db.transaction('workspace','readwrite');tx.objectStore('workspace').put(value,key);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)}));return writeQueue}
function persist(options={}){const snapshot=structuredClone(state);$('#saveStatus').textContent='Saving locally…';writeQueue=writeQueue.catch(()=>{}).then(()=>new Promise((res,rej)=>{let tx=db.transaction('workspace','readwrite'),store=tx.objectStore('workspace');store.put(snapshot,'main');if(Object.hasOwn(options,'cloudCheckpoint'))store.put(options.cloudCheckpoint,'cloudCheckpoint');store.put(options.importIntent||null,'importIntent');if(options.safetyCopy)store.put(options.safetyCopy,'preCloudRestore');tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)}));return writeQueue.then(()=>{$('#saveStatus').textContent='✓ Saved on this laptop';if(!options.skipCloud)try{window.SorterDesktopCloud?.afterCommit()}catch(err){console.warn('Cloud publication scheduling failed',err)}}).catch(e=>{$('#saveStatus').textContent='⚠ Save failed — export a backup now';toast('Local save failed. Export a backup.');throw e})}

function changed(){render();return persist().catch(()=>{})}
const person=id=>state.people.find(p=>p.id===id);
const name=id=>person(id)?.name||'Unknown person';
const salaried=p=>p.mode!=='custom';
const active=p=>!p.archived;
const payrollKey=(id,m)=>id+'|'+m;
function eligible(p,m){return (!p.joined||p.joined.slice(0,7)<=m)&&(!p.archivedDate||p.archivedDate.slice(0,7)>=m)}
function pay(p,m){return state.payroll[payrollKey(p.id,m)]||{base:salaried(p)&&eligible(p,m)?p.salary:0,extras:0,paid:0,notes:''}}
function payDue(r){return amt(r.paid-r.base-r.extras)}
// V23: one explicitly recorded salary charge and payment per dated row.
const salaryDate=r=>r.date||r.legacyMonth+'-01';
const salaryChronological=list=>[...list].sort((a,b)=>salaryDate(a).localeCompare(salaryDate(b)));
const salaryDelta=r=>cents(r.amount)-cents(r.base)-cents(r.extras);
function salaryRows(id,workspace=state){
 if(workspace.salaryEntries&&Object.hasOwn(workspace.salaryEntries,id))return workspace.salaryEntries[id];
 // Migrate only the explicit saved historical amounts. Charge each legacy month once.
 const result=[];
 for(const [key,r] of Object.entries(workspace.payroll).filter(([k])=>k.startsWith(id+'|')).sort(([a],[b])=>a.localeCompare(b))){
  const m=key.split('|')[1],h=paymentData(r);
  const rows=h.paymentEntries.map(x=>({id:'legacy_'+m+'_'+x.id,date:x.date,base:0,extras:0,amount:x.amount,legacyMonth:m}));
  if(h.openingPaid>0||!rows.length){
   if(h.openingPaid>0||r.base||r.extras)rows.unshift({id:'legacy_'+m+'_opening',date:r.openingDate||'',base:r.base,extras:r.extras,amount:h.openingPaid,legacyMonth:m});
  }else{
   const first=salaryChronological(rows)[0];first.base=r.base;first.extras=r.extras;
  }
  result.push(...rows);
 }
 return result;
}
function saveSalaryRows(id,rows){
 if(!state.salaryEntries)state.salaryEntries={};
 Object.defineProperty(state.salaryEntries,id,{value:rows,writable:true,enumerable:true,configurable:true});
}
function salaryTotals(list){
 let salary=0,extras=0,payment=0;
 for(const r of list){salary+=cents(r.base);extras+=cents(r.extras);payment+=cents(r.amount)}
 return {base:salary/100,extras:extras/100,paid:payment/100,pending:(payment-salary-extras)/100};
}
function salaryDefault(p,rows=salaryRows(p.id)){
 const last=salaryChronological(rows).reverse().find(r=>r.base>0);
 return last?.base??(salaried(p)?p.salary:0);
}
function salaryRunningBalances(list){
 const result=new Map();let balance=0;
 for(const row of salaryChronological(list)){balance+=salaryDelta(row);result.set(row.id,balance)}
 return result;
}
function salaryPriorBalance(list,id,date){
 const i=id?list.findIndex(r=>r.id===id):list.length;
 return list.reduce((sum,r,j)=>r.id!==id&&(salaryDate(r)<date||salaryDate(r)===date&&j<i)?sum+salaryDelta(r):sum,0);
}
const pencil='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20z"/></svg>';
const validPhoto=v=>typeof v==='string'&&v.length<=1500000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
function personCell(p){return `<div class="person"><div><div class="person-name"><b>${esc(p.name)}</b></div>${p.archived?'<div style="margin-top:5px"><span class="pill">Archived</span></div>':''}</div></div>`}
function header(title,sub,add=''){return `<div class="pagehead"><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="tools">${add?`<button class="iconbtn" data-action="${add}" aria-label="Add person" title="Add person">${icons.plus}</button>`:''}</div></div>`}
function empty(t,desc,action,label){return `<div class="empty"><h2>${t}</h2><p>${desc}</p>${action?`<button class="primary" data-action="${action}">${label}</button>`:''}</div>`}
function metric(label,value,detail=''){return `<div class="metric"><div class="label">${label}</div><div class="value">${value}</div><small>${detail}</small></div>`}
function table(headers,rows){return `<div class="tablewrap"><table class="records"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`}
function dashboard(){
 const people=state.people.filter(active),salary=state.people.map(p=>salaryTotals(salaryRows(p.id))),materialBalance=materialTotals(state.purchases).pending;
 return header('Dashboard',dateLabel(today()))+`<div class="body"><div class="cards dashboard-cards">${metric('Active people',people.length,'Employee and custom records')}${metric('Salary pending',materialBalanceText(cents(salary.reduce((a,r)=>a+Math.min(0,r.pending),0))),'Outstanding across employees')}${metric('Money to receive',money(receivableTotals(state.receivables).due),'Owed to the company')}${metric('Material pending',materialBalanceText(cents(materialBalance)),materialBalance>0?'Excess given':'Give − Total balance')}</div><div class="split dashboard-panels"><div class="panel"><h2>Employees</h2><p class="muted">Manage employee balances, advances and payments.</p><button class="primary" data-nav="employees">Open employee board</button></div><div class="panel"><h2>Material</h2><p class="muted">Track quantity, rate, total balance and money given.</p><button data-nav="material">Open material ledger</button></div><div class="panel"><h2>Party</h2><p class="muted">Track party balances and payment methods.</p><button data-nav="receivables">Open Party ledger</button></div></div></div>`;
}
function salarySummary(p,rows){const balance=salaryTotals(rows).pending;return `<span class="dot ${balance>=0?'green':'amber'}"></span>${money(salaryDefault(p,rows))}<div class="salary-summary">Pending ${materialBalanceText(cents(balance))}</div>`}
function deleteButton(action,id,label="Delete"){return `<button type="button" class="mini danger delete-action" data-action="${action}" data-id="${id}">${label}</button>`}
function employees(){
 const list=state.people.filter(p=>[p.name,p.job||''].some(v=>v.toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>a.joined.localeCompare(b.joined)).reverse();
 const rows=list.map(p=>{
  const r=salaryRows(p.id),hasSalary=salaried(p)||r.length>0,hasLedgerHistory=state.purchases.some(x=>x.personId===p.id)||state.receivables.some(x=>x.personId===p.id);
  return `<tr><td class="nowrap">${dateLabel(p.joined)}</td><td class="namecell">${personCell(p)}</td><td>${esc(p.job||'—')}</td><td><div data-salary-summary="${p.id}">${hasSalary?salarySummary(p,r):'Custom'}</div></td><td class="notes-cell"><textarea class="employee-note" data-note-id="${p.id}" aria-label="Notes for ${esc(p.name)}" rows="1" placeholder="Write something here…">${esc(p.notes)}</textarea></td><td><div class="inline employee-actions"><button type="button" class="mini" data-action="salary-sheet" data-id="${p.id}">Payments</button>${hasLedgerHistory?`<button type="button" class="mini" data-action="employee-history" data-id="${p.id}">History</button>`:''}<button type="button" class="mini" data-action="edit-person" data-id="${p.id}">Edit</button>${deleteButton('employee-delete-menu',p.id)}</div></td></tr>`;
 }).join('');
 return header('Employees Data','All dates','add-person')+`<div class="body"><div class="filters"><input class="search" id="search" placeholder="Search name or job title" value="${esc(search)}" aria-label="Search employees"></div>${list.length?table(['Date joined','Name','Job title','Salary','Notes','Action'],rows):empty(search?'No matching people':'No people added yet',search?'Try another name or job title.':'Add a worker, co-worker or any custom person.','add-person','+ Add person')}</div>`;
}


// Receivables track money owed TO the company, never netted against payroll or purchases.
const MAX_CENTS=100000000000000;
const cents=n=>Math.round(numericValue(n)*100);
const validCash=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&cents(n)<=MAX_CENTS&&Math.abs(n-cents(n)/100)<1e-7;
const civilValid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(civil(d).getTime())&&civilKey(civil(d))===d;
const receiptCents=r=>r.payments.reduce((sum,p)=>sum+cents(p.amount),0);
const hasPartyAmount=r=>typeof r.amount==='number'&&Number.isFinite(r.amount)&&r.amount>0;
const remainingCents=r=>hasPartyAmount(r)?cents(r.amount)-receiptCents(r):null;
const debtorName=r=>r.personId?name(r.personId):r.contact;
const partyPayerName=r=>String(r?.partyName||'').trim();
function receivableTotals(list){let a=0,b=0;for(const r of list){if(hasPartyAmount(r)){a+=cents(r.amount);b+=receiptCents(r)}}return {total:a/100,received:b/100,due:(a-b)/100}}
const partyAmountCents=r=>hasPartyAmount(r)?cents(r.amount):0;
function partyRunningTotals(records){
 const totals=new Map();let total=0;
 for(const row of chronological(records)){total+=partyAmountCents(row);totals.set(row.id,total)}
 return totals;
}
function partyDraftTotal(d,date,amount){
 const records=ledgerRecords('receivables').filter(r=>ledgerKey(r)===sheet.key);
 const index=d.recordId?records.findIndex(r=>r.id===d.recordId):records.length;
 return cents(amount)+records.reduce((sum,r,i)=>r.id!==d.recordId&&(r.date<date||r.date===date&&i<index)?sum+partyAmountCents(r):sum,0);
}
function lastPartyUpiId(key){
 if(!key)return '';
 // Account-local, latest saved nonblank ID; don't borrow IDs from other accounts.
 const row=[...ledgerRecords('receivables')].reverse().find(r=>ledgerKey(r)===key&&r.moneyMethod==='upi'&&String(r.moneyDetails||'').trim());
 return row?String(row.moneyDetails).trim():'';
}
// Material ledger: Quantity × Rate is cost; Give is money paid.
const MAX_QTY=10000000;
const validQty=n=>n===undefined||n===null||(typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=MAX_QTY);
const qtyValue=v=>v===''||v===null||v===undefined?null:numericValue(v);
const qtyFormat=n=>n===null||n===undefined?'—':new Intl.NumberFormat('en-IN',{maximumFractionDigits:12,useGrouping:true}).format(n);
const quantityTotal=r=>r.qty1==null||r.qty2==null?null:r.qty1*r.qty2;
// A positive balance is excess money given; a negative balance is money still owed.
const materialPendingCents=r=>cents(r.paid)-cents(r.price);
const signedMaterialMoney=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2,signDisplay:'exceptZero'}).format(n||0);
const materialBalanceClass=balance=>balance>0?'positive':balance<0?'negative':'muted';
const materialBalanceText=balance=>'<b class="'+materialBalanceClass(balance)+'">'+signedMaterialMoney(balance/100)+'</b>';
// Ascending civil date, then original insertion order for equal dates.
const chronological=list=>[...list].sort((a,b)=>a.date.localeCompare(b.date));
const newestFirst=list=>chronological(list).reverse();
function materialRunningBalances(list){
 const balances=new Map();let balance=0;
 for(const r of chronological(list)){balance+=materialPendingCents(r);balances.set(r.id,balance)}
 return balances;
}
function materialDraftBalance(d,date,delta){
 // An unsaved row previews only saved transactions preceding its selected date.
 // Editing a row subtracts the original transaction and keeps its insertion position on ties.
 const records=ledgerRecords('material').filter(r=>ledgerKey(r)===sheet.key);
 const index=d.recordId?records.findIndex(r=>r.id===d.recordId):records.length;
 return delta+records.reduce((sum,r,i)=>r.id!==d.recordId&&(r.date<date||r.date===date&&i<index)?sum+materialPendingCents(r):sum,0);
}
const materialPartyName=r=>r.personId?name(r.personId):(r.contact||'');
function materialTotals(list){
 let debit=0,credit=0;
 for(const r of list){debit+=cents(r.price);credit+=cents(r.paid)}
 return {debit:debit/100,credit:credit/100,pending:(credit-debit)/100};
}
function materialStatus(balance){
 return `<span class="receivable-status material-balance-status ${balance<0?'pending':'paid'}">${balance<0?'Pending':balance>0?'Excess given':'✓ Fully paid'}</span>`;
}
// Stable identities: employees use IDs; old custom contacts use normalized names;
// new custom contacts get their own IDs, including distinct people with the same name.
const ledgerRecords=kind=>kind==='material'?state.purchases:state.receivables;
const ledgerTitle=kind=>kind==='material'?'Material':'Party';
const normalizedContact=v=>String(v||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-IN');
function ledgerKey(r){
 if(r.personId)return 'e:'+r.personId;
 if(!normalizedContact(r.contact))return 'u:'+r.id;
 return r.groupId?'c:'+r.groupId:'n:'+normalizedContact(r.contact);
}
const recordName=r=>r.personId?name(r.personId):(r.contact||'').trim()||'No name';
const recordDateOrder=(a,b)=>b.date.localeCompare(a.date);
function buildLedgerGroups(records){
 const groups=new Map();
 for(const r of records){
  const key=ledgerKey(r);
  if(!groups.has(key))groups.set(key,{key,name:recordName(r),personId:r.personId||'',contact:r.contact||'',groupId:r.groupId||'',records:[]});
  groups.get(key).records.push(r);
 }
 const list=[...groups.values()];
 for(const g of list){g.records=newestFirst(g.records);g.latest=g.records[0].date;g.first=g.records.at(-1).date;}
 list.sort((a,b)=>b.latest.localeCompare(a.latest)||a.name.localeCompare(b.name));
 const sameNames=new Map();
 for(const g of [...list].sort((a,b)=>a.first.localeCompare(b.first)||a.key.localeCompare(b.key))){
  const n=normalizedContact(g.name);
  if(!sameNames.has(n))sameNames.set(n,[]);
  sameNames.get(n).push(g);
 }
 for(const g of list){
  const same=sameNames.get(normalizedContact(g.name));
  const p=g.personId&&person(g.personId);
  g.detail=p?'Linked employee'+(p.archived?' · Archived':''):g.key.startsWith('u:')?'Unassigned record':'Custom contact';
  if(same.length>1)g.detail+=' · Record set '+(same.indexOf(g)+1);
 }
 return list;
}
// Custom IDs (and older normalized names) can be continued from either ledger.
function contactSets(){return buildLedgerGroups([...state.purchases,...state.receivables])}
function ledgerGroups(kind){
 const labels=new Map(contactSets().map(g=>[g.key,g.detail]));
 return buildLedgerGroups(ledgerRecords(kind)).map(g=>({...g,detail:labels.get(g.key)||g.detail}));
}
const ledgerGroup=(kind,key)=>ledgerGroups(kind).find(g=>g.key===key);
const contactSet=key=>contactSets().find(g=>g.key===key);
const entryCount=n=>n+' '+(n===1?'entry':'entries');
function ledgerMatches(kind,r,q){
 const fields=kind==='material'?[recordName(r),r.item,r.notes]:[recordName(r),partyPayerName(r),r.notes,partyMethodLabel(r.moneyMethod),r.moneyDetails,...r.payments.flatMap(p=>[partyMethodLabel(p.method),p.details])];
 return fields.some(v=>String(v||'').toLowerCase().includes(q));
}
function matchingLedgerGroups(kind,q){return ledgerGroups(kind).filter(g=>g.records.some(r=>ledgerMatches(kind,r,q)))}
function groupButton(action,kind,key,label,cls='mini'){return '<button type="button" class="'+cls+'" data-action="'+action+'" data-kind="'+kind+'" data-key="'+esc(key)+'">'+label+'</button>'}
function groupNameCell(kind,g){return '<button type="button" class="group-name" data-action="ledger-history" data-kind="'+kind+'" data-key="'+esc(g.key)+'"><b>'+esc(g.name)+'</b><span>'+esc(g.detail)+'</span></button>'}
function groupActions(kind,g){return '<div class="inline group-actions">'+groupButton('ledger-history',kind,g.key,'View history')+(g.key.startsWith('u:')?'':groupButton('continue-ledger',kind,g.key,'+ Add entry','primary mini'))+'</div>'}
function readLockedIdentity(kind,old,key,rawName){
 if(old)return {personId:old.personId,contact:old.contact||'',groupId:old.groupId};
 if(key){
  if(key.startsWith('e:')){const id=key.slice(2);if(!person(id))throw Error('Employee not found.');return {personId:id,contact:'',groupId:undefined}}
  const group=ledgerGroup(kind,key)||contactSet(key);
  if(!group||group.key.startsWith('u:'))throw Error('Account not found.');
  return {personId:'',contact:group.contact,groupId:group.groupId||undefined};
 }
 const contact=String(rawName||'').trim();
 if(!contact||contact.length>100)throw Error('Enter an account name.');
 if(ledgerGroups(kind).some(g=>normalizedContact(g.name)===normalizedContact(contact))&&!confirm('An account with this name already exists. Create a separate account? To continue the existing account, cancel and open its row from the list.'))throw Error('Open the existing account to continue.');
 return {personId:'',contact,groupId:uid()};
}
function continuableGroups(kind){return ledgerGroups(kind).filter(g=>g.records.length&&!g.key.startsWith('u:'))}
function chooseLedgerEntry(kind){openLedgerSheet(kind,'',true)}
function groupPickerRows(kind,groups){
 const counts=new Map(ledgerGroups(kind).map(g=>[g.key,g.records.length]));
 return groups.length?groups.map(g=>'<div class="group-picker-row"><div><b>'+esc(g.name)+'</b><small>'+esc(g.detail)+' · '+entryCount(counts.get(g.key)||0)+' in '+ledgerTitle(kind)+'</small></div>'+groupButton('continue-ledger',kind,g.key,'Continue','mini')+'</div>').join(''):'<p class="muted">No matching people.</p>';
}
function materialHistoryRows(list){
 const balances=new Map();
 for(const g of ledgerGroups('material'))for(const [id,balance] of materialRunningBalances(g.records.slice().reverse()))balances.set(id,balance);
 return list.map(r=>`<tr><td class="nowrap">${dateLabel(r.date)}</td><td><b>${esc(r.item)}</b>${r.notes?'<div class="muted history-notes">'+esc(r.notes)+'</div>':''}</td><td class="nowrap number-cell">${qtyFormat(quantityTotal(r))}</td><td class="nowrap number-cell">${money(r.price)}</td><td class="nowrap number-cell">${money(r.paid)}</td><td class="nowrap">${materialBalanceText(balances.get(r.id)??materialPendingCents(r))}${materialStatus(balances.get(r.id)??materialPendingCents(r))}</td><td><div class="inline material-actions"><button class="mini" data-action="edit-material" data-id="${r.id}">Edit</button>${deleteButton('delete-material',r.id)}</div></td></tr>`).join('');
}
function partyHistoryRows(list){
 const totals=new Map();
 for(const g of ledgerGroups('receivables'))for(const [id,total] of partyRunningTotals(g.records.slice().reverse()))totals.set(id,total);
 return list.map(r=>`<tr><td class="nowrap">${dateLabel(r.date)}</td><td><b>${esc(partyPayerName(r)||'—')}</b>${r.notes?'<div class="muted history-notes">'+esc(r.notes)+'</div>':''}</td><td>${esc(partyMethodLabel(r.moneyMethod)||'—')}</td><td>${esc(r.moneyMethod==='upi'?r.moneyDetails||'—':'—')}</td><td class="nowrap">${hasPartyAmount(r)?money(r.amount):'—'}</td><td class="nowrap"><b>${money((totals.get(r.id)??partyAmountCents(r))/100)}</b></td><td><div class="inline receivable-actions"><button class="mini" data-action="edit-receivable" data-id="${r.id}">Edit</button>${hasPartyAmount(r)?`<button class="mini" data-action="receivable-history" data-id="${r.id}">Payments</button>`:''}${deleteButton('delete-receivable',r.id)}</div></td></tr>`).join('');
}
function showLedgerHistory(kind,key){openLedgerSheet(kind,key)}
function employeeHistory(id){
 if(!person(id))return;
 const key='e:'+id;
 if(ledgerGroup('material',key))showLedgerHistory('material',key);
 else if(ledgerGroup('receivables',key))showLedgerHistory('receivables',key);
}

let showMaterialTotals=false;
function toggleMaterialTotals(button){
 showMaterialTotals=!showMaterialTotals;
 const cards=$('#materialTotals');if(cards)cards.hidden=!showMaterialTotals;
 button.textContent=showMaterialTotals?'Hide totals':'Show totals';
 button.setAttribute('aria-expanded',String(showMaterialTotals));
}
function material(){
 const t=materialTotals(state.purchases),list=matchingLedgerGroups('material',search.toLowerCase());
 const rows=list.map(g=>{
  const a=materialTotals(g.records);
  return `<tr><td class="nowrap">${dateLabel(g.latest)}</td><td>${groupNameCell('material',g)}</td><td class="nowrap"><b>${entryCount(g.records.length)}</b></td><td class="nowrap number-cell">${money(a.debit)}</td><td class="nowrap number-cell">${money(a.credit)}</td><td class="nowrap">${materialBalanceText(cents(a.pending))}</td><td>${groupActions('material',g)}</td></tr>`;
 }).join('');
 return `<div class="pagehead"><div><h1>Material</h1><div class="sub">Material ledger</div></div><div class="material-page-actions"><button type="button" class="mini material-totals-toggle" data-action="toggle-material-totals" aria-controls="materialTotals" aria-expanded="${showMaterialTotals}">${showMaterialTotals?'Hide totals':'Show totals'}</button><button class="primary" data-action="add-material">+ Add material</button></div></div><div class="body"><div id="materialTotals" class="cards material-cards" ${showMaterialTotals?'':'hidden'}>${metric('Total balance',money(t.debit))}${metric('Total give',money(t.credit))}${metric('Pending balance',materialBalanceText(cents(t.pending)),t.pending>0?'Excess given':'Give − Total balance')}</div><div class="filters"><input class="search" id="search" placeholder="Search name or material" value="${esc(search)}" aria-label="Search name or material"></div>${list.length?table(['Latest date','Name','Transactions','Total balance','Give','Pending','Action'],rows):empty(search?'No matching material':'No material records',search?'Try another name or material.':'Add your first material record.','add-material','+ Add material')}</div>`;
}
// Legacy quantities were factors, not prices. Preserve their recorded cost and payments.
const isRateRecord=r=>!!r&&Object.hasOwn(r,'rate');
function materialQuantity(r){return isRateRecord(r)?r.qty1??null:quantityTotal(r)??r.qty1??r.qty2??null}
function materialCalculatedTotal(quantity,rate){
 if(!validQty(quantity)||rate!==null&&!validCash(rate))return null;
 if(quantity===null||rate===null)return 0;
 const total=amt(quantity*rate);
 return validCash(total)?total:null;
}
function materialEffectiveTotal(raw,quantity,rate,old){
 // A typed total always wins. An empty total uses the multiplication, or
 // zero when either factor is absent. An old caller without a total field
 // can still preserve a pre-rate legacy cost.
 const calculated=materialCalculatedTotal(quantity,rate);
 if(raw===undefined&&old&&!isRateRecord(old)&&rate===null&&quantity===materialQuantity(old))return old.price;
 if(raw==null||String(ungroup(raw)).trim()==='')return calculated;
 const amount=numericValue(raw);
 return validCash(amount)?amount:null;
}
function materialEntryAmounts(values,old){
 const quantity=qtyValue(values.qty1),rate=qtyValue(values.rate),give=values.give===''||values.give==null?0:numericValue(values.give);
 const legacyUnchanged=!!old&&!isRateRecord(old)&&rate===null&&quantity===materialQuantity(old);
 if((!validQty(quantity)&&!legacyUnchanged)||rate!==null&&!validCash(rate)||!validCash(give))throw Error('Enter a valid quantity, rate and Give amount.');
 const total=materialEffectiveTotal(values.totalBalance,quantity,rate,old);
 if(total===null||!validCash(total))throw Error('Enter a valid Total balance.');
 const calculated=materialCalculatedTotal(quantity,rate);
 const manual=total!==calculated||values.manualTotal===true&&String(ungroup(values.totalBalance??'')).trim()!=='';
 if(legacyUnchanged)return {qty1:old.qty1,qty2:old.qty2,price:total,paid:give,manualTotal:manual};
 const next={qty1:quantity,qty2:null,rate,price:total,paid:give,manualTotal:manual};
 if(old&&!isRateRecord(old))next.legacyMaterial={qty1:old.qty1??null,qty2:old.qty2??null,price:old.price,paid:old.paid};
 return next;
}
function syncMaterialDraftTotal(row,d,changedField){
 const field=n=>row.querySelector('[name="'+n+'"]'),qty=field('qty1'),rate=field('rate'),total=field('totalBalance');
 const quantity=qtyValue(qty.value),rateValue=qtyValue(rate.value);
 const signature=String(ungroup(qty.value))+'|'+String(ungroup(rate.value));
 const factorsChanged=d.factorSignature!==undefined&&d.factorSignature!==signature;
 d.factorSignature=signature;
 // Manually editing Total balance overrides the automatic product. Changing a
 // factor recalculates when both factors are filled; incomplete factors do not
 // erase a manual amount. Clearing an automatic factor clears its auto amount.
 if(changedField==='totalBalance')d.values.manualTotal=true;
 else if(factorsChanged||changedField==='qty1'||changedField==='rate'){
  const product=materialCalculatedTotal(quantity,rateValue);
  if(quantity!==null&&rateValue!==null&&product!==null){
   setNumberField(total,product===0?'':product);d.values.manualTotal=false;
  }else if(!d.values.manualTotal){setNumberField(total,'');}
 }
 const old=ledgerRecords('material').find(r=>r.id===d.recordId);
 return materialEffectiveTotal(total.value,quantity,rateValue,old);
}
function deleteMaterial(id){
 const r=state.purchases.find(x=>x.id===id);if(!r)return;
 if(!confirm(`Delete “${r.item||'Material entry'}” dated ${dateLabel(r.date)}? Total balance ${money(r.price)}, Give ${money(r.paid)} and its balance will be removed. This cannot be undone without a backup.`))return;
 if(!allowLeaveSheet())return;
 commitDeletion(()=>{state.purchases=state.purchases.filter(x=>x.id!==id)},()=>{if(sheet&&modalContext?.type==='sheet')sheet.drafts=[];showLedgerHistory('material',ledgerKey(r))});
}
const partyMethods=[['cash','Cash'],['cheque','Cheque'],['upi','UPI']];
const partyMethodLabel=value=>partyMethods.find(([k])=>k===value)?.[1]||'';
const validPartyMoney=(method,details)=>((method===undefined||method===''||partyMethods.some(([k])=>k===method))&&(details===undefined||typeof details==='string')&&(!details||!!partyMethodLabel(method)));
function readPartyMoney(f,required=false){
 const method=String(f.get('moneyMethod')||''),details=String(f.get('moneyDetails')||'').trim();
 if(!validPartyMoney(method,details)||(required&&!method))throw Error('Choose Cash, Cheque or UPI for the payment.');
 return {method,details};
}
function partyMoneyFields(method='',details=''){
 return `<div class="party-money wide"><div class="party-money-title"><b>Money</b></div><div class="formgrid">${field('Payment method',select('moneyMethod',[['','Select payment method'],...partyMethods],method),true)}${field('Details (optional)',`<textarea name="moneyDetails" placeholder="Enter any payment details">${esc(details)}</textarea>`,true)}</div></div>`;
}
function bindPartyMoney(form,requiredWhen=()=>false){
 const method=form.elements.moneyMethod,details=form.elements.moneyDetails;
 const update=()=>{method.required=requiredWhen();const selected=!!method.value;details.closest('label').hidden=!selected;details.disabled=!selected;details.placeholder=method.value==='cheque'?'Cheque number, bank, or any details':method.value==='upi'?'UPI reference, ID, or any details':'Any cash payment details';};
 method.addEventListener('change',update);form.addEventListener('input',update);update();
}
function partyMoneyCell(r){
 const methods=[...new Set([r.moneyMethod,...r.payments.map(p=>p.method)].filter(v=>partyMethodLabel(v)))];
 const details=r.moneyDetails||[...r.payments].reverse().find(p=>p.details)?.details||'';
 return methods.length?`<div class="party-money-cell"><b>${esc(methods.map(partyMethodLabel).join(' / '))}</b>${details?`<div class="muted party-money-details">${esc(details)}</div>`:''}</div>`:'—';
}
function validateReceivables(list,peopleIds){
 if(!Array.isArray(list))throw Error('Invalid receivables data');
 const ids=new Set();const okId=x=>typeof x==='string'&&/^[\w-]+$/.test(x);
 for(const r of list){
  if(!r||r.groupId!==undefined&&(!okId(r.groupId)||r.personId)||!okId(r.id)||ids.has(r.id)||typeof r.personId!=='string'||(r.personId&&!peopleIds.has(r.personId))||typeof r.contact!=='string'||(!r.personId&&!r.contact.trim())||r.partyName!==undefined&&(typeof r.partyName!=='string'||r.partyName.length>100)||typeof r.notes!=='string'||!civilValid(r.date)||!Array.isArray(r.payments)||!validPartyMoney(r.moneyMethod,r.moneyDetails)||!(hasPartyAmount(r)&&validCash(r.amount)||r.amount===null&&r.moneyMethod==='upi'&&typeof r.moneyDetails==='string'&&r.moneyDetails.trim()&&r.payments.length===0))throw Error('Invalid party record');
  ids.add(r.id);const paymentIds=new Set();
  for(const q of r.payments){if(!q||!okId(q.id)||paymentIds.has(q.id)||!civilValid(q.date)||!validCash(q.amount)||q.amount<=0||!validPartyMoney(q.method,q.details))throw Error('Invalid receipt');paymentIds.add(q.id)}
  if(hasPartyAmount(r)&&remainingCents(r)<0)throw Error('Received amount exceeds money owed');
 }
 return list;
}
function partyStatus(r){
 if(!hasPartyAmount(r))return '<span class="pill">UPI reference</span>';
 return `<span class="receivable-status ${remainingCents(r)>0?'pending':'paid'}">${remainingCents(r)>0?'Pending':'✓ Fully paid'}</span>`;
}
function receivables(){
 const list=matchingLedgerGroups('receivables',search.toLowerCase());
 const rows=list.map(g=>{
  const t=receivableTotals(g.records),n=g.records.filter(hasPartyAmount).length,refs=g.records.length-n;
  return `<tr><td class="nowrap">${dateLabel(g.latest)}</td><td>${groupNameCell('receivables',g)}</td><td class="nowrap"><b>${entryCount(g.records.length)}</b>${refs?'<div class="muted group-ref">'+refs+' UPI '+(refs===1?'reference':'references')+'</div>':''}</td><td class="nowrap number-cell"><b>${n?money(t.total):'—'}</b></td><td>${groupActions('receivables',g)}</td></tr>`;
 }).join('');
 return `<div class="pagehead"><div><h1>Party</h1><div class="sub">Party transactions</div></div><button class="primary" data-action="add-receivable">+ Add party</button></div><div class="body"><div class="filters"><input class="search" id="search" placeholder="Search account, party name or payment details" value="${esc(search)}" aria-label="Search parties"></div>${list.length?table(['Latest date','Account name','Transactions','Total amount','Action'],rows):empty(search?'No matching records':'No party records yet',search?'Try a different name.':'Add an account to record its party transactions.',search?'':'add-receivable','+ Add party')}</div>`;
}

const isLegacyUpiReference=r=>!!r&&r.moneyMethod==='upi'&&r.amount===null&&r.payments.length===0;

function readPartyRecordMoney(f,old){
 const method=String(f.get('moneyMethod')||'');
 const legacyUnspecified=!!old&&!old.moneyMethod&&hasPartyAmount(old);
 if(!partyMethodLabel(method)&&!(method===''&&legacyUnspecified))throw Error('Choose Cash, Cheque or UPI.');
 const details=method==='upi'?String(f.get('moneyDetails')||'').trim():old?.moneyMethod===method?old.moneyDetails||'':'';
 const raw=f.get('amount'),blank=raw==null||String(ungroup(raw)).trim()==='';
 // An older reference-only entry can remain a reference; never invent a balance.
 if(method==='upi'&&isLegacyUpiReference(old)&&blank&&details)return {moneyMethod:method,moneyDetails:details,amount:null};
 const amountValue=blank?NaN:numericValue(raw);
 if(!validCash(amountValue)||amountValue<=0)throw Error('Enter a positive amount.');
 return {moneyMethod:method,moneyDetails:details,amount:amountValue};
}

function updatePendingPreview(form,raw,received){
 const box=form.querySelector('[data-receivable-preview]');if(!box)return;
 const total=numericValue(raw),paid=numericValue(received),valid=raw!==''&&received!==''&&validCash(total)&&total>0&&validCash(paid)&&cents(paid)<=cents(total),due=valid?cents(total)-cents(paid):null;
 box.classList.toggle('is-paid',due===0);box.querySelector('strong').textContent=valid?money(due/100):raw===''||received===''?'—':'Check amounts';box.querySelector('small').textContent=due===0?'Fully paid':'Pending';
 const b=box.querySelector('button');if(b)b.disabled=!validCash(total)||total<=0||due===0;
}
function settleReceivable(id){const r=state.receivables.find(x=>x.id===id);if(!r||!hasPartyAmount(r)||remainingCents(r)<=0)return;editReceipt(id,undefined,true)}
function editReceipt(id,paymentId,fullyPaid=false){openReceiptSheet(id,true,paymentId||'',fullyPaid)}
function showReceipts(id){openReceiptSheet(id)}
// Each destructive operation confirms first; the stored workspace is updated as one transaction.
let deletionBusy=false;
async function commitDeletion(mutate,after=()=>{if(modal.open)modal.close()}){
 if(deletionBusy)return;deletionBusy=true;
 const previous=structuredClone(state);document.body.inert=true;$('#modalContent').inert=true;
 try{mutate();await persist()}
 catch(e){state=previous;render();toast('Deletion could not be saved. Original records retained.');return}
 finally{deletionBusy=false;document.body.inert=false;$('#modalContent').inert=false}
 after();render();toast('Deleted successfully');
}
function removeReceipt(id,paymentId){const r=state.receivables.find(x=>x.id===id),payment=r?.payments.find(x=>x.id===paymentId);if(!payment)return;if(!confirm(`Delete the ${money(payment.amount)} receipt from ${dateLabel(payment.date)}? The outstanding balance will increase by this amount.`))return;if(!allowLeaveSheet())return;commitDeletion(()=>{r.payments=r.payments.filter(x=>x.id!==paymentId)},()=>{if(sheet&&modalContext?.type==='sheet')sheet.drafts=[];showReceipts(id)})}
function removeReceivable(id){const r=state.receivables.find(x=>x.id===id);if(!r)return;if(!confirm(`Delete ${debtorName(r)}’s ${hasPartyAmount(r)?money(r.amount):'UPI reference'} party record and all ${r.payments.length} recorded payments? This removes the record from your totals. This cannot be undone without a backup.`))return;if(!allowLeaveSheet())return;commitDeletion(()=>{state.receivables=state.receivables.filter(x=>x.id!==id)},()=>{if(sheet&&modalContext?.type==='sheet')sheet.drafts=[];showLedgerHistory('receivables',ledgerKey(r))})}
function employeeDeleteMenu(id){
 const p=person(id);if(!p)return;
 const optional=[['notes','Notes'],['details','Extra details'],['job','Job title']].filter(([key])=>p[key]);
 const nPurchases=state.purchases.filter(r=>r.personId===id).length,nReceivables=state.receivables.filter(r=>r.personId===id).length,nSalary=salaryRows(id).length,nAttendance=Object.values(state.attendance).filter(a=>Object.hasOwn(a,id)).length;
 show(`Delete · ${esc(p.name)}`,`${optional.length||p.docs.length?`<div class="muted">Remove individual details</div>${optional.map(([key,label])=>`<div class="lineitem"><span>${label}</span><button type="button" class="mini danger" data-action="delete-person-detail" data-id="${id}" data-value="${key}">Delete</button></div>`).join('')}${p.docs.length?`<div class="lineitem"><span>Documents (${p.docs.length})</span><button class="mini" data-action="documents" data-id="${id}">Manage</button></div>`:''}`:''}<div class="delete-warning"><b>Delete entire employee</b><p>This permanently removes the person, their notes, photos and documents, and the linked records below:</p><ul><li>${nSalary} saved salary and payment records</li>${nAttendance?`<li>${nAttendance} historical attendance entries</li>`:''}${nPurchases?`<li>${nPurchases} linked material records</li>`:''}<li>${nReceivables} party records and their payment history</li></ul><p>Save a backup first. If you only want to stop tracking this employee, archive them instead to keep their history.</p><div class="inline"><button type="button" class="secondary" data-action="close">Cancel</button>${!p.archived?`<button type="button" data-action="archive" data-id="${id}">Archive instead</button>`:''}<button type="button" class="danger" data-action="delete-person" data-id="${id}">Delete employee permanently</button></div></div>`);
}
function deleteEmployee(id){
 const p=person(id);if(!p||!confirm(`Permanently delete ${p.name} AND all the linked records listed? This cannot be undone without a backup.`))return;
 commitDeletion(()=>{
  state.people=state.people.filter(x=>x.id!==id);
  state.purchases=state.purchases.filter(x=>x.personId!==id);
  state.receivables=state.receivables.filter(x=>x.personId!==id);
  for(const [d,a] of Object.entries(state.attendance)){delete a[id];if(!Object.keys(a).length)delete state.attendance[d]}
  for(const key of Object.keys(state.payroll)){if(key.startsWith(id+'|'))delete state.payroll[key]}
  if(state.salaryEntries)delete state.salaryEntries[id];
  expanded.delete(id);if(selectedPerson===id)selectedPerson=null;
 });
}
function deletePersonDetail(id,key){
 const p=person(id),labels={notes:'notes',details:'extra details',job:'job title',photo:'profile photo'};
 if(!p||!Object.hasOwn(labels,key)||!p[key]||!confirm(`Delete ${p.name}’s ${labels[key]}?`))return;
 commitDeletion(()=>{if(key==='photo')delete p.photo;else p[key]=''},()=>employeeDeleteMenu(id));
}
const views={dashboard,employees,material,receivables};
function render(){ $('#settings').innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2" fill="white"/><circle cx="15" cy="12" r="2" fill="white"/><circle cx="10" cy="17" r="2" fill="white"/></svg>'; $('#nav').innerHTML=Object.entries(pages).map(([k,v])=>`<button data-nav="${k}" class="${route===k?'active':''}" ${route===k?'aria-current="page"':''}>${v}</button>`).join('');app.innerHTML=views[route](); }
function navigate(r){if(!views[r])return;if(route!==r)selectedPerson=null;route=r;search='';location.hash=r;render()}
let modalContext=null,modalBack=null;
function show(title,body,submit,extra='',options={}){
 modalContext=options.context||null;modalBack=options.back||null;modal.classList.toggle('wide-history',!!options.wide);modal.classList.toggle('sheet-dialog',options.context?.type==='sheet'||options.sheetForm===true);
 $('#modalContent').innerHTML=`<div class="modalhead"><div class="modal-heading">${modalBack?'<button type="button" class="mini modal-back" data-action="back-modal">← Back</button>':''}<h2>${title}</h2></div><button data-action="close" aria-label="Close">×</button></div>${submit?`<form id="editForm"><div class="modalbody">${body}</div><div class="modalfoot">${extra}<button type="button" data-action="${modalBack?'back-modal':'close'}" class="secondary">Cancel</button><button class="primary" type="button" data-action="save-form">Save changes</button></div></form>`:`<div class="modalbody">${body}</div>`}`;
 if(!modal.open)modal.showModal();
 if(submit){
  const form=$('#editForm');
  form.onsubmit=async e=>{
   e.preventDefault();if(form.dataset.pointerSave!=='1'||form.dataset.saving==='1')return;
   form.dataset.saving='1';const saveButton=form.querySelector('[data-action="save-form"]');saveButton.disabled=true;
   try{
    const data=new FormData(form);
    for(const el of form.querySelectorAll('[data-number][name]'))if(!el.disabled)data.set(el.name,String(ungroup(el.value)));
    for(const el of form.querySelectorAll('[data-date][name]'))if(!el.disabled)data.set(el.name,parseDateInput(el.value));
    await submit(data);modal.close();render();await persist();if(options.afterSave)options.afterSave();toast('Changes saved');
   }catch(err){toast(err.message||'Could not save')}
   finally{form.dataset.saving='';saveButton.disabled=false}
  };
 }
}
function saveFormByClick(button,event){
 if(event.detail<=0)return;
 const form=button.closest('form');if(!form||form.dataset.saving==='1')return;
 for(const el of form.querySelectorAll('[data-number]'))validateNumberField(el);
 for(const el of form.querySelectorAll('[data-date]'))validateDateField(el,true);
 form.dataset.pointerSave='1';try{form.requestSubmit()}finally{form.dataset.pointerSave=''}
}
function nextFieldOnEnter(e){
 if(e.key!=='Enter'||e.isComposing)return;
 if(e.target.matches?.('[data-action="open-date-picker"]')){e.preventDefault();openDatePicker(e.target);return}
 if(e.target.id==='sheetAccountName'){e.preventDefault();modal.querySelector('.sheet-draft input[name="date"]')?.focus();return}
 const t=e.target,form=t.closest?.('#editForm'),editor=t.closest?.('.salary-editor'),draft=t.closest?.('.sheet-draft'),scope=form||editor||(draft?modal.querySelector('.entry-sheet'):null);
 if(!scope)return;
 if(e.shiftKey&&t.matches('textarea'))return; // Shift+Enter adds an intentional newline.
 e.preventDefault();e.stopPropagation();
 if(!t.matches('input,select,textarea'))return;
 const fields=[...scope.querySelectorAll('input,select,textarea')].filter(el=>!el.disabled&&!el.readOnly&&el.type!=='hidden'&&!el.matches('[data-date-native]')&&el.getClientRects().length>0);
 const index=fields.indexOf(t);if(index>=0&&index+1<fields.length)fields[index+1].focus();
}
document.addEventListener('keydown',nextFieldOnEnter,true);
document.addEventListener('input',onDateEditorEvent,true);
document.addEventListener('change',onDateEditorEvent,true);
document.addEventListener('input',e=>{if(e.target.matches?.('[data-number]'))formatNumberField(e.target)},true);
document.addEventListener('change',e=>{if(e.target.matches?.('[data-number]'))formatNumberField(e.target)},true);

const field=(label,html,wide=false)=>`<label class="${wide?'wide':''}">${label}${html}</label>`;
const input=(n,v,type='text',extra='')=>type==='date'?dateEditor(n,v,extra):type==='number'?`<input name="${n}" type="text" inputmode="decimal" data-number value="${esc(numberEditorValue(n,v))}" ${extra}>`:`<input name="${n}" type="${type}" value="${esc(v)}" ${extra}>`;
const area=(n,v)=>`<textarea name="${n}">${esc(v)}</textarea>`;
const select=(n,opts,v)=>`<select name="${n}">${opts.map(([k,l])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
const amount=(n,v)=>input(n,v,'number','min="0" step="0.01"');
// Opening balances use the same base/extras/paid ledger as previous versions.
const balanceKeys=['total','advance','pending'];
function balancePaise(value){
 if(value===''||value===null||value===undefined)return NaN;
 const n=numericValue(value),cents=Math.round(n*100);
 return Number.isFinite(n)&&Number.isSafeInteger(cents)&&Math.abs(n-cents/100)<1e-7?cents:NaN;
}
const zeroBalancePaise=value=>value===''?0:balancePaise(value);
function calculateOpeningBalance(values,edited,previous=[],prior=0){
 const keys=balanceKeys,history=previous.filter(k=>k!==edited);
 if(!keys.includes(edited))return null;
 const other=history.at(-1)||(edited==='advance'?'total':edited==='pending'?'total':'advance');
 const anchors=[other,edited],derived=keys.find(k=>!anchors.includes(k));
 const v=Object.fromEntries(keys.map(k=>[k,zeroBalancePaise(values[k])]));
 if(!Number.isSafeInteger(v[other])||!Number.isSafeInteger(v[edited]))return null;
 if(derived==='total')v.total=prior+v.advance-v.pending;
 if(derived==='advance')v.advance=v.pending-prior+v.total;
 if(derived==='pending')v.pending=prior+v.advance-v.total;
 if(!keys.every(k=>Number.isSafeInteger(v[k]))||v.total<0||v.advance<0)return null;
 return {anchors,derived,values:Object.fromEntries(keys.map(k=>[k,v[k]/100]))};
}
const profilePrior=f=>Number(f.dataset.priorBalance||0);
function colorPendingInput(field,value){
 field.classList?.remove('balance-positive','balance-negative','balance-neutral');
 field.classList?.add(value>0?'balance-positive':value<0?'balance-negative':'balance-neutral');
}
function openingBalancePreview(form){
 const fields=Object.fromEntries(balanceKeys.map(k=>[k,form.elements[k]]));
 const v=Object.fromEntries(balanceKeys.map(k=>[k,zeroBalancePaise(fields[k].value)]));
 const valid=balanceKeys.every(k=>Number.isSafeInteger(v[k])&&fields[k].validity.valid)&&v.total>=0&&v.advance>=0&&v.pending===profilePrior(form)+v.advance-v.total;
 const out=form.querySelector('[data-opening-result]');
 out.textContent=!valid?'Enter valid amounts to calculate the balance.':'Pending '+signedMaterialMoney(v.pending/100);
 out.className='opening-result '+(!valid?'muted':materialBalanceClass(v.pending));
 colorPendingInput(fields.pending,valid?v.pending:0);
 if(valid&&v.pending>0&&!fields.pending.value.startsWith('+')&&document.activeElement!==fields.pending)setNumberField(fields.pending,v.pending/100);
}
function syncOpeningBalance(form,edited){
 const fields=Object.fromEntries(balanceKeys.map(k=>[k,form.elements[k]]));
 for(const k of balanceKeys)validateNumberField(fields[k]);
 const result=calculateOpeningBalance(Object.fromEntries(balanceKeys.map(k=>[k,fields[k].value])),edited,(form.dataset.balanceAnchors||'').split(',').filter(Boolean),profilePrior(form));
 if(result){
  setNumberField(fields[result.derived],result.values[result.derived]);
  form.dataset.balanceAnchors=result.anchors.join(',');
 }else if(fields[edited].value!==''){
  fields[edited].setCustomValidity('Salary and payment must be non-negative. Enter a valid balance.');
 }
 openingBalancePreview(form);
}
// Existing extras are included in the displayed salary total; they are no
// longer separate editable fields. Keeping their original split where possible
// preserves legacy balances and the last regular salary used as the new default.
function salaryAmountsFromTotal(total,old){
 const extras=old&&cents(old.extras)<=cents(total)?old.extras:0;
 return {base:(cents(total)-cents(extras))/100,extras};
}
function readEmployeeBalance(f,editing,prior=0,old){
 const total=zeroBalancePaise(f.get('total')),advance=zeroBalancePaise(f.get('advance')),pending=zeroBalancePaise(f.get('pending'));
 if(![total,advance,pending].every(Number.isSafeInteger)||total<0||advance<0||pending!==prior+advance-total)throw Error('Pending must equal the previous balance plus payment minus salary.');
 if(!validCash(total/100)||!validCash(advance/100))throw Error('Enter valid non-negative amounts.');
 return {...salaryAmountsFromTotal(total/100,old),paid:advance/100,total:total/100};
}
function employeeEntryFields(p,r,prior){
 const total=r?amt(r.base+r.extras):p?salaryDefault(p):0,paid=r?.amount||0,pending=(prior+cents(paid)-cents(total))/100;
 const headings=['Date joined','Job title','Salary / total (₹)','Payment (₹)','Pending (₹)',...(p?['Notes']:[])];
 const cells=[input('joined',p?.joined||today(),'date','required aria-label="Date joined"'),input('job',p?.job||'','text','maxlength="150" placeholder="Job title" aria-label="Job title"'),amount('total',total),amount('advance',paid),input('pending',pending>0?'+'+pending:pending,'number','step="0.01" class="'+(pending>0?'balance-positive':pending<0?'balance-negative':'balance-neutral')+'"')];
 if(p)cells.push(area('notes',p.notes));
 const nameBox=p?`<div class="account-name-editor" id="employeeNameEditor" hidden>${field('Rename employee',input('name',p.name,'text','required maxlength="100" aria-label="Employee name"'))}</div>`:`<div class="account-name-editor">${field('Employee name',input('name','','text','required maxlength="100" placeholder="Enter employee name" aria-label="Employee name"'))}</div>`;
 const hint=p&&r?'Latest salary row · '+(r.date?dateLabel(r.date):r.legacyMonth+' · date not set')+' · Previous balance '+signedMaterialMoney(prior/100):'Enter any two of salary, payment and pending.';
 return `<div class="sheet-toolbar"><div><div class="muted sheet-help">${esc(hint)}</div></div>${p?'<button type="button" class="mini" data-action="rename-employee">Rename</button>':''}</div>${nameBox}<div class="sheet-scroll profile-entry"><table class="records entry-sheet employee-profile-sheet"><thead><tr>${headings.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody><tr class="profile-draft">${cells.map(x=>`<td>${x}</td>`).join('')}</tr></tbody></table></div><div class="employee-balance-result sheet-profile-status"><div data-opening-result class="opening-result ${materialBalanceClass(pending)}" role="status">Pending ${signedMaterialMoney(pending)}</div>${p?'<button type="button" class="mini" data-action="fill-employee-paid">Mark paid</button>':''}</div>`;
}
function editPerson(id){
 const p=id?person(id):null;if(id&&!p)return;
 const rows=p?salaryRows(id):[],r=salaryChronological(rows).at(-1),prior=r?salaryPriorBalance(rows,r.id,salaryDate(r)):0;
 let savedId=id;
 show(p?esc(p.name):'New employee',employeeEntryFields(p,r,prior),async f=>{
  const n=String(f.get('name')||'').trim(),job=String(f.get('job')||'').trim(),joined=parseDateInput(f.get('joined'));
  if(!n)throw Error('Enter a name');
  if(!civilValid(joined))throw Error('Enter a valid joining date.');
  const balance=readEmployeeBalance(f,!!p,prior,r);
  if(p){
   Object.assign(p,{name:n,job,joined,notes:String(f.get('notes')||'')});
   const changedBalance=r?balance.base!==r.base||balance.extras!==r.extras||balance.paid!==r.amount:balance.total!==salaryDefault(p,rows)||balance.paid!==0;
   if(changedBalance){
    const next={...(r||{id:uid(),date:today()}),base:balance.base,extras:balance.extras,amount:balance.paid};
    saveSalaryRows(id,r?rows.map(x=>x.id===r.id?next:x):[...rows,next]);
    if(balance.base>0)p.salary=balance.base;
   }
  }else{
   const newId=uid();savedId=newId;
   state.people.push({id:newId,name:n,tag:'',job,mode:'salary',salary:balance.base,joined,notes:'',details:'',docs:[],archived:false});
   saveSalaryRows(newId,balance.total||balance.paid?[{id:uid(),date:joined,base:balance.base,extras:balance.extras,amount:balance.paid}]:[]);
   if(route!=='employees')navigate('employees');
  }
 },'',{wide:true,sheetForm:true,afterSave:()=>openSalarySheet(savedId)});
 const form=$('#editForm');form.dataset.priorBalance=String(prior);form.dataset.balanceAnchors='total,advance';
}
function fillEmployeePaid(form){
 const total=zeroBalancePaise(form.elements.total.value),payment=total-profilePrior(form);
 if(!Number.isSafeInteger(total)||total<0){toast('Enter a valid total first.');return}
 setNumberField(form.elements.advance,Math.max(0,payment)/100);setNumberField(form.elements.pending,Math.max(0,-payment)/100);form.dataset.balanceAnchors='total,advance';openingBalancePreview(form);
}

function documents(id){let p=person(id);show(`Documents · ${esc(p.name)}`,`<p>Attachments are stored locally and included in backup files. Maximum 10 MB per file.</p><input type="file" id="docUpload" multiple data-id="${id}"><div class="filelist">${p.docs.map(d=>`<div class="lineitem"><span>${esc(d.name)} <small class="muted">(${Math.ceil(d.size/1024)} KB)</small></span><div class="inline"><button class="mini" data-action="download-doc" data-id="${id}" data-doc="${d.id}">Download</button><button class="mini danger" data-action="delete-doc" data-id="${id}" data-doc="${d.id}">Remove</button></div></div>`).join('')||'<p class="muted">No documents attached.</p>'}</div>`)}
function download(blob,filename){let a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function backup(){download(new Blob([JSON.stringify({format:'Sorter backup',exportedAt:new Date().toISOString(),data:state})],{type:'application/json'}),`Sorter-backup-${today()}-${Date.now()}.sorter`);toast('Backup exported. Keep a copy somewhere safe.')}

function settings(){show('Settings',`<div class="notice">Your primary records stay in this browser profile on this laptop. Clearing site data can erase them. Online viewing and recovery backup are optional. Backups include employee documents, party records, material records, salary records and any historical data.</div><div class="lineitem"><div><b>Export backup</b><div class="muted">Save a complete independent file.</div></div><button data-action="export">Save file</button></div><div class="lineitem"><div><b>Restore backup</b><div class="muted">Replace current data with a saved file.</div></div><button data-action="restore">Load file</button></div><div class="lineitem"><div><b>Persistent storage</b><div class="muted">Request protection from automatic browser eviction.</div></div><button data-action="persistent">Request</button></div>${window.SorterDesktopCloud?.settingsHTML()||''}`)}
function validate(s){if(!s||s.version!==1||!Array.isArray(s.people)||!Array.isArray(s.purchases)||!s.attendance||typeof s.attendance!=='object'||!s.payroll||typeof s.payroll!=='object')throw Error('Invalid or unsupported backup');if(s.profilePhoto!==undefined&&!validPhoto(s.profilePhoto))throw Error('Invalid profile photo');let ids=new Set(), validId=x=>typeof x==='string'&&/^[\w-]+$/.test(x), str=x=>typeof x==='string', nonneg=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0, dt=x=>str(x)&&/^\d{4}-\d{2}-\d{2}$/.test(x), mon=x=>str(x)&&/^\d{4}-\d{2}$/.test(x);for(let p of s.people){if(p.photo!==undefined&&!validPhoto(p.photo))throw Error('Invalid employee photo');if(p.material!==undefined&&!str(p.material))throw Error('Invalid employee material');if(!validId(p.id)||ids.has(p.id)||![p.name,p.tag,p.job,p.notes,p.details].every(str)||!['salary','custom','both'].includes(p.mode)||!nonneg(p.salary)||!dt(p.joined)||!Array.isArray(p.docs))throw Error('Invalid employee data');ids.add(p.id);for(let d of p.docs)if(!validId(d.id)||!str(d.name)||!nonneg(d.size)||!str(d.data)||!/^data:[^,]*;base64,[A-Za-z0-9+/=]*$/.test(d.data))throw Error('Invalid document data')}let purchases=new Set();for(let r of s.purchases){if(r.groupId!==undefined&&(!validId(r.groupId)||r.personId)||!validId(r.id)||purchases.has(r.id)||!str(r.personId)||(r.personId&&!ids.has(r.personId))||(r.contact!==undefined&&!str(r.contact))||!str(r.item)||!str(r.notes)||!dt(r.date)||!nonneg(r.price)||!nonneg(r.paid)||!validQty(r.qty1)||!validQty(r.qty2)||r.manualTotal!==undefined&&typeof r.manualTotal!=='boolean'||isRateRecord(r)&&(r.rate!==null&&!validCash(r.rate)||!validCash(r.price)||!validCash(r.paid)||!r.manualTotal&&cents(r.price)!==cents(r.qty1==null||r.rate===null?0:amt(r.qty1*r.rate))))throw Error('Invalid purchase data');purchases.add(r.id)}for(let [d,a] of Object.entries(s.attendance)){if(!dt(d)||!a||typeof a!=='object')throw Error('Invalid attendance data');for(let [id,v] of Object.entries(a))if(!ids.has(id)||!['present','absent'].includes(v))throw Error('Invalid attendance entry')}for(let [k,r] of Object.entries(s.payroll)){let [id,m]=k.split('|');if(!ids.has(id)||!mon(m)||![r.base,r.extras,r.paid].every(nonneg)||!str(r.notes))throw Error('Invalid payroll record');validatePayrollHistory(r)}validateSalaryEntries(s.salaryEntries,ids);if(s.receivables===undefined)s.receivables=[];validateReceivables(s.receivables,ids);const contacts=new Map();for(const r of [...s.purchases,...s.receivables]){if(r.groupId===undefined)continue;const n=normalizedContact(r.contact);if(!n||contacts.has(r.groupId)&&contacts.get(r.groupId)!==n)throw Error('Invalid contact history');contacts.set(r.groupId,n)}return s}
async function restore(file){try{let parsed=JSON.parse(await file.text());if(parsed.format!=='Sorter backup')throw Error('Not a Sorter backup');let next=validate(parsed.data);if(!confirm(`Restore ${next.people.length} people, ${next.purchases.length} material records and ${next.receivables.length} party records, plus all other records in this backup? This replaces ALL current records. Export a backup first if needed.`))return;if(window.SorterDesktopCloud&&!window.SorterDesktopCloud.prepareLocalImport())return;let prev=state;state=next;try{await persist({cloudCheckpoint:null,skipCloud:true,importIntent:{token:uid()}})}catch(e){state=prev;throw e}expanded.clear();selectedPerson=null;search='';modal.close();render();toast('Backup restored')}catch(e){toast(e.message||'Restore failed')}}
// V20: row editors stay in a single sheet. Draft rows are never stored until Save.
let sheet=null,sheetBusy=false;
const sheetKinds=['material','receivables','salary','receipt'];
const sheetLabels={material:'Material',receivables:'Party',salary:'Employee payments',receipt:'Received payments'};
const sheetHeaders={
 material:['Date','Material','Quantity','×','Rate (₹)','Total balance (₹)','Give (₹)','Pending (₹)','Notes','Action'],
 receivables:['Date','Party name','Method','UPI ID','Amount (₹)','Total amount (₹)','Action'],
 salary:['Date','Job title','Salary (₹)','Payment (₹)','Pending (₹)','Action'],
 receipt:['Date received','Party name','Method','Payment details','Received (₹)','Pending (₹)','Action']
};
const sheetMoney=(n,v,required=false)=>input(n,v,'number',`min="0" max="${MAX_CENTS/100}" step="0.01" aria-label="${esc(n)}" ${required?'required':''}`);
const sheetQty=(n,v)=>input(n,v??'','number',`min="0" max="${MAX_QTY}" step="any" aria-label="${esc(n)}" placeholder="—"`);
const sheetStatic=(value,cls='')=>`<td class="${cls}">${value}</td>`;
const sheetCell=(html,cls='')=>`<td class="${cls}">${html}</td>`;
const sheetBtn=(action,label,attrs='',cls='mini')=>`<button type="button" class="${cls}" data-action="${action}" ${attrs}>${label}</button>`;
const sheetName=()=>sheet.kind==='receipt'?debtorName(sheetReceipt()):sheet.kind==='salary'?name(sheet.id):sheet.key?(ledgerGroup(sheet.kind,sheet.key)?.name||contactSet(sheet.key)?.name||(sheet.key.startsWith('e:')?name(sheet.key.slice(2)):'No name')):'New contact';
const sheetDraftId=d=>`data-sheet-id="${esc(d.id)}"`;
// Calculate chronologically, then display newest first (including same-day rows).
const sheetOrder=(a,b)=>a.date.localeCompare(b.date);
function paymentData(r){
 const payments=Array.isArray(r.paymentEntries)?r.paymentEntries:[];
 return {openingPaid:r.openingPaid??r.paid,paymentEntries:payments};
}
function paidFromRows(opening,rows){return (cents(opening)+rows.reduce((sum,r)=>sum+cents(r.amount),0))/100}
function payrollWithRows(r,opening,rows,base=r.base,extras=r.extras){
 const paid=paidFromRows(opening,rows);
 if(!validCash(base)||!validCash(extras)||!validCash(amt(base+extras))||!validCash(opening)||!validCash(paid))throw Error('Enter valid salary and payment amounts.');
 return {...r,base,extras,paid,openingPaid:opening,paymentEntries:rows};
}
function validatePayrollHistory(r){
 if(r.openingDate!==undefined&&!civilValid(r.openingDate))throw Error('Invalid employee payment date');
 if(r.paymentEntries===undefined&&r.openingPaid===undefined)return;
 if(!Array.isArray(r.paymentEntries)||!validCash(r.openingPaid)||r.openingDate!==undefined&&!civilValid(r.openingDate))throw Error('Invalid employee payment history');
 const ids=new Set();
 for(const p of r.paymentEntries){
  if(!p||typeof p.id!=='string'||!/^[\w-]+$/.test(p.id)||ids.has(p.id)||!civilValid(p.date)||!validCash(p.amount)||p.amount<=0)throw Error('Invalid employee payment row');
  ids.add(p.id);
 }
 if(cents(paidFromRows(r.openingPaid,r.paymentEntries))!==cents(r.paid))throw Error('Employee payment history does not match paid amount');
}
function validateSalaryEntries(entries,peopleIds){
 if(entries===undefined)return;
 if(!entries||typeof entries!=='object'||Array.isArray(entries))throw Error('Invalid employee salary ledger');
 for(const [id,rows] of Object.entries(entries)){
  if(!peopleIds.has(id)||!Array.isArray(rows))throw Error('Invalid employee salary ledger');
  const seen=new Set();
  for(const r of rows){
   const knownMonth=typeof r?.legacyMonth==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(r.legacyMonth);
   if(!r||typeof r.id!=='string'||!/^[-\w]+$/.test(r.id)||seen.has(r.id)||!(civilValid(r.date)||r.date===''&&knownMonth)||![r.base,r.extras,r.amount].every(validCash)||!validCash(amt(r.base+r.extras)))throw Error('Invalid employee salary entry');
   seen.add(r.id);
  }
 }
}
function hasSheetDrafts(){return !!(sheet&&modal.open&&modalContext?.type==='sheet'&&sheet.drafts.length)}
function allowLeaveSheet(){return !hasSheetDrafts()||confirm('Discard the unsaved spreadsheet rows?')}
function openLedgerSheet(kind,key='',add=false,recordId=''){
 if(kind!=='material'&&kind!=='receivables')return;
 if(hasSheetDrafts()&&!allowLeaveSheet())return;
 if(recordId){const old=ledgerRecords(kind).find(r=>r.id===recordId);if(!old)return;key=ledgerKey(old)}
 if(key&&!ledgerGroup(kind,key)&&!add){if(modal.open)modal.close();return}
 sheet={kind,key,newName:'',drafts:[],query:''};
 if(add||recordId)sheet.drafts.push(makeSheetDraft(recordId));
 renderSheet();if(!key)$('#sheetAccountName')?.focus();else focusSheetDraft();
}
function openSalarySheet(id,m=month,add=false){
 if(!person(id))return;
 if(hasSheetDrafts()&&!allowLeaveSheet())return;
 sheet={kind:'salary',id,m,drafts:[],query:'',showTotals:false};
 if(add)sheet.drafts.push(makeSheetDraft());
 renderSheet();focusSheetDraft();
}
function sheetSalary(){return salaryRows(sheet.id)}
function sheetReceipt(){return state.receivables.find(r=>r.id===sheet.id)}
function openReceiptSheet(id,add=false,paymentId='',fullyPaid=false){
 const r=state.receivables.find(x=>x.id===id);
 if(!r||!hasPartyAmount(r)||paymentId&&!r.payments.some(x=>x.id===paymentId))return;
 if(sheetBusy||!allowLeaveSheet())return;
 sheet={kind:'receipt',id,drafts:[],query:''};
 if(add&&(paymentId||remainingCents(r)>0)){
  const d=makeSheetDraft(paymentId);if(fullyPaid&&!paymentId)d.values.amount=remainingCents(r)/100;sheet.drafts.push(d);
 }
 renderSheet();focusSheetDraft();
}
function defaultPaymentDate(m){return m===today().slice(0,7)?today():''}
function makeSheetDraft(recordId=''){
 const kind=sheet.kind;
 let v={};
 if(kind==='material'){
  const old=ledgerRecords(kind).find(r=>r.id===recordId);
  v={date:old?.date||today(),item:old?.item||'',qty1:old?materialQuantity(old)??'':'',rate:old?.rate??'',totalBalance:old&&old.price===0&&isRateRecord(old)&&old.manualTotal!==true?'':old?.price??'',manualTotal:!!old&&(!isRateRecord(old)||old.manualTotal===true),give:old?.paid??'',notes:old?.notes||''};
 }else if(kind==='receivables'){
  const old=ledgerRecords(kind).find(r=>r.id===recordId);
  v={date:old?.date||today(),partyName:partyPayerName(old),moneyMethod:old?.moneyMethod||'',moneyDetails:old?old.moneyDetails||'':lastPartyUpiId(sheet.key),amount:old?.amount??''};
 }else if(kind==='receipt'){
  const r=sheetReceipt(),old=r.payments.find(p=>p.id===recordId);
  v={date:old?.date||today(),moneyMethod:old?.method??(old?'':r.moneyMethod||''),moneyDetails:old?.details||'',amount:old?.amount??''};
 }else{
  const records=sheetSalary(),old=records.find(x=>x.id===recordId),p=person(sheet.id);
  v={date:old?old.date:today(),base:old?amt(old.base+old.extras):salaryDefault(p,records),payment:old?.amount??0};
 }
 return {id:uid(),recordId,values:v};
}
function sheetPartyNameCell(d){
 return sheetCell(input('partyName',d.values.partyName||'','text','maxlength="100" placeholder="Party name" aria-label="Party name (payer)"'),'sheet-contact-cell');
}
function rowValues(row){
 const result={};
 for(const el of row.querySelectorAll('input[name],select[name],textarea[name]')){
  result[el.name]=el.matches('[data-number]')?String(ungroup(el.value)):el.matches('[data-date]')?parseDateInput(el.value)||el.value:el.value;
 }
 return result;
}
function captureSheetDrafts(){
 if(!sheet||modalContext?.type!=='sheet')return;
 if((sheet.kind==='material'||sheet.kind==='receivables')&&!sheet.key){const n=$('#sheetAccountName');if(n)sheet.newName=n.value}
 for(const row of modal.querySelectorAll('.sheet-draft')){
  const d=sheet.drafts.find(d=>d.id===row.dataset.sheetId);if(d)d.values={...d.values,...rowValues(row)};
 }
}
function draftActions(d){return sheetCell(`<div class="inline sheet-actions">${sheetBtn('sheet-save','Save',sheetDraftId(d),'primary mini')}${sheetBtn('sheet-cancel','Cancel',sheetDraftId(d))}</div>`,'sheet-action-cell')}
function sheetDraftRow(d){
 const v=d.values,kind=sheet.kind;
 let cells='';
 if(kind==='material'){
  const old=ledgerRecords(kind).find(r=>r.id===d.recordId),legacy=!!old&&!isRateRecord(old);
  cells=sheetCell(input('date',v.date,'date','required aria-label="Date"'))+sheetCell(input('item',v.item,'text','maxlength="150" placeholder="Material name (optional)" aria-label="Material"'))+sheetCell(legacy?input('qty1',v.qty1,'number',`min="0" max="${Math.max(MAX_QTY,materialQuantity(old)||0)}" step="any" aria-label="Quantity"`):sheetQty('qty1',v.qty1),'sheet-qty-cell')+sheetCell('×','sheet-multiply')+sheetCell(input('rate',v.rate,'number',`min="0" max="${MAX_CENTS/100}" step="0.01" aria-label="Rate" placeholder="${legacy?'Set rate':'Rate'}"`),'sheet-money-cell')+sheetCell(input('totalBalance',v.totalBalance,'number',`min="0" max="${MAX_CENTS/100}" step="0.01" placeholder="Auto / manual" aria-label="Total balance"`),'sheet-money-cell sheet-total-input')+sheetCell(sheetMoney('give',v.give),'sheet-money-cell')+sheetCell('<output data-sheet-pending>—</output>','sheet-calc')+sheetCell(input('notes',v.notes,'text','placeholder="Optional" aria-label="Notes"'))+draftActions(d);
 }else if(kind==='receivables'){
  const old=ledgerRecords(kind).find(r=>r.id===d.recordId);
  const methods=[['',old&&!old.moneyMethod&&hasPartyAmount(old)?'Not recorded':'Select'],...partyMethods];
  cells=sheetCell(input('date',v.date,'date',`required aria-label="Date"`))+sheetPartyNameCell(d)+sheetCell(select('moneyMethod',methods,v.moneyMethod),'sheet-method-cell')+sheetCell(input('moneyDetails',v.moneyDetails,'text','placeholder="UPI ID (optional)" aria-label="UPI ID (optional)"'),'sheet-upi-cell')+sheetCell(sheetMoney('amount',v.amount),'sheet-money-cell')+sheetCell('<output data-sheet-party-total>—</output>','sheet-calc')+draftActions(d);
 }else if(kind==='receipt'){
  const r=sheetReceipt(),old=r.payments.find(x=>x.id===d.recordId),limit=remainingCents(r)+(old?cents(old.amount):0);
  cells=sheetCell(input('date',v.date,'date',`required aria-label="Date received"`))+sheetCell(`<b>${esc(partyPayerName(r)||'—')}</b>`,'sheet-person-cell')+sheetCell(select('moneyMethod',[['','Select'],...partyMethods],v.moneyMethod),'sheet-method-cell')+sheetCell(input('moneyDetails',v.moneyDetails,'text','placeholder="Optional details" aria-label="Payment details"'))+sheetCell(input('amount',v.amount,'number',`required min="0.01" max="${limit/100}" step="0.01" aria-label="Received amount"`),'sheet-money-cell')+sheetCell('<output data-sheet-pending>—</output>','sheet-calc')+sheetCell(`<div class="inline sheet-actions">${sheetBtn('sheet-save','Save',sheetDraftId(d),'primary mini')}${sheetBtn('sheet-cancel','Cancel',sheetDraftId(d))}${sheetBtn('sheet-fill-receipt','Fully paid',sheetDraftId(d),'mini settle-button')}</div>`,'sheet-action-cell');
 }else{
  const p=person(sheet.id);
  const dateAttrs='required aria-label="Payment date"';
  cells=sheetCell(input('date',v.date,'date',dateAttrs))+sheetCell(esc(p.job||'—'))+sheetCell(sheetMoney('base',v.base),'sheet-money-cell')+sheetCell(sheetMoney('payment',v.payment),'sheet-money-cell')+sheetCell('<output data-sheet-pending>—</output>','sheet-calc')+draftActions(d);
 }
 return `<tr class="sheet-draft" data-sheet-id="${esc(d.id)}">${cells}</tr>`;
}
function sheetRecordActions(r){
 const id=`data-id="${r.id}"`,kind=sheet.kind;
 return `<div class="inline sheet-actions">${sheetBtn('sheet-edit','Edit',id)}${kind==='receivables'&&hasPartyAmount(r)?sheetBtn('receivable-history','Payments',id):''}${sheetBtn(kind==='material'?'delete-material':'delete-receivable','Delete',id,'mini danger')}</div>`;
}
function sheetSavedLedgerRow(r,runningBalance){
 const cells=[sheetCell(dateLabel(r.date),'nowrap')];
 if(sheet.kind==='material'){
  cells.push(sheetCell(esc(r.item||'—')),sheetCell(qtyFormat(materialQuantity(r))),sheetCell('×','sheet-multiply'),sheetCell(isRateRecord(r)&&r.rate!==null?money(r.rate):'—'),sheetCell(money(r.price)+(!isRateRecord(r)?'<div class="muted sheet-legacy">Recorded total</div>':r.manualTotal?'<div class="muted sheet-legacy">Manual</div>':''),'sheet-calc'),sheetCell(money(r.paid)),sheetCell(`${materialBalanceText(runningBalance??materialPendingCents(r))}${materialStatus(runningBalance??materialPendingCents(r))}`,'sheet-calc'),sheetCell(esc(r.notes||'—')));
 }else{
  cells.push(sheetCell(`<b>${esc(partyPayerName(r)||'—')}</b>${r.notes?'<div class="muted history-notes">'+esc(r.notes)+'</div>':''}`,'sheet-person-cell'),sheetCell(esc(partyMethodLabel(r.moneyMethod)||'—')),sheetCell(esc(r.moneyMethod==='upi'?r.moneyDetails||'—':'—')),sheetCell(hasPartyAmount(r)?money(r.amount):'—'),sheetCell(`<b>${money((runningBalance??partyAmountCents(r))/100)}</b>`,'sheet-calc'));
 }
 return `<tr>${cells.join('')}${sheetCell(sheetRecordActions(r),'sheet-action-cell')}</tr>`;
}
function sheetSalaryRows(){
 const p=person(sheet.id),records=sheetSalary(),balances=salaryRunningBalances(records);
 return salaryChronological(records).reverse().map(r=>{
  const draft=sheet.drafts.find(d=>d.recordId===r.id);if(draft)return sheetDraftRow(draft);
  const date=r.date?dateLabel(r.date):sheetBtn('sheet-edit','Set date',`data-id="${esc(r.id)}"`,'mini sheet-set-date')+'<div class="muted sheet-legacy">'+esc(r.legacyMonth||'')+'</div>';
  const attrs=`data-id="${esc(r.id)}"`;
  return `<tr>${sheetCell(date,'nowrap')}${sheetCell(esc(p.job||'—'))}${sheetCell(money(amt(r.base+r.extras)))}${sheetCell(money(r.amount),'positive')}${sheetCell(materialBalanceText(balances.get(r.id)),'sheet-calc')}${sheetCell(`<div class="inline sheet-actions">${sheetBtn('sheet-edit','Edit',attrs)}${sheetBtn('sheet-delete-salary','Delete',attrs,'mini danger')}</div>`,'sheet-action-cell')}</tr>`;
 }).join('');
}
function sheetReceiptRows(){
 const r=sheetReceipt();let paid=0;
 return [...r.payments].sort(sheetOrder).map(p=>{
  paid+=cents(p.amount);const d=sheet.drafts.find(x=>x.recordId===p.id);
  if(d)return sheetDraftRow(d);
  const due=cents(r.amount)-paid;
  return `<tr>${sheetCell(dateLabel(p.date),'nowrap')}${sheetCell(`<b>${esc(partyPayerName(r)||'—')}</b>`,'sheet-person-cell')}${sheetCell(esc(partyMethodLabel(p.method)||'—'))}${sheetCell(esc(p.details||'—'))}${sheetCell(money(p.amount),'positive')}${sheetCell(`<b class="${due>0?'negative':'positive'}">${money(due/100)}</b>`,'sheet-calc')}${sheetCell(`<div class="inline sheet-actions">${sheetBtn('sheet-edit','Edit',`data-id="${p.id}"`)}${sheetBtn('delete-receipt','Delete',`data-id="${r.id}" data-doc="${p.id}"`,'mini danger')}</div>`,'sheet-action-cell')}</tr>`;
 }).reverse().join('');
}
function toggleEmployeeTotals(button){
 if(!sheet||sheet.kind!=='salary')return;
 sheet.showTotals=!sheet.showTotals;
 const summary=$('#employeePaymentTotals');if(summary)summary.hidden=!sheet.showTotals;
 button.textContent=sheet.showTotals?'Hide totals':'Show totals';
 button.setAttribute('aria-expanded',String(sheet.showTotals));
}

// Month deletion is scoped to the currently open history, not to a name or search.
const monthDeleteLabel=m=>{
 const [y]=m.split('-');
 return new Intl.DateTimeFormat('en-GB',{month:'long',timeZone:'UTC'}).format(civil(m+'-01'))+', '+y;
};
function monthDeleteKey(r,kind){
 if(civilValid(r.date))return r.date.slice(0,7);
 // Older salary opening rows may have a month but no recorded day.
 if(kind==='salary'&&!r.date&&/^\d{4}-(0[1-9]|1[0-2])$/.test(r.legacyMonth||''))return r.legacyMonth;
 return '';
}
function monthDeleteRecords(){
 if(!sheet)return [];
 if(sheet.kind==='salary')return person(sheet.id)?sheetSalary():[];
 if(sheet.kind==='receipt')return sheetReceipt()?.payments||[];
 return sheet.key?ledgerRecords(sheet.kind).filter(r=>ledgerKey(r)===sheet.key):[];
}
function monthDeleteGroups(records=monthDeleteRecords(),kind=sheet.kind){
 const groups=new Map();
 for(const r of records){
  const m=monthDeleteKey(r,kind);if(m)groups.set(m,(groups.get(m)||0)+1);
 }
 return [...groups].sort(([a],[b])=>b.localeCompare(a));
}
function monthDeleteSelected(records=monthDeleteRecords()){
 const selected=sheet.deleteMonths||new Set();
 return records.filter(r=>selected.has(monthDeleteKey(r,sheet.kind)));
}
function monthDeletePanel(){
 if(!sheet.deleteMonthsOpen)return '';
 const groups=monthDeleteGroups(),selected=sheet.deleteMonths||new Set();
 if(!groups.length)return '';
 const count=monthDeleteSelected().length;
 return `<section id="monthDeletePanel" class="month-delete-panel" aria-label="Delete entries by month"><div class="month-delete-heading"><b>Select months to delete</b><span class="muted">Only this account · all entries in selected months, including those hidden by search</span></div><div class="month-delete-list">${groups.map(([m,n])=>`<label class="month-delete-option"><input type="checkbox" data-delete-month="${esc(m)}" ${selected.has(m)?'checked':''}><span>${esc(monthDeleteLabel(m))}</span><span class="muted">${entryCount(n)}</span></label>`).join('')}</div><div class="month-delete-footer"><span id="monthDeleteCount" role="status">${entryCount(count)} selected</span><div class="inline"><button type="button" class="mini" data-action="month-delete-toggle">Cancel</button><button type="button" class="mini danger month-delete-confirm" data-action="month-delete-confirm" ${count?'':'disabled'}>Delete selected entries</button></div></div></section>`;
}
function toggleMonthDelete(){
 if(sheetBusy||deletionBusy||!sheet||!modal.open||modalContext?.type!=='sheet')return;
 captureSheetDrafts();
 sheet.deleteMonthsOpen=!sheet.deleteMonthsOpen;sheet.deleteMonths=new Set();if(sheet.deleteMonthsOpen)sheet.statementOpen=false;
 renderSheet();
 if(sheet.deleteMonthsOpen)$('#monthDeletePanel')?.querySelector('input')?.focus();
 else modal.querySelector('[data-action="month-delete-toggle"]')?.focus();
}
function changeMonthDelete(input){
 if(sheetBusy||!sheet||!sheet.deleteMonthsOpen||modalContext?.type!=='sheet')return;
 const m=input.dataset.deleteMonth;
 if(!monthDeleteGroups().some(([key])=>key===m))return;
 if(input.checked)sheet.deleteMonths.add(m);else sheet.deleteMonths.delete(m);
 const count=monthDeleteSelected().length;
 $('#monthDeleteCount').textContent=entryCount(count)+' selected';
 const button=modal.querySelector('[data-action="month-delete-confirm"]');if(button)button.disabled=!count;
}
async function deleteSelectedMonths(){
 if(sheetBusy||deletionBusy||!sheet||!modal.open||modalContext?.type!=='sheet'||!sheet.deleteMonthsOpen)return;
 if(sheet.drafts.length){sheetError('Save or cancel the unsaved rows before deleting months.');return}
 const records=monthDeleteRecords(),selected=monthDeleteSelected(records);
 if(!selected.length)return;
 const kind=sheet.kind,months=[...new Set(selected.map(r=>monthDeleteKey(r,kind)))].sort().reverse(),ids=new Set(selected.map(r=>r.id));
 // A Party row owns its historical receipts. Do not silently remove receipts
 // dated outside the selected months when the parent is bulk-deleted.
 const linked=kind==='receivables'?selected.flatMap(r=>r.payments):[];
 if(linked.some(p=>!months.includes(monthDeleteKey(p,'receipt')))){
  sheetError('Some selected Party rows have linked receipts outside the selected months. Review them in Payments before deleting these rows. No entries were deleted.');return;
 }
 const label=sheetName(),scope=sheetLabels[kind];
 const all=selected.length===records.length;
 const last=all&&(kind==='material'||kind==='receivables')?'\nThis removes the last entry in this '+scope+' account, so it will disappear from this section.':'';
 const receipts=linked.length?'\nAlso removes '+entryCount(linked.length)+' of linked receipt history within the selected months.':'';
 if(!confirm(`Permanently delete ${entryCount(selected.length)} from ${label} · ${scope}?\n\n${months.map(monthDeleteLabel).join('\n')}${receipts}${last}\n\nBalances and totals will be recalculated without these entries. This cannot be undone without a backup.`))return;
 const previous=structuredClone(state);
 sheetBusy=true;modal.inert=true;
 try{
  if(kind==='salary')saveSalaryRows(sheet.id,records.filter(r=>!ids.has(r.id)));
  else if(kind==='receipt'){const r=sheetReceipt();r.payments=r.payments.filter(p=>!ids.has(p.id))}
  else{
   const remaining=ledgerRecords(kind).filter(r=>ledgerKey(r)!==sheet.key||!ids.has(r.id));
   if(kind==='material')state.purchases=remaining;else state.receivables=remaining;
  }
  try{await persist()}catch(err){state=previous;throw err}
  sheet.deleteMonthsOpen=false;sheet.deleteMonths=new Set();
  render();
  if(all&&(kind==='material'||kind==='receivables'))modal.close();else renderSheet();
  toast(entryCount(selected.length)+' deleted');
 }catch(err){sheetError('Deletion could not be saved. Original records retained.')}
 finally{sheetBusy=false;modal.inert=false}
}


// Desktop-only statement. Filter known dates without touching records or cloud sync.
const statementModes=[['all','All'],['month','This month'],['week','This week'],['custom','Custom']];
function statementWeek(day=today()){
 const start=civil(day);start.setUTCDate(start.getUTCDate()-((start.getUTCDay()+6)%7));
 const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
 return [civilKey(start),civilKey(end)];
}
function statementFilter(records,kind,mode,months=new Set(),day=today()){
 if(mode==='all')return records.slice();
 if(mode==='month')return records.filter(r=>monthDeleteKey(r,kind)===day.slice(0,7));
 if(mode==='custom')return records.filter(r=>months.has(monthDeleteKey(r,kind)));
 if(mode==='week'){
  const [start,end]=statementWeek(day);
  return records.filter(r=>civilValid(r.date)&&r.date>=start&&r.date<=end);
 }
 return [];
}
function statementPeriod(mode,months,day=today()){
 if(mode==='all')return 'All entries';
 if(mode==='month')return monthDeleteLabel(day.slice(0,7));
 if(mode==='week'){const [start,end]=statementWeek(day);return dateLabel(start)+' – '+dateLabel(end)}
 return [...months].sort().map(monthDeleteLabel).join(' · ');
}
function statementPanel(){
 if(!sheet.statementOpen)return '';
 const records=monthDeleteRecords(),mode=sheet.statementMode||'all',selected=sheet.statementMonths||new Set();
 const groups=monthDeleteGroups(records,sheet.kind),count=statementFilter(records,sheet.kind,mode,selected).length;
 return `<section id="statementPanel" class="statement-panel" aria-label="Account statement"><div class="statement-controls"><b>Account statement</b><label class="statement-period-label">Period <select id="statementMode" aria-label="Statement period">${statementModes.map(([value,label])=>`<option value="${value}" ${mode===value?'selected':''}>${label}</option>`).join('')}</select></label></div>${mode==='custom'?`<div class="month-delete-list statement-month-list">${groups.length?groups.map(([m,n])=>`<label class="month-delete-option statement-month-option"><input type="checkbox" data-statement-month="${esc(m)}" ${selected.has(m)?'checked':''}><span>${esc(monthDeleteLabel(m))}</span><span class="muted">${entryCount(n)}</span></label>`).join(''):'<span class="muted">No dated entries.</span>'}</div>`:''}<div class="month-delete-footer"><span id="statementCount" role="status">${entryCount(count)} selected</span><div class="inline"><button type="button" class="mini" data-action="statement-toggle">Cancel</button><button type="button" class="mini primary" data-action="statement-print" ${count?'':'disabled'}>Print / Save as PDF</button></div></div></section>`;
}
function toggleStatement(){
 if(sheetBusy||deletionBusy||!sheet||!modal.open||modalContext?.type!=='sheet')return;
 captureSheetDrafts();
 sheet.statementOpen=!sheet.statementOpen;sheet.statementMode='all';sheet.statementMonths=new Set();
 if(sheet.statementOpen){sheet.deleteMonthsOpen=false;sheet.deleteMonths=new Set()}
 renderSheet();
 if(sheet.statementOpen)$('#statementMode')?.focus();else modal.querySelector('[data-action="statement-toggle"]')?.focus();
}
function changeStatementMode(mode){
 if(!sheet?.statementOpen||!statementModes.some(([k])=>k===mode))return;
 captureSheetDrafts();sheet.statementMode=mode;renderSheet();$('#statementMode')?.focus();
}
function changeStatementMonth(input){
 if(!sheet?.statementOpen||!monthDeleteGroups().some(([m])=>m===input.dataset.statementMonth))return;
 if(input.checked)sheet.statementMonths.add(input.dataset.statementMonth);else sheet.statementMonths.delete(input.dataset.statementMonth);
 const count=statementFilter(monthDeleteRecords(),sheet.kind,sheet.statementMode,sheet.statementMonths).length;
 $('#statementCount').textContent=entryCount(count)+' selected';
 const button=modal.querySelector('[data-action="statement-print"]');if(button)button.disabled=!count;
}
function statementAccount(workspace,kind,id,key){
 if(kind==='salary'){
  const p=workspace.people.find(p=>p.id===id);
  return p?{name:p.name,job:p.job,records:salaryRows(id,workspace)}:null;
 }
 if(kind==='receipt'){
  const parent=workspace.receivables.find(r=>r.id===id);
  if(!parent)return null;
  return {name:parent.personId?workspace.people.find(p=>p.id===parent.personId)?.name||'Unknown person':parent.contact||'No name',parent,records:parent.payments};
 }
 const records=(kind==='material'?workspace.purchases:workspace.receivables).filter(r=>ledgerKey(r)===key);
 if(!records.length)return null;
 const r=records[0],name=r.personId?workspace.people.find(p=>p.id===r.personId)?.name||'Unknown person':r.contact||'No name';
 return {name,records};
}
function statementTable(account,kind,selected){
 let headers,rows=[];
 const all=account.records,ids=new Set(selected.map(r=>r.id));
 const newest=kind==='salary'?salaryChronological(all).reverse():newestFirst(all);
 if(kind==='salary'){
  const balances=salaryRunningBalances(all);
  headers=['Date','Job title','Salary / total (₹)','Payment (₹)','Pending (₹)'];
  rows=newest.filter(r=>ids.has(r.id)).map(r=>[r.date?dateLabel(r.date):r.legacyMonth?monthDeleteLabel(r.legacyMonth)+' (day not set)':'—',account.job||'—',money(amt(r.base+r.extras)),money(r.amount),signedMaterialMoney(balances.get(r.id)/100)]);
 }else if(kind==='material'){
  const balances=materialRunningBalances(all);
  headers=['Date','Material','Quantity','Rate (₹)','Total balance (₹)','Give (₹)','Pending (₹)','Notes'];
  rows=newest.filter(r=>ids.has(r.id)).map(r=>[dateLabel(r.date),r.item||'—',qtyFormat(materialQuantity(r)),isRateRecord(r)&&r.rate!==null?money(r.rate):'—',money(r.price),money(r.paid),signedMaterialMoney(balances.get(r.id)/100),r.notes||'—']);
 }else if(kind==='receivables'){
  const totals=partyRunningTotals(all);
  headers=['Date','Party name','Method','UPI ID','Amount (₹)','Total amount (₹)'];
  rows=newest.filter(r=>ids.has(r.id)).map(r=>[dateLabel(r.date),[partyPayerName(r)||'—',r.notes].filter(Boolean).join('\n'),partyMethodLabel(r.moneyMethod)||'—',r.moneyMethod==='upi'?r.moneyDetails||'—':'—',hasPartyAmount(r)?money(r.amount):'—',money(totals.get(r.id)/100)]);
 }else{
  let paid=0;const balances=new Map();
  for(const r of chronological(all)){paid+=cents(r.amount);balances.set(r.id,cents(account.parent.amount)-paid)}
  headers=['Date','Party name','Method','Details','Amount (₹)','Pending (₹)'];
  rows=newest.filter(r=>ids.has(r.id)).map(r=>[dateLabel(r.date),partyPayerName(account.parent)||'—',partyMethodLabel(r.method)||'—',r.details||'—',money(r.amount),money(balances.get(r.id)/100)]);
 }
 return {headers,rows};
}
function statementHTML(account,kind,selected,period){
 const {headers,rows}=statementTable(account,kind,selected);
 const title=account.name+' — '+sheetLabels[kind]+' statement';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
 @page{size:A4 ${kind==='material'?'landscape':'portrait'};margin:13mm}
 *{box-sizing:border-box}body{margin:0;font-family:"Plus Jakarta Sans",Arial,sans-serif;font-size:10pt;color:#222;background:#fff}header{padding-bottom:12px;margin-bottom:12px;border-bottom:2px solid #7040dc}h1{font-size:20pt;line-height:1.15;margin:4px 0;overflow-wrap:anywhere}.sub{font-size:10pt;color:#555;margin-top:5px;font-weight:500}.brand{font-weight:800;font-size:11pt;color:#7040dc}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:7px 5px;text-align:left;vertical-align:top;border:1px solid #ddd;overflow-wrap:anywhere;white-space:pre-wrap}th{font-size:9pt;font-weight:700;background:#f0ecf8;color:#40364e}td{font-size:9pt;font-variant-numeric:tabular-nums}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}td:first-child,th:first-child{width:15%}tbody tr:nth-child(even){background:#faf9fc}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}@media screen{body{padding:25px}}@media print{body{padding:0}}
 </style></head><body><header><div class="brand">Sorter</div><h1>${esc(account.name)}</h1><div class="sub">${esc(sheetLabels[kind])} · ${esc(period)}</div></header><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
}
async function printStatement(){
 if(sheetBusy||deletionBusy||!sheet?.statementOpen||modalContext?.type!=='sheet')return;
 // Capture the exact account and chosen period before opening the print preview.
 const {kind,id,key,statementMode:mode}=sheet,months=new Set(sheet.statementMonths),day=today();
 const expected=statementFilter(monthDeleteRecords(),kind,mode,months,day);
 if(!expected.length)return;
 const preview=window.open('','_blank');
 if(!preview){sheetError('Allow pop-ups for Sorter, then try Print / Save as PDF again.');return}
 try{
  preview.opener=null;
  preview.document.title='Preparing statement…';
  preview.document.body.textContent='Preparing statement…';
  // Read committed data only. This also excludes any unsaved draft edits.
  await writeQueue.catch(()=>{});
  const saved=(await read())||fresh(),account=statementAccount(saved,kind,id,key);
  const rows=account?statementFilter(account.records,kind,mode,months,day):[];
  if(!rows.length||rows.length!==expected.length){preview.close();sheetError('Saved records changed. Reopen the account history and select the period again.');return}
  if(preview.closed)return;
  preview.document.open();preview.document.write(statementHTML(account,kind,rows,statementPeriod(mode,months,day)));preview.document.close();
  // Chrome/Edge's standard print dialog includes Save as PDF. No data is sent online.
  preview.focus();setTimeout(()=>{if(!preview.closed){try{preview.print()}catch{sheetError('Print preview opened. Press Ctrl+P in that window to print or save as PDF.')}}},250);
 }catch(err){if(!preview.closed)preview.close();sheetError('Could not open the account statement. Please try again.')}
}


function sheetToolbar(){
 const kind=sheet.kind,isSalary=kind==='salary',isReceipt=kind==='receipt';
 const count=isReceipt?sheetReceipt().payments.length:isSalary?sheetSalary().length:sheet.key?(ledgerGroup(kind,sheet.key)?.records.length||0):0;
 const salary=isSalary?salaryTotals(sheetSalary()):null;
 const summary=isReceipt?`<div class="sheet-summary"><span>Amount ${money(sheetReceipt().amount)}</span><span>Received <b>${money(receiptCents(sheetReceipt())/100)}</b></span><span>Pending <b class="${remainingCents(sheetReceipt())>0?'negative':'positive'}">${money(remainingCents(sheetReceipt())/100)}</b></span></div>`:isSalary?`<div id="employeePaymentTotals" class="sheet-summary" ${sheet.showTotals?'':'hidden'}><span>Salary ${money(amt(salary.base+salary.extras))}</span><span>Paid <b>${money(salary.paid)}</b></span><span>Pending ${materialBalanceText(cents(salary.pending))}</span></div>`:`<span class="muted">${entryCount(count)}</span>`;
 const lock=!isSalary&&!isReceipt&&!sheet.key&&sheet.drafts.length>0;
 const add=sheet.key?.startsWith('u:')||isReceipt&&remainingCents(sheetReceipt())<=0?'':sheetBtn('sheet-add','+ Add row',lock?'disabled title="Save the first person before adding more rows"':'','primary');
 let tabs='';
 if(!isSalary&&sheet.key&&!sheet.key.startsWith('u:')&&ledgerGroup(kind==='material'?'receivables':'material',sheet.key)){
  tabs=`<div class="history-tabs">${['material','receivables'].map(k=>groupButton('ledger-history',k,sheet.key,ledgerTitle(k)+' ('+ledgerGroup(k,sheet.key).records.length+')',k===kind?'history-tab active':'history-tab')).join('')}</div>`;
 }
 return `<div class="sheet-toolbar"><div>${summary}${isSalary?`<div class="muted sheet-help">Each row deducts its salary. For a payment only, leave salary blank or enter ₹0.</div>`:lock?'<div class="muted sheet-help">Save the first row, then add more rows for this contact.</div>':''}</div><div class="inline">${isSalary?sheetBtn('toggle-employee-totals',sheet.showTotals?'Hide totals':'Show totals',`aria-controls="employeePaymentTotals" aria-expanded="${!!sheet.showTotals}"`,'mini material-totals-toggle')+sheetBtn('edit-person','Edit employee',`data-id="${sheet.id}"`):''}${isReceipt&&remainingCents(sheetReceipt())>0?sheetBtn('settle-receivable','Fully paid',`data-id="${sheet.id}"`,'mini settle-button'):''}${count?sheetBtn('statement-toggle','Account statement',`aria-controls="statementPanel" aria-expanded="${!!sheet.statementOpen}"`,'mini'):''}${count&&monthDeleteGroups().length?sheetBtn('month-delete-toggle',sheet.deleteMonthsOpen?'Hide month selection':'Delete by month',`aria-controls="monthDeletePanel" aria-expanded="${!!sheet.deleteMonthsOpen}"`,'mini danger'):''}${add}</div></div>${tabs}`;
}
function sheetTableRows(){
 const drafts=sheet.drafts.filter(d=>!d.recordId).slice().reverse().map(sheetDraftRow).join('');
 if(sheet.kind==='salary'||sheet.kind==='receipt')return drafts+(sheet.kind==='salary'?sheetSalaryRows():sheetReceiptRows());
 const records=sheet.key?ledgerRecords(sheet.kind).filter(r=>ledgerKey(r)===sheet.key):[];
 const balances=sheet.kind==='material'?materialRunningBalances(records):partyRunningTotals(records);
 const q=sheet.query.toLowerCase();
 return drafts+newestFirst(records).filter(r=>sheet.drafts.some(d=>d.recordId===r.id)||!q||ledgerMatches(sheet.kind,r,q)||r.date.includes(q)||dateLabel(r.date).includes(q)).map(r=>{const d=sheet.drafts.find(d=>d.recordId===r.id);return d?sheetDraftRow(d):sheetSavedLedgerRow(r,balances?.get(r.id))}).join('');
}
function renderSheet(){
 if(!sheet)return;
 const kind=sheet.kind,title=sheet.key||kind==='salary'||kind==='receipt'?sheetName():kind==='receivables'?'New party account':'New material account',scroll=modalContext?.type==='sheet'?$('#sheetScroll'):null,scrollLeft=scroll?.scrollLeft||0,scrollTop=scroll?.scrollTop||0;
 const accountInput=(kind==='material'||kind==='receivables')&&!sheet.key?`<div class="account-name-editor"><label for="sheetAccountName">Account name</label><input id="sheetAccountName" type="text" maxlength="100" required value="${esc(sheet.newName||'')}" placeholder="Enter name" aria-label="Account name"></div>`:'';
 const body=`<div class="sheet-content"><div class="account-section-label">${sheetLabels[kind]}</div>${accountInput}${sheetToolbar()}${statementPanel()}${monthDeletePanel()}${kind!=='salary'&&sheet.key?`<input class="history-search" id="sheetSearch" value="${esc(sheet.query)}" placeholder="Search transactions" aria-label="Search transactions">`:''}<div class="sheet-scroll" id="sheetScroll"><table class="records entry-sheet sheet-${kind}"><thead><tr>${sheetHeaders[kind].map(h=>h==='×'?'<th scope="col" class="sheet-multiply" aria-label="Multiply">×</th>':`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody id="sheetRows">${sheetTableRows()||`<tr><td colspan="${sheetHeaders[kind].length}" class="sheet-empty">No entries yet. Click + Add row.</td></tr>`}</tbody></table></div><div id="sheetError" class="sheet-error" role="alert" hidden></div></div>`;
 show(esc(title),body,null,'',{wide:true,back:kind==='receipt'?()=>openLedgerSheet('receivables',ledgerKey(sheetReceipt())):null,context:{type:'sheet',kind,key:sheet.key,id:sheet.id,m:sheet.m}});
 modal.classList.add('sheet-dialog');const sc=$('#sheetScroll');if(sc){sc.scrollLeft=scrollLeft;sc.scrollTop=scrollTop}
 for(const row of modal.querySelectorAll('.sheet-draft'))updateSheetRow(row);
}
function focusSheetDraft(id){
 const rows=[...modal.querySelectorAll('.sheet-draft')],row=id?rows.find(r=>r.dataset.sheetId===id):rows[0];
 if(row){row.scrollIntoView({block:'nearest',inline:'nearest'});row.querySelector('input:not([disabled]):not([readonly]),select:not([disabled])')?.focus({preventScroll:true})}
}
function updateSheetRow(row,changedField=''){
 if(!sheet||!row)return;
 const d=sheet.drafts.find(d=>d.id===row.dataset.sheetId);if(!d)return;
 const get=n=>row.querySelector('[name="'+n+'"]'),val=n=>get(n)?.value??'';
 let due=null;
 if(sheet.kind==='material'){
  const total=syncMaterialDraftTotal(row,d,changedField),give=val('give')===''?0:numericValue(val('give'));
  if(total!==null&&validCash(total)&&validCash(give)&&parseDateInput(val('date')))due=materialDraftBalance(d,parseDateInput(val('date')),cents(give)-cents(total));
 }else if(sheet.kind==='receivables'){
  const method=get('moneyMethod'),upi=get('moneyDetails'),a=get('amount'),old=ledgerRecords(sheet.kind).find(x=>x.id===d.recordId);
  const isUpi=method.value==='upi',hasMethod=!!method.value||!!old&&!old.moneyMethod&&hasPartyAmount(old);
  method.required=!(old&&!old.moneyMethod&&hasPartyAmount(old));upi.disabled=!isUpi;upi.required=false;upi.setCustomValidity('');
  a.disabled=!hasMethod;a.required=hasMethod&&!(isUpi&&isLegacyUpiReference(old)&&upi.value.trim());
  const amount=numericValue(a.value),date=parseDateInput(val('date'));
  const total=hasMethod&&date&&a.value!==''&&validCash(amount)?partyDraftTotal(d,date,amount):hasMethod&&date&&isUpi&&isLegacyUpiReference(old)&&upi.value.trim()?partyDraftTotal(d,date,0):null;
  const out=row.querySelector('[data-sheet-party-total]');if(out){out.textContent=total===null?'—':money(total/100);out.className=total===null?'muted':'party-total'}
  return;
 }else if(sheet.kind==='receipt'){
  const r=sheetReceipt(),old=r.payments.find(x=>x.id===d.recordId),method=get('moneyMethod'),details=get('moneyDetails'),a=get('amount');
  method.required=!old||!!old.method;details.disabled=!method.value;
  const limit=remainingCents(r)+(old?cents(old.amount):0);a.setAttribute('max',String(limit/100));
  const amount=val('amount')===''?0:numericValue(val('amount'));if(validCash(amount))due=limit-cents(amount);
 }else{
  const records=sheetSalary(),salary=numericValue(val('base')),payment=val('payment')===''?0:numericValue(val('payment')),date=parseDateInput(val('date'));
  if(date&&validCash(salary)&&validCash(payment))due=salaryPriorBalance(records,d.recordId,date)+cents(payment)-cents(salary);
 }
 const out=row.querySelector('[data-sheet-pending]');if(out){out.textContent=due===null?'—':(sheet.kind==='material'||sheet.kind==='salary')?signedMaterialMoney(due/100):money(due/100);out.className=due===null?'muted':(sheet.kind==='material'||sheet.kind==='salary')?materialBalanceClass(due):due>0?'negative':'positive'}
}
function addSheetRow(){
 if(!sheet||sheetBusy||!sheet.key&&sheet.kind!=='salary'&&sheet.kind!=='receipt'&&sheet.drafts.length||sheet.kind==='receipt'&&remainingCents(sheetReceipt())<=0)return;
 captureSheetDrafts();const d=makeSheetDraft();sheet.drafts.push(d);renderSheet();focusSheetDraft(d.id);
}
function editSheetRow(id){
 if(!sheet||sheetBusy)return;
 if(sheet.drafts.some(d=>d.recordId===id)){focusSheetDraft(sheet.drafts.find(d=>d.recordId===id).id);return}
 captureSheetDrafts();const d=makeSheetDraft(id);sheet.drafts.push(d);renderSheet();focusSheetDraft(d.id);
}
function cancelSheetRow(id){
 if(!sheet||sheetBusy)return;
 captureSheetDrafts();sheet.drafts=sheet.drafts.filter(d=>d.id!==id);
 if(sheet.kind!=='salary'&&sheet.kind!=='receipt'&&!sheet.key&&!sheet.drafts.length){modal.close();return}
 renderSheet();
}
function readSheetRecord(kind,d,values,key){
 const old=ledgerRecords(kind).find(x=>x.id===d.recordId),f={get:k=>values[k]??null};
 const date=parseDateInput(values.date);
 if(!civilValid(date))throw Error('Enter a valid date.');
 const identity=readLockedIdentity(kind,old,key,sheet.newName);
 const next={id:old?.id||uid(),...identity,date,notes:kind==='receivables'?(old?.notes||''):String(values.notes||'')};
 if(kind==='material'){
  const item=String(values.item||'').trim(),amounts=materialEntryAmounts(values,old);
  if(!item&&!amounts.price&&!amounts.paid)throw Error('Enter a material name or an amount.');
  Object.assign(next,{item,...amounts});
 }else{
  Object.assign(next,readPartyRecordMoney(f,old),{partyName:String(values.partyName||'').trim(),payments:old?[...old.payments]:[]});
  validateReceivables([next],new Set(state.people.map(p=>p.id)));
 }
 return next;
}
function readSalaryRow(d,v){
 const rows=sheetSalary(),old=rows.find(r=>r.id===d.recordId),salary=zeroBalancePaise(v.base)/100,amount=zeroBalancePaise(v.payment)/100,date=parseDateInput(v.date);
 if(!date)throw Error('Enter a valid date in DD/MM/YYYY format.');
 if(![salary,amount].every(validCash))throw Error('Enter valid non-negative amounts.');
 if(!salary&&!amount&&!old)throw Error('Enter a salary or payment amount.');
 const next={...(old||{id:uid()}),date,...salaryAmountsFromTotal(salary,old),amount};
 return old?rows.map(x=>x.id===old.id?next:x):[...rows,next];
}
function readReceiptRow(d,v){
 const r=sheetReceipt(),old=r.payments.find(x=>x.id===d.recordId),limit=remainingCents(r)+(old?cents(old.amount):0);
 const amount=balancePaise(v.amount)/100,date=parseDateInput(v.date);
 if(!validCash(amount)||amount<=0||cents(amount)>limit||!civilValid(date))throw Error('Enter a valid date and payment within the remaining balance.');
 const info=readPartyMoney({get:k=>v[k]??null},!old||!!old.method);
 return {id:old?.id||uid(),amount,date,...info};
}
function fillReceiptSheet(id){
 if(!sheet||sheet.kind!=='receipt')return;
 const d=sheet.drafts.find(x=>x.id===id),row=[...modal.querySelectorAll('.sheet-draft')].find(x=>x.dataset.sheetId===id);
 if(!d||!row)return;
 const r=sheetReceipt(),old=r.payments.find(x=>x.id===d.recordId),limit=remainingCents(r)+(old?cents(old.amount):0);
 setNumberField(row.querySelector('[name="amount"]'),limit/100);updateSheetRow(row);
}
function sheetError(message){const el=$('#sheetError');if(el){el.textContent=message;el.hidden=false}toast(message)}
async function saveSheetRow(id,e){
 if(sheetBusy||e.detail<=0||!sheet)return;
 const row=[...modal.querySelectorAll('.sheet-draft')].find(r=>r.dataset.sheetId===id),d=sheet.drafts.find(x=>x.id===id);
 if(!row||!d)return;
 if((sheet.kind==='material'||sheet.kind==='receivables')&&!sheet.key){const n=$('#sheetAccountName');if(n&&!n.reportValidity())return}
 updateSheetRow(row);
 for(const el of row.querySelectorAll('[data-number]'))validateNumberField(el);
 for(const el of row.querySelectorAll('[data-date]'))validateDateField(el,true);
 for(const el of row.querySelectorAll('input,select,textarea'))if(!el.disabled&&!el.reportValidity())return;
 captureSheetDrafts();const before=structuredClone(state),kind=sheet.kind,previousKey=sheet.key;
 sheetBusy=true;modal.inert=true;
 try{
  if(kind==='salary'){
   const next=readSalaryRow(d,d.values);
   saveSalaryRows(sheet.id,next);
  }else if(kind==='receipt'){
   const r=sheetReceipt(),next=readReceiptRow(d,d.values),old=r.payments.find(x=>x.id===d.recordId);
   if(old)Object.assign(old,next);else r.payments.push(next);
  }else{
   const next=readSheetRecord(kind,d,d.values,sheet.key),list=ledgerRecords(kind),old=list.find(x=>x.id===d.recordId);
   if(old&&ledgerKey(next)!==sheet.key&&ledgerGroup(kind,sheet.key)?.records.length===1&&sheet.drafts.length>1)throw Error('Save or cancel the other rows before moving the last saved entry to another person.');
   if(old)Object.assign(old,next);else list.push(next);
   if(!sheet.key)sheet.key=ledgerKey(next);
  }
  try{await persist()}catch(err){state=before;sheet.key=previousKey;throw err}
  sheet.drafts=sheet.drafts.filter(x=>x.id!==id);render();if(kind!=='salary'&&sheet.key&&!ledgerGroup(kind,sheet.key)&&!contactSet(sheet.key)&&!sheet.key.startsWith('e:')&&!sheet.drafts.length){modal.close();toast('Row saved');return}renderSheet();toast('Row saved');
 }catch(err){sheetError(err.message||'Could not save row')}
 finally{sheetBusy=false;modal.inert=false}
}
async function deleteSalaryRow(id){
 if(sheetBusy||!sheet||sheet.kind!=='salary')return;
 const records=sheetSalary(),old=records.find(x=>x.id===id);
 if(!old)return;
 if(!confirm('Delete this salary and payment row? The running balance will be recalculated.'))return;
 captureSheetDrafts();
 const before=structuredClone(state);sheetBusy=true;modal.inert=true;
 try{
  saveSalaryRows(sheet.id,records.filter(x=>x.id!==id));
  try{await persist()}catch(err){state=before;throw err}
  sheet.drafts=sheet.drafts.filter(d=>d.recordId!==id);render();renderSheet();toast('Payment deleted');
 }catch(err){sheetError(err.message||'Could not delete payment')}
 finally{sheetBusy=false;modal.inert=false}
}

modal.addEventListener('cancel',e=>{if(sheetBusy||window.SorterDesktopCloud?.busyRestore()||!allowLeaveSheet())e.preventDefault()});
document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.disabled)return;if(b.dataset.nav){navigate(b.dataset.nav);return}let {action,id,value,month:m,doc}=b.dataset;if(!action)return;let p=person(id);switch(action){case 'open-date-picker':openDatePicker(b);break;case 'save-form':saveFormByClick(b,e);break;case 'close':if(!sheetBusy&&!window.SorterDesktopCloud?.busyRestore()&&allowLeaveSheet())modal.close();break;case 'salary-sheet':openSalarySheet(id);break;case 'sheet-add':addSheetRow();break;case 'sheet-edit':editSheetRow(id);break;case 'sheet-save':saveSheetRow(b.dataset.sheetId,e);break;case 'sheet-fill-receipt':fillReceiptSheet(b.dataset.sheetId);break;case 'sheet-cancel':cancelSheetRow(b.dataset.sheetId);break;case 'sheet-delete-salary':deleteSalaryRow(id);break;case 'month-delete-toggle':toggleMonthDelete();break;case 'month-delete-confirm':deleteSelectedMonths();break;case 'statement-toggle':toggleStatement();break;case 'statement-print':printStatement();break;case 'back-modal':if(modalBack)modalBack();else modal.close();break;case 'employee-history':employeeHistory(id);break;case 'ledger-history':showLedgerHistory(b.dataset.kind,b.dataset.key);break;case 'new-ledger':openLedgerSheet(b.dataset.kind,'',true);break;case 'continue-ledger':openLedgerSheet(b.dataset.kind,b.dataset.key,true);break;case 'export':backup();break;case 'restore':$('#restoreFile').click();break;case 'persistent':(async()=>{try{let ok=await navigator.storage?.persist?.();toast(ok?'Persistent storage granted':'Browser did not grant persistent storage. Keep backups.')}catch{toast('Persistent storage not available')}})();break;case 'add-person':editPerson();break;case 'edit-person':if(allowLeaveSheet())editPerson(id);break;case 'fill-employee-paid':fillEmployeePaid($('#editForm'));break;case 'employee-delete-menu':employeeDeleteMenu(id);break;case 'delete-person':deleteEmployee(id);break;case 'delete-person-detail':deletePersonDetail(id,value);break;case 'rename-employee':{const e=$('#employeeNameEditor');if(e){e.hidden=false;e.querySelector('input')?.focus()}break;}case 'archive':if(p.archived){p.archived=false;delete p.archivedDate;modal.close();changed()}else if(confirm(`Archive ${p.name}? Existing records are retained.`)){p.archived=true;p.archivedDate=today();modal.close();changed()}break;case 'toggle-material-totals':toggleMaterialTotals(b);break;case 'toggle-employee-totals':toggleEmployeeTotals(b);break;case 'add-material':chooseLedgerEntry('material');break;case 'edit-material':openLedgerSheet('material','',false,id);break;case 'delete-material':deleteMaterial(id);break;case 'add-receivable':chooseLedgerEntry('receivables');break;case 'edit-receivable':openLedgerSheet('receivables','',false,id);break;case 'receive-payment':editReceipt(id);break;case 'settle-receivable':settleReceivable(id);break;case 'fill-receipt-balance':{const f=$('#editForm');setNumberField(f.elements.amount,value);f.elements.amount.dispatchEvent(new Event('input',{bubbles:true}));break}case 'receivable-history':showReceipts(id);break;case 'edit-receipt':editReceipt(id,doc);break;case 'delete-receipt':removeReceipt(id,doc);break;case 'delete-receivable':removeReceivable(id);break;case 'documents':documents(id);break;case 'download-doc':{let d=p.docs.find(x=>x.id===doc);if(d){let bytes=Uint8Array.from(atob(d.data.split(',')[1]),c=>c.charCodeAt(0));download(new Blob([bytes],{type:'application/octet-stream'}),d.name)}break}case 'delete-doc':if(p&&p.docs.some(x=>x.id===doc)&&confirm('Delete this attachment?')){commitDeletion(()=>{p.docs=p.docs.filter(x=>x.id!==doc)},()=>documents(id))}break;}});
document.addEventListener('change',async e=>{let t=e.target;if(t.id==='statementMode'){changeStatementMode(t.value);return}if(t.matches?.('[data-statement-month]')){changeStatementMonth(t);return}if(t.matches?.('[data-delete-month]')){changeMonthDelete(t);return}const draft=t.closest?.('.sheet-draft');if(draft){updateSheetRow(draft,t.name);return}if(t.id==='month'){if(!t.value||!t.validity.valid||t.value>today().slice(0,7)){t.value=month;toast('Choose a valid month no later than the current month (IST).');return}month=t.value;render()}if(t.id==='restoreFile'&&t.files[0]){await restore(t.files[0]);t.value=''}if(t.id==='docUpload'){let p=person(t.dataset.id);try{for(let f of t.files){if(f.size>10*1024*1024){toast(`${f.name} is over 10 MB`);continue}let data=await new Promise((resolve,reject)=>{let reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f)});p.docs.push({id:uid(),name:f.name,size:f.size,data})}changed();documents(p.id)}catch{toast('Could not attach file')}}});
document.addEventListener('input',e=>{let t=e.target;const draft=t.closest?.('.sheet-draft');if(draft){updateSheetRow(draft,t.name);return}if(t.id==='sheetSearch'&&sheet&&modalContext?.type==='sheet'){const caret=t.selectionStart;captureSheetDrafts();sheet.query=t.value;renderSheet();const next=$('#sheetSearch');next.focus();next.setSelectionRange(caret,caret);return}if(t.form?.querySelector('[data-opening-result]')){if(balanceKeys.includes(t.name)){syncOpeningBalance(t.form,t.name);return}}if(t.dataset.noteId){let p=person(t.dataset.noteId);if(p){p.notes=t.value;resizeNote(t);persist().catch(()=>{})}return}if(t.id==='historySearch'&&modalContext?.type==='ledger'){
 const {kind,key}=modalContext,q=t.value.trim().toLowerCase();
 const list=newestFirst(ledgerRecords(kind).filter(r=>ledgerKey(r)===key&&(ledgerMatches(kind,r,q)||r.date.includes(q)||dateLabel(r.date).includes(q))));
 const tbody=$('#modal .history-table tbody');
 if(tbody)tbody.innerHTML=list.length?(kind==='material'?materialHistoryRows(list):partyHistoryRows(list)):'<tr><td colspan="'+7+'" class="muted">No matching transactions.</td></tr>';
 return
 }if(t.id==='groupPickerSearch'&&modalContext?.type==='picker'){const kind=modalContext.kind,q=t.value.toLowerCase();$('#groupPickerList').innerHTML=groupPickerRows(kind,continuableGroups(kind).filter(g=>(g.name+' '+g.detail).toLowerCase().includes(q)));return}if(e.target.id==='search'){let caret=e.target.selectionStart;search=e.target.value;render();let n=$('#search');n.focus();n.setSelectionRange(caret,caret)}});
function resizeNote(t){t.style.height='auto';t.style.height=Math.max(100,t.scrollHeight+2)+'px'}
document.addEventListener('focusin',e=>{if(e.target.matches('.employee-note'))resizeNote(e.target)});
document.addEventListener('focusout',e=>{if(e.target.matches('.employee-note'))e.target.style.height=''});
function refreshIndiaDate(){let now=today();if(now===lastIndiaDay||!db||modal.open||document.activeElement?.matches('input,textarea,select'))return;let previous=lastIndiaDay;lastIndiaDay=now;if(month===previous.slice(0,7))month=now.slice(0,7);render()}
setInterval(refreshIndiaDate,15000);window.addEventListener('focus',refreshIndiaDate);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshIndiaDate()});
$('#settings').addEventListener('click',settings);window.addEventListener('hashchange',()=>{let r=location.hash.slice(1);if(r==='salary')r='employees';if(r==='party')r='receivables';if(r==='analytics'){history.replaceState(null,'','#dashboard');r='dashboard'}if(views[r]&&r!==route){route=r;selectedPerson=null;search='';render()}});
(async()=>{try{db=await openDB();state=(await read())||fresh();if(state.receivables===undefined)state.receivables=[];let r=location.hash.slice(1);if(r==='salary'){r='employees';history.replaceState(null,'','#employees')}if(r==='party'){r='receivables';history.replaceState(null,'','#receivables')}if(r==='analytics'){r='dashboard';history.replaceState(null,'','#dashboard')}route=views[r]?r:'dashboard';render();$('#saveStatus').textContent='✓ Local database ready';window.SorterLocalReady=true;window.dispatchEvent(new Event('sorter-local-ready'));if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(r=>r.active?.postMessage('warm-fonts')).catch(()=>{});}catch(e){app.innerHTML='<div class="empty"><h2>Local storage unavailable</h2><p>Open Sorter on a local web server or HTTPS in Chrome or Edge, with site storage enabled.</p></div>';$('#saveStatus').textContent='Storage unavailable';console.error(e)}})();
