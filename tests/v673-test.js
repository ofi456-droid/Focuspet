// FocusPet v6.73 本地測試 — QA gestures P1×3＋P2×6（2026-12-14 手勢與小屋 QA）
// suppress 時間戳、第二指仲裁、晚間交界關佈置／微調、方向鎖 18px、pointercancel 還原、
// 牆飾抓取保底、矮視口、晚間安慰 💤＋語音。沙箱 pointer 模擬（含第二指、capture 改送 click）。
// 跑法：node tests/v673-test.js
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
  let fakeNow = FIXED; // v6.73：假時間可推進（suppress 350ms／晚間交界 20:15 測試）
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
function pointer(el, win, type, x, y, pointerId = 1, pointerType = 'touch') {
  el.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId, button: 0, pointerType }));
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

// 手機擴大後舞台：寬 326（390 − 頁面留白 24 − 卡片留白 40）、高 440（clamp 上限）；
// 寵物 208 置中；玩具位 56×56 在左右邊、中心在舞台高 68%（地板高度）
function stubPhoneRoom(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 326, height: 440 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 59, top: 116, width: 208, height: 208 });
  const slotTop = 440 * 0.68 - 28;
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: slotTop, width: 56, height: 56 });
  stubRect(q(doc, '#sceneSlot1'), { left: 270, top: slotTop, width: 56, height: 56 });
}

// v6.69 手機舞台 390×694（近全屏）、寵物包裝 170、玩具位 48
function stubWideRoom(b) {
  const { document: doc } = b;
  stubRect(q(doc, '#petMoveArea'), { left: 0, top: 0, width: 390, height: 694 });
  stubRect(q(doc, '#petAvatarWrapper'), { left: 110, top: 262, width: 170, height: 170 });
  stubRect(q(doc, '#sceneSlot0'), { left: 0, top: 448, width: 48, height: 48 });
  stubRect(q(doc, '#sceneSlot1'), { left: 342, top: 448, width: 48, height: 48 });
}
function goHome(b) {
  click(q(b.document, '[data-tab="pet"]'));
  click(q(b.document, '[data-action="select-scene"][data-id="home"]'));
  stubWideRoom(b);
}


function seedHome() {
  return seed((s) => {
    s.pet.furniture = { owned: ['furn-01', 'furn-02'], placed: [
      { id: 'furn-01', x: 35, y: 50, flip: false, big: false },
      { id: 'furn-02', x: 65, y: 50, flip: false, big: false },
    ] };
  });
}
function placedOf(b, id) { return b.stored().pet.furniture.placed.find((pl) => pl.id === id); }
function bubbleOf(b) { return q(b.document, '#petSpeechBubble').textContent; }


// ==================== P1-1 suppress 時間戳 ====================
test('P1-1 家具：拖完收尾 click 被擋，350ms 後真的點有回應（capture 改送模擬）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const piece = () => q(doc, '.furniture-piece[data-id="furn-01"]');
    drag(piece(), win, 195, 347, [[195, 416.4]]); // 往下拖 10%
    assert.ok(Math.abs(placedOf(b, 'furn-01').y - 60) < 0.05, '拖曳存檔照舊');
    q(doc, '#petMoveArea').click(); // pointer capture 後 click 改送舞台（規格行為模擬）
    const before = bubbleOf(b);
    piece().click(); // 350ms 內的 click（無 pointerdown）＝收尾，擋下
    assert.equal(bubbleOf(b), before, '收尾 click 不誤觸說話');
    b.advanceTime(400);
    piece().click(); // 過了抑制窗的真的點
    assert.notEqual(bubbleOf(b), before, '下一次點家具有回應（不再被旗標吃掉）');
  } finally { b.close(); }
});

test('P1-1 家具：拖完立刻再點（pointerdown 先清抑制）也有回應', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const piece = () => q(doc, '.furniture-piece[data-id="furn-01"]');
    drag(piece(), win, 195, 347, [[195, 416.4]]);
    q(doc, '#petMoveArea').click();
    const before = bubbleOf(b);
    pointer(piece(), win, 'pointerdown', 195, 416, 7);
    pointer(piece(), win, 'pointerup', 195, 416, 7);
    piece().click();
    assert.notEqual(bubbleOf(b), before, '真的再點（有 pointerdown）不被吃');
  } finally { b.close(); }
});

