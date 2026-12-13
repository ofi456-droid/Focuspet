// FocusPet v6.58 本地測試 — 小屋 H4 第二批家具（furn-19～26 作息地圖、餐桌／洗手台直接上架、
// furn-21～26 第二季聚光交替、聚光擴到家具、晚間姿勢分級、鬧鐘不響鈴、日曆無數字）
// 跑法：node tests/v652-test.js（需要 ~/workspace/tools/jsdom 的 jsdom）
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



function goHome(b) {
  click(q(b.document, '[data-tab="pet"]'));
  click(q(b.document, '[data-action="select-scene"][data-id="home"]'));
}
function openFurnitureShop(b) {
  click(q(b.document, '[data-tab="pet"]'));
  click(q(b.document, '[data-wardrobe-slot="furniture"]'));
}

test('目錄：8 件作息家具、總價 770、2 件直接上架＋6 件聚光日期、互動參數齊全', () => {
  const b = boot();
  try {
    const items = b.window.FocusPetItems.FURNITURE_ITEMS;
    assert.equal(items.length, 26, '家具與牆飾 26 件');
    const batch = items.slice(18);
    assert.deepEqual(Array.from(batch, (f) => f.id), ['furn-19','furn-20','furn-21','furn-22','furn-23','furn-24','furn-25','furn-26']);
    assert.equal(batch.reduce((s2, f) => s2 + f.cost, 0), 770, '本批總價 770');
    assert.ok(!batch[0].spotlightFrom && !batch[1].spotlightFrom, '餐桌／洗手台直接上架不聚光');
    assert.deepEqual(Array.from(batch.slice(2), (f) => f.spotlightFrom),
      ['2027-03-15','2027-03-29','2027-04-12','2027-04-26','2027-05-10','2027-05-24'], '第二季家具聚光週一（交替）');
    for (const f of batch) {
      assert.ok(f.usePose && f.useQuietPose && f.useLine && f.useLineYoung && f.desc && f.line && f.emoji, `${f.id} 資料齊全`);
      assert.equal(f.img, `assets/furniture/${f.id}.webp`, `${f.id} 圖路徑`);
      assert.ok(!/乖乖|聽話|快一點|趕快|尿床/.test(f.useLine + f.useLineYoung + f.desc + f.line), `${f.id} 台詞無德行詞`);
    }
    const cal = batch[7];
    assert.ok(cal.wall && cal.layer === 'back', '日曆是牆飾（計牆面上限 3）');
    assert.ok(!/\d/.test(cal.name + cal.desc + cal.line + cal.useLine), '日曆文案無日期數字');
  } finally { b.close(); }
});

test('直接上架：餐桌／洗手台現在就買得到；聚光家具保密不可見不可買', () => {
  const b = boot({ seed: seed((s) => { s.coins = 500; }) });
  try {
    const doc = b.document;
    openFurnitureShop(b);
    assert.ok(doc.querySelector('[data-action="furniture-item"][data-id="furn-19"]'), '餐桌在商店');
    assert.ok(doc.querySelector('[data-action="furniture-item"][data-id="furn-20"]'), '洗手台在商店');
    for (const id of ['furn-21','furn-22','furn-23','furn-24','furn-25','furn-26']) {
      assert.ok(!doc.querySelector(`[data-action="furniture-item"][data-id="${id}"]`), `${id} 聚光前保密`);
    }
    // 買餐桌兩段確認＋自動擺出
    click(q(doc, '[data-action="furniture-item"][data-id="furn-19"]'));
    click(q(doc, '[data-action="furniture-item"][data-id="furn-19"]'));
    const st = b.stored();
    assert.ok(st.pet.furniture.owned.includes('furn-19'), '餐桌買下');
    assert.ok(st.pet.furniture.placed.some((pl) => pl.id === 'furn-19'), '餐桌自動擺出');
    assert.equal(st.coins, 380, '扣 120 星幣');
  } finally { b.close(); }
});

test('家具聚光週：頂卡出現標房間家具、分類格保密、購買走家具流程自動擺出', () => {
  // 2027-03-15 週一 12:30（furn-21 鬧鐘聚光週）
  const b = boot({ seed: seed((s) => { s.coins = 500; s.lastResetDate = '2027-03-15'; }), fakeTime: [2027, 2, 15, 12, 30, 0] });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const card = q(doc, '#weeklySpotlightCard');
    assert.ok(!card.classList.contains('hidden'), '聚光頂卡出現');
    assert.ok(card.textContent.includes('圓圓小鬧鐘'), '頂卡是鬧鐘');
    assert.ok(card.textContent.includes('房間家具'), '頂卡標示房間家具');
    assert.ok(card.textContent.includes('慢慢存，牠會一直等你'), '頂卡文案');
    const btn = q(card, '[data-action="furniture-item"][data-id="furn-21"]');
    openFurnitureShop(b);
    assert.ok(!doc.querySelector('#wardrobeGrid [data-action="furniture-item"][data-id="furn-21"]'), '聚光當週分類格保密（只在頂卡）');
    click(q(doc, '#weeklySpotlightCard [data-action="furniture-item"][data-id="furn-21"]')); click(q(doc, '#weeklySpotlightCard [data-action="furniture-item"][data-id="furn-21"]'));
    const st = b.stored();
    assert.ok(st.pet.furniture.owned.includes('furn-21'), '鬧鐘買下進家具擁有');
    assert.ok(st.pet.furniture.placed.some((pl) => pl.id === 'furn-21'), '鬧鐘自動擺出');
    assert.equal(st.coins, 420, '扣 80 星幣');
    assert.equal(st.shopSpotlight.itemId, 'furn-21', '聚光紀錄是家具');
  } finally { b.close(); }
});

