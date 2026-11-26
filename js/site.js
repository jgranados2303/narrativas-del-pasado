/* ==========================================================================
   site.js — capa 1 (sitio público)
   - El río se dibuja con el scroll; un sello se enciende por estación.
   - Aparición suave de bloques (respeta prefers-reduced-motion).
   - Botón "Copiar enlace de la app".
   Sin dependencias, sin scripts en línea (compatible con la CSP del sitio).
   ========================================================================== */

(() => {
  'use strict';
  document.documentElement.classList.add('js');

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function reveal() {
    const items = document.querySelectorAll('.reveal');
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach(el => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    items.forEach(el => io.observe(el));
  }

  function river() {
    const voyage = document.querySelector('[data-voyage]');
    const path = document.querySelector('[data-river-path]');
    const clipRect = document.querySelector('[data-river-clip]');
    const lantern = document.querySelector('[data-lantern]');
    const seals = Array.from(document.querySelectorAll('[data-seal]'));
    const stations = Array.from(document.querySelectorAll('[data-station]'));
    if (!voyage || !path || !clipRect || !lantern) return;

    const VB_H = 1000; // alto del viewBox del SVG del río
    const total = path.getTotalLength();

    // El río es monótono en y, así que la x en una y dada se halla por búsqueda binaria.
    function xAtY(y) {
      let lo = 0, hi = total;
      for (let i = 0; i < 26; i++) {
        const mid = (lo + hi) / 2;
        if (path.getPointAtLength(mid).y < y) lo = mid; else hi = mid;
      }
      return path.getPointAtLength(hi).x;
    }

    let sealFractions = [];

    function layout() {
      const vTop = voyage.getBoundingClientRect().top + window.scrollY;
      const vH = voyage.offsetHeight || 1;
      sealFractions = stations.map((st) => {
        const r = st.getBoundingClientRect();
        return clamp((r.top + window.scrollY + r.height / 2 - vTop) / vH, 0.04, 0.96);
      });
      seals.forEach((seal, i) => {
        const f = sealFractions[i] ?? (i + 1) / (seals.length + 1);
        const y = f * VB_H;
        seal.style.left = xAtY(y) + '%';
        seal.style.top = (f * 100) + '%';
      });
      update();
    }

    function update() {
      const r = voyage.getBoundingClientRect();
      const p = clamp((window.innerHeight * 0.5 - r.top) / (r.height || 1), 0, 1);
      const y = p * VB_H;
      clipRect.setAttribute('height', String(y));
      lantern.style.left = xAtY(y) + '%';
      lantern.style.top = (p * 100) + '%';
      seals.forEach((seal, i) => {
        const f = sealFractions[i];
        seal.classList.toggle('lit', f !== undefined && p >= f);
      });
    }

    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { update(); ticking = false; });
    }, { passive: true });
    window.addEventListener('resize', layout);
    if ('ResizeObserver' in window) new ResizeObserver(layout).observe(voyage);
    window.addEventListener('load', layout);
    layout();
  }

  function copyLink() {
    const btn = document.querySelector('[data-copy-link]');
    const status = document.querySelector('[data-copy-status]');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const url = new URL('app/', window.location.href).href;
      try {
        await navigator.clipboard.writeText(url);
        if (status) status.textContent = 'Enlace copiado';
      } catch (e) {
        if (status) status.textContent = url;
      }
      setTimeout(() => { if (status) status.textContent = ''; }, 4000);
    });
  }

  document.addEventListener('DOMContentLoaded', () => { reveal(); river(); copyLink(); });
})();
