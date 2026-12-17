// Node 22+. Exercise staging service worker in isolation. No notification provider.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const id='11111111-1111-4111-a111-111111111111',scope='https://beyondthedates.github.io/beyond-the-dates-staging/';
const handlers={}; let shown,opened;
const self={registration:{scope,showNotification:(title,options)=>{shown={title,...options}}},clients:{openWindow:url=>opened=url},addEventListener:(k,v)=>handlers[k]=v};
vm.runInNewContext(fs.readFileSync(__dirname+'/../sw.js','utf8'),{self,URL});
for(const [type,word] of [[0,'candle'],[2,'memory'],[3,'invitation'],[4,'birthday'],[5,'remembrance']]){
 handlers.push({data:{json:()=>({eventType:type,notificationId:id})},waitUntil(){}});
 assert(shown.body.toLowerCase().includes(word));assert.equal(shown.tag,'btd-'+id);
 handlers.notificationclick({notification:{...shown,close(){}},waitUntil(){}});
 assert.equal(opened,scope+'?account=dashboard&notification='+id);
}
handlers.push({data:{json:()=>({test:true})},waitUntil(){}});assert.equal(shown.tag,'btd-staging-test');
handlers.notificationclick({notification:{data:{notificationId:'bad'},close(){}},waitUntil(){}});
assert.equal(opened,scope+'?account=dashboard');
console.log('PASS five notification routes, test push, invalid link fallback');
let probe;
handlers.message({data:'btd-renewal-check-v1',ports:[{postMessage(v){probe=v}}]});
assert.equal(probe,'btd-renewal-ready-v1');
const tags=new Set();
for(const [stage,words] of [['before30','in 30 days'],['today','due today'],['late14','90-day grace period']]){
  handlers.push({data:{json:()=>({test:true,renewalTest:stage,cents:1000,body:'Ignore',notificationId:id})},waitUntil(){}});
  assert.equal(shown.title,'Beyond the Dates · TEST');
  assert(shown.body.startsWith('Test only · Your $10 '));
  assert(shown.body.includes(words)&&!shown.body.includes('Ignore'));
  assert(!JSON.stringify(shown).includes(id));
  tags.add(shown.tag);
  handlers.notificationclick({notification:{...shown,close(){}},waitUntil(){}});
  assert.equal(opened,scope+'?account=dashboard&renewalTest=1');
}
assert.equal(tags.size,3);
for(const error of [{test:false},{cents:-100},{renewalTest:'bad'}]){
  handlers.push({data:{json:()=>({test:true,renewalTest:'today',cents:1000,...error})},waitUntil(){}});
  assert.equal(shown.title,'Beyond the Dates');
  assert(!shown.body.includes('due today'));
}
console.log('PASS readiness, three distinct renewal alerts, privacy, account links, invalid test fallback');
