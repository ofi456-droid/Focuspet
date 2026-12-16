// FocusPet v6.36 本地測試 — 陪伴計時＋分鐘放寬星幣脫鉤＋補做＋閒置節奏＋速度／抽象詞清除
// 跑法：node tests/v634-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間固定在 2026-12-12（六）12:30 — 白天、中午，不睡覺，sky 場景在時段內（睡著測試另外用 22:30）。
// 注意：這是 node 測試，不是瀏覽器 — 真手機上的拖曳手感、圖層縮放清晰度仍需發版後實機驗證。
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');

const REPO = path.resolve(__dirname, '..');
const JSDOM_DIR = path.join(process.env.HOME || '', 'workspace', 'tools', 'jsdom');
let JSDOM, VirtualConsole;
try {
  ({ JSDOM, VirtualConsole } = require(path.join(JSDOM_DIR, 'node_modules', 'jsdom')));
} catch (e) {
  console.error('找不到 jsdom：請先在 ~/workspace/tools/jsdom 執行 npm install jsdom@31.2.0');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STORAGE_KEY = 'focuspet_adhd_user_data';

// ---------- 讀 shipped 原始檔 ----------
const htmlSrc = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const petsSrc = fs.readFileSync(path.join(REPO, 'data', 'pets.js'), 'utf8');
const itemsSrc = fs.readFileSync(path.join(REPO, 'data', 'items.js'), 'utf8');
const syncSrc = fs.readFileSync(path.join(REPO, 'js', 'sync.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(REPO, 'css', 'style.css'), 'utf8');

// index.html：拔掉所有外部 script（Tailwind CDN、Firebase CDN、Google Fonts），本地檔用 eval 手動依序載入
const cleanHtml = htmlSrc
  .replace(/<script[^>]*src="https?:[^>]*><\/script>/g, '')
  .replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, '')
  .replace(/<link[^>]*fonts\.googleapis[^>]*>/g, '');

// ---------- 假 Firebase（記憶體 Firestore） ----------
function makeFakeFirebase() {
  const docs = new Map();
  const listeners = [];
  const sets = [];
  const api = {
    failSets: false,
    sets,
    docs,
    apps: [],
    initializeApp() {},
    firestore() { return firestore; },
    emitPublic(ideas) {
      for (const k of [...docs.keys()]) if (k.startsWith('public_game_ideas/')) docs.delete(k);
      (ideas || []).forEach((it) => docs.set('public_game_ideas/' + it.id, it));
      emit('public_game_ideas');
    },
  };
  function emit(name) {
    const snapDocs = [...docs.entries()]
      .filter(([k]) => k.startsWith(name + '/'))
      .map(([k, d]) => ({ id: k.slice(name.length + 1), data: () => d }));
    const snap = { forEach(fn) { snapDocs.forEach(fn); } };
    listeners.filter((l) => l.name === name).forEach((l) => l.cb(snap));
  }
  const firestore = {
    collection(name) {
      const col = {
        orderBy() { return col; },
        limit() { return col; },
        onSnapshot(cb) { listeners.push({ name, cb }); return () => {}; },
        doc(id) {
          return {
            set(data) {
              if (api.failSets) return Promise.reject(new Error('fake offline'));
              docs.set(name + '/' + id, data);
              sets.push({ collection: name, id, data });
              emit(name);
              return Promise.resolve();
            },
            update(data) {
              const k = name + '/' + id;
              docs.set(k, { ...(docs.get(k) || {}), ...data });
              emit(name);
              return Promise.resolve();
            },
            get() {
              const d = docs.get(name + '/' + id);
              return Promise.resolve({ exists: !!d, data: () => d || null });
            },
          };
        },
      };
      return col;
    },
    runTransaction(fn) {
      const tx = { get: async (ref) => ref.get(), update: (ref, data) => ref.update(data) };
      return Promise.resolve().then(() => fn(tx));
    },
  };
  return api;
}

// ---------- 開機：新 jsdom → 假時間／假 firebase／假語音 → 寫入 seed → 依序 eval 四個檔案 ----------
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0], reducedMotion = false } = {}) {
  const fake = makeFakeFirebase();
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  const RealDate = window.Date;
  const FIXED = new RealDate(...fakeTime).getTime();
  let fakeNow = FIXED; // v6.73：陪伴計時改時間戳差，假時間要能推進（tickTimer 每 tick 前進 1 秒）
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = FIXED;
  const spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; } };
  window.speechSynthesis = { cancel() {}, speak(u) { spoken.push(u.text); }, getVoices: () => [] };
  window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  window.firebase = fake;
  window.matchMedia = (query) => ({ matches: !!reducedMotion && query.includes('prefers-reduced-motion'), media: query, addEventListener() {}, removeEventListener() {} });
  const intervals = [];
  window.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; };
  window.clearInterval = () => {};
  // v6.36：閒置動作改 setTimeout 90–120 秒隨機 — 長計時器攔下來手動觸發，短的照常真的跑
  const timeouts = [];
  const realSetTimeout = window.setTimeout.bind(window);
  const realClearTimeout = window.clearTimeout.bind(window);
  window.setTimeout = (fn, ms, ...args) => {
    if (ms >= 3600) { const t = { fn, ms, id: `fake-${timeouts.length}` }; timeouts.push(t); return t.id; }
    return realSetTimeout(fn, ms, ...args);
  };
  window.clearTimeout = (id) => {
    const i = timeouts.findIndex((t) => t.id === id);
    if (i >= 0) timeouts.splice(i, 1); else realClearTimeout(id);
  };
  if (seed) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  if (storage) for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(flags)) window.localStorage.setItem(k, v);
  window.eval(petsSrc);
  window.eval(itemsSrc);
  window.eval(syncSrc);
  window.eval(appSrc);
  const stored = () => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  };
  const dumpStorage = () => {
    const out = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      out[k] = window.localStorage.getItem(k);
    }
    return out;
  };
  return {
    dom, window, document, fake, spoken, stored, dumpStorage, intervals, timeouts,
    advanceTime(ms) { fakeNow += ms; },
    close() { try { dom.window.close(); } catch (e) {} },
  };
}

