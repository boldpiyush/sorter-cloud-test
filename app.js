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
 if(!/^-?\d*(?:\.\d*)?$/.test(raw))return String(value);
 const negative=raw.startsWith('-'),body=negative?raw.slice(1):raw,dot=body.indexOf('.'),whole=dot<0?body:body.slice(0,dot),fraction=dot<0?'':body.slice(dot);
 const grouped=whole.length>3?whole.slice(0,-3).replace(/\B(?=(\d{2})+(?!\d))/g,',')+','+whole.slice(-3):whole;
 return (negative?'-':'')+grouped+fraction;
}
function validateNumberField(el){
 if(el.disabled||el.readOnly){el.setCustomValidity('');return true}
 const raw=ungroup(el.value),get=k=>el.getAttribute?.(k),n=numericValue(raw),min=get('min'),max=get('max'),step=get('step');
 let error='';
 if(raw===''){if(el.required)error='Enter an amount.'}
 else if(!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)||!Number.isFinite(n))error='Enter a valid number.';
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
function setNumberField(el,value){el.value=formatIndianInput(value);validateNumberField(el)}
const amt=n=>Math.round((numericValue(n)||0)*100)/100;
const fresh=()=>({version:1,people:[],purchases:[],attendance:{},payroll:{},receivables:[]});
let state=fresh(),db,route='dashboard',day=today(),month=today().slice(0,7),year=today().slice(0,4),period='month',search='',expanded=new Set(),selectedPerson=null,toastTimer,writeQueue=Promise.resolve(),writing=false;
const pages={dashboard:'Dashboard',employees:'Employees',material:'Material',receivables:'Party'};
const icons={save:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 3h13l4 4v14H3V3z"/><path d="M7 3v7h10V3M7 21v-7h10v7"/></svg>',plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3v18M3 12h18"/></svg>'};
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3200)}
// Never open another account's local database. The original V18 store is untouched.
let revision=null,dirty=false,generation=0,cloudBusy=false,cloudBlocked=false,started=false,syncTimer;
function openDB(){return new Promise((res,rej)=>{let r=indexedDB.open('sorter-cloud-v1-'+SorterCloud.user().id,1);r.onupgradeneeded=()=>r.result.createObjectStore('workspace');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function read(){return new Promise((res,rej)=>{let r=db.transaction('workspace').objectStore('workspace').get('main');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function cloudStatus(message){$('#saveStatus').textContent=message}
function queueLocal(snapshot){writeQueue=writeQueue.catch(()=>{}).then(()=>new Promise((res,rej)=>{let tx=db.transaction('workspace','readwrite');tx.objectStore('workspace').put(snapshot,'main');tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)}));return writeQueue}
function persist(){dirty=true;generation++;const snapshot={data:structuredClone(state),revision,dirty:true};cloudStatus('Saving locally…');return queueLocal(snapshot).then(()=>{cloudStatus(cloudBlocked?'✓ Saved locally · cloud conflict':'✓ Saved locally · waiting for cloud');scheduleSync()}).catch(e=>{cloudBlocked=true;cloudStatus('⚠ Local save failed — export a backup now');toast('Local save failed. Export a backup.');throw e})}
function scheduleSync(){clearTimeout(syncTimer);syncTimer=setTimeout(syncCloud,800)}
async function syncCloud(){
 if(!started||!dirty||cloudBusy||cloudBlocked)return;
 cloudBusy=true;const sentGeneration=generation;const snapshot=structuredClone(state);const expected=revision;
 try{
  await writeQueue;cloudStatus('Syncing to cloud…');
  const next=await SorterCloud.save(snapshot,expected);revision=next;
  if(sentGeneration===generation)dirty=false;
  await queueLocal({data:structuredClone(state),revision,dirty});
  cloudStatus(dirty?'✓ Saved locally · waiting for cloud':'✓ Saved locally & synced');
 }catch(e){
  if(e.conflict||e.status===409){cloudBlocked=true;cloudStatus('⚠ Cloud conflict — local data retained');toast('Cloud conflict. Export a backup before resolving.')}
  else{cloudStatus('✓ Local data retained · cloud pending: '+e.message)}
 }finally{cloudBusy=false;if(dirty&&!cloudBlocked&&sentGeneration!==generation)scheduleSync()}
}
window.addEventListener('online',()=>scheduleSync());
setInterval(()=>{if(dirty&&!cloudBlocked)syncCloud()},20000);
async function reloadCloud(){
 if(cloudBusy)return toast('Wait for synchronization to finish.');
 if(!confirm('Replace this account’s local records with the cloud copy? Export a backup first.'))return;
 try{cloudBusy=true;const before=generation;const row=await SorterCloud.load();if(before!==generation)throw Error('Local changes detected; retry after saving.');if(!row)throw Error('No cloud copy exists. Local data retained.');const next=validate(row.data);
 await queueLocal({data:next,revision:row.revision,dirty:false});state=next;revision=row.revision;dirty=false;cloudBlocked=false;generation++;modal.close();render();cloudStatus('✓ Synced from cloud');toast('Cloud copy loaded')}
 catch(e){toast(e.message)}finally{cloudBusy=false}
}
function changed(){render();return persist().catch(()=>{})}
const person=id=>state.people.find(p=>p.id===id);
const name=id=>person(id)?.name||'Unknown person';
const salaried=p=>p.mode!=='custom';
const active=p=>!p.archived;
const payrollKey=(id,m)=>id+'|'+m;
function eligible(p,m){return (!p.joined||p.joined.slice(0,7)<=m)&&(!p.archivedDate||p.archivedDate.slice(0,7)>=m)}
function pay(p,m){return state.payroll[payrollKey(p.id,m)]||{base:salaried(p)&&eligible(p,m)?p.salary:0,extras:0,paid:0,notes:''}}
function payDue(r){return amt(r.base+r.extras-r.paid)}
const pencil='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20z"/></svg>';
const validPhoto=v=>typeof v==='string'&&v.length<=1500000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
function avatar(photo){return `<span class="avatar${validPhoto(photo)?' has-photo':''}">${validPhoto(photo)?`<img src="${esc(photo)}" alt="">`:''}</span>`}
function personCell(p){return `<div class="person">${avatar(p.photo)}<div><div class="person-name"><b>${esc(p.name)}</b></div>${p.archived?'<div style="margin-top:5px"><span class="pill">Archived</span></div>':''}</div></div>`}
function header(title,sub,add=''){return `<div class="pagehead"><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="tools">${add?`<button class="iconbtn" data-action="${add}" aria-label="Add person" title="Add person">${icons.plus}</button>`:''}</div></div>`}
function empty(t,desc,action,label){return `<div class="empty"><h2>${t}</h2><p>${desc}</p>${action?`<button class="primary" data-action="${action}">${label}</button>`:''}</div>`}
function metric(label,value,detail=''){return `<div class="metric"><div class="label">${label}</div><div class="value">${value}</div><small>${detail}</small></div>`}
function table(headers,rows){return `<div class="tablewrap"><table class="records"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`}
function dashboard(){
 const people=state.people.filter(active),m=today().slice(0,7),salary=state.people.filter(p=>eligible(p,m)&&(salaried(p)||state.payroll[payrollKey(p.id,m)])).map(p=>pay(p,m)),materialBalance=materialTotals(state.purchases).pending;
 return header('Dashboard',dateLabel(today()))+`<div class="body"><div class="cards dashboard-cards">${metric('Active people',people.length,'Employee and custom records')}${metric('Salary pending',money(salary.reduce((a,r)=>a+Math.max(0,payDue(r)),0)),'Current month')}${metric('Money to receive',money(receivableTotals(state.receivables).due),'Owed to the company')}${metric('Material pending',money(materialBalance),materialBalance<0?'Net excess credit':'Debit − Credit')}</div><div class="split dashboard-panels"><div class="panel"><h2>Employees</h2><p class="muted">Manage employee balances, advances and payments.</p><button class="primary" data-nav="employees">Open employee board</button></div><div class="panel"><h2>Material</h2><p class="muted">Track material quantities, debit and credit.</p><button data-nav="material">Open material ledger</button></div><div class="panel"><h2>Party</h2><p class="muted">Track party balances and payment methods.</p><button data-nav="receivables">Open Party ledger</button></div></div></div>`;
}
function salarySummary(r){return `<span class="dot ${payDue(r)<=0?'green':'amber'}"></span>${money(amt(r.base+r.extras))}<div class="muted salary-summary">${payDue(r)>0?'Pending '+money(payDue(r)):payDue(r)<0?'Overpaid '+money(-payDue(r)):'Paid'}</div>`}
function deleteButton(action,id,label="Delete"){return `<button type="button" class="mini danger delete-action" data-action="${action}" data-id="${id}">${label}</button>`}
function employees(){
 const list=state.people.filter(p=>[p.name,p.job||''].some(v=>v.toLowerCase().includes(search.toLowerCase())));
 const rows=list.map(p=>{
  const r=pay(p,month),hasSalary=salaried(p)||state.payroll[payrollKey(p.id,month)];
  return `<tr><td class="namecell">${personCell(p)}</td><td>${esc(p.job||'—')}</td><td><div data-salary-summary="${p.id}">${hasSalary?salarySummary(r):'Custom'}</div></td><td class="notes-cell"><textarea class="employee-note" data-note-id="${p.id}" aria-label="Notes for ${esc(p.name)}" rows="1" placeholder="Write something here…">${esc(p.notes)}</textarea></td><td><div class="inline employee-actions"><button type="button" class="mini" data-action="employee-history" data-id="${p.id}">History</button><button type="button" class="mini" data-action="edit-person" data-id="${p.id}">Edit</button>${deleteButton('employee-delete-menu',p.id)}</div></td></tr>`;
 }).join('');
 const monthLabel=civil(month+'-01').toLocaleDateString('en-IN',{timeZone:'UTC',month:'long',year:'numeric'});
 return header('Employees Data',monthLabel,'add-person')+`<div class="body"><div class="filters"><input class="search" id="search" placeholder="Search name or job title" value="${esc(search)}" aria-label="Search employees"><label>Salary month <input type="month" id="month" value="${month}" max="${today().slice(0,7)}" aria-label="Salary month"></label></div>${list.length?table(['Name','Job title','Salary','Notes','Action'],rows):empty(search?'No matching people':'No people added yet',search?'Try another name or job title.':'Add a worker, co-worker or any custom person.','add-person','+ Add person')}</div>`;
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
function receivableTotals(list){let a=0,b=0;for(const r of list){if(hasPartyAmount(r)){a+=cents(r.amount);b+=receiptCents(r)}}return {total:a/100,received:b/100,due:(a-b)/100}}
// Material ledger: optional quantity factors; Debit is cost and Credit is payment.
const MAX_QTY=10000000;
const validQty=n=>n===undefined||n===null||(typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=MAX_QTY);
const qtyValue=v=>v===''||v===null||v===undefined?null:numericValue(v);
const qtyFormat=n=>n===null||n===undefined?'—':new Intl.NumberFormat('en-IN',{maximumFractionDigits:12,useGrouping:true}).format(n);
const quantityTotal=r=>r.qty1==null||r.qty2==null?null:r.qty1*r.qty2;
const materialPendingCents=r=>cents(r.price)-cents(r.paid);
const materialPartyName=r=>r.personId?name(r.personId):(r.contact||'');
function materialTotals(list){
 let debit=0,credit=0;
 for(const r of list){debit+=cents(r.price);credit+=cents(r.paid)}
 return {debit:debit/100,credit:credit/100,pending:(debit-credit)/100};
}
function materialStatus(r){
 const due=materialPendingCents(r);
 if(r.price===0&&r.paid===0)return '<span class="pill">No balance</span>';
 return `<span class="receivable-status ${due>0?'pending':'paid'}">${due>0?'Pending':due<0?'Excess credit':'✓ Fully paid'}</span>`;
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
const recordDateOrder=(a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id);
function buildLedgerGroups(records){
 const groups=new Map();
 for(const r of records){
  const key=ledgerKey(r);
  if(!groups.has(key))groups.set(key,{key,name:recordName(r),personId:r.personId||'',contact:r.contact||'',groupId:r.groupId||'',records:[]});
  groups.get(key).records.push(r);
 }
 const list=[...groups.values()];
 for(const g of list){g.records.sort(recordDateOrder);g.latest=g.records[0].date;g.first=g.records.at(-1).date;}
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
  g.detail=p?(p.job?'Employee · '+p.job:'Employee')+(p.archived?' · Archived':''):g.key.startsWith('u:')?'Unassigned record':'Custom contact';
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
 const fields=kind==='material'?[recordName(r),r.item,r.notes]:[recordName(r),r.notes,partyMethodLabel(r.moneyMethod),r.moneyDetails,...r.payments.flatMap(p=>[partyMethodLabel(p.method),p.details])];
 return fields.some(v=>String(v||'').toLowerCase().includes(q));
}
function matchingLedgerGroups(kind,q){return ledgerGroups(kind).filter(g=>g.records.some(r=>ledgerMatches(kind,r,q)))}
function groupButton(action,kind,key,label,cls='mini'){return '<button type="button" class="'+cls+'" data-action="'+action+'" data-kind="'+kind+'" data-key="'+esc(key)+'">'+label+'</button>'}
function groupNameCell(kind,g){return '<button type="button" class="group-name" data-action="ledger-history" data-kind="'+kind+'" data-key="'+esc(g.key)+'"><b>'+esc(g.name)+'</b><span>'+esc(g.detail)+'</span></button>'}
function groupActions(kind,g){return '<div class="inline group-actions">'+groupButton('ledger-history',kind,g.key,'View history')+(g.key.startsWith('u:')?'':groupButton('continue-ledger',kind,g.key,'+ Add entry','primary mini'))+'</div>'}
function groupIdentityFields(kind,r,initialKey){
 const groups=contactSets(),key=initialKey|| (r.id?ledgerKey(r):'');
 const opts=[['','New custom name'],...state.people.filter(p=>active(p)||key==='e:'+p.id||groups.some(g=>g.personId===p.id)).map(p=>{
  const g=groups.find(x=>x.personId===p.id);return ['e:'+p.id,p.name+' · '+(g?g.detail:p.job||'Employee')];
 }),...groups.filter(g=>!g.personId&&!g.key.startsWith('u:')).map(g=>[g.key,g.name+' · '+g.detail])];
 if(key.startsWith('u:'))opts.push([key,'No name (existing record)']);
 return field('Name',select('personId',opts,key),true)+field('Custom name',input('contact',!key?r.contact||'':'','text','maxlength="100" placeholder="Enter a name"'),true);
}
function bindGroupIdentity(form){
 const s=form.elements.personId,c=form.elements.contact;
 const update=()=>{const custom=!s.value;c.closest('label').hidden=!custom;c.disabled=!custom;c.required=custom};
 s.addEventListener('change',update);update();
}
function readGroupIdentity(kind,f,old){
 const selection=String(f.get('personId')||''),contact=String(f.get('contact')||'').trim();
 if(selection.startsWith('e:')){
  const id=selection.slice(2);if(!person(id))throw Error('Select a valid employee.');
  return {personId:id,contact:'',groupId:undefined};
 }
 if(selection){
  const g=selection.startsWith('u:')?ledgerGroup(kind,selection):contactSet(selection);
  if(!g||g.personId||g.key.startsWith('u:')&&(!old||ledgerKey(old)!==g.key))throw Error('Choose a valid existing contact.');
  return {personId:'',contact:old&&ledgerKey(old)===selection?old.contact||'':g.contact,groupId:g.groupId||undefined};
 }
 if(!contact||contact.length>100)throw Error('Enter a custom name.');
 if(contactSets().some(g=>normalizedContact(g.name)===normalizedContact(contact))||state.people.some(p=>normalizedContact(p.name)===normalizedContact(contact))){
  if(!confirm('A person with this name already exists. Create a separate contact? Choose Cancel and select the existing name to continue their history.'))throw Error('Select the existing person or choose a different name.');
 }
 return {personId:'',contact,groupId:uid()};
}
function chooseLedgerEntry(kind){
 const groups=contactSets().filter(g=>!g.key.startsWith('u:'));
 show('Add '+ledgerTitle(kind).toLowerCase()+' entry',`<div class="ledger-choice"><div><h3>Continue an existing person</h3><p class="muted">Add another transaction to their history.</p></div><button type="button" class="primary" data-action="new-ledger" data-kind="${kind}">+ New person</button></div>${groups.length?'<input class="group-picker-search" id="groupPickerSearch" placeholder="Find an existing person" aria-label="Find an existing person"><div class="group-picker-list" id="groupPickerList">'+groupPickerRows(kind,groups)+'</div>':'<p class="muted">No existing transaction histories. Add a new person to get started.</p>'}`,null,'',{context:{type:'picker',kind}});
}
function groupPickerRows(kind,groups){
 const counts=new Map(ledgerGroups(kind).map(g=>[g.key,g.records.length]));
 return groups.length?groups.map(g=>'<div class="group-picker-row"><div><b>'+esc(g.name)+'</b><small>'+esc(g.detail)+' · '+entryCount(counts.get(g.key)||0)+' in '+ledgerTitle(kind)+'</small></div>'+groupButton('continue-ledger',kind,g.key,'Continue','mini')+'</div>').join(''):'<p class="muted">No matching people.</p>';
}
function materialHistoryRows(list){
 return list.map(r=>`<tr><td class="nowrap">${dateLabel(r.date)}</td><td><b>${esc(r.item)}</b>${r.notes?'<div class="muted history-notes">'+esc(r.notes)+'</div>':''}</td><td class="nowrap number-cell">${qtyFormat(quantityTotal(r))}</td><td class="nowrap number-cell">${money(r.price)}</td><td class="nowrap number-cell">${money(r.paid)}</td><td class="nowrap"><b class="${materialPendingCents(r)>0?'negative':'positive'}">${money(materialPendingCents(r)/100)}</b>${materialStatus(r)}</td><td><div class="inline material-actions"><button class="mini" data-action="edit-material" data-id="${r.id}">Edit</button>${deleteButton('delete-material',r.id)}</div></td></tr>`).join('');
}
function partyHistoryRows(list){
 return list.map(r=>`<tr><td class="nowrap">${dateLabel(r.date)}</td><td>${partyMoneyCell(r)}${r.notes?'<div class="muted history-notes">'+esc(r.notes)+'</div>':''}</td><td class="nowrap">${hasPartyAmount(r)?money(r.amount):'—'}</td><td class="positive nowrap">${hasPartyAmount(r)?money(receiptCents(r)/100):'—'}</td><td class="nowrap"><b class="${!hasPartyAmount(r)?'muted':remainingCents(r)>0?'negative':'positive'}">${hasPartyAmount(r)?money(remainingCents(r)/100):'—'}</b>${partyStatus(r)}</td><td><div class="inline receivable-actions">${remainingCents(r)>0?`<button class="primary mini" data-action="receive-payment" data-id="${r.id}">+ Receive</button><button class="mini settle-button" data-action="settle-receivable" data-id="${r.id}">Fully paid</button>`:''}${hasPartyAmount(r)?`<button class="mini" data-action="receivable-history" data-id="${r.id}">Payments</button>`:''}<button class="mini" data-action="edit-receivable" data-id="${r.id}">Edit</button>${deleteButton('delete-receivable',r.id)}</div></td></tr>`).join('');
}
function showLedgerHistory(kind,key){
 const g=ledgerGroup(kind,key),contact=contactSet(key),p=key.startsWith('e:')?person(key.slice(2)):null;
 if(!g&&!p&&!contact){modal.close();return}
 const list=g?.records||[],title=p?.name||contact?.name||g.name;
 const body=`<div class="history-top"><div><b>${entryCount(list.length)}</b><span class="muted">${esc(g?.detail||contact?.detail||'Employee')}${g?' · '+dateLabel(g.first)+' – '+dateLabel(g.latest):''}</span></div>${key.startsWith('u:')?'':groupButton('continue-ledger',kind,key,'+ Add entry','primary')}</div>${!key.startsWith('u:')?`<div class="history-tabs">${['material','receivables'].map(k=>groupButton('ledger-history',k,key,ledgerTitle(k)+' ('+(ledgerGroup(k,key)?.records.length||0)+')',k===kind?'history-tab active':'history-tab')).join('')}</div>`:''}${list.length?`<input class="history-search" id="historySearch" placeholder="Search this history by date or ${kind==='material'?'material':'payment details'}" aria-label="Search this history"><div class="history-table">${kind==='material'?table(['Date','Material name','Total qty','Debit','Credit','Pending','Action'],materialHistoryRows(list)):table(['Date','Money / work','Amount','Received','Pending','Action'],partyHistoryRows(list))}</div>`:'<div class="empty"><h2>No entries yet</h2><p>Add a transaction to start this history.</p></div>'}`;
 show(esc(title)+' · '+ledgerTitle(kind)+' history',body,null,'',{wide:true,context:{type:'ledger',kind,key}});
}
function employeeHistory(id){
 if(!person(id))return;
 const key='e:'+id;
 showLedgerHistory(!ledgerGroup('material',key)&&ledgerGroup('receivables',key)?'receivables':'material',key);
}

function material(){
 const t=materialTotals(state.purchases),list=matchingLedgerGroups('material',search.toLowerCase());
 const rows=list.map(g=>{
  const a=materialTotals(g.records);
  return `<tr><td>${groupNameCell('material',g)}</td><td class="nowrap"><b>${entryCount(g.records.length)}</b></td><td class="nowrap">${dateLabel(g.latest)}</td><td class="nowrap number-cell">${money(a.debit)}</td><td class="nowrap number-cell">${money(a.credit)}</td><td class="nowrap"><b class="${a.pending>0?'negative':'positive'}">${money(a.pending)}</b></td><td>${groupActions('material',g)}</td></tr>`;
 }).join('');
 return `<div class="pagehead"><div><h1>Material</h1><div class="sub">Material ledger</div></div><button class="primary" data-action="add-material">+ Add material</button></div><div class="body"><div class="cards material-cards">${metric('Total debit',money(t.debit))}${metric('Total credit',money(t.credit))}${metric('Pending balance',money(t.pending),t.pending<0?'Net excess credit':'Debit − Credit')}</div><div class="filters"><input class="search" id="search" placeholder="Search name or material" value="${esc(search)}" aria-label="Search name or material"></div>${list.length?table(['Name','Transactions','Latest entry','Debit','Credit','Pending','Action'],rows):empty(search?'No matching material':'No material records',search?'Try another name or material.':'Add your first material record.','add-material','+ Add material')}</div>`;
}
function parseMaterialAmounts(values){
 const q1=qtyValue(values.qty1),q2=qtyValue(values.qty2);
 const debit=values.debit===''||values.debit==null?0:numericValue(values.debit);
 const credit=values.credit===''||values.credit==null?0:numericValue(values.credit);
 if(!validQty(q1)||!validQty(q2))throw Error('Enter valid non-negative quantities (or leave them blank).');
 if(!validCash(debit)||!validCash(credit))throw Error('Enter valid non-negative Debit and Credit amounts with up to two decimal places.');
 return {qty1:q1,qty2:q2,price:debit,paid:credit};
}
function updateMaterialPreview(form){
 const fields=form.elements,quantity=form.querySelector('[data-quantity-total]'),price=form.querySelector('[data-material-pending]');
 const q1=qtyValue(fields.qty1.value),q2=qtyValue(fields.qty2.value);
 const quantitiesValid=validQty(q1)&&validQty(q2)&&fields.qty1.validity.valid&&fields.qty2.validity.valid;
 // The total field stays blank until both optional factors are supplied.
 quantity.value=quantitiesValid&&q1!==null&&q2!==null?qtyFormat(q1*q2):'';
 const debit=fields.debit.value===''?0:numericValue(fields.debit.value),credit=fields.credit.value===''?0:numericValue(fields.credit.value);
 const cashValid=validCash(debit)&&validCash(credit)&&fields.debit.validity.valid&&fields.credit.validity.valid;
 const pending=cashValid?cents(debit)-cents(credit):null,emptyAmounts=fields.debit.value===''&&fields.credit.value==='';
 price.value=cashValid&&!emptyAmounts?money(pending/100):'';
 const status=form.querySelector('[data-material-balance-status]');
 status.textContent=emptyAmounts?'':pending===null?'Check Debit and Credit':pending<0?'Excess credit':pending===0?'Fully paid':'Pending';
 status.className='material-balance-status '+(pending===null||emptyAmounts?'muted':pending>0?'negative':'positive');
}
function editMaterial(id,initialKey="",back=null){
 const old=state.purchases.find(r=>r.id===id);
 const r=old||{item:'',date:today(),qty1:null,qty2:null,price:'',paid:'',personId:'',contact:'',notes:''};
 let savedKey='';
 const quantityInput=(key,value)=>input(key,value??'','number',`min="0" max="${MAX_QTY}" step="any" placeholder="Optional"`);
 const cashInput=(key,value)=>input(key,value,'number',`min="0" max="${MAX_CENTS/100}" step="0.01" placeholder="0.00"`);
 show(old?'Edit material':'Add material',`<div class="formgrid">${groupIdentityFields('material',r,initialKey)}${field('Material name',input('item',r.item,'text','required maxlength="150" autofocus placeholder="e.g. Cement"'))}${field('Date',input('date',r.date,'date','required'))}<div class="material-form-section wide"><div class="material-form-title"><b>Quantity</b><small>Optional</small></div><div class="material-form-fields material-quantity-fields">${field('Quantity 1',quantityInput('qty1',r.qty1))}<span class="quantity-times" aria-hidden="true">×</span>${field('Quantity 2',quantityInput('qty2',r.qty2))}${field('Total quantity','<input type="text" readonly data-quantity-total aria-label="Total quantity" placeholder="—">')}</div></div><div class="material-form-section wide"><div class="material-form-title"><b>Price (₹)</b><small>Debit − Credit</small></div><div class="material-form-fields">${field('Debit',cashInput('debit',r.price))}${field('Credit',cashInput('credit',r.paid))}${field('Pending','<input type="text" readonly data-material-pending aria-label="Pending balance" placeholder="—">')}</div><div data-material-balance-status class="muted material-balance-status" role="status" aria-live="polite"></div></div>${old?.notes?field('Existing notes',area('notes',r.notes),true):''}</div>`,f=>{
  const item=String(f.get('item')||'').trim(),date=f.get('date');
  if(!item||!civilValid(date))throw Error('Enter a material name and valid date.');
  const values=parseMaterialAmounts({qty1:f.get('qty1'),qty2:f.get('qty2'),debit:f.get('debit'),credit:f.get('credit')});
  const next={id:old?old.id:uid(),...readGroupIdentity('material',f,old),notes:old?.notes||'',item,date,...values};
  if(f.get('notes')!==null)next.notes=String(f.get('notes'));
  if(old)Object.assign(old,next);else state.purchases.push(next);savedKey=ledgerKey(next);
 },old?`<button type="button" class="danger" data-action="delete-material" data-id="${old.id}">Delete record</button>`:'',{back,afterSave:()=>showLedgerHistory('material',savedKey),context:{type:'record',kind:'material',key:old?ledgerKey(old):initialKey}});
 const form=$('#editForm');bindGroupIdentity(form);
 const update=()=>updateMaterialPreview(form);form.addEventListener('input',update);update();
}
function deleteMaterial(id){
 const r=state.purchases.find(x=>x.id===id);if(!r)return;
 if(!confirm(`Delete “${r.item}” dated ${dateLabel(r.date)}? Debit ${money(r.price)}, Credit ${money(r.paid)} and its balance will be removed. This cannot be undone without a backup.`))return;
 commitDeletion(()=>{state.purchases=state.purchases.filter(x=>x.id!==id)},()=>showLedgerHistory('material',ledgerKey(r)));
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
  if(!r||r.groupId!==undefined&&(!okId(r.groupId)||r.personId)||!okId(r.id)||ids.has(r.id)||typeof r.personId!=='string'||(r.personId&&!peopleIds.has(r.personId))||typeof r.contact!=='string'||(!r.personId&&!r.contact.trim())||typeof r.notes!=='string'||!civilValid(r.date)||!Array.isArray(r.payments)||!validPartyMoney(r.moneyMethod,r.moneyDetails)||!(hasPartyAmount(r)&&validCash(r.amount)||r.amount===null&&r.moneyMethod==='upi'&&typeof r.moneyDetails==='string'&&r.moneyDetails.trim()&&r.payments.length===0))throw Error('Invalid party record');
  ids.add(r.id);const paymentIds=new Set();
  for(const q of r.payments){if(!q||!okId(q.id)||paymentIds.has(q.id)||!civilValid(q.date)||q.date<r.date||!validCash(q.amount)||q.amount<=0||!validPartyMoney(q.method,q.details))throw Error('Invalid receipt');paymentIds.add(q.id)}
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
  return `<tr><td>${groupNameCell('receivables',g)}</td><td class="nowrap"><b>${entryCount(g.records.length)}</b>${refs?'<div class="muted group-ref">'+refs+' UPI '+(refs===1?'reference':'references')+'</div>':''}</td><td class="nowrap">${dateLabel(g.latest)}</td><td class="nowrap">${n?money(t.total):'—'}</td><td class="positive nowrap">${n?money(t.received):'—'}</td><td class="nowrap"><b class="${t.due>0?'negative':'positive'}">${n?money(t.due):'—'}</b>${n?(t.due>0?'<span class="receivable-status pending">Pending</span>':'<span class="receivable-status paid">✓ Fully paid</span>'):''}</td><td>${groupActions('receivables',g)}</td></tr>`;
 }).join('');
 return `<div class="pagehead"><div><h1>Party</h1><div class="sub">Party balances and payments</div></div><button class="primary" data-action="add-receivable">+ Add party</button></div><div class="body"><div class="filters"><input class="search" id="search" placeholder="Search name or payment details" value="${esc(search)}" aria-label="Search parties"></div>${list.length?table(['Name','Transactions','Latest entry','Amount','Received','Pending','Action'],rows):empty(search?'No matching records':'No party records yet',search?'Try a different name.':'Add a party or employee who owes money to the company.',search?'':'add-receivable','+ Add party')}</div>`;
}
function partyRecordMoneyFields(r,old){
 const legacyUnspecified=!!old&&!r.moneyMethod&&hasPartyAmount(r);
 return `<div class="party-money wide"><div class="party-money-title"><b>Money</b></div><div class="formgrid">${field('Payment method',select('moneyMethod',[['',legacyUnspecified?'Method not recorded':'Select payment method'],...partyMethods],r.moneyMethod||''))}<label data-party-amount><span data-party-amount-label>Amount (₹)</span>${input('amount',r.amount??'','number',`min="0.01" max="${MAX_CENTS/100}" step="0.01"`)}</label><label data-party-upi>UPI ID${input('moneyDetails',r.moneyMethod==='upi'?(r.moneyDetails||''):'','text','placeholder="Enter UPI ID or reference"')}</label>${old&&hasPartyAmount(r)?`<p class="muted wide" data-party-retained hidden>Existing amount of ${money(r.amount)} will be retained.</p>`:''}</div></div>`;
}
function bindPartyRecordMoney(form,old){
 const method=form.elements.moneyMethod,amountInput=form.elements.amount,upiInput=form.elements.moneyDetails;
 const amountLabel=form.querySelector('[data-party-amount]'),upiLabel=form.querySelector('[data-party-upi]'),labelText=form.querySelector('[data-party-amount-label]'),retained=form.querySelector('[data-party-retained]');
 const legacyUnspecified=!!old&&!old.moneyMethod&&hasPartyAmount(old);
 const update=()=>{
  const isUpi=method.value==='upi',isAmount=method.value==='cash'||method.value==='cheque'||(!method.value&&legacyUnspecified);
  method.required=!legacyUnspecified;amountLabel.hidden=!isAmount;amountInput.disabled=!isAmount;amountInput.required=isAmount;
  labelText.textContent=method.value==='cheque'?'Cheque amount (₹)':'Amount (₹)';
  upiLabel.hidden=!isUpi;upiInput.disabled=!isUpi;upiInput.required=isUpi;
  if(retained)retained.hidden=!isUpi;
 };
 method.addEventListener('change',update);update();
}
function readPartyRecordMoney(f,old){
 const method=String(f.get('moneyMethod')||'');
 const legacyUnspecified=!!old&&!old.moneyMethod&&hasPartyAmount(old);
 if(!partyMethodLabel(method)&&!(method===''&&legacyUnspecified))throw Error('Choose Cash, Cheque or UPI.');
 if(method==='upi'){
  const details=String(f.get('moneyDetails')||'').trim();
  if(!details)throw Error('Enter a UPI ID or reference.');
  // UPI IDs do not provide a numeric amount. Preserve previously recorded balances.
  return {moneyMethod:method,moneyDetails:details,amount:old&&hasPartyAmount(old)?old.amount:null};
 }
 const raw=f.get('amount'),amountValue=raw===''||raw==null?NaN:numericValue(raw);
 if(!validCash(amountValue)||amountValue<=0)throw Error('Enter a positive amount.');
 return {moneyMethod:method,moneyDetails:old?.moneyMethod===method?old.moneyDetails||'':'',amount:amountValue};
}
function editReceivable(id,initialKey="",back=null){
 const old=state.receivables.find(r=>r.id===id),r=old||{personId:'',contact:'',date:today(),amount:null,notes:'',payments:[]};
 let savedKey='';
 show(old?'Edit party':'Add party',`<div class="formgrid">${groupIdentityFields('receivables',r,initialKey)}${field('Date (IST)',input('date',r.date,'date',`required max="${today()}"`),true)}${partyRecordMoneyFields(r,old)}${field('Total work (optional)',area('notes',r.notes),true)}</div>`,f=>{
  const date=f.get('date');
  if(!civilValid(date)||date>today())throw Error('Enter a valid date.');
  const values=readPartyRecordMoney(f,old),payments=old?[...old.payments]:[];
  const next={id:old?old.id:uid(),...readGroupIdentity('receivables',f,old),date,notes:String(f.get('notes')||''),...values,payments};
  validateReceivables([next],new Set(state.people.map(p=>p.id)));
  if(old)Object.assign(old,next);else state.receivables.push(next);savedKey=ledgerKey(next);
 },old?`<button type="button" class="danger" data-action="delete-receivable" data-id="${old.id}">Delete record</button>`:'',{back,afterSave:()=>showLedgerHistory('receivables',savedKey),context:{type:'record',kind:'receivables',key:old?ledgerKey(old):initialKey}});
 const form=$('#editForm');bindGroupIdentity(form);bindPartyRecordMoney(form,old);
}
function updatePendingPreview(form,raw,received){
 const box=form.querySelector('[data-receivable-preview]');if(!box)return;
 const total=numericValue(raw),paid=numericValue(received),valid=raw!==''&&received!==''&&validCash(total)&&total>0&&validCash(paid)&&cents(paid)<=cents(total),due=valid?cents(total)-cents(paid):null;
 box.classList.toggle('is-paid',due===0);box.querySelector('strong').textContent=valid?money(due/100):raw===''||received===''?'—':'Check amounts';box.querySelector('small').textContent=due===0?'Fully paid':'Pending';
 const b=box.querySelector('button');if(b)b.disabled=!validCash(total)||total<=0||due===0;
}
function settleReceivable(id){const r=state.receivables.find(x=>x.id===id);if(!r||!hasPartyAmount(r)||remainingCents(r)<=0)return;editReceipt(id,undefined,true)}
function editReceipt(id,paymentId,fullyPaid=false){
 const r=state.receivables.find(x=>x.id===id);if(!r||!hasPartyAmount(r))return;const old=r.payments.find(x=>x.id===paymentId),limit=remainingCents(r)+(old?cents(old.amount):0);if(limit<=0)return;
 show(old?'Edit received payment':'Record received payment',`<div class="receipt-summary"><b>${esc(debtorName(r))}</b><span>Available balance: ${money(limit/100)}</span></div><div class="formgrid">${field('Amount received (₹)',input('amount',old?.amount??(fullyPaid?limit/100:''),'number',`required min="0.01" max="${limit/100}" step="0.01"`))}${field('Date received (IST)',input('date',old?.date??today(),'date',`required min="${r.date}" max="${today()}"`))}${partyMoneyFields(old?.method??(old?'':r.moneyMethod||''),old?.details??'')}</div><div class="pending-preview" data-receivable-preview aria-live="polite"><div><small>Pending</small><strong>—</strong></div><button type="button" class="mini settle-button" data-action="fill-receipt-balance" data-value="${limit/100}">Fully paid</button></div>`,f=>{
  const v=numericValue(f.get('amount')),d=f.get('date');if(!validCash(v)||v<=0||cents(v)>limit||!civilValid(d)||d<r.date||d>today())throw Error('Enter a valid payment within the remaining balance and date range');
  const info=readPartyMoney(f,!old||!!old.method);
  if(old)Object.assign(old,{amount:v,date:d,...info});else r.payments.push({id:uid(),amount:v,date:d,...info});
 },'',{back:()=>showReceipts(id),afterSave:()=>showReceipts(id)});
 const form=$('#editForm'),update=()=>updatePendingPreview(form,String(limit/100),form.elements.amount.value||'0');bindPartyMoney(form,()=>!old||!!old.method);form.addEventListener('input',update);update();
}
function showReceipts(id){const r=state.receivables.find(x=>x.id===id);if(!r||!hasPartyAmount(r))return;show(`Payment history · ${esc(debtorName(r))}`,`<div class="receipt-summary"><b>Received ${money(receiptCents(r)/100)}</b><span>Remaining ${money(remainingCents(r)/100)}</span></div>${r.payments.length?[...r.payments].sort((a,b)=>b.date.localeCompare(a.date)).map(p=>`<div class="lineitem"><div><b>${money(p.amount)}</b><div class="muted">${dateLabel(p.date)} · ${esc(partyMethodLabel(p.method)||'Method not recorded')}</div>${p.details?`<div class="party-money-details muted">${esc(p.details)}</div>`: ''}</div><div class="inline"><button class="mini" data-action="edit-receipt" data-id="${id}" data-doc="${p.id}">Edit</button><button class="mini danger" data-action="delete-receipt" data-id="${id}" data-doc="${p.id}">Delete</button></div></div>`).join(''):'<p class="muted">No payments recorded yet.</p>'}${remainingCents(r)>0?`<button class="primary" style="margin-top:16px" data-action="receive-payment" data-id="${id}">+ Receive payment</button>`:''}`,null,'',{back:()=>showLedgerHistory('receivables',ledgerKey(r)),context:{type:'receipts',id}})}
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
function removeReceipt(id,paymentId){const r=state.receivables.find(x=>x.id===id),payment=r?.payments.find(x=>x.id===paymentId);if(!payment)return;if(!confirm(`Delete the ${money(payment.amount)} receipt from ${dateLabel(payment.date)}? The outstanding balance will increase by this amount.`))return;commitDeletion(()=>{r.payments=r.payments.filter(x=>x.id!==paymentId)},()=>showReceipts(id))}
function removeReceivable(id){const r=state.receivables.find(x=>x.id===id);if(!r)return;if(!confirm(`Delete ${debtorName(r)}’s ${hasPartyAmount(r)?money(r.amount):'UPI reference'} party record and all ${r.payments.length} recorded payments? This removes the record from your totals. This cannot be undone without a backup.`))return;commitDeletion(()=>{state.receivables=state.receivables.filter(x=>x.id!==id)},()=>showLedgerHistory('receivables',ledgerKey(r)))}
function employeeDeleteMenu(id){
 const p=person(id);if(!p)return;
 const optional=[['notes','Notes'],['details','Extra details'],['job','Job title'],['photo','Profile photo']].filter(([key])=>p[key]);
 const nPurchases=state.purchases.filter(r=>r.personId===id).length,nReceivables=state.receivables.filter(r=>r.personId===id).length,nSalary=Object.keys(state.payroll).filter(k=>k.startsWith(id+'|')).length,nAttendance=Object.values(state.attendance).filter(a=>Object.hasOwn(a,id)).length;
 show(`Delete · ${esc(p.name)}`,`${optional.length||p.docs.length?`<div class="muted">Remove individual details</div>${optional.map(([key,label])=>`<div class="lineitem"><span>${label}</span><button type="button" class="mini danger" data-action="delete-person-detail" data-id="${id}" data-value="${key}">Delete</button></div>`).join('')}${p.docs.length?`<div class="lineitem"><span>Documents (${p.docs.length})</span><button class="mini" data-action="documents" data-id="${id}">Manage</button></div>`:''}`:''}<div class="delete-warning"><b>Delete entire employee</b><p>This permanently removes the person, their notes, photos and documents, and the linked records below:</p><ul><li>${nSalary} saved monthly salary records</li>${nAttendance?`<li>${nAttendance} historical attendance entries</li>`:''}${nPurchases?`<li>${nPurchases} linked material records</li>`:''}<li>${nReceivables} party records and their payment history</li></ul><p>Save a backup first. If you only want to stop tracking this employee, archive them instead to keep their history.</p><div class="inline"><button type="button" class="secondary" data-action="close">Cancel</button>${!p.archived?`<button type="button" data-action="archive" data-id="${id}">Archive instead</button>`:''}<button type="button" class="danger" data-action="delete-person" data-id="${id}">Delete employee permanently</button></div></div>`);
}
function deleteEmployee(id){
 const p=person(id);if(!p||!confirm(`Permanently delete ${p.name} AND all the linked records listed? This cannot be undone without a backup.`))return;
 commitDeletion(()=>{
  state.people=state.people.filter(x=>x.id!==id);
  state.purchases=state.purchases.filter(x=>x.personId!==id);
  state.receivables=state.receivables.filter(x=>x.personId!==id);
  for(const [d,a] of Object.entries(state.attendance)){delete a[id];if(!Object.keys(a).length)delete state.attendance[d]}
  for(const key of Object.keys(state.payroll)){if(key.startsWith(id+'|'))delete state.payroll[key]}
  expanded.delete(id);if(selectedPerson===id)selectedPerson=null;
 });
}
function deletePersonDetail(id,key){
 const p=person(id),labels={notes:'notes',details:'extra details',job:'job title',photo:'profile photo'};
 if(!p||!Object.hasOwn(labels,key)||!p[key]||!confirm(`Delete ${p.name}’s ${labels[key]}?`))return;
 commitDeletion(()=>{if(key==='photo')delete p.photo;else p[key]=''},()=>employeeDeleteMenu(id));
}
function resetSalaryDetails(id,m){
 const p=person(id),key=payrollKey(id,m);
 if(!p||!Object.hasOwn(state.payroll,key)||!confirm(`Delete ${p.name}’s saved salary details for ${m}? Recorded extras and paid amounts will be cleared. The normal monthly salary will be restored from their profile. Unsaved edits in this form will be discarded.`))return;
 commitDeletion(()=>{delete state.payroll[key]});
}


const views={dashboard,employees,material,receivables};
function render(){ $('#settings').innerHTML=avatar(state.profilePhoto); $('#nav').innerHTML=Object.entries(pages).map(([k,v])=>`<button data-nav="${k}" class="${route===k?'active':''}" ${route===k?'aria-current="page"':''}>${v}</button>`).join('');app.innerHTML=views[route](); }
function navigate(r){if(!views[r])return;if(route!==r)selectedPerson=null;route=r;search='';location.hash=r;render()}
let modalContext=null,modalBack=null;
function show(title,body,submit,extra='',options={}){
 modalContext=options.context||null;modalBack=options.back||null;modal.classList.toggle('wide-history',!!options.wide);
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
 form.dataset.pointerSave='1';try{form.requestSubmit()}finally{form.dataset.pointerSave=''}
}
function nextFieldOnEnter(e){
 if(e.key!=='Enter'||e.isComposing)return;
 const t=e.target,form=t.closest?.('#editForm'),editor=t.closest?.('.salary-editor'),scope=form||editor;
 if(!scope)return;
 if(e.shiftKey&&t.matches('textarea'))return; // Shift+Enter adds an intentional newline.
 e.preventDefault();e.stopPropagation();
 if(!t.matches('input,select,textarea'))return;
 const fields=[...scope.querySelectorAll('input,select,textarea')].filter(el=>!el.disabled&&!el.readOnly&&el.type!=='hidden'&&el.getClientRects().length>0);
 const index=fields.indexOf(t);if(index>=0&&index+1<fields.length)fields[index+1].focus();
}
document.addEventListener('keydown',nextFieldOnEnter,true);
document.addEventListener('input',e=>{if(e.target.matches?.('[data-number]'))formatNumberField(e.target)},true);
document.addEventListener('change',e=>{if(e.target.matches?.('[data-number]'))formatNumberField(e.target)},true);

const field=(label,html,wide=false)=>`<label class="${wide?'wide':''}">${label}${html}</label>`;
const input=(n,v,type='text',extra='')=>type==='number'?`<input name="${n}" type="text" inputmode="decimal" data-number value="${esc(formatIndianInput(v))}" ${extra}>`:`<input name="${n}" type="${type}" value="${esc(v)}" ${extra}>`;
const area=(n,v)=>`<textarea name="${n}">${esc(v)}</textarea>`;
const select=(n,opts,v)=>`<select name="${n}">${opts.map(([k,l])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
const amount=(n,v)=>input(n,v,'number','min="0" step="0.01" required');
// Opening balances use the same base/extras/paid ledger as previous versions.
const balanceKeys=['total','advance','pending'];
function balancePaise(value){
 if(value===''||value===null||value===undefined)return NaN;
 const n=numericValue(value),cents=Math.round(n*100);
 return Number.isFinite(n)&&Number.isSafeInteger(cents)&&Math.abs(n-cents/100)<1e-7?cents:NaN;
}
function calculateOpeningBalance(values,edited,previous=[]){
 const keys=balanceKeys;
 const history=previous.filter(k=>k!==edited);
 if(!keys.includes(edited))return null;
 const other=history.at(-1)||(edited==='advance'?'pending':'advance');
 const anchors=[other,edited],derived=keys.find(k=>!anchors.includes(k));
 const cents=Object.fromEntries(keys.map(k=>[k,balancePaise(values[k])]));
 if(!Number.isSafeInteger(cents[other])||!Number.isSafeInteger(cents[edited]))return null;
 if(derived==='total')cents.total=cents.advance+cents.pending;
 if(derived==='advance')cents.advance=cents.total-cents.pending;
 if(derived==='pending')cents.pending=cents.total-cents.advance;
 if(!keys.every(k=>Number.isSafeInteger(cents[k]))||cents.total<0||cents.advance<0)return null;
 return {anchors,derived,values:Object.fromEntries(keys.map(k=>[k,cents[k]/100]))};
}
function openingBalancePreview(form){
 const fields=Object.fromEntries(balanceKeys.map(k=>[k,form.elements[k]]));
 const cents=Object.fromEntries(balanceKeys.map(k=>[k,balancePaise(fields[k].value)]));
 const valid=balanceKeys.every(k=>Number.isSafeInteger(cents[k])&&fields[k].validity.valid)&&cents.total>=0&&cents.advance>=0&&cents.total===cents.advance+cents.pending;
 const out=form.querySelector('[data-opening-result]');
 out.textContent=!valid?'Enter valid amounts to calculate the balance.':cents.pending>0?'Pending '+money(cents.pending/100):cents.pending<0?'Overpaid '+money(-cents.pending/100):'Fully paid · '+money(0);
 out.className='opening-result '+(!valid?'muted':cents.pending>0?'negative':'positive');
}
function syncOpeningBalance(form,edited){
 const fields=Object.fromEntries(balanceKeys.map(k=>[k,form.elements[k]]));
 for(const k of balanceKeys)validateNumberField(fields[k]);
 const result=calculateOpeningBalance(Object.fromEntries(balanceKeys.map(k=>[k,fields[k].value])),edited,(form.dataset.balanceAnchors||'').split(',').filter(Boolean));
 if(result){
  setNumberField(fields[result.derived],result.values[result.derived]);
  form.dataset.balanceAnchors=result.anchors.join(',');
 }else if(fields[edited].value!==''){
  fields[edited].setCustomValidity('Total and advance must be non-negative. Enter a valid balance.');
 }
 openingBalancePreview(form);
}
function openingBalanceFields(r=null,m=today().slice(0,7)){
 const total=r?amt(r.base+r.extras):0,advance=r?r.paid:0,pending=r?payDue(r):0;
 const status=pending>0?'Pending '+money(pending):pending<0?'Overpaid '+money(-pending):'Fully paid · '+money(0);
 return `<div class="opening-balance wide"><div class="opening-title"><b>${r?'Payment details':'Opening balance'}</b><small>${esc(m)} · IST</small></div><div class="opening-fields">${field('Total (₹)',amount('total',total))}${field('Advance (₹)',amount('advance',advance))}${field('Pending (₹)',input('pending',pending,'number','step="0.01" required'))}</div>${r?`<div class="employee-extra-field">${field('Extras (₹)',amount('extras',r.extras))}<small class="muted">Included in total</small></div>`:''}<p class="muted opening-help">Enter any two amounts; the third calculates automatically. Advance is money already paid.${r?' Changes apply to this month only.':''}</p><div class="employee-balance-result"><div data-opening-result class="opening-result ${pending>0?'negative':'positive'}" role="status" aria-live="polite">${status}</div>${r?'<button type="button" class="mini" data-action="fill-employee-paid">Mark paid</button>':''}</div></div>`;
}
function employeePhotoFields(p){
 if(!p)return field('Profile photo (optional)','<input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif">',true);
 return `<div class="employee-edit-photo wide">${avatar(p.photo)}<div class="employee-photo-fields">${field(validPhoto(p.photo)?'Change profile photo (optional)':'Profile photo (optional)','<input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/gif">',true)}${validPhoto(p.photo)?'<label class="remove-employee-photo"><input type="checkbox" name="removePhoto"> Remove current photo</label>':''}</div></div>`;
}
function readEmployeeBalance(f,editing){
 const total=balancePaise(f.get('total')),advance=balancePaise(f.get('advance')),pending=balancePaise(f.get('pending')),extras=editing?balancePaise(f.get('extras')):0;
 if(![total,advance,pending,extras].every(Number.isSafeInteger)||total<0||advance<0||extras<0||total!==advance+pending)throw Error('Total must equal advance plus pending.');
 if(extras>total)throw Error('Extras cannot exceed the total amount.');
 if(!validCash(total/100)||!validCash(advance/100))throw Error('Enter valid non-negative amounts.');
 return {base:(total-extras)/100,extras:extras/100,paid:advance/100,total:total/100};
}
function editPerson(id){
 const p=id?person(id):null;if(id&&!p)return;
 const selectedMonth=p?month:today().slice(0,7),r=p?pay(p,selectedMonth):null;
 show(p?'Edit person':'Add person',`<div class="formgrid">${field('Full name',input('name',p?.name||'','text','required maxlength="100"'))}${field('Job title',input('job',p?.job||'','text','maxlength="150" placeholder="e.g. Supervisor"'))}${field('Date joined',input('joined',p?.joined||today(),'date','required'),true)}${openingBalanceFields(r,selectedMonth)}${p?field('Notes',area('notes',p.notes),true):''}${employeePhotoFields(p)}</div>`,async f=>{
  const n=String(f.get('name')||'').trim(),job=String(f.get('job')||'').trim(),joined=f.get('joined');
  if(!n)throw Error('Enter a name');
  if(!civilValid(joined))throw Error('Enter a valid joining date.');
  const balance=readEmployeeBalance(f,!!p),changedBalance=!p||['base','extras','paid'].some(k=>balance[k]!==r[k]);
  if(changedBalance&&joined.slice(0,7)>selectedMonth&&(balance.total||balance.paid))throw Error('Payment details cannot be recorded before the joining month.');
  const file=f.get('photo'),photo=file?.size?await processPhoto(file):undefined;
  if(p){
   Object.assign(p,{name:n,job,joined,notes:String(f.get('notes')||'')});
   if(photo!==undefined)p.photo=photo;else if(f.get('removePhoto'))delete p.photo;
   if(changedBalance)state.payroll[payrollKey(p.id,selectedMonth)]={...r,base:balance.base,extras:balance.extras,paid:balance.paid};
  }else{
   const newId=uid();
   state.people.push({id:newId,photo,name:n,tag:'',job,mode:'salary',salary:balance.total,joined,notes:'',details:'',docs:[],archived:false});
   if(balance.total||balance.paid)state.payroll[payrollKey(newId,selectedMonth)]={base:balance.base,extras:balance.extras,paid:balance.paid,notes:''};
   month=today().slice(0,7);if(route!=='employees')navigate('employees');
  }
 },p&&state.payroll[payrollKey(p.id,selectedMonth)]?`<button type="button" class="danger" data-action="reset-salary" data-id="${p.id}" data-month="${selectedMonth}">Delete month details</button>`:'');
 if(p){const form=$('#editForm');form.dataset.extrasValue=String(r.extras);form.dataset.balanceAnchors='advance,total'}
}
function syncEmployeeExtras(form){
 const extra=form.elements.extras,previous=balancePaise(form.dataset.extrasValue),next=balancePaise(extra.value),total=balancePaise(form.elements.total.value),advance=balancePaise(form.elements.advance.value);
 if(!validateNumberField(extra)||![previous,next,total,advance].every(Number.isSafeInteger)||next<0)return;
 if(total<previous){form.dataset.extrasValue=String(next/100);return}
 const revised=total-previous+next;
 if(!Number.isSafeInteger(revised)||revised<0)return;
 setNumberField(form.elements.total,revised/100);setNumberField(form.elements.pending,(revised-advance)/100);
 form.dataset.extrasValue=String(next/100);form.dataset.balanceAnchors='advance,total';openingBalancePreview(form);
}
function fillEmployeePaid(form){
 const total=balancePaise(form.elements.total.value);
 if(!Number.isSafeInteger(total)||total<0){toast('Enter a valid total first.');return}
 setNumberField(form.elements.advance,total/100);setNumberField(form.elements.pending,0);form.dataset.balanceAnchors='total,advance';openingBalancePreview(form);
}

function documents(id){let p=person(id);show(`Documents · ${esc(p.name)}`,`<p>Attachments are stored locally and included in backup files. Maximum 10 MB per file.</p><input type="file" id="docUpload" multiple data-id="${id}"><div class="filelist">${p.docs.map(d=>`<div class="lineitem"><span>${esc(d.name)} <small class="muted">(${Math.ceil(d.size/1024)} KB)</small></span><div class="inline"><button class="mini" data-action="download-doc" data-id="${id}" data-doc="${d.id}">Download</button><button class="mini danger" data-action="delete-doc" data-id="${id}" data-doc="${d.id}">Remove</button></div></div>`).join('')||'<p class="muted">No documents attached.</p>'}</div>`)}
function download(blob,filename){let a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function backup(){download(new Blob([JSON.stringify({format:'Sorter backup',exportedAt:new Date().toISOString(),data:state})],{type:'application/json'}),`Sorter-backup-${today()}-${Date.now()}.sorter`);toast('Backup exported. Keep a copy somewhere safe.')}
async function processPhoto(file){
 if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>15*1024*1024)throw Error('Choose a JPG, PNG, WebP or GIF image under 15 MB.');
 const url=URL.createObjectURL(file);try{let img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight)throw Error('Invalid image');const side=Math.min(img.naturalWidth,img.naturalHeight),canvas=document.createElement('canvas');canvas.width=canvas.height=Math.min(512,side);let ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,canvas.width,canvas.height);let result=canvas.toDataURL('image/jpeg',.85);if(!validPhoto(result))throw Error('Could not process photo');return result}finally{URL.revokeObjectURL(url)}
}
function photoControls(photo,id=''){return `<div class="photo-controls">${avatar(photo)}<div><b>${id?'Employee photo':'Your profile photo'}</b><div class="muted photo-hint">Optional · stored on this laptop</div><div class="inline"><button type="button" class="mini" data-action="choose-photo" data-id="${id}">${validPhoto(photo)?'Change image':'Add image'}</button>${validPhoto(photo)?`<button type="button" class="mini danger" data-action="remove-photo" data-id="${id}">Remove</button>`:''}</div></div></div>`}
function employeePhoto(id){let p=person(id);if(p)show(`Profile photo · ${esc(p.name)}`,photoControls(p.photo,id))}
function settings(){show('Profile & settings',`${photoControls(state.profilePhoto)}<div class="notice cloud-account"><b>Signed in as ${esc(SorterCloud.user()?.email||'')}</b><p>Records are saved on this device and synced to your private cloud workspace when online. Keep independent backups. Large workspaces may exceed the prototype limit.</p><div class="cloud-controls"><button data-action="cloud-sync">Sync now</button><button data-action="cloud-reload">Load cloud copy</button><button data-action="cloud-signout">Sign out</button></div><a href="mobile.html" target="_blank" rel="noopener">Open mobile viewer</a></div><div class="lineitem"><div><b>Export backup</b><div class="muted">Save a complete independent file.</div></div><button data-action="export">Save file</button></div><div class="lineitem"><div><b>Restore backup</b><div class="muted">Replace current data with a saved file.</div></div><button data-action="restore">Load file</button></div><div class="lineitem"><div><b>Persistent storage</b><div class="muted">Request protection from automatic browser eviction.</div></div><button data-action="persistent">Request</button></div>`)}
function validate(s){if(!s||s.version!==1||!Array.isArray(s.people)||!Array.isArray(s.purchases)||!s.attendance||typeof s.attendance!=='object'||!s.payroll||typeof s.payroll!=='object')throw Error('Invalid or unsupported backup');if(s.profilePhoto!==undefined&&!validPhoto(s.profilePhoto))throw Error('Invalid profile photo');let ids=new Set(), validId=x=>typeof x==='string'&&/^[\w-]+$/.test(x), str=x=>typeof x==='string', nonneg=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0, dt=x=>str(x)&&/^\d{4}-\d{2}-\d{2}$/.test(x), mon=x=>str(x)&&/^\d{4}-\d{2}$/.test(x);for(let p of s.people){if(p.photo!==undefined&&!validPhoto(p.photo))throw Error('Invalid employee photo');if(p.material!==undefined&&!str(p.material))throw Error('Invalid employee material');if(!validId(p.id)||ids.has(p.id)||![p.name,p.tag,p.job,p.notes,p.details].every(str)||!['salary','custom','both'].includes(p.mode)||!nonneg(p.salary)||!dt(p.joined)||!Array.isArray(p.docs))throw Error('Invalid employee data');ids.add(p.id);for(let d of p.docs)if(!validId(d.id)||!str(d.name)||!nonneg(d.size)||!str(d.data)||!/^data:[^,]*;base64,[A-Za-z0-9+/=]*$/.test(d.data))throw Error('Invalid document data')}let purchases=new Set();for(let r of s.purchases){if(r.groupId!==undefined&&(!validId(r.groupId)||r.personId)||!validId(r.id)||purchases.has(r.id)||!str(r.personId)||(r.personId&&!ids.has(r.personId))||(r.contact!==undefined&&!str(r.contact))||!str(r.item)||!str(r.notes)||!dt(r.date)||!nonneg(r.price)||!nonneg(r.paid)||!validQty(r.qty1)||!validQty(r.qty2))throw Error('Invalid purchase data');purchases.add(r.id)}for(let [d,a] of Object.entries(s.attendance)){if(!dt(d)||!a||typeof a!=='object')throw Error('Invalid attendance data');for(let [id,v] of Object.entries(a))if(!ids.has(id)||!['present','absent'].includes(v))throw Error('Invalid attendance entry')}for(let [k,r] of Object.entries(s.payroll)){let [id,m]=k.split('|');if(!ids.has(id)||!mon(m)||![r.base,r.extras,r.paid].every(nonneg)||!str(r.notes))throw Error('Invalid payroll record')}if(s.receivables===undefined)s.receivables=[];validateReceivables(s.receivables,ids);const contacts=new Map();for(const r of [...s.purchases,...s.receivables]){if(r.groupId===undefined)continue;const n=normalizedContact(r.contact);if(!n||contacts.has(r.groupId)&&contacts.get(r.groupId)!==n)throw Error('Invalid contact history');contacts.set(r.groupId,n)}return s}
async function restore(file){try{let parsed=JSON.parse(await file.text());if(parsed.format!=='Sorter backup')throw Error('Not a Sorter backup');let next=validate(parsed.data);if(!confirm(`Restore ${next.people.length} people, ${next.purchases.length} material records and ${next.receivables.length} party records, plus all other records in this backup? This replaces ALL current records. Export a backup first if needed.`))return;let prev=state;state=next;try{await persist()}catch(e){state=prev;throw e}expanded.clear();selectedPerson=null;search='';modal.close();render();toast('Backup restored')}catch(e){toast(e.message||'Restore failed')}}
document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.disabled)return;if(b.dataset.nav){navigate(b.dataset.nav);return}let {action,id,value,month:m,doc}=b.dataset;if(!action)return;let p=person(id);switch(action){case 'cloud-sync':if(cloudBlocked)toast('Cloud conflict. Export a backup before loading the cloud copy.');else if(!dirty)toast('No changes waiting to sync.');else syncCloud();break;case 'cloud-reload':reloadCloud();break;case 'cloud-signout':if(cloudBusy){toast('Wait for sync to finish.');break}if(!dirty||confirm('Pending changes stay saved on this device. Sign out?'))writeQueue.then(()=>location.reload()).catch(()=>toast('Local save failed. Export a backup before signing out.'));break;case 'save-form':saveFormByClick(b,e);break;case 'close':modal.close();break;case 'back-modal':if(modalBack)modalBack();else modal.close();break;case 'employee-history':employeeHistory(id);break;case 'ledger-history':showLedgerHistory(b.dataset.kind,b.dataset.key);break;case 'new-ledger':{const kind=b.dataset.kind;(kind==='material'?editMaterial:editReceivable)(undefined,'',()=>chooseLedgerEntry(kind));break}case 'continue-ledger':{const kind=b.dataset.kind,key=b.dataset.key,fromPicker=modal.open&&modalContext?.type==='picker';(kind==='material'?editMaterial:editReceivable)(undefined,key,fromPicker?()=>chooseLedgerEntry(kind):()=>showLedgerHistory(kind,key));break}case 'export':backup();break;case 'restore':$('#restoreFile').click();break;case 'persistent':(async()=>{try{let ok=await navigator.storage?.persist?.();toast(ok?'Persistent storage granted':'Browser did not grant persistent storage. Keep backups.')}catch{toast('Persistent storage not available')}})();break;case 'add-person':editPerson();break;case 'edit-person':editPerson(id);break;case 'fill-employee-paid':fillEmployeePaid($('#editForm'));break;case 'employee-delete-menu':employeeDeleteMenu(id);break;case 'delete-person':deleteEmployee(id);break;case 'delete-person-detail':deletePersonDetail(id,value);break;case 'reset-salary':resetSalaryDetails(id,m);break;case 'choose-photo':{let f=$('#photoFile');f.dataset.id=id||'';f.click();break}case 'remove-photo':{if(confirm('Delete this profile photo?'))commitDeletion(()=>{if(id&&p)delete p.photo;else if(!id)delete state.profilePhoto},()=>id?employeePhoto(id):settings());break}case 'archive':if(p.archived){p.archived=false;delete p.archivedDate;modal.close();changed()}else if(confirm(`Archive ${p.name}? Existing records are retained.`)){p.archived=true;p.archivedDate=today();modal.close();changed()}break;case 'add-material':chooseLedgerEntry('material');break;case 'edit-material':{const r=state.purchases.find(x=>x.id===id);if(r)editMaterial(id,'',()=>showLedgerHistory('material',ledgerKey(r)));break}case 'delete-material':deleteMaterial(id);break;case 'add-receivable':chooseLedgerEntry('receivables');break;case 'edit-receivable':{const r=state.receivables.find(x=>x.id===id);if(r)editReceivable(id,'',()=>showLedgerHistory('receivables',ledgerKey(r)));break}case 'receive-payment':editReceipt(id);break;case 'settle-receivable':settleReceivable(id);break;case 'fill-receipt-balance':{const f=$('#editForm');setNumberField(f.elements.amount,value);f.elements.amount.dispatchEvent(new Event('input',{bubbles:true}));break}case 'receivable-history':showReceipts(id);break;case 'edit-receipt':editReceipt(id,doc);break;case 'delete-receipt':removeReceipt(id,doc);break;case 'delete-receivable':removeReceivable(id);break;case 'documents':documents(id);break;case 'download-doc':{let d=p.docs.find(x=>x.id===doc);if(d){let bytes=Uint8Array.from(atob(d.data.split(',')[1]),c=>c.charCodeAt(0));download(new Blob([bytes],{type:'application/octet-stream'}),d.name)}break}case 'delete-doc':if(p&&p.docs.some(x=>x.id===doc)&&confirm('Delete this attachment?')){commitDeletion(()=>{p.docs=p.docs.filter(x=>x.id!==doc)},()=>documents(id))}break;}});
document.addEventListener('change',async e=>{let t=e.target;if(t.id==='photoFile'&&t.files[0]){let id=t.dataset.id||'',file=t.files[0];t.value='';try{let data=await processPhoto(file);if(id){let p=person(id);if(!p)throw Error('Person not found');p.photo=data}else state.profilePhoto=data;render();await persist();if(modal.open)id?employeePhoto(id):settings();toast('Profile photo updated')}catch(err){toast(err.message||'Could not load image')}return}if(t.id==='month'){if(!t.value||!t.validity.valid||t.value>today().slice(0,7)){t.value=month;toast('Choose a valid month no later than the current month (IST).');return}month=t.value;render()}if(t.id==='restoreFile'&&t.files[0]){await restore(t.files[0]);t.value=''}if(t.id==='docUpload'){let p=person(t.dataset.id);try{for(let f of t.files){if(f.size>10*1024*1024){toast(`${f.name} is over 10 MB`);continue}let data=await new Promise((resolve,reject)=>{let reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f)});p.docs.push({id:uid(),name:f.name,size:f.size,data})}changed();documents(p.id)}catch{toast('Could not attach file')}}});
document.addEventListener('input',e=>{let t=e.target;if(t.form?.querySelector('[data-opening-result]')){if(balanceKeys.includes(t.name)){syncOpeningBalance(t.form,t.name);return}if(t.name==='extras'){syncEmployeeExtras(t.form);return}}if(t.dataset.noteId){let p=person(t.dataset.noteId);if(p){p.notes=t.value;resizeNote(t);persist().catch(()=>{})}return}if(t.id==='historySearch'&&modalContext?.type==='ledger'){
 const {kind,key}=modalContext,q=t.value.trim().toLowerCase();
 const list=ledgerRecords(kind).filter(r=>ledgerKey(r)===key&&(ledgerMatches(kind,r,q)||r.date.includes(q)||dateLabel(r.date).includes(q))).sort(recordDateOrder);
 const tbody=$('#modal .history-table tbody');
 if(tbody)tbody.innerHTML=list.length?(kind==='material'?materialHistoryRows(list):partyHistoryRows(list)):'<tr><td colspan="'+(kind==='material'?7:6)+'" class="muted">No matching transactions.</td></tr>';
 return
 }if(t.id==='groupPickerSearch'&&modalContext?.type==='picker'){const kind=modalContext.kind,q=t.value.toLowerCase();$('#groupPickerList').innerHTML=groupPickerRows(kind,contactSets().filter(g=>!g.key.startsWith('u:')&&(g.name+' '+g.detail).toLowerCase().includes(q)));return}if(e.target.id==='search'){let caret=e.target.selectionStart;search=e.target.value;render();let n=$('#search');n.focus();n.setSelectionRange(caret,caret)}});
function resizeNote(t){t.style.height='auto';t.style.height=Math.max(100,t.scrollHeight+2)+'px'}
document.addEventListener('focusin',e=>{if(e.target.matches('.employee-note'))resizeNote(e.target)});
document.addEventListener('focusout',e=>{if(e.target.matches('.employee-note'))e.target.style.height=''});
function refreshIndiaDate(){let now=today();if(now===lastIndiaDay||!started||!db||modal.open||document.activeElement?.matches('input,textarea,select'))return;let previous=lastIndiaDay;lastIndiaDay=now;if(month===previous.slice(0,7))month=now.slice(0,7);render()}
setInterval(refreshIndiaDate,15000);window.addEventListener('focus',refreshIndiaDate);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshIndiaDate()});
$('#settings').addEventListener('click',()=>{if(started)settings()});window.addEventListener('hashchange',()=>{if(!started)return;let r=location.hash.slice(1);if(r==='salary')r='employees';if(r==='party')r='receivables';if(r==='analytics'){history.replaceState(null,'','#dashboard');r='dashboard'}if(views[r]&&r!==route){route=r;selectedPerson=null;search='';render()}});
// Online sign-in is required at startup. Once open, edits remain available offline.
$('#cloudLogin').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;$('#loginError').textContent='Signing in…';
 try{
  await SorterCloud.login(form.elements.email.value.trim(),form.elements.password.value);form.elements.password.value='';
  db=await openDB();const local=await read();let remote,fetchFailed=false;
  try{remote=await SorterCloud.load()}catch(err){fetchFailed=true;if(!local)throw err}
  if(local){state=validate(local.data);revision=local.revision;dirty=!!local.dirty;
   if(!fetchFailed){if(dirty&&(remote?.revision??null)!==revision){cloudBlocked=true}
    else if(!dirty){if(remote){state=validate(remote.data);revision=remote.revision}else if(revision!==null){cloudBlocked=true;dirty=true}}
   }
  }else if(remote){state=validate(remote.data);revision=remote.revision}
  else{state=fresh();revision=null;dirty=false}
  await queueLocal({data:structuredClone(state),revision,dirty});
  let r=location.hash.slice(1);if(r==='salary')r='employees';if(r==='party')r='receivables';route=views[r]?r:'dashboard';started=true;render();$('#cloudGate').hidden=true;
  cloudStatus(cloudBlocked?'⚠ Cloud conflict — local data retained':fetchFailed?'✓ Local workspace · cloud unavailable':dirty?'✓ Local workspace · waiting for sync':'✓ Local workspace ready');
  if(dirty&&!cloudBlocked)scheduleSync();
  if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
 }catch(err){$('#loginError').textContent=err.message||'Sign-in failed';if(db){db.close();db=null}state=fresh();revision=null;dirty=false;cloudBlocked=false;started=false}
 finally{button.disabled=false}
});
