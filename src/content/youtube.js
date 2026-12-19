// AntiDoomscroll — YouTube.
// Скрывает Shorts в ленте/сайдбаре, перехватывает /shorts/, опционально
// скрывает главную ленту и рекомендации при просмотре видео.

(() => {
  'use strict';

  const AntiDoom = window.AntiDoom;
  const SITE = 'youtube';
  const HOME_URL = 'https://www.youtube.com/';

  function isShortsPage() {
    return location.pathname.startsWith('/shorts/');
  }

  function isHomePage() {
    return location.pathname === '/';
  }

  function isWatchPage() {
    return location.pathname === '/watch';
  }

  // Главная защита: если юзер всё же открыл Shorts — уводим на паузу.
  function guard() {
    const settings = AntiDoom.getSettings();
    if (!settings) return;
    if (settings.blockShorts && isShortsPage()) {
      AntiDoom.redirectToInterstitial({
        targetUrl: location.href,
        kind: 'shorts',
        homeUrl: HOME_URL
      });
      return;
    }
    applyFeedRules(settings);
  }

  function applyFeedRules(settings) {
    if (!settings) return;

    // 1) Shorts-полки в ленте и в результатах поиска.
    if (settings.blockShorts) {
      document
        .querySelectorAll('ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer')
        .forEach((el) => el.remove());

      // 2) Пункты «Shorts» в боковом меню и мини-меню.
      document.querySelectorAll('a[href^="/shorts"]').forEach((a) => {
        const entry = a.closest(
          'ytd-guide-entry-renderer, tp-yt-paper-item, ytd-mini-guide-entry-renderer'
        );
        if (entry) entry.remove();
        else a.style.display = 'none';
      });
    }

    // 3) Главная лента: скрываем сетку видео, показываем спокойный плейсхолдер.
    const feed = document.querySelector('ytd-rich-grid-renderer');
    if (settings.blockHomeFeed && isHomePage() && feed) {
      feed.style.display = 'none';
      AntiDoom.showFeedPlaceholder();
    } else {
      if (feed) feed.style.display = '';
      AntiDoom.hideFeedPlaceholder();
    }

    // 4) Рекомендации в сайдбаре при просмотре видео.
    const secondary = document.querySelector('#secondary');
    if (secondary) {
      secondary.style.display =
        settings.blockRecommendations && isWatchPage() ? 'none' : '';
    }
  }

  // YouTube — SPA: следим за навигацией и DOM.
  let lastUrl = location.href;
  function onNavigate() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      guard();
    }
  }

  document.addEventListener('yt-navigate-finish', onNavigate);
  window.addEventListener('popstate', onNavigate);

  let domTimer = null;
  new MutationObserver(() => {
    // Троттлинг: не дёргаем правила чаще раза в 300 мс.
    if (domTimer) return;
    domTimer = setTimeout(() => {
      domTimer = null;
      onNavigate();
      applyFeedRules(AntiDoom.getSettings());
    }, 300);
  }).observe(document.documentElement, { childList: true, subtree: true });

  AntiDoom.fetchSettings().then(() => {
    AntiDoom.startHeartbeat(SITE);
    guard();
  });
  AntiDoom.onSettingsChanged(guard);
})();
