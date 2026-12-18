// In-memory component test. No network, charges, real users or storage.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const code=fs.readFileSync(require.resolve('../legacy-shop.js'),'utf8'), qrCode=fs.readFileSync(require.resolve('../operations-qr-encoder.js'),'utf8');
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.checked=false;this.attrs={};this.isConnected=true}
 append(...nodes){this.children.push(...nodes);if(this.tagName==='select'&&this.children.length===nodes.length&&nodes[0])this.value=nodes[0].value}
 prepend(...n){this.children.unshift(...n)}
 replaceChildren(...n){this.children=[];this.textContent='';this.append(...n)}
 get childElementCount(){return this.children.length}
 setAttribute(k,v){this.attrs[k]=v} getAttribute(k){return this.attrs[k]||this[k]}
 get lastChild(){return this.children.at(-1)}
 querySelectorAll(s){return this.children.flatMap(n=>[...(s.split(',').includes(n.tagName)?[n]:[]),...n.querySelectorAll(s)])}
 scrollIntoView(){}
 getContext(){return{fillRect(){}}}
 toDataURL(){return 'data:image/png;base64,fixture'}
}
const text=n=>[n.textContent,...n.children.map(text)].join(' '),sleep=()=>new Promise(r=>setImmediate(r));
const id='11111111-1111-4111-a111-111111111111',route='22222222-2222-4222-a222-222222222222';
const catalog={mode:'simulation_only',agreements:{fixture:'1'},catalog:{digital:7999,companion:{keychain:2999,coin:2999,plaque:2999,dove:4999,cross:4999,heart:4999,praying_hands:5999,family5:10999,family10:19999},premium:{restore:2999,story:4999,setup:7999,video:9999,concierge:null},preservation:1000}};
async function open(mode,role,initialRequests=[]){
 const ids=Object.fromEntries(['app','gate','feedback','gate-message','public-preview','title','description','tabs','retry'].map(k=>[k,new Node('div')]));
 ids.app.hidden=true;ids['public-preview'].hidden=true;
 const profiles=[{id,name:'TEST Example',route,published:false}];let requests=initialRequests,calls=[],authChange,fail=false;
 const client={auth:{getSession:async()=>({data:{session:role==='out'?null:{user:{id}}}}),onAuthStateChange:f=>{authChange=f},signOut:async()=>{authChange('SIGNED_OUT',null)}},rpc:async(name,{op,p})=>{assert.equal(name,"btd_expansion_v100");
  calls.push({op,p});
  if(op==='staff_snapshot'&&role!=='staff')return{error:{message:'Staff only'}};
  if(op==='catalog')return{data:catalog};
  if(op==='mine'||op==='staff_snapshot')return{data:{profiles,requests,summary:[]}};
  if(fail){fail=false;return{error:{message:'Mock retry'}}}
  if(op==='digital'){const r={id:'test-request',kind:'digital',stage:'digital_ready',amount_cents:7999,route_id:route,memorial_id:id};requests.push(r);return{data:r}}
  return{data:{id:'rehearsal'}};
 }};
 const window={supabase:{createClient:()=>client}},document={getElementById:k=>ids[k],createElement:t=>new Node(t)};
 const ctx=vm.createContext({window,document,location:{search:'?mode='+mode},URLSearchParams,Intl,crypto,addEventListener(){},console,Error,JSON});
 vm.runInContext(qrCode,ctx);vm.runInContext(code,ctx);await sleep();await sleep();
 return{ids,calls,authChange,failNext:()=>fail=true};
}
(async()=>{
 for(const [mode,pattern] of [['digital',/79\.99/],['companion',/29\.99/],['partner',/wholesale/],['premium',/Photograph restoration/],['personal',/99\.99/]]){
  const o=await open(mode,'out');assert.match(text(o.ids['public-preview']),pattern);assert.equal(o.ids['public-preview'].hidden,false);assert.equal(o.ids.app.hidden,true);assert.equal(o.calls.length,0);
 }
 const included=await open('history','customer',[{id:'gift-provision',kind:'digital',stage:'digital_ready',amount_cents:null,details:{included_gift:true},route_id:route,memorial_id:id}]);assert.match(text(included.ids.app),/Digital access included with your gift/);assert.doesNotMatch(text(included.ids.app),/\$79\.99|\$120\.00/);
 const outStaff=await open('staff','customer');assert.equal(outStaff.ids.app.hidden,true);assert.match(text(outStaff.ids['gate-message']),/Staff only/);
 const staff=await open('staff','staff');assert.equal(staff.ids.app.hidden,false);assert.match(text(staff.ids.app),/Actual payments: \$0.00/);
 const digital=await open('digital','customer');let app=digital.ids.app;assert.equal(app.hidden,false);let form=app.querySelectorAll('form')[0],inputs=form.querySelectorAll('input');inputs[0].value='TEST Example';inputs[1].checked=inputs[2].checked=true;
 digital.failNext();form.onsubmit({preventDefault(){}});await sleep();assert.match(text(digital.ids.feedback),/Mock retry/);assert.equal(inputs[0].value,'TEST Example');
 form.onsubmit({preventDefault(){}});await sleep();await sleep();const writes=digital.calls.filter(c=>c.op==='digital');assert.equal(writes.length,2);assert.equal(writes[0].p.key,writes[1].p.key);assert.match(text(app),/Your digital memorial is ready/);assert.match(text(app),/Download QR code/);
 digital.authChange('SIGNED_OUT',null);assert.equal(app.hidden,true);assert.equal(app.children.length,0);assert.equal(digital.ids['public-preview'].hidden,false);
 const companion=await open('companion','customer');app=companion.ids.app;assert.match(text(app),/\$29\.99/);assert.match(text(app),/\$109\.99/);form=app.querySelectorAll('form')[0];const sels=form.querySelectorAll('select');sels[0].value=id;sels[1].value='family5';sels[1].onchange();inputs=form.querySelectorAll('input');assert.equal(+inputs[0].value,1);inputs[1].value='2';inputs[2].checked=true;form.onsubmit({preventDefault(){}});await sleep();const write=companion.calls.find(c=>c.op==='companion');assert.equal(write.p.coins,2);assert.equal(write.p.product,'family5');assert.equal(write.p.quantity,1);
 const premium=await open('premium','customer');assert.match(text(premium.ids.app),/Photograph restoration/);assert.match(text(premium.ids.app),/\$29\.99/);
 const partner=await open('partner','customer');assert.match(text(partner.ids.app),/Fictional funeral home name/);
 console.log('PASS public previews, signed-out gates, staff denial, digital retry/QR, sign-out clearing, companion mix, premium and partner forms');
})().catch(e=>{console.error(e);process.exitCode=1});
