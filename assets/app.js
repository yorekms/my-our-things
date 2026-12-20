(function () {
  const PROXY_BASE = 'https://culturesource-primary-archive-of-cultural-politic.ai.studio/api/audio-stream/';
  const STUDIO_BASE = 'https://yorekms.github.io/deep-dive-podcasts/resonance/';

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  function studioUrl(ep) {
    return STUDIO_BASE + '?view=listen&driveId=' + encodeURIComponent(ep.driveId || '') +
      '&hub=' + encodeURIComponent(ep.hub || 'ancient-medicine') +
      '&title=' + encodeURIComponent(ep.title || '') + '&autoplay=1';
  }

  async function loadCatalog() {
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch('data/catalog.json?v=20261220');
        if (res.ok) return await res.json();
      } catch (_) {}
    }
    if (window.OUR_THINGS_CATALOG) return window.OUR_THINGS_CATALOG;
    throw new Error('Could not load catalog.json');
  }

  async function loadGlossary() {
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch('data/glossary.json?v=20261220');
        if (res.ok) return await res.json();
      } catch (_) {}
    }
    if (window.OUR_THINGS_GLOSSARY) return window.OUR_THINGS_GLOSSARY;
    throw new Error('Could not load glossary.json');
  }

  // Persistent Audio Dock controller
  function initDock() {
    const dock = document.getElementById('ot-dock');
    if (!dock) return { playEpisode: () => {} };
    const audio = document.getElementById('ot-audio');
    const titleEl = document.getElementById('ot-dock-title');
    const statusEl = document.getElementById('ot-dock-status');
    const playBtn = document.getElementById('ot-dock-pp');
    const seekEl = document.getElementById('ot-dock-seek');
    const timeEl = document.getElementById('ot-dock-time');
    const studioBtn = document.getElementById('ot-dock-studio');
    const directBtn = document.getElementById('ot-dock-direct');
    const backupBtn = document.getElementById('ot-dock-backup');
    const nativeWrap = document.getElementById('ot-dock-native');
    const iframeWrap = document.getElementById('ot-dock-iframe-wrap');
    const iframeEl = document.getElementById('ot-dock-iframe');

    let cur = null;
    let rate = 1;
    let fallbackMode = false;
    let triedProxy = false;

    function setRate(r) {
      rate = r;
      audio.playbackRate = r;
      dock.querySelectorAll('[data-speed]').forEach(b => {
        b.classList.toggle('on', Math.abs(parseFloat(b.getAttribute('data-speed')) - r) < 0.01);
      });
    }

    function openDriveBackup() {
      if (!cur || !cur.driveId) return;
      fallbackMode = true;
      try { audio.pause(); } catch (_) {}
      nativeWrap.style.display = 'none';
      iframeWrap.style.display = 'block';
      iframeEl.src = 'https://drive.google.com/file/d/' + encodeURIComponent(cur.driveId) + '/preview';
      backupBtn.textContent = 'Native Player';
      statusEl.textContent = 'Playing via Google Drive backup player';
    }

    function startNative(useProxy, autoStart) {
      fallbackMode = false;
      iframeEl.src = 'about:blank';
      iframeWrap.style.display = 'none';
      nativeWrap.style.display = 'block';
      backupBtn.textContent = 'Drive Backup';
      const url = (!useProxy && cur.audioDirectUrl)
        ? cur.audioDirectUrl
        : (cur.driveId ? PROXY_BASE + encodeURIComponent(cur.driveId) : cur.audioDirectUrl);
      if (!url) { openDriveBackup(); return; }
      audio.src = url;
      audio.load();
      setRate(rate);
      statusEl.textContent = autoStart ? 'Loading stream…' : 'Ready — press ▶ Play to listen';
      if (autoStart) {
        const pr = audio.play();
        if (pr && pr.catch) pr.catch(() => { statusEl.textContent = 'Ready — click ▶ Play to start audio'; });
      }
    }

    audio.addEventListener('playing', () => {
      playBtn.textContent = '❚❚ Pause';
      statusEl.textContent = (cur.hubLabel || 'Companion Audio') + (cur.duration ? ' · ' + cur.duration : '') + ' · ' + rate + '×';
    });
    audio.addEventListener('pause', () => { playBtn.textContent = '▶ Play'; });
    audio.addEventListener('timeupdate', () => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        seekEl.value = Math.round((audio.currentTime / audio.duration) * 1000);
        timeEl.textContent = fmtTime(audio.currentTime) + ' / ' + fmtTime(audio.duration);
      }
    });
    audio.addEventListener('loadedmetadata', () => {
      timeEl.textContent = '0:00 / ' + fmtTime(audio.duration);
    });
    audio.addEventListener('error', () => {
      if (fallbackMode || !cur) return;
      if (!triedProxy && cur.driveId && cur.audioDirectUrl) {
        triedProxy = true;
        startNative(true, true);
      } else {
        openDriveBackup();
      }
    });

    playBtn.addEventListener('click', () => { if (audio.paused) audio.play(); else audio.pause(); });
    document.getElementById('ot-dock-rw').addEventListener('click', () => { audio.currentTime = Math.max(0, (audio.currentTime || 0) - 15); });
    document.getElementById('ot-dock-fw').addEventListener('click', () => { if (isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, (audio.currentTime || 0) + 30); });
    seekEl.addEventListener('input', () => { if (isFinite(audio.duration)) audio.currentTime = (seekEl.value / 1000) * audio.duration; });
    backupBtn.addEventListener('click', () => { if (!cur) return; if (fallbackMode) { triedProxy = false; startNative(false, true); } else openDriveBackup(); });
    document.getElementById('ot-dock-close').addEventListener('click', () => {
      try { audio.pause(); } catch (_) {}
      iframeEl.src = 'about:blank';
      dock.classList.remove('open');
    });
    dock.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => setRate(parseFloat(b.getAttribute('data-speed')))));

    return {
      playEpisode(ep, chapterLabel, autoStart = true) {
        cur = ep;
        triedProxy = false;
        dock.classList.add('open');
        titleEl.textContent = (chapterLabel ? chapterLabel + ' — ' : '') + ep.title;
        studioBtn.href = studioUrl(ep);
        directBtn.href = ep.audioDirectUrl || studioUrl(ep);
        directBtn.style.display = ep.audioDirectUrl ? '' : 'none';
        seekEl.value = 0;
        timeEl.textContent = '0:00 / --:--';
        startNative(false, autoStart);
      }
    };
  }

  function copyWithToast(btn, text) {
    const orig = btn.textContent;
    const done = () => {
      btn.textContent = '✓ Copied';
      setTimeout(() => { btn.textContent = orig; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => { prompt('Copy link:', text); });
    } else {
      prompt('Copy link:', text);
    }
  }

  function renderEpisodeRow(ep, ch, isFocused) {
    const resUrl = studioUrl(ep);
    const perm = 'https://yorekms.github.io/my-our-things/?ch=' + encodeURIComponent(ch.slug) + '&ep=' + encodeURIComponent(ep.driveId);
    return (
      '<div class="ot-ep' + (ep.isFlagship ? ' flagship' : '') + (isFocused ? ' ep-focused' : '') + '" id="ep-' + esc(ep.driveId) + '" data-ep="' + esc(ep.driveId) + '">' +
        '<div class="ot-ep-info">' +
          '<div class="ot-ep-badges">' +
            (ep.isFlagship ? '<span class="ot-badge flag">★ Flagship Companion</span>' : '') +
            '<span class="ot-badge hub">' + esc(ep.hubLabel || ep.hub) + '</span>' +
            (ep.duration ? '<span class="ot-badge dur">' + esc(ep.duration) + '</span>' : '') +
          '</div>' +
          '<div class="ot-ep-title">' + esc(ep.title) + '</div>' +
        '</div>' +
        '<div class="ot-ep-actions">' +
          '<button type="button" class="ot-btn primary" data-play="' + esc(ep.driveId) + '" data-ch="' + esc(ch.slug) + '">▶ Listen</button>' +
          '<a class="ot-btn dark" href="' + esc(resUrl) + '" target="_blank" rel="noopener">Resonance Studio &amp; Transcript ↗</a>' +
          (ep.audioDirectUrl ? '<a class="ot-btn" href="' + esc(ep.audioDirectUrl) + '" target="_blank" rel="noopener">Direct Audio ↗</a>' : '') +
          '<button type="button" class="ot-btn subtle" data-copy="' + esc(perm) + '" title="Copy direct link to this episode">Link</button>' +
        '</div>' +
      '</div>'
    );
  }

  window.OurThingsApp = { esc, studioUrl, loadCatalog, loadGlossary, initDock, copyWithToast, renderEpisodeRow };
})();