let DEFAULT_STATE = null;
function getDefaultState() {
  if (!DEFAULT_STATE) {
    const b = boot();
    DEFAULT_STATE = JSON.parse(JSON.stringify(b.window.FocusPetSync.loadLocalState()));
    b.close();
  }
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}
function seed(mutator) {
  const s = getDefaultState();
  s.lastResetDate = '2026-12-12';
  if (mutator) mutator(s);
  return s;
}

function q(doc, sel) { const el = doc.querySelector(sel); assert.ok(el, `找不到 ${sel}`); return el; }
function click(el) { el.click(); }


function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
function toastText(doc) { return q(doc, '#toastContainer').textContent; }
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// ==================== 陪伴計時 ====================
function openFocus(doc, id) {
  click(q(doc, `[data-action="focus-daily"][data-id="${id}"]`));
  assert.ok(!q(doc, '#focusOverlay').classList.contains('hidden'), '專注畫面打開');
}
function tickTimer(b, n) {
  const t = b.intervals.filter((x) => x.ms === 1000).pop();
  assert.ok(t, '有 1 秒陪伴計時 interval');
  // v6.73：elapsed 由時間戳差算 — 每 tick 先把假時間前進 1 秒再觸發重畫
  for (let i = 0; i < n; i++) { b.advanceTime(1000); t.fn(); }
}

test('陪伴計時：圓圈長大、固定綠、無秒數、無細進度條、無孩子倒數切換', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    assert.ok(!doc.querySelector('#timerProgressBar'), '細進度條已刪');
    assert.ok(!doc.querySelector('#btnTimerMode'), '孩子側倒數切換已刪');
    assert.ok(!doc.body.textContent.includes('超過時間也不扣分'), '「超過不扣分」小字已刪');
    openFocus(doc, 'q_lunch'); // 12:30 Now 卡就是午餐，陪伴 20 分鐘
    const pie = q(doc, '#timerPie');
    assert.equal(Number(pie.dataset.ratio), 0, '一開始圓圈是空的');
    click(q(doc, '#btnStartPauseTimer'));
    tickTimer(b, 120);
    const ratio = Number(pie.dataset.ratio);
    assert.ok(ratio > 0 && ratio < 1, `圓圈長大了：${ratio}`);
    assert.ok(pie.style.background.includes('rgb(52, 211, 153)') || pie.style.background.includes('#34D399'), `固定薄荷綠：${pie.style.background}`);
    assert.ok(!/FBBF24|FB923C|251, 191, 36|251, 146, 60/.test(pie.style.background), '不變黃／橘');
    const display = q(doc, '#timerDisplay').textContent;
    assert.ok(!/\d/.test(display) && !display.includes(':'), `陪伴模式不顯示數字／秒：${display}`);
    assert.equal(q(doc, '#timerDisplay').dataset.elapsedSec, '120');
  } finally { b.close(); }
});

