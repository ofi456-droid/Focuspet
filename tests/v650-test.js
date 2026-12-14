// FocusPet v6.50 本地測試 — 小屋 H1 佈置安全感包（家具只在小屋、自動避讓、快照還原、
// y 排序＋寵物前後、翻轉＋大小兩檔、家長暫停；Shi 2026-12-12 23:33 批准專家版）
// 跑法：node tests/v650-test.js（需要 ~/workspace/tools/jsdom 的 jsdom）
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

// ==================== 家具只在小屋 ====================
test('家具只在小屋：外面看不到、佈置鈕變回家、按了真的回家進佈置', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.notEqual(b.stored().pet.sceneId, 'home', '中午在外面場景');
    assert.ok(!doc.querySelector('.furniture-piece'), '外面不出現家具（海邊沒有小床）');
    assert.equal(q(doc, '#arrangeRoomText').textContent, '回小屋佈置房間', '按鈕說清楚按了會回家');
    click(q(doc, '#btnArrangeRoom'));
    assert.equal(b.stored().pet.sceneId, 'home', '按佈置真的回家');
    assert.ok(!q(doc, '#arrangePanel').classList.contains('hidden'), '直接進佈置模式（不是只跳一句話）');
    assert.ok(q(doc, '.furniture-piece[data-id="furn-01"]'), '小屋裡看得到家具');
    assert.equal(q(doc, '#arrangeRoomText').textContent, '佈置房間', '在家按鈕變回佈置房間');
    click(q(doc, '[data-action="arrange-done"]'));
    assert.ok(q(doc, '.furniture-piece[data-id="furn-01"]'), '完成後家具還在小屋');
  } finally { b.close(); }
});

test('回家停留當下時段：同一個中午重開還在家，下午自動出門', () => {
  const b = boot({ seed: seed() });
  let storage;
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="select-scene"][data-id="home"]'));
    assert.equal(b.stored().pet.sceneId, 'home', '白天選溫暖小屋回得去');
    storage = b.dumpStorage();
  } finally { b.close(); }
  const b2 = boot({ storage, fakeTime: [2026, 11, 12, 13, 0, 0] });
  try {
    click(q(b2.document, '[data-tab="pet"]'));
    assert.equal(b2.stored().pet.sceneId, 'home', '同一個中午重開還在家');
  } finally { b2.close(); }
  const b3 = boot({ storage, fakeTime: [2026, 11, 12, 15, 0, 0] });
  try {
    click(q(b3.document, '[data-tab="pet"]'));
    assert.notEqual(b3.stored().pet.sceneId, 'home', '下午到了自動出門，作息節奏不亂');
  } finally { b3.close(); }
});

// ==================== 自動擺放避讓 ====================
test('自動避讓：新家具不跟已擺的疊在一起、連買不疊成一團', () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 2000;
    s.pet.furniture = { owned: ['furn-01', 'furn-09'], placed: [{ id: 'furn-01', x: 20, y: 68, flip: false, big: false }] };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-wardrobe-slot="furniture"]'));
    // 沙發預設位 (26,80) 跟床 (20,68) 大重疊 — 擺出來要自動找空位
    click(q(doc, '[data-action="furniture-item"][data-id="furn-09"]'));
    const placed = b.stored().pet.furniture.placed;
    const sofa = placed.find((pl) => pl.id === 'furn-09');
    assert.ok(sofa, '沙發擺出來了');
    const rect = (x, y, size) => ({ l: x - size / (360 * 1.7) * 50, r: x + size / (360 * 1.7) * 50, t: y - size / 440 * 50, b: y + size / 440 * 50 }); // v6.69 寬畫布座標
    const overlap = (a, c) => Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t));
    assert.equal(overlap(rect(sofa.x, sofa.y, 104), rect(20, 68, 104)), 0, '沙發跟床零重疊');
    // 連買 4 件，任兩件不重疊（避讓真的在工作，不是只避第一件）
    for (const id of ['furn-02', 'furn-04', 'furn-05', 'furn-12']) {
      click(q(doc, `[data-action="furniture-item"][data-id="${id}"]`));
      click(q(doc, `[data-action="furniture-item"][data-id="${id}"]`));
    }
    const items = b.window.FocusPetItems.FURNITURE_ITEMS;
    const all = b.stored().pet.furniture.placed;
    assert.equal(all.length, 6, '共擺了 6 件');
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const si = items.find((f) => f.id === all[i].id).size, sj = items.find((f) => f.id === all[j].id).size;
      assert.equal(overlap(rect(all[i].x, all[i].y, si), rect(all[j].x, all[j].y, sj)), 0, `${all[i].id} 與 ${all[j].id} 不重疊`);
    }
  } finally { b.close(); }
});

