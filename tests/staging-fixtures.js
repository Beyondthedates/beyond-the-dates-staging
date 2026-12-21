// Browser fixtures. Loaded by Playwright interception only. All requests stay offline.
(()=>{
const uid='11111111-1111-4111-a111-111111111111',mid='22222222-2222-4222-a222-222222222222';
const user={id:uid,email:'fixture@example.invalid',email_confirmed_at:'2026-01-01',user_metadata:{first_name:'Test'}};
const memorial={id:mid,owner_id:uid,full_name:'Avery Example',birth_date:'1940-02-01',death_date:'2021-05-10',legacy_kind:'memorial',is_published:true,biography:'A wonderful neighbor. '.repeat(78),storage_plan_id:'500MB'};
const profile={...memorial,show_dates:true,show_timeline:true,show_photographs:true,show_videos:true,show_voice_recordings:true,show_biography:true,allow_candles:true,allow_visitor_memories:true,show_featured_photo:false,show_cover_photo:false,timeline:[{title:'Graduation',event_year:1958,date_precision:'year'}]};
const serial='TEST-INV-'+mid;
const inventory=[{serial,sku:'dove',qa_state:'pending'}];
const ops={mode:'simulation_only',staff:true,inventory,metrics:{orders:1,approved:1,simulated_sales_cents:12000,awaiting_assignment:0,owner_unread:1},orders:[{id:uid,order_number:'TEST-'+uid,customer_profile:'jordan',status:'delivered',outcome:'approved',channel:'online',created_at:'2026-01-01',owner_notified_at:'2026-01-01',subtotal_cents:12000,annual_cents:1000,lines:[{sku:'dove',plan:'500MB',qty:1,base_cents:12000,upgrade_cents:0}],assigned_units:[{sku:'dove',serial:'TEST-INV-'+uid,qa_state:'ready',schedule:uid,reference:'MOCK-NOT-A-CODE-'+uid}]}],products:[{sku:'dove',label:'Memorial dove',base_cents:12000},{sku:'coin',label:'Medallion',base_cents:9000}],plans:[{code:'500MB',upgrade_cents:0,annual_cents:1000},{code:'1GB',upgrade_cents:1000,annual_cents:1500}],stock:[{sku:'dove',label:'Dove',available:0,pending_qa:1,assigned:1}],outbox:[],events:[],renewals:[]};
const gallery=['photo','photo','video','audio'].map((t,i)=>({id:mid.slice(0,-1)+i,media_id:mid.slice(0,-1)+i,memorial_id:mid,media_type:t,title:'Example '+(i+1),object_path:mid+'/'+i+'.'+['jpg','jpg','mp4','wav'][i],is_public:true,file_size_bytes:window.fileSizes[i],caption:'A caption with punctuation & a long word '+('A'.repeat(100))}));
const empty={timeline:[],family_members:[],family_relationships:[],related_memorials:[],approved_visitor_memories:[],approved_family_memories:[]};
const rpcData={
 get_public_memorial:profile,get_my_public_memorial_settings:profile,get_public_memorial_activity:{candle_count:0,memories:[]},get_public_memorial_family_tree:{members:[],relationships:[]},get_public_memorial_media:gallery,
 get_my_memorial_backup_v71:{backup_version:1,memorial,exported_at:'2026-12-15T00:00:00Z',gallery,...empty},
 get_my_gallery_storage:{limit_bytes:524288000,used_bytes:100,available_bytes:513802140,reserved_bytes:0,photo_bytes:100,video_bytes:0,audio_bytes:0},get_available_storage_plans:[{id:'500MB',storage_limit_bytes:524288000,annual_price_cents:1000}],
 get_life_story:memorial.biography,get_my_burial_location:[],get_my_legacy_guardian_v71:null,get_my_memorial_reminder_preferences:{},list_memorial_access:{members:[],invitations:[]},list_memorial_visitor_activity:{candle_count:0,memories:[],recent_candles:[]},btd74_console:ops
};
if(new URLSearchParams(location.search).get('transfer')==='1'){
  memorial.is_published=false;
  memorial.biography='Original story.';
  window.qaTransfer={memorial,gallery,rpcData,updates:[],captions:[]};
}
window.signed=window.asStaff;window.requests=[];window.pause=false;window.denied=window.denyTest;
const result=data=>({data,error:null});
const rows={memorials:[memorial],memorial_gallery:gallery,memorial_family_members:[{id:uid,memorial_id:mid,is_memorial_subject:true,full_name:'Avery Example'}],memorial_timeline:profile.timeline};
if(new URLSearchParams(location.search).get('noticeqa')==='1'){
 const second='44444444-4444-4444-a444-444444444444';
 rows.memorials.push({...memorial,id:second,full_name:'Second Example'});
 rows.family_notifications=[
  {id:'55555555-5555-4555-a555-555555555555',user_id:uid,memorial_id:mid,event_type:0,title:'Candle was lit',body:'First fictional candle',created_at:'2026-12-20T12:00:00Z',read_at:null},
  {id:'66666666-6666-4666-a666-666666666666',user_id:uid,memorial_id:second,event_type:0,title:'Candle was lit',body:'Second fictional candle',created_at:'2026-12-20T12:01:00Z',read_at:null}
 ];
}
Object.assign(rpcData,window.fixtures);
rpcData.btd80_support.cases=[{id:uid,order_id:uid,category:'replacement',state:'approved',issue:'Fictional',history:[]}];
let authChange;
window.signOff=()=>{window.signed=false;authChange?.('SIGNED_OUT',null)};
window.supabase={createClient:()=>({
 auth:{getUser:async()=>result({user:window.signed?user:null}),getSession:async()=>result({session:window.signed?{user,access_token:'local-test'}:null}),onAuthStateChange:f=>{authChange=f},signOut:async()=>{window.signOff();return result({})},signInWithPassword:async()=>{window.signed=true;return result({user,session:{user}})}},
 from:table=>{const rowsForTable=rows[table]||[];let chain;chain=new Proxy({},{get:(t,k)=>k==='then'?(ok)=>ok(result(rowsForTable)):['single','maybeSingle'].includes(k)?async()=>result(rowsForTable[0]||null):()=>chain});return chain},
 storage:{from:()=>({createSignedUrl:async path=>result({signedUrl:location.origin+'/fixtures/'+path.split('/').at(-1)}),download:async path=>result(await (await fetch('/fixtures/'+path.split('/').at(-1))).blob())})},
 functions:{invoke:async()=>result({})},
 rpc:async(name,p={})=>{
  if(window.qaTransfer && name==='update_my_memorial'){
    window.qaTransfer.updates.push(p);
    Object.assign(memorial,{full_name:p.p_full_name,birth_date:p.p_birth_date,death_date:p.p_death_date,biography:p.p_biography});
    return result(true);
  }
  if(window.qaTransfer && name==='update_my_gallery_memory'){
    window.qaTransfer.captions.push(p);return result(true);
  }
  window.requests.push([name,p.action]);
  if(name==='create_my_living_legacy_v721'){
   const id='33333333-3333-4333-a333-333333333333';
   rows.memorials.unshift({...memorial,id,full_name:p.p_full_name,birth_date:p.p_birth_date,death_date:null,biography:'',legacy_kind:'living',is_published:false});
   return result(id);
  }
  if(name==='update_my_memorial'){
   const row=rows.memorials.find(x=>x.id===p.p_memorial_id);
   if(!row||p.p_birth_date!==row.birth_date||p.p_death_date!==row.death_date||p.p_biography!==row.biography)return result(false);
   row.full_name=p.p_full_name;return result(true);
  }
  if(name==='save_life_story'){
   if(window.rejectOnce){window.rejectOnce=false;return {error:{message:'Offline'}}}
   const row=rows.memorials.find(x=>x.id===p.p_memorial_id);
   if(row)row.biography=p.p_biography;
   rpcData.get_life_story=p.p_biography;return result(true)
  }
  if(name==='btd80_support'&&p.action!=='snapshot'){
   const row=rpcData.btd80_support.cases[0];
   if(p.action==='allocate')row.fulfillment={serial:'TEST-INV-'+uid};
   if(p.action==='pack_replacement')row.fulfillment.packed_at='2026-12-15';
   if(p.action==='ship_replacement')Object.assign(row.fulfillment,{shipped_at:'2026-12-15',tracking:p.p.tracking,carrier:p.p.carrier});
   if(p.action==='transition')row.state='resolved';
  }
  if(window.pause)await new Promise(ok=>{window.release=ok});
  if(window.denied)return {error:{code:'42501'}};
  if(name==='btd90_preservation'){
   if(p.action==='scan')return result({notice:window.signed});
   if(['mine','preferences','request_support'].includes(p.action)){
    const a={...rpcData.btd90_preservation.accounts[0],name:'Avery Example',history:[],email:false,push:false,...p.p};
    if(p.action==='request_support')a.request={route:p.p.route,autopay_info:p.p.autopay_info};
    return result({mode:'simulation_only',accounts:[a]});
   }
  }
  if(name==='lookup_device')return result([{portal_status:window.portal||'memorial_available'}]);
  if(name.startsWith('btd')&&p.action!=='snapshot'){window.lastPayload=p.p;return result({id:uid,actual_charge_cents:0})}
  return result(Object.hasOwn(rpcData,name)?rpcData[name]:[])
 }
})}
})();