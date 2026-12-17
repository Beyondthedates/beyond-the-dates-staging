// Private rehearsal, deliberately detached from the site SDK, card collection and real accounts.
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const examples={
  renew:'Yes, I’d like to reactivate my Beyond the Dates memorial.',
  auto:'I would like to reactivate my memorial and set up automatic payments.',
  info:'Do all our keepsakes share one fee?',
  issue:'I already paid for the renewal and our memorial still won’t open.',
  own:''
 };
 let step='new',intent=null;
 function describe(title,detail){$('title').textContent=title;$('detail').textContent=detail}
 function clear(){
  step='new';intent=null;$('verify').textContent='Simulate owner sign-in';
  for(const id of ['handoff','cancel','verify','response'])$(id).hidden=true;
  $('auto').checked=$('auto').disabled=false;$('outcome').value='confirmed';
  $('result').textContent=$('draft').textContent='';
  $('status').textContent='Suspended';$('status').className='';
  $('scan').textContent='This memorial is temporarily unavailable.';
  $('balance').textContent='The family can still sign in and download a backup.';
  describe('Review the request','Preview the reply to see the next step. No messages or account details leave this page.');
 }
 function preview(){
  clear();
  const answer=window.BTDRenewal?.triage($('message').value,$('channel').value);
  if(!answer){describe('Please refresh','The reply preview did not load. No action was taken.');return}
  intent=answer;$('response').hidden=false;
  $('label').textContent={renew:answer.route==='phone'?'Phone script':'Email draft',info:'Plan information',person:'Needs a person',sensitive:'Privacy check'}[answer.intent];
  $('draft').textContent=answer.reply;
  if(answer.intent==='renew'){
    step='match';$('verify').hidden=false;
    describe('Verify the owner','An email or a call alone cannot restore a memorial. Simulate a successful sign-in by the person who manages it.');
  }else if(answer.intent==='info'){
    describe('Information only','A question about fees or storage does not start a renewal. No payment request is prepared.');
  }else{
    if(answer.intent==='sensitive')$('message').value='';
    describe('Refer to a team member','Pause the payment process. Verify the situation privately before acting.');
  }
 }
 function load(){ $('message').value=examples[$('sample').value];if(!$('message').value){clear();$('message').focus()}else preview() }
 $('sample').onchange=load;
 $('preview').onclick=preview;
 $('channel').onchange=preview;
 $('message').oninput=()=>{$('sample').value='own';clear()};
 $('reset').onclick=()=>{$('channel').value='email';$('sample').value='renew';load();$('channel').focus()};
 $('verify').onclick=()=>{
  if(step!=='match'||intent?.intent!=='renew')return;
  step='verified';$('verify').hidden=true;$('handoff').hidden=false;
  const phone=intent.route==='phone';
  describe(phone?'Secure phone keypad':'Secure payment link',phone?
    'The payment provider would take over the call. Voice assistance and recording would stop before the caller entered any numbers.':
    'The verified owner would open a secure page hosted by the payment provider. No card details go into an email or a chat.');
  $('consent').hidden=!intent.auto;
  $('result').textContent='Rehearsal only. No payment details are needed.';
 };
 $('apply').onclick=()=>{
  if(!['verified','pending'].includes(step))return;
  const outcome=$('outcome').value;
  if(outcome==='pending'){
    step='pending';$('auto').disabled=true;
    describe('Waiting for confirmation','No second payment is needed. Choose a final result below to finish this same example.');
    $('result').textContent='Access stays paused. No new charge or automatic renewal.';return;
  }
  if(!['confirmed','cancelled','declined'].includes(outcome))return;
  $('handoff').hidden=true;
  if(outcome!=='confirmed'){
    step='stopped';
    describe(outcome==='declined'?'Payment declined':'Payment cancelled','Access remains paused. The family can try again after verification. Its memories have been preserved.');
    $('result').textContent='No automatic payment was set up.';$('verify').hidden=false;
    $('verify').textContent='Restart verification';
    $('auto').checked=$('auto').disabled=false;$('outcome').value='confirmed';step='match';return;
  }
  step='complete';
  const enroll=intent.auto&&$('auto').checked;
  $('status').textContent='Active';$('status').className='paid';
  describe('Access restored','One simulated $10 renewal restored the original sharing settings for all six keepsakes. A private memorial would stay private.');
  $('result').textContent=enroll?'Example only · The next $10 renewal is set for the next anniversary.':'One-time example only. Automatic renewal is off.';
  $('cancel').hidden=!enroll;
  $('scan').textContent='All six keepsakes open the family’s published memorial.';
  $('balance').textContent='A visitor sees no billing details. No money was collected.';
 };
 $('cancel').onclick=()=>{
  if(step!=='complete'||$('cancel').hidden)return;
  $('cancel').hidden=true;$('auto').checked=false;$('result').textContent='Future renewals cancelled in this example. Access stays active through the paid term.';
 };
 load();
})();