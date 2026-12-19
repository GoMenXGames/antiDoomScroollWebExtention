// AntiDoomscroll — VK.
// Первый Клип по прямой ссылке можно посмотреть; при листании к следующему —
// пауза-страница (или 5 минут льготного периода после «Продолжить»).
// В обычных видео скрываются рекомендации.

(() => {
  'use strict';

  const AntiDoom = window.AntiDoom;
  const SITE = 'vk';
  const HOME_URL = 'https://vk.com/';

  let hasWatchedClips = false; // уже смотрели первый клип в этой сессии
  let lastClipsUrl = null;
  let redirecting = false;

  function isClipsPage() {
    return /^\/clips(\/|$)/.test(location.pathname);
  }

  async function guard() {
    const settings = AntiDoom.getSettings();
    if (!settings) return;

    if (settings.blockClips && !AntiDoom.isSnoozed() && isClipsPage()) {
      if (!hasWatchedClips) {
        // Первый клип по прямой ссылке — разрешаем смотреть.
        hasWatchedClips = true;
        lastClipsUrl = location.href;
      } else if (location.href !== lastClipsUrl) {
        // Пользователь листает к следующему клипу.
        const state = await AntiDoom.getState(SITE);
        if (state.graceActive) {
          // Льготный период после «Продолжить» — разрешаем.
          lastClipsUrl = location.href;
        } else {
          if (!redirecting) {
            redirecting = true;
            AntiDoom.redirectToInterstitial({
              targetUrl: location.href,
              kind: 'clips',
              homeUrl: HOME_URL,
              site: SITE
            });
          }
          return;
        }
      }
    } else if (!isClipsPage()) {
      // Ушли с Клипов — следующий заход снова считается «первым».
      hasWatchedClips = false;
      lastClipsUrl = null;
    }

    hideClipsLinks();
  }

  function hideClipsLinks() {
    const settings = AntiDoom.getSettings();
    if (!settings) return;
    const snoozed = AntiDoom.isSnoozed();
    const active = settings.blockClips && !snoozed;

    // Ссылки на Клипы в левом меню — скрываем пункт целиком.
    document.querySelectorAll('a[href*="/clips"]').forEach((a) => {
      const item = a.closest('li, .LeftNav__item, [class*="LeftNav"]');
      const el = item || a;
      el.style.display = active ? 'none' : '';
    });

    // Рекомендации в обычных видео VK.
    const blockRec = settings.blockRecommendations && !snoozed;
    document
      .querySelectorAll('[class*="Recommend"], [class*="recommend"]')
      .forEach((el) => {
        el.style.display = blockRec ? 'none' : '';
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
