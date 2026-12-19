// AntiDoomscroll — popup: статистика, пауза защиты, настройки.

const CHECKBOX_KEYS = [
  'blockShorts',
  'blockClips',
  'blockHomeFeed',
  'blockRecommendations',
  'interstitial',
  'strictMode'
];

const SLIDER_KEYS = ['interstitialDelaySec', 'dailyLimitMin', 'breakEveryMin'];

function formatMinutes(sec) {
  const min = Math.round((sec || 0) / 60);
  if (min < 60) return min + ' мин';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? h + ' ч ' + m + ' мин' : h + ' ч';
}

function renderStats(stats) {
  document.getElementById('stat-youtube').textContent = formatMinutes(stats.youtubeSec);
  document.getElementById('stat-vk').textContent = formatMinutes(stats.vkSec);
  document.getElementById('stat-total').textContent = formatMinutes(
    (stats.youtubeSec || 0) + (stats.vkSec || 0)
  );
}

function renderSliderValue(key, value) {
  const el = document.getElementById('val-' + key);
  if (!el) return;
  if (key === 'interstitialDelaySec') el.textContent = value + ' с';
  else if (key === 'dailyLimitMin') el.textContent = value > 0 ? value + ' мин' : 'без лимита';
  else if (key === 'breakEveryMin') el.textContent = value > 0 ? value + ' мин' : 'выкл';
}

function renderSnooze(settings) {
  const status = document.getElementById('snooze-status');
  const buttons = document.getElementById('snooze-buttons');
  const cancel = document.getElementById('snooze-cancel');
  const until = settings.snoozeUntil || 0;
  if (until > Date.now()) {
    const time = new Date(until).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit'
    });
    status.textContent = 'Защита выключена до ' + time;
    buttons.style.display = 'none';
    cancel.hidden = false;
  } else {
    status.textContent = 'Защита активна';
    buttons.style.display = '';
    cancel.hidden = true;
  }
}

function bindSettings(settings) {
  CHECKBOX_KEYS.forEach((key) => {
    const input = document.getElementById('set-' + key);
    input.checked = !!settings[key];
    input.addEventListener('change', () => save({ [key]: input.checked }));
  });

  SLIDER_KEYS.forEach((key) => {
    const input = document.getElementById('set-' + key);
    input.value = settings[key];
    renderSliderValue(key, Number(settings[key]));
    input.addEventListener('input', () => renderSliderValue(key, Number(input.value)));
    input.addEventListener('change', () => save({ [key]: Number(input.value) }));
  });

  renderSnooze(settings);
}

async function save(patch) {
  try {
    await chrome.runtime.sendMessage({ type: 'setSettings', settings: patch });
  } catch (e) {
    // Фон недоступен — настройки не сохранились.
  }
}

async function snooze(minutes) {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'snooze', minutes });
    renderSnooze(res.settings);
  } catch (e) {}
}

function bindSnooze() {
  document.querySelectorAll('[data-snooze]').forEach((btn) => {
    btn.addEventListener('click', () => snooze(Number(btn.dataset.snooze)));
  });
  document.getElementById('snooze-cancel').addEventListener('click', () => snooze(0));
}

async function load() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'getStats' });
    renderStats(res.stats);
    bindSettings(res.settings);
    bindSnooze();
  } catch (e) {
    document.querySelector('.footer').textContent = 'Не удалось загрузить настройки.';
  }
}

load();
