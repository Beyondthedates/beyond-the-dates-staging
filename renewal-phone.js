// Staging only. No permission prompts, enrollment, automatic sends or account changes.
(() => {
  'use strict';
  let busy = false;
  const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
  function ready(worker) {
    if (!worker) return Promise.resolve(false);
    return new Promise(resolve => {
      const ports = new MessageChannel();
      function done(ok) { clearTimeout(timer); ports.port1.close(); resolve(ok); }
      const timer = setTimeout(() => done(false), 500);
      ports.port1.onmessage = e => done(e.data === 'btd-renewal-ready-v1');
      try { worker.postMessage('btd-renewal-check-v1', [ports.port2]); }
      catch { done(false); }
    });
  }

  async function currentSubscription() {
    if (!/\biPhone\b/i.test(navigator.userAgent) ||
        !(navigator.standalone || window.matchMedia('(display-mode: standalone)').matches)) {
      throw Error('Open Beyond the Dates from the Home Screen on your iPhone to send this test.');
    }
    const setup = 'Go to Account Settings, then tap Enable Phone Notifications on this iPhone.';
    if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) throw Error(setup);
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.pushManager || reg.scope !== new URL('./', location.href).href ||
        !await reg.pushManager.getSubscription()) throw Error(setup);
    if (!await ready(reg.active)) {
      await reg.update();
      for (let i = 0; i < 10; i++) {
        if (await ready(reg.active)) break;
        if (i === 9) throw Error('The new alert format is still loading. Reopen the app before testing.');
        await pause(250);
      }
    }
    const sub = await reg.pushManager.getSubscription();
    if (!sub) throw Error(setup);
    return sub.toJSON();
  }

  const errors = {
    iphone: 'Use the Home Screen app on your iPhone.',
    device: 'In Account Settings, tap Enable Phone Notifications on this iPhone, then try again.',
    expired: 'In Account Settings, disconnect this device, then enable phone notifications again.',
    signin: 'Sign back in to the Family Dashboard on this iPhone.',
    owner: 'Reopen the memorial in the account that owns it.',
    limit: 'Test limit reached. Please wait an hour before trying again.',
    unconfirmed: 'Delivery is uncertain. Check Notification Center before trying again.',
    unavailable: 'The staging push service is unavailable. Please try again later.'
  };
  window.btdRenewalTests = (card, cycle, client, current) => {
    const add = (parent, name, label) => {
      const n = document.createElement(name);
      n.textContent = label;
      parent.appendChild(n);
      return n;
    };
    const panel = add(card, 'details', '');
    panel.className = 'renewal-phone-tests';
    panel.style.cssText = 'margin:12px 0 2px;padding:12px 14px;border:1px solid #cdb993;border-radius:12px';
    const title = add(panel,'summary','Test renewal alerts');
    title.style.cssText = 'cursor:pointer;font-weight:600;line-height:1.5;padding:6px 0';
    add(panel, 'p', 'Tap one example at a time. Each sends one TEST alert to this iPhone only. Your memorial, due date and reminder settings stay the same. No payment is needed.');
    const list = add(panel,'div','');
    list.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr);gap:9px';
    const status = add(panel,'p','');
    status.setAttribute('role','status');
    status.className='dash-note';
    for (const [stage,label] of [['before30','30 days before'],['today','Due today'],['late14','14 days past due']]) {
      const button = add(list,'button',label);
      button.type='button';
      button.className='btn outline';
      button.style.cssText='margin:0;width:100%;min-height:44px;white-space:normal';
      button.onclick=async () => {
        if (!current() || !panel.isConnected || busy || button.disabled) return;
        busy=true;
        button.disabled=true;
        status.textContent='Checking this iPhone…';
        let pending=false;
        try {
          const subscription=await currentSubscription();
          if (!current() || !panel.isConnected) return;
          status.textContent='Requesting one test alert…';
          pending=true;
          const r=await client.functions.invoke('staging-renewal-test',{body:{cycle,stage,subscription}});
          if (!current() || !panel.isConnected) return;
          let code=r.data?.code;
          if(r.error){
            try { code=(await r.error.context.json()).code; } catch { code='unconfirmed'; }
          }
          if (r.error || r.data?.ok!==true || code!=='accepted') {
            status.textContent=Object.hasOwn(errors,code) ? errors[code] : errors.unconfirmed;
            return;
          }
          button.textContent=label+' ✓';
          button.dataset.accepted='yes';
          status.textContent='Apple accepted the “'+label+'” test. Check Notification Center on this iPhone. No payment was taken.';
        } catch (err) {
          status.textContent=pending ? errors.unconfirmed :
            (/^(Open Beyond|Go to Account|The new alert)/.test(err.message||'') ? err.message : 'Check the connection and open the app from your iPhone Home Screen.');
        } finally {
          busy=false;
          button.disabled=button.dataset.accepted==='yes';
        }
      };
    }
  };
})();
