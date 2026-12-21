// Offline regression: never calls a provider or a staging URL. Worker contract is checked
// against a mock by default; set BTD_PUSH_WORKER_SOURCE to the downloaded staging worker
// to exercise the actual worker with an empty in-memory queue.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const SOURCE=process.env.BTD_ACTIVITY_SOURCE||path.join(__dirname,'../edge-functions/public-memorial-activity/index.ts');
const URL_STAGING='https://onamwjlwahkppkdjfxtt.supabase.co';
const WORKER='synthetic-worker-key-not-real-1234567890';
const SERVICE='synthetic-service-key';const ANON='synthetic-anon-key';
const ID='11111111-1111-4111-a111-111111111111';
const body={device_public_id:ID,activity_type:'candle',visitor_name:'Fictional visitor'};
const silent={error(){},log(){}};
function compile(file,bindings){
 let handler;
 const code=fs.readFileSync(file,'utf8').replace(/^\s*import .*;$/gm,'');
 vm.runInNewContext(stripTypeScriptTypes(code),{Deno:{env:{get:k=>bindings.env[k]},serve:f=>handler=f},Request,Response,Headers,URL,TextEncoder,Uint8Array,AbortSignal,crypto:require('node:crypto').webcrypto,console:silent,...bindings.globals});
 assert.equal(typeof handler,'function');return handler;
}
function fixture(opts={}){
 const env={SUPABASE_URL:URL_STAGING,SUPABASE_SERVICE_ROLE_KEY:SERVICE,SUPABASE_ANON_KEY:ANON,BTD_PUSH_WORKER_KEY:WORKER,...opts.env};
 const calls={rpc:[],fetch:[],queue:0,provider:0,wait:[],workerStatus:[]};
 let worker;
 const workerEnv={...env,BTD_PUSH_WORKER_KEY:WORKER,BTD_VAPID_PUBLIC:'fixture',BTD_VAPID_PRIVATE:'fixture'};
 if(process.env.BTD_PUSH_WORKER_SOURCE){
  const chain={update(){return this},eq(){return this},is(){return this},lt(){return Promise.resolve({error:null})},select(){return this},order(){return this},limit(){return Promise.resolve({data:[],error:null})}};
  worker=compile(process.env.BTD_PUSH_WORKER_SOURCE,{env:workerEnv,globals:{createClient:()=>({from:name=>{assert.equal(name,'staging_push_queue');calls.queue++;return chain}}),webpush:{sendNotification(){calls.provider++;throw Error('No external push allowed')}}}});
 }
 const handler=compile(SOURCE,{env,globals:{
  createClient:()=>({rpc:async(name,args)=>{calls.rpc.push({name,args});return opts.rpc||{data:true,error:null}}}),
  fetch:async(url,init)=>{
   calls.fetch.push({url,init});
   assert.equal(url,URL_STAGING+'/functions/v1/staging-web-push');
   if(opts.failFetch)throw Error('simulated provider issue');
   const h=new Headers(init.headers);
   assert.equal(h.get('authorization'),null);assert.equal(h.get('apikey'),ANON);
   assert.equal(init.redirect,'error');assert.deepEqual(JSON.parse(init.body),{action:'drain'});
   const result=worker?await worker(new Request(url,init)):new Response('{}',{status:h.get('x-btd-worker-key')===WORKER?200:401});
   calls.workerStatus.push(result.status);return result;
  },
  ...(opts.background?{EdgeRuntime:{waitUntil:p=>calls.wait.push(p)}}:{})
 }});
 const run=(b=body)=>handler(new Request('https://example.invalid/activity',{method:'POST',body:JSON.stringify(b)}));
 return {calls,run};
}
test('V127 candle dispatch uses worker credential and preserves visitor success',async()=>{
 const {calls,run}=fixture();const r=await run();assert.equal(r.status,200);assert.equal((await r.json()).success,true);
 assert.equal(calls.rpc.length,1);assert.equal(calls.rpc[0].name,'submit_memorial_visitor_activity_v2');
 assert.equal(calls.fetch.length,1);assert.equal(new Headers(calls.fetch[0].init.headers).get('x-btd-worker-key'),WORKER);
 assert.deepEqual(calls.workerStatus,[200]);assert.equal(calls.provider,0);
 if(process.env.BTD_PUSH_WORKER_SOURCE)assert.equal(calls.queue,2);
});
test('V127 rejected and invalid visitor activity never dispatches',async()=>{
 for(const [rpc,status] of [[{data:false,error:{message:'Please try again later'}},429],[{data:false,error:{message:'This memory has already been submitted'}},409],[{data:false,error:{}},400]]){
  const {calls,run}=fixture({rpc});assert.equal((await run()).status,status);assert.equal(calls.fetch.length,0);
 }
 const {calls,run}=fixture();assert.equal((await run({...body,device_public_id:'invalid'})).status,400);assert.equal(calls.rpc.length,0);assert.equal(calls.fetch.length,0);
});
test('V127 missing worker credential preserves queued activity without a request',async()=>{
 const {calls,run}=fixture({env:{BTD_PUSH_WORKER_KEY:''}});assert.equal((await run()).status,200);assert.equal(calls.rpc.length,1);assert.equal(calls.fetch.length,0);
});
test('V127 worker refusal or fetch failure cannot reverse a saved candle',async()=>{
 for(const opts of [{env:{BTD_PUSH_WORKER_KEY:'wrong-but-long-fixture-credential-123456'}},{failFetch:true}]){
  const {calls,run}=fixture(opts);assert.equal((await run()).status,200);assert.equal(calls.rpc.length,1);assert.equal(calls.fetch.length,1);assert.equal(calls.provider,0);
  if(!opts.failFetch)assert.deepEqual(calls.workerStatus,[401]);
 }
});
test('V127 staging-only project gate fails before the privileged write',async()=>{
 const {calls,run}=fixture({env:{SUPABASE_URL:'https://example.invalid'}});assert.equal((await run()).status,503);assert.equal(calls.rpc.length,0);assert.equal(calls.fetch.length,0);
});
test('V127 background delivery is retained for EdgeRuntime waitUntil',async()=>{
 const {calls,run}=fixture({background:true});assert.equal((await run()).status,200);assert.equal(calls.wait.length,1);await Promise.all(calls.wait);assert.deepEqual(calls.workerStatus,[200]);
});
