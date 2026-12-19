// AntiDoomscroll — YouTube.
// Первый Shorts по прямой ссылке можно посмотреть; при листании к следующему —
// пауза-страница (или 5 минут льготного периода после «Продолжить»).
// На главной только поиск, в видео скрыты рекомендации и плашки «следующее».

(() => {
  'use strict';

  const AntiDoom = window.AntiDoom;
  const SITE = 'youtube';
  const HOME_URL = 'https://www.youtube.com/';

  let hasWatchedShorts = false; // уже смотрели первый ролик в этой сессии
  let lastShortsUrl = null;
  let redirecting = false;

  function isShortsPage() {
    return location.pathname.startsWith('/shorts/');
  }

  function isHomePage() {
    return location.pathname === '/';
  }

  function isWatchPage() {
    return location.pathname === '/watch';
  }

  async function guard() {
    const settings = AntiDoom.getSettings();
    if (!settings) return;

    if (settings.blockShorts && !AntiDoom.isSnoozed() && isShortsPage()) {
      if (!hasWatchedShorts) {
        // Первый ролик по прямой ссылке — разрешаем смотреть.
        hasWatchedShorts = true;
        lastShortsUrl = location.href;
      } else if (location.href !== lastShortsUrl) {
        // Пользователь листает к следующему ролику.
        const state = await AntiDoom.getState(SITE);
        if (state.graceActive) {
          // Льготный период после «Продолжить» — разрешаем.
          lastShortsUrl = location.href;
        } else {
          if (!redirecting) {
            redirecting = true;
            AntiDoom.redirectToInterstitial({
              targetUrl: location.href,
              kind: 'shorts',
              homeUrl: HOME_URL,
              site: SITE
            });
          }
          return;
        }
      }
    } else if (!isShortsPage()) {
      // Ушли с Shorts — следующий заход снова считается «первым».
      hasWatchedShorts = false;
      lastShortsUrl = null;
    }

    applyFeedRules(settings);
  }

  function applyFeedRules(settings) {
    if (!settings) return;
    const snoozed = AntiDoom.isSnoozed();
    const blockShorts = settings.blockShorts && !snoozed;
    const blockHomeFeed = settings.blockHomeFeed && !snoozed;
    const blockRecommendations = settings.blockRecommendations && !snoozed;

    // 1) Shorts-полки в ленте/поиске и пункт «Shorts» в боковом меню.
    document
      .querySelectorAll('ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer')
      .forEach((el) => {
        el.style.display = blockShorts ? 'none' : '';
      });
    document.querySelectorAll('a[href^="/shorts"]').forEach((a) => {
      const entry = a.closest(
        'ytd-guide-entry-renderer, tp-yt-paper-item, ytd-mini-guide-entry-renderer'
      );
      if (entry) entry.style.display = blockShorts ? 'none' : '';
    });

    // 2) Главная: только поиск — скрываем ленту и боковое меню.
    const feed = document.querySelector('ytd-rich-grid-renderer');
    const guide = document.querySelector('#guide');
    if (blockHomeFeed && isHomePage()) {
      if (feed) feed.style.display = 'none';
      if (guide) guide.style.display = 'none';
      AntiDoom.showFeedPlaceholder();
    } else {
      if (feed) feed.style.display = '';
      if (guide) guide.style.display = '';
      AntiDoom.hideFeedPlaceholder();
    }

    // 3) Рекомендации в видео: сайдбар + плашки «следующее видео» (end screen),
    //    включая сетку рекомендаций в полноэкранном режиме.
    const secondary = document.querySelector('#secondary');
    if (secondary) {
      secondary.style.display =
        blockRecommendations && isWatchPage() ? 'none' : '';
    }
    document
      .querySelectorAll(
        'ytd-endscreen-element-renderer, .ytp-endscreen-content, ' +
          '.ytp-fullscreen-grid-stills-container, .ytp-fullscreen-grid'
      )
      .forEach((el) => {
        el.style.display = blockRecommendations && isWatchPage() ? 'none' : '';
      });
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
