// Public, hand-written help shared by the Family Dashboard and the signed-out guide.
// Search stays in this dialog. Only fixed, authored markup is rendered as HTML.
(() => {
  'use strict';
  const topics = [
    ['Tap & scan', [
      ['I tapped the memorial and nothing happened. What should I try?',
       `<ol>
         <li>Unlock your phone and leave the screen on. Close the camera and your wallet app.</li>
         <li>Hold the top of an iPhone or the back of an Android phone close to the keepsake for a few seconds. Move it slowly across the piece, then hold still. Tap the notification to open the memorial.</li>
         <li>If nothing appears, try again without a thick or magnetic case. Check that your phone supports NFC and that it’s turned on if your phone has a switch.</li>
       </ol>
       <p>Some phones have no NFC reader. If there’s a QR code, scan it with your camera. You can also ask the family for the memorial link.</p>`,
       'touch read reading tap memorial piece phone NFC tag won’t work does not work stopped working headstone plaque medallion sticker scan chip'],
      ['How do I check whether my phone has NFC?',
       `<p>NFC stands for near field communication. It lets a nearby phone read the link inside the keepsake.</p>
       <p><b>iPhone</b> · iPhone XS, XS Max, XR and later models can read tags automatically with the screen awake. Unlock the phone and close Camera or Wallet before trying again.</p>
       <p><b>Android</b> · Search Settings for “NFC” and turn it on. On a Galaxy, look under Connections → NFC and contactless payments. On a Pixel, try Connected devices → Connection preferences → NFC.</p>
       <p>If you can’t find NFC, check the manufacturer’s specifications for your exact model. You can still use the QR code or a shared link.</p>`,
       'compatible compatibility enable turn on setting apple samsung google chip supported reader'],
      ['How do I scan a QR code instead?',
       `<p>Open the Camera app and fit the entire square in view. Hold steady and tap the link that appears. If there’s glare, change the angle or shade the code. Try the phone’s QR scanner if the camera doesn’t recognize it.</p>
       <p>Use the public memorial QR code. Keep the family activation code private.</p>`,
       'barcode tablet ipad no nfc camera blurry'],
      ['The link opens, but the page is blank or won’t load. Why?',
       `<p>If a link appeared, the phone read the tag. Check whether another website loads. If reception is weak, keep the page open and refresh it when you have Wi-Fi or a stronger signal.</p>
       <p>If the page says the memorial is private or unavailable, ask the owner to check its sharing settings.</p>`,
       'internet offline cemetery data connection signal wifi service loading page'],
      ['Why does the page say “private or unavailable”?',
       `<p>Visitors need a published memorial. If you own it, open <b>My Memorials → Public memorial &amp; privacy</b> and check whether it’s published. Also check for a pause under <b>Storage &amp; Upgrades</b>.</p>
       <p>If you’re visiting, ask the family if they’re ready to share. Only the owner should decide when to publish.</p>`,
       'hidden cannot see memorial permission link error'],
      ['What if the wrong memorial opens or the keepsake is damaged?',
       `<p>Stop sharing the link. Contact support with the order reference if you have it, the phone model and whether you tapped or scanned. Leave out private family details and activation codes. If a piece is already mounted, leave it in place while we look into it.</p>`,
       'incorrect different person broken lost replacement']
    ]],
    ['Sign-in & access', [
      ['How do I activate a new keepsake?',
       `<p>Tap the keepsake or scan its QR code. Sign in to the family account you want to use and confirm your email if asked. Reopen the keepsake link, review the agreements, then enter the private code from your card and the name to display.</p>
       <p>For a gift, use the activation link printed on the gift card. Keep the code between you and the person activating the memorial.</p>`,
       'start new activation setup set up first time register'],
      ['My activation code isn’t working. What should I check?',
       `<p>Check that the card goes with this keepsake. Use the private code exactly as printed. If you already activated it, sign in with the original account and look in <b>My Memorials</b>.</p>
       <p>If it still says unavailable, contact support with the wording of the error. Never email the code itself.</p>`,
       'used invalid expired gift already claimed'],
      ['Why is a memorial missing from My Memorials?',
       `<p>Check the email address at the top of the dashboard. <b>My Memorials</b> lists the profiles you own. For a relative’s memorial, use <b>Family Members → Shared with you</b>.</p>
       <p>If it’s missing there too, look under <b>Your invitations</b> and confirm that the owner invited the email you used. Opening a public link alone doesn’t grant editing access.</p>`,
       'disappeared gone lost see cannot find my dashboard signed in empty'],
      ['I forgot my password or haven’t received an email. What now?',
       `<p>On <b>Family Sign In</b>, choose <b>Forgot password?</b> and enter the address you used to register. Check that inbox and its spam or junk folder. Use the latest reset email.</p>
       <p>If you’re waiting for an invitation, sign in with your verified address and check <b>Family Members → Your invitations</b>. You can accept it there.</p>`,
       'login log in reset recover account verification sign in confirmation'],
      ['Do visitors need a family account?',
       `<p>Anyone with a published memorial’s link can see what the owner chose to share. Visitors can light a candle or leave a memory when the owner allows it. Keep your family login and activation card private.</p>`,
       'sign up public view guest account']
    ]],
    ['Story & family', [
      ['Where do I start writing a life story?',
       `<p>Choose <b>Quick Start</b> on Home for a guided first memory. Or open <b>Life Story</b>, choose the right profile and tap <b>Edit Story</b>. Start with one detail, like a saying you still hear in their voice. Choose <b>Save Life Story</b> when you’re ready.</p>`,
       'write biography add edit text'],
      ['Where can I add a milestone or a resting place?',
       `<p>Open <b>Life Story</b> for the timeline. Choose the profile and add an event, such as a wedding or graduation.</p>
       <p>For a cemetery, plot or related memorial, go to <b>My Memorials → Final Resting Place &amp; Related Memorials</b>. Review what visitors can see before sharing a location.</p>`,
       'date map directions address grave gps timeline'],
      ['How do I connect relatives on the family tree?',
       `<p>In <b>Family Tree</b>, choose the profile and use <b>Add Family Member</b> for each person. Choose <b>Connect Family Members</b> to record how two people are related.</p>
       <p>Adding a name to the tree doesn’t send an invitation. To give someone access, use <b>Family Members</b>.</p>`,
       'parent child sibling spouse relationship add person'],
      ['How do I invite someone to help?',
       `<p>Open <b>Family Members</b>, select the memorial you manage, enter the person’s email, choose a role and tap <b>Create invitation</b>. They can sign in with that verified email and select <b>Accept invitation</b>.</p>
       <p>Viewers can read shared content. Contributors and co-managers can also submit written memories. The owner manages editing and approvals in this version.</p>`,
       'invite access contribution permissions share contributor'],
      ['What does a Legacy Guardian do?',
       `<p>Under <b>Family Members</b>, the owner can nominate a trusted family member to request a future review of ownership. The person needs to accept. Accepting the role leaves the current owner in control.</p>`,
       'transfer succession inherit passing away']
    ]],
    ['Photos, video & voice', [
      ['How do I change the main portrait?',
       `<p>Open <b>My Memorials</b>. Beside the right name, tap <b>Add Photo</b> or <b>Change Photo</b>, then use <b>Adjust Portrait</b> to frame the picture. Check the featured portrait setting under <b>Public memorial &amp; privacy</b>.</p>`,
       'crop face picture image profile photo'],
      ['How do I add photos or a video?',
       `<p>Open <b>Photos, Videos &amp; Voice</b> and check the selected profile. Tap <b>Add Photos</b> or <b>Add Video</b>. Leave the page open until the upload finishes, then open the new item to check it.</p>`,
       'gallery pictures upload media'],
      ['Why won’t my video upload?',
       `<p>Choose an MP4, MOV or WebM file up to 50 MB. For a larger video, save a shorter copy and keep the original. Check available space under <b>Storage &amp; Upgrades</b> and try again on a steady connection.</p>`,
       'movie file format too big large limit failed error'],
      ['How can I record a voice memory?',
       `<p>Choose <b>Photos, Videos &amp; Voice → Add Voice Memory</b>. Select an existing recording or record one if your browser offers that option. Allow microphone access if prompted. Play it back and tap <b>Save Voice Memory</b>.</p>
       <p>If recording isn’t available, try uploading an M4A or MP3 file from your phone.</p>`,
       'audio sound microphone voice memo'],
      ['The video plays but I can’t hear anything. What can I do?',
       `<p>Tap play and check the speaker control on the player. Turn up media volume while it plays and check whether sound is going to Bluetooth headphones. Play the original file on your phone to confirm it has sound.</p>`,
       'mute muted silent audio no sound volume']
    ]],
    ['Privacy & visitors', [
      ['How do I preview, publish or unpublish a memorial?',
       `<p>In <b>My Memorials</b>, choose <b>Preview My Memorial</b>. Under <b>Public memorial &amp; privacy</b>, review the sections, select <b>Save visibility settings</b>, then choose <b>Publish memorial</b> when ready. Open the public link while signed out to check the visitor view.</p>
       <p>Use <b>Unpublish memorial</b> to stop new public visits. People may still have copies they saved.</p>`,
       'make public private hide sharing live'],
      ['Why can’t visitors see a photo, video or recording?',
       `<p>In <b>My Memorials → Public memorial &amp; privacy</b>, check both the category and the individual file. Save the category settings, then confirm the file is selected. The featured portrait and cover photo have separate controls. Check the published link signed out.</p>`,
       'missing media gallery public visible audio'],
      ['Can I keep living relatives off the public tree?',
       `<p>Open <b>Public memorial &amp; privacy → Family Tree privacy</b>. You can hide the whole tree or review each person individually. Ask before sharing someone’s personal details. Check the visitor view after any changes.</p>`,
       'private names hide family tree relatives'],
      ['Someone left a memory. How do I approve it?',
       `<p>Go to <b>My Memorials → Visitor Activity</b>, or use <b>Review visitor activity</b> on the notification. Read the pending message before choosing <b>Approve</b> or <b>Decline</b>. A submission stays out of public view until approved.</p>`,
       'comment message visitor moderation review tribute'],
      ['How do I turn candles or visitor memories on or off?',
       `<p>Go to <b>My Memorials → Public memorial &amp; privacy</b>. Choose <b>Allow candles</b> or <b>Allow visitor memories</b> and tap <b>Save visibility settings</b>. Check the public page while signed out.</p>`,
       'light candle leave memory disable enable'],
      ['Why didn’t I get a phone notification?',
       `<p>Check <b>Notifications</b> in your dashboard first. In <b>Account Settings</b>, review your push choices, save preferences and choose <b>Enable Phone Notifications</b> on this phone. Allow alerts if asked, then use <b>Send Test Push</b>.</p>
       <p>On an iPhone or iPad, add the site to your Home Screen, open it from there and sign in before enabling alerts.</p>`,
       'alerts push birthday reminder settings']
    ]],
    ['Storage & renewal', [
      ['How do I renew or pay for several years?',
       `<p>Open <b>Storage &amp; Upgrades</b> and find the memorial under annual preservation. Check its name, next renewal date and annual fee. Choose <b>Review renewal or prepay years</b> to review the options.</p>
       <p>This test site takes no payments. Never email card numbers or bank details.</p>`,
       'renewing renewal annual fee payment cost price bill preservation due'],
      ['What if my memorial is paused or I already paid?',
       `<p>Check the next renewal date in <b>Storage &amp; Upgrades</b>. If viewing and uploads are paused, the owner can choose <b>Reactivate memorial</b> to review the next step. You can still download a backup.</p>
       <p>If you already paid and the date looks wrong, contact support with the order reference before paying again.</p>`,
       'late suspended overdue expired payment renewal receipt'],
      ['How much storage do I have left?',
       `<p>Open <b>Storage &amp; Upgrades</b> and choose the profile. Review used and available space before adding a large file. Keepsakes linked to the same memorial share its storage allowance.</p>`,
       'full capacity limit plan space upgrade'],
      ['Can I download a copy of the whole memorial?',
       `<p>In <b>My Memorials</b>, check the name and choose <b>Download Memorial Backup → Prepare memorial backup</b>. Prepare part 1 and download its ZIP before preparing the next part. Save every part together.</p>
       <p>Keep this unencrypted copy in a private place. Make a new backup after important edits. Changes won’t sync to an older copy.</p>`,
       'export save files offline backup archive'],
      ['How do I check the files in my backup?',
       `<p>On your iPad, open Files and tap the downloaded ZIP to unpack it. Check the memorial name and story in <b>Memorial.txt</b>. Open the <b>media</b> folder and try a photo, video and voice recording if included.</p>
       <p>If files are missing, check the media index and the number of parts. Confirm you chose the right memorial and downloaded each part.</p>`,
       'small zip missing extract unzip photos recordings archive']
    ]]
  ];

  const words = value => value.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]+/g) || [];
  const common = new Set('a an and are can cant could do does doesnt for from have help how i in is it its me my no not of on or the to what when where why with wont work'.split(' '));
  const guide = document.querySelector('a#help');

  function open(parent, trigger) {
    if (parent.querySelector('.fh-dialog[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'fh-dialog';
    dialog.setAttribute('aria-labelledby', 'fh-title');
    dialog.innerHTML = `
      <div class="fh-head">
        <div class="fh-line">
          <h2 id="fh-title" tabindex="-1" autofocus>How can we help?</h2>
          <button type="button" aria-label="Close help" class="fh-close">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg>
          </button>
        </div>
        <div class="fh-search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input type="search" aria-label="Search all help topics" placeholder="Search NFC, photos, fees…" maxlength="120" autocomplete="off">
          <button type="button" hidden>Clear</button>
        </div>
      </div>
      <div class="fh-body">
        <div class="fh-topics" role="group" aria-label="Help topics"></div>
        <select aria-label="Help topic"></select>
        <div class="fh-results">
          <h3 role="status" aria-live="polite" aria-atomic="true"></h3>
          <div class="fh-list"></div>
        </div>
      </div>
      <div class="fh-bottom">
        <a class="fh-guide" href="./family-guide.html#questions" target="_blank" rel="noopener">Family guide &amp; FAQs ↗</a>
        <a href="mailto:support@beyondthedates.life">support@beyondthedates.life</a>
      </div>`;

    const find = selector => dialog.querySelector(selector);
    const search = find('input');
    const clear = find('.fh-search button');
    const menu = find('.fh-topics');
    const select = find('select');
    const results = find('.fh-results');
    const list = find('.fh-list');
    const status = find('h3');
    const close = () => dialog.close();
    find('.fh-close').onclick = close;
    if (trigger === guide) {
      const link = find('.fh-guide');
      link.href = '#questions';
      link.removeAttribute('target');
      link.onclick = close;
      link.textContent = 'More family FAQs';
    }

    let current = 0;
    const rows = [];
    topics.forEach(([name, questions], index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.onclick = () => choose(index);
      menu.append(button);
      select.add(new Option(name, String(index)));
      for (const [question, answer, keywords] of questions) {
        const entry = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = question;
        const copy = document.createElement('div');
        copy.innerHTML = answer;
        entry.append(summary, copy);
        const title = words(question + ' ' + keywords).join(' ');
        rows.push({entry, index, title, body: words(copy.textContent).join(' ')});
      }
    });
    const all = new Option('Search results', 'all');
    all.disabled = true;
    select.add(all);
    select.onchange = () => choose(Number(select.value));
    function choose(index) {
      current = index;
      search.value = '';
      update();
    }
    function update() {
      const query = words(search.value);
      const terms = query.filter(word => !common.has(word));
      const match = terms.length ? terms : query;
      const searching = !!match.length;
      clear.hidden = !search.value;
      select.value = searching ? 'all' : String(current);
      all.hidden = !searching;
      Array.from(menu.children).forEach((b, i) => b.setAttribute('aria-pressed', String(!searching && current === i)));
      const visible = searching
        ? rows.filter(row => match.every(t => row.title.includes(t) || row.body.includes(t)))
          .sort((a, b) => match.filter(t => b.title.includes(t)).length - match.filter(t => a.title.includes(t)).length)
        : rows.filter(row => row.index === current);
      for (const {entry} of visible) entry.open = false;
      list.replaceChildren(...visible.map(row => row.entry));
      status.classList.toggle('fh-count', searching);
      status.textContent = searching
        ? visible.length + (visible.length === 1 ? ' answer' : ' answers') + ' across all topics'
        : topics[current][0];
      if (!visible.length) {
        const tip = document.createElement('p');
        tip.textContent = 'Try a shorter search like “tap” or “backup”, choose a topic, or email us below. Please leave out passwords and activation codes.';
        list.append(tip);
      }
      results.scrollTop = 0;
    }
    search.oninput = update;
    clear.onclick = () => { choose(current); search.focus(); };
    update();
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (trigger.isConnected) trigger.focus({preventScroll: true});
    }, {once: true});
    parent.append(dialog);
    dialog.showModal();
    find('#fh-title').focus({preventScroll: true});
  }

  window.BTDFamilyHelp = {open};
  if (guide) {
    guide.setAttribute('aria-haspopup', 'dialog');
    guide.onclick = e => { e.preventDefault(); open(document.body, guide); };
    if (location.hash === '#help') open(document.body, guide);
  }
})();
