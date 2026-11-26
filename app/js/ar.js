/* ==========================================================================
   ar.js
   "AR-lite" experience: a live camera feed with hotspot markers pinned at
   fixed screen coordinates, matching each scene's `hotspots[].x/.y` (as
   percentages of the viewport). Tapping a marker opens the historical
   detail card, exactly like `hotspots` + `activities` in IT-005.

   Honest scope note: this is camera passthrough + 2D overlay, NOT
   plane-tracking / SLAM AR like ARCore in the Unity build IT-005–IT-008
   describe. It intentionally does not pretend otherwise anywhere in the UI.
   ========================================================================== */

const AR = (() => {
  let stream = null;
  let currentScene = null;
  let onHotspotFound = null;
  let onClose = null;

  async function start(scene, stageEl, callbacks) {
    currentScene = scene;
    onHotspotFound = callbacks.onHotspotFound;
    onClose = callbacks.onClose;

    stageEl.innerHTML = renderShell(scene);
    const video = stageEl.querySelector('.ar-video');
    const fallback = stageEl.querySelector('.ar-fallback');

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });
      video.srcObject = stream;
      await video.play();
      fallback.style.display = 'none';
      video.style.display = 'block';
      window.Telemetry.track(window.EventTypes.AR_SESSION_STARTED, { sceneId: scene.id });
    } catch (err) {
      video.style.display = 'none';
      fallback.style.display = 'flex';
      window.Telemetry.track(window.EventTypes.AR_CAMERA_DENIED, { sceneId: scene.id, reason: String(err && err.name) });
    }

    stageEl.querySelector('.ar-close').addEventListener('click', () => stop(stageEl));
    stageEl.querySelectorAll('.ar-hotspot').forEach(el => {
      el.addEventListener('click', () => handleHotspotTap(el, stageEl));
    });

    // Also try to enter fullscreen-ish immersive mode where supported.
    document.body.style.overflow = 'hidden';
  }

  function stop(stageEl) {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    document.body.style.overflow = '';
    if (onClose) onClose();
  }

  async function handleHotspotTap(el, stageEl) {
    const hotspotId = el.dataset.hotspotId;
    const hotspot = currentScene.hotspots.find(h => h.id === hotspotId);
    if (!hotspot) return;
    el.classList.add('found');
    await window.Telemetry.track(window.EventTypes.HOTSPOT_FOUND, { sceneId: currentScene.id, hotspotId });
    if (onHotspotFound) onHotspotFound(hotspot);
    updateProgressBar(stageEl);
  }

  function updateProgressBar(stageEl) {
    const total = stageEl.querySelectorAll('.ar-hotspot').length;
    const found = stageEl.querySelectorAll('.ar-hotspot.found').length;
    const fill = stageEl.querySelector('.ar-progress-fill');
    const label = stageEl.querySelector('.ar-progress-label');
    if (fill) fill.style.width = `${(found / total) * 100}%`;
    if (label) label.textContent = `${found} / ${total} hallazgos`;
  }

  function markFound(stageEl, hotspotId) {
    const el = stageEl.querySelector(`.ar-hotspot[data-hotspot-id="${hotspotId}"]`);
    if (el) el.classList.add('found');
    updateProgressBar(stageEl);
  }

  function iconSvg(name) {
    const icons = {
      bell: '<path d="M12 3a5 5 0 0 0-5 5v3.2c0 .6-.2 1.2-.6 1.6L5 14.5h14l-1.4-1.7a2.4 2.4 0 0 1-.6-1.6V8a5 5 0 0 0-5-5Z"/><path d="M9.5 18a2.5 2.5 0 0 0 5 0"/>',
      ship: '<path d="M3 15l1.5 4.5c.3.9 1.1 1.5 2 1.5h11c.9 0 1.7-.6 2-1.5L21 15"/><path d="M6 15V6h5l4 4h2l-2 5"/><path d="M2 15h20"/>',
      flame: '<path d="M12 22c4 0 6-2.7 6-6 0-3-2-4.7-3-7-1 1.5-1.5 2.3-1.5 3.5 0-2.3-1-4.3-2.8-6C9 8.5 6 10.7 6 15c0 3.3 2 7 6 7Z"/>',
      hammer: '<path d="M14 6l4 4-2.5 2.5-4-4L14 6Z"/><path d="M4 20l6.5-6.5"/><path d="M13 4l3 3"/>',
      church: '<path d="M12 2v4"/><path d="M10 4h4"/><path d="M6 21V10l6-4 6 4v11"/><path d="M6 21h12"/><path d="M10 21v-5h4v5"/>',
      coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8"/><path d="M9.5 10a2.5 2.5 0 0 1 5 0c0 1.5-2.5 1.5-2.5 3.5a2.5 2.5 0 0 0 5 0"/>',
      compass: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-2 5-5 2 2-5 5-2Z"/>',
      shield: '<path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3Z"/>',
      leaf: '<path d="M5 20C5 10 13 4 20 4c0 8-6 15-15 16Z"/><path d="M5 20c2-3 5-6 9-9"/>',
      scroll: '<path d="M6 4h12v3H8a2 2 0 0 0 0 4h8v9H8a2 2 0 0 1-2-2V4Z"/><path d="M18 7a2 2 0 1 0 0 4"/>'
    };
    return icons[name] || icons.compass;
  }

  function renderShell(scene) {
    const hotspots = scene.hotspots.map(h => `
      <button class="ar-hotspot" data-hotspot-id="${h.id}" style="left:${h.x}%; top:${h.y}%" aria-label="${escapeHTML(h.title)}">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${iconSvg(h.icon)}</svg>
      </button>`).join('');

    return `
      <video class="ar-video" playsinline muted></video>
      <div class="ar-fallback" style="display:none">
        <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="var(--brass-bright)" stroke-width="1.5"><path d="M4 8V6a2 2 0 0 1 2-2h2M4 16v2a2 2 0 0 0 2 2h2M20 8V6a2 2 0 0 0-2-2h-2M20 16v2a2 2 0 0 1-2 2h-2"/><circle cx="12" cy="12" r="3.5"/></svg>
        <h3 style="color:var(--parchment)">No pudimos abrir la cámara</h3>
        <p style="max-width:280px">Revisa los permisos de cámara del navegador. Mientras tanto, puedes explorar los hallazgos de esta estación en modo lista.</p>
        <button class="btn btn-ghost ar-list-fallback" style="width:auto;padding:10px 20px">Ver hallazgos en lista</button>
      </div>
      <div class="ar-scrim-top">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div class="eyebrow" style="color:var(--brass-bright)">Estación ${String(scene.sequence).padStart(2,'0')} · RA</div>
            <h3 style="color:#fff;margin-top:4px">${escapeHTML(scene.title)}</h3>
          </div>
          <button class="icon-btn ar-close" aria-label="Cerrar experiencia RA" style="background:rgba(0,0,0,0.4)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
      </div>
      ${hotspots}
      <div class="ar-scrim-bottom">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <span class="eyebrow" style="color:rgba(255,255,255,0.7)">Toca los puntos brillantes</span>
          <span class="ar-progress-label" style="font-family:var(--font-mono);font-size:11px;color:#fff">0 / ${scene.hotspots.length} hallazgos</span>
        </div>
        <div class="ar-progress-track"><div class="ar-progress-fill" style="width:0%"></div></div>
      </div>
    `;
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  return { start, stop, markFound };
})();

window.AR = AR;
