// AntiDoomscroll — пауза-страница.
// Показывается при листании Shorts/Клипов: дыхательная анимация, задержка,
// затем (если не строгий режим и лимит не исчерпан) кнопка «Продолжить на 5 минут».

(() => {
  'use strict';

  const params = new URLSearchParams(location.search);
  const target = params.get('target') || '';
  const kind = params.get('kind') || 'shorts';
  const site = params.get('site') || 'youtube';
  const delaySec = Math.max(0, Number(params.get('delay') || 0));
  const strict = params.get('strict') === '1';
  const limitReached = params.get('limit') === '1';
  const home = params.get('home') || 'https://www.youtube.com/';

  const titleEl = document.getElementById('title');
  const messageEl = document.getElementById('message');
  const countdownEl = document.getElementById('countdown');
  const btnHome = document.getElementById('btn-home');
  const btnContinue = document.getElementById('btn-continue');

  const names = {
    shorts: 'YouTube Shorts',
    clips: 'VK Клипы'
  };
  const name = names[kind] || 'ленту коротких видео';

  btnHome.addEventListener('click', () => {
    location.href = home;
  });

  if (limitReached) {
    titleEl.textContent = 'Дневной лимит исчерпан';
    messageEl.textContent =
      'Сегодня вы уже потратили на YouTube и VK всё отведённое время. ' +
      'Ленты подождут до завтра — займитесь чем-нибудь настоящим 🌿';
    btnContinue.style.display = 'none';
    countdownEl.textContent = '';
    return;
  }

  if (strict) {
    titleEl.textContent = 'Строгий режим';
    messageEl.textContent =
      'Листать ' + name + ' запрещено. Первый ролик вы уже посмотрели — ' +
      'теперь закройте вкладку и займитесь чем-нибудь настоящим.';
    btnContinue.style.display = 'none';
    countdownEl.textContent = '';
    return;
  }

  titleEl.textContent = 'Лента коротких видео';
  messageEl.textContent =
    'Вы перешли к следующему ролику. Именно так работает бесконечная лента: ' +
    'один ролик незаметно превращается в час. Продолжить листать ещё на 5 минут?';

  btnContinue.textContent = 'Продолжить на 5 минут';
  if (target) {
    btnContinue.addEventListener('click', async () => {
      // Выдаём льготный период на 5 минут и переходим к ролику.
      try {
        await chrome.runtime.sendMessage({ type: 'grantGrace', site });
      } catch (e) {}
      location.href = target;
    });
  } else {
    btnContinue.style.display = 'none';
  }

  // Обратный отсчёт до активации кнопки «Продолжить».
  let remaining = delaySec;
  function tick() {
    if (remaining <= 0) {
      countdownEl.textContent = 'Можно продолжать — если вы уверены.';
      btnContinue.disabled = false;
      return;
    }
    countdownEl.textContent =
      'Кнопка «Продолжить» появится через ' + remaining + ' сек…';
    remaining -= 1;
    setTimeout(tick, 1000);
  }
  tick();
})();
