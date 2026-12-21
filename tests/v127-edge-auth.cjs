// Offline tests of downloaded deployed staging Edge source. Pass a directory containing <slug>.ts for all 15 functions.
// Never calls the network or real authentication, writes, mail or push services.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
const dir=process.argv[2];assert(dir,'Pass downloaded staging source directory');
const slugs=['staging-audio-upload','staging-audio-remove','staging-gallery-remove','staging-gallery-upload','staging-photo-fingerprint','staging-featured-photo','staging-web-push','staging-video-remove','staging-video-upload','staging-family-email','staging-renewal-test','Staging-photo-fingerprint-','staging-family-photo'];
const origin='https://beyondthedates.github.io',id='11111111-1111-4111-a111-111111111111';
const env={SUPABASE_URL:'https://onamwjlwahkppkdjfxtt.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service',SUPABASE_ANON_KEY:'synthetic-anon',BTD_AUDIO_ENABLED:'true',BTD_VIDEO_ENABLED:'true',BTD_GALLERY_ENABLED:'true',BTD_FINGERPRINT_ENABLED:'true',BTD_VAPID_PUBLIC:'fixture-public',BTD_VAPID_PRIVATE:'fixture-private',BTD_PUSH_WORKER_KEY:'synthetic-worker-key-long-enough-to-test'};
let checks=0;
(async()=>{
 for(const slug of slugs){
  let handler,authCalls=0,sideEffects=0;
  const deny=()=>{sideEffects++;throw Error('Unexpected side effect')};
  const createClient=()=>({auth:{getUser:async(token)=>{authCalls++;return token==='invalid'?{data:{user:null},error:{message:'invalid'}}:{data:{user:{id,email_confirmed_at:token==='unverified'?null:'2026-01-01',is_anonymous:token==='anonymous'}},error:null}}},rpc:deny,from:deny,storage:{from:deny}});
  const code=fs.readFileSync(path.join(dir,slug+'.ts'),'utf8').replace(/^\s*import .*;$/gm,'');
  vm.runInNewContext(stripTypeScriptTypes(code),{createClient,Deno:{env:{get:k=>env[k]},serve:f=>handler=f},Request,Response,Headers,URL,TextEncoder,Uint8Array,AbortSignal,crypto:require('node:crypto').webcrypto,console:{error(){},log(){}},fetch:deny,webpush:{sendNotification:deny},jpeg:{decode:deny,encode:deny}});
  assert.equal(typeof handler,'function',slug);
  for(const token of [null,'invalid','unverified','anonymous']){
   const headers={origin,'user-agent':'iPhone','content-type':'application/json','x-memorial-id':id,...(token?{authorization:'Bearer '+token}:{})};
   const before=authCalls;
   const body={action:'config',stage:'before30',cycle:id,subscription:{endpoint:'https://web.push.apple.com/fixture',keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}}};
   const res=await handler(new Request('https://example.invalid/'+slug,{method:'POST',headers,body:JSON.stringify(body)}));
   assert.equal(res.status,401,slug+' '+token+' '+await res.text());
   assert.equal(authCalls-before,token?1:0,slug+' authentication check');assert.equal(sideEffects,0,slug+' side effect');
   checks++;
  }
  const bad=await handler(new Request('https://example.invalid/'+slug,{method:'POST',headers:{origin:'https://example.invalid','user-agent':'iPhone'},body:'{}'}));
  assert.equal(bad.status,403,slug+' bad origin');assert.equal(sideEffects,0);checks++;
  console.log('PASS '+slug+' invalid/missing/unverified/anonymous tokens plus origin');
 }
 console.log('PASS '+checks+' offline authorization requests, 13 actual downloaded protected handlers, zero side effects');
})().catch(e=>{console.error(e);process.exitCode=1});
