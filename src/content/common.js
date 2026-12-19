// AntiDoomscroll — общий код контент-скриптов (YouTube + VK).
// Пульс времени, напоминания о перерыве, оверлей лимита, пауза-редирект,
// временная пауза защиты (snooze) и плейсхолдер главной ленты.

(() => {
  'use strict';

  const HEARTBEAT_SEC = 5;
  let settings = null;
  let limitReached = false;
  let snoozed = false;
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

  function isSnoozed() {
    return snoozed || (settings && settings.snoozeUntil > Date.now());
  }

  // Состояние от фона: пауза защиты + активен ли льготный период.
  async function getState(site) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'getState', site });
      if (res) {
        if (res.settings) settings = res.settings;
        snoozed = !!res.snoozed;
        return res;
      }
    } catch (e) {}
    return { snoozed: isSnoozed(), graceActive: false, settings };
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
  function redirectToInterstitial({ targetUrl, kind, homeUrl, site }) {
    if (!settings || !settings.interstitial) {
      location.replace(homeUrl);
      return;
    }
    chrome.runtime
      .sendMessage({ type: 'openInterstitial', targetUrl, kind, homeUrl, site })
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
          const nowSnoozed = !!res.snoozed;
          if (nowSnoozed !== snoozed) {
            // Пауза защиты включилась/выключилась — переприменить правила.
            snoozed = nowSnoozed;
            settingsListeners.forEach((cb) => cb());
          }
          if (res.limitReached && !limitReached && !nowSnoozed) {
            limitReached = true;
            showLimitOverlay();
          }
        })
        .catch(() => {});

      if (
        !isSnoozed() &&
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

  // ---------- Плейсхолдер главной ленты YouTube (только поиск) ----------

  function showFeedPlaceholder() {
    if (document.getElementById('antidoom-feed-placeholder')) return;
    const el = document.createElement('div');
    el.id = 'antidoom-feed-placeholder';
    el.className = 'antidoom-feed-placeholder';
    el.innerHTML =
      '<div class="antidoom-emoji">🧘</div>' +
      '<h2>Лента скрыта</h2>' +
      '<p>На главной только поиск: ищите что-то конкретное — или просто отдохните.<br>' +
      'Если хочется расслабиться, отключите защиту на время:</p>' +
      '<div class="antidoom-snooze">' +
      '<div class="antidoom-actions">' +
      '<button class="antidoom-btn" data-snooze="5">5 мин</button>' +
      '<button class="antidoom-btn" data-snooze="10">10 мин</button>' +
      '<button class="antidoom-btn" data-snooze="30">30 мин</button>' +
      '<button class="antidoom-btn" data-snooze="60">1 час</button>' +
      '</div></div>';
    el.querySelectorAll('[data-snooze]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chrome.runtime
          .sendMessage({ type: 'snooze', minutes: Number(btn.dataset.snooze) })
          .catch(() => {});
      });
    });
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
    getState,
    isSnoozed,
    onSettingsChanged,
    redirectToInterstitial,
    startHeartbeat,
    showFeedPlaceholder,
    hideFeedPlaceholder,
    getSettings: () => settings,
    isLimitReached: () => limitReached
  };
})();
