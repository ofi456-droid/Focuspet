// FocusPet v6.58 本地測試 — 小屋 H3 房間的皮（壁紙 6／地板 4 換皮槽位、牆飾 6 件 furn-13～18、
// 牆面上限 3 獨立於家具 8、身高尺記號進化新增＋買時回填＋反悔不消失、晚間換皮收起、家長暫停涵蓋房間皮）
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

test('目錄：壁紙 6＋地板 4＋牆飾 6，總坑 1430，預設款免費，主題不撞已滿', () => {
  const b = boot();
  try {
    const items = b.window.FocusPetItems;
    assert.equal(items.ROOM_WALLPAPERS.length, 6, '壁紙 6 款');
    assert.equal(items.ROOM_FLOORS.length, 4, '地板 4 款');
    const wall = items.FURNITURE_ITEMS.filter((f) => f.wall);
    assert.equal(wall.length, 7, '牆飾 7 件（H3 六件＋H4 日曆）');
    assert.deepEqual(Array.from(wall, (f) => f.id), ['furn-13', 'furn-14', 'furn-15', 'furn-16', 'furn-17', 'furn-18', 'furn-26'], '牆飾 id furn-13～18＋furn-26 日曆');
    const sink = items.ROOM_WALLPAPERS.reduce((s2, x) => s2 + x.cost, 0)
      + items.ROOM_FLOORS.reduce((s2, x) => s2 + x.cost, 0)
      + wall.reduce((s2, x) => s2 + x.cost, 0);
    assert.equal(sink, 1510, 'H3 總坑 1430＋日曆 80（壁紙 700＋地板 340＋牆飾 470）');
    assert.equal(items.ROOM_WALLPAPERS[0].cost, 0, '預設壁紙免費擁有');
    assert.equal(items.ROOM_FLOORS[0].cost, 0, '預設地板免費擁有');
    for (const x of [...items.ROOM_WALLPAPERS, ...items.ROOM_FLOORS]) {
      assert.ok(x.css && x.desc && x.emoji, `${x.id} css/介紹/emoji 齊全`);
      assert.ok(!/rainbow|star|cloud|moon/i.test(x.css), `${x.id} 紋理不撞已滿主題`);
    }
    for (const f of wall) {
      assert.equal(f.layer, 'back', `${f.id} 牆飾在後層`);
      assert.ok(f.y >= 10 && f.y <= 38, `${f.id} 預設在牆面區`);
      assert.equal(f.img, `assets/furniture/${f.id}.webp`, `${f.id} 圖路徑`);
    }
  } finally { b.close(); }
});

test('預設皮免費擁有；小屋預設露臥室圖（v6.67 皮層收起），不在小屋不顯示', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#roomSkinLayer').classList.contains('hidden'), '不在小屋房間皮不顯示');
    goHome(b);
    assert.ok(q(doc, '#roomSkinLayer').classList.contains('hidden'), 'v6.67 預設皮透明、皮層收起露 home.jpg');
    assert.ok(q(doc, '#sceneWorldLayer').style.backgroundImage.includes('home.jpg'), '小屋臥室圖露出');
    assert.ok(q(doc, '#roomWallpaper').style.cssText.includes('68%'), '壁紙牆面區 68%');
    assert.ok(q(doc, '#roomFloor').style.cssText.includes('32%'), '地板地面區 32%');
    const st = b.stored();
    assert.equal(st.pet.room.wallpaper, 'room-wall-01', '預設壁紙');
    assert.equal(st.pet.room.floor, 'room-floor-01', '預設地板');
    assert.ok(st.pet.room.ownedWallpapers.includes('room-wall-01'), '預設壁紙已擁有');
    assert.ok(st.pet.room.ownedFloors.includes('room-floor-01'), '預設地板已擁有');
  } finally { b.close(); }
});

test('買壁紙兩段確認＋買下就換上；換回已擁有的免費；買地板可整筆退回', () => {
  const b = boot({ seed: seed((s) => { s.coins = 500; }) });
  try {
    const doc = b.document;
    openFurnitureShop(b);
    const card = () => q(doc, '[data-action="room-skin"][data-id="room-wall-03"]');
    click(card());
    assert.equal(b.stored().coins, 500, '第一次點只問不扣錢');
    click(card());
    let st = b.stored();
    assert.equal(st.coins, 380, '第二次點扣 120');
    assert.equal(st.pet.room.wallpaper, 'room-wall-03', '買下就換上');
    assert.ok(st.pet.room.ownedWallpapers.includes('room-wall-03'), '擁有薄荷圓點牆');
    click(q(doc, '[data-action="room-skin"][data-id="room-wall-01"]'));
    st = b.stored();
    assert.equal(st.coins, 380, '換回已擁有的免費，不扣星幣');
    assert.equal(st.pet.room.wallpaper, 'room-wall-01', '換回奶油米白牆');
    const floorCard = () => q(doc, '[data-action="room-skin"][data-id="room-floor-02"]');
    click(floorCard()); click(floorCard());
    st = b.stored();
    assert.equal(st.coins, 300, '買米白方磚地板扣 80');
    assert.equal(st.pet.room.floor, 'room-floor-02', '地板換上');
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    st = b.stored();
    assert.equal(st.coins, 380, '退回還錢');
    assert.equal(st.pet.room.floor, 'room-floor-01', '退回換回買之前地板');
    assert.ok(!st.pet.room.ownedFloors.includes('room-floor-02'), '退回收回擁有');
    assert.ok(st.pet.room.ownedFloors.includes('room-floor-01'), '預設地板永遠還在');
  } finally { b.close(); }
});

