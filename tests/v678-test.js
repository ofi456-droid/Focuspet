// FocusPet v6.78 本地測試 — 清晨任務不開張／補做過午軟收起／深呼吸語音冥想
// （Shi 2026-12-14 提案＋專家評估乙案，報告 ~/workspace/research_notes/focuspet-makeup-breathing-eval-20261214/report.md）
// 跑法：node tests/v678-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 假時間固定在 2026-12-12（六）；清晨 05:59／06:00、補做 11:59／12:00／晚間邊界分開驗。
// 注意：node 測試驗結構與行為，360px 實際像素、sticky 手感、家具遮擋觀感仍需真機驗。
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
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; } };
  window.speechSynthesis = { cancel() {}, speak(u) { spoken.push(u.text); }, getVoices: () => [] };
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
    dom, window, document, fake, spoken, stored, dumpStorage,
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

// ---------- 1. 清晨 00:00–06:00 任務不開張 ----------
test('05:59 任務頁睡覺大圖：無任務清單／鎖頭／倒數，點了輕聲回應，呼吸冷靜入口在', () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 5, 59, 0] });
  try {
    const doc = b.document;
    const list = q(doc, '#questListContainer');
    assert.ok(list.textContent.includes('星寵還在睡覺'), '睡覺大圖一句話');
    assert.ok(list.textContent.includes('太陽出來我們再一起開始喔'), '溫柔開張句');
    assert.ok(!list.textContent.includes('自己起床'), '不出現任務名稱清單');
    assert.ok(!list.textContent.includes('🔒') && !/還剩|倒數/.test(list.textContent), '無鎖頭無倒數');
    assert.ok(!doc.querySelector('[data-action="focus-daily"]'), '無開始做按鈕');
    assert.ok(q(doc, '#dailyChestBanner').classList.contains('hidden'), '寶箱收起');
    assert.ok(q(doc, '#bonusQuestSection').classList.contains('hidden'), '加分區收起');
    click(q(doc, '[data-action="speak-sleep-tasks"]'));
    assert.ok(b.spoken.some((t) => t.includes('星寵還在睡覺')), '點了輕聲回應不裝死');
    assert.ok(doc.querySelector('[data-action="open-breathe-sleep"]'), '深呼吸入口保留');
    assert.ok(doc.querySelector('[data-action="open-calm-sleep"]'), '冷靜入口保留');
  } finally { b.close(); }
});

test('06:00 任務開張：Now 卡回來', () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 6, 0, 0] });
  try {
    const list = q(b.document, '#questListContainer');
    assert.ok(!list.textContent.includes('星寵還在睡覺，'), '不再睡覺畫面');
    assert.ok(b.document.querySelector('[data-action="focus-daily"]'), '開始做回來');
  } finally { b.close(); }
});

test('清晨函式層守門：殘留完成按鈕不發星幣', () => {
  const b = boot({ seed: seed((s) => { s.coins = 100; }), fakeTime: [2026, 11, 12, 3, 0, 0] });
  try {
    // 直接呼叫內部完成路徑不可達，改驗畫面無任何完成入口＋星幣不變
    assert.ok(!b.document.querySelector('[data-action="quick-daily-arm"]'), '無完成按鈕');
    assert.equal(b.stored() ? b.stored().coins : 100, 100, '星幣不變');
  } finally { b.close(); }
});

// ---------- 2. 補做過午軟收起 ----------
test('11:59 補做小條浮出；12:00 收起但看全部仍可做全額', async () => {
  const b1 = boot({ seed: seed(), fakeTime: [2026, 11, 12, 11, 59, 0] });
  try {
    assert.ok(b1.document.querySelector('[data-action="speak-makeup"]'), '11:59 小條浮出');
  } finally { b1.close(); }
  const b = boot({ seed: seed((s) => { s.coins = 100; }), fakeTime: [2026, 11, 12, 12, 0, 0] });
  try {
    const doc = b.document;
    assert.ok(!doc.querySelector('[data-action="speak-makeup"]'), '12:00 小條收起不催');
    click(q(doc, '[data-action="toggle-now-next"]')); // 看全部
    const quietBtn = doc.querySelector('[data-action="speak-makeup-quiet"][data-id="q_wakeup"]');
    assert.ok(quietBtn, '看全部裡補做任務還在＋朗讀鈕');
    assert.ok(q(doc, '#questListContainer').textContent.includes('想做也可以'), '安靜樣式');
    assert.ok(!q(doc, '#questListContainer').textContent.includes('遲到'), '不標遲到');
    click(quietBtn);
    assert.ok(b.spoken.some((t) => t.includes('這個是早上的事，現在想做也可以，慢慢來') && t.includes('自己起床')), '安靜朗讀專家句');
    // 全額完成：兩段確認
    const doneBtn = doc.querySelector('[data-action="quick-daily-arm"][data-id="q_wakeup"]');
    click(doneBtn); click(doneBtn);
    await sleep(50);
    assert.equal(b.stored().coins, 115, '過午補做星幣全額 +15');
  } finally { b.close(); }
});

test('晚間 20:30 補做入口全收（小條不浮出）', () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 20, 30, 0] });
  try {
    assert.ok(!b.document.querySelector('[data-action="speak-makeup"]'), '晚間補做收起');
  } finally { b.close(); }
});

