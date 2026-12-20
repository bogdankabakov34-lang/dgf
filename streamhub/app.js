/* =========================================================
   StreamPulse — Twitch Streaming Hub (Client Logic)
   ========================================================= */

const STORAGE_KEY = 'streampulse_state_v1';
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('streampulse_sync') : null;

const DEFAULT_STATE = {
  live: true,
  viewers: 142,
  followersTotal: 1284,
  sessionFollows: 18,
  sessionDonates: 3450,
  volume: 0.6,
  alertSound: true,
  alertDuration: 5,
  simEnabled: true,
  twitchChannel: '',
  timer: {
    mode: 'countdown', // countdown | stopwatch | subathon
    seconds: 5400,
    initialSeconds: 5400,
    running: false,
    style: 'timer-neon',
    subathonFollowSec: 60,
    subathonSubSec: 300,
  },
  goal: {
    title: 'Сбор на новый микрофон',
    current: 3450,
    target: 5000,
    unit: '₽',
  },
  poll: {
    active: true,
    question: 'В какую игру идём дальше?',
    options: [
      { label: 'Counter-Strike 2', votes: 24 },
      { label: 'Elden Ring', votes: 18 },
      { label: 'Just Chatting / Фильм', votes: 9 },
    ],
  },
  ticker: 'Подписывайся на Telegram: @streampulse • Discord: discord.gg/streampulse • Следующий стрим завтра в 19:00 МСК!',
  custom: {
    accent: '#9146ff',
    secondary: '#00f0ff',
    radius: 12,
    font: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    alertAnim: 'pop',
    alertPos: 'top-right',
    obsOpacity: 0,
    customCss: '',
  },
  events: [
    { type: 'follow', user: 'PixelKnight', text: 'подписался на канал', time: '12:04' },
    { type: 'donate', user: 'Elena_GG', text: 'задонатила 500 ₽ — «Топ стрим!»', time: '12:09' },
    { type: 'sub', user: 'DarkWizard', text: 'оформил подписку Tier 1 (3 мес.)', time: '12:14' },
  ],
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      timer: { ...DEFAULT_STATE.timer, ...(parsed.timer || {}) },
      goal: { ...DEFAULT_STATE.goal, ...(parsed.goal || {}) },
      poll: { ...DEFAULT_STATE.poll, ...(parsed.poll || {}) },
      custom: { ...DEFAULT_STATE.custom, ...(parsed.custom || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

let state = loadState();
let chatMessages = [];
let chatPaused = false;
let twitchWs = null;
let twitchChannel = null;
let alertQueue = [];
let alertShowing = false;
let audioCtx = null;

function saveState(broadcast = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
  if (broadcast && channel) {
    channel.postMessage({ type: 'state', state });
  }
}

function formatTime(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
}

function nowTimeStr() {
  return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}

/* =========================================================
   Web Audio Synthesizer (Sounds for Alerts & Soundboard)
   ========================================================= */
function getAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, start, duration, type = 'sine', gainPeak = 0.25, endFreq = null) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const vol = state.volume ?? 0.6;
  if (vol <= 0) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), ctx.currentTime + start + duration);
  }
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  gain.gain.linearRampToValueAtTime(gainPeak * vol, ctx.currentTime + start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + duration + 0.05);
}

function playSound(kind) {
  switch (kind) {
    case 'fanfare':
      playTone(523.25, 0, 0.14, 'triangle', 0.25);
      playTone(659.25, 0.12, 0.14, 'triangle', 0.25);
      playTone(783.99, 0.24, 0.16, 'triangle', 0.28);
      playTone(1046.5, 0.38, 0.42, 'triangle', 0.32);
      break;
    case 'coin':
      playTone(987.77, 0, 0.08, 'square', 0.14);
      playTone(1318.51, 0.07, 0.28, 'square', 0.16);
      break;
    case 'levelup':
      playTone(440, 0, 0.1, 'triangle', 0.22);
      playTone(554.37, 0.09, 0.1, 'triangle', 0.22);
      playTone(659.25, 0.18, 0.1, 'triangle', 0.24);
      playTone(880, 0.27, 0.35, 'triangle', 0.28);
      break;
    case 'bell':
      playTone(880, 0, 0.65, 'sine', 0.28);
      playTone(1760, 0, 0.45, 'sine', 0.12);
      break;
    case 'bass':
      playTone(150, 0, 0.55, 'sawtooth', 0.28, 38);
      break;
    case 'error':
      playTone(240, 0, 0.16, 'sawtooth', 0.18);
      playTone(180, 0.16, 0.26, 'sawtooth', 0.2);
      break;
    case 'laser':
      playTone(1100, 0, 0.18, 'sawtooth', 0.18, 180);
      break;
    case 'pop':
      playTone(320, 0, 0.09, 'sine', 0.25, 680);
      break;
    case 'alarm':
      playTone(880, 0, 0.18, 'square', 0.2);
      playTone(880, 0.25, 0.18, 'square', 0.2);
      playTone(880, 0.5, 0.3, 'square', 0.22);
      break;
    default:
      playTone(587.33, 0, 0.16, 'triangle', 0.2);
      playTone(880, 0.14, 0.25, 'triangle', 0.22);
  }
}

