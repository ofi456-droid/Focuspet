// FocusPet v6.49 本地測試 — 寵物圖鑑（改版）＋每週新品第一季（Shi 2026-12-12 23:18 批准專家版，每日小挑戰不做）
// 跑法：node tests/v649-test.js
// 需要 ~/workspace/tools/jsdom 裡的 jsdom（不在 repo 裡，repo 保持純靜態檔案）；找不到會報錯提示安裝。
// 驗：#16–#21 台詞、睡不著呼吸句進晚上池、轉換預告句、冷靜選方法紀錄與呼吸完成計數、
// 驗：圖鑑回填／亮格永久／反悔不暗／年齡分段、每週排程邊界（季前保密／聚光週頂卡／過週進分類／季後收尾）、
// 家長暫停、晚間頂卡收起、購買兩段確認＋退回、schema 26→27 遷移不扣數字。
// 假時間預設 2026-12-12（週六）12:30。注意：node 測試驗邏輯，孩子實際反應仍需真機／家庭觀察。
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
function boot({ seed = null, flags = {}, storage = null, fakeTime = [2026, 11, 12, 12, 30, 0], randomValue = null } = {}) {
  const fake = makeFakeFirebase();
  const vc = new VirtualConsole();
  const dom = new JSDOM(cleanHtml, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
  const { window } = dom;
  const document = window.document;
  const RealDate = window.Date;
  let fakeNow = new RealDate(...fakeTime).getTime();
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }
  window.Date = FakeDate;
  window.__FIXED_NOW__ = fakeNow;
  if (randomValue !== null) window.Math.random = () => randomValue;
  const spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null; this.volume = 1; this.onerror = null; this.onend = null; } };
  // v6.46 可控假 speechSynthesis：記錄呼叫順序，狀態（speaking/pending/paused/voices）由測試操控
  const speech = {
    calls: [], voices: [], speaking: false, pending: false, paused: false,
    resumeCount: 0, cancelCount: 0, listeners: {},
    cancel() { this.cancelCount++; this.calls.push('cancel'); this.speaking = false; this.pending = false; },
    resume() { this.resumeCount++; this.calls.push('resume'); this.paused = false; },
    speak(u) { this.calls.push('speak:' + u.text); spoken.push({ text: u.text, rate: u.rate, lang: u.lang, voice: u.voice, u }); },
    getVoices() { return this.voices; },
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
    fireVoicesChanged() { (this.listeners.voiceschanged || []).forEach((fn) => fn()); },
  };
  window.speechSynthesis = speech;
  const confettiCalls = [];
  window.confetti = (opts) => { confettiCalls.push(opts); };
  const tones = []; const gains = [];
  window.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    resume() {}
    createOscillator() { const o = { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; tones.push(o); return o; }
    createGain() { const g = { gain: { value: 0, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime() {} }, connect() {} }; gains.push(g); return g; }
  };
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
    dom, window, document, fake, spoken, speech, confettiCalls, tones, gains, stored, dumpStorage,
    advanceTime(ms) { fakeNow += ms; },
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
function test(name, fn) { tests.push({ name, fn }); }
function qa(doc, sel) { return [...doc.querySelectorAll(sel)]; }
function cardVisible(b) {
  click(q(b.document, '[data-tab="pet"]'));
  return !q(b.document, '#practiceCard').classList.contains('hidden');
}
function cardSetup(b) { return q(b.document, '#practiceCardSetup').textContent; }

