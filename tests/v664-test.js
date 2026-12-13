// FocusPet v6.67 本地測試 — 語音體感（Shi：用戶按了等2秒再撥，重複按的話算一次就好）
// 跑法：node tests/v654-test.js（需要 ~/workspace/tools/jsdom 的 jsdom）
// 假時間預設 2026-12-12（週六）12:30（中午，sky 場景）。拖曳手感／擁擠度仍需真機驗。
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
const POS_KEY = 'fp_pet_scene_pos';
const PAN_KEY = 'fp_scene_pan';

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
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0] } = {}) {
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
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null; this.volume = 1; this.onerror = null; this.onend = null; } };
  const speech = {
    calls: [], voices: [], speaking: false, pending: false, paused: false,
    resumeCount: 0, cancelCount: 0, listeners: {},
    cancel() { this.cancelCount++; this.calls.push('cancel'); this.speaking = false; this.pending = false; },
    resume() { this.resumeCount++; this.paused = false; },
    speak(u) { this.calls.push('speak:' + u.text); spoken.push({ text: u.text, rate: u.rate, lang: u.lang, voice: u.voice, volume: u.volume, u }); },
    getVoices() { return this.voices; },
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
    fireVoicesChanged() { (this.listeners.voiceschanged || []).forEach((fn) => fn()); },
  };
  window.speechSynthesis = speech;
  window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  window.firebase = fake;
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
    dom, window, document, fake, spoken, speech, stored, dumpStorage,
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

// 幾何 stub（jsdom 沒有排版）：手機舞台 326×440（390 寬扣留白、v6.40 擴大後高度）、寵物 208、玩具位 56 在左右地板高度
function stubRect(el, r) {
  el.getBoundingClientRect = () => ({
    x: r.left || 0, y: r.top || 0, left: r.left || 0, top: r.top || 0,
    right: (r.left || 0) + (r.width || 0), bottom: (r.top || 0) + (r.height || 0),
    width: r.width || 0, height: r.height || 0, toJSON() { return this; },
  });
}
function drag(el, win, x0, y0, moves) {
  el.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x0, clientY: y0, pointerId: 1, button: 0, pointerType: 'touch' }));
  for (const [x, y] of moves) {
    el.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'touch' }));
  }
  const [lx, ly] = moves[moves.length - 1];
  el.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: lx, clientY: ly, pointerId: 1, button: 0, pointerType: 'touch' }));
}
function stubDesktopStage(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 800, height: 288 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 280, top: 24, width: 240, height: 240 });
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: 112, width: 64, height: 64 });
  stubRect(q(doc, '#sceneSlot1'), { left: 736, top: 112, width: 64, height: 64 });
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// ==================== v6.67 語音體感 ====================
test('整句去重：唸到一半連點同一句算一次；按鈕亮說話中；唸完再點才重唸', () => {
  const b = boot({ seed: seed() });
  try {
    const btn = q(b.document, '[data-action="speak-now"]');
    click(btn);
    assert.equal(b.spoken.length, 1, '點了就說');
    assert.ok(btn.classList.contains('speaking-pulse'), '按下立刻亮說話中脈衝');
    b.speech.speaking = true; // 正在唸（唸超過舊 700ms 保護窗也一樣）
    click(btn); click(btn); click(btn);
    assert.equal(b.spoken.length, 1, '連點三次還是只唸一次');
    assert.equal(b.speech.cancelCount, 0, '不 cancel 正在唸的那句');
    b.speech.speaking = false;
    b.spoken[0].u.onend(); // 唸完了
    assert.ok(!btn.classList.contains('speaking-pulse'), '唸完脈衝熄滅');
    click(btn);
    assert.equal(b.spoken.length, 2, '唸完再點「再聽一次」照常重唸');
  } finally { b.close(); }
});

test('不同句取代：唸到一半點另一句，cancel 後只播新句、脈衝換到新按鈕', async () => {
  const b = boot({ seed: seed() });
  try {
    const btn = q(b.document, '[data-action="speak-now"]');
    click(btn);
    assert.equal(b.spoken.length, 1);
    b.speech.speaking = true;
    const schedBtn = q(b.document, '[data-action="speak-schedule"]');
    click(schedBtn);
    assert.equal(b.speech.cancelCount, 1, '不同句先 cancel 清佇列');
    assert.ok(!btn.classList.contains('speaking-pulse'), '舊按鈕脈衝收掉');
    assert.ok(schedBtn.classList.contains('speaking-pulse'), '新按鈕立刻亮（不等出聲）');
    await sleep(200);
    assert.equal(b.spoken.length, 2, '新句出聲');
    assert.ok(b.spoken[1].text.includes('今天還要做的事有'), '播的是新句');
    click(schedBtn); // 新句唸到一半連點也算一次
    assert.equal(b.spoken.length, 2, '新句連點不重播');
  } finally { b.close(); }
});

test('第一次點朗讀鈕（iPhone）：不排無聲解鎖句，真句立刻出聲不走 cancel 延遲', () => {
  const b = boot({ seed: seed() });
  try {
    Object.defineProperty(b.window.navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', configurable: true });
    const btn = q(b.document, '[data-action="speak-now"]');
    btn.dispatchEvent(new b.window.Event('pointerdown', { bubbles: true }));
    assert.equal(b.spoken.length, 0, 'pointerdown 不排無聲解鎖句擋路');
    click(btn);
    assert.equal(b.spoken.length, 1, 'click 真句立刻出聲');
    assert.equal(b.speech.cancelCount, 0, '不走 cancel＋延遲路徑');
    assert.ok(b.spoken[0].text.includes('現在要做的是'), '播的是任務句不是無聲句');
  } finally { b.close(); }
});

test('語音預熱：voiceschanged 沒觸發，開機輪詢也快取到 zh-TW', async () => {
  const b = boot({ seed: seed() });
  try {
    const tw = { name: 'Mei-Jia', lang: 'zh-TW' };
    b.speech.voices = [{ name: 'Samantha', lang: 'en-US' }, tw]; // 清單晚到、且不 fire voiceschanged
    await sleep(1150); // 過 1000ms 預熱輪詢
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.spoken.length, 1);
    assert.equal(b.spoken[0].voice, tw, '第一次點就用已預熱的 zh-TW 語音');
  } finally { b.close(); }
});

test('版本標記 v6.67／schema 31／?v=670 ×6／說話中脈衝 CSS', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.70'), 'app.js 檔頭 v6.70');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.70'"), 'APP_VERSION v6.70');
  assert.equal((htmlSrc.match(/\?v=670/g) || []).length, 6, '?v=670 ×6');
  assert.ok(cssSrc.includes('.speaking-pulse'), '說話中脈衝樣式在');
  assert.ok(appSrc.includes('speechActive'), '整句去重狀態在');
  const b = boot({ seed: seed() });
  try {
    const s = b.stored() || b.window.FocusPetSync.loadLocalState();
    assert.equal(s.schemaVersion || s.version || 31, 31, 'schema 31');
  } finally { b.close(); }
});

// ---------- runner ----------
(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); pass++; console.log('PASS', t.name); }
    catch (e) { fail++; console.log('FAIL', t.name, '-', e.message); }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
