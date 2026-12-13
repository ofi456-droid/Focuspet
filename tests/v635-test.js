// FocusPet v6.36 本地測試 — 90 秒閒置動作＋主圖 GIF＋Now 卡示範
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
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [FIXED])); }
    static now() { return FIXED; }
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
    if (ms >= 90000) { const t = { fn, ms, id: `fake-${timeouts.length}` }; timeouts.push(t); return t.id; }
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

// ==================== 閒置動作節奏 ====================
test('閒置動作 90–120 秒隨機一次；專注畫面／冷靜小卡開著時暫停', () => {
  const b = boot({ seed: seed() });
  try {
    const { document: doc } = b;
    const idle = b.timeouts.filter((x) => x.ms >= 90000 && x.ms <= 120000);
    assert.equal(idle.length, 1, '只有一個 90–120 秒閒置計時器');
    assert.ok(appSrc.includes('idleDelayRange: [90000, 120000]'), '白天閒置間隔走政策 90–120 秒隨機');
    click(q(doc, '[data-tab="pet"]'));
    const img = q(doc, '#petMainImg');
    const wrapper = q(doc, '#petAvatarWrapper');
    q(doc, '#focusOverlay').classList.remove('hidden');
    idle[0].fn();
    assert.ok(!img.src.includes('/gifs/'), '專注畫面開著不播閒置動作 GIF');
    assert.ok(![...wrapper.classList].some((c) => c.startsWith('pet-act-')), '專注畫面開著不做閒置動作');
    q(doc, '#focusOverlay').classList.add('hidden');
    q(doc, '#calmSheetModal').classList.remove('hidden');
    const idle2 = b.timeouts.filter((x) => x.ms >= 90000 && x.ms <= 120000).pop();
    idle2.fn();
    assert.ok(!img.src.includes('/gifs/'), '冷靜／情境小卡開著不播閒置動作 GIF');
    q(doc, '#calmSheetModal').classList.add('hidden');
    const idle3 = b.timeouts.filter((x) => x.ms >= 90000 && x.ms <= 120000).pop();
    idle3.fn();
    assert.ok(img.src.includes('/gifs/sprout/'), `小卡關掉後閒置動作照常播 GIF：${img.src}`);
  } finally { b.close(); }
});

// ==================== 睡覺閉眼 ====================
test('睡覺主圖是閉眼 sleep.gif；開發者解鎖夜晚照常睡（v6.58 睡覺依時鐘）', () => {
  const night = boot({ seed: seed(), fakeTime: [2026, 11, 12, 22, 30, 0] });
  try {
    const doc = night.document;
    click(q(doc, '[data-tab="pet"]'));
    const img = q(doc, '#petMainImg');
    assert.ok(img.src.includes('assets/pets/gifs/sprout/sleep.gif'), `睡覺顯示閉眼 GIF：${img.src}`);
    assert.ok(!q(doc, '#petSleepBadge').classList.contains('hidden'), '💤 徽章還在');
    assert.ok(img.classList.contains('opacity-80') && !img.classList.contains('grayscale'), '只輕輕變暗、不灰階');
  } finally { night.close(); }
  const until = String(new Date(2026, 11, 13, 6, 0, 0).getTime());
  const dev = boot({ seed: seed(), fakeTime: [2026, 11, 12, 22, 30, 0], flags: { fp_dev_unlock_all: '1', fp_dev_unlock_until: until } });
  try {
    click(q(dev.document, '[data-tab="pet"]'));
    assert.ok(q(dev.document, '#pdBaseImg').getAttribute('src').includes('sprout1-sleep.webp'), '開發者解鎖夜晚照常睡，紙娃娃閉眼底圖');
  } finally { dev.close(); }
});

