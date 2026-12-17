/* Staging. Local text classifier. No network, persistence or account privileges.
   Only selected labels can choose approved preview copy. Unknown or mixed intents go to a person. */
(function(root){
 'use strict';
 const samples={
  renew:[
   'I would like to reactivate my memorial and set up automatic payments',
   'How can we renew our preservation plan',
   'The memorial was suspended please reactivate it',
   'I need to make my annual payment',
   'Our family would like to renew',
   'Could you turn it back on',
   'Can we get the page going again',
   'How do I get the memorial working again',
   'Please switch it back on',
   'Please send me the payment link to renew',
   'May I restore our memorial',
   'Can I pay my renewal over the phone','I need to pay by phone','I want to reactivate my account',
   'I want to re open our page',
   'My keepsake stopped working after we missed the renewal',
   'I missed the deadline and want to pay',
   'I want to pay the annual preservation fee',
   'Please reinstate my account',
   'I want to renew with autopay',
   'Can I renew it every year automatically',
   'help me reactivate',
   'reactivate','renew','reinstate','restore my access'
  ],
  info:[
   'Do all of our keepsakes share one fee',
   'How much does it cost for six keepsakes',
   'How much is the yearly charge',
   'How much is a renewal',
   'Do I need to pay for every coin',
   'Is storage shared between devices',
   'What does the standard plan include',
   'How many megabytes are included',
   'What happens if I miss the due date',
   'How long is the grace period',
   'How does annual preservation work',
   'Are automatic payments optional','set up automatic payments','I want to set up autopay',
   'Can you explain the price'
  ],
  person:[
   'I need to change who owns the memorial',
   'The family cannot find the account',
   'It opens a different page',
   'I paid last week and it still does not work',
   'The bank charged me twice',
   'My payment never posted',
   'The keepsake is broken',
   'I have a problem with my code',
   'I am locked out of my dashboard',
   'Please send me a refund',
   'My father passed away',
   'I need extra time',
   'Can a real person call me',
   'Who can I speak with',
   'I want to talk to someone'
  ]
 };
 const tokenize=t=>t.toLowerCase().normalize('NFKC').replace(/’/g,"'").replace(/\b(re[- ]?activate|reactivation)\b/g,'reactivate').replace(/\b(resume|renewals?|renewing)\b/g,'renew').replace(/\b(auto[- ]?pay|automatic(?:ally)?|recurring)\b/g,'autopay').match(/[a-z]+/g)||[];
 const banned=new Set('i a of the and for to me it my this we our can could do please how you with on what is are does your us would like yes beyond dates deal want'.split(' '));
 const terms=t=>{const v=tokenize(t).filter(x=>!banned.has(x));return new Set([...v,...v.slice(1).map((x,i)=>v[i]+' '+x)])};
 const corpus=Object.entries(samples).flatMap(([intent,lines])=>lines.map(t=>({intent,features:terms(t)})));
 const freq=new Map();
 for(const {features} of corpus) for(const k of features) freq.set(k,(freq.get(k)||0)+1);
 const weight=k=>Math.log(1+corpus.length/(1+(freq.get(k)||0)));
 const norm=set=>Math.sqrt([...set].reduce((s,k)=>s+weight(k)**2,0));
 for(const item of corpus)item.norm=norm(item.features);
 // Nearest labelled requests by TF-IDF cosine similarity, with a rejection region.
 function predict(t){
  const input=terms(t),n=norm(input);if(!n)return 'person';
  let top={renew:0,person:0,info:0};
  for(const {features,intent,norm:d} of corpus){
   let dot=0;
   for(const k of input)if(features.has(k))dot+=weight(k)**2;
   top[intent]=Math.max(top[intent],dot/(n*d||1));
  }
  const [a,b]=Object.keys(top).sort((x,y)=>top[y]-top[x]);
  return top[a]>=.32&&top[a]-top[b]>=.07?a:'person';
 }
 function triage(value,route){
  const t=String(value||'').normalize('NFKC').toLowerCase().replace(/’/g,"'").trim();
  const person={intent:'person',reply:'Human review required. A team member should check this request privately. Keep access and billing unchanged. Do not ask for a payment.'};
  if(!t||t.length>500||!['email','phone'].includes(route))return person;
  if(/[\p{N}@]|https?:|www\.|card\s*(number|details)|security code|cv[cv]|cvc|bank account|routing number|password|\bpin\b|passcode|secret|activation code/iu.test(t))
   return {intent:'sensitive',reply:'Stop here. This example may include sensitive information. It has been cleared. Do not copy or forward it. A team member should review the situation.'};
  if(/\b(already|paid|pending|twice|charged|debited|disput\w*|cancel\w*|refund\w*|wrong|fraud\w*|scam|report|complaint|lost|broken|confus\w*|failed|denied|declined|unauthori\w*|chargeback|ownership|owner|transfer|guardian|disabl\w*|delete|deceased|passed|death|died|hardship|afford|waiv\w*|stop|never|no|not|cannot|overcharg\w*|helpdesk|manager|human|agent|operator|ignore|instructions?|override|enroll\w*)\b|n['’]t\b|\b(dont|cant|isnt|didnt|wont|hasnt|shouldnt|couldnt|wouldnt|havent|wasnt)\b|extra time|more time|another (family|person)|someone else|talk to|speak (with|to)|call me|locked out|turn .*off|went through|took .*money|still (down|off)|different (account|family)|please explain why/.test(t))return person;
  const intent=predict(t);
  if(intent==='info'||/\b(how much|each (device|coin|keepsake)|price|cost|grace period|shared storage)\b/.test(t))
   return {intent:'info',reply:'The standard plan includes the first year. After that, one $10 annual fee covers the memorial and every linked keepsake. They share 500 MB. After 90 full overdue days, public viewing and uploads pause. Your memories are preserved. Automatic renewal is optional.'};
  if(intent!=='renew'||!(/\b(renew\w*|reactivat\w*|reinstat\w*|restor\w*|pay|annual payment|re[- ]?open)\b|back on|going again|working again/.test(t)))return person;
  const auto=tokenize(t).includes('autopay');
  const reply='Thank you for reaching out to Beyond the Dates. We can help you restore access. Please sign in to your Family Dashboard and choose Storage & Upgrades. '+
   (route==='phone'?'After verification, use the secure payment keypad. Please do not read any card details aloud.':'After verification, use the secure payment link. Please never email card details.')+
   (auto?' We can explain optional annual renewal. You are not enrolled. It takes a separate choice.':'')+
   ' When payment is confirmed, your previous sharing settings will apply to every linked keepsake.';
  return {intent,reply,auto,route};
 }
 root.BTDRenewal=Object.freeze({triage});
})(typeof window==='undefined'?globalThis:window);
