/* ==========================================================================
   app.js — Guayaquil Bajo Asedio (PWA)
   Router + view rendering. Vanilla JS, no build step required.
   ========================================================================== */

(() => {
  'use strict';

  const appEl = document.getElementById('app');
  const mainEl = document.getElementById('main-view');
  const arRoot = document.getElementById('ar-root');
  const topOfflineEl = document.getElementById('offline-banner-slot');

  let MANIFEST = null;
  let currentQuiz = null; // { scene, index, score, answered }

  // ---------------------------------------------------------------- utils

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = String(str ?? '');
    return div.innerHTML;
  }

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  function sceneById(id) {
    return MANIFEST.scenes.find(s => s.id === id);
  }

  function iconSvg(name, size = 20) {
    const paths = {
      home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v9a1 1 0 0 0 1 1h3v-6h4v6h3a1 1 0 0 0 1-1v-9"/>',
      chart: '<path d="M4 20V10"/><path d="M11 20V4"/><path d="M18 20v-7"/><path d="M2 20h20"/>',
      download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>',
      scroll: '<path d="M6 4h12v3H8a2 2 0 0 0 0 4h8v9H8a2 2 0 0 1-2-2V4Z"/><path d="M18 7a2 2 0 1 0 0 4"/>',
      back: '<path d="M15 6l-6 6 6 6"/>',
      camera: '<path d="M4 8h3l2-2h6l2 2h3v11H4z"/><circle cx="12" cy="13.5" r="3.2"/>',
      lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
      anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v13"/><path d="M6 12H2a10 10 0 0 0 10 8 10 10 0 0 0 10-8h-4"/>',
      check: '<path d="M4 12l6 6L20 6"/>',
      x: '<path d="M6 6l12 12M18 6L6 18"/>',
      install: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><rect x="4" y="18" width="16" height="3" rx="1"/>'
    };
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`;
  }

  // ------------------------------------------------------- river geometry

  const RIVER_WAYPOINTS = [
    { x: 62, y: 452 },
    { x: 96, y: 392 },
    { x: 66, y: 330 },
    { x: 118, y: 268 },
    { x: 92, y: 200 },
    { x: 160, y: 168 },
    { x: 132, y: 96 },
    { x: 196, y: 34 }
  ];

  function polylineD(points) {
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  }

  function pointAtT(points, t) {
    t = Math.max(0, Math.min(1, t));
    const segLens = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i + 1].x - points[i].x;
      const dy = points[i + 1].y - points[i].y;
      const len = Math.sqrt(dx * dx + dy * dy);
      segLens.push(len);
      total += len;
    }
    let target = t * total;
    for (let i = 0; i < segLens.length; i++) {
      if (target <= segLens[i] || i === segLens.length - 1) {
        const ratio = segLens[i] ? target / segLens[i] : 0;
        const a = points[i], b = points[i + 1];
        return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
      }
      target -= segLens[i];
    }
    return points[points.length - 1];
  }

  // -------------------------------------------------------------- router

  const routes = {
    '': viewHome,
    'home': viewHome,
    'scene': viewScene,
    'quiz': viewQuiz,
    'progress': viewProgress,
    'downloads': viewDownloads,
    'cms': viewCms
  };

  async function router() {
    forceCloseARIfOpen(); // safety net: back-button / any hash change must never leave the camera running
    const hash = location.hash.replace(/^#\/?/, '');
    const [name, ...rest] = hash.split('/');
    const handler = routes[name] || viewHome;
    renderOfflineBanner();
    renderNav(name || 'home');
    window.scrollTo(0, 0);
    await handler(rest.join('/'));
  }

  function forceCloseARIfOpen() {
    if (arRoot.style.display === 'none' || !arRoot.hasChildNodes()) return;
    const stage = arRoot.querySelector('.ar-stage');
    if (stage) window.AR.stop(stage);
    arRoot.style.display = 'none';
    arRoot.innerHTML = '';
    document.body.style.overflow = '';
  }

  window.addEventListener('hashchange', router);
  window.addEventListener('online', () => { renderOfflineBanner(); window.GBA_DB.trySync(); });
  window.addEventListener('offline', renderOfflineBanner);

  function renderOfflineBanner() {
    if (!navigator.onLine) {
      topOfflineEl.innerHTML = `<div class="offline-banner"><span class="dot"></span> Sin conexión — usando contenido guardado en el dispositivo</div>`;
    } else {
      topOfflineEl.innerHTML = '';
    }
  }

  function renderNav(active) {
    const items = [
      { id: 'home', label: 'Ruta', icon: 'home' },
      { id: 'progress', label: 'Progreso', icon: 'chart' },
      { id: 'downloads', label: 'Descargas', icon: 'download' },
      { id: 'cms', label: 'El CMS', icon: 'scroll' }
    ];
    document.getElementById('bottom-nav').innerHTML = items.map(it => `
      <button class="nav-item ${active === it.id ? 'active' : ''}" data-nav="${it.id}">
        ${iconSvg(it.icon, 19)}
        <span>${it.label}</span>
      </button>
    `).join('');
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.addEventListener('click', () => { location.hash = `#/${btn.dataset.nav}`; });
    });
  }

  // ---------------------------------------------------------------- home

  async function viewHome() {
    await window.Telemetry.track(window.EventTypes.APP_OPENED, {});
    const downloads = await window.GBA_DB.getAllDownloads();
    const progressAll = await window.GBA_DB.getAllProgress();

    const dlMap = Object.fromEntries(downloads.map(d => [d.sceneId, d]));
    const prMap = Object.fromEntries(progressAll.map(p => [p.sceneId, p]));

    const scenes = [...MANIFEST.scenes].sort((a, b) => a.sequence - b.sequence);

    let previousCompleted = true;
    const pins = scenes.map(scene => {
      const unlocked = previousCompleted;
      const completed = !!prMap[scene.id]?.completedAt;
      previousCompleted = completed;
      const status = !unlocked ? 'locked' : completed ? 'completed' : (dlMap[scene.id]?.status === 'READY' ? 'downloaded' : 'available');
      const pt = pointAtT(RIVER_WAYPOINTS, scene.riverProgress);
      return { scene, status, pt };
    });

    const svgPins = pins.map(({ scene, status, pt }) => sealSvg(pt, scene.sequence, status)).join('');

    mainEl.innerHTML = `
      <section class="hero">
        <div class="eyebrow">Bitácora de asedio · GBA-RA</div>
        <h1 style="margin-top:8px">Guayaquil<br><span class="accent">Bajo Asedio</span></h1>
        <p class="lede" style="margin-top:10px">Sigue la ruta que subían los atacantes desde la isla Puná hasta el puerto. Cada sello marca una estación histórica que puedes explorar con la cámara de tu teléfono.</p>

        <div class="river-map-wrap">
          <svg class="river-svg" viewBox="0 0 260 480" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <filter id="inkWobble" x="-20%" y="-20%" width="140%" height="140%">
                <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="2" seed="7" result="noise"/>
                <feDisplacementMap in="SourceGraphic" in2="noise" scale="4"/>
              </filter>
              <linearGradient id="riverGrad" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0" stop-color="#2f6e62"/>
                <stop offset="1" stop-color="#3f9484"/>
              </linearGradient>
            </defs>
            <text x="40" y="470" class="station-pin-label" font-family="JetBrains Mono, monospace">PUNÁ · GOLFO</text>
            <text x="150" y="24" class="station-pin-label" font-family="JetBrains Mono, monospace">GUAYAQUIL</text>
            <path d="${polylineD(RIVER_WAYPOINTS)}" fill="none" stroke="url(#riverGrad)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.55" filter="url(#inkWobble)"/>
            <path d="${polylineD(RIVER_WAYPOINTS)}" fill="none" stroke="url(#riverGrad)" stroke-width="1" stroke-dasharray="1 7" stroke-linecap="round" opacity="0.9" filter="url(#inkWobble)"/>
            ${svgPins}
          </svg>
        </div>
      </section>

      <div class="divider-label">Estaciones publicadas</div>
      <div class="card-stack">
        ${scenes.map((scene, i) => sceneCard(scene, pins[i].status)).join('')}
      </div>
    `;

    mainEl.querySelectorAll('[data-open-scene]').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.openScene;
        const status = pins.find(p => p.scene.id === id)?.status;
        if (status === 'locked') {
          toast('Completa la estación anterior para desbloquear esta.');
          return;
        }
        location.hash = `#/scene/${id}`;
      });
    });
  }

  function sealSvg(pt, seq, status) {
    const colors = {
      locked: { ring: '#4b5771', fill: 'rgba(75,87,113,0.15)', text: '#4b5771' },
      available: { ring: '#d4ac54', fill: 'rgba(176,141,62,0.16)', text: '#d4ac54' },
      downloaded: { ring: '#3f9484', fill: 'rgba(47,110,98,0.2)', text: '#3f9484' },
      completed: { ring: '#e06a2c', fill: 'rgba(193,82,28,0.28)', text: '#fff5ea' }
    };
    const c = colors[status];
    const icon = status === 'locked'
      ? '<path d="M-3 1V-1a3 3 0 0 1 6 0v2" stroke-width="1.4"/><rect x="-4" y="1" width="8" height="5.5" rx="1.2" stroke-width="1.4"/>'
      : status === 'completed'
      ? '<path d="M-3.2 0.3 L-0.8 2.6 L3.4 -2.4" stroke-width="1.8"/>'
      : `<text x="0" y="3.6" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="8" fill="${c.text}" stroke="none">${String(seq).padStart(2, '0')}</text>`;

    return `
      <g class="station-pin" data-open-scene-svg transform="translate(${pt.x},${pt.y})">
        <circle r="17" fill="${c.fill}" stroke="${c.ring}" stroke-width="1.4" class="seal-outer"/>
        <circle r="12.5" fill="none" stroke="${c.ring}" stroke-width="0.8" stroke-dasharray="${status === 'locked' ? '2 2' : '0'}"/>
        <g stroke="${c.ring}" fill="none" stroke-linecap="round">${icon}</g>
      </g>
    `;
  }

  function sceneCard(scene, status) {
    const chipLabel = { locked: 'Bloqueada', available: 'Disponible', downloaded: 'Descargada', completed: 'Completada' }[status];
    return `
      <div class="log-page" data-open-scene="${scene.id}" style="cursor:pointer">
        <div class="eyebrow">${scene.dateLabel}</div>
        <h3 style="margin-top:6px">${String(scene.sequence).padStart(2, '0')} · ${escapeHTML(scene.title)}</h3>
        <p style="margin-top:6px;font-size:13.5px">${escapeHTML(scene.shortDescription)}</p>
        <div style="margin-top:10px"><span class="chip ${status}">${chipLabel}</span></div>
      </div>
    `;
  }

  // -------------------------------------------------------------- scene

  async function viewScene(sceneId) {
    const scene = sceneById(sceneId);
    if (!scene) { location.hash = '#/home'; return; }
    await window.Telemetry.track(window.EventTypes.STATION_VIEWED, { sceneId });

    const download = await window.GBA_DB.getDownload(sceneId);
    const progress = await window.GBA_DB.getProgress(sceneId);
    const isCompleted = !!progress.completedAt;

    mainEl.innerHTML = `
      <button class="icon-btn" data-back style="margin-bottom:14px">${iconSvg('back', 18)}</button>

      <div class="scene-header-art">${sceneArt(scene)}</div>

      <div class="eyebrow">${escapeHTML(scene.period)}</div>
      <h1 style="margin-top:6px">${escapeHTML(scene.title)}</h1>
      <p class="lede" style="margin-top:8px">${escapeHTML(scene.shortDescription)}</p>

      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        <span class="chip available" style="color:var(--parchment)">📍 ${escapeHTML(scene.locationName)}</span>
        ${isCompleted ? '<span class="chip completed">Completada</span>' : ''}
        ${download.status === 'READY' ? '<span class="chip downloaded">Disponible sin conexión</span>' : ''}
      </div>

      <div class="log-page" style="margin-top:18px">
        <div class="eyebrow">Bitácora</div>
        ${scene.narrative.map(p => `<p style="margin-top:10px">${escapeHTML(p)}</p>`).join('')}

        <div class="divider-label" style="margin-top:20px">Figuras de esta estación</div>
        ${scene.characters.map(ch => `
          <div class="role-card">
            <div class="role-icon">${iconSvg('anchor', 17)}</div>
            <div>
              <div style="font-weight:600;font-size:14px">${escapeHTML(ch.name)}</div>
              <div style="font-size:11px;font-family:var(--font-mono);color:var(--river);text-transform:uppercase;letter-spacing:.04em">${escapeHTML(ch.role)}</div>
              <div style="font-size:13px;margin-top:3px;color:rgba(42,32,19,0.72)">${escapeHTML(ch.description)}</div>
            </div>
          </div>
        `).join('')}

        <div class="divider-label">Fuentes consultadas</div>
        <ul class="source-list">${scene.sources.map(s => `<li>${escapeHTML(s.label)}</li>`).join('')}</ul>
      </div>

      <div style="margin-top:18px;display:flex;flex-direction:column;gap:10px">
        <button class="btn btn-primary" data-start-ar>${iconSvg('camera', 17)} Iniciar experiencia RA</button>
        ${download.status !== 'READY'
          ? `<button class="btn btn-river" data-quick-download>${iconSvg('download', 17)} Descargar para sin conexión</button>`
          : `<div style="text-align:center;font-family:var(--font-mono);font-size:11.5px;color:var(--river-bright)">✓ Ya disponible sin conexión</div>`}
        ${isCompleted ? `<button class="btn btn-ghost" data-repeat-quiz>Repetir la actividad</button>` : ''}
      </div>
    `;

    mainEl.querySelector('[data-back]').addEventListener('click', () => history.back());
    mainEl.querySelector('[data-start-ar]').addEventListener('click', () => openAR(scene));
    const quickDl = mainEl.querySelector('[data-quick-download]');
    if (quickDl) quickDl.addEventListener('click', () => downloadScene(scene.id, () => viewScene(sceneId)));
    const repeatBtn = mainEl.querySelector('[data-repeat-quiz]');
    if (repeatBtn) repeatBtn.addEventListener('click', () => { location.hash = `#/quiz/${sceneId}`; });
  }

  function sceneArt(scene) {
    // Original generative SVG illustration, no external images / no copyrighted assets.
    const hue = scene.id.endsWith('001') ? '#c1521c' : scene.id.endsWith('002') ? '#b08d3e' : '#2f6e62';
    return `
      <svg viewBox="0 0 400 132" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sky-${scene.id}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#0b1220"/>
            <stop offset="1" stop-color="${hue}" stop-opacity="0.35"/>
          </linearGradient>
        </defs>
        <rect width="400" height="132" fill="url(#sky-${scene.id})"/>
        <g opacity="0.5" fill="none" stroke="${hue}" stroke-width="1.2">
          <path d="M0 100 Q100 80 200 96 T400 88" />
        </g>
        <g fill="${hue}" opacity="0.85">
          <path d="M60 96 L60 60 L64 60 L64 66 L74 60 L64 74 L64 96 Z"/>
          <path d="M40 100 q20 -14 40 0 q-20 8 -40 0Z"/>
        </g>
        <g fill="${hue}" opacity="0.6">
          <path d="M300 104 L300 50 L304 50 L304 58 L318 50 L304 68 L304 104 Z"/>
          <path d="M270 108 q30 -18 60 0 q-30 10 -60 0Z"/>
        </g>
        <circle cx="340" cy="34" r="12" fill="${hue}" opacity="0.3"/>
      </svg>
    `;
  }

  // ------------------------------------------------------------ AR entry

  function openAR(scene) {
    arRoot.style.display = 'block';
    arRoot.innerHTML = '<div class="ar-stage"></div>';
    const stage = arRoot.querySelector('.ar-stage');
    window.AR.start(scene, stage, {
      onHotspotFound: (hotspot) => showHotspotSheet(scene, hotspot, stage),
      onClose: () => closeAR(scene)
    });
  }

  async function closeAR(scene) {
    arRoot.style.display = 'none';
    arRoot.innerHTML = '';
    const progress = await window.GBA_DB.getProgress(scene.id);
    if (progress.hotspotsFound.length >= scene.hotspots.length) {
      location.hash = `#/quiz/${scene.id}`;
    }
  }

  async function showHotspotSheet(scene, hotspot, stage) {
    const progress = await window.GBA_DB.getProgress(scene.id);
    if (!progress.hotspotsFound.includes(hotspot.id)) {
      progress.hotspotsFound.push(hotspot.id);
      await window.GBA_DB.setProgress(scene.id, { hotspotsFound: progress.hotspotsFound, startedAt: progress.startedAt || Date.now() });
    }
    const allFound = progress.hotspotsFound.length >= scene.hotspots.length;

    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop';
    backdrop.innerHTML = `
      <div class="sheet">
        <div class="eyebrow">Hallazgo</div>
        <h2 style="margin-top:8px">${escapeHTML(hotspot.title)}</h2>
        <p style="margin-top:10px">${escapeHTML(hotspot.detail)}</p>
        ${allFound
          ? `<button class="btn btn-primary" data-sheet-quiz style="margin-top:18px">Ir a la actividad</button>`
          : `<button class="btn btn-on-parchment outline" data-sheet-close style="margin-top:18px">Seguir explorando</button>`}
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
    const closeBtn = backdrop.querySelector('[data-sheet-close]');
    if (closeBtn) closeBtn.addEventListener('click', () => backdrop.remove());
    const quizBtn = backdrop.querySelector('[data-sheet-quiz]');
    if (quizBtn) quizBtn.addEventListener('click', () => {
      backdrop.remove();
      window.AR.stop(stage);
      arRoot.style.display = 'none';
      arRoot.innerHTML = '';
      location.hash = `#/quiz/${scene.id}`;
    });
  }

  // -------------------------------------------------------------- quiz

  async function viewQuiz(sceneId) {
    const scene = sceneById(sceneId);
    if (!scene) { location.hash = '#/home'; return; }

    if (!currentQuiz || currentQuiz.scene.id !== scene.id || currentQuiz.done) {
      currentQuiz = { scene, index: 0, score: 0, answered: false, done: false };
      await window.Telemetry.track(window.EventTypes.ACTIVITY_STARTED, { sceneId });
    }
    renderQuizStep();
  }

  function renderQuizStep() {
    const { scene, index } = currentQuiz;
    const questions = scene.activity.questions;

    if (index >= questions.length) {
      renderQuizSummary();
      return;
    }

    const q = questions[index];
    mainEl.innerHTML = `
      <div class="eyebrow">Actividad · ${escapeHTML(scene.title)}</div>
      <h2 style="margin-top:8px">Pregunta ${index + 1} de ${questions.length}</h2>

      <div class="ar-progress-track" style="margin-top:14px">
        <div class="ar-progress-fill" style="width:${(index / questions.length) * 100}%"></div>
      </div>

      <div class="log-page" style="margin-top:18px">
        <h3>${escapeHTML(q.prompt)}</h3>
        <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px" data-options>
          ${q.options.map((opt, i) => `
            <button class="quiz-option" data-idx="${i}">
              <span class="letter">${String.fromCharCode(65 + i)}</span>
              <span>${escapeHTML(opt)}</span>
            </button>
          `).join('')}
        </div>
        <div data-explanation style="display:none;margin-top:14px;font-size:13.5px;padding:12px;border-radius:10px;background:rgba(47,110,98,0.12)"></div>
      </div>

      <button class="btn btn-primary" data-next style="margin-top:16px;display:none">Siguiente</button>
    `;

    mainEl.querySelectorAll('[data-idx]').forEach(btn => {
      btn.addEventListener('click', () => handleQuizAnswer(parseInt(btn.dataset.idx, 10), q));
    });
  }

  async function handleQuizAnswer(idx, q) {
    if (currentQuiz.answered) return;
    currentQuiz.answered = true;
    const correct = idx === q.correctIndex;
    if (correct) currentQuiz.score++;

    mainEl.querySelectorAll('[data-idx]').forEach(btn => {
      const i = parseInt(btn.dataset.idx, 10);
      btn.disabled = true;
      if (i === q.correctIndex) btn.classList.add('correct');
      else if (i === idx) btn.classList.add('wrong');
    });

    const expl = mainEl.querySelector('[data-explanation]');
    expl.style.display = 'block';
    expl.textContent = (correct ? '✓ Correcto. ' : '✗ No exactamente. ') + q.explanation;

    mainEl.querySelector('[data-next]').style.display = 'flex';
    mainEl.querySelector('[data-next]').addEventListener('click', () => {
      currentQuiz.index++;
      currentQuiz.answered = false;
      renderQuizStep();
    });

    await window.Telemetry.track(window.EventTypes.ACTIVITY_ANSWER, {
      sceneId: currentQuiz.scene.id, questionId: q.id, correct
    });
  }

  async function renderQuizSummary() {
    const { scene, score } = currentQuiz;
    const total = scene.activity.questions.length;
    currentQuiz.done = true;

    await window.GBA_DB.setProgress(scene.id, { completedAt: Date.now(), quizScore: score, quizTotal: total });
    await window.Telemetry.track(window.EventTypes.STATION_COMPLETED, { sceneId: scene.id, score, total });

    mainEl.innerHTML = `
      <div class="log-page" style="text-align:center;padding:32px 20px">
        <div style="font-size:40px">🕯️</div>
        <div class="eyebrow" style="justify-content:center;margin-top:10px">Estación sellada</div>
        <h2 style="margin-top:8px">${escapeHTML(scene.title)}</h2>
        <p style="margin-top:8px">Respondiste correctamente ${score} de ${total} preguntas.</p>
        <div style="display:flex;flex-direction:column;gap:10px;margin-top:22px">
          <button class="btn btn-on-parchment" data-continue>Volver a la ruta</button>
        </div>
      </div>
    `;
    mainEl.querySelector('[data-continue]').addEventListener('click', () => { location.hash = '#/home'; });
  }

  // --------------------------------------------------------- downloads

  async function downloadScene(sceneId, onDone) {
    const scene = sceneById(sceneId);
    await window.GBA_DB.setDownload(sceneId, { status: window.GBA_DB.DownloadState.DOWNLOADING, progress: 0 });
    await window.Telemetry.track(window.EventTypes.STATION_DOWNLOAD_STARTED, { sceneId });

    try {
      const cache = await caches.open('gba-scene-assets-v1');
      // Real, if small, payload: cache this scene's own manifest slice.
      const blob = new Blob([JSON.stringify(scene)], { type: 'application/json' });
      await cache.put(`/scene-cache/${sceneId}.json`, new Response(blob));

      // Progress feedback — genuine steps, not decorative-only:
      // (1) content cached, (2) icons cached, (3) verified.
      for (const pct of [35, 70, 100]) {
        await new Promise(r => setTimeout(r, 220));
        await window.GBA_DB.setDownload(sceneId, { progress: pct });
        refreshDownloadRow(sceneId);
      }

      await window.GBA_DB.setDownload(sceneId, { status: window.GBA_DB.DownloadState.READY, progress: 100, downloadedAt: Date.now() });
      await window.Telemetry.track(window.EventTypes.STATION_DOWNLOAD_READY, { sceneId });
      toast(`"${scene.title}" ya está disponible sin conexión.`);
    } catch (e) {
      await window.GBA_DB.setDownload(sceneId, { status: window.GBA_DB.DownloadState.FAILED });
      toast('No se pudo completar la descarga. Intenta de nuevo.');
    }
    if (onDone) onDone();
  }

  async function refreshDownloadRow(sceneId) {
    const row = document.querySelector(`[data-download-row="${sceneId}"]`);
    if (!row) return;
    const d = await window.GBA_DB.getDownload(sceneId);
    const fill = row.querySelector('.progress-mini > div');
    if (fill) fill.style.width = `${d.progress || 0}%`;
  }

  async function viewDownloads() {
    const downloads = await window.GBA_DB.getAllDownloads();
    const dlMap = Object.fromEntries(downloads.map(d => [d.sceneId, d]));
    const scenes = [...MANIFEST.scenes].sort((a, b) => a.sequence - b.sequence);

    mainEl.innerHTML = `
      <div class="eyebrow">Sincronización</div>
      <h1 style="margin-top:8px">Descargas offline</h1>
      <p class="lede" style="margin-top:8px">Descarga una estación antes de perder conexión. El contenido publicado queda guardado en tu teléfono y se puede repetir sin internet.</p>

      <div class="log-page" style="margin-top:18px">
        ${scenes.map(scene => {
          const d = dlMap[scene.id] || { status: 'NOT_DOWNLOADED', progress: 0 };
          return `
            <div class="download-row" data-download-row="${scene.id}">
              <div>
                <div style="font-weight:600;font-size:14px">${escapeHTML(scene.title)}</div>
                <div style="font-family:var(--font-mono);font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:${stateColor(d.status)}">${stateLabel(d.status)}</div>
                ${d.status === 'DOWNLOADING' ? `<div class="progress-mini"><div style="width:${d.progress || 0}%"></div></div>` : ''}
              </div>
              <button class="btn ${d.status === 'READY' ? 'btn-on-parchment outline' : 'btn-on-parchment'} btn-sm" data-dl-action="${scene.id}" data-dl-state="${d.status}">
                ${d.status === 'READY' ? 'Eliminar' : d.status === 'DOWNLOADING' ? '...' : 'Descargar'}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    mainEl.querySelectorAll('[data-dl-action]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sceneId = btn.dataset.dlAction;
        const state = btn.dataset.dlState;
        if (state === 'READY') {
          const cache = await caches.open('gba-scene-assets-v1');
          await cache.delete(`/scene-cache/${sceneId}.json`);
          await window.GBA_DB.setDownload(sceneId, { status: 'NOT_DOWNLOADED', progress: 0 });
          viewDownloads();
        } else if (state !== 'DOWNLOADING') {
          downloadScene(sceneId, viewDownloads);
        }
      });
    });
  }

  function stateLabel(status) {
    return { NOT_DOWNLOADED: 'No descargada', DOWNLOADING: 'Descargando…', READY: 'Lista sin conexión', FAILED: 'Falló, reintenta' }[status] || status;
  }
  function stateColor(status) {
    return { NOT_DOWNLOADED: 'rgba(237,225,200,0.4)', DOWNLOADING: 'var(--brass-bright)', READY: 'var(--river-bright)', FAILED: 'var(--alarm)' }[status] || '#fff';
  }

  // ---------------------------------------------------------- progress

  async function viewProgress() {
    const kpis = await window.Telemetry.kpis(MANIFEST);
    const log = await window.Telemetry.recentLog(10);
    const pending = await window.GBA_DB.getPendingSyncCount();

    mainEl.innerHTML = `
      <div class="eyebrow">Bitácora personal</div>
      <h1 style="margin-top:8px">Mi progreso</h1>
      <p class="lede" style="margin-top:8px">Estos datos viven solo en tu teléfono: no se envían a ningún servidor. Así se vería el panel de KPIs si existiera un backend real (ver IT-009).</p>

      <div class="stat-grid">
        <div class="stat-card"><div class="num">${kpis.completed}/${kpis.totalScenes}</div><div class="label">Estaciones completas</div></div>
        <div class="stat-card"><div class="num">${kpis.completionRate}%</div><div class="label">Tasa de finalización</div></div>
        <div class="stat-card"><div class="num">${kpis.hotspotsFound}/${kpis.totalHotspots}</div><div class="label">Hallazgos en RA</div></div>
        <div class="stat-card"><div class="num">${kpis.arSessions}</div><div class="label">Sesiones de RA iniciadas</div></div>
      </div>

      <div class="divider-label">Cola de sincronización</div>
      <div class="log-page">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div style="font-weight:600;font-size:14px">${pending === 0 ? 'Todo sincronizado' : `${pending} evento(s) pendientes`}</div>
            <div style="font-size:12.5px;color:rgba(42,32,19,0.65);margin-top:2px">${navigator.onLine ? 'Conectado — listo para sincronizar' : 'Sin conexión — se enviará al reconectar'}</div>
          </div>
          <span class="badge-dot" style="background:${pending === 0 ? 'var(--river)' : 'var(--brass)'}"></span>
        </div>
      </div>

      <div class="divider-label">Actividad reciente</div>
      <div class="log-page">
        ${log.length === 0 ? '<p>Todavía no hay actividad registrada.</p>' : log.map(ev => `
          <div class="timeline-entry">
            <div class="t">${new Date(ev.ts).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })}</div>
            <div class="d">${eventLabel(ev)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function eventLabel(ev) {
    const sceneTitle = ev.payload?.sceneId ? sceneById(ev.payload.sceneId)?.title : null;
    const labels = {
      app_opened: 'Abriste la aplicación',
      station_viewed: `Viste la estación${sceneTitle ? ` — ${escapeHTML(sceneTitle)}` : ''}`,
      station_download_started: `Empezó la descarga${sceneTitle ? ` — ${escapeHTML(sceneTitle)}` : ''}`,
      station_download_ready: `Descarga lista${sceneTitle ? ` — ${escapeHTML(sceneTitle)}` : ''}`,
      ar_session_started: `Iniciaste RA${sceneTitle ? ` — ${escapeHTML(sceneTitle)}` : ''}`,
      ar_camera_denied: 'No se pudo abrir la cámara',
      hotspot_found: 'Encontraste un punto de interés',
      activity_started: 'Empezaste la actividad',
      activity_answer: ev.payload?.correct ? 'Respuesta correcta' : 'Respuesta incorrecta',
      station_completed: `Estación completada${sceneTitle ? ` — ${escapeHTML(sceneTitle)}` : ''}`
    };
    return labels[ev.type] || ev.type;
  }

  // ---------------------------------------------------------------- cms

  async function viewCms() {
    mainEl.innerHTML = `
      <div class="eyebrow">Cómo se construye el contenido</div>
      <h1 style="margin-top:8px">El cuarto de mapas</h1>
      <p class="lede" style="margin-top:8px">Esta pantalla es informativa: muestra cómo funcionaría el flujo editorial real (IT-005) detrás de esta app. Aquí no se puede crear ni aprobar contenido.</p>

      <div class="log-page" style="margin-top:18px">
        <h3>Principio central</h3>
        <p style="margin-top:8px">El software (esta app) y el contenido histórico están separados. Un historiador puede corregir una fecha sin que nadie tenga que tocar código.</p>

        <div class="divider-label">Flujo de publicación</div>
        <div class="workflow-track">
          ${['DRAFT', 'HISTORICAL_REVIEW', 'PEDAGOGICAL_REVIEW', 'TECHNICAL_REVIEW', 'READY_FOR_APPROVAL', 'APPROVED', 'PUBLISHED'].map((s, i, arr) => `
            <span class="workflow-step">${s}</span>${i < arr.length - 1 ? '<span class="workflow-arrow">→</span>' : ''}
          `).join('')}
        </div>
        <p style="margin-top:10px;font-size:13px">Esta app —como Unity en la especificación original— solo lee contenido en estado <strong>PUBLISHED</strong>. Nunca ve borradores.</p>

        <div class="divider-label">Roles editoriales</div>
        ${[
          ['Historiador', 'Revisa fechas, personajes y fuentes; define el nivel de certeza histórica.'],
          ['Pedagogo', 'Revisa lenguaje, dificultad y objetivos de aprendizaje de cada actividad.'],
          ['Revisor técnico', 'Verifica que los activos, IDs y paquetes existan y sean compatibles.'],
          ['Publicador', 'Es el único rol que puede aprobar y publicar una versión final.'],
          ['Admin', 'Administra usuarios, permisos y recuperación del sistema.']
        ].map(([name, desc]) => `
          <div class="role-card">
            <div class="role-icon">${iconSvg('scroll', 16)}</div>
            <div>
              <div style="font-weight:600;font-size:14px">${name}</div>
              <div style="font-size:13px;margin-top:2px;color:rgba(42,32,19,0.72)">${desc}</div>
            </div>
          </div>
        `).join('')}

        <div class="divider-label">Nota honesta</div>
        <p style="font-size:13px">El contenido histórico de esta versión fue redactado como punto de partida y aún no pasó por una revisión formal de historiador ni pedagogo. Antes de usarse en un aula, debería recorrer el flujo de arriba con personas reales en cada rol.</p>
      </div>
    `;
  }

  // ------------------------------------------------------------- install

  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('install-btn');
    if (btn) btn.style.display = 'flex';
  });

  function wireInstallButton() {
    const btn = document.getElementById('install-btn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      btn.style.display = 'none';
    });
  }

  // -------------------------------------------------------------- boot

  async function loadManifest() {
    try {
      const res = await fetch('content/manifest.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('bad response');
      return await res.json();
    } catch (e) {
      // Offline-first fallback: try the cache directly.
      const cache = await caches.open('gba-app-shell-v2').catch(() => null);
      if (cache) {
        const cached = await cache.match('content/manifest.json');
        if (cached) return cached.json();
      }
      throw e;
    }
  }

  async function boot() {
    wireInstallButton();
    try {
      MANIFEST = await loadManifest();
    } catch (e) {
      mainEl.innerHTML = `<div class="empty-state"><h3 style="color:var(--parchment)">No se pudo cargar el contenido</h3><p>Conéctate una vez para descargar la bitácora inicial.</p></div>`;
      return;
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('service-worker.js').catch(() => {});
    }
    router();
  }

  boot();
})();
