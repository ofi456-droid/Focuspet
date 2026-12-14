// FocusPet v6.41 本地測試 — 房間家具（星幣買、手指拖著擺位置、佈置一屏模式、schema 24）
// Shi 2026-12-12 21:00「家具用星幣買、手指拖著擺位置」＋「擴增新功能」。
// 跑法：node tests/v641-test.js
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

// ==================== 目錄 ====================
test('家具目錄：26 件（12 家具＋6 牆飾＋8 作息家具）、價格總和 2420、圖路徑與 layer/desc/line 齊全、第五分類存在', () => {
  const b = boot({ seed: seed() });
  try {
    const items = b.window.FocusPetItems.FURNITURE_ITEMS;
    assert.equal(items.length, 26, '26 件家具與牆飾');
    assert.deepEqual(Array.from(items, (f) => f.id), Array.from({ length: 26 }, (_, i) => 'furn-' + String(i + 1).padStart(2, '0')), 'id furn-01～26 連續');
    assert.equal(items.reduce((s, f) => s + f.cost, 0), 2420, '總價 2420 星幣（家具 1260＋牆飾 390＋作息家具 770）');
    const prices = { 'furn-01': 150, 'furn-02': 120, 'furn-03': 60, 'furn-04': 130, 'furn-05': 140, 'furn-06': 80, 'furn-07': 90, 'furn-08': 50, 'furn-09': 160, 'furn-10': 70, 'furn-11': 100, 'furn-12': 110, 'furn-13': 50, 'furn-14': 60, 'furn-15': 70, 'furn-16': 40, 'furn-17': 80, 'furn-18': 90, 'furn-19': 120, 'furn-20': 110, 'furn-21': 80, 'furn-22': 90, 'furn-23': 80, 'furn-24': 120, 'furn-25': 90, 'furn-26': 80 };
    items.forEach((f) => {
      assert.equal(f.cost, prices[f.id], `${f.id} 價格`);
      assert.equal(f.img, `assets/furniture/${f.id}.webp`, `${f.id} img 路徑先寫好（圖之後補）`);
      assert.ok(f.emoji && f.name && f.desc && f.line, `${f.id} emoji/名字/desc/台詞齊全`);
      assert.ok(['back', 'front'].includes(f.layer), `${f.id} layer 合法`);
    });
    const back = Array.from(items).filter((f) => f.layer === 'back').map((f) => f.id);
    assert.deepEqual(back, ['furn-06', 'furn-10', 'furn-11', 'furn-13', 'furn-14', 'furn-15', 'furn-16', 'furn-17', 'furn-18', 'furn-26'], '地毯／時鐘／窗簾＋7 件牆飾（含日曆）在寵物後面');
    const cats = Array.from(b.window.FocusPetItems.WARDROBE_CATEGORIES, (c) => c.id);
    assert.deepEqual(cats, ['hat', 'eyewear', 'outfit', 'toy', 'furniture'], '衣櫥五個分類，家具在最後');
  } finally { b.close(); }
});