/* =========================================================
   Alerts System (Queue + Banner + Broadcast)
   ========================================================= */
const ALERT_META = {
  follow: { icon: '💜', label: 'Новый фолловер!', sound: 'pop' },
  sub:    { icon: '⭐', label: 'Новая подписка!', sound: 'levelup' },
  donate: { icon: '💰', label: 'Новый донат!', sound: 'coin' },
  raid:   { icon: '🚀', label: 'Входящий рейд!', sound: 'fanfare' },
  gift:   { icon: '🎁', label: 'Подарочные сабы!', sound: 'bell' },
};

function triggerAlert({ type = 'follow', user = 'Viewer', amount = 0, message = '' }, broadcast = true) {
  const meta = ALERT_META[type] || ALERT_META.follow;
  let subText = '';
  if (type === 'follow') {
    subText = `${user} подписался на канал!`;
    if (broadcast) {
      state.followersTotal += 1;
      state.sessionFollows += 1;
      if (state.timer.mode === 'subathon') {
        state.timer.seconds += Number(state.timer.subathonFollowSec || 0);
      }
    }
  } else if (type === 'sub') {
    subText = `${user} оформил подписку!`;
    if (broadcast && state.timer.mode === 'subathon') {
      state.timer.seconds += Number(state.timer.subathonSubSec || 0);
    }
  } else if (type === 'donate') {
    const sum = Number(amount) || 100;
    subText = `${user} задонатил ${sum} ₽`;
    if (broadcast) {
      state.sessionDonates += sum;
      state.goal.current += sum;
    }
  } else if (type === 'raid') {
    const count = Number(amount) || 25;
    subText = `${user} привёл рейд из ${count} зрителей!`;
  } else if (type === 'gift') {
    const count = Number(amount) || 5;
    subText = `${user} подарил ${count} подписок!`;
  }

  const fullText = message ? `${subText} — «${message}»` : subText;

  if (broadcast) {
    state.events.unshift({ type, user, text: fullText, time: nowTimeStr() });
    state.events = state.events.slice(0, 40);
    saveState(true);
    if (channel) {
      channel.postMessage({ type: 'alert', payload: { type, user, amount, message } });
    }
  }

  alertQueue.push({ type, icon: meta.icon, title: meta.label, subText: fullText, sound: meta.sound });
  processAlertQueue();
  renderAll();
}

function processAlertQueue() {
  if (alertShowing || alertQueue.length === 0) return;
  const host = document.getElementById('stage-alert-host') || document.getElementById('obs-alert-host');
  if (!host) return;

  alertShowing = true;
  const item = alertQueue.shift();

  if (state.alertSound) playSound(item.sound);

  const anim = state.custom?.alertAnim || 'pop';
  const el = document.createElement('div');
  el.className = `alert-banner ${item.type} ${anim !== 'pop' ? `anim-${anim}` : ''}`;
  el.innerHTML = `
    <div class="alert-banner-icon">${item.icon}</div>
    <div>
      <div class="alert-banner-title">${escapeHtml(item.title)}</div>
      <div class="alert-banner-sub">${escapeHtml(item.subText)}</div>
    </div>
  `;
  host.appendChild(el);

  const dur = Math.max(2, Number(state.alertDuration) || 5) * 1000;
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => {
      el.remove();
      alertShowing = false;
      processAlertQueue();
    }, 360);
  }, dur);
}

/* =========================================================
   Chat System (Demo + Bot Commands + Twitch IRC Read-Only)
   ========================================================= */
const DEMO_USERS = [
  { name: 'CyberFox_RU', color: '#9146ff', role: 'mod' },
  { name: 'MiraPlay', color: '#ff55a3', role: 'vip' },
  { name: 'Artem_CS2', color: '#00d1ff', role: 'sub' },
  { name: 'KotoVasilii', color: '#ffb300', role: 'viewer' },
  { name: 'NekoChan_99', color: '#00e676', role: 'sub' },
  { name: 'VoltStream', color: '#ff6b6b', role: 'viewer' },
  { name: 'SniperWolf', color: '#7c9eff', role: 'viewer' },
];

const DEMO_LINES = [
  'Всем привет в чате! Как настроение? 🔥',
  'Ого, какой крутой оверлей!',
  'Сколько осталось до конца таймера? !timer',
  'Давайте голосовать в опросе!',
  'Звук отличный, картинка вообще огонь 👌',
  'Кто тоже ждёт следующий стрим?',
  'GG WP! Вот это момент был 😂',
  'Подписался на канал, контентище!',
  '!dice',
  'Лайк поставлен, продолжаем! 💜',
];

const BOT_QUOTES = [
  '«Главное — не тильтовать, а если тильтуешь — делай это красиво»',
  '«Ещё одна катка и точно спать... (нет)»',
  '«Чат — это сердце любого стрима!»',
  '«Каждая подписка добавляет +10 к удаче стримера»',
];

