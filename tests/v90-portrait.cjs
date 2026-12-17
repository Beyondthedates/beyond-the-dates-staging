// Execute the actual staged handler against in-memory clients.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const code=fs.readFileSync(__dirname+'/../development-checkpoints/V90-featured-photo.ts','utf8').replace(/^import .*;$/gm,'');
const id='11111111-1111-4111-a111-111111111111',origin='https://beyondthedates.github.io';
let serve,allowed=false,calls=0,writes=0;
const chain={select(){return this},eq(){return this},update(){return this},maybeSingle(){return {data:{id,storage_plan_id:'500MB'}}},single(){return {data:{storage_limit_bytes:524288000}}}};
const createClient=(url,key,opts)=>({auth:{getUser:async()=>({data:{user:{id,email_confirmed_at:'yes'}}})},from:()=>chain,storage:{from:()=>({upload:async()=>{writes++;return {}}})},rpc:async(name,p)=>{
 assert.equal(name,'btd90_portrait_allowed');assert.equal(p.mid,id);assert.equal(opts.global.headers.Authorization,'Bearer fictional');calls++;
 return allowed===null?{error:{}}:{data:allowed};
}});
vm.runInNewContext(stripTypeScriptTypes(code),{Deno:{env:{get:k=>k==='SUPABASE_URL'?'https://onamwjlwahkppkdjfxtt.supabase.co':'fixture'},serve:f=>serve=f},createClient,jpeg:{decode:()=>({width:1,height:1,data:new Uint8Array(4)}),encode:()=>({data:new Uint8Array(128)})},Response,Uint8Array,Date,console});
const req=()=>new Request('https://example.invalid',{method:'POST',headers:{'Content-Type':'image/jpeg',origin,authorization:'Bearer fictional','x-memorial-id':id},body:new Uint8Array([255,216,255,...Array(2048).fill(1),255,217])});
(async()=>{for(const [ok,status] of [[false,403],[null,503],[true,200]]){
 allowed=ok;const r=await serve(req());assert.equal(r.status,status,await r.text());assert.equal(writes,ok?1:0);
}assert.equal(calls,3);console.log('PASS featured upload paused, unavailable and allowed');})().catch(e=>{console.error(e);process.exitCode=1});