test('到目標不停表不慶祝、繼續往上陪、無語音警告、完成獎勵一樣', () => {
  const run = (ticks) => {
    const b = boot({ seed: seed((s) => {
      s.coins = 50;
      const lunch = s.quests.find((x) => x.id === 'q_lunch');
      lunch.minutes = 1; lunch.coins = 20;
    }) });
    try {
      const doc = b.document;
      openFocus(doc, 'q_lunch');
      click(q(doc, '#btnStartPauseTimer'));
      const cheerBefore = q(doc, '#focusCheerText').textContent;
      tickTimer(b, ticks);
      assert.equal(q(doc, '#focusCheerText').textContent, cheerBefore, '加油句不自動輪換');
      assert.ok(!b.spoken.some((t) => /還剩|時間到/.test(t)), `沒有倒數語音警告：${b.spoken.join('|')}`);
      assert.ok(!toastText(doc).includes('時間到'), '沒有時間到 toast');
      if (ticks > 60) {
        assert.equal(q(doc, '#btnStartPauseTimer').textContent, '⏸ 暫停一下', '過了目標還在陪（不停表）');
        assert.equal(q(doc, '#timerSubLabel').textContent, '我們還在這裡，慢慢做完這一步', '安靜副標');
        assert.ok(!q(doc, '#timerDisplay').textContent.includes('00:00'), '不顯示 00:00');
      }
      click(q(doc, '#btnCompleteFocus'));
      const st = b.stored();
      return { coins: st.coins, xp: st.pet.xp, totalDone: st.pet.totalDone, status: st.quests.find((x) => x.id === 'q_lunch').status };
    } finally { b.close(); }
  };
  const before = run(30);
  const after = run(400); // 目標 60 秒，陪到 400 秒才完成
  assert.deepEqual(after, before, '過了目標完成，星幣／經驗／totalDone 跟提早完成完全一樣');
  assert.equal(after.coins, 70, '午餐 20 星幣全額');
});

test('「再給我一點時間」+3 分鐘、不限次數、不顯示次數', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    openFocus(doc, 'q_lunch');
    const btn = q(doc, '#btnExtendTime');
    assert.ok(btn.textContent.includes('再給我一點時間'));
    const target0 = Number(q(doc, '#timerDisplay').dataset.targetSec);
    click(btn); click(btn); click(btn);
    assert.equal(Number(q(doc, '#timerDisplay').dataset.targetSec), target0 + 540, '按三次 +9 分鐘');
    assert.ok(!/\d/.test(btn.textContent), '按鈕不顯示次數');
    assert.equal(q(doc, '#timerSubLabel').textContent, '好的，我們慢慢來');
  } finally { b.close(); }
});

test('換檔預告專注中不播；家長計時樣式與軟數字（4–5 歲無數字）', () => {
  const b = boot({ seed: seed((s) => { s.profile.timerStyle = 'soft'; s.profile.ageBand = '45'; }) });
  try {
    const doc = b.document;
    b.spoken.length = 0;
    openFocus(doc, 'q_lunch');
    click(q(doc, '#btnStartPauseTimer'));
    tickTimer(b, 90);
    assert.ok(!/\d/.test(q(doc, '#timerDisplay').textContent), '4–5 歲軟數字也不顯示數字');
    const clock = b.intervals.filter((x) => x.ms === 30000).pop();
    clock.fn();
    assert.ok(!b.spoken.some((t) => t.includes('等一下要換成')), '專注中不播換檔預告');
  } finally { b.close(); }
  const b2 = boot({ seed: seed((s) => { s.profile.timerStyle = 'soft'; s.profile.ageBand = '89'; }) });
  try {
    const doc = b2.document;
    openFocus(doc, 'q_lunch');
    click(q(doc, '#btnStartPauseTimer'));
    tickTimer(b2, 125);
    assert.equal(q(doc, '#timerDisplay').textContent, '已經一起做 2 分鐘了', '軟數字只顯示分鐘、不顯示秒');
    click(q(doc, '[data-action="set-timer-style"][data-style="hourglass"]'));
    assert.equal(b2.stored().profile.timerStyle, 'hourglass', '家長可切沙漏並存檔');
  } finally { b2.close(); }
});

