'use strict';
// The full, lossless recovery file is distinct from the lightweight mobile view.
const SorterBackupCodec=(()=>{
 const MAX_RAW=100000000,MAX_GZIP=50000000;
 const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 const bytes=s=>new TextEncoder().encode(JSON.stringify({format:'Sorter backup',data:s}));
 async function fingerprint(s){const raw=bytes(s);if(raw.length>MAX_RAW)throw Error('Backup exceeds the 100 MB uncompressed safety limit. Export a local file.');return hash(raw)}
 async function pack(s){
  const raw=bytes(s);if(raw.length>MAX_RAW)throw Error('Backup exceeds the 100 MB uncompressed safety limit. Export a local file.');
  if(typeof CompressionStream!=='function')throw Error('This browser cannot compress backups. Use current Brave, Chrome or Edge.');
  const blob=await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  if(blob.size>MAX_GZIP)throw Error('Compressed backup exceeds 50 MB. Local data remains safe; export a file.');
  return {blob:new Blob([blob],{type:'application/gzip'}),hash:await hash(raw),rawSize:raw.length};
 }
 async function unpack(blob,entry){
  if(blob.size!==entry.size||blob.size>MAX_GZIP||entry.rawSize>MAX_RAW)throw Error('Cloud backup file size mismatch.');
  const reader=blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let total=0;const parts=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>entry.rawSize||total>MAX_RAW)throw Error('Cloud backup exceeds declared size.');parts.push(value)}}
  catch(e){await reader.cancel().catch(()=>{});throw e}
  if(total!==entry.rawSize)throw Error('Cloud backup is incomplete.');
  const raw=new Uint8Array(total);let offset=0;for(const part of parts){raw.set(part,offset);offset+=part.length}
  if(await hash(raw)!==entry.hash)throw Error('Cloud backup checksum mismatch. Try the previous version.');
  const decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(decoded.format!=='Sorter backup')throw Error('Invalid backup format.');
  return validate(decoded.data);
 }
 return {pack,unpack,fingerprint};
})();
window.SorterDesktopCloud=(()=>{
 let connected=false,blocked=false,running=false,connecting=false,restoring=false,dirty=false,revision=null,timer=null,lastJSON=null,lastPublished=null,head=null,checkpoint=null,stage=null;
 let lastMessage='Not connected',backupMessage='Not connected',cleanupWarning='',emptyCandidate=false,emptyApproval=null,importCandidate=null,importApproval=null;
 const $c=s=>document.querySelector(s);
 const stamp=v=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':'Not yet backed up';
 function showStatus(message){lastMessage=message;for(const el of document.querySelectorAll('[data-cloud-status]'))el.textContent=message;const footer=$c('#cloudViewStatus');if(footer)footer.textContent='Mobile: '+message}
 function showBackup(message){backupMessage=message;for(const el of document.querySelectorAll('[data-backup-status]'))el.textContent=message;const footer=$c('#cloudBackupStatus');if(footer)footer.textContent='Backup: '+message}
 function updateDetails(){
  for(const el of document.querySelectorAll('[data-backup-latest]'))el.textContent=stamp(head?.latest.savedAt);
  for(const el of document.querySelectorAll('[data-backup-previous]'))el.textContent=head?.previous?stamp(head.previous.savedAt):'None yet';
  for(const el of document.querySelectorAll('[data-cleanup-warning]'))el.textContent=cleanupWarning;
  for(const el of document.querySelectorAll('[data-cloud-action="publish"]'))el.disabled=blocked||running||restoring;
  for(const el of document.querySelectorAll('[data-empty-approval]'))el.hidden=!emptyCandidate;
  for(const el of document.querySelectorAll('[data-cloud-action="approve-empty"]'))el.disabled=!emptyCandidate||running||restoring||connecting;
  for(const el of document.querySelectorAll('[data-import-approval]'))el.hidden=!importCandidate;
  for(const el of document.querySelectorAll('[data-cloud-action="approve-import"]'))el.disabled=!importCandidate||running||restoring||connecting;
  for(const el of document.querySelectorAll('[data-cloud-paused]'))el.hidden=!blocked||emptyCandidate||!!importCandidate;
  for(const el of document.querySelectorAll('[data-cloud-action="restore-latest"]'))el.disabled=!head?.latest||running||restoring||connecting;
  for(const el of document.querySelectorAll('[data-cloud-action="restore-previous"]'))el.disabled=!head?.previous||running||restoring||connecting;
 }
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
 const empty=s=>!(s.people?.length||s.purchases?.length||s.receivables?.length||Object.keys(s.salaryEntries||{}).length||Object.keys(s.payroll||{}).length||Object.keys(s.attendance||{}).length||s.profilePhoto);
 const sameProjection=(remote,local)=>{if(!remote)return false;const {publishedAt,...data}=remote.data||{};return JSON.stringify(data)===JSON.stringify(local)||stable(data)===stable(local)};
 function stable(x){if(x===null||typeof x!=='object')return JSON.stringify(x);if(Array.isArray(x))return '['+x.map(stable).join(',')+']';return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}'}
 function schedule(ms=900){if(!connected||blocked||restoring)return;clearTimeout(timer);timer=setTimeout(()=>publish(),ms)}
 function afterCommit(){if(connected&&!restoring){dirty=true;if(importCandidate){importCandidate=null;importApproval=null;showBackup('Imported file changed. Export your current records, then load that file again before replacing the cloud.');updateDetails()}if(emptyCandidate){emptyCandidate=false;blocked=false;emptyApproval=null;updateDetails()}if(!blocked){showBackup('Pending upload');showStatus('Pending upload');schedule()}}}
 const conflict=msg=>{const e=Error(msg);e.conflict=true;return e};
 const currentId=()=>head?.latest.id??null;
 async function setCheckpoint(id){const next={owner:SorterCloud.user().id,id};await writeWorkspaceMeta('cloudCheckpoint',next);checkpoint=next}
 async function cleanup(){
  try{await SorterCloud.backupCleanup();cleanupWarning=''}
  catch(e){cleanupWarning='Old backup cleanup pending. Latest and previous backups are retained.'}
  updateDetails()
 }
 const trustedEmpty=(meta,id)=>!!(id&&checkpoint?.owner===SorterCloud.user()?.id&&checkpoint.id===id&&meta?.owner===checkpoint.owner&&meta.id===id);
 function scheduleBlock(message,offerEmpty=false,offerImport=null){blocked=true;emptyCandidate=offerEmpty;emptyApproval=null;importCandidate=offerImport;importApproval=null;showBackup(message);showStatus('Protected · not publishing');updateDetails()}
 const importMessage='Existing cloud backup protected. You can explicitly publish the imported offline file to this account.';
 async function approveImport(){
  if(!connected||!blocked||!importCandidate||running||connecting||restoring)return;
  running=true;updateDetails();
  const candidate=importCandidate;
  try{
   await writeQueue.catch(()=>{});
   const saved=(await read())||fresh(),meta=await readWorkspaceMeta('cloudCheckpoint'),marker=await readWorkspaceMeta('importIntent'),live=await SorterCloud.backupHead(),digest=await SorterBackupCodec.fingerprint(saved);
   if(!live||live.latest.id!==candidate.id||currentId()!==candidate.id||SorterCloud.user()?.id!==candidate.owner||meta||marker?.token!==candidate.token||digest!==candidate.hash||empty(saved)){
    head=live;scheduleBlock('The cloud or imported laptop file changed. Reconnect and load the intended offline file again before publishing.');return
   }
   const word=prompt(`Publish the imported offline file to ${SorterCloud.user().email}?
Laptop: ${counts(saved)}.
Current cloud backup: ${stamp(live.latest.savedAt)}.
This makes the imported file the latest cloud backup and updates mobile viewing. The old latest becomes Previous. Only proceed if this is the correct client file and account. Type REPLACE to confirm.`);
   if(word!=='REPLACE')return;
   importApproval=candidate;importCandidate=null;blocked=false;dirty=true;
   showBackup('Imported file replacement confirmed · pending upload');showStatus('Pending upload');
  }catch(e){showBackup('Unable to confirm imported file · '+(e.message||'Network unavailable'));toast('No online records changed. Try again.')}
  finally{running=false;updateDetails();if(connected&&!blocked&&dirty)publish(true)}
 }
 const emptyMessage='Empty workspace protected. Confirm intentional deletion to update the cloud and mobile viewer.';
 async function approveEmpty(){
  if(!connected||!blocked||!emptyCandidate||running||connecting||restoring)return;
  running=true;updateDetails();
  try{
   await writeQueue.catch(()=>{});
   const saved=(await read())||fresh(),meta=await readWorkspaceMeta('cloudCheckpoint'),live=await SorterCloud.backupHead();
   if(!live||live.latest.id!==currentId()||!trustedEmpty(meta,live.latest.id)){head=live;scheduleBlock('Cloud backup changed or this laptop is no longer verified. Restore latest before syncing.');return}
   if(!empty(saved)){emptyCandidate=false;blocked=false;dirty=true;showBackup('Pending upload · records present');schedule(0);return}
   const digest=await SorterBackupCodec.fingerprint(saved);
   if(!confirm('Publish the empty workspace? This will remove all records from the mobile viewer and make the latest cloud backup empty. Your last nonempty cloud backup will remain as Previous until another changed backup is saved. Export an independent backup if you need it longer. Continue?'))return;
   emptyApproval={id:live.latest.id,hash:digest,owner:SorterCloud.user().id};emptyCandidate=false;blocked=false;dirty=true;
   showBackup('Intentional empty sync confirmed · pending upload');showStatus('Pending upload');
  }catch(e){showBackup('Unable to confirm empty sync · '+(e.message||'Network unavailable'));toast('No online records changed. Try again.')}
  finally{running=false;updateDetails();if(connected&&!blocked&&dirty)publish(true)}
 }
 async function publish(force=false){
  if(!connected||blocked||running||restoring||(!dirty&&!force))return;
  running=true;dirty=false;showBackup('Checking latest backup…');showStatus('Checking saved records…');updateDetails();
  try{
   await writeQueue.catch(()=>{});
   const saved=(await read())||fresh(),live=await SorterCloud.backupHead();
   let expected=currentId();
   // Recover an acknowledged commit whose reply (and first follow-up read) was lost.
   if(stage&&live?.latest.id===stage.id&&live.latest.hash===stage.hash){head=live;stage=null;await setCheckpoint(head.latest.id);await writeWorkspaceMeta('pendingBackupStage',null);expected=currentId()}
   if((live?.latest.id??null)!==expected){head=live;throw conflict('Cloud backup changed. Restore the latest version before syncing.')}
   const localMeta=await readWorkspaceMeta('cloudCheckpoint');
   if(checkpoint&&(localMeta?.owner!==checkpoint.owner||localMeta?.id!==checkpoint.id))throw conflict('Local backup was replaced or another tab changed its checkpoint. Reconnect and review.');
   if(!checkpoint&&localMeta)throw conflict('Local workspace changed. Reconnect and review.');
   const digest=await SorterBackupCodec.fingerprint(saved);
   // Only a freshly loaded, unchanged offline file can deliberately replace a
   // different existing backup, after explicit account/version/hash confirmation.
   if(head&&!checkpoint&&digest!==head.latest.hash){
    const marker=await readWorkspaceMeta('importIntent');
    if(!importApproval||localMeta||marker?.token!==importApproval.token||importApproval.id!==expected||importApproval.hash!==digest||importApproval.owner!==SorterCloud.user()?.id||empty(saved)){scheduleBlock('Existing cloud backup protected. Reconnect and load the intended offline file again before publishing.');return}
   }
   if(empty(saved)&&head&&head.latest.hash!==digest){
    const trusted=trustedEmpty(localMeta,expected);
    const approved=trusted&&emptyApproval?.id===expected&&emptyApproval.hash===digest&&emptyApproval.owner===SorterCloud.user()?.id;
    if(!approved){scheduleBlock(trusted?emptyMessage:'Empty workspace protected. Restore from Cloud to recover your records.',trusted);return}
   }else emptyApproval=null;
   if(!head||digest!==head.latest.hash){
    showBackup('Compressing and uploading…');
    // Reuse a staged ID on retry, never overwrite a committed file.
    if(stage&&stage.hash!==digest){await SorterCloud.backupDiscard(stage.id);stage=null}
    if(!stage){const packed=await SorterBackupCodec.pack(saved);stage={...packed,id:crypto.randomUUID(),uploaded:false};await writeWorkspaceMeta('pendingBackupStage',{owner:SorterCloud.user().id,id:stage.id})}
    if(!stage.uploaded){
     try{await SorterCloud.backupUpload(stage.id,stage.blob);stage.uploaded=true}
     catch(e){if(e.status===409||e.status===400){try{const file=await SorterCloud.backupDownload(stage.id);if(file.size!==stage.blob.size)throw e;await SorterBackupCodec.unpack(file,{size:stage.blob.size,rawSize:stage.rawSize,hash:stage.hash});stage.uploaded=true}catch{throw e}}else throw e}
    }
    try{head=await SorterCloud.backupCommit(expected,stage.id,stage.hash,stage.blob.size,stage.rawSize)}
    catch(e){
     // A timeout may mean the server committed. Read the pointer before deciding.
     const observed=await SorterCloud.backupHead().catch(()=>null);
     if(observed?.latest.id===stage.id&&observed.latest.hash===stage.hash)head=observed;
     else{if(e.status===409){await SorterCloud.backupDiscard(stage.id).catch(()=>{});stage=null;head=observed||head;throw conflict('Cloud backup changed. Restore the latest version before syncing.')}throw e}
    }
    stage=null;emptyApproval=null;emptyCandidate=false;importApproval=null;importCandidate=null;updateDetails();
   }
   // A failed local checkpoint write must never authorize later blind overwrites.
   try{await setCheckpoint(head.latest.id);await writeWorkspaceMeta('pendingBackupStage',null);await writeWorkspaceMeta('importIntent',null)}catch{throw conflict('Online backup saved, but local checkpoint could not be saved. Reconnect to verify.')}
   showBackup('Saved · '+stamp(head.latest.savedAt));
   await cleanup();
   // Verify that the backup is still current before publishing the separate viewer.
   const verified=await SorterCloud.backupHead();if(verified?.latest.id!==head.latest.id){head=verified;throw conflict('Cloud backup changed. Reconnect and restore latest.')}
   const data=projection(saved),json=JSON.stringify(data);
   if(json!==lastJSON){
    showStatus('Publishing saved records…');
    try{const publishedAt=new Date().toISOString();revision=await SorterCloud.save({...data,publishedAt},revision);lastJSON=json;lastPublished=publishedAt;showStatus('Up to date · '+stamp(lastPublished))}
    catch(e){showStatus('Viewer not updated · '+(e.message||'Network error'));if(e.conflict||e.status===409){scheduleBlock('Backup saved; mobile view changed elsewhere. Reconnect to review.')}else if(e.status===401||e.status===403)scheduleBlock('Sign-in or permission expired. Reconnect.');return}
   }else showStatus('Up to date'+(lastPublished?' · '+stamp(lastPublished):''));
  }catch(e){
   dirty=true;
   if(e.conflict||e.status===409)scheduleBlock(e.message||'Conflict · local records retained');
   else if(e.status===401||e.status===403)scheduleBlock('Sign-in or permission expired. Reconnect.');
   else{showBackup('Upload pending · '+(e.message||'Network unavailable'));showStatus('Pending backup · viewer not updated')}
  }finally{running=false;if(dirty&&!blocked&&connected&&backupMessage.startsWith('Saved')){showBackup('Pending upload · newer local records');showStatus('Pending upload');schedule()}updateDetails()}
 }
 function disconnect(){
  if(running||connecting||restoring){toast('Wait for the current cloud operation to finish.');return false}
  if(stage){toast('Pending upload will be reviewed on the next connection.');stage=null}
  resumeWanted=false;connected=false;blocked=false;dirty=false;emptyCandidate=false;emptyApproval=null;importCandidate=null;importApproval=null;revision=null;lastJSON=null;lastPublished=null;head=null;checkpoint=null;cleanupWarning='';
  clearTimeout(timer);SorterCloud.signout();showStatus('Not connected');showBackup('Not connected');return true;
 }
 function prepareLocalImport(){
  if(running||connecting||restoring){toast('Wait for the current cloud operation before loading a backup.');return false}
  if(connected&&!confirm('Loading an offline file disconnects cloud backup. Reconnect afterward to review the latest cloud version. Continue?'))return false;
  return disconnect();
 }
 const loginForm=()=>`<form id="cloudConnectForm" class="cloud-connect-form"><label>Email<input name="email" type="email" required autocomplete="username" placeholder="Client account email"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><label class="cloud-remember"><input name="remember" type="checkbox"> Keep me signed in on this trusted laptop</label><button type="submit" class="primary">Connect mobile view & backup</button><p class="muted" id="cloudConnectError" role="status"></p></form>`;
 function settingsHTML(){
  const user=SorterCloud.user();
  return `<section class="cloud-settings"><div class="lineitem"><div><b>Online mobile viewing</b><div class="muted" data-cloud-status>${esc(lastMessage)}</div></div><a class="cloud-view-link" href="mobile.html" target="_blank" rel="noopener noreferrer">Open viewer ↗</a></div><div class="lineitem"><div><b>Cloud recovery backup</b><div class="muted" data-backup-status role="status">${esc(backupMessage)}</div></div></div><div class="cloud-backup-details"><div><span>Latest successful backup</span><b data-backup-latest>${esc(stamp(head?.latest.savedAt))}</b></div><div><span>Previous backup</span><b data-backup-previous>${head?.previous?esc(stamp(head.previous.savedAt)):'None yet'}</b></div></div><p class="muted" data-cleanup-warning>${esc(cleanupWarning)}</p><p class="muted">Full compressed recovery files include saved records and any historical attachments or photos. They are private to this account. The mobile viewer shows only its existing record projection.</p>${connected?`<div class="cloud-connected"><b>${esc(user?.email||'Connected')}</b><div class="inline"><button type="button" data-cloud-action="publish" ${blocked?'disabled':''}>Sync now</button><button type="button" data-cloud-action="disconnect">Disconnect</button></div></div><p class="notice" data-cloud-paused ${blocked&&!emptyCandidate&&!importCandidate?'':'hidden'}>Automatic publishing is paused to protect existing data. Review the latest or previous backup, or disconnect and reconnect.</p><div class="notice" data-empty-approval ${emptyCandidate?'':'hidden'}><b>Did you intentionally delete all records?</b><p>Only this verified laptop can confirm an empty sync. The last nonempty copy becomes the previous backup.</p><button type="button" data-cloud-action="approve-empty" ${running||restoring||connecting?'disabled':''}>Sync empty workspace</button></div><div class="notice" data-import-approval ${importCandidate?'':'hidden'}><b>Replace cloud with imported file?</b><p>Only continue if this is the correct client file. The existing latest backup will become Previous.</p><button type="button" data-cloud-action="approve-import" ${running||restoring||connecting?'disabled':''}>Publish imported file</button></div><div class="lineitem"><div><b>Restore from Cloud</b><div class="muted">Replace laptop records only after confirmation.</div></div><div class="inline"><button type="button" data-cloud-action="restore-latest" ${!head?.latest||running?'disabled':''}>Latest</button><button type="button" data-cloud-action="restore-previous" ${!head?.previous||running?'disabled':''}>Previous</button></div></div>`:loginForm()}<div class="lineitem"><div><b>Pre-restore safety copy</b><div class="muted">Download the laptop data kept before the last cloud restore.</div></div><button type="button" data-cloud-action="safety">Download</button></div><p class="muted">Connect each session, or select Keep me signed in for automatic reconnection on this trusted laptop. Keep independent .sorter files; automatic online backup requires internet and a connected account.</p></section>`;
 }
 async function establish(user,interactive,form){
   const remote=await SorterCloud.load();head=await SorterCloud.backupHead();await writeQueue.catch(()=>{});
   const saved=(await read())||fresh(),local=projection(saved),meta=await readWorkspaceMeta('cloudCheckpoint'),marker=await readWorkspaceMeta('importIntent');
   if(form&&!form.isConnected){SorterCloud.signout();head=null;return false}
   const pending=await readWorkspaceMeta('pendingBackupStage');
   if(pending?.owner===user.id){await SorterCloud.backupDiscard(pending.id);await writeWorkspaceMeta('pendingBackupStage',null)}
   revision=remote?.revision??null;lastJSON=sameProjection(remote,local)?JSON.stringify(local):null;lastPublished=remote?.data?.publishedAt||null;
   connected=true;blocked=false;checkpoint=meta||null;dirty=false;emptyCandidate=false;emptyApproval=null;importCandidate=null;importApproval=null;
   if(head){
    const digest=await SorterBackupCodec.fingerprint(saved);
    if(meta?.owner&&meta.owner!==user.id)scheduleBlock('This laptop is linked to another account. Restore the correct cloud copy to proceed.');
    else if(digest===head.latest.hash){await setCheckpoint(head.latest.id);dirty=true;showBackup('Connected · verifying latest backup')}
    else if(meta?.owner===user.id&&meta.id===head.latest.id){if(empty(saved))scheduleBlock(emptyMessage,true);else{dirty=true;showBackup('Connected · pending backup')}}
    else if(!meta&&marker?.token&&!empty(saved))scheduleBlock(importMessage,false,{id:head.latest.id,hash:digest,owner:user.id,token:marker.token});
    else scheduleBlock('Existing cloud backup protected. Choose Restore from Cloud before publishing.');
   }else if(meta?.owner&&meta.owner!==user.id){
    scheduleBlock('This laptop is linked to another account. Use the original account.')
   }else if(meta?.id){
    scheduleBlock('Expected existing cloud backup is missing. Publishing stopped; export a local file and review Supabase.')
   }else if(remote&&!sameProjection(remote,local)&&empty(saved)){
    scheduleBlock('Existing mobile data protected. Load the original laptop backup first.')
   }else if(!interactive){
    scheduleBlock('Initial backup requires confirmation. Disconnect, then connect manually.')
   }else{
    const msg=remote&&!sameProjection(remote,local)?`Existing online viewer differs. Laptop: ${counts(local)}. Viewer: ${counts(remote.data||{})}. Only continue on the original, up-to-date client laptop. This creates a FULL recovery backup and replaces the viewer. Confirm?`:`Create a private recovery backup for ${user.email}? Full saved records, including historical attachments, will be uploaded. Laptop: ${counts(local)}.`;
    if(!confirm(msg)){connected=false;SorterCloud.signout();head=null;checkpoint=null;return false}
    dirty=true;showBackup('Connected · pending backup');
   }
   if(!blocked)showStatus('Connected · waiting to publish');
   if(interactive||$c('#cloudConnectForm'))settings();
   if(!blocked)schedule(0);else await cleanup();
   return true;
 }
 async function connect(form){
  if(connecting||connected||!db)return;
  connecting=true;const button=form.querySelector('button'),error=form.querySelector('#cloudConnectError');button.disabled=true;error.textContent='Signing in…';
  try{
   const user=await SorterCloud.login(form.elements.email.value.trim(),form.elements.password.value,!!form.elements.remember.checked);form.elements.password.value='';
   if(!await establish(user,true,form))error.textContent='Connection cancelled. No data uploaded.';
  }catch(e){connected=false;blocked=false;head=null;checkpoint=null;SorterCloud.signout();error.textContent='Cloud connection failed: '+(e.message||'Unknown error')+'. Check that SETUP-CLOUD-BACKUP.sql was run.';showBackup('Not connected');showStatus('Not connected')}
  finally{connecting=false;button.disabled=false;updateDetails()}
 }
 let resumeWanted=false;
 async function resume(){
  if(!window.SorterLocalReady||connected||connecting||!resumeWanted)return;
  const user=SorterCloud.user();if(!user){resumeWanted=false;return}
  connecting=true;
  try{await establish(user,false);resumeWanted=false}
  catch(e){connected=false;head=null;checkpoint=null;showBackup('Automatic reconnect pending · '+(e.message||'Network unavailable'));if(e.authExpired||e.status===401||e.status===403){SorterCloud.signout();resumeWanted=false;showBackup('Sign in again to resume backup.')}}
  finally{connecting=false;updateDetails()}
 }
 function startRemembered(){try{resumeWanted=!!SorterCloud.restore();if(resumeWanted)resume()}catch{}}
 window.addEventListener('sorter-local-ready',startRemembered);
 if(window.SorterLocalReady)startRemembered();
 async function restoreCloud(which){
  if(!connected||running||connecting||restoring)return;
  restoring=true;clearTimeout(timer);modal.inert=true;updateDetails();
  try{
   const current=await SorterCloud.backupHead(),entry=which==='previous'?current?.previous:current?.latest;
   if(!entry)throw Error('No '+which+' backup exists.');
   head=current;showBackup('Downloading and checking '+which+' backup…');
   const next=await SorterBackupCodec.unpack(await SorterCloud.backupDownload(entry.id),entry);
   await writeQueue.catch(()=>{});
   const local=(await read())||fresh();
   if(!confirm(`Restore ${which} backup from ${stamp(entry.savedAt)}?\nCloud: ${counts(next)}.\nLaptop: ${counts(local)}.\nThis replaces ALL laptop records. A pre-restore safety copy will be kept. ${which==='previous'?'The next sync or saved record will promote this earlier version; the current latest will become the previous backup.':''}`)){
    showBackup('Restore cancelled · no laptop records changed');return;
   }
   const verified=await SorterCloud.backupHead();if(verified?.latest.id!==current.latest.id||(which==='previous'&&verified?.previous.id!==entry.id)){head=verified;throw conflict('Backup changed while reviewing. Reopen Restore from Cloud and try again.')}
   const viewer=await SorterCloud.load();
   if(stage){await SorterCloud.backupDiscard(stage.id);await cleanup()}
   const oldState=state,nextCheckpoint={owner:SorterCloud.user().id,id:current.latest.id};
   state=next;
   try{await persist({cloudCheckpoint:nextCheckpoint,safetyCopy:{format:'Sorter backup',exportedAt:new Date().toISOString(),data:local},skipCloud:true})}catch(e){state=oldState;throw e}
   checkpoint=nextCheckpoint;blocked=false;dirty=false;stage=null;emptyCandidate=false;emptyApproval=null;importCandidate=null;importApproval=null;await writeWorkspaceMeta('pendingBackupStage',null).catch(()=>{});revision=viewer?.revision??null;lastJSON=sameProjection(viewer,projection(next))?JSON.stringify(projection(next)):null;
   expanded.clear();selectedPerson=null;search='';modal.close();render();showBackup('Restored · '+stamp(entry.savedAt));showStatus('Connected · sync after review');toast('Cloud backup restored. Records are editable.');
  }catch(e){showBackup('Restore failed · '+(e.message||'Unknown error'));toast('Restore failed. Laptop records were not replaced.');if(e.conflict){blocked=true;emptyCandidate=false;emptyApproval=null;importCandidate=null;importApproval=null}}
  finally{restoring=false;modal.inert=false;updateDetails();if(dirty&&!blocked&&connected)schedule()}
 }
 async function downloadSafety(){try{const val=await readWorkspaceMeta('preCloudRestore');if(!val){toast('No pre-restore safety copy yet.');return}download(new Blob([JSON.stringify(val)],{type:'application/json'}),'Sorter-before-cloud-restore.sorter');toast('Safety copy exported.')}catch{toast('Unable to read safety copy.')}}
 document.addEventListener('submit',e=>{if(e.target.id==='cloudConnectForm'){e.preventDefault();connect(e.target)}});
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-cloud-action]');if(!b||b.disabled)return;
  const action=b.dataset.cloudAction;
  if(action==='publish'){dirty=true;publish(true)}
  else if(action==='disconnect'&&disconnect())settings();
  else if(action==='approve-empty')approveEmpty();
  else if(action==='approve-import')approveImport();
  else if(action==='restore-latest')restoreCloud('latest');
  else if(action==='restore-previous')restoreCloud('previous');
  else if(action==='safety')downloadSafety();
 });
 window.addEventListener('online',()=>{if(connected&&!blocked&&dirty)schedule(0);else if(resumeWanted)resume()});
 setInterval(()=>{if(connected&&!blocked&&dirty)publish();else if(resumeWanted)resume()},20000);
 const footer=document.querySelector('footer');
 if(footer){for(const [id,label] of [['cloudViewStatus','Mobile: Not connected'],['cloudBackupStatus','Backup: Not connected']]){const el=document.createElement('span');el.id=id;el.textContent=label;el.setAttribute('role','status');footer.append(el)}}
 return {afterCommit,settingsHTML,projection,prepareLocalImport,busyRestore:()=>restoring};
})();
