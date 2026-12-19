// AntiDoomscroll — общий код контент-скриптов (YouTube + VK).
// Пульс времени, напоминания о перерыве, оверлей лимита, пауза-редирект.

(() => {
  'use strict';

  const HEARTBEAT_SEC = 5;
  let settings = null;
  let limitReached = false;
  let sessionSec = 0; // непрерывное время на видимой вкладке
  const settingsListeners = [];

  async function fetchSettings() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'getSettings' });
      if (res && res.settings) settings = res.settings;
    } catch (e) {
      // Контекст расширения инвалидирован (например, после перезагрузки) — молча выходим.
    }
    return settings;
  }

  function onSettingsChanged(cb) {
    settingsListeners.push(cb);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'settingsChanged') {
      settings = msg.settings;
      settingsListeners.forEach((cb) => cb());
    }
  });

  // Ведём пользователя на паузу-страницу (или сразу домой, если пауза выключена).
  function redirectToInterstitial({ targetUrl, kind, homeUrl }) {
    if (!settings || !settings.interstitial) {
      location.replace(homeUrl);
      return;
    }
    chrome.runtime
      .sendMessage({ type: 'openInterstitial', targetUrl, kind, homeUrl })
      .catch(() => location.replace(homeUrl));
  }

  // Пульс: каждые 5 секунд видимой вкладки шлём время в фон.
  function startHeartbeat(site) {
    setInterval(() => {
      if (document.visibilityState !== 'visible') {
        sessionSec = 0;
        return;
      }
      sessionSec += HEARTBEAT_SEC;

      chrome.runtime
        .sendMessage({ type: 'heartbeat', site, seconds: HEARTBEAT_SEC })
        .then((res) => {
          if (!res) return;
          if (res.settings) settings = res.settings;
          if (res.limitReached && !limitReached) {
            limitReached = true;
            showLimitOverlay();
          }
        })
        .catch(() => {});

      if (
        settings &&
        settings.breakEveryMin > 0 &&
        sessionSec >= settings.breakEveryMin * 60
      ) {
        sessionSec = 0;
        showBreakOverlay(settings.breakEveryMin);
      }
    }, HEARTBEAT_SEC * 1000);
  }

  // ---------- Оверлеи ----------

  function ensureOverlayRoot() {
    let root = document.getElementById('antidoom-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'antidoom-root';
      (document.body || document.documentElement).appendChild(root);
    }
    return root;
  }

  function showOverlay(html) {
    const root = ensureOverlayRoot();
    root.innerHTML =
      '<div class="antidoom-backdrop"><div class="antidoom-card">' +
      html +
      '</div></div>';
    return root;
  }

  function closeOverlay() {
    const root = document.getElementById('antidoom-root');
    if (root) root.innerHTML = '';
  }

  function closeTab() {
    window.close();
    // window.close() работает только для вкладок, открытых скриптом, —
    // на всякий случай уводим на пустую страницу.
    setTimeout(() => {
      if (!document.hidden) location.href = 'about:blank';
    }, 300);
  }

  function showBreakOverlay(minutes) {
    const root = showOverlay(
      '<div class="antidoom-emoji">🌿</div>' +
        '<h2>Время на перерыв</h2>' +
        '<p>Вы провели в ленте уже <b>' +
        minutes +
        ' мин</b> без остановки.<br>' +
        'Встаньте, потянитесь, посмотрите в окно. Ваш мозг скажет спасибо.</p>' +
        '<div class="antidoom-actions">' +
        '<button class="antidoom-btn antidoom-btn-primary" id="antidoom-continue">Продолжить</button>' +
        '<button class="antidoom-btn" id="antidoom-close-tab">Закрыть вкладку</button>' +
        '</div>'
    );
    root.querySelector('#antidoom-continue').addEventListener('click', closeOverlay);
    root.querySelector('#antidoom-close-tab').addEventListener('click', closeTab);
  }

  function showLimitOverlay() {
    const root = showOverlay(
      '<div class="antidoom-emoji">🛑</div>' +
        '<h2>Дневной лимит исчерпан</h2>' +
        '<p>Сегодня вы уже потратили на YouTube и VK всё отведённое время.<br>' +
        'Ленты подождут до завтра. Займитесь чем-нибудь настоящим.</p>' +
        '<div class="antidoom-actions">' +
        '<button class="antidoom-btn antidoom-btn-primary" id="antidoom-close-tab2">Закрыть вкладку</button>' +
        '</div>' +
        '<p class="antidoom-hint">Изменить лимит можно в значке расширения в панели браузера.</p>'
    );
    root.querySelector('#antidoom-close-tab2').addEventListener('click', closeTab);
  }

  // ---------- Плейсхолдер вместо ленты YouTube ----------

  function showFeedPlaceholder() {
    if (document.getElementById('antidoom-feed-placeholder')) return;
    const el = document.createElement('div');
    el.id = 'antidoom-feed-placeholder';
    el.className = 'antidoom-feed-placeholder';
    el.innerHTML =
      '<div class="antidoom-emoji">🧘</div>' +
      '<h2>Лента скрыта</h2>' +
      '<p>Главная страница YouTube отключена, чтобы вы не утонули в рекомендациях.<br>' +
      'Ищите что-то конкретное через поиск — или закройте вкладку и займитесь делами.</p>';
    const container =
      document.querySelector('ytd-browse') ||
      document.querySelector('#page-manager') ||
      document.body;
    if (container) container.appendChild(el);
  }

  function hideFeedPlaceholder() {
    const el = document.getElementById('antidoom-feed-placeholder');
    if (el) el.remove();
  }

  window.AntiDoom = {
    fetchSettings,
    onSettingsChanged,
    redirectToInterstitial,
    startHeartbeat,
    showFeedPlaceholder,
    hideFeedPlaceholder,
    getSettings: () => settings,
    isLimitReached: () => limitReached
  };
})();