test('牆面上限 3 獨立於家具 8：地上滿 8 還能掛牆，牆滿 3 溫柔提醒', () => {
  const floorIds = ['furn-01', 'furn-02', 'furn-03', 'furn-04', 'furn-05', 'furn-06', 'furn-07', 'furn-08'];
  const b = boot({ seed: seed((s) => {
    s.pet.furniture = {
      owned: [...floorIds, 'furn-09', 'furn-13', 'furn-14', 'furn-15', 'furn-16'],
      placed: floorIds.map((id, i) => ({ id, x: 15 + i * 10, y: 75 })),
    };
  }) });
  try {
    const doc = b.document;
    openFurnitureShop(b);
    click(q(doc, '[data-action="furniture-item"][data-id="furn-09"]'));
    assert.ok(q(doc, '#toastContainer').textContent.includes('擺滿 8 件'), '家具滿 8 提醒');
    assert.equal(b.stored().pet.furniture.placed.length, 8, '沒有硬塞進去');
    for (const id of ['furn-13', 'furn-14', 'furn-15']) {
      click(q(doc, `[data-action="furniture-item"][data-id="${id}"]`));
    }
    assert.equal(b.stored().pet.furniture.placed.length, 11, '地上 8＋牆上 3 共 11 件');
    click(q(doc, '[data-action="furniture-item"][data-id="furn-16"]'));
    assert.ok(q(doc, '#toastContainer').textContent.includes('牆上掛滿了，先拿下一件再掛新的喔'), '牆滿文案');
    assert.equal(b.stored().pet.furniture.placed.length, 11, '牆飾沒有硬掛上去');
  } finally { b.close(); }
});

test('買身高尺依目前階段回填記號（標記回填）；點尺說記號台詞、零獎勵', async () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 500; s.pet.level = 3; s.pet.xp = 0; s.pet.energy = 80;
    s.petStats = { sprout: { xp: 0, level: 3, name: '芽芽精靈' } };
  }) });
  try {
    const doc = b.document;
    openFurnitureShop(b);
    const card = () => q(doc, '[data-action="furniture-item"][data-id="furn-18"]');
    click(card()); click(card());
    let st = b.stored();
    assert.equal(st.coins, 410, '身高尺 90 星幣');
    assert.deepEqual(st.pet.room.heightMarks.map((m) => m.stage), [1, 2], 'Lv.3 回填階段 1、2 記號');
    assert.ok(st.pet.room.heightMarks.every((m) => m.backfilled && m.date === '2026-12-12'), '回填標記＋購買日，不假裝當天長的');
    assert.ok(st.pet.furniture.placed.some((pl) => pl.id === 'furn-18'), '買下自動掛上牆');
    goHome(b);
    const piece = q(doc, '.furniture-piece[data-id="furn-18"]');
    assert.equal((piece.innerHTML.match(/🍃/g) || []).length, 2, '尺上看得到 2 個小葉子記號');
    click(piece);
    assert.equal(q(doc, '#petSpeechBubble').textContent, '這是我的記號，我慢慢長大了。', '點尺台詞依記號數');
    await sleep(1600);
    st = b.stored();
    assert.equal(st.coins, 410, '點牆飾不給星幣');
    assert.equal(st.pet.energy, 80, '點牆飾不扣活動力');
  } finally { b.close(); }
});

