/* Beyond the Dates · V130 Christmas pilot. Staging only. */
(() => {
'use strict';
const PROJECT='https://onamwjlwahkppkdjfxtt.supabase.co', KEY='sb_publishable_Bc1jsQZQTDa4H4x1ilw0WQ_rJ67YrCv';
const BASE='https://beyondthedates.github.io/beyond-the-dates-staging/', GIFT=BASE+'christmas-pilot.html';
const staff=new URLSearchParams(location.search).get('mode')==='staff';
const groups=[
 ['About your loved one',['What was their full name?','Did they have a nickname?','When and where were they born?','When did they pass away?','Where did they grow up?','Where did they spend most of their life?']],
 ['Family and relationships',['What were their parents’ names?','Did they have brothers or sisters?','Who was their spouse?','What were their children’s names?','Did they have grandchildren or great-grandchildren?','Who else held a special place in their life?']],
 ['Their life story',['What did they do for a living?','Did they serve in the military or a community organization?','What accomplishments were they proudest of?','What were their favorite hobbies or activities?','What was important to them?','Did they have a favorite Bible verse, saying, song or quotation?','What were important milestones in their life?']],
 ['Remembering who they were',['How would you describe their personality?','What always made them smile?','What is your favorite memory of them?','Was there something they always said?','What is the most important lesson they taught you?','What made them special to family and friends?','What should future generations know about them?','If you could tell them one more thing, what would it be?']],
 ['Final resting place',['What is the name of the cemetery?','Where is the cemetery located?','Do you know their burial plot or section?','Would you like their resting place displayed?']],
 ['Designing the Signature Memorial',['Is there a symbol, object or design that reminds you of them?','Did they have a favorite hobby, profession, animal or religious symbol?','Do you have a preferred color or finish?','Is there a particular design you would like?','Anything else you would like incorporated?']],
 ['Your memorial preferences',['Would you prefer a public or private memorial?','Would you like visitors to light virtual candles?','Would you like family and friends to submit memories?','Is there anything you would prefer not to display?']]
];
const prompts=groups.flatMap(g=>g[1]);
const $=id=>document.getElementById(id),app=$('app'),gate=$('gate'),feedback=$('feedback');
const client=window.supabase?.createClient(PROJECT,KEY,{auth:{flowType:'implicit',detectSessionInUrl:false}});
let sessionUser=null, epoch=0, busy=false, catalog=null, policyReturn=null;
const targets=new Map();
const el=(tag,text,cls)=>{let x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
const say=(t,near=null)=>{feedback.textContent=t||'';if(near)near.textContent=t||''};
const statusNode=()=>{const p=el('p','','pilot-inline-status');p.setAttribute('role','status');p.setAttribute('aria-live','polite');p.setAttribute('tabindex','-1');return p};
function focusHere(node){if(!node)return;node.setAttribute('tabindex','-1');node.focus?.({preventScroll:true});node.scrollIntoView?.({block:'start'});}
function notice(host,message){if(!host){say(message);return;}for(let parent=host.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;const p=statusNode();p.textContent=message;host.prepend(p);say(message);focusHere(p);}
async function renderAt(id,area,message){await render();notice(targets.get(id)?.[area]||targets.get(id)?.card,message);}
function closePolicies(){const panel=$('gift-policies');panel.hidden=true;if(sessionUser){app.hidden=false;policyReturn?.focus?.({preventScroll:true});policyReturn?.scrollIntoView?.({block:'center'});}policyReturn=null;}
function openPolicies(trigger){if(!sessionUser)return;policyReturn=trigger;app.hidden=true;$('gift-policies').hidden=false;focusHere($('gift-policies'));}

const card=(h,p)=>{let x=el('section',null,'legacy-card');x.append(el('h2',h));if(p)x.append(el('p',p,'legacy-muted'));return x};
const input=(type='text',value='')=>{let x=el('input');x.type=type;x.value=value;return x};
const area=(value='',max=1500)=>{let x=el('textarea');x.value=value;x.maxLength=max;x.rows=3;return x};
const field=(name,x)=>{const l=el('label',name);l.append(x);return l};
const checkbox=name=>{const l=el('label',null,'legacy-check'),x=input('checkbox');l.append(x,el('span',name));return {l,x}};
const button=(name,fn,cls='')=>{let b=el('button',name,cls);b.type='button';b.onclick=fn;return b};
const link=(name,url)=>{let a=el('a',name,'legacy-btn');a.href=url;return a};
const actions=(...items)=>{let x=el('div',null,'legacy-actions');x.append(...items);return x};
const route=id=>BASE+'?device='+id;
const signature=g=>g.package==='signature';
const money=cents=>'$'+(cents/100).toFixed(2);
function hide(message){epoch++;sessionUser=null;catalog=null;busy=false;policyReturn=null;$('gift-policies').hidden=true;targets.clear();app.replaceChildren();app.hidden=true;gate.hidden=false;document.body.removeAttribute('data-print');$('gate-message').textContent=message;say('');}
async function rpc(op,p={}) {
 const token=epoch,uid=sessionUser?.id;
 const {data,error}=await client.rpc('btd_christmas_v105',{op,p});
 if(token!==epoch||uid!==sessionUser?.id)throw Error('Session changed.');
 if(error)throw Error(error.message||'Request unavailable');
 if(data==null)throw Error('No confirmed server response');
 return data;
}
function guarded(fn,near=null){return async()=>{if(busy||!sessionUser)return;const token=epoch;busy=true;const controls=[...app.querySelectorAll('button,input,textarea,select')].map(x=>[x,x.disabled]);controls.forEach(([x])=>x.disabled=true);say('Saving staging rehearsal…',near);try{await fn(near);}catch(e){if(token===epoch){say(e.message||'Unable to complete request.',near);if(near?.isConnected)focusHere(near);}}finally{if(token===epoch){busy=false;controls.forEach(([x,d])=>{if(x.isConnected)x.disabled=d});}}};}
function form(host,caption,handler){const f=el('form',null,'pilot-form');const b=el('button',caption),status=statusNode();b.type='submit';f.onsubmit=e=>{e.preventDefault();guarded(handler,status)()};host.append(f);return {f,b,finish:()=>f.append(b,status)};}
function makeQr(url){if(!window.BtdQR)throw Error('QR encoder unavailable; do not print yet.');let m=window.BtdQR(url),n=m.length,k=5,c=el('canvas');c.width=c.height=(n+8)*k;c.setAttribute('aria-label','QR code linking to the staging gift activation page');const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#000';m.forEach((row,y)=>row.forEach((v,x)=>{if(v)ctx.fillRect((x+4)*k,(y+4)*k,k,k)}));return c}
// Safari on iPad can return from window.print() before the print snapshot is taken.
 // Keep the selected view isolated on screen and in print until the operator explicitly returns.
function printPart(mode){
 if(mode!=='card'&&mode!=='receipt')return;
 document.body.dataset.print=mode;
 window.print();
}
function exitPrint(){document.body.removeAttribute('data-print');}
const prototypePromise='This is an early prototype keepsake. If it fails, Beyond the Dates will provide an updated replacement free of charge. Your digital memorial and existing preservation account stay the same.';
function purchaserReceipt(r,returnAction=exitPrint){
 const direct=signature(r),receipt=el('div',null,'pilot-print pilot-receipt');receipt.id='print-receipt';
 receipt.append(el('h3','BEYOND THE DATES · TEST RECEIPT'),el('p','Reference: '+r.reference));
 if(r.purchaser_label)receipt.append(el('p','Purchaser: '+r.purchaser_label));
 receipt.append(el('p',(direct?'Signature Memorial':'Digital Legacy')+' simulated cash amount: '+money(r.cash_cents)),el('p','Actual payment collected: $0.00'),el('p',direct?'Paid in full (simulation only) · Digital Legacy included · Custom design fee waived · Remaining package balance $0.00.':'Signature upgrade credit: $79.99; simulated remaining balance $40.01 when requested.'));
 if(r.prototype)receipt.append(el('p',prototypePromise));
 receipt.append(el('p','Separate purchaser receipt — not part of the recipient’s gift card.'),button('Print simulated receipt',()=>printPart('receipt')),button('Return to reservation',returnAction,'pilot-print-return secondary'));
 return receipt;
}
function viewReceipt(r){
 const sec=card('Purchaser receipt','Staging only. No activation code is included.');sec.classList.add('pilot-issued');
 sec.append(purchaserReceipt(r,guarded(async()=>{await render()})),button('Return to gift records',guarded(async()=>{await render()}),'secondary'));app.replaceChildren(sec);focusHere(sec);
}
function issuedCard(r){
 const direct=signature(r);
 const sec=card('Reservation confirmed','The private code appears only here. Print the rehearsal card now. If lost before claiming, void it and reserve a different test reference.');
 sec.classList.add('pilot-issued');
 const print=el('div',null,'pilot-print');print.id='print-card';
 const front=el('div',null,'pilot-card pilot-card-front');front.append(el('p','BEYOND THE DATES'),el('h3','A Christmas Gift of Remembrance'),el('p',direct?'Signature Memorial · Activation Card':'Digital Legacy · Activation Card'),el('small','Founding customer rehearsal'),el('p','STAGING TEST — NOT A LIVE GIFT','pilot-warn'));
 const back=el('div',null,'pilot-card pilot-card-back'),qr=makeQr(GIFT),copy=el('div');copy.append(el('p','Scan to activate'),el('p','Use your own verified test account. Enter this private code:'),el('div',r.code.match(r.code.length===12?/.{1,4}/g:/.{1,8}/g).join('-'),'pilot-code'),el('p','STAGING TEST ONLY','pilot-warn'));back.append(qr,copy);
 print.append(front,back);const note=el('p','3.5 × 2 inches each side; print at 100% / actual size. The QR contains the activation page only, never the code.','screen-only');print.append(note,button('Print rehearsal activation card',()=>printPart('card')),button('Return to reservation',exitPrint,'pilot-print-return secondary'));
 const receipt=purchaserReceipt(r);
 if(r.prototype)sec.append(el('p',prototypePromise,'pilot-state'));
 sec.append(print,receipt,button('Close and refresh (code disappears)',guarded(async()=>{await render();say('Reservation saved. Code is not retrievable.')}),'secondary'));app.replaceChildren(sec);sec.scrollIntoView({block:'start'});
}
function claimForm(hidden=false){
 const c=card('Activate your gift','Step 2 · Enter the private code from your activation card and a fictional loved one’s name. Your digital memorial starts private; no physical item is needed.');
 if(sessionUser?.email)c.append(el('p','Signed in as '+sessionUser.email+'. Use the recipient’s own verified account, not the purchaser’s.','pilot-state'));
 const code=input('text'),name=input('text');code.required=true;code.autocomplete='off';code.spellcheck=false;code.maxLength=48;code.autocapitalize='characters';code.placeholder='ABCD-EFGH-JKLM';name.required=true;name.maxLength=200;name.placeholder='TEST Father';
 const notices=[['terms','I accept the current draft Terms of Service.'],['privacy','I acknowledge the current draft Privacy Policy.'],['preservation','I accept the draft preservation terms.'],['liability','I accept the draft liability terms.'],['backup','I understand I should keep independent backups.']].map(([k,t])=>[k,checkbox(t)]);
 const ack=checkbox('I confirm fictional staging use only; no actual payment or real family information.');
 const {f,finish}=form(c,'Activate rehearsal gift',async()=>{const consent=Object.fromEntries(notices.map(([k,o])=>[k,o.x.checked]));if(!ack.x.checked||Object.values(consent).some(v=>!v))throw Error('Review and confirm all notices.');const r=await rpc('claim',{code:code.value,name:name.value.trim(),ack:true,consent,agreements:catalog.agreements});if(!r.ok)throw Error(r.message+' Check that you are signed in with the intended recipient’s email and that the code has not already been used.');code.value='';await renderAt(r.id,'card','Your private test memorial is ready. Nothing is published.');});
 const policies=button('Read the draft policies',()=>openPolicies(policies),'secondary');f.append(field('Private activation code',code),field('Fictional memorial name',name),policies,...notices.map(([_,o])=>o.l),ack.l);finish();c.hidden=hidden;app.append(c);return c;
}
function familyGift(g,older=false){
 const direct=signature(g);
 const c=card('Your gift · '+g.reference,'Welcome to Beyond the Dates. Your memorial belongs to you. Only you decide when to publish or share it.');const target={card:c};targets.set(g.id,target);
 c.append(el('p','Step 3 · Build your loved one’s memorial. Your gift includes 500 MB and the first 12 months of preservation from activation. After that, standard preservation is $10 per year.','pilot-state'),actions(link('Open Family Dashboard','./?account=dashboard&quickStart=1'),link('Open visitor route',route(g.route_id))));
 if(g.prototype){const pilot=el('section',null,'legacy-record');pilot.append(el('h3','Founding customer prototype'),el('p',prototypePromise),el('p',g.upgrade_state==='route_verified_test'?'Keepsake route verified in staging.':'Your digital memorial is ready now; the physical keepsake can be linked after testing.'),el('p','Test replacements recorded: '+(g.replacement_count||0)));c.append(pilot);}
 const u=el('section',null,'legacy-record');target.upgrade=u;u.append(el('h3','Your custom Signature Memorial'),el('p',direct?'Your Signature gift includes your digital memorial and personalized keepsake; no additional package payment or custom design fee. '+(g.upgrade_state==='route_verified_test'?'Test routes verified.':'Share optional fictional design ideas below.'):g.upgrade_state==='none'?'If you wish, share a fictional design idea. We can develop the custom keepsake separately; your existing memorial and preservation account remain intact.':'Request status: '+g.upgrade_state.replaceAll('_',' '),'pilot-state'));
 if(direct?g.upgrade_state==='recorded_test':['none','requested'].includes(g.upgrade_state)){const notes=area(g.design,2000);const {f,finish}=form(u,direct?'Save Signature design':'Request custom design',async()=>{await rpc(direct?'save_signature_design':'request_upgrade',{id:g.id,design:notes.value});await renderAt(g.id,'upgrade',direct?'Fictional Signature design saved. No additional payment required.':'Fictional design request saved. No payment collected.')});f.append(field('Optional design notes',notes));finish();}
 c.append(u);
 const q=el('section',null,'legacy-record');target.questionnaire=q;q.append(el('h3','Memorial questionnaire · '+g.reference),el('p','Every question is optional. Use fictional answers only in staging. You can return to edit them later. Your answers stay private unless you explicitly authorize the staff member who reserved your gift.'));
 const {f,finish}=form(q,'Save questionnaire',async status=>{let answers={};for(const [key,x] of fields){if(x.value.trim())answers[key]=x.value.trim();}await rpc('answers',{id:g.id,answers});say('Questionnaire saved privately.',status);focusHere(status);});let fields=[],i=0;
 for(const [heading,questions] of groups){let details=el('details');let summary=el('summary',heading);details.append(summary);for(const question of questions){let key='q'+(++i),x=area(g.answers?.[key]||'');fields.push([key,x]);details.append(field(i+'. '+question,x));}f.append(details)}finish();
 q.append(el('p','Photos, videos, voice recordings and other files can be added through your Family Dashboard. Do not submit real files in staging.','legacy-muted'));c.append(q);
 const h=el('section',null,'legacy-record');target.assistance=h;const assistanceStatus=statusNode();h.append(assistanceStatus);h.append(el('h3','Optional setup assistance'),el('p','Authorize only the staff member who reserved this gift to read your questionnaire and propose a draft life story for 14 days. Access can be revoked immediately; they cannot publish or edit your memorial directly. Previously viewed information cannot be unseen.'));
 const active=g.assistance_until&&new Date(g.assistance_until)>new Date();h.append(el('p',active?'Assistance is active until '+new Date(g.assistance_until).toLocaleString():'Assistance is not active.','pilot-state'));
 if(active)h.append(button('Revoke assistance',guarded(async()=>{await rpc('revoke_help',{id:g.id});await renderAt(g.id,'assistance','Assistance revoked.');},assistanceStatus),'secondary'));else{const consent=checkbox('I authorize the issuing staff member to read these fictional responses and propose a private draft.');h.append(consent.l,button('Authorize for 14 days',guarded(async()=>{if(!consent.x.checked)throw Error('Confirm optional access first.');await rpc('grant_help',{id:g.id,ack:true});await renderAt(g.id,'assistance','Assistance authorized.');},assistanceStatus)));}
 if(g.draft&&g.draft_revision){h.append(el('h3','Review your proposed life story'),el('div',g.draft,'pilot-draft'),el('p','Accepting adds this story only to a private memorial with an empty life story; nothing is published. If you already have a story, use the dashboard to combine it manually.'));const a=checkbox('I reviewed and approve this exact draft.');h.append(a.l,button('Accept this private draft',guarded(async()=>{if(!a.x.checked)throw Error('Confirm your review first.');await rpc('accept_draft',{id:g.id,revision:g.draft_revision,ack:true});await renderAt(g.id,'assistance','Approved draft saved privately. Assistance ended.');},assistanceStatus)));}
 c.append(h);if(older){const folded=el('details',null,'legacy-record');folded.append(el('summary','Earlier gift · '+g.reference),c);app.append(folded)}else app.append(c);
}
function staffGift(g){
 const direct=signature(g);
 const c=card(g.reference+' · '+g.state,'Simulated cash only. '+(direct?'Signature Memorial $120.00':'Digital Legacy $79.99')+' · Actual charges $0.00.');targets.set(g.id,{card:c});const staffStatus=statusNode();c.append(staffStatus);c.append(el('p',direct?(g.state==='void'?'Reservation voided — no live cash collected.':'Signature gift · Full simulated cash purchase · Remaining package balance $0.00 · '+(g.state==='reserved'?'Awaiting activation':g.upgrade_state==='route_verified_test'?'Route verified test':'Physical QA pending')):'Signature upgrade: '+g.upgrade_state.replaceAll('_',' ')+' · Recorded test balance '+money(g.upgrade_cents)));
 if(g.purchaser_label)c.append(el('p','Purchaser (staff only): '+g.purchaser_label));
 if(g.state!=='void')c.append(button('View purchaser receipt',()=>viewReceipt(g),'secondary'));
 if(g.prototype)c.append(el('p',prototypePromise),el('p','Test replacements: '+(g.replacement_count||0)+(g.physical_serial?' · Current test serial: '+g.physical_serial:'')));
 if(direct&&g.state==='claimed')c.append(el('p','Design: '+(g.design||'Not provided yet')));
 if(g.state==='reserved')c.append(button('Void unused code',guarded(async()=>{if(!window.confirm('Void this unused rehearsal code? It cannot be claimed.'))return;await rpc('void',{id:g.id});await renderAt(g.id,'card','Unused code voided.');},staffStatus),'secondary'));
 if(!direct&&g.upgrade_state==='requested'){const a=checkbox('I confirm the simulated $40.01 cash upgrade record; no real payment.');c.append(el('p','Design: '+g.design),a.l,button('Record mock Signature upgrade',guarded(async()=>{if(!a.x.checked)throw Error('Confirm simulation only.');await rpc('record_upgrade',{id:g.id,ack:true});await renderAt(g.id,'card','Upgrade recorded. Existing route retained.');},staffStatus)));}
 if(g.upgrade_state==='recorded_test'&&g.route_id){const sn=input(),nfc=input(),qr=input(),qa=checkbox('I confirm both readback routes match and the fictional physical QA is complete.');sn.placeholder='TEST-DOVE-001';c.append(el('p','Expected NFC / QR URL: '+route(g.route_id)),field('TEST serial',sn),field('NFC readback',nfc),field('QR readback',qr),qa.l,button('Verify matching test routes',guarded(async()=>{await rpc('verify_route',{id:g.id,serial:sn.value.trim().toUpperCase(),nfc:nfc.value.trim(),qr:qr.value.trim(),qa:qa.x.checked});await renderAt(g.id,'card','Simulated route QA recorded.');},staffStatus)));}
 if(g.prototype&&g.upgrade_state==='route_verified_test'&&g.route_id){
 const sn=input(),nfc=input(),qr=input(),qa=checkbox('I confirm this is a complimentary test replacement, and both readbacks match the existing memorial.');
 sn.placeholder='TEST-REPLACEMENT-001';const replacement=el('section',null,'legacy-record');replacement.append(el('h3','Complimentary prototype replacement'),el('p','Use the original route for the new keepsake. Do not create a new memorial or preservation charge: '+route(g.route_id)),field('New TEST serial',sn),field('Replacement NFC readback',nfc),field('Replacement QR readback',qr),qa.l,button('Verify no-charge replacement routes',guarded(async()=>{await rpc('verify_replacement',{id:g.id,serial:sn.value.trim().toUpperCase(),nfc:nfc.value.trim(),qr:qr.value.trim(),qa:qa.x.checked});await renderAt(g.id,'card','Replacement QA saved. Same memorial, no new charge.');},staffStatus)));c.append(replacement);}
 if(g.assistance_active){const host=el('div',null,'legacy-record');host.append(el('h3','Authorized assistance'),el('p','Read only the opted-in fictional questionnaire and propose a draft. Each read and write is audited.'));host.append(button('Open authorized questionnaire',guarded(async()=>{const r=await rpc('staff_read',{id:g.id});host.replaceChildren(el('h3','Fictional questionnaire'));for(let i=0;i<prompts.length;i++){const v=r.answers?.['q'+(i+1)];if(v){host.append(el('strong',prompts[i]),el('p',v,'pilot-draft'));}}let draft=area(r.draft,12000);draft.rows=8;host.append(field('Propose a private life story draft',draft),button('Send draft for owner review',guarded(async()=>{await rpc('staff_draft',{id:g.id,draft:draft.value});await renderAt(g.id,'card','Draft saved for owner review. No memorial was edited or published.');},staffStatus)));say('Authorized questionnaire opened.',staffStatus);focusHere(host);},staffStatus)));c.append(host);}
 app.append(c);
}
function issueForm(){
 const c=card('Reserve a rehearsal gift','Create a one-time code bound to the intended verified test account. The code is displayed once, never included in the QR URL. No live customer should be enrolled here.');
 const ref=input('text','TEST-000001'),email=input('email');ref.required=email.required=true;ref.maxLength=55;email.maxLength=254;email.autocomplete='off';
 const pkg=el('select');for(const [value,label] of [['digital','Digital Legacy — $79.99'],['signature','Signature Memorial — $120.00 (includes Digital Legacy)']]){const option=el('option',label);option.value=value;pkg.append(option)}pkg.value='digital';
 const buyer=input('text');buyer.maxLength=100;buyer.placeholder='TEST Gift Purchaser';buyer.autocomplete='off';const prototype=checkbox('Founding customer prototype: replace free of charge if it fails.');prototype.x.disabled=true;
 const summary=el('p','Digital Legacy: $79.99 simulated cash.','pilot-state');const a=checkbox('I confirm the selected amount is simulated cash only. I will use a fictional memorial and authorized test account.');
 pkg.onchange=()=>{a.x.checked=false;prototype.x.disabled=pkg.value!=='signature';if(prototype.x.disabled)prototype.x.checked=false;summary.textContent=pkg.value==='signature'?'Signature Memorial: $120.00 simulated cash; no upgrade balance or custom design fee.':'Digital Legacy: $79.99 simulated cash.';};
 const {f,finish}=form(c,'Reserve test activation code',async()=>{if(!a.x.checked)throw Error('Confirm rehearsal first.');if(!window.BtdQR)throw Error('QR encoder unavailable. Retry before reserving.');const selected=pkg.value,expected=catalog.gift_packages?.[selected];if(expected!==(selected==='signature'?12000:7999))throw Error('Gift package unavailable; refresh before reserving.');if(prototype.x.checked&&!buyer.value.trim())throw Error('Enter a fictional purchaser label beginning TEST.');const r=await rpc('issue',{reference:ref.value,email:email.value,package:selected,ack:true,purchaser_label:buyer.value.trim()||null,prototype:prototype.x.checked});if(r.package!==selected||r.cash_cents!==expected||r.actual_charge_cents!==0)throw Error('Unexpected reservation details. Refresh to review and void this reservation before retrying.');email.value='';ref.value='';issuedCard(r);say('Test gift reserved; code displayed once. No payment collected.');});f.append(field('Unique TEST reference',ref),field('Recipient’s own test account email (not the purchaser)',email),field('Gift package',pkg),summary,a.l,field('Purchaser label for separate receipt (fictional TEST label)',buyer),prototype.l);finish();app.append(c);
}
async function render(){
 const records=await rpc(staff?'staff_list':'mine');exitPrint();targets.clear();app.replaceChildren();
 app.append(actions(el('span','Verified staging session'),button('Sign out',async()=>{hide('Signing out…');await client.auth.signOut({scope:'local'});hide('Signed out.');},'secondary')));
 if(staff){issueForm();for(const g of records)staffGift(g);if(!records.length)app.append(card('No rehearsal gifts reserved yet'));}
 else{const claim=claimForm(records.length>0);if(records.length)app.append(button('Activate another rehearsal gift',()=>{claim.hidden=false;focusHere(claim);},'secondary'));records.forEach((g,i)=>familyGift(g,i>0));}
}
async function init(){
 const token=++epoch;try{if(!client)throw Error('Staging sign-in unavailable.');const {data,error}=await client.auth.getSession();if(error||!data?.session?.user)throw Error('Sign in with a verified staging test account.');if(token!==epoch)return;sessionUser=data.session.user;catalog=await rpc('catalog');if(catalog.mode!=='simulation_only')throw Error('Unexpected payment mode');await render();if(token!==epoch)return;gate.hidden=true;app.hidden=false;say('');}catch(e){if(token===epoch)hide(e.message);}
}
document.querySelectorAll('.gift-policy-back').forEach(b=>b.onclick=closePolicies);
if(staff){if($('gate-heading'))$('gate-heading').textContent='Verified staff account';if($('gate-instructions'))$('gate-instructions').textContent='Sign in with your authorized staging staff account to reserve test gifts and print separate receipts.';$('gift-signin').href='./?account=signin&return=christmas-staff';$('title').textContent='Christmas founding customer rehearsal';$('description').textContent='Reserve a test gift, record simulated cash, prepare the activation card and support owner-approved memorial setup.';}
$('retry').onclick=init;client?.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'||(sessionUser&&s?.user?.id!==sessionUser.id))hide('Session changed. Sign in again.');});addEventListener('pagehide',()=>hide('Session closed.'));addEventListener('pageshow',e=>{if(e.persisted)init();});init();
})();
