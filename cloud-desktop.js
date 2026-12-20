'use strict';
// Laptop stays authoritative. This module never loads a cloud copy into state or IndexedDB.
window.SorterDesktopCloud=(()=>{
 let connected=false,blocked=false,running=false,connecting=false,dirty=false,revision=null,timer=null,lastJSON=null,lastMessage='Not connected',lastPublished=null;
 const $c=s=>document.querySelector(s);
 const showStatus=message=>{
  lastMessage=message;
  for(const el of document.querySelectorAll('[data-cloud-status]'))el.textContent=message;
  const footer=$c('#cloudViewStatus');if(footer)footer.textContent='Mobile: '+message;
 };
 const fields=(o,ks)=>Object.fromEntries(ks.filter(k=>Object.hasOwn(o,k)).map(k=>[k,o[k]]));
 // Explicit allowlist: omit attachments, photographs, attendance and unused metadata.
 // Migrate the historical salary rows with the same V28 function used in Employees.
 function projection(saved){
  return {
   version:1,mobileProjection:'sorter-v28',
   people:saved.people.map(p=>fields(p,['id','name','job','joined','salary','mode','notes','archived','archivedDate'])),
   salaryEntries:Object.fromEntries(saved.people.map(p=>[p.id,salaryRows(p.id,saved).map(r=>fields(r,['id','date','base','extras','amount','legacyMonth']))])),
   purchases:saved.purchases.map(r=>({...fields(r,['id','personId','contact','groupId','date','item','price','paid','notes','rate','manualTotal']),quantity:materialQuantity(r)})),
   receivables:saved.receivables.map(r=>({...fields(r,['id','personId','contact','groupId','date','partyName','moneyMethod','moneyDetails','amount','notes']),payments:r.payments.map(p=>fields(p,['id','date','amount','method','details']))}))
  };
 }
 const counts=s=>`${s.people?.length||0} employees, ${s.purchases?.length||0} material and ${s.receivables?.length||0} Party entries`;
 function schedule(ms=900){
  if(!connected||blocked)return;
  clearTimeout(timer);timer=setTimeout(publish,ms);
 }
 function afterCommit(){if(connected){dirty=true;showStatus(blocked?'Conflict · local data retained':'Pending upload');schedule()}}
 async function publish(force=false){
  if(!connected||blocked||running||(!dirty&&!force))return;
  running=true;dirty=false;
  showStatus('Publishing saved records…');
  try{
   // Only committed IndexedDB data is published, never unsaved drafts.
   await writeQueue.catch(()=>{});
   const saved=(await read())||fresh(),data=projection(saved),json=JSON.stringify(data);
   if(json!==lastJSON){
    const stamp=new Date().toISOString();
    revision=await SorterCloud.save({...data,publishedAt:stamp},revision);
    lastJSON=json;lastPublished=stamp;
   }
   showStatus(dirty?'Pending upload':'Up to date'+(lastPublished?' · '+new Date(lastPublished).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'}):''));
  }catch(e){
   dirty=true;
   if(e.conflict||e.status===409){blocked=true;showStatus('Conflict · local records safe. Reconnect to review.')}
   else if(e.status===401||e.status===403){blocked=true;showStatus('Sign-in or permission expired · reconnect')}
   else showStatus('Upload pending · '+(e.message||'Network unavailable'));
  }finally{running=false;if(dirty&&!blocked&&connected&&lastMessage==='Pending upload')schedule()}
 }
 function disconnect(){
  if(running||connecting){toast('Wait for the current connection or upload to finish.');return false}
  connected=false;blocked=false;dirty=false;revision=null;lastJSON=null;lastPublished=null;
  clearTimeout(timer);SorterCloud.signout();
  showStatus('Not connected');return true;
 }
 const loginForm=()=>`<form id="cloudConnectForm" class="cloud-connect-form"><label>Email<input name="email" type="email" required autocomplete="username" placeholder="Client account email"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><button type="submit" class="primary">Connect mobile view</button><p class="muted" id="cloudConnectError" role="status"></p></form>`;
 function settingsHTML(){
  const user=SorterCloud.user(),active=connected&&!blocked;
  return `<section class="cloud-settings"><div class="lineitem"><div><b>Online mobile viewing</b><div class="muted" data-cloud-status>${esc(lastMessage)}</div></div><a class="cloud-view-link" href="mobile.html" target="_blank" rel="noopener noreferrer">Open viewer ↗</a></div><p class="muted">Shares saved employee and transaction records, notes and payment references with the signed-in account. Documents and photos stay on this laptop. Mobile viewing does not edit or replace laptop records.</p>${active?`<div class="cloud-connected"><b>${esc(user?.email||'Connected')}</b><div class="inline"><button type="button" data-cloud-action="publish">Sync now</button><button type="button" data-cloud-action="disconnect">Disconnect</button></div></div>`:blocked?`<p class="notice">Your local records are still intact. Reconnect and review the existing cloud copy before publishing.</p><button type="button" data-cloud-action="disconnect">Reconnect</button>`:loginForm()}<p class="muted">Connect once per open laptop session. A disconnected phone still sees the last published copy after signing in. Export independent backups regularly.</p></section>`;
 }
 async function connect(form){
  if(connecting||connected||!db)return;
  connecting=true;const button=form.querySelector('button'),error=form.querySelector('#cloudConnectError');button.disabled=true;error.textContent='Signing in…';
  try{
   const user=await SorterCloud.login(form.elements.email.value.trim(),form.elements.password.value);form.elements.password.value='';
   const remote=await SorterCloud.load();
   await writeQueue.catch(()=>{});
   const saved=(await read())||fresh(),local=projection(saved);
   if(!form.isConnected){SorterCloud.signout();return}
   // First publication is explicit; existing remote content is not imported or silently overwritten.
   const msg=remote?`Publish this laptop's saved records to ${user.email}?\n\nLaptop: ${counts(local)}.\nExisting cloud copy: ${counts(remote.data||{})}.\n\nThis REPLACES the cloud copy only. Nothing on this laptop will be replaced. Continue only if this is the correct client account.`:`Publish ${counts(local)} to ${user.email} for mobile viewing?\n\nOnly saved records will be shared. Documents and photos will remain local.`;
   if(!confirm(msg)){SorterCloud.signout();error.textContent='Connection cancelled. No records uploaded.';return}
   revision=remote?.revision??null;lastJSON=null;connected=true;blocked=false;dirty=true;
   showStatus('Connected · waiting to publish');settings();schedule(0);
  }catch(e){SorterCloud.signout();error.textContent=e.message||'Unable to connect';showStatus('Not connected')}
  finally{connecting=false;button.disabled=false}
 }
 document.addEventListener('submit',e=>{if(e.target.id==='cloudConnectForm'){e.preventDefault();connect(e.target)}});
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-cloud-action]');if(!b)return;
  if(b.dataset.cloudAction==='publish'){dirty=true;publish(true)}
  else if(b.dataset.cloudAction==='disconnect'&&disconnect())settings();
 });
 window.addEventListener('online',()=>{if(connected&&!blocked&&dirty)schedule(0)});
 setInterval(()=>{if(connected&&!blocked&&dirty)publish()},20000);
 // A separate indicator never masks V28's local save status.
 const footer=document.querySelector('footer');
 if(footer){const el=document.createElement('span');el.id='cloudViewStatus';el.textContent='Mobile: Not connected';el.setAttribute('role','status');footer.append(el)}
 return {afterCommit,settingsHTML,projection};
})();