// ==================== 快照還原 ====================
test('快照還原：佈置到一半按還原，變回進來時的樣子；沒改過時還原鈕可點會說明（v6.73 死按鈕修復）', () => {
  const original = [{ id: 'furn-01', x: 20, y: 68, flip: false, big: false }, { id: 'furn-03', x: 62, y: 80, flip: false, big: false }];
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01', 'furn-03'], placed: JSON.parse(JSON.stringify(original)) };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnArrangeRoom')); // 回家＋進佈置（快照在此刻拍）
    assert.equal(q(doc, '#arrangeRestoreBtn').disabled, false, 'v6.73：還沒改還原鈕也可點（不裝死）');
    click(q(doc, '#arrangeRestoreBtn'));
    assert.ok(q(doc, '#toastContainer').textContent.includes('剛進來時的樣子'), '沒改過點還原會說明');
    click(q(doc, '.furniture-piece[data-id="furn-03"]'));
    click(q(doc, '[data-action="arrange-remove"]'));
    assert.equal(b.stored().pet.furniture.placed.length, 1, '收起一件');
    assert.equal(q(doc, '#arrangeRestoreBtn').disabled, false, '改過了，還原鈕亮起來');
    click(q(doc, '#arrangeRestoreBtn'));
    assert.deepEqual(b.stored().pet.furniture.placed, original, '還原成進來時的佈置（擁有不動）');
    assert.ok(q(doc, '.furniture-piece[data-id="furn-03"]'), '收起的家具回來了');
    assert.equal(q(doc, '#arrangeRestoreBtn').disabled, false, 'v6.73：還原完也可點會說明');
    click(q(doc, '[data-action="arrange-done"]'));
  } finally { b.close(); }
});

// ==================== y 排序＋寵物前後 ====================
test('y 排序：高於寵物的家具在寵物後面、低於的在前面且依 y 排；牆上層永遠在後', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = {
      owned: ['furn-01', 'furn-02', 'furn-03', 'furn-06', 'furn-09'],
      placed: [
        { id: 'furn-09', x: 26, y: 88 }, // 沙發 最下面
        { id: 'furn-02', x: 78, y: 30 }, // 書桌 高於寵物中心(50) → 後面
        { id: 'furn-01', x: 20, y: 68 }, // 床
        { id: 'furn-03', x: 62, y: 80 }, // 椅子
        { id: 'furn-06', x: 50, y: 90 }, // 地毯 back 層，再低也在後面
      ],
    };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '[data-action="select-scene"][data-id="home"]'));
    const backIds = [...doc.querySelectorAll('#furnitureBackLayer .furniture-piece')].map((el) => el.dataset.id);
    const frontIds = [...doc.querySelectorAll('#furnitureFrontLayer .furniture-piece')].map((el) => el.dataset.id);
    assert.ok(backIds.includes('furn-02'), '書桌在寵物後面');
    assert.ok(backIds.includes('furn-06'), '地毯永遠在後層');
    assert.deepEqual(frontIds, ['furn-01', 'furn-03', 'furn-09'], '前層依 y 由小到大（越下面越前面）');
  } finally { b.close(); }
});

