// AntiDoomscroll — VK.
// Блокирует раздел «Клипы» (vk.com/clips), скрывает ссылки на клипы в меню.

(() => {
  'use strict';

  const AntiDoom = window.AntiDoom;
  const SITE = 'vk';
  const HOME_URL = 'https://vk.com/';

  function isClipsPage() {
    return /^\/clips(\/|$)/.test(location.pathname);
  }

  // Главная защита: если юзер всё же открыл Клипы — уводим на паузу.
  function guard() {
    const settings = AntiDoom.getSettings();
    if (!settings) return;
    if (settings.blockClips && isClipsPage()) {
      AntiDoom.redirectToInterstitial({
        targetUrl: location.href,
        kind: 'clips',
        homeUrl: HOME_URL
      });
      return;
    }
    hideClipsLinks();
  }

  function hideClipsLinks() {
    const settings = AntiDoom.getSettings();
    if (!settings || !settings.blockClips) return;

    document.querySelectorAll('a[href*="/clips"]').forEach((a) => {
      // Скрываем весь пункт меню целиком, а не только ссылку.
      const item = a.closest('li, .LeftNav__item, [class*="LeftNav"]');
      if (item) item.style.display = 'none';
      else a.style.display = 'none';
    });
  }

  // VK — SPA: опрашиваем URL и следим за DOM.
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      guard();
    }
  }, 500);

  let domTimer = null;
  new MutationObserver(() => {
    if (domTimer) return;
    domTimer = setTimeout(() => {
      domTimer = null;
      hideClipsLinks();
    }, 300);
  }).observe(document.documentElement, { childList: true, subtree: true });

  AntiDoom.fetchSettings().then(() => {
    AntiDoom.startHeartbeat(SITE);
    guard();
  });
  AntiDoom.onSettingsChanged(guard);
})();
