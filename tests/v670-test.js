// FocusPet v6.73 本地測試 — 上下拉動修復（Shi 真機 21:45「上下拉動壞掉了」）
// 家具上下／斜向拖、空白處直向放行捲頁（方向鎖）、橫向滑房間、晚間拖家具安慰回應。
// 跑法：node tests/v669-test.js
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
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 50, y: 50, flip: false, big: false }] };
  });
}

// ==================== 家具上下／斜向拖 ====================
test('家具垂直拖：往下拖 y 跟著走、存檔（一般模式）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    // 舞台高 694，往下拖 69.4px ＝ +10%
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 195, 347, [[195, 390], [195, 347 + 69.4]]);
    const pl = b.stored().pet.furniture.placed[0];
    assert.ok(Math.abs(pl.y - 60) < 0.05, `垂直拖得動（y=${pl.y}）`);
    assert.ok(Math.abs(pl.x - 50) < 0.05, 'x 不漂');
    // 往上拖回來
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 195, 416, [[195, 416 - 138.8]]);
    assert.ok(Math.abs(b.stored().pet.furniture.placed[0].y - 40) < 0.05, '往上也拖得動');
  } finally { b.close(); }
});

test('家具斜向拖：x/y 同時跟手（佈置模式）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    click(q(doc, '#btnArrangeRoom'));
    stubWideRoom(b);
    // dx +66.3px＝寬畫布 +10%，dy -69.4px＝舞台高 -10%
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 195, 347, [[230, 310], [195 + 66.3, 347 - 69.4]]);
    const pl = b.stored().pet.furniture.placed[0];
    assert.ok(Math.abs(pl.x - 60) < 0.05, `斜向 x（${pl.x}）`);
    assert.ok(Math.abs(pl.y - 40) < 0.05, `斜向 y（${pl.y}）`);
  } finally { b.close(); }
});

// ==================== 空白處方向鎖 ====================
test('空白處直向拖：不 pan、不存 pan、不擋捲（放行捲頁）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const area = q(doc, '#petMoveArea');
    const before = q(doc, '#sceneWorldLayer').style.transform;
    // 純直向拖 200px：方向鎖判定直向 → 放手，房間不動、pan 不存
    drag(area, win, 195, 200, [[197, 300], [198, 400]]);
    assert.equal(q(doc, '#sceneWorldLayer').style.transform, before, '直向拖房間不動');
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '直向拖不存 pan（捲頁由 JS scrollBy（v6.75））');
    // 斜向但直向為主（dy 120 > dx 60）一樣放行
    drag(area, win, 195, 200, [[255, 320]]);
    assert.equal(win.localStorage.getItem(PAN_KEY), null, '直向為主的斜拖也放行捲頁');
  } finally { b.close(); }
});

test('空白處橫向拖：鎖定滑房間（方向鎖不擋橫向）', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    // 橫向為主的斜拖 dx -100, dy +30 → pan -100
    drag(q(doc, '#petMoveArea'), win, 195, 300, [[150, 315], [95, 330]]);
    const pan = JSON.parse(win.localStorage.getItem(PAN_KEY) || '{}');
    assert.ok(Math.abs(pan.home.x + 100) < 0.01, `橫向鎖定 pan（${pan.home.x}）`);
    assert.equal(pan.home.y, 0, '小屋上下不漂');
  } finally { b.close(); }
});

test('寵物垂直拖：往下拖寵物跟著走', () => {
  const b = boot({ seed: seedHome() });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    const wrap = q(doc, '#petAvatarWrapper');
    const y0 = parseFloat(wrap.style.top) || 50;
    drag(wrap, win, 195, 347, [[195, 347 + 69.4]]);
    const y1 = parseFloat(wrap.style.top);
    assert.ok(y1 > y0 + 5, `寵物往下拖得動（${y0} → ${y1}）`);
  } finally { b.close(); }
});

// ==================== 晚間拖家具不裝死 ====================
test('晚間（21:45 睡覺）拖家具：不搬、但有安慰回應', () => {
  const b = boot({ seed: seedHome(), fakeTime: [2026, 11, 12, 21, 45, 0] });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 195, 347, [[195, 450]]);
    assert.ok(Math.abs(b.stored().pet.furniture.placed[0].y - 50) < 0.01, '睡覺時不搬家具（晚間政策照舊）');
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('明天再一起擺'), `有安慰回應（${q(doc, '#petSpeechBubble').textContent}）`);
  } finally { b.close(); }
});

// ==================== 靜態檢查 ====================
test('靜態：舞台 pan-y、家具/寵物 none、方向鎖、版本儀式', () => {
  assert.ok(/#petMoveArea\s*\{[^}]*touch-action:\s*none/s.test(cssSrc), '舞台 touch-action none（v6.75 JS 手動捲頁）');
  assert.ok(/body\.arrange-mode #petMoveArea\s*\{[^}]*touch-action:\s*none/s.test(cssSrc), '佈置全屏舞台維持 none');
  assert.ok(/\.furniture-piece\s*\{[^}]*touch-action:\s*none/s.test(cssSrc), '家具本體 none（上下拖跟手）');
  assert.ok(/#petAvatarWrapper\s*\{[^}]*touch-action:\s*none/s.test(cssSrc), '寵物本體 none');
  assert.ok(appSrc.includes("mode: e.pointerType === 'mouse' ? 'pan' : 'pending'"), '方向鎖 pending');
  assert.ok(appSrc.includes('Math.abs(dy) > Math.abs(dx) * 1.2'), '直向為主放行');
  assert.ok(appSrc.startsWith('/* 星寵專注冒險 v6.75'), 'app.js 檔頭 v6.75');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.75'"), 'APP_VERSION v6.75');
  assert.equal((htmlSrc.match(/\?v=675/g) || []).length, 6, '?v=675 ×6');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').startsWith('## v6.75 '), 'README v6.75 章節在最上面');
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
