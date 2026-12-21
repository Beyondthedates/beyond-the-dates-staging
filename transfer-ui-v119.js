(function(){
'use strict';
const core=window.BTDTransfer119;if(!core)return;
function el(tag,value,host){const n=document.createElement(tag);if(value!=null)n.textContent=value;if(host)host.append(n);return n;}
function button(label,host,fn,primary=false){const b=el('button',label,host);b.type='button';b.className='btn '+(primary?'':'outline');b.onclick=fn;return b;}
function label(host,text,input){const l=el('label',null,host);l.append(input,document.createTextNode(' '+text));return l;}
function dialog(panel,title){const d=el('dialog',null,panel);d.className='gallery-dialog gallery-view';d.style.cssText='width:min(92vw,720px);max-height:90vh;overflow:auto';el('h2',title,d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d;}
function note(host,text){const p=el('p',text,host);p.className='dash-note';return p;}
function status(host){const p=el('p','',host);p.setAttribute('role','status');p.setAttribute('aria-live','polite');return p;}
function link(host,text,href){const a=el('a',text,host);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
function openTree({panel,memorial,root,people,save}){
 const d=dialog(panel,'Import a family tree');
 note(d,'Import an Ancestry or compatible GEDCOM file that you own. Only selected, explicitly deceased relatives will be added. Living, unknown and restricted people are excluded. Imported people start private. Existing people are never overwritten.');
 link(d,'Ancestry tree download instructions','https://help.ancestry.com/hc/en-us/articles/53933330503187-Requesting-a-Download-of-Your-Account-Data');
 note(d,'Download the tree, unzip it if necessary, then choose the .ged file (UTF-8, up to 10 MB). Photos and remote records are not included.');
 const input=el('input',null,d);input.type='file';input.accept='.ged,.gedcom';input.setAttribute('aria-label','Choose GEDCOM file');
 const msg=status(d),review=el('section',null,d),result=el('section',null,d);
 let pending=false,tree=null,rootId='',chosen=new Set(),plan=null,version=0,closed=false;
 const consent=el('input');consent.type='checkbox';label(d,'I own or have permission to transfer these records and confirm the selected relatives are deceased.',consent);
 const actions=el('div',null,d);actions.className='dash-actions';
 const submit=button('Import reviewed relatives',actions,async()=>{
   if(pending||!plan||!consent.checked||closed)return;
   pending=true;const controls=[...d.querySelectorAll('button,input,select')];controls.forEach(n=>n.disabled=true);msg.textContent='Saving the reviewed relatives…';
   const payload=plan;
   try{const counts=await save(payload);if(counts?.members_added!==payload.members.length||counts?.relationships_added!==payload.relationships.length)throw Error('Import confirmation did not match. Reload the family tree before trying again.');msg.textContent='Imported '+counts.members_added+' private relatives and '+counts.relationships_added+' relationships.';pending=false;d.close();}
   catch(e){msg.textContent='Import was not confirmed. Close and reload the family tree before attempting another import. '+(e.message||'');pending=false;cancel.disabled=false;}
 },true);
 const cancel=button('Close',actions,()=>{if(!pending)d.close();});submit.disabled=true;
 d.addEventListener('cancel',e=>{if(pending)e.preventDefault();});d.addEventListener('close',()=>{closed=true;version++;tree=null;chosen.clear();plan=null;input.value='';});
 function compute(){
   plan=null;result.replaceChildren();submit.disabled=true;
   if(!tree||!rootId||!chosen.size)return;
   try{plan=core.planTree(tree,rootId,[...chosen],people);
     el('h3','Review '+plan.members.length+' relatives and '+plan.relationships.length+' connections',result);
     const sourceName=tree.people.find(p=>p.id===rootId).name;
     note(result,'Subject in the file: '+sourceName+' → '+memorial.full_name+'. The existing subject will stay unchanged.');
     if(sourceName.normalize('NFC').trim().toLowerCase()!==memorial.full_name.normalize('NFC').trim().toLowerCase())
       note(result,'Names differ. Verify this is the same person before confirming.');
     const names=[memorial.full_name,...plan.members.map(p=>p.full_name)];
     const list=el('ul',null,result);for(const r of plan.relationships)el('li',names[r.b]+' is '+names[r.a]+'’s '+r.type.replace('_',' '),list);
     if(!plan.relationships.length)note(result,'These relatives have no retained connections; you can connect them manually later.');
     note(result,plan.excluded+' other file records will not be imported. Missing or excluded relatives can leave gaps in the tree. Exact dates only are saved.');
     submit.disabled=!consent.checked;
   }catch(e){note(result,e.message);}
 }
 consent.onchange=compute;
 function renderPeople(){
   chosen.clear();consent.checked=false;const old=review.querySelector('[data-people]');if(old)old.remove();const box=el('div',null,review);box.dataset.people='yes';
   if(!rootId){compute();return;}
   const existing=new Set(people.map(p=>p.full_name.trim().normalize('NFC').replace(/\s+/g,' ').toLowerCase()));
   const candidates=tree.people.filter(p=>p.id!==rootId&&p.valid&&p.deceased&&!p.markedPrivate&&!existing.has(p.name.trim().normalize('NFC').replace(/\s+/g,' ').toLowerCase()));
   note(box,candidates.length+' deceased, non-restricted relatives available. People already in this memorial by name are excluded for manual review.');
   const checks=[];button('Select all available',box,()=>{if(candidates.length>499||people.length+candidates.length>500){msg.textContent='Select a smaller group manually (500 people total per tree).';return;}for(const c of checks){c.input.checked=true;chosen.add(c.id);}consent.checked=false;compute();});
   button('Clear selections',box,()=>{for(const c of checks)c.input.checked=false;chosen.clear();consent.checked=false;compute();});
   const scroll=el('div',null,box);scroll.style.cssText='max-height:240px;overflow:auto;padding:8px;border:1px solid #c6a76b;border-radius:8px';
   for(const p of candidates){const c=el('input');c.type='checkbox';c.style.width='auto';const l=label(scroll,p.name+(p.birth?' · born '+p.birth:'')+(p.death?' · died '+p.death:''),c);l.style.display='block';checks.push({input:c,id:p.id});c.onchange=()=>{c.checked?chosen.add(p.id):chosen.delete(p.id);consent.checked=false;compute();};}
   compute();
 }
 input.onchange=async()=>{
   const v=++version;tree=null;rootId='';chosen.clear();plan=null;consent.checked=false;review.replaceChildren();result.replaceChildren();submit.disabled=true;
   const file=input.files?.[0];if(!file)return;msg.textContent='Reading locally…';
   try{const parsed=core.parseGEDCOM(await core.readText(file));if(closed||v!==version)return;tree=parsed;
     msg.textContent=parsed.people.length+' people found. Choose the person who corresponds to '+memorial.full_name+'.';
     note(review,parsed.ignoredDates+' non-exact dates omitted, '+parsed.mediaRefs+' media references ignored, '+parsed.ambiguousLinks+' unclear or missing connections skipped.');
     const rootSelect=el('select',null,review);rootSelect.setAttribute('aria-label','Choose memorial subject from the file');
     rootSelect.add(new Option('Choose the memorial subject',''));
     for(const p of parsed.people.filter(p=>p.valid&&!p.markedPrivate)){rootSelect.add(new Option(p.name+(p.birth?' · '+p.birth:'')+(p.death?' – '+p.death:''),p.id));}
     rootSelect.onchange=()=>{rootId=rootSelect.value;renderPeople();};
   }catch(e){if(v===version&&!closed)msg.textContent=e.message||'Unable to read this tree.';}
 };
 return d;
}
function openStory({panel,memorial,existing,apply}){
 const d=dialog(panel,'Transfer an existing memorial');
 note(d,'For a We Remember memorial you administer, download your memorial before March 9, 2027. Public pages will become read-only; private pages will become inaccessible.');
 link(d,'Official We Remember download information','https://help.ancestry.com/hc/en-us/p/we-remember');
 note(d,'Open your downloaded memorial and copy the obituary or stories you are entitled to transfer. If you have a plain UTF-8 text file, select it below. For ZIP files, PDFs or photos, choose My Memorials → Transfer a memorial instead. You can review supported files there.');
 const file=el('input',null,d);file.type='file';file.accept='.txt,text/plain';file.setAttribute('aria-label','Choose plain text memorial story');
 const t=el('textarea',null,d);t.rows=10;t.maxLength=50000;t.placeholder='Paste or review your memorial story';t.style.width='100%';t.setAttribute('aria-label','Review memorial story text');
 const m=status(d);const consent=el('input');consent.type='checkbox';label(d,'I have permission to transfer this text and have reviewed it for private information from living people.',consent);
 note(d,'This adds the reviewed text to the existing story editor for you to check and save. Download photographs from the original memorial Gallery and use Photos, Videos & Voice to upload them separately. Review all privacy settings before publishing.');
 let reading=0;file.onchange=async()=>{let v=++reading;consent.checked=false;try{const text=await core.readText(file.files[0],500000);if(v!==reading||!d.isConnected)return;if(text.length>50000)throw Error('The text exceeds the story limit.');t.value=text;m.textContent='Text loaded locally. Review it before continuing.';}catch(e){if(v===reading&&d.isConnected)m.textContent=e.message;}file.value='';};
 t.oninput=()=>{reading++;consent.checked=false;};
 const btn=button('Add to story editor',d,()=>{if(!consent.checked){m.textContent='Confirm permission and privacy review first.';return;}try{const combined=core.storyDraft(existing,t.value);apply(combined);d.close();}catch(e){m.textContent=e.message;}},true);
 button('Cancel',d,()=>d.close());d.addEventListener('close',()=>{reading++;t.value='';file.value='';});return d;
}
window.BTDTransferUI119={openTree,openStory};
})();