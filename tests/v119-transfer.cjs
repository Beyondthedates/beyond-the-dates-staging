'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),x=require('../transfer-v119.js');
const fixture=['0 HEAD','1 CHAR UTF-8','0 @I1@ INDI','1 NAME Example /Subject/','1 DEAT Y','0 @I2@ INDI','1 NAME Example /Parent/','1 BIRT','2 DATE 1 FEB 1900','1 DEAT','2 DATE 29 FEB 1972','0 @I3@ INDI','1 NAME Living /Person/','1 BIRT','2 DATE 5 JAN 1980','0 @I4@ INDI','1 NAME Restricted /Person/','1 RESN privacy','1 DEAT Y','0 @I5@ INDI','1 NAME Example /Grandparent/','1 BIRT','2 DATE ABT 1870','1 DEAT Y','1 OBJE @O1@','0 @F1@ FAM','1 HUSB @I2@','1 CHIL @I1@','1 CHIL @I3@','0 @F2@ FAM','1 WIFE @I5@','1 CHIL @I2@','0 TRLR'].join('\n');
const existing=[{full_name:'Example Subject'}];
test('GEDCOM parsing, exact dates and privacy',()=>{const tree=x.parseGEDCOM(fixture);assert.equal(tree.people.length,5);assert.equal(tree.ignoredDates,1);assert.equal(tree.mediaRefs,1);assert.equal(tree.people[1].death,'1972-02-29');assert.equal(tree.people[2].deceased,false);assert.equal(tree.people[3].markedPrivate,true);assert.equal(tree.people[4].birth,null);});
test('mapping of selected relatives, root and parent direction',()=>{const plan=x.planTree(x.parseGEDCOM(fixture),'@I1@',['@I2@','@I5@'],existing);assert.deepEqual(plan.relationships,[{a:0,b:1,type:'parent'},{a:1,b:2,type:'parent'}]);assert.equal(plan.members.length,2);assert.equal(plan.excluded,2);});
test('living, private and unknown refused',()=>{const t=x.parseGEDCOM(fixture);for(const i of ['@I3@','@I4@','@missing@'])assert.throws(()=>x.planTree(t,'@I1@',[i],existing));});
test('repeat/duplicate, wrong root and no selection refused',()=>{const t=x.parseGEDCOM(fixture);assert.throws(()=>x.planTree(t,'@I1@',['@I2@'],[...existing,{full_name:'  EXAMPLE   Parent'}]));assert.throws(()=>x.planTree(t,'@I4@',['@I2@'],existing));assert.throws(()=>x.planTree(t,'@I1@',[],existing));});
test('bad grammar, missing trailer, identifier duplicates, non UTF-8 and invalid dates',()=>{for(const s of ['not GEDCOM',fixture.replace('0 TRLR',''),fixture.replace('@I3@ INDI','@I2@ INDI'),fixture.replace('1 CHAR UTF-8','1 CHAR ANSEL'),fixture+'\n0 @X@ INDI',fixture.replace('1 DEAT Y','3 DEAT Y')])assert.throws(()=>x.parseGEDCOM(s));assert.equal(x.dateISO('29 FEB 1900'),null);assert.equal(x.dateISO('ABT 1900'),null);assert.equal(x.dateISO('29 FEB 2000'),'2000-02-29');});
test('adoptive pedigree, explicit marriage only',()=>{let t=x.parseGEDCOM(fixture.replace('1 DEAT Y\n0 @I2@','1 DEAT Y\n1 FAMC @F1@\n2 PEDI adopted\n0 @I2@').replace('1 HUSB @I2@\n1 CHIL','1 HUSB @I2@\n1 WIFE @I5@\n1 MARR\n1 CHIL'));assert(t.links.some(r=>r.a==='@I1@'&&r.b==='@I2@'&&r.type==='adoptive_parent'));assert(t.links.some(r=>r.type==='spouse'));});
test('story append preserves contents and refuses repeat, invalid binary, oversize',()=>{assert.equal(x.storyDraft('Original story','Transferred story'),'Original story\n\nTransferred story');assert.throws(()=>x.storyDraft('Original story','Original story'));assert.throws(()=>x.storyDraft('','a\0b'));assert.throws(()=>x.storyDraft('','x'.repeat(100001)));assert.throws(()=>x.storyDraft('',' '));});
test('markup stays literal and parser never resolves remote objects',()=>{const t=x.parseGEDCOM(fixture.replace('Example /Parent/','<img src=x onerror=alert(1)> /Parent/'));assert(t.people[1].name.includes('<img'));assert(!Object.hasOwn(t.people[1],'url'));assert.equal(x.storyDraft('','<script>not executable</script>'),'<script>not executable</script>');});
test('V121 reciprocal child records are mapped, missing families reported',()=>{
 const t=x.parseGEDCOM(fixture.replace('1 DEAT Y\n0 @I2@','1 DEAT Y\n1 FAMC @F1@\n1 FAMC @missing@\n0 @I2@').replace('1 CHIL @I1@\n',''));
 assert(t.links.some(r=>r.a==='@I1@'&&r.b==='@I2@'&&r.type==='parent'));assert.equal(t.ambiguousLinks,1);
});
test('V121 circular ancestry and conflicting adoptive relationships rejected',()=>{
 const t=x.parseGEDCOM(fixture);
 t.links.push({a:'@I2@',b:'@I1@',type:'parent'});
 assert.throws(()=>x.planTree(t,'@I1@',['@I2@'],existing),/circular/);
 t.links.pop();
 t.links.push({a:'@I1@',b:'@I2@',type:'adoptive_parent'});
 assert.throws(()=>x.planTree(t,'@I1@',['@I2@'],existing),/Conflicting/);
});
test('V121 future dates and actual 50k storage limit',()=>{
 const t=x.parseGEDCOM(fixture);t.people[1].death='9999-01-01';
 assert.throws(()=>x.planTree(t,'@I1@',['@I2@'],existing),/future/);
 assert.equal(x.storyDraft('','x'.repeat(50000)).length,50000);
 assert.throws(()=>x.storyDraft('','x'.repeat(50001)),/50,000/);
});
