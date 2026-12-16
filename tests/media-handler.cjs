// Run with Node 24 and the downloaded staging public-memorial-media index.ts path.
// The actual Edge handler runs locally. Both the RPC and the signer are fixtures.
const {stripTypeScriptTypes}=require('node:module'),fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(process.argv[2],'utf8').replace(/^import .*;$/m,'');
let handler,eligible=[],calls=0,ttl=null,api;
const createClient=()=>({rpc:async name=>{api=name;return {data:eligible}},storage:{from:bucket=>({createSignedUrl:async(path,seconds)=>{calls++;ttl=seconds;return{data:{signedUrl:'https://example.invalid/mock'}}}})}});
vm.runInNewContext(stripTypeScriptTypes(code),{createClient,Deno:{env:{get:()=>''},serve:fn=>handler=fn},Request,Response});
const d='11111111-1111-4111-a111-111111111111';
const run=async p=>handler(new Request('https://example.invalid/',{method:'POST',body:JSON.stringify({device_public_id:d,...p})}));
(async()=>{
 assert.equal((await run({media_id:'bad'})).status,400);
 assert.equal((await run({media_id:d,cover:true})).status,400);
 assert.equal((await run({media_id:d})).status,404);
 eligible=[{bucket_name:'other',object_path:'fixture'}];assert.equal((await run({})).status,404);assert.equal(calls,0);
 for(const b of ['memorial-media','memorial-videos','memorial-audio']){
  eligible=[{bucket_name:b,object_path:'fixture'}];const r=await run({media_id:d});
  assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal((await r.json()).expires_in,300);assert.equal(ttl,300);
 }
 assert.equal((await run({cover:true})).status,404);assert.equal(calls,3);
 eligible=[{bucket_name:'memorial-media',object_path:'fixture'}];assert.equal((await run({cover:true})).status,200);assert.equal(api,'authorize_public_memorial_cover');assert.equal(calls,4);
 console.log('PASS handler filtering, RPC selection, 3 allowed media buckets, 300-second TTL request and no-store');
})().catch(e=>{console.error(e);process.exit(1)});