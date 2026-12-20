// The same section runs on the staging home page and its standalone review page.
(() => {
  'use strict';
  const section = document.getElementById('in-action');
  if (!section) return;
  const heading = section.querySelector('h1') ? 'h1' : 'h2';
  const bell = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 10a7 7 0 0 0-14 0c0 6-2.4 6-2.4 7.5h18.8C21.4 16 19 16 19 10ZM10 20.5a2.5 2.5 0 0 0 4 0M12 1.5V3"/></svg>`;
  section.innerHTML = `
  <div class="story-content">
    <div class="story-intro">
      <div class="story-kicker">
        <svg viewBox="0 0 84 24" width="84" height="24" aria-hidden="true">
          <path d="M1 13H28l4-4 4 8 6-15 6 20 5-12 3 3h27" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.45"/>
        </svg>
        A family story
      </div>
      <${heading} id="story-title">See Beyond the Dates <em>in Action</em></${heading}>
    </div>
    <div class="story-media">
      <div class="story-screen">
        <video hidden controls playsinline preload="none" poster="./in-action.webp" aria-label="Saturday Mornings, a captioned fictional memorial story" src="./saturday-mornings.mp4?v=117b"></video>
        <a class="story-play" href="./saturday-mornings.mp4?v=117b" aria-label="Play Saturday Mornings, 26 seconds">
          <img width="1536" height="1024" src="./in-action.webp" alt="A phone held beside a gold dove keepsake on a headstone">
          <span class="story-overlay">
            <span class="story-icon"><svg aria-hidden="true" viewBox="0 0 24 24" width="25" height="25" fill="currentColor"><path d="M6 4a1 1 0 0 1 1.5-.87l13 8a1 1 0 0 1 0 1.74l-13 8A1 1 0 0 1 6 20Z"/></svg></span>
            <span><strong>Saturday Mornings</strong><span class="story-time">Play film &nbsp; · &nbsp; 0:26</span></span>
          </span>
        </a>
      </div>
      <p class="story-error" role="alert" hidden>Playback was interrupted. <a href="./saturday-mornings.mp4?v=117b">Open the film directly</a> or read the transcript below.</p>
      <div class="story-caption">
        <span>Fictional memorial · Illustrative keepsake · AI voice</span>
        <details>
          <summary>Transcript</summary>
          <div>
            <p>A visitor holds a phone near a gold dove on a headstone and taps the notification. James Williams’s memorial opens. The visitor selects Voice memories.</p>
            <p>In the photos, James and his grandson fish together and the family gathers on the porch. Over soft music, James says, “You know, we never did catch much that summer. But every Saturday, there you were on the porch, all ready to go. Those mornings with you, that’s what I remember.”</p>
          </div>
        </details>
      </div>
    </div>
    <div class="story-invite">
      <p>One tap on the dove opens James’s memorial. For his grandson, it’s a chance to hear Grandpa tell their fishing story one more time.</p>
      <button type="button" class="story-gold story-open" aria-haspopup="dialog">${bell} Notify Me When Orders Open</button>
      <small>One email when ordering opens.</small>
    </div>
  </div>
  <dialog class="story-dialog" aria-labelledby="signup-heading" aria-describedby="signup-info">
    <button class="story-close" type="button" aria-label="Close notification preview">×</button>
    <div class="story-signup">
      <h2 id="signup-heading">Notify me when orders open</h2>
      <p id="signup-info">Try this with the sample address below. This preview won’t save an address or send mail.</p>
      <form method="dialog" autocomplete="off">
        <label for="story-email">Sample email address</label>
        <input type="email" id="story-email" required value="visitor@example.com" maxlength="64" pattern="[A-Za-z0-9._+]+@example[.]com" title="Use a sample address ending in @example.com" aria-describedby="story-hint" autocapitalize="none" spellcheck="false">
        <small id="story-hint">Use an address ending in @example.com.</small>
        <label class="story-check"><input type="checkbox" required> Email me once when orders open.</label>
        <button class="story-gold" type="submit">${bell} Notify Me</button>
      </form>
    </div>
    <div class="story-done" hidden>
      <h2 id="story-finished" tabindex="-1">Thanks for your interest.</h2>
      <p id="story-receipt">That’s how signing up will work. This was a test. No address was saved and no email was sent.</p>
      <button class="story-gold" type="button">Done</button>
    </div>
  </dialog>`;

  const q = selector => section.querySelector(selector);
  const movie = q('video');
  const play = q('.story-play');
  const error = q('.story-error');
  const dialog = q('dialog');
  const form = q('form');
  function showPoster(failed) {
    const focused = document.activeElement === movie;
    movie.hidden = true;
    play.hidden = false;
    error.hidden = !failed;
    if (focused) play.focus({preventScroll:true});
  }
  play.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || movie.error) return;
    event.preventDefault();
    error.hidden = true;
    play.hidden = true;
    movie.hidden = false;
    if (movie.ended) movie.currentTime = 0;
    movie.focus({preventScroll:true});
    movie.play().catch(() => showPoster(true));
  });
  movie.addEventListener('ended', () => showPoster(false));
  movie.addEventListener('error', () => showPoster(true));
  function resetSignup() {
    form.reset();
    q('.story-done').hidden = true;
    q('.story-signup').hidden = false;
    dialog.setAttribute('aria-labelledby','signup-heading');
    dialog.setAttribute('aria-describedby','signup-info');
  }
  q('.story-open').addEventListener('click', () => {
    movie.pause();
    resetSignup();
    dialog.showModal();
    q('.story-check input').focus({preventScroll:true});
  });
  q('.story-close').addEventListener('click', () => dialog.close());
  q('.story-done button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', resetSignup);
  // Preview only. Deliberately no form destination, network request or client storage.
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    form.reset();
    q('.story-signup').hidden = true;
    q('.story-done').hidden = false;
    dialog.setAttribute('aria-labelledby','story-finished');
    dialog.setAttribute('aria-describedby','story-receipt');
    q('#story-finished').focus();
  });
  window.addEventListener('pagehide', () => {
    movie.pause();
    if (dialog.open) dialog.close();
    resetSignup();
  });
})();
