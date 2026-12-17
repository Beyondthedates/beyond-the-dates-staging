// In the local, isolated WebKit regression harness. These are fictional records.
await run('Quick Start practice',async()=>{
  await go('quick-start.html');
  const box=()=>el('.qs-box'),checkSize=()=>check(box().scrollWidth<=box().clientWidth+1,'practice fits screen');
  check(!!el('dialog[open] #qs-text')&&!win.supabase,'practice needs no sign-in');
  checkSize();
  await click(el('#qs-next'));check(text('.qs-status').includes('name'),'empty name');
  set('#qs-text','Sam <script>');await click(el('#qs-next'));
  check(text('.qs-example').includes('front porch')&&el('textarea').value==='','no prefilled story');
  await click(el('#qs-skip'));await click(el('#qs-back'));set('#qs-text','Test porch story');
  await click(el('#qs-next'));checkSize();
  await click(el('.qs-box summary'));check(text('.qs-box details').includes('Photo Library'),'photo assistance');
  await click(el('#qs-skip'));await click(el('.qs-box summary'));check(text('.qs-box details').includes('video'),'video assistance');
  await click(el('#qs-skip'));await click(el('.qs-box summary'));check(text('.qs-box details').includes('microphone'),'recording assistance');
  await click(el('#qs-pause'));check(!box(),'pause');await click(el('#practice-open'));await click(el('#qs-resume'));
  check(!!el('#qs-record'),'resume practice');
  await click(el('#qs-skip'));checkSize();
  check(text('.qs-box').includes('Test porch story')&&text('.qs-box').includes('Sam <script>')&&!el('.qs-box script'),'review uses safe text');
  await click(el('#qs-finish'));check(!box()&&text('#practice-info').includes('Nothing was uploaded'),'practice ends locally');
});
await run('Quick Start dashboard',async()=>{
  await go('?account=dashboard&quickStart=1','out');check(!el('.qs-box')&&!el('#qs-launch'),'signed out');
  win.localStorage.removeItem('btd.quick.v1.11111111-1111-4111-a111-111111111111.22222222-2222-4222-a222-222222222222');
  await go('?account=dashboard&quickStart=1','in');
  const mid='22222222-2222-4222-a222-222222222222';
  const noOverflow=()=>check(el('dialog.qs-box').scrollWidth<=el('dialog.qs-box').clientWidth+1,'guided step fits');
  await wait(()=>el('.qs-pick'));await click(el('.qs-pick'));
  check(el('#qs-text').value==='Avery Example'&&!!el('.qs-alert'),'name preloaded and published warning');
  noOverflow();set('#qs-text','Avery Example II');await click(el('#qs-next'));
  check(text('.qs-kicker').includes('Avery Example II'),'name saved without changing dates or biography');
  check(el('#qs-text').value.length>100,'existing biography');
  win.rejectOnce=true;set('#qs-text','Fictional retry test');await click(el('#qs-next'));
  check(!!el('.qs-error')&&el('#qs-text').value==='Fictional retry test','server failure preserves text');
  await click(el('#qs-next'));check(!!el('#qs-file'),'story confirmed');noOverflow();
  await click(el('#qs-pause'));await wait(()=>el('[data-quick-start]'));
  check(text('[data-quick-start]')==='Continue Quick Start','private progress');
  check(!JSON.stringify(win.localStorage).includes('Fictional retry test'),'no local private text');
  await click(el('[data-quick-start]'));await click(el('#qs-resume'));
  const uploads=[],orig=win.fetch.bind(win);
  win.fetch=async (path,opts)=>{
    if(!String(path).includes('/functions/v1/staging-'))return orig(path,opts);
    uploads.push([String(path).split('/').pop(),opts.headers['x-memorial-id'],opts.headers['Content-Type'],opts.body.size]);
    return new win.Response(JSON.stringify({ok:true,duplicate:false,gallery_id:mid}));
  };
  async function selectFile(path,mime){
    const file=new win.File([await (await fetch('/fixtures/'+path)).blob()],path,{type:mime});
    const dt=new win.DataTransfer();dt.items.add(file);
    el('#qs-file').files=dt.files;el('#qs-file').dispatchEvent(new win.Event('change'));await pause(50);
  }
  await selectFile('3.wav','audio/wav');check(!!el('.qs-error')&&!uploads.length,'unreadable photo rejected');
  await selectFile('0.jpg','image/jpeg');await wait(()=>!el('.qs-box img').hidden && el('.qs-box img').naturalWidth>0);
  check(!uploads.length&&el('.qs-box img').naturalWidth>0,'preview before photo upload');await click(el('#qs-save-file'));
  check(uploads.length===1&&uploads[0][0]==='staging-gallery-upload','gallery save');
  await click(el('#qs-skip'));await selectFile('2.mp4','video/mp4');
  check(uploads.length===1&&!el('.qs-box video').hidden,'video preview');await click(el('#qs-save-file'));
  check(uploads[1][0]==='staging-video-upload','video save');await click(el('#qs-skip'));
  await selectFile('3.wav','audio/wav');
  check(!el('.qs-box audio').hidden&&uploads.length===2,'voice preview');await click(el('#qs-redo'));
  const voice=await (await fetch('/fixtures/3.wav')).blob();
  let released=0,deny=true;
  Object.defineProperty(win.navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
    if(deny)throw Error('Permission denied');return {getTracks:()=>[{stop:()=>released++}]}
  }}});
  win.MediaRecorder=class{
    static isTypeSupported(){return true}
    start(){this.state='recording'}
    stop(){this.state='inactive';this.ondataavailable?.({data:voice});this.onstop?.()}
  };
  await click(el('#qs-record'));check(!!el('.qs-error')&&!el('#qs-choose').disabled,'microphone fallback');
  deny=false;await click(el('#qs-record'));check(!el('#qs-stop').hidden,'record in progress');
  await click(el('#qs-stop'));check(released===1&&!el('.qs-box audio').hidden,'release before save');
  await click(el('#qs-redo'));check(el('.qs-box audio').hidden,'new take');
  await click(el('#qs-record'));await click(el('#qs-stop'));await click(el('#qs-save-file'));
  check(uploads.length===3&&uploads[2][0]==='staging-audio-upload'&&uploads.every(u=>u[1]===mid&&u[3]>0),'one profile, three uploads');
  await click(el('#qs-skip'));check(all('.qs-review').length===5&&text('.qs-box').includes('1 added this visit'),'summary');
  noOverflow();await click(el('#qs-finish'));await wait(()=>el('[data-quick-start]'));
  check(text('[data-quick-start]')==='Quick Start'&& !win.requests.some(([name])=>/publish|charge|payment/.test(name)),'no publication or billing');
  await click(el('[data-quick-start]'));await click(el('#qs-next'));await click(el('#qs-skip'));
  await click(el('#qs-skip'));await click(el('#qs-skip'));await click(el('#qs-record'));
  win.signOff();await wait(()=>released===3 && frame.contentWindow.location.search.includes('account=signin') && frame.contentDocument.readyState==='complete');check(!el('.qs-box'),'microphone closes on sign-out');
});

