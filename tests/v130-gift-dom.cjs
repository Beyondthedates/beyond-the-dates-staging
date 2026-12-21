// V105 Christmas UI fixture: no network or real account; database behavior tested separately in v101-v105.sql.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const js=fs.readFileSync(require.resolve('../christmas-pilot.js'),'utf8'),qr=fs.readFileSync(require.resolve('../operations-qr-encoder.js'),'utf8');
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.checked=false;this.attrs={};this.isConnected=true;this.dataset={};this.classList={add:()=>{}};}
 append(...n){this.children.push(...n)} prepend(...n){this.children.unshift(...n)}
 replaceChildren(...n){for(const c of this.children)c.isConnected=false;this.children=[];this.textContent='';this.append(...n)}
 querySelectorAll(s){return this.children.flatMap(n=>[...(s.split(',').includes(n.tagName)?[n]:[]),...n.querySelectorAll(s)])}
 setAttribute(k,v){this.attrs[k]=v} removeAttribute(k){delete this.attrs[k];if(k.startsWith('data-'))delete this.dataset[k.slice(5)];}
 scrollIntoView(){this.scrolled=true;} focus(){this.focused=true;} getContext(){return{fillRect(){}}}
}
const flatten=n=>[n,...n.children.flatMap(flatten)],text=n=>flatten(n).map(x=>x.textContent).join(' '),pause=()=>new Promise(r=>setTimeout(r,5));
const gift={id:'gift',reference:'TEST-000001',state:'claimed',memorial_id:'mid',route_id:'route',answers:{},draft:'',upgrade_state:'none',upgrade_cents:0,design:'',assistance_until:null};
const secret=Array.from({length:12},()=> '23456789ACDEFGHJKMNPQRTUVWXY'[require('node:crypto').randomInt('23456789ACDEFGHJKMNPQRTUVWXY'.length)]).join('');const formatted=secret.match(/.{4}/g).join('-');
function fixture(mode,signed=true,deny=false){
 const nodes=Object.fromEntries(['app','gate','gate-message','retry','title','description','feedback','gift-policies','gift-signin'].map(id=>[id,new Node('div')]));const body=new Node('body');
 let rows=[],calls=[],user=signed?{id:'test',email:'recipient@example.invalid'}:null,listener=null,printed=[];
 const client={auth:{getSession:async()=>({data:{session:user?{user}:null}}),onAuthStateChange:fn=>{listener=fn},signOut:async()=>{user=null;listener?.('SIGNED_OUT',null)}},rpc:async(name,{op,p})=>{
 assert.equal(name,'btd_christmas_v105');calls.push([op,p]);let data={ok:true};
 if(op==='catalog')data={mode:'simulation_only',gift_packages:{digital:7999,signature:12000},agreements:{terms_version:'T',privacy_version:'P',preservation_version:'D',liability_version:'L'}};
 else if(op==='staff_list'&&deny)return {error:{message:'Staff only'}};
 else if(op==='mine'||op==='staff_list')data=rows;
 else if(op==='issue'){rows=[{...gift,state:'reserved',package:p.package,cash_cents:p.package==='signature'?12000:7999,purchaser_label:p.purchaser_label,prototype:p.prototype}];data={id:'gift',reference:p.reference,code:secret,package:p.package,cash_cents:p.package==='signature'?12000:7999,actual_charge_cents:0,purchaser_label:p.purchaser_label,prototype:p.prototype};}
 else if(op==='claim'){if(p.code==='wrong')data={ok:false,message:'Code unavailable for this account.'};else{rows=[{...gift}];data={ok:true,id:'gift'};}}
 else if(op==='answers')rows[0].answers=p.answers;
 else if(op==='grant_help')rows[0].assistance_until='2099-01-01';
 else if(op==='revoke_help')rows[0].assistance_until=null;
 else if(op==='request_upgrade')rows[0].upgrade_state='requested';
 else if(op==='record_upgrade')rows[0].upgrade_state='recorded_test';
 else if(op==='save_signature_design')rows[0].design=p.design;
 else if(op==='verify_route')rows[0].upgrade_state='route_verified_test';
 else if(op==='verify_replacement'){rows[0].replacement_count=(rows[0].replacement_count||0)+1;rows[0].physical_serial=p.serial;}
 else if(op==='staff_read')data={answers:{q1:'TEST Father'},draft:''};
 else if(op==='staff_draft')rows[0].draft=p.draft;
 else if(op==='accept_draft'){rows[0].draft='';rows[0].draft_revision=null;}
 return {data};
 }};
 const policyBack=new Node('button');policyBack.textContent='Back to gift activation';const fakeDocument={getElementById:id=>nodes[id],createElement:t=>new Node(t),querySelectorAll:s=>s==='.gift-policy-back'?[policyBack]:[],body};
 const ctx={document:fakeDocument,location:{search:mode==='staff'?'?mode=staff':''},URLSearchParams,Date,JSON,Object,Array,console,addEventListener:()=>{}};
 ctx.window=ctx;ctx.globalThis=ctx;ctx.supabase={createClient:()=>client};ctx.print=()=>printed.push(body.dataset.print);ctx.confirm=()=>true;
 vm.createContext(ctx);vm.runInContext(qr,ctx);vm.runInContext(js,ctx);
 const select=(tag,caption)=>flatten(nodes.app).find(x=>x.tagName===tag&&(caption==null||x.textContent===caption));
 const fields=tag=>flatten(nodes.app).filter(x=>x.tagName===tag);
 const submit=async f=>{f.onsubmit({preventDefault(){}});await pause();await pause();};
 const click=async(name)=>{const b=select('button',name);assert.ok(b,'Missing button '+name);await b.onclick();await pause()};
 return {body,nodes,calls,select,policyBack,fields,submit,click,printed,sessionChange:()=>{user=null;listener('SIGNED_OUT',null);},setRows:r=>{rows=r},refresh:async()=>{await nodes.retry.onclick();await pause()}};
}
(async()=>{
 let a=fixture('family',false);await pause();assert.equal(a.nodes.app.hidden,true);assert.match(text(a.nodes['gate-message']),/Sign in with a verified/);assert.equal(a.calls.length,0);
 a=fixture('staff',true,true);await pause();assert.equal(a.nodes.app.hidden,true);assert.match(text(a.nodes['gate-message']),/Staff only/);
 a=fixture('family');await pause();assert.equal(a.nodes.app.hidden,false);
 const claim=a.select('form');let ins=a.fields('input');ins[0].value='wrong';ins[1].value='TEST Father';await a.click('Read the draft policies');assert.equal(a.nodes.app.hidden,true);assert.equal(a.nodes['gift-policies'].hidden,false);a.policyBack.onclick();assert.equal(a.nodes.app.hidden,false);assert.equal(a.nodes['gift-policies'].hidden,true);assert.equal(ins[0].value,'wrong');assert.equal(ins[1].value,'TEST Father');await a.submit(claim);assert.equal(a.calls.filter(x=>x[0]==='claim').length,0);
 ins.filter(x=>x.type==='checkbox').forEach(x=>x.checked=true);await a.submit(claim);assert.match(text(a.nodes.feedback),/Code unavailable/);
 ins[0].value=secret;await a.submit(claim);assert.match(text(a.nodes.app),/Memorial questionnaire · TEST-000001/);assert.match(text(a.nodes.app),/Your private test memorial is ready/);assert.equal(a.select('form').isConnected,true);assert.ok(flatten(a.nodes.app).some(n=>n.scrolled&&n.textContent.includes('Your private test memorial is ready')));assert.equal(a.fields('textarea').length,41);assert.doesNotMatch(text(a.nodes.app),/\$79\.99|\$40\.01|\$120/);
 let forms=a.fields('form'),q=forms.find(f=>text(f).includes('Save questionnaire'));let areas=a.fields('textarea');areas[1].value='TEST response';await a.submit(q);assert.equal(a.calls.at(-1)[1].answers.q1,'TEST response');assert.match(text(q),/Questionnaire saved privately/);
 const permission=a.fields('input').filter(x=>x.type==='checkbox').at(-1);permission.checked=true;await a.click('Authorize for 14 days');assert.match(text(a.nodes.app),/Assistance is active/);await a.click('Revoke assistance');assert.match(text(a.nodes.app),/Assistance is not active/);
 let upgrade=a.fields('form').find(f=>text(f).includes('Request custom design'));await a.submit(upgrade);assert.match(text(a.nodes.app),/Request status: requested/);
 a.sessionChange();assert.equal(a.nodes.app.hidden,true);assert.equal(a.nodes.app.children.length,0);
 a=fixture('staff');await pause();ins=a.fields('input');ins[0].value='TEST-000001';ins[1].value='fixture@example.invalid';ins[2].checked=true;await a.submit(a.select('form'));assert.ok(text(a.nodes.app).includes(formatted));assert.equal(a.fields('canvas').length,1);
 await a.click('Print rehearsal activation card');assert.equal(a.body.dataset.print,'card','Keep print selection active after nonblocking print');await a.click('Return to reservation');assert.equal(a.body.dataset.print,undefined);await a.click('Print simulated receipt');assert.equal(a.body.dataset.print,'receipt');await a.click('Return to reservation');assert.equal(a.body.dataset.print,undefined);assert.deepEqual(a.printed,['card','receipt']);await a.click('Close and refresh (code disappears)');assert.ok(!text(a.nodes.app).includes(formatted));
 a.setRows([{...gift,assistance_active:true}]);await a.refresh();await a.click('Open authorized questionnaire');assert.match(text(a.nodes.app),/TEST Father/);a.fields('textarea')[0].value='TEST proposed story';await a.click('Send draft for owner review');assert.equal(a.calls.filter(x=>x[0]==='staff_draft').at(-1)[1].draft,'TEST proposed story');
 // Direct Signature checkout, separate receipt, design and no secondary upgrade.
 a=fixture('staff');await pause();ins=a.fields('input');ins[0].value='TEST-SIGNATURE-01';ins[1].value='fixture@example.invalid';ins[2].checked=true;const pkg=a.select('select');pkg.value='signature';pkg.onchange();assert.equal(ins[2].checked,false);await a.submit(a.select('form'));assert.equal(a.calls.filter(x=>x[0]==='issue').length,0);ins[2].checked=true;await a.submit(a.select('form'));
 assert.equal(a.calls.find(x=>x[0]==='issue')[1].package,'signature');const cardPrint=flatten(a.nodes.app).find(x=>x.id==='print-card'),receipt=flatten(a.nodes.app).find(x=>x.id==='print-receipt');assert.match(text(cardPrint),/Signature Memorial/);assert.doesNotMatch(text(cardPrint),/\$|120\.00|receipt/i);assert.match(text(receipt),/Signature Memorial simulated cash amount: \$120\.00/);assert.match(text(receipt),/Remaining package balance \$0\.00/);assert.ok(!text(receipt).includes(formatted));assert.doesNotMatch(text(receipt),/40\.01|79\.99/);
 await a.click('Print rehearsal activation card');assert.equal(a.body.dataset.print,'card');await a.click('Return to reservation');await a.click('Print simulated receipt');assert.equal(a.body.dataset.print,'receipt');await a.click('Return to reservation');await a.click('Close and refresh (code disappears)');
 a.setRows([{...gift,package:'signature',upgrade_state:'recorded_test',design:'TEST dove'}]);await a.refresh();assert.match(text(a.nodes.app),/Remaining package balance \$0\.00/);assert.match(text(a.nodes.app),/TEST dove/);assert.equal(a.select('button','Record mock Signature upgrade'),undefined);assert.ok(a.select('button','Verify matching test routes'));
 a=fixture('family');await pause();a.setRows([{...gift,package:'signature',upgrade_state:'recorded_test'}]);await a.refresh();assert.match(text(a.nodes.app),/no additional package payment/);assert.doesNotMatch(text(a.nodes.app),/\$120|\$79|\$40/);assert.equal(a.select('button','Request custom design'),undefined);const designForm=a.fields('form').find(f=>text(f).includes('Save Signature design'));a.fields('textarea')[0].value='TEST custom cross';await a.submit(designForm);assert.equal(a.calls.at(-2)[0],'save_signature_design');assert.match(text(a.nodes.app),/Fictional Signature design saved/);
 // V130: prototype with separate purchaser, receipt reprint after code disappears,
 // recipient welcome and no-charge replacement against exactly the prior route.
 a=fixture('staff');await pause();ins=a.fields('input');ins[0].value='TEST-PILOT-130';ins[1].value='recipient@example.invalid';
 const pilotPackage=a.select('select');pilotPackage.value='signature';pilotPackage.onchange();ins[2].checked=true;ins[3].value='TEST Gift Purchaser';ins[4].checked=true;
 await a.submit(a.select('form'));const newIssue=a.calls.find(x=>x[0]==='issue')[1];assert.equal(newIssue.email,'recipient@example.invalid');assert.equal(newIssue.purchaser_label,'TEST Gift Purchaser');assert.equal(newIssue.prototype,true);
 const giftCard=flatten(a.nodes.app).find(n=>n.id==='print-card'),buyerReceipt=flatten(a.nodes.app).find(n=>n.id==='print-receipt');
 assert.doesNotMatch(text(giftCard),/Gift Purchaser|120\.00|receipt/i);assert.match(text(buyerReceipt),/Purchaser: TEST Gift Purchaser/);assert.match(text(buyerReceipt),/free of charge/);assert.ok(!text(buyerReceipt).includes(formatted));
 await a.click('Close and refresh (code disappears)');await a.click('View purchaser receipt');assert.match(text(a.nodes.app),/TEST Gift Purchaser/);assert.ok(!text(a.nodes.app).includes(formatted));await a.click('Print simulated receipt');assert.equal(a.body.dataset.print,'receipt');await a.click('Return to reservation');assert.equal(a.body.dataset.print,undefined);
 const existingRoute='https://beyondthedates.github.io/beyond-the-dates-staging/?device=route';
 a.setRows([{...gift,package:'signature',prototype:true,purchaser_label:'TEST Gift Purchaser',upgrade_state:'route_verified_test',physical_serial:'TEST-FIRST-001',replacement_count:0,cash_cents:12000}]);await a.refresh();
 ins=a.fields('input');ins.at(-4).value='test-replacement-001';ins.at(-3).value=existingRoute;ins.at(-2).value=existingRoute;ins.at(-1).checked=true;await a.click('Verify no-charge replacement routes');
 const repl=a.calls.find(x=>x[0]==='verify_replacement')[1];assert.deepEqual(JSON.parse(JSON.stringify(repl)),{id:'gift',serial:'TEST-REPLACEMENT-001',nfc:existingRoute,qr:existingRoute,qa:true});assert.match(text(a.nodes.app),/Test replacements: 1/);
 a=fixture('family');await pause();assert.match(text(a.nodes.app),/Signed in as recipient@example.invalid/);
 a.setRows([{...gift,package:'signature',prototype:true,upgrade_state:'route_verified_test',replacement_count:1}]);await a.refresh();assert.match(text(a.nodes.app),/500 MB/);assert.match(text(a.nodes.app),/first 12 months/);assert.match(text(a.nodes.app),/free of charge/);assert.match(text(a.nodes.app),/Test replacements recorded: 1/);assert.doesNotMatch(text(a.nodes.app),/Gift Purchaser|\$120|\$79|\$40/);assert.equal(a.select('button','Verify no-charge replacement routes'),undefined);
 console.log('PASS V130 purchaser separation, prototype promise, private receipt reprint, recipient welcome, unchanged replacement route');
 console.log('PASS direct Signature $120 simulated cash: explicit confirmation, recipient price-free card, private zero-balance receipt, no upgrade button, design and route QA');
 console.log('PASS inline policy return/form retention, short-code display, focused activation and questionnaire feedback, signed-out/denied gates, consent, wrong code, claim, hidden prices, forty optional questions, grants/revocation, design request, one-time card & QR, separate print receipt, staff draft, sign-out clearing');
})().catch(e=>{console.error(e);process.exitCode=1});
