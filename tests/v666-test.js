// FocusPet v6.67 — 同步星幣分歧防護（2026-12-13 平板 181／手機 35 事故）
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict'), vm = require('node:vm');
const R = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(R, 'js/app.js'), 'utf8');
const idx = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const syncSrc = fs.readFileSync(path.join(R, 'js/sync.js'), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

// 在沙箱裡真的跑 sync.js，測行為不是測字串
const store = {};
const sandbox = {
  console, setTimeout, clearTimeout,
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
};
sandbox.window = sandbox;
sandbox.window.FocusPetItems = { DEFAULT_QUESTS: [], BONUS_QUESTS: [] };
vm.createContext(sandbox);
vm.runInContext(syncSrc, sandbox);
const Sync = sandbox.window.FocusPetSync;
const mk = (coins, updatedAt, owned) => ({
  coins, updatedAt, schemaVersion: 30, quests: [],
  pet: { typeId: 'sprout', ownedItems: owned || [], totalDone: 0, furniture: { owned: [] }, room: { ownedWallpapers: [], ownedFloors: [] } },
  unlockedScenes: [], dexSeen: {}, petStats: {},
});

t('事故重現：平板181(dirty) vs 手機35遠端較新 → 衝突不自動套用', () => {
  const v = Sync.assessRemote(mk(181, 1000, ['strawberry-hat']), mk(35, 2000, []), true, 500);
  assert.equal(v.action, 'conflict');
});
t('手機35推送守門邏輯：遠端181比本機多幣 → 不可盲推（assess 對稱檢查）', () => {
  // 手機 dirty 35、遠端 181 已被平板改過 → 衝突
  const v = Sync.assessRemote(mk(35, 3000, ['strawberry-hat']), mk(181, 2000, []), true, 500);
  assert.equal(v.action, 'conflict');
  assert.ok(syncSrc.includes('rt !== base'), 'pushNow 守門：遠端不是同步基準一律衝突（v6.73，不再只看星幣）');
  assert.ok(syncSrc.includes('options.force'), '只有家長明選才 force 覆蓋');
});
t('安全合併：星幣取181、草莓物品保留、兩邊物品聯集', () => {
  const m = Sync.mergeSafeStates(mk(181, 1000, ['a']), mk(35, 2000, ['strawberry-hat']));
  assert.equal(m.coins, 181);
  assert.deepEqual([...m.pet.ownedItems].sort(), ['a', 'strawberry-hat']);
});
t('正常同步不擋：遠端是基準後代（另一台買東西扣幣）→ 可套用', () => {
  const v = Sync.assessRemote(mk(181, 1000), mk(151, 2000, ['strawberry-hat']), false, 1000);
  assert.equal(v.action, 'apply');
});
t('無基準時遠端星幣較少 → 不靜默扣幣，問家長', () => {
  const v = Sync.assessRemote(mk(181, 1000), mk(35, 2000), false, 0);
  assert.equal(v.action, 'conflict'); assert.equal(v.reason, 'coin-drop');
});
t('本機物品遠端沒有 → 安全合併套用，不沒收', () => {
  const v = Sync.assessRemote(mk(100, 1000, ['a']), mk(120, 2000, ['b']), false, 1000);
  assert.equal(v.action, 'apply'); assert.equal(v.reason, 'merge-owned');
  assert.deepEqual([...v.merged.pet.ownedItems].sort(), ['a', 'b']);
  assert.equal(v.merged.coins, 120);
});
t('每次本機編輯都蓋 updatedAt（家務存檔也蓋、遠端套用不蓋）', () => {
  const st = mk(50, 1); Sync.saveLocalState(st, false);
  assert.ok(st.updatedAt > 1, 'housekeeping edit stamps');
  const st2 = mk(50, 12345); Sync.saveLocalState(st2, false, { fromRemote: true });
  assert.equal(st2.updatedAt, 12345, 'remote apply keeps remote stamp');
  const st3 = mk(50, 1); Sync.saveLocalState(st3, true);
  assert.ok(st3.updatedAt > 1 && Sync.hasUnpushedChanges(), 'family edit stamps + dirty');
});
t('套用遠端前備份＋衝突彈窗顯示兩邊星幣＋合併鈕＋同步資訊', () => {
  assert.ok(app.includes('Sync.backupLocalState(); // v6.66'));
  assert.ok(app.includes('syncConflictDetails') && app.includes('這台裝置：⭐'));
  assert.ok(idx.includes('btnConflictMerge') && idx.includes('安全合併'));
  assert.ok(idx.includes('cloudSyncInfoLine') && app.includes('上次同步：'));
  assert.ok(app.includes('●未上傳'), 'dirty indicator');
});
t('版本儀式', () => {
  assert.ok(app.startsWith('/* 星寵專注冒險 v6.74'));
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.74'"));
  assert.equal((idx.match(/\?v=674/g) || []).length, 6);
});
t('合併保留紙娃娃開關與家具擺放（分歧存檔手機變舊圖/沒家具）', () => {
  const a = mk(181, 1000); a.pet.paperdoll = { version: 1, enabledPets: ['sprout'] };
  a.pet.furniture = { owned: ['furn-01'], placed: [{ id: 'furn-01', x: 20, y: 68 }] };
  const b = mk(20, 2000, ['strawberry-hat']); b.pet.paperdoll = { version: 1, enabledPets: [] };
  const m = Sync.mergeSafeStates(a, b);
  assert.equal(m.coins, 181);
  assert.ok(m.pet.paperdoll.enabledPets.length > 0, 'paperdoll stays on');
  assert.ok(m.pet.furniture.placed.some((pl) => pl.id === 'furn-01'), 'furniture placed kept');
  assert.ok(m.pet.ownedItems.includes('strawberry-hat'));
});
t('家長星幣修復工具＋背景圖 fallback', () => {
  assert.ok(idx.includes('parentCoinInput') && idx.includes('parent-set-coins'));
  assert.ok(app.includes('確定改成 ⭐') && app.includes('state.coins = val'));
  assert.ok(app.includes('probe.onerror') && app.includes('?retry='));
  assert.ok(fs.existsSync(path.join(R, 'assets/scenes/home.jpg')));
});
console.log(`v666 ${n}/${n} passed`);
process.exit(0); // v6.73 QA core P2-6：跑完明確退出，不靠事件迴圈自己空掉