// ==================== 餵食／點寵物動畫 ====================
test('餵食播 eat.gif 約 3 秒後回階段圖', async () => {
  const b = boot({ seed: seed((s) => { s.coins = 100; s.pet.hunger = 50; }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    click(q(doc, '[data-action="buy-care"][data-id="berry"]'));
    assert.ok(q(doc, '#petMainImg').src.includes('assets/pets/gifs/sprout/eat.gif'), '餵草莓麻糬播 eat.gif');
    await sleep(3200);
    assert.ok(q(doc, '#petMainImg').src.includes('assets/pets/sprout.jpg'), '3 秒後回階段圖');
  } finally { b.close(); }
});

test('點寵物播動作 GIF，結束回階段圖；GIF 失敗退回階段圖不破圖', async () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#petMainImg'));
    assert.ok(q(doc, '#petMainImg').src.includes('/gifs/sprout/'), '點寵物主圖換成動作 GIF');
    await sleep(2600);
    assert.ok(q(doc, '#petMainImg').src.includes('assets/pets/sprout.jpg'), '動作 GIF 結束回階段圖');
    click(q(doc, '#btnPetPat'));
    const img = q(doc, '#petMainImg');
    assert.ok(img.src.includes('assets/pets/gifs/sprout/happy.gif'), '摸摸頭播 happy.gif');
    img.dispatchEvent(new b.window.Event('error'));
    assert.ok(img.src.includes('assets/pets/sprout.jpg'), 'GIF 載入失敗退回階段圖');
  } finally { b.close(); }
});

// ==================== 減少動態 ====================
test('減少動態偏好：主圖與 Now 示範都只用靜態圖／emoji', () => {
  const b = boot({ seed: seed((s) => { s.quests.forEach((q0) => { if (q0.id !== 'q_sleep') q0.status = 'done'; }); }), fakeTime: [2026, 11, 12, 22, 30, 0], reducedMotion: true });
  try {
    const doc = b.document;
    assert.ok(doc.querySelector('.now-demo-emoji'), 'Now 卡示範退回 emoji');
    assert.ok(!doc.querySelector('.now-demo-gif'), 'Now 卡不載入示範 GIF');
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#petMainImg').src.includes('assets/pets/sprout.jpg'), '睡覺也不播 GIF，用階段圖');
  } finally { b.close(); }
});

// ==================== Now 卡示範 ====================
test('Now 卡有任務示範小圖＋標籤；自加任務沒有示範', () => {
  const b = boot({ seed: seed((s) => { s.pet.name = '小星星'; }) });
  try {
    const doc = b.document;
    const gif = q(doc, '.now-demo-gif');
    assert.ok(gif.src.includes('/gifs/sprout/'), `Now 卡示範 GIF 路徑正確：${gif.src}`);
    assert.ok(q(doc, '.now-demo-label').textContent.includes('小星星示範'), 'Now 卡標籤用孩子取的名字');
    assert.ok(q(doc, '[data-action="focus-daily"]').textContent.includes('開始做'), '開始做按鈕還在');
  } finally { b.close(); }
  const custom = boot({ seed: seed((s) => {
    s.quests = [{ id: 'custom1', icon: '🧸', title: '我自己的任務', tip: '慢慢來', routine: 'morning', time: '12:30', minutes: 5, coins: 15, withMom: false, status: 'todo', steps: [] }];
  }) });
  try {
    const doc = custom.document;
    assert.ok(!doc.querySelector('.now-demo-gif'), '自加任務 Now 卡沒有示範 GIF');
    assert.ok(!doc.querySelector('.now-demo-label'), '自加任務 Now 卡沒有示範標籤');
    assert.ok(doc.querySelector('img[alt="星寵陪你做"]'), '自加任務維持原本陪做圖');
  } finally { custom.close(); }
});

// ==================== 版本 ====================
test('版本與靜態檢查：v6.41、schema 24、?v=638 ×6', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.62'), 'app.js 檔頭 v6.62');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.62'"), 'sync.js APP_VERSION v6.62');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 30'), 'schema 30');
  assert.equal((htmlSrc.match(/\?v=662/g) || []).length, 6, 'index.html 6 處 ?v=662');
  assert.equal((htmlSrc.match(/\?v=635/g) || []).length, 0, '沒有殘留 ?v=635');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.36'), 'README 有 v6.36 章節');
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