function addChatMessage({ user, text, role = 'viewer', color = '#b78aff', time = nowTimeStr() }, runBot = true) {
  const msg = { user, text, role, color, time };
  chatMessages.push(msg);
  if (chatMessages.length > 120) chatMessages.shift();

  if (channel) channel.postMessage({ type: 'chat', msg });
  renderChat();

  if (runBot && text.startsWith('!')) {
    const cmd = text.trim().split(/\s+/)[0].toLowerCase();
    let reply = null;
    if (cmd === '!timer') reply = `⏱️ Текущее время таймера: ${formatTime(state.timer.seconds)}`;
    else if (cmd === '!dice') reply = `🎲 ${user} выбросил: ${Math.floor(Math.random() * 6) + 1}`;
    else if (cmd === '!social') reply = '🔗 Telegram: @streampulse • Discord: discord.gg/streampulse';
    else if (cmd === '!quote') reply = BOT_QUOTES[Math.floor(Math.random() * BOT_QUOTES.length)];
    else if (cmd === '!help') reply = 'Команды: !timer, !dice, !social, !quote, !help';

    if (reply) {
      setTimeout(() => {
        addChatMessage({ user: 'PulseBot', text: reply, role: 'bot', color: '#2d7ff9' }, false);
      }, 350);
    }
  }
}

function formatBadge(role) {
  const map = {
    broadcaster: ['Стример', 'badge-broadcaster'],
    mod: ['Mod', 'badge-mod'],
    vip: ['VIP', 'badge-vip'],
    sub: ['Sub', 'badge-sub'],
    bot: ['Bot', 'badge-bot'],
  };
  if (!map[role]) return '';
  return `<span class="chat-badge ${map[role][1]}">${map[role][0]}</span>`;
}

function renderChat() {
  const html = chatMessages
    .map(
      (m) => `<div class="chat-msg">
        <span class="chat-time">${escapeHtml(m.time)}</span>
        ${formatBadge(m.role)}
        <span class="chat-user" style="color:${escapeHtml(m.color)}">${escapeHtml(m.user)}:</span>
        <span class="chat-text">${escapeHtml(m.text)}</span>
      </div>`
    )
    .join('');

  ['dash-chat-list', 'full-chat-list', 'obs-chat-list'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = html;
    if (!chatPaused) el.scrollTop = el.scrollHeight;
  });
}