test('P1-1 寵物：拖完收尾 click 被擋，350ms 後點寵物照常播動作', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    drag(q(doc, '#petAvatarWrapper'), win, 195, 347, [[195, 416.4]]);
    q(doc, '#petAvatarWrapper').click(); // capture 改送包裝
    q(doc, '#petMainImg').click(); // 350ms 內收尾 click
    assert.equal(b.stored().pet.energy, 100, '收尾 click 不誤播動作');
    b.advanceTime(400);
    q(doc, '#petMainImg').click();
    assert.equal(b.stored().pet.energy, 98, '下一次點寵物照常（活動力 −2）');
  } finally { b.close(); }
});

// ==================== P1-2 第二指仲裁（單一 active gesture） ====================
test('P1-2 拖家具中第二指滑空白處：房間不 pan、家具跟第一指走完', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const piece = q(doc, '.furniture-piece[data-id="furn-01"]');
    pointer(piece, win, 'pointerdown', 195, 347, 1);
    pointer(piece, win, 'pointermove', 195, 390, 1); // 跨門檻，拖曳中
    pointer(q(doc, '#petMoveArea'), win, 'pointerdown', 300, 200, 2);
    pointer(q(doc, '#petMoveArea'), win, 'pointermove', 200, 200, 2); // 第二指橫拖 100
    pointer(q(doc, '#petMoveArea'), win, 'pointerup', 200, 200, 2);
    pointer(piece, win, 'pointermove', 195, 416.4, 1);
    pointer(piece, win, 'pointerup', 195, 416.4, 1);
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '第二指沒有並行 pan');
    assert.ok(Math.abs(placedOf(b, 'furn-01').y - 60) < 0.05, '家具跟第一指到終點並存檔');
  } finally { b.close(); }
});

test('P1-2 拖家具中第二指拖另一件家具：不劫持，第一指不失效', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const p1 = q(doc, '.furniture-piece[data-id="furn-01"]');
    const p2 = q(doc, '.furniture-piece[data-id="furn-02"]');
    pointer(p1, win, 'pointerdown', 150, 347, 1);
    pointer(p1, win, 'pointermove', 150, 390, 1);
    pointer(p2, win, 'pointerdown', 260, 347, 2);
    pointer(p2, win, 'pointermove', 260, 500, 2);
    pointer(p2, win, 'pointerup', 260, 500, 2);
    pointer(p1, win, 'pointermove', 150, 416.4, 1);
    pointer(p1, win, 'pointerup', 150, 416.4, 1);
    assert.ok(Math.abs(placedOf(b, 'furn-01').y - 60) < 0.05, '第一指抓的那件跟到終點');
    assert.ok(Math.abs(placedOf(b, 'furn-02').y - 50) < 0.05, '第二指碰的那件沒被拖走');
  } finally { b.close(); }
});

test('P1-2 拖家具中第二指拖寵物：寵物不並行被拖', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const piece = q(doc, '.furniture-piece[data-id="furn-01"]');
    const wrap = q(doc, '#petAvatarWrapper');
    const topBefore = wrap.style.top;
    pointer(piece, win, 'pointerdown', 195, 347, 1);
    pointer(piece, win, 'pointermove', 195, 390, 1);
    pointer(wrap, win, 'pointerdown', 195, 300, 2);
    pointer(wrap, win, 'pointermove', 195, 450, 2);
    pointer(wrap, win, 'pointerup', 195, 450, 2);
    pointer(piece, win, 'pointerup', 195, 390, 1);
    assert.equal(wrap.style.top, topBefore, '寵物沒被第二指拖走');
    assert.ok(placedOf(b, 'furn-01').y > 55, '家具拖曳照常存檔');
  } finally { b.close(); }
});

