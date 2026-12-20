'use strict';
/* Browser public credentials only. Identity is provided by the user's access token. */
const SorterCloud=(()=>{
 const base='https://iapoknkctdzbvtnzccrw.supabase.co',key='sb_publishable_AGuAw7LqA7vghpM80hALQg_auBzEztP';
 let session=null,refreshing=null;
 async function request(path,opts={},token){
  const headers={apikey:key,'Content-Type':'application/json',...(opts.headers||{})};
  if(token)headers.Authorization='Bearer '+token;
  const response=await fetch(base+path,{...opts,headers,cache:'no-store',signal:AbortSignal.timeout(15000)});
  const raw=await response.text();let data;try{data=raw?JSON.parse(raw):null}catch{data=null}
  if(!response.ok){const err=new Error(data?.msg||data?.message||data?.error_description||'Server error '+response.status);err.status=response.status;throw err}
  return data;
 }
 function set(s){if(!s?.access_token||!s?.refresh_token||!s?.user?.id)throw Error('Invalid session');session={...s,expires:Date.now()+((s.expires_in||3600)-60)*1000};return s.user}
 async function login(email,password){return set(await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})}))}
 async function token(){if(!session)throw Error('Sign in first');if(Date.now()<session.expires)return session.access_token;
  if(!refreshing)refreshing=request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})}).then(s=>{set(s);return session.access_token}).finally(()=>refreshing=null);
  return refreshing;
 }
 async function api(path,opts){const t=await token();return request('/rest/v1/sorter_workspaces'+path,opts,t)}
 const filter=()=>{if(!session)throw Error('Sign in first');return '?owner_id=eq.'+encodeURIComponent(session.user.id)};
 async function load(){const rows=await api(filter()+'&select=data,revision');if(!Array.isArray(rows)||rows.length>1)throw Error('Unexpected workspace response');const row=rows[0];if(row&&(!Number.isSafeInteger(row.revision)||row.revision<1))throw Error('Invalid cloud revision');return row||null}
 async function save(data,revision){
  const body=JSON.stringify(revision===null?{data,revision:1}:{data,revision:revision+1});
  if(new TextEncoder().encode(body).length>4*1024*1024)throw Error('Workspace exceeds the 4 MB sync limit. Your local data is retained.');
  const rows=await api(revision===null?'?select=revision':filter()+'&revision=eq.'+revision+'&select=revision',{method:revision===null?'POST':'PATCH',headers:{Prefer:'return=representation'},body});
  if(!Array.isArray(rows)||rows.length!==1){const e=new Error('Cloud revision changed; sync stopped to protect your records.');e.conflict=true;throw e}
  if(!Number.isSafeInteger(rows[0].revision)||rows[0].revision!==(revision===null?1:revision+1))throw Error('Unexpected cloud revision');return rows[0].revision;
 }
 function signout(){session=null;refreshing=null}
 return {login,load,save,signout,user:()=>session?.user||null};
})();