function connectTwitchIRC(chan) {
  disconnectTwitchIRC();
  const clean = chan.trim().toLowerCase().replace(/^#/, '');
  if (!clean) return;
  twitchChannel = clean;
  state.twitchChannel = clean;
  saveState();
  renderObsLinks();
  const statusEl = document.getElementById('twitch-conn-status');
  const badgeEl = document.getElementById('chat-channel-badge');
  if (statusEl) statusEl.textContent = `Статус: Подключение к #${clean}...`;

  try {
    twitchWs = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    twitchWs.onopen = () => {
      twitchWs.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      twitchWs.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`);
      twitchWs.send(`JOIN #${clean}`);
      if (statusEl) statusEl.textContent = `Статус: Подключён к #${clean} (чтение)`;
      if (badgeEl) badgeEl.textContent = clean;
      addChatMessage({ user: 'PulseBot', text: `Подключён к чату Twitch: #${clean}`, role: 'bot', color: '#2d7ff9' }, false);
    };
    twitchWs.onmessage = (evt) => {
      const lines = evt.data.split('\r\n');
      for (const line of lines) {
        if (line.startsWith('PING')) {
          twitchWs.send('PONG :tmi.twitch.tv');
          continue;
        }
        const match = line.match(/PRIVMSG #[^\s]+ :(.*)$/);
        if (match) {
          const text = match[1];
          const nameMatch = line.match(/display-name=([^;]+)/);
          const colorMatch = line.match(/color=(#[0-9a-fA-F]{6})/);
          const modMatch = line.match(/mod=1/);
          const subMatch = line.match(/subscriber=1/);
          const user = (nameMatch && nameMatch[1]) || 'TwitchUser';
          const color = (colorMatch && colorMatch[1]) || '#b78aff';
          const role = modMatch ? 'mod' : subMatch ? 'sub' : 'viewer';
          addChatMessage({ user, text, role, color }, false);
        }
      }
    };
    twitchWs.onerror = () => {
      if (statusEl) statusEl.textContent = 'Статус: Ошибка подключения (возможен блок сети)';
    };
    twitchWs.onclose = () => {
      if (twitchChannel && statusEl) statusEl.textContent = 'Статус: Соединение закрыто';
    };
  } catch {
    if (statusEl) statusEl.textContent = 'Статус: Не удалось открыть WebSocket';
  }
}

function disconnectTwitchIRC() {
  twitchChannel = null;
  state.twitchChannel = '';
  saveState();
  renderObsLinks();
  if (twitchWs) {
    try { twitchWs.close(); } catch {}
    twitchWs = null;
  }
  const statusEl = document.getElementById('twitch-conn-status');
  const badgeEl = document.getElementById('chat-channel-badge');
  if (statusEl) statusEl.textContent = 'Статус: Демо-режим';
  if (badgeEl) badgeEl.textContent = 'demo_channel';
}

/* =========================================================
   Rendering Dashboard / Tabs / OBS
   ========================================================= */
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function renderTimer() {
  const formatted = formatTime(state.timer.seconds);
  const modeNames = { countdown: 'Обратный отсчёт', stopwatch: 'Секундомер', subathon: 'Сабатон' };
  setText('dash-timer', formatted);
  setText('dash-timer-big', formatted);
  setText('main-timer-display', formatted);
  setText('obs-timer-display', formatted);
  setText('dash-timer-state', state.timer.running ? `Идёт (${modeNames[state.timer.mode]})` : 'На паузе');
  setText('main-timer-subtitle', `Режим: ${modeNames[state.timer.mode]} • ${state.timer.running ? 'Запущен' : 'На паузе'}`);

  ['dash-timer-big', 'main-timer-display', 'obs-timer-display'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('timer-neon', 'timer-cyber', 'timer-minimal');
    el.classList.add(state.timer.style || 'timer-neon');
  });

  document.querySelectorAll('#timer-mode-group .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.timer.mode);
  });
}

function renderGoals() {
  const { title, current, target, unit } = state.goal;
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const nums = `${current.toLocaleString('ru-RU')} / ${target.toLocaleString('ru-RU')} ${unit}`;

  setText('dash-goal-title', title);
  setText('dash-goal-nums', nums);
  setText('goal-preview-title', title);
  setText('goal-preview-nums', nums);
  setText('goal-percent-label', `${pct}%`);
  setText('obs-goal-title', title);
  setText('obs-goal-nums', nums);

  ['dash-goal-fill', 'goal-preview-fill', 'obs-goal-fill'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.width = `${pct}%`;
  });
}

function renderPoll() {
  setText('poll-question-view', state.poll.question);
  setText('poll-status-badge', state.poll.active ? 'Активен' : 'Завершён');
  const toggleBtn = document.getElementById('poll-toggle-btn');
  if (toggleBtn) toggleBtn.textContent = state.poll.active ? 'Завершить опрос' : 'Возобновить опрос';

  const container = document.getElementById('poll-options-view');
  if (!container) return;
  const total = state.poll.options.reduce((acc, o) => acc + o.votes, 0);
  container.innerHTML = state.poll.options
    .map((o, idx) => {
      const pct = total > 0 ? Math.round((o.votes / total) * 100) : 0;
      return `<div class="poll-opt" data-vote-idx="${idx}">
        <div class="poll-opt-bar" style="width:${pct}%"></div>
        <div class="poll-opt-content">
          <span>${escapeHtml(o.label)}</span>
          <span>${o.votes} (${pct}%)</span>
        </div>
      </div>`;
    })
    .join('');

  container.querySelectorAll('.poll-opt').forEach((el) => {
    el.addEventListener('click', () => {
      if (!state.poll.active) return;
      const i = Number(el.dataset.voteIdx);
      state.poll.options[i].votes += 1;
      saveState();
      renderPoll();
    });
  });
}

function renderEvents() {
  const icons = { follow: '💜', sub: '⭐', donate: '💰', raid: '🚀', gift: '🎁' };
  const html = state.events
    .map(
      (ev) => `<li class="event-item ${escapeHtml(ev.type)}">
        <span>${icons[ev.type] || '🔔'}</span>
        <span class="event-meta">${escapeHtml(ev.text)}</span>
        <span class="event-time">${escapeHtml(ev.time)}</span>
      </li>`
    )
    .join('');

  const dashList = document.getElementById('dash-events-list');
  const fullList = document.getElementById('full-events-list');
  if (dashList) dashList.innerHTML = html;
  if (fullList) fullList.innerHTML = html;
}

function renderStatsAndLive() {
  setText('sidebar-viewers', state.viewers.toLocaleString('ru-RU'));
  setText('sidebar-followers', state.followersTotal.toLocaleString('ru-RU'));
  setText('dash-viewers', state.viewers.toLocaleString('ru-RU'));
  setText('dash-follows', state.sessionFollows.toLocaleString('ru-RU'));
  setText('dash-donates', `${state.sessionDonates.toLocaleString('ru-RU')} ₽`);

  const dot = document.getElementById('live-dot');
  const lbl = document.getElementById('live-label');
  const btn = document.getElementById('toggle-live-btn');
  if (dot) dot.classList.toggle('offline', !state.live);
  if (lbl) lbl.textContent = state.live ? 'ЭФИР (ДЕМО)' : 'ОФФЛАЙН';
  if (btn) btn.textContent = state.live ? 'Стоп' : 'В эфир';

  setText('ticker-preview-text', state.ticker);
  setText('obs-ticker-text', state.ticker);
}

function renderObsLinks() {
  const host = document.getElementById('obs-links-list');
  if (!host) return;
  const base = window.location.href.split('?')[0];
  const ch = state.twitchChannel ? `&channel=${encodeURIComponent(state.twitchChannel)}` : '';
  const widgets = [
    { key: 'timer', name: '⏱️ Таймер / Сабатон', size: '500 × 160', extra: '' },
    { key: 'chat', name: '💬 Живой чат', size: '420 × 600', extra: ch || '&channel=ВАШ_КАНАЛ' },
    { key: 'alerts', name: '🔔 Оповещения (Алерты)', size: '600 × 220', extra: '' },
    { key: 'goals', name: '🎯 Полоса цели', size: '520 × 120', extra: '' },
    { key: 'ticker', name: '📰 Бегущая строка', size: '1280 × 60', extra: '' },
  ];
  host.innerHTML = widgets
    .map((w) => {
      const url = `${base}?overlay=${w.key}${w.extra}`;
      return `<div class="obs-row">
        <div>
          <strong>${w.name}</strong>
          <div class="muted">Рекомендуемый размер: ${w.size}</div>
        </div>
        <div class="btn-row">
          <code>${escapeHtml(url)}</code>
          <button class="btn btn-sm" data-copy-url="${escapeHtml(url)}">Копировать</button>
          <a class="btn btn-sm btn-primary" href="${escapeHtml(url)}" target="_blank">Открыть</a>
        </div>
      </div>`;
    })
    .join('');

  host.querySelectorAll('[data-copy-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard?.writeText(btn.dataset.copyUrl).then(() => {
        const old = btn.textContent;
        btn.textContent = 'Скопировано!';
        setTimeout(() => (btn.textContent = old), 1500);
      });
    });
  });
}

