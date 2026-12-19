/* V110–114 staging support. Only approved preview text; no live email, model, or payment integration. */
(()=>{
'use strict';
const staff=new URLSearchParams(location.search).get('mode')==='staff';
const client=window.supabase?.createClient('https://onamwjlwahkppkdjfxtt.supabase.co','sb_publishable_Bc1jsQZQTDa4H4x1ilw0WQ_rJ67YrCv',{auth:{flowType:'implicit',detectSessionInUrl:false}});
const $=id=>document.getElementById(id),app=$('app'),gate=$('gate'),bar=$('toolbar');
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);if(cls)n.className=cls;return n};
const fmt=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
const day=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
const statusLabels={uploads_paused:'Temporarily suspended',grace:'Grace period',extended:'Extended grace',due_today:'Due today',due_soon:'Due soon',current:'Current',open:'Open',superseded:'Schedule or owner changed',cancelled:'Cancelled',recorded:'Simulated payment recorded',closed:'Closed',preview_ready:'Reply preview ready',needs_review:'Human review required'};
const labelState=s=>statusLabels[s]||s;
let epoch=0,account=null,busy=false;
function tell(msg){const r=$('result');r.textContent=msg;r.hidden=!msg;if(msg){r.focus();r.scrollIntoView?.({block:'nearest'})}}
function panel(title,desc){const s=el('section',undefined,'panel');s.append(el('h2',title));if(desc)s.append(el('p',desc,'muted'));app.append(s);return s}
function label(root,title,control){const l=el('label',title);l.append(control);root.append(l);return control}
function option(root,name,options){const s=el('select');for(const [v,t] of options){const o=el('option',t);o.value=String(v);s.append(o)}s.value=String(options[0][0]);return label(root,name,s)}
function tick(root,txt){const l=el('label',undefined,'check'),c=el('input');c.type='checkbox';c.required=true;l.append(c,el('span',txt));root.append(l);return c}
function button(root,title,fn,cls){const b=el('button',title,cls);b.type='button';b.onclick=fn;root.append(b);return b}
function lock(v){busy=v;for(const n of app.querySelectorAll('button,input,textarea,select'))n.disabled=v;$('refresh').disabled=v}
function clear(msg,login=true){epoch++;account=null;busy=false;app.replaceChildren();app.hidden=true;bar.hidden=true;gate.hidden=!login;$('password').value='';$('session-status').textContent=msg;tell('')}
async function rpc(action,p={}){const {data,error}=await client.rpc('btd114_support',{action,p});if(error)throw error;if(data?.mode!=='simulation_only')throw Error('Unexpected staging response');return data}
async function mutate(action,p){if(busy||!account)return;const mark=epoch;lock(true);tell('Saving rehearsal…');try{await rpc(action,p);if(mark!==epoch)return;const ok=await load();if(ok)tell('Saved. No real payment or external message was sent.');else if(account)tell('Saved, but refresh failed. Verify before retrying.');}catch(e){if(mark===epoch)tell(e.message||'Unable to save. Review or refresh before retrying.')}finally{if(mark===epoch)lock(false)}}
function ownerView(d){
 panel('Renew or reactivate','Sign in to review your private preservation schedule. The first year is included; prepaid years extend the next renewal. Staging only: no payment or message will be sent. Existing privacy preferences remain unchanged.');
 if(!d.accounts.length)panel('No preservation schedules','Activate a fictional test gift first.');
 for(const a of d.accounts){
  const s=panel(a.name, a.state==='uploads_paused'?'Your memories are still here. Public viewing and uploads are paused. You can download your backup from the Family Dashboard.':'Your preservation schedule is private.');
  s.append(el('p',labelState(a.state),'status'),el('p',fmt(a.annual_cents)+' per year · Next renewal '+day(a.due_on)),el('p','Grace through '+day(a.grace_until)));
  const back=el('a','Open Family Dashboard');back.href='./?account=dashboard';s.append(back);
  for(const r of a.requests){
   const line=el('div',undefined,'record');line.append(el('strong',r.years+' year'+(r.years===1?'':'s')+' · '+fmt(r.total_cents)+' · '+r.method),el('p',labelState(r.state)));
   if(['open','superseded'].includes(r.state)){const ack=tick(line,'Cancel this request only; no payment or coverage change.');button(line,'Cancel request',()=>{if(ack.checked)mutate('cancel',{id:r.id,acknowledged:true});else tell('Confirm cancellation first.')},'secondary')}
   s.append(line)
  }
  if(!a.fictional){s.append(el('p','Only memorials named with a TEST prefix may submit a rehearsal. Your existing records remain unchanged.'));continue}
  if(a.requests.some(r=>r.state==='open'||r.state==='superseded'))continue;
  const f=el('form',undefined,'record'),years=option(f,'Additional preservation years',Array.from({length:10},(_,i)=>[i+1,i+1+' year'+(i?'s':'')])),method=option(f,'How would you like help?',[['cash','Cash payment rehearsal'],['check','Check payment rehearsal'],['email','Email renewal instructions preview']]);
  const total=el('p',fmt(a.annual_cents),'notice'),desc=el('p','Only staff can confirm a simulated cash or check payment. No actual funds move.');f.append(total,desc);
  const ack=tick(f,'I reviewed the fictional schedule, amount and method. I understand that this is not a payment.');
  const update=()=>{total.textContent='Simulated total: '+fmt(a.annual_cents*Number(years.value));ack.checked=false;desc.textContent=method.value==='email'?'The business can review this request. No email will be sent and online checkout is not connected.':'Only authorized preservation staff can confirm a simulated payment. No actual funds move.'};years.onchange=method.onchange=update;update();
  const submit=el('button','Save renewal request');submit.type='submit';f.append(submit);let last='',id=null;
  f.onsubmit=e=>{e.preventDefault();if(!ack.checked||busy)return;const p={cycle_id:a.id,expected_due_on:a.due_on,expected_annual_cents:a.annual_cents,years:Number(years.value),expected_total_cents:a.annual_cents*Number(years.value),method:method.value,acknowledged:true};const k=JSON.stringify(p);if(k!==last){last=k;id=crypto.randomUUID()}mutate('request',{...p,id})};s.append(f);
 }
}
function staffView(d){
 const overview=panel('Customer support inbox','Fictional examples only. No Gmail, Apple Mail, Resend inbound, AI API or live checkout is connected. Original rehearsal text is not stored in the support tables.');
 const g=el('div',undefined,'grid');for(const [n,v] of [['Open renewal requests',d.requests.filter(r=>r.state==='open').length],['Needs human review',d.emails.filter(r=>r.state==='needs_review').length],['Actual charges',fmt(d.actual_charge_cents)],['External messages',d.external_messages]]){const m=el('div',undefined,'metric');m.append(el('span',n),el('strong',v));g.append(m)}overview.append(g);
 const rbox=panel('Renewal and reactivation requests','Only authorized preservation staff can record cash/check after reviewing the exact term, rate and date. Open requests do not change coverage.');
 if(!d.requests.length)rbox.append(el('p','No rehearsal requests.'));
 for(const r of d.requests){const row=el('article',undefined,'record');row.append(el('h3',r.reference),el('p',labelState(r.state)+' · '+r.method+' · '+r.years+' year'+(r.years===1?'':'s')+' · '+fmt(r.total_cents)),el('p','Quoted renewal date: '+day(r.due_on)));
  if(r.state==='open'&&r.method!=='email'&&d.preservation){const a=tick(row,'I verified this fictional cash/check rehearsal. No real payment was collected.');button(row,'Record simulated payment',()=>{if(a.checked)mutate('record_payment',{id:r.id,acknowledged:true});else tell('Confirm the fictional payment first.')});}
  if(r.state==='open'&&r.method==='email'&&d.support){row.append(el('p','Approved guide: Ask the verified owner to sign in to the secure staging renewal page. No message is sent.'));const a=tick(row,'Reviewed the fictional guide. No email or payment.');button(row,'Close guide rehearsal',()=>{if(a.checked)mutate('close_guide',{id:r.id,acknowledged:true});else tell('Confirm review first.')});}
  rbox.append(row);
 }
 if(d.support){
  const s=panel('Rehearse an incoming email','Use a fictional sample, never paste a real customer message, address, card number, password, activation code or sensitive memorial information. The local rules classify the example; only the category and approved preview are saved.');
  const f=el('form'),sample=option(f,'Sample message',[['','Choose or type a fictional example'],['I would like to renew my memorial','Renewal'],['How do I activate my gift','Activation'],['How do I mount my keepsake','Installation'],['What is the package price','Pricing'],['I forgot my password','Password recovery'],['Where is my order','Order support'],['I already paid but the memorial is suspended','Disputed payment'],['I need a hardship waiver','Hardship']]),body=el('textarea');body.rows=4;body.maxLength=1000;body.required=true;body.autocomplete='off';body.spellcheck=false;
  label(f,'Fictional message',body);const a=tick(f,'I confirm this is a fictional rehearsal. No real email will be read or sent.');sample.onchange=()=>{body.value=sample.value;a.checked=false};body.oninput=()=>a.checked=false;
  const b=el('button','Classify and preview reply');b.type='submit';f.append(b);let retry='',id=null;f.onsubmit=e=>{e.preventDefault();if(busy||!a.checked||!body.value.trim())return;let msg=body.value.trim();if(msg!==retry){id=crypto.randomUUID();retry=msg}body.value='';a.checked=false;mutate('classify',{id,body:msg,acknowledged:true})};s.append(f);
  const inbox=panel('Email rehearsal history','Approved response language only. Human-review cases never get a payment or access-change instruction.');
  if(!d.emails.length)inbox.append(el('p','No email rehearsals yet.'));
  for(const r of d.emails){const n=el('article',undefined,'record');n.append(el('h3',r.classification+' · '+labelState(r.state)),el('p',new Date(r.created_at).toLocaleString()),el('p',r.preview,'notice'));if(r.state!=='closed'){const a=tick(n,'I reviewed this preview. No external message was sent.');button(n,'Close rehearsal',()=>{if(a.checked)mutate('close_email',{id:r.id,acknowledged:true});else tell('Confirm review first.')},'secondary')}inbox.append(n)}
 }
 if(d.owner){const rec=panel('Support recovery export','Owner-only JSON of fictional support requests, classifications and audit. Contains account references; store privately. This is not a full database backup.');
  button(rec,'Download staging support recovery JSON',async()=>{if(busy)return;const mark=epoch;lock(true);try{const data=await rpc('recovery');if(mark!==epoch)return;if(data.format!=='btd_support_stage_v114')throw Error('Unexpected export');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='TEST-support-recovery.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);tell('Support recovery export prepared. Store privately.')}catch{if(mark===epoch)tell('Unable to prepare the export.')}finally{if(mark===epoch)lock(false)}},'secondary')}
 if(d.events.length){const audit=panel('Support activity','Most recent 250 rehearsal events; no raw message content.');for(const r of d.events)audit.append(el('p',new Date(r.happened_at).toLocaleString()+' · '+r.kind.replaceAll('_',' ')+' · '+r.item_id.slice(0,8)))}
}
async function load(){const mark=++epoch;lock(true);app.replaceChildren();try{if(!client)throw Error('Sign-in service unavailable');const {data,error}=await client.auth.getUser();if(mark!==epoch)return false;if(error||!data?.user){clear('Sign in with a verified staging account.');return false;}account=data.user.id;const d=await rpc(staff?'snapshot':'mine');if(mark!==epoch)return false;gate.hidden=true;bar.hidden=false;app.hidden=false;$('session-status').textContent='Verified staging session · '+(staff?'Business support':'Private family renewal');tell('');(staff?staffView:ownerView)(d);return true;}catch(e){if(mark===epoch){app.replaceChildren();app.hidden=true;bar.hidden=!account;gate.hidden=!!account;$('session-status').textContent=e.code==='42501'?'This account does not have access to this section. Sign out and use the correct account.':'Unable to load the staging service. Refresh or sign in again.';}return false;}finally{if(mark===epoch)lock(false)}}
if(staff){$('heading').textContent='Customer support & email rehearsals';$('back').href='operations-management.html';$('back').textContent='Business Management'}
$('login').onsubmit=async e=>{e.preventDefault();if(!client)return;const mark=epoch,b=$('login').querySelector('button');b.disabled=true;try{const {error}=await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});$('password').value='';if(mark!==epoch)return;if(error)throw error;await load()}catch{$('password').value='';if(mark===epoch)$('session-status').textContent='Sign-in failed. Verify your account and try again.'}finally{b.disabled=false}};
$('refresh').onclick=()=>{if(!busy)load()};$('logout').onclick=async()=>{clear('Signing out…',false);try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;clear('Signed out.')}catch{clear('Unable to verify sign-out. Close the page and retry.',false);bar.hidden=false}};
client?.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'||(account&&s?.user?.id!==account))clear('Session changed. Sign in again.')});
addEventListener('pagehide',()=>clear('Session closed.',false));addEventListener('pageshow',e=>{if(e.persisted)load()});load();
})();