await run('Quick Start private Living Legacy',async()=>{
  await go('?account=dashboard','in');
  check(el('#qs-launch').getBoundingClientRect().bottom<win.innerHeight,'visible from Home');
  await click(el('#qs-launch'));await wait(()=>el('#qs-new'));await click(el('#qs-new'));
  set('#qs-text','Sam Williams');await click(el('#qs-next'));
  check(!!el('.qs-error')&&!win.requests.some(([name])=>name==='create_my_living_legacy_v721'),'requires confirmation');
  await click(el('.qs-consent input'));await click(el('#qs-next'));
  check(text('.qs-example').includes('front porch')&&!el('.qs-alert'),'created private Living Legacy');
  set('#qs-text','A day on the porch.');await click(el('#qs-pause'));
  await wait(()=>el('[data-quick-start]'));await click(el('[data-quick-start]'));await click(el('#qs-resume'));
  check(el('textarea').value==='A day on the porch.','story saved on exit');
  await click(el('#qs-skip'));await click(el('#qs-skip'));await click(el('#qs-skip'));await click(el('#qs-skip'));
  check(text('.qs-box').includes('still private'),'review explains privacy');
  await click(el('#qs-finish'));check(!win.requests.some(([name])=>/publish|charge|payment/.test(name)),'new profile stays private');
});
