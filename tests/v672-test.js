// FocusPet v6.73 本地測試 — QA core 剩餘 P1/P2（2026-12-14 報告）
// P1-3 反悔快照＋購買收據跨重開（完成→買→重開→反悔不免費）
// P1-4 孩子自加任務每日星幣上限 30（部分到頂／到頂讚美不發幣）
// P1-5 套用遠端後重跑每日重置
// P2-1 .bak 最新鏡像＋上一份、存檔失敗清快取重試＋家長警告
// P2-2 星幣修復往下走 force；P2-3 死按鈕（家具聚光朗讀／還原）；P2-4 願望買不起可點會說
// P2-5 陪伴計時時間戳差（背景不少算）；P2-7 數字消毒（載入／合併）
// 跑法：node tests/v672-test.js（jsdom 在 ~/workspace/tools/jsdom）
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const vm = require('node:vm');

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
const htmlSrc = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const petsSrc = fs.readFileSync(path.join(REPO, 'data', 'pets.js'), 'utf8');
const itemsSrc = fs.readFileSync(path.join(REPO, 'data', 'items.js'), 'utf8');
const syncSrc = fs.readFileSync(path.join(REPO, 'js', 'sync.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(REPO, 'js', 'app.js'), 'utf8');
const cleanHtml = htmlSrc
  .replace(/<script[^>]*src="https?:[^>]*><\/script>/g, '')
  .replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, '')
  .replace(/<link[^>]*fonts\.googleapis[^>]*>/g, '');

// ==================== A. 沙箱：sync.js 純邏輯 ====================
function makeSandboxSync({ onSetItem = null } = {}) {
  const store = { focuspet_family_sync_code: 'TEST1' };
  const docs = new Map(); const sets = [];
  const firestore = {
    collection(name) {
      return { doc(id) { return {
        get: () => { const d = docs.get(name + '/' + id); return Promise.resolve({ exists: !!d, data: () => d || null }); },
        set: (data) => { docs.set(name + '/' + id, data); sets.push({ collection: name, id, data }); return Promise.resolve(); },
      }; } };
    },
  };
  const sandbox = {
    console, setTimeout, clearTimeout,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { if (onSetItem) onSetItem(k, v, store); store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    firebase: { apps: [], initializeApp() {}, firestore: () => firestore },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(itemsSrc, sandbox);
  vm.runInContext(syncSrc, sandbox);
  return { Sync: sandbox.window.FocusPetSync, store, docs, sets };
}
const mkQuest = (id, status) => ({ id, title: id, status: status || 'todo', completedAt: status === 'done' ? 5000 : null, stampBonusGiven: false, coins: 10, minutes: 5 });
function mkState(over = {}) {
  return {
    schemaVersion: 31, coins: 100, updatedAt: 1000, lastDeviceId: 'dev-local',
    dailyChestOpenedDate: null, lastResetDate: '2026-12-14', focusMinutesTotal: 0,
    dailyLog: {}, weeklyLogs: [], unlockedScenes: [], dexSeen: {}, petStats: {},
    quests: [mkQuest('q0'), mkQuest('q1')], bonusQuests: [],
    wishlist: [{ id: 'w1', title: '冰淇淋', icon: '🍦', cost: 100, status: 'approved' }],
    pet: {
      typeId: 'sprout', name: '芽芽', level: 2, xp: 40, hunger: 75, happiness: 80, energy: 100,
      totalDone: 100, breatheTotal: 0, playCount: 0,
      ownedItems: [], equipped: { hat: null, eyewear: null, outfit: null, toy: null },
      furniture: { owned: [], placed: [] },
      room: { wallpaper: 'room-wall-01', floor: 'room-floor-01', ownedWallpapers: ['room-wall-01'], ownedFloors: ['room-floor-01'], heightMarks: [] },
      paperdoll: { version: 1, enabledPets: [] }, usedDates: {},
    },
    ...over,
  };
}

// ==================== B. jsdom 開機 ====================
function makeFakeFirebase() {
  const docs = new Map(); const listeners = []; const sets = [];
  const api = { sets, docs, apps: [], initializeApp() {}, firestore() { return firestore; } };
  function emit(name) {
    const snapDocs = [...docs.entries()].filter(([k]) => k.startsWith(name + '/'))
      .map(([k, d]) => ({ id: k.slice(name.length + 1), data: () => d }));
    const snap = { forEach(fn) { snapDocs.forEach(fn); } };
    listeners.filter((l) => l.name === name).forEach((l) => l.cb(snap));
  }
  const firestore = {
    collection(name) {
      const col = {
        orderBy() { return col; }, limit() { return col; },
        onSnapshot(cb) { listeners.push({ name, cb }); return () => {}; },
        doc(id) {
          return {
            set(data) { docs.set(name + '/' + id, data); sets.push({ collection: name, id, data }); emit(name); return Promise.resolve(); },
            update(data) { const k = name + '/' + id; docs.set(k, { ...(docs.get(k) || {}), ...data }); emit(name); return Promise.resolve(); },
            get() { const d = docs.get(name + '/' + id); return Promise.resolve({ exists: !!d, data: () => d || null }); },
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
const FIXED0 = new Date(2026, 11, 12, 12, 30, 0).getTime();
function boot({ seed = null, storage = null, remoteDoc = null } = {}) {
  const fake = makeFakeFirebase();
  if (remoteDoc) fake.docs.set('families/TEST1', remoteDoc);
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
  const { window } = dom;
  const RealDate = window.Date;
  let fakeNow = FIXED0;
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }
  window.Date = FakeDate;
  const spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; } };
  window.speechSynthesis = { cancel() {}, speak(u) { spoken.push(u.text); }, getVoices: () => [] };
  window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  window.firebase = fake;
  if (seed) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  if (storage) for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  window.eval(petsSrc); window.eval(itemsSrc); window.eval(syncSrc); window.eval(appSrc);
  const stored = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY));
  return {
    dom, window, document: window.document, fake, spoken, stored,
    advanceTime(ms) { fakeNow += ms; },
    close() { try { dom.window.close(); } catch (e) {} },
  };
}
let DEFAULT_STATE = null;
function seed(mutator) {
  if (!DEFAULT_STATE) {
    const b = boot();
    DEFAULT_STATE = JSON.parse(JSON.stringify(b.window.FocusPetSync.loadLocalState()));
    b.close();
  }
  const s = JSON.parse(JSON.stringify(DEFAULT_STATE));
  s.lastResetDate = '2026-12-12';
  if (mutator) mutator(s);
  return s;
}
function q(doc, sel) { const el = doc.querySelector(sel); assert.ok(el, `找不到 ${sel}`); return el; }
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// ---------- schema 32 + 數字消毒 ----------
test('schema 31→32：只加收據／自加計數欄位，星幣經驗等級 totalDone 不動', () => {
  const { Sync } = makeSandboxSync();
  const old = mkState({ coins: 181 });
  old.pet.level = 4; old.pet.xp = 77; old.pet.totalDone = 99;
  const m = Sync.migrateState(old);
  assert.equal(m.schemaVersion, 32);
  assert.equal(m.shopPurchases.length, 0);
  assert.equal(m.kidQuestCoinsToday.coins, 0);
  assert.equal(m.coins, 181); assert.equal(m.pet.level, 4);
  assert.equal(m.pet.xp, 77); assert.equal(m.pet.totalDone, 99);
  const again = Sync.migrateState(m);
  assert.equal(again.coins, 181, '重複遷移 idempotent');
});
test('P2-7：coins null 等壞數字載入消毒回安全值並留下紀錄（不再 NaN 同步）', () => {
  const { Sync, store } = makeSandboxSync();
  const bad = mkState({ coins: null, focusMinutesTotal: 'abc' });
  bad.pet.level = null; bad.pet.xp = -5; bad.pet.hunger = 999; bad.pet.totalDone = undefined;
  bad.quests[0].coins = null; bad.wishlist[0].cost = 'xyz';
  store[STORAGE_KEY] = JSON.stringify(bad);
  const loaded = Sync.loadLocalState();
  assert.equal(loaded.coins, 0, 'coins null → 0 安全值');
  assert.ok(Number.isFinite(loaded.coins));
  assert.equal(loaded.pet.level, 1);
  assert.equal(loaded.pet.xp, 0);
  assert.equal(loaded.pet.hunger, 100, '百分比夾 0–100');
  assert.equal(loaded.pet.totalDone, 0);
  assert.equal(loaded.quests[0].coins, 0);
  assert.equal(loaded.wishlist[0].cost, 0);
  const info = Sync.getLastLoadInfo();
  assert.ok(info.sanitizedFields.includes('coins'), `消毒紀錄含 coins：${info.sanitizedFields}`);
  // 合併路徑也消毒
  const merged = Sync.mergeSafeStates(mkState({ coins: null, updatedAt: 3000 }), mkState({ coins: 50, updatedAt: 2000 }));
  assert.equal(merged.coins, 50);
  assert.ok(Number.isFinite(merged.pet.level));
});
test('合併：收據聯集＋自加計數同日取多（上限不能因合併重領）', () => {
  const { Sync } = makeSandboxSync();
  const now = Date.now();
  const a = mkState({ updatedAt: 3000, shopPurchases: [{ kind: 'wardrobe', id: 'crown', cost: 40, label: '皇冠', at: now - 1000 }],
    kidQuestCoinsToday: { date: '2026-12-14', coins: 25 } });
  const b = mkState({ updatedAt: 2000, shopPurchases: [{ kind: 'wish', id: 'w1', cost: 100, label: '冰淇淋', at: now - 2000 }],
    kidQuestCoinsToday: { date: '2026-12-14', coins: 30 } });
  const m = Sync.mergeSafeStates(a, b);
  assert.equal(m.shopPurchases.length, 2, '兩邊收據都在');
  assert.equal(m.kidQuestCoinsToday.coins, 30, '同日取較多');
});

// ---------- .bak 鏡像 + 存檔失敗 ----------
test('P2-1：.bak 是最新鏡像 — 主檔損毀還原最近一筆；鏡像也壞退上一份', () => {
  const { Sync, store } = makeSandboxSync();
  const st = Sync.migrateState(mkState({ coins: 181 }));
  Sync.saveLocalState(st, true);
  st.coins = 190; // 完成任務 +9（最近一筆）
  Sync.saveLocalState(st, true);
  assert.equal(JSON.parse(store[STORAGE_KEY + '.bak']).coins, 190, '.bak 鏡像最新');
  assert.equal(JSON.parse(store[STORAGE_KEY + '.bak.prev']).coins, 181, '.bak.prev 上一份');
  store[STORAGE_KEY] = '{corrupt';
  let loaded = Sync.loadLocalState();
  assert.equal(loaded.coins, 190, '主檔壞 → 最新鏡像還原，最近一筆不消失');
  assert.equal(Sync.getLastLoadInfo().source, 'backup');
  store[STORAGE_KEY] = '{corrupt';
  store[STORAGE_KEY + '.bak'] = '{corrupt';
  loaded = Sync.loadLocalState();
  assert.equal(loaded.coins, 181, '鏡像也壞 → 上一份');
  assert.equal(Sync.getLastLoadInfo().source, 'backup-prev');
});
test('P2-1：明確備份（匯入／套用遠端前）不被下一次鏡像輪替蓋掉', () => {
  const { Sync, store } = makeSandboxSync();
  const st = Sync.migrateState(mkState({ coins: 181 }));
  Sync.saveLocalState(st, true);
  Sync.backupLocalState();
  st.coins = 55; // 匯入的備份進度
  Sync.saveLocalState(st, true);
  assert.equal(JSON.parse(store[STORAGE_KEY]).coins, 55, '主檔是匯入值');
  assert.equal(JSON.parse(store[STORAGE_KEY + '.bak']).coins, 181, '.bak 保留匯入前退路');
  st.coins = 60;
  Sync.saveLocalState(st, true);
  assert.equal(JSON.parse(store[STORAGE_KEY + '.bak']).coins, 60, '之後照常鏡像最新');
});
test('P2-1：saveLocalState 空間滿先清快取重試；全失敗回 false 並警告家長', () => {
  // 天氣快取佔空間時主檔寫不下，清掉就成功
  const a = makeSandboxSync({ onSetItem: (k, v, store) => {
    if (k === STORAGE_KEY && store.fp_weather_cache) throw new Error('QuotaExceededError');
  } });
  a.store.fp_weather_cache = 'x'.repeat(1000);
  const st = a.Sync.migrateState(mkState({ coins: 77 }));
  assert.equal(a.Sync.saveLocalState(st, true), true, '清快取後重試成功');
  assert.equal(JSON.parse(a.store[STORAGE_KEY]).coins, 77);
  assert.equal(a.store.fp_weather_cache, undefined, '非關鍵快取被清掉');
  // 怎麼都寫不下：回 false + handler 被叫（不靜默）
  const b = makeSandboxSync({ onSetItem: (k) => { if (k === STORAGE_KEY) throw new Error('QuotaExceededError'); } });
  let warned = null;
  b.Sync.setSaveErrorHandler((kind) => { warned = kind; });
  assert.equal(b.Sync.saveLocalState(b.Sync.migrateState(mkState()), true), false);
  assert.equal(warned, 'primary', '家長警告 handler 被呼叫');
  assert.ok(b.Sync.getLastSaveError(), '留下存檔錯誤紀錄');
});

// ---------- P1-3 跨重開反悔 ----------
test('P1-3：完成→買東西→重開 App→反悔任務，東西收回、星幣回快照（不免費）', () => {
  const b1 = boot({ seed: seed((s) => { s.coins = 200; }) });
  let saved;
  try {
    const doc = b1.document;
    q(doc, '[data-action="focus-daily"][data-id="q_lunch"]').click();
    q(doc, '#btnCompleteFocus').click();
    const afterTask = b1.stored();
    const lunchCoins = afterTask.quests.find((x) => x.id === 'q_lunch').coins;
    assert.equal(afterTask.coins, 200 + lunchCoins, '完成先入帳');
    assert.ok(afterTask.quests.find((x) => x.id === 'q_lunch')._undoSnapshot, '快照進存檔');
    q(doc, '[data-tab="pet"]').click();
    q(doc, '[data-action="wardrobe-item"][data-id="crown"]').click();
    q(doc, '[data-action="wardrobe-item"][data-id="crown"]').click();
    saved = b1.stored();
    assert.equal(saved.coins, 200 + lunchCoins - 40, '買皇冠扣 40');
    assert.ok(saved.pet.ownedItems.includes('crown'));
    assert.equal(saved.shopPurchases.length, 1, '購買收據進存檔（跨重開的關鍵）');
    assert.equal(saved.shopPurchases[0].id, 'crown');
  } finally { b1.close(); }
  // 重開 App（同一份存檔、同一時刻，反悔窗內）
  const b2 = boot({ seed: saved });
  try {
    const doc = b2.document;
    assert.ok(!q(doc, '#shopUndoRow').classList.contains('hidden'), '重開後購買反悔按鈕還在');
    const undoBtn = doc.querySelector('[data-action="undo-complete"][data-id="q_lunch"]')
      || (() => { const el = doc.createElement('button'); el.dataset.action = 'undo-complete'; el.dataset.kind = 'daily'; el.dataset.id = 'q_lunch'; doc.body.appendChild(el); return el; })();
    undoBtn.click();
    const st = b2.stored();
    assert.equal(st.coins, 200, '反悔後星幣回完成前快照');
    assert.ok(!st.pet.ownedItems.includes('crown'), '期間買的皇冠被收回（不免費）');
    assert.equal(st.quests.find((x) => x.id === 'q_lunch').status, 'todo', '任務改回未完成');
    assert.equal(st.shopPurchases.length, 0, '收據已逆轉清掉');
  } finally { b2.close(); }
});

// ---------- P1-4 自加任務上限 ----------
function kidSeed(counterCoins) {
  return seed((s) => {
    s.coins = 100;
    s.kidQuestCoinsToday = { date: '2026-12-12', coins: counterCoins };
    s.quests.push({ id: 'q_kid_test', isKidAdded: true, icon: '🧸', title: '跳一下', tip: '自己選的任務',
      routine: 'afterschool', time: '', minutes: 15, coins: 25, requiresApproval: false, withMom: true, status: 'todo' });
  });
}
function completeKidQuest(b) {
  const doc = b.document;
  let focusBtn = doc.querySelector('[data-action="focus-daily"][data-id="q_kid_test"]');
  if (!focusBtn) { // Now 模式只帶核心任務 — 切到全部任務清單找自加任務
    const toggle = doc.querySelector('[data-action="toggle-now-next"]');
    if (toggle) toggle.click();
    focusBtn = doc.querySelector('[data-action="focus-daily"][data-id="q_kid_test"]');
  }
  assert.ok(focusBtn, '自加任務有開始做按鈕');
  focusBtn.click();
  q(doc, '#btnCompleteFocus').click();
}
test('P1-4：自加任務部分到頂只給到頂的幾顆，計數入帳', () => {
  const b = boot({ seed: kidSeed(25) }); // 今天已領 25，上限 30 → 這次 25 顆只給 5
  try {
    completeKidQuest(b);
    const st = b.stored();
    assert.equal(st.coins, 105, '只給剩下的 5 顆');
    assert.equal(st.kidQuestCoinsToday.coins, 30, '計數到頂');
    assert.equal(st.quests.find((x) => x.id === 'q_kid_test').status, 'done');
    assert.ok(q(b.document, '#toastContainer').textContent.includes('拿滿'), '溫柔說明到頂');
  } finally { b.close(); }
});
test('P1-4：到頂後完成照常讚美不發幣（不擋、不羞辱）', () => {
  const b = boot({ seed: kidSeed(30) });
  try {
    const happyBefore = b.stored().pet.happiness;
    completeKidQuest(b);
    const st = b.stored();
    assert.equal(st.coins, 100, '到頂不再發星幣');
    assert.equal(st.quests.find((x) => x.id === 'q_kid_test').status, 'done', '照常完成');
    assert.equal(st.pet.happiness, Math.min(100, happyBefore + 2), '開心照給');
    const toast = q(b.document, '#toastContainer').textContent;
    assert.ok(toast.includes('🌟') && toast.includes('明天還有新的星星'), `圖＋溫柔話：${toast}`);
    assert.ok(!/不行|不准|作弊|刷/.test(toast), '不羞辱');
  } finally { b.close(); }
});

// ---------- P1-5 套用遠端重跑重置 ----------
test('P1-5：今早套用昨晚遠端狀態 → 任務變回今天、寶箱重開、重置上傳', async () => {
  const remote = seed((s) => {
    s.coins = 123;
    s.lastResetDate = '2026-12-11';
    s.dailyChestOpenedDate = '2026-12-11';
    s.quests.forEach((x) => { x.status = 'done'; x.completedAt = FIXED0 - 86400000; });
    s.updatedAt = FIXED0 - 1000;
  });
  const b = boot({
    seed: seed((s) => { s.coins = 50; s.updatedAt = FIXED0 - 100000; }),
    storage: { focuspet_family_sync_code: 'TEST1', focuspet_adhd_sync_base: String(FIXED0 - 2000) },
    remoteDoc: remote,
  });
  try {
    await sleep(700); // connect 套用遠端 + 重置後 schedulePush 350ms
    const st = b.stored();
    assert.equal(st.coins, 123, '套用了遠端星幣');
    assert.equal(st.lastResetDate, '2026-12-12', '重置到今天');
    assert.ok(st.quests.filter((x) => x.id.startsWith('q_')).every((x) => x.status === 'todo'), '預設任務全變回未完成（早上不會沒事可做）');
    assert.equal(st.dailyChestOpenedDate, null, '寶箱重開');
    const pushes = b.fake.sets.filter((x) => x.collection === 'families');
    assert.ok(pushes.length >= 1, '重置結果有上傳');
    assert.equal(pushes[pushes.length - 1].data.lastResetDate, '2026-12-12', '上傳的是重置後狀態');
  } finally { b.close(); }
});

// ---------- P2-2 星幣修復 force ----------
test('P2-2：家長星幣往下修走 force，遠端較多也不被守門擋', async () => {
  const remote = seed((s) => { s.coins = 500; s.updatedAt = FIXED0 - 1000; });
  const b = boot({
    seed: seed((s) => { s.coins = 200; s.updatedAt = FIXED0; }),
    storage: { focuspet_family_sync_code: 'TEST1', focuspet_adhd_sync_base: String(FIXED0 - 1000) },
    remoteDoc: remote,
  });
  try {
    await sleep(300);
    const doc = b.document;
    const input = q(doc, '#parentCoinInput');
    input.value = '10';
    const btn = q(doc, '[data-action="parent-set-coins"]');
    btn.click(); // 第一段確認
    btn.click(); // 第二段：校正 + force
    await sleep(300);
    assert.equal(b.stored().coins, 10, '本機校正為 10');
    const pushes = b.fake.sets.filter((x) => x.collection === 'families');
    assert.ok(pushes.length >= 1 && pushes[pushes.length - 1].data.coins === 10,
      `往下修已 force 上傳（遠端原 500）：${pushes.map((x) => x.data.coins)}`);
    assert.ok(!q(doc, '#syncConflictModal') || q(doc, '#syncConflictModal').classList.contains('hidden'), '不跳衝突彈窗');
  } finally { b.close(); }
});

// ---------- P2-3/P2-4 死按鈕 ----------
test('P2-3：家具聚光朗讀會唸家具名字（不再是死按鈕）', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    const btn = doc.createElement('button');
    btn.dataset.action = 'speak-weekly'; btn.dataset.id = 'furn-21'; // 圓圓小鬧鐘（2027-03 家具聚光）
    doc.body.appendChild(btn);
    btn.click();
    assert.ok(b.spoken.some((t) => t.includes('圓圓小鬧鐘')), `唸出家具：${b.spoken.join('|')}`);
  } finally { b.close(); }
});
test('P2-4：願望買不起按鈕可點、會說還差幾個任務、不扣錢', () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 10;
    s.wishlist = [{ id: 'w-exp', title: '大願望', icon: '🎁', cost: 100, status: 'approved', createdAt: 1000 }];
  }) });
  try {
    const doc = b.document;
    const btn = q(doc, '[data-action="redeem-wish"][data-id="w-exp"]');
    assert.equal(btn.disabled, false, '不是 disabled 死按鈕');
    btn.click();
    assert.equal(b.stored().coins, 10, '不扣錢');
    assert.ok(q(doc, '#toastContainer').textContent.includes('再做'), 'toast 說還差幾個任務');
    assert.ok(b.spoken.some((t) => t.includes('再做')), '語音也說（不看字也聽得懂）');
  } finally { b.close(); }
});

