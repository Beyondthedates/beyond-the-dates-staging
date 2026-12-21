/* V120. Local reads only. Treat downloads and their contents as untrusted data. */
(() => {
  'use strict';
  const MiB=1048576, maxFile=50*MiB, maxBatch=200*MiB, maxCount=300, maxText=2*MiB;
  const plain=new TextDecoder('utf-8',{fatal:true});
  const mime=new Map(Object.entries({
    jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp',
    mp4:'video/mp4', mov:'video/quicktime', webm:'video/webm',
    mp3:'audio/mpeg', m4a:'audio/mp4', wav:'audio/wav', aac:'audio/aac'
  }));
  const ext=name=>name.toLowerCase().split('.').pop();
  const base=name=>name.replace(/\\/g,'/').split('/').pop();
  const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
  const valid=(check,reason)=>{if(!check) throw new Error(reason)};
  const crcTable=Array.from({length:256},(_,v)=>{
    for(let k=0;k<8;k++) v=(v>>>1)^((v&1)?0xedb88320:0);
    return v>>>0;
  });
  function crc32(bytes){
    let c=0xffffffff;
    for(const b of bytes) c=crcTable[(c^b)&255]^(c>>>8);
    return (c^0xffffffff)>>>0;
  }
  // Read the central directory first. Never unpack to disk or follow paths or links.
  async function directory(file){
    const tail=new DataView(await file.slice(-65557).arrayBuffer());
    let at=tail.byteLength-22;
    while(at>=0 && (tail.getUint32(at,true)!==0x06054b50 ||
      at+22+tail.getUint16(at+20,true)!==tail.byteLength)) at--;
    const bad='Incomplete or unsupported ZIP. Open it in Files, then choose the individual files.';
    valid(at>=0 && !tail.getUint32(at+4,true),bad);
    const count=tail.getUint16(at+10,true), length=tail.getUint32(at+12,true), start=tail.getUint32(at+16,true);
    valid(count>0 && count===tail.getUint16(at+8,true) && count<=maxCount && length<=maxText &&
      start+length<=file.size-tail.byteLength+at,bad);
    const d=new DataView(await file.slice(start,start+length).arrayBuffer());
    let pos=0;
    const rows=[];
    for(let i=0;i<count;i++){
      valid(pos+46<=length && d.getUint32(pos,true)===0x02014b50,bad);
      const u=n=>d.getUint16(pos+n,true), l=n=>d.getUint32(pos+n,true);
      const flags=u(8), method=u(10), crc=l(16), packed=l(20), size=l(24), nameLen=u(28),
        next=pos+46+nameLen+u(30)+u(32), offset=l(42);
      valid(nameLen>0 && nameLen<2048 && next<=length && offset+30<=start,bad);
      const name=plain.decode(new Uint8Array(d.buffer,pos+46,nameLen)).replace(/\\/g,'/');
      pos=next;
      valid(!/(^\/|^[a-z]:|(?:^|\/)\.\.(?:\/|$)|[\0-\x1f])/i.test(name),'Unsafe path. Choose individual files instead.');
      if(name.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store|\._[^/]*)(\/|$)/.test(name))continue;
      rows.push({name,size,async read(){
        valid(!(flags&1) && [0,8].includes(method),'Encrypted or unsupported ZIP entry. Extract it on your device first.');
        const h=new DataView(await file.slice(offset,offset+30).arrayBuffer());
        const from=offset+30+h.getUint16(26,true)+h.getUint16(28,true);
        valid(h.getUint32(0,true)===0x04034b50 && h.getUint16(8,true)===method && from+packed<=start,bad);
        let stream=file.slice(from,from+packed).stream();
        if(method===8){
          let decoder;
          try { decoder=new DecompressionStream('deflate-raw') }
          catch { throw Error('Unzip in Files first, then select the contents.') }
          stream=stream.pipeThrough(decoder);
        }
        const reader=stream.getReader(), bytes=new Uint8Array(size);
        let total=0;
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          if(total+value.length>size){await reader.cancel();throw Error(bad)}
          bytes.set(value,total);total+=value.length;
        }
        valid(size===total && crc32(bytes)===crc,'This file is damaged. Try downloading it again.');
        return new Blob([bytes]);
      }});
    }
    return rows;
  }
  // No HTML is inserted into the document, even temporarily.
  function unmarkup(s){
    return s.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
      .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi,'\n')
      .replace(/<[^<>]{0,4000}>/g,'').replace(/&(amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[a-f\d]{1,6});/gi,(_,key)=>{
        if(key[0]!=='#')return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[key.toLowerCase()];
        const n=Number(key.slice(1).replace(/^x/i,'0x'));
        return n>0 && n<=1114111?String.fromCodePoint(n):'';
      }).replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/\n+/g,'\n').trim();
  }
  function when(raw){
    if(!raw)return '';
    let s=String(raw).trim(), m=/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T[\d:.+Z-]+)?$/.exec(s);
    if(!m && /^([a-z]{3,9} \d{1,2},? \d{4}|\d{1,2} [a-z]{3,9} \d{4})$/i.test(s)){
      const a=s.replace(',','').split(' '), i=isNaN(+a[0])?0:1;
      m=[s,a[2],1+'janfebmaraprmayjunjulaugsepoctnovdec'.match(/.../g).indexOf(a[i].slice(0,3).toLowerCase()),a[1-i]];
    }
    if(!m)return '';
    const date=[m[1],String(m[2]).padStart(2,'0'),String(m[3]).padStart(2,'0')].join('-');
    const dt=new Date(date+'T00:00:00Z');
    return !isNaN(dt) && dt.toISOString().slice(0,10)===date && +m[1]>0 ? date:'';
  }
  function fields(row){
    const out=Object.create(null);
    if(row && typeof row==='object')for(const k of Object.keys(row))out[norm(k)]=row[k];
    return out;
  }
  function get(o,...keys){
    for(const k of keys){
      if(typeof o[k]==='string' && o[k].trim())return o[k].trim();
    }
    return '';
  }
  async function pdfText(file){
    valid(file.size<=20*MiB,'PDF over 20 MB. Copy the story into the form instead.');
    let task;
    try{
      const lib=await import('./vendor/pdfjs/pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',document.baseURI).href;
      task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),disableFontFace:true,useSystemFonts:false,
        isEvalSupported:false,disableAutoFetch:true,enableXfa:false,isOffscreenCanvasSupported:false});
      const pdf=await task.promise;
      valid(pdf.numPages<=100,'PDF has more than 100 pages.');
      const lines=[];
      let size=0;
      for(let i=1;i<=pdf.numPages;i++){
        const p=await pdf.getPage(i), content=await p.getTextContent();
        let line='';
        for(const part of content.items){
          if(typeof part.str!=='string')continue;
          size+=part.str.length+1;
          valid(size<=maxText,'PDF text too long.');
          line+=part.str;
          if(part.hasEOL){lines.push(line.trim());line=''}
        }
        if(line.trim())lines.push(line.trim());
        p.cleanup();
      }
      const s=lines.join('\n').trim();
      valid(s,'No selectable text.');
      return s;
    }catch{
      throw Error('Could not extract PDF text. Try copying it by hand, or use Live Text for a scan.');
    }finally{if(task)await task.destroy().catch(()=>{})}
  }
  function csv(text){
    const rows=[];
    let fields=[], cell='', quoted=false;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(ch==='"'){
        if(quoted && text[i+1]==='"'){cell+='"';i++}
        else quoted=!quoted;
      }else if(!quoted && (ch===','||ch==='\n')){
        fields.push(cell.trim());cell='';
        valid(fields.length<=100,'Too many columns. Select the relevant rows and paste them.');
        if(ch==='\n'){
          if(fields.some(Boolean))rows.push(fields);
          fields=[];
          valid(rows.length<=1001,'Too many rows. Choose up to 1,000 memories.');
        }
      }else cell+=ch;
    }
    valid(!quoted,'Check the quotation marks in this CSV.');
    fields.push(cell.trim());if(fields.some(Boolean))rows.push(fields);
    const keys=(rows.shift()||[]).map(norm);
    valid(keys.length>0 && rows.length>0,'Add a header row and data to the CSV.');
    valid(keys.length<=100 && rows.length<=1000 && keys.every(Boolean) && new Set(keys).size===keys.length,
      'Check the CSV for empty or repeated headers, or too many columns or rows.');
    valid(rows.every(row=>row.length===keys.length),'CSV rows have different column counts. Check the source before importing.');
    const items=rows.map(row=>Object.fromEntries(keys.map((k,i)=>[k,row[i]||''])));
    if(keys.some(k=>['message','memory','tribute','memorytext'].includes(k)))return {memories:items};
    if(keys.some(k=>['file','filename','path'].includes(k)))return {media:items};
    valid(items.length===1,'Select just one memorial record, or use a Memory and Author column for tributes.');
    return items[0];
  }
  function parseText(s){
    const o={}, rest=[];
    for(const line of s.replace(/\r\n?/g,'\n').split('\n')){
      const m=/^\s*(full name|name|born|birth date|date of birth|died|death date|date of death|obituary|biography|life story)\s*[:–-]\s*(.*)$/i.exec(line);
      if(m && !/obituary|biography|life story/i.test(m[1]))o[norm(m[1])]=m[2].trim();
      else rest.push(m?m[2]:line);
    }
    o.biography=rest.join('\n').trim();
    return o;
  }
  function parseRecord(raw,result,label){
    const root=fields(raw), person=fields(root.memorial||root.person||root.deceased||root);
    const note=msg=>result.notes.push(label+' — '+msg);
    function set(key,value){
      if(!value)return;
      if(result[key] && result[key]!==value)note('Another '+key+' was found. Check the original and edit the draft.');
      else result[key]=value;
    }
    set('name',get(person,'fullname','name','displayname','memorialname','deceasedname') ||
      [person.firstname,person.middlename,person.lastname].filter(a=>typeof a==='string').join(' '));
    for(const [key,aliases] of [['birth',['dateofbirth','birthdate','born','dob','birth']],['death',['dateofdeath','deathdate','died','dod','death']]]){
      const v=get(person,...aliases);
      if(v && !when(v))note('Check the '+key+' date “'+v.slice(0,45)+'” and enter it by hand.');
      set(key,when(v));
    }
    const story=get(person,'biography','obituary','lifestory','lifehistory','bio','story','description')||
      get(root,'obituary','biography','lifestory')||get(fields(person.obituary),'text','content','body');
    set('story',/<(?:p|br|div)[\s>]/i.test(story)?unmarkup(story):story);
    const lists=(...keys)=>[...new Set(keys.flatMap(k=>[root[k],person[k]]).filter(Array.isArray))].flat();
    const memories=Array.isArray(raw)?raw:lists('memories','stories','tributes','condolences','guestbook','approvedvisitormemories','approvedfamilymemories');
    valid(memories.length<=1000,'Too many shared memories. Choose up to 1,000.');
    for(const item of memories){
      const row=fields(item);
      const message=typeof item==='string'?item.trim():get(row,'memory','message','text','story','content','body','memorytext','tribute');
      if(!message){note('A memory needs manual review.');continue}
      const author=get(row,'author','authorname','contributor','name','displayname','visitorname')||get(fields(row.author),'name','fullname');
      const block=(/<(?:p|br|div)[\s>]/i.test(message)?unmarkup(message):message)+(author?'\n— '+author:'');
      valid(result.memories.length<1000,'Review up to 1,000 shared memories in one batch.');
      if(block.trim() && !result.memories.includes(block))result.memories.push(block);
    }
    for(const item of lists('photos','gallery','images','media','archivemedia','videos','audio')){
      valid(result.refs.length<1000,'Too many media references. Review the original.');
      const row=fields(item), path=typeof item==='string'?item:get(row,'filename','file','path','archivename','objectpath','url','src');
      if(!path){note('A gallery item has no filename. Add the file separately.');continue}
      result.refs.push({file:base(path.split('?')[0]),caption:get(row,'caption','description','title')});
    }
    if(!story && !get(person,'fullname','name','displayname','memorialname','deceasedname','firstname') && !memories.length && !lists('photos','gallery','images','media','archivemedia','videos','audio').length)note('No matching record found. Copy any text you need into the form.');
  }
  // Match the staging upload handlers before offering any file to the owner.
  async function checkType(input,format){
    const b=new Uint8Array(await input.slice(0,16).arrayBuffer());
    const tag=(start,end)=>String.fromCharCode(...b.subarray(start,end));
    let ok=false;
    switch(format){
      case 'image/jpeg':ok=b[0]===255 && b[1]===216 && b[2]===255;break;
      case 'image/png':ok=b[0]===137 && tag(1,4)==='PNG';break;
      case 'image/webp':ok=tag(0,4)==='RIFF' && tag(8,12)==='WEBP';break;
      case 'video/webm':ok=b[0]===26 && b[1]===69 && b[2]===223 && b[3]===163;break;
      case 'video/mp4':case 'video/quicktime':case 'audio/mp4':ok=tag(4,8)==='ftyp';break;
      case 'audio/wav':ok=tag(0,4)==='RIFF' && tag(8,12)==='WAVE';break;
      case 'audio/mpeg':ok=tag(0,3)==='ID3' || (b[0]===255 && (b[1]&224)===224);break;
      case 'audio/aac':ok=b[0]===255 && (b[1]&246)===240;break;
    }
    valid(ok,'File contents do not match the format. Choose a new copy.');
  }
  async function digest(blob){
    const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    return Array.from(new Uint8Array(bytes),c=>c.toString(16).padStart(2,'0')).join('');
  }
  async function photo(blob){
    const source=URL.createObjectURL(blob), img=new Image();
    try{
      img.src=source;
      await img.decode();
      const w=img.naturalWidth,h=img.naturalHeight, scale=Math.min(1,1600/Math.max(w,h));
      valid(w*h && w*h<=50000000,'Image too large. Export a smaller JPG.');
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const ready=await new Promise(r=>canvas.toBlob(r,'image/jpeg',0.88));
      valid(ready?.size && ready.size<=10*MiB,'Could not prepare this picture. Choose a smaller JPG.');
      return ready;
    }finally{URL.revokeObjectURL(source)}
  }
  async function read(files,progress=()=>{}){
    const out={name:'',birth:'',death:'',story:'',memories:[],media:[],notes:[],refs:[]};
    const all=[], seen=new Set();
    const limit='Choose up to 300 files and 200 MB per batch. You can add more media later.';
    valid(files.length<=maxCount && files.reduce((s,f)=>s+f.size,0)<=maxBatch,limit);
    for(const file of files){
      try{
        if(ext(file.name)==='zip')all.push(...await directory(file));
        else all.push({name:file.name,size:file.size,read:async()=>file});
      }catch(e){out.notes.push(file.name+' — '+e.message)}
      valid(all.length<=maxCount,limit);
    }
    valid(all.reduce((s,f)=>s+f.size,0)<=maxBatch,limit);
    let textSize=0,index=0;
    // A valid primary record has precedence, but a corrupt primary must not hide the text fallback.
    const rank=r=>base(r.name).toLowerCase()==='memorial.json'?0:base(r.name).toLowerCase()==='memorial.txt'?2:1;
    all.sort((a,b)=>rank(a)-rank(b));
    let primary=false;
    function mergeRecord(raw,label){
      const next={...out,memories:[...out.memories],refs:[...out.refs],notes:[...out.notes]};
      parseRecord(raw,next,label);
      Object.assign(out,next);
    }
    for(const f of all){
      progress(++index,all.length);
      const name=base(f.name), type=ext(name), format=mime.get(type);
      try{
        valid(f.size>0,'Empty file.');
        if(format){
          valid(f.size<=maxFile,'Over 50 MB. Choose a smaller copy.');
          const input=await f.read(), kind=format.startsWith('image/')?'photo':format.split('/')[0];
          await checkType(input,format);
          const blob=kind==='photo'?await photo(input.slice(0,input.size,format)):input.slice(0,input.size,format);
          const hash=await digest(blob);
          valid(!seen.has(hash),'Duplicate in this selection. Kept one copy.');
          seen.add(hash);
          out.media.push({name,kind,blob,hash,caption:''});
        }else{
          valid(['txt','html','htm','json','pdf','csv'].includes(type),'Unsupported file. Keep the original and add its contents manually.');
          if(primary && name.toLowerCase()==='memorial.txt'){out.notes.push(name+' — using Memorial.json first. Check the text copy for extras.');continue}
          if(type==='pdf'){
            const s=await pdfText(await f.read());
            textSize+=s.length;
            valid(textSize<=maxText,'Too much text. Select fewer documents.');
            out.notes.push(name+' — text only. Check page headers, names and line breaks. Add photos separately.');
            mergeRecord(parseText(s),name);
            continue;
          }
          textSize+=f.size;
          valid(textSize<=maxText,'Text exceeds 2 MB. Paste the relevant parts instead.');
          const s=plain.decode(await (await f.read()).arrayBuffer());
          let raw;
          if(type==='json')raw=JSON.parse(s);
          else if(type==='csv')raw=csv(s);
          else{
            if(type!=='txt')out.notes.push(name+' — text only. Remove navigation text and add images separately.');
            raw=parseText(type==='txt'?s:unmarkup(s));
          }
          mergeRecord(raw,name);
          if(name.toLowerCase()==='memorial.json' && out.story && out.name)primary=true;
        }
      }catch(e){
        out.notes.push(name+' — '+(e instanceof SyntaxError||e instanceof TypeError||e instanceof DOMException?'Could not read this file. Try a fresh copy or add it by hand.':e.message));
      }
    }
    const referenceWarnings=new Set();
    for(const ref of out.refs){
      const matches=out.media.filter(x=>x.name.toLowerCase()===ref.file.toLowerCase());
      if(matches.length!==1)referenceWarnings.add((ref.file||'Linked item')+' — missing or ambiguous. Download the file and select it separately.');
      else if(ref.caption && !matches[0].caption)matches[0].caption=ref.caption;
      else if(ref.caption && matches[0].caption!==ref.caption)referenceWarnings.add(ref.file+' — different captions found. Check the original.');
    }
    out.notes.push(...referenceWarnings);
    if(!out.name && !out.story && !out.media.length && !out.memories.length)out.notes.push('No story or media recognized. Paste text or choose other files.');
    return out;
  }
  window.BTDTransferReader=Object.freeze({read,digest,when});
})();
