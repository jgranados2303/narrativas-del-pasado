/* ==========================================================================
   telemetry.js
   Event taxonomy inspired by IT-009. Every event answers one of:
     ¿ESTÁ FUNCIONANDO? · ¿QUÉ ESTÁ FALLANDO? · ¿DÓNDE? · ¿QUÉ IMPACTO TIENE?
   for the technical side, and the four analytics questions
   (entienden el flujo / inician RA / completan / dónde hay fricción)
   for the product side. All events stay on-device — see README for why
   there is no real analytics backend wired up.
   ========================================================================== */

const Telemetry = {
  async track(type, payload) {
    try {
      await window.GBA_DB.logEvent(type, payload);
    } catch (e) {
      // Telemetry must never break the experience.
      console.warn('[telemetry] failed to log', type, e);
    }
  },

  async kpis(manifest) {
    const [events, progressAll, downloadsAll] = await Promise.all([
      window.GBA_DB.getAllEvents(),
      window.GBA_DB.getAllProgress(),
      window.GBA_DB.getAllDownloads()
    ]);

    const totalScenes = manifest.scenes.length;
    const completed = progressAll.filter(p => p.completedAt).length;
    const hotspotsFound = progressAll.reduce((sum, p) => sum + (p.hotspotsFound?.length || 0), 0);
    const totalHotspots = manifest.scenes.reduce((sum, s) => sum + s.hotspots.length, 0);
    const arSessions = events.filter(e => e.type === 'ar_session_started').length;
    const downloadsReady = downloadsAll.filter(d => d.status === 'READY').length;

    const firstEvent = events.reduce((min, e) => (min === null || e.ts < min ? e.ts : min), null);
    const lastEvent = events.reduce((max, e) => (max === null || e.ts > max ? e.ts : max), null);

    return {
      totalScenes,
      completed,
      completionRate: totalScenes ? Math.round((completed / totalScenes) * 100) : 0,
      hotspotsFound,
      totalHotspots,
      arSessions,
      downloadsReady,
      firstEvent,
      lastEvent
    };
  },

  async recentLog(limit = 12) {
    const events = await window.GBA_DB.getAllEvents();
    return events.sort((a, b) => b.ts - a.ts).slice(0, limit);
  }
};

const EventTypes = {
  APP_OPENED: 'app_opened',
  STATION_VIEWED: 'station_viewed',
  STATION_DOWNLOAD_STARTED: 'station_download_started',
  STATION_DOWNLOAD_READY: 'station_download_ready',
  AR_SESSION_STARTED: 'ar_session_started',
  AR_CAMERA_DENIED: 'ar_camera_denied',
  HOTSPOT_FOUND: 'hotspot_found',
  ACTIVITY_STARTED: 'activity_started',
  ACTIVITY_ANSWER: 'activity_answer',
  STATION_COMPLETED: 'station_completed'
};

window.Telemetry = Telemetry;
window.EventTypes = EventTypes;