const THEME_PRESETS = {
  twitch:  { accent: '#9146ff', secondary: '#00f0ff' },
  cyber:   { accent: '#ff2a85', secondary: '#00f0ff' },
  emerald: { accent: '#00e676', secondary: '#00b8d4' },
  sunset:  { accent: '#ff9100', secondary: '#ff2a85' },
  ice:     { accent: '#2979ff', secondary: '#80d8ff' },
};

function applyCustomization() {
  const c = state.custom || DEFAULT_STATE.custom;
  const root = document.documentElement;
  root.style.setProperty('--accent', c.accent);
  root.style.setProperty('--accent-hover', c.accent);
  root.style.setProperty('--accent-soft', `${c.accent}29`);
  root.style.setProperty('--cyan', c.secondary);
  root.style.setProperty('--radius', `${c.radius}px`);
  root.style.setProperty('--font', c.font);

  // Alert host position
  const host = document.getElementById('stage-alert-host');
  if (host) {
    host.classList.remove('pos-top-right', 'pos-top-left', 'pos-top-center', 'pos-bottom-center');
    host.classList.add(`pos-${c.alertPos || 'top-right'}`);
  }

  // OBS background opacity for chat/goals
  const urlBg = new URLSearchParams(window.location.search).get('bg');
  const effectiveOpacity = urlBg !== null ? Number(urlBg) : Number(c.obsOpacity ?? 0);
  const alpha = (Math.max(0, Math.min(100, effectiveOpacity)) / 100).toFixed(2);
  const obsChat = document.getElementById('obs-chat-list');
  if (obsChat) {
    obsChat.style.setProperty('background', Number(alpha) === 0 ? 'transparent' : `rgba(14,14,16,${alpha})`, 'important');
  }
  const obsGoal = document.querySelector('#overlay-root .goal-widget');
  if (obsGoal) obsGoal.style.background = Number(alpha) === 0 ? 'transparent' : `rgba(14,14,16,${alpha})`;

  // Dynamic gradient on progress bars
  document.querySelectorAll('.progress-fill').forEach((el) => {
    el.style.background = `linear-gradient(90deg, ${c.accent}, ${c.secondary})`;
  });

  // Custom CSS injection
  let styleTag = document.getElementById('custom-css-inject');
  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.id = 'custom-css-inject';
    document.head.appendChild(styleTag);
  }
  styleTag.textContent = c.customCss || '';

  // Sync UI inputs
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('custom-accent', c.accent);
  setText('custom-accent-val', c.accent);
  setVal('custom-secondary', c.secondary);
  setText('custom-secondary-val', c.secondary);
  setVal('custom-radius', c.radius);
  setText('custom-radius-val', `${c.radius}px`);
  setVal('custom-font', c.font);
  setVal('custom-alert-anim', c.alertAnim);
  setVal('custom-alert-pos', c.alertPos);
  setVal('custom-obs-opacity', c.obsOpacity);
  setText('custom-opacity-val', `${c.obsOpacity}%`);
  const cssInp = document.getElementById('custom-css-input');
  if (cssInp && document.activeElement !== cssInp) cssInp.value = c.customCss || '';
}

function renderAll() {
  applyCustomization();
  renderStatsAndLive();
  renderTimer();
  renderGoals();
  renderPoll();
  renderEvents();
  renderChat();
}

/* =========================================================
   OBS Overlay Mode (?overlay=...)
   ========================================================= */
