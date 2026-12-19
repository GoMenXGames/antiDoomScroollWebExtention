// AntiDoomscroll — фоновый скрипт (service worker, Manifest V3).
// Отвечает за: настройки, статистику времени, дневной лимит,
// льготный период Shorts/Клипов (grace) и временную паузу защиты (snooze).

const DEFAULT_SETTINGS = {
  blockShorts: true,           // предупреждение при листании Shorts
  blockClips: true,            // предупреждения при листании VK Клипов
  blockHomeFeed: true,         // на главной YouTube только поиск, без ленты
  blockRecommendations: true,  // скрывать рекомендации и «следующее видео»
  interstitial: true,          // пауза-страница вместо мгновенного редиректа
  interstitialDelaySec: 10,    // задержка перед кнопкой «Продолжить»
  strictMode: false,           // строгий режим: кнопки «Продолжить» нет вообще
  dailyLimitMin: 0,            // дневной лимит в минутах (0 = без лимита)
  breakEveryMin: 20,           // напоминание о перерыве (0 = выкл)
  snoozeUntil: 0               // защита выключена до этого timestamp (0 = активна)
};

const SITE_YOUTUBE = 'youtube';
const SITE_VK = 'vk';
const GRACE_MIN = 5; // минут листания Shorts/Клипов после «Продолжить»

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

async function getStats() {
  const { stats } = await chrome.storage.local.get('stats');
  const today = todayKey();
  if (!stats || stats.date !== today) {
    return { date: today, youtubeSec: 0, vkSec: 0 };
  }
  return stats;
}

async function addTime(site, seconds) {
  const stats = await getStats();
  if (site === SITE_YOUTUBE) stats.youtubeSec += seconds;
  else if (site === SITE_VK) stats.vkSec += seconds;
  await chrome.storage.local.set({ stats });
  return stats;
}

function totalSec(stats) {
  return (stats.youtubeSec || 0) + (stats.vkSec || 0);
}

async function isLimitReached() {
  const settings = await getSettings();
  if (!settings.dailyLimitMin || settings.dailyLimitMin <= 0) return false;
  const stats = await getStats();
  return totalSec(stats) >= settings.dailyLimitMin * 60;
}

// Льготный период: до какого timestamp разрешено листать Shorts/Клипы.
async function getGrace() {
  const { graceUntil } = await chrome.storage.local.get('graceUntil');
  return graceUntil || { youtube: 0, vk: 0 };
}

async function grantGrace(site) {
  const graceUntil = await getGrace();
  graceUntil[site] = Date.now() + GRACE_MIN * 60 * 1000;
  await chrome.storage.local.set({ graceUntil });
  return graceUntil;
}

function isSnoozed(settings) {
  return !!(settings.snoozeUntil && settings.snoozeUntil > Date.now());
}

async function broadcastSettings(settings) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id) {
      chrome.tabs
        .sendMessage(tab.id, { type: 'settingsChanged', settings })
        .catch(() => {});
    }
  }
}

function notifyLimitReached() {
  chrome.notifications.create(
    {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: 'AntiDoomscroll',
      message: 'Дневной лимит на YouTube и VK исчерпан. Ленты подождут до завтра 🌿'
    },
    () => {}
  );
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      switch (msg.type) {
        case 'heartbeat': {
          // Контент-скрипт шлёт пульс каждые 5 секунд видимой вкладки.
          const stats = await addTime(msg.site, msg.seconds || 5);
          const settings = await getSettings();
          const limitReached =
            settings.dailyLimitMin > 0 &&
            totalSec(stats) >= settings.dailyLimitMin * 60;
          if (limitReached) {
            // Уведомление шлём один раз — на пульсе, который пересёк порог.
            const prev = totalSec(stats) - (msg.seconds || 5);
            if (prev < settings.dailyLimitMin * 60) notifyLimitReached();
          }
          sendResponse({
            ok: true,
            limitReached,
            stats,
            settings,
            snoozed: isSnoozed(settings)
          });
          break;
        }

        case 'getSettings':
          sendResponse({ settings: await getSettings() });
          break;

        case 'getStats':
          sendResponse({ stats: await getStats(), settings: await getSettings() });
          break;

        case 'getState': {
          // Состояние для контент-скрипта: пауза защиты + льготный период.
          const settings = await getSettings();
          const graceUntil = await getGrace();
          sendResponse({
            settings,
            snoozed: isSnoozed(settings),
            graceActive: (graceUntil[msg.site] || 0) > Date.now()
          });
          break;
        }

        case 'setSettings': {
          const settings = { ...(await getSettings()), ...msg.settings };
          await chrome.storage.local.set({ settings });
          await broadcastSettings(settings);
          sendResponse({ ok: true, settings });
          break;
        }

        case 'snooze': {
          // Временно выключить защиту на N минут (0 = включить обратно).
          const settings = await getSettings();
          settings.snoozeUntil =
            msg.minutes > 0 ? Date.now() + msg.minutes * 60 * 1000 : 0;
          await chrome.storage.local.set({ settings });
          await broadcastSettings(settings);
          sendResponse({ ok: true, settings });
          break;
        }

        case 'grantGrace': {
          // Пользователь нажал «Продолжить» — разрешаем листать 5 минут.
          await grantGrace(msg.site);
          sendResponse({ ok: true });
          break;
        }

        case 'openInterstitial': {
          // Контент-скрипт поймал листание Shorts/Клипов — ведём на паузу.
          const settings = await getSettings();
          const limitReached = await isLimitReached();
          const params = new URLSearchParams({
            target: msg.targetUrl || '',
            kind: msg.kind || 'shorts',
            site: msg.site || SITE_YOUTUBE,
            delay: String(settings.interstitialDelaySec),
            strict: settings.strictMode ? '1' : '0',
            limit: limitReached ? '1' : '0',
            home: msg.homeUrl || 'https://www.youtube.com/'
          });
          const url = chrome.runtime.getURL(
            'src/interstitial/interstitial.html?' + params.toString()
          );
          if (sender.tab && sender.tab.id) {
            await chrome.tabs.update(sender.tab.id, { url });
          }
          sendResponse({ ok: true });
          break;
        }

        default:
          sendResponse({ ok: false, error: 'unknown message type' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: String(err) });
    }
  })();
  return true; // ответ асинхронный
});
