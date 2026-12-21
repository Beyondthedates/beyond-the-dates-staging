// V128: Test the actual candle-rendering block from index.html, no services or users touched.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const index=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=index.indexOf("      if(m.allow_candles){const tribute=el('div');");
const end=index.indexOf("      if(m.allow_visitor_memories){const heading=el('h3','Every Memory Matters')",start);
assert(start>=0&&end>start,'candle block present');
const source=index.slice(start,end);
function fixture({allow=true,preview=false,already=false,reject=false,delay=false}={}){
  class Node {
    constructor(tag,text){this.tag=tag;this.textContent=text||'';this.children=[];this.hidden=false;this.disabled=false;this.value='';this.attrs={}}
    append(...nodes){this.children.push(...nodes)}
    setAttribute(k,v){this.attrs[k]=String(v)}
  }
  const x=new Node('main'), storage=new Map(already?[['btd-candle-example','1']]:[]),calls=[];
  let loads=0,resolve;
  const ctx={m:{allow_candles:allow},x,el:(tag,text)=>new Node(tag,text),decorate:()=>{},device:'example',preview,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},edge:async(name,body)=>{calls.push({name,body});if(delay)await new Promise(r=>resolve=r);if(reject)throw Error('Retry later');return {message:'Candle lit'};},load:async()=>loads++};
  vm.runInNewContext(source,ctx);
  function find(n,p){if(p(n))return n;for(const c of n.children){const match=find(c,p);if(match)return match}}
  const form=find(x,n=>n.tag==='form'), input=find(x,n=>n.tag==='input'), btn=find(x,n=>n.tag==='button'), label=find(x,n=>n.tag==='label'), help=find(x,n=>n.id==='v128-candle-help'), status=find(x,n=>n.className==='v128-candle-status'), flame=find(x,n=>n.className==='premium-flame');
  return {form,input,btn,label,help,status,flame,calls,storage,get loads(){return loads},release:()=>resolve(),submit:()=>form.onsubmit({preventDefault(){}})};
}
(async()=>{
  let t=fixture();assert.equal(t.label.textContent,'Your name (optional)');assert.equal(t.input.required,undefined);assert.equal(t.input.maxLength,100);assert.match(t.help.textContent,/anonymously.*privately/);
  t.input.value='  Taylor Example  ';await t.submit();assert.equal(t.calls[0].name,'public-memorial-activity');assert.equal(t.calls[0].body.visitor_name,'Taylor Example');assert.equal(t.calls[0].body.activity_type,'candle');assert.equal(t.flame.hidden,false);assert.equal(t.btn.disabled,true);assert.equal(t.input.value,'');assert.equal(t.storage.get('btd-candle-example'),'1');assert.equal(t.loads,1);await t.submit();assert.equal(t.calls.length,1);
  t=fixture();t.input.value='   ';await t.submit();assert.equal(t.calls[0].body.visitor_name,'');
  t=fixture({reject:true});t.input.value='Retry Name';await t.submit();assert.equal(t.input.value,'Retry Name');assert.equal(t.btn.disabled,false);assert.equal(t.input.disabled,false);assert.equal(t.status.textContent,'Retry later');assert.equal(t.storage.size,0);
  t=fixture({already:true});assert.equal(t.label.hidden,true);assert.equal(t.help.hidden,true);assert.equal(t.btn.disabled,true);await t.submit();assert.equal(t.calls.length,0);
  t=fixture({preview:true,already:true});t.input.value='Preview Name';await t.submit();assert.equal(t.calls[0].body.visitor_name,'Preview Name');assert.equal(t.storage.size,1);assert.equal(t.storage.get('btd-candle-example'),'1');
  t=fixture({preview:true});await t.submit();assert.equal(t.storage.size,0);
  t=fixture({delay:true});const first=t.submit();await t.submit();assert.equal(t.calls.length,1);assert.equal(t.btn.disabled,true);assert.equal(t.input.disabled,true);t.release();await first;
  t=fixture({allow:false});assert.equal(t.form,undefined);
  console.log('V128 candle form: named, anonymous, error retry, duplicate prevention, private preview, disabled setting; all passed');
})().catch(e=>{console.error(e);process.exitCode=1});
