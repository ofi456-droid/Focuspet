// FocusPet v6.69 本地測試 — 小屋寬房間＋家具拖曳解鎖（Shi 真機：左右沒空間拖、被鎖住拖不動）
// 一般小屋直接拖家具、佈置模式空白處左右滑 pan、畫布 170% 寬、schema 31 遷移。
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

// ==================== schema 30→31 遷移 ====================
test('遷移：家具 x 縮進寬畫布中央區，一件不少、數字不動', () => {
  const b = boot({ seed: seed((s) => {
    s.schemaVersion = 30;
    s.coins = 181; s.pet.xp = 42; s.pet.level = 3; s.pet.totalDone = 77;
    s.pet.furniture = { owned: ['furn-01', 'furn-07', 'furn-13'], placed: [
      { id: 'furn-01', x: 0, y: 68, flip: false, big: false },
      { id: 'furn-07', x: 50, y: 76, flip: true, big: true },
      { id: 'furn-13', x: 100, y: 20, flip: false, big: false },
    ] };
  }) });
  try {
    const st = b.stored();
    assert.equal(st.schemaVersion, 32, 'schema 升到 31');
    assert.equal(st.coins, 181, '星幣不動');
    assert.equal(st.pet.xp, 42, '經驗不動');
    assert.equal(st.pet.level, 3, '等級不動');
    assert.equal(st.pet.totalDone, 77, 'totalDone 不動');
    const placed = st.pet.furniture.placed;
    assert.equal(placed.length, 3, '家具一件不少');
    assert.ok(Math.abs(placed[0].x - 20.6) < 0.01, `舊 x=0 → 20.6（${placed[0].x}）`);
    assert.ok(Math.abs(placed[1].x - 50) < 0.01, '舊 x=50 → 50（正中間不動）');
    assert.ok(Math.abs(placed[2].x - 79.4) < 0.01, `舊 x=100 → 79.4（${placed[2].x}）`);
    assert.equal(placed[1].y, 76, 'y 不動');
    assert.equal(placed[1].flip, true, 'flip 不動');
    assert.equal(placed[1].big, true, 'big 不動');
  } finally { b.close(); }
});

// ==================== 一般小屋直接拖家具（解鎖） ====================
test('一般模式拖家具：拖超過門檻就搬、存檔；小移動算點按不搬', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 50, y: 68, flip: false, big: false }] };
  }) });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    assert.ok(q(doc, '#petMoveArea').classList.contains('house-wide'), '小屋畫布寬模式');
    // 小移動 4px＝點按，位置不動
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 195, 470, [[197, 471]]); // 2.2px < 4px 門檻
    assert.ok(Math.abs(b.stored().pet.furniture.placed[0].x - 50) < 0.01, '小移動不搬家具');
    // 拖 +85px：寬畫布 390×1.7=663px，dx% = 85/663×100 ≈ 12.82
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 195, 470, [[240, 470], [280, 470]]);
    const x = b.stored().pet.furniture.placed[0].x;
    assert.ok(Math.abs(x - (50 + 81 / 663 * 100)) < 0.05, `一般模式拖得動（門檻補償扣 4px，x=${x}）`);
  } finally { b.close(); }
});

// ==================== 空白處左右滑 pan（一般＋佈置） ====================
test('pan：空白處拖曳滑房間、夾在 ±35% 舞台寬、家具層跟著移、提示收起', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 50, y: 68, flip: false, big: false }] };
  }) });
  try {
    const { document: doc, window: win } = b;
    goHome(b);
    assert.ok(!q(doc, '#housePanHint').classList.contains('hidden'), '首次提示出現');
    drag(q(doc, '#petMoveArea'), win, 30, 600, [[230, 600], [430, 600]]); // 起手避光暈，往右拖 400px 夾 +136.5
    const pan = JSON.parse(win.localStorage.getItem(PAN_KEY) || '{}');
    assert.ok(Math.abs(pan.home.x - 136.5) < 0.01, `pan 夾在 +35% 舞台寬（${pan.home.x}）`);
    assert.equal(pan.home.y, 0, '小屋上下鎖定');
    assert.ok(q(doc, '#furnitureFrontLayer').style.transform.includes('136.5'), '家具層跟著滑');
    assert.ok(q(doc, '#housePanHint').classList.contains('hidden'), '滑過後提示收起');
    // 佈置模式空白處也能滑（以前整段關掉＝被鎖住）
    click(q(doc, '#btnArrangeRoom'));
    assert.ok(doc.body.classList.contains('arrange-mode'), '進佈置模式');
    stubWideRoom(b);
    drag(q(doc, '#petMoveArea'), win, 360, 600, [[-40, 600]]); // 往左拖 400px，夾在 -136.5
    const pan2 = JSON.parse(win.localStorage.getItem(PAN_KEY) || '{}');
    assert.ok(Math.abs(pan2.home.x + 136.5) < 0.01, `佈置中 pan 夾在 -35%（${pan2.home.x}）`);
    // 佈置中拖家具照常（寬畫布座標）
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 59, 470, [[59 - 70.3, 470]]); // 家具螢幕位置（pan -136.5）起手，補償後 -66.3px
    const x = b.stored().pet.furniture.placed[0].x;
    assert.ok(Math.abs(x - 40) < 0.05, `佈置拖家具 -66.3px＝寬畫布 -10%（x=${x}）`);
  } finally { b.close(); }
});

// ==================== 靜態檢查 ====================
test('靜態：寬畫布 CSS、邊緣漸層、提示元素、版本儀式 schema 31', () => {
  assert.ok(cssSrc.includes('#petMoveArea.house-wide #sceneWorldLayer { width: 170%; left: -35%; }'), '場景圖層 170% 寬');
  assert.ok(cssSrc.includes('#petMoveArea.house-wide #furnitureBackLayer'), '家具層跟著寬');
  assert.ok(cssSrc.includes('.house-edge-fade'), '邊緣漸層');
  assert.ok(htmlSrc.includes('id="housePanHint"'), '首次提示元素');
  assert.ok(appSrc.includes('HOUSE_WIDE_RATIO = 1.7'), '寬畫布比例常數');
  assert.ok(appSrc.includes('houseStageToWideX'), '座標換算');
  assert.ok(appSrc.startsWith('/* 星寵專注冒險 v6.76'), 'app.js 檔頭 v6.76');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.76'"), 'APP_VERSION v6.76');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31');
  assert.equal((htmlSrc.match(/\?v=676/g) || []).length, 6, '?v=676 ×6');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').startsWith('## v6.76 '), 'README v6.76 章節在最上面');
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