test('P1-2 滑房間中第二指拖家具／寵物：不劫持 pan', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const area = q(doc, '#petMoveArea');
    const wrap = q(doc, '#petAvatarWrapper');
    const topBefore = wrap.style.top;
    pointer(area, win, 'pointerdown', 300, 300, 1);
    pointer(area, win, 'pointermove', 250, 305, 1); // 橫向鎖定 pan
    const piece = q(doc, '.furniture-piece[data-id="furn-01"]');
    pointer(piece, win, 'pointerdown', 150, 347, 2);
    pointer(piece, win, 'pointermove', 150, 500, 2);
    pointer(piece, win, 'pointerup', 150, 500, 2);
    pointer(wrap, win, 'pointerdown', 195, 300, 3);
    pointer(wrap, win, 'pointermove', 195, 450, 3);
    pointer(wrap, win, 'pointerup', 195, 450, 3);
    pointer(area, win, 'pointermove', 200, 305, 1);
    pointer(area, win, 'pointerup', 200, 305, 1);
    const pan = JSON.parse(win.localStorage.getItem(PAN_KEY) || '{}');
    assert.ok(Math.abs(pan.home.x + 100) < 0.01, `pan 跟第一指走完（${pan.home.x}）`);
    assert.ok(Math.abs(placedOf(b, 'furn-01').y - 50) < 0.05, '家具沒被第二指拖走');
    assert.equal(wrap.style.top, topBefore, '寵物沒被第二指拖走');
  } finally { b.close(); }
});

test('P1-2 拖寵物中第二指滑空白／拖家具：不並行', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const wrap = q(doc, '#petAvatarWrapper');
    pointer(wrap, win, 'pointerdown', 195, 347, 1);
    pointer(wrap, win, 'pointermove', 195, 390, 1);
    pointer(q(doc, '#petMoveArea'), win, 'pointerdown', 300, 200, 2);
    pointer(q(doc, '#petMoveArea'), win, 'pointermove', 200, 200, 2);
    pointer(q(doc, '#petMoveArea'), win, 'pointerup', 200, 200, 2);
    const piece = q(doc, '.furniture-piece[data-id="furn-01"]');
    pointer(piece, win, 'pointerdown', 150, 347, 3);
    pointer(piece, win, 'pointermove', 150, 500, 3);
    pointer(piece, win, 'pointerup', 150, 500, 3);
    pointer(wrap, win, 'pointermove', 195, 416.4, 1);
    pointer(wrap, win, 'pointerup', 195, 416.4, 1);
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '沒有並行 pan');
    assert.ok(Math.abs(placedOf(b, 'furn-01').y - 50) < 0.05, '家具沒被拖走');
    assert.ok(parseFloat(wrap.style.top) > 55, '寵物跟第一指走完');
  } finally { b.close(); }
});

// ==================== P1-3 晚間交界關閉佈置／微調 ====================
test('P1-3 佈置跨過 20:15：下一次觸碰溫和關閉、家具不動、有 💤＋語音', () => {
  const b = boot({ seed: seedHome(), fakeTime: [2026, 11, 12, 20, 10, 0] });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    click(q(doc, '#btnArrangeRoom'));
    assert.ok(doc.body.classList.contains('arrange-mode'), '20:10 進得去佈置');
    stubWideRoom(b);
    b.advanceTime(10 * 60 * 1000); // 20:20，canArrange 已關
    const spokenBefore = b.spoken.length;
    const piece = q(doc, '.furniture-piece[data-id="furn-01"]');
    pointer(piece, win, 'pointerdown', 195, 347, 1);
    pointer(piece, win, 'pointermove', 195, 500, 1);
    pointer(piece, win, 'pointerup', 195, 500, 1);
    assert.ok(!doc.body.classList.contains('arrange-mode'), '交界後佈置被關閉');
    assert.ok(q(doc, '#arrangePanel').classList.contains('hidden'), '面板收起');
    assert.ok(Math.abs(placedOf(b, 'furn-01').y - 50) < 0.05, '交界後拖不動家具');
    assert.ok(bubbleOf(b).startsWith('💤'), `泡泡有 💤 圖示（${bubbleOf(b)}）`);
    assert.ok(b.spoken.slice(spokenBefore).some((t) => t.includes('明天再一起擺')), '孩子觸發的關閉有語音');
  } finally { b.close(); }
});