test('示範 GIF 一直循環播不藏起來，點示範區從頭再看一次（v6.37 Shi 決定，取代 v6.36 停播）', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    openFocus(doc, 'q_lunch');
    const gif = q(doc, '#focusDemoGif');
    assert.ok(gif.dataset.demoSrc.includes('/gifs/sprout/'), '示範 GIF 已載入');
    assert.ok(!b.timeouts.some((x) => x.ms === 3600), '沒有 3.6 秒停播計時器');
    if (typeof gif.onload === 'function') gif.onload(); // jsdom 不真的載圖，手動觸發載入完成
    assert.ok(!gif.classList.contains('hidden'), '載入後 GIF 一直看得見');
    assert.ok(q(doc, '#focusDemoEmoji').classList.contains('hidden'), 'emoji 不出來搶畫面');
    click(q(doc, '#focusDemoWrap'));
    assert.ok(gif.dataset.demoSrc.includes('/gifs/sprout/'), '點示範區重新播放');
    assert.ok(!b.timeouts.some((x) => x.ms === 3600), '重播也不重新計時停播');
  } finally { b.close(); }
});

// ==================== 分鐘與星幣 ====================
test('新預設分鐘照專家表、星幣不變（日常 215／加分 110）', () => {
  const s = getDefaultState();
  const mins = Object.fromEntries(s.quests.map((x) => [x.id, x.minutes]));
  assert.deepEqual(mins, { q_wakeup: 8, q_brush: 5, q_toilet: 5, q_breakfast: 20, q_lunch: 20, q_contactbook: 8, q_washhands: 5, q_books: 10, q_craft: 8, q_desk: 10, q_eat: 25, q_bath: 15, q_toys: 10, q_pee: 5, q_sleep: 15 });
  assert.equal(s.quests.reduce((a, x) => a + x.coins, 0), 215, '日常星幣維持 215／天');
  const bmins = Object.fromEntries(s.bonusQuests.map((x) => [x.id, x.minutes]));
  assert.deepEqual(bmins, { b1: 5, b2: 5, b3: 5, b4: 5 });
  assert.equal(s.bonusQuests.reduce((a, x) => a + x.coins, 0), 110, '加分星幣維持 110');
  assert.ok(itemsSrc.includes("minutesByAge: { '45': 10, '67': 10, '89': 15, all: 10 }"), '功課範本依年齡 10／15');
});