test('進化新增身高記號＋第一次點說新記號；任務反悔記號不消失', async () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 0; s.pet.level = 2; s.pet.xp = 118;
    s.petStats = { sprout: { xp: 118, level: 2, name: '芽芽精靈' } };
    s.pet.furniture = { owned: ['furn-18'], placed: [{ id: 'furn-18', x: 8, y: 38 }] };
    s.pet.room.heightMarks = [{ stage: 1, date: '2026-12-01', backfilled: true, seen: true }];
  }) });
  try {
    const doc = b.document;
    click(q(doc, '[data-action="toggle-now-next"]'));
    click(q(doc, '[data-action="quick-daily-arm"]'));
    click(q(doc, '[data-action="quick-daily-arm"]'));
    let st = b.stored();
    assert.equal(st.pet.level, 3, '進化到第二階段');
    assert.deepEqual(st.pet.room.heightMarks.map((m) => m.stage), [1, 2], '進化新增階段 2 記號');
    const fresh = st.pet.room.heightMarks.find((m) => m.stage === 2);
    assert.equal(fresh.date, '2026-12-12', '記號日期是進化當天');
    assert.equal(fresh.backfilled, false, '進化記號不是回填');
    click(q(doc, '[data-action="undo-complete"]'));
    st = b.stored();
    assert.equal(st.pet.level, 2, '反悔還原等級');
    assert.deepEqual(st.pet.room.heightMarks.map((m) => m.stage), [1, 2], '反悔後記號不消失（慶祝不收回）');
    goHome(b);
    click(q(doc, '.furniture-piece[data-id="furn-18"]'));
    assert.equal(q(doc, '#petSpeechBubble').textContent, '我長高了一點，你看，這裡有新的記號。', '新記號第一次點說出來');
    await sleep(1600);
    click(q(doc, '.furniture-piece[data-id="furn-18"]'));
    assert.equal(q(doc, '#petSpeechBubble').textContent, '這是我的記號，我慢慢長大了。', '看過之後照記號數說');
  } finally { b.close(); }
});

test('晚間 B−90 後換皮入口收起、已換的皮留著；家長暫停涵蓋房間皮商店', () => {
  const b = boot({
    seed: seed((s) => {
      s.coins = 500;
      s.pet.room.wallpaper = 'room-wall-03';
      s.pet.room.ownedWallpapers = ['room-wall-01', 'room-wall-03'];
      s.pet.sceneId = 'home';
    }),
    storage: { fp_home_visit: '2026-12-12:evening' },
    fakeTime: [2026, 11, 12, 20, 30, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(!q(doc, '#roomSkinLayer').classList.contains('hidden'), '晚間已換的皮留著當背景');
    click(q(doc, '[data-wardrobe-slot="furniture"]'));
    assert.equal(doc.querySelectorAll('[data-action="room-skin"]').length, 0, '晚間換皮卡收起');
    assert.ok(q(doc, '#wardrobeGrid').textContent.includes('商店休息了'), '商店休息說明');
  } finally { b.close(); }

  const b2 = boot({ seed: seed((s) => { s.profile.furnitureOn = false; s.coins = 500; }) });
  try {
    const doc = b2.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.equal(doc.querySelectorAll('[data-wardrobe-slot="furniture"]').length, 0, '家長暫停：家具分類（含房間皮）整個收起');
    assert.equal(doc.querySelectorAll('[data-action="room-skin"]').length, 0, '家長暫停看不到換皮卡');
  } finally { b2.close(); }
});

test('schema 28→29 遷移：只加 room、預設皮免費擁有、不扣任何數字', () => {
  const b = boot();
  try {
    const old = getDefaultState();
    old.schemaVersion = 28;
    delete old.pet.room;
    old.coins = 333; old.pet.level = 5; old.pet.xp = 10; old.pet.totalDone = 42;
    old.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68, flip: false, big: false }] };
    const m = b.window.FocusPetSync.migrateState(JSON.parse(JSON.stringify(old)));
    assert.equal(m.schemaVersion, 31, 'schema 升到 29');
    assert.equal(m.pet.room.wallpaper, 'room-wall-01', '預設壁紙');
    assert.equal(m.pet.room.floor, 'room-floor-01', '預設地板');
    assert.deepEqual(Array.from(m.pet.room.ownedWallpapers), ['room-wall-01'], '預設壁紙免費擁有');
    assert.deepEqual(Array.from(m.pet.room.ownedFloors), ['room-floor-01'], '預設地板免費擁有');
    assert.deepEqual(Array.from(m.pet.room.heightMarks), [], '身高記號從空開始');
    assert.equal(m.coins, 333, '不動星幣');
    assert.equal(m.pet.level, 5, '不動等級');
    assert.equal(m.pet.xp, 10, '不動經驗');
    assert.equal(m.pet.totalDone, 42, '不動 totalDone');
    assert.equal(m.pet.furniture.placed.length, 1, '不動已擺家具');
  } finally { b.close(); }
});

test('靜態檢查：版本 v6.58、schema 31、?v=670 ×6、README 章節、晚間 overlay 蓋得到房間皮', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.70'), 'app.js 檔頭 v6.70');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.70'"), 'APP_VERSION v6.70');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 31'), 'schema 31');
  assert.equal((htmlSrc.match(/\?v=670/g) || []).length, 6, '?v=670 ×6');
  assert.equal((htmlSrc.match(/\?v=651/g) || []).length, 0, '沒有殘留 ?v=651');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.67'), 'README v6.67 章節');
  assert.ok(htmlSrc.includes('id="roomSkinLayer"'), '房間皮渲染層存在');
  assert.ok(htmlSrc.indexOf('id="roomSkinLayer"') < htmlSrc.indexOf('id="furnitureBackLayer"'), '房間皮在家具後層之下');
  assert.ok(htmlSrc.includes('id="windDownOverlay"'), '晚間暖暗膜 overlay 在全站上層（蓋得到房間皮）');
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