test('P1-3 佈置面板按鈕跨過交界：先關閉，不執行收起來', () => {
  const b = boot({ seed: seedHome(), fakeTime: [2026, 11, 12, 20, 10, 0] });
  try {
    const { document: doc } = b;
    goHome(b);
    click(q(doc, '#btnArrangeRoom'));
    assert.ok(doc.body.classList.contains('arrange-mode'), '佈置開著');
    b.advanceTime(10 * 60 * 1000);
    click(q(doc, '[data-action="arrange-remove"]'));
    assert.ok(!doc.body.classList.contains('arrange-mode'), '按鈕先觸發晚間關閉');
    assert.ok(placedOf(b, 'furn-01'), '家具沒有被收起來');
    assert.ok(bubbleOf(b).startsWith('💤'), '有安慰泡泡');
  } finally { b.close(); }
});

test('P1-3 佈置中空白處滑房間跨過交界：先關閉佈置、不 pan', () => {
  const b = boot({ seed: seedHome(), fakeTime: [2026, 11, 12, 20, 10, 0] });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    click(q(doc, '#btnArrangeRoom'));
    stubWideRoom(b);
    b.advanceTime(10 * 60 * 1000);
    drag(q(doc, '#petMoveArea'), win, 300, 300, [[200, 305]]);
    assert.ok(!doc.body.classList.contains('arrange-mode'), '空白觸碰先關閉佈置');
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '這次不 pan');
  } finally { b.close(); }
});

test('P1-3 微調跨過 20:15：關閉、草稿捨棄、不扣次數、已穿戴不動', () => {
  const b = boot({
    seed: seed((s) => { s.pet.ownedItems = ['crown']; s.pet.equipped.hat = 'crown'; }),
    fakeTime: [2026, 11, 12, 20, 10, 0],
  });
  try {
    const { document: doc, window: win } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnTuneAccessories'));
    assert.ok(doc.body.classList.contains('tune-mode'), '20:10 進得去微調');
    const area = q(doc, '#petMoveArea');
    drag(area, win, 195, 347, [[225, 347]]); // 草稿 dx +30
    assert.ok(q(doc, '#petSlotHatInner').style.transform.includes('30px'), '草稿有改');
    b.advanceTime(10 * 60 * 1000); // 20:20
    pointer(area, win, 'pointerdown', 195, 347, 9);
    pointer(area, win, 'pointerup', 195, 347, 9);
    assert.ok(!doc.body.classList.contains('tune-mode'), '交界後微調被關閉');
    assert.ok(q(doc, '#tunePanel').classList.contains('hidden'), '面板收起');
    assert.ok(!q(doc, '#petSlotHatInner').style.transform.includes('30px'), '未存草稿捨棄、回到原調整');
    const st = b.stored();
    assert.ok(!st.pet.tune || !st.pet.tune[st.pet.typeId], '沒有存下半路草稿');
    assert.ok(!st.pet.tuneUsed || !st.pet.tuneUsed.evening, '不扣晚上調整次數');
    assert.equal(st.pet.equipped.hat, 'crown', '已穿戴的不拿掉');
    assert.ok(bubbleOf(b).startsWith('💤'), '有 💤 安慰泡泡');
  } finally { b.close(); }
});

// ==================== P2-2 方向鎖 18px ====================
test('P2-2 方向鎖：起手直向抖 12px 不誤判捲頁，之後橫向鎖定 pan', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const area = q(doc, '#petMoveArea');
    pointer(area, win, 'pointerdown', 300, 300, 1);
    pointer(area, win, 'pointermove', 302, 312, 1); // dx2 dy12：舊 10px 門檻會誤判捲頁放手
    pointer(area, win, 'pointermove', 240, 314, 1); // 橫向為主
    pointer(area, win, 'pointerup', 240, 314, 1);
    const pan = JSON.parse(win.localStorage.getItem(PAN_KEY) || '{}');
    assert.ok(pan.home && Math.abs(pan.home.x + 60) < 0.01, `斜拖鎖定滑房間（${pan.home && pan.home.x}）`);
  } finally { b.close(); }
});

test('P2-2 方向鎖：純直向拖仍放行捲頁；小移動不 pan', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const area = q(doc, '#petMoveArea');
    drag(area, win, 195, 200, [[197, 320]]); // 直向 120
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '直向＝捲頁（P2-1 明文接受）');
    drag(area, win, 195, 300, [[207, 302]]); // 12px 小移動，未達判定距離
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '小移動不 pan、不存');
  } finally { b.close(); }
});

