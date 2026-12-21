// Only loaded by the local test harness. All files are fictional.
{
 const asset=async name=>new win.File([await (await fetch('/fixtures/'+name)).blob()],name);
 const upload=async(...files)=>{
   const input=el('.bt-transfer input[type=file]'), dt=new win.DataTransfer();
   files.forEach(f=>dt.items.add(f));input.files=dt.files;input.dispatchEvent(new win.Event('change'));
   await wait(()=>el('.bt-transfer textarea'));
 };
 const action=name=>all('.bt-transfer button').find(b=>b.textContent===name&&!b.disabled);
 await run('Transfer preview',async()=>{
   await go('memorial-transfer.html');
   check(!win.BTDTransferWriter && el('meta[http-equiv]').content.includes("connect-src 'none'"),'isolated reader');
   await click(action('Try a sample'));await wait(()=>el('.bt-grid img'));
   check(el('.bt-grid img').src.startsWith('blob:') && !el('.bt-notes input').checked,'local sample and opt-in');
   width('transfer preview');
   await click(action('Preview memorial'));
   check(text().includes('Evelyn Rose Harper') && text().includes('April 21, 1942') && !text().includes('first bird'),'unselected memory excluded');
   await click(action('Back to review'));await click(el('.bt-notes input'));await click(action('Preview memorial'));
   check(text().includes('first bird') && !action('Save privately'),'chosen memory, no anonymous save');
   await click(action('Clear preview'));check(!el('.bt-grid')&&!text().includes('Evelyn'),'cleared');
   await upload(await asset('compressed.zip'));
   check(text().includes('Duplicate') && text().includes('missing.jpg') && all('.bt-grid img').length===1,'ZIP duplicate and absent image');
   check(el('textarea').value==='Transferred story.' && el('.bt-grid input[type=text]').value==='On the farm','ZIP fields and caption');
   set('.bt-dates input','2022-10-11');await click(action('Preview memorial'));check(text().includes('check the dates'),'invalid dates');
   await click(action('Start over'));await click(action('Paste a story'));set('.bt-transfer input[type=text]','Test');
   set('.bt-transfer textarea','A pasted story.');await click(action('Preview memorial'));
   check(text().includes('A pasted story.'),'manual fallback');
   const r=win.BTDTransferReader.read;
   const a=await r([await asset('unsafe.zip')]);check(a.notes.join().includes('Unsafe path') && !a.media.length,'path refusal');
   const broken=await r([new win.File(['broken'],'broken.zip'),new win.File(['{'],'bad.json'),new win.File(['x'],'original.pdf')]);
   check(broken.notes.length>=3 && !broken.media.length && !broken.story,'unreadable files explained');
   const safe=await r([new win.File(['<p>Name: Example</p><p>Born: April 3, 1941</p><script>bad()<\/script><img src="/ignored"><p>Hello &amp; goodbye</p>'],'example.html')]);
   check(safe.name==='Example' && safe.birth==='1941-04-03' && safe.story==='Hello & goodbye','plain text from HTML');
   const pdf=await r([await asset('sample.pdf')]);check(pdf.name==='Test Harper' && pdf.story==='A sample story.','selectable PDF text');
   const csv=await r([new win.File(['Memory,Author\n"Thank you, friend",Jo'],'messages.csv')]);check(csv.memories[0]==='Thank you, friend\n— Jo','CSV quotes and author');
   const malformed=await r([new win.File(['Memory,Memory\nKeep,Drop'],'bad.csv')]);check(!malformed.memories.length && malformed.notes.join().includes('repeated'), 'duplicate CSV header refused');
   const uneven=await r([new win.File(['Memory,Author\nKeep,Jo,Extra'],'uneven.csv')]);check(!uneven.memories.length && uneven.notes.join().includes('column counts'),'uneven CSV refused');
   const fallback=await r([new win.File(['{'],'Memorial.json'),new win.File(['Name: Example Person\nObituary: Recovered from text'],'Memorial.txt')]);
   check(fallback.name==='Example Person' && fallback.story==='Recovered from text' && fallback.notes.length,'corrupt JSON never hides text fallback');
   const valid=await r([new win.File(['Name: Backup Person\nObituary: Backup text'],'Memorial.txt'),new win.File([JSON.stringify({name:'Primary Person',obituary:'Primary story'})],'Memorial.json')]);
   check(valid.name==='Primary Person' && valid.story==='Primary story' && valid.notes.join().includes('using Memorial.json first'),'valid primary preferred regardless of file order');
   const invalidMedia=await r([new win.File(['unreadable'],'recording.mp4')]);check(!invalidMedia.media.length && invalidMedia.notes.length,'invalid media warning');
   const av=await r([await asset('3.wav'),await asset('2.mp4')]);check(av.media.length===2 && av.media[0].kind==='audio'&&av.media[1].kind==='video','audio and video');
 });
 await run('V123 account-wide notification filter',async()=>{
   await go('?account=dashboard&noticeqa=1','in');await click(button('Notifications'));
   await wait(()=>el('#notice-list')?.innerText.includes('Second fictional candle'));
   const filter='select[aria-label="Filter notifications by memorial"]';
   check(el(filter)?.options.length===3 && text('#notice-list').includes('First fictional candle'),'Both owned memorials appear by default');
   set(filter,'44444444-4444-4444-a444-444444444444');await pause();
   check(text('#notice-list').includes('Second fictional candle')&&!text('#notice-list').includes('First fictional candle'),'Per memorial filter stays scoped');
   width('V123 filtered notifications');
   set(filter,'');await pause();
   check(text('#notice-list').includes('First fictional candle')&&text('#notice-list').includes('Second fictional candle'),'All memorials restored');
   const row=all('#notice-list .dash-notice').find(n=>n.innerText.includes('Second fictional candle'));
   await click([...row.querySelectorAll('button')].find(n=>n.textContent==='Review visitor activity'));
   await wait(()=>text('#dash-content').includes('Visitor activity loaded'));
   check(text('#dash-content').includes('Second Example'),'Second candle opens matching visitor activity');
 });
 await run('Transfer dashboard',async()=>{
   const card=()=>all('#owned-memorials button').find(b=>b.textContent==='Transfer a memorial');
   await go('?account=dashboard','in');await click(button('My Memorials'));
   await wait(()=>el('#owned-memorials button'));check(!card(),'published profile excluded');
   await go('?account=dashboard&transfer=1','in');await click(button('My Memorials'));
   await wait(card);await click(card());
   const f=win.qaTransfer, calls=[], source=await asset('stored.zip');
   win.fetch=async(url,args)=>{
     if(!String(url).endsWith('staging-gallery-upload'))throw Error('unexpected route');
     calls.push(args);
     return {ok:calls.length>1,json:async()=>({ok:true,gallery_id:device})};
   };
   await upload(source);width('transfer dashboard');
   const dialog=el('dialog.bt-transfer');check(dialog.open && dialog.scrollWidth<=dialog.clientWidth+1,'editor fits');
   await click(action('Preview memorial'));
   check(text('.bt-story').includes('Original story.')&&text('.bt-story').includes('Transferred story.'),'preserved story');
   await click(action('Save privately'));check(!f.updates.length && !calls.length,'requires consent');
   await click(el('.bt-transfer input[type=checkbox]'));f.memorial.is_published=true;
   await click(action('Save privately'));check(text('.bt-transfer').includes('changed')&&!f.updates.length,'publication guard');
   f.memorial.is_published=false;f.rpcData.get_my_gallery_storage.available_bytes=0;
   await click(action('Save privately'));check(text('.bt-transfer').includes('not enough space')&&!f.updates.length,'quota before write');
   f.rpcData.get_my_gallery_storage.available_bytes=5000000;
   await click(action('Save privately'));await wait(()=>action('Retry remaining items'));
   check(f.updates.length===1 && !f.captions.length && calls.length===1,'first media failure');
   await click(action('Retry remaining items'));await wait(()=>action('Return to My Memorials'));
   check(f.updates.length===1 && calls.length===2 && calls[1].headers['x-memorial-id']===f.memorial.id &&
     f.captions[0].p_caption==='On the farm' && !f.memorial.is_published,'retry and caption, still private');
   await click(action('Return to My Memorials'));check(!el('dialog.bt-transfer'),'closed');
   await wait(card);await click(card());await upload(source);
   await click(action('Preview memorial'));
   check(text('.bt-story').split('Transferred story.').length===2,'repeat import does not repeat the story');
   await click(action('Close'));check(!el('dialog.bt-transfer'),'cancel without saving');
 });
}
