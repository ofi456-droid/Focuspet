// FocusPet v6.42 本地測試 — 家具圖片上線＋彩虹小上衣改名（Shi：彩虹套裝留著、但要長得不一樣）
// 家具 12 張透明 WebP 與重畫的彩虹水手帽／彩虹小上衣由 parent 上傳；本版驗顯示、改名與 cache-bust。
// 跑法：node tests/v642-test.js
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
// ==================== 彩虹套裝：改名＋重畫 cache-bust ====================
test('彩虹小上衣改名：資料與畫面都用新名字，舊名不留在孩子看得到的地方', () => {
  const b = boot({ seed: seed() });
  try {
    const items = b.window.FocusPetItems.WARDROBE_ITEMS;
    const top = items.find((i) => i.id === 'item-38');
    const hat = items.find((i) => i.id === 'item-22');
    assert.equal(top.name, '彩虹小上衣', 'item-38 改名彩虹小上衣');
    assert.ok(top.desc.includes('彩虹') && top.desc.includes('太陽'), 'item-38 desc 對應新設計（大彩虹＋小太陽）');
    assert.equal(hat.name, '彩虹水手帽', 'item-22 名字不變');
    assert.ok(!hat.desc.includes('條紋'), 'item-22 desc 不再提條紋（新設計是彩虹弧刺繡）');
    assert.ok(!items.some((i) => i.name.includes('條紋衫')), '目錄裡沒有彩虹條紋衫');
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-wardrobe-slot="outfit"]'));
    const card = q(doc, '[data-action="wardrobe-item"][data-id="item-38"]');
    assert.ok(card.textContent.includes('彩虹小上衣'), '衣櫃卡片顯示新名字');
    assert.ok(!doc.body.textContent.includes('彩虹條紋衫'), '畫面上沒有舊名字');
  } finally { b.close(); }
});

test('重畫圖 cache-bust：item-22/38 img 帶 ?v=642，檔案在磁碟上', () => {
  const b = boot({ seed: seed() });
  try {
    const items = b.window.FocusPetItems.WARDROBE_ITEMS;
    for (const id of ['item-22', 'item-38']) {
      const it = items.find((i) => i.id === id);
      assert.equal(it.img, `assets/wardrobe/${id}.webp?v=642`, `${id} img 帶 cache-bust，手機抓得到重畫版`);
      assert.ok(fs.existsSync(path.join(REPO, it.img.split('?')[0])), `${id} 圖檔在磁碟上`);
    }
    const others = items.filter((i) => i.img && !['item-22', 'item-38'].includes(i.id));
    assert.ok(others.every((i) => !i.img.includes('?')), '其他配件圖路徑不帶多餘 query');
  } finally { b.close(); }
});

// ==================== 家具圖片 ====================
test('家具圖片：12 件 img 檔案都在磁碟上，商店卡片與舞台顯示圖片、載不到退回 emoji', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01', 'furn-06'], placed: [{ id: 'furn-01', x: 20, y: 68 }, { id: 'furn-06', x: 50, y: 86 }] };
  }) });
  try {
    const furn = b.window.FocusPetItems.FURNITURE_ITEMS;
    furn.forEach((f) => {
      assert.ok(fs.existsSync(path.join(REPO, f.img)), `${f.id} 家具圖在磁碟上`);
    });
    const { document: doc } = b;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="select-scene"][data-id="home"]')); // v6.50 H1：家具只在小屋，先回家
    const bed = q(doc, '#furnitureFrontLayer .furniture-piece[data-id="furn-01"] img');
    assert.equal(bed.getAttribute('src'), 'assets/furniture/furn-01.webp', '舞台家具顯示圖片');
    assert.ok(bed.className.includes('object-contain'), '圖片等比縮放不變形');
    const rug = q(doc, '#furnitureBackLayer .furniture-piece[data-id="furn-06"] img');
    assert.equal(rug.getAttribute('src'), 'assets/furniture/furn-06.webp', '地毯在後層顯示圖片');
    // 載入失敗退回 emoji
    bed.dispatchEvent(new b.window.Event('error'));
    assert.equal(bed.style.display, 'none', '破圖藏起來');
    assert.ok(bed.nextElementSibling && bed.nextElementSibling.style.display !== 'none' && bed.nextElementSibling.textContent.trim(), 'emoji 退場顯示');
    // 商店卡片
    click(q(doc, '[data-wardrobe-slot="furniture"]'));
    const cardImg = q(doc, '[data-action="furniture-item"][data-id="furn-09"] img');
    assert.equal(cardImg.getAttribute('src'), 'assets/furniture/furn-09.webp', '家具商店卡片顯示圖片');
    assert.equal(cardImg.getAttribute('loading'), 'lazy', '卡片圖 lazy loading');
  } finally { b.close(); }
});

test('家具預設位置不重疊：太陽時鐘離開窗簾、雲朵小床離開沙發、地毯放大', () => {
  const b = boot({ seed: seed() });
  try {
    const furn = b.window.FocusPetItems.FURNITURE_ITEMS;
    const byId = Object.fromEntries(Array.from(furn, (f) => [f.id, f]));
    assert.ok(Math.abs(byId['furn-10'].x - byId['furn-11'].x) >= 25, '太陽時鐘預設位置不壓星星窗簾');
    assert.ok(Math.abs(byId['furn-01'].y - byId['furn-09'].y) >= 10, '雲朵小床預設位置不壓軟軟小沙發');
    assert.equal(byId['furn-06'].size, 132, '彩虹地毯用真圖後放大到 132');
  } finally { b.close(); }
});

// ==================== 靜態檢查 ====================
test('靜態檢查：版本標記 v6.42、schema 24 不變、?v=642 ×6、README 章節、舊名只留歷史', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.50'), 'app.js 檔頭 v6.50');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.50'"), 'APP_VERSION v6.50');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 28'), 'schema 28（不升）');
  assert.equal((htmlSrc.match(/\?v=650/g) || []).length, 6, '?v=650 ×6');
  assert.equal((htmlSrc.match(/\?v=641/g) || []).length, 0, '沒有殘留 ?v=641');
  assert.ok(!itemsSrc.includes('彩虹條紋衫'), 'data/items.js 沒有舊名字');
  assert.ok(!appSrc.includes('彩虹條紋衫') && !htmlSrc.includes('彩虹條紋衫'), 'app/index 沒有舊名字');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.42'), 'README v6.42 章節');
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