// ==================== P2-3 pointercancel 就地提交（v6.75） ====================
test('P2-3 家具 pointercancel：就地提交不跳回（v6.75）、下一次點有回應', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const piece = () => q(doc, '.furniture-piece[data-id="furn-01"]');
    pointer(piece(), win, 'pointerdown', 195, 347, 1);
    pointer(piece(), win, 'pointermove', 195, 450, 1);
    pointer(piece(), win, 'pointercancel', 195, 450, 1);
    assert.ok(placedOf(b, 'furn-01').y > 60, 'cancel 提交目前位置不跳回');
    assert.ok(parseFloat(piece().style.top) > 60, '畫面停在拖到的位置');
    const before = bubbleOf(b);
    piece().click();
    assert.notEqual(bubbleOf(b), before, 'cancel 後點按不被抑制');
    // cancel 後拖曳不卡死
    drag(piece(), win, 195, 450, [[195, 416.4]]);
    assert.ok(placedOf(b, 'furn-01').y < 62, '之後照常拖');
  } finally { b.close(); }
});

test('P2-3 寵物 pointercancel：就地提交不跳回（v6.75）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const wrap = q(doc, '#petAvatarWrapper');
    const topBefore = wrap.style.top;
    pointer(wrap, win, 'pointerdown', 195, 347, 1);
    pointer(wrap, win, 'pointermove', 195, 450, 1);
    pointer(wrap, win, 'pointercancel', 195, 450, 1);
    assert.ok(parseFloat(wrap.style.top) > parseFloat(topBefore), '寵物停在拖到的位置');
    assert.ok(win.localStorage.getItem(POS_KEY), 'cancel 提交存位置');
  } finally { b.close(); }
});

test('P2-3 pan pointercancel：就地提交 pan 不跳回（v6.75）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const area = q(doc, '#petMoveArea');
    pointer(area, win, 'pointerdown', 300, 300, 1);
    pointer(area, win, 'pointermove', 220, 305, 1); // pan -80 進行中
    pointer(area, win, 'pointercancel', 220, 305, 1);
    const pan = JSON.parse(win.localStorage.getItem(PAN_KEY) || '{}');
    assert.ok(pan.home && Math.abs(pan.home.x + 80) < 0.01, 'cancel 提交 pan');
    assert.ok(q(doc, '#sceneWorldLayer').style.transform.includes('-80'), '畫面停在拖到的 pan');
  } finally { b.close(); }
});

test('P2-3 微調 pointercancel：草稿保留不跳回（v6.75）；完成照常存', () => {
  const b = boot({ seed: seed((s) => { s.pet.ownedItems = ['crown']; s.pet.equipped.hat = 'crown'; }) });
  try {
    const { document: doc, window: win } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnTuneAccessories'));
    const area = q(doc, '#petMoveArea');
    pointer(area, win, 'pointerdown', 195, 347, 1);
    pointer(area, win, 'pointermove', 225, 347, 1);
    assert.ok(q(doc, '#petSlotHatInner').style.transform.includes('30px'), '拖曳中草稿有改');
    pointer(area, win, 'pointercancel', 225, 347, 1);
    assert.ok(q(doc, '#petSlotHatInner').style.transform.includes('30px'), 'cancel 保留草稿');
    drag(area, win, 225, 347, [[215, 347]]);
    click(q(doc, '[data-action="tune-save"]'));
    const st = b.stored();
    assert.equal(st.pet.tune[st.pet.typeId].hat.dx, 20, '保留草稿後再拖 -10 完成存檔');
  } finally { b.close(); }
});

// ==================== P2-4 牆飾抓取保底 ====================
test('P2-4 貼頂牆飾：渲染保底 max(10%,64px)，拖到最頂也夾在浮層下方', () => {
  const b = boot({
    seed: seed((s) => {
      s.pet.furniture = { owned: ['furn-13'], placed: [{ id: 'furn-13', x: 50, y: 3, flip: false, big: false }] };
    }),
  });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const layerHtml = q(doc, '#furnitureBackLayer').innerHTML;
    assert.ok(layerHtml.includes('max(10%, 64px)'), `舊存檔貼頂牆飾顯示保底（${layerHtml.slice(0, 200)}）`);
    const piece = () => q(doc, '.furniture-piece[data-id="furn-13"]');
    drag(piece(), win, 195, 100, [[195, -500]]); // 往上拖到底
    assert.ok(placedOf(b, 'furn-13').y >= 10, `牆飾中心夾在 10% 以下不進浮層（y=${placedOf(b, 'furn-13').y}）`);
  } finally { b.close(); }
});

