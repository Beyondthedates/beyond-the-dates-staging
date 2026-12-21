// This route has no account client, storage layer or network API. The live DOM
// is built only after Begin, outside the serializable document and form history.
(() => {
  'use strict';
  const welcome = document.getElementById('welcome');
  const begin = document.getElementById('begin');
  const host = document.getElementById('session');
  const root = host.attachShadow({mode: 'open'});
  const style = document.querySelector('link[rel=stylesheet]').cloneNode();
  const exit = document.getElementById('exit');
  let session;

  function clear() {
    session?.dispose();
    session = null;
    while (root.lastChild && root.lastChild !== style) root.lastChild.remove();
    host.hidden = true;
    welcome.hidden = false;
    exit.textContent = 'Back to home';
  }
  function leave(destination) {
    if (session && !confirm('This clears the entire preview, including any voice recording. Nothing will be saved. Continue?')) return;
    clear();
    if (destination) location.assign(destination);
    else document.getElementById('intro').focus();
  }
  exit.onclick = () => leave('./');
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', e => { if (e.persisted) clear(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) session?.quiet();
  });
  window.addEventListener('keydown', e => {
    if (session && (e.ctrlKey || e.metaKey) && ['s', 'p'].includes(e.key.toLowerCase())) e.preventDefault();
  });
  host.addEventListener('contextmenu', e => {
    if (!['INPUT', 'TEXTAREA'].includes(e.composedPath()[0].tagName)) e.preventDefault();
  });
  host.addEventListener('dragstart', e => e.preventDefault());
  // A dropped file must never replace the preview with a file viewer.
  for (const event of ['dragover', 'drop']) document.addEventListener(event, e => {
    if (e.dataTransfer?.files.length || Array.from(e.dataTransfer?.types || []).includes('Files')) e.preventDefault();
  });

  clear();
  style.onload = () => { begin.disabled = false; };
  style.onerror = () => { begin.textContent = 'Refresh to try again'; };
  root.append(style);
  begin.onclick = () => {
    if (session) return;
    root.append(document.getElementById('builder').content.cloneNode(true));
    welcome.hidden = true;
    host.hidden = false;
    exit.textContent = 'Exit preview';
    session = createSession();
  };

  const formats = {
    photo: ['image/jpeg','image/png','image/webp','image/heic','image/heif'],
    video: ['video/mp4','video/quicktime','video/webm'],
    voice: ['audio/mp4','audio/x-m4a','audio/m4a','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/webm','audio/ogg']
  };
  // Some mobile/file providers return a blank or generic MIME type.
  // Only recover known extensions; the browser must still decode the file.
  const extensions = {
    photo: {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif'},
    video: {mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm'},
    voice: {m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',aac:'audio/aac',webm:'audio/webm',ogg:'audio/ogg'}
  };
  function mediaType(kind, file) {
    const supplied = (file.type || '').toLowerCase().split(';')[0].trim();
    if (formats[kind].includes(supplied)) return supplied;
    if (kind === 'photo' && supplied === 'image/jpg') return 'image/jpeg';
    if (kind === 'photo' && supplied === 'image/x-heic') return 'image/heic';
    if (kind === 'photo' && supplied === 'image/x-heif') return 'image/heif';
    if (kind === 'video' && supplied === 'video/x-m4v') return 'video/mp4';
    if (kind === 'video' && supplied === 'video/x-quicktime') return 'video/quicktime';
    if (!supplied || supplied === 'application/octet-stream') {
      const ext = (file.name || '').split('.').pop().toLowerCase();
      return Object.hasOwn(extensions[kind], ext) ? extensions[kind][ext] : '';
    }
    return '';
  }
  const node = (tag, text) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const clock = n => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
  const seconds = 60;
  const dateText = date => new Date(date + 'T12:00:00').toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  });

  function createSession() {
    const $ = id => root.getElementById(id);
    const name = $('person'), birth = $('birth'), death = $('death');
    const data = new Map();
    const pending = new Map();
    let closed = false, recording = null;
    const today = new Date();
    for (const field of [birth, death]) {
      field.min = '0001-01-01';
      field.max = [today.getFullYear(),today.getMonth()+1,today.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
    }
    const events = Array.from({length:3}, (_, i) => {
      const row = node('div'), year = node('input'), memory = node('input');
      year.inputMode = 'numeric';
      year.placeholder = 'Year';
      year.maxLength = 4;
      memory.placeholder = ['Graduated from school','Moved to a new town','Became a grandparent'][i];
      memory.maxLength = 160;
      for (const input of [year,memory]) {
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-label', 'Event ' + (i + 1) + (input === year ? ' year' : ' description'));
        row.append(input);
      }
      $('events').append(row);
      return {year,memory};
    });
    function showCover() {
      const who = name.value.trim();
      $('display-name').textContent = who || 'Their name';
      const picture = $('portrait');
      if (data.has('photo')) {
        if (!picture.firstElementChild) {
          const img = node('img');
          img.draggable = false;
          img.alt = 'Memorial portrait';
          img.src = data.get('photo').url;
          picture.replaceChildren(img);
        }
      } else {
        const words = who.split(/\s+/);
        picture.textContent = who ? [words[0],words.length > 1 ? words.at(-1) : ''].map(w => Array.from(w)[0]).join('').toUpperCase() : '♡';
      }
      const dates = [birth.value,death.value].filter(Boolean).map(dateText);
      $('years').textContent = (dates.length === 1 ? (birth.value ? 'Born ' : 'Passed away ') : '') + dates.join(' – ');
    }
    for (const field of [name,birth,death]) field.oninput = showCover;
    $('cover-slot').append($('cover'));
    showCover();

    function status(kind, message) { $(kind + '-status').textContent = message; }
    const choose = kind => root.querySelector('[data-choose="' + kind + '"]');
    const remove = kind => root.querySelector('[data-remove="' + kind + '"]');
    const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    function controls() {
      for (const kind of Object.keys(formats)) {
        const ready = data.has(kind);
        choose(kind).hidden = ready;
        remove(kind).hidden = !ready;
        choose(kind).disabled = pending.has(kind) || !!recording;
      }
      $('record').hidden = !canRecord || !!recording || data.has('voice');
      $('record').disabled = pending.size > 0;
      $('stop').hidden = !recording;
      $('view').disabled = pending.size > 0 || !!recording;
    }
    function pauseAll(except) {
      for (const {media} of data.values()) if (media !== except && media.pause) media.pause();
    }
    // Inline controls keep download, casting and picture-in-picture actions
    // out of the preview. Only local object URLs created below are playable.
    function player(media, kind, length) {
      const box = node('div'), bar = node('div'), play = node('button','Play');
      const seek = node('input'), time = node('span');
      bar.className = 'playback';
      seek.type = 'range'; seek.min = '0'; seek.step = '0.01'; seek.max = length; seek.value = 0;
      seek.setAttribute('aria-label', 'Seek ' + kind);
      function update() {
        const t = Math.min(media.currentTime || 0, length);
        seek.value = t;
        time.textContent = clock(t) + ' / ' + clock(Math.ceil(length));
        seek.setAttribute('aria-valuetext', time.textContent);
        if (media.currentTime >= seconds && !media.paused) media.pause();
        play.textContent = media.paused || media.ended ? 'Play' : 'Pause';
      }
      seek.oninput = () => { media.currentTime = Number(seek.value); };
      play.onclick = async () => {
        if (!media.paused) { media.pause(); return; }
        pauseAll(media);
        if (media.ended || media.currentTime >= length) media.currentTime = 0;
        try { await media.play(); }
        catch { if (box.isConnected) time.textContent = 'Cannot play this clip.'; }
      };
      media.onplay = media.onpause = media.onended = media.ontimeupdate = update;
      update();
      bar.append(play,seek,time);
      box.append(media,bar);
      return box;
    }

    function release(entry) {
      clearTimeout(entry.timer);
      const m = entry.media;
      m.onerror = m.onload = m.onloadedmetadata = m.onplay = m.onpause = m.onended = m.ontimeupdate = null;
      if (m.pause) m.pause();
      m.removeAttribute('src');
      if (m.load) m.load();
      URL.revokeObjectURL(entry.url);
    }
    function discard(kind) {
      if (kind === 'photo') $('portrait').replaceChildren();
      $(kind).replaceChildren();
      const item = pending.get(kind) || data.get(kind);
      if (item) release(item);
      data.delete(kind);
      pending.delete(kind);
      status(kind,'');
      controls();
      showCover();
    }
    function accept(kind, file, recordedSeconds) {
      if (closed || !file || pending.has(kind) || data.has(kind)) return;
      const limit = kind === 'video' ? 50 : 10;
      const type = mediaType(kind, file);
      if (!file.size || file.size > limit * 1024 * 1024) {
        status(kind, 'Choose a nonempty file no larger than ' + limit + ' MB.');
        return;
      }
      if (!recordedSeconds && !formats[kind].includes(type)) {
        status(kind, kind === 'video' ? 'Choose an MP4, MOV or WebM video. If your phone uses another format, export an MP4 first.' : kind === 'voice' ? 'Choose an audio file such as M4A, MP3 or WAV.' : 'Choose a JPG, PNG, WebP or HEIC/HEIF photograph.');
        return;
      }
      const photo = kind === 'photo';
      const media = node(photo ? 'img' : kind === 'voice' ? 'audio' : 'video');
      const blob = !recordedSeconds && type !== file.type ? file.slice(0,file.size,type) : file;
      const entry = {media, url:URL.createObjectURL(blob)};
      pending.set(kind,entry);
      controls();
      status(kind,'Checking this file on your device…');
      function fail(message) {
        if (closed || pending.get(kind) !== entry) return;
        discard(kind);
        status(kind,message);
      }
      function ready() {
        if (closed || pending.get(kind) !== entry) return;
        const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : recordedSeconds;
        if (!photo && (!duration || (kind === 'video' && !media.videoWidth))) {
          fail('Cannot check this clip. Please choose another file.'); return;
        }
        if (!photo && duration > seconds && !recordedSeconds) {
          fail('Choose a clip that is 60 seconds or shorter.'); return;
        }
        clearTimeout(entry.timer);
        media.onerror = media.onload = media.onloadedmetadata = null;
        pending.delete(kind);
        data.set(kind,entry);
        $(kind).replaceChildren(photo ? media : player(media,kind,Math.min(seconds,duration)));
        status(kind,'');
        controls();
        showCover();
      }
      media.onerror = () => fail(kind === 'video' ? 'This video cannot be opened on this device. Try a downloaded MP4 (H.264) clip.' : photo ? 'This photo cannot be opened on this device. Try a JPG/PNG copy or take a screenshot of the photo and select that.' : 'Your browser could not open this file. Please try another.');
      entry.timer = setTimeout(() => fail(kind === 'video' ? 'This video could not be opened in time. Save it to your device first and try again.' : photo ? 'This photo did not open in time. Save a copy to your device and try again.' : 'This file did not open. Please try another.'), kind === 'voice' ? 15000 : 30000);
      media.draggable = false;
      if (photo) {
        media.alt = 'Selected photograph';
        media.onload = ready;
      } else {
        media.preload = 'metadata';
        media.playsInline = true;
        media.disablePictureInPicture = true;
        media.disableRemotePlayback = true;
        media.setAttribute('x-webkit-airplay','deny');
        media.setAttribute('controlslist','nodownload noremoteplayback');
        media.onloadedmetadata = ready;
      }
      media.src = entry.url;
    }
    for (const kind of Object.keys(formats)) {
      // Keep the picker connected to the current shadow DOM while the
      // operating system presents its native file dialog. No name/form/storage.
      const input = node('input');
      input.type = 'file';
      input.hidden = true;
      input.tabIndex = -1;
      input.accept = [...formats[kind], ...Object.keys(extensions[kind]).map(ext=>'.'+ext)].join(',');
      choose(kind).after(input);
      input.onchange = () => {
        const file = input.files?.[0];
        input.value = '';
        accept(kind, file);
      };
      choose(kind).onclick = () => {
        if (closed || pending.has(kind) || data.has(kind)) return;
        input.value = '';
        input.click();
      };
      remove(kind).onclick = () => {
        discard(kind);
        choose(kind).focus();
      };
    }

    function releaseMic(job) {
      clearInterval(job.interval);
      clearTimeout(job.timeout);
      job.stream?.getTracks().forEach(t => t.stop());
      job.stream = null;
      $('timer').textContent = '';
    }
    function cancelMic(message = '') {
      const job = recording;
      if (!job) return;
      recording = null;
      if (job.rec) {
        job.rec.ondataavailable = job.rec.onstop = job.rec.onerror = null;
        if (job.rec.state === 'recording') job.rec.stop();
      }
      job.chunks.length = 0;
      releaseMic(job);
      status('voice',message);
      controls();
    }
    function stopMic() {
      const job = recording;
      if (!job?.rec) { cancelMic(); return; }
      if (job.rec.state !== 'recording') return;
      job.length = Math.min(seconds, Math.max(0.1, (performance.now() - job.started) / 1000));
      job.rec.stop();
      releaseMic(job);
    }
    $('record').onclick = async () => {
      if (recording || data.has('voice') || closed) return;
      pauseAll();
      const job = {chunks:[]};
      recording = job;
      controls();
      $('stop').textContent = 'Cancel';
      status('voice','Allow microphone access to start.');
      const failure = () => {
        if (job === recording) cancelMic('Microphone unavailable. Allow access or choose an audio file instead.');
      };
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio:true});
        if (job !== recording || closed) {
          stream.getTracks().forEach(t => t.stop()); return;
        }
        job.stream = stream;
        const rec = job.rec = new MediaRecorder(stream);
        rec.onerror = failure;
        rec.ondataavailable = e => { if (job === recording && e.data.size) job.chunks.push(e.data); };
        rec.onstop = () => {
          if (job !== recording || closed) return;
          releaseMic(job);
          recording = null;
          controls();
          const audio = new Blob(job.chunks, {type:rec.mimeType || job.chunks[0]?.type || 'audio/webm'});
          job.chunks.length = 0;
          accept('voice',audio,job.length || Math.max(0.1,(performance.now()-job.started)/1000));
        };
        rec.start();
        job.started = performance.now();
        $('stop').textContent = 'Stop recording';
        status('voice','Recording in this preview only.');
        const tick = () => { $('timer').textContent = clock((performance.now()-job.started)/1000) + ' / 1:00'; };
        tick();
        job.interval = setInterval(tick,250);
        job.timeout = setTimeout(stopMic,seconds*1000);
      } catch { failure(); }
    };
    $('stop').onclick = stopMic;
    if (!canRecord) status('voice','Recording is unavailable here. You can still choose an audio file.');
    for (const kind of ['voice','video']) {
      $(kind+'-section').ontoggle = e => {
        if (e.target.open) return;
        if (kind === 'voice') stopMic();
        data.get(kind)?.media.pause();
      };
    }

    function jump(heading) {
      heading.focus({preventScroll:true});
      window.scrollTo(0,0);
    }
    function warn(field, message) {
      const section = field.closest('details');
      if (section) section.open = true;
      $('error').textContent = message;
      field.setCustomValidity(message);
      field.reportValidity();
      field.focus();
      field.addEventListener('input', () => {
        field.setCustomValidity('');
        $('error').textContent = '';
      }, {once:true});
    }
    function display() {
      for (const field of [name,birth,death]) field.setCustomValidity('');
      if (closed || pending.size || recording) return;
      if (!name.value.trim()) return warn(name,'Please enter a name to preview.');
      for (const field of [birth,death]) {
        if (!field.validity.valid) return warn(field,'Enter a complete date no later than today.');
      }
      if (birth.value && death.value && birth.value > death.value) return warn(death,'Please check the dates. The date of passing is before the birth date.');
      const timeline = [];
      for (const {year,memory} of events) {
        if (!year.value.trim() && !memory.value.trim()) continue;
        if (!/^\d{4}$/.test(year.value) || +year.value < 1 || +year.value > today.getFullYear()) return warn(year,'Enter a four-digit year up to this year.');
        if (!memory.value.trim()) return warn(memory,'Add a memory for this year or clear the year.');
        timeline.push([year.value,memory.value.trim()]);
      }
      pauseAll();
      $('error').textContent = '';
      showCover();
      $('display-slot').append($('cover'));
      const nav = root.querySelector('nav');
      const panel = (title, icon) => {
        const section = node('section'), heading = node('h2',title), button = node('button');
        const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
        const path = document.createElementNS(svg.namespaceURI,'path');
        path.setAttribute('d',icon);
        svg.setAttribute('aria-hidden','true');
        svg.setAttribute('viewBox','0 0 24 24');
        svg.append(path);
        button.append(svg,title);
        heading.tabIndex = -1;
        button.onclick = () => { heading.focus({preventScroll:true}); heading.scrollIntoView({block:'start'}); };
        nav.append(button);
        section.append(heading);
        $('memories').append(section);
        return section;
      };
      const story = $('story').value.trim();
      if (story) panel('Life Story','M3 5q5-2 9 2q4-4 9-2v15q-5-2-9 1q-4-3-9-1z M12 7v14').append(node('p',story));
      if (timeline.length) {
        const list = node('ol');
        for (const [year,text] of timeline.sort((a,b)=>a[0]-b[0])) {
          const item = node('li');
          item.append(node('b',year),node('span',text));
          list.append(item);
        }
        panel('Life Timeline','M12 2v20 M8 6h8 M8 12h8 M8 18h8').append(list);
      }
      for (const [kind, title, icon] of [
        ['photo','Photographs','M3 3h18v18H3z M3 17l6-6 4 4 3-3 5 5 M8 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2'],
        ['video','Videos','M3 5h18v14H3z M10 9l5 3-5 3z'],
        ['voice','Voice Recordings','M9 3h6v11H9z M5 11a7 7 0 0 0 14 0 M12 18v4 M8 22h8']
      ]) {
        if (data.has(kind)) panel(title,icon).append($(kind));
      }
      $('editor').hidden = true;
      $('visitor').hidden = false;
      jump($('display-name'));
    }
    $('edit').onclick = () => {
      pauseAll();
      for (const kind of data.keys()) {
        const dest = kind === 'photo' ? root.querySelector('.photo-row') : $(kind+'-section').querySelector('.controls');
        if (kind === 'photo') dest.prepend($(kind));
        else dest.before($(kind));
      }
      $('cover-slot').append($('cover'));
      $('memories').replaceChildren();
      root.querySelector('nav').replaceChildren();
      $('visitor').hidden = true;
      $('editor').hidden = false;
      jump(root.querySelector('h1'));
    };
    $('clear').onclick = () => leave();
    $('options').onclick = () => leave('./#products');
    $('view').onclick = display;
    controls();
    jump(root.querySelector('h1'));

    return {
      quiet() { pauseAll(); stopMic(); },
      dispose() {
        closed = true;
        cancelMic();
        for (const field of root.querySelectorAll('input, textarea')) { field.value = ''; if (field.type === 'file') field.onchange = null; }
        for (const item of [...data.values(),...pending.values()]) release(item);
        data.clear();
        pending.clear();
      }
    };
  }
})();
