// Exercise the real private-transfer writer without network, accounts or credentials.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
function fixture(){
 const uid='fixture',memorial={id:'memorial',owner_id:uid,legacy_kind:'memorial',is_published:false,
  full_name:'Fictional person',birth_date:null,death_date:null,biography:'Original'};
 const f={gallery:[],access:uid,current:{...memorial},calls:[],uploads:[],space:1e6,open:true};
 const ok=data=>({data});
 const client={
  auth:{getSession:async()=>ok({session:{user:{id:f.access},access_token:'fixture-token'}})},
  from(t){
   return {select(){return this},eq(){return this},maybeSingle:async()=>ok(f.current),limit:async()=>ok(f.gallery)};
  },
  storage:{from:()=>({download:async()=>ok(f.saved)})},
  async rpc(name,args){
   if(name==='get_my_gallery_storage')return ok({available_bytes:f.space});
   f.calls.push([name,args]);
   if(name==='update_my_memorial'){
    Object.assign(f.current,{full_name:args.p_full_name,biography:args.p_biography,birth_date:args.p_birth_date,death_date:args.p_death_date});
    if(f.switchOwner)f.access='another';
   }else if(name==='update_my_gallery_memory'&&f.failCaption)return {error:'fixture'};
   return ok(true);
  }
 };
 const scope={window:{BTDTransferReader:{digest:async b=>b.text()}},AbortSignal,fetch:async(url,args)=>{
   f.uploads.push({url,args});if(f.fail)throw new TypeError('interrupted');
   return {ok:true,json:async()=>({ok:true,gallery_id:'fake-id',duplicate:f.duplicate})};
 }};
 vm.runInNewContext(fs.readFileSync(require.resolve('../transfer-save.js'),'utf8'),scope);
 const writer=scope.window.BTDTransferWriter({client,uid,memorial,url:'https://example.invalid',key:'fixture'},()=>f.open);
 f.draft={name:memorial.full_name,story:'Original + reviewed',items:[{kind:'photo',blob:new Blob(['image'],{type:'image/jpeg'}),caption:'Approved caption'}]};
 f.save=()=>writer.save(f.draft,()=>{});
 return f;
}
for(const [name,change] of [
 ['new sign-in',f=>f.access='other'],['missing space',f=>f.space=0],['unowned target',f=>f.current.owner_id='other'],
 ['published target',f=>f.current.is_published=true],['living legacy',f=>f.current.legacy_kind='living'],
 ['edited elsewhere',f=>f.current.biography='Newer'],['closed editor',f=>f.open=false]]){
 test('No write for '+name,async()=>{const f=fixture();change(f);await assert.rejects(f.save);assert.equal(f.calls.length+f.uploads.length,0)});
}
test('Successful save never publishes',async()=>{
 const f=fixture();await f.save();
 assert.deepEqual(f.calls.map(x=>x[0]),['update_my_memorial','update_my_gallery_memory']);
 assert.equal(f.current.is_published,false);assert.equal(f.uploads[0].args.headers['x-memorial-id'],'memorial');
});
test('Recheck account before upload',async()=>{
 const f=fixture();f.switchOwner=true;await assert.rejects(f.save);assert.equal(f.uploads.length,0);
});
test('Retry without rewriting the story',async()=>{
 const f=fixture();f.fail=true;await assert.rejects(f.save);f.fail=false;await f.save();
 assert.equal(f.uploads.length,2);assert.equal(f.calls.filter(([x])=>x==='update_my_memorial').length,1);
});
test('Retry only the missing caption',async()=>{
 const f=fixture();f.failCaption=true;await assert.rejects(f.save);f.failCaption=false;await f.save();
 assert.equal(f.uploads.length,1);assert.equal(f.calls.length,3);
});
test('Leave a duplicate photo and existing caption untouched',async()=>{
 const f=fixture();f.duplicate=true;await f.save();assert.equal(f.calls.length,1);
 assert.equal(f.draft.items[0].status,'Already in gallery');
});
test('Audio and video duplicate check compares content before quota',async()=>{
 const f=fixture();f.saved=new Blob(['voice']);
 f.gallery=[{media_type:'audio',file_size_bytes:5,object_path:'voice.m4a'},{media_type:'video',file_size_bytes:5,object_path:'film.mp4'}];
 f.draft.items=[{kind:'audio',hash:'voice',blob:f.saved},{kind:'video',hash:'other',blob:new Blob(['other'],{type:'video/mp4'})}];
 f.space=5;await f.save();
 assert.equal(f.uploads.length,1);assert.ok(f.uploads[0].url.endsWith('/staging-video-upload'));
});