test('schema 24 遷移：只調未改過的預設、家長改過不碰、星幣經驗完成不變、改名定向', () => {
  const old = seed((s) => {
    s.schemaVersion = 22;
    delete s.profile.timerStyle;
    s.coins = 321; s.pet.xp = 45; s.pet.level = 2; s.pet.totalDone = 17;
    const set = (id, patch) => Object.assign(s.quests.find((x) => x.id === id), patch);
    set('q_books', { minutes: 5, coins: 10, status: 'done' }); // 未改過 → 10，完成保留
    set('q_toys', { minutes: 8, coins: 15, title: '收拾玩具大作戰' }); // 家長用過 +3（5→8）→ 分鐘不碰；舊標題逐字相同 → 改名
    set('q_craft', { minutes: 3, coins: 10 }); // 未改過 → 8
    set('q_breakfast', { minutes: 15, coins: 20, title: '早餐乖乖坐好吃完', tip: '屁股乖乖黏在椅子上，專心把早餐吃光光！', steps: ['屁股乖乖黏在椅子上', '專心把碗裡的飯菜吃光光'] });
    set('q_sleep', { minutes: 10, coins: 20, title: '媽媽的晚安時間' }); // 家長改過標題 → 不碰；分鐘未改 → 15
    s.bonusQuests.find((x) => x.id === 'b2').minutes = 2;
    s.bonusQuests.find((x) => x.id === 'b2').title = '主動把玄關鞋子排整齊';
  });
  const b = boot({ seed: old });
  try {
    const st = b.stored();
    assert.equal(st.schemaVersion, 32);
    assert.equal(st.profile.timerStyle, 'companion');
    const get = (id) => st.quests.find((x) => x.id === id);
    assert.equal(get('q_books').minutes, 10, '未改過的收書 5→10');
    assert.equal(get('q_books').status, 'done', '完成狀態保留');
    assert.equal(get('q_toys').minutes, 8, '家長改過的分鐘不碰');
    assert.equal(get('q_toys').title, '收拾玩具慢慢來', '舊預設標題逐字相同才改名');
    assert.equal(get('q_craft').minutes, 8, '紙屑 3→8');
    assert.equal(get('q_breakfast').title, '坐著慢慢吃早餐');
    assert.ok(get('q_breakfast').tip.includes('肚子飽了就跟媽媽說'));
    assert.deepEqual(get('q_breakfast').steps, ['屁股黏在椅子上', '一口一口慢慢吃']);
    assert.equal(get('q_sleep').title, '媽媽的晚安時間', '家長改過的標題原封不動');
    assert.equal(get('q_sleep').minutes, 15, '分鐘未改過照樣放寬');
    assert.equal(st.bonusQuests.find((x) => x.id === 'b2').minutes, 5);
    assert.equal(st.bonusQuests.find((x) => x.id === 'b2').title, '把玄關鞋子排整齊');
    assert.equal(st.coins, 321, '星幣不變');
    assert.equal(st.pet.xp, 45, '經驗不變');
    assert.equal(st.pet.level, 2, '等級不變');
    assert.equal(st.pet.totalDone, 17, 'totalDone 不變');
    assert.equal(get('q_books').coins, 10, '任務星幣不跟分鐘重算');
  } finally { b.close(); }
});

test('家長陪伴時間 ±1 步進：下限 3、星幣不變', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-action="adjust-minutes"][data-kind="daily"][data-id="q_books"][data-delta="1"]'));
    let st = b.stored();
    assert.equal(st.quests.find((x) => x.id === 'q_books').minutes, 11);
    assert.equal(st.quests.find((x) => x.id === 'q_books').coins, 10, '加分鐘星幣不變');
    for (let i = 0; i < 10; i++) click(q(doc, '[data-action="adjust-minutes"][data-kind="daily"][data-id="q_books"][data-delta="-1"]'));
    st = b.stored();
    assert.equal(st.quests.find((x) => x.id === 'q_books').minutes, 3, '下限 3 分鐘');
    assert.equal(st.quests.find((x) => x.id === 'q_books').coins, 10, '減分鐘星幣也不變');
  } finally { b.close(); }
});

// ==================== 補做 ====================
test('補做：過時任務浮出小卡、全額星幣、算 totalDone 與寶箱；亂序完成也可以', () => {
  const b = boot({ seed: seed((s) => { s.coins = 0; }), fakeTime: [2026, 11, 12, 11, 30, 0] }); // v6.78：補做過午軟收起，小條上午浮出
  try {
    const doc = b.document;
    assert.ok(doc.body.textContent.includes('補做也可以喔'), 'Now 區有補做小卡');
    const makeupBtn = q(doc, '[data-action="quick-daily-arm"][data-id="q_wakeup"]');
    click(makeupBtn); click(makeupBtn); // 兩段確認
    const st = b.stored();
    assert.equal(st.quests.find((x) => x.id === 'q_wakeup').status, 'done', '早上沒做的起床任務上午補做完成');
    assert.equal(st.coins, 15, '補做星幣全額 15');
    assert.equal(st.pet.totalDone, 1, '補做算 totalDone');
    assert.ok(q(doc, '#chestProgressText').textContent.includes('1 / 3'), '補做算寶箱進度');
  } finally { b.close(); }
  // 亂序：先做晚上的，再補早上的（全部任務清單）
  const b2 = boot({ seed: seed((s) => { s.coins = 0; }), fakeTime: [2026, 11, 12, 17, 30, 0] });
  try {
    const doc = b2.document;
    click(q(doc, '[data-action="toggle-now-next"]'));
    const bath = q(doc, '[data-action="quick-daily-arm"][data-id="q_bath"]');
    click(bath); click(bath);
    const brush = q(doc, '[data-action="quick-daily-arm"][data-id="q_brush"]');
    click(brush); click(brush);
    const st = b2.stored();
    assert.equal(st.quests.find((x) => x.id === 'q_bath').status, 'done', '先做後面的任務可以');
    assert.equal(st.quests.find((x) => x.id === 'q_brush').status, 'done', '再補前面的也可以');
    assert.equal(st.coins, 25, '亂序完成星幣全額（15+10）');
    assert.ok(doc.body.textContent.includes('想做也可以'), 'v6.78 傍晚全部清單安靜標籤（想做也可以）');
  } finally { b2.close(); }
});