// ==================== P2-6 晚間安慰 💤＋語音 ====================
test('P2-6 晚間拖家具：💤 圖示＋語音＋泡泡，不搬不扣', () => {
  const b = boot({ seed: seedHome(), fakeTime: [2026, 11, 12, 21, 45, 0] });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const spokenBefore = b.spoken.length;
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 195, 347, [[195, 450]]);
    assert.ok(Math.abs(placedOf(b, 'furn-01').y - 50) < 0.05, '睡覺時不搬家具');
    assert.ok(bubbleOf(b).startsWith('💤'), `泡泡 💤 開頭（${bubbleOf(b)}）`);
    assert.ok(q(doc, '#petParticleLayer').textContent.includes('💤'), '💤 粒子圖示浮現');
    assert.ok(b.spoken.slice(spokenBefore).some((t) => t.includes('明天再一起擺')), '有輕聲語音（不會看字也聽得懂）');
  } finally { b.close(); }
});

// ==================== 靜態檢查（P2-1 文件化／P2-4／P2-5 CSS／版本儀式） ====================
test('靜態：仲裁／交界／cancel／方向鎖／CSS 幾何／P2-1 明文接受／版本儀式', () => {
  assert.ok(appSrc.includes('function stageGestureActive()'), '單一 active gesture 仲裁');
  assert.ok(appSrc.includes('DRAG_TAP_SUPPRESS_MS = 350'), 'suppress 350ms 時間戳');
  assert.ok(appSrc.includes('function closeEveningModesIfNeeded'), '晚間交界關閉 helper');
  assert.ok(/applyStimulationPolicyUI[\s\S]{0,1200}closeEveningModesIfNeeded\(\)/.test(appSrc), '30 秒 tick 路徑也關閉（不只觸碰）');
  assert.ok(appSrc.includes('pointercancel 就地提交') || appSrc.includes('就地放下提交'), 'pointercancel 就地提交路徑');
  assert.ok(appSrc.includes('Math.hypot(dx, dy) < 18'), '方向鎖判定 18px');
  assert.ok(appSrc.includes('明文接受的取捨'), 'P2-1 非小屋直向 pan 決策寫進程式註解');
  const readme = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8');
  assert.ok(readme.includes('純直向') && readme.includes('捲頁'), 'P2-1 決策寫進 README');
  assert.ok(/#petMoveArea\s*\{[^}]*height:\s*calc\(100dvh - 174px\)/s.test(cssSrc), '舞台高扣浮層重疊修正');
  assert.ok(/#petMoveArea\s*\{[^}]*min-height:\s*min\(596px, calc\(100dvh - 174px\)\)/s.test(cssSrc), 'P2-5 矮視口 min-height 跟著視口縮');
  assert.ok(cssSrc.includes('#petMoveArea { margin-top: -3rem; }'), 'P2-4 浮層重疊 72→48px');
  assert.ok(/#scenePickerWrap \{[^}]*pointer-events:\s*none/s.test(cssSrc), 'P2-4 浮層容器不擋抓取');
  assert.ok(cssSrc.includes('#scenePickerWrap button'), 'P2-4 場景晶片照常可點');
  assert.ok(cssSrc.includes('clamp(min(640px, calc(100dvh - 150px)), 78dvh, 800px)'), 'P2-5 桌機矮視口同理');
  assert.ok(appSrc.startsWith('/* 星寵專注冒險 v6.75'), 'app.js 檔頭 v6.75');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.75'"), 'APP_VERSION v6.75');
  assert.equal((htmlSrc.match(/\?v=675/g) || []).length, 6, '?v=675 ×6');
  assert.ok(readme.startsWith('## v6.75 '), 'README v6.75 章節在最上面');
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