function initOverlayMode(mode) {
  document.documentElement.classList.add('overlay-mode');
  document.body.classList.add('overlay-mode');
  document.getElementById('app-shell')?.classList.add('hidden');
  const root = document.getElementById('overlay-root');
  root.classList.remove('hidden');

  if (mode === 'timer') {
    root.innerHTML = `<div id="obs-timer-display" class="timer-display xl timer-neon">00:00:00</div>`;
  } else if (mode === 'chat') {
    const urlParams = new URLSearchParams(window.location.search);
    const fontSize = Math.max(12, Math.min(48, Number(urlParams.get('font')) || 22));
    root.innerHTML = `<div id="obs-chat-list" class="chat-feed full" style="font-size:${fontSize}px;"></div>`;
    const chan = (urlParams.get('channel') || state.twitchChannel || '').trim();
    const isDemo = urlParams.get('demo') === '1';
    if (chan && chan !== 'ВАШ_КАНАЛ') {
      connectTwitchIRC(chan);
    } else if (!isDemo) {
      addChatMessage({
        user: 'PulseBot',
        text: 'Укажите канал в URL: ?overlay=chat&channel=имя_канала',
        role: 'bot',
        color: '#2d7ff9',
      }, false);
    }
  } else if (mode === 'alerts') {
    root.innerHTML = `<div id="obs-alert-host" class="stage-alert-host" style="position:relative;top:0;right:0;"></div>`;
  } else if (mode === 'goals') {
    root.innerHTML = `<div class="goal-widget large" style="max-width:520px;background:rgba(14,14,16,0.75);padding:16px;border-radius:12px;">
      <div class="goal-meta"><span id="obs-goal-title"></span><span id="obs-goal-nums"></span></div>
      <div class="progress-track lg"><div id="obs-goal-fill" class="progress-fill"></div></div>
    </div>`;
  } else if (mode === 'ticker') {
    root.innerHTML = `<div class="ticker-preview"><div class="ticker-badge">LIVE</div><div class="ticker-track"><div id="obs-ticker-text" class="ticker-text"></div></div></div>`;
  }

  renderAll();
}

/* =========================================================
   Event Listeners & Timers
   ========================================================= */
function switchTab(tab) {
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  const titles = {
    dashboard: 'Обзор студии',
    timer: 'Таймер и Сабатон',
    chat: 'Чат Twitch',
    alerts: 'Оповещения и события',
    goals: 'Цели и Опросы',
    soundboard: 'Звуковая панель и строка',
    customize: 'Кастомизация и темы',
    obs: 'Виджеты для OBS Studio',
  };
  setText('page-title', titles[tab] || 'StreamPulse');
}

