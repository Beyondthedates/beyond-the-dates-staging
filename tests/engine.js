(async()=>{
const frame=document.getElementById('test'), results=[],errors=[],reports=[];
let win,doc,current;
const pause=(n=30)=>new Promise(ok=>setTimeout(ok,n));
async function wait(fn){for(let i=0;i<50;i++){if(fn())return;await pause(30)}throw Error('timeout '+String(fn).slice(0,70))}
const el=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)];
const text=(s='body')=>el(s)?.innerText||'';
const button=t=>all('button,a,summary').find(b=>b.textContent.trim()===t&&!b.disabled);
const set=(s,x)=>{const n=el(s);n.value=x;n.dispatchEvent(new win.Event('change',{bubbles:true}))};
const check=(b,n)=>{if(!b)throw Error(n);results.push([current,n])};
function width(n){const dx=doc.documentElement.scrollWidth-win.innerWidth;check(dx<=1,n+' overflow '+dx)}
const click=async n=>{if(!n)throw Error('Control missing');n.click();await pause()};
async function go(p,role='out',portal='memorial_available'){
 current=p+' '+role;
 const start=performance.now();const expected=new URL('/site/'+p,location.href).pathname;
 const loaded=new Promise(ok=>frame.onload=()=>{
   if(frame.contentWindow.location.pathname===expected && frame.contentDocument.readyState==='complete')ok();
 });
 const url=new URL('/site/'+p,location.href);
 url.searchParams.set('fixture',role);url.searchParams.set('portal',portal);
 frame.src=url.href;
 await loaded;win=frame.contentWindow;doc=frame.contentDocument;await pause();
 reports.push([current,Math.round(performance.now()-start),text().slice(-75)]);
 width(current);
}
async function run(n,cb){try{await cb()}catch(e){errors.push([current,n,String(e),text().slice(-145)])}}
const device='11111111-1111-4111-a111-111111111111';
async function tabs(p,selector,n){
 await go(p,'in');
 const names=all(selector).map(b=>b.textContent);
 check(names.length===n,'tabs '+names);
 for(const [i,name] of names.entries()){
  await run(name,async()=>{
   await click(all(selector)[i]);width(name);
   const target=el('#dash-content,#body,#content')||el('main');
   reports.push([name,target?.innerText.slice(-105)]);
   check(target?.innerText.trim().length>4,name+' visible');
   if(name==='Home'){
    check(text('#v90-family').includes('Due in 7 days')&&text('#v90-family').includes('6 keepsakes'),'shared renewal');
    await click(button('Review preservation'));await wait(()=>el('#v90-family summary'));await click(el('#v90-family summary'));
    const tests=el('#v90-family .renewal-phone-tests');
    check(!!tests&&!tests.open,'owner test control');
    await click(tests.querySelector('summary'));
    check(tests.querySelectorAll('button').length===3,'three on-demand alerts');width('iPhone renewal alerts');
    await click(tests.querySelector('button'));
    check(tests.innerText.includes('Home Screen on your iPhone'),'desktop cannot send the phone test');
    await click(el('#v90-family input'));await click(button('Save reminder preferences'));
    check(text('#v90-family').includes('Preferences saved'),'owner preferences');
    check([...el('#v90-family').querySelectorAll('a')].some(a=>a.getAttribute('href')?.includes('renewal-support.html')),'secure renewal help link');width('renewal controls');
   }
   if(name==='Preservation & continuity'){
    check(text().includes('Daily schedule active')&&text().includes('Family 33333333'),'scheduler health');
    await click(el('#v91-draft').closest('details').querySelector('summary'));
    await click(button('Preview reply'));check(text('#v91-draft').includes('secure payment link')&&text('#v91-draft').includes('not enrolled'),'email reply');
    const box=el('#v91-draft').closest('details');box.querySelector('select').value='phone';
    await click(button('Preview reply'));check(text('#v91-draft').includes('keypad'),'automatic phone script');
    box.querySelector('textarea').value='I already paid, reactivate';await click(button('Preview reply'));check(text('#v91-draft').includes('Human review'),'escalate dispute');
    box.querySelector('textarea').value='card number';await click(button('Preview reply'));check(!box.querySelector('textarea').value,'discard sensitive example');
    const selects=all('#content select');selects[0].value='Training';selects[0].dispatchEvent(new win.Event('change'));
    check(text().includes('Suspended')&&!text().includes('Family 33333333'),'training filter');
    const pick=el('#v90-pick');pick.selectedIndex=1;pick.dispatchEvent(new win.Event('change'));
    const save=button('Save rehearsal'),form=save.closest('form'),action=form.querySelector('select');
    action.value='extend';action.dispatchEvent(new win.Event('change'));
    check(!!form.querySelector('input[type=date]'),'conditional grace date');
    action.value='waive';action.dispatchEvent(new win.Event('change'));
    await click(form.querySelector('input[type=checkbox]'));await click(save);
    check(win.requests.some(([api,action])=>api==='btd90_preservation'&&action==='waive')&&win.lastPayload.expected_cents===1500,'waiver action');
    width('management');
   }
   if(name==='My Memorials'){
    const backup=all('button').find(b=>/backup/i.test(b.innerText));
    await click(backup);await click(button('Prepare memorial backup'));await click(button('Prepare part 1'));
    await wait(()=>el('.v71-download-output a'));
    const file=await win.fetch(el('.v71-download-output a').href);
    const post=await fetch('/archive',{method:'POST',body:await file.blob()});check(post.ok,'archive recovered');
   }
   if(name==='Life Story'){
    const old=text('#life-reading');await click(el('#life-edit'));set('#life-text','Unsaved edit');await click(el('#life-cancel'));check(text('#life-reading')===old,'cancel restores story');
    await click(el('#life-edit'));set('#life-text','Saved fixture');win.rejectOnce=true;await click(el('#life-bio button'));check(el('#life-text').value==='Saved fixture'&&!el('#life-text').disabled,'offline input');
    await click(el('#life-bio button'));check(text('#life-reading')==='Saved fixture','story retry');
   }
   if(name==='Orders'&&p==='business-operations.html'){
    const input=el('[id^="claim-"]');set('#'+input.id,'wrong');await click(button('Link test keepsake'));check(text('#message').includes('Check the training'),'claim reference denial');
    set('#'+input.id,'MOCK-NOT-A-CODE-'+device);await click(button('Link test keepsake'));check(win.requests.at(-2)[1]==='claim_preview','claim rehearsal');
    check(el('#message').getBoundingClientRect().top>=-2&&el('#message').getBoundingClientRect().top<win.innerHeight,'status scroll');
   }
   if(name==='QR & NFC'){
    const c=el('canvas');check(c&&c.width>120,'QR canvas');
    await fetch('/qr',{method:'POST',body:await new Promise(ok=>c.toBlob(ok))});
   }
   if(name==='Customers & support'){
    const f=all('form').find(x=>x.innerText.includes('Reserve QA-ready stock'));
    await click(f.querySelector('input[type=checkbox]'));await click(button('Reserve QA-ready stock'));
    check(win.requests.at(-2)[1]==='allocate','allocate call');
    const submitStep=async(label,values)=>{
     const b=button(label),form=b.closest('form');
     for(const [key,v] of Object.entries(values)){const n=form.querySelector(key);n.value=v}
     await click(form.querySelector('input[type=checkbox]'));await click(b);
    };
    await submitStep('Verify replacement package',{'input[type=text]':'TEST-INV-'+device});
    check(win.requests.at(-2)[1]==='pack_replacement','pack replacement');
    await submitStep('Record mock replacement shipment',{'input[type=text]':'TEST-1234'});
    check(win.requests.at(-2)[1]==='ship_replacement','ship replacement');
    await submitStep('Confirm mock delivery and close case',{'textarea':'Fictional delivery'});
    check(win.lastPayload.delivered===true&&win.lastPayload.tracking_reference==='TEST-1234','replacement continuity');

   }
  });
 }
}
for(const size of [375,390,820,1440]){
 frame.width=size;frame.height=size<800?844:1000;
 /* transfer tests */
 /* preview tests */
 /* quick start tests */
 await run('home',async()=>{
  await go('');check(all('a[href^="#"]').every(a=>doc.getElementById(a.hash.slice(1))),'sample anchors');
  check(text('#honoring-service').includes('10% off')&&text('#honoring-service').includes('somebody\u2019s whole world'),'service promise '+text('#honoring-service').slice(135,410));
  check(all('img').every(x=>x.naturalWidth>0),'image rendering');
 });
 await run('family renewal rehearsal',async()=>{
  await go('renewal-preview.html');check(text('#draft').includes('secure payment link')&&!el('#verify').hidden,'email guidance');
  set('#sample','auto');set('#channel','phone');check(text('#draft').includes('keypad')&&text('#draft').includes('not enrolled'),'phone guidance');
  await click(el('#verify'));check(!el('#auto').checked&&!el('#consent').hidden,'separate opt in');
  await click(el('#auto'));set('#outcome','pending');await click(el('#apply'));check(text('#status')==='Suspended'&&el('#auto').disabled,'pending stays closed');
  set('#outcome','confirmed');await click(el('#apply'));check(text('#status')==='Active'&&!el('#cancel').hidden&&text('#scan').includes('six'),'payment restores');
  await click(el('#cancel'));check(text('#status')==='Active'&&text('#result').includes('cancelled'),'future cancellation only');
  await click(el('#reset'));await click(el('#verify'));set('#outcome','declined');await click(el('#apply'));
  check(text('#status')==='Suspended'&&text('#title').includes('declined'),'decline');
  await click(el('#verify'));await click(el('#apply'));check(text('#status')==='Active'&&el('#cancel').hidden,'one-time recovery');
  set('#sample','issue');check(text('#label').toLowerCase().includes('person')&&el('#verify').hidden,'already paid escalated');
  set('#sample','info');check(text('#draft').includes('500 MB')&&el('#verify').hidden,'information only');
  set('#sample','own');el('#message').value='Card number';await click(el('#preview'));check(!el('#message').value&&el('#verify').hidden,'private input blocked');width('renewal preview');
 });
 await run('test alert destination',async()=>{
  await go('?account=dashboard&renewalTest=1','in');
  await wait(()=>el('#v90-family .renewal-phone-tests'));
  check(text().includes('Renewal alert test only')&&text().includes('Avery Example'),'test tap shows the real schedule without payment');
  width('test tap');
 });
 await run('Family Help',async()=>{
  await go('?account=dashboard','in');
  const trigger=el('.family-help-button');
  check(trigger&&trigger.previousElementSibling.dataset.route==='Terms & Policies','Help follows Terms');
  const brand=el('.family-brand'),mark=el('.family-mark img');
  check(brand.textContent==='Beyond the Dates'&&mark.alt===''&&mark.naturalWidth===1536,'original emblem with one name');
  const rect=n=>n.getBoundingClientRect();
  check(rect(mark.parentElement).right<=rect(el('.dash-side')).right&&rect(brand.firstElementChild).right<=rect(mark.parentElement).left,'emblem fits beside wordmark');
  await click(button('Life Story'));await wait(()=>el('#life-edit')&&!el('#life-edit').disabled);
  await click(el('#life-edit'));set('#life-text','A draft in progress');
  const before=win.requests.length;
  await click(trigger);
  const dialog=el('.fh-dialog[open]'),search=el('.fh-search input'),select=el('.fh-dialog select');
  check(dialog&&dialog.contains(doc.activeElement),'dialog receives focus');
  const fits=()=>[dialog,el('.fh-results'),el('.fh-list')].every(n=>n.scrollWidth<=n.clientWidth+1);
  check(fits()&&text('.fh-list summary').includes('tapped'),'tap question first');
  await click(el('.fh-list summary'));check(text('.fh-list').includes('NFC')&&text('.fh-list').includes('QR code'),'NFC alternatives');
  const questions=new Set();
  for(const [i,topic] of all('.fh-topics button').entries()){
   if(win.innerWidth<=650)set('.fh-dialog select',String(i));else topic.click();
   check(select.value===String(i)&&topic.getAttribute('aria-pressed')==='true','topic '+i);
   for(const entry of all('.fh-list details')){
    entry.open=true;questions.add(entry.querySelector('summary').textContent);
   }
   check(fits(),'answers fit '+i);
  }
  check(questions.size===32,'32 distinct answers');
  function query(q){search.value=q;search.dispatchEvent(new win.Event('input',{bubbles:true}))}
  for(const [q,word] of [['I touch my phone to the memorial piece and it does not work','tapped'],['NFC','NFC'],['password','password'],['no sound','hear'],['renewing','renew'],['zip','backup']]){
   query(q);check(text('.fh-list').toLowerCase().includes(word.toLowerCase()),'search '+q);
  }
  query('<img src=x onerror=throw>');check(!el('.fh-results img')&&text('.fh-list').includes('shorter search'),'safe empty state');
  await click(el('.fh-search button'));check(!search.value&&select.value==='5'&&el('.fh-list summary'),'clear restores topic');
  check(el('.fh-bottom a[href^="mailto:"]').getAttribute('href')==='mailto:support@beyondthedates.life','support address');
  check(el('.fh-guide').target==='_blank'&&win.requests.length===before,'no changes or navigation');
  await click(el('.fh-close'));await wait(()=>!el('.fh-dialog'));
  check(doc.activeElement===trigger&&el('#life-text').value==='A draft in progress','focus and unsaved story preserved');
  await click(trigger);check(all('.fh-dialog').length===1&&el('.fh-search input').value==='','new search on reopening');
  win.signOff();await wait(()=>!el('.dash-shell'));check(!el('.fh-dialog'),'clean up help on sign out');
  await go('family-guide.html#help');
  check(!!el('.fh-dialog[open]')&&fitsGuide(),'signed out help link');
  function fitsGuide(){const d=el('.fh-dialog');return d.scrollWidth<=d.clientWidth+1}
  await click(el('.fh-close'));await wait(()=>!el('.fh-dialog'));
  await click(el('a#help'));check(!!el('.fh-dialog[open]'),'guide reopens help');
  await click(el('.fh-guide'));await wait(()=>!el('.fh-dialog'));
  check(win.location.hash==='#questions'&&!!el('#questions'),'guide returns to FAQs');
 });
 await run('family documents',async()=>{
  await go('?account=policies');check(all('details').length===5,'draft count');
  for(const d of all('summary')){d.click();width('policies open');d.click()}
  await go('family-guide.html');for(const d of all('summary')){d.click();width('faq')}
 });
 await run('account',async()=>{
  await go('?account=signin');await click(el('#create-tab'));check(el('#signup-email'),'create form');
  await go('?account=recover');check(el('input[type=email]'),'recovery');
  await go('?account=signin','missing');check(text().includes('could not load'),'missing SDK');
 });
 await run('device',async()=>{
  await go('?device='+device,'out','suspended');
  check(text().includes('temporarily unavailable')&&!/overdue|annual fee|\$10|Avery Example/.test(text())&&!!el('a[href^="mailto:"]'),'neutral suspended route');
  width('suspension screen');
  await go('?device='+device,'out','private');check(text().includes('private or unavailable'),'private route');
  await go('?device='+device,'in','activation_required');await click(button('Get Started'));
  check(all('.agreement-check').length===5&&el('form button[type=submit]').disabled,'agreements');
  await go('operations-qr-test.html?s='+device);check(text().includes('TEST-INV-'+device),'label');
  await go('operations-qr-test.html?s=wrong');check(text().includes('Invalid training label'),'invalid label');
 });
 await run('private scan',async()=>{
  await go('?device='+device,'in');check(!!el('#v90-private-link'),'owner scan link');win.signOff();
  check(!el('#v90-private-link'),'link cleared after signout');
 });
 await run('visitor',async()=>{
  await go('?device='+device);check(!el('#v90-private-link')&&!win.requests.some(([api])=>api==='btd90_preservation'),'anonymous scan stays private');const tiles=all('.v58-tile');check(tiles.length===4,'4 tiles');
  for(let i of [0,2,3]){
   await click(tiles[i]);const q='dialog[open] ';
   if(!i){await wait(()=>el(q+'img')?.naturalWidth);
    await click(all(q+'button').find(x=>x.textContent==='Next'));check(text(q).includes('Example 2'),'next photo');
    width('long caption');
   }else{
    await wait(()=>el(q+'video,'+q+'audio'));
    const media=el(q+'video,'+q+'audio');check(media?.controls,'playback controls');
    await run('playback '+i,async()=>{media.muted=true;await Promise.race([media.play(),pause(1000)]);check(!media.paused&&media.readyState>=2,'playback '+i)});
   }
   await click(el(q+'button'));check(!el('dialog[open]'),'back');
  }
  await click(button('Back to memorial'));
  await click(el('.v60-story-toggle'));check(text('.v60-story-toggle')==='Read Less','visitor expand');await click(el('.v60-story-toggle'));check(text('.v60-story-toggle')==='Read More','visitor collapse');
  const light=button('Light a Candle in Remembrance');if(light)await click(light);check(text().includes('Your candle has been lit'),'candle status');
  set('.v66-memory-form input','Guest');set('.v66-memory-form textarea','Test memory');await click(button('Share My Memory'));check(text().includes('Awaiting review'),'moderation feedback');
 });
 await run('checkout',async()=>{
  await go('checkout-preview.html');set('#quantity',2);set('#plan','1GB');set('#grouping','shared');await click(el('#add'));
  check(text('#subtotal')==='$250.00'&&text('#renewal')==='$15.00','shared totals');
  await go('checkout-preview.html');check(text('#subtotal')==='$250.00','cart persisted');
  set('#plan','500MB');await click(el('#add'));check(text('#cart-message').includes('same plan'),'mixed');
  set('#grouping','separate');check(text('#subtotal')==='$260.00'&&text('#renewal')==='$30.00','separate totals');set('#grouping','shared');
  set('#service','self');check(text('#subtotal')==='$225.00'&&text('#renewal')==='$15.00','service savings');
  set('#channel','partner');check(text('#subtotal')==='$250.00'&&el('#service').disabled,'partner exclusion');
  set('#channel','online');set('#service','family');
  for(const o of ['declined','cancelled','success']){
   set('#outcome',o);await click(el('#ack'));await click(el('#place'));
   check(text('#result').includes(o==='success'?'approved':o),'outcome '+o)
  }
  width('checkout history');
  const nav=new Promise(ok=>frame.onload=ok);button('Review in staging Operations').click();await nav;win=frame.contentWindow;doc=frame.contentDocument;await pause();
  if(el('#staff-email')&&!el('#staff-signin').hidden){set('#staff-email','test@example.invalid');set('#staff-password','fictional');await click(el('#staff-submit'))}
  check(text('#body').includes('$250.00')&&text('#body').includes('$225.00')&&el('#service').value==='family','handoff');
  await click(el('#ack'));await click(button('Create simulated order'));
  check(!win.requests.some(([api,action])=>action==='create_order'),'must confirm eligibility');await click(el('#verify-service'));await click(button('Create simulated order'));
  check(win.lastPayload.service==='family'&&win.lastPayload.service_verified&&win.lastPayload.shared&&win.lastPayload.lines[0].qty===2&&!('amount' in win.lastPayload),'server payload');
 });
 for(const [p,s,n] of [['?account=dashboard','.dash-side nav button[data-route]',10],['business-operations.html','#nav button',10],['operations-management.html','#tabs button',5],['business-admin.html','#nav button',6]]){
  await run(p,()=>tabs(p,s,n));
  if(p.startsWith('?')){await run('sign out',async()=>{win.signOff();await wait(()=>frame.contentWindow.location.search.includes('account=signin') && frame.contentDocument.readyState==='complete');check(!frame.contentDocument.querySelector('.dash-shell'),'signout hidden')});continue}
  await run('gate',async()=>{
   for(const r of ['out','missing','denied']){await go(p,r);check(!el('#gate').hidden&&el('#app,#shell').hidden,'no staff content')}
   await go(p,'in');win.denied=true;await click(el('#refresh'));check(!text().includes('TEST-INV-')&&!text().includes('Export ledger CSV'),'revoked refresh');
   await go(p,'in');const before=win.requests.length;win.pause=true;el('#refresh').click();el('#refresh').click();
   check(win.requests.length===before+1,'overlap');win.signOff();win.release();await pause();
   check(el('#app,#shell').hidden&&!text().includes('Avery Example'),'late reply hidden');
  });
 }
 await fetch('/results',{method:'POST',body:JSON.stringify({size,results,errors,reports,agent:navigator.userAgent})});
 const progress=document.getElementById('progress');
 if(progress)progress.append(document.createElement('br'),size+'px, '+results.length+' passed, '+errors.length+' failed.');
 results.length=errors.length=reports.length=0;
}
document.title='suite finished';
})().catch(e=>document.title='ERROR '+e)