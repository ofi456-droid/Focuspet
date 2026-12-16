// FocusPet v6.73 本地測試 — QA core P0+P1 critical（2026-12-14 報告）
// 1) pushNow 守門：遠端不是同步基準就一律衝突，星幣較多也不能整份覆蓋
// 2) 安全合併逐欄位：任務完成聯集／寶箱已開／願望已兌換／家具上限 8+3 超額保留擁有
// 3) 願望兌換兩段確認＋handler 驗 status/cost（NaN-proof、不能重複兌換）
// 4) 匯入備份形狀驗證：選錯 JSON 不洗進度、不上傳；合法備份兩段確認才還原
// 跑法：node tests/v671-test.js（jsdom 在 ~/workspace/tools/jsdom）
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

// ==================== A. 沙箱：sync.js 純邏輯＋假 Firestore ====================
function makeSandboxSync({ base = 0 } = {}) {
  const store = {
    focuspet_family_sync_code: 'TEST1',
    focuspet_adhd_sync_base: String(base),
    focuspet_adhd_dirty: '1',
  };
  const docs = new Map();
  const sets = [];
  const firestore = {
    collection(name) {
      return {
        doc(id) {
          return {
            get: () => {
              const d = docs.get(name + '/' + id);
              return Promise.resolve({ exists: !!d, data: () => d || null });
            },
            set: (data) => { docs.set(name + '/' + id, data); sets.push({ collection: name, id, data }); return Promise.resolve(); },
          };
        },
      };
    },
  };
  const sandbox = {
    console, setTimeout, clearTimeout,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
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
const mkQuest = (id, status) => ({ id, title: id, status: status || 'todo', completedAt: status === 'done' ? 5000 : null, stampBonusGiven: false });
function mkState(over = {}) {
  return {
    schemaVersion: 31, coins: 100, updatedAt: 1000, lastDeviceId: 'dev-local',
    dailyChestOpenedDate: null, lastResetDate: '2026-12-14', focusMinutesTotal: 0,
    dailyLog: {}, weeklyLogs: [], unlockedScenes: [], dexSeen: {}, petStats: {},
    quests: [mkQuest('q0'), mkQuest('q1'), mkQuest('q2')],
    bonusQuests: [],
    wishlist: [{ id: 'w1', title: '冰淇淋', icon: '🍦', cost: 100, status: 'approved' }],
    pet: {
      typeId: 'sprout', name: '芽芽', level: 2, xp: 40, totalDone: 100, breatheTotal: 0,
      ownedItems: [], equipped: { hat: null, eyewear: null, outfit: null, toy: null },
      furniture: { owned: [], placed: [] },
      room: { wallpaper: 'room-wall-01', floor: 'room-floor-01', ownedWallpapers: ['room-wall-01'], ownedFloors: ['room-floor-01'], heightMarks: [] },
      paperdoll: { version: 1, enabledPets: [] }, usedDates: {},
    },
    ...over,
  };
}

// ==================== B. jsdom 開機（願望／匯入走真實 DOM） ====================
function makeFakeFirebase() {
  const docs = new Map(); const listeners = []; const sets = [];
  const api = { failSets: false, sets, docs, apps: [], initializeApp() {}, firestore() { return firestore; } };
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
            set(data) {
              if (api.failSets) return Promise.reject(new Error('fake offline'));
              docs.set(name + '/' + id, data); sets.push({ collection: name, id, data }); emit(name);
              return Promise.resolve();
            },
            update(data) {
              const k = name + '/' + id;
              docs.set(k, { ...(docs.get(k) || {}), ...data }); emit(name);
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
function boot({ seed = null } = {}) {
  const fake = makeFakeFirebase();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: new VirtualConsole() });
  const { window } = dom;
  const RealDate = window.Date;
  const FIXED = new RealDate(2026, 11, 12, 12, 30, 0).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [FIXED])); }
    static now() { return FIXED; }
  }
  window.Date = FakeDate;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; } };
  window.speechSynthesis = { cancel() {}, speak() {}, getVoices: () => [] };
  window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  window.firebase = fake;
  if (seed) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  window.eval(petsSrc); window.eval(itemsSrc); window.eval(syncSrc); window.eval(appSrc);
  const stored = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY));
  return { dom, window, document: window.document, fake, stored, close() { try { dom.window.close(); } catch (e) {} } };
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

