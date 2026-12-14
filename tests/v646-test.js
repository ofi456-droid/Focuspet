// FocusPet v6.46 本地測試 — 語音（TTS）可靠性（Shi 2026-12-12 22:40「有時候點了沒出來」）
// 跑法：node tests/v646-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 用可控的假 speechSynthesis 驗：閒置不 cancel、忙碌 cancel 後延遲說、voiceschanged 後選 zh-TW、
// paused watchdog resume、onerror 重試一次、連點同一句不自殺、晚間自己點的朗讀永遠出聲。
// 注意：node 測試驗管線邏輯，iOS Safari 實際出聲仍需真機驗。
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
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0], randomValue = null } = {}) {
  const fake = makeFakeFirebase();
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  const RealDate = window.Date;
  let fakeNow = new RealDate(...fakeTime).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = fakeNow;
  if (randomValue !== null) window.Math.random = () => randomValue;
  const spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null; this.volume = 1; this.onerror = null; this.onend = null; } };
  // v6.46 可控假 speechSynthesis：記錄呼叫順序，狀態（speaking/pending/paused/voices）由測試操控
  const speech = {
    calls: [], voices: [], speaking: false, pending: false, paused: false,
    resumeCount: 0, cancelCount: 0, listeners: {},
    cancel() { this.cancelCount++; this.calls.push('cancel'); this.speaking = false; this.pending = false; },
    resume() { this.resumeCount++; this.calls.push('resume'); this.paused = false; },
    speak(u) { this.calls.push('speak:' + u.text); spoken.push({ text: u.text, rate: u.rate, lang: u.lang, voice: u.voice, u }); },
    getVoices() { return this.voices; },
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
    fireVoicesChanged() { (this.listeners.voiceschanged || []).forEach((fn) => fn()); },
  };
  window.speechSynthesis = speech;
  const confettiCalls = [];
  window.confetti = (opts) => { confettiCalls.push(opts); };
  const tones = []; const gains = [];
  window.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    resume() {}
    createOscillator() { const o = { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; tones.push(o); return o; }
    createGain() { const g = { gain: { value: 0, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime() {} }, connect() {} }; gains.push(g); return g; }
  };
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
    dom, window, document, fake, spoken, speech, confettiCalls, tones, gains, stored, dumpStorage,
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
// ==================== 輔助 ====================
function bootAt(h, m, opts = {}) {
  return boot({ fakeTime: [2026, 11, 12, h, m, 0], ...opts });
}
function toastText(doc) { return q(doc, '#toastContainer').textContent; }
function completeNowTask(b) {
  const doc = b.document;
  const btn = q(doc, '[data-action="quick-daily-arm"]');
  click(btn); click(btn);
}
function completeTwoTasksListMode(b) {
  const doc = b.document;
  click(q(doc, '[data-action="toggle-now-next"]'));
  for (let i = 0; i < 2; i++) {
    // 每完成一件清單就重畫，按鈕要重新找（舊節點已脫離文件）；蓋章彈窗開著就先關掉讓流程繼續
    const btn = q(doc, '[data-action="quick-daily-arm"]');
    click(btn); click(btn);
    if (!q(doc, '#momStampModal').classList.contains('hidden')) click(q(doc, '#btnSendToParentQueue'));
    if (!q(doc, '#transitionModal').classList.contains('hidden')) click(q(doc, '[data-action="transition-ready"]'));
  }
}


// ==================== 語音管線 ====================
test('閒置點朗讀：不 cancel、直接 speak、zh-TW、白天語速 0.9', () => {
  const b = boot({ seed: seed() });
  try {
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.spoken.length, 1, '點了就說一句');
    assert.equal(b.speech.cancelCount, 0, '閒置時不 cancel（以前無條件 cancel 是 iOS 吞句主因）');
    assert.equal(b.spoken[0].lang, 'zh-TW');
    assert.equal(b.spoken[0].rate, 0.9, '白天語速不變');
    assert.ok(b.spoken[0].text.includes('現在要做的是'));
  } finally { b.close(); }
});

test('忙碌中點新句：先 cancel、等 80ms 才說；連點只播最後一次（latest-wins）', async () => {
  const b = boot({ seed: seed() });
  try {
    b.speech.speaking = true; // 假裝上一句還在播
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.speech.cancelCount, 1, '忙碌先 cancel 清佇列');
    assert.equal(b.spoken.length, 0, 'cancel 後不立刻 speak（iOS 會吞）');
    click(q(b.document, '[data-action="speak-now"]')); // v6.67：同一句還在排隊，重複點算一次
    assert.equal(b.spoken.length, 0, '排隊中連點不另外排一句');
    await sleep(200);
    assert.equal(b.spoken.length, 1, '排隊的那句照常出聲，只唸一次');
  } finally { b.close(); }
});

test('連點同一句正在唸：不自己 cancel 自己', () => {
  const b = boot({ seed: seed() });
  try {
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.spoken.length, 1);
    b.speech.speaking = true; // 正在唸
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.spoken.length, 1, '同一句連點不重播');
    assert.equal(b.speech.cancelCount, 0, '不 cancel 正在唸的那句');
  } finally { b.close(); }
});

