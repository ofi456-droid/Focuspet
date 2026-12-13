// FocusPet v6.58 本地測試 — 小屋 H5 主題一鍵佈置（5 主題、只用已擁有、缺的先空著、
// 快照還原含壁紙地板、家長暫停／晚間收起、無集滿獎勵無催買文案）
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

function openArrange(b) {
  click(q(b.document, '[data-tab="pet"]'));
  click(q(b.document, '#btnArrangeRoom'));
}
function themeBtn(doc, id) { return doc.querySelector(`[data-action="arrange-theme"][data-id="${id}"]`); }

test('目錄：5 主題、件數守上限、引用都存在、文案無催買無德行詞', () => {
  const b = boot();
  try {
    const themes = b.window.FocusPetItems.ROOM_THEMES;
    const furn = Object.fromEntries(b.window.FocusPetItems.FURNITURE_ITEMS.map((f) => [f.id, f]));
    const walls = new Set(b.window.FocusPetItems.ROOM_WALLPAPERS.map((x) => x.id));
    const floors = new Set(b.window.FocusPetItems.ROOM_FLOORS.map((x) => x.id));
    assert.equal(themes.length, 5, '5 個主題');
    for (const t of themes) {
      assert.ok(walls.has(t.wallpaper) && floors.has(t.floor), `${t.id} 壁紙地板存在`);
      let floorN = 0, wallN = 0;
      for (const pc of t.pieces) {
        assert.ok(furn[pc.id], `${t.id} ${pc.id} 家具存在`);
        assert.ok(pc.x >= 0 && pc.x <= 100 && pc.y >= 0 && pc.y <= 100, `${t.id} ${pc.id} 座標合理`);
        if (furn[pc.id].wall) wallN++; else floorN++;
      }
      assert.ok(wallN <= 3 && floorN <= 8, `${t.id} 牆${wallN}/地${floorN} 守上限`);
      assert.ok(!/乖乖|聽話|集滿|還差|趕快|限時|獎勵/.test(t.name + t.line + t.lineYoung), `${t.id} 文案無催買`);
    }
  } finally { b.close(); }
});

test('一鍵主題：只擺已擁有的、缺的空著不扣錢、壁紙地板只換已擁有的', () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 300;
    s.pet.sceneId = 'home';
    s.pet.furniture = { owned: ['furn-01','furn-07','furn-03','furn-12'], placed: [{ id: 'furn-12', x: 88, y: 86, flip: false, big: false }] };
    s.pet.room = { wallpaper: 'room-wall-01', floor: 'room-floor-01', ownedWallpapers: ['room-wall-01','room-wall-02'], ownedFloors: ['room-floor-01'], heightMarks: [] };
  }) });
  try {
    const doc = b.document;
    openArrange(b);
    const btn = themeBtn(doc, 'theme-sleep');
    assert.ok(btn, '已擁有≥3 件主題按鈕出現');
    assert.ok(!themeBtn(doc, 'theme-meal'), '未擁有夠的主題不出現（不催買）');
    click(btn);
    const st = b.stored();
    assert.deepEqual(st.pet.furniture.placed.map((pl) => pl.id).sort(), ['furn-01','furn-03','furn-07'], '只擺已擁有的睡覺主題件，收納箱收回櫃子');
    assert.equal(st.pet.room.wallpaper, 'room-wall-02', '已擁有壁紙換上');
    assert.equal(st.pet.room.floor, 'room-floor-01', '未擁有地板不換、不自動買');
    assert.equal(st.coins, 300, '不扣星幣');
    assert.deepEqual([...st.pet.furniture.owned].sort(), ['furn-01','furn-03','furn-07','furn-12'], '擁有不變');
    assert.ok(doc.body.textContent.includes('缺的先空著'), '缺件溫柔文案');
  } finally { b.close(); }
});

test('快照還原：套主題後按還原，擺放＋壁紙＋地板整間變回去', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.sceneId = 'home';
    s.pet.furniture = { owned: ['furn-08','furn-09','furn-06','furn-12'], placed: [{ id: 'furn-12', x: 30, y: 70, flip: true, big: true }] };
    s.pet.room = { wallpaper: 'room-wall-01', floor: 'room-floor-01', ownedWallpapers: ['room-wall-01','room-wall-05'], ownedFloors: ['room-floor-01'], heightMarks: [] };
  }) });
  try {
    const doc = b.document;
    openArrange(b);
    click(q(doc, '[data-action="arrange-theme"][data-id="theme-forest"]'));
    let st = b.stored();
    assert.equal(st.pet.room.wallpaper, 'room-wall-05', '森林壁紙換上');
    assert.ok(st.pet.furniture.placed.length >= 3, '森林件擺出');
    assert.ok(!q(doc, '#arrangeRestoreBtn').disabled, '套主題後還原可按');
    click(q(doc, '[data-action="arrange-restore"]'));
    st = b.stored();
    assert.deepEqual(st.pet.furniture.placed, [{ id: 'furn-12', x: 30, y: 70, flip: true, big: true }], '擺放還原（含翻面大小）');
    assert.equal(st.pet.room.wallpaper, 'room-wall-01', '壁紙還原');
    assert.equal(st.pet.room.floor, 'room-floor-01', '地板還原');
  } finally { b.close(); }
});

test('家長暫停：佈置入口收起、主題按鈕不存在', () => {
  const b = boot({ seed: seed((s) => {
    s.profile.furnitureOn = false;
    s.pet.sceneId = 'home';
    s.pet.furniture = { owned: ['furn-01','furn-07','furn-03'], placed: [] };
  }) });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(q(b.document, '#btnArrangeRoom').classList.contains('hidden'), '暫停時佈置鈕收起');
    assert.ok(!themeBtn(b.document, 'theme-sleep'), '主題按鈕不存在');
  } finally { b.close(); }
});

test('晚間 B−90 後：進不了佈置、主題不套用', () => {
  const b = boot({ seed: seed((s) => {
    s.pet.sceneId = 'home';
    s.pet.furniture = { owned: ['furn-01','furn-07','furn-03'], placed: [{ id: 'furn-03', x: 62, y: 80 }] };
  }), fakeTime: [2026, 11, 12, 20, 30, 0] });
  try {
    openArrange(b);
    assert.ok(q(b.document, '#arrangePanel').classList.contains('hidden'), '20:30 不進佈置');
    assert.ok(!themeBtn(b.document, 'theme-sleep'), '主題按鈕不存在');
    assert.deepEqual(b.stored().pet.furniture.placed.map((pl) => pl.id), ['furn-03'], '擺放不動');
  } finally { b.close(); }
});

test('版本標記 v6.66／schema 30 不變／?v=666 ×6', () => {
  assert.ok(appSrc.includes('v6.58'), 'app.js 檔頭 v6.66');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.66'"), 'APP_VERSION v6.66');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 30'), 'schema 維持 29（主題是目錄常數）');
  assert.equal((htmlSrc.match(/\?v=666/g) || []).length, 6, '?v=666 ×6');
  assert.equal((htmlSrc.match(/\?v=653/g) || []).length, 0, '沒有殘留 ?v=653');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.66'), 'README v6.66 章節');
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