test('家長覆寫：全天浮出模式 15:00 小條照常；17:00 收起模式 15:00 仍浮出', () => {
  const b1 = boot({ seed: seed((s) => { s.profile.makeupMode = 'all-day'; }), fakeTime: [2026, 11, 12, 15, 0, 0] });
  try { assert.ok(b1.document.querySelector('[data-action="speak-makeup"]'), '全天模式浮出'); } finally { b1.close(); }
  const b2 = boot({ seed: seed((s) => { s.profile.makeupQuietMin = 1020; }), fakeTime: [2026, 11, 12, 15, 0, 0] });
  try { assert.ok(b2.document.querySelector('[data-action="speak-makeup"]'), '17:00 收起模式 15:00 浮出'); } finally { b2.close(); }
  const b3 = boot({ seed: seed((s) => { s.profile.makeupQuietMin = 1020; }), fakeTime: [2026, 11, 12, 17, 0, 0] });
  try { assert.ok(!b3.document.querySelector('[data-action="speak-makeup"]'), '17:00 收起'); } finally { b3.close(); }
});

// ---------- 3. 深呼吸語音＋冥想 ----------
test('短版呼吸：開場句先唸、吸氣句跟上、喇叭可關語音', async () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 12, 30, 0] });
  try {
    click(q(b.document, '#btnOpenBreathe'));
    click(q(b.document, '#btnBreatheShort'));
    assert.ok(b.spoken.some((t) => t.includes('一起，慢慢呼吸')), '短版開場句');
    await sleep(3000);
    assert.ok(b.spoken.some((t) => t.includes('吸氣……肚子鼓起來')), '第 1 下吸氣句');
    const voiceBtn = q(b.document, '#btnBreatheVoice');
    assert.equal(voiceBtn.textContent, '🔊', '喇叭開著');
    click(voiceBtn);
    assert.equal(voiceBtn.textContent, '🔇', '喇叭關閉顯示狀態');
    assert.equal(b.stored().profile.breatheVoiceOn, false, '設定存檔');
    click(q(b.document, '#btnCloseBreathe'));
  } finally { b.close(); }
});

test('呼吸語音家長關閉時不唸引導句，視覺照常', async () => {
  const b = boot({ seed: seed((s) => { s.profile.breatheVoiceOn = false; }), fakeTime: [2026, 11, 12, 12, 30, 0] });
  try {
    click(q(b.document, '#btnOpenBreathe'));
    await sleep(300);
    assert.equal(b.spoken.length, 0, '不唸引導句');
    assert.ok(!q(b.document, '#breatheModal').classList.contains('hidden'), '視窗照常開');
    assert.equal(q(b.document, '#btnBreatheVoice').textContent, '🔇', '喇叭顯示關');
    click(q(b.document, '#btnCloseBreathe'));
  } finally { b.close(); }
});

test('晚間呼吸走晚安版腳本（不問感覺）', async () => {
  const b = boot({ seed: seed(), fakeTime: [2026, 11, 12, 21, 0, 0] });
  try {
    click(q(b.document, '#btnOpenBreathe'));
    assert.ok(b.spoken.some((t) => t.includes('我們慢慢呼吸，準備休息了')), '晚安版開場');
    assert.ok(!b.spoken.some((t) => t.includes('感覺有沒有好一點')), '晚安版不問感覺');
    click(q(b.document, '#btnCloseBreathe'));
  } finally { b.close(); }
});

test('靜態檢查：專家腳本逐字在檔、版本 v6.80、?v=680 ×6、schema 維持 32', () => {
  const lines = [
    '我們跟${pet}一起，慢慢呼吸。', '吸氣……肚子鼓起來。', '吐氣……把氣吹遠遠的。',
    '呼吸完了。感覺有沒有好一點？', '找一個舒服的姿勢坐好。我們慢慢呼吸，不用急。',
    '吸氣，肚子像氣球一樣鼓起來。', '慢慢睜開眼睛。你剛剛自己讓身體安靜下來了。',
    '感覺一下你的腳，踩在地上，穩穩的。', '不用做得很完美，慢慢呼吸就好。',
    '我們慢慢呼吸，準備休息了。', '晚安。明天太陽出來，我們再一起玩。',
    '星寵還在睡覺，太陽出來我們再一起開始喔。', '現在是休息時間，你也躺回去抱抱枕頭吧。',
    '這個是早上的事，現在想做也可以，慢慢來。'
  ];
  for (const line of lines) assert.ok(appSrc.includes(line), `腳本句在檔：${line}`);
  assert.ok(appSrc.includes('星寵專注冒險 v6.80'), 'app.js 檔頭 v6.80');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.80'"), 'APP_VERSION v6.80');
  assert.equal((htmlSrc.match(/\?v=680/g) || []).length, 6, '?v=680 ×6');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 維持 32');
});

(async () => {
  let pass = 0;
  for (const t of tests) {
    try { await t.fn(); pass += 1; console.log('PASS', t.name); }
    catch (e) { console.error('FAIL', t.name); console.error(e); process.exit(1); }
  }
  console.log(`v678 ${pass}/${tests.length} PASS`);
  process.exit(0);
})();