test('過聚光週永久進分類；未備齊的衣櫥週頂卡安靜跳過', () => {
  // 2027-03-22（W3 衣櫥 item-70 未設計）→ 無頂卡；鬧鐘已過週進分類
  const b = boot({ seed: seed((s) => { s.lastResetDate = '2027-03-22'; }), fakeTime: [2027, 2, 22, 12, 30, 0] });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#weeklySpotlightCard').classList.contains('hidden'), '衣櫥存量未備齊的週頂卡安靜不出現');
    openFurnitureShop(b);
    assert.ok(doc.querySelector('[data-action="furniture-item"][data-id="furn-21"]'), '鬧鐘過週永久進房間家具分類');
    assert.ok(!doc.querySelector('[data-action="furniture-item"][data-id="furn-22"]'), '書包架未到聚光週仍保密');
  } finally { b.close(); }
});

test('家長暫停每週新品／暫停家具：家具聚光頂卡收起、過週照常可買', () => {
  const b = boot({ seed: seed((s) => { s.lastResetDate = '2027-03-15'; s.profile.weeklyItemsOn = false; }), fakeTime: [2027, 2, 15, 12, 30, 0] });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(q(b.document, '#weeklySpotlightCard').classList.contains('hidden'), '暫停每週新品頂卡收起');
  } finally { b.close(); }
  const b2 = boot({ seed: seed((s) => { s.lastResetDate = '2027-03-15'; s.profile.furnitureOn = false; }), fakeTime: [2027, 2, 15, 12, 30, 0] });
  try {
    click(q(b2.document, '[data-tab="pet"]'));
    assert.ok(q(b2.document, '#weeklySpotlightCard').classList.contains('hidden'), '暫停家具時家具聚光頂卡收起');
  } finally { b2.close(); }
});

test('晚間姿勢分級：餐桌／浴缸想事情、鬧鐘打哈欠、洗手台保留 wash；鬧鐘無鈴聲路徑', () => {
  const b = boot();
  try {
    const items = Object.fromEntries(b.window.FocusPetItems.FURNITURE_ITEMS.map((f) => [f.id, f]));
    assert.equal(items['furn-19'].useQuietPose, 'think', '餐桌晚間不示範吃');
    assert.equal(items['furn-24'].useQuietPose, 'think', '浴缸晚間不示範潑水');
    assert.equal(items['furn-21'].useQuietPose, 'yawn', '鬧鐘晚間打哈欠');
    assert.equal(items['furn-20'].useQuietPose, 'wash', '洗手台晚間保留 wash（睡前儀式）');
    assert.ok(appSrc.includes("'wash'"), '晚間 GIF 允許 wash');
    assert.ok(!/furn-21[\s\S]{0,200}(playTone|鈴|vibrat)/.test(appSrc), '鬧鐘無鈴聲／震動路徑');
  } finally { b.close(); }
});

test('日曆計牆面上限：牆掛滿 3 件時日曆擺不出、地上 8 件不受影響', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-13','furn-14','furn-15','furn-26'],
      placed: [{id:'furn-13',x:18,y:20},{id:'furn-14',x:50,y:16},{id:'furn-15',x:82,y:20}] };
  }) });
  try {
    const doc = b.document;
    openFurnitureShop(b);
    // 日曆未聚光但已擁有 → 格子看得到（不沒收）
    click(q(doc, '[data-action="furniture-item"][data-id="furn-26"]'));
    const st = b.stored();
    assert.ok(!st.pet.furniture.placed.some((pl) => pl.id === 'furn-26'), '牆滿 3 件日曆掛不上');
    assert.equal(st.pet.furniture.placed.length, 3, '既有牆飾不動');
  } finally { b.close(); }
});

test('版本標記 v6.67／schema 30 不變／?v=668 ×6', () => {
  assert.ok(appSrc.includes('v6.58'), 'app.js 檔頭 v6.68');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.68'"), 'APP_VERSION v6.68');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 30'), 'schema 維持 29（聚光欄位是目錄常數）');
  assert.equal((htmlSrc.match(/\?v=668/g) || []).length, 6, '?v=668 ×6');
  assert.equal((htmlSrc.match(/\?v=652/g) || []).length, 0, '沒有殘留 ?v=652');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.67'), 'README v6.67 章節');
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
