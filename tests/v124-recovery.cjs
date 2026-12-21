// Synthetic storage + metadata disaster exercise. NOT a Supabase project backup/restore.
const {test}=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const key=crypto.randomBytes(32), aad=Buffer.from('btd-staging-fixture-recovery-v1');
function encrypt(doc){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad);const data=Buffer.concat([cipher.update(JSON.stringify(doc)),cipher.final()]);return {iv,data,tag:cipher.getAuthTag()};}
function decrypt(x,k=key){const d=crypto.createDecipheriv('aes-256-gcm',k,x.iv);d.setAAD(aad);d.setAuthTag(x.tag);return JSON.parse(Buffer.concat([d.update(x.data),d.final()]));}
const fixture={schema:1,memorial:{id:'fixture-id',owner:'fixture-owner',story:'Fictional story',is_published:false},
 media:['photo','video','audio'].map((kind,i)=>{const bytes=Buffer.from('fictional '+kind);return {path:'fixture-id/'+kind+'.bin',kind,bytes:bytes.toString('base64'),size:bytes.length,sha256:hash(bytes),is_public:false};})};
function restore(doc,dir){
 assert.equal(doc.schema,1);assert.equal(doc.memorial.is_published,false);
 assert.equal(typeof doc.memorial.owner,'string');
 const seen=new Set();
 for(const m of doc.media){assert(/^[a-z0-9-]+\/[a-z]+\.bin$/.test(m.path));assert(m.path.startsWith(doc.memorial.id+'/'));assert(!seen.has(m.path));seen.add(m.path);assert.equal(m.is_public,false);const b=Buffer.from(m.bytes,'base64');assert.equal(b.length,m.size);assert.equal(hash(b),m.sha256);}
 // Validate the complete manifest before writing any file.
 for(const m of doc.media){const target=path.join(dir,m.path);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,Buffer.from(m.bytes,'base64'),{flag:'wx',mode:0o600});}
 fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify(doc.memorial),{flag:'wx',mode:0o600});
}
function temporary(fn){const d=fs.mkdtempSync(path.join(os.tmpdir(),'btd-v124-'));try{return fn(d)}finally{fs.rmSync(d,{recursive:true,force:true})}}
test('V124 encrypted offline recovery matches metadata and each file hash',()=>temporary(dir=>{
 const backup=encrypt(fixture);assert(!backup.data.includes(Buffer.from('Fictional story')));
 restore(decrypt(backup),dir);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'metadata.json'),'utf8')),fixture.memorial);
 for(const m of fixture.media)assert.equal(hash(fs.readFileSync(path.join(dir,m.path))),m.sha256);
}));
test('V124 tampering or wrong key rejects before extraction',()=>{
 const backup=encrypt(fixture),modified=Buffer.from(backup.data);modified[0]^=1;
 assert.throws(()=>decrypt({...backup,data:modified}));assert.throws(()=>decrypt(backup,crypto.randomBytes(32)));
});
for(const [name,change] of [['bad hash',x=>x.media[2].sha256='bad'],['missing bytes',x=>x.media[2].bytes=''],['traversal',x=>x.media[2].path='../escape.bin'],['duplicate',x=>x.media[2].path=x.media[0].path],['privacy mismatch',x=>x.media[2].is_public=true],['published profile',x=>x.memorial.is_published=true]])test('V124 refuses '+name,()=>temporary(dir=>{const x=structuredClone(fixture);change(x);assert.throws(()=>restore(x,dir));assert.deepEqual(fs.readdirSync(dir),[])}));
