(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.BTDTransfer119=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_FILE=10*1024*1024, MAX_PEOPLE=499, MAX_LINKS=1500, MONTHS=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const clean=s=>String(s||'').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
  const key=s=>clean(s).toLowerCase();
  function dateISO(s){
    const m=/^(\d{1,2}) +([A-Z]{3}) +(\d{1,4})$/i.exec(clean(s));if(!m)return null;
    const y=Number(m[3]),mon=MONTHS.indexOf(m[2].toUpperCase())+1,d=Number(m[1]);
    if(!y||!mon||d<1||d>31)return null;
    const t=new Date(0);t.setUTCFullYear(y,mon-1,d);t.setUTCHours(0,0,0,0);
    return t.getUTCFullYear()===y&&t.getUTCMonth()===mon-1&&t.getUTCDate()===d?String(y).padStart(4,'0')+'-'+String(mon).padStart(2,'0')+'-'+String(d).padStart(2,'0'):null;
  }
  function parseGEDCOM(input){
    if(typeof input!=='string'||!input.trim()||input.length>MAX_FILE||input.includes('\0')||input.includes('\ufffd'))throw Error('Choose an unzipped UTF-8 GEDCOM file up to 10 MB.');
    const lines=input.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/);
    if(lines.length>250000)throw Error('This tree has too many records for the staging importer.');
    const records=[],ids=new Set();let stack=[],head=false,finished=false;
    for(const line of lines){
      if(!line.trim())continue;
      if(finished)throw Error('Unexpected content after GEDCOM trailer.');
      const m=/^(\d{1,2}) +(?:(@[^@\s]{1,120}@) +)?([A-Za-z0-9_]+)(?: +(.*))?$/.exec(line);
      if(!m||line.length>40000)throw Error('Invalid GEDCOM structure. Export a fresh UTF-8 file.');
      const level=Number(m[1]),n={id:m[2]||null,tag:m[3].toUpperCase(),value:m[4]||'',children:[]};
      if(level===0){
        if(!head){if(n.tag!=='HEAD'||n.id)throw Error('This file is not a GEDCOM family tree.');head=true;}
        else if(n.tag==='HEAD')throw Error('Multiple GEDCOM headers.');
        if(n.id){if(ids.has(n.id))throw Error('Duplicate GEDCOM record identifier.');ids.add(n.id);}
        if(n.tag==='TRLR')finished=true;
        records.push(n);stack=[n];
      }else{if(level>stack.length||level>32||n.id)throw Error('Invalid GEDCOM hierarchy.');stack[level-1].children.push(n);stack[level]=n;stack.length=level+1;}
    }
    if(!head||!finished)throw Error('Incomplete GEDCOM file.');
    const get=(n,tag)=>n.children.find(x=>x.tag===tag);
    const val=(n,tag)=>get(n,tag)?.value||'';
    const charset=val(records[0],'CHAR').toUpperCase();
    if(charset&&!['UTF-8','UTF8','ASCII'].includes(charset))throw Error('Export or convert this tree to UTF-8 first.');
    const people=[], families=[];let ignoredDates=0,mediaRefs=0,ambiguousLinks=0;
    for(const n of records){
      if(n.tag==='INDI'){
        if(!n.id)throw Error('A person has no record identifier.');
        const name=clean(val(n,'NAME').replace(/\//g,' '));
        const b=get(n,'BIRT'),d=get(n,'DEAT');
        const birth=b?dateISO(val(b,'DATE')):null,death=d?dateISO(val(d,'DATE')):null;
        if(b&&val(b,'DATE')&&!birth)ignoredDates++;
        if(d&&val(d,'DATE')&&!death)ignoredDates++;
        const markedPrivate=n.children.some(c=>['RESN','_PRIV','_LIVING'].includes(c.tag)&&!['N','NO','0'].includes(clean(c.value).toUpperCase()));
        const deceased=!!d&&!/^(N|NO|0)$/i.test(clean(d.value))&&(clean(d.value).toUpperCase()==='Y'||!!val(d,'DATE')||!!val(d,'PLAC'));
        const ped=new Map(n.children.filter(c=>c.tag==='FAMC').map(c=>[clean(c.value),clean(val(c,'PEDI')).toLowerCase()]));
        if(n.children.some(c=>c.tag==='OBJE'))mediaRefs++;
        people.push({id:n.id,name,birth,death,deceased,markedPrivate,ped,valid:!!name&&[...name].length<=200&&(!birth||!death||birth<=death)});
      }else if(n.tag==='FAM'){
        if(!n.id)throw Error('A family has no record identifier.');
        families.push({id:n.id,parents:n.children.filter(c=>['HUSB','WIFE'].includes(c.tag)).map(c=>clean(c.value)),children:n.children.filter(c=>c.tag==='CHIL').map(c=>clean(c.value)),married:!!get(n,'MARR')&&!/^(N|NO|0)$/i.test(clean(val(n,'MARR'))),private:n.children.some(c=>['RESN','_PRIV'].includes(c.tag))});
      }else if(n.tag==='OBJE')mediaRefs++;
    }
    if(!people.length||people.length>10000||families.length>20000)throw Error('Choose a valid tree with 1 to 10,000 people.');
    const byId=new Map(people.map(p=>[p.id,p])),links=[],seen=new Set();
    function add(a,b,type){if(a===b||!byId.has(a)||!byId.has(b)){ambiguousLinks++;return;}if(type==='spouse'&&a>b)[a,b]=[b,a];const k=JSON.stringify([a,b,type]);if(seen.has(k))return;seen.add(k);links.push({a,b,type});}
    // Some exports include reciprocal FAMC links but omit a CHIL entry.
    const familyById=new Map(families.map(f=>[f.id,f]));
    for(const p of people)for(const familyId of p.ped.keys()){
      const f=familyById.get(familyId);
      if(!f){ambiguousLinks++;continue}
      if(!f.children.includes(p.id))f.children.push(p.id);
    }
    for(const f of families){
      if(f.private)continue;
      if(f.parents.length>2){ambiguousLinks++;continue;}
      for(const child of f.children){
        const p=byId.get(child),ped=p?.ped.get(f.id)||'';
        if(ped&&!['birth','adopted','adoptive'].includes(ped)){ambiguousLinks++;continue;}
        for(const parent of f.parents)add(child,parent,['adopted','adoptive'].includes(ped)?'adoptive_parent':'parent');
      }
      if(f.married&&f.parents.length===2)add(f.parents[0],f.parents[1],'spouse');
    }
    return {people,links,ignoredDates,mediaRefs,ambiguousLinks};
  }
  function planTree(tree,rootId,selected,existing){
    const root=tree.people.find(p=>p.id===rootId);
    if(!root||!root.valid||root.markedPrivate)throw Error('Choose the correct non-restricted memorial subject from the file.');
    const chosen=new Set(selected);
    chosen.delete(rootId);
    if(!chosen.size||chosen.size>MAX_PEOPLE)throw Error('Choose between 1 and 499 additional deceased relatives.');
    const people=tree.people.filter(p=>chosen.has(p.id));
    if(people.length!==chosen.size||people.some(p=>!p.valid||!p.deceased||p.markedPrivate))throw Error('Only confirmed deceased, non-restricted relatives can be imported.');
    if(existing.length+people.length>500)throw Error('This tree would exceed the staging limit of 500 people.');
    const known=new Set(existing.map(p=>key(p.full_name)));
    for(const p of people)if(known.has(key(p.name)))throw Error('A selected name already exists or appears twice. Exclude duplicates and review them manually.');else known.add(key(p.name));
    const map=new Map([[rootId,0]]);
    const members=people.map((p,i)=>{map.set(p.id,i+1);return {full_name:p.name,birth_date:p.birth,death_date:p.death};});
    const relationships=tree.links.filter(r=>map.has(r.a)&&map.has(r.b)).map(r=>({a:map.get(r.a),b:map.get(r.b),type:r.type}));
    // Reject impossible ancestry rather than saving an ancestor as their own descendant.
    const today=new Date().toISOString().slice(0,10);
    if(people.some(p=>p.birth>today||p.death>today))throw Error('A relative has a future birth or death date. Correct the source file.');
    const parents=new Map(), pairs=new Map();
    for(const r of relationships){
      if(r.type==='spouse')continue;
      const pair=r.a+':'+r.b;
      if(pairs.has(pair)&&pairs.get(pair)!==r.type)throw Error('Conflicting biological and adoptive relationships. Review the source.');
      pairs.set(pair,r.type);
      if(!parents.has(r.a))parents.set(r.a,[]);
      parents.get(r.a).push(r.b);
    }
    const active=new Set(),done=new Set();
    function visit(id){
      if(active.has(id))throw Error('A circular parent relationship was found. Correct the source or exclude the conflicting relatives.');
      if(done.has(id))return;
      active.add(id);for(const p of parents.get(id)||[])visit(p);active.delete(id);done.add(id);
    }
    for(const id of map.values())visit(id);
    if(relationships.length>MAX_LINKS)throw Error('Too many relationships in this selection.');
    return {members,relationships,rootId,excluded:tree.people.length-people.length-1};
  }
  function storyDraft(existing,incoming){
    if(typeof existing!=='string'||typeof incoming!=='string'||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(incoming))throw Error('Choose readable plain text.');
    incoming=incoming.replace(/^\uFEFF/,'').trim();
    if(!incoming)throw Error('Enter or select the memorial story first.');
    if(existing.trim()&&existing.trim().includes(incoming))throw Error('This text is already in your story.');
    const combined=[existing.trim(),incoming].filter(Boolean).join('\n\n');
    if(combined.length>50000)throw Error('The combined story exceeds the 50,000 character limit.');
    return combined;
  }
  async function readText(file,limit=MAX_FILE){
    if(!file||!file.size||file.size>limit)throw Error('Choose a nonempty file within the stated size limit.');
    try{return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}catch{throw Error('The file is not valid UTF-8 text. Unzip or copy the text first.');}
  }
  return {parseGEDCOM,planTree,storyDraft,readText,dateISO,MAX_FILE,MAX_PEOPLE};
});