/* V120. Only loaded in the family dashboard. Use the same owner and storage
   checks, media processors and caption APIs as the standard editor. */
(() => {
  'use strict';
  const requireOK=(value,reason)=>{if(!value)throw new Error(reason)};
  const result=async(p,msg)=>{const {data,error}=await p;requireOK(!error && data!=null,msg);return data};
  function writer({client,uid,memorial:m,url,key},isOpen){
    const expected={...m}, id=m.id;
    const stale='This memorial or its privacy settings changed. Close this window and reopen My Memorials to review the current version.';
    const active=()=>requireOK(isOpen(),'Transfer window closed.');
    async function check(){
      active();
      const session=(await result(client.auth.getSession(),'Sign in again.')).session;
      requireOK(session?.user.id===uid && session.access_token,'Your sign-in changed. Reopen My Memorials.');
      const current=await result(client.from('memorials')
        .select('id,owner_id,full_name,birth_date,death_date,biography,legacy_kind,is_published')
        .eq('id',id).eq('owner_id',uid).maybeSingle(),stale);
      requireOK(current.id===id && current.owner_id===uid && current.legacy_kind==='memorial' &&
        current.is_published===false && ['full_name','birth_date','death_date','biography']
        .every(k=>(current[k]??'')===(expected[k]??'')),stale);
      active();
      return session.access_token;
    }
    async function alreadySaved(items){
      const av=items.filter(x=>!x.status && !x.galleryId && x.kind!=='photo');
      if(!av.length)return;
      const list=await result(client.from('memorial_gallery').select('media_type,object_path,file_size_bytes')
        .eq('memorial_id',id).limit(1001),'Cannot check for duplicate recordings. Try again.');
      requireOK(list.length<=1000,'Check recordings manually in Photos, Videos & Voice.');
      for(const item of av){
        for(const row of list.filter(r=>r.media_type===item.kind && Number(r.file_size_bytes)===item.blob.size)){
          active();
          const bucket=item.kind==='video'?'memorial-videos':'memorial-audio';
          const saved=await result(client.storage.from(bucket).download(row.object_path),'Could not check an existing recording. Try again.');
          if(await window.BTDTransferReader.digest(saved)===item.hash){
            item.status='Already in gallery';break;
          }
        }
      }
    }
    async function send(item){
      if(!item.galleryId){
        const token=await check();
        const path=item.kind==='photo'?'gallery':item.kind;
        const response=await fetch(url+'/functions/v1/staging-'+path+'-upload',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),
          headers:{Authorization:'Bearer '+token,apikey:key,'Content-Type':item.blob.type,'x-memorial-id':id},
          body:item.blob
        });
        const r=await response.json();
        requireOK(response.ok && r.ok===true && r.gallery_id,'Could not save '+item.name+'. Check its format and available space.');
        if(r.duplicate===true){item.status='Already in gallery';return}
        item.galleryId=r.gallery_id;
      }
      if(item.caption){
        await check();
        const msg='File saved. Retry to finish its caption.';
        requireOK(await result(client.rpc('update_my_gallery_memory',{p_gallery_id:item.galleryId,
          p_title:null,p_caption:item.caption,p_memory_date:null}),msg)===true,msg);
      }
      item.status='Added';
    }
    let detailsDone=false;
    return {
      get detailsDone(){return detailsDone},
      async save(draft,report){
        await check();
        await alreadySaved(draft.items);
        const pending=draft.items.filter(x=>!x.status);
        const bytes=pending.reduce((n,x)=>n+(x.galleryId?0:x.blob.size),0);
        if(bytes){
          const storage=await result(client.rpc('get_my_gallery_storage',{p_memorial_id:id}),'Could not check storage. Try again.');
          requireOK(Number(storage.available_bytes)>=bytes,'There is not enough space. Go back and select fewer files or free up gallery space.');
        }
        if(!detailsDone){
          const next={full_name:draft.name,birth_date:draft.birth||null,death_date:draft.death||null,biography:draft.story||null};
          if(Object.keys(next).some(k=>(next[k]??'')!==(expected[k]??''))){
            await check();
            const fail='Could not confirm the story was saved. Check My Memorials before trying again.';
            requireOK(await result(client.rpc('update_my_memorial',{p_memorial_id:id,p_full_name:next.full_name,
              p_birth_date:next.birth_date,p_death_date:next.death_date,p_biography:next.biography}),fail)===true,fail);
            Object.assign(expected,next);
          }
          detailsDone=true;
        }
        for(const item of pending){
          report('Adding '+item.name+'…');
          await send(item);
        }
        await check();
      }
    };
  }
  window.BTDTransferWriter=writer;
})();
