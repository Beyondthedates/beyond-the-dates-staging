/* V120. A temporary, local review. The dashboard alone supplies a writer. */
(() => {
  'use strict';
  const reader=window.BTDTransferReader;
  function el(tag,txt,cls){
    const n=document.createElement(tag);
    if(txt!=null)n.textContent=txt;
    if(cls)n.className=cls;
    return n;
  }
  const button=(label,fn,cls='')=>Object.assign(el('button',label,cls),{type:'button',onclick:fn});
  const size=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
  function tick(text,checked=false){
    const label=el('label','','bt-check'), input=Object.assign(el('input'),{type:'checkbox',checked});
    label.append(input,el('span',text));
    return {label,input};
  }
  function field(parent,label,value='',type='text',limit=200){
    const wrap=el('label',label), input=el(type==='area'?'textarea':'input');
    if(type==='area')input.rows=6;else input.type=type;
    input.value=value;input.maxLength=limit;input.autocomplete='off';
    wrap.append(input);parent.append(wrap);
    return input;
  }
  async function example(){
    const c=document.createElement('canvas'); c.width=680;c.height=390;
    const ctx=c.getContext('2d'), sky=ctx.createLinearGradient(0,0,0,390);
    sky.addColorStop(0,'#5f7077');sky.addColorStop(.7,'#f7c787');sky.addColorStop(1,'#ffeac1');
    ctx.fillStyle=sky;ctx.fillRect(0,0,680,390);
    ctx.fillStyle='#fff1be';ctx.beginPath();ctx.arc(457,156,57,0,Math.PI*2);ctx.fill();
    for(let i=0;i<4;i++){
      ctx.fillStyle=['#aba087','#7a857b','#4a6059','#273936'][i];ctx.beginPath();ctx.moveTo(0,390);
      for(let x=0;x<=680;x++)ctx.lineTo(x,206+i*42+32*Math.sin(x/100+i*1.7)+10*Math.sin(x/36+i));
      ctx.lineTo(680,390);ctx.fill();
    }
    const jpg=await new Promise(r=>c.toBlob(r,'image/jpeg'));
    const data={memorial:{full_name:'Evelyn Rose Harper',birth_date:'1942-04-21',death_date:'2020-09-12',
      obituary:'Evelyn kept a garden big enough for the whole neighborhood. Every summer, a basket of tomatoes found its way to each front porch.'},
      memories:[{author:'Sam',message:'She taught me to listen for the first bird every morning.'}],
      photos:[{filename:'Sunrise.jpg',caption:'The view from her garden'}]};
    return [new File([JSON.stringify(data)],'Example.json'),new File([jpg],'Sunrise.jpg')];
  }
  function mount(root,options){
    const m=options?.memorial, dialog=!!m;
    const urls=[], selectedHashes=new Set();
    let state,controls,screen,top,close,observer,inFlight=false,touched=false,alive=true;
    const connected=()=>alive && root.isConnected;
    const writer=dialog?window.BTDTransferWriter(options,connected):null;
    function dispose(){
      for(const url of urls)URL.revokeObjectURL(url);
      urls.length=0;
      for(const player of root.querySelectorAll('video,audio')){player.pause();player.removeAttribute('src');player.load()}
    }
    function exit(){
      if(!alive || inFlight)return;
      alive=false;dispose();observer?.disconnect();
      root.close();root.remove();
      if(touched && options.host.isConnected)options.refresh();
    }
    if(dialog){
      top=el('div','','bt-top');close=button('Close',exit);
      top.append(el('strong','STAGING · Fictional information only'),close);
      root.oncancel=e=>{e.preventDefault();exit()};
      observer=new MutationObserver(()=>{
        if(!root.isConnected){alive=false;dispose();observer.disconnect()}
      });
      observer.observe(document.body,{subtree:true,childList:true});
    }
    function page(kicker,title,description){
      const firstPage=!screen;
      dispose();
      const head=el('div',null,'bt-scene'), heading=el(dialog?'h2':'h1',title);
      head.append(el('div',kicker,'bt-kicker'),heading,el('p',description));
      screen=el('section',null,'bt-paper bt-stack');
      root.replaceChildren(...(top?[top]:[]),head,screen);
      heading.tabIndex=-1;
      if(dialog)root.scrollTop=0;
      else window.scrollTo(0,0);
      if(!firstPage || dialog)heading.focus({preventScroll:true});
    }
    function busy(value){
      inFlight=value;
      if(close)close.disabled=value;
      screen.querySelectorAll('button').forEach(b=>b.disabled=value);
    }
    function media(item){
      const n=el(item.kind==='photo'?'img':item.kind);
      if(item.kind==='photo'){n.alt=item.caption||item.name;n.loading='lazy'}
      else {n.controls=true;n.preload='none';n.setAttribute('aria-label',item.name)}
      const u=URL.createObjectURL(item.blob);
      urls.push(u);n.src=u;
      return n;
    }
    function status(parent){
      const msg=el('p',null,'bt-alert');msg.setAttribute('role','status');parent.append(msg);return msg;
    }
    function welcome(){
      state=null;controls=null;selectedHashes.clear();
      page('01 / 03   •   Gather',dialog?'Transfer to '+m.full_name:'Transfer a memorial',
        dialog?'Check your files before adding anything to this private memorial.':'Bring a life story, photographs and memories together. Try a free preview on this device.');
      const intro=el('div',null,'bt-stack');
      intro.innerHTML='<h2>Start with a copy</h2><p>Choose a ZIP or individual files from your device. You can also paste a story and add photos by hand.</p>';
      screen.append(intro);
      const actions=el('div',null,'bt-row'), file=picker(files=>start(files));
      const browse=button('Choose files',()=>file.click(),'bt-primary');
      actions.append(browse);
      if(!dialog)actions.append(button('Try a sample',()=>start(null),'bt-action'));
      actions.append(button('Paste a story',()=>start([])));
      screen.append(actions,file);
      const message=status(screen);
      const info=el('div',null,'bt-stack');
      info.innerHTML='<p class="bt-muted">Files stay on this device during review. Leaving clears the preview. Keep the original download.</p>'+
        '<details><summary>Moving from We Remember?</summary><p>Sign in there as the memorial owner or administrator. Choose <strong>Download Memorial</strong> on the memorial page before March 9, 2027. On iPhone or iPad, look in Files → Downloads. Keep the original file intact.</p>'+
        '<p>Here, choose the download and review what appears. If a photo is missing, download it from the Gallery separately. For a scanned PDF, copy the text and choose <strong>Paste a story</strong>.</p>'+
        '<p>This reader is experimental. The exact We Remember download format still needs verification. We never ask for your Ancestry password.</p>'+
        '<p><a href="https://help.ancestry.com/hc/en-us/p/we-remember" target="_blank" rel="noopener noreferrer">Read Ancestry’s instructions</a></p></details>'+
        '<details><summary>Which files can I try?</summary><p>Standard unencrypted ZIP, text-based PDF, JSON, CSV, plain text or HTML, plus JPG, PNG, WebP, MP4, MOV, WebM video and MP3, M4A, AAC or WAV audio. Text labels such as Name, Born, Died and Obituary help us find the right fields.</p>'+
        '<p>Up to 300 files, 200 MB unpacked, 2 MB of text, 20 MB and 100 pages per PDF and 50 MB per media file. Photos become JPG copies up to 1,600 pixels. Linked files, privacy settings, family trees and account details do not transfer. Some formats need manual entry.</p></details>';
      screen.append(info);
      async function start(files){
        if(inFlight)return;
        busy(true);message.textContent='Preparing a local preview…';
        try{
          state=await reader.read(files===null?await example():files,(i,n)=>message.textContent='Reading file '+i+' of '+n+'…');
          if(!connected())return;
          state.sample=files===null;
          state.media.forEach(x=>selectedHashes.add(x.hash));
          edit();
        }catch(e){message.textContent=e.message||'Could not open those files. Try a smaller selection.'}
        finally{busy(false)}
      }
    }
    function picker(done){
      const input=Object.assign(el('input'),{type:'file',multiple:true,hidden:true});
      input.onchange=()=>{const files=Array.from(input.files);input.value='';if(files.length)done(files)};
      return input;
    }
    function edit(){
      page('02 / 03   •   Review',state.sample?'A fictional example':'Review your draft',
        'Compare this draft with the original. Check the dates, missing items and permissions.');
      const summary=el('div','','bt-count'), notes=el('div',null,'bt-alert');
      screen.append(summary,notes);
      function warnings(){
        notes.hidden=!state.notes.length;
        notes.replaceChildren(el('strong','Check the original'));
        const ul=el('ul');
        for(const note of state.notes)ul.append(el('li',note));
        notes.append(ul);
      }
      warnings();
      if(dialog){
        screen.append(el('div','Adding to '+m.full_name+'. The existing name, dates and Life Story will be kept. New text appears after the existing story.','bt-tile'));
        const conflicts=[];
        for(const [label,before,after] of [['name',m.full_name,state.name],['birth date',m.birth_date,state.birth],['death date',m.death_date,state.death]]){
          if(before&&after&&before!==after)conflicts.push('The imported '+label+' is “'+after+'”. Please verify the person.');
        }
        if(conflicts.length)screen.append(el('p',conflicts.join(' '),'bt-alert'));
      }
      const fields=el('div',null,'bt-stack'), dates=el('div',null,'bt-dates');
      screen.append(fields);
      const name=field(fields,'Full name',m?.full_name||state.name);
      name.readOnly=!!m;
      fields.append(dates);
      const birth=field(dates,'Date of birth',m?.birth_date||state.birth,'date'),
        death=field(dates,'Date of death',m?.death_date||state.death,'date');
      birth.readOnly=!!m?.birth_date;death.readOnly=!!m?.death_date;
      const story=field(fields,m?.biography?'Life Story to add':'Life Story or obituary',state.story,'area',50000);
      if(state.memories.length){
        fields.append(el('h3','Shared memories'),el('p','Choose only memories you have permission to reuse. Selected messages and names become part of the Life Story. Leave private details about living people out.','bt-muted'));
        const group=el('div',null,'bt-tile bt-stack bt-notes');fields.append(group);
        state.choices=state.memories.map((value,i)=>{
          const check=tick(value,state.choices?.[i]?.checked);
          group.append(check.label);return check.input;
        });
      }
      fields.append(el('h3','Photos, videos & voice'));
      const grid=el('div',null,'bt-grid'), total=el('p',null,'bt-count');
      fields.append(grid,total);
      function count(){
        const n=state.media.filter(x=>selectedHashes.has(x.hash));
        total.textContent=n.length+' selected · '+size(n.reduce((sum,x)=>sum+x.blob.size,0));
        summary.textContent=state.media.length+(state.media.length===1?' media file':' media files')+' · '+state.memories.length+(state.memories.length===1?' shared memory':' shared memories');
      }
      function show(item){
        const box=el('div',null,'bt-tile bt-stack'), select=tick(item.name+' · '+size(item.blob.size),selectedHashes.has(item.hash));
        box.append(media(item),select.label);
        const caption=field(box,'Caption',item.caption,'text',2000);
        caption.oninput=()=>item.caption=caption.value;
        select.input.onchange=()=>{selectedHashes[select.input.checked?'add':'delete'](item.hash);count()};
        grid.append(box);
      }
      state.media.forEach(show);count();
      const more=picker(async files=>{
        busy(true);moreMsg.textContent='Checking files…';
        try{
          const extra=await reader.read(files);
          if(!connected())return;
          let n=0, bytes=state.media.reduce((s,x)=>s+x.blob.size,0);
          for(const item of extra.media){
            if(state.media.some(x=>x.hash===item.hash)){state.notes.push(item.name+' — already in the review.');continue}
            if(state.media.length>=300||bytes+item.blob.size>200*1048576){state.notes.push(item.name+' — batch is full. Add it separately later.');continue}
            bytes+=item.blob.size;
            item.caption=state.refs.find(r=>r.file===item.name)?.caption||item.caption;
            state.notes=state.notes.filter(note=>note!==item.name+' — missing or ambiguous. Download the file and select it separately.');
            state.media.push(item);selectedHashes.add(item.hash);show(item);n++;
          }
          state.notes.push(...extra.notes);
          warnings();count();
          moreMsg.textContent=n+(n===1?' media file added. ':' media files added. ')+(n<files.length?'Check the notices above. Only media is added here.':'');
        }catch(e){moreMsg.textContent=e.message}finally{busy(false)}
      });
      fields.append(button('Add photos, videos or voice',()=>more.click()),more);
      const moreMsg=status(fields);
      controls={name,birth,death,story};
      const error=status(screen);
      const actions=el('div',null,'bt-row');
      actions.append(button('Preview memorial',()=>{
        const draft=build();
        if(typeof draft==='string'){error.textContent=draft;return}
        review(draft);
      },'bt-primary'),button('Start over',welcome));screen.append(actions);
    }
    function build(){
      for(const k of Object.keys(controls))state[k]=controls[k].value.trim();
      const {name,birth,death}=state;
      if(!name||name.length>200)return 'Enter a full name of up to 200 characters.';
      if([birth,death].some(v=>v && (!reader.when(v)||new Date(v+'T00:00:00Z')>new Date())) ||
        !controls.birth.validity.valid||!controls.death.validity.valid||birth&&death&&birth>death)return 'Please check the dates. Both are optional.';
      let story=m?.biography||'';
      const incoming=[state.story,...state.memories.filter((_,i)=>state.choices[i].checked)];
      for(const value of incoming){
        if(value && !('\n\n'+story+'\n\n').includes('\n\n'+value+'\n\n'))story+=(story?'\n\n':'')+value;
      }
      if(story.length>50000)return 'The combined story is longer than 50,000 characters. Please shorten it.';
      const items=state.media.filter(x=>selectedHashes.has(x.hash));
      if(items.some(x=>x.caption.length>2000))return 'Shorten captions to 2,000 characters or fewer.';
      if(dialog && !items.length && story===(m.biography||'') && birth===(m.birth_date||'') && death===(m.death_date||''))return 'There is nothing new to add. Check your story or select media.';
      return {name,birth,death,story,items};
    }
    function review(draft){
      const displayDate=value=>new Date(value+'T00:00:00Z').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
      const dates=draft.birth&&draft.death?displayDate(draft.birth)+' – '+displayDate(draft.death):
        draft.birth?'Born '+displayDate(draft.birth):draft.death?'In remembrance · '+displayDate(draft.death):'In loving memory';
      page('03 / 03   •   Private preview',draft.name,dates);
      if(state.notes.length){
        const warnings=el('details',null,'bt-alert');
        warnings.append(el('summary',state.notes.length+' source notice(s) — check before saving'));
        const list=el('ul');
        for(const notice of state.notes)list.append(el('li',notice));
        warnings.append(list);screen.append(warnings);
      }
      if(draft.story)screen.append(el('h2','Life Story'),el('p',draft.story,'bt-story'));
      if(draft.items.length){
        screen.append(el('h2','Selected memories'));
        const grid=el('div',null,'bt-grid');screen.append(grid);
        for(const item of draft.items){
          const box=el('figure',null,'bt-stack');
          box.append(media(item),el('figcaption',item.caption||item.name));grid.append(box);
        }
      }
      const back=button('Back to review',edit);
      const row=el('div',null,'bt-row');
      if(!dialog){
        screen.append(el('div','This preview is temporary. To save a transfer, sign in, open My Memorials and choose Transfer a memorial on an existing private memorial. You will need to select your files again.','bt-tile'));
        const link=el('a','Sign in','bt-button bt-primary');link.href='./?account=signin';
        row.append(back,button('Clear preview',welcome),link);screen.append(row);return;
      }
      const consent=tick('I checked this is the same person, have permission to use this content and want to add it to this private memorial.');
      screen.append(el('p','This will save to '+m.full_name+' without publishing. Keep the original copy. If you publish the Life Story later, its included memories may also become visible.','bt-tile'),consent.label);
      const report=status(screen), log=el('ul',null,'bt-notes');screen.append(log);
      const save=button('Save privately',async()=>{
        if(inFlight)return;
        if(!consent.input.checked){report.textContent='Check the permission box to continue.';return}
        busy(true);consent.input.disabled=true;
        const update=text=>{report.textContent=text;log.replaceChildren();
          for(const x of draft.items)log.append(el('li',x.name+' — '+(x.status||(x.galleryId?'Caption pending':'Pending'))))};
        update('Checking ownership and storage…');
        try{
          await writer.save(draft,update);
          touched=true;
          const added=draft.items.filter(x=>x.status==='Added').length;
          update('Transfer complete. Your memorial is still private.'+(added?' '+added+(added===1?' new media file added.':' new media files added.'):''));

          consent.label.hidden=true;row.replaceChildren(button('Return to My Memorials',exit,'bt-primary'));
        }catch(e){
          touched=true;
          if(writer.detailsDone){back.hidden=true;save.textContent='Retry remaining items'}
          const reason=e instanceof TypeError?'Connection interrupted. Check your gallery before retrying.':e.message;
          update((writer.detailsDone?'Story checked. Items already saved will stay in place. ':'')+reason);
          consent.input.disabled=false;
        }finally{busy(false);report.scrollIntoView({block:'nearest'})}
      },'bt-primary');
      row.append(save,back);screen.append(row);
    }
    welcome();
  }
  const standalone=document.getElementById('transfer-preview');
  if(standalone){
    mount(standalone);
    window.addEventListener('pagehide',()=>{standalone.querySelectorAll('img,video,audio').forEach(n=>URL.revokeObjectURL(n.src));standalone.replaceChildren()});
    window.addEventListener('pageshow',e=>{if(e.persisted)mount(standalone)});
  }
  window.BTDTransfer=Object.freeze({open(options){
    if(options.memorial.legacy_kind!=='memorial'||options.memorial.is_published!==false)return;
    const dialog=el('dialog',null,'bt-transfer');dialog.setAttribute('aria-label','Transfer a memorial');
    options.host.append(dialog);dialog.showModal();mount(dialog,options);
  }});
})();
