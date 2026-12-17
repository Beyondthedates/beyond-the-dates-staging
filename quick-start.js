/* Beyond the Dates · owner-only staging guide and an isolated, in-memory rehearsal. */
(() => {
  'use strict';
  const steps=['Name','Life story','Photos','Video','Voice','Review'];
  const types=['photo','video','audio'];
  const kinds={photo:'photo',video:'video',audio:'voice memory'};
  const extensions={
    video:{mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm'},
    audio:{mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',webm:'audio/webm'}
  };
  const accepts={
    photo:'image/jpeg,image/png,image/webp,image/heic,image/heif',
    video:'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm',
    audio:'audio/mp4,audio/mpeg,audio/wav,audio/aac,audio/webm,.m4a,.mp3,.wav,.aac,.webm'
  };
  const limit=50*1024*1024;
  const uuid=s=>typeof s==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(s);
  const node=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  };
  function button(label,fn,cls='',id=''){
    const b=node('button',label,cls);
    b.type='button';if(id)b.id=id;b.onclick=fn;return b;
  }
  const problem=message=>Object.assign(new Error(message),{friendly:true});
  const text=value=>String(value??'').trim();
  const sample={full_name:'',biography:'',legacy_kind:'living',is_published:false};
  const emptyCounts=()=>({photo:0,video:0,audio:0});
  const key=(user,id)=>'btd.quick.v1.'+user+'.'+id;
  function position(user,id){
    try{
      const n=Number(localStorage.getItem(key(user,id)));
      return Number.isInteger(n)&&n>0&&n<steps.length?n:0;
    }catch{return 0;}
  }
  async function preparePhoto(file){
    const url=URL.createObjectURL(file);
    try{
      const photo=new Image();photo.src=url;await photo.decode();
      if(!photo.naturalWidth||!photo.naturalHeight)throw Error();
      const ratio=Math.min(1,1600/Math.max(photo.naturalWidth,photo.naturalHeight));
      const canvas=node('canvas');
      canvas.width=Math.max(1,Math.round(photo.naturalWidth*ratio));
      canvas.height=Math.max(1,Math.round(photo.naturalHeight*ratio));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(photo,0,0,canvas.width,canvas.height);
      const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));
      if(!jpeg||jpeg.size>10485760)throw Error();
      return jpeg;
    }catch{throw problem('We couldn’t read that picture. Try a smaller JPEG or PNG photo.');}
    finally{URL.revokeObjectURL(url);}
  }
  function audioVideoType(file,kind){
    const map=extensions[kind],type=file.type.toLowerCase().split(';')[0];
    if(Object.values(map).includes(type))return type;
    const ext=(file.name||'').toLowerCase().split('.').pop();
    if(Object.hasOwn(map,ext) && (!type||type.startsWith(kind+'/')||type==='application/octet-stream'))return map[ext];
    throw problem(kind==='video'?'Choose an MP4, MOV or WebM video.':'Choose M4A, MP3, WAV, AAC or WebM audio.');
  }

  // This adapter alone has access to the signed-in client. Never take an owner or profile ID from the URL.
  function adapter({client,userId,baseUrl,apiKey,valid}){
    async function session(){
      const {data,error}=await client.auth.getSession();
      if(error||!valid()||data?.session?.user?.id!==userId)throw problem('Please sign in again before continuing.');
      return data.session;
    }
    async function profiles(){
      await session();
      const {data,error}=await client.from('memorials')
        .select('id,full_name,birth_date,death_date,biography,is_published,legacy_kind')
        .eq('owner_id',userId).order('created_at',{ascending:false});
      if(error||!Array.isArray(data)||!valid())throw problem('We couldn’t open your profiles. Please try again.');
      return data;
    }
    async function fresh(m){
      const found=(await profiles()).find(row=>row.id===m.id);
      if(!found||found.is_published!==m.is_published||found.legacy_kind!==m.legacy_kind||
        found.full_name!==m.full_name||text(found.biography)!==text(m.biography))
        throw problem('This profile changed. Close Quick Start and reopen it to see the latest version before you save.');
      return found;
    }
    async function rpc(name,args){
      await session();
      const {data,error}=await client.rpc(name,args);
      if(error||!valid())throw problem('We couldn’t confirm this save. Check My Memorials before trying again.');
      return data;
    }
    return {
      profiles,
      async create(name){
        const id=await rpc('create_my_living_legacy_v721',{p_full_name:name,p_birth_date:null});
        if(!uuid(id))throw problem('Creation wasn’t confirmed. Check My Memorials before starting again.');
        const row=(await profiles()).find(m=>m.id===id && m.legacy_kind==='living' && !m.is_published);
        if(!row)throw problem('Check My Memorials for your new Living Legacy before starting another one.');
        return row;
      },
      async write(m,field,value){
        const latest=await fresh(m);
        const ok=field==='full_name'
          ?await rpc('update_my_memorial',{p_memorial_id:m.id,p_full_name:value,p_birth_date:latest.birth_date||null,
            p_death_date:latest.legacy_kind==='living'?null:latest.death_date||null,p_biography:latest.biography??''})
          :await rpc('save_life_story',{p_memorial_id:m.id,p_biography:value});
        if(ok!==true)throw problem('Your change wasn’t confirmed. Check My Memorials before you try again.');
      },
      async upload(m,kind,file,mime){
        await fresh(m);
        const {data:space,error}=await client.rpc('get_my_gallery_storage',{p_memorial_id:m.id});
        if(error||space?.available_bytes==null||!Number.isFinite(Number(space.available_bytes)))throw problem('We couldn’t check your storage. Please try again.');
        if(file.size>Number(space.available_bytes))throw problem('There isn’t enough room for this file. Try a smaller file or check Storage & Upgrades.');
        const auth=await session();
        const route={photo:'gallery',video:'video',audio:'audio'}[kind];
        const r=await fetch(baseUrl+'/functions/v1/staging-'+route+'-upload',{
          method:'POST',headers:{Authorization:'Bearer '+auth.access_token,apikey:apiKey,'Content-Type':mime,'x-memorial-id':m.id},body:file
        });
        const result=await r.json().catch(()=>({}));
        if(!valid()||!r.ok||result.ok!==true||(kind!=='video'&&!uuid(result.gallery_id)))
          throw problem('Save not confirmed. Please check Photos, Videos & Voice before trying again.');
        return result.duplicate===true;
      }
    };
  }

  function open(config){
    const {host,userId,profileId,finish,practice}=config;
    if(!host?.isConnected||document.querySelector('dialog.qs-box'))return;
    const dialog=node('dialog',null,'qs-box');
    dialog.setAttribute('aria-labelledby','qs-question');
    const header=node('div',null,'qs-top');
    header.append(node('span','Beyond the Dates','qs-brand'),node('span',practice?'Practice only':'Quick Start','qs-type'));
    const inside=node('div',null,'qs-inside');
    dialog.append(header,inside);host.append(dialog);
    let disposed=false,busy=false,m=null,step=-1,counts=emptyCounts(),dirty=()=>false,clean=()=>{},msg,edited=false;
    let pending=null,recording=false;
    const valid=()=>!disposed&&dialog.isConnected&&(practice||config.isCurrent());
    const db=practice?null:adapter({...config,valid});
    const current=()=>valid() && dialog.open;
    const observer=new MutationObserver(()=>{if(!valid())dispose()});
    observer.observe(document.body,{childList:true,subtree:true});
    function remember(n){
      if(practice){practice.step=n;return;}
      if(!m?.id)return;
      try{if(n===0)localStorage.removeItem(key(userId,m.id));else localStorage.setItem(key(userId,m.id),String(n));}catch{}
    }
    function dispose(){
      if(disposed)return;
      disposed=true;observer.disconnect();clean();
      window.removeEventListener('pagehide',dispose);
      window.removeEventListener('beforeunload',protect);
      if(dialog.open)dialog.close();
      dialog.remove();
    }
    function protect(e){if(busy||dirty()){e.preventDefault();e.returnValue='';}}
    function leave(done=false){
      if(busy||(!done&&dirty()&&!confirm('Leave this step and discard the unsaved change? Earlier saves will stay.')))return;
      if(done)remember(0);
      dispose();finish?.({id:m?.id,done,edited});
    }
    dialog.oncancel=e=>{e.preventDefault();leave()};
    dialog.onclose=dispose;
    window.addEventListener('pagehide',dispose);
    window.addEventListener('beforeunload',protect);
    function say(value,error=false){
      msg.textContent=value;msg.className='qs-status'+(error?' qs-error':'');
      if(error)msg.scrollIntoView({block:'nearest'});
    }
    function page(title){
      clean();clean=()=>{};dirty=()=>false;pending=null;recording=false;
      inside.replaceChildren();
      const kicker=node('div',null,'qs-kicker');
      kicker.append(node('strong',step<0?'Quick Start':'Step '+(step+1)+' of 6 · '+steps[step]));
      if(step>=0 && m?.full_name)kicker.append(node('span',m.full_name));
      inside.append(kicker);
      if(step>=0){
        const bars=node('div',null,'qs-steps');bars.setAttribute('aria-hidden','true');
        steps.forEach((_,i)=>bars.append(node('span','',i<=step?'qs-filled':'')));inside.append(bars);
      }
      const h=node('h2',title);h.id='qs-question';h.tabIndex=-1;
      const body=node('div'),actions=node('div',null,'qs-actions'),bottom=node('div',null,'qs-bottom');
      msg=node('p','','qs-status');msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
      inside.append(h,body,msg,actions,bottom);
      if(step===0 && practice)body.append(node('p','Try a made-up name. Nothing is uploaded. Closing or refreshing this page clears your practice session.','qs-note'));
      if(m?.is_published)body.append(node('p','This memorial is published. Anything you save may be visible to visitors right away.','qs-alert'));
      if(!dialog.open)dialog.showModal();
      h.focus({preventScroll:true});dialog.scrollTop=0;
      return {body,actions,bottom};
    }
    async function run(label,job,done){
      if(busy||!current())return;
      busy=true;const lock=[...inside.querySelectorAll('button,input,textarea')].filter(e=>!e.disabled);
      lock.forEach(e=>e.disabled=true);say(label);
      try{
        const result=await job();
        if(current()){say('');done(result);}
      }catch(e){
        if(current())say(e?.friendly?e.message:'We couldn’t finish that step. Check your connection and try again.',true);
      }finally{lock.forEach(e=>e.disabled=false);busy=false;}
    }
    function example(body,heading,words){
      const block=node('div',null,'qs-example');block.append(node('strong',heading),node('p',words));body.append(block);
    }
    function help(body,label,lines){
      const d=node('details'),list=node('ol');d.append(node('summary',label),list);
      for(const line of lines)list.append(node('li',line));body.append(d);
    }
    function back(bottom){
      bottom.append(button('← Back',()=>{
        if(!busy&&(!dirty()||confirm('Go back without saving the change on this step?')))show(step-1);
      },'qs-link','qs-back'));
    }
    function comeBack(bottom,action){
      bottom.append(button(practice?'Pause practice':'Save and exit',action,'qs-link','qs-pause'));
    }
    function start(row){
      m={...row};const n=practice?practice.step:position(userId,m.id);
      if(n&&m.full_name){
        const {body,actions}=page('Welcome back');
        body.append(node('p','Continue setting up '+m.full_name+' at the '+steps[n].toLowerCase()+' step. You can review earlier steps at any time.'));
        actions.append(button('Continue to '+steps[n],()=>show(n),'','qs-resume'),
          button('Review from the beginning',()=>show(0),'qs-plain'),button('Close',()=>leave(),'qs-link'));
      }else show(0);
    }
    function choose(){
      const {body,actions}=page('Whose story are we telling?');
      actions.append(button('Close',()=>leave(),'qs-link'));
      run('Opening your profiles…',db.profiles,rows=>{
        if(profileId){
          const chosen=rows.find(r=>r.id===profileId);
          if(!chosen){say('This profile is no longer available. Please reopen My Memorials.',true);return;}
          start(chosen);return;
        }
        body.append(node('p','Choose one profile. We’ll help you add a story, pictures, a video and a voice memory. You can skip any of the memories.'));
        for(const row of rows){
          const b=button(row.full_name,()=>start(row),'qs-pick');
          const n=position(userId,row.id);
          b.append(node('small',(row.is_published?'Published memorial':row.legacy_kind==='living'?'Private Living Legacy':'Private memorial')+
            (n?' · Resume step '+(n+1):'')));
          body.append(b);
        }
        if(!rows.some(r=>r.legacy_kind==='living'))
          body.append(button('Start my own Living Legacy',()=>start(sample),'qs-pick','qs-new'));
        if(!rows.length)body.append(node('p','Setting up a keepsake for a loved one? Tap or scan it and use your activation code first. Then open Quick Start here.','qs-note'));
        body.append(node('p','Staging only. Use made-up details and sample files.','qs-note'));
      });
    }
    function show(n){
      step=n;remember(n);
      if(n<2)words(n===0);else if(n<5)media(types[n-2]);else review();
    }
    function words(name){
      const mine=m.legacy_kind==='living',creating=!practice&&!m.id;
      const field=name?'full_name':'biography';
      const {body,actions,bottom}=page(name?(mine?'What’s your name?':'Whose life are you remembering?'):(mine?'Tell a little of your story':'What do you remember most?'));
      if(practice&&name){
        const other=button(mine?'I’m remembering a loved one':'I’m telling my own story',()=>{
          m.full_name=input.value;m.legacy_kind=mine?'memorial':'living';show(0);
        },'qs-link');
        body.append(other);
      }
      if(name)body.append(node('p',mine?'Use the name your family knows you by.':'Enter the name you’d like to see on the memorial.'));
      else{
        body.append(node('p','A sentence or two is a wonderful start. Think of a place, a person or an ordinary day you loved.'));
        example(body,'An example',mine?
          '“Some of my favorite days are spent right here on the front porch with my grandson. He pulls up a chair and says, ‘Tell me that one again.’”':
          '“Granddaddy always saved me a seat on the front porch. I can still hear him laughing before he got to the end of a story.”');
      }
      const label=node('label',name?'Full name':mine?'Your story':'Their story'),input=node(name?'input':'textarea');
      input.id='qs-text';label.htmlFor=input.id;input.value=m[field]||'';input.maxLength=name?200:100000;
      if(name){input.type='text';input.autocomplete='off';input.placeholder='For example, Sam Williams';}
      else{input.rows=4;input.placeholder=mine?'I remember…':'One thing I’ll always remember…';}
      body.append(label,input);
      if(name&&!practice)body.append(node('p','Staging only. Please use fictional information.','qs-note'));
      if(!name)help(body,'Can I speak instead of typing?',[
        'Tap the story box to open your keyboard.','If your keyboard has a microphone, tap it and speak slowly.','Check the words before you save. You can also skip ahead and record your actual voice in step 5.'
      ]);
      const agree=node('input');agree.type='checkbox';
      if(creating){
        const l=node('label',null,'qs-consent');l.append(agree,node('span','I understand this creates a private test profile. Nothing will be ordered, charged or published.'));body.append(l);
      }
      dirty=()=>text(input.value)!==text(m[field]);
      const save=pause=>{
        const value=text(input.value);
        if(name&&!value){say('Please enter a name before continuing.',true);input.focus();return;}
        if(creating&&!agree.checked){say('Please confirm the private test profile before you start.',true);agree.focus();return;}
        if(!name&&!value&&text(m[field])){say('To keep your existing story, choose “Keep current story” below. Use Life Story in the dashboard to remove it.',true);return;}
        const advance=()=>{
          if(practice)Object.assign(practice.profile,m);
          if(pause){remember(name?1:step);dispose();finish?.({id:m.id,edited,done:false});}
          else show(step+1);
        };
        if(!dirty()&&!creating){advance();return;}
        run('Saving…',async()=>{
          if(creating)return db.create(value);
          if(!practice)await db.write(m,field,value);
          return {...m,[field]:value};
        },row=>{m=row;edited=true;advance();});
      };
      actions.append(button(practice?'Continue →':'Save and continue →',()=>save(false),'','qs-next'));
      if(!name)actions.append(button(text(m.biography)?'Keep current story':'Skip for now',()=>{
        if(!dirty()||confirm('Continue without saving these edits?'))show(2);
      },'qs-plain','qs-skip'));
      if(name)bottom.append(button('Close',()=>leave(),'qs-link','qs-close'));
      else back(bottom);
      if(!creating)comeBack(bottom,()=>save(true));
    }
    function media(kind){
      const voice=kind==='audio',photo=kind==='photo',label=kinds[kind];
      const {body,actions,bottom}=page(voice?'Leave a voice memory':photo?'Would you like to add a photo?':'Would you like to add a video?');
      const chooseText=voice?'Choose a recording':photo?'Choose a photo':'Choose a video';
      body.append(node('p',voice?'Record a few words now or choose a recording you already have.':photo?
        'Pick one favorite picture for the gallery. You’ll see it here before you save.':'Choose a short clip from your phone or computer. You can watch it here first.'));
      if(voice)example(body,'Something you might say',m.legacy_kind==='living'?
        '“I want you to know how proud I am of you. I love you, and I always will.”':'“I wish you could have heard the way he told this story…”');
      help(body,voice?'Show me how to record':photo?'Show me how to add a photo':'Show me how to add a video',voice?[
        'Sit somewhere quiet and tap Start recording. If your phone asks to use the microphone, choose Allow.',
        'Speak as if your family were sitting beside you. Tap Stop recording when you finish.',
        'Press Play to listen. Choose Try again for a new take, or save it when it sounds right.',
        'If the microphone doesn’t work, record in Voice Memos, save it to Files and tap Choose a recording.'
      ]:[
        'Tap '+chooseText+'.',
        'On a phone, choose Photo Library, Photos or Files. On a computer, open the folder where you keep your '+(photo?'pictures.':'videos.'),
        'Tap one '+label+' and choose Add, Open or Done if asked.',
        'Check the preview. Tap '+(practice?'Use in practice':'Save '+label)+' when you’re ready. You can add another one afterward.'
      ]);
      const note=node('p',voice?'Up to 10 minutes here. Existing recordings can be up to 50 MB.':photo?
        'One photo at a time, up to 50 MB.':'MP4, MOV or WebM, up to 50 MB.','qs-note');
      const count=node('p','','qs-count');
      function tally(){count.textContent=counts[kind]?'Added during this visit — '+counts[kind]:'';count.hidden=!counts[kind];}
      tally();body.append(note,count);
      const chooseArea=node('div',null,'qs-actions');
      const file=node('input');file.type='file';file.accept=accepts[kind];file.hidden=true;file.id='qs-file';
      const chooseButton=button(chooseText,()=>file.click(),voice?'qs-plain':'qs-gold','qs-choose');
      chooseArea.append(file,chooseButton);
      const player=node(photo?'img':voice?'audio':'video');player.hidden=true;
      if(photo)player.alt='Selected photo preview';
      else{player.controls=true;player.playsInline=true;player.preload='metadata';player.setAttribute('aria-label','Preview '+label);}
      const pendingArea=node('div',null,'qs-actions');pendingArea.hidden=true;
      body.append(chooseArea,player,pendingArea);
      let url='',stream=null,rec=null,timer=null,clock=null,live=true;
      const active=()=>live&&current();
      function resetPlayer(){
        if(!photo)player.pause();
        player.removeAttribute('src');player.hidden=true;
        if(!photo)player.load();
        if(url)URL.revokeObjectURL(url);
        url='';pending=null;
      }
      function stopMic(){
        clearTimeout(timer);clearInterval(clock);
        if(rec){rec.ondataavailable=rec.onstop=rec.onerror=null;if(rec.state==='recording')try{rec.stop()}catch{}}
        stream?.getTracks().forEach(t=>t.stop());rec=stream=null;recording=false;
      }
      clean=()=>{live=false;stopMic();resetPlayer();};
      dirty=()=>Boolean(recording||pending);
      const next=button(counts[kind]?'Continue →':'Skip for now',()=>show(step+1),'qs-plain','qs-skip');
      actions.append(next);back(bottom);
      comeBack(bottom,()=>leave());
      function toggle(holding){
        chooseArea.hidden=holding;pendingArea.hidden=!holding;actions.hidden=holding;bottom.hidden=holding;
      }
      const timerText=node('p','','qs-recording');timerText.hidden=true;body.append(timerText);
      const stop=button('Stop recording',()=>{if(rec?.state==='recording'){stop.disabled=true;rec.stop();}},'qs-stop','qs-stop');
      stop.hidden=true;body.append(stop);
      const reset=()=>{
        stopMic();resetPlayer();toggle(false);timerText.hidden=stop.hidden=true;chooseButton.disabled=false;startButton.disabled=false;
        next.textContent=counts[kind]?'Continue →':'Skip for now';tally();say('');
      };
      const saveButton=button(practice?'Use in practice':'Save '+label,()=>{
        if(!pending||busy||recording)return;
        const chosen=pending;
        run(practice?'Adding to practice…':'Saving your '+label+'… Keep this page open.',async()=>{
          if(!practice)return db.upload(m,kind,chosen.blob,chosen.mime);
          return false;
        },duplicate=>{
          if(!duplicate){counts[kind]++;edited=true;}
          reset();
          say(duplicate?'Already in your gallery. No second copy was added.':practice?'Added for practice. Nothing was uploaded.':'Saved to Photos, Videos & Voice. You can add another or continue.');
          next.textContent='Continue →';next.focus({preventScroll:true});msg.scrollIntoView({block:'nearest'});
        });
      },'','qs-save-file');
      const redo=button(voice?'Try again':photo?'Choose a different photo':'Choose a different video',()=>{reset();(voice?startButton:chooseButton).focus();},'qs-plain','qs-redo');
      pendingArea.append(saveButton,redo);
      function preview(blob,mime){
        if(!active())return;
        if(!blob?.size||blob.size>limit)throw problem('That file is empty or too large. Choose one up to 50 MB.');
        resetPlayer();pending={blob,mime};url=URL.createObjectURL(blob);
        player.onerror=()=>{if(active()&&pending)say('This device can’t play the preview. Try another file if you’d like to check it first.',true);};
        player.src=url;player.hidden=false;toggle(true);
        say(voice?'Tap Play to listen before saving.':photo?'Is this the picture you want?':'Tap Play to check your video.');
        player.scrollIntoView({block:'nearest'});
      }
      file.onchange=()=>{
        const f=file.files?.[0];file.value='';
        if(!f||busy||recording||pending)return;
        run('Preparing your '+label+'…',async()=>{
          if(!f.size||f.size>limit)throw problem('Choose a nonempty file up to 50 MB.');
          if(photo)return [await preparePhoto(f),'image/jpeg'];
          return [f,audioVideoType(f,kind)];
        },data=>preview(...data));
      };
      function microphoneError(reason){
        if(!active())return;
        reset();say(reason||'We couldn’t use the microphone. Allow microphone access in your browser or choose a recording instead.',true);
      }
      const startButton=button('Start recording',async()=>{
        if(busy||recording||pending||!active())return;
        recording=true;startButton.disabled=true;chooseButton.disabled=true;
        say('Allow the microphone if asked. Wait for the recording timer before speaking.');
        try{
          const chosen=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>window.MediaRecorder?.isTypeSupported?.(t));
          if(!chosen||!navigator.mediaDevices?.getUserMedia){microphoneError('This browser can’t record here. Choose an existing recording instead.');return;}
          const mic=await navigator.mediaDevices.getUserMedia({audio:true});
          if(!active()){mic.getTracks().forEach(t=>t.stop());return;}
          stream=mic;
          const recorder=new MediaRecorder(stream,{mimeType:chosen});rec=recorder;
          let bytes=0;const pieces=[];
          recorder.ondataavailable=e=>{
            if(!active()||rec!==recorder||!e.data.size)return;
            bytes+=e.data.size;
            if(bytes>limit){microphoneError('This recording is too large. Please try a shorter one.');return;}
            pieces.push(e.data);
          };
          recorder.onerror=()=>microphoneError('Recording stopped unexpectedly. Please try again.');
          recorder.onstop=()=>{
            if(!active()||rec!==recorder)return;
            const type=recorder.mimeType||chosen;
            stopMic();timerText.hidden=stop.hidden=true;
            try{preview(new Blob(pieces,{type}),type.split(';')[0]);}
            catch{microphoneError('We didn’t get a recording. Please try again.');}
          };
          recorder.start(1000);
          chooseArea.hidden=actions.hidden=bottom.hidden=true;timerText.hidden=stop.hidden=stop.disabled=false;
          const started=Date.now();
          const tick=()=>{const s=Math.floor((Date.now()-started)/1000);timerText.textContent='● Recording  '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
          tick();clock=setInterval(tick,500);timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();},600000);
          say('You’re recording now. Tap Stop recording when you’re done.');
          stop.focus();
        }catch{microphoneError();}
      },'qs-gold','qs-record');
      if(voice)chooseArea.prepend(startButton);
    }
    function review(){
      const {body,actions,bottom}=page('Look what you’ve started');
      back(bottom);
      body.append(node('p',practice?'Here’s your practice summary. Closing or refreshing this page clears it.':
        'Your saved details are in My Memorials. You can come back to edit them at any time.'));
      const labels=['Name','Life story','Photos','Videos','Voice memories'];
      const story=text(m.biography);
      const summaries=[m.full_name,story.length>210?story.slice(0,207)+'…':story||'You can add a story later.',
        ...types.map(t=>counts[t]?counts[t]+' added this visit':'None added this visit')];
      labels.forEach((title,i)=>{
        const row=node('div',null,'qs-review'),line=node('div');
        line.append(node('strong',title),node('span',summaries[i]));
        const change=button(i<2?'Edit':'Add',()=>show(i),'qs-link');
        change.setAttribute('aria-label',change.textContent+' '+title.toLowerCase());row.append(line,change);body.append(row);
      });
      if(!practice)body.append(node('p',m.is_published?'Your existing visitor settings still apply.':
        'Your profile is still private. Finishing this guide won’t publish it.','qs-note'));
      actions.append(button(practice?'Finish practice':'Finish and view My Memorials',()=>leave(true),'','qs-finish'));
    }
    if(practice){counts=practice.counts;start(practice.profile);}
    else choose();
  }
  const launcher=document.querySelector('body.qs-practice #practice-open');
  if(launcher){
    let practice;
    const reset=()=>{practice={profile:{...sample},step:0,counts:emptyCounts()};};
    reset();
    launcher.onclick=()=>open({host:document.body,practice,finish:({done})=>{
      launcher.textContent=done?'Try again':'Continue practice';
      document.getElementById('practice-info').textContent=done?
        'Practice complete. Nothing was uploaded or published. Sign in to the staging Family Dashboard to try saving a test profile.':
        'Practice paused. You can continue here until you close or refresh this page.';
      if(done)reset();
    }});
    launcher.click();
  }else window.BTDQuickStart=Object.freeze({open,position});
})();

// V94.1 / V95–V100: load an additive staging homepage and dashboard adapter; practice stays isolated.
if (!document.body.classList.contains('qs-practice') && /\/(?:index\.html)?$/.test(location.pathname)) {
 const legacyAdapter=document.createElement('script');legacyAdapter.src='./legacy-links.js?v=1002';document.head.append(legacyAdapter);
}