// ---------- 1. P0 推送守門 ----------
test('P0：分歧時本機星幣較多也不能整份覆蓋（QA 重現：平板150 vs 手機160）', async () => {
  const { Sync, docs, sets } = makeSandboxSync({ base: 1000 });
  const remote = mkState({ coins: 150, updatedAt: 2000, lastDeviceId: 'dev-tablet' });
  remote.quests = [mkQuest('q0', 'done'), mkQuest('q1', 'done'), mkQuest('q2', 'done')];
  docs.set('families/TEST1', remote);
  const local = mkState({ coins: 160, updatedAt: 3000 });
  local.quests = [mkQuest('q0'), mkQuest('q1'), mkQuest('q2', 'done')];
  let toast = '';
  await Sync.pushNow(() => local, null, (m) => { toast = m; });
  assert.equal(sets.length, 0, '分歧推送被擋下，遠端沒有被整份覆蓋');
  assert.equal(docs.get('families/TEST1').coins, 150, '遠端進度原封不動');
  assert.ok(toast.includes('另一台'), `有告訴家長走衝突流程：${toast}`);
  assert.equal(Sync.hasUnpushedChanges(), true, 'dirty 不清，本機進度還在等家長選');
});
test('P0：無基準／遠端無時間戳／物品較多 — 任一分歧都擋', async () => {
  for (const [base, remote] of [
    [0, mkState({ coins: 10, updatedAt: 2000, lastDeviceId: 'dev-other' })],
    [1000, mkState({ coins: 10, updatedAt: 0, lastDeviceId: 'dev-other' })],
    [1000, mkState({ coins: 10, updatedAt: 2000, lastDeviceId: 'dev-other' })],
  ]) {
    const { Sync, docs, sets } = makeSandboxSync({ base });
    docs.set('families/TEST1', remote);
    const local = mkState({ coins: 999, updatedAt: 3000 });
    local.pet.ownedItems = ['a', 'b', 'c']; // 本機物品也比較多，舊守門會放行
    await Sync.pushNow(() => local, null, () => {});
    assert.equal(sets.length, 0, `base=${base} rt=${remote.updatedAt} 應擋下`);
  }
});
test('P0：遠端＝同步基準時正常推送；家長 force 才覆蓋分歧', async () => {
  const a = makeSandboxSync({ base: 1000 });
  a.docs.set('families/TEST1', mkState({ coins: 100, updatedAt: 1000, lastDeviceId: 'dev-other' }));
  await a.Sync.pushNow(() => mkState({ coins: 160, updatedAt: 3000 }), null, () => {});
  assert.equal(a.sets.length, 1, '基準後代正常推送');
  assert.equal(a.Sync.hasUnpushedChanges(), false, '推送成功清 dirty');

  const b = makeSandboxSync({ base: 1000 });
  b.docs.set('families/TEST1', mkState({ coins: 150, updatedAt: 2000, lastDeviceId: 'dev-other' }));
  await b.Sync.pushNow(() => mkState({ coins: 160, updatedAt: 3000 }), null, () => {}, { force: true });
  assert.equal(b.sets.length, 1, '家長明選 force 才覆蓋');
});