// ==================== 每週新品資料 ====================
test('資料：第一季 12 件齊全（排程／分類／價格／圖片／玩具台詞），合計 1200', () => {
  const b = boot();
  try {
    const items = b.window.FocusPetItems.WARDROBE_ITEMS;
    const weekly = items.filter((i) => i.spotlightFrom);
    assert.equal(weekly.length, 12, '每週新品 12 件');
    assert.equal(items.length, 68, '衣櫥共 68 件');
    assert.equal(weekly.reduce((sum, i) => sum + i.cost, 0), 1200, '12 件合計 1200 星幣');
    const expect = [
      ['item-57', 'hat', 80, '2026-12-14'], ['item-58', 'toy', 100, '2026-12-21'],
      ['item-59', 'outfit', 120, '2026-12-28'], ['item-60', 'eyewear', 80, '2027-01-04'],
      ['item-61', 'toy', 100, '2027-01-11'], ['item-62', 'hat', 120, '2027-01-18'],
      ['item-63', 'outfit', 80, '2027-01-25'], ['item-64', 'eyewear', 100, '2027-02-01'],
      ['item-65', 'toy', 120, '2027-02-08'], ['item-66', 'hat', 80, '2027-02-15'],
      ['item-67', 'outfit', 100, '2027-02-22'], ['item-68', 'eyewear', 120, '2027-03-01'],
    ];
    for (const [id, slot, cost, from] of expect) {
      const it = items.find((i) => i.id === id);
      assert.ok(it, `${id} 存在`);
      assert.equal(it.slot, slot, `${id} 分類`);
      assert.equal(it.cost, cost, `${id} 價格`);
      assert.equal(it.spotlightFrom, from, `${id} 聚光週一`);
      assert.equal(it.img, `assets/wardrobe/${id}.webp`, `${id} 圖片路徑`);
      assert.ok(fs.existsSync(path.join(REPO, it.img)), `${id} 圖片檔案在磁碟上`);
      assert.ok(it.emoji && it.desc, `${id} emoji 退場＋介紹`);
      if (slot === 'toy') assert.ok(it.playMsg, `${id} 玩具 playMsg`);
      assert.ok(!/乖乖|聽話|限時|絕版|倒數/.test(it.name + it.desc), `${id} 文案無德行詞／FOMO`);
    }
    for (const slot of ['hat', 'eyewear', 'outfit', 'toy']) {
      assert.equal(weekly.filter((i) => i.slot === slot).length, 3, `${slot} 各 3 件`);
    }
  } finally { b.close(); }
});

