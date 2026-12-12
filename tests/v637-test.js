// FocusPet v6.37 本地測試 — 示範 GIF 一直循環播（Shi 2026-12-12「改成一直循環播，不要停」）
// 跑法：node tests/v637-test.js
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

// ==================== 示範 GIF ====================
function openFocus(doc, id) {
  click(q(doc, `[data-action="focus-daily"][data-id="${id}"]`));
  assert.ok(!q(doc, '#focusOverlay').classList.contains('hidden'), '專注畫面打開');
}

test('靜態檢查：示範停播計時器程式碼全清、版本標記 v6.38、schema 23', () => {
  for (const gone of ['focusDemoStopTimer', 'stopFocusDemoGif', 'stopNowDemo', ', 3600)']) {
    assert.ok(!appSrc.includes(gone), `app.js 不含停播程式碼「${gone}」`);
  }
  assert.ok(appSrc.includes('星寵專注冒險 v6.40'), 'app.js 檔頭 v6.40');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.40'"), 'APP_VERSION v6.40');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 23'), 'schema 維持 23（無存檔結構變化）');
  assert.equal((htmlSrc.match(/\?v=640/g) || []).length, 6, '?v=640 ×6');
  assert.equal((htmlSrc.match(/\?v=636/g) || []).length, 0, '無殘留 ?v=636');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.37'), 'README v6.37 章節');
});

test('專注示範 GIF 一直循環看得見：無停播計時、點按重播不計時、關掉重開還在', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    openFocus(doc, 'q_lunch');
    const gif = q(doc, '#focusDemoGif');
    assert.ok(gif.dataset.demoSrc.includes('/gifs/sprout/'), '示範 GIF 已載入');
    assert.ok(!b.timeouts.some((x) => x.ms === 3600), '沒有 3.6 秒停播計時器');
    gif.dispatchEvent(new b.window.Event('load')); // jsdom 不真的載圖，手動觸發載入完成
    assert.ok(!gif.classList.contains('hidden'), '載入後 GIF 看得見');
    assert.ok(q(doc, '#focusDemoEmoji').classList.contains('hidden'), 'emoji 不出來搶畫面');
    click(q(doc, '#focusDemoWrap'));
    assert.ok(gif.dataset.demoSrc.includes('/gifs/sprout/'), '點示範區從頭再看一次');
    assert.ok(!b.timeouts.some((x) => x.ms === 3600), '重播也不重新計時停播');
    click(q(doc, '#btnExitFocus'));
    assert.ok(q(doc, '#focusOverlay').classList.contains('hidden'), '專注畫面關閉');
    openFocus(doc, 'q_lunch');
    assert.ok(gif.dataset.demoSrc.includes('/gifs/sprout/'), '重開專注示範還在');
    assert.ok(!b.timeouts.some((x) => x.ms === 3600), '重開也沒有停播計時器');
  } finally { b.close(); }
});

test('Now 卡示範 GIF 一直看得見、無停播計時；自加任務照常沒有示範', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const gif = q(doc, '.now-demo-gif');
    assert.ok(gif.src.includes('/gifs/sprout/') && gif.src.includes('.gif'), `Now 卡示範 GIF 路徑正確：${gif.src}`);
    assert.ok(!gif.classList.contains('hidden'), 'Now 卡示範 GIF 看得見');
    assert.ok(q(doc, '.now-demo-emoji').classList.contains('hidden'), 'Now 卡 emoji 先藏著');
    assert.ok(q(doc, '.now-demo-label').textContent.includes('示範'), 'Now 卡示範標籤在');
    assert.ok(!b.timeouts.some((x) => x.ms === 3600), 'Now 卡沒有 3.6 秒停播計時器');
  } finally { b.close(); }
  const custom = boot({ seed: seed((s) => {
    s.quests = [{ id: 'custom1', icon: '🧸', title: '我自己的任務', tip: '慢慢來', routine: 'morning', time: '12:30', minutes: 5, coins: 15, withMom: false, status: 'todo', steps: [] }];
  }) });
  try {
    const doc = custom.document;
    assert.ok(!doc.querySelector('.now-demo-gif'), '自加任務 Now 卡沒有示範 GIF');
    assert.ok(doc.querySelector('img[alt="星寵陪你做"]'), '自加任務維持原本陪做圖');
  } finally { custom.close(); }
});

test('GIF 載入失敗才退回 emoji（專注＋Now 卡），絕不破圖', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const nowGif = q(doc, '.now-demo-gif');
    nowGif.dispatchEvent(new b.window.Event('error'));
    assert.ok(nowGif.classList.contains('hidden'), 'Now 卡 GIF 失敗就藏起來');
    assert.ok(!q(doc, '.now-demo-emoji').classList.contains('hidden'), 'Now 卡退回任務 emoji');
    openFocus(doc, 'q_lunch');
    const gif = q(doc, '#focusDemoGif');
    gif.dispatchEvent(new b.window.Event('error'));
    assert.ok(gif.classList.contains('hidden'), '專注 GIF 失敗就藏起來');
    assert.ok(!q(doc, '#focusDemoEmoji').classList.contains('hidden'), '專注退回任務 emoji');
  } finally { b.close(); }
});

test('減少動態偏好：示範只顯示 emoji、不自動播放（無障礙設定保留）', () => {
  const b = boot({ seed: seed(), reducedMotion: true });
  try {
    const doc = b.document;
    assert.ok(!doc.querySelector('.now-demo-gif'), 'Now 卡不載入示範 GIF');
    assert.ok(doc.querySelector('.now-demo-emoji'), 'Now 卡示範顯示 emoji');
    openFocus(doc, 'q_lunch');
    assert.ok(q(doc, '#focusDemoGif').classList.contains('hidden'), '專注示範 GIF 不播');
    assert.ok(!q(doc, '#focusDemoEmoji').classList.contains('hidden'), '專注示範顯示 emoji');
  } finally { b.close(); }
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
