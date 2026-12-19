const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const code=fs.readFileSync(__dirname+'/../renewal-support.js','utf8');
class N{
 constructor(tag){this.tagName=tag;this.children=[];this.value='';this.textContent='';this.checked=false;this.hidden=false;this.disabled=false}
 append(...n){this.children.push(...n)}
 replaceChildren(...n){this.children=n;this.textContent=''}
 querySelectorAll(q){return this.children.flatMap(n=>[...(q.split(',').includes(n.tagName)?[n]:[]),...n.querySelectorAll(q)])}
 querySelector(q){return this.querySelectorAll(q)[0]} focus(){} scrollIntoView(){}
}
const flat=n=>[n,...n.children.flatMap(flat)],text=n=>flat(n).map(x=>x.textContent).join(' '),wait=()=>new Promise(r=>setTimeout(r,5));
const base={id:'cycle',name:'TEST Father',plan_code:'500MB',due_on:'2026-09-01',grace_until:'2026-11-30',annual_cents:1000,days_left:-100,state:'uploads_paused',fictional:true,requests:[]};
function fixture(staff,signed=true,deny=false){
 const ids=['app','gate','toolbar','result','password','email','login','refresh','logout','heading','back','session-status'];
 const nodes=Object.fromEntries(ids.map(x=>[x,new N('div')]));nodes.login.append(new N('button'));
 let user=signed?{id:'fictional'}:null,listener,requests=[],emails=[],calls=[];
 const client={auth:{getUser:async()=>({data:{user}}),onAuthStateChange:fn=>listener=fn,signInWithPassword:async()=>{user={id:'fictional'};return{}},signOut:async()=>{user=null;listener('SIGNED_OUT',null);return{}}},rpc:async(name,{action,p})=>{
  assert.equal(name,'btd114_support');calls.push([action,p]);if(deny)return {error:{code:'42501'}};
  const data={mode:'simulation_only',actual_charge_cents:0};
  if(action==='mine')data.accounts=[{...base,requests}];
  if(action==='snapshot')Object.assign(data,{requests,emails,events:[],support:true,preservation:true,owner:true,external_messages:0});
  if(action==='request')requests=[{...p,due_on:p.expected_due_on,total_cents:p.expected_total_cents,state:'open',reference:'Family test'}];
  if(action==='cancel')requests[0].state='cancelled';
  if(action==='classify')emails=[{id:p.id,classification:'renewal',state:'preview_ready',created_at:new Date().toISOString(),preview:'Approved staging renewal guide'}];
  if(action==='close_email')emails[0].state='closed';
  return {data};
 }};
 const ctx={window:{supabase:{createClient:()=>client}},document:{getElementById:id=>nodes[id],createElement:t=>new N(t)},location:{search:staff?'?mode=staff':''},URLSearchParams,Intl,Date,crypto,addEventListener:()=>{},console};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const find=(tag,label)=>flat(nodes.app).find(x=>x.tagName===tag&&(label===undefined||x.textContent===label)),fields=tag=>flat(nodes.app).filter(x=>x.tagName===tag);
 return {nodes,calls,find,fields,text:()=>text(nodes.app),signout:()=>nodes.logout.onclick()};
}
(async()=>{
 let x=fixture(false,false);await wait();assert.equal(x.nodes.app.hidden,true);assert.equal(x.calls.length,0);
 x=fixture(true,true,true);await wait();assert.equal(x.nodes.app.hidden,true);assert.match(x.nodes['session-status'].textContent,/does not have access/);
 x=fixture(false);await wait();assert.match(x.text(),/Temporarily suspended/);assert.match(x.text(),/Your memories are still here/);
 let [year,method]=x.fields('select');year.value='10';year.onchange();assert.match(x.text(),/\$100\.00/);assert.equal(x.fields('input')[0].checked,false);
 x.fields('input')[0].checked=true;method.value='check';method.onchange();assert.equal(x.fields('input')[0].checked,false);method.value='cash';method.onchange();x.fields('input')[0].checked=true;
 x.find('form').onsubmit({preventDefault(){}});await wait();await wait();let req=x.calls.find(a=>a[0]==='request')[1];assert.equal(req.years,10);assert.equal(req.expected_total_cents,10000);assert.equal(req.method,'cash');assert.match(x.text(),/Open/);assert.equal(x.find('button','Record simulated payment'),undefined);
 x.fields('input')[0].checked=true;x.find('button','Cancel request').onclick();await wait();await wait();assert.match(x.text(),/Cancelled/);await x.signout();assert.equal(x.nodes.app.hidden,true);assert.equal(x.nodes.app.children.length,0);
 x=fixture(true);await wait();assert.match(x.text(),/No Gmail/);assert.match(x.text(),/External messages/);
 x.find('textarea').value='I would like to renew';x.find('textarea').oninput();x.fields('input')[0].checked=true;x.find('form').onsubmit({preventDefault(){}});await wait();await wait();assert.match(x.text(),/Approved staging renewal guide/);assert.equal(x.find('textarea').value,'');assert.equal(x.calls.filter(a=>a[0]==='classify').length,1);
 x.fields('input').at(-1).checked=true;x.find('button','Close rehearsal').onclick();await wait();await wait();assert.match(x.text(),/Closed/);assert.ok(x.find('button','Download staging support recovery JSON'));await x.signout();assert.equal(x.nodes.app.children.length,0);
 console.log('PASS V110–114 owner and staff DOM: gates, suspended status, quote, acknowledgement reset, cash request, cancellation, preview history, close, export visibility and sign-out clearing');
})().catch(e=>{console.error(e);process.exitCode=1});