test('voiceschanged：開機沒語音先用 lang 唸，清單到了選 zh-TW 並快取', async () => {
  const b = boot({ seed: seed() });
  try {
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.spoken[0].voice, null, '語音清單還沒到：不指定 voice、靠 lang');
    assert.equal(b.spoken[0].lang, 'zh-TW');
    const tw = { name: 'Mei-Jia', lang: 'zh-TW' };
    b.speech.voices = [{ name: 'Samantha', lang: 'en-US' }, { name: 'Ting-Ting', lang: 'zh-CN' }, tw];
    b.speech.fireVoicesChanged();
    b.spoken[0].u.onend(); // v6.67：第一句唸完了，再點才重唸（整句去重）
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.spoken.length, 2, '再點再說');
    assert.equal(b.spoken[1].voice, tw, '選 zh-TW 語音，不是 zh-CN');
  } finally { b.close(); }
});

test('paused watchdog：播放中卡 paused 會自動 resume', async () => {
  const b = boot({ seed: seed() });
  try {
    click(q(b.document, '[data-action="speak-now"]'));
    const before = b.speech.resumeCount;
    b.speech.speaking = true;
    b.speech.paused = true; // iOS 卡住
    await sleep(2300);
    assert.ok(b.speech.resumeCount > before, 'watchdog 有 resume 推它');
    assert.equal(b.speech.paused, false, 'paused 已解開');
  } finally { b.close(); }
});

test('onerror：synthesis-failed 自動重試一次；interrupted 不重試', async () => {
  const b = boot({ seed: seed() });
  try {
    click(q(b.document, '[data-action="speak-now"]'));
    assert.equal(b.spoken.length, 1);
    b.spoken[0].u.onerror({ error: 'synthesis-failed' });
    await sleep(350);
    assert.equal(b.spoken.length, 2, '錯誤自動重試一次，孩子不用再點');
    assert.equal(b.spoken[1].text, b.spoken[0].text, '重試同一句');
    b.spoken[1].u.onerror({ error: 'synthesis-failed' });
    await sleep(350);
    assert.equal(b.spoken.length, 2, '只重試一次，不無限迴圈');
  } finally { b.close(); }

  const b2 = boot({ seed: seed() });
  try {
    click(q(b2.document, '[data-action="speak-now"]'));
    b2.spoken[0].u.onerror({ error: 'interrupted' }); // 自己 cancel 造成的
    await sleep(350);
    assert.equal(b2.spoken.length, 1, 'interrupted 不重試');
  } finally { b2.close(); }
});

test('晚間自己點的朗讀永遠出聲（只放慢語速）；自動播報照政策停', () => {
  const eve = bootAt(20, 50, { seed: seed() }); // ritual 睡前儀式
  try {
    click(q(eve.document, '[data-action="speak-now"]'));
    assert.equal(eve.spoken.length, 1, '20:50 自己點朗讀照常出聲');
    assert.equal(eve.spoken[0].rate, 0.82, '晚間語速放慢到 0.82');
  } finally { eve.close(); }

  const auto = bootAt(19, 50, { seed: seed((s) => {
    const q0 = s.quests.find((x) => x.id === 'q_eat'); q0.time = '19:55'; q0.status = 'todo';
  }) });
  try {
    assert.ok(!auto.spoken.some((u) => u.text.includes('等一下要換成')), 'B−120 後自動換檔預告不播（政策不變）');
    click(q(auto.document, '[data-action="speak-now"]'));
    assert.ok(auto.spoken.some((u) => u.text.includes('現在要做的是') && u.rate === 0.86), '同一時段自己點的照播、語速 0.86');
  } finally { auto.close(); }
});

test('長句切段：行程朗讀切成 ≤140 字依序唸', () => {
  const b = boot({ seed: seed((s) => {
    s.quests.forEach((x, i) => { x.status = 'todo'; x.title = `第${i + 1}件要慢慢做好的事情` + '，一步一步來不要急'.repeat(6); });
  }) });
  try {
    click(q(b.document, '[data-tab="schedule"]'));
    click(q(b.document, '[data-action="speak-schedule"]'));
    assert.ok(b.spoken.length >= 2, `長句有切段（實際 ${b.spoken.length} 段）`);
    assert.ok(b.spoken.every((u) => u.text.length <= 140), '每段 ≤140 字');
    assert.ok(b.spoken.map((u) => u.text).join('').includes('今天還要做的事有'), '內容不遺失');
  } finally { b.close(); }
});

test('靜態檢查：版本 v6.46、schema 25 不變、?v=676 ×6、管線入口、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.76'), 'app.js 檔頭 v6.76');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.76'"), 'sync.js APP_VERSION v6.76');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 維持 25');
  assert.equal((htmlSrc.match(/\?v=676/g) || []).length, 6, 'index.html 6 處 ?v=676');
  assert.equal((htmlSrc.match(/\?v=645/g) || []).length, 0, '零 ?v=645 殘留');
  for (const name of ['pickSpeechVoice', 'refreshSpeechVoices', 'startSpeechWatchdog', 'splitSpeechText', 'unlockSpeech', 'cancelSpeech', 'voiceschanged']) {
    assert.ok(appSrc.includes(name), `語音管線 ${name} 在檔`);
  }
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.46'), 'README v6.46 章節');
  for (const f of ['js/app.js', 'js/sync.js', 'data/pets.js', 'data/items.js']) {
    execFileSync(process.execPath, ['--check', path.join(REPO, f)], { stdio: 'pipe' });
  }
});

// ==================== 執行器 ====================
(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); console.log(`PASS ${t.name}`); pass++; }
    catch (e) { console.log(`FAIL ${t.name}\n  ${String((e && e.message) || e)}`); fail++; }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