// ---------- P2-5 陪伴計時時間戳 ----------
test('P2-5：陪伴計時背景 10 分鐘不少算，暫停不累積，完成記實際分鐘', () => {
  const b = boot({ seed: seed((s) => { s.focusMinutesTotal = 0; }) });
  try {
    const doc = b.document;
    q(doc, '[data-action="focus-daily"][data-id="q_lunch"]').click();
    q(doc, '#btnStartPauseTimer').click();
    b.advanceTime(10 * 60 * 1000); // 鎖屏／背景 10 分鐘，interval 被節流一次都沒跑
    doc.dispatchEvent(new b.window.Event('visibilitychange'));
    assert.equal(q(doc, '#timerDisplay').dataset.elapsedSec, '600', '回來立刻是 600 秒（時間戳差）');
    q(doc, '#btnStartPauseTimer').click(); // 暫停
    b.advanceTime(10 * 60 * 1000);
    doc.dispatchEvent(new b.window.Event('visibilitychange'));
    assert.equal(q(doc, '#timerDisplay').dataset.elapsedSec, '600', '暫停期間不累積');
    q(doc, '#btnStartPauseTimer').click(); // 繼續
    b.advanceTime(60 * 1000);
    q(doc, '#btnCompleteFocus').click();
    assert.equal(b.stored().focusMinutesTotal, 11, '完成記 11 分鐘（600+60 秒）');
  } finally { b.close(); }
});

// ---------- 版本儀式 ----------
test('版本儀式 v6.73／schema 32／?v=675 ×6／還原按鈕永遠可點', () => {
  assert.ok(appSrc.startsWith('/* 星寵專注冒險 v6.75'), 'app.js 檔頭 v6.75');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.75'"), 'APP_VERSION v6.75');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 32（新存檔欄位）');
  assert.equal((htmlSrc.match(/\?v=675/g) || []).length, 6, '?v=675 ×6');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').startsWith('## v6.75 '), 'README v6.75 章節在最上面');
  assert.ok(appSrc.includes('restoreBtn.disabled = false'), '還原按鈕永遠可點');
  assert.ok(!appSrc.includes('timerElapsedSec += 1'), '計時不再 interval +1');
});

(async () => {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); console.log(`PASS ${t.name}`); pass++; }
    catch (e) { console.log(`FAIL ${t.name}\n  ${(e && e.stack) || e}`); fail++; }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
