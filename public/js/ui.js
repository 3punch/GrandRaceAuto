/* =========================================================
   UI helpers — screens, menus, lobby DOM, toasts
   ========================================================= */
window.UI = (function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];

  const els = {};
  let currentScreen = 'home';

  function cache() {
    for (const el of document.querySelectorAll('[id]')) els[el.id] = el;
  }

  function show(screen) {
    currentScreen = screen;
    for (const s of $$('.screen')) s.classList.toggle('active', s.id === 'screen-' + screen);
  }

  function toast(msg, ms = 1500) {
    const t = els.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._t);
    t._t = setTimeout(() => t.classList.remove('show'), ms);
  }

  function bigMsg(html, ms = 1200) {
    const b = els['big-msg'];
    if (!b) return;
    b.innerHTML = html;
    b.classList.add('show');
    clearTimeout(b._t);
    b._t = setTimeout(() => b.classList.remove('show'), ms);
  }

  function fmtTime(ms) {
    if (ms == null || !isFinite(ms)) return '--:--.--';
    const total = Math.max(0, ms) / 1000;
    const m = Math.floor(total / 60);
    const s = Math.floor(total % 60);
    const cs = Math.floor((total * 100) % 100);
    return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
  }

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function isTouch() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  }

  return { $, $$, els, cache, show, toast, bigMsg, fmtTime, ordinal, el, isTouch,
    get screen() { return currentScreen; } };
})();