// ---------- 2. 安全合併逐欄位 ----------
test('P1-1：合併保留兩邊完成／totalDone／寶箱／已兌換願望（QA 沙箱實證場景）', () => {
  const { Sync } = makeSandboxSync();
  const local = mkState({ coins: 160, updatedAt: 3000 }); // 較新為底
  local.quests = [mkQuest('q0', 'done'), mkQuest('q1'), mkQuest('q2')];
  local.pet.totalDone = 101;
  const remote = mkState({ coins: 150, updatedAt: 2000, lastDeviceId: 'dev-tablet' });
  remote.quests = [mkQuest('q0'), mkQuest('q1', 'done'), mkQuest('q2', 'done')];
  remote.pet.totalDone = 102;
  remote.dailyChestOpenedDate = '2026-12-14';
  remote.wishlist = [{ id: 'w1', title: '冰淇淋', icon: '🍦', cost: 100, status: 'redeemed' }];
  const m = Sync.mergeSafeStates(local, remote);
  assert.equal(m.quests.map((x) => x.status).join(','), 'done,done,done', '兩邊完成都在，一件不丟');
  assert.equal(m.pet.totalDone, 103, 'totalDone = 較多102 + 聯集多出的1件');
  assert.equal(m.dailyChestOpenedDate, '2026-12-14', '今日寶箱已開保留，不能再開一次 +40');
  assert.equal(m.wishlist.find((w) => w.id === 'w1').status, 'redeemed', '已兌換願望不變回可兌換');
  assert.equal(m.coins, 160, '星幣取較多（不重複發）');
});
test('P1-1：家具擺放聯集守上限 8+3，超額保留擁有未擺放（不靜默截斷消失）', () => {
  const { Sync } = makeSandboxSync();
  const floorA = ['furn-01', 'furn-02', 'furn-03', 'furn-04', 'furn-05', 'furn-06', 'furn-07', 'furn-08'];
  const local = mkState({ updatedAt: 3000 });
  local.pet.furniture = { owned: [...floorA], placed: floorA.map((id) => ({ id, x: 50, y: 50 })) };
  const remote = mkState({ updatedAt: 2000, lastDeviceId: 'dev-tablet' });
  const extra = ['furn-09', 'furn-10', 'furn-13', 'furn-14', 'furn-15', 'furn-16'];
  remote.pet.furniture = { owned: [...extra], placed: extra.map((id) => ({ id, x: 30, y: 30 })) };
  const m = Sync.mergeSafeStates(local, remote);
  const wallIds = ['furn-13', 'furn-14', 'furn-15', 'furn-16', 'furn-17', 'furn-18', 'furn-26'];
  const placedWall = m.pet.furniture.placed.filter((pl) => wallIds.includes(pl.id));
  const placedFloor = m.pet.furniture.placed.filter((pl) => !wallIds.includes(pl.id));
  assert.equal(placedFloor.length, 8, '地上守 8 件上限');
  assert.equal(placedWall.length, 3, '牆上守 3 件上限');
  [...floorA, ...extra].forEach((id) => assert.ok(m.pet.furniture.owned.includes(id), `${id} 擁有保留（超額只是未擺放）`));
});
test('P1-1：xp 同等級取高、focus/dailyLog 取多、只在一台的任務與願望保留', () => {
  const { Sync } = makeSandboxSync();
  const local = mkState({ updatedAt: 3000, focusMinutesTotal: 30 });
  local.pet.xp = 40; local.petStats = { sprout: { level: 2, xp: 40, name: '芽芽' } };
  local.dailyLog = { '2026-12-14': { doneCount: 1, minutes: 10 } };
  local.quests.push(mkQuest('q_kid_1', 'done'));
  const remote = mkState({ updatedAt: 2000, lastDeviceId: 'dev-tablet', focusMinutesTotal: 55 });
  remote.pet.xp = 70; remote.petStats = { sprout: { level: 2, xp: 70, name: '芽芽' }, fox: { level: 3, xp: 10, name: '狐狐' } };
  remote.dailyLog = { '2026-12-14': { doneCount: 2, minutes: 25 } };
  remote.wishlist.push({ id: 'w2', title: '公園', icon: '🛝', cost: 150, status: 'approved' });
  const m = Sync.mergeSafeStates(local, remote);
  assert.equal(m.pet.xp, 70, '同等級高 xp 不被低 xp 蓋掉');
  assert.equal(m.petStats.fox.level, 3, '另一台練的寵物保留');
  assert.equal(m.focusMinutesTotal, 55, '專注分鐘取多');
  assert.equal(m.dailyLog['2026-12-14'].doneCount, 2, 'dailyLog doneCount 取多');
  assert.equal(m.dailyLog['2026-12-14'].minutes, 25, 'dailyLog minutes 取多');
  assert.ok(m.quests.some((x) => x.id === 'q_kid_1' && x.status === 'done'), '自訂任務完成保留');
  assert.ok(m.wishlist.some((w) => w.id === 'w2'), '另一台的願望保留');
  assert.equal(m.pet.totalDone, 100, '孩子自加任務不計 totalDone（與發獎規則一致）');
});

// ---------- 4a. 匯入形狀驗證（純邏輯） ----------
test('P1-6：validateBackupState 擋錯檔案、放行合法備份', () => {
  const { Sync } = makeSandboxSync();
  assert.equal(Sync.validateBackupState({ hello: 1 }).ok, false, '{hello:1} 不是存檔');
  assert.equal(Sync.validateBackupState(null).ok, false);
  assert.equal(Sync.validateBackupState([1, 2]).ok, false);
  assert.equal(Sync.validateBackupState('focuspet').ok, false);
  assert.equal(Sync.validateBackupState(mkState({ schemaVersion: 99 })).ok, false, '未來 schema 不硬吞');
  assert.equal(Sync.validateBackupState(mkState({ coins: NaN })).ok, false, '星幣 NaN 擋下');
  const noQuests = mkState(); delete noQuests.quests;
  assert.equal(Sync.validateBackupState(noQuests).ok, false, '缺 quests 擋下');
  assert.equal(Sync.validateBackupState(mkState()).ok, true, '合法存檔放行');
  assert.equal(Sync.validateBackupState(mkState({ schemaVersion: 21 })).ok, true, '舊版合法備份放行（遷移處理）');
});