// ==================== 購買：兩段確認＋自動擺出＋60 秒整筆退回 ====================
test('買家具：第一次點只問不扣錢，第二次才買＋自動擺出來，60 秒內整筆退回', () => {
  const b = boot({ seed: seed((s) => { s.coins = 500; }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-wardrobe-slot="furniture"]'));
    const card = () => q(doc, '[data-action="furniture-item"][data-id="furn-08"]');
    click(card());
    assert.equal(b.stored().coins, 500, '第一次點不扣錢（兩段確認）');
    assert.ok(card().textContent.includes('再點一次就買'), '卡片問一句再點一次');
    click(card());
    const st = b.stored();
    assert.equal(st.coins, 450, '第二次點扣 50 星幣');
    assert.deepEqual(st.pet.furniture.owned, ['furn-08'], '擁有小盆栽');
    assert.equal(st.pet.furniture.placed.length, 1, '買下來自動擺進房間');
    // v6.50 H1：家具只在小屋 — 中午在外面買，舞台上看不到（不浮在風景前面）
    assert.ok(!doc.querySelector('.furniture-piece[data-id="furn-08"]'), '不在小屋時家具不出現');
    click(q(doc, '[data-action="select-scene"][data-id="home"]')); // 回家
    assert.ok(q(doc, '#furnitureFrontLayer .furniture-piece[data-id="furn-08"]'), '回到小屋，家具在舞台前層');
    assert.ok(card().textContent.includes('在房間裡'), '卡片顯示已擺在房間');
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    const st2 = b.stored();
    assert.equal(st2.coins, 500, '整筆退回：星幣還回來');
    assert.deepEqual(st2.pet.furniture.owned, [], '整筆退回：擁有收回');
    assert.deepEqual(st2.pet.furniture.placed, [], '整筆退回：房間裡的也收回');
    assert.ok(!doc.querySelector('.furniture-piece[data-id="furn-08"]'), '舞台上不再有這件家具');
  } finally { b.close(); }
});

test('星幣不夠買家具：不扣錢、告訴孩子還差多少', () => {
  const b = boot({ seed: seed((s) => { s.coins = 30; }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-wardrobe-slot="furniture"]'));
    click(q(doc, '[data-action="furniture-item"][data-id="furn-08"]'));
    assert.equal(b.stored().coins, 30, '星幣不動');
    assert.ok(q(doc, '#toastContainer').textContent.includes('還差 20'), '告訴孩子還差 20 顆');
  } finally { b.close(); }
});

// ==================== 擺放上限 ====================
test('擺放上限 8 件：滿了擺不進去，溫柔提醒、不扣東西', () => {
  const all = Array.from({ length: 26 }, (_, i) => 'furn-' + String(i + 1).padStart(2, '0'));
  const b = boot({ seed: seed((s) => {
    s.coins = 999;
    s.pet.furniture = { owned: all, placed: all.slice(0, 8).map((id) => ({ id, x: 50, y: 50 })) };
  }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-wardrobe-slot="furniture"]'));
    click(q(doc, '[data-action="furniture-item"][data-id="furn-09"]'));
    assert.equal(b.stored().pet.furniture.placed.length, 8, '還是 8 件，沒硬塞進去');
    assert.ok(q(doc, '#toastContainer').textContent.includes('擺滿 8 件'), '溫柔提醒先收一件');
    // 收起一件後就可以擺新的
    click(q(doc, '[data-action="furniture-item"][data-id="furn-01"]'));
    assert.equal(b.stored().pet.furniture.placed.length, 7, '點已擺的卡片收起來');
    click(q(doc, '[data-action="furniture-item"][data-id="furn-09"]'));
    assert.equal(b.stored().pet.furniture.placed.length, 8, '收起一件後擺得進去');
    assert.ok(b.stored().pet.furniture.placed.some((pl) => pl.id === 'furn-09'), '軟軟小沙發擺進房間');
  } finally { b.close(); }
});

// ==================== 佈置模式：開／關一屏還原、晚上擋下、沒家具引導 ====================
test('佈置模式：打開進一屏模式、完成後還原；沒家具先帶去買；晚上休息', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 22, y: 74 }] };
  }) });
  try {
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(!doc.body.classList.contains('arrange-mode'), '平時不是佈置模式');
    click(q(doc, '#btnArrangeRoom'));
    assert.ok(doc.body.classList.contains('arrange-mode'), '打開佈置進一屏模式');
    assert.ok(!q(doc, '#arrangePanel').classList.contains('hidden'), '佈置面板打開');
    assert.ok(q(doc, '#arrangeCount').textContent.includes('1/8'), '面板顯示房間家具數');
    assert.ok(q(doc, '.furniture-piece[data-id="furn-01"]').classList.contains('arrange-selected'), '第一件家具被選中（虛線圈）');
    click(q(doc, '[data-action="arrange-done"]'));
    assert.ok(!doc.body.classList.contains('arrange-mode'), '完成後還原一般畫面');
    assert.ok(q(doc, '#arrangePanel').classList.contains('hidden'), '面板收起來');
  } finally { b.close(); }

  const b2 = boot({ seed: seed() });
  try {
    const { document: doc } = b2;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnArrangeRoom'));
    assert.ok(!doc.body.classList.contains('arrange-mode'), '沒家具不進佈置模式');
    assert.ok(q(doc, '#toastContainer').textContent.includes('房間家具'), '引導先去買家具（按鈕會說話，不是死按鈕）');
    assert.ok(q(doc, '[data-action="furniture-item"][data-id="furn-01"]'), '自動切到家具分類看得到卡片');
  } finally { b2.close(); }

  const b3 = boot({
    seed: seed((s) => { s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 22, y: 74 }] }; }),
    fakeTime: [2026, 11, 12, 22, 30, 0],
  });
  try {
    const { document: doc } = b3;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '.furniture-piece[data-id="furn-01"]'), '晚上看得到家具（看不受影響）');
    click(q(doc, '#btnArrangeRoom'));
    assert.ok(!doc.body.classList.contains('arrange-mode'), '晚上佈置休息（跟微調一致）');
    assert.ok(q(doc, '#toastContainer').textContent.includes('明天再一起擺'), 'v6.45 溫柔說明明天再來、家具都還在');
  } finally { b3.close(); }
});

