// Offline reference gate for reviewing the existing Gmail automation policy.
// It never connects to Gmail, sends messages or decides a specific account action.
const {test}=require('node:test'),assert=require('node:assert/strict');
const support='support@beyondthedates.life', business='beyondthedates.life@gmail.com';
const gate=m=>{
 const addr=s=>typeof s==='string'&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s);
 const norm=s=>String(s||'').trim().toLowerCase();
 if(!m.eventId||m.eventId!==m.id||norm(m.mailbox)!==business||!m.labels?.includes('INBOX')||
    m.labels.some(x=>['SENT','DRAFT','SPAM','TRASH'].includes(x)))return 'ignore';
 if(m.to?.length!==1||norm(m.to[0])!==support||m.cc?.length||m.bcc?.length)return 'ignore';
 if(!addr(m.from)||[support,business].includes(norm(m.from))||/no.?reply|mailer-daemon|postmaster/i.test(m.from)||
    m.replyTo&&norm(m.replyTo)!==norm(m.from)||m.autoSubmitted&&norm(m.autoSubmitted)!=='no'||
    m.listMail||m.suppress||m.bounce||m.failedAuth||m.emptyReturnPath)return 'ignore';
 if(m.threadCount!==1||m.sentAlready||m.draftExists||m.references||m.inReplyTo||/^\s*(re|fwd?|aw):/i.test(m.subject||''))return 'ignore';
 if(!m.aliasVerified||!m.authKnown||!m.text||m.attachments||m.sensitive||m.accountSpecific||m.mixedIntent)return 'human';
 if(!['renewal_info','activation_info','nfc_info','qr_info','preview_info','ordering_info'].includes(m.intent))return 'human';
 return 'eligible_for_review';
};
const fixture={mailbox:business,eventId:'fixture-id',id:'fixture-id',labels:['INBOX'],to:[support],cc:[],bcc:[],from:'family@example.invalid',threadCount:1,aliasVerified:true,authKnown:true,text:'How much is preservation?',intent:'renewal_info'};
test('V122 permitted topics but never sends',()=>{
 for(const intent of ['renewal_info','activation_info','nfc_info','qr_info','preview_info','ordering_info'])assert.equal(gate({...fixture,intent}),'eligible_for_review');
});
for(const [name,patch] of Object.entries({
 'wrong mailbox':{mailbox:'private@example.invalid'},'event ID absent':{eventId:''},'event ID mismatch':{eventId:'different'},'old sent':{labels:['INBOX','SENT']},
 'cc recipient':{cc:['second@example.invalid']},'bcc recipient':{bcc:['second@example.invalid']},'extra to':{to:[support,'second@example.invalid']},
 'direct Gmail not support alias':{to:[business]},'auto message':{autoSubmitted:'auto-replied'},'no reply sender':{from:'noreply@example.invalid'},'self':{from:support},
 'different reply-to':{replyTo:'another@example.invalid'},'bulk mail':{listMail:true},'bounce':{bounce:true},'spoof':{failedAuth:true},'empty return path':{emptyReturnPath:true},
 'reply':{threadCount:2},'re subject':{subject:'Re: renewal'},'references':{references:true},'already sent':{sentAlready:true},'existing draft':{draftExists:true}
}))test('V122 ignore '+name,()=>assert.equal(gate({...fixture,...patch}),'ignore'));
for(const [name,patch] of Object.entries({'unverified alias':{aliasVerified:false},'unclear auth':{authKnown:false},'missing text':{text:''},'attachment':{attachments:true},'sensitive':{sensitive:true},'account specific':{accountSpecific:true},'mixed request':{mixedIntent:true},'unsupported intent':{intent:'refund'}}))test('V122 escalate '+name,()=>assert.equal(gate({...fixture,...patch}),'human'));
