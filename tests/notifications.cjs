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