// ==================== 拖曳夾在房間裡 ====================
test('佈置拖曳：家具夾在房間裡不出去，位置存進家庭資料', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 50, y: 50 }] };
  }) });
  try {
    const { document: doc, window: win } = b;
    stubPhoneRoom(b);
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnArrangeRoom'));
    const piece = q(doc, '.furniture-piece[data-id="furn-01"]');
    drag(piece, win, 163, 220, [[10163, 10220]]);
    const placed = b.stored().pet.furniture.placed[0];
    const maxX = 100 - (29 / (326 * 1.7)) * 100; // v6.69 寬畫布 326×1.7，雲朵小床抓取墊 58px，半寬 29px
    const maxY = 100 - (29 / 440) * 100;
    assert.ok(Math.abs(placed.x - maxX) < 0.01, `拖到右下夾在房間邊邊（x=${placed.x}）`);
    assert.ok(Math.abs(placed.y - maxY) < 0.01, `拖到右下夾在房間邊邊（y=${placed.y}）`);
    drag(q(doc, '.furniture-piece[data-id="furn-01"]'), win, 411, 411, [[-9589, -9589]]); // v6.76 仲裁：起手要在家具新位置上
    const placed2 = b.stored().pet.furniture.placed[0];
    assert.ok(Math.abs(placed2.x - (29 / (326 * 1.7)) * 100) < 0.01, `拖到左上也夾住（x=${placed2.x}）`);
    assert.ok(Math.abs(placed2.y - (29 / 440) * 100) < 0.01, `拖到左上也夾住（y=${placed2.y}）`);
  } finally { b.close(); }
});

// ==================== 平常點家具台詞＋圖退場 ====================
test('平常點家具：寵物說暖暖的話、不給獎勵；圖載不到退回 emoji；後層／前層分對', () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 321;
    s.pet.furniture = {
      owned: ['furn-06', 'furn-07'],
      placed: [{ id: 'furn-06', x: 50, y: 86 }, { id: 'furn-07', x: 90, y: 76 }],
    };
  }) });
  try {
    const { document: doc, window: win } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="select-scene"][data-id="home"]')); // v6.50 H1：家具只在小屋，先回家
    assert.ok(q(doc, '#furnitureBackLayer .furniture-piece[data-id="furn-06"]'), '彩虹地毯在寵物後面');
    const lamp = q(doc, '#furnitureFrontLayer .furniture-piece[data-id="furn-07"]');
    const img = lamp.querySelector('img');
    assert.ok(img && img.getAttribute('src') === 'assets/furniture/furn-07.webp', 'img 路徑先寫好');
    const fallback = img.nextElementSibling;
    assert.ok(fallback && fallback.textContent.includes('🌙'), 'emoji 退場先藏好');
    img.dispatchEvent(new win.Event('error'));
    assert.equal(img.style.display, 'none', '圖載不到就藏起破圖');
    assert.notEqual(fallback.style.display, 'none', '換回 emoji，不破圖');
    click(lamp);
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('月亮檯燈亮亮的，我在旁邊慢慢看書'), '點家具寵物走過去用它（v6.58 H2 台詞）');
    assert.equal(b.stored().coins, 321, '點家具不給獎勵、星幣不動');
  } finally { b.close(); }
});

// ==================== schema 23→24 遷移 ====================
test('schema 23→24 遷移：只加家具欄位，星幣／經驗／等級／衣櫥／穿戴全部保留', () => {
  const b = boot({ seed: seed((s) => {
    s.schemaVersion = 23;
    delete s.pet.furniture;
    s.coins = 777;
    s.pet.xp = 55;
    s.pet.level = 3;
    s.pet.totalDone = 42;
    s.pet.ownedItems = ['crown', 'item-17'];
    s.pet.equipped.hat = 'crown';
  }) });
  try {
    const st = b.stored();
    assert.equal(st.schemaVersion, 32, 'schema 升到 25');
    assert.deepEqual(st.pet.furniture, { owned: [], placed: [] }, '舊存檔從空房間開始');
    assert.equal(st.coins, 777, '星幣不動');
    assert.equal(st.pet.xp, 55, '經驗不動');
    assert.equal(st.pet.level, 3, '等級不動');
    assert.equal(st.pet.totalDone, 42, 'totalDone 不動');
    assert.deepEqual(st.pet.ownedItems, ['crown', 'item-17'], '已擁有的衣櫥不動');
    assert.equal(st.pet.equipped.hat, 'crown', '穿戴不動');
  } finally { b.close(); }
});

// ==================== 靜態檢查 ====================
test('靜態檢查：版本標記 v6.41、schema 24、?v=642 ×6、佈置一屏 CSS、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.78'), 'app.js 檔頭 v6.78');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.78'"), 'APP_VERSION v6.78');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31');
  assert.equal((htmlSrc.match(/\?v=678/g) || []).length, 6, '?v=678 ×6');
  assert.equal((htmlSrc.match(/\?v=641/g) || []).length, 0, '沒有殘留 ?v=641');
  assert.ok(/body\.arrange-mode #petStageCard \{[^}]*position: fixed/s.test(cssSrc) && /body\.arrange-mode #petMoveArea \{ flex: 1/s.test(cssSrc), '佈置全屏固定、舞台 flex:1 一屏（v6.67，不再縮到 20rem）');
  assert.ok(cssSrc.includes('.furniture-piece'), '家具本體樣式在檔');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.41'), 'README v6.41 章節');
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
