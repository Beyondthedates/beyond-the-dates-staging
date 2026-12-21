// Run from engine.js against the unmodified preview, using local fixture media.
await run('V116 temporary memorial', async () => {
  await go('');
  const links = all('a[href="./free-preview.html"]');
  check(links.length >= 2 && !!el('.hero a[href="./free-preview.html"]') &&
    !!el('#sample') && !!el('#demo'), 'preview and existing examples reachable');
  await go('free-preview.html');
  const r = el('#session').shadowRoot;
  const q = s => r.querySelector(s), qa = s => Array.from(r.querySelectorAll(s));
  const policy = el('meta[http-equiv="Content-Security-Policy"]').content;
  check(policy.includes("connect-src 'none'") && policy.includes("form-action 'none'") &&
    policy.includes('media-src blob:') && all('script').length === 1 && !win.supabase, 'no account, API or form paths');
  const snapshot = () => JSON.stringify([win.localStorage,win.sessionStorage,win.history.state,doc.cookie,win.location.href]);
  const before = snapshot();
  const created = new Set(), released = new Set();
  const make = win.URL.createObjectURL.bind(win.URL), drop = win.URL.revokeObjectURL.bind(win.URL);
  win.URL.createObjectURL = blob => { const id = make(blob); created.add(id); return id; };
  win.URL.revokeObjectURL = id => { released.add(id); drop(id); };
  const errorsInPage = [];
  win.addEventListener('error',e=>errorsInPage.push(e.message));
  win.addEventListener('unhandledrejection',e=>errorsInPage.push(String(e.reason)));
  const audio = await (await fetch('/fixtures/3.wav')).blob();
  let stopCount=0, permission='denied', delayed;
  const stream=()=>({getTracks:()=>[{stop:()=>stopCount++}]});
  Object.defineProperty(win.navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
    if(permission==='denied') throw Error('fixture denied');
    if(permission==='later') return new Promise(resolve=>delayed=resolve);
    return stream();
  }}});
  win.MediaRecorder=class {
    start(){this.state='recording'}
    stop(){this.state='inactive';this.ondataavailable?.({data:audio});this.onstop?.()}
  };
  let next;
  const nativeClick = win.HTMLInputElement.prototype.click;
  win.HTMLInputElement.prototype.click = function(){
    if (this.type !== 'file') return nativeClick.call(this);
    check(!this.multiple && this.isConnected && this.hidden && !this.name, 'single connected temporary picker');
    const dt=new win.DataTransfer();dt.items.add(next);
    this.files=dt.files;this.dispatchEvent(new win.Event('change'));
    check(!this.files.length,'temporary file picker cleared');
  };
  async function choose(kind,path,mime,blob) {
    next=new win.File([blob || await (await fetch('/fixtures/'+path)).blob()],path,{type:mime});
    await click(q('[data-choose='+kind+']'));
    await wait(()=>!q('#view').disabled);
  }
  const setValue = (input,v) => {
    input.value=v;
    input.dispatchEvent(new win.Event('input',{bubbles:true}));
  };
  const fill=(s,v)=>setValue(q(s),v);
  const start = async () => {
    await wait(()=>!el('#begin').disabled);
    await click(el('#begin'));
    await wait(()=>q('#person'));
  };
  check(!q('#editor') && text('#welcome').includes('Nothing you enter') && !!el('.notice'),'disclosure precedes entry');
  await start();
  check(q('.locked button').disabled && qa('#events>div').length===3 && !q('form,a,[download]'),'locked tree and three events');
  await click(q('#view'));
  check(q('#visitor').hidden && q('#error').textContent.includes('name'),'name required');
  const unique='Fictional Pine Meadow 116';
  const literal='<b>A memory & a story</b>';
  fill('#person',unique);fill('#story',literal);fill('#birth','1958-05-06');fill('#death','1948-06-01');
  await click(q('#view'));
  check(q('#visitor').hidden && q('#error').textContent.includes('dates'),'invalid dates blocked');
  fill('#death','2024-04-14');
  const events=qa('#events input');
  setValue(events[0],'1995');await click(q('#view'));
  check(q('#visitor').hidden && q('#timeline-section').open,'partial timeline prevented');
  const longEvent='They married in the little chapel near the river and celebrated 49 years together with friends and family.';
  ['1967',longEvent,'1953','Born','2017','Family reunion'].forEach((v,i)=>setValue(events[i],v));
  await choose('photo','3.wav','audio/wav');
  check(!q('#photo img') && !!q('#photo-status').textContent,'wrong file type rejected');
  await choose('photo','broken.jpg','image/jpeg',audio);
  check(!q('#photo img') && !!q('#photo-status').textContent,'bad image rejected');
  await choose('photo','0.jpg','application/octet-stream');
  check(!!q('#photo img') && !!q('#portrait img'), 'generic image MIME recovers recognized extension');
  await click(q('[data-remove=photo]'));
  await choose('photo','0.jpg','');
  check(!!q('#photo img'), 'blank image MIME recovers recognized extension');
  await click(q('[data-remove=photo]'));
  await choose('photo','0.jpg','image/jpeg');
  check(q('#photo img')?.naturalWidth===180 && !!q('#portrait img') && q('[data-choose=photo]').hidden,'one portrait');
  await click(q('[data-remove=photo]'));
  check(!q('#portrait img') && created.size===released.size,'removal releases photo and failures');
  await choose('photo','1.jpg','image/jpeg');
  q('#voice-section').open=true;
  await click(q('#record'));
  check(q('#voice-status').textContent.includes('unavailable') && !q('[data-choose=voice]').disabled,'denial fallback');
  permission='granted';
  await click(q('#record'));
  check(!q('#stop').hidden && q('#view').disabled,'recording cannot continue into preview');
  await click(q('#stop'));
  await wait(()=>!q('#view').disabled);
  check(stopCount===1 && !!q('#voice audio') && q('#record').hidden,'one recorded voice, microphone released '+q('#voice-status').textContent);
  await click(q('[data-remove=voice]'));
  await choose('voice','long.wav','audio/wav');
  check(!q('#voice audio') && q('#voice-status').textContent.includes('60 seconds'),'long clip rejected');
  await choose('voice','3.wav','audio/wav');
  q('#video-section').open=true;
  await choose('video','clip.webm','application/octet-stream');
  check(!!q('#video video'), 'generic video MIME recovers recognized extension');
  await click(q('[data-remove=video]'));
  await choose('video','clip.webm','');
  check(!!q('#video video'), 'blank video MIME recovers recognized extension');
  await click(q('[data-remove=video]'));
  await choose('video','clip.webm','video/webm');
  check(!!q('#video video') && q('[data-choose=video]').hidden,'one video '+q('#video-status').textContent);
  check(!q('video[controls],audio[controls]') && qa('.playback').length===2,'only inline playback');
  width('editor with all fields');
  await click(q('#view'));
  check(!q('#visitor').hidden && q('#display-name').textContent===unique && q('#years').textContent.includes('1958'),'visitor cover');
  check(q('#memories p').textContent===literal && !q('#memories p b'),'story rendered as plain text');
  check(qa('li b').map(n=>n.textContent).join() === '1953,1967,2017','timeline chronological');
  const lineCount=element=>{
    const range=doc.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  };
  const descriptions=qa('li span');
  check(descriptions[1].textContent===longEvent && lineCount(descriptions[1])>1,'long timeline memory wraps intact');
  check(qa('li b').every(year=>lineCount(year)===1),'each timeline year stays on one line');
  check(descriptions.every(n=>Math.abs(n.getBoundingClientRect().left-descriptions[0].getBoundingClientRect().left)<1),
    'short and long timeline memories align');
  check(qa('nav button').length===5 && qa('#memories video,#memories audio,#memories img').length===3,'all media and shortcuts');
  await click(q('nav button'));
  check(r.activeElement===q('#memories h2'),'accessible navigation without URL state');
  check(q('.options').textContent.includes('500 MB') && q('.options').textContent.includes('12 months'),'package details');
  check(!q('a,form,[download],iframe') && !doc.documentElement.outerHTML.includes(unique) &&
    !doc.documentElement.outerHTML.includes('blob:http') && !q('input[name]'),'no links, exports or serialized preview');
  check(!win.dispatchEvent(new win.KeyboardEvent('keydown',{key:'s',ctrlKey:true,cancelable:true})),'browser shortcut guard');
  check(qa('img,video,audio').every(m=>m.src.startsWith('blob:')),'user files use temporary URLs');
  check(win.performance.getEntriesByType('resource').every(e=>e.name===win.location.href||/^(blob:|data:)/.test(e.name)||/\/(free-preview\.(css|js)|family-mark\.webp|memorial-landscape\.jpg)(\?|$)/.test(e.name)), 'only static assets and local media '+win.performance.getEntriesByType('resource').map(e=>e.name).join(' '));
  width('full visitor');
  for (const kind of ['voice','video']) {
    const player=q('#'+kind+' .playback'), media=q('#'+kind+' audio,#'+kind+' video');
    const pos=player.querySelector('input');
    media.muted=true; // Programmatic clicks have no user gesture in automated browsers.
    setValue(pos,'0.25');
    await wait(()=>Math.abs(media.currentTime-.25)<.05);
    check(media.currentTime>0,kind+' local seek');
    await click(player.querySelector('button'));
    await wait(()=>!media.paused || media.ended || player.textContent.includes('Cannot play')).catch(()=>{
      throw Error([kind,media.currentTime,media.readyState,media.error?.message,player.textContent].join(' | '));
    });
    check(!media.paused || media.ended,kind+' inline playback');
    if (!media.paused) await click(player.querySelector('button'));
  }
  win.confirm=()=>false;
  await click(q('#options'));
  check(!!q('#memories video') && !q('#visitor').hidden,'exit cancellation preserves open session');
  await click(q('#edit'));
  check(q('#story').value===literal && !!q('#editor video') && !!q('#editor audio'),'edit during this visit');
  fill('#person','W'.repeat(100));
  fill('#story','B'.repeat(2000));
  await click(q('#view'));
  width('long unbroken input');
  check(snapshot()===before,'URL, history, cookies and storage unchanged');
  win.confirm=()=>true;
  await click(q('#clear'));
  check(!q('#editor') && !el('#welcome').hidden && created.size===released.size,'clear drops every object URL');
  await start();
  check(!q('#person').value && !q('#story').value && !q('img,video,audio'),'fresh preview has no prior entries');
  q('#voice-section').open=true;
  await click(q('#record'));
  win.dispatchEvent(new win.Event('pagehide'));
  check(stopCount===2 && !q('#editor') && !el('#welcome').hidden,'leaving while recording releases microphone');
  await start();
  permission='later';
  q('#voice-section').open=true;
  await click(q('#record'));await click(q('#clear'));await start();
  delayed(stream());await pause();
  check(stopCount===3 && !q('audio') && !q('#view').disabled,'late recording permission discarded');
  fill('#person',unique);
  win.dispatchEvent(new win.PageTransitionEvent('pageshow',{persisted:true}));
  check(!q('#editor') && !el('#welcome').hidden,'history restoration clears session');
  await start();fill('#person',unique);await click(q('#view'));
  const reloaded = new Promise(ok=>frame.onload=ok);
  win.location.reload();await reloaded;
  win=frame.contentWindow;doc=frame.contentDocument;
  check(!el('#welcome').hidden && !el('#session').shadowRoot.querySelector('#person'),'reload clears visitor and builder');
  check(snapshot()===before && !errorsInPage.length,'no persistence or page errors '+errorsInPage.join(', '));
});
