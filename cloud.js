'use strict';
/* Browser public credentials only. Identity is provided by the user's access token. */
const SorterCloud=(()=>{
 const base='https://iapoknkctdzbvtnzccrw.supabase.co',key='sb_publishable_AGuAw7LqA7vghpM80hALQg_auBzEztP';
 // The laptop stays memory-only. Only the mobile viewer opts into browser persistence.
 const sessionKey='sorter-mobile-session-v1:'+base+':'+(typeof location!=='undefined'?location.pathname:'');
 let session=null,refreshing=null,persistent=false,generation=0;
 function valid(s){return typeof s?.access_token==='string'&&!!s.access_token&&typeof s.refresh_token==='string'&&!!s.refresh_token&&typeof s.user?.id==='string'&&!!s.user.id&&Number.isFinite(s.expires)}
 function readStored(){try{const s=JSON.parse(localStorage.getItem(sessionKey));return valid(s)?s:null}catch{return null}}
 function storeSession(){if(!persistent)return;try{localStorage.setItem(sessionKey,JSON.stringify(session))}catch{/* Browser storage unavailable: sign-in continues in memory. */}}
 function removeStored(){try{localStorage.removeItem(sessionKey)}catch{}}
 function expired(){const e=new Error('Your session ended. Please sign in again.');e.authExpired=true;return e}
 function clearSession(){generation++;session=null;refreshing=null;if(persistent)removeStored();persistent=false}
 function restore(){const s=readStored();if(!s)return null;generation++;persistent=true;session=s;return s.user}
 function refreshLock(fn){return persistent&&typeof navigator!=='undefined'&&navigator.locks?.request?navigator.locks.request(sessionKey,fn):fn()}
 
 async function request(path,opts={},token){
  const headers={apikey:key,'Content-Type':'application/json',...(opts.headers||{})};
  if(token)headers.Authorization='Bearer '+token;
  const response=await fetch(base+path,{...opts,headers,cache:'no-store',signal:AbortSignal.timeout(15000)});
  const raw=await response.text();let data;try{data=raw?JSON.parse(raw):null}catch{data=null}
  if(!response.ok){const err=new Error(data?.msg||data?.message||data?.error_description||'Server error '+response.status);err.status=response.status;throw err}
  return data;
 }
 function set(s){
  if(!s?.access_token||!s?.refresh_token||!s?.user?.id)throw Error('Invalid session');
  const expiry=Number(s.expires_at)||Date.now()/1000+(Number(s.expires_in)||3600);
  session={access_token:s.access_token,refresh_token:s.refresh_token,user:{id:s.user.id,email:s.user.email},expires:expiry*1000-60000};
  storeSession();return session.user;
 }
 async function login(email,password,remember=false){
  const s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});
  generation++;persistent=remember;return set(s);
 }
 async function token(force=false,rejectedToken=null){
  if(!session)throw expired();
  if(!force&&Date.now()<session.expires)return session.access_token;
  if(!refreshing){
   const epoch=generation,previous=session;
   let job;
   job=Promise.resolve().then(()=>refreshLock(async()=>{
    if(epoch!==generation||!session)throw expired();
    // Refresh-token rotation: use a newer token written by another viewer tab.
    const latest=persistent?readStored():null;
    if(latest&&latest.user.id===session.user.id&&latest.refresh_token!==previous.refresh_token)session=latest;
    if(Date.now()<session.expires&&(!force||session.access_token!==rejectedToken))return session.access_token;
    try{
     const s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});
     if(epoch!==generation||!session)throw expired();
     if(s?.user?.id!==session.user.id){clearSession();throw expired()}
     set(s);return session.access_token;
    }catch(e){
     if(epoch===generation&&[400,401,403].includes(e.status)){clearSession();throw expired()}
     throw e;
    }
   })).finally(()=>{if(refreshing===job)refreshing=null});
   refreshing=job;
  }
  return refreshing;
 }
 async function api(path,opts){
  const epoch=generation,t=await token();
  if(epoch!==generation)throw expired();
  try{return await request('/rest/v1/sorter_workspaces'+path,opts,t)}
  catch(e){
   // Mobile viewer retries an expired access token once. Never replay desktop writes.
   if(!persistent||e.status!==401||opts?.method&&opts.method!=='GET'||epoch!==generation)throw e;
   const next=await token(true,t);if(epoch!==generation)throw expired();
   try{return await request('/rest/v1/sorter_workspaces'+path,opts,next)}
   catch(err){if(epoch===generation&&err.status===401){clearSession();throw expired()}throw err}
  }
 }
  const filter=()=>{if(!session)throw Error('Sign in first');return '?owner_id=eq.'+encodeURIComponent(session.user.id)};
 async function load(){const rows=await api(filter()+'&select=data,revision');if(!Array.isArray(rows)||rows.length>1)throw Error('Unexpected workspace response');const row=rows[0];if(row&&(!Number.isSafeInteger(row.revision)||row.revision<1))throw Error('Invalid cloud revision');return row||null}
 async function save(data,revision){
  const body=JSON.stringify(revision===null?{data,revision:1}:{data,revision:revision+1});
  if(new TextEncoder().encode(body).length>4*1024*1024)throw Error('Workspace exceeds the 4 MB sync limit. Your local data is retained.');
  const rows=await api(revision===null?'?select=revision':filter()+'&revision=eq.'+revision+'&select=revision',{method:revision===null?'POST':'PATCH',headers:{Prefer:'return=representation'},body});
  if(!Array.isArray(rows)||rows.length!==1){const e=new Error('Cloud revision changed; sync stopped to protect your records.');e.conflict=true;throw e}
  if(!Number.isSafeInteger(rows[0].revision)||rows[0].revision!==(revision===null?1:revision+1))throw Error('Unexpected cloud revision');return rows[0].revision;
 }
 function signout(revoke=false){
  const t=session?.access_token;clearSession();
  return revoke&&t?request('/auth/v1/logout?scope=local',{method:'POST'},t).catch(()=>{}):Promise.resolve();
 }
 return {login,restore,load,save,signout,sessionKey,user:()=>session?.user||null};
})();