// ---------- 3. 願望兌換（真實 DOM） ----------
test('P1-2：願望兩段確認＋不能重複兌換＋壞價格不扣成 NaN＋願望頁反悔', async () => {
  const b = boot({ seed: seed((s) => {
    s.coins = 200;
    s.wishlist = [
      { id: 'w-test', title: '測試願望', icon: '🎁', cost: 20, status: 'approved', createdAt: 1000 },
      { id: 'w-bad', title: '壞價格願望', icon: '🎁', cost: null, status: 'approved', createdAt: 1000 },
      { id: 'w-pending', title: '待定價願望', icon: '🎁', cost: 0, status: 'pending_price', createdAt: 1000 },
    ];
  }) });
  try {
    const { document: doc } = b;
    // 第一下只問，不扣錢
    q(doc, '[data-action="redeem-wish"][data-id="w-test"]').click();
    assert.equal(b.stored().coins, 200, '第一下不扣錢');
    assert.ok(q(doc, '[data-action="redeem-wish"][data-id="w-test"]').textContent.includes('再點一次'), '按鈕變成再點一次確認');
    // 第二下才兌換
    q(doc, '[data-action="redeem-wish"][data-id="w-test"]').click();
    assert.equal(b.stored().coins, 180, '第二下扣 20');
    assert.equal(b.stored().wishlist.find((w) => w.id === 'w-test').status, 'redeemed', '兌換成功');
    // 殘留舊按鈕再點（已兌換）：不能再扣一次
    const stale = doc.createElement('button');
    stale.dataset.action = 'redeem-wish'; stale.dataset.id = 'w-test';
    doc.body.appendChild(stale); stale.click(); stale.click();
    assert.equal(b.stored().coins, 180, '已兌換願望重複點不扣錢');
    // 壞價格（cost null）：不扣、不 NaN
    q(doc, '[data-action="redeem-wish"][data-id="w-bad"]').click();
    q(doc, '[data-action="redeem-wish"][data-id="w-bad"]').click();
    assert.equal(b.stored().coins, 180, '壞價格不扣錢');
    assert.ok(Number.isFinite(b.stored().coins), '星幣不是 NaN');
    assert.equal(b.stored().wishlist.find((w) => w.id === 'w-bad').status, 'approved', '壞價格願望狀態不變');
    // 待定價殘留按鈕：不扣
    const pendingBtn = doc.createElement('button');
    pendingBtn.dataset.action = 'redeem-wish'; pendingBtn.dataset.id = 'w-pending';
    doc.body.appendChild(pendingBtn); pendingBtn.click(); pendingBtn.click();
    assert.equal(b.stored().coins, 180, '待定價願望不能兌換');
    // 願望頁反悔按鈕就在願望頁，點了整筆退回
    const undoRow = q(doc, '#wishUndoRow');
    assert.ok(!undoRow.classList.contains('hidden'), '願望頁反悔列出現');
    q(doc, '#wishUndoRow [data-action="undo-shop-purchase"]').click();
    assert.equal(b.stored().coins, 200, '反悔退錢');
    assert.equal(b.stored().wishlist.find((w) => w.id === 'w-test').status, 'approved', '願望券退回可兌換');
  } finally { b.close(); }
});

// ---------- 4b. 匯入（真實 DOM） ----------
async function pickImportFile(b, content, name) {
  const input = q(b.document, '#importBackupInput');
  const file = new b.window.File([content], name || 'backup.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new b.window.Event('change', { bubbles: true }));
  await sleep(80);
}
test('P1-6：選錯 JSON 不洗進度不上傳；合法備份兩段確認才還原', async () => {
  const b = boot({ seed: seed((s) => { s.coins = 181; }) });
  try {
    await pickImportFile(b, JSON.stringify({ hello: 1 }), 'wrong.json');
    assert.equal(b.stored().coins, 181, '選錯檔案進度不變（不變新檔案 20）');
    assert.equal(b.fake.sets.filter((x) => x.collection === 'families').length, 0, '沒有上傳洗掉雲端');
    await pickImportFile(b, 'not json at all', 'bad.json');
    assert.equal(b.stored().coins, 181, '非 JSON 也不動進度');
    // 合法備份：第一段只警告不還原，第二段選同檔才還原
    const backup = seed((s) => { s.coins = 55; });
    const backupJson = JSON.stringify(backup);
    await pickImportFile(b, backupJson, 'focuspet_backup.json');
    assert.equal(b.stored().coins, 181, '第一段確認前不還原');
    await pickImportFile(b, backupJson, 'focuspet_backup.json');
    assert.equal(b.stored().coins, 55, '第二段選同檔才還原');
    const bak = JSON.parse(b.window.localStorage.getItem(STORAGE_KEY + '.bak'));
    assert.equal(bak.coins, 181, '還原前進度已備份進 .bak');
  } finally { b.close(); }
});

// ---------- 版本儀式 ----------
test('版本儀式 v6.73／schema 31 不變／?v=679 ×6', () => {
  assert.ok(appSrc.startsWith('/* 星寵專注冒險 v6.79'), 'app.js 檔頭 v6.79');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.79'"), 'APP_VERSION v6.79');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 32'), 'schema 維持 31（無新存檔欄位）');
  assert.equal((htmlSrc.match(/\?v=679/g) || []).length, 6, '?v=679 ×6');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').startsWith('## v6.79 '), 'README v6.78 章節在最上面');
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