function bindEvents() {
  // Navigation
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.jump));
  });

  // Topbar
  document.getElementById('sim-toggle')?.addEventListener('change', (e) => {
    state.simEnabled = e.target.checked;
    saveState();
  });
  document.getElementById('master-volume')?.addEventListener('input', (e) => {
    state.volume = Number(e.target.value);
    saveState();
  });
  document.getElementById('quick-test-alert')?.addEventListener('click', () => {
    const types = ['follow', 'sub', 'donate', 'raid', 'gift'];
    const t = types[Math.floor(Math.random() * types.length)];
    triggerAlert({
      type: t,
      user: DEMO_USERS[Math.floor(Math.random() * DEMO_USERS.length)].name,
      amount: t === 'donate' ? 500 : t === 'raid' ? 42 : 5,
      message: 'Тестовое оповещение из StreamPulse!',
    });
  });

  document.getElementById('toggle-live-btn')?.addEventListener('click', () => {
    state.live = !state.live;
    saveState();
    renderStatsAndLive();
  });

  // Timer controls
  document.querySelectorAll('[data-timer-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = btn.dataset.timerAction;
      if (a === 'start') state.timer.running = true;
      if (a === 'pause') state.timer.running = false;
      if (a === 'reset') {
        state.timer.running = false;
        state.timer.seconds = state.timer.mode === 'stopwatch' ? 0 : state.timer.initialSeconds;
      }
      saveState();
      renderTimer();
    });
  });
  document.getElementById('t-start')?.addEventListener('click', () => { state.timer.running = true; saveState(); renderTimer(); });
  document.getElementById('t-pause')?.addEventListener('click', () => { state.timer.running = false; saveState(); renderTimer(); });
  document.getElementById('t-reset')?.addEventListener('click', () => {
    state.timer.running = false;
    state.timer.seconds = state.timer.mode === 'stopwatch' ? 0 : state.timer.initialSeconds;
    saveState();
    renderTimer();
  });
  document.querySelectorAll('[data-timer-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.timer.seconds = Math.max(0, state.timer.seconds + Number(btn.dataset.timerAdd));
      saveState();
      renderTimer();
    });
  });
  document.querySelectorAll('#timer-mode-group .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.timer.mode = btn.dataset.mode;
      saveState();
      renderTimer();
    });
  });
  document.getElementById('set-custom-time')?.addEventListener('click', () => {
    const mins = Math.max(1, Number(document.getElementById('custom-minutes').value) || 60);
    state.timer.initialSeconds = mins * 60;
    state.timer.seconds = mins * 60;
    saveState();
    renderTimer();
  });
  document.getElementById('timer-style-select')?.addEventListener('change', (e) => {
    state.timer.style = e.target.value;
    saveState();
    renderTimer();
  });
  document.getElementById('subathon-follow-sec')?.addEventListener('change', (e) => {
    state.timer.subathonFollowSec = Number(e.target.value) || 0;
    saveState();
  });
  document.getElementById('subathon-sub-sec')?.addEventListener('change', (e) => {
    state.timer.subathonSubSec = Number(e.target.value) || 0;
    saveState();
  });

  // Chat forms
  document.getElementById('dash-chat-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = e.target.querySelector('input');
    const text = inp.value.trim();
    if (!text) return;
    addChatMessage({ user: 'Стример', text, role: 'broadcaster', color: '#ff4f4f' });
    inp.value = '';
  });
  document.getElementById('full-chat-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('full-chat-input');
    const role = document.getElementById('chat-role-select').value;
    const text = inp.value.trim();
    if (!text) return;
    const names = { broadcaster: 'Стример', mod: 'Moderator', vip: 'VIP_Guest', sub: 'SubUser', viewer: 'Viewer' };
    addChatMessage({ user: names[role] || 'User', text, role, color: role === 'broadcaster' ? '#ff4f4f' : '#9146ff' });
    inp.value = '';
  });
  document.getElementById('chat-clear-btn')?.addEventListener('click', () => { chatMessages = []; renderChat(); });
  document.getElementById('chat-pause-btn')?.addEventListener('click', (e) => {
    chatPaused = !chatPaused;
    e.target.textContent = chatPaused ? 'Возобновить' : 'Пауза прокрутки';
  });
  document.getElementById('chat-font-range')?.addEventListener('input', (e) => {
    const val = `${e.target.value}px`;
    setText('chat-font-val', val);
    document.querySelectorAll('.chat-feed').forEach((el) => (el.style.fontSize = val));
  });
  document.getElementById('connect-twitch-btn')?.addEventListener('click', () => {
    const chan = document.getElementById('twitch-channel-input').value;
    if (chan) connectTwitchIRC(chan);
  });
  document.getElementById('disconnect-twitch-btn')?.addEventListener('click', disconnectTwitchIRC);

  // Alerts tab
  document.querySelectorAll('.alert-trigger-card').forEach((card) => {
    card.addEventListener('click', () => {
      triggerAlert({
        type: card.dataset.alertType,
        user: document.getElementById('alert-user-input').value.trim() || 'CyberFox_RU',
        amount: Number(document.getElementById('alert-amount-input').value) || 500,
        message: document.getElementById('alert-message-input').value.trim(),
      });
    });
  });
  document.getElementById('alert-duration-input')?.addEventListener('change', (e) => {
    state.alertDuration = Math.max(2, Number(e.target.value) || 5);
    saveState();
  });
  document.getElementById('alert-sound-toggle')?.addEventListener('change', (e) => {
    state.alertSound = e.target.checked;
    saveState();
  });
  document.getElementById('clear-events-btn')?.addEventListener('click', () => {
    state.events = [];
    saveState();
    renderEvents();
  });

  // Goals
  document.getElementById('save-goal-btn')?.addEventListener('click', () => {
    state.goal.title = document.getElementById('goal-title-input').value.trim() || 'Цель стрима';
    state.goal.current = Number(document.getElementById('goal-current-input').value) || 0;
    state.goal.target = Math.max(1, Number(document.getElementById('goal-target-input').value) || 100);
    state.goal.unit = document.getElementById('goal-unit-input').value.trim() || '₽';
    saveState();
    renderGoals();
  });
  document.querySelectorAll('[data-goal-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.goal.current = Math.max(0, state.goal.current + Number(btn.dataset.goalAdd));
      const inp = document.getElementById('goal-current-input');
      if (inp) inp.value = state.goal.current;
      saveState();
      renderGoals();
    });
  });

  // Poll
  document.getElementById('poll-toggle-btn')?.addEventListener('click', () => {
    state.poll.active = !state.poll.active;
    saveState();
    renderPoll();
  });
  document.getElementById('poll-reset-btn')?.addEventListener('click', () => {
    state.poll.options.forEach((o) => (o.votes = 0));
    saveState();
    renderPoll();
  });
  document.getElementById('poll-create-btn')?.addEventListener('click', () => {
    const q = document.getElementById('poll-question-input').value.trim();
    const lines = document.getElementById('poll-options-input').value.split('\n').map((s) => s.trim()).filter(Boolean);
    if (!q || lines.length < 2) return;
    state.poll = { active: true, question: q, options: lines.map((label) => ({ label, votes: 0 })) };
    saveState();
    renderPoll();
  });

  // Soundboard & Ticker
  document.querySelectorAll('.sound-btn').forEach((btn) => {
    btn.addEventListener('click', () => playSound(btn.dataset.sound));
  });
  document.getElementById('save-ticker-btn')?.addEventListener('click', () => {
    state.ticker = document.getElementById('ticker-input').value.trim() || 'StreamPulse LIVE';
    saveState();
    renderStatsAndLive();
  });

  // Customization
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = THEME_PRESETS[btn.dataset.preset];
      if (!p) return;
      state.custom.accent = p.accent;
      state.custom.secondary = p.secondary;
      saveState();
      applyCustomization();
    });
  });
  document.getElementById('custom-accent')?.addEventListener('input', (e) => {
    state.custom.accent = e.target.value;
    saveState();
    applyCustomization();
  });
  document.getElementById('custom-secondary')?.addEventListener('input', (e) => {
    state.custom.secondary = e.target.value;
    saveState();
    applyCustomization();
  });
  document.getElementById('custom-radius')?.addEventListener('input', (e) => {
    state.custom.radius = Number(e.target.value);
    saveState();
    applyCustomization();
  });
  document.getElementById('custom-font')?.addEventListener('change', (e) => {
    state.custom.font = e.target.value;
    saveState();
    applyCustomization();
  });
  document.getElementById('custom-alert-anim')?.addEventListener('change', (e) => {
    state.custom.alertAnim = e.target.value;
    saveState();
    applyCustomization();
  });
  document.getElementById('custom-alert-pos')?.addEventListener('change', (e) => {
    state.custom.alertPos = e.target.value;
    saveState();
    applyCustomization();
  });
  document.getElementById('custom-obs-opacity')?.addEventListener('input', (e) => {
    state.custom.obsOpacity = Number(e.target.value);
    saveState();
    applyCustomization();
  });
  document.getElementById('apply-css-btn')?.addEventListener('click', () => {
    state.custom.customCss = document.getElementById('custom-css-input').value;
    saveState();
    applyCustomization();
  });
  document.getElementById('clear-css-btn')?.addEventListener('click', () => {
    state.custom.customCss = '';
    document.getElementById('custom-css-input').value = '';
    saveState();
    applyCustomization();
  });
  document.getElementById('reset-theme-btn')?.addEventListener('click', () => {
    state.custom = structuredClone(DEFAULT_STATE.custom);
    saveState();
    applyCustomization();
  });
  document.getElementById('export-config-btn')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'streampulse-config.json';
    a.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById('import-config-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        state = {
          ...structuredClone(DEFAULT_STATE),
          ...parsed,
          timer: { ...DEFAULT_STATE.timer, ...(parsed.timer || {}) },
          goal: { ...DEFAULT_STATE.goal, ...(parsed.goal || {}) },
          poll: { ...DEFAULT_STATE.poll, ...(parsed.poll || {}) },
          custom: { ...DEFAULT_STATE.custom, ...(parsed.custom || {}) },
        };
        saveState();
        renderAll();
      } catch {}
    };
    reader.readAsText(file);
  });

  // Cross-tab sync
  if (channel) {
    channel.onmessage = (e) => {
      const data = e.data;
      if (data.type === 'state') {
        state = data.state;
        renderAll();
      } else if (data.type === 'chat') {
        chatMessages.push(data.msg);
        if (chatMessages.length > 120) chatMessages.shift();
        renderChat();
      } else if (data.type === 'alert') {
        triggerAlert(data.payload, false);
      }
    };
  }
}