// ==================== 閒置節奏 ====================
test('閒置 90–120 秒隨機、泡泡停滿 8 秒、減少動態不自動動作', () => {
  assert.ok(appSrc.includes('idleDelayRange: [90000, 120000]') && appSrc.includes('range[1] - range[0] + 1'), '白天閒置間隔走政策 90–120 秒隨機公式');
  assert.ok(cssSrc.includes('petIdleBreathe 7s') && cssSrc.includes('petIdleBreathe 8s'), '閒置慢呼吸 6–8 秒');
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const idle = b.timeouts.filter((x) => x.ms >= 90000 && x.ms <= 120000);
    assert.equal(idle.length, 1, '閒置計時器在 90–120 秒');
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#petMainImg'));
    assert.ok(b.timeouts.some((x) => x.ms === 8000), '泡泡保護期 8 秒');
  } finally { b.close(); }
  const r = boot({ seed: seed(), reducedMotion: true });
  try {
    const doc = r.document;
    click(q(doc, '[data-tab="pet"]'));
    const idle = r.timeouts.filter((x) => x.ms >= 90000 && x.ms <= 120000).pop();
    idle.fn();
    assert.ok(!q(doc, '#petMainImg').src.includes('/gifs/'), '減少動態：閒置不播 GIF');
    assert.ok(![...q(doc, '#petAvatarWrapper').classList].some((c) => c.startsWith('pet-act-')), '減少動態：閒置不做動作');
  } finally { r.close(); }
});

// ==================== 文案清除與版本 ====================
test('速度／抽象／遲到羞辱文案清除；版本標記 v6.38 schema 24', () => {
  const childSrc = appSrc + itemsSrc + petsSrc + htmlSrc;
  for (const bad of ['你比昨天更快了', '一叫就開始做', '大作戰', '衝去洗手台', '▶ 挑戰', '時間到了它會叫你', '乖乖', '遲到', '逾期']) {
    assert.ok(!childSrc.includes(bad), `孩子文案不含「${bad}」`);
  }
  for (const bad of ['不亂跑', '不邊吃邊玩', '吃光光', '不賴床']) {
    assert.ok(!itemsSrc.includes(bad), `任務文案不含「${bad}」`);
  }
  assert.ok(petsSrc.includes('挑戰專心，不是比快'), '反速度句保留');
  assert.ok(itemsSrc.includes('躺進被窩睡覺') && itemsSrc.includes('坐著慢慢吃晚餐') && itemsSrc.includes('上廁所沖水洗手'), '新標題在預設表');
  assert.ok(appSrc.includes('星寵專注冒險 v6.79'), 'app.js 檔頭 v6.79');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.79'"), 'APP_VERSION v6.79');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31');
  assert.equal((htmlSrc.match(/\?v=679/g) || []).length, 6, '?v=679 ×6');
  assert.equal((htmlSrc.match(/\?v=635/g) || []).length, 0, '無殘留 ?v=635');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.36'), 'README v6.36 章節');
});

(async () => {
  let passed = 0, failed = 0;
  for (const t of tests) {
    try { await t.fn(); passed++; console.log(`PASS ${t.name}`); }
    catch (e) { failed++; console.log(`FAIL ${t.name}\n  ${e.message}`); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