// ==================== 每週排程邊界 ====================
test('季前保密：2026-12-12（週六）頂卡不出現、格子裡也看不到任何每週新品', () => {
  const b = boot({ seed: seed() });
  try {
    click(q(b.document, '[data-tab="pet"]'));
    assert.ok(q(b.document, '#weeklySpotlightCard').classList.contains('hidden'), '季前頂卡隱藏');
    for (const slot of ['hat', 'eyewear', 'outfit', 'toy']) {
      click(q(b.document, `[data-wardrobe-slot="${slot}"]`));
      const ids = qa(b.document, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
      assert.ok(!ids.some((id) => /^item-(5[7-9]|6\d)$/.test(id)), `${slot} 格子無未聚光新品`);
    }
  } finally { b.close(); }
});

test('聚光週：2026-12-14 頂卡出現雪人毛線帽、格子保密其他件、朗讀出聲、兩段確認購買＋退回', () => {
  const b = boot({
    seed: seed((s) => { s.coins = 200; s.lastResetDate = '2026-12-14'; }),
    fakeTime: [2026, 11, 14, 12, 30, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    const card = q(doc, '#weeklySpotlightCard');
    assert.ok(!card.classList.contains('hidden'), '聚光週頂卡出現');
    assert.ok(card.textContent.includes('這週的新朋友'), '頂卡標題');
    assert.ok(card.textContent.includes('雪人毛線帽'), '本週是雪人毛線帽');
    assert.ok(card.textContent.includes('慢慢存，牠會一直等你'), '卡片明寫慢慢存');
    assert.ok(!/只剩|倒數|限時/.test(card.textContent), '無倒數 FOMO 文案');
    // 聚光當週只在頂卡：帽子格子裡沒有 item-57，其他每週新品也保密
    const hatIds = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(!hatIds.includes('item-57'), '聚光當週格子不重複出現');
    click(q(doc, '[data-wardrobe-slot="toy"]'));
    const toyIds = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(!toyIds.includes('item-58'), '下週的雪花水晶球先保密');
    // 朗讀
    click(q(doc, '[data-action="speak-weekly"]'));
    assert.ok(b.spoken.some((x) => x.text.includes('雪人毛線帽')), '朗讀唸出新朋友名字');
    // 兩段確認購買：第一下不扣錢、第二下扣 80 並裝備
    click(q(doc, '#weeklySpotlightCard [data-action="wardrobe-item"]'));
    assert.equal(b.stored().coins, 200, '第一下只問、不扣錢');
    assert.ok(q(doc, '#weeklySpotlightCard').textContent.includes('再點一次就買'), '頂卡顯示再點一次');
    click(q(doc, '#weeklySpotlightCard [data-action="wardrobe-item"]'));
    let st = b.stored();
    assert.equal(st.coins, 120, '第二下扣 80');
    assert.ok(st.pet.ownedItems.includes('item-57'), '買下 item-57');
    assert.equal(st.pet.equipped.hat, 'item-57', '買下自動裝備');
    assert.ok(q(doc, '#weeklySpotlightCard').textContent.includes('穿戴中'), '頂卡顯示穿戴中');
    assert.equal(st.shopSpotlight.itemId, 'item-57', '聚光紀錄寫入');
    // 買錯退回：整筆還原
    click(q(doc, '[data-action="undo-shop-purchase"]'));
    st = b.stored();
    assert.equal(st.coins, 200, '退回後星幣還原');
    assert.ok(!st.pet.ownedItems.includes('item-57'), '退回後收回物品');
  } finally { b.close(); }
});

test('過週進分類：2026-12-21 聚光換雪花水晶球，雪人毛線帽進帽子分類永久可買', () => {
  const b = boot({
    seed: seed((s) => { s.coins = 200; s.lastResetDate = '2026-12-21'; }),
    fakeTime: [2026, 11, 21, 12, 30, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#weeklySpotlightCard').textContent.includes('雪花水晶球'), '本週聚光雪花水晶球');
    const hatIds = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(hatIds.includes('item-57'), '上週的雪人毛線帽進帽子分類');
    click(q(doc, '[data-wardrobe-slot="outfit"]'));
    const outfitIds = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(!outfitIds.includes('item-59'), '下週的紅蘋果毛衣先保密');
  } finally { b.close(); }
});

test('家長暫停：頂卡不出現、聚光件先休息；家長打開後頂卡回來、不倒出欠件', () => {
  const b = boot({
    seed: seed((s) => { s.coins = 200; s.lastResetDate = '2026-12-14'; s.profile.weeklyItemsOn = false; }),
    fakeTime: [2026, 11, 14, 12, 30, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#weeklySpotlightCard').classList.contains('hidden'), '暫停時頂卡隱藏');
    const hatIds = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(!hatIds.includes('item-57'), '暫停的聚光週格子也先休息');
    // 家長打開（按鈕在家長頁，jsdom 直接點）
    click(q(doc, '#btnToggleWeeklyItems'));
    assert.equal(b.stored().profile.weeklyItemsOn, true, '開關打開寫入存檔');
    assert.ok(!q(doc, '#weeklySpotlightCard').classList.contains('hidden'), '打開後頂卡回來');
    assert.ok(q(doc, '#weeklySpotlightCard').textContent.includes('雪人毛線帽'), '只出現本週一件，不倒欠件');
  } finally { b.close(); }
});

test('晚間收起：2026-12-14 20:30 商店休息頂卡不出現，已買的照常在格子裡可換上', () => {
  const b = boot({
    seed: seed((s) => {
      s.lastResetDate = '2026-12-14';
      s.pet.ownedItems = ['item-57'];
      s.pet.equipped.hat = 'item-57';
    }),
    fakeTime: [2026, 11, 14, 20, 30, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#weeklySpotlightCard').classList.contains('hidden'), '晚間頂卡收起（v6.45 canShop）');
    const hatIds = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(hatIds.includes('item-57'), '已買的雪人毛線帽晚間照常看得到');
  } finally { b.close(); }
});

test('季後收尾：2027-03-08 頂卡安靜消失，12 件全進正常分類', () => {
  const b = boot({
    seed: seed((s) => { s.lastResetDate = '2027-03-08'; }),
    fakeTime: [2027, 2, 8, 12, 30, 0],
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    assert.ok(q(doc, '#weeklySpotlightCard').classList.contains('hidden'), '季後頂卡消失');
    click(q(doc, '[data-wardrobe-slot="eyewear"]'));
    const ids = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(ids.includes('item-68'), '最後一件瓢蟲小眼鏡進分類');
    click(q(doc, '[data-wardrobe-slot="hat"]'));
    const hatIds = qa(doc, '#wardrobeGrid [data-action="wardrobe-item"]').map((el) => el.dataset.id);
    assert.ok(hatIds.includes('item-57') && hatIds.includes('item-62') && hatIds.includes('item-66'), '帽子三件都在');
  } finally { b.close(); }
});

// ==================== 寵物圖鑑 ====================
test('遷移 schema 26→27：圖鑑由 petStats 回填（日期留空不假造）、開關預設開、數字不扣', () => {
  const b = boot({
    seed: seed((s) => {
      s.schemaVersion = 26;
      delete s.dexSeen; delete s.shopSpotlight; delete s.profile.weeklyItemsOn;
      s.coins = 333; s.pet.level = 5; s.pet.xp = 10; s.pet.totalDone = 42;
      s.petStats = {
        sprout: { xp: 10, level: 5, name: '芽芽精靈' },
        spark: { xp: 0, level: 3, name: '閃電鼠' },
        otter: { xp: 0, level: 1, name: '水獺' },
      };
    }),
  });
  try {
    // 觸發一次 commit 把遷移後狀態寫回（切分頁不 commit，用完成任務前的渲染即可讀 loadLocalState 結果）
    const st = b.window.FocusPetSync.loadLocalState();
    assert.equal(st.schemaVersion, 27, 'schema 升到 27');
    assert.equal(st.coins, 333, '星幣不扣');
    assert.equal(st.pet.level, 5, '等級不動');
    assert.equal(st.pet.totalDone, 42, 'totalDone 不動');
    assert.equal(st.dexSeen.sprout.stage, 3, '芽芽 Lv.5 回填第三階段');
    assert.equal(st.dexSeen.spark.stage, 2, '閃電鼠 Lv.3 回填第二階段');
    assert.equal(st.dexSeen.otter.stage, 1, '水獺 Lv.1 回填第一階段');
    assert.equal(Object.keys(st.dexSeen.sprout.dates).length, 0, '回填日期留空、不假造');
    assert.ok(!st.dexSeen.fox, '沒玩過的寵物不回填');
    assert.equal(st.profile.weeklyItemsOn, true, '每週新品開關預設開');
    assert.equal(st.shopSpotlight.weekKey, null, '聚光紀錄初始空'); assert.equal(st.shopSpotlight.itemId, null, '聚光紀錄初始空');
  } finally { b.close(); }
});

test('圖鑑顯示：8–9 歲看亮格數與日期、4–5 歲只看圖；未玩過顯示以後會慢慢長大', () => {
  const mk = (band) => boot({
    seed: seed((s) => {
      s.profile.ageBand = band;
      s.dexSeen = { sprout: { stage: 2, dates: { 1: '2026-12-01', 2: '2026-12-10' } } };
    }),
  });
  let b = mk('89');
  try {
    click(q(b.document, '[data-tab="pet"]'));
    click(q(b.document, '#btnOpenPetSwitch'));
    const grid = q(b.document, '#petCatalogGrid');
    assert.ok(grid.textContent.includes('12 月 10 日長大'), '89 顯示亮格日期');
    assert.ok(q(b.document, '#petDexSummary').textContent.includes('亮了 2 格'), '89 顯示亮格數');
    assert.ok(!grid.textContent.includes('還差'), '不寫還差幾格');
    assert.ok(grid.textContent.includes('以後會慢慢長大'), '未玩過的朋友溫柔說明');
    const sproutCard = q(b.document, '[data-select-pet="sprout"]');
    assert.equal(sproutCard.querySelectorAll('img').length, 4, '卡片主圖＋3 個階段小圖');
  } finally { b.close(); }
  b = mk('45');
  try {
    click(q(b.document, '[data-tab="pet"]'));
    click(q(b.document, '#btnOpenPetSwitch'));
    const grid = q(b.document, '#petCatalogGrid');
    assert.ok(!grid.textContent.includes('12 月 10 日'), '45 不顯示日期小字');
    assert.equal(q(b.document, '#petDexSummary').textContent, '', '45 不顯示亮格數');
  } finally { b.close(); }
});

test('進化亮格＋寵物一句話；任務反悔還原等級但圖鑑不暗回去、不發星幣', async () => {
  const b = boot({
    seed: seed((s) => {
      s.coins = 0;
      s.pet.level = 2; s.pet.xp = 118; // Lv.2 需 120 經驗，做一個任務（+5 經驗以上）就進化到第二階段
      s.petStats = { sprout: { xp: 118, level: 2, name: '芽芽精靈' } };
      s.dexSeen = { sprout: { stage: 1, dates: { 1: '2026-12-01' } } };
    }),
  });
  try {
    const doc = b.document;
    click(q(doc, '[data-action="toggle-now-next"]'));
    click(q(doc, '[data-action="quick-daily-arm"]'));
    click(q(doc, '[data-action="quick-daily-arm"]'));
    let st = b.stored();
    assert.equal(st.pet.level, 3, '升到 Lv.3');
    assert.equal(st.dexSeen.sprout.stage, 2, '圖鑑亮第二格');
    assert.equal(st.dexSeen.sprout.dates[2], '2026-12-12', '亮格日期記今天');
    await sleep(2700);
    assert.ok(q(doc, '#petSpeechBubble').textContent.includes('謝謝你慢慢陪我'), '亮格時寵物說一句話（泡泡，慶祝後）');
    const coinsAfter = st.coins;
    click(q(doc, '[data-action="undo-complete"]'));
    st = b.stored();
    assert.equal(st.pet.level, 2, '反悔還原等級');
    assert.equal(st.dexSeen.sprout.stage, 2, '反悔後圖鑑不暗回去');
    assert.equal(st.coins, 0, '反悔星幣還原（亮格本來就不發星幣）');
    assert.ok(coinsAfter > 0, '完成任務本身有給幣');
  } finally { b.close(); }
});

test('換寵物第一次見面亮第一格並記日期', () => {
  const b = boot({ seed: seed() });
  try {
    const doc = b.document;
    click(q(doc, '[data-tab="pet"]'));
    click(q(doc, '#btnOpenPetSwitch'));
    click(q(doc, '[data-select-pet="spark"]'));
    click(q(doc, '#btnSavePetSwitch'));
    const st = b.stored();
    assert.equal(st.pet.typeId, 'spark', '換成閃電鼠');
    assert.equal(st.dexSeen.spark.stage, 1, '閃電鼠第一格亮了');
    assert.equal(st.dexSeen.spark.dates[1], '2026-12-12', '第一格日期記今天');
  } finally { b.close(); }
});

test('靜態檢查：版本 v6.49、schema 27、?v=649 ×6、README 章節、紅線文案零殘留', () => {
  assert.ok(appSrc.includes('星寵專注冒險 v6.49'), 'app.js 檔頭 v6.49');
  assert.ok(syncSrc.includes("APP_VERSION = 'v6.49'"), 'sync.js APP_VERSION v6.49');
  assert.ok(syncSrc.includes('CURRENT_SCHEMA_VERSION = 27'), 'schema 27');
  assert.equal((htmlSrc.match(/\?v=649/g) || []).length, 6, '?v=649 ×6');
  assert.equal((htmlSrc.match(/\?v=648/g) || []).length, 0, '零 ?v=648 殘留');
  assert.ok(fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('## v6.49'), 'README v6.49 章節');
  for (const bad of ['還差幾格', '未收集', '還沒解鎖', '限時搶購']) {
    assert.ok(!appSrc.includes(bad), `孩子文案無「${bad}」`);
  }
  assert.ok(!/只剩\s*\d+\s*天/.test(appSrc), '孩子文案無倒數天數');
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