/* =========================================================
   Boot & Main Loops
   ========================================================= */
function startLoops() {
  // Clock & Timer tick
  setInterval(() => {
    setText('clock-display', new Date().toLocaleTimeString('ru-RU'));
    if (state.timer.running) {
      if (state.timer.mode === 'stopwatch') {
        state.timer.seconds += 1;
      } else {
        if (state.timer.seconds > 0) {
          state.timer.seconds -= 1;
        } else {
          state.timer.running = false;
          playSound('alarm');
        }
      }
      renderTimer();
    }
  }, 1000);

  // Demo Chat & Viewer fluctuation
  const isChatOverlayNoDemo = overlayParam === 'chat' && params.get('demo') !== '1';
  setInterval(() => {
    if (isChatOverlayNoDemo) return;
    if (!state.simEnabled || !state.live || twitchChannel) return;
    const u = DEMO_USERS[Math.floor(Math.random() * DEMO_USERS.length)];
    const line = DEMO_LINES[Math.floor(Math.random() * DEMO_LINES.length)];
    addChatMessage({ user: u.name, text: line, role: u.role, color: u.color });
    state.viewers = Math.max(10, state.viewers + Math.floor(Math.random() * 5) - 2);
    renderStatsAndLive();
  }, 4500);
}

// Init
const params = new URLSearchParams(window.location.search);
const overlayParam = params.get('overlay');

if (overlayParam) {
  initOverlayMode(overlayParam);
  bindEvents();
  startLoops();
} else {
  // Seed initial chat messages
  addChatMessage({ user: 'PulseBot', text: 'Добро пожаловать в StreamPulse! Попробуйте команды !timer, !dice, !social', role: 'bot', color: '#2d7ff9' }, false);
  addChatMessage({ user: 'CyberFox_RU', text: 'Всем привет! Готовы к стриму? 🔥', role: 'mod', color: '#9146ff' }, false);
  addChatMessage({ user: 'MiraPlay', text: 'Оверлей смотрится супер аккуратно 💜', role: 'vip', color: '#ff55a3' }, false);

  bindEvents();
  renderObsLinks();
  renderAll();
  startLoops();
}