// ==================== 翻轉＋大小兩檔 ====================
test('翻轉與大小：選中家具可左右翻面、變大一點 ×1.25、再按變回來；4–5 歲不顯示這兩鈕', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnArrangeRoom'));
    click(q(doc, '[data-action="arrange-flip"]'));
    assert.equal(b.stored().pet.furniture.placed[0].flip, true, 'flip 寫入存檔');
    const piece = q(doc, '.furniture-piece[data-id="furn-01"]');
    assert.ok(piece.innerHTML.includes('scaleX(-1)'), '畫面真的翻面');
    click(q(doc, '[data-action="arrange-big"]'));
    assert.equal(b.stored().pet.furniture.placed[0].big, true, 'big 寫入存檔');
    assert.equal(q(doc, '.furniture-piece[data-id="furn-01"]').style.width, '73px', '104×0.5616×1.25=73px（v6.69 再縮後的大一點）');
    click(q(doc, '[data-action="arrange-big"]'));
    assert.equal(b.stored().pet.furniture.placed[0].big, false, '再按變回正常大小');
    click(q(doc, '[data-action="arrange-done"]'));
  } finally { b.close(); }
  const b2 = boot({ seed: seed((s) => {
    s.profile.ageBand = '45';
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
  }) });
  try {
    const doc = b2.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnArrangeRoom'));
    assert.ok(!doc.querySelector('[data-action="arrange-flip"]'), '4–5 歲沒有翻面鈕');
    assert.ok(!doc.querySelector('[data-action="arrange-big"]'), '4–5 歲沒有大小鈕');
  } finally { b2.close(); }
});

// ==================== 家長暫停 ====================
test('家長暫停：商店分類與佈置鈕收起、已擺家具留在小屋；打開後全回來；一鍵收起不動擁有', () => {
  const b = boot({ seed: seed((s) => {
    s.profile.furnitureOn = false;
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#btnArrangeRoom').classList.contains('hidden'), '暫停時佈置鈕收起');
    assert.ok(!doc.querySelector('[data-wardrobe-slot="furniture"]'), '暫停時家具商店分類收起');
    click(q(doc, '[data-action="select-scene"][data-id="home"]'));
    assert.ok(q(doc, '.furniture-piece[data-id="furn-01"]'), '已擺的家具還在小屋（不沒收）');
    // 家長打開（按鈕在家長頁，jsdom 直接點）
    click(q(doc, '#btnToggleFurniture'));
    assert.equal(b.stored().profile.furnitureOn, true, '開關打開寫入存檔');
    assert.ok(!q(doc, '#btnArrangeRoom').classList.contains('hidden'), '佈置鈕回來');
    assert.ok(doc.querySelector('[data-wardrobe-slot="furniture"]'), '家具分類回來');
    // 一鍵收起全部
    click(q(doc, '[data-action="parent-clear-furniture"]'));
    assert.deepEqual(b.stored().pet.furniture.placed, [], '全部收起');
    assert.deepEqual(b.stored().pet.furniture.owned, ['furn-01'], '擁有不動');
    assert.ok(!doc.querySelector('.furniture-piece'), '小屋清清爽爽');
  } finally { b.close(); }
});

// ==================== schema 27→28 遷移 ====================
test('遷移 schema 27→28：只加 furnitureOn 與 flip/big 預設，數字與佈置不動', () => {
  const b = boot({ seed: seed((s) => {
    s.schemaVersion = 27;
    s.coins = 777;
    delete s.profile.furnitureOn;
    s.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
  }) });
  try {
    const st = b.stored();
    assert.equal(st.schemaVersion, 32, 'schema 升到 28');
    assert.equal(st.profile.furnitureOn, true, '家長開關預設開');
    assert.deepEqual(st.pet.furniture.placed, [{ id: 'furn-01', x: 32.4, y: 68, flip: false, big: false }], '舊佈置＋補預設（v6.69 x 換算進寬畫布 (35+20)/1.7=32.4）');
    assert.equal(st.coins, 777, '星幣不動');
  } finally { b.close(); }
});

// ==================== 靜態檢查 ====================
test('靜態檢查：版本 v6.58、schema 31、?v=674 ×6、README 章節', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.74'), 'app.js 檔頭 v6.74');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.74'"), 'sync.js APP_VERSION v6.74');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 31');
  assert.equal((htmlSrc.match(/\?v=674/g) || []).length, 6, '?v=674 ×6');
  assert.equal((htmlSrc.match(/\?v=649/g) || []).length, 0, '沒有殘留 ?v=649');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.50'), 'README v6.50 章節');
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
